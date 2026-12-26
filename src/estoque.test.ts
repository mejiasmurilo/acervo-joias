import { describe, expect, it } from 'vitest';
import { comSinal, lerLancamento, tiposDoPerfil } from './estoque';
import type { TipoMovimentacao } from './tipos';

const tipo = (codigo: string, sinal: -1 | 0 | 1, papeis: TipoMovimentacao['papeis'] = ['administrador']): TipoMovimentacao =>
  ({ codigo, nome: codigo, sinal, natureza: 'administrativa', papeis });
const SAIDA = tipo('SAIDA_ATENDIMENTO', -1, ['administrador', 'profissional']);
const COMPRA = tipo('ENTRADA_COMPRA', 1);
const AJUSTE = tipo('AJUSTE_INVENTARIO', 0);
const vazio = { quantidade: '1', preco: '', custo: '' };

describe('lançamento de estoque', () => {
  it('profissional só lança saída; estorno nunca aparece na tela de lançamento', () => {
    const todos = [SAIDA, COMPRA, AJUSTE, tipo('ESTORNO', 0)];
    expect(tiposDoPerfil(todos, 'profissional').map((t) => t.codigo)).toEqual(['SAIDA_ATENDIMENTO']);
    expect(tiposDoPerfil(todos, 'administrador').map((t) => t.codigo)).toEqual(['ENTRADA_COMPRA', 'SAIDA_ATENDIMENTO', 'AJUSTE_INVENTARIO']);
    expect(tiposDoPerfil(todos, 'gerencia')).toEqual([]);
  });

  it('saída: quantidade positiva, sem passar do saldo, preço com vírgula', () => {
    expect(lerLancamento(SAIDA, 3, { ...vazio, quantidade: '2', preco: '119,90' }))
      .toEqual({ delta: -2, quantidade: 2, preco: 119.9, custo: null });
    expect(() => lerLancamento(SAIDA, 1, { ...vazio, quantidade: '2' })).toThrow('há 1 unidade');
    expect(() => lerLancamento(SAIDA, 5, { ...vazio, quantidade: '-1' })).toThrow('maior que zero');
    expect(() => lerLancamento(SAIDA, 5, { ...vazio, quantidade: '1,5' })).toThrow('inteira');
  });

  it('compra exige custo; ajuste aceita diferença negativa', () => {
    expect(() => lerLancamento(COMPRA, 0, vazio)).toThrow('custo unitário');
    expect(lerLancamento(COMPRA, 0, { ...vazio, quantidade: '10', custo: '4,25' })).toMatchObject({ delta: 10, custo: 4.25 });
    expect(lerLancamento(AJUSTE, 5, { ...vazio, quantidade: '−2' })).toMatchObject({ delta: -2, quantidade: -2 });
    expect(() => lerLancamento(AJUSTE, 1, { ...vazio, quantidade: '-2' })).toThrow('Estoque insuficiente');
    expect(() => lerLancamento(AJUSTE, 5, { ...vazio, quantidade: '0' })).toThrow('diferença');
  });

  it('formata a quantidade com sinal', () => {
    expect([comSinal(3), comSinal(-1)]).toEqual(['+3', '−1']);
  });
});
