// Números digitados com vírgula ou ponto; vazio = não informado.
export const paraTexto = (n) => (n == null ? '' : String(n).replace('.', ','));
// Dinheiro sempre com dois decimais: 119,90.
export const reaisParaTexto = (n) => (n == null ? '' : n.toFixed(2).replace('.', ','));
export function paraNumero(texto, rotulo, inteiro = false) {
  const t = texto.trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0 || (inteiro && !Number.isInteger(n))) {
    throw new Error(`${rotulo}: informe um número ${inteiro ? 'inteiro ' : ''}válido.`);
  }
  return n;
}
