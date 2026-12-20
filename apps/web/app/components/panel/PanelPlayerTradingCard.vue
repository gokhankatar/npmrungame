<script setup lang="ts">
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { playerCardTitleKey } from "~/utils/ranking/playerCardTitle";

export type TradingStat = {
  code: string;
  value: string | number;
  hint?: string;
};

const props = defineProps<{
  platform: "steam" | "psn" | "xbox" | "epic" | "nintendo";
  persona: string;
  year: number;
  rating: number;
  grade?: string;
  gradeLabel?: string;
  avatarUrl?: string;
  coverUrl?: string;
  stats: TradingStat[];
  tagLine?: string;
}>();

const { tx } = useAppLocale();

const platformLabel = computed(() => {
  if (props.platform === "psn") return "PlayStation";
  if (props.platform === "xbox") return "Xbox";
  if (props.platform === "epic") return "Epic";
  if (props.platform === "nintendo") return "Nintendo";
  return "Steam";
});

/** PNG export’ta avatar yoksa kapak; ikisi de yoksa logo fallback */
const heroUrl = computed(
  () =>
    String(props.avatarUrl || "").trim() ||
    String(props.coverUrl || "").trim()
);

const scoreLabel = computed(() =>
  tx("panel.card.scoreOf").replace("{y}", String(props.year))
);

/** Puana göre kart unvanı (A/B/C yok) */
const titleName = computed(() =>
  tx(playerCardTitleKey(Number(props.rating) || 0))
);

const STAT_META: Record<string, { labelKey: string; icon: string }> = {
  HRS: { labelKey: "panel.card.statHrs", icon: "clock" },
  YRH: { labelKey: "panel.card.statYrh", icon: "calendar" },
  ACH: { labelKey: "panel.card.statAch", icon: "star" },
  TRO: { labelKey: "panel.card.statTro", icon: "trophy" },
  PLT: { labelKey: "panel.card.statPlt", icon: "diamond" },
  GMS: { labelKey: "panel.card.statGms", icon: "gamepad" },
  LIB: { labelKey: "panel.card.statLib", icon: "library" },
  LVL: { labelKey: "panel.card.statLvl", icon: "level" },
  GS: { labelKey: "panel.card.statGs", icon: "gs" },
  STM: { labelKey: "panel.card.statStm", icon: "steam" },
  PSN: { labelKey: "panel.card.statPsn", icon: "psn" },
  XBX: { labelKey: "panel.card.statXbx", icon: "xbox" },
  EPC: { labelKey: "panel.card.statEpc", icon: "gamepad" },
  NSW: { labelKey: "panel.card.statNsw", icon: "gamepad" },
};

const XBOX_LOGO_PATH =
  "M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm6.5 5.7-2.2 2.2c.5 1 .8 2.1.8 3.3 0 2.9-2.4 5.3-5.3 5.3-1.2 0-2.3-.3-3.3-.8l2.2-2.2c.3.2.7.3 1.1.3 1.5 0 2.6-1.2 2.6-2.6 0-.4-.1-.8-.3-1.1l4.4-4.4zM7.7 5.5l4.4 4.4c-.3-.2-.7-.3-1.1-.3-1.5 0-2.6 1.2-2.6 2.6 0 .4.1.8.3 1.1L4.3 17.7c-.5-1-.8-2.1-.8-3.3 0-2.9 2.4-5.3 5.3-5.3.4 0 .8.1 1.2.2L7.7 5.5z";

function statLabel(code: string) {
  const meta = STAT_META[code.toUpperCase()];
  return meta ? tx(meta.labelKey) : code;
}

function statIcon(code: string) {
  return STAT_META[code.toUpperCase()]?.icon || "star";
}

function formatStatValue(raw: string | number) {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return Math.round(raw).toLocaleString(dateLocale());
  }
  const s = String(raw ?? "").trim();
  if (!s) return "—";
  if (/^\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    if (Number.isFinite(n)) return Math.round(n).toLocaleString(dateLocale());
  }
  return s;
}
</script>

