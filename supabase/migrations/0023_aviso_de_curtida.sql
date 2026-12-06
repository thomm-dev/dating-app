-- Curtida comum passa a avisar quem recebeu.
--
-- Até aqui só match e mensagem geravam notificação: quem era curtido só descobria abrindo
-- o próprio perfil ou a tela "Quem te curtiu". Quem não passava por lá não ficava sabendo
-- de nada — e é a curtida que faz a pessoa voltar.
--
-- O banco entra nisso por um motivo só: dizer se a curtida é nova. O `on conflict` da
-- `record_swipe` deixa reescrever o mesmo par quantas vezes quiser, e o server action é
-- alcançável por POST direto, sem passar pela tela. Sem este campo, chamar a action dez
-- vezes no mesmo alvo mandaria dez notificações para a mesma pessoa.
--
-- A condição não é nova: era a primeira metade do cálculo do match, que agora tem nome.
-- Curtir de novo quem já estava curtido não é curtida nova; voltar a curtir quem tinha
-- sido dispensado, sim.
--
-- `create or replace` basta: o retorno é jsonb, e a assinatura não mudou.

create or replace function public.record_swipe(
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
  liked_now boolean;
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
      'liked_now', false,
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
      'liked_now', false,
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

  -- Curtir de novo quem já estava curtido não é curtida nova, e por isso também não é
  -- match novo. É o que o app usa para não avisar duas vezes a mesma pessoa.
  liked_now := p_action = 'like' and not coalesce(already_liked, false);

  is_match := liked_now and exists (
    select 1 from public.swipes s
    where s.swiper_id = p_target and s.target_id = me and s.action = 'like'
  );

  return jsonb_build_object(
    'status', 'ok',
    'match', is_match,
    'liked_now', liked_now,
    'pro', pro,
    'swipes_left', case when max_swipes is null then null else greatest(max_swipes - used_swipes, 0) end,
    'supers_left', greatest(max_supers - used_supers, 0) + bonus,
    'supers_bonus', bonus
  );
end;
$$;
