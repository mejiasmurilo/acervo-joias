import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { mensagemErro, supabase } from '../supabase';
import { Aviso, Carregando, Confirmacao, type PedidoConfirmacao } from '../componentes';
import type { Papel, Perfil } from '../tipos';

interface Conta { user_id: string; email: string; criada_em: string; nome: string | null; papel: Papel | null; ativo: boolean | null }
interface ErroApp { id: number; usuario_id: string | null; ocorrido_em: string; tela: string | null; codigo: string | null; mensagem: string }

const PAPEIS: { valor: Papel; rotulo: string; descricao: string }[] = [
  { valor: 'profissional', rotulo: 'Profissional', descricao: 'consulta o catálogo e registra saídas' },
  { valor: 'gerencia', rotulo: 'Gerência', descricao: 'consulta estoque, relatórios e movimentações' },
  { valor: 'administrador', rotulo: 'Administrador', descricao: 'controle total' },
];
const rotuloPapel = (p: Papel | null) => PAPEIS.find((x) => x.valor === p)?.rotulo ?? '';
const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

// Equipe: contas de acesso e perfis, mais o registro de erros do app. Só o Administrador.
export default function Equipe({ perfil }: { perfil: Perfil }) {
  const [contas, setContas] = useState<Conta[] | null>(null);
  const [erros, setErros] = useState<ErroApp[]>([]);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [pedido, setPedido] = useState<PedidoConfirmacao | null>(null);

  const carregar = useCallback(async () => {
    const [c, e] = await Promise.all([
      supabase.rpc('contas_de_acesso'),
      supabase.from('erros_app').select('id, usuario_id, ocorrido_em, tela, codigo, mensagem').order('ocorrido_em', { ascending: false }).limit(100),
    ]);
    const falha = c.error ?? e.error;
    if (falha) return setErro(mensagemErro(falha));
    setContas(c.data as Conta[]); setErros(e.data as ErroApp[]);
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

  if (!contas) return <main className="pagina">{erro ? <Aviso>{erro}</Aviso> : <Carregando />}</main>;
  const novas = contas.filter((c) => !c.papel);
  const comPerfil = contas.filter((c) => c.papel);
  const nomes = new Map(contas.map((c) => [c.user_id, c.nome ?? c.email]));

  return (
    <main className="pagina estreita">
      <h1>Equipe</h1>
      <div className="mensagens" aria-live="polite"><Aviso>{erro}</Aviso><Aviso tipo="ok">{aviso}</Aviso></div>

      <section aria-labelledby="titulo-convidar">
        <h2 id="titulo-convidar">Incluir uma pessoa</h2>
        <ol className="passos">
          <li>No Supabase, abra <strong>Authentication &gt; Users &gt; Add user &gt; Send invitation</strong> e informe o e-mail da pessoa. Cada pessoa tem o seu próprio login: não compartilhe senhas.</li>
          <li>A pessoa recebe o convite por e-mail, abre o link e cria a senha dela.</li>
          <li>A conta aparece abaixo, em <strong>Aguardando perfil</strong>. Dê um nome e um perfil a ela.</li>
        </ol>
      </section>

      <section aria-labelledby="titulo-novas">
        <h2 id="titulo-novas">Aguardando perfil</h2>
        {novas.length === 0
          ? <p className="apoio">Nenhuma conta aguardando. Contas convidadas aparecem aqui até receberem um perfil.</p>
          : <ul className="lista-equipe">{novas.map((c) => <ContaNova key={c.user_id} conta={c} executar={executar} pedirConfirmacao={setPedido} />)}</ul>}
      </section>

      <section aria-labelledby="titulo-equipe">
        <h2 id="titulo-equipe">Pessoas com acesso</h2>
        <p className="apoio">Quem é desativado perde o acesso na hora, mas o nome continua no histórico das movimentações. O sistema sempre mantém pelo menos um administrador ativo.</p>
        <ul className="lista-equipe">
          {comPerfil.map((c) => <Pessoa key={c.user_id} conta={c} eu={c.user_id === perfil.user_id} executar={executar} pedirConfirmacao={setPedido} />)}
        </ul>
      </section>

      <section aria-labelledby="titulo-erros">
        <h2 id="titulo-erros">Registro de erros do app</h2>
        <p className="apoio">Falhas inesperadas, como queda de conexão ou erro de programação. Recusas normais, como estoque insuficiente, não entram. Mostra as 100 mais recentes; nada é apagado.</p>
        {erros.length === 0 ? <p className="apoio">Nenhum erro registrado.</p> : (
          <ul className="lista-erros">
            {erros.map((e) => (
              <li key={e.id}>
                <div className="erro-topo">
                  <time dateTime={e.ocorrido_em}>{dataHora(e.ocorrido_em)}</time>
                  <span>{e.usuario_id ? nomes.get(e.usuario_id) ?? 'conta removida' : 'sem login'}</span>
                  <span className="apoio">{e.tela ?? '#/'}{e.codigo ? ` · código ${e.codigo}` : ''}</span>
                </div>
                <p>{e.mensagem}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Confirmacao pedido={pedido} fechar={() => setPedido(null)} />
    </main>
  );
}

type Executar = (acao: () => PromiseLike<{ error: unknown }>, sucesso: string) => Promise<boolean>;

function EscolherPapel({ valor, mudar, id }: { valor: Papel; mudar: (p: Papel) => void; id: string }) {
  return (
    <label>Perfil
      <select id={id} value={valor} onChange={(e) => mudar(e.target.value as Papel)}>
        {PAPEIS.map((p) => <option key={p.valor} value={p.valor}>{p.rotulo}</option>)}
      </select>
    </label>
  );
}

function ContaNova({ conta, executar, pedirConfirmacao }: { conta: Conta; executar: Executar; pedirConfirmacao: (p: PedidoConfirmacao) => void }) {
  const [nome, setNome] = useState('');
  const [papel, setPapel] = useState<Papel>('profissional');
  function liberar(e: FormEvent) {
    e.preventDefault();
    const n = nome.trim();
    if (!n) return;
    pedirConfirmacao({
      titulo: `Liberar o acesso de ${n} como ${rotuloPapel(papel)}?`,
      texto: `${conta.email} passa a entrar no sistema com o perfil ${rotuloPapel(papel)} (${PAPEIS.find((p) => p.valor === papel)!.descricao}).`,
      botao: 'Liberar acesso',
      acao: async () => { await executar(() => supabase.from('perfis').insert({ user_id: conta.user_id, nome: n, papel }), `${n} liberado como ${rotuloPapel(papel)}.`); },
    });
  }
  return (
    <li>
      <form className="conta-form" onSubmit={liberar}>
        <div className="conta-email"><strong>{conta.email}</strong><span className="apoio">convidada em {dataHora(conta.criada_em)}</span></div>
        <label>Nome
          <input required value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Como aparece nas movimentações" />
        </label>
        <EscolherPapel id={`papel-${conta.user_id}`} valor={papel} mudar={setPapel} />
        <button className="botao">Liberar acesso</button>
      </form>
    </li>
  );
}

function Pessoa({ conta, eu, executar, pedirConfirmacao }: {
  conta: Conta; eu: boolean; executar: Executar; pedirConfirmacao: (p: PedidoConfirmacao) => void;
}) {
  const [nome, setNome] = useState(conta.nome ?? '');
  const [papel, setPapel] = useState<Papel>(conta.papel!);
  const mudou = nome.trim() !== conta.nome || papel !== conta.papel;

  function salvar(e: FormEvent) {
    e.preventDefault();
    const n = nome.trim();
    if (!n || !mudou) return;
    const trocaPapel = papel !== conta.papel;
    pedirConfirmacao({
      titulo: trocaPapel ? `Mudar ${conta.nome} para ${rotuloPapel(papel)}?` : `Salvar o nome ${n}?`,
      texto: trocaPapel
        ? `${eu ? 'Você passa' : `${n} passa`} a ter o perfil ${rotuloPapel(papel)}: ${PAPEIS.find((p) => p.valor === papel)!.descricao}.${eu ? ' Você perde o acesso à administração assim que salvar.' : ''}`
        : 'O nome novo aparece nas próximas telas e relatórios. O histórico continua ligado à mesma pessoa.',
      botao: 'Salvar',
      perigo: eu && trocaPapel,
      acao: async () => {
        const ok = await executar(() => supabase.from('perfis').update({ nome: n, papel }).eq('user_id', conta.user_id), `${n} salvo.`);
        if (ok && eu && trocaPapel) location.reload();
      },
    });
  }
  function alternarAtivo() {
    const desativar = conta.ativo;
    pedirConfirmacao({
      titulo: desativar ? `Desativar ${conta.nome}?` : `Reativar ${conta.nome}?`,
      texto: desativar
        ? `${eu ? 'Você perde' : `${conta.nome} perde`} o acesso na hora. As movimentações registradas continuam no histórico com o nome. ${eu ? 'Só outro administrador consegue reativar.' : 'Dá para reativar depois.'}`
        : `${conta.nome} volta a entrar com o perfil ${rotuloPapel(conta.papel)}.`,
      botao: desativar ? 'Desativar' : 'Reativar',
      perigo: desativar ?? false,
      acao: async () => {
        const ok = await executar(() => supabase.from('perfis').update({ ativo: !conta.ativo }).eq('user_id', conta.user_id),
          desativar ? `${conta.nome} desativado.` : `${conta.nome} reativado.`);
        if (ok && eu && desativar) location.reload();
      },
    });
  }

  return (
    <li className={conta.ativo ? '' : 'inativo'}>
      <form className="conta-form" onSubmit={salvar}>
        <div className="conta-email">
          <strong>{conta.email}</strong>
          <span className="apoio">{eu ? 'você · ' : ''}{conta.ativo ? rotuloPapel(conta.papel) : 'desativado'}</span>
        </div>
        <label>Nome
          <input required value={nome} onChange={(e) => setNome(e.target.value)} />
        </label>
        <EscolherPapel id={`papel-${conta.user_id}`} valor={papel} mudar={setPapel} />
        <div className="acoes-linha">
          {mudou && <button className="botao">Salvar</button>}
          <button type="button" className="link" onClick={alternarAtivo}>{conta.ativo ? 'Desativar acesso' : 'Reativar acesso'}</button>
        </div>
      </form>
    </li>
  );
}
