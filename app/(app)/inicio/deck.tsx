"use client";

import {
  BadgeCheck,
  ChevronRight,
  ExternalLink,
  Heart,
  LoaderCircle,
  MapPin,
  RefreshCw,
  Star,
  Video,
  X,
} from "lucide-react";
import {
  animate,
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "motion/react";
import Link from "next/link";
import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type Ref,
} from "react";
import { HobbyTags } from "@/components/hobby-tags";
import { LoopVideo } from "@/components/loop-video";
import { ProSheet, type ProReason } from "@/components/pro-sheet";
import { SIGNED_URL_TTL_SECONDS } from "@/lib/config";
import { deckKey } from "@/lib/deck";
import type { AdCard, DeckCard, DeckItem, DeckLoad, SwipeAction, SwipeQuota } from "@/lib/types";
import { loadMoreCards, recordAdEvent, recordSwipe } from "./actions";
import { MatchOverlay, type MatchViewer } from "./match-overlay";

type CardHandle = { swipe: (action: SwipeAction, superLike?: boolean) => void };

const SWIPE_DISTANCE = 110;
const SWIPE_VELOCITY = 500;
const EXIT_DISTANCE = 640;
const STALE_AFTER_MS = (SIGNED_URL_TTL_SECONDS - 300) * 1000;

const cardClass = "absolute inset-0 overflow-hidden rounded-[2rem] bg-surface";

function CardPoster({ card }: { card: DeckCard }) {
  if (!card.posterUrl) {
    return <div className="absolute inset-0 bg-linear-to-b from-raised to-coral-deep/50" />;
  }
  return (
    <img
      src={card.posterUrl}
      alt=""
      draggable={false}
      className="absolute inset-0 size-full object-cover"
    />
  );
}

function BackCard({ item }: { item: DeckItem }) {
  return (
    <div className={`${cardClass} origin-top -translate-y-2.5 scale-[0.93] opacity-70`} aria-hidden>
      {item.kind === "ad" ? (
        <img src={item.imageUrl} alt="" className="absolute inset-0 size-full object-cover" />
      ) : (
        <CardPoster card={item} />
      )}
    </div>
  );
}

// A imagem sangra no card, e o card não tem proporção fixa: a altura depende do aparelho e
// das safe areas. Por isso o anúncio pede 1080x1800 com o essencial na faixa central.
function AdContent({ ad, onOpen }: { ad: AdCard; onOpen: () => void }) {
  // A exibição é única por anúncio/pessoa/dia no banco, então repetir a chamada é inofensivo.
  useEffect(() => {
    void recordAdEvent(ad.id, "impression");
  }, [ad.id]);

  return (
    <>
      <img
        src={ad.imageUrl}
        alt=""
        draggable={false}
        className="absolute inset-0 size-full object-cover"
      />

      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-3/5 bg-linear-to-t from-black/90 via-black/40 to-transparent" />

      <span className="absolute top-4 left-4 rounded-full bg-black/50 px-3 py-1 text-xs font-semibold text-white backdrop-blur">
        Patrocinado
      </span>

      <div className="absolute inset-x-0 bottom-0 flex items-end gap-3 px-5 pt-5 pb-12">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-3xl font-semibold text-white">{ad.title}</h2>
          <p className="mt-1 line-clamp-2 text-sm leading-snug text-white/85">{ad.description}</p>
        </div>
        {/* Âncora de verdade: o navegador abre sem passar pelo bloqueio de popup.
            O stopPropagation evita que arrastar a partir do botão vire clique. */}
        <a
          href={ad.targetUrl}
          target="_blank"
          rel="noopener noreferrer nofollow sponsored"
          aria-label={`Abrir ${ad.title}`}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => onOpen()}
          draggable={false}
          className="flex shrink-0 items-center gap-1 rounded-lg bg-white/15 p-3 text-white backdrop-blur transition hover:bg-white/25"
        >
          <b>Abrir</b>
          <ExternalLink className="size-4" aria-hidden />
        </a>
      </div>
    </>
  );
}

