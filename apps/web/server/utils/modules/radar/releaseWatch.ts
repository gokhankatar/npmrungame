/**
 * Radar çıkış tarihi takibi (cron, 6 saatte bir): oyuncuların Radar'ındaki oyunların tarihi yenilenir.
 * Tarih belli olunca ya da değişince o oyun Radar'ında olan herkese zil bildirimi gider.
 *
 * - Kaynak: IGDB (kimlik → Steam kimliği → birebir ad); orada kesin gün yoksa Steam mağazası.
 * - Karar: app/utils/radar/releaseDate.ts. Çıkmış oyunun eksik tarihi bildirimsiz yazılır.
 * - Bildirim: oyun + tarih başına tek kayıt; aynı tarih ikinci kez haber olmaz.
 */
import { apiFetch } from "../../integrations/api/apiClient";
import { docCommit, type WriteOp } from "../../infra/docStore";
import { steamHeaderUrl } from "../../integrations/steam/steamApi";
import { igdbImageUrl } from "../../integrations/igdb/igdb";
import { igdbQueued, nameToIgdb, normName, steamToIgdb } from "../library/timeToBeat";
import { igdbRelease, releaseChange, steamRelease, type IgdbRelease, type ReleaseInfo } from "~/utils/radar/releaseDate";

type Row = { uid: string; id: string; name: string; steamAppId: number | null; igdbId: number | null; releaseDate: string | null };
type Card = { id: number; name?: string; first_release_date?: number; release_dates?: IgdbRelease[]; cover?: { image_id?: string } };
export type ReleaseWatchResult = { ok: boolean; items: number; matched: number; updated: number; notified: number; ms: number; errors: string[] };

const BUDGET_MS = 60_000;
/** Steam mağazası 5 dakikada ~200 istek verir */
const MAX_STEAM = 60;
/** İlk turda çok eksik kapanırsa zil dolmasın */
const MAX_NEWS_PER_USER = 5;

const dayKey = (ms: number) => new Date(ms + 3 * 3600_000).toISOString().slice(0, 10);
const open = (r: Row, today: string) => !r.releaseDate || r.releaseDate.slice(0, 10) >= today;

