"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/dal";
import { issueInvite } from "@/lib/invite";
import { createAdminClient } from "@/lib/supabase/admin";

export type AdminResult = { ok: true; inviteUrl?: string } | { ok: false; message: string };

const idSchema = z.uuid();

const FAILED: AdminResult = { ok: false, message: "Não deu para salvar. Tente de novo." };

// Não aprova mais nada: o cadastro já sai aprovado. Continua existindo para reemitir o
// link de quem não recebeu ou deixou vencer. O hash anterior deixa de valer.
export async function resendInvite(id: string): Promise<AdminResult> {
  await requireAdmin();

  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return FAILED;

  const invite = await issueInvite(parsed.data);
  if (!invite) return FAILED;

  revalidatePath("/admin/usuarios");
  return { ok: true, inviteUrl: invite.url };
}

/**
 * Tira ou devolve o acesso de alguém. Sem a fila de aprovação, é a única forma de lidar
 * com perfil falso ou abusivo.
 *
 * Bloqueia, não apaga: `profiles.blocked_at` derruba `public.is_member()`, e com ela as
 * políticas de RLS do app inteiro. Conversas, matches e denúncias continuam no banco —
 * apagar a conta levaria tudo junto e não daria para voltar atrás.
 *
 * Quem ainda não criou conta não tem perfil para bloquear: aí vale recusar a linha da
 * lista de espera, que também invalida o convite em aberto.
 */
export async function setBlocked(entryId: string, blocked: boolean): Promise<AdminResult> {
  await requireAdmin();

  const parsed = idSchema.safeParse(entryId);
  if (!parsed.success) return FAILED;

  const admin = createAdminClient();
  const { data: entry, error: readError } = await admin
    .from("waitlist")
    .select("id, status, user_id")
    .eq("id", parsed.data)
    .maybeSingle();

  if (readError || !entry) {
    if (readError) console.error("setBlocked read", readError);
    return FAILED;
  }

  if (entry.user_id) {
    const { error } = await admin
      .from("profiles")
      .update({ blocked_at: blocked ? new Date().toISOString() : null })
      .eq("id", entry.user_id);
    if (error) {
      console.error("setBlocked profile", error);
      return FAILED;
    }
  }

  // Sem conta ainda: recusar a linha é o que impede o convite aberto de ser usado.
  if (!entry.user_id) {
    const { error } = await admin
      .from("waitlist")
      .update(
        blocked
          ? { status: "rejected", invite_token_hash: null, invite_expires_at: null }
          : { status: "pending" },
      )
      .eq("id", parsed.data);
    if (error) {
      console.error("setBlocked waitlist", error);
      return FAILED;
    }
  }

  revalidatePath("/admin/usuarios");
  return { ok: true };
}

// O admin nasce sem perfil. Com a linha criada, ele passa pelo mesmo onboarding de todo mundo.
export async function enterApp() {
  const { user } = await requireAdmin();

  const { error } = await createAdminClient()
    .from("profiles")
    .upsert(
      { id: user.id, name: user.email?.split("@")[0] ?? "Admin" },
      { onConflict: "id", ignoreDuplicates: true },
    );
  if (error) throw error;

  redirect("/inicio");
}

// Libera o Pro sem cobrança, para demonstrações.
export async function setPro(userId: string, isPro: boolean): Promise<AdminResult> {
  await requireAdmin();

  const parsed = idSchema.safeParse(userId);
  if (!parsed.success) return FAILED;

  const { error } = await createAdminClient()
    .from("profiles")
    .update({ is_pro: isPro })
    .eq("id", parsed.data);

  if (error) {
    console.error("setPro", error);
    return FAILED;
  }

  revalidatePath("/admin/usuarios");
  return { ok: true };
}

/**
 * Bloqueia ou devolve o acesso a partir do id do perfil.
 *
 * O `setBlocked` acima parte da linha da lista de espera, que é o que a tela de usuários
 * tem em mão. A fila de denúncias não tem essa linha: ela conhece a pessoa denunciada pelo
 * id do perfil, e procurar a lista de espera a partir dele falharia justamente em quem
 * entrou por outro caminho (o admin, as contas de demonstração).
 */
export async function blockProfile(userId: string, blocked: boolean): Promise<AdminResult> {
  await requireAdmin();

  const parsed = idSchema.safeParse(userId);
  if (!parsed.success) return FAILED;

  const { error } = await createAdminClient()
    .from("profiles")
    .update({ blocked_at: blocked ? new Date().toISOString() : null })
    .eq("id", parsed.data);

  if (error) {
    console.error("blockProfile", error);
    return FAILED;
  }

  revalidatePath("/admin/denuncias");
  revalidatePath("/admin/usuarios");
  return { ok: true };
}

// Tira da fila sem apagar: a denúncia continua no histórico de quem foi denunciado, que é
// o número que decide o próximo caso.
export async function resolveReport(id: string, resolved: boolean): Promise<AdminResult> {
  return markResolved("profile_reports", id, resolved);
}

export async function resolveBug(id: string, resolved: boolean): Promise<AdminResult> {
  return markResolved("bug_reports", id, resolved);
}

async function markResolved(
  table: "profile_reports" | "bug_reports",
  id: string,
  resolved: boolean,
): Promise<AdminResult> {
  await requireAdmin();

  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return FAILED;

  const { error } = await createAdminClient()
    .from(table)
    .update({ resolved_at: resolved ? new Date().toISOString() : null })
    .eq("id", parsed.data);

  if (error) {
    console.error(`markResolved ${table}`, error);
    return FAILED;
  }

  revalidatePath("/admin/denuncias");
  return { ok: true };
}
