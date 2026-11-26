"use client";

import { useEffect, useState } from "react";

// A primeira é a que fica no HTML para leitor de tela e buscador: as outras só giram na tela.
export const PHRASES = [
  "busque o mesmo que você!",
  "busque o mesmo propósito com você!",
  "busque a Cristo com você!",
];

const INTERVAL_MS = 3200;

// A mais longa segura a altura do bloco. Sem isso o h1 encolhe e cresce a cada troca, e o
// botão abaixo dele pula junto — o Google mede isso como layout shift e a pessoa erra o clique.
const LONGEST = PHRASES.reduce((a, b) => (b.length > a.length ? b : a));

export function RotatingHeadline({ className = "" }: { className?: string }) {
  const [active, setActive] = useState(0);

  useEffect(() => {
    // Quem pediu menos movimento no sistema fica com a primeira frase, parada.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const timer = setInterval(() => {
      setActive((current) => (current + 1) % PHRASES.length);
    }, INTERVAL_MS);
    return () => clearInterval(timer);
  }, []);

  return (
    <h1 className={className}>
      {/* O nome acessível do h1 não pode mudar sozinho a cada três segundos. */}
      <span className="sr-only">Alguém que {PHRASES[0]}</span>

      <span aria-hidden>
        Alguém que <b className="px-2 border border-sky-300/30 text-3xl rounded bg-sky-200/40 shadow-4xl shadow-gray-900">🙏🏻📖</b>
        <br />
        <span className="relative inline-block align-top">
          <span className="invisible">{LONGEST}</span>
          {PHRASES.map((phrase, index) => (
            <span
              key={phrase}
              className={`absolute inset-0 transition-opacity duration-700 ${
                index === active ? "opacity-100" : "opacity-0"
              }`}
            >
              {phrase}
            </span>
          ))}
        </span>
      </span>
    </h1>
  );
}
