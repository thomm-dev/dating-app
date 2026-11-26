import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { parseWhatsappGroupUrl } from "@/lib/whatsapp";

// A função reclama no console quando recusa um link — é assim que um .env errado aparece
// em produção. Aqui vira só ruído. Tem que ser em hook: o corpo do módulo roda antes dos
// testes, então restaurar no fim do arquivo devolveria o console cedo demais.
const realError = console.error;
before(() => {
  console.error = () => {};
});
after(() => {
  console.error = realError;
});

test("aceita os links de grupo e de conversa do WhatsApp", () => {
  assert.equal(
    parseWhatsappGroupUrl("https://chat.whatsapp.com/ABC123xyz"),
    "https://chat.whatsapp.com/ABC123xyz",
  );
  assert.equal(parseWhatsappGroupUrl("https://wa.me/5511912345678"), "https://wa.me/5511912345678");
  assert.equal(
    parseWhatsappGroupUrl("https://api.whatsapp.com/send?phone=5511912345678"),
    "https://api.whatsapp.com/send?phone=5511912345678",
  );
});

test("tolera espaço em volta, que é o erro mais comum ao colar no .env", () => {
  assert.equal(
    parseWhatsappGroupUrl("  https://chat.whatsapp.com/ABC123xyz\n"),
    "https://chat.whatsapp.com/ABC123xyz",
  );
});

test("variável ausente ou vazia não redireciona ninguém", () => {
  assert.equal(parseWhatsappGroupUrl(undefined), undefined);
  assert.equal(parseWhatsappGroupUrl(""), undefined);
  assert.equal(parseWhatsappGroupUrl("   "), undefined);
});

test("recusa host que não é do WhatsApp", () => {
  assert.equal(parseWhatsappGroupUrl("https://exemplo.com/grupo"), undefined);
  assert.equal(parseWhatsappGroupUrl("https://t.me/grupo"), undefined);
});

test("recusa domínio que só termina parecido com o do WhatsApp", () => {
  // O caso que um `endsWith` deixaria passar.
  assert.equal(parseWhatsappGroupUrl("https://chat.whatsapp.com.golpe.net/ABC"), undefined);
  assert.equal(parseWhatsappGroupUrl("https://naowhatsapp.com/ABC"), undefined);
});

test("recusa esquema que não é https", () => {
  assert.equal(parseWhatsappGroupUrl("http://chat.whatsapp.com/ABC123xyz"), undefined);
  assert.equal(parseWhatsappGroupUrl("javascript:alert(1)"), undefined);
});

test("recusa texto que não é URL", () => {
  assert.equal(parseWhatsappGroupUrl("chat.whatsapp.com/ABC123xyz"), undefined);
  assert.equal(parseWhatsappGroupUrl("cole o link aqui"), undefined);
});
