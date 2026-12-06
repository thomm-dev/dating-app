// Nome provisório: trocar aqui muda o app inteiro (o manifest lê daqui também).
export const APP_NAME = "Ágape";
export const APP_DESCRIPTION =
  "Um lugar para jovens cristãos se conhecerem com calma e intenção.";

// Só exibição. O valor cobrado é o do produto cadastrado na loja do AbacatePay.
// "por 30 dias", e não "por mês": o Pro é pré-pago e não renova sozinho. A loja não tem
// cartão nem Pix Automático liberados, então não há recorrência para prometer.
export const PRO_PRICE_LABEL = "R$ 9,97 por 30 dias";

// Quanto tempo de Pro cada pagamento dá. Usado pelo webhook ao somar o período.
export const PRO_PERIOD_DAYS = 30;

export const THEME_COLOR = "#0d0a0b";

export const MEDIA_BUCKET = "media";
export const MAX_PHOTOS = 2;
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
export const MAX_VIDEO_SECONDS = 30;
export const MAX_PHOTO_EDGE = 1440;

export const INVITE_TTL_DAYS = 7;
export const SIGNED_URL_TTL_SECONDS = 60 * 60;

// Limites de uso por dia. Quem manda são os números de `public.swipe_limits()` no banco:
// aqui é só o que a tela promete, e os dois têm que andar juntos. O dia vira às 00h de
// Brasília, não no UTC.
export const FREE_SWIPES_PER_DAY = 5;
export const FREE_SUPER_LIKES_PER_DAY = 1;
export const PRO_SUPER_LIKES_PER_DAY = 3;

// Dias seguidos de login que valem 1 super like, e os prêmios da roleta diária. As chances
// vivem em `public.spin_wheel()`: sortear no cliente seria só uma animação, porque quem
// chama a API direto escolheria o próprio prêmio.
export const LOGIN_STREAK_REWARD = 3;

export const DECK_SIZE = 20;
export const STORY_COUNT = 12;
export const STORY_TTL_HOURS = 24;

// Anúncios: um card de anúncio a cada ADS_EVERY cards de pessoa. Quem é Pro não recebe nenhum.
export const ADS_EVERY = 3;
// Quantos anúncios buscar por carga. Mais que o necessário para o deck rotacionar sem repetir.
export const ADS_PER_DECK = 8;
export const MAX_AD_TITLE = 60;
export const MAX_AD_DESCRIPTION = 140;
// A imagem do anúncio sangra no card, que não tem proporção fixa: a altura depende do
// aparelho e das safe areas. Peça 1080x1800 (3:5) e mantenha o essencial na faixa central.
// O teto é maior que o das fotos de perfil para a imagem não chegar em 864px e ficar mole.
export const AD_IMAGE_WIDTH = 1080;
export const AD_IMAGE_HEIGHT = 1800;
export const MAX_AD_EDGE = 1800;

export const MAX_HOBBIES = 3;

export const BRAZIL_STATES = [
  "AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO", "MA", "MG", "MS", "MT", "PA",
  "PB", "PE", "PI", "PR", "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO",
] as const;

export const MIN_HEIGHT_CM = 120;
export const MAX_HEIGHT_CM = 230;

// Trocar um value exige atualizar quem já escolheu: é ele que fica salvo no perfil.
export const CHURCHES = [
  { value: "catolica", label: "Católica" },
  { value: "assembleia", label: "Assembleia de Deus" },
  { value: "congregacao", label: "Congregação Cristã" },
  { value: "batista", label: "Batista" },
  { value: "presbiteriana", label: "Presbiteriana" },
  { value: "metodista", label: "Metodista" },
  { value: "adventista", label: "Adventista" },
  { value: "luterana", label: "Luterana" },
  { value: "quadrangular", label: "Quadrangular" },
  { value: "universal", label: "Universal" },
  { value: "comunidade", label: "Comunidade" },
  { value: "outra", label: "Outra" },
];

// Começa no ensino médio completo: o app é só para maiores de 18, e as faixas abaixo
// disso seriam opções que quase ninguém marcaria. A coluna do banco aceita só estes
// valores — trocar um `value` exige atualizar quem já escolheu.
export const EDUCATION_LEVELS = [
  { value: "medio_completo", label: "Ensino Médio Completo" },
  { value: "superior_cursando", label: "Ensino Superior Cursando" },
  { value: "superior_incompleto", label: "Ensino Superior Incompleto" },
  { value: "superior_completo", label: "Ensino Superior Completo" },
];

export function educationLabel(value: string | null) {
  return EDUCATION_LEVELS.find((level) => level.value === value)?.label ?? null;
}

// "Baterista", "líder de jovens", "obreiro". Texto livre porque uma lista fechada erraria
// em metade das igrejas do app.
export const MAX_CHURCH_ROLE = 40;

// Teto de filhos declarados. O banco repete o limite: o POST da action é alcançável sem
// passar pela tela.
export const MAX_CHILDREN = 20;

// Categorias do IBGE. A coluna do banco aceita só estes valores.
export const SKIN_COLORS = [
  { value: "branca", label: "Branca" },
  { value: "preta", label: "Preta" },
  { value: "parda", label: "Parda" },
  { value: "amarela", label: "Amarela" },
  { value: "indigena", label: "Indígena" },
];

export function churchLabel(value: string | null) {
  return CHURCHES.find((church) => church.value === value)?.label ?? null;
}

// Motivos de denúncia. A ordem é a da tela, e vai do mais comum ao menos: "outro" fica no
// fim porque, oferecido antes, vira a opção de quem não quer ler a lista. Os valores são
// os do enum `public.report_reason`.
export const REPORT_REASONS = [
  { value: "perfil_falso", label: "Perfil falso ou roubado" },
  { value: "conteudo_improprio", label: "Fotos ou textos impróprios" },
  { value: "assedio", label: "Assédio ou desrespeito" },
  { value: "golpe", label: "Tentativa de golpe ou propaganda" },
  { value: "menor_de_idade", label: "Parece ser menor de 18 anos" },
  { value: "fora_da_fe", label: "Não é um perfil cristão" },
  { value: "outro", label: "Outro motivo" },
];

export function reportReasonLabel(value: string) {
  return REPORT_REASONS.find((reason) => reason.value === value)?.label ?? value;
}

export const MAX_REPORT_DETAILS = 1000;
export const MAX_BUG_MESSAGE = 2000;

// De quanto em quanto tempo o app aberto procura uma versão nova.
export const UPDATE_CHECK_MS = 5 * 60 * 1000;

export const CHAT_POLL_MS = 3000;
export const MAX_MESSAGE_LENGTH = 1000;

export const MAX_EVENT_PHOTOS = 3;

// Depois de "Agora não", o guia de instalação volta nesse intervalo até a pessoa instalar.
export const INSTALL_REMINDER_DAYS = 3;

// O mesmo para o pedido de notificação na home. Mais longo que o da instalação: sem
// notificação a pessoa perde avisos, mas o app funciona; insistir toda semana basta.
export const PUSH_REMINDER_DAYS = 7;
