import { setupListStore } from "~/utils/games/listStore";

/** Oyun listelerinin nereden okunduğu (app/utils/games/listStore.ts) */
export default defineNuxtPlugin(() => {
  const { $auth } = useNuxtApp() as any;
  setupListStore({
    mode: String(useRuntimeConfig().public.listsBackend || "firestore"),
    token: async () => (await $auth?.currentUser?.getIdToken?.()) || null,
    uid: () => $auth?.currentUser?.uid || null,
  });
});
