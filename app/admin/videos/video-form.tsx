"use client";

import { LoaderCircle } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { MAX_VIDEO_AUTHOR, MAX_VIDEO_TITLE } from "@/lib/video";
import { createVideo } from "./actions";

const fieldClass =
  "h-11 w-full rounded-xl bg-raised px-4 text-sm text-cream outline-none placeholder:text-muted focus:ring-2 focus:ring-coral";

export function VideoForm() {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    const result = await createVideo(new FormData(event.currentTarget));
    setBusy(false);

    if (!result.ok) {
      setNotice(result.message);
      return;
    }
    formRef.current?.reset();
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-3 rounded-3xl bg-surface p-5">
      <h2 className="font-display text-xl font-semibold">Novo vídeo</h2>

      <input
        name="url"
        type="url"
        required
        inputMode="url"
        placeholder="Cole o link do vídeo"
        className={fieldClass}
      />

      <p className="text-xs leading-relaxed text-muted">
        YouTube, TikTok, Instagram ou Kwai. O título e a capa vêm da própria plataforma — os
        campos abaixo são para quando ela não responde, ou quando a legenda não serve.
      </p>

      <input
        name="title"
        maxLength={MAX_VIDEO_TITLE}
        placeholder="Título (opcional)"
        className={fieldClass}
      />
      <input
        name="author"
        maxLength={MAX_VIDEO_AUTHOR}
        placeholder="Canal ou perfil (opcional)"
        className={fieldClass}
      />

      {notice && (
        <p role="alert" className="text-sm text-cream">
          {notice}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-coral text-sm font-semibold text-ink transition disabled:opacity-60"
      >
        {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
        {busy ? "Buscando os dados" : "Adicionar vídeo"}
      </button>
    </form>
  );
}
