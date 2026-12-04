import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

// Os números do painel. Nenhuma conta acontece aqui: as agregações estão em
// `supabase/migrations/0019_admin_metrics.sql`, porque contar gênero e idade da base
// inteira no Node obrigaria a trazer bio, foto e data de nascimento de todo mundo para
// a memória da página. Daqui sai só o que já chegou somado.

export type GenderSplit = { men: number; women: number; unknown: number; total: number };

export type AdminMetrics = {
  totals: {
    signups: number;
    onboarded: number;
    incomplete: number;
    installed: number;
    pro: number;
    blocked: number;
    men: number;
    women: number;
    unknown_gender: number;
  };
  leads: { total: number; converted: number; last_at: string | null };
  active: { today: number; d7: number; d30: number };
  /** Perfil completo que não abriu o app nos últimos 7 dias. */
  dormant: number;
  age: { avg: number | null; median: number | null };
  bands: (GenderSplit & { band: string })[];
  regions: (GenderSplit & { region: string })[];
  states: { uf: string; total: number; men: number; women: number; onboarded: number }[];
  stages: { pwa: number; navegador: number; abandonado: number };
};

export type DailyRow = {
  /** `AAAA-MM-DD`, em data de Brasília. */
  day: string;
  signups: number;
  onboarded: number;
  actives: number;
  leads: number;
};

export type SourceRow = {
  source: string;
  /** Preencheu o formulário da /lp. */
  leads: number;
  /** Preencheu o formulário da landing (linha na lista de espera). */
  forms: number;
  /** Desses, criou a conta. É este que se compara com o total de cadastros do topo. */
  signups: number;
  onboarded: number;
  pro: number;
};

export type AccessRow = {
  user_id: string;
  name: string;
  state: string | null;
  city: string | null;
  last_at: string | null;
  streak: number;
  days: number;
  onboarded: boolean;
  installed: boolean;
  pro: boolean;
};

export type AdminData = {
  metrics: AdminMetrics;
  daily: DailyRow[];
  sources: SourceRow[];
  access: AccessRow[];
};

export const DAILY_DAYS = 30;
const ACCESS_LIMIT = 100;

/**
 * Tudo que a tela mostra, numa ida só. As quatro chamadas são independentes e vão
 * juntas: em série, a página esperaria quatro viagens de rede em vez de uma.
 *
 * Devolve null quando qualquer parte falha. Meio painel com metade dos números é pior
 * que um aviso: a pessoa tomaria decisão em cima de um total que não fecha.
 */
export async function loadAdminData(): Promise<AdminData | null> {
  const admin = createAdminClient();

  const [metrics, daily, sources, access] = await Promise.all([
    admin.rpc("admin_metrics"),
    admin.rpc("admin_daily", { p_days: DAILY_DAYS }),
    admin.rpc("admin_sources"),
    admin.rpc("admin_logins", { p_limit: ACCESS_LIMIT }),
  ]);

  const failed = [metrics, daily, sources, access].find((result) => result.error);
  if (failed?.error) {
    console.error("loadAdminData", failed.error);
    return null;
  }

  return {
    metrics: metrics.data as AdminMetrics,
    daily: (daily.data ?? []) as DailyRow[],
    sources: (sources.data ?? []) as SourceRow[],
    access: (access.data ?? []) as AccessRow[],
  };
}

// Formatação ------------------------------------------------------------------------

const integer = new Intl.NumberFormat("pt-BR");
const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

export function count(value: number | null | undefined) {
  return typeof value === "number" ? integer.format(value) : "—";
}

export function number(value: number | string | null | undefined) {
  const parsed = typeof value === "string" ? Number(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) ? decimal.format(parsed) : "—";
}

/** `12%`. Base zero devolve travessão, e não `0%`: não há proporção de nada. */
export function share(value: number, total: number) {
  if (!total) return "—";
  return `${Math.round((value / total) * 100)}%`;
}

/**
 * "há 2 h", "há 3 dias". O painel é lido para saber o que mudou hoje, e `04/12 14:20`
 * obriga a pessoa a fazer essa subtração de cabeça. A data exata fica no `title`.
 */
export function ago(iso: string | null, now = Date.now()) {
  if (!iso) return "nunca";
  const diff = now - Date.parse(iso);
  if (!Number.isFinite(diff)) return "—";
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "ontem";
  if (days < 30) return `há ${days} dias`;
  const months = Math.floor(days / 30);
  return months === 1 ? "há 1 mês" : `há ${months} meses`;
}

const fullDate = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

export function exactDate(iso: string | null) {
  if (!iso) return "sem registro de acesso";
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? fullDate.format(parsed) : "—";
}

/**
 * `05/12` a partir de `2026-12-05`, sem passar por `new Date`: a string do banco já é a
 * data de Brasília, e interpretá-la como UTC jogaria o dia para trás no fuso do servidor.
 */
export function dayLabel(day: string) {
  const [, month, date] = day.split("-");
  return month && date ? `${date}/${month}` : day;
}

export function weekdayLabel(day: string) {
  const [year, month, date] = day.split("-").map(Number);
  if (!year || !month || !date) return day;
  const names = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
  return names[new Date(Date.UTC(year, month - 1, date)).getUTCDay()] ?? "";
}