function PersonContent({ card }: { card: DeckCard }) {
  return (
    <>
      <CardPoster card={card} />
      {card.videoUrl && (
        <LoopVideo
          src={card.videoUrl}
          poster={card.posterUrl ?? undefined}
          className="pointer-events-none absolute inset-0 size-full object-cover"
        />
      )}

      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-3/5 bg-linear-to-t from-black/90 via-black/40 to-transparent" />

      {card.videoUrl && (
        <span className="absolute top-4 right-4 flex size-10 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur">
          <Video className="size-4" aria-label="Tem vídeo" />
        </span>
      )}

      {/* O super like só vale se quem recebeu souber. É este selo que avisa, inclusive no
          plano gratuito, onde a lista de curtidas fica fechada. */}
      {card.superLikedMe && (
        <span className="absolute top-4 left-4 flex items-center gap-1.5 rounded-full bg-coral px-3 py-1 text-xs font-semibold text-ink">
          <Star className="size-3.5 fill-current" aria-hidden />
          Deu super like em você
        </span>
      )}

      <div className="absolute inset-x-0 bottom-0 flex items-end gap-3 px-5 pt-5 pb-12">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 font-display text-3xl font-semibold text-white">
            <span className="truncate">{card.displayName}</span>
            {card.age && <span className="shrink-0 font-normal">{card.age}</span>}
            <BadgeCheck className="size-6 shrink-0 text-coral" aria-label="Perfil aprovado" />
          </h2>
          {card.place && (
            <p className="mt-0.5 flex items-center gap-1 text-sm text-white/80">
              <MapPin className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">{card.place}</span>
            </p>
          )}
          <div className="mt-1.5 flex flex-wrap gap-1.5 empty:hidden">
            {card.isPro && (
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold text-white backdrop-blur">
                Pro
              </span>
            )}
            <HobbyTags
              hobbies={card.hobbies}
              sameRegion={card.sameRegion}
              church={card.church}
              sameChurch={card.sameChurch}
            />
          </div>
          {card.bio && (
            <p className="mt-1.5 line-clamp-2 text-sm leading-snug text-white/80">{card.bio}</p>
          )}
        </div>
        {/* Sem isso, arrastar a partir do botão termina em clique no link. */}
        <Link
          href={`/perfil/${card.id}`}
          aria-label={`Ver perfil de ${card.displayName}`}
          onPointerDown={(event) => event.stopPropagation()}
          draggable={false}
          className="flex p-3 shrink-0 items-center justify-center rounded-lg bg-white/15 text-white backdrop-blur transition hover:bg-white/25"
        >
          <b>Ver</b>
          <ChevronRight className="size-5" aria-hidden />
        </Link>
      </div>
    </>
  );
}

