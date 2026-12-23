<script setup lang="ts">
import GiftNavLink from "~/components/layout/GiftNavLink.vue";
import SubtitleNavLink from "~/components/layout/SubtitleNavLink.vue";
import PublicNavMenu from "~/components/layout/PublicNavMenu.vue";
import GuideContactCta from "~/components/layout/GuideContactCta.vue";
definePageMeta({
  layout: false,
});

const { locale } = useAppLocale();
const L = (t: string, e: string) => (locale.value === "en" ? e : t);

useSeoMeta({
  title: () => L("Yardım ve S.S.S. | npmrungame", "Help & FAQ | npmrungame"),
  description: () =>
    L(
      "npmrungame sık sorulan sorular: masaüstü uygulaması, güncelleme, güvenlik, platform bağlama, rozetler ve oyun hediyesi kampanyası.",
      "npmrungame FAQ: desktop app, updates, security, linking platforms, badges and the game giveaway.",
    ),
});

type Faq = { q: string; a: string; link?: { to: string; label: string } };
type Group = { id: string; icon: string; title: string; items: Faq[] };

/** Sık sorulan sorular: kategoriye göre; arama soruda ve cevapta geçer */
const groups = computed<Group[]>(() => [
  {
    id: "genel",
    icon: "mdi-gamepad-variant-outline",
    title: L("Genel", "General"),
    items: [
      { q: L("npmrungame nedir?", "What is npmrungame?"), a: L("Steam, PlayStation, Xbox, Epic Games ve Nintendo kütüphanelerini tek panelde toplayan bir oyun takip sitesi. Oynama sürelerini, başarımlarını, listelerini ve arkadaşlarının ne oynadığını tek yerden görürsün.", "A game tracker that brings your Steam, PlayStation, Xbox, Epic Games and Nintendo libraries into one dashboard. See your playtime, achievements, lists and what your friends are playing in one place.") },
      { q: L("Ücretli mi?", "Is it paid?"), a: L("Hayır, ücretsiz. Masaüstü uygulaması da ücretsiz.", "No, it's free. The desktop app is free too.") },
      { q: L("Hangi platformları bağlayabilirim?", "Which platforms can I link?"), a: L("Steam, PlayStation, Xbox, Epic Games, Nintendo ve YouTube kanalın. Epic ve Nintendo verisi masaüstü uygulamasıyla kendi bilgisayarından okunur.", "Steam, PlayStation, Xbox, Epic Games, Nintendo and your YouTube channel. Epic and Nintendo data is read on your own PC through the desktop app.") },
    ],
  },
  {
    id: "guvenlik",
    icon: "mdi-shield-lock-outline",
    title: L("Hesap ve güvenlik", "Account & security"),
    items: [
      { q: L("Platform şifrelerimi istiyor musunuz?", "Do you ask for my platform passwords?"), a: L("Hayır, hiçbir zaman. Steam'i Steam'in kendi giriş sayfasından, Xbox'ı Microsoft'un, PlayStation'ı Sony'nin sayfasından bağlarsın. Şifren bize hiç gelmez; biz yalnızca platformun bize verdiği izinle oyun verini okuruz.", "No, never. You link Steam on Steam's own sign-in page, Xbox on Microsoft's and PlayStation on Sony's. Your password never reaches us; we only read your game data with the access the platform grants.") },
      { q: L("Biri benim Steam hesabımı kendi hesabına bağlayabilir mi?", "Can someone link my Steam account to theirs?"), a: L("Hayır. Steam bağlantısı Steam'in imzasıyla sunucumuzda doğrulanır; yalnızca o Steam hesabına giriş yapabilen kişi bağlayabilir.", "No. The Steam link is verified on our server with Steam's signature; only someone who can sign in to that Steam account can link it.") },
      { q: L("E-posta ve telefonumu kim görür?", "Who can see my email and phone?"), a: L("Kimse. E-posta ve telefon profilinde görünmez, herkese açık bilgilerden ayrı saklanır; telefonun şifrelenir. Profilinde yalnızca kendi seçtiğin bilgiler herkese açıktır; Keşfet'te görünmek istemezsen Hesap → Ayarlar'dan kapatabilirsin.", "Nobody. Your email and phone never appear on your profile and are stored apart from public data; your phone number is encrypted. Only what you choose is public; you can hide yourself from Discover in Account → Settings.") },
      { q: L("Hangi cihazlardan giriş yaptığımı görebilir miyim?", "Can I see where I'm signed in?"), a: L("Evet. Hesap sayfasındaki \"Giriş yapılan cihazlar\" bölümünde bütün oturumlarını görürsün ve tanımadığın bir cihazı tek tıkla kapatabilirsin.", "Yes. The \"Signed-in devices\" section on your account page lists every session, and you can sign out any device you don't recognise with one click.") },
      { q: L("Bir platformun bağlantısını nasıl kaldırırım?", "How do I unlink a platform?"), a: L("Hesap → Platformlar'dan istediğin platformu kaldırabilirsin. O platformun verisi panelinden çekilir.", "Go to Account → Platforms and remove it. That platform's data disappears from your dashboard.") },
      { q: L("Hesabımı silebilir miyim?", "Can I delete my account?"), a: L("Evet. Hesap sayfasının en altındaki «Hesabımı sil» ile talep gönderirsin; talebin incelendikten sonra hesabın ve bütün verilerin kalıcı olarak silinir. O zamana kadar talebini geri çekebilirsin.", "Yes. Use «Delete my account» at the bottom of the account page; after your request is reviewed your account and all data are permanently deleted. Until then you can withdraw it.") },
    ],
  },
  {
    id: "masaustu",
    icon: "mdi-microsoft-windows",
    title: L("Masaüstü uygulaması", "Desktop app"),
    items: [
      { q: L("Masaüstü uygulaması ne işe yarar?", "What does the desktop app do?"), a: L("Siteyi kendi penceresinde açar, pencere kapalıyken de bildirim gösterir, PlayStation'ı tek girişle bağlar ve Epic ile Nintendo verini kendi bilgisayarından okuyup hesabına ekler.", "It opens the site in its own window, shows notifications even when closed, links PlayStation with a single sign-in and reads your Epic and Nintendo data on your PC.") , link: { to: "/indir", label: L("Uygulamayı indir", "Download the app") } },
      { q: L("Uygulama nasıl güncellenir?", "How does the app update?"), a: L("Kendiliğinden. Yeni sürüm çıkınca arka planda iner, uygulamayı yeniden açtığında kurulur. Senin bir şey yapmana gerek yok.", "Automatically. New versions download in the background and install the next time you open the app. You don't need to do anything.") },
      { q: L("Kurarken Windows mavi bir uyarı gösterdi, güvenli mi?", "Windows showed a blue warning during install. Is it safe?"), a: L("Bu uyarı yeni ve az indirilen uygulamalarda çıkar. «Ek bilgi»ye, sonra «Yine de çalıştır»a basarak kurabilirsin. Kurulum dosyası doğrudan bizim resmi sürümlerimizden iner.", "Windows shows this for new apps with few downloads. Click «More info», then «Run anyway». The installer comes straight from our official releases.") },
      { q: L("Uygulama bilgisayarımda neye erişiyor?", "What does the app access on my PC?"), a: L("Yalnızca Epic Games ve Nintendo'nun oyun verisini okur ve sitemizi açar. Dosyalarına, şifrelerine ya da başka uygulamalarına dokunmaz.", "It only reads Epic Games and Nintendo game data and opens our site. It doesn't touch your files, passwords or other apps.") },
      { q: L("Mac ya da Linux sürümü var mı?", "Is there a Mac or Linux version?"), a: L("Şimdilik yalnızca Windows 10 ve 11. Diğer sistemlerde siteyi tarayıcıdan kullanabilirsin.", "For now it's Windows 10 and 11 only. On other systems you can use the site in your browser.") },
      { q: L("Uygulamayı nasıl kaldırırım?", "How do I uninstall it?"), a: L("Windows Ayarlar → Uygulamalar'dan npmrungame'i kaldırman yeterli. Hesabın ve verilerin sitede kalır.", "Remove npmrungame from Windows Settings → Apps. Your account and data stay on the site.") },
    ],
  },
  {
    id: "rozet",
    icon: "mdi-medal-outline",
    title: L("Rozetler ve oyun hediyesi", "Badges & giveaway"),
    items: [
      { q: L("Rozet puanı nasıl kazanılır?", "How do I earn badge points?"), a: L("Platform bağlayarak, oyun oynayıp başarım toplayarak, bitirdiğin oyunları işaretleyerek, quiz çözerek ve arkadaş ekleyerek. Puanlar oyun verinden sunucuda hesaplanır, elle değiştirilemez.", "By linking platforms, playing and earning achievements, marking games you finish, solving quizzes and adding friends. Points are calculated on our server from your game data and can't be edited by hand.") },
      { q: L("Oyun hediyesi kampanyası nasıl işliyor?", "How does the game giveaway work?"), a: L("Kampanyaya katılırsın, kampanya boyunca kazandığın rozet puanına göre sıralanırsın. Süre bitince birinci olan, kampanyadaki oyunlardan birini seçer ve oyun Steam üzerinden hediye edilir.", "Join the campaign and you're ranked by the badge points you earn during it. When it ends, the winner picks one of the campaign games and it's gifted through Steam.") , link: { to: "/oyun-hediyesi", label: L("Kampanyaya bak", "See the giveaway") } },
      { q: L("Steam bağlamadan katılabilir miyim?", "Can I join without Steam?"), a: L("Hayır. Hediye Steam'den gönderildiği için kendi Steam hesabını bağlaman gerekir. Kampanya boyunca bağlantıyı kaldırırsan katılımın geçersiz sayılır.", "No. The gift is sent through Steam, so you need to link your own Steam account. Unlinking it during the campaign voids your entry.") },
    ],
  },
  {
    id: "sorun",
    icon: "mdi-wrench-outline",
    title: L("Sorun giderme", "Troubleshooting"),
    items: [
      { q: L("Steam başarımlarım ya da istek listem görünmüyor", "My Steam achievements or wishlist don't show"), a: L("Büyük ihtimalle Steam gizlilik ayarın kapalı. Steam'de Profil → Gizlilik ayarlarından \"Oyun detayları\"nı Herkese açık yapman gerekiyor.", "Your Steam privacy settings are probably closed. In Steam, set \"Game details\" to Public under Profile → Privacy settings.") , link: { to: "/rehber/steam-gizlilik", label: L("Adım adım rehber", "Step-by-step guide") } },
      { q: L("\"Son 2 hafta\" sekmem boş", "My \"Last 2 weeks\" tab is empty"), a: L("Steam yalnızca son 14 günün oynama verisini verir. Bu sürede oyun açmadıysan boş görünür; toplam saatlerin Kütüphane'de durur.", "Steam only shares the last 14 days of playtime. If you haven't played in that time it's empty; your total hours stay in the Library.") },
      { q: L("Verilerim ne zaman güncellenir?", "When does my data update?"), a: L("Paneli açtığında ve arka planda düzenli aralıklarla. Epic ve Nintendo, masaüstü uygulaması açıkken oyunu kapattıktan kısa süre sonra güncellenir.", "When you open the dashboard and regularly in the background. Epic and Nintendo update shortly after you close a game while the desktop app is running.") },
    ],
  },
]);

