<script setup lang="ts">
import { toPng } from "html-to-image";
import PanelEmptyState from "~/components/panel/PanelEmptyState.vue";
import PlatformCardSkeleton from "~/components/panel/PlatformCardSkeleton.vue";
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import PlatformHeroArt from "~/components/panel/PlatformHeroArt.vue";
import PlatformHeroSkeleton from "~/components/panel/PlatformHeroSkeleton.vue";
import PanelPlayerTradingCard from "~/components/panel/PanelPlayerTradingCard.vue";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useXboxAuth } from "~/composables/platforms/useXboxAuth";
import {
  calendarYearBounds,
  xboxYearTouch,
} from "~/utils/platforms/platformYearTouch";
import { persistPlayerCardScore } from "~/utils/ranking/playerCardScore";
import { scorePsnYear } from "~/utils/platforms/psnYearScore";
import { persistXboxPublicShowcase } from "~/utils/platforms/xboxPublicShowcase";

definePageMeta({
  layout: "panel",
  ssr: false,
  middleware: "auth",
});

const { tx, locale } = useAppLocale();
const { $db } = useNuxtApp();
const { user, linked, authBody, persistRefreshed } = useXboxAuth();

useSeoMeta({
  title: () => `${tx("panel.xbox.title")} | npmrungame`,
  robots: "noindex, nofollow",
});

type TitleRow = {
  titleId: string;
  name: string;
  displayImage: string | null;
  type: string | null;
  devices: string[];
  lastPlayed: string | null;
  minutesPlayed: number | null;
  achievement: {
    currentGamerscore: number;
    totalGamerscore: number;
    progressPercentage: number;
  } | null;
};

function formatHours(minutes: number | null | undefined) {
  if (minutes == null || !Number.isFinite(minutes) || minutes <= 0) return "";
  const h = minutes / 60;
  if (h < 1)
    return tx("panel.xbox.minutesShort").replace(
      "{m}",
      String(Math.round(minutes))
    );
  const rounded = h >= 100 ? Math.round(h) : Math.round(h * 10) / 10;
  return tx("panel.xbox.hoursShort").replace("{h}", String(rounded));
}

function gameHref(t: TitleRow) {
  const q = new URLSearchParams();
  if (t.name) q.set("name", t.name);
  if (t.displayImage) q.set("img", t.displayImage);
  const qs = q.toString();
  return `/dashboard/platforms/xbox/games/${encodeURIComponent(t.titleId)}${
    qs ? `?${qs}` : ""
  }`;
}

const loading = ref(false);
/** Cihaz çipi: platform ikonu + kısa ad (PC, Series X|S, One…) */
function deviceChip(d: string) {
  const k = String(d || "").toLowerCase();
  if (k === "pc" || k === "win32") return { icon: "mdi-microsoft-windows", label: "PC" };
  if (k === "xboxseries") return { icon: "mdi-microsoft-xbox", label: "Series X|S" };
  if (k === "xboxone") return { icon: "mdi-microsoft-xbox", label: "One" };
  if (k === "xbox360") return { icon: "mdi-microsoft-xbox", label: "360" };
  if (k === "mobile" || k === "ios" || k === "android") return { icon: "mdi-cellphone", label: tx("panel.xbox.mobile") };
  return { icon: "mdi-gamepad-variant-outline", label: d };
}
/** İlk yükleme bitene kadar banner iskeleti (eski düz kart görünmesin) */
const firstLoad = ref(true);
const heroSkel = computed(() => linked.value && !titles.value.length && (firstLoad.value || loading.value));
const errorMsg = ref("");
const titles = ref<TitleRow[]>([]);
const search = ref("");

const gamertag = computed(() =>
  String(user.value?.xboxGamertag || "").trim()
);
const gamerpic = computed(() =>
  String(user.value?.xboxGamerpic || "").trim()
);
const gamerscore = computed(() => {
  const n = Number(user.value?.xboxGamerscore);
  return Number.isFinite(n) ? n : null;
});

function connectXbox() {
  const uid = String(user.value?.uid || "").trim();
  if (!uid) return;
  window.location.href = `/api/xbox/oauth/start?uid=${encodeURIComponent(uid)}`;
}

