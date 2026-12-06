"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { APP_NAME, MEDIA_BUCKET, STORY_TTL_HOURS } from "@/lib/config";
import { loadDeckItems } from "@/lib/deck-server";
import { requireMember } from "@/lib/dal";
import { emailLayout, sendEmailToUser } from "@/lib/email";
import { signPaths } from "@/lib/media";
import { notifyUser } from "@/lib/push";
import { rewardLink } from "@/lib/rewards";
import { siteOrigin } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type {
  CheckInResult,
  DeckLoad,
  SpinResult,
  StoryAudienceMember,
  StoryAudienceRow,
  StoryMediaType,
  SwipeAction,
  SwipeQuota,
  SwipeStatus,
} from "@/lib/types";

// `status` conta por que o swipe não valeu, e `quota` é o saldo depois dele. Sem os dois a
// tela teria que adivinhar quando mostrar o Pro, ou perguntar o saldo numa segunda volta.
export type SwipeResult =
  | {
      ok: true;
      status: SwipeStatus;
      match: boolean;
      whatsapp: string | null;
      quota: SwipeQuota;
    }
  | { ok: false };

// O que `record_swipe` devolve no jsonb.
type SwipeRow = {
  status: SwipeStatus;
  match: boolean;
  // Se esta curtida é nova. Curtir de novo quem já estava curtido devolve false, e é o que
  // impede avisar a mesma pessoa duas vezes.
  liked_now: boolean;
  pro: boolean;
  swipes_left: number | null;
  supers_left: number;
  supers_bonus: number;
};

export type StoryResult = { ok: true } | { ok: false; message: string };

const swipeSchema = z.object({
  targetId: z.uuid(),
  action: z.enum(["like", "pass"]),
  superLike: z.boolean(),
});

const storySchema = z.object({
  path: z.string().min(1),
  type: z.enum(["image", "video"]),
});

const storyIdSchema = z.uuid();

const adEventSchema = z.object({
  adId: z.uuid(),
  kind: z.enum(["impression", "click"]),
});

const STORY_FAILED = "Não deu para postar. Tente de novo.";

// O post_story devolve estes códigos em error.message.
const STORY_ERRORS: Record<string, string> = {
  foreign_media: "Não reconhecemos esse arquivo. Envie de novo.",
};

export async function markAppInstalled() {
  const { user } = await requireMember();
  const { error } = await createAdminClient()
    .from("profiles")
    .update({ app_installed_at: new Date().toISOString() })
    .eq("id", user.id)
    .is("app_installed_at", null);

  if (error) console.error("markAppInstalled", error);
}

// Sem requireMember: a RPC já exige sessão e perfil completo, e o swipe precisa ser rápido.
// O limite diário também é dela: conferir aqui não adiantaria, porque o token da pessoa
// alcança a API do banco direto.
export async function recordSwipe(
  targetId: string,
  action: SwipeAction,
  superLike = false,
): Promise<SwipeResult> {
  const parsed = swipeSchema.safeParse({ targetId, action, superLike });
  if (!parsed.success) return { ok: false };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("record_swipe", {
    p_target: parsed.data.targetId,
    p_action: parsed.data.action,
    p_super: parsed.data.superLike,
  });

  if (error) {
    console.error("recordSwipe", error);
    return { ok: false };
  }

  const row = data as SwipeRow;
  const quota: SwipeQuota = {
    pro: row.pro,
    swipes_left: row.swipes_left,
    supers_left: row.supers_left,
    supers_bonus: row.supers_bonus ?? 0,
  };

  // Limite estourado: o swipe nem foi gravado, e a tela decide o que mostrar pelo status.
  if (row.status !== "ok") {
    return { ok: true, status: row.status, match: false, whatsapp: null, quota };
  }

  // Curtida sem match. Avisa quem recebeu, que até aqui só descobria abrindo a tela "Quem
  // te curtiu" — e quem não passava por lá não ficava sabendo de nada.
  //
  // Sem o nome de quem curtiu, de propósito: no plano gratuito é justamente o que a
  // assinatura vende, e nome em tela de bloqueio é lido por quem estiver por perto. O
  // nome fica a um toque, na tela que a notificação abre.
  //
  // `liked_now` é o que impede a repetição: a action é alcançável por POST direto, e sem
  // ele dez chamadas no mesmo alvo virariam dez notificações.
  if (!row.match) {
    if (row.liked_now) {
      after(() =>
        notifyUser(
          parsed.data.targetId,
          parsed.data.superLike
            ? {
                title: APP_NAME,
                body: "Você recebeu um super like! Veja quem foi.",
                url: "/curtidas",
                // Tag própria: um super like não pode ser substituído no aparelho pelo
                // aviso de uma curtida comum que chegar depois.
                tag: "super-like",
              }
            : {
                title: APP_NAME,
                body: "Alguém curtiu o seu perfil.",
                url: "/curtidas",
                tag: "curtida",
              },
        ),
      );
    }
    return { ok: true, status: row.status, match: false, whatsapp: null, quota };
  }

  const origin = await siteOrigin();

  after(() =>
    Promise.all([
      notifyUser(parsed.data.targetId, {
        title: APP_NAME,
        body: "Você tem um novo match!",
        url: "/matches",
        tag: "match",
      }),
      sendEmailToUser(parsed.data.targetId, {
        subject: "Você tem um novo match",
        text: `Você tem um novo match no ${APP_NAME}. Abra o app para conhecer essa pessoa.`,
        html: emailLayout({
          preheader: "Você tem um novo match no Ágape.",
          title: "Novo match",
          paragraphs: [`Você tem um novo match no ${APP_NAME}.`, "Abra o app para conhecer essa pessoa."],
          button: { label: "Ver meu match", url: `${origin}/matches` },
        }),
      }),
    ]),
  );

  // A RLS só devolve o número para quem é Pro: para os outros, vem nulo.
  const { data: contact } = await supabase
    .from("profile_contacts")
    .select("whatsapp")
    .eq("user_id", parsed.data.targetId)
    .maybeSingle();

  return { ok: true, status: "ok", match: true, whatsapp: contact?.whatsapp ?? null, quota };
}

