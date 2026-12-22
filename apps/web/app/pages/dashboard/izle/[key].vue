<script setup lang="ts">
/**
 * Film / dizi detay sayfası (Ne izlesem → Ayrıntı). Veri kendi sunucumuzdan; oyuncu ve fragman ilk açılışta bir kez TMDB'den alınıp saklanır.
 * "Arkadaşına öner": seçilen arkadaşa bağlantılı hazır mesaj sohbetten gider.
 */
import { GENRE_NAME, posterUrl, TMDB_IMG, type WatchCard, type WatchMark, type WatchTitle } from "~/utils/watch/watchFit";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });

const route = useRoute();
const key = computed(() => String(route.params.key || ""));
const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const L = (t: string, e: string) => (en.value ? e : t);

const { $auth } = useNuxtApp() as any;
const { waitForAuth } = useAuthReady();
async function authed<T>(url: string, body?: Record<string, unknown>): Promise<T> {
  await waitForAuth();
  const token = await $auth?.currentUser?.getIdToken?.();
  return (await $fetch(url, { method: body ? "POST" : "GET", body, headers: { Authorization: `Bearer ${token || ""}` }, retry: 0 })) as T;
}

const data = ref<WatchTitle | null>(null);
const loading = ref(true);
const failed = ref<"" | "missing" | "error">("");
const playing = ref(false);

async function load() {
  loading.value = true;
  failed.value = "";
  playing.value = false;
  try {
    data.value = await authed<WatchTitle>(`/api/watch-fit/title/${encodeURIComponent(key.value)}`);
  } catch (e: any) {
    data.value = null;
    failed.value = e?.statusCode === 404 || e?.statusCode === 400 ? "missing" : "error";
  } finally {
    loading.value = false;
  }
}
watch(key, () => {
  void load();
  if (import.meta.client) window.scrollTo({ top: 0 });
}, { immediate: true });

const c = computed(() => data.value?.card || null);
const title = (x: WatchCard) => (en.value ? x.titleEn || x.title : x.title);
const overview = computed(() => (c.value ? (en.value ? c.value.overviewEn || c.value.overview : c.value.overview || c.value.overviewEn) : ""));
useSeoMeta({ title: () => `${c.value ? title(c.value) : L("Film / dizi", "Title")} | npmrungame`, robots: "noindex, nofollow" });

