<script setup lang="ts">
import { getDocs } from "firebase/firestore";
import { toPng } from "html-to-image";
import store from "~/store/store";
import { useAppLocale } from "~/composables/useAppLocale";
import { usePanelStreak } from "~/composables/usePanelStreak";
import { useUserProfile } from "~/composables/useUserProfile";
import { resolveGameCardImage } from "~/composables/data/handleData";
import { gamesCollection } from "~/utils/channelOwnerGames";
import { getGameTimestampMs } from "~/utils/gameYear";
import { resolveMonthlyGameGoal } from "~/utils/monthlyGoal";
import {
  parseReleaseDate,
  resolveGameReleaseIso,
} from "~/utils/upcomingGames";

const { $firestore } = useNuxtApp();
const _store = store();
const { tx } = useAppLocale();
const { displayName, yearlyGameGoal, avatarSrc } = useUserProfile();
const { streakDays } = usePanelStreak();

const period = ref<"week" | "month">("week");
const loading = ref(true);
const sharing = ref(false);
/** Ekrandaki küçük önizleme */
const previewRef = ref<HTMLElement | null>(null);
/** Dışa aktarım için sabit boy poster (offscreen) */
const exportRef = ref<HTMLElement | null>(null);

const completedInPeriod = ref(0);
const yearDone = ref(0);
const monthDone = ref(0);
const radarSoon = ref(0);
const hoursApprox = ref(0);
const covers = ref<string[]>([]);

const monthlyGoal = computed(() =>
  resolveMonthlyGameGoal(_store.user?.monthlyGameGoal)
);

const yearPct = computed(() => {
  const g = Number(yearlyGameGoal.value) || 1;
  return Math.min(100, Math.round((yearDone.value / g) * 100));
});

const monthPct = computed(() => {
  const g = monthlyGoal.value || 1;
  return Math.min(100, Math.round((monthDone.value / g) * 100));
});

const periodLabel = computed(() =>
  period.value === "week"
    ? tx("panel.summary.weekLabel")
    : tx("panel.summary.monthLabel")
);

const heroCover = computed(() => covers.value[0] || "");

function proxiedCover(url: string) {
  const u = String(url || "").trim();
  if (!u) return "";
  if (u.startsWith("/") || u.startsWith("data:")) return u;
  try {
    const host = new URL(u).hostname;
    if (
      host === "media.rawg.io" ||
      host === "images.igdb.com" ||
      host === "img.igdb.com"
    ) {
      return `/api/img-proxy?url=${encodeURIComponent(u)}`;
    }
  } catch {
    /* ignore */
  }
  return u;
}

const exportCovers = computed(() =>
  covers.value.slice(0, 4).map(proxiedCover).filter(Boolean)
);

function startOfPeriod(kind: "week" | "month") {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  if (kind === "month") {
    d.setDate(1);
    return d;
  }
  const day = d.getDay();
  const diff = day === 0 ? 6 : day - 1;
  d.setDate(d.getDate() - diff);
  return d;
}

async function load() {
  const uid = _store.user?.uid;
  if (!uid || !$firestore) {
    loading.value = false;
    return;
  }
  loading.value = true;
  try {
    const [completed, yearList, radar] = await Promise.all([
      getDocs(gamesCollection($firestore, uid, "completed_games")),
      getDocs(gamesCollection($firestore, uid, "target_2026_games")),
      getDocs(gamesCollection($firestore, uid, "upcoming_games")),
    ]);

    const completedRows = completed.docs.map((d) => d.data());
    yearDone.value = yearList.size;

    const periodStart = startOfPeriod(period.value).getTime();
    const monthStart = startOfPeriod("month").getTime();
    const inPeriod = completedRows.filter((g) => {
      const ms = getGameTimestampMs(g);
      return ms != null && ms >= periodStart;
    });
    completedInPeriod.value = inPeriod.length;
    monthDone.value = completedRows.filter((g) => {
      const ms = getGameTimestampMs(g);
      return ms != null && ms >= monthStart;
    }).length;

    // Period boşsa son bitenlerden kapak al (poster boş kalmasın)
    const coverSource =
      inPeriod.length > 0
        ? inPeriod
        : [...completedRows].sort(
            (a, b) => (getGameTimestampMs(b) ?? 0) - (getGameTimestampMs(a) ?? 0)
          );
    covers.value = coverSource
      .slice(0, 4)
      .map((g) => resolveGameCardImage(g))
      .filter(Boolean);

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const in14 = new Date(today);
    in14.setDate(in14.getDate() + 14);
    radarSoon.value = radar.docs.filter((d) => {
      const iso = resolveGameReleaseIso(d.data());
      if (!iso) return false;
      const t = parseReleaseDate(iso).getTime();
      if (!Number.isFinite(t)) return false;
      return t >= today.getTime() && t <= in14.getTime();
    }).length;

    hoursApprox.value = Math.round(
      inPeriod.reduce((sum, g) => sum + (Number(g.playtime) || 0), 0)
    );
  } finally {
    loading.value = false;
  }
}

