import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { GradientBackground } from "@/components/gradient-background";
import { Wordmark } from "@/components/wordmark";
import { NewPasswordForm } from "./new-password-form";

export const metadata: Metadata = {
  title: "Nova senha",
  robots: { index: false, follow: false },
};

// O token não é conferido aqui, e sim no envio do formulário: confirmar na abertura da
// página gastaria o link — ele vale uma vez só — e a pessoa chegaria na tela de senha com
// um token já queimado. O que não serve, falha no envio, e aí o aviso faz sentido.
async function Content({ searchParams }: { searchParams: PageProps<"/nova-senha">["searchParams"] }) {
  const { token } = await searchParams;

  if (typeof token !== "string" || !token) {
    return (
      <>
        <h1 className="font-display text-3xl font-semibold">Esse link está incompleto</h1>
        <p className="mt-2 text-sm leading-relaxed text-cream">
          Abra o link direto do e-mail, sem copiar pedaços dele. Se não der, peça um novo.
        </p>
        <Link
          href="/recuperar"
          className="mt-6 flex h-13 items-center justify-center rounded-full bg-coral font-semibold text-ink"
        >
          Pedir um novo link
        </Link>
      </>
    );
  }

  return (
    <>
      <h1 className="font-display text-3xl font-semibold">Crie a sua nova senha</h1>
      <p className="mt-2 text-sm leading-relaxed text-cream">
        Depois de salvar, você já entra no app.
      </p>
      <div className="mt-6 rounded-3xl border border-line bg-surface/80 p-5">
        <NewPasswordForm token={token} />
      </div>
    </>
  );
}

export default function NewPasswordPage({ searchParams }: PageProps<"/nova-senha">) {
  return (
    <main className="pt-safe pb-safe isolate mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-5">
      <GradientBackground />

      <div className="py-10">
        <Link href="/entrar" aria-label="Voltar para o login">
          <Wordmark />
        </Link>
        <div className="mt-8">
          <Suspense fallback={null}>
            <Content searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
