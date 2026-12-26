-- Etapa 6: rotatividade e sugestão de compras.
-- Critérios aprovados em 19/12/2026, editáveis pelo Administrador em public.config_estoque.

-- ---------------------------------------------------------------------
-- Critérios (uma linha só)
-- ---------------------------------------------------------------------
create table public.config_estoque (
  id                    boolean primary key default true check (id),
  periodo_dias          integer not null default 180 check (periodo_dias between 30 and 730),
  alta_vendas_mes       numeric(6,2) not null default 4,     -- a partir daqui: alta rotatividade
  media_vendas_mes      numeric(6,2) not null default 1,     -- a partir daqui: média; abaixo: baixa
  exposicao_minima_dias integer not null default 30 check (exposicao_minima_dias between 1 and 365),
  dias_para_suspender   integer not null default 60 check (dias_para_suspender between 1 and 730),
  cobertura_alvo_dias   integer not null default 30 check (cobertura_alvo_dias between 0 and 365),
  prazo_padrao_dias     integer not null default 15 check (prazo_padrao_dias between 0 and 365),
  fator_excesso         numeric(4,2) not null default 2 check (fator_excesso >= 1),
  check (media_vendas_mes > 0 and alta_vendas_mes > media_vendas_mes)
);
insert into public.config_estoque default values;

create trigger config_estoque_auditoria after insert or update on public.config_estoque
  for each row execute function public.tg_auditoria();
create trigger config_estoque_permanente before delete on public.config_estoque
  for each row execute function public.tg_bloquear_alteracao();

alter table public.config_estoque enable row level security;
revoke all on public.config_estoque from public, anon, authenticated;
grant select on public.config_estoque to authenticated;
grant update (periodo_dias, alta_vendas_mes, media_vendas_mes, exposicao_minima_dias, dias_para_suspender,
              cobertura_alvo_dias, prazo_padrao_dias, fator_excesso) on public.config_estoque to authenticated;
create policy leitura on public.config_estoque for select to authenticated
  using (coalesce(public.meu_papel(), '') in ('administrador', 'gerencia'));
create policy admin_altera on public.config_estoque for update to authenticated
  using (public.meu_papel() = 'administrador') with check (public.meu_papel() = 'administrador');

-- Número em texto no formato brasileiro, sem zeros sobrando: 1.50 -> '1,5'.
create function relatorios.num(v numeric, casas int default 1) returns text
language sql immutable as $$ select replace(trim_scale(round(v, casas))::text, '.', ',') $$;
-- Quantidade de dias em texto: 'menos de 1 dia', '1 dia', '12 dias'.
create function relatorios.dias(v numeric) returns text
language sql immutable as $$
  select case when v < 0.5 then 'menos de 1 dia' when round(v) = 1 then '1 dia' else round(v) || ' dias' end $$;

