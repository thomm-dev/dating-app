import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import type { User } from "@supabase/supabase-js";
import { supabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";

export type Viewer = {
  user: User;
  profile: Profile | null;
  isAdmin: boolean;
};

export type Member = Viewer & { profile: Profile };

export const getSessionUser = cache(async (): Promise<User | null> => {
  // Sem isso, um build sem env congelaria o redirect das páginas protegidas.
  await connection();
  if (!supabaseEnv()) return null;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user ?? null;
});

export const getViewer = cache(async (): Promise<Viewer | null> => {
  const user = await getSessionUser();
  if (!user) return null;

  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();

  return {
    user,
    profile: withProStatus(data as Profile | null),
    isAdmin: user.app_metadata?.role === "admin",
  };
});

/**
 * O Pro é pré-pago e vence sozinho, mas `profiles.is_pro` continua true até alguém limpar
 * (`public.expire_pro()`). Quem lê o perfil pelo app não pode depender dessa limpeza: aqui
 * o booleano já chega corrigido, e todo `profile.is_pro` espalhado pelas telas acerta sem
 * precisar saber que existe validade.
 *
 * Não escreve nada: o acesso a dados já está protegido no banco por `public.is_pro()`,
 * que confere a validade dentro das políticas de RLS.
 */
function withProStatus(profile: Profile | null): Profile | null {
  if (!profile?.is_pro || !profile.pro_until) return profile;
  if (Date.parse(profile.pro_until) > Date.now()) return profile;
  return { ...profile, is_pro: false };
}

// Tem conta e perfil, mas o perfil pode estar incompleto.
export async function requireUser(): Promise<Member> {
  const viewer = await getViewer();
  if (!viewer) redirect("/entrar");
  if (!viewer.profile) redirect(viewer.isAdmin ? "/admin" : "/entrar?erro=sem-acesso");
  // A RLS já nega os dados de quem está bloqueado; sem isto a pessoa ficaria navegando
  // por telas vazias sem entender o motivo.
  if (viewer.profile.blocked_at) redirect("/entrar?erro=bloqueado");
  return viewer as Member;
}

// Perfil completo: é o que libera a home.
export async function requireMember(): Promise<Member> {
  const viewer = await requireUser();
  if (!viewer.profile.onboarded_at) redirect("/perfil/editar");
  return viewer;
}

/**
 * Telas que são só de quem assina (hoje, Eventos). O banco já recusa os dados a quem não
 * é Pro — isto evita a tela vazia e manda a pessoa para a oferta.
 *
 * Lê `profile.is_pro` já corrigido por `withProStatus`: quem venceu cai aqui também.
 */
export async function requirePro(): Promise<Member> {
  const viewer = await requireMember();
  if (!viewer.profile.is_pro) redirect("/pro");
  return viewer;
}

export async function requireAdmin(): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect("/entrar");
  if (!viewer.isAdmin) redirect("/inicio");
  return viewer;
}