function formatScore(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return "—";
  return n.toLocaleString(locale.value === "en" ? "en-US" : "tr-TR");
}

function formatDate(raw: string | null) {
  if (!raw) return "";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(locale.value === "en" ? "en-US" : "tr-TR", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

const filtered = computed(() => {
  const q = search.value.trim().toLocaleLowerCase("tr");
  const rows = [...titles.value];
  rows.sort((a, b) => {
    const ta = a.lastPlayed ? Date.parse(a.lastPlayed) : 0;
    const tb = b.lastPlayed ? Date.parse(b.lastPlayed) : 0;
    return tb - ta;
  });
  if (!q) return rows;
  return rows.filter((t) => t.name.toLocaleLowerCase("tr").includes(q));
});

const totalMinutes = computed(() =>
  titles.value.reduce(
    (sum, t) =>
      sum + (t.minutesPlayed != null && t.minutesPlayed > 0 ? t.minutesPlayed : 0),
    0
  )
);

const totalHoursLabel = computed(() => formatHours(totalMinutes.value || null));

const lifetimeHours = computed(() => Math.round(totalMinutes.value / 60));

const hoursCoverage = computed(() => {
  const withHours = titles.value.filter(
    (t) => t.minutesPlayed != null && t.minutesPlayed > 0
  ).length;
  return { withHours, total: titles.value.length };
});

/** Üst kartın arka planı: en son oynanan oyun */
const lastPlayed = computed(() =>
  [...titles.value].sort((a, b) => Date.parse(b.lastPlayed || "") - Date.parse(a.lastPlayed || "") || 0)[0] || null
);

const bannerCover = computed(
  () => String(filtered.value[0]?.displayImage || "").trim() || gamerpic.value
);

async function loadTitles() {
  if (!linked.value) return;
  const body = authBody();
  if (!body.accessToken) {
    errorMsg.value = tx("panel.xbox.needReconnect");
    firstLoad.value = false;
    return;
  }

  loading.value = true;
  errorMsg.value = "";
  try {
    const res = await $fetch<{
      titles?: TitleRow[];
      refreshed?: {
        accessToken: string;
        refreshToken: string | null;
        expiresAt: number;
      } | null;
    }>("/api/xbox/titles", {
      method: "POST",
      body,
    });
    titles.value = res.titles || [];
    await persistRefreshed(res.refreshed || null);
    const uid = String(user.value?.uid || "").trim();
    if ($db && uid && titles.value.length) {
      void persistXboxPublicShowcase($db, uid, titles.value).catch(
        () => undefined
      );
    }
  } catch (err: any) {
    errorMsg.value =
      err?.data?.message || err?.message || tx("panel.xbox.loadFail");
  } finally {
    loading.value = false;
    firstLoad.value = false;
  }
}

/* ── Oyuncu kartı ── */
const cardYear = computed(() => new Date().getFullYear());
const yearPlay = computed(() => xboxYearTouch(titles.value, cardYear.value));
const cardBuilding = ref(false);
const cardScanProgress = ref("");
const cardExportRef = ref<HTMLElement | null>(null);
const cardCoverDataUrl = ref("");
const cardAvatarDataUrl = ref("");
const cardXboxAch = ref({ unlocked: 0, perfect: 0, yearGs: 0 });

const yearScore = computed(() =>
  scorePsnYear({
    yearHours: yearPlay.value.hoursApprox,
    gamesTouched: yearPlay.value.gamesTouched,
    trophies: {
      bronze: cardXboxAch.value.unlocked,
      silver: 0,
      gold: Math.min(
        40,
        Math.round(cardXboxAch.value.yearGs / 50)
      ),
      platinum: cardXboxAch.value.perfect,
    },
  })
);

const yearScoreGradeLabel = computed(() => {
  const g = yearScore.value.grade;
  if (g === "S") return tx("panel.psn.cardGradeS");
  if (g === "A") return tx("panel.psn.cardGradeA");
  if (g === "B") return tx("panel.psn.cardGradeB");
  if (g === "C") return tx("panel.psn.cardGradeC");
  return tx("panel.psn.cardGradeD");
});

const cardTradingStats = computed(() => [
  {
    code: "HRS",
    value: lifetimeHours.value,
  },
  {
    code: "YRH",
    value: yearPlay.value.hoursApprox,
  },
  {
    code: "ACH",
    value: cardXboxAch.value.unlocked,
  },
  {
    code: "GS",
    value: gamerscore.value ?? 0,
  },
  {
    code: "GMS",
    value: yearPlay.value.gamesTouched,
  },
  {
    code: "LIB",
    value: titles.value.length,
  },
]);

async function remoteToDataUrl(url: string) {
  const u = String(url || "").trim();
  if (!u) return "";
  if (u.startsWith("data:") || u.startsWith("/media/")) return u;
  const proxy = `/api/img-proxy?url=${encodeURIComponent(u)}`;
  try {
    const res = await fetch(proxy);
    if (!res.ok) return "";
    const blob = await res.blob();
    return await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => resolve("");
      reader.readAsDataURL(blob);
    });
  } catch {
    return "";
  }
}

