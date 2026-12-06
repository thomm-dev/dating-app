import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DAILY_MESSAGES,
  DAILY_MESSAGE_MEMORY,
  MAX_DAILY_MESSAGE_BODY,
  dailyMessageBody,
  pickDailyMessage,
} from "@/lib/daily-message";
import { verifyCronRequest } from "@/lib/cron";

test("a lista tem mensagem para muito mais dias do que a memória", () => {
  assert.ok(DAILY_MESSAGES.length > DAILY_MESSAGE_MEMORY * 2);
});

test("as chaves não repetem", () => {
  const keys = new Set(DAILY_MESSAGES.map((message) => message.key));
  assert.equal(keys.size, DAILY_MESSAGES.length);
});

test("toda mensagem cabe na notificação", () => {
  for (const message of DAILY_MESSAGES) {
    const body = dailyMessageBody(message);
    assert.ok(
      body.length <= MAX_DAILY_MESSAGE_BODY,
      `"${message.key}" tem ${body.length} caracteres: ${body}`,
    );
    assert.ok(message.text.length > 0 && message.reference.length > 0, message.key);
  }
});

test("o sorteio não repete o que saiu há pouco", () => {
  const recent = DAILY_MESSAGES.slice(0, 5).map((message) => message.key);
  for (const random of [0, 0.25, 0.5, 0.75, 0.999999]) {
    assert.ok(!recent.includes(pickDailyMessage(recent, random).key));
  }
});

test("com a lista inteira no histórico, ainda sai uma mensagem", () => {
  const all = DAILY_MESSAGES.map((message) => message.key);
  assert.equal(pickDailyMessage(all, 0).key, DAILY_MESSAGES[0].key);
});

test("random = 1 não escapa da lista", () => {
  assert.ok(pickDailyMessage([], 1));
  assert.equal(pickDailyMessage([], 1).key, DAILY_MESSAGES.at(-1)?.key);
});

test("o cron só aceita o Bearer com o segredo configurado", () => {
  const original = process.env.CRON_SECRET;
  try {
    process.env.CRON_SECRET = "segredo";
    assert.equal(verifyCronRequest("Bearer segredo"), true);
    assert.equal(verifyCronRequest("Bearer errado"), false);
    assert.equal(verifyCronRequest("Bearer segredo "), false);
    assert.equal(verifyCronRequest("segredo"), false);
    assert.equal(verifyCronRequest("bearer segredo"), false);
    assert.equal(verifyCronRequest(null), false);

    // Sem segredo no ambiente, a rota fica fechada em vez de aceitar qualquer coisa.
    delete process.env.CRON_SECRET;
    assert.equal(verifyCronRequest("Bearer segredo"), false);
    assert.equal(verifyCronRequest("Bearer "), false);
  } finally {
    if (original === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = original;
  }
});
