import { LogOut, Smartphone } from "lucide-react";
import Link from "next/link";
import { signOut } from "@/app/entrar/actions";
import { Wordmark } from "@/components/wordmark";
import { enterApp } from "./actions";

// A navegação do painel é uma peça só: antes cada página desenhava o próprio cabeçalho e os
// botões já tinham tamanhos diferentes entre elas.
//
// No celular o cabeçalho quebra em duas linhas — marca e ações em cima, abas embaixo,
// deslizando na horizontal — porque as abas mais os dois botões não cabem em 360px sem
// virar um texto de 10px.

const TABS = [
  { href: "/admin", label: "Métricas" },
  { href: "/admin/usuarios", label: "Usuários" },
  { href: "/admin/denuncias", label: "Denúncias" },
  { href: "/admin/anuncios", label: "Anúncios" },
  { href: "/admin/videos", label: "Vídeos" },
];

export function AdminHeader({ current }: { current: string }) {
  return (
    <header className="pt-safe">
      <div className="flex items-center justify-between gap-3 py-4">
        <div className="flex items-baseline gap-2.5">
          <Wordmark />
          <span className="hidden text-sm text-muted sm:inline">Painel</span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <form action={enterApp}>
            <button
              type="submit"
              className="flex h-10 items-center justify-center gap-2 rounded-full bg-cream px-3 text-sm font-semibold text-ink transition sm:px-4"
            >
              <Smartphone className="size-4" aria-hidden />
              <span className="hidden sm:inline">Ir para o app</span>
              <span className="sr-only sm:hidden">Ir para o app</span>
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
      </div>

      <nav aria-label="Seções do painel" className="scrollbar-none -mx-5 flex gap-2 overflow-x-auto px-5 pb-4">
        {TABS.map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={tab.href === current ? "page" : undefined}
            className={`flex h-9 shrink-0 items-center rounded-full px-4 text-sm font-semibold transition ${
              tab.href === current ? "bg-cream text-ink" : "bg-surface text-muted hover:text-cream"
            }`}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
