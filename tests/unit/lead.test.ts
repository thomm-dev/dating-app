import assert from "node:assert/strict";
import { test } from "node:test";
import { LEAD_ID_PATTERN, isLeadId, newLeadId } from "@/lib/lead";

test("o id começa pelo carimbo de data, em UTC", () => {
  // 2026-11-29T03:07Z. Num fuso negativo, a data local ainda é dia 28 — se o id usasse o
  // relógio do servidor, dois leads do mesmo minuto cairiam em dias diferentes conforme
  // a região em que a função rodou.
  const id = newLeadId(new Date(Date.UTC(2026, 10, 29, 3, 7)));
  assert.equal(id.slice(0, 14), "29112026-0307-");
});

test("dia, mês e hora vão com dois dígitos", () => {
  const id = newLeadId(new Date(Date.UTC(2026, 0, 2, 0, 0)));
  assert.equal(id.slice(0, 14), "02012026-0000-");
});

test("o formato é o mesmo que o banco cobra", () => {
  assert.match(newLeadId(), LEAD_ID_PATTERN);
});

test("dois leads do mesmo minuto não colidem", () => {
  const moment = new Date(Date.UTC(2026, 10, 29, 3, 7));
  assert.notEqual(newLeadId(moment), newLeadId(moment));
});

test("isLeadId recusa o que não veio de nós", () => {
  // O valor chega do localStorage do navegador no cadastro: qualquer um edita.
  assert.equal(isLeadId(newLeadId()), true);
  assert.equal(isLeadId(""), false);
  assert.equal(isLeadId(null), false);
  assert.equal(isLeadId(crypto.randomUUID()), false);
  assert.equal(isLeadId(`29112026-0307-${crypto.randomUUID().toUpperCase()}`), false);
  assert.equal(isLeadId("29112026-0307-nao-e-um-uuid"), false);
});
