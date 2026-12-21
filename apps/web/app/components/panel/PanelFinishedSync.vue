<script setup lang="ts">
/**
 * Özet sayfası: platformlarda bitirdiği halde "Bitirdiklerim"de olmayan oyunlar (geç katılan / platformu sonradan bağlayan).
 * Tarama sunucuda (GET /api/library/finished-sync), arka planda yüklenir; bulunmazsa hiç görünmez.
 * "Şimdi değil" bu oyunları bu tarayıcıda gizler; yeni bir oyun bulunursa kart yeniden çıkar.
 */
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { EPIC_GAMES_ICON } from "~/utils/panel/panelNav";

type Item = {
  igdbId: number;
  name: string;
  cover: string | null;
  platform: "steam" | "psn" | "xbox" | "epic" | "nintendo";
  minutes: number;
  mainH: number | null;
  source: "all_achievements" | "finale" | "time";
  at: number;
};

const { tx, locale } = useAppLocale();
/** Kalabalıkta açılan listede önce bu kadarı */
const PREVIEW = 6;
/** Bundan fazlası "birçok oyun" diye anlatılır */
const MANY = 4;
const { $auth } = useNuxtApp() as any;
const { waitForAuth } = useAuthReady();

const items = ref<Item[]>([]);
const picked = ref<Set<number>>(new Set());
const open = ref(false);
const showAll = ref(false);
const busy = ref(false);
const added = ref<number | null>(null);
const failed = ref(false);
const hidden = ref<Set<number>>(new Set());
/** Senkron sürerken: kaç oyun işlendi, kaçı eklendi, şu an hangisi */
const prog = ref<{ done: number; total: number; added: number; current: Item[] } | null>(null);
/** Eklenenlerin ilk kapakları (bitti ekranı) */
const doneCovers = ref<(string | null)[]>([]);
/** Gruplar halinde yollanır: ilerleme gerçek olsun, tek istek uzamasın */
const CHUNK = 8;
let uid = "";

/** inList: Bitirdiklerim sayfasında ("listeye git" yok, beklemeden yüklenir); eklenince haber verir */
const props = defineProps<{ inList?: boolean }>();
const emit = defineEmits<{ added: [] }>();

const ICONS: Record<Item["platform"], string> = {
  steam: "mdi-steam",
  psn: "mdi-sony-playstation",
  xbox: "mdi-microsoft-xbox",
  epic: EPIC_GAMES_ICON,
  nintendo: "mdi-nintendo-switch",
};

const dismissKey = () => `finsync:hide:${uid}`;
const visibleItems = computed(() => items.value.filter((i) => !hidden.value.has(i.igdbId)));
const show = computed(() => added.value != null || visibleItems.value.length > 0);
const selected = computed(() => visibleItems.value.filter((i) => picked.value.has(i.igdbId)));
const listed = computed(() => (showAll.value ? visibleItems.value : visibleItems.value.slice(0, PREVIEW)));
const many = computed(() => visibleItems.value.length > MANY);
const dateFmt = computed(() => new Intl.DateTimeFormat(locale.value === "en" ? "en-GB" : "tr-TR", { month: "short", year: "numeric" }));
const allPicked = computed(() => selected.value.length === visibleItems.value.length);
function pickAll() {
  picked.value = allPicked.value ? new Set() : new Set(visibleItems.value.map((i) => i.igdbId));
}

async function call<T>(url: string, body?: Record<string, unknown>): Promise<T> {
  const token = await $auth?.currentUser?.getIdToken?.();
  return (await $fetch(url, { method: body ? "POST" : "GET", body, headers: { Authorization: `Bearer ${token || ""}` }, retry: 0 })) as T;
}

onMounted(async () => {
  uid = (await waitForAuth()) || "";
  if (!uid) return;
  try {
    hidden.value = new Set(JSON.parse(localStorage.getItem(dismissKey()) || "[]"));
  } catch {
    /* bozuk kayıt: yok say */
  }
  // Özetin geri kalanı önce yüklensin
  if (!props.inList) await new Promise((r) => setTimeout(r, 1500));
  const r = await call<{ items: Item[] }>("/api/library/finished-sync").catch(() => null);
  items.value = r?.items || [];
  picked.value = new Set(items.value.map((i) => i.igdbId));
});

const hoursText = (min: number) => `${Math.round(min / 60)} ${tx("panel.finSync.h")}`;
function reason(i: Item) {
  if (i.source === "all_achievements") return tx("panel.finSync.reasonAll");
  if (i.source === "finale") return tx("panel.finSync.reasonFinale");
  return tx("panel.finSync.reasonTime").replace("{p}", hoursText(i.minutes)).replace("{m}", i.mainH ? `${Math.round(i.mainH)} ${tx("panel.finSync.h")}` : "?");
}

