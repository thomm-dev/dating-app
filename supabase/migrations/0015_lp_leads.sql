-- A `/lp` passa a ter um passo antes do grupo: nome e idade. Até aqui o clique no botão
-- ia direto para o WhatsApp e não sobrava nada nosso — quem entrou no grupo só existia
-- como número no relatório da Meta, sem jeito de reconhecer a mesma pessoa quando ela
-- voltasse para criar a conta.
--
-- Tabela própria, e não a `waitlist`: aqui não há e-mail nem telefone, ninguém recebe
-- convite e nada disso vira conta. Misturar as duas obrigaria a afrouxar os `not null`
-- da lista de espera, que são o que garante que todo mundo lá dá para convidar.

create table public.lp_leads (
  -- O id é texto, e não uuid, porque ele é feito para ser lido e cruzado fora do banco:
  -- a primeira metade diz quando o lead entrou (UTC) e a segunda garante que não colide.
  -- Formato: DDMMAAAA-HHMM-<uuid>. Vai junto para a Meta como external_id.
  lead_id text primary key
    check (lead_id ~ '^[0-9]{8}-[0-9]{4}-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  name text not null check (char_length(name) between 2 and 80),
  -- O formulário só oferece de 18 a 60; o banco repete o limite porque o POST da action
  -- é alcançável sem passar pela tela.
  age smallint not null check (age between 18 and 60),
  -- Mesma forma da `waitlist`: utm_* e click ids como vieram da URL do anúncio.
  attribution jsonb not null default '{}'::jsonb,
  landing_referrer text,
  created_at timestamptz not null default now()
);

comment on table public.lp_leads is
  'Quem preencheu o formulário da /lp antes de ir para o grupo do WhatsApp. Não é lista de espera nem conta.';
comment on column public.lp_leads.lead_id is
  'DDMMAAAA-HHMM-<uuid>, em UTC. É o mesmo valor mandado à Meta como external_id e guardado no navegador para reaparecer no cadastro.';

-- O relatório da campanha é sempre "origem x período".
create index lp_leads_utm_source_idx
  on public.lp_leads ((attribution ->> 'utm_source'), created_at desc);

-- A ponte entre o lead da landing e a pessoa que de fato começou a usar o app. Sem ela o
-- `lead_id` morreria no WhatsApp: o cadastro acontece noutra página, dias depois, e não
-- tem nenhum campo em comum com o formulário da /lp.
--
-- Sem chave estrangeira de propósito: o valor chega do `localStorage` do navegador, que
-- pode guardar um id de uma limpeza de tabela atrás ou de um ambiente de teste. Com FK,
-- um id órfão faria o cadastro inteiro falhar — e perder um cruzamento de relatório é
-- muito mais barato do que perder a conta de alguém.
alter table public.waitlist
  add column if not exists lead_id text;

comment on column public.waitlist.lead_id is
  'Lead da /lp que originou este cadastro, quando o navegador ainda tinha o id guardado. NULL = veio por outro caminho.';

create index if not exists waitlist_lead_idx on public.waitlist (lead_id)
  where lead_id is not null;

-- RLS ligada e sem nenhuma policy: ninguém lê nem escreve pelo cliente. O formulário da
-- landing grava pela service role, dentro do server action.
alter table public.lp_leads enable row level security;

revoke all on table public.lp_leads from anon, authenticated;
grant all on table public.lp_leads to service_role;
