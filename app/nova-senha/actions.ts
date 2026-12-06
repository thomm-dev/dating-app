"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "@/lib/types";

const schema = z
  .object({
    token: z.string().min(1, "Peça um link novo para criar a sua senha."),
    password: z
      .string()
      .min(8, "Use pelo menos 8 caracteres na senha.")
      .max(72, "Use no máximo 72 caracteres na senha."),
    confirm: z.string(),
  })
  .refine((data) => data.password === data.confirm, { error: "As senhas não são iguais." });

const EXPIRED: FormState = {
  status: "error",
  message: "Esse link não vale mais. Peça um novo na tela de login.",
};

export async function setNewPassword(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = schema.safeParse({
    token: formData.get("token"),
    password: formData.get("password"),
    confirm: formData.get("confirm"),
  });
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message };
  }

  if (!isSupabaseConfigured()) {
    return { status: "error", message: "Não está disponível agora. Tente mais tarde." };
  }

  const supabase = await createClient();

  // O token do e-mail vale uma vez e abre a sessão. É isso que autoriza a troca: sem ele,
  // `updateUser` não teria em nome de quem agir.
  const { data, error } = await supabase.auth.verifyOtp({
    type: "recovery",
    token_hash: parsed.data.token,
  });

  if (error || !data.user) {
    // Link vencido, já usado ou mexido na URL. Nada disso é falha nossa para registrar.
    return EXPIRED;
  }

  const { error: updateError } = await supabase.auth.updateUser({ password: parsed.data.password });

  if (updateError) {
    if (updateError.code === "weak_password") {
      return { status: "error", message: "Essa senha é fácil de adivinhar. Escolha outra." };
    }
    // A sessão já está aberta, então deixar a pessoa dentro do app sem trocar a senha
    // seria pior do que pedir de novo: aqui ela ainda não entrou em nenhuma tela.
    console.error("setNewPassword", updateError);
    return { status: "error", message: "Não deu para salvar a senha. Tente de novo." };
  }

  // Entra direto: a sessão da recuperação já é uma sessão válida, e pedir para digitar a
  // senha que acabou de ser criada não protege nada.
  redirect(data.user.app_metadata?.role === "admin" ? "/admin" : "/inicio");
}
