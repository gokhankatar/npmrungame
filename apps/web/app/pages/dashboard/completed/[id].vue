<script setup lang="ts">
/**
 * Bitirilen oyunun kişisel sayfası: nerede bitti, kaç saat sürdü, hikâye / yan içerik ne durumda, hangi başarımlar alındı.
 * Platformlar hikâye ve yan görev ilerlemesini vermez: yan içerik oranı, oynanan sürenin ortalamaya oranıdır ve öyle yazılır.
 */
import { getListGame } from "~/utils/games/listStore";
import store from "~/store/store";
import AchievementGauge from "~/components/panel/AchievementGauge.vue";
import PlatformHeroArt from "~/components/panel/PlatformHeroArt.vue";
import { displayRatios, evaluateCompletion, hoursLong } from "~/utils/games/completion";
import { getFinishedMs, getGameTimestampMs } from "~/utils/games/gameYear";
import { openGameDetail } from "~/utils/games/openGameDetail";
import { resolveGameCardImage } from "~/composables/data/handleData";
import { progressKey, useGameProgress, type ProgressSource } from "~/composables/games/useGameProgress";
import { useEarnedAchievements, type EarnedList } from "~/composables/games/useEarnedAchievements";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });

const route = useRoute();
const _store = store();
/** ?liste=yil: "Bu yıl bitirdiklerim"den gelindi */
const fromYear = computed(() => route.query.liste === "yil");
const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const L = (tr: string, e: string) => (en.value ? e : tr);
const { byId, load } = useGameProgress();
const { earned, linkedPlatforms } = useEarnedAchievements();

const PLATFORM: Record<ProgressSource["platform"], { label: string; icon: string; tint: string }> = {
  steam: { label: "Steam", icon: "mdi-steam", tint: "#66c0f4" },
  psn: { label: "PlayStation", icon: "mdi-sony-playstation", tint: "#3b9bff" },
  xbox: { label: "Xbox", icon: "mdi-microsoft-xbox", tint: "#52d44a" },
  epic: { label: "Epic Games", icon: "mdi-gamepad-variant-outline", tint: "#cbd5e1" },
  nintendo: { label: "Nintendo", icon: "mdi-nintendo-switch", tint: "#ff4d5e" },
  ubisoft: { label: "Ubisoft", icon: "mdi-ubisoft", tint: "#7aa2ff" },
};
const TIER: Record<string, string> = { platinum: "#dfe7f2", gold: "#ffd24a", silver: "#c3ccd8", bronze: "#d98f52" };
const FIRST_SHOWN = 24;
/** Oyuncuların yarısından çoğunda olan başarıma "nadir" denmez */
const RARE_MAX = 50;

const item = shallowRef<any | null>(null);
const missing = ref(false);
const key = computed(() => (item.value ? progressKey(item.value) : ""));
const loading = ref(false);
const progress = computed(() => byId.value[key.value] || null);

const picked = ref<ProgressSource["platform"] | null>(null);
const sources = computed(() => progress.value?.sources || []);
/** Seçilen platform; seçilmediyse oyunu listeye ekleyen platform, o da yoksa en çok oynanan */
const source = computed(
  () =>
    sources.value.find((s) => s.platform === picked.value) ||
    sources.value.find((s) => s.platform === item.value?.trackedPlatform) ||
    sources.value[0] ||
    null
);

async function loadProgress() {
  const g = item.value;
  if (!g) return;
  loading.value = true;
  const id = Number(key.value);
  // İlk sonuç gelince pencere dolar; bitiş başarımı arkadan eklenir
  const stop = watch(progress, (p) => p && item.value === g && (loading.value = false));
  await load([g], { declared: new Set(id > 0 ? [id] : []), finale: true });
  stop();
  if (item.value === g) loading.value = false;
}

watch(
  () => [_store.user?.uid, route.params.id, route.query.liste] as const,
  async ([uid, id]) => {
    if (!uid || !id) return;
    missing.value = false;
    const hit = await getListGame(uid, fromYear.value ? "target_2026_games" : "completed_games", String(id)).catch(() => null);
    if (route.params.id !== id) return;
    if (!hit) {
      missing.value = true;
      return;
    }
    item.value = { firestoreId: hit.id, ...hit.data() };
    picked.value = null;
    void loadProgress();
  },
  { immediate: true }
);
useSeoMeta({ title: () => `${item.value?.name || L("Bitirdiğim oyun", "Finished game")} | npmrungame`, robots: "noindex, nofollow" });

