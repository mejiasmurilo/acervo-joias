-- =====================================================================
-- Etapa 2 — Estrutura de dados
-- Sistema de Catálogo e Gestão de Estoque de Joias para Piercing
-- Alvo: PostgreSQL 15+ no Supabase (usa auth.uid() e os papéis anon/authenticated).
--
-- Regras centrais garantidas pelo próprio banco (não pela tela):
--   * ID (codigo) gerado automaticamente por família, único, permanente, nunca reutilizado.
--   * Saldo nunca negativo e alterado só por registrar_movimentacao().
--   * Movimentações e auditoria nunca são alteradas nem apagadas.
--   * Custo visível só para Administrador e Gerência.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Perfis de acesso
-- ---------------------------------------------------------------------
create table public.perfis (
  user_id   uuid primary key references auth.users(id),
  nome      text not null check (length(trim(nome)) > 0),
  papel     text not null check (papel in ('administrador', 'gerencia', 'profissional')),
  ativo     boolean not null default true,
  criado_em timestamptz not null default now()
);

-- Papel do usuário logado; null = sem acesso. security definer para não depender do RLS de perfis.
create function public.meu_papel() returns text
language sql stable security definer set search_path = public as $$
  select papel from public.perfis where user_id = auth.uid() and ativo
$$;

-- ---------------------------------------------------------------------
-- Cadastros auxiliares
-- ---------------------------------------------------------------------
create table public.familias (
  id              smallint generated always as identity primary key,
  nome            text not null check (length(trim(nome)) > 0),
  prefixo         text not null unique check (prefixo ~ '^[A-Z]{3}$'),
  -- Campos técnicos que se aplicam à família; só eles contam como pendência de cadastro.
  campos_tecnicos text[] not null default '{}' check (
    campos_tecnicos <@ array['comprimento_mm', 'espessura_mm', 'diametro_mm', 'rosca', 'pedra_mm', 'cor']::text[]
  ),
  proximo_numero  integer not null default 1 check (proximo_numero >= 1),
  ativo           boolean not null default true,
  criado_em       timestamptz not null default now()
);
create unique index familias_nome_uk on public.familias (lower(nome));

create table public.categorias (
  id    smallint generated always as identity primary key,
  nome  text not null check (length(trim(nome)) > 0),
  ativo boolean not null default true
);
create unique index categorias_nome_uk on public.categorias (lower(nome));

create table public.materiais (
  id    smallint generated always as identity primary key,
  nome  text not null check (length(trim(nome)) > 0),
  ativo boolean not null default true
);
create unique index materiais_nome_uk on public.materiais (lower(nome));
insert into public.materiais (nome) values ('Titânio'), ('Aço cirúrgico');

create table public.fornecedores (
  id                   smallint generated always as identity primary key,
  nome                 text not null check (length(trim(nome)) > 0),
  prazo_reposicao_dias integer check (prazo_reposicao_dias >= 0),
  contato              text,
  observacoes          text,
  ativo                boolean not null default true
);

-- ---------------------------------------------------------------------
-- Catálogo: modelo (o que aparece no cartão) e produto (variante com ID e estoque)
-- ---------------------------------------------------------------------
create table public.modelos (
  id           uuid primary key default gen_random_uuid(),
  nome         text not null check (length(trim(nome)) > 0),
  familia_id   smallint not null references public.familias(id),
  categoria_id smallint references public.categorias(id),
  material_id  smallint references public.materiais(id),
  foto_path    text,
  observacoes  text,
  criado_em    timestamptz not null default now(),
  criado_por   uuid default auth.uid()
);
create index modelos_familia_idx on public.modelos (familia_id);

