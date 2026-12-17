<script setup lang="ts">
/**
 * Panelde "Yeni rozet!" kutlaması.
 * - Panel açılınca rozetler 30 dk'dan eskiyse sunucuda tazelenir (POST /api/badges/me).
 * - Görülen kademeler localStorage'da (cihaz başına); yeni kademe varsa bir kez gösterilir.
 * - İlk kez: o ana kadar kazanılanların özeti.
 */
import { doc, getDoc, type Firestore } from "firebase/firestore";
import BadgeMedal from "~/components/badges/BadgeMedal.vue";
import {
  BADGE_BY_ID,
  badgeXpFor,
  isSingle,
  parseBadgeMap,
  TIER_NAMES,
  TIER_NAMES_EN,
  type BadgeMap,
} from "~/utils/badges";
import store from "~/store/store";

const STALE_MS = 30 * 60 * 1000;
const seenKey = (uid: string) => `npmrungame.badges.seen.${uid}`;

const { $firestore, $auth } = useNuxtApp() as any;
const { waitForAuth } = useAuthReady();
const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const _store = store();
const route = useRoute();

type Item = { id: string; t: number };
const items = ref<Item[]>([]);
const firstTime = ref(false);
const open = ref(false);
let uidRef = "";

const lead = computed(() => items.value[0] || null);
const gainedXp = computed(() =>
  items.value.reduce((s, it) => {
    const d = BADGE_BY_ID[it.id];
    return d ? s + badgeXpFor(d, it.t) : s;
  }, 0)
);

function label(it: Item) {
  const d = BADGE_BY_ID[it.id];
  if (!d) return "";
  const name = en.value ? d.nameEn : d.name;
  if (isSingle(d)) return name;
  return `${name} · ${(en.value ? TIER_NAMES_EN : TIER_NAMES)[it.t]}`;
}

function readSeen(uid: string): Record<string, number> | null {
  try {
    const raw = localStorage.getItem(seenKey(uid));
    return raw ? (JSON.parse(raw) as Record<string, number>) : null;
  } catch {
    return null;
  }
}

function writeSeen(uid: string, map: BadgeMap) {
  const out: Record<string, number> = {};
  for (const [id, e] of Object.entries(map)) if (e.t > 0) out[id] = e.t;
  try {
    localStorage.setItem(seenKey(uid), JSON.stringify(out));
  } catch {
    /* ignore */
  }
}

function check(uid: string, map: BadgeMap) {
  const seen = readSeen(uid);
  const earned = Object.entries(map).filter(([, e]) => e.t > 0);
  const fresh: Item[] = seen
    ? earned.filter(([id, e]) => e.t > (seen[id] || 0)).map(([id, e]) => ({ id, t: e.t }))
    : earned.map(([id, e]) => ({ id, t: e.t }));
  if (!fresh.length) {
    if (!seen) writeSeen(uid, map);
    return;
  }
  fresh.sort((a, b) => badgeXpFor(BADGE_BY_ID[b.id]!, b.t) - badgeXpFor(BADGE_BY_ID[a.id]!, a.t));
  items.value = fresh;
  firstTime.value = !seen;
  open.value = true;
  writeSeen(uid, map);
}

