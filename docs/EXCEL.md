# Planilha GESTAO_ESTOQUE_PIERCING.xlsx

A planilha **só lê** o sistema. Ela não registra entradas nem saídas e não altera saldo: isso se faz no app. Cada atualização substitui os dados das abas pelos dados atuais do banco, então nada digitado nas tabelas sobrevive a uma atualização.

Requer Excel 365 para Windows (Power Query, segmentação de dados e linha do tempo). Testado no Excel 16.0 build 12527 em português. No Mac a planilha abre, mas a atualização pela API não foi testada.

## Primeira conexão
1. No app, entre como **Administrador** e abra **Famílias e listas > Excel > Gerar código**. Dê uma descrição (por exemplo, "PC da gerência").
2. Clique em **Copiar código**. O código aparece **uma única vez**: o banco guarda só a impressão digital dele (SHA-256).
3. Abra a planilha, vá à aba **CONFIGURAÇÕES** e cole o código na célula amarela ao lado de "Código de conexão".
4. Clique em **Dados > Atualizar tudo**. Na primeira vez o Excel pode perguntar sobre privacidade ou credenciais: escolha **Anônimo** e o nível **Organizacional**.
5. A aba **CONFIGURAÇÕES** mostra a hora da última atualização e quantas joias foram lidas, e o **DASHBOARD** mostra a mesma hora no topo.

## Atualizar
**Dados > Atualizar tudo**, sempre que quiser ver os números do momento. A planilha não atualiza sozinha ao abrir, de propósito: ela abre rápido, mesmo sem internet, com os últimos dados salvos.

## Segurança do código
- Ele só permite **ler** os dados de relatório: catálogo, movimentações, estoque, resumo mensal e cadastros auxiliares. Não grava nada e não dá acesso a fotos, auditoria, registro de erros nem senhas.
- Ele inclui custos e fornecedores, então a planilha conectada é um documento da administração. **Não envie a planilha com o código para quem não pode ver custos.** Para mandar a alguém, apague o código da aba CONFIGURAÇÕES antes, ou envie um PDF.
- O código é da planilha, não de uma pessoa. No app, cada código mostra quando foi usado pela última vez. Se um arquivo vazar ou um computador for trocado, clique em **Revogar**: a planilha para de atualizar na hora e mostra "Código de conexão inválido ou revogado".
- Gere um código por computador. Assim dá para revogar um sem afetar os outros.

## Abas
| Aba | O que mostra |
|---|---|
| CATÁLOGO | Uma linha por joia (variante), sem as arquivadas: medidas, preço, saldo, situação e pendências do cadastro. |
| ENTRADAS | Lançamentos que aumentaram o saldo: compras, estornos de saída e ajustes positivos, com custo e fornecedor. |
| SAÍDAS | Lançamentos que diminuíram o saldo: vendas, devoluções ao fornecedor, perdas, descartes e ajustes negativos, com preço praticado e responsável. |
| ESTOQUE ATUAL | Saldo, custo médio, valor investido, valor potencial de venda e dias sem venda de cada joia. |
| DASHBOARD | Indicadores e gráficos. Veja abaixo. |
| ROTATIVIDADE | Classificação (Alta, Média, Baixa, Sem movimentação), vendas, média mensal, giro, cobertura, dias desde a última venda, permanência, valores e aviso quando os dados ainda são poucos. Mais vendidas primeiro. |
| SUGESTÃO DE COMPRAS | Ação, quantidade sugerida, custo estimado, estoque, média mensal, prazo (e de onde veio), ponto de compra, estoque alvo e justificativa. Ordem: Comprar, Monitorar, Reduzir compras, Suspender reposição. A linha 3 soma o que há para comprar agora. |
| CADASTROS AUXILIARES | Famílias com prefixos, categorias, materiais, fornecedores com prazos, tipos de movimentação e profissionais. |
| CONFIGURAÇÕES | Código de conexão, parâmetro de "joia parada" e a hora da última atualização. |

Lançamentos estornados aparecem em cinza e riscados em ENTRADAS e SAÍDAS, e não entram nos totais de vendas e compras. A aba oculta **BASE DO PAINEL** guarda as tabelas dinâmicas dos gráficos. Não a apague. Para conferir os números, use **Página Inicial > Formatar > Ocultar e Reexibir > Reexibir planilha**.