create table public.produtos (
  id                   uuid primary key default gen_random_uuid(),
  codigo               text not null unique,            -- ex.: LAB-0001, gerado por trigger
  modelo_id            uuid not null references public.modelos(id),
  comprimento_mm       numeric(6,2) check (comprimento_mm > 0),
  espessura_mm         numeric(5,2) check (espessura_mm > 0),
  diametro_mm          numeric(6,2) check (diametro_mm > 0),
  rosca                text,
  pedra_mm             numeric(5,2) check (pedra_mm > 0),
  cor                  text,
  preco_venda          numeric(10,2) check (preco_venda >= 0),
  estoque_minimo       integer not null default 0 check (estoque_minimo >= 0),
  saldo                integer not null default 0 check (saldo >= 0),
  prazo_reposicao_dias integer check (prazo_reposicao_dias >= 0),  -- sobrepõe o prazo do fornecedor
  foto_path            text,                                       -- vazio = usa a foto do modelo
  status               text not null default 'ativo' check (status in ('ativo', 'descontinuado', 'arquivado')),
  observacoes          text,
  criado_em            timestamptz not null default now(),
  criado_por           uuid default auth.uid()
);
create index produtos_modelo_idx on public.produtos (modelo_id);

-- Custo separado do produto para que o RLS o esconda do perfil Profissional.
create table public.produto_custos (
  produto_id    uuid primary key references public.produtos(id),
  custo_medio   numeric(12,4) check (custo_medio >= 0),   -- custo médio ponderado móvel
  ultimo_custo  numeric(10,2) check (ultimo_custo >= 0),
  atualizado_em timestamptz not null default now()
);

-- Gera o ID na criação: o contador da família é travado e só avança, então nenhum número se repete.
create function public.tg_produtos_gerar_codigo() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_prefixo text;
  v_numero  integer;
begin
  update public.familias f
     set proximo_numero = f.proximo_numero + 1
    from public.modelos m
   where m.id = new.modelo_id and f.id = m.familia_id and f.ativo
  returning f.prefixo, f.proximo_numero - 1 into v_prefixo, v_numero;

  if v_prefixo is null then
    raise exception 'Modelo não encontrado ou família inativa';
  end if;

  new.codigo := v_prefixo || '-' || lpad(v_numero::text, greatest(4, length(v_numero::text)), '0');
  new.saldo  := 0;  -- saldo nasce zerado; só muda por movimentação
  return new;
end $$;

create trigger produtos_gerar_codigo before insert on public.produtos
  for each row execute function public.tg_produtos_gerar_codigo();

create function public.tg_produtos_criar_custo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.produto_custos (produto_id) values (new.id);
  return null;
end $$;

create trigger produtos_criar_custo after insert on public.produtos
  for each row execute function public.tg_produtos_criar_custo();

create function public.tg_produtos_proteger() returns trigger
language plpgsql as $$
begin
  if new.codigo is distinct from old.codigo then
    raise exception 'O ID % é permanente e não pode ser alterado', old.codigo;
  end if;
  if new.saldo is distinct from old.saldo
     and coalesce(current_setting('app.movimentacao', true), '') <> 'on' then
    raise exception 'O saldo só pode mudar por uma movimentação de estoque';
  end if;
  return new;
end $$;

create trigger produtos_proteger before update on public.produtos
  for each row execute function public.tg_produtos_proteger();

create function public.tg_familias_proteger() returns trigger
language plpgsql as $$
begin
  if new.proximo_numero < old.proximo_numero then
    raise exception 'O contador de IDs da família só pode avançar';
  end if;
  if new.prefixo <> old.prefixo and old.proximo_numero > 1 then
    raise exception 'O prefixo % já gerou IDs e não pode ser alterado', old.prefixo;
  end if;
  return new;
end $$;

create trigger familias_proteger before update on public.familias
  for each row execute function public.tg_familias_proteger();

-- Primeiro cadastro (nome + família): cria o modelo e a primeira variante, que já recebe o ID.
create function public.cadastrar_joia(p_nome text, p_familia_id smallint) returns public.produtos
language sql security invoker set search_path = public as $$
  with m as (
    insert into public.modelos (nome, familia_id) values (p_nome, p_familia_id) returning id
  )
  insert into public.produtos (modelo_id) select id from m returning *
$$;

