# Ágape

MVP de um app de relacionamento para jovens cristãos: cadastro direto, perfil com vídeo e fotos, home com cards e stories, chat, eventos e assinatura Pro. Roda como PWA.

Stack: Next.js 16, TypeScript, Tailwind 4, Supabase e AbacatePay.

> "Ágape" e os textos da LP são provisórios. O nome fica em `lib/config.ts`, junto com o preço exibido, que precisa ser igual ao do produto no AbacatePay.

## Como funciona

1. A pessoa se cadastra pela LP (`/`): nome, e-mail e WhatsApp.
2. A tela da senha (`/convite/[token]`) abre na hora. Não há aprovação nem verificação de e-mail — o mesmo link também sai por e-mail, como segunda chance para quem fecha a aba antes de terminar. Quem esquece a senha depois troca em `/recuperar`.
3. Ela preenche o perfil (`/perfil/editar`): vídeo e fotos, gostos, igreja, o que faz na igreja, filhos e escolaridade. A home só abre com o perfil completo.
4. Na home (`/inicio`), curte ou passa nos cards. A curtida avisa quem recebeu, por notificação, e curtida dos dois lados vira match (`/matches`). Quem foi curtido não volta ao deck; quem foi passado reaparece depois de 7 dias.
5. Qualquer pessoa posta quantos stories quiser. O dono vê quem viu e quem curtiu.
6. Quem deu match conversa pelo chat do app (`/conversas/[id]`), sem precisar do Pro.
7. No plano gratuito são `FREE_SWIPES_PER_DAY` swipes e `FREE_SUPER_LIKES_PER_DAY` super like por dia, e em `/curtidas` só aparece quem mandou super like — o resto da lista fica coberto. O Pro (`/pro`) abre a lista, libera o WhatsApp, deixa criar eventos, dá `PRO_SUPER_LIKES_PER_DAY` super likes por dia e tira os anúncios.
8. Em `/eventos`, todo mundo vê e confirma presença. Criar evento é do Pro.
9. Em `/videos`, um feed de vídeos curtos sobre igreja, cadastrados pela equipe. O app guarda
   o link, não o arquivo.
10. Dentro do perfil de alguém dá para denunciar a pessoa, e em `/perfil/configuracoes` dá para relatar um problema. As duas filas chegam em `/admin/denuncias`, onde a equipe resolve ou bloqueia.
11. O admin cadastra anúncios em `/admin/anuncios`. Eles entram entre os cards do deck, um a cada `ADS_EVERY` pessoas. Quem é Pro não recebe nenhum.

## Rodando localmente

Precisa de Node 24 e de um projeto no Supabase.

```bash
npm install
cp .env.example .env.local
```

1. Preencha o `.env.local`.
2. Aplique as migrations de `supabase/migrations`, em ordem, pelo SQL Editor do Supabase ou com `supabase db push`.
3. Em Authentication > Sign In / Providers, desligue **Allow new users to sign up**. As contas só nascem pelo convite.
4. Crie o admin e, se quiser, os perfis de exemplo:

```bash
npm run admin:create -- voce@exemplo.com
npm run seed:demo
npm run dev
```

O app abre em <http://localhost:3000> e o admin entra por `/entrar`.

## Scripts

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Sobe o app em modo de desenvolvimento |
| `npm run build` | Gera o build de produção |
| `npm run lint` | Roda o ESLint |
| `npm test` | Roda os testes unitários e os do banco |
| `npm run test:unit` | Testa as regras puras: telefone, convite e webhook |
| `npm run test:db` | Aplica as migrations num Postgres em memória e testa RLS e RPCs |
| `npm run test:e2e` | Roda o fluxo completo no Chrome contra um backend simulado |
| `npm run admin:create -- <email>` | Cria um admin ou promove uma conta existente |
| `npm run seed:demo` | Cria 8 perfis de exemplo. Rodar de novo faz metade deles curtir as contas reais, para mostrar o match |
| `npm run seed:demo -- --remove` | Apaga os perfis de exemplo |
| `npm run seed:videos` | Cadastra a lista curada de `scripts/videos.json` na aba Vídeos |
| `npm run seed:bots` | Cria os perfis de apresentação com as mídias de `public/bot`. Rodar de novo renova os stories deles e faz os bots curtirem as contas reais |
| `npm run seed:bots -- --remove` | Apaga os perfis de apresentação |
| `npm run icons` | Gera os ícones do PWA em `public/icons` |

