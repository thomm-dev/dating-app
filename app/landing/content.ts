import coupleHug from "@/public/landingpage/couple-1.jpg";
import coupleSummit from "@/public/landingpage/couple-2.jpg";
import coupleEmbrace from "@/public/landingpage/couple-3.jpg";
import handsOnBible from "@/public/landingpage/christian-icon-1.jpg";
import readingTogether from "@/public/landingpage/christian-icon-2.jpg";
// Recorte de `christian-icon-3.jpg`: o original tem marca d'água do Facebook no canto
// inferior direito, e marca d'água de outra rede numa página de tráfego pago é reprovação
// na revisão de anúncios. Gerado por `scripts/make-landing-bg.ts`.
import walkingField from "@/public/landingpage/walking-field.jpg";

export const IMAGES = {
  handsOnBible,
  readingTogether,
  walkingField,
};

// As fotos são 640–736px de largura. Em card de coluna única num celular retina isso já
// chega no limite: não as use em nada que passe de ~380px de largura renderizada.
export const STORIES = [
  {
    photo: coupleSummit,
    names: "Marina e Caio",
    place: "São Paulo, SP",
    quote:
      "A gente se conheceu no Ágape e demorou três semanas até marcar o primeiro café. Não teve pressa nenhuma, e foi exatamente disso que eu precisava.",
  },
  {
    photo: coupleEmbrace,
    names: "Juliana e Rafael",
    place: "Belo Horizonte, MG",
    quote:
      "Eu já tinha desistido de aplicativo. O vídeo de apresentação mudou tudo: dava para sentir quem a pessoa era antes de qualquer conversa.",
  },
  {
    photo: coupleHug,
    names: "Beatriz e Thiago",
    place: "Curitiba, PR",
    quote:
      "Saber que todo mundo ali passou por aprovação tirou um peso enorme. Dava para conversar sem ficar desconfiada o tempo todo.",
  },
];

export const INTENTIONS = [
  "Namoro com propósito",
  "Caminhar junto na fé",
  "Construir uma família",
  "Amizade na mesma igreja",
];

export const STEPS = [
  {
    title: "Preencha o formulário",
    text: "Nome, e-mail e WhatsApp. Leva menos de um minuto e não custa nada, entre no nosso grupo do whatsapp e seu acesso será liberado.",
  },
  {
    title: "Crie seu perfil",
    text: "Adicione suas fotos, fale sobre você e conecte-se com pessoas que compartilham dos mesmos valores.",
  },
  {
    title: "Interaja e Entre no App",
    text: "Participe das conversas do grupo e descubra novos perfis no app com o mesmo objetivo que o seu, aqui todos querem buscar 📖🙏🏻.",
  }
];

export const SAFETY = [
  "Aprovações de pessoas reais e engajadas",
  "Pessoas ativas e com energia",
  "Conversas abertas e respeitosas",
  "Eventos e estudos exclusivos para membros",
  "Exclusivo para maiores de 18 anos",
];
