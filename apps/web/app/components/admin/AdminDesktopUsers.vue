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
const day = (ms: number) => new Date(ms).toLocaleDateString("tr-TR", { day: "numeric", month: "short", year: "numeric" });

/** Tablo: arama, sürüm süzgeci, sayfalama */
const PAGE = 10;
const q = ref("");
const verFilter = ref<string | null>(null);
const page = ref(1);
const filtered = computed(() => {
  const s = q.value.trim().toLocaleLowerCase("tr");
  return rows.value.filter(
    (r) => (!s || r.name.toLocaleLowerCase("tr").includes(s)) && (!verFilter.value || (r.version || "?") === verFilter.value)
  );
});
const pages = computed(() => Math.max(1, Math.ceil(filtered.value.length / PAGE)));
const shown = computed(() => filtered.value.slice((page.value - 1) * PAGE, page.value * PAGE));
watch([q, verFilter], () => (page.value = 1));
const pickVer = (v: string) => (verFilter.value = verFilter.value === v ? null : v);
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
            <template v-for="[v, n] in versions" :key="v">
              ·
              <button type="button" class="adu__ver adu__ver--btn" :class="{ 'adu__ver--new': v === latest, 'adu__ver--on': verFilter === v }" :title="'Yalnızca bu sürüm'" @click="pickVer(v)">
                {{ v === "?" ? "sürüm ?" : `v${v}` }}
              </button>
              {{ n }}
            </template>
          </p>
        </div>
      </div>

      <p v-if="!rows.length" class="adu__muted">Henüz uygulamadan giriş yapan yok.</p>
      <template v-else>
        <label class="adu__search">
          <v-icon icon="mdi-magnify" size="16" />
          <input v-model="q" type="search" placeholder="Üye ara" aria-label="Üye ara" />
        </label>
        <div class="adu__table-wrap">
          <table class="adu__table">
            <thead>
              <tr>
                <th>Üye</th>
                <th>Sürüm</th>
                <th class="adu__hide-sm">İlk kullanım</th>
                <th>Son görülme</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in shown" :key="r.uid">
                <td>
                  <NuxtLink :to="`/oyuncu/${r.uid}`" class="adu__who">
                    <DiscoverAvatar :src="r.photo" :name="r.name" class="adu__av" />
                    <span class="adu__name">{{ r.name }}</span>
                  </NuxtLink>
                </td>
                <td>
                  <span class="adu__ver" :class="{ 'adu__ver--old': isOld(r), 'adu__ver--new': r.version && !isOld(r) }">
                    {{ r.version ? `v${r.version}` : "sürüm ?" }}
                  </span>
                </td>
                <td class="adu__hide-sm adu__when">{{ day(r.firstSeenAtMs) }}</td>
                <td class="adu__when" :title="new Date(r.lastSeenAtMs).toLocaleString('tr-TR')">{{ seen(r.lastSeenAtMs) }}</td>
              </tr>
              <tr v-if="!shown.length">
                <td colspan="4" class="adu__muted adu__empty">Eşleşen üye yok.</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-if="pages > 1" class="adu__pager">
          <span class="adu__muted">{{ filtered.length }} üye · sayfa {{ page }}/{{ pages }}</span>
          <div>
            <button type="button" class="adu__pg" :disabled="page <= 1" aria-label="Önceki sayfa" @click="page--"><v-icon icon="mdi-chevron-left" size="18" /></button>
            <button type="button" class="adu__pg" :disabled="page >= pages" aria-label="Sonraki sayfa" @click="page++"><v-icon icon="mdi-chevron-right" size="18" /></button>
          </div>
        </div>
      </template>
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
.adu__search {
  display: flex; align-items: center; gap: 0.4rem; max-width: 18rem;
  padding: 0.35rem 0.65rem; border-radius: 0.7rem;
  background: rgb(148 163 184 / 0.08); border: 1px solid rgb(148 163 184 / 0.14);
}
.adu__search input { flex: 1; min-width: 0; background: none; border: 0; outline: none; color: inherit; font-size: 0.85rem; }
.adu__table-wrap { overflow-x: auto; border-radius: 0.8rem; border: 1px solid rgb(148 163 184 / 0.12); }
.adu__table { width: 100%; border-collapse: collapse; font-size: 0.85rem; }
.adu__table th {
  text-align: left; padding: 0.55rem 0.75rem; font-size: 0.7rem; font-weight: 800;
  letter-spacing: 0.05em; text-transform: uppercase; opacity: 0.6;
  background: rgb(148 163 184 / 0.06);
}
.adu__table td { padding: 0.45rem 0.75rem; border-top: 1px solid rgb(148 163 184 / 0.1); white-space: nowrap; }
.adu__table tbody tr:hover td { background: rgb(148 163 184 / 0.05); }
.adu__empty { text-align: center; padding: 1rem !important; }
.adu__pager { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; }
.adu__pg {
  display: inline-grid; place-items: center; width: 2rem; height: 2rem; margin-left: 0.25rem;
  border-radius: 0.6rem; background: rgb(148 163 184 / 0.1);
}
.adu__pg:disabled { opacity: 0.35; }
.adu__ver--btn { border: 0; cursor: pointer; }
.adu__ver--on { outline: 2px solid color-mix(in srgb, #7c9cff 70%, transparent); }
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
.adu__skel { height: 4.5rem; border-radius: 0.8rem; background: rgb(148 163 184 / 0.1); animation: adu-pulse 1.4s ease-in-out infinite; }
@keyframes adu-pulse { 50% { opacity: 0.5; } }
@media (prefers-reduced-motion: reduce) { .adu__skel { animation: none; } }
@media (max-width: 600px) {
  .adu__hide-sm { display: none; }
  .adu__search { max-width: none; }
}
</style>
