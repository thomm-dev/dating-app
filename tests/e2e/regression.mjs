// Regressão de ponta a ponta. Rode com `npm run test:e2e`, que sobe tudo isto antes.
import { execSync } from "node:child_process";
import { createECDH, randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import sharp from "sharp";

const here = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(here, "../..");

const APP = process.env.E2E_APP_URL;
const BACKEND = process.env.E2E_BACKEND_URL;
const output = path.join(here, ".output");
const shots = path.join(output, "shots");
mkdirSync(shots, { recursive: true });

const stamp = Date.now();
const EMAIL = `joao.${stamp}@exemplo.com`;
const PASSWORD = "senha-forte-1";

let failures = 0;
function check(label, ok, detail) {
  if (!ok) failures += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${!ok && detail !== undefined ? ` -> ${JSON.stringify(detail)}` : ""}`);
}

async function sql(query) {
  const response = await fetch(`${BACKEND}/__sql`, { method: "POST", body: query });
  return response.json();
}

// Chromium do próprio Playwright: não depende do Chrome instalado na máquina.
const browser = await chromium.launch({ headless: true });

const mobile = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  locale: "pt-BR",
  timezoneId: "America/Sao_Paulo",
};

const problems = [];
function watch(page, label) {
  page.on("pageerror", (error) => problems.push(`${label} pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(`${label} console: ${message.text()} @ ${message.location().url}`);
  });
}

const shot = (page, name) => page.screenshot({ path: path.join(shots, `${name}.png`) });

// ---- mídia de teste
const photoPath = path.join(output, "foto.jpg");
await sharp({
  create: { width: 1800, height: 2400, channels: 3, background: { r: 200, g: 90, b: 110 } },
})
  .jpeg()
  .toFile(photoPath);

const videoPath = path.join(here, "fixtures/video.webm");

// ---- LP e lista de espera
const visitor = await browser.newContext(mobile);

// A página-ponte do tráfego pago: nome e idade antes do grupo do WhatsApp. Roda no mesmo
// contexto do cadastro mais abaixo de propósito — é o `localStorage` compartilhado que
// carrega o lead_id daqui até lá, e é justamente essa ponte que precisa de teste.
const bridge = await visitor.newPage();
watch(bridge, "bridge");
// O teste não abre o WhatsApp de verdade, só confirma que o navegador foi mandado para lá.
await bridge.route("https://chat.whatsapp.com/**", (route) =>
  route.fulfill({ status: 200, contentType: "text/html", body: "<h1>grupo</h1>" }),
);
await bridge.goto(`${APP}/lp?utm_source=meta&utm_campaign=ponte`);
await bridge.waitForLoadState("networkidle");
await bridge.locator("main button").first().click();
await bridge.getByRole("dialog").waitFor();
await shot(bridge, "00-lp-ponte");
check("a ponte pede os dados antes de soltar o grupo", await bridge.getByRole("dialog").isVisible());

const ages = await bridge.locator('select[name="age"] option').allInnerTexts();
check("o select vai de 18 a 60 anos", ages.length === 44 && ages[1] === "18 anos" && ages.at(-1) === "60 anos", ages);

await bridge.getByLabel("SEU NOME").fill("João Pedro");
await bridge.selectOption('select[name="age"]', "27");
await bridge.locator('form button[type="submit"]').click();
await bridge.getByText("Tudo certo!").waitFor();
await shot(bridge, "00-lp-ponte-sucesso");

const lead = await sql("select lead_id, name, age, attribution->>'utm_source' as utm from lp_leads order by created_at desc limit 1");
check("a ponte grava nome, idade e origem", lead[0]?.name === "João Pedro" && lead[0]?.age === 27 && lead[0]?.utm === "meta", lead);
check(
  "o lead_id é o carimbo UTC seguido de um uuid",
  /^[0-9]{8}-[0-9]{4}-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(lead[0]?.lead_id ?? ""),
  lead,
);

// 27 anos: grupo dos mais novos. O link na tela, e não só a URL final, porque é ele que
// salva a pessoa quando o navegador bloqueia a navegação automática.
check(
  "lead de 18 a 29 anos recebe o grupo dos mais novos",
  (await bridge.getByRole("link", { name: "Entrar no grupo agora" }).getAttribute("href")) ===
    "https://chat.whatsapp.com/E2E-GRUPO-JOVEM",
);
await bridge.waitForURL(/chat\.whatsapp\.com/, { timeout: 15000 });
check("depois do formulário a pessoa vai para o grupo", bridge.url().includes("E2E-GRUPO-JOVEM"), bridge.url());
await bridge.close();

// A outra faixa, em contexto próprio: no mesmo, este lead sobrescreveria no `localStorage`
// o id que o cadastro mais abaixo precisa encontrar.
const olderContext = await browser.newContext(mobile);
const older = await olderContext.newPage();
watch(older, "bridge-30mais");
await older.route("https://chat.whatsapp.com/**", (route) =>
  route.fulfill({ status: 200, contentType: "text/html", body: "<h1>grupo</h1>" }),
);
await older.goto(`${APP}/lp`);
await older.waitForLoadState("networkidle");
await older.locator("main button").first().click();
await older.getByRole("dialog").waitFor();
await older.getByLabel("SEU NOME").fill("Maria Helena");
await older.selectOption('select[name="age"]', "35");
await older.locator('form button[type="submit"]').click();
await older.getByText("Tudo certo!").waitFor();
check(
  "lead de 30+ recebe o outro grupo",
  (await older.getByRole("link", { name: "Entrar no grupo agora" }).getAttribute("href")) ===
    "https://chat.whatsapp.com/E2E-GRUPO-30MAIS",
);
await olderContext.close();

const lp = await visitor.newPage();
watch(lp, "lp");
await lp.goto(APP);
await lp.waitForLoadState("networkidle");
await shot(lp, "01-lp");
check("LP mostra o fundo de céu", (await lp.locator("main picture img").count()) === 1);

// O formulário não fica mais na dobra: a LP tem um alvo só, e ele abre a folha.
// Por testid, e não pelo rótulo: a chamada do botão é copy de campanha e muda sempre.
await lp.locator('[data-testid="waitlist-cta"]').first().click();
await lp.getByRole("dialog").waitFor();
check("o botão abre a folha do cadastro", await lp.getByRole("dialog").isVisible());

await lp.getByLabel("Nome").fill("João Pedro");
await lp.getByLabel("E-mail").fill(EMAIL);
await lp.getByLabel("WhatsApp").fill("1199");
await lp.getByRole("checkbox").check();
// Pelo type, e não pelo rótulo: o texto do envio também é copy e já mudou uma vez.
await lp.locator('form button[type="submit"]').click();
await lp.locator('form [role="alert"]').waitFor();
check("telefone inválido mostra erro", (await lp.locator('form [role="alert"]').innerText()).includes("DDD"));
check("erro mantém o nome digitado", (await lp.getByLabel("Nome").inputValue()) === "João Pedro");
check("erro mantém o aceite", await lp.getByRole("checkbox").isChecked());

