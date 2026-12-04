"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// Os gráficos do painel. São cliente porque têm hover, foco de teclado e medem a própria
// largura — nada aqui depende de JavaScript para o valor chegar: cada gráfico vem com a
// tabela ao lado (`TableView`, em ui.tsx), que é o caminho do celular, do leitor de tela
// e de quem imprime.
//
// Regras que valem para todos e que não são gosto:
//   * Barra fina (≤ 12px), ponta arredondada em 4px, base reta. Bloco grosso e saturado
//     é o que faz painel parecer brinquedo.
//   * 2px de fundo entre barras que se tocam, em vez de borda: borda é tinta que não é
//     dado.
//   * Cor é identidade, nunca posição. Azul é homem no painel inteiro; não vira "a maior
//     barra" num gráfico e "a primeira" noutro.
//   * Texto nunca usa a cor da série — ele fica em cream/muted, e a cor vem do quadrinho
//     ao lado. Laranja e azul como texto sobre o fundo escuro ficam ilegíveis.

const SURFACE = "var(--color-surface)";

export type Series = { key: string; label: string; color: string };

export type BarRow = {
  label: string;
  /** Um valor por série, na ordem de `series`. */
  values: number[];
  /** Linha extra do tooltip, quando a contagem sozinha não explica a linha. */
  note?: { label: string; value: string };
};

// Tooltip ---------------------------------------------------------------------------

type TipRow = { label: string; value: string; color?: string };
type Tip = { x: number; y: number; title: string; rows: TipRow[] };

function Tooltip({ tip, width }: { tip: Tip; width: number }) {
  // O tooltip acompanha o ponteiro, mas não passa da borda do cartão: num celular a
  // última barra está sempre perto da beirada, e é justamente lá que ele vazaria.
  const half = 90;
  const x = Math.min(Math.max(tip.x, half), Math.max(width - half, half));

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none absolute z-10 w-44 -translate-x-1/2 -translate-y-full rounded-xl border border-line bg-raised px-3 py-2 shadow-lg"
      style={{ left: x, top: Math.max(tip.y - 8, 0) }}
    >
      <p className="truncate text-xs font-medium text-muted">{tip.title}</p>
      <ul className="mt-1 space-y-0.5">
        {tip.rows.map((row) => (
          <li key={row.label} className="flex items-center gap-2 text-xs">
            {row.color ? (
              <span
                aria-hidden
                className="h-0.5 w-3 shrink-0 rounded-full"
                style={{ background: row.color }}
              />
            ) : null}
            {/* O valor vem primeiro e forte: aqui a pessoa já sabe qual série é e quer o
                número. */}
            <span className="font-semibold tabular-nums text-cream">{row.value}</span>
            <span className="truncate text-muted">{row.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Largura real do elemento. Serve para o SVG e para decidir se um rótulo cabe. */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      setWidth(entry.contentRect.width);
    });
    observer.observe(node);
    setWidth(node.getBoundingClientRect().width);
    return () => observer.disconnect();
  }, []);

  return [ref, width] as const;
}

function useTip() {
  const [tip, setTip] = useState<Tip | null>(null);
  const show = useCallback(
    (event: React.PointerEvent | React.FocusEvent, title: string, rows: TipRow[]) => {
      const host = event.currentTarget as HTMLElement;
      const box = host.getBoundingClientRect();
      const parent = host.offsetParent?.getBoundingClientRect();
      const pointer = "clientX" in event ? (event as React.PointerEvent).clientX : box.left + box.width / 2;
      setTip({
        x: pointer - (parent?.left ?? box.left),
        y: box.top - (parent?.top ?? box.top),
        title,
        rows,
      });
    },
    [],
  );
  const hide = useCallback(() => setTip(null), []);
  return { tip, show, hide };
}

// Barras -----------------------------------------------------------------------------

/**
 * O gráfico de barras do painel, nos três modos que a tela usa:
 *
 *   * `single` — uma série, uma cor. Comparação de grandeza (estados, origens).
 *   * `grouped` — duas ou três séries lado a lado. Comparar as séries entre si.
 *   * `stacked` — as séries somadas numa barra. Comparar o total e ver a divisão.
 *
 * A escala é sempre comum a todas as linhas, senão barras de tamanhos iguais diriam
 * números diferentes. Horizontal, e não vertical, porque nome de estado e faixa de idade
 * não cabem girados na largura de um celular.
 */