watch(
  () => [_store.user?.uid, period.value] as const,
  () => load(),
  { immediate: true }
);

async function shareCard() {
  if (!exportRef.value || sharing.value) return;
  sharing.value = true;
  try {
    let fontEmbedCss = "";
    try {
      const res = await fetch("/api/font-embed-css");
      if (res.ok) fontEmbedCss = await res.text();
    } catch {
      /* optional */
    }

    const dataUrl = await toPng(exportRef.value, {
      cacheBust: true,
      pixelRatio: 2,
      width: 720,
      height: 900,
      backgroundColor: "#05080f",
      style: { transform: "none", left: "0", top: "0" },
      fontEmbedCss: fontEmbedCss || undefined,
    });
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `npmrungame-ozet-${period.value}.png`;
    a.click();
  } catch (e) {
    console.warn("[summary] share failed", e);
    // Fallback: önizlemeyi çek
    if (previewRef.value) {
      try {
        const dataUrl = await toPng(previewRef.value, {
          cacheBust: true,
          pixelRatio: 2,
          backgroundColor: "#05080f",
        });
        const a = document.createElement("a");
        a.href = dataUrl;
        a.download = `npmrungame-ozet-${period.value}.png`;
        a.click();
      } catch (e2) {
        console.warn("[summary] fallback share failed", e2);
      }
    }
  } finally {
    sharing.value = false;
  }
}
</script>

