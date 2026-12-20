/** Mesaj metnini düz yazı ve bağlantı parçalarına ayırır. Yalnızca http(s) ve www. adresleri bağlantı olur. */
export type MessagePart = { text: string; href?: string; host?: string };

const URL_RE = /(?:https?:\/\/|www\.)[^\s<>"']+/gi;

export function messageParts(text: string): MessagePart[] {
  const src = String(text || "");
  const out: MessagePart[] = [];
  let at = 0;
  for (const m of src.matchAll(URL_RE)) {
    let raw = m[0].replace(/[.,;:!?…]+$/, "");
    // "(bkz. https://site.com)" → kapanan parantez adrese ait değil
    while (raw.endsWith(")") && raw.split(")").length > raw.split("(").length) raw = raw.slice(0, -1).replace(/[.,;:!?…]+$/, "");
    let url: URL;
    try {
      url = new URL(/^www\./i.test(raw) ? `https://${raw}` : raw);
    } catch {
      continue;
    }
    if (!url.hostname.includes(".")) continue;
    if (m.index > at) out.push({ text: src.slice(at, m.index) });
    out.push({ text: raw, href: url.href, host: url.hostname.replace(/^www\./, "") });
    at = m.index + raw.length;
  }
  if (at < src.length) out.push({ text: src.slice(at) });
  return out;
}

/** Aynı adres iki kez yazılmışsa tek düğme */
export const messageLinks = (text: string) =>
  messageParts(text).filter((p, i, all): p is Required<MessagePart> => !!p.href && all.findIndex((x) => x.href === p.href) === i);
