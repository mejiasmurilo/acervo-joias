// Regras do catálogo: agrupar variantes em modelos, buscar, filtrar e resumir o estoque.
// Funções puras: o catálogo inteiro (até alguns milhares de IDs) cabe na memória e filtra na hora.
import type { Modelo, Produto } from './tipos';

export type Situacao = 'disponivel' | 'baixo' | 'esgotado';

export interface Filtros {
  busca: string;
  familia: string;
  material: string;
  categoria: string;
  tamanho: string;    // comprimento ou diâmetro, em mm
  espessura: string;  // em mm
  situacao: '' | 'baixo' | 'esgotado' | 'pendente' | 'disponivel';
}

export const FILTROS_VAZIOS: Filtros = {
  busca: '', familia: '', material: '', categoria: '', tamanho: '', espessura: '', situacao: '',
};

export const normalizar = (texto: string) =>
  texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/,/g, '.');

export const mm = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
export const reais = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export function situacao(v: Produto): Situacao {
  if (v.saldo === 0) return 'esgotado';
  if (v.estoque_minimo > 0 && v.saldo <= v.estoque_minimo) return 'baixo';
  return 'disponivel';
}

// Alertas só valem para joias ativas: descontinuada esgotada é o esperado.
const alerta = (v: Produto, s: Situacao) => v.status === 'ativo' && situacao(v) === s;

// Comprimento (barras, labrets) ou diâmetro (argolas): a medida que o profissional procura primeiro.
export const tamanho = (v: Produto) => v.comprimento_mm ?? v.diametro_mm;

export function medidaPrincipal(v: Produto): string {
  const t = tamanho(v), e = v.espessura_mm;
  if (e != null && t != null) return `${mm(e)} × ${mm(t)} mm`;
  if (t != null) return `${mm(t)} mm`;
  if (e != null) return `${mm(e)} mm`;
  if (v.pedra_mm != null) return `pedra ${mm(v.pedra_mm)} mm`;
  return '';
}

const porMedida = (a: Produto, b: Produto) =>
  (tamanho(a) ?? 0) - (tamanho(b) ?? 0) || (a.espessura_mm ?? 0) - (b.espessura_mm ?? 0)
  || (a.pedra_mm ?? 0) - (b.pedra_mm ?? 0) || a.codigo.localeCompare(b.codigo);

