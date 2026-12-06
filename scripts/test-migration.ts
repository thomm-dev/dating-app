// Aplica as migrations num Postgres em memória (PGlite), com os schemas auth e
// storage simulados, e confere as regras de acesso. Roda com `npm run test:db`.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const ids = {
  ana: "00000000-0000-4000-8000-000000000001",
  bruno: "00000000-0000-4000-8000-000000000002",
  carlos: "00000000-0000-4000-8000-000000000003",
  dora: "00000000-0000-4000-8000-000000000004",
  intruso: "00000000-0000-4000-8000-000000000009",
};

const db = new PGlite();
let failures = 0;

function check(label: string, ok: boolean, detail?: unknown) {
  if (!ok) failures += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${!ok && detail !== undefined ? ` -> ${JSON.stringify(detail)}` : ""}`);
}

async function as<T = Record<string, unknown>>(uid: string | null, sql: string, params: unknown[] = []) {
  const role = uid ? "authenticated" : "anon";
  const claims = JSON.stringify(uid ? { sub: uid, role } : { role });
  await db.query("select set_config('request.jwt.claims', $1, false)", [claims]);
  await db.exec(`set role ${role}`);
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec("reset role");
  }
}

async function denied(label: string, uid: string | null, sql: string, params: unknown[] = []) {
  try {
    const rows = await as(uid, sql, params);
    check(label, false, rows);
  } catch {
    check(label, true);
  }
}

// Devolve a mensagem do erro, ou null se a chamada passou.
async function errorOf(uid: string | null, sql: string, params: unknown[] = []) {
  try {
    await as(uid, sql, params);
    return null;
  } catch (error) {
    return (error as Error).message;
  }
}

async function setup() {
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;

    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claims', true)::json->>'sub', '')::uuid
    $$;
    grant usage on schema auth to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;

    create schema storage;
    create table storage.buckets (
      id text primary key, name text, public boolean,
      file_size_limit bigint, allowed_mime_types text[]
    );
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
    alter table storage.objects enable row level security;
    create function storage.foldername(name text) returns text[] language sql immutable as $$
      select (string_to_array(name, '/'))[1:cardinality(string_to_array(name, '/')) - 1]
    $$;
    grant usage on schema storage to anon, authenticated, service_role;
    grant all on storage.objects to authenticated;
    grant execute on function storage.foldername(text) to authenticated;

    grant usage on schema public to anon, authenticated, service_role;
    -- Reproduz o padrão do Supabase, que os grants da migration precisam desfazer.
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  `);

  const migrations = join(process.cwd(), "supabase/migrations");
  for (const file of readdirSync(migrations).sort()) {
    await db.exec(readFileSync(join(migrations, file), "utf8"));
  }

  for (const id of [ids.ana, ids.bruno, ids.carlos, ids.intruso]) {
    await db.query("insert into auth.users (id) values ($1)", [id]);
  }

  await db.query(
    `insert into public.profiles (id, name, nickname, bio, gender, birth_date, photo_paths)
     values
       ($1::uuid, 'Ana', 'Aninha', 'Oi', 'female', '2000-01-01', array[$1::text || '/a.jpg']),
       ($2::uuid, 'Bruno', 'Bru', 'Oi', 'male', '1999-05-05', array[$2::text || '/b.jpg']),
       ($3::uuid, 'Carlos', 'Cacá', 'Oi', 'male', '1998-02-02', array[$3::text || '/c.jpg'])`,
    [ids.ana, ids.bruno, ids.carlos],
  );
  await db.query(
    `insert into public.profile_contacts (user_id, whatsapp)
     values ($1, '5511999990001'), ($2, '5511999990002'), ($3, '5511999990003')`,
    [ids.ana, ids.bruno, ids.carlos],
  );
  await db.query(
    "insert into public.waitlist (name, email, phone) values ('Fulana', 'fulana@example.com', '5511988887777')",
  );
}

async function testCompatibility() {
  const deckOf = async (uid: string) =>
    (await as<{ id: string }>(uid, "select id from public.discover_profiles()")).map(({ id }) => id);
  const clearPrefs = () =>
    db.query("update public.profiles set pref_genders = '{}', pref_churches = '{}'");

  // Aqui o assunto são os filtros, não a repetição: o deck esconde quem a Ana já swipou,
  // então os swipes dela saem de cena e voltam no fim, porque o chat depende do match.
  const anaSwipes = await db.query<{ target_id: string; action: string; created_at: Date }>(
    "select target_id, action, created_at from public.swipes where swiper_id = $1",
    [ids.ana],
  );
  await db.query("delete from public.swipes where swiper_id = $1", [ids.ana]);

  const usual = await deckOf(ids.ana);
  check("sem preferência continua o sexo oposto", usual.length === 2 && usual.includes(ids.bruno) && usual.includes(ids.carlos), usual);

  // Igreja
  await db.query("update public.profiles set church = 'batista' where id = $1", [ids.bruno]);
  await db.query("update public.profiles set church = 'catolica' where id = $1", [ids.carlos]);
  await as(ids.ana, "update public.profiles set pref_churches = array['batista'] where id = $1", [ids.ana]);
  const sameChurchOnly = await deckOf(ids.ana);
  check("preferência de igreja filtra o deck", sameChurchOnly.length === 1 && sameChurchOnly[0] === ids.bruno, sameChurchOnly);
  await clearPrefs();

  await as(ids.ana, "update public.profiles set church = 'catolica' where id = $1", [ids.ana]);
  const churchFirst = await deckOf(ids.ana);
  check("mesma igreja vem primeiro", churchFirst[0] === ids.carlos, churchFirst);

  // Cor da pele: a preferência saiu na 0026. Escolher a cor de quem aparece é peneirar
  // gente por raça, e o app não oferece esse botão — nem pela tela, nem por fora dela.
  await clearPrefs();
  await db.query("update public.profiles set skin_color = 'parda' where id = $1", [ids.bruno]);
  const semFiltro = await deckOf(ids.ana);
  check(
    "cor da pele não tira ninguém do deck",
    semFiltro.includes(ids.bruno) && semFiltro.includes(ids.carlos),
    semFiltro,
  );
  await denied(
    "não existe mais preferência de cor da pele",
    ids.ana,
    "update public.profiles set pref_skin_colors = array['parda'] where id = $1",
    [ids.ana],
  );
  const publicDeck = await as(ids.ana, "select * from public.discover_profiles()");
  check("descoberta não entrega a cor da pele", publicDeck.length > 0 && !("skin_color" in publicDeck[0]), publicDeck[0]);
  check("descoberta entrega altura e igreja", "height_cm" in publicDeck[0] && "church" in publicDeck[0], publicDeck[0]);
  const publicProfile = await as(ids.ana, "select * from public.get_public_profile($1)", [ids.bruno]);
  check("perfil público não entrega a cor da pele", publicProfile.length === 1 && !("skin_color" in publicProfile[0]), publicProfile[0]);

  // Sexo: vale nos dois sentidos.
  await as(ids.ana, "update public.profiles set pref_genders = array['female'] where id = $1", [ids.ana]);
  const oneWay = await deckOf(ids.ana);
  check("preferência em mão única não mostra ninguém", oneWay.length === 0, oneWay);
  await denied("não curte quem não quer ver você", ids.ana, "select public.record_swipe($1, 'like')", [ids.dora]);
  await as(ids.dora, "update public.profiles set pref_genders = array['female'] where id = $1", [ids.dora]);
  const mutual = await deckOf(ids.ana);
  check("preferência dos dois lados aparece no deck", mutual.length === 1 && mutual[0] === ids.dora, mutual);
  const reverse = await deckOf(ids.dora);
  check("o outro lado também vê", reverse.length === 1 && reverse[0] === ids.ana, reverse);
  await db.query(
    "insert into public.stories (user_id, media_path, media_type) values ($1, $2, 'image')",
    [ids.dora, `${ids.dora}/d1.jpg`],
  );
  const pairStories = await as(ids.ana, "select id from public.story_profiles()");
  check("stories seguem a preferência", pairStories.length === 1 && pairStories[0].id === ids.dora, pairStories);
  await db.query("delete from public.stories where user_id = $1", [ids.dora]);
  const liked = await as<{ m: boolean }>(ids.ana, "select (public.record_swipe($1, 'like')->>'match')::boolean as m", [ids.dora]);
  check("preferência mútua permite curtir", liked[0].m === false, liked);
  await db.query("delete from public.swipes where swiper_id = $1 and target_id = $2", [ids.ana, ids.dora]);
  await clearPrefs();
  await denied("sem preferência, continua sem curtir o mesmo sexo", ids.ana, "select public.record_swipe($1, 'like')", [ids.dora]);

  // Validação
  await denied("altura fora do limite", ids.ana, "update public.profiles set height_cm = 40 where id = $1", [ids.ana]);
  await denied("cor fora da lista", ids.ana, "update public.profiles set skin_color = 'azul' where id = $1", [ids.ana]);
  await denied("preferência de sexo fora da lista", ids.ana, "update public.profiles set pref_genders = array['outro'] where id = $1", [ids.ana]);
  await denied("regra interna não é chamada direto", ids.ana, "select public.can_pair($1, $2)", [ids.ana, ids.bruno]);
  await as(ids.ana, "update public.profiles set height_cm = 168, skin_color = 'branca' where id = $1", [ids.ana]);
  const own = await as(ids.ana, "select height_cm, skin_color from public.profiles where id = $1", [ids.ana]);
  check("usuário grava altura e cor", own[0]?.height_cm === 168 && own[0]?.skin_color === "branca", own);

  for (const swipe of anaSwipes.rows) {
    await db.query(
      "insert into public.swipes (swiper_id, target_id, action, created_at) values ($1, $2, $3, $4)",
      [ids.ana, swipe.target_id, swipe.action, swipe.created_at],
    );
  }
}

