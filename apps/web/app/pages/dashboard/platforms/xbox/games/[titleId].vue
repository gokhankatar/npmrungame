<script setup lang="ts">
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import PlatformHeroArt from "~/components/panel/PlatformHeroArt.vue";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useXboxAuth } from "~/composables/platforms/useXboxAuth";

definePageMeta({
  layout: "panel",
  ssr: false,
  middleware: "auth",
});

const route = useRoute();
const { tx, locale } = useAppLocale();
const { linked, authBody, persistRefreshed } = useXboxAuth();

const titleId = computed(() => String(route.params.titleId || "").trim());
const gameName = computed(() =>
  String(route.query.name || "").trim() || titleId.value
);
const cover = computed(() => String(route.query.img || "").trim());

type AchRow = {
  id: string;
  name: string;
  description: string;
  lockedDescription: string;
  isSecret: boolean;
  unlocked: boolean;
  unlockedAt: string | null;
  gamerscore: number;
  rarityPercent: number | null;
  iconUrl: string | null;
};

const loading = ref(true);
const errorMsg = ref("");
const staleHint = ref(false);
const coverBroken = ref(false);
const filter = ref<"all" | "earned" | "locked">("all");
const achSearch = ref("");
const achievements = ref<AchRow[]>([]);
const unlocked = ref(0);
const total = ref(0);
/** Xbox CDN ERR_NETWORK_CHANGED / broken img → glyph */
const iconFailed = reactive<Record<string, boolean>>({});

useSeoMeta({
  title: () => `${gameName.value} · Xbox | npmrungame`,
  robots: "noindex, nofollow",
});

const pct = computed(() =>
  total.value > 0 ? Math.round((unlocked.value / total.value) * 100) : 0
);

const earnedGs = computed(() =>
  achievements.value
    .filter((a) => a.unlocked)
    .reduce((s, a) => s + (a.gamerscore || 0), 0)
);
const totalGs = computed(() =>
  achievements.value.reduce((s, a) => s + (a.gamerscore || 0), 0)
);

const visible = computed(() => {
  const q = achSearch.value.trim().toLocaleLowerCase("tr");
  let rows = [...achievements.value];
  if (filter.value === "earned") rows = rows.filter((a) => a.unlocked);
  if (filter.value === "locked") rows = rows.filter((a) => !a.unlocked);
  if (q) {
    rows = rows.filter((a) => {
      const name = a.name.toLocaleLowerCase("tr");
      const desc = (
        a.unlocked ? a.description : a.lockedDescription || a.description
      ).toLocaleLowerCase("tr");
      const secret = tx("panel.xbox.secretAch").toLocaleLowerCase("tr");
      if (a.isSecret && !a.unlocked) {
        return secret.includes(q) || name.includes(q) || desc.includes(q);
      }
      return name.includes(q) || desc.includes(q);
    });
  }
  rows.sort((a, b) => {
    if (a.unlocked !== b.unlocked) return a.unlocked ? -1 : 1;
    const ta = a.unlockedAt ? Date.parse(a.unlockedAt) : 0;
    const tb = b.unlockedAt ? Date.parse(b.unlockedAt) : 0;
    return tb - ta;
  });
  return rows;
});

