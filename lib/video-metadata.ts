import "server-only";
import { MAX_VIDEO_AUTHOR, MAX_VIDEO_TITLE, type ParsedVideo } from "@/lib/video";

/**
 * Título, autor e capa de um vídeo, pelo oEmbed da própria plataforma.
 *
 * oEmbed, e não API com chave: é o endereço público que cada plataforma mantém justamente
 * para quem vai exibir o link. O YouTube responde sem nada; o Meta liberou o seu sem token
 * em junho de 2026; o do TikTok está marcado para ser descontinuado, e é por isso que nada
 * aqui é obrigatório — quando ele sair do ar, o admin digita o título e a aba continua.
 *
 * Nenhuma falha daqui impede o cadastro: o que não vier fica nulo.
 */
export type VideoMetadata = {
  title: string | null;
  author: string | null;
  thumbnailUrl: string | null;
};

const EMPTY: VideoMetadata = { title: null, author: null, thumbnailUrl: null };

const TIMEOUT_MS = 6000;
const MAX_THUMBNAIL_BYTES = 3 * 1024 * 1024;

// De onde as capas podem vir. A URL chega na resposta do oEmbed, mas é o servidor que vai
// buscá-la: sem lista, um provedor comprometido (ou um link de teste em ambiente errado)
// apontaria o nosso servidor para a rede interna.
const THUMBNAIL_HOSTS =
  /(^|\.)(ytimg\.com|ggpht\.com|tiktokcdn\.com|tiktokcdn-us\.com|cdninstagram\.com|fbcdn\.net|kwimgs\.com)$/;

function oembedEndpoint({ source, url }: ParsedVideo) {
  const target = encodeURIComponent(url);
  switch (source) {
    case "youtube":
      return `https://www.youtube.com/oembed?format=json&url=${target}`;
    case "tiktok":
      return `https://www.tiktok.com/oembed?url=${target}`;
    case "instagram":
      return `https://graph.facebook.com/v23.0/instagram_oembed?omitscript=true&url=${target}`;
    case "kwai":
      // O Kwai não publica oEmbed. O card fica com o que o admin digitar.
      return null;
  }
}

function text(value: unknown, max: number) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (!trimmed) return null;
  return trimmed.length > max ? `${trimmed.slice(0, max - 1).trimEnd()}…` : trimmed;
}

function thumbnail(value: unknown) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && THUMBNAIL_HOSTS.test(url.hostname) ? url.toString() : null;
  } catch {
    return null;
  }
}

export async function fetchVideoMetadata(parsed: ParsedVideo): Promise<VideoMetadata> {
  const endpoint = oembedEndpoint(parsed);
  if (!endpoint) return EMPTY;

  try {
    const response = await fetch(endpoint, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) return EMPTY;

    const data = (await response.json()) as Record<string, unknown>;
    return {
      title: text(data.title, MAX_VIDEO_TITLE),
      author: text(data.author_name, MAX_VIDEO_AUTHOR),
      thumbnailUrl: thumbnail(data.thumbnail_url),
    };
  } catch (error) {
    console.error("fetchVideoMetadata", parsed.source, error);
    return EMPTY;
  }
}

/**
 * Baixa a capa para o app guardar.
 *
 * A capa é copiada porque a URL que o TikTok e o Instagram devolvem expira em horas: sem
 * isso, a aba ficaria cheia de quadrado cinza depois de um dia. O vídeo em si continua na
 * plataforma — o que vem para cá é só a imagem que o próprio oEmbed entrega para exibição.
 */
export async function downloadThumbnail(url: string) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) return null;

    const type = response.headers.get("content-type") ?? "";
    if (!type.startsWith("image/")) return null;

    const bytes = await response.arrayBuffer();
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_THUMBNAIL_BYTES) return null;

    return { bytes, type: type.split(";")[0] };
  } catch (error) {
    console.error("downloadThumbnail", error);
    return null;
  }
}
