import "server-only";
import crypto from "node:crypto";

// Chave pública publicada na documentação do AbacatePay. Não é segredo da conta.
const ABACATEPAY_PUBLIC_KEY =
  "t9dXRhHHo3yDEj5pVDYz0frf7q6bMKyMRmxxCPIPp3RCplBfXRxqlC6ZpiWmOqj4L63qEaeUOtrCI8P0VMUgo6iIga2ri9ogaHFs0WIIywSMg0q7RmBfybe1E5XJcfC4IW3alNqym0tXoAKkzvfEjZxV6bE0oG2zJrNNYmUCKZyV0KZ3JS8Votf9EAWWYdiDkMkpbMdPggfh1EqHlVkMiTady6jOR3hyzGEHrIz2Ret0xHKMbiqkr9HS1JhNHDX9";

function apiUrl() {
  return process.env.ABACATEPAY_API_URL ?? "https://api.abacatepay.com/v2";
}

export function isAbacatePayConfigured() {
  return Boolean(process.env.ABACATEPAY_API_KEY && process.env.ABACATEPAY_PRO_PRODUCT_ID);
}

/**
 * Quais variáveis estão faltando. Nunca devolve valor nenhum — só o nome do que não foi
 * preenchido, para o log poder dizer o que está errado sem vazar a chave.
 *
 * Existe porque a tela mostra "Não deu para abrir o pagamento" para quatro causas
 * diferentes. Em produção, sem isto, uma variável faltando não deixava rastro nenhum.
 */
export function missingAbacatePayConfig(): string[] {
  const missing: string[] = [];
  if (!process.env.ABACATEPAY_API_KEY) missing.push("ABACATEPAY_API_KEY");
  if (!process.env.ABACATEPAY_PRO_PRODUCT_ID) missing.push("ABACATEPAY_PRO_PRODUCT_ID");
  return missing;
}

// O suficiente para ler a mensagem da API sem despejar uma página de erro inteira no log.
const MAX_ERROR_BODY = 400;

async function post<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`${apiUrl()}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.ABACATEPAY_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });

  // Texto antes de JSON: quando a resposta não é JSON — página de erro do proxy, 502 em
  // HTML, rota errada — o `.json()` falhava e o log dizia só `null`, escondendo a causa.
  const raw = await response.text().catch(() => "");

  let json: { data: T; error: unknown; success: boolean } | null = null;
  try {
    json = JSON.parse(raw);
  } catch {
    json = null;
  }

  if (!response.ok || !json?.success) {
    // A chave não aparece aqui: só vão o que mandamos como rota, o status e o corpo da
    // resposta. É este texto que diz se o problema é versão da chave, permissão da chave
    // ou assinatura não liberada na conta.
    throw new Error(
      `AbacatePay ${path}: HTTP ${response.status} — ${raw.slice(0, MAX_ERROR_BODY) || "(resposta vazia)"}`,
    );
  }
  return json.data;
}

// Cartão e Pix Automático são liberados loja a loja no AbacatePay, e não existe rota na
// API para perguntar o que está liberado: a única forma de descobrir é o checkout falhar
// com "<METHOD> is not available for this store". Por isso o método é variável de
// ambiente — trocar não pode exigir deploy enquanto a liberação não sai.
const VALID_METHODS = new Set(["CARD", "PIX"]);

// Provisório. O padrão era CARD, mas a loja ainda não tem cartão ativado em produção e o
// checkout morria em 400 "CARD is not available for this store". Volte para CARD assim que
// o cartão for liberado no painel (Financeiro → Cartão) — é a única forma que o AbacatePay
// aceita parcelamento, Apple Pay e Google Pay.
const DEFAULT_METHODS = ["PIX"];

export function paymentMethods(raw = process.env.ABACATEPAY_METHODS): string[] {
  const parsed = raw
    ?.split(",")
    .map((method) => method.trim().toUpperCase())
    .filter(Boolean);

  if (!parsed?.length) return DEFAULT_METHODS;

  const invalid = parsed.filter((method) => !VALID_METHODS.has(method));
  if (invalid.length) {
    // Um valor inventado derrubaria todo checkout com 422. Melhor ignorar e seguir no
    // padrão: o log diz o que foi recusado.
    console.error("ABACATEPAY_METHODS tem valor inválido, usando o padrão:", invalid.join(", "));
    return DEFAULT_METHODS;
  }

  // Sem duplicatas e em ordem estável, para a requisição não variar à toa.
  return [...new Set(parsed)];
}

export function createSubscriptionCheckout(input: {
  externalId: string;
  userId: string;
  completionUrl: string;
  returnUrl: string;
}) {
  return post<{ id: string; url: string }>("/subscriptions/create", {
    items: [{ id: process.env.ABACATEPAY_PRO_PRODUCT_ID, quantity: 1 }],
    externalId: input.externalId,
    completionUrl: input.completionUrl,
    returnUrl: input.returnUrl,
    methods: paymentMethods(),
    metadata: { userId: input.userId },
  });
}

/**
 * Cobrança avulsa: uma vez, sem recorrência. É o que a loja consegue emitir hoje, já que
 * nem cartão nem Pix Automático estão liberados — ambos são exigidos por
 * `/subscriptions/create`.
 *
 * Diferenças que importam em relação à assinatura:
 * - rota e permissão de chave diferentes (`CHECKOUT:CREATE`, não `SUBSCRIPTION:CREATE`);
 * - o produto precisa ser avulso, sem ciclo de cobrança;
 * - não existe cancelamento: o acesso vence sozinho, por isso `profiles.pro_until`.
 *
 * `externalId` é reaproveitado pela API: se a loja já tem um checkout com o mesmo valor,
 * ela devolve aquele e ignora os dados novos. Aqui ele é o id da linha de `subscriptions`,
 * que nasce novo a cada tentativa, então isso não nos atinge.
 */
export function createOneOffCheckout(input: {
  externalId: string;
  userId: string;
  completionUrl: string;
  returnUrl: string;
}) {
  return post<{ id: string; url: string }>("/checkouts/create", {
    items: [{ id: process.env.ABACATEPAY_PRO_PRODUCT_ID, quantity: 1 }],
    externalId: input.externalId,
    completionUrl: input.completionUrl,
    returnUrl: input.returnUrl,
    methods: paymentMethods(),
    metadata: { userId: input.userId },
  });
}

// Efeito imediato e irreversível: o AbacatePay não dá carência até o fim do ciclo.
export function cancelSubscription(subscriptionId: string) {
  return post<{ id: string; status: string }>("/subscriptions/cancel", { id: subscriptionId });
}

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

export function verifyWebhookSecret(received: string | null) {
  const expected = process.env.ABACATEPAY_WEBHOOK_SECRET;
  return Boolean(expected && received && safeEqual(received, expected));
}

export function verifyWebhookSignature(rawBody: string, signature: string | null) {
  if (!signature) return false;
  const expected = crypto
    .createHmac("sha256", ABACATEPAY_PUBLIC_KEY)
    .update(Buffer.from(rawBody, "utf8"))
    .digest("base64");
  return safeEqual(expected, signature);
}
