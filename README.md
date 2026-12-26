# Gestão de Estoque de Joias para Piercing

Sistema interno com catálogo visual, controle de estoque, dashboard e sugestão de compras.

## Arquitetura (aprovada em 19/12/2026, separada em front e back em 26/12/2026)

```
Celular / Tablet / PC ──► frontend (React) ──► backend (Node + Express) ──► Supabase
                                                                          ├─ PostgreSQL: dados oficiais, regras, transações
                                                                          ├─ Auth: login individual por e-mail e senha
                                                                          └─ Storage: fotografias
Excel 365 (desktop) ◄── Power Query, só leitura, com código de conexão revogável ◄── Supabase
```

O banco é a única fonte oficial. As regras críticas (IDs, saldo, permissões, histórico) ficam no próprio banco, não na tela nem na API. A API repassa cada pedido com o login de quem pediu, e o banco decide o que a pessoa pode ver e fazer. Por isso ela usa só a chave pública do Supabase, nunca a `service_role`. O Excel só lê.

## Decisões de negócio aprovadas
- **Modelo + variante:** o modelo aparece no catálogo, e cada medida ou cor é uma variante com ID e estoque próprios.
- **Custo médio ponderado móvel** para o valor investido.
- **Devolução** em dois tipos: devolução ao fornecedor (saída) e estorno de lançamento feito por engano. Joia usada em cliente nunca volta à venda.
- **Login por e-mail e senha.** O login Microsoft pode ser adicionado depois.
- **Troca de família:** o ID nunca muda. Veja os detalhes em `docs/BANCO_DE_DADOS.md`.

## Estrutura
```
frontend/                      site em React (JavaScript, Vite)
  src/api.js                   única saída do site: sessão, pedidos à API e mensagens de erro
  src/telas/                   uma tela por arquivo
  public/                      ícones e manifesto do app instalável
  vercel.json                  publicação do site e endereço da API
backend/                       API em Node + Express
  src/criarApp.js              monta a aplicação
  src/rotas/                   sessao, joias, estoque, cadastros e equipe
  src/index.js, worker.js      entradas para a Vercel e para o Cloudflare
  supabase/migrations/         SQL do banco, aplicado em ordem
  tests/                       testes da API e das regras do banco
  dev/                         ambiente local com dados fictícios (só para desenvolvimento)
excel/                         planilha GESTAO_ESTOQUE_PIERCING.xlsx e o script que a gera
docs/                          documentação técnica, implantação e manual de uso
wrangler.jsonc                 publicação alternativa no Cloudflare
```

## Rodar o app nesta máquina (dados fictícios)
```
npm install      # na pasta principal: instala o frontend e o backend
npm run dev      # sobe o banco local, a API (porta 3001) e o site (porta 5173)
```
Abre em http://localhost:5173 com um banco descartável, recriado a cada início. Ele contém joias, famílias e usuários de teste definidos em `backend/dev/seed.sql` (os logins e a senha de teste estão no começo desse arquivo). Uma faixa no topo avisa que os dados são fictícios.

O ambiente local imita o Supabase: PostgreSQL 17 com as mesmas migrações, o PostgREST (o mesmo servidor de dados do Supabase) e versões simplificadas do login e do envio de fotos. O PostgREST 16.8 precisa estar em `%TEMP%\postgrest-v16.8\postgrest.exe` (ou no caminho da variável `POSTGREST_BIN`).

## Publicar com o Supabase de verdade
O passo a passo completo, com o primeiro administrador, o backup e a recuperação, está em `docs/IMPLANTACAO.md`. Em resumo:
1. Criar o projeto no Supabase (região São Paulo) e executar as migrações de `backend/supabase/migrations/`, em ordem.
2. Desligar o cadastro público em Authentication e cadastrar o endereço do site.
3. Publicar o site e a API na Vercel, em dois projetos (Root Directory `frontend` e `backend`). O do backend leva as variáveis `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` (nunca a `service_role`).

## Testes
Requer Node.js 22 ou mais recente.
```
npm test                 # tudo
npm test -w frontend     # regras do catálogo (busca, filtros, disponibilidade, prefixos)
npm test -w backend      # API e regras do banco
```
Os testes do banco sobem um PostgreSQL 17 real e descartável (mesma versão do Supabase), aplicam as migrações e verificam IDs, saldo, concorrência, permissões e auditoria. Todos os dados usados nos testes são fictícios e somem ao final. No Windows, a primeira execução copia os binários do PostgreSQL (cerca de 100 MB) para a pasta temporária, porque o caminho do projeto pode passar do limite de 260 caracteres.

## Andamento
| Etapa | Situação |
|---|---|
| 1. Planejamento | Concluída |
| 2. Estrutura de dados | Concluída e testada localmente. Falta aplicar no Supabase. |
| 3. Catálogo visual | Concluída e testada localmente (navegador, computador e celular). Falta testar no Supabase. |
| 4. Controle de estoque | Concluída e testada localmente (saídas, entradas, ajustes, estornos, histórico, fornecedores, concorrência). Falta testar no Supabase. |
| 5. Integração com o Excel | Concluída e testada localmente (Excel 365 no Windows, com o banco local). Falta testar no Supabase. Veja `docs/EXCEL.md`. |
| 6. Inteligência de dados | Concluída e testada localmente (telas Rotatividade e Sugestão de compras nos três perfis, abas do Excel e dois gráficos novos no painel). Falta testar no Supabase. A sazonalidade só entra com 12 meses de histórico. |
| 7. Testes e implantação | Concluída localmente: tela Equipe com registro de erros, primeiro acesso e "Esqueci minha senha", trava do último administrador, varredura de segurança, teste de carga simultânea, app instalável e guias de implantação e uso. A publicação depende do projeto no Supabase e da hospedagem, que são contas suas. |
