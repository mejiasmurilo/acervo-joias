// Entrada do Cloudflare Workers: a mesma aplicação Express dos testes e do ambiente local.
import { httpServerHandler } from 'cloudflare:node';
import { env } from 'cloudflare:workers';
import { criarApp } from './criarApp.js';

criarApp({
  url: env.SUPABASE_URL?.replace(/\/+$/, ''),
  chave: env.SUPABASE_PUBLISHABLE_KEY,
  permitirLogin: async (req, email) => (await env.LIMITE_LOGIN.limit({ key: `${req.headers['cf-connecting-ip']} ${email}` })).success,
}).listen(3001);  // no Workers a porta é só um identificador
export default httpServerHandler({ port: 3001 });
