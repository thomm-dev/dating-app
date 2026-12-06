-- Mensagem do dia.
--
-- Uma notificação por manhã, com um versículo sorteado de uma lista fixa que vive no código
-- (`lib/daily-message.ts`). Os textos não estão no banco de propósito: é conteúdo editorial,
-- que passa por revisão em commit, e não dado que alguém cria pela tela.
--
-- O que o banco guarda é o que o código não consegue garantir sozinho: qual mensagem saiu em
-- qual dia. Serve para duas coisas — não repetir a mesma frase a cada semana, e não enviar
-- duas vezes no mesmo dia. A chave primária é a data: o segundo disparo do dia bate no
-- índice único e o cron sabe que já enviou, mesmo que a plataforma chame a rota de novo.

create table public.daily_messages (
  sent_on date primary key default public.today_br(),
  -- A `key` da mensagem em `lib/daily-message.ts`. Texto, e não índice: reordenar a lista
  -- não pode mudar o histórico.
  message_key text not null check (char_length(message_key) between 1 and 60),
  -- Quantos aparelhos receberam. Só para conferência: é o número que mostra se a entrega
  -- caiu de um dia para o outro.
  sent_to integer,
  created_at timestamptz not null default now()
);

comment on table public.daily_messages is
  'Uma linha por dia em que a mensagem do dia foi enviada. Quem grava é o cron, com a chave de serviço.';

revoke all on table public.daily_messages from public, anon, authenticated;
grant all on table public.daily_messages to service_role;

-- Receber ou não a mensagem do dia. Começa ligada: quem autorizou notificação autorizou
-- para ser avisado, e não ligar sozinho deixaria a feature invisível. Mas tem que haver
-- como desligar — sem isso, a saída de quem se incomoda é bloquear a notificação no
-- navegador, e aí a pessoa perde também o aviso de curtida e de mensagem, que não voltam.
alter table public.profiles
  add column daily_message boolean not null default true;

grant update (daily_message) on public.profiles to authenticated;

-- Para quem o cron envia. Função, e não consulta no app: junta inscrição com perfil, e a
-- chave de serviço passa por cima da RLS — é melhor que a regra de quem recebe esteja escrita
-- em um lugar só, no banco, do que montada em filtro no servidor do app.
create function public.daily_message_targets()
returns table (endpoint text, p256dh text, auth text)
language sql
stable
set search_path = ''
as $$
  select s.endpoint, s.p256dh, s.auth
  from public.push_subscriptions s
  join public.profiles p on p.id = s.user_id
  where p.onboarded_at is not null
    and p.blocked_at is null
    and p.daily_message;
$$;

revoke execute on function public.daily_message_targets() from public, anon, authenticated;
grant execute on function public.daily_message_targets() to service_role;
