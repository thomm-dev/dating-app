import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { paymentMethods } from "@/lib/abacatepay";

const realError = console.error;
before(() => {
  console.error = () => {};
});
after(() => {
  console.error = realError;
});

test("sem a variável, usa Pix — o padrão enquanto o cartão não é liberado", () => {
  assert.deepEqual(paymentMethods(undefined), ["PIX"]);
  assert.deepEqual(paymentMethods(""), ["PIX"]);
  assert.deepEqual(paymentMethods("   "), ["PIX"]);
});

test("aceita um método", () => {
  assert.deepEqual(paymentMethods("PIX"), ["PIX"]);
  assert.deepEqual(paymentMethods("CARD"), ["CARD"]);
});

test("aceita os dois, na ordem em que vieram", () => {
  assert.deepEqual(paymentMethods("CARD,PIX"), ["CARD", "PIX"]);
  assert.deepEqual(paymentMethods("PIX,CARD"), ["PIX", "CARD"]);
});

test("tolera espaço e caixa baixa, que é como se digita no .env", () => {
  assert.deepEqual(paymentMethods(" pix , card "), ["PIX", "CARD"]);
});

test("não repete método", () => {
  assert.deepEqual(paymentMethods("PIX,PIX"), ["PIX"]);
});

test("valor inválido não vira requisição quebrada: volta para o padrão", () => {
  // Mandar BOLETO para assinatura daria 422 e derrubaria todo checkout.
  assert.deepEqual(paymentMethods("BOLETO"), ["PIX"]);
  assert.deepEqual(paymentMethods("CARD,BOLETO"), ["PIX"]);
  assert.deepEqual(paymentMethods("qualquer coisa"), ["PIX"]);
});

test("dá para voltar ao cartão sem deploy quando a loja liberar", () => {
  assert.deepEqual(paymentMethods("CARD"), ["CARD"]);
});
