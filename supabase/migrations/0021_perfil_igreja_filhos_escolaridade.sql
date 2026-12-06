-- Três campos novos no perfil: o que a pessoa faz na igreja, se tem filhos e até onde
-- estudou. São os três assuntos que mais apareciam na conversa antes do primeiro encontro
-- e que ninguém tinha onde dizer — a bio acabava virando o lugar de tudo isso.
--
-- Todos opcionais, como altura e igreja já são: perfil que exige demais é perfil que não
-- se completa, e o `profiles_guard` não olha nenhum deles para marcar `onboarded_at`.

alter table public.profiles
  -- Texto livre, e não lista: "baterista", "líder de jovens", "obreiro", "diácono" e o que
  -- mais existir. Uma lista fechada erraria em metade das igrejas do app, e o valor aqui
  -- não entra em filtro nenhum — é só o que aparece no perfil.
  --
  -- O teto de 40 caracteres é curto de propósito: o campo é uma linha do perfil público de
  -- todo mundo, não um segundo espaço de bio.
  add column church_role text check (char_length(church_role) between 1 and 40),
  -- Uma coluna para as duas perguntas ("tem filhos?" e "quantos?"), porque são a mesma
  -- informação: NULL = não quis dizer, 0 = não tem, n = tem n. Duas colunas deixariam
  -- gravar o par impossível (não tem filhos, tem três).
  add column children smallint check (children between 0 and 20),
  -- Começa no ensino médio completo porque o app é só para maiores de 18: as faixas
  -- abaixo disso seriam opções que praticamente ninguém marcaria.
  add column education text check (education in (
    'medio_completo',
    'superior_cursando',
    'superior_incompleto',
    'superior_completo'
  ));

comment on column public.profiles.church_role is
  'O que a pessoa faz na igreja, em texto livre ("baterista", "líder de jovens"). NULL = não informou.';
comment on column public.profiles.children is
  'Quantos filhos. NULL = não informou, 0 = não tem.';
comment on column public.profiles.education is
  'Escolaridade, de ensino médio completo para cima. NULL = não informou.';

grant update (church_role, children, education) on public.profiles to authenticated;

-- O retorno mudou de forma, então precisa de drop: `create or replace` não troca as
-- colunas de uma função que devolve tabela.
--
-- Só a `get_public_profile` ganha os campos. O deck fica de fora de propósito: o card tem
-- lugar para três ou quatro informações, e encher de linha nova é o que faz ninguém ler
-- nenhuma. Quem se interessou abre o perfil, e é lá que isso aparece.
drop function public.get_public_profile(uuid);

create function public.get_public_profile(p_id uuid)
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
  church_role text,
  children smallint,
  education text,
  is_match boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id, p.name, p.nickname, p.bio, public.age_of(p.birth_date), p.video_path, p.photo_paths, p.is_pro,
    p.state, p.city, p.neighborhood, p.hobbies, p.height_cm, p.church,
    p.church_role, p.children, p.education,
    exists (
      select 1
      from public.swipes mine
      join public.swipes theirs
        on theirs.swiper_id = mine.target_id and theirs.target_id = mine.swiper_id
      where mine.swiper_id = (select auth.uid())
        and mine.target_id = p.id
        and mine.action = 'like'
        and theirs.action = 'like'
    )
  from public.profiles p
  where p.id = p_id
    and p.onboarded_at is not null
    and exists (
      select 1 from public.profiles viewer
      where viewer.id = (select auth.uid()) and viewer.onboarded_at is not null
    );
$$;

revoke execute on function public.get_public_profile(uuid) from public, anon;
grant execute on function public.get_public_profile(uuid) to authenticated;
