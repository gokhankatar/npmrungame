<script setup lang="ts">
/**
 * Oyuncu Kimliği kartı: 360 x 640 (PNG'de ×3 = 1080 x 1920, story boyutu).
 * Görseller img-proxy'den geçer (PNG'ye gömülebilsin diye). Renkler temadan bağımsız: kart hep koyu.
 */
import type { IdentityStats } from "~/utils/identity/gamerIdentity";
import { EPIC_GAMES_ICON } from "~/utils/panel/panelNav";

export type CardPlatform = "steam" | "psn" | "xbox" | "epic" | "nintendo";
export type CardData = {
  name: string;
  avatar: string | null;
  createdAt: number | null;
  stats: IdentityStats;
  top: { name: string; hours: number; image: string | null; platforms: CardPlatform[] }[];
  platforms: { platform: CardPlatform; games: number; hours: number }[];
  percentile: number | null;
};
export type ArchInfo = { icon: string; title: string; desc: string; color: string };

const props = defineProps<{ data: CardData; arch: ArchInfo; en: boolean }>();
const root = ref<HTMLElement | null>(null);
defineExpose({ root });

const L = (t: string, e: string) => (props.en ? e : t);
const nf = (n: number, d = 0) => n.toLocaleString(props.en ? "en" : "tr", { maximumFractionDigits: d, minimumFractionDigits: 0 });
const tl = (cents: number) => `${nf(Math.round(cents / 100))} TL`;
const proxied = (url: string | null | undefined) => (url && /^https?:\/\//.test(url) ? `/api/img-proxy?url=${encodeURIComponent(url)}` : url || "");
const years = computed(() => (props.data.createdAt ? Math.max(0, Math.floor((Date.now() - props.data.createdAt) / (365.25 * 86_400_000))) : null));

const PLAT: Record<CardPlatform, { icon: string; label: string }> = {
  steam: { icon: "mdi-steam", label: "Steam" },
  psn: { icon: "mdi-sony-playstation", label: "PlayStation" },
  xbox: { icon: "mdi-microsoft-xbox", label: "Xbox" },
  epic: { icon: EPIC_GAMES_ICON, label: "Epic" },
  nintendo: { icon: "mdi-nintendo-switch", label: "Nintendo" },
};
const plats = computed(() => props.data.platforms.filter((p) => p.hours > 0 || p.games > 0));
const bg = computed(() => props.data.top.find((t) => t.image)?.image || null);

const finishLine = computed(() => {
  const s = props.data.stats;
  if (!s.backlog) return L("Birikmiş oyunun yok. Saygı duyuyoruz.", "No backlog at all. Respect.");
  if (s.finishYear == null) return L(`Bu tempoyla ${s.backlog} birikmiş oyununu hiç bitiremiyorsun.`, `At this pace you'll never finish your ${s.backlog} backlog games.`);
  if (s.finishYear - new Date().getFullYear() <= 0) return L(`Birikmiş ${s.backlog} oyunu bu yıl bitirirsin.`, `You'll clear ${s.backlog} backlog games this year.`);
  return L(`Bu tempoyla birikmiş ${s.backlog} oyununu ${s.finishYear}'de bitirirsin.`, `At this pace you'll clear ${s.backlog} backlog games in ${s.finishYear}.`);
});
const whoLine = computed(() => {
  const parts = [
    years.value ? L(`${years.value} yıldır oyuncu`, `${years.value} years a gamer`) : null,
    L(`${nf(props.data.stats.games)} oyun`, `${nf(props.data.stats.games)} games`),
    plats.value.length > 1 ? L(`${plats.value.length} platform`, `${plats.value.length} platforms`) : null,
  ];
  return parts.filter(Boolean).join(" · ");
});
</script>

<template>
  <article ref="root" class="kc" :style="{ '--ac': arch.color }">
    <img v-if="bg" class="kc__bgimg" :src="proxied(bg)" alt="" crossorigin="anonymous" />
    <div class="kc__shade" />
    <div class="kc__in">
      <header class="kc__head">
        <span class="kc__brand"><img src="/media/brand/oyuntakip-logo.png" alt="" width="22" height="22" />npmrungame</span>
        <span class="kc__label">{{ L("OYUNCU KİMLİĞİ", "GAMER IDENTITY") }}</span>
      </header>

      <div class="kc__who">
        <img v-if="data.avatar" :src="proxied(data.avatar)" alt="" crossorigin="anonymous" referrerpolicy="no-referrer" />
        <span v-else class="kc__noav">{{ data.name.slice(0, 1) }}</span>
        <div>
          <b>{{ data.name }}</b>
          <small>{{ whoLine }}</small>
        </div>
      </div>

      <div class="kc__arch">
        <span class="kc__archico"><v-icon :icon="arch.icon" size="24" /></span>
        <h2>{{ arch.title }}</h2>
        <p>{{ arch.desc }}</p>
      </div>

      <div class="kc__big">
        <strong>{{ nf(data.stats.days, 1) }}</strong>
        <span>{{ L("gün", "days") }}</span>
        <small>{{ L(`hayatının oyunda geçen kısmı · ${nf(Math.round(data.stats.totalMin / 60))} saat`, `of your life in games · ${nf(Math.round(data.stats.totalMin / 60))} hours`) }}</small>
      </div>

      <ul v-if="plats.length" class="kc__plats">
        <li v-for="p in plats" :key="p.platform" :title="PLAT[p.platform].label">
          <v-icon :icon="PLAT[p.platform].icon" size="13" />
          <b>{{ nf(p.hours) }}</b><small>{{ L("sa", "h") }}</small>
        </li>
      </ul>

      <ul class="kc__grid">
        <li><v-icon icon="mdi-cash-multiple" size="15" /><b>{{ tl(data.stats.valueCents) }}</b><small>{{ L("kütüphane değeri", "library value") }}</small></li>
        <li><v-icon icon="mdi-package-variant-closed" size="15" /><b>{{ data.stats.unplayed }} {{ L("oyun", "games") }}</b><small>{{ L(`hiç açılmamış · ${tl(data.stats.unplayedValueCents)}`, `never opened · ${tl(data.stats.unplayedValueCents)}`) }}</small></li>
        <li><v-icon icon="mdi-translate" size="15" /><b>{{ data.stats.turkish }} {{ L("oyun", "games") }}</b><small>{{ L("Türkçe destekli", "with Turkish") }}</small></li>
        <li><v-icon icon="mdi-timer-sand" size="15" /><b>{{ nf(data.stats.backlogHours) }} {{ L("saat", "hours") }}</b><small>{{ L(`${data.stats.backlog} birikmiş oyun`, `${data.stats.backlog} backlog games`) }}</small></li>
      </ul>

      <p class="kc__finish"><v-icon icon="mdi-calendar-question" size="16" />{{ finishLine }}</p>

      <ol class="kc__top">
        <li v-for="(g, i) in data.top.slice(0, 3)" :key="g.name">
          <span>{{ i + 1 }}</span>
          <img v-if="g.image" :src="proxied(g.image)" alt="" crossorigin="anonymous" />
          <i v-else class="kc__noimg"><v-icon :icon="PLAT[g.platforms[0] || 'steam'].icon" size="13" /></i>
          <b>{{ g.name }}</b>
          <em>{{ nf(g.hours) }} {{ L("sa", "h") }}</em>
        </li>
      </ol>

      <footer class="kc__foot">
        <span v-if="data.percentile != null" class="kc__pct">{{ L(`Oyuncuların %${data.percentile}'inden fazla oynamış`, `Played more than ${data.percentile}% of players`) }}</span>
        <span class="kc__url">npmrungame.com/kimlik</span>
      </footer>
    </div>
  </article>
</template>

<style scoped>
.kc { --ac: #69f0ae; position: relative; width: 360px; height: 640px; flex: none; overflow: hidden; border-radius: 26px; color: #f1f5f9; background: #070b14; font-family: Montserrat, system-ui, sans-serif; text-align: left; box-shadow: 0 40px 90px -30px color-mix(in srgb, var(--ac) 55%, transparent), 0 0 0 1px rgb(255 255 255 / 0.08); }
.kc__bgimg { position: absolute; inset: 0 0 auto; width: 100%; height: 300px; object-fit: cover; filter: saturate(1.1); opacity: 0.55; }
.kc__shade { position: absolute; inset: 0; background: linear-gradient(180deg, rgb(7 11 20 / 0.25) 0%, rgb(7 11 20 / 0.85) 36%, #070b14 52%), radial-gradient(120% 60% at 100% 100%, color-mix(in srgb, var(--ac) 22%, transparent), transparent 60%); }
.kc__in { position: relative; display: flex; flex-direction: column; gap: 7px; height: 100%; padding: 18px 20px 16px; box-sizing: border-box; }
.kc__head { display: flex; align-items: center; justify-content: space-between; }
.kc__brand { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 900; }
.kc__brand img { border-radius: 50%; }
.kc__label { padding: 4px 9px; border-radius: 999px; font-size: 9px; font-weight: 900; letter-spacing: 0.14em; color: var(--ac); background: rgb(7 11 20 / 0.6); border: 1px solid color-mix(in srgb, var(--ac) 45%, transparent); }
.kc__who { display: flex; align-items: center; gap: 10px; margin-top: 2px; }
.kc__who img, .kc__noav { width: 44px; height: 44px; flex: none; border-radius: 14px; border: 2px solid var(--ac); object-fit: cover; }
.kc__noav { display: grid; place-items: center; font-size: 18px; font-weight: 900; color: #070b14; background: var(--ac); }
.kc__who b { display: block; max-width: 230px; overflow: hidden; font-size: 17px; font-weight: 900; text-overflow: ellipsis; white-space: nowrap; }
.kc__who small { font-size: 11px; font-weight: 600; opacity: 0.75; }
.kc__arch { display: grid; gap: 3px; margin-top: 2px; }
.kc__archico { display: grid; place-items: center; width: 36px; height: 36px; margin-bottom: 2px; border-radius: 13px; color: #070b14; background: var(--ac); box-shadow: 0 10px 30px -8px var(--ac); }
.kc__arch h2 { margin: 0; font-size: 24px; font-weight: 900; line-height: 1.05; letter-spacing: -0.01em; color: var(--ac); }
.kc__arch p { margin: 0; font-size: 11.5px; font-weight: 600; line-height: 1.42; opacity: 0.85; }
.kc__big { display: grid; grid-template-columns: auto 1fr; align-items: baseline; column-gap: 8px; }
.kc__big strong { font-size: 44px; font-weight: 900; line-height: 1; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; }
.kc__big span { font-size: 20px; font-weight: 900; color: var(--ac); }
.kc__big small { grid-column: 1 / -1; font-size: 11px; font-weight: 600; opacity: 0.7; }
.kc__plats { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 4px; margin: 0; padding: 0; list-style: none; }
.kc__plats li { display: flex; align-items: center; justify-content: center; gap: 3px; min-width: 0; padding: 3px 4px; border-radius: 999px; font-size: 10px; white-space: nowrap; background: rgb(255 255 255 / 0.07); border: 1px solid rgb(255 255 255 / 0.1); }
.kc__plats .v-icon { color: var(--ac); }
.kc__plats b { font-weight: 900; font-variant-numeric: tabular-nums; }
.kc__plats small { font-weight: 700; opacity: 0.7; }
.kc__grid { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; margin: 0; padding: 0; list-style: none; }
.kc__grid li { display: grid; gap: 1px; padding: 6px 10px; border-radius: 12px; background: rgb(255 255 255 / 0.06); border: 1px solid rgb(255 255 255 / 0.08); }
.kc__grid .v-icon { color: var(--ac); }
.kc__grid b { font-size: 14.5px; font-weight: 900; font-variant-numeric: tabular-nums; }
.kc__grid small { font-size: 9.5px; font-weight: 600; line-height: 1.3; opacity: 0.7; }
.kc__finish { display: flex; align-items: flex-start; gap: 6px; margin: 0; padding: 8px 11px; border-radius: 12px; font-size: 11px; font-weight: 750; line-height: 1.4; background: color-mix(in srgb, var(--ac) 14%, transparent); border: 1px solid color-mix(in srgb, var(--ac) 35%, transparent); }
.kc__finish .v-icon { flex: none; color: var(--ac); }
.kc__top { display: grid; gap: 5px; margin: 0; padding: 0; list-style: none; }
.kc__top li { display: grid; grid-template-columns: 14px 54px minmax(0, 1fr) auto; align-items: center; gap: 8px; font-size: 11.5px; }
.kc__top span { font-weight: 900; color: var(--ac); }
.kc__top img, .kc__noimg { width: 54px; height: 25px; border-radius: 6px; object-fit: cover; }
.kc__noimg { display: grid; place-items: center; background: rgb(255 255 255 / 0.08); }
.kc__top b { overflow: hidden; font-weight: 800; text-overflow: ellipsis; white-space: nowrap; }
.kc__top em { font-style: normal; font-weight: 800; opacity: 0.75; font-variant-numeric: tabular-nums; }
.kc__foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: auto; font-size: 10px; font-weight: 800; }
.kc__pct { padding: 4px 8px; border-radius: 999px; color: #070b14; background: var(--ac); }
.kc__url { margin-left: auto; opacity: 0.7; letter-spacing: 0.02em; }
</style>
