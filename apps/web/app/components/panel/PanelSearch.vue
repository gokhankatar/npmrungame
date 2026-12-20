<script setup lang="ts">
import type { PanelNavItem } from "~/utils/panel/panelNav";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useAppTheme } from "~/composables/ui/useAppTheme";
import { useQuickAccess } from "~/composables/panel/useQuickAccess";
import { useFriendInbox } from "~/composables/social/useFriendInbox";
import { openGameDetail, resolveGameDetailId } from "~/utils/games/openGameDetail";
import store from "~/store/store";
import PanelUserAvatar from "~/components/panel/PanelUserAvatar.vue";

/** Panel araması: sayfalar, arkadaşlar, oyunlar (⌘K / Ctrl K) */
const props = defineProps<{
  /** Yetkiye göre süzülmüş menü (layout'tan gelir) */
  navItems: PanelNavItem[];
}>();
const open = defineModel<boolean>("open", { default: false });

type RecentGame = {
  id: number | string;
  name: string;
  cover_image: string | null;
  released: string | null;
};
type Row = {
  key: string;
  title: string;
  sub?: string;
  icon?: string;
  image?: string | null;
  avatar?: string | null;
  isFriend?: boolean;
  to?: string;
  /** Başlıkta geçmeyen eş anlamlılar */
  words?: string;
  run?: () => void;
  /** Oyun satırı: "son aradıkların"dan yeniden açmak için yeterli bilgi */
  game?: RecentGame;
};
type Section = { key: string; title: string; rows: Row[] };

const { tx, locale } = useAppLocale();
const { theme, setTheme } = useAppTheme();
const quickAccess = useQuickAccess();
const { friends } = useFriendInbox();

const en = computed(() => locale.value === "en");
const query = ref("");
const active = ref(0);
const inputEl = ref<HTMLInputElement | null>(null);
const listEl = ref<HTMLElement | null>(null);

/** Türkçe harf / büyük-küçük farkı aramayı bozmasın: "ısı" = "isi", "Ş" = "s" */
function norm(v: string) {
  return v
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ı/g, "i")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const navSections = computed<Section[]>(() => {
  const toRow = (i: PanelNavItem, group?: string): Row => ({
    key: `nav:${i.to}`,
    title: tx(i.titleKey),
    sub: group,
    icon: i.icon,
    to: i.to,
    words: i.title,
  });
  const main: Row[] = [];
  const groups: Section[] = [];
  for (const item of props.navItems) {
    if (item.children?.length) {
      const title = tx(item.titleKey);
      groups.push({
        key: item.titleKey,
        title,
        rows: item.children.map((c) => toRow(c, title)),
      });
    } else if (item.to) main.push(toRow(item));
  }
  main.push({
    key: "nav:account",
    title: en.value ? "Account & settings" : "Hesap ve ayarlar",
    icon: "mdi-account-cog-outline",
    to: "/dashboard/account",
    words: "ayarlar settings profil avatar oyuncu kartı player card şifre hesabım gizlilik privacy bildirim geniş görünüm wide platform bağla link",
  });
  const steam = groups.find((g) => g.key === "panel.nav.platforms");
  steam?.rows.push(
    {
      key: "nav:steam-ach",
      title: en.value ? "Steam achievements" : "Steam başarımları",
      sub: steam.title,
      icon: "mdi-trophy-variant-outline",
      to: "/dashboard/platforms/steam/achievements",
    },
    {
      key: "nav:steam-insights",
      title: en.value ? "Steam insights" : "Steam istatistikleri",
      sub: steam.title,
      icon: "mdi-chart-box-outline",
      to: "/dashboard/platforms/steam/insights",
      words: "analiz stats",
    }
  );
  return [
    { key: "main", title: en.value ? "Pages" : "Sayfalar", rows: main },
    ...groups,
  ];
});

