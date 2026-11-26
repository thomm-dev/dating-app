import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import type { Viewport } from "next";
import { Heart, MessageCircle, PersonStanding, Quote, ShieldCheck, Sparkles } from "lucide-react";
import { Analytics } from "@/components/analytics";
import { SkyBackground } from "@/components/sky-background";
import { Wordmark } from "@/components/wordmark";
import { APP_NAME, THEME_COLOR } from "@/lib/config";
import { IMAGES, INTENTIONS, SAFETY, STEPS, STORIES } from "./landing/content";
import { RotatingHeadline } from "./landing/rotating-headline";
import { StickyCta } from "./landing/sticky-cta";
import { WaitlistButton, WaitlistProvider } from "./landing/waitlist";

// O resto do app é escuro; esta página é de céu. Sem sobrescrever aqui, a barra do
// navegador no Android continuaria preta em cima de uma página clara.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#9cc6ee" },
    { media: "(prefers-color-scheme: dark)", color: THEME_COLOR },
  ],
  viewportFit: "cover",
};

// A barra fixa do celular se esconde quando um destes dois está na tela.
const HERO_CTA_ID = "hero-cta";
const CLOSING_CTA_ID = "closing-cta";
const CTA_ANCHORS = [HERO_CTA_ID, CLOSING_CTA_ID];

const SHELL = "mx-auto w-full max-w-5xl px-5";
const CARD = "rounded-[2rem] border border-white/70 bg-white/70 shadow-xl shadow-sky-deep/5 backdrop-blur-sm";
const EYEBROW = "text-sm font-semibold tracking-wide text-sky-deep uppercase";

const PILLARS = [
  {
    icon: ShieldCheck,
    title: "Perfis aprovados um a um",
    text: "Ninguém entra sem propósito. Cada pedido passa pela nossa equipe e em minutos entra na comunidade.",
  },
  {
    icon: PersonStanding,
    title: "Conheça cristãos reais",
    text: "Conecte-se e veja pessoas que frequentam o mesmo espaço e que estão empolgadas para se conectar, congregar e se conhecerem melhor por Cristo.",
  },
  {
    icon: MessageCircle,
    title: "Converse no WhatsApp",
    text: "Participe da comunidade e entre no app, converse pelos canais que você já usa.",
  },
];

