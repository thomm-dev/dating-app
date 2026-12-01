-- O Pro deixa de ser só o WhatsApp e passa a valer por limites de uso.
--
--   Pro  -> swipes sem teto, 3 super likes/dia, aba Eventos, sem anúncio, e vê todo mundo
--           que curtiu o perfil.
--   Free -> 5 swipes/dia (like e pass contam), 1 super like/dia, Eventos bloqueado, com
--           anúncio, e só vê quem curtiu quando a curtida foi um super like.
--
-- Super like é um like com `is_super`, e não uma ação nova no enum: assim match, deck,
-- conversas e tudo o mais que já lê `action = 'like'` continua valendo sem alteração.
--
-- Todo limite é conferido aqui, não no app. As Server Actions chamam estas funções, mas o
-- token da pessoa também alcança a API direto, e lá só o banco segura.

-- Super like ------------------------------------------------------------------

alter table public.swipes
  add column if not exists is_super boolean not null default false;

comment on column public.swipes.is_super is
  'Super like: prioriza o perfil no deck de quem recebeu e fura o paywall de "quem te curtiu".';

-- Quem deu super like aparece primeiro no deck e na lista de curtidas de quem recebeu.
create index if not exists swipes_super_target_idx
  on public.swipes (target_id, created_at desc)
  where is_super;

-- Carteira de super likes avulsos, além da cota do dia. Nasce aqui, com o resto do super
-- like, porque é `record_swipe` quem gasta; quem deposita (sequência de login e roleta)
-- vem na 0017 e só precisa somar nesta coluna.
alter table public.profiles
  add column if not exists bonus_super_likes integer not null default 0
    check (bonus_super_likes >= 0);

comment on column public.profiles.bonus_super_likes is
  'Super likes ganhos (sequência de login, roleta). Gastos só depois que a cota do dia acaba, e não expiram.';

-- Limites ---------------------------------------------------------------------

-- O dia vira às 00h de Brasília, não às 21h do UTC. Sem isto, quem usa o app à noite
-- ganharia saldo novo no meio da noite e perderia o saldo do próprio dia.
create or replace function public.day_start()
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
$$;

-- Fonte única dos números: `record_swipe` e `swipe_quota` leem daqui. Repetir os valores
-- nos dois seria a forma mais fácil de a tela prometer um saldo que o banco não dá.
-- max_swipes nulo = sem teto.
create or replace function public.swipe_limits(p_pro boolean)
returns table (max_swipes integer, max_supers integer)
language sql
immutable
set search_path = ''
as $$
  select
    case when p_pro then null::integer else 5 end,
    case when p_pro then 3 else 1 end;
$$;

-- Quanto sobrou hoje. A tela lê isto para mostrar o contador e decidir quando oferecer o
-- Pro. swipes_left nulo = ilimitado.
create or replace function public.swipe_quota()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with pro as (select public.is_pro() as yes),
  lim as (select * from public.swipe_limits((select yes from pro))),
  wallet as (
    select coalesce(p.bonus_super_likes, 0) as bonus
    from public.profiles p
    where p.id = (select auth.uid())
  ),
  used as (
    select
      -- O super like tem orçamento próprio: não desconta do teto de swipes do dia.
      count(*) filter (where not s.is_super)::integer as swipes,
      count(*) filter (where s.is_super)::integer as supers
    from public.swipes s
    where s.swiper_id = (select auth.uid())
      and s.created_at >= public.day_start()
  )
  select jsonb_build_object(
    'pro', (select yes from pro),
    'swipes_left', case
      when (select max_swipes from lim) is null then null
      else greatest((select max_swipes from lim) - used.swipes, 0)
    end,
    -- A cota do dia some à meia-noite; a carteira fica. O total é o que a tela mostra.
    'supers_left', greatest((select max_supers from lim) - used.supers, 0)
                   + coalesce((select bonus from wallet), 0),
    'supers_bonus', coalesce((select bonus from wallet), 0)
  )
  from used;
$$;

-- Swipe ------------------------------------------------------------------------

-- O retorno deixa de ser um booleano: a tela precisa saber se o limite estourou e quanto
-- sobrou, e isso não cabe em "deu match ou não".
drop function if exists public.record_swipe(uuid, public.swipe_action);