async function testChat() {
  const send = "select public.send_message($1, $2) as id";

  const sent = await as<{ id: string }>(ids.ana, send, [ids.bruno, "  Oi, tudo bem?  "]);
  check("match manda mensagem", Boolean(sent[0]?.id), sent);
  const stored = await db.query<{ body: string }>("select body from public.messages where id = $1", [sent[0].id]);
  check("mensagem é gravada sem espaços nas pontas", stored.rows[0]?.body === "Oi, tudo bem?", stored.rows);

  await denied("sem match não manda mensagem", ids.ana, send, [ids.carlos, "Oi"]);
  await denied("mensagem vazia barrada", ids.ana, send, [ids.bruno, "   "]);
  await denied("mensagem gigante barrada", ids.ana, send, [ids.bruno, "x".repeat(1001)]);
  await denied("anon não manda mensagem", null, send, [ids.bruno, "Oi"]);
  await denied("membro não lê mensagens direto", ids.ana, "select * from public.messages");
  await denied("membro não grava mensagem direto", ids.ana, "insert into public.messages (sender_id, recipient_id, body) values ($1, $2, 'x')", [ids.ana, ids.bruno]);
  await denied("membro não lê as inscrições de notificação", ids.ana, "select * from public.push_subscriptions");

  const inbox = await as(ids.bruno, "select * from public.chat_messages($1)", [ids.ana]);
  check("destinatário recebe a mensagem", inbox.length === 1 && inbox[0].read_at === null, inbox);
  const outsider = await as(ids.carlos, "select * from public.chat_messages($1)", [ids.ana]);
  check("terceiro não lê a conversa", outsider.length === 0, outsider);

  const unreadOf = async (uid: string) =>
    (await as<{ n: number }>(uid, "select public.unread_messages() as n", []))[0].n;
  check("não lida conta para quem recebeu", (await unreadOf(ids.bruno)) === 1 && (await unreadOf(ids.ana)) === 0);

  const hisList = await as(ids.bruno, "select * from public.my_conversations()");
  check("conversa mostra a última mensagem e as não lidas", hisList.length === 1 && hisList[0].last_body === "Oi, tudo bem?" && hisList[0].unread === 1 && hisList[0].last_from_me === false, hisList);
  const herList = await as(ids.ana, "select * from public.my_conversations()");
  check("quem mandou vê a própria mensagem", herList[0]?.last_from_me === true && herList[0]?.unread === 0, herList);

  await as(ids.carlos, "select public.mark_chat_read($1)", [ids.ana]);
  check("terceiro não marca como lida", (await unreadOf(ids.bruno)) === 1);
  await as(ids.ana, "select public.mark_chat_read($1)", [ids.bruno]);
  check("quem mandou não marca a própria como lida", (await unreadOf(ids.bruno)) === 1);
  await as(ids.bruno, "select public.mark_chat_read($1)", [ids.ana]);
  const seen = await as(ids.ana, "select * from public.chat_messages($1)", [ids.bruno]);
  check("quem mandou vê que foi visualizada", seen[0]?.read_at !== null, seen);
  check("visualizar zera as não lidas", (await unreadOf(ids.bruno)) === 0);

  await as(ids.bruno, "select public.record_swipe($1, 'pass')", [ids.ana]);
  await denied("desfazer o match corta o chat", ids.ana, send, [ids.bruno, "Oi?"]);
  const closed = await as(ids.ana, "select * from public.chat_messages($1)", [ids.bruno]);
  check("sem match, a conversa some", closed.length === 0, closed);
  await as(ids.bruno, "select public.record_swipe($1, 'like')", [ids.ana]);
}

// Limites de uso: 5 swipes e 1 super like por dia no free, nada disso no Pro.
//
// Usa gente nova de propósito: os outros blocos já gastaram parte do dia deles, e um teste
// de limite que depende do que veio antes quebra sozinho quando alguém mexe no bloco acima.
async function testLimits() {
  const leo = "00000000-0000-4000-8000-000000000010";
  const alvos = Array.from({ length: 8 }, (_, i) => `00000000-0000-4000-8000-0000000000${20 + i}`);

  await db.query("insert into auth.users (id) values ($1)", [leo]);
  await db.query(
    `insert into public.profiles (id, name, nickname, bio, gender, birth_date, photo_paths)
     values ($1::uuid, 'Leo', 'Leozinho', 'Oi', 'male', '2000-01-01', array[$1::text || '/l.jpg'])`,
    [leo],
  );

  for (const [index, alvo] of alvos.entries()) {
    await db.query("insert into auth.users (id) values ($1)", [alvo]);
    await db.query(
      `insert into public.profiles (id, name, nickname, bio, gender, birth_date, photo_paths)
       values ($1::uuid, $2, $2, 'Oi', 'female', '2000-01-01', array[$1::text || '/f.jpg'])`,
      [alvo, `Alvo ${index}`],
    );
  }

  type Result = { status: string; match: boolean; pro: boolean; swipes_left: number | null; supers_left: number };
  const swipe = async (uid: string, target: string, action: "like" | "pass", sup = false) =>
    (await as<{ r: Result }>(uid, "select public.record_swipe($1, $2::public.swipe_action, $3) as r", [target, action, sup]))[0].r;
  const quota = async (uid: string) =>
    (await as<{ q: Result }>(uid, "select public.swipe_quota() as q"))[0].q;
  // Empurra o que já foi swipado para ontem: o teto é por dia, então isso devolve o saldo
  // sem apagar o histórico (e sem passar dos 7 dias que fazem o "pass" voltar ao deck).
  const newDay = (uid: string) =>
    db.query("update public.swipes set created_at = now() - interval '2 days' where swiper_id = $1", [uid]);

  // Free: 5 swipes por dia, like e pass contando junto --------------------------
  for (let i = 0; i < 5; i += 1) {
    const result = await swipe(leo, alvos[i], i % 2 === 0 ? "like" : "pass");
    check(`free swipe ${i + 1} de 5 passa`, result.status === "ok", result);
  }

  const over = await swipe(leo, alvos[5], "like");
  check("free estoura no sexto swipe", over.status === "swipe_limit", over);
  check("o sexto não vira linha no banco", (await db.query<{ n: number }>("select count(*)::int as n from public.swipes where swiper_id = $1", [leo])).rows[0].n === 5);

  const spent = await quota(leo);
  check("saldo do free zera", spent.swipes_left === 0 && spent.pro === false, spent);

  // Super like tem orçamento próprio: funciona com o teto de swipes do dia já estourado.
  const superOnEmpty = await swipe(leo, alvos[6], "like", true);
  check("super like não gasta do saldo de swipes", superOnEmpty.status === "ok", superOnEmpty);
  const stillSpent = await quota(leo);
  check("super like não mexe no contador de swipes", stillSpent.swipes_left === 0, stillSpent);
  await db.query("delete from public.swipes where swiper_id = $1 and target_id = $2", [leo, alvos[6]]);

  // Rever quem já foi decidido hoje não cobra de novo.
  const again = await swipe(leo, alvos[0], "pass");
  check("rever alguém de hoje não gasta saldo", again.status === "ok", again);

  // Pro: sem teto ---------------------------------------------------------------
  await db.query("update public.profiles set is_pro = true where id = $1", [leo]);
  const proQuota = await quota(leo);
  check("Pro não tem teto de swipe", proQuota.swipes_left === null && proQuota.pro === true, proQuota);
  const proSwipe = await swipe(leo, alvos[5], "like");
  check("Pro passa do sexto swipe", proSwipe.status === "ok", proSwipe);

  // Super like ------------------------------------------------------------------
  await db.query("update public.profiles set is_pro = false where id = $1", [leo]);
  await newDay(leo);

  const firstSuper = await swipe(leo, alvos[6], "like", true);
  check("free dá 1 super like", firstSuper.status === "ok" && firstSuper.supers_left === 0, firstSuper);
  const marked = await db.query<{ is_super: boolean }>("select is_super from public.swipes where swiper_id = $1 and target_id = $2", [leo, alvos[6]]);
  check("super like fica gravado", marked.rows[0]?.is_super === true, marked.rows);

  const secondSuper = await swipe(leo, alvos[7], "like", true);
  check("free não dá o segundo super like", secondSuper.status === "super_limit", secondSuper);
  const fallback = await db.query<{ n: number }>("select count(*)::int as n from public.swipes where swiper_id = $1 and target_id = $2", [leo, alvos[7]]);
  check("super like recusado não vira like comum", fallback.rows[0].n === 0, fallback.rows);

  await denied("super like não existe como pass", leo, "select public.record_swipe($1, 'pass', true)", [alvos[7]]);

  // Carteira: o super like ganho sobra depois que a cota do dia acaba -------------
  await db.query("update public.profiles set bonus_super_likes = 2 where id = $1", [leo]);
  const withBonus = await quota(leo);
  check("carteira soma no saldo mostrado", withBonus.supers_left === 2, withBonus);

  const fromWallet = await swipe(leo, alvos[7], "like", true);
  check("carteira paga o super like depois da cota", fromWallet.status === "ok", fromWallet);
  const walletLeft = await db.query<{ bonus_super_likes: number }>("select bonus_super_likes from public.profiles where id = $1", [leo]);
  check("carteira desconta 1", walletLeft.rows[0].bonus_super_likes === 1, walletLeft.rows);

  // A cota do dia é gasta antes da carteira: com saldo do dia, a carteira não encosta.
  await newDay(leo);
  await swipe(leo, alvos[6], "like", true);
  const untouched = await db.query<{ bonus_super_likes: number }>("select bonus_super_likes from public.profiles where id = $1", [leo]);
  check("cota do dia vem antes da carteira", untouched.rows[0].bonus_super_likes === 1, untouched.rows);

  // Pro tem 3 por dia -------------------------------------------------------------
  await db.query("update public.profiles set is_pro = true, bonus_super_likes = 0 where id = $1", [leo]);
  await newDay(leo);
  const proSupers = await quota(leo);
  check("Pro começa o dia com 3 super likes", proSupers.supers_left === 3, proSupers);

  // Quem recebe super like vem primeiro no deck, e o card sabe disso.
  await db.query("update public.profiles set is_pro = false where id = $1", [leo]);
  await db.query("delete from public.swipes where swiper_id = $1", [leo]);
  await db.query(
    `insert into public.swipes (swiper_id, target_id, action, is_super)
     values ($1, $2, 'like', true)`,
    [alvos[7], leo],
  );
  const deck = await as<{ id: string; super_liked_me: boolean }>(leo, "select id, super_liked_me from public.discover_profiles()");
  check("quem deu super like vem primeiro no deck", deck[0]?.id === alvos[7], deck.slice(0, 2));
  check("o card marca o super like recebido", deck[0]?.super_liked_me === true, deck[0]);

  await denied("anon não consulta saldo", null, "select public.swipe_quota()");
}

