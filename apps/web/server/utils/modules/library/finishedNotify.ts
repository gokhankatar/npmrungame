/**
 * Arka plan: bitirdiği halde listesinde olmayan oyunlar için zil bildirimi ("Bitirmiş olabileceğin N oyun var").
 *
 * Worker saatte bir çağırır (/api/cron/finished-scan). Her tur süre bütçesi kadar üye taranır; bir üye
 * günde en çok bir kez taranır. Daha önce bildirilen oyunlar tekrar bildirilmez, yalnızca yenisi çıkınca
 * (ve son bildirimden en az NOTIFY_GAP_MS sonra) zil çalar. Bildirim aynı kayda yazılır: zilde tek satır durur.
 * Tarama sonucu saklanır (finishedCandidates), özet sayfası açılınca yeniden taranmaz.
 */
import { docCommit, docList } from "../../infra/docStore";
import { listUsers } from "../users/privateFields";
import { finishedCandidates } from "./finishedSync";

const STATE = "finished_notify_state";
const SCAN_EVERY_MS = 24 * 3600_000;
const NOTIFY_GAP_MS = 3 * 24 * 3600_000;
const BUDGET_MS = Number(process.env.FINISHED_SCAN_BUDGET_MS || 45_000);
/** Bildirilen kimlikler (tekrar bildirmemek için); fazlası kırpılır */
const KEEP_IDS = 600;

export const finishedNotifyPath = (uid: string) => `registered_users/${uid}/notifications/finished_sync`;

type PassResult = { ok: true; eligible: number; scanned: number; notified: number; failed: number };

/** En az bir platformu bağlı üyeler (Steam, PSN, Xbox ya da masaüstünden Epic / Nintendo) */
async function eligibleUids(): Promise<string[]> {
  const [users, conns] = await Promise.all([
    listUsers(["uid", "steamId", "psnTokenExpiresAt", "xboxTokenExpiresAt"]),
    docList("platform_connections", ["uid", "count"]).catch(() => []),
  ]);
  const out = new Set<string>();
  for (const u of users) {
    const d = u.data;
    if (/^\d{17}$/.test(String(d.steamId || "").trim()) || d.psnTokenExpiresAt || d.xboxTokenExpiresAt) out.add(String(d.uid || u.id));
  }
  for (const c of conns) if (Number(c.data.count || 0) > 0 && c.data.uid) out.add(String(c.data.uid));
  return [...out];
}

export async function runFinishedNotifyPass(): Promise<PassResult> {
  const started = Date.now();
  const [uids, states] = await Promise.all([eligibleUids(), docList(STATE, ["checkedAtMs", "notifiedAtMs", "ids"]).catch(() => [])]);
  const stateOf = new Map(states.map((s) => [s.id, s.data as Record<string, any>]));
  // En uzun süredir bakılmayan önce
  const due = uids
    .map((uid) => ({ uid, s: stateOf.get(uid) || {} }))
    .filter(({ s }) => started - Number(s.checkedAtMs || 0) >= SCAN_EVERY_MS)
    .sort((a, b) => Number(a.s.checkedAtMs || 0) - Number(b.s.checkedAtMs || 0));

  const res: PassResult = { ok: true, eligible: uids.length, scanned: 0, notified: 0, failed: 0 };
  for (const { uid, s } of due) {
    if (Date.now() - started > BUDGET_MS) break;
    const now = Date.now();
    try {
      const { items } = await finishedCandidates(uid, true);
      res.scanned++;
      const known = new Set<number>(Array.isArray(s.ids) ? s.ids.map(Number) : []);
      const fresh = items.filter((i) => !known.has(i.igdbId));
      const notify = fresh.length > 0 && now - Number(s.notifiedAtMs || 0) >= NOTIFY_GAP_MS;
      const ids = notify ? [...new Set([...items.map((i) => i.igdbId), ...known])].slice(0, KEEP_IDS) : [...known];
      await docCommit([
        { type: "set", path: `${STATE}/${uid}`, data: { checkedAtMs: now, notifiedAtMs: notify ? now : Number(s.notifiedAtMs || 0), ids, last: items.length } },
        ...(notify
          ? [
              {
                type: "set" as const,
                path: finishedNotifyPath(uid),
                data: {
                  type: "finished_sync",
                  fromUid: "",
                  fromName: "npmrungame",
                  fromPhoto: null,
                  count: items.length,
                  games: items.slice(0, 3).map((i) => i.name),
                  read: false,
                  createdAtMs: now,
                },
              },
            ]
          : []),
      ]);
      if (notify) res.notified++;
    } catch {
      res.failed++;
      // Hatalı üye her turda sırayı tıkamasın
      await docCommit([{ type: "set", path: `${STATE}/${uid}`, data: { ...s, checkedAtMs: now } }]).catch(() => {});
    }
  }
  return res;
}
