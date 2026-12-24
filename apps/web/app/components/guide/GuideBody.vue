<script setup lang="ts">
/** Rehberin bölümleri: içindekiler, spoiler kutuları, ipuçları ve kaynaklar. Herkese açık sayfa ve yönetim önizlemesi kullanır */
import type { GuidePublicSection } from "../../../../../packages/shared/src/guide";
import { guideHtml } from "~/utils/guide/guideText";

const props = defineProps<{ sections: GuidePublicSection[]; wiki?: string; shots?: string[] }>();
const { locale } = useAppLocale();
const L = (t: string, e: string) => (locale.value === "en" ? e : t);

/** Açılan spoiler bölümleri */
const shown = ref(new Set<string>());
const reveal = (key: string) => (shown.value = new Set([...shown.value, key]));
const hidden = (s: GuidePublicSection) => s.spoiler && !shown.value.has(s.key);

const ICON: Record<string, string> = {
  start: "mdi-flag-checkered",
  mechanics: "mdi-sword-cross",
  progression: "mdi-chart-timeline-variant-shimmer",
  builds: "mdi-account-cog-outline",
  gear: "mdi-shield-half-full",
  economy: "mdi-cash-multiple",
  world: "mdi-map-outline",
  story: "mdi-book-open-page-variant-outline",
  side: "mdi-map-marker-question-outline",
  achievements: "mdi-trophy-outline",
  tips: "mdi-lightbulb-on-outline",
};
const icon = (key: string) => ICON[key] || "mdi-text-box-outline";

/** Sayfa sayfa okuma: bir seferde tek bölüm, adres ?b=bölüm (paylaşılabilir) */
const route = useRoute();
const router = useRouter();
const idx = computed(() => Math.max(0, props.sections.findIndex((s) => s.key === route.query.b)));
const current = computed(() => props.sections[idx.value]);
const prev = computed(() => props.sections[idx.value - 1] ?? null);
const next = computed(() => props.sections[idx.value + 1] ?? null);
const top = ref<HTMLElement | null>(null);
const tocEl = ref<HTMLElement | null>(null);
/** Dar ekran: bölüm listesi ve arama açılır kapanır */
const menu = ref(false);
const msearch = ref(false);
async function toggleSearch() {
  msearch.value = !msearch.value;
  menu.value = false;
  if (msearch.value) {
    await nextTick();
    searchEl.value?.focus();
  }
}
async function go(key: string, mark = "") {
  menu.value = false;
  if (key !== current.value?.key) {
    await router.replace({ query: { ...route.query, b: key } });
    // Bölüm geçişi (out-in) bitsin
    await new Promise((r) => setTimeout(r, 400));
  }
  await nextTick();
  if (mark) {
    reveal(key);
    await nextTick();
    const first = highlight(mark);
    if (first) return first.scrollIntoView({ behavior: "smooth", block: "center" });
  } else highlight("");
  const el = top.value;
  if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ behavior: "smooth", block: "start" });
  // Telefonda yatay içindekiler: aktif öğe görünsün
  tocEl.value?.querySelector<HTMLElement>("[data-on='true']")?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
}

