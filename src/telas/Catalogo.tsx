import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { mensagemErro, supabase } from '../supabase';
import { ir } from '../rota';
import { Aviso, Carregando, Foto } from '../componentes';
import {
  agrupar, disponibilidade, faixaPreco, filtrar, FILTROS_VAZIOS, incompleto, mm, opcoes, regua, resumo, type Filtros,
} from '../catalogo';
import type { Modelo, Perfil, Produto } from '../tipos';
import DetalheModelo from './DetalheModelo';

export function useProdutos() {
  const [produtos, setProdutos] = useState<Produto[] | null>(null);
  const [erro, setErro] = useState('');
  const recarregar = useCallback(() => {
    supabase.from('v_produtos').select('*').then(({ data, error }) => {
      if (error) setErro(mensagemErro(error)); else { setErro(''); setProdutos(data as Produto[]); }
    });
  }, []);
  useEffect(() => {
    recarregar();
    // Outra pessoa pode ter lançado enquanto a tela estava em segundo plano: atualiza ao voltar.
    const aoVoltar = () => { if (document.visibilityState === 'visible') recarregar(); };
    document.addEventListener('visibilitychange', aoVoltar);
    return () => document.removeEventListener('visibilitychange', aoVoltar);
  }, [recarregar]);
  return { produtos, erro, recarregar };
}

export default function Catalogo({ perfil, modeloAberto }: { perfil: Perfil; modeloAberto?: string }) {
  const { produtos, erro, recarregar } = useProdutos();
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_VAZIOS);
  const busca = useRef<HTMLInputElement>(null);
  const admin = perfil.papel === 'administrador';

  const todos = useMemo(() => agrupar(produtos ?? []), [produtos]);
  const visiveis = useMemo(() => filtrar(todos, filtros), [todos, filtros]);
  const numeros = useMemo(() => resumo(produtos ?? []), [produtos]);
  const listas = useMemo(() => opcoes(produtos ?? []), [produtos]);
  const filtrando = Object.values(filtros).some(Boolean);
  const mudar = (campo: keyof Filtros, valor: string) => setFiltros((f) => ({ ...f, [campo]: valor }));
  const alternar = (s: Filtros['situacao']) => mudar('situacao', filtros.situacao === s ? '' : s);

  // "/" leva à busca no computador, como em lojas on-line.
  useEffect(() => {
    const atalho = (e: KeyboardEvent) => {
      if (e.key === '/' && document.activeElement?.tagName !== 'INPUT') { e.preventDefault(); busca.current?.focus(); }
    };
    addEventListener('keydown', atalho);
    return () => removeEventListener('keydown', atalho);
  }, []);

  if (erro) return <main className="pagina"><Aviso>{erro}</Aviso></main>;
  if (!produtos) return <main className="pagina"><Carregando /></main>;

  const aberto = modeloAberto ? todos.find((m) => m.id === modeloAberto) : undefined;

  return (
    <main className="pagina catalogo">
      {/* No celular, só a busca fica à vista enquanto se digita: o resultado sobe para a primeira tela. */}
      <section className={`painel-busca ${filtros.busca.trim() && !Object.entries(filtros).some(([k, v]) => k !== 'busca' && v) ? 'buscando' : ''}`}
               aria-label="Busca e filtros">
        <input ref={busca} className="busca" type="search" placeholder="Nome, ID ou medida (ex.: 8 mm)"
               aria-label="Buscar joias" value={filtros.busca} onChange={(e) => mudar('busca', e.target.value)} />

        <div className="resumo">
          <span><strong>{numeros.modelos}</strong> modelos</span>
          <span><strong>{numeros.joias}</strong> joias cadastradas</span>
          <button className={filtros.situacao === 'disponivel' ? 'ativo' : ''} aria-pressed={filtros.situacao === 'disponivel'}
                  onClick={() => alternar('disponivel')}>
            <strong>{numeros.unidades}</strong> unidades disponíveis
          </button>
          <button className={`alerta-baixo ${filtros.situacao === 'baixo' ? 'ativo' : ''}`} aria-pressed={filtros.situacao === 'baixo'}
                  disabled={!numeros.baixo} onClick={() => alternar('baixo')}>
            <strong>{numeros.baixo}</strong> com estoque baixo
          </button>
          <button className={`alerta-esgotado ${filtros.situacao === 'esgotado' ? 'ativo' : ''}`} aria-pressed={filtros.situacao === 'esgotado'}
                  disabled={!numeros.esgotado} onClick={() => alternar('esgotado')}>
            <strong>{numeros.esgotado}</strong> esgotadas
          </button>
        </div>

        {listas.categorias.length > 0 && (
          <div className="categorias" role="group" aria-label="Categorias">
            <button aria-pressed={!filtros.categoria} onClick={() => mudar('categoria', '')}>Todas</button>
            {listas.categorias.map((c) => (
              <button key={c} aria-pressed={filtros.categoria === c} onClick={() => mudar('categoria', filtros.categoria === c ? '' : c)}>{c}</button>
            ))}
          </div>
        )}

        <div className="filtros">
          <Selecao rotulo="Família" valor={filtros.familia} opcoes={listas.familias} mudar={(v) => mudar('familia', v)} />
          <Selecao rotulo="Material" valor={filtros.material} opcoes={listas.materiais} mudar={(v) => mudar('material', v)} />
          <Selecao rotulo="Tamanho" valor={filtros.tamanho} mudar={(v) => mudar('tamanho', v)}
                   opcoes={listas.tamanhos.map(String)} formatar={(v) => `${mm(Number(v))} mm`} />
          <Selecao rotulo="Espessura" valor={filtros.espessura} mudar={(v) => mudar('espessura', v)}
                   opcoes={listas.espessuras.map(String)} formatar={(v) => `${mm(Number(v))} mm`} />
          {filtrando && <button className="link" onClick={() => setFiltros(FILTROS_VAZIOS)}>Limpar filtros</button>}
        </div>
      </section>

      {visiveis.length > 0 ? (
        <ul className="galeria" aria-label={`${visiveis.length} modelos`}>
          {visiveis.map((m) => <li key={m.id}><Cartao modelo={m} admin={admin} /></li>)}
        </ul>
      ) : todos.length === 0 ? (
        <div className="vazio">
          <p>O catálogo ainda está vazio.</p>
          {admin && <button className="botao" onClick={() => ir('nova')}>Cadastrar a primeira joia</button>}
        </div>
      ) : (
        <div className="vazio">
          <p>Nenhuma joia atende a esses filtros.</p>
          <button className="botao secundario" onClick={() => setFiltros(FILTROS_VAZIOS)}>Limpar filtros</button>
        </div>
      )}

      {aberto && <DetalheModelo modelo={aberto} perfil={perfil} recarregar={recarregar} />}
      {modeloAberto && !aberto && <DetalheAusente />}
    </main>
  );
}