// Agrupa as variantes por modelo, sem as arquivadas. Modelos em ordem alfabética, variantes por medida.
export function agrupar(produtos: Produto[]): Modelo[] {
  const modelos = new Map<string, Modelo>();
  for (const v of produtos) {
    if (v.status === 'arquivado') continue;
    let m = modelos.get(v.modelo_id);
    if (!m) {
      m = { id: v.modelo_id, nome: v.nome, familia: v.familia, categoria: v.categoria, material: v.material,
            foto_path: null, variantes: [] };
      modelos.set(v.modelo_id, m);
    }
    m.variantes.push(v);
  }
  for (const m of modelos.values()) {
    m.variantes.sort(porMedida);
    m.foto_path = m.variantes.find((v) => v.foto_path)?.foto_path ?? null;
  }
  return [...modelos.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

function textoBusca(v: Produto): string {
  const medidas = [v.comprimento_mm, v.diametro_mm, v.espessura_mm, v.pedra_mm]
    .filter((n): n is number => n != null).map((n) => `${n}mm`);
  return normalizar([v.codigo, v.nome, v.familia, v.material, v.categoria, v.cor, v.rosca, ...medidas]
    .filter(Boolean).join(' '));
}

function variantePassa(v: Produto, f: Filtros, termos: string[]): boolean {
  if (f.familia && v.familia !== f.familia) return false;
  if (f.material && v.material !== f.material) return false;
  if (f.categoria && v.categoria !== f.categoria) return false;
  if (f.tamanho && tamanho(v) !== Number(f.tamanho)) return false;
  if (f.espessura && v.espessura_mm !== Number(f.espessura)) return false;
  if (f.situacao === 'pendente' && v.campos_pendentes.length === 0) return false;
  if (f.situacao === 'disponivel' && v.saldo === 0) return false;
  if ((f.situacao === 'baixo' || f.situacao === 'esgotado') && !alerta(v, f.situacao)) return false;
  if (termos.length) {
    const texto = textoBusca(v);
    if (!termos.every((t) => texto.includes(t))) return false;
  }
  return true;
}

// Mantém em cada modelo só as variantes que atendem a todos os filtros; some o modelo que ficar vazio.
export function filtrar(modelos: Modelo[], f: Filtros): Modelo[] {
  // "8 mm" e "8mm" significam a mesma coisa na busca.
  const termos = normalizar(f.busca).replace(/(\d)\s+mm\b/g, '$1mm').split(/\s+/).filter(Boolean);
  return modelos
    .map((m) => ({ ...m, variantes: m.variantes.filter((v) => variantePassa(v, f, termos)) }))
    .filter((m) => m.variantes.length > 0);
}

export function resumo(produtos: Produto[]) {
  const visiveis = produtos.filter((v) => v.status !== 'arquivado');
  return {
    modelos: new Set(visiveis.map((v) => v.modelo_id)).size,
    joias: visiveis.length,
    unidades: visiveis.reduce((soma, v) => soma + v.saldo, 0),
    baixo: visiveis.filter((v) => alerta(v, 'baixo')).length,
    esgotado: visiveis.filter((v) => alerta(v, 'esgotado')).length,
  };
}

// Valores distintos para montar as opções dos filtros.
export function opcoes(produtos: Produto[]) {
  const visiveis = produtos.filter((v) => v.status !== 'arquivado');
  const textos = (f: (v: Produto) => string | null) =>
    [...new Set(visiveis.map(f).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const numeros = (f: (v: Produto) => number | null) =>
    [...new Set(visiveis.map(f).filter((x): x is number => x != null))].sort((a, b) => a - b);
  return {
    familias: textos((v) => v.familia),
    materiais: textos((v) => v.material),
    categorias: textos((v) => v.categoria),
    tamanhos: numeros(tamanho),
    espessuras: numeros((v) => v.espessura_mm),
  };
}

// Régua de medidas do cartão: cada tamanho uma vez; riscado se todas as variantes daquele tamanho estão esgotadas.
export function regua(m: Modelo): { valor: number; esgotado: boolean }[] {
  const medida = m.variantes.some((v) => tamanho(v) != null) ? tamanho : (v: Produto) => v.espessura_mm;
  const marcas = new Map<number, boolean>();
  for (const v of m.variantes) {
    const valor = medida(v);
    if (valor == null) continue;
    marcas.set(valor, (marcas.get(valor) ?? true) && v.saldo === 0);
  }
  return [...marcas].sort((a, b) => a[0] - b[0]).map(([valor, esgotado]) => ({ valor, esgotado }));
}

export function faixaPreco(m: Modelo): string {
  const precos = m.variantes.map((v) => v.preco_venda).filter((p): p is number => p != null);
  if (!precos.length) return 'Sem preço';
  const menor = Math.min(...precos);
  return precos.some((p) => p !== menor) ? `a partir de ${reais(menor)}` : reais(menor);
}

// Total disponível e, se houver, quais medidas pedem reposição (baixas ou esgotadas).
export function disponibilidade(m: Modelo): { texto: string; situacao: Situacao; repor: string | null } {
  const total = m.variantes.reduce((s, v) => s + v.saldo, 0);
  const pedem = m.variantes.filter((v) => alerta(v, 'baixo') || alerta(v, 'esgotado'));
  // Mesma medida da régua do cartão: o tamanho, ou a espessura quando o modelo não tem tamanho.
  const medida = m.variantes.some((v) => tamanho(v) != null) ? tamanho : (v: Produto) => v.espessura_mm;
  const valores = [...new Set(pedem.map(medida).filter((n): n is number => n != null))].sort((a, b) => a - b);
  const repor = pedem.length && total > 0 ? (valores.length ? `Repor ${valores.map(mm).join(', ')} mm` : 'Repor') : null;
  if (total === 0) return { texto: 'Esgotado', situacao: 'esgotado', repor: null };
  return { texto: total === 1 ? '1 disponível' : `${total} disponíveis`, situacao: repor ? 'baixo' : 'disponivel', repor };
}

// Aviso de cadastro incompleto no cartão: a falta de foto já aparece na própria ilustração.
export const incompleto = (m: Modelo) => m.variantes.some((v) => v.campos_pendentes.some((c) => c !== 'foto'));
