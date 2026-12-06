-- Denúncia de perfil e relato de bug.
--
-- O bloqueio de perfil (0014) já existia, mas só a equipe conseguia puxar o gatilho, e
-- ninguém de fora tinha como contar que algo estava errado: quem encontrava um perfil
-- falso só podia passar o card. Agora há um caminho de dentro do app até o painel.
--
-- São duas tabelas, e não uma com um campo "tipo": a denúncia aponta para uma pessoa e
-- pode acabar em bloqueio; o bug aponta para uma tela e acaba em correção. Juntá-las
-- faria metade das colunas ficar nula em metade das linhas.

create type public.report_reason as enum (
  'perfil_falso',
  'conteudo_improprio',
  'assedio',
  'golpe',
  'menor_de_idade',
  'fora_da_fe',
  'outro'
);

create table public.profile_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  target_id uuid not null references public.profiles (id) on delete cascade,
  reason public.report_reason not null,
  details text check (char_length(details) <= 1000),
  -- Quando a equipe terminou de olhar. NULL = na fila. Mesma ideia do `blocked_at`:
  -- nada é apagado, e dá para voltar atrás.
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  -- Uma denúncia por par: sem isso, um toque repetido no botão viraria dez linhas da
  -- mesma pessoa e a fila do painel perderia o sentido. O app trata a repetição como
  -- sucesso — para quem denunciou, o efeito é o mesmo.
  unique (reporter_id, target_id),
  check (reporter_id <> target_id)
);

comment on table public.profile_reports is
  'Denúncias de perfil feitas dentro do app. Não bloqueia ninguém sozinha: quem decide é a equipe, no painel.';

-- A fila do painel é sempre "o que ainda não foi olhado, do mais novo para o mais velho".
create index profile_reports_open_idx on public.profile_reports (created_at desc)
  where resolved_at is null;

-- Quantas denúncias a mesma pessoa já recebeu é a pergunta que decide o bloqueio.
create index profile_reports_target_idx on public.profile_reports (target_id);

