<script setup lang="ts">
/**
 * Oynama planı: oyuncu pop-up'tan (Şu an oynadıklarım, Radar ya da ada göre arama) oyun seçer, sıralar; temposuna göre
 * "şu oyunu şu tarihte bitirirsin" takvimi çıkar. Tempo otomatik takipten ölçülür (playTempo.ts).
 */
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import PlanBuilder from "~/components/play-plan/PlanBuilder.vue";
import PlanEmpty from "~/components/play-plan/PlanEmpty.vue";
import store from "~/store/store";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { planSchedule, remainingHours, goalHours, type PlanGoal, type PlanSlot } from "~/utils/games/playPlan";
import type { TempoProfile } from "~/utils/games/playTempo";
import type { TtbTimes } from "~/utils/games/completion";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });

type Candidate = {
  key: string;
  list: "current" | "radar" | "other";
  name: string;
  cover: string | null;
  release: string | null;
  igdbId: number;
  ttb: TtbTimes | null;
  kind: "story" | "endless" | "unknown" | null;
  playedMin: number | null;
};
type PlanItem = { key: string; goal: PlanGoal; hours: number | null };
type Plan = { v: 1; items: PlanItem[]; breakDays: number; updatedAt: number };
type Res = { plan: Plan; candidates: Candidate[]; done: string[]; profile: TempoProfile; speed: { factor: number; samples: number }; now: number };

const { tx, locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const L = (t: string, e: string) => (en.value ? e : t);
const _store = store();
const { $auth } = useNuxtApp() as any;
useSeoMeta({ title: () => `${tx("panel.nav.playPlan")} | npmrungame`, robots: "noindex, nofollow" });

const data = ref<Res | null>(null);
const plan = ref<Plan | null>(null);
const failed = ref(false);
const saving = ref(false);
const savedAt = ref(0);
const builderOpen = ref(false);
/** Yüklenemeyen kapaklar: yerine ikon */
const broken = reactive(new Set<string>());

async function authHeaders() {
  const token = await $auth?.currentUser?.getIdToken?.();
  return { Authorization: `Bearer ${token || ""}` };
}

async function fetchPlan() {
  const r = (await $fetch("/api/play-plan", { headers: await authHeaders(), retry: 0, timeout: 20_000 })) as Res;
  data.value = r;
  plan.value = JSON.parse(JSON.stringify(r.plan));
}
async function load() {
  failed.value = false;
  try {
    await fetchPlan();
  } catch {
    failed.value = true;
  }
}
watch(
  () => _store.user?.uid,
  (uid) => uid && load(),
  { immediate: true }
);

// ---------------------------------------------------------------- kaydetme (değişince, kısa gecikmeyle)
let saveTimer: ReturnType<typeof setTimeout> | undefined;
async function save() {
  if (!plan.value) return;
  saving.value = true;
  try {
    const r = (await $fetch("/api/play-plan", { method: "PUT", body: plan.value, headers: await authHeaders(), retry: 0, timeout: 15_000 })) as { plan: Plan };
    savedAt.value = Date.now();
    if (data.value) data.value.plan = r.plan;
  } catch {
    failed.value = true;
  } finally {
    saving.value = false;
  }
}
function queueSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 700);
}
/** Pop-up'ın seçtikleri: kaydet, sonra süreleriyle geri oku (adıyla eklenenlerin bilgisi sunucudan gelir) */
async function buildPlan(keys: string[]): Promise<boolean> {
  if (!plan.value) return false;
  clearTimeout(saveTimer);
  saveTimer = undefined;
  const items = [...plan.value.items, ...keys.filter((k) => !inPlan.value.has(k)).map((key) => ({ key, goal: "main" as const, hours: null }))].slice(0, PLAN_MAX);
  try {
    await $fetch("/api/play-plan", { method: "PUT", body: { ...plan.value, items }, headers: await authHeaders(), retry: 0, timeout: 15_000 });
    await fetchPlan();
    failed.value = false;
    savedAt.value = Date.now();
    return true;
  } catch {
    return false;
  }
}
onBeforeUnmount(() => {
  if (saveTimer) {
    clearTimeout(saveTimer);
    void save();
  }
});

// ---------------------------------------------------------------- hesap
const byKey = computed(() => new Map((data.value?.candidates || []).map((c) => [c.key, c])));
const speed = computed(() => data.value?.speed.factor ?? 1);
const profile = computed(() => data.value?.profile ?? null);

type Row = { item: PlanItem; game: Candidate; left: ReturnType<typeof remainingHours>; slot: PlanSlot | null };
const rows = computed<Row[]>(() => {
  if (!plan.value || !data.value) return [];
  const list = plan.value.items
    .map((item) => ({ item, game: byKey.value.get(item.key)! }))
    .filter((r) => r.game)
    .map((r) => ({
      ...r,
      left: r.game.kind === "endless" && !r.item.hours ? null : remainingHours({ ttb: r.game.ttb, goal: r.item.goal, playedMin: r.game.playedMin, speed: speed.value, manualHours: r.item.hours }),
    }));
  const slots = profile.value
    ? planSchedule(
        list.map((r) => ({ key: r.item.key, leftHours: r.left?.left ?? null, releaseDate: r.game.release })),
        profile.value,
        { breakDays: plan.value.breakDays, now: Date.now() }
      )
    : [];
  return list.map((r, i) => ({ ...r, slot: slots[i] ?? null }));
});