// O sucesso não passa mais pelo e-mail: leva direto à tela de criar a senha. O e-mail do
// convite continua saindo, mas como segunda chance — ninguém precisa dele para entrar.
await lp.getByLabel("WhatsApp").fill("11912345678");
await lp.locator('form button[type="submit"]').click();
await lp.getByText("Recebemos o seu cadastro").waitFor();
await shot(lp, "02-lp-sucesso");
check(
  "o sucesso já oferece criar a senha",
  (await lp.getByRole("link", { name: "Criar minha senha agora" }).getAttribute("href"))?.includes(
    "/convite/",
  ),
);
await lp.waitForURL(/\/convite\//, { timeout: 15000 });
check("sucesso leva direto para a tela da senha", lp.url().includes("/convite/"));
// O grupo saiu do caminho do cadastro e passou a ficar embaixo do formulário da senha: a
// conta vem primeiro. A faixa continua saindo da idade do lead da /lp que o navegador
// trouxe guardado — 27 anos, lá em cima — e não de uma variável única.
check(
  "a tela da senha oferece o grupo da faixa do lead",
  (await lp
    .getByRole("link", { name: "Entrar também no grupo do WhatsApp" })
    .getAttribute("href")) === "https://chat.whatsapp.com/E2E-GRUPO-JOVEM",
);
// Sem aprovação humana: o cadastro já sai aprovado e com convite emitido na hora.
const signedUp = await sql(`select status, invite_token_hash, approved_at from waitlist where email='${EMAIL}'`);
check("cadastro já sai aprovado, sem passar por admin", signedUp[0]?.status === "approved", signedUp);
check("convite é emitido no próprio cadastro", Boolean(signedUp[0]?.invite_token_hash && signedUp[0]?.approved_at), signedUp);
// O fio que liga o anúncio à conta: o id nasceu na /lp, ficou no navegador e reapareceu
// no cadastro. Sem ele, o lead que a campanha pagou e a pessoa que entrou no app seriam
// duas linhas sem nada em comum.
const linkedLead = await sql(`select lead_id from waitlist where email='${EMAIL}'`);
check("o cadastro guarda o lead que veio da ponte", linkedLead[0]?.lead_id === lead[0]?.lead_id, linkedLead);

// ---- admin
const adminContext = await browser.newContext(mobile);
const admin = await adminContext.newPage();
watch(admin, "admin");

await admin.goto(`${APP}/admin`);
await admin.waitForURL("**/entrar**");
check("admin sem sessão vai para o login", admin.url().includes("/entrar"));

await admin.getByLabel("E-mail").fill("admin@exemplo.com");
await admin.getByLabel("Senha").fill("errada-123");
await admin.getByRole("button", { name: "Entrar" }).click();
await admin.getByText("E-mail ou senha incorretos.").waitFor();
check("senha errada mantém o e-mail", (await admin.getByLabel("E-mail").inputValue()) === "admin@exemplo.com");
await shot(admin, "03-login-erro");
check("login tem o gradiente animado", (await admin.locator("main > .animate-brand-gradient:visible").count()) === 1);

await admin.getByLabel("Senha").fill("nova-senha-admin");
await admin.getByRole("button", { name: "Entrar" }).click();
await admin.waitForURL("**/admin");

// O login leva ao painel de métricas. Os números saem das funções de agregação do banco,
// então esta tela quebra sem a migration — e quebrar em silêncio, mostrando o aviso de
// erro, é exatamente o que ninguém perceberia.
await admin.getByText("Cadastros", { exact: true }).first().waitFor();
check(
  "o painel carrega os números em vez do aviso de erro",
  (await admin.getByText("Não deu para carregar os números.").count()) === 0,
);
const signupsShown = await admin.locator("main p.text-5xl, main p.text-6xl").first().innerText();
check("o painel conta os cadastros", Number(signupsShown.replace(/\D/g, "")) >= 1, signupsShown);
check(
  "todo gráfico traz a tabela ao lado",
  (await admin.getByText("Ver os números").count()) >= 4,
);
await shot(admin, "04-admin-metricas");

await admin.getByRole("link", { name: "Usuários" }).click();
await admin.waitForURL("**/admin/usuarios");
await admin.getByText("João Pedro").waitFor();
await shot(admin, "04-admin");

check("painel não oferece mais aprovar", (await admin.getByRole("button", { name: "Aprovar" }).count()) === 0);

// O token só existe em claro no momento em que é gerado: o banco guarda o hash. Para o
// teste seguir até a criação de senha, reemite o link pelo painel.
await admin.getByRole("listitem").filter({ hasText: "João Pedro" }).getByRole("button", { name: "Gerar novo link" }).click();
await admin.getByRole("dialog").waitFor();
await shot(admin, "05-admin-convite");
const inviteUrl = await admin.getByLabel("Link do convite").inputValue();
check("convite gerado", inviteUrl.startsWith(`${APP}/convite/`), inviteUrl);
await admin.getByRole("button", { name: "Fechar" }).click();

// ---- outras ações do admin
const insertWaitlist = (name, email, phone) =>
  sql(`insert into waitlist (name, email, phone) values ('${name}', '${email}', '${phone}')`);
await insertWaitlist("Recusada Silva", `recusada.${stamp}@exemplo.com`, "5511911111111");
await insertWaitlist("Nova Tentativa", `nova.${stamp}@exemplo.com`, "5511922222222");
await admin.reload();

await admin.getByRole("listitem").filter({ hasText: "Recusada Silva" }).getByRole("button", { name: "Bloquear" }).click();
await admin.getByText("Recusada Silva").waitFor({ state: "hidden" });
const rejected = await sql(`select status from waitlist where email='recusada.${stamp}@exemplo.com'`);
check("bloquear tira quem ainda não tem conta", rejected[0].status === "rejected", rejected);

await admin.getByRole("listitem").filter({ hasText: "Nova Tentativa" }).getByRole("button", { name: "Gerar novo link" }).click();
await admin.getByRole("dialog").waitFor();
const firstLink = await admin.getByLabel("Link do convite").inputValue();
await admin.getByRole("button", { name: "Fechar" }).click();
await admin.getByRole("link", { name: /Aprovados/ }).click();
await admin.waitForURL("**/admin/usuarios?status=aprovados");
await admin.getByRole("listitem").filter({ hasText: "Nova Tentativa" }).getByRole("button", { name: "Gerar novo link" }).click();
await admin.getByRole("dialog").waitFor();
const secondLink = await admin.getByLabel("Link do convite").inputValue();
await admin.getByRole("button", { name: "Fechar" }).click();
check("novo link é outro", firstLink !== secondLink);
{
  const context = await browser.newContext(mobile);
  const page = await context.newPage();
  await page.goto(firstLink);
  await page.getByText("Esse convite não vale mais").waitFor();
  await page.goto(secondLink);
  await page.getByText("Falta só a sua senha, Nova").waitFor();
  check("link antigo morre quando sai um novo", true);
  await context.close();
}

// ---- convite
const userContext = await browser.newContext(mobile);
const user = await userContext.newPage();
watch(user, "user");

await user.goto(`${APP}/convite/token-que-nao-existe`);
await user.getByText("Esse convite não vale mais").waitFor();
check("convite inválido é recusado", true);

await user.goto(inviteUrl);
await user.getByText("Falta só a sua senha, João").waitFor();
await shot(user, "06-convite");
await user.getByLabel("Crie uma senha").fill(PASSWORD).catch(async () => {
  await user.locator('input[name="password"]').fill(PASSWORD);
});
await user.locator('input[name="confirm"]').fill(PASSWORD);
await user.getByRole("button").first().click();
await user.waitForURL("**/perfil/editar");
check("senha criada leva para o perfil", user.url().endsWith("/perfil/editar"));

const reuse = await browser.newContext(mobile);
const reusePage = await reuse.newPage();
await reusePage.goto(inviteUrl);
await reusePage.getByText("Esse convite não vale mais").waitFor();
check("convite usado não vale de novo", true);
await reuse.close();

await user.goto(`${APP}/inicio`);
await user.waitForURL("**/perfil/editar");
check("home bloqueada sem perfil completo", user.url().endsWith("/perfil/editar"));

// ---- onboarding
await user.getByLabel("Apelido").waitFor();
await shot(user, "07-onboarding-vazio");

await user.locator('input[accept="image/*"]').first().setInputFiles(photoPath);
await user.locator('input[name="photo_paths"]').first().waitFor({ state: "attached" });
await user.locator('input[accept^="video/"]').setInputFiles(videoPath);
await user.locator('input[name="video_path"]').waitFor({ state: "attached", timeout: 15000 });

const uploaded = await (await fetch(`${BACKEND}/__files`)).json();
const userId = (await sql(`select user_id from waitlist where email='${EMAIL}'`))[0].user_id;
const ownFiles = uploaded.filter((key) => key.includes(userId));
check("foto e vídeo foram para o Storage", ownFiles.length === 2, ownFiles);

await user.getByLabel("Apelido").fill("Jota");
await user.getByLabel("Bio").fill("Louvor, futebol e café. Procuro alguém para caminhar junto.");
await user.getByText("Homem", { exact: true }).click();
await user.getByLabel("Data de nascimento").fill("2015-01-01");
await user.getByLabel("Estado").selectOption("SP");
await user.getByLabel("Cidade").fill("São Paulo");
await user.getByLabel("Bairro").fill("Vila Mariana");
await user.getByLabel("Altura (cm)").fill("178");
await user.locator('select[name="church"]').selectOption("batista");
await user.locator('select[name="skin_color"]').selectOption("parda");
await user.getByRole("button", { name: "Praia", exact: true }).click();
await user.getByRole("button", { name: "Café", exact: true }).click();
await user.getByLabel("Emoji do gosto").fill("ab");
await user.getByLabel("Nome do gosto").fill("Quebra-cabeça");
await user.getByRole("button", { name: "Adicionar gosto" }).click();
await user.getByText("Use um emoji só.").waitFor();
check("gosto sem emoji é recusado", (await user.getByRole("button", { name: "Remover Quebra-cabeça" }).count()) === 0);
await user.getByLabel("Emoji do gosto").fill("🧩");
await user.getByRole("button", { name: "Adicionar gosto" }).click();
await user.getByRole("button", { name: "Remover Quebra-cabeça" }).waitFor();
check("com 3 gostos as sugestões travam", await user.getByRole("button", { name: "Trilha", exact: true }).isDisabled());
await user.getByLabel("WhatsApp").fill("11987654321");
await shot(user, "08-onboarding-preenchido");

await user.getByRole("button", { name: "Concluir perfil" }).click();
await user.getByText("O app é só para maiores de 18 anos.").waitFor();
check("menor de idade é barrado", true);
check("erro mantém a bio", (await user.getByLabel("Bio").inputValue()).startsWith("Louvor"));
check("erro mantém a mídia", (await user.locator('input[name="photo_paths"]').count()) === 1);
check("erro mantém os gostos", (await user.locator('input[name="hobbies"]').inputValue()).includes("Quebra-cabeça"));
check("erro mantém a cidade", (await user.getByLabel("Cidade").inputValue()) === "São Paulo");

await user.getByLabel("Data de nascimento").fill("2000-01-01");
await user.getByRole("button", { name: "Concluir perfil" }).click();
await user.waitForURL("**/inicio");
check("perfil completo libera a home", user.url().endsWith("/inicio"));

const savedProfile = (await sql(`select state, city, neighborhood, hobbies, height_cm, church, skin_color from profiles where id='${userId}'`))[0];
check(
  "localização e gostos são salvos",
  savedProfile.state === "SP" && savedProfile.city === "São Paulo" && savedProfile.neighborhood === "Vila Mariana" && savedProfile.hobbies.length === 3,
  savedProfile,
);
check(
  "altura, igreja e cor são salvas",
  savedProfile.height_cm === 178 && savedProfile.church === "batista" && savedProfile.skin_color === "parda",
  savedProfile,
);

// Sem o U+FE0F e com a cidade em outra grafia: o que o usuário escolheu precisa casar mesmo assim.
// Vem antes do seed: o execSync trava o Node, e o fetch seguinte pegaria uma conexão já fechada.
await sql(`update profiles set state='SP', city='sao  paulo', church='batista', hobbies='[{"emoji":"\u{1F3D6}","hobbie":"Praia"},{"emoji":"🎯","hobbie":"Dardos"}]' where gender='female'`);

// Metade dos perfis de exemplo curte o usuário novo.
execSync("npx tsx scripts/seed-demo.ts", { cwd: projectRoot, env: process.env, stdio: "pipe" });
await user.reload();

// ---- home
await user.getByRole("button", { name: "Curtir" }).waitFor();
await user.waitForTimeout(600);
await shot(user, "09-home");
const cardCommonMark = user.getByRole("article").getByText("em comum");
const cardOtherHobby = user.getByRole("article").getByText("Dardos");
check("card mostra todos os gostos", await cardOtherHobby.isVisible());
const commonTags = await cardCommonMark.evaluateAll((marks) => marks.map((mark) => mark.parentElement.textContent));
check("card destaca a igreja e o gosto em comum", commonTags.length === 2 && commonTags.some((tag) => tag.includes("Batista")) && commonTags.some((tag) => tag.includes("Praia")), commonTags);
check("gosto diferente fica sem destaque", !(await cardOtherHobby.evaluate((tag) => tag.className)).includes("bg-coral"));
check("card mostra a mesma região", await user.getByRole("article").getByText("Da sua região").isVisible());
const cardPlace = await user.getByRole("article").getByText(/, sao\s+paulo - SP$/).textContent();
check("card mostra bairro, cidade e estado", cardPlace.split(",")[0].length > 0, cardPlace);
check("home tem o gradiente animado", (await user.locator("main > .animate-brand-gradient:visible").count()) === 1);
const liveLayers = await user
  .locator("main > .animate-brand-gradient:visible")
  .evaluate((layer) => layer.getAnimations({ subtree: true }).map((animation) => animation.animationName));
check(
  "fundo tem as bolhas animadas",
  liveLayers.filter((name) => name === "blob-drift").length === 3 && liveLayers.filter((name) => name === "bubble-rise").length === 6,
  liveLayers,
);

// Ninguém postou story ainda: o carrossel mostra só o próprio e não lista os outros
// usuários, que era o vazamento.
const storyCount = await user.getByRole("list", { name: "Stories" }).getByRole("listitem").count();
check("sem story de ninguém, o carrossel não lista usuários", storyCount === 1, storyCount);

// Stories saíram do Pro: ninguém mais vê cadeado nem paywall no carrossel.
const lockedStories = await user
  .getByRole("list", { name: "Stories" })
  .getByRole("button", { name: /recurso Pro/ })
  .count();
check("free não vê mais paywall de story", lockedStories === 0, lockedStories);
await user.waitForTimeout(400);
await shot(user, "10-stories-free");

// Arrasto com o ponteiro.
const card = user.getByRole("article");
const firstName = await card.getAttribute("aria-label");
const box = await card.boundingBox();
await user.mouse.move(box.x + box.width / 2, box.y + box.height / 3);
await user.mouse.down();
await user.mouse.move(box.x + box.width / 2 + 90, box.y + box.height / 3, { steps: 6 });
await user.waitForTimeout(120);
await shot(user, "11-arrasto");
await user.mouse.move(box.x + box.width / 2 + 260, box.y + box.height / 3, { steps: 6 });
await user.mouse.up();
await user.waitForTimeout(700);
const afterDrag = await card.getAttribute("aria-label").catch(() => null);
check("arrastar troca o card", afterDrag !== firstName, { firstName, afterDrag });
const dragLikes = await sql(`select count(*)::int as n from swipes where swiper_id='${userId}'`);
check("arrasto foi gravado", dragLikes[0].n === 1, dragLikes);

// Curte as outras pessoas do deck.
let matches = 0;
const overlay = user.getByRole("dialog");
async function dismissMatch() {
  if ((await overlay.count()) === 0) return false;
  matches += 1;
  if (matches === 1) {
    await user.waitForTimeout(1400);
    await shot(user, "12-match");
    check("match mostra o que há em comum", (await overlay.getByText("em comum").count()) === 2);
    check("match leva para a conversa", (await overlay.getByRole("link", { name: "Abrir conversa" }).getAttribute("href")).startsWith("/conversas/"));
    // O coração pulsa sem parar, e o Playwright só clica sozinho no que está parado.
    await overlay.getByRole("button", { name: "Soltar corações" }).click({ force: true });
    await user.waitForTimeout(300);
    await shot(user, "12-match-coracoes");
    await overlay.getByRole("button", { name: "Mandar mensagem no WhatsApp" }).click();
    const matchPaywall = user.getByRole("dialog", { name: "WhatsApp é do Pro" });
    await matchPaywall.waitFor();
    await user.waitForTimeout(400);
    await shot(user, "12-match-paywall");
    check("no match, quem não é Pro conhece o plano", true);
    await matchPaywall.getByRole("button", { name: "Fechar" }).click();
    await matchPaywall.waitFor({ state: "hidden" });
  }
  // `force` porque o overlay entra animado e o Playwright só clica sozinho no que está
  // parado. Em troca, ele também não espera o elemento existir no instante do clique — e o
  // React remonta este botão quando o deck avança por baixo, o que derrubava a regressão
  // com "element was detached from the DOM". Insistir até o overlay sumir cobre os dois.
  for (let attempt = 0; attempt < 10 && (await overlay.count()) > 0; attempt += 1) {
    await user
      .getByRole("button", { name: "Continuar" })
      .click({ force: true, timeout: 3000 })
      .catch(() => {});
    await user.waitForTimeout(300);
  }
  await overlay.waitFor({ state: "hidden" });
  await user.waitForTimeout(350);
  return true;
}
async function likeCards(total) {
  // O teto existe só para a falha aparecer como falha, e não como laço infinito.
  const maxAttempts = total * 6;

  for (let liked = 0, attempts = 0; liked < total; attempts += 1) {
    if (attempts >= maxAttempts) throw new Error(`likeCards travou com ${liked}/${total}`);
    if (await dismissMatch()) continue;

    try {
      await user.getByRole("button", { name: "Curtir" }).click({ timeout: 5000 });
    } catch {
      // O overlay de match é modal e pode abrir entre a verificação acima e o clique.
      // Quando isso acontece ele cobre o deck e engole o ponteiro, e o clique nunca
      // chega no botão. Voltar ao topo do laço fecha o overlay e tenta de novo.
      continue;
    }

    liked += 1;
    await user.waitForTimeout(650);
  }

  await user.waitForTimeout(800);
  await dismissMatch();
}

await likeCards(3);
check("curtidas recíprocas viram match", matches >= 1, matches);

// O arrasto mais as 3 curtidas cobrem as 4 pessoas compatíveis do seed.
// Quem já foi swipado não volta, então o deck acaba em vez de recomeçar.
await user.getByRole("heading", { name: "Por agora, é só" }).waitFor();
check("depois da última pessoa, o deck acaba em vez de repetir", true);
await shot(user, "13-deck-acabou");

const swipes = await sql(`select count(*)::int as n from swipes where swiper_id='${userId}'`);
check("cada pessoa aparece uma vez só", swipes[0].n === 4, swipes);

// ---- matches e perfil
await user.getByRole("link", { name: "Matches" }).click();
await user.waitForURL("**/matches");
await user.getByRole("heading", { name: "Matches" }).waitFor();
await user.locator('main a[href^="/conversas/"]').first().waitFor();
await shot(user, "14-matches");

await user.locator('main a[href^="/conversas/"]').first().click();
await user.waitForURL(/\/conversas\/[0-9a-f-]{36}$/);
await user.getByText(/Diga oi para/).waitFor();
check("conversa nova convida a dizer oi", true);
await user.getByRole("link", { name: /^Ver perfil de/ }).click();
await user.waitForURL(/\/perfil\/[0-9a-f-]{36}$/);
await user.getByRole("link", { name: "Abrir conversa" }).waitFor();
check("perfil de quem deu match leva para a conversa", true);
await user.getByRole("button", { name: "Mandar mensagem no WhatsApp" }).waitFor();
await shot(user, "15-perfil-outro");

const freeButton = user.getByRole("button", { name: "Mandar mensagem no WhatsApp" });
check(
  "botão de quem é free tem o logo e não tem cadeado",
  (await freeButton.locator("img").count()) === 1 && (await freeButton.locator("svg").count()) === 0,
);
const freeIcon = await freeButton.locator("img").evaluate((image) => ({ loaded: image.complete && image.naturalWidth > 0, width: image.width }));
check("logo do WhatsApp carrega", freeIcon.loaded && freeIcon.width === 24, freeIcon);
const freeColors = await freeButton.evaluate((element) => {
  const style = getComputedStyle(element);
  return { background: style.backgroundColor, color: style.color };
});
check("botão verde com texto branco", freeColors.color === "rgb(255, 255, 255)", freeColors);

const html = await user.content();
check("número do WhatsApp não chega a quem não é Pro", !html.includes("551190000"));

await user.getByRole("button", { name: "Mandar mensagem no WhatsApp" }).click();
await user.getByText("WhatsApp é do Pro").waitFor();
await user.waitForTimeout(400);
await shot(user, "16-paywall-whatsapp");
await user.getByRole("link", { name: "Conhecer o Pro" }).click();
await user.waitForURL("**/pro");

// ---- Pro
await user.getByRole("button", { name: "Assinar o Pro" }).waitFor();
await shot(user, "17-pro");
await user.getByRole("button", { name: "Assinar o Pro" }).click();
await user.waitForURL("**/fake-checkout/**");
await user.locator("#pagar").click();
await user.waitForURL("**/pro?status=ok");
await user.getByText("Estamos confirmando").waitFor();
await shot(user, "18-pro-confirmando");
await user.getByText("Seu Pro vale até").waitFor({ timeout: 20000 });
await shot(user, "19-pro-ativo");
check("webhook liga o Pro e a tela atualiza sozinha", true);

// Pré-pago: o que importa é a validade. Sem ela, quem pagou uma vez ficaria Pro para
// sempre, porque cobrança avulsa nunca manda cancelamento.
const prepaid = await sql(`select is_pro, pro_until, extract(epoch from (pro_until - now()))/86400 as dias from profiles where id='${userId}'`);
check("pagamento avulso dá 30 dias de Pro", prepaid[0]?.is_pro === true && Number(prepaid[0]?.dias) > 29.5 && Number(prepaid[0]?.dias) < 30.5, prepaid);

check("pré-pago oferece renovar, e não cancelar", (await user.getByRole("button", { name: "Renovar por mais 30 dias" }).count()) === 1 && (await user.getByRole("button", { name: "Cancelar assinatura" }).count()) === 0);

const row = await sql(`select status, customer_id from subscriptions where user_id='${userId}'`);
check("cobrança guarda o cliente", row[0]?.status === "active" && row[0]?.customer_id === "cust_fake", row);

await user.goto(`${APP}/matches`);
await user.waitForLoadState("networkidle");
await user.locator('main a[href^="/conversas/"]').first().click();
await user.waitForURL(/\/conversas\/[0-9a-f-]{36}$/);
await user.getByRole("link", { name: /^Ver perfil de/ }).click();
await user.waitForURL(/\/perfil\/[0-9a-f-]{36}$/);
const whatsapp = user.getByRole("link", { name: "Mandar mensagem no WhatsApp" });
await whatsapp.waitFor();
const href = await whatsapp.getAttribute("href");
check("Pro recebe o link do WhatsApp", href.startsWith("https://wa.me/551190000"), href);
check("link de quem é Pro também tem o logo", (await whatsapp.locator("img").count()) === 1);
await user.waitForTimeout(300);
await shot(user, "28-perfil-pro");

await user.goto(`${APP}/inicio`);
const proStoryRow = user.getByRole("list", { name: "Stories" });
await proStoryRow.getByRole("listitem").first().waitFor();
await shot(user, "20-home-pro");
check(
  "o carrossel não vira atalho para o perfil de quem não postou",
  (await proStoryRow.getByRole("link").count()) === 0 &&
    (await proStoryRow.getByRole("listitem").count()) === 1,
);

// O cancelamento só existe no modelo recorrente, que a loja não consegue emitir hoje.
// Montado direto no banco para a regra continuar coberta: Pro sem validade e uma
// assinatura com subs_, que é o que `cancelPro` exige.
const legacySubscriptionId = "subs_legado1";
await sql(`update public.subscriptions set status='active', subscription_id='${legacySubscriptionId}' where user_id='${userId}'`);
await sql(`update public.profiles set is_pro=true, pro_until=null where id='${userId}'`);

await user.goto(`${APP}/pro`);
await user.getByRole("button", { name: "Cancelar assinatura" }).click();
await user.getByRole("button", { name: "Cancelar agora" }).waitFor();
await shot(user, "21-pro-cancelar");
await user.getByRole("button", { name: "Cancelar agora" }).click();
await user.getByRole("button", { name: "Assinar o Pro" }).waitFor({ timeout: 15000 });
await user.waitForTimeout(1200);
const after = await sql(`select p.is_pro, s.status from profiles p join subscriptions s on s.user_id=p.id where p.id='${userId}'`);
check("cancelar desliga o Pro na hora", after[0]?.is_pro === false && after[0]?.status === "cancelled", after);

const hooks = await (await fetch(`${BACKEND}/__webhooks`)).json();
check("webhooks responderam 200", hooks.length >= 2 && hooks.every(({ status }) => status === 200), hooks);

// Evento atrasado não reativa quem cancelou.
const late = await fetch(`${BACKEND}/__webhook`, {
  method: "POST",
  body: JSON.stringify({ event: "subscription.renewed", data: { subscription: { id: legacySubscriptionId } } }),
});
const lateProfile = await sql(`select is_pro from profiles where id='${userId}'`);
check("renovação atrasada não reativa o Pro", (await late.json()).status === 200 && lateProfile[0].is_pro === false, lateProfile);

// Evento sem assinatura conhecida fica guardado e não muda nada.
const orphan = await fetch(`${BACKEND}/__webhook`, {
  method: "POST",
  body: JSON.stringify({ event: "subscription.completed", data: { subscription: { id: "subs_desconhecida" } } }),
});
const stored = await sql(`select count(*)::int as n from payment_events where processed_at is null`);
check("webhook sem casamento é guardado", (await orphan.json()).status === 200 && stored[0].n === 1, stored);

const forged = await fetch(`${APP}/api/webhooks/abacatepay?webhookSecret=errado`, { method: "POST", body: "{}" });
check("webhook sem segredo é recusado", forged.status === 401, forged.status);

// ---- Pro liberado pelo admin
await admin.goto(`${APP}/admin/usuarios?status=ativos`);
const joaoRow = admin.getByRole("listitem").filter({ hasText: "João Pedro" });
await joaoRow.getByRole("button", { name: "Liberar Pro" }).click();
await joaoRow.getByRole("button", { name: "Tirar Pro" }).waitFor();
await user.goto(`${APP}/pro`);
await user.getByText("Seu Pro foi liberado pela equipe.").waitFor();
check("Pro de demonstração não mostra cancelar", (await user.getByRole("button", { name: "Cancelar assinatura" }).count()) === 0);
await joaoRow.getByRole("button", { name: "Tirar Pro" }).click();
await joaoRow.getByRole("button", { name: "Liberar Pro" }).waitFor();

// ---- próprio perfil e edição
await user.goto(`${APP}/perfil`);
await user.waitForURL(`**/perfil/${userId}`);
await user.getByRole("heading", { name: /Jota/ }).waitFor();
await user.waitForTimeout(500);
await shot(user, "22-perfil-proprio");
const playing = await user.locator("video").evaluate((video) => !video.paused && video.muted && video.loop);
check("vídeo toca em loop e mudo", playing);

await user.getByRole("link", { name: "Editar perfil" }).click();
await user.waitForURL("**/perfil/editar");
await user.getByLabel("Apelido").waitFor();
check("edição traz o WhatsApp salvo", (await user.getByLabel("WhatsApp").inputValue()) === "(11) 98765-4321");
await shot(user, "23-editar");

await user.getByRole("button", { name: "Remover foto 1" }).click();
await user.getByLabel("Apelido").fill("Jotinha");
await user.getByRole("button", { name: "Salvar" }).click();
await user.waitForURL(`**/perfil/${userId}`);
await user.getByRole("heading", { name: /Jotinha/ }).waitFor();
const filesAfter = (await (await fetch(`${BACKEND}/__files`)).json()).filter((key) => key.includes(userId));
check("foto removida sai do Storage", filesAfter.length === 1 && filesAfter[0].endsWith(".webm"), filesAfter);

// ---- permissões
const notAdmin = await userContext.newPage();
await notAdmin.goto(`${APP}/admin`);
await notAdmin.waitForURL("**/inicio");
check("usuário comum não entra no admin", notAdmin.url().endsWith("/inicio"));
await notAdmin.close();

const missing = await userContext.newPage();
await missing.goto(`${APP}/perfil/00000000-0000-4000-8000-000000000999`);
await missing.getByText("Não encontramos essa página").waitFor();
await missing.close();
check("perfil inexistente cai no not-found", true);

const anonymous = await browser.newContext(mobile);
const anonymousPage = await anonymous.newPage();
for (const route of ["/inicio", "/matches", "/pro", "/perfil", `/perfil/${userId}`, "/perfil/editar"]) {
  await anonymousPage.goto(`${APP}${route}`);
  await anonymousPage.waitForURL("**/entrar**");
  check(`anônimo em ${route} vai para o login`, true);
}
await anonymous.close();

// ---- PWA
const manifest = await (await fetch(`${APP}/manifest.webmanifest`)).json();
check("manifest com ícones", manifest.icons.length === 3 && manifest.display === "standalone", manifest);
for (const { src } of manifest.icons) {
  const response = await fetch(`${APP}${src}`);
  check(`ícone ${src}`, response.ok && response.headers.get("content-type") === "image/png");
}

await user.goto(`${APP}/inicio`);
await user.evaluate(() => navigator.serviceWorker.ready);
await user.reload();
await user.waitForLoadState("networkidle");
check("service worker controla a página", await user.evaluate(() => Boolean(navigator.serviceWorker.controller)));

const cacheKeys = await user.evaluate(async () => {
  const names = await caches.keys();
  const urls = [];
  for (const name of names) {
    const cache = await caches.open(name);
    urls.push(...(await cache.keys()).map((request) => new URL(request.url).pathname));
  }
  return urls;
});
const cachedPages = cacheKeys.filter((key) => !key.startsWith("/_next/static/") && !key.startsWith("/icons/"));
check("só a tela offline fica no cache como página", cachedPages.length === 1 && cachedPages[0] === "/offline", cachedPages);

await userContext.setOffline(true);
await user.goto(`${APP}/matches`).catch(() => {});
await user.getByText("Você está sem conexão").waitFor();
await user.waitForTimeout(300);
await shot(user, "24-offline");
check("sem internet aparece a tela offline", true);
await userContext.setOffline(false);

// ---- sair
await user.goto(`${APP}/perfil/editar`);
await user.getByRole("button", { name: "Sair" }).click();
await user.waitForURL("**/entrar");
await user.goto(`${APP}/inicio`);
await user.waitForURL("**/entrar**");
check("sair encerra a sessão", true);

await user.getByLabel("E-mail").fill(EMAIL);
await user.getByLabel("Senha").fill(PASSWORD);
await user.getByRole("button", { name: "Entrar" }).click();
await user.waitForURL("**/inicio");
check("login com e-mail e senha volta para a home", true);

// ---- admin entra no app
await admin.goto(`${APP}/admin`);
await admin.getByRole("button", { name: "Ir para o app" }).click();
await admin.waitForURL("**/perfil/editar");
check("admin sem perfil cai no onboarding", admin.url().endsWith("/perfil/editar"));
await admin.getByLabel("Apelido").waitFor();
check("nome do admin vem do e-mail", (await admin.getByLabel("Nome", { exact: true }).inputValue()) === "admin");

await admin.locator('input[accept="image/*"]').first().setInputFiles(photoPath);
await admin.locator('input[name="photo_paths"]').first().waitFor({ state: "attached" });
await admin.getByLabel("Nome", { exact: true }).fill("Dono do App");
await admin.getByLabel("Apelido").fill("Dono");
await admin.getByLabel("Bio").fill("Testando o app.");
await admin.getByText("Homem", { exact: true }).click();
await admin.getByLabel("Data de nascimento").fill("1995-05-05");
await admin.getByLabel("Estado").selectOption("RJ");
await admin.getByLabel("Cidade").fill("Niterói");
await admin.getByLabel("Bairro").fill("Icaraí");
await admin.getByLabel("WhatsApp").fill("11955554444");
await admin.getByRole("button", { name: "Concluir perfil" }).click();
await admin.waitForURL("**/inicio");
check("admin conclui o onboarding e vê a home", admin.url().endsWith("/inicio"));

const adminContact = await sql("select c.whatsapp, p.onboarded_at is not null as ok from profile_contacts c join profiles p on p.id = c.user_id where p.nickname = 'Dono'");
check("WhatsApp do admin foi salvo", adminContact[0]?.whatsapp === "5511955554444" && adminContact[0]?.ok === true, adminContact);

await admin.goto(`${APP}/perfil/editar`);
await admin.getByLabel("WhatsApp").fill("11955553333");
await admin.getByRole("button", { name: "Salvar" }).click();
await admin.waitForURL(/\/perfil\/[0-9a-f-]{36}$/);
const updatedContact = await sql("select c.whatsapp from profile_contacts c join profiles p on p.id = c.user_id where p.nickname = 'Dono'");
check("editar atualiza o WhatsApp existente", updatedContact[0]?.whatsapp === "5511955553333", updatedContact);

await admin.goto(`${APP}/admin`);
await admin.getByRole("button", { name: "Ir para o app" }).waitFor();
check("admin com perfil continua abrindo o painel", admin.url().endsWith("/admin"));
await shot(admin, "27-admin-botao");
await admin.getByRole("button", { name: "Ir para o app" }).click();
await admin.waitForURL("**/inicio");
const nameKept = await sql("select name from profiles where nickname = 'Dono'");
check("segundo clique não mexe no perfil", nameKept[0]?.name === "Dono do App", nameKept);

// ---- stories
// O story fecha sozinho em 5 segundos, e numa máquina carregada isso corre contra os cliques
// do teste. A barra fica parada nos passos de interação e é liberada no teste do fechamento.
const FREEZE_ID = "freeze-stories";
async function freezeStories(context) {
  await context.addInitScript((id) => {
    addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.id = id;
      style.textContent = ".animate-story-progress { animation-play-state: paused !important; }";
      document.head.append(style);
    });
  }, FREEZE_ID);
}

