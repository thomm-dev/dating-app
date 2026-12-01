"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Gift, LoaderCircle, MessageCircleHeart, Star } from "lucide-react";
import { BottomSheet } from "@/components/bottom-sheet";
import { LOGIN_STREAK_REWARD } from "@/lib/config";
import type { CheckInResult, SpinPrize, SpinResult } from "@/lib/types";
import { checkIn, spinWheel } from "./actions";

/**
 * Login diário: conta a sequência quando a home abre e, uma vez por dia, abre a roleta.
 *
 * O sorteio é do banco (`public.spin_wheel`). Aqui a roda só gira até parar no prêmio que
 * ele mandou: sortear no cliente seria enfeite, porque quem chama a API direto escolheria
 * o próprio prêmio.
 */

const PRIZES: Record<SpinPrize, { label: string; icon: typeof Star; title: string; text: string }> = {
  super_like: {
    label: "Super like",
    icon: Star,
    title: "+1 super like",
    text: "Já está na sua conta. Ele não vence: fica guardado até você usar.",
  },
  ebook: {
    label: "E-book",
    icon: BookOpen,
    title: "Estudo bíblico",
    text: "O material é seu. O link fica guardado no seu perfil, em Meus prêmios.",
  },
  mentoria: {
    label: "Mentoria",
    icon: MessageCircleHeart,
    title: "Mentoria de relacionamento",
    text: "Uma conversa com a equipe para falar do seu momento. Chame no WhatsApp para agendar.",
  },
};

// Seis fatias para a roda não parecer vazia, com os prêmios alternados. A chance de cada
// um está no banco, não aqui: isto é só o desenho.
const SEGMENTS: SpinPrize[] = ["super_like", "ebook", "super_like", "mentoria", "super_like", "ebook"];
const SEGMENT_ANGLE = 360 / SEGMENTS.length;
const TURNS = 5;

const WHEEL_BACKGROUND = `conic-gradient(${SEGMENTS.map(
  (prize, index) =>
    `${prize === "mentoria" ? "var(--color-coral-deep)" : index % 2 === 0 ? "var(--color-coral)" : "var(--color-raised)"} ${
      index * SEGMENT_ANGLE
    }deg ${(index + 1) * SEGMENT_ANGLE}deg`,
).join(", ")})`;

// Leva o centro da fatia sorteada até o ponteiro, que fica às 12h.
function angleFor(prize: SpinPrize, spins: number) {
  const matches = SEGMENTS.flatMap((segment, index) => (segment === prize ? [index] : []));
  const index = matches[Math.floor(Math.random() * matches.length)] ?? 0;
  return spins * 360 - (index * SEGMENT_ANGLE + SEGMENT_ANGLE / 2);
}

function Wheel({ angle, spinning }: { angle: number; spinning: boolean }) {
  return (
    <div className="relative mx-auto mt-6 size-56">
      {/* Ponteiro */}
      <span
        aria-hidden
        className="absolute -top-1 left-1/2 z-10 size-0 -translate-x-1/2 border-x-8 border-t-14 border-x-transparent border-t-cream drop-shadow"
      />

      <div
        aria-hidden
        className="size-full rounded-full border-4 border-cream/15"
        style={{
          background: WHEEL_BACKGROUND,
          transform: `rotate(${angle}deg)`,
          transition: spinning ? "transform 3.4s cubic-bezier(0.12, 0.72, 0.1, 1)" : "none",
        }}
      >
        {SEGMENTS.map((prize, index) => {
          const Icon = PRIZES[prize].icon;
          return (
            <span
              key={index}
              className="absolute top-1/2 left-1/2 flex size-7 items-center justify-center text-ink"
              style={{
                transform: `rotate(${index * SEGMENT_ANGLE + SEGMENT_ANGLE / 2}deg) translateY(-5.25rem)`,
              }}
            >
              <Icon
                className={`size-5 ${prize === "ebook" && index % 2 === 1 ? "text-cream" : "text-ink"}`}
                aria-hidden
              />
            </span>
          );
        })}
      </div>

      <span className="absolute top-1/2 left-1/2 flex size-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-ink text-coral ring-4 ring-cream/15">
        <Gift className="size-6" aria-hidden />
      </span>
    </div>
  );
}

