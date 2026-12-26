import { createClient } from '@supabase/supabase-js';

export class ErroHttp extends Error {
  constructor(status, code, mensagem) {
    super(mensagem);
    this.status = status;
    this.code = code;
  }
}

// Um cliente por pedido, com a chave pública e o token da pessoa. Nunca use aqui a chave service_role: ela ignora o RLS.
export const conectar = ({ url, chave }, token) => createClient(url, chave, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  ...(token && { global: { headers: { Authorization: `Bearer ${token}` } } }),
});

// Devolve os dados ou lança o erro do banco com o mesmo código (o front traduz pelos códigos).
export function ok({ data, error, status }) {
  if (!error) return data;
  if (!status) throw new ErroHttp(502, 'sem_banco', 'O servidor não conseguiu falar com o banco de dados. Tente de novo.');
  throw new ErroHttp(status >= 400 ? status : 500, error.code ?? null, error.message);
}

// O RLS não dá erro quando a pessoa não pode alterar: só não altera nada. Aqui isso vira uma recusa clara.
export async function atualizar(banco, tabela, coluna, valor, dados) {
  const r = await banco.from(tabela).update(dados, { count: 'exact' }).eq(coluna, valor);
  ok(r);
  if (r.count === 0) throw new ErroHttp(403, '42501', 'Nada foi alterado: sem permissão ou cadastro inexistente.');
}

// Só as colunas previstas passam para o banco.
export function campos(corpo, permitidos) {
  const nomes = Object.keys(corpo ?? {});
  const estranho = nomes.find((n) => !permitidos.includes(n));
  if (estranho) throw new ErroHttp(400, 'campo_invalido', `Campo não permitido: ${estranho}`);
  if (nomes.length === 0) throw new ErroHttp(400, 'sem_dados', 'Nenhum dado para gravar.');
  return corpo;
}
