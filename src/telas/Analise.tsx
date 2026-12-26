import { useEffect, useState, type FormEvent } from 'react';
import { mensagemErro, supabase } from '../supabase';
import { Aviso, Carregando, Foto } from '../componentes';
import { normalizar, reais } from '../catalogo';
import { paraNumero, paraTexto } from '../numeros';
import type { Perfil } from '../tipos';

// Uma linha de public.analise_estoque(): indicadores de rotatividade + sugestão de compra de uma joia.
export interface LinhaAnalise {
  produto_id: string; codigo: string; modelo: string; familia: string; material: string | null;
  medida_principal: string | null; foto_path: string | null; status: string;
  saldo: number; estoque_minimo: number; dias_com_estoque: number;
  unidades_vendidas: number; atendimentos: number; lancamentos: number; faturamento: number;
  media_mensal: number; estoque_medio: number | null; giro_anual: number | null; cobertura_dias: number | null;
  permanencia_dias: number | null; dias_desde_ultima_venda: number | null;
  valor_investido: number | null; valor_potencial: number | null;
  classificacao: Classificacao; dados_suficientes: boolean; aviso: string | null;
  prazo_reposicao_dias: number; origem_prazo: string; acao: Acao; quantidade_sugerida: number;
  custo_estimado: number | null; justificativa: string;
}
export type Classificacao = 'Alta' | 'Média' | 'Baixa' | 'Sem movimentação';
export type Acao = 'Comprar' | 'Monitorar' | 'Reduzir compras' | 'Suspender reposição';

interface Criterios {
  periodo_dias: number; alta_vendas_mes: number; media_vendas_mes: number; exposicao_minima_dias: number;
  dias_para_suspender: number; cobertura_alvo_dias: number; prazo_padrao_dias: number; fator_excesso: number;
}

const CLASSES: Classificacao[] = ['Alta', 'Média', 'Baixa', 'Sem movimentação'];
const ACOES: Acao[] = ['Comprar', 'Monitorar', 'Reduzir compras', 'Suspender reposição'];
const num = (n: number | null, casas = 1) => (n == null ? '—' : n.toLocaleString('pt-BR', { maximumFractionDigits: casas }));
const dias = (n: number | null) => (n == null ? '—' : n === 1 ? '1 dia' : `${num(n, 0)} dias`);
const contar = <T,>(lista: T[], chave: (x: T) => string) =>
  lista.reduce<Record<string, number>>((acc, x) => { acc[chave(x)] = (acc[chave(x)] ?? 0) + 1; return acc; }, {});
const busca = (l: LinhaAnalise, termo: string) =>
  !termo || normalizar(`${l.codigo} ${l.modelo} ${l.familia} ${l.material ?? ''}`).includes(normalizar(termo));

function useAnalise() {
  const [linhas, setLinhas] = useState<LinhaAnalise[] | null>(null);
  const [criterios, setCriterios] = useState<Criterios | null>(null);
  const [erro, setErro] = useState('');
  const [versao, setVersao] = useState(0);
  useEffect(() => {
    supabase.rpc('analise_estoque').then(({ data, error }) => (error ? setErro(mensagemErro(error)) : setLinhas(data)));
    supabase.from('config_estoque').select('*').single().then(({ data }) => setCriterios(data));
  }, [versao]);
  return { linhas, criterios, erro, recarregar: () => setVersao((v) => v + 1) };
}

// Barra de filtros comum às duas telas: categorias com contagem + busca + família.
function Filtros<T extends string>({ opcoes, contagem, ativa, escolher, termo, setTermo, familia, setFamilia, familias }: {
  opcoes: T[]; contagem: Record<string, number>; ativa: T | ''; escolher: (v: T | '') => void;
  termo: string; setTermo: (v: string) => void; familia: string; setFamilia: (v: string) => void; familias: string[];
}) {
  return (
    <>
      <div className="resumo resumo-analise" role="group" aria-label="Filtrar">
        {opcoes.map((o) => (
          <button key={o} className={ativa === o ? 'ativo' : ''} aria-pressed={ativa === o} onClick={() => escolher(ativa === o ? '' : o)}>
            <strong>{contagem[o] ?? 0}</strong>{o}
          </button>
        ))}
      </div>
      <section className="filtros filtros-historico" aria-label="Busca">
        <label className="selecao">Buscar
          <input value={termo} placeholder="ID, nome ou material" onChange={(e) => setTermo(e.target.value)} />
        </label>
        <label className="selecao">Família
          <select value={familia} onChange={(e) => setFamilia(e.target.value)}>
            <option value="">Todas</option>
            {familias.map((f) => <option key={f}>{f}</option>)}
          </select>
        </label>
      </section>
    </>
  );
}