function Selecao({ rotulo, valor, opcoes, mudar, formatar = (v) => v }: {
  rotulo: string; valor: string; opcoes: string[]; mudar: (v: string) => void; formatar?: (v: string) => string;
}) {
  if (!opcoes.length) return null;
  return (
    <label className="selecao">
      <span>{rotulo}</span>
      <select value={valor} onChange={(e) => mudar(e.target.value)}>
        <option value="">Todas</option>
        {opcoes.map((o) => <option key={o} value={o}>{formatar(o)}</option>)}
      </select>
    </label>
  );
}

function Cartao({ modelo, admin }: { modelo: Modelo; admin: boolean }) {
  const marcas = regua(modelo);
  const estoque = disponibilidade(modelo);
  const [primeira, ...outras] = modelo.variantes;
  const pendente = admin && incompleto(modelo);
  const descontinuado = modelo.variantes.every((v) => v.status === 'descontinuado');
  return (
    <a className="cartao" href={`#/modelo/${modelo.id}`}>
      <Foto caminho={modelo.foto_path} descricao={modelo.nome} rotulo={primeira.prefixo} />
      <div className="cartao-corpo">
        <h2>{modelo.nome}</h2>
        <p className="codigo">{primeira.codigo}{outras.length > 0 && <span> +{outras.length}</span>}</p>
        <p className="material">{[modelo.material ?? 'Material não informado', modelo.familia].join(', ')}</p>
        {marcas.length > 0 && (
          <p className="regua" aria-label="Medidas disponíveis">
            {marcas.map((m) => (
              <span key={m.valor} className={m.esgotado ? 'esgotada' : ''} title={m.esgotado ? 'Esgotada' : undefined}>
                {mm(m.valor)}
              </span>
            ))}
            <span className="unidade">mm</span>
          </p>
        )}
        <div className="cartao-rodape">
          <span className="preco">{faixaPreco(modelo)}</span>
          <span className={`estoque estoque-${estoque.situacao}`}>{estoque.texto}</span>
        </div>
        {estoque.repor && <p className="repor">{estoque.repor}</p>}
        {(pendente || descontinuado) && (
          <p className="etiquetas">
            {descontinuado && <span className="etiqueta">Descontinuado</span>}
            {pendente && <span className="etiqueta etiqueta-pendente">Cadastro incompleto</span>}
          </p>
        )}
      </div>
    </a>
  );
}

function DetalheAusente() {
  return (
    <div className="vazio">
      <p>Esta joia não está mais no catálogo.</p>
      <button className="botao secundario" onClick={() => ir()}>Voltar ao catálogo</button>
    </div>
  );
}