/**
 * Conta o login do dia e devolve a sequência. Idempotente: o banco ignora a segunda
 * chamada no mesmo dia, então a tela pode chamar sempre que abrir, sem guardar nada.
 */
export async function checkIn(): Promise<CheckInResult | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("check_in");

  if (error) {
    console.error("checkIn", error);
    return null;
  }

  return data as CheckInResult;
}

/**
 * Gira a roleta. O prêmio é sorteado no banco; aqui só volta pronto para a animação parar
 * no lugar certo.
 */
export async function spinWheel(): Promise<SpinResult | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("spin_wheel");

  if (error) {
    console.error("spinWheel", error);
    return null;
  }

  const result = data as SpinResult;
  // O link só viaja junto com o prêmio que acabou de sair.
  return result.prize ? { ...result, link: rewardLink(result.prize, result.edition) } : result;
}

// O refill passa pelo mesmo caminho da primeira tela: sem isso, o deck pararia de
// mostrar anúncio depois da primeira recarga.
export async function loadMoreCards(): Promise<DeckLoad | null> {
  const { profile } = await requireMember();
  const supabase = await createClient();
  return loadDeckItems(supabase, profile);
}

// Quem posta limpa os próprios stories vencidos, para eles não ocuparem o Storage para sempre.
async function removeExpiredStories(userId: string) {
  const admin = createAdminClient();
  const cutoff = new Date(Date.now() - STORY_TTL_HOURS * 60 * 60 * 1000).toISOString();

  const { data, error } = await admin
    .from("stories")
    .delete()
    .eq("user_id", userId)
    .lt("created_at", cutoff)
    .select("media_path");

  if (error) {
    console.error("removeExpiredStories", error);
    return;
  }

  if (data.length > 0) {
    await admin.storage.from(MEDIA_BUCKET).remove(data.map(({ media_path }) => media_path));
  }
}

export async function publishStory(path: string, type: StoryMediaType): Promise<StoryResult> {
  const { user } = await requireMember();

  const parsed = storySchema.safeParse({ path, type });
  if (!parsed.success) return { ok: false, message: STORY_FAILED };

  const supabase = await createClient();
  const { error } = await supabase.rpc("post_story", {
    p_media_path: parsed.data.path,
    p_media_type: parsed.data.type,
  });

  if (error) {
    // O arquivo já subiu: sem o story, ele ficaria sem uso no Storage.
    await supabase.storage.from(MEDIA_BUCKET).remove([parsed.data.path]);

    const message = STORY_ERRORS[error.message];
    if (!message) console.error("publishStory", error);
    return { ok: false, message: message ?? STORY_FAILED };
  }

  await removeExpiredStories(user.id);
  revalidatePath("/inicio");
  return { ok: true };
}

export async function markStoryViewed(storyId: string) {
  const parsed = storyIdSchema.safeParse(storyId);
  if (!parsed.success) return;

  const supabase = await createClient();
  const { error } = await supabase.rpc("view_story", { p_story: parsed.data });
  if (error) console.error("markStoryViewed", error);
}

// Devolve o estado depois do toque, ou null se não deu para salvar.
export async function toggleStoryLike(storyId: string): Promise<boolean | null> {
  const parsed = storyIdSchema.safeParse(storyId);
  if (!parsed.success) return null;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("toggle_story_like", { p_story: parsed.data });

  if (error) {
    console.error("toggleStoryLike", error);
    return null;
  }

  return data === true;
}

// A RPC só devolve linhas para o dono do story.
export async function loadStoryAudience(storyId: string): Promise<StoryAudienceMember[] | null> {
  const parsed = storyIdSchema.safeParse(storyId);
  if (!parsed.success) return null;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("story_audience", { p_story: parsed.data });

  if (error) {
    console.error("loadStoryAudience", error);
    return null;
  }

  const rows = data as StoryAudienceRow[];
  const urls = await signPaths(rows.map((row) => row.photo_path));

  return rows.map((row) => ({
    id: row.user_id,
    label: row.nickname ?? "",
    photoUrl: row.photo_path ? (urls[row.photo_path] ?? null) : null,
    liked: row.liked,
  }));
}

// Métrica de anúncio. Falha aqui não pode atrapalhar quem está usando o deck, então o erro
// só vai para o log: a exibição repetida no mesmo dia já é descartada pelo banco.
export async function recordAdEvent(adId: string, kind: "impression" | "click") {
  const parsed = adEventSchema.safeParse({ adId, kind });
  if (!parsed.success) return;

  const supabase = await createClient();
  const { error } = await supabase.rpc("record_ad_event", {
    p_ad: parsed.data.adId,
    p_kind: parsed.data.kind,
  });

  if (error) console.error("recordAdEvent", error);
}