## Testes

Rode `npm test` a cada mudança e `npm run test:e2e` antes de publicar. Toda correção de bug deve entrar com um teste que falharia sem ela.

- **Banco** (`scripts/test-migration.ts`): repetição no deck, quem vê o quê nos stories, métricas, anúncios, preferências, chat, eventos, denúncias, relatos de problema, aviso de curtida, mensagem do dia, aba de vídeos e
  acesso direto às tabelas.
- **Ponta a ponta** (`tests/e2e/regression.mjs`): do cadastro na LP ao cancelamento do Pro, passando por stories, métricas, chat, eventos, denúncia, configurações, recuperação de senha,
  mensagem do dia, aba de vídeos e PWA.

A regressão usa o Chromium do Playwright: instale uma vez com `npx playwright-core install chromium`. Ela usa as migrations reais num Postgres em memória, com Supabase e AbacatePay simulados em `tests/e2e/fake-backend.mjs`, e gera o build em `.next-e2e`. Nada toca os serviços de verdade. As capturas de tela ficam em `tests/e2e/.output/shots`.

## AbacatePay

1. Crie na loja um produto de assinatura mensal e coloque o id em `ABACATEPAY_PRO_PRODUCT_ID`.
2. Gere uma chave com as permissões `SUBSCRIPTION:CREATE` (para abrir o checkout) e `SUBSCRIPTION:DELETE` (para o cancelamento). Sem a primeira, `/subscriptions/create` responde 401/403 e o checkout não abre.
3. Cadastre o webhook apontando para a URL abaixo, com os eventos de assinatura e de checkout:

```text
https://SEU_DOMINIO/api/webhooks/abacatepay?webhookSecret=SEU_SEGREDO
```

Use o mesmo segredo em `ABACATEPAY_WEBHOOK_SECRET`.

No Dev mode, o cartão `4242 4242 4242 4242` é aprovado. Teste com ele antes de ir para produção, porque a documentação não descreve o formato completo do evento de assinatura. Eventos que não casam com nenhuma assinatura ficam em `payment_events` com `processed_at` nulo, para conferência.

O cancelamento no AbacatePay é imediato e irreversível, e a tela do Pro avisa isso antes de confirmar. Para demonstrações, o admin libera o Pro sem cobrança na aba Ativos.

## Painel

Cinco telas, com a navegação no topo de todas:

- **`/admin` — Métricas.** Cadastros, perfis completos, quem abriu o app e quando, divisão
  por gênero, faixa de idade, região e estado, e o funil por origem de tráfego. Os números
  saem das funções `admin_metrics`, `admin_daily`, `admin_sources` e `admin_logins`
  (migration 0019), que só a chave de serviço executa — a agregação acontece no banco para
  nenhum dado pessoal da base inteira precisar passar pelo servidor do app.
- **`/admin/usuarios` — Lista.** Quem se cadastrou, quem completou o perfil e quem está bloqueado.
- **`/admin/denuncias` — Denúncias e problemas.** As duas filas abrem no que ainda não foi
  olhado. Em cada denúncia dá para bloquear a pessoa denunciada ali mesmo, e o card mostra
  quantas denúncias ela já recebeu — é o número que diz se é caso isolado ou padrão.
- **`/admin/anuncios` — Anúncios.**
- **`/admin/videos` — Vídeos.** Cola o link, e o título e a capa vêm da plataforma.

Cada gráfico traz "Ver os números", que abre a mesma informação em tabela: no celular não
existe passar o mouse, e sem a tabela o valor de uma barra pequena não teria como ser lido.

As cores dos gráficos ficam em `app/globals.css`, fora do `@theme`, com o porquê de cada
uma. Elas foram escolhidas para serem separáveis por quem tem daltonismo sobre o fundo
escuro do app — não são cores de marca e não devem ser trocadas por gosto.

### O que o painel ainda não mostra

Gasto, impressões e cliques dos anúncios. O token em `META_CAPI_ACCESS_TOKEN` é um System
User da Conversions API e só tem o escopo `read_ads_dataset_quality`: ele **escreve** evento
de conversão e não lê nada da conta de anúncio (`/me/adaccounts` responde
`(#200) Missing Permissions`). Para trazer esses números é preciso um segundo token, com
`ads_read` e acesso à conta de anúncio, e aí a Marketing API dá gasto, alcance, CTR, CPC,
CPM e custo por lead, com quebra por campanha, criativo, estado, idade e gênero. A Meta só
devolve agregado: quem é quem continua vindo daqui, pelo `lead_id` e pela `utm_source`.

