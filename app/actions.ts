"use server";

import { cookies, headers } from "next/headers";
import { after } from "next/server";
import { z } from "zod";
import { issueInvite, sendAlreadyRegisteredEmail } from "@/lib/invite";
import { isLeadId } from "@/lib/lead";
import {
  fbcFromClickId,
  isMetaCapiConfigured,
  sendLeadEvent,
} from "@/lib/meta-capi";
import { normalizePhone } from "@/lib/phone";
import { siteOrigin } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type { FormState } from "@/lib/types";

const schema = z.object({
  name: z.string().trim().min(2, "Conte pra gente o seu nome.").max(80, "Nome muito longo."),
  email: z.string().trim().toLowerCase().pipe(z.email("Esse e-mail não parece válido.")),
  phone: z.string(),
  consent: z.literal("on", { error: "Confirme que tem 18 anos ou mais para continuar." }),
});

// A origem vem de campos escondidos, preenchidos pelo navegador a partir da URL do anúncio.
// Qualquer um pode mandar o que quiser aí: nada disso entra em regra de negócio, só em
// relatório. Por isso é validado à parte — origem estranha não pode derrubar um cadastro.
const attributionSchema = z
  .record(z.string(), z.string().trim().min(1).max(200))
  .catch({});

const ATTRIBUTION_FIELD = "attribution";
const REFERRER_FIELD = "referrer";
const LEAD_FIELD = "leadId";

/**
 * O lead da /lp que o navegador guardou, se é que guardou.
 *
 * Validado pelo formato antes de entrar: o valor vem do `localStorage`, que qualquer um
 * edita. Um id inventado aqui não quebra nada — a coluna não tem chave estrangeira —, mas
 * sujaria o relatório com linhas que não cruzam com lead nenhum.
 */
function readLeadId(formData: FormData) {
  const raw = formData.get(LEAD_FIELD);
  return isLeadId(raw) ? raw : null;
}

function readAttribution(formData: FormData) {
  const raw = formData.get(ATTRIBUTION_FIELD);
  if (typeof raw !== "string" || !raw) return {};
  try {
    return attributionSchema.parse(JSON.parse(raw));
  } catch {
    return {};
  }
}

// O cadastro não passa mais pelo e-mail: a senha é criada na tela seguinte, na hora. O
// que a mensagem precisa dizer é só o que vem agora.
const SUCCESS_MESSAGE = "Falta só criar a sua senha.";

// Sem o link da senha: é a resposta do honeypot. O caminho para dentro do app não é
// prêmio de robô.
const SUCCESS: FormState = { status: "ok", message: SUCCESS_MESSAGE };

/**
 * Cadastro feito: manda a pessoa criar a senha.
 *
 * `redirectTo` é uma página nossa (`/convite/<token>`), e o token continua saindo também
 * por e-mail — não como verificação, que deixou de existir, mas como segunda chance para
 * quem fechar a aba no meio. O que acabou é a obrigação de abrir a caixa de entrada para
 * conseguir entrar: era aí que a maior parte das pessoas se perdia, e e-mail digitado
 * errado virava cadastro morto.
 *
 * O link do grupo do WhatsApp saiu daqui e foi para a tela da senha: o primeiro passo
 * agora é terminar a conta, e o grupo fica logo abaixo, para quem veio pela /lp.
 */
function successWithPassword(url: string): FormState {
  return { status: "ok", message: SUCCESS_MESSAGE, redirectTo: url };
}

