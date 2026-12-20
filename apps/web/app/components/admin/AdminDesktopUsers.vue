<script setup lang="ts">
/** Yönetim → Dashboard: masaüstü uygulamasını kullanan üyeler, sürümleri ve son görülme */
import DiscoverAvatar from "~/components/discover/DiscoverAvatar.vue";
import { formatNotifTime } from "~/utils/social/notifTime";

type Row = { uid: string; name: string; photo: string | null; version: string | null; firstSeenAtMs: number; lastSeenAtMs: number };

const { authGet } = useQuiz();
const rows = ref<Row[]>([]);
const latest = ref<string | null>(null);
const loading = ref(true);
const failed = ref(false);
const open = ref(false);
const now = ref(Date.now());

onMounted(async () => {
  try {
    const [u, l] = await Promise.all([
      authGet<{ users: Row[] }>("/api/admin/desktop-users"),
      $fetch<{ version: string | null }>("/api/connector/latest").catch(() => ({ version: null })),
    ]);
    rows.value = u.users.sort((a, b) => b.lastSeenAtMs - a.lastSeenAtMs);
    latest.value = l.version || null;
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
    now.value = Date.now();
  }
});

const cmp = (a: string, b: string) => {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
};
const isOld = (r: Row) => !!(latest.value && r.version && cmp(r.version, latest.value) < 0);
const upToDate = computed(() => rows.value.filter((r) => r.version && !isOld(r)).length);
/** Sürüm dağılımı, yeniden eskiye */
const versions = computed(() => {
  const m = new Map<string, number>();
  for (const r of rows.value) m.set(r.version || "?", (m.get(r.version || "?") || 0) + 1);
  return [...m.entries()].sort((a, b) => (a[0] === "?" ? 1 : b[0] === "?" ? -1 : cmp(b[0], a[0])));
});
const seen = (ms: number) => formatNotifTime(ms, "tr", now.value);
const shown = computed(() => (open.value ? rows.value : rows.value.slice(0, 6)));
</script>

<template>
  <section class="adu" aria-labelledby="adu-title">
    <div class="adu__head">
      <span class="adu__chip"><v-icon icon="mdi-monitor" size="14" /> Masaüstü uygulaması</span>
      <span v-if="latest" class="adu__latest">Son sürüm <b>v{{ latest }}</b></span>
    </div>

    <div v-if="loading" class="adu__skel" aria-hidden="true" />
    <p v-else-if="failed" class="adu__muted">Liste şu an alınamadı.</p>
    <template v-else>
      <div class="adu__sum">
        <strong id="adu-title" class="adu__value">{{ rows.length }}</strong>
        <div>
          <p class="adu__label">Uygulamayı kullanan üye</p>
          <p class="adu__muted">
            <template v-if="latest">Güncel sürümde <b>{{ upToDate }}</b> kişi</template>
            <template v-for="[v, n] in versions" :key="v"> · <span class="adu__ver" :class="{ 'adu__ver--new': v === latest }">{{ v === "?" ? "sürüm ?" : `v${v}` }}</span> {{ n }}</template>
          </p>
        </div>
      </div>

      <p v-if="!rows.length" class="adu__muted">Henüz uygulamadan giriş yapan yok.</p>
      <ul v-else class="adu__list">
        <li v-for="r in shown" :key="r.uid">
          <NuxtLink :to="`/oyuncu/${r.uid}`" class="adu__who">
            <DiscoverAvatar :src="r.photo" :name="r.name" class="adu__av" />
            <span class="adu__name">{{ r.name }}</span>
          </NuxtLink>
          <span class="adu__ver" :class="{ 'adu__ver--old': isOld(r), 'adu__ver--new': r.version && !isOld(r) }">
            {{ r.version ? `v${r.version}` : "sürüm ?" }}
          </span>
          <span class="adu__when" :title="new Date(r.lastSeenAtMs).toLocaleString('tr-TR')">{{ seen(r.lastSeenAtMs) }}</span>
        </li>
      </ul>
      <button v-if="rows.length > 6" type="button" class="adu__more" @click="open = !open">
        {{ open ? "Daha az göster" : `Hepsini göster (${rows.length})` }}
      </button>
    </template>
  </section>
</template>

<style scoped>
.adu {
  display: grid;
  gap: 0.8rem;
  margin-top: 0.85rem;
  padding: 1rem 1.05rem;
  border-radius: 1.05rem;
  border: 1px solid color-mix(in srgb, #7c9cff 28%, transparent);
  background:
    radial-gradient(120% 140% at 100% 0%, rgb(124 156 255 / 0.12), transparent 55%),
    var(--panel-card, #0c1220);
}
.adu__head { display: flex; align-items: center; justify-content: space-between; gap: 0.6rem; flex-wrap: wrap; }
.adu__chip {
  display: inline-flex; align-items: center; gap: 0.3rem;
  padding: 0.22rem 0.6rem; border-radius: 999px;
  background: rgb(124 156 255 / 0.16); color: color-mix(in oklab, #b9c8ff var(--tk, 100%), #3346a8);
  font-size: 0.72rem; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase;
}
.adu__latest { font-size: 0.78rem; opacity: 0.75; }
.adu__sum { display: flex; align-items: center; gap: 0.9rem; }
.adu__value { font-size: 2.3rem; font-weight: 900; line-height: 1; }
.adu__label { margin: 0; font-weight: 750; }
.adu__muted { margin: 0.15rem 0 0; font-size: 0.82rem; opacity: 0.72; }
.adu__list { display: grid; grid-template-columns: repeat(auto-fill, minmax(20rem, 1fr)); gap: 0.45rem; margin: 0; padding: 0; list-style: none; }
.adu__list li {
  display: flex; align-items: center; gap: 0.55rem; min-width: 0;
  padding: 0.45rem 0.6rem; border-radius: 0.75rem;
  background: rgb(148 163 184 / 0.07);
}
.adu__who { display: flex; align-items: center; gap: 0.5rem; flex: 1; min-width: 0; color: inherit; text-decoration: none; }
.adu__who:hover .adu__name { text-decoration: underline; }
.adu__av { width: 1.9rem; height: 1.9rem; flex: none; }
.adu__name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 700; font-size: 0.88rem; }
.adu__ver {
  flex: none; padding: 0.08rem 0.45rem; border-radius: 999px;
  background: rgb(148 163 184 / 0.16); font-size: 0.72rem; font-weight: 800;
}
.adu__ver--new { background: rgb(105 240 174 / 0.16); color: color-mix(in oklab, #86efac var(--tk, 100%), #15803d); }
.adu__ver--old { background: rgb(251 191 36 / 0.16); color: color-mix(in oklab, #fcd34d var(--tk, 100%), #a16207); }
.adu__when { flex: none; font-size: 0.74rem; opacity: 0.65; }
.adu__more { justify-self: start; font-size: 0.82rem; font-weight: 750; opacity: 0.85; }
.adu__more:hover { opacity: 1; text-decoration: underline; }
.adu__skel { height: 4.5rem; border-radius: 0.8rem; background: rgb(148 163 184 / 0.1); animation: adu-pulse 1.4s ease-in-out infinite; }
@keyframes adu-pulse { 50% { opacity: 0.5; } }
@media (prefers-reduced-motion: reduce) { .adu__skel { animation: none; } }
@media (max-width: 600px) {
  .adu__list { grid-template-columns: 1fr; }
}
</style>
