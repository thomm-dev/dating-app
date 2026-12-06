"use client";

import { CheckCircle2, Flag } from "lucide-react";
import { useActionState, useState } from "react";
import { BottomSheet } from "@/components/bottom-sheet";
import { FormMessage, textareaClass } from "@/components/field";
import { SubmitButton } from "@/components/submit-button";
import { MAX_REPORT_DETAILS, REPORT_REASONS } from "@/lib/config";
import type { FormState } from "@/lib/types";
import { reportProfile } from "./actions";

const initialState: FormState = { status: "idle" };

export function ReportButton({ targetId, name }: { targetId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(reportProfile, initialState);
  // O motivo vive no estado porque o React reseta o form quando a action termina: com erro,
  // a pessoa veria a escolha desaparecer junto com a mensagem.
  const [reason, setReason] = useState("");

  const sent = state.status === "ok";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Denunciar ${name}`}
        className="flex size-10 items-center justify-center rounded-full bg-surface text-muted transition hover:text-cream"
      >
        <Flag className="size-4" aria-hidden />
      </button>

      <BottomSheet open={open} onClose={() => setOpen(false)} labelledBy="report-sheet-title">
        {sent ? (
          <div role="status">
            <CheckCircle2 className="mx-auto size-10 text-coral" aria-hidden />
            <h2 id="report-sheet-title" className="mt-4 font-display text-2xl font-semibold">
              Recebemos a sua denúncia
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">{state.message}</p>
          </div>
        ) : (
          <div className="text-left">
            <h2 id="report-sheet-title" className="font-display text-2xl font-semibold">
              Denunciar {name}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Só a nossa equipe vê a denúncia. Essa pessoa não é avisada, e o perfil dela para
              de aparecer para você.
            </p>

            <form action={formAction} className="mt-5 space-y-4">
              <input type="hidden" name="target_id" value={targetId} />

              <fieldset>
                <legend className="mb-2 block text-sm font-medium text-cream">
                  O que está errado?
                </legend>
                <div className="space-y-2">
                  {REPORT_REASONS.map((option) => (
                    <label key={option.value} className="block cursor-pointer">
                      {/* defaultChecked e não checked: o reset da action desmarcaria um
                          rádio controlado sem avisar o estado. */}
                      <input
                        type="radio"
                        name="reason"
                        value={option.value}
                        required
                        defaultChecked={reason === option.value}
                        onChange={() => setReason(option.value)}
                        className="peer sr-only"
                      />
                      <span className="flex min-h-12 items-center rounded-2xl border border-line bg-surface px-4 text-sm text-cream transition peer-checked:border-cream peer-checked:bg-cream peer-checked:font-semibold peer-checked:text-ink peer-focus-visible:border-coral">
                        {option.label}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-cream">
                  Quer contar mais?
                </span>
                <textarea
                  name="details"
                  maxLength={MAX_REPORT_DETAILS}
                  placeholder="Opcional. O que aconteceu ajuda a equipe a decidir."
                  className={`${textareaClass} min-h-24`}
                />
              </label>

              <FormMessage message={state.status === "error" ? state.message : undefined} />
              <SubmitButton>Enviar denúncia</SubmitButton>
            </form>
          </div>
        )}
      </BottomSheet>
    </>
  );
}
