"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { MEDIA_BUCKET } from "@/lib/config";
import { requireAdmin } from "@/lib/dal";
import { createAdminClient } from "@/lib/supabase/admin";
import { downloadThumbnail, fetchVideoMetadata } from "@/lib/video-metadata";
import { MAX_VIDEO_AUTHOR, MAX_VIDEO_TITLE, parseVideoUrl } from "@/lib/video";
import type { AdminResult } from "@/app/admin/actions";

const FAILED: AdminResult = { ok: false, message: "Não deu para salvar. Tente de novo." };

// As capas ficam fora das pastas dos usuários, como as imagens dos anúncios: ninguém as
// alcança pela RLS, e o signPaths (service role) assina para quem o feed liberar.
const VIDEO_FOLDER = "videos";

const idSchema = z.uuid();

const formSchema = z.object({
  url: z.string().trim().min(1).max(600),
  // O admin pode escrever o título à mão: o oEmbed do TikTok vai ser descontinuado, e o
  // Kwai nunca teve. Quando vem vazio, vale o que a plataforma devolveu.
  title: z.string().trim().max(MAX_VIDEO_TITLE).optional(),
  author: z.string().trim().max(MAX_VIDEO_AUTHOR).optional(),
});

export async function createVideo(formData: FormData): Promise<AdminResult> {
  await requireAdmin();

  const parsedForm = formSchema.safeParse({
    url: formData.get("url"),
    title: formData.get("title") ?? undefined,
    author: formData.get("author") ?? undefined,
  });
  if (!parsedForm.success) return FAILED;

  const video = parseVideoUrl(parsedForm.data.url);
  if (!video) {
    return {
      ok: false,
      message: "Link não reconhecido. Cole o endereço do vídeo no YouTube, TikTok, Instagram ou Kwai.",
    };
  }

  const metadata = await fetchVideoMetadata(video);
  const title = parsedForm.data.title || metadata.title;
  const author = parsedForm.data.author || metadata.author;

  const admin = createAdminClient();

  // A capa primeiro: sem ela a linha entra do mesmo jeito, só com o espaço cinza.
  let thumbnailPath: string | null = null;
  if (metadata.thumbnailUrl) {
    const image = await downloadThumbnail(metadata.thumbnailUrl);
    if (image) {
      const path = `${VIDEO_FOLDER}/${crypto.randomUUID()}.jpg`;
      const { error } = await admin.storage
        .from(MEDIA_BUCKET)
        .upload(path, image.bytes, { contentType: image.type });
      if (error) console.error("createVideo upload", error);
      else thumbnailPath = path;
    }
  }

  const { error } = await admin.from("videos").insert({
    source: video.source,
    external_id: video.externalId,
    url: video.url,
    title,
    author,
    thumbnail_path: thumbnailPath,
  });

  if (error) {
    if (thumbnailPath) await admin.storage.from(MEDIA_BUCKET).remove([thumbnailPath]);
    // 23505: o par (source, external_id) já está na tabela.
    if (error.code === "23505") return { ok: false, message: "Esse vídeo já está cadastrado." };
    console.error("createVideo", error);
    return FAILED;
  }

  revalidatePath("/admin/videos");
  revalidatePath("/videos");
  return { ok: true };
}

export async function setVideoActive(id: string, active: boolean): Promise<AdminResult> {
  await requireAdmin();
  if (!idSchema.safeParse(id).success) return FAILED;

  const { error } = await createAdminClient().from("videos").update({ active }).eq("id", id);

  if (error) {
    console.error("setVideoActive", error);
    return FAILED;
  }

  revalidatePath("/admin/videos");
  revalidatePath("/videos");
  return { ok: true };
}

export async function deleteVideo(id: string): Promise<AdminResult> {
  await requireAdmin();
  if (!idSchema.safeParse(id).success) return FAILED;

  const admin = createAdminClient();

  const { data: video, error: readError } = await admin
    .from("videos")
    .select("thumbnail_path")
    .eq("id", id)
    .maybeSingle();

  if (readError) {
    console.error("deleteVideo", readError);
    return FAILED;
  }
  if (!video) return FAILED;

  const { error } = await admin.from("videos").delete().eq("id", id);
  if (error) {
    console.error("deleteVideo", error);
    return FAILED;
  }

  if (video.thumbnail_path) {
    const { error: removeError } = await admin.storage
      .from(MEDIA_BUCKET)
      .remove([video.thumbnail_path]);
    // A linha já saiu: um arquivo órfão no Storage não justifica mostrar erro a quem apagou.
    if (removeError) console.error("deleteVideo remove", removeError);
  }

  revalidatePath("/admin/videos");
  revalidatePath("/videos");
  return { ok: true };
}
