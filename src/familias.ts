// Sugestão de prefixo de 3 letras para uma família nova, sem conflito com os existentes.
// Ordem de preferência: iniciais (nomes com 3+ palavras), depois a 1ª letra + 2 letras seguintes do nome,
// mantendo a ordem em que aparecem (Labret → LAB, Argola → ARG).
export function sugerirPrefixo(nome: string, existentes: string[]): string | null {
  const palavras = nome.normalize('NFD').replace(/\p{Diacritic}/gu, '').toUpperCase()
    .split(/[^A-Z]+/).filter(Boolean);
  const letras = palavras.join('');
  if (letras.length < 3) return null;

  const usados = new Set(existentes.map((p) => p.toUpperCase()));
  const candidatos: string[] = [];
  if (palavras.length >= 3) candidatos.push(palavras.slice(0, 3).map((p) => p[0]).join(''));
  for (let i = 1; i < letras.length; i++) {
    for (let j = i + 1; j < letras.length; j++) candidatos.push(letras[0] + letras[i] + letras[j]);
  }
  return candidatos.find((c) => !usados.has(c)) ?? null;
}

export const prefixoValido = (p: string) => /^[A-Z]{3}$/.test(p);
