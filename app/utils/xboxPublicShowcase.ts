import { doc, serverTimestamp, updateDoc, type Firestore } from "firebase/firestore";

export type XboxShowcaseTitle = {
  titleId: string;
  name: string;
  image: string | null;
  progressPercentage: number;
  currentGamerscore: number;
  totalGamerscore: number;
};

type TitleLike = {
  titleId: string;
  name: string;
  displayImage?: string | null;
  lastPlayed?: string | null;
  achievement?: {
    currentGamerscore?: number;
    totalGamerscore?: number;
    progressPercentage?: number;
  } | null;
};

/** Profil / Keşfet için güvenli özet — token yok, sadece ilerleme */
export function buildXboxShowcase(
  titles: TitleLike[],
  limit = 8
): XboxShowcaseTitle[] {
  const rows = titles
    .map((t) => {
      const titleId = String(t.titleId || "").trim();
      const name = String(t.name || "").trim();
      if (!titleId || !name) return null;
      const ach = t.achievement;
      const progressPercentage = Math.max(
        0,
        Math.min(100, Number(ach?.progressPercentage || 0) || 0)
      );
      const currentGamerscore = Math.max(
        0,
        Number(ach?.currentGamerscore || 0) || 0
      );
      const totalGamerscore = Math.max(
        0,
        Number(ach?.totalGamerscore || 0) || 0
      );
      // Hiç GS / progress yoksa vitrine koyma
      if (progressPercentage <= 0 && currentGamerscore <= 0) return null;
      return {
        titleId,
        name,
        image: t.displayImage ? String(t.displayImage) : null,
        progressPercentage,
        currentGamerscore,
        totalGamerscore,
        lastMs: t.lastPlayed ? Date.parse(t.lastPlayed) || 0 : 0,
      };
    })
    .filter(Boolean) as Array<XboxShowcaseTitle & { lastMs: number }>;

  rows.sort((a, b) => {
    const pa = a.progressPercentage >= 100 ? 1 : 0;
    const pb = b.progressPercentage >= 100 ? 1 : 0;
    if (pa !== pb) return pb - pa;
    if (a.progressPercentage !== b.progressPercentage) {
      return b.progressPercentage - a.progressPercentage;
    }
    return b.lastMs - a.lastMs;
  });

  return rows.slice(0, limit).map(({ lastMs: _l, ...rest }) => rest);
}

export async function persistXboxPublicShowcase(
  firestore: Firestore,
  uid: string,
  titles: TitleLike[]
) {
  const id = String(uid || "").trim();
  if (!id || !firestore) return;
  const showcase = buildXboxShowcase(titles, 8);
  await updateDoc(doc(firestore, "registered_users", id), {
    xboxShowcase: showcase,
    xboxShowcaseAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export function parseXboxShowcase(raw: unknown): XboxShowcaseTitle[] {
  if (!Array.isArray(raw)) return [];
  const out: XboxShowcaseTitle[] = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    const titleId = String(r.titleId || "").trim();
    const name = String(r.name || "").trim();
    if (!titleId || !name) continue;
    out.push({
      titleId,
      name,
      image: r.image ? String(r.image) : null,
      progressPercentage: Math.max(
        0,
        Math.min(100, Number(r.progressPercentage || 0) || 0)
      ),
      currentGamerscore: Math.max(0, Number(r.currentGamerscore || 0) || 0),
      totalGamerscore: Math.max(0, Number(r.totalGamerscore || 0) || 0),
    });
  }
  return out.slice(0, 12);
}