function formatDate(raw: string | null) {
  if (!raw) return "";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(locale.value === "en" ? "en-GB" : "tr-TR", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function rarityLabel(a: AchRow) {
  if (a.rarityPercent == null || !Number.isFinite(a.rarityPercent)) return "";
  if (a.rarityPercent < 10) return `${a.rarityPercent.toFixed(1)}%`;
  return `${Math.round(a.rarityPercent)}%`;
}

function canShowGuide(a: AchRow) {
  if (a.unlocked) return false;
  if (a.isSecret) return false;
  return a.name.trim().length >= 2;
}

function youtubeGuideUrl(achName: string) {
  const q = [gameName.value, achName, "how to unlock", "achievement guide"]
    .filter(Boolean)
    .join(" ");
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
}

function achDesc(a: AchRow) {
  if (a.unlocked) return a.description || a.lockedDescription;
  if (a.isSecret) return tx("panel.xbox.secretAch");
  return a.lockedDescription || a.description;
}

async function load(opts?: { fresh?: boolean }) {
  if (!linked.value || !titleId.value) {
    errorMsg.value = tx("panel.xbox.needReconnect");
    loading.value = false;
    return;
  }
  const body = authBody();
  if (!body.accessToken) {
    errorMsg.value = tx("panel.xbox.needReconnect");
    loading.value = false;
    return;
  }

  loading.value = true;
  errorMsg.value = "";
  staleHint.value = false;
  try {
    type AchRes = {
      unlocked?: number;
      total?: number;
      achievements?: AchRow[];
      refreshed?: {
        accessToken: string;
        refreshToken: string | null;
        expiresAt: number;
      } | null;
      soft?: boolean;
      stale?: boolean;
    };
    const call = (fresh?: boolean) =>
      $fetch<AchRes>("/api/xbox/achievements", {
        method: "POST",
        body: {
          ...body,
          titleId: titleId.value,
          ...(fresh ? { fresh: 1 } : {}),
        },
      });
    // Geçici 5xx/ağ: bir kez daha dene
    let res: AchRes;
    try {
      res = await call(opts?.fresh);
    } catch (first: any) {
      const code = Number(first?.statusCode || first?.response?.status || 0);
      if (code && code < 500) throw first;
      await new Promise((r) => setTimeout(r, 1200));
      res = await call(opts?.fresh);
    }
    achievements.value = res.achievements || [];
    for (const k of Object.keys(iconFailed)) delete iconFailed[k];
    unlocked.value = Number(res.unlocked || 0);
    total.value = Number(res.total || 0);
    staleHint.value = !!(res.stale || res.soft);
    await persistRefreshed(res.refreshed || null);
  } catch (err: any) {
    errorMsg.value =
      err?.data?.message ||
      err?.data?.data?.message ||
      err?.message ||
      tx("panel.xbox.achLoadFail");
  } finally {
    loading.value = false;
  }
}

function retryLoad() {
  void load({ fresh: true });
}

watch(
  () => titleId.value,
  () => {
    coverBroken.value = false;
    void load();
  },
  { immediate: true }
);
</script>

<template>
  <div class="xb-game">
    <NuxtLink to="/dashboard/platforms/xbox" class="xb-game__back">
      <v-icon icon="mdi-chevron-left" size="18" />
      {{ tx("panel.xbox.backHub") }}
    </NuxtLink>

    <header class="xb-game__head xb-game__head--art k-dark">
      <PlatformHeroArt :game="gameName" :fallback="cover || null" tint="#3cdb3c" fade />
      <div class="xb-game__title-row">
        <img
          v-if="cover && !coverBroken"
          :src="cover"
          :alt="gameName"
          class="xb-game__cover"
          referrerpolicy="no-referrer"
          loading="lazy"
          @error="coverBroken = true"
        />
        <span
          v-else
          class="xb-game__cover xb-game__cover--fb"
          aria-hidden="true"
        >
          <v-icon icon="mdi-microsoft-xbox" size="28" />
        </span>
        <div class="xb-game__title-block">
          <PanelPageTitle :text="gameName" />
          <div class="xb-game__meta">
            <span class="xb-meta-chip">
              <v-icon icon="mdi-microsoft-xbox" size="15" />
              Xbox
            </span>
            <span class="xb-meta-chip">
              <v-icon icon="mdi-percent-outline" size="15" />
              {{ pct }}%
            </span>
          </div>
          <div
            v-if="total > 0"
            class="xb-game__ach"
            role="progressbar"
            :aria-valuemin="0"
            :aria-valuemax="total"
            :aria-valuenow="unlocked"
          >
            <div class="xb-game__ach-row">
              <span>
                {{
                  tx("panel.xbox.achProgress")
                    .replace("{a}", String(unlocked))
                    .replace("{t}", String(total))
                }}
              </span>
              <strong>{{ pct }}%</strong>
            </div>
            <div class="xb-game__ach-bar">
              <span :style="{ width: pct + '%' }" />
            </div>
          </div>
          <div class="xb-game__tstats" role="group">
            <span class="xb-tchip xb-tchip--gs">
              <v-icon icon="mdi-trophy" size="15" />
              <strong>{{ earnedGs }}</strong>
              <em>{{ tx("panel.xbox.gamerscore") }}</em>
              <small>/{{ totalGs || "—" }}</small>
            </span>
            <span class="xb-tchip xb-tchip--ach">
              <v-icon icon="mdi-check-decagram" size="15" />
              <strong>{{ unlocked }}</strong>
              <em>{{ tx("panel.xbox.filterEarned") }}</em>
              <small>/{{ total }}</small>
            </span>
          </div>
        </div>
      </div>
    </header>

    <div v-if="errorMsg" class="xb-game__err-box" role="alert">
      <p class="xb-game__err">{{ errorMsg }}</p>
      <button
        type="button"
        class="xb-game__retry"
        :disabled="loading"
        @click="retryLoad"
      >
        <v-icon icon="mdi-refresh" size="16" />
        {{ tt("Yenile") }}
      </button>
    </div>
    <p v-else-if="staleHint" class="xb-game__stale">
      {{ tt("Xbox Live yavaşladı — önbellekten gösteriliyor. Güncel için Yenile.") }}
      <button type="button" class="xb-game__retry xb-game__retry--inline" :disabled="loading" @click="retryLoad">
        {{ tt("Yenile") }}
      </button>
    </p>

    <div class="xb-game__toolbar">
      <div class="xb-game__filters">
        <button
          type="button"
          :class="{ on: filter === 'all' }"
          @click="filter = 'all'"
        >
          <v-icon icon="mdi-view-list-outline" size="16" />
          {{ tx("panel.xbox.filterAll") }}
        </button>
        <button
          type="button"
          :class="{ on: filter === 'earned' }"
          @click="filter = 'earned'"
        >
          <v-icon icon="mdi-check-circle-outline" size="16" />
          {{ tx("panel.xbox.filterEarned") }}
        </button>
        <button
          type="button"
          :class="{ on: filter === 'locked' }"
          @click="filter = 'locked'"
        >
          <v-icon icon="mdi-lock-outline" size="16" />
          {{ tx("panel.xbox.filterLocked") }}
        </button>
      </div>
      <label class="xb-game__search">
        <v-icon icon="mdi-magnify" size="18" />
        <input
          v-model="achSearch"
          type="search"
          :placeholder="tx('panel.xbox.achSearch')"
          autocomplete="off"
        />
      </label>
    </div>

    <div v-if="loading" class="xb-game__loading">
      <v-progress-circular indeterminate size="28" width="2" color="#107c10" />
    </div>

    <p v-else-if="!errorMsg && !visible.length" class="xb-game__empty">
      {{ tx("panel.xbox.achEmpty") }}
    </p>

    <ul v-else-if="!errorMsg" class="xb-ach-list">
      <li
        v-for="(a, i) in visible"
        :key="a.id"
        class="xb-toast k-dark"
        :class="{ 'xb-toast--off': !a.unlocked }"
        :style="{ '--i': i }"
      >
        <span class="xb-toast__wm" aria-hidden="true">
          <v-icon icon="mdi-microsoft-xbox" size="108" />
        </span>
        <div class="xb-toast__icon-wrap">
          <img
            v-if="a.iconUrl && !iconFailed[a.id]"
            class="xb-toast__icon"
            :src="a.iconUrl"
            alt=""
            loading="lazy"
            decoding="async"
            referrerpolicy="no-referrer"
            @error="iconFailed[a.id] = true"
          />
          <div
            v-else
            class="xb-toast__glyph"
            aria-hidden="true"
          >
            <v-icon icon="mdi-trophy-variant" size="28" />
          </div>
          <span
            v-if="rarityLabel(a)"
            class="xb-toast__rate"
            :title="rarityLabel(a)"
          >
            {{ rarityLabel(a) }}
          </span>
        </div>
        <div class="xb-toast__body">
          <p class="xb-toast__line">
            <b>{{ a.name }}</b>
            <span v-if="a.unlocked"> {{ tt("isimli başarımı kazandın") }}</span>
          </p>
          <p v-if="achDesc(a)" class="xb-toast__desc">{{ achDesc(a) }}</p>
          <time
            v-if="a.unlocked && formatDate(a.unlockedAt)"
            class="xb-toast__time"
            :datetime="a.unlockedAt || undefined"
          >
            {{
              tx("panel.xbox.earnedAt").replace(
                "{date}",
                formatDate(a.unlockedAt)
              )
            }}
          </time>
          <a
            v-if="canShowGuide(a)"
            class="xb-ach__yt"
            :href="youtubeGuideUrl(a.name)"
            target="_blank"
            rel="noopener noreferrer"
            :title="tx('panel.home.missedAch.ytTitle')"
          >
            <v-icon icon="mdi-youtube" size="15" />
            {{ tx("panel.home.missedAch.ytCta") }}
          </a>
        </div>
        <span
          v-if="a.gamerscore"
          class="xb-toast__gs"
          :title="`${a.gamerscore} Gamerscore`"
        >
          <v-icon
            class="xb-toast__gs-ico"
            icon="mdi-alpha-g-circle"
            size="18"
          />
          <em>{{ a.gamerscore }}</em>
        </span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
/* Kompakt banner: oyunun geniş görseli, alt kenarı sayfaya karışır */
.xb-game__head--art {
  position: relative;
  overflow: hidden;
  min-height: 12.5rem;
  padding: 1.6rem 1.4rem 2.6rem;
  border-radius: 1.2rem 1.2rem 0 0;
}
.xb-game__head--art > :not(.pha) {
  position: relative;
  z-index: 1;
}
.xb-game__head--art .xb-game__cover {
  box-shadow: 0 10px 30px rgb(0 0 0 / 0.55);
}
@media (max-width: 640px) {
  .xb-game__head--art {
    padding: 1rem 0.9rem 2.2rem;
  }
}
.xb-game {
  width: 100%;
  max-width: max(1280px * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding-bottom: 2rem;
}

.xb-game__back {
  display: inline-flex;
  align-items: center;
  gap: 0.15rem;
  margin-bottom: 0.75rem;
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
  font-size: 0.85rem;
  font-weight: 700;
  text-decoration: none;
}

.xb-game__title-row {
  display: flex;
  gap: 0.85rem;
  align-items: flex-start;
}

.xb-game__cover {
  width: 4.5rem;
  height: 4.5rem;
  border-radius: 0.75rem;
  object-fit: cover;
  flex-shrink: 0;
  border: 1px solid rgb(16 124 16 / 0.35);
}
.xb-game__cover--fb {
  display: grid;
  place-items: center;
  background: rgba(16, 124, 16, 0.16);
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
}
.xb-game__err-box {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.65rem;
  margin: 0.75rem 0 0;
}
.xb-game__err {
  margin: 0;
  color: color-mix(in oklab, #fda4af var(--ck), #983e4e);
  font-size: 0.88rem;
  font-weight: 700;
}
.xb-game__stale {
  margin: 0.65rem 0 0;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.8rem;
  font-weight: 650;
}
.xb-game__retry {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  border: 1px solid rgba(154, 230, 154, 0.45);
  border-radius: 999px;
  padding: 0.35rem 0.85rem;
  background: rgba(16, 124, 16, 0.2);
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
  font: inherit;
  font-size: 0.78rem;
  font-weight: 800;
  cursor: pointer;
}
.xb-game__retry:disabled {
  opacity: 0.55;
  cursor: wait;
}
.xb-game__retry--inline {
  margin-left: 0.35rem;
  vertical-align: middle;
}

.xb-game__title-block {
  min-width: 0;
  flex: 1;
}

.xb-game__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.55rem;
}

.xb-meta-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.28rem 0.65rem 0.28rem 0.45rem;
  border-radius: 999px;
  border: 1px solid rgba(16, 124, 16, 0.4);
  background: rgba(16, 124, 16, 0.14);
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
  font-size: 0.74rem;
  font-weight: 750;
}

.xb-game__ach {
  margin-top: 0.7rem;
  max-width: 28rem;
}

.xb-game__ach-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.3rem;
  font-size: 0.78rem;
  font-weight: 750;
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
}

.xb-game__ach-row strong {
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
  font-weight: 900;
}

.xb-game__ach-bar {
  height: 0.5rem;
  overflow: hidden;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.1);
}