await freezeStories(userContext);

const members = {};
async function createMember(key, nickname, gender, pro) {
  const email = `${key}.${stamp}@exemplo.com`;
  const created = await fetch(`${BACKEND}/auth/v1/admin/users`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, password: PASSWORD, email_confirm: true }),
  }).then((response) => response.json());

  await sql(`insert into public.profiles (id, name, nickname, bio, gender, birth_date, photo_paths, is_pro)
    values ('${created.id}', '${nickname}', '${nickname}', 'Bio', '${gender}', '1996-04-04', array['${created.id}/a.jpg'], ${pro})`);
  await sql(`insert into public.profile_contacts (user_id, whatsapp) values ('${created.id}', '5511977776666')`);

  // Sem GPU, cada aba com o fundo animado disputa a CPU, e os cliques chegam com segundos de atraso.
  const context = await browser.newContext({ ...mobile, reducedMotion: "reduce" });
  await freezeStories(context);
  const page = await context.newPage();
  watch(page, key);
  await page.goto(`${APP}/entrar`);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL("**/inicio");
  members[key] = { id: created.id, page, context };
  return members[key];
}

const storyRow = user.getByRole("list", { name: "Stories" });
const storyInput = storyRow.getByLabel("Postar story");
const ownStoryButton = user.getByRole("button", { name: "Ver seu story" });
const ownViewer = user.getByRole("dialog", { name: /^Story de/ });
const countRows = async (query) => (await sql(`select count(*)::int as n from ${query}`))[0].n;

