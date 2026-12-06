import type { Metadata } from "next";
import { Suspense } from "react";
import { BottomNav } from "@/components/bottom-nav";
import { GradientBackground } from "@/components/gradient-background";
import { Wordmark } from "@/components/wordmark";
import { requireMember } from "@/lib/dal";
import { signPaths } from "@/lib/media";
import { createClient } from "@/lib/supabase/server";
import type { Video } from "@/lib/types";
import { VideoFeed, type FeedVideo } from "./video-feed";

export const metadata: Metadata = { title: "Vídeos" };

// Quantos vídeos entram numa carga. Com um card por tela, ninguém rola além disso de uma vez.
const FEED_SIZE = 40;

async function Content() {
  await requireMember();
  const supabase = await createClient();

  // A RLS já esconde o que está pausado: o filtro aqui é o mesmo da política, e serve para
  // o índice do feed ser usado.
  const { data, error } = await supabase
    .from("videos")
    .select("id, source, external_id, url, title, author, thumbnail_path")
    .eq("active", true)
    .order("created_at", { ascending: false })
    .limit(FEED_SIZE);

  if (error) console.error("videos", error);

  const rows = (data ?? []) as Video[];
  const urls = await signPaths(rows.map((video) => video.thumbnail_path));

  const videos: FeedVideo[] = rows.map((video) => ({
    id: video.id,
    source: video.source,
    externalId: video.external_id,
    url: video.url,
    title: video.title,
    author: video.author,
    thumbnailUrl: video.thumbnail_path ? (urls[video.thumbnail_path] ?? null) : null,
  }));

  return <VideoFeed videos={videos} />;
}

function FeedSkeleton() {
  return (
    <div className="min-h-0 flex-1 animate-pulse px-4 py-2" aria-hidden>
      <div className="size-full rounded-[2rem] bg-surface" />
    </div>
  );
}

export default function VideosPage() {
  return (
    <main className="isolate flex h-dvh flex-col overflow-hidden">
      <GradientBackground />

      <header className="pt-safe shrink-0">
        <div className="flex h-16 items-center justify-center px-5">
          <Wordmark />
        </div>
      </header>

      <Suspense fallback={<FeedSkeleton />}>
        <Content />
      </Suspense>

      <div className="shrink-0">
        <BottomNav active="videos" />
      </div>
    </main>
  );
}
