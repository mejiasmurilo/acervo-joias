// Testes da Etapa 7: equipe, último administrador, varredura de segurança e carga simultânea.
// Todos os dados aqui são fictícios de teste.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciarBanco, movimentar } from './banco.js';

describe('Etapa 7 (implantação)', () => {
  let db, adm, ger, pro, anon, admId, gerId, semPerfilId;

  before(async () => {
    db = await iniciarBanco();
    admId = await db.criarUsuario('adm', 'administrador');
    gerId = await db.criarUsuario('ger', 'gerencia');
    const proId = await db.criarUsuario('pro', 'profissional');
    semPerfilId = await db.criarUsuario('convidado', null);
    [adm, ger, pro, anon] = await Promise.all([admId, gerId, proId, 'anon'].map(db.como));
  });
  after(() => db?.parar());

  describe('Equipe', () => {
    it('o Administrador vê todas as contas, as sem perfil primeiro', async () => {
      const { rows } = await adm.query('select * from public.contas_de_acesso()');
      assert.equal(rows.length, 4);
      assert.equal(rows[0].user_id, semPerfilId);
      assert.equal(rows[0].papel, null);
      assert.equal(rows[0].email, 'convidado@teste.local');
      assert.ok(rows.slice(1).every((r) => r.papel));
    });

    it('ninguém além do Administrador lista as contas', async () => {
      for (const c of [ger, pro]) {
        await assert.rejects(c.query('select * from public.contas_de_acesso()'), /Só a administração/);
      }
      await assert.rejects(anon.query('select * from public.contas_de_acesso()'), /permission denied/);
    });

    it('o Administrador dá perfil a uma conta nova, e ela passa a ter acesso', async () => {
      await adm.query("insert into public.perfis (user_id, nome, papel) values ($1, 'Convidado teste', 'profissional')", [semPerfilId]);
      const novo = await db.como(semPerfilId);
      assert.equal((await novo.query('select public.meu_papel() as p')).rows[0].p, 'profissional');
      await assert.rejects(adm.query("insert into public.perfis (user_id, nome, papel) values ($1, 'De novo', 'gerencia')", [semPerfilId]),
        /duplicate key/);
    });

    it('perfil desativado perde o acesso na hora', async () => {
      await adm.query('update public.perfis set ativo = false where user_id = $1', [semPerfilId]);
      const novo = await db.como(semPerfilId);
      assert.equal((await novo.query('select public.meu_papel() as p')).rows[0].p, null);
      assert.equal((await novo.query('select * from public.produtos')).rows.length, 0);
    });

    it('a Gerência não altera perfis', async () => {
      const r = await ger.query("update public.perfis set papel = 'administrador' where user_id = $1", [gerId]);
      assert.equal(r.rowCount, 0);
    });
  });

  describe('Último administrador', () => {
    it('não deixa o único administrador ser rebaixado nem desativado', async () => {
      await assert.rejects(adm.query("update public.perfis set papel = 'gerencia' where user_id = $1", [admId]), /pelo menos um administrador/);
      await assert.rejects(adm.query('update public.perfis set ativo = false where user_id = $1', [admId]), /pelo menos um administrador/);
      assert.equal((await adm.query('select public.meu_papel() as p')).rows[0].p, 'administrador');
    });

    it('com outro administrador ativo, a troca é permitida', async () => {
      await adm.query("update public.perfis set papel = 'administrador' where user_id = $1", [gerId]);
      await adm.query("update public.perfis set papel = 'gerencia' where user_id = $1", [admId]);
      const g = await db.como(gerId);
      await g.query("update public.perfis set papel = 'administrador' where user_id = $1", [admId]);   // desfaz
      await adm.query("update public.perfis set papel = 'gerencia' where user_id = $1", [gerId]);
      const { rows } = await db.dono.query("select count(*)::int as n from public.auditoria where tabela = 'perfis' and acao = 'UPDATE'");
      assert.ok(rows[0].n >= 5);
    });
  });

  describe('Varredura de segurança', () => {
    it('todas as tabelas do schema public têm RLS ligado', async () => {
      const { rows } = await db.dono.query(`
        select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`);
      assert.deepEqual(rows.map((r) => r.relname), []);
    });

    it('sem login não se lê nem grava nenhuma tabela ou view', async () => {
      const { rows } = await db.dono.query(`
        select table_schema || '.' || table_name || ' ' || privilege_type as acesso
        from information_schema.role_table_grants
        where grantee in ('anon', 'PUBLIC') and table_schema in ('public', 'relatorios', 'auth')`);
      assert.deepEqual(rows.map((r) => r.acesso), []);
    });

    it('sem login só se chama a função do Excel', async () => {
      const { rows } = await db.dono.query(`
        select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.prorettype <> 'trigger'::regtype
          and has_function_privilege('anon', p.oid, 'execute') order by 1`);
      assert.deepEqual(rows.map((r) => r.proname), ['excel_dados']);
    });

    it('o schema relatorios não é acessível pelo app logado', async () => {
      await assert.rejects(pro.query('select * from relatorios.estoque'), /permission denied/);
      await assert.rejects(adm.query('select * from relatorios.sugestao_compras'), /permission denied/);
    });
  });

  describe('Carga simultânea', () => {
    it('20 saídas ao mesmo tempo disputando 7 unidades: 7 passam, o saldo fecha em 0', async () => {
      const fam = (await adm.query("insert into public.familias (nome, prefixo) values ('Família carga', 'CRG') returning id")).rows[0].id;
      const p = (await adm.query("select * from public.cadastrar_joia('Joia carga', $1)", [fam])).rows[0];
      await adm.query('update public.produtos set preco_venda = 50 where id = $1', [p.id]);
      await movimentar(adm, p.id, 'ENTRADA_COMPRA', 7, { p_custo_unitario: 10 });
      const clientes = await Promise.all(Array.from({ length: 20 }, () => db.como(admId)));
      const resultados = await Promise.allSettled(clientes.map((c) => movimentar(c, p.id, 'SAIDA_ATENDIMENTO', 1, { p_preco_unitario: 50 })));
      const ok = resultados.filter((r) => r.status === 'fulfilled');
      const recusas = resultados.filter((r) => r.status === 'rejected');
      assert.equal(ok.length, 7);
      assert.ok(recusas.every((r) => /insuficiente/i.test(r.reason.message)), recusas.map((r) => r.reason.message).join('; '));
      const saldo = (await db.dono.query('select saldo from public.produtos where id = $1', [p.id])).rows[0].saldo;
      assert.equal(saldo, 0);
      const saldos = (await db.dono.query('select saldo_apos from public.movimentacoes where produto_id = $1 order by id', [p.id])).rows.map((r) => r.saldo_apos);
      assert.deepEqual(saldos, [7, 6, 5, 4, 3, 2, 1, 0]);
    });
  });
});
