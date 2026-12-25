<script setup lang="ts">
/**
 * Anasayfa — "Oyun arkadaşı bul"
 *  - Ziyaretçi: canlı sayaç + bulanık örnek kartlar + kayıt çağrısı
 *  - Üye: "Eş bul" (ilan panosu, uyum puanlı) + "Ne oynasam?" (öneri)
 */
import { useAuthReady } from "~/composables/auth/useAuthReady";
import { useGameBuddy } from "~/composables/social/useGameBuddy";
import {
  LFG_GAME_MAX,
  LFG_NOTE_MAX,
  LFG_PLATFORMS,
  lfgPlatformMeta,
  type LfgPlatform,
} from "~/utils/social/gameBuddy";
import { formatNotifTime } from "~/utils/social/notifTime";

const { waitForAuth } = useAuthReady();
const buddy = useGameBuddy();

const ready = ref(false);
const loggedIn = ref(false);
const tab = ref<"lfg" | "reco">("lfg");
/** Kullanıcı sekmeyi kendi seçtiyse otomatik değiştirme */
let tabTouched = false;

function pickTab(next: "lfg" | "reco") {
  tabTouched = true;
  tab.value = next;
}

onMounted(async () => {
  const uid = await waitForAuth();
  loggedIn.value = !!uid;
  ready.value = true;
  await buddy.loadPosts();
  // Başkasının açık ilanı yoksa "Ne oynasam?" ile başla
  if (uid && !tabTouched && !buddy.ranked.value.length) tab.value = "reco";
  if (uid) void buddy.loadForMember();
});

/* ---------- İlan formu ---------- */
const formOpen = ref(false);
const fGame = ref("");
const fPlatform = ref<LfgPlatform>("pc");
const fMic = ref(true);
const fNote = ref("");

const gameSuggestions = computed(() => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const g of buddy.myGames.value) {
    if (seen.has(g.key)) continue;
    seen.add(g.key);
    out.push(g.name);
    if (out.length >= 40) break;
  }
  return out;
});

function openForm() {
  const mine = buddy.myPost.value;
  if (mine) {
    fGame.value = mine.game;
    fPlatform.value = mine.platform;
    fMic.value = mine.mic;
    fNote.value = mine.note;
  }
  buddy.formError.value = "";
  formOpen.value = true;
}

async function submit() {
  const ok = await buddy.publish({
    game: fGame.value,
    platform: fPlatform.value,
    mic: fMic.value,
    note: fNote.value,
  });
  if (ok) {
    formOpen.value = false;
    fGame.value = "";
    fNote.value = "";
  }
}

const when = (ms: number) => formatNotifTime(ms, "tr");
const visiblePosts = computed(() => buddy.ranked.value.slice(0, 6));

function tier(score: number) {
  if (score >= 70) return "high";
  if (score >= 40) return "mid";
  return "low";
}

const SAMPLES = [
  { game: "Elden Ring", platform: "psn", note: tt("Boss koopu için duo"), match: 92 },
  { game: "Counter-Strike 2", platform: "pc", note: tt("Akşamları takım arıyorum"), match: 81 },
  { game: "It Takes Two", platform: "xbox", note: tt("Birlikte bitirelim"), match: 74 },
] as const;
const brokenCover = reactive<Record<string, boolean>>({});
</script>

