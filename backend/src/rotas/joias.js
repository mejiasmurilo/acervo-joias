import express, { Router } from 'express';
import { atualizar, campos, ErroHttp, ok } from '../supabase.js';

const r = Router();
export default r;

r.param('id', (req, res, seguir, id) => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ErroHttp(400, 'id_invalido', 'Identificador inválido.');
  seguir();
});

r.get('/produtos', async (req, res) => res.json(ok(await req.banco.from('v_produtos').select('*'))));

r.get('/produtos/sem-custo', async (req, res) => {
  const linhas = ok(await req.banco.from('produto_custos').select('produto_id').is('custo_medio', null));
  res.json(linhas.map((l) => l.produto_id));
});

// Primeiro passo do cadastro: o banco cria modelo, variante e ID de uma vez.
r.post('/joias', async (req, res) => {
  const { nome, familia_id } = campos(req.body, ['nome', 'familia_id']);
  res.status(201).json(ok(await req.banco.rpc('cadastrar_joia', { p_nome: nome, p_familia_id: familia_id })));
});

// { id da variante: custo médio }. O banco devolve vazio para quem não pode ver custos.
async function custosDoModelo(banco, id) {
  const linhas = ok(await banco.from('produto_custos').select('produto_id, custo_medio, produtos!inner()').eq('produtos.modelo_id', id));
  return Object.fromEntries(linhas.map((c) => [c.produto_id, c.custo_medio]));
}

r.get('/modelos/:id', async (req, res) => {
  const { banco, params: { id } } = req;
  const [modelo, produtos, custos] = await Promise.all([
    banco.from('modelos').select('*').eq('id', id).single().then(ok),
    banco.from('produtos').select('*').eq('modelo_id', id).order('codigo').then(ok),
    custosDoModelo(banco, id),
  ]);
  res.json({ modelo, produtos, custos });
});
r.get('/modelos/:id/custos', async (req, res) => res.json(await custosDoModelo(req.banco, req.params.id)));

r.patch('/modelos/:id', async (req, res) => {
  await atualizar(req.banco, 'modelos', 'id', req.params.id,
    campos(req.body, ['nome', 'familia_id', 'categoria_id', 'material_id', 'observacoes']));
  res.sendStatus(204);
});

r.post('/modelos/:id/variantes', async (req, res) => {
  res.status(201).json(ok(await req.banco.from('produtos').insert({ modelo_id: req.params.id }).select('codigo').single()));
});

r.patch('/produtos/:id', async (req, res) => {
  await atualizar(req.banco, 'produtos', 'id', req.params.id, campos(req.body, [
    'comprimento_mm', 'espessura_mm', 'diametro_mm', 'rosca', 'pedra_mm', 'cor', 'preco_venda',
    'estoque_minimo', 'prazo_reposicao_dias', 'status', 'observacoes',
  ]));
  res.sendStatus(204);
});

r.patch('/produtos/:id/custo', async (req, res) => {
  await atualizar(req.banco, 'produto_custos', 'produto_id', req.params.id, campos(req.body, ['custo_medio']));
  res.sendStatus(204);
});

// Fotos: o corpo é a imagem pura. Cada troca grava um arquivo novo; a foto anterior fica guardada.
const EXTENSOES = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' };
const imagem = express.raw({ type: Object.keys(EXTENSOES), limit: '5mb' });

async function gravarFoto(req, res, tabela, pasta) {
  const tipo = req.headers['content-type'], extensao = EXTENSOES[tipo];
  if (!extensao || !req.body?.length) throw new ErroHttp(415, 'imagem_invalida', 'Envie uma imagem JPG, PNG ou WebP.');
  const caminho = `${pasta}/${Date.now()}.${extensao}`;
  const { error } = await req.banco.storage.from('fotos').upload(caminho, req.body, { contentType: tipo });
  if (error) {
    const negado = /row-level security/.test(error.message);
    throw new ErroHttp(negado ? 403 : 502, negado ? '42501' : 'foto_recusada', error.message);
  }
  await atualizar(req.banco, tabela, 'id', req.params.id, { foto_path: caminho });
  res.status(201).json({ foto_path: caminho });
}

// A consulta antes do envio confirma que o cadastro existe e que a sessão ainda vale.
r.post('/modelos/:id/foto', imagem, async (req, res) => {
  const { id } = ok(await req.banco.from('modelos').select('id').eq('id', req.params.id).single());
  await gravarFoto(req, res, 'modelos', `modelos/${id}`);
});
r.post('/produtos/:id/foto', imagem, async (req, res) => {
  const { id, modelo_id } = ok(await req.banco.from('produtos').select('id, modelo_id').eq('id', req.params.id).single());
  await gravarFoto(req, res, 'produtos', `modelos/${modelo_id}/${id}`);
});
