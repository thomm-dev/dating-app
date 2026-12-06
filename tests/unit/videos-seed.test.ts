import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { MAX_VIDEO_AUTHOR, MAX_VIDEO_TITLE, parseVideoUrl } from "@/lib/video";

type Entry = { url: string; title: string; author: string };

const lista: Entry[] = JSON.parse(
  readFileSync(new URL("../../scripts/videos.json", import.meta.url), "utf8"),
);

// A lista é curada à mão e cresce com o tempo. O teste não diz se o vídeo é bom — diz que
// o arquivo continua cadastrável: link que o app entende, sem repetição, e campos dentro
// do que o banco aceita. Um link quebrado aqui vira card preto na aba.
test("a lista de vídeos tem conteúdo para encher o feed", () => {
  assert.ok(lista.length >= 100, `só ${lista.length} vídeos`);
});

test("todo link da lista é reconhecido pelo app", () => {
  for (const entry of lista) {
    assert.ok(parseVideoUrl(entry.url), entry.url);
  }
});

test("nenhum vídeo está repetido", () => {
  const chaves = lista.map((entry) => {
    const parsed = parseVideoUrl(entry.url);
    return `${parsed?.source}:${parsed?.externalId}`;
  });
  assert.equal(new Set(chaves).size, chaves.length);
});

test("título e autor cabem no banco", () => {
  for (const { title, author } of lista) {
    assert.ok(title.length >= 10 && title.length <= MAX_VIDEO_TITLE, title);
    assert.ok(author.length > 0 && author.length <= MAX_VIDEO_AUTHOR, author);
    // Hashtag é ruído no card: a curadoria tira antes de salvar.
    assert.ok(!title.includes("#"), title);
  }
});

test("a lista não é de um canal só", () => {
  const canais = new Set(lista.map((entry) => entry.author));
  assert.ok(canais.size >= 8, `só ${canais.size} canais`);
});
