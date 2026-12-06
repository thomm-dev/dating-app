import { headers } from "next/headers";
import {
  DAILY_MESSAGE_MEMORY,
  DAILY_MESSAGE_TITLE,
  dailyMessageBody,
  pickDailyMessage,
} from "@/lib/daily-message";
import { verifyCronRequest } from "@/lib/cron";
import { notifyTargets, type PushTarget } from "@/lib/push";
import { createAdminClient } from "@/lib/supabase/admin";

// A base inteira em uma chamada. O envio é em lotes, mas ainda é o tipo de rota que não
// termina em um segundo.
export const maxDuration = 60;

/**
 * A mensagem do dia.
 *
 * Chamada uma vez por manhã pelo agendamento do GitHub
 * (`.github/workflows/mensagem-do-dia.yml`). Quem garante que sai uma só vez
 * é o banco, não o agendador: a data é chave primária de `daily_messages`, então a segunda
 * chamada do mesmo dia — tentativa repetida, deploy no meio, dedo no curl — bate no índice
 * único e para aqui.
 */
export async function GET() {
  const authorization = (await headers()).get("authorization");
  if (!verifyCronRequest(authorization)) {
    return Response.json({ error: "não autorizado" }, { status: 401 });
  }

  const admin = createAdminClient();

  // O que saiu por último, para não repetir a mesma frase na mesma semana.
  const { data: recent, error: recentError } = await admin
    .from("daily_messages")
    .select("message_key")
    .order("sent_on", { ascending: false })
    .limit(DAILY_MESSAGE_MEMORY);

  if (recentError) {
    console.error("daily-message histórico", recentError);
    return Response.json({ error: "falha ao ler o histórico" }, { status: 500 });
  }

  const message = pickDailyMessage((recent ?? []).map((row) => row.message_key));

  // Grava antes de enviar. Na ordem contrária, uma falha no meio do envio deixaria o dia
  // sem registro e a próxima tentativa mandaria tudo de novo para quem já tinha recebido.
  const { data: claimed, error: claimError } = await admin
    .from("daily_messages")
    .insert({ message_key: message.key })
    .select("sent_on")
    .single();

  if (claimError) {
    // 23505: a data já está na tabela, ou seja, a mensagem de hoje já foi enviada.
    if (claimError.code === "23505") {
      return Response.json({ skipped: "já enviada hoje" });
    }
    console.error("daily-message registro", claimError);
    return Response.json({ error: "falha ao registrar o envio" }, { status: 500 });
  }

  const { data: targets, error: targetsError } = await admin.rpc("daily_message_targets");

  if (targetsError) {
    console.error("daily-message destinos", targetsError);
    return Response.json({ error: "falha ao ler os inscritos" }, { status: 500 });
  }

  const sent = await notifyTargets((targets ?? []) as PushTarget[], {
    title: DAILY_MESSAGE_TITLE,
    body: dailyMessageBody(message),
    url: "/inicio",
    tag: "mensagem-do-dia",
  });

  // Só para conferência: é o número que mostra a entrega caindo de um dia para o outro.
  await admin.from("daily_messages").update({ sent_to: sent }).eq("sent_on", claimed.sent_on);

  return Response.json({ sent_on: claimed.sent_on, message: message.key, sent });
}
