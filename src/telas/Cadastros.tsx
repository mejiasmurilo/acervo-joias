import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { codigoConexaoExcel, mensagemErro, supabase } from '../supabase';
import { Aviso, Carregando, Confirmacao, type PedidoConfirmacao } from '../componentes';
import { prefixoValido, sugerirPrefixo } from '../familias';
import { CAMPOS_TECNICOS, type CampoTecnico, type Familia, type Fornecedor } from '../tipos';
import { paraNumero, paraTexto } from '../numeros';

interface Item { id: number; nome: string; ativo: boolean }
interface ChaveExcel { id: number; descricao: string; final: string; criada_em: string; ultimo_uso: string | null; revogada_em: string | null }

// Famílias (com prefixo dos IDs), categorias e materiais. Nada é apagado: itens são desativados.
export default function Cadastros() {
  const [familias, setFamilias] = useState<Familia[] | null>(null);
  const [categorias, setCategorias] = useState<Item[]>([]);
  const [materiais, setMateriais] = useState<Item[]>([]);
  const [fornecedores, setFornecedores] = useState<Fornecedor[]>([]);
  const [chavesExcel, setChavesExcel] = useState<ChaveExcel[]>([]);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [pedido, setPedido] = useState<PedidoConfirmacao | null>(null);

  const carregar = useCallback(async () => {
    const [f, c, m, fo, ch] = await Promise.all([
      supabase.from('familias').select('*').order('nome'),
      supabase.from('categorias').select('*').order('nome'),
      supabase.from('materiais').select('*').order('nome'),
      supabase.from('fornecedores').select('*').order('nome'),
      supabase.from('chaves_excel').select('id, descricao, final, criada_em, ultimo_uso, revogada_em').order('id'),
    ]);
    const falha = f.error ?? c.error ?? m.error ?? fo.error ?? ch.error;
    if (falha) return setErro(mensagemErro(falha));
    setFamilias(f.data as Familia[]); setCategorias(c.data as Item[]); setMateriais(m.data as Item[]);
    setFornecedores(fo.data as Fornecedor[]); setChavesExcel(ch.data as ChaveExcel[]);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const executar = async (acao: () => PromiseLike<{ error: unknown }>, sucesso: string) => {
    setErro(''); setAviso('');
    const { error } = await acao();
    if (error) { setErro(mensagemErro(error)); return false; }
    setAviso(sucesso);
    setTimeout(() => setAviso((a) => (a === sucesso ? '' : a)), 4000);
    await carregar();
    return true;
  };

  if (!familias) return <main className="pagina">{erro ? <Aviso>{erro}</Aviso> : <Carregando />}</main>;

  return (
    <main className="pagina estreita">
      <h1>Famílias e listas</h1>
      <div className="mensagens" aria-live="polite"><Aviso>{erro}</Aviso><Aviso tipo="ok">{aviso}</Aviso></div>

      <section aria-labelledby="titulo-familias">
        <h2 id="titulo-familias">Famílias</h2>
        <p className="apoio">O prefixo de 3 letras forma o ID das joias (ex.: LAB-0001). Depois que a família gera o primeiro ID, o prefixo não muda mais.</p>
        <ul className="lista-familias">
          {familias.map((f) => <LinhaFamilia key={f.id} f={f} executar={executar} />)}
        </ul>
        <NovaFamilia familias={familias} pedirConfirmacao={setPedido} executar={executar} />
      </section>

      <ListaSimples titulo="Categorias" tabela="categorias" itens={categorias} executar={executar} />
      <ListaSimples titulo="Materiais" tabela="materiais" itens={materiais} executar={executar} />
      <Fornecedores itens={fornecedores} executar={executar} />
      <Excel chaves={chavesExcel} executar={executar} pedirConfirmacao={setPedido} />
      <Confirmacao pedido={pedido} fechar={() => setPedido(null)} />
    </main>
  );
}

type Executar = (acao: () => PromiseLike<{ error: unknown }>, sucesso: string) => Promise<boolean>;

function CamposTecnicos({ valor, mudar }: { valor: CampoTecnico[]; mudar: (v: CampoTecnico[]) => void }) {
  return (
    <fieldset className="campos-tecnicos">
      <legend>Medidas e características que se aplicam</legend>
      {CAMPOS_TECNICOS.map((c) => (
        <label key={c.campo} className="marcador">
          <input type="checkbox" checked={valor.includes(c.campo)}
                 onChange={(e) => mudar(e.target.checked ? [...valor, c.campo] : valor.filter((x) => x !== c.campo))} />
          {c.rotulo.replace(' (mm)', '')}
        </label>
      ))}
    </fieldset>
  );
}

function LinhaFamilia({ f, executar }: { f: Familia; executar: Executar }) {
  const [campos, setCampos] = useState(f.campos_tecnicos);
  const emitidos = f.proximo_numero - 1;
  const mudou = campos.join() !== f.campos_tecnicos.join();
  return (
    <li className={f.ativo ? '' : 'inativo'}>
      <div className="familia-topo">
        <span className="codigo prefixo">{f.prefixo}</span>
        <strong>{f.nome}</strong>
        <span className="apoio">{emitidos === 0 ? 'nenhum ID emitido' : emitidos === 1 ? '1 ID emitido' : `${emitidos} IDs emitidos`}</span>
        <button className="link" onClick={() => executar(() => supabase.from('familias').update({ ativo: !f.ativo }).eq('id', f.id),
          f.ativo ? `${f.nome} desativada: não aceita joias novas.` : `${f.nome} reativada.`)}>
          {f.ativo ? 'Desativar' : 'Reativar'}
        </button>
      </div>
      <CamposTecnicos valor={campos} mudar={setCampos} />
      {mudou && (
        <button className="botao secundario" onClick={() => executar(
          () => supabase.from('familias').update({ campos_tecnicos: campos }).eq('id', f.id), `Medidas de ${f.nome} salvas.`)}>
          Salvar medidas de {f.nome}
        </button>
      )}
    </li>
  );
}

function NovaFamilia({ familias, pedirConfirmacao, executar }: {
  familias: Familia[]; pedirConfirmacao: (p: PedidoConfirmacao) => void; executar: Executar;
}) {
  const [nome, setNome] = useState('');
  const [prefixo, setPrefixo] = useState('');
  const [editado, setEditado] = useState(false);
  const [campos, setCampos] = useState<CampoTecnico[]>(['espessura_mm']);
  const existentes = familias.map((f) => f.prefixo);
  const sugestao = sugerirPrefixo(nome, existentes) ?? '';
  const valor = editado ? prefixo : sugestao;
  const conflito = familias.find((f) => f.prefixo === valor);
  const nomeRepetido = familias.find((f) => f.nome.toLowerCase() === nome.trim().toLowerCase());

  function criar(e: FormEvent) {
    e.preventDefault();
    if (!prefixoValido(valor) || conflito || nomeRepetido) return;
    pedirConfirmacao({
      titulo: `Criar a família ${nome.trim()} com o prefixo ${valor}?`,
      texto: `As joias desta família terão IDs ${valor}-0001, ${valor}-0002 e assim por diante. Depois do primeiro ID, o prefixo não poderá ser alterado.`,
      botao: 'Criar família',
      acao: async () => {
        const criada = await executar(() => supabase.from('familias').insert({ nome: nome.trim(), prefixo: valor, campos_tecnicos: campos }),
          `Família ${nome.trim()} criada.`);
        if (criada) { setNome(''); setPrefixo(''); setEditado(false); }
      },
    });
  }

  return (
    <form className="formulario nova-familia" onSubmit={criar}>
      <h3>Nova família</h3>
      <div className="linha">
        <label>Nome<input required value={nome} onChange={(e) => setNome(e.target.value)} /></label>
        <label>Prefixo
          <input required value={valor} maxLength={3} aria-describedby="prefixo-ajuda"
                 onChange={(e) => { setEditado(true); setPrefixo(e.target.value.toUpperCase().replace(/[^A-Z]/g, '')); }} />
        </label>
      </div>
      <p id="prefixo-ajuda" className={conflito || nomeRepetido ? 'aviso aviso-erro' : 'apoio'}>
        {nomeRepetido ? `Já existe a família ${nomeRepetido.nome}.`
          : conflito ? `O prefixo ${valor} já é usado pela família ${conflito.nome}.`
          : valor && !prefixoValido(valor) ? 'O prefixo precisa ter exatamente 3 letras.'
          : valor ? `Os IDs ficarão assim: ${valor}-0001.` : 'Digite o nome para receber uma sugestão de prefixo.'}
      </p>
      <CamposTecnicos valor={campos} mudar={setCampos} />
      <div className="acoes">
        <button className="botao" disabled={!prefixoValido(valor) || !!conflito || !!nomeRepetido}>Criar família</button>
      </div>
    </form>
  );
}

function ListaSimples({ titulo, tabela, itens, executar }: {
  titulo: string; tabela: 'categorias' | 'materiais'; itens: Item[]; executar: Executar;
}) {
  const [novo, setNovo] = useState('');
  return (
    <section aria-label={titulo}>
      <h2>{titulo}</h2>
      <ul className="lista-simples">
        {itens.map((i) => (
          <li key={i.id} className={i.ativo ? '' : 'inativo'}>
            <span>{i.nome}</span>
            <button className="link" onClick={() => executar(() => supabase.from(tabela).update({ ativo: !i.ativo }).eq('id', i.id),
              `${i.nome} ${i.ativo ? 'desativado' : 'reativado'}.`)}>{i.ativo ? 'Desativar' : 'Reativar'}</button>
          </li>
        ))}
      </ul>
      <form className="adicionar" onSubmit={async (e) => {
        e.preventDefault();
        const nome = novo.trim();
        if (!nome) return;
        if (await executar(() => supabase.from(tabela).insert({ nome }), `${nome} adicionado.`)) setNovo('');
      }}>
        <input aria-label={`Novo item em ${titulo.toLowerCase()}`} placeholder="Adicionar" value={novo} onChange={(e) => setNovo(e.target.value)} />
        <button className="botao secundario">Adicionar</button>
      </form>
    </section>
  );
}

// Fornecedores: o prazo de reposição alimenta a sugestão de compras (Etapa 6).
function Fornecedores({ itens, executar }: { itens: Fornecedor[]; executar: Executar }) {
  return (
    <section aria-labelledby="titulo-fornecedores">
      <h2 id="titulo-fornecedores">Fornecedores</h2>
      <p className="apoio">O prazo de reposição é o tempo médio entre o pedido e a chegada das joias. Ele vale para todas as joias do fornecedor, a menos que a joia tenha um prazo próprio.</p>
      <ul className="lista-fornecedores">
        {itens.map((f) => <FormFornecedor key={f.id} f={f} executar={executar} />)}
      </ul>
      <FormFornecedor executar={executar} />
    </section>
  );
}

function FormFornecedor({ f, executar }: { f?: Fornecedor; executar: Executar }) {
  const [nome, setNome] = useState(f?.nome ?? '');
  const [prazo, setPrazo] = useState(paraTexto(f?.prazo_reposicao_dias));
  const [contato, setContato] = useState(f?.contato ?? '');
  const [erro, setErro] = useState('');

  async function salvar(e: FormEvent) {
    e.preventDefault();
    let dias;
    try { dias = paraNumero(prazo, 'Prazo de reposição', true); } catch (falha) { return setErro((falha as Error).message); }
    if (!nome.trim()) return setErro('Informe o nome do fornecedor.');
    setErro('');
    const dados = { nome: nome.trim(), prazo_reposicao_dias: dias, contato: contato.trim() || null };
    const feito = await executar(() => (f ? supabase.from('fornecedores').update(dados).eq('id', f.id) : supabase.from('fornecedores').insert(dados)),
      f ? `${dados.nome} salvo.` : `${dados.nome} adicionado.`);
    if (feito && !f) { setNome(''); setPrazo(''); setContato(''); }
  }

  const Tag = f ? 'li' : 'div';
  return (
    <Tag className={`fornecedor ${f ? (f.ativo ? '' : 'inativo') : 'novo'}`}>
      <form onSubmit={salvar}>
        {!f && <h3>Novo fornecedor</h3>}
        <div className="fornecedor-campos">
          <label>Nome<input value={nome} onChange={(e) => setNome(e.target.value)} /></label>
          <label>Prazo (dias)<input inputMode="numeric" value={prazo} onChange={(e) => setPrazo(e.target.value)} /></label>
          <label>Contato<input value={contato} placeholder="telefone, site ou e-mail" onChange={(e) => setContato(e.target.value)} /></label>
        </div>
        {erro && <Aviso>{erro}</Aviso>}
        <div className="acoes">
          {f && (
            <button type="button" className="link" onClick={() => executar(() => supabase.from('fornecedores').update({ ativo: !f.ativo }).eq('id', f.id),
              `${f.nome} ${f.ativo ? 'desativado' : 'reativado'}.`)}>{f.ativo ? 'Desativar' : 'Reativar'}</button>
          )}
          <button className="botao secundario">{f ? 'Salvar' : 'Adicionar fornecedor'}</button>
        </div>
      </form>
    </Tag>
  );
}

const dataHora = (t: string | null) => (t ? new Date(t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'nunca');

// Códigos de conexão da planilha GESTAO_ESTOQUE_PIERCING.xlsx: só leitura, um por planilha ou pessoa.
function Excel({ chaves, executar, pedirConfirmacao }: {
  chaves: ChaveExcel[]; executar: Executar; pedirConfirmacao: (p: PedidoConfirmacao) => void;
}) {
  const [descricao, setDescricao] = useState('');
  const [codigo, setCodigo] = useState('');
  const [copiado, setCopiado] = useState(false);

  async function gerar(e: FormEvent) {
    e.preventDefault();
    const nome = descricao.trim();
    if (!nome) return;
    let novo = '';
    const feito = await executar(async () => {
      const r = await supabase.rpc('gerar_chave_excel', { p_descricao: nome });
      novo = r.data as string;
      return r;
    }, 'Código gerado. Copie agora: ele não aparece de novo.');
    if (feito) { setCodigo(codigoConexaoExcel(novo)); setCopiado(false); setDescricao(''); }
  }

  return (
    <section aria-labelledby="titulo-excel">
      <h2 id="titulo-excel">Excel</h2>
      <p className="apoio">A planilha de relatórios se conecta com um código só de leitura: com ele não dá para alterar nada. Gere um código para cada planilha ou pessoa e cole na aba CONEXÃO. Quem tiver o código vê custos e movimentações, então revogue o de quem deixar a equipe.</p>
      {chaves.length > 0 && (
        <ul className="lista-simples">
          {chaves.map((c) => (
            <li key={c.id} className={c.revogada_em ? 'inativo' : ''}>
              <span>{c.descricao} <span className="apoio">· final {c.final} · usado {dataHora(c.ultimo_uso)}{c.revogada_em ? ' · revogado' : ''}</span></span>
              {!c.revogada_em && (
                <button className="link" onClick={() => pedirConfirmacao({
                  titulo: `Revogar o código “${c.descricao}”?`,
                  texto: 'A planilha que usa este código para de atualizar na hora. Os dados já carregados nela continuam lá. Não dá para desfazer: para voltar a conectar, gere um código novo.',
                  botao: 'Revogar', perigo: true,
                  acao: async () => { await executar(() => supabase.rpc('revogar_chave_excel', { p_id: c.id }), `Código “${c.descricao}” revogado.`); },
                })}>Revogar</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {codigo && (
        <div className="codigo-excel">
          <label>Código de conexão (aparece só agora)
            <textarea readOnly rows={3} value={codigo} onFocus={(e) => e.target.select()} />
          </label>
          <button className="botao" onClick={async () => { await navigator.clipboard.writeText(codigo); setCopiado(true); }}>
            {copiado ? 'Copiado' : 'Copiar código'}
          </button>
        </div>
      )}
      <form className="adicionar" onSubmit={gerar}>
        <input aria-label="Para quem é o código" placeholder="Para quem é (ex.: Planilha da gerência)" maxLength={80}
          value={descricao} onChange={(e) => setDescricao(e.target.value)} />
        <button className="botao secundario">Gerar código</button>
      </form>
    </section>
  );
}
