<script setup lang="ts">
/** Site sahibi: oyun rehberi üretir, bölümleri okur, düzeltir, yeniden yazdırır ve yayınlar (docs/oyun-rehberi.md) */
import type { GuideAdminRow, GuideAdminView, GuideBlock, GuideSection, GuideStatus } from "../../../../../packages/shared/src/guide";
import { GUIDE_KINDS, GUIDE_VIDEO_MAX, guideKind, guideTime, guideVideoOf, guideVideos, type GuideSuggestion, type GuideVideo, type GuideVideoRun } from "../../../../../packages/shared/src/guide";
import GuideProgress from "~/components/guide/GuideProgress.vue";
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import { guideHtml } from "~/utils/guide/guideText";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });
useSeoMeta({ title: "Oyun rehberleri | npmrungame", robots: "noindex, nofollow" });

const { locale } = useAppLocale();
const L = (t: string, e: string) => (locale.value === "en" ? e : t);
const { quizFetch } = useQuiz();

type Row = GuideAdminRow & { poster?: string };
type Pick = { appId: number; name: string; header?: string; poster?: string; players?: number; platforms?: string; year?: number | null };

const guides = ref<Row[]>([]);
const recent = ref<Pick[]>([]);
const fresh = ref<Pick[]>([]);
const configured = ref(true);
const loading = ref(true);
const failed = ref(false);
const message = ref("");
const working = ref("");
const current = ref<GuideAdminView | null>(null);

const STATUS: Record<GuideStatus, { label: string; tone: string; icon: string }> = {
  draft: { label: L("Hazırlanıyor", "Generating"), tone: "blue", icon: "mdi-robot-outline" },
  review: { label: L("Onay bekliyor", "In review"), tone: "amber", icon: "mdi-clock-outline" },
  published: { label: L("Yayında", "Published"), tone: "green", icon: "mdi-check-circle-outline" },
  hidden: { label: L("Gizli", "Hidden"), tone: "gray", icon: "mdi-eye-off-outline" },
};
const SECTION_STATUS: Record<GuideSection["status"], string> = {
  planned: L("Sırada", "Queued"),
  writing: L("Yazılıyor…", "Writing…"),
  done: L("Yazıldı", "Written"),
  empty: L("Kaynak yetersiz", "Not enough sources"),
  failed: L("Hata", "Failed"),
};
const ERRORS: Record<string, string> = {
  no_source: L("Wiki ya da Wikipedia sayfası bulunamadı.", "No wiki or Wikipedia page found."),
  empty_plan: L("Model bir plan çıkaramadı.", "The model returned no plan."),
  not_configured: L("GEMINI_API_KEY tanımlı değil.", "GEMINI_API_KEY is not set."),
  "gemini:429": L("Yapay zekâ kotası doldu; biraz sonra yeniden dene.", "AI quota exhausted; try again later."),
  "gemini:timeout": L("Yapay zekâ zamanında cevap vermedi.", "The AI timed out."),
};
const errorText = (e: string) => ERRORS[e] || e;

async function run(key: string, fn: () => Promise<void>) {
  if (working.value) return;
  working.value = key;
  message.value = "";
  try {
    await fn();
  } catch (e: any) {
    const code = String(e?.data?.statusMessage || e?.statusMessage || "");
    message.value =
      { busy: L("Bu rehber şu an üretiliyor, bitmesini bekle.", "This guide is being generated, wait for it to finish."), empty_guide: L("Rehberin en az bir bölümü yazılmış olmalı.", "The guide needs at least one written section."), bad_playlist: L("Geçerli YouTube video ya da oynatma listesi adresleri gir (en fazla 10).", "Enter valid YouTube video or playlist links (up to 10)."),
        video_busy: L("Videolar zaten izleniyor.", "Videos are already being analysed."),
        no_videos: L("İzlenecek herkese açık video bulunamadı.", "No public videos to analyse."),
        videos_done: L("Bütün videolar zaten izlendi. Baştan izletmek için \"Tekrar izlet\"e bas.", "All videos are already analysed."),
        youtube_not_configured: L("Oynatma listesini açmak için YouTube anahtarı gerekli.", "YouTube key needed to open playlists."),
        playlist_failed: L("Oynatma listesi YouTube'dan alınamadı (gizli olabilir).", "Couldn't read the playlist (may be private)."),
        not_applicable: L("Bu öneri artık uygulanamıyor (metin değişmiş). Reddedip geç.", "This suggestion no longer applies.") }[code] ||
      L("İşlem tamamlanamadı, tekrar dene.", "Couldn't complete, try again.");
  } finally {
    working.value = "";
  }
}

async function loadList() {
  failed.value = false;
  try {
    const r = await quizFetch<{ configured: boolean; guides: Row[]; recent: Pick[]; fresh: Pick[] }>("/api/admin/guides");
    configured.value = r.configured;
    guides.value = r.guides;
    recent.value = r.recent || [];
    fresh.value = r.fresh || [];
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
}

async function open(appId: number) {
  await run(`open:${appId}`, async () => {
    current.value = (await quizFetch<{ guide: GuideAdminView }>(`/api/admin/guides?appId=${appId}`)).guide;
    editing.value = "";
  });
}

const post = (body: Record<string, unknown>) => quizFetch<{ guide?: GuideAdminView; notified?: number }>("/api/admin/guides", body);
async function act(key: string, body: Record<string, unknown>, after?: (r: { guide?: GuideAdminView; notified?: number }) => void) {
  await run(key, async () => {
    const r = await post(body);
    if (r.guide) current.value = r.guide;
    after?.(r);
    void loadList();
  });
}

/* ---- Yeni rehber: Steam araması ya da öneri ---- */
const q = ref("");
const found = ref<Pick[]>([]);
let searchTimer: ReturnType<typeof setTimeout> | null = null;
watch(q, (term) => {
  if (searchTimer) clearTimeout(searchTimer);
  if (term.trim().length < 2) return void (found.value = []);
  searchTimer = setTimeout(async () => {
    found.value = (await quizFetch<{ found: Pick[] }>(`/api/admin/guides?q=${encodeURIComponent(term.trim())}`).catch(() => ({ found: [] }))).found;
  }, 350);
});
const start = (g: Pick) =>
  act(`start:${g.appId}`, { action: "start", appId: g.appId, name: g.name, header: g.header || "" }, () => {
    q.value = "";
    found.value = [];
    message.value = L(`${g.name} için rehber hazırlanmaya başladı. Bölümler birkaç dakikada bir yazılır.`, `Started the ${g.name} guide. Sections are written a few minutes apart.`);
  });

/* ---- Açık rehber ---- */
/** Tam çözüm videoları: tek video ya da oynatma listesi, en fazla GUIDE_VIDEO_MAX */
const videos = ref<GuideVideo[]>([]);
const videoIn = ref("");
const videoErr = ref("");
watch(
  () => current.value?.playlist,
  (p) => (videos.value = guideVideos(p || "")),
  { immediate: true }
);
const videosDirty = computed(() => videos.value.map((v) => v.url).join("\n") !== guideVideos(current.value?.playlist || "").map((v) => v.url).join("\n"));
const thumb = (v: GuideVideo) => (v.kind === "video" ? `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg` : "");
function addVideos() {
  videoErr.value = "";
  const lines = videoIn.value.split(/[\s,]+/).filter(Boolean);
  if (!lines.length) return;
  const bad: string[] = [];
  for (const line of lines) {
    const v = guideVideoOf(line);
    if (!v) bad.push(line);
    else if (videos.value.some((x) => x.kind === v.kind && x.id === v.id)) continue;
    else if (videos.value.length >= GUIDE_VIDEO_MAX) {
      videoErr.value = L(`En fazla ${GUIDE_VIDEO_MAX} video eklenebilir.`, `Up to ${GUIDE_VIDEO_MAX} videos.`);
      break;
    } else videos.value = [...videos.value, v];
  }
  if (bad.length) videoErr.value ||= L("Bu bir YouTube video ya da oynatma listesi adresi değil.", "That's not a YouTube video or playlist link.");
  videoIn.value = bad.join(" ");
  void saveVideos();
}
function moveVideo(i: number, d: -1 | 1) {
  const list = [...videos.value];
  const j = i + d;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j]!, list[i]!];
  videos.value = list;
  void saveVideos();
}
function removeVideo(i: number) {
  videos.value = videos.value.filter((_, k) => k !== i);
  void saveVideos();
}
/** Her değişiklik hemen kaydedilir; "Kaydedildi" kısa süre görünür */
const savedAt = ref(0);
async function saveVideos() {
  if (!videosDirty.value) return;
  await act("playlist", { action: "playlist", appId: current.value!.appId, playlist: videos.value.map((v) => v.url).join("\n") });
  if (!videosDirty.value) {
    savedAt.value = Date.now();
    setTimeout(() => Date.now() - savedAt.value >= 2400 && (savedAt.value = 0), 2500);
  }
}
const setStatus = (status: GuideStatus) =>
  act(`status:${status}`, { action: "status", appId: current.value!.appId, status }, (r) => {
    if (r.notified) message.value = L(`Yayında! Oyunu oynayan ${r.notified} oyuncuya bildirim gitti.`, `Published! ${r.notified} players were notified.`);
  });
