/**
 * As mensagens do dia.
 *
 * Lista fixa, no código: é conteúdo editorial, revisado em commit, e não dado que alguém
 * cria por uma tela. O banco só guarda qual saiu em qual dia (migration 0024).
 *
 * Os textos seguem a Almeida de domínio público, abreviados para caber na notificação —
 * Android corta o corpo por volta de 120 caracteres na tela bloqueada, e o que não couber
 * ali é texto que ninguém vai ler. Antes de ir para produção, vale a revisão de alguém da
 * igreja: citação errada em app cristão é o tipo de erro que custa confiança.
 */
export type DailyMessage = {
  /** Estável: é o que fica gravado no histórico. Renomear uma `key` reescreve o passado. */
  key: string;
  text: string;
  reference: string;
};

export const MAX_DAILY_MESSAGE_BODY = 140;

export const DAILY_MESSAGES: DailyMessage[] = [
  { key: "salmos-23-1", text: "O Senhor é o meu pastor; nada me faltará.", reference: "Salmos 23:1" },
  { key: "salmos-23-4", text: "Ainda que eu ande pelo vale da sombra da morte, não temerei mal algum.", reference: "Salmos 23:4" },
  { key: "filipenses-4-13", text: "Posso todas as coisas naquele que me fortalece.", reference: "Filipenses 4:13" },
  { key: "filipenses-4-6", text: "Não estejais inquietos por coisa alguma.", reference: "Filipenses 4:6" },
  { key: "filipenses-4-19", text: "O meu Deus suprirá todas as vossas necessidades.", reference: "Filipenses 4:19" },
  { key: "filipenses-4-8", text: "Tudo o que é verdadeiro, honesto, justo, puro e amável: nisso pensai.", reference: "Filipenses 4:8" },
  { key: "proverbios-3-5", text: "Confia no Senhor de todo o teu coração e não te estribes no teu próprio entendimento.", reference: "Provérbios 3:5" },
  { key: "proverbios-4-23", text: "Sobre tudo o que se deve guardar, guarda o teu coração, porque dele procede a vida.", reference: "Provérbios 4:23" },
  { key: "proverbios-15-1", text: "A resposta branda desvia o furor.", reference: "Provérbios 15:1" },
  { key: "proverbios-18-22", text: "O que acha uma esposa acha o bem e alcança o favor do Senhor.", reference: "Provérbios 18:22" },
  { key: "proverbios-16-9", text: "O homem põe o seu coração no caminho, mas o Senhor lhe dirige os passos.", reference: "Provérbios 16:9" },
  { key: "salmos-37-4", text: "Deleita-te também no Senhor, e ele te concederá o que deseja o teu coração.", reference: "Salmos 37:4" },
  { key: "salmos-37-5", text: "Entrega o teu caminho ao Senhor, confia nele, e ele tudo fará.", reference: "Salmos 37:5" },
  { key: "salmos-37-23", text: "Os passos de um homem bom são confirmados pelo Senhor.", reference: "Salmos 37:23" },
  { key: "josue-1-9", text: "Esforça-te e tem bom ânimo; não temas, nem te espantes, porque o Senhor é contigo.", reference: "Josué 1:9" },
  { key: "salmos-119-105", text: "Lâmpada para os meus pés é a tua palavra, e luz para o meu caminho.", reference: "Salmos 119:105" },
  { key: "mateus-11-28", text: "Vinde a mim, todos os que estais cansados e oprimidos, e eu vos aliviarei.", reference: "Mateus 11:28" },
  { key: "mateus-6-33", text: "Buscai primeiro o reino de Deus, e todas estas coisas vos serão acrescentadas.", reference: "Mateus 6:33" },
  { key: "mateus-6-34", text: "Basta ao dia o seu próprio mal.", reference: "Mateus 6:34" },
  { key: "mateus-5-8", text: "Bem-aventurados os limpos de coração, porque eles verão a Deus.", reference: "Mateus 5:8" },
  { key: "mateus-7-7", text: "Pedi, e dar-se-vos-á; buscai, e encontrareis; batei, e abrir-se-vos-á.", reference: "Mateus 7:7" },
  { key: "mateus-18-20", text: "Onde estiverem dois ou três reunidos em meu nome, ali estou eu no meio deles.", reference: "Mateus 18:20" },
  { key: "mateus-26-41", text: "Vigiai e orai, para que não entreis em tentação.", reference: "Mateus 26:41" },
  { key: "1-pedro-5-7", text: "Lançando sobre ele toda a vossa ansiedade, porque ele tem cuidado de vós.", reference: "1 Pedro 5:7" },
  { key: "joao-3-16", text: "Deus amou o mundo de tal maneira que deu o seu Filho unigênito.", reference: "João 3:16" },
  { key: "joao-14-6", text: "Eu sou o caminho, e a verdade, e a vida.", reference: "João 14:6" },
  { key: "joao-13-34", text: "Que vos ameis uns aos outros, como eu vos amei.", reference: "João 13:34" },
  { key: "lamentacoes-3-23", text: "Renovam-se cada manhã as misericórdias do Senhor; grande é a sua fidelidade.", reference: "Lamentações 3:22-23" },
  { key: "eclesiastes-4-9", text: "Melhor é serem dois do que um, porque têm melhor paga do seu trabalho.", reference: "Eclesiastes 4:9" },
  { key: "eclesiastes-3-1", text: "Para tudo há tempo, e há tempo para todo o propósito debaixo do céu.", reference: "Eclesiastes 3:1" },
  { key: "eclesiastes-12-1", text: "Lembra-te do teu Criador nos dias da tua mocidade.", reference: "Eclesiastes 12:1" },
  { key: "romanos-12-12", text: "Alegrai-vos na esperança, sede pacientes na tribulação, perseverai na oração.", reference: "Romanos 12:12" },
  { key: "romanos-12-2", text: "Transformai-vos pela renovação do vosso entendimento.", reference: "Romanos 12:2" },
  { key: "romanos-8-31", text: "Se Deus é por nós, quem será contra nós?", reference: "Romanos 8:31" },
  { key: "romanos-8-28", text: "Todas as coisas contribuem juntamente para o bem daqueles que amam a Deus.", reference: "Romanos 8:28" },
  { key: "romanos-5-5", text: "A esperança não traz confusão, porque o amor de Deus está derramado em nossos corações.", reference: "Romanos 5:5" },
  { key: "1-corintios-13-4", text: "O amor é sofredor, é benigno; o amor não é invejoso.", reference: "1 Coríntios 13:4" },
  { key: "1-corintios-13-7", text: "O amor tudo sofre, tudo crê, tudo espera, tudo suporta.", reference: "1 Coríntios 13:7" },
  { key: "1-corintios-6-20", text: "Glorificai, pois, a Deus no vosso corpo.", reference: "1 Coríntios 6:20" },
  { key: "1-corintios-16-14", text: "Todas as vossas coisas sejam feitas com amor.", reference: "1 Coríntios 16:14" },
  { key: "galatas-5-22", text: "O fruto do Espírito é: amor, alegria, paz, longanimidade, benignidade.", reference: "Gálatas 5:22" },
  { key: "galatas-6-9", text: "Não nos cansemos de fazer o bem, porque a seu tempo ceifaremos.", reference: "Gálatas 6:9" },
  { key: "efesios-4-32", text: "Sede uns para com os outros benignos, perdoando-vos uns aos outros.", reference: "Efésios 4:32" },
  { key: "efesios-4-2", text: "Suportando-vos uns aos outros em amor.", reference: "Efésios 4:2" },
  { key: "colossenses-4-6", text: "A vossa palavra seja sempre agradável, temperada com sal.", reference: "Colossenses 4:6" },
  { key: "colossenses-3-23", text: "Tudo quanto fizerdes, fazei-o de coração, como ao Senhor.", reference: "Colossenses 3:23" },
  { key: "isaias-40-31", text: "Os que esperam no Senhor renovarão as suas forças.", reference: "Isaías 40:31" },
  { key: "isaias-41-10", text: "Não temas, porque eu sou contigo; não te assombres, porque eu sou o teu Deus.", reference: "Isaías 41:10" },
  { key: "isaias-43-19", text: "Eis que faço uma coisa nova; agora mesmo sairá à luz.", reference: "Isaías 43:19" },
  { key: "salmos-46-1", text: "Deus é o nosso refúgio e fortaleza, socorro bem presente na angústia.", reference: "Salmos 46:1" },
  { key: "salmos-27-1", text: "O Senhor é a minha luz e a minha salvação; a quem temerei?", reference: "Salmos 27:1" },
  { key: "salmos-121-7", text: "O Senhor te guardará de todo o mal.", reference: "Salmos 121:7" },
  { key: "salmos-126-3", text: "Grandes coisas fez o Senhor por nós, pelas quais estamos alegres.", reference: "Salmos 126:3" },
  { key: "salmos-133-1", text: "Oh! quão bom e quão suave é que os irmãos vivam em união!", reference: "Salmos 133:1" },
  { key: "salmos-4-8", text: "Em paz me deitarei e dormirei, porque só tu, Senhor, me fazes habitar em segurança.", reference: "Salmos 4:8" },
  { key: "salmos-90-12", text: "Ensina-nos a contar os nossos dias, de tal maneira que alcancemos corações sábios.", reference: "Salmos 90:12" },
  { key: "salmos-139-14", text: "Graças te dou, porque de um modo assombrosamente maravilhoso me formaste.", reference: "Salmos 139:14" },
  { key: "neemias-8-10", text: "A alegria do Senhor é a vossa força.", reference: "Neemias 8:10" },
  { key: "exodo-14-14", text: "O Senhor pelejará por vós, e vós estareis quietos.", reference: "Êxodo 14:14" },
  { key: "1-tessalonicenses-5-18", text: "Em tudo dai graças, porque esta é a vontade de Deus.", reference: "1 Tessalonicenses 5:18" },
  { key: "2-timoteo-1-7", text: "Deus não nos deu espírito de temor, mas de fortaleza, e de amor, e de moderação.", reference: "2 Timóteo 1:7" },
  { key: "1-timoteo-4-12", text: "Ninguém despreze a tua mocidade; sê exemplo no amor, na fé e na pureza.", reference: "1 Timóteo 4:12" },
  { key: "2-corintios-12-9", text: "A minha graça te basta, porque o meu poder se aperfeiçoa na fraqueza.", reference: "2 Coríntios 12:9" },
  { key: "1-joao-4-19", text: "Nós o amamos porque ele nos amou primeiro.", reference: "1 João 4:19" },
  { key: "1-joao-4-8", text: "Deus é amor.", reference: "1 João 4:8" },
  { key: "1-joao-5-4", text: "Esta é a vitória que vence o mundo: a nossa fé.", reference: "1 João 5:4" },
  { key: "jeremias-33-3", text: "Clama a mim, e eu te responderei.", reference: "Jeremias 33:3" },
  { key: "jeremias-29-11", text: "Eu sei os pensamentos que tenho a vosso respeito: pensamentos de paz.", reference: "Jeremias 29:11" },
  { key: "1-samuel-16-7", text: "O homem vê a aparência, mas o Senhor olha o coração.", reference: "1 Samuel 16:7" },
  { key: "marcos-12-31", text: "Amarás o teu próximo como a ti mesmo.", reference: "Marcos 12:31" },
  { key: "hebreus-11-1", text: "A fé é o firme fundamento das coisas que se esperam.", reference: "Hebreus 11:1" },
  { key: "hebreus-13-8", text: "Jesus Cristo é o mesmo ontem, hoje e eternamente.", reference: "Hebreus 13:8" },
  { key: "tiago-1-19", text: "Todo o homem seja pronto para ouvir, tardio para falar, tardio para se irar.", reference: "Tiago 1:19" },
  { key: "miqueias-6-8", text: "Que pratiques a justiça, ames a misericórdia e andes humildemente com o teu Deus.", reference: "Miqueias 6:8" },
];

export const DAILY_MESSAGE_TITLE = "Palavra de hoje";

/** Quantos dias de histórico entram na conta para não repetir. */
export const DAILY_MESSAGE_MEMORY = 30;

export function dailyMessageBody({ text, reference }: DailyMessage) {
  return `${text} — ${reference}`;
}

/**
 * Sorteia a mensagem do dia evitando as que saíram há pouco.
 *
 * Sorteio, e não rodízio pela ordem da lista: a lista é lida em commit, e um rodízio puro
 * deixaria a mensagem de amanhã previsível pela de hoje. Quando o histórico cobre a lista
 * inteira — lista curta, ou memória grande — o filtro se anula em vez de não devolver nada.
 */
export function pickDailyMessage(recentKeys: string[] = [], random = Math.random()) {
  const recent = new Set(recentKeys);
  const fresh = DAILY_MESSAGES.filter((message) => !recent.has(message.key));
  const pool = fresh.length > 0 ? fresh : DAILY_MESSAGES;
  const index = Math.min(Math.floor(random * pool.length), pool.length - 1);
  return pool[index];
}