export function DailyCheckIn() {
  const router = useRouter();
  const [status, setStatus] = useState<CheckInResult | null>(null);
  const [open, setOpen] = useState(false);
  const [angle, setAngle] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [prize, setPrize] = useState<SpinResult | null>(null);
  const [failed, setFailed] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    // Em desenvolvimento o efeito roda duas vezes; o banco ignora o segundo check-in do
    // mesmo dia, mas a trava evita a chamada à toa.
    if (started.current) return;
    started.current = true;

    void checkIn().then((result) => {
      if (!result) return;
      setStatus(result);

      // Abre sozinha só no dia em que a sequência fecha — uma vez a cada 3 dias, e para
      // dar uma notícia boa. O giro de todo dia fica na pílula: uma folha cobrindo o deck
      // toda vez que o app abre atrapalharia justamente o que a pessoa veio fazer.
      const key = `agape:roleta:${new Date().toDateString()}`;
      if (result.earned_super_like && !sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, "1");
        setOpen(true);
      }
    });
  }, []);

  async function spin() {
    if (spinning) return;
    setSpinning(true);
    setFailed(false);

    const result = await spinWheel();

    if (!result || result.status !== "ok" || !result.prize) {
      setSpinning(false);
      // "already" é a corrida de dois toques: a roleta fecha sem prêmio novo.
      if (result?.status === "already") setStatus((old) => (old ? { ...old, can_spin: false } : old));
      else setFailed(true);
      return;
    }

    // Numa variável: dentro do callback o TypeScript não mantém o estreitamento feito no
    // `if` acima, porque a propriedade poderia mudar até lá.
    const won = result.prize;
    setAngle((current) => current + angleFor(won, TURNS));

    // Espera a roda parar antes de contar o que saiu.
    window.setTimeout(() => {
      setSpinning(false);
      setPrize(result);
      setStatus((old) => (old ? { ...old, can_spin: false, bonus_super_likes: result.bonus_super_likes } : old));
      // O contador de super likes do deck vem do servidor: sem isto ele só mudaria no
      // próximo carregamento.
      router.refresh();
    }, 3500);
  }

  if (!status) return null;

  const done = status.streak % LOGIN_STREAK_REWARD;
  const prizeCopy = prize?.prize ? PRIZES[prize.prize] : null;

  return (
    <>
      {/* Na calha à direita dos botões do deck, e dentro da mesma largura máxima do app:
          `fixed right-4` sozinho jogaria o botão para a borda da tela no desktop. */}
      {status.can_spin && !open && (
        <div className="pointer-events-none fixed inset-x-0 bottom-21 z-30 mx-auto flex max-w-md justify-end px-4">
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Girar a roleta de hoje"
            className="pointer-events-auto relative flex size-12 items-center justify-center rounded-full bg-coral text-ink shadow-lg shadow-black/40 transition active:scale-95"
          >
            <Gift className="size-5" aria-hidden />
            <span
              aria-hidden
              className="absolute -top-0.5 -right-0.5 size-3 rounded-full bg-cream ring-2 ring-ink motion-safe:animate-pulse"
            />
          </button>
        </div>
      )}

      <BottomSheet open={open} onClose={() => setOpen(false)} labelledBy="roleta-title">
        <h2 id="roleta-title" className="font-display text-2xl font-semibold">
          {prizeCopy
            ? `${prizeCopy.title}${prize?.edition ? ` nº ${prize.edition}` : ""}`
            : status.earned_super_like
              ? "3 dias seguidos!"
              : "Roleta do dia"}
        </h2>

        {prizeCopy ? (
          <p className="mt-2 text-sm leading-relaxed text-muted">{prizeCopy.text}</p>
        ) : (
          <p className="mt-2 text-sm leading-relaxed text-muted">
            {status.earned_super_like
              ? "Você ganhou 1 super like pela sequência. Gire a roleta para levar mais um prêmio."
              : "Um giro por dia. Pode sair super like, e-book de estudo bíblico ou mentoria de relacionamento."}
          </p>
        )}

        {/* Sequência: as bolinhas mostram o que falta para o próximo super like. */}
        <div className="mt-4 flex items-center justify-center gap-2">
          {Array.from({ length: LOGIN_STREAK_REWARD }, (_, index) => (
            <span
              key={index}
              className={`size-2.5 rounded-full ${
                index < (done === 0 && status.streak > 0 ? LOGIN_STREAK_REWARD : done)
                  ? "bg-coral"
                  : "bg-raised"
              }`}
            />
          ))}
          <span className="ml-1 text-xs text-muted">
            {status.streak === 1 ? "1 dia seguido" : `${status.streak} dias seguidos`}
          </span>
        </div>

        <Wheel angle={angle} spinning={spinning} />

        {failed && (
          <p role="alert" className="mt-4 text-sm text-coral">
            Não deu para girar agora. Tente de novo.
          </p>
        )}

        {prizeCopy ? (
          <>
            {prize?.link ? (
              <a
                href={prize.link}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-6 flex h-13 items-center justify-center gap-2 rounded-full bg-coral font-semibold text-ink transition active:scale-[0.98]"
              >
                <prizeCopy.icon className="size-5" aria-hidden />
                {prize.prize === "ebook" ? "Baixar o e-book" : "Falar no WhatsApp"}
              </a>
            ) : prize?.prize !== "super_like" ? (
              // Sem link no .env o prêmio continua valendo: quem resolve é a equipe.
              <p className="mt-6 rounded-3xl bg-raised p-4 text-sm text-muted">
                Guardamos seu prêmio. A equipe entra em contato para combinar a entrega.
              </p>
            ) : null}

            <button
              type="button"
              onClick={() => setOpen(false)}
              className="mt-3 h-11 w-full rounded-full text-sm font-semibold text-muted"
            >
              Fechar
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={spin}
            disabled={spinning || !status.can_spin}
            className="mt-6 flex h-13 w-full items-center justify-center gap-2 rounded-full bg-coral font-semibold text-ink transition active:scale-[0.98] disabled:opacity-50"
          >
            {spinning ? (
              <LoaderCircle className="size-5 animate-spin" aria-label="Girando" />
            ) : status.can_spin ? (
              "Girar"
            ) : (
              "Você já girou hoje"
            )}
          </button>
        )}
      </BottomSheet>
    </>
  );
}
