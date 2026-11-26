import { Heart, X } from "lucide-react";
import { StorySlideshow } from "../story-slideshow";

/**
 * O carrossel de fotos sozinho não se parece com o app: numa página clara ele lê como
 * uma foto solta, e a seção promete mostrar o produto por dentro. A moldura e os dois
 * botões dizem, sem explicar, que ali se escolhe uma pessoa de cada vez.
 */
export function AppPreview() {
  return (
    <div className="relative mx-auto w-full max-w-[320px]">
      {/* Moldura escura: o app é escuro, e o contraste contra o céu recorta o aparelho. */}
      <div className="rounded-[2.5rem] bg-ink p-2.5 shadow-2xl shadow-sky-deep/25 ring-1 ring-black/10">
        <div className="relative overflow-hidden rounded-[1.9rem]">
          <StorySlideshow />

          {/* Os botões são decoração: a página inteira tem um alvo só, que é o convite. */}
          <div
            aria-hidden
            className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-5 bg-linear-to-t from-ink/85 to-transparent pt-12 pb-5"
          >
            <span className="flex size-12 items-center justify-center rounded-full bg-raised/90 text-cream ring-1 ring-cream/15">
              <X className="size-5" />
            </span>
            <span className="flex size-14 items-center justify-center rounded-full bg-coral text-ink shadow-lg">
              <Heart className="size-6 fill-current" />
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
