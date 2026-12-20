/**
 * Geçiş köprüsü: Firebase'in bu tarayıcıda bıraktığı oturum bir kez okunur, bizim oturuma çevrilir ve silinir.
 * Geçişten birkaç hafta sonra bu dosya, /api/auth/legacy ve api'deki legacy-firebase.ts birlikte silinecek.
 */
const DB = "firebaseLocalStorageDb", STORE = "firebaseLocalStorage", DONE = "npmrungame.legacy-done";

function read(): Promise<{ apiKey: string; refreshToken: string } | null> {
  return new Promise((ok) => {
    const req = indexedDB.open(DB);
    req.onerror = () => ok(null);
    req.onsuccess = () => {
      const d = req.result;
      const done = (v: { apiKey: string; refreshToken: string } | null) => (d.close(), ok(v));
      if (!d.objectStoreNames.contains(STORE)) return done(null);
      const all = d.transaction(STORE).objectStore(STORE).getAll();
      all.onerror = () => done(null);
      all.onsuccess = () => {
        for (const row of all.result as { fbase_key?: string; value?: any }[]) {
          const apiKey = /^firebase:authUser:([^:]+):/.exec(String(row.fbase_key))?.[1], refreshToken = row.value?.stsTokenManager?.refreshToken;
          if (apiKey && refreshToken) return done({ apiKey, refreshToken });
        }
        done(null);
      };
    };
  });
}

/** Eski oturum yoksa ya da artık geçersizse null; Google'a ulaşılamazsa hata (sonra yeniden denenir) */
export async function legacyIdToken(): Promise<string | null> {
  try {
    if (localStorage.getItem(DONE)) return null;
  } catch {
    return null;
  }
  const old = await read().catch(() => null);
  if (!old) {
    await dropLegacySession();
    return null;
  }
  const r = await fetch(`https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(old.apiKey)}`, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: old.refreshToken }),
  });
  if (r.status >= 500 || r.status === 429) throw new Error("legacy_unavailable");
  if (!r.ok) {
    await dropLegacySession();
    return null;
  }
  return String(((await r.json()) as { id_token?: string }).id_token || "") || null;
}

export async function dropLegacySession(): Promise<void> {
  try {
    localStorage.setItem(DONE, "1");
    indexedDB.deleteDatabase(DB);
  } catch {
    /* depolama kapalı */
  }
}
