<script setup lang="ts">
import PublicNavMenu from "~/components/layout/PublicNavMenu.vue";
import GuideContactCta from "~/components/layout/GuideContactCta.vue";
import {
  RANK_WEIGHTS as W,
  computeRankBreakdown,
  type RankStats,
} from "~/utils/ranking/rankScore";

definePageMeta({
  layout: false,
});

useSeoMeta({
  title: "Sıralama algoritması nasıl çalışır? | npmrungame",
  description:
    "Keşfet’teki “En İyi Oyuncular” sıralaması nasıl hesaplanır: tüm zamanlar platin, toplam oynama saati ve platform çeşitliliği — puan formülü ve örnekler.",
  ogTitle: "Sıralama algoritması nasıl çalışır? | npmrungame",
  ogDescription:
    "En İyi Oyuncular puanı: önce platin, sonra toplam saat, sonra platform çeşitliliği — tüm zamanlar.",
});

const fmt = (n: number) => n.toLocaleString("tr-TR");

const weights = [
  {
    icon: "mdi-trophy",
    name: "1. Platin / %100 oyun",
    value: `${W.platinum} puan`,
    note: "Her PlayStation platini ve Steam, Xbox, Epic’te %100 bitirilen her oyun — tüm zamanlar. En yüksek ağırlık bu.",
    tone: "gold",
  },
  {
    icon: "mdi-clock-outline",
    name: "2. Toplam oynama süresi",
    value: `${W.hourCoef} × √saat`,
    note: `Tüm platformlardaki saatlerin toplamı, tüm zamanlar. Tavan yok ama artış yavaşlar: 100 sa → ${Math.round(W.hourCoef * 10)}, 1.000 sa → ${Math.round(W.hourCoef * Math.sqrt(1000))}, 4.000 sa → ${Math.round(W.hourCoef * Math.sqrt(4000))} puan.`,
    tone: "",
  },
  {
    icon: "mdi-view-grid-plus-outline",
    name: "3a. Platform çeşitliliği",
    value: `platform × ${W.platform}`,
    note: "Oyun oynadığın her platform (Steam, PlayStation, Xbox, Epic, Nintendo). En fazla 5 platform.",
    tone: "",
  },
  {
    icon: "mdi-gamepad-variant-outline",
    name: "3b. Oynanan oyun sayısı",
    value: `${W.gamesCoef} × √oyun`,
    note: `Tüm platformlarda oynadığın oyunlar. 25 oyun → ${W.gamesCoef * 5}, 100 oyun → ${W.gamesCoef * 10} puan.`,
    tone: "",
  },
  {
    icon: "mdi-star-circle-outline",
    name: "3c. Başarımlar",
    value: `${W.achCoef} × √başarım`,
    note: `Altın kupa ${W.achGold}, gümüş ${W.achSilver}, bronz ve Steam / Xbox / Epic başarımı ${W.achBronze} sayılır; toplamın karekökü alınır.`,
    tone: "",
  },
  {
    icon: "mdi-head-question-outline",
    name: "4. Oyun quizleri",
    value: `${W.quizCoef} × √quiz puanı`,
    note: `Quizlerden topladığın toplam puan. 100 quiz puanı → ${W.quizCoef * 10}, 1.000 → ${Math.round(W.quizCoef * Math.sqrt(1000))} sıralama puanı. Quiz bitince 15 dakika içinde yansır.`,
    tone: "",
  },
] as const;

const diversity = [1, 2, 3, 4, 5].map((p) => ({
  platforms: `${p} platform`,
  pts: p * W.platform,
  hint:
    p === 1
      ? "Tek platform"
      : p === 5
        ? "Steam + PSN + Xbox + Epic + Nintendo"
        : p === 2
          ? "Örn. Steam + PlayStation"
          : p === 3
            ? "Örn. Steam + PSN + Xbox"
            : "Örn. + Epic",
}));