const totalLeft = computed(() => rows.value.reduce((a, r) => a + (r.left?.left || 0), 0));
const lastEnd = computed(() => {
  const ends = rows.value.map((r) => r.slot?.end).filter((x): x is string => !!x).sort();
  return ends.at(-1) ?? null;
});
const lastLate = computed(() => {
  const ends = rows.value.map((r) => r.slot?.endLate).filter((x): x is string => !!x).sort();
  return ends.at(-1) ?? null;
});

const PLAN_MAX = 30;
const inPlan = computed(() => new Set(plan.value?.items.map((i) => i.key) || []));
const doneSet = computed(() => new Set(data.value?.done || []));
const builderGames = computed(() => (data.value?.candidates || []).map((c) => ({ key: c.key, list: c.list, name: c.name, cover: c.cover, igdbId: c.igdbId, note: noteOf(c) })));
const emptyCovers = computed(() => (data.value?.candidates || []).map((c) => c.cover).filter((x): x is string => !!x).slice(0, 6));
const builderResult = computed(() =>
  rows.value.map((r, i) => ({
    key: r.item.key,
    name: r.game.name,
    cover: r.game.cover,
    end: r.slot?.end ? dateFmt(r.slot.end) : r.left ? L("Tarih çıkmadı", "No date") : L("Süresini sen yaz", "Enter its length"),
    color: colorOf(i)!,
  }))
);
const builderText = computed(() =>
  lastEnd.value
    ? L(`${rows.value.length} oyun, ${hrs(totalLeft.value)} kaldı. Hepsini ${dateFmt(lastEnd.value, true)} civarı bitirirsin.`, `${rows.value.length} games, ${hrs(totalLeft.value)} to go. All done by ${dateFmt(lastEnd.value, true)}.`)
    : ""
);
function noteOf(c: Candidate) {
  const out: string[] = [];
  const main = goalHours(c.ttb, "main");
  if (main) out.push(`${L("Hikâye", "Story")} ~${hrs(main * speed.value)}`);
  else out.push(c.kind === "endless" ? L("Bitişi yok", "No ending") : L("Süre bilinmiyor", "Length unknown"));
  if (c.playedMin) out.push(`${hrs(c.playedMin / 60)} ${L("oynandı", "played")}`);
  if (c.release && daysFrom(c.release)! > 0) out.push(`${L("Çıkış", "Release")} ${dateFmt(c.release)}`);
  return out.join(" · ");
}

// ---------------------------------------------------------------- düzenleme
/** Ekrandaki satırın plandaki yeri: bilgisi gelmeyen oyun satır olmaz, sıra numaraları kayabilir */
const at = (row: number) => (plan.value && rows.value[row] ? plan.value.items.indexOf(rows.value[row]!.item) : -1);
function moveTo(fromRow: number, toRow: number) {
  const from = at(fromRow), to = at(toRow);
  const items = plan.value?.items;
  if (!items || from < 0 || to < 0 || from === to) return;
  const [x] = items.splice(from, 1);
  items.splice(to, 0, x!);
  queueSave();
}
function remove(row: number) {
  const i = at(row);
  if (i < 0) return;
  plan.value!.items.splice(i, 1);
  queueSave();
}
const move = (row: number, d: -1 | 1) => moveTo(row, row + d);
function setGoal(item: PlanItem, g: PlanGoal) {
  item.goal = g;
  queueSave();
}
function setHours(item: PlanItem, v: string) {
  const n = Number(String(v).replace(",", "."));
  item.hours = Number.isFinite(n) && n > 0 ? Math.min(2000, n) : null;
  queueSave();
}
function setBreak(d: number) {
  if (!plan.value) return;
  plan.value.breakDays = Math.min(7, Math.max(0, d));
  queueSave();
}

// drag & drop (masaüstü); mobilde oklar
const dragFrom = ref<number | null>(null);
function onDrop(to: number) {
  const from = dragFrom.value;
  dragFrom.value = null;
  if (from != null) moveTo(from, to);
}

