"use client";

import { Bell, X } from "lucide-react";
import { useEffect, useState } from "react";
import { savePushSubscription } from "@/app/(app)/conversas/actions";
import { PUSH_REMINDER_DAYS } from "@/lib/config";
import { detectInstallPlatform, isInstalledHere } from "@/lib/install";

type PushState = "hidden" | "ask" | "install";

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

const DISMISSED_KEY = "push-prompt-dismissed";
const REMINDER_MS = PUSH_REMINDER_DAYS * 24 * 60 * 60 * 1000;

function decodeKey(key: string) {
  const padded = `${key}${"=".repeat((4 - (key.length % 4)) % 4)}`;
  const raw = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

// Só vale onde o card pode ser dispensado. Na lista de matches ele fica até a pessoa
// resolver: lá é a tela de quem está esperando notícia, e some sozinho ao ativar.
function wasDismissed() {
  try {
    return Date.now() - Number(localStorage.getItem(DISMISSED_KEY)) < REMINDER_MS;
  } catch {
    // Safari no modo privado recusa o storage: aí o card continua aparecendo.
    return false;
  }
}

async function readState({
  dismissible,
  withInstallHint,
}: {
  dismissible: boolean;
  withInstallHint: boolean;
}): Promise<PushState> {
  if (!PUBLIC_KEY) return "hidden";
  if (dismissible && wasDismissed()) return "hidden";

  if (!("Notification" in window) || !("PushManager" in window)) {
    // O Safari do iPhone só libera notificações para o app instalado na tela inicial.
    const onIphone = detectInstallPlatform(navigator.userAgent, navigator.maxTouchPoints) === "ios";
    return withInstallHint && onIphone && !isInstalledHere() ? "install" : "hidden";
  }

  if (Notification.permission === "denied") return "hidden";

  const registration = await navigator.serviceWorker?.getRegistration();
  if (!registration) return "hidden";

  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return "ask";

  // Quem entrou em outra conta no mesmo aparelho passa a receber as notificações dela.
  await savePushSubscription(subscription.toJSON()).catch(() => {});
  return "hidden";
}

/**
 * O pedido de permissão para notificar.
 *
 * Nasceu na lista de matches e passou a aparecer na home também: quem nunca entrava em
 * Matches nunca tinha ativado nada, e desde que a curtida avisa, é a home que decide se a
 * pessoa vai receber aviso de alguma coisa.
 *
 * Na home ele pode ser dispensado e volta dias depois, porque lá ele divide a tela com o
 * deck — card fixo que ninguém consegue fechar acabaria empurrando o card de gente para
 * sempre. O guia de instalação do iPhone fica de fora da home: lá o InstallPrompt já
 * ensina isso, e dois avisos sobre a mesma coisa é um a mais.
 */
export function PushPrompt({
  className = "mb-3",
  dismissible = false,
  withInstallHint = true,
}: {
  className?: string;
  dismissible?: boolean;
  withInstallHint?: boolean;
}) {
  const [state, setState] = useState<PushState>("hidden");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    readState({ dismissible, withInstallHint })
      .then(setState)
      .catch(() => {});
  }, [dismissible, withInstallHint]);

  // Precisa vir de um toque: o navegador recusa pedir permissão sozinho.
  async function enable() {
    setFailed(false);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState("hidden");
        return;
      }

      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeKey(PUBLIC_KEY ?? ""),
      });
      const result = await savePushSubscription(subscription.toJSON());
      if (!result.ok) throw new Error("Inscrição recusada");
      setState("hidden");
    } catch {
      setFailed(true);
    }
  }

  function dismiss() {
    setState("hidden");
    try {
      localStorage.setItem(DISMISSED_KEY, String(Date.now()));
    } catch {
      // Sem storage, a dispensa vale até a página recarregar.
    }
  }

  if (state === "hidden") return null;

  return (
    <section
      aria-label="Notificações"
      className={`flex items-center gap-3 rounded-3xl bg-surface p-4 ${className}`}
    >
      <Bell className="size-5 shrink-0 text-coral" aria-hidden />
      {state === "install" ? (
        <p className="text-sm leading-relaxed text-muted">
          No iPhone, as notificações só funcionam com o app na tela inicial.
        </p>
      ) : (
        <>
          <p className="flex-1 text-sm leading-relaxed text-muted">
            {failed
              ? "Não deu para ativar. Tente de novo."
              : "Quer saber quando alguém curtir você ou mandar mensagem?"}
          </p>
          <button
            type="button"
            onClick={enable}
            className="h-10 shrink-0 rounded-full bg-cream px-4 text-sm font-semibold text-ink"
          >
            Ativar
          </button>
          {dismissible && (
            <button
              type="button"
              onClick={dismiss}
              aria-label="Agora não"
              className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted transition hover:text-cream"
            >
              <X className="size-4" aria-hidden />
            </button>
          )}
        </>
      )}
    </section>
  );
}
