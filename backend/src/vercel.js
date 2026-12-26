// Entrada da Vercel: a mesma aplicação Express dos testes e do ambiente local. Usada por frontend/api/index.js.
import { criarApp } from './app.js';

// shortcut: a contagem fica na memória de cada instância; usar o Firewall da Vercel se houver ataque de verdade.
const tentativas = new Map();
let minuto;
export function permitirLogin(req, email) {
  const agora = Math.floor(Date.now() / 60_000);
  if (agora !== minuto) { tentativas.clear(); minuto = agora; }
  const quem = `${req.headers['x-real-ip']} ${email}`;  // a Vercel preenche o x-real-ip; o visitante não consegue forjar
  tentativas.set(quem, (tentativas.get(quem) ?? 0) + 1);
  return tentativas.get(quem) <= 10;
}

export default criarApp({
  url: process.env.SUPABASE_URL?.trim().replace(/\/+$/, ''),
  // PUBLISHABLE é o nome novo da chave pública, preenchido pela integração Vercel + Supabase; ANON é o antigo.
  chave: (process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY)?.trim(),
  permitirLogin,
});
