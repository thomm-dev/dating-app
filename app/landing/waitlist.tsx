"use client";

import { createContext, use, useCallback, useState, type ReactNode } from "react";
import { BottomSheet } from "@/components/bottom-sheet";
import { trackFormOpen } from "@/lib/track";
import { WaitlistForm } from "../waitlist-form";

// A página tem quatro botões e um só formulário. Sem o contexto, cada botão carregaria a
// sua própria folha e o cadastro meio preenchido sumiria ao fechar uma e abrir outra.
const WaitlistContext = createContext<(() => void) | null>(null);

const SHEET_TITLE_ID = "waitlist-sheet-title";

export function WaitlistProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);

  const show = useCallback(() => {
    setOpen(true);
    trackFormOpen();
  }, []);

  const close = useCallback(() => setOpen(false), []);

  return (
    <WaitlistContext value={show}>
      {children}

      {/* Mesmo branco translúcido dos cards de informação: a folha é a continuação da
          página, não uma janela de outro app. */}
      <BottomSheet open={open} onClose={close} labelledBy={SHEET_TITLE_ID} tone="light">
        <h2 id={SHEET_TITLE_ID} className="font-display text-2xl font-semibold text-ink">
          Participe Hoje Mesmo!
        </h2>
        <p className="mx-auto mt-2 max-w-xs text-sm leading-relaxed text-ink/70">
          Cada pedido é lido por uma pessoa da nossa equipe. Preencha o formulário e entre no nosso grupo do WhatsApp pra receber seu acesso.
        </p>
        <div className="mt-6">
          <WaitlistForm />
        </div>
      </BottomSheet>
    </WaitlistContext>
  );
}

const BASE =
  "inline-flex h-14 items-center justify-center rounded-full px-8 text-base font-bold transition active:scale-[0.98]";

const VARIANTS = {
  // Coral sobre céu: é a única coisa quente da página, e por isso o olho vai nela.
  solid: "bg-coral text-ink shadow-lg shadow-sky-deep/20 hover:bg-coral-deep hover:text-cream",
  quiet: "border border-sky-deep/25 bg-white/70 text-sky-deep backdrop-blur hover:bg-white",
} as const;

export function WaitlistButton({
  children,
  variant = "solid",
  className = "",
}: {
  children: ReactNode;
  variant?: keyof typeof VARIANTS;
  className?: string;
}) {
  const show = use(WaitlistContext);

  return (
    // O texto do botão é copy de campanha e muda toda semana. O teste de regressão
    // procura por este atributo, e não pelo rótulo: trocar a chamada não pode quebrar
    // o teste que protege o cadastro.
    <button
      type="button"
      data-testid="waitlist-cta"
      onClick={show ?? undefined}
      className={`${BASE} ${VARIANTS[variant]} ${className}`}
    >
      {children}
    </button>
  );
}