-- ---------------------------------------------------------------------
-- Rotatividade: indicadores de cada joia no período analisado
-- ---------------------------------------------------------------------
-- O saldo é reconstruído trecho a trecho a partir do saldo_apos de cada lançamento, para medir:
--   dias com estoque (tempo de exposição): só dias com saldo > 0 contam para a média de vendas;
--   estoque médio: ponderado pelo tempo, desde o início do período ou a primeira entrada, o que vier depois.
create view relatorios.rotatividade as
with cfg as (
  select c.*, now() - make_interval(days => c.periodo_dias) as inicio from public.config_estoque c
),
pontos as (
  -- saldo vigente no início do período; "antes" = a joia ainda não existia no estoque
  select p.id as produto_id, cfg.inicio as t, 0::bigint as ordem,
         coalesce(ant.saldo_apos, 0) as saldo, ant.saldo_apos is null as antes
  from public.produtos p cross join cfg
  left join lateral (select mv.saldo_apos from public.movimentacoes mv
                     where mv.produto_id = p.id and mv.registrado_em < cfg.inicio
                     order by mv.registrado_em desc, mv.id desc limit 1) ant on true
  where p.status <> 'arquivado'
  union all
  select mv.produto_id, mv.registrado_em, mv.id, mv.saldo_apos, false
  from public.movimentacoes mv cross join cfg
  where mv.registrado_em >= cfg.inicio
),
trechos as (
  select produto_id, saldo, antes,
         extract(epoch from coalesce(lead(t) over (partition by produto_id order by t, ordem), now()) - t) / 86400.0 as dias
  from pontos
),
exposicao as (
  select produto_id,
         coalesce(sum(dias) filter (where saldo > 0), 0) as dias_com_estoque,
         sum(dias) filter (where not antes) as dias_observados,
         sum(saldo * dias) filter (where not antes) as saldo_dias
  from trechos group by produto_id
),
historico as (
  select mv.produto_id,
         coalesce(sum(mv.quantidade) filter (where venda and mv.registrado_em >= cfg.inicio), 0) as unidades,
         count(*) filter (where venda and mv.registrado_em >= cfg.inicio) as atendimentos,
         count(*) filter (where mv.registrado_em >= cfg.inicio) as lancamentos,
         coalesce(sum(round(mv.quantidade * coalesce(mv.preco_unitario, 0), 2))
                    filter (where venda and mv.registrado_em >= cfg.inicio), 0) as faturamento,
         max(mv.registrado_em) filter (where venda) as ultima_venda,
         min(mv.registrado_em) filter (where mv.delta > 0) as primeira_entrada,
         (array_agg(mv.fornecedor_id order by mv.registrado_em desc)
            filter (where mv.tipo = 'ENTRADA_COMPRA' and e.id is null and mv.fornecedor_id is not null))[1] as ultimo_fornecedor_id
  from public.movimentacoes mv cross join cfg
  left join public.movimentacoes e on e.estorno_de = mv.id
  cross join lateral (select mv.tipo = 'SAIDA_ATENDIMENTO' and e.id is null as venda) k   -- venda estornada não conta
  group by mv.produto_id
)
select p.id as produto_id, p.codigo, m.nome as modelo, f.nome as familia, mt.nome as material,
       relatorios.medida(p) as medida_principal, coalesce(p.foto_path, m.foto_path) as foto_path,
       initcap(p.status) as status, p.saldo, p.estoque_minimo,
       round(x.dias_com_estoque, 1) as dias_com_estoque,
       coalesce(h.unidades, 0)::int as unidades_vendidas, coalesce(h.atendimentos, 0)::int as atendimentos,
       coalesce(h.lancamentos, 0)::int as lancamentos, coalesce(h.faturamento, 0) as faturamento,
       round(k.media, 2) as media_mensal,
       round(k.estoque_medio, 2) as estoque_medio,
       case when k.estoque_medio > 0 then round(coalesce(h.unidades, 0) / k.estoque_medio * 365 / x.dias_observados, 1) end as giro_anual,
       case when k.media > 0 then round(p.saldo / (k.media / 30))::int end as cobertura_dias,
       case when h.unidades > 0 then round(x.saldo_dias / h.unidades)::int end as permanencia_dias,
       (relatorios.local(now())::date - relatorios.local(h.ultima_venda)::date)::int as dias_desde_ultima_venda,
       round(p.saldo * pc.custo_medio, 2) as valor_investido,
       round(p.saldo * p.preco_venda, 2) as valor_potencial,
       case when coalesce(h.unidades, 0) = 0 then 'Sem movimentação'
            when k.media >= cfg.alta_vendas_mes then 'Alta'
            when k.media >= cfg.media_vendas_mes then 'Média'
            else 'Baixa' end as classificacao,
       x.dias_com_estoque >= cfg.exposicao_minima_dias as dados_suficientes,
       case when h.primeira_entrada is null then 'Ainda não entrou no estoque'
            when x.dias_com_estoque < cfg.exposicao_minima_dias
            then 'Teve estoque só por ' || relatorios.dias(x.dias_com_estoque) || ' no período: classificação provisória' end as aviso,
       relatorios.local(h.primeira_entrada)::date as primeira_entrada,
       h.ultimo_fornecedor_id
from public.produtos p
cross join cfg
join public.modelos m on m.id = p.modelo_id
join public.familias f on f.id = m.familia_id
left join public.materiais mt on mt.id = m.material_id
left join public.produto_custos pc on pc.produto_id = p.id
join exposicao x on x.produto_id = p.id
left join historico h on h.produto_id = p.id
cross join lateral (
  select coalesce(h.unidades, 0) * 30.0 / greatest(x.dias_com_estoque, 1) as media,   -- vendas por mês de exposição
         x.saldo_dias / nullif(x.dias_observados, 0) as estoque_medio
) k
where p.status <> 'arquivado';

-- ---------------------------------------------------------------------
-- Sugestão de compras
-- ---------------------------------------------------------------------
-- Ponto de compra = vendas diárias × prazo de entrega + estoque mínimo.
-- Estoque alvo    = vendas diárias × (prazo + cobertura alvo) + estoque mínimo.
-- Prazo: o da joia; senão o do fornecedor da última compra; senão o padrão.
-- shortcut: sem sazonalidade, porque ainda não há 12 meses de histórico; incluir quando houver.
create view relatorios.sugestao_compras as
with cfg as (select * from public.config_estoque)
select r.*, z.prazo as prazo_reposicao_dias, z.origem as origem_prazo,
       round(n.ponto, 1) as ponto_de_compra, round(n.alvo, 1) as estoque_alvo,
       a.acao, q.quantidade as quantidade_sugerida,
       round(q.quantidade * pc.ultimo_custo, 2) as custo_estimado,
       j.texto || case when not r.dados_suficientes and r.aviso is not null and a.acao <> 'Suspender reposição'
                       and r.primeira_entrada is not null
                       then ' Atenção: teve estoque só por ' || relatorios.dias(r.dias_com_estoque) || ' no período; a estimativa é provisória.'
                       else '' end as justificativa
