// Só os hosts do WhatsApp. Um erro de digitação no .env não pode virar um redirecionamento
// para fora: quem acabou de entregar nome, e-mail e telefone confia no destino.
const WHATSAPP_HOSTS = new Set(["chat.whatsapp.com", "wa.me", "api.whatsapp.com"]);

/**
 * A fronteira entre os dois grupos: até 29 anos, um; de 30 em diante, o outro.
 *
 * Fica aqui porque é a regra, e não configuração: mudar a faixa é mudar os dois grupos de
 * uma vez, e isso tem que aparecer no diff — não num painel da Vercel.
 */
export const YOUNG_MAX_AGE = 29;

/**
 * Valida o link do grupo vindo do ambiente. Devolve `undefined` quando a variável está
 * vazia, malformada ou aponta para outro lugar — e aí a landing só mostra a confirmação,
 * sem levar ninguém a lugar nenhum.
 *
 * Separado da action por ser a regra que decide para onde a pessoa vai: é a parte que
 * precisa de teste, e a action não dá para testar sem banco.
 */
export function parseWhatsappGroupUrl(
  raw: string | undefined,
  // O nome da variável entra só no log. São duas agora, e "link inválido" sem dizer qual
  // obrigaria a conferir as duas para achar o erro de digitação.
  variable = "O link do grupo do WhatsApp",
): string | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    console.error(`${variable} não é uma URL válida.`);
    return undefined;
  }

  // Sem http puro: o convite viajaria em claro e qualquer rede no caminho o leria.
  if (url.protocol !== "https:") {
    console.error(`${variable} precisa ser https.`);
    return undefined;
  }

  // Comparação de host exata. `endsWith(".whatsapp.com")` deixaria passar um domínio
  // como `whatsapp.com.exemplo.net`, que não é do WhatsApp.
  if (!WHATSAPP_HOSTS.has(url.hostname)) {
    console.error(`${variable} não aponta para o WhatsApp:`, url.hostname);
    return undefined;
  }

  return url.toString();
}

/**
 * O grupo da faixa de idade que a pessoa escolheu.
 *
 * Dois grupos, e não um: a conversa de quem tem 20 anos não é a de quem tem 45, e o grupo
 * único fazia os dois públicos se olharem de lado. A idade vem do formulário da /lp — é o
 * único lugar onde ela é perguntada antes do grupo.
 *
 * Sem idade (ou com um valor que não é número), devolve `undefined` em vez de escolher um
 * dos dois: não dar o link é ruim, mas pôr alguém na faixa errada é pior — e é o tipo de
 * erro que ninguém desfaz depois que a pessoa já entrou.
 */
export function groupUrlForAge(age: number | null | undefined): string | undefined {
  if (typeof age !== "number" || !Number.isFinite(age)) return undefined;

  // As duas leituras escritas à mão, e não `process.env[nome]`: o bundler só substitui o
  // acesso literal, e a forma dinâmica viraria `undefined` em runtime de edge.
  return age <= YOUNG_MAX_AGE
    ? parseWhatsappGroupUrl(process.env.WHATSAPP_GROUP_URL_YOUNG, "WHATSAPP_GROUP_URL_YOUNG")
    : parseWhatsappGroupUrl(process.env.WHATSAPP_GROUP_URL_OLDER, "WHATSAPP_GROUP_URL_OLDER");
}