<template>
  <section class="pps">
    <header class="pps__head">
      <div>
        <h3>{{ tx("panel.summary.title") }}</h3>
        <p>{{ tx("panel.summary.lead") }}</p>
      </div>
      <div class="pps__tabs">
        <button
          type="button"
          :class="{ 'pps__tab--on': period === 'week' }"
          @click="period = 'week'"
        >
          {{ tx("panel.summary.week") }}
        </button>
        <button
          type="button"
          :class="{ 'pps__tab--on': period === 'month' }"
          @click="period = 'month'"
        >
          {{ tx("panel.summary.month") }}
        </button>
      </div>
    </header>

    <!-- Sayfa önizleme (poster hissi, responsive) -->
    <div ref="previewRef" class="pps-poster">
      <div class="pps-poster__bg" aria-hidden="true">
        <img v-if="heroCover" :src="heroCover" alt="" />
        <div class="pps-poster__veil" />
        <div class="pps-poster__grain" />
      </div>

      <div class="pps-poster__inner">
        <header class="pps-poster__head">
          <div class="pps-poster__brand-row">
            <img
              src="/media/brand/channel-avatar.jpg"
              alt=""
              class="pps-poster__logo"
            />
            <span>npmrungame</span>
          </div>
          <div class="pps-poster__identity">
            <img
              v-if="avatarSrc"
              :src="avatarSrc"
              alt=""
              class="pps-poster__avatar"
            />
            <div>
              <strong>{{ displayName }}</strong>
              <p>{{ periodLabel }}</p>
            </div>
          </div>
        </header>

        <div v-if="loading" class="pps-poster__loading">…</div>
        <div v-else class="pps-poster__stats">
          <div class="pps-stat">
            <em>{{ completedInPeriod }}</em>
            <span>{{ tx("panel.summary.finished") }}</span>
          </div>
          <div class="pps-stat">
            <em>{{ hoursApprox || "—" }}</em>
            <span>{{ tx("panel.summary.hours") }}</span>
          </div>
          <div class="pps-stat pps-stat--fire">
            <em>{{ streakDays }}</em>
            <span>{{ tx("panel.summary.streak") }}</span>
          </div>
          <div class="pps-stat">
            <em>{{ radarSoon }}</em>
            <span>{{ tx("panel.summary.radarSoon") }}</span>
          </div>
        </div>

        <div class="pps-poster__goals">
          <div>
            <div class="pps-poster__goal-row">
              <span>{{ tx("panel.summary.yearGoal") }}</span>
              <strong>{{ yearDone }}/{{ yearlyGameGoal }}</strong>
            </div>
            <div class="pps-bar">
              <i :style="{ width: `${yearPct}%` }" />
            </div>
          </div>
          <div>
            <div class="pps-poster__goal-row">
              <span>{{ tx("panel.summary.monthGoal") }}</span>
              <strong>{{ monthDone }}/{{ monthlyGoal }}</strong>
            </div>
            <div class="pps-bar">
              <i :style="{ width: `${monthPct}%` }" />
            </div>
          </div>
        </div>

        <div v-if="covers.length" class="pps-poster__stack" aria-hidden="true">
          <img
            v-for="(c, i) in covers.slice(0, 4)"
            :key="i"
            :src="c"
            alt=""
          />
        </div>

        <footer class="pps-poster__foot">
          <span>npmrungame</span>
          <span>{{ tx("panel.summary.shareTag") }}</span>
        </footer>
      </div>
    </div>

    <button
      type="button"
      class="pps__share"
      :disabled="sharing || loading"
      @click="shareCard"
    >
      <v-icon icon="mdi-image-outline" size="18" />
      {{
        sharing ? tx("panel.summary.sharing") : tx("panel.summary.share")
      }}
    </button>

    <!-- Export: sabit 720×900 poster (ekranda gizli) -->
    <div class="pps-export-wrap" aria-hidden="true">
      <div ref="exportRef" class="pps-export">
        <div class="pps-export__bg">
          <img v-if="exportCovers[0] || heroCover" :src="exportCovers[0] || heroCover" alt="" />
          <div class="pps-export__veil" />
        </div>
        <div class="pps-export__content">
          <div class="pps-export__brand">
            <img src="/media/brand/channel-avatar.jpg" alt="" />
            <span>npmrungame</span>
          </div>
          <div class="pps-export__who">
            <img v-if="avatarSrc" :src="avatarSrc" alt="" />
            <div>
              <strong>{{ displayName }}</strong>
              <p>{{ periodLabel }}</p>
            </div>
          </div>

          <div class="pps-export__stats">
            <div>
              <em>{{ completedInPeriod }}</em>
              <span>{{ tx("panel.summary.finished") }}</span>
            </div>
            <div>
              <em>{{ hoursApprox || "—" }}</em>
              <span>{{ tx("panel.summary.hours") }}</span>
            </div>
            <div>
              <em>{{ streakDays }}</em>
              <span>{{ tx("panel.summary.streak") }}</span>
            </div>
            <div>
              <em>{{ radarSoon }}</em>
              <span>{{ tx("panel.summary.radarSoon") }}</span>
            </div>
          </div>

          <div class="pps-export__goals">
            <div>
              <div class="pps-export__goal-lab">
                <span>{{ tx("panel.summary.yearGoal") }}</span>
                <b>{{ yearDone }}/{{ yearlyGameGoal }}</b>
              </div>
              <div class="pps-export__bar">
                <i :style="{ width: `${yearPct}%` }" />
              </div>
            </div>
            <div>
              <div class="pps-export__goal-lab">
                <span>{{ tx("panel.summary.monthGoal") }}</span>
                <b>{{ monthDone }}/{{ monthlyGoal }}</b>
              </div>
              <div class="pps-export__bar">
                <i :style="{ width: `${monthPct}%` }" />
              </div>
            </div>
          </div>

          <div v-if="exportCovers.length" class="pps-export__covers">
            <img
              v-for="(c, i) in exportCovers"
              :key="i"
              :src="c"
              alt=""
            />
          </div>

          <div class="pps-export__foot">
            <span>npmrungame</span>
            <span>{{ tx("panel.summary.shareTag") }}</span>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.pps {
  margin: 0 0 1.25rem;
}

.pps__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.7rem;
}

.pps__head h3 {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 800;
}