from relatorios.rotatividade r
cross join cfg c
join public.produtos p on p.id = r.produto_id
left join public.fornecedores fo on fo.id = r.ultimo_fornecedor_id
left join public.produto_custos pc on pc.produto_id = r.produto_id
cross join lateral (
  select coalesce(p.prazo_reposicao_dias, fo.prazo_reposicao_dias, c.prazo_padrao_dias) as prazo,
         case when p.prazo_reposicao_dias is not null then 'da joia'
              when fo.prazo_reposicao_dias is not null then 'de ' || fo.nome
              else 'padrão' end as origem,
         r.media_mensal / 30.0 as diaria
) z
cross join lateral (
  select z.diaria * z.prazo + r.estoque_minimo as ponto,
         z.diaria * (z.prazo + c.cobertura_alvo_dias) + r.estoque_minimo as alvo
) n
cross join lateral (
  select case
    when r.status = 'Descontinuado' then 'Suspender reposição'
    when r.primeira_entrada is null then 'Monitorar'
    when r.unidades_vendidas = 0 and r.dias_com_estoque >= c.dias_para_suspender and r.saldo > 0 then 'Suspender reposição'
    when r.saldo <= n.ponto and n.alvo > r.saldo then 'Comprar'
    when r.dados_suficientes and r.classificacao = 'Baixa' and r.saldo > c.fator_excesso * n.alvo then 'Reduzir compras'
    else 'Monitorar' end as acao
) a
cross join lateral (
  select case when a.acao = 'Comprar' then ceil(n.alvo - r.saldo)::int else 0 end as quantidade
) q
cross join lateral (
  select case
    when r.status = 'Descontinuado' then 'Joia descontinuada: não repor.'
    when r.primeira_entrada is null then 'Ainda não entrou no estoque: defina a primeira compra manualmente.'
    when a.acao = 'Suspender reposição' then
      'Nenhuma venda nos últimos ' || c.periodo_dias || ' dias, com ' || relatorios.dias(r.dias_com_estoque) ||
      ' de estoque disponível. Saldo parado: ' || r.saldo || ' un.'
    when a.acao = 'Comprar' and r.unidades_vendidas = 0 then
      'Saldo de ' || r.saldo || ' un. abaixo do estoque mínimo de ' || r.estoque_minimo ||
      ' e sem vendas no período: repõe só até o mínimo.'
    when a.acao = 'Comprar' then
      'Saldo de ' || r.saldo || ' un.' ||
      case when r.saldo < r.estoque_minimo then ', abaixo do estoque mínimo de ' || r.estoque_minimo
           when r.saldo = r.estoque_minimo and r.estoque_minimo > 0 then ', igual ao estoque mínimo' else '' end ||
      case when r.saldo = 0 then ', esgotado' else ', para cerca de ' || relatorios.dias(r.cobertura_dias) || ' de vendas' end ||
      '; a entrega leva ' || z.prazo || ' dias (prazo ' || z.origem || '). Média de ' || relatorios.num(r.media_mensal) ||
      ' vendas por mês. A compra cobre o prazo mais ' || c.cobertura_alvo_dias || ' dias' ||
      case when r.estoque_minimo > 0 then ', mais o estoque mínimo de ' || r.estoque_minimo || ' un.' else '.' end
    when a.acao = 'Reduzir compras' then
      'Baixa rotatividade (' || relatorios.num(r.media_mensal) || ' vendas por mês) e saldo de ' || r.saldo ||
      ' un., mais de ' || relatorios.num(c.fator_excesso) || ' vezes o estoque alvo de ' || relatorios.num(n.alvo) || ' un.'
    when r.unidades_vendidas = 0 then
      'Sem vendas no período, com ' || relatorios.dias(r.dias_com_estoque) || ' de estoque disponível. Saldo de ' || r.saldo || ' un.'
    else
      'Saldo de ' || r.saldo || ' un. para cerca de ' || relatorios.dias(r.cobertura_dias) || ' de vendas, acima do ponto de compra de ' ||
      relatorios.num(n.ponto) || ' un. (entrega em ' || z.prazo || ' dias, prazo ' || z.origem || ').'
  end as texto
) j;

-- Entrega ao app: só Administrador e Gerência (inclui custos e valor investido).
create function public.analise_estoque() returns setof relatorios.sugestao_compras
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(public.meu_papel(), '') not in ('administrador', 'gerencia') then
    raise exception 'Só a administração e a gerência veem a análise de estoque' using errcode = '42501';
  end if;
  return query select * from relatorios.sugestao_compras order by codigo;
end $$;
revoke execute on function public.analise_estoque() from public, anon;
grant execute on function public.analise_estoque() to authenticated;

-- Excel: dois conjuntos novos.
create or replace function public.excel_dados(p_chave text, p_conjunto text) returns jsonb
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
                                              'categorias', 'materiais', 'fornecedores', 'tipos', 'profissionais',
                                              'rotatividade', 'sugestao_compras') then
    raise exception 'Conjunto de dados desconhecido: %', p_conjunto using errcode = '22023';
  end if;
  execute format('select coalesce(jsonb_agg(to_jsonb(r)), ''[]'') from relatorios.%I r', p_conjunto) into v_dados;
  return v_dados;
end $$;
