"use client";

import { useEffect, useRef, useState } from "react";

/**
 * O player do YouTube dentro do card.
 *
 * É o único dos quatro que aceita ser comandado por código: a IFrame Player API deixa dar
 * play e pause de fora, e é isso que torna possível o vídeo começar sozinho quando o card
 * chega na tela. TikTok, Instagram e Kwai não têm nada parecido.
 *
 * Começa mudo porque o navegador exige: som sem toque é bloqueado em todo lugar desde 2018.
 * O botão de som chama `unMute()` dentro do clique, para o gesto da pessoa valer — no iPhone,
 * um `unMute()` fora do toque é ignorado em silêncio.
 *
 * A barra de controles sai por parâmetro oficial (`controls=0`). O que não dá é cobrir o
 * player com camada nossa para capturar o toque: o termo da API proíbe esconder ou alterar
 * o player, e o centro do card continua sendo dele.
 */
type YouTubePlayer = {
  playVideo: () => void;
  pauseVideo: () => void;
  mute: () => void;
  unMute: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  getIframe: () => HTMLIFrameElement;
  destroy: () => void;
};

type PlayerEvent = { target: YouTubePlayer; data: number };

type YouTubeApi = {
  Player: new (
    element: HTMLElement,
    options: {
      videoId: string;
      playerVars: Record<string, string | number>;
      events: { onReady?: (event: PlayerEvent) => void; onStateChange?: (event: PlayerEvent) => void };
    },
  ) => YouTubePlayer;
  PlayerState: { ENDED: number };
};

declare global {
  interface Window {
    YT?: YouTubeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

// Quanto esperar o script do YouTube antes de desistir e mostrar a capa com o botão. Sem
// esse teto, uma rede ruim deixaria o card parado para sempre.
const API_TIMEOUT_MS = 8000;

let apiPromise: Promise<YouTubeApi | null> | null = null;

function loadYouTubeApi() {
  if (apiPromise) return apiPromise;

  apiPromise = new Promise<YouTubeApi | null>((resolve) => {
    if (window.YT?.Player) {
      resolve(window.YT);
      return;
    }

    const done = () => resolve(window.YT?.Player ? window.YT : null);

    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = () => resolve(null);
    // O nome é fixo: é assim que o script avisa que terminou de carregar.
    window.onYouTubeIframeAPIReady = done;
    setTimeout(done, API_TIMEOUT_MS);
    document.head.appendChild(script);
  });

  return apiPromise;
}

export function YouTubeStage({
  videoId,
  active,
  muted,
  onUnavailable,
}: {
  videoId: string;
  active: boolean;
  muted: boolean;
  /** Script bloqueado ou sem rede: o card volta a ser capa com botão de play. */
  onUnavailable: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YouTubePlayer | null>(null);
  const [ready, setReady] = useState(false);

  // Em ref, e não na dependência do efeito que cria o player: ele não pode ser recriado a
  // cada rolada. A escrita fica no efeito porque mexer em ref durante o render engana o
  // compilador do React.
  const activeRef = useRef(active);
  const mutedRef = useRef(muted);
  useEffect(() => {
    activeRef.current = active;
    mutedRef.current = muted;
  }, [active, muted]);

  useEffect(() => {
    let cancelled = false;
    const host = hostRef.current;
    if (!host) return;

    loadYouTubeApi().then((api) => {
      if (cancelled || !api) {
        if (!cancelled) onUnavailable();
        return;
      }

      const player = new api.Player(host, {
        videoId,
        playerVars: {
          autoplay: activeRef.current ? 1 : 0,
          mute: 1,
          controls: 0,
          playsinline: 1,
          rel: 0,
          disablekb: 1,
          fs: 0,
        },
        events: {
          onReady: (event) => {
            if (cancelled) return;
            setReady(true);
            // Alguns navegadores só respeitam o autoplay com o allow no iframe, e a API
            // nem sempre o escreve.
            event.target.getIframe()?.setAttribute("allow", "autoplay; encrypted-media");
            if (!mutedRef.current) event.target.unMute();
            if (activeRef.current) event.target.playVideo();
          },
          onStateChange: (event) => {
            // Vídeo curto que acaba e não recomeça quebra o ritmo do feed.
            if (event.data === api.PlayerState.ENDED && activeRef.current) {
              event.target.seekTo(0, true);
              event.target.playVideo();
            }
          },
        },
      });

      playerRef.current = player;
    });

    return () => {
      cancelled = true;
      playerRef.current?.destroy();
      playerRef.current = null;
    };
  }, [videoId, onUnavailable]);

  // Toca o card que está na tela e para os vizinhos: dois áudios ao mesmo tempo é o erro
  // clássico de feed de vídeo.
  useEffect(() => {
    if (!ready) return;
    const player = playerRef.current;
    if (!player) return;
    if (active) player.playVideo();
    else player.pauseVideo();
  }, [active, ready]);

  useEffect(() => {
    if (!ready) return;
    const player = playerRef.current;
    if (!player) return;
    if (muted) player.mute();
    else player.unMute();
  }, [muted, ready]);

  return (
    <div className="absolute inset-0">
      {/* A API substitui esta div pelo iframe. O wrapper fica porque o player é 16:9 e o
          card é vertical: a imagem é ampliada até cobrir, como o object-cover faz na capa. */}
      <div className="absolute top-1/2 left-1/2 aspect-video h-full w-auto min-w-full -translate-x-1/2 -translate-y-1/2">
        <div ref={hostRef} className="size-full" />
      </div>
    </div>
  );
}
