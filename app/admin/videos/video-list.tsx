"use client";

import { ExternalLink, LoaderCircle, Trash2 } from "lucide-react";
import { useState } from "react";
import type { AdminResult } from "@/app/admin/actions";
import { videoSourceLabel } from "@/lib/video";
import { deleteVideo, setVideoActive } from "./actions";

export type VideoEntry = {
  id: string;
  source: string;
  url: string;
  title: string | null;
  author: string | null;
  thumbnailUrl: string | null;
  active: boolean;
};

export function VideoList({ videos }: { videos: VideoEntry[] }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

  async function run(id: string, action: () => Promise<AdminResult>) {
    setBusy(id);
    setNotice(null);
    const result = await action();
    setBusy(null);
    setConfirming(null);
    if (!result.ok) setNotice(result.message);
  }

  if (videos.length === 0) {
    return (
      <p className="rounded-3xl bg-surface p-6 text-center text-sm text-muted">
        Nenhum vídeo cadastrado.
      </p>
    );
  }

  return (
    <>
      {notice && (
        <p role="alert" className="rounded-2xl bg-surface p-4 text-sm text-cream">
          {notice}
        </p>
      )}

      <ul className="space-y-3">
        {videos.map((video) => {
          const name = video.title ?? video.url;
          return (
            <li key={video.id} className="rounded-3xl bg-surface p-4">
              <div className="flex gap-3">
                <span className="block w-16 shrink-0 overflow-hidden rounded-xl bg-raised">
                  {video.thumbnailUrl ? (
                    <img src={video.thumbnailUrl} alt="" className="aspect-[9/16] w-full object-cover" />
                  ) : (
                    <span className="block aspect-[9/16] w-full" aria-hidden />
                  )}
                </span>

                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2">
                    <span className="shrink-0 rounded-full bg-raised px-2 py-0.5 text-xs font-semibold text-cream">
                      {videoSourceLabel(video.source)}
                    </span>
                    {!video.active && (
                      <span className="shrink-0 rounded-full bg-raised px-2 py-0.5 text-xs text-muted">
                        Pausado
                      </span>
                    )}
                  </p>
                  <p className="mt-1 line-clamp-2 text-sm font-semibold text-cream">
                    {video.title ?? "Sem título"}
                  </p>
                  {video.author && <p className="text-xs text-muted">{video.author}</p>}
                  <a
                    href={video.url}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="mt-1 flex items-center gap-1 text-xs text-muted underline underline-offset-2"
                  >
                    <span className="truncate">{video.url}</span>
                    <ExternalLink className="size-3 shrink-0" aria-hidden />
                  </a>
                </div>
              </div>

              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy === video.id}
                  onClick={() => run(video.id, () => setVideoActive(video.id, !video.active))}
                  className="h-10 flex-1 rounded-full bg-raised text-sm font-semibold text-cream transition disabled:opacity-60"
                >
                  {busy === video.id ? (
                    <LoaderCircle className="mx-auto size-4 animate-spin" aria-label="Salvando" />
                  ) : video.active ? (
                    "Pausar"
                  ) : (
                    "Ativar"
                  )}
                </button>

                {confirming === video.id ? (
                  <>
                    <button
                      type="button"
                      disabled={busy === video.id}
                      onClick={() => run(video.id, () => deleteVideo(video.id))}
                      className="h-10 rounded-full bg-coral px-4 text-sm font-semibold text-ink transition disabled:opacity-60"
                    >
                      Excluir
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirming(null)}
                      className="h-10 rounded-full px-3 text-sm font-semibold text-muted"
                    >
                      Não
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    aria-label={`Excluir ${name}`}
                    onClick={() => setConfirming(video.id)}
                    className="flex size-10 items-center justify-center rounded-full bg-raised text-muted transition"
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
