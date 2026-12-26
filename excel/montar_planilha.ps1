<#
  Monta do zero a planilha GESTAO_ESTOQUE_PIERCING.xlsx usando o Excel instalado (Windows).
  As consultas do Power Query, as tabelas dinâmicas e as segmentações só são criadas corretamente pelo próprio Excel.

  Uso:
    powershell -ExecutionPolicy Bypass -File excel\montar_planilha.ps1 -ArquivoCodigo C:\caminho\codigo.txt

  -ArquivoCodigo  arquivo de texto com um código de conexão (gerado no app em Famílias e listas > Excel).
                  O código precisa trazer ao menos uma venda: as tabelas dinâmicas do painel são criadas a partir dos dados.
                  Ao final, o código é apagado e as tabelas são esvaziadas, a menos que se use -ManterDados.
#>
param(
  [Parameter(Mandatory)] [string] $ArquivoCodigo,
  [string] $Saida,
  [switch] $ManterDados
)
$ErrorActionPreference = 'Stop'
# No PowerShell 5.1, $PSScriptRoot chega vazio no valor padrão de um parâmetro: resolve aqui.
if (-not $Saida) { $Saida = Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) 'GESTAO_ESTOQUE_PIERCING.xlsx' }
$codigo = (Get-Content -Raw $ArquivoCodigo).Trim()
$M = [Type]::Missing

# ---------- Identidade visual (a mesma do app) ----------
function Cor([string] $hex) { $r = [Convert]::ToInt32($hex.Substring(1, 2), 16); $g = [Convert]::ToInt32($hex.Substring(3, 2), 16); $b = [Convert]::ToInt32($hex.Substring(5, 2), 16); $r + 256 * $g + 65536 * $b }
$GRAFITE = Cor '#1F2427'; $ACO = Cor '#5E686E'; $ACENTO = Cor '#4D4FA3'; $FUNDO = Cor '#EDEFEF'; $LINHA = Cor '#D9DDDF'
$OK = Cor '#2E7656'; $BAIXO = Cor '#9A6410'; $ESGOTADO = Cor '#9E3A3A'; $BAIXO_FUNDO = Cor '#FBF1DF'; $ESGOTADO_FUNDO = Cor '#F7E4E4'
$ENTRADA = Cor '#FFF4CC'; $BRANCO = Cor '#FFFFFF'
$FONTE = 'Arial'

# Formatos com marcadores: T = separador de milhar, D = decimal, GERAL = formato geral,
# [d] [m] [a] [h] [n] = dia, mês, ano, hora e minuto. O Excel lê formatos no idioma de quem o aciona
# (em português, o ano é "aaaa"), então eles são traduzidos depois de abrir o Excel (função Fmt).
$FORMATOS = @{
  money = '[$R$-416] #T##0D00'; int = '0'; num = 'GERAL'; dec = '0D0'; text = 'GERAL'
  date = '[d][d]/[m][m]/[a][a][a][a]'; datetime = '[d][d]/[m][m]/[a][a][a][a] [h][h]:[n][n]'; month = '[$-416][m][m][m]/[a][a][a][a]'
}
$TIPOS_M = @{ money = 'Currency.Type'; int = 'Int64.Type'; num = 'type number'; dec = 'type number'; text = 'type text'; date = 'type date'; datetime = 'type datetime'; month = 'type date' }

# ---------- Colunas de cada conjunto: campo do banco, título, tipo, largura ----------
$C = @{}
$C.catalogo = @(
  @('codigo', 'ID', 'text', 11), @('modelo', 'Modelo', 'text', 30), @('familia', 'Família', 'text', 14),
  @('categoria', 'Categoria', 'text', 12), @('material', 'Material', 'text', 14), @('medida_principal', 'Medida principal', 'text', 16),
  @('comprimento_mm', 'Comprimento (mm)', 'num', 11), @('espessura_mm', 'Espessura (mm)', 'num', 10), @('diametro_mm', 'Diâmetro (mm)', 'num', 10),
  @('rosca', 'Rosca', 'text', 10), @('pedra_mm', 'Pedra (mm)', 'num', 9), @('cor', 'Cor', 'text', 11),
  @('preco_venda', 'Preço de venda', 'money', 13), @('saldo', 'Saldo', 'int', 8), @('estoque_minimo', 'Estoque mínimo', 'int', 10),
  @('situacao', 'Situação', 'text', 14), @('status', 'Status', 'text', 13), @('tem_foto', 'Foto', 'text', 7),
  @('pendencias', 'Pendências do cadastro', 'text', 26), @('cadastrado_em', 'Cadastrado em', 'date', 12), @('observacoes', 'Observações', 'text', 30))
$C.movimentacoes = @(
  @('lancamento', 'Nº', 'int', 7), @('data_hora', 'Data e hora', 'datetime', 16), @('data', 'Data', 'date', 11), @('mes', 'Mês', 'month', 10),
  @('codigo', 'ID', 'text', 11), @('modelo', 'Modelo', 'text', 28), @('produto', 'Produto', 'text', 34), @('familia', 'Família', 'text', 14),
  @('material', 'Material', 'text', 14), @('medida_principal', 'Medida principal', 'text', 16), @('tipo', 'Tipo', 'text', 26),
  @('tipo_codigo', 'Código do tipo', 'text', 10), @('natureza', 'Natureza', 'text', 14), @('quantidade', 'Quantidade', 'int', 10),
  @('delta', 'Efeito no saldo', 'int', 10), @('saldo_apos', 'Saldo após', 'int', 9), @('preco_unitario', 'Preço praticado', 'money', 13),
  @('custo_unitario', 'Custo unitário', 'money', 13), @('fornecedor', 'Fornecedor', 'text', 20), @('responsavel', 'Responsável', 'text', 20),
  @('estornado', 'Estornado', 'text', 9), @('estorno_de', 'Estorno do nº', 'int', 10), @('unidades_vendidas', 'Unidades vendidas', 'int', 10),
  @('faturamento', 'Faturamento', 'money', 13), @('custo_das_vendas', 'Custo das vendas', 'money', 13),
  @('unidades_compradas', 'Unidades compradas', 'int', 10), @('valor_comprado', 'Valor da compra', 'money', 13), @('observacoes', 'Observações', 'text', 30))
$C.estoque = @(
  @('codigo', 'ID', 'text', 11), @('modelo', 'Modelo', 'text', 30), @('familia', 'Família', 'text', 14), @('material', 'Material', 'text', 14),
  @('medida_principal', 'Medida principal', 'text', 16), @('status', 'Status', 'text', 13), @('saldo', 'Saldo', 'int', 8),
  @('estoque_minimo', 'Estoque mínimo', 'int', 10), @('situacao', 'Situação', 'text', 14), @('custo_medio', 'Custo médio', 'money', 12),
  @('preco_venda', 'Preço de venda', 'money', 13), @('valor_investido', 'Valor investido', 'money', 14),
  @('valor_potencial', 'Valor potencial de venda', 'money', 15), @('primeira_entrada', 'Primeira entrada', 'date', 12),
  @('ultima_compra', 'Última compra', 'date', 12), @('ultima_venda', 'Última venda', 'date', 12), @('dias_sem_venda', 'Dias sem venda', 'int', 10))