.pps__head p {
  margin: 0.2rem 0 0;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.8rem;
}

.pps__tabs {
  display: inline-flex;
  gap: 0.3rem;
  padding: 0.2rem;
  border-radius: 0.75rem;
  background: rgba(255, 255, 255, 0.04);
}

.pps__tabs button {
  border: 0;
  border-radius: 0.55rem;
  padding: 0.35rem 0.7rem;
  background: transparent;
  color: #94a3b8;
  font: inherit;
  font-size: 0.78rem;
  font-weight: 750;
  cursor: pointer;
}

.pps__tab--on {
  background: rgba(105, 240, 174, 0.16) !important;
  color: #b9f6ca !important;
}

/* —— Sayfa poster önizleme —— */
.pps-poster {
  position: relative;
  overflow: hidden;
  border-radius: 1.25rem;
  border: 1px solid rgba(105, 240, 174, 0.28);
  min-height: 22rem;
  color: #f1f5f9;
  isolation: isolate;
}

.pps-poster__bg {
  position: absolute;
  inset: 0;
  z-index: 0;
}

.pps-poster__bg img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transform: scale(1.08);
  filter: saturate(1.15);
}

.pps-poster__veil {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(
      165deg,
      rgb(5 8 15 / 0.55) 0%,
      rgb(5 8 15 / 0.82) 42%,
      rgb(5 8 15 / 0.94) 100%
    ),
    radial-gradient(
      ellipse 70% 55% at 90% 10%,
      rgba(105, 240, 174, 0.22),
      transparent 55%
    );
}

.pps-poster__grain {
  position: absolute;
  inset: 0;
  opacity: 0.07;
  background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
  pointer-events: none;
}

.pps-poster__inner {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding: 1.15rem 1.2rem 1rem;
  min-height: 22rem;
}

.pps-poster__brand-row {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  color: #69f0ae;
  font-size: 0.72rem;
  font-weight: 850;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.pps-poster__logo {
  width: 1.35rem;
  height: 1.35rem;
  border-radius: 0.35rem;
  object-fit: cover;
}

.pps-poster__identity {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-top: 0.85rem;
}

.pps-poster__avatar {
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 999px;
  object-fit: cover;
  border: 2px solid rgba(105, 240, 174, 0.45);
}

.pps-poster__identity strong {
  display: block;
  font-size: 1.35rem;
  font-weight: 900;
  letter-spacing: -0.02em;
  line-height: 1.15;
}

.pps-poster__identity p {
  margin: 0.2rem 0 0;
  color: #cbd5e1;
  font-size: 0.84rem;
  font-weight: 600;
}

.pps-poster__loading {
  color: #94a3b8;
}

.pps-poster__stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.5rem;
}

@media (max-width: 640px) {
  .pps-poster__stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.pps-stat {
  padding: 0.7rem 0.55rem;
  border-radius: 0.85rem;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(8, 12, 22, 0.55);
  backdrop-filter: blur(8px);
}

.pps-stat em {
  display: block;
  font-style: normal;
  font-size: 1.55rem;
  font-weight: 950;
  line-height: 1;
  color: #69f0ae;
  letter-spacing: -0.03em;
}

.pps-stat--fire em {
  color: #ffb74d;
}

.pps-stat span {
  display: block;
  margin-top: 0.35rem;
  color: #94a3b8;
  font-size: 0.68rem;
  font-weight: 700;
}

.pps-poster__goals {
  display: grid;
  gap: 0.65rem;
}

.pps-poster__goal-row {
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.3rem;
  font-size: 0.78rem;
  color: #cbd5e1;
}

.pps-poster__goal-row strong {
  color: #e2e8f0;
}

.pps-bar {
  height: 0.38rem;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.1);
  overflow: hidden;
}

.pps-bar i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #34d399, #69f0ae);
}

.pps-poster__stack {
  display: flex;
  flex-wrap: wrap;
  gap: 0.65rem;
  margin-top: auto;
  padding-top: 0.35rem;
}

.pps-poster__stack img {
  width: 4.75rem;
  height: 6.35rem;
  object-fit: cover;
  border-radius: 0.65rem;
  border: 1px solid rgba(255, 255, 255, 0.14);
  box-shadow: 0 10px 24px rgb(0 0 0 / 0.4);
}

