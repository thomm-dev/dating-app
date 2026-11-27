-- O cadastro deixa de passar por aprovação humana: quem preenche o formulário da landing
-- recebe o convite na hora. Some a fila de pendentes, e com ela a única barreira que
-- existia contra perfil falso.
--
-- O que entra no lugar é a possibilidade de tirar alguém depois. Até aqui "Recusar" só
-- mexia na linha da lista de espera e se recusava a agir em quem já tinha conta — ou seja,
-- não bloqueava ninguém de verdade.

alter table public.profiles
  add column if not exists blocked_at timestamptz;

comment on column public.profiles.blocked_at is
  'Quando o perfil foi bloqueado pela equipe. NULL = ativo. Bloquear não apaga nada: é reversível, e conversas e matches continuam no banco.';

create index if not exists profiles_blocked_idx
  on public.profiles (blocked_at)
  where blocked_at is not null;

-- `public.is_member()` é a porta de entrada das políticas de RLS: dez políticas chamam ela.
-- Passando a conferir o bloqueio aqui, quem é bloqueado perde acesso a tudo de uma vez —
-- deck, conversas, stories, eventos — sem precisar tocar em cada política.
--
-- É o que faz o bloqueio valer de verdade: checar só no app deixaria o token da pessoa
-- continuar lendo dados direto pela API.
create or replace function public.is_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and blocked_at is null
  );
$$;