/* ---- Rehberde arama: bütün bölümleri tarar, sonuca tıklayınca o bölümde kelimeyi işaretler ---- */
const q = ref("");
const searchEl = ref<HTMLInputElement | null>(null);
const norm = (t: string) => t.toLocaleLowerCase("tr").replace(/[*_`]/g, "");
type Hit = { key: string; title: string; where: string; before: string; match: string; after: string; spoiler: boolean };
const hits = computed<Hit[]>(() => {
  const term = norm(q.value.trim());
  if (term.length < 2) return [];
  const out: Hit[] = [];
  for (const s of props.sections) {
    const parts: { where: string; text: string }[] = [
      { where: s.title, text: s.intro },
      ...s.blocks.flatMap((b) => [{ where: b.heading, text: `${b.heading}. ${b.body}` }, ...b.tips.map((t) => ({ where: b.heading, text: t }))]),
    ];
    for (const part of parts) {
      const plain = part.text.replace(/[*_`]/g, "").replace(/\s+/g, " ");
      const at = norm(plain).indexOf(term);
      if (at < 0) continue;
      const from = Math.max(0, at - 38);
      out.push({
        key: s.key,
        title: s.title,
        where: part.where,
        before: (from > 0 ? "…" : "") + plain.slice(from, at),
        match: plain.slice(at, at + term.length),
        after: plain.slice(at + term.length, at + term.length + 60) + "…",
        spoiler: s.spoiler && !shown.value.has(s.key),
      });
      if (out.length >= 20) return out;
    }
  }
  return out;
});
function pick(h: Hit) {
  const term = q.value.trim();
  void go(h.key, term);
}
/** Açık bölümde aranan kelimeyi <mark> ile sarar; ilk eşleşmeyi döner */
function highlight(term: string): HTMLElement | null {
  const root = top.value;
  if (!root) return null;
  root.querySelectorAll("mark.gb__hl").forEach((m) => m.replaceWith(document.createTextNode(m.textContent || "")));
  root.normalize();
  const t = norm(term.trim());
  if (t.length < 2) return null;
  const walker = document.createTreeWalker(root.querySelector(".gb__sec") || root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  let first: HTMLElement | null = null;
  for (const node of nodes) {
    const text = node.data;
    const low = text.toLocaleLowerCase("tr");
    if (low.length !== text.length) continue;
    let at = low.indexOf(t);
    if (at < 0) continue;
    const frag = document.createDocumentFragment();
    let last = 0;
    while (at >= 0) {
      frag.append(text.slice(last, at));
      const m = document.createElement("mark");
      m.className = "gb__hl";
      m.textContent = text.slice(at, at + t.length);
      frag.append(m);
      first ??= m;
      last = at + t.length;
      at = low.indexOf(t, last);
    }
    frag.append(text.slice(last));
    node.replaceWith(frag);
  }
  return first;
}
function onKey(e: KeyboardEvent) {
  const tag = (e.target as HTMLElement | null)?.tagName;
  if (e.key === "/" && tag !== "INPUT" && tag !== "TEXTAREA") {
    e.preventDefault();
    searchEl.value?.focus();
  }
}
onMounted(() => window.addEventListener("keydown", onKey));
onBeforeUnmount(() => window.removeEventListener("keydown", onKey));

/** Dikkat / bilgi kutusu başlıkları */
const labels = computed(() => ({ warn: L("Dikkat", "Heads up"), note: L("Bilgi", "Good to know") }));

/** Bölümün görseli: oyunun Steam ekran görüntülerinden, bölüm sırasına göre */
const shot = computed(() => {
  const list = props.shots || [];
  return list.length ? list[idx.value % list.length]! : "";
});
/** Görsel büyütme (tıklayınca tam ekran, oklarla gezilir) */
const zoomAt = ref(-1);
const zoomSrc = computed(() => (zoomAt.value >= 0 ? (props.shots || [])[zoomAt.value] || "" : ""));
const openZoom = () => (zoomAt.value = (props.shots || []).indexOf(shot.value));
const stepZoom = (d: number) => {
  const n = (props.shots || []).length;
  if (n) zoomAt.value = (zoomAt.value + d + n) % n;
};
function onZoomKey(e: KeyboardEvent) {
  if (zoomAt.value < 0) return;
  if (e.key === "Escape") zoomAt.value = -1;
  else if (e.key === "ArrowRight") stepZoom(1);
  else if (e.key === "ArrowLeft") stepZoom(-1);
}
onMounted(() => window.addEventListener("keydown", onZoomKey));
onBeforeUnmount(() => window.removeEventListener("keydown", onZoomKey));

/** Kaydırınca beliren bloklar: görünür olunca "is-in" sınıfı (bir kez) */
let io: IntersectionObserver | null = null;
const vReveal = {
  mounted(el: HTMLElement) {
    if (typeof IntersectionObserver === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.classList.add("is-in");
      return;
    }
    io ??= new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          if (!en.isIntersecting) continue;
          en.target.classList.add("is-in");
          io?.unobserve(en.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 }
    );
    el.classList.add("rv");
    io.observe(el);
  },
  unmounted(el: HTMLElement) {
    io?.unobserve(el);
  },
};
onBeforeUnmount(() => io?.disconnect());
const wikiName = computed(() => props.wiki?.match(/^https:\/\/([a-z0-9-]+)\.fandom\.com/)?.[1]?.replace(/-/g, " ") || "");
</script>

