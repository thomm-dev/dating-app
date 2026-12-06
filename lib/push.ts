import "server-only";
import webpush from "web-push";
import { createAdminClient } from "@/lib/supabase/admin";

export type PushMessage = { title: string; body: string; url: string; tag: string };

/** Uma inscrição: um aparelho que autorizou notificações. */
export type PushTarget = { endpoint: string; p256dh: string; auth: string };

const DAY_SECONDS = 24 * 60 * 60;

// Quantos envios ao mesmo tempo. O aviso de curtida fala com um ou dois aparelhos, mas a
// mensagem do dia fala com a base inteira: abrir tudo de uma vez estouraria a memória da
// função e os limites dos serviços de push.
const BATCH_SIZE = 25;

const PUSH_HOSTS =
  /(^|\.)(fcm\.googleapis\.com|android\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;

// O endereço vem do navegador e o servidor faz POST nele: sem isso, daria para apontar para a rede interna.
export function isPushEndpoint(value: string) {
  try {
    const { protocol, hostname } = new URL(value);
    return protocol === "https:" && PUSH_HOSTS.test(hostname);
  } catch {
    return false;
  }
}

function vapidDetails() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
}

type Vapid = { publicKey: string; privateKey: string; subject: string };

type Admin = ReturnType<typeof createAdminClient>;

// O serviço de push responde 404 ou 410 quando a pessoa desinstalou o app ou revogou a
// permissão: a inscrição morreu e não volta, então sai da tabela.
const GONE = new Set([404, 410]);

async function deliver(admin: Admin, vapid: Vapid, target: PushTarget, payload: string) {
  const request = webpush.generateRequestDetails(
    { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
    payload,
    { vapidDetails: vapid, TTL: DAY_SECONDS },
  );

  const response = await fetch(request.endpoint, {
    method: request.method,
    headers: request.headers,
    body: request.body as BodyInit,
  });

  if (GONE.has(response.status)) {
    await admin.from("push_subscriptions").delete().eq("endpoint", target.endpoint);
    return false;
  }
  if (!response.ok) {
    console.error("push", response.status);
    return false;
  }
  return true;
}

// Nunca derruba quem chamou: a mensagem já foi gravada, e a notificação é só um aviso.
export async function notifyUser(userId: string, message: PushMessage) {
  const vapid = vapidDetails();
  if (!vapid) return;

  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("push_subscriptions")
      .select("endpoint, p256dh, auth")
      .eq("user_id", userId);

    if (error) {
      console.error("notifyUser", error);
      return;
    }

    const payload = JSON.stringify(message);
    await Promise.all((data ?? []).map((target) => deliver(admin, vapid, target, payload)));
  } catch (error) {
    console.error("notifyUser", error);
  }
}

/**
 * Manda a mesma notificação para muitos aparelhos e devolve quantos aceitaram.
 *
 * Em lotes e sequencial entre eles: a lista cresce com a base, e o que importa aqui não é
 * terminar rápido, é terminar. Uma falha isolada não para o resto — é a diferença entre
 * um aparelho sem a mensagem do dia e a base inteira sem ela.
 */
export async function notifyTargets(targets: PushTarget[], message: PushMessage) {
  const vapid = vapidDetails();
  if (!vapid) return 0;

  const admin = createAdminClient();
  const payload = JSON.stringify(message);
  let sent = 0;

  for (let start = 0; start < targets.length; start += BATCH_SIZE) {
    const batch = targets.slice(start, start + BATCH_SIZE);
    const results = await Promise.all(
      batch.map((target) =>
        deliver(admin, vapid, target, payload).catch((error) => {
          console.error("notifyTargets", error);
          return false;
        }),
      ),
    );
    sent += results.filter(Boolean).length;
  }

  return sent;
}
