"use server";

import { z } from "zod";
import { issueInvite, sendAlreadyRegisteredEmail } from "@/lib/invite";
import { normalizePhone } from "@/lib/phone";
import { siteOrigin } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type { FormState } from "@/lib/types";
import { parseWhatsappGroupUrl } from "@/lib/whatsapp";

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

function readAttribution(formData: FormData) {
  const raw = formData.get(ATTRIBUTION_FIELD);
  if (typeof raw !== "string" || !raw) return {};
  try {
    return attributionSchema.parse(JSON.parse(raw));
  } catch {
    return {};
  }
}

// Não fala mais em espera nem em aprovação: o convite já saiu. O que a pessoa precisa
// fazer agora é abrir o e-mail, e é isso que a mensagem tem que dizer.
const SUCCESS_MESSAGE =
  "Enviamos um link para o seu e-mail. Abra para criar a sua senha e montar o seu perfil.";

// Sem o link: é a resposta do honeypot. O convite do grupo não é prêmio de robô.
const SUCCESS: FormState = { status: "ok", message: SUCCESS_MESSAGE };

// O grupo é lido no servidor e devolvido só no sucesso, de propósito. Em `NEXT_PUBLIC_` o
// convite iria no bundle, e link de grupo do WhatsApp é um segredo fraco: quem tem o link
// entra. Assim ele só sai depois do cadastro passar pela validação e pelo honeypot.
//
// Sem a variável configurada, `redirectTo` vem vazio e a pessoa só vê a confirmação: a
// landing continua funcionando igual, sem o grupo.
function successWithGroup(): FormState {
  return {
    status: "ok",
    message: SUCCESS_MESSAGE,
    redirectTo: parseWhatsappGroupUrl(process.env.WHATSAPP_GROUP_URL),
  };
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

  const { data: inserted, error } = await admin
    .from("waitlist")
    .insert({
      name: parsed.data.name,
      email: parsed.data.email,
      phone,
      attribution: readAttribution(formData),
      landing_referrer: typeof referrer === "string" ? referrer.slice(0, 200) : null,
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

  // Sem a linha não há para quem emitir convite, mas o cadastro em si não falhou: responde
  // como sucesso para não revelar nada e deixa o rastro no log.
  if (!entry) {
    console.error("joinWaitlist: linha não encontrada para", parsed.data.email);
    return successWithGroup();
  }

  // Aqui mora a mudança: o convite sai na hora, sem passar por aprovação humana.
  // Quem já é `activated` não recebe convite novo — teria um caminho para criar uma
  // segunda conta com o mesmo e-mail. Recebe um e-mail dizendo para entrar.
  if (entry.status === "activated") {
    sendAlreadyRegisteredEmail(parsed.data.email, await siteOrigin());
  } else {
    await issueInvite(entry.id);
  }

  // A resposta na tela é a mesma nos três casos — cadastro novo, repetido e já ativado.
  // O formulário não pode virar uma forma de descobrir quais e-mails existem.
  return successWithGroup();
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
