# Banco de dados

PostgreSQL 17 no Supabase. Migrações em `backend/supabase/migrations/`, aplicadas em ordem: 1 estrutura inicial, 2 fotos, 3 estoque e erros, 4 Excel, 5 rotatividade e compras, 6 equipe.

## Relacionamentos

```mermaid
erDiagram
  familias   ||--o{ modelos : agrupa
  categorias |o--o{ modelos : classifica
  materiais  |o--o{ modelos : "feito de"
  modelos    ||--|{ produtos : "variantes"
  produtos   ||--|| produto_custos : "custo (restrito)"
  produtos   ||--o{ movimentacoes : historico
  tipos_movimentacao ||--o{ movimentacoes : tipo
  fornecedores |o--o{ movimentacoes : "compra/devolução"
  movimentacoes ||--o| movimentacao_custos : "custo (restrito)"
  movimentacoes |o--o| movimentacoes : "estorno_de"
  perfis     ||--o{ movimentacoes : responsavel
```

## Tabelas

| Tabela | O que guarda |
|---|---|
| `perfis` | Usuário do Supabase Auth, nome, papel (`administrador`, `gerencia`, `profissional`), ativo. |
| `familias` | Nome, **prefixo de 3 letras** (único), campos técnicos que se aplicam à família e o contador de IDs. |
| `categorias`, `materiais` | Listas configuráveis. Materiais começam com Titânio e Aço cirúrgico. |
| `fornecedores` | Nome, contato e prazo médio de reposição em dias. |
| `modelos` | O que aparece no cartão do catálogo: nome, família, categoria, material e foto. |
| `produtos` | A **variante**, com ID próprio (`codigo`), medidas em mm, rosca, cor, preço, estoque mínimo, saldo, status e prazo de reposição específico. |
| `produto_custos` | Custo médio ponderado e último custo. É uma tabela separada para ficar oculta do Profissional. |
| `tipos_movimentacao` | Os 7 tipos, com sinal, natureza (comercial ou administrativa) e perfis que podem registrar. |
| `movimentacoes` | Histórico permanente: quantidade, efeito no saldo, saldo após o lançamento, preço praticado, fornecedor, responsável, data e hora, e chave de idempotência. |
| `movimentacao_custos` | Custo de cada lançamento (restrito). |
| `auditoria` | Antes e depois de cada alteração de cadastro, com quem alterou e quando. |
| `erros_app` | Falhas inesperadas do app: tela, código, mensagem, usuário e horário (migração 3). |
| `v_produtos` (view) | Catálogo com `campos_pendentes`, a lista do que falta preencher. |
| `chaves_excel` | Códigos de conexão do Excel: descrição, impressão digital SHA-256 (o código em si não é guardado), 4 últimos caracteres, quem criou, último uso e revogação (migração 4). |
| `config_estoque` | Uma linha só, com os critérios de rotatividade e de compra (migração 5). |

## Regras de negócio garantidas pelo banco

**IDs**
- O formato é `PREFIXO-0001`. Ele é gerado na criação a partir do contador da família, que fica travado durante a geração. Um ID enviado pelo cliente é ignorado.
- O ID nunca muda (um trigger bloqueia a alteração, até para o dono do banco) e nunca é reutilizado (o contador só avança).
- O prefixo só pode mudar enquanto a família ainda não gerou nenhum ID.
- Trocar a família de um modelo mantém os IDs das variantes. Se a joia ainda não teve movimentação e o prefixo errado incomodar, o caminho é arquivar e cadastrar de novo: um novo ID é emitido e o antigo fica queimado.

**Cadastro progressivo**
- `cadastrar_joia(nome, familia)` cria o modelo e a primeira variante, que já recebe o ID. Todo o resto é preenchido depois.
- `v_produtos.campos_pendentes` mostra o que falta: categoria, material, preço, foto e só os campos técnicos que a família usa. Rosca e pedra são "quando aplicável": aparecem no formulário, mas não contam como pendência. O custo pendente aparece só na área administrativa.

