import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { after, connection } from "next/server";
import { APP_NAME, INVITE_TTL_DAYS } from "@/lib/config";
import { emailLayout, sendEmail } from "@/lib/email";
import { siteOrigin } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";

const DAY_MS = 24 * 60 * 60 * 1000;

export function hashInviteToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

// Só o hash vai para o banco: um vazamento da tabela não entrega convites válidos.
export function createInvite() {
  const token = randomBytes(32).toString("base64url");
  return {
    token,
    hash: hashInviteToken(token),
    expiresAt: new Date(Date.now() + INVITE_TTL_DAYS * DAY_MS).toISOString(),
  };
}

export async function findActiveInvite(token: string) {
  // A validade depende da hora atual: isso nunca pode entrar no prerender.
  await connection();

  const { data, error } = await createAdminClient()
    .from("waitlist")
    // `lead_id` vem junto porque a tela da senha mostra o grupo do WhatsApp da faixa de
    // idade da pessoa, e a idade só existe na linha do lead da /lp.
    .select("name, email, lead_id")
    .eq("invite_token_hash", hashInviteToken(token))
    .eq("status", "approved")
    .gt("invite_expires_at", new Date().toISOString())
    .maybeSingle();

  if (error) {
    console.error("findActiveInvite", error);
    return null;
  }
  return data;
}

/**
 * Gera um convite novo para uma linha da lista de espera e manda o e-mail.
 *
 * Um lugar só porque agora há dois caminhos até aqui: o cadastro da landing, que emite na
 * hora, e o botão do admin, que reemite quando o e-mail não chegou. O hash anterior deixa
 * de valer nos dois casos.
 *
 * Nunca mexe em quem já está `activated` nem em quem foi recusado: a primeira tem conta e
 * senha, e um convite novo seria um caminho para criar uma segunda conta com o mesmo
 * e-mail; a segunda foi tirada pela equipe, e reemitir devolveria o acesso sem ninguém
 * decidir isso. Para devolver, o caminho é desbloquear no painel.
 */
export async function issueInvite(entryId: string): Promise<{ url: string } | null> {
  const invite = createInvite();

  const { data, error } = await createAdminClient()
    .from("waitlist")
    .update({
      status: "approved",
      invite_token_hash: invite.hash,
      invite_expires_at: invite.expiresAt,
      approved_at: new Date().toISOString(),
    })
    .eq("id", entryId)
    .not("status", "in", "(activated,rejected)")
    .select("id, name, email")
    .maybeSingle();

  if (error || !data) {
    if (error) console.error("issueInvite", error);
    return null;
  }

  const url = `${await siteOrigin()}/convite/${invite.token}`;

  // Fora do caminho da resposta: e-mail fora do ar não pode derrubar um cadastro, e o
  // admin sempre consegue reemitir o link.
  after(() =>
    sendEmail(data.email, {
      subject: `Crie a sua senha do ${APP_NAME}`,
      text: `Falta pouco, ${data.name.split(" ")[0]}. Crie a sua senha por este link: ${url}`,
      html: emailLayout({
        preheader: `Crie a sua senha para entrar no ${APP_NAME}.`,
        title: "Falta só criar a sua senha",
        paragraphs: [
          `Seu cadastro no ${APP_NAME} foi recebido.`,
          // O e-mail virou a segunda chance, e não o caminho: a tela da senha abre logo
          // depois do cadastro. Quem está lendo isto é quem fechou a aba antes de
          // terminar, e o texto fala com essa pessoa.
          "Se você fechou a página antes de terminar, este link te leva de volta.",
        ],
        button: { label: "Criar minha senha", url },
      }),
    }),
  );

  return { url };
}

/**
 * Quem já tem conta e se cadastra de novo não recebe convite — receberia um caminho para
 * criar uma segunda conta com o mesmo e-mail.
 *
 * A tela também avisa, desde que a senha passou a ser criada na hora. O e-mail continua
 * porque é o único que chega a quem não está na frente da tela: se o cadastro repetido não
 * foi a própria pessoa, é por aqui que ela sabe.
 */
export function sendAlreadyRegisteredEmail(email: string, origin: string) {
  const url = `${origin}/entrar`;
  after(() =>
    sendEmail(email, {
      subject: `Você já tem conta no ${APP_NAME}`,
      text: `Esse e-mail já tem conta no ${APP_NAME}. Entre por aqui: ${url}`,
      html: emailLayout({
        preheader: "Esse e-mail já tem conta.",
        title: "Você já tem conta",
        paragraphs: [
          `Recebemos um cadastro com este e-mail, mas ele já tem conta no ${APP_NAME}.`,
          "Use a sua senha para entrar. Se não lembra dela, use o “Esqueci minha senha” na tela de login.",
        ],
        button: { label: "Entrar", url },
      }),
    }),
  );
}