## Anúncios

O admin cadastra em `/admin/anuncios`: imagem, título, mini descrição e link. Curtir o card,
tocar na imagem ou usar o botão Abrir leva ao link, que precisa ser `https://`.

**A imagem precisa ser 1080x1800 px (3:5).** O card do deck não tem proporção fixa: ele é
`flex-1` numa coluna `h-dvh`, então a altura depende do aparelho e das safe areas, e a
proporção varia de ~0,60 (iPhone 15 Pro Max no navegador) a ~0,87 (iPhone SE). Por isso:

- Mantenha logo, rosto e texto na **faixa central**. As bordas de cima e de baixo (~280px cada)
  podem ser cortadas, dependendo do aparelho.
- O terço de baixo fica sob o degradê com o título e a descrição. Não coloque texto ali.
- O formulário avisa quando a proporção enviada não é 3:5, mas não bloqueia.

O limite de redimensionamento é `MAX_AD_EDGE` (1800), separado do `MAX_PHOTO_EDGE` das fotos de
perfil: com o teto de 1440 a imagem 3:5 chegaria em 864px de largura e ficaria mole no celular.

Métricas ficam em `ad_events`. A exibição é **única por anúncio/pessoa/dia** (índice único
parcial), para a tabela não crescer sem limite; o clique conta todas as vezes. Excluir um
anúncio leva os eventos junto, então para guardar o histórico o admin pausa em vez de excluir.

## Vídeos

A aba `/videos` é um feed de vídeos curtos sobre igreja, um card por tela. **O app guarda o
link, nunca o arquivo**: baixar e hospedar vídeo de terceiro é reprodução de obra protegida
sem autorização (LDA 9.610/98) e viola o termo de uso das quatro plataformas — com anúncio do
nosso lado não há argumento de citação que segure. Quem toca é a plataforma de origem, e é
ela que conta a visualização.

Quem cadastra é a equipe, em `/admin/videos`. Ninguém posta de dentro do app: sem curadoria,
uma aba de vídeo em app de relacionamento vira o canal de divulgação de quem descobrir
primeiro.

**No YouTube o vídeo começa sozinho**, mudo, quando o card chega na tela, e o botão de som
liga o áudio — é a IFrame Player API, que deixa dar play e pause por código, mais um
IntersectionObserver dizendo qual card está na tela. O card de cima e o de baixo ficam com o
player montado para a troca ser instantânea. A barra de controles sai por parâmetro oficial
(`controls=0`); o que o termo da API não permite é cobrir ou alterar o player, então a nossa
casca fica nas bordas e o miolo do card continua sendo dele.

O feed é feito para **Shorts verticais**: o player é esticado até cobrir o card, como a capa.
Um vídeo horizontal cadastrado aqui aparece bem ampliado, mostrando só o meio da imagem.

Só o **YouTube** toca dentro do app — é o único cujo player aceita iframe e tem API. TikTok,
Instagram e Kwai viram card que abre no app deles, e o card diz isso antes do toque. Não é
escolha de gosto:

- **TikTok** está descontinuando o oEmbed, e a Display API só lê os vídeos do próprio criador
  logado: não há caminho legítimo para puxar vídeo de terceiro.
- **Instagram** liberou o oEmbed sem token em junho de 2026, mas o embed é um cartão com
  marca própria, que na prática manda assistir no Instagram.
- **Kwai** não publica nada. Para ele, o admin digita título e autor na mão.

Título, autor e capa vêm do oEmbed da própria plataforma, e **nada disso é obrigatório**: se o
endereço sair do ar, o admin preenche os campos e a aba continua. A capa é copiada para o
Storage (`videos/`) porque a URL que o TikTok e o Instagram devolvem expira em horas.

Para encher a aba de uma vez, `scripts/videos.json` traz uma lista curada de Shorts
brasileiros de relacionamento cristão, vida cristã, conteúdo católico e louvor:

```bash
npm run seed:videos
npm run seed:videos -- --remove
```

O script faz o mesmo caminho do painel, em lote, e rodar de novo não duplica nada. A lista
é para começar, não para ficar: a graça da aba é ela mudar.

Pausar em `/admin/videos` tira o vídeo da aba na hora — quem filtra é a RLS, não o app.

