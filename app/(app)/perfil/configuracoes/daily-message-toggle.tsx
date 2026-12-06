"use client";

import { Sunrise } from "lucide-react";
import { useState, useTransition } from "react";
import { setDailyMessage } from "./actions";

/**
 * Liga e desliga a mensagem do dia.
 *
 * O estado muda no toque e só depois é gravado: esperar o servidor para mover o botão faz
 * a pessoa tocar duas vezes. Se o servidor recusar, volta para onde estava.
 */
export function DailyMessageToggle({ enabled }: { enabled: boolean }) {
  const [on, setOn] = useState(enabled);
  const [pending, startTransition] = useTransition();

  function toggle() {
    const next = !on;
    setOn(next);
    startTransition(async () => {
      const result = await setDailyMessage(next);
      if (!result.ok) setOn(!next);
    });
  }

  return (
    <div className="flex items-center gap-3 rounded-2xl bg-raised px-4 py-3.5">
      <Sunrise className="size-4 shrink-0 text-coral" aria-hidden />
      <span className="min-w-0 flex-1 text-sm font-semibold text-cream">
        Mensagem do dia
        <span className="mt-0.5 block text-xs font-normal text-muted">
          Um versículo por notificação, toda manhã
        </span>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="Mensagem do dia"
        onClick={toggle}
        disabled={pending}
        className={`relative h-7 w-12 shrink-0 rounded-full transition ${
          on ? "bg-coral" : "bg-line"
        } ${pending ? "opacity-60" : ""}`}
      >
        <span
          aria-hidden
          className={`absolute top-1 size-5 rounded-full bg-cream transition-all ${
            on ? "left-6" : "left-1"
          }`}
        />
      </button>
    </div>
  );
}