const siteSection = computed<Section>(() => {
  const e = en.value;
  const title = "Site";
  const p = (to: string, t: string, icon: string, words = ""): Row => ({
    key: `site:${to}`,
    title: t,
    sub: title,
    icon,
    to,
    words,
  });
  return {
    key: "site",
    title,
    rows: [
      p("/", e ? "Home" : tt("Anasayfa"), "mdi-home-outline", "ana sayfa"),
      p("/kesfet/akis", e ? "Community feed" : tt("Topluluk akışı"), "mdi-rss", "keşfet paylaşım"),
      p("/en-cok-oynananlar", e ? "Most played" : tt("En çok oynananlar"), "mdi-fire", "popüler trend"),
      p("/rehber", e ? "Guide" : tt("Rehber"), "mdi-book-open-outline", "yardım help"),
      p("/rehber/siralama-algoritmasi", e ? "How ranking works" : tt("Sıralama nasıl hesaplanıyor?"), "mdi-help-circle-outline", "puan algoritma score"),
      p("/rehber/steam-gizlilik", e ? "Steam privacy settings" : tt("Steam gizlilik ayarı"), "mdi-steam", "rehber guide"),
      p("/indir", e ? "Windows app" : tt("Windows uygulaması"), "mdi-microsoft-windows", "indir masaüstü download desktop"),
      p("/iletisim", e ? "Contact" : tt("İletişim"), "mdi-email-outline"),
      p("/hakkimizda", e ? "About" : tt("Hakkımızda"), "mdi-information-outline"),
      p("/gizlilik", e ? "Privacy policy" : tt("Gizlilik politikası"), "mdi-lock-outline", "kvkk"),
      p("/kullanim-kosullari", e ? "Terms of use" : tt("Kullanım koşulları"), "mdi-file-document-outline"),
      p("/cerez-politikasi", e ? "Cookie policy" : tt("Çerez politikası"), "mdi-cookie-outline"),
    ],
  };
});

const actionSection = computed<Section>(() => {
  const dark = theme.value === "dark";
  return {
    key: "actions",
    title: en.value ? "Actions" : "İşlemler",
    rows: [
      {
        key: "act:theme",
        title: dark
          ? en.value ? "Switch to light theme" : "Açık temaya geç"
          : en.value ? "Switch to dark theme" : "Koyu temaya geç",
        icon: dark ? "mdi-weather-sunny" : "mdi-weather-night",
        words: "tema theme karanlık aydınlık dark light",
        run: () => setTheme(dark ? "light" : "dark"),
      },
    ],
  };
});

const friendRows = computed<Row[]>(() =>
  friends.value.map((f) => ({
    key: `friend:${f.otherUid}`,
    title: f.otherName,
    sub: en.value ? "Friend" : "Arkadaş",
    avatar: f.otherPhoto,
    isFriend: true,
    to: `/oyuncu/${f.otherUid}`,
  }))
);

/* ---- Son aradıkların (yalnızca bu tarayıcıda, hesaba özel) ---- */
type Recent = { key: string; game?: RecentGame };
const RECENT_LIMIT = 5;
const _store = store();
const recentKey = computed(
  () => `npmrungame.search.recent.v1.${_store.user?.uid || "misafir"}`
);
const recents = ref<Recent[]>([]);

function loadRecents() {
  try {
    const raw = JSON.parse(localStorage.getItem(recentKey.value) || "[]");
    recents.value = (Array.isArray(raw) ? raw : [])
      .filter((r) => typeof r?.key === "string")
      .slice(0, RECENT_LIMIT);
  } catch {
    recents.value = [];
  }
}
function saveRecents(list: Recent[]) {
  recents.value = list;
  try {
    if (list.length) localStorage.setItem(recentKey.value, JSON.stringify(list));
    else localStorage.removeItem(recentKey.value);
  } catch {
    /* depolama kapalıysa bu oturumda yine görünür */
  }
}
function remember(row: Row) {
  const key = row.key.replace(/^recent:/, "");
  if (key.startsWith("act:")) return;
  saveRecents(
    [{ key, game: row.game }, ...recents.value.filter((r) => r.key !== key)].slice(
      0,
      RECENT_LIMIT
    )
  );
}

function gameRow(g: RecentGame): Row {
  return {
    key: `game:${g.id}`,
    title: g.name,
    sub: String(g.released || "").slice(0, 4) || (en.value ? "Game" : "Oyun"),
    icon: "mdi-gamepad-variant-outline",
    image: g.cover_image,
    to: `/game-detail/${g.id}`,
    run: () => void openGameDetail(g),
    game: g,
  };
}

