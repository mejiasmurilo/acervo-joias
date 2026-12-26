import { Router } from 'express';
import { atualizar, campos, ok } from '../supabase.js';

const r = Router();
export default r;

r.get('/perfis', async (req, res) => res.json(ok(await req.banco.from('perfis').select('user_id, nome'))));

r.get('/equipe', async (req, res) => {
  const [contas, erros] = await Promise.all([
    req.banco.rpc('contas_de_acesso').then(ok),
    req.banco.from('erros_app').select('id, usuario_id, ocorrido_em, tela, codigo, mensagem')
      .order('ocorrido_em', { ascending: false }).limit(100).then(ok),
  ]);
  res.json({ contas, erros });
});

r.post('/perfis', async (req, res) => {
  ok(await req.banco.from('perfis').insert(campos(req.body, ['user_id', 'nome', 'papel'])));
  res.sendStatus(201);
});
r.patch('/perfis/:id', async (req, res) => {
  await atualizar(req.banco, 'perfis', 'user_id', req.params.id, campos(req.body, ['nome', 'papel', 'ativo']));
  res.sendStatus(204);
});

r.post('/erros', async (req, res) => {
  ok(await req.banco.from('erros_app').insert(campos(req.body, ['tela', 'codigo', 'mensagem'])));
  res.sendStatus(204);
});