// A tela responde antes de a gravação terminar: espera o banco em vez de chutar um tempo.
async function waitForRows(query, expected) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if ((await countRows(query)) === expected) return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

await user.goto(`${APP}/inicio`);
await storyInput.setInputFiles(photoPath);
await ownStoryButton.waitFor();
check("free posta o story do dia", (await countRows(`stories where user_id='${userId}'`)) === 1);
check("free pode postar outro story no mesmo dia", (await storyInput.count()) === 1);
await shot(user, "30-story-postado");

await ownStoryButton.click();
await ownViewer.getByRole("button", { name: /Visto por 0/ }).waitFor();
check("dono abre o próprio story", await ownViewer.locator("img").first().isVisible());
check("não há mais aviso de limite de story", (await ownViewer.getByText("1 story por dia").count()) === 0);
await shot(user, "31-story-proprio");
await user.keyboard.press("Escape");
await ownViewer.waitFor({ state: "hidden" });

const { page: lia } = await createMember("lia", "Lia", "female", false);
const storyPath = (await sql(`select media_path from stories where user_id='${userId}'`))[0].media_path;
// A Lia é free e mesmo assim recebe o story e a mídia. Ela não abre de propósito:
// quem conta a visualização e a curtida logo abaixo é a Bia, e a contagem precisa ficar em 1.
await lia.getByRole("button", { name: "Ver story de Jotinha" }).waitFor();
check("free recebe o story de outra pessoa", (await lia.getByRole("button", { name: "Ver story de Jotinha" }).count()) === 1);
check("free não vê paywall no story de outra pessoa", (await lia.getByRole("button", { name: /recurso Pro/ }).count()) === 0);

const { page: bia } = await createMember("bia", "Bia", "female", true);
const biaViewer = bia.getByRole("dialog", { name: "Story de Jotinha" });
await bia.getByRole("button", { name: "Ver story de Jotinha" }).click();
await biaViewer.getByRole("button", { name: "Curtir story" }).click();
await biaViewer.getByRole("button", { name: "Descurtir story" }).waitFor();
await bia.waitForTimeout(400);
await shot(bia, "32-story-pro");
await bia.keyboard.press("Escape");
check("abrir o story conta a visualização", await waitForRows("story_views", 1));
check("curtir o story é gravado", await waitForRows("story_likes", 1));

// Sem esperar, o clique pode chegar antes da hidratação e se perder.
await bia.reload();
await bia.waitForLoadState("networkidle");
await bia.getByRole("button", { name: "Ver story de Jotinha" }).click();
await biaViewer.getByRole("button", { name: "Descurtir story" }).waitFor();
check("story curtido continua curtido", true);
check("rever não conta duas visualizações", (await countRows("story_views")) === 1);
await bia.keyboard.press("Escape");

await user.reload();
await user.waitForLoadState("networkidle");
await ownStoryButton.click();
await ownViewer.getByRole("button", { name: "Visto por 1 · 1 curtida" }).click();
await ownViewer.getByText("Bia", { exact: true }).waitFor();
check("dono vê quem viu", true);
check("dono vê quem curtiu", (await ownViewer.getByLabel("Curtiu").count()) === 1);
await shot(user, "33-quem-viu");
await user.evaluate((id) => document.getElementById(id)?.remove(), FREEZE_ID);
await user.waitForTimeout(5500);
check("a lista pausa o story", await ownViewer.isVisible());
await user.keyboard.press("Escape");
await ownViewer.waitFor({ state: "hidden" });

await sql(`update stories set created_at = now() - interval '25 hours' where user_id='${userId}'`);
await user.reload();
await storyInput.waitFor({ state: "attached" });
check("depois de 24 horas o story sai do ar", (await ownStoryButton.count()) === 0);
await storyInput.setInputFiles(videoPath);
await ownStoryButton.waitFor();
const storyRows = await sql(`select media_type from stories where user_id='${userId}'`);
check("postar limpa o story vencido", storyRows.length === 1 && storyRows[0].media_type === "video", storyRows);
const storyFiles = await (await fetch(`${BACKEND}/__files`)).json();
check("o arquivo vencido sai do Storage", !storyFiles.some((key) => key.endsWith(storyPath)), storyPath);

await ownStoryButton.click();
await ownViewer.locator("video").waitFor();
const storyVideo = await ownViewer.locator("video").evaluate((video) => ({ muted: video.muted, loop: video.loop }));
check("story em vídeo abre mudo", storyVideo.muted, storyVideo);
await user.keyboard.press("Escape");
await ownViewer.waitFor({ state: "hidden" });

