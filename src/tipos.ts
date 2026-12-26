// Formatos dos dados como chegam do banco (ver docs/BANCO_DE_DADOS.md).
export type Papel = 'administrador' | 'gerencia' | 'profissional';
export type Status = 'ativo' | 'descontinuado' | 'arquivado';

export interface Perfil {
  user_id: string;
  nome: string;
  papel: Papel;
  ativo: boolean;
}

// Linha da view v_produtos: uma variante (ID) com os dados do modelo.
export interface Produto {
  id: string;
  codigo: string;
  modelo_id: string;
  nome: string;
  familia: string;
  prefixo: string;
  categoria: string | null;
  material: string | null;
  comprimento_mm: number | null;
  espessura_mm: number | null;
  diametro_mm: number | null;
  rosca: string | null;
  pedra_mm: number | null;
  cor: string | null;
  preco_venda: number | null;
  saldo: number;
  estoque_minimo: number;
  status: Status;
  foto_path: string | null;
  criado_em: string;
  campos_pendentes: string[];
}

// O que aparece num cartão do catálogo.
export interface Modelo {
  id: string;
  nome: string;
  familia: string;
  categoria: string | null;
  material: string | null;
  foto_path: string | null;
  variantes: Produto[];
}

export interface Familia {
  id: number;
  nome: string;
  prefixo: string;
  campos_tecnicos: CampoTecnico[];
  proximo_numero: number;
  ativo: boolean;
}

export type CampoTecnico = 'comprimento_mm' | 'espessura_mm' | 'diametro_mm' | 'rosca' | 'pedra_mm' | 'cor';

export const CAMPOS_TECNICOS: { campo: CampoTecnico; rotulo: string; numerico: boolean }[] = [
  { campo: 'espessura_mm', rotulo: 'Espessura (mm)', numerico: true },
  { campo: 'comprimento_mm', rotulo: 'Comprimento (mm)', numerico: true },
  { campo: 'diametro_mm', rotulo: 'Diâmetro interno (mm)', numerico: true },
  { campo: 'pedra_mm', rotulo: 'Pedra (mm)', numerico: true },
  { campo: 'rosca', rotulo: 'Rosca', numerico: false },
  { campo: 'cor', rotulo: 'Cor', numerico: false },
];

// Nomes legíveis das pendências de cadastro.
export const ROTULO_PENDENCIA: Record<string, string> = {
  categoria: 'categoria', material: 'material', preco_venda: 'preço', foto: 'foto', custo: 'custo',
  comprimento_mm: 'comprimento', espessura_mm: 'espessura', diametro_mm: 'diâmetro',
  pedra_mm: 'pedra', rosca: 'rosca', cor: 'cor',
};

// Tabela tipos_movimentacao. sinal 0: ajuste usa a diferença informada; estorno inverte o original.
export interface TipoMovimentacao {
  codigo: string;
  nome: string;
  sinal: -1 | 0 | 1;
  natureza: 'comercial' | 'administrativa';
  papeis: Papel[];
}

export interface Movimentacao {
  id: number;
  produto_id: string;
  tipo: string;
  quantidade: number;
  delta: number;
  saldo_apos: number;
  preco_unitario: number | null;
  fornecedor_id: number | null;
  estorno_de: number | null;
  responsavel_id: string;
  registrado_em: string;
  observacoes: string | null;
}

export interface Fornecedor {
  id: number;
  nome: string;
  prazo_reposicao_dias: number | null;
  contato: string | null;
  observacoes: string | null;
  ativo: boolean;
}