function waitImg(el: HTMLImageElement | null) {
  if (!el) return Promise.resolve();
  if (el.complete && el.naturalWidth) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const done = () => resolve();
    el.addEventListener("load", done, { once: true });
    el.addEventListener("error", done, { once: true });
    setTimeout(done, 2500);
  });
}

async function scanXboxYearAchievements() {
  cardXboxAch.value = { unlocked: 0, perfect: 0, yearGs: 0 };
  const { startMs, endMs } = calendarYearBounds(cardYear.value);
  const candidates = [...titles.value]
    .filter((t) => {
      if (!t.lastPlayed) return false;
      const ms = Date.parse(t.lastPlayed);
      return Number.isFinite(ms) && ms >= startMs && ms < endMs;
    })
    .sort(
      (a, b) =>
        (Number(b.minutesPlayed) || 0) - (Number(a.minutesPlayed) || 0)
    )
    .slice(0, 28);

  if (!candidates.length) return;

  let unlocked = 0;
  let perfect = 0;
  let yearGs = 0;
  let done = 0;
  const total = candidates.length;
  const queue = [...candidates];
  const concurrency = 3;

  async function worker() {
    while (queue.length) {
      const title = queue.shift();
      if (!title) return;
      try {
        const res = await $fetch<{
          success?: boolean;
          unlocked?: number;
          total?: number;
          achievements?: Array<{
            unlocked?: boolean;
            unlockedAt?: string | null;
            gamerscore?: number;
          }>;
          refreshed?: {
            accessToken: string;
            refreshToken: string | null;
            expiresAt: number;
          } | null;
        }>("/api/xbox/achievements", {
          method: "POST",
          body: { ...authBody(), titleId: title.titleId },
        });
        await persistRefreshed(res.refreshed || null);
        let yearUnlocks = 0;
        let yearScorePts = 0;
        for (const a of res.achievements || []) {
          if (!a.unlocked || !a.unlockedAt) continue;
          const ms = Date.parse(a.unlockedAt);
          if (!Number.isFinite(ms) || ms < startMs || ms >= endMs) continue;
          yearUnlocks += 1;
          yearScorePts += Number(a.gamerscore) || 0;
        }
        unlocked += yearUnlocks;
        yearGs += yearScorePts;
        const pct = Number(title.achievement?.progressPercentage || 0);
        const tot = Number(title.achievement?.totalGamerscore || 0);
        if (pct >= 100 && tot > 0) perfect += 1;
      } catch {
        /* tek başlık hatası kartı bozmasın */
      } finally {
        done += 1;
        cardScanProgress.value = `${done}/${total}`;
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, total) }, () => worker())
  );
  cardXboxAch.value = { unlocked, perfect, yearGs };
}

type PlayerCardShareMode = "download" | "x" | "whatsapp" | "instagram";

