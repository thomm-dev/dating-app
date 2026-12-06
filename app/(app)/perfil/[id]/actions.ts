"use server";

import { z } from "zod";
import { MAX_REPORT_DETAILS, REPORT_REASONS } from "@/lib/config";
import { requireMember } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/lib/types";

const REASON_VALUES = REPORT_REASONS.map(({ value }) => value) as [string, ...string[]];

const schema = z.object({
  targetId: z.uuid(),
  reason: z.enum(REASON_VALUES, { error: "Escolha o motivo da denúncia." }),
  details: z
    .string()
    .trim()
    .max(MAX_REPORT_DETAILS, "Conte em menos palavras, por favor.")
    .transform((value) => value || null),
});

const DONE: FormState = {
  status: "ok",
  message: "Denúncia enviada. Nossa equipe vai olhar, e esse perfil não aparece mais para você.",
};

/**
 * Denuncia um perfil.
 *
 * Grava pelo cliente da pessoa, de propósito: quem autoriza é a política de RLS, que
 * confere que o denunciante é quem diz ser, que não está denunciando a si mesmo e que o
 * alvo existe. Com a service role, essas três conferências virariam `if` no app — e o app
 * não é o único caminho até a tabela.
 */
export async function reportProfile(_: FormState, formData: FormData): Promise<FormState> {
  const { user } = await requireMember();

  const parsed = schema.safeParse({
    targetId: formData.get("target_id"),
    reason: formData.get("reason"),
    details: formData.get("details") ?? "",
  });
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message };
  }

  const { targetId, reason, details } = parsed.data;
  if (targetId === user.id) {
    return { status: "error", message: "Não dá para denunciar o seu próprio perfil." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("profile_reports")
    .insert({ reporter_id: user.id, target_id: targetId, reason, details });

  // 23505 é a denúncia repetida do mesmo par. Para quem denunciou, o efeito é o mesmo que
  // o da primeira: dizer "você já denunciou" não muda nada e soa como recusa.
  if (error && error.code !== "23505") {
    console.error("reportProfile", error);
    return { status: "error", message: "Não deu para enviar agora. Tente de novo em instantes." };
  }

  return DONE;
}