<template>
  <div class="gb">
    <div class="gb__head">
      <div>
        <h2 id="land-buddy" class="gb__title">{{ tt("Oyun arkadaşı bul") }}</h2>
        <p class="gb__lead">
          {{ tt("Oynayacak oyun mu arıyorsun, yoksa birlikte oynayacak biri mi? Oyun kütüphanene ve oynama tarzına göre sana uyanları çıkarıyoruz.") }}
        </p>
      </div>
      <span
        v-if="
          !buddy.postsLoading.value &&
          !buddy.postsError.value &&
          buddy.activeCount.value
        "
        class="gb__live"
      >
        <span class="gb__live-dot" aria-hidden="true" />
        {{ buddy.activeCount.value }} {{ tt("oyuncu şu an eş arıyor") }}
      </span>
    </div>

    <!-- ===== Ziyaretçi ===== -->
    <template v-if="!loggedIn">
      <div class="gb__teaser" :aria-busy="!ready">
        <ul class="gb__samples" aria-hidden="true">
          <li v-for="s in SAMPLES" :key="s.game" class="gb__post gb__post--blur">
            <span class="gb__av gb__av--fb">?</span>
            <div class="gb__post-main">
              <div class="gb__post-top">
                <strong>{{ tt("Oyuncu_") }}{{ s.match }}</strong>
                <span class="gb__time">{{ tt("az önce") }}</span>
              </div>
              <p class="gb__game">
                <v-icon :icon="lfgPlatformMeta(s.platform).icon" size="16" />
                <strong>{{ s.game }}</strong>
              </p>
              <p class="gb__note">{{ s.note }}</p>
            </div>
            <span class="gb__match gb__match--high">{{ pctText(s.match) }} {{ tt("uyum") }}</span>
          </li>
        </ul>

        <div class="gb__gate">
          <span class="gb__gate-ico" aria-hidden="true">
            <v-icon icon="mdi-account-search-outline" size="26" />
          </span>
          <h3>{{ tt("Sana uyan oyuncuları gör") }}</h3>
          <ul class="gb__perks">
            <li>
              <v-icon icon="mdi-puzzle-outline" size="16" />
              {{ tt("Oyunlarına ve platformuna göre uyum puanı") }}
            </li>
            <li>
              <v-icon icon="mdi-lightbulb-on-outline" size="16" />
              {{ tt("“Ne oynasam?” önerileri — bitirdiklerine bakarak") }}
            </li>
            <li>
              <v-icon icon="mdi-account-plus-outline" size="16" />
              {{ tt("Tek tıkla arkadaş ekle") }}
            </li>
          </ul>
          <div class="gb__gate-actions">
            <NuxtLink to="/basla" class="gb__btn gb__btn--primary">
              {{ tt("Ücretsiz kayıt ol") }}
              <v-icon icon="mdi-arrow-right" size="16" />
            </NuxtLink>
            <NuxtLink to="/auth/login" class="gb__btn">{{ tt("Giriş yap") }}</NuxtLink>
          </div>
        </div>
      </div>
    </template>

    <!-- ===== Üye ===== -->
    <template v-else>
      <div class="gb__bar">
        <div class="gb__seg" role="tablist">
          <button
            type="button"
            role="tab"
            class="gb__seg-btn"
            :class="{ 'gb__seg-btn--on': tab === 'lfg' }"
            :aria-selected="tab === 'lfg'"
            @click="pickTab('lfg')"
          >
            <v-icon icon="mdi-account-group-outline" size="16" />
            {{ tt("Eş bul") }}
          </button>
          <button
            type="button"
            role="tab"
            class="gb__seg-btn"
            :class="{ 'gb__seg-btn--on': tab === 'reco' }"
            :aria-selected="tab === 'reco'"
            @click="pickTab('reco')"
          >
            <v-icon icon="mdi-lightbulb-on-outline" size="16" />
            {{ tt("Ne oynasam?") }}
          </button>
        </div>

        <button
          v-if="tab === 'lfg'"
          type="button"
          class="gb__btn gb__btn--primary"
          data-track="lfg_ilan_ver"
          @click="formOpen ? (formOpen = false) : openForm()"
        >
          <v-icon
            :icon="formOpen ? 'mdi-close' : buddy.myPost.value ? 'mdi-pencil-outline' : 'mdi-plus'"
            size="16"
          />
          {{
            formOpen
              ? tt("Vazgeç")
              : buddy.myPost.value
                ? tt("İlanını düzenle")
                : tt("İlan ver")
          }}
        </button>
      </div>

      <!-- Eş bul -->
      <template v-if="tab === 'lfg'">
        <form v-if="formOpen" class="gb__form" @submit.prevent="submit">
          <label class="gb__field">
            <span>{{ tt("Hangi oyun?") }}</span>
            <input
              v-model="fGame"
              type="text"
              list="gb-games"
              :maxlength="LFG_GAME_MAX"
              :placeholder="tt('Örn. Elden Ring')"
              required
            />
            <datalist id="gb-games">
              <option v-for="g in gameSuggestions" :key="g" :value="g" />
            </datalist>
          </label>

          <div class="gb__field">
            <span>Platform</span>
            <div class="gb__chips">
              <button
                v-for="p in LFG_PLATFORMS"
                :key="p.id"
                type="button"
                class="gb__chip"
                :class="{ 'gb__chip--on': fPlatform === p.id }"
                @click="fPlatform = p.id"
              >
                <v-icon :icon="p.icon" size="16" />
                {{ tt(p.label) }}
              </button>
              <button
                type="button"
                class="gb__chip"
                :class="{ 'gb__chip--on': fMic }"
                @click="fMic = !fMic"
              >
                <v-icon :icon="fMic ? 'mdi-microphone' : 'mdi-microphone-off'" size="16" />
                {{ fMic ? tt("Mikrofon var") : tt("Mikrofon yok") }}
              </button>
            </div>
          </div>

          <label class="gb__field">
            <span>{{ tt("Not") }} <em>({{ fNote.length }}/{{ LFG_NOTE_MAX }})</em></span>
            <textarea
              v-model="fNote"
              rows="2"
              :maxlength="LFG_NOTE_MAX"
              :placeholder="tt('Hangi saatlerde, hangi mod, seviye…')"
            />
          </label>

          <p v-if="buddy.formError.value" class="gb__err">
            {{ buddy.formError.value }}
          </p>
          <p class="gb__hint">{{ tt("İlan 48 saat sonra kendiliğinden kalkar. Dilediğin an silebilirsin.") }}</p>

          <div class="gb__form-actions">
            <button
              type="submit"
              class="gb__btn gb__btn--primary"
              :disabled="buddy.saving.value"
            >
              {{ buddy.myPost.value ? tt("Güncelle") : tt("Yayınla") }}
            </button>
            <button
              v-if="buddy.myPost.value"
              type="button"
              class="gb__btn gb__btn--danger"
              :disabled="buddy.saving.value"
              @click="buddy.removeMine().then(() => (formOpen = false))"
            >
              {{ tt("İlanı sil") }}
            </button>
          </div>
        </form>

        <div v-if="buddy.myPost.value && !formOpen" class="gb__mine">
          <v-icon icon="mdi-bullhorn-outline" size="18" />
          <span>
            {{ tt("İlanın yayında:") }}
            <strong>{{ buddy.myPost.value.game }}</strong>
            · {{ tt(lfgPlatformMeta(buddy.myPost.value.platform).label) }}
          </span>
        </div>

        <p v-if="buddy.postsLoading.value" class="gb__state">{{ tt("İlanlar yükleniyor…") }}</p>
        <p v-else-if="buddy.postsError.value" class="gb__state">
          {{ tt("İlanlar şu an yüklenemedi.") }}
        </p>
        <LandingBuddyEmpty
          v-else-if="!visiblePosts.length"
          :title="tt('Şu an açık ilan yok')"
          :text="tt('Biri oyun arkadaşı aradığında ilanı burada görünür. Bu arada sana özel önerilere bakabilirsin.')"
        >
          <button type="button" class="gb__btn" @click="pickTab('reco')">
            <v-icon icon="mdi-lightbulb-on-outline" size="16" />
            {{ tt("Ne oynasam?") }}
          </button>
        </LandingBuddyEmpty>

        <ul v-else class="gb__list">
          <li v-for="p in visiblePosts" :key="p.uid" class="gb__post">
            <img
              v-if="p.photoURL"
              :src="p.photoURL"
              alt=""
              class="gb__av"
              loading="lazy"
              referrerpolicy="no-referrer"
            />
            <span v-else class="gb__av gb__av--fb">{{ p.displayName.slice(0, 1) }}</span>

            <div class="gb__post-main">
              <div class="gb__post-top">
                <strong>{{ p.displayName }}</strong>
                <span class="gb__time">{{ when(p.createdAtMs) }}</span>
              </div>
              <p class="gb__game">
                <v-icon :icon="lfgPlatformMeta(p.platform).icon" size="16" />
                <strong>{{ p.game }}</strong>
                <v-icon
                  :icon="p.mic ? 'mdi-microphone' : 'mdi-microphone-off'"
                  size="14"
                  class="gb__mic"
                  :title="p.mic ? tt('Mikrofon var') : tt('Mikrofon yok')"
                />
              </p>
              <p v-if="p.note" class="gb__note">{{ p.note }}</p>
              <ul v-if="p.match.reasons.length" class="gb__reasons">
                <li v-for="r in p.match.reasons.slice(0, 2)" :key="r">{{ r }}</li>
              </ul>
            </div>

            <div class="gb__side">
              <span class="gb__match" :class="`gb__match--${tier(p.match.score)}`">
                {{ pctText(p.match.score) }} {{ tt("uyum") }}
              </span>
              <button
                v-if="buddy.friendStateOf(p.uid) === 'none'"
                type="button"
                class="gb__btn gb__btn--sm"
                :disabled="buddy.busyFriend.value === p.uid"
                data-track="lfg_arkadas_ekle"
                @click="buddy.addFriend(p)"
              >
                <v-icon icon="mdi-account-plus-outline" size="16" />
                {{ tt("Arkadaş ekle") }}
              </button>
              <span v-else class="gb__sent">
                <v-icon icon="mdi-check" size="15" />
                {{ buddy.friendStateOf(p.uid) === 'friends' ? tt("Arkadaşsınız") : tt("İstek gönderildi") }}
              </span>
            </div>
          </li>
        </ul>
      </template>

      <!-- Ne oynasam -->
      <template v-else>
        <p v-if="buddy.libraryLoading.value || !buddy.libraryLoaded.value" class="gb__state">
          {{ tt("Kütüphanene bakıyoruz…") }}
        </p>
        <LandingBuddyEmpty
          v-else-if="!buddy.recommendations.value.length"
          :title="tt('Öneri için biraz veri lazım')"
          :text="tt('Panelden birkaç oyun ekle ya da bir platform bağla; öneriler kütüphanene göre şekillenir.')"
        >
          <NuxtLink to="/dashboard" class="gb__btn gb__btn--primary">
            {{ tt("Panele git") }}
            <v-icon icon="mdi-arrow-right" size="16" />
          </NuxtLink>
        </LandingBuddyEmpty>
        <ul v-else class="gb__recos">
          <li
            v-for="r in buddy.recommendations.value.slice(0, 6)"
            :key="r.key"
            class="gb__reco"
          >
            <span class="gb__cover">
              <img
                v-if="r.cover && !brokenCover[r.key]"
                :src="r.cover"
                :alt="r.name"
                loading="lazy"
                referrerpolicy="no-referrer"
                @error="brokenCover[r.key] = true"
              />
              <v-icon v-else icon="mdi-controller" size="26" />
            </span>
            <div class="gb__reco-body">
              <strong class="gb__reco-name">{{ r.name }}</strong>
              <p class="gb__reco-reason">{{ r.reason }}</p>
              <div v-if="r.players.length" class="gb__faces">
                <template v-for="pl in r.players" :key="pl.uid">
                  <img
                    v-if="pl.photoURL"
                    :src="pl.photoURL"
                    :alt="pl.displayName"
                    :title="pl.displayName"
                    class="gb__face"
                    loading="lazy"
                    referrerpolicy="no-referrer"
                  />
                  <span v-else class="gb__face gb__face--fb" :title="pl.displayName">{{
                    pl.displayName.slice(0, 1)
                  }}</span>
                </template>
              </div>
            </div>
          </li>
        </ul>
      </template>
    </template>
  </div>
