<script setup lang="ts">
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import { useAppLocale } from "~/composables/useAppLocale";
import { useXboxAuth } from "~/composables/useXboxAuth";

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
const filter = ref<"all" | "earned" | "locked">("all");
const achSearch = ref("");
const achievements = ref<AchRow[]>([]);
const unlocked = ref(0);
const total = ref(0);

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

async function load() {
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
    };
    const call = () =>
      $fetch<AchRes>("/api/xbox/achievements", {
        method: "POST",
        body: { ...body, titleId: titleId.value },
      });
    // Geçici 5xx/ağ hatalarında sayfayı yenilemeden bir kez daha dene
    let res: AchRes;
    try {
      res = await call();
    } catch (first: any) {
      const code = Number(first?.statusCode || first?.response?.status || 0);
      if (code && code < 500) throw first;
      await new Promise((r) => setTimeout(r, 900));
      res = await call();
    }
    achievements.value = res.achievements || [];
    unlocked.value = Number(res.unlocked || 0);
    total.value = Number(res.total || 0);
    await persistRefreshed(res.refreshed || null);
  } catch (err: any) {
    errorMsg.value =
      err?.data?.message || err?.message || tx("panel.xbox.achLoadFail");
  } finally {
    loading.value = false;
  }
}

watch(
  () => titleId.value,
  () => load(),
  { immediate: true }
);
</script>

<template>
  <div class="xb-game">
    <NuxtLink to="/dashboard/platforms/xbox" class="xb-game__back">
      <v-icon icon="mdi-chevron-left" size="18" />
      {{ tx("panel.xbox.backHub") }}
    </NuxtLink>

    <header class="xb-game__head">
      <div class="xb-game__title-row">
        <img
          v-if="cover"
          :src="cover"
          :alt="gameName"
          class="xb-game__cover"
          referrerpolicy="no-referrer"
        />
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

    <p v-if="errorMsg" class="xb-game__err">{{ errorMsg }}</p>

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
        v-for="a in visible"
        :key="a.id"
        class="xb-ach"
        :class="{ 'xb-ach--earned': a.unlocked }"
      >
        <img
          v-if="a.iconUrl"
          :src="a.iconUrl"
          alt=""
          loading="lazy"
          referrerpolicy="no-referrer"
        />
        <span v-else class="xb-ach__ph" aria-hidden="true">
          <v-icon icon="mdi-trophy-outline" size="18" />
        </span>
        <div class="xb-ach__body">
          <strong>{{ a.name }}</strong>
          <p>{{ achDesc(a) }}</p>
          <time
            v-if="a.unlocked && formatDate(a.unlockedAt)"
            class="xb-ach__when"
            :datetime="a.unlockedAt || undefined"
          >
            <v-icon icon="mdi-calendar-check" size="13" />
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
          <small>
            <em>
              <v-icon icon="mdi-trophy" size="12" />
              {{ a.gamerscore || 0 }}
              {{ tx("panel.xbox.scoreShort") }}
            </em>
            <template v-if="rarityLabel(a)"> · {{ rarityLabel(a) }}</template>
          </small>
        </div>
        <v-icon
          v-if="a.unlocked"
          icon="mdi-check-circle"
          size="20"
          color="#69f0ae"
        />
      </li>
    </ul>
  </div>
</template>

<style scoped>
.xb-game {
  width: 100%;
  max-width: 1280px;
  margin: 0 auto;
  padding-bottom: 2rem;
}

.xb-game__back {
  display: inline-flex;
  align-items: center;
  gap: 0.15rem;
  margin-bottom: 0.75rem;
  color: #9ae69a;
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
  color: #9ae69a;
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
  color: #cbd5e1;
}

.xb-game__ach-row strong {
  color: #9ae69a;
  font-weight: 900;
}

.xb-game__ach-bar {
  height: 0.5rem;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.1);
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
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(8, 12, 22, 0.55);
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
  color: #9ae69a;
  border-color: rgba(16, 124, 16, 0.4);
  background: rgba(16, 124, 16, 0.1);
}

.xb-tchip--ach {
  color: #c8f7c8;
  border-color: rgba(105, 240, 174, 0.28);
}

.xb-game__err {
  color: #f87171;
  font-weight: 650;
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
  background: rgba(8, 12, 22, 0.65);
  color: #9ae69a;
}

.xb-game__search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: #e2e8f0;
  font: inherit;
  font-size: 0.82rem;
  font-weight: 650;
}

.xb-game__search input::placeholder {
  color: #64748b;
}

.xb-game__filters button {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  border: 1px solid rgba(148, 163, 184, 0.28);
  border-radius: 999px;
  padding: 0.4rem 0.85rem;
  background: rgba(15, 23, 42, 0.45);
  color: #94a3b8;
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
  color: #94a3b8;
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

@media (min-width: 700px) {
  .xb-ach-list {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (min-width: 1100px) {
  .xb-ach-list {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

.xb-ach {
  display: grid;
  grid-template-columns: 72px minmax(0, 1fr) auto;
  column-gap: 0.95rem;
  align-items: start;
  min-height: 100%;
  padding: 0.9rem 1rem;
  border-radius: 14px;
  border: 1px solid rgba(148, 163, 184, 0.14);
  background: #101418;
  opacity: 0.72;
}

.xb-ach--earned {
  opacity: 1;
  border-color: rgba(148, 163, 184, 0.22);
  background: #12161c;
}

.xb-ach img,
.xb-ach__ph {
  width: 72px;
  height: 72px;
  border-radius: 12px;
  object-fit: contain;
  background: #000;
  flex-shrink: 0;
}

.xb-ach__ph {
  display: grid;
  place-items: center;
  background: rgba(16, 124, 16, 0.16);
  color: #9ae69a;
}

.xb-ach__body {
  min-width: 0;
}

.xb-ach__body strong {
  display: block;
  font-size: 0.88rem;
  line-height: 1.25;
  color: #e8eef7;
}

.xb-ach__body p {
  margin: 0.2rem 0 0;
  color: #94a3b8;
  font-size: 0.75rem;
  line-height: 1.35;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.xb-ach__when {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  margin-top: 0.35rem;
  color: #69f0ae;
  font-size: 0.72rem;
  font-weight: 750;
  line-height: 1.2;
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
  color: #ff8a9b;
  font-size: 0.7rem;
  font-weight: 750;
  text-decoration: none;
  line-height: 1.2;
}

.xb-ach__yt:hover {
  color: #fff;
  border-color: color-mix(in srgb, #ff0033 55%, transparent);
  background: color-mix(in srgb, #ff0033 18%, transparent);
}

.xb-ach__body small {
  display: block;
  margin-top: 0.2rem;
  color: #64748b;
  font-size: 0.7rem;
}

.xb-ach__body em {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  font-style: normal;
  font-weight: 800;
  color: #9ae69a;
}

@media (max-width: 560px) {
  .xb-game__title-row {
    flex-direction: column;
  }
}
</style>
