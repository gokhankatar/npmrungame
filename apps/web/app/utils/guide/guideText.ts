/**
 * Rehber metni → güvenli HTML. Metin önce kaçırılır; yalnızca paragraf, "- " madde listesi ve **kalın** desteklenir.
 */
const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const inline = (t: string) => esc(t).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");

export function guideHtml(body: string): string {
  const out: string[] = [];
  for (const para of body.replace(/\r/g, "").split(/\n{2,}/)) {
    const lines = para.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    let list: string[] = [];
    let text: string[] = [];
    const flush = () => {
      if (text.length) out.push(`<p>${text.map(inline).join("<br>")}</p>`);
      if (list.length) out.push(`<ul>${list.map((l) => `<li>${inline(l)}</li>`).join("")}</ul>`);
      text = [];
      list = [];
    };
    for (const l of lines) {
      const m = l.match(/^[-*•]\s+(.*)$/);
      if (m) {
        if (text.length) {
          out.push(`<p>${text.map(inline).join("<br>")}</p>`);
          text = [];
        }
        list.push(m[1]!);
      } else {
        if (list.length) {
          out.push(`<ul>${list.map((x) => `<li>${inline(x)}</li>`).join("")}</ul>`);
          list = [];
        }
        text.push(l);
      }
    }
    flush();
  }
  return out.join("");
}


/** "Gelişiyor" bilgisindeki kalan gün (en az 1) */
export const guideDaysLeft = (untilMs: number, now = Date.now()) => Math.max(1, Math.ceil((untilMs - now) / 86_400_000));
