import sharp from "sharp";

// Prepara as imagens da landing. Rode com `npx tsx scripts/make-landing-bg.ts` sempre que
// trocar os originais em `public/backgrounds` ou `public/landingpage`.

// Os fundos originais são 1792x1008 (16:9). Num celular em pé o `object-cover` precisaria
// esticar quase 4x para cobrir a altura, e a imagem ficaria mole. Aqui recortamos a faixa
// central na proporção 3:5 e subimos a resolução uma vez só, com um kernel bom.
//
// Todos saem no mesmo 1200x2000 de propósito: `components/sky-background.tsx` tem essas
// medidas escritas na mão, então trocar de fundo vira só trocar o import.
const PORTRAIT_WIDTH = 1200;
const PORTRAIT_HEIGHT = 2000;

const BACKGROUNDS = [
  {
    source: "public/backgrounds/clean-background-sky.jpg",
    output: "public/backgrounds/sky-portrait.jpg",
    // Nuvem não tem detalhe fino: um desfoque de raio baixo some com o serrilhado do
    // upscale sem que ninguém perceba que a imagem foi ampliada.
    blur: 0.7,
  },
  {
    source: "public/backgrounds/clean-background-only-blue.jpg",
    output: "public/backgrounds/field-portrait.jpg",
    // A grama tem textura fina, ao contrário da nuvem: o mesmo desfoque a deixaria com
    // cara de foto fora de foco. Menos borrão, e o véu branco da landing cobre o resto.
    blur: 0.35,
  },
];

// A foto do casal no campo veio com a marca d'água do Facebook no canto inferior direito.
// Numa página que vai receber tráfego pago isso é reprovação na revisão de anúncios, além
// de denunciar que a imagem não é nossa. O casal está à esquerda do quadro: cortar a faixa
// da direita resolve sem mexer na composição.
const WATERMARKED = "public/landingpage/christian-icon-3.jpg";
const CLEANED = "public/landingpage/walking-field.jpg";
const KEEP_WIDTH = 0.74;

async function main() {
  await cropWatermark();
  for (const background of BACKGROUNDS) await makePortrait(background);
}

async function cropWatermark() {
  const image = sharp(WATERMARKED);
  const { width, height } = await image.metadata();
  if (!width || !height) throw new Error(`Sem dimensões em ${WATERMARKED}`);

  await image
    .extract({ left: 0, top: 0, width: Math.round(width * KEEP_WIDTH), height })
    .jpeg({ quality: 88, mozjpeg: true })
    .toFile(CLEANED);

  console.log(`${CLEANED} ${Math.round(width * KEEP_WIDTH)}x${height}`);
}

async function makePortrait({
  source,
  output,
  blur,
}: {
  source: string;
  output: string;
  blur: number;
}) {
  const image = sharp(source);
  const { width, height } = await image.metadata();
  if (!width || !height) throw new Error(`Sem dimensões em ${source}`);

  // Altura inteira, faixa central: é o recorte que preserva onde o fotógrafo pôs o
  // horizonte. Numa foto só de céu não faz diferença; numa com chão, faz toda.
  const cropWidth = Math.round(height * (PORTRAIT_WIDTH / PORTRAIT_HEIGHT));
  if (cropWidth > width) throw new Error(`${source} é largo demais para o recorte 3:5`);

  await image
    .extract({
      left: Math.round((width - cropWidth) / 2),
      top: 0,
      width: cropWidth,
      height,
    })
    .resize(PORTRAIT_WIDTH, PORTRAIT_HEIGHT, { kernel: "lanczos3" })
    .blur(blur)
    .jpeg({ quality: 82, mozjpeg: true })
    .toFile(output);

  console.log(`${output} ${PORTRAIT_WIDTH}x${PORTRAIT_HEIGHT}`);
}

main();
