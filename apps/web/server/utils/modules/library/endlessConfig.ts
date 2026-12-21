/**
 * Sonu olmayan oyunlar listesinin site sahibi ayarı: varsayılandan çıkarılanlar ve elle eklenenler.
 * Kayıt: ops/endless_games { removed: key[], added: {key,name}[] } (yalnızca sunucu okur / yazar).
 *
 * Oyun türü (kindOf) eşzamanlı hesaplanır: ayar bellekte tutulur, dakikada bir arka planda tazelenir.
 * Üç web kopyası var; bir kopyada yapılan değişiklik diğerlerine en geç bir dakikada yansır.
 */
import { endlessEntries, isEndlessName, type EndlessEntry, type EndlessOverrides } from "~/utils/games/endlessGames";
import { normName } from "~/utils/games/completion";
import { cacheDelPrefix } from "../../infra/cache";
import { docCommit, docGet } from "../../infra/docStore";

const DOC = "ops/endless_games";
const REFRESH_MS = 60_000;

let current: EndlessOverrides = { removed: [], added: [] };
let loadedAt = 0;
let loading: Promise<EndlessOverrides> | null = null;

function parse(d: Record<string, any> | null | undefined): EndlessOverrides {
  const removed = Array.isArray(d?.removed) ? d!.removed.map(String).filter(Boolean) : [];
  const added = (Array.isArray(d?.added) ? d!.added : [])
    .map((e: any) => ({ key: String(e?.key || ""), name: String(e?.name || "") }))
    .filter((e: EndlessEntry) => e.key && e.name);
  return { removed, added };
}

/** Ayarı okur (bir dakika saklanır) */
export function loadEndless(force = false): Promise<EndlessOverrides> {
  if (!force && Date.now() - loadedAt < REFRESH_MS) return Promise.resolve(current);
  loading ??= docGet(DOC)
    .then((d) => {
      current = parse(d);
      loadedAt = Date.now();
      return current;
    })
    .catch(() => current)
    .finally(() => {
      loading = null;
    });
  return loading;
}

/** Eşzamanlı: bellekteki ayarla karar verir, eskiyse arka planda tazeler */
export function isEndless(name: string): boolean {
  if (Date.now() - loadedAt >= REFRESH_MS) void loadEndless();
  return isEndlessName(name, current);
}

export const activeEndless = (): EndlessEntry[] => endlessEntries(current);

export type EndlessChange = { action: "remove" | "restore" | "add"; key?: string; name?: string };

/** Site sahibinin değişikliği. Bitirme taramaları da sıfırlanır (yeni karar hemen görünsün) */
export async function changeEndless(c: EndlessChange): Promise<EndlessOverrides> {
  const o = await loadEndless(true);
  const removed = new Set(o.removed);
  let added = [...o.added];
  if (c.action === "add") {
    const name = String(c.name || "").trim().slice(0, 120);
    const key = normName(name);
    if (!key || key.length < 2) throw createError({ statusCode: 400, statusMessage: "bad_name" });
    removed.delete(key);
    if (!endlessEntries({ removed: [...removed], added }).some((e) => e.key === key)) added.push({ key, name });
  } else {
    const key = String(c.key || "");
    if (!key) throw createError({ statusCode: 400, statusMessage: "bad_key" });
    if (c.action === "remove") {
      // Elle eklenen silinir, varsayılan "çıkarıldı" diye işaretlenir (geri alınabilsin)
      if (added.some((e) => e.key === key)) added = added.filter((e) => e.key !== key);
      else removed.add(key);
    } else removed.delete(key);
  }
  const next = { removed: [...removed], added };
  await docCommit([{ type: "set", path: DOC, data: { ...next, updatedAtMs: Date.now() } }]);
  current = next;
  loadedAt = Date.now();
  await cacheDelPrefix("finished:sync:").catch(() => {});
  return next;
}