// Login diário: sequência de 3 dias e roleta de 1 giro por dia.
async function testDailyLogin() {
  const leo = "00000000-0000-4000-8000-000000000010";
  type CheckIn = { streak: number; to_reward: number; earned_super_like: boolean; can_spin: boolean; bonus_super_likes: number };

  const checkIn = async (uid: string) => (await as<{ r: CheckIn }>(uid, "select public.check_in() as r"))[0].r;
  // Finge que o último login foi em outro dia, que é o que o relógio faria amanhã.
  const pretendLastLogin = (uid: string, daysAgo: number) =>
    db.query("update public.profiles set last_login_on = public.today_br() - $2::integer where id = $1", [uid, daysAgo]);

  await db.query("update public.profiles set login_streak = 0, last_login_on = null, bonus_super_likes = 0 where id = $1", [leo]);

  const day1 = await checkIn(leo);
  check("primeiro login começa a sequência", day1.streak === 1 && day1.to_reward === 2, day1);

  const same = await checkIn(leo);
  check("abrir de novo no mesmo dia não adianta a sequência", same.streak === 1, same);

  await pretendLastLogin(leo, 1);
  const day2 = await checkIn(leo);
  check("dia seguinte soma na sequência", day2.streak === 2, day2);

  await pretendLastLogin(leo, 1);
  const day3 = await checkIn(leo);
  check("3 dias seguidos dão 1 super like", day3.streak === 3 && day3.earned_super_like === true && day3.bonus_super_likes === 1, day3);
  check("o prêmio da sequência reinicia a contagem", day3.to_reward === 3, day3);

  await pretendLastLogin(leo, 3);
  const broken = await checkIn(leo);
  check("pular um dia zera a sequência", broken.streak === 1, broken);
  check("zerar não tira o que já foi ganho", broken.bonus_super_likes === 1, broken);

  // Roleta ------------------------------------------------------------------------
  type Spin = { status: string; prize?: string; can_spin: boolean; bonus_super_likes: number };
  const spin = async (uid: string) => (await as<{ r: Spin }>(uid, "select public.spin_wheel() as r"))[0].r;

  const before = await db.query<{ bonus_super_likes: number }>("select bonus_super_likes from public.profiles where id = $1", [leo]);
  const won = await spin(leo);
  check("a roleta entrega um prêmio", won.status === "ok" && ["super_like", "ebook", "mentoria"].includes(won.prize ?? ""), won);
  check("o giro fecha a roleta do dia", won.can_spin === false, won);

  if (won.prize === "super_like") {
    check("super like da roleta cai na carteira", won.bonus_super_likes === before.rows[0].bonus_super_likes + 1, won);
  } else {
    check("prêmio que não é super like não mexe na carteira", won.bonus_super_likes === before.rows[0].bonus_super_likes, won);
  }

  const twice = await spin(leo);
  check("só um giro por dia", twice.status === "already", twice);
  const spinRows = await db.query<{ n: number }>("select count(*)::int as n from public.spins where user_id = $1", [leo]);
  check("o segundo giro não vira prêmio", spinRows.rows[0].n === 1, spinRows.rows);

  // Mentoria não repete: a segunda vira super like, porque custa gente, não link. O e-book
  // pode repetir, e cada vitória sorteia uma das 5 edições.
  await db.query("delete from public.spins where user_id = $1", [leo]);
  await db.query("insert into public.spins (user_id, prize, spun_on) values ($1, 'mentoria', public.today_br() - 1)", [leo]);

  // Vários giros: um sorteio só não diria nada sobre um prêmio de 7%.
  const drawn: string[] = [];
  for (let round = 0; round < 40; round += 1) {
    await db.query("delete from public.spins where user_id = $1 and spun_on = public.today_br()", [leo]);
    const result = await spin(leo);
    if (result.prize) drawn.push(result.prize);
  }
  check("mentoria não sai duas vezes", !drawn.includes("mentoria"), drawn.length);
  check("os 40 giros entregaram prêmio", drawn.length === 40, drawn.length);

  const ebooks = await db.query<{ edition: number | null; n: number }>(
    "select edition, count(*)::int as n from public.spins where user_id = $1 and prize = 'ebook' group by edition order by edition",
    [leo],
  );
  check("todo e-book sai com edição", ebooks.rows.every((row) => row.edition !== null), ebooks.rows);
  check(
    "a edição fica entre 1 e 5",
    ebooks.rows.every((row) => Number(row.edition) >= 1 && Number(row.edition) <= 5),
    ebooks.rows,
  );
  let outOfRange = false;
  try {
    await db.query(
      "insert into public.spins (user_id, prize, edition, spun_on) values ($1, 'ebook', 9, public.today_br() + 10)",
      [leo],
    );
  } catch {
    outOfRange = true;
  }
  check("edição fora da faixa é recusada", outOfRange);

  const rewards = await as<{ prize: string; edition: number | null; total: number }>(leo, "select * from public.my_rewards()");
  const historyEditions = new Set(
    rewards.filter((row) => row.prize === "ebook").map((row) => Number(row.edition)),
  );
  check(
    "histórico separa uma linha por edição",
    historyEditions.size === ebooks.rows.length &&
      ebooks.rows.every((row) => historyEditions.has(Number(row.edition))),
    { rewards, ebooks: ebooks.rows },
  );
  check("histórico guarda a mentoria ganha antes", rewards.some((row) => row.prize === "mentoria"), rewards);

  await denied("membro não escreve prêmio direto", leo, "insert into public.spins (user_id, prize, spun_on) values ($1, 'mentoria', public.today_br() + 1)", [leo]);
  await denied("membro não lê a tabela de giros", leo, "select * from public.spins");
  await denied("anon não gira a roleta", null, "select public.spin_wheel()");
  await denied("anon não faz check-in", null, "select public.check_in()");
  await denied("sem perfil não gira", ids.intruso, "select public.spin_wheel()");
}

async function testEvents() {
  const create = `insert into public.events (owner_id, name, description, location, organizer, starts_at, photo_paths)
    values ($1::uuid, 'Culto jovem', 'Louvor e pizza', 'Igreja Central', 'Aninha', now() + interval '2 days', array[$1::text || '/e.jpg'])
    returning id`;

  // A aba inteira passou a ser do Pro: o resto deste bloco só faz sentido com Pro ligado.
  // O gate do free é conferido no fim, com os mesmos dados.
  await db.query("update public.profiles set is_pro = true");

  const [event] = await as<{ id: string }>(ids.ana, create, [ids.ana]);
  check("membro cria evento", Boolean(event?.id), event);

  const listed = await as(ids.bruno, "select * from public.list_events()");
  check("todo membro vê o evento", listed.length === 1 && listed[0].name === "Culto jovem", listed);
  check("quem criou já vai", listed[0].going_count === 1 && listed[0].going === false, listed[0]);

  const toggle = "select public.toggle_event_attendance($1) as going";
  const yes = await as<{ going: boolean }>(ids.bruno, toggle, [event.id]);
  check("confirmar presença", yes[0].going === true, yes);
  const people = await as(ids.carlos, "select * from public.event_people($1)", [event.id]);
  check("lista mostra quem vai", people.length === 2 && people.some((person) => person.nickname === "Bru"), people);
  const detail = await as(ids.bruno, "select * from public.get_event($1)", [event.id]);
  check("evento conta os confirmados", detail[0]?.going_count === 2 && detail[0]?.going === true, detail);
  const no = await as<{ going: boolean }>(ids.bruno, toggle, [event.id]);
  check("desistir de ir", no[0].going === false, no);

  await as(ids.bruno, "update public.events set name = 'Invadido' where id = $1", [event.id]);
  await as(ids.bruno, "delete from public.events where id = $1", [event.id]);
  const intact = await db.query<{ name: string }>("select name from public.events where id = $1", [event.id]);
  check("só quem criou edita e exclui", intact.rows[0]?.name === "Culto jovem", intact.rows);
  await as(ids.ana, "update public.events set name = 'Culto de jovens' where id = $1", [event.id]);
  const edited = await db.query<{ name: string }>("select name from public.events where id = $1", [event.id]);
  check("dono edita o evento", edited.rows[0]?.name === "Culto de jovens", edited.rows);

  await denied("evento não usa foto alheia", ids.ana, "update public.events set photo_paths = array[$2] where id = $1", [event.id, `${ids.bruno}/x.jpg`]);
  await denied("no máximo 3 fotos no evento", ids.ana, "update public.events set photo_paths = array[$2::text || '/1', $2::text || '/2', $2::text || '/3', $2::text || '/4'] where id = $1::uuid", [event.id, ids.ana]);
  await denied("não cria evento em nome de outra pessoa", ids.bruno, create, [ids.ana]);
  await denied("sem perfil não cria evento", ids.intruso, create, [ids.intruso]);
  await denied("anon não lista eventos", null, "select * from public.list_events()");
  await denied("membro não mexe em presença direto", ids.bruno, "insert into public.event_attendees (event_id, user_id) values ($1, $2)", [event.id, ids.bruno]);
  const ghost = await as(ids.intruso, "select * from public.list_events()");
  check("sem perfil não vê eventos", ghost.length === 0, ghost);

  await db.query("update public.events set starts_at = now() - interval '1 hour' where id = $1", [event.id]);
  await denied("evento que já começou não aceita confirmação", ids.bruno, toggle, [event.id]);

  // Eventos são do Pro ------------------------------------------------------
  await db.query("update public.events set starts_at = now() + interval '2 days' where id = $1", [event.id]);
  await db.query("update public.profiles set is_pro = false where id = $1", [ids.bruno]);

  const freeList = await as(ids.bruno, "select * from public.list_events()");
  check("free não lista eventos", freeList.length === 0, freeList);
  const freeDetail = await as(ids.bruno, "select * from public.get_event($1)", [event.id]);
  check("free não abre o evento", freeDetail.length === 0, freeDetail);
  const freePeople = await as(ids.bruno, "select * from public.event_people($1)", [event.id]);
  check("free não vê quem vai", freePeople.length === 0, freePeople);
  const freeToggle = await errorOf(ids.bruno, toggle, [event.id]);
  check("free não confirma presença", freeToggle === "pro_only", freeToggle);
  await denied("free não cria evento", ids.bruno, create, [ids.bruno]);
  const freeDirect = await as(ids.bruno, "select * from public.events");
  check("free não lê a tabela de eventos direto", freeDirect.length === 0, freeDirect);

  // O dono não perde o que criou quando o Pro vence: senão o evento ficaria órfão.
  await db.query("update public.profiles set is_pro = false where id = $1", [ids.ana]);
  const ownerDirect = await as(ids.ana, "select * from public.events");
  check("dono sem Pro ainda alcança o próprio evento", ownerDirect.length === 1, ownerDirect);

  await as(ids.ana, "delete from public.events where id = $1", [event.id]);
  const left = await db.query("select 1 from public.event_attendees where event_id = $1", [event.id]);
  check("excluir o evento leva as presenças", left.rows.length === 0, left.rows);

  await db.query("update public.profiles set is_pro = false");
}

