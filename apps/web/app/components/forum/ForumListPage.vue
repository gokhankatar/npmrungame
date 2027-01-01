<script setup lang="ts">
/** Forum konu listesi: /forum, /forum/kategori/<tür> ve /forum/oyun/<oyun> aynı ekranı kullanır */
import DiscoverAvatar from "~/components/discover/DiscoverAvatar.vue";
import ForumKindCards from "~/components/forum/ForumKindCards.vue";
import ForumPager from "~/components/forum/ForumPager.vue";
import ForumQuickPanel from "~/components/forum/ForumQuickPanel.vue";
import ForumSortMenu from "~/components/forum/ForumSortMenu.vue";
import ForumStats from "~/components/forum/ForumStats.vue";
import GuideShell from "~/components/guide/GuideShell.vue";
import { FORUM_KIND_META, useForum, useForumSeo } from "~/composables/forum/useForum";
import { FORUM_SORTS, forumGamePath, forumPath, type ForumKind, type ForumList, type ForumSort, type ForumTopicRow } from "~/utils/forum/forum";
import { buildPageUrl } from "~/utils/site/siteSeo";

const props = defineProps<{ kind?: ForumKind; gameId?: number }>();
const route = useRoute();
const router = useRouter();
const { ago } = useForum();

const kind = computed(() => props.kind ?? null);
const sort = computed<ForumSort>(() => FORUM_SORTS.find((s) => s === route.query.sirala) ?? "son");
const page = computed(() => Math.max(1, Math.trunc(Number(route.query.sayfa)) || 1));
const term = computed(() => String(route.query.q || ""));
const game = computed(() => props.gameId ?? 0);
const query = computed(() => ({
  tur: kind.value ?? undefined,
  oyun: game.value || undefined,
  q: term.value || undefined,
  sirala: sort.value === "son" ? undefined : sort.value,
  sayfa: page.value > 1 ? page.value : undefined,
}));
// lazy: siteden gelince sayfa hemen açılır, iskelet görünür; ilk açılışta sunucu dolu çizer
const [{ data, error, refresh, status }, { data: counts, error: countsError }] = await Promise.all([
  useFetch<ForumList>("/api/forum", { key: `forum-list-${props.kind ?? ""}-${props.gameId ?? ""}`, query, lazy: true }),
  useFetch<Partial<Record<ForumKind, number>>>("/api/forum/kinds", { key: "forum-kinds", lazy: true }),
]);

const link = (over: Record<string, string | undefined>) => ({ path: route.path, query: { ...route.query, sayfa: undefined, ...over } });
const q = ref(term.value);
watch(term, (v) => (q.value = v));
const search = () => void router.push(link({ q: q.value.trim() || undefined }));
/** Arama ya da sıralama oyunun adını kaybettirmesin */
const gameName = useState(`forum-game-${props.gameId ?? 0}`, () => "");
watch(data, (d) => (gameName.value ||= (game.value && d?.topics[0]?.gameName) || ""), { immediate: true });
if (game.value && data.value) {
  // Hiç konusu olmayan oyun sayfası boş sayfa olarak dizine girmesin; ad değişmişse doğru adrese
  if (!data.value.total && !term.value && sort.value === "son" && import.meta.server) setResponseStatus(useRequestEvent()!, 404);
  const path = gameName.value && forumGamePath({ id: game.value, name: gameName.value });
  if (path && path !== route.path) await navigateTo({ path, query: route.query }, { redirectCode: 301, replace: true });
}
/** Karttan cevap / şikâyet: aynı anda tek kutu açık, yarım kalan yazı kart değişince kaybolmaz */
const { uid: authUid, waitForAuth } = useAuthReady();
const mounted = ref(false);
onMounted(() => (mounted.value = true));
const myUid = computed(() => (mounted.value ? authUid.value : null));
const quick = ref<{ id: number; mode: "reply" | "report" } | null>(null);
const drafts = reactive<Record<string, string>>({});
async function openQuick(t: ForumTopicRow, mode: "reply" | "report") {
  if (quick.value?.id === t.id && quick.value.mode === mode) return void (quick.value = null);
  if (!(await waitForAuth().catch(() => null))) return void navigateTo(`/auth/login?next=${encodeURIComponent(forumPath(t))}`);
  drafts[`${mode}${t.id}`] ??= "";
  quick.value = { id: t.id, mode };
}
function replied(id: number) {
  if (data.value) data.value = { ...data.value, topics: data.value.topics.map((t) => (t.id === id ? { ...t, replyCount: t.replyCount + 1, lastPostAt: new Date().toISOString() } : t)) };
}
watch(() => route.fullPath, () => (quick.value = null));