.xb-game__ach-bar > span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #107c10, #6bdc6b);
  transition: width 0.4s ease;
}

.xb-game__tstats {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.55rem;
}

.xb-tchip {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  min-height: 1.85rem;
  padding: 0.28rem 0.7rem 0.28rem 0.45rem;
  border-radius: 999px;
  border: 1px solid rgb(var(--ink) / 0.12);
  background: color-mix(in srgb, rgba(8, 12, 22, 0.55) var(--dk), rgb(255 255 255 / 0.55));
  font-size: 0.74rem;
  font-weight: 750;
}

.xb-tchip strong {
  font-weight: 900;
  letter-spacing: -0.02em;
}

.xb-tchip em {
  font-style: normal;
  opacity: 0.88;
}

.xb-tchip small {
  opacity: 0.55;
  font-size: 0.68rem;
  font-weight: 700;
}

.xb-tchip--gs {
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
  border-color: rgba(16, 124, 16, 0.4);
  background: rgba(16, 124, 16, 0.1);
}

.xb-tchip--ach {
  color: color-mix(in oklab, #c8f7c8 var(--ck), #386f3b);
  border-color: rgba(105, 240, 174, 0.28);
}

.xb-game__toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem 0.85rem;
  margin: 0.9rem 0;
}

.xb-game__filters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.xb-game__search {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  flex: 1 1 14rem;
  max-width: 22rem;
  min-height: 2.35rem;
  padding: 0.35rem 0.75rem 0.35rem 0.65rem;
  border-radius: 999px;
  border: 1px solid rgba(16, 124, 16, 0.35);
  background: color-mix(in srgb, rgba(8, 12, 22, 0.65) var(--dk), rgb(255 255 255 / 0.65));
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
}

