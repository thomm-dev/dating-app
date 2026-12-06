import "server-only";

import { after } from "next/server";
import { APP_NAME } from "@/lib/config";
import { emailLayout, sendEmail } from "@/lib/email";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Manda o link de recuperação de senha.
 *
 * O link é gerado aqui, com a service role, e o e-mail sai pelo Resend — e não pelo
 * `resetPasswordForEmail`, que faria o Supabase mandar o e-mail dele. São duas razões:
 * o SMTP padrão do Supabase limita a poucos envios por hora, o que numa noite de
 * divulgação trava justamente quem está tentando entrar, e o template sairia fora da
 * marca, com outro remetente — e e-mail de senha com cara de estranho é e-mail que ninguém
 * clica.
 *
 * O caminho do link é nosso (`/nova-senha`), não o do Supabase: assim a pessoa cai numa
 * tela do app, e quem troca a senha é o nosso formulário.
 *
 * Nunca diz se o e-mail existe. Quem chama responde a mesma coisa nos dois casos: numa
 * base de app de relacionamento, confirmar que um endereço tem conta já é contar algo
 * sobre a pessoa que ela não escolheu contar.
 */
export async function sendRecoveryLink(email: string, origin: string) {
  const { data, error } = await createAdminClient().auth.admin.generateLink({
    type: "recovery",
    email,
  });

  // Erro aqui é quase sempre "esse e-mail não tem conta". Fica no log e morre aqui.
  if (error || !data.properties.hashed_token) {
    if (error && error.code !== "user_not_found") console.error("sendRecoveryLink", error);
    return;
  }

  const url = `${origin}/nova-senha?token=${encodeURIComponent(data.properties.hashed_token)}`;

  // Fora do caminho da resposta: e-mail fora do ar não pode fazer a tela de recuperação
  // devolver erro, porque a resposta dela é a mesma de propósito.
  after(() =>
    sendEmail(email, {
      subject: `Crie uma nova senha do ${APP_NAME}`,
      text: `Para criar uma nova senha do ${APP_NAME}, abra este link: ${url}`,
      html: emailLayout({
        preheader: `Link para criar uma nova senha do ${APP_NAME}.`,
        title: "Crie uma nova senha",
        paragraphs: [
          `Alguém pediu uma nova senha para esta conta do ${APP_NAME}.`,
          "Se foi você, use o botão abaixo. O link vale por pouco tempo e só pode ser usado uma vez.",
          "Se não foi você, ignore este e-mail: a sua senha continua a mesma.",
        ],
        button: { label: "Criar nova senha", url },
      }),
    }),
  );
}