export function BarChart({
  rows,
  series,
  mode = "single",
  /** Uma cor por linha, para escala ordinal (o funil). Vence a cor da série. */
  rowColors,
  unit = "",
}: {
  rows: BarRow[];
  series: Series[];
  mode?: "single" | "grouped" | "stacked";
  rowColors?: string[];
  unit?: string;
}) {
  const { tip, show, hide } = useTip();
  const [ref, width] = useWidth<HTMLDivElement>();

  const totals = rows.map((row) => row.values.reduce((sum, value) => sum + value, 0));
  const max =
    mode === "stacked"
      ? Math.max(...totals, 1)
      : Math.max(...rows.flatMap((row) => row.values), 1);

  const format = (value: number) => `${value.toLocaleString("pt-BR")}${unit}`;

  return (
    <div ref={ref} className="relative">
      <div className="space-y-3">
        {rows.map((row, index) => {
          const total = totals[index];
          const tipRows: TipRow[] = series.map((item, seriesIndex) => ({
            label: item.label,
            value: format(row.values[seriesIndex] ?? 0),
            color: rowColors ? undefined : item.color,
          }));
          if (mode === "stacked" && series.length > 1) {
            tipRows.unshift({ label: "no total", value: format(total) });
          }
          if (row.note) tipRows.push(row.note);

          return (
            <div
              key={row.label}
              tabIndex={0}
              onPointerEnter={(event) => show(event, row.label, tipRows)}
              onPointerMove={(event) => show(event, row.label, tipRows)}
              onPointerLeave={hide}
              onFocus={(event) => show(event, row.label, tipRows)}
              onBlur={hide}
              className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 rounded-lg py-1 outline-offset-2 transition-colors hover:bg-raised/60 focus-visible:bg-raised/60 sm:grid-cols-[8.5rem_1fr_auto] sm:gap-y-0"
            >
              <span className="col-start-1 row-start-1 truncate text-xs text-muted sm:text-sm">
                {row.label}
              </span>

              {/* Linha inteira em zero não desenha barra nenhuma. No celular, onde a barra
                  cai embaixo do nome, o espaço reservado para ela viraria um vão em
                  branco do tamanho de uma linha — parecendo defeito, e não ausência. */}
              <div
                className={`col-span-2 row-start-2 sm:col-span-1 sm:col-start-2 sm:row-start-1 ${
                  total === 0 ? "hidden sm:block" : ""
                }`}
              >
                {total === 0 ? null : mode === "grouped" ? (
                  <div className="flex flex-col gap-[2px]">
                    {series.map((item, seriesIndex) => (
                      <Bar
                        key={item.key}
                        width={((row.values[seriesIndex] ?? 0) / max) * 100}
                        color={item.color}
                        height="h-2"
                      />
                    ))}
                  </div>
                ) : mode === "stacked" ? (
                  <div className="flex h-3 gap-[2px]">
                    {series.map((item, seriesIndex) => {
                      const value = row.values[seriesIndex] ?? 0;
                      if (value <= 0) return null;
                      return (
                        <span
                          key={item.key}
                          className="h-3 min-w-0 shrink first:rounded-l-none last:rounded-r-[4px]"
                          style={{ flexBasis: `${(value / max) * 100}%`, background: item.color }}
                        />
                      );
                    })}
                  </div>
                ) : (
                  <Bar
                    width={((row.values[0] ?? 0) / max) * 100}
                    color={rowColors?.[index] ?? series[0].color}
                  />
                )}
              </div>

              <span className="col-start-2 row-start-1 text-right text-sm font-semibold tabular-nums text-cream sm:col-start-3 sm:w-12">
                {format(mode === "single" ? (row.values[0] ?? 0) : total)}
              </span>
            </div>
          );
        })}
      </div>

      {series.length > 1 && !rowColors ? <Legend series={series} /> : null}
      {tip ? <Tooltip tip={tip} width={width} /> : null}
    </div>
  );
}

function Bar({ width, color, height = "h-3" }: { width: number; color: string; height?: string }) {
  return (
    <span className={`block ${height} w-full`}>
      <span
        className={`block ${height} rounded-r-[4px]`}
        // Zero não desenha nada; 1px de mínimo faria um registro parecer com nenhum.
        style={{ width: `${Math.max(width, 0)}%`, background: color }}
      />
    </span>
  );
}

