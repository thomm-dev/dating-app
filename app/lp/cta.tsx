"use client";

import { trackLead } from "@/lib/track";

/**
 * O único ato possível nesta página é este clique. Sem marcá-lo, a campanha não tem
 * evento de conversão nenhum para otimizar — a pessoa sai para o WhatsApp e some.
 *
 * Cliente só por causa do evento: o resto da página é estático.
 */
export function WhatsappCta({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => trackLead()}
      className="flex items-center justify-center gap-2.5 rounded-[13px] bg-[#20b969] px-4 py-[17px] text-sm font-extrabold tracking-[0.035em] text-white transition hover:-translate-y-px hover:brightness-110 focus-visible:outline-3 focus-visible:outline-offset-[3px] focus-visible:outline-white"
    >
      {children}
    </a>
  );
}
