<script setup lang="ts">
/**
 * Sayfaların soluk arka plan görseli: her gün (TSİ gece yarısı) sıradaki oyuna geçer.
 * Karartma ve solukluk sayfanın kendi sınıfından gelir. Görseller logosuz IGDB çizimleri.
 */
const ART = [
  "ar76sb", // ELDEN RING
  "ar77o1", // Path of Exile 2
  "ar6w51", // Grand Theft Auto VI
  "ar3mkv", // Bloodborne
  "ar3se9", // God of War Ragnarök
  "ar5iqy", // Lies of P
  "ar76s7", // Red Dead Redemption 2
  "ar3lze", // The Witcher 3
  "ar4u6z", // Ghost of Tsushima
  "ar770w", // Baldur's Gate 3
  "ar4prh", // Hollow Knight: Silksong
  "ar6arr", // Diablo IV
  "ar3sed", // Horizon Forbidden West
];
const FALLBACK = "/media/misc/auth-bg.jpg";

// Sunucu ve tarayıcı aynı günü kullansın (hydration)
const day = useState("backdrop-day", () => Math.floor((Date.now() + 3 * 3_600_000) / 86_400_000));
const broken = ref(false);
const src = computed(() => (broken.value ? FALLBACK : `https://images.igdb.com/igdb/image/upload/t_1080p/${ART[day.value % ART.length]}.jpg`));
</script>

<template>
  <img :src="src" alt="" width="1920" height="1080" decoding="async" referrerpolicy="no-referrer" @error="broken = true" />
</template>
