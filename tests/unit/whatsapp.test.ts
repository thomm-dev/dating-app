import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { groupUrlForAge, parseWhatsappGroupUrl, YOUNG_MAX_AGE } from "@/lib/whatsapp";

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

// ---- a faixa de idade decide o grupo

const YOUNG = "https://chat.whatsapp.com/GRUPO-JOVEM";
const OLDER = "https://chat.whatsapp.com/GRUPO-30MAIS";

before(() => {
  process.env.WHATSAPP_GROUP_URL_YOUNG = YOUNG;
  process.env.WHATSAPP_GROUP_URL_OLDER = OLDER;
});
after(() => {
  delete process.env.WHATSAPP_GROUP_URL_YOUNG;
  delete process.env.WHATSAPP_GROUP_URL_OLDER;
});

test("de 18 a 29 anos vai para o grupo dos mais novos", () => {
  assert.equal(groupUrlForAge(18), YOUNG);
  assert.equal(groupUrlForAge(27), YOUNG);
  assert.equal(groupUrlForAge(YOUNG_MAX_AGE), YOUNG);
});

test("de 30 em diante vai para o outro grupo", () => {
  // O par que mais importa: um ano de diferença em volta da fronteira.
  assert.equal(groupUrlForAge(YOUNG_MAX_AGE + 1), OLDER);
  assert.equal(groupUrlForAge(45), OLDER);
  assert.equal(groupUrlForAge(60), OLDER);
});

test("sem idade não manda ninguém para grupo nenhum", () => {
  // O cadastro da landing principal não pergunta idade: quando o lead da /lp não aparece,
  // é melhor não dar link do que arriscar a faixa errada.
  assert.equal(groupUrlForAge(null), undefined);
  assert.equal(groupUrlForAge(undefined), undefined);
  assert.equal(groupUrlForAge(Number.NaN), undefined);
});

test("grupo não configurado não derruba a escolha, só não redireciona", () => {
  const real = process.env.WHATSAPP_GROUP_URL_OLDER;
  delete process.env.WHATSAPP_GROUP_URL_OLDER;
  assert.equal(groupUrlForAge(40), undefined);
  // A outra faixa continua funcionando: um .env pela metade não leva os dois públicos.
  assert.equal(groupUrlForAge(20), YOUNG);
  process.env.WHATSAPP_GROUP_URL_OLDER = real;
});
