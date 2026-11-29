"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { CheckCircle2, Loader2, X } from "lucide-react";
import { readAttribution, readReferrer } from "@/lib/attribution";
import { MAX_AGE, MIN_AGE, rememberLeadId } from "@/lib/lead";
import { trackFormOpen, trackLead } from "@/lib/track";
import type { LeadFormState } from "@/lib/types";
import { registerLpLead } from "./actions";

/**
 * O caminho para o grupo passa por um formulário.
 *
 * Antes o clique saía direto para o WhatsApp e não deixava nada: quem entrava no grupo
 * era um número no painel da Meta, sem nome, sem idade e sem jeito de reconhecer a mesma
 * pessoa quando ela voltasse para criar a conta. Os dois campos são o mínimo que paga
 * esse atrito — é um passo a mais entre o anúncio e o grupo, e cada passo custa gente.
 */

const initialState: LeadFormState = { status: "idle" };

// Tempo entre a confirmação aparecer e o navegador sair para o grupo. Não é enfeite: o
// `fbq('track','Lead')` acabou de sair e uma navegação imediata cancelaria a requisição.
const REDIRECT_DELAY_MS = 2000;

const AGES = Array.from({ length: MAX_AGE - MIN_AGE + 1 }, (_, index) => MIN_AGE + index);

const fieldLabelClass = "mb-2 block text-[11px] font-extrabold tracking-[0.12em] text-[#a3a09b]";

const controlClass =
  "h-14 w-full rounded-[14px] border border-[#3a3a3a] bg-[#1c1c1c] px-4 text-base text-[#f2f0e8] transition placeholder:text-[#6f6c67] focus:border-[#20b969] focus:outline-none";

const greenButtonClass =
  "flex h-14 w-full items-center justify-center gap-2.5 rounded-[13px] bg-[#20b969] px-4 text-sm font-extrabold tracking-[0.035em] text-white transition hover:brightness-110 focus-visible:outline-3 focus-visible:outline-offset-[3px] focus-visible:outline-white disabled:opacity-60";

// A seta do `<select>` vem clara no Windows e some neste fundo escuro: desenhamos a nossa.
const SELECT_ARROW =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 8' fill='none' stroke='%23c5c2bd' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M1 1.5 6 6.5 11 1.5'/%3E%3C/svg%3E\")";