**Estoque**
- Só a função `registrar_movimentacao(...)` altera o saldo. Ela trava a linha do produto, valida o saldo, grava o lançamento e atualiza o saldo numa única transação.
- O saldo nunca fica negativo: a função valida, e uma restrição `CHECK (saldo >= 0)` funciona como última barreira.
- O mesmo envio repetido (mesma `chave_idempotencia`) devolve o lançamento original, sem duplicar.
- O custo médio ponderado móvel é recalculado a cada compra. Saídas e ajustes gravam o custo médio do momento, que é a base do custo da mercadoria vendida e da margem.
- Uma saída sem preço informado usa o preço de venda do produto. Se o produto não tiver preço, a saída é recusada.
- O **estorno** desfaz um lançamento uma única vez e copia o preço da venda original, o que anula o faturamento dela. Um estorno não pode ser estornado. O estorno não recalcula o custo médio (simplificação registrada no código).
- Um produto arquivado não recebe movimentações.
- Movimentações, custos de movimentação e auditoria não podem ser alterados, apagados nem truncados, nem pelo dono do banco.

**Tipos de movimentação**

| Código | Efeito | Natureza | Quem registra |
|---|---|---|---|
| `ENTRADA_COMPRA` | + | comercial | Administrador |
| `SAIDA_ATENDIMENTO` | − | comercial | Administrador, Profissional |
| `DEVOLUCAO_FORNECEDOR` | − | administrativa | Administrador |
| `AJUSTE_INVENTARIO` | ± | administrativa | Administrador |
| `PERDA`, `DESCARTE` | − | administrativa | Administrador |
| `ESTORNO` | inverso do original | administrativa | Administrador |

## Permissões

| | Administrador | Gerência | Profissional | Sem perfil / sem login |
|---|---|---|---|---|
| Catálogo, preço, saldo | lê e edita | lê | lê | nada |
| Custos, fornecedores | lê e edita | lê | **não vê** | nada |
| Movimentações | todas | lê todas | só as próprias e os estornos delas | nada |
| Registrar movimentação | todos os tipos | não | só saída | não |
| Auditoria | lê | não | não | não |
| Erros do app | registra e lê | registra | registra | não |
| Fotos | envia e vê | vê | vê | nada pela API |
| Códigos do Excel | gera, vê e revoga | não | não | não |
| Rotatividade e sugestão de compras | lê | lê | **não vê** | nada |
| Critérios (`config_estoque`) | lê e edita | lê | não vê | nada |
| Contas de acesso (`contas_de_acesso`) e perfis | lista, libera, muda e desativa | não | não | não |
| Dados de relatório (`excel_dados`) | com um código válido, sem depender do login | | | |

Nenhum perfil pode apagar dados: produtos e cadastros são arquivados ou desativados. O Supabase concede tudo a `anon` e `authenticated` por padrão, por isso a migração revoga tudo e libera só o necessário, coluna por coluna. ID, saldo, contador e autoria nunca são gravados pelo cliente.

## Fotos (migração 2)
- Ficam no bucket `fotos` do Supabase Storage, em `modelos/<id do modelo>/` (a foto da variante fica numa subpasta com o id dela). O app reduz a imagem para no máximo 1600 px e converte para WebP (ou JPEG, se o navegador não gerar WebP) antes de enviar. Limite de 5 MB por arquivo.
- Só o Administrador envia. Trocar a foto grava um arquivo novo e aponta o cadastro para ele: a foto antiga não é apagada, e o ID da joia não muda.
- O bucket é de leitura pública: quem tiver o endereço exato de uma foto consegue abri-la sem login. Os endereços são longos e impossíveis de adivinhar, e a listagem dos arquivos exige login com perfil. Escolhi assim porque as fotos são de catálogo, não dados sensíveis, e isso deixa o carregamento mais simples e rápido. Se preferir fotos só para quem está logado, a mudança é pequena (URLs assinadas).

