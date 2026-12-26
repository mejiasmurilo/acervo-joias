// A API com um Supabase de mentira: confere o que ela repassa, o que recusa e como devolve os erros.
import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { criarApp } from '../src/criarApp.js';
import { permitirLogin } from '../src/index.js';

const TOKEN = `x.${Buffer.from(JSON.stringify({ sub: 'pessoa-1' })).toString('base64url')}.x`;
const ID = '00000000-0000-4000-8000-000000000001';
let supabase, servidor, base, pedidos, resposta;

const ouvir = (s) => new Promise((ok) => { const x = s.listen(0, () => ok(x)); });
const chamar = (metodo, caminho, { corpo, token = TOKEN, tipo = 'application/json', ...resto } = {}) => fetch(base + caminho, {
  method: metodo, redirect: 'manual', ...resto,
  headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(corpo !== undefined && { 'Content-Type': tipo }) },
  body: corpo === undefined || tipo !== 'application/json' ? corpo : JSON.stringify(corpo),
});

before(async () => {
  supabase = await ouvir(http.createServer(async (req, res) => {
    let corpo = '';
    for await (const p of req) corpo += p;
    pedidos.push({ metodo: req.method, url: decodeURIComponent(req.url), auth: req.headers.authorization, apikey: req.headers.apikey, corpo });
    const { status = 200, json = [], cabecalhos = {} } = resposta;
    res.writeHead(status, { 'Content-Type': 'application/json', ...cabecalhos }).end(status === 204 ? undefined : JSON.stringify(json));
  }));
  servidor = await ouvir(criarApp({ url: `http://localhost:${supabase.address().port}`, chave: 'sb_publishable_teste', permitirLogin: (req, email) => email !== 'bloqueada@teste.local' }));
  base = `http://localhost:${servidor.address().port}/api`;
});
beforeEach(() => { pedidos = []; resposta = {}; });
after(() => { servidor.close(); supabase.close(); });

describe('API', () => {
  it('sem sessão, nada chega ao banco', async () => {
    for (const [m, c] of [['GET', '/produtos'], ['POST', '/movimentacoes'], ['PATCH', `/perfis/${ID}`], ['GET', '/equipe']]) {
      assert.equal((await chamar(m, c, { token: null, corpo: m === 'GET' ? undefined : {} })).status, 401);
    }
    assert.equal(pedidos.length, 0);
  });

  it('usa no banco o token de quem pediu', async () => {
    assert.equal((await chamar('GET', '/produtos')).status, 200);
    assert.equal(pedidos[0].auth, `Bearer ${TOKEN}`);
  });

  it('recusa colunas que o app não grava (saldo, ID)', async () => {
    const r = await chamar('PATCH', `/produtos/${ID}`, { corpo: { saldo: 99 } });
    assert.equal(r.status, 400);
    assert.equal((await r.json()).code, 'campo_invalido');
    assert.equal(pedidos.length, 0);
  });

  it('alteração que o banco ignorou por falta de permissão vira recusa', async () => {
    resposta = { status: 204, cabecalhos: { 'Content-Range': '*/0' } };
    const r = await chamar('PATCH', `/produtos/${ID}`, { corpo: { preco_venda: 10 } });
    assert.equal(r.status, 403);
    assert.equal((await r.json()).code, '42501');
    resposta = { status: 204, cabecalhos: { 'Content-Range': '0-0/1' } };
    assert.equal((await chamar('PATCH', `/produtos/${ID}`, { corpo: { preco_venda: 10 } })).status, 204);
  });

  it('repassa a regra do banco com código e mensagem', async () => {
    resposta = { status: 400, json: { code: 'P0001', message: 'Estoque insuficiente: há 1 unidade.', details: 'interno', hint: null } };
    const r = await chamar('POST', '/movimentacoes', { corpo: { produto_id: ID, tipo: 'SAIDA_ATENDIMENTO', quantidade: 5, chave: ID } });
    assert.equal(r.status, 400);
    assert.deepEqual(await r.json(), { code: 'P0001', message: 'Estoque insuficiente: há 1 unidade.' });
    assert.deepEqual(JSON.parse(pedidos[0].corpo), { p_produto_id: ID, p_tipo: 'SAIDA_ATENDIMENTO', p_quantidade: 5, p_chave: ID });
  });

  it('token vencido volta como 401, para o app renovar a sessão', async () => {
    resposta = { status: 401, json: { code: 'PGRST303', message: 'JWT expired' } };
    assert.equal((await chamar('GET', '/produtos')).status, 401);
  });

  it('foto: só imagem, e sempre redireciona para o próprio Supabase', async () => {
    assert.equal((await chamar('POST', `/modelos/${ID}/foto`, { corpo: '<svg/>', tipo: 'image/svg+xml' })).status, 415);
    const r = await chamar('GET', '/fotos/modelos/x%2F..%2Fy.webp', { token: null });
    assert.equal(r.status, 302);
    assert.equal(r.headers.get('location'), `http://localhost:${supabase.address().port}/storage/v1/object/public/fotos/modelos/x%2F..%2Fy.webp`);
  });

  it('login: quem passou do limite é barrado antes de chegar ao Supabase', async () => {
    resposta = { status: 400, json: { error_code: 'invalid_credentials', msg: 'Invalid login credentials' } };
    const tentar = (email) => chamar('POST', '/entrar', { token: null, corpo: { email, senha: 'errada' } });
    assert.equal((await tentar(' Bloqueada@teste.local')).status, 429);
    assert.equal(pedidos.length, 0);
    const r = await tentar('a@teste.local');
    assert.equal(r.status, 400);
    assert.equal((await r.json()).code, 'invalid_credentials');
    assert.equal(pedidos[0].apikey, 'sb_publishable_teste');
  });

  it('login na Vercel: 10 tentativas por minuto para cada IP e e-mail', (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: 0 });
    const de = (ip) => ({ headers: { 'x-real-ip': ip } });
    for (let i = 0; i < 10; i++) assert.ok(permitirLogin(de('1.1.1.1'), 'a@teste.local'));
    assert.equal(permitirLogin(de('1.1.1.1'), 'a@teste.local'), false);
    assert.ok(permitirLogin(de('1.1.1.1'), 'b@teste.local'));
    assert.ok(permitirLogin(de('2.2.2.2'), 'a@teste.local'));
    t.mock.timers.tick(60_000);
    assert.ok(permitirLogin(de('1.1.1.1'), 'a@teste.local'));
  });
});