.xb-game__search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: color-mix(in oklab, #e2e8f0 var(--tn), #0f172a);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 650;
}

.xb-game__search input::placeholder {
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
}

.xb-game__filters button {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  border: 1px solid rgba(148, 163, 184, 0.28);
  border-radius: 999px;
  padding: 0.4rem 0.85rem;
  background: color-mix(in srgb, rgba(15, 23, 42, 0.45) var(--dk), rgb(255 255 255 / 0.45));
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font: inherit;
  font-size: 0.78rem;
  font-weight: 750;
  cursor: pointer;
  transition:
    background 0.12s ease,
    border-color 0.12s ease,
    color 0.12s ease,
    box-shadow 0.12s ease;
}

.xb-game__filters button.on {
  border-color: #107c10;
  background: linear-gradient(180deg, #149414 0%, #0d6a0d 100%);
  color: #fff;
  box-shadow:
    0 0 0 2px rgba(154, 230, 154, 0.28),
    0 6px 14px rgba(16, 124, 16, 0.28);
}

.xb-game__loading {
  padding: 2rem;
  display: grid;
  place-items: center;
}

.xb-game__empty {
  margin: 0.5rem 0 0;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.9rem;
}

.xb-ach-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.75rem;
}

@media (min-width: 720px) {
  .xb-ach-list {
    grid-template-columns: repeat(2, minmax(0, 1fr)); /* col-6 */
  }
}