-- Catálogo com as pendências de cadastro (cadastro incompleto ≠ disponível para venda).
-- O custo não entra aqui para a visão valer igual para todos os perfis.
create view public.v_produtos with (security_invoker = true) as
select
  p.id, p.codigo, p.modelo_id, m.nome, f.nome as familia, f.prefixo,
  c.nome as categoria, mt.nome as material,
  p.comprimento_mm, p.espessura_mm, p.diametro_mm, p.rosca, p.pedra_mm, p.cor,
  p.preco_venda, p.saldo, p.estoque_minimo, p.status,
  coalesce(p.foto_path, m.foto_path) as foto_path,
  p.criado_em,
  array_remove(array[
      case when m.categoria_id is null then 'categoria' end,
      case when m.material_id is null then 'material' end
    ], null)
  -- Rosca e pedra valem "quando aplicável" (labret liso não tem pedra): aparecem no cadastro, mas não são cobradas.
  || array(select campo from unnest(f.campos_tecnicos) campo
           where campo not in ('rosca', 'pedra_mm') and to_jsonb(p) ->> campo is null)
  || array_remove(array[
      case when p.preco_venda is null then 'preco_venda' end,
      case when coalesce(p.foto_path, m.foto_path) is null then 'foto' end
    ], null) as campos_pendentes
from public.produtos p
join public.modelos m on m.id = p.modelo_id
join public.familias f on f.id = m.familia_id
left join public.categorias c on c.id = m.categoria_id
left join public.materiais mt on mt.id = m.material_id;

-- ---------------------------------------------------------------------
-- Movimentações
-- ---------------------------------------------------------------------
create table public.tipos_movimentacao (
  codigo   text primary key,
  nome     text not null,
  sinal    smallint not null check (sinal in (-1, 0, 1)),  -- 0: ajuste usa o sinal informado; estorno inverte o original
  natureza text not null check (natureza in ('comercial', 'administrativa')),
  papeis   text[] not null                                -- perfis que podem registrar
);
insert into public.tipos_movimentacao values
  ('ENTRADA_COMPRA',       'Entrada por compra',           1, 'comercial',      '{administrador}'),
  ('SAIDA_ATENDIMENTO',    'Saída por atendimento/venda', -1, 'comercial',      '{administrador,profissional}'),
  ('DEVOLUCAO_FORNECEDOR', 'Devolução ao fornecedor',     -1, 'administrativa', '{administrador}'),
  ('AJUSTE_INVENTARIO',    'Ajuste de inventário',         0, 'administrativa', '{administrador}'),
  ('PERDA',                'Perda',                       -1, 'administrativa', '{administrador}'),
  ('DESCARTE',             'Descarte',                    -1, 'administrativa', '{administrador}'),
  ('ESTORNO',              'Estorno de lançamento',        0, 'administrativa', '{administrador}');

create table public.movimentacoes (
  id                 bigint generated always as identity primary key,
  produto_id         uuid not null references public.produtos(id),
  tipo               text not null references public.tipos_movimentacao(codigo),
  quantidade         integer not null check (quantidade > 0),
  delta              integer not null check (abs(delta) = quantidade),   -- efeito com sinal no saldo
  saldo_apos         integer not null check (saldo_apos >= 0),
  preco_unitario     numeric(10,2) check (preco_unitario >= 0),          -- preço praticado (saídas)
  fornecedor_id      smallint references public.fornecedores(id),
  estorno_de         bigint unique references public.movimentacoes(id),  -- unique: estorna uma vez só
  responsavel_id     uuid not null references auth.users(id),
  registrado_em      timestamptz not null default now(),
  observacoes        text,
  chave_idempotencia uuid not null unique                                -- evita lançamento duplicado
);
create index movimentacoes_produto_idx on public.movimentacoes (produto_id, registrado_em);
create index movimentacoes_responsavel_idx on public.movimentacoes (responsavel_id, registrado_em);

-- Custo de cada movimentação: compra = custo pago; saídas/ajustes = custo médio do momento.
create table public.movimentacao_custos (
  movimentacao_id bigint primary key references public.movimentacoes(id),
  custo_unitario  numeric(12,4) not null check (custo_unitario >= 0)
);

-- Única porta de entrada para alterar estoque.
create function public.registrar_movimentacao(
  p_produto_id     uuid,
  p_tipo           text,
  p_quantidade     integer,
  p_chave          uuid,
  p_custo_unitario numeric  default null,
  p_preco_unitario numeric  default null,
  p_fornecedor_id  smallint default null,
  p_estorno_de     bigint   default null,
  p_observacoes    text     default null
) returns public.movimentacoes
language plpgsql security definer set search_path = public as $$
declare
  v_uid        uuid := auth.uid();
  v_papel      text := public.meu_papel();
  v_tipo       public.tipos_movimentacao;
  v_produto    public.produtos;
  v_original   public.movimentacoes;
  v_mov        public.movimentacoes;
  v_delta      integer;
  v_preco      numeric;
  v_fornecedor smallint;
  v_custo      numeric;
  v_medio      numeric;
