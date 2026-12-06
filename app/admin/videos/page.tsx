import type { Metadata } from "next";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/dal";
import { signPaths } from "@/lib/media";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Video } from "@/lib/types";
import { AdminHeader } from "../admin-header";
import { VideoForm } from "./video-form";
import { VideoList, type VideoEntry } from "./video-list";

export const metadata: Metadata = { title: "Vídeos" };

async function Content() {
  await requireAdmin();
  const admin = createAdminClient();

  const { data, error } = await admin
    .from("videos")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("videos", error);
    return (
      <p role="alert" className="rounded-3xl bg-surface p-6 text-center text-sm text-muted">
        Não deu para carregar os vídeos. Atualize a página.
      </p>
    );
  }

  const rows = (data ?? []) as Video[];
  const urls = await signPaths(rows.map((video) => video.thumbnail_path));

  const entries: VideoEntry[] = rows.map((video) => ({
    id: video.id,
    source: video.source,
    url: video.url,
    title: video.title,
    author: video.author,
    thumbnailUrl: video.thumbnail_path ? (urls[video.thumbnail_path] ?? null) : null,
    active: video.active,
  }));

  return (
    <div className="space-y-4">
      <VideoForm />
      <VideoList videos={entries} />
    </div>
  );
}

function VideosSkeleton() {
  return (
    <div className="animate-pulse space-y-3" aria-hidden>
      <div className="h-80 rounded-3xl bg-surface" />
      <div className="h-32 rounded-3xl bg-surface" />
    </div>
  );
}

export default function AdminVideosPage() {
  return (
    <main className="pb-safe mx-auto flex min-h-dvh w-full max-w-md flex-col px-5">
      <AdminHeader current="/admin/videos" />

      <h1 className="font-display text-3xl font-semibold">Vídeos</h1>
      <p className="mt-2 mb-4 text-sm leading-relaxed text-muted">
        O que aparece na aba Vídeos. O app guarda o link, não o arquivo: quem toca é a
        plataforma de origem. Pausar some da aba na hora.
      </p>

      <Suspense fallback={<VideosSkeleton />}>
        <Content />
      </Suspense>
    </main>
  );
}