.pps-poster__foot {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
  margin-top: 0.25rem;
  padding-top: 0.75rem;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  color: #64748b;
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.pps__share {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  margin-top: 0.75rem;
  min-height: 2.35rem;
  padding: 0.45rem 0.9rem;
  border-radius: 0.8rem;
  border: 1px solid rgba(105, 240, 174, 0.35);
  background: rgba(105, 240, 174, 0.1);
  color: #b9f6ca;
  font: inherit;
  font-size: 0.84rem;
  font-weight: 750;
  cursor: pointer;
}

.pps__share:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

/* —— Export poster (offscreen, fixed px) —— */
.pps-export-wrap {
  position: fixed;
  left: -10000px;
  top: 0;
  width: 720px;
  height: 900px;
  overflow: hidden;
  pointer-events: none;
}

.pps-export {
  position: relative;
  width: 720px;
  height: 900px;
  overflow: hidden;
  background: #05080f;
  color: #f8fafc;
  font-family: Montserrat, ui-sans-serif, system-ui, sans-serif;
}

.pps-export__bg {
  position: absolute;
  inset: 0;
}

.pps-export__bg img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transform: scale(1.06);
}

.pps-export__veil {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(
      180deg,
      rgb(5 8 15 / 0.35) 0%,
      rgb(5 8 15 / 0.72) 38%,
      rgb(5 8 15 / 0.96) 100%
    ),
    radial-gradient(
      ellipse 80% 50% at 100% 0%,
      rgba(105, 240, 174, 0.28),
      transparent 50%
    );
}

.pps-export__content {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 48px 44px 40px;
  box-sizing: border-box;
}

.pps-export__brand {
  display: flex;
  align-items: center;
  gap: 12px;
  color: #69f0ae;
  font-size: 18px;
  font-weight: 800;
  letter-spacing: 0.18em;
  text-transform: uppercase;
}

.pps-export__brand img {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  object-fit: cover;
}

.pps-export__who {
  display: flex;
  align-items: center;
  gap: 18px;
  margin-top: 36px;
}

.pps-export__who img {
  width: 72px;
  height: 72px;
  border-radius: 999px;
  object-fit: cover;
  border: 3px solid rgba(105, 240, 174, 0.5);
}

.pps-export__who strong {
  display: block;
  font-size: 40px;
  font-weight: 900;
  letter-spacing: -0.03em;
  line-height: 1.05;
}

.pps-export__who p {
  margin: 8px 0 0;
  color: #cbd5e1;
  font-size: 20px;
  font-weight: 600;
}

.pps-export__stats {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
  margin-top: 40px;
}

.pps-export__stats div {
  padding: 22px 18px;
  border-radius: 22px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(8, 12, 22, 0.58);
}

.pps-export__stats em {
  display: block;
  font-style: normal;
  font-size: 48px;
  font-weight: 950;
  line-height: 1;
  color: #69f0ae;
  letter-spacing: -0.04em;
}

.pps-export__stats span {
  display: block;
  margin-top: 10px;
  color: #94a3b8;
  font-size: 15px;
  font-weight: 700;
}

.pps-export__goals {
  display: grid;
  gap: 18px;
  margin-top: 28px;
}

.pps-export__goal-lab {
  display: flex;
  justify-content: space-between;
  margin-bottom: 8px;
  color: #cbd5e1;
  font-size: 16px;
  font-weight: 650;
}

.pps-export__goal-lab b {
  color: #f1f5f9;
  font-weight: 850;
}

.pps-export__bar {
  height: 10px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
  overflow: hidden;
}

.pps-export__bar i {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, #34d399, #69f0ae);
}

.pps-export__covers {
  display: flex;
  gap: 14px;
  margin-top: auto;
  padding-top: 28px;
}

.pps-export__covers img {
  width: 128px;
  height: 172px;
  object-fit: cover;
  border-radius: 16px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  box-shadow: 0 14px 32px rgb(0 0 0 / 0.45);
}

.pps-export__foot {
  display: flex;
  justify-content: space-between;
  margin-top: 28px;
  padding-top: 18px;
  border-top: 1px solid rgba(255, 255, 255, 0.1);
  color: #64748b;
  font-size: 14px;
  font-weight: 750;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
</style>
