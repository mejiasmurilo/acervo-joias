-- Etapa 5: leitura do Excel (Power Query) pela API do Supabase.
-- O Excel não faz login: envia um código de conexão gerado pelo Administrador, só de leitura e revogável.
-- A lógica dos relatórios fica em views no esquema "relatorios", que a API não expõe; a Etapa 6 reaproveita.

create schema relatorios;
revoke all on schema relatorios from public;

-- ---------- Auxiliares de formatação (iguais às do app) ----------
create function relatorios.mm(n numeric) returns text language sql immutable as $$
  select replace(trim_scale(n)::text, '.', ',')
$$;

create function relatorios.medida(p public.produtos) returns text language sql immutable as $$
  select case
    when p.espessura_mm is not null and coalesce(p.comprimento_mm, p.diametro_mm) is not null
      then relatorios.mm(p.espessura_mm) || ' × ' || relatorios.mm(coalesce(p.comprimento_mm, p.diametro_mm)) || ' mm'
    when coalesce(p.comprimento_mm, p.diametro_mm) is not null
      then relatorios.mm(coalesce(p.comprimento_mm, p.diametro_mm)) || ' mm'
    when p.espessura_mm is not null then relatorios.mm(p.espessura_mm) || ' mm'
    when p.pedra_mm is not null then 'pedra ' || relatorios.mm(p.pedra_mm) || ' mm'
  end
$$;

create function relatorios.situacao(saldo integer, minimo integer) returns text language sql immutable as $$
  select case when saldo = 0 then 'Esgotado'
              when minimo > 0 and saldo <= minimo then 'Estoque baixo'
              else 'Disponível' end
$$;

create function relatorios.nome_campo(campo text) returns text language sql immutable as $$
  select case campo
    when 'categoria' then 'Categoria' when 'material' then 'Material'
    when 'comprimento_mm' then 'Comprimento' when 'espessura_mm' then 'Espessura'
    when 'diametro_mm' then 'Diâmetro' when 'rosca' then 'Rosca' when 'pedra_mm' then 'Pedra'
    when 'cor' then 'Cor' when 'preco_venda' then 'Preço' when 'foto' then 'Foto'
    else campo end
$$;

-- Horário de Brasília: o Excel recebe data e hora já locais.
create function relatorios.local(t timestamptz) returns timestamp language sql immutable as $$
  select t at time zone 'America/Sao_Paulo'
$$;

-- ---------- Views dos relatórios ----------
create view relatorios.catalogo as
select p.codigo, m.nome as modelo, f.nome as familia, c.nome as categoria, mt.nome as material,
       relatorios.medida(p) as medida_principal,
       p.comprimento_mm, p.espessura_mm, p.diametro_mm, p.rosca, p.pedra_mm, p.cor,
       p.preco_venda, p.saldo, p.estoque_minimo, initcap(p.status) as status,
       relatorios.situacao(p.saldo, p.estoque_minimo) as situacao,
       case when v.foto_path is null then 'Não' else 'Sim' end as tem_foto,
       (select string_agg(relatorios.nome_campo(x), ', ') from unnest(v.campos_pendentes) x) as pendencias,
       relatorios.local(p.criado_em)::date as cadastrado_em,
       p.observacoes
from public.produtos p
join public.v_produtos v on v.id = p.id
join public.modelos m on m.id = p.modelo_id
join public.familias f on f.id = m.familia_id
left join public.categorias c on c.id = m.categoria_id
left join public.materiais mt on mt.id = m.material_id
where p.status <> 'arquivado';

-- Uma linha por lançamento. "estornado" marca o original; o estorno aparece como lançamento próprio.
-- Vendas, faturamento e compras ignoram lançamentos estornados, para não contar duas vezes.
create view relatorios.movimentacoes as
select mv.id as lancamento,
       relatorios.local(mv.registrado_em) as data_hora,
       relatorios.local(mv.registrado_em)::date as data,
       date_trunc('month', relatorios.local(mv.registrado_em))::date as mes,
       p.codigo, m.nome as modelo, p.codigo || ' · ' || m.nome as produto,
       f.nome as familia, mt.nome as material, relatorios.medida(p) as medida_principal,
       t.nome as tipo, mv.tipo as tipo_codigo, initcap(t.natureza) as natureza,
       mv.quantidade, mv.delta, mv.saldo_apos, mv.preco_unitario, mc.custo_unitario,
       fo.nome as fornecedor, pe.nome as responsavel,
       case when e.id is null then 'Não' else 'Sim' end as estornado,
       mv.estorno_de,
       case when mv.tipo = 'SAIDA_ATENDIMENTO' and e.id is null then mv.quantidade else 0 end as unidades_vendidas,
       case when mv.tipo = 'SAIDA_ATENDIMENTO' and e.id is null
            then round(mv.quantidade * coalesce(mv.preco_unitario, 0), 2) else 0 end as faturamento,
       case when mv.tipo = 'SAIDA_ATENDIMENTO' and e.id is null
            then round(mv.quantidade * coalesce(mc.custo_unitario, 0), 2) else 0 end as custo_das_vendas,
       case when mv.tipo = 'ENTRADA_COMPRA' and e.id is null then mv.quantidade else 0 end as unidades_compradas,
       case when mv.tipo = 'ENTRADA_COMPRA' and e.id is null
            then round(mv.quantidade * mc.custo_unitario, 2) else 0 end as valor_comprado,
       mv.observacoes