await user.evaluate((id) => document.getElementById(id)?.remove(), FREEZE_ID);
// O vídeo dura 2 segundos: esperar o clique terminar para só então olhar perde o story aberto.
await Promise.all([ownViewer.waitFor(), ownStoryButton.click()]);
await ownViewer.waitFor({ state: "hidden", timeout: 15000 });
check("story fecha sozinho no fim", true);

// ---- métricas
await bia.goto(`${APP}/perfil/${userId}`);
await bia.getByRole("heading", { name: /Jotinha/ }).waitFor();
await bia.reload();
await bia.getByRole("heading", { name: /Jotinha/ }).waitFor();
check("visita ao perfil conta uma vez por dia", (await countRows(`profile_views where profile_id='${userId}'`)) === 1);

// As métricas continuam de graça; quem são as pessoas é que voltou a ser do Pro.
await user.goto(`${APP}/perfil/${userId}`);
const statsCard = user.getByRole("region", { name: "Métricas do perfil" });
await statsCard.waitFor();
check("free vê as métricas do perfil", true);
check("não há mais upsell de métricas", (await user.getByRole("link", { name: /visitas e curtidas/ }).count()) === 0);
check("visitar o próprio perfil não conta", (await countRows(`profile_views where profile_id='${userId}' and viewer_id='${userId}'`)) === 0);
await shot(user, "34-metricas");
const likesReceived = await countRows(`swipes where target_id='${userId}' and action='like'`);
const statsText = await statsCard.innerText();
check("free vê as visitas", /1\s*Visitas ao perfil/.test(statsText), statsText);
check("free vê as curtidas", new RegExp(`${likesReceived}\\s*Curtidas`).test(statsText), { statsText, likesReceived });

await statsCard.getByRole("link").click();
await user.waitForURL("**/curtidas");
await user.getByRole("heading", { name: "Quem te curtiu" }).waitFor();
// A rota anterior fica oculta no DOM, e só os links visíveis são da tela atual.
const likerLinks = user.locator('main a[href^="/perfil/"]:visible');

// No free a lista fica fechada, mas o número aparece: é o que faz a assinatura valer.
await user.getByText(new RegExp(`Mais ${likesReceived} pessoas? curti`)).waitFor();
check("free não vê quem deu like comum", (await likerLinks.count()) === 0);

// Cada pessoa escondida tem o seu lugar na grade, coberto. O borrão é cobertura, e não a
// foto desfocada: nada de nome ou foto de verdade chega ao aparelho de quem não assina —
// desfoque de CSS se desfaz no inspetor. Por isso o teste cobra que o tile não leve a
// perfil nenhum.
const lockedTiles = user.locator('main ul[aria-hidden] > li:visible');
check(
  "cada curtida escondida tem o seu lugar coberto",
  (await lockedTiles.count()) === Math.min(likesReceived, 6),
  { tiles: await lockedTiles.count(), likesReceived },
);
check("o borrão não leva a perfil nenhum", (await lockedTiles.locator("a").count()) === 0);
await shot(user, "35-quem-curtiu");

// Super like fura o paywall: é por ele que o free sabe que foi curtido.
await sql(`update swipes set is_super = true where target_id='${userId}' and action='like'
  and swiper_id = (select swiper_id from swipes where target_id='${userId}' and action='like' order by swiper_id limit 1)`);
await user.reload();
await likerLinks.first().waitFor();
check("free vê quem deu super like", (await likerLinks.count()) === 1);
check(
  "o resto da lista continua fechado",
  await user.getByText(new RegExp(`Mais ${likesReceived - 1} pessoas? curti`)).isVisible(),
);

// O Pro abre a lista inteira.
await sql(`update profiles set is_pro = true where id='${userId}'`);
await user.reload();
await likerLinks.first().waitFor();
check("Pro vê todo mundo que curtiu", (await likerLinks.count()) === likesReceived, { likesReceived });
await sql(`update swipes set is_super = false where target_id='${userId}'`);

// Quem é Pro chama direto do match.
await sql(`delete from swipes where swiper_id='${userId}'`);
await sql(`insert into swipes (swiper_id, target_id, action)
  select id, '${userId}', 'like' from profiles where gender='female'
  on conflict (swiper_id, target_id) do update set action='like'`);
await user.goto(`${APP}/inicio`);
await user.waitForLoadState("networkidle");
await user.getByRole("button", { name: "Curtir" }).click();
const proMatch = user.getByRole("dialog", { name: "Deu match!" });
await proMatch.waitFor();
await user.waitForTimeout(1400);
await shot(user, "36-match-pro");
const matchHref = await proMatch.getByRole("link", { name: "Mandar mensagem no WhatsApp" }).getAttribute("href");
check("Pro chama no WhatsApp direto do match", matchHref?.startsWith("https://wa.me/55") && decodeURIComponent(matchHref).includes("Deu match"), matchHref);
await proMatch.getByRole("button", { name: "Continuar" }).click();
await proMatch.waitFor({ state: "hidden" });

await sql(`update profiles set is_pro = false where id='${userId}'`);

// ---- chat
{
  const biaId = members.bia.id;
  await sql(`insert into swipes (swiper_id, target_id, action) values ('${userId}', '${biaId}', 'like'), ('${biaId}', '${userId}', 'like')
    on conflict (swiper_id, target_id) do update set action = 'like'`);

  // Chaves de verdade: sem elas, a mensagem não é cifrada e nada sai para o serviço de push.
  const device = createECDH("prime256v1");
  device.generateKeys();
  await sql(`insert into push_subscriptions (endpoint, user_id, p256dh, auth) values
    ('${BACKEND}/__push/bia', '${biaId}', '${device.getPublicKey("base64url")}', '${randomBytes(16).toString("base64url")}')`);

  await user.goto(`${APP}/conversas/${biaId}`);
  await user.waitForLoadState("networkidle");
  await user.getByLabel("Mensagem").fill("Oi, Bia! Tudo bem?");
  await user.getByRole("button", { name: "Enviar" }).click();
  await user.getByText("Oi, Bia! Tudo bem?").waitFor();
  check("quem manda vê a mensagem", true);
  await user.getByRole("img", { name: "Enviada" }).waitFor();
  check("mensagem começa como enviada", true);

  let pushes = [];
  for (let attempt = 0; attempt < 40 && pushes.length === 0; attempt += 1) {
    pushes = await (await fetch(`${BACKEND}/__pushes`)).json();
    if (pushes.length === 0) await new Promise((resolve) => setTimeout(resolve, 250));
  }
  check("mensagem dispara a notificação cifrada", pushes.length === 1 && pushes[0].encoding === "aes128gcm" && pushes[0].scheme === "vapid" && pushes[0].bytes > 0, pushes);

  await bia.goto(`${APP}/matches`);
  await bia.getByLabel("1 não lidas").waitFor();
  check("lista mostra a mensagem não lida", await bia.getByText("Oi, Bia! Tudo bem?").isVisible());
  check("menu avisa que há mensagem nova", (await bia.getByLabel("1 mensagens não lidas").count()) === 1);
  await bia.waitForLoadState("networkidle");
  await bia.locator(`main a[href="/conversas/${userId}"]`).click();
  await bia.getByRole("list", { name: "Mensagens" }).getByText("Oi, Bia! Tudo bem?").waitFor();
  check("quem recebe lê a mensagem", true);

  await user.getByRole("img", { name: "Visualizada" }).waitFor({ timeout: 10000 });
  await shot(user, "40-chat");
  check("quem manda vê que foi visualizada", true);

  await bia.getByLabel("Mensagem", { exact: true }).fill("Tudo ótimo!");
  await bia.getByRole("button", { name: "Enviar" }).click();
  await user.getByRole("list", { name: "Mensagens" }).getByText("Tudo ótimo!").waitFor({ timeout: 10000 });
  check("resposta chega sem recarregar a página", true);

  const { page: outsider } = members.lia;
  await outsider.goto(`${APP}/conversas/${userId}`);
  await outsider.getByText("Não encontramos essa página").waitFor();
  check("sem match não abre a conversa", true);
}

// ---- eventos
{
  // A aba virou do Pro: o free recebe a oferta no lugar da agenda, sem carregar evento.
  await user.goto(`${APP}/eventos`);
  await user.getByRole("heading", { name: "Eventos são do Pro" }).waitFor();
  check("free não vê a agenda", (await user.getByRole("link", { name: "Criar" }).count()) === 0);
  await shot(user, "40-eventos-pro");

  await sql(`update profiles set is_pro = true where id in ('${userId}', '${members.bia.id}')`);

  await user.goto(`${APP}/eventos`);
  await user.getByRole("heading", { name: "Eventos" }).waitFor();
  await user.waitForLoadState("networkidle");
  await user.getByRole("link", { name: "Criar" }).click();
  await user.waitForURL("**/eventos/novo");
  await user.getByLabel("Nome do evento").waitFor();
  check("evento já sugere quem organiza", (await user.getByLabel("Organizado por").inputValue()) === "Jotinha");

  await user.locator('input[accept="image/*"]').first().setInputFiles(photoPath);
  await user.locator('input[name="photo_paths"]').waitFor({ state: "attached" });
  await user.getByLabel("Nome do evento").fill("Retiro de jovens");
  await user.getByLabel("Descrição").fill("Dois dias de louvor, conversa e fogueira.");
  await user.getByLabel("Local").fill("Sítio Betel, Atibaia");
  await user.getByLabel("Data e hora").fill("2020-05-10T19:30");
  await user.getByRole("button", { name: "Criar evento" }).click();
  await user.getByText("Escolha uma data no futuro.").waitFor();
  check("evento no passado é recusado", (await user.getByLabel("Nome do evento").inputValue()) === "Retiro de jovens");

  await user.getByLabel("Data e hora").fill("2040-05-10T19:30");
  await user.getByRole("button", { name: "Criar evento" }).click();
  await user.waitForURL(/\/eventos\/[0-9a-f-]{36}$/);
  await user.getByRole("heading", { name: "Retiro de jovens" }).waitFor();
  const eventId = user.url().split("/").pop();
  check("quem cria já aparece confirmado", await user.getByRole("heading", { name: "1 confirmado" }).isVisible());
  check("evento mostra o horário de Brasília", await user.getByText(/19:30/).isVisible());
  await user.waitForTimeout(400);
  await shot(user, "41-evento");

  await bia.goto(`${APP}/eventos`);
  await bia.getByText("Retiro de jovens").waitFor();
  await shot(bia, "42-eventos");
  check("todo mundo vê o evento", true);
  await bia.goto(`${APP}/eventos/${eventId}`);
  await bia.waitForLoadState("networkidle");
  check("só quem criou vê o botão de editar", (await bia.getByRole("link", { name: "Editar" }).count()) === 0);
  await bia.getByRole("button", { name: "Confirmar presença" }).click();
  await bia.getByRole("heading", { name: "2 confirmados" }).waitFor();
  await bia.getByRole("button", { name: "Cancelar presença" }).waitFor();
  check("confirmar presença atualiza a lista", await bia.getByRole("link", { name: "Bia" }).isVisible());
  await bia.goto(`${APP}/eventos/${eventId}/editar`);
  await bia.getByText("Não encontramos essa página").waitFor();
  check("quem não criou não abre a edição", true);

  await user.goto(`${APP}/eventos/${eventId}/editar`);
  await user.getByLabel("Nome do evento").waitFor();
  check("edição mantém o horário", (await user.getByLabel("Data e hora").inputValue()) === "2040-05-10T19:30");
  await user.getByLabel("Nome do evento").fill("Retiro de primavera");
  await user.getByRole("button", { name: "Salvar evento" }).click();
  await user.waitForURL(new RegExp(`/eventos/${eventId}$`));
  await user.getByRole("heading", { name: "Retiro de primavera" }).waitFor();
  check("dono edita o evento", true);

  const eventFile = (await sql(`select photo_paths[1] as path from events where id='${eventId}'`))[0].path;
  await user.waitForLoadState("networkidle");
  await user.getByRole("button", { name: "Excluir" }).click();
  await user.getByRole("button", { name: "Excluir de vez" }).click();
  await user.waitForURL("**/eventos");
  await user.getByRole("heading", { name: "Eventos" }).waitFor();
  check("dono exclui o evento", (await countRows(`events where id='${eventId}'`)) === 0);
  const filesLeft = await (await fetch(`${BACKEND}/__files`)).json();
  check("foto do evento sai do Storage", !filesLeft.some((key) => key.endsWith(eventFile)), eventFile);

  await sql(`update profiles set is_pro = false where id in ('${userId}', '${members.bia.id}')`);
}

