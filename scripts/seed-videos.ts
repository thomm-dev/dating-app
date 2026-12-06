// Cadastra a lista curada de Shorts na aba Vídeos:
//   npm run seed:videos
//   npm run seed:videos -- --remove
//
// Faz o mesmo caminho do painel, em lote: lê o link, busca título e capa no oEmbed da
// plataforma, guarda a capa no Storage e grava a linha. Rodar de novo não duplica nada —
// o par (source, external_id) é único, e o que já está lá é pulado.
//
// A lista fica em scripts/videos.json. São links, não arquivos: o vídeo continua na
// plataforma de origem, que é quem toca e quem conta a visualização.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { parseVideoUrl } from "../lib/video";

const MEDIA_BUCKET = "media";
const VIDEO_FOLDER = "videos";
const TIMEOUT_MS = 10000;
const MAX_THUMBNAIL_BYTES = 3 * 1024 * 1024;

// A mesma lista de CDNs do app: a URL da capa vem de fora, e é o servidor que vai buscá-la.
const THUMBNAIL_HOSTS = /(^|\.)(ytimg\.com|ggpht\.com|tiktokcdn\.com|tiktokcdn-us\.com|cdninstagram\.com|fbcdn\.net|kwimgs\.com)$/;

type Entry = { url: string; title: string; author: string };

function supabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Preencha o Supabase no .env.local antes de rodar.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function lista(): Entry[] {
  return JSON.parse(readFileSync(join(import.meta.dirname, "videos.json"), "utf8"));
}

async function thumbnailUrl(videoUrl: string) {
  const endpoint = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(videoUrl)}`;
  try {
    const response = await fetch(endpoint, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) return null;
    const data = (await response.json()) as { thumbnail_url?: string };
    if (!data.thumbnail_url) return null;
    const parsed = new URL(data.thumbnail_url);
    return parsed.protocol === "https:" && THUMBNAIL_HOSTS.test(parsed.hostname) ? parsed.toString() : null;
  } catch {
    return null;
  }
}

async function guardaCapa(supabase: SupabaseClient, url: string) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) return null;

    const type = (response.headers.get("content-type") ?? "").split(";")[0];
    if (!type.startsWith("image/")) return null;

    const bytes = await response.arrayBuffer();
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_THUMBNAIL_BYTES) return null;

    const path = `${VIDEO_FOLDER}/${crypto.randomUUID()}.jpg`;
    const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(path, bytes, { contentType: type });
    if (error) {
      console.error("  capa:", error.message);
      return null;
    }
    return path;
  } catch {
    return null;
  }
}

async function seed(supabase: SupabaseClient) {
  const entries = lista();
  let novos = 0;
  let pulados = 0;
  let semCapa = 0;

  for (const entry of entries) {
    const video = parseVideoUrl(entry.url);
    if (!video) {
      console.error(`link não reconhecido: ${entry.url}`);
      continue;
    }

    const { data: existente } = await supabase
      .from("videos")
      .select("id")
      .eq("source", video.source)
      .eq("external_id", video.externalId)
      .maybeSingle();

    if (existente) {
      pulados += 1;
      continue;
    }

    const capa = await thumbnailUrl(video.url);
    const thumbnailPath = capa ? await guardaCapa(supabase, capa) : null;
    if (!thumbnailPath) semCapa += 1;

    const { error } = await supabase.from("videos").insert({
      source: video.source,
      external_id: video.externalId,
      url: video.url,
      title: entry.title,
      author: entry.author,
      thumbnail_path: thumbnailPath,
    });

    if (error) {
      console.error(`  ${entry.title}: ${error.message}`);
      continue;
    }
    novos += 1;
  }

  console.log(`${novos} vídeos cadastrados, ${pulados} já estavam lá, ${semCapa} sem capa.`);
}

async function remove(supabase: SupabaseClient) {
  const ids = lista()
    .map((entry) => parseVideoUrl(entry.url)?.externalId)
    .filter((id): id is string => Boolean(id));

  const { data: rows, error: readError } = await supabase
    .from("videos")
    .select("id, thumbnail_path")
    .in("external_id", ids);
  if (readError) throw readError;

  const paths = (rows ?? []).map((row) => row.thumbnail_path).filter((path): path is string => Boolean(path));
  if (paths.length > 0) await supabase.storage.from(MEDIA_BUCKET).remove(paths);

  const { error } = await supabase.from("videos").delete().in("external_id", ids);
  if (error) throw error;

  console.log(`${rows?.length ?? 0} vídeos removidos.`);
}

async function run() {
  const supabase = supabaseAdmin();
  if (process.argv.includes("--remove")) await remove(supabase);
  else await seed(supabase);
}

run().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
