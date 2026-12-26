import { useEffect, useRef, useState, type FormEvent } from 'react';
import { mensagemErro, supabase } from '../supabase';
import { Aviso } from '../componentes';
import { lerLancamento, pedeFornecedor, tiposDoPerfil } from '../estoque';
import { medidaPrincipal, reais } from '../catalogo';
import { reaisParaTexto } from '../numeros';
import type { Fornecedor, Movimentacao, Perfil, Produto, TipoMovimentacao } from '../tipos';

// Tipos de movimentação mudam raramente: uma consulta por sessão basta.
let tiposEmCache: Promise<TipoMovimentacao[]> | null = null;
export function useTipos() {
  const [tipos, setTipos] = useState<TipoMovimentacao[] | null>(null);
  useEffect(() => {
    tiposEmCache ??= Promise.resolve(supabase.from('tipos_movimentacao').select('*').order('codigo')).then(({ data, error }) => {
      if (error) { tiposEmCache = null; throw error; }
      return data as TipoMovimentacao[];
    });
    tiposEmCache.then(setTipos, (e) => { mensagemErro(e); setTipos([]); });
  }, []);
  return tipos;
}

const BOTAO: Record<string, string> = {
  SAIDA_ATENDIMENTO: 'Confirmar saída', ENTRADA_COMPRA: 'Confirmar entrada', DEVOLUCAO_FORNECEDOR: 'Confirmar devolução',
  AJUSTE_INVENTARIO: 'Confirmar ajuste', PERDA: 'Confirmar perda', DESCARTE: 'Confirmar descarte',
};

// Formulário de lançamento de uma variante. O saldo é validado de novo no banco, com a linha travada:
// a prévia daqui pode estar desatualizada se outra pessoa lançou ao mesmo tempo.
export default function Movimentar({ produto, perfil, tipos, fechar, concluido }: {
  produto: Produto; perfil: Perfil; tipos: TipoMovimentacao[];
  fechar: () => void; concluido: (m: Movimentacao, tipo: TipoMovimentacao) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const permitidos = tiposDoPerfil(tipos, perfil.papel);
  const [codigo, setCodigo] = useState(permitidos.find((t) => t.codigo === 'SAIDA_ATENDIMENTO')?.codigo ?? permitidos[0]?.codigo);
  const [quantidade, setQuantidade] = useState('1');
  const [preco, setPreco] = useState(reaisParaTexto(produto.preco_venda));
  const [custo, setCusto] = useState('');
  const [fornecedor, setFornecedor] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [fornecedores, setFornecedores] = useState<Fornecedor[]>([]);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  // Mesma chave em todas as tentativas deste formulário: um reenvio (toque duplo, rede instável) não duplica o lançamento.
  const [chave] = useState(() => crypto.randomUUID());
  const tipo = permitidos.find((t) => t.codigo === codigo);

  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  useEffect(() => {
    if (perfil.papel !== 'administrador') return;
    supabase.from('fornecedores').select('*').eq('ativo', true).order('nome')
      .then(({ data }) => setFornecedores((data ?? []) as Fornecedor[]));
  }, [perfil.papel]);

  if (!tipo) return null;
  let previa: number | null = null;
  try { previa = produto.saldo + lerLancamento(tipo, produto.saldo, { quantidade, preco, custo }).delta; } catch { /* sem prévia */ }

  function trocarTipo(novo: string) {
    setCodigo(novo); setErro('');
    setQuantidade(tipos.find((t) => t.codigo === novo)?.sinal === 0 ? '' : '1');
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!tipo || enviando) return;
    let l;
    try { l = lerLancamento(tipo, produto.saldo, { quantidade, preco, custo }); } catch (falha) { return setErro((falha as Error).message); }
    setErro(''); setEnviando(true);
    const { data, error } = await supabase.rpc('registrar_movimentacao', {
      p_produto_id: produto.id, p_tipo: tipo.codigo, p_quantidade: l.quantidade, p_chave: chave,
      p_custo_unitario: l.custo, p_preco_unitario: l.preco,
      p_fornecedor_id: pedeFornecedor(tipo.codigo) && fornecedor ? Number(fornecedor) : null,
      p_observacoes: observacoes.trim() || null,
    });
    setEnviando(false);
    if (error) return setErro(mensagemErro(error));
    concluido(data as Movimentacao, tipo);
    ref.current?.close();
  }

  const soSaida = permitidos.length === 1;
  return (
    <dialog ref={ref} className="movimentar" aria-labelledby="mov-titulo" onClose={fechar}>
      <form onSubmit={enviar}>
        <h2 id="mov-titulo">{soSaida ? 'Registrar saída' : 'Movimentar estoque'}</h2>
        <div className="mov-produto">
          <p><span className="codigo">{produto.codigo}</span> {produto.nome}</p>
          <p className="apoio">
            {medidaPrincipal(produto) || 'Medidas não informadas'} · saldo atual {produto.saldo}
            {previa != null && previa !== produto.saldo && <> → <strong>{previa}</strong></>}
          </p>
        </div>

        {!soSaida && (
          <label>Tipo
            <select value={codigo} onChange={(e) => trocarTipo(e.target.value)}>
              {permitidos.map((t) => <option key={t.codigo} value={t.codigo}>{t.nome}</option>)}
            </select>
          </label>
        )}

        <div className="mov-campos">
          <label>{tipo.sinal === 0 ? 'Diferença da contagem' : 'Quantidade'}
            <input inputMode={tipo.sinal === 0 ? 'text' : 'numeric'} value={quantidade} autoFocus={tipo.sinal === 0}
                   placeholder={tipo.sinal === 0 ? 'ex.: −2 ou 3' : undefined} onChange={(e) => setQuantidade(e.target.value)} />
          </label>
          {tipo.codigo === 'SAIDA_ATENDIMENTO' && (
            <label>Preço praticado (R$)
              <input inputMode="decimal" value={preco} onChange={(e) => setPreco(e.target.value)} />
            </label>
          )}
          {tipo.codigo === 'ENTRADA_COMPRA' && (
            <label>Custo unitário (R$)
              <input inputMode="decimal" value={custo} autoFocus onChange={(e) => setCusto(e.target.value)} />
            </label>
          )}
        </div>
        {tipo.codigo === 'SAIDA_ATENDIMENTO' && produto.preco_venda != null && (
          <p className="apoio">Preço de tabela: {reais(produto.preco_venda)}. Altere só se o valor cobrado foi outro.</p>
        )}
        {tipo.sinal === 0 && <p className="apoio">Positivo se sobrou peça na contagem, negativo se faltou.</p>}

        {pedeFornecedor(tipo.codigo) && (
          <label>Fornecedor
            <select value={fornecedor} onChange={(e) => setFornecedor(e.target.value)}>
              <option value="">Não informado</option>
              {fornecedores.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
            </select>
          </label>
        )}

        <label>Observações
          <input value={observacoes} onChange={(e) => setObservacoes(e.target.value)}
                 placeholder={tipo.natureza === 'administrativa' ? 'Motivo (recomendado)' : 'Opcional'} />
        </label>

        <Aviso>{erro}</Aviso>
        <div className="acoes">
          <button type="button" className="botao secundario" onClick={() => ref.current?.close()}>Cancelar</button>
          <button className="botao" disabled={enviando}>{enviando ? 'Registrando…' : BOTAO[tipo.codigo] ?? 'Confirmar'}</button>
        </div>
        {tipo.natureza === 'administrativa' && (
          <p className="apoio">Lançamento administrativo: não conta como venda.</p>
        )}
      </form>
    </dialog>
  );
}