</template>

<style scoped>
.gb {
  --gb-accent: var(--land-accent, #34d399);
  --gb-muted: var(--land-muted, rgba(232, 238, 247, 0.68));
  --gb-line: rgb(var(--ink) / 0.1);
  --gb-card: rgb(var(--ink) / 0.04);
  position: relative;
  padding: 1.6rem 2.2rem;
  border-radius: 28px;
  background: radial-gradient(120% 140% at 100% 0%, rgb(52 211 153 / 0.1), transparent 55%), rgb(15 20 32 / 0.6);
  border: 1px solid rgb(255 255 255 / 0.09);
}

:global(html.light) .gb {
  background: radial-gradient(120% 140% at 100% 0%, rgb(52 211 153 / 0.12), transparent 55%), #fff;
  border-color: rgb(15 23 42 / 0.1);
}

@media (max-width: 860px) {
  .gb { padding: 1.3rem 1.1rem; }
}

.gb__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 0.75rem 1rem;
}

.gb__title {
  margin: 0;
  font-size: clamp(1.35rem, 3vw, 1.75rem);
  font-weight: 800;
  letter-spacing: -0.03em;
}

.gb__lead {
  margin: 0.45rem 0 0;
  max-width: 38rem;
  color: var(--gb-muted);
  line-height: 1.5;
}

