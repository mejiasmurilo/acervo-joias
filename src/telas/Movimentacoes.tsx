import { useCallback, useEffect, useRef, useState } from 'react';
import { mensagemErro, supabase } from '../supabase';
import { Aviso, Carregando, Confirmacao, type PedidoConfirmacao } from '../componentes';
import { reais } from '../catalogo';
import { comSinal } from '../estoque';
import type { Movimentacao, Perfil } from '../tipos';
import { useTipos } from './Movimentar';

// shortcut: mostra só os lançamentos mais recentes; paginar se o filtro por período deixar de bastar.
const LIMITE = 300;

interface Linha extends Movimentacao {
  produtos: { codigo: string; modelo_id: string; modelos: { nome: string } };
}

const hoje = () => new Date().toLocaleDateString('sv');  // AAAA-MM-DD no fuso local
const inicioDoDia = (data: string) => new Date(`${data}T00:00`).toISOString();
const diaSeguinte = (data: string) => { const d = new Date(`${data}T00:00`); d.setDate(d.getDate() + 1); return d.toISOString(); };
const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

// Histórico de movimentações. Profissional vê só os próprios lançamentos (e os estornos deles): o banco filtra.
export default function Movimentacoes({ perfil, codigoInicial = '' }: { perfil: Perfil; codigoInicial?: string }) {
  const tipos = useTipos();
  const gestao = perfil.papel !== 'profissional';
  const admin = perfil.papel === 'administrador';
  const [filtro, setFiltro] = useState({ codigo: codigoInicial, tipo: '', responsavel: '', de: '', ate: '' });
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [estornados, setEstornados] = useState<Set<number>>(new Set());
  const [nomes, setNomes] = useState<Record<string, string>>({ [perfil.user_id]: perfil.nome });
  const [fornecedores, setFornecedores] = useState<Record<number, string>>({});
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [pedido, setPedido] = useState<PedidoConfirmacao | null>(null);

  useEffect(() => {
    if (!gestao) return;
    supabase.from('perfis').select('user_id, nome').then(({ data }) =>
      setNomes(Object.fromEntries((data ?? []).map((p) => [p.user_id, p.nome]))));
    supabase.from('fornecedores').select('id, nome').then(({ data }) =>
      setFornecedores(Object.fromEntries((data ?? []).map((f) => [f.id, f.nome]))));
  }, [gestao]);

  const ultimaConsulta = useRef(0);
  const carregar = useCallback(async () => {
    const consulta = ++ultimaConsulta.current;  // digitando no filtro, respostas atrasadas são descartadas
    let q = supabase.from('movimentacoes').select('*, produtos!inner(codigo, modelo_id, modelos(nome))')
      .order('registrado_em', { ascending: false }).order('id', { ascending: false }).limit(LIMITE + 1);
    const codigo = filtro.codigo.trim().toUpperCase();
    if (codigo) q = q.ilike('produtos.codigo', `${codigo}%`);
    if (filtro.tipo) q = q.eq('tipo', filtro.tipo);
    if (filtro.responsavel) q = q.eq('responsavel_id', filtro.responsavel);
    if (filtro.de) q = q.gte('registrado_em', inicioDoDia(filtro.de));
    if (filtro.ate) q = q.lt('registrado_em', diaSeguinte(filtro.ate));
    const { data, error } = await q;
    if (consulta !== ultimaConsulta.current) return;
    if (error) return setErro(mensagemErro(error));
    const lista = data as Linha[];
    setLinhas(lista);
    // Quais destes já foram estornados (o estorno pode estar fora do filtro, por isso consulta à parte).
    const ids = lista.filter((l) => l.tipo !== 'ESTORNO').map((l) => l.id);
    const { data: est } = ids.length
      ? await supabase.from('movimentacoes').select('estorno_de').in('estorno_de', ids)
      : { data: [] };
    if (consulta !== ultimaConsulta.current) return;
    setEstornados(new Set((est ?? []).map((e) => e.estorno_de as number)));
  }, [filtro]);
  useEffect(() => { carregar(); }, [carregar]);

  const nomeTipo = (codigo: string) => tipos?.find((t) => t.codigo === codigo)?.nome ?? codigo;
  const administrativa = (codigo: string) => tipos?.find((t) => t.codigo === codigo)?.natureza === 'administrativa';
  const mudar = (campo: keyof typeof filtro, valor: string) => setFiltro((f) => ({ ...f, [campo]: valor }));

  function pedirEstorno(l: Linha) {
    setPedido({
      titulo: `Estornar o lançamento nº ${l.id}?`,
      texto: `${nomeTipo(l.tipo)} de ${l.quantidade} × ${l.produtos.codigo}. O estorno ` +
        `${l.delta < 0 ? 'devolve' : 'retira'} ${l.quantidade} ${l.quantidade === 1 ? 'unidade' : 'unidades'} ${l.delta < 0 ? 'ao' : 'do'} estoque. ` +
        'O lançamento original continua no histórico, marcado como estornado. Use só para lançamento feito por engano: ' +
        'joia usada em cliente não volta ao estoque.',
      botao: 'Estornar',
      perigo: true,
      acao: async () => {
        const { error } = await supabase.rpc('registrar_movimentacao', {
          p_produto_id: l.produto_id, p_tipo: 'ESTORNO', p_quantidade: l.quantidade,
          p_chave: crypto.randomUUID(), p_estorno_de: l.id,
        });
        if (error) { setErro(mensagemErro(error)); return; }
        setErro(''); setAviso(`Lançamento nº ${l.id} estornado.`);
        setTimeout(() => setAviso(''), 4000);
        await carregar();
      },
    });
  }

  const visiveis = linhas?.slice(0, LIMITE) ?? [];
  const saiu = visiveis.filter((l) => l.tipo === 'SAIDA_ATENDIMENTO' && !estornados.has(l.id)).reduce((s, l) => s + l.quantidade, 0);
  const entrou = visiveis.filter((l) => l.tipo === 'ENTRADA_COMPRA' && !estornados.has(l.id)).reduce((s, l) => s + l.quantidade, 0);

  return (
    <main className="pagina">
      <h1>{gestao ? 'Movimentações' : 'Minhas movimentações'}</h1>
      <div className="mensagens" aria-live="polite"><Aviso>{erro}</Aviso><Aviso tipo="ok">{aviso}</Aviso></div>

      <section className="filtros filtros-historico" aria-label="Filtros do histórico">
        <label className="selecao">ID da joia
          <input value={filtro.codigo} placeholder="ex.: LAB-0004 ou LAB" onChange={(e) => mudar('codigo', e.target.value)} />
        </label>
        <label className="selecao">Tipo
          <select value={filtro.tipo} onChange={(e) => mudar('tipo', e.target.value)}>
            <option value="">Todos</option>
            {tipos?.map((t) => <option key={t.codigo} value={t.codigo}>{t.nome}</option>)}
          </select>
        </label>
        {gestao && (
          <label className="selecao">Responsável
            <select value={filtro.responsavel} onChange={(e) => mudar('responsavel', e.target.value)}>
              <option value="">Todos</option>
              {Object.entries(nomes).sort((a, b) => a[1].localeCompare(b[1])).map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
            </select>
          </label>
        )}
        <label className="selecao">De<input type="date" value={filtro.de} max={hoje()} onChange={(e) => mudar('de', e.target.value)} /></label>
        <label className="selecao">Até<input type="date" value={filtro.ate} max={hoje()} onChange={(e) => mudar('ate', e.target.value)} /></label>
        {Object.values(filtro).some(Boolean) && (
          <button className="link" onClick={() => setFiltro({ codigo: '', tipo: '', responsavel: '', de: '', ate: '' })}>Limpar filtros</button>
        )}
      </section>

      {!linhas ? (erro ? null : <Carregando />) : visiveis.length === 0 ? (
        <p className="vazio">Nenhum lançamento encontrado{Object.values(filtro).some(Boolean) ? ' com esses filtros' : ''}.</p>
      ) : (
        <>
          <p className="apoio">
            {visiveis.length} {visiveis.length === 1 ? 'lançamento' : 'lançamentos'} · {saiu} {saiu === 1 ? 'unidade saiu' : 'unidades saíram'} em atendimentos
            {gestao && <> · {entrou} {entrou === 1 ? 'entrou' : 'entraram'} por compra</>}
            {(linhas.length > LIMITE) && <> · mostrando os {LIMITE} mais recentes; use os filtros para ver os anteriores</>}
          </p>
          <ul className="historico">
            {visiveis.map((l) => {
              const estornado = estornados.has(l.id);
              return (
                <li key={l.id} className={estornado ? 'estornado' : ''}>
                  <div className="historico-quando">
                    <time dateTime={l.registrado_em}>{quando(l.registrado_em)}</time>
                    <span className="apoio">nº {l.id}</span>
                  </div>
                  <div className="historico-o-que">
                    <p>
                      <strong>{nomeTipo(l.tipo)}</strong>
                      {administrativa(l.tipo) && <span className="etiqueta">administrativa</span>}
                      {estornado && <span className="etiqueta etiqueta-pendente">estornado</span>}
                    </p>
                    <p><a className="codigo" href={`#/modelo/${l.produtos.modelo_id}`}>{l.produtos.codigo}</a> {l.produtos.modelos.nome}</p>
                    <p className="apoio">
                      {[
                        l.estorno_de && `estorno do nº ${l.estorno_de}`,
                        l.preco_unitario != null && `${reais(l.preco_unitario)} cada`,
                        l.fornecedor_id != null && fornecedores[l.fornecedor_id],
                        nomes[l.responsavel_id] ?? (gestao ? 'outra pessoa' : 'Administração'),  // profissional só vê nomes de quem estorna
                        l.observacoes,
                      ].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <div className="historico-numeros">
                    <p className={`delta ${l.delta > 0 ? 'mais' : 'menos'}`}>{comSinal(l.delta)}</p>
                    <p className="apoio">saldo {l.saldo_apos}</p>
                    {admin && l.tipo !== 'ESTORNO' && !estornado && (
                      <button className="link" onClick={() => pedirEstorno(l)}>Estornar</button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <Confirmacao pedido={pedido} fechar={() => setPedido(null)} />
    </main>
  );
}