/** Sayfa ve arkadaşlar güncel listeden çözülür: yetki kalktıysa / arkadaşlık bittiyse görünmez */
const recentRows = computed<Row[]>(() => {
  const known = new Map(
    [
      ...navSections.value.flatMap((s) => s.rows),
      ...siteSection.value.rows,
      ...friendRows.value,
    ].map((r) => [r.key, r] as const)
  );
  return recents.value.flatMap((r) => {
    const row = r.game?.id && r.game.name ? gameRow(r.game) : known.get(r.key);
    return row ? [{ ...row, key: `recent:${r.key}` }] : [];
  });
});

/** 0 = eşleşmedi; başlığın başı > kelime başı > başlık içi > eş anlamlı / grup */
function score(row: Row, q: string) {
  const title = norm(row.title);
  const hay = `${title} ${norm(row.sub || "")} ${norm(row.words || "")}`;
  if (!q.split(" ").every((t) => hay.includes(t))) return 0;
  if (title.startsWith(q)) return 4;
  if (` ${title}`.includes(` ${q}`)) return 3;
  if (title.includes(q)) return 2;
  return 1;
}
function pick(rows: Row[], q: string) {
  return rows
    .map((row) => ({ row, s: score(row, q) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.row);
}

/* ---- Oyunlar (sunucu araması) ---- */
const games = ref<any[]>([]);
const gamesLoading = ref(false);
let gameTimer: ReturnType<typeof setTimeout> | null = null;
let gameSeq = 0;
/** Silip yeniden yazınca aynı arama tekrar gitmesin */
const gameCache = new Map<string, any[]>();

watch([query, open], () => {
  active.value = 0;
  if (gameTimer) clearTimeout(gameTimer);
  const seq = ++gameSeq;
  const q = query.value.trim();
  if (!open.value || q.length < 3) {
    games.value = [];
    gamesLoading.value = false;
    return;
  }
  const known = gameCache.get(q.toLowerCase());
  if (known) {
    games.value = known;
    gamesLoading.value = false;
    return;
  }
  gamesLoading.value = true;
  gameTimer = setTimeout(async () => {
    let found: any[] = [];
    try {
      const res = await $fetch<{ results?: any[] }>("/api/search-games", {
        query: { search: q, page: 1 },
      });
      found = (res?.results || [])
        .filter((g) => g?.name && resolveGameDetailId(g) != null)
        .slice(0, 6);
      gameCache.set(q.toLowerCase(), found);
    } catch {
      /* oyun araması düşse de sayfalar aranabilir */
    }
    if (seq !== gameSeq) return;
    games.value = found;
    gamesLoading.value = false;
  }, 400);
});

const gameRows = computed<Row[]>(() =>
  games.value.map((g) =>
    gameRow({
      id: resolveGameDetailId(g)!,
      name: g.name,
      cover_image: g.cover_image || g.background_image || null,
      released: g.released || null,
    })
  )
);

const sections = computed<Section[]>(() => {
  const q = norm(query.value);
  const t = (tr: string, e: string) => (en.value ? e : tr);
  let out: Section[];
  if (!query.value.trim()) {
    const often = quickAccess.items.value
      .filter((i) => i.visits > 0 && !recents.value.some((r) => r.key === `nav:${i.to}`))
      .slice(0, 4)
      .map<Row>((i) => ({
        key: `often:${i.to}`,
        title: tx(i.titleKey),
        sub: i.groupKey ? tx(i.groupKey) : undefined,
        icon: i.icon,
        to: i.to,
      }));
    out = [
      { key: "recent", title: t("Son aradıkların", "Recent searches"), rows: recentRows.value },
      { key: "often", title: t("Sık kullandıkların", "Frequently used"), rows: often },
      ...navSections.value.map((s) => ({
        ...s,
        // Başlık zaten grup adı; satırda tekrar yazma
        rows: s.rows.map((r) => ({ ...r, sub: undefined })),
      })),
      actionSection.value,
      { ...siteSection.value, rows: siteSection.value.rows.map((r) => ({ ...r, sub: undefined })) },
    ];
  } else {
    const pages = q
      ? pick(
          [
            ...navSections.value.flatMap((s) => s.rows),
            ...actionSection.value.rows,
            ...siteSection.value.rows,
          ],
          q
        )
      : [];
    out = [
      { key: "pages", title: t("Sayfalar", "Pages"), rows: pages.slice(0, 8) },
      {
        key: "friends",
        title: t("Arkadaşlar", "Friends"),
        rows: q ? pick(friendRows.value, q).slice(0, 5) : [],
      },
      { key: "games", title: t("Oyunlar", "Games"), rows: gameRows.value },
    ];
  }
  return out.filter((s) => s.rows.length);
});

const flat = computed(() => sections.value.flatMap((s) => s.rows));
const indexOf = computed(
  () => new Map(flat.value.map((r, i) => [r.key, i] as const))
);

watch(flat, (rows) => {
  if (active.value >= rows.length) active.value = Math.max(0, rows.length - 1);
});

function go(row?: Row) {
  if (!row) return;
  // Menüden gezinme değil, aranıp bulunanlar (ve yeniden açılan son aramalar) saklanır
  if (query.value.trim() || row.key.startsWith("recent:")) remember(row);
  open.value = false;
  if (row.run) row.run();
  else if (row.to) void navigateTo(row.to);
}

function onRowClick(ev: MouseEvent, row: Row) {
  // Yeni sekmede açma (⌘/Ctrl/Shift + tık) tarayıcıya kalsın
  if (row.to && (ev.metaKey || ev.ctrlKey || ev.shiftKey)) {
    if (query.value.trim()) remember(row);
    return;
  }
  ev.preventDefault();
  go(row);
}

function move(step: number) {
  const n = flat.value.length;
  if (!n) return;
  active.value = (active.value + step + n) % n;
  nextTick(() =>
    listEl.value
      ?.querySelector(`#psearch-opt-${active.value}`)
      ?.scrollIntoView({ block: "nearest" })
  );
}

function onKey(ev: KeyboardEvent) {
  if (ev.isComposing) return;
  if (ev.key === "ArrowDown") move(1);
  else if (ev.key === "ArrowUp") move(-1);
  else if (ev.key === "Enter") go(flat.value[active.value]);
  else if (ev.key === "Escape") open.value = false;
  else if (ev.key === "Tab") move(ev.shiftKey ? -1 : 1);
  else return;
  ev.preventDefault();
}

/* ---- Kısayol: Mac'te ⌘K, diğerlerinde Ctrl K ---- */
function onShortcut(ev: KeyboardEvent) {
  if (ev.code !== "KeyK" && ev.key.toLowerCase() !== "k") return;
  if (ev.altKey || ev.shiftKey) return;
  const mac = /mac|iphone|ipad/i.test(navigator.platform);
  if (mac ? !ev.metaKey || ev.ctrlKey : !ev.ctrlKey || ev.metaKey) return;
  ev.preventDefault();
  if (!ev.repeat) open.value = !open.value;
}

let returnFocus: HTMLElement | null = null;
watch(open, async (isOpen) => {
  if (!import.meta.client) return;
  document.documentElement.style.overflow = isOpen ? "hidden" : "";
  if (isOpen) {
    returnFocus = document.activeElement as HTMLElement | null;
    query.value = "";
    loadRecents();
    await nextTick();
    inputEl.value?.focus();
  } else {
    returnFocus?.focus?.({ preventScroll: true });
    returnFocus = null;
  }
});

onMounted(() => window.addEventListener("keydown", onShortcut));
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onShortcut);
  document.documentElement.style.overflow = "";
  if (gameTimer) clearTimeout(gameTimer);
  gameSeq++;
});
</script>

