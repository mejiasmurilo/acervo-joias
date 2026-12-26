import { useCallback, useEffect, useRef, useState } from 'react';
import { api, mensagemErro } from '../api';
import { Aviso, Carregando, Confirmacao } from '../componentes';
import { reais } from '../catalogo';
import { comSinal } from '../estoque';
import { useTipos } from './Movimentar';

const hoje = () => new Date().toLocaleDateString('sv');  // AAAA-MM-DD no fuso local
const inicioDoDia = (data) => new Date(`${data}T00:00`).toISOString();
const diaSeguinte = (data) => { const d = new Date(`${data}T00:00`); d.setDate(d.getDate() + 1); return d.toISOString(); };
const quando = (iso) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

// Histórico de movimentações. Profissional vê só os próprios lançamentos (e os estornos deles): o banco filtra.
export default function Movimentacoes({ perfil, codigoInicial = '' }) {
  const tipos = useTipos();
  const gestao = perfil.papel !== 'profissional';
  const admin = perfil.papel === 'administrador';
  const [filtro, setFiltro] = useState({ codigo: codigoInicial, tipo: '', responsavel: '', de: '', ate: '' });
  const [linhas, setLinhas] = useState(null);
  const [haMais, setHaMais] = useState(false);
  const [estornados, setEstornados] = useState(new Set());
  const [nomes, setNomes] = useState({ [perfil.user_id]: perfil.nome });
  const [fornecedores, setFornecedores] = useState({});
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [pedido, setPedido] = useState(null);

  useEffect(() => {
    if (!gestao) return;
    api.get('/perfis').then((l) => setNomes(Object.fromEntries(l.map((p) => [p.user_id, p.nome]))), mensagemErro);
    api.get('/fornecedores').then((l) => setFornecedores(Object.fromEntries(l.map((f) => [f.id, f.nome]))), mensagemErro);
  }, [gestao]);

  const ultimaConsulta = useRef(0);
  const carregar = useCallback(async () => {
    const consulta = ++ultimaConsulta.current;  // digitando no filtro, respostas atrasadas são descartadas
    const parametros = Object.entries({
      codigo: filtro.codigo.trim().toUpperCase(), tipo: filtro.tipo, responsavel: filtro.responsavel,
      de: filtro.de && inicioDoDia(filtro.de), ate: filtro.ate && diaSeguinte(filtro.ate),
    }).filter(([, valor]) => valor);
    try {
      const r = await api.get(`/movimentacoes?${new URLSearchParams(parametros)}`);
      if (consulta !== ultimaConsulta.current) return;
      setErro(''); setLinhas(r.linhas); setHaMais(r.ha_mais); setEstornados(new Set(r.estornados));
    } catch (e) {
      if (consulta === ultimaConsulta.current) setErro(mensagemErro(e));
    }
  }, [filtro]);
  useEffect(() => { carregar(); }, [carregar]);

  const nomeTipo = (codigo) => tipos?.find((t) => t.codigo === codigo)?.nome ?? codigo;
  const administrativa = (codigo) => tipos?.find((t) => t.codigo === codigo)?.natureza === 'administrativa';
  const mudar = (campo, valor) => setFiltro((f) => ({ ...f, [campo]: valor }));

  function pedirEstorno(l) {
    setPedido({
      titulo: `Estornar o lançamento nº ${l.id}?`,
      texto: `${nomeTipo(l.tipo)} de ${l.quantidade} × ${l.produtos.codigo}. O estorno ` +
        `${l.delta < 0 ? 'devolve' : 'retira'} ${l.quantidade} ${l.quantidade === 1 ? 'unidade' : 'unidades'} ${l.delta < 0 ? 'ao' : 'do'} estoque. ` +
        'O lançamento original continua no histórico, marcado como estornado. Use só para lançamento feito por engano: ' +
        'joia usada em cliente não volta ao estoque.',
      botao: 'Estornar',
      perigo: true,
      acao: async () => {
        try {
          await api.post('/movimentacoes', {
            produto_id: l.produto_id, tipo: 'ESTORNO', quantidade: l.quantidade, chave: crypto.randomUUID(), estorno_de: l.id,
          });
        } catch (e) { setErro(mensagemErro(e)); return; }
        setErro(''); setAviso(`Lançamento nº ${l.id} estornado.`);
        setTimeout(() => setAviso(''), 4000);
        await carregar();
      },
    });
  }

  const visiveis = linhas ?? [];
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
            {haMais && <> · mostrando os {linhas.length} mais recentes; use os filtros para ver os anteriores</>}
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
