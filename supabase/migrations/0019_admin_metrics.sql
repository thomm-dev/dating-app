-- Dados do painel admin: histórico de acesso e as agregações que a tela mostra.
--
-- Duas decisões que valem explicação:
--
--   1. O histórico de acesso não existia. `profiles.last_login_on` guarda UM dia — o
--      último — então "quantas pessoas abriram o app na terça passada" era uma pergunta
--      sem resposta possível. A tabela `logins` passa a registrar uma linha por pessoa
--      por dia, e só por isso existe série temporal. O passado não volta: o backfill
--      abaixo traz o último dia de cada um e nada antes dele.
--
--   2. As contas são feitas aqui, não no Node. O painel precisa de médias, medianas e
--      cortes por estado sobre a base inteira; fazer isso na página obrigaria a puxar
--      bio, foto e data de nascimento de todo mundo para contar gênero. As funções
--      devolvem só número agregado, e nenhuma delas é alcançável pelo cliente.

-- Histórico de acesso -------------------------------------------------------------

create table if not exists public.logins (
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- Data de Brasília, igual ao resto dos limites: o dia do produto, não o do UTC.
  day date not null,
  -- A hora do primeiro acesso do dia. É o que responde "quando" com precisão de minuto,
  -- sem precisar de uma linha por abertura de app.
  at timestamptz not null default now(),
  primary key (user_id, day)
);

create index if not exists logins_day_idx on public.logins (day desc);
create index if not exists logins_recent_idx on public.logins (user_id, day desc);

comment on table public.logins is
  'Um acesso por pessoa por dia (data de Brasília). Alimentada pelo check_in(); é a base da série de ativos.';

-- O que se sabe do passado: o último acesso de cada um. Sem hora — `day` ao meio-dia
-- evitaria mentir com precisão falsa, então a hora fica sendo a do próprio registro.
insert into public.logins (user_id, day, at)
select p.id, p.last_login_on, p.last_login_on::timestamptz
from public.profiles p
where p.last_login_on is not null
on conflict (user_id, day) do nothing;

alter table public.logins enable row level security;

-- Sem policy, como spins: ninguém lê nem escreve pelo cliente.
revoke all on table public.logins from public, anon, authenticated;
grant all on table public.logins to service_role;

-- O check-in passa a deixar rastro. `on conflict do nothing` porque duas abas abrindo
-- juntas são um acesso, não dois — e porque o insert não pode derrubar o check-in.
create or replace function public.check_in()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  today date := public.today_br();
  last_on date;
  streak integer;
  bonus integer;
  earned boolean := false;
begin
  if not public.is_member() then
    raise exception 'not_onboarded' using errcode = '42501';
  end if;

  select p.last_login_on, p.login_streak, p.bonus_super_likes
  into last_on, streak, bonus
  from public.profiles p
  where p.id = me
  for update;

  insert into public.logins (user_id, day) values (me, today)
  on conflict (user_id, day) do nothing;

  if last_on is distinct from today then
    streak := case when last_on = today - 1 then coalesce(streak, 0) + 1 else 1 end;
    earned := streak % 3 = 0;

    update public.profiles p
    set last_login_on = today,
        login_streak = streak,
        bonus_super_likes = p.bonus_super_likes + case when earned then 1 else 0 end
    where p.id = me
    returning p.bonus_super_likes into bonus;
  end if;

  return jsonb_build_object(
    'streak', streak,
    'to_reward', 3 - (streak % 3),
    'earned_super_like', earned,
    'can_spin', not exists (
      select 1 from public.spins s where s.user_id = me and s.spun_on = today
    ),
    'bonus_super_likes', bonus
  );
end;
$$;

-- Apoio ---------------------------------------------------------------------------

