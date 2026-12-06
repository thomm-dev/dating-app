-- A aba de vídeos curtos.
--
-- O app não hospeda vídeo de terceiro: cada linha aqui é um LINK, e quem toca é a plataforma
-- de origem. Guardar o arquivo seria reprodução de obra protegida sem autorização, contra a
-- LDA e contra o termo de uso das quatro plataformas — e com anúncio do nosso lado não há
-- argumento de citação que segure.
--
-- Quem cadastra é a equipe, no painel. Ninguém posta de dentro do app: sem curadoria, uma
-- aba de vídeo em app de relacionamento vira o canal de divulgação de quem descobrir primeiro.

create type public.video_source as enum ('youtube', 'tiktok', 'instagram', 'kwai');

create table public.videos (
  id uuid primary key default gen_random_uuid(),
  source public.video_source not null,
  -- O id na plataforma. Com o par (source, external_id) único, colar o mesmo link duas
  -- vezes não cria duas linhas — e o link do botão de compartilhar vem cheio de parâmetro
  -- de rastreio, então comparar a URL inteira não resolveria.
  external_id text not null check (char_length(external_id) between 1 and 60),
  url text not null check (url like 'https://%' and char_length(url) <= 600),
  title text check (char_length(title) between 1 and 120),
  author text check (char_length(author) between 1 and 80),
  -- A capa é copiada para o Storage do app, na pasta videos/. A URL que o TikTok e o
  -- Instagram devolvem expira em horas; a do YouTube não expira, mas depender disso seria
  -- deixar a aba quebrar sozinha um dia.
  thumbnail_path text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (source, external_id)
);

comment on table public.videos is
  'Links de vídeos curtos exibidos na aba Vídeos. Cadastrados pela equipe; o vídeo fica na plataforma de origem.';

-- O feed é sempre "o que está ativo, do mais novo para o mais velho".
create index videos_feed_idx on public.videos (created_at desc) where active;

alter table public.videos enable row level security;

-- Leitura para quem é membro, e só do que está ativo: pausar um vídeo tem de tirá-lo da
-- aba na mesma hora, sem depender do app filtrar.
create policy "membro vê os vídeos ativos" on public.videos
  for select to authenticated
  using (public.is_member() and active);

revoke all on table public.videos from anon, authenticated;
grant select on table public.videos to authenticated;
grant all on table public.videos to service_role;
