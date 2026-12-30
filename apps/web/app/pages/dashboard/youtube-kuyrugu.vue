<script setup lang="ts">
/** YouTube kuyruğu (yalnızca site sahibi): bölüm otomasyonunda sırada, onayda ya da hatada bekleyen videolar */
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import { useRoleCaps } from "~/composables/admin/useRoleCaps";
import store from "~/store/store";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });

type QueueItem = { uid: string; videoId: string; title: string; thumb?: string | null; status: string; playlistId?: string | null; error?: string | null; chapterCount?: number; publishedAt?: string | null; generatedAt?: string | null; updatedAt?: string | null };
type ChapterQueue = { counts: Record<string, number>; pending: number; active: QueueItem[]; truncated: boolean };

const { tx, locale } = useAppLocale();
const L = (t: string, e: string) => (locale.value === "en" ? e : t);
useSeoMeta({ title: () => `${tx("panel.services.ytQueue")} | npmrungame`, robots: "noindex, nofollow" });
const { authGet } = useQuiz();
const _store = store();
const router = useRouter();
const roleCaps = useRoleCaps();
const queue = ref<ChapterQueue | null>(null);
const failed = ref(false);

/** Kuyruk işinin insan-okur durum etiketi (TR/EN). */
function qLabel(st: string, error?: string | null): string {
  if (st === "queued" && error === "yt_kota") return L("kota bekliyor", "waiting for quota");
  if (st === "queued" && error === "altyazi_bekliyor") return L("altyazı bekliyor", "waiting for captions");
  switch (st) {
    case "queued":
      return L("ses çözülüyor", "transcribing");
    case "pending":
      return L("bekliyor", "pending");
    case "generated":
      return L("onay bekliyor", "awaiting approval");
    case "error":
      return L("hata", "error");
    default:
      return st;
  }
}

async function load() {
  failed.value = false;
  try {
    queue.value = await authGet<ChapterQueue>("/api/admin/chapter-queue");
  } catch {
    failed.value = true;
  }
}
let timer: ReturnType<typeof setInterval> | undefined;
watch(
  () => _store.user?.uid,
  async (uid) => {
    if (!uid) return;
    await roleCaps.load();
    if (!roleCaps.owner.value) return void router.replace("/dashboard");
    void load();
    timer ??= setInterval(load, 60_000);
  },
  { immediate: true }
);
onBeforeUnmount(() => timer && clearInterval(timer));

const STATS = computed(() => [
  { k: "queued", t: L("sırada", "queued") },
  { k: "pending", t: L("bekliyor", "pending") },
  { k: "generated", t: L("onay bekliyor", "awaiting approval") },
  { k: "error", t: L("hata", "error") },
]);
</script>

<template>
  <div class="yq">
    <PanelPageTitle :text="tx('panel.services.ytQueue')" />
    <p v-if="failed" class="yq__muted">{{ L("Kuyruk bilgisi alınamadı.", "Queue data unavailable.") }} <button type="button" @click="load">{{ tt("Tekrar dene") }}</button></p>
    <p v-if="!queue && !failed" class="yq__muted">{{ tt("Yükleniyor…") }}</p>
    <template v-if="queue">
      <div class="yq__stats">
        <span v-for="x in STATS" :key="x.k" class="yq__stat" :data-k="x.k"><b>{{ queue.counts[x.k] || 0 }}</b>{{ x.t }}</span>
      </div>
      <p v-if="!queue.active.length" class="yq__muted">{{ L("Kuyrukta bekleyen iş yok, hepsi işlendi.", "Nothing waiting, all caught up.") }}</p>
      <ul v-else class="yq__list">
        <li v-for="j in queue.active" :key="j.videoId" :data-k="j.status">
          <a :href="`https://www.youtube.com/watch?v=${j.videoId}`" target="_blank" rel="noopener noreferrer" class="yq__thumb" :aria-label="j.title || j.videoId">
            <img v-if="j.thumb" :src="j.thumb" alt="" referrerpolicy="no-referrer" loading="lazy" />
            <v-icon v-else icon="mdi-youtube" size="18" />
          </a>
          <div class="yq__meta">
            <strong>{{ j.title || j.videoId }}</strong>
            <small>
              {{ qLabel(j.status, j.error) }}<template v-if="j.status === 'generated' && j.chapterCount"> · {{ j.chapterCount }} {{ L("bölüm", "chapters") }}</template><template v-if="j.status === 'error' && j.error"> · {{ j.error }}</template>
            </small>
          </div>
          <span class="yq__tag" :data-k="j.status">{{ qLabel(j.status, j.error) }}</span>
        </li>
      </ul>
      <p v-if="queue.truncated" class="yq__muted">{{ L("İlk 100 iş gösteriliyor.", "Showing first 100 jobs.") }}</p>
    </template>
  </div>
