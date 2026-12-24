<script setup lang="ts">
/**
 * Oyuncu Kimliği (yalnızca üyeler): bağlı tüm platformlardan (Steam, PlayStation, Xbox, Epic, Nintendo)
 * tek kart. Story boyutunda (9:16) PNG olarak indirilir, Web Share ile paylaşılır.
 */
import { toPng } from "html-to-image";
import IdentityCard, { type ArchInfo, type CardData } from "~/components/identity/IdentityCard.vue";
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import type { ArchetypeKey } from "~/utils/identity/gamerIdentity";
import { EPIC_GAMES_ICON } from "~/utils/panel/panelNav";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });

type Result = CardData & { missing: string[]; unpriced: number; at: number };

const { tx, locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const L = (t: string, e: string) => (en.value ? e : t);
useSeoMeta({ title: () => `${tx("panel.nav.identity")} | npmrungame`, robots: "noindex, nofollow" });

const { $auth } = useNuxtApp() as any;
async function authHeaders(): Promise<Record<string, string>> {
  const token = await $auth?.currentUser?.getIdToken?.();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

const res = ref<Result | null>(null);
const err = ref<string | null>(null);
const busy = ref(false);
const shareMsg = ref("");
const exporting = ref(false);
const card = ref<{ root: HTMLElement | null } | null>(null);

const STEPS = computed(() => [
  L("Kütüphanelerin toplanıyor…", "Gathering your libraries…"),
  L("PlayStation, Xbox, Epic ve Nintendo okunuyor…", "Reading PlayStation, Xbox, Epic and Nintendo…"),
  L("Aynı oyunlar birleştiriliyor…", "Merging the same games…"),
  L("Fiyatlar ve Türkçe oyunlar bulunuyor…", "Finding prices and Turkish games…"),
  L("Hayatının kaç günü gitti, hesaplanıyor…", "Calculating how many days you've spent…"),
]);
const step = ref(0);
let stepTimer: ReturnType<typeof setInterval> | undefined;

async function load(fresh = false) {
  if (busy.value) return;
  busy.value = true;
  err.value = null;
  step.value = 0;
  stepTimer = setInterval(() => (step.value = Math.min(step.value + 1, STEPS.value.length - 1)), 2600);
  try {
    res.value = await $fetch<Result>("/api/identity/me", { query: fresh ? { fresh: "1" } : {}, headers: await authHeaders(), retry: 0, timeout: 90_000 });
  } catch (e: any) {
    err.value = String(e?.data?.data?.code || "failed");
  } finally {
    busy.value = false;
    clearInterval(stepTimer);
  }
}
onMounted(() => void load());
onBeforeUnmount(() => clearInterval(stepTimer));

const ARCH = computed<Record<ArchetypeKey, ArchInfo>>(() => {
  const top = res.value?.top[0]?.name || L("O oyun", "That game");
  const years = res.value?.createdAt ? Math.floor((Date.now() - res.value.createdAt) / (365.25 * 86_400_000)) : 0;
  return {
    collector: { icon: "mdi-bookshelf", color: "#fbbf24", title: L("Raf Koleksiyoncusu", "Shelf Collector"), desc: L("Oyun almak, oynamaktan daha keyifli geliyor. İndirimi görünce elin kendiliğinden gidiyor.", "Buying games beats playing them. A sale shows up and your hand just moves.") },
    loyal: { icon: "mdi-heart-pulse", color: "#f472b6", title: L("Tek Oyun Sadakatçisi", "One-Game Loyalist"), desc: L(`${top} senin ikinci evin. Diğer oyunlar sadece misafir.`, `${top} is your second home. Other games are just guests.`) },
    marathon: { icon: "mdi-run-fast", color: "#69f0ae", title: L("Maratoncu", "Marathoner"), desc: L("Bir oyuna başladın mı sonunu görmeden bırakmıyorsun.", "Once you start a game, you see it through.") },
    explorer: { icon: "mdi-compass-rose", color: "#66c0f4", title: L("Yarım Bırakan Kâşif", "Restless Explorer"), desc: L("Her oyunun ilk saatleri senin için macera; sonrası başkasının derdi.", "The first hours are the adventure. The rest is someone else's problem.") },
    veteran: { icon: "mdi-shield-star-outline", color: "#a78bfa", title: L("Emektar", "Veteran"), desc: L(`${years} yıldır oyun oynuyorsun. Sen bu işin eskisisin.`, `${years} years of gaming. You're an old hand.`) },
    balanced: { icon: "mdi-scale-balance", color: "#5eead4", title: L("Dengeli Oyuncu", "Balanced Player"), desc: L("Ne koleksiyoncu ne bağımlı: oyunu tadında oynuyorsun.", "Not a hoarder, not an addict: you play just right.") },
  };
});
const arch = computed(() => (res.value ? ARCH.value[res.value.stats.archetype] : null));
const nf = (n: number, d = 0) => n.toLocaleString(en.value ? "en" : "tr", { maximumFractionDigits: d, minimumFractionDigits: 0 });

const PLAT_NAME: Record<string, string> = { steam: "Steam", psn: "PlayStation", xbox: "Xbox", epic: "Epic Games", nintendo: "Nintendo" };
/** Platform ikonu ve marka rengi (kutu zemini / çubuk) */
const PLAT_META: Record<string, { icon: string; bg: string; fg: string }> = {
  steam: { icon: "mdi-steam", bg: "#1b4b73", fg: "#66c0f4" },
  psn: { icon: "mdi-sony-playstation", bg: "#0050b5", fg: "#4d9cff" },
  xbox: { icon: "mdi-microsoft-xbox", bg: "#107c10", fg: "#5ed15e" },
  epic: { icon: EPIC_GAMES_ICON, bg: "#3a3a40", fg: "#d4d4d8" },
  nintendo: { icon: "mdi-nintendo-switch", bg: "#d1001a", fg: "#ff5a6a" },
};
const totalHours = computed(() => Math.max(1, (res.value?.platforms || []).reduce((a, p) => a + p.hours, 0)));
const platRows = computed(() =>
  [...(res.value?.platforms || [])]
    .sort((a, b) => b.hours - a.hours)
    .map((p) => ({ ...p, share: Math.round((p.hours / totalHours.value) * 100), meta: PLAT_META[p.platform]! }))
);
const tlv = (cents: number) => `${nf(Math.round(cents / 100))} TL`;
const summary = computed(() => {
  const s = res.value?.stats;
  if (!s) return [];
  const weekly = s.weeklyMin / 60;
  return [
    { icon: "mdi-clock-outline", c: "105 240 174", v: `${nf(Math.round(s.totalMin / 60))}`, u: L("saat", "hours"), t: L("toplam oynama", "total playtime") },
    { icon: "mdi-gamepad-variant-outline", c: "102 192 244", v: nf(s.games), u: L("oyun", "games"), t: L(`${nf(s.played)} tanesi oynanmış`, `${nf(s.played)} played`) },
    { icon: "mdi-cash-multiple", c: "251 191 36", v: tlv(s.valueCents), u: "", t: L("kütüphane değeri", "library value") },
    { icon: "mdi-package-variant-closed", c: "244 114 182", v: nf(s.unplayed), u: L("oyun", "games"), t: L(`hiç açılmamış · ${tlv(s.unplayedValueCents)}`, `never opened · ${tlv(s.unplayedValueCents)}`) },
    { icon: "mdi-translate", c: "167 139 250", v: nf(s.turkish), u: L("oyun", "games"), t: L("Türkçe destekli", "with Turkish") },
    { icon: "mdi-speedometer", c: "45 212 191", v: nf(weekly, weekly < 10 ? 1 : 0), u: L("sa/hafta", "h/week"), t: s.paceSource === "recent" ? L("şu anki temponu", "your current pace") : L("ömür boyu ortalaman", "lifetime average") },
  ];
});
const connected = computed(() => new Set((res.value?.platforms || []).map((p) => p.platform)));
const notLinked = computed(() => (["steam", "psn", "xbox", "epic", "nintendo"] as const).filter((p) => !connected.value.has(p) && !res.value?.missing.includes(p)));

const ERRORS = computed<Record<string, string>>(() => ({
  no_platforms: L("Henüz hiçbir platform bağlamamışsın. Steam, PlayStation, Xbox, Epic ya da Nintendo'dan birini bağla, kartın hazır olsun.", "You haven't linked any platform yet. Link Steam, PlayStation, Xbox, Epic or Nintendo to get your card."),
  no_games: L("Bağlı platformlarında oyun bulamadık. Steam'de oyun ayrıntıların gizli olabilir.", "We couldn't find any games on your linked platforms. Your Steam game details may be private."),
  failed: L("Kartı şu an hazırlayamadık. Birazdan tekrar dene.", "We couldn't build your card right now. Try again in a moment."),
}));

// ---------------------------------------------------------------- görsel ve paylaşım
let fontCss: string | null = null;
/** İkon fontu (MDI) site içinden yüklü: @font-face'i bulup dosyasını görsele gömer */
async function iconFontCss(): Promise<string> {
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue; // başka alan adından gelen stil okunamaz
    }
    for (const r of Array.from(rules)) {
      if (!(r instanceof CSSFontFaceRule) || !/Material Design Icons/i.test(r.style.getPropertyValue("font-family"))) continue;
      const src = r.style.getPropertyValue("src");
      const url = src.match(/url\(["']?([^"')]+\.woff2[^"')]*)["']?\)/)?.[1] || src.match(/url\(["']?([^"')]+)["']?\)/)?.[1];
      if (!url) continue;
      const abs = new URL(url, sheet.href || location.href).href;
      const blob = await fetch(abs).then((x) => x.blob());
      const data = await new Promise<string>((ok) => {
        const fr = new FileReader();
        fr.onload = () => ok(String(fr.result));
        fr.readAsDataURL(blob);
      });
      return `@font-face{font-family:"Material Design Icons";src:url(${data}) format("woff2");font-weight:normal;font-style:normal;}`;
    }
  }
  return "";
}
async function cardPng(): Promise<string> {
  const el = card.value?.root;
  if (!el) throw new Error("no_card");
  if (fontCss == null) {
    const [text, icons] = await Promise.all([
      fetch("/api/font-embed-css").then((r) => (r.ok ? r.text() : "")).catch(() => ""),
      iconFontCss().catch(() => ""),
    ]);
    fontCss = `${text}\n${icons}`;
  }
  return await toPng(el, { cacheBust: true, pixelRatio: 3, fontEmbedCSS: fontCss, backgroundColor: "#070b14", style: { transform: "none" } });
}
async function download() {
  if (exporting.value) return;
  exporting.value = true;
  shareMsg.value = "";
  try {
    const a = document.createElement("a");
    a.download = "oyuncu-kimligi.png";
    a.href = await cardPng();
    a.click();
    shareMsg.value = L("Kart indirildi. Story'ne koymayı unutma!", "Card downloaded. Post it to your story!");
  } catch {
    shareMsg.value = L("Görsel oluşturulamadı, tekrar dene.", "Couldn't create the image, try again.");
  } finally {
    exporting.value = false;
  }
}
const shareText = computed(() =>
  res.value && arch.value
    ? L(`Ben bir ${arch.value.title}: hayatımın ${nf(res.value.stats.days, 1)} günü oyunda. Senin oyuncu kimliğin ne? npmrungame.com/kimlik`, `I'm a ${arch.value.title}: ${nf(res.value.stats.days, 1)} days of my life in games. What's your gamer identity? npmrungame.com/kimlik`)
    : ""
);
async function share() {
  if (!res.value) return;
  try {
    if (navigator.share) {
      let files: File[] = [];
      try {
        const blob = await (await fetch(await cardPng())).blob();
        files = [new File([blob], "oyuncu-kimligi.png", { type: "image/png" })];
      } catch {
        /* görselsiz paylaş */
      }
      const payload: ShareData = { title: L("Oyuncu Kimliğim", "My Gamer Identity"), text: shareText.value };
      await navigator.share(files.length && navigator.canShare?.({ files }) ? { ...payload, files } : payload);
      return;
    }
    await navigator.clipboard.writeText(shareText.value);
    shareMsg.value = L("Paylaşım metni panoya kopyalandı.", "Share text copied.");
  } catch {
    /* kullanıcı vazgeçti */
  }
}
const updated = computed(() => (res.value ? new Date(res.value.at).toLocaleString(en.value ? "en-GB" : "tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : ""));
</script>

<template>
  <div class="oki">
    <div class="oki__head">
      <div>
        <PanelPageTitle :text="tx('panel.nav.identity')" />
        <p class="adm-page__lead">{{ L("Bağlı tüm platformlarından tek kart: oyuna verdiğin günler, kütüphanenin değeri, hiç açmadığın oyunlar ve oyuncu tipin.", "One card from all your linked platforms: days spent gaming, library value, unopened games and your player type.") }}</p>
      </div>
      <button v-if="res" type="button" class="oki__btn" :disabled="busy" @click="load(true)">
        <v-icon :icon="busy ? 'mdi-loading' : 'mdi-refresh'" size="17" :class="{ oki__spin: busy }" />{{ L("Yenile", "Refresh") }}
      </button>
    </div>

    <div v-if="busy && !res" class="oki__loading" aria-live="polite">
      <div class="oki__ghost"><span /><span /><span /></div>
      <p>{{ STEPS[step] }}</p>
      <small>{{ L("İlk kart 30 saniye kadar sürebilir; sonrakiler anında açılır.", "The first card can take about 30 seconds; after that it opens instantly.") }}</small>
    </div>

    <div v-else-if="err" class="oki__err" role="alert">
      <v-icon icon="mdi-card-account-details-star-outline" size="30" />
      <p>{{ ERRORS[err] || ERRORS.failed }}</p>
      <div class="oki__acts">
        <NuxtLink to="/dashboard/platforms" class="oki__btn oki__btn--main"><v-icon icon="mdi-link-variant" size="17" />{{ L("Platform bağla", "Link a platform") }}</NuxtLink>
        <button type="button" class="oki__btn" @click="load(true)"><v-icon icon="mdi-refresh" size="17" />{{ L("Tekrar dene", "Try again") }}</button>
      </div>
    </div>

    <section v-else-if="res && arch" class="oki__result">
      <div class="oki__cardwrap">
        <IdentityCard ref="card" :data="res" :arch="arch" :en="en" />
      </div>

      <div class="oki__side">
        <div class="oki__hero" :style="{ '--ac': arch.color }">
          <span class="oki__heroico"><v-icon :icon="arch.icon" size="26" /></span>
          <div class="oki__herotxt">
            <small>{{ L("Senin oyuncu tipin", "Your player type") }}</small>
            <h2>{{ arch.title }}</h2>
            <p>{{ L("Kartın hazır. Story boyutunda indir, arkadaşlarına at: bakalım kim daha çok ömür vermiş.", "Your card is ready. Download it story-sized and send it to friends: who's spent more of their life?") }}</p>
            <div v-if="res.stats.traits.length" class="oki__traits">
              <span v-for="t in res.stats.traits" :key="t" :style="{ '--ac': ARCH[t].color }"><v-icon :icon="ARCH[t].icon" size="14" />{{ ARCH[t].title }}</span>
            </div>
            <div class="oki__acts">
              <button type="button" class="oki__btn oki__btn--main" :disabled="exporting" @click="download"><v-icon :icon="exporting ? 'mdi-loading' : 'mdi-download'" size="17" :class="{ oki__spin: exporting }" />{{ L("Görsel olarak indir", "Download image") }}</button>
              <button type="button" class="oki__btn" @click="share"><v-icon icon="mdi-share-variant" size="17" />{{ L("Paylaş", "Share") }}</button>
            </div>
            <p v-if="shareMsg" class="oki__msg" aria-live="polite">{{ shareMsg }}</p>
          </div>
        </div>

        <h3 class="oki__h">{{ L("Özet", "Summary") }}</h3>
        <ul class="oki__sum">
          <li v-for="x in summary" :key="x.icon" :style="{ '--c': x.c }">
            <span class="oki__sumico"><v-icon :icon="x.icon" size="19" /></span>
            <div>
              <b>{{ x.v }} <small v-if="x.u">{{ x.u }}</small></b>
              <span>{{ x.t }}</span>
            </div>
          </li>
        </ul>

        <h3 class="oki__h">{{ L("Platformların", "Your platforms") }}</h3>
        <ul class="oki__plats">
          <li v-for="p in platRows" :key="p.platform" :style="{ '--pbg': p.meta.bg, '--pfg': p.meta.fg }">
            <span class="oki__pico"><v-icon :icon="p.meta.icon" size="22" /></span>
            <div class="oki__pbody">
              <div class="oki__ptop">
                <b>{{ PLAT_NAME[p.platform] }}</b>
                <em>%{{ p.share }}</em>
              </div>
              <span>{{ L(`${nf(p.hours)} saat · ${nf(p.games)} oyun`, `${nf(p.hours)} hours · ${nf(p.games)} games`) }}</span>
              <i class="oki__pbar"><i :style="{ width: `${Math.max(2, p.share)}%` }" /></i>
            </div>
          </li>
        </ul>

        <p v-if="res.missing.includes('steam')" class="oki__warn">
          <v-icon icon="mdi-lock-outline" size="16" />
          {{ L("Steam oyunlarını okuyamadık: oyun ayrıntıların gizli olabilir.", "We couldn't read your Steam games: your game details may be private.") }}
          <a href="https://steamcommunity.com/my/edit/settings" target="_blank" rel="noopener noreferrer">{{ L("Gizlilik ayarlarını aç", "Open privacy settings") }}</a>
        </p>
        <p v-for="m in res.missing.filter((x) => x !== 'steam')" :key="m" class="oki__warn">
          <v-icon icon="mdi-alert-circle-outline" size="16" />{{ L(`${PLAT_NAME[m] || m} şu an okunamadı; karta katılmadı.`, `${PLAT_NAME[m] || m} couldn't be read right now; it's not on the card.`) }}
        </p>

        <div v-if="notLinked.length" class="oki__cta">
          <v-icon icon="mdi-star-four-points" size="22" />
          <div>
            <b>{{ L("Kartın daha da büyüyebilir", "Your card can grow") }}</b>
            <div class="oki__nl">
              <span v-for="p in notLinked" :key="p" :style="{ background: PLAT_META[p]!.bg }" :title="PLAT_NAME[p]"><v-icon :icon="PLAT_META[p]!.icon" size="16" /></span>
            </div>
            <p>{{ L(`${notLinked.map((p) => PLAT_NAME[p]).join(", ")} bağlı değil. Bağlarsan saatlerin ve oyunların karta eklenir.`, `${notLinked.map((p) => PLAT_NAME[p]).join(", ")} not linked. Link them to add their hours and games.`) }}</p>
            <NuxtLink to="/dashboard/platforms" class="oki__btn oki__btn--main"><v-icon icon="mdi-link-variant" size="17" />{{ L("Platform bağla", "Link platforms") }}</NuxtLink>
          </div>
        </div>

        <p class="oki__note">
          {{ L("Fiyatlar Steam Türkiye liste fiyatı; konsol ve Epic oyunları Steam'deki karşılığıyla fiyatlanır. Aynı oyun birden çok platformdaysa bir kez sayılır.", "Prices are Steam Turkey list prices; console and Epic games are priced by their Steam version. A game on several platforms counts once.") }}
          <template v-if="res.unpriced">{{ L(` Fiyatı bulunamayan ${res.unpriced} oyun değere katılmadı.`, ` ${res.unpriced} games without a price aren't in the value.`) }}</template>
          {{ L(`Son güncelleme: ${updated}.`, `Updated ${updated}.`) }}
        </p>
      </div>
    </section>
  </div>
</template>

<style scoped>
.oki { display: grid; gap: 1.2rem; }
.oki__head { display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem; }
.oki__btn { display: inline-flex; align-items: center; justify-content: center; gap: 0.4rem; padding: 0.65rem 1rem; border-radius: 0.8rem; font: inherit; font-size: 0.88rem; font-weight: 800; color: inherit; text-decoration: none; white-space: nowrap; background: rgb(255 255 255 / 0.06); border: 1px solid rgb(255 255 255 / 0.14); cursor: pointer; transition: transform 0.2s, background 0.2s; }
.oki__btn:hover:not(:disabled) { transform: translateY(-1px); background: rgb(255 255 255 / 0.1); }
.oki__btn:disabled { opacity: 0.6; cursor: default; }
.oki__btn--main { color: #06130c; background: linear-gradient(135deg, #69f0ae, #5eead4); border-color: transparent; }
.oki__btn--main:hover:not(:disabled) { background: linear-gradient(135deg, #7df5bb, #6ff0dc); }
.oki__spin { animation: oki-spin 0.9s linear infinite; }
@keyframes oki-spin { to { transform: rotate(360deg); } }

.oki__loading { display: grid; justify-items: center; gap: 0.6rem; padding: 3rem 1rem; text-align: center; }
.oki__loading p { margin: 0; font-weight: 800; color: #69f0ae; animation: oki-pulse 1.6s ease-in-out infinite; }
.oki__loading small { opacity: 0.7; }
@keyframes oki-pulse { 50% { opacity: 0.45; } }
.oki__ghost { display: grid; gap: 10px; width: 220px; height: 300px; padding: 20px; border-radius: 22px; background: rgb(255 255 255 / 0.04); border: 1px solid rgb(255 255 255 / 0.08); }
.oki__ghost span { border-radius: 10px; background: linear-gradient(90deg, rgb(255 255 255 / 0.05), rgb(105 240 174 / 0.14), rgb(255 255 255 / 0.05)); background-size: 200% 100%; animation: oki-shine 1.4s linear infinite; }
@keyframes oki-shine { to { background-position: -200% 0; } }

.oki__err { display: grid; justify-items: center; gap: 0.8rem; max-width: 34rem; margin: 1rem auto; padding: 2rem 1.4rem; border-radius: 1.2rem; text-align: center; background: rgb(255 255 255 / 0.04); border: 1px solid rgb(255 255 255 / 0.1); }
.oki__err > .v-icon { color: #69f0ae; }
.oki__err p { margin: 0; line-height: 1.6; }

.oki__result { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: start; gap: 2.2rem; }
.oki__cardwrap { animation: oki-in 0.7s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
@keyframes oki-in { from { opacity: 0; transform: translateY(20px) scale(0.97); } }
.oki__side { display: grid; align-content: start; gap: 0.9rem; }
.oki__hero { --ac: #69f0ae; position: relative; display: flex; gap: 1rem; padding: 1.3rem 1.4rem; border-radius: 1.3rem; overflow: hidden; background: radial-gradient(120% 140% at 100% 0%, color-mix(in srgb, var(--ac) 18%, transparent), transparent 60%), rgb(255 255 255 / 0.035); border: 1px solid color-mix(in srgb, var(--ac) 30%, transparent); }
.oki__heroico { display: grid; place-items: center; flex: none; width: 3.2rem; height: 3.2rem; border-radius: 1rem; color: #070b14; background: var(--ac); box-shadow: 0 14px 34px -12px var(--ac); }
.oki__herotxt { display: grid; gap: 0.55rem; min-width: 0; }
.oki__herotxt small { font-size: 0.72rem; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase; opacity: 0.65; }
.oki__herotxt h2 { margin: -0.2rem 0 0; font-size: 1.7rem; font-weight: 900; line-height: 1.1; color: var(--ac); }
.oki__herotxt p { margin: 0; line-height: 1.55; opacity: 0.8; }
.oki__acts { display: flex; flex-wrap: wrap; gap: 0.55rem; }
.oki__msg { font-size: 0.85rem; font-weight: 700; color: #69f0ae; }
.oki__traits { display: flex; flex-wrap: wrap; gap: 0.4rem; }
.oki__traits span { display: inline-flex; align-items: center; gap: 0.3rem; padding: 0.3rem 0.7rem; border-radius: 999px; font-size: 0.78rem; font-weight: 800; color: var(--ac); background: color-mix(in srgb, var(--ac) 12%, transparent); border: 1px solid color-mix(in srgb, var(--ac) 35%, transparent); }
.oki__h { margin: 0.4rem 0 -0.2rem; font-size: 0.78rem; font-weight: 900; letter-spacing: 0.12em; text-transform: uppercase; opacity: 0.6; }

.oki__sum { display: grid; grid-template-columns: repeat(auto-fill, minmax(12.5rem, 1fr)); gap: 0.55rem; margin: 0; padding: 0; list-style: none; }
.oki__sum li { display: flex; align-items: center; gap: 0.75rem; padding: 0.75rem 0.9rem; border-radius: 1rem; background: rgb(255 255 255 / 0.035); border: 1px solid rgb(255 255 255 / 0.08); transition: transform 0.2s, border-color 0.2s; }
.oki__sum li:hover { transform: translateY(-2px); border-color: rgb(var(--c) / 0.4); }
.oki__sumico { display: grid; place-items: center; flex: none; width: 2.5rem; height: 2.5rem; border-radius: 0.8rem; color: rgb(var(--c)); background: rgb(var(--c) / 0.13); border: 1px solid rgb(var(--c) / 0.28); }
.oki__sum div { display: grid; min-width: 0; }
.oki__sum b { font-size: 1.15rem; font-weight: 900; font-variant-numeric: tabular-nums; white-space: nowrap; }
.oki__sum b small { font-size: 0.75rem; font-weight: 750; opacity: 0.7; }
.oki__sum div > span { overflow: hidden; font-size: 0.76rem; opacity: 0.7; text-overflow: ellipsis; white-space: nowrap; }

.oki__plats { display: grid; grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr)); gap: 0.55rem; margin: 0; padding: 0; list-style: none; }
.oki__plats li { display: flex; align-items: center; gap: 0.8rem; padding: 0.8rem 0.95rem; border-radius: 1rem; background: linear-gradient(135deg, color-mix(in srgb, var(--pbg) 22%, transparent), rgb(255 255 255 / 0.02)); border: 1px solid color-mix(in srgb, var(--pfg) 22%, transparent); transition: transform 0.2s; }
.oki__plats li:hover { transform: translateY(-2px); }
.oki__pico { display: grid; place-items: center; flex: none; width: 2.7rem; height: 2.7rem; border-radius: 0.85rem; color: #fff; background: var(--pbg); box-shadow: 0 10px 24px -12px var(--pbg); }
.oki__pbody { display: grid; gap: 0.2rem; flex: 1; min-width: 0; }
.oki__ptop { display: flex; align-items: baseline; justify-content: space-between; gap: 0.5rem; }
.oki__ptop b { font-size: 0.95rem; font-weight: 850; }
.oki__ptop em { font-size: 0.8rem; font-style: normal; font-weight: 900; color: var(--pfg); }
.oki__pbody > span { font-size: 0.8rem; opacity: 0.75; }
.oki__pbar { display: block; height: 5px; margin-top: 0.2rem; border-radius: 999px; background: rgb(255 255 255 / 0.08); overflow: hidden; }
.oki__pbar i { display: block; height: 100%; border-radius: inherit; background: var(--pfg); transition: width 0.8s cubic-bezier(0.2, 0.8, 0.2, 1); }
.oki__nl { display: flex; gap: 0.35rem; margin-top: 0.45rem; }
.oki__nl span { display: grid; place-items: center; width: 1.9rem; height: 1.9rem; border-radius: 0.6rem; color: #fff; }
.oki__warn { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; margin: 0; padding: 0.6rem 0.85rem; border-radius: 0.8rem; font-size: 0.84rem; line-height: 1.5; color: #fbbf24; background: rgb(251 191 36 / 0.08); border: 1px solid rgb(251 191 36 / 0.28); }
.oki__warn a { color: inherit; font-weight: 800; }
.oki__cta { display: flex; gap: 0.85rem; padding: 1.1rem; border-radius: 1.1rem; background: linear-gradient(135deg, rgb(105 240 174 / 0.1), rgb(167 139 250 / 0.08)); border: 1px solid rgb(105 240 174 / 0.25); }
.oki__cta > .v-icon { flex: none; color: #69f0ae; }
.oki__cta p { margin: 0.3rem 0 0.8rem; font-size: 0.88rem; line-height: 1.55; opacity: 0.8; }
.oki__note { margin: 0; font-size: 0.75rem; line-height: 1.55; opacity: 0.65; }

:global(.panel-shell[data-theme="light"] .oki__btn:not(.oki__btn--main)), :global(.panel-shell[data-theme="light"] .oki__sum li), :global(.panel-shell[data-theme="light"] .oki__hero), :global(.panel-shell[data-theme="light"] .oki__err), :global(.panel-shell[data-theme="light"] .oki__ghost) { background: rgb(15 23 42 / 0.04); border-color: rgb(15 23 42 / 0.12); }
:global(.panel-shell[data-theme="light"] .oki__loading p), :global(.panel-shell[data-theme="light"] .oki__msg) { color: #059669; }
:global(.panel-shell[data-theme="light"] .oki__warn) { color: #b45309; }
:global(.panel-shell[data-theme="light"] .oki__plats li) { background: linear-gradient(135deg, color-mix(in srgb, var(--pbg) 10%, #fff), #fff); }
:global(.panel-shell[data-theme="light"] .oki__pbar) { background: rgb(15 23 42 / 0.08); }
:global(.panel-shell[data-theme="light"] .oki__sumico), :global(.panel-shell[data-theme="light"] .oki__herotxt h2) { filter: saturate(1.5) brightness(0.72); }
:global(.panel-shell[data-theme="light"] .oki__ptop em), :global(.panel-shell[data-theme="light"] .oki__pbar i) { color: var(--pbg); background-color: var(--pbg); }
:global(.panel-shell[data-theme="light"] .oki__ptop em) { background: none; }

@media (max-width: 900px) {
  .oki__result { grid-template-columns: minmax(0, 1fr); justify-items: center; }
  .oki__side { width: 100%; max-width: 36rem; }
}
@media (max-width: 520px) {
  .oki__hero { flex-direction: column; padding: 1.1rem; }
  .oki__sum { grid-template-columns: 1fr 1fr; }
  .oki__sum li { flex-direction: column; align-items: flex-start; gap: 0.5rem; }
}
@media (max-width: 400px) {
  .oki__cardwrap { height: calc(640px * 0.86); }
  .oki__cardwrap :deep(.kc) { transform: scale(0.86); transform-origin: top center; }
}
</style>
