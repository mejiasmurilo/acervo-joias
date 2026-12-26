// Formatos dos dados como chegam do banco (ver docs/BANCO_DE_DADOS.md).

// Linha da view v_produtos: uma variante (ID) com os dados do modelo.

// O que aparece num cartão do catálogo.

export const CAMPOS_TECNICOS = [
  { campo: 'espessura_mm', rotulo: 'Espessura (mm)', numerico: true },
  { campo: 'comprimento_mm', rotulo: 'Comprimento (mm)', numerico: true },
  { campo: 'diametro_mm', rotulo: 'Diâmetro interno (mm)', numerico: true },
  { campo: 'pedra_mm', rotulo: 'Pedra (mm)', numerico: true },
  { campo: 'rosca', rotulo: 'Rosca', numerico: false },
  { campo: 'cor', rotulo: 'Cor', numerico: false },
];

// Nomes legíveis das pendências de cadastro.
export const ROTULO_PENDENCIA = {
  categoria: 'categoria', material: 'material', preco_venda: 'preço', foto: 'foto', custo: 'custo',
  comprimento_mm: 'comprimento', espessura_mm: 'espessura', diametro_mm: 'diâmetro',
  pedra_mm: 'pedra', rosca: 'rosca', cor: 'cor',
};

// Tabela tipos_movimentacao. sinal 0: ajuste usa a diferença informada; estorno inverte o original.