<template>
  <div class="ptc k-dark" :data-platform="platform">
    <div class="ptc__shine" aria-hidden="true" />

    <div class="ptc__hero">
      <img v-if="heroUrl" class="ptc__hero-img" :src="heroUrl" alt="" />
      <div v-else class="ptc__hero-fb" aria-hidden="true">
        <svg
          v-if="platform === 'steam'"
          class="ptc__hero-logo"
          viewBox="0 0 24 24"
          fill="currentColor"
        >
          <path
            d="M11.979 0C5.678 0 .511 4.86.022 11.037l6.432 2.658c.545-.371 1.203-.59 1.912-.59.063 0 .125.004.188.006l2.861-4.142V8.91c0-2.495 2.028-4.524 4.524-4.524 2.494 0 4.524 2.031 4.524 4.527s-2.03 4.525-4.524 4.525h-.105l-4.076 2.911c0 .052.004.105.004.159 0 1.875-1.515 3.396-3.39 3.396-1.635 0-3.016-1.173-3.331-2.727L.436 15.27C1.962 20.607 6.59 24 11.979 24c6.627 0 11.991-5.364 11.991-11.991C23.97 5.363 18.606 0 11.979 0zM7.54 18.205l-1.46-.604c.266.862.975 1.49 1.908 1.49 1.061 0 1.92-.86 1.92-1.92 0-1.06-.86-1.92-1.92-1.92-.12 0-.237.012-.35.033l1.51.625c.79.327 1.165 1.235.839 2.025-.327.79-1.235 1.164-2.025.837-.07-.028-.137-.06-.202-.096zm9.095-6.811c-1.665 0-3.018-1.353-3.018-3.019 0-1.665 1.353-3.018 3.018-3.018 1.666 0 3.019 1.353 3.019 3.018 0 1.666-1.353 3.019-3.019 3.019zm0-5.009c-1.098 0-1.99.892-1.99 1.99 0 1.098.892 1.99 1.99 1.99s1.991-.892 1.991-1.99c0-1.098-.893-1.99-1.991-1.99z"
          />
        </svg>
        <svg
          v-else-if="platform === 'xbox'"
          class="ptc__hero-logo"
          viewBox="0 0 24 24"
          fill="currentColor"
        >
          <path :d="XBOX_LOGO_PATH" />
        </svg>
        <svg
          v-else
          class="ptc__hero-logo"
          viewBox="0 0 24 24"
          fill="currentColor"
        >
          <path
            d="M8.984 2.596v17.547l3.915 1.261V6.688c0-.69.304-1.151.794-.991.636.18.76.814.76 1.505v5.875c2.441 1.193 4.362-.002 4.362-3.152 0-3.237-1.126-4.675-4.438-5.827-1.307-.448-3.728-1.186-5.39-1.502zm4.656 16.241l6.296-2.275c.715-.258.826-.625.246-.818-.586-.192-1.637-.139-2.357.123l-4.205 1.5V14.98l.24-.085s1.201-.42 2.913-.615c1.696-.18 3.785.03 5.437.661 1.848.601 2.04 1.472 1.576 2.072-.465.6-1.622 1.036-1.622 1.036l-8.544 3.107V18.86zM1.807 18.6c-1.9-.545-2.214-1.668-1.352-2.32.801-.586 2.16-1.052 2.16-1.052l5.615-2.013v2.313L4.205 17c-.705.271-.825.632-.239.826.586.195 1.637.15 2.343-.12L8.247 17v2.074c-.12.03-.256.044-.39.073-1.939.331-3.996.196-6.038-.479z"
          />
        </svg>
      </div>
      <div class="ptc__hero-veil" />
    </div>

    <div class="ptc__rating">
      <em>{{ rating }}</em>
      <span>{{ scoreLabel }}</span>
    </div>

    <div class="ptc__plat" :title="platformLabel">
      <svg
        v-if="platform === 'steam'"
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
      >
        <path
          d="M11.979 0C5.678 0 .511 4.86.022 11.037l6.432 2.658c.545-.371 1.203-.59 1.912-.59.063 0 .125.004.188.006l2.861-4.142V8.91c0-2.495 2.028-4.524 4.524-4.524 2.494 0 4.524 2.031 4.524 4.527s-2.03 4.525-4.524 4.525h-.105l-4.076 2.911c0 .052.004.105.004.159 0 1.875-1.515 3.396-3.39 3.396-1.635 0-3.016-1.173-3.331-2.727L.436 15.27C1.962 20.607 6.59 24 11.979 24c6.627 0 11.991-5.364 11.991-11.991C23.97 5.363 18.606 0 11.979 0zM7.54 18.205l-1.46-.604c.266.862.975 1.49 1.908 1.49 1.061 0 1.92-.86 1.92-1.92 0-1.06-.86-1.92-1.92-1.92-.12 0-.237.012-.35.033l1.51.625c.79.327 1.165 1.235.839 2.025-.327.79-1.235 1.164-2.025.837-.07-.028-.137-.06-.202-.096zm9.095-6.811c-1.665 0-3.018-1.353-3.018-3.019 0-1.665 1.353-3.018 3.018-3.018 1.666 0 3.019 1.353 3.019 3.018 0 1.666-1.353 3.019-3.019 3.019zm0-5.009c-1.098 0-1.99.892-1.99 1.99 0 1.098.892 1.99 1.99 1.99s1.991-.892 1.991-1.99c0-1.098-.893-1.99-1.991-1.99z"
        />
      </svg>
      <svg
        v-else-if="platform === 'xbox'"
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
      >
        <path :d="XBOX_LOGO_PATH" />
      </svg>
      <svg v-else viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path
          d="M8.984 2.596v17.547l3.915 1.261V6.688c0-.69.304-1.151.794-.991.636.18.76.814.76 1.505v5.875c2.441 1.193 4.362-.002 4.362-3.152 0-3.237-1.126-4.675-4.438-5.827-1.307-.448-3.728-1.186-5.39-1.502zm4.656 16.241l6.296-2.275c.715-.258.826-.625.246-.818-.586-.192-1.637-.139-2.357.123l-4.205 1.5V14.98l.24-.085s1.201-.42 2.913-.615c1.696-.18 3.785.03 5.437.661 1.848.601 2.04 1.472 1.576 2.072-.465.6-1.622 1.036-1.622 1.036l-8.544 3.107V18.86zM1.807 18.6c-1.9-.545-2.214-1.668-1.352-2.32.801-.586 2.16-1.052 2.16-1.052l5.615-2.013v2.313L4.205 17c-.705.271-.825.632-.239.826.586.195 1.637.15 2.343-.12L8.247 17v2.074c-.12.03-.256.044-.39.073-1.939.331-3.996.196-6.038-.479z"
        />
      </svg>
    </div>

    <div class="ptc__meta">
      <p class="ptc__brand">
        <svg
          v-if="platform === 'steam'"
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
        >
          <path
            d="M11.979 0C5.678 0 .511 4.86.022 11.037l6.432 2.658c.545-.371 1.203-.59 1.912-.59.063 0 .125.004.188.006l2.861-4.142V8.91c0-2.495 2.028-4.524 4.524-4.524 2.494 0 4.524 2.031 4.524 4.527s-2.03 4.525-4.524 4.525h-.105l-4.076 2.911c0 .052.004.105.004.159 0 1.875-1.515 3.396-3.39 3.396-1.635 0-3.016-1.173-3.331-2.727L.436 15.27C1.962 20.607 6.59 24 11.979 24c6.627 0 11.991-5.364 11.991-11.991C23.97 5.363 18.606 0 11.979 0zM7.54 18.205l-1.46-.604c.266.862.975 1.49 1.908 1.49 1.061 0 1.92-.86 1.92-1.92 0-1.06-.86-1.92-1.92-1.92-.12 0-.237.012-.35.033l1.51.625c.79.327 1.165 1.235.839 2.025-.327.79-1.235 1.164-2.025.837-.07-.028-.137-.06-.202-.096zm9.095-6.811c-1.665 0-3.018-1.353-3.018-3.019 0-1.665 1.353-3.018 3.018-3.018 1.666 0 3.019 1.353 3.019 3.018 0 1.666-1.353 3.019-3.019 3.019zm0-5.009c-1.098 0-1.99.892-1.99 1.99 0 1.098.892 1.99 1.99 1.99s1.991-.892 1.991-1.99c0-1.098-.893-1.99-1.991-1.99z"
          />
        </svg>
        <svg
          v-else-if="platform === 'xbox'"
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
        >
          <path :d="XBOX_LOGO_PATH" />
        </svg>
        <svg v-else viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path
            d="M8.984 2.596v17.547l3.915 1.261V6.688c0-.69.304-1.151.794-.991.636.18.76.814.76 1.505v5.875c2.441 1.193 4.362-.002 4.362-3.152 0-3.237-1.126-4.675-4.438-5.827-1.307-.448-3.728-1.186-5.39-1.502zm4.656 16.241l6.296-2.275c.715-.258.826-.625.246-.818-.586-.192-1.637-.139-2.357.123l-4.205 1.5V14.98l.24-.085s1.201-.42 2.913-.615c1.696-.18 3.785.03 5.437.661 1.848.601 2.04 1.472 1.576 2.072-.465.6-1.622 1.036-1.622 1.036l-8.544 3.107V18.86zM1.807 18.6c-1.9-.545-2.214-1.668-1.352-2.32.801-.586 2.16-1.052 2.16-1.052l5.615-2.013v2.313L4.205 17c-.705.271-.825.632-.239.826.586.195 1.637.15 2.343-.12L8.247 17v2.074c-.12.03-.256.044-.39.073-1.939.331-3.996.196-6.038-.479z"
          />
        </svg>
        <span>{{ platformLabel }}</span>
        <em>· npmrungame</em>
      </p>
      <h2>{{ persona }}</h2>
      <p class="ptc__title">{{ titleName }}</p>
    </div>

    <div class="ptc__stats">
      <div v-for="s in stats" :key="s.code" class="ptc__stat">
        <span class="ptc__stat-ico" aria-hidden="true">
          <!-- clock -->
          <svg v-if="statIcon(s.code) === 'clock'" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 11h4v-2h-3V7h-2v6z" />
          </svg>
          <!-- calendar -->
          <svg
            v-else-if="statIcon(s.code) === 'calendar'"
            viewBox="0 0 24 24"
            fill="currentColor"
          >
            <path
              d="M19 4h-1V2h-2v2H8V2H6v2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 16H5V10h14v10zm0-12H5V6h14v2z"
            />
          </svg>
          <!-- star / achievements -->
          <svg
            v-else-if="statIcon(s.code) === 'star'"
            viewBox="0 0 24 24"
            fill="currentColor"
          >
            <path
              d="M12 17.3 18.2 21l-1.6-7.1L22 9.2l-7.2-.6L12 2 9.2 8.6 2 9.2l5.4 4.7L5.8 21z"
            />
          </svg>
          <!-- trophy -->
          <svg
            v-else-if="statIcon(s.code) === 'trophy'"
            viewBox="0 0 24 24"
            fill="currentColor"
          >
            <path
              d="M18 2H6v3H3v3c0 2.5 1.7 4.6 4 5.3V15c0 1.7 1.3 3 3 3h1v2H8v2h8v-2h-3v-2h1c1.7 0 3-1.3 3-3v-1.7c2.3-.7 4-2.8 4-5.3V5h-3V2zm-2 3v1.5c0 1.6-.9 3-2.2 3.7-.4.2-.8.3-1.3.3h-1c-.5 0-.9-.1-1.3-.3C9.9 9.5 9 8.1 9 6.5V5h7zM5 8V7h1v2.2C5.4 8.8 5 8.4 5 8zm14 0c0 .4-.4.8-1 1.2V7h1v1z"
            />
          </svg>
          <!-- diamond / plat -->
          <svg
            v-else-if="statIcon(s.code) === 'diamond'"
            viewBox="0 0 24 24"
            fill="currentColor"
          >
            <path d="M12 2 2 9l10 13L22 9 12 2zm0 3.2L17.5 9 12 16.5 6.5 9 12 5.2z" />
          </svg>
          <!-- gamepad -->
          <svg
            v-else-if="statIcon(s.code) === 'gamepad'"
            viewBox="0 0 24 24"
            fill="currentColor"
          >
            <path
              d="M21 6H3c-1.1 0-2 .9-2 2v8c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zM11 13H9v2H7v-2H5v-2h2V9h2v2h2v2zm4.5 2a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm3-2.5a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z"
            />
          </svg>
          <!-- library -->
          <svg
            v-else-if="statIcon(s.code) === 'library'"
            viewBox="0 0 24 24"
            fill="currentColor"
          >
            <path
              d="M4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6zm16-4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H8V4h12v12z"
            />
          </svg>
          <!-- level -->
          <svg
            v-else-if="statIcon(s.code) === 'level'"
            viewBox="0 0 24 24"
            fill="currentColor"
          >
            <path d="M12 2 4 5v6.1c0 5 3.4 9.7 8 10.9 4.6-1.2 8-5.9 8-10.9V5l-8-3zm0 2.2 6 2.2v4.7c0 3.8-2.5 7.3-6 8.5-3.5-1.2-6-4.7-6-8.5V6.4l6-2.2z" />
          </svg>
          <!-- steam -->
          <svg
            v-else-if="statIcon(s.code) === 'steam'"
            viewBox="0 0 24 24"
            fill="currentColor"
          >
            <path
              d="M11.979 0C5.678 0 .511 4.86.022 11.037l6.432 2.658c.545-.371 1.203-.59 1.912-.59.063 0 .125.004.188.006l2.861-4.142V8.91c0-2.495 2.028-4.524 4.524-4.524 2.494 0 4.524 2.031 4.524 4.527s-2.03 4.525-4.524 4.525h-.105l-4.076 2.911c0 .052.004.105.004.159 0 1.875-1.515 3.396-3.39 3.396-1.635 0-3.016-1.173-3.331-2.727L.436 15.27C1.962 20.607 6.59 24 11.979 24c6.627 0 11.991-5.364 11.991-11.991C23.97 5.363 18.606 0 11.979 0z"
            />
          </svg>
          <!-- gamerscore -->
          <svg
            v-else-if="statIcon(s.code) === 'gs'"
            viewBox="0 0 24 24"
            fill="currentColor"
          >
            <path
              d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1.1 14.8h-2.2V9.7H8.2V7.8h7.6v1.9h-2.7v7.1z"
            />
          </svg>
          <!-- psn -->
          <svg
            v-else-if="statIcon(s.code) === 'psn'"
            viewBox="0 0 24 24"
            fill="currentColor"
          >
            <path
              d="M8.984 2.596v17.547l3.915 1.261V6.688c0-.69.304-1.151.794-.991.636.18.76.814.76 1.505v5.875c2.441 1.193 4.362-.002 4.362-3.152 0-3.237-1.126-4.675-4.438-5.827-1.307-.448-3.728-1.186-5.39-1.502zm4.656 16.241l6.296-2.275c.715-.258.826-.625.246-.818-.586-.192-1.637-.139-2.357.123l-4.205 1.5V14.98l.24-.085s1.201-.42 2.913-.615c1.696-.18 3.785.03 5.437.661 1.848.601 2.04 1.472 1.576 2.072-.465.6-1.622 1.036-1.622 1.036l-8.544 3.107V18.86zM1.807 18.6c-1.9-.545-2.214-1.668-1.352-2.32.801-.586 2.16-1.052 2.16-1.052l5.615-2.013v2.313L4.205 17c-.705.271-.825.632-.239.826.586.195 1.637.15 2.343-.12L8.247 17v2.074c-.12.03-.256.044-.39.073-1.939.331-3.996.196-6.038-.479z"
            />
          </svg>
          <!-- xbox -->
          <svg v-else viewBox="0 0 24 24" fill="currentColor">
            <path :d="XBOX_LOGO_PATH" />
          </svg>
        </span>
        <span class="ptc__stat-label">{{ statLabel(s.code) }}</span>
        <strong>{{ formatStatValue(s.value) }}</strong>
      </div>
    </div>

    <footer class="ptc__foot">
      <span>{{ tagLine || "player card" }}</span>
      <span>npmrungame.com</span>
    </footer>
  </div>