## Estoque e registro de erros (migração 3)
- O Profissional passa a ver também o estorno de uma saída que ele lançou, para entender por que o saldo voltou. A função `lancamento_meu(id)` faz essa verificação sem expor os outros lançamentos.
- `erros_app` guarda falhas inesperadas, como uma queda de conexão ou um erro de programação. Recusas normais de negócio não entram, como estoque insuficiente ou um campo inválido. Qualquer perfil registra, só o Administrador lê (na tela Equipe), e ninguém altera nem apaga. Ele não vai para o Excel, porque o código de conexão é da planilha e não de uma pessoa.
- O histórico mostra os 300 lançamentos mais recentes que atendem aos filtros. Para períodos maiores, filtre por data ou use o Excel (Etapa 5).

## Excel (migração 4)
- **Schema `relatorios`:** views com a lógica dos relatórios, reaproveitáveis na Etapa 6. O schema não é exposto pela API: o único caminho até ele é `excel_dados`.
  - `catalogo`: variantes não arquivadas, com medida principal, situação e pendências em texto.
  - `movimentacoes`: lançamento a lançamento, com custo, fornecedor, responsável e se foi estornado. Inclui as colunas de soma `unidades_vendidas`, `faturamento`, `custo_das_vendas`, `unidades_compradas` e `valor_comprado`, que valem zero em lançamentos estornados e nos próprios estornos.
  - `estoque`: saldo, custo médio, valor investido, valor potencial, primeira entrada, última compra, última venda e dias sem venda.
  - `resumo_mensal`: um mês por linha, da primeira movimentação até o mês atual, inclusive meses sem movimento. O estoque no fim do mês é a soma acumulada dos efeitos no saldo.
  - `familias`, `categorias`, `materiais`, `fornecedores`, `tipos` e `profissionais`.
  - Datas no fuso de São Paulo.
- **`gerar_chave_excel(descricao)`:** só o Administrador. Devolve o código uma única vez (`xl_` + 64 caracteres aleatórios) e guarda só o SHA-256 dele.
- **`revogar_chave_excel(id)`:** só o Administrador. O código revogado nunca volta a valer, e ninguém apaga códigos, nem revogados.
- **`excel_dados(chave, conjunto)`:** a única porta de entrada do Excel. Liberada para `anon`, porque o Excel não faz login. Ela confere o código (que precisa existir e não estar revogado), anota o último uso e só aceita os 12 conjuntos da lista (os 10 da migração 4, mais `rotatividade` e `sugestao_compras` da migração 5).
  - Recusa com HTTP 400 (código 22023), não 403, porque o Power Query intercepta respostas 403 sem mostrar a mensagem.
  - Por um código válido saem custos e fornecedores, mas nunca fotos, auditoria, erros, senhas ou dados de login.

## Rotatividade e sugestão de compras (migração 5)
- **`config_estoque`:** uma linha só, que não pode ser apagada. Toda alteração vai para a auditoria. Valores aprovados:

  | Critério | Valor | Coluna |
  |---|---|---|
  | Período analisado | 180 dias | `periodo_dias` |
  | Alta rotatividade | 4 ou mais vendas por mês | `alta_vendas_mes` |
  | Média rotatividade | de 1 a 4 vendas por mês (baixa: menos de 1) | `media_vendas_mes` |
  | Mínimo para a classificação valer | 30 dias com estoque | `exposicao_minima_dias` |
  | Suspender reposição | nenhuma venda com 60 dias ou mais de estoque | `dias_para_suspender` |
  | Cobertura da compra | prazo de entrega + 30 dias | `cobertura_alvo_dias` |
  | Prazo padrão | 15 dias | `prazo_padrao_dias` |
  | Reduzir compras | saldo acima de 2 vezes o estoque alvo | `fator_excesso` |

  O banco exige que o limite da alta seja maior que o da média, e o da média maior que zero.
