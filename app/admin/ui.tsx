import type { ReactNode } from "react";

// Peças do painel que não dependem de interação: o servidor renderiza tudo isto, e só os
// gráficos (que têm hover e foco) são cliente.

export function Card({
  title,
  hint,
  action,
  children,
  className = "",
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-3xl bg-surface p-5 ${className}`}>
      <header className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-cream">{title}</h2>
          {hint ? <p className="mt-0.5 text-xs leading-snug text-muted">{hint}</p> : null}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

/**
 * O número que o painel abre. Um só por tela — dois números grandes competindo é o mesmo
 * que nenhum em destaque. Fonte sans, como o resto: a display do app é para a marca.
 */
export function Hero({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-3xl bg-surface p-5 sm:p-6">
      <p className="text-xs font-semibold tracking-wide text-muted uppercase">{label}</p>
      <p className="mt-1 text-5xl leading-none font-semibold text-cream sm:text-6xl">{value}</p>
      {hint ? <p className="mt-2 text-sm text-muted">{hint}</p> : null}
    </div>
  );
}

export function StatTile({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "alert";
}) {
  return (
    <div className="flex flex-col justify-between rounded-2xl bg-surface p-4">
      <p className="text-xs leading-snug font-medium text-muted">{label}</p>
      <p
        className={`mt-2 text-2xl leading-none font-semibold ${
          tone === "alert" ? "text-coral" : "text-cream"
        }`}
      >
        {value}
      </p>
      {hint ? <p className="mt-1 text-xs leading-snug text-muted">{hint}</p> : null}
    </div>
  );
}

export type TableColumn = { key: string; label: string; numeric?: boolean };

/**
 * A tabela de todo gráfico. Não é enfeite de acessibilidade: num painel aberto no
 * celular não existe hover, e sem ela o valor exato de uma barra pequena não teria
 * nenhum caminho até a pessoa.
 */
export function DataTable({
  columns,
  rows,
  caption,
}: {
  columns: TableColumn[];
  rows: (string | number)[][];
  caption?: string;
}) {
  return (
    <div className="-mx-5 overflow-x-auto px-5">
      <table className="w-full min-w-full border-collapse text-sm">
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <thead>
          <tr className="border-b border-line">
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={`py-2 pr-3 text-xs font-semibold whitespace-nowrap text-muted ${
                  column.numeric ? "text-right" : "text-left"
                }`}
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-b border-line/60 last:border-0">
              {row.map((cell, cellIndex) => (
                <td
                  key={cellIndex}
                  className={`py-2 pr-3 whitespace-nowrap ${
                    columns[cellIndex]?.numeric
                      ? "text-right tabular-nums text-cream"
                      : "text-muted"
                  }`}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A mesma tabela, recolhida. Fica fechada para não empurrar o gráfico seguinte. */
export function TableView({
  columns,
  rows,
  caption,
}: {
  columns: TableColumn[];
  rows: (string | number)[][];
  caption: string;
}) {
  return (
    <details className="group mt-4">
      <summary className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-muted transition hover:text-cream">
        <span className="transition group-open:rotate-90" aria-hidden>
          ›
        </span>
        Ver os números
      </summary>
      <div className="mt-3">
        <DataTable columns={columns} rows={rows} caption={caption} />
      </div>
    </details>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-sm text-muted">{children}</p>;
}
