<script setup lang="ts">
/**
 * Platform bağlı değilken gösterilen boş durum: platformun logosu ve renkleriyle, bağlayınca ne kazanılacağını anlatır.
 * Düğme varsayılan olarak `cta` yayar; PSN gibi kendi sihirbazı olanlar slot ile verir.
 */
import { EPIC_GAMES_ICON } from "~/utils/panel/panelNav";

type Platform = "steam" | "psn" | "xbox" | "youtube" | "epic" | "nintendo";
const props = defineProps<{ platform: Platform; title: string; description: string; ctaText?: string; ctaIcon?: string }>();
const emit = defineEmits<{ cta: [] }>();

const { locale } = useAppLocale();
const L = (t: string, e: string) => (locale.value === "en" ? e : t);

const BRAND: Record<Platform, { name: string; logo: string; c1: string; c2: string; ink: string }> = {
  steam: { name: "Steam", logo: "mdi-steam", c1: "#66c0f4", c2: "#1b2838", ink: "#04121d" },
  psn: { name: "PlayStation Network", logo: "mdi-sony-playstation", c1: "#3d8bff", c2: "#00296b", ink: "#ffffff" },
  xbox: { name: "Xbox", logo: "mdi-microsoft-xbox", c1: "#3fd34d", c2: "#0b3d12", ink: "#04140a" },
  youtube: { name: "YouTube", logo: "mdi-youtube", c1: "#ff3b3b", c2: "#4a0b0b", ink: "#ffffff" },
  epic: { name: "Epic Games", logo: EPIC_GAMES_ICON, c1: "#e5e7eb", c2: "#1f2937", ink: "#0b0f19" },
  nintendo: { name: "Nintendo", logo: "mdi-nintendo-switch", c1: "#ff4554", c2: "#5c0610", ink: "#ffffff" },
};
const brand = computed(() => BRAND[props.platform]);

/** Arka plandaki kapak duvarı: platforma uygun bilinen oyunlar (Steam mağaza görselleri, yalnızca süs) */
const WALL: Record<Platform, number[]> = {
  steam: [1245620, 1086940, 1091500, 292030, 1174180, 413150, 367520, 570, 730, 271590, 1145360, 105600, 252490, 588650, 1057090, 504230],
  psn: [1245620, 1593500, 1817070, 1151640, 2215430, 1888930, 1174180, 1086940, 292030, 1091500, 271590, 1145360, 2050650, 1196590, 990080, 1716740],
  xbox: [976730, 1551360, 1716740, 1172620, 1097840, 1250410, 2461850, 2677660, 1466860, 962130, 1817230, 1240440, 1293830, 377160, 782330, 1057090],
  youtube: [1245620, 730, 570, 271590, 1172470, 1091500, 252490, 105600, 1086940, 413150, 1145360, 292030, 1174180, 367520, 1817070, 2050650],
  epic: [1091500, 1245620, 1174180, 271590, 292030, 1086940, 1145360, 990080, 1196590, 1716740, 2050650, 588650, 367520, 413150, 504230, 1057090],
  nintendo: [367520, 413150, 1145360, 504230, 268910, 105600, 588650, 1057090, 774361, 1150690, 632360, 646570, 427520, 220200, 391540, 1794680],
};
const cover = (id: number) => `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/library_600x900.jpg`;
const rows = computed(() => {
  const ids = WALL[props.platform];
  return [ids.slice(0, 8), ids.slice(8, 16)];
});
/** Yüklenemeyen kapak boş bırakılır (duvarın düzeni bozulmasın) */
const broken = ref(new Set<number>());

