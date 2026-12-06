import "server-only";
import crypto from "node:crypto";

/**
 * Quem pode chamar as rotas de `/api/cron`.
 *
 * A Vercel manda `Authorization: Bearer $CRON_SECRET` nas chamadas agendadas. A rota fica
 * aberta na internet como qualquer outra, então sem o segredo ela recusa tudo: é melhor que
 * o aviso diário não saia do que qualquer um poder disparar uma notificação para a base.
 */
export function verifyCronRequest(authorization: string | null) {
  const expected = process.env.CRON_SECRET;
  if (!expected) return false;

  const prefix = "Bearer ";
  if (!authorization?.startsWith(prefix)) return false;

  const received = Buffer.from(authorization.slice(prefix.length));
  const wanted = Buffer.from(expected);
  return received.length === wanted.length && crypto.timingSafeEqual(received, wanted);
}
