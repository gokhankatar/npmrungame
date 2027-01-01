<script setup lang="ts">
/**
 * Platform bağlı değilken gösterilen boş durum: platformun logosu ve renkleriyle, bağlayınca ne kazanılacağını anlatır.
 * Düğme varsayılan olarak `cta` yayar; PSN gibi kendi sihirbazı olanlar slot ile verir.
 */
import ShowcaseEmpty, { steamCover } from "~/components/common/ShowcaseEmpty.vue";
import { EPIC_GAMES_ICON } from "~/utils/panel/panelNav";

type Platform = "steam" | "psn" | "xbox" | "youtube" | "epic" | "nintendo" | "ubisoft";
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
  ubisoft: { name: "Ubisoft", logo: "mdi-ubisoft", c1: "#5b9bff", c2: "#0b2a6b", ink: "#04101f" },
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
  ubisoft: [2208920, 812140, 582160, 359550, 552520, 2369390, 916440, 2221490, 289650, 242050, 220240, 298110, 460930, 447040, 365590, 646910],
};
const covers = computed(() => WALL[props.platform].map(steamCover));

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
    case "ubisoft":
      return [
        { i: "mdi-key-remove", t: L("Ubisoft'a giriş yapman gerekmez", "No Ubisoft sign-in needed") },
        { i: "mdi-monitor-dashboard", t: L("Kurulu oyunların kendiliğinden gelir", "Your installed games show up on their own") },
        { i: "mdi-timer-outline", t: L("Oynama süreni bundan sonra uygulama ölçer", "The app tracks your playtime from now on") },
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
    : props.platform === "epic" || props.platform === "nintendo" || props.platform === "ubisoft"
      ? L("Veriler kendi bilgisayarından okunur; şifren bize hiç gelmez.", "Data is read on your own PC; we never see your password.")
      : L("Bağlantıyı istediğin an hesap ayarlarından kaldırabilirsin.", "You can unlink anytime from your account settings."),
);
</script>

<template>
  <ShowcaseEmpty
    :class="`pch--${platform}`"
    :icon="brand.logo"
    :colors="brand"
    :eyebrow="`${brand.name} · ${L('bağlı değil', 'not linked')}`"
    :title="title"
    :description="description"
    :perks="perks"
    :covers="covers"
    :note="note"
  >
    <slot>
      <button type="button" class="pch__cta" @click="emit('cta')">
        <v-icon :icon="ctaIcon || brand.logo" size="20" />{{ ctaText }}
      </button>
    </slot>
  </ShowcaseEmpty>
</template>

<style scoped>
/* Epic'in logosu beyaz: aydınlık temada koyu ton */
:global(.panel-shell[data-theme="light"] .pch--epic) { --b1: #334155 !important; --ink: #ffffff !important; }
</style>