const filtered = computed(() => !!(kind.value || term.value || game.value || sort.value === "cevapsiz"));
const heading = computed(() => (game.value ? tt("{0} forumu", [gameName.value || tt("Oyun")]) : tt(kind.value ? FORUM_KIND_META[kind.value].page : "Oyun Forumu")));

useForumSeo(() => {
  const n = page.value > 1 ? ` (${page.value})` : "";
  const total = data.value?.total ?? 0;
  return {
    title: `${game.value ? tt("{0} forumu: sorular, ipuçları ve co-op arkadaşı", [gameName.value]) : tt(kind.value ? FORUM_KIND_META[kind.value].seo : "Oyun forumu: sorular, tartışmalar ve co-op arkadaşları")}${n} | npmrungame`,
    description: game.value
      ? tt("{0} hakkında soru sor, takıldığın yeri anlat, birlikte oynayacak arkadaş bul. Oyuncuların {0} konuları ve cevapları.", [gameName.value])
      : tt(kind.value ? FORUM_KIND_META[kind.value].desc : "Oyun sorunu sor, tartışmaya katıl, birlikte oynayacak arkadaş bul. npmrungame oyuncu topluluğunun forumu."),
    path: `${route.path}${page.value > 1 ? `?sayfa=${page.value}` : ""}`,
    // Oyun sayfasında oyunun görseli, forumun kendisinde sitenin paylaşım görseli
    image: game.value ? data.value?.topics.find((t) => t.gameArt)?.gameArt : null,
    // Arama ve başka sıralama Google'da tekrar sayfa olmasın; oyun sayfası tek konuyla konunun kopyası olurdu
    index: !term.value && sort.value === "son" && !!data.value?.topics.length && (!game.value || total > 1),
    crumbs: [
      { name: tt("Oyun Forumu"), path: "/forum" },
      ...(kind.value || game.value ? [{ name: heading.value, path: route.path }] : []),
    ],
    schema: {
      "@type": "CollectionPage",
      name: heading.value,
      inLanguage: "tr",
      ...(game.value && gameName.value ? { about: { "@type": "VideoGame", name: gameName.value } } : {}),
      mainEntity: { "@type": "ItemList", numberOfItems: total, itemListElement: (data.value?.topics ?? []).map((t, i) => ({ "@type": "ListItem", position: (page.value - 1) * (data.value?.pageSize ?? 20) + i + 1, url: buildPageUrl(forumPath(t)), name: t.title })) },
    },
  };
});
</script>