begin
  if v_papel is null then
    raise exception 'Usuário sem perfil ativo' using errcode = '42501';
  end if;
  if p_chave is null then
    raise exception 'Chave de idempotência obrigatória';
  end if;

  select * into v_tipo from public.tipos_movimentacao where codigo = p_tipo;
  if not found then
    raise exception 'Tipo de movimentação inválido: %', p_tipo;
  end if;
  if not v_papel = any (v_tipo.papeis) then
    raise exception 'O perfil % não pode registrar %', v_papel, v_tipo.nome using errcode = '42501';
  end if;

  -- Trava a linha do produto: lançamentos simultâneos do mesmo produto entram em fila aqui,
  -- e cada um vê o saldo já atualizado pelo anterior.
  select * into v_produto from public.produtos where id = p_produto_id for update;
  if not found then
    raise exception 'Produto não encontrado';
  end if;

  -- Reenvio da mesma operação (toque duplo, conexão instável): devolve o lançamento já feito.
  select * into v_mov from public.movimentacoes where chave_idempotencia = p_chave;
  if found then
    if v_mov.responsavel_id <> v_uid or v_mov.produto_id <> p_produto_id then
      raise exception 'Chave de idempotência já usada em outra operação';
    end if;
    return v_mov;
  end if;

  if v_produto.status = 'arquivado' then
    raise exception 'O produto % está arquivado', v_produto.codigo;
  end if;

  if p_tipo = 'ESTORNO' then
    select * into v_original from public.movimentacoes where id = p_estorno_de;
    if not found or v_original.produto_id <> p_produto_id then
      raise exception 'Lançamento original não encontrado para este produto';
    end if;
    if v_original.tipo = 'ESTORNO' then
      raise exception 'Um estorno não pode ser estornado';
    end if;
    if exists (select 1 from public.movimentacoes where estorno_de = v_original.id) then
      raise exception 'O lançamento % já foi estornado', v_original.id;
    end if;
    v_delta      := -v_original.delta;
    v_preco      := v_original.preco_unitario;  -- o estorno de uma venda anula o faturamento dela
    v_fornecedor := v_original.fornecedor_id;
  elsif p_estorno_de is not null then
    raise exception 'Somente estornos referenciam outro lançamento';
  elsif v_tipo.sinal = 0 then
    if coalesce(p_quantidade, 0) = 0 then
      raise exception 'Informe a diferença do ajuste (positiva ou negativa)';
    end if;
    v_delta := p_quantidade;
  else
    if coalesce(p_quantidade, 0) <= 0 then
      raise exception 'A quantidade deve ser maior que zero';
    end if;
    v_delta := v_tipo.sinal * p_quantidade;
  end if;

  if v_produto.saldo + v_delta < 0 then
    raise exception 'Estoque insuficiente para %: saldo atual %, solicitado %',
      v_produto.codigo, v_produto.saldo, abs(v_delta);
  end if;

  if p_tipo = 'SAIDA_ATENDIMENTO' then
    v_preco := coalesce(p_preco_unitario, v_produto.preco_venda);
    if v_preco is null then
      raise exception 'O produto % não tem preço de venda: informe o preço praticado', v_produto.codigo;
    end if;
  end if;
  if p_tipo in ('ENTRADA_COMPRA', 'DEVOLUCAO_FORNECEDOR') then
    v_fornecedor := p_fornecedor_id;
  end if;

  select custo_medio into v_medio from public.produto_custos where produto_id = p_produto_id for update;

  if p_tipo = 'ENTRADA_COMPRA' then
    if p_custo_unitario is null or p_custo_unitario < 0 then
      raise exception 'Informe o custo unitário da compra';
    end if;
    v_custo := p_custo_unitario;
    v_medio := case
      when v_produto.saldo = 0 or v_medio is null then p_custo_unitario
      else (v_produto.saldo * v_medio + v_delta * p_custo_unitario) / (v_produto.saldo + v_delta)
    end;
  elsif p_tipo = 'ESTORNO' then
    -- shortcut: o estorno não recalcula o custo médio; refazer a média se estornos de compra ficarem frequentes.
    select custo_unitario into v_custo from public.movimentacao_custos where movimentacao_id = v_original.id;
  else
    v_custo := v_medio;
  end if;

  -- Sinaliza para os triggers que esta alteração de saldo é legítima (vale só nesta transação).
  perform set_config('app.movimentacao', 'on', true);

  update public.produtos set saldo = saldo + v_delta where id = p_produto_id;

  if p_tipo = 'ENTRADA_COMPRA' then
    update public.produto_custos
       set custo_medio = v_medio, ultimo_custo = p_custo_unitario, atualizado_em = now()
     where produto_id = p_produto_id;
  end if;

  insert into public.movimentacoes (
    produto_id, tipo, quantidade, delta, saldo_apos, preco_unitario, fornecedor_id,
    estorno_de, responsavel_id, observacoes, chave_idempotencia
  ) values (
    p_produto_id, p_tipo, abs(v_delta), v_delta, v_produto.saldo + v_delta, v_preco, v_fornecedor,
    case when p_tipo = 'ESTORNO' then p_estorno_de end, v_uid, nullif(trim(p_observacoes), ''), p_chave
  ) returning * into v_mov;

  if v_custo is not null then
    insert into public.movimentacao_custos values (v_mov.id, v_custo);
  end if;

  perform set_config('app.movimentacao', 'off', true);
  return v_mov;
