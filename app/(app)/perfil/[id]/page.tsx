import {
  BadgeCheck,
  Baby,
  Church,
  Eye,
  GraduationCap,
  Heart,
  MapPin,
  MessageCircle,
  Ruler,
  Settings,
  Star,
  UserPen,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { BackButton } from "@/components/back-button";
import { BottomNav } from "@/components/bottom-nav";
import { HobbyTags } from "@/components/hobby-tags";
import { LoopVideo } from "@/components/loop-video";
import { WhatsAppButton } from "@/components/whatsapp-button";
import { Wordmark } from "@/components/wordmark";
import { placeLabel, sameRegion, tagHobbies } from "@/lib/affinity";
import { APP_NAME, churchLabel, educationLabel } from "@/lib/config";
import { requireMember } from "@/lib/dal";
import { signPaths } from "@/lib/media";
import { whatsappUrl } from "@/lib/phone";
import { rewardLink } from "@/lib/rewards";
import { createClient } from "@/lib/supabase/server";
import type { Profile, ProfileStats, PublicProfile, RewardRow } from "@/lib/types";
import { ReportButton } from "./report-button";

export const metadata: Metadata = { title: "Perfil" };

const idSchema = z.uuid();

type ProfileDetails = PublicProfile & { is_match: boolean };

// Atividade na igreja, escolaridade e filhos. Fora do card do topo de propósito: lá cabem
// três linhas antes de ninguém ler nenhuma, e estes três são o assunto de quem já se
// interessou e desceu a tela.
//
// A seção inteira some quando a pessoa não preencheu nada — os três campos são opcionais, e
// um card com um rótulo só diria mais sobre o formulário do que sobre ela.
function DetailsCard({ person }: { person: ProfileDetails }) {
  const childrenLabel =
    typeof person.children !== "number"
      ? null
      : person.children === 0
        ? "Não tem filhos"
        : person.children === 1
          ? "1 filho"
          : `${person.children} filhos`;

  const rows = [
    { icon: Church, label: "Na igreja", value: person.church_role ?? null },
    { icon: GraduationCap, label: "Escolaridade", value: educationLabel(person.education ?? null) },
    { icon: Baby, label: "Filhos", value: childrenLabel },
  ].filter((row) => row.value !== null);

  if (rows.length === 0) return null;

  return (
    <section className="rounded-3xl bg-surface p-5">
      <h2 className="font-display text-xl font-semibold">Detalhes</h2>
      <dl className="mt-3 space-y-2.5">
        {rows.map(({ icon: Icon, label, value }) => (
          <div key={label} className="flex items-baseline gap-3">
            <Icon className="size-4 shrink-0 translate-y-0.5 text-coral" aria-hidden />
            <dt className="shrink-0 text-sm text-muted">{label}</dt>
            <dd className="min-w-0 flex-1 text-right text-sm font-medium break-words">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

// As métricas são de todo mundo. Sem elas (erro na RPC), a seção some em vez de virar paywall.
function StatsCard({ stats }: { stats: ProfileStats | null }) {
  if (!stats) return null;

  return (
    <section aria-label="Métricas do perfil" className="grid grid-cols-2 gap-3">
      <div className="rounded-3xl bg-surface p-5">
        <Eye className="size-5 text-coral" aria-hidden />
        <p className="mt-3 font-display text-3xl font-semibold tabular-nums">{stats.profile_views}</p>
        <p className="text-sm text-muted">Visitas ao perfil</p>
      </div>
      <Link href="/curtidas" className="rounded-3xl bg-surface p-5">
        <Heart className="size-5 text-coral" aria-hidden />
        <p className="mt-3 font-display text-3xl font-semibold tabular-nums">{stats.likes_received}</p>
        <p className="text-sm text-muted">Curtidas</p>
      </Link>
    </section>
  );
}

// Sequência de login, super likes guardados e o que a roleta já deu. Fica no próprio
// perfil porque é onde a pessoa volta para procurar: fechar a roleta não pode ser o fim do
// link do e-book.
async function RewardsCard({ profile }: { profile: Profile }) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_rewards");

  if (error) console.error("my_rewards", error);

  const rewards = (data as RewardRow[] | null) ?? [];
  const streak = profile.login_streak ?? 0;
  const wallet = profile.bonus_super_likes ?? 0;

  // Nada ganho e nenhuma sequência: não vale ocupar a tela.
  if (rewards.length === 0 && streak === 0 && wallet === 0) return null;

  const labels: Record<RewardRow["prize"], { label: string; action: string }> = {
    super_like: { label: "Super likes da roleta", action: "" },
    ebook: { label: "Estudo bíblico", action: "Baixar" },
    mentoria: { label: "Mentoria de relacionamento", action: "Falar no WhatsApp" },
  };

  return (
    <section aria-label="Meus prêmios" className="rounded-3xl bg-surface p-5">
      <h2 className="font-display text-xl font-semibold">Meus prêmios</h2>

      <div className="mt-3 flex items-center justify-center gap-4 text-center">
        <p className="flex-1">
          <span className="block font-display text-2xl font-semibold tabular-nums">{streak}</span>
          <span className="text-xs text-muted">
            {streak === 1 ? "dia seguido" : "dias seguidos"}
          </span>
        </p>
        <p className="flex-1">
          <span className="flex items-center justify-center gap-1 font-display text-2xl font-semibold tabular-nums">
            <Star className="size-4 fill-coral text-coral" aria-hidden />
            {wallet}
          </span>
          <span className="text-xs text-muted">
            {wallet === 1 ? "super like guardado" : "super likes guardados"}
          </span>
        </p>
      </div>

      {rewards.length > 0 && (
        <ul className="mt-4 space-y-2 text-left">
          {rewards.map((reward) => {
            const link = rewardLink(reward.prize, reward.edition);
            const copy = labels[reward.prize];

            return (
              // Uma linha por edição: quem ganhou três e-books diferentes precisa dos três
              // links, e a mesma edição repetida continua sendo uma linha só.
              <li
                key={`${reward.prize}-${reward.edition ?? 0}`}
                className="flex items-center justify-between gap-3 rounded-2xl bg-raised px-4 py-3"
              >
                <span className="min-w-0 text-sm">
                  <span className="block truncate font-semibold">
                    {copy.label}
                    {reward.edition ? ` nº ${reward.edition}` : ""}
                  </span>
                  <span className="text-xs text-muted">
                    {reward.total > 1 ? `${reward.total}x` : "Ganho na roleta"}
                  </span>
                </span>
                {copy.action && link && (
                  <a
                    href={link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shrink-0 rounded-full bg-coral px-3 py-1.5 text-xs font-semibold text-ink"
                  >
                    {copy.action}
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

async function Content({ params }: { params: PageProps<"/perfil/[id]">["params"] }) {
  const [{ id }, viewer] = await Promise.all([params, requireMember()]);
  if (!idSchema.safeParse(id).success) notFound();

  const supabase = await createClient();
  const isOwn = id === viewer.user.id;

  // A RLS devolve o contato só para quem é Pro: o número nunca chega aos outros.
  // No próprio perfil a terceira consulta traz as métricas; no dos outros, conta a visita.
  const [{ data: rows, error }, { data: contact }, extra] = await Promise.all([
    supabase.rpc("get_public_profile", { p_id: id }),
    supabase.from("profile_contacts").select("whatsapp").eq("user_id", id).maybeSingle(),
    isOwn ? supabase.rpc("my_insights") : supabase.rpc("record_profile_view", { p_id: id }),
  ]);

  if (error) console.error("get_public_profile", error);
  if (extra.error) console.error("profile extra", extra.error);

  const person = (rows as ProfileDetails[] | null)?.[0];
  if (!person) notFound();

  const urls = await signPaths([person.video_path, ...person.photo_paths]);

  const stats = isOwn ? ((extra.data as ProfileStats[] | null)?.[0] ?? null) : null;
  const displayName = person.nickname ?? person.name;
  const videoUrl = person.video_path ? urls[person.video_path] : undefined;
  const photos = person.photo_paths.flatMap((path) => (urls[path] ? [urls[path]] : []));
  const gallery = videoUrl ? photos : photos.slice(1);

  const greeting = `Oi, ${displayName}! Vi seu perfil no ${APP_NAME}.`;
  const whatsappHref = contact ? whatsappUrl(contact.whatsapp, greeting) : null;
  const canAskToMessage = !isOwn && (whatsappHref !== null || !viewer.profile.is_pro);
  const canChat = !isOwn && person.is_match;
  const bottomSpace = canChat ? "pb-44" : canAskToMessage ? "pb-28" : "pb-4";

  // No próprio perfil não há o que destacar.
  const hobbies = tagHobbies(isOwn ? [] : viewer.profile.hobbies, person.hobbies);
  const nearby = !isOwn && sameRegion(viewer.profile, person);
  const place = placeLabel(person);

  return (
    <>
      <header className="flex h-16 shrink-0 items-center justify-between px-5">
        <BackButton />
        <Wordmark />
        {isOwn ? (
          // Dois botões, e não um: editar é o que a pessoa vem fazer aqui e continua a um
          // toque; a engrenagem leva ao resto (assinatura, relato de problema, sair).
          <div className="flex items-center gap-2">
            <Link
              href="/perfil/editar"
              aria-label="Editar perfil"
              className="flex size-10 items-center justify-center rounded-full bg-surface text-cream transition hover:bg-raised"
            >
              <UserPen className="size-4" aria-hidden />
            </Link>
            <Link
              href="/perfil/configuracoes"
              aria-label="Configurações"
              className="flex size-10 items-center justify-center rounded-full bg-surface text-cream transition hover:bg-raised"
            >
              <Settings className="size-4" aria-hidden />
            </Link>
          </div>
        ) : (
          <ReportButton targetId={person.id} name={displayName} />
        )}
      </header>

      <div className={`flex-1 space-y-3 px-4 ${bottomSpace}`}>
        <section className="relative aspect-[4/5] overflow-hidden rounded-[2rem] bg-linear-to-b from-raised to-coral-deep/50">
          {videoUrl ? (
            <LoopVideo
              src={videoUrl}
              poster={photos[0]}
              className="absolute inset-0 size-full object-cover"
            />
          ) : photos[0] ? (
            <img src={photos[0]} alt="" className="absolute inset-0 size-full object-cover" />
          ) : null}

          <div className="absolute inset-x-0 bottom-0 h-2/5 bg-linear-to-t from-black/85 to-transparent" />

          <div className="absolute inset-x-0 bottom-0 p-5">
            <h1 className="flex items-center gap-2 font-display text-3xl font-semibold text-white">
              <span className="truncate">{displayName}</span>
              {person.age && <span className="shrink-0 font-normal">{person.age}</span>}
              <BadgeCheck className="size-6 shrink-0 text-coral" aria-label="Perfil aprovado" />
            </h1>
            {place && (
              <p className="mt-1 flex items-center gap-1 text-sm text-white/80">
                <MapPin className="size-3.5 shrink-0" aria-hidden />
                {place}
              </p>
            )}
            {person.height_cm && (
              <p className="mt-0.5 flex items-center gap-1 text-sm text-white/80">
                <Ruler className="size-3.5 shrink-0" aria-hidden />
                {(person.height_cm / 100).toFixed(2).replace(".", ",")} m
              </p>
            )}
            <div className="mt-2 flex flex-wrap gap-2 empty:hidden">
              {person.is_match && (
                <span className="flex items-center gap-1.5 rounded-full bg-coral px-3 py-1 text-xs font-semibold text-ink">
                  <Heart className="size-3 fill-current" aria-hidden />
                  Vocês deram match
                </span>
              )}
              {person.is_pro && (
                <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-white backdrop-blur">
                  Pro
                </span>
              )}
              <HobbyTags
                hobbies={hobbies}
                sameRegion={nearby}
                church={churchLabel(person.church)}
                sameChurch={!isOwn && person.church !== null && person.church === viewer.profile.church}
              />
            </div>
          </div>
        </section>

        {isOwn && <StatsCard stats={stats} />}

        {isOwn && (
          <Suspense fallback={null}>
            <RewardsCard profile={viewer.profile} />
          </Suspense>
        )}

        {person.bio && (
          <section className="rounded-3xl bg-surface p-5 text-center">
            <h2 className="font-display text-xl font-semibold">Sobre</h2>
            <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-muted">
              {person.bio}
            </p>
          </section>
        )}

        <DetailsCard person={person} />

        {gallery.map((url) => (
          <img
            key={url}
            src={url}
            alt={`Foto de ${displayName}`}
            className="w-full rounded-[2rem] object-cover"
          />
        ))}
      </div>

      {(canChat || canAskToMessage) && (
        <div className="pb-safe fixed inset-x-0 bottom-0 z-10 mx-auto w-full max-w-md bg-linear-to-t from-ink via-ink/90 to-transparent px-5 pt-8">
          <div className="mb-4 space-y-2">
            {canChat && (
              <Link
                href={`/conversas/${person.id}`}
                className="flex h-13 items-center justify-center gap-2 rounded-full bg-coral font-semibold text-ink transition active:scale-[0.98]"
              >
                <MessageCircle className="size-5" aria-hidden />
                Abrir conversa
              </Link>
            )}
            {canAskToMessage && <WhatsAppButton href={whatsappHref} />}
          </div>
        </div>
      )}

      {isOwn && (
        <div className="sticky bottom-0 bg-linear-to-t from-ink via-ink/90 to-transparent pt-4">
          <BottomNav active="perfil" />
        </div>
      )}
    </>
  );
}

function ProfileSkeleton() {
  return (
    <div className="flex-1 animate-pulse space-y-3 px-4 pt-16" aria-hidden>
      <div className="aspect-[4/5] rounded-[2rem] bg-surface" />
      <div className="h-28 rounded-3xl bg-surface" />
    </div>
  );
}

export default function ProfilePage({ params }: PageProps<"/perfil/[id]">) {
  return (
    <main className="pt-safe flex flex-1 flex-col">
      <Suspense fallback={<ProfileSkeleton />}>
        <Content params={params} />
      </Suspense>
    </main>
  );
}