$C.resumo_mensal = @(
  @('mes', 'Mês', 'month', 10), @('unidades_vendidas', 'Unidades vendidas', 'int', 10), @('faturamento', 'Faturamento', 'money', 13),
  @('custo_das_vendas', 'Custo das vendas', 'money', 13), @('unidades_compradas', 'Unidades compradas', 'int', 10),
  @('valor_comprado', 'Valor comprado', 'money', 13), @('unidades_em_estoque', 'Unidades em estoque', 'int', 10))
$C.familias = @(@('nome', 'Família', 'text', 16), @('prefixo', 'Prefixo', 'text', 8), @('proximo_id', 'Próximo ID', 'text', 10),
  @('campos_tecnicos', 'Campos técnicos', 'text', 30), @('joias', 'Joias', 'int', 7), @('ativo', 'Ativa', 'text', 6))
$C.categorias = @(@('nome', 'Categoria', 'text', 16), @('ativo', 'Ativa', 'text', 6))
$C.materiais = @(@('nome', 'Material', 'text', 16), @('ativo', 'Ativo', 'text', 6))
$C.fornecedores = @(@('nome', 'Fornecedor', 'text', 22), @('prazo_reposicao_dias', 'Prazo de reposição (dias)', 'int', 12),
  @('contato', 'Contato', 'text', 22), @('ativo', 'Ativo', 'text', 6))
$C.tipos = @(@('nome', 'Tipo', 'text', 26), @('natureza', 'Natureza', 'text', 14), @('efeito', 'Efeito no estoque', 'text', 16),
  @('quem_registra', 'Quem registra', 'text', 26))
$C.profissionais = @(@('nome', 'Nome', 'text', 22), @('perfil', 'Perfil', 'text', 14), @('ativo', 'Ativo', 'text', 6))
# Etapa 6: calculados no banco (relatorios.rotatividade e relatorios.sugestao_compras), com os critérios definidos no app.
$C.rotatividade = @(
  @('codigo', 'ID', 'text', 11), @('modelo', 'Modelo', 'text', 28), @('familia', 'Família', 'text', 14), @('material', 'Material', 'text', 14),
  @('medida_principal', 'Medida principal', 'text', 16), @('status', 'Status', 'text', 13), @('classificacao', 'Rotatividade', 'text', 16),
  @('unidades_vendidas', 'Vendidas no período', 'int', 10), @('atendimentos', 'Atendimentos', 'int', 11),
  @('media_mensal', 'Média de vendas por mês', 'dec', 11), @('giro_anual', 'Giro por ano', 'dec', 9),
  @('cobertura_dias', 'Cobertura (dias)', 'int', 10), @('dias_desde_ultima_venda', 'Dias desde a última venda', 'int', 11),
  @('permanencia_dias', 'Permanência média (dias)', 'int', 11), @('dias_com_estoque', 'Dias com estoque no período', 'int', 11),
  @('lancamentos', 'Movimentações no período', 'int', 12), @('saldo', 'Saldo', 'int', 8), @('estoque_minimo', 'Estoque mínimo', 'int', 10),
  @('faturamento', 'Faturamento no período', 'money', 13), @('valor_investido', 'Valor investido', 'money', 13),
  @('valor_potencial', 'Valor potencial de venda', 'money', 14), @('primeira_entrada', 'Primeira entrada', 'date', 12),
  @('aviso', 'Aviso', 'text', 44))
$C.sugestao_compras = @(
  @('codigo', 'ID', 'text', 11), @('modelo', 'Modelo', 'text', 28), @('familia', 'Família', 'text', 14), @('material', 'Material', 'text', 14),
  @('medida_principal', 'Medida principal', 'text', 16), @('acao', 'Ação', 'text', 18), @('quantidade_sugerida', 'Quantidade sugerida', 'int', 11),
  @('custo_estimado', 'Custo estimado', 'money', 13), @('saldo', 'Estoque atual', 'int', 9), @('estoque_minimo', 'Estoque mínimo', 'int', 10),
  @('media_mensal', 'Média de vendas por mês', 'dec', 11), @('prazo_reposicao_dias', 'Prazo de reposição (dias)', 'int', 11),
  @('origem_prazo', 'Origem do prazo', 'text', 16), @('ponto_de_compra', 'Ponto de compra (un.)', 'dec', 11),
  @('estoque_alvo', 'Estoque alvo (un.)', 'dec', 11), @('classificacao', 'Rotatividade', 'text', 16), @('status', 'Status', 'text', 13),
  @('justificativa', 'Justificativa', 'text', 80))

