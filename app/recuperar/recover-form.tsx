"use client";

import { CheckCircle2 } from "lucide-react";
import { useActionState, useState } from "react";
import { Field, FormMessage, inputClass } from "@/components/field";
import { SubmitButton } from "@/components/submit-button";
import type { FormState } from "@/lib/types";
import { requestPasswordReset } from "./actions";

const initialState: FormState = { status: "idle" };

export function RecoverForm() {
  const [state, formAction] = useActionState(requestPasswordReset, initialState);
  // O React reseta o form quando a action termina, mesmo com erro: o estado guarda o e-mail.
  const [email, setEmail] = useState("");

  if (state.status === "ok") {
    return (
      <div role="status" className="text-center">
        <CheckCircle2 className="mx-auto size-9 text-coral" aria-hidden />
        <p className="mt-3 font-display text-xl font-semibold">Confira o seu e-mail</p>
        <p className="mt-2 text-sm leading-relaxed text-muted">{state.message}</p>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-4">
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

      <FormMessage message={state.status === "error" ? state.message : undefined} />
      <SubmitButton>Enviar o link</SubmitButton>
    </form>
  );
}
