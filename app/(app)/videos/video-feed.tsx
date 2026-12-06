"use client";

import { ExternalLink, Play, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { videoEmbeds, videoSourceLabel } from "@/lib/video";
import { YouTubeStage } from "./youtube-stage";

export type FeedVideo = {
  id: string;
  source: string;
  externalId: string;
  url: string;
  title: string | null;
  author: string | null;
  thumbnailUrl: string | null;
};

// Quantos cards vizinhos ficam com player montado. Um para cada lado: o de cima e o de
// baixo já carregados fazem a troca ser instantânea, e mais que isso são iframes brigando
// por banda no celular.
const PRELOAD = 1;

/**
 * O feed de vídeos curtos.
 *
 * Um card por tela, com encaixe no rolar. O vídeo do YouTube começa sozinho, mudo, quando o
 * card chega na tela — é o único que tem player comandável por código. TikTok, Instagram e
 * Kwai não expõem nada parecido: o card deles mostra a capa e abre no app de origem, e diz
 * isso antes do toque, para ninguém ficar esperando um vídeo que não vai começar.
 */
export function VideoFeed({ videos }: { videos: FeedVideo[] }) {
  const listRef = useRef<HTMLUListElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(true);
  // Quando o script do YouTube não carrega (rede ruim, bloqueador), o card volta a ser
  // capa com botão: melhor um toque a mais do que um retângulo preto.
  const [fallback, setFallback] = useState<Record<string, boolean>>({});
  const [tapped, setTapped] = useState<string | null>(null);

  const markUnavailable = useCallback((id: string) => {
    setFallback((current) => (current[id] ? current : { ...current, [id]: true }));
  }, []);

  // Qual card está na tela. Observer, e não cálculo no evento de scroll: o scroll dispara
  // dezenas de vezes por segundo e isso no celular trava o encaixe.
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const index = Number((entry.target as HTMLElement).dataset.index);
          if (!Number.isNaN(index)) setActiveIndex(index);
        }
      },
      { root: list, threshold: 0.6 },
    );

    for (const item of list.children) observer.observe(item);
    return () => observer.disconnect();
  }, [videos]);

  if (videos.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center px-8">
        <p className="text-center text-sm leading-relaxed text-muted">
          Ainda não tem vídeo por aqui. Em breve.
        </p>
      </div>
    );
  }

  return (
    <ul
      ref={listRef}
      className="min-h-0 flex-1 snap-y snap-mandatory overflow-y-auto overscroll-contain"
    >
      {videos.map((video, index) => {
        const embeds = videoEmbeds(video.source);
        const source = videoSourceLabel(video.source);
        const near = Math.abs(index - activeIndex) <= PRELOAD;
        // Toca sozinho quando é do YouTube, está na tela e o player está disponível. O
        // toque na capa é só o caminho de volta, para quando não está.
        const plays = embeds && !fallback[video.id] && (near || tapped === video.id);
        const active = index === activeIndex;

        return (
          <li key={video.id} data-index={index} className="h-full snap-start px-4 py-2">
            <article className="relative size-full overflow-hidden rounded-[2rem] bg-surface">
              {plays ? (
                <YouTubeStage
                  videoId={video.externalId}
                  active={active || tapped === video.id}
                  muted={muted}
                  onUnavailable={() => markUnavailable(video.id)}
                />
              ) : (
                <>
                  {video.thumbnailUrl ? (
                    <img
                      src={video.thumbnailUrl}
                      alt=""
                      className="absolute inset-0 size-full object-cover"
                    />
                  ) : (
                    <span className="absolute inset-0 bg-raised" aria-hidden />
                  )}

                  {embeds ? (
                    <button
                      type="button"
                      onClick={() => setTapped(video.id)}
                      aria-label={`Assistir ${video.title ?? "o vídeo"}`}
                      className="absolute inset-0 flex items-center justify-center"
                    >
                      <span className="flex size-16 items-center justify-center rounded-full bg-cream/90 text-ink transition active:scale-95">
                        <Play className="size-7 translate-x-0.5" aria-hidden />
                      </span>
                    </button>
                  ) : (
                    <a
                      href={video.url}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      aria-label={`Abrir no ${source}`}
                      className="absolute inset-0 flex items-center justify-center"
                    >
                      <span className="flex size-16 items-center justify-center rounded-full bg-cream/90 text-ink transition active:scale-95">
                        <ExternalLink className="size-6" aria-hidden />
                      </span>
                    </a>
                  )}
                </>
              )}

              {/* A nossa casca fica nas bordas: o miolo do card continua sendo do player,
                  que é o que o termo da API exige. */}
              <span
                aria-hidden
                className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-linear-to-t from-ink/90 to-transparent"
              />

              <span className="pointer-events-none absolute top-4 left-4 rounded-full bg-ink/70 px-3 py-1 text-xs font-semibold text-cream backdrop-blur-sm">
                {source}
              </span>

              {plays && (
                <button
                  type="button"
                  onClick={() => setMuted((current) => !current)}
                  aria-label={muted ? "Ligar o som" : "Desligar o som"}
                  className="absolute top-4 right-4 flex size-10 items-center justify-center rounded-full bg-ink/70 text-cream backdrop-blur-sm transition active:scale-95"
                >
                  {muted ? (
                    <VolumeX className="size-4" aria-hidden />
                  ) : (
                    <Volume2 className="size-4" aria-hidden />
                  )}
                </button>
              )}

              <div className="pointer-events-none absolute inset-x-0 bottom-0 p-5">
                {video.title && (
                  <h2 className="line-clamp-2 font-display text-xl leading-snug font-semibold">
                    {video.title}
                  </h2>
                )}
                {video.author && <p className="mt-1 text-sm text-muted">{video.author}</p>}
                {!embeds && <p className="mt-2 text-xs text-muted">Abre no {source}</p>}
              </div>
            </article>
          </li>
        );
      })}
    </ul>
  );
}