// ---- preferências
{
  await sql(`update profiles set church = 'catolica' where nickname = 'Aninha'`);
  await sql(`delete from swipes where swiper_id = '${userId}'`);
  await user.goto(`${APP}/perfil/editar`);
  await user.getByRole("group", { name: "Igreja que você quer ver" }).getByRole("button", { name: "Católica" }).click();
  await user.getByRole("heading", { name: "Quem você quer ver" }).scrollIntoViewIfNeeded();
  await shot(user, "43-preferencias");
  await user.getByRole("button", { name: "Salvar" }).click();
  await user.waitForURL(/\/perfil\/[0-9a-f-]{36}$/);
  const prefs = (await sql(`select pref_churches from profiles where id='${userId}'`))[0];
  check("preferências são salvas", prefs.pref_churches.join() === "catolica", prefs);

  // A tela não oferece filtro de cor da pele, e a coluna nem existe mais (0026).
  const colunas = await sql(
    "select column_name from information_schema.columns where table_name = 'profiles' and column_name = 'pref_skin_colors'",
  );
  check("não há mais preferência de cor da pele", colunas.length === 0, colunas);
  await user.goto(`${APP}/inicio`);
  await user.getByRole("article").waitFor();
  check("deck mostra só quem combina", (await user.getByRole("article").getAttribute("aria-label")).startsWith("Aninha"));

  // Curtida sem match avisa quem recebeu. Aqui é o único lugar do fluxo onde o deck tem
  // uma pessoa só, então dá para saber quem está sendo curtido — e o aviso é o que faz
  // essa pessoa voltar, porque fora da tela "Quem te curtiu" não havia como saber.
  const aninhaId = (await sql("select id from profiles where nickname = 'Aninha'"))[0].id;
  // A Aninha curtia o João desde a seção do Pro: sem desfazer isso, a curtida dele viraria
  // match, e o aviso testado seria o outro.
  await sql(`delete from swipes where swiper_id='${aninhaId}' and target_id='${userId}'`);

  const aninhaDevice = createECDH("prime256v1");
  aninhaDevice.generateKeys();
  await sql(`insert into push_subscriptions (endpoint, user_id, p256dh, auth) values
    ('${BACKEND}/__push/aninha', '${aninhaId}', '${aninhaDevice.getPublicKey("base64url")}', '${randomBytes(16).toString("base64url")}')`);

  const pushesBefore = (await (await fetch(`${BACKEND}/__pushes`)).json()).length;
  await user.reload();
  await user.getByRole("article").waitFor();
  await user.getByRole("button", { name: "Curtir" }).click();

  let pushesAfter = pushesBefore;
  for (let attempt = 0; attempt < 40 && pushesAfter === pushesBefore; attempt += 1) {
    pushesAfter = (await (await fetch(`${BACKEND}/__pushes`)).json()).length;
    if (pushesAfter === pushesBefore) await new Promise((resolve) => setTimeout(resolve, 250));
  }
  check("curtida sem match avisa quem foi curtido", pushesAfter === pushesBefore + 1, {
    pushesBefore,
    pushesAfter,
  });
  const liked = await sql(`select action from swipes where swiper_id='${userId}' and target_id='${aninhaId}'`);
  check("a curtida que gerou o aviso foi gravada", liked[0]?.action === "like", liked);

  // Devolve tudo: as seções seguintes contam com o deck cheio e com a curtida da Aninha.
  await sql(`delete from swipes where swiper_id='${userId}' and target_id='${aninhaId}'`);
  await sql(`insert into swipes (swiper_id, target_id, action) values ('${aninhaId}', '${userId}', 'like')
    on conflict (swiper_id, target_id) do update set action = 'like'`);
  await sql(`delete from push_subscriptions where endpoint like '%/__push/aninha'`);

  await sql(`update profiles set pref_churches = '{}' where id='${userId}'`);
}

// ---- anúncios
{
  // Cadastra pelo formulário do admin: é o caminho real, com o upload pela service role.
  // O navegador não consegue subir para a pasta ads/ (a RLS exige a pasta do próprio usuário).
  await admin.goto(`${APP}/admin/anuncios`);
  await admin.getByPlaceholder("Título").fill("Curso de louvor");
  await admin.getByPlaceholder("Mini descrição").fill("Aulas toda semana na sua cidade");
  await admin.getByPlaceholder(/wa\.me/).fill("https://wa.me/5511999990000");
  await admin.getByLabel("Imagem do anúncio").setInputFiles(photoPath);

  // A fixture é 1800x2400 (3:4), fora do 3:5 que o card espera: o aviso tem de aparecer.
  await admin.getByText("Essa proporção não é 3:5").waitFor();
  check("o formulário avisa quando a proporção corta a imagem", true);
  await shot(admin, "44-admin-anuncio");

  await admin.getByRole("button", { name: "Publicar anúncio" }).click();
  await admin.getByRole("button", { name: "Pausar" }).waitFor();
  check("admin publica o anúncio", (await countRows("ads where active")) === 1);

  const ad = (await sql("select id, image_path from ads"))[0];
  const stored = await (await fetch(`${BACKEND}/__files`)).json();
  check(
    "a imagem do anúncio vai para o Storage",
    stored.some((key) => key.endsWith(ad.image_path)),
    ad.image_path,
  );

  // 4 pessoas no deck e um anúncio a cada 3: o anúncio é o quarto card.
  await user.goto(`${APP}/inicio`);
  await user.getByRole("article").waitFor();
  for (let skipped = 0; skipped < 3; skipped += 1) {
    await user.getByRole("button", { name: "Passar" }).click();
    await user.waitForTimeout(650);
  }

  const adCard = user.getByRole("article", { name: "Anúncio: Curso de louvor" });
  await adCard.waitFor();
  await adCard.getByText("Patrocinado").waitFor();
  check("o anúncio entra entre os cards de pessoa", true);
  await user.waitForTimeout(400);
  await shot(user, "45-anuncio-no-deck");

  check("a exibição é registrada", await waitForRows("ad_events where kind = 'impression'", 1));

  const href = await adCard.getByRole("link", { name: /^Abrir / }).getAttribute("href");
  check("o botão leva ao link do anunciante", href === "https://wa.me/5511999990000", href);

  // Anúncio não tem linha em profiles: se o deck chamasse o record_swipe aqui, a pessoa
  // veria "Não deu para salvar sua última escolha" e o swipe não entraria.
  const swipesBefore = await countRows(`swipes where swiper_id='${userId}'`);
  await user.getByRole("button", { name: "Passar" }).click();
  await user.waitForTimeout(900);
  check(
    "passar no anúncio não tenta gravar swipe",
    (await countRows(`swipes where swiper_id='${userId}'`)) === swipesBefore,
    swipesBefore,
  );
  check(
    "passar no anúncio não mostra erro",
    (await user.getByText("Não deu para salvar sua última escolha.").count()) === 0,
  );

  // O corte do Pro é no servidor: o active_ads devolve lista vazia para quem assina.
  await sql(`update profiles set is_pro = true where id='${userId}'`);
  await sql(`delete from swipes where swiper_id='${userId}'`);
  await user.goto(`${APP}/inicio`);
  await user.getByRole("article").waitFor();
  for (let skipped = 0; skipped < 3; skipped += 1) {
    await user.getByRole("button", { name: "Passar" }).click();
    await user.waitForTimeout(650);
  }
  check(
    "Pro não vê anúncio no deck",
    (await user.getByRole("article", { name: /^Anúncio:/ }).count()) === 0,
  );
  await sql(`update profiles set is_pro = false where id='${userId}'`);

  // O relatório do admin soma o que foi registrado.
  await admin.reload();
  await admin.getByText(/1 alcance · 0 cliques/).waitFor();
  check("o painel mostra alcance e cliques do anúncio", true);

  await admin.getByRole("button", { name: "Pausar" }).click();
  await admin.getByRole("button", { name: "Ativar" }).waitFor();
  check("admin pausa o anúncio", (await countRows("ads where active")) === 0);
}

for (const { context } of Object.values(members)) await context.close();