# ---------- Consultas do Power Query ----------
$FONTE_M = @'
// Lê um conjunto de dados do sistema. Sem código de conexão, devolve vazio (planilha modelo).
(conjunto as text) as list =>
let
    Celula = try Excel.CurrentWorkbook(){[Name = "CODIGO_CONEXAO"]}[Content]{0}[Column1] otherwise null,
    Codigo = if Celula = null then "" else Text.Trim(Text.From(Celula)),   // célula vazia chega como null
    Partes = Text.Split(Codigo, "|"),
    Resultado =
        if Codigo = "" then {}
        else if List.Count(Partes) <> 3 then
            error "Código de conexão incompleto. Copie de novo no app (Famílias e listas > Excel) e cole na aba CONFIGURAÇÕES."
        else
            let
                Resposta = Web.Contents(Partes{0}, [
                    RelativePath = "rest/v1/rpc/excel_dados",
                    Headers = [apikey = Partes{1}, #"Content-Type" = "application/json", Accept = "application/json"],
                    Content = Json.FromValue([p_chave = Partes{2}, p_conjunto = conjunto]),
                    ManualStatusHandling = {400, 404, 500}]),   // 401/403 o próprio Excel intercepta
                Status = Value.Metadata(Resposta)[Response.Status],
                Mensagem = try Json.Document(Resposta)[message] otherwise null
            in
                if Status = 200 then Json.Document(Resposta)
                else if Mensagem <> null and Text.Contains(Mensagem, "inválido ou revogado") then
                    error "Código de conexão inválido ou revogado. Gere um novo no app (Famílias e listas > Excel) e cole na aba CONFIGURAÇÕES."
                else
                    error ("O sistema recusou a leitura (erro " & Text.From(Status) & (if Mensagem = null then "" else ": " & Mensagem) & ").")
in
    Resultado
'@

function Lista($itens) { ($itens -join ', ') }
function Campos($cols) { Lista ($cols | ForEach-Object { '"' + $_[0] + '"' }) }
function Tipos($cols) { Lista ($cols | ForEach-Object { '{"' + $_[0] + '", ' + $TIPOS_M[$_[2]] + '}' }) }
function Nomes($cols) { Lista ($cols | ForEach-Object { '{"' + $_[0] + '", "' + $_[1] + '"}' }) }

function ConsultaBase($conjunto, $cols, $ordem) {
@"
let
    Tabela = Table.FromRecords(Fonte("$conjunto"), {$(Campos $cols)}, MissingField.UseNull),
    Tipada = Table.TransformColumnTypes(Tabela, {$(Tipos $cols)}, "en-US"),
    Ordenada = Table.Sort(Tipada, {$ordem})
in
    Ordenada
"@
}
function ConsultaFinal($fonte, $cols, $filtro) {
  $passoFiltro = if ($filtro) { "Table.SelectRows($fonte, each $filtro)" } else { $fonte }
@"
let
    Filtrada = $passoFiltro,
    Colunas = Table.SelectColumns(Filtrada, {$(Campos $cols)}),
    Nomeada = Table.RenameColumns(Colunas, {$(Nomes $cols)})
in
    Nomeada
"@
}
function Pegar($conjunto, [string[]] $campos) { $todos = $C[$conjunto]; $campos | ForEach-Object { $c = $_; $todos | Where-Object { $_[0] -eq $c } } }

$colsEntradas = Pegar 'movimentacoes' @('lancamento', 'data_hora', 'codigo', 'modelo', 'familia', 'material', 'medida_principal', 'tipo', 'natureza',
  'quantidade', 'custo_unitario', 'valor_comprado', 'fornecedor', 'responsavel', 'saldo_apos', 'estornado', 'estorno_de', 'observacoes')
$colsSaidas = Pegar 'movimentacoes' @('lancamento', 'data_hora', 'codigo', 'modelo', 'familia', 'material', 'medida_principal', 'tipo', 'natureza',
  'quantidade', 'preco_unitario', 'unidades_vendidas', 'faturamento', 'custo_das_vendas', 'responsavel', 'fornecedor', 'saldo_apos',
  'estornado', 'estorno_de', 'observacoes')
$colsVendas = @(@('data', 'Data', 'date', 11), @('mes', 'Mês', 'month', 10), @('codigo', 'ID', 'text', 11), @('produto', 'Produto', 'text', 34),
  @('familia', 'Família', 'text', 14), @('material', 'Material', 'text', 14), @('medida_principal', 'Medida', 'text', 16),
  @('responsavel', 'Profissional', 'text', 20), @('unidades_vendidas', 'Vendidas', 'int', 9), @('faturamento', 'Faturamento', 'money', 13),
  @('custo_das_vendas', 'Custo das vendas', 'money', 13), @('margem', 'Margem bruta', 'money', 13))

$VENDAS_M = @"
// Só vendas válidas (sem estorno): base das tabelas dinâmicas e dos filtros do painel.
let
    Vendas = Table.SelectRows(Movimentacoes, each [unidades_vendidas] > 0),
    ComMargem = Table.AddColumn(Vendas, "margem", each [faturamento] - [custo_das_vendas], Currency.Type),
    SemVazios = Table.ReplaceValue(ComMargem, null, "Não informado", Replacer.ReplaceValue, {"material", "responsavel"}),
    SemMedida = Table.ReplaceValue(SemVazios, null, "Sem medida", Replacer.ReplaceValue, {"medida_principal"}),
    Colunas = Table.SelectColumns(SemMedida, {$(Campos $colsVendas)}),
    Nomeada = Table.RenameColumns(Colunas, {$(Nomes $colsVendas)})
in
    Nomeada
"@
$colsResumo = $C.resumo_mensal + , @('margem', 'Margem bruta', 'money', 13)
$RESUMO_M = @"
let
    Base = Table.AddColumn(ResumoMensalBase, "margem", each [faturamento] - [custo_das_vendas], Currency.Type),
    Colunas = Table.SelectColumns(Base, {$(Campos $colsResumo)}),
    Nomeada = Table.RenameColumns(Colunas, {$(Nomes $colsResumo)})
in
    Nomeada
"@
$ATUALIZACAO_M = @'
// Marca o horário só quando há código e o catálogo carregou de fato.
let
    Celula = try Excel.CurrentWorkbook(){[Name = "CODIGO_CONEXAO"]}[Content]{0}[Column1] otherwise null,
    Codigo = if Celula = null then "" else Text.Trim(Text.From(Celula)),   // célula vazia chega como null
    Tipo = type table [#"Última atualização" = datetime, #"Joias lidas" = Int64.Type],
    Marca = if Codigo = "" then #table(Tipo, {}) else #table(Tipo, {{DateTime.LocalNow(), Table.RowCount(Catalogo)}})
in
    Marca
'@
$MENOS_VENDIDAS_M = @'
// As 10 joias ativas com menor média de vendas por mês, entre as que venderam no período.
// As que não venderam nada aparecem no gráfico "Joias por rotatividade" (Sem movimentação).
let
    Venderam = Table.SelectRows(RotatividadeBase, each [unidades_vendidas] > 0 and [status] = "Ativo"),
    Ordenada = Table.Sort(Venderam, {{"media_mensal", Order.Ascending}, {"unidades_vendidas", Order.Ascending}}),
    Dez = Table.FirstN(Ordenada, 10),
    ComNome = Table.AddColumn(Dez, "Joia", each [codigo] & " " & [modelo], type text),
    Colunas = Table.SelectColumns(ComNome, {"Joia", "media_mensal"}),
    Nomeada = Table.RenameColumns(Colunas, {{"media_mensal", "Média de vendas por mês"}})
in
    Nomeada
'@
$CLASSIFICACAO_M = @'
// Quantas joias (sem as descontinuadas) há em cada classe, sempre nas quatro classes e nesta ordem.
let
    Base = Table.SelectRows(RotatividadeBase, each [status] <> "Descontinuado"),
    Classes = {"Alta", "Média", "Baixa", "Sem movimentação"},
    Contagem = List.Transform(Classes, (c) => {c, Table.RowCount(Table.SelectRows(Base, each [classificacao] = c))})
in
    #table(type table [Rotatividade = text, Joias = Int64.Type], Contagem)
'@

# ---------- Excel ----------
$xl = New-Object -ComObject Excel.Application
$xl.Visible = $false; $xl.DisplayAlerts = $false; $xl.ScreenUpdating = $false
try {
  $wb = $xl.Workbooks.Add()
  $wb.Theme.ThemeColorScheme.Colors(5).RGB = $ACENTO   # cor de destaque do tema = a do app (segmentações e linha do tempo)
  $GERAL = $wb.Worksheets.Item(1).Range('XFD2').NumberFormat   # nome local do formato geral
  function Fmt([string] $f) {
    if ($f -eq 'GERAL') { return $GERAL }
    $f = $f.Replace('[d]', $xl.International(21)).Replace('[m]', $xl.International(20)).Replace('[a]', $xl.International(19))
    $f = $f.Replace('[h]', $xl.International(22)).Replace('[n]', $xl.International(23))
    $f.Replace('T', $xl.International(4)).Replace('D', $xl.International(3))
  }
  foreach ($k in @($FORMATOS.Keys)) { $FORMATOS[$k] = Fmt $FORMATOS[$k] }
  $normal = $wb.Styles.Item('Normal'); $normal.Font.Name = $FONTE; $normal.Font.Size = 10

  # Abas na ordem pedida, mais CONFIGURAÇÕES e a base oculta do painel.
  $nomesAbas = @('CATÁLOGO', 'ENTRADAS', 'SAÍDAS', 'ESTOQUE ATUAL', 'DASHBOARD', 'ROTATIVIDADE', 'SUGESTÃO DE COMPRAS',
    'CADASTROS AUXILIARES', 'CONFIGURAÇÕES', 'BASE DO PAINEL')
  while ($wb.Worksheets.Count -lt $nomesAbas.Count) { [void]$wb.Worksheets.Add($M, $wb.Worksheets.Item($wb.Worksheets.Count)) }
  $aba = @{}
  for ($i = 0; $i -lt $nomesAbas.Count; $i++) { $ws = $wb.Worksheets.Item($i + 1); $ws.Name = $nomesAbas[$i]; $aba[$nomesAbas[$i]] = $ws }

  # Estilo de tabela próprio: cabeçalho grafite, linhas alternadas suaves.
  $estilo = $wb.TableStyles.Add('Acervo')
  $cab = $estilo.TableStyleElements.Item(1); $cab.Interior.Color = $GRAFITE; $cab.Font.Color = $BRANCO; $cab.Font.Bold = $true
  $faixa = $estilo.TableStyleElements.Item(5); $faixa.Interior.Color = (Cor '#F5F6F7')
  $todo = $estilo.TableStyleElements.Item(0); $todo.Borders.Item(12).Color = $LINHA; $todo.Borders.Item(12).Weight = 1

  # Regras de formatação e de validação são lidas no idioma do Excel: traduz pela própria planilha.
  function Local([string] $formula) { $t = $wb.Worksheets.Item(1).Range('XFD1'); $t.Formula = $formula; $l = $t.FormulaLocal; [void]$t.ClearContents(); $l }

  # ---------- CONFIGURAÇÕES ----------
  $cfg = $aba['CONFIGURAÇÕES']
  $cfg.Columns.Item(1).ColumnWidth = 44; $cfg.Columns.Item(2).ColumnWidth = 90
  $cfg.Range('A1').Value2 = 'Configurações'; $cfg.Range('A1').Font.Size = 16; $cfg.Range('A1').Font.Bold = $true
  $cfg.Range('A3').Value2 = 'Código de conexão'
  $cfg.Range('A4').Value2 = 'Gere no app em Famílias e listas > Excel > Gerar código, cole na célula ao lado e clique em Dados > Atualizar tudo.'
  $cfg.Range('A6').Value2 = 'Dias sem venda para considerar uma joia parada'
  $cfg.Range('A7').Value2 = 'Usado no indicador "Paradas" do DASHBOARD e na coluna Dias sem venda de ESTOQUE ATUAL.'
  foreach ($cel in @('A4', 'A7')) { $cfg.Range($cel).Font.Color = $ACO; $cfg.Range($cel).WrapText = $true }
  foreach ($cel in @('A3', 'A6')) { $cfg.Range($cel).Font.Bold = $true; $cfg.Range($cel).VerticalAlignment = -4160 }
  $entradaCodigo = $cfg.Range('B3'); $entradaDias = $cfg.Range('B6')
  foreach ($e in @($entradaCodigo, $entradaDias)) { $e.Interior.Color = $ENTRADA; $e.Borders.Color = $LINHA }
  $entradaCodigo.WrapText = $true; $entradaCodigo.Font.Size = 8; $entradaDias.HorizontalAlignment = -4131
  $entradaCodigo.Value2 = $codigo; $entradaDias.Value2 = 90
  [void]$wb.Names.Add('CODIGO_CONEXAO', $entradaCodigo); [void]$wb.Names.Add('DIAS_SEM_VENDA', $entradaDias)
  [void]$cfg.Activate(); [void]$entradaCodigo.Select()   # fórmulas relativas são lidas a partir da célula ativa
  $v = $entradaCodigo.Validation; $v.Delete()
  $v.Add(7, 1, 1, (Local '=OR(B3="",AND(LEN(B3)-LEN(SUBSTITUTE(B3,"|",""))=2,ISNUMBER(SEARCH("|xl_",B3))))'))
  $v.ErrorTitle = 'Código de conexão'; $v.ErrorMessage = 'Cole o código completo, copiado no app em Famílias e listas > Excel.'
  $v = $entradaDias.Validation; $v.Delete(); $v.Add(1, 1, 1, '1', '730')
  $v.ErrorTitle = 'Dias sem venda'; $v.ErrorMessage = 'Informe um número inteiro de 1 a 730.'
  $cfg.Range('A9').Value2 = 'Situação'; $cfg.Range('A9').Font.Bold = $true
  $cfg.Range('B9').Formula = '=IF(CODIGO_CONEXAO="","Sem código de conexão: as tabelas ficam vazias.","Código preenchido. Atualize em Dados > Atualizar tudo.")'

  # ---------- Consultas ----------
  $wb.Queries.FastCombine = $true   # a mesma consulta lê a célula do código e a API: sem isso o Excel bloqueia a combinação
  [void]$wb.Queries.Add('Fonte', $FONTE_M, 'Lê um conjunto de dados do sistema pela API, com o código da aba CONFIGURAÇÕES.')
  [void]$wb.Queries.Add('CatalogoBase', (ConsultaBase 'catalogo' $C.catalogo '{"codigo", Order.Ascending}'))
  [void]$wb.Queries.Add('Movimentacoes', (ConsultaBase 'movimentacoes' $C.movimentacoes '{"lancamento", Order.Descending}'))
  [void]$wb.Queries.Add('EstoqueBase', (ConsultaBase 'estoque' $C.estoque '{"codigo", Order.Ascending}'))
  [void]$wb.Queries.Add('ResumoMensalBase', (ConsultaBase 'resumo_mensal' $C.resumo_mensal '{"mes", Order.Ascending}'))
  [void]$wb.Queries.Add('Catalogo', (ConsultaFinal 'CatalogoBase' $C.catalogo $null))
  [void]$wb.Queries.Add('Entradas', (ConsultaFinal 'Movimentacoes' $colsEntradas '[delta] > 0'))
  [void]$wb.Queries.Add('Saidas', (ConsultaFinal 'Movimentacoes' $colsSaidas '[delta] < 0'))
  [void]$wb.Queries.Add('Estoque', (ConsultaFinal 'EstoqueBase' $C.estoque $null))
  [void]$wb.Queries.Add('Vendas', $VENDAS_M)
  [void]$wb.Queries.Add('ResumoMensal', $RESUMO_M)
  foreach ($k in @('familias', 'categorias', 'materiais', 'fornecedores', 'tipos', 'profissionais')) {
    [void]$wb.Queries.Add("Cad_$k", (ConsultaFinal "Cad_${k}_base" $C[$k] $null))
    [void]$wb.Queries.Add("Cad_${k}_base", (ConsultaBase $k $C[$k] '{"nome", Order.Ascending}'))
  }
  [void]$wb.Queries.Add('RotatividadeBase', (ConsultaBase 'rotatividade' $C.rotatividade '{"unidades_vendidas", Order.Descending}, {"codigo", Order.Ascending}'))
  [void]$wb.Queries.Add('Rotatividade', (ConsultaFinal 'RotatividadeBase' $C.rotatividade $null))
  # Ordem alfabética da ação já é a de prioridade: Comprar, Monitorar, Reduzir compras, Suspender reposição.
  [void]$wb.Queries.Add('SugestaoBase', (ConsultaBase 'sugestao_compras' $C.sugestao_compras '{"acao", Order.Ascending}, {"quantidade_sugerida", Order.Descending}, {"codigo", Order.Ascending}'))
  [void]$wb.Queries.Add('Sugestao', (ConsultaFinal 'SugestaoBase' $C.sugestao_compras $null))
  [void]$wb.Queries.Add('MenosVendidas', $MENOS_VENDIDAS_M)
  [void]$wb.Queries.Add('Classificacao', $CLASSIFICACAO_M)
  [void]$wb.Queries.Add('Atualizacao', $ATUALIZACAO_M)

  # Carrega uma consulta numa tabela da planilha, com formatos e larguras por coluna.
  function Carregar($ws, [string] $celula, [string] $consulta, [string] $tabela, $cols) {
    $con = "OLEDB;Provider=Microsoft.Mashup.OleDb.1;Data Source=`$Workbook`$;Location=$consulta;Extended Properties=`"`""
    $lo = $ws.ListObjects.Add(0, $con, $M, 1, $ws.Range($celula))
    $qt = $lo.QueryTable
    $qt.CommandType = 2; $qt.CommandText = "SELECT * FROM [$consulta]"
    $qt.BackgroundQuery = $false; $qt.RefreshStyle = 0; $qt.PreserveFormatting = $true; $qt.AdjustColumnWidth = $false
    $qt.RowNumbers = $false; $qt.FillAdjacentFormulas = $false; $qt.SaveData = $true
    $qt.WorkbookConnection.Name = "Sistema - $consulta"
    $lo.Name = $tabela; $lo.TableStyle = 'Acervo'
    [void]$qt.Refresh($false)
    if ($cols) {
      $coluna0 = $lo.Range.Column
      for ($i = 0; $i -lt $cols.Count; $i++) {
        $col = $ws.Columns.Item($coluna0 + $i)
        $col.ColumnWidth = $cols[$i][3]; $col.NumberFormat = $FORMATOS[$cols[$i][2]]
      }
      $lo.HeaderRowRange.WrapText = $true; $lo.HeaderRowRange.VerticalAlignment = -4108
      $lo.HeaderRowRange.EntireRow.RowHeight = 30
    }
    $lo
  }
  function Titulo($ws, [string] $titulo, [string] $nota) {
    $ws.Range('A1').Value2 = $titulo; $ws.Range('A1').Font.Size = 14; $ws.Range('A1').Font.Bold = $true; $ws.Range('A1').Font.Color = $GRAFITE
    $ws.Range('A2').Value2 = $nota; $ws.Range('A2').Font.Color = $ACO
  }
  function Congelar($ws, [int] $linhas) {
    [void]$ws.Activate(); $j = $wb.Windows.Item(1); $j.FreezePanes = $false; $j.SplitColumn = 0; $j.SplitRow = $linhas; $j.FreezePanes = $true
  }
  $SOMENTE_LEITURA = 'Somente leitura: os dados vêm do sistema e são substituídos a cada atualização (Dados > Atualizar tudo).'

  $loCat = Carregar $aba['CATÁLOGO'] 'A4' 'Catalogo' 'tbCatalogo' $C.catalogo
  Titulo $aba['CATÁLOGO'] 'Catálogo: uma linha por joia (variante), sem as arquivadas' $SOMENTE_LEITURA
  $loEnt = Carregar $aba['ENTRADAS'] 'A4' 'Entradas' 'tbEntradas' $colsEntradas
  Titulo $aba['ENTRADAS'] 'Entradas: compras, ajustes para mais e estornos de saídas' $SOMENTE_LEITURA
  $loSai = Carregar $aba['SAÍDAS'] 'A4' 'Saidas' 'tbSaidas' $colsSaidas
  Titulo $aba['SAÍDAS'] 'Saídas: atendimentos, devoluções ao fornecedor, ajustes para menos, perdas, descartes e estornos de entradas' $SOMENTE_LEITURA
  $loEst = Carregar $aba['ESTOQUE ATUAL'] 'A4' 'Estoque' 'tbEstoque' $C.estoque
  Titulo $aba['ESTOQUE ATUAL'] 'Estoque atual: saldo, valores e tempo sem venda de cada joia' ($SOMENTE_LEITURA + ' Valores usam o custo médio ponderado; joias sem custo não entram no valor investido.')

  $rot = $aba['ROTATIVIDADE']
  $loRot = Carregar $rot 'A4' 'Rotatividade' 'tbRotatividade' $C.rotatividade
  Titulo $rot 'Rotatividade: vendas, giro, cobertura e permanência de cada joia no período analisado' ($SOMENTE_LEITURA + ' Período e critérios são definidos no app (Rotatividade > Editar critérios). A média de vendas conta só os dias em que a joia tinha estoque.')
  $sug = $aba['SUGESTÃO DE COMPRAS']
  $loSug = Carregar $sug 'A5' 'Sugestao' 'tbSugestao' $C.sugestao_compras
  Titulo $sug 'Sugestão de compras' ($SOMENTE_LEITURA + ' Ponto de compra = vendas esperadas no prazo de entrega + estoque mínimo. A quantidade cobre o prazo + os dias de cobertura definidos no app. A sazonalidade ainda não entra na conta: são precisos 12 meses de histórico.')
  $sug.Range('A3').Formula = '="Comprar agora: "&COUNTIFS(tbSugestao[Ação],"Comprar")&" joias, "&SUMIFS(tbSugestao[Quantidade sugerida],tbSugestao[Ação],"Comprar")&" unidades, custo estimado de R$ "&FIXED(SUMIFS(tbSugestao[Custo estimado],tbSugestao[Ação],"Comprar"),2)&" (pelo último custo de compra de cada joia)."'
  $sug.Range('A3').Font.Bold = $true; $sug.Range('A3').Font.Color = $ACENTO
  $sug.Columns.Item($loSug.ListColumns.Item('Justificativa').Range.Column).WrapText = $true
  $sug.Range("A6:A20000").EntireRow.VerticalAlignment = -4160   # números no alto das linhas que a justificativa alonga
  foreach ($lo in @($loRot, $loSug)) { $lo.HeaderRowRange.EntireRow.RowHeight = 42 }   # títulos de até 3 linhas

  $cad = $aba['CADASTROS AUXILIARES']
  Titulo $cad 'Cadastros auxiliares' ($SOMENTE_LEITURA + ' Para alterar, use o app (Famílias e listas).')
  $col = 1
  foreach ($k in @('familias', 'categorias', 'materiais', 'fornecedores', 'tipos', 'profissionais')) {
    $titulos = @{ familias = 'Famílias'; categorias = 'Categorias'; materiais = 'Materiais'; fornecedores = 'Fornecedores'; tipos = 'Tipos de movimentação'; profissionais = 'Profissionais' }
    $cad.Cells.Item(3, $col).Value2 = $titulos[$k]; $cad.Cells.Item(3, $col).Font.Bold = $true
    $endereco = $cad.Cells.Item(4, $col).Address($false, $false)
    [void](Carregar $cad $endereco "Cad_$k" ('tb' + (Get-Culture).TextInfo.ToTitleCase($k)) $C[$k])
    $col += $C[$k].Count + 1
    $cad.Columns.Item($col - 1).ColumnWidth = 3
  }

  $base = $aba['BASE DO PAINEL']
  $loVen = Carregar $base 'A1' 'Vendas' 'tbVendas' $colsVendas
  $loRes = Carregar $base 'O1' 'ResumoMensal' 'tbResumoMensal' $colsResumo
  $loMenos = Carregar $base 'BA1' 'MenosVendidas' 'tbMenosVendidas' $null
  $loClasse = Carregar $base 'BE1' 'Classificacao' 'tbClassificacao' $null
  [void](Carregar $cfg 'A11' 'Atualizacao' 'tbAtualizacao' $null)
  $cfg.Range('A12').NumberFormat = $FORMATOS.datetime; $cfg.Range('A12').HorizontalAlignment = -4131; $cfg.Columns.Item(1).ColumnWidth = 44

  # ---------- Formatação condicional ----------
  function Regra($intervalo, [string] $formula, $corTexto, $corFundo, [bool] $riscado = $false) {
    [void]$intervalo.Worksheet.Activate(); [void]$intervalo.Cells.Item(1, 1).Select()   # relativas à célula ativa
    $r = $intervalo.FormatConditions.Add(2, $M, (Local $formula))
    if ($corTexto) { $r.Font.Color = $corTexto }
    if ($corFundo) { $r.Interior.Color = $corFundo }
    if ($riscado) { $r.Font.Strikethrough = $true }
  }
  function Letra($lo, [string] $titulo) { $c = $lo.ListColumns.Item($titulo).Range.Column; ($lo.Parent.Cells.Item(1, $c).Address($false, $false)) -replace '\d', '' }
  $FIM = 20000   # shortcut: regras valem até a linha 20000; ampliar se o histórico passar disso
  foreach ($lo in @($loCat, $loEst)) {
    $ws = $lo.Parent; $s = Letra $lo 'Situação'
    Regra $ws.Range("${s}5:${s}$FIM") "=`$${s}5=""Esgotado""" $ESGOTADO $ESGOTADO_FUNDO
    Regra $ws.Range("${s}5:${s}$FIM") "=`$${s}5=""Estoque baixo""" $BAIXO $BAIXO_FUNDO
  }
  $p = Letra $loCat 'Pendências do cadastro'
  Regra $aba['CATÁLOGO'].Range("${p}5:${p}$FIM") "=`$${p}5<>""""" $BAIXO $null
  $d = Letra $loEst 'Dias sem venda'; $sl = Letra $loEst 'Saldo'
  Regra $aba['ESTOQUE ATUAL'].Range("${d}5:${d}$FIM") "=AND(ISNUMBER(`$${d}5),`$${sl}5>0,`$${d}5>=DIAS_SEM_VENDA)" $BAIXO $BAIXO_FUNDO
  foreach ($lo in @($loEnt, $loSai)) {
    $ws = $lo.Parent; $e = Letra $lo 'Estornado'; $ult = Letra $lo 'Observações'
    Regra $ws.Range("A5:${ult}$FIM") "=`$${e}5=""Sim""" $ACO $null $true
  }

  $cl = Letra $loRot 'Rotatividade'; $av = Letra $loRot 'Aviso'
  Regra $rot.Range("${cl}5:${cl}$FIM") "=`$${cl}5=""Alta""" $OK $null
  Regra $rot.Range("${cl}5:${cl}$FIM") "=`$${cl}5=""Baixa""" $BAIXO $null
  Regra $rot.Range("${cl}5:${cl}$FIM") "=`$${cl}5=""Sem movimentação""" $ESGOTADO $null
  Regra $rot.Range("${av}5:${av}$FIM") "=`$${av}5<>""""" $BAIXO $null
  $ac = Letra $loSug 'Ação'
  Regra $sug.Range("${ac}6:${ac}$FIM") "=`$${ac}6=""Comprar""" $ACENTO $FUNDO
  Regra $sug.Range("${ac}6:${ac}$FIM") "=`$${ac}6=""Reduzir compras""" $BAIXO $BAIXO_FUNDO
  Regra $sug.Range("${ac}6:${ac}$FIM") "=`$${ac}6=""Suspender reposição""" $ESGOTADO $ESGOTADO_FUNDO

  # ---------- Tabelas dinâmicas (base oculta do painel) ----------
  $cache = $wb.PivotCaches().Create(1, 'tbVendas', 5)
  $cache.MissingItemsLimit = 0   # ao atualizar, some com itens que não existem mais (ex.: dados de teste)
  function Dinamica([string] $celula, [string] $nome, [string] $linha, [string[]] $valores) {
    $pt = $cache.CreatePivotTable($base.Range($celula), $nome, $true, 5)
    [void]$pt.RowAxisLayout(1)   # tabular
    if ($linha) { $f = $pt.PivotFields($linha); $f.Orientation = 1; $f.Position = 1 }
    $legendas = @{ 'Vendidas' = 'Unidades vendidas'; 'Faturamento' = 'Faturamento (R$)'; 'Custo das vendas' = 'Custo (R$)'; 'Margem bruta' = 'Margem (R$)' }
    foreach ($v in $valores) {
      $df = $pt.AddDataField($pt.PivotFields($v), $legendas[$v], -4157)
      $df.NumberFormat = if ($v -eq 'Vendidas') { '0' } else { $FORMATOS.money }
    }
    $pt.ColumnGrand = $true; $pt.RowGrand = $false
    $pt
  }
  # Uma tabela dinâmica por gráfico: apagar uma série de gráfico dinâmico apagaria o campo da tabela.
  $ptMes = Dinamica 'Z1' 'ptVendasMes' 'Mês' @('Vendidas')
  $ptFat = Dinamica 'AC1' 'ptFaturamentoMes' 'Mês' @('Faturamento')
  $ptTop = Dinamica 'AF1' 'ptMaisVendidas' 'Produto' @('Vendidas')
  [void]$ptTop.PivotFields('Produto').PivotFilters.Add2(1, $ptTop.DataFields(1), 10)   # 1 = os 10 maiores
  $ptFam = Dinamica 'AI1' 'ptFamilia' 'Família' @('Vendidas')
  $ptMat = Dinamica 'AL1' 'ptMaterial' 'Material' @('Vendidas')
  $ptMed = Dinamica 'AO1' 'ptMedida' 'Medida' @('Vendidas')
  $ptTot = Dinamica 'AR1' 'ptTotais' $null @('Vendidas', 'Faturamento', 'Custo das vendas', 'Margem bruta')
  foreach ($par in @(@($ptTop, 'Produto'), @($ptFam, 'Família'), @($ptMat, 'Material'), @($ptMed, 'Medida'))) {
    $par[0].PivotFields($par[1]).AutoSort(2, 'Unidades vendidas')
  }
  foreach ($pt in @($ptMes, $ptFat)) { $pt.PivotFields('Mês').DataRange.NumberFormat = $FORMATOS.month }
  $dinamicas = @($ptMes, $ptFat, $ptTop, $ptFam, $ptMat, $ptMed, $ptTot)

  # ---------- DASHBOARD ----------
  $dash = $aba['DASHBOARD']
  $dash.Columns.Item(1).ColumnWidth = 2
  for ($i = 2; $i -le 15; $i++) { $dash.Columns.Item($i).ColumnWidth = 11.5 }
  $dash.Range('B1').Value2 = 'Painel de estoque'; $dash.Range('B1').Font.Size = 20; $dash.Range('B1').Font.Bold = $true; $dash.Range('B1').Font.Color = $GRAFITE
  $dash.Range('B2').Value2 = 'Atualizado em'; $dash.Range('B2').Font.Color = $ACO
  $dash.Range('C2').Formula = '=IF(COUNT(tbAtualizacao[Última atualização])=0,"ainda não: cole o código na aba CONFIGURAÇÕES e use Dados > Atualizar tudo",INDEX(tbAtualizacao[Última atualização],1))'
  [void]$dash.Range('C2:H2').Merge()
  $dash.Range('C2').NumberFormat = $FORMATOS.datetime; $dash.Range('C2').HorizontalAlignment = -4131; $dash.Range('C2').Font.Color = $ACO

  function Secao([string] $celula, [string] $texto) { $r = $dash.Range($celula); $r.Value2 = $texto; $r.Font.Bold = $true; $r.Font.Size = 11; $r.Font.Color = $GRAFITE }
  function Cartao([int] $coluna, [int] $linha, [string] $rotulo, [string] $formula, [string] $formato, $cor) {
    $r = $dash.Range($dash.Cells.Item($linha, $coluna), $dash.Cells.Item($linha, $coluna + 1)); [void]$r.Merge(); $r.Cells.Item(1, 1).Value2 = $rotulo
    $r.Font.Color = $ACO; $r.Font.Size = 9; $r.Interior.Color = $FUNDO; $r.IndentLevel = 1
    $v = $dash.Range($dash.Cells.Item($linha + 1, $coluna), $dash.Cells.Item($linha + 1, $coluna + 1)); [void]$v.Merge(); $v.Cells.Item(1, 1).Formula = $formula
    $v.NumberFormat = (Fmt $formato); $v.Font.Size = 16; $v.Font.Bold = $true; $v.Font.Color = $(if ($cor) { $cor } else { $GRAFITE })
    $v.Interior.Color = $FUNDO; $v.HorizontalAlignment = -4131; $v.IndentLevel = 1
  }
  Secao 'B4' 'Estoque hoje'
  $dash.Rows.Item(5).RowHeight = 18; $dash.Rows.Item(6).RowHeight = 28
  Cartao 2 5 'Joias ativas' '=COUNTIFS(tbEstoque[Status],"Ativo")' '0'
  Cartao 4 5 'Unidades em estoque' '=SUM(tbEstoque[Saldo])' '#T##0'
  Cartao 6 5 'Valor investido' '=SUM(tbEstoque[Valor investido])' '[$R$-416] #T##0'
  Cartao 8 5 'Valor potencial de venda' '=SUM(tbEstoque[Valor potencial de venda])' '[$R$-416] #T##0'
  Cartao 10 5 'Estoque baixo' '=COUNTIFS(tbEstoque[Situação],"Estoque baixo",tbEstoque[Status],"Ativo")' '0' $BAIXO
  Cartao 12 5 'Esgotadas' '=COUNTIFS(tbEstoque[Situação],"Esgotado",tbEstoque[Status],"Ativo")' '0' $ESGOTADO
  Cartao 14 5 'Paradas (sem venda)' '=COUNTIFS(tbEstoque[Dias sem venda],">="&DIAS_SEM_VENDA,tbEstoque[Saldo],">0")' '0'
  $dash.Range('N7').Formula = '="há "&DIAS_SEM_VENDA&" dias ou mais"'; $dash.Range('N7').Font.Size = 8; $dash.Range('N7').Font.Color = $ACO

  Secao 'B9' 'Vendas no período (use os filtros abaixo)'
  $dash.Rows.Item(10).RowHeight = 18; $dash.Rows.Item(11).RowHeight = 28
  $gpd = { param($campo) "=IFERROR(GETPIVOTDATA(""$campo"",'BASE DO PAINEL'!`$AR`$1),0)" }
  Cartao 2 10 'Unidades vendidas' (& $gpd 'Unidades vendidas') '#T##0'
  Cartao 4 10 'Faturamento' (& $gpd 'Faturamento (R$)') '[$R$-416] #T##0D00'
  Cartao 6 10 'Custo das vendas' (& $gpd 'Custo (R$)') '[$R$-416] #T##0D00'
  Cartao 8 10 'Margem bruta' (& $gpd 'Margem (R$)') '[$R$-416] #T##0D00' $OK
  Cartao 10 10 'Margem sobre o faturamento' '=IF(D11=0,0,H11/D11)' '0D0%' $OK
  Cartao 12 10 'Preço médio por unidade' '=IF(B11=0,0,D11/B11)' '[$R$-416] #T##0D00'

  # Segmentações e linha do tempo: filtram todas as tabelas dinâmicas e os indicadores de vendas.
  $topo = $dash.Range('B13').Top; $esq = $dash.Range('B13').Left; $largura = $dash.Range('B13:O13').Width
  $tl = $wb.SlicerCaches.Add2($ptMes, 'Data', 'Linha_do_tempo_Data', 2)
  foreach ($pt in $dinamicas[1..6]) { $tl.PivotTables.AddPivotTable($pt) }
  $s = $tl.Slicers.Add($dash, $M, 'tlData', 'Período', $topo, $esq, $largura, 90)
  $topo2 = $topo + 100; $larg = $largura / 4 - 6
  $n = 0
  foreach ($campo in @('Família', 'Material', 'Profissional', 'Produto')) {
    $sc = $wb.SlicerCaches.Add2($ptMes, $campo)
    foreach ($pt in $dinamicas[1..6]) { $sc.PivotTables.AddPivotTable($pt) }
    try { $sc.SortItems = 2 } catch {}; try { $sc.CrossFilterType = 2 } catch {}   # ordem alfabética; itens com dados primeiro
    [void]$sc.Slicers.Add($dash, $M, ('sl' + $n), $campo, $topo2, $esq + $n * ($larg + 8), $larg, 140)
    $n++
  }

  # Gráficos: dois por linha, abaixo dos filtros.
  function Grafico($origem, [int] $tipo, [string] $titulo, [int] $linha, [int] $lado, [bool] $dinamico = $true, [bool] $rotulos = $false) {
    $celula = if ($lado -eq 0) { "B$linha" } else { "I$linha" }
    $r = $dash.Range($celula); $w = $dash.Range('B1:H1').Width - 8; $h = 230
    $ch = $dash.Shapes.AddChart2(-1, $tipo, $r.Left, $r.Top, $w, $h).Chart
    [void]$ch.SetSourceData($origem)
    if ($dinamico) { $ch.ShowAllFieldButtons = $false }
    $ch.HasTitle = $true; $ch.ChartTitle.Text = $titulo
    $ch.ChartTitle.Format.TextFrame2.TextRange.Font.Size = 11; $ch.ChartTitle.Format.TextFrame2.TextRange.Font.Bold = 1
    $ch.ChartTitle.Format.TextFrame2.TextRange.Font.Fill.ForeColor.RGB = $GRAFITE
    $ch.ChartArea.Format.TextFrame2.TextRange.Font.Name = $FONTE
    $ch.ChartArea.Format.Line.Visible = 0
    $ch.HasLegend = ($ch.SeriesCollection().Count -gt 1)
    for ($i = 1; $i -le $ch.SeriesCollection().Count; $i++) {
      $se = $ch.SeriesCollection($i); $cor = if ($i -eq 1) { $ACENTO } else { $ACO }
      if ($tipo -eq 65) {
        $se.Format.Line.ForeColor.RGB = $cor; $se.Format.Line.Weight = 2.25
        $se.MarkerStyle = 8; $se.MarkerSize = 6; $se.MarkerBackgroundColor = $cor; $se.MarkerForegroundColor = $cor
      } else { $se.Format.Fill.ForeColor.RGB = $cor }
      if ($rotulos) { $se.HasDataLabels = $true }
    }
    if ($rotulos) {   # com os números nas barras, o eixo de valores só polui
      $eixo = $ch.Axes(2); $eixo.HasMajorGridlines = $false; $eixo.TickLabelPosition = -4142; $eixo.Format.Line.Visible = 0
    }
    $ch
  }
  $L = 14; while ($dash.Rows.Item($L).Top -lt $topo2 + 152) { $L++ }   # primeira linha abaixo das segmentações
  $g = Grafico $ptMes.TableRange1 51 'Vendas por mês (unidades)' $L 0 $true $true
  $g.Axes(1).TickLabels.NumberFormat = $FORMATOS.month
  $g = Grafico $ptFat.TableRange1 65 'Faturamento por mês (R$)' $L 1
  $g.Axes(1).TickLabels.NumberFormat = $FORMATOS.month
  $L += 17
  $g = Grafico $ptTop.TableRange1 57 'Mais vendidas (top 10, unidades)' $L 0 $true $true
  $g.Axes(1).ReversePlotOrder = $true
  $g = Grafico $ptFam.TableRange1 57 'Vendas por família (unidades)' $L 1 $true $true
  $g.Axes(1).ReversePlotOrder = $true
  $L += 17
  $g = Grafico $ptMat.TableRange1 57 'Vendas por material (unidades)' $L 0 $true $true
  $g.Axes(1).ReversePlotOrder = $true
  $g = Grafico $ptMed.TableRange1 57 'Vendas por medida (unidades)' $L 1 $true $true
  $g.Axes(1).ReversePlotOrder = $true
  $L += 17
  # Faixas separadas juntas pelo separador de lista do Excel (";" em português, "," em inglês).
  $colRes = { param([string[]] $t) ,$base.Range((($t | ForEach-Object { $loRes.ListColumns.Item($_).Range.Address() }) -join $xl.International(5))) }
  $g = Grafico (& $colRes @('Mês', 'Unidades em estoque')) 65 'Unidades em estoque no fim de cada mês (todo o estoque, sem filtros)' $L 0 $false
  $g = Grafico (& $colRes @('Mês', 'Faturamento', 'Custo das vendas')) 51 'Faturamento e custo das vendas por mês (sem filtros)' $L 1 $false $true
  for ($i = 1; $i -le 2; $i++) { $g.SeriesCollection($i).DataLabels().NumberFormat = $FORMATOS.money }
  $L += 17
  $g = Grafico $loMenos.Range 57 'Menos vendidas (média de vendas por mês, entre as que venderam; sem filtros)' $L 0 $false $true
  $g.Axes(1).ReversePlotOrder = $true; $g.SeriesCollection(1).DataLabels().NumberFormat = $FORMATOS.dec
  $g = Grafico $loClasse.Range 51 'Joias por rotatividade (sem filtros)' $L 1 $false $true
  $dash.Range("B$($L + 18)").Value2 = 'Os gráficos de cima respondem aos filtros. Os de baixo mostram todo o estoque. Detalhes por joia nas abas ROTATIVIDADE e SUGESTÃO DE COMPRAS.'
  $dash.Range("B$($L + 18)").Font.Color = $ACO; $dash.Range("B$($L + 18)").Font.Size = 9

  # ---------- Acabamento ----------
  foreach ($nome in @('CATÁLOGO', 'ENTRADAS', 'SAÍDAS', 'ESTOQUE ATUAL', 'CADASTROS AUXILIARES')) { Congelar $aba[$nome] 4; $aba[$nome].Tab.Color = $ACO }
  Congelar $rot 4; Congelar $sug 5
  foreach ($nome in @('DASHBOARD', 'ROTATIVIDADE', 'SUGESTÃO DE COMPRAS')) { $aba[$nome].Activate(); $wb.Windows.Item(1).DisplayGridlines = $false; $aba[$nome].Tab.Color = $ACENTO }
  $cfg.Activate(); $wb.Windows.Item(1).DisplayGridlines = $false; $cfg.Tab.Color = $GRAFITE
  $ps = $dash.PageSetup; $ps.Orientation = 2; $ps.Zoom = $false; $ps.FitToPagesWide = 1; $ps.FitToPagesTall = $false
  $base.Visible = 0   # oculta, não "muito oculta": dá para reexibir se precisar conferir

  if (-not $ManterDados) {
    $entradaCodigo.Value2 = ''
    foreach ($con in $wb.Connections) { $con.Refresh() }
    [void]$cache.Refresh()
  }
  $dash.Activate(); $dash.Range('A1').Select()
  if (Test-Path $Saida) { Remove-Item $Saida }
  $wb.SaveAs($Saida, 51)
  "Planilha salva em $Saida"
} finally {
  if ($wb) { $wb.Close($false) }
  $xl.Quit(); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($xl)
}
