import {
  addDoc,
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  type Db,
} from "~/data/docs";

export type PanelActivityType =
  | "completed"
  | "radar_add"
  | "playing_add"
  | "top9_update"
  | "year_add";

export type PanelActivity = {
  id: string;
  type: PanelActivityType;
  title: string;
  gameName?: string | null;
  cover?: string | null;
  createdAtMs: number;
};

export async function logPanelActivity(
  db: Db,
  uid: string,
  entry: {
    type: PanelActivityType;
    title: string;
    gameName?: string | null;
    cover?: string | null;
    isPublic?: boolean;
  }
) {
  try {
    await addDoc(collection(db, "registered_users", uid, "activity"), {
      type: entry.type,
      title: entry.title,
      gameName: entry.gameName || null,
      cover: entry.cover || null,
      isPublic: Boolean(entry.isPublic),
      createdAt: serverTimestamp(),
      createdAtMs: Date.now(),
    });
  } catch (e) {
    console.warn("[activity] log failed", e);
  }
}

export async function fetchPanelActivity(
  db: Db,
  uid: string,
  max = 12
): Promise<PanelActivity[]> {
  try {
    const q = query(
      collection(db, "registered_users", uid, "activity"),
      orderBy("createdAtMs", "desc"),
      limit(max)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, any>;
      return {
        id: d.id,
        type: data.type as PanelActivityType,
        title: String(data.title || ""),
        gameName: data.gameName || null,
        cover: data.cover || null,
        createdAtMs: Number(data.createdAtMs || Date.now()),
      };
    });
  } catch (e) {
    console.warn("[activity] fetch failed", e);
    return [];
  }
}