create function public.record_swipe(
  p_target uuid,
  p_action public.swipe_action,
  p_super boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  pro boolean := public.is_pro();
  max_swipes integer;
  max_supers integer;
  used_swipes integer;
  used_supers integer;
  daily_supers_left integer;
  bonus integer;
  decided_today boolean;
  already_liked boolean;
  is_match boolean;
begin
  if not exists (
    select 1 from public.profiles p where p.id = me and p.onboarded_at is not null
  ) then
    raise exception 'not_onboarded' using errcode = '42501';
  end if;

  if p_target = me or not exists (
    select 1 from public.profiles p where p.id = p_target and p.onboarded_at is not null
  ) or not public.can_pair(me, p_target) then
    raise exception 'invalid_target' using errcode = '22023';
  end if;

  -- Super like é sempre um like: "passar com super" não existe.
  if p_super and p_action <> 'like' then
    raise exception 'invalid_target' using errcode = '22023';
  end if;

  select l.max_swipes, l.max_supers into max_swipes, max_supers
  from public.swipe_limits(pro) l;

  -- `not is_super` nos dois: o super like é contado só no orçamento dele.
  select
    count(*) filter (where not s.is_super)::integer,
    count(*) filter (where s.is_super)::integer
  into used_swipes, used_supers
  from public.swipes s
  where s.swiper_id = me and s.created_at >= public.day_start();

  -- Rever alguém que já foi decidido hoje não cobra de novo: a linha dessa pessoa já está
  -- dentro de used_swipes, e o `on conflict` abaixo só vai atualizá-la.
  select exists (
    select 1 from public.swipes s
    where s.swiper_id = me and s.target_id = p_target and s.created_at >= public.day_start()
  ) into decided_today;

  if not p_super and max_swipes is not null and not decided_today and used_swipes >= max_swipes then
    return jsonb_build_object(
      'status', 'swipe_limit',
      'match', false,
      'pro', pro,
      'swipes_left', 0,
      'supers_left', greatest(max_supers - used_supers, 0)
    );
  end if;

  select coalesce(p.bonus_super_likes, 0) into bonus
  from public.profiles p
  where p.id = me;

  daily_supers_left := greatest(max_supers - used_supers, 0);

  -- A cota do dia é gasta primeiro; a carteira só entra quando ela acaba. Assim o super
  -- like ganho na roleta não evapora junto com o dia.
  if p_super and daily_supers_left = 0 and bonus = 0 then
    return jsonb_build_object(
      'status', 'super_limit',
      'match', false,
      'pro', pro,
      'swipes_left', case when max_swipes is null then null else greatest(max_swipes - used_swipes, 0) end,
      'supers_left', 0
    );
  end if;

  select s.action = 'like' into already_liked
  from public.swipes s
  where s.swiper_id = me and s.target_id = p_target;

  insert into public.swipes (swiper_id, target_id, action, is_super)
  values (me, p_target, p_action, p_super)
  on conflict (swiper_id, target_id)
  do update set
    action = excluded.action,
    -- Um super like não é rebaixado por um like comum depois: quem já foi avisado continua
    -- vendo quem curtiu.
    is_super = swipes.is_super or excluded.is_super,
    created_at = now();

  if p_super and daily_supers_left = 0 then
    update public.profiles p
    set bonus_super_likes = p.bonus_super_likes - 1
    where p.id = me
    returning p.bonus_super_likes into bonus;
  end if;

  -- `not is_super` nos dois: o super like é contado só no orçamento dele.
  select
    count(*) filter (where not s.is_super)::integer,
    count(*) filter (where s.is_super)::integer
  into used_swipes, used_supers
  from public.swipes s
  where s.swiper_id = me and s.created_at >= public.day_start();

  -- Curtir de novo quem já estava curtido não é um match novo.
  is_match := p_action = 'like' and not coalesce(already_liked, false) and exists (
    select 1 from public.swipes s
    where s.swiper_id = p_target and s.target_id = me and s.action = 'like'
  );

  return jsonb_build_object(
    'status', 'ok',
    'match', is_match,
    'pro', pro,
    'swipes_left', case when max_swipes is null then null else greatest(max_swipes - used_swipes, 0) end,
    'supers_left', greatest(max_supers - used_supers, 0) + bonus,
    'supers_bonus', bonus
  );
end;
$$;

-- Deck -------------------------------------------------------------------------

-- Ganha uma coluna: quem te deu super like vem primeiro e com selo no card. É isto que faz
-- o super like valer para quem recebe, inclusive no free.
drop function public.discover_profiles(integer);

create function public.discover_profiles(p_limit integer default 20)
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

-- Quem te curtiu ----------------------------------------------------------------

-- Volta a ser do Pro, com uma fresta: super like aparece para todo mundo. É o que faz o
-- free saber que foi curtido, que é o ponto do super like.
drop function public.my_likers(integer);

create function public.my_likers(p_limit integer default 60)
returns table (
  id uuid,
  name text,
  nickname text,
  age integer,
  photo_paths text[],
  liked_at timestamptz,
  is_super boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.name, p.nickname, public.age_of(p.birth_date), p.photo_paths, s.created_at, s.is_super
  from public.swipes s
  join public.profiles me on me.id = (select auth.uid()) and me.onboarded_at is not null
  join public.profiles p on p.id = s.swiper_id
  where s.target_id = me.id
    and s.action = 'like'
    and p.onboarded_at is not null
    and (public.is_pro() or s.is_super)
  order by s.is_super desc, s.created_at desc
  limit least(greatest(p_limit, 1), 100);
$$;

-- Anúncios ----------------------------------------------------------------------

-- Lia `me.is_pro` cru; passa a ler `public.is_pro()`. O booleano continua true depois do
-- vencimento até alguém rodar a limpeza, então quem já venceu seguia sem ver anúncio.
create or replace function public.active_ads(p_limit integer default 8)
returns table (
  id uuid,
  title text,
  description text,
  image_path text,
  target_url text
)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.title, a.description, a.image_path, a.target_url
  from public.ads a
  where a.active
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.onboarded_at is not null
    )
    and not public.is_pro()
  order by random()
  limit least(greatest(p_limit, 1), 20);
$$;

-- Eventos -----------------------------------------------------------------------

-- A aba inteira passa a ser do Pro. O dono continua enxergando o que criou mesmo se o Pro
-- vencer: sem essa fresta o evento ficaria órfão, sem como ser editado nem apagado.
drop policy "events_select_members" on public.events;

create policy "events_select_members" on public.events
  for select to authenticated
  using (
    (select public.is_member())
    and ((select public.is_pro()) or owner_id = (select auth.uid()))
  );

drop policy "events_insert_own" on public.events;

create policy "events_insert_own" on public.events
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and (select public.is_member())
    and (select public.is_pro())
  );

