import "server-only";
import { normalizePhone, whatsappUrl } from "@/lib/phone";
import type { SpinPrize } from "@/lib/types";

/**
 * Onde cada prêmio da roleta é entregue.
 *
 * Os dois destinos vêm do ambiente, não do banco: trocar o PDF do e-book ou o número da
 * mentoria é operação de quem cuida do app, e não deveria exigir migration.
 *
 * Fica no servidor e o link só sai junto com o prêmio ganho. Entregar a URL do e-book na
 * página para todo mundo seria o mesmo que publicá-la: quem abrisse o HTML baixaria sem
 * nunca ter girado.
 */

// Sem http puro e sem outro protocolo: o link vai direto para o navegador de quem ganhou.
function parseEbookUrl(raw: string | undefined): string | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    console.error("EBOOK_URL não é uma URL válida.");
    return undefined;
  }

  if (url.protocol !== "https:") {
    console.error("EBOOK_URL precisa ser https.");
    return undefined;
  }

  return url.toString();
}

function parseMentoriaUrl(raw: string | undefined): string | undefined {
  const phone = normalizePhone(raw?.trim() ?? "");
  if (!phone) {
    if (raw?.trim()) console.error("MENTORIA_WHATSAPP não é um telefone válido.");
    return undefined;
  }

  return whatsappUrl(
    phone,
    "Oi! Ganhei uma mentoria de relacionamento na roleta do Ágape e queria agendar.",
  );
}

/**
 * O link do prêmio, ou `undefined` quando o prêmio não tem link (super like) ou a variável
 * não está configurada. Sem link, a tela ainda mostra o prêmio e avisa que a equipe entra
 * em contato — nunca um botão quebrado.
 */
export function rewardLink(prize: SpinPrize): string | undefined {
  // Leitura literal de process.env, como no resto do projeto: o bundler só substitui essa
  // forma, e a dinâmica viraria undefined em runtime de edge.
  if (prize === "ebook") return parseEbookUrl(process.env.EBOOK_URL);
  if (prize === "mentoria") return parseMentoriaUrl(process.env.MENTORIA_WHATSAPP);
  return undefined;
}
