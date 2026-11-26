"use client";

import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";

// A folha nasceu escura, junto com o app. A landing é clara, e lá ela precisa ser o mesmo
// card branco das seções — por isso o tom, e não uma segunda folha copiada.
const TONES = {
  dark: {
    panel: "bg-surface text-cream",
    close: "bg-raised text-muted",
  },
  light: {
    // Quase opaca, e não translúcida como os cards: aqui atrás há o escurecimento do
    // fundo, e um branco a 85% o deixaria passar — a folha sairia cinza.
    // `theme-light` é o que faz o checkbox e o autofill virem claros: a folha fica fora
    // do <main>, então não herda o tema de lá.
    panel: "theme-light border-t border-white/70 bg-white/97 backdrop-blur-xl",
    close: "bg-sky-deep/8 text-sky-deep",
  },
} as const;

export function BottomSheet({
  open,
  onClose,
  labelledBy,
  tone = "dark",
  children,
}: {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  tone?: keyof typeof TONES;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="bottom-sheet"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby={labelledBy}
            className={`pb-safe w-full max-w-md rounded-t-[2rem] ${TONES[tone].panel}`}
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 30, stiffness: 320 }}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="relative px-6 pt-8 pb-6 text-center">
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar"
                className={`absolute top-4 right-4 flex size-10 items-center justify-center rounded-full ${TONES[tone].close}`}
              >
                <X className="size-5" aria-hidden />
              </button>

              {children}
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