<template>
  <GuideShell>
    <header class="fo__head">
      <h1>{{ heading }}</h1>
      <NuxtLink :to="{ path: '/forum/yeni', query: kind ? { tur: kind } : {} }" class="fo__new"><v-icon icon="mdi-plus" size="20" />{{ tt("Konu aç") }}</NuxtLink>
    </header>

    <ForumKindCards :kind="kind" :counts="counts ?? null" :failed="!!countsError" />

    <div class="fo__tools">
      <form class="fo__search" role="search" @submit.prevent="search">
        <v-icon icon="mdi-magnify" size="20" />
        <input v-model="q" type="search" maxlength="80" enterkeyhint="search" :placeholder="tt('Konu ya da oyun ara')" :aria-label="tt('Forumda ara')" @search="search" />
      </form>
      <ForumSortMenu :model-value="sort" @update:model-value="(s) => router.push(link({ sirala: s === 'son' ? undefined : s }))" />
    </div>

    <p v-if="game || term" class="fo__filter">
      <template v-if="term">{{ tt('"{0}" için {1} konu', [term, data?.total ?? 0]) }} <NuxtLink :to="link({ q: undefined })">{{ tt("Temizle") }}</NuxtLink></template>
      <NuxtLink v-else to="/forum">{{ tt("Bütün konular") }}</NuxtLink>
    </p>

    <div v-if="error" class="fo__empty">
      <p>{{ tt("Konular şu an alınamadı.") }}</p>
      <button type="button" class="fo__new" @click="refresh()">{{ tt("Tekrar dene") }}</button>
    </div>
    <ul v-else-if="data?.topics.length" class="fo__list" :class="{ 'fo__list--busy': status === 'pending' }">
      <li v-for="t in data.topics" :key="t.id" :style="{ '--tone': FORUM_KIND_META[t.kind].tone }">
        <article class="fo__row" :class="{ 'fo__row--art': t.gameArt, 'fo__row--open': quick?.id === t.id }">
        <img v-if="t.gameArt" class="fo__art" :src="t.gameArt" alt="" width="1280" height="720" loading="lazy" />
        <DiscoverAvatar :src="t.author.photo" :name="t.author.name" class="fo__av" />
        <div class="fo__main">
          <p class="fo__meta">
            <span class="fo__kind"><v-icon :icon="FORUM_KIND_META[t.kind].icon" size="14" />{{ tt(FORUM_KIND_META[t.kind].label) }}</span>
            <span v-if="t.gameName" class="fo__game">{{ t.gameName }}</span>
            <v-icon v-if="t.locked" icon="mdi-lock-outline" size="15" :title="tt('Kilitli')" />
          </p>
          <h2><NuxtLink :to="forumPath(t)">{{ t.title }}</NuxtLink></h2>
          <p class="fo__excerpt">{{ t.excerpt }}</p>
          <p class="fo__by">
            <b>{{ t.author.uid ? t.author.name : tt(t.author.name) }}</b>
            <span>{{ t.replyCount ? tt("son cevap {0}", [ago(t.lastPostAt)]) : ago(t.createdAt) }}</span>
          </p>
          <ForumStats :views="t.viewCount" :replies="t.replyCount" :likes="t.likeCount" />
        </div>
        <img v-if="t.gameCover && !t.gameArt" class="fo__cover" :src="t.gameCover" alt="" width="54" height="72" loading="lazy" />
        <div class="fo__quick">
          <button v-if="!t.locked && (!myUid || t.author.uid !== myUid)" type="button" :aria-expanded="quick?.id === t.id && quick.mode === 'reply'" :aria-label="tt('Cevapla: {0}', [t.title])" @click="openQuick(t, 'reply')"><v-icon icon="mdi-reply-outline" size="18" />{{ tt("Cevapla") }}</button>
          <button v-if="!myUid || t.author.uid !== myUid" type="button" class="fo__flag" :aria-expanded="quick?.id === t.id && quick.mode === 'report'" :aria-label="tt('Şikâyet et: {0}', [t.title])" @click="openQuick(t, 'report')"><v-icon icon="mdi-flag-outline" size="18" />{{ tt("Şikâyet et") }}</button>
        </div>
        </article>
        <ForumQuickPanel v-if="quick?.id === t.id" :key="quick.mode" v-model="drafts[`${quick.mode}${t.id}`]!" :topic="t" :mode="quick.mode" @close="quick = null" @replied="replied(t.id)" />
      </li>
    </ul>
    <ul v-else-if="!data" class="fo__list" aria-hidden="true">
      <li v-for="n in 5" :key="n" class="fo__row fo__skel"><i /><div><b /><b /><b /></div></li>
    </ul>
    <div v-else class="fo__empty">
      <v-icon icon="mdi-forum-outline" size="40" />
      <h2>{{ filtered ? tt("Burada henüz konu yok") : tt("İlk konuyu sen aç") }}</h2>
      <p>{{ tt("Bir soru sor ya da oynadığın oyunu anlat.") }}</p>
      <NuxtLink :to="{ path: '/forum/yeni', query: kind ? { tur: kind } : {} }" class="fo__new"><v-icon icon="mdi-plus" size="20" />{{ tt("Konu aç") }}</NuxtLink>
    </div>

    <ForumPager v-if="data" :page="page" :total="data.total" :page-size="data.pageSize" />
  </GuideShell>
</template>

