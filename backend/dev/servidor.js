// Ambiente local que imita o Supabase para desenvolver e testar o app sem internet:
//   PostgreSQL 17 + PostgREST (os mesmos do Supabase) + login e fotos simulados + API (Express) + app (Vite).
// O banco é recriado a cada início, com os dados fictícios de dev/seed.sql. Uso: npm run dev
import http from 'node:http';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { delimiter, dirname, extname, join } from 'node:path';
import pg from 'pg';
import { executar, iniciarPostgres, pastaBinarios, raiz } from './postgres.js';
import { criarApp } from '../src/criarApp.js';

const PORTA_SUPABASE = 54321, PORTA_PG = 54322, PORTA_REST = 54323, PORTA_API = 3001, PORTA_APP = 5173;
const SEGREDO = 'segredo-somente-do-ambiente-local-de-desenvolvimento';
const POSTGREST = process.env.POSTGREST_BIN
  ?? join(tmpdir(), 'postgrest-v16.8', process.platform === 'win32' ? 'postgrest.exe' : 'postgrest');
const dir = join(tmpdir(), 'gestao-piercing-dev');
const pastaArquivos = join(dir, 'storage');

// ---------- JWT HS256 (o mesmo esquema que o Supabase e o PostgREST usam) ----------
const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const hmac = (texto) => createHmac('sha256', SEGREDO).update(texto).digest('base64url');
function assinar(payload) {
  const corpo = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(payload)}`;
  return `${corpo}.${hmac(corpo)}`;
}
function verificar(cabecalho) {
  const [h, p, s] = (cabecalho ?? '').replace(/^Bearer /, '').split('.');
  if (!s || hmac(`${h}.${p}`) !== s) return null;
  const claims = JSON.parse(Buffer.from(p, 'base64url'));
  return claims.exp && claims.exp < Date.now() / 1000 ? null : claims;
}
const CHAVE_ANON = assinar({ role: 'anon', iss: 'ambiente-local', iat: 1766000000, exp: 2000000000 });

// ---------- Utilidades HTTP ----------
// Em minúsculas: assim substituem (e não duplicam) os cabeçalhos CORS que o PostgREST já envia.
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info, prefer, range, accept-profile, '
    + 'content-profile, x-upsert, cache-control, x-supabase-api-version, x-retry-count',
  'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
  'access-control-expose-headers': 'content-range, content-location',
};
function responder(res, status, corpo) {
  res.writeHead(status, { ...CORS, 'Content-Type': 'application/json' });
  res.end(corpo === undefined ? '' : JSON.stringify(corpo));
}
async function lerCorpo(req) {
  const partes = [];
  for await (const parte of req) partes.push(parte);
  return Buffer.concat(partes);
}

// ---------- /rest/v1 → PostgREST ----------
function proxyRest(req, res, url) {
  const destino = http.request({
    host: 'localhost', port: PORTA_REST, method: req.method,
    path: url.pathname.slice('/rest/v1'.length) + url.search,
    headers: { ...req.headers, host: `localhost:${PORTA_REST}` },
  }, (r) => { res.writeHead(r.statusCode, { ...r.headers, ...CORS }); r.pipe(res); });
  destino.on('error', (e) => responder(res, 502, { message: e.message }));
  req.pipe(destino);
}

// ---------- /auth/v1 → login por e-mail e senha (subconjunto do Supabase Auth) ----------
const refreshTokens = new Map();
function sessao(u) {
  const agora = Math.floor(Date.now() / 1000), duracao = 3600;
  const refresh = randomBytes(24).toString('hex');
  refreshTokens.set(refresh, u);
  return {
    access_token: assinar({ sub: u.id, email: u.email, role: 'authenticated', aud: 'authenticated', iat: agora, exp: agora + duracao }),
    token_type: 'bearer', expires_in: duracao, expires_at: agora + duracao, refresh_token: refresh, user: usuario(u),
  };
}
const usuario = (u) => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email,
  app_metadata: { provider: 'email' }, user_metadata: {}, created_at: u.created_at });

async function auth(req, res, url, banco) {
  const rota = url.pathname.slice('/auth/v1'.length);
  if (rota === '/token' && req.method === 'POST') {
    const corpo = JSON.parse((await lerCorpo(req)).toString() || '{}');
    let u;
    if (url.searchParams.get('grant_type') === 'password') {
      ({ rows: [u] } = await banco.query(
        'select id, email, created_at from auth.users where email = lower($1) and encrypted_password = crypt($2, encrypted_password)',
        [corpo.email ?? '', corpo.password ?? '']));
    } else if (url.searchParams.get('grant_type') === 'refresh_token') {
      u = refreshTokens.get(corpo.refresh_token);
      refreshTokens.delete(corpo.refresh_token);
    }
    if (!u) return responder(res, 400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
    return responder(res, 200, sessao(u));
  }
  if (rota === '/user' && req.method === 'GET') {
    const claims = verificar(req.headers.authorization);
    const { rows: [u] } = claims?.sub
      ? await banco.query('select id, email, created_at from auth.users where id = $1', [claims.sub]) : { rows: [] };
    return u ? responder(res, 200, usuario(u)) : responder(res, 401, { code: 401, error_code: 'bad_jwt', msg: 'invalid JWT' });
  }
  if (rota === '/user' && req.method === 'PUT') {   // definir senha nova (primeiro acesso ou recuperação)
    const claims = verificar(req.headers.authorization);
    const corpo = JSON.parse((await lerCorpo(req)).toString() || '{}');
    if (!claims?.sub) return responder(res, 401, { code: 401, error_code: 'bad_jwt', msg: 'invalid JWT' });
    if (String(corpo.password ?? '').length < 6) return responder(res, 422, { code: 422, error_code: 'weak_password', msg: 'Password should be at least 6 characters.' });
    const { rows: [u] } = await banco.query(
      "update auth.users set encrypted_password = crypt($2, gen_salt('bf')) where id = $1 returning id, email, created_at", [claims.sub, corpo.password]);
    return responder(res, 200, usuario(u));
  }
  if (rota === '/recover' && req.method === 'POST') {   // em vez de mandar e-mail, mostra o link no console
    const corpo = JSON.parse((await lerCorpo(req)).toString() || '{}');
    const { rows: [u] } = await banco.query('select id, email, created_at from auth.users where email = lower($1)', [corpo.email ?? '']);
    if (u) {
      const s = sessao(u);
      const destino = url.searchParams.get('redirect_to') ?? 'http://localhost:5173/';
      console.log(`[e-mail simulado para ${u.email}] ${destino}#access_token=${s.access_token}&refresh_token=${s.refresh_token}` +
        `&expires_in=${s.expires_in}&expires_at=${s.expires_at}&token_type=bearer&type=recovery`);
    }
    return responder(res, 200, {});   // como o Supabase: não revela se o e-mail existe
  }
  if (rota === '/logout') return responder(res, 204);
  responder(res, 404, { msg: `Rota de login não simulada: ${rota}` });
}