const search = ref("");
const active = ref("all");
const norm = (t: string) => t.toLocaleLowerCase(locale.value === "en" ? "en" : "tr");
const shown = computed(() => {
  const q = norm(search.value.trim());
  return groups.value
    .filter((g) => active.value === "all" || g.id === active.value)
    .map((g) => ({ ...g, items: q ? g.items.filter((f) => norm(`${f.q} ${f.a}`).includes(q)) : g.items }))
    .filter((g) => g.items.length);
});
const total = computed(() => groups.value.reduce((n, g) => n + g.items.length, 0));

/** Arama motorları için soru-cevap işaretlemesi */
useHead(() => ({
  script: [
    {
      type: "application/ld+json",
      innerHTML: JSON.stringify({
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: groups.value.flatMap((g) => g.items.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } }))),
      }),
    },
  ],
}));

const guides = [
  {
    to: "/rehber/steam-gizlilik",
    icon: "mdi-steam",
    title: tt("Steam gizlilik ayarları"),
    text: tt("İstek listesi, başarımlar ve oyun detaylarını panelde görmek için Public nasıl yapılır."),
  },
  {
    to: "/rehber/siralama-algoritmasi",
    icon: "mdi-trophy-outline",
    title: tt("Sıralama algoritması"),
    text: tt("Keşfet’teki En İyi Oyuncular puanı nasıl hesaplanır: platin, başarım ve platform çarpanı."),
  },
] as const;
</script>