function TopCard({
  item,
  ref,
  locked,
  onDecide,
  onOpenAd,
  onBlocked,
}: {
  item: DeckItem;
  ref: Ref<CardHandle>;
  // Sem saldo o arrasto é desligado: deixar o card sair para depois voltar sozinho parece
  // bug, e a pessoa não entende que bateu no limite.
  locked: boolean;
  onDecide: (action: SwipeAction, superLike: boolean) => void;
  onOpenAd: () => void;
  onBlocked: () => void;
}) {
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-240, 240], [-12, 12]);
  const likeOpacity = useTransform(x, [30, SWIPE_DISTANCE], [0, 1]);
  const passOpacity = useTransform(x, [-SWIPE_DISTANCE, -30], [1, 0]);
  const reducedMotion = useReducedMotion();
  const leaving = useRef(false);
  const dragged = useRef(false);

  const isAd = item.kind === "ad";

  function leave(action: SwipeAction, superLike = false) {
    if (leaving.current) return;
    leaving.current = true;

    // Curtir um anúncio abre o link, e isso tem de acontecer aqui, ainda dentro do gesto:
    // depois da animação o navegador trata o window.open como popup e bloqueia.
    if (isAd && action === "like") onOpenAd();

    if (reducedMotion) {
      onDecide(action, superLike);
      return;
    }

    const target = action === "like" ? EXIT_DISTANCE : -EXIT_DISTANCE;
    animate(x, target, { duration: 0.28 }).then(() => onDecide(action, superLike));
  }

  useImperativeHandle(ref, () => ({ swipe: leave }));

  return (
    <motion.article
      aria-label={
        isAd
          ? `Anúncio: ${item.title}`
          : `${item.displayName}${item.age ? `, ${item.age} anos` : ""}`
      }
      style={{ x, rotate }}
      drag={locked ? false : "x"}
      dragSnapToOrigin
      dragElastic={0.7}
      onPointerDown={() => {
        dragged.current = false;
      }}
      onDragStart={() => {
        dragged.current = true;
      }}
      onDragEnd={(_, { offset, velocity }) => {
        if (offset.x > SWIPE_DISTANCE || velocity.x > SWIPE_VELOCITY) leave("like");
        else if (offset.x < -SWIPE_DISTANCE || velocity.x < -SWIPE_VELOCITY) leave("pass");
      }}
      // Tocar na imagem do anúncio abre o link. O dragged separa o toque do arrasto.
      onClick={() => {
        if (isAd && !dragged.current) onOpenAd();
        else if (locked && !dragged.current) onBlocked();
      }}
      initial={{ scale: 0.95, y: -12 }}
      animate={{ scale: 1, y: 0 }}
      className={`${cardClass} cursor-grab active:cursor-grabbing`}
    >
      {item.kind === "ad" ? (
        <AdContent ad={item} onOpen={onOpenAd} />
      ) : (
        <PersonContent card={item} />
      )}

      <motion.span
        style={{ opacity: likeOpacity }}
        className="absolute top-8 left-6 -rotate-12 rounded-xl border-2 border-coral px-3 py-1 font-display text-2xl font-semibold text-coral"
        aria-hidden
      >
        {isAd ? "Abrir" : "Curtir"}
      </motion.span>
      <motion.span
        style={{ opacity: passOpacity }}
        className="absolute top-8 right-6 rotate-12 rounded-xl border-2 border-cream px-3 py-1 font-display text-2xl font-semibold text-cream"
        aria-hidden
      >
        Passar
      </motion.span>
    </motion.article>
  );
}

// Quando o deck acaba, o anúncio aparece aqui em vez de entrar na pilha: um card de anúncio
// sozinho faria o refill trazer o mesmo anúncio de novo, sem fim.
function SponsoredBlock({ ad, onOpen }: { ad: AdCard; onOpen: () => void }) {
  useEffect(() => {
    void recordAdEvent(ad.id, "impression");
  }, [ad.id]);

  return (
    <a
      href={ad.targetUrl}
      target="_blank"
      rel="noopener noreferrer nofollow sponsored"
      onClick={() => onOpen()}
      className="mt-6 block overflow-hidden rounded-3xl bg-raised text-left"
    >
      <img src={ad.imageUrl} alt="" className="aspect-[3/5] max-h-48 w-full object-cover" />
      <span className="block p-4">
        <span className="block text-xs font-semibold text-muted">Patrocinado</span>
        <span className="mt-1 block font-semibold text-cream">{ad.title}</span>
        <span className="mt-0.5 block line-clamp-2 text-sm text-muted">{ad.description}</span>
      </span>
    </a>
  );
}

