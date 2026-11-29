// O identificador do lead da landing-ponte. Um valor só, que precisa servir em três
// lugares ao mesmo tempo: linha no banco, `external_id` na Meta e marca no navegador de
// quem foi para o grupo. Por isso não é um uuid puro — a metade de data deixa o id
// legível no relatório ("quando foi este lead?") sem precisar consultar o banco.

/** `DDMMAAAA-HHMM-<uuid>`, com a data em UTC. O mesmo formato que o banco cobra. */
export const LEAD_ID_PATTERN =
  /^[0-9]{8}-[0-9]{4}-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const STORAGE_KEY = "agape:lead";

const pad = (value: number) => String(value).padStart(2, "0");

/**
 * UTC, e não o fuso do servidor: a Vercel roda em região que pode mudar, e dois leads do
 * mesmo minuto não podem receber carimbos de hora diferentes só por causa disso.
 */
export function newLeadId(now = new Date()): string {
  const stamp =
    `${pad(now.getUTCDate())}${pad(now.getUTCMonth() + 1)}${now.getUTCFullYear()}` +
    `-${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}`;
  return `${stamp}-${crypto.randomUUID()}`;
}

export function isLeadId(value: unknown): value is string {
  return typeof value === "string" && LEAD_ID_PATTERN.test(value);
}

/**
 * Guarda o id no navegador depois do formulário da /lp.
 *
 * `localStorage`, e não `sessionStorage`: entre preencher o formulário e criar a conta a
 * pessoa passa pelo WhatsApp e costuma voltar noutro dia. Em sessão, o id teria sumido
 * justamente quando ele serve para alguma coisa.
 */
export function rememberLeadId(leadId: string) {
  if (typeof window === "undefined" || !isLeadId(leadId)) return;
  try {
    localStorage.setItem(STORAGE_KEY, leadId);
  } catch {
    // Safari no modo privado recusa o storage. O lead já está salvo no banco; o que se
    // perde é só a ligação com o cadastro, e nada na tela pode quebrar por isso.
  }
}

/** O id guardado, ou string vazia. Vazio é o normal: quem não veio pela /lp nunca teve um. */
export function readLeadId(): string {
  if (typeof window === "undefined") return "";
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return isLeadId(stored) ? stored : "";
  } catch {
    return "";
  }
}

// Os dois extremos do select de idade na /lp. Ficam aqui, e não no server action, porque
// um arquivo "use server" só pode exportar função — e a tela e o banco precisam do mesmo
// intervalo para não discordarem sobre o que é um lead válido.
export const MIN_AGE = 18;
export const MAX_AGE = 60;
