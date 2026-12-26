import { useEffect, useRef, useState, type ReactNode } from 'react';
import { supabase } from '../supabase';
import { ir } from '../rota';
import { Aviso, Foto } from '../componentes';
import { medidaPrincipal, mm, reais, situacao } from '../catalogo';
import { comSinal, tiposDoPerfil } from '../estoque';
import type { Modelo, Movimentacao, Perfil, Produto, TipoMovimentacao } from '../tipos';
import Movimentar, { useTipos } from './Movimentar';

const TEXTO_SITUACAO = { disponivel: 'Disponível', baixo: 'Estoque baixo', esgotado: 'Esgotada' };

// Painel lateral (tela inteira no celular) com todas as variantes do modelo.
export default function DetalheModelo({ modelo, perfil, recarregar }: {
  modelo: Modelo; perfil: Perfil; recarregar: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [custos, setCustos] = useState<Record<string, number | null>>({});
  const [movendo, setMovendo] = useState<Produto | null>(null);
  const [aviso, setAviso] = useState('');
  const tipos = useTipos();
  const lanca = tipos != null && tiposDoPerfil(tipos, perfil.papel).length > 0;
  const soSaida = tipos != null && tiposDoPerfil(tipos, perfil.papel).length === 1;
  const veCusto = perfil.papel !== 'profissional';

  function concluido(m: Movimentacao, tipo: TipoMovimentacao) {
    const msg = `Registrado: ${tipo.nome}, ${comSinal(m.delta)} em ${movendo?.codigo}. Saldo agora: ${m.saldo_apos}.`;
    setAviso(msg);
    setTimeout(() => setAviso((a) => (a === msg ? '' : a)), 5000);
    recarregar();
  }

  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  useEffect(() => {
    if (!veCusto) return;
    supabase.from('produto_custos').select('produto_id, custo_medio').in('produto_id', modelo.variantes.map((v) => v.id))
      .then(({ data }) => setCustos(Object.fromEntries((data ?? []).map((c) => [c.produto_id, c.custo_medio]))));
  }, [modelo, veCusto]);

  return (
    <dialog ref={ref} className="detalhe" aria-labelledby="detalhe-titulo" onClose={(e) => { if (e.target === ref.current) ir(); }}  // o React repassa o fechamento do formulário interno
            onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}>
      <div className="detalhe-conteudo">
        <button className="fechar" onClick={() => ref.current?.close()} aria-label="Fechar">×</button>
        <Foto caminho={modelo.foto_path} descricao={modelo.nome} rotulo={modelo.variantes[0].prefixo} />
        <h2 id="detalhe-titulo">{modelo.nome}</h2>
        <dl className="ficha">
          <div><dt>Família</dt><dd>{modelo.familia}</dd></div>
          <div><dt>Material</dt><dd>{modelo.material ?? 'Não informado'}</dd></div>
          {modelo.categoria && <div><dt>Categoria</dt><dd>{modelo.categoria}</dd></div>}
        </dl>

        <h3>{modelo.variantes.length === 1 ? 'Variante' : `${modelo.variantes.length} variantes`}</h3>
        <ul className="variantes">
          {modelo.variantes.map((v) => (
            <Variante key={v.id} v={v} custo={veCusto ? custos[v.id] : undefined}>
              {lanca && v.status !== 'arquivado' && (
                <button className="botao" disabled={soSaida && v.saldo === 0} onClick={() => setMovendo(v)}>
                  {soSaida ? 'Registrar saída' : 'Movimentar'}
                </button>
              )}
              <a className="link" href={`#/movimentacoes/${v.codigo}`}>Histórico</a>
            </Variante>
          ))}
        </ul>

        {perfil.papel === 'administrador' && (
          <button className="botao" onClick={() => ir(`editar/${modelo.id}`)}>Editar cadastro</button>
        )}
      </div>
      <div className="mensagens" aria-live="polite"><Aviso tipo="ok">{aviso}</Aviso></div>
      {movendo && tipos && (
        <Movimentar produto={movendo} perfil={perfil} tipos={tipos} fechar={() => setMovendo(null)} concluido={concluido} />
      )}
    </dialog>
  );
}

function Variante({ v, custo, children }: { v: Produto; custo?: number | null; children: ReactNode }) {
  const s = situacao(v);
  const detalhes = [
    v.pedra_mm != null && v.comprimento_mm != null ? `pedra ${mm(v.pedra_mm)} mm` : null,
    v.rosca && `rosca ${v.rosca.toLowerCase()}`,
    v.cor,
  ].filter(Boolean).join(', ');
  return (
    <li className="variante">
      <div>
        <p className="codigo">{v.codigo}</p>
        <p className="medida">{medidaPrincipal(v) || 'Medidas não informadas'}</p>
        {detalhes && <p className="apoio">{detalhes}</p>}
      </div>
      <div className="variante-numeros">
        <p className="preco">{v.preco_venda != null ? reais(v.preco_venda) : 'Sem preço'}</p>
        {custo !== undefined && <p className="apoio">custo {custo != null ? reais(custo) : 'não informado'}</p>}
        <p className={`estoque estoque-${s}`}>
          {v.saldo} {v.saldo === 1 ? 'unidade' : 'unidades'}
          <span className="sr"> ({TEXTO_SITUACAO[s]})</span>
        </p>
        {v.status === 'descontinuado' && <p className="etiqueta">Descontinuada</p>}
      </div>
      <div className="variante-acoes">{children}</div>
    </li>
  );
}