## PWA

O manifest está em `app/manifest.ts` e o service worker em `public/sw.js`. Ele guarda só arquivos estáticos e a tela `/offline`, e nunca o HTML das páginas, que tem dados de quem está logado. Ao mudar a estratégia de cache, troque a constante `CACHE`.

A instalação exige HTTPS fora do `localhost`. Para testar no celular em desenvolvimento, use `next dev --experimental-https`.

Um PWA reaberto da memória do celular continua com o JavaScript antigo, e as Server Actions dele somem no deploy seguinte. Para isso não acontecer, cada deploy tem uma versão (`deploymentId`, em `next.config.ts`):

- Ao navegar, o próprio Next percebe a diferença e recarrega a página inteira.
- Ao voltar para o app, `components/update-prompt.tsx` compara a versão com `/api/version`. Sem formulário na tela, recarrega sozinho, uma vez por versão. Com formulário, mostra o aviso, para não apagar o que a pessoa digitou.
- Com o app aberto, a checagem roda a cada `UPDATE_CHECK_MS` e só mostra o aviso.

A versão vem de `VERCEL_DEPLOYMENT_ID`, com `VERCEL_GIT_COMMIT_SHA` como alternativa. Mantenha ligada a opção "Automatically expose System Environment Variables" na Vercel. Em `next dev`, sem essas variáveis, nada disso roda.

Ao chegar em `/inicio` pelo navegador do celular, a pessoa vê o guia de instalação (`components/install-prompt.tsx`), com o passo a passo do aparelho dela. Quem está no Chrome do Android instala em um toque. A detecção e o evento de instalação ficam em `lib/install.ts`. Depois de "Agora não", o guia volta a cada `INSTALL_REMINDER_DAYS` e em todo login. Ele não aparece no computador. Para ver no computador, use a emulação de celular do DevTools.

Ao abrir o app instalado, ou ao instalar pelo Chrome, a conta recebe `profiles.app_installed_at` e o guia não aparece mais em nenhum navegador. A marca fica no banco porque, no iPhone, o Safari não enxerga o storage do app instalado.

## Afinidade

Bairro, cidade, estado e até 3 gostos (`{ "emoji": "🏖", "hobbie": "Praia" }`) ficam no perfil e aparecem para as outras pessoas. As regras estão em `lib/affinity.ts`: gosto em comum é ter um emoji igual, e mesma região é ter a mesma cidade e o mesmo estado. O card, o perfil e a tela de match mostram todos os gostos da pessoa, com os em comum em destaque, e avisam quando ela é da mesma região.

Perfis criados antes da migration `0004` ficam sem esses dados até serem editados. `npm run seed:bots` atualiza os bots que já existem. Em `seed:demo`, rode com `--remove` e depois de novo.

Altura, igreja e cor da pele são opcionais. A igreja aparece no card, e quem é da mesma igreja vem primeiro no deck. A cor da pele nunca sai das RPCs. As opções ficam em `lib/config.ts`.

Em `/perfil/editar`, a pessoa escolhe quem quer ver por sexo e igreja. Lista vazia significa sem filtro, e em sexo mantém o padrão: o sexo oposto. A regra de sexo vale nos dois sentidos (`can_pair`): duas pessoas só se veem se cada uma quiser ver o sexo da outra. Quem não informou igreja fica de fora de quem filtrou por ela.

**Não existe filtro por cor da pele** (migration `0026`). Escolher a cor de quem aparece é peneirar gente por raça, e o app não oferece esse botão. A coluna da preferência foi apagada, não escondida. Com ela, foi embora o único uso que a `skin_color` do perfil tinha — hoje ela é coletada e não decide nada.

## Chat e notificações

O chat é só entre quem deu match, e desfazer o match fecha a conversa. As tabelas não têm grant para os clientes: tudo passa pelas funções da migration `0007`, que conferem o match a cada chamada.

Com a conversa aberta, o navegador consulta o Supabase a cada `CHAT_POLL_MS`, direto e sem passar pelo servidor do app. Uma mensagem conta como visualizada quando a conversa está aberta e visível.

As notificações usam Web Push e dependem da autorização da pessoa, pedida na home e em `/matches`. No iPhone, só funcionam com o app instalado na tela inicial. Nem o texto da mensagem nem o nome de quem curtiu vão na notificação: ela aparece na tela bloqueada, e o nome de quem curtiu é justamente o que o Pro vende.