create or replace function public.list_events()
returns table (
  id uuid,
  owner_id uuid,
  name text,
  description text,
  location text,
  organizer text,
  starts_at timestamptz,
  photo_paths text[],
  going_count integer,
  going boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    e.id, e.owner_id, e.name, e.description, e.location, e.organizer, e.starts_at, e.photo_paths,
    (select count(*)::integer from public.event_attendees a where a.event_id = e.id),
    exists (
      select 1 from public.event_attendees a
      where a.event_id = e.id and a.user_id = (select auth.uid())
    )
  from public.events e
  where public.is_member()
    and public.is_pro()
    and e.starts_at > now() - interval '1 day'
  order by e.starts_at;
$$;

create or replace function public.get_event(p_id uuid)
returns table (
  id uuid,
  owner_id uuid,
  name text,
  description text,
  location text,
  organizer text,
  starts_at timestamptz,
  photo_paths text[],
  going_count integer,
  going boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    e.id, e.owner_id, e.name, e.description, e.location, e.organizer, e.starts_at, e.photo_paths,
    (select count(*)::integer from public.event_attendees a where a.event_id = e.id),
    exists (
      select 1 from public.event_attendees a
      where a.event_id = e.id and a.user_id = (select auth.uid())
    )
  from public.events e
  where e.id = p_id
    and public.is_member()
    and (public.is_pro() or e.owner_id = (select auth.uid()));
$$;

create or replace function public.event_people(p_event uuid)
returns table (
  id uuid,
  nickname text,
  photo_path text
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, coalesce(p.nickname, p.name), p.photo_paths[1]
  from public.event_attendees a
  join public.profiles p on p.id = a.user_id
  where a.event_id = p_event
    and p.onboarded_at is not null
    and public.is_member()
    and public.is_pro()
  order by a.created_at;
$$;

create or replace function public.toggle_event_attendance(p_event uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if not public.is_member() then
    raise exception 'not_onboarded' using errcode = '42501';
  end if;

  if not public.is_pro() then
    raise exception 'pro_only' using errcode = '42501';
  end if;

  if not exists (select 1 from public.events e where e.id = p_event and e.starts_at > now()) then
    raise exception 'event_closed' using errcode = '22023';
  end if;

  delete from public.event_attendees a where a.event_id = p_event and a.user_id = me;
  if found then
    return false;
  end if;

  insert into public.event_attendees (event_id, user_id) values (p_event, me);
  return true;
end;
$$;

-- Grants -------------------------------------------------------------------------

revoke execute on function
  public.day_start(),
  public.swipe_limits(boolean),
  public.swipe_quota(),
  public.record_swipe(uuid, public.swipe_action, boolean),
  public.discover_profiles(integer),
  public.my_likers(integer)
from public, anon;

-- São regras internas das outras funções: ninguém chama de fora.
revoke execute on function
  public.day_start(),
  public.swipe_limits(boolean)
from authenticated;

grant execute on function
  public.swipe_quota(),
  public.record_swipe(uuid, public.swipe_action, boolean),
  public.discover_profiles(integer),
  public.my_likers(integer)
to authenticated;
