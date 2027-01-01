<script setup lang="ts">
/** Oynadıklarım, Bitirdiklerim ve Bu yıl listelerinin boş hâli. Arka planda üyenin kendi oyunları, azsa bilinen oyunlar kayar. */
import ShowcaseEmpty, { steamCover, type ShowcaseLink } from "~/components/common/ShowcaseEmpty.vue";

type Kind = "playing" | "completed" | "year";
const props = defineProps<{
  kind: Kind;
  /** Üyenin başka listelerindeki oyunlar (kapakları için) */
  games?: any[];
  /** Geçen yıl bitirdiği oyun sayısı (yalnızca "year") */
  lastYear?: number;
}>();

const { locale } = useAppLocale();
const L = (t: string, e: string) => (locale.value === "en" ? e : t);
const year = new Date().getFullYear();

const COLORS: Record<Kind, { c1: string; c2: string; ink: string }> = {
  playing: { c1: "#38bdf8", c2: "#0b2f4f", ink: "#04131f" },
  completed: { c1: "#fbbf24", c2: "#4a2f05", ink: "#1f1300" },
  year: { c1: "#69f0ae", c2: "#06402a", ink: "#04140a" },
};
const ICON: Record<Kind, string> = { playing: "mdi-controller-classic-outline", completed: "mdi-trophy-outline", year: "mdi-flag-checkered" };
const KNOWN = [1245620, 1086940, 1091500, 292030, 1174180, 413150, 367520, 1145360, 1593500, 1817070, 1151640, 990080, 2050650, 588650, 1057090, 504230];

const covers = computed(() => {
  const own = (props.games || []).map((g) => String(g?.cover_image || "")).filter((u) => /^https:\/\//.test(u) && !/steamstatic|steamcdn/i.test(u));
  return [...new Set([...own, ...KNOWN.map(steamCover)])].slice(0, 16);
});

const plan: ShowcaseLink = { to: "/dashboard/ne-oynasam", icon: "mdi-dice-multiple-outline", text: L("Ne oynasam?", "What should I play?") };
const text = computed(() => {
  if (props.kind === "playing")
    return {
      eyebrow: L("Şu an oynadıklarım · boş", "Now playing · empty"),
      title: L("Sıradaki oyunun hangisi?", "What are you playing next?"),
      description: L("Bir oyuna başla, gerisini biz takip edelim. Oynadığın oyun burada kendiliğinden belirir.", "Start a game and we'll keep track. What you play shows up here on its own."),
      perks: [
        { i: "mdi-auto-fix", t: L("10 dakika oynayınca kendiliğinden eklenir", "Added on its own after 10 minutes of play") },
        { i: "mdi-progress-clock", t: L("Hikâyenin neresinde olduğunu görürsün", "See how far into the story you are") },
        { i: "mdi-trophy-outline", t: L("Bitirince Bitirdiklerim'e de eklenir", "Finish it and it joins your completed games") },
      ],
      links: [plan, { to: "/dashboard/account", icon: "mdi-link-variant", text: L("Platformlarını bağla", "Link your platforms") }],
    };
  if (props.kind === "completed")
    return {
      eyebrow: L("Bitirdiğim oyunlar · boş", "Completed games · empty"),
      title: L("İlk kupanın yeri hazır", "Your first trophy has a spot waiting"),
      description: L("Bir oyunun ana hikâyesini tamamladığında burada yerini alır ve koleksiyonun büyümeye başlar.", "Finish a game's main story and it takes its place here. Your collection grows from there."),
      perks: [
        { i: "mdi-auto-fix", t: L("Hikâyeyi bitirince kendiliğinden gelir", "Arrives on its own when you finish the story") },
        { i: "mdi-medal-outline", t: L("Rozetlerine ve seviyene sayılır", "Counts toward your badges and level") },
        { i: "mdi-account-group-outline", t: L("Oyuncu profilinde görünür", "Shows on your player profile") },
      ],
      links: [
        { to: "/dashboard/playing", icon: "mdi-play-circle-outline", text: L("Şu an oynadıklarım", "Now playing") },
        { to: "/dashboard/account", icon: "mdi-link-variant", text: L("Platformlarını bağla", "Link your platforms") },
      ],
    };
  const n = props.lastYear || 0;
  return {
    eyebrow: L(`${year} · yeni sayfa`, `${year} · fresh start`),
    title: L("Bu yılın ilk oyunu hangisi olacak?", "What will you finish first this year?"),
    description: n
      ? L(`Geçen yıl ${n} oyun bitirdin. Bu yılın ilkini bitirdiğinde burada göreceksin.`, `You finished ${n} ${n === 1 ? "game" : "games"} last year. This year's first will show up right here.`)
      : L("Bu yıl bitirdiğin her oyun burada toplanır ve hedefini doldurur.", "Every game you finish this year lands here and fills up your goal."),
    perks: [
      { i: "mdi-auto-fix", t: L("Bitirdiklerim'e eklenen oyun buraya da gelir", "Games added to completed land here too") },
      { i: "mdi-target", t: L("Her oyun yıllık hedefini doldurur", "Each game moves your yearly goal") },
      { i: "mdi-movie-open-star-outline", t: L("Aralık'ta yıl özeti videona girer", "Joins your recap video in December") },
    ],
    links: [plan, { to: "/dashboard/completed", icon: "mdi-trophy-outline", text: L("Bitirdiğim oyunlar", "Completed games") }],
  };
});
</script>

<template>
  <ShowcaseEmpty :icon="ICON[kind]" :colors="COLORS[kind]" :covers="covers" v-bind="text" />
</template>