async function testDeck() {
  // Bruno ainda não passou pela Dora: quem não foi visto vem antes de quem já foi.
  await db.query("insert into auth.users (id) values ($1)", [ids.dora]);
  await db.query(
    `insert into public.profiles (id, name, nickname, bio, gender, birth_date, photo_paths)
     values ($1::uuid, 'Dora', 'Dorinha', 'Oi', 'female', '2001-03-03', array[$1::text || '/d.jpg'])`,
    [ids.dora],
  );
  const order = await as<{ id: string }>(ids.bruno, "select id from public.discover_profiles()");
  check(
    "descoberta mostra quem não foi visto e esconde quem já foi curtido",
    order.length === 1 && order[0]?.id === ids.dora,
    order,
  );

  const relike = await as<{ m: boolean }>(ids.bruno, "select (public.record_swipe($1, 'like')->>'match')::boolean as m", [ids.ana]);
  check("curtir de novo não repete o match", relike[0].m === false, relike);
  await as(ids.bruno, "select public.record_swipe($1, 'pass')", [ids.ana]);
  const noMatch = await as(ids.ana, "select * from public.my_matches()");
  check("passar desfaz o match", noMatch.length === 0, noMatch);
  const back = await as<{ m: boolean }>(ids.bruno, "select (public.record_swipe($1, 'like')->>'match')::boolean as m", [ids.ana]);
  check("curtir depois de passar é match de novo", back[0].m === true, back);
  const swipes = await db.query<{ n: number }>("select count(*)::int as n from public.swipes where swiper_id = $1 and target_id = $2", [ids.bruno, ids.ana]);
  check("rever não duplica o swipe", swipes.rows[0].n === 1, swipes.rows);

  // Repetição: quem foi passado volta depois de 7 dias, quem foi curtido não volta.
  const deckOfBruno = () =>
    as<{ id: string }>(ids.bruno, "select id from public.discover_profiles()");
  const agePass = (interval: string) =>
    db.query(
      `update public.swipes set created_at = now() - interval '${interval}' where swiper_id = $1 and target_id = $2`,
      [ids.bruno, ids.dora],
    );

  await as(ids.bruno, "select public.record_swipe($1, 'pass')", [ids.dora]);
  const justPassed = await deckOfBruno();
  check("quem acabou de ser passado sai do deck", !justPassed.some(({ id }) => id === ids.dora), justPassed);

  await agePass("3 days");
  const tooSoon = await deckOfBruno();
  check("com 3 dias ainda não repete", !tooSoon.some(({ id }) => id === ids.dora), tooSoon);

  await agePass("8 days");
  const backAgain = await deckOfBruno();
  check("depois de 7 dias quem foi passado volta", backAgain.some(({ id }) => id === ids.dora), backAgain);

  await db.query(
    "update public.swipes set created_at = now() - interval '30 days' where swiper_id = $1 and target_id = $2",
    [ids.bruno, ids.ana],
  );
  const likedGone = await deckOfBruno();
  check("quem foi curtido não volta nem depois de 30 dias", !likedGone.some(({ id }) => id === ids.ana), likedGone);

  // Devolve o estado que os próximos testes esperam.
  await db.query(
    "update public.swipes set created_at = now() where swiper_id = $1 and target_id = $2",
    [ids.bruno, ids.ana],
  );
  await db.query("delete from public.swipes where swiper_id = $1 and target_id = $2", [ids.bruno, ids.dora]);
}

async function testStories() {
  const post = (uid: string | null, path: string) =>
    as<{ id: string }>(uid, "select public.post_story($1, 'image') as id", [path]);
  const feed = (uid: string) => as<{ id: string; user_id: string }>(uid, "select * from public.story_feed()");

  // Postar: sem limite para ninguém, desde que os stories deixaram de ser do Pro.
  const [story] = await post(ids.ana, `${ids.ana}/s1.jpg`);
  check("free posta story", Boolean(story?.id), story);
  const [second] = await post(ids.ana, `${ids.ana}/s2.jpg`);
  check("free posta o segundo no mesmo dia", Boolean(second?.id), second);

  // Só o primeiro vence: o resto do teste usa `next` como o story vivo da Ana.
  await db.query("update public.stories set created_at = now() - interval '25 hours' where id = $1", [story.id]);
  const [next] = await post(ids.ana, `${ids.ana}/s3.jpg`);
  check("free segue postando depois de 24 horas", Boolean(next?.id), next);

  await post(ids.bruno, `${ids.bruno}/s1.jpg`);
  await post(ids.bruno, `${ids.bruno}/s2.jpg`);
  const brunoStories = await feed(ids.bruno);
  check("free posta vários no mesmo dia", brunoStories.filter(({ user_id }) => user_id === ids.bruno).length === 2, brunoStories);

  const foreign = await errorOf(ids.carlos, "select public.post_story($1, 'image')", [`${ids.ana}/alheio.jpg`]);
  check("não posta arquivo de outra pessoa", foreign === "foreign_media", foreign);
  const ghost = await errorOf(ids.intruso, "select public.post_story($1, 'image')", [`${ids.intruso}/s.jpg`]);
  check("sem perfil não posta", ghost === "not_onboarded", ghost);
  const badType = await errorOf(ids.carlos, "select public.post_story($1, 'audio')", [`${ids.carlos}/s.mp3`]);
  check("tipo de mídia desconhecido é recusado", badType !== null, badType);

  // Acesso direto
  await denied("anon não posta story", null, "select public.post_story('a/b.jpg', 'image')");
  await denied("anon não lê stories", null, "select * from public.story_feed()");
  await denied("membro não lê stories direto", ids.ana, "select * from public.stories");
  await denied("membro não grava story direto", ids.ana, "insert into public.stories (user_id, media_path, media_type) values ($1, 'x', 'image')", [ids.ana]);
  await denied("membro não lê quem viu direto", ids.ana, "select * from public.story_views");
  await denied("membro não lê curtidas direto", ids.ana, "select * from public.story_likes");
  await denied("membro não forja visualização", ids.ana, "insert into public.story_views (story_id, viewer_id) values ($1, $2)", [next.id, ids.ana]);
  await denied("regra interna não é pública", ids.ana, "select public.can_view_story($1)", [next.id]);

  // Quem vê o quê: só a compatibilidade decide, o Pro não entra mais nisso.
  const freeFeed = await feed(ids.ana);
  check("free recebe o próprio story", freeFeed.some(({ user_id }) => user_id === ids.ana), freeFeed);
  const carlosFeed = await feed(ids.carlos);
  check("free recebe stories do sexo oposto", carlosFeed.some(({ user_id }) => user_id === ids.ana), carlosFeed);
  const brunoFeed = await feed(ids.bruno);
  check("story vencido sai do feed", !brunoFeed.some(({ id }) => id === story.id), brunoFeed);

  const sameGender = await feed(ids.carlos);
  check("ninguém recebe stories do mesmo sexo", !sameGender.some(({ user_id }) => user_id === ids.bruno), sameGender);

  const row = await as<{ has_story: boolean; id: string }>(ids.bruno, "select * from public.story_profiles()");
  check("quem tem story vem primeiro", row[0]?.id === ids.ana && row[0]?.has_story === true, row);

  // O carrossel listava qualquer perfil com foto, o que expunha todos os usuários do app.
  // O Carlos tem foto e nenhum story: não pode aparecer.
  const carousel = await as<{ id: string }>(ids.ana, "select id from public.story_profiles()");
  check(
    "só quem tem story ativo entra no carrossel",
    carousel.length === 1 && carousel[0].id === ids.bruno,
    carousel,
  );

  // Visualizações e curtidas
  await as(ids.carlos, "select public.view_story($1)", [next.id]);
  await as(ids.ana, "select public.view_story($1)", [next.id]);
  await as(ids.bruno, "select public.view_story($1)", [next.id]);
  await as(ids.bruno, "select public.view_story($1)", [next.id]);
  const audience = await as<{ user_id: string; liked: boolean }>(ids.ana, "select * from public.story_audience($1)", [next.id]);
  const viewers = audience.map(({ user_id }) => user_id);
  check(
    "dono vê quem viu, uma vez por pessoa",
    audience.length === 2 && viewers.includes(ids.bruno) && viewers.includes(ids.carlos),
    audience,
  );

  const toggle = () => as<{ liked: boolean }>(ids.bruno, "select public.toggle_story_like($1) as liked", [next.id]);
  check("curtir story", (await toggle())[0].liked === true);
  check("segundo toque descurte", (await toggle())[0].liked === false);
  check("terceiro toque curte de novo", (await toggle())[0].liked === true);

  const likedRow = await as<{ liked: boolean }>(ids.ana, "select * from public.story_audience($1)", [next.id]);
  check("dono vê quem curtiu", likedRow[0]?.liked === true, likedRow);
  const likedFeed = await as<{ id: string; liked: boolean }>(ids.bruno, "select * from public.story_feed()");
  check("feed sabe o que já foi curtido", likedFeed.find(({ id }) => id === next.id)?.liked === true, likedFeed);

  const freeLike = await as<{ liked: boolean }>(ids.carlos, "select public.toggle_story_like($1) as liked", [next.id]);
  check("free curte story", freeLike[0]?.liked === true, freeLike);
  const ownLike = await errorOf(ids.ana, "select public.toggle_story_like($1)", [next.id]);
  check("não curte o próprio story", ownLike === "invalid_story", ownLike);

  const stranger = await as(ids.bruno, "select * from public.story_audience($1)", [next.id]);
  check("só o dono vê a audiência", stranger.length === 0, stranger);

  await db.query("update public.stories set created_at = now() - interval '25 hours' where id = $1", [next.id]);
  const expired = await errorOf(ids.bruno, "select public.toggle_story_like($1)", [next.id]);
  check("story vencido não recebe curtida", expired === "invalid_story", expired);
}

async function testInsights() {
  await as(ids.bruno, "select public.record_profile_view($1)", [ids.ana]);
  await as(ids.bruno, "select public.record_profile_view($1)", [ids.ana]);
  await as(ids.ana, "select public.record_profile_view($1)", [ids.ana]);
  await as(ids.intruso, "select public.record_profile_view($1)", [ids.ana]);

  const views = await db.query<{ n: number }>("select count(*)::int as n from public.profile_views where profile_id = $1", [ids.ana]);
  check("visita conta uma vez por dia, sem contar a própria", views.rows[0].n === 1, views.rows);

  await denied("anon não registra visita", null, "select public.record_profile_view($1)", [ids.ana]);
  await denied("membro não lê visitas direto", ids.ana, "select * from public.profile_views");
  await denied("anon não vê métricas", null, "select * from public.my_insights()");

  // As métricas continuam de graça: o número de curtidas aparece para todo mundo. Quem são
  // essas pessoas é que voltou a ser do Pro.
  const insights = await as<{ profile_views: number | string; likes_received: number | string }>(ids.ana, "select * from public.my_insights()");
  check(
    "free vê visitas e curtidas",
    Number(insights[0]?.profile_views) === 1 && Number(insights[0]?.likes_received) === 1,
    insights,
  );

  const likersOf = (uid: string) => as<{ id: string; is_super: boolean }>(uid, "select * from public.my_likers()");

  const hidden = await likersOf(ids.ana);
  check("free não vê quem deu like comum", hidden.length === 0, hidden);

  // Super like fura o paywall: é o que faz o free saber que foi curtido.
  await db.query("update public.swipes set is_super = true where swiper_id = $1 and target_id = $2", [ids.bruno, ids.ana]);
  const superLiker = await likersOf(ids.ana);
  check("free vê quem deu super like", superLiker.length === 1 && superLiker[0].id === ids.bruno, superLiker);
  check("a lista marca o super like", superLiker[0]?.is_super === true, superLiker[0]);
  check("quem curtiu não expõe birth_date", !("birth_date" in superLiker[0]), superLiker[0]);

  await db.query("update public.swipes set is_super = false where swiper_id = $1 and target_id = $2", [ids.bruno, ids.ana]);
  await db.query("update public.profiles set is_pro = true where id = $1", [ids.ana]);
  const proLikers = await likersOf(ids.ana);
  check("Pro vê quem deu like comum", proLikers.length === 1 && proLikers[0].id === ids.bruno, proLikers);
  await db.query("update public.profiles set is_pro = false where id = $1", [ids.ana]);

  const ghostInsights = await as(ids.intruso, "select * from public.my_insights()");
  check("sem perfil não recebe métricas", ghostInsights.length === 0, ghostInsights);
}

