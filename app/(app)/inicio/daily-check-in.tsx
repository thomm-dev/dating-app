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
// um está no banco, não aqui: isto é só o desenho. A cor vem junto da fatia, e não de um
// `index % 2`, para a cor do ícone acompanhar o fundo em que ele cai.
const SLICES: { prize: SpinPrize; background: string; ink: string }[] = [
  { prize: "super_like", background: "var(--color-coral)", ink: "text-ink" },
  { prize: "ebook", background: "var(--color-line)", ink: "text-cream" },
  { prize: "super_like", background: "var(--color-coral)", ink: "text-ink" },
  { prize: "mentoria", background: "var(--color-coral-deep)", ink: "text-cream" },
  { prize: "super_like", background: "var(--color-coral)", ink: "text-ink" },
  { prize: "ebook", background: "var(--color-line)", ink: "text-cream" },
];

const SEGMENT_ANGLE = 360 / SLICES.length;
const TURNS = 5;
// Distância do centro até o ícone. A roda tem 14rem (size-56), então o raio é 7rem: 4.6rem
// deixa o ícone fora do miolo e longe da borda.
const ICON_RADIUS = "4.6rem";

// O conic-gradient começa às 12h e anda no sentido horário, que é o mesmo sentido em que os
// ícones são posicionados abaixo: fatia e ícone usam o mesmo ângulo.
const WHEEL_BACKGROUND = `conic-gradient(${SLICES.map(
  ({ background }, index) =>
    `${background} ${index * SEGMENT_ANGLE}deg ${(index + 1) * SEGMENT_ANGLE}deg`,
).join(", ")})`;

// Um fio claro em cada divisa, para as fatias da mesma cor não se fundirem.
const WHEEL_DIVIDERS = `repeating-conic-gradient(from 0deg, rgba(246, 239, 233, 0.22) 0deg 0.5deg, transparent 0.5deg ${SEGMENT_ANGLE}deg)`;

/**
 * Para onde girar: o ângulo final leva o centro da fatia sorteada até o ponteiro, às 12h.
 *
 * Soma em cima do ângulo atual em vez de devolver um deslocamento: a roda não volta para o
 * zero entre um giro e outro, e um deslocamento fixo faria o segundo giro parar fora do
 * centro da fatia.
 */
function nextAngle(current: number, prize: SpinPrize) {
  const matches = SLICES.flatMap((slice, index) => (slice.prize === prize ? [index] : []));
  const index = matches[Math.floor(Math.random() * matches.length)] ?? 0;

  // Quanto a roda precisa estar rotacionada, módulo 360, para esta fatia ficar no topo.
  const resting = 360 - (index * SEGMENT_ANGLE + SEGMENT_ANGLE / 2);

  return (Math.floor(current / 360) + TURNS) * 360 + resting;
}

function Wheel({ angle, spinning }: { angle: number; spinning: boolean }) {
  return (
    <div className="relative mx-auto mt-6 size-56">
      {/* Ponteiro fixo às 12h: é a roda que gira por baixo dele. */}
      <span
        aria-hidden
        className="absolute -top-1 left-1/2 z-10 size-0 -translate-x-1/2 border-x-8 border-t-14 border-x-transparent border-t-cream drop-shadow"
      />

      <div
        aria-hidden
        className="absolute inset-0 overflow-hidden rounded-full ring-4 ring-cream/10"
        style={{
          background: WHEEL_BACKGROUND,
          transform: `rotate(${angle}deg)`,
          transition: spinning ? "transform 3.4s cubic-bezier(0.12, 0.72, 0.1, 1)" : "none",
        }}
      >
        <span aria-hidden className="absolute inset-0" style={{ background: WHEEL_DIVIDERS }} />

        {SLICES.map(({ prize, ink }, index) => {
          const Icon = PRIZES[prize].icon;

          return (
            <span
              key={index}
              className="absolute top-1/2 left-1/2 block"
              style={{
                // O `translate(-50%, -50%)` é o que põe o centro do ícone sobre o centro da
                // roda antes de ele ser empurrado para fora: sem ele cada ícone orbita meio
                // ícone deslocado, e a roda inteira parece torta.
                transform: `translate(-50%, -50%) rotate(${
                  index * SEGMENT_ANGLE + SEGMENT_ANGLE / 2
                }deg) translateY(-${ICON_RADIUS})`,
              }}
            >
              <Icon className={`size-5 ${ink}`} aria-hidden />
            </span>
          );
        })}
      </div>

      <span className="absolute top-1/2 left-1/2 flex size-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-ink text-coral ring-4 ring-cream/10">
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
    setAngle((current) => nextAngle(current, won));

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