<style scoped>
.fo__head { display: flex; align-items: center; justify-content: space-between; gap: 1rem; margin-top: 1rem; }
.fo__head h1 { margin: 0; font-size: clamp(1.9rem, 4vw, 2.7rem); font-weight: 900; letter-spacing: -0.03em; }
.fo__new { display: inline-flex; align-items: center; gap: 0.4rem; min-height: 2.9rem; padding: 0 1.2rem; border-radius: 0.8rem; background: linear-gradient(135deg, #6ee7b7, #34d399); color: #04150e; font-weight: 800; text-decoration: none; white-space: nowrap; transition: transform 0.18s, box-shadow 0.18s; }
.fo__new:hover { transform: translateY(-2px); box-shadow: 0 14px 28px -14px rgb(52 211 153 / 0.9); }
.fo__tools { display: flex; gap: 0.6rem; margin-top: 1.1rem; }
.fo__search { display: flex; align-items: center; gap: 0.5rem; min-height: 2.9rem; padding: 0 0.9rem; border: 1px solid rgb(var(--ink) / 0.13); border-radius: 0.95rem; background: color-mix(in srgb, rgb(13 18 30 / 0.72) var(--dk), rgb(255 255 255 / 0.85)); }
.fo__search { flex: 1; min-width: 0; }
.fo__search:focus-within { border-color: #34d399; }
.fo__search input { flex: 1; min-width: 0; border: 0; outline: 0; background: none; color: inherit; font: inherit; }
.fo__filter { margin: 0.9rem 0 0; font-size: 0.92rem; font-weight: 650; }
.fo__filter a { color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt)); }
.fo__list { display: grid; gap: 0.65rem; margin: 1rem 0 0; padding: 0; list-style: none; transition: opacity 0.15s; }
.fo__list--busy { opacity: 0.55; }
.fo__row { position: relative; display: flex; align-items: flex-start; gap: 0.95rem; padding: 1rem 1.1rem; border: 1px solid rgb(var(--ink) / 0.1); border-radius: 1.15rem; background: color-mix(in srgb, rgb(13 18 30 / 0.74) var(--dk), rgb(255 255 255 / 0.88)); transition: border-color 0.18s, transform 0.18s; }
.fo__row:hover { border-color: color-mix(in srgb, var(--tone) 60%, transparent); transform: translateY(-2px); }
/* Oyunun görseli sağdan gelir, yazının altına doğru kartın zeminine karışır */
.fo__row { isolation: isolate; overflow: hidden; }
.fo__art { position: absolute; z-index: -1; top: 0; right: 0; width: 62%; height: 100%; object-fit: cover; object-position: 50% 30%; -webkit-mask-image: linear-gradient(90deg, transparent, rgb(0 0 0 / 0.75) 60%, #000); mask-image: linear-gradient(90deg, transparent, rgb(0 0 0 / 0.75) 60%, #000); transition: transform 0.6s ease; }
.fo__row:hover .fo__art { transform: scale(1.04); }
.fo__row--art .fo__main { max-width: 60%; }
.fo__av { flex: none; width: 2.9rem; height: 2.9rem; overflow: hidden; border-radius: 50%; }
.fo__main { flex: 1; min-width: 0; }
.fo__main p { margin: 0; }
.fo__meta { display: flex; flex-wrap: wrap; align-items: center; gap: 0.3rem 0.6rem; font-size: 0.78rem; font-weight: 700; }
.fo__kind { display: inline-flex; align-items: center; gap: 0.3rem; color: color-mix(in oklab, var(--tone) var(--ck), #0f172a); }
.fo__game { overflow: hidden; max-width: 100%; opacity: 0.75; text-overflow: ellipsis; white-space: nowrap; }
.fo__row h2 { margin: 0.25rem 0 0; font-size: 1.08rem; font-weight: 800; line-height: 1.35; overflow-wrap: anywhere; }
.fo__row h2 a { color: inherit; text-decoration: none; }
/* Bütün satır tıklanır */
.fo__row h2 a::after { content: ""; position: absolute; inset: 0; border-radius: inherit; }
.fo__row h2 a:focus-visible { outline: none; }
.fo__row:has(h2 a:focus-visible) { outline: 2px solid #34d399; outline-offset: 2px; }
.fo__excerpt { display: -webkit-box; overflow: hidden; margin-top: 0.3rem !important; color: color-mix(in oklab, #a8b5c8 var(--tk), #334155); font-size: 0.9rem; line-height: 1.5; overflow-wrap: anywhere; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
.fo__by { display: flex; flex-wrap: wrap; gap: 0.2rem 0.6rem; margin-top: 0.5rem !important; color: color-mix(in oklab, #a8b5c8 var(--tk), #334155); font-size: 0.82rem; }
/* Farede üzerine gelince, klavyede odaklanınca; dokunmatikte hep görünür */
.fo__quick { position: absolute; z-index: 1; right: 1rem; bottom: 0.95rem; display: flex; gap: 0.45rem; }
.fo__quick:not(:has(button)) { display: none; }
.fo__quick button { display: inline-flex; align-items: center; gap: 0.4rem; min-height: 2.5rem; padding: 0 0.9rem; border: 1px solid rgb(var(--ink) / 0.2); border-radius: 0.8rem; background: color-mix(in srgb, #121a2a var(--dk), #fff); color: inherit; font-size: 0.85rem; font-weight: 750; transition: border-color 0.15s, color 0.15s; }
.fo__quick button:hover, .fo__quick button[aria-expanded="true"] { border-color: #34d399; color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt)); }
.fo__quick .fo__flag:hover, .fo__quick .fo__flag[aria-expanded="true"] { border-color: #fb7185; color: color-mix(in oklab, #fda4af var(--ck), #be123c); }
.fo__quick button:focus-visible { outline: 2px solid #34d399; outline-offset: 2px; }
@media (hover: hover) and (min-width: 641px) {
  .fo__quick { opacity: 0; transform: translateY(4px); transition: opacity 0.16s, transform 0.16s; }
  .fo__row:hover .fo__quick, .fo__row:focus-within .fo__quick, .fo__row--open .fo__quick { opacity: 1; transform: none; }
}
.fo__cover { flex: none; width: 54px; height: 72px; object-fit: cover; border-radius: 0.6rem; }
.fo__skel { pointer-events: none; }
.fo__skel i, .fo__skel b { border-radius: 99px; background: rgb(var(--ink) / 0.1); animation: fo-skel 0.9s ease-in-out infinite alternate; }
.fo__skel i { flex: none; width: 2.9rem; height: 2.9rem; }
.fo__skel div { display: grid; flex: 1; gap: 0.65rem; padding-block: 0.2rem; }
.fo__skel b { width: 28%; height: 0.75rem; }
.fo__skel b:nth-child(2) { width: 62%; height: 1.05rem; }
.fo__skel b:nth-child(3) { width: 84%; }
@keyframes fo-skel { to { opacity: 0.4; } }
.fo__empty { display: grid; justify-items: center; gap: 0.7rem; margin-top: 1.5rem; padding: 3rem 1.25rem; border: 1px solid rgb(var(--ink) / 0.1); border-radius: 1.4rem; background: color-mix(in srgb, rgb(13 18 30 / 0.74) var(--dk), rgb(255 255 255 / 0.88)); text-align: center; }
.fo__empty h2, .fo__empty p { margin: 0; }
.fo__empty h2 { font-size: 1.3rem; font-weight: 850; }
@media (max-width: 640px) {
  .fo__row { gap: 0.75rem; padding: 0.9rem; }
  /* Dar ekranda görsel üstte şerit, yazı altında */
  .fo__row--art { padding-top: 6.6rem; }
  .fo__art { width: 100%; height: 7.6rem; -webkit-mask-image: linear-gradient(180deg, #000 45%, transparent); mask-image: linear-gradient(180deg, #000 45%, transparent); }
  .fo__row--art .fo__main { max-width: none; }
  .fo__row { flex-wrap: wrap; }
  .fo__quick { position: relative; right: auto; bottom: auto; width: 100%; }
  .fo__quick button { flex: 1; justify-content: center; min-height: 2.75rem; }
  .fo__av { width: 2.4rem; height: 2.4rem; }
}
@media (prefers-reduced-motion: reduce) { .fo__skel i, .fo__skel b { animation: none; } .fo__row, .fo__new { transition: none; } .fo__row:hover, .fo__new:hover { transform: none; } }
</style>
