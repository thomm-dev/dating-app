import { LogOut, Megaphone, Smartphone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/entrar/actions";
import { Wordmark } from "@/components/wordmark";
import { requireAdmin } from "@/lib/dal";
import { createAdminClient } from "@/lib/supabase/admin";
import type { WaitlistEntry, WaitlistStatus } from "@/lib/types";
import { enterApp } from "./actions";
import { AdminList } from "./admin-list";

export const metadata: Metadata = {
  title: "Painel",
  robots: { index: false, follow: false },
};

const LIST_LIMIT = 200;

// Sem fila de aprovação não há "pendentes": todo cadastro já sai aprovado. Sobraram as
// duas visões que importam — quem entrou pela landing e quem de fato montou o perfil —
// mais os bloqueados, que precisam ficar visíveis para dar para desfazer.
type View = "aprovados" | "ativos" | "bloqueados";

const VIEWS: { view: View; label: string; empty: string }[] = [
  { view: "aprovados", label: "Aprovados", empty: "Ninguém se cadastrou ainda." },
  { view: "ativos", label: "Ativos", empty: "Ninguém completou o perfil ainda." },
  { view: "bloqueados", label: "Bloqueados", empty: "Ninguém bloqueado." },
];

/** `status` da lista de espera que contam como cadastro válido. */
const SIGNED_UP: WaitlistStatus[] = ["pending", "approved", "activated"];

type Enriched = WaitlistEntry & { isPro: boolean; isBlocked: boolean; isOnboarded: boolean };

/** Junta cada linha da lista de espera com o estado do perfil, quando já existe conta. */
async function enrich(entries: WaitlistEntry[]): Promise<Enriched[]> {
  const userIds = entries.flatMap((entry) => (entry.user_id ? [entry.user_id] : []));
  if (userIds.length === 0) {
    return entries.map((entry) => ({ ...entry, isPro: false, isBlocked: false, isOnboarded: false }));
  }

  const { data: profiles } = await createAdminClient()
    .from("profiles")
    .select("id, is_pro, blocked_at, onboarded_at")
    .in("id", userIds);

  const byId = new Map((profiles ?? []).map((profile) => [profile.id, profile]));

  return entries.map((entry) => {
    const profile = entry.user_id ? byId.get(entry.user_id) : undefined;
    return {
      ...entry,
      isPro: profile?.is_pro === true,
      isBlocked: Boolean(profile?.blocked_at) || entry.status === "rejected",
      // "Ativo" é perfil completo, não conta criada: são coisas diferentes, e quem só
      // criou a senha e parou no meio do onboarding não está usando o app.
      isOnboarded: Boolean(profile?.onboarded_at),
    };
  });
}

async function loadEntries(view: View) {
  const admin = createAdminClient();

  const query = admin
    .from("waitlist")
    .select("id, name, email, phone, status, invite_expires_at, approved_at, user_id, created_at")
    .order("created_at", { ascending: false })
    .limit(LIST_LIMIT);

  const { data, error } = await (view === "bloqueados"
    ? query.eq("status", "rejected")
    : query.in("status", SIGNED_UP));

  if (error) {
    console.error("loadEntries", error);
    return null;
  }

  const enriched = await enrich(data as WaitlistEntry[]);

  // O filtro de perfil completo e o de bloqueio dependem da tabela de perfis, que a
  // consulta acima não alcança: por isso a separação acontece aqui.
  if (view === "ativos") return enriched.filter((entry) => entry.isOnboarded && !entry.isBlocked);
  if (view === "bloqueados") return enriched.filter((entry) => entry.isBlocked);
  return enriched.filter((entry) => !entry.isBlocked);
}

async function loadCounts() {
  const counts = await Promise.all(VIEWS.map(({ view }) => loadEntries(view)));
  return counts.map((entries) => entries?.length ?? 0);
}

async function Content({ searchParams }: { searchParams: PageProps<"/admin">["searchParams"] }) {
  await requireAdmin();

  const params = await searchParams;
  const current = VIEWS.find(({ view }) => view === params.status) ?? VIEWS[0];
  const [entries, counts] = await Promise.all([loadEntries(current.view), loadCounts()]);

  return (
    <>
      <nav aria-label="Filtrar por status" className="scrollbar-none -mx-5 flex gap-2 overflow-x-auto px-5">
        {VIEWS.map(({ view, label }, index) => (
          <Link
            key={view}
            href={`/admin?status=${view}`}
            aria-current={view === current.view ? "page" : undefined}
            className={`flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold transition ${
              view === current.view ? "bg-cream text-ink" : "bg-surface text-muted"
            }`}
          >
            {label}
            <span className="tabular-nums opacity-70">{counts[index]}</span>
          </Link>
        ))}
      </nav>

      <div className="mt-5">
        {entries === null ? (
          <p role="alert" className="rounded-3xl bg-surface p-6 text-center text-sm text-muted">
            Não deu para carregar a lista. Atualize a página.
          </p>
        ) : (
          <AdminList entries={entries} emptyMessage={current.empty} />
        )}
      </div>
    </>
  );
}

function AdminSkeleton() {
  return (
    <div className="animate-pulse space-y-3" aria-hidden>
      <div className="h-10 w-full rounded-full bg-surface" />
      <div className="h-32 rounded-3xl bg-surface" />
      <div className="h-32 rounded-3xl bg-surface" />
    </div>
  );
}

export default function AdminPage({ searchParams }: PageProps<"/admin">) {
  return (
    <main className="pt-safe pb-safe mx-auto w-full max-w-2xl flex-1 px-5">
      <header className="flex items-center justify-between py-5">
        <div className="flex items-baseline gap-3">
          <Wordmark />
          <span className="text-sm text-muted">Painel</span>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/admin/anuncios"
            className="flex h-10 items-center justify-center gap-2 rounded-full bg-surface px-4 text-sm font-semibold text-cream transition hover:bg-raised"
          >
            <Megaphone className="size-4" aria-hidden />
            Anúncios
          </Link>
          <form action={enterApp}>
            <button
              type="submit"
              className="flex h-10 items-center justify-center gap-2 rounded-full bg-cream px-4 text-sm font-semibold text-ink transition"
            >
              <Smartphone className="size-4" aria-hidden />
              Ir para o app
            </button>
          </form>
          <form action={signOut}>
            <button
              type="submit"
              aria-label="Sair"
              className="flex size-10 items-center justify-center rounded-full bg-surface text-muted transition hover:text-cream"
            >
              <LogOut className="size-4" aria-hidden />
            </button>
          </form>
        </div>
      </header>

      <div className="pb-10">
        <Suspense fallback={<AdminSkeleton />}>
          <Content searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