const restart = () => {
  if (!confirm(L("Bütün bölümler silinip baştan üretilsin mi?", "Delete all sections and regenerate?"))) return;
  void act("restart", { action: "start", appId: current.value!.appId, name: current.value!.name });
};
const removeGuide = () => {
  if (!confirm(L("Rehber tamamen silinsin mi?", "Delete this guide completely?"))) return;
  void run("remove", async () => {
    await post({ action: "remove", appId: current.value!.appId });
    current.value = null;
    await loadList();
  });
};
const regenerate = (key: string) => act(`regen:${key}`, { action: "regenerate", appId: current.value!.appId, key });
const removeSection = (key: string) => {
  if (!confirm(L("Bu bölüm rehberden kaldırılsın mı?", "Remove this section?"))) return;
  void act(`rm:${key}`, { action: "removeSection", appId: current.value!.appId, key });
};
const missingKinds = computed(() => GUIDE_KINDS.filter((k) => !current.value?.sections.some((s) => s.key === k.key)));
const addKind = ref("");
const addSection = () => {
  if (!addKind.value) return;
  const key = addKind.value;
  addKind.value = "";
  void act(`regen:${key}`, { action: "regenerate", appId: current.value!.appId, key });
};

/* ---- Düzeltme ---- */
const editing = ref("");
const draft = ref<{ title: string; intro: string; spoiler: boolean; blocks: (GuideBlock & { tipsText: string })[] }>({ title: "", intro: "", spoiler: false, blocks: [] });
function edit(s: GuideSection) {
  editing.value = s.key;
  draft.value = { title: s.title, intro: s.intro, spoiler: s.spoiler, blocks: s.blocks.map((b) => ({ ...b, tipsText: b.tips.join("\n") })) };
}
const addBlock = () => draft.value.blocks.push({ heading: "", body: "", tips: [], tipsText: "" });
const saveEdit = (key: string) =>
  act(`edit:${key}`, {
    action: "edit",
    appId: current.value!.appId,
    key,
    title: draft.value.title.trim(),
    intro: draft.value.intro.trim(),
    spoiler: draft.value.spoiler,
    blocks: draft.value.blocks
      .filter((b) => b.heading.trim() && b.body.trim())
      .map((b) => ({ heading: b.heading.trim(), body: b.body.trim(), tips: b.tipsText.split("\n").map((t) => t.trim()).filter(Boolean) })),
  }, () => (editing.value = ""));

