// Entrada da Vercel (projeto do backend): a mesma aplicação Express dos testes e do ambiente local.
import express from 'express';  // a Vercel só reconhece como entrada um arquivo que importe o express
import { criarApp } from './criarApp.js';

// shortcut: a contagem fica na memória de cada instância; usar o Firewall da Vercel se houver ataque de verdade.
const tentativas = new Map();
let minuto;
export function permitirLogin(req, email) {
  const agora = Math.floor(Date.now() / 60_000);
  if (agora !== minuto) { tentativas.clear(); minuto = agora; }
  const quem = `${req.headers['x-real-ip']} ${email}`;  // pelo site, o IP pode ser o da própria Vercel: aí o limite vale por e-mail
  tentativas.set(quem, (tentativas.get(quem) ?? 0) + 1);
  return tentativas.get(quem) <= 10;
}

const app = express();
app.disable('x-powered-by');
app.use(criarApp({
  url: process.env.SUPABASE_URL?.trim().replace(/\/+$/, ''),
  // PUBLISHABLE é o nome novo da chave pública, preenchido pela integração Vercel + Supabase; ANON é o antigo.
  chave: (process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY)?.trim(),
  permitirLogin,
}));
export default app;
