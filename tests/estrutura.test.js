// Testes das regras da Etapa 2 contra um PostgreSQL 17 real. Todos os dados aqui são fictícios de teste.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { iniciarBanco, movimentar } from './banco.js';

describe('Estrutura de dados', () => {
  let db, adm, ger, pro1, pro2, semPerfil, anon, famA, famB, admId, pro1Id;

  const umaLinha = async (c, sql, params) => (await c.query(sql, params)).rows[0];
  const novaJoia = (c, nome, familia) => umaLinha(c, 'select * from public.cadastrar_joia($1, $2)', [nome, familia]);
  const saldo = async (id) => (await umaLinha(db.dono, 'select saldo from public.produtos where id = $1', [id])).saldo;
  const numero = (codigo) => Number(codigo.split('-')[1]);

  // Produto de teste com preço e estoque iniciais.
  async function produtoComEstoque(qtd, custo = 10, preco = 50) {
    const p = await novaJoia(adm, 'Joia teste', famA);
    await adm.query('update public.produtos set preco_venda = $1 where id = $2', [preco, p.id]);
    if (qtd) await movimentar(adm, p.id, 'ENTRADA_COMPRA', qtd, { p_custo_unitario: custo });
    return p;
  }

  before(async () => {
    db = await iniciarBanco();
    admId = await db.criarUsuario('adm', 'administrador');
    pro1Id = await db.criarUsuario('pro1', 'profissional');
    const gerId = await db.criarUsuario('ger', 'gerencia');
    const pro2Id = await db.criarUsuario('pro2', 'profissional');
    const semPerfilId = await db.criarUsuario('sem-perfil', null);
    [adm, ger, pro1, pro2, semPerfil, anon] = await Promise.all(
      [admId, gerId, pro1Id, pro2Id, semPerfilId, 'anon'].map(db.como));
    const ins = 'insert into public.familias (nome, prefixo, campos_tecnicos) values ($1, $2, $3) returning id';
    famA = (await umaLinha(adm, ins, ['Família teste A', 'TSA', '{comprimento_mm,espessura_mm,rosca}'])).id;
    famB = (await umaLinha(adm, ins, ['Família teste B', 'TSB', '{diametro_mm}'])).id;
  });

  after(() => db?.parar());

  describe('IDs', () => {
    it('gera IDs sequenciais por família no formato PRE-0001', async () => {
      assert.equal((await novaJoia(adm, 'Joia teste 1', famA)).codigo, 'TSA-0001');
      assert.equal((await novaJoia(adm, 'Joia teste 2', famA)).codigo, 'TSA-0002');
      assert.equal((await novaJoia(adm, 'Joia teste 3', famB)).codigo, 'TSB-0001');
    });

    it('ID é permanente, ignorado na criação e nunca reutilizado', async () => {
      const p = await novaJoia(adm, 'Joia teste', famA);
      await assert.rejects(adm.query("update public.produtos set codigo = 'TSA-9999' where id = $1", [p.id]), /permission denied/);
      await assert.rejects(db.dono.query("update public.produtos set codigo = 'TSA-9999' where id = $1", [p.id]), /permanente/);

      // Mesmo o dono do banco tentando forçar um código recebe o próximo da sequência.
      const forcado = await umaLinha(db.dono,
        "insert into public.produtos (modelo_id, codigo) values ($1, 'FALSO-1') returning codigo", [p.modelo_id]);
      assert.equal(numero(forcado.codigo), numero(p.codigo) + 1);

      await adm.query("update public.produtos set status = 'arquivado' where codigo = $1", [forcado.codigo]);
      const depois = await novaJoia(adm, 'Joia teste', famA);
      assert.equal(numero(depois.codigo), numero(forcado.codigo) + 1);
    });

    it('valida o prefixo e bloqueia a troca depois de gerar IDs', async () => {
      const ins = 'insert into public.familias (nome, prefixo) values ($1, $2) returning id';
      await assert.rejects(adm.query(ins, ['Teste minúsculo', 'ts1']), /familias_prefixo_check/);
      await assert.rejects(adm.query(ins, ['Teste duplicado', 'TSA']), /duplicate key/);
      await assert.rejects(adm.query("update public.familias set prefixo = 'TSX' where id = $1", [famA]), /já gerou IDs/);

      const nova = (await umaLinha(adm, ins, ['Família teste C', 'TSC'])).id;
      await adm.query("update public.familias set prefixo = 'TSD' where id = $1", [nova]);  // sem IDs ainda: pode

      await assert.rejects(adm.query('update public.familias set proximo_numero = 1 where id = $1', [famA]), /permission denied/);
      await assert.rejects(db.dono.query('update public.familias set proximo_numero = 1 where id = $1', [famA]), /só pode avançar/);
    });

    it('gera IDs únicos com cadastros simultâneos', async () => {
      const clientes = await Promise.all(Array.from({ length: 10 }, () => db.como(admId)));
      const criados = await Promise.all(clientes.map((c, i) => novaJoia(c, `Joia simultânea ${i}`, famB)));
      const numeros = criados.map((p) => numero(p.codigo)).sort((a, b) => a - b);
      assert.equal(new Set(numeros).size, 10);
      assert.equal(numeros[9] - numeros[0], 9);  // sem buracos
    });
  });

  describe('Estoque', () => {
    it('o saldo não pode ser alterado diretamente', async () => {
      const p = await produtoComEstoque(5);
      await assert.rejects(adm.query('update public.produtos set saldo = 99 where id = $1', [p.id]), /permission denied/);
      await assert.rejects(db.dono.query('update public.produtos set saldo = 99 where id = $1', [p.id]), /só pode mudar por uma movimentação/);
      assert.equal(await saldo(p.id), 5);
    });

    it('entradas atualizam o saldo e o custo médio ponderado', async () => {
      const p = await produtoComEstoque(10, 5);
      await movimentar(adm, p.id, 'ENTRADA_COMPRA', 10, { p_custo_unitario: 7 });
      assert.equal(await saldo(p.id), 20);
      const custo = await umaLinha(db.dono, 'select custo_medio, ultimo_custo from public.produto_custos where produto_id = $1', [p.id]);
      assert.equal(custo.custo_medio, '6.0000');
      assert.equal(custo.ultimo_custo, '7.00');
      await assert.rejects(movimentar(adm, p.id, 'ENTRADA_COMPRA', 1), /custo unitário/);
    });

    it('a saída usa o preço de venda, grava o custo e nunca deixa o saldo negativo', async () => {
      const p = await produtoComEstoque(20, 6);
      const s = await movimentar(pro1, p.id, 'SAIDA_ATENDIMENTO', 3);
      assert.equal(s.preco_unitario, '50.00');
      assert.equal(s.saldo_apos, 17);
      assert.equal(s.responsavel_id, pro1Id);
      const custo = await umaLinha(db.dono, 'select custo_unitario from public.movimentacao_custos where movimentacao_id = $1', [s.id]);
      assert.equal(custo.custo_unitario, '6.0000');

      await assert.rejects(movimentar(pro1, p.id, 'SAIDA_ATENDIMENTO', 100), /Estoque insuficiente/);
      assert.equal(await saldo(p.id), 17);

      const semPreco = await novaJoia(adm, 'Joia teste sem preço', famA);
      await movimentar(adm, semPreco.id, 'ENTRADA_COMPRA', 1, { p_custo_unitario: 1 });
      await assert.rejects(movimentar(pro1, semPreco.id, 'SAIDA_ATENDIMENTO', 1), /não tem preço de venda/);
    });

    it('reenviar com a mesma chave não duplica a saída', async () => {
      const p = await produtoComEstoque(5);
      const chave = randomUUID();
      const a = await movimentar(pro1, p.id, 'SAIDA_ATENDIMENTO', 1, { p_chave: chave });
      const b = await movimentar(pro1, p.id, 'SAIDA_ATENDIMENTO', 1, { p_chave: chave });
      assert.equal(a.id, b.id);
      assert.equal(await saldo(p.id), 4);
    });

    it('o estorno devolve o saldo uma única vez', async () => {
      const p = await produtoComEstoque(5);
      const s = await movimentar(adm, p.id, 'SAIDA_ATENDIMENTO', 2);
      const e = await movimentar(adm, p.id, 'ESTORNO', null, { p_estorno_de: s.id });
      assert.equal(e.delta, 2);
      assert.equal(e.preco_unitario, s.preco_unitario);
      assert.equal(await saldo(p.id), 5);
      await assert.rejects(movimentar(adm, p.id, 'ESTORNO', null, { p_estorno_de: s.id }), /já foi estornado/);
      await assert.rejects(movimentar(adm, p.id, 'ESTORNO', null, { p_estorno_de: e.id }), /não pode ser estornado/);
    });

    it('o ajuste aceita diferença positiva ou negativa, nunca zero', async () => {
      const p = await produtoComEstoque(5);
      await movimentar(adm, p.id, 'AJUSTE_INVENTARIO', -2);
      await movimentar(adm, p.id, 'AJUSTE_INVENTARIO', 1);
      assert.equal(await saldo(p.id), 4);
      await assert.rejects(movimentar(adm, p.id, 'AJUSTE_INVENTARIO', 0), /diferença do ajuste/);
      await assert.rejects(movimentar(adm, p.id, 'AJUSTE_INVENTARIO', -5), /Estoque insuficiente/);
    });

    it('produto arquivado não recebe movimentação', async () => {
      const p = await produtoComEstoque(1);
      await adm.query("update public.produtos set status = 'arquivado' where id = $1", [p.id]);
      await assert.rejects(movimentar(pro1, p.id, 'SAIDA_ATENDIMENTO', 1), /arquivado/);
    });

    it('só uma de várias saídas simultâneas leva a última unidade', async () => {
      const p = await produtoComEstoque(1);
      const clientes = await Promise.all(Array.from({ length: 8 }, () => db.como(pro1Id)));
      const resultados = await Promise.allSettled(clientes.map((c) => movimentar(c, p.id, 'SAIDA_ATENDIMENTO', 1)));
      const ok = resultados.filter((r) => r.status === 'fulfilled');
      const falhas = resultados.filter((r) => r.status === 'rejected');
      assert.equal(ok.length, 1);
      assert.ok(falhas.every((r) => /Estoque insuficiente/.test(r.reason.message)));
      assert.equal(await saldo(p.id), 0);
      const { n } = await umaLinha(db.dono, "select count(*)::int n from public.movimentacoes where produto_id = $1 and tipo = 'SAIDA_ATENDIMENTO'", [p.id]);
      assert.equal(n, 1);
    });

    it('movimentações e auditoria são permanentes, até para o dono do banco', async () => {
      const p = await produtoComEstoque(1);
      await assert.rejects(db.dono.query('update public.movimentacoes set quantidade = 9 where produto_id = $1', [p.id]), /permanentes/);
      await assert.rejects(db.dono.query('delete from public.movimentacoes where produto_id = $1', [p.id]), /permanentes/);
      await assert.rejects(db.dono.query('delete from public.movimentacao_custos'), /permanentes/);
      await assert.rejects(db.dono.query('delete from public.auditoria'), /permanentes/);
      await assert.rejects(db.dono.query('truncate public.auditoria'), /permanentes/);
    });
  });

  describe('Permissões', () => {
    it('cada perfil só vê e faz o que lhe cabe', async () => {
      const p = await produtoComEstoque(10);
      await movimentar(pro1, p.id, 'SAIDA_ATENDIMENTO', 1);
      await movimentar(pro2, p.id, 'SAIDA_ATENDIMENTO', 1);
      const contar = async (c, tabela) => (await c.query(`select * from public.${tabela}`)).rowCount;

      // Profissional: catálogo sim; custo, fornecedores e auditoria não; só as próprias movimentações.
      assert.ok(await contar(pro1, 'produtos') > 0);
      for (const t of ['produto_custos', 'movimentacao_custos', 'fornecedores', 'auditoria']) {
        assert.equal(await contar(pro1, t), 0, t);
      }
      const movs = (await pro1.query('select responsavel_id from public.movimentacoes')).rows;
      assert.ok(movs.length > 0 && movs.every((m) => m.responsavel_id === pro1Id));
      await assert.rejects(movimentar(pro1, p.id, 'ENTRADA_COMPRA', 1, { p_custo_unitario: 1 }), /não pode registrar/);
      await assert.rejects(movimentar(pro1, p.id, 'AJUSTE_INVENTARIO', 1), /não pode registrar/);
      await assert.rejects(pro1.query("insert into public.familias (nome, prefixo) values ('X', 'XXX')"), /row-level security/);
      await assert.rejects(novaJoia(pro1, 'Joia teste', famA), /row-level security/);
      assert.equal((await pro1.query('update public.produtos set preco_venda = 1 where id = $1', [p.id])).rowCount, 0);

      // Gerência: lê tudo, não movimenta.
      assert.ok(await contar(ger, 'produto_custos') > 0);
      assert.ok(await contar(ger, 'movimentacoes') > movs.length);
      await assert.rejects(movimentar(ger, p.id, 'SAIDA_ATENDIMENTO', 1), /não pode registrar/);

      // Sem perfil e sem login: nada.
      assert.equal(await contar(semPerfil, 'produtos'), 0);
      await assert.rejects(movimentar(semPerfil, p.id, 'SAIDA_ATENDIMENTO', 1), /sem perfil ativo/);
      await assert.rejects(anon.query('select * from public.produtos'), /permission denied/);
      await assert.rejects(movimentar(anon, p.id, 'SAIDA_ATENDIMENTO', 1), /permission denied/);
    });
  });

  describe('Cadastro progressivo e auditoria', () => {
    it('aponta o que falta no cadastro conforme a família', async () => {
      const pendencias = async (id) =>
        (await umaLinha(adm, 'select campos_pendentes from public.v_produtos where id = $1', [id])).campos_pendentes.sort();

      const a = await novaJoia(adm, 'Joia teste incompleta', famA);
      assert.deepEqual(await pendencias(a.id),
        ['categoria', 'comprimento_mm', 'espessura_mm', 'foto', 'material', 'preco_venda']);  // rosca é opcional

      const b = await novaJoia(adm, 'Joia teste incompleta', famB);
      assert.deepEqual(await pendencias(b.id), ['categoria', 'diametro_mm', 'foto', 'material', 'preco_venda']);

      const cat = (await umaLinha(adm, "insert into public.categorias (nome) values ('Categoria teste') returning id")).id;
      const mat = (await umaLinha(adm, "select id from public.materiais where nome = 'Titânio'")).id;
      await adm.query('update public.modelos set categoria_id = $1, material_id = $2, foto_path = $3 where id = $4',
        [cat, mat, 'teste/foto.webp', a.modelo_id]);
      await adm.query("update public.produtos set comprimento_mm = 8, espessura_mm = 1.2, rosca = 'interna', preco_venda = 40 where id = $1", [a.id]);
      assert.deepEqual(await pendencias(a.id), []);
    });

    it('registra quem alterou o cadastro, mas não repete as mudanças de saldo', async () => {
      const p = await produtoComEstoque(0);
      await adm.query('update public.produtos set preco_venda = 60 where id = $1', [p.id]);
      const contarUpdates = async () => (await umaLinha(db.dono,
        "select count(*)::int n from public.auditoria where tabela = 'produtos' and registro_id = $1 and acao = 'UPDATE'", [p.id])).n;

      const ultimo = await umaLinha(adm,
        "select * from public.auditoria where tabela = 'produtos' and registro_id = $1 order by id desc limit 1", [p.id]);
      assert.equal(ultimo.usuario_id, admId);
      assert.equal(ultimo.antes.preco_venda, 50);
      assert.equal(ultimo.depois.preco_venda, 60);

      const antes = await contarUpdates();
      await movimentar(adm, p.id, 'ENTRADA_COMPRA', 3, { p_custo_unitario: 2 });
      assert.equal(await contarUpdates(), antes);
    });
  });

  describe('Fotos', () => {
    const enviar = (c, nome) => c.query("insert into storage.objects (bucket_id, name) values ('fotos', $1)", [nome]);

    it('só o administrador envia fotos; quem tem perfil vê, quem não tem não vê', async () => {
      await enviar(adm, 'teste/a.webp');
      await assert.rejects(enviar(pro1, 'teste/b.webp'), /row-level security/);
      await assert.rejects(enviar(ger, 'teste/c.webp'), /row-level security/);
      const ver = async (c) => (await c.query("select name from storage.objects where bucket_id = 'fotos'")).rows.length;
      assert.equal(await ver(pro1), 1);
      assert.equal(await ver(semPerfil), 0);
      assert.equal(await ver(anon), 0);
    });
  });

  describe('Etapa 4', () => {
    it('profissional vê o estorno da própria saída, mas não lançamentos de outros', async () => {
      const p = await produtoComEstoque(5);
      const minha = await movimentar(pro1, p.id, 'SAIDA_ATENDIMENTO', 1);
      const doOutro = await movimentar(pro2, p.id, 'SAIDA_ATENDIMENTO', 1);
      const estorno = await movimentar(adm, p.id, 'ESTORNO', 1, { p_estorno_de: minha.id });
      await movimentar(adm, p.id, 'ESTORNO', 1, { p_estorno_de: doOutro.id });
      const vistos = (await pro1.query('select id from public.movimentacoes where produto_id = $1 order by id', [p.id]))
        .rows.map((r) => Number(r.id));
      assert.deepEqual(vistos, [Number(minha.id), Number(estorno.id)]);
    });

    it('erros do app: qualquer perfil registra, só o administrador lê, ninguém altera', async () => {
      await pro1.query("insert into public.erros_app (tela, mensagem) values ('#/teste', 'Falha de teste')");
      const ultimo = await umaLinha(adm, "select * from public.erros_app order by id desc limit 1");
      assert.equal(ultimo.usuario_id, pro1Id);
      assert.equal((await pro1.query('select * from public.erros_app')).rows.length, 0);
      await assert.rejects(pro1.query("insert into public.erros_app (usuario_id, mensagem) values ($1, 'x')", [admId]), /permission denied/);
      await assert.rejects(anon.query("insert into public.erros_app (mensagem) values ('x')"), /permission denied/);
      await assert.rejects(adm.query("update public.erros_app set mensagem = 'y'"), /permission denied/);
      await assert.rejects(db.dono.query("delete from public.erros_app"), /permanentes/);
    });
  });

  describe('Etapa 5 (Excel)', () => {
    const dados = async (chave, conjunto) =>
      (await umaLinha(anon, 'select public.excel_dados($1, $2) as d', [chave, conjunto])).d;

    it('só o administrador gera e revoga códigos; o código vale só até ser revogado', async () => {
      await assert.rejects(ger.query("select public.gerar_chave_excel('x')"), /Só o administrador/);
      await assert.rejects(anon.query("select public.gerar_chave_excel('x')"), /permission denied/);
      const { chave } = await umaLinha(adm, "select public.gerar_chave_excel('Planilha da gerência') as chave");
      assert.match(chave, /^xl_[0-9a-f]{64}$/);
      assert.ok(Array.isArray(await dados(chave, 'catalogo')));

      const linha = await umaLinha(adm, 'select id, final, ultimo_uso from public.chaves_excel order by id desc limit 1');
      assert.equal(linha.final, chave.slice(-4));
      assert.ok(linha.ultimo_uso, 'registra o último uso');
      await assert.rejects(adm.query('select hash from public.chaves_excel'), /permission denied/);
      assert.equal((await ger.query('select id from public.chaves_excel')).rows.length, 0);

      await assert.rejects(dados('xl_' + '0'.repeat(64), 'catalogo'), /inválido ou revogado/);
      await assert.rejects(dados(null, 'catalogo'), /inválido ou revogado/);
      await assert.rejects(dados(chave, 'chaves_excel'), /Conjunto de dados desconhecido/);
      await assert.rejects(dados(chave, 'catalogo; drop table x'), /Conjunto de dados desconhecido/);

      await assert.rejects(pro1.query('select public.revogar_chave_excel($1)', [linha.id]), /Só o administrador/);
      await adm.query('select public.revogar_chave_excel($1)', [linha.id]);
      await assert.rejects(dados(chave, 'catalogo'), /inválido ou revogado/);
      await assert.rejects(db.dono.query('delete from public.chaves_excel'), /permanentes/);
    });

    it('relatórios: venda estornada não conta como faturamento e o estoque fecha com o saldo', async () => {
      const { chave } = await umaLinha(adm, "select public.gerar_chave_excel('Teste') as chave");
      const p = await produtoComEstoque(10, 20, 50);            // compra de 10 a R$ 20
      await movimentar(pro1, p.id, 'SAIDA_ATENDIMENTO', 2);     // venda de 2 a R$ 50
      const errada = await movimentar(pro1, p.id, 'SAIDA_ATENDIMENTO', 3);
      await movimentar(adm, p.id, 'ESTORNO', 0, { p_estorno_de: errada.id });

      const movs = (await dados(chave, 'movimentacoes')).filter((m) => m.codigo === p.codigo);
      assert.equal(movs.length, 4);
      assert.equal(movs.find((m) => m.lancamento === Number(errada.id)).estornado, 'Sim');
      assert.equal(movs.reduce((s, m) => s + m.unidades_vendidas, 0), 2);
      assert.equal(movs.reduce((s, m) => s + Number(m.faturamento), 0), 100);
      assert.equal(movs.reduce((s, m) => s + Number(m.custo_das_vendas), 0), 40);
      assert.equal(movs.reduce((s, m) => s + Number(m.valor_comprado), 0), 200);

      const est = (await dados(chave, 'estoque')).find((e) => e.codigo === p.codigo);
      assert.equal(est.saldo, 8);
      assert.equal(Number(est.valor_investido), 160);
      assert.equal(Number(est.valor_potencial), 400);
      assert.equal(est.dias_sem_venda, 0);

      // O estoque no fim do último mês é a soma de todos os saldos.
      const meses = await dados(chave, 'resumo_mensal');
      const total = Number((await umaLinha(db.dono, 'select sum(saldo) as s from public.produtos')).s);
      assert.equal(Number(meses.at(-1).unidades_em_estoque), total);

      const cat = (await dados(chave, 'catalogo')).find((c) => c.codigo === p.codigo);
      assert.equal(cat.situacao, 'Disponível');
      assert.match(cat.pendencias, /Comprimento/);
    });
  });
  describe('Etapa 6 (rotatividade e compras)', () => {
    // Recua a data de um lançamento: os testes precisam de histórico, e o histórico é imutável até para o dono.
    const recuar = (id, dias) => db.dono.query(
      `set session_replication_role = replica;
       update public.movimentacoes set registrado_em = now() - interval '${Number(dias)} days' where id = ${Number(id)};
       set session_replication_role = origin;`);
    const comprar = async (p, qtd, dias, extras = {}) =>
      recuar((await movimentar(adm, p.id, 'ENTRADA_COMPRA', qtd, { p_custo_unitario: 10, ...extras })).id, dias);
    const vender = async (p, qtd, dias) =>
      recuar((await movimentar(adm, p.id, 'SAIDA_ATENDIMENTO', qtd, { p_preco_unitario: 50 })).id, dias);
    const analise = async () => Object.fromEntries(
      (await adm.query('select * from public.analise_estoque()')).rows.map((r) => [r.codigo, r]));

    it('classifica, calcula indicadores e sugere a ação certa', async () => {
      const alta = await novaJoia(adm, 'Joia teste alta', famA);
      await comprar(alta, 20, 60);
      for (const d of [50, 40, 30, 20, 10]) await vender(alta, 2, d);
      await adm.query('update public.produtos set estoque_minimo = 8 where id = $1', [alta.id]);

      const parada = await novaJoia(adm, 'Joia teste parada', famA);
      await comprar(parada, 5, 100);

      const nova = await novaJoia(adm, 'Joia teste nova', famA);
      await comprar(nova, 5, 10);
      await vender(nova, 1, 5);

      const encalhada = await novaJoia(adm, 'Joia teste encalhada', famA);
      await comprar(encalhada, 30, 170);
      await vender(encalhada, 1, 100);

      const forn = (await umaLinha(adm,
        "insert into public.fornecedores (nome, prazo_reposicao_dias) values ('Fornecedor teste', 20) returning id")).id;
      const esgotou = await novaJoia(adm, 'Joia teste esgotou', famA);
      await comprar(esgotou, 3, 100, { p_fornecedor_id: forn });
      await vender(esgotou, 3, 70);

      const antiga = await novaJoia(adm, 'Joia teste venda antiga', famA);
      await comprar(antiga, 4, 300);
      await vender(antiga, 1, 200);                       // fora do período de 180 dias

      const descontinuada = await produtoComEstoque(2);
      await adm.query("update public.produtos set status = 'descontinuado' where id = $1", [descontinuada.id]);
      const semEstoque = await novaJoia(adm, 'Joia teste nunca comprada', famA);

      const a = await analise();
      const r = a[alta.codigo];
      assert.equal(r.classificacao, 'Alta');
      assert.equal(Number(r.media_mensal), 5);            // 10 vendas em 60 dias com estoque
      assert.equal(Math.round(r.dias_com_estoque), 60);
      assert.equal(Number(r.estoque_medio), 15);          // (20+18+16+14+12+10) × 10 dias / 60
      assert.equal(Number(r.giro_anual), 4.1);            // 10 / 15 × 365 / 60
      assert.equal(r.permanencia_dias, 90);
      assert.equal(r.cobertura_dias, 60);
      assert.equal(r.dias_desde_ultima_venda, 10);
      assert.equal(r.dados_suficientes, true);
      assert.equal(r.acao, 'Comprar');                    // ponto = 5/30 × 15 + 8 = 10,5 >= saldo 10
      assert.equal(r.quantidade_sugerida, 6);             // alvo = 5/30 × 45 + 8 = 15,5
      assert.equal(r.origem_prazo, 'padrão');
      assert.equal(Number(r.custo_estimado), 60);
      assert.match(r.justificativa, /Saldo de 10 un., para cerca de 60 dias de vendas; a entrega leva 15 dias \(prazo padrão\).*Média de 5 vendas/);

      assert.equal(a[parada.codigo].classificacao, 'Sem movimentação');
      assert.equal(a[parada.codigo].acao, 'Suspender reposição');
      assert.match(a[parada.codigo].justificativa, /Nenhuma venda nos últimos 180 dias, com 100 dias de estoque/);

      assert.equal(a[nova.codigo].dados_suficientes, false);
      assert.equal(a[nova.codigo].classificacao, 'Média');  // 1 venda em 10 dias = 3 por mês
      assert.equal(a[nova.codigo].acao, 'Monitorar');
      assert.match(a[nova.codigo].aviso, /só por 10 dias/);
      assert.match(a[nova.codigo].justificativa, /provisória/);

      assert.equal(a[encalhada.codigo].classificacao, 'Baixa');
      assert.equal(a[encalhada.codigo].acao, 'Reduzir compras');

      const e = a[esgotou.codigo];                         // só os 30 dias com estoque contam
      assert.equal(Number(e.media_mensal), 3);
      assert.equal(e.acao, 'Comprar');
      assert.equal(e.prazo_reposicao_dias, 20);
      assert.equal(e.origem_prazo, 'de Fornecedor teste');
      assert.equal(e.quantidade_sugerida, 5);              // 0,1 × (20 + 30)

      assert.equal(a[antiga.codigo].unidades_vendidas, 0);
      assert.equal(a[antiga.codigo].dias_desde_ultima_venda, 200);
      assert.equal(a[descontinuada.codigo].acao, 'Suspender reposição');
      assert.equal(a[semEstoque.codigo].acao, 'Monitorar');
      assert.match(a[semEstoque.codigo].justificativa, /Ainda não entrou/);

      // Critérios editáveis: com período de 90 dias, a encalhada (última venda há 100) fica sem movimentação.
      await adm.query('update public.config_estoque set periodo_dias = 90');
      assert.equal((await analise())[encalhada.codigo].classificacao, 'Sem movimentação');
      await adm.query('update public.config_estoque set periodo_dias = 180');
    });

    it('protege a análise e os critérios', async () => {
      assert.ok((await ger.query('select * from public.analise_estoque()')).rowCount > 0);
      await assert.rejects(pro1.query('select * from public.analise_estoque()'), /administração e a gerência/);
      await assert.rejects(semPerfil.query('select * from public.analise_estoque()'), /administração e a gerência/);
      await assert.rejects(anon.query('select * from public.analise_estoque()'), /permission denied/);

      assert.equal((await ger.query('select * from public.config_estoque')).rowCount, 1);
      assert.equal((await pro1.query('select * from public.config_estoque')).rowCount, 0);
      assert.equal((await ger.query('update public.config_estoque set periodo_dias = 30')).rowCount, 0);
      await assert.rejects(adm.query('update public.config_estoque set media_vendas_mes = 5'), /check/);
      await assert.rejects(db.dono.query('delete from public.config_estoque'), /permanentes/);
      const aud = await umaLinha(db.dono, "select count(*)::int as n from public.auditoria where tabela = 'config_estoque'");
      assert.ok(aud.n >= 2);
    });
  });
});
