import { Bug, ChevronRight, Crown, LogOut, UserPen } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/entrar/actions";
import { BackButton } from "@/components/back-button";
import { BottomNav } from "@/components/bottom-nav";
import { PRO_PRICE_LABEL } from "@/lib/config";
import { requireUser } from "@/lib/dal";
import { BugForm } from "./bug-form";
import { DailyMessageToggle } from "./daily-message-toggle";

export const metadata: Metadata = { title: "Configurações" };

const rowClass =
  "flex items-center gap-3 rounded-2xl bg-raised px-4 py-3.5 text-sm font-semibold text-cream transition active:scale-[0.99]";

async function Content() {
  const { profile } = await requireUser();

  return (
    <>
      <nav aria-label="Atalhos" className="space-y-2 rounded-3xl bg-surface p-3">
        <Link href="/perfil/editar" className={rowClass}>
          <UserPen className="size-4 shrink-0 text-coral" aria-hidden />
          <span className="flex-1">Editar perfil</span>
          <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
        </Link>

        <Link href="/pro" className={rowClass}>
          <Crown className="size-4 shrink-0 text-coral" aria-hidden />
          <span className="min-w-0 flex-1">
            {profile.is_pro ? "Sua assinatura Pro" : "Conhecer o Pro"}
            <span className="mt-0.5 block text-xs font-normal text-muted">
              {profile.is_pro ? "Ver até quando vale e renovar" : PRO_PRICE_LABEL}
            </span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
        </Link>
      </nav>

      {/* Fica em Configurações, e não escondido num menu de notificação que o app não tem:
          é o único aviso que o app manda sem a pessoa ter feito nada, e quem se incomoda
          precisa achar o botão de desligar antes de desistir de todas as notificações.
          `!== false` por causa de quem abrir a tela antes da migration 0024. */}
      <section aria-label="Notificações" className="rounded-3xl bg-surface p-3">
        <DailyMessageToggle enabled={profile.daily_message !== false} />
      </section>

      {/* O formulário fica aberto, e não atrás de um link: um relato de bug que exige
          navegar até ele é um relato que ninguém escreve. */}
      <section aria-labelledby="bug-title" className="rounded-3xl bg-surface p-5">
        <h2 id="bug-title" className="flex items-center gap-2 font-display text-xl font-semibold">
          <Bug className="size-5 text-coral" aria-hidden />
          Achou um problema?
        </h2>
        <p className="mt-1.5 mb-4 text-sm leading-relaxed text-muted">
          Conte o que aconteceu. Vai direto para quem cuida do app, com a tela e o aparelho que
          você estava usando.
        </p>
        <BugForm />
      </section>

      <form action={signOut}>
        <button
          type="submit"
          className="flex w-full items-center justify-center gap-2 rounded-full bg-surface py-3.5 text-sm font-semibold text-muted transition hover:text-cream"
        >
          <LogOut className="size-4" aria-hidden />
          Sair da conta
        </button>
      </form>
    </>
  );
}

function SettingsSkeleton() {
  return (
    <div className="animate-pulse space-y-3" aria-hidden>
      <div className="h-32 rounded-3xl bg-surface" />
      <div className="h-56 rounded-3xl bg-surface" />
    </div>
  );
}

export default function SettingsPage() {
  return (
    <main className="pt-safe flex flex-1 flex-col">
      <header className="flex items-center gap-3 px-5 py-5">
        <BackButton fallback="/perfil" />
        <h1 className="font-display text-3xl font-semibold">Configurações</h1>
      </header>

      <div className="flex-1 space-y-3 px-4 pb-4">
        <Suspense fallback={<SettingsSkeleton />}>
          <Content />
        </Suspense>
      </div>

      <div className="sticky bottom-0 bg-linear-to-t from-ink via-ink/90 to-transparent pt-4">
        <BottomNav active="perfil" />
      </div>
    </main>
  );
}
