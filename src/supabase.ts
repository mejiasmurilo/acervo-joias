import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const chave = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const configurado = Boolean(url && chave);

// Link de convite ou de "esqueci minha senha": o Supabase volta com #access_token=…&type=invite|recovery.
// Lido antes de criar o cliente, que apaga esse trecho do endereço ao entrar.
const tipoLink = new URLSearchParams(location.hash.slice(1)).get('type');
export const pedeSenhaNova = tipoLink === 'invite' || tipoLink === 'recovery';

export const supabase = createClient(url ?? 'http://configurar', chave ?? 'configurar');

// Código que o Administrador cola na aba CONEXÃO da planilha: endereço, chave pública e código do Excel.
export const codigoConexaoExcel = (codigo: string) => [url, chave, codigo].join('|');

export const urlFoto = (caminho: string) => supabase.storage.from('fotos').getPublicUrl(caminho).data.publicUrl;

// Grava falhas inesperadas em erros_app (migração 3). Nunca lança: se nem isso funcionar, desiste em silêncio.
export function registrarErro(erro: unknown) {
  const e = erro as { code?: string; message?: string };
  const mensagem = String(e?.message ?? erro ?? 'erro sem mensagem').slice(0, 2000);
  supabase.from('erros_app').insert({ tela: location.hash.slice(0, 200) || '#/', codigo: e?.code?.slice(0, 20) ?? null, mensagem })
    .then(() => undefined, () => undefined);
}

// Recusas esperadas (regra de negócio do banco, valor repetido ou fora do permitido, validação do formulário)
// não são falhas do sistema e não vão para o registro de erros.
const ESPERADOS = ['P0001', '23505', '23514'];
const esperado = (e: { code?: string }, erro: unknown) =>
  ESPERADOS.includes(e?.code ?? '') || (erro instanceof Error && erro.constructor === Error && !e.code);

// Mensagem para a pessoa: as regras do banco já respondem em português; aqui só traduzimos as técnicas.
// Também é o ponto único por onde passam os erros mostrados na tela, por isso registra os inesperados.
export function mensagemErro(erro: unknown): string {
  const e = erro as { code?: string; message?: string };
  if (!esperado(e, erro)) registrarErro(erro);
  if (e?.code === '42501' || /row-level security|permission denied/.test(e?.message ?? '')) {
    return 'Seu perfil não tem permissão para esta ação.';
  }
  if (e?.code === '23505') return 'Já existe um cadastro com esse valor.';
  if (e?.code === '23514') return 'Algum valor está fora do permitido. Confira os números informados.';
  if (/Failed to fetch|NetworkError/.test(e?.message ?? '')) return 'Sem conexão com o servidor. Verifique a internet e tente de novo.';
  return e?.message ?? 'Algo deu errado. Tente de novo.';
}
