"use client";

import { CheckCircle2 } from "lucide-react";
import { useActionState } from "react";
import { FormMessage, textareaClass } from "@/components/field";
import { SubmitButton } from "@/components/submit-button";
import { MAX_BUG_MESSAGE } from "@/lib/config";
import type { FormState } from "@/lib/types";
import { reportBug } from "./actions";

const initialState: FormState = { status: "idle" };

/**
 * De onde a pessoa veio, quando veio de dentro do app.
 *
 * O caminho desta tela não serve de nada no relato — o bug quase nunca é aqui. O referrer
 * é a tela anterior, que é onde ele costuma estar. Só do nosso próprio domínio: um
 * referrer de fora não diz nada sobre o app e não tem por que ser guardado.
 */
function previousPath() {
  try {
    const url = new URL(document.referrer);
    return url.origin === window.location.origin ? url.pathname : "";
  } catch {
    return "";
  }
}

export function BugForm() {
  const [state, formAction] = useActionState(reportBug, initialState);

  function submit(formData: FormData) {
    formData.set("path", previousPath());
    formData.set("user_agent", navigator.userAgent);
    return formAction(formData);
  }

  if (state.status === "ok") {
    return (
      <div role="status" className="rounded-2xl bg-raised p-4">
        <CheckCircle2 className="size-6 text-coral" aria-hidden />
        <p className="mt-2 text-sm leading-relaxed text-cream">{state.message}</p>
      </div>
    );
  }

  return (
    <form action={submit} className="space-y-3">
      <label className="block">
        <span className="sr-only">O que aconteceu</span>
        <textarea
          name="message"
          required
          minLength={5}
          maxLength={MAX_BUG_MESSAGE}
          placeholder="O que você estava fazendo e o que aconteceu? Se souber, diga em que tela foi."
          className={`${textareaClass} min-h-28`}
        />
      </label>

      <FormMessage message={state.status === "error" ? state.message : undefined} />
      <SubmitButton>Enviar relato</SubmitButton>
    </form>
  );
}
