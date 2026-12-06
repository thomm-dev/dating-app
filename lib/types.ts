import type { VideoSource } from "@/lib/video";

export type Gender = "male" | "female";
export type ReportReason =
  | "perfil_falso"
  | "conteudo_improprio"
  | "assedio"
  | "golpe"
  | "menor_de_idade"
  | "fora_da_fe"
  | "outro";
export type WaitlistStatus = "pending" | "approved" | "rejected" | "activated";
export type SwipeAction = "like" | "pass";
export type SubscriptionStatus = "pending" | "active" | "cancelled";

// Super like não é uma ação à parte: é um like com prioridade, então ele viaja ao lado da
// ação em vez de virar um terceiro valor que todo `if` teria que aprender.
export type SwipeStatus = "ok" | "swipe_limit" | "super_limit";

// O que sobrou hoje. swipes_left nulo = Pro, sem teto. supers_left já soma a cota do dia
// com a carteira de super likes ganhos, e supers_bonus é só a carteira.
export type SwipeQuota = {
  pro: boolean;
  swipes_left: number | null;
  supers_left: number;
  supers_bonus: number;
};

export type SpinPrize = "super_like" | "ebook" | "mentoria";

export type CheckInResult = {
  streak: number;
  // Dias que faltam para o próximo super like da sequência.
  to_reward: number;
  earned_super_like: boolean;
  can_spin: boolean;
  bonus_super_likes: number;
};

export type SpinResult = {
  status: "ok" | "already";
  prize?: SpinPrize;
  // Qual das 5 edições do e-book saiu. Só vem quando o prêmio é e-book.
  edition?: number | null;
  can_spin: boolean;
  bonus_super_likes: number;
  // Preenchido no servidor a partir do .env, e só para o prêmio que acabou de sair: o link
  // do e-book na página de todo mundo seria o mesmo que publicá-lo.
  link?: string;
};

export type RewardRow = {
  prize: SpinPrize;
  edition: number | null;
  won_at: string;
  total: number;
};

// O histórico já com o link de cada prêmio resolvido.
export type Reward = RewardRow & { link?: string };

export type Hobby = { emoji: string; hobbie: string };
export type HobbyTag = Hobby & { common: boolean };

export type Profile = {
  id: string;
  name: string;
  nickname: string | null;
  bio: string | null;
  gender: Gender | null;
  birth_date: string | null;
  video_path: string | null;
  photo_paths: string[];
  is_pro: boolean;
  // Até quando o Pro vale. null = sem validade (Pro dado pelo admin, ou assinatura
  // recorrente antiga, que o provedor encerra por webhook).
  pro_until: string | null;
  // Quando a equipe bloqueou o perfil. null = ativo. O bloqueio de verdade acontece na
  // RLS, por `public.is_member()`; aqui é só para o app não deixar a pessoa navegar.
  blocked_at: string | null;
  state: string | null;
  city: string | null;
  neighborhood: string | null;
  hobbies: Hobby[];
  height_cm: number | null;
  skin_color: string | null;
  church: string | null;
  church_role: string | null;
  // NULL = não informou, 0 = não tem filhos.
  children: number | null;
  education: string | null;
  pref_genders: string[];
  pref_churches: string[];
  pref_skin_colors: string[];
  onboarded_at: string | null;
  app_installed_at: string | null;
  // Receber a mensagem do dia. Antes da migration 0024 vem undefined: a tela trata como
  // ligado, que é o default da coluna.
  daily_message: boolean;
  // Login diário: sequência de dias e a carteira de super likes ganhos.
  login_streak: number;
  last_login_on: string | null;
  bonus_super_likes: number;
  created_at: string;
};

export type WaitlistEntry = {
  id: string;
  name: string;
  email: string;
  phone: string;
  status: WaitlistStatus;
  invite_expires_at: string | null;
  approved_at: string | null;
  user_id: string | null;
  created_at: string;
};

export type Subscription = {
  id: string;
  user_id: string;
  checkout_id: string | null;
  subscription_id: string | null;
  customer_id: string | null;
  status: SubscriptionStatus;
  created_at: string;
  updated_at: string;
};

// Retorno das RPCs discover_profiles e get_public_profile.
export type PublicProfile = {
  id: string;
  name: string;
  nickname: string | null;
  bio: string | null;
  age: number | null;
  video_path: string | null;
  photo_paths: string[];
  is_pro: boolean;
  state: string | null;
  city: string | null;
  neighborhood: string | null;
  hobbies: Hobby[];
  height_cm: number | null;
  church: string | null;
  // A get_public_profile devolve; o deck, não: o card já tem informação demais.
  church_role?: string | null;
  children?: number | null;
  education?: string | null;
  // Só a discover_profiles devolve: a get_public_profile não precisa, e inventar a coluna
  // lá só para igualar o tipo faria a tela de perfil carregar dado que ninguém usa.
  super_liked_me?: boolean;
};

export type StoryProfile = {
  id: string;
  nickname: string | null;
  photo_path: string | null;
  has_story: boolean;
};

export type StoryMediaType = "image" | "video";