export function WhatsappCta({ children }: { children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, formAction] = useActionState(registerLpLead, initialState);

  // O React limpa o formulário quando a action termina, inclusive em erro: sem guardar o
  // que foi digitado, um nome recusado por ser curto demais sumiria da tela.
  const [name, setName] = useState("");
  const [age, setAge] = useState("");

  // O id do evento nasce no envio e vai junto para o servidor. O pixel do navegador e a
  // Conversions API mandam o MESMO id, e é assim que a Meta conta um lead, não dois. Em
  // ref porque o formulário remonta quando a action termina, e um id novo quebraria isso.
  const eventId = useRef("");

  function submit(formData: FormData) {
    eventId.current = crypto.randomUUID();
    formData.set("eventId", eventId.current);
    // A origem só existe no navegador: a página é estática e sai do cache sem query string.
    formData.set("attribution", JSON.stringify(readAttribution()));
    formData.set("referrer", readReferrer());
    return formAction(formData);
  }

  function open() {
    trackFormOpen();
    dialog.current?.showModal();
  }

  // Um lead, um evento: sem a trava, cada re-render do sucesso contaria um lead novo.
  const counted = useRef(false);
  useEffect(() => {
    if (state.status !== "ok" || counted.current) return;
    counted.current = true;
    // Guardado antes do evento: é este id que, no cadastro de dias depois, liga a conta
    // nova ao lead que o anúncio trouxe.
    if (state.leadId) rememberLeadId(state.leadId);
    trackLead(eventId.current);
  }, [state.status, state.leadId]);

  const group = state.status === "ok" ? state.redirectTo : undefined;

  useEffect(() => {
    if (!group) return;
    const timer = setTimeout(() => window.location.assign(group), REDIRECT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [group]);

  const done = state.status === "ok";

  return (
    <>
      <button type="button" onClick={open} className={greenButtonClass}>
        {children}
      </button>

      {/* `<dialog>` nativo: Esc, foco preso dentro e fundo escurecido vêm do navegador, e
          não de um punhado de listeners que a gente teria que acertar à mão. */}
      <dialog
        ref={dialog}
        aria-labelledby="lp-form-title"
        className="m-auto w-[calc(100%-2rem)] max-w-[440px] rounded-3xl border border-[#3a3a3a] bg-[#2a2a2a] p-0 text-[#f2f0e8] shadow-[0_24px_70px_rgba(0,0,0,0.5)] backdrop:bg-black/75 backdrop:backdrop-blur-sm"
      >
        <div className="relative p-6 text-left sm:p-7">
          {/* Fechar só antes de enviar: depois do sucesso a pessoa está a caminho do grupo,
              e um X ali só serviria para ela perder o convite. */}
          {done ? null : (
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              aria-label="Fechar"
              className="absolute top-5 right-5 flex size-9 items-center justify-center rounded-full bg-[#3a3a3a] text-[#c5c2bd] transition hover:bg-[#474747] hover:text-white"
            >
              <X className="size-5" aria-hidden />
            </button>
          )}

          {done ? (
            <div className="py-4 text-center" role="status">
              <CheckCircle2 className="mx-auto size-10 text-[#20b969]" aria-hidden />
              <h2 id="lp-form-title" className="mt-3 text-2xl font-extrabold tracking-[-0.02em]">
                Tudo certo!
              </h2>
              <p className="mt-2 text-sm leading-[1.6] text-[#c5c2bd]">
                {group ? "Levando você para o grupo no WhatsApp…" : "Recebemos os seus dados."}
              </p>
              {group ? (
                // O link de verdade, e não só o temporizador: navegação automática pode ser
                // bloqueada, e quem já preencheu o formulário tem que chegar no grupo.
                <a href={group} className={`mt-5 ${greenButtonClass}`}>
                  ENTRAR NO GRUPO AGORA
                </a>
              ) : null}
            </div>
          ) : (
            <>
              <h2
                id="lp-form-title"
                className="pr-12 text-[28px] leading-[1.15] font-extrabold tracking-[-0.03em]"
              >
                Falta pouco! <span aria-hidden>💚</span>
              </h2>
              <p className="mt-2 text-base leading-[1.5] text-[#c5c2bd]">
                Preencha seus dados para entrar no grupo certo para você.
              </p>

              <form action={submit} className="mt-6 space-y-5">
                <label className="block">
                  <span className={fieldLabelClass}>SEU NOME</span>
                  <input
                    name="name"
                    required
                    minLength={2}
                    maxLength={80}
                    autoComplete="name"
                    placeholder="Digite seu nome"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    className={controlClass}
                  />
                </label>

                <label className="block">
                  <span className={fieldLabelClass}>SUA IDADE</span>
                  <select
                    name="age"
                    required
                    value={age}
                    onChange={(event) => setAge(event.target.value)}
                    style={{ backgroundImage: SELECT_ARROW }}
                    className={`${controlClass} appearance-none bg-[length:12px] bg-[position:right_1.1rem_center] bg-no-repeat pr-12 ${
                      age ? "" : "text-[#6f6c67]"
                    }`}
                  >
                    <option value="" disabled>
                      Selecione sua idade
                    </option>
                    {AGES.map((value) => (
                      <option key={value} value={value} className="bg-[#1c1c1c] text-[#f2f0e8]">
                        {value} anos
                      </option>
                    ))}
                  </select>
                </label>

                {state.status === "error" && state.message ? (
                  <p
                    role="alert"
                    className="rounded-2xl bg-[#e56d6b]/12 px-4 py-3 text-sm text-[#e56d6b]"
                  >
                    {state.message}
                  </p>
                ) : null}

                <SubmitButton />
              </form>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}

/** Separado só por causa do `useFormStatus`, que precisa estar dentro do `<form>`. */
function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={greenButtonClass}>
      {pending ? (
        <Loader2 className="size-5 animate-spin" aria-label="Enviando" />
      ) : (
        <>
          <span aria-hidden>♡</span> CONTINUAR
        </>
      )}
    </button>
  );
}