/* ---- başarımlar */
const list = ref<EarnedList | null>(null);
const listState = ref<"loading" | "ok" | "error">("loading");
const showAll = ref(false);
const sourceKey = computed(() => (source.value ? `${key.value}|${source.value.platform}|${source.value.appId || source.value.name}` : ""));

async function loadList() {
  const k = sourceKey.value;
  list.value = null;
  showAll.value = false;
  if (!k || !source.value) return;
  listState.value = "loading";
  try {
    const r = await earned(source.value);
    if (k !== sourceKey.value) return;
    list.value = r;
    listState.value = "ok";
  } catch {
    if (k === sourceKey.value) listState.value = "error";
  }
}
watch(sourceKey, loadList);

const shown = computed(() => (showAll.value ? list.value?.items : list.value?.items.slice(0, FIRST_SHOWN)) || []);
const ach = computed(() => (list.value?.total ? { got: list.value.got, total: list.value.total } : source.value?.ach || null));
const achPct = computed(() => (ach.value ? Math.round((ach.value.got / ach.value.total) * 100) : 0));
const rarest = computed(() => {
  const rows = (list.value?.items || []).filter((a) => a.rate != null && a.rate > 0 && a.rate <= RARE_MAX);
  return rows.length ? rows.reduce((m, a) => (a.rate! < m.rate! ? a : m)) : null;
});
/** İlk ve son başarımın günü: oyunla geçen dönem */
const span = computed(() => {
  const t = (list.value?.items || []).map((a) => a.at || 0).filter(Boolean);
  return t.length > 1 ? { from: Math.min(...t), to: Math.max(...t) } : null;
});

/** Ay ay: aynı ay alınan başarımlar tek başlık altında (tarihi bilinmeyenler sonda) */
const months = computed(() => {
  const out: { month: string; rows: typeof shown.value }[] = [];
  for (const a of shown.value) {
    const month = a.at ? new Date(a.at).toLocaleDateString(en.value ? "en-GB" : "tr-TR", { month: "long", year: "numeric" }) : "";
    const last = out[out.length - 1];
    if (last && last.month === month) last.rows.push(a);
    else out.push({ month, rows: [a] });
  }
  return out;
});

/* ---- oyun hiçbir platformda bulunamadıysa */
const linked = ref<Awaited<ReturnType<typeof linkedPlatforms>> | null>(null);
watch(
  () => !!progress.value && !loading.value && !source.value,
  async (none) => {
    if (none && !linked.value) linked.value = await linkedPlatforms();
  }
);
const platformHref = (p: string) => `/dashboard/platforms/${p === "psn" ? "playstation" : p}`;

/* ---- süre ve ilerleme */
const bars = computed(() => {
  const p = progress.value;
  const t = p?.ttb;
  if (!p || !t) return [];
  const minutes = source.value?.minutes ?? null;
  const r = displayRatios(evaluateCompletion({ minutes, ttb: t, kind: p.kind, declared: true }), t, minutes);
  if (!r) return [];
  const rows = [
    { key: "main", name: t.modes ? "Solo" : L("Ana hikâye", "Main story"), ref: t.main, ratio: r.main },
    { key: "extra", name: t.modes ? "Co-op" : L("Yan içerik", "Side content"), ref: t.extra, ratio: r.extra },
    { key: "full", name: t.modes ? L("Rekabetçi", "Versus") : L("Eksiksiz", "Completionist"), ref: t.full, ratio: r.full },
  ];
  return rows
    .filter((x) => x.ref)
    .map((x) => {
      // Oyun bitirildi listesinde: ana hikâye süreye bakılmadan tamamdır
      const finished = x.key === "main" && !t.modes;
      const pct = finished ? 100 : x.ratio == null ? null : Math.min(100, Math.round(x.ratio * 100));
      return { key: x.key, name: x.name, ref: x.ref!, pct, finished };
    });
});

const date = (ms: number | null | undefined) =>
  ms ? new Date(ms).toLocaleDateString(en.value ? "en-GB" : "tr-TR", { day: "numeric", month: "long", year: "numeric" }) : "";