from public.movimentacoes mv
join public.produtos p on p.id = mv.produto_id
join public.modelos m on m.id = p.modelo_id
join public.familias f on f.id = m.familia_id
left join public.materiais mt on mt.id = m.material_id
join public.tipos_movimentacao t on t.codigo = mv.tipo
left join public.movimentacao_custos mc on mc.movimentacao_id = mv.id
left join public.fornecedores fo on fo.id = mv.fornecedor_id
left join public.perfis pe on pe.user_id = mv.responsavel_id
left join public.movimentacoes e on e.estorno_de = mv.id;

create view relatorios.estoque as
select p.codigo, m.nome as modelo, f.nome as familia, mt.nome as material, relatorios.medida(p) as medida_principal,
       initcap(p.status) as status, p.saldo, p.estoque_minimo,
       relatorios.situacao(p.saldo, p.estoque_minimo) as situacao,
       round(pc.custo_medio, 2) as custo_medio, p.preco_venda,
       round(p.saldo * pc.custo_medio, 2) as valor_investido,
       round(p.saldo * p.preco_venda, 2) as valor_potencial,
       u.primeira_entrada, u.ultima_compra, u.ultima_venda,
       -- Sem venda: conta desde a primeira entrada, para medir o tempo de exposição.
       relatorios.local(now())::date - coalesce(u.ultima_venda, u.primeira_entrada) as dias_sem_venda
from public.produtos p
join public.modelos m on m.id = p.modelo_id
join public.familias f on f.id = m.familia_id
left join public.materiais mt on mt.id = m.material_id
left join public.produto_custos pc on pc.produto_id = p.id
left join (
  select x.codigo,
         min(x.data) filter (where x.delta > 0) as primeira_entrada,
         max(x.data) filter (where x.unidades_compradas > 0) as ultima_compra,
         max(x.data) filter (where x.unidades_vendidas > 0) as ultima_venda
  from relatorios.movimentacoes x group by x.codigo
) u on u.codigo = p.codigo
where p.status <> 'arquivado';

-- Um mês por linha, do primeiro lançamento até hoje, inclusive os meses sem movimento.
create view relatorios.resumo_mensal as
with meses as (
  select generate_series(min(mes), date_trunc('month', relatorios.local(now()))::date, interval '1 month')::date as mes
  from relatorios.movimentacoes
), por_mes as (
  select mes, sum(unidades_vendidas) as unidades_vendidas, sum(faturamento) as faturamento,
         sum(custo_das_vendas) as custo_das_vendas, sum(unidades_compradas) as unidades_compradas,
         sum(valor_comprado) as valor_comprado, sum(delta) as variacao
  from relatorios.movimentacoes group by mes
)
select meses.mes,
       coalesce(unidades_vendidas, 0) as unidades_vendidas, coalesce(faturamento, 0) as faturamento,
       coalesce(custo_das_vendas, 0) as custo_das_vendas,
       coalesce(unidades_compradas, 0) as unidades_compradas, coalesce(valor_comprado, 0) as valor_comprado,
       -- O saldo só muda por lançamentos, então a soma acumulada é o estoque no fim de cada mês.
       sum(coalesce(variacao, 0)) over (order by meses.mes) as unidades_em_estoque
from meses left join por_mes using (mes);

create view relatorios.familias as
select f.nome, f.prefixo, f.prefixo || '-' || lpad(f.proximo_numero::text, 4, '0') as proximo_id,
       (select string_agg(relatorios.nome_campo(x), ', ') from unnest(f.campos_tecnicos) x) as campos_tecnicos,
       (select count(*) from public.produtos p join public.modelos m on m.id = p.modelo_id
         where m.familia_id = f.id and p.status <> 'arquivado') as joias,
       case when f.ativo then 'Sim' else 'Não' end as ativo
