-- Login diário: sequência e roleta.
--
--   * Abrir o app conta um login por dia (00h de Brasília, como o resto dos limites).
--   * Pulou um dia, a sequência zera.
--   * A cada 3 dias seguidos, 1 super like cai na carteira (`profiles.bonus_super_likes`,
--     criada na 0016).
--   * Todo dia a pessoa tem 1 giro na roleta: super like, e-book de estudo bíblico ou
--     mentoria de relacionamento.
--
-- O prêmio é sorteado aqui, nunca no cliente: sorteio no front é só uma animação, e quem
-- chama a API direto escolheria o próprio prêmio. A tela recebe o resultado pronto e anima
-- a roleta até ele.
--
-- Onde ficam os prêmios que não são super like: o e-book é um link (EBOOK_URL) e a mentoria
-- é uma conversa no WhatsApp da equipe (MENTORIA_WHATSAPP). Os dois moram no .env do app,
-- não no banco — trocar o link não deve exigir migration.

create type public.spin_prize as enum ('super_like', 'ebook', 'mentoria');

alter table public.profiles
  add column if not exists login_streak integer not null default 0
    check (login_streak >= 0),
  add column if not exists last_login_on date;

comment on column public.profiles.login_streak is
  'Dias seguidos de login, em data de Brasília. Zera quando a pessoa pula um dia.';
comment on column public.profiles.last_login_on is
  'Último dia (Brasília) em que o check-in rodou. É o que impede contar duas vezes no mesmo dia.';

-- Um giro por pessoa por dia, garantido pela unique: dois toques no botão ao mesmo tempo
-- não viram dois prêmios.
create table public.spins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  prize public.spin_prize not null,
  spun_on date not null,
  created_at timestamptz not null default now(),
  unique (user_id, spun_on)
);

create index spins_user_idx on public.spins (user_id, created_at desc);

alter table public.spins enable row level security;

-- Sem policy, como stories e mensagens: só as funções abaixo tocam na tabela. O histórico
-- sai pela `my_rewards`.
revoke all on table public.spins from public, anon, authenticated;
grant all on table public.spins to service_role;

-- O dia da sequência é o mesmo dia dos limites de swipe: 00h de Brasília.
create or replace function public.today_br()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'America/Sao_Paulo')::date;
$$;

-- Chamada quando o app abre. É idempotente no dia: repetir não adianta sequência nem prêmio.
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

  -- `for update` porque duas abas abrindo juntas contariam o mesmo dia duas vezes.
  select p.last_login_on, p.login_streak, p.bonus_super_likes
  into last_on, streak, bonus
  from public.profiles p
  where p.id = me
  for update;

  if last_on is distinct from today then
    -- Ontem continua a sequência; qualquer outro dia recomeça do 1.
    streak := case when last_on = today - 1 then coalesce(streak, 0) + 1 else 1 end;

    -- Fechou mais um trio de dias: 1 super like na carteira.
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
    -- Quantos dias faltam para o próximo super like da sequência.
    'to_reward', 3 - (streak % 3),
    'earned_super_like', earned,
    'can_spin', not exists (
      select 1 from public.spins s where s.user_id = me and s.spun_on = today
    ),
    'bonus_super_likes', bonus
  );
end;
$$;

-- Gira a roleta. Pesos: mentoria 7%, e-book 46%, super like 47%.
--
-- Ganhar de novo o e-book ou a mentoria que a pessoa já tem não é prêmio nenhum, então
-- nesse caso o giro vira super like. É o que mantém a roleta valendo alguma coisa no
-- segundo mês sem precisar de estoque de prêmio novo.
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
  had_ebook boolean;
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

  select
    exists (select 1 from public.spins s where s.user_id = me and s.prize = 'ebook'),
    exists (select 1 from public.spins s where s.user_id = me and s.prize = 'mentoria')
  into had_ebook, had_mentoria;

  if (prize = 'ebook' and had_ebook) or (prize = 'mentoria' and had_mentoria) then
    prize := 'super_like';
  end if;

  begin
    insert into public.spins (user_id, prize, spun_on) values (me, prize, today);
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
    'can_spin', false,
    'bonus_super_likes', bonus
  );
end;
$$;

-- O que a pessoa já ganhou. Sem isto, fechar a roleta perderia o link do e-book para sempre.
create or replace function public.my_rewards()
returns table (
  prize public.spin_prize,
  won_at timestamptz,
  total integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.prize, max(s.created_at), count(*)::integer
  from public.spins s
  where s.user_id = (select auth.uid())
  group by s.prize
  order by max(s.created_at) desc;
$$;

-- Grants -------------------------------------------------------------------------

revoke execute on function
  public.today_br(),
  public.check_in(),
  public.spin_wheel(),
  public.my_rewards()
from public, anon;

revoke execute on function public.today_br() from authenticated;

grant execute on function
  public.check_in(),
  public.spin_wheel(),
  public.my_rewards()
to authenticated;