async function testAds() {
  const adId = "00000000-0000-4000-8000-0000000000a1";
  const newAd = () =>
    db.query(
      `insert into public.ads (id, title, description, image_path, target_url)
       values ($1, 'Curso de louvor', 'Aulas toda semana', 'ads/a.jpg', 'https://wa.me/5511999990000')`,
      [adId],
    );
  const adsOf = (uid: string | null) =>
    as<{ id: string }>(uid, "select id from public.active_ads()");
  const countEvents = async (kind: string) =>
    (
      await db.query<{ n: number }>(
        "select count(*)::int as n from public.ad_events where ad_id = $1 and kind = $2",
        [adId, kind],
      )
    ).rows[0].n;

  await newAd();

  // Quem vê o quê
  const free = await adsOf(ids.ana);
  check("free recebe anúncio no deck", free.length === 1 && free[0].id === adId, free);

  await db.query("update public.profiles set is_pro = true where id = $1", [ids.ana]);
  const pro = await adsOf(ids.ana);
  check("Pro não recebe anúncio", pro.length === 0, pro);
  await db.query("update public.profiles set is_pro = false where id = $1", [ids.ana]);

  await db.query("update public.ads set active = false where id = $1", [adId]);
  const paused = await adsOf(ids.ana);
  check("anúncio pausado não aparece", paused.length === 0, paused);
  await db.query("update public.ads set active = true where id = $1", [adId]);

  const ghost = await adsOf(ids.intruso);
  check("sem perfil, nada de anúncio", ghost.length === 0, ghost);

  // Acesso direto
  await denied("anon não lê anúncios", null, "select * from public.active_ads()");
  await denied("membro não lê a tabela de anúncios", ids.ana, "select * from public.ads");
  await denied("membro não lê os eventos de anúncio", ids.ana, "select * from public.ad_events");
  await denied(
    "membro não cadastra anúncio",
    ids.ana,
    "insert into public.ads (title, description, image_path, target_url) values ('x', 'y', 'ads/x.jpg', 'https://a.bc')",
  );
  await denied(
    "membro não forja evento de anúncio",
    ids.ana,
    "insert into public.ad_events (ad_id, kind) values ($1, 'click')",
    [adId],
  );

  // Um link javascript: aqui viraria execução de script no app.
  let badUrl = false;
  try {
    await db.query(
      `insert into public.ads (title, description, image_path, target_url)
       values ('x', 'y', 'ads/x.jpg', 'javascript:alert(1)')`,
    );
  } catch {
    badUrl = true;
  }
  check("link que não é https é recusado", badUrl);

  // Métricas
  await as(ids.ana, "select public.record_ad_event($1, 'impression')", [adId]);
  await as(ids.ana, "select public.record_ad_event($1, 'impression')", [adId]);
  check("exibição conta uma vez por pessoa por dia", (await countEvents("impression")) === 1);

  await as(ids.bruno, "select public.record_ad_event($1, 'impression')", [adId]);
  check("cada pessoa conta a própria exibição", (await countEvents("impression")) === 2);

  await as(ids.ana, "select public.record_ad_event($1, 'click')", [adId]);
  await as(ids.ana, "select public.record_ad_event($1, 'click')", [adId]);
  check("clique conta todas as vezes", (await countEvents("click")) === 2);

  await db.query("update public.ads set active = false where id = $1", [adId]);
  await as(ids.ana, "select public.record_ad_event($1, 'click')", [adId]);
  check("anúncio pausado não gera evento", (await countEvents("click")) === 2);
  await db.query("update public.ads set active = true where id = $1", [adId]);

  await denied(
    "sem perfil não gera evento",
    ids.intruso,
    "select public.record_ad_event($1, 'click')",
    [adId],
  );
  await denied(
    "anon não gera evento",
    null,
    "select public.record_ad_event($1, 'click')",
    [adId],
  );

  // Excluir leva as métricas: para guardar histórico, o admin pausa em vez de excluir.
  await db.query("delete from public.ads where id = $1", [adId]);
  check("excluir o anúncio leva as métricas", (await countEvents("click")) === 0);
}

async function testLpLeads() {
  const leadId = "29112026-0307-00000000-0000-4000-8000-000000000001";
  await db.query(
    "insert into public.lp_leads (lead_id, name, age, attribution) values ($1, 'Fulana', 24, $2::text::jsonb)",
    [leadId, '{"utm_source":"meta"}'],
  );

  const saved = await db.query<{ age: number; utm: string }>(
    "select age, attribution ->> 'utm_source' as utm from public.lp_leads where lead_id = $1",
    [leadId],
  );
  check("lead da landing guarda idade e origem", saved.rows[0]?.age === 24 && saved.rows[0]?.utm === "meta", saved.rows);

  // O select da tela só oferece de 18 a 60, mas o POST do server action é alcançável
  // sem passar por ela: o limite precisa existir também aqui.
  for (const [label, age] of [["menor de 18 barrado", 17], ["maior de 60 barrado", 61]] as const) {
    const message = await errorOf(null, "insert into public.lp_leads (lead_id, name, age) values ($1, 'x y', $2)", [
      `29112026-0307-00000000-0000-4000-8000-00000000000${age === 17 ? "2" : "3"}`,
      age,
    ]);
    check(label, message !== null, message);
  }

  const badFormat = await errorOf(null, "insert into public.lp_leads (lead_id, name, age) values ($1, 'x y', 30)", [
    "29-11-2026-lead",
  ]);
  check("lead_id fora do formato barrado", badFormat !== null, badFormat);

  // A ponte com o cadastro: é por ela que o lead do anúncio reaparece quando a pessoa
  // volta para criar a conta.
  await db.query("update public.waitlist set lead_id = $1 where email = 'fulana@example.com'", [leadId]);
  const linked = await db.query<{ n: number }>(
    "select count(*)::int as n from public.waitlist w join public.lp_leads l on l.lead_id = w.lead_id",
  );
  check("cadastro cruza com o lead da landing", linked.rows[0].n === 1, linked.rows);
}

// Campos novos do perfil, denúncia e relato de bug.
//
// O que importa aqui: os três campos saem no perfil público e não no deck; a denúncia
// entra pelo cliente mas não volta por ele — nem para quem denunciou; e o alvo denunciado
// desaparece do deck de quem denunciou, e só dele.
async function testReports() {
  const admin = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => {
    await db.exec("set role service_role");
    try {
      return (await db.query<T>(sql, params)).rows;
    } finally {
      await db.exec("reset role");
    }
  };

  // Atividade na igreja, filhos e escolaridade
  await as(
    ids.ana,
    "update public.profiles set church_role = 'Baterista', children = 2, education = 'superior_completo' where id = $1",
    [ids.ana],
  );
  const seen = await as(ids.bruno, "select * from public.get_public_profile($1)", [ids.ana]);
  check(
    "perfil público traz igreja, filhos e escolaridade",
    seen[0]?.church_role === "Baterista" && seen[0]?.children === 2 && seen[0]?.education === "superior_completo",
    seen,
  );
  await denied("escolaridade fora da lista", ids.ana, "update public.profiles set education = 'doutorado' where id = $1", [ids.ana]);
  await denied("filhos fora do limite", ids.ana, "update public.profiles set children = 30 where id = $1", [ids.ana]);
  await denied("negativo não é número de filhos", ids.ana, "update public.profiles set children = -1 where id = $1", [ids.ana]);
  await denied("atividade na igreja gigante barrada", ids.ana, "update public.profiles set church_role = $2 where id = $1", [ids.ana, "x".repeat(41)]);
  // Zero filhos é resposta, e não ausência de resposta: é o que separa "não tenho" de
  // "não quis dizer".
  await as(ids.ana, "update public.profiles set children = 0 where id = $1", [ids.ana]);
  const noKids = await as(ids.bruno, "select children from public.get_public_profile($1)", [ids.ana]);
  check("zero filhos continua sendo uma resposta", noKids[0]?.children === 0, noKids);

  // O deck segue sem os campos novos: um card com dez linhas é um card que ninguém lê.
  // Os swipes da Ana saem de cena para o deck ter o que mostrar, e voltam no fim.
  const anaSwipes = await db.query<{ target_id: string; action: string; is_super: boolean; created_at: Date }>(
    "select target_id, action, is_super, created_at from public.swipes where swiper_id = $1",
    [ids.ana],
  );
  await db.query("delete from public.swipes where swiper_id = $1", [ids.ana]);

  const deck = await as(ids.ana, "select * from public.discover_profiles()");
  check(
    "o deck não carrega os campos novos",
    deck.length > 0 && !("education" in deck[0]) && !("children" in deck[0]) && !("church_role" in deck[0]),
    deck[0],
  );

  // Denúncia
  await denied("anon não denuncia", null, "insert into public.profile_reports (reporter_id, target_id, reason) values ($1, $2, 'outro')", [ids.ana, ids.bruno]);
  await denied("não denuncia a si mesmo", ids.ana, "insert into public.profile_reports (reporter_id, target_id, reason) values ($1, $1, 'outro')", [ids.ana]);
  await denied("não denuncia em nome de outra pessoa", ids.ana, "insert into public.profile_reports (reporter_id, target_id, reason) values ($1, $2, 'outro')", [ids.bruno, ids.carlos]);

  // Perfil que nem completou o cadastro não é denunciável: seria uma forma de descobrir
  // se um id existe.
  const bento = "00000000-0000-4000-8000-000000000005";
  await db.query("insert into auth.users (id) values ($1)", [bento]);
  await db.query("insert into public.profiles (id, name) values ($1, 'Bento')", [bento]);
  await denied("perfil incompleto não é denunciável", ids.ana, "insert into public.profile_reports (reporter_id, target_id, reason) values ($1, $2, 'outro')", [ids.ana, bento]);

  await as(
    ids.ana,
    "insert into public.profile_reports (reporter_id, target_id, reason, details) values ($1, $2, 'perfil_falso', 'As fotos são de outra pessoa')",
    [ids.ana, ids.carlos],
  );
  check("membro denuncia um perfil", true);
  await denied("a mesma denúncia não entra duas vezes", ids.ana, "insert into public.profile_reports (reporter_id, target_id, reason) values ($1, $2, 'golpe')", [ids.ana, ids.carlos]);
  await denied("ninguém lê as denúncias pelo cliente", ids.ana, "select * from public.profile_reports");
  await denied("nem quem foi denunciado lê", ids.carlos, "select * from public.profile_reports");
  await denied("cliente não marca denúncia como resolvida", ids.ana, "update public.profile_reports set resolved_at = now()");

  const afterReport = (await as(ids.ana, "select id from public.discover_profiles()")).map(({ id }) => id);
  check(
    "quem foi denunciado sai do deck de quem denunciou",
    !afterReport.includes(ids.carlos) && afterReport.includes(ids.bruno),
    afterReport,
  );
  const othersDeck = (await as(ids.dora, "select id from public.discover_profiles()")).map(({ id }) => id);
  check(
    "a denúncia de uma pessoa não esconde o perfil das outras",
    othersDeck.includes(ids.carlos),
    othersDeck,
  );

  // Relato de bug
  await denied("anon não relata bug", null, "insert into public.bug_reports (user_id, message) values ($1, 'quebrou')", [ids.ana]);
  await denied("não relata bug em nome de outra pessoa", ids.ana, "insert into public.bug_reports (user_id, message) values ($1, 'quebrou tudo')", [ids.bruno]);
  await denied("relato vazio barrado", ids.ana, "insert into public.bug_reports (user_id, message) values ($1, 'oi')", [ids.ana]);
  await as(
    ids.ana,
    "insert into public.bug_reports (user_id, message, path, user_agent) values ($1, 'A foto não sobe no iPhone', '/perfil/editar', 'iPhone')",
    [ids.ana],
  );
  check("membro relata um bug", true);
  await denied("ninguém lê os relatos pelo cliente", ids.ana, "select * from public.bug_reports");

  // As duas filas do painel
  await denied("cliente não chama admin_reports", ids.ana, "select * from public.admin_reports()");
  await denied("cliente não chama admin_bugs", ids.ana, "select * from public.admin_bugs()");

  const queue = await admin<{
    target_name: string;
    reporter_name: string;
    target_reports: number;
    target_blocked: boolean;
    resolved_at: Date | null;
  }>("select * from public.admin_reports()");
  check(
    "a fila do painel resolve os dois nomes e conta o histórico",
    queue.length === 1 &&
      queue[0].target_name === "Carlos" &&
      queue[0].reporter_name === "Ana" &&
      queue[0].target_reports === 1 &&
      queue[0].target_blocked === false &&
      queue[0].resolved_at === null,
    queue,
  );

  const bugs = await admin<{ user_name: string | null; path: string | null }>("select * from public.admin_bugs()");
  check("a fila de problemas traz o autor e a tela", bugs.length === 1 && bugs[0].user_name === "Ana" && bugs[0].path === "/perfil/editar", bugs);

  // Resolver é coisa do painel: tira da fila sem apagar o histórico.
  await admin("update public.profile_reports set resolved_at = now()");
  const resolved = await admin<{ resolved_at: Date | null }>("select resolved_at from public.profile_reports");
  check("o painel marca a denúncia como resolvida", resolved[0]?.resolved_at !== null, resolved);

  // Curtida nova: é o campo que decide se a notificação sai. A action é alcançável por
  // POST direto, então "curtiu de novo" não pode valer como curtida nova — seriam dez
  // notificações para a mesma pessoa com dez chamadas.
  const likedNow = async (action: string) =>
    (
      await as<{ l: boolean }>(
        ids.ana,
        `select (public.record_swipe($1, '${action}')->>'liked_now')::boolean as l`,
        [ids.bruno],
      )
    )[0].l;

  check("curtida nova avisa quem recebeu", (await likedNow("like")) === true);
  check("curtir de novo quem já estava curtido não avisa outra vez", (await likedNow("like")) === false);
  check("passar não avisa ninguém", (await likedNow("pass")) === false);
  check("voltar a curtir quem tinha sido dispensado avisa", (await likedNow("like")) === true);

  // Devolve o estado: o deck e os swipes da Ana são usados pelos testes seguintes.
  await db.query("delete from public.swipes where swiper_id = $1", [ids.ana]);
  await db.query("delete from public.profile_reports where reporter_id = $1", [ids.ana]);
  await db.query("delete from public.bug_reports where user_id = $1", [ids.ana]);
  await db.query("delete from public.profiles where id = $1", [bento]);
  await db.query("delete from auth.users where id = $1", [bento]);
  await db.query("update public.profiles set church_role = null, children = null, education = null where id = $1", [ids.ana]);
  for (const swipe of anaSwipes.rows) {
    await db.query(
      "insert into public.swipes (swiper_id, target_id, action, is_super, created_at) values ($1, $2, $3, $4, $5)",
      [ids.ana, swipe.target_id, swipe.action, swipe.is_super, swipe.created_at],
    );
  }
}

