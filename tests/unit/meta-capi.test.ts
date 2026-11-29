import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { buildLeadPayload, fbcFromClickId } from "@/lib/meta-capi";

const sha = (value: string) => createHash("sha256").update(value).digest("hex");

const base = {
  eventId: "evento-1",
  email: "Maria@Exemplo.COM ",
  phone: "(11) 91234-5678",
  name: "  Maria Clara Souza ",
  sourceUrl: "https://agape.app/",
};

test("e-mail vai com hash, em minúsculas e sem espaço", () => {
  const { data } = buildLeadPayload(base);
  assert.deepEqual(data[0].user_data.em, [sha("maria@exemplo.com")]);
});

test("telefone perde a máscara antes do hash", () => {
  // Com os parênteses e o traço, o hash não casa com o do lado da Meta e o lead chega
  // sem identificar ninguém.
  const { data } = buildLeadPayload({ ...base, phone: "5511912345678" });
  assert.deepEqual(data[0].user_data.ph, [sha("5511912345678")]);
  assert.deepEqual(buildLeadPayload(base).data[0].user_data.ph, [sha("11912345678")]);
});

test("manda só o primeiro nome, que é o que a Meta compara", () => {
  const { data } = buildLeadPayload(base);
  assert.deepEqual(data[0].user_data.fn, [sha("maria")]);
});

test("nenhum dado pessoal sai em claro", () => {
  const json = JSON.stringify(buildLeadPayload(base));
  for (const secret of ["maria@exemplo.com", "Maria", "91234", "5678"]) {
    assert.equal(json.includes(secret), false, `vazou "${secret}" no corpo do evento`);
  }
});

test("o event_id é repassado intacto: é ele que evita contar o lead duas vezes", () => {
  const { data } = buildLeadPayload({ ...base, eventId: "abc-123" });
  assert.equal(data[0].event_id, "abc-123");
});

test("identificadores de navegador vão sem hash, e só quando existem", () => {
  const semCookies = buildLeadPayload(base).data[0].user_data;
  assert.equal("fbp" in semCookies, false);
  assert.equal("client_ip_address" in semCookies, false);

  const comCookies = buildLeadPayload({
    ...base,
    fbp: "fb.1.1700000000.123",
    clientIp: "200.1.2.3",
    userAgent: "Mozilla/5.0",
  }).data[0].user_data;
  assert.equal(comCookies.fbp, "fb.1.1700000000.123");
  assert.equal(comCookies.client_ip_address, "200.1.2.3");
  assert.equal(comCookies.client_user_agent, "Mozilla/5.0");
});

test("external_id vai com hash, e só quando existe", () => {
  // É o que costura o lead da /lp ao cadastro de dias depois: os dois eventos chegam na
  // Meta com o mesmo external_id, sem depender de cookie nem de aparelho.
  const leadId = "29112026-0307-0f1e2d3c-4b5a-4968-8778-6a5b4c3d2e1f";
  const { data } = buildLeadPayload({ ...base, externalId: leadId });
  assert.deepEqual(data[0].user_data.external_id, [sha(leadId)]);
  assert.equal("external_id" in buildLeadPayload(base).data[0].user_data, false);
});

test("sem e-mail e sem telefone, o lead ainda sai — é o caso da /lp", () => {
  // O formulário da página-ponte pede só nome e idade. Antes a função exigia os dois
  // campos e teria quebrado em tempo de execução ao montar o hash de `undefined`.
  const { data } = buildLeadPayload({
    eventId: "evento-2",
    name: "Maria",
    externalId: "29112026-0307-0f1e2d3c-4b5a-4968-8778-6a5b4c3d2e1f",
    sourceUrl: "https://agape.app/lp",
  });
  assert.equal("em" in data[0].user_data, false);
  assert.equal("ph" in data[0].user_data, false);
  assert.deepEqual(data[0].user_data.fn, [sha("maria")]);
});

test("evento é marcado como vindo do site", () => {
  const { data } = buildLeadPayload(base);
  assert.equal(data[0].event_name, "Lead");
  assert.equal(data[0].action_source, "website");
  assert.equal(data[0].event_source_url, "https://agape.app/");
});

test("fbclid vira fbc no formato da Meta", () => {
  assert.equal(fbcFromClickId("IwAR123", 1700000000000), "fb.1.1700000000000.IwAR123");
  assert.equal(fbcFromClickId(undefined), undefined);
  assert.equal(fbcFromClickId(""), undefined);
});
