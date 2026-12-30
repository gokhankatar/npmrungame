<script setup lang="ts">
/** Forum konusu: yazı, cevaplar ve cevap kutusu */
import DiscoverAvatar from "~/components/discover/DiscoverAvatar.vue";
import ForumAuthorLine from "~/components/forum/ForumAuthorLine.vue";
import ForumBody from "~/components/forum/ForumBody.vue";
import ForumStats from "~/components/forum/ForumStats.vue";
import ForumPager from "~/components/forum/ForumPager.vue";
import GuideShell from "~/components/guide/GuideShell.vue";
import { FORUM_KIND_META, useForum, useForumSeo } from "~/composables/forum/useForum";
import { forumGamePath, forumIdOf, forumIndexable, forumKindPath, forumPath, forumSlug, type ForumPost, type ForumTarget, type ForumView } from "~/utils/forum/forum";
import { buildPageUrl } from "~/utils/site/siteSeo";

definePageMeta({ layout: false, key: (r) => r.path });
const route = useRoute();
const id = forumIdOf(String(route.params.slug || ""));
const page = computed(() => Math.max(1, Math.trunc(Number(route.query.sayfa)) || 1));
const { ago, fullDate, errorText } = useForum();
const { quizFetch } = useQuiz();
const { uid: authUid, waitForAuth } = useAuthReady();
const { $auth } = useNuxtApp() as any;

/** Üyenin jetonu yalnızca tarayıcıda: sunucu herkese açık hâli çizer, beğeni ve yetkiler sonra gelir */
const { data, error, refresh } = await useAsyncData<ForumView | null>(
  `forum-topic-${id}`,
  async () => {
    if (!id) throw createError({ statusCode: 404, statusMessage: "topic_not_found" });
    const token = import.meta.client ? await $auth?.currentUser?.getIdToken?.().catch(() => null) : null;
    return $fetch<ForumView>(`/api/forum/${id}`, { query: { sayfa: page.value }, headers: token ? { Authorization: `Bearer ${token}` } : {} });
  },
  {
    watch: [page],
    // Sayfa canlanırken yapılan refresh() yoksa sunucunun misafir hâlini geri verir, üye cevap kutusunu göremez
    getCachedData: (key, app, ctx) => (ctx.cause === "initial" && app.isHydrating ? app.payload.data[key] : undefined),
  }
);
const missing = computed(() => !data.value && Number((error.value as any)?.statusCode) === 404);
if (import.meta.server && error.value) setResponseStatus(useRequestEvent()!, missing.value ? 404 : 503);
// Başlık değişince ya da eksik yazılınca doğru adrese
if (data.value && route.params.slug !== `${forumSlug(data.value.topic.title)}-${id}`) await navigateTo({ path: forumPath(data.value.topic), query: route.query }, { redirectCode: 301, replace: true });

const checked = ref(false);
onMounted(async () => {
  const uid = await waitForAuth().catch(() => null);
  if (uid && data.value?.me.uid !== uid) await refresh();
  checked.value = true;
  // Botlar script çalıştırmaz; sayaç yalnızca gerçekten açılan sayfada artar
  if (data.value?.topic.status === "open") void $fetch(`/api/forum/${id}/view`, { method: "POST", retry: 0 }).catch(() => null);
});

// Oturum geç hazır olursa (yavaş bağlantı) üye misafir gibi kalmasın
watch(authUid, (uid) => {
  if (checked.value && (uid || null) !== (data.value?.me.uid ?? null)) void refresh();
});

const topic = computed(() => data.value?.topic);
const me = computed(() => data.value?.me ?? { uid: null, mod: false, review: false });
const meta = computed(() => FORUM_KIND_META[topic.value?.kind ?? "soru"]);
const liked = (t: ForumTarget) => (t.type === "topic" ? !!data.value?.liked.topic : !!data.value?.liked.replies.includes(t.id));