// ---------- /storage/v1 → fotos (o envio passa pelo RLS de storage.objects, como no Supabase) ----------
const TIPOS = { '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png' };

async function storage(req, res, url, banco) {
  const rota = decodeURIComponent(url.pathname.slice('/storage/v1/object/'.length));
  if (rota.split('/').includes('..')) return responder(res, 400, { message: 'Caminho inválido' });

  if (req.method === 'GET' && rota.startsWith('public/')) {
    const [bucket, ...resto] = rota.slice('public/'.length).split('/');
    const { rows: [b] } = await banco.query('select public from storage.buckets where id = $1', [bucket]);
    const caminho = join(pastaArquivos, bucket, ...resto);
    try {
      if (!b?.public) throw new Error();
      const dados = await readFile(caminho);
      res.writeHead(200, { ...CORS, 'Content-Type': TIPOS[extname(caminho)] ?? 'application/octet-stream' });
      return res.end(dados);
    } catch {
      return responder(res, 400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
    }
  }

  if (req.method === 'POST' || req.method === 'PUT') {
    const [bucket, ...resto] = rota.split('/');
    const nome = resto.join('/');
    const claims = verificar(req.headers.authorization);
    if (!claims) return responder(res, 400, { statusCode: '403', error: 'Unauthorized', message: 'invalid JWT' });
    const corpo = await lerCorpo(req);
    const tipo = req.headers['content-type'];
    const c = await banco.connect();
    try {
      await c.query('begin');
      const { rows: [b] } = await c.query('select * from storage.buckets where id = $1', [bucket]);
      if (!b) throw Object.assign(new Error('Bucket not found'), { status: 404 });
      if (b.file_size_limit && corpo.length > Number(b.file_size_limit)) {
        throw Object.assign(new Error('The object exceeded the maximum allowed size'), { status: 413 });
      }
      if (b.allowed_mime_types && !b.allowed_mime_types.includes(tipo)) {
        throw Object.assign(new Error(`mime type ${tipo} is not supported`), { status: 415 });
      }
      await c.query(claims.role === 'authenticated' ? 'set local role authenticated' : 'set local role anon');
      await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
      await c.query('insert into storage.objects (bucket_id, name, metadata) values ($1, $2, $3)',
        [bucket, nome, { mimetype: tipo, size: corpo.length }]);
      const destino = join(pastaArquivos, bucket, ...resto);
      await mkdir(dirname(destino), { recursive: true });
      await writeFile(destino, corpo);
      await c.query('commit');
      return responder(res, 200, { Key: `${bucket}/${nome}`, Id: randomUUID() });
    } catch (e) {
      await c.query('rollback');
      const status = /row-level security/.test(e.message) ? 403 : e.status ?? 400;
      return responder(res, 400, { statusCode: String(status), error: 'Erro', message: e.message });
    } finally {
      c.release();
    }
  }
  responder(res, 404, { message: `Rota de arquivos não simulada: ${rota}` });
}

// ---------- Início ----------
async function iniciar() {
  // Se uma execução anterior foi interrompida, o PostgreSQL pode ter ficado rodando.
  const bin = await pastaBinarios();
  await executar(join(bin, 'pg_ctl'), ['stop', '-m', 'immediate', '-D', join(dir, 'dados')]).catch(() => {});
  await rm(dir, { recursive: true, force: true });

  const { dono, parar } = await iniciarPostgres(dir, PORTA_PG, [join(raiz, 'dev', 'seed.sql')]);
  await dono.end();
  const banco = new pg.Pool({ host: 'localhost', port: PORTA_PG, user: 'postgres', database: 'postgres' });

  const rest = spawn(POSTGREST, [], {
    stdio: ['ignore', 'inherit', 'inherit'],
    env: {
      ...process.env,
      PATH: bin + delimiter + process.env.PATH,  // o PostgREST usa a libpq que vem com o PostgreSQL
      PGRST_DB_URI: `postgres://authenticator@localhost:${PORTA_PG}/postgres`,
      PGRST_DB_SCHEMAS: 'public', PGRST_DB_ANON_ROLE: 'anon', PGRST_JWT_SECRET: SEGREDO,
      PGRST_SERVER_PORT: String(PORTA_REST), PGRST_LOG_LEVEL: 'error',
    },
  });

  const supabase = http.createServer(async (req, res) => {
    try {
      if (req.method === 'OPTIONS') return responder(res, 204);
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/rest/v1/')) return proxyRest(req, res, url);
      if (url.pathname.startsWith('/auth/v1/')) return await auth(req, res, url, banco);
      if (url.pathname.startsWith('/storage/v1/')) return await storage(req, res, url, banco);
      responder(res, 404, { message: 'Rota inexistente no ambiente local' });
    } catch (erro) {
      console.error(erro);
      responder(res, 500, { message: erro.message });
    }
  }).listen(PORTA_SUPABASE);

  const api = criarApp({ url: `http://localhost:${PORTA_SUPABASE}`, chave: CHAVE_ANON, permitirLogin: () => true }).listen(PORTA_API);

  const { createServer } = await import('vite');  // instalado pelo frontend (npm workspaces)
  const vite = await createServer({ root: join(raiz, '..', 'frontend'), server: { port: PORTA_APP, strictPort: true } });
  await vite.listen();
  console.log(`\nAmbiente local pronto (dados fictícios): http://localhost:${PORTA_APP}\n`);

  let encerrando = false;
  async function encerrar() {
    if (encerrando) return;
    encerrando = true;
    rest.kill();
    api.close();
    supabase.close();
    await Promise.allSettled([vite.close(), banco.end()]);
    await parar().catch(() => {});
    process.exit(0);
  }
  process.on('SIGINT', encerrar);
  process.on('SIGTERM', encerrar);
}

await iniciar();