export function Legend({ series }: { series: Series[] }) {
  return (
    <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 border-t border-line pt-3">
      {series.map((item) => (
        <li key={item.key} className="flex items-center gap-2 text-xs text-muted">
          <span
            aria-hidden
            className="size-2.5 shrink-0 rounded-[2px]"
            style={{ background: item.color }}
          />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

// Um inteiro dividido em partes -----------------------------------------------------

/**
 * Uma barra só, dividida. Para quando a pergunta é "como isto se divide?" e não "qual
 * parte é maior?" — comparar as partes entre si pede barras numa base comum, não
 * segmentos enfileirados.
 *
 * A porcentagem é impressa dentro do bloco, e só quando mede o suficiente para o texto
 * caber com folga: rótulo cortado é pior que rótulo nenhum, e o número continua na
 * legenda e na tabela.
 */
export function SegmentedBar({
  parts,
}: {
  parts: { label: string; value: number; color: string }[];
}) {
  const { tip, show, hide } = useTip();
  const [ref, width] = useWidth<HTMLDivElement>();
  const total = parts.reduce((sum, part) => sum + part.value, 0) || 1;
  const visible = parts.filter((part) => part.value > 0);

  return (
    <div ref={ref} className="relative">
      <div className="flex h-7 gap-[2px]" role="img" aria-label={ariaSplit(parts, total)}>
        {visible.map((part) => {
          const ratio = part.value / total;
          // 44px é o espaço de "46%" mais 8px de respiro de cada lado.
          const fits = width * ratio >= 44;
          return (
            <div
              key={part.label}
              tabIndex={0}
              onPointerEnter={(event) =>
                show(event, part.label, [
                  { label: `de ${total.toLocaleString("pt-BR")}`, value: part.value.toLocaleString("pt-BR"), color: part.color },
                  { label: "do total", value: `${Math.round(ratio * 100)}%` },
                ])
              }
              onPointerLeave={hide}
              onFocus={(event) =>
                show(event, part.label, [
                  { label: `de ${total.toLocaleString("pt-BR")}`, value: part.value.toLocaleString("pt-BR"), color: part.color },
                  { label: "do total", value: `${Math.round(ratio * 100)}%` },
                ])
              }
              onBlur={hide}
              className="flex h-7 min-w-0 shrink items-center rounded-[4px] outline-offset-2"
              style={{ flexBasis: `${ratio * 100}%`, background: part.color }}
            >
              {fits ? (
                <span className="px-2 text-xs font-semibold text-white">
                  {Math.round(ratio * 100)}%
                </span>
              ) : null}
            </div>
          );
        })}
      </div>

      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 border-t border-line pt-3">
        {parts.map((part) => (
          <li key={part.label} className="flex items-center gap-2 text-xs text-muted">
            <span
              aria-hidden
              className="size-2.5 shrink-0 rounded-[2px]"
              style={{ background: part.color }}
            />
            {part.label}
            <span className="font-semibold tabular-nums text-cream">
              {part.value.toLocaleString("pt-BR")}
            </span>
          </li>
        ))}
      </ul>

      {tip ? <Tooltip tip={tip} width={width} /> : null}
    </div>
  );
}

function ariaSplit(parts: { label: string; value: number }[], total: number) {
  return parts
    .map((part) => `${part.label}: ${part.value} (${Math.round((part.value / total) * 100)}%)`)
    .join("; ");
}

// Medidores --------------------------------------------------------------------------

/**
 * Uma linha por item, cada uma medida contra o mesmo inteiro. O trilho atrás é um tom
 * mais fraco da própria cor, para a proporção se ler ao longo da barra toda — é o que
 * separa um medidor de uma barra comum.
 */
export function MeterList({
  rows,
  total,
}: {
  rows: { label: string; value: number; hint?: string }[];
  total: number;
}) {
  const safe = total || 1;

  return (
    <ul className="space-y-4">
      {rows.map((row) => (
        <li key={row.label}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 text-sm text-cream">
              {row.label}
              {row.hint ? <span className="ml-2 text-xs text-muted">{row.hint}</span> : null}
            </span>
            <span className="shrink-0 text-sm tabular-nums text-muted">
              <span className="font-semibold text-cream">{row.value.toLocaleString("pt-BR")}</span>
              {" · "}
              {Math.round((row.value / safe) * 100)}%
            </span>
          </div>
          <div className="mt-1.5 h-2 w-full rounded-full bg-coral/15">
            <div
              className="h-2 rounded-full bg-coral"
              style={{ width: `${(row.value / safe) * 100}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

// Série no tempo ---------------------------------------------------------------------

export type TrendPoint = { label: string; sublabel?: string; value: number };

/**
 * Uma série ao longo dos dias: linha de 2px, área a 10% e mira que acompanha o ponteiro.
 *
 * Uma série por gráfico de propósito. Duas medidas de escalas diferentes no mesmo
 * desenho precisariam de dois eixos verticais, e o alinhamento entre eles é arbitrário:
 * o gráfico passa a sugerir uma relação que não está no dado. Duas perguntas, dois
 * gráficos.
 */
export function Trend({
  points,
  color,
  unit = "",
}: {
  points: TrendPoint[];
  color: string;
  unit?: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);

  const PLOT = 150;
  const AXIS = 22;
  const PAD = 6;
  // Folga acima da linha mais alta. Sem ela o rótulo do topo do eixo fica meio para fora
  // do SVG e aparece cortado.
  const HEAD = 22;
  const height = PLOT + AXIS;
  const inner = Math.max(width - PAD * 2, 1);

  const max = niceMax(Math.max(...points.map((point) => point.value), 1));
  const x = (index: number) =>
    PAD + (points.length < 2 ? inner / 2 : (index / (points.length - 1)) * inner);
  const y = (value: number) => PLOT - (value / max) * (PLOT - HEAD);

  const line = points.map((point, index) => `${index === 0 ? "M" : "L"}${x(index)},${y(point.value)}`).join(" ");
  const area = `${line} L${x(points.length - 1)},${PLOT} L${x(0)},${PLOT} Z`;

  const last = points.length - 1;
  const active = hover ?? last;
  const current = points[active];

  const move = (event: React.PointerEvent<SVGSVGElement> | React.MouseEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const position = event.clientX - box.left - PAD;
    const step = points.length < 2 ? 1 : inner / (points.length - 1);
    setHover(Math.min(Math.max(Math.round(position / step), 0), last));
  };

  return (
    <div ref={ref} className="relative">
      {/* O valor do dia apontado fica aqui em cima, fora do desenho: tooltip flutuante
          sobre um gráfico de 150px de altura cobriria a própria linha. */}
      <div className="mb-3 flex items-baseline gap-2">
        <span className="text-2xl leading-none font-semibold text-cream">
          {current ? `${current.value.toLocaleString("pt-BR")}${unit}` : "—"}
        </span>
        <span className="truncate text-xs text-muted">
          {current ? `${current.sublabel ? `${current.sublabel} ` : ""}${current.label}` : ""}
          {hover === null ? " · último dia" : ""}
        </span>
      </div>

      {width > 0 ? (
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          className="touch-pan-y"
          role="img"
          aria-label={`${points.length} dias, de ${points[0]?.label} a ${points[last]?.label}. Máximo ${max}.`}
          onPointerMove={move}
          onPointerLeave={() => setHover(null)}
        >
          {/* Grade: fio de 1px, sólido, um passo acima do fundo. Tracejado leria como
              projeção, e aqui é só grade. */}
          {[0, 0.5, 1].map((step) => (
            <g key={step}>
              <line
                x1={PAD}
                x2={width - PAD}
                y1={y(max * step)}
                y2={y(max * step)}
                stroke="var(--viz-grid)"
                strokeWidth="1"
              />
              <text
                x={PAD}
                y={y(max * step) - 4}
                className="fill-muted text-[10px] tabular-nums"
              >
                {step === 0
                  ? ""
                  : (max * step).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}
              </text>
            </g>
          ))}

          <path d={area} fill={color} opacity="0.1" />
          <path
            d={line}
            fill="none"
            stroke={color}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {hover !== null ? (
            <line
              x1={x(active)}
              x2={x(active)}
              y1={0}
              y2={PLOT}
              stroke="var(--viz-axis)"
              strokeWidth="1"
            />
          ) : null}

          {/* Anel de 2px da cor do fundo: sem ele o ponto desaparece onde cruza a linha. */}
          <circle cx={x(active)} cy={y(points[active]?.value ?? 0)} r="5" fill={SURFACE} />
          <circle cx={x(active)} cy={y(points[active]?.value ?? 0)} r="4" fill={color} />

          <line
            x1={PAD}
            x2={width - PAD}
            y1={PLOT}
            y2={PLOT}
            stroke="var(--viz-axis)"
            strokeWidth="1"
          />

          {/* Primeiro, meio e último. Trinta datas lado a lado viram borrão no celular. */}
          {[0, Math.floor(last / 2), last].map((index, position) => (
            <text
              key={index}
              x={x(index)}
              y={PLOT + 15}
              textAnchor={position === 0 ? "start" : position === 2 ? "end" : "middle"}
              className="fill-muted text-[10px] tabular-nums"
            >
              {points[index]?.label}
            </text>
          ))}
        </svg>
      ) : (
        <div style={{ height }} />
      )}
    </div>
  );
}

/** Topo do eixo num número redondo: 1, 2, 5 × potência de 10. */
function niceMax(value: number) {
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const normalized = value / magnitude;
  const step = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return step * magnitude;
}