// ---- outras telas
{
  const iphone = await browser.newContext({
    ...mobile,
    viewport: { width: 375, height: 667 },
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  });
  const INSTALL_GUIDE = "Adicione o app à tela inicial";
  const logIn = async (target) => {
    await target.getByLabel("E-mail").fill(EMAIL);
    await target.getByLabel("Senha").fill(PASSWORD);
    await target.getByRole("button", { name: "Entrar" }).click();
    await target.waitForURL("**/inicio");
  };

  const page = await iphone.newPage();
  await page.goto(`${APP}/entrar`);
  await logIn(page);
  const guide = page.getByRole("dialog", { name: INSTALL_GUIDE });
  await guide.waitFor();
  await page.waitForTimeout(600);
  await shot(page, "25-guia-iphone");
  check("iOS ensina a instalar logo depois do login", await guide.getByText("Adicionar à Tela de Início").isVisible());
  const dismiss = guide.getByRole("button", { name: "Agora não" });
  const dismissBox = await dismiss.boundingBox();
  check("guia cabe no iPhone pequeno", dismissBox.y + dismissBox.height <= 667, dismissBox);

  await dismiss.click();
  await guide.waitFor({ state: "hidden" });
  await sql(`delete from swipes where swiper_id='${userId}'`);
  await page.reload();
  await page.getByRole("button", { name: "Curtir" }).waitFor();
  await page.waitForTimeout(600);
  await shot(page, "25-iphone-pequeno");
  check("guia dispensado não volta", !(await guide.isVisible()));

  const dismissedDaysAgo = (days) =>
    page.evaluate(
      (at) => localStorage.setItem("install-guide-dismissed", String(at)),
      Date.now() - days * 24 * 60 * 60 * 1000,
    );
  await dismissedDaysAgo(2);
  await page.reload();
  await page.getByRole("button", { name: "Curtir" }).waitFor();
  await page.waitForTimeout(400);
  check("guia respeita o intervalo do lembrete", !(await guide.isVisible()));
  await dismissedDaysAgo(4);
  await page.reload();
  await guide.waitFor();
  check("guia volta depois do intervalo", true);
  await dismiss.click();
  await guide.waitFor({ state: "hidden" });

  await page.goto(`${APP}/perfil/editar`);
  await page.getByRole("button", { name: "Sair" }).click();
  await page.waitForURL("**/entrar");
  await logIn(page);
  await guide.waitFor();
  check("guia volta no login seguinte", true);

  const installed = await iphone.newPage();
  await installed.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  await installed.goto(`${APP}/inicio`);
  await installed.getByRole("button", { name: "Curtir" }).waitFor();
  await installed.waitForTimeout(400);
  check(
    "com o app instalado o guia não aparece",
    !(await installed.getByRole("dialog", { name: INSTALL_GUIDE }).isVisible()),
  );
  const accountMarked = async () => {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const [profile] = await sql(`select app_installed_at from profiles where id='${userId}'`);
      if (profile.app_installed_at) return true;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    return false;
  };
  check("abrir o app instalado marca a conta", await accountMarked());

  // Sem a dispensa no storage, só a marca da conta segura o guia, como no Safari do iPhone.
  await page.evaluate(() => localStorage.removeItem("install-guide-dismissed"));
  await page.reload();
  await page.getByRole("button", { name: "Curtir" }).waitFor();
  await page.waitForTimeout(400);
  check("depois de instalar o navegador não lembra mais", !(await guide.isVisible()));
  await iphone.close();
  await sql(`update profiles set app_installed_at = null where id='${userId}'`);

  const android = await browser.newContext({
    ...mobile,
    userAgent:
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
  });
  const droid = await android.newPage();
  watch(droid, "android");
  await droid.goto(`${APP}/entrar`);
  await droid.waitForLoadState("networkidle");
  // O Chrome dispara o evento antes do login, e o login não recarrega a página.
  await droid.evaluate(() => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    event.prompt = async () => {
      window.installPrompted = true;
    };
    window.dispatchEvent(event);
  });
  await logIn(droid);
  const droidGuide = droid.getByRole("dialog", { name: INSTALL_GUIDE });
  await droidGuide.waitFor();
  await droid.waitForTimeout(600);
  await shot(droid, "27-guia-android");
  await droidGuide.getByRole("button", { name: "Instalar agora" }).click();
  await droidGuide.waitFor({ state: "hidden" });
  check("Android instala em um toque depois do login", await droid.evaluate(() => window.installPrompted === true));

  // Sem o evento, como no Firefox, sobra o caminho pelo menu do navegador.
  // Quem fechou o banner antigo ainda tem a chave dele, e isso não pode esconder o guia.
  await droid.evaluate(() => {
    localStorage.removeItem("install-guide-dismissed");
    localStorage.setItem("install-prompt-dismissed", "1");
  });
  await droid.reload();
  await droidGuide.waitFor();
  await droid.waitForTimeout(600);
  await shot(droid, "28-guia-android-menu");
  check("Android sem o evento ensina pelo menu", await droidGuide.getByText("Instalar app").isVisible());

  await droid.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
  await droidGuide.waitFor({ state: "hidden" });
  check("instalar no Android marca a conta na hora", await accountMarked());
  await android.close();

  // O Chrome de teste não fala com o serviço de push: a inscrição é a única parte simulada.
  const notifying = await browser.newContext({ ...mobile, reducedMotion: "reduce" });
  await notifying.addInitScript(() => {
    Object.defineProperty(Notification, "permission", { get: () => "default" });
    Notification.requestPermission = async () => "granted";
    PushManager.prototype.getSubscription = async () => null;
    PushManager.prototype.subscribe = async () => ({
      toJSON: () => ({
        endpoint: "https://fcm.googleapis.com/fcm/send/e2e",
        keys: { p256dh: "chave-publica", auth: "segredo" },
      }),
    });
  });
  const pushPage = await notifying.newPage();
  await pushPage.goto(`${APP}/entrar`);
  await logIn(pushPage);
  await pushPage.evaluate(() => navigator.serviceWorker.ready);
  await pushPage.goto(`${APP}/matches`);
  await pushPage.getByRole("button", { name: "Ativar" }).click();
  await pushPage.getByRole("button", { name: "Ativar" }).waitFor({ state: "hidden" });
  check("autorizar notificações guarda o aparelho", (await sql(`select user_id from push_subscriptions where endpoint like '%/e2e'`))[0]?.user_id === userId);
  await sql(`delete from push_subscriptions where endpoint like '%/e2e'`);
  await notifying.close();

  // ---- versão nova
  const deployed = await (await fetch(`${APP}/api/version`)).json();
  check("servidor informa a versão do deploy", deployed.version === "e2e", deployed);

  // Sem o service worker, o Playwright enxerga o pedido e consegue simular um deploy novo.
  const updating = await browser.newContext({ ...mobile, reducedMotion: "reduce", serviceWorkers: "block" });
  const updatePage = await updating.newPage();
  await updatePage.goto(`${APP}/entrar`);
  await logIn(updatePage);
  await updatePage.waitForLoadState("networkidle");
  // O Next tira o atributo ao iniciar, para não atrapalhar a hidratação: só o HTML cru tem.
  check("página traz a versão do deploy", (await (await fetch(`${APP}/entrar`)).text()).includes('data-dpl-id="e2e"'));

  const updateButton = updatePage.getByRole("button", { name: "Atualizar" });
  const markPage = () => updatePage.evaluate(() => { window.samePage = true; });
  const pageKept = () => updatePage.evaluate(() => window.samePage === true);
  const returnToApp = () => updatePage.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

  await markPage();
  await returnToApp();
  await updatePage.waitForTimeout(500);
  check("sem deploy novo, nada acontece", (await pageKept()) && !(await updateButton.isVisible()));

  await updatePage.route("**/api/version", (route) => route.fulfill({ json: { version: "deploy-novo" } }));
  await returnToApp();
  await updatePage.waitForFunction(() => window.samePage !== true);
  check("ao voltar para o app, a versão nova entra sozinha", true);

  await updatePage.waitForLoadState("networkidle");
  await markPage();
  await returnToApp();
  await updateButton.waitFor();
  await shot(updatePage, "44-versao-nova");
  check("não recarrega em loop e passa a avisar", await pageKept());

  await updatePage.evaluate(() => sessionStorage.clear());
  await updatePage.goto(`${APP}/perfil/editar`);
  await updatePage.getByLabel("Bio").waitFor();
  // Digitar antes da hidratação perde o texto, e o teste culparia a atualização.
  await updatePage.waitForLoadState("networkidle");
  await updatePage.getByLabel("Bio").fill("Rascunho que não pode sumir");
  await markPage();
  await returnToApp();
  await updateButton.waitFor();
  const draft = { kept: await pageKept(), bio: await updatePage.getByLabel("Bio").inputValue() };
  check(
    "com formulário na tela, só avisa e mantém o que foi digitado",
    draft.kept && draft.bio === "Rascunho que não pode sumir",
    draft,
  );
  await updateButton.click();
  await updatePage.waitForFunction(() => window.samePage !== true);
  check("o botão aplica a versão nova", true);
  await updating.close();

  const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "pt-BR" });
  const site = await desktop.newPage();
  watch(site, "desktop");
  await site.goto(APP);
  await site.waitForLoadState("networkidle");
  await shot(site, "26-lp-desktop");
  await desktop.close();
}