// ---------------------------------------------------------------- biçim
const nf = (n: number, d = 0) => n.toLocaleString(en.value ? "en" : "tr", { maximumFractionDigits: d });
const hrs = (h: number | null | undefined) => (h == null ? "—" : h <= 0 ? `0 ${L("dk", "min")}` : h < 1 ? `${Math.max(1, Math.round(h * 60))} ${L("dk", "min")}` : `${nf(h, h < 10 ? 1 : 0)} ${L("sa", "h")}`);
const dateFmt = (d: string | null | undefined, withYear = false) => {
  if (!d) return "—";
  const t = new Date(`${d}T12:00:00Z`);
  const sameYear = t.getUTCFullYear() === new Date().getUTCFullYear();
  return t.toLocaleDateString(en.value ? "en" : "tr", { day: "numeric", month: "short", ...(withYear || !sameYear ? { year: "numeric" } : {}), timeZone: "UTC" });
};
const daysFrom = (d: string | null) => (d ? Math.max(0, Math.round((Date.parse(`${d}T12:00:00Z`) - Date.now()) / 86_400_000)) : null);
const relDays = (d: string | null) => {
  const n = daysFrom(d);
  if (n == null) return "";
  if (n === 0) return L("bugün", "today");
  if (n === 1) return L("yarın", "tomorrow");
  if (n < 14) return L(`${n} gün sonra`, `in ${n} days`);
  if (n < 70) return L(`${Math.round(n / 7)} hafta sonra`, `in ${Math.round(n / 7)} weeks`);
  return L(`${Math.round(n / 30)} ay sonra`, `in ${Math.round(n / 30)} months`);
};
const WD = computed(() => (en.value ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] : ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"]));
const GOAL_LABEL = computed<Record<PlanGoal, string>>(() => ({ main: L("Hikâye", "Story"), extra: L("+ Yan içerik", "+ Extras"), full: "%100" }));

const sourceText = computed(() => {
  const s = profile.value?.source;
  if (s === "tracked") return L(`Son ${profile.value!.trackedDays} günün ölçümü`, `Measured over ${profile.value!.trackedDays} days`);
  if (s === "mixed") return L("Ölçüm + Steam son 2 hafta", "Measured + Steam last 2 weeks");
  if (s === "steam") return L("Steam son 2 hafta", "Steam last 2 weeks");
  return L("Varsayılan: henüz ölçüm yok", "Default: no data yet");
});
const speedText = computed(() => {
  const s = data.value?.speed;
  if (!s || s.samples < 3) return L("Bitirdiğin oyunlar arttıkça öğrenilir", "Learned from games you finish");
  const p = Math.round(Math.abs(s.factor - 1) * 100);
  if (p < 5) return L(`Ortalamayla aynı · ${s.samples} oyundan`, `Right on average · ${s.samples} games`);
  return s.factor > 1
    ? L(`Ortalamadan %${p} uzun oynuyorsun · ${s.samples} oyun`, `${p}% longer than average · ${s.samples} games`)
    : L(`Ortalamadan %${p} hızlısın · ${s.samples} oyun`, `${p}% faster than average · ${s.samples} games`);
});
const wdMax = computed(() => Math.max(1, ...(profile.value?.weekday || [1])));
const recentMax = computed(() => Math.max(30, ...(profile.value?.recent.map((r) => r.min) || [0])));

const recentTotal = computed(() => (profile.value?.recent || []).reduce((a, r) => a + r.min, 0));

// zaman çizelgesi
const span = computed(() => {
  const starts = rows.value.map((r) => r.slot?.start).filter((x): x is string => !!x);
  const ends = rows.value.map((r) => r.slot?.endLate || r.slot?.end).filter((x): x is string => !!x);
  if (!starts.length || !ends.length) return null;
  const a = Date.parse(`${starts.sort()[0]}T00:00:00Z`);
  const b = Date.parse(`${ends.sort().at(-1)}T00:00:00Z`) + 86_400_000;
  return { a, b, len: Math.max(86_400_000, b - a) };
});
const pos = (d: string | null | undefined) => (span.value && d ? ((Date.parse(`${d}T00:00:00Z`) - span.value.a) / span.value.len) * 100 : 0);
const months = computed(() => {
  if (!span.value) return [];
  const out: { left: number; label: string }[] = [];
  const d = new Date(span.value.a);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + 1);
  const step = span.value.len > 400 * 86_400_000 ? 3 : 1;
  while (d.getTime() < span.value.b) {
    out.push({ left: ((d.getTime() - span.value.a) / span.value.len) * 100, label: d.toLocaleDateString(en.value ? "en" : "tr", { month: "short", ...(d.getUTCMonth() === 0 ? { year: "numeric" } : {}), timeZone: "UTC" }) });
    d.setUTCMonth(d.getUTCMonth() + step);
  }
  return out;
});
const COLORS = ["#69f0ae", "#66c0f4", "#a78bfa", "#fbbf24", "#f472b6", "#34d399", "#60a5fa", "#fb923c"];
const colorOf = (i: number) => COLORS[i % COLORS.length];
const pct = (g: Candidate, item: PlanItem) => {
  const total = item.hours || (goalHours(g.ttb, item.goal) ?? 0) * speed.value;
  return total > 0 ? Math.min(100, ((g.playedMin || 0) / 60 / total) * 100) : 0;
};
</script>

