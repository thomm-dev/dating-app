"use server";

import { cookies, headers } from "next/headers";
import { after } from "next/server";
import { z } from "zod";
import { MAX_AGE, MIN_AGE, newLeadId } from "@/lib/lead";
import { fbcFromClickId, isMetaCapiConfigured, sendLeadEvent } from "@/lib/meta-capi";
import { siteOrigin } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type { LeadFormState } from "@/lib/types";
import { groupUrlForAge } from "@/lib/whatsapp";

const schema = z.object({
  name: z.string().trim().min(2, "Conte pra gente o seu nome.").max(80, "Nome muito longo."),
  age: z.coerce
    .number()
    .int()
    .min(MIN_AGE, "Selecione a sua idade.")
    .max(MAX_AGE, "Selecione a sua idade."),
});

// Origem vem de campo escondido preenchido pelo navegador: qualquer um manda o que quiser.
// Nada daqui entra em regra, só em relatório — por isso erro aqui não derruba o lead.
const attributionSchema = z.record(z.string(), z.string().trim().min(1).max(200)).catch({});

function readAttribution(formData: FormData): Record<string, string> {
  const raw = formData.get("attribution");
  if (typeof raw !== "string" || !raw) return {};
  try {
    return attributionSchema.parse(JSON.parse(raw));
  } catch {
    return {};
  }
}

/**
 * Passo que faltava entre o anúncio e o grupo: nome e idade.
 *
 * A idade decide o destino: são dois grupos, um por faixa, e é por isso que o campo está
 * aqui e não só no relatório. Em caso de falha no banco a pessoa vai para o grupo mesmo
 * assim — ela cumpriu a parte dela, e a campanha já pagou pelo clique. O que se perde
 * nesse caso é só o nosso registro.
 */
export async function registerLpLead(
  _: LeadFormState,
  formData: FormData,
): Promise<LeadFormState> {
  const parsed = schema.safeParse({
    name: formData.get("name"),
    age: formData.get("age"),
  });
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message };
  }

  // O link sai do servidor, e não do componente: assim ele só é entregue depois de o
  // formulário ser aceito. Não é segredo forte — quem tem o link entra —, mas também não
  // precisa estar no HTML de quem só passou os olhos na página.
  const group = groupUrlForAge(parsed.data.age);
  const leadId = newLeadId();

  if (!isSupabaseConfigured()) {
    console.error("registerLpLead: Supabase não configurado, lead não foi salvo");
    return { status: "ok", redirectTo: group };
  }

  const referrer = formData.get("referrer");
  const { error } = await createAdminClient().from("lp_leads").insert({
    lead_id: leadId,
    name: parsed.data.name,
    age: parsed.data.age,
    attribution: readAttribution(formData),
    landing_referrer: typeof referrer === "string" ? referrer.slice(0, 200) : null,
  });

  if (error) {
    // Sem `leadId` na resposta: o navegador não pode guardar um id que não existe no banco,
    // ou o cadastro de depois apontaria para lead nenhum.
    console.error("lp_leads insert", error);
    return { status: "ok", redirectTo: group };
  }

  // Fora do caminho da resposta: a Meta fora do ar não pode segurar a ida para o grupo.
  after(() => reportLead(formData, parsed.data.name, leadId));

  return { status: "ok", leadId, redirectTo: group };
}

/**
 * O mesmo lead que o pixel do navegador manda, saindo também do servidor.
 *
 * Aqui não há e-mail nem telefone — o formulário da ponte não pede. O que identifica a
 * pessoa é o `external_id`, que é o próprio `lead_id`: é ele que, quando ela voltar para
 * criar a conta, vai no evento de cadastro e liga os dois lados na Meta.
 */
async function reportLead(formData: FormData, name: string, leadId: string) {
  if (!isMetaCapiConfigured()) return;

  // Sem o id do navegador não dá para deduplicar, e dois leads por pessoa estragam a
  // otimização da campanha mais do que um lead perdido.
  const eventId = formData.get("eventId");
  if (typeof eventId !== "string" || !eventId) return;

  const [requestHeaders, cookieStore] = await Promise.all([headers(), cookies()]);
  const forwarded = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim();
  const fbc = cookieStore.get("_fbc")?.value ?? fbcFromClickId(readAttribution(formData).fbclid);

  await sendLeadEvent({
    eventId,
    externalId: leadId,
    name,
    sourceUrl: `${await siteOrigin()}/lp`,
    clientIp: forwarded,
    userAgent: requestHeaders.get("user-agent") ?? undefined,
    fbp: cookieStore.get("_fbp")?.value,
    fbc,
  });
}