const examples: { title: string; text: string; stats: RankStats }[] = [
  {
    title: "Saat canavarı",
    text: "Tek platform, 4.000 saat, platin yok.",
    stats: { platinum: 0, gold: 0, silver: 0, bronze: 600, hours: 4000, games: 60, platforms: 1 },
  },
  {
    title: "Platin avcısı",
    text: "Orta saat ama 20 platin ve bol kupa.",
    stats: { platinum: 20, gold: 120, silver: 300, bronze: 1200, hours: 800, games: 70, platforms: 1 },
  },
  {
    title: "Çok platformlu",
    text: "Aynı avcı, Steam + PlayStation + Xbox’ta da oynuyor.",
    stats: { platinum: 20, gold: 120, silver: 300, bronze: 1500, hours: 1100, games: 140, platforms: 3 },
  },
  {
    title: "Gezgin",
    text: "Beş platformda az az oynayan, platin yok.",
    stats: { platinum: 0, gold: 5, silver: 20, bronze: 300, hours: 300, games: 90, platforms: 5 },
  },
];

const exampleRows = examples.map((e) => ({
  ...e,
  b: computeRankBreakdown(e.stats),
}));

const faq = [
  {
    q: "Puan ne zaman güncellenir?",
    a: "Paneli açtığında arka planda, günde en fazla bir kez otomatik hesaplanır (Steam, PlayStation, Xbox, Epic ve Nintendo verin taranır). Yıllık oyuncu kartını oluşturduğunda da hemen tazelenir.",
  },
  {
    q: "Puanım düşer mi?",
    a: "Puan tüm zamanlar verisinden hesaplandığı için normalde sadece artar. Bir platformun bağlantısını kaldırırsan o platformdaki veri artık sayılmaz. Bir platforma ulaşılamazsa puan yazılmaz, eskisi korunur.",
  },
  {
    q: "Sıralamada görünmüyorum.",
    a: "En az bir platform bağlı olmalı, profilin Keşfet’te görünür olmalı ve paneli en az bir kez açmış olmalısın. Yönetici tarafından gizlenen profiller listelenmez.",
  },
  {
    q: "Eşit puan olursa?",
    a: "Sıralama bozulmaz; eşit puanda kanal sahibi, sonra isim sırası belirler.",
  },
] as const;
</script>

