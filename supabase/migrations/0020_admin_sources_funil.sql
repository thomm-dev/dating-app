-- Conserta a contagem por origem.
--
-- A 0019 contava, em "cadastros", toda linha da lista de espera. Só que a lista tem
-- gente que preencheu o formulário e nunca criou a senha: na base real eram 68 linhas
-- para 42 contas. O painel acabava mostrando a palavra "cadastros" com dois números
-- diferentes na mesma tela — o do topo (perfis) e o da tabela de origem (formulários) —,
-- que é o tipo de divergência que faz quem lê desconfiar do painel inteiro, e com razão.
--
-- Agora cada etapa é uma coluna própria, e nenhuma delas reusa o nome de outra:
--
--   forms     quem preencheu o formulário da landing (linha na lista de espera)
--   signups   desses, quem de fato criou a conta
--   onboarded desses, quem completou o perfil
--   pro       desses, quem assina
--
-- O retorno mudou de forma, então precisa de drop: `create or replace` não troca as
-- colunas de uma função que devolve tabela.
drop function if exists public.admin_sources();

create function public.admin_sources()
returns table (
  source text,
  leads integer,
  forms integer,
  signups integer,
  onboarded integer,
  pro integer
)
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
      count(*) as forms,
      count(w.user_id) as signups,
      count(*) filter (where p.onboarded_at is not null) as done,
      count(*) filter (where public.is_pro_now(p.is_pro, p.pro_until)) as pro
    from public.waitlist w
    left join public.profiles p on p.id = w.user_id
    group by 1
  )
  select
    coalesce(l.source, w.source),
    coalesce(l.n, 0)::integer,
    coalesce(w.forms, 0)::integer,
    coalesce(w.signups, 0)::integer,
    coalesce(w.done, 0)::integer,
    coalesce(w.pro, 0)::integer
  from l
  full join w on w.source = l.source
  order by coalesce(l.n, 0) + coalesce(w.forms, 0) desc, 1;
$$;

revoke execute on function public.admin_sources() from public, anon, authenticated;
grant execute on function public.admin_sources() to service_role;
