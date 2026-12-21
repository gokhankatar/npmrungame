/**
 * Giriş yapanın yönetim yetkileri (rol yönetimindeki tablo). Menü ve sayfalar bununla süzülür;
 * asıl denetim sunucuda (api belge kuralları + site sunucusu), burası yalnızca görünüm.
 */
import type { RoleCap } from "../../../../../packages/shared/src/rolePerms";
import store from "~/store/store";
import { isChannelOwner } from "~/utils/games/channelOwnerGames";

const state = reactive<{ uid: string; caps: RoleCap[]; loaded: boolean }>({ uid: "", caps: [], loaded: false });
let pending: Promise<void> | null = null;

export function useRoleCaps() {
  const _store = store();
  const { $auth } = useNuxtApp() as any;

  async function load(force = false) {
    const uid = _store.user?.uid || "";
    if (!uid) return;
    if (!force && state.uid === uid && state.loaded) return;
    if (pending && !force) return pending;
    pending = (async () => {
      try {
        const token = await $auth?.currentUser?.getIdToken?.();
        const r = await $fetch<{ owner: boolean; caps: RoleCap[] }>("/api/account/caps", {
          headers: { Authorization: `Bearer ${token || ""}` },
          retry: 0,
        });
        Object.assign(state, { uid, caps: r.caps || [], loaded: true });
      } catch {
        Object.assign(state, { uid, caps: [], loaded: true });
      } finally {
        pending = null;
      }
    })();
    return pending;
  }

  watch(
    () => _store.user?.uid,
    (u) => {
      if (u && u !== state.uid) void load();
    },
    { immediate: true }
  );

  const owner = computed(() => isChannelOwner(_store.user?.uid));
  /** Owner her şeyi görür; diğerleri yüklenen tabloya göre */
  const can = (cap: RoleCap) => owner.value || (state.uid === _store.user?.uid && state.caps.includes(cap));
  const anyCap = computed(() => owner.value || (state.uid === _store.user?.uid && state.caps.length > 0));

  return { can, anyCap, owner, loaded: computed(() => owner.value || (state.loaded && state.uid === _store.user?.uid)), load };
}
