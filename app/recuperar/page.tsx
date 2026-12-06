import type { Metadata } from "next";
import Link from "next/link";
import { GradientBackground } from "@/components/gradient-background";
import { Wordmark } from "@/components/wordmark";
import { RecoverForm } from "./recover-form";

export const metadata: Metadata = {
  title: "Esqueci minha senha",
  robots: { index: false, follow: false },
};

export default function RecoverPage() {
  return (
    <main className="pt-safe pb-safe isolate mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-5">
      <GradientBackground />

      <div className="py-10">
        <Link href="/entrar" aria-label="Voltar para o login">
          <Wordmark />
        </Link>
        <h1 className="mt-8 font-display text-3xl font-semibold">Esqueceu a senha?</h1>
        <p className="mt-2 text-sm leading-relaxed text-cream">
          Diga o e-mail do seu cadastro. Mandamos um link para você criar uma senha nova.
        </p>

        <div className="mt-6 rounded-3xl border border-line bg-surface/80 p-5">
          <RecoverForm />
        </div>

        <p className="mt-6 text-center text-sm text-cream">
          Lembrou?{" "}
          <Link href="/entrar" className="font-semibold text-cream underline underline-offset-4">
            Voltar para o login
          </Link>
        </p>
      </div>
    </main>
  );
}
