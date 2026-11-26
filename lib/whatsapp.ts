// Só os hosts do WhatsApp. Um erro de digitação no .env não pode virar um redirecionamento
// para fora: quem acabou de entregar nome, e-mail e telefone confia no destino.
const WHATSAPP_HOSTS = new Set(["chat.whatsapp.com", "wa.me", "api.whatsapp.com"]);

/**
 * Valida o link do grupo vindo do ambiente. Devolve `undefined` quando a variável está
 * vazia, malformada ou aponta para outro lugar — e aí a landing só mostra a confirmação,
 * sem levar ninguém a lugar nenhum.
 *
 * Separado da action por ser a regra que decide para onde a pessoa vai: é a parte que
 * precisa de teste, e a action não dá para testar sem banco.
 */
export function parseWhatsappGroupUrl(raw: string | undefined): string | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    console.error("WHATSAPP_GROUP_URL não é uma URL válida.");
    return undefined;
  }

  // Sem http puro: o convite viajaria em claro e qualquer rede no caminho o leria.
  if (url.protocol !== "https:") {
    console.error("WHATSAPP_GROUP_URL precisa ser https.");
    return undefined;
  }

  // Comparação de host exata. `endsWith(".whatsapp.com")` deixaria passar um domínio
  // como `whatsapp.com.exemplo.net`, que não é do WhatsApp.
  if (!WHATSAPP_HOSTS.has(url.hostname)) {
    console.error("WHATSAPP_GROUP_URL não aponta para o WhatsApp:", url.hostname);
    return undefined;
  }

  return url.toString();
}