export type StoryRow = {
  id: string;
  user_id: string;
  media_path: string;
  media_type: StoryMediaType;
  created_at: string;
  liked: boolean;
};

export type StoryMedia = {
  id: string;
  type: StoryMediaType;
  url: string;
  liked: boolean;
};

export type StoryPerson = {
  id: string;
  label: string;
  photoUrl: string | null;
  stories: StoryMedia[];
};

export type StoryAudienceRow = {
  user_id: string;
  nickname: string | null;
  photo_path: string | null;
  viewed_at: string;
  liked: boolean;
};

export type StoryAudienceMember = {
  id: string;
  label: string;
  photoUrl: string | null;
  liked: boolean;
};

export type ProfileStats = {
  profile_views: number;
  likes_received: number;
};

export type LikerProfile = {
  id: string;
  name: string;
  nickname: string | null;
  age: number | null;
  photo_paths: string[];
  liked_at: string;
  // No free, só os super likes chegam aqui: é o que faz o super like valer para quem recebe.
  is_super: boolean;
};

export type MatchProfile = {
  id: string;
  name: string;
  nickname: string | null;
  age: number | null;
  video_path: string | null;
  photo_paths: string[];
  matched_at: string;
};

// Anúncio como vem do banco.
export type Ad = {
  id: string;
  title: string;
  description: string;
  image_path: string;
  target_url: string;
  active: boolean;
  created_at: string;
};

// Um vídeo curto da aba Vídeos. O app guarda o link, não o arquivo: quem toca é a
// plataforma de origem.
export type Video = {
  id: string;
  source: VideoSource;
  external_id: string;
  url: string;
  title: string | null;
  author: string | null;
  thumbnail_path: string | null;
  active: boolean;
  created_at: string;
};

// Com cliques e alcance do relatório do admin.
export type AdWithStats = Ad & { clicks: number; reach: number };

// O que a RPC active_ads devolve: sem active nem created_at, que o card não usa.
export type AdRow = Pick<Ad, "id" | "title" | "description" | "image_path" | "target_url">;

// O que o cliente recebe: caminhos do Storage já trocados por URLs assinadas.
export type DeckCard = {
  id: string;
  displayName: string;
  age: number | null;
  bio: string | null;
  isPro: boolean;
  videoUrl: string | null;
  posterUrl: string | null;
  place: string | null;
  hobbies: HobbyTag[];
  sameRegion: boolean;
  church: string | null;
  sameChurch: boolean;
  superLikedMe: boolean;
};

// O anúncio já com a imagem assinada, pronto para o card.
export type AdCard = {
  id: string;
  title: string;
  description: string;
  imageUrl: string;
  targetUrl: string;
};

// O deck mistura pessoas e anúncios: o kind decide o que o card faz ao ser curtido.
export type DeckItem = ({ kind: "person" } & DeckCard) | ({ kind: "ad" } & AdCard);

// Uma carga do deck. O spareAd existe só quando não há ninguém para intercalar: um card de
// anúncio sozinho na pilha faria o refill trazer o mesmo anúncio de novo, em loop. Então ele
// vai para o estado vazio, fora do swipe.
export type DeckLoad = { items: DeckItem[]; spareAd: AdCard | null };

export type ChatMessage = {
  id: string;
  sender_id: string;
  body: string;
  created_at: string;
  read_at: string | null;
};

export type Conversation = {
  id: string;
  name: string;
  nickname: string | null;
  age: number | null;
  photo_paths: string[];
  matched_at: string;
  last_body: string | null;
  last_at: string | null;
  last_from_me: boolean | null;
  unread: number;
};

// Retorno das RPCs list_events e get_event.
export type EventRow = {
  id: string;
  owner_id: string;
  name: string;
  description: string;
  location: string;
  organizer: string;
  starts_at: string;
  photo_paths: string[];
  going_count: number;
  going: boolean;
};

export type EventPerson = {
  id: string;
  nickname: string;
  photo_path: string | null;
};

// O que a RPC admin_reports devolve: a fila de denúncias com os dois nomes resolvidos.
export type ReportRow = {
  id: string;
  reason: ReportReason;
  details: string | null;
  created_at: string;
  resolved_at: string | null;
  reporter_id: string;
  reporter_name: string;
  target_id: string;
  target_name: string;
  target_blocked: boolean;
  target_reports: number;
};

// O que a RPC admin_bugs devolve.
export type BugRow = {
  id: string;
  message: string;
  path: string | null;
  user_agent: string | null;
  created_at: string;
  resolved_at: string | null;
  user_id: string | null;
  user_name: string | null;
};

export type FormState = {
  status: "idle" | "ok" | "error";
  message?: string;
  // Para onde mandar a pessoa depois do sucesso. Hoje só a lista de espera usa, para o
  // grupo do WhatsApp. Vem do servidor porque o link não pode estar no bundle do cliente.
  redirectTo?: string;
};

// O formulário da /lp devolve, além do resto, o id do lead que acabou de nascer: o
// navegador guarda esse valor para reapresentá-lo no cadastro, dias depois.
export type LeadFormState = FormState & { leadId?: string };
