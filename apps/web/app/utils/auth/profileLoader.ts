/**
 * Girişten sonra profil okuma akışı (2.auth.client). Firestore okuması anlık takılınca
 * dolu profilin yerine yalnızca e-posta yazılmasın: eldeki profil korunur, arkada yeniden denenir.
 */
export type ProfileUser = Record<string, unknown> & { uid: string };

/** İlk hatadan sonra sayfa bekletilmeden bir kez daha denenir */
const QUICK_RETRY_MS = 400;
const BACKGROUND_DELAYS_MS = [1_000, 3_000, 8_000, 15_000, 30_000, 60_000];

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function loadProfile(o: {
  basic: ProfileUser;
  /** Profili okur; hesap kapatılmışsa "banned" döner, okunamazsa hata fırlatır */
  read: () => Promise<ProfileUser | "banned">;
  /** Şu an ekranda olan (yerelde saklanan) kullanıcı */
  current: () => Record<string, unknown> | null | undefined;
  /** Bu arada çıkış yapıldı ya da hesap değişti mi */
  stillSignedIn: () => boolean;
  apply: (user: ProfileUser) => void;
  onBanned: () => Promise<void> | void;
  onError?: (e: unknown) => void;
  wait?: (ms: number) => Promise<void>;
}): Promise<{ status: "ok" | "banned" | "fallback" | "stale"; background?: Promise<boolean> }> {
  const wait = o.wait ?? sleep;

  /** true: sonuçlandı */
  const attempt = async () => {
    const r = await o.read();
    if (!o.stillSignedIn()) return "stale" as const;
    if (r === "banned") {
      await o.onBanned();
      return "banned" as const;
    }
    o.apply(r);
    return "ok" as const;
  };

  try {
    return { status: await attempt() };
  } catch {
    await wait(QUICK_RETRY_MS);
  }
  try {
    return { status: await attempt() };
  } catch (e) {
    o.onError?.(e);
  }
  if (!o.stillSignedIn()) return { status: "stale" };

  // Aynı hesabın profili zaten varsa (önceki açılış ya da login()) ezme
  if (o.current()?.uid !== o.basic.uid) o.apply(o.basic);

  const background = (async () => {
    for (const ms of BACKGROUND_DELAYS_MS) {
      await wait(ms);
      if (!o.stillSignedIn()) return false;
      try {
        await attempt();
        return true;
      } catch {
        /* sonraki denemede */
      }
    }
    return false;
  })();
  return { status: "fallback", background };
}
