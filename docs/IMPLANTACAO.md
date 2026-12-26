# Implantação, backup e manutenção

Este guia leva o sistema do ambiente local para o uso real. Cada passo que cria conta, contrata plano ou publica o site é feito por você. Nenhum dado fictício vai para o Supabase: as joias e os usuários de teste ficam só em `backend/dev/seed.sql`, que as migrações não usam.

Antes de começar, confira no painel do Supabase os nomes dos menus e os limites do seu plano. Este guia foi escrito em dezembro de 2026, e o painel muda com o tempo.

## 1. Banco de dados (Supabase)

1. Crie o projeto pela Vercel: abra o projeto do backend, vá em **Storage**, escolha **Supabase** e crie o banco no plano gratuito, na região **South America (São Paulo)**, ligado ao projeto do backend. Assim a Vercel preenche as variáveis do passo 2.2 sozinha. Depois, em **Storage**, abra o banco e clique em **Open in Supabase** para os próximos passos. (Se preferir criar direto em supabase.com, preencha as variáveis à mão.)
2. Em **SQL Editor**, cole e execute cada arquivo de `backend/supabase/migrations/`, **um por vez e em ordem** (do `…0001` ao `…0006`). Se um deles der erro, pare e não execute os seguintes.
3. Em **Authentication > Sign In / Providers**:
   - desligue **Allow new users to sign up**. Só entra quem for convidado;
   - mantenha o provedor **Email** ligado;
   - se houver a opção de tamanho mínimo de senha, use **8**, o mesmo que o app pede.
4. Em **Authentication > URL Configuration**, preencha **Site URL** com o endereço do site (passo 2 da seção seguinte) e inclua esse mesmo endereço em **Redirect URLs**. Sem isso, os links de convite e de senha nova levam para o lugar errado.
5. **Configure um serviço de e-mail próprio antes de convidar a equipe.** O envio padrão do Supabase só entrega para quem é membro do projeto no Supabase, com cerca de 2 e-mails por hora, em qualquer plano. Sem isso, os convites e o "Esqueci minha senha" não chegam aos profissionais. Sugestão: Resend (o plano gratuito basta), que exige um domínio próprio verificado. Preencha em **Authentication > Emails > SMTP Settings**: servidor `smtp.resend.com`, porta `465`, usuário `resend` e, como senha, a chave de API do Resend. Deixe o rastreamento de links desligado, porque ele pode quebrar os links de convite. Evite o SMTP do Microsoft 365 com usuário e senha: a Microsoft está desativando esse método.

   **Sem domínio e sem custo:** em **Authentication > Users > Add user > Create new user**, crie cada conta com a confirmação automática do e-mail ligada, e peça para a própria pessoa digitar a senha dela. Funciona sem enviar e-mail, mas o "Esqueci minha senha" não vai funcionar para a equipe até você configurar o envio.

## 2. Site e API (Vercel)

São dois projetos na Vercel, ligados ao mesmo repositório:

| Projeto | Root Directory | Função |
|---|---|---|
| `acervo-joias` | `frontend` | o site, no endereço que a equipe usa |
| `acervo-joia-backend` | `backend` | a API Express, ligada ao banco |

O site manda tudo o que chega em `/api` para o projeto do backend. O endereço dele está no `frontend/vercel.json`: se o projeto do backend mudar de nome, troque lá também. A API roda em São Paulo, perto do banco.

**Atenção ao plano:** o Hobby (gratuito) da Vercel é só para uso pessoal e não comercial. Para o uso real do estúdio, assine o plano Pro ou use o Cloudflare (seção 2-B).

1. Em cada projeto, em **Settings > Build and Deployment**, confira o **Root Directory** da tabela e se a opção de incluir arquivos de fora dessa pasta está ligada (é o padrão).
2. No projeto do **backend**, em **Settings > Environment Variables**, confira se existem as duas variáveis abaixo. Se o banco não foi criado pela Vercel, crie-as com os valores de **Project Settings > API Keys** do Supabase:
   - `SUPABASE_URL`: o endereço do projeto (`https://….supabase.co`);
   - `SUPABASE_PUBLISHABLE_KEY`: a chave pública (`sb_publishable_…`). O sistema não usa a chave secreta.