const perks = computed<{ i: string; t: string }[]>(() => {
  switch (props.platform) {
    case "steam":
      return [
        { i: "mdi-bookshelf", t: L("Kütüphanen ve oynama süren", "Your library and playtime") },
        { i: "mdi-trophy-outline", t: L("Başarımların ve nadirlikleri", "Achievements and rarity") },
        { i: "mdi-percent-outline", t: L("İstek listende indirim radarı", "Deal radar for your wishlist") },
        { i: "mdi-medal-outline", t: L("Rozet puanı ve oyun hediyesi kampanyası", "Badge points and the game giveaway") },
      ];
    case "psn":
      return [
        { i: "mdi-trophy-outline", t: L("Kupaların ve kupa seviyen", "Trophies and trophy level") },
        { i: "mdi-clock-outline", t: L("Oyun süreleri ve son oynananlar", "Playtime and recently played") },
        { i: "mdi-card-account-details-star-outline", t: L("Paylaşılabilir oyuncu kartı", "A shareable player card") },
        { i: "mdi-medal-outline", t: L("Rozetlerine ek puan", "Extra badge points") },
      ];
    case "xbox":
      return [
        { i: "mdi-trophy-outline", t: L("Başarımların ve Gamerscore'un", "Achievements and Gamerscore") },
        { i: "mdi-clock-outline", t: L("Oyun süreleri ve son oynananlar", "Playtime and recently played") },
        { i: "mdi-card-account-details-star-outline", t: L("Paylaşılabilir oyuncu kartı", "A shareable player card") },
        { i: "mdi-medal-outline", t: L("Rozetlerine ek puan", "Extra badge points") },
      ];
    case "youtube":
      return [
        { i: "mdi-chart-line", t: L("Kanalının istatistikleri", "Your channel stats") },
        { i: "mdi-play-box-multiple-outline", t: L("Son videoların tek yerde", "Your latest videos in one place") },
        { i: "mdi-broadcast", t: L("Takip ettiğin kanallar canlıya geçince haber", "Know when channels you follow go live") },
      ];
    default:
      return [
        { i: "mdi-desktop-classic", t: L("Masaüstü uygulamasıyla tek tıkla", "One click with the desktop app") },
        { i: "mdi-bookshelf", t: L("Kütüphanen ve oynama süren", "Your library and playtime") },
        { i: "mdi-medal-outline", t: L("Rozetlerine ek puan", "Extra badge points") },
      ];
  }
});

const note = computed(() =>
  props.platform === "steam"
    ? L("Steam'in kendi giriş sayfasına gidersin; şifren bize hiç gelmez.", "You sign in on Steam's own page; we never see your password.")
    : props.platform === "epic" || props.platform === "nintendo"
      ? L("Veriler kendi bilgisayarından okunur; şifren bize hiç gelmez.", "Data is read on your own PC; we never see your password.")
      : L("Bağlantıyı istediğin an hesap ayarlarından kaldırabilirsin.", "You can unlink anytime from your account settings."),
);
</script>

<template>
  <section class="pch" :class="`pch--${platform}`" :style="{ '--b1': brand.c1, '--b2': brand.c2, '--ink': brand.ink }">
    <div class="pch__wall" aria-hidden="true">
      <div v-for="(row, ri) in rows" :key="ri" class="pch__row" :class="{ 'pch__row--rev': ri % 2 === 1 }">
        <!-- İki kopya: kayarken boşluk olmasın -->
        <template v-for="copy in 2" :key="copy">
          <span v-for="id in row" :key="`${copy}-${id}`" class="pch__tile">
            <img v-if="!broken.has(id)" :src="cover(id)" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" @error="broken = new Set([...broken, id])" />
          </span>
        </template>
      </div>
    </div>
    <div class="pch__bg" aria-hidden="true" />
    <v-icon :icon="brand.logo" class="pch__mark" aria-hidden="true" />

    <div class="pch__logo" aria-hidden="true">
      <span class="pch__ring" />
      <span class="pch__ring pch__ring--2" />
      <span class="pch__core"><v-icon :icon="brand.logo" size="46" /></span>
    </div>

    <span class="pch__eyebrow"><i />{{ brand.name }} · {{ L("bağlı değil", "not linked") }}</span>
    <h2 class="pch__title">{{ title }}</h2>
    <p class="pch__desc">{{ description }}</p>

    <ul class="pch__perks" :class="{ 'pch__perks--4': perks.length === 4 }">
      <li v-for="p in perks" :key="p.t">
        <span class="pch__pi"><v-icon :icon="p.i" size="18" /></span>{{ p.t }}
      </li>
    </ul>

    <div class="pch__actions">
      <slot>
        <button type="button" class="pch__cta" @click="emit('cta')">
          <v-icon :icon="ctaIcon || brand.logo" size="20" />{{ ctaText }}
        </button>
      </slot>
    </div>
    <p class="pch__note"><v-icon icon="mdi-shield-lock-outline" size="15" />{{ note }}</p>
  </section>
