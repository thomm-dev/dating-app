/**
 * Os vídeos curtos da aba Vídeos: de onde vêm e o que dá para fazer com cada um.
 *
 * O app não hospeda vídeo de terceiro — isso seria reprodução de obra protegida, sem
 * autorização, e contra o termo de uso das quatro plataformas. O que ele guarda é o link, e
 * quem toca é a plataforma de origem.
 *
 * Só o YouTube deixa tocar dentro do app: o player dele tem API e aceita iframe. TikTok,
 * Instagram e Kwai abrem fora. Não é escolha de gosto — o embed deles é um cartão com marca
 * própria, sem controle de playback, e o Kwai não tem embed nenhum.
 */
export type VideoSource = "youtube" | "tiktok" | "instagram" | "kwai";

export const VIDEO_SOURCES: { value: VideoSource; label: string; embeds: boolean }[] = [
  { value: "youtube", label: "YouTube", embeds: true },
  { value: "tiktok", label: "TikTok", embeds: false },
  { value: "instagram", label: "Instagram", embeds: false },
  { value: "kwai", label: "Kwai", embeds: false },
];

export const MAX_VIDEO_TITLE = 120;
export const MAX_VIDEO_AUTHOR = 80;

export function videoSourceLabel(source: string) {
  return VIDEO_SOURCES.find((item) => item.value === source)?.label ?? source;
}

export function videoEmbeds(source: string) {
  return VIDEO_SOURCES.find((item) => item.value === source)?.embeds ?? false;
}

export type ParsedVideo = {
  source: VideoSource;
  /** O id na plataforma. É ele que impede cadastrar o mesmo vídeo duas vezes. */
  externalId: string;
  /** O link limpo, sem os parâmetros de rastreio que vêm no compartilhamento. */
  url: string;
};

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);

const TIKTOK_HOSTS = new Set(["tiktok.com", "www.tiktok.com", "m.tiktok.com", "vm.tiktok.com", "vt.tiktok.com"]);
const INSTAGRAM_HOSTS = new Set(["instagram.com", "www.instagram.com", "m.instagram.com"]);
const KWAI_HOSTS = new Set(["kwai.com", "www.kwai.com", "m.kwai.com", "s.kw.ai", "kwai-video.com"]);

// 11 caracteres no YouTube de hoje, mas a faixa é folgada de propósito: o id é opaco, e
// recusar um vídeo real por causa do tamanho é pior do que aceitar um link que não existe —
// esse a tela mostra vazio e o admin apaga.
const OPAQUE_ID = /^[A-Za-z0-9_-]{5,40}$/;
const DIGITS = /^[0-9]{5,30}$/;

function segments(pathname: string) {
  return pathname.split("/").filter(Boolean);
}

function youtube(url: URL): ParsedVideo | null {
  const parts = segments(url.pathname);
  const id =
    url.hostname === "youtu.be"
      ? parts[0]
      : ["shorts", "embed", "live", "v"].includes(parts[0] ?? "")
        ? parts[1]
        : parts[0] === "watch"
          ? (url.searchParams.get("v") ?? undefined)
          : undefined;

  if (!id || !OPAQUE_ID.test(id)) return null;
  // Um link só para o mesmo vídeo: /shorts/ID e /watch?v=ID são a mesma coisa, e o player
  // de embed aceita os dois pelo id.
  return { source: "youtube", externalId: id, url: `https://www.youtube.com/watch?v=${id}` };
}

function tiktok(url: URL): ParsedVideo | null {
  const parts = segments(url.pathname);
  const videoAt = parts.indexOf("video");

  // Link completo: /@perfil/video/123456. O perfil faz parte do endereço, então o link
  // guardado é o que foi colado, sem os parâmetros.
  if (videoAt > 0 && parts[videoAt + 1] && DIGITS.test(parts[videoAt + 1])) {
    const id = parts[videoAt + 1];
    return { source: "tiktok", externalId: id, url: `https://www.tiktok.com/${parts[0]}/video/${id}` };
  }

  // Link curto do botão de compartilhar: não dá para extrair o id sem seguir o redirecionamento,
  // e o código do próprio link já serve para não repetir o cadastro.
  const code = parts.at(-1);
  if (code && OPAQUE_ID.test(code)) {
    return { source: "tiktok", externalId: code, url: `https://${url.hostname}${url.pathname}` };
  }
  return null;
}

function instagram(url: URL): ParsedVideo | null {
  const parts = segments(url.pathname);
  const kind = parts.findIndex((part) => ["reel", "reels", "p", "tv"].includes(part));
  const code = kind >= 0 ? parts[kind + 1] : undefined;
  if (!code || !OPAQUE_ID.test(code)) return null;
  return { source: "instagram", externalId: code, url: `https://www.instagram.com/reel/${code}/` };
}

function kwai(url: URL): ParsedVideo | null {
  const parts = segments(url.pathname);
  const code = parts.at(-1);
  if (!code || !OPAQUE_ID.test(code)) return null;
  return { source: "kwai", externalId: code, url: `https://${url.hostname}${url.pathname}` };
}

/**
 * Lê o link que o admin colou.
 *
 * Só https: um `javascript:` ou `data:` guardado aqui viraria execução de script na tela de
 * quem assiste. Devolve null para o que não reconhece, em vez de salvar um link que a aba
 * não sabe abrir.
 */
export function parseVideoUrl(input: string): ParsedVideo | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }

  if (url.protocol !== "https:") return null;

  const host = url.hostname.toLowerCase();
  if (YOUTUBE_HOSTS.has(host) || host === "youtu.be") return youtube(url);
  if (TIKTOK_HOSTS.has(host)) return tiktok(url);
  if (INSTAGRAM_HOSTS.has(host)) return instagram(url);
  if (KWAI_HOSTS.has(host)) return kwai(url);
  return null;
}

/**
 * O endereço do player para tocar dentro do app.
 *
 * `youtube-nocookie.com` por padrão do YouTube para quem só quer exibir; `playsinline=1`
 * para o iPhone não abrir o vídeo em tela cheia por cima do app; `rel=0` para a sugestão do
 * fim ficar no mesmo canal.
 */
export function youtubeEmbedUrl(externalId: string) {
  const params = new URLSearchParams({
    playsinline: "1",
    rel: "0",
    modestbranding: "1",
    autoplay: "1",
  });
  return `https://www.youtube-nocookie.com/embed/${externalId}?${params}`;
}