3. Se mudou alguma variável, abra **Deployments** no projeto do backend e escolha **Redeploy**: elas só valem para publicações novas.
4. Abra `https://acervo-joias.vercel.app/api/eu`. O certo é aparecer "Entre no sistema para continuar". Se aparecer "Falta configurar SUPABASE_URL…", volte ao passo 2.
5. Cadastre o endereço do site no passo 1.4 do Supabase. Os links de convite e de senha nova usam o **Site URL** de lá.

Cada `git push` no `main` publica uma versão nova. Para voltar à anterior, use **Instant Rollback** no painel.

## 2-B. Alternativa gratuita para uso comercial (Cloudflare)

O mesmo código roda no Cloudflare Workers. O `wrangler.jsonc` define o nome, o que é enviado e o limite de tentativas de login (10 por minuto para cada IP e e-mail). O `frontend/public/_headers` aplica os cabeçalhos de segurança.

1. Na pasta principal, instale as dependências e gere o site:
   ```powershell
   npm install
   ```
   ```powershell
   npm run build
   ```
2. Entre na sua conta do Cloudflare. O comando abre o navegador para você autorizar:
   ```powershell
   npx wrangler login
   ```
3. Publique e anote o endereço que aparece no fim (`https://acervo.SUA-CONTA.workers.dev`):
   ```powershell
   npx wrangler deploy
   ```
4. Informe à API qual é o Supabase. Cada comando pede o valor, que está em **Project Settings > API**. Use a chave **anon** (ou "publishable"), **nunca a `service_role`**:
   ```powershell
   npx wrangler secret put SUPABASE_URL
   ```
   ```powershell
   npx wrangler secret put SUPABASE_PUBLISHABLE_KEY
   ```
   Esses valores ficam guardados no Cloudflare e valem para as próximas publicações.
5. Cadastre o endereço do site no passo 1.4 do Supabase. Os links de convite e de senha nova usam o **Site URL** de lá.

Para publicar uma versão nova, rode `npm run build` e `npx wrangler deploy`. Para voltar à anterior, use `npx wrangler rollback`. O endereço `workers.dev` é gratuito; um domínio próprio pode ser ligado depois no painel do Cloudflare.

**Limite a observar:** o plano gratuito dá 100 mil pedidos por dia, de sobra para a equipe, e 10 ms de processador por pedido, com tolerância para excessos ocasionais. Medido num computador, listar 900 joias gasta cerca de 7 ms com a API aquecida, mas o primeiro pedido depois de um tempo parado gasta bem mais. Se aparecer o erro **1102** no uso real, será preciso o plano pago do Workers ou outra hospedagem de Node para o `backend/`.

A página pede aos buscadores que não indexem o site (`noindex`), mas quem tiver o endereço vê a tela de login: a proteção dos dados é o login e as regras do banco.

## 3. Primeiro administrador

1. No Supabase, em **Authentication > Users > Add user**, crie a sua conta: por convite (**Send invitation**) ou direto com senha (**Create new user**).
2. Entre no app. Se foi por convite, abra o link do e-mail e crie a senha. O app mostra "Seu usuário ainda não tem acesso", o que é esperado.
3. No **SQL Editor**, execute, trocando o e-mail e o nome:
   ```sql
   insert into public.perfis (user_id, nome, papel)
   select id, 'Seu nome', 'administrador' from auth.users where email = 'seu-email@exemplo.com';
   ```
4. Recarregue o app. A partir daqui, as outras pessoas são incluídas pela tela **Equipe** do próprio app.

## 4. Conferência antes de liberar para a equipe

Faça uma vez, com o banco real ainda vazio:

