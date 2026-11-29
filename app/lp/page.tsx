import Image from "next/image";
import type { Metadata, Viewport } from "next";
import { Analytics } from "@/components/analytics";
import logo from "@/public/lp/logo.png";
import { WhatsappCta } from "./cta";

// Página-ponte para tráfego pago: um alvo só, que é entrar no grupo do WhatsApp.
// Veio do HTML em `agape_landing_page.html`; as cores e os tamanhos são os de lá.
// O link do grupo não está mais aqui: ele vive no server action e só é entregue depois
// do formulário de nome e idade.

export const metadata: Metadata = {
  title: "Ágape — Relacionamento Cristão",
  description:
    "Encontre o amor que compartilha da sua fé. Conheça o Ágape, aplicativo de relacionamento cristão.",
  // Fora do índice: é conteúdo raso e repete a mensagem da home. Indexada, competiria
  // com a `/` pelos mesmos termos e ainda correria risco de ser tratada como thin content.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#171717",
  viewportFit: "cover",
};

export default function BridgePage() {
  return (
    <>
      <Analytics />

      <div
        className="flex min-h-dvh w-full items-center justify-center p-6 sm:p-10"
        style={{ background: "radial-gradient(ellipse at 50% 0%,#292323 0%,#171717 58%)" }}
      >
        <main
          className="w-full max-w-[480px] rounded-[26px] border border-[#353535] px-[25px] pt-[30px] pb-[26px] text-center text-[#f2f0e8] shadow-[0_24px_70px_rgba(0,0,0,0.38)] sm:px-[34px] sm:pt-9 sm:pb-[30px]"
          style={{ background: "linear-gradient(160deg,#202020 0%,#191919 65%)" }}
        >
          {/* No HTML original o logo vinha embutido em base64, 264 KB que o navegador
              rebaixava a cada visita, sem cache e segurando a primeira pintura. Como
              arquivo, ele é servido em AVIF/WebP no tamanho certo e fica em cache. */}
          <Image
            src={logo}
            alt="Ágape"
            priority
            sizes="290px"
            className="mx-auto mb-[18px] block h-auto w-full max-w-[290px] rounded-[10px]"
          />

          <p className="mx-auto mb-[18px] text-[11px] leading-[1.6] font-extrabold tracking-[0.16em] text-[#e56d6b]">
            APLICATIVO DE RELACIONAMENTO CRISTÃO
          </p>

          <h1 className="mb-4 text-[clamp(28px,8vw,38px)] leading-[1.13] font-extrabold tracking-[-0.035em]">
            Encontre o amor que compartilha <span className="text-[#e56d6b]">da sua fé.</span>
          </h1>

          <p className="mx-auto mb-5 max-w-[380px] text-base leading-[1.65] text-[#c5c2bd]">
            Conheça cristãos que compartilham os mesmos valores, princípios e amor por Deus.
          </p>

          <section className="mb-[22px] rounded-2xl border border-[#373737] bg-[#242424] px-4 py-[15px] text-left">
            <strong className="mb-[5px] block text-[15px] text-[#f2f0e8]">
              Um relacionamento com Deus no centro.
            </strong>
            <p className="text-sm leading-[1.5] text-[#c5c2bd]">
              Conecte-se com alguém que deseja caminhar ao seu lado na fé e na vida.
            </p>
          </section>

          <WhatsappCta>
            <span aria-hidden>♡</span> QUERO ACESSAR O ÁGAPE
          </WhatsappCta>

          <p className="mt-3 text-xs leading-[1.5] text-[#aaa]">
            Preencha seus dados e entre no grupo do WhatsApp para receber acesso ao aplicativo.
          </p>

          <p className="mt-[25px] text-[11px] tracking-[0.04em] text-[#777]">
            A fé aproxima. O propósito conecta. O amor floresce.
          </p>
        </main>
      </div>
    </>
  );
}