function toggle(id: number) {
  const s = new Set(picked.value);
  s.has(id) ? s.delete(id) : s.add(id);
  picked.value = s;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const progPct = computed(() => (prog.value ? Math.round((prog.value.done / Math.max(1, prog.value.total)) * 100) : 0));

async function sync() {
  const list = [...selected.value];
  if (!list.length || busy.value) return;
  busy.value = true;
  failed.value = false;
  open.value = false;
  const covers = list.slice(0, 4).map((i) => i.cover);
  const step = CHUNK;
  prog.value = { done: 0, total: list.length, added: 0, current: list.slice(0, step) };
  try {
    for (let i = 0; i < list.length; i += step) {
      const part = list.slice(i, i + step);
      prog.value = { ...prog.value!, current: part };
      const n = (await call<{ added: string[] }>("/api/library/finished-sync", { ids: part.map((x) => x.igdbId) })).added.length;
      const ids = new Set(part.map((x) => x.igdbId));
      items.value = items.value.filter((x) => !ids.has(x.igdbId));
      prog.value = { ...prog.value!, done: Math.min(list.length, i + part.length), added: prog.value!.added + n };
    }
    await wait(250);
    doneCovers.value = covers;
    added.value = prog.value!.added;
    if (added.value) emit("added");
  } catch {
    // Yarıda kaldı: eklenenler listeden düştü, kalanlar yeniden denenebilir
    failed.value = true;
  } finally {
    busy.value = false;
    prog.value = null;
  }
}

function later() {
  const s = new Set([...hidden.value, ...visibleItems.value.map((i) => i.igdbId)]);
  hidden.value = s;
  try {
    localStorage.setItem(dismissKey(), JSON.stringify([...s].slice(-300)));
  } catch {
    /* gizli sekme */
  }
}
</script>

<template>
  <Transition name="fsync">
    <section v-if="show" class="fsync" :class="{ 'fsync--done': added != null }" aria-live="polite">
      <!-- Eklendi -->
      <div v-if="added != null" class="fsync__row">
        <span class="fsync__ico fsync__ico--ok fsync__pop"><v-icon icon="mdi-check-bold" size="20" /></span>
        <div class="fsync__text">
          <p class="fsync__title">{{ tx("panel.finSync.doneTitle").replace("{n}", String(added)) }}</p>
          <p class="fsync__sub">{{ tx("panel.finSync.doneSub") }}</p>
        </div>
        <span class="fsync__covers fsync__covers--static" aria-hidden="true">
          <span v-for="(c, n) in doneCovers" :key="n" class="fsync__cover" :style="{ zIndex: 10 - n }">
            <img v-if="c" :src="c" alt="" referrerpolicy="no-referrer" />
          </span>
        </span>
        <div class="fsync__actions">
          <NuxtLink v-if="!inList" to="/dashboard/completed" class="fsync__btn fsync__btn--ghost">
            {{ tx("panel.finSync.open") }}
            <v-icon icon="mdi-chevron-right" size="16" />
          </NuxtLink>
          <button type="button" class="fsync__x" :aria-label="tx('panel.finSync.close')" @click="added = null">
            <v-icon icon="mdi-close" size="18" />
          </button>
        </div>
      </div>

      <!-- Senkron sürüyor -->
      <div v-else-if="prog" class="fsync__busy">
        <div class="fsync__row">
          <span class="fsync__ico"><v-icon icon="mdi-sync" size="20" class="fsync__spin" /></span>
          <div class="fsync__text">
            <p class="fsync__title">{{ tx("panel.finSync.syncingTitle") }}</p>
            <p class="fsync__sub">{{ tx("panel.finSync.syncing").replace("{d}", String(prog.done)).replace("{t}", String(prog.total)) }}</p>
          </div>
          <TransitionGroup name="fsync-cov" tag="span" class="fsync__covers fsync__covers--static" aria-hidden="true">
            <span v-for="(i, n) in prog.current.slice(0, 4)" :key="i.igdbId" class="fsync__cover" :style="{ zIndex: 10 - n }">
              <img v-if="i.cover" :src="i.cover" alt="" referrerpolicy="no-referrer" />
            </span>
          </TransitionGroup>
          <strong class="fsync__pct">%{{ progPct }}</strong>
        </div>
        <div class="fsync__bar" role="progressbar" :aria-valuenow="progPct" aria-valuemin="0" aria-valuemax="100">
          <span :style="{ width: `${progPct}%` }" />
        </div>
        <p class="fsync__now">
          <v-icon icon="mdi-plus-circle-outline" size="13" />
          {{ prog.current.map((i) => i.name).join(" · ") }}
        </p>
      </div>

      <!-- Öneri -->
      <template v-else>
        <div class="fsync__row">
          <span class="fsync__ico"><v-icon icon="mdi-flag-checkered" size="20" /></span>
          <div class="fsync__text">
            <p class="fsync__title">
              {{ many ? tx("panel.finSync.titleMany") : tx("panel.finSync.title").replace("{n}", String(visibleItems.length)) }}
              <span v-if="many" class="fsync__count">{{ visibleItems.length }}</span>
            </p>
            <p class="fsync__sub">{{ many ? tx("panel.finSync.subMany").replace("{n}", String(visibleItems.length)) : tx("panel.finSync.sub") }}</p>
          </div>
          <button type="button" class="fsync__covers" :aria-expanded="open" :aria-label="tx('panel.finSync.review')" @click="open = !open">
            <span v-for="(i, n) in visibleItems.slice(0, 4)" :key="i.igdbId" class="fsync__cover" :style="{ zIndex: 10 - n }">
              <img v-if="i.cover" :src="i.cover" alt="" loading="lazy" referrerpolicy="no-referrer" />
            </span>
            <span v-if="visibleItems.length > 4" class="fsync__more">+{{ visibleItems.length - 4 }}</span>
          </button>
          <div class="fsync__actions">
            <button type="button" class="fsync__btn" :disabled="busy || !selected.length" @click="sync">
              <v-icon icon="mdi-sync" size="16" />
              {{ selected.length === visibleItems.length ? tx("panel.finSync.syncAll") : tx("panel.finSync.syncN").replace("{n}", String(selected.length)) }}
            </button>
            <button type="button" class="fsync__btn fsync__btn--ghost" @click="open = !open">
              {{ tx("panel.finSync.review") }}
              <v-icon :icon="open ? 'mdi-chevron-up' : 'mdi-chevron-down'" size="16" />
            </button>
            <button type="button" class="fsync__x" :title="tx('panel.finSync.later')" :aria-label="tx('panel.finSync.later')" @click="later()">
              <v-icon icon="mdi-close" size="18" />
            </button>
          </div>
        </div>

        <p v-if="failed" class="fsync__err">{{ tx("panel.finSync.fail") }}</p>

        <div class="fsync__drawer" :class="{ 'fsync__drawer--open': open }">
          <div class="fsync__drawer-inner">
          <div v-if="many" class="fsync__tools">
            <span>{{ tx("panel.finSync.dateHint") }}</span>
            <button type="button" class="fsync__link" @click="pickAll">
              {{ allPicked ? tx("panel.finSync.pickNone") : tx("panel.finSync.pickAll") }}
            </button>
          </div>
          <ul class="fsync__list">
            <li v-for="i in listed" :key="i.igdbId">
              <label class="fsync__item" :class="{ 'fsync__item--off': !picked.has(i.igdbId) }">
                <input type="checkbox" :checked="picked.has(i.igdbId)" @change="toggle(i.igdbId)" />
                <span class="fsync__check"><v-icon icon="mdi-check" size="14" /></span>
                <span class="fsync__thumb">
                  <img v-if="i.cover" :src="i.cover" alt="" loading="lazy" referrerpolicy="no-referrer" />
                </span>
                <span class="fsync__meta">
                  <span class="fsync__name">{{ i.name }}</span>
                  <span class="fsync__why">
                    <v-icon :icon="ICONS[i.platform]" size="13" />
                    {{ reason(i) }}
                  </span>
                  <span class="fsync__date">
                    <v-icon icon="mdi-calendar-check-outline" size="12" />
                    {{ dateFmt.format(new Date(i.at)) }}
                  </span>
                </span>
              </label>
            </li>
          </ul>
          <button v-if="visibleItems.length > PREVIEW" type="button" class="fsync__all" @click="showAll = !showAll">
            {{ showAll ? tx("panel.finSync.showLess") : tx("panel.finSync.showAll").replace("{n}", String(visibleItems.length)) }}
            <v-icon :icon="showAll ? 'mdi-chevron-up' : 'mdi-chevron-down'" size="16" />
          </button>
          </div>
        </div>
      </template>
    </section>
  </Transition>
</template>

<style scoped>
.fsync {
  --fs: var(--panel-accent, #69f0ae);
  margin: 1.15rem 0;
  padding: 0.85rem 0.95rem;
  border-radius: 1.05rem;
  border: 1px solid color-mix(in srgb, var(--fs) 30%, transparent);
  background:
    radial-gradient(120% 140% at 0% 0%, color-mix(in srgb, var(--fs) 13%, transparent), transparent 55%),
    var(--panel-card, #0c1220);
}

.fsync__row {
  display: flex;
  align-items: center;
  gap: 0.8rem;
}

.fsync__ico {
  flex: none;
  display: grid;
  place-items: center;
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 0.8rem;
  color: var(--fs);
  background: color-mix(in srgb, var(--fs) 15%, transparent);
}

.fsync__text {
  min-width: 0;
  flex: 1;
}

.fsync__title {
  margin: 0;
  font-weight: 700;
  font-size: 0.95rem;
  line-height: 1.3;
}

.fsync__sub {
  margin: 0.1rem 0 0;
  font-size: 0.8rem;
  opacity: 0.7;
  line-height: 1.35;
}

.fsync__covers {
  flex: none;
  display: flex;
  align-items: center;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
}

.fsync__cover {
  position: relative;
  width: 2.1rem;
  height: 2.8rem;
  margin-left: -0.6rem;
  border-radius: 0.45rem;
  overflow: hidden;
  background: color-mix(in srgb, var(--fs) 18%, #111827);
  box-shadow: 0 0 0 2px var(--panel-card, #0c1220);
  transition: transform 0.2s ease;
}

.fsync__cover:first-child {
  margin-left: 0;
}

.fsync__covers:hover .fsync__cover {
  transform: translateY(-2px);
}

.fsync__cover img,
.fsync__thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.fsync__more {
  margin-left: 0.35rem;
  font-size: 0.75rem;
  font-weight: 700;
  opacity: 0.75;
}

.fsync__actions {
  flex: none;
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.fsync__btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  height: 2.1rem;
  padding: 0 0.85rem;
  border-radius: 0.65rem;
  border: 1px solid transparent;
  font-size: 0.8rem;
  font-weight: 700;
  white-space: nowrap;
  color: #04120b;
  background: var(--fs);
  text-decoration: none;
  transition: filter 0.15s ease, opacity 0.15s ease;
}

.fsync__btn:hover:not(:disabled) {
  filter: brightness(1.08);
}

.fsync__btn:disabled {
  opacity: 0.55;
  cursor: default;
}

.fsync__btn--ghost {
  color: inherit;
  background: transparent;
  border-color: color-mix(in srgb, currentColor 18%, transparent);
}

.fsync__btn--ghost:hover {
  border-color: color-mix(in srgb, var(--fs) 50%, transparent);
  color: var(--fs);
  filter: none;
}

.fsync__x {
  display: grid;
  place-items: center;
  width: 2.1rem;
  height: 2.1rem;
  border-radius: 0.65rem;
  border: 0;
  background: transparent;
  opacity: 0.6;
  color: inherit;
}

.fsync__x:hover {
  opacity: 1;
  background: color-mix(in srgb, currentColor 8%, transparent);
}

.fsync__err {
  margin: 0.5rem 0 0;
  font-size: 0.8rem;
  color: rgb(var(--v-theme-error));
}

.fsync__drawer {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows 0.28s ease;
}

.fsync__drawer--open {
  grid-template-rows: 1fr;
}

.fsync__drawer-inner {
  min-height: 0;
  overflow: hidden;
}

.fsync__drawer--open .fsync__drawer-inner {
  padding-top: 0.8rem;
}

.fsync__tools {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.55rem;
  font-size: 0.75rem;
  opacity: 0.85;
}

.fsync__tools span {
  opacity: 0.75;
}

.fsync__link {
  flex: none;
  border: 0;
  background: none;
  padding: 0;
  font-weight: 700;
  font-size: 0.75rem;
  color: var(--fs);
}

.fsync__count {
  display: inline-grid;
  place-items: center;
  min-width: 1.6rem;
  height: 1.25rem;
  margin-left: 0.3rem;
  padding: 0 0.4rem;
  border-radius: 999px;
  font-size: 0.72rem;
  vertical-align: 0.1rem;
  color: #04120b;
  background: var(--fs);
}

.fsync__date {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  font-size: 0.7rem;
  opacity: 0.55;
}

.fsync__all {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.25rem;
  width: 100%;
  margin-top: 0.5rem;
  padding: 0.45rem;
  border-radius: 0.65rem;
  border: 1px dashed color-mix(in srgb, var(--fs) 35%, transparent);
  background: transparent;
  color: var(--fs);
  font-size: 0.78rem;
  font-weight: 700;
}

.fsync__all:hover {
  background: color-mix(in srgb, var(--fs) 7%, transparent);
}

.fsync__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.45rem;
}

.fsync__item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.45rem 0.55rem;
  border-radius: 0.75rem;
  border: 1px solid color-mix(in srgb, var(--fs) 22%, transparent);
  background: color-mix(in srgb, var(--fs) 5%, transparent);
  cursor: pointer;
  transition: opacity 0.15s ease, border-color 0.15s ease;
}

.fsync__item input {
  position: absolute;
  opacity: 0;
  pointer-events: none;
}

.fsync__item:has(input:focus-visible) {
  outline: 2px solid var(--fs);
  outline-offset: 2px;
}

.fsync__item--off {
  opacity: 0.5;
  border-color: color-mix(in srgb, currentColor 12%, transparent);
  background: transparent;
}

.fsync__check {
  flex: none;
  display: grid;
  place-items: center;
  width: 1.15rem;
  height: 1.15rem;
  border-radius: 0.35rem;
  color: #04120b;
  background: var(--fs);
}

.fsync__item--off .fsync__check {
  color: transparent;
  background: transparent;
  box-shadow: inset 0 0 0 1.5px color-mix(in srgb, currentColor 35%, transparent);
}

.fsync__thumb {
  flex: none;
  width: 2rem;
  height: 2.65rem;
  border-radius: 0.4rem;
  overflow: hidden;
  background: color-mix(in srgb, var(--fs) 15%, #111827);
}

.fsync__meta {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.fsync__name {
  font-size: 0.85rem;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fsync__why {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.72rem;
  opacity: 0.7;
}

.fsync__ico--ok {
  color: #04120b;
  background: var(--fs);
}

.fsync__busy {
  display: grid;
  gap: 0.65rem;
}

.fsync__spin {
  animation: fsync-spin 1s linear infinite;
}

@keyframes fsync-spin {
  to {
    transform: rotate(360deg);
  }
}

.fsync__pct {
  flex: none;
  min-width: 3.2rem;
  text-align: right;
  font-size: 1.15rem;
  font-weight: 900;
  font-variant-numeric: tabular-nums;
  color: var(--fs);
}

.fsync__bar {
  position: relative;
  height: 0.45rem;
  border-radius: 999px;
  overflow: hidden;
  background: color-mix(in srgb, var(--fs) 14%, transparent);
}

.fsync__bar span {
  position: absolute;
  inset: 0 auto 0 0;
  border-radius: inherit;
  background: linear-gradient(90deg, color-mix(in srgb, var(--fs) 70%, #22d3ee), var(--fs));
  transition: width 0.35s ease;
}

.fsync__bar span::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(90deg, transparent, rgb(255 255 255 / 0.35), transparent);
  animation: fsync-shine 1.2s ease-in-out infinite;
}

@keyframes fsync-shine {
  from {
    transform: translateX(-100%);
  }
  to {
    transform: translateX(100%);
  }
}

.fsync__now {
  margin: 0;
  display: flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.75rem;
  opacity: 0.65;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fsync__covers--static {
  cursor: default;
}

.fsync__pop {
  animation: fsync-pop 0.45s cubic-bezier(0.34, 1.56, 0.64, 1);
}

@keyframes fsync-pop {
  from {
    transform: scale(0.4);
    opacity: 0;
  }
}

.fsync-cov-enter-active,
.fsync-cov-leave-active {
  transition: opacity 0.25s ease, transform 0.25s ease;
}

.fsync-cov-enter-from {
  opacity: 0;
  transform: translateY(6px);
}

.fsync-cov-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

.fsync-cov-leave-active {
  position: absolute;
}

@media (prefers-reduced-motion: reduce) {
  .fsync__spin,
  .fsync__bar span::after,
  .fsync__pop {
    animation: none;
  }
}

.fsync-enter-active,
.fsync-leave-active {
  transition: opacity 0.3s ease, transform 0.3s ease;
}

.fsync-enter-from,
.fsync-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

@media (max-width: 760px) {
  .fsync__row {
    flex-wrap: wrap;
  }

  .fsync__text {
    flex-basis: calc(100% - 3.4rem);
  }

  .fsync__covers {
    order: 3;
  }

  .fsync__actions {
    order: 4;
    flex: 1;
    justify-content: flex-end;
  }

  .fsync--done .fsync__actions {
    flex-basis: 100%;
  }

  .fsync__list {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 420px) {
  .fsync__covers {
    display: none;
  }

  .fsync__actions {
    flex-basis: 100%;
  }

  .fsync__actions .fsync__btn:first-child {
    flex: 1;
    justify-content: center;
  }
}
</style>