<template>
  <div class="guide">
    <div class="guide__bg" aria-hidden="true">
      <CommonDailyBackdrop class="guide__bg-img" />
      <div class="guide__veil" />
    </div>

    <header class="guide__nav">
      <NuxtLink to="/" class="guide__brand" aria-label="npmrungame anasayfa">
        <img
          src="/media/brand/oyuntakip-logo.png"
          alt=""
          width="40"
          height="40"
        />
        <span>npmrungame</span>
      </NuxtLink>
      <nav class="guide__nav-links pnm-desktop" aria-label="Ana menü">
        <NuxtLink to="/rehber">Rehberler</NuxtLink>
        <NuxtLink to="/kesfet">Keşfet</NuxtLink>
        <NuxtLink to="/basla" class="guide__cta-sm">
          <v-icon icon="mdi-rocket-launch" size="16" />
          Başla
        </NuxtLink>
      </nav>
      <PublicNavMenu />
    </header>

    <main class="guide__main">
      <section class="guide__hero">
        <p class="guide__eyebrow">Rehber · Keşfet</p>
        <h1>Sıralama algoritması nasıl çalışır?</h1>
        <p class="guide__lead">
          Keşfet’teki <strong>En İyi Oyuncular</strong> listesi tek bir
          sayıya göre sıralanır: <strong>sıralama puanı</strong>. Bu puan
          sadece oynama saatine değil; <strong>platin</strong>,
          <strong>başarım</strong> ve <strong>kaç platformda</strong>
          oynadığına bakar. Yani emek verene daha çok puan yazılır.
        </p>
        <div class="guide__actions">
          <NuxtLink to="/kesfet" class="guide__btn">
            Sıralamayı gör
            <v-icon icon="mdi-arrow-right" size="18" />
          </NuxtLink>
          <NuxtLink to="/dashboard" class="guide__btn-ghost">
            Puanımı güncelle
          </NuxtLink>
        </div>
      </section>

      <section class="guide__answer">
        <h2>Formül</h2>
        <p class="guide__formula">
          <span>Platin puanı</span>
          <b>+</b>
          <span>Saat puanı</span>
          <b>+</b>
          <span class="guide__formula-mult">Çeşitlilik puanı</span>
          <b>+</b>
          <span>Quiz puanı</span>
        </p>
        <ul>
          <li>
            <strong>1. Platin en değerli:</strong> tüm zamanlardaki her platin
            ve %100 bitirilen her oyun {{ W.platinum }} puan.
          </li>
          <li>
            <strong>2. Sonra toplam saat:</strong> tüm platformlardaki oynama
            süren. Tavan yok; ama karekökle büyüdüğü için saat basmak platin
            toplamayı geçmez.
          </li>
          <li>
            <strong>3. Sonra çeşitlilik:</strong> kaç platformda, kaç oyun
            oynadığın ve kaç başarım topladığın.
          </li>
          <li>
            <strong>4. Son olarak quizler:</strong> oyun quizlerinden topladığın
            puan. Yalnızca ekler; kötü geçen ya da yarım kalan quiz puan düşürmez.
          </li>
          <li>
            Her şey <strong>tüm zamanlar</strong> üzerinden; puan yıl başında
            sıfırlanmaz.
          </li>
        </ul>
      </section>

      <section class="guide__block">
        <h2>Neye kaç puan?</h2>
        <div class="guide__weights">
          <article
            v-for="w in weights"
            :key="w.name"
            class="guide__weight"
            :class="{ 'guide__weight--gold': w.tone === 'gold' }"
          >
            <v-icon :icon="w.icon" size="24" />
            <div>
              <h3>{{ w.name }}</h3>
              <p>{{ w.note }}</p>
            </div>
            <strong>{{ w.value }}</strong>
          </article>
        </div>
      </section>

      <section class="guide__block">
        <h2>Platform çeşitliliği</h2>
        <p class="guide__muted">
          Bir platform; orada en az bir oyun oynadıysan veya saat
          biriktirdiysen sayılır (Steam, PlayStation, Xbox, Epic, Nintendo).
        </p>
        <div class="guide__mult">
          <article v-for="m in diversity" :key="m.platforms" class="guide__mult-card">
            <span>{{ m.platforms }}</span>
            <b>+{{ m.pts }}</b>
            <small>{{ m.hint }}</small>
          </article>
        </div>
      </section>

      <section class="guide__block">
        <h2>Örnekler</h2>
        <p class="guide__muted">
          Aynı formülle dört farklı oyuncu. 4.000 saat oynayan tek platform
          oyuncusu bile platin toplayan oyuncunun gerisinde kalır; ama saat,
          çok platformda az oynayan gezgini rahatça geçer.
        </p>
        <div class="guide__examples">
          <article v-for="e in exampleRows" :key="e.title" class="guide__ex">
            <header>
              <h3>{{ e.title }}</h3>
              <p>{{ e.text }}</p>
            </header>
            <dl>
              <div>
                <dt>Platin</dt>
                <dd>{{ e.stats.platinum }} → {{ fmt(e.b.platinumPts) }}</dd>
              </div>
              <div>
                <dt>Saat</dt>
                <dd>{{ fmt(e.stats.hours) }} sa → {{ fmt(e.b.hoursPts) }}</dd>
              </div>
              <div>
                <dt>Platform</dt>
                <dd>{{ e.stats.platforms }} → {{ fmt(e.b.platformPts) }}</dd>
              </div>
              <div>
                <dt>Oyun</dt>
                <dd>{{ e.stats.games }} → {{ fmt(e.b.gamesPts) }}</dd>
              </div>
              <div>
                <dt>Başarım</dt>
                <dd>
                  {{ fmt(e.b.achievementCount) }} → {{ fmt(e.b.achievementPts) }}
                </dd>
              </div>
            </dl>
            <footer>
              <span>Toplam</span>
              <strong>{{ fmt(e.b.total) }}</strong>
            </footer>
          </article>
        </div>
      </section>

      <section class="guide__block">
        <h2>Sık sorulanlar</h2>
        <div class="guide__faq">
          <details v-for="f in faq" :key="f.q" class="guide__faq-item">
            <summary>{{ f.q }}</summary>
            <p>{{ f.a }}</p>
          </details>
        </div>
      </section>

      <section class="guide__note">
        <v-icon icon="mdi-information-outline" size="22" />
        <div>
          <h2>Adil mi?</h2>
          <p>
            Puan tüm zamanlar üzerinden ve her platformdaki gerçek verinden
            gelir. Önce oyunları gerçekten bitiren (platin), sonra çok oynayan,
            sonra farklı platformlarda oyun keşfeden oyuncu öne çıkar. Formül
            zamanla ayarlanabilir; bu sayfa her zaman güncel hâlini gösterir.
          </p>
        </div>
      </section>

      <GuideContactCta />
    </main>
  </div>