// ---- campos novos, denúncia e relato de problema
//
// Fica no fim porque a denúncia tira o perfil denunciado do deck de quem denunciou: no
// meio do arquivo isso mudaria o deck debaixo dos testes seguintes.
{
  const context = await browser.newContext(mobile);
  const page = await context.newPage();
  watch(page, "perfil-extra");

  await page.goto(`${APP}/entrar`);
  await page.getByLabel("E-mail").fill(EMAIL);
  await page.getByLabel("Senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL("**/inicio");

  // Atividade na igreja, escolaridade e filhos
  await page.goto(`${APP}/perfil/editar`);
  await page.getByLabel("O que você faz na igreja").fill("Baterista");
  await page.getByLabel("Escolaridade").selectOption("superior_completo");
  await page.getByLabel("Filhos").selectOption("2");
  // Pelo rótulo: a tela de edição tem dois formulários, e o outro é o de sair.
  await page.getByRole("button", { name: "Salvar" }).click();
  await page.waitForURL(/\/perfil\//);

  await page.getByText("Detalhes").waitFor();
  await shot(page, "27-perfil-detalhes");
  for (const [label, text] of [
    ["a atividade na igreja", "Baterista"],
    ["a escolaridade", "Ensino Superior Completo"],
    ["os filhos", "2 filhos"],
  ]) {
    check(`o perfil mostra ${label}`, (await page.getByText(text).count()) > 0);
  }
  const saved = await sql(`select church_role, children, education from profiles where id='${userId}'`);
  check(
    "os três campos novos ficam salvos",
    saved[0]?.church_role === "Baterista" && saved[0]?.children === 2 && saved[0]?.education === "superior_completo",
    saved,
  );

  // Denúncia de perfil
  const target = (await sql("select id from profiles where gender='female' and onboarded_at is not null limit 1"))[0].id;
  await page.goto(`${APP}/perfil/${target}`);
  await page.getByRole("button", { name: /Denunciar/ }).click();
  await page.getByRole("dialog").waitFor();
  await shot(page, "28-denuncia");
  await page.getByText("Perfil falso ou roubado").click();
  await page.locator('textarea[name="details"]').fill("As fotos são de outra pessoa");
  await page.getByRole("button", { name: "Enviar denúncia" }).click();
  await page.getByText("Recebemos a sua denúncia").waitFor();
  const reported = await sql(`select reason, details from profile_reports where target_id='${target}'`);
  check(
    "a denúncia chega ao banco com motivo e relato",
    reported[0]?.reason === "perfil_falso" && reported[0]?.details === "As fotos são de outra pessoa",
    reported,
  );
  // A mesma denúncia não entra duas vezes, e para quem denunciou o efeito é o mesmo da
  // primeira: a tela confirma em vez de recusar.
  await page.goto(`${APP}/perfil/${target}`);
  await page.getByRole("button", { name: /Denunciar/ }).click();
  await page.getByText("Perfil falso ou roubado").click();
  await page.getByRole("button", { name: "Enviar denúncia" }).click();
  await page.getByText("Recebemos a sua denúncia").waitFor();
  const again = await sql(`select count(*)::int as n from profile_reports where target_id='${target}'`);
  check("denunciar de novo confirma sem duplicar a linha", again[0]?.n === 1, again);

  // Configurações e relato de problema
  await page.goto(`${APP}/perfil/configuracoes`);
  await page.getByText("Achou um problema?").waitFor();
  await shot(page, "29-configuracoes");
  await page.locator('textarea[name="message"]').fill("A foto não sobe no iPhone");
  await page.getByRole("button", { name: "Enviar relato" }).click();
  await page.getByText("Recebemos o seu relato").waitFor();
  const bug = await sql(`select message from bug_reports where user_id='${userId}'`);
  check("o relato de problema chega ao banco", bug[0]?.message === "A foto não sobe no iPhone", bug);
  await context.close();

  // As duas filas no painel
  const queueContext = await browser.newContext(mobile);
  const queue = await queueContext.newPage();
  watch(queue, "painel-denuncias");
  await queue.goto(`${APP}/entrar`);
  await queue.getByLabel("E-mail").fill("admin@exemplo.com");
  await queue.getByLabel("Senha").fill("nova-senha-admin");
  await queue.getByRole("button", { name: "Entrar" }).click();
  await queue.waitForURL("**/admin");

  await queue.getByRole("link", { name: "Denúncias" }).click();
  await queue.waitForURL("**/admin/denuncias");
  await queue.getByText("As fotos são de outra pessoa").waitFor();
  check("a denúncia aparece na fila do painel", true);
  await shot(queue, "30-painel-denuncias");

  await queue.getByRole("button", { name: "Marcar como resolvida" }).click();
  await queue.getByRole("button", { name: "Voltar para a fila" }).waitFor();
  const resolved = await sql(`select resolved_at from profile_reports where target_id='${target}'`);
  check("o painel tira a denúncia da fila sem apagar", resolved[0]?.resolved_at !== null, resolved);

  await queue.getByRole("link", { name: /Problemas/ }).click();
  await queue.getByText("A foto não sobe no iPhone").waitFor();
  check("o relato de problema aparece na outra fila", true);
  await queueContext.close();
}

// ---- vídeos
//
// O link cadastrado pelo formulário é do Kwai de propósito: é a única das quatro
// plataformas sem oEmbed, então o cadastro não sai da máquina e o teste não depende da
// internet. O do YouTube entra direto no banco, para conferir o card que toca aqui dentro.
{
  const panelContext = await browser.newContext(mobile);
  const panel = await panelContext.newPage();
  watch(panel, "painel-videos");
  await panel.goto(`${APP}/entrar`);
  await panel.getByLabel("E-mail").fill("admin@exemplo.com");
  await panel.getByLabel("Senha").fill("nova-senha-admin");
  await panel.getByRole("button", { name: "Entrar" }).click();
  await panel.waitForURL("**/admin");

  await panel.goto(`${APP}/admin/videos`);
  await panel.getByPlaceholder("Cole o link do vídeo").fill("https://www.kwai.com/@pastorjovem/video/5214890123456");
  await panel.getByPlaceholder("Título (opcional)").fill("Culto de jovens na quarta");
  await panel.getByPlaceholder("Canal ou perfil (opcional)").fill("@pastorjovem");
  await panel.getByRole("button", { name: "Adicionar vídeo" }).click();
  await panel.getByRole("button", { name: "Pausar" }).waitFor();

  const cadastrado = await sql("select source, external_id, url, title from videos");
  check(
    "o admin cadastra o vídeo pelo link",
    cadastrado.length === 1 &&
      cadastrado[0].source === "kwai" &&
      cadastrado[0].external_id === "5214890123456" &&
      cadastrado[0].title === "Culto de jovens na quarta",
    cadastrado,
  );

  // O mesmo link de novo não pode virar duas linhas na aba.
  await panel.getByPlaceholder("Cole o link do vídeo").fill("https://www.kwai.com/@pastorjovem/video/5214890123456");
  await panel.getByRole("button", { name: "Adicionar vídeo" }).click();
  await panel.getByText("Esse vídeo já está cadastrado.").waitFor();
  check("o mesmo vídeo não entra duas vezes", (await countRows("videos")) === 1);

  // Link válido, plataforma que o app não exibe: o servidor recusa com nome aos bois.
  await panel.getByPlaceholder("Cole o link do vídeo").fill("https://vimeo.com/123456");
  await panel.getByRole("button", { name: "Adicionar vídeo" }).click();
  await panel.getByText("Link não reconhecido.", { exact: false }).waitFor();
  check("link de plataforma que o app não exibe não entra", (await countRows("videos")) === 1);

  await sql(`insert into videos (source, external_id, url, title, author)
    values ('youtube', 'dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'Louvor da manhã', 'Canal Jovem')`);
  await shot(panel, "50-admin-videos");

  // A aba, pela pessoa.
  const watcherContext = await browser.newContext(mobile);
  const watcher = await watcherContext.newPage();
  watch(watcher, "videos");
  await watcher.goto(`${APP}/entrar`);
  await watcher.getByLabel("E-mail").fill(EMAIL);
  await watcher.getByLabel("Senha").fill(PASSWORD);
  await watcher.getByRole("button", { name: "Entrar" }).click();
  await watcher.waitForURL("**/inicio");

  await watcher.getByRole("link", { name: "Vídeos" }).click();
  await watcher.waitForURL("**/videos");
  await watcher.getByText("Louvor da manhã").waitFor();
  check("a aba abre pela navegação de baixo", watcher.url().endsWith("/videos"));
  check("os dois vídeos aparecem no feed", (await watcher.getByRole("article").count()) === 2);

  // O YouTube toca aqui dentro; o resto abre fora. A promessa do card tem de ser a mesma
  // nas duas pontas, para ninguém ficar esperando um vídeo que vai abrir em outro app.
  //
  // Sem conferir o player em si: o script do YouTube não carrega no teste (nada aqui sai
  // da máquina), e o card cai para a capa com botão — que é justamente o caminho de volta
  // que o feed tem de ter quando a rede falha.
  check(
    "o card do YouTube não manda sair do app",
    (await watcher.getByText("YouTube").count()) === 1 &&
      (await watcher.getByText("Abre no YouTube").count()) === 0,
  );
  check("o card do Kwai avisa que abre fora", (await watcher.getByText("Abre no Kwai").count()) === 1);
  await shot(watcher, "51-videos");

  // Pausar no painel tem de sumir da aba, não só parar de ser oferecido.
  await panel.goto(`${APP}/admin/videos`);
  await panel.getByRole("button", { name: "Pausar" }).first().click();
  await panel.getByRole("button", { name: "Ativar" }).first().waitFor();
  await watcher.reload();
  await watcher.getByRole("article").first().waitFor();
  check(
    "vídeo pausado sai da aba",
    (await watcher.getByRole("article").count()) === 1 &&
      (await watcher.getByText("Louvor da manhã").count()) === 0,
  );

  await watcherContext.close();
  await panelContext.close();
  await sql("delete from videos");
}

// ---- esqueci minha senha
//
// Fica no fim porque troca a senha do João de verdade: daqui para frente a antiga não
// vale mais. É o par do cadastro sem e-mail — entrar não depende da caixa de entrada,
// mas voltar depois de esquecer a senha depende, e esse é o único caminho que sobrou.
{
  const NEW_PASSWORD = "senha-nova-2";
  const context = await browser.newContext(mobile);
  const page = await context.newPage();
  watch(page, "senha");

  await page.goto(`${APP}/entrar`);
  await page.getByRole("link", { name: "Esqueci minha senha" }).click();
  await page.waitForURL("**/recuperar");
  check("o login leva para a recuperação", page.url().endsWith("/recuperar"));

  // Recarrega antes de digitar: nesta versão do Next a rota anterior fica montada em
  // segundo plano, e o formulário do login teria um segundo campo de e-mail na página.
  await page.goto(`${APP}/recuperar`);

  // E-mail sem conta recebe a mesma resposta de quem tem: a tela não pode virar uma forma
  // de descobrir quem está cadastrado.
  await page.getByLabel("E-mail").fill(`ninguem.${stamp}@exemplo.com`);
  await page.locator('form button[type="submit"]').click();
  await page.getByText("Confira o seu e-mail").waitFor();
  const noAccount = await (await fetch(`${BACKEND}/__recovery?email=ninguem.${stamp}@exemplo.com`)).json();
  check("e-mail sem conta responde igual e não gera token", noAccount.token === null, noAccount);

  await page.goto(`${APP}/recuperar`);
  await page.getByLabel("E-mail").fill(EMAIL);
  await page.locator('form button[type="submit"]').click();
  await page.getByText("Confira o seu e-mail").waitFor();
  await shot(page, "27-recuperar");

  const { token } = await (await fetch(`${BACKEND}/__recovery?email=${EMAIL}`)).json();
  check("a recuperação gera o token do link", typeof token === "string" && token.length > 0, token);

  await page.goto(`${APP}/nova-senha`);
  await page.getByText("Esse link está incompleto").waitFor();
  check("sem token, a tela não mostra o formulário", true);

  await page.goto(`${APP}/nova-senha?token=${token}`);
  await page.locator('input[name="password"]').fill(NEW_PASSWORD);
  await page.locator('input[name="confirm"]').fill("outra-senha-9");
  await page.locator('form button[type="submit"]').click();
  await page.locator('form [role="alert"]').waitFor();
  check(
    "senhas diferentes não passam",
    (await page.locator('form [role="alert"]').innerText()).includes("não são iguais"),
  );

  await page.locator('input[name="password"]').fill(NEW_PASSWORD);
  await page.locator('input[name="confirm"]').fill(NEW_PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL("**/inicio");
  check("a senha nova já entra no app", page.url().endsWith("/inicio"));
  await context.close();

  // Um uso só: o link do e-mail não pode virar uma chave permanente.
  const reuse = await browser.newContext(mobile);
  const reusePage = await reuse.newPage();
  await reusePage.goto(`${APP}/nova-senha?token=${token}`);
  await reusePage.locator('input[name="password"]').fill("terceira-senha-3");
  await reusePage.locator('input[name="confirm"]').fill("terceira-senha-3");
  await reusePage.locator('form button[type="submit"]').click();
  await reusePage.locator('form [role="alert"]').waitFor();
  check(
    "o link não vale duas vezes",
    (await reusePage.locator('form [role="alert"]').innerText()).includes("não vale mais"),
  );
  await reuse.close();

  const back = await browser.newContext(mobile);
  const backPage = await back.newPage();
  await backPage.goto(`${APP}/entrar`);
  await backPage.getByLabel("E-mail").fill(EMAIL);
  await backPage.getByLabel("Senha").fill(PASSWORD);
  await backPage.getByRole("button", { name: "Entrar" }).click();
  await backPage.getByText("E-mail ou senha incorretos.").waitFor();
  check("a senha antiga deixa de valer", true);

  await backPage.getByLabel("Senha").fill(NEW_PASSWORD);
  await backPage.getByRole("button", { name: "Entrar" }).click();
  await backPage.waitForURL("**/inicio");
  check("a senha nova entra pelo login", backPage.url().endsWith("/inicio"));
  await back.close();
}

// ---- mensagem do dia
{
  // A rota é pública como qualquer outra: o que separa o agendador de um curioso é o
  // segredo. Sem ele, a notificação da base inteira estaria a um GET de distância.
  const semSegredo = await fetch(`${APP}/api/cron/daily-message`);
  check("a rota do cron recusa quem não tem o segredo", semSegredo.status === 401, semSegredo.status);

  const errado = await fetch(`${APP}/api/cron/daily-message`, {
    headers: { authorization: "Bearer segredo-errado" },
  });
  check("segredo errado também não passa", errado.status === 401, errado.status);

  const aninha = (await sql("select id from profiles where nickname = 'Aninha'"))[0].id;
  const device = createECDH("prime256v1");
  device.generateKeys();
  await sql(`insert into push_subscriptions (endpoint, user_id, p256dh, auth) values
    ('${BACKEND}/__push/diaria', '${aninha}', '${device.getPublicKey("base64url")}', '${randomBytes(16).toString("base64url")}')`);

  // Quantos aparelhos existem no banco. A mensagem do dia é o único aviso que fala com a
  // base inteira: as outras seções do teste deixaram inscrições pelo caminho, e é para
  // todas elas que o envio tem de ir.
  const inscritos = (await sql("select endpoint from push_subscriptions")).length;
  const antes = (await (await fetch(`${BACKEND}/__pushes`)).json()).length;
  const cron = { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } };

  const primeira = await (await fetch(`${APP}/api/cron/daily-message`, cron)).json();
  check("o cron envia para todos os aparelhos inscritos", primeira.sent === inscritos, {
    primeira,
    inscritos,
  });

  const depois = await (await fetch(`${BACKEND}/__pushes`)).json();
  const enviados = depois.slice(antes).map(({ path }) => path);
  check("saiu uma notificação por aparelho", enviados.length === inscritos, enviados);
  check(
    "o aparelho inscrito agora recebeu a mensagem",
    enviados.includes("/__push/diaria"),
    enviados,
  );

  // O mesmo dia, de novo: o agendador pode repetir a chamada, e a segunda não pode virar
  // uma segunda notificação.
  const segunda = await (await fetch(`${APP}/api/cron/daily-message`, cron)).json();
  const aindaDepois = (await (await fetch(`${BACKEND}/__pushes`)).json()).length;
  check("a segunda chamada do dia não envia nada", Boolean(segunda.skipped), segunda);
  check("e ninguém recebe duas vezes", aindaDepois === depois.length, { aindaDepois });

  const registro = await sql("select message_key, sent_to from daily_messages");
  check(
    "o envio fica registrado com a mensagem e quantos receberam",
    registro.length === 1 && registro[0].sent_to === inscritos && Boolean(registro[0].message_key),
    registro,
  );

  // Desligar nas configurações tira a pessoa do envio do dia seguinte.
  await sql(`update profiles set daily_message = false where id = '${aninha}'`);
  await sql("delete from daily_messages");
  const marcados = (await (await fetch(`${BACKEND}/__pushes`)).json()).length;
  const terceira = await (await fetch(`${APP}/api/cron/daily-message`, cron)).json();
  const aposDesligar = await (await fetch(`${BACKEND}/__pushes`)).json();
  const novos = aposDesligar.slice(marcados).map(({ path }) => path);
  check(
    "quem desligou não recebe a mensagem do dia",
    terceira.sent === inscritos - 1 && !novos.includes("/__push/diaria"),
    { terceira, inscritos, novos },
  );

  await sql(`update profiles set daily_message = true where id = '${aninha}'`);
  await sql(`delete from push_subscriptions where endpoint like '%/__push/diaria'`);
  await sql("delete from daily_messages");
}

await browser.close();

console.log("\nProblemas de console:");
for (const problem of [...new Set(problems)]) console.log(" -", problem);
console.log(failures === 0 ? "\nFluxo inteiro passou." : `\n${failures} falha(s).`);
process.exit(failures === 0 ? 0 : 1);
