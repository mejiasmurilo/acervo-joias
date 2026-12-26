import { Router } from 'express';
import { conectar, ErroHttp, ok } from '../supabase.js';

const texto = (valor, nome) => {
  if (typeof valor !== 'string' || !valor.trim()) throw new ErroHttp(400, 'campo_invalido', `Informe ${nome}.`);
  return valor;
};

// Erros de login não trazem o status no resultado, só no próprio erro.
function sessaoDe({ data, error }) {
  if (error) throw new ErroHttp(error.status || 502, error.code ?? null, error.message);
  const { access_token, refresh_token, user } = data.session;
  return { access_token, refresh_token, usuario_id: user.id };
}

export function rotasPublicas(config) {
  const r = Router();
  // O Supabase limita as tentativas por IP, mas agora vê só o IP deste servidor: o limite por pessoa é feito aqui.
  r.post('/entrar', async (req, res) => {
    const email = texto(req.body?.email, 'o e-mail').trim(), password = texto(req.body?.senha, 'a senha');
    if (!await config.permitirLogin(`${req.headers['cf-connecting-ip']} ${email.toLowerCase()}`)) {
      throw new ErroHttp(429, 'muitas_tentativas', 'Muitas tentativas seguidas. Espere um minuto e tente de novo.');
    }
    res.json(sessaoDe(await conectar(config).auth.signInWithPassword({ email, password })));
  });
  r.post('/renovar', async (req, res) => {
    const refresh_token = texto(req.body?.refresh_token, 'a sessão');
    res.json(sessaoDe(await conectar(config).auth.refreshSession({ refresh_token })));
  });
  // Sem redirectTo: o link volta para o Site URL configurado no Supabase.
  r.post('/recuperar-senha', async (req, res) => {
    const { error } = await conectar(config).auth.resetPasswordForEmail(texto(req.body?.email, 'o e-mail').trim());
    if (error) throw new ErroHttp(error.status || 502, error.code ?? null, error.message);
    res.sendStatus(204);
  });
  return r;
}

export function rotasDoUsuario({ url, chave }) {
  const r = Router();
  r.post('/sair', async (req, res) => {
    await req.banco.auth.admin.signOut(req.token);  // apesar do nome, usa só o token da própria pessoa
    res.sendStatus(204);
  });
  r.put('/senha', async (req, res) => {
    const senha = texto(req.body?.senha, 'a senha nova');
    if (senha.length < 8) throw new ErroHttp(400, 'weak_password', 'Use pelo menos 8 caracteres.');
    const resposta = await fetch(`${url}/auth/v1/user`, {
      method: 'PUT',
      headers: { apikey: chave, Authorization: `Bearer ${req.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: senha }),
    });
    if (!resposta.ok) {
      const e = await resposta.json().catch(() => ({}));
      throw new ErroHttp(resposta.status === 403 ? 401 : resposta.status, e.error_code ?? null, e.msg ?? 'Não foi possível salvar a senha.');
    }
    res.sendStatus(204);
  });
  r.get('/eu', async (req, res) => {
    // O id sai do token sem conferir a assinatura: quem confere é o banco, que recusa esta mesma consulta se for falso.
    let id;
    try { id = JSON.parse(Buffer.from(req.token.split('.')[1], 'base64url')).sub; } catch { /* token malformado */ }
    if (!id) throw new ErroHttp(401, 'sem_sessao', 'Entre no sistema para continuar.');
    res.json(ok(await req.banco.from('perfis').select('user_id, nome, papel, ativo').eq('user_id', id).maybeSingle()));
  });
  return r;
}