end $$;

-- ---------------------------------------------------------------------
-- Auditoria de cadastros
-- ---------------------------------------------------------------------
create table public.auditoria (
  id          bigint generated always as identity primary key,
  tabela      text not null,
  registro_id text not null,
  acao        text not null,
  antes       jsonb,
  depois      jsonb,
  usuario_id  uuid,
  em          timestamptz not null default now()
);
create index auditoria_registro_idx on public.auditoria (tabela, registro_id);

create function public.tg_auditoria() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_antes  jsonb;
  v_depois jsonb := to_jsonb(new);
begin
  -- Saldo e custo médio alterados por movimentação já ficam no histórico de movimentações.
  if current_setting('app.movimentacao', true) = 'on' then
    return null;
  end if;
  if tg_op = 'UPDATE' then
    v_antes := to_jsonb(old);
    if (v_antes - 'proximo_numero') = (v_depois - 'proximo_numero') then
      return null;  -- só o contador de IDs avançou
    end if;
  end if;
  insert into public.auditoria (tabela, registro_id, acao, antes, depois, usuario_id)
  values (tg_table_name,
          coalesce(v_depois ->> 'id', v_depois ->> 'user_id', v_depois ->> 'produto_id'),
          tg_op, v_antes, v_depois, auth.uid());
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['perfis', 'familias', 'categorias', 'materiais', 'fornecedores',
                           'modelos', 'produtos', 'produto_custos'] loop
    execute format('create trigger %I after insert or update on public.%I
                    for each row execute function public.tg_auditoria()', t || '_auditoria', t);
  end loop;
end $$;

-- Histórico permanente: nem o dono do banco altera ou apaga.
create function public.tg_bloquear_alteracao() returns trigger
language plpgsql as $$
begin
  raise exception 'Registros de % são permanentes; corrija com um estorno', tg_table_name;
end $$;

do $$
declare t text;
begin
  foreach t in array array['movimentacoes', 'movimentacao_custos', 'auditoria'] loop
    execute format('create trigger %I before update or delete on public.%I
                    for each row execute function public.tg_bloquear_alteracao()', t || '_imutavel', t);
    execute format('create trigger %I before truncate on public.%I
                    for each statement execute function public.tg_bloquear_alteracao()', t || '_sem_truncate', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Permissões
-- O Supabase concede tudo a anon/authenticated por padrão: fechamos tudo e liberamos o necessário.
-- Nenhum perfil recebe DELETE: produtos e cadastros são arquivados/desativados.
-- ---------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant select on public.perfis, public.familias, public.categorias, public.materiais, public.fornecedores,
                public.modelos, public.produtos, public.produto_custos, public.tipos_movimentacao,
                public.movimentacoes, public.movimentacao_custos, public.auditoria, public.v_produtos
  to authenticated;

-- Colunas permitidas: ID, saldo, contador e autoria nunca são gravados pelo cliente.
grant insert (user_id, nome, papel, ativo), update (nome, papel, ativo) on public.perfis to authenticated;
grant insert (nome, prefixo, campos_tecnicos, ativo), update (nome, prefixo, campos_tecnicos, ativo)
  on public.familias to authenticated;
grant insert (nome, ativo), update (nome, ativo) on public.categorias, public.materiais to authenticated;
grant insert (nome, prazo_reposicao_dias, contato, observacoes, ativo),
      update (nome, prazo_reposicao_dias, contato, observacoes, ativo) on public.fornecedores to authenticated;
grant insert (nome, familia_id, categoria_id, material_id, foto_path, observacoes),
      update (nome, familia_id, categoria_id, material_id, foto_path, observacoes) on public.modelos to authenticated;
grant insert (modelo_id, comprimento_mm, espessura_mm, diametro_mm, rosca, pedra_mm, cor, preco_venda,
              estoque_minimo, prazo_reposicao_dias, foto_path, status, observacoes),
      update (modelo_id, comprimento_mm, espessura_mm, diametro_mm, rosca, pedra_mm, cor, preco_venda,
              estoque_minimo, prazo_reposicao_dias, foto_path, status, observacoes)
  on public.produtos to authenticated;
grant update (custo_medio) on public.produto_custos to authenticated;

grant execute on function public.meu_papel() to authenticated;
grant execute on function public.cadastrar_joia(text, smallint) to authenticated;
grant execute on function public.registrar_movimentacao(uuid, text, integer, uuid, numeric, numeric, smallint, bigint, text)
  to authenticated;

-- ---------------------------------------------------------------------
-- Regras de acesso por linha (RLS)
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['perfis', 'familias', 'categorias', 'materiais', 'fornecedores', 'modelos',
                           'produtos', 'produto_custos', 'tipos_movimentacao', 'movimentacoes',
                           'movimentacao_custos', 'auditoria'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;

  -- Leitura para qualquer perfil ativo
  foreach t in array array['familias', 'categorias', 'materiais', 'modelos', 'produtos', 'tipos_movimentacao'] loop
    execute format('create policy leitura on public.%I for select to authenticated
                    using ((select public.meu_papel()) is not null)', t);
  end loop;

  -- Leitura só para Administrador e Gerência (dados administrativos)
  foreach t in array array['fornecedores', 'produto_custos', 'movimentacao_custos'] loop
    execute format('create policy leitura on public.%I for select to authenticated
                    using ((select public.meu_papel()) in (''administrador'', ''gerencia''))', t);
  end loop;

  -- Escrita de cadastros: Administrador
  foreach t in array array['perfis', 'familias', 'categorias', 'materiais', 'fornecedores', 'modelos', 'produtos'] loop
    execute format('create policy admin_insere on public.%I for insert to authenticated
                    with check ((select public.meu_papel()) = ''administrador'')', t);
  end loop;
  foreach t in array array['perfis', 'familias', 'categorias', 'materiais', 'fornecedores', 'modelos',
                           'produtos', 'produto_custos'] loop
    execute format('create policy admin_altera on public.%I for update to authenticated
                    using ((select public.meu_papel()) = ''administrador'')
                    with check ((select public.meu_papel()) = ''administrador'')', t);
  end loop;
end $$;

create policy leitura on public.perfis for select to authenticated
  using (user_id = auth.uid() or (select public.meu_papel()) in ('administrador', 'gerencia'));

-- Profissional vê só as próprias movimentações.
create policy leitura on public.movimentacoes for select to authenticated
  using ((select public.meu_papel()) in ('administrador', 'gerencia')
         or ((select public.meu_papel()) = 'profissional' and responsavel_id = auth.uid()));

create policy leitura on public.auditoria for select to authenticated
  using ((select public.meu_papel()) = 'administrador');