</template>

<style scoped>
.guide {
  --g-text: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  --g-muted: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  --g-accent: color-mix(in srgb, #69f0ae var(--gk), var(--gb));
  position: relative;
  min-height: 100vh;
  color: var(--g-text);
  font-family: Montserrat, ui-sans-serif, system-ui, sans-serif;
}

.guide__bg {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
}

.guide__bg-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: saturate(0.85) brightness(0.45);
}

.guide__veil {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(ellipse 70% 50% at 20% 0%, color-mix(in srgb, rgba(105, 240, 174, 0.16) var(--gk), rgb(37 99 235 / 0.16)), transparent 55%),
    linear-gradient(180deg, color-mix(in srgb, rgba(8, 12, 22, 0.55) var(--dk), rgb(245 247 250 / 0.65)), color-mix(in srgb, rgba(8, 12, 22, 0.92) var(--dk), rgb(245 247 250 / 1)));
}

.guide__nav,
.guide__main {
  position: relative;
  z-index: 1;
}

.guide__nav {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  max-width: max(920px * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 1.1rem 1.25rem;
}

.guide__brand {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  color: inherit;
  text-decoration: none;
  font-weight: 850;
}

.guide__brand img {
  border-radius: 50%;
}

.guide__nav-links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.65rem;
  align-items: center;
}

.guide__nav-links a {
  color: var(--g-muted);
  text-decoration: none;
  font-size: 0.88rem;
  font-weight: 700;
}

.guide__cta-sm {
  display: inline-flex !important;
  align-items: center;
  gap: 0.3rem;
  padding: 0.4rem 0.75rem;
  border-radius: 999px;
  background: color-mix(in srgb, rgba(105, 240, 174, 0.16) var(--gk), rgb(37 99 235 / 0.16));
  color: color-mix(in oklab, #d1fae5 var(--gk), var(--gt)) !important;
}

.guide__main {
  max-width: max(920px * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 1rem 1.25rem 4rem;
}

.guide__eyebrow {
  margin: 0;
  font-size: 0.75rem;
  font-weight: 850;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--g-accent);
}

.guide__hero h1,
.guide__block h2,
.guide__answer h2,
.guide__note h2 {
  margin: 0.35rem 0 0;
  font-weight: 900;
  letter-spacing: -0.03em;
}

.guide__hero h1 {
  font-size: clamp(1.85rem, 4vw, 2.6rem);
}

.guide__lead {
  margin: 0.85rem 0 0;
  max-width: 42rem;
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
  line-height: 1.6;
  font-size: 1.02rem;
}

.guide__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.65rem;
  margin-top: 1.25rem;
}

.guide__btn,
.guide__btn-ghost {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 2.6rem;
  padding: 0.55rem 1.05rem;
  border-radius: 999px;
  font-weight: 800;
  text-decoration: none;
}

.guide__btn {
  background: color-mix(in srgb, rgba(105, 240, 174, 0.14) var(--gk), rgb(37 99 235 / 0.14));
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.45) var(--gk), rgb(37 99 235 / 0.45));
  color: color-mix(in oklab, #d1fae5 var(--gk), var(--gt));
}

.guide__btn-ghost {
  border: 1px solid rgb(var(--ink) / 0.14);
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
}

.guide__answer,
.guide__block,
.guide__note {
  margin-top: 2.25rem;
}

.guide__answer,
.guide__note {
  padding: 1.1rem 1.2rem;
  border-radius: 1rem;
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.28) var(--gk), rgb(37 99 235 / 0.28));
  background: color-mix(in srgb, rgba(8, 28, 22, 0.66) var(--dk), rgb(255 255 255 / 0.66));
}

