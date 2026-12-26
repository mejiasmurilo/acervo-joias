# Manual de uso

## Primeiro acesso

1. Você recebe um e-mail de convite. Abra o link **no aparelho em que vai usar o sistema**.
2. Crie a sua senha, com pelo menos 8 caracteres. Ela é só sua: não a compartilhe, porque o sistema registra o seu nome em cada movimentação.
3. Se aparecer "Seu usuário ainda não tem acesso", avise o administrador para liberar o seu perfil.

**Esqueceu a senha?** Na tela de login, toque em **Esqueci minha senha** e informe o seu e-mail. O link que chegar abre a tela para criar uma senha nova.

**Instalar no celular:** abra o endereço do sistema no navegador e escolha **Adicionar à tela inicial** (no iPhone, pelo botão de compartilhar do Safari). O sistema abre como um aplicativo, com o ícone da argola.

## Profissional: registrar uma saída durante o atendimento

1. No **Catálogo**, digite na busca o nome, o ID (por exemplo `LAB-0001`) ou a medida (por exemplo `8 mm`).
2. Toque na joia.
3. Na medida certa, toque em **Registrar saída**.
4. Confira a quantidade e o preço. O preço de tabela já vem preenchido: altere só se o valor cobrado foi outro.
5. Toque em **Confirmar saída**. A mensagem mostra o saldo novo.

Se outra pessoa registrou a última unidade um instante antes, o sistema recusa a saída com "estoque insuficiente". Nada é lançado em dobro.

Em **Minhas movimentações** você vê tudo o que registrou. Lançou errado? Peça ao administrador para estornar.

## Gerência: acompanhar

- **Movimentações:** todo o histórico, com filtros por período, joia, tipo e pessoa.
- **Rotatividade:** a classificação de cada joia (alta, média, baixa ou sem movimentação) e os indicadores dela.
- **Sugestão de compras:** o que comprar, monitorar, reduzir ou suspender, com a quantidade sugerida e o motivo.
- **Excel:** a planilha `GESTAO_ESTOQUE_PIERCING.xlsx` tem o painel com os gráficos (veja `docs/EXCEL.md`).

A gerência consulta tudo, mas não lança movimentações nem altera cadastros.

## Administrador

### Joias
- **Nova joia:** botão no topo. Basta o nome e a família para criar: o ID é gerado na hora. O resto pode ser preenchido depois.
- **Pendências:** lista as joias com cadastro incompleto e o que falta em cada uma.
- **Editar cadastro:** na ficha da joia. Ali você troca a foto, o preço, o custo e as medidas, inclui variantes ou arquiva uma joia que não será mais vendida. Uma joia com movimentações nunca é apagada.

### Estoque
- **Movimentar:** na ficha da joia, escolha o tipo: entrada por compra (com o custo unitário e o fornecedor), saída, devolução ao fornecedor, ajuste de inventário, perda ou descarte.
- **Ajuste de inventário:** informe a diferença em relação à contagem. Por exemplo, o sistema diz 5 e você contou 4: lance −1.
- **Estornar:** em **Movimentações**, ao lado do lançamento errado. O estorno cria um lançamento contrário; o original continua no histórico.

### Famílias e listas
Famílias e prefixos de ID, categorias, materiais, fornecedores (com o prazo de entrega) e os códigos de conexão do Excel. O prefixo de uma família não muda depois que ela tem joias.

### Equipe
- **Incluir uma pessoa:** convide o e-mail dela no Supabase (**Authentication > Users > Add user > Send invitation**). Depois que ela criar a senha, a conta aparece em **Aguardando perfil**. Dê um nome e um perfil e toque em **Liberar acesso**.
- **Mudar o perfil ou o nome:** altere e toque em **Salvar**.
- **Desligar uma pessoa:** **Desativar acesso**. Ela perde o acesso na hora, e o nome dela continua no histórico. O sistema não deixa desativar o último administrador.
- **Registro de erros:** no fim da tela, os erros inesperados do app, com data, pessoa e tela. Recusas normais, como estoque insuficiente, não aparecem ali.

### Critérios da análise
Em **Rotatividade > Editar critérios**: os limites de alta e média rotatividade, o período analisado e os prazos usados na sugestão de compras. A mudança vale na hora, para todos.