Para ligar, gere as chaves e coloque nas variáveis `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT`, inclusive na Vercel:

```bash
npx web-push generate-vapid-keys
```

Sem elas, o app funciona normalmente e não oferece as notificações. Trocar as chaves invalida os aparelhos já inscritos.

O link da senha, a recuperação de senha, novas mensagens, matches e pagamentos usam Resend. Configure `RESEND_API_KEY` e um `RESEND_FROM_EMAIL` de um domínio verificado no Resend. Sem essas variáveis, o app continua funcionando, mas os e-mails não são enviados.

### Mensagem do dia

Toda manhã sai uma notificação com um versículo, sorteado da lista em `lib/daily-message.ts`.
Os textos ficam no código de propósito: é conteúdo editorial, revisado em commit, e não dado
que alguém cria por uma tela. O banco só guarda qual mensagem saiu em qual dia
(`daily_messages`), e é isso que evita repetir a frase da semana passada e enviar duas vezes
no mesmo dia — a data é chave primária, então a segunda chamada para aqui.

Quem dispara é um agendamento no GitHub (`.github/workflows/mensagem-do-dia.yml`), que chama
`/api/cron/daily-message` às 10h UTC, ou seja 7h de Brasília. Fica lá, e não na Vercel, porque
o cron de lá depende do plano da conta; o do GitHub não depende de nada além do repositório.
Para mudar o horário, mude o cron do workflow — está em UTC, e o Brasil não tem horário de
verão. Nenhum agendador é pontual: o GitHub pode atrasar alguns minutos, mais em horário de
pico. Ele também desliga agendamentos de repositório parado por 60 dias.

O workflow precisa de dois secrets no repositório (Settings > Secrets and variables >
Actions): `APP_URL`, o endereço do app sem barra no final, e `CRON_SECRET`, o mesmo valor da
variável na Vercel. Dá para disparar na mão pela aba Actions, em "Run workflow".

A rota fica aberta na internet como qualquer outra, então ela exige `CRON_SECRET` em
`Authorization: Bearer`. **Sem a variável, a rota recusa tudo**, inclusive o agendador: é
melhor o aviso não sair do que qualquer um poder notificar a base inteira. Para disparar na
mão:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://SEU_DOMINIO/api/cron/daily-message
```

Repetir a chamada é seguro: a data é chave primária, então o segundo disparo do dia responde
`skipped` sem enviar nada. Quem preferir não depender do GitHub pode agendar do próprio banco,
com as extensões `pg_cron` e `pg_net` do Supabase:

```sql
select cron.schedule('mensagem-do-dia', '0 10 * * *', $$
  select net.http_get(
    url := 'https://SEU_DOMINIO/api/cron/daily-message',
    headers := jsonb_build_object('Authorization', 'Bearer SEU_SEGREDO')
  );
$$);
```

Cada pessoa desliga a mensagem do dia em `/perfil/configuracoes`, e começa ligada. O botão
existe para que a saída de quem se incomoda não seja bloquear a notificação no navegador —
de lá não se volta, e com ela iriam também os avisos de curtida e de mensagem.

Para melhorar a entrega, verifique o domínio remetente no Resend e publique os registros SPF e DKIM indicados por ele. Configure também um DMARC no DNS, começando com uma política de monitoramento (`p=none`) antes de endurecê-la. Use endereço do seu próprio domínio como remetente, não um endereço gratuito.

## Eventos

Só quem criou edita e exclui, e essa pessoa já entra como confirmada. As fotos ficam na pasta dela no Storage e saem junto quando são removidas. A data é sempre lida e mostrada em horário de Brasília (`lib/event-date.ts`). A lista mostra os próximos eventos e os do último dia, e um evento que já começou não aceita novas confirmações.

## Antes de lançar

- Remover os perfis de exemplo com `npm run seed:demo -- --remove` e `npm run seed:bots -- --remove`. Para quem usa o app, eles parecem pessoas reais.
- Apagar `public/bot`: tudo que fica em `public` é servido publicamente.
- Publicar política de privacidade e termos. Crença religiosa e cor da pele são dados sensíveis na LGPD, e o tratamento pede consentimento específico.
- Criar denúncia de mensagens e de eventos. A de perfil já existe, e o bloqueio sai do painel.
- Colocar limite de tentativas na LP e no login, que hoje têm só um honeypot na LP.