const familiasDe = (linhas: LinhaAnalise[]) => [...new Set(linhas.map((l) => l.familia))].sort((a, b) => a.localeCompare(b));

// ---------------------------------------------------------------------
// SUGESTÃO DE COMPRAS
// ---------------------------------------------------------------------
export function SugestaoCompras() {
  const { linhas, criterios, erro } = useAnalise();
  const [acao, setAcao] = useState<Acao | ''>('Comprar');
  const [termo, setTermo] = useState('');
  const [familia, setFamilia] = useState('');
  if (!linhas) return <main className="pagina">{erro ? <Aviso>{erro}</Aviso> : <Carregando />}</main>;

  const base = linhas.filter((l) => busca(l, termo) && (!familia || l.familia === familia));
  const visiveis = base.filter((l) => !acao || l.acao === acao)
    .sort((a, b) => ACOES.indexOf(a.acao) - ACOES.indexOf(b.acao) || b.quantidade_sugerida - a.quantidade_sugerida || a.codigo.localeCompare(b.codigo));
  const compras = visiveis.filter((l) => l.acao === 'Comprar');
  const unidades = compras.reduce((s, l) => s + l.quantidade_sugerida, 0);
  const custo = compras.reduce((s, l) => s + (l.custo_estimado ?? 0), 0);
  const semCusto = compras.some((l) => l.custo_estimado == null);

  return (
    <main className="pagina">
      <h1>Sugestão de compras</h1>
      <p className="apoio explicacao">
        Calculada com as vendas dos últimos {criterios?.periodo_dias ?? '…'} dias, contando só os dias em que cada joia tinha estoque.
        Compra quando o saldo não cobre o prazo de entrega mais o estoque mínimo, e sugere o suficiente para o prazo
        mais {criterios?.cobertura_alvo_dias ?? '…'} dias. A sazonalidade ainda não entra na conta: são precisos 12 meses de histórico.
      </p>
      <Filtros opcoes={ACOES} contagem={contar(base, (l) => l.acao)} ativa={acao} escolher={setAcao}
               termo={termo} setTermo={setTermo} familia={familia} setFamilia={setFamilia} familias={familiasDe(linhas)} />

      {compras.length > 0 && (
        <p className="total-compra">
          <strong>{unidades} {unidades === 1 ? 'unidade' : 'unidades'}</strong> em {compras.length} {compras.length === 1 ? 'joia' : 'joias'}
          {custo > 0 && <> · custo estimado <strong>{reais(custo)}</strong>{semCusto && ' (sem as joias que nunca tiveram custo)'}</>}
          <span className="apoio"> · pelo último custo de compra de cada joia</span>
        </p>
      )}

      {visiveis.length === 0 ? (
        <p className="vazio">{acao ? `Nenhuma joia com a sugestão "${acao}"` : 'Nenhuma joia encontrada'}{termo || familia ? ' com esses filtros' : ''}.</p>
      ) : (
        <ul className="sugestoes">
          {visiveis.map((l) => (
            <li key={l.produto_id} className={`sugestao acao-${l.acao.split(' ')[0].toLowerCase()}`}>
              <a className="sugestao-foto" href={`#/movimentacoes/${encodeURIComponent(l.codigo)}`} title="Ver o histórico desta joia">
                <Foto caminho={l.foto_path} descricao={l.modelo} rotulo={l.familia} />
              </a>
              <div className="sugestao-joia">
                <p className="codigo">{l.codigo}</p>
                <h2>{l.modelo}</h2>
                <p className="apoio">{[l.familia, l.material, l.medida_principal].filter(Boolean).join(' · ')}</p>
                <p className="justificativa">{l.justificativa}</p>
                {!l.dados_suficientes && l.aviso && <span className="etiqueta etiqueta-pendente">dados insuficientes</span>}
              </div>
              <dl className="sugestao-numeros">
                <div><dt>Estoque</dt><dd>{l.saldo}</dd></div>
                <div><dt>Média por mês</dt><dd>{num(l.media_mensal)}</dd></div>
                <div><dt>Prazo</dt><dd>{dias(l.prazo_reposicao_dias)}</dd></div>
                <div className="sugestao-acao">
                  <dt>{l.acao}</dt>
                  <dd>{l.acao === 'Comprar' ? <>{l.quantidade_sugerida} <small>un.</small></> : ' '}</dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

// ---------------------------------------------------------------------
// ROTATIVIDADE
// ---------------------------------------------------------------------
type Ordem = 'mais' | 'menos' | 'parado';
const ORDENS: Record<Ordem, { rotulo: string; comparar: (a: LinhaAnalise, b: LinhaAnalise) => number }> = {
  mais: { rotulo: 'Mais vendidas primeiro', comparar: (a, b) => b.media_mensal - a.media_mensal || b.unidades_vendidas - a.unidades_vendidas },
  menos: { rotulo: 'Menos vendidas primeiro', comparar: (a, b) => a.media_mensal - b.media_mensal || b.saldo - a.saldo },
  parado: { rotulo: 'Mais dinheiro parado', comparar: (a, b) => (b.valor_investido ?? 0) - (a.valor_investido ?? 0) },
};

export function Rotatividade({ perfil }: { perfil: Perfil }) {
  const { linhas, criterios, erro, recarregar } = useAnalise();
  const [classe, setClasse] = useState<Classificacao | ''>('');
  const [termo, setTermo] = useState('');
  const [familia, setFamilia] = useState('');
  const [ordem, setOrdem] = useState<Ordem>('mais');
  const [editando, setEditando] = useState(false);
  if (!linhas) return <main className="pagina">{erro ? <Aviso>{erro}</Aviso> : <Carregando />}</main>;

  const base = linhas.filter((l) => l.status !== 'Descontinuado' && busca(l, termo) && (!familia || l.familia === familia));
  const visiveis = base.filter((l) => !classe || l.classificacao === classe).sort(ORDENS[ordem].comparar);
  const c = criterios;

  return (
    <main className="pagina">
      <h1>Rotatividade</h1>
      {c && (
        <p className="apoio explicacao">
          Últimos {c.periodo_dias} dias. Alta: {num(c.alta_vendas_mes)} ou mais vendas por mês. Média: de {num(c.media_vendas_mes)} a {num(c.alta_vendas_mes)}.
          Baixa: menos de {num(c.media_vendas_mes)}. Sem movimentação: nenhuma venda no período. A média conta só os dias com estoque;
          com menos de {c.exposicao_minima_dias} dias, a classificação é provisória.{' '}
          {perfil.papel === 'administrador' && !editando && <button className="link" onClick={() => setEditando(true)}>Editar critérios</button>}
        </p>
      )}
      {editando && c && <EditarCriterios criterios={c} fechar={(salvou) => { setEditando(false); if (salvou) recarregar(); }} />}

      <Filtros opcoes={CLASSES} contagem={contar(base, (l) => l.classificacao)} ativa={classe} escolher={setClasse}
               termo={termo} setTermo={setTermo} familia={familia} setFamilia={setFamilia} familias={familiasDe(linhas)} />
      <label className="selecao ordem">Ordenar
        <select value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)}>
          {Object.entries(ORDENS).map(([k, o]) => <option key={k} value={k}>{o.rotulo}</option>)}
        </select>
      </label>

      {visiveis.length === 0 ? <p className="vazio">Nenhuma joia encontrada com esses filtros.</p> : (
        <div className="tabela-rolagem">
          <table className="tabela-analise">
            <thead>
              <tr>
                <th scope="col">Joia</th><th scope="col">Rotatividade</th>
                <th scope="col" className="n">Vendas</th><th scope="col" className="n">Média/mês</th>
                <th scope="col" className="n" title="Quantas vezes o estoque médio gira em um ano">Giro/ano</th>
                <th scope="col" className="n" title="Dias que o saldo atual dura no ritmo de vendas">Cobertura</th>
                <th scope="col" className="n">Última venda</th>
                <th scope="col" className="n" title="Dias médios que o estoque leva para ser vendido">Permanência</th>
                <th scope="col" className="n">Saldo</th><th scope="col" className="n">Investido</th><th scope="col" className="n">Potencial</th>
              </tr>
            </thead>
            <tbody>
              {visiveis.map((l) => (
                <tr key={l.produto_id}>
                  <th scope="row">
                    <a className="codigo" href={`#/movimentacoes/${encodeURIComponent(l.codigo)}`}>{l.codigo}</a>
                    <span className="tabela-nome">{l.modelo}</span>
                    <span className="apoio">{[l.familia, l.material, l.medida_principal].filter(Boolean).join(' · ')}</span>
                  </th>
                  <td>
                    <span className={`classe classe-${normalizar(l.classificacao).split(' ')[0]}`}>{l.classificacao}</span>
                    {!l.dados_suficientes && <span className="apoio provisoria" title={l.aviso ?? ''}>provisória</span>}
                  </td>
                  <td className="n">{l.unidades_vendidas}</td>
                  <td className="n">{num(l.media_mensal)}</td>
                  <td className="n">{num(l.giro_anual)}</td>
                  <td className="n">{dias(l.cobertura_dias)}</td>
                  <td className="n">{l.dias_desde_ultima_venda == null ? 'nunca' : l.dias_desde_ultima_venda === 0 ? 'hoje' : `há ${dias(l.dias_desde_ultima_venda)}`}</td>
                  <td className="n">{dias(l.permanencia_dias)}</td>
                  <td className="n">{l.saldo}</td>
                  <td className="n">{l.valor_investido == null ? '—' : reais(l.valor_investido)}</td>
                  <td className="n">{l.valor_potencial == null ? '—' : reais(l.valor_potencial)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}

// Critérios: só o Administrador edita (o banco garante). Valores voltam a valer na próxima consulta.
const CAMPOS: { campo: keyof Criterios; rotulo: string; inteiro: boolean; ajuda: string }[] = [
  { campo: 'periodo_dias', rotulo: 'Período analisado (dias)', inteiro: true, ajuda: 'de 30 a 730' },
  { campo: 'alta_vendas_mes', rotulo: 'Alta a partir de (vendas por mês)', inteiro: false, ajuda: 'maior que o limite da média' },
  { campo: 'media_vendas_mes', rotulo: 'Média a partir de (vendas por mês)', inteiro: false, ajuda: 'abaixo disso é baixa' },
  { campo: 'exposicao_minima_dias', rotulo: 'Dias com estoque para uma análise confiável', inteiro: true, ajuda: 'abaixo disso: provisória' },
  { campo: 'dias_para_suspender', rotulo: 'Dias com estoque sem venda para suspender', inteiro: true, ajuda: '' },
  { campo: 'cobertura_alvo_dias', rotulo: 'Cobertura além do prazo de entrega (dias)', inteiro: true, ajuda: '' },
  { campo: 'prazo_padrao_dias', rotulo: 'Prazo de entrega padrão (dias)', inteiro: true, ajuda: 'quando joia e fornecedor não têm prazo' },
  { campo: 'fator_excesso', rotulo: 'Reduzir compras acima de (vezes o estoque alvo)', inteiro: false, ajuda: '1 ou mais' },
];

function EditarCriterios({ criterios, fechar }: { criterios: Criterios; fechar: (salvou: boolean) => void }) {
  const [f, setF] = useState(() => Object.fromEntries(CAMPOS.map(({ campo }) => [campo, paraTexto(criterios[campo])])));
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    try {
      const valores: Record<string, number> = {};
      for (const { campo, rotulo, inteiro } of CAMPOS) {
        const v = paraNumero(f[campo], rotulo, inteiro);
        if (v == null) throw new Error(`Preencha "${rotulo}".`);
        valores[campo] = v;
      }
      if (valores.alta_vendas_mes <= valores.media_vendas_mes) throw new Error('O limite da alta precisa ser maior que o da média.');
      setSalvando(true);
      const { error } = await supabase.from('config_estoque').update(valores).eq('id', true);
      setSalvando(false);
      if (error) throw error;
      fechar(true);
    } catch (err) {
      setSalvando(false);
      setErro(err instanceof Error && !('code' in err) ? err.message : mensagemErro(err));
    }
  }

  return (
    <form className="criterios" onSubmit={salvar}>
      <h2>Critérios de rotatividade e compras</h2>
      <div className="criterios-campos">
        {CAMPOS.map(({ campo, rotulo, ajuda }) => (
          <label key={campo}>{rotulo}
            <input inputMode="decimal" value={f[campo]} onChange={(e) => setF({ ...f, [campo]: e.target.value })} />
            {ajuda && <span className="apoio">{ajuda}</span>}
          </label>
        ))}
      </div>
      <Aviso>{erro}</Aviso>
      <div className="acoes">
        <button className="botao" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar critérios'}</button>
        <button type="button" className="botao secundario" onClick={() => fechar(false)}>Cancelar</button>
      </div>
    </form>
  );
}