export function Deck({
  initialItems,
  initialSpareAd,
  initialQuota,
  viewer,
}: {
  initialItems: DeckItem[];
  initialSpareAd: AdCard | null;
  initialQuota: SwipeQuota;
  viewer: MatchViewer;
}) {
  const [items, setItems] = useState(initialItems);
  const [spareAd, setSpareAd] = useState(initialSpareAd);
  const [match, setMatch] = useState<{ card: DeckCard; whatsapp: string | null } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [refilling, setRefilling] = useState(false);
  // O saldo chega do servidor e é atualizado por cada swipe: a tela nunca inventa um
  // número, só repete o último que o banco deu.
  const [quota, setQuota] = useState(initialQuota);
  const [proReason, setProReason] = useState<ProReason | null>(null);
  const topCard = useRef<CardHandle>(null);
  const pending = useRef(new Set<Promise<void>>());
  const loadedAt = useRef(0);

  useLayoutEffect(
    () => () => {
      setMatch(null);
      setNotice(null);
    },
    [],
  );

  async function saveSwipe(card: DeckCard, action: SwipeAction, superLike: boolean) {
    try {
      const result = await recordSwipe(card.id, action, superLike);
      if (!result.ok) throw new Error("Swipe recusado");
      setQuota(result.quota);

      // Quem decide o limite é o banco. Se ele recusou, a pessoa volta para o topo da
      // pilha: sem isto o card sumiria sem o swipe ter acontecido.
      if (result.status !== "ok") {
        setItems((rest) => [{ kind: "person", ...card }, ...rest]);
        setProReason(result.status === "super_limit" ? "superlikes" : "swipes");
        return;
      }

      if (result.match) setMatch({ card, whatsapp: result.whatsapp });
    } catch {
      setNotice("Não deu para salvar sua última escolha.");
    }
  }

  // Barra antes de a animação começar. O banco confere de novo, mas deixar o card sair
  // para voltar meio segundo depois parece defeito.
  function act(action: SwipeAction, superLike = false) {
    if (current?.kind === "person") {
      if (superLike && quota.supers_left <= 0) {
        setProReason("superlikes");
        return;
      }
      if (!superLike && quota.swipes_left !== null && quota.swipes_left <= 0) {
        setProReason("swipes");
        return;
      }
    }

    topCard.current?.swipe(action, superLike);
  }

  function openAd(ad: AdCard) {
    void recordAdEvent(ad.id, "click");

    const opened = window.open(ad.targetUrl, "_blank", "noopener,noreferrer");
    // Se o navegador barrar a aba nova, navega na mesma: aí não há bloqueio de popup.
    if (!opened) window.location.href = ad.targetUrl;
  }

  async function refill() {
    setRefilling(true);
    setNotice(null);
    // Sem esperar, quem acabou de passar poderia voltar antes de quem ainda não foi visto.
    await Promise.allSettled(pending.current);

    let fresh: DeckLoad | null = null;
    try {
      fresh = await loadMoreCards();
    } catch {
      // Tratado abaixo, junto com a resposta vazia do servidor.
    }

    setRefilling(false);
    if (fresh) {
      loadedAt.current = Date.now();
      setItems(fresh.items);
      setSpareAd(fresh.spareAd);
    } else {
      setNotice("Não deu para buscar mais pessoas.");
    }
  }

  const refreshIfStale = useEffectEvent(() => {
    if (document.visibilityState !== "visible") return;
    if (Date.now() - loadedAt.current > STALE_AFTER_MS) void refill();
  });

  // Os links das fotos vencem, e um PWA reaberto dias depois mostraria imagens quebradas.
  useEffect(() => {
    if (!loadedAt.current) loadedAt.current = Date.now();
    refreshIfStale();

    const onVisibilityChange = () => refreshIfStale();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, []);

  function decide(item: DeckItem, action: SwipeAction, superLike = false) {
    setNotice(null);

    // Anúncio não tem linha em profiles: o record_swipe recusaria o alvo.
    if (item.kind === "person") {
      const request: Promise<void> = saveSwipe(item, action, superLike).finally(() => {
        pending.current.delete(request);
      });
      pending.current.add(request);
    }

    const rest = items.filter((other) => deckKey(other) !== deckKey(item));
    setItems(rest);
    if (rest.length === 0) void refill();
  }

  const [current, next] = items;
  // Anúncio não entra no limite: ele não vira linha em `swipes`.
  const outOfSwipes =
    current?.kind === "person" && quota.swipes_left !== null && quota.swipes_left <= 0;

  return (
    <section aria-label="Pessoas" className="relative flex min-h-0 flex-1 flex-col px-4 pt-3">
      <div className="relative min-h-0 flex-1">
        {current ? (
          <>
            {next && <BackCard key={deckKey(next)} item={next} />}
            <TopCard
              key={deckKey(current)}
              ref={topCard}
              item={current}
              locked={outOfSwipes}
              onBlocked={() => setProReason("swipes")}
              onDecide={(action, superLike) => decide(current, action, superLike)}
              onOpenAd={() => {
                if (current.kind === "ad") openAd(current);
              }}
            />
          </>
        ) : (
          <div className="flex h-full flex-col items-center justify-center rounded-[2rem] bg-surface p-8 text-center">
            {refilling ? (
              <LoaderCircle className="size-6 animate-spin text-muted" aria-label="Carregando" />
            ) : (
              <>
                <h2 className="font-display text-2xl font-semibold">Por agora, é só</h2>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  Novas pessoas entram a cada aprovação. Volte daqui a pouco.
                </p>
                <button
                  type="button"
                  onClick={refill}
                  className="mt-5 flex h-10 items-center justify-center gap-2 rounded-full bg-raised px-4 text-sm font-semibold text-cream transition"
                >
                  <RefreshCw className="size-4" aria-hidden />
                  Atualizar
                </button>
                {spareAd && (
                  <SponsoredBlock ad={spareAd} onOpen={() => openAd(spareAd)} />
                )}
              </>
            )}
          </div>
        )}
      </div>

      {notice && (
        <p
          role="status"
          className="absolute inset-x-8 top-6 z-20 rounded-full bg-black/70 px-4 py-2 text-center text-xs text-cream backdrop-blur"
        >
          {notice}
        </p>
      )}

      {/* Fora do card: assim o foco não se perde quando o card troca. */}
      <div className="relative z-10 -mt-7 mb-3 flex flex-col items-center gap-2">
        <div className={`flex justify-center gap-3 ${current ? "" : "invisible"}`}>
          <button
            type="button"
            aria-label="Passar"
            onClick={() => act("pass")}
            className="flex h-14 w-18 items-center justify-center rounded-full bg-raised text-cream shadow-lg shadow-black/40 transition active:scale-95"
          >
            <X className="size-6" aria-hidden />
          </button>

          {/* Só para pessoas: super like em anúncio não existe. */}
          <button
            type="button"
            aria-label={`Super like${quota.supers_left > 0 ? ` (${quota.supers_left} restantes)` : " esgotado"}`}
            onClick={() => act("like", true)}
            disabled={current?.kind === "ad"}
            className="relative flex h-14 w-18 items-center justify-center rounded-full bg-raised text-coral shadow-lg shadow-black/40 transition active:scale-95 disabled:opacity-40"
          >
            <Star className="size-6 fill-current" aria-hidden />
            {quota.supers_left > 0 && (
              <span className="absolute -top-1 -right-1 flex size-5 items-center justify-center rounded-full bg-coral text-[0.65rem] font-bold text-ink tabular-nums">
                {quota.supers_left}
              </span>
            )}
          </button>

          <button
            type="button"
            aria-label="Curtir"
            onClick={() => act("like")}
            className="flex h-14 w-18 items-center justify-center rounded-full bg-coral text-ink shadow-lg shadow-black/40 transition active:scale-95"
          >
            <Heart className="size-6 fill-current" aria-hidden />
          </button>
        </div>

        {/* Só o free vê contador: para quem é Pro não há número nenhum a mostrar. */}
        {quota.swipes_left !== null && (
          <p className="text-xs text-muted" role="status">
            {quota.swipes_left > 0 ? (
              <>
                <span className="font-semibold text-cream tabular-nums">{quota.swipes_left}</span>{" "}
                {quota.swipes_left === 1 ? "swipe restante hoje" : "swipes restantes hoje"}
              </>
            ) : (
              <button
                type="button"
                onClick={() => setProReason("swipes")}
                className="font-semibold text-coral underline-offset-2 hover:underline"
              >
                Seus swipes de hoje acabaram
              </button>
            )}
          </p>
        )}
      </div>

      <ProSheet reason={proReason} onClose={() => setProReason(null)} />

      <AnimatePresence>
        {match && (
          <MatchOverlay
            card={match.card}
            whatsapp={match.whatsapp}
            viewer={viewer}
            onClose={() => setMatch(null)}
          />
        )}
      </AnimatePresence>
    </section>
  );
}
