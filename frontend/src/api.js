// Única porta de saída do app: tudo passa pela API do backend (/api). Aqui ficam a sessão e a tradução dos erros.
const CHAVE = 'acervo.sessao';

export class ErroApi extends Error {
  constructor(status, code, mensagem) {
    super(mensagem);
    this.status = status;
    this.code = code;
  }
}

// ---------- Sessão: { access_token, refresh_token, usuario_id }, guardada no aparelho ----------
export const lerSessao = () => JSON.parse(localStorage.getItem(CHAVE) ?? 'null');
let avisar = () => {};
export const aoMudarSessao = (fn) => { avisar = fn; };
function guardar(sessao) {
  if (sessao) localStorage.setItem(CHAVE, JSON.stringify(sessao)); else localStorage.removeItem(CHAVE);
  avisar();
}
addEventListener('storage', (e) => { if (e.key === CHAVE || e.key === null) avisar(); });  // entrou ou saiu em outra aba

// Link de convite ou de "esqueci minha senha": o Supabase volta com #access_token=…&type=invite|recovery.
const link = new URLSearchParams(location.hash.slice(1));
export const pedeSenhaNova = link.has('access_token') && ['invite', 'recovery'].includes(link.get('type'));
if (pedeSenhaNova) {
  const access_token = link.get('access_token');
  const { sub } = JSON.parse(atob(access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
  guardar({ access_token, refresh_token: link.get('refresh_token'), usuario_id: sub });
  history.replaceState(null, '', location.pathname);  // o token não fica no endereço nem no histórico
}

// ---------- Pedidos ----------
async function pedir(metodo, caminho, corpo, token) {
  const arquivo = corpo instanceof Blob;
  let r;
  try {
    r = await fetch(`/api${caminho}`, {
      method: metodo,
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(corpo !== undefined && { 'Content-Type': arquivo ? corpo.type : 'application/json' }),
      },
      body: corpo === undefined || arquivo ? corpo : JSON.stringify(corpo),
    });
  } catch {
    throw new ErroApi(0, 'sem_conexao', 'Sem conexão com o servidor. Verifique a internet e tente de novo.');
  }
  const json = r.headers.get('content-type')?.includes('json') ? await r.json() : null;
  if (!r.ok) throw new ErroApi(r.status, json?.code ?? null, json?.message ?? 'Algo deu errado no servidor. Tente de novo.');
  return json;
}

// O token vale 1 hora. A trava impede que dois pedidos (ou duas abas) usem o mesmo refresh_token,
// o que faria o Supabase encerrar a sessão.
const renovar = (vencido) => navigator.locks.request(CHAVE, async () => {
  const atual = lerSessao();
  if (!atual || atual.access_token !== vencido) return atual;  // outro pedido já renovou, ou a pessoa saiu
  try {
    const nova = await pedir('POST', '/renovar', { refresh_token: atual.refresh_token });
    guardar(nova);
    return nova;
  } catch (e) {
    if (![400, 401, 403].includes(e.status)) throw e;  // sem conexão: mantém a sessão para tentar de novo
    guardar(null);
    return null;
  }
});

async function autenticado(metodo, caminho, corpo) {
  const token = lerSessao()?.access_token;
  try {
    return await pedir(metodo, caminho, corpo, token);
  } catch (e) {
    if (e.status !== 401 || !token) throw e;
    const nova = await renovar(token);
    if (!nova) throw new ErroApi(401, 'sessao_encerrada', 'Sua sessão terminou. Entre de novo.');
    return pedir(metodo, caminho, corpo, nova.access_token);
  }
}

export const api = {
  get: (caminho) => autenticado('GET', caminho),
  post: (caminho, corpo) => autenticado('POST', caminho, corpo),
  patch: (caminho, corpo) => autenticado('PATCH', caminho, corpo),
  put: (caminho, corpo) => autenticado('PUT', caminho, corpo),
};

export const entrar = async (email, senha) => guardar(await pedir('POST', '/entrar', { email, senha }));
export const recuperarSenha = (email) => pedir('POST', '/recuperar-senha', { email });
export async function sair() {
  await api.post('/sair').catch(() => {});  // mesmo sem conexão, sai deste aparelho
  guardar(null);
}

export const urlFoto = (caminho) => `/api/fotos/${caminho}`;

// ---------- Erros ----------
// Grava falhas inesperadas em erros_app (migração 3). Nunca lança: se nem isso funcionar, desiste em silêncio.
export function registrarErro(erro) {
  const token = lerSessao()?.access_token;
  if (!token) return;  // só quem está logado registra
  const mensagem = String(erro?.message ?? erro ?? 'erro sem mensagem').slice(0, 2000);
  pedir('POST', '/erros', { tela: location.hash.slice(0, 200) || '#/', codigo: erro?.code?.slice?.(0, 20) ?? null, mensagem }, token)
    .catch(() => {});
}

// Recusas esperadas (regra de negócio do banco, valor repetido ou fora do permitido, sessão vencida, validação do
// formulário) não são falhas do sistema e não vão para o registro de erros.
const ESPERADOS = ['P0001', '23505', '23514', 'sessao_encerrada'];
const esperado = (erro) => ESPERADOS.includes(erro?.code) || (erro?.constructor === Error && !erro.code);

// Mensagem para a pessoa: as regras do banco já respondem em português; aqui só traduzimos as técnicas.
// Também é o ponto único por onde passam os erros mostrados na tela, por isso registra os inesperados.
export function mensagemErro(erro) {
  if (!esperado(erro)) registrarErro(erro);
  if (erro?.code === '42501') return 'Seu perfil não tem permissão para esta ação.';
  if (erro?.code === '23505') return 'Já existe um cadastro com esse valor.';
  if (erro?.code === '23514') return 'Algum valor está fora do permitido. Confira os números informados.';
  return erro?.message ?? 'Algo deu errado. Tente de novo.';
}