.gb__live {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.35rem 0.8rem;
  border-radius: 999px;
  font-size: 0.8rem;
  font-weight: 750;
  color: color-mix(in oklab, #a7f3d0 var(--ck), #057251);
  background: rgba(52, 211, 153, 0.1);
  border: 1px solid rgba(52, 211, 153, 0.3);
}

.gb__live-dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 999px;
  background: var(--gb-accent);
  box-shadow: 0 0 0 3px rgba(52, 211, 153, 0.25);
}

/* ---------- ziyaretçi ---------- */
.gb__teaser {
  position: relative;
  margin-top: 1.25rem;
}

.gb__samples,
.gb__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.7rem;
}

.gb__post--blur {
  filter: blur(5px);
  opacity: 0.55;
  pointer-events: none;
  user-select: none;
}

.gb__gate {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.6rem;
  padding: 1rem;
  text-align: center;
  border-radius: 1rem;
  background: linear-gradient(
    180deg,
    color-mix(in srgb, rgba(7, 11, 20, 0.35) var(--dk), rgb(255 255 255 / 0.6)),
    color-mix(in srgb, rgba(7, 11, 20, 0.82) var(--dk), rgb(255 255 255 / 0.94))
  );
}

.gb__gate-ico {
  display: grid;
  place-items: center;
  width: 3.1rem;
  height: 3.1rem;
  border-radius: 999px;
  color: var(--gb-accent);
  background: color-mix(in srgb, rgba(52, 211, 153, 0.14) var(--gk), rgb(37 99 235 / 0.14));
  border: 1px solid color-mix(in srgb, rgba(52, 211, 153, 0.35) var(--gk), rgb(37 99 235 / 0.35));
}

