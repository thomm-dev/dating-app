"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Field, FormMessage, inputClass } from "@/components/field";
import { SubmitButton } from "@/components/submit-button";
import { resetInstallDismissal } from "@/lib/install";
import type { FormState } from "@/lib/types";
import { signIn } from "./actions";

const initialState: FormState = { status: "idle" };

export function LoginForm() {
  const [state, formAction] = useActionState(signIn, initialState);
  // O React reseta o form quando a action termina, mesmo com erro: o estado guarda o e-mail.
  const [email, setEmail] = useState("");

  return (
    <form action={formAction} onSubmit={resetInstallDismissal} className="space-y-4">
      <Field label="E-mail">
        <input
          name="email"
          type="email"
          required
          autoComplete="username"
          placeholder="voce@email.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className={inputClass}
        />
      </Field>
      <Field label="Senha">
        <input
          name="password"
          type="password"
          required
          autoComplete="current-password"
          className={inputClass}
        />
      </Field>

      {/* Dentro do formulário, logo abaixo da senha: é onde a pessoa está olhando quando
          percebe que não lembra dela. */}
      <Link
        href="/recuperar"
        className="block text-sm text-muted underline underline-offset-4 transition hover:text-cream"
      >
        Esqueci minha senha
      </Link>

      <FormMessage message={state.status === "error" ? state.message : undefined} />
      <SubmitButton>Entrar</SubmitButton>
    </form>
  );
}
