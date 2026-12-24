/**
 * Rehber metni → güvenli HTML. Metin önce kaçırılır; **kalın** dışında satır içi biçim yok.
 * Satır türleri: "- " madde · "1. " adım adım yol · "| a | b |" tablo (ilk satır başlık) · "!! " dikkat kutusu · ">> " bilgi kutusu · kalanı paragraf
 */
const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const inline = (t: string) => esc(t).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");

type Kind = "p" | "li" | "step" | "row" | "warn" | "note";

function kindOf(l: string): { kind: Kind; text: string } {
  let m = l.match(/^[-*•]\s+(.*)$/);
  if (m) return { kind: "li", text: m[1]! };
  m = l.match(/^\d{1,2}[.)]\s+(.*)$/);
  if (m) return { kind: "step", text: m[1]! };
  if (/^\|.*\|$/.test(l)) return { kind: "row", text: l };
  m = l.match(/^!!\s*(.*)$/);
  if (m) return { kind: "warn", text: m[1]! };
  m = l.match(/^>>\s*(.*)$/);
  if (m) return { kind: "note", text: m[1]! };
  return { kind: "p", text: l };
}

const cells = (row: string) => row.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

function table(rows: string[]): string {
  const body = rows.map(cells).filter((r) => !r.every((c) => /^:?-{2,}:?$/.test(c) || c === ""));
  if (!body.length) return "";
  const [head, ...rest] = body;
  const width = Math.min(6, Math.max(...body.map((r) => r.length)));
  const pad = (r: string[]) => Array.from({ length: width }, (_, i) => r[i] ?? "");
  const th = pad(head!).map((c) => `<th>${inline(c)}</th>`).join("");
  const tr = rest.map((r) => `<tr>${pad(r).map((c, i) => `<td data-label="${esc(head![i] || "")}">${inline(c)}</td>`).join("")}</tr>`).join("");
  return `<div class="gt-table"><table><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table></div>`;
}

export type GuideLabels = { warn: string; note: string };
const TR: GuideLabels = { warn: "Dikkat", note: "Bilgi" };

function group(kind: Kind, items: string[], lb: GuideLabels): string {
  switch (kind) {
    case "li":
      return `<ul>${items.map((x) => `<li>${inline(x)}</li>`).join("")}</ul>`;
    case "step":
      return `<ol class="gt-steps">${items.map((x, i) => `<li><span class="gt-step-n">${i + 1}</span><div>${inline(x)}</div></li>`).join("")}</ol>`;
    case "row":
      return table(items);
    case "warn":
      return items.map((x) => `<aside class="gt-call gt-call--warn"><i class="mdi mdi-alert-octagon-outline" aria-hidden="true"></i><div><b>${esc(lb.warn)}</b>${inline(x)}</div></aside>`).join("");
    case "note":
      return items.map((x) => `<aside class="gt-call gt-call--note"><i class="mdi mdi-information-outline" aria-hidden="true"></i><div><b>${esc(lb.note)}</b>${inline(x)}</div></aside>`).join("");
    default:
      return `<p>${items.map(inline).join("<br>")}</p>`;
  }
}

/** Model işaretleri bazen satır içine yazar ("… listede. >> Not"): kendi satırlarına ayrılır */
export function guideLines(body: string): string {
  return body
    .replace(/\r/g, "")
    .replace(/[ \t]+(!!|>>)[ \t]+/g, "\n$1 ")
    .replace(/([.:!?])[ \t]+(\d{1,2})\.[ \t]+(?=\p{Lu})/gu, "$1\n$2. ")
    .split("\n")
    .map(splitTable)
    .join("\n");
}

/** "Metin. | A | B | | 1 | 2 |" → metin ve her tablo satırı ayrı satır */
function splitTable(line: string): string {
  const at = line.search(/(?:^|[ \t])\|[ \t]/);
  if (at < 0 || (line.match(/\|/g) || []).length < 3) return line;
  const head = line.slice(0, at).trim();
  const rows = line.slice(at).trim().replace(/\|[ \t]+\|/g, "|\n|");
  return head ? `${head}\n${rows}` : rows;
}

export function guideHtml(body: string, lb: GuideLabels = TR): string {
  const out: string[] = [];
  for (const para of guideLines(body).split(/\n{2,}/)) {
    let kind: Kind | null = null;
    let items: string[] = [];
    for (const raw of para.split("\n")) {
      const l = raw.trim();
      if (!l) continue;
      const k = kindOf(l);
      if (k.kind !== kind && kind) {
        out.push(group(kind, items, lb));
        items = [];
      }
      kind = k.kind;
      items.push(k.text);
    }
    if (kind && items.length) out.push(group(kind, items, lb));
  }
  return out.join("");
}

/** Bölüm türünün ikonu ve rengi (rehber sayfası ve kilitli içindekiler) */
const KIND_LOOK: Record<string, [string, string]> = {
  start: ["mdi-flag-checkered", "#69f0ae"],
  mechanics: ["mdi-sword-cross", "#f87171"],
  progression: ["mdi-chart-timeline-variant-shimmer", "#a78bfa"],
  builds: ["mdi-account-cog-outline", "#f472b6"],
  gear: ["mdi-shield-half-full", "#60a5fa"],
  economy: ["mdi-cash-multiple", "#fbbf24"],
  world: ["mdi-map-outline", "#34d399"],
  story: ["mdi-book-open-page-variant-outline", "#fb923c"],
  side: ["mdi-map-marker-question-outline", "#22d3ee"],
  achievements: ["mdi-trophy-outline", "#facc15"],
  tips: ["mdi-lightbulb-on-outline", "#fde047"],
};
export const guideIcon = (key: string) => KIND_LOOK[key]?.[0] || "mdi-text-box-outline";
export const guideColor = (key: string) => KIND_LOOK[key]?.[1] || "#66c0f4";