const finale = computed(() => (progress.value?.finale?.done ? progress.value.finale : null));
/** Steam iç kodunu verir ("17_Ending"): oyuncunun gördüğü ad listeden gelir, bulunamazsa yazılmaz */
const finaleName = computed(() => {
  const n = finale.value?.name;
  if (!n) return "";
  return list.value?.items.find((a) => a.id === n)?.name || (/^\S*[_\d]\S*$/.test(n) ? "" : n);
});
/** Bitirme günü: önce bitiş başarımının anı, sonra kayıttaki tarih. Eski kayıtlarda yoktur, o zaman yalnızca eklenme günü yazılır */
const finishedAt = computed(() => finale.value?.at || (item.value?.completed_at ? getFinishedMs(item.value) : 0));
const addedAt = computed(() => (item.value ? getGameTimestampMs(item.value) : null));
const cover = computed(() => (item.value ? resolveGameCardImage(item.value) : ""));
const notes = computed<{ id: string; text: string; done?: boolean }[]>(() => (Array.isArray(item.value?.playNotes) ? item.value.playNotes : []));
const rateText = (r: number) => (en.value ? `${r < 10 ? r.toFixed(1) : Math.round(r)}%` : `%${r < 10 ? r.toFixed(1).replace(".", ",") : Math.round(r)}`);
</script>