<template>
  <div class="guides">
    <div class="guides__bg" aria-hidden="true">
      <CommonDailyBackdrop class="guides__bg-img" />
      <div class="guides__veil" />
    </div>

    <header class="guides__nav">
      <NuxtLink to="/" class="guides__brand">
        <img src="/media/brand/oyuntakip-logo.png" alt="" width="40" height="40" />
        <span>npmrungame</span>
      </NuxtLink>
      <nav class="guides__nav-links pnm-desktop" :aria-label="tt('Ana menü')">
        <GiftNavLink chip />
        <SubtitleNavLink chip />
        <NuxtLink to="/en-cok-oynananlar">{{ tt("En çok oynananlar") }}</NuxtLink>
        <NuxtLink to="/basla" class="guides__cta">{{ tt("Başla") }}</NuxtLink>
      </nav>
      <PublicNavMenu />
    </header>

    <main class="guides__main">
      <p class="guides__eyebrow">{{ L("Yardım", "Help") }}</p>
      <h1>{{ L("Yardım ve sık sorulan sorular", "Help & frequently asked questions") }}</h1>
      <p class="guides__lead">
        {{ L("Masaüstü uygulaması, güvenlik, platform bağlama ve kampanya hakkında merak ettiklerinin cevabı burada.", "Answers about the desktop app, security, linking platforms and the giveaway.") }}
      </p>

      <div class="guides__grid">
        <NuxtLink
          v-for="g in guides"
          :key="g.to"
          :to="g.to"
          class="guides__card"
        >
          <v-icon :icon="g.icon" size="28" />
          <div>
            <strong>{{ g.title }}</strong>
            <span>{{ g.text }}</span>
          </div>
          <v-icon icon="mdi-arrow-right" size="18" class="guides__arrow" />
        </NuxtLink>
      </div>

      <section class="faq" aria-labelledby="faq-title">
        <div class="faq__head">
          <h2 id="faq-title">{{ L("Sık sorulan sorular", "Frequently asked questions") }}</h2>
          <label class="faq__search">
            <v-icon icon="mdi-magnify" size="20" />
            <input v-model="search" type="search" :placeholder="L(`${total} soru içinde ara…`, `Search ${total} questions…`)" :aria-label="L('Sorularda ara', 'Search questions')" />
          </label>
        </div>
        <div class="faq__chips" role="tablist">
          <button type="button" role="tab" :aria-selected="active === 'all'" :class="{ on: active === 'all' }" @click="active = 'all'">{{ L("Hepsi", "All") }}</button>
          <button v-for="g in groups" :key="g.id" type="button" role="tab" :aria-selected="active === g.id" :class="{ on: active === g.id }" @click="active = g.id">
            <v-icon :icon="g.icon" size="16" />{{ g.title }}
          </button>
        </div>

        <p v-if="!shown.length" class="faq__none">{{ L("Bu aramaya uyan soru yok. Aşağıdan bize yazabilirsin.", "No question matches. You can write to us below.") }}</p>
        <div v-for="g in shown" :key="g.id" class="faq__group">
          <h3><v-icon :icon="g.icon" size="18" />{{ g.title }}</h3>
          <details v-for="f in g.items" :key="f.q" class="faq__item" :open="!!search.trim()">
            <summary>{{ f.q }}<v-icon icon="mdi-chevron-down" size="20" class="faq__chev" /></summary>
            <div class="faq__a">
              <p>{{ f.a }}</p>
              <NuxtLink v-if="f.link" :to="f.link.to" class="faq__link">{{ f.link.label }}<v-icon icon="mdi-arrow-right" size="16" /></NuxtLink>
            </div>
          </details>
        </div>
      </section>

      <GuideContactCta />
    </main>
  </div>