from public.familias f;

create view relatorios.categorias as
select nome, case when ativo then 'Sim' else 'Não' end as ativo from public.categorias;

create view relatorios.materiais as
select nome, case when ativo then 'Sim' else 'Não' end as ativo from public.materiais;

create view relatorios.fornecedores as
select nome, prazo_reposicao_dias, contato, case when ativo then 'Sim' else 'Não' end as ativo
from public.fornecedores;

create view relatorios.tipos as
select nome, initcap(natureza) as natureza,
       case sinal when 1 then 'Soma ao estoque' when -1 then 'Tira do estoque' else 'Soma ou tira' end as efeito,
       (select string_agg(case x when 'administrador' then 'Administrador' when 'gerencia' then 'Gerência'
                                 else 'Profissional' end, ', ') from unnest(papeis) x) as quem_registra
from public.tipos_movimentacao;

create view relatorios.profissionais as
select nome, case papel when 'administrador' then 'Administrador' when 'gerencia' then 'Gerência'
                        else 'Profissional' end as perfil,
       case when ativo then 'Sim' else 'Não' end as ativo
from public.perfis;

-- ---------- Códigos de conexão do Excel ----------
create table public.chaves_excel (
  id          smallint generated always as identity primary key,
  descricao   text not null check (length(trim(descricao)) between 1 and 80),
  hash        bytea not null unique,   -- só o SHA-256: o código em si aparece uma única vez, ao ser gerado
  final       text not null,           -- últimos 4 caracteres, para reconhecer o código
  criada_por  uuid not null references auth.users(id),
  criada_em   timestamptz not null default now(),
  ultimo_uso  timestamptz,
  revogada_em timestamptz
);
revoke all on public.chaves_excel from anon, authenticated;
grant select (id, descricao, final, criada_em, ultimo_uso, revogada_em) on public.chaves_excel to authenticated;
alter table public.chaves_excel enable row level security;
create policy leitura on public.chaves_excel for select to authenticated
  using ((select public.meu_papel()) = 'administrador');
create trigger chaves_excel_permanentes before delete on public.chaves_excel
  for each row execute function public.tg_bloquear_alteracao();

create function public.gerar_chave_excel(p_descricao text) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  -- Dois UUID v4 (gerador criptográfico do PostgreSQL): 244 bits aleatórios.
  v_chave text := 'xl_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if public.meu_papel() is distinct from 'administrador' then
    raise exception 'Só o administrador gera códigos de conexão do Excel' using errcode = '42501';
  end if;
  insert into public.chaves_excel (descricao, hash, final, criada_por)
  values (trim(p_descricao), sha256(convert_to(v_chave, 'UTF8')), right(v_chave, 4), auth.uid());
  return v_chave;
end $$;

create function public.revogar_chave_excel(p_id smallint) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if public.meu_papel() is distinct from 'administrador' then
    raise exception 'Só o administrador revoga códigos de conexão do Excel' using errcode = '42501';
  end if;
  update public.chaves_excel set revogada_em = now() where id = p_id and revogada_em is null;
end $$;

-- Única porta de entrada do Excel: confere o código e devolve um conjunto de dados em JSON.
create function public.excel_dados(p_chave text, p_conjunto text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_id    smallint;
  v_dados jsonb;
begin
  update public.chaves_excel set ultimo_uso = now()
   where hash = sha256(convert_to(coalesce(p_chave, ''), 'UTF8')) and revogada_em is null
  returning id into v_id;
  if v_id is null then
    raise exception 'Código de conexão do Excel inválido ou revogado' using errcode = '22023';   -- 400, não 403: o Power Query engole respostas 403 sem mostrar a mensagem
  end if;
  if p_conjunto is null or p_conjunto not in ('catalogo', 'movimentacoes', 'estoque', 'resumo_mensal', 'familias',
                                              'categorias', 'materiais', 'fornecedores', 'tipos', 'profissionais') then
    raise exception 'Conjunto de dados desconhecido: %', p_conjunto using errcode = '22023';
  end if;
  execute format('select coalesce(jsonb_agg(to_jsonb(r)), ''[]'') from relatorios.%I r', p_conjunto) into v_dados;
  return v_dados;
end $$;

revoke execute on function public.gerar_chave_excel(text), public.revogar_chave_excel(smallint),
                           public.excel_dados(text, text) from public, anon;
grant execute on function public.gerar_chave_excel(text), public.revogar_chave_excel(smallint) to authenticated;
grant execute on function public.excel_dados(text, text) to anon, authenticated;
