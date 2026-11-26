-- A landing vai receber tráfego pago. Sem guardar de onde veio cada lead, não dá para
-- saber qual criativo paga a si mesmo: o relatório da Meta conta cliques, não quem foi
-- aprovado depois. Um jsonb em vez de cinco colunas porque cada rede inventa o seu
-- parâmetro (fbclid, gclid, ttclid) e não vale uma migração por rede.
alter table public.waitlist
  add column if not exists attribution jsonb not null default '{}'::jsonb,
  add column if not exists landing_referrer text;

comment on column public.waitlist.attribution is
  'utm_* e click ids lidos da URL da landing, como vieram. Nada aqui é confiável: é o que o anúncio escreveu.';

-- O funil é sempre "origem x período": o índice acompanha a consulta do relatório.
create index if not exists waitlist_utm_source_idx
  on public.waitlist ((attribution ->> 'utm_source'), created_at desc);