export async function runReleaseWatch(now = Date.now()): Promise<ReleaseWatchResult> {
  const started = Date.now();
  const left = () => BUDGET_MS - (Date.now() - started);
  const errors: string[] = [];
  const fail = (what: string) => (e: any) => void errors.push(`${what}:${String(e?.message || e).slice(0, 80)}`);
  const today = dayKey(now);
  // Çıkmış ve tarihi yazılı oyun bir daha sorulmaz
  const rows = (await apiFetch<Row[]>("/internal/lists/all/upcoming_games", { timeout: 20_000 })).filter((r) => r.name && open(r, today));

  const cards = new Map<number, Card>();
  const load = async (ids: number[]) => {
    const want = [...new Set(ids)].filter((i) => !cards.has(i));
    for (let i = 0; i < want.length && left() > 0; i += 200) {
      const part = want.slice(i, i + 200);
      await igdbQueued<Card[]>(
        "games",
        `fields name,first_release_date,release_dates.date,release_dates.date_format,release_dates.status,cover.image_id; where id = (${part.join(",")}); limit 500;`
      )
        .then((list) => list.forEach((c) => cards.set(c.id, c)))
        .catch(fail("igdb"));
    }
  };

  // Eski kayıtlarda kimlik başka bir kaynağın olabilir: adı tutmayan kimliğe güvenilmez
  await load(rows.flatMap((r) => r.igdbId || []));
  const igdbOf = new Map<Row, number>();
  for (const r of rows) if (r.igdbId && normName(cards.get(r.igdbId)?.name || "") === normName(r.name)) igdbOf.set(r, r.igdbId);
  const bySteam = await steamToIgdb([...new Set(rows.filter((r) => !igdbOf.has(r)).flatMap((r) => r.steamAppId || []))]).catch(() => new Map<number, number>());
  for (const r of rows) if (!igdbOf.has(r) && r.steamAppId && bySteam.has(r.steamAppId)) igdbOf.set(r, bySteam.get(r.steamAppId)!);
  const byName = await nameToIgdb(rows.filter((r) => !igdbOf.has(r)).map((r) => r.name)).catch(() => new Map<string, number>());
  for (const r of rows) if (!igdbOf.has(r) && byName.has(normName(r.name))) igdbOf.set(r, byName.get(normName(r.name))!);
  await load([...igdbOf.values()]);

  const found = new Map<Row, ReleaseInfo>();
  for (const r of rows) {
    const c = cards.get(igdbOf.get(r) || 0);
    const info = c && igdbRelease(c.release_dates, c.first_release_date, now);
    if (info) found.set(r, info);
  }

  // IGDB'de kesin gün yoksa Steam mağazasına sorulur
  const apps = [...new Set(rows.filter((r) => r.steamAppId && !found.get(r)?.exact).map((r) => r.steamAppId!))].sort(() => Math.random() - 0.5).slice(0, MAX_STEAM);
  const store = new Map<number, ReleaseInfo>();
  for (let i = 0; i < apps.length && left() > 10_000; i += 5) {
    await Promise.all(
      apps.slice(i, i + 5).map(async (app) => {
        const r = await $fetch<any>("https://store.steampowered.com/api/appdetails", {
          query: { appids: app, filters: "release_date", cc: "US", l: "english" },
          timeout: 8_000,
          retry: 0,
        }).catch(() => null);
        const info = steamRelease(r?.[app]?.data?.release_date?.date);
        if (info) store.set(app, info);
      })
    );
  }
  for (const r of rows) {
    const info = r.steamAppId ? store.get(r.steamAppId) : undefined;
    if (info && !found.get(r)?.exact) found.set(r, info);
  }

  let updated = 0;
  const news: { r: Row; date: string; moved: boolean }[] = [];
  const changes = rows.flatMap((r) => {
    const c = releaseChange(r.releaseDate, found.get(r) || null, today);
    return c ? [{ r, ...c }] : [];
  });
  for (let i = 0; i < changes.length && left() > 0; i += 10) {
    await Promise.all(
      changes.slice(i, i + 10).map(({ r, date, news: kind }) =>
        apiFetch(`/internal/lists/${encodeURIComponent(r.uid)}/upcoming_games/${encodeURIComponent(r.id)}`, { method: "PATCH", body: { releaseDate: date, tba: false } })
          .then(() => {
            updated += 1;
            if (kind) news.push({ r, date, moved: kind === "moved" });
          })
          .catch(fail("patch"))
      )
    );
  }

  const perUser = new Map<string, number>();
  const ops: WriteOp[] = [];
  for (const { r, date, moved } of news.sort((a, b) => a.date.localeCompare(b.date))) {
    const n = (perUser.get(r.uid) || 0) + 1;
    if (n > MAX_NEWS_PER_USER) continue;
    perUser.set(r.uid, n);
    const cover = cards.get(igdbOf.get(r) || 0)?.cover?.image_id;
    ops.push({
      type: "set",
      path: `registered_users/${r.uid}/notifications/release_${normName(r.name).replace(/ /g, "_").slice(0, 60)}_${date}`,
      data: {
        type: "release_date",
        appId: r.steamAppId,
        gameName: r.name,
        // Steam'in kısa kapak adresi yeni oyunlarda boş: önce IGDB
        gameImage: igdbImageUrl(cover, "cover_big_2x") || (r.steamAppId ? steamHeaderUrl(r.steamAppId) : null),
        date,
        moved,
        read: false,
        createdAtMs: now,
      },
    });
  }
  let notified = 0;
  for (let i = 0; i < ops.length; i += 200) {
    const part = ops.slice(i, i + 200);
    await docCommit(part)
      .then(() => (notified += part.length))
      .catch(fail("notify"));
  }
  return { ok: true, items: rows.length, matched: found.size, updated, notified, ms: Date.now() - started, errors: errors.slice(0, 10) };
}