async function refreshFromServer(uid: string) {
  const token = await $auth?.currentUser?.getIdToken?.().catch(() => null);
  if (!token) return null;
  try {
    await $fetch("/api/badges/me", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
    const fs = $firestore as Firestore | undefined;
    if (!fs) return null;
    const snap = await getDoc(doc(fs, "registered_users", uid));
    const d = (snap.data() || {}) as Record<string, any>;
    if (_store.user) {
      _store.setUser({ ..._store.user, badges: d.badges || {}, badgeXp: d.badgeXp, badgeLevel: d.badgeLevel, badgesUpdatedAtMs: d.badgesUpdatedAtMs });
    }
    return parseBadgeMap(d.badges);
  } catch {
    return null;
  }
}

onMounted(async () => {
  const uid = String(_store.user?.uid || "").trim() || (await waitForAuth()) || "";
  if (!uid) return;
  uidRef = uid;
  const u = (_store.user || {}) as Record<string, any>;
  let map = parseBadgeMap(u.badges);
  if (Date.now() - Number(u.badgesUpdatedAtMs || 0) > STALE_MS) {
    map = (await refreshFromServer(uid)) || map;
  }
  check(uid, map);
});

// Rozetler sayfası taze hesap getirince de kontrol et
watch(
  () => (_store.user as any)?.badges,
  (b) => {
    if (uidRef && b && !open.value) check(uidRef, parseBadgeMap(b));
  }
);

function close() {
  open.value = false;
}

function goBadges() {
  open.value = false;
  if (route.path !== "/dashboard/rozetler") void navigateTo("/dashboard/rozetler");
}
</script>

<template>
  <Teleport to="body">
    <transition name="bcel">
      <div v-if="open && lead" class="bcel" role="dialog" aria-modal="true" @click.self="close">
        <div class="bcel__card">
          <span class="bcel__rays" aria-hidden="true" />
          <span class="bcel__confetti" aria-hidden="true">
            <i v-for="i in 18" :key="i" :style="{ '--i': i }" />
          </span>

          <p class="bcel__eyebrow">
            <v-icon icon="mdi-party-popper" size="16" />
            {{
              firstTime
                ? en ? "Your badges are here" : "Rozetlerin hazır"
                : items.length > 1
                  ? en ? `${items.length} new badges!` : `${items.length} yeni rozet!`
                  : en ? "New badge!" : "Yeni rozet!"
            }}
          </p>

          <div class="bcel__medal">
            <BadgeMedal :id="lead.id" :t="lead.t" :size="132" :title="false" />
          </div>

          <h2 class="bcel__title">{{ label(lead) }}</h2>
          <p class="bcel__xp">+{{ gainedXp }} XP</p>

          <div v-if="items.length > 1" class="bcel__more">
            <BadgeMedal v-for="it in items.slice(1, 9)" :key="it.id" :id="it.id" :t="it.t" :size="34" />
            <span v-if="items.length > 9" class="bcel__plus">+{{ items.length - 9 }}</span>
          </div>

          <div class="bcel__actions">
            <button type="button" class="bcel__btn bcel__btn--ok" @click="goBadges">
              <v-icon icon="mdi-medal-outline" size="18" />
              {{ en ? "See my badges" : "Rozetlerime bak" }}
            </button>
            <button type="button" class="bcel__btn" @click="close">
              {{ en ? "Close" : "Kapat" }}
            </button>
          </div>
        </div>
      </div>
    </transition>
  </Teleport>
</template>

<style scoped>
.bcel {
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: rgb(3 6 12 / 0.72);
  backdrop-filter: blur(6px);
}

.bcel__card {
  position: relative;
  width: min(420px, 100%);
  padding: 2rem 1.5rem 1.5rem;
  border-radius: 1.6rem;
  border: 1px solid rgb(255 255 255 / 0.12);
  background:
    radial-gradient(90% 60% at 50% 0%, rgb(52 211 153 / 0.18), transparent 65%),
    linear-gradient(180deg, #111b2c, #0a0f1a);
  color: #f1f5f9;
  text-align: center;
  overflow: hidden;
  box-shadow: 0 30px 80px rgb(0 0 0 / 0.6);
  animation: bcel-pop 0.55s cubic-bezier(0.2, 1.4, 0.3, 1) both;
}

.bcel__rays {
  position: absolute;
  top: 34%;
  left: 50%;
  width: 520px;
  height: 520px;
  margin: -260px 0 0 -260px;
  background: repeating-conic-gradient(from 0deg, rgb(255 255 255 / 0.07) 0deg 8deg, transparent 8deg 20deg);
  mask-image: radial-gradient(closest-side, #000 30%, transparent 75%);
  animation: bcel-rot 18s linear infinite;
  pointer-events: none;
}

.bcel__confetti i {
  position: absolute;
  top: -10px;
  left: calc(var(--i) * 5.5%);
  width: 7px;
  height: 12px;
  border-radius: 2px;
  background: hsl(calc(var(--i) * 40) 90% 65%);
  opacity: 0;
  animation: bcel-fall 2.6s ease-in calc(var(--i) * 0.07s) both;
}

.bcel__eyebrow {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0 0 0.8rem;
  padding: 0.3rem 0.8rem;
  border-radius: 999px;
  background: rgb(52 211 153 / 0.14);
  color: #6ee7b7;
  font-size: 0.75rem;
  font-weight: 900;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.bcel__medal {
  position: relative;
  display: grid;
  place-items: center;
  margin: 0.3rem auto 0.9rem;
  animation: bcel-float 3.2s ease-in-out infinite;
  filter: drop-shadow(0 0 28px rgb(110 231 183 / 0.35));
}

.bcel__title {
  position: relative;
  margin: 0;
  font-size: 1.45rem;
  font-weight: 950;
}

.bcel__xp {
  position: relative;
  margin: 0.25rem 0 0;
  font-size: 1rem;
  font-weight: 900;
  background: linear-gradient(90deg, #6ee7b7, #38bdf8, #a78bfa);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.bcel__more {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.35rem;
  margin-top: 1rem;
}

.bcel__plus {
  align-self: center;
  font-size: 0.8rem;
  font-weight: 800;
  color: #94a3b8;
}

.bcel__actions {
  position: relative;
  display: flex;
  justify-content: center;
  gap: 0.5rem;
  margin-top: 1.4rem;
}

.bcel__btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.6rem 1.1rem;
  border-radius: 999px;
  border: 1px solid rgb(255 255 255 / 0.14);
  background: rgb(255 255 255 / 0.05);
  color: #e2e8f0;
  font-weight: 800;
  font-size: 0.88rem;
  cursor: pointer;
}

.bcel__btn--ok {
  border-color: transparent;
  background: linear-gradient(135deg, #10b981, #0ea5e9);
  color: #fff;
  box-shadow: 0 8px 22px rgb(16 185 129 / 0.35);
}

.bcel-enter-active,
.bcel-leave-active {
  transition: opacity 0.25s ease;
}
.bcel-enter-from,
.bcel-leave-to {
  opacity: 0;
}

@keyframes bcel-pop {
  from { transform: scale(0.8) translateY(20px); opacity: 0; }
  to { transform: none; opacity: 1; }
}
@keyframes bcel-rot {
  to { transform: rotate(360deg); }
}
@keyframes bcel-float {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-8px); }
}
@keyframes bcel-fall {
  0% { opacity: 1; transform: translateY(0) rotate(0); }
  100% { opacity: 0; transform: translateY(460px) rotate(540deg); }
}

@media (prefers-reduced-motion: reduce) {
  .bcel__card,
  .bcel__rays,
  .bcel__medal,
  .bcel__confetti i {
    animation: none;
  }
}
</style>
