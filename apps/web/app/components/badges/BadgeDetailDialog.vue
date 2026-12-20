<script setup lang="ts">
/**
 * Rozet detayı: büyük kart + kademe merdiveni (eşik, sahiplik yüzdesi) + rozete sahip oyuncular.
 * Veri: /api/badges/board (Redis) — Firestore'a gitmez.
 */
import BadgeCard from "~/components/badges/BadgeCard.vue";
import BadgeMedal from "~/components/badges/BadgeMedal.vue";
import {
  BADGE_BY_ID,
  isSingle,
  rarityPct,
  thresholdLabel,
  TIER_NAMES,
  TIER_NAMES_EN,
  type BadgeEntry,
} from "~/utils/badges/badges";

const props = defineProps<{ id: string | null; entry?: BadgeEntry | null; ownerName?: string | null }>();
const emit = defineEmits<{ close: [] }>();

const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const { board, load } = useBadgeBoard();

const open = computed({
  get: () => !!props.id,
  set: (v) => {
    if (!v) emit("close");
  },
});
watch(
  () => props.id,
  (id) => {
    if (id) void load();
  },
  { immediate: true }
);

const def = computed(() => (props.id ? BADGE_BY_ID[props.id] : undefined));
const myT = computed(() => Number(props.entry?.t || 0));
const holders = computed(() => (props.id ? board.value?.badges?.[props.id]?.holders || [] : []));
const shown = ref(24);
watch(
  () => props.id,
  () => (shown.value = 24)
);

const ladder = computed(() => {
  const d = def.value;
  if (!d) return [];
  return d.tiers.map((_, i) => {
    const t = i + 1;
    const pct = rarityPct(board.value, d.id, t);
    return {
      t,
      name: d.special
        ? en.value ? "Special" : "Özel"
        : isSingle(d)
          ? en.value ? "Earned" : "Kazanıldı"
          : (en.value ? TIER_NAMES_EN : TIER_NAMES)[t],
      req: thresholdLabel(d, i, en.value),
      unit: d.tierLabels ? "" : (en.value ? d.unitEn : d.unit) || "",
      pct,
      count: board.value?.badges?.[d.id]?.counts?.[i] ?? 0,
      mine: myT.value >= t,
    };
  });
});

const shareText = (p: number | null) => {
  if (p == null) return "—";
  return p < 1 ? pctText(p.toFixed(1)) : pctText(Math.round(p));
};
const reqText = (r: { req: string; unit: string }) => (r.unit === "₺" ? `₺${r.req}` : `${r.req} ${r.unit}`.trim());
const tierLabel = (t: number) => {
  const d = def.value;
  if (!d || isSingle(d)) return "";
  return (en.value ? TIER_NAMES_EN : TIER_NAMES)[t];
};
</script>

<template>
  <v-dialog v-model="open" max-width="860" scrollable>
    <div v-if="def" class="bdd">
      <button type="button" class="bdd__x" :aria-label="en ? 'Close' : 'Kapat'" @click="emit('close')">
        <v-icon icon="mdi-close" size="22" />
      </button>

      <div class="bdd__grid">
        <div class="bdd__card">
          <p v-if="ownerName" class="bdd__owner">{{ ownerName }}</p>
          <BadgeCard :def="def" :entry="entry || null" :rarity="rarityPct(board, def.id, myT)" />
        </div>

        <div class="bdd__side">
          <h3 class="bdd__h">
            <v-icon icon="mdi-stairs-up" size="18" />
            {{ en ? "Tiers" : "Kademeler" }}
          </h3>
          <ol class="bdd__ladder">
            <li v-for="r in ladder" :key="r.t" class="bdd__step" :class="{ 'bdd__step--mine': r.mine }">
              <BadgeMedal :id="def.id" :t="r.t" :size="34" :title="false" />
              <span class="bdd__step-main">
                <strong>{{ r.name }}</strong>
                <small>{{ reqText(r) }}</small>
              </span>
              <span class="bdd__step-pct" :title="`${r.count} ${en ? 'players' : 'oyuncu'}`">
                {{ shareText(r.pct) }}
                <small>{{ en ? "have it" : "sahip" }}</small>
              </span>
              <v-icon v-if="r.mine" icon="mdi-check-decagram" size="18" class="bdd__step-ok" />
            </li>
          </ol>

          <h3 class="bdd__h">
            <v-icon icon="mdi-account-group-outline" size="18" />
            {{ en ? "Holders" : "Kazananlar" }}
            <span class="bdd__count">{{ holders.length }}</span>
          </h3>
          <p v-if="!board?.atMs" class="bdd__empty">
            {{ en ? "The leaderboard is being prepared — check back soon." : "Kazananlar listesi hazırlanıyor — birazdan burada." }}
          </p>
          <p v-else-if="!holders.length" class="bdd__empty">
            {{ en ? "No one has earned this yet — be the first!" : "Henüz kimse kazanmadı — ilk sen ol!" }}
          </p>
          <ul v-else class="bdd__holders">
            <li v-for="(h, i) in holders.slice(0, shown)" :key="h.uid">
              <NuxtLink :to="`/oyuncu/${h.uid}`" class="bdd__holder" @click="emit('close')">
                <DiscoverAvatar :src="h.photo" :name="h.name" class="bdd__av" />
                <span class="bdd__holder-name">
                  {{ h.name }}
                  <v-icon v-if="i === 0" icon="mdi-crown" size="14" class="bdd__crown" :title="en ? 'Top holder' : 'Zirvede'" />
                </span>
                <span v-if="tierLabel(h.t)" class="bdd__holder-tier">{{ tierLabel(h.t) }}</span>
                <BadgeMedal :id="def.id" :t="h.t" :size="24" />
              </NuxtLink>
            </li>
          </ul>
          <button v-if="holders.length > shown" type="button" class="bdd__more" @click="shown += 24">
            {{ en ? "Show more" : "Daha fazla göster" }} ({{ holders.length - shown }})
          </button>
        </div>
      </div>
    </div>
  </v-dialog>