async function run() {
  await setup();

  const onboarded = await db.query<{ n: number }>(
    "select count(*)::int as n from public.profiles where onboarded_at is not null",
  );
  check("trigger marca perfis completos como prontos", onboarded.rows[0].n === 3, onboarded.rows);

  // Isolamento
  await denied("anon não lê waitlist", null, "select * from public.waitlist");
  await denied("anon não lê os leads da landing", null, "select * from public.lp_leads");
  await denied("membro não lê os leads da landing", ids.ana, "select * from public.lp_leads");
  await testLpLeads();
  await denied("anon não grava waitlist", null, "insert into public.waitlist (name, email, phone) values ('x y', 'x@y.z', '5511999999999')");
  await denied("membro não lê waitlist", ids.ana, "select * from public.waitlist");
  await denied("membro não lê swipes", ids.ana, "select * from public.swipes");
  await denied("membro não lê payment_events", ids.ana, "select * from public.payment_events");
  await denied("anon não chama discover", null, "select * from public.discover_profiles()");
  await denied("membro não insere perfil", ids.intruso, "insert into public.profiles (id, name) values ($1, 'x')", [ids.intruso]);

  const visible = await as(ids.ana, "select id from public.profiles");
  check("perfis: só o próprio", visible.length === 1 && visible[0].id === ids.ana, visible);

  // Colunas protegidas
  await denied("usuário não muda is_pro", ids.ana, "update public.profiles set is_pro = true where id = $1", [ids.ana]);
  await denied("usuário não muda onboarded_at", ids.ana, "update public.profiles set onboarded_at = now() where id = $1", [ids.ana]);

  // Regras de perfil
  await denied("menor de idade barrado", ids.ana, "update public.profiles set birth_date = current_date - 365 where id = $1", [ids.ana]);
  await denied("no máximo 2 fotos", ids.ana, "update public.profiles set photo_paths = array[$1::text || '/1', $1::text || '/2', $1::text || '/3'] where id = $1::uuid", [ids.ana]);
  await denied("mídia de outra pessoa barrada", ids.ana, "update public.profiles set video_path = $2 where id = $1", [ids.ana, `${ids.bruno}/v.mp4`]);
  await as(ids.ana, "update public.profiles set bio = 'Nova bio' where id = $1", [ids.ana]);
  const bio = await db.query<{ bio: string }>("select bio from public.profiles where id = $1", [ids.ana]);
  check("usuário edita a bio", bio.rows[0].bio === "Nova bio", bio.rows);
  await denied("cliente não marca o app como instalado", ids.ana, "update public.profiles set app_installed_at = now() where id = $1", [ids.ana]);

  // Localização e gostos
  const setHobbies = "update public.profiles set hobbies = $2::text::jsonb where id = $1";
  await as(ids.ana, "update public.profiles set state = 'SP', city = 'Santos', neighborhood = 'Gonzaga' where id = $1", [ids.ana]);
  await as(ids.ana, setHobbies, [ids.ana, '[{"emoji":"🏖","hobbie":"Praia"},{"emoji":"☕","hobbie":"Café"}]']);
  const seenProfile = await as(ids.bruno, "select * from public.get_public_profile($1)", [ids.ana]);
  check("perfil público traz localização e gostos", seenProfile[0]?.city === "Santos" && seenProfile[0]?.state === "SP" && seenProfile[0]?.neighborhood === "Gonzaga" && (seenProfile[0]?.hobbies as unknown[])?.length === 2, seenProfile);
  const seenInDeck = (await as(ids.bruno, "select * from public.discover_profiles()")).find((person) => person.id === ids.ana);
  check("descoberta traz localização e gostos", seenInDeck?.city === "Santos" && seenInDeck?.neighborhood === "Gonzaga" && (seenInDeck?.hobbies as unknown[])?.length === 2, seenInDeck);
  const anonDiscover = await db.query<{ granted: boolean }>("select has_function_privilege('anon', 'public.discover_profiles(integer)', 'execute') as granted");
  check("anon continua sem acesso à descoberta", anonDiscover.rows[0].granted === false, anonDiscover.rows);
  await denied("no máximo 3 gostos", ids.ana, setHobbies, [ids.ana, JSON.stringify(Array.from({ length: 4 }, (_, index) => ({ emoji: "🏖", hobbie: `Praia ${index}` })))]);
  await denied("gosto precisa de emoji e nome", ids.ana, setHobbies, [ids.ana, '[{"emoji":"🏖"}]']);
  await denied("gosto precisa ser objeto", ids.ana, setHobbies, [ids.ana, '["Praia"]']);
  await denied("gostos precisam ser uma lista", ids.ana, setHobbies, [ids.ana, '{"emoji":"🏖","hobbie":"Praia"}']);
  await denied("nome de gosto gigante barrado", ids.ana, setHobbies, [ids.ana, JSON.stringify([{ emoji: "🏖", hobbie: "x".repeat(31) }])]);
  await denied("estado precisa ser a sigla", ids.ana, "update public.profiles set state = 'São Paulo' where id = $1", [ids.ana]);

  // WhatsApp
  const contactsFree = await as(ids.ana, "select * from public.profile_contacts");
  check("não Pro só vê o próprio WhatsApp", contactsFree.length === 1 && contactsFree[0].user_id === ids.ana, contactsFree);
  await db.query("update public.profiles set is_pro = true where id = $1", [ids.ana]);
  const contactsPro = await as(ids.ana, "select * from public.profile_contacts");
  check("Pro vê os WhatsApps", contactsPro.length === 3, contactsPro);
  await db.query("update public.profiles set is_pro = false where id = $1", [ids.ana]);
  await as(ids.bruno, "update public.profile_contacts set whatsapp = '5511900000000' where user_id = $1", [ids.ana]);
  const untouched = await db.query<{ whatsapp: string }>("select whatsapp from public.profile_contacts where user_id = $1", [ids.ana]);
  check("não altera WhatsApp alheio", untouched.rows[0].whatsapp === "5511999990001", untouched.rows);

  // Descoberta
  const discover = await as(ids.ana, "select * from public.discover_profiles()");
  check("descoberta mostra o sexo oposto", discover.length === 2 && discover.every((p) => p.id !== ids.ana), discover);
  check("descoberta não expõe birth_date", !("birth_date" in discover[0]), discover[0]);
  check("idade calculada", typeof discover[0].age === "number" && (discover[0].age as number) >= 18, discover[0]);
  const stories = await as(ids.ana, "select * from public.story_profiles()");
  check("sem story ativo, o carrossel fica vazio", stories.length === 0, stories);
  const ghost = await as(ids.intruso, "select * from public.discover_profiles()");
  check("sem perfil, descoberta vazia", ghost.length === 0, ghost);

  // Swipes e match
  const first = await as<{ m: boolean }>(ids.ana, "select (public.record_swipe($1, 'like')->>'match')::boolean as m", [ids.bruno]);
  check("primeiro like não é match", first[0].m === false, first);
  const second = await as<{ m: boolean }>(ids.bruno, "select (public.record_swipe($1, 'like')->>'match')::boolean as m", [ids.ana]);
  check("like de volta é match", second[0].m === true, second);
  const pass = await as<{ m: boolean }>(ids.ana, "select (public.record_swipe($1, 'pass')->>'match')::boolean as m", [ids.carlos]);
  check("dispensar não é match", pass[0].m === false, pass);
  const afterSwipes = await as(ids.ana, "select * from public.discover_profiles()");
  // O deck não repete na hora: a volta do "pass" depois de 7 dias é testada em testDeck.
  check("quem acabou de ser swipado não volta para a descoberta", afterSwipes.length === 0, afterSwipes);
  const matches = await as(ids.ana, "select * from public.my_matches()");
  check("match aparece para os dois", matches.length === 1 && matches[0].id === ids.bruno, matches);
  await denied("não dá like em si", ids.ana, "select public.record_swipe($1, 'like')", [ids.ana]);
  await denied("não dá like no mesmo sexo", ids.bruno, "select public.record_swipe($1, 'like')", [ids.carlos]);
  await denied("sem perfil não dá like", ids.intruso, "select public.record_swipe($1, 'like')", [ids.ana]);

  const profile = await as(ids.ana, "select * from public.get_public_profile($1)", [ids.bruno]);
  check("perfil público marca o match", profile.length === 1 && profile[0].is_match === true, profile);
  check("perfil público não expõe birth_date", !("birth_date" in profile[0]), profile[0]);
  const outsider = await as(ids.intruso, "select * from public.get_public_profile($1)", [ids.ana]);
  check("sem perfil, nada de perfil público", outsider.length === 0, outsider);

  // Storage
  await as(ids.ana, "insert into storage.objects (bucket_id, name) values ('media', $1)", [`${ids.ana}/foto.jpg`]);
  check("upload na própria pasta", true);
  await denied("upload na pasta alheia", ids.ana, "insert into storage.objects (bucket_id, name) values ('media', $1)", [`${ids.bruno}/foto.jpg`]);
  await denied("sem perfil não faz upload", ids.intruso, "insert into storage.objects (bucket_id, name) values ('media', $1)", [`${ids.intruso}/foto.jpg`]);
  const objects = await as(ids.bruno, "select * from storage.objects");
  check("não lista arquivos alheios direto", objects.length === 0, objects);

  await testDeck();
  await testStories();
  await testInsights();
  await testCompatibility();
  await testAds();
  await testChat();
  await testEvents();
  await testLimits();
  await testDailyLogin();
  await testAdminMetrics();
  await testReports();
  await testDailyMessage();
  await testVideos();

  // Assinaturas
  await db.query("insert into public.subscriptions (user_id, checkout_id) values ($1, 'bill_1')", [ids.ana]);
  const mine = await as(ids.ana, "select * from public.subscriptions");
  const theirs = await as(ids.bruno, "select * from public.subscriptions");
  check("assinatura só para o dono", mine.length === 1 && theirs.length === 0, { mine, theirs });
  await denied("usuário não grava assinatura", ids.ana, "update public.subscriptions set status = 'active'");

  await testPrepaidPro();
  await testBlocking();

  console.log(failures === 0 ? "\nTudo certo." : `\n${failures} falha(s).`);
  process.exit(failures === 0 ? 0 : 1);
}