function xboxCardFileName() {
  const slug = String(gamertag.value || "player")
    .replace(/[^\w\-]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return `npmrungame-xbox-${cardYear.value}-${slug || "player"}.png`;
}

function downloadPlayerCardPng(dataUrl: string) {
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = xboxCardFileName();
  a.click();
}

async function deliverPlayerCard(
  dataUrl: string,
  mode: PlayerCardShareMode
) {
  const shareText = tx("panel.xbox.cardShareText").replace(
    "{y}",
    String(cardYear.value)
  );
  const site = "https://npmrungame.com";

  if (mode === "download") {
    downloadPlayerCardPng(dataUrl);
    return;
  }

  try {
    const blob = await (await fetch(dataUrl)).blob();
    const file = new File([blob], xboxCardFileName(), { type: "image/png" });
    const canFiles =
      typeof navigator !== "undefined" &&
      typeof navigator.canShare === "function" &&
      navigator.canShare({ files: [file] });
    if (
      canFiles &&
      (mode === "whatsapp" || mode === "instagram") &&
      typeof navigator.share === "function"
    ) {
      await navigator.share({
        files: [file],
        text: shareText,
        title: "npmrungame",
      });
      return;
    }
  } catch {
    /* fall through */
  }

  downloadPlayerCardPng(dataUrl);

  if (mode === "x") {
    const q = new URLSearchParams({ text: shareText, url: site });
    window.open(
      `https://twitter.com/intent/tweet?${q.toString()}`,
      "_blank",
      "noopener,noreferrer"
    );
    return;
  }
  if (mode === "whatsapp") {
    const q = new URLSearchParams({ text: `${shareText}\n${site}` });
    window.open(`https://wa.me/?${q.toString()}`, "_blank", "noopener,noreferrer");
    return;
  }
  if (mode === "instagram") {
    window.open("https://www.instagram.com/", "_blank", "noopener,noreferrer");
  }
}

async function buildPlayerCard(mode: PlayerCardShareMode = "download") {
  if (cardBuilding.value || !linked.value) return;
  cardBuilding.value = true;
  cardScanProgress.value = "";
  cardCoverDataUrl.value = "";
  cardAvatarDataUrl.value = "";
  cardXboxAch.value = { unlocked: 0, perfect: 0, yearGs: 0 };
  try {
    if (!titles.value.length) await loadTitles();
    await scanXboxYearAchievements();
    cardScanProgress.value = tx("panel.xbox.cardBuilding");
    const [cover, avatar] = await Promise.all([
      remoteToDataUrl(bannerCover.value),
      remoteToDataUrl(gamerpic.value),
    ]);
    cardCoverDataUrl.value = cover;
    cardAvatarDataUrl.value = avatar || cover || "";
    await nextTick();
    const root = cardExportRef.value;
    if (!root) return;
    const imgs = Array.from(root.querySelectorAll("img"));
    await Promise.all(imgs.map((img) => waitImg(img)));
    await new Promise((r) => setTimeout(r, 60));

    const rect = root.getBoundingClientRect();
    const exportH = Math.max(760, Math.ceil(rect.height));
    const dataUrl = await toPng(root, {
      cacheBust: true,
      pixelRatio: 2,
      width: 540,
      height: exportH,
      backgroundColor: "#071018",
      style: { transform: "none", left: "0", top: "0" },
      skipFonts: true,
      filter: (node) => {
        if (!(node instanceof HTMLElement)) return true;
        return node.tagName !== "LINK";
      },
    });
    const uid = String(user.value?.uid || "").trim();
    if (uid && $db) {
      await persistPlayerCardScore($db as any, uid, {
        score: yearScore.value.score,
        grade: yearScore.value.grade,
        year: cardYear.value,
        source: "xbox",
      });
    }
    await deliverPlayerCard(dataUrl, mode);
  } catch (e) {
    console.warn("[xbox] player card failed", e);
  } finally {
    cardBuilding.value = false;
    cardScanProgress.value = "";
    cardCoverDataUrl.value = "";
    cardAvatarDataUrl.value = "";
  }
}

watch(
  linked,
  (ok) => {
    if (ok) loadTitles();
  },
  { immediate: true }
);
</script>

<template>
  <div class="xb-hub">
    <template v-if="!(linked && (lastPlayed || heroSkel))">
      <PanelPageTitle :text="tx('panel.xbox.title')" />
      <p class="xb-sub">{{ tx("panel.xbox.subtitle") }}</p>
    </template>
    <h1 v-else class="sr-only">{{ tx("panel.xbox.title") }}</h1>

    <PanelEmptyState
      v-if="!linked"
      icon="mdi-microsoft-xbox"
      :title="tx('panel.xbox.connectTitle')"
      :description="tx('panel.xbox.connectBody')"
      :primary-action-text="tx('panel.xbox.connectCta')"
      primary-action-icon="mdi-microsoft-xbox"
      @primary-action="connectXbox"
    />

    <template v-else>
      <PlatformHeroSkeleton v-if="heroSkel" />
      <header v-else class="xb-hero" :class="{ 'xb-hero--art k-dark': lastPlayed }">
        <PlatformHeroArt :game="lastPlayed?.name" :fallback="lastPlayed?.displayImage" tint="#3cdb3c" logo="mdi-microsoft-xbox" fade />
        <div class="xb-hero__identity">
          <img
            v-if="gamerpic"
            :src="gamerpic"
            alt=""
            class="xb-hero__av"
            referrerpolicy="no-referrer"
          />
          <div
            v-else
            class="xb-hero__av xb-hero__av--fallback"
            aria-hidden="true"
          >
            {{ (gamertag || "X").charAt(0).toUpperCase() }}
          </div>
          <div>
            <h2 class="xb-hero__name">{{ gamertag || "Xbox" }}</h2>
            <p class="xb-hero__meta">
              <span>{{ tx("panel.xbox.gamerscore") }}</span>
              <strong>{{ formatScore(gamerscore) }}</strong>
              <span class="xb-hero__dot" aria-hidden="true">·</span>
              <span>{{ titles.length }} {{ tx("panel.xbox.games") }}</span>
              <template v-if="totalHoursLabel">
                <span class="xb-hero__dot" aria-hidden="true">·</span>
                <strong>{{ totalHoursLabel }}</strong>
              </template>
            </p>
            <p
              v-if="hoursCoverage.total && hoursCoverage.withHours < hoursCoverage.total"
              class="xb-hero__note"
            >
              {{
                tx("panel.xbox.hoursPartial")
                  .replace("{n}", String(hoursCoverage.withHours))
                  .replace("{t}", String(hoursCoverage.total))
              }}
            </p>
          </div>
        </div>
        <div class="xb-hero__actions">
          <button
            type="button"
            class="xb-btn xb-btn--ghost"
            :disabled="loading || cardBuilding"
            @click="loadTitles"
          >
            <v-icon icon="mdi-refresh" size="18" :class="{ 'xb-spin': loading }" />
            {{ tx("panel.xbox.refresh") }}
          </button>
        </div>
      </header>

      <p v-if="errorMsg" class="xb-error">{{ errorMsg }}</p>

      <div class="xb-toolbar">
        <label class="xb-search">
          <v-icon icon="mdi-magnify" size="18" />
          <input
            v-model="search"
            type="search"
            :placeholder="tx('panel.xbox.search')"
          />
        </label>
      </div>

      <PlatformCardSkeleton
        v-if="loading"
        variant="xbox"
        :count="12"
      />

      <p v-else-if="!filtered.length" class="xb-empty">
        {{ tx("panel.xbox.empty") }}
      </p>

      <ul v-else class="xb-grid">
        <li v-for="t in filtered" :key="t.titleId">
          <NuxtLink :to="gameHref(t)" class="xb-card">
            <div class="xb-card__media">
              <img
                v-if="t.displayImage"
                :src="t.displayImage"
                :alt="t.name"
                loading="lazy"
                referrerpolicy="no-referrer"
              />
              <div v-else class="xb-card__ph" aria-hidden="true">
                <v-icon icon="mdi-microsoft-xbox" size="28" />
              </div>
            </div>
            <div class="xb-card__body">
              <strong class="xb-card__title">{{ t.name }}</strong>
              <div
                v-if="formatHours(t.minutesPlayed) || t.lastPlayed"
                class="xb-card__chips"
              >
                <span v-if="formatHours(t.minutesPlayed)" class="xb-chip xb-chip--time">
                  <v-icon icon="mdi-clock-outline" size="13" />
                  {{ formatHours(t.minutesPlayed) }}
                </span>
                <span
                  v-if="t.lastPlayed"
                  class="xb-chip xb-chip--played"
                  :title="`${tx('panel.xbox.lastPlayed')} ${formatDate(t.lastPlayed)}`"
                >
                  <v-icon icon="mdi-calendar-clock" size="13" />
                  <span class="sr-only">{{ tx("panel.xbox.lastPlayed") }}</span>
                  <span class="xb-chip__txt">{{ formatDate(t.lastPlayed) }}</span>
                </span>
              </div>
              <div v-if="t.achievement" class="xb-card__ach">
                <div class="xb-card__bar">
                  <span
                    :style="{
                      width: `${Math.min(
                        100,
                        Math.max(0, t.achievement.progressPercentage)
                      )}%`,
                    }"
                  />
                </div>
                <span>
                  {{
                    tx("panel.xbox.cardProgress")
                      .replace("{cur}", String(t.achievement.currentGamerscore))
                      .replace("{tot}", String(t.achievement.totalGamerscore))
                      .replace(
                        "{pct}",
                        String(Math.round(t.achievement.progressPercentage))
                      )
                  }}
                </span>
              </div>
              <div v-if="t.devices?.length" class="xb-card__devices">
                <span v-for="d in t.devices.slice(0, 3)" :key="d" :title="d">
                  <v-icon :icon="deviceChip(d).icon" size="12" />
                  {{ deviceChip(d).label }}
                </span>
              </div>
            </div>
          </NuxtLink>
        </li>
      </ul>
    </template>
  </div>
