-- Etapa 7: gestão da equipe pelo app e proteção do último administrador.
-- As contas de acesso são criadas no Supabase (Authentication > Users > Invite user); o app dá nome e perfil a elas.

-- Todas as contas de acesso, com o perfil de cada uma (nulo = ainda sem perfil). Só o Administrador.
-- security definer: auth.users não é exposto pela API; esta função é o único caminho até o e-mail das contas.
create function public.contas_de_acesso()
returns table (user_id uuid, email text, criada_em timestamptz, nome text, papel text, ativo boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if public.meu_papel() is distinct from 'administrador' then
    raise exception 'Só a administração gerencia a equipe' using errcode = '42501';
  end if;
  return query
    select u.id, u.email::text, u.created_at, p.nome, p.papel, p.ativo
    from auth.users u
    left join public.perfis p on p.user_id = u.id
    order by p.user_id is not null, p.nome, u.email;   -- contas sem perfil primeiro: são as que pedem ação
end $$;
revoke execute on function public.contas_de_acesso() from public, anon;
grant execute on function public.contas_de_acesso() to authenticated;

-- Nenhuma alteração pode deixar o sistema sem administrador ativo (ninguém mais conseguiria gerenciar a equipe).
-- security definer: a contagem não pode depender do que o RLS deixa quem alterou enxergar.
create function public.tg_manter_administrador() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.perfis where papel = 'administrador' and ativo) then
    raise exception 'O sistema precisa de pelo menos um administrador ativo. Dê o perfil de Administrador a outra pessoa antes de mudar este.';
  end if;
  return null;
end $$;
revoke execute on function public.tg_manter_administrador() from public, anon, authenticated;

create trigger perfis_manter_administrador after update on public.perfis
  for each statement execute function public.tg_manter_administrador();