<template>
  <div class="pp">
    <div class="pp__head">
      <div>
        <PanelPageTitle :text="tx('panel.nav.playPlan')" />
        <p class="adm-page__lead">{{ L("Oyunlarını sırala; tempona göre hangisini ne zaman bitireceğini görelim.", "Line up your games and see when you'll finish each one at your pace.") }}</p>
      </div>
      <span v-if="saving || savedAt" class="pp__saved" :data-on="saving">
        <v-icon :icon="saving ? 'mdi-loading' : 'mdi-check'" size="15" :class="{ pp__spin: saving }" />{{ saving ? L("Kaydediliyor", "Saving") : L("Kaydedildi", "Saved") }}
      </span>
    </div>

    <p v-if="failed" class="pp__warn"><v-icon icon="mdi-alert-outline" size="18" />{{ L("Plan yüklenemedi ya da kaydedilemedi.", "Could not load or save the plan.") }} <button type="button" @click="load">{{ L("Tekrar dene", "Retry") }}</button></p>

    <div v-if="!data && !failed" class="pp__skel"><div v-for="i in 4" :key="i" /></div>

    <template v-if="data && plan && profile">
      <!-- tempo -->
      <section class="pp__stats">
        <article class="pp__card">
          <header><v-icon icon="mdi-timer-outline" size="17" />{{ L("Haftalık oynama", "Weekly play") }}</header>
          <strong>{{ profile.weeklyMin ? hrs(profile.weeklyMin / 60) : "—" }}</strong>
          <small>{{ sourceText }}</small>
          <small v-if="profile.source !== 'default'" class="pp__dim">{{ L("Yoğun hafta", "Busy week") }} {{ hrs(profile.weeklyLow / 60) }} · {{ L("bol hafta", "free week") }} {{ hrs(profile.weeklyHigh / 60) }}</small>
        </article>
        <article class="pp__card" data-tone="info">
          <header><v-icon icon="mdi-calendar-week" size="17" />{{ L("Oynadığın günler", "Play days") }}</header>
          <strong>{{ profile.activeDaysPerWeek != null ? `${nf(profile.activeDaysPerWeek, 1)} / 7` : "—" }}</strong>
          <small>{{ profile.activeDaysPerWeek != null ? L("haftada ortalama gün", "days per week on average") : L("1 haftalık ölçümden sonra", "after a week of tracking") }}</small>
        </article>
        <article class="pp__card" data-tone="warn">
          <header><v-icon icon="mdi-clock-outline" size="17" />{{ L("Oturum", "Session") }}</header>
          <strong>{{ profile.avgSessionMin != null ? hrs(profile.avgSessionMin / 60) : "—" }}</strong>
          <small v-if="profile.avgSessionMin != null">{{ L(`haftada ~${nf(profile.sessionsPerWeek || 0, 1)} oturum`, `~${nf(profile.sessionsPerWeek || 0, 1)} sessions a week`) }}<template v-if="profile.peakHour != null"> · {{ L("en çok", "mostly") }} {{ String(profile.peakHour).padStart(2, "0") }}:00</template></small>
          <small v-else>{{ L("Birkaç oturumdan sonra", "After a few sessions") }}</small>
        </article>
        <article class="pp__card" data-tone="pink">
          <header><v-icon icon="mdi-speedometer" size="17" />{{ L("Bitirme hızın", "Finish pace") }}</header>
          <strong>×{{ nf(data.speed.factor, 2) }}</strong>
          <small>{{ speedText }}</small>
        </article>
      </section>

      <section class="pp__grid">
        <article class="pp__panel">
          <header><h2><v-icon icon="mdi-chart-timeline-variant" size="17" />{{ L("Gün dağılımın", "Your week") }}</h2></header>
          <div class="pp__wd">
            <div v-for="(m, i) in profile.weekday" :key="i" class="pp__wdcol" :title="hrs(m / 60)">
              <i :style="{ height: `${Math.max(3, (m / wdMax) * 100)}%` }" />
              <span>{{ WD[i] }}</span>
            </div>
          </div>
          <p class="pp__muted">{{ L("Plan her günü bu ortalamayla doldurur.", "The plan fills each day with this average.") }}</p>
        </article>
        <article class="pp__panel">
          <header>
            <h2><v-icon icon="mdi-pulse" size="17" />{{ L("Son 14 gün", "Last 14 days") }}</h2>
            <span class="pp__dim">{{ L("Bugün", "Today") }} {{ hrs(profile.todayMin / 60) }}</span>
          </header>
          <div class="pp__wd pp__wd--recent">
            <div v-for="d in profile.recent" :key="d.day" class="pp__wdcol" :title="`${dateFmt(d.day)} · ${hrs(d.min / 60)}`">
              <i :style="{ height: `${Math.max(2, (d.min / recentMax) * 100)}%` }" />
              <span>{{ Number(d.day.slice(8, 10)) }}</span>
            </div>
          </div>
          <p class="pp__muted">{{ recentTotal ? L(`14 günde toplam ${hrs(recentTotal / 60)}.`, `${hrs(recentTotal / 60)} in 14 days.`) : L("Son 14 günde ölçülen oynama yok.", "No playtime measured in the last 14 days.") }}</p>
        </article>
      </section>

      <p v-if="profile.source === 'default'" class="pp__warn"><v-icon icon="mdi-information-outline" size="18" />{{ L("Henüz temponu ölçemedik: hesaplarını bağlayıp oynadıkça oynama sürelerinden kendiliğinden hesaplanır. O zamana kadar plan haftada 7 saatle kuruluyor.", "We can't measure your pace yet: link your accounts and it's calculated from your playtime as you play. Until then the plan assumes 7 hours a week.") }}</p>

      <!-- plan -->
      <section class="pp__panel pp__plan">
        <header>
          <h2><v-icon icon="mdi-calendar-clock" size="17" />{{ L("Planım", "My plan") }}</h2>
          <div v-if="rows.length" class="pp__break">
            <button type="button" class="pp__new" :disabled="plan.items.length >= PLAN_MAX" @click="builderOpen = true"><v-icon icon="mdi-plus" size="17" />{{ L("Oyun ekle", "Add game") }}</button>
            <span>{{ L("Oyunlar arası mola", "Break between games") }}</span>
            <button type="button" :disabled="plan.breakDays <= 0" @click="setBreak(plan.breakDays - 1)">−</button>
            <b>{{ plan.breakDays }} {{ L("gün", plan.breakDays === 1 ? "day" : "days") }}</b>
            <button type="button" :disabled="plan.breakDays >= 7" @click="setBreak(plan.breakDays + 1)">+</button>
          </div>
        </header>

        <div v-if="rows.length && lastEnd" class="pp__sum">
          <v-icon icon="mdi-flag-checkered" size="20" />
          <p>
            {{ L(`${rows.length} oyun, ${hrs(totalLeft)} kaldı.`, `${rows.length} games, ${hrs(totalLeft)} to go.`) }}
            <b>{{ L("Hepsini", "All done by") }} {{ dateFmt(lastEnd, true) }}</b>{{ L(" civarı bitirirsin", "") }}<template v-if="lastLate && lastLate !== lastEnd"> · {{ L("yoğun geçerse", "if busy") }} {{ dateFmt(lastLate, true) }}</template>.
          </p>
        </div>

        <PlanEmpty v-if="!rows.length" :covers="emptyCovers" @create="builderOpen = true" />

        <ol v-else class="pp__list">
          <li
            v-for="(r, i) in rows"
            :key="r.item.key"
            :style="{ '--c': colorOf(i) }"
            :data-drag="dragFrom === i"
            draggable="true"
            @dragstart="dragFrom = i"
            @dragover.prevent
            @drop="onDrop(i)"
            @dragend="dragFrom = null"
          >
            <span class="pp__num">{{ i + 1 }}</span>
            <img v-if="r.game.cover && !broken.has(r.game.key)" :src="r.game.cover" alt="" loading="lazy" class="pp__cover" @error="broken.add(r.game.key)" />
            <span v-else class="pp__cover pp__cover--none"><v-icon icon="mdi-gamepad-variant-outline" size="20" /></span>
            <div class="pp__main">
              <div class="pp__name">
                <b>{{ r.game.name }}</b>
                <span v-if="r.slot?.waitsRelease" class="pp__tag"><v-icon icon="mdi-rocket-launch-outline" size="12" />{{ L("Çıkış", "Release") }} {{ dateFmt(r.game.release) }}</span>
                <span v-if="r.left?.nearlyDone" class="pp__tag pp__tag--ok">{{ L("Bitmek üzere", "Almost done") }}</span>
              </div>
              <div class="pp__goals" role="group" :aria-label="L('Hedef', 'Goal')">
                <button v-for="g in (['main', 'extra', 'full'] as PlanGoal[])" :key="g" type="button" :data-on="r.item.goal === g" :disabled="!!r.item.hours || !goalHours(r.game.ttb, g) || (g !== 'main' && goalHours(r.game.ttb, g) === goalHours(r.game.ttb, 'main'))" @click="setGoal(r.item, g)">{{ GOAL_LABEL[g] }}</button>
                <label class="pp__own">
                  <input :value="r.item.hours ?? ''" inputmode="decimal" :placeholder="L('kendi süren', 'own hours')" @change="setHours(r.item, ($event.target as HTMLInputElement).value)" />
                  <span>{{ L("sa", "h") }}</span>
                </label>
              </div>
              <div v-if="r.left" class="pp__prog">
                <div class="pp__bar"><i :style="{ width: `${pct(r.game, r.item)}%` }" /></div>
                <small>{{ hrs((r.game.playedMin || 0) / 60) }} / {{ hrs(r.left.total) }} · <b>{{ hrs(r.left.left) }} {{ L("kaldı", "left") }}</b></small>
              </div>
              <small v-else class="pp__noinfo">{{ r.game.kind === "endless" ? L("Bitişi olmayan bir oyun: planlamak için kendi süreni yaz.", "No real ending: enter your own hours to plan it.") : L("Ortalama süresi bilinmiyor: kendi tahminini yaz.", "No average length known: enter your own estimate.") }}</small>
            </div>
            <div class="pp__when">
              <template v-if="r.slot?.end">
                <span class="pp__dates">{{ dateFmt(r.slot.start) }} → <b>{{ dateFmt(r.slot.end) }}</b></span>
                <small>{{ relDays(r.slot.end) }}<template v-if="r.slot.endEarly && r.slot.endLate && r.slot.endEarly !== r.slot.endLate"> · {{ dateFmt(r.slot.endEarly) }}–{{ dateFmt(r.slot.endLate) }}</template></small>
              </template>
              <small v-else-if="r.left && profile.weeklyMin <= 0">{{ L("Tempo gerekli", "Pace needed") }}</small>
              <small v-else-if="r.left">{{ L("3 yıldan uzun", "Over 3 years") }}</small>
            </div>
            <div class="pp__acts">
              <button type="button" :disabled="i === 0" :aria-label="L('Yukarı', 'Up')" @click="move(i, -1)"><v-icon icon="mdi-chevron-up" size="18" /></button>
              <button type="button" :disabled="i === rows.length - 1" :aria-label="L('Aşağı', 'Down')" @click="move(i, 1)"><v-icon icon="mdi-chevron-down" size="18" /></button>
              <button type="button" class="pp__del" :aria-label="L('Plandan çıkar', 'Remove')" @click="remove(i)"><v-icon icon="mdi-close" size="17" /></button>
            </div>
          </li>
        </ol>

        <div v-if="span && rows.some((r) => r.slot?.end)" class="pp__tl">
          <h3>{{ L("Hangi oyun ne zaman?", "Which game, when?") }}</h3>
          <div class="pp__tlaxis"><div><span v-for="m in months" :key="m.left" :style="{ left: `${m.left}%` }">{{ m.label }}</span></div></div>
          <div v-for="(r, i) in rows" :key="r.item.key" class="pp__tlrow" :style="{ '--c': colorOf(i) }">
            <div class="pp__tlname">
              <b>{{ r.game.name }}</b>
              <small>{{ r.slot?.end ? `${dateFmt(r.slot.start)} → ${dateFmt(r.slot.end)}` : L("Tarih çıkmadı", "No date") }}</small>
            </div>
            <div class="pp__tltrack">
            <s v-for="m in months" :key="m.left" :style="{ left: `${m.left}%` }" />
            <template v-if="r.slot?.start && r.slot.end">
              <i class="pp__tlrange" :style="{ left: `${pos(r.slot.start)}%`, width: `${Math.max(0.6, pos(r.slot.endLate || r.slot.end) - pos(r.slot.start) + 100 / (span.len / 86_400_000))}%` }" />
              <i class="pp__tlbar" :style="{ left: `${pos(r.slot.start)}%`, width: `${Math.max(0.6, pos(r.slot.end) - pos(r.slot.start) + 100 / (span.len / 86_400_000))}%` }" :title="`${r.game.name}: ${dateFmt(r.slot.start)} → ${dateFmt(r.slot.end)}`" />
            </template>
            </div>
          </div>
          <p class="pp__tlkey">
            <span><i />{{ L("Bu günlerde oynarsın", "You play it here") }}</span>
            <span><i data-late />{{ L("Haftaların yoğun geçerse buraya kadar uzar", "It can stretch this far in busy weeks") }}</span>
          </p>
        </div>
      </section>

      <PlanBuilder v-model="builderOpen" :games="builderGames" :planned="inPlan" :done="doneSet" :room="PLAN_MAX - plan.items.length" :result="builderResult" :result-text="builderText" :build="buildPlan" />
    </template>
  </div>