</template>

<style scoped>
/* Kart dar olsa da çipler taşmasın */
.xb-card__chips {
  min-width: 0;
}
.xb-card__chips .xb-chip {
  max-width: 100%;
  min-width: 0;
}
.xb-chip__txt {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.xb-hub {
  max-width: max(1100px * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 0.5rem 0 2rem;
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
}

.xb-sub {
  margin: -0.35rem 0 0;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.92rem;
  line-height: 1.45;
}

.xb-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 2.4rem;
  padding: 0.45rem 0.95rem;
  border-radius: 0.7rem;
  border: 1px solid rgb(var(--ink) / 0.14);
  background: transparent;
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
  font-size: 0.85rem;
  font-weight: 700;
  text-decoration: none;
  cursor: pointer;
}

.xb-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.xb-btn--primary {
  border-color: transparent;
  background: #107c10;
  color: #fff;
}

.xb-btn--ghost:hover:not(:disabled) {
  border-color: rgb(16 124 16 / 0.45);
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
}

.xb-hero {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 1rem 1.15rem;
  border-radius: 1rem;
  border: 1px solid rgb(16 124 16 / 0.28);
  background:
    linear-gradient(135deg, rgb(16 124 16 / 0.18), transparent 55%),
    color-mix(in srgb, rgb(12 18 28 / 0.85) var(--dk), rgb(255 255 255 / 0.85));
}

/* Büyük banner: çerçevesiz, alt kenarı sayfaya karışır; bilgiler altta */
.xb-hero--art {
  position: relative;
  overflow: hidden;
  align-items: flex-end;
  min-height: clamp(15rem, 30vw, 21rem);
  margin-bottom: -0.5rem;
  padding: 1.4rem 1.5rem 3.2rem;
  border: 0;
  border-radius: 1.25rem 1.25rem 0 0;
  background: transparent;
}
.xb-hero--art .xb-hero__name {
  font-size: clamp(1.5rem, 3vw, 2.1rem);
  text-shadow: 0 2px 14px rgb(0 0 0 / 0.6);
}
.xb-hero--art .xb-hero__av {
  width: 4.5rem;
  height: 4.5rem;
  box-shadow: 0 8px 28px rgb(0 0 0 / 0.55);
}
@media (max-width: 640px) {
  .xb-hero--art {
    min-height: 14rem;
    padding: 1rem 1rem 1.8rem;
  }
}
.xb-hero--art > :not(.pha) {
  position: relative;
  z-index: 1;
}
.xb-hero__identity {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  min-width: 0;
}

.xb-hero__av {
  width: 3.5rem;
  height: 3.5rem;
  border-radius: 0.85rem;
  object-fit: cover;
  border: 1px solid rgb(var(--ink) / 0.16);
}

.xb-hero__av--fallback {
  display: grid;
  place-items: center;
  background: rgb(16 124 16 / 0.28);
  color: color-mix(in oklab, #c8f7c8 var(--ck), #386f3b);
  font-weight: 800;
  font-size: 1.25rem;
}

.xb-hero__name {
  margin: 0;
  font-size: 1.2rem;
  font-weight: 800;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
}

.xb-hero__meta {
  margin: 0.2rem 0 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.82rem;
}

.xb-hero__meta strong {
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
}

.xb-hero__dot {
  opacity: 0.55;
}

.xb-hero__note {
  margin: 0.35rem 0 0;
  font-size: 0.72rem;
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
  line-height: 1.35;
}

.xb-hero__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.xb-share-btn {
  position: relative;
  isolation: isolate;
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 0.7rem;
  min-height: 3.05rem;
  padding: 0.45rem 0.85rem 0.45rem 0.5rem;
  border: 1px solid rgba(16, 124, 16, 0.5);
  border-radius: 1rem;
  background:
    linear-gradient(
      135deg,
      rgba(16, 124, 16, 0.3),
      rgba(61, 220, 132, 0.1) 55%,
      color-mix(in srgb, rgba(7, 16, 28, 0.95) var(--dk), rgb(255 255 255 / 0.95))
    ),
    color-mix(in srgb, #071018 var(--dk), #fff);
  color: color-mix(in oklab, #e8ffe8 var(--tn), #0f172a);
  box-shadow:
    0 0 0 1px rgba(16, 124, 16, 0.1) inset,
    0 12px 28px rgb(0 0 0 / calc(0.28 * var(--sh)));
  cursor: pointer;
  overflow: hidden;
  transition:
    border-color 0.2s ease,
    transform 0.2s ease,
    box-shadow 0.2s ease;
}

.xb-share-btn:hover:not(:disabled) {
  border-color: rgba(61, 220, 132, 0.7);
  transform: translateY(-1px);
  box-shadow:
    0 0 0 1px rgba(16, 124, 16, 0.16) inset,
    0 16px 34px rgb(0 0 0 / calc(0.34 * var(--sh))),
    0 0 28px rgba(16, 124, 16, 0.22);
}

.xb-share-btn:disabled {
  opacity: 0.7;
  cursor: not-allowed;
}

.xb-share-btn__glow {
  position: absolute;
  inset: -40% -20% auto;
  height: 70%;
  background: radial-gradient(
    ellipse at center,
    rgba(61, 220, 132, 0.28),
    transparent 70%
  );
  pointer-events: none;
  z-index: 0;
  animation: xb-share-glow 3.2s ease-in-out infinite;
}

.xb-share-btn__icon {
  position: relative;
  z-index: 1;
  display: inline-grid;
  place-items: center;
  width: 2.15rem;
  height: 2.15rem;
  border-radius: 0.75rem;
  background: linear-gradient(160deg, #3ddc84, #1faa3a 55%, #107c10);
  color: #031018;
  box-shadow: 0 6px 16px rgba(16, 124, 16, 0.4);
}

.xb-share-btn__copy {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.05rem;
  min-width: 0;
  text-align: left;
}

.xb-share-btn__copy small {
  font-size: 0.62rem;
  font-weight: 800;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: color-mix(in oklab, rgba(154, 230, 154, 0.85) var(--tk), rgb(11 18 32 / 1));
}

.xb-share-btn__copy strong {
  font-size: 0.86rem;
  font-weight: 800;
  letter-spacing: -0.01em;
  line-height: 1.15;
  white-space: nowrap;
}

.xb-share-btn__chev {
  position: relative;
  z-index: 1;
  color: color-mix(in oklab, rgba(154, 230, 154, 0.9) var(--tk), rgb(11 18 32 / 1));
}

.xb-share-menu {
  margin-top: 0.15rem;
  padding: 0.35rem !important;
  border: 1px solid rgba(16, 124, 16, 0.25) !important;
  border-radius: 0.95rem !important;
  background:
    linear-gradient(180deg, rgba(16, 124, 16, 0.12), transparent 40%),
    color-mix(in srgb, #071018 var(--dk), #fff) !important;
  box-shadow: 0 18px 40px rgb(0 0 0 / calc(0.45 * var(--sh))) !important;
}

.xb-share-item {
  border-radius: 0.7rem !important;
  min-height: 2.55rem !important;
}

.xb-share-item :deep(.v-list-item-title) {
  font-size: 0.86rem;
  font-weight: 700;
}

.xb-share-ico {
  display: inline-grid;
  place-items: center;
  width: 1.85rem;
  height: 1.85rem;
  margin-inline-end: 0.55rem;
  border-radius: 0.55rem;
  color: color-mix(in oklab, #e8ffe8 var(--tn), #0f172a);
}

.xb-share-ico--dl {
  background: rgba(16, 124, 16, 0.22);
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
}

.xb-share-ico--x {
  background: rgba(148, 163, 184, 0.18);
  color: color-mix(in oklab, #e2e8f0 var(--tn), #0f172a);
}

.xb-share-ico--wa {
  background: rgba(37, 211, 102, 0.18);
  color: color-mix(in oklab, #25d366 var(--ck), #027433);
}

.xb-share-ico--ig {
  background: rgba(225, 48, 108, 0.18);
  color: color-mix(in oklab, #f77737 var(--ck), #9e3f02);
}

@keyframes xb-share-glow {
  0%,
  100% {
    opacity: 0.55;
    transform: translateY(0);
  }
  50% {
    opacity: 1;
    transform: translateY(4px);
  }
}

.xb-card-export-wrap {
  position: fixed;
  left: -10000px;
  top: 0;
  width: 540px;
  pointer-events: none;
  opacity: 1;
}

.xb-error {
  margin: 0;
  color: color-mix(in oklab, #ff8a80 var(--ck), #aa2a29);
  font-size: 0.88rem;
}

.xb-toolbar {
  display: flex;
}

.xb-search {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  width: min(100%, 22rem);
  padding: 0.45rem 0.75rem;
  border-radius: 0.75rem;
  border: 1px solid rgb(var(--ink) / 0.12);
  background: rgb(var(--ink) / 0.04);
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}

.xb-search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  font-size: 0.9rem;
}

.xb-spin {
  animation: xb-spin 0.9s linear infinite;
}
@keyframes xb-spin {
  to {
    transform: rotate(360deg);
  }
}

.xb-loading,
.xb-empty {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  margin: 0;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.9rem;
}

.xb-grid {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(11.5rem, 1fr));
  gap: 0.85rem;
}

.xb-card {
  display: flex;
  flex-direction: column;
  height: 100%;
  border-radius: 0.9rem;
  border: 1px solid rgb(var(--ink) / 0.1);
  background: color-mix(in srgb, rgb(10 14 22 / 0.72) var(--dk), rgb(255 255 255 / 0.72));
  overflow: hidden;
  text-decoration: none;
  color: inherit;
  transition: border-color 0.15s ease, transform 0.15s ease;
}

.xb-card:hover {
  border-color: rgb(16 124 16 / 0.45);
  transform: translateY(-1px);
}

.xb-card__media {
  aspect-ratio: 1 / 1;
  background: rgb(var(--ink) / 0.04);
}

.xb-card__media img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.xb-card__ph {
  height: 100%;
  display: grid;
  place-items: center;
  color: color-mix(in oklab, #4b7a4b var(--ck), #386f39);
}

.xb-card__body {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0.7rem 0.75rem 0.85rem;
}

.xb-card__title {
  font-size: 0.86rem;
  line-height: 1.25;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.xb-card__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}

.xb-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.22rem;
  max-width: 100%;
  padding: 0.18rem 0.45rem 0.18rem 0.32rem;
  border-radius: 999px;
  border: 1px solid rgb(16 124 16 / 0.32);
  background: rgb(16 124 16 / 0.12);
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
  font-size: 0.68rem;
  font-weight: 750;
  line-height: 1.2;
  white-space: nowrap;
}

.xb-chip--played {
  border-color: rgb(148 163 184 / 0.28);
  background: rgb(148 163 184 / 0.1);
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
}

.xb-card__ach {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  font-size: 0.7rem;
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
}

.xb-card__bar {
  height: 0.28rem;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.08);
  overflow: hidden;
}

.xb-card__bar > span {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, #107c10, #3ddc84);
}

.xb-card__devices {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
}

.xb-card__devices span {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  font-size: 0.66rem;
  font-weight: 650;
  padding: 0.14rem 0.45rem 0.14rem 0.35rem;
  border-radius: 999px;
  border: 1px solid rgb(var(--ink) / 0.1);
  background: rgb(var(--ink) / 0.05);
  color: color-mix(in oklab, #cbd5e1 var(--tn), #334155);
}
</style>
