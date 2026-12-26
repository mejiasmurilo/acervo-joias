-- Etapa 4: telas de estoque.
-- 1) Profissional passa a ver também os estornos feitos sobre os lançamentos dele.
-- 2) Registro de erros do app.

-- ---------------------------------------------------------------------
-- 1) Estornos visíveis para quem fez o lançamento original
-- Sem isso, uma saída estornada pelo Administrador continuaria aparecendo como válida no histórico
-- do profissional. A função evita que a regra consulte a própria tabela (recursão no RLS).
-- ---------------------------------------------------------------------
create function public.lancamento_meu(p_id bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.movimentacoes where id = p_id and responsavel_id = auth.uid())
$$;
revoke execute on function public.lancamento_meu(bigint) from public, anon;
grant execute on function public.lancamento_meu(bigint) to authenticated;

drop policy leitura on public.movimentacoes;
create policy leitura on public.movimentacoes for select to authenticated
  using ((select public.meu_papel()) in ('administrador', 'gerencia')
         or ((select public.meu_papel()) = 'profissional'
             and (responsavel_id = auth.uid() or (estorno_de is not null and public.lancamento_meu(estorno_de)))));

-- ---------------------------------------------------------------------
-- 2) Registro de erros do app
-- O app grava aqui as falhas inesperadas (rede, bugs, permissão negada). Recusas de regra de negócio,
-- como "estoque insuficiente", não entram: são respostas normais do sistema.
-- Só inserção: ninguém altera nem apaga, e só o Administrador lê.

create table public.erros_app (
  id          bigint generated always as identity primary key,
  usuario_id  uuid default auth.uid() references auth.users(id),
  ocorrido_em timestamptz not null default now(),
  tela        text check (length(tela) <= 200),
  codigo      text check (length(codigo) <= 20),
  mensagem    text not null check (length(mensagem) between 1 and 2000)
);
create index erros_app_ocorrido_idx on public.erros_app (ocorrido_em desc);

revoke all on public.erros_app from anon, authenticated;
grant insert (tela, codigo, mensagem) on public.erros_app to authenticated;
grant select on public.erros_app to authenticated;

alter table public.erros_app enable row level security;
create policy registra on public.erros_app for insert to authenticated
  with check ((select public.meu_papel()) is not null and usuario_id = auth.uid());
create policy leitura on public.erros_app for select to authenticated
  using ((select public.meu_papel()) = 'administrador');

create trigger erros_app_imutavel before update or delete on public.erros_app
  for each row execute function public.tg_bloquear_alteracao();