<template>
  <Transition name="psearch">
    <div v-if="open" class="psearch" @mousedown.self="open = false">
      <div
        class="psearch__box"
        role="dialog"
        aria-modal="true"
        :aria-label="en ? 'Search' : 'Arama'"
        @keydown="onKey"
      >
        <div class="psearch__top">
          <v-icon icon="mdi-magnify" size="22" class="psearch__lens" />
          <input
            ref="inputEl"
            v-model="query"
            type="text"
            class="psearch__input"
            role="combobox"
            aria-expanded="true"
            aria-controls="psearch-list"
            :aria-activedescendant="flat.length ? `psearch-opt-${active}` : undefined"
            :aria-label="en ? 'Search' : 'Ara'"
            :placeholder="en ? 'Search pages, games, friends…' : 'Sayfa, oyun, arkadaş ara…'"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            enterkeyhint="go"
            maxlength="80"
          />
          <v-progress-circular
            v-if="gamesLoading"
            indeterminate
            size="18"
            width="2"
            class="psearch__spin"
          />
          <button
            type="button"
            class="psearch__close"
            :aria-label="en ? 'Close' : 'Kapat'"
            @click="open = false"
          >
            <span class="psearch__esc">Esc</span>
            <v-icon icon="mdi-close" size="20" class="psearch__x" />
          </button>
        </div>

        <div id="psearch-list" ref="listEl" class="psearch__list" role="listbox">
          <div
            v-for="s in sections"
            :key="s.key"
            class="psearch__section"
            role="group"
            :aria-label="s.title"
          >
            <div class="psearch__head">
              <span aria-hidden="true">{{ s.title }}</span>
              <button
                v-if="s.key === 'recent'"
                type="button"
                class="psearch__clear"
                @click="saveRecents([]); inputEl?.focus()"
                @keydown.enter.stop
              >
                {{ en ? "Clear" : "Temizle" }}
              </button>
            </div>
            <a
              v-for="row in s.rows"
              :id="`psearch-opt-${indexOf.get(row.key)}`"
              :key="row.key"
              :href="row.to || '#'"
              class="psearch__row"
              :class="{ 'psearch__row--on': indexOf.get(row.key) === active }"
              role="option"
              tabindex="-1"
              :aria-selected="indexOf.get(row.key) === active"
              @mousemove="active = indexOf.get(row.key) ?? 0"
              @click="onRowClick($event, row)"
            >
              <PanelUserAvatar
                v-if="row.isFriend"
                :src="row.avatar"
                :name="row.title"
                :size="34"
              />
              <img
                v-else-if="row.image"
                :src="row.image"
                alt=""
                loading="lazy"
                class="psearch__cover"
              />
              <span v-else class="psearch__icon">
                <v-icon :icon="row.icon" size="19" />
              </span>
              <span class="psearch__title">{{ row.title }}</span>
              <span v-if="row.sub" class="psearch__sub">{{ row.sub }}</span>
              <v-icon icon="mdi-arrow-right" size="16" class="psearch__go" />
            </a>
          </div>

          <p v-if="!flat.length" class="psearch__empty" role="status">
            <template v-if="gamesLoading">{{ en ? "Searching…" : "Aranıyor…" }}</template>
            <template v-else>
              {{ en ? `No results for “${query.trim()}”.` : `“${query.trim()}” için sonuç yok.` }}
            </template>
          </p>
        </div>

        <div class="psearch__foot" aria-hidden="true">
          <span><kbd>↑</kbd><kbd>↓</kbd> {{ en ? "move" : "gez" }}</span>
          <span><kbd>↵</kbd> {{ en ? "open" : "aç" }}</span>
          <span><kbd>Esc</kbd> {{ en ? "close" : "kapat" }}</span>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.psearch {
  position: fixed;
  inset: 0;
  z-index: 90;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 11vh 1rem 1rem;
  background: color-mix(in srgb, rgb(3 6 12 / 0.62) var(--dk), rgb(255 255 255 / 0.62));
  backdrop-filter: blur(5px);
  -webkit-backdrop-filter: blur(5px);
}

