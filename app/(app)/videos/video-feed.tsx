"use client";

import { ExternalLink, Play } from "lucide-react";
import { useState } from "react";
import { videoEmbeds, videoSourceLabel, youtubeEmbedUrl } from "@/lib/video";

export type FeedVideo = {
  id: string;
  source: string;
  externalId: string;
  url: string;
  title: string | null;
  author: string | null;
  thumbnailUrl: string | null;
};

/**
 * O feed de vídeos curtos.
 *
 * Um card por tela, com encaixe no rolar: é o gesto que todo mundo já conhece. O que não dá
 * para imitar é o vídeo tocando sozinho em qualquer plataforma — só o YouTube tem player que
 * aceita iframe. TikTok, Instagram e Kwai abrem no app deles, e o card diz isso antes do
 * toque, para ninguém esperar o vídeo começar aqui.
 *
 * Um player por vez, e montado só no toque: cinco iframes na mesma tela brigariam por banda
 * e deixariam o rolar travado no celular.
 */
export function VideoFeed({ videos }: { videos: FeedVideo[] }) {
  const [playing, setPlaying] = useState<string | null>(null);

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
    <ul className="min-h-0 flex-1 snap-y snap-mandatory overflow-y-auto overscroll-contain">
      {videos.map((video) => {
        const embeds = videoEmbeds(video.source);
        const source = videoSourceLabel(video.source);
        const isPlaying = playing === video.id;

        return (
          <li key={video.id} className="h-full snap-start px-4 py-2">
            <article className="relative size-full overflow-hidden rounded-[2rem] bg-surface">
              {isPlaying ? (
                <iframe
                  src={youtubeEmbedUrl(video.externalId)}
                  title={video.title ?? `Vídeo no ${source}`}
                  allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                  allowFullScreen
                  className="size-full border-0"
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

                  {/* O degradê é o que mantém o texto legível sobre qualquer capa. */}
                  <span
                    aria-hidden
                    className="absolute inset-x-0 bottom-0 h-2/3 bg-linear-to-t from-ink via-ink/70 to-transparent"
                  />

                  <span className="absolute top-4 left-4 rounded-full bg-ink/70 px-3 py-1 text-xs font-semibold text-cream backdrop-blur-sm">
                    {source}
                  </span>

                  {embeds ? (
                    <button
                      type="button"
                      onClick={() => setPlaying(video.id)}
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

                  <div className="absolute inset-x-0 bottom-0 p-5">
                    {video.title && (
                      <h2 className="line-clamp-3 font-display text-xl leading-snug font-semibold">
                        {video.title}
                      </h2>
                    )}
                    {video.author && <p className="mt-1 text-sm text-muted">{video.author}</p>}
                    <p className="mt-2 text-xs text-muted">
                      {embeds ? "Toque para assistir aqui" : `Abre no ${source}`}
                    </p>
                  </div>
                </>
              )}
            </article>
          </li>
        );
      })}
    </ul>
  );
}