/* Akış Xbox toast (dff-toast--xbox) */
.xb-toast {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 0.9rem;
  align-items: center;
  min-height: 100%;
  padding: 0.85rem 1rem;
  border-radius: 0.55rem;
  border: 1px solid rgba(82, 176, 67, 0.55);
  background: linear-gradient(
    105deg,
    rgba(18, 22, 18, 0.96) 0%,
    rgba(12, 28, 14, 0.92) 55%,
    rgba(10, 32, 14, 0.95) 100%
  );
  box-shadow:
    0 0 0 1px rgba(16, 124, 16, 0.18),
    0 10px 28px rgb(0 0 0 / calc(0.35 * var(--sh)));
  position: relative;
  overflow: hidden;
  isolation: isolate;
  color: color-mix(in oklab, rgba(226, 232, 240, 0.9) var(--tn), rgb(11 18 32 / 1));
  animation: xb-rise 0.35s ease both;
  animation-delay: calc(var(--i, 0) * 0.018s);
}
.xb-toast--off {
  opacity: 0.72;
  filter: saturate(0.75);
}
.xb-toast__wm {
  position: absolute;
  right: -0.55rem;
  bottom: -1.05rem;
  z-index: 0;
  color: color-mix(in oklab, #52b043 var(--ck), #197502);
  opacity: 0.22;
  transform: rotate(-12deg);
  pointer-events: none;
  filter: drop-shadow(0 0 22px rgba(82, 176, 67, 0.4));
  -webkit-mask-image: linear-gradient(135deg, transparent 5%, #000 52%);
  mask-image: linear-gradient(135deg, transparent 5%, #000 52%);
}
.xb-toast > :not(.xb-toast__wm) {
  position: relative;
  z-index: 1;
}
.xb-toast__icon-wrap {
  position: relative;
  flex-shrink: 0;
}
.xb-toast__icon {
  width: 4.25rem;
  height: 4.25rem;
  border-radius: 0.7rem;
  object-fit: cover;
  border: 1px solid rgba(82, 176, 67, 0.35);
  background: color-mix(in srgb, #0a120c var(--dk), #fff);
  display: block;
  box-shadow: 0 6px 16px rgb(0 0 0 / calc(0.28 * var(--sh)));
}
.xb-toast__glyph {
  width: 4.25rem;
  height: 4.25rem;
  border-radius: 0.7rem;
  display: grid;
  place-items: center;
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
  background: radial-gradient(
    circle at 50% 40%,
    rgba(82, 176, 67, 0.28),
    rgba(16, 124, 16, 0.08)
  );
  border: 1px solid rgba(82, 176, 67, 0.4);
}
.xb-toast__rate {
  position: absolute;
  left: 50%;
  bottom: -0.35rem;
  transform: translateX(-50%);
  padding: 0.08rem 0.35rem;
  border-radius: 999px;
  background: color-mix(in srgb, rgba(8, 20, 12, 0.92) var(--dk), rgb(255 255 255 / 0.92));
  border: 1px solid rgba(82, 176, 67, 0.45);
  color: color-mix(in oklab, #bbf7d0 var(--ck), #247148);
  font-size: 0.6rem;
  font-weight: 850;
  white-space: nowrap;
}
.xb-toast__body {
  min-width: 0;
  align-self: center;
}
.xb-toast__line {
  margin: 0;
  font-size: 0.8rem;
  font-weight: 650;
  line-height: 1.35;
}
.xb-toast__line b {
  font-weight: 850;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}
.xb-toast__desc {
  margin: 0.2rem 0 0;
  font-size: 0.74rem;
  font-weight: 600;
  color: color-mix(in oklab, rgba(203, 213, 225, 0.88) var(--tn), rgb(11 18 32 / 1));
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.xb-toast__time {
  display: block;
  margin-top: 0.2rem;
  font-size: 0.66rem;
  font-weight: 700;
  color: color-mix(in oklab, rgba(148, 163, 184, 0.9) var(--tk), rgb(11 18 32 / 1));
}
.xb-toast__gs {
  display: inline-flex;
  align-items: center;
  gap: 0.22rem;
  align-self: center;
  line-height: 1;
  font-size: 0.95rem;
  font-weight: 850;
  color: color-mix(in oklab, #bbf7d0 var(--ck), #247148);
  white-space: nowrap;
}
.xb-toast__gs-ico {
  flex-shrink: 0;
  display: inline-flex !important;
  align-items: center;
  justify-content: center;
  width: 1.125rem !important;
  height: 1.125rem !important;
  font-size: 1.125rem !important;
  line-height: 1 !important;
}
.xb-toast__gs em {
  font-style: normal;
  font-weight: inherit;
  font-size: inherit;
  line-height: 1;
}
@keyframes xb-rise {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

.xb-ach__yt {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  margin-top: 0.4rem;
  padding: 0.22rem 0.5rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, #ff0033 35%, transparent);
  background: color-mix(in srgb, #ff0033 10%, transparent);
  color: color-mix(in oklab, #ff8a9b var(--ck), #a82848);
  font-size: 0.7rem;
  font-weight: 750;
  text-decoration: none;
  line-height: 1.2;
}

.xb-ach__yt:hover {
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
  border-color: color-mix(in srgb, #ff0033 55%, transparent);
  background: color-mix(in srgb, #ff0033 18%, transparent);
}

@media (max-width: 560px) {
  .xb-game__title-row {
    flex-direction: column;
  }
}
</style>