.gb__gate h3 {
  margin: 0;
  font-size: 1.15rem;
  font-weight: 800;
  letter-spacing: -0.02em;
}

.gb__perks {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.3rem;
  color: var(--gb-muted);
  font-size: 0.86rem;
}

.gb__perks li {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
}

.gb__perks .v-icon {
  color: var(--gb-accent);
}

.gb__gate-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.5rem;
  margin-top: 0.35rem;
}

/* ---------- üye ---------- */
.gb__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  margin-top: 1.1rem;
}

.gb__seg {
  display: inline-flex;
  border-radius: 0.8rem;
  border: 1px solid var(--gb-line);
  background: var(--gb-card);
  overflow: hidden;
}

.gb__seg-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 2.3rem;
  padding: 0.3rem 0.95rem;
  border: 0;
  border-right: 1px solid var(--gb-line);
  background: transparent;
  color: var(--gb-muted);
  font: inherit;
  font-size: 0.84rem;
  font-weight: 750;
  cursor: pointer;
}

.gb__seg-btn:last-child {
  border-right: 0;
}

.gb__seg-btn--on {
  color: var(--gb-accent);
  background: color-mix(in srgb, rgba(52, 211, 153, 0.14) var(--gk), rgb(37 99 235 / 0.14));
}

.gb__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  min-height: 2.3rem;
  padding: 0.3rem 0.95rem;
  border-radius: 0.8rem;
  border: 1px solid var(--gb-line);
  background: var(--gb-card);
  color: inherit;
  font: inherit;
  font-size: 0.84rem;
  font-weight: 750;
  text-decoration: none;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    background 0.15s ease,
    transform 0.15s ease;
}

.gb__btn:hover:not(:disabled) {
  border-color: color-mix(in srgb, rgba(52, 211, 153, 0.5) var(--gk), rgb(37 99 235 / 0.5));
  background: color-mix(in srgb, rgba(52, 211, 153, 0.1) var(--gk), rgb(37 99 235 / 0.1));
}