-- Região do IBGE a partir da UF. No banco, e não na tela, porque o corte por região é
-- feito no group by: levar 27 estados para o Node só para somar cinco grupos é trabalho
-- a mais em dois lugares.
create or replace function public.region_of(p_uf text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_uf in ('AC', 'AP', 'AM', 'PA', 'RO', 'RR', 'TO') then 'Norte'
    when p_uf in ('AL', 'BA', 'CE', 'MA', 'PB', 'PE', 'PI', 'RN', 'SE') then 'Nordeste'
    when p_uf in ('DF', 'GO', 'MT', 'MS') then 'Centro-Oeste'
    when p_uf in ('ES', 'MG', 'RJ', 'SP') then 'Sudeste'
    when p_uf in ('PR', 'RS', 'SC') then 'Sul'
  end;
$$;

-- Pro que vale hoje. `is_pro` sozinho conta quem já venceu e ainda não passou pela
-- limpeza (`expire_pro`), o que inflaria o número mais vendável do painel.
create or replace function public.is_pro_now(p_is_pro boolean, p_pro_until timestamptz)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_is_pro, false) and (p_pro_until is null or p_pro_until > now());
$$;

-- Visão geral ---------------------------------------------------------------------

-- Um jsonb só, e não oito funções: a tela precisa de todos estes números juntos, e cada
-- chamada separada seria outra ida ao banco para varrer a mesma tabela.
create or replace function public.admin_metrics()
returns jsonb
language sql
stable
set search_path = ''
as $$
  with base as (
    select
      p.gender,
      p.state,
      public.region_of(p.state) as region,
      p.onboarded_at,
      p.app_installed_at,
      p.blocked_at,
      public.is_pro_now(p.is_pro, p.pro_until) as pro,
      public.age_of(p.birth_date) as age,
      case
        when p.birth_date is null then 'Não informado'
        when public.age_of(p.birth_date) < 18 then 'Menor de 18'
        when public.age_of(p.birth_date) <= 24 then '18-24'
        when public.age_of(p.birth_date) <= 29 then '25-29'
        when public.age_of(p.birth_date) <= 34 then '30-34'
        when public.age_of(p.birth_date) <= 44 then '35-44'
        else '45+'
      end as band,
      case
        when p.onboarded_at is null then 'abandonado'
        when p.app_installed_at is not null then 'pwa'
        else 'navegador'
      end as stage
    from public.profiles p
  ),
  bands as (
    -- A ordem das faixas é do produto, não do alfabeto: ela vai assim para a tela.
    select * from (values ('Menor de 18', 1), ('18-24', 2), ('25-29', 3), ('30-34', 4), ('35-44', 5), ('45+', 6), ('Não informado', 7)) as t (band, position)
  ),
  regions as (
    select * from (values ('Sudeste', 1), ('Nordeste', 2), ('Sul', 3), ('Centro-Oeste', 4), ('Norte', 5)) as t (region, position)
  )
  select jsonb_build_object(
    'totals', (
      select jsonb_build_object(
        'signups', count(*),
        'onboarded', count(*) filter (where onboarded_at is not null),
        'incomplete', count(*) filter (where onboarded_at is null),
        'installed', count(*) filter (where app_installed_at is not null),
        'pro', count(*) filter (where pro),
        'blocked', count(*) filter (where blocked_at is not null),
        'men', count(*) filter (where gender = 'male'),
        'women', count(*) filter (where gender = 'female'),
        'unknown_gender', count(*) filter (where gender is null)
      )
      from base
    ),
    'leads', (
      select jsonb_build_object(
        'total', (select count(*) from public.lp_leads),
        -- Lead que virou conta: é o `lead_id` reaparecendo no cadastro, dias depois.
        'converted', (select count(distinct w.lead_id) from public.waitlist w where w.lead_id is not null),
        'last_at', (select max(created_at) from public.lp_leads)
      )
    ),
    'active', (
      select jsonb_build_object(
        'today', count(distinct user_id) filter (where day = public.today_br()),
        'd7', count(distinct user_id) filter (where day > public.today_br() - 7),
        'd30', count(distinct user_id) filter (where day > public.today_br() - 30)
      )
      from public.logins
    ),
    -- Quem completou o perfil e nunca mais abriu. É o número que diz se o app prende.
    'dormant', (
      select count(*)
      from public.profiles p
      where p.onboarded_at is not null
        and not exists (
          select 1 from public.logins l
          where l.user_id = p.id and l.day > public.today_br() - 7
        )
    ),
    'age', (
      select jsonb_build_object(
        'avg', round(avg(age)::numeric, 1),
        'median', percentile_cont(0.5) within group (order by age)
      )
      from base
      where age is not null
    ),
    'bands', (
      select coalesce(jsonb_agg(row order by position), '[]'::jsonb)
      from (
        select
          b.position,
          jsonb_build_object(
            'band', b.band,
            'men', count(base.band) filter (where base.gender = 'male'),
            'women', count(base.band) filter (where base.gender = 'female'),
            'unknown', count(base.band) filter (where base.gender is null),
            'total', count(base.band)
          ) as row
        from bands b
        left join base on base.band = b.band
        group by b.band, b.position
      ) rows
    ),
    'regions', (
      select coalesce(jsonb_agg(row order by position), '[]'::jsonb)
      from (
        select
          r.position,
          jsonb_build_object(
            'region', r.region,
            'men', count(base.region) filter (where base.gender = 'male'),
            'women', count(base.region) filter (where base.gender = 'female'),
            'unknown', count(base.region) filter (where base.gender is null),
            'total', count(base.region)
          ) as row
        from regions r
        left join base on base.region = r.region
        group by r.region, r.position
        union all
        select
          6,
          jsonb_build_object(
            'region', 'Não informado',
            'men', count(*) filter (where gender = 'male'),
            'women', count(*) filter (where gender = 'female'),
            'unknown', count(*) filter (where gender is null),
            'total', count(*)
          )
        from base
        where region is null
        having count(*) > 0
      ) rows
    ),
    'states', (
      select coalesce(jsonb_agg(row order by total desc, uf), '[]'::jsonb)
      from (
        select
          state as uf,
          count(*) as total,
          jsonb_build_object(
            'uf', state,
            'total', count(*),
            'men', count(*) filter (where gender = 'male'),
            'women', count(*) filter (where gender = 'female'),
            'onboarded', count(*) filter (where onboarded_at is not null)
          ) as row
        from base
        where state is not null
        group by state
      ) rows
    ),
    'stages', (
      select jsonb_build_object(
        'pwa', count(*) filter (where stage = 'pwa'),
        'navegador', count(*) filter (where stage = 'navegador'),
        'abandonado', count(*) filter (where stage = 'abandonado')
      )
      from base
    )
  );