const note = ref<{ text: string; bad?: boolean; at: string } | null>(null);
const busy = ref("");
const keyOf = (t: ForumTarget) => `${t.type}${t.id}`;
async function run(t: ForumTarget, body: Record<string, unknown>, done?: string) {
  if (busy.value) return false;
  busy.value = keyOf(t);
  note.value = null;
  try {
    const r = await quizFetch<any>("/api/forum/act", { ...t, ...body });
    if (done) note.value = { text: done, at: keyOf(t) };
    return r || true;
  } catch (e) {
    note.value = { text: errorText(e), bad: true, at: keyOf(t) };
    return false;
  } finally {
    busy.value = "";
  }
}
const loginTo = () => navigateTo(`/auth/login?next=${encodeURIComponent(route.fullPath)}`);

async function like(t: ForumTarget) {
  if (!me.value.uid) return void loginTo();
  const r = await run(t, { action: "like", on: !liked(t) });
  if (!r || !data.value) return;
  const d = data.value;
  if (t.type === "topic") data.value = { ...d, topic: { ...d.topic, likeCount: r.likeCount }, liked: { ...d.liked, topic: r.liked } };
  else
    data.value = {
      ...d,
      replies: d.replies.map((x) => (x.id === t.id ? { ...x, likeCount: r.likeCount } : x)),
      liked: { ...d.liked, replies: r.liked ? [...d.liked.replies, t.id] : d.liked.replies.filter((x) => x !== t.id) },
    };
}

/** Bir yazının altında açık olan kutu: düzelt, şikâyet et ya da silmeyi onayla */
const panel = ref<{ key: string; mode: "edit" | "report" | "delete" } | null>(null);
const text = ref("");
const titleText = ref("");
function openPanel(t: ForumTarget, mode: "edit" | "report" | "delete", post: { body: string; title?: string }) {
  if (!me.value.uid) return void loginTo();
  note.value = null;
  panel.value = { key: keyOf(t), mode };
  text.value = mode === "edit" ? post.body : "";
  titleText.value = post.title ?? "";
}
async function submitPanel(t: ForumTarget) {
  const mode = panel.value?.mode;
  if (mode === "report") {
    if (await run(t, { action: "report", reason: text.value }, tt("Teşekkürler, bakacağız."))) panel.value = null;
    return;
  }
  if (mode === "edit") {
    if (!(await run(t, { action: "edit", body: text.value, ...(t.type === "topic" ? { title: titleText.value } : {}) }))) return;
    panel.value = null;
    await refresh();
    return;
  }
  // Yetkili, cevaplı konuyu da siler
  if (!(await run(t, { action: me.value.mod ? "remove" : "delete" }))) return;
  panel.value = null;
  if (t.type === "topic") await navigateTo("/forum");
  else await refresh();
}
async function moderate(t: ForumTarget, action: string) {
  if (await run(t, { action })) await refresh();
}