</template>

<style scoped>
.yq { display: grid; gap: 0.9rem; width: 100%; max-width: 72rem; margin-inline: auto; }
.yq__muted { margin: 0; color: var(--panel-muted, #94a3b8); font-size: 0.92rem; }
.yq__muted button { font-weight: 700; text-decoration: underline; }
.yq__stats { display: flex; flex-wrap: wrap; gap: 0.4rem; margin-bottom: 0.2rem; }
.yq__stat { --k: #94a3b8; display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.28rem 0.6rem; border-radius: 0.6rem; font-size: 0.74rem; font-weight: 700; color: var(--k); background: color-mix(in srgb, var(--k) 15%, transparent); border: 1px solid color-mix(in srgb, var(--k) 30%, transparent); }
.yq__stat b { font-size: 0.9rem; font-weight: 900; }
.yq__stat[data-k="queued"] { --k: #66c0f4; }
.yq__stat[data-k="generated"] { --k: #fbbf24; }
.yq__stat[data-k="error"] { --k: #f87171; }
.yq__list { display: grid; gap: 0.4rem; margin: 0; padding: 0; list-style: none; }
.yq__list li { --k: #94a3b8; display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 0.7rem; padding: 0.45rem 0.6rem; border-radius: 0.75rem; background: var(--panel-card); border: 1px solid color-mix(in srgb, var(--k) 22%, var(--panel-card-border, rgb(148 163 184 / 0.2))); }
.yq__list li[data-k="queued"] { --k: #66c0f4; }
.yq__list li[data-k="generated"] { --k: #fbbf24; }
.yq__list li[data-k="error"] { --k: #f87171; }
.yq__thumb { flex: none; display: grid; place-items: center; width: 5.4rem; height: 3.05rem; border-radius: 0.4rem; overflow: hidden; color: var(--k); background: color-mix(in srgb, var(--k) 16%, transparent); }
.yq__thumb img { width: 100%; height: 100%; object-fit: cover; }
.yq__meta { min-width: 0; display: grid; gap: 0.1rem; }
.yq__meta strong { font-size: 0.92rem; font-weight: 700; overflow-wrap: anywhere; }
.yq__meta small { color: var(--panel-muted, #94a3b8); font-size: 0.8rem; }
.yq__tag { flex: none; padding: 0.2rem 0.55rem; border-radius: 999px; font-size: 0.68rem; font-weight: 800; color: var(--k); background: color-mix(in srgb, var(--k) 15%, transparent); border: 1px solid color-mix(in srgb, var(--k) 32%, transparent); white-space: nowrap; }
@media (max-width: 520px) { .yq__list li { grid-template-columns: auto minmax(0, 1fr); } .yq__tag { display: none; } }
:global(.panel-shell[data-theme="light"] .yq__stat), :global(.panel-shell[data-theme="light"] .yq__tag) { color: color-mix(in srgb, var(--k) 72%, #0f172a); }
</style>
