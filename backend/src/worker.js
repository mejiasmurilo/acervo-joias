// Entrada do Cloudflare Workers: a mesma aplicação Express dos testes e do ambiente local.
import { httpServerHandler } from 'cloudflare:node';
import { env } from 'cloudflare:workers';
import { criarApp } from './app.js';

criarApp({
  url: env.SUPABASE_URL?.replace(/\/+$/, ''),
  chave: env.SUPABASE_ANON_KEY,
  permitirLogin: async (key) => (await env.LIMITE_LOGIN.limit({ key })).success,
}).listen(3001);  // no Workers a porta é só um identificador
export default httpServerHandler({ port: 3001 });
