"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { WaitlistButton } from "./waitlist";

/**
 * Barra fixa de CTA no celular. Aparece quando o botão do topo sai da tela e some de novo
 * quando o botão do fim aparece: sem isso, o rodapé mostraria dois botões iguais, um
 * encostado no outro.
 *
 * Observa os próprios botões em vez de medir o scroll — `scrollY > 600` quebraria assim que
 * alguém mexesse no tamanho do texto ou abrisse num aparelho mais alto.
 */
export function StickyCta({ anchors }: { anchors: string[] }) {
  // `null` enquanto o observer não reportou nada: começar com o conjunto vazio faria a
  // barra piscar no topo da página, antes da primeira medição.
  const [visible, setVisible] = useState<Set<string> | null>(null);

  useEffect(() => {
    const targets = anchors
      .map((id) => document.getElementById(id))
      .filter((node): node is HTMLElement => node !== null);
    if (targets.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        setVisible((current) => {
          const next = new Set(current ?? []);
          for (const entry of entries) {
            if (entry.isIntersecting) next.add(entry.target.id);
            else next.delete(entry.target.id);
          }
          return next;
        });
      },
      // Só conta como "saiu" depois de passar da barra: sem a margem, a troca acontece
      // com o botão ainda meio visível atrás dela.
      { rootMargin: "-88px 0px -88px 0px" },
    );

    for (const target of targets) observer.observe(target);
    return () => observer.disconnect();
  }, [anchors]);

  const show = visible !== null && visible.size === 0;

  return (
    <AnimatePresence>
      {show ? (
        <motion.div
          className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-sky-deep/10 backdrop-blur-md sm:hidden"
          initial={{ y: "100%" }}
          animate={{ y: 0 }}
          exit={{ y: "100%" }}
          transition={{ type: "spring", damping: 30, stiffness: 320 }}
        >
          <div className="px-5 py-3">
            <WaitlistButton className="w-full">Participar Hoje</WaitlistButton>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
