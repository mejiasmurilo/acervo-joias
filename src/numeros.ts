// Números digitados com vírgula ou ponto; vazio = não informado.
export const paraTexto = (n: number | null | undefined) => (n == null ? '' : String(n).replace('.', ','));
// Dinheiro sempre com dois decimais: 119,90.
export const reaisParaTexto = (n: number | null | undefined) => (n == null ? '' : n.toFixed(2).replace('.', ','));
export function paraNumero(texto: string, rotulo: string, inteiro = false): number | null {
  const t = texto.trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0 || (inteiro && !Number.isInteger(n))) {
    throw new Error(`${rotulo}: informe um número ${inteiro ? 'inteiro ' : ''}válido.`);
  }
  return n;
}
