import { Crown, Lock, Star } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BackButton } from "@/components/back-button";
import { BottomNav } from "@/components/bottom-nav";
import { PersonGrid } from "@/components/person-grid";
import { PRO_PRICE_LABEL } from "@/lib/config";
import { requireMember } from "@/lib/dal";
import { signPaths } from "@/lib/media";
import { createClient } from "@/lib/supabase/server";
import type { LikerProfile, ProfileStats } from "@/lib/types";

export const metadata: Metadata = { title: "Quem te curtiu" };

// Quem está escondido atrás do Pro.
//
// Antes aqui havia só o número ("mais 4 pessoas curtiram você"), e número não dá vontade
// de assinar: ninguém imagina quatro pessoas. Agora cada uma tem o seu lugar na grade,
// coberta, e o que falta ver fica do tamanho que é.
//
// O borrão é uma cobertura, não a foto da pessoa desfocada — e isso não é detalhe de
// implementação: borrão de CSS é reversível em dois cliques no navegador, então mandar a
// foto e o nome de verdade para o aparelho de quem não assina seria entregar justamente o
// que a assinatura vende. Daí o texto dizer que as fotos aparecem com o Pro, em vez de
// deixar parecer que estão ali embaixo do desfoque.
const LOCKED_TILES = 6;

function LockedTile() {
  return (
    <li className="relative aspect-[3/4] overflow-hidden rounded-3xl bg-linear-to-b from-raised to-coral-deep/50">
      {/* Manchas desfocadas no lugar de onde estaria o rosto: a silhueta de um card de
          pessoa, sem ser a de ninguém. */}
      <span className="absolute -top-6 left-1/2 size-24 -translate-x-1/2 rounded-full bg-cream/15 blur-xl" />
      <span className="absolute bottom-8 -left-4 size-28 rounded-full bg-coral/25 blur-2xl" />
      <span className="absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t from-black/85 to-transparent" />
      <span className="absolute inset-x-0 bottom-0 flex items-center gap-2 p-4">
        <span className="h-3.5 w-20 rounded-full bg-white/70 blur-[5px]" />
        <span className="h-3.5 w-5 rounded-full bg-white/50 blur-[5px]" />
      </span>
      <Lock className="absolute top-3 right-3 size-4 text-white/70" aria-hidden />
    </li>
  );
}

function LockedCard({ hidden }: { hidden: number }) {
  return (
    <section aria-labelledby="locked-title" className="space-y-3">
      <ul className="grid grid-cols-2 gap-3" aria-hidden>
        {Array.from({ length: Math.min(hidden, LOCKED_TILES) }, (_, index) => (
          <LockedTile key={index} />
        ))}
      </ul>

      <Link
        href="/pro"
        className="block rounded-3xl bg-surface p-6 text-center transition active:scale-[0.99]"
      >
        <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-coral/15 text-coral">
          <Crown className="size-5" aria-hidden />
        </span>
        <p id="locked-title" className="mt-3 font-display text-xl font-semibold">
          {hidden === 1 ? "Mais 1 pessoa curtiu você" : `Mais ${hidden} pessoas curtiram você`}
        </p>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          No plano gratuito só aparece quem mandou super like. As fotos e os nomes de quem
          curtiu você aparecem quando você assina o Pro.
        </p>
        <span className="mt-4 inline-flex h-11 items-center justify-center rounded-full bg-coral px-5 text-sm font-semibold text-ink">
          Conhecer o Pro
        </span>
        <span className="mt-2 block text-xs text-muted">{PRO_PRICE_LABEL}</span>
      </Link>
    </section>
  );
}

async function LikerList() {
  const { profile } = await requireMember();

  const supabase = await createClient();
  // As métricas contam todas as curtidas; a lista, só as que esta pessoa pode ver. A
  // diferença é o que está atrás do paywall.
  const [{ data, error }, { data: stats }] = await Promise.all([
    supabase.rpc("my_likers"),
    supabase.rpc("my_insights"),
  ]);

  if (error) {
    console.error("my_likers", error);
    return (
      <p role="alert" className="rounded-3xl bg-surface p-6 text-center text-sm text-muted">
        Não deu para carregar suas curtidas. Atualize a página.
      </p>
    );
  }

  const likers = data as LikerProfile[];
  const received = Number((stats as ProfileStats[] | null)?.[0]?.likes_received ?? 0);
  const hidden = profile.is_pro ? 0 : Math.max(received - likers.length, 0);

  if (likers.length === 0 && hidden === 0) {
    return (
      <p className="rounded-3xl bg-surface p-6 text-center text-sm text-muted">
        Quando alguém curtir você, aparece aqui.
      </p>
    );
  }

  const urls = await signPaths(likers.map((liker) => liker.photo_paths[0]));

  return (
    <div className="space-y-4">
      {!profile.is_pro && likers.length > 0 && (
        <p className="flex items-center justify-center gap-1.5 text-xs text-muted">
          <Star className="size-3.5 fill-coral text-coral" aria-hidden />
          Quem manda super like aparece mesmo no plano gratuito
        </p>
      )}

      {likers.length > 0 && (
        <PersonGrid
          people={likers.map((liker) => ({
            id: liker.id,
            label: liker.nickname ?? liker.name,
            age: liker.age,
            photoUrl: urls[liker.photo_paths[0]],
          }))}
        />
      )}

      {hidden > 0 && <LockedCard hidden={hidden} />}
    </div>
  );
}

function LikersSkeleton() {
  return (
    <div className="grid animate-pulse grid-cols-2 gap-3" aria-hidden>
      <div className="aspect-[3/4] rounded-3xl bg-surface" />
      <div className="aspect-[3/4] rounded-3xl bg-surface" />
    </div>
  );
}

export default function LikersPage() {
  return (
    <main className="pt-safe flex flex-1 flex-col">
      <header className="flex items-center gap-3 px-5 py-5">
        <BackButton fallback="/perfil" />
        <h1 className="font-display text-3xl font-semibold">Quem te curtiu</h1>
      </header>

      <div className="flex-1 px-4 pb-4">
        <Suspense fallback={<LikersSkeleton />}>
          <LikerList />
        </Suspense>
      </div>

      <div className="sticky bottom-0 bg-linear-to-t from-ink via-ink/90 to-transparent pt-4">
        <BottomNav active="perfil" />
      </div>
    </main>
  );
}
