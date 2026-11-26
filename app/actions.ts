"use server";

import { z } from "zod";
import { normalizePhone } from "@/lib/phone";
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

const SUCCESS_MESSAGE = "Você está na lista. Quando for aprovado, enviamos o seu convite.";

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

  const { error } = await createAdminClient().from("waitlist").insert({
    name: parsed.data.name,
    email: parsed.data.email,
    phone,
    attribution: readAttribution(formData),
    landing_referrer: typeof referrer === "string" ? referrer.slice(0, 200) : null,
  });

  // E-mail repetido recebe a mesma resposta: o formulário não revela quem já se cadastrou.
  if (error && error.code !== "23505") {
    console.error("waitlist insert", error);
    return { status: "error", message: "Não deu para salvar agora. Tente de novo em instantes." };
  }

  // Quem já estava na lista (23505) também vai para o grupo: é gente de verdade tentando
  // de novo, não dá para deixar na mão só porque já tinha se cadastrado.
  return successWithGroup();
}
