-- =====================================================================
-- Dados FICTÍCIOS só para o ambiente local de desenvolvimento.
-- Nunca aplicar no Supabase. Nomes começam com "Exemplo" e o app mostra
-- a faixa "Ambiente de desenvolvimento" enquanto roda localmente.
--
-- Usuários de teste (senha de todos: teste-local-2026)
--   admin@teste.local         Administrador
--   gerencia@teste.local      Gerência
--   profissional@teste.local  Profissional
--   convidado@teste.local     conta convidada, ainda sem senha e sem perfil (testa o primeiro acesso)
-- =====================================================================
insert into auth.users (id, email, encrypted_password) values
  ('00000000-0000-4000-8000-000000000001', 'admin@teste.local',        crypt('teste-local-2026', gen_salt('bf'))),
  ('00000000-0000-4000-8000-000000000002', 'gerencia@teste.local',     crypt('teste-local-2026', gen_salt('bf'))),
  ('00000000-0000-4000-8000-000000000003', 'profissional@teste.local', crypt('teste-local-2026', gen_salt('bf'))),
  ('00000000-0000-4000-8000-000000000004', 'convidado@teste.local',    null);   -- convidado: sem senha nem perfil
insert into public.perfis (user_id, nome, papel) values
  ('00000000-0000-4000-8000-000000000001', 'Admin de Teste',        'administrador'),
  ('00000000-0000-4000-8000-000000000002', 'Gerência de Teste',     'gerencia'),
  ('00000000-0000-4000-8000-000000000003', 'Profissional de Teste', 'profissional');

-- Tudo abaixo é feito "como" o administrador de teste, para passar pelas mesmas regras do app.
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', false);

-- Famílias provisórias (exemplos do documento inicial; a lista definitiva virá do usuário).
insert into public.familias (nome, prefixo, campos_tecnicos) values
  ('Labret',  'LAB', '{comprimento_mm,espessura_mm,rosca,pedra_mm,cor}'),
  ('Argola',  'ARG', '{diametro_mm,espessura_mm,cor}'),
  ('Nostril', 'NOS', '{espessura_mm,pedra_mm,cor}'),
  ('Barbell', 'BAR', '{comprimento_mm,espessura_mm,rosca}');
insert into public.categorias (nome) values ('Orelha'), ('Nariz'), ('Boca'), ('Corpo');

create function pg_temp.modelo(p_nome text, p_prefixo text, p_categoria text, p_material text) returns uuid
language sql as $$
  insert into public.modelos (nome, familia_id, categoria_id, material_id)
  values (p_nome,
          (select id from public.familias where prefixo = p_prefixo),
          (select id from public.categorias where nome = p_categoria),
          (select id from public.materiais where nome = p_material))
  returning id
$$;

-- Cria uma variante e, se houver quantidade, lança a compra inicial.
create function pg_temp.variante(p_modelo uuid, p_comp numeric, p_esp numeric, p_diam numeric, p_rosca text,
                                 p_pedra numeric, p_cor text, p_preco numeric, p_minimo int, p_qtd int, p_custo numeric)
returns void language plpgsql as $$
declare v_id uuid;
begin
  insert into public.produtos (modelo_id, comprimento_mm, espessura_mm, diametro_mm, rosca, pedra_mm, cor, preco_venda, estoque_minimo)
  values (p_modelo, p_comp, p_esp, p_diam, p_rosca, p_pedra, p_cor, p_preco, p_minimo)
  returning id into v_id;
  if p_qtd > 0 then
    perform public.registrar_movimentacao(v_id, 'ENTRADA_COMPRA', p_qtd, gen_random_uuid(), p_custo);
  end if;
end $$;

