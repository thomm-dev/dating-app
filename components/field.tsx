import type { ReactNode } from "react";

const controlClass =
  "w-full rounded-2xl border border-line bg-surface px-4 text-cream placeholder:text-muted/70 transition focus:border-coral focus:outline-none";

export const inputClass = `h-13 ${controlClass}`;

export const textareaClass = `min-h-32 resize-none py-3 leading-relaxed ${controlClass}`;

// A landing é clara e o resto do app é escuro. Só o formulário da lista de espera usa esta
// versão: num card branco, os campos escuros virariam buracos no meio da página.
export const inputClassLight =
  "h-13 w-full rounded-2xl border border-sky-deep/20 bg-white px-4 text-ink placeholder:text-ink/40 transition focus:border-coral focus:outline-none";

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      {/* Sem cor própria: herda a de quem envolve, e assim o mesmo campo serve no app
          escuro e na folha clara da landing. */}
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      {children}
      {hint ? <span className="mt-1.5 block text-xs opacity-70">{hint}</span> : null}
    </label>
  );
}

export function FormMessage({ message, tone = "dark" }: { message?: string; tone?: "dark" | "light" }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className={`rounded-2xl px-4 py-3 text-sm ${
        // Sobre branco, o coral puro quase some: o vinho é o mesmo aviso com contraste.
        tone === "light" ? "bg-coral/12 text-coral-deep" : "bg-coral/10 text-coral"
      }`}
    >
      {message}
    </p>
  );
}