.guide__answer ul {
  margin: 0.75rem 0 0;
  padding-left: 1.15rem;
  color: color-mix(in oklab, #dbe7f3 var(--tn), #0f172a);
  line-height: 1.65;
}

.guide__formula {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.65rem;
  margin: 0.85rem 0 0;
  font-weight: 800;
}

.guide__formula span {
  padding: 0.4rem 0.7rem;
  border-radius: 0.7rem;
  background: rgb(var(--ink) / 0.06);
  border: 1px solid rgb(var(--ink) / 0.1);
  font-size: 0.9rem;
}

.guide__formula .guide__formula-mult {
  border-color: rgba(251, 191, 36, 0.5);
  background: rgba(251, 191, 36, 0.12);
  color: color-mix(in oklab, #fde68a var(--ck), #715f09);
}

.guide__formula b {
  color: var(--g-accent);
  font-size: 1.1rem;
}

.guide__muted {
  margin: 0.5rem 0 0;
  color: var(--g-muted);
  line-height: 1.55;
  font-size: 0.94rem;
}

.guide__weights {
  display: grid;
  gap: 0.6rem;
  margin-top: 0.9rem;
}

.guide__weight {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 0.85rem;
  padding: 0.85rem 1rem;
  border-radius: 0.95rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: rgb(var(--ink) / 0.03);
  color: var(--g-accent);
}

.guide__weight--gold {
  border-color: rgba(251, 191, 36, 0.45);
  background: rgba(251, 191, 36, 0.08);
  color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01);
}

.guide__weight h3 {
  margin: 0;
  color: var(--g-text);
  font-size: 0.98rem;
  font-weight: 850;
}

.guide__weight p {
  margin: 0.2rem 0 0;
  color: var(--g-muted);
  font-size: 0.84rem;
  line-height: 1.45;
}

.guide__weight strong {
  font-size: 1.05rem;
  font-weight: 900;
  white-space: nowrap;
}

.guide__mult {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.7rem;
  margin-top: 0.9rem;
}

.guide__mult-card {
  display: grid;
  gap: 0.2rem;
  padding: 0.95rem 1rem;
  border-radius: 0.95rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: rgb(var(--ink) / 0.03);
  text-align: center;
}

.guide__mult-card span {
  color: var(--g-muted);
  font-size: 0.82rem;
  font-weight: 750;
}

.guide__mult-card b {
  font-size: 1.9rem;
  font-weight: 950;
  color: color-mix(in oklab, #fde68a var(--ck), #715f09);
}

.guide__mult-card small {
  color: var(--g-muted);
  font-size: 0.76rem;
  line-height: 1.35;
}

.guide__examples {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.8rem;
  margin-top: 0.9rem;
}

.guide__ex {
  display: flex;
  flex-direction: column;
  padding: 1rem;
  border-radius: 1rem;
  border: 1px solid rgb(var(--ink) / 0.1);
  background: rgb(var(--ink) / 0.035);
}

.guide__ex h3 {
  margin: 0;
  font-size: 1rem;
  font-weight: 850;
}

.guide__ex header p {
  margin: 0.25rem 0 0;
  color: var(--g-muted);
  font-size: 0.83rem;
  line-height: 1.4;
}

.guide__ex dl {
  margin: 0.8rem 0 0;
  display: grid;
  gap: 0.35rem;
  flex: 1;
}

.guide__ex dl > div {
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 0.83rem;
}

.guide__ex dt {
  color: var(--g-muted);
}

.guide__ex dd {
  margin: 0;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
}

.guide__ex footer {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin-top: 0.8rem;
  padding-top: 0.7rem;
  border-top: 1px solid rgb(var(--ink) / 0.1);
}

.guide__ex footer span {
  color: var(--g-muted);
  font-size: 0.8rem;
  font-weight: 750;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.guide__ex footer strong {
  color: var(--g-accent);
  font-size: 1.6rem;
  font-weight: 950;
  font-variant-numeric: tabular-nums;
}

.guide__faq {
  display: grid;
  gap: 0.55rem;
  margin-top: 0.9rem;
}

.guide__faq-item {
  padding: 0.8rem 1rem;
  border-radius: 0.9rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: rgb(var(--ink) / 0.03);
}

.guide__faq-item summary {
  cursor: pointer;
  font-weight: 800;
  font-size: 0.95rem;
}

.guide__faq-item p {
  margin: 0.55rem 0 0;
  color: var(--g-muted);
  line-height: 1.55;
  font-size: 0.9rem;
}

.guide__note {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 0.75rem;
  align-items: start;
}

.guide__note p {
  margin: 0.4rem 0 0;
  color: var(--g-muted);
  line-height: 1.55;
  font-size: 0.92rem;
}

@media (max-width: 760px) {
  .guide__mult,
  .guide__examples {
    grid-template-columns: 1fr;
  }

  .guide__weight {
    grid-template-columns: auto 1fr;
  }

  .guide__weight strong {
    grid-column: 2;
  }
}
</style>