const provById = computed(() => new Map((data.value?.providers || []).map((p) => [p.id, p])));
const fmtVotes = (n: number) => (n >= 1000 ? `${Math.round(n / 100) / 10}${L(" bin", "k")}` : String(n));
const fmtTime = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h} ${L("sa", "h")}${m ? ` ${m} ${L("dk", "m")}` : ""}` : `${m} ${L("dk", "m")}`;
};
const meta = (x: WatchCard) => {
  const out = [x.kind === "film" ? L("Film", "Film") : L("Dizi", "Series")];
  if (x.year) out.push(String(x.year));
  if (x.kind === "film" && x.runtime) out.push(fmtTime(x.runtime));
  if (x.kind === "series" && x.seasons) out.push(L(`${x.seasons} sezon`, `${x.seasons} season${x.seasons > 1 ? "s" : ""}`));
  return out.join(" · ");
};
const countries = computed(() => {
  const list = data.value?.country || [];
  try {
    const dn = new Intl.DisplayNames([en.value ? "en" : "tr"], { type: "region" });
    return list.map((x) => dn.of(x) || x).join(", ");
  } catch {
    return list.join(", ");
  }
});
const genre = (g: keyof typeof GENRE_NAME) => GENRE_NAME[g]?.[en.value ? 1 : 0] || g;
/** Oyuncular: ilk 12 kişi ızgarada, gerisi "Tüm oyuncular" ile */
const CAST_FIRST = 12;
const showAllCast = ref(false);
const castShown = computed(() => (showAllCast.value ? data.value?.cast || [] : (data.value?.cast || []).slice(0, CAST_FIRST)));
const STATUS: Record<string, [string, string]> = {
  Released: ["Yayında", "Released"],
  Ended: ["Final yaptı", "Ended"],
  "Returning Series": ["Devam ediyor", "Returning"],
  Canceled: ["İptal edildi", "Canceled"],
  "In Production": ["Yapım aşamasında", "In production"],
  "Post Production": ["Post prodüksiyonda", "Post production"],
  Planned: ["Planlanıyor", "Planned"],
};
const statusLabel = computed(() => {
  const s = data.value?.status || "";
  const m = STATUS[s];
  return m ? L(m[0], m[1]) : s;
});
/** Süre / sezon satırı: filmde dakika, dizide sezon ve bölüm süresi */
const lengthLabel = computed(() => {
  const x = c.value;
  if (!x) return "";
  if (x.kind === "film") return x.runtime ? L(`${Math.floor(x.runtime / 60)} sa ${x.runtime % 60} dk`, `${Math.floor(x.runtime / 60)}h ${x.runtime % 60}m`) : "";
  const parts = [];
  if (x.seasons) parts.push(L(`${x.seasons} sezon`, `${x.seasons} season${x.seasons > 1 ? "s" : ""}`));
  if (x.runtime) parts.push(L(`bölüm ~${x.runtime} dk`, `~${x.runtime} min/ep`));
  return parts.join(" · ");
});

const ROLE = computed<Record<string, string>>(() => ({ director: L("Yönetmen", "Director"), writer: L("Senarist", "Writer"), creator: L("Yaratıcı", "Creator") }));
const photo = (p: string | null) => (p ? `${TMDB_IMG}w185${p}` : null);
const initials = (n: string) => n.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

/* ---- işaretler ---- */
const marking = ref(false);
async function mark(m: WatchMark | null) {
  if (!c.value || marking.value) return;
  const prev = c.value.mark;
  c.value.mark = m;
  marking.value = true;
  try {
    await authed("/api/watch-fit/mark", { key: c.value.key, mark: m });
  } catch {
    c.value.mark = prev;
  } finally {
    marking.value = false;
  }
}
const toggle = (m: WatchMark) => mark(c.value?.mark === m ? null : m);

/* ---- arkadaşına öner ---- */
const { friends, refresh: refreshFriends } = useFriendInbox();
const accepted = computed(() => friends.value.filter((f) => f.status === "accepted"));
const shareOpen = ref(false);
const picked = ref<string[]>([]);
const note = ref("");
const sending = ref(false);
const sent = ref<string[]>([]);
const shareErr = ref("");
function openShare() {
  picked.value = [];
  note.value = "";
  sent.value = [];
  shareErr.value = "";
  shareOpen.value = true;
  void refreshFriends?.();
}
const pick = (uid: string) => {
  picked.value = picked.value.includes(uid) ? picked.value.filter((x) => x !== uid) : [...picked.value, uid].slice(0, 10);
};
const link = computed(() => (import.meta.client && c.value ? `${window.location.origin}/dashboard/izle/${c.value.key}` : ""));
const message = computed(() => {
  const x = c.value;
  if (!x) return "";
  const kind = x.kind === "film" ? L("film", "film") : L("dizi", "series");
  const lines = [
    `🎬 ${L(`Sana bir ${kind} önerim var`, `A ${kind} I think you'll like`)}: ${title(x)}${x.year ? ` (${x.year})` : ""}`,
    [x.rating ? `⭐ ${x.rating.toFixed(1)}` : "", x.genres.slice(0, 3).map(genre).join(", ")].filter(Boolean).join(" · "),
  ];
  if (note.value.trim()) lines.push(`💬 ${note.value.trim()}`);
  lines.push(link.value);
  return lines.filter(Boolean).join("\n");
});
async function sendShare() {
  if (!picked.value.length || sending.value) return;
  sending.value = true;
  shareErr.value = "";
  const text = message.value;
  for (const uid of picked.value.filter((u) => !sent.value.includes(u))) {
    try {
      await authed(`/api/chat/${encodeURIComponent(uid)}/messages`, { id: crypto.randomUUID(), text });
      sent.value = [...sent.value, uid];
    } catch {
      shareErr.value = L("Bazı mesajlar gönderilemedi, tekrar dene.", "Some messages could not be sent, try again.");
    }
  }
  sending.value = false;
  if (!shareErr.value) setTimeout(() => (shareOpen.value = false), 900);
}
</script>

<template>
  <div class="wt">
    <NuxtLink to="/dashboard/ne-izlesem" class="wt__back"><v-icon icon="mdi-arrow-left" size="18" />{{ L("Ne izlesem", "What to watch") }}</NuxtLink>

    <!-- iskelet -->
    <div v-if="loading" class="wt__skel" aria-busy="true">
      <div class="sk sk--hero"><div class="sk__poster" /><div class="sk__lines"><i style="width: 55%" /><i style="width: 35%" /><i style="width: 80%" /><i style="width: 70%" /></div></div>
      <div class="sk__row"><div v-for="n in 8" :key="n" class="sk__cast" /></div>
    </div>

    <div v-else-if="failed" class="wt__fail">
      <v-icon :icon="failed === 'missing' ? 'mdi-movie-off-outline' : 'mdi-wifi-off'" size="40" />
      <p>{{ failed === "missing" ? L("Bu yapımı kataloğumuzda bulamadık.", "We couldn't find this title.") : L("Sayfa yüklenemedi.", "Could not load the page.") }}</p>
      <button v-if="failed === 'error'" type="button" class="wt__btn" @click="load">{{ L("Tekrar dene", "Try again") }}</button>
    </div>

    <template v-else-if="c && data">
      <!-- hero -->
      <section class="wt__hero k-dark">
        <div class="wt__art" :style="c.backdrop ? { backgroundImage: `url(${TMDB_IMG}w1280${c.backdrop})` } : {}" />
        <div class="wt__heroIn">
          <img v-if="c.poster" class="wt__poster" :src="posterUrl(c.poster, 'w500')!" :alt="title(c)" />
          <div class="wt__info">
            <p class="wt__kind"><v-icon :icon="c.kind === 'film' ? 'mdi-movie-open-outline' : 'mdi-television-classic'" size="16" />{{ c.kind === "film" ? L("Film", "Film") : L("Dizi", "Series") }}</p>
            <h1>{{ title(c) }}</h1>
            <p v-if="c.orig && c.orig !== title(c)" class="wt__orig">{{ c.orig }}</p>
            <p v-if="data.tagline" class="wt__tag">“{{ data.tagline }}”</p>
            <div class="wt__facts">
              <span v-if="c.rating" class="wt__rating"><v-icon icon="mdi-star" size="18" /><b>{{ c.rating.toFixed(1) }}</b><small>{{ fmtVotes(c.votes) }} {{ L("oy", "votes") }}</small></span>
              <span>{{ meta(c) }}</span>
              <span v-if="countries">{{ countries }}</span>
            </div>
            <p class="wt__genres"><span v-for="g in c.genres" :key="g">{{ genre(g) }}</span></p>
            <p class="wt__ov">{{ overview || L("Bu yapımın Türkçe konusu henüz hazır değil.", "No synopsis yet.") }}</p>
            <div v-if="c.providers.some((p) => provById.has(p))" class="wt__prov">
              <small>{{ L("Türkiye'de izle", "Watch in Türkiye") }}</small>
              <span v-for="id in c.providers.filter((p) => provById.has(p)).slice(0, 8)" :key="id" class="wt__provItem" :title="provById.get(id)!.name">
                <img :src="`${TMDB_IMG}w92${provById.get(id)!.logo}`" :alt="provById.get(id)!.name" />
              </span>
            </div>
            <div class="wt__acts">
              <button type="button" class="wt__btn wt__btn--main" :class="{ on: c.mark === 'list' }" :disabled="marking" @click="toggle('list')">
                <v-icon :icon="c.mark === 'list' ? 'mdi-bookmark-check' : 'mdi-bookmark-plus-outline'" size="20" />{{ c.mark === "list" ? L("Listende", "On your list") : L("Listeme ekle", "Add to my list") }}
              </button>
              <button v-if="data.trailer" type="button" class="wt__btn" @click="playing = true; $nextTick(() => ($refs.trailer as HTMLElement | undefined)?.scrollIntoView({ behavior: 'smooth', block: 'center' }))">
                <v-icon icon="mdi-play-circle-outline" size="20" />{{ L("Fragman", "Trailer") }}
              </button>
              <button type="button" class="wt__btn" @click="openShare"><v-icon icon="mdi-send-outline" size="19" />{{ L("Arkadaşına öner", "Recommend to a friend") }}</button>
              <span class="wt__icons">
                <button type="button" :class="{ on: c.mark === 'like' }" :disabled="marking" :title="L('İzledim, beğendim', 'Seen it, loved it')" :aria-label="L('İzledim, beğendim', 'Seen it, loved it')" @click="toggle('like')"><v-icon icon="mdi-thumb-up-outline" size="19" /></button>
                <button type="button" :class="{ on: c.mark === 'dislike' }" :disabled="marking" :title="L('İzledim, beğenmedim', 'Seen it, not for me')" :aria-label="L('İzledim, beğenmedim', 'Seen it, not for me')" @click="toggle('dislike')"><v-icon icon="mdi-thumb-down-outline" size="19" /></button>
                <button type="button" :class="{ on: c.mark === 'skip' }" :disabled="marking" :title="L('İlgilenmiyorum', 'Not interested')" :aria-label="L('İlgilenmiyorum', 'Not interested')" @click="toggle('skip')"><v-icon icon="mdi-eye-off-outline" size="19" /></button>
              </span>
            </div>
          </div>
        </div>
      </section>

      <!-- fragman -->
      <section v-if="data.trailer" ref="trailer" class="wt__sec">
        <h2><v-icon icon="mdi-youtube" size="22" />{{ L("Fragman", "Trailer") }}</h2>
        <div class="wt__media">
        <div class="wt__video">
          <iframe
            v-if="playing"
            :src="`https://www.youtube-nocookie.com/embed/${data.trailer.key}?autoplay=1&rel=0`"
            :title="data.trailer.name || L('Fragman', 'Trailer')"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowfullscreen
          />
          <button v-else type="button" class="wt__videoCover" :aria-label="L('Fragmanı oynat', 'Play trailer')" @click="playing = true">
            <img :src="c.backdrop ? `${TMDB_IMG}w1280${c.backdrop}` : `https://i.ytimg.com/vi/${data.trailer.key}/hqdefault.jpg`" alt="" loading="lazy" />
            <span class="wt__play"><v-icon icon="mdi-play" size="40" /></span>
            <em>{{ data.trailer.name }}</em>
          </button>
        </div>
        <!-- künye: fragmanın yanında yapımın özeti -->
        <aside class="wt__card" :aria-label="L('Künye', 'Details')">
          <h3>{{ L("Künye", "Details") }}</h3>
          <dl>
            <template v-for="p in data.crew.slice(0, 4)" :key="p.name + p.role">
              <dt>{{ ROLE[p.role] || p.role }}</dt>
              <dd>{{ p.name }}</dd>
            </template>
            <template v-if="c.year">
              <dt>{{ L("Yıl", "Year") }}</dt>
              <dd>{{ c.year }}</dd>
            </template>
            <template v-if="lengthLabel">
              <dt>{{ c.kind === "film" ? L("Süre", "Runtime") : L("Sezon", "Seasons") }}</dt>
              <dd>{{ lengthLabel }}</dd>
            </template>
            <template v-if="statusLabel">
              <dt>{{ L("Durum", "Status") }}</dt>
              <dd>{{ statusLabel }}</dd>
            </template>
            <template v-if="countries">
              <dt>{{ L("Ülke", "Country") }}</dt>
              <dd>{{ countries }}</dd>
            </template>
          </dl>
          <div v-if="c.rating" class="wt__score">
            <div class="wt__scoreTop">
              <v-icon icon="mdi-star" size="20" />
              <b>{{ c.rating.toFixed(1) }}</b><small>/ 10 · {{ fmtVotes(c.votes) }} {{ L("oy", "votes") }}</small>
            </div>
            <span class="wt__scoreBar"><i :style="{ width: `${Math.min(100, c.rating * 10)}%` }" /></span>
          </div>
          <div v-if="c.providers.some((p) => provById.has(p))" class="wt__cardProv">
            <small>{{ L("Türkiye'de izle", "Watch in Türkiye") }}</small>
            <div>
              <img v-for="id in c.providers.filter((p) => provById.has(p)).slice(0, 6)" :key="id" :src="`${TMDB_IMG}w92${provById.get(id)!.logo}`" :alt="provById.get(id)!.name" :title="provById.get(id)!.name" />
            </div>
          </div>
        </aside>
        </div>
      </section>

      <!-- ekip + oyuncular -->
      <section v-if="data.crew.length || data.cast.length" class="wt__sec">
        <h2><v-icon icon="mdi-account-group-outline" size="22" />{{ L("Oyuncular ve ekip", "Cast & crew") }}</h2>
        <div v-if="data.crew.length && !data.trailer" class="wt__crew">
          <span v-for="p in data.crew" :key="p.name + p.role"><b>{{ p.name }}</b><small>{{ ROLE[p.role] || p.role }}</small></span>
        </div>
        <div class="wt__cast">
          <div v-for="p in castShown" :key="p.name" class="wt__person">
            <img v-if="photo(p.photo)" :src="photo(p.photo)!" :alt="p.name" loading="lazy" />
            <span v-else class="wt__noPhoto">{{ initials(p.name) }}</span>
            <b>{{ p.name }}</b>
            <small v-if="p.role">{{ p.role }}</small>
          </div>
        </div>
        <button v-if="data.cast.length > CAST_FIRST" type="button" class="wt__castMore" @click="showAllCast = !showAllCast">
          <v-icon :icon="showAllCast ? 'mdi-chevron-up' : 'mdi-chevron-down'" size="18" />
          {{ showAllCast ? L("Daha az göster", "Show less") : L(`Tüm oyuncular (${data.cast.length})`, `Full cast (${data.cast.length})`) }}
        </button>
      </section>

      <!-- benzerleri -->
      <section v-if="data.similar.length" class="wt__sec">
        <h2><v-icon icon="mdi-movie-search-outline" size="22" />{{ L("Bunu sevenler şunları da izledi", "If you like this") }}</h2>
        <div class="wt__similar">
          <NuxtLink v-for="s in data.similar" :key="s.key" :to="`/dashboard/izle/${s.key}`" class="wt__sim" :title="title(s)">
            <span class="wt__simPoster">
              <img v-if="s.poster" :src="posterUrl(s.poster, 'w342')!" :alt="title(s)" loading="lazy" />
              <span v-if="s.rating" class="wt__simRate"><v-icon icon="mdi-star" size="12" />{{ s.rating.toFixed(1) }}</span>
              <span v-if="s.mark === 'list'" class="wt__simMark"><v-icon icon="mdi-bookmark" size="14" /></span>
            </span>
            <b>{{ title(s) }}</b>
            <small>{{ meta(s) }}</small>
          </NuxtLink>
        </div>
      </section>

      <footer class="wt__credit">{{ L("Film verisi: TMDB · Platform bilgisi: JustWatch", "Data: TMDB · Streaming: JustWatch") }}</footer>
    </template>

    <!-- arkadaşına öner -->
    <v-dialog v-model="shareOpen" max-width="520" scrollable>
      <div v-if="c" class="wt__share">
        <header>
          <h3><v-icon icon="mdi-send-outline" size="20" />{{ L("Arkadaşına öner", "Recommend to a friend") }}</h3>
          <button type="button" class="wt__x" :aria-label="L('Kapat', 'Close')" @click="shareOpen = false"><v-icon icon="mdi-close" size="20" /></button>
        </header>
        <p v-if="!accepted.length" class="wt__empty">{{ L("Henüz arkadaşın yok. Sosyal bölümünden arkadaş ekleyebilirsin.", "No friends yet. Add some from the Social section.") }}</p>
        <div v-else class="wt__friends">
          <button v-for="f in accepted" :key="f.otherUid" type="button" :class="{ on: picked.includes(f.otherUid), done: sent.includes(f.otherUid) }" @click="pick(f.otherUid)">
            <img v-if="f.otherPhoto" :src="f.otherPhoto" alt="" referrerpolicy="no-referrer" />
            <span v-else class="wt__noPhoto wt__noPhoto--sm">{{ initials(f.otherName || "?") }}</span>
            <b>{{ f.otherName }}</b>
            <v-icon v-if="sent.includes(f.otherUid)" icon="mdi-check-circle" size="18" class="wt__ok" />
            <v-icon v-else-if="picked.includes(f.otherUid)" icon="mdi-checkbox-marked-circle" size="18" class="wt__ok" />
          </button>
        </div>
        <label v-if="accepted.length" class="wt__note">
          <span>{{ L("Bir not ekle (isteğe bağlı)", "Add a note (optional)") }}</span>
          <textarea v-model="note" rows="2" maxlength="200" :placeholder="L('Bunu kesin izlemelisin kanka!', 'You have to watch this!')" />
        </label>
        <div v-if="accepted.length" class="wt__preview">
          <small>{{ L("Gidecek mesaj", "Message preview") }}</small>
          <pre>{{ message }}</pre>
        </div>
        <p v-if="shareErr" class="wt__err">{{ shareErr }}</p>
        <button v-if="accepted.length" type="button" class="wt__btn wt__btn--main wt__send" :disabled="!picked.length || sending" @click="sendShare">
          <v-progress-circular v-if="sending" indeterminate size="18" width="2" />
          <v-icon v-else icon="mdi-send" size="18" />
          {{ sent.length && sent.length >= picked.length ? L("Gönderildi", "Sent") : picked.length > 1 ? L(`${picked.length} arkadaşına gönder`, `Send to ${picked.length} friends`) : L("Gönder", "Send") }}
        </button>
      </div>
    </v-dialog>
  </div>
