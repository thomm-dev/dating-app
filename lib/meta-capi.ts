import "server-only";

import { createHash } from "node:crypto";

// Conversions API da Meta: o mesmo evento que o pixel do navegador manda, só que saindo
// do servidor. Existe porque o pixel perde evento — bloqueador de anúncio, ITP do Safari,
// aba fechada antes do script carregar. Em tráfego para WhatsApp isso é pior, porque a
// pessoa sai da página em segundos.
//
// O token NÃO tem `NEXT_PUBLIC_`: com ele dá para inventar conversão na conta de anúncio.
const ACCESS_TOKEN = process.env.META_CAPI_ACCESS_TOKEN;
const PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID;

const API_VERSION = "v21.0";

// A Meta devolve 200 mesmo rejeitando evento, então o tempo é a única proteção contra
// deixar um cadastro esperando. O evento vale menos que a resposta da pessoa.
const TIMEOUT_MS = 3000;

export type LeadEvent = {
  /** O MESMO id que o pixel do navegador manda. É o que faz a Meta contar um lead, não dois. */
  eventId: string;
  /**
   * Nosso identificador da pessoa — hoje o `lead_id` da /lp. Opcional porque o cadastro da
   * lista de espera só tem um quando a pessoa passou antes pela página-ponte.
   *
   * É o que costura os dois eventos na Meta: o lead da landing e o cadastro de dias depois
   * chegam com o mesmo `external_id`, então ela sabe que é a mesma pessoa mesmo sem
   * cookie, sem e-mail em comum e em outro aparelho.
   */
  externalId?: string;
  /** O formulário da /lp não pede e-mail: lá o lead vai só com nome e `external_id`. */
  email?: string;
  /** Só dígitos, com DDI — o formato que `normalizePhone` devolve. */
  phone?: string;
  name: string;
  sourceUrl: string;
  clientIp?: string;
  userAgent?: string;
  /** Cookie `_fbp`, posto pelo pixel do navegador. */
  fbp?: string;
  /** Cookie `_fbc`, ou derivado do fbclid do anúncio. */
  fbc?: string;
};

export function isMetaCapiConfigured() {
  return Boolean(ACCESS_TOKEN && PIXEL_ID);
}

/**
 * Normaliza e aplica hash como a Meta exige: minúsculas, sem espaço em volta, SHA-256 em
 * hexadecimal. Sem a normalização o hash não casa com o do lado deles e o evento chega
 * sem conseguir identificar ninguém — vira um lead anônimo, que não serve para otimizar.
 */
function hash(value: string) {
  return createHash("sha256").update(value.trim().toLowerCase()).digest("hex");
}

/** Monta o corpo do evento. Separado do envio para dar para testar sem rede. */
export function buildLeadPayload(event: LeadEvent) {
  // A Meta quer o primeiro nome sozinho, não o nome completo.
  const firstName = event.name.trim().split(/\s+/)[0] ?? "";

  const userData: Record<string, unknown> = {};
  if (event.email) userData.em = [hash(event.email)];
  if (event.phone) userData.ph = [hash(event.phone.replace(/\D/g, ""))];
  if (firstName) userData.fn = [hash(firstName)];
  // Com hash como o resto: a Meta não precisa do valor em claro para comparar dois
  // eventos entre si, e um id nosso em claro no corpo dela é dado a mais entregue à toa.
  if (event.externalId) userData.external_id = [hash(event.externalId)];

  // Estes três não levam hash: são identificadores do navegador, não dados pessoais
  // declarados. São o que mais aumenta a taxa de correspondência.
  if (event.clientIp) userData.client_ip_address = event.clientIp;
  if (event.userAgent) userData.client_user_agent = event.userAgent;
  if (event.fbp) userData.fbp = event.fbp;
  if (event.fbc) userData.fbc = event.fbc;

  return {
    data: [
      {
        event_name: "Lead",
        event_time: Math.floor(Date.now() / 1000),
        event_id: event.eventId,
        action_source: "website",
        event_source_url: event.sourceUrl,
        user_data: userData,
      },
    ],
  };
}

/**
 * Converte o `fbclid` da URL do anúncio no formato `fbc` que a Meta espera.
 * O `1` do meio é a versão do formato, fixa; o número é quando o clique foi visto.
 */
export function fbcFromClickId(fbclid: string | undefined, now = Date.now()) {
  if (!fbclid) return undefined;
  return `fb.1.${now}.${fbclid}`;
}

/**
 * Manda o evento. Nunca lança: a conversão é importante, mas não mais que o cadastro que
 * a pessoa está esperando. Qualquer falha vira log.
 */
export async function sendLeadEvent(event: LeadEvent): Promise<void> {
  if (!isMetaCapiConfigured()) return;

  try {
    const response = await fetch(
      `https://graph.facebook.com/${API_VERSION}/${PIXEL_ID}/events`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // O token vai no corpo, e não na query: query string acaba em log de proxy.
        body: JSON.stringify({ ...buildLeadPayload(event), access_token: ACCESS_TOKEN }),
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      console.error("Meta CAPI", response.status, body.slice(0, 300));
    }
  } catch (error) {
    console.error("Meta CAPI", error);
  }
}
