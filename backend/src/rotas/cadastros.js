import { Router } from 'express';
import { atualizar, campos, ok } from '../supabase.js';

// Nada é apagado: itens são desativados (ativo = false).
const TABELAS = {
  familias: ['nome', 'prefixo', 'campos_tecnicos', 'ativo'],
  categorias: ['nome', 'ativo'],
  materiais: ['nome', 'ativo'],
  fornecedores: ['nome', 'prazo_reposicao_dias', 'contato', 'ativo'],
};

export default function cadastros({ url, chave }) {
  const r = Router();
  for (const [tabela, colunas] of Object.entries(TABELAS)) {
    r.get(`/${tabela}`, async (req, res) => {
      const q = req.banco.from(tabela).select('*').order('nome');
      res.json(ok(await (req.query.ativo === 'true' ? q.eq('ativo', true) : q)));
    });
    r.post(`/${tabela}`, async (req, res) => {
      ok(await req.banco.from(tabela).insert(campos(req.body, colunas)));
      res.sendStatus(201);
    });
    r.patch(`/${tabela}/:id`, async (req, res) => {
      await atualizar(req.banco, tabela, 'id', req.params.id, campos(req.body, colunas));
      res.sendStatus(204);
    });
  }

  r.get('/chaves-excel', async (req, res) => res.json(ok(await req.banco.from('chaves_excel')
    .select('id, descricao, final, criada_em, ultimo_uso, revogada_em').order('id'))));
  // O que se cola na aba CONEXÃO: a planilha lê direto do Supabase, por isso leva o endereço e a chave pública dele.
  r.post('/chaves-excel', async (req, res) => {
    const codigo = ok(await req.banco.rpc('gerar_chave_excel', { p_descricao: campos(req.body, ['descricao']).descricao }));
    res.status(201).json({ codigo: [url, chave, codigo].join('|') });
  });
  r.post('/chaves-excel/:id/revogar', async (req, res) => {
    ok(await req.banco.rpc('revogar_chave_excel', { p_id: req.params.id }));
    res.sendStatus(204);
  });
  return r;
}
