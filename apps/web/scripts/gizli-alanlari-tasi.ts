/**
 * E-posta, telefon ve platform oturumlarını herkese açık registered_users'tan user_private'a taşır.
 * Her üye tek işlemde taşınır; arada başka bir yazma olursa o üye yeniden denenir. Değer yazdırmaz.
 * Kökte: npx tsx --env-file=.env apps/web/scripts/gizli-alanlari-tasi.ts   → yalnızca sayar
 *   … --yaz                                                               → taşır
 *   … --geri --yaz                                                        → eski yerine kopyalar (eski sürüme dönülecekse)
 */
import { pathToFileURL } from "node:url";
import { fsCommit, fsGetMeta, fsList, FirestoreError, type WriteOp } from "../server/utils/infra/firestoreAdmin";
import { USER_PRIVATE_COLL } from "../server/utils/modules/users/privateFields";
import { isPrivateUserKey, PRIVATE_USER_KEYS } from "../shared/privateUserFields";

const secretOf = (d: Record<string, any>) => Object.fromEntries(Object.entries(d).filter(([k]) => isPrivateUserKey(k)));

async function retry<T>(fn: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= 4 || !(e instanceof FirestoreError) || ![400, 409].includes(e.status)) throw e;
    }
  }
}

/** Taşınan alan sayısı */
export const moveUser = (uid: string) =>
  retry(async () => {
    const pub = await fsGetMeta(`registered_users/${uid}`);
    const old = secretOf(pub?.data || {});
    const keys = Object.keys(old);
    if (!pub || !keys.length) return 0;
    const priv = await fsGetMeta(`${USER_PRIVATE_COLL}/${uid}`);
    // Yeni yerdeki değer daha günceldir, eskisi onu ezmez
    const add = Object.fromEntries(Object.entries(old).filter(([k, v]) => !(k in (priv?.data || {})) && v !== null && v !== ""));
    const ops: WriteOp[] = [
      { type: "set", path: `registered_users/${uid}`, data: {}, updateMask: keys, ifUpdateTime: pub.updateTime },
    ];
    if (Object.keys(add).length)
      ops.push({
        type: "set",
        path: `${USER_PRIVATE_COLL}/${uid}`,
        data: add,
        ...(priv ? { ifUpdateTime: priv.updateTime } : { mustNotExist: true }),
      });
    await fsCommit(ops);
    return keys.length;
  });

export const restoreUser = (uid: string) =>
  retry(async () => {
    const priv = secretOf((await fsGetMeta(`${USER_PRIVATE_COLL}/${uid}`))?.data || {});
    if (!Object.keys(priv).length) return 0;
    await fsCommit([{ type: "set", path: `registered_users/${uid}`, data: priv, mustExist: true }]);
    return Object.keys(priv).length;
  });

async function main() {
  const write = process.argv.includes("--yaz");
  const back = process.argv.includes("--geri");
  const users = await fsList(back ? USER_PRIVATE_COLL : "registered_users", [...PRIVATE_USER_KEYS]);
  let n = 0;
  for (const u of users) n += write ? await (back ? restoreUser : moveUser)(u.id) : Object.keys(secretOf(u.data)).length;
  const left = (await fsList("registered_users", [...PRIVATE_USER_KEYS])).filter((u) => Object.keys(secretOf(u.data)).length);
  console.log(`${write ? (back ? "geri konan" : "taşınan") : "bulunan"} alan: ${n}, üye: ${users.length}, herkese açık yerde gizli alanı olan üye: ${left.length}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
