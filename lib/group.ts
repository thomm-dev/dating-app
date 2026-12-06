import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { groupUrlForAge } from "@/lib/whatsapp";

/**
 * O grupo do WhatsApp certo para um lead da /lp — quando dá para saber qual é.
 *
 * São dois, um por faixa de idade, e a idade só é perguntada na /lp: ela está na linha do
 * lead que o navegador carregou até o cadastro. Quem chegou direto na landing nunca teve
 * lead, e aí não sai link nenhum — pôr alguém no grupo da faixa errada é pior do que não
 * dar o convite, e ninguém desfaz isso depois que a pessoa já entrou.
 *
 * Saiu da action do cadastro e virou peça própria quando o link passou a ser mostrado na
 * tela de criar senha: agora quem pergunta é a página do convite, que conhece o lead pelo
 * token, e não mais o formulário.
 */
export async function groupUrlForLead(leadId: string | null): Promise<string | undefined> {
  if (!leadId) return undefined;

  const { data, error } = await createAdminClient()
    .from("lp_leads")
    .select("age")
    .eq("lead_id", leadId)
    .maybeSingle();

  // Falha de leitura não derruba nada: o que se perde é o link do grupo.
  if (error) {
    console.error("groupUrlForLead", error);
    return undefined;
  }

  // `data` vazio é normal: o id vem do `localStorage`, que pode guardar um lead de uma
  // limpeza de tabela atrás ou de outro ambiente.
  return groupUrlForAge(data?.age);
}