// Mensagem do dia: quem recebe, quem consegue desligar e por que não sai duas vezes no
// mesmo dia.
async function testDailyMessage() {
  const admin = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => {
    await db.exec("set role service_role");
    try {
      return (await db.query<T>(sql, params)).rows;
    } finally {
      await db.exec("reset role");
    }
  };

  const desligados = await db.query<{ n: number }>(
    "select count(*)::int as n from public.profiles where not daily_message",
  );
  check("a mensagem do dia começa ligada para todo mundo", desligados.rows[0]?.n === 0, desligados.rows);

  await db.query(
    `insert into public.push_subscriptions (endpoint, user_id, p256dh, auth) values
       ('https://fcm.exemplo/ana', $1, 'chave', 'auth'),
       ('https://fcm.exemplo/bruno', $2, 'chave', 'auth'),
       ('https://fcm.exemplo/carlos', $3, 'chave', 'auth')`,
    [ids.ana, ids.bruno, ids.carlos],
  );

  const alvos = async () =>
    (await admin<{ endpoint: string }>("select endpoint from public.daily_message_targets()")).map(
      ({ endpoint }) => endpoint,
    );

  const todos = await alvos();
  check(
    "quem autorizou notificação entra na lista de envio",
    ["ana", "bruno", "carlos"].every((nome) => todos.includes(`https://fcm.exemplo/${nome}`)),
    todos,
  );

  // Desligar pela tela de configurações.
  await as(ids.ana, "update public.profiles set daily_message = false where id = $1", [ids.ana]);
  const semAna = await alvos();
  check(
    "quem desliga para de receber",
    !semAna.includes("https://fcm.exemplo/ana") && semAna.includes("https://fcm.exemplo/bruno"),
    semAna,
  );

  // A RLS do perfil não deixa mexer na linha do outro: o update não acha a linha e não
  // altera nada, em vez de estourar.
  await as(ids.bruno, "update public.profiles set daily_message = false where id = $1", [ids.carlos]);
  const carlosLigado = await admin<{ daily_message: boolean }>(
    "select daily_message from public.profiles where id = $1",
    [ids.carlos],
  );
  check("ninguém desliga a mensagem do outro", carlosLigado[0]?.daily_message === true, carlosLigado);

  await db.query("update public.profiles set blocked_at = now() where id = $1", [ids.carlos]);
  const semCarlos = await alvos();
  check(
    "perfil bloqueado não recebe",
    !semCarlos.includes("https://fcm.exemplo/carlos"),
    semCarlos,
  );
  await db.query("update public.profiles set blocked_at = null where id = $1", [ids.carlos]);

  // `onboarded_at` é calculado pelo gatilho do perfil, então o jeito de deixar alguém no
  // meio do cadastro é tirar um campo obrigatório.
  await db.query("update public.profiles set bio = null where id = $1", [ids.bruno]);
  const semBruno = await alvos();
  check(
    "quem não terminou o cadastro não recebe",
    !semBruno.includes("https://fcm.exemplo/bruno"),
    semBruno,
  );
  await db.query("update public.profiles set bio = 'Oi' where id = $1", [ids.bruno]);

  await denied("usuário não lê a lista de envio", ids.ana, "select * from public.daily_message_targets()");
  await denied("usuário não lê o histórico da mensagem do dia", ids.ana, "select * from public.daily_messages");
  await denied(
    "usuário não grava no histórico da mensagem do dia",
    ids.ana,
    "insert into public.daily_messages (message_key) values ('salmos-23-1')",
  );

  await admin("insert into public.daily_messages (message_key) values ('salmos-23-1')");
  const hoje = await admin<{ sent_on: string; igual: boolean }>(
    "select sent_on, sent_on = public.today_br() as igual from public.daily_messages",
  );
  check("o registro nasce com a data de Brasília", hoje[0]?.igual === true, hoje);

  let repetiu = false;
  try {
    await admin("insert into public.daily_messages (message_key) values ('joao-3-16')");
    repetiu = true;
  } catch {
    repetiu = false;
  }
  check("a mensagem do dia não sai duas vezes no mesmo dia", !repetiu);

  // Estado de volta ao que era: o resto da suíte conta inscrições e perfis.
  await db.query("delete from public.push_subscriptions where endpoint like 'https://fcm.exemplo/%'");
  await db.query("delete from public.daily_messages");
  await db.query("update public.profiles set daily_message = true");
}

// A aba de vídeos: quem vê o quê, e quem pode cadastrar.
async function testVideos() {
  await db.query(
    `insert into public.videos (source, external_id, url, title, author) values
       ('youtube', 'dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'Louvor da manhã', 'Canal Jovem'),
       ('tiktok', '7312345678901234567', 'https://www.tiktok.com/@igreja/video/7312345678901234567', 'Palavra de hoje', '@igreja')`,
  );

  const vistos = await as<{ source: string }>(ids.ana, "select source from public.videos");
  check("membro vê os vídeos da aba", vistos.length === 2, vistos);

  await db.query("update public.videos set active = false where source = 'tiktok'");
  const semPausado = await as<{ source: string }>(ids.ana, "select source from public.videos");
  check(
    "vídeo pausado sai da aba na hora",
    semPausado.length === 1 && semPausado[0]?.source === "youtube",
    semPausado,
  );

  // Nem chega na RLS: anon não tem grant nenhum na tabela.
  await denied("anon não vê a aba de vídeos", null, "select * from public.videos");

  await db.query("update public.profiles set blocked_at = now() where id = $1", [ids.ana]);
  const deBloqueado = await as(ids.ana, "select * from public.videos");
  check("perfil bloqueado não vê a aba de vídeos", deBloqueado.length === 0, deBloqueado);
  await db.query("update public.profiles set blocked_at = null where id = $1", [ids.ana]);

  await denied(
    "usuário não cadastra vídeo",
    ids.ana,
    "insert into public.videos (source, external_id, url) values ('youtube', 'abc123', 'https://www.youtube.com/watch?v=abc123')",
  );
  await denied("usuário não pausa vídeo", ids.ana, "update public.videos set active = false");
  await denied("usuário não apaga vídeo", ids.ana, "delete from public.videos");

  let repetiu = false;
  try {
    await db.query(
      `insert into public.videos (source, external_id, url)
       values ('youtube', 'dQw4w9WgXcQ', 'https://www.youtube.com/shorts/dQw4w9WgXcQ')`,
    );
    repetiu = true;
  } catch {
    repetiu = false;
  }
  check("o mesmo vídeo não entra duas vezes", !repetiu);

  let linkRuim = false;
  try {
    await db.query(
      "insert into public.videos (source, external_id, url) values ('youtube', 'xyz789', 'javascript:alert(1)')",
    );
    linkRuim = true;
  } catch {
    linkRuim = false;
  }
  check("o banco recusa link que não é https", !linkRuim);

  await db.query("delete from public.videos");
}