</template>

<style scoped>
.pp { display: grid; gap: 1.1rem; }
.pp__head { display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
.pp__saved { display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.35rem 0.75rem; border-radius: 999px; font-size: 0.78rem; font-weight: 750; color: #69f0ae; background: rgb(105 240 174 / 0.08); border: 1px solid rgb(105 240 174 / 0.25); }
.pp__saved[data-on="true"] { color: #fbbf24; background: rgb(251 191 36 / 0.08); border-color: rgb(251 191 36 / 0.25); }
.pp__spin { animation: pp-spin 0.9s linear infinite; }
@keyframes pp-spin { to { transform: rotate(360deg); } }
.pp__warn { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; margin: 0; padding: 0.7rem 0.9rem; border-radius: 0.9rem; font-size: 0.85rem; line-height: 1.5; color: #fbbf24; background: rgb(251 191 36 / 0.08); border: 1px solid rgb(251 191 36 / 0.3); }
.pp__warn button { border: 0; background: none; color: inherit; font-weight: 800; text-decoration: underline; cursor: pointer; }

.pp__stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 13.5rem), 1fr)); gap: 0.85rem; }
.pp__card, .pp__panel { position: relative; display: grid; align-content: start; gap: 0.45rem; padding: 1rem 1.1rem; border-radius: 1.1rem; background: rgb(255 255 255 / 0.035); border: 1px solid rgb(255 255 255 / 0.08); min-width: 0; }
.pp__card { --c: #69f0ae; overflow: hidden; }
.pp__card[data-tone="info"] { --c: #66c0f4; }
.pp__card[data-tone="warn"] { --c: #fbbf24; }
.pp__card[data-tone="pink"] { --c: #f472b6; }
.pp__card::before { content: ""; position: absolute; inset: 0 0 auto; height: 2px; background: var(--c); opacity: 0.8; }
.pp__card header, .pp__panel h2 { display: flex; align-items: center; gap: 0.45rem; margin: 0; font-size: 0.78rem; font-weight: 850; letter-spacing: 0.06em; text-transform: uppercase; opacity: 0.75; }
.pp__card header .v-icon { color: var(--c); }
.pp__card strong { font-size: 1.6rem; font-weight: 900; font-variant-numeric: tabular-nums; }
.pp__card small { font-size: 0.78rem; opacity: 0.7; }
.pp__dim { font-size: 0.76rem; opacity: 0.55 !important; }
.pp__muted { margin: 0; font-size: 0.76rem; line-height: 1.5; opacity: 0.6; }

.pp__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.85rem; }
.pp__panel > header { display: flex; align-items: center; justify-content: space-between; gap: 0.6rem; flex-wrap: wrap; }
.pp__wd { display: flex; align-items: flex-end; gap: 0.4rem; height: 8rem; }
.pp__wdcol { display: flex; flex: 1; flex-direction: column; justify-content: flex-end; align-items: stretch; gap: 0.3rem; height: 100%; min-width: 0; }
.pp__wdcol i { display: block; border-radius: 6px 6px 3px 3px; background: linear-gradient(#69f0ae, rgb(105 240 174 / 0.3)); transition: height 0.6s ease; }
.pp__wdcol span { font-size: 0.7rem; text-align: center; opacity: 0.6; }
.pp__wd--recent { gap: 0.25rem; }
.pp__wd--recent i { background: linear-gradient(#66c0f4, rgb(102 192 244 / 0.3)); }
.pp__own input { width: 100%; padding: 0.45rem 0.7rem; border-radius: 0.6rem; font: inherit; font-size: 0.85rem; color: inherit; background: rgb(255 255 255 / 0.05); border: 1px solid rgb(255 255 255 / 0.12); outline: none; }
.pp__own input:focus { border-color: #69f0ae; }

.pp__break { display: inline-flex; align-items: center; gap: 0.4rem; font-size: 0.8rem; }
.pp__break span { opacity: 0.7; }
.pp__break button { display: grid; place-items: center; width: 1.7rem; height: 1.7rem; border-radius: 50%; border: 1px solid rgb(255 255 255 / 0.15); color: inherit; background: rgb(255 255 255 / 0.05); font-size: 1rem; cursor: pointer; }
.pp__break .pp__new { display: inline-flex; align-items: center; gap: 0.25rem; width: auto; margin-right: 0.6rem; padding: 0 0.85rem 0 0.6rem; border-radius: 999px; border-color: rgb(105 240 174 / 0.4); font-size: 0.8rem; font-weight: 800; color: #69f0ae; }
.pp__break button:disabled { opacity: 0.35; cursor: default; }
.pp__break b { min-width: 3.2rem; text-align: center; font-variant-numeric: tabular-nums; }
.pp__sum { display: flex; align-items: center; gap: 0.7rem; padding: 0.75rem 0.95rem; border-radius: 0.9rem; color: #69f0ae; background: linear-gradient(90deg, rgb(105 240 174 / 0.12), rgb(105 240 174 / 0.03)); border: 1px solid rgb(105 240 174 / 0.25); }
.pp__sum p { margin: 0; font-size: 0.9rem; line-height: 1.5; color: rgb(var(--v-theme-on-surface), 0.9); }
.pp__sum b { color: #69f0ae; }

.pp__list { display: grid; gap: 0.55rem; margin: 0; padding: 0; list-style: none; }
.pp__list li { display: grid; grid-template-columns: auto auto minmax(0, 1fr) minmax(9rem, auto) auto; align-items: center; gap: 0.8rem; padding: 0.65rem 0.75rem; border-radius: 0.95rem; background: rgb(255 255 255 / 0.03); border: 1px solid rgb(255 255 255 / 0.07); border-left: 3px solid var(--c); cursor: grab; transition: background 0.2s, opacity 0.2s; }
.pp__list li[data-drag="true"] { opacity: 0.45; }
.pp__list li:hover { background: rgb(255 255 255 / 0.05); }
.pp__num { display: grid; place-items: center; width: 1.7rem; height: 1.7rem; border-radius: 50%; font-size: 0.8rem; font-weight: 900; color: #0b1220; background: var(--c); }
.pp__cover { width: 3rem; height: 4rem; border-radius: 0.5rem; object-fit: cover; background: rgb(255 255 255 / 0.05); }
.pp__cover--none { display: grid; place-items: center; opacity: 0.6; }
.pp__main { display: grid; gap: 0.35rem; min-width: 0; }
.pp__name { display: flex; align-items: center; gap: 0.45rem; flex-wrap: wrap; min-width: 0; }
.pp__name b { font-size: 0.95rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
.pp__tag { display: inline-flex; align-items: center; gap: 0.2rem; padding: 0.1rem 0.45rem; border-radius: 999px; font-size: 0.68rem; font-weight: 800; color: #a78bfa; background: rgb(167 139 250 / 0.12); }
.pp__tag--ok { color: #69f0ae; background: rgb(105 240 174 / 0.12); }
.pp__goals { display: flex; align-items: center; gap: 0.3rem; flex-wrap: wrap; }
.pp__goals button { padding: 0.2rem 0.6rem; border-radius: 999px; font-size: 0.72rem; font-weight: 750; color: inherit; background: rgb(255 255 255 / 0.05); border: 1px solid rgb(255 255 255 / 0.1); cursor: pointer; }
.pp__goals button[data-on="true"] { color: #0b1220; background: var(--c); border-color: var(--c); }
.pp__goals button:disabled { opacity: 0.35; cursor: default; }
.pp__own { display: inline-flex; align-items: center; gap: 0.25rem; font-size: 0.72rem; opacity: 0.85; }
.pp__own input { width: 5.6rem; padding: 0.2rem 0.5rem; font-size: 0.74rem; border-radius: 999px; }
.pp__prog { display: grid; gap: 0.25rem; }
.pp__bar { height: 5px; border-radius: 999px; background: rgb(255 255 255 / 0.08); overflow: hidden; }
.pp__bar i { display: block; height: 100%; border-radius: inherit; background: var(--c); transition: width 0.6s ease; }
.pp__prog small, .pp__noinfo { font-size: 0.76rem; opacity: 0.75; }
.pp__when { display: grid; gap: 0.15rem; justify-items: end; text-align: right; }
.pp__dates { font-size: 0.86rem; font-variant-numeric: tabular-nums; white-space: nowrap; }
.pp__dates b { color: var(--c); }
.pp__when small { font-size: 0.72rem; opacity: 0.65; }
.pp__acts { display: flex; gap: 0.2rem; }
.pp__acts button { display: grid; place-items: center; width: 1.9rem; height: 1.9rem; border: 0; border-radius: 0.55rem; color: inherit; background: rgb(255 255 255 / 0.05); cursor: pointer; }
.pp__acts button:disabled { opacity: 0.3; cursor: default; }
.pp__acts .pp__del:hover { color: #f87171; background: rgb(248 113 113 / 0.12); }

.pp__tl { --lab: 11.5rem; display: grid; gap: 0.55rem; margin-top: 0.4rem; padding-top: 0.9rem; border-top: 1px dashed rgb(148 163 184 / 0.25); }
.pp__tl h3 { margin: 0; font-size: 0.92rem; font-weight: 800; }
.pp__tlaxis { padding-left: calc(var(--lab) + 0.8rem); overflow: hidden; }
.pp__tlaxis > div { position: relative; height: 1.1rem; }
.pp__tlaxis span { position: absolute; top: 0; padding-left: 0.3rem; font-size: 0.74rem; opacity: 0.7; white-space: nowrap; }
.pp__tlrow { display: grid; grid-template-columns: var(--lab) minmax(0, 1fr); align-items: center; gap: 0.8rem; }
.pp__tlname { display: grid; min-width: 0; }
.pp__tlname b { overflow: hidden; font-size: 0.82rem; text-overflow: ellipsis; white-space: nowrap; }
.pp__tlname small { font-size: 0.74rem; opacity: 0.7; }
.pp__tltrack { position: relative; height: 1.5rem; overflow: hidden; border-radius: 0.5rem; background: rgb(148 163 184 / 0.08); }
.pp__tltrack s { position: absolute; top: 0; bottom: 0; width: 1px; background: rgb(148 163 184 / 0.28); }
.pp__tltrack i { position: absolute; top: 0; bottom: 0; border-radius: 0.5rem; }
.pp__tlrange { background: var(--c); opacity: 0.25; }
.pp__tlbar { background: var(--c); }
.pp__tlkey { display: flex; flex-wrap: wrap; gap: 0.4rem 1.2rem; margin: 0.2rem 0 0; font-size: 0.78rem; }
.pp__tlkey span { display: inline-flex; align-items: center; gap: 0.45rem; opacity: 0.8; }
.pp__tlkey i { flex: none; width: 1.5rem; height: 0.7rem; border-radius: 0.25rem; background: #69f0ae; }
.pp__tlkey i[data-late] { opacity: 0.35; }

.pp__skel { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 13.5rem), 1fr)); gap: 0.85rem; }
.pp__skel div { height: 8rem; border-radius: 1.1rem; background: linear-gradient(90deg, rgb(255 255 255 / 0.04), rgb(255 255 255 / 0.09), rgb(255 255 255 / 0.04)); background-size: 200% 100%; animation: pp-sk 1.4s linear infinite; }
@keyframes pp-sk { to { background-position: -200% 0; } }

:global(.panel-shell[data-theme="light"] .pp__card), :global(.panel-shell[data-theme="light"] .pp__panel), :global(.panel-shell[data-theme="light"] .pp__list li) { background: rgb(15 23 42 / 0.035); border-color: rgb(15 23 42 / 0.1); }
:global(.panel-shell[data-theme="light"] .pp__list li) { border-left-color: var(--c); }
:global(.panel-shell[data-theme="light"] .pp__own input), :global(.panel-shell[data-theme="light"] .pp__goals button), :global(.panel-shell[data-theme="light"] .pp__acts button), :global(.panel-shell[data-theme="light"] .pp__bar) { background: rgb(15 23 42 / 0.06); border-color: rgb(15 23 42 / 0.14); }
:global(.panel-shell[data-theme="light"] .pp__sum b), :global(.panel-shell[data-theme="light"] .pp__saved), :global(.panel-shell[data-theme="light"] .pp__new) { color: #059669; }
:global(.panel-shell[data-theme="light"] .pp__sum) { color: #059669; }

@media (max-width: 900px) {
  .pp__grid { grid-template-columns: minmax(0, 1fr); }
  .pp__list li { grid-template-columns: auto auto minmax(0, 1fr) auto; }
  .pp__when { grid-column: 3 / 4; grid-row: 2; justify-items: start; text-align: left; }
  .pp__acts { grid-column: 4; grid-row: 1 / 3; flex-direction: column; }
}
@media (max-width: 520px) {
  .pp__stats { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.6rem; }
  .pp__card { padding: 0.8rem 0.85rem; }
  .pp__card header { font-size: 0.68rem; }
  .pp__card strong { font-size: 1.3rem; }
  .pp__card small { font-size: 0.72rem; }
  .pp__wd { height: 6rem; }
  .pp__tl { --lab: 0rem; }
  .pp__tlaxis { padding-left: 0; }
  .pp__tlrow { grid-template-columns: minmax(0, 1fr); gap: 0.3rem; }
  .pp__tlname { display: flex; align-items: baseline; justify-content: space-between; gap: 0.6rem; }
  .pp__tlname small { flex: none; }
  .pp__list li { grid-template-columns: auto minmax(0, 1fr) auto; gap: 0.6rem; padding: 0.6rem; }
  .pp__num { display: none; }
  .pp__cover { width: 2.6rem; height: 3.5rem; }
  .pp__when { grid-column: 1 / 3; }
  .pp__acts { grid-column: 3; }
  .pp__break span { display: none; }
}
</style>
