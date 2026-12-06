"use client";

import { Ban, Check, RotateCcw, User } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { reportReasonLabel } from "@/lib/config";
import type { BugRow, ReportRow } from "@/lib/types";
import { blockProfile, resolveBug, resolveReport, type AdminResult } from "../actions";

// Fuso fixo: servidor e navegador precisam escrever a mesma data.
const dateFormat = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Sao_Paulo",
});

const actionClass =
  "flex h-10 items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold transition disabled:opacity-50";

function when(value: string) {
  return dateFormat.format(new Date(value));
}

/** Estado compartilhado das duas listas: uma linha de erro e uma linha ocupada por vez. */
function useRunner() {
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function run(id: string, action: () => Promise<AdminResult>) {
    setBusyId(id);
    setError(null);

    startTransition(async () => {
      let result: AdminResult;
      try {
        result = await action();
      } catch {
        result = { ok: false, message: "Sem conexão com o servidor. Tente de novo." };
      }
      setBusyId(null);
      if (!result.ok) setError(result.message);
    });
  }

  return { error, busyId, run };
}

function ErrorLine({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="mb-3 rounded-2xl bg-coral/15 px-4 py-3 text-sm text-coral">
      {message}
    </p>
  );
}

export function ReportList({ reports }: { reports: ReportRow[] }) {
  const { error, busyId, run } = useRunner();

  if (reports.length === 0) {
    return (
      <p className="rounded-3xl bg-surface p-6 text-center text-sm text-muted">
        Nenhuma denúncia até agora.
      </p>
    );
  }

  return (
    <>
      <ErrorLine message={error} />

      <ul className="space-y-3">
        {reports.map((report) => {
          const busy = busyId === report.id;
          const done = report.resolved_at !== null;

          return (
            <li
              key={report.id}
              className={`rounded-3xl bg-surface p-5 ${done ? "opacity-60" : ""}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    <span className="truncate">{report.target_name}</span>
                    <span className="rounded-full bg-coral/15 px-2 py-0.5 text-xs font-semibold text-coral">
                      {reportReasonLabel(report.reason)}
                    </span>
                    {report.target_blocked && (
                      <span className="rounded-full bg-raised px-2 py-0.5 text-xs font-semibold text-muted">
                        bloqueado
                      </span>
                    )}
                  </p>
                  {/* O total é o que separa caso isolado de padrão: é por ele que se
                      decide bloquear, não pela denúncia que está na tela. */}
                  <p className="mt-1 text-sm text-muted">
                    {report.target_reports === 1
                      ? "Primeira denúncia dessa pessoa"
                      : `${report.target_reports} denúncias dessa pessoa`}
                    {" · por "}
                    {report.reporter_name}
                  </p>
                </div>
                <time dateTime={report.created_at} className="shrink-0 text-xs text-muted">
                  {when(report.created_at)}
                </time>
              </div>

              {report.details && (
                <p className="mt-3 rounded-2xl bg-raised px-4 py-3 text-sm leading-relaxed whitespace-pre-line text-cream">
                  {report.details}
                </p>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  href={`/perfil/${report.target_id}`}
                  className={`${actionClass} bg-raised text-cream`}
                >
                  <User className="size-4" aria-hidden />
                  Ver o perfil
                </Link>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => run(report.id, () => blockProfile(report.target_id, !report.target_blocked))}
                  className={`${actionClass} ${report.target_blocked ? "bg-raised text-cream" : "text-muted"}`}
                >
                  {report.target_blocked ? (
                    <RotateCcw className="size-4" aria-hidden />
                  ) : (
                    <Ban className="size-4" aria-hidden />
                  )}
                  {report.target_blocked ? "Desbloquear" : "Bloquear"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => run(report.id, () => resolveReport(report.id, !done))}
                  className={`${actionClass} ${done ? "text-muted" : "bg-raised text-cream"}`}
                >
                  <Check className="size-4" aria-hidden />
                  {done ? "Voltar para a fila" : "Marcar como resolvida"}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function BugList({ bugs }: { bugs: BugRow[] }) {
  const { error, busyId, run } = useRunner();

  if (bugs.length === 0) {
    return (
      <p className="rounded-3xl bg-surface p-6 text-center text-sm text-muted">
        Nenhum problema relatado até agora.
      </p>
    );
  }

  return (
    <>
      <ErrorLine message={error} />

      <ul className="space-y-3">
        {bugs.map((bug) => {
          const busy = busyId === bug.id;
          const done = bug.resolved_at !== null;

          return (
            <li key={bug.id} className={`rounded-3xl bg-surface p-5 ${done ? "opacity-60" : ""}`}>
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 truncate font-semibold">
                  {bug.user_name ?? "Conta apagada"}
                </p>
                <time dateTime={bug.created_at} className="shrink-0 text-xs text-muted">
                  {when(bug.created_at)}
                </time>
              </div>

              <p className="mt-3 rounded-2xl bg-raised px-4 py-3 text-sm leading-relaxed whitespace-pre-line text-cream">
                {bug.message}
              </p>

              {/* Tela e aparelho: é o que falta para alguém tentar reproduzir. */}
              <p className="mt-2 text-xs leading-relaxed break-words text-muted">
                {bug.path ?? "tela não identificada"}
                {bug.user_agent ? ` · ${bug.user_agent}` : ""}
              </p>

              <div className="mt-4">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => run(bug.id, () => resolveBug(bug.id, !done))}
                  className={`${actionClass} ${done ? "text-muted" : "bg-raised text-cream"}`}
                >
                  <Check className="size-4" aria-hidden />
                  {done ? "Voltar para a fila" : "Marcar como resolvido"}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