// Bloqueio. Sem a fila de aprovação, é a única forma de tirar alguém da plataforma —
// e só vale se cortar o acesso aos DADOS, não só a navegação do app.
async function testBlocking() {
  const member = async (uid: string) => {
    await db.query("select set_config('request.jwt.claims', $1, false)", [
      JSON.stringify({ sub: uid, role: "authenticated" }),
    ]);
    return (await db.query<{ ok: boolean }>("select public.is_member() as ok")).rows[0].ok;
  };

  await db.query("update public.profiles set blocked_at = null");
  check("perfil normal é membro", await member(ids.ana));

  await db.query("update public.profiles set blocked_at = now() where id = $1", [ids.ana]);
  check("bloqueado deixa de ser membro", (await member(ids.ana)) === false);
  check("bloquear um não afeta os outros", await member(ids.bruno));

  // O perfil continua existindo: bloquear não é apagar.
  const still = await db.query<{ n: number }>(
    "select count(*)::int as n from public.profiles where id = $1",
    [ids.ana],
  );
  check("bloquear não apaga o perfil", still.rows[0].n === 1);

  await db.query("update public.profiles set blocked_at = null where id = $1", [ids.ana]);
  check("desbloquear devolve o acesso", await member(ids.ana));

  await db.query("reset role");
  await db.query("select set_config('request.jwt.claims', null, false)");
}

// Pro pré-pago. Se estas regras falharem, quem pagou uma vez fica Pro para sempre de
// graça — é o risco que a cobrança avulsa cria, já que ela nunca manda cancelamento.
async function testPrepaidPro() {
  const until = async (uid: string) =>
    (await db.query<{ pro_until: Date | null; is_pro: boolean }>(
      "select pro_until, is_pro from public.profiles where id = $1",
      [uid],
    )).rows[0];

  const proFor = async (uid: string) => {
    await db.query("select set_config('request.jwt.claims', $1, false)", [
      JSON.stringify({ sub: uid, role: "authenticated" }),
    ]);
    return (await db.query<{ is_pro: boolean }>("select public.is_pro() as is_pro")).rows[0].is_pro;
  };

  await db.query("update public.profiles set is_pro = false, pro_until = null");

  // Primeira compra: 30 dias a partir de agora.
  await db.query("select public.grant_pro_days($1, 30)", [ids.ana]);
  const first = await until(ids.ana);
  const days = (first.pro_until!.getTime() - Date.now()) / 86400000;
  check("pagamento dá 30 dias de Pro", first.is_pro && days > 29.9 && days < 30.1, days);
  check("quem pagou tem acesso Pro", await proFor(ids.ana));

  // Renovar antes de vencer soma ao que falta, em vez de jogar fora.
  await db.query("select public.grant_pro_days($1, 30)", [ids.ana]);
  const renewed = await until(ids.ana);
  const total = (renewed.pro_until!.getTime() - Date.now()) / 86400000;
  check("renovar antes de vencer soma os dias", total > 59.9 && total < 60.1, total);

  // Vencido: o acesso cai na hora, mesmo com o booleano ainda ligado.
  await db.query(
    "update public.profiles set is_pro = true, pro_until = now() - interval '1 day' where id = $1",
    [ids.ana],
  );
  check("vencido perde o acesso mesmo com is_pro ligado", (await proFor(ids.ana)) === false);

  // A limpeza desliga o booleano que as outras telas leem.
  const cleaned = (await db.query<{ expire_pro: number }>("select public.expire_pro()")).rows[0];
  check("expire_pro desliga quem venceu", cleaned.expire_pro === 1, cleaned);
  check("depois da limpeza o perfil não é mais Pro", (await until(ids.ana)).is_pro === false);

  // Pro sem validade é o da equipe e a assinatura recorrente antiga: não pode expirar.
  await db.query("update public.profiles set is_pro = true, pro_until = null where id = $1", [
    ids.bruno,
  ]);
  const lifetime = (await db.query<{ expire_pro: number }>("select public.expire_pro()")).rows[0];
  check("Pro sem validade não é expirado", lifetime.expire_pro === 0, lifetime);
  check("Pro sem validade mantém o acesso", await proFor(ids.bruno));

  await denied(
    "usuário não se dá Pro sozinho",
    ids.carlos,
    "select public.grant_pro_days($1, 30)",
    [ids.carlos],
  );

  // Quem chama de verdade é o webhook, com a chave de serviço. Fechar a função para
  // PUBLIC sem abrir para o service_role deixaria o pagamento confirmar e o Pro não
  // ligar — foi o que aconteceu, e o teste acima não pegava porque roda como superusuário.
  await db.exec("set role service_role");
  try {
    await db.query("select public.grant_pro_days($1, 30)", [ids.dora]);
    await db.query("select public.expire_pro()");
    check("service_role consegue liberar e expirar o Pro", true);
  } catch (error) {
    check("service_role consegue liberar e expirar o Pro", false, String(error));
  } finally {
    await db.exec("reset role");
  }

  await db.query("reset role");
  await db.query("select set_config('request.jwt.claims', null, false)");
  await db.query("update public.profiles set is_pro = false, pro_until = null");
}

// Painel admin: o histórico de acesso e as agregações da tela. O que importa aqui é que
// nada disso seja alcançável pelo cliente — as funções leem a base inteira — e que o
// check-in de verdade deixe rastro, porque é ele que alimenta a série de ativos.
async function testAdminMetrics() {
  const admin = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => {
    await db.exec("set role service_role");
    try {
      return (await db.query<T>(sql, params)).rows;
    } finally {
      await db.exec("reset role");
    }
  };

  // O cliente não chega a nenhuma delas.
  for (const [label, sql] of [
    ["admin_metrics", "select public.admin_metrics()"],
    ["admin_daily", "select * from public.admin_daily(7)"],
    ["admin_sources", "select * from public.admin_sources()"],
    ["admin_logins", "select * from public.admin_logins(10)"],
  ] as const) {
    await denied(`membro não chama ${label}`, ids.ana, sql);
    await denied(`anon não chama ${label}`, null, sql);
  }
  await denied("membro não lê o histórico de acesso", ids.ana, "select * from public.logins");
  await denied("anon não lê o histórico de acesso", null, "select * from public.logins");
  await denied("membro não inventa acesso", ids.ana, "insert into public.logins (user_id, day) values ($1, public.today_br())", [ids.ana]);

  // O check-in registra o dia. Sem isto não há série de ativos nenhuma.
  await db.query("delete from public.logins where user_id = $1", [ids.ana]);
  await as(ids.ana, "select public.check_in()");
  await as(ids.ana, "select public.check_in()");
  const logged = await admin<{ n: number }>(
    "select count(*)::int as n from public.logins where user_id = $1 and day = public.today_br()",
    [ids.ana],
  );
  check("check-in deixa um acesso por dia, não um por abertura", logged[0].n === 1, logged);

  // Região sai da UF, e UF desconhecida não inventa região.
  const regions = await admin<{ sp: string; ba: string; zz: string | null }>(
    "select public.region_of('SP') as sp, public.region_of('BA') as ba, public.region_of('ZZ') as zz",
  );
  check(
    "região sai da UF",
    regions[0].sp === "Sudeste" && regions[0].ba === "Nordeste" && regions[0].zz === null,
    regions,
  );

  // O Pro vencido não entra na conta, mesmo com o booleano ligado: é o número que o
  // painel mostra em destaque, e inflá-lo é pior do que não mostrá-lo.
  await db.query(
    "update public.profiles set is_pro = true, pro_until = now() - interval '1 day' where id = $1",
    [ids.carlos],
  );
  const expired = await admin<{ r: { totals: { pro: number } } }>("select public.admin_metrics() as r");
  check("Pro vencido não conta no painel", expired[0].r.totals.pro === 0, expired[0].r.totals);
  await db.query("update public.profiles set is_pro = false, pro_until = null where id = $1", [ids.carlos]);

  // A série cobre todos os dias do intervalo, inclusive os de zero.
  const daily = await admin<{ day: Date; actives: number }>("select * from public.admin_daily(7)");
  check("a série diária traz o intervalo inteiro, com os dias vazios", daily.length === 7, daily.length);
  check("o último dia da série é hoje e tem o acesso de agora", daily[6].actives >= 1, daily[6]);

  // Faixa de idade, estado e estágio do cadastro: os três cortes da tela.
  const metrics = await admin<{
    r: {
      totals: { signups: number; onboarded: number; incomplete: number };
      stages: { pwa: number; navegador: number; abandonado: number };
      bands: { band: string; total: number }[];
      states: { uf: string; total: number }[];
    };
  }>("select public.admin_metrics() as r");
  const { totals, stages, bands, states } = metrics[0].r;
  check(
    "cadastro completo e incompleto somam o total",
    totals.onboarded + totals.incomplete === totals.signups,
    totals,
  );
  check(
    "os três estágios somam o total de cadastros",
    stages.pwa + stages.navegador + stages.abandonado === totals.signups,
    stages,
  );
  check("as sete faixas de idade sempre aparecem", bands.length === 7, bands.map((b) => b.band));
  check(
    "a soma das faixas é o total de cadastros",
    bands.reduce((sum, b) => sum + b.total, 0) === totals.signups,
    bands,
  );
  check("o corte por estado vem do maior para o menor", states.every((s, i) => i === 0 || states[i - 1].total >= s.total), states);

  // Origem: o lead da /lp e o cadastro da landing caem na mesma linha quando a utm é a
  // mesma. Era o ponto da função — dois relatórios separados não respondem nada.
  await db.query(
    `insert into public.lp_leads (lead_id, name, age, attribution)
     values ('01122026-1200-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', 'Dani', 25, '{"utm_source":"insta_reels"}'::jsonb),
            -- Sem utm: quem chegou pelo link direto, que é a maioria fora de campanha.
            ('01122026-1201-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeef', 'Edu', 30, '{}'::jsonb)`,
  );
  await db.query(
    `update public.waitlist set attribution = '{"utm_source":"insta_reels"}'::jsonb where email = 'fulana@example.com'`,
  );
  const sources = await admin<{
    source: string;
    leads: number;
    forms: number;
    signups: number;
  }>("select * from public.admin_sources()");
  const reels = sources.find((row) => row.source === "insta_reels");
  check("origem junta lead da /lp e formulário na mesma linha", reels?.leads === 1 && reels?.forms === 1, sources);
  // Formulário preenchido não é conta criada: a linha da lista de espera do teste nunca
  // virou usuário, e contar as duas coisas como "cadastro" fazia o painel mostrar dois
  // números diferentes para a mesma palavra.
  check("formulário sem conta não conta como cadastro", reels?.signups === 0, sources);
  const direct = sources.find((row) => row.source === "direto");
  check("quem não tem utm cai em 'direto'", direct?.leads === 1, sources);
  await db.query("delete from public.lp_leads where name in ('Dani', 'Edu')");
  await db.query("update public.waitlist set attribution = '{}'::jsonb where email = 'fulana@example.com'");

  // Quem nunca abriu o app fica no fim da lista, e não de fora dela.
  const access = await admin<{ name: string; last_at: Date | null }>("select * from public.admin_logins(50)");
  check("a lista de acesso traz todo mundo", access.length >= 3, access.length);
  const firstNever = access.findIndex((row) => row.last_at === null);
  check(
    "quem nunca abriu o app vai para o fim, sem sair da lista",
    firstNever === -1 || access.slice(firstNever).every((row) => row.last_at === null),
    access.map((row) => [row.name, row.last_at]),
  );
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
