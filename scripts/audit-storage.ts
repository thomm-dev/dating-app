// Mede o que ocupa o bucket e cruza com o banco para achar arquivo órfão.
// SÓ LEITURA: não apaga, não move, não reescreve nada.
//
// Rode com: npx tsx --env-file=.env.local scripts/audit-storage.ts
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Faltam NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY");

const BUCKET = "media";
const PAGE = 1000;
const STORY_TTL_HOURS = 24;

const db = createClient(url, key, { auth: { persistSession: false } });

type Obj = { path: string; size: number; createdAt: string | null };

function mb(bytes: number) {
  return (bytes / 1024 / 1024).toFixed(1).padStart(8) + " MB";
}

function extensionOf(path: string) {
  return path.split(".").pop()?.toLowerCase() ?? "(sem extensão)";
}

/** O list do Storage é por pasta e paginado: a raiz dá as pastas, cada pasta dá os arquivos. */
async function listAll(): Promise<Obj[]> {
  const out: Obj[] = [];
  const folders: string[] = [];

  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await db.storage.from(BUCKET).list("", { limit: PAGE, offset });
    if (error) throw error;
    if (!data?.length) break;
    // Pasta vem sem id; arquivo na raiz vem com id.
    for (const entry of data) {
      if (entry.id === null) folders.push(entry.name);
      else out.push({ path: entry.name, size: entry.metadata?.size ?? 0, createdAt: entry.created_at });
    }
    if (data.length < PAGE) break;
  }

  for (const folder of folders) {
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await db.storage.from(BUCKET).list(folder, { limit: PAGE, offset });
      if (error) throw error;
      if (!data?.length) break;
      for (const entry of data) {
        if (entry.id === null) continue; // Subpasta: o app não cria nenhuma.
        out.push({
          path: `${folder}/${entry.name}`,
          size: entry.metadata?.size ?? 0,
          createdAt: entry.created_at,
        });
      }
      if (data.length < PAGE) break;
    }
  }

  return out;
}

/** Todo caminho que alguma linha do banco ainda aponta. */
async function referencedPaths() {
  const refs = new Set<string>();
  const add = (value: unknown) => {
    if (typeof value === "string" && value) refs.add(value);
  };

  const { data: profiles } = await db.from("profiles").select("video_path, photo_paths");
  for (const row of profiles ?? []) {
    add(row.video_path);
    for (const path of row.photo_paths ?? []) add(path);
  }

  const { data: stories } = await db.from("stories").select("media_path");
  for (const row of stories ?? []) add(row.media_path);

  const { data: events } = await db.from("events").select("photo_paths");
  for (const row of events ?? []) for (const path of row.photo_paths ?? []) add(path);

  const { data: ads } = await db.from("ads").select("image_path");
  for (const row of ads ?? []) add(row.image_path);

  return refs;
}

/** Story vencido cujo arquivo ainda está lá: a limpeza roda no app e pode ter falhado. */
async function expiredStories() {
  const cutoff = new Date(Date.now() - STORY_TTL_HOURS * 3600_000).toISOString();
  const { data } = await db.from("stories").select("media_path").lt("created_at", cutoff);
  return new Set((data ?? []).map((row) => row.media_path as string));
}

function report(title: string, groups: Map<string, { count: number; size: number }>, total: number) {
  console.log(`\n${title}`);
  const rows = [...groups.entries()].sort((a, b) => b[1].size - a[1].size);
  for (const [name, { count, size }] of rows) {
    const share = total ? ((size / total) * 100).toFixed(1).padStart(5) : "  0.0";
    console.log(`  ${mb(size)}  ${share}%  ${String(count).padStart(5)} arq.  ${name}`);
  }
}

function groupBy(objects: Obj[], keyOf: (o: Obj) => string) {
  const groups = new Map<string, { count: number; size: number }>();
  for (const object of objects) {
    const key = keyOf(object);
    const current = groups.get(key) ?? { count: 0, size: 0 };
    groups.set(key, { count: current.count + 1, size: current.size + object.size });
  }
  return groups;
}

async function main() {
  console.log("Lendo o bucket… (nada é alterado)");
  const objects = await listAll();
  const total = objects.reduce((sum, o) => sum + o.size, 0);

  console.log(`\n${objects.length} arquivos, ${mb(total)} no total (limite do plano: 1024 MB)`);

  report("Por extensão:", groupBy(objects, (o) => extensionOf(o.path)), total);

  const refs = await referencedPaths();
  const expired = await expiredStories();

  const orphans = objects.filter((o) => !refs.has(o.path));
  const orphanSize = orphans.reduce((sum, o) => sum + o.size, 0);
  const expiredFiles = objects.filter((o) => expired.has(o.path));
  const expiredSize = expiredFiles.reduce((sum, o) => sum + o.size, 0);

  console.log("\nO que dá para recuperar sem tocar em nada que está em uso:");
  console.log(`  órfãos (nenhuma linha do banco aponta): ${orphans.length} arq., ${mb(orphanSize)}`);
  console.log(`  stories vencidos ainda no disco:        ${expiredFiles.length} arq., ${mb(expiredSize)}`);

  const videos = objects.filter((o) => ["mp4", "webm", "mov"].includes(extensionOf(o.path)));
  const videoSize = videos.reduce((sum, o) => sum + o.size, 0);
  if (videos.length) {
    const avg = videoSize / videos.length;
    console.log(
      `\nVídeos: ${videos.length} arq., ${mb(videoSize)} (${((videoSize / total) * 100).toFixed(1)}% do bucket), média de ${mb(avg).trim()}`,
    );
  }

  console.log("\n20 maiores arquivos:");
  for (const object of [...objects].sort((a, b) => b.size - a.size).slice(0, 20)) {
    const tag = refs.has(object.path) ? "em uso " : "ÓRFÃO  ";
    console.log(`  ${mb(object.size)}  ${tag} ${object.path}`);
  }
}

main();
