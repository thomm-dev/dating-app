"use client";

import Link from "next/link";
import { CalendarDays, Crown, Heart, MessageCircle, Star, Layers } from "lucide-react";
import { BottomSheet } from "@/components/bottom-sheet";
import {
  FREE_SWIPES_PER_DAY,
  PRO_PRICE_LABEL,
  PRO_SUPER_LIKES_PER_DAY,
} from "@/lib/config";

// Cada motivo é um lugar onde o free esbarra no limite. O texto fala do que acabou de
// acontecer, não do produto: "seus swipes de hoje acabaram" vende melhor que "assine".
export type ProReason = "whatsapp" | "swipes" | "superlikes" | "eventos" | "curtidas";

const COPY = {
  whatsapp: {
    title: "WhatsApp é do Pro",
    text: "Assine para chamar no WhatsApp direto do perfil.",
    icon: MessageCircle,
  },
  swipes: {
    title: "Seus swipes de hoje acabaram",
    text: `No plano gratuito são ${FREE_SWIPES_PER_DAY} por dia. Com o Pro você desliza sem limite e volta a ver todo mundo agora.`,
    icon: Layers,
  },
  superlikes: {
    title: "Super like esgotado",
    text: `Você já usou o super like de hoje. O Pro tem ${PRO_SUPER_LIKES_PER_DAY} por dia — e quem recebe sabe na hora que foi você.`,
    icon: Star,
  },
  eventos: {
    title: "Eventos são do Pro",
    text: "Encontros, cultos e sorteios da comunidade ficam abertos para quem assina.",
    icon: CalendarDays,
  },
  curtidas: {
    title: "Veja quem curtiu você",
    text: "No plano gratuito só aparece quem mandou super like. O Pro mostra a lista inteira.",
    icon: Heart,
  },
} as const;

export function ProSheet({
  reason,
  onClose,
}: {
  reason: ProReason | null;
  onClose: () => void;
}) {
  const copy = reason ? COPY[reason] : null;

  return (
    <BottomSheet open={copy !== null} onClose={onClose} labelledBy="pro-sheet-title">
      {copy ? (
        <>
          <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-coral/15 text-coral">
            <copy.icon className="size-6" aria-hidden />
          </span>
          <h2 id="pro-sheet-title" className="mt-4 font-display text-2xl font-semibold">
            {copy.title}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">{copy.text}</p>

          <Link
            href="/pro"
            className="mt-6 flex h-13 items-center justify-center gap-2 rounded-full bg-coral font-semibold text-ink transition active:scale-[0.98]"
          >
            <Crown className="size-5" aria-hidden />
            Conhecer o Pro
          </Link>
          <p className="mt-3 text-xs text-muted">{PRO_PRICE_LABEL}</p>
        </>
      ) : null}
    </BottomSheet>
  );
}