const when = (ms: number) => (ms ? new Date(ms).toLocaleString(locale.value === "en" ? "en-GB" : "tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
const busySections = computed(() => current.value?.sections.some((s) => s.status === "planned" || s.status === "writing") ?? false);

/* ---- Video analizi ---- */
const runs = computed<GuideVideoRun[]>(() => current.value?.videoRuns ?? []);
const runsDone = computed(() => runs.value.filter((r) => r.status === "done").length);
const runsBusy = computed(() => runs.value.some((r) => r.status === "queued" || r.status === "running"));
const runsApplied = computed(() => runs.value.reduce((n, r) => n + r.applied + r.suggested, 0));
const runsHours = computed(() => Math.round((runs.value.reduce((n, r) => n + (r.seconds || 0), 0) / 3600) * 10) / 10);
/** Yayındaki rehberde de düzeltmeler onay beklemeden uygulansın mı */
const direct = ref(true);
const analyze = (again = false) => act("analyze", { action: "analyze", appId: current.value!.appId, again, direct: direct.value });

/* Tek video eklendiyse ait olduğu oynatma listesini bul, bütün listeyi eklemeyi öner */
type ListHit = { id: string; url: string; title: string; count: number; ids: string[] };
type ListRef = { id: string; url: string; title: string; count: number };
const listHit = ref<ListHit | null>(null);
/** Aynı kanalda aynı oyunun başka listeleri */
const listRelated = ref<ListRef[]>([]);
const relatedLeft = computed(() => listRelated.value.filter((l) => !videos.value.some((v) => v.kind === "list" && v.id === l.id)));
const listAdded = ref<ListHit | null>(null);
const listChecked = new Set<string>();
watch(
  () => videos.value.map((v) => `${v.kind}:${v.id}`).join(","),
  async () => {
    if (listHit.value && videos.value.some((v) => v.kind === "list" && v.id === listHit.value!.id)) listHit.value = null;
    if (listHit.value) return;
    const v = videos.value.find((x) => x.kind === "video" && !listChecked.has(x.id));
    if (!v) return;
    listChecked.add(v.id);
    const appId = current.value?.appId;
    const r = await quizFetch<{ playlist: { hit: ListHit | null; related: ListRef[] } | null }>(`/api/admin/guides?playlistOf=${v.id}&game=${encodeURIComponent(current.value?.name || "")}`).catch(() => null);
    if (current.value?.appId !== appId) return;
    if (r?.playlist?.related?.length) listRelated.value = r.playlist.related;
    const hit = r?.playlist?.hit;
    if (!hit || videos.value.some((x) => x.kind === "list" && x.id === hit.id)) return;
    for (const id of hit.ids) listChecked.add(id);
    // Zaten listedeki videoların çoğu ekliyse önermeye gerek yok
    if (hit.ids.length <= videos.value.filter((x) => x.kind === "video" && hit.ids.includes(x.id)).length) return;
    listHit.value = hit;
  }
);
watch(() => current.value?.appId, () => ((listHit.value = null), (listAdded.value = null), (listRelated.value = []), listChecked.clear()));
async function addRelated(l: ListRef) {
  if (videos.value.length >= GUIDE_VIDEO_MAX) return void (videoErr.value = L(`En fazla ${GUIDE_VIDEO_MAX} video eklenebilir.`, `Up to ${GUIDE_VIDEO_MAX} videos.`));
  videos.value = [...videos.value, { kind: "list", id: l.id, url: l.url }];
  await saveVideos();
  if (!videosDirty.value) listAdded.value = { ...l, ids: [] };
}
async function useList() {
  const hit = listHit.value;
  if (!hit) return;
  const at = Math.max(0, videos.value.findIndex((v) => v.kind === "video" && hit.ids.includes(v.id)));
  const rest = videos.value.filter((v) => !(v.kind === "video" && hit.ids.includes(v.id)));
  rest.splice(Math.min(at, rest.length), 0, { kind: "list", id: hit.id, url: hit.url });
  videos.value = rest.slice(0, GUIDE_VIDEO_MAX);
  listHit.value = null;
  await saveVideos();
  if (!videosDirty.value) listAdded.value = hit;
}
async function startList() {
  listAdded.value = null;
  await analyze(false);
}
const runError = (e: string) =>
  ({ not_usable: L("Video bu oyuna ait görünmüyor", "Not about this game"), timeout: L("Zaman aşımı", "Timed out"), not_configured: L("Yapay zekâ ayarlı değil", "AI not configured") })[e] ||
  (/^4\d\d$/.test(e) ? L("Video açılamadı (gizli ya da kısıtlı olabilir)", "Couldn't open the video") : /^5\d\d$/.test(e) ? L("Yapay zekâ yoğun, sonra tekrar dene", "AI busy, retry later") : e);
const dueLabel = (r: GuideVideoRun) => (r.dueAtMs > Date.now() + 30 * 60_000 ? `${L("Sırada", "Queued")} · ${when(r.dueAtMs)}` : L("Sırada", "Queued"));
const suggestions = computed<GuideSuggestion[]>(() => current.value?.suggestions ?? []);
const secTitle = (key: string) => current.value?.sections.find((s) => s.key === key)?.title || guideKind(key)?.title || key;
const decide = (s: GuideSuggestion, accept: boolean) => act(`sug:${s.id}`, { action: "suggestion", appId: current.value!.appId, id: s.id, accept });

/* Üretim sürerken kendiliğinden yenile */
let poll: ReturnType<typeof setInterval> | null = null;
onMounted(() => {
  void loadList();
  poll = setInterval(() => {
    if (document.hidden) return;
    if (current.value && (current.value.status === "draft" || busySections.value || runsBusy.value) && !editing.value && !working.value) void open(current.value.appId);
    else if (!current.value && guides.value.some((g) => g.status === "draft")) void loadList();
  }, 12_000);
});
onBeforeUnmount(() => poll && clearInterval(poll));
</script>

<template>
  <div class="gr">
    <PanelPageTitle :text="L('Oyun rehberleri', 'Game guides')" />
    <p v-if="!configured" class="gr__warn"><v-icon icon="mdi-alert-outline" size="18" />{{ L("GEMINI_API_KEY tanımlı değil; rehber üretilemez.", "GEMINI_API_KEY is missing; guides can't be generated.") }}</p>
    <p v-if="message" class="gr__msg" role="status">{{ message }}</p>

    <!-- Liste -->
    <template v-if="!current">
      <section class="gr__card">
        <div class="gr__newhead">
          <div>
            <h2>{{ L("Yeni rehber", "New guide") }}</h2>
            <p class="gr__hint">{{ L("Oyunu seç: önce wiki ve Wikipedia taranıp bölüm planı çıkar, sonra her bölüm birkaç dakika arayla yazılır. Bitince sana bildirim gelir. Her gün oyuncuların en çok oynadığı oyunlardan biri için kendiliğinden de başlar.", "Pick a game: wiki and Wikipedia are scanned for a plan, then each section is written a few minutes apart. You'll be notified when it's ready. One guide also starts automatically each day.") }}</p>
          </div>
          <label class="gr__search">
            <v-icon icon="mdi-magnify" size="18" />
            <input v-model="q" type="search" :placeholder="L('Oyun ara: Steam, PlayStation, Nintendo…', 'Search: Steam, PlayStation, Nintendo…')" />
          </label>
        </div>
        <div v-if="found.length" class="gr__picks">
          <button v-for="g in found" :key="g.appId" type="button" class="gr__pick" :disabled="!!working" @click="start(g)">
            <span class="gr__pickimg"><img v-if="g.header" :src="g.header" alt="" loading="lazy" /><span class="gr__plus"><v-icon :icon="working === `start:${g.appId}` ? 'mdi-loading' : 'mdi-plus'" size="20" :class="{ gr__spin: working === `start:${g.appId}` }" /></span></span>
            <span class="gr__pickname">{{ g.name }}</span>
            <small>{{ g.platforms ? `${g.platforms}${g.year ? ` · ${g.year}` : ""}` : "Steam" }} · {{ L("Rehber hazırla", "Create guide") }}</small>
          </button>
        </div>
        <template v-else>
          <template v-for="grp in [
            { key: 'recent', list: recent, icon: 'mdi-history', title: L('Üyelerin son zamanlarda oynadıkları', 'Recently played by members') },
            { key: 'fresh', list: fresh, icon: 'mdi-fire', title: L('Yeni çıkan popüler oyunlar', 'New and popular') },
          ]" :key="grp.key">
            <template v-if="grp.list.length">
              <p class="gr__sub"><v-icon :icon="grp.icon" size="16" /> {{ grp.title }}</p>
              <div class="gr__picks">
                <button v-for="g in grp.list" :key="g.appId" type="button" class="gr__pick" :disabled="!!working" @click="start(g)">
                  <span class="gr__pickimg"><img v-if="g.header" :src="g.header" alt="" loading="lazy" /><span class="gr__plus"><v-icon :icon="working === `start:${g.appId}` ? 'mdi-loading' : 'mdi-plus'" size="20" :class="{ gr__spin: working === `start:${g.appId}` }" /></span></span>
                  <span class="gr__pickname">{{ g.name }}</span>
                  <small>{{ g.players ? L(`${g.players} üye oynuyor · Rehber hazırla`, `${g.players} playing · Create guide`) : L("Rehber hazırla", "Create guide") }}</small>
                </button>
              </div>
            </template>
          </template>
        </template>
      </section>

      <p v-if="loading" class="gr__hint">{{ L("Yükleniyor…", "Loading…") }}</p>
      <p v-else-if="failed" class="gr__hint">{{ L("Liste yüklenemedi.", "Couldn't load.") }} <button type="button" class="gr__link" @click="loadList">{{ L("Tekrar dene", "Retry") }}</button></p>
      <div v-else-if="guides.length" class="gr__list">
        <button v-for="g in guides" :key="g.appId" type="button" class="gr__row" @click="open(g.appId)">
          <span class="gr__rowimg">
            <img :src="g.header" alt="" loading="lazy" />
            <span class="gr__badge" :data-tone="STATUS[g.status].tone"><v-icon :icon="STATUS[g.status].icon" size="14" :class="{ gr__spin: g.status === 'draft' }" />{{ STATUS[g.status].label }}</span>
          </span>
          <div class="gr__rowtext">
            <strong>{{ g.name }}</strong>
            <span>
              <template v-if="g.status === 'draft'">{{ g.total ? `${g.total - g.writing}/${g.total} ${L("bölüm", "sections")}` : L("Plan çıkarılıyor…", "Planning…") }}</template>
              <template v-else>{{ g.done }} {{ L("bölüm", "sections") }}</template>
              <template v-if="g.unverified"> · <b class="gr__amber">{{ g.unverified }} {{ L("doğrulanmamış ad", "unverified names") }}</b></template>
              <template v-if="g.lastError"> · <b class="gr__red">{{ errorText(g.lastError) }}</b></template>
            </span>
            <i v-if="g.status === 'draft'" class="gr__rowbar"><u :style="{ width: `${g.total ? Math.max(5, Math.round(((g.total - g.writing) / g.total) * 100)) : 4}%` }" /></i>
          </div>
        </button>
      </div>
      <p v-else class="gr__hint">{{ L("Henüz rehber yok.", "No guides yet.") }}</p>
    </template>

    <!-- Tek rehber -->
    <template v-else>
      <button type="button" class="gr__back" @click="current = null; loadList()"><v-icon icon="mdi-arrow-left" size="16" />{{ L("Rehberler", "Guides") }}</button>
      <header class="gr__head">
        <img :src="current.header" alt="" />
        <div>
          <h2>{{ current.name }}</h2>
          <p>
            <span class="gr__badge" :data-tone="STATUS[current.status].tone"><v-icon :icon="STATUS[current.status].icon" size="14" />{{ STATUS[current.status].label }}</span>
            <span class="gr__meta">{{ L("Üretildi", "Generated") }}: {{ when(current.generatedAtMs) }} · {{ L("Yayın", "Published") }}: {{ when(current.publishedAtMs) }}</span>
          </p>
          <p class="gr__meta">
            {{ L("Wiki", "Wiki") }}:
            <a v-if="current.wiki" :href="current.wiki.replace(/api\.php$/, '')" target="_blank" rel="noopener">{{ current.wiki.replace(/^https:\/\/|\/api\.php$/g, "") }}</a>
            <template v-else-if="current.status === 'draft' && !current.sections.length">{{ L("aranıyor…", "searching…") }}</template>
            <template v-else>{{ L("bulunamadı (yalnızca Wikipedia)", "not found (Wikipedia only)") }}</template>
          </p>
          <p v-if="current.lastError" class="gr__red">{{ errorText(current.lastError) }}</p>
        </div>
      </header>

      <div class="gr__actions">
        <button v-if="current.status !== 'published' && current.status !== 'draft'" type="button" class="gr__btn gr__btn--main" :disabled="!!working || !current.done" @click="setStatus('published')"><v-icon icon="mdi-check-circle-outline" size="18" />{{ L("Yayınla", "Publish") }}</button>
        <button v-else type="button" class="gr__btn" :disabled="!!working" @click="setStatus('hidden')"><v-icon icon="mdi-eye-off-outline" size="18" />{{ L("Gizle", "Hide") }}</button>
        <NuxtLink :to="`/oyun-rehberi/${current.slug}?onizle=1`" target="_blank" class="gr__btn"><v-icon icon="mdi-eye-outline" size="18" />{{ L("Önizle", "Preview") }}</NuxtLink>
        <button type="button" class="gr__btn" :disabled="!!working || current.status === 'draft'" @click="restart"><v-icon icon="mdi-refresh" size="18" />{{ L("Baştan üret", "Regenerate") }}</button>
        <button type="button" class="gr__btn gr__btn--danger" :disabled="!!working" @click="removeGuide"><v-icon icon="mdi-delete-outline" size="18" />{{ L("Sil", "Delete") }}</button>
      </div>

      <section class="gr__card gr__vids">
        <div class="gr__vhead">
          <h3><v-icon icon="mdi-youtube" size="18" />{{ L("Tam çözüm videoları", "Walkthrough videos") }}<small>{{ videos.length }}/{{ GUIDE_VIDEO_MAX }}</small></h3>
          <span v-if="working === 'playlist'" class="gr__vsave"><v-progress-circular indeterminate size="14" width="2" />{{ L("Kaydediliyor…", "Saving…") }}</span>
          <span v-else-if="savedAt" class="gr__vsave gr__vsave--ok"><v-icon icon="mdi-check-circle" size="16" />{{ L("Kaydedildi", "Saved") }}</span>
          <button v-else-if="videosDirty" type="button" class="gr__btn gr__btn--ok" @click="saveVideos"><v-icon icon="mdi-refresh" size="17" />{{ L("Tekrar kaydet", "Retry save") }}</button>
        </div>
        <p class="gr__hint">{{ L("Video ya da oynatma listesi linki yapıştır; birkaç linki aynı anda da yapıştırabilirsin. Sesli anlatımlı videolar en iyi sonucu verir. Videolar sitede gösterilmez: model onları izleyip rehberi kendi cümlelerimizle düzeltir ve zenginleştirir. Yayında değilse değişiklikler hemen uygulanır, yayındaysa onayına öneri olarak gelir.", "Paste video or playlist links. Narrated videos work best. Videos aren't shown on the site: the model watches them and improves the guide in our own words. Unpublished guides change right away; published ones get suggestions for you to approve.") }}</p>
        <form class="gr__vadd" @submit.prevent="addVideos">
          <v-icon icon="mdi-link-variant" size="18" />
          <input v-model="videoIn" type="text" inputmode="url" :placeholder="L('https://www.youtube.com/watch?v=… ya da playlist?list=…', 'https://www.youtube.com/watch?v=… or playlist?list=…')" :disabled="videos.length >= GUIDE_VIDEO_MAX" @input="videoErr = ''" />
          <button type="submit" class="gr__btn gr__btn--ok" :disabled="!videoIn.trim() || videos.length >= GUIDE_VIDEO_MAX"><v-icon icon="mdi-plus" size="17" />{{ L("Ekle", "Add") }}</button>
        </form>
        <p v-if="videoErr" class="gr__red">{{ videoErr }}</p>
        <Transition name="gr-v">
          <div v-if="listHit" class="gr__lhit">
            <v-icon icon="mdi-playlist-play" size="22" />
            <div>
              <strong>{{ L("Bu video bir oynatma listesinin parçası", "This video is part of a playlist") }}</strong>
              <span>“{{ listHit.title }}” · {{ L(`${listHit.count} video`, `${listHit.count} videos`) }}. {{ L("Kalan videoları da ekleyeyim mi? Tek tek eklediğin videolar listenin içinde kalır.", "Add the rest too? Videos you added one by one stay inside the list.") }}</span>
            </div>
            <div class="gr__lact">
              <button type="button" class="gr__btn gr__btn--ok" :disabled="!!working" @click="useList"><v-icon icon="mdi-playlist-plus" size="17" />{{ L("Listenin tamamını ekle", "Add the whole playlist") }}</button>
              <button type="button" class="gr__btn" @click="listHit = null">{{ L("Gerek yok", "No thanks") }}</button>
            </div>
          </div>
          <div v-else-if="relatedLeft.length && !listAdded" class="gr__lhit">
            <v-icon icon="mdi-playlist-play" size="22" />
            <div>
              <strong>{{ L("Bu kanalda aynı oyunun başka listeleri de var", "This channel has more playlists for this game") }}</strong>
              <span>{{ L("Eklersen model onların videolarını da izleyip rehbere katar.", "Add them and the model will watch those videos too.") }}</span>
            </div>
            <div class="gr__lact">
              <button v-for="l in relatedLeft" :key="l.id" type="button" class="gr__btn gr__btn--ok" :disabled="!!working" @click="addRelated(l)"><v-icon icon="mdi-playlist-plus" size="17" />{{ l.title }} · {{ l.count }}</button>
              <button type="button" class="gr__btn" @click="listRelated = []">{{ L("Gerek yok", "No thanks") }}</button>
            </div>
          </div>
          <div v-else-if="listAdded" class="gr__lhit gr__lhit--ok">
            <v-icon icon="mdi-check-circle" size="22" />
            <div>
              <strong>{{ L(`Liste eklendi: ${listAdded.count} video`, `Playlist added: ${listAdded.count} videos`) }}</strong>
              <span>{{ current.status === "draft" ? L("Taslak bitince rehberi bu videolarla güncelleyebilirsin.", "You can update the guide with them once the draft is done.") : L("Rehberi bu videolarla güncellemeye başlayayım mı?", "Start updating the guide with these videos?") }}</span>
            </div>
            <div class="gr__lact">
              <button v-if="current.status !== 'draft'" type="button" class="gr__btn gr__btn--brand" :disabled="!!working" @click="startList"><v-icon icon="mdi-play-circle-outline" size="17" />{{ L("Evet, başlat", "Yes, start") }}</button>
              <button type="button" class="gr__btn" @click="listAdded = null">{{ L("Sonra", "Later") }}</button>
            </div>
          </div>
        </Transition>
        <TransitionGroup v-if="videos.length" tag="ol" name="gr-v" class="gr__vlist">
          <li v-for="(v, i) in videos" :key="`${v.kind}:${v.id}`" class="gr__vrow">
            <span class="gr__vnum">{{ i + 1 }}</span>
            <a :href="v.url" target="_blank" rel="noopener" class="gr__vthumb">
              <img v-if="thumb(v)" :src="thumb(v)" alt="" loading="lazy" width="160" height="90" />
              <span v-else class="gr__vlistico"><v-icon icon="mdi-playlist-play" size="28" /></span>
              <span class="gr__vplay"><v-icon icon="mdi-play" size="18" /></span>
            </a>
            <div class="gr__vtxt">
              <strong>{{ v.kind === "video" ? L("Video", "Video") : L("Oynatma listesi", "Playlist") }}</strong>
              <a :href="v.url" target="_blank" rel="noopener">{{ v.url.replace("https://www.", "") }}</a>
            </div>
            <div class="gr__vact">
              <button type="button" :disabled="i === 0" :aria-label="L('Yukarı al', 'Move up')" @click="moveVideo(i, -1)"><v-icon icon="mdi-chevron-up" size="18" /></button>
              <button type="button" :disabled="i === videos.length - 1" :aria-label="L('Aşağı al', 'Move down')" @click="moveVideo(i, 1)"><v-icon icon="mdi-chevron-down" size="18" /></button>
              <button type="button" class="gr__vdel" :aria-label="L('Kaldır', 'Remove')" @click="removeVideo(i)"><v-icon icon="mdi-close" size="18" /></button>
            </div>
          </li>
        </TransitionGroup>
        <div v-else class="gr__vempty">
          <v-icon icon="mdi-youtube-subscription" size="26" />
          <span>{{ L("Henüz video yok. İlk linki yukarı yapıştır.", "No videos yet. Paste the first link above.") }}</span>
        </div>

        <div v-if="videos.length" class="gr__analyze">
          <div class="gr__acopy">
            <strong><v-icon icon="mdi-brain" size="18" />{{ L("Videoları izlet, rehberi geliştir", "Analyse videos, improve the guide") }}</strong>
            <span>{{ L("Oynatma listeleri tek tek videolara açılır. Günde en fazla ~7 saatlik video izlenir, fazlası ertesi güne kalır.", "Playlists are expanded into videos. Up to ~7 hours of video a day; the rest waits for the next day.") }}</span>
            <label v-if="!runsBusy" class="gr__direct">
              <input v-model="direct" type="checkbox" />
              {{ L("Yayındayken de düzeltmeleri doğrudan uygula (kapalıysa öneri olarak onayına gelir)", "Apply fixes directly even when published (otherwise they wait as suggestions)") }}
            </label>
          </div>
          <button v-if="!runs.length || !runsBusy" type="button" class="gr__btn gr__btn--brand" :disabled="!!working || current.status === 'draft'" @click="analyze(runs.length > 0 && runsDone === runs.length)">
            <v-progress-circular v-if="working === 'analyze'" indeterminate size="16" width="2" />
            <v-icon v-else :icon="runs.length && runsDone === runs.length ? 'mdi-refresh' : 'mdi-play-circle-outline'" size="18" />
            {{ runs.length && runsDone === runs.length ? L("Tekrar izlet", "Analyse again") : runs.length ? L("Kalanları izlet", "Analyse the rest") : L("Analiz etmeye başla", "Start analysis") }}
          </button>
        </div>
        <p v-if="current.status === 'draft' && videos.length" class="gr__hint">{{ L("Rehber yazılırken başlamaz; taslak bitince analiz edebilirsin.", "Starts after the draft is written.") }}</p>

        <div v-if="runs.length" class="gr__runs">
          <div class="gr__rhead">
            <span><b>{{ runsDone }}/{{ runs.length }}</b> {{ L("video izlendi", "videos analysed") }}<template v-if="runsHours"> · {{ runsHours }} {{ L("saat", "h") }}</template></span>
            <span v-if="runsApplied" class="gr__rgain"><v-icon icon="mdi-auto-fix" size="15" />{{ runsApplied }} {{ L("değişiklik", "changes") }}</span>
          </div>
          <span class="gr__rbar" aria-hidden="true"><i :style="{ width: `${(runsDone / Math.max(1, runs.length)) * 100}%` }" /></span>
          <ol class="gr__rlist">
            <li v-for="(r, i) in runs" :key="r.id" :data-status="r.status">
              <span class="gr__rnum">{{ i + 1 }}</span>
              <img :src="`https://i.ytimg.com/vi/${r.id}/default.jpg`" alt="" loading="lazy" width="64" height="48" />
              <span class="gr__rtitle"><a :href="r.url" target="_blank" rel="noopener">{{ r.title || r.url.replace("https://www.", "") }}</a><small v-if="r.seconds">{{ guideTime(r.seconds) }}</small></span>
              <span class="gr__rstat">
                <template v-if="r.status === 'running'"><span class="gr__ping" />{{ L("İzleniyor", "Watching") }}</template>
                <template v-else-if="r.status === 'queued'">{{ dueLabel(r) }}</template>
                <template v-else-if="r.status === 'failed'"><v-icon icon="mdi-alert-circle-outline" size="15" />{{ runError(r.error) }}</template>
                <template v-else>
                  <v-icon icon="mdi-check-circle" size="15" />
                  <template v-if="r.applied">+{{ r.applied }} {{ L("eklendi", "applied") }}</template>
                  <template v-else-if="r.suggested">{{ r.suggested }} {{ L("öneri", "suggestions") }}</template>
                  <template v-else>{{ L("Yeni bilgi yok", "Nothing new") }}</template>
                </template>
              </span>
            </li>
          </ol>
        </div>
      </section>

      <section v-if="suggestions.length" class="gr__card gr__sugs">
        <h3><v-icon icon="mdi-lightbulb-on-outline" size="18" />{{ L("Videolardan gelen öneriler", "Suggestions from videos") }}<small>{{ suggestions.length }}</small></h3>
        <p class="gr__hint">{{ L("Rehber yayında olduğu için değişiklikler senin onayını bekliyor.", "The guide is live, so changes wait for your approval.") }}</p>
        <article v-for="sg in suggestions" :key="sg.id" class="gr__sug">
          <header>
            <span class="gr__sop" :data-op="sg.op">{{ sg.op === "fix" ? L("Düzeltme", "Fix") : L("Ekleme", "Addition") }}</span>
            <b>{{ secTitle(sg.section) }}</b><template v-if="sg.heading"> · {{ sg.heading }}</template>
            <a :href="`${sg.videoUrl}&t=${sg.at}s`" target="_blank" rel="noopener" class="gr__sat"><v-icon icon="mdi-play-circle-outline" size="14" />{{ guideTime(sg.at) }}</a>
          </header>
          <p v-if="sg.old" class="gr__sold">{{ sg.old }}</p>
          <p class="gr__snew">{{ sg.text }}</p>
          <p v-if="sg.reason" class="gr__sreason">{{ sg.reason }}</p>
          <div class="gr__sact">
            <button type="button" class="gr__btn" :disabled="!!working" @click="decide(sg, false)"><v-icon icon="mdi-close" size="16" />{{ L("Reddet", "Reject") }}</button>
            <button type="button" class="gr__btn gr__btn--ok" :disabled="!!working" @click="decide(sg, true)"><v-icon icon="mdi-check" size="16" />{{ L("Uygula", "Apply") }}</button>
          </div>
        </article>
      </section>

      <GuideProgress v-if="current.status === 'draft'" :guide="current" />

      <section v-for="s in current.sections" :key="s.key" class="gr__sec" :data-status="s.status">
        <header>
          <div>
            <h3>{{ s.title }} <small v-if="s.spoiler" class="gr__spoil">spoiler</small> <small v-if="s.edited" class="gr__edited">{{ L("düzeltildi", "edited") }}</small></h3>
            <p class="gr__meta"><span v-if="s.status === 'writing'" class="gr__live"><i />{{ L("Yapay zekâ yazıyor", "AI is writing") }}<b>.</b><b>.</b><b>.</b></span><template v-else>{{ SECTION_STATUS[s.status] }}</template><template v-if="s.atMs"> · {{ when(s.atMs) }}</template><template v-if="s.error"> · {{ errorText(s.error) }}</template></p>
          </div>
          <div class="gr__secbtns">
            <button v-if="s.status === 'done' && editing !== s.key" type="button" :disabled="!!working" :title="L('Düzelt', 'Edit')" @click="edit(s)"><v-icon icon="mdi-pencil-outline" size="18" /></button>
            <button v-if="s.status !== 'planned' && s.status !== 'writing'" type="button" :disabled="!!working" :title="L('Yeniden yaz', 'Rewrite')" @click="regenerate(s.key)"><v-icon icon="mdi-refresh" size="18" /></button>
            <button type="button" :disabled="!!working || s.status === 'writing'" :title="L('Kaldır', 'Remove')" @click="removeSection(s.key)"><v-icon icon="mdi-delete-outline" size="18" /></button>
          </div>
        </header>
        <p class="gr__goal"><b>{{ L("Amaç", "Goal") }}:</b> {{ s.goal }}</p>
        <p v-if="s.pages.length" class="gr__meta">{{ L("Okunan wiki sayfaları", "Wiki pages") }}: {{ s.pages.join(", ") }}</p>
        <div v-if="s.unverified.length && editing !== s.key" class="gr__unv">
          <b><v-icon icon="mdi-alert-outline" size="16" />{{ L("Kaynakta geçmeyen adlar, kontrol et:", "Names not found in sources, check:") }}</b>
          <span v-for="n in s.unverified" :key="n">{{ n }}</span>
        </div>

        <!-- Düzeltme formu -->
        <div v-if="editing === s.key" class="gr__edit">
          <label>{{ L("Başlık", "Title") }}<input v-model="draft.title" type="text" maxlength="120" /></label>
          <label>{{ L("Giriş", "Intro") }}<textarea v-model="draft.intro" rows="3" maxlength="1200" /></label>
          <label class="gr__check"><input v-model="draft.spoiler" type="checkbox" />{{ L("Spoiler içeriyor (okuyucuya kapalı başlar)", "Contains spoilers (starts hidden)") }}</label>
          <fieldset v-for="(b, i) in draft.blocks" :key="i">
            <legend>{{ L("Alt başlık", "Block") }} {{ i + 1 }} <button type="button" @click="draft.blocks.splice(i, 1)"><v-icon icon="mdi-delete-outline" size="16" /></button></legend>
            <input v-model="b.heading" type="text" maxlength="120" :placeholder="L('Alt başlık', 'Heading')" />
            <textarea v-model="b.body" rows="8" maxlength="6000" :placeholder="L('Boş satır paragraf, - ile madde, **kalın**', 'Blank line = paragraph, - = bullet, **bold**')" />
            <textarea v-model="b.tipsText" rows="2" :placeholder="L('İpuçları (her satıra bir tane)', 'Tips (one per line)')" />
          </fieldset>
          <div class="gr__inline">
            <button type="button" class="gr__btn" @click="addBlock"><v-icon icon="mdi-plus" size="18" />{{ L("Alt başlık ekle", "Add block") }}</button>
            <span class="gr__grow" />
            <button type="button" class="gr__btn" @click="editing = ''">{{ L("Vazgeç", "Cancel") }}</button>
            <button type="button" class="gr__btn gr__btn--main" :disabled="!!working" @click="saveEdit(s.key)">{{ L("Kaydet", "Save") }}</button>
          </div>
        </div>

        <!-- Yazılırken: iskelet satırlar -->
        <div v-if="s.status === 'writing'" class="gr__skel" aria-hidden="true">
          <i style="width: 38%" /><i /><i style="width: 92%" /><i style="width: 70%" /><i style="width: 30%; margin-top: 0.5rem" /><i style="width: 96%" /><i style="width: 84%" />
        </div>

        <!-- Yazılan içerik -->
        <div v-else-if="s.status === 'done'" class="gr__content">
          <p v-if="s.intro" class="gr__intro">{{ s.intro }}</p>
          <article v-for="(b, i) in s.blocks" :key="i">
            <h4>{{ b.heading }}</h4>
            <!-- eslint-disable-next-line vue/no-v-html -- guideHtml metni önce kaçırır -->
            <div v-html="guideHtml(b.body)" />
            <ul v-if="b.tips.length" class="gr__tips"><li v-for="(t, j) in b.tips" :key="j">{{ t }}</li></ul>
          </article>
          <p v-if="s.sources.length" class="gr__meta">{{ L("Kaynaklar", "Sources") }}: <a v-for="src in s.sources" :key="src.url" :href="src.url" target="_blank" rel="noopener">{{ src.title }}</a></p>
        </div>
      </section>

      <section v-if="current.status !== 'draft' && missingKinds.length" class="gr__card">
        <h3>{{ L("Bölüm ekle", "Add a section") }}</h3>
        <div class="gr__inline">
          <select v-model="addKind">
            <option value="">{{ L("Bölüm türü seç", "Pick a section") }}</option>
            <option v-for="k in missingKinds" :key="k.key" :value="k.key">{{ k.title }}</option>
          </select>
          <button type="button" class="gr__btn" :disabled="!addKind || !!working" @click="addSection">{{ L("Yazdır", "Write") }}</button>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.gr { display: grid; gap: 1rem; padding-bottom: 3rem; }
.gr__warn, .gr__msg { display: flex; align-items: center; gap: 0.5rem; margin: 0; padding: 0.7rem 0.9rem; border-radius: 0.9rem; font-size: 0.9rem; font-weight: 650; }
.gr__warn { background: rgb(251 191 36 / 0.12); color: #fcd34d; }
.gr__msg { background: rgb(105 240 174 / 0.1); color: #a7f3d0; }
.gr__card { display: grid; gap: 0.7rem; margin: 0; padding: 1.1rem; border-radius: 1.1rem; background: rgb(255 255 255 / 0.035); border: 1px solid rgb(255 255 255 / 0.08); }
.gr__card h2, .gr__card h3 { display: flex; align-items: center; gap: 0.45rem; margin: 0; font-size: 1.05rem; font-weight: 850; }
.gr__vhead { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; flex-wrap: wrap; }
.gr__vhead h3 small { margin-left: 0.4rem; padding: 0.05rem 0.45rem; border-radius: 999px; background: rgb(255 255 255 / 0.08); font-size: 0.72rem; font-weight: 800; }
.gr__vsave { display: inline-flex; align-items: center; gap: 0.4rem; font-size: 0.82rem; font-weight: 750; opacity: 0.8; animation: gr-vpop 0.2s ease both; }
.gr__vsave--ok { color: #69f0ae; opacity: 1; }
.gr__btn--ok { background: rgb(105 240 174 / 0.16); border-color: rgb(105 240 174 / 0.45); color: #b9f6d6; }
.gr__vadd { display: flex; align-items: center; gap: 0.5rem; padding: 0.35rem 0.35rem 0.35rem 0.8rem; border-radius: 0.9rem; border: 1px solid rgb(255 255 255 / 0.22); background: rgb(255 255 255 / 0.04); transition: border-color 0.15s, box-shadow 0.15s; }
.gr__vadd:focus-within { border-color: rgb(255 78 69 / 0.6); box-shadow: 0 0 0 3px rgb(255 78 69 / 0.14); }
.gr__vadd > :deep(.v-icon) { opacity: 0.55; }
.gr__vadd input { flex: 1; min-width: 0; padding: 0.45rem 0; border: 0; outline: 0; background: none; color: inherit; font: inherit; font-size: 0.88rem; }
.gr__vlist { position: relative; display: grid; gap: 0.5rem; margin: 0; padding: 0; list-style: none; }
.gr__vrow { display: flex; align-items: center; gap: 0.75rem; padding: 0.5rem 0.6rem; border-radius: 0.9rem; border: 1px solid rgb(255 255 255 / 0.08); background: rgb(255 255 255 / 0.03); transition: border-color 0.15s, background 0.15s; }
.gr__vrow:hover { border-color: rgb(255 78 69 / 0.35); background: rgb(255 78 69 / 0.05); }
.gr__vnum { flex: none; width: 1.4rem; text-align: center; font-weight: 900; font-size: 0.85rem; opacity: 0.5; }
.gr__vthumb { position: relative; flex: none; display: block; width: 128px; aspect-ratio: 16 / 9; overflow: hidden; border-radius: 0.6rem; background: rgb(255 255 255 / 0.06); }
.gr__vthumb img { width: 100%; height: 100%; object-fit: cover; }
.gr__vlistico { display: grid; place-items: center; width: 100%; height: 100%; color: #ff4e45; background: linear-gradient(135deg, rgb(255 78 69 / 0.18), rgb(255 255 255 / 0.04)); }
.gr__vplay { position: absolute; inset: 0; display: grid; place-items: center; color: #fff; background: rgb(0 0 0 / 0.25); opacity: 0; transition: opacity 0.15s; }
.gr__vthumb:hover .gr__vplay { opacity: 1; }
.gr__vtxt { flex: 1; min-width: 0; display: grid; gap: 0.15rem; }
.gr__vtxt strong { font-size: 0.88rem; }
.gr__vtxt a { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.8rem; color: #66c0f4; text-decoration: none; }
.gr__vact { flex: none; display: flex; gap: 0.25rem; }
.gr__vact button { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 0.6rem; border: 1px solid rgb(255 255 255 / 0.1); color: inherit; }
.gr__vact button:disabled { opacity: 0.3; }
.gr__vact button:not(:disabled):hover { background: rgb(255 255 255 / 0.08); }
.gr__vdel:hover { color: #fca5a5; border-color: rgb(248 113 113 / 0.5) !important; }
.gr__vempty { display: flex; align-items: center; justify-content: center; gap: 0.6rem; padding: 1.2rem; border-radius: 0.9rem; border: 1px dashed rgb(255 255 255 / 0.16); font-size: 0.88rem; opacity: 0.7; }
.gr__vempty :deep(.v-icon) { color: #ff4e45; }
.gr-v-move, .gr-v-enter-active, .gr-v-leave-active { transition: transform 0.25s ease, opacity 0.25s ease; }
.gr-v-enter-from, .gr-v-leave-to { opacity: 0; transform: translateX(-10px); }
.gr-v-leave-active { position: absolute; }
@keyframes gr-vpop { from { opacity: 0; transform: scale(0.95); } }
@media (max-width: 600px) {
  .gr__vthumb { width: 92px; }
  .gr__vnum { display: none; }
  .gr__vact button { width: 28px; height: 28px; }
}
:global(.panel-shell[data-theme="light"] .gr__vadd), :global(.panel-shell[data-theme="light"] .gr__vrow) { background: #fff; border-color: rgb(15 23 42 / 0.14); }
:global(.panel-shell[data-theme="light"] .gr__btn--ok) { color: #047857; }
.gr__btn--brand { background: linear-gradient(135deg, #ff4e45, #a78bfa); border: 0; color: #fff; }
.gr__btn--brand:disabled { opacity: 0.45; }
.gr__direct { display: flex; align-items: center; gap: 0.45rem; margin-top: 0.35rem; font-size: 0.8rem; opacity: 0.85; cursor: pointer; }
.gr__direct input { accent-color: #69f0ae; width: 1rem; height: 1rem; }
.gr__analyze { display: flex; align-items: center; justify-content: space-between; gap: 0.9rem; flex-wrap: wrap; padding: 0.85rem 1rem; border-radius: 0.9rem; background: linear-gradient(135deg, rgb(255 78 69 / 0.1), rgb(167 139 250 / 0.1)); border: 1px solid rgb(255 78 69 / 0.25); }
.gr__acopy { display: grid; gap: 0.2rem; min-width: 0; flex: 1 1 16rem; }
.gr__acopy strong { display: flex; align-items: center; gap: 0.4rem; font-size: 0.95rem; }
.gr__acopy span { font-size: 0.82rem; opacity: 0.75; }
.gr__runs { display: grid; gap: 0.5rem; }
.gr__rhead { display: flex; justify-content: space-between; gap: 0.6rem; font-size: 0.85rem; }
.gr__rgain { display: inline-flex; align-items: center; gap: 0.3rem; color: #69f0ae; font-weight: 800; }
.gr__rbar { display: block; height: 5px; border-radius: 999px; background: rgb(255 255 255 / 0.08); overflow: hidden; }
.gr__rbar i { display: block; height: 100%; background: linear-gradient(90deg, #ff4e45, #a78bfa); transition: width 0.4s ease; }
.gr__rlist { display: grid; gap: 0.3rem; max-height: 22rem; overflow-y: auto; margin: 0; padding: 0; list-style: none; scrollbar-width: thin; }
.gr__rlist li { display: flex; align-items: center; gap: 0.6rem; padding: 0.35rem 0.5rem; border-radius: 0.7rem; background: rgb(255 255 255 / 0.03); font-size: 0.83rem; }
.gr__rlist li[data-status="running"] { background: linear-gradient(90deg, rgb(255 78 69 / 0.14), rgb(167 139 250 / 0.08), rgb(255 78 69 / 0.14)); background-size: 200% 100%; animation: gr-runshine 2s linear infinite; }
.gr__rlist img { flex: none; width: 48px; height: 36px; object-fit: cover; border-radius: 0.35rem; }
.gr__rnum { flex: none; width: 1.4rem; text-align: right; font-weight: 800; opacity: 0.45; }
.gr__rtitle { flex: 1; min-width: 0; display: grid; }
.gr__rtitle a { color: inherit; text-decoration: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 650; }
.gr__rtitle small { opacity: 0.55; font-size: 0.72rem; }
.gr__rstat { flex: none; display: inline-flex; align-items: center; gap: 0.3rem; font-size: 0.78rem; font-weight: 750; opacity: 0.8; }
.gr__rlist li[data-status="done"] .gr__rstat { color: #69f0ae; opacity: 1; }
.gr__rlist li[data-status="failed"] .gr__rstat { color: #fca5a5; opacity: 1; }
.gr__rlist li[data-status="running"] .gr__rstat { color: #ffb4b0; opacity: 1; }
.gr__ping { width: 8px; height: 8px; border-radius: 50%; background: #ff4e45; box-shadow: 0 0 0 0 rgb(255 78 69 / 0.6); animation: gr-ping 1.4s infinite; }
.gr__sugs h3 small { margin-left: 0.4rem; padding: 0.05rem 0.45rem; border-radius: 999px; background: rgb(251 191 36 / 0.2); color: #fbbf24; font-size: 0.72rem; }
.gr__sug { display: grid; gap: 0.45rem; padding: 0.8rem 0.9rem; border-radius: 0.9rem; border: 1px solid rgb(255 255 255 / 0.09); background: rgb(255 255 255 / 0.03); }
.gr__sug header { display: flex; align-items: center; flex-wrap: wrap; gap: 0.4rem; font-size: 0.85rem; }
.gr__sop { padding: 0.05rem 0.5rem; border-radius: 999px; font-size: 0.7rem; font-weight: 850; text-transform: uppercase; background: rgb(105 240 174 / 0.16); color: #69f0ae; }
.gr__sop[data-op="fix"] { background: rgb(251 191 36 / 0.16); color: #fbbf24; }
.gr__sat { margin-left: auto; display: inline-flex; align-items: center; gap: 0.2rem; color: #ff8a84; text-decoration: none; font-weight: 750; font-size: 0.78rem; }
.gr__sold { margin: 0; font-size: 0.86rem; text-decoration: line-through; opacity: 0.55; }
.gr__snew { margin: 0; font-size: 0.9rem; line-height: 1.55; white-space: pre-line; }
.gr__sreason { margin: 0; font-size: 0.78rem; opacity: 0.6; font-style: italic; }
.gr__sact { display: flex; justify-content: flex-end; gap: 0.4rem; }
@keyframes gr-runshine { to { background-position: -200% 0; } }
@keyframes gr-ping { 70% { box-shadow: 0 0 0 7px transparent; } }
.gr__hint { margin: 0; font-size: 0.88rem; line-height: 1.55; opacity: 0.75; }
.gr__sub { display: flex; align-items: center; gap: 0.35rem; margin: 0.3rem 0 0; font-size: 0.75rem; font-weight: 850; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.55; }
.gr__lhit { display: flex; align-items: center; gap: 0.8rem; flex-wrap: wrap; padding: 0.85rem 1rem; border-radius: 0.9rem; background: rgb(102 192 244 / 0.08); border: 1px solid rgb(102 192 244 / 0.35); }
.gr__lhit > .v-icon { color: #66c0f4; }
.gr__lhit--ok { background: rgb(105 240 174 / 0.07); border-color: rgb(105 240 174 / 0.35); }
.gr__lhit--ok > .v-icon { color: #69f0ae; }
.gr__lhit > div:not(.gr__lact) { display: grid; flex: 1 1 18rem; gap: 0.2rem; min-width: 0; font-size: 0.86rem; }
.gr__lhit span { opacity: 0.8; line-height: 1.45; }
.gr__lact { display: flex; gap: 0.5rem; flex-wrap: wrap; }
.gr__newhead { display: flex; align-items: center; justify-content: space-between; gap: 1rem 1.5rem; }
.gr__newhead > div { display: grid; gap: 0.35rem; min-width: 0; max-width: 52rem; }
.gr__newhead .gr__hint { margin: 0; }
.gr__search { flex: 0 1 22rem; display: flex; align-items: center; gap: 0.5rem; min-width: 15rem; padding: 0.55rem 0.8rem; border-radius: 0.65rem; background: rgb(255 255 255 / 0.05); border: 1px solid rgb(255 255 255 / 0.24); transition: border-color 0.15s, box-shadow 0.15s; }
.gr__search:focus-within { border-color: rgb(102 192 244 / 0.7); box-shadow: 0 0 0 3px rgb(102 192 244 / 0.15); }
:global(.panel-shell[data-theme="light"] .gr__search) { background: #fff; border-color: rgb(15 23 42 / 0.22); }
.gr__search input { flex: 1; min-width: 0; background: none; border: 0; outline: 0; color: inherit; font: inherit; }
.gr__picks { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 14.5rem), 1fr)); gap: 0.85rem; }
.gr__pick { display: grid; gap: 0.15rem; padding: 0 0 0.75rem; overflow: hidden; border-radius: 1rem; text-align: left; color: inherit; background: rgb(255 255 255 / 0.04); border: 1px solid rgb(255 255 255 / 0.08); transition: transform 0.18s, border-color 0.18s, box-shadow 0.18s; }
.gr__pick:hover:not(:disabled) { transform: translateY(-3px); border-color: rgb(105 240 174 / 0.5); box-shadow: 0 14px 30px rgb(0 0 0 / 0.3); }
.gr__pick:disabled { opacity: 0.6; }
.gr__pickimg { position: relative; display: block; margin-bottom: 0.55rem; }
.gr__pickimg img { display: block; width: 100%; aspect-ratio: 460 / 215; object-fit: cover; }
.gr__plus { position: absolute; right: 0.55rem; bottom: -0.9rem; display: grid; place-items: center; width: 2.2rem; height: 2.2rem; border-radius: 50%; color: #04140c; background: #69f0ae; box-shadow: 0 6px 16px rgb(0 0 0 / 0.35); transition: transform 0.18s; }
.gr__pick:hover:not(:disabled) .gr__plus { transform: scale(1.1); }
.gr__pickname { padding: 0 3rem 0 0.85rem; font-size: 0.95rem; font-weight: 850; line-height: 1.25; }
.gr__pick small { padding: 0 0.85rem; font-size: 0.74rem; opacity: 0.6; }
.gr__list { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 19rem), 1fr)); gap: 0.9rem; }
.gr__row { display: grid; gap: 0; padding: 0; overflow: hidden; border-radius: 1.1rem; text-align: left; color: inherit; background: rgb(255 255 255 / 0.035); border: 1px solid rgb(255 255 255 / 0.08); transition: transform 0.18s, border-color 0.18s; }
.gr__row:hover { transform: translateY(-3px); border-color: rgb(255 255 255 / 0.22); }
.gr__rowimg { position: relative; display: block; }
.gr__rowimg img { display: block; width: 100%; aspect-ratio: 460 / 215; object-fit: cover; }
.gr__rowimg .gr__badge { position: absolute; left: 0.65rem; top: 0.65rem; backdrop-filter: blur(8px); box-shadow: 0 4px 12px rgb(0 0 0 / 0.3); }
.gr__rowtext { display: grid; gap: 0.3rem; min-width: 0; padding: 0.8rem 0.95rem 0.95rem; }
.gr__rowtext strong { font-size: 1rem; font-weight: 850; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gr__rowtext span { font-size: 0.8rem; opacity: 0.8; }
.gr__rowbar { display: block; height: 0.32rem; margin-top: 0.25rem; border-radius: 999px; overflow: hidden; background: rgb(255 255 255 / 0.08); }
.gr__rowbar u { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, #38bdf8, #69f0ae); transition: width 0.6s; }
.gr__spin { animation: gr-spin 0.9s linear infinite; }
@keyframes gr-spin { to { transform: rotate(360deg); } }
.gr__badge { display: inline-flex; align-items: center; gap: 0.3rem; padding: 0.2rem 0.6rem; border-radius: 999px; font-size: 0.72rem; font-weight: 800; white-space: nowrap; }
.gr__badge[data-tone="blue"] { background: rgb(12 74 110 / 0.85); color: #7dd3fc; }
.gr__badge[data-tone="amber"] { background: rgb(113 63 18 / 0.85); color: #fcd34d; }
.gr__badge[data-tone="green"] { background: rgb(20 83 45 / 0.85); color: #86efac; }
.gr__badge[data-tone="gray"] { background: rgb(51 65 85 / 0.85); color: #cbd5e1; }
.gr__amber { color: #fcd34d; font-weight: 750; }
.gr__red { color: #fca5a5; font-weight: 700; margin: 0; font-size: 0.86rem; }
.gr__link { color: #66c0f4; font-weight: 700; }
.gr__back { display: inline-flex; align-items: center; gap: 0.35rem; width: fit-content; font-size: 0.86rem; font-weight: 700; opacity: 0.75; color: inherit; }
.gr__head { display: grid; grid-template-columns: minmax(0, 15rem) minmax(0, 1fr); gap: 1rem; align-items: center; }
.gr__head img { width: 100%; aspect-ratio: 460 / 215; object-fit: cover; border-radius: 0.9rem; }
.gr__head h2 { margin: 0 0 0.35rem; font-size: 1.4rem; font-weight: 900; }
.gr__head p { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; margin: 0.25rem 0 0; }
.gr__meta { font-size: 0.78rem; opacity: 0.65; margin: 0; }
.gr__meta a { color: #66c0f4; margin-right: 0.5rem; }
.gr__actions { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.gr__btn { display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.55rem 0.95rem; border-radius: 999px; font-size: 0.86rem; font-weight: 800; color: inherit; text-decoration: none; background: rgb(255 255 255 / 0.06); border: 1px solid rgb(255 255 255 / 0.12); }
.gr__btn:disabled { opacity: 0.45; }
.gr__btn--main { background: #22c55e; border-color: #22c55e; color: #04140c; }
.gr__btn--danger { color: #fca5a5; border-color: rgb(248 113 113 / 0.35); }
.gr__inline { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
.gr__inline input, .gr__inline select { flex: 1; min-width: 12rem; padding: 0.55rem 0.8rem; border-radius: 0.7rem; color: inherit; font: inherit; font-size: 0.88rem; background: rgb(255 255 255 / 0.05); border: 1px solid rgb(255 255 255 / 0.22); }
.gr__inline select option { color: #0f172a; }
.gr__grow { flex: 1; }
.gr__sec { display: grid; gap: 0.55rem; padding: 1rem 1.1rem; border-radius: 1.1rem; background: rgb(255 255 255 / 0.035); border: 1px solid rgb(255 255 255 / 0.08); border-left: 3px solid rgb(148 163 184 / 0.4); }
.gr__sec[data-status="done"] { border-left-color: #22c55e; }
.gr__sec[data-status="planned"] { border-left-color: #38bdf8; opacity: 0.6; }
.gr__sec[data-status="writing"] { position: relative; overflow: hidden; border-color: rgb(56 189 248 / 0.45); border-left-color: #38bdf8; background: linear-gradient(135deg, rgb(56 189 248 / 0.09), rgb(105 240 174 / 0.05)); box-shadow: 0 0 0 1px rgb(56 189 248 / 0.15), 0 10px 40px rgb(56 189 248 / 0.12); }
.gr__sec[data-status="writing"]::before { content: ""; position: absolute; inset: 0; pointer-events: none; background: linear-gradient(105deg, transparent 35%, rgb(255 255 255 / 0.07) 50%, transparent 65%); background-size: 250% 100%; animation: gr-shimmer 2.2s ease-in-out infinite; }
.gr__sec[data-status="writing"]::after { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 2px; background: linear-gradient(90deg, transparent, #38bdf8, #69f0ae, transparent); background-size: 50% 100%; background-repeat: no-repeat; animation: gr-scan 1.8s linear infinite; }
.gr__live { display: inline-flex; align-items: center; gap: 0.35rem; color: #7dd3fc; font-weight: 800; opacity: 1; }
.gr__live i { width: 0.5rem; height: 0.5rem; border-radius: 50%; background: #38bdf8; box-shadow: 0 0 0 0 rgb(56 189 248 / 0.7); animation: gr-ping 1.4s ease-out infinite; }
.gr__live b { animation: gr-dot 1.2s infinite; }
.gr__live b:nth-of-type(2) { animation-delay: 0.2s; }
.gr__live b:nth-of-type(3) { animation-delay: 0.4s; }
.gr__skel { display: grid; gap: 0.55rem; padding: 0.3rem 0 0.2rem; }
.gr__skel i { display: block; height: 0.72rem; width: 100%; border-radius: 999px; background: linear-gradient(90deg, rgb(255 255 255 / 0.05) 0%, rgb(125 211 252 / 0.22) 45%, rgb(255 255 255 / 0.05) 90%); background-size: 300% 100%; animation: gr-shimmer 1.6s ease-in-out infinite; }
.gr__skel i:nth-child(2n) { animation-delay: 0.12s; }
.gr__skel i:nth-child(3n) { animation-delay: 0.24s; }
@keyframes gr-shimmer { 0% { background-position: 100% 0; } 100% { background-position: -100% 0; } }
@keyframes gr-scan { 0% { background-position: -50% 0; } 100% { background-position: 150% 0; } }
@keyframes gr-ping { 0% { box-shadow: 0 0 0 0 rgb(56 189 248 / 0.7); } 80%, 100% { box-shadow: 0 0 0 8px rgb(56 189 248 / 0); } }
@keyframes gr-dot { 0%, 100% { opacity: 0.2; } 50% { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .gr__sec[data-status="writing"]::before, .gr__sec[data-status="writing"]::after, .gr__skel i, .gr__live i, .gr__live b { animation: none; } }
.gr__sec[data-status="failed"] { border-left-color: #f87171; }
.gr__sec[data-status="empty"] { border-left-color: #fbbf24; }
.gr__sec > header { display: flex; justify-content: space-between; gap: 0.75rem; align-items: flex-start; }
.gr__sec h3 { margin: 0; font-size: 1.05rem; font-weight: 850; }
.gr__spoil, .gr__edited { padding: 0.05rem 0.4rem; border-radius: 999px; font-size: 0.62rem; font-weight: 800; text-transform: uppercase; vertical-align: middle; }
.gr__spoil { background: rgb(248 113 113 / 0.16); color: #fca5a5; }
.gr__edited { background: rgb(56 189 248 / 0.16); color: #7dd3fc; }
.gr__secbtns { display: flex; gap: 0.3rem; flex: none; }
.gr__secbtns button { display: grid; place-items: center; width: 2.1rem; height: 2.1rem; border-radius: 0.6rem; color: inherit; background: rgb(255 255 255 / 0.05); border: 1px solid rgb(255 255 255 / 0.1); }
.gr__secbtns button:disabled { opacity: 0.4; }
.gr__goal { margin: 0; font-size: 0.85rem; opacity: 0.8; }
.gr__unv { display: flex; flex-wrap: wrap; gap: 0.35rem; align-items: center; padding: 0.6rem 0.7rem; border-radius: 0.8rem; background: rgb(251 191 36 / 0.08); font-size: 0.8rem; }
.gr__unv b { display: inline-flex; align-items: center; gap: 0.3rem; color: #fcd34d; margin-right: 0.2rem; }
.gr__unv span { padding: 0.1rem 0.45rem; border-radius: 999px; background: rgb(251 191 36 / 0.16); color: #fde68a; font-weight: 700; }
.gr__content { display: grid; gap: 0.8rem; font-size: 0.92rem; line-height: 1.65; }
.gr__content h4 { margin: 0 0 0.3rem; font-size: 0.98rem; font-weight: 850; }
.gr__content :deep(p) { margin: 0 0 0.5rem; }
.gr__content :deep(ul) { margin: 0 0 0.5rem; padding-left: 1.2rem; }
.gr__intro { margin: 0; opacity: 0.9; }
.gr__tips { margin: 0.2rem 0 0; padding-left: 1.2rem; color: #fde68a; }
.gr__edit { display: grid; gap: 0.7rem; }
.gr__edit label { display: grid; gap: 0.3rem; font-size: 0.8rem; font-weight: 750; }
.gr__edit input[type="text"], .gr__edit textarea { width: 100%; padding: 0.55rem 0.75rem; border-radius: 0.7rem; color: inherit; font: inherit; font-size: 0.9rem; line-height: 1.5; background: rgb(255 255 255 / 0.05); border: 1px solid rgb(255 255 255 / 0.12); resize: vertical; }
.gr__check { display: flex !important; align-items: center; gap: 0.5rem; }
.gr__edit fieldset { display: grid; gap: 0.45rem; margin: 0; padding: 0.7rem; border-radius: 0.9rem; border: 1px solid rgb(255 255 255 / 0.1); }
.gr__edit legend { display: flex; align-items: center; gap: 0.4rem; padding: 0 0.3rem; font-size: 0.78rem; font-weight: 800; opacity: 0.8; }
@media (max-width: 760px) { .gr__newhead { flex-direction: column; align-items: stretch; } .gr__search { flex-basis: auto; min-width: 0; } }
@media (max-width: 640px) {
  .gr__head { grid-template-columns: minmax(0, 1fr); }
  .gr__btn { padding: 0.5rem 0.8rem; }
}
:global(.panel-shell[data-theme="light"] .gr__card), :global(.panel-shell[data-theme="light"] .gr__sec), :global(.panel-shell[data-theme="light"] .gr__row), :global(.panel-shell[data-theme="light"] .gr__pick) { background: rgb(15 23 42 / 0.035); border-color: rgb(15 23 42 / 0.1); }
:global(.panel-shell[data-theme="light"] .gr__msg) { color: #166534; }
:global(.panel-shell[data-theme="light"] .gr__warn), :global(.panel-shell[data-theme="light"] .gr__amber), :global(.panel-shell[data-theme="light"] .gr__unv b) { color: #a16207; }
:global(.panel-shell[data-theme="light"] .gr__unv span) { color: #854d0e; }
:global(.panel-shell[data-theme="light"] .gr__tips) { color: #854d0e; }
:global(.panel-shell[data-theme="light"] .gr__red) { color: #b91c1c; }
:global(.panel-shell[data-theme="light"] .gr__skel i) { background: linear-gradient(90deg, rgb(15 23 42 / 0.06) 0%, rgb(14 165 233 / 0.25) 45%, rgb(15 23 42 / 0.06) 90%); background-size: 300% 100%; }
:global(.panel-shell[data-theme="light"] .gr__live) { color: #0369a1; }
</style>
