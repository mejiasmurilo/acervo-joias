// Regras da tela de movimentação. O banco valida tudo de novo (registrar_movimentacao):
// aqui só evitamos enviar o que com certeza seria recusado e mostramos a prévia do saldo.
import { paraNumero } from './numeros';

// Tipos que o perfil lança pela tela de movimentação. O estorno parte do histórico.
// Na ordem de uso; um tipo novo cadastrado no banco aparece no fim.
const ORDEM = ['ENTRADA_COMPRA', 'SAIDA_ATENDIMENTO', 'DEVOLUCAO_FORNECEDOR', 'AJUSTE_INVENTARIO', 'PERDA', 'DESCARTE'];
const posicao = (codigo) => (ORDEM.indexOf(codigo) + ORDEM.length + 1) % (ORDEM.length + 1);
export const tiposDoPerfil = (tipos, papel) =>
  tipos.filter((t) => t.codigo !== 'ESTORNO' && t.papeis.includes(papel)).sort((a, b) => posicao(a.codigo) - posicao(b.codigo));

export const pedeFornecedor = (tipo) => tipo === 'ENTRADA_COMPRA' || tipo === 'DEVOLUCAO_FORNECEDOR';

// quantidade vai como p_quantidade: no ajuste é a diferença com sinal; nos demais, sempre positiva.

// Lê o formulário. Lança Error com a mensagem para a pessoa quando algo não fecha.
export function lerLancamento(tipo, saldo, f) {
  const texto = f.quantidade.trim().replace('−', '-');
  const n = Number(texto);
  if (!texto || !Number.isInteger(n) || n === 0 || (tipo.sinal !== 0 && n < 0)) {
    throw new Error(tipo.sinal === 0
      ? 'Informe a diferença da contagem: positiva se sobrou, negativa (com −) se faltou.'
      : 'Informe uma quantidade inteira maior que zero.');
  }
  const delta = tipo.sinal === 0 ? n : tipo.sinal * n;
  if (saldo + delta < 0) {
    throw new Error(`Estoque insuficiente: há ${saldo} ${saldo === 1 ? 'unidade' : 'unidades'}.`);
  }
  const preco = tipo.codigo === 'SAIDA_ATENDIMENTO' ? paraNumero(f.preco, 'Preço praticado') : null;
  const custo = tipo.codigo === 'ENTRADA_COMPRA' ? paraNumero(f.custo, 'Custo unitário') : null;
  if (tipo.codigo === 'ENTRADA_COMPRA' && custo == null) throw new Error('Informe o custo unitário da compra.');
  return { delta, quantidade: n, preco, custo };
}

// "+3" / "−1" com o sinal de menos tipográfico.
export const comSinal = (delta) => (delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`);
