-- O e-book deixa de ser um link só: são 5 edições, e cada vitória sorteia uma.
--
-- A edição fica gravada no giro, e não é sorteada na hora de exibir. Sorteando na exibição,
-- "Meus prêmios" mostraria uma edição diferente a cada carregamento e a pessoa perderia de
-- vista a que ganhou.
--
-- Com 5 edições, repetir deixa de ser problema: o giro repetido não vira mais super like,
-- devolve outro sorteio entre as 5 (que pode cair na mesma, e tudo bem). A mentoria
-- continua virando super like quando repete: aquela tem custo de gente, não de link.
--
-- Os links moram em `lib/rewards.ts`, junto do resto da entrega. O banco guarda só o número
-- da edição: trocar um PDF não deve mexer no histórico de quem já ganhou.

alter table public.spins
  add column if not exists edition smallint
    check (edition between 1 and 5);

comment on column public.spins.edition is
  'Qual das 5 edições do e-book saiu. NULL nos prêmios que não são e-book.';

create or replace function public.spin_wheel()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  today date := public.today_br();
  roll numeric;
  prize public.spin_prize;
  edition smallint;
  had_mentoria boolean;
  bonus integer;
begin
  if not public.is_member() then
    raise exception 'not_onboarded' using errcode = '42501';
  end if;

  if exists (select 1 from public.spins s where s.user_id = me and s.spun_on = today) then
    return jsonb_build_object(
      'status', 'already',
      'can_spin', false,
      'bonus_super_likes', (select p.bonus_super_likes from public.profiles p where p.id = me)
    );
  end if;

  roll := random();

  prize := (case
    when roll < 0.07 then 'mentoria'
    when roll < 0.53 then 'ebook'
    else 'super_like'
  end)::public.spin_prize;

  select exists (
    select 1 from public.spins s where s.user_id = me and s.prize = 'mentoria'
  ) into had_mentoria;

  -- Segunda mentoria não é prêmio novo: vira super like. O e-book pode repetir.
  if prize = 'mentoria' and had_mentoria then
    prize := 'super_like';
  end if;

  if prize = 'ebook' then
    edition := 1 + floor(random() * 5)::smallint;
  end if;

  begin
    insert into public.spins (user_id, prize, edition, spun_on) values (me, prize, edition, today);
  exception when unique_violation then
    -- Dois giros ao mesmo tempo: o segundo não ganha nada.
    return jsonb_build_object(
      'status', 'already',
      'can_spin', false,
      'bonus_super_likes', (select p.bonus_super_likes from public.profiles p where p.id = me)
    );
  end;

  if prize = 'super_like' then
    update public.profiles p
    set bonus_super_likes = p.bonus_super_likes + 1
    where p.id = me
    returning p.bonus_super_likes into bonus;
  else
    select p.bonus_super_likes into bonus from public.profiles p where p.id = me;
  end if;

  return jsonb_build_object(
    'status', 'ok',
    'prize', prize,
    'edition', edition,
    'can_spin', false,
    'bonus_super_likes', bonus
  );
end;
$$;

-- Uma linha por edição, e não por prêmio: quem ganhou três e-books diferentes precisa dos
-- três links no histórico.
drop function public.my_rewards();

create function public.my_rewards()
returns table (
  prize public.spin_prize,
  edition smallint,
  won_at timestamptz,
  total integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.prize, s.edition, max(s.created_at), count(*)::integer
  from public.spins s
  where s.user_id = (select auth.uid())
  group by s.prize, s.edition
  order by max(s.created_at) desc;
$$;

revoke execute on function public.my_rewards() from public, anon;
grant execute on function public.my_rewards() to authenticated;
