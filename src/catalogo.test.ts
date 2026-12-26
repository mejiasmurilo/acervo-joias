import { describe, expect, it } from 'vitest';
import {
  agrupar, disponibilidade, faixaPreco, filtrar, FILTROS_VAZIOS, incompleto, medidaPrincipal, regua, resumo,
} from './catalogo';
import { sugerirPrefixo } from './familias';
import type { Produto } from './tipos';

// Variantes fictícias de teste.
let seq = 0;
const v = (extra: Partial<Produto>): Produto => ({
  id: `p${++seq}`, codigo: `TST-${String(seq).padStart(4, '0')}`, modelo_id: 'm1', nome: 'Labret teste',
  familia: 'Labret', prefixo: 'TST', categoria: 'Orelha', material: 'Titânio',
  comprimento_mm: null, espessura_mm: null, diametro_mm: null, rosca: null, pedra_mm: null, cor: null,
  preco_venda: 50, saldo: 5, estoque_minimo: 0, status: 'ativo', foto_path: null, criado_em: '', campos_pendentes: [],
  ...extra,
});

const produtos = [
  v({ comprimento_mm: 10, espessura_mm: 1.2, saldo: 0 }),
  v({ comprimento_mm: 6, espessura_mm: 1.2, saldo: 4, estoque_minimo: 2 }),
  v({ comprimento_mm: 8, espessura_mm: 1.2, saldo: 1, estoque_minimo: 2, preco_venda: 60 }),
  v({ modelo_id: 'm2', nome: 'Argola teste', familia: 'Argola', material: 'Aço cirúrgico', categoria: 'Nariz',
      diametro_mm: 8, espessura_mm: 1, cor: 'Dourada', foto_path: 'f.webp' }),
  v({ modelo_id: 'm3', nome: 'Arquivada teste', status: 'arquivado' }),
  v({ modelo_id: 'm4', nome: 'Descontinuada teste', status: 'descontinuado', saldo: 0, campos_pendentes: ['foto'] }),
];
const modelos = agrupar(produtos);
const nomes = (f: Partial<typeof FILTROS_VAZIOS>) => filtrar(modelos, { ...FILTROS_VAZIOS, ...f }).map((m) => m.nome);

describe('catálogo', () => {
  it('agrupa por modelo, esconde arquivadas e ordena variantes por medida', () => {
    expect(modelos.map((m) => m.nome)).toEqual(['Argola teste', 'Descontinuada teste', 'Labret teste']);
    expect(modelos[2].variantes.map((x) => x.comprimento_mm)).toEqual([6, 8, 10]);
    expect(modelos[0].foto_path).toBe('f.webp');
  });

  it('busca por nome sem acento, ID, material e medida', () => {
    expect(nomes({ busca: 'aco' })).toEqual(['Argola teste']);
    expect(nomes({ busca: produtos[1].codigo.toLowerCase() })).toEqual(['Labret teste']);
    expect(nomes({ busca: 'labret 8 mm' })).toEqual(['Labret teste']);
    expect(nomes({ busca: 'dourada argola' })).toEqual(['Argola teste']);
    expect(nomes({ busca: '1,2mm' })).toEqual(['Labret teste']);
    expect(nomes({ busca: 'inexistente' })).toEqual([]);
  });

  it('combina filtros e mantém só as variantes que passam', () => {
    expect(nomes({ familia: 'Labret', tamanho: '8' })).toEqual(['Labret teste']);
    expect(filtrar(modelos, { ...FILTROS_VAZIOS, tamanho: '8' }).flatMap((m) => m.variantes.length)).toEqual([1, 1]);
    expect(nomes({ material: 'Titânio', categoria: 'Nariz' })).toEqual([]);
    expect(nomes({ espessura: '1' })).toEqual(['Argola teste']);
  });

  it('alertas de estoque valem só para joias ativas', () => {
    expect(nomes({ situacao: 'esgotado' })).toEqual(['Labret teste']);  // a descontinuada esgotada não conta
    expect(nomes({ situacao: 'baixo' })).toEqual(['Labret teste']);
    expect(nomes({ situacao: 'pendente' })).toEqual(['Descontinuada teste']);
    expect(resumo(produtos)).toEqual({ modelos: 3, joias: 5, unidades: 10, baixo: 1, esgotado: 1 });
  });

  it('monta régua, preço e disponibilidade do cartão', () => {
    const labret = modelos[2];
    expect(regua(labret)).toEqual([{ valor: 6, esgotado: false }, { valor: 8, esgotado: false }, { valor: 10, esgotado: true }]);
    expect(faixaPreco(labret)).toBe('a partir de R$\u00a050,00');
    expect(disponibilidade(labret)).toEqual({ texto: '5 disponíveis', situacao: 'baixo', repor: 'Repor 8, 10 mm' });
    expect(disponibilidade(modelos[1])).toEqual({ texto: 'Esgotado', situacao: 'esgotado', repor: null });
    expect(disponibilidade(modelos[0]).repor).toBe(null);
    expect(incompleto(modelos[1])).toBe(false);  // só falta foto
    expect(regua(modelos[0])).toEqual([{ valor: 8, esgotado: false }]);  // argola: diâmetro
    expect(medidaPrincipal(labret.variantes[0])).toBe('1,2 × 6 mm');
  });
});

describe('prefixo de família', () => {
  it('sugere 3 letras na ordem do nome e evita conflitos', () => {
    expect(sugerirPrefixo('Labret', [])).toBe('LAB');
    expect(sugerirPrefixo('Argola', [])).toBe('ARG');
    expect(sugerirPrefixo('Argola', ['ARG'])).toBe('ARO');
    expect(sugerirPrefixo('Captive bead ring', [])).toBe('CBR');
    expect(sugerirPrefixo('Pé', [])).toBe(null);         // poucas letras
    expect(sugerirPrefixo('Óculos', ['OCU'])).toBe('OCL');  // sem acento
  });
});