## DASHBOARD
**Estoque hoje** (não depende dos filtros):
| Indicador | Fórmula |
|---|---|
| Joias ativas | `CONT.SES(tbEstoque[Status];"Ativo")` |
| Unidades em estoque | `SOMA(tbEstoque[Saldo])` |
| Valor investido | `SOMA(tbEstoque[Valor investido])`, que é saldo × custo médio ponderado. Joias sem custo ficam de fora. |
| Valor potencial de venda | `SOMA(tbEstoque[Valor potencial de venda])`, que é saldo × preço de venda. |
| Estoque baixo / Esgotadas | Joias ativas com situação "Estoque baixo" (saldo no mínimo ou abaixo dele) ou "Esgotado" (saldo 0). |
| Paradas | Joias com saldo e sem venda há pelo menos os dias de CONFIGURAÇÕES (padrão 90). Uma joia que nunca vendeu conta a partir da primeira entrada. |

**Vendas no período** (respondem à linha do tempo e aos filtros de família, material, profissional e produto): unidades vendidas, faturamento, custo das vendas, margem bruta (faturamento − custo), margem sobre o faturamento e preço médio por unidade. Os valores vêm da tabela dinâmica de totais, por `INFODADOSTABELADINÂMICA`. Só entram as saídas por venda que não foram estornadas. O custo de cada venda é o custo médio da joia no momento da venda.

**Gráficos:** vendas e faturamento por mês, as 10 mais vendidas e vendas por família, material e medida, todos respondendo aos filtros. Unidades em estoque e faturamento × custo mês a mês mostram o estoque inteiro, sem filtros. Por fim, sem filtros: **Menos vendidas** (as 10 joias ativas com menor média de vendas por mês, entre as que venderam) e **Joias por rotatividade** (quantas há em cada classe). As que não venderam nada aparecem como "Sem movimentação" no segundo gráfico.

## Se algo der errado
| Sintoma | O que fazer |
|---|---|
| "Código de conexão inválido ou revogado" | O código foi revogado ou copiado pela metade. Gere um novo no app e cole de novo. |
| "Código de conexão incompleto" | Faltou uma parte ao colar. O código tem três partes separadas por `\|`. Copie de novo pelo botão do app. |
| Pede usuário e senha, ou dá erro de acesso | Em **Dados > Obter Dados > Configurações da Fonte de Dados**, apague a permissão do endereço do sistema, atualize de novo e escolha **Anônimo**. |
| Erro de privacidade ("Firewall de Privacidade") | Em **Dados > Obter Dados > Opções de Consulta > Privacidade**, marque "Ignorar os níveis de privacidade" só para esta pasta de trabalho. |
| Sem internet | A planilha continua com os dados da última atualização. Atualize quando a conexão voltar. |
| Uma aba ou fórmula foi apagada ou desconfigurada | Feche sem salvar, ou baixe de novo o arquivo modelo `excel/GESTAO_ESTOQUE_PIERCING.xlsx`, cole o código e atualize. Nenhum dado se perde: tudo vem do banco. |

**Recuperação:** como a planilha não guarda nada que não esteja no banco, a recuperação é sempre abrir uma cópia nova do modelo, colar o código e atualizar. O backup dos dados de verdade é o do Supabase (Etapa 7).

## Como o arquivo é gerado (manutenção)
O arquivo modelo é construído por `excel/montar_planilha.ps1`, que automatiza o Excel instalado no Windows, para que qualquer mudança seja reproduzível:
```
powershell -File excel\montar_planilha.ps1 -ArquivoCodigo caminho\do\codigo.txt
```
- `-ArquivoCodigo` é um arquivo de texto com um código de conexão válido, usado para criar as tabelas com as colunas certas. Ao final o script apaga o código e esvazia os dados, então o modelo sai **sem nenhum dado**.
- `-Saida` muda o destino. `-ManterDados` mantém o código e os dados, só para inspeção: **não distribua um arquivo gerado assim.**
- Os formatos de número e as fórmulas de validação são traduzidos para o idioma do Excel instalado durante a geração.

**Como a planilha lê os dados:** cada consulta do Power Query chama a função `Fonte`, que lê a célula `CODIGO_CONEXAO` e faz um POST em `rest/v1/rpc/excel_dados` com o código e o nome do conjunto. O banco confere o código e devolve o conjunto em JSON. A lógica dos relatórios fica em views no schema `relatorios` do banco, não no Excel. Veja `docs/BANCO_DE_DADOS.md`, seções das migrações 4 e 5.

**Rotatividade e compras:** as contas são as mesmas das telas do app, feitas no banco (`relatorios.rotatividade` e `relatorios.sugestao_compras`). A planilha não recalcula nada: os critérios se mudam no app, em Rotatividade > Editar critérios, e valem para o app e para a planilha na próxima atualização.
