"use server";

import { z } from "zod";
import { sendRecoveryLink } from "@/lib/password-reset";
import { siteOrigin } from "@/lib/site";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type { FormState } from "@/lib/types";

const schema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Esse e-mail não parece válido.")),
});

// A mesma resposta para e-mail com conta e sem conta. É o que o formulário de cadastro já
// faz, e pelo mesmo motivo: a tela não pode virar uma forma de descobrir quem tem conta.
const SENT: FormState = {
  status: "ok",
  message: "Se esse e-mail tiver uma conta, o link para criar uma nova senha já está indo.",
};

export async function requestPasswordReset(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = schema.safeParse({ email: formData.get("email") });
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message };
  }

  if (!isSupabaseConfigured()) {
    return { status: "error", message: "Não está disponível agora. Tente mais tarde." };
  }

  await sendRecoveryLink(parsed.data.email, await siteOrigin());
  return SENT;
}
