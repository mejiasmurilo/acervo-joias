// Sobe um PostgreSQL 17 local (mesma versão do Supabase) e aplica o simulador do Supabase + migrações.
// Usado pelos testes e pelo ambiente de desenvolvimento. Nunca usado em produção.
import pg from 'pg';
import { access, cp, mkdir, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const raiz = fileURLToPath(new URL('..', import.meta.url));

// Espera o processo terminar sem prender a saída: o servidor iniciado pelo pg_ctl herdaria os pipes e travaria a espera.
export function executar(comando, args, env) {
  return new Promise((resolve, reject) => {
    spawn(comando, args, { stdio: 'ignore', env: env ?? process.env })
      .on('error', reject)
      .on('exit', (codigo) => (codigo === 0 ? resolve() : reject(new Error(`${comando} saiu com código ${codigo}`))));
  });
}

// Binários do pacote @embedded-postgres da plataforma.
export async function pastaBinarios() {
  const plataforma = process.platform === 'win32' ? 'windows' : process.platform;
  const { initdb } = await import(`@embedded-postgres/${plataforma}-${process.arch}`);
  const nativo = dirname(dirname(initdb));
  if (process.platform !== 'win32') return join(nativo, 'bin');
  // shortcut: no Windows o caminho do projeto passa de 260 caracteres e o initdb falha; copiamos para a pasta temporária.
  const curta = join(tmpdir(), 'pg17-testes');
  try { await access(join(curta, 'bin', 'initdb.exe')); } catch { await cp(nativo, curta, { recursive: true }); }
  return join(curta, 'bin');
}

// Cria um banco novo em `dir`, aplica shim + migrações (+ arquivos extras) e devolve a conexão do dono.
// O servidor roda como processo filho: se este processo for encerrado à força, o banco cai junto.
export async function iniciarPostgres(dir, port, extras = []) {
  const bin = await pastaBinarios();
  const dados = join(dir, 'dados');
  await mkdir(dir, { recursive: true });
  await executar(join(bin, 'initdb'), ['-D', dados, '-U', 'postgres', '--auth=trust', '--encoding=UTF8', '--locale=C']);
  spawn(join(bin, 'postgres'), ['-D', dados, '-p', String(port), '-c', 'listen_addresses=localhost'], { stdio: 'ignore' });

  const conexao = { host: 'localhost', port, user: 'postgres', database: 'postgres' };
  let dono;
  for (let tentativa = 0; !dono; tentativa++) {
    const c = new pg.Client(conexao);
    try { await c.connect(); dono = c; } catch (e) {
      if (tentativa > 100) throw e;
      await new Promise((ok) => setTimeout(ok, 100));
    }
  }
  const pasta = join(raiz, 'supabase', 'migrations');
  const migracoes = (await readdir(pasta)).filter((a) => a.endsWith('.sql')).sort().map((a) => join(pasta, a));
  for (const arquivo of [join(raiz, 'tests', 'supabase_shim.sql'), ...migracoes, ...extras]) {
    await dono.query(await readFile(arquivo, 'utf8'));
  }

  const parar = () => executar(join(bin, 'pg_ctl'), ['stop', '-w', '-m', 'fast', '-D', dados]);
  return { bin, conexao, dono, parar };
}