</template>

<style scoped>
.wt { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1.6rem; padding-bottom: 2rem; }
.wt__back { justify-self: start; display: inline-flex; align-items: center; gap: 0.35rem; font-size: 0.85rem; font-weight: 700; opacity: 0.75; text-decoration: none; color: inherit; }
.wt__back:hover { opacity: 1; }

.wt__hero { position: relative; isolation: isolate; overflow: hidden; border-radius: 1.6rem; background: #0b0710; color: #fff; }
.wt__art { position: absolute; inset: 0; z-index: -2; background: #140c18 center 25% / cover no-repeat; transform: scale(1.03); }
.wt__hero::before { content: ""; position: absolute; inset: 0; z-index: -1; background: linear-gradient(90deg, rgb(8 5 10 / 0.97) 0%, rgb(8 5 10 / 0.88) 38%, rgb(8 5 10 / 0.45) 75%, rgb(8 5 10 / 0.3)), linear-gradient(0deg, rgb(8 5 10 / 0.9), transparent 45%); }
.wt__heroIn { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: clamp(1.2rem, 3vw, 2.6rem); align-items: end; padding: clamp(1.4rem, 4vw, 3rem); min-height: clamp(24rem, 42vw, 32rem); }
.wt__poster { width: clamp(10rem, 17vw, 15rem); aspect-ratio: 2 / 3; object-fit: cover; border-radius: 1.1rem; box-shadow: 0 30px 60px -20px #000, 0 0 0 1px rgb(255 255 255 / 0.14); }
.wt__info { display: grid; gap: 0.7rem; min-width: 0; max-width: 46rem; }
.wt__kind { display: inline-flex; align-items: center; gap: 0.35rem; margin: 0; font-size: 0.75rem; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase; color: #fbbf24; }
.wt__info h1 { margin: 0; font-size: clamp(1.9rem, 1.2rem + 2.6vw, 3.4rem); font-weight: 900; line-height: 1.05; text-wrap: balance; }
.wt__orig { margin: -0.3rem 0 0; font-size: 0.95rem; opacity: 0.6; }
.wt__tag { margin: 0; font-style: italic; font-size: 1.02rem; opacity: 0.85; }
.wt__facts { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1rem; font-size: 0.9rem; opacity: 0.9; }
.wt__rating { display: inline-flex; align-items: baseline; gap: 0.3rem; padding: 0.3rem 0.7rem; border-radius: 999px; background: rgb(251 191 36 / 0.16); border: 1px solid rgb(251 191 36 / 0.35); }
.wt__rating .v-icon { color: #fbbf24; align-self: center; }
.wt__rating b { font-size: 1.05rem; }
.wt__rating small { font-size: 0.75rem; opacity: 0.7; }
.wt__genres { display: flex; flex-wrap: wrap; gap: 0.4rem; margin: 0; }
.wt__genres span { padding: 0.25rem 0.7rem; border-radius: 999px; font-size: 0.78rem; font-weight: 700; background: rgb(255 255 255 / 0.1); border: 1px solid rgb(255 255 255 / 0.12); }
.wt__ov { margin: 0; font-size: 1rem; line-height: 1.7; opacity: 0.92; }
.wt__prov { display: flex; align-items: center; flex-wrap: wrap; gap: 0.45rem; }
.wt__prov small { font-size: 0.78rem; font-weight: 700; opacity: 0.7; margin-right: 0.2rem; }
.wt__provItem img { width: 38px; height: 38px; border-radius: 10px; box-shadow: 0 6px 16px -8px #000; }
.wt__acts { display: flex; flex-wrap: wrap; align-items: center; gap: 0.55rem; margin-top: 0.4rem; }
.wt__btn { display: inline-flex; align-items: center; gap: 0.45rem; height: 44px; padding: 0 1.1rem; border-radius: 999px; font-weight: 800; font-size: 0.9rem; color: inherit; background: rgb(255 255 255 / 0.1); border: 1px solid rgb(255 255 255 / 0.16); backdrop-filter: blur(6px); transition: background 0.15s, transform 0.15s; }
.wt__btn:hover:not(:disabled) { background: rgb(255 255 255 / 0.18); transform: translateY(-1px); }
.wt__btn--main { background: #fbbf24; border-color: #fbbf24; color: #1c1300; box-shadow: 0 10px 26px -12px rgb(251 191 36 / 0.8); }
.wt__btn--main:hover:not(:disabled) { background: #fcd34d; }
.wt__btn--main.on { background: rgb(251 191 36 / 0.15); color: #fbbf24; }
.wt__btn:disabled { opacity: 0.6; }
.wt__icons { display: inline-flex; gap: 0.3rem; padding: 0.25rem; border-radius: 999px; background: rgb(255 255 255 / 0.08); border: 1px solid rgb(255 255 255 / 0.12); }
.wt__icons button { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 999px; color: inherit; transition: background 0.15s; }
.wt__icons button:hover { background: rgb(255 255 255 / 0.14); }
.wt__icons button.on { background: #fbbf24; color: #1c1300; }

.wt__sec { display: grid; gap: 1rem; min-width: 0; }
.wt__sec h2 { display: flex; align-items: center; gap: 0.5rem; margin: 0; font-size: 1.2rem; font-weight: 800; }
.wt__sec h2 .v-icon { color: #fbbf24; }
.wt__media { display: grid; grid-template-columns: minmax(0, 1fr) minmax(16rem, 21rem); gap: 1.2rem; align-items: stretch; }
.wt__card { display: grid; align-content: start; gap: 1rem; padding: 1.2rem 1.3rem; border-radius: 1.2rem; border: 1px solid rgb(148 163 184 / 0.16); background: linear-gradient(160deg, rgb(251 191 36 / 0.07), transparent 45%), rgb(var(--v-theme-surface)); }
.wt__card h3 { margin: 0; font-size: 0.78rem; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase; opacity: 0.6; }
.wt__card dl { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 0.55rem 1rem; margin: 0; }
.wt__card dt { font-size: 0.8rem; opacity: 0.6; }
.wt__card dd { margin: 0; font-size: 0.88rem; font-weight: 700; }
.wt__score { display: grid; gap: 0.45rem; padding-top: 0.9rem; border-top: 1px solid rgb(148 163 184 / 0.14); }
.wt__scoreTop { display: flex; align-items: baseline; gap: 0.35rem; }
.wt__scoreTop .v-icon { color: #fbbf24; align-self: center; }
.wt__scoreTop b { font-size: 1.6rem; font-weight: 900; line-height: 1; }
.wt__scoreTop small { font-size: 0.78rem; opacity: 0.6; }
.wt__scoreBar { display: block; height: 6px; border-radius: 999px; background: rgb(148 163 184 / 0.18); overflow: hidden; }
.wt__scoreBar i { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, #f59e0b, #fbbf24, #fde68a); }
.wt__cardProv { display: grid; gap: 0.45rem; }
.wt__cardProv small { font-size: 0.75rem; opacity: 0.6; }
.wt__cardProv div { display: flex; flex-wrap: wrap; gap: 0.4rem; }
.wt__cardProv img { width: 36px; height: 36px; border-radius: 0.6rem; }
.wt__video { position: relative; aspect-ratio: 16 / 9; max-width: none; border-radius: 1.2rem; overflow: hidden; background: #000; box-shadow: 0 24px 50px -24px #000; }
.wt__video iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
.wt__videoCover { position: absolute; inset: 0; display: grid; place-items: center; color: #fff; }
.wt__videoCover img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; filter: brightness(0.6); transition: filter 0.3s, transform 0.5s; }
.wt__videoCover:hover img { filter: brightness(0.75); transform: scale(1.03); }
.wt__play { position: relative; display: grid; place-items: center; width: 84px; height: 84px; border-radius: 999px; background: #fbbf24; color: #1c1300; box-shadow: 0 0 0 10px rgb(251 191 36 / 0.25); transition: transform 0.2s; }
.wt__videoCover:hover .wt__play { transform: scale(1.08); }
.wt__videoCover em { position: absolute; left: 1rem; bottom: 0.9rem; font-style: normal; font-weight: 700; font-size: 0.9rem; text-shadow: 0 1px 6px #000; }

.wt__crew { display: flex; flex-wrap: wrap; gap: 0.6rem 1.6rem; }
.wt__crew span { display: grid; }
.wt__crew b { font-size: 0.95rem; }
.wt__crew small { font-size: 0.75rem; opacity: 0.6; }
.wt__cast { display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: 1.2rem 0.8rem; }
.wt__castMore { justify-self: start; display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.55rem 1rem; border-radius: 999px; font-weight: 800; font-size: 0.85rem; color: #fbbf24; border: 1px solid rgb(251 191 36 / 0.4); background: rgb(251 191 36 / 0.08); }
.wt__castMore:hover { background: rgb(251 191 36 / 0.16); }
.wt__person { min-width: 0; display: grid; justify-items: center; gap: 0.25rem; text-align: center; }
.wt__person img, .wt__noPhoto { width: 92px; height: 92px; border-radius: 999px; object-fit: cover; box-shadow: 0 10px 24px -12px #000, 0 0 0 2px rgb(148 163 184 / 0.2); }
.wt__noPhoto { display: grid; place-items: center; font-weight: 800; font-size: 1.3rem; background: linear-gradient(135deg, #334155, #1e293b); color: #cbd5e1; }
.wt__noPhoto--sm { width: 40px; height: 40px; font-size: 0.85rem; }
.wt__person b { margin-top: 0.3rem; font-size: 0.82rem; line-height: 1.2; }
.wt__person small { font-size: 0.72rem; opacity: 0.6; line-height: 1.2; }

.wt__similar { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 1rem; }
.wt__sim { display: grid; gap: 0.3rem; color: inherit; text-decoration: none; min-width: 0; }
.wt__simPoster { position: relative; display: block; aspect-ratio: 2 / 3; border-radius: 0.9rem; overflow: hidden; background: #111827; box-shadow: 0 12px 26px -16px #000; }
.wt__simPoster img { width: 100%; height: 100%; object-fit: cover; transition: transform 0.4s; }
.wt__sim:hover .wt__simPoster img { transform: scale(1.06); }
.wt__simRate { position: absolute; top: 0.45rem; left: 0.45rem; display: inline-flex; align-items: center; gap: 0.15rem; padding: 0.15rem 0.45rem; border-radius: 999px; font-size: 0.72rem; font-weight: 800; background: rgb(0 0 0 / 0.72); color: #fbbf24; }
.wt__simMark { position: absolute; top: 0.45rem; right: 0.45rem; display: grid; place-items: center; width: 24px; height: 24px; border-radius: 999px; background: #fbbf24; color: #1c1300; }
.wt__sim b { font-size: 0.85rem; line-height: 1.25; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.wt__sim small { font-size: 0.72rem; opacity: 0.6; }
.wt__credit { font-size: 0.7rem; opacity: 0.45; }

.wt__fail { display: grid; justify-items: center; gap: 0.8rem; padding: 4rem 1rem; text-align: center; opacity: 0.85; }

.wt__share { display: grid; gap: 1rem; padding: 1.3rem; border-radius: 1.3rem; background: #0f0b14; color: #fff; border: 1px solid rgb(255 255 255 / 0.1); }
.wt__share header { display: flex; align-items: center; justify-content: space-between; }
.wt__share h3 { display: flex; align-items: center; gap: 0.5rem; margin: 0; font-size: 1.1rem; font-weight: 800; }
.wt__share h3 .v-icon { color: #fbbf24; }
.wt__x { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 999px; color: inherit; background: rgb(255 255 255 / 0.08); }
.wt__empty { margin: 0; opacity: 0.75; font-size: 0.9rem; }
.wt__friends { display: grid; gap: 0.4rem; max-height: 15rem; overflow-y: auto; }
.wt__friends button { display: flex; align-items: center; gap: 0.7rem; padding: 0.45rem 0.6rem; border-radius: 0.9rem; text-align: left; color: inherit; border: 1px solid rgb(255 255 255 / 0.08); background: rgb(255 255 255 / 0.03); transition: background 0.15s, border-color 0.15s; }
.wt__friends button:hover { background: rgb(255 255 255 / 0.07); }
.wt__friends button.on { border-color: #fbbf24; background: rgb(251 191 36 / 0.1); }
.wt__friends button.done { border-color: #34d399; background: rgb(52 211 153 / 0.1); }
.wt__friends img { width: 40px; height: 40px; border-radius: 999px; object-fit: cover; }
.wt__friends b { flex: 1; min-width: 0; font-size: 0.9rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wt__ok { color: #fbbf24; }
.wt__friends button.done .wt__ok { color: #34d399; }
.wt__note { display: grid; gap: 0.35rem; font-size: 0.8rem; font-weight: 700; }
.wt__note textarea { resize: vertical; padding: 0.6rem 0.75rem; border-radius: 0.8rem; font: inherit; font-weight: 500; font-size: 0.9rem; color: inherit; background: rgb(255 255 255 / 0.05); border: 1px solid rgb(255 255 255 / 0.12); outline: none; }
.wt__note textarea:focus { border-color: #fbbf24; }
.wt__preview { display: grid; gap: 0.3rem; }
.wt__preview small { font-size: 0.75rem; opacity: 0.6; font-weight: 700; }
.wt__preview pre { margin: 0; padding: 0.7rem 0.85rem; border-radius: 0.8rem; white-space: pre-wrap; word-break: break-word; font: inherit; font-size: 0.85rem; line-height: 1.5; background: rgb(255 255 255 / 0.05); }
.wt__err { margin: 0; color: #f87171; font-size: 0.85rem; }
.wt__send { justify-content: center; }

/* iskelet */
.wt__skel { display: grid; gap: 1.6rem; }
.sk { border-radius: 1.6rem; background: rgb(148 163 184 / 0.07); }
.sk--hero { display: flex; align-items: flex-end; gap: 2rem; min-height: clamp(24rem, 42vw, 32rem); padding: clamp(1.4rem, 4vw, 3rem); }
.sk__poster { width: clamp(10rem, 17vw, 15rem); aspect-ratio: 2 / 3; border-radius: 1.1rem; background: rgb(148 163 184 / 0.12); flex: none; }
.sk__lines { display: grid; gap: 0.9rem; flex: 1; }
.sk__lines i { display: block; height: 1.1rem; border-radius: 999px; background: rgb(148 163 184 / 0.12); }
.sk__lines i:first-child { height: 2.4rem; }
.sk__row { display: flex; gap: 1rem; overflow: hidden; }
.sk__cast { flex: none; width: 92px; height: 92px; border-radius: 999px; background: rgb(148 163 184 / 0.1); }
.sk__poster, .sk__lines i, .sk__cast { animation: wt-pulse 1.4s ease-in-out infinite; }
@keyframes wt-pulse { 50% { opacity: 0.45; } }

@media (max-width: 1100px) {
  .wt__media { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 760px) {
  .wt__cast { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .wt__heroIn { grid-template-columns: minmax(0, 1fr); align-items: start; padding: 1.2rem; min-height: 0; }
  .wt__hero::before { background: linear-gradient(0deg, rgb(8 5 10 / 0.98) 35%, rgb(8 5 10 / 0.55) 75%, rgb(8 5 10 / 0.35)); }
  .wt__poster { width: 8.5rem; margin-top: 3rem; }
  .wt__acts { gap: 0.45rem; }
  .wt__btn { height: 42px; padding: 0 0.9rem; font-size: 0.85rem; }
  .wt__btn--main { flex: 1 1 100%; justify-content: center; }
  .wt__similar { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.7rem; }
  .sk--hero { flex-direction: column; align-items: flex-start; }
}
</style>