</template>

<style scoped>
.pch {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  margin: 0.5rem 0 1.5rem;
  padding: clamp(2.2rem, 5vw, 3.4rem) clamp(1.1rem, 4vw, 3rem) clamp(1.8rem, 4vw, 2.6rem);
  border-radius: 26px;
  border: 1px solid color-mix(in srgb, var(--b1) 30%, transparent);
  background: linear-gradient(160deg, color-mix(in srgb, var(--b2) 85%, #050810), #070a12 70%);
  box-shadow: 0 30px 80px -30px color-mix(in srgb, var(--b1) 45%, transparent), inset 0 1px 0 rgb(255 255 255 / 0.06);
  color: #e8edf6;
  font-family: "Montserrat", ui-sans-serif, system-ui, sans-serif;
}
.pch__wall {
  position: absolute;
  inset: -20% -10%;
  z-index: -2;
  display: grid;
  align-content: center;
  gap: 14px;
  transform: rotate(-9deg) scale(1.05);
  opacity: 0.55;
  filter: saturate(1.1);
}
.pch__row { display: flex; gap: 14px; width: max-content; animation: pch-slide 70s linear infinite; }
.pch__row--rev { animation-direction: reverse; animation-duration: 85s; }
.pch__tile { flex: none; width: 9.5rem; aspect-ratio: 2 / 3; border-radius: 14px; overflow: hidden; background: rgb(255 255 255 / 0.04); box-shadow: 0 10px 30px rgb(0 0 0 / 0.45); }
.pch__tile img { display: block; width: 100%; height: 100%; object-fit: cover; }
.pch__bg {
  position: absolute;
  inset: 0;
  z-index: -1;
  background:
    radial-gradient(ellipse 55% 60% at 50% 45%, color-mix(in srgb, #070a12 88%, transparent), color-mix(in srgb, #070a12 55%, transparent) 70%, transparent 100%),
    linear-gradient(180deg, color-mix(in srgb, var(--b2) 55%, transparent), color-mix(in srgb, #070a12 70%, transparent) 60%, #070a12),
    radial-gradient(ellipse 60% 55% at 50% 0%, color-mix(in srgb, var(--b1) 32%, transparent), transparent 70%),
    radial-gradient(circle at 100% 100%, color-mix(in srgb, var(--b1) 14%, transparent), transparent 45%),
    linear-gradient(rgb(255 255 255 / 0.035) 1px, transparent 1px) 0 0 / 28px 28px,
    linear-gradient(90deg, rgb(255 255 255 / 0.035) 1px, transparent 1px) 0 0 / 28px 28px;
  mask-image: radial-gradient(ellipse 90% 90% at 50% 30%, #000 40%, transparent 100%);
}
.pch__mark {
  position: absolute;
  right: -2.5rem;
  bottom: -2.5rem;
  z-index: -1;
  font-size: 15rem !important;
  color: var(--b1);
  opacity: 0.06;
  transform: rotate(-12deg);
}

.pch__logo { position: relative; display: grid; place-items: center; width: 8.5rem; height: 8.5rem; margin-bottom: 1.3rem; }
.pch__ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  border: 1px solid color-mix(in srgb, var(--b1) 40%, transparent);
  background: conic-gradient(from 0deg, transparent 0 70%, color-mix(in srgb, var(--b1) 70%, transparent) 85%, transparent 100%);
  -webkit-mask: radial-gradient(circle, transparent 64%, #000 65%);
  mask: radial-gradient(circle, transparent 64%, #000 65%);
  animation: pch-spin 6s linear infinite;
}
.pch__ring--2 { inset: 0.9rem; opacity: 0.6; animation-duration: 9s; animation-direction: reverse; }
.pch__core {
  display: grid;
  place-items: center;
  width: 5rem;
  height: 5rem;
  border-radius: 24px;
  color: var(--b1);
  background: linear-gradient(145deg, color-mix(in srgb, var(--b1) 22%, #0b1020), #0b1020);
  border: 1px solid color-mix(in srgb, var(--b1) 45%, transparent);
  box-shadow: 0 0 0 6px color-mix(in srgb, var(--b1) 8%, transparent), 0 14px 40px -8px color-mix(in srgb, var(--b1) 70%, transparent);
  animation: pch-float 4.5s ease-in-out infinite;
}

.pch__eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.3rem 0.8rem;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--b1);
  background: color-mix(in srgb, var(--b1) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--b1) 28%, transparent);
}
.pch__eyebrow i { width: 7px; height: 7px; border-radius: 50%; background: currentColor; box-shadow: 0 0 10px currentColor; }
.pch__title { margin: 0.9rem 0 0.5rem; font-size: clamp(1.35rem, 3vw, 1.85rem); font-weight: 900; line-height: 1.2; letter-spacing: -0.01em; color: #fff; }
.pch__desc { max-width: 34rem; margin: 0; font-size: 0.95rem; line-height: 1.6; color: rgb(226 232 240 / 0.75); }

.pch__perks {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr));
  gap: 0.6rem;
  width: 100%;
  max-width: 46rem;
  margin: 1.6rem 0 0;
  padding: 0;
  list-style: none;
}
.pch__perks--4 { max-width: 36rem; grid-template-columns: repeat(2, minmax(0, 1fr)); }
.pch__perks li {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.7rem 0.85rem;
  border-radius: 14px;
  text-align: left;
  font-size: 0.86rem;
  font-weight: 700;
  color: #e8edf6;
  background: rgb(255 255 255 / 0.04);
  border: 1px solid rgb(255 255 255 / 0.08);
  backdrop-filter: blur(6px);
}
.pch__pi { flex: none; display: grid; place-items: center; width: 2.1rem; height: 2.1rem; border-radius: 10px; color: var(--b1); background: color-mix(in srgb, var(--b1) 14%, transparent); }

.pch__actions { display: flex; flex-direction: column; align-items: center; gap: 0.6rem; width: 100%; margin-top: 1.7rem; }
.pch__cta {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.55rem;
  min-height: 3.2rem;
  padding: 0 1.8rem;
  border-radius: 14px;
  font-size: 1rem;
  font-weight: 900;
  color: var(--ink);
  background: linear-gradient(135deg, var(--b1), color-mix(in srgb, var(--b1) 70%, #fff));
  box-shadow: 0 12px 30px -8px color-mix(in srgb, var(--b1) 75%, transparent), inset 0 1px 0 rgb(255 255 255 / 0.35);
  transition: transform 0.18s ease, filter 0.18s ease;
}
.pch__cta:hover { transform: translateY(-2px); filter: brightness(1.06); }
.pch__cta:active { transform: translateY(0); }
.pch__note { display: inline-flex; align-items: center; gap: 0.4rem; margin: 1rem 0 0; font-size: 0.78rem; color: rgb(226 232 240 / 0.55); }

/* Aydınlık tema: açık zemin, soluk kapak duvarı, koyu yazı; marka rengi aynı */
:global(.panel-shell[data-theme="light"] .pch) {
  color: #0f172a;
  border-color: color-mix(in srgb, var(--b1) 35%, #e2e8f0);
  background: linear-gradient(160deg, color-mix(in srgb, var(--b1) 10%, #ffffff), #f8fafc 70%);
  box-shadow: 0 30px 70px -35px color-mix(in srgb, var(--b1) 55%, transparent), inset 0 1px 0 #fff;
}
:global(.panel-shell[data-theme="light"] .pch__wall) { opacity: 0.32; filter: saturate(0.9); }
:global(.panel-shell[data-theme="light"] .pch__bg) {
  background:
    radial-gradient(ellipse 55% 60% at 50% 45%, rgb(255 255 255 / 0.94), rgb(255 255 255 / 0.7) 70%, transparent 100%),
    linear-gradient(180deg, color-mix(in srgb, var(--b1) 10%, transparent), rgb(248 250 252 / 0.75) 60%, #f8fafc),
    radial-gradient(ellipse 60% 55% at 50% 0%, color-mix(in srgb, var(--b1) 22%, transparent), transparent 70%),
    linear-gradient(rgb(15 23 42 / 0.04) 1px, transparent 1px) 0 0 / 28px 28px,
    linear-gradient(90deg, rgb(15 23 42 / 0.04) 1px, transparent 1px) 0 0 / 28px 28px;
}
:global(.panel-shell[data-theme="light"] .pch__mark) { opacity: 0.08; color: color-mix(in srgb, var(--b1) 70%, #0f172a); }
:global(.panel-shell[data-theme="light"] .pch__core) {
  color: color-mix(in srgb, var(--b1) 75%, #0f172a);
  background: linear-gradient(145deg, #ffffff, color-mix(in srgb, var(--b1) 14%, #ffffff));
  box-shadow: 0 0 0 6px color-mix(in srgb, var(--b1) 12%, transparent), 0 14px 36px -10px color-mix(in srgb, var(--b1) 65%, transparent);
}
:global(.panel-shell[data-theme="light"] .pch__eyebrow) { color: color-mix(in srgb, var(--b1) 60%, #0f172a); background: color-mix(in srgb, var(--b1) 14%, #fff); }
:global(.panel-shell[data-theme="light"] .pch__title) { color: #0f172a; }
:global(.panel-shell[data-theme="light"] .pch__desc) { color: #475569; }
:global(.panel-shell[data-theme="light"] .pch__perks li) { color: #1e293b; background: rgb(255 255 255 / 0.82); border-color: rgb(15 23 42 / 0.08); box-shadow: 0 6px 18px -10px rgb(15 23 42 / 0.25); }
:global(.panel-shell[data-theme="light"] .pch__pi) { color: color-mix(in srgb, var(--b1) 70%, #0f172a); background: color-mix(in srgb, var(--b1) 16%, #fff); }
:global(.panel-shell[data-theme="light"] .pch__note) { color: #64748b; }
:global(.panel-shell[data-theme="light"] .pch--epic) { --b1: #334155 !important; --ink: #ffffff !important; }

@keyframes pch-slide { to { transform: translateX(-50%); } }
@keyframes pch-spin { to { transform: rotate(360deg); } }
@keyframes pch-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-6px); } }
@media (prefers-reduced-motion: reduce) { .pch__ring, .pch__core, .pch__row { animation: none; } }
@media (max-width: 600px) {
  .pch { border-radius: 20px; }
  .pch__logo { width: 7rem; height: 7rem; }
  .pch__core { width: 4.2rem; height: 4.2rem; border-radius: 20px; }
  .pch__cta { width: 100%; }
  .pch__perks--4 { grid-template-columns: 1fr; }
  .pch__mark { font-size: 10rem !important; }
  .pch__tile { width: 6.5rem; border-radius: 10px; }
}
</style>