export async function joinWaitlist(_: FormState, formData: FormData): Promise<FormState> {
  // Campo invisível: quem preenche é robô. Responde como sucesso para não dar pista.
  if (formData.get("website")) return SUCCESS;

  const parsed = schema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    phone: formData.get("phone"),
    consent: formData.get("consent"),
  });
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message };
  }

  const phone = normalizePhone(parsed.data.phone);
  if (!phone) return { status: "error", message: "Informe o telefone com DDD." };

  if (!isSupabaseConfigured()) {
    return { status: "error", message: "O cadastro ainda não está disponível. Tente mais tarde." };
  }

  const referrer = formData.get(REFERRER_FIELD);
  const admin = createAdminClient();
  const leadId = readLeadId(formData);

  const { data: inserted, error } = await admin
    .from("waitlist")
    .insert({
      name: parsed.data.name,
      email: parsed.data.email,
      phone,
      attribution: readAttribution(formData),
      landing_referrer: typeof referrer === "string" ? referrer.slice(0, 200) : null,
      lead_id: leadId,
    })
    // `status` junto para o insert e a busca devolverem a mesma forma.
    .select("id, status")
    .maybeSingle();

  // 23505 é e-mail repetido, tratado logo abaixo. Qualquer outro erro é falha de verdade.
  if (error && error.code !== "23505") {
    console.error("waitlist insert", error);
    return { status: "error", message: "Não deu para salvar agora. Tente de novo em instantes." };
  }

  const entry = inserted ?? (await findExisting(admin, parsed.data.email));

  // Conversions API: o mesmo lead que o pixel do navegador manda, saindo daqui também.
  // Fora do caminho da resposta — a Meta fora do ar não pode segurar um cadastro.
  after(() => reportLead(formData, parsed.data, phone));

  // Sem a linha não há para quem emitir convite, mas o cadastro em si não falhou: responde
  // como sucesso e deixa o rastro no log.
  if (!entry) {
    console.error("joinWaitlist: linha não encontrada para", parsed.data.email);
    return SUCCESS;
  }

  // Quem já tem conta não ganha um caminho para criar uma segunda com o mesmo e-mail: vai
  // para o login, com o aviso de que o cadastro já existe.
  //
  // Antes isto era só um e-mail, e a tela respondia igual nos dois casos para não contar
  // quais endereços têm conta. Com a senha criada na hora essa igualdade acabou: o caminho
  // de quem é novo é abrir a tela de senha, e não há como fazer isso e, ao mesmo tempo,
  // não deixar ver a diferença. Então diz na cara — mandar quem já tem conta para uma tela
  // de convite vencido seria o tipo de silêncio que faz a pessoa achar que perdeu o acesso.
  if (entry.status === "activated") {
    sendAlreadyRegisteredEmail(parsed.data.email, await siteOrigin());
    return {
      status: "ok",
      message: "Esse e-mail já tem conta.",
      redirectTo: "/entrar?erro=ja-tem-conta",
    };
  }

  // Cadastro recusado pela equipe não volta a valer por causa de um formulário novo: sem
  // convite e sem e-mail, com a mesma resposta de sempre na tela.
  if (entry.status === "rejected") return SUCCESS;

  const invite = await issueInvite(entry.id);

  // Sem token não há tela de senha para abrir, e o e-mail do convite também não saiu: o
  // jeito é a pessoa mandar de novo, e o log diz por quê.
  if (!invite) {
    console.error("joinWaitlist: convite não emitido para", entry.id);
    return {
      status: "error",
      message: "Não deu para abrir o seu cadastro agora. Tente de novo em instantes.",
    };
  }

  return successWithPassword(invite.url);
}

/**
 * Manda o lead para a Meta pelo servidor.
 *
 * O `eventId` vem do navegador de propósito: é o mesmo que o pixel usou, e é só por ele
 * que a Meta sabe que os dois envios são o mesmo lead. Sem id, não manda nada — dois
 * leads contados por cadastro é pior do que um lead perdido, porque a campanha passa a
 * otimizar em cima de número inflado.
 */
async function reportLead(
  formData: FormData,
  data: { name: string; email: string },
  phone: string,
) {
  if (!isMetaCapiConfigured()) return;

  const eventId = formData.get("eventId");
  if (typeof eventId !== "string" || !eventId) return;

  const [requestHeaders, cookieStore] = await Promise.all([headers(), cookies()]);

  // O primeiro endereço da cadeia é o da pessoa; os outros são proxies.
  const forwarded = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim();

  // `_fbc` é posto pelo pixel quando a pessoa chega pelo anúncio. Quando o pixel não
  // rodou — que é justamente o caso que a CAPI existe para cobrir — dá para montar o
  // valor a partir do fbclid que guardamos da URL.
  const attribution = readAttribution(formData) as Record<string, string>;
  const fbc = cookieStore.get("_fbc")?.value ?? fbcFromClickId(attribution.fbclid);

  await sendLeadEvent({
    eventId,
    // O mesmo id que foi para a Meta quando a pessoa entrou no grupo pela /lp. É o que
    // faz lá do outro lado o cadastro de hoje encostar no lead de semanas atrás.
    externalId: readLeadId(formData) ?? undefined,
    email: data.email,
    phone,
    name: data.name,
    sourceUrl: `${await siteOrigin()}/`,
    clientIp: forwarded,
    userAgent: requestHeaders.get("user-agent") ?? undefined,
    fbp: cookieStore.get("_fbp")?.value,
    fbc,
  });
}

async function findExisting(admin: ReturnType<typeof createAdminClient>, email: string) {
  const { data, error } = await admin
    .from("waitlist")
    .select("id, status")
    .eq("email", email)
    .maybeSingle();

  if (error) {
    console.error("joinWaitlist findExisting", error);
    return null;
  }
  return data;
}