<template>
  <div class="fg" :style="{ '--fg': source ? PLATFORM[source.platform].tint : 'var(--panel-accent)' }">
    <NuxtLink :to="fromYear ? '/dashboard/target-2026' : '/dashboard/completed'" class="fg__back">
      <v-icon icon="mdi-chevron-left" size="20" />
      {{ fromYear ? L("Bu yıl bitirdiklerim", "Finished this year") : L("Bitirdiğim oyunlar", "Completed games") }}
    </NuxtLink>

    <div v-if="missing" class="fg__note">
      <p>{{ L("Bu oyun listende bulunamadı, kaldırılmış olabilir.", "This game isn't on your list. It may have been removed.") }}</p>
    </div>
    <div v-else-if="!item" class="fg__skel fg__skel--hero" aria-busy="true"><span /></div>

    <template v-else>
      <header class="fg__hero k-dark">
        <PlatformHeroArt :game="item.name" :fallback="cover" :tint="source ? PLATFORM[source.platform].tint : undefined" />
        <img v-if="cover" :src="cover" alt="" class="fg__cover" />
        <div class="fg__head">
          <h1>{{ item.name }}</h1>
          <p v-if="finishedAt"><v-icon icon="mdi-flag-checkered" size="18" />{{ L(`${date(finishedAt)} tarihinde bitirdin`, `Finished on ${date(finishedAt)}`) }}</p>
          <p v-else-if="addedAt"><v-icon icon="mdi-playlist-check" size="18" />{{ L(`Listene ${date(addedAt)} tarihinde eklendi`, `Added to your list on ${date(addedAt)}`) }}</p>
          <p v-if="finaleName" class="fg__proof"><v-icon icon="mdi-check-decagram" size="18" />{{ L("Bitiş başarımı", "Ending achievement") }}: {{ finaleName }}</p>

          <div v-if="sources.length > 1" class="fg__tabs" role="group" aria-label="Platform">
            <button v-for="s in sources" :key="s.platform" type="button" :aria-pressed="s.platform === source?.platform" @click="picked = s.platform">
              <v-icon :icon="PLATFORM[s.platform].icon" size="18" />{{ PLATFORM[s.platform].label }}
            </button>
          </div>
          <div class="fg__actions">
            <button type="button" class="fg__btn" @click="openGameDetail(item)">{{ L("Oyun detayı", "Game details") }}</button>
          </div>
        </div>

        <div v-if="source" class="fg__strip">
          <dl class="fg__stats">
            <div class="fg__time">
              <dt>{{ L("Oynama süren", "Your playtime") }}</dt>
              <dd>{{ source.minutes ? hoursLong(source.minutes / 60, en) : L("Bilinmiyor", "Unknown") }}</dd>
            </div>
            <div>
              <dt>{{ L("Oynadığın platform", "Played on") }}</dt>
              <dd><v-icon :icon="PLATFORM[source.platform].icon" size="22" />{{ PLATFORM[source.platform].label }}</dd>
            </div>
          </dl>
          <AchievementGauge v-if="ach" large :pct="achPct" :done="ach.got" :total="ach.total" :color="PLATFORM[source.platform].tint" />
        </div>
      </header>

      <div v-if="loading" class="fg__skel" aria-busy="true"><span /><span /></div>

      <div v-else-if="!progress" class="fg__note">
        <p>{{ L("Oynama bilgilerin şu an alınamadı.", "Your play data couldn't be loaded right now.") }}</p>
        <button type="button" class="fg__btn" @click="loadProgress">{{ L("Tekrar dene", "Try again") }}</button>
      </div>

      <section v-else-if="!source" class="fg__none">
        <div class="fg__nonetext">
          <h2>{{ L("Bu oyunu nerede oynadın?", "Where did you play this?") }}</h2>
          <p>
            {{
              L(
                "Bağlı platformlarında bu oyunu göremedik. Oynadığın platformu seçip bağlarsan süren ve başarımların burada görünür. Zaten bağlıysa oturumunun süresi dolmuş olabilir.",
                "We couldn't see this game on your linked platforms. Pick the one you played on and link it to see your playtime and achievements here. If it's already linked, its session may have expired."
              )
            }}
          </p>
        </div>
        <ul class="fg__plats">
          <li v-for="(x, p) in PLATFORM" :key="p" :style="{ '--c': x.tint }">
            <NuxtLink :to="platformHref(p)">
              <v-icon :icon="x.icon" size="30" />
              <strong>{{ x.label }}</strong>
              <small v-if="linked" :class="{ on: linked[p] }">{{ linked[p] ? L("Bağlı", "Linked") : L("Bağla", "Link") }}</small>
            </NuxtLink>
          </li>
        </ul>
        <div v-if="bars.length" class="fg__avgs">
          <h2>{{ L("Oyuncular ortalama ne kadar sürede bitiriyor?", "How long does it take most players?") }}</h2>
          <dl>
            <div v-for="b in bars" :key="b.key"><dt>{{ b.name }}</dt><dd>{{ hoursLong(b.ref, en) }}</dd></div>
          </dl>
        </div>
      </section>

      <div v-else class="fg__cols" :class="{ 'fg__cols--one': !bars.length && !rarest }">
        <aside v-if="bars.length || rarest" class="fg__side">
          <section v-if="bars.length">
            <h2>{{ L("İlerlemen", "Your progress") }}</h2>
            <div v-for="b in bars" :key="b.key" class="fg__bar" :data-full="b.pct === 100 || undefined">
              <div>
                <span>{{ b.name }}</span>
                <strong v-if="b.finished"><v-icon icon="mdi-check-circle" size="17" />{{ L("Bitti", "Finished") }}</strong>
                <strong v-else-if="b.pct != null">{{ rateText(b.pct) }}</strong>
              </div>
              <i><b :style="{ width: `${b.pct || 0}%` }" /></i>
              <small>{{ L("Oyuncu ortalaması", "Player average") }} {{ hoursLong(b.ref, en) }}</small>
            </div>
            <p class="fg__hint">
              {{
                L(
                  "Platformlar yan görev ilerlemesini paylaşmıyor. Yüzdeler, oynadığın sürenin oyuncu ortalamasına oranı.",
                  "Platforms don't share side quest progress. Percentages compare your playtime with the player average."
                )
              }}
            </p>
          </section>

          <section v-if="rarest">
            <h2>{{ L("En nadir başarımın", "Your rarest achievement") }}</h2>
            <div class="fg__rarest">
              <img v-if="rarest.icon" :src="rarest.icon" alt="" referrerpolicy="no-referrer" />
              <div>
                <strong>{{ rarest.name }}</strong>
                <p>{{ L(`Oyuncuların yalnızca ${rateText(rarest.rate!)} kadarı almış`, `Only ${rateText(rarest.rate!)} of players have it`) }}</p>
              </div>
            </div>
          </section>
        </aside>

        <section class="fg__main">
          <div class="fg__mainhead">
            <h2>{{ L("Aldığın başarımlar", "Achievements you earned") }}</h2>
            <p v-if="span" class="fg__hint">{{ L("İlki", "First") }} {{ date(span.from) }}, {{ L("sonuncusu", "latest") }} {{ date(span.to) }}</p>
          </div>

          <div v-if="listState === 'loading'" class="fg__skel" aria-busy="true"><span /><span /><span /></div>
          <div v-else-if="listState === 'error'" class="fg__note">
            <p>{{ L("Başarımlar şu an alınamadı.", "Achievements couldn't be loaded right now.") }}</p>
            <button type="button" class="fg__btn" @click="loadList">{{ L("Tekrar dene", "Try again") }}</button>
          </div>
          <p v-else-if="!shown.length" class="fg__note">
            {{
              ach?.got
                ? L("Bu platform başarımların ayrıntısını vermiyor.", "This platform doesn't share achievement details.")
                : L("Bu oyunda alınmış başarım görünmüyor.", "No earned achievements show up for this game.")
            }}
          </p>
          <template v-else>
            <div v-for="d in months" :key="d.month" class="fg__day">
              <h3>{{ d.month || L("Tarihi bilinmeyenler", "Unknown date") }}</h3>
              <ul>
                <v-tooltip v-for="a in d.rows" :key="a.id" location="top" max-width="340" open-on-click>
                  <template #activator="{ props: tip }">
                    <li v-bind="tip" tabindex="0" :style="a.tier ? { '--tier': TIER[a.tier] } : undefined">
                      <img v-if="a.icon" :src="a.icon" alt="" loading="lazy" referrerpolicy="no-referrer" />
                      <span v-else class="fg__noicon"><v-icon icon="mdi-trophy-outline" size="24" /></span>
                      <div>
                        <strong><v-icon v-if="a.tier" icon="mdi-trophy" size="15" class="fg__tier" />{{ a.name }}</strong>
                        <p v-if="a.desc">{{ a.desc }}</p>
                        <small>
                          <span v-if="a.at">{{ date(a.at) }}</span>
                          <span v-if="a.rate != null"><v-icon icon="mdi-account-group" size="13" /> {{ rateText(a.rate) }}</span>
                        </small>
                      </div>
                    </li>
                  </template>
                  <strong>{{ a.name }}</strong>
                  <p v-if="a.desc">{{ a.desc }}</p>
                  <p v-if="a.rate != null">{{ L(`Oyuncuların ${rateText(a.rate)} kadarı almış`, `${rateText(a.rate)} of players have it`) }}</p>
                </v-tooltip>
              </ul>
            </div>
          </template>
          <div class="fg__actions">
            <button v-if="list && !showAll && list.items.length > FIRST_SHOWN" type="button" class="fg__btn" @click="showAll = true">
              {{ L(`${list.items.length} başarımın hepsini göster`, `Show all ${list.items.length}`) }}
            </button>
            <NuxtLink v-if="list?.href && list.total > list.got" :to="list.href" class="fg__btn">
              {{ L(`Kalan ${list.total - list.got} başarıma bak`, `See the ${list.total - list.got} left`) }}
            </NuxtLink>
          </div>
        </section>
      </div>

      <section v-if="notes.length" class="fg__notes">
        <h2>{{ L("Platin Defter notların", "Your platinum notes") }}</h2>
        <ul>
          <li v-for="n in notes" :key="n.id"><v-icon :icon="n.done ? 'mdi-check-circle' : 'mdi-circle-outline'" size="18" />{{ n.text }}</li>
        </ul>
      </section>
    </template>
  </div>