<template>
  <div class="gb">
    <aside class="gb__side" :class="{ 'gb__side--menu': menu }">
    <div class="gb__mbar">
      <button type="button" class="gb__mbtn" :disabled="!prev" :aria-label="L('Önceki bölüm', 'Previous section')" @click="prev && go(prev.key)"><v-icon icon="mdi-chevron-left" size="22" /></button>
      <button type="button" class="gb__mcur" :aria-expanded="menu" @click="menu = !menu; msearch = false">
        <v-icon :icon="icon(current?.key || '')" size="17" />
        <span>{{ current?.title }}</span>
        <small>{{ idx + 1 }}/{{ sections.length }}</small>
        <v-icon icon="mdi-chevron-down" size="18" class="gb__mchev" />
      </button>
      <button type="button" class="gb__mbtn" :disabled="!next" :aria-label="L('Sonraki bölüm', 'Next section')" @click="next && go(next.key)"><v-icon icon="mdi-chevron-right" size="22" /></button>
      <button type="button" class="gb__mbtn" :class="{ on: msearch || q }" :aria-label="L('Rehberde ara', 'Search guide')" @click="toggleSearch"><v-icon icon="mdi-magnify" size="20" /></button>
      <span class="gb__mprog" aria-hidden="true"><i :style="{ width: `${((idx + 1) / Math.max(1, sections.length)) * 100}%` }" /></span>
    </div>
    <div class="gb__search" :class="{ 'gb__search--m': msearch || q }" role="search">
      <label class="gb__sbox">
        <v-icon icon="mdi-magnify" size="18" />
        <input ref="searchEl" v-model="q" type="search" :placeholder="L('Rehberde ara', 'Search guide')" :aria-label="L('Rehberde ara', 'Search guide')" @keydown.esc="q = ''" @keydown.enter="hits[0] && pick(hits[0])" />
        <button v-if="q" type="button" class="gb__sclear" :aria-label="L('Temizle', 'Clear')" @click="q = ''; highlight('')"><v-icon icon="mdi-close" size="15" /></button>
        <kbd v-else aria-hidden="true">/</kbd>
      </label>
      <div v-if="q.trim().length >= 2" class="gb__results">
        <p class="gb__rcount">{{ hits.length ? L(`${hits.length}${hits.length >= 20 ? "+" : ""} sonuç`, `${hits.length}${hits.length >= 20 ? "+" : ""} results`) : L("Sonuç yok", "No results") }}</p>
        <button v-for="(h, i) in hits" :key="i" type="button" class="gb__hit" @click="pick(h)">
          <span class="gb__hwhere"><v-icon :icon="icon(h.key)" size="13" />{{ h.title }}<template v-if="h.where !== h.title"> · {{ h.where }}</template></span>
          <span v-if="h.spoiler" class="gb__hsnip gb__hsnip--sp">{{ L("Spoiler bölümünde geçiyor", "Inside a spoiler section") }}</span>
          <span v-else class="gb__hsnip">{{ h.before }}<mark>{{ h.match }}</mark>{{ h.after }}</span>
        </button>
      </div>
    </div>
    <nav v-show="q.trim().length < 2" ref="tocEl" class="gb__toc" :aria-label="L('İçindekiler', 'Contents')">
      <p>
        {{ L("İçindekiler", "Contents") }}
        <b>{{ idx + 1 }}/{{ sections.length }}</b>
      </p>
      <span class="gb__progress" aria-hidden="true"><i :style="{ width: `${((idx + 1) / Math.max(1, sections.length)) * 100}%` }" /></span>
      <a
        v-for="(s, i) in sections"
        :key="s.key"
        :href="`?b=${s.key}`"
        :data-on="s.key === current?.key"
        :data-done="i < idx"
        :aria-current="s.key === current?.key ? 'page' : undefined"
        @click.prevent="go(s.key)"
      >
        <v-icon :icon="i < idx ? 'mdi-check-circle-outline' : icon(s.key)" size="16" />
        <span>{{ s.title }}</span>
        <small v-if="s.spoiler">{{ L("spoiler", "spoiler") }}</small>
      </a>
    </nav>
    </aside>

    <div ref="top" class="gb__body">
      <Transition name="gb-page" mode="out-in">
      <section v-if="current" :id="current.key" :key="current.key" class="gb__sec">
        <p class="gb__step">{{ L("Bölüm", "Section") }} {{ idx + 1 }} / {{ sections.length }}</p>
        <h2><v-icon :icon="icon(current.key)" size="22" />{{ current.title }}</h2>
        <div v-if="hidden(current)" class="gb__spoiler">
          <v-icon icon="mdi-eye-off-outline" size="22" />
          <p>{{ L("Bu bölüm hikâyeden ayrıntılar içeriyor.", "This section contains story details.") }}</p>
          <button type="button" @click="reveal(current.key)">{{ L("Yine de göster", "Show anyway") }}</button>
        </div>
        <template v-else>
          <button v-if="shot" type="button" class="gb__shot" :aria-label="L('Görseli büyüt', 'Enlarge image')" @click="openZoom">
            <img :src="shot" :alt="current.title" loading="lazy" width="1280" height="720" />
            <span class="gb__shot-zoom"><v-icon icon="mdi-magnify-plus-outline" size="18" /></span>
          </button>
          <ul v-if="current.facts?.length" class="gb__facts">
            <li v-for="(f, j) in current.facts" :key="j" :style="{ '--i': j }"><small>{{ f.label }}</small><strong>{{ f.value }}</strong></li>
          </ul>
          <p v-if="current.intro" class="gb__intro">{{ current.intro }}</p>
          <article v-for="(b, i) in current.blocks" :key="i" v-reveal class="gb__block">
            <h3>{{ b.heading }}</h3>
            <!-- eslint-disable-next-line vue/no-v-html -- guideHtml metni önce kaçırır -->
            <div class="gb__text" v-html="guideHtml(b.body, labels)" />
            <ul v-if="b.tips.length" class="gb__tips">
              <li v-for="(t, j) in b.tips" :key="j"><v-icon icon="mdi-lightbulb-on-outline" size="16" />{{ t }}</li>
            </ul>
          </article>
          <details v-if="current.sources.length" class="gb__src">
            <summary>{{ L("Kaynaklar", "Sources") }} ({{ current.sources.length }})</summary>
            <a v-for="src in current.sources" :key="src.url" :href="src.url" target="_blank" rel="noopener nofollow">{{ src.title }}</a>
            <p v-if="wikiName" class="gb__lic">{{ L("Wiki içerikleri", "Wiki content") }}: <a :href="wiki" target="_blank" rel="noopener nofollow">{{ wikiName }} (Fandom)</a>, CC BY-SA</p>
          </details>
        </template>
      </section>
      </Transition>
      <nav class="gb__pager" :aria-label="L('Bölümler arası geçiş', 'Section navigation')">
        <a v-if="prev" :href="`?b=${prev.key}`" class="gb__pcard gb__pcard--prev" @click.prevent="go(prev.key)">
          <span class="gb__parrow"><v-icon icon="mdi-arrow-left" size="18" /></span>
          <span class="gb__pico"><v-icon :icon="icon(prev.key)" size="22" /></span>
          <span class="gb__ptxt"><small>{{ L("Önceki bölüm", "Previous") }}</small><strong>{{ prev.title }}</strong></span>
        </a>
        <span v-else />
        <a v-if="next" :href="`?b=${next.key}`" class="gb__pcard gb__pcard--next" @click.prevent="go(next.key)">
          <span class="gb__ptxt"><small>{{ L("Sonraki bölüm", "Next") }}</small><strong>{{ next.title }}</strong></span>
          <span class="gb__pico"><v-icon :icon="icon(next.key)" size="22" /></span>
          <span class="gb__parrow"><v-icon icon="mdi-arrow-right" size="18" /></span>
        </a>
        <span v-else class="gb__pdone"><v-icon icon="mdi-flag-checkered" size="20" />{{ L("Rehberin sonuna geldin. İyi oyunlar!", "You reached the end. Have fun!") }}</span>
      </nav>
    </div>
    <Teleport to="body">
      <Transition name="gb-zoom">
        <div v-if="zoomSrc" class="gb__zoom" role="dialog" aria-modal="true" :aria-label="L('Görsel', 'Image')" @click.self="zoomAt = -1">
          <img :src="zoomSrc" alt="" />
          <button type="button" class="gb__zbtn gb__zbtn--x" :aria-label="L('Kapat', 'Close')" @click="zoomAt = -1"><v-icon icon="mdi-close" size="22" /></button>
          <template v-if="(shots || []).length > 1">
            <button type="button" class="gb__zbtn gb__zbtn--l" :aria-label="L('Önceki', 'Previous')" @click="stepZoom(-1)"><v-icon icon="mdi-chevron-left" size="28" /></button>
            <button type="button" class="gb__zbtn gb__zbtn--r" :aria-label="L('Sonraki', 'Next')" @click="stepZoom(1)"><v-icon icon="mdi-chevron-right" size="28" /></button>
            <span class="gb__zcount">{{ zoomAt + 1 }} / {{ (shots || []).length }}</span>
          </template>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<style scoped>
