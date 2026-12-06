"use server";

import { z } from "zod";
import { MAX_BUG_MESSAGE } from "@/lib/config";
import { requireUser } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/lib/types";

// `path` e `user_agent` vêm do navegador e não entram em regra de negócio nenhuma: são só
// o que o relato precisa para ser reproduzível. Por isso o corte por tamanho em vez de
// validação de formato — o que chega aqui é o que a pessoa tiver no aparelho dela.
const schema = z.object({
  message: z
    .string()
    .trim()
    .min(5, "Conte um pouco mais do que aconteceu.")
    .max(MAX_BUG_MESSAGE, "Conte em menos palavras, por favor."),
  path: z.string().trim().max(200).nullable().catch(null),
  userAgent: z.string().trim().max(400).nullable().catch(null),
});

/**
 * Liga e desliga a mensagem do dia.
 *
 * Passa pelo cliente da pessoa, não pelo admin: a RLS do perfil já diz que cada um só
 * altera a própria linha, e o grant de coluna (0024) garante que daqui não sai update em
 * mais nada.
 */
export async function setDailyMessage(enabled: boolean) {
  const { user } = await requireUser();

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ daily_message: enabled })
    .eq("id", user.id);

  if (error) {
    console.error("setDailyMessage", error);
    return { ok: false };
  }

  return { ok: true };
}

export async function reportBug(_: FormState, formData: FormData): Promise<FormState> {
  // requireUser, e não requireMember: quem está travado no meio do onboarding é
  // justamente quem mais precisa conseguir avisar que algo quebrou.
  const { user } = await requireUser();

  const parsed = schema.safeParse({
    message: formData.get("message"),
    path: formData.get("path"),
    userAgent: formData.get("user_agent"),
  });
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("bug_reports").insert({
    user_id: user.id,
    message: parsed.data.message,
    path: parsed.data.path,
    user_agent: parsed.data.userAgent,
  });

  if (error) {
    console.error("reportBug", error);
    return { status: "error", message: "Não deu para enviar agora. Tente de novo em instantes." };
  }

  return {
    status: "ok",
    message: "Recebemos o seu relato. Obrigado por avisar — isso ajuda o app a melhorar.",
  };
}