.gb__btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.gb__btn--primary {
  color: color-mix(in srgb, #062014 var(--gk), #fff);
  border-color: transparent;
  background: linear-gradient(135deg, color-mix(in srgb, #6ee7b7 var(--gk), var(--gb)), color-mix(in srgb, #34d399 var(--gk), var(--gb)));
}

.gb__btn--primary:hover:not(:disabled) {
  background: linear-gradient(135deg, color-mix(in srgb, #86efc4 var(--gk), #1d4ed8), color-mix(in srgb, #4ade9f var(--gk), #1d4ed8));
  border-color: transparent;
}

.gb__btn--danger {
  color: color-mix(in oklab, #fca5a5 var(--ck), #984044);
  border-color: rgba(248, 113, 113, 0.35);
}

.gb__btn--sm {
  min-height: 2rem;
  padding: 0.2rem 0.7rem;
  font-size: 0.78rem;
}

/* form */
.gb__form {
  display: grid;
  gap: 0.85rem;
  margin-top: 1rem;
  padding: 1rem;
  border-radius: 1rem;
  border: 1px solid var(--gb-line);
  background: var(--gb-card);
}

.gb__field {
  display: grid;
  gap: 0.35rem;
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--gb-muted);
}

.gb__field em {
  font-style: normal;
  font-weight: 600;
  opacity: 0.8;
}

.gb__field input,
.gb__field textarea {
  width: 100%;
  padding: 0.6rem 0.75rem;
  border-radius: 0.7rem;
  border: 1px solid var(--gb-line);
  background: rgb(var(--shade) / calc(0.3 * var(--sh)));
  color: var(--land-ink, #e8eef7);
  font: inherit;
  font-size: 0.9rem;
  resize: vertical;
}

.gb__field input:focus,
.gb__field textarea:focus {
  outline: none;
  border-color: color-mix(in srgb, rgba(52, 211, 153, 0.6) var(--gk), rgb(37 99 235 / 0.6));
}

.gb__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.gb__chip {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 2.1rem;
  padding: 0.25rem 0.75rem;
  border-radius: 999px;
  border: 1px solid var(--gb-line);
  background: transparent;
  color: var(--gb-muted);
  font: inherit;
  font-size: 0.8rem;
  font-weight: 700;
  cursor: pointer;
}

.gb__chip--on {
  color: var(--gb-accent);
  border-color: color-mix(in srgb, rgba(52, 211, 153, 0.55) var(--gk), rgb(37 99 235 / 0.55));
  background: color-mix(in srgb, rgba(52, 211, 153, 0.12) var(--gk), rgb(37 99 235 / 0.12));
}

.gb__form-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.gb__hint {
  margin: 0;
  font-size: 0.76rem;
  color: var(--gb-muted);
}

.gb__err {
  margin: 0;
  color: color-mix(in oklab, #fca5a5 var(--ck), #984044);
  font-size: 0.82rem;
  font-weight: 650;
}

.gb__mine {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.9rem;
  padding: 0.55rem 0.8rem;
  border-radius: 0.8rem;
  font-size: 0.84rem;
  color: color-mix(in oklab, #a7f3d0 var(--gk), var(--gt));
  background: color-mix(in srgb, rgba(52, 211, 153, 0.08) var(--gk), rgb(37 99 235 / 0.08));
  border: 1px dashed color-mix(in srgb, rgba(52, 211, 153, 0.35) var(--gk), rgb(37 99 235 / 0.35));
}

.gb__state {
  margin: 1.1rem 0 0;
  padding: 1.1rem 1rem;
  border-radius: 1rem;
  border: 1px dashed var(--gb-line);
  color: var(--gb-muted);
  font-size: 0.9rem;
  text-align: center;
}

.gb__list {
  margin-top: 1rem;
}

/* ilan kartı */
.gb__post {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 0.85rem;
  align-items: center;
  padding: 0.85rem 1rem;
  border-radius: 1rem;
  border: 1px solid var(--gb-line);
  background: var(--gb-card);
}

.gb__av {
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 999px;
  object-fit: cover;
  border: 1px solid rgb(var(--ink) / 0.14);
}

.gb__av--fb {
  display: grid;
  place-items: center;
  background: color-mix(in srgb, rgba(52, 211, 153, 0.16) var(--gk), rgb(37 99 235 / 0.16));
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
  font-weight: 800;
  text-transform: uppercase;
}

.gb__post-main {
  min-width: 0;
}

.gb__post-top {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  font-size: 0.88rem;
}

.gb__time {
  color: var(--gb-muted);
  font-size: 0.74rem;
  font-weight: 650;
}

.gb__game {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin: 0.2rem 0 0;
  font-size: 0.95rem;
}

.gb__game .v-icon {
  color: var(--gb-accent);
}

.gb__mic {
  margin-left: 0.15rem;
  opacity: 0.8;
}

.gb__note {
  margin: 0.25rem 0 0;
  color: var(--gb-muted);
  font-size: 0.84rem;
  line-height: 1.4;
}

.gb__reasons {
  list-style: none;
  margin: 0.4rem 0 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}

.gb__reasons li {
  padding: 0.12rem 0.55rem;
  border-radius: 999px;
  font-size: 0.7rem;
  font-weight: 700;
  color: color-mix(in oklab, #a7f3d0 var(--gk), var(--gt));
  background: color-mix(in srgb, rgba(52, 211, 153, 0.1) var(--gk), rgb(37 99 235 / 0.1));
  border: 1px solid color-mix(in srgb, rgba(52, 211, 153, 0.25) var(--gk), rgb(37 99 235 / 0.25));
}

.gb__side {
  display: grid;
  justify-items: end;
  gap: 0.45rem;
}

.gb__match {
  padding: 0.2rem 0.6rem;
  border-radius: 999px;
  font-size: 0.76rem;
  font-weight: 800;
  white-space: nowrap;
}

.gb__match--high {
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
  background: color-mix(in srgb, rgba(52, 211, 153, 0.16) var(--gk), rgb(37 99 235 / 0.16));
  border: 1px solid color-mix(in srgb, rgba(52, 211, 153, 0.4) var(--gk), rgb(37 99 235 / 0.4));
}

.gb__match--mid {
  color: color-mix(in oklab, #fcd34d var(--ck), #755e01);
  background: rgba(251, 191, 36, 0.12);
  border: 1px solid rgba(251, 191, 36, 0.35);
}

.gb__match--low {
  color: var(--gb-muted);
  background: rgb(var(--ink) / 0.06);
  border: 1px solid var(--gb-line);
}

.gb__sent {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.76rem;
  font-weight: 700;
  color: var(--gb-muted);
}

/* öneriler */
.gb__recos {
  list-style: none;
  margin: 1rem 0 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.6rem;
}

.gb__reco {
  display: grid;
  grid-template-columns: 3.4rem minmax(0, 1fr);
  align-items: center;
  gap: 0.7rem;
  padding: 0.5rem;
  border-radius: 0.9rem;
  border: 1px solid var(--gb-line);
  background: var(--gb-card);
}

.gb__cover {
  display: grid;
  place-items: center;
  width: 3.4rem;
  height: 4.4rem;
  border-radius: 0.6rem;
  overflow: hidden;
  background: rgb(var(--shade) / calc(0.35 * var(--sh)));
  color: var(--gb-muted);
}

.gb__cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.gb__reco-body {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
}

.gb__reco-name {
  font-size: 0.86rem;
  line-height: 1.3;
  display: -webkit-box;
  -webkit-line-clamp: 1;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.gb__reco-reason {
  margin: 0;
  color: var(--gb-muted);
  font-size: 0.72rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  line-height: 1.4;
}

.gb__faces {
  display: flex;
  margin-top: 0.15rem;
}

.gb__face {
  width: 1.3rem;
  height: 1.3rem;
  margin-right: -0.35rem;
  border-radius: 999px;
  object-fit: cover;
  border: 2px solid #0b1220;
}

.gb__face--fb {
  display: grid;
  place-items: center;
  background: color-mix(in srgb, rgba(52, 211, 153, 0.25) var(--gk), rgb(37 99 235 / 0.25));
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
  font-size: 0.65rem;
  font-weight: 800;
  text-transform: uppercase;
}

@media (max-width: 980px) {
  .gb__recos {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 720px) {
  .gb__recos {
    grid-template-columns: 1fr;
  }

  .gb__post {
    grid-template-columns: auto minmax(0, 1fr);
  }

  .gb__side {
    grid-column: 1 / -1;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .gb__gate {
    position: relative;
    margin-top: -2rem;
    min-height: 15rem;
  }

  .gb__teaser .gb__samples {
    max-height: 9rem;
    overflow: hidden;
  }
}
</style>
