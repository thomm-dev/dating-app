import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/dal";
import { createAdminClient } from "@/lib/supabase/admin";
import type { BugRow, ReportRow } from "@/lib/types";
import { AdminHeader } from "../admin-header";
import { BugList, ReportList } from "./report-list";

export const metadata: Metadata = {
  title: "Denúncias",
  robots: { index: false, follow: false },
};

const LIST_LIMIT = 200;

// Duas filas na mesma tela, porque são a mesma rotina da equipe: abrir o painel e ver o
// que chegou de dentro do app. Separá-las em duas abas faria uma das duas nunca ser aberta.
type View = "denuncias" | "bugs";

const VIEWS: { view: View; label: string }[] = [
  { view: "denuncias", label: "Denúncias" },
  { view: "bugs", label: "Problemas" },
];

async function load() {
  const admin = createAdminClient();

  const [reports, bugs] = await Promise.all([
    admin.rpc("admin_reports", { p_limit: LIST_LIMIT }),
    admin.rpc("admin_bugs", { p_limit: LIST_LIMIT }),
  ]);

  if (reports.error) console.error("admin_reports", reports.error);
  if (bugs.error) console.error("admin_bugs", bugs.error);

  return {
    reports: (reports.data as ReportRow[] | null) ?? [],
    bugs: (bugs.data as BugRow[] | null) ?? [],
    failed: Boolean(reports.error || bugs.error),
  };
}

async function Content({
  searchParams,
}: {
  searchParams: PageProps<"/admin/denuncias">["searchParams"];
}) {
  await requireAdmin();

  const [params, { reports, bugs, failed }] = await Promise.all([searchParams, load()]);
  const current = VIEWS.find(({ view }) => view === params.fila) ?? VIEWS[0];

  // Na fila só o que ainda não foi olhado: é o número que diz se há trabalho a fazer.
  const open = {
    denuncias: reports.filter((report) => report.resolved_at === null).length,
    bugs: bugs.filter((bug) => bug.resolved_at === null).length,
  };

  if (failed) {
    return (
      <p role="alert" className="rounded-3xl bg-surface p-6 text-center text-sm text-muted">
        Não deu para carregar as listas. Atualize a página.
      </p>
    );
  }

  return (
    <>
      <nav
        aria-label="Escolher a fila"
        className="scrollbar-none -mx-5 flex gap-2 overflow-x-auto px-5"
      >
        {VIEWS.map(({ view, label }) => (
          <Link
            key={view}
            href={`/admin/denuncias?fila=${view}`}
            aria-current={view === current.view ? "page" : undefined}
            className={`flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold transition ${
              view === current.view ? "bg-cream text-ink" : "bg-surface text-muted"
            }`}
          >
            {label}
            <span className="tabular-nums opacity-70">{open[view]}</span>
          </Link>
        ))}
      </nav>

      <div className="mt-5">
        {current.view === "denuncias" ? (
          <ReportList reports={reports} />
        ) : (
          <BugList bugs={bugs} />
        )}
      </div>
    </>
  );
}

function QueueSkeleton() {
  return (
    <div className="animate-pulse space-y-3" aria-hidden>
      <div className="h-10 w-full rounded-full bg-surface" />
      <div className="h-36 rounded-3xl bg-surface" />
      <div className="h-36 rounded-3xl bg-surface" />
    </div>
  );
}

export default function AdminReportsPage({ searchParams }: PageProps<"/admin/denuncias">) {
  return (
    <main className="pb-safe mx-auto w-full max-w-2xl flex-1 px-5">
      <AdminHeader current="/admin/denuncias" />

      <div className="pb-10">
        <Suspense fallback={<QueueSkeleton />}>
          <Content searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