.psearch__box {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 40rem;
  max-height: min(34rem, 76vh);
  overflow: hidden;
  border: 1px solid var(--panel-card-border);
  border-radius: 1.1rem;
  background: var(--panel-card);
  color: var(--panel-text);
  box-shadow: 0 30px 80px rgb(0 0 0 / calc(0.5 * var(--sh)));
}

.psearch__top {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  padding: 0.35rem 0.8rem 0.35rem 1.1rem;
  border-bottom: 1px solid var(--panel-border);
}

.psearch__lens,
.psearch__spin {
  flex-shrink: 0;
  color: var(--panel-accent);
}

.psearch__input {
  flex: 1;
  min-width: 0;
  height: 3.1rem;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--panel-text);
  /* 16px altı iOS'ta odaklanınca sayfayı yakınlaştırır */
  font-size: 1.05rem;
  font-weight: 600;
}

.psearch__input::placeholder {
  color: var(--panel-muted);
  opacity: 0.85;
  font-weight: 500;
}

.psearch__close {
  flex-shrink: 0;
  border: 0;
  background: transparent;
  color: var(--panel-muted);
  cursor: pointer;
}

.psearch__x {
  display: none;
}

.psearch__esc,
.psearch__foot kbd {
  display: inline-block;
  min-width: 1.35rem;
  padding: 0.12rem 0.4rem;
  border: 1px solid var(--panel-border);
  border-radius: 0.4rem;
  background: var(--panel-soft);
  font-family: inherit;
  font-size: 0.7rem;
  font-weight: 700;
  text-align: center;
}