create table public.bug_reports (
  id uuid primary key default gen_random_uuid(),
  -- Cai para NULL se a conta for apagada: o relato continua valendo sem o autor.
  user_id uuid references public.profiles (id) on delete set null,
  message text not null check (char_length(message) between 5 and 2000),
  -- Em que tela aconteceu e em que aparelho. Vem do navegador, então nada aqui entra em
  -- regra de negócio: é só o que o relato precisa para ser reproduzível.
  path text check (char_length(path) <= 200),
  user_agent text check (char_length(user_agent) <= 400),
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

comment on table public.bug_reports is
  'Problemas relatados pelas pessoas na tela de configurações.';

create index bug_reports_open_idx on public.bug_reports (created_at desc)
  where resolved_at is null;

-- RLS -------------------------------------------------------------------------

alter table public.profile_reports enable row level security;
alter table public.bug_reports enable row level security;

-- Esse perfil existe e completou o cadastro?
--
-- `security definer` pelo mesmo motivo do `public.is_member()`: a política abaixo consulta
-- a tabela de perfis, e a RLS dela só deixa cada um ver a própria linha. Lida como a
-- pessoa que está denunciando, a consulta não acharia o perfil do outro e a denúncia
-- seria recusada sempre.
create function public.is_onboarded(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = p_id and p.onboarded_at is not null
  );
$$;

revoke execute on function public.is_onboarded(uuid) from public, anon;
grant execute on function public.is_onboarded(uuid) to authenticated;

-- Só insert, e só da própria linha. Ninguém lê nada pelo cliente: saber quem denunciou
-- quem é exatamente o dado que não pode voltar para o app — numa base pequena, "fui
-- denunciado por alguém que me curtiu" identifica a pessoa.
create policy "membro denuncia perfil" on public.profile_reports
  for insert to authenticated
  with check (
    public.is_member()
    and reporter_id = (select auth.uid())
    and target_id <> (select auth.uid())
    -- Perfil que não existe ou que nem completou o cadastro não é denunciável: seria uma
    -- forma de descobrir se um id existe.
    and public.is_onboarded(target_id)
  );

create policy "membro relata bug" on public.bug_reports
  for insert to authenticated
  with check (public.is_member() and user_id = (select auth.uid()));

revoke all on table public.profile_reports from anon, authenticated;
revoke all on table public.bug_reports from anon, authenticated;

-- `resolved_at` fica fora: quem decide o que já foi olhado é o painel.
grant insert (reporter_id, target_id, reason, details) on public.profile_reports to authenticated;
grant insert (user_id, message, path, user_agent) on public.bug_reports to authenticated;

grant all on table public.profile_reports to service_role;
grant all on table public.bug_reports to service_role;

-- Deck -------------------------------------------------------------------------

-- Quem você denunciou não volta a aparecer. Sem isto a denúncia não resolveria o problema
-- de quem denunciou: o card reapareceria na próxima carga, porque denunciar não é swipe e
-- o deck só esconde quem já foi visto.
--
-- A forma do retorno não mudou, então `create or replace` basta.
create or replace function public.discover_profiles(p_limit integer default 20)
returns table (
  id uuid,
  name text,
  nickname text,
  bio text,
  age integer,
  video_path text,
  photo_paths text[],
  is_pro boolean,
  state text,
  city text,
  neighborhood text,
  hobbies jsonb,
  height_cm smallint,
  church text,
  super_liked_me boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select p.id, p.church, p.pref_churches, p.pref_skin_colors
    from public.profiles p
    where p.id = (select auth.uid()) and p.onboarded_at is not null
  )
  select
    p.id, p.name, p.nickname, p.bio, public.age_of(p.birth_date), p.video_path, p.photo_paths, p.is_pro,
    p.state, p.city, p.neighborhood, p.hobbies, p.height_cm, p.church,
    coalesce(theirs.is_super, false)
  from public.profiles p
  cross join me
  left join public.swipes s on s.swiper_id = me.id and s.target_id = p.id
  left join public.swipes theirs
    on theirs.swiper_id = p.id and theirs.target_id = me.id and theirs.action = 'like'
  where p.onboarded_at is not null
    and p.id <> me.id
    and public.can_pair(me.id, p.id)
    and (cardinality(me.pref_churches) = 0 or p.church = any(me.pref_churches))
    and (cardinality(me.pref_skin_colors) = 0 or p.skin_color = any(me.pref_skin_colors))
    and not exists (
      select 1 from public.profile_reports r
      where r.reporter_id = me.id and r.target_id = p.id
    )
    and (
      s.swiper_id is null
      or (s.action = 'pass' and s.created_at <= now() - interval '7 days')
    )
  -- Super like primeiro, depois quem nunca foi visto, depois a mesma igreja.
  order by coalesce(theirs.is_super, false) desc,
           (s.swiper_id is not null),
           (p.church is not distinct from me.church and p.church is not null) desc,
           random()
  limit least(greatest(p_limit, 1), 50);
$$;

revoke execute on function public.discover_profiles(integer) from public, anon;
grant execute on function public.discover_profiles(integer) to authenticated;

-- Painel -----------------------------------------------------------------------

-- A fila de denúncias com os dois nomes resolvidos e o histórico de quem foi denunciado.
-- Função, e não consulta no app: o painel precisa juntar três tabelas, e fazer isso em
-- três idas ao banco deixaria a tela montando nome por nome.
create function public.admin_reports(p_limit integer default 100)
returns table (
  id uuid,
  reason public.report_reason,
  details text,
  created_at timestamptz,
  resolved_at timestamptz,
  reporter_id uuid,
  reporter_name text,
  target_id uuid,
  target_name text,
  target_blocked boolean,
  -- Quantas denúncias essa pessoa já recebeu, somando as que já foram olhadas. É o número
  -- que diz se é caso isolado ou padrão.
  target_reports integer
)
language sql
stable
set search_path = ''
as $$
  select
    r.id, r.reason, r.details, r.created_at, r.resolved_at,
    r.reporter_id, reporter.name,
    r.target_id, target.name,
    target.blocked_at is not null,
    (select count(*) from public.profile_reports all_r where all_r.target_id = r.target_id)::integer
  from public.profile_reports r
  join public.profiles reporter on reporter.id = r.reporter_id
  join public.profiles target on target.id = r.target_id
  -- Fila primeiro, resolvidas depois: o painel abre no que ainda precisa de decisão.
  order by (r.resolved_at is not null), r.created_at desc
  limit least(greatest(p_limit, 1), 500);
$$;

create function public.admin_bugs(p_limit integer default 100)
returns table (
  id uuid,
  message text,
  path text,
  user_agent text,
  created_at timestamptz,
  resolved_at timestamptz,
  user_id uuid,
  user_name text
)
language sql
stable
set search_path = ''
as $$
  select
    b.id, b.message, b.path, b.user_agent, b.created_at, b.resolved_at,
    b.user_id, p.name
  from public.bug_reports b
  left join public.profiles p on p.id = b.user_id
  order by (b.resolved_at is not null), b.created_at desc
  limit least(greatest(p_limit, 1), 500);
$$;

revoke execute on function
  public.admin_reports(integer),
  public.admin_bugs(integer)
from public, anon, authenticated;

grant execute on function
  public.admin_reports(integer),
  public.admin_bugs(integer)
to service_role;