.gb { display: grid; grid-template-columns: minmax(0, 15rem) minmax(0, 1fr); gap: clamp(1rem, 3vw, 2.5rem); align-items: start; }
.gb__side { position: sticky; top: 1rem; display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.6rem; min-width: 0; max-height: calc(100vh - 2rem); overflow: hidden auto; scrollbar-width: thin; }
.gb__mbar { display: none; }
.gb__search { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.5rem; min-width: 0; }
.gb__sbox { display: flex; align-items: center; gap: 0.45rem; height: 42px; padding: 0 0.75rem; border-radius: 0.9rem; border: 1px solid rgb(255 255 255 / 0.18); background: rgb(255 255 255 / 0.05); color: rgb(232 238 247 / 0.65); transition: border-color 0.15s ease, box-shadow 0.15s ease; }
.gb__sbox:focus-within { border-color: rgb(105 240 174 / 0.6); box-shadow: 0 0 0 3px rgb(105 240 174 / 0.14); }
.gb__sbox input { flex: 1; width: 100%; min-width: 0; height: 100%; border: 0; outline: 0; background: transparent; color: inherit; font: inherit; font-size: 0.88rem; }
.gb__sbox input::-webkit-search-cancel-button { display: none; }
.gb__sbox kbd { padding: 0.05rem 0.4rem; border-radius: 0.35rem; border: 1px solid rgb(255 255 255 / 0.2); font-size: 0.7rem; font-family: inherit; opacity: 0.7; }
.gb__sclear { display: grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; color: inherit; }
.gb__sclear:hover { background: rgb(255 255 255 / 0.1); }
.gb__results { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.35rem; padding: 0.6rem; border-radius: 1rem; background: rgb(var(--ink, 255 255 255) / 0.04); border: 1px solid rgb(var(--ink, 255 255 255) / 0.09); animation: gb-drop 0.16s ease both; }
.gb__rcount { margin: 0 0 0.15rem 0.2rem; font-size: 0.7rem; font-weight: 850; letter-spacing: 0.1em; text-transform: uppercase; opacity: 0.6; }
.gb__hit { display: grid; gap: 0.2rem; padding: 0.5rem 0.55rem; border-radius: 0.7rem; text-align: left; color: inherit; transition: background 0.15s ease; }
.gb__hit:hover, .gb__hit:focus-visible { background: rgb(105 240 174 / 0.09); }
.gb__hwhere { display: flex; align-items: center; gap: 0.3rem; font-size: 0.72rem; font-weight: 800; color: #69f0ae; }
.gb__hsnip { font-size: 0.8rem; line-height: 1.45; opacity: 0.85; }
.gb__hsnip--sp { font-style: italic; opacity: 0.6; }
.gb__hsnip mark, :deep(mark.gb__hl) { padding: 0 0.12rem; border-radius: 0.25rem; background: rgb(251 191 36 / 0.35); color: inherit; }
:deep(mark.gb__hl) { box-shadow: 0 0 0 2px rgb(251 191 36 / 0.25); animation: gb-flash 1.4s ease 2; }
@keyframes gb-drop { from { opacity: 0; transform: translateY(-4px); } }
@keyframes gb-flash { 50% { background: rgb(251 191 36 / 0.7); } }
.gb__toc { display: grid; gap: 0.15rem; padding: 0.85rem; border-radius: 1rem; background: rgb(var(--ink, 255 255 255) / 0.04); border: 1px solid rgb(var(--ink, 255 255 255) / 0.09); }
.gb__toc p { margin: 0 0 0.35rem; font-size: 0.7rem; font-weight: 850; letter-spacing: 0.12em; text-transform: uppercase; opacity: 0.6; }
.gb__toc a { display: flex; align-items: center; gap: 0.5rem; padding: 0.42rem 0.5rem; border-radius: 0.6rem; color: inherit; text-decoration: none; font-size: 0.86rem; font-weight: 650; }
.gb__toc a:hover { background: rgb(var(--ink, 255 255 255) / 0.06); }
.gb__toc a span { flex: 1; min-width: 0; }
.gb__toc small { font-size: 0.6rem; font-weight: 800; text-transform: uppercase; padding: 0.05rem 0.35rem; border-radius: 999px; background: rgb(248 113 113 / 0.16); color: #fca5a5; }
.gb__body { display: grid; gap: 1.25rem; min-width: 0; }
.gb__sec { scroll-margin-top: 1rem; padding: clamp(1rem, 2.5vw, 1.6rem); border-radius: 1.25rem; background: rgb(var(--ink, 255 255 255) / 0.035); border: 1px solid rgb(var(--ink, 255 255 255) / 0.08); }
.gb__sec h2 { display: flex; align-items: center; gap: 0.6rem; margin: 0 0 0.75rem; font-size: clamp(1.25rem, 2.4vw, 1.55rem); font-weight: 900; }
.gb__sec h2 :deep(.v-icon) { color: #69f0ae; }
.gb__intro { margin: 0 0 1rem; font-size: 1.02rem; line-height: 1.65; opacity: 0.9; }
.gb__block { padding: 0.9rem 0 0; border-top: 1px solid rgb(var(--ink, 255 255 255) / 0.07); margin-top: 0.9rem; }
.gb__block:first-of-type { border-top: 0; margin-top: 0; padding-top: 0; }
.gb__block h3 { margin: 0 0 0.45rem; font-size: 1.06rem; font-weight: 850; }
.gb__text { line-height: 1.7; font-size: 0.97rem; }
.gb__text :deep(p) { margin: 0 0 0.7rem; }
.gb__text :deep(ul) { margin: 0 0 0.7rem; padding-left: 1.2rem; }
.gb__text :deep(li) { margin: 0.2rem 0; }
/* Bölüm görseli */
.gb__shot { position: relative; display: block; width: 100%; margin: 0 0 1rem; padding: 0; overflow: hidden; border: 0; border-radius: 1rem; cursor: zoom-in; background: rgb(255 255 255 / 0.04); }
.gb__shot img { display: block; width: 100%; aspect-ratio: 16 / 4.5; max-height: 12.5rem; object-fit: cover; object-position: center 35%; transition: transform 6s ease-out; }
.gb__shot:hover img { transform: scale(1.04); }
.gb__shot::after { content: ""; position: absolute; inset: 0; background: linear-gradient(0deg, rgb(8 12 22 / 0.55), transparent 45%); pointer-events: none; }
.gb__shot-zoom { position: absolute; right: 0.7rem; bottom: 0.7rem; z-index: 1; display: grid; place-items: center; width: 2.2rem; height: 2.2rem; border-radius: 50%; color: #fff; background: rgb(0 0 0 / 0.45); backdrop-filter: blur(6px); }
/* Bölüm başı bilgi çipleri */
.gb__facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr)); gap: 0.55rem; margin: 0 0 1rem; padding: 0; list-style: none; }
.gb__facts li { display: grid; gap: 0.1rem; padding: 0.6rem 0.8rem; border-radius: 0.85rem; background: linear-gradient(135deg, rgb(105 240 174 / 0.08), rgb(102 192 244 / 0.06)); border: 1px solid rgb(105 240 174 / 0.18); animation: gb-pop 0.45s cubic-bezier(0.2, 0.8, 0.2, 1) both; animation-delay: calc(var(--i, 0) * 70ms); }
.gb__facts small { font-size: 0.68rem; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.6; }
.gb__facts strong { font-size: 0.95rem; font-weight: 850; }
@keyframes gb-pop { from { opacity: 0; transform: translateY(6px) scale(0.97); } }
/* Kaydırınca belirme */
.gb__block.rv { opacity: 0; transform: translateY(14px); transition: opacity 0.55s ease, transform 0.55s cubic-bezier(0.2, 0.8, 0.2, 1); }
.gb__block.rv.is-in { opacity: 1; transform: none; }
/* Adım adım yol: kart görününce çizgi dolar, adımlar sırayla gelir */
.gb__text :deep(.gt-steps) { position: relative; display: grid; gap: 0.6rem; margin: 0.4rem 0 0.9rem; padding: 0; list-style: none; }
.gb__text :deep(.gt-steps)::before { content: ""; position: absolute; left: 0.95rem; top: 0.9rem; bottom: 0.9rem; width: 2px; background: rgb(255 255 255 / 0.08); }
.gb__text :deep(.gt-steps)::after { content: ""; position: absolute; left: 0.95rem; top: 0.9rem; width: 2px; height: 0; background: linear-gradient(#69f0ae, #a78bfa); transition: height 1.2s ease 0.2s; }
.gb__block.is-in :deep(.gt-steps)::after { height: calc(100% - 1.8rem); }
.gb__text :deep(.gt-steps li) { position: relative; display: flex; gap: 0.8rem; align-items: flex-start; margin: 0; padding: 0; }
.gb__text :deep(.gt-steps li > div) { flex: 1; min-width: 0; padding: 0.55rem 0.8rem; border-radius: 0.8rem; background: rgb(255 255 255 / 0.04); border: 1px solid rgb(255 255 255 / 0.07); }
.gb__text :deep(.gt-step-n) { position: relative; z-index: 1; flex: none; display: grid; place-items: center; width: 1.9rem; height: 1.9rem; margin-top: 0.3rem; border-radius: 50%; font-size: 0.85rem; font-weight: 900; color: #08131f; background: #69f0ae; box-shadow: 0 0 0 4px rgb(105 240 174 / 0.14); }
.gb__block.rv :deep(.gt-steps li) { opacity: 0; transform: translateX(-8px); transition: opacity 0.4s ease, transform 0.4s ease; }
.gb__block.rv.is-in :deep(.gt-steps li) { opacity: 1; transform: none; }
.gb__block.is-in :deep(.gt-steps li:nth-child(2)) { transition-delay: 0.12s; }
.gb__block.is-in :deep(.gt-steps li:nth-child(3)) { transition-delay: 0.24s; }
.gb__block.is-in :deep(.gt-steps li:nth-child(4)) { transition-delay: 0.36s; }
.gb__block.is-in :deep(.gt-steps li:nth-child(n + 5)) { transition-delay: 0.48s; }
/* Tablo */
.gb__text :deep(.gt-table) { margin: 0.4rem 0 0.9rem; overflow-x: auto; border-radius: 0.9rem; border: 1px solid rgb(255 255 255 / 0.09); }
.gb__text :deep(table) { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
.gb__text :deep(th) { padding: 0.6rem 0.8rem; text-align: left; font-size: 0.74rem; font-weight: 850; letter-spacing: 0.06em; text-transform: uppercase; color: #69f0ae; background: rgb(105 240 174 / 0.07); white-space: nowrap; }
.gb__text :deep(td) { padding: 0.6rem 0.8rem; border-top: 1px solid rgb(255 255 255 / 0.06); vertical-align: top; line-height: 1.5; }
.gb__text :deep(tbody tr) { transition: background 0.15s; }
.gb__text :deep(tbody tr:hover) { background: rgb(255 255 255 / 0.035); }
.gb__text :deep(td:first-child) { font-weight: 800; }
/* Dikkat / bilgi kutuları */
.gb__text :deep(.gt-call) { display: flex; gap: 0.7rem; align-items: flex-start; margin: 0.4rem 0 0.9rem; padding: 0.75rem 0.9rem; border-radius: 0.85rem; line-height: 1.55; }
.gb__text :deep(.gt-call .mdi) { font-size: 1.25rem; line-height: 1; margin-top: 0.1rem; }
.gb__text :deep(.gt-call b) { display: block; margin-bottom: 0.1rem; font-size: 0.72rem; font-weight: 900; letter-spacing: 0.08em; text-transform: uppercase; }
.gb__text :deep(.gt-call--warn) { background: linear-gradient(135deg, rgb(255 82 82 / 0.12), rgb(255 145 0 / 0.08)); border: 1px solid rgb(255 110 80 / 0.35); }
.gb__text :deep(.gt-call--warn .mdi), .gb__text :deep(.gt-call--warn b) { color: #ff8a65; }
.gb__text :deep(.gt-call--note) { background: rgb(102 192 244 / 0.08); border: 1px solid rgb(102 192 244 / 0.3); }
.gb__text :deep(.gt-call--note .mdi), .gb__text :deep(.gt-call--note b) { color: #66c0f4; }
/* Büyütülmüş görsel */
.gb__zoom { position: fixed; inset: 0; z-index: 3000; display: grid; place-items: center; padding: clamp(0.8rem, 4vw, 3rem); background: rgb(3 6 12 / 0.9); backdrop-filter: blur(6px); }
.gb__zoom img { max-width: 100%; max-height: 100%; border-radius: 0.8rem; box-shadow: 0 30px 80px rgb(0 0 0 / 0.6); }
.gb__zbtn { position: absolute; display: grid; place-items: center; width: 2.8rem; height: 2.8rem; border: 0; border-radius: 50%; color: #fff; background: rgb(255 255 255 / 0.1); cursor: pointer; }
.gb__zbtn:hover { background: rgb(255 255 255 / 0.2); }
.gb__zbtn--x { top: 1rem; right: 1rem; }
.gb__zbtn--l { left: 1rem; top: 50%; transform: translateY(-50%); }
.gb__zbtn--r { right: 1rem; top: 50%; transform: translateY(-50%); }
.gb__zcount { position: absolute; bottom: 1rem; left: 50%; transform: translateX(-50%); padding: 0.25rem 0.7rem; border-radius: 999px; font-size: 0.8rem; font-weight: 800; color: #fff; background: rgb(255 255 255 / 0.1); }
.gb-zoom-enter-active, .gb-zoom-leave-active { transition: opacity 0.2s ease; }
.gb-zoom-enter-from, .gb-zoom-leave-to { opacity: 0; }
@media (max-width: 600px) {
  .gb__shot img { aspect-ratio: 16 / 7; max-height: 10rem; }
  .gb__text :deep(.gt-table) { border: 0; overflow: visible; }
  .gb__text :deep(thead) { display: none; }
  .gb__text :deep(table), .gb__text :deep(tbody), .gb__text :deep(tr), .gb__text :deep(td) { display: block; width: 100%; }
  .gb__text :deep(tr) { margin-bottom: 0.6rem; border-radius: 0.8rem; border: 1px solid rgb(255 255 255 / 0.09); overflow: hidden; }
  .gb__text :deep(td) { display: grid; grid-template-columns: 7rem minmax(0, 1fr); gap: 0.6rem; border-top: 1px solid rgb(255 255 255 / 0.05); }
  .gb__text :deep(td:first-child) { border-top: 0; background: rgb(105 240 174 / 0.06); }
  .gb__text :deep(td)::before { content: attr(data-label); font-size: 0.7rem; font-weight: 850; letter-spacing: 0.05em; text-transform: uppercase; opacity: 0.55; }
}
@media (prefers-reduced-motion: reduce) {
  .gb__block.rv, .gb__block.rv :deep(.gt-steps li) { opacity: 1; transform: none; transition: none; }
  .gb__facts li { animation: none; }
}
.gb__text :deep(strong) { font-weight: 800; color: color-mix(in oklab, #fff var(--tn, 100%), #0f172a); }
.gb__tips { list-style: none; display: grid; gap: 0.4rem; margin: 0.3rem 0 0; padding: 0; }
.gb__tips li { display: flex; gap: 0.5rem; align-items: flex-start; padding: 0.55rem 0.7rem; border-radius: 0.75rem; font-size: 0.9rem; line-height: 1.5; background: rgb(251 191 36 / 0.08); border-left: 3px solid #fbbf24; }
.gb__tips li :deep(.v-icon) { color: #fbbf24; margin-top: 0.15rem; flex: none; }
.gb__spoiler { display: grid; justify-items: center; gap: 0.5rem; padding: 1.5rem 1rem; border-radius: 1rem; text-align: center; background: rgb(248 113 113 / 0.07); border: 1px dashed rgb(248 113 113 / 0.4); }
.gb__spoiler p { margin: 0; opacity: 0.85; }
.gb__spoiler button { padding: 0.45rem 1rem; border-radius: 999px; font-weight: 800; font-size: 0.86rem; background: rgb(248 113 113 / 0.18); color: #fecaca; }
.gb__src { margin-top: 1rem; font-size: 0.84rem; }
.gb__src summary { cursor: pointer; font-weight: 750; opacity: 0.7; }
.gb__src a { display: block; margin: 0.35rem 0 0 0.9rem; color: #66c0f4; text-decoration: none; word-break: break-word; }
.gb__toc p { display: flex; justify-content: space-between; align-items: center; }
.gb__toc p b { font-size: 0.72rem; letter-spacing: 0; opacity: 0.9; color: #69f0ae; }
.gb__progress { display: block; height: 4px; margin: 0 0.2rem 0.45rem; border-radius: 999px; background: rgb(255 255 255 / 0.08); overflow: hidden; }
.gb__progress i { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, #69f0ae, #66c0f4); transition: width 0.35s ease; }
.gb__toc a { position: relative; transition: background 0.15s ease, color 0.15s ease; }
.gb__toc a[data-done="true"] { opacity: 0.62; }
.gb__toc a[data-done="true"] :deep(.v-icon) { color: #69f0ae; }
.gb__toc a[data-on="true"] { background: linear-gradient(90deg, rgb(105 240 174 / 0.18), rgb(105 240 174 / 0.04)); color: #b9f6d6; opacity: 1; }
.gb__toc a[data-on="true"]::before { content: ""; position: absolute; left: -0.85rem; top: 20%; bottom: 20%; width: 3px; border-radius: 0 3px 3px 0; background: #69f0ae; }
.gb__toc a[data-on="true"] :deep(.v-icon) { color: #69f0ae; }
.gb__step { margin: 0 0 0.35rem; font-size: 0.72rem; font-weight: 850; letter-spacing: 0.1em; text-transform: uppercase; opacity: 0.55; }
.gb__pager { display: grid; grid-template-columns: 1fr 1fr; gap: 0.9rem; }
.gb__pcard { display: flex; align-items: center; gap: 0.75rem; min-width: 0; padding: 0.9rem 1rem; border-radius: 1.1rem; border: 1px solid rgb(255 255 255 / 0.1); background: rgb(255 255 255 / 0.04); color: inherit; text-decoration: none; transition: transform 0.18s ease, border-color 0.18s ease, background 0.18s ease, box-shadow 0.18s ease; }
.gb__pcard:hover, .gb__pcard:focus-visible { transform: translateY(-3px); border-color: rgb(105 240 174 / 0.45); background: rgb(105 240 174 / 0.07); box-shadow: 0 16px 36px -22px rgb(105 240 174 / 0.8); }
.gb__pcard--next { justify-content: flex-end; text-align: right; }
.gb__pico { flex: none; display: grid; place-items: center; width: 46px; height: 46px; border-radius: 14px; background: linear-gradient(135deg, rgb(105 240 174 / 0.2), rgb(102 192 244 / 0.2)); color: #69f0ae; }
.gb__ptxt { display: grid; gap: 0.15rem; min-width: 0; }
.gb__ptxt small { font-size: 0.7rem; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.6; }
.gb__ptxt strong { font-size: 0.98rem; font-weight: 850; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gb__parrow { flex: none; opacity: 0.5; transition: transform 0.18s ease, opacity 0.18s ease; }
.gb__pcard--next:hover .gb__parrow { transform: translateX(3px); opacity: 1; }
.gb__pcard--prev:hover .gb__parrow { transform: translateX(-3px); opacity: 1; }
.gb__pdone { display: flex; align-items: center; justify-content: center; gap: 0.5rem; padding: 0.9rem 1rem; border-radius: 1.1rem; border: 1px dashed rgb(105 240 174 / 0.4); color: #b9f6d6; font-weight: 750; font-size: 0.9rem; text-align: center; }
.gb-page-enter-active, .gb-page-leave-active { transition: opacity 0.18s ease, transform 0.18s ease; }
.gb-page-enter-from { opacity: 0; transform: translateY(8px); }
.gb-page-leave-to { opacity: 0; transform: translateY(-6px); }
@media (prefers-reduced-motion: reduce) { .gb-page-enter-active, .gb-page-leave-active { transition: none; } }
.gb__lic { margin: 0.5rem 0 0 0.9rem; font-size: 0.76rem; opacity: 0.6; }
.gb__lic a { display: inline; margin: 0; color: inherit; }
@media (max-width: 860px) {
  .gb { grid-template-columns: minmax(0, 1fr); }
  .gb__side { position: sticky; top: 0; z-index: 3; max-height: none; overflow: visible; gap: 0.45rem; margin: 0 -0.25rem; padding: 0.5rem 0.25rem; backdrop-filter: blur(14px); background: rgb(11 15 25 / 0.86); border-bottom: 1px solid rgb(255 255 255 / 0.07); }
  .gb__mbar { position: relative; display: flex; align-items: center; gap: 0.35rem; }
  .gb__mbtn { flex: none; display: grid; place-items: center; width: 40px; height: 40px; border-radius: 12px; border: 1px solid rgb(255 255 255 / 0.12); background: rgb(255 255 255 / 0.05); color: inherit; transition: background 0.15s ease, opacity 0.15s ease; }
  .gb__mbtn:disabled { opacity: 0.3; }
  .gb__mbtn.on { border-color: rgb(105 240 174 / 0.55); color: #69f0ae; }
  .gb__mcur { flex: 1; min-width: 0; display: flex; align-items: center; gap: 0.45rem; height: 40px; padding: 0 0.7rem; border-radius: 12px; border: 1px solid rgb(105 240 174 / 0.35); background: rgb(105 240 174 / 0.08); color: inherit; font-weight: 800; font-size: 0.88rem; text-align: left; }
  .gb__mcur > :deep(.v-icon:first-child) { color: #69f0ae; }
  .gb__mcur span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .gb__mcur small { flex: none; font-size: 0.72rem; color: #69f0ae; }
  .gb__mchev { flex: none; transition: transform 0.2s ease; }
  .gb__side--menu .gb__mchev { transform: rotate(180deg); }
  .gb__mprog { position: absolute; left: 0; right: 0; bottom: -0.5rem; height: 2px; background: rgb(255 255 255 / 0.06); }
  .gb__mprog i { display: block; height: 100%; background: linear-gradient(90deg, #69f0ae, #66c0f4); transition: width 0.35s ease; }
  .gb__search { display: none; position: relative; }
  .gb__search--m { display: grid; }
  .gb__sbox kbd { display: none; }
  .gb__results { position: absolute; top: calc(100% + 0.35rem); left: 0; right: 0; z-index: 4; max-height: 60vh; overflow-y: auto; background: rgb(15 20 32 / 0.98); box-shadow: 0 20px 40px rgb(0 0 0 / 0.5); }
  .gb__toc { display: none; }
  .gb__side--menu .gb__toc { display: grid; position: absolute; top: calc(100% + 0.35rem); left: 0.25rem; right: 0.25rem; z-index: 4; max-height: 65vh; overflow-y: auto; background: rgb(15 20 32 / 0.98); box-shadow: 0 24px 48px rgb(0 0 0 / 0.55); animation: gb-drop 0.16s ease both; }
  .gb__side--menu .gb__toc a { padding: 0.6rem 0.55rem; }
  .gb__body { scroll-margin-top: 4.5rem; }
  .gb__pager { grid-template-columns: 1fr; }
  .gb__pcard--next { order: -1; }
}
:global(html.wide) .gb { grid-template-columns: minmax(0, 17rem) minmax(0, 1fr); }
</style>
