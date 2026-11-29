// Eventos de conversão da landing. Um só lugar para disparar, porque Meta e GA4 têm
// nomes diferentes para a mesma coisa e esquecer um deles só aparece semanas depois,
// quando a campanha já otimizou para o alvo errado.

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
    gtag?: (...args: unknown[]) => void;
  }
}

/**
 * A pessoa entrou na lista de espera. É o evento que a campanha otimiza.
 *
 * `eventId` é o mesmo que o servidor manda pela Conversions API. Os dois chegam na Meta,
 * e é por esse id que ela entende que são o mesmo lead. Sem ele, cada cadastro contaria
 * duas vezes e a campanha otimizaria em cima de um número inflado.
 */
export function trackLead(eventId?: string) {
  if (typeof window === "undefined") return;
  // Pixel e GA4 podem não ter carregado: bloqueador de anúncio, rede ruim, env vazia.
  // Nenhum deles pode derrubar a confirmação de cadastro que a pessoa está vendo.
  try {
    window.fbq?.("track", "Lead", {}, eventId ? { eventID: eventId } : undefined);
  } catch {}
  try {
    window.gtag?.("event", "generate_lead");
  } catch {}
}

/** A pessoa abriu o formulário. Mede a distância entre interesse e cadastro. */
export function trackFormOpen() {
  if (typeof window === "undefined") return;
  try {
    window.fbq?.("track", "InitiateCheckout");
  } catch {}
  try {
    window.gtag?.("event", "begin_checkout");
  } catch {}
}