</template>

<style scoped>
.fg { max-width: 1320px; margin: 0 auto; padding: 1.25rem 1.5rem 4rem; color: var(--panel-text); }
.fg :is(h1, h2, h3, p, ul, dl, dd) { margin: 0; padding: 0; }
.fg ul { list-style: none; }
.fg h2 { font-size: 1.2rem; font-weight: 800; }
.fg__back { display: inline-flex; align-items: center; gap: 0.2rem; min-height: 40px; margin-bottom: 0.6rem; color: var(--panel-muted); font-size: 0.9rem; font-weight: 650; text-decoration: none; }
.fg__back:hover { color: var(--panel-text); }

.fg__hero { position: relative; isolation: isolate; display: grid; grid-template-columns: 210px minmax(0, 1fr); gap: 0 2rem; align-items: end; min-height: 440px; padding: 2rem; overflow: hidden; border-radius: 24px; background: #0a101c; color: #f1f5f9; }
.fg__cover { position: relative; z-index: 1; width: 100%; aspect-ratio: 2 / 3; border-radius: 14px; object-fit: cover; box-shadow: 0 24px 50px rgb(0 0 0 / 0.55); }
.fg__head { position: relative; z-index: 1; display: grid; gap: 0.5rem; justify-items: start; }
.fg__head h1 { font-size: clamp(1.8rem, 1.2rem + 2.6vw, 3.4rem); font-weight: 850; line-height: 1.08; letter-spacing: -0.02em; text-wrap: balance; }
.fg__head > p { display: flex; align-items: center; gap: 0.5rem; color: #dbe4f0; font-size: 1rem; font-weight: 600; }
.fg__head > .fg__proof { color: #69f0ae; }
.fg__tabs, .fg__actions { display: flex; flex-wrap: wrap; gap: 0.55rem; margin-top: 0.6rem; }
.fg__tabs button, .fg__btn { display: inline-flex; align-items: center; justify-content: center; gap: 0.45rem; min-height: 44px; padding: 0 1.15rem; border: 1px solid color-mix(in srgb, currentcolor 24%, transparent); border-radius: 12px; color: inherit; font-size: 0.9rem; font-weight: 700; text-decoration: none; transition: background 0.18s ease; }
.fg__tabs button[aria-pressed="true"] { border-color: var(--fg); background: color-mix(in srgb, var(--fg) 24%, transparent); }
.fg__btn:hover, .fg__tabs button:hover { background: color-mix(in srgb, currentcolor 10%, transparent); }
.fg :is(button, a, li):focus-visible { outline: 2px solid var(--panel-accent); outline-offset: 2px; }

.fg__strip { position: relative; z-index: 1; grid-column: 1 / -1; display: flex; align-items: end; justify-content: space-between; gap: 1.5rem; margin-top: 1.8rem; }
.fg__stats { display: flex; flex-wrap: wrap; align-items: end; gap: 1rem 3.2rem; }
.fg__stats dt { color: #b6c3d6; font-size: 0.85rem; font-weight: 600; }
.fg__stats dd { display: flex; align-items: center; gap: 0.5rem; margin-top: 0.2rem; font-size: 1.5rem; font-weight: 800; line-height: 1.2; font-variant-numeric: tabular-nums; }
.fg__time dd { color: var(--fg); font-size: clamp(2.2rem, 1.6rem + 2vw, 3.2rem); font-weight: 900; line-height: 1; }

.fg__cols { display: grid; grid-template-columns: minmax(0, 330px) minmax(0, 1fr); gap: 3rem; align-items: start; margin-top: 2.4rem; }
.fg__cols--one { grid-template-columns: minmax(0, 1fr); }
.fg__side { position: sticky; top: calc(var(--panel-appbar-h, 3.65rem) + 1.2rem); display: grid; gap: 2.2rem; }
.fg__bar { margin-top: 1.15rem; }
.fg__bar > div { display: flex; justify-content: space-between; gap: 1rem; font-weight: 700; }
.fg__bar strong { display: inline-flex; align-items: center; gap: 0.3rem; font-variant-numeric: tabular-nums; }
.fg__bar i { display: block; height: 10px; margin: 0.45rem 0 0.35rem; overflow: hidden; border-radius: 99px; background: color-mix(in srgb, var(--panel-muted) 22%, transparent); }
.fg__bar i b { display: block; height: 100%; border-radius: inherit; background: var(--fg); }
.fg__bar[data-full] i b { background: var(--panel-accent); }
.fg__bar small, .fg__hint { color: var(--panel-muted); font-size: 0.82rem; line-height: 1.55; }
.fg__side .fg__hint { margin-top: 1.1rem; }
.fg__rarest { display: flex; align-items: center; gap: 1rem; margin-top: 0.9rem; }
.fg__rarest img { width: 72px; height: 72px; border-radius: 14px; object-fit: cover; }
.fg__rarest p { margin-top: 0.2rem; color: var(--panel-muted); font-size: 0.86rem; line-height: 1.45; }

.fg__mainhead { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0.3rem 1rem; }
.fg__day { margin-top: 1.5rem; }
.fg__day h3 { margin-bottom: 0.7rem; color: var(--panel-muted); font-size: 0.9rem; font-weight: 700; }
.fg__day ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(290px, 1fr)); gap: 0.75rem; }
.fg__day li { display: flex; gap: 0.9rem; padding: 0.85rem; border-radius: 14px; background: var(--panel-card); box-shadow: var(--panel-card-shadow); }
.fg__day li > div { min-width: 0; align-self: center; }
.fg__day li :is(strong, p) { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fg__day :is(img, .fg__noicon) { flex-shrink: 0; width: 58px; height: 58px; border-radius: 11px; object-fit: cover; }
.fg__noicon { display: grid; place-items: center; background: var(--panel-soft); color: var(--panel-muted); }
.fg__day strong { font-size: 0.95rem; line-height: 1.3; }
.fg__tier { margin-right: 0.35rem; color: var(--tier); }
.fg__day li p { margin-top: 0.15rem; color: var(--panel-muted); font-size: 0.83rem; line-height: 1.45; }
.fg__day small { display: flex; flex-wrap: wrap; gap: 0 0.7rem; margin-top: 0.25rem; color: var(--panel-muted); font-size: 0.77rem; }
.fg__main .fg__actions { margin-top: 1.5rem; }

.fg__none { margin-top: 2.4rem; }
.fg__nonetext p { max-width: 68ch; margin-top: 0.5rem; color: var(--panel-muted); line-height: 1.6; }
.fg__plats { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 0.8rem; margin-top: 1.4rem !important; }
.fg__plats a { display: grid; height: 100%; align-content: center; justify-items: center; gap: 0.35rem; padding: 1.5rem 0.6rem 1.25rem; border-radius: 16px; background: color-mix(in srgb, var(--c) 9%, var(--panel-card)); color: inherit; text-align: center; text-decoration: none; transition: background 0.18s ease; }
.fg__plats a:hover { background: color-mix(in srgb, var(--c) 20%, var(--panel-card)); }
.fg__plats .v-icon { color: color-mix(in srgb, var(--c) 78%, var(--panel-text)); }
.fg__plats strong { margin-top: 0.3rem; font-size: 0.95rem; }
.fg__plats small { color: var(--panel-muted); font-size: 0.82rem; font-weight: 650; }
.fg__plats small.on { color: var(--panel-accent); }
.fg__avgs { margin-top: 2.4rem; }
.fg__avgs dl { display: flex; flex-wrap: wrap; gap: 1rem 3.2rem; margin-top: 0.9rem; }
.fg__avgs dt { color: var(--panel-muted); font-size: 0.88rem; font-weight: 600; }
.fg__avgs dd { margin-top: 0.15rem; font-size: 1.6rem; font-weight: 850; font-variant-numeric: tabular-nums; }

.fg__notes { margin-top: 2.6rem; }
.fg__notes li { display: flex; gap: 0.6rem; margin-top: 0.7rem; line-height: 1.5; }
.fg__note { margin-top: 1.5rem !important; padding: 1.4rem !important; border-radius: 16px; background: var(--panel-card); line-height: 1.6; }
.fg__note p { max-width: 65ch; margin-bottom: 1rem; }
.fg__skel { margin-top: 1.5rem; }
.fg__skel span { display: block; height: 76px; margin-bottom: 0.75rem; border-radius: 14px; background: var(--panel-card); animation: fg-pulse 1.3s ease-in-out infinite alternate; }
.fg__skel--hero span { height: 440px; border-radius: 24px; }
@keyframes fg-pulse { to { opacity: 0.45; } }

@media (max-width: 960px) {
  .fg__cols { grid-template-columns: minmax(0, 1fr); gap: 2.2rem; }
  .fg__side { position: static; }
  .fg__plats { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.6rem; }
  .fg__plats a { padding-inline: 0.25rem; }
  .fg__plats strong { font-size: 0.86rem; }
}
@media (max-width: 640px) {
  .fg { padding: 0.75rem 1rem 3rem; }
  .fg__hero { grid-template-columns: 104px minmax(0, 1fr); gap: 0 1rem; min-height: 0; padding: 6rem 1.1rem 1.3rem; border-radius: 20px; }
  .fg__head h1 { font-size: 1.45rem; }
  .fg__head > p { align-items: flex-start; font-size: 0.85rem; }
  .fg__strip { margin-top: 1.3rem; }
  .fg__stats { gap: 0.9rem; }
  .fg__stats dd { font-size: 1.15rem; }
  .fg__time { flex-basis: 100%; }
  .fg__time dd { font-size: 2.3rem; }
  .fg__day ul { grid-template-columns: minmax(0, 1fr); }
}
@media (prefers-reduced-motion: reduce) { .fg__skel span { animation: none; } }
</style>
