"use client";

import { useActionState } from "react";
import { Field, FormMessage, inputClass } from "@/components/field";
import { SubmitButton } from "@/components/submit-button";
import { resetInstallDismissal } from "@/lib/install";
import type { FormState } from "@/lib/types";
import { setNewPassword } from "./actions";

const initialState: FormState = { status: "idle" };

export function NewPasswordForm({ token }: { token: string }) {
  const [state, formAction] = useActionState(setNewPassword, initialState);

  return (
    <form action={formAction} onSubmit={resetInstallDismissal} className="space-y-4">
      <input type="hidden" name="token" value={token} />

      <Field label="Nova senha" hint="Pelo menos 8 caracteres.">
        <input
          name="password"
          type="password"
          required
          minLength={8}
          maxLength={72}
          autoComplete="new-password"
          className={inputClass}
        />
      </Field>
      <Field label="Repita a senha">
        <input
          name="confirm"
          type="password"
          required
          minLength={8}
          maxLength={72}
          autoComplete="new-password"
          className={inputClass}
        />
      </Field>

      <FormMessage message={state.status === "error" ? state.message : undefined} />
      <SubmitButton>Salvar e entrar</SubmitButton>
    </form>
  );
}
