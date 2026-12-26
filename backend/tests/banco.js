// Banco descartável para os testes: PostgreSQL 17 real com o simulador do Supabase e as migrações.
import pg from 'pg';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { iniciarPostgres } from '../dev/postgres.js';

export async function iniciarBanco() {
  const dir = await mkdtemp(join(tmpdir(), 'pg-teste-'));
  const port = 54000 + Math.floor(Math.random() * 1000);
  const { conexao, dono, parar: pararPostgres } = await iniciarPostgres(dir, port);
  const clientes = [dono];

  // Conecta como um usuário logado no app (papel authenticated + id no token), ou como anon.
  async function como(userId) {
    const c = new pg.Client(conexao);
    await c.connect();
    clientes.push(c);
    if (userId === 'anon') {
      await c.query('set role anon');
    } else {
      await c.query('set role authenticated');
      await c.query("select set_config('request.jwt.claim.sub', $1, false)", [userId]);
    }
    return c;
  }

  // Cria um usuário de teste; papel null = sem perfil no sistema.
  async function criarUsuario(nome, papel) {
    const { rows } = await dono.query('insert into auth.users (email) values ($1) returning id', [`${nome}@teste.local`]);
    if (papel) {
      await dono.query('insert into public.perfis (user_id, nome, papel) values ($1, $2, $3)', [rows[0].id, nome, papel]);
    }
    return rows[0].id;
  }

  async function parar() {
    await Promise.all(clientes.map((c) => c.end().catch(() => {})));
    await pararPostgres();
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });   // no Windows o PostgreSQL demora a soltar os arquivos
  }

  return { dono, como, criarUsuario, parar };
}

// Chama registrar_movimentacao com parâmetros nomeados; gera a chave de idempotência se não vier.
export async function movimentar(cliente, produtoId, tipo, quantidade, extras = {}) {
  const params = { p_produto_id: produtoId, p_tipo: tipo, p_quantidade: quantidade, p_chave: randomUUID(), ...extras };
  const nomes = Object.keys(params);
  const sql = `select * from public.registrar_movimentacao(${nomes.map((n, i) => `${n} => $${i + 1}`).join(', ')})`;
  const { rows } = await cliente.query(sql, Object.values(params));
  return rows[0];
}