const reply = ref("");
const sending = ref(false);
const replyErr = ref("");
async function send() {
  if (sending.value || reply.value.trim().length < 2) return;
  sending.value = true;
  replyErr.value = "";
  try {
    const r = await quizFetch<{ id: number; status: string; page: number }>(`/api/forum/${id}/reply`, { body: reply.value });
    reply.value = "";
    if (r.page !== page.value) await navigateTo({ path: route.path, query: { sayfa: r.page > 1 ? String(r.page) : undefined } });
    await refresh();
    await nextTick();
    document.getElementById(`cevap-${r.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  } catch (e) {
    replyErr.value = errorText(e);
  } finally {
    sending.value = false;
  }
}

function goReply() {
  if (!me.value.uid) return void loginTo();
  const box = document.getElementById("ft-reply");
  box?.scrollIntoView({ block: "center", behavior: "smooth" });
  box?.focus({ preventScroll: true });
}

type Row = { t: ForumTarget; post: ForumPost & { title?: string } };
const rows = computed<Row[]>(() => {
  const d = data.value;
  if (!d) return [];
  return [
    ...(page.value === 1 ? [{ t: { type: "topic" as const, id: d.topic.id }, post: d.topic }] : []),
    ...d.replies.map((r) => ({ t: { type: "reply" as const, id: r.id }, post: r })),
  ];
});

const plain = computed(() => (topic.value?.body ?? "").replace(/\|\|[\s\S]*?\|\|/g, "…").replace(/\s+/g, " ").trim());
const path = computed(() => (topic.value ? `${forumPath(topic.value)}${page.value > 1 ? `?sayfa=${page.value}` : ""}` : "/forum"));
const person = (a: ForumPost["author"]) => ({ "@type": "Person", name: a.name, ...(a.uid ? { url: buildPageUrl(`/oyuncu/${a.uid}`) } : {}) });
const count = (type: string, n: number) => ({ "@type": "InteractionCounter", interactionType: `https://schema.org/${type}`, userInteractionCount: n });
useForumSeo(() => {
  const t = topic.value;
  if (!t) return { title: `${tt("Konu bulunamadı")} | npmrungame`, description: "", path: "/forum", index: false, crumbs: [] };
  // Oyunun adı başlıkta geçmiyorsa eklenir: insanlar oyunun adıyla arar
  const named = t.gameName && !t.title.toLocaleLowerCase("tr").includes(t.gameName.toLocaleLowerCase("tr")) ? `${t.title} – ${t.gameName}` : t.title;
  return {
    title: `${named}${page.value > 1 ? ` (${page.value})` : ""} | ${tt("npmrungame Forum")}`,
    description: plain.value.length > 158 ? `${plain.value.slice(0, 157).replace(/\s+\S*$/, "")}…` : plain.value,
    path: path.value,
    image: t.gameArt ?? t.gameCover,
    index: forumIndexable(t),
    article: { published: t.createdAt, modified: t.editedAt && t.editedAt > t.lastPostAt ? t.editedAt : t.lastPostAt },
    crumbs: [
      { name: tt("Oyun Forumu"), path: "/forum" },
      { name: tt(meta.value.page), path: forumKindPath(t.kind) },
      { name: t.title, path: forumPath(t) },
    ],
    schema: {
      "@type": "DiscussionForumPosting",
      headline: t.title,
      text: plain.value,
      inLanguage: "tr",
      datePublished: t.createdAt,
      dateModified: t.editedAt ?? t.createdAt,
      ...(t.gameArt || t.gameCover ? { image: t.gameArt ?? t.gameCover } : {}),
      author: person(t.author),
      ...(t.gameName ? { about: { "@type": "VideoGame", name: t.gameName } } : {}),
      commentCount: t.replyCount,
      interactionStatistic: [count("LikeAction", t.likeCount), count("CommentAction", t.replyCount), count("ViewAction", t.viewCount)],
      comment: data.value!.replies.filter((r) => r.status === "open").map((r) => ({ "@type": "Comment", url: buildPageUrl(`${path.value}#cevap-${r.id}`), text: r.body, datePublished: r.createdAt, author: person(r.author), interactionStatistic: count("LikeAction", r.likeCount) })),
    },
  };
});
</script>

<template>
  <GuideShell>
    <div class="ft">
      <div class="ft__top"><NuxtLink to="/forum" class="ft__back">{{ tt("Foruma dön") }}<v-icon icon="mdi-arrow-right" size="18" /></NuxtLink></div>

      <div v-if="!topic" class="ft__none">
        <p>{{ !checked ? tt("Yükleniyor…") : missing ? tt("Bu konu yok ya da yayından kaldırılmış.") : tt("Konu şu an alınamadı.") }}</p>
        <button v-if="checked && !missing" type="button" class="ft__send" @click="refresh()">{{ tt("Tekrar dene") }}</button>
      </div>

      <template v-else>
        <header class="ft__head" :class="{ 'ft__head--art': topic.gameArt }" :style="{ '--tone': meta.tone }">
          <img v-if="topic.gameArt" class="ft__art" :src="topic.gameArt.replace('t_720p', 't_1080p')" alt="" width="1920" height="1080" fetchpriority="high" />
          <img v-if="topic.gameCover" :src="topic.gameCover" :alt="topic.gameName ?? ''" width="84" height="112" />
          <div>
            <p class="ft__meta">
              <NuxtLink :to="forumKindPath(topic.kind)" class="ft__kind"><v-icon :icon="meta.icon" size="15" />{{ tt(meta.label) }}</NuxtLink>
              <NuxtLink v-if="topic.gameId" :to="forumGamePath({ id: topic.gameId, name: topic.gameName ?? '' })">{{ topic.gameName }}</NuxtLink>
              <span v-if="topic.locked"><v-icon icon="mdi-lock-outline" size="15" />{{ tt("Kilitli") }}</span>
            </p>
            <h1>{{ topic.title }}</h1>
            <ForumStats :views="topic.viewCount" :replies="topic.replyCount" :likes="topic.likeCount" />
          </div>
        </header>

        <ol class="ft__posts">
          <li v-for="{ t, post } in rows" :id="t.type === 'reply' ? `cevap-${t.id}` : undefined" :key="keyOf(t)" class="ft__post" :class="{ 'ft__post--first': t.type === 'topic', 'ft__post--off': post.status !== 'open' }">
            <div class="ft__by">
              <DiscoverAvatar :src="post.author.photo" :name="post.author.name" class="ft__av" />
              <div>
                <ForumAuthorLine :author="post.author" :starter="t.type === 'reply' && !!post.author.uid && post.author.uid === topic.author.uid" />
                <small><time :datetime="post.createdAt" :title="fullDate(post.createdAt)">{{ ago(post.createdAt) }}</time><template v-if="post.editedAt"> · {{ tt("düzenlendi") }}</template></small>
              </div>
            </div>
            <p v-if="post.status === 'pending'" class="ft__flag"><v-icon icon="mdi-timer-sand" size="17" />{{ me.review ? tt("Onay bekliyor.") : tt("İlk yazılarındaki bağlantıları kontrol ediyoruz. Onaylanınca herkes görecek.") }}</p>
            <p v-else-if="post.status === 'hidden'" class="ft__flag"><v-icon icon="mdi-eye-off-outline" size="17" />{{ tt("Gizlendi, yalnızca sen görüyorsun.") }}</p>

            <form v-if="panel?.key === keyOf(t) && panel.mode === 'edit'" class="ft__form" @submit.prevent="submitPanel(t)">
              <input v-if="t.type === 'topic'" v-model="titleText" maxlength="140" :aria-label="tt('Başlık')" />
              <textarea v-model="text" rows="6" maxlength="10000" :aria-label="tt('Yazın')" />
              <div class="ft__form-act"><button type="button" class="ft__ghost" @click="panel = null">{{ tt("Vazgeç") }}</button><button type="submit" class="ft__send" :disabled="!!busy">{{ tt("Kaydet") }}</button></div>
            </form>
            <ForumBody v-else :key="post.body" :body="post.body" class="ft__body" />

            <div v-if="!panel || panel.key !== keyOf(t)" class="ft__acts">
              <button v-if="!me.uid || post.author.uid !== me.uid" type="button" class="ft__like" :class="{ on: liked(t) }" :aria-pressed="liked(t)" :aria-label="tt('Beğen')" :disabled="!!busy" @click="like(t)"><v-icon :icon="liked(t) ? 'mdi-heart' : 'mdi-heart-outline'" size="18" />{{ post.likeCount || tt("Beğen") }}</button>
              <span v-else class="ft__like" :aria-label="tt('{0} beğeni', [post.likeCount])"><v-icon icon="mdi-heart-outline" size="18" />{{ post.likeCount }}</span>
              <button v-if="topic.status === 'open' && (!topic.locked || me.mod) && (!me.uid || post.author.uid !== me.uid)" type="button" @click="goReply"><v-icon icon="mdi-reply-outline" size="18" />{{ tt("Cevap yaz") }}</button>
              <template v-if="me.uid && post.author.uid === me.uid">
                <button v-if="!topic.locked || me.mod" type="button" @click="openPanel(t, 'edit', post)"><v-icon icon="mdi-pencil-outline" size="18" />{{ tt("Düzenle") }}</button>
                <button type="button" class="ft__del" @click="openPanel(t, 'delete', post)"><v-icon icon="mdi-delete-outline" size="18" />{{ tt("Sil") }}</button>
              </template>
              <button v-else type="button" @click="openPanel(t, 'report', post)"><v-icon icon="mdi-flag-outline" size="18" />{{ tt("Şikâyet et") }}</button>
              <div v-if="me.mod || (me.review && post.status === 'pending')" class="ft__mod" role="group" :aria-label="tt('Yalnızca yetkililer görür')" :title="tt('Yalnızca yetkililer görür')">
                <v-icon icon="mdi-shield-check-outline" size="18" aria-hidden="true" />
                <button v-if="post.status !== 'open'" type="button" :disabled="!!busy" @click="moderate(t, post.status === 'pending' ? 'approve' : 'show')"><v-icon icon="mdi-eye-outline" size="18" />{{ tt("Yayınla") }}</button>
                <button v-if="me.mod && post.status !== 'hidden'" type="button" :disabled="!!busy" @click="moderate(t, 'hide')"><v-icon icon="mdi-eye-off-outline" size="18" />{{ tt("Gizle") }}</button>
                <button v-if="me.mod && t.type === 'topic'" type="button" :disabled="!!busy" @click="moderate(t, topic.locked ? 'unlock' : 'lock')"><v-icon :icon="topic.locked ? 'mdi-lock-open-variant-outline' : 'mdi-lock-outline'" size="18" />{{ topic.locked ? tt("Kilidi aç") : tt("Kilitle") }}</button>
                <button v-if="me.mod && post.author.uid !== me.uid" type="button" class="ft__del" @click="openPanel(t, 'delete', post)"><v-icon icon="mdi-delete-outline" size="18" />{{ tt("Sil") }}</button>
              </div>
            </div>
            <form v-else-if="panel.mode === 'report'" class="ft__form" @submit.prevent="submitPanel(t)">
              <input v-model="text" maxlength="300" :placeholder="tt('Sorun ne? (reklam, hakaret, spoiler…)')" :aria-label="tt('Şikâyet nedeni')" />
              <div class="ft__form-act"><button type="button" class="ft__ghost" @click="panel = null">{{ tt("Vazgeç") }}</button><button type="submit" class="ft__send" :disabled="!!busy || text.trim().length < 3">{{ tt("Gönder") }}</button></div>
            </form>
            <div v-else-if="panel.mode === 'delete'" class="ft__form">
              <p>{{ t.type === "topic" ? tt("Konu silinsin mi? Geri alınamaz.") : tt("Cevap silinsin mi? Geri alınamaz.") }}</p>
              <div class="ft__form-act"><button type="button" class="ft__ghost" @click="panel = null">{{ tt("Vazgeç") }}</button><button type="button" class="ft__send ft__send--bad" :disabled="!!busy" @click="submitPanel(t)">{{ tt("Sil") }}</button></div>
            </div>
            <p v-if="note?.at === keyOf(t)" class="ft__note" :class="{ bad: note.bad }" role="status">{{ note.text }}</p>
          </li>
        </ol>

        <ForumPager :page="page" :total="data!.total" :page-size="data!.pageSize" />

        <p v-if="topic.locked && !me.mod" class="ft__closed"><v-icon icon="mdi-lock-outline" size="18" />{{ tt("Bu konu kilitli, yeni cevap yazılamıyor.") }}</p>
        <template v-else-if="checked && topic.status === 'open'">
          <form v-if="me.uid" class="ft__reply" @submit.prevent="send">
            <label for="ft-reply">{{ tt("Cevap yaz") }}</label>
            <textarea id="ft-reply" v-model="reply" rows="4" maxlength="5000" />
            <p v-if="replyErr" class="ft__note bad" role="alert">{{ replyErr }}</p>
            <button type="submit" class="ft__send" :disabled="sending || reply.trim().length < 2">{{ sending ? tt("Gönderiliyor…") : tt("Gönder") }}</button>
          </form>
          <div v-else class="ft__join">
            <p>{{ tt("Cevap yazmak için üye olman yeterli.") }}</p>
            <NuxtLink :to="`/auth/register?next=${encodeURIComponent(route.fullPath)}`" class="ft__send">{{ tt("Ücretsiz üye ol") }}</NuxtLink>
            <button type="button" class="ft__ghost" @click="loginTo">{{ tt("Giriş yap") }}</button>
          </div>
        </template>
        <section v-if="data!.related.length" class="ft__rel" aria-labelledby="ft-rel">
          <h2 id="ft-rel">{{ tt("Benzer konular") }}</h2>
          <ul>
            <li v-for="r in data!.related" :key="r.id"><NuxtLink :to="forumPath(r)"><b>{{ r.title }}</b><small>{{ tt("{0} cevap", [r.replyCount]) }}</small></NuxtLink></li>
          </ul>
        </section>
      </template>
    </div>
  </GuideShell>
</template>

<style scoped>
.ft { max-width: 56rem; margin: 0.75rem auto 0; }
.ft p { margin: 0; }
.ft__top { display: flex; justify-content: flex-end; }
.ft__back { display: inline-flex; align-items: center; gap: 0.35rem; min-height: 2.75rem; color: inherit; font-size: 0.92rem; font-weight: 700; text-decoration: none; opacity: 0.85; }
.ft__head { display: flex; align-items: center; gap: 1.1rem; margin: 0.35rem 0 1.1rem; }
.ft__head img:not(.ft__art) { flex: none; object-fit: cover; border-radius: 0.8rem; box-shadow: 0 16px 34px -16px rgb(0 0 0 / 0.8); }
.ft__head h1 { margin: 0.4rem 0 0; font-size: clamp(1.4rem, 3.4vw, 2.05rem); font-weight: 900; letter-spacing: -0.025em; line-height: 1.22; overflow-wrap: anywhere; }
/* Oyunun görseli başlığın arkasında: yazı her temada koyu zeminin üstünde beyaz */
.ft__head--art { --dk: 100%; --ck: 100%; --tk: 100%; --tn: 100%; --gk: 100%; --ink: 255 255 255; position: relative; align-items: flex-end; min-height: clamp(13rem, 27vw, 17rem); padding: clamp(1rem, 3vw, 1.6rem); overflow: hidden; isolation: isolate; border-radius: 1.4rem; background: #101828; box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.12); color: #fff; }
.ft__art { position: absolute; z-index: -2; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 50% 30%; }
.ft__head--art::before { content: ""; position: absolute; z-index: -1; inset: 0; background: linear-gradient(0deg, rgb(6 10 18 / 0.93), rgb(6 10 18 / 0.35) 70%, rgb(6 10 18 / 0.2)); }
.ft__rel { margin-top: 1.75rem; }
.ft__rel h2 { margin: 0 0 0.7rem; font-size: 1.15rem; font-weight: 850; }
.ft__rel ul { display: grid; gap: 0.45rem; margin: 0; padding: 0; list-style: none; }
.ft__rel a { display: flex; align-items: center; justify-content: space-between; gap: 1rem; min-height: 3.2rem; padding: 0.55rem 1rem; border: 1px solid rgb(var(--ink) / 0.1); border-radius: 0.95rem; background: color-mix(in srgb, rgb(13 18 30 / 0.74) var(--dk), rgb(255 255 255 / 0.88)); color: inherit; font-weight: 700; text-decoration: none; }
.ft__rel a:hover { border-color: #34d399; }
.ft__rel b { font-weight: 750; overflow-wrap: anywhere; }
.ft__rel small { flex: none; color: color-mix(in oklab, #a8b5c8 var(--tk), #334155); font-size: 0.82rem; }
.ft__meta { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.8rem; font-size: 0.85rem; font-weight: 700; }
.ft__meta a { color: inherit; text-decoration: none; }
.ft__meta a:hover { text-decoration: underline; }
.ft__meta span, .ft__meta .ft__kind { display: inline-flex; align-items: center; gap: 0.3rem; }
.ft__meta .ft__kind { color: color-mix(in oklab, var(--tone) var(--ck), #0f172a); }
.ft__posts { display: grid; gap: 0.7rem; margin: 0; padding: 0; list-style: none; }
.ft__post, .ft__reply, .ft__join, .ft__none { padding: clamp(0.95rem, 2.5vw, 1.35rem); border: 1px solid rgb(var(--ink) / 0.1); border-radius: 1.2rem; background: color-mix(in srgb, rgb(13 18 30 / 0.78) var(--dk), rgb(255 255 255 / 0.9)); scroll-margin-top: 1rem; }
.ft__post--first { border-color: color-mix(in srgb, rgb(52 211 153 / 0.4) var(--gk), rgb(37 99 235 / 0.35)); }
.ft__post--off { border-style: dashed; }
.ft__by { display: flex; align-items: center; gap: 0.75rem; }
.ft__by > div { min-width: 0; }
.ft__by small { display: block; margin-top: 0.15rem; color: color-mix(in oklab, #a8b5c8 var(--tk), #334155); font-size: 0.8rem; }
.ft__av { flex: none; width: 2.75rem; height: 2.75rem; overflow: hidden; border-radius: 50%; }
.ft__flag { display: flex; align-items: flex-start; gap: 0.45rem; margin-top: 0.8rem !important; padding: 0.6rem 0.8rem; border-radius: 0.8rem; background: rgb(251 191 36 / 0.14); color: color-mix(in oklab, #fcd34d var(--gk), #78350f); font-size: 0.88rem; font-weight: 650; }
.ft__body { margin-top: 0.85rem; font-size: 0.98rem; }
.ft__acts { display: flex; flex-wrap: wrap; align-items: center; gap: 0.45rem; margin-top: 1rem; }
.ft__acts button, .ft__like { display: inline-flex; align-items: center; gap: 0.4rem; min-height: 2.5rem; padding: 0 0.9rem; border: 1px solid rgb(var(--ink) / 0.13); border-radius: 0.8rem; background: rgb(var(--ink) / 0.045); color: color-mix(in oklab, #cbd5e1 var(--tk), #334155); font-size: 0.85rem; font-weight: 750; transition: border-color 0.15s, background 0.15s, color 0.15s; }
.ft__acts button:hover { border-color: rgb(var(--ink) / 0.35); background: rgb(var(--ink) / 0.1); }
.ft__acts .ft__like.on, .ft__acts button.ft__like:hover, .ft__acts .ft__del:hover { border-color: rgb(251 113 133 / 0.55); background: rgb(251 113 133 / 0.14); color: color-mix(in oklab, #fda4af var(--ck), #be123c); }
.ft__mod { display: flex; flex-wrap: wrap; align-items: center; gap: 0.45rem; margin-left: auto; padding-left: 0.75rem; border-left: 1px solid rgb(var(--ink) / 0.16); }
.ft__mod > .v-icon { opacity: 0.6; }
.ft__form { display: grid; gap: 0.6rem; margin-top: 0.85rem; }
.ft__form input, .ft__form textarea, .ft__reply textarea { width: 100%; padding: 0.75rem 0.9rem; border: 1px solid rgb(var(--ink) / 0.16); border-radius: 0.9rem; outline: 0; background: rgb(var(--ink) / 0.045); color: inherit; font: inherit; line-height: 1.6; resize: vertical; }
.ft__form input:focus, .ft textarea:focus { border-color: #34d399; }
.ft__form-act { display: flex; justify-content: flex-end; gap: 0.5rem; }
.ft__send { display: inline-flex; align-items: center; justify-content: center; min-height: 2.85rem; padding: 0 1.35rem; border-radius: 0.8rem; background: linear-gradient(135deg, #6ee7b7, #34d399); color: #04150e; font-weight: 850; text-decoration: none; }
.ft__send--bad { background: #fb7185; color: #2a0710; }
.ft__send:disabled { opacity: 0.45; }
.ft__ghost { min-height: 2.85rem; padding: 0 1.2rem; border: 1px solid rgb(var(--ink) / 0.2); border-radius: 0.8rem; font-weight: 750; }
.ft__note { margin-top: 0.6rem !important; font-size: 0.9rem; font-weight: 700; color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt)); }
.ft__note.bad { color: color-mix(in oklab, #fda4af var(--ck), #9f1239); }
.ft__reply { display: grid; gap: 0.6rem; margin-top: 1rem; }
.ft__reply label { font-weight: 800; }
.ft__reply .ft__send { justify-self: end; }
.ft__join, .ft__none { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 0.7rem; margin-top: 1rem; text-align: center; }
.ft__join p { flex: 1 1 14rem; text-align: left; font-weight: 650; }
.ft__none { padding-block: 3rem; }
.ft__closed { display: flex; align-items: center; justify-content: center; gap: 0.4rem; margin-top: 1.1rem !important; font-weight: 700; opacity: 0.85; }
@media (max-width: 760px) { .ft__mod { width: 100%; margin-left: 0; padding: 0.6rem 0 0; border-top: 1px solid rgb(var(--ink) / 0.13); border-left: 0; } }
@media (max-width: 560px) { .ft__head { align-items: flex-start; } .ft__head img:not(.ft__art) { width: 60px; height: 80px; } }
</style>