.psearch__list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0.4rem 0.5rem 0.7rem;
}

.psearch__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.75rem 0.65rem 0.35rem;
  color: var(--panel-muted);
  font-size: 0.74rem;
  font-weight: 700;
}

.psearch__clear {
  border: 0;
  background: transparent;
  color: var(--panel-muted);
  font: inherit;
  cursor: pointer;
}

.psearch__clear:hover,
.psearch__clear:focus-visible {
  color: var(--panel-accent);
}

.psearch__row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-height: 2.9rem;
  padding: 0.3rem 0.65rem;
  border-radius: 0.75rem;
  color: var(--panel-text);
  text-decoration: none;
  cursor: pointer;
  scroll-margin: 2.4rem 0;
}

.psearch__row--on {
  background: color-mix(in srgb, var(--panel-accent) 13%, transparent);
}

.psearch__icon {
  display: grid;
  flex-shrink: 0;
  place-items: center;
  width: 2.125rem;
  height: 2.125rem;
  border-radius: 0.6rem;
  background: var(--panel-soft);
  color: var(--panel-muted);
}

.psearch__row--on .psearch__icon {
  background: var(--panel-icon-bg);
  color: var(--panel-accent);
}

.psearch__cover {
  flex-shrink: 0;
  width: 2.125rem;
  height: 2.75rem;
  border-radius: 0.4rem;
  background: var(--panel-soft);
  object-fit: cover;
}

.psearch__title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-size: 0.92rem;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.psearch__sub {
  flex-shrink: 0;
  max-width: 40%;
  overflow: hidden;
  color: var(--panel-muted);
  font-size: 0.76rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.psearch__go {
  flex-shrink: 0;
  color: var(--panel-accent);
  opacity: 0;
}

.psearch__row--on .psearch__go {
  opacity: 1;
}

.psearch__empty {
  margin: 0;
  padding: 2.5rem 1rem;
  color: var(--panel-muted);
  font-size: 0.9rem;
  text-align: center;
  overflow-wrap: anywhere;
}

.psearch__foot {
  display: flex;
  gap: 1.1rem;
  padding: 0.6rem 1.1rem;
  border-top: 1px solid var(--panel-border);
  color: var(--panel-muted);
  font-size: 0.74rem;
}

.psearch__foot kbd {
  margin-right: 0.2rem;
}

.psearch-enter-active,
.psearch-leave-active {
  transition: opacity 0.14s ease;
}

/* Kapanırken altındaki menüye yapılan tıklamayı yutmasın */
.psearch-leave-active {
  pointer-events: none;
}

.psearch-enter-active .psearch__box {
  transition: transform 0.16s ease-out;
}

.psearch-enter-from,
.psearch-leave-to {
  opacity: 0;
}

.psearch-enter-from .psearch__box {
  transform: translateY(-8px) scale(0.985);
}

@media (prefers-reduced-motion: reduce) {
  .psearch-enter-active .psearch__box {
    transition: none;
  }
}

/* Telefonda tam ekran; klavye ipuçları yerine kapat düğmesi */
@media (max-width: 640px) {
  .psearch {
    padding: 0;
  }

  .psearch__box {
    max-width: none;
    height: 100dvh;
    max-height: none;
    border: 0;
    border-radius: 0;
    padding-top: env(safe-area-inset-top);
  }

  .psearch__foot,
  .psearch__esc {
    display: none;
  }

  .psearch__x {
    display: inline-flex;
  }

  .psearch__close {
    width: 2.5rem;
    height: 2.5rem;
  }
}
</style>