do $$
declare m uuid;
begin
  m := pg_temp.modelo('Labret reto liso (exemplo)', 'LAB', 'Orelha', 'Titânio');
  perform pg_temp.variante(m, 6,  1.2, null, 'Interna', null, 'Prata', 89.90, 3, 10, 32.50);
  perform pg_temp.variante(m, 8,  1.2, null, 'Interna', null, 'Prata', 89.90, 3, 2,  32.50);
  perform pg_temp.variante(m, 10, 1.2, null, 'Interna', null, 'Prata', 94.90, 2, 0,  null);

  m := pg_temp.modelo('Labret com zircônia (exemplo)', 'LAB', 'Orelha', 'Titânio');
  perform pg_temp.variante(m, 6, 1.2, null, 'Interna', 2, 'Cristal', 119.90, 2, 6, 41.00);
  perform pg_temp.variante(m, 6, 1.2, null, 'Interna', 3, 'Cristal', 129.90, 2, 4, 45.00);

  m := pg_temp.modelo('Argola segmentada (exemplo)', 'ARG', 'Orelha', 'Titânio');
  perform pg_temp.variante(m, null, 1.2, 8,  null, null, 'Prata',   129.90, 2, 5, 48.00);
  perform pg_temp.variante(m, null, 1.2, 10, null, null, 'Dourada', 139.90, 2, 1, 52.00);

  m := pg_temp.modelo('Argola clicker (exemplo)', 'ARG', 'Nariz', 'Aço cirúrgico');
  perform pg_temp.variante(m, null, 1.0, 8, null, null, 'Prata', 59.90, 4, 12, 14.00);

  m := pg_temp.modelo('Nostril bolinha (exemplo)', 'NOS', 'Nariz', 'Aço cirúrgico');
  perform pg_temp.variante(m, null, 0.8, null, null, 2, 'Prata', 39.90, 5, 20, 6.50);

  m := pg_temp.modelo('Barbell reto (exemplo)', 'BAR', 'Boca', 'Titânio');
  perform pg_temp.variante(m, 14, 1.6, null, 'Interna', null, null, 99.90, 3, 3, 30.00);

  -- Cadastros incompletos, para testar as pendências:
  m := pg_temp.modelo('Barbell industrial (exemplo)', 'BAR', 'Orelha', 'Aço cirúrgico');
  perform pg_temp.variante(m, 38, 1.6, null, 'Externa', null, null, null, 0, 0, null);

  m := pg_temp.modelo('Labret flor (exemplo)', 'LAB', null, null);
  perform pg_temp.variante(m, null, null, null, null, null, null, null, 0, 0, null);
end $$;

insert into public.fornecedores (nome, prazo_reposicao_dias) values
  ('Fornecedor A (exemplo)', 15), ('Fornecedor B (exemplo)', 30);

-- Algumas saídas do profissional de teste, para o histórico ter lançamentos de mais de uma pessoa.
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000003', false);
select public.registrar_movimentacao(id, 'SAIDA_ATENDIMENTO', 1, gen_random_uuid())
  from public.produtos where codigo in ('ARG-0003', 'NOS-0001');

-- Histórico fictício com datas passadas, para a rotatividade e a sugestão de compras terem o que analisar.
-- Só neste banco descartável: o seed reescreve as datas, coisa que o histórico real nunca permite.
select public.registrar_movimentacao(p.id, 'SAIDA_ATENDIMENTO', 1, gen_random_uuid())
  from public.produtos p
  join (values ('NOS-0001', 16), ('ARG-0003', 6), ('ARG-0001', 3), ('LAB-0001', 2), ('BAR-0001', 2)) v(codigo, n) on v.codigo = p.codigo
  cross join lateral generate_series(1, v.n);
set session_replication_role = replica;
update public.movimentacoes mv set registrado_em = now() - interval '120 days'
  from public.produtos p where p.id = mv.produto_id and mv.tipo = 'ENTRADA_COMPRA' and p.codigo <> 'ARG-0002';
update public.movimentacoes mv
   set registrado_em = now() - make_interval(days => (110 - 108.0 * (x.rn - 1) / x.n)::int, hours => (x.rn % 7)::int)
  from (select id, row_number() over (partition by produto_id order by id) as rn,
               count(*) over (partition by produto_id) as n
          from public.movimentacoes where tipo = 'SAIDA_ATENDIMENTO') x
 where x.id = mv.id;
set session_replication_role = origin;

select set_config('request.jwt.claim.sub', '', false);