</template>

<style scoped>
.bdd {
  position: relative;
  padding: 1.4rem;
  border-radius: 1.4rem;
  border: 1px solid rgb(var(--ink) / 0.1);
  background:
    radial-gradient(80% 60% at 0% 0%, color-mix(in srgb, rgb(52 211 153 / 0.1) var(--gk), rgb(37 99 235 / 0.1)), transparent 60%),
    linear-gradient(180deg, color-mix(in srgb, #0f1726 var(--dk), #fff), color-mix(in srgb, #090e18 var(--dk), #fff));
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  font-family: inherit;
  overflow-y: auto;
  max-height: 88vh;
}

.bdd__x {
  position: absolute;
  top: 0.8rem;
  right: 0.8rem;
  z-index: 3;
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  padding: 0;
  border: 0;
  background: none;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  cursor: pointer;
  transition: color 0.15s ease;
}
.bdd__x:hover,
.bdd__x:focus-visible {
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}

.bdd__grid {
  display: grid;
  grid-template-columns: 260px minmax(0, 1fr);
  gap: 1.5rem;
  align-items: start;
}

.bdd__card {
  align-self: center;
}

.bdd__owner {
  margin: 0 0 0.5rem;
  font-size: 0.75rem;
  font-weight: 800;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}

.bdd__h {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin: 0 0 0.6rem;
  font-size: 0.85rem;
  font-weight: 900;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
}

.bdd__h:not(:first-child) {
  margin-top: 1.3rem;
}

.bdd__count {
  padding: 0.05rem 0.5rem;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.08);
  font-size: 0.72rem;
}

.bdd__ladder {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.bdd__step {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  padding: 0.55rem 0.75rem;
  border-radius: 0.9rem;
  border: 1px solid rgb(var(--ink) / 0.06);
  background: rgb(var(--ink) / 0.03);
}

.bdd__step--mine {
  border-color: color-mix(in srgb, rgb(52 211 153 / 0.35) var(--gk), rgb(37 99 235 / 0.35));
  background: color-mix(in srgb, rgb(52 211 153 / 0.07) var(--gk), rgb(37 99 235 / 0.07));
}

.bdd__step-main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.bdd__step-main strong {
  font-size: 0.9rem;
}

.bdd__step-main small,
.bdd__step-pct small {
  font-size: 0.72rem;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}

.bdd__step-pct {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  font-weight: 900;
  font-size: 0.95rem;
}

.bdd__step-ok {
  color: color-mix(in oklab, #34d399 var(--ck), #02724f);
}

.bdd__empty {
  margin: 0;
  font-size: 0.85rem;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}

.bdd__holders {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: 0.4rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.bdd__holder {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.45rem 0.6rem;
  border-radius: 0.8rem;
  background: rgb(var(--ink) / 0.03);
  color: inherit;
  text-decoration: none;
  transition: background 0.2s ease;
}

.bdd__holder:hover {
  background: rgb(var(--ink) / 0.07);
}

.bdd__av {
  width: 30px;
  height: 30px;
}

.bdd__holder-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.85rem;
  font-weight: 750;
}

.bdd__crown {
  color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01);
}

.bdd__holder-tier {
  font-size: 0.68rem;
  font-weight: 800;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}

.bdd__more {
  margin-top: 0.6rem;
  padding: 0.4rem 0.9rem;
  border-radius: 999px;
  border: 1px solid rgb(var(--ink) / 0.12);
  background: transparent;
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
  font-size: 0.8rem;
  font-weight: 700;
  cursor: pointer;
}

@media (max-width: 720px) {
  .bdd__grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .bdd__card {
    max-width: 280px;
    margin: 0 auto;
    width: 100%;
  }
}
</style>