- [ ] Entrar como administrador e cadastrar uma família de teste.
- [ ] Cadastrar uma joia, registrar uma entrada de 1 unidade e uma saída de 1 unidade.
- [ ] Desfazer as duas com **Estornar**, primeiro a saída e depois a entrada, e então arquivar a joia e desativar a família de teste. O histórico fica, como manda a regra.
- [ ] Enviar uma foto e ver que ela aparece no catálogo.
- [ ] Convidar um segundo e-mail com perfil Profissional e conferir que ele não vê custos nem a aba de Sugestão de compras.
- [ ] Em **Famílias e listas > Excel**, gerar um código de conexão, colar na planilha e clicar em **Dados > Atualizar tudo** (veja `docs/EXCEL.md`).
- [ ] Pedir "Esqueci minha senha" e conferir que o e-mail chega e o link abre a tela de senha nova.

Se você preferir não deixar nem esse teste no histórico, faça a conferência num projeto Supabase separado e depois apague esse projeto.

## 5. Backup

O plano gratuito do Supabase tem estes limites:
- **não oferece backup para baixar ou restaurar**;
- pausa o projeto após uma semana de pouca atividade. O uso diário costuma evitar isso. Se pausar, reative no painel;
- 500 MB de banco, 1 GB de fotos e 5 GB de tráfego por mês.

No plano gratuito, **a cópia abaixo é a única proteção contra perda de dados: faça toda semana.** No plano Pro, que faz cópias diárias guardadas por 7 dias, uma cópia mensal fora do Supabase basta.

1. **Banco:** com o PostgreSQL 17 instalado no computador, rode no PowerShell (a conexão está em **Project Settings > Database > Connection string**, e a senha é a do passo 1.1):
   ```powershell
   pg_dump "postgresql://postgres.SEU-PROJETO:SENHA@aws-0-sa-east-1.pooler.supabase.com:5432/postgres" --schema=public --schema=relatorios --schema=auth --schema=storage --data-only -f backup-AAAA-MM-DD.sql
   ```
   Para a estrutura, as próprias migrações em `backend/supabase/migrations/` já servem de cópia.
2. **Fotos:** em **Storage > fotos**, baixe a pasta. Ou guarde as fotos originais numa pasta do OneDrive ou do SharePoint.
3. **Excel:** a planilha atualizada guarda uma cópia de leitura do catálogo, do estoque e das movimentações. Ela ajuda a consultar, mas não substitui o backup do banco.

Guarde as cópias num lugar com acesso restrito: elas têm custos, fornecedores e os e-mails da equipe.

## 6. Recuperação

- **Lançamento errado:** use **Estornar** no histórico. Nada é apagado, e o estorno fica registrado com o autor.
- **Cadastro alterado por engano:** a tabela `auditoria` guarda o valor anterior de cada campo, com data e autor. O administrador consulta pelo **SQL Editor**: `select * from auditoria order by em desc limit 50;`
- **Pessoa sem acesso:** em **Equipe**, confira se ela está ativa. Se ela esqueceu a senha, é só usar "Esqueci minha senha" na tela de login.
- **Único administrador sem acesso** (saiu da empresa ou perdeu o e-mail): o banco não deixa desativar o último administrador pelo app. Se o acesso dele se perder, dê o perfil de administrador a outra pessoa pelo SQL Editor, com o comando do passo 3.3 trocando o e-mail.
- **Perda do banco:** crie um projeto novo, execute as migrações e importe o último `backup-….sql` com `psql`. Depois, atualize as variáveis do passo 2.2 se o endereço do Supabase mudar e gere novos códigos do Excel.

## 7. Manutenção

- **Mudança no banco:** sempre como uma migração nova em `backend/supabase/migrations/`, com o número seguinte. Nunca edite uma migração que já foi aplicada. Rode `npm test` antes de aplicar.
- **Mudança no site ou na API:** rode `npm test` e `npm run build`. Depois envie para o GitHub: a Vercel publica sozinha.
- **Mudança na planilha:** edite `excel/montar_planilha.ps1` e gere a planilha de novo (veja `docs/EXCEL.md`).
- **Erros:** a tela **Equipe** mostra os erros inesperados do app, com data, pessoa e tela.
- **Atualização de dependências:** a cada poucos meses, rode `npm outdated`, atualize com cuidado e rode os testes.