$$;

-- Série diária --------------------------------------------------------------------

-- Cadastros, perfis completos, acessos e leads por dia. Um dia por linha, inclusive os
-- dias de zero: sem eles o gráfico comprime os buracos e um fim de semana vazio
-- desaparece em vez de aparecer.
create or replace function public.admin_daily(p_days integer default 30)
returns table (day date, signups integer, onboarded integer, actives integer, leads integer)
language sql
stable
set search_path = ''
as $$
  with span as (
    select d::date as day
    from generate_series(
      public.today_br() - (least(greatest(p_days, 1), 180) - 1),
      public.today_br(),
      interval '1 day'
    ) as d
  ),
  su as (
    select (created_at at time zone 'America/Sao_Paulo')::date as d, count(*) as n
    from public.profiles group by 1
  ),
  ob as (
    select (onboarded_at at time zone 'America/Sao_Paulo')::date as d, count(*) as n
    from public.profiles where onboarded_at is not null group by 1
  ),
  ac as (
    select day as d, count(distinct user_id) as n from public.logins group by 1
  ),
  ld as (
    select (created_at at time zone 'America/Sao_Paulo')::date as d, count(*) as n
    from public.lp_leads group by 1
  )
  select
    s.day,
    coalesce(su.n, 0)::integer,
    coalesce(ob.n, 0)::integer,
    coalesce(ac.n, 0)::integer,
    coalesce(ld.n, 0)::integer
  from span s
  left join su on su.d = s.day
  left join ob on ob.d = s.day
  left join ac on ac.d = s.day
  left join ld on ld.d = s.day
  order by s.day;
