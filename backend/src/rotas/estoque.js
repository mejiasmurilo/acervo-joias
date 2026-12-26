import { Router } from 'express';
import { atualizar, campos, ErroHttp, ok } from '../supabase.js';

const r = Router();
export default r;

// shortcut: só os lançamentos mais recentes; paginar se o filtro por período deixar de bastar.
export const LIMITE = 300;

r.get('/tipos-movimentacao', async (req, res) =>
  res.json(ok(await req.banco.from('tipos_movimentacao').select('*').order('codigo'))));

r.get('/movimentacoes', async (req, res) => {
  const { codigo, tipo, responsavel, de, ate } = req.query;
  if ([codigo, tipo, responsavel, de, ate].some((v) => v !== undefined && typeof v !== 'string')) {
    throw new ErroHttp(400, 'filtro_invalido', 'Filtro inválido.');
  }
  // Uma linha além do limite: é como sabemos que há mais.
  let q = req.banco.from('movimentacoes').select('*, produtos!inner(codigo, modelo_id, modelos(nome))')
    .order('registrado_em', { ascending: false }).order('id', { ascending: false }).limit(LIMITE + 1);
  if (codigo) q = q.ilike('produtos.codigo', `${codigo}%`);
  if (tipo) q = q.eq('tipo', tipo);
  if (responsavel) q = q.eq('responsavel_id', responsavel);
  if (de) q = q.gte('registrado_em', de);
  if (ate) q = q.lt('registrado_em', ate);
  const linhas = ok(await q);
  // Quais destes já foram estornados (o estorno pode estar fora do filtro, por isso consulta à parte).
  const ids = linhas.filter((l) => l.tipo !== 'ESTORNO').map((l) => l.id);
  const estornos = ids.length ? ok(await req.banco.from('movimentacoes').select('estorno_de').in('estorno_de', ids)) : [];
  res.json({ linhas: linhas.slice(0, LIMITE), ha_mais: linhas.length > LIMITE, estornados: estornos.map((e) => e.estorno_de) });
});

// Saldo, custo médio, permissão e repetição são resolvidos no banco, numa transação com a linha travada.
r.post('/movimentacoes', async (req, res) => {
  const dados = campos(req.body, ['produto_id', 'tipo', 'quantidade', 'chave', 'custo_unitario', 'preco_unitario',
    'fornecedor_id', 'estorno_de', 'observacoes']);
  const parametros = Object.fromEntries(Object.entries(dados).map(([nome, valor]) => [`p_${nome}`, valor]));
  res.status(201).json(ok(await req.banco.rpc('registrar_movimentacao', parametros)));
});

r.get('/analise', async (req, res) => {
  const [linhas, criterios] = await Promise.all([
    req.banco.rpc('analise_estoque').then(ok),
    req.banco.from('config_estoque').select('*').single().then(ok),
  ]);
  res.json({ linhas, criterios });
});

r.patch('/criterios', async (req, res) => {
  await atualizar(req.banco, 'config_estoque', 'id', true, campos(req.body, ['periodo_dias', 'alta_vendas_mes', 'media_vendas_mes',
    'exposicao_minima_dias', 'dias_para_suspender', 'cobertura_alvo_dias', 'prazo_padrao_dias', 'fator_excesso']));
  res.sendStatus(204);
});
