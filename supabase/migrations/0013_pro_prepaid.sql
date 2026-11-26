-- A loja no AbacatePay não tem cartão nem Pix Automático liberados, então assinatura
-- recorrente não abre checkout. O Pro passa a ser pré-pago: cobrança avulsa no Pix que
-- dá 30 dias de acesso.
--
-- O problema que isso cria: cobrança avulsa nunca manda evento de cancelamento. Até aqui
-- `profiles.is_pro` era um booleano que só desligava quando o provedor avisava. Sem data
-- de validade, quem pagasse uma vez teria Pro para sempre.

alter table public.profiles
  add column if not exists pro_until timestamptz;

comment on column public.profiles.pro_until is
  'Até quando o Pro vale. NULL = sem validade (Pro dado pelo admin). Passado = expirado, mesmo que is_pro ainda esteja true.';

-- Quem está ativo agora e os vencimentos próximos, que é o que a expiração varre.
create index if not exists profiles_pro_until_idx
  on public.profiles (pro_until)
  where is_pro;

-- `public.is_pro()` guarda as políticas de RLS. Passa a conferir a validade: mesmo que o
-- booleano fique para trás porque ninguém rodou a limpeza, quem venceu perde o acesso aos
-- dados na mesma hora. É a trava que não depende de agendador nenhum.
create or replace function public.is_pro()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select p.is_pro and (p.pro_until is null or p.pro_until > now())
      from public.profiles p
      where p.id = (select auth.uid())
    ),
    false
  );
$$;

-- Apaga o booleano de quem venceu. O acesso a dados já está protegido pela função acima;
-- isto é o que tira o selo de Pro que as outras pessoas veem nas telas.
--
-- Sem pg_cron de propósito: o projeto não usa extensão nenhuma e o teste de migração roda
-- em PGlite, que não tem agendador. Quem chama é o app, quando carrega o próprio perfil,
-- e dá para chamar em massa daqui se um dia houver um agendador.
create or replace function public.expire_pro()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  affected integer;
begin
  update public.profiles
  set is_pro = false
  where is_pro
    and pro_until is not null
    and pro_until <= now();

  get diagnostics affected = row_count;
  return affected;
end;
$$;

-- De `public`, e não de `anon, authenticated`: o Postgres concede EXECUTE a PUBLIC por
-- padrão, e revogar só dos papéis nomeados não tira essa concessão — a função continuaria
-- aberta. Como é `security definer`, qualquer um logado se daria Pro de graça.
revoke all on function public.expire_pro() from public;
-- O service_role não herda nada de PUBLIC depois do revoke, e é com ele que o app roda a
-- limpeza. Sem esta linha a função existe e ninguém consegue chamar.
grant execute on function public.expire_pro() to service_role;

-- Soma um período de Pro. Em SQL, e não no app, por dois motivos: é uma leitura seguida de
-- escrita que precisa ser atômica, e `greatest` resolve o caso de quem renova antes de
-- vencer — soma ao que ainda falta em vez de jogar fora os dias restantes.
create or replace function public.grant_pro_days(p_user_id uuid, p_days integer)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_until timestamptz;
begin
  if p_days is null or p_days <= 0 then
    raise exception 'p_days precisa ser positivo';
  end if;

  update public.profiles
  set
    is_pro = true,
    pro_until = greatest(coalesce(pro_until, now()), now()) + make_interval(days => p_days)
  where id = p_user_id
  returning pro_until into new_until;

  return new_until;
end;
$$;

-- Mesmo motivo: revogar de PUBLIC é o que fecha a função. Só o service role chama.
revoke all on function public.grant_pro_days(uuid, integer) from public;
-- Quem chama é o webhook, com a chave de serviço. Sem este grant, o pagamento é
-- confirmado e o Pro nunca liga: a função responde "permission denied".
grant execute on function public.grant_pro_days(uuid, integer) to service_role;

-- Quem já é Pro hoje veio da assinatura recorrente, que continua valendo pelas regras
-- antigas enquanto o provedor não mandar o cancelamento: fica sem validade, como o
-- Pro dado pelo admin. Nenhum acesso é perdido nesta migração.