$$;

-- Origem do tráfego --------------------------------------------------------------

-- O funil por `utm_source`, juntando os dois lados: o lead da /lp e o cadastro da
-- landing. Sem isto o painel da Meta conta clique e o nosso conta gente, e ninguém
-- consegue dizer qual criativo trouxe quem ficou.
create or replace function public.admin_sources()
returns table (source text, leads integer, signups integer, onboarded integer, pro integer)
language sql
stable
set search_path = ''
as $$
  with l as (
    select coalesce(nullif(attribution ->> 'utm_source', ''), 'direto') as source, count(*) as n
    from public.lp_leads group by 1
  ),
  w as (
    select
      coalesce(nullif(w.attribution ->> 'utm_source', ''), 'direto') as source,
      count(*) as n,
      count(*) filter (where p.onboarded_at is not null) as done,
      count(*) filter (where public.is_pro_now(p.is_pro, p.pro_until)) as pro
    from public.waitlist w
    left join public.profiles p on p.id = w.user_id
    group by 1
  )
  select
    coalesce(l.source, w.source),
    coalesce(l.n, 0)::integer,
    coalesce(w.n, 0)::integer,
    coalesce(w.done, 0)::integer,
    coalesce(w.pro, 0)::integer
  from l
  full join w on w.source = l.source
  order by coalesce(l.n, 0) + coalesce(w.n, 0) desc, 1;
$$;

-- Quem acessou e quando ----------------------------------------------------------

create or replace function public.admin_logins(p_limit integer default 50)
returns table (
  user_id uuid,
  name text,
  state text,
  city text,
  last_at timestamptz,
  streak integer,
  days integer,
  onboarded boolean,
  installed boolean,
  pro boolean
)
language sql
stable
set search_path = ''
as $$
  select
    p.id,
    p.name,
    p.state,
    p.city,
    l.last_at,
    p.login_streak,
    coalesce(l.days, 0)::integer,
    p.onboarded_at is not null,
    p.app_installed_at is not null,
    public.is_pro_now(p.is_pro, p.pro_until)
  from public.profiles p
  left join (
    select user_id, max(at) as last_at, count(*) as days
    from public.logins group by user_id
  ) l on l.user_id = p.id
  -- Quem nunca abriu vai para o fim, e não para fora: perfil completo que nunca voltou
  -- é justamente o que precisa ser visto.
  order by l.last_at desc nulls last, p.created_at desc
  limit least(greatest(p_limit, 1), 500);
$$;

-- Grants -------------------------------------------------------------------------

-- `today_br` e `age_of` foram fechadas para todo mundo e nunca concedidas ao
-- service_role: até aqui só eram chamadas de dentro de funções `security definer`, que
-- rodam como o dono e não passam por grant. As funções deste arquivo NÃO são definer —
-- elas leem a base inteira e não devem herdar privilégio nenhum —, então precisam da
-- permissão explícita, senão o painel inteiro morre com "permission denied".
grant execute on function public.today_br(), public.age_of(date) to service_role;

-- Só o servidor com a chave de serviço. `region_of` e `is_pro_now` são puras, mas não há
-- motivo para o cliente poder chamá-las.
revoke execute on function
  public.region_of(text),
  public.is_pro_now(boolean, timestamptz),
  public.admin_metrics(),
  public.admin_daily(integer),
  public.admin_sources(),
  public.admin_logins(integer)
from public, anon, authenticated;

grant execute on function
  public.region_of(text),
  public.is_pro_now(boolean, timestamptz),
  public.admin_metrics(),
  public.admin_daily(integer),
  public.admin_sources(),
  public.admin_logins(integer)
to service_role;
