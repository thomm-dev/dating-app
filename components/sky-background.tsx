import { getImageProps } from "next/image";
import skyLandscape from "@/public/backgrounds/clean-background-sky.jpg";
import skyPortrait from "@/public/backgrounds/field-portrait.jpg";

// Direção de arte, não responsividade: o céu original é 16:9 e, numa tela em pé, cobri-la
// custaria quase 4x de ampliação. `scripts/make-landing-bg.ts` gera o recorte 3:5.
//
// Duas tags <Image> não resolveriam: `display:none` não impede o download, e a página pagaria
// as duas. O <picture> deixa o navegador escolher uma só. Em troca, `getImageProps` não
// aceita `placeholder="blur"` — por isso a cor de céu fica na div, segurando o espaço até a
// imagem chegar.
const SKY_FALLBACK = "#9cc6ee";
const BREAKPOINT = 640; // `sm` do Tailwind.

export function SkyBackground() {
  const common = { alt: "", sizes: "100vw", quality: 60 } as const;

  const {
    props: { srcSet: landscape },
  } = getImageProps({ ...common, src: skyLandscape, width: 1792, height: 1008 });

  const {
    props: { srcSet: portrait, ...rest },
  } = getImageProps({ ...common, src: skyPortrait, width: 1200, height: 2000 });

  return (
    // Camada fixa, como a do app: no fluxo da página o céu esticaria com o conteúdo.
    // O `main` da landing precisa de `isolate`, senão o fundo do body cobre o z-index negativo.
    <div
      aria-hidden
      className="fixed inset-0 -z-10 overflow-hidden"
      style={{ backgroundColor: SKY_FALLBACK }}
    >
      <picture>
        <source media={`(min-width: ${BREAKPOINT}px)`} srcSet={landscape} />
        <source srcSet={portrait} />
        {/* Absoluto, e não `size-full`: <picture> é inline e não tem altura própria, então
            uma altura em porcentagem no <img> viraria `auto` e a imagem encolheria. */}
        <img
          {...rest}
          // Repetido apesar do spread: a regra de acessibilidade do lint não enxerga
          // dentro de `rest`, e um alt que some não pode depender de ninguém lembrar.
          alt=""
          loading="eager"
          fetchPriority="high"
          className="absolute inset-0 size-full object-cover object-top"
        />
      </picture>

      {/* O véu. O céu sozinho não dá contraste para texto quase preto: onde passava nuvem
          branca o texto sumia, e onde passava azul forte ele brigava. Denso e quase parelho
          de cima a baixo, de propósito — o céu vira atmosfera, e cada parágrafo cai sempre
          sobre o mesmo tom, não importa em que altura da página ele esteja. */}
      <div className="absolute inset-0 bg-linear-to-b from-white/42 via-white/52 to-white/62" />
    </div>
  );
}
