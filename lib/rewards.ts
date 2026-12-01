import "server-only";
import { normalizePhone, whatsappUrl } from "@/lib/phone";
import type { SpinPrize } from "@/lib/types";

/**
 * Onde cada prêmio da roleta é entregue.
 *
 * O e-book tem 5 edições, sorteadas no banco a cada vitória (`public.spin_wheel`). Aqui
 * ficam só os links, na ordem: `edition` é o índice a partir de 1, e o banco guarda esse
 * número. Trocar um PDF é trocar uma linha desta lista, sem mexer no histórico de quem já
 * ganhou — por isso a lista é fixa e ordenada, e nunca deve ser reordenada.
 *
 * A mentoria vem do ambiente porque é um número de telefone, que muda sem aviso e não cabe
 * num commit.
 *
 * Os links só saem do servidor junto com o prêmio ganho. Publicá-los na página de todo
 * mundo seria o mesmo que entregar o material a quem nunca girou.
 */
const EBOOK_EDITIONS = [
  "https://drive.google.com/file/d/1VNP4RIJmX8kDUZPI6zKWCljXSMZHShiO/view?usp=sharing",
  "https://drive.google.com/file/d/1AuWR0RxPEygOfU8hJyXY8yyqQnOdiM6a/view?usp=sharing",
  "https://drive.google.com/file/d/1-e6VgBkTKUOiSXlp6W2V5TpMe9qBm2Lm/view?usp=sharing",
  "https://drive.google.com/file/d/1uWvzmVAXd_GwKqT4Uaj7JHhM39h3goLh/view?usp=sharing",
  "https://drive.google.com/file/d/1Tq3dHZLEOqbsB-8ZtDGPdnl4lYzQfy1a/view?usp=sharing",
];

export const EBOOK_COUNT = EBOOK_EDITIONS.length;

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
 *
 * `edition` vem do banco. Um giro antigo, de antes das 5 edições, chega sem ela: nesse caso
 * cai na primeira, para o histórico não ficar com um prêmio sem link.
 */
export function rewardLink(prize: SpinPrize, edition?: number | null): string | undefined {
  if (prize === "ebook") return EBOOK_EDITIONS[(edition ?? 1) - 1] ?? EBOOK_EDITIONS[0];
  // Leitura literal de process.env, como no resto do projeto: o bundler só substitui essa
  // forma, e a dinâmica viraria undefined em runtime de edge.
  if (prize === "mentoria") return parseMentoriaUrl(process.env.MENTORIA_WHATSAPP);
  return undefined;
}