export default function LandingPage() {
  return (
    <WaitlistProvider>
      <Analytics />

      {/* `theme-light` troca o color-scheme: o app é escuro, esta página não. O `isolate`
          abre um contexto de empilhamento para o céu, que tem z-index negativo — por isso
          ele precisa estar DENTRO do main, e não ao lado: de fora, o fundo preto do body
          ficaria por cima dele. */}
      <main className="theme-light pt-safe isolate flex w-full flex-1 flex-col">
        <SkyBackground />

        <header className={`${SHELL} flex items-center justify-between py-5`}>
          <Wordmark className="text-ink" />
          <Link
            href="/entrar"
            className="rounded-full border border-sky-deep/20 bg-white/60 px-4 py-2 text-sm font-semibold text-sky-deep backdrop-blur transition-colors hover:bg-white"
          >
            Já Tenho conta, Entrar
          </Link>
        </header>

        {/* Herói ------------------------------------------------------------------ */}
        <section className={`${SHELL} flex flex-col justify-center py-10 sm:py-16`}>
          <div className="max-w-2xl">
            <p className={EYEBROW}>Para jovens cristãos</p>
            {/* Menor que o título antigo no celular: a frase mais longa do rodízio ocupa
                duas linhas, e o bloco reserva a altura dela para o botão não pular. */}
            <RotatingHeadline className="mt-4 font-display text-5xl leading-[1.06] font-semibold tracking-tight text-ink sm:text-5xl lg:text-6xl" />
            <p className="mt-5 max-w-md text-lg leading-relaxed text-ink/75">
              {APP_NAME} é um lugar para se conhecer com calma, intenção e propósito em Cristo Jesus. Participe de uma comunidade que busca o mesmo que você em primeiro lugar.
            </p>

            <div id={HERO_CTA_ID} className="mt-8 flex flex-col items-start gap-3">
              <WaitlistButton className="w-full sm:w-auto">Participar Hoje</WaitlistButton>
              <p className="text-sm text-ink/60 text-center font-bold flex justify-center w-full">
                Aprovação de perfil imediata ✅
              </p>
            </div>
          </div>

          <ul className="mt-12 grid gap-5 sm:grid-cols-3">
            {PILLARS.map(({ icon: Icon, title, text }) => (
              <li key={title} className={`${CARD} p-5`}>
                <Icon className="size-6 text-coral" aria-hidden />
                <h2 className="mt-3 font-semibold text-ink">{title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-ink/70">{text}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* Confiança -------------------------------------------------------------- */}
        <Split
          image={IMAGES.handsOnBible}
          alt="Duas mãos com alianças apoiadas sobre uma Bíblia aberta"
          eyebrow="Entrada por aprovação"
          title="Muito mais que um App."
          text="Participe de uma comunidade real com estudos, eventos e pessoas com propósito e conheça de fato quem está buscando algo sincero."
        />

        {/* Intenção ---------------------------------------------------------------- */}
        <section className={`${SHELL} py-14 sm:py-20`}>
          <div className={`${CARD} grid gap-8 overflow-hidden p-6 sm:p-10 lg:grid-cols-2 lg:items-center`}>
            <div>
              <p className={EYEBROW}>Mesma intenção</p>
              <h2 className="mt-3 font-display text-3xl leading-tight font-semibold text-ink sm:text-4xl">
                Todo mundo aqui quer a mesma coisa.
              </h2>
              <p className="mt-4 leading-relaxed text-ink/75">
                Cada perfil diz desde o começo o que procura. Você não perde semanas para descobrir
                que a outra pessoa nem estava no mesmo caminho.
              </p>
              <ul className="mt-6 flex flex-wrap gap-2">
                {INTENTIONS.map((intention) => (
                  <li
                    key={intention}
                    className="rounded-full bg-sky-deep/8 px-4 py-2 text-sm font-medium text-sky-deep"
                  >
                    {intention}
                  </li>
                ))}
              </ul>
            </div>
            <div className="relative aspect-4/3 overflow-hidden rounded-3xl lg:aspect-square">
              <Image
                src={IMAGES.walkingField}
                alt="Um casal caminhando de mãos dadas por um campo ao entardecer"
                fill
                sizes="(min-width: 1024px) 420px, calc(100vw - 4rem)"
                placeholder="blur"
                className="object-cover"
              />
            </div>
          </div>
        </section>

        {/* Histórias --------------------------------------------------------------- */}
        <section className={`${SHELL} py-14 sm:py-20`}>
          <p className={EYEBROW}>Histórias</p>
          <h2 className="mt-3 max-w-xl font-display text-3xl leading-tight font-semibold text-ink sm:text-4xl">
            Começou com um convite.
          </h2>

          {/* No celular é carrossel com encaixe, feito só com CSS: três cards empilhados
              empurrariam o resto da página para longe demais. */}
          <ul className="scrollbar-none mt-8 -mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 sm:mx-0 sm:grid sm:grid-cols-3 sm:px-0">
            {STORIES.map(({ photo, names, place, quote }) => (
              <li
                key={names}
                className={`${CARD} w-[78vw] max-w-[320px] shrink-0 snap-center overflow-hidden sm:w-auto sm:max-w-none`}
              >
                <div className="relative aspect-4/5">
                  <Image
                    src={photo}
                    alt={`${names}, casal que se conheceu no ${APP_NAME}`}
                    fill
                    sizes="(min-width: 640px) 320px, 78vw"
                    placeholder="blur"
                    className="object-cover"
                  />
                </div>
                <div className="p-5">
                  <Quote className="size-5 text-coral" aria-hidden />
                  <p className="mt-2 text-sm leading-relaxed text-ink/80">{quote}</p>
                  <p className="mt-4 font-semibold text-ink">{names}</p>
                  <p className="text-sm text-ink/60">{place}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* Como funciona ----------------------------------------------------------- */}
        <section className={`${SHELL} py-14 sm:py-20`}>
          <p className={EYEBROW}>Como funciona</p>
          <h2 className="mt-3 font-display text-3xl leading-tight font-semibold text-ink sm:text-4xl">
            Conecte-se com pessoas em apenas 3 passos.
          </h2>
          <ol className="mt-8 grid gap-5 sm:grid-cols-3">
            {STEPS.map(({ title, text }, index) => (
              <li key={title} className={`${CARD} p-6`}>
                <span className="flex size-9 items-center justify-center rounded-full bg-coral font-display text-lg font-semibold text-ink">
                  {index + 1}
                </span>
                <h3 className="mt-4 font-semibold text-ink">{title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-ink/70">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Segurança --------------------------------------------------------------- */}
        <section className={`${SHELL} py-14 sm:py-20`}>
          <div className={`${CARD} p-6 sm:p-10`}>
            <div className="flex items-center gap-3">
              <ShieldCheck className="size-7 text-sky-deep" aria-hidden />
              <h2 className="font-display text-2xl font-semibold text-ink sm:text-3xl">
                O que a gente garante
              </h2>
            </div>
            <ul className="mt-6 grid gap-3 sm:grid-cols-2">
              {SAFETY.map((item) => (
                <li key={item} className="flex items-start gap-3 text-ink/80">
                  <Sparkles className="mt-0.5 size-5 shrink-0 text-coral" aria-hidden />
                  <span className="text-sm leading-relaxed">{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Fechamento -------------------------------------------------------------- */}
        <section className={`${SHELL} py-14 text-center sm:py-24`}>
          <Heart className="mx-auto size-8 text-coral" aria-hidden />
          <h2 className="mx-auto mt-5 max-w-xl font-display text-[2.25rem] leading-[1.08] font-semibold tracking-tight text-ink sm:text-5xl">
            Venha buscar conosco!
          </h2>
          <p className="mx-auto mt-4 max-w-md leading-relaxed text-ink/75">
            Deixe seus dados e, se o seu perfil combinar com a comunidade, o convite chega no seu
            WhatsApp.
          </p>
          <div id={CLOSING_CTA_ID} className="mt-8">
            <WaitlistButton className="w-full sm:w-auto">Participar Hoje</WaitlistButton>
          </div>
        </section>

        <footer className="border-t border-sky-deep/10 bg-white/50 backdrop-blur-sm">
          {/* A barra fixa cobre o rodapé no celular: o respiro extra evita que o último
              link fique embaixo dela. */}
          <div className={`${SHELL} pb-safe py-8 text-sm text-ink/70`}>
            <Wordmark className="text-ink" />
            <p className="mt-3 max-w-md leading-relaxed">
              Um lugar para jovens cristãos se conhecerem com calma e intenção. Só para maiores de
              18 anos.
            </p>
            <p className="mt-6 pb-20 sm:pb-0">© {APP_NAME}</p>
          </div>
        </footer>
      </main>

      <StickyCta anchors={CTA_ANCHORS} />
    </WaitlistProvider>
  );
}

function Split({
  image,
  alt,
  eyebrow,
  title,
  text,
  reverse = false,
}: {
  image: StaticImageData;
  alt: string;
  eyebrow: string;
  title: string;
  text: string;
  reverse?: boolean;
}) {
  return (
    <section className={`${SHELL} py-14 sm:py-20`}>
      <div className="grid items-center gap-8 lg:grid-cols-2 lg:gap-14">
        <div className={`relative aspect-4/3 overflow-hidden rounded-[2rem] shadow-xl shadow-sky-deep/10 lg:aspect-4/5 ${reverse ? "lg:order-2" : ""}`}>
          <Image
            src={image}
            alt={alt}
            fill
            sizes="(min-width: 1024px) 460px, calc(100vw - 2.5rem)"
            placeholder="blur"
            className="object-cover"
          />
        </div>
        <div>
          <p className={EYEBROW}>{eyebrow}</p>
          <h2 className="mt-3 font-display text-3xl leading-tight font-semibold text-ink sm:text-4xl">
            {title}
          </h2>
          <p className="mt-4 max-w-md leading-relaxed text-ink/75">{text}</p>
          <WaitlistButton variant="quiet" className="mt-7 w-full sm:w-auto">
            Participar Hoje
          </WaitlistButton>
        </div>
      </div>
    </section>
  );
}
