// De onde veio o lead. Lido no cliente porque a landing é estática: o HTML sai do cache
// sem query string, então o servidor nunca vê o ?utm_source da pessoa.

// `fbclid` e companhia não são UTM, mas chegam na mesma URL e respondem a mesma pergunta.
const PARAMS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "fbclid",
  "gclid",
  "ttclid",
] as const;

// O anúncio escreve o que quiser nesses campos: cortamos antes de guardar.
const MAX_VALUE = 200;

const STORAGE_KEY = "agape:attribution";

export type Attribution = Partial<Record<(typeof PARAMS)[number], string>>;

/**
 * Lê a origem da URL e guarda na sessão. Quem chega pelo anúncio, lê a página, abre o
 * formulário e só então envia pode ter trocado de URL no caminho: sem o storage, o lead
 * chegaria sem origem nenhuma. A primeira visita da sessão é a que vale — quem já tinha
 * origem não a perde se recarregar a página sem a query string.
 */
export function readAttribution(): Attribution {
  if (typeof window === "undefined") return {};

  const stored = loadStored();
  const params = new URLSearchParams(window.location.search);
  const fresh: Attribution = {};

  for (const key of PARAMS) {
    const value = params.get(key)?.trim();
    if (value) fresh[key] = value.slice(0, MAX_VALUE);
  }

  // Sem nada na URL, o que já estava guardado continua valendo.
  if (Object.keys(fresh).length === 0) return stored;

  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
  } catch {
    // Modo privado do Safari recusa o storage. A origem desta carga ainda serve.
  }
  return fresh;
}

/** De onde a pessoa clicou. Vazio quando veio direto ou do nosso próprio domínio. */
export function readReferrer(): string {
  if (typeof document === "undefined") return "";
  const { referrer } = document;
  if (!referrer) return "";
  try {
    if (new URL(referrer).host === window.location.host) return "";
  } catch {
    return "";
  }
  return referrer.slice(0, MAX_VALUE);
}

function loadStored(): Attribution {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const result: Attribution = {};
    for (const key of PARAMS) {
      const value = (parsed as Record<string, unknown>)[key];
      if (typeof value === "string" && value) result[key] = value.slice(0, MAX_VALUE);
    }
    return result;
  } catch {
    return {};
  }
}

export const ATTRIBUTION_PARAMS = PARAMS;
