-- Tira o filtro de cor da pele.
--
-- Escolher a cor da pele de quem aparece no deck é peneirar gente por raça, e um app
-- cristão não oferece esse botão. A pergunta não devia ter existido; existindo, o certo não
-- é esconder a tela e deixar o dado no banco — é apagar a coluna.
--
-- A `skin_color` do perfil fica: ela é declaração de quem se cadastra, aparece no próprio
-- perfil e não decide quem vê quem. O que sai é a preferência, que era o filtro.
--
-- Quem já tinha marcado alguma cor perde a marcação, e passa a ver todo mundo. É o efeito
-- pretendido.

-- A função primeiro, porque é ela que lê a coluna. A forma do retorno não mudou, então
-- `create or replace` basta.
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
    select p.id, p.church, p.pref_churches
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

-- O grant de coluna vai junto com ela.
alter table public.profiles drop column pref_skin_colors;
