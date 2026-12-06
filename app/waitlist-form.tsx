"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Field, FormMessage, inputClassLight } from "@/components/field";
import { SubmitButton } from "@/components/submit-button";
import { readAttribution, readReferrer } from "@/lib/attribution";
import { readLeadId } from "@/lib/lead";
import { maskPhone } from "@/lib/phone";
import { trackLead } from "@/lib/track";
import type { FormState } from "@/lib/types";
import { joinWaitlist } from "./actions";

const initialState: FormState = { status: "idle" };

// Tempo entre a confirmação aparecer e o navegador sair para a tela seguinte.
const REDIRECT_DELAY_MS = 2500;

export function WaitlistForm() {
  const [state, formAction] = useActionState(joinWaitlist, initialState);
  // O React reseta o form quando a action termina, mesmo com erro: o estado guarda o que foi digitado.
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);

  // A origem só existe no navegador: a landing é estática e sai do cache sem query string.
  // Lida no envio, e não num efeito, porque é aí que ela precisa estar certa — e assim o
  // formulário não re-renderiza só para preencher campo escondido.
  // O id do evento nasce aqui, no envio, e vai junto para o servidor. Os dois lados — o
  // pixel do navegador e a Conversions API — mandam o MESMO id, e é assim que a Meta
  // entende que é um lead só. Guardado em ref porque o React remonta o formulário quando
  // a action termina, e um id novo quebraria a deduplicação.
  const eventId = useRef<string>("");

  function submit(formData: FormData) {
    eventId.current = crypto.randomUUID();
    formData.set("eventId", eventId.current);
    formData.set("attribution", JSON.stringify(readAttribution()));
    formData.set("referrer", readReferrer());
    // Quem passou pela /lp carrega um id desde lá. Vazio é o caso comum — quem chegou
    // direto na home nunca teve um —, e é o servidor que decide o que fazer com ele.
    formData.set("leadId", readLeadId());
    return formAction(formData);
  }

  // Um cadastro, um evento: sem a trava, cada re-render do sucesso contaria um lead novo.
  const counted = useRef(false);
  useEffect(() => {
    if (state.status !== "ok" || counted.current) return;
    counted.current = true;
    trackLead(eventId.current);
  }, [state.status]);

  // Para onde o servidor manda ir. Quem acabou de se cadastrar vai criar a senha; quem já
  // tinha conta vai para o login. O destino é sempre uma página nossa — o grupo do
  // WhatsApp agora fica na tela da senha.
  const next = state.status === "ok" ? state.redirectTo : undefined;
  const goingToLogin = next?.startsWith("/entrar") === true;

  useEffect(() => {
    if (!next) return;
    // A espera não é enfeite: o `fbq('track','Lead')` acabou de sair e uma navegação
    // imediata cancelaria a requisição dele. Sem o evento, a campanha otimiza no escuro.
    // Também dá tempo da pessoa ler a confirmação antes da tela trocar.
    const timer = setTimeout(() => window.location.assign(next), REDIRECT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [next]);

  if (state.status === "ok") {
    return (
      <div className="text-center" role="status">
        <CheckCircle2 className="mx-auto size-9 text-coral" aria-hidden />
        <p className="mt-3 font-display text-xl font-semibold text-ink">
          {goingToLogin ? "Você já tem conta" : "Recebemos o seu cadastro"}
        </p>
        <p className="mt-2 text-sm leading-relaxed text-ink/70">{state.message}</p>

        {next ? (
          <>
            <p className="mt-5 text-sm text-ink/60">
              {goingToLogin ? "Levando você para o login…" : "Abrindo a tela da sua senha…"}
            </p>
            {/* O link de verdade, e não só o temporizador: se a navegação automática for
                bloqueada ou a pessoa não quiser esperar, ela ainda chega lá. */}
            <a
              href={next}
              className="mt-3 inline-flex h-13 w-full items-center justify-center rounded-full bg-coral px-6 font-semibold text-ink transition active:scale-[0.98] hover:bg-coral-deep hover:text-cream"
            >
              {goingToLogin ? "Ir para o login" : "Criar minha senha agora"}
            </a>
          </>
        ) : null}
      </div>
    );
  }

  return (
    <form action={submit} className="space-y-4 text-left">
      <Field label="Nome">
        <input
          name="name"
          required
          maxLength={80}
          autoComplete="name"
          placeholder="Como você se chama"
          value={name}
          onChange={(event) => setName(event.target.value)}
          className={inputClassLight}
        />
      </Field>
      <Field label="E-mail">
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
          placeholder="voce@email.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className={inputClassLight}
        />
      </Field>
      <Field label="WhatsApp">
        <input
          name="phone"
          type="tel"
          required
          inputMode="tel"
          autoComplete="tel-national"
          placeholder="(11) 91234-5678"
          value={phone}
          onChange={(event) => setPhone(maskPhone(event.target.value))}
          className={inputClassLight}
        />
      </Field>

      {/* Honeypot: fora da tela e fora da ordem de tabulação. */}
      <input
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden
        className="absolute -left-[9999px] size-px opacity-0"
      />

      <label className="flex items-start gap-3 text-sm leading-snug text-ink/70">
        <input
          name="consent"
          type="checkbox"
          required
          defaultChecked={consent}
          onChange={(event) => setConsent(event.target.checked)}
          className="mt-0.5 size-5 shrink-0 accent-coral"
        />
        {/* O texto cita as plataformas de anúncio porque a Conversions API manda e-mail e
            telefone, com hash, para a Meta. "Analisar o meu cadastro" não cobria isso. */}
        Tenho 18 anos ou mais e aceito que meus dados sejam usados para analisar o meu cadastro
        e, de forma protegida, para medir nossos anúncios em plataformas como a Meta.
      </label>

      <FormMessage tone="light" message={state.status === "error" ? state.message : undefined} />
      <SubmitButton>Participar</SubmitButton>
    </form>
  );
}