</template>

<style scoped>
.guides {
  position: relative;
  min-height: 100vh;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  font-family: Montserrat, ui-sans-serif, system-ui, sans-serif;
}

.guides__bg {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
}

.guides__bg-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: saturate(0.85) brightness(0.45);
}

.guides__veil {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, color-mix(in srgb, rgba(8, 12, 22, 0.55) var(--dk), rgb(245 247 250 / 0.65)), color-mix(in srgb, rgba(8, 12, 22, 0.92) var(--dk), rgb(245 247 250 / 1)));
}

.guides__nav,
.guides__main {
  position: relative;
  z-index: 1;
  max-width: max(820px * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 1.1rem 1.25rem;
}

.guides__nav {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
}

.guides__brand {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  color: inherit;
  text-decoration: none;
  font-weight: 850;
}

.guides__brand img {
  border-radius: 0.55rem;
}

.guides__nav-links {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  flex-wrap: wrap;
}

.guides__nav-links a {
  color: color-mix(in oklab, rgba(232, 238, 247, 0.78) var(--tn), rgb(11 18 32 / 0.98));
  text-decoration: none;
  font-size: 0.9rem;
  font-weight: 650;
}

.guides__nav-links a:hover {
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}

.guides__cta {
  padding: 0.4rem 0.85rem;
  border-radius: 999px;
  background: rgba(102, 192, 244, 0.16);
  color: color-mix(in oklab, #d7eefc var(--tn), #0f172a);
  text-decoration: none;
  font-weight: 800;
  font-size: 0.88rem;
}

.guides__eyebrow {
  margin: 1rem 0 0;
  font-size: 0.75rem;
  font-weight: 850;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
}

.guides__main h1 {
  margin: 0.35rem 0 0;
  font-size: clamp(1.8rem, 4vw, 2.4rem);
  font-weight: 900;
}

.guides__lead {
  margin: 0.7rem 0 0;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  max-width: 36rem;
  line-height: 1.55;
}

.guides__grid {
  display: grid;
  gap: 0.75rem;
  margin-top: 1.5rem;
}

.guides__card {
  display: grid;
  grid-template-columns: auto 1fr auto;
  gap: 0.85rem;
  align-items: center;
  padding: 1rem 1.1rem;
  border-radius: 1rem;
  border: 1px solid rgb(var(--ink) / 0.1);
  background: rgb(var(--ink) / 0.04);
  color: inherit;
  text-decoration: none;
}

.guides__card strong {
  display: block;
  font-size: 1.02rem;
  font-weight: 850;
}

.guides__card span {
  display: block;
  margin-top: 0.25rem;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.88rem;
  line-height: 1.45;
}

.faq { margin-top: 2.2rem; }
.faq__head { display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
.faq__head h2 { margin: 0; font-size: clamp(1.3rem, 3vw, 1.6rem); font-weight: 900; }
.faq__search { display: flex; align-items: center; gap: 0.5rem; flex: 1 1 16rem; max-width: 22rem; padding: 0 0.85rem; height: 2.7rem; border-radius: 999px; border: 1px solid rgb(var(--ink) / 0.14); background: rgb(var(--ink) / 0.05); color: color-mix(in oklab, #94a3b8 var(--tk), #475569); }
.faq__search:focus-within { border-color: color-mix(in oklab, #66c0f4 var(--ck), #006894); }
.faq__search input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; color: inherit; font: inherit; font-size: 0.9rem; }
.faq__chips { display: flex; flex-wrap: wrap; gap: 0.45rem; margin: 1rem 0 0.4rem; }
.faq__chips button { display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.4rem 0.8rem; border-radius: 999px; font-size: 0.82rem; font-weight: 750; color: inherit; border: 1px solid rgb(var(--ink) / 0.12); background: rgb(var(--ink) / 0.03); }
.faq__chips button.on { color: #04121d; border-color: transparent; background: linear-gradient(135deg, #66c0f4, #34d399); }
.faq__group { margin-top: 1.4rem; }
.faq__group h3 { display: flex; align-items: center; gap: 0.45rem; margin: 0 0 0.6rem; font-size: 0.8rem; font-weight: 850; letter-spacing: 0.08em; text-transform: uppercase; color: color-mix(in oklab, #66c0f4 var(--ck), #006894); }
.faq__item { border-radius: 0.95rem; border: 1px solid rgb(var(--ink) / 0.1); background: rgb(var(--ink) / 0.04); margin-bottom: 0.5rem; transition: border-color 0.2s, background 0.2s; }
.faq__item[open] { border-color: color-mix(in oklab, rgb(102 192 244 / 0.45) var(--ck), rgb(0 104 148 / 0.35)); background: rgb(var(--ink) / 0.06); }
.faq__item summary { display: flex; align-items: center; justify-content: space-between; gap: 0.8rem; padding: 0.95rem 1.1rem; cursor: pointer; list-style: none; font-weight: 800; font-size: 0.97rem; }
.faq__item summary::-webkit-details-marker { display: none; }
.faq__chev { flex: none; transition: transform 0.2s; color: color-mix(in oklab, #94a3b8 var(--tk), #475569); }
.faq__item[open] .faq__chev { transform: rotate(180deg); }
.faq__a { padding: 0 1.1rem 1rem; }
.faq__a p { margin: 0; line-height: 1.65; font-size: 0.92rem; color: color-mix(in oklab, #b6c2d4 var(--tk), #334155); }
.faq__link { display: inline-flex; align-items: center; gap: 0.3rem; margin-top: 0.65rem; font-size: 0.86rem; font-weight: 800; text-decoration: none; color: color-mix(in oklab, #66c0f4 var(--ck), #006894); }
.faq__none { margin: 1.2rem 0; color: color-mix(in oklab, #94a3b8 var(--tk), #475569); }
.guides__arrow {
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
}
</style>