</template>

<style scoped>
.ptc {
  position: relative;
  width: 540px;
  min-height: 760px;
  overflow: hidden;
  border-radius: 1.5rem;
  color: color-mix(in oklab, #f8fafc var(--tn), #0f172a);
  isolation: isolate;
  background: color-mix(in srgb, #071018 var(--dk), #fff);
  font-family:
    "Segoe UI",
    system-ui,
    -apple-system,
    Roboto,
    "Helvetica Neue",
    Arial,
    sans-serif;
  box-shadow:
    0 0 0 3px rgba(102, 192, 244, 0.55),
    0 18px 40px rgb(0 0 0 / calc(0.45 * var(--sh)));
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  padding: 1.15rem 1.15rem 1rem;
}

.ptc[data-platform="psn"] {
  box-shadow:
    0 0 0 3px rgba(0, 112, 209, 0.65),
    0 18px 40px rgb(0 0 0 / calc(0.45 * var(--sh)));
}

.ptc[data-platform="xbox"] {
  box-shadow:
    0 0 0 3px rgba(16, 124, 16, 0.7),
    0 18px 40px rgb(0 0 0 / calc(0.45 * var(--sh)));
}

.ptc__shine {
  position: absolute;
  inset: -25% -35%;
  z-index: 4;
  pointer-events: none;
  background: linear-gradient(
    118deg,
    transparent 42%,
    rgb(var(--ink) / 0.1) 49%,
    transparent 56%
  );
}

.ptc__hero {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: 58%;
  z-index: 0;
  overflow: hidden;
  border-radius: 1.5rem 1.5rem 0 0;
  background: linear-gradient(160deg, color-mix(in srgb, #0b1a28 var(--dk), #fff), color-mix(in srgb, #071018 var(--dk), #fff));
}

.ptc[data-platform="psn"] .ptc__hero {
  background: linear-gradient(160deg, color-mix(in srgb, #0a1630 var(--dk), #fff), color-mix(in srgb, #071018 var(--dk), #fff));
}

.ptc[data-platform="xbox"] .ptc__hero {
  background: linear-gradient(160deg, color-mix(in srgb, #0a1f0c var(--dk), #fff), color-mix(in srgb, #071018 var(--dk), #fff));
}

.ptc__hero-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center top;
  display: block;
}

.ptc__hero-fb {
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  color: color-mix(in oklab, rgba(125, 211, 252, 0.35) var(--tk), rgb(11 18 32 / 0.55));
  background:
    radial-gradient(
      ellipse 70% 55% at 50% 40%,
      rgba(56, 189, 248, 0.2),
      transparent 65%
    ),
    linear-gradient(160deg, color-mix(in srgb, #0b1a28 var(--dk), #fff), color-mix(in srgb, #071018 var(--dk), #fff));
}

.ptc[data-platform="psn"] .ptc__hero-fb {
  color: color-mix(in oklab, rgba(147, 197, 253, 0.35) var(--tk), rgb(11 18 32 / 0.55));
  background:
    radial-gradient(
      ellipse 70% 55% at 50% 40%,
      rgba(37, 99, 235, 0.25),
      transparent 65%
    ),
    linear-gradient(160deg, color-mix(in srgb, #0a1630 var(--dk), #fff), color-mix(in srgb, #071018 var(--dk), #fff));
}

.ptc[data-platform="xbox"] .ptc__hero-fb {
  color: color-mix(in oklab, rgba(154, 230, 154, 0.4) var(--tk), rgb(11 18 32 / 0.6));
  background:
    radial-gradient(
      ellipse 70% 55% at 50% 40%,
      rgba(16, 124, 16, 0.3),
      transparent 65%
    ),
    linear-gradient(160deg, color-mix(in srgb, #0a1f0c var(--dk), #fff), color-mix(in srgb, #071018 var(--dk), #fff));
}

.ptc__hero-logo {
  width: 9rem;
  height: 9rem;
  opacity: 0.9;
}

.ptc__hero-veil {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    180deg,
    rgb(7 16 24 / 0.12) 0%,
    rgb(7 16 24 / 0.2) 42%,
    rgb(7 16 24 / 0.9) 78%,
    #071018 100%
  );
}

.ptc__rating {
  position: relative;
  z-index: 2;
  align-self: flex-start;
  display: grid;
  justify-items: center;
  gap: 0.2rem;
  min-width: 5.2rem;
  max-width: 7.5rem;
  padding: 0.55rem 0.65rem 0.6rem;
  border-radius: 0.9rem;
  background: color-mix(in srgb, rgba(7, 16, 24, 0.78) var(--dk), rgb(255 255 255 / 0.78));
  border: 1px solid rgb(var(--ink) / 0.18);
  backdrop-filter: blur(6px);
  text-shadow: 0 2px 8px rgb(0 0 0 / calc(0.45 * var(--sh)));
}

.ptc__rating em {
  font-style: normal;
  font-size: 3rem;
  font-weight: 900;
  line-height: 0.9;
  letter-spacing: -0.05em;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}

.ptc__rating span {
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.02em;
  line-height: 1.2;
  text-align: center;
  color: color-mix(in oklab, #7dd3fc var(--ck), #056a8c);
}

.ptc[data-platform="psn"] .ptc__rating span {
  color: color-mix(in oklab, #93c5fd var(--ck), #2b639c);
}

.ptc[data-platform="xbox"] .ptc__rating span {
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
}

.ptc__plat {
  position: absolute;
  top: 1.05rem;
  right: 1.05rem;
  z-index: 2;
  display: grid;
  place-items: center;
  width: 3.35rem;
  height: 3.35rem;
  border-radius: 1rem;
  background: color-mix(in srgb, rgba(7, 16, 24, 0.82) var(--dk), rgb(255 255 255 / 0.82));
  border: 1px solid rgba(125, 211, 252, 0.45);
  color: color-mix(in oklab, #7dd3fc var(--ck), #056a8c);
  overflow: visible;
  box-shadow: 0 6px 18px rgb(0 0 0 / calc(0.35 * var(--sh)));
}

.ptc[data-platform="psn"] .ptc__plat {
  color: color-mix(in oklab, #93c5fd var(--ck), #2b639c);
  border-color: rgba(147, 197, 253, 0.5);
}

.ptc[data-platform="xbox"] .ptc__plat {
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
  border-color: rgba(16, 124, 16, 0.55);
}

.ptc__plat svg {
  width: 1.85rem;
  height: 1.85rem;
  display: block;
  overflow: visible;
}

.ptc__meta {
  position: relative;
  z-index: 2;
  margin-top: auto;
  text-align: center;
  text-shadow: 0 2px 12px rgb(0 0 0 / calc(0.7 * var(--sh)));
}

.ptc__brand {
  margin: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  color: color-mix(in oklab, #7dd3fc var(--ck), #056a8c);
  font-size: 0.78rem;
  font-weight: 800;
  letter-spacing: 0.04em;
}

.ptc[data-platform="psn"] .ptc__brand {
  color: color-mix(in oklab, #93c5fd var(--ck), #2b639c);
}

.ptc[data-platform="xbox"] .ptc__brand {
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
}

.ptc__brand svg {
  width: 1.15rem;
  height: 1.15rem;
  flex-shrink: 0;
  overflow: visible;
}

.ptc__brand em {
  font-style: normal;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-weight: 700;
}

.ptc__meta h2 {
  margin: 0.35rem 0 0;
  font-size: 2rem;
  font-weight: 900;
  letter-spacing: -0.03em;
  line-height: 1.1;
  text-transform: uppercase;
}

.ptc__title {
  margin: 0.4rem 0 0;
  display: inline-block;
  padding: 0.28rem 0.75rem;
  border-radius: 999px;
  background: rgba(102, 192, 244, 0.14);
  border: 1px solid rgba(102, 192, 244, 0.35);
  color: color-mix(in oklab, #7dd3fc var(--ck), #056a8c);
  font-size: 0.9rem;
  font-weight: 800;
  letter-spacing: 0.02em;
}

.ptc[data-platform="psn"] .ptc__title {
  background: rgba(0, 112, 209, 0.2);
  border-color: rgba(94, 179, 255, 0.4);
  color: color-mix(in oklab, #93c5fd var(--ck), #2b639c);
}

.ptc[data-platform="xbox"] .ptc__title {
  background: rgba(16, 124, 16, 0.22);
  border-color: rgba(16, 124, 16, 0.45);
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
}

.ptc__stats {
  position: relative;
  z-index: 2;
  margin-top: 1rem;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.55rem;
  padding-top: 0.9rem;
  border-top: 1px solid rgb(var(--ink) / 0.14);
}

.ptc__stat {
  display: grid;
  justify-items: center;
  gap: 0.28rem;
  min-width: 0;
  padding: 0.7rem 0.4rem 0.75rem;
  border-radius: 0.85rem;
  background: color-mix(in srgb, rgba(8, 12, 22, 0.62) var(--dk), rgb(255 255 255 / 0.62));
  border: 1px solid rgb(var(--ink) / 0.1);
}

.ptc__stat-ico {
  display: grid;
  place-items: center;
  width: 1.55rem;
  height: 1.55rem;
  color: color-mix(in oklab, #7dd3fc var(--ck), #056a8c);
}

.ptc[data-platform="psn"] .ptc__stat-ico {
  color: color-mix(in oklab, #93c5fd var(--ck), #2b639c);
}

.ptc[data-platform="xbox"] .ptc__stat-ico {
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
}

.ptc__stat-ico svg {
  width: 1.15rem;
  height: 1.15rem;
  display: block;
}

.ptc__stat-label {
  font-size: 0.68rem;
  font-weight: 750;
  letter-spacing: 0.01em;
  line-height: 1.2;
  text-align: center;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  max-width: 100%;
}

.ptc__stat strong {
  font-size: 1.28rem;
  font-weight: 900;
  letter-spacing: -0.03em;
  color: color-mix(in oklab, #f8fafc var(--tn), #0f172a);
  line-height: 1;
  font-variant-numeric: tabular-nums;
}

.ptc__foot {
  position: relative;
  z-index: 2;
  margin-top: 0.75rem;
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
  font-size: 0.7rem;
  font-weight: 750;
}
</style>
