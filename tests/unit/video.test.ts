import assert from "node:assert/strict";
import { test } from "node:test";
import { parseVideoUrl, videoEmbeds, youtubeEmbedUrl } from "@/lib/video";

test("lê os formatos de link do YouTube", () => {
  const cases = [
    "https://www.youtube.com/shorts/dQw4w9WgXcQ",
    "https://youtube.com/shorts/dQw4w9WgXcQ?feature=share",
    "https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=12s",
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://youtu.be/dQw4w9WgXcQ?si=abc123",
    "https://www.youtube.com/embed/dQw4w9WgXcQ",
    "https://www.youtube.com/live/dQw4w9WgXcQ",
  ];

  for (const input of cases) {
    const parsed = parseVideoUrl(input);
    assert.equal(parsed?.source, "youtube", input);
    assert.equal(parsed?.externalId, "dQw4w9WgXcQ", input);
    // Todos viram o mesmo link: /shorts e /watch do mesmo vídeo não podem ser duas linhas.
    assert.equal(parsed?.url, "https://www.youtube.com/watch?v=dQw4w9WgXcQ", input);
  }
});

test("lê o link do TikTok e joga fora o rastreio", () => {
  const parsed = parseVideoUrl(
    "https://www.tiktok.com/@igrejadojovem/video/7312345678901234567?is_from_webapp=1&sender_device=pc",
  );
  assert.equal(parsed?.source, "tiktok");
  assert.equal(parsed?.externalId, "7312345678901234567");
  assert.equal(parsed?.url, "https://www.tiktok.com/@igrejadojovem/video/7312345678901234567");
});

test("aceita o link curto do TikTok pelo código", () => {
  const parsed = parseVideoUrl("https://vm.tiktok.com/ZMabcdef1/");
  assert.equal(parsed?.source, "tiktok");
  assert.equal(parsed?.externalId, "ZMabcdef1");
});

test("lê reel, post e tv do Instagram", () => {
  for (const kind of ["reel", "reels", "p", "tv"]) {
    const parsed = parseVideoUrl(`https://www.instagram.com/${kind}/C8xYzAbCdEf/?igsh=xyz`);
    assert.equal(parsed?.source, "instagram", kind);
    assert.equal(parsed?.externalId, "C8xYzAbCdEf", kind);
    assert.equal(parsed?.url, "https://www.instagram.com/reel/C8xYzAbCdEf/", kind);
  }
});

test("lê o link do Kwai", () => {
  const parsed = parseVideoUrl("https://www.kwai.com/@pastorjovem/video/5214890123456");
  assert.equal(parsed?.source, "kwai");
  assert.equal(parsed?.externalId, "5214890123456");
});

test("recusa o que não é vídeo de plataforma conhecida", () => {
  const cases = [
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "http://www.youtube.com/shorts/dQw4w9WgXcQ",
    "https://www.youtube.com/",
    "https://www.youtube.com/@canal",
    "https://www.youtube.com/watch?list=PL123",
    "https://vimeo.com/123456",
    "https://www.instagram.com/perfil/",
    "https://evil.example/@a/video/123",
    "não é link",
    "",
  ];
  for (const input of cases) assert.equal(parseVideoUrl(input), null, input);
});

test("só o YouTube toca dentro do app", () => {
  assert.equal(videoEmbeds("youtube"), true);
  assert.equal(videoEmbeds("tiktok"), false);
  assert.equal(videoEmbeds("instagram"), false);
  assert.equal(videoEmbeds("kwai"), false);
  assert.equal(videoEmbeds("qualquer-outra"), false);
});

test("o player sai sem cookie e sem tela cheia forçada", () => {
  const url = youtubeEmbedUrl("dQw4w9WgXcQ");
  assert.ok(url.startsWith("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?"));
  assert.ok(url.includes("playsinline=1"));
});