- **`relatorios.rotatividade` (view):** uma linha por joia não arquivada, com estas contas:
  - **Tempo de exposição:** o saldo de cada joia é reconstruído lançamento a lançamento dentro do período. "Dias com estoque" soma só os trechos com saldo acima de zero.
  - **Vendas:** saídas por atendimento não estornadas. Unidades, atendimentos e faturamento contam só o período; a última venda considera todo o histórico.
  - **Média mensal:** unidades vendidas × 30 ÷ dias com estoque. Assim, uma joia que passou metade do período esgotada não é penalizada.
  - **Giro por ano:** unidades vendidas ÷ estoque médio, levado a 365 dias. O estoque médio é a média do saldo ponderada pelo tempo.
  - **Cobertura:** saldo ÷ vendas por dia. **Permanência média:** (saldo × dias) ÷ unidades vendidas, isto é, quantos dias uma unidade fica parada até ser vendida.
  - **Classificação:** "Sem movimentação" se não houve venda no período; senão Alta, Média ou Baixa pelos limites. Com menos dias de estoque que o mínimo, `dados_suficientes` é falso e `aviso` explica.
- **`relatorios.sugestao_compras` (view):** acrescenta à rotatividade o prazo, o ponto de compra, o estoque alvo, a ação, a quantidade, o custo estimado e a justificativa em texto.
  - **Prazo:** o da joia; senão o do fornecedor da última compra; senão o padrão. A coluna `origem_prazo` diz qual foi usado.
  - **Ponto de compra:** vendas por dia × prazo + estoque mínimo. **Estoque alvo:** vendas por dia × (prazo + cobertura) + estoque mínimo.
  - **Ação**, testada nesta ordem:
    1. Descontinuada: Suspender reposição.
    2. Nunca entrou no estoque: Monitorar, porque a primeira compra é decisão manual.
    3. Sem venda no período, com saldo e com estoque pelos dias de suspensão: Suspender reposição.
    4. Saldo no ponto de compra ou abaixo: Comprar o que falta para o estoque alvo, arredondado para cima.
    5. Baixa rotatividade, com dados suficientes e saldo acima do fator × alvo: Reduzir compras.
    6. Nos demais casos: Monitorar.
  - **Custo estimado:** quantidade × último custo de compra.
  - **Sazonalidade:** ainda não entra na conta, porque são precisos 12 meses de histórico. Está anotada na própria view como atalho a rever.
- **`analise_estoque()`:** devolve a sugestão de compras para as telas do app. É só da Administração e da Gerência: qualquer outro perfil recebe "Só a administração e a gerência veem a análise de estoque". Não é liberada para `anon`.
- **Datas recuadas nos dados de teste:** `backend/dev/seed.sql` desliga os gatilhos por um instante (`session_replication_role = replica`) para espalhar as vendas fictícias por 120 dias. Isso só existe no ambiente local e nunca vai para o Supabase.

## Equipe (migração 6)
- `contas_de_acesso()`: só para o Administrador. Lista as contas de login com o perfil de cada uma; as convidadas que ainda não têm perfil vêm primeiro. É a única forma de o app ver os e-mails da equipe.
- Trava do último administrador: depois de cada alteração em `perfis`, o banco confere se sobrou pelo menos um administrador ativo. Se não sobrou, desfaz a alteração com a mensagem "O sistema precisa de pelo menos um administrador ativo…".
- Os testes da Etapa 7 (`backend/tests/implantacao.test.js`) também varrem o banco: toda tabela tem RLS, nenhum privilégio para `anon` ou `PUBLIC`, e sem login só a função do Excel pode ser chamada.

## Ainda não incluído
- Sazonalidade na sugestão de compras (depois de 12 meses de histórico).
- Convite de pessoas pelo próprio app: hoje o convite é feito no painel do Supabase, porque enviá-lo exige a chave `service_role`, que nunca vai para o navegador.
