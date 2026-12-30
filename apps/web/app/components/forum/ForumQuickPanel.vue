<script setup lang="ts">
/** Listeden çıkmadan cevap yazma ya da şikâyet: kartın hemen altında açılır */
import { useForum } from "~/composables/forum/useForum";
import { forumPath, type ForumTopicRow } from "~/utils/forum/forum";

const props = defineProps<{ topic: ForumTopicRow; mode: "reply" | "report" }>();
const emit = defineEmits<{ close: []; replied: [] }>();
const text = defineModel<string>({ required: true });
const { errorText } = useForum();
const { quizFetch } = useQuiz();

const box = ref<HTMLTextAreaElement | null>(null);
const busy = ref(false);
const err = ref("");
const done = ref<{ text: string; to?: { path: string; query?: Record<string, string>; hash: string } } | null>(null);
const min = computed(() => (props.mode === "reply" ? 2 : 3));
const label = computed(() => (props.mode === "reply" ? tt("Cevabını yaz") : tt("Sorun ne? (reklam, hakaret, spoiler…)")));

onMounted(() => {
  box.value?.focus({ preventScroll: true });
  box.value?.scrollIntoView({ block: "nearest" });
});

async function send() {
  if (busy.value || text.value.trim().length < min.value) return;
  busy.value = true;
  err.value = "";
  try {
    if (props.mode === "report") {
      await quizFetch("/api/forum/act", { type: "topic", id: props.topic.id, action: "report", reason: text.value });
      done.value = { text: tt("Teşekkürler, bakacağız.") };
    } else {
      const r = await quizFetch<{ id: number; status: string; page: number }>(`/api/forum/${props.topic.id}/reply`, { body: text.value });
      const to = { path: forumPath(props.topic), ...(r.page > 1 ? { query: { sayfa: String(r.page) } } : {}), hash: `#cevap-${r.id}` };
      done.value = { text: r.status === "open" ? tt("Cevabın yayınlandı.") : tt("Cevabın onaylanınca herkes görecek."), to };
      if (r.status === "open") emit("replied");
    }
    text.value = "";
  } catch (e) {
    err.value = errorText(e);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div v-if="done" class="fq fq--done" role="status">
    <v-icon icon="mdi-check-circle-outline" size="20" />
    <p>{{ done.text }} <NuxtLink v-if="done.to" :to="done.to">{{ tt("Cevabı gör") }}</NuxtLink></p>
    <button type="button" class="fq__ghost" @click="emit('close')">{{ tt("Kapat") }}</button>
  </div>
  <form v-else class="fq" @submit.prevent="send" @keydown.esc="emit('close')">
    <textarea ref="box" v-model="text" :rows="mode === 'reply' ? 3 : 2" :maxlength="mode === 'reply' ? 5000 : 300" :placeholder="label" :aria-label="label" @keydown.ctrl.enter="send" @keydown.meta.enter="send" />
    <p v-if="err" class="fq__err" role="alert">{{ err }}</p>
    <div class="fq__act">
      <button type="button" class="fq__ghost" @click="emit('close')">{{ tt("Vazgeç") }}</button>
      <button type="submit" class="fq__send" :disabled="busy || text.trim().length < min"><v-icon icon="mdi-send" size="17" />{{ busy ? tt("Gönderiliyor…") : tt("Gönder") }}</button>
    </div>
  </form>
</template>

<style scoped>
.fq { display: grid; gap: 0.6rem; margin-top: 0.45rem; padding: 0.9rem; border: 1px solid color-mix(in srgb, var(--tone) 45%, transparent); border-radius: 1.15rem; background: color-mix(in srgb, rgb(13 18 30 / 0.86) var(--dk), rgb(255 255 255 / 0.94)); animation: fq-in 0.18s ease-out; }
.fq p { margin: 0; }
.fq textarea { width: 100%; padding: 0.75rem 0.9rem; border: 1px solid rgb(var(--ink) / 0.16); border-radius: 0.9rem; outline: 0; background: rgb(var(--ink) / 0.045); color: inherit; font: inherit; line-height: 1.6; resize: vertical; }
.fq textarea:focus { border-color: #34d399; }
.fq__act { display: flex; justify-content: flex-end; gap: 0.5rem; }
.fq__send, .fq__ghost { display: inline-flex; align-items: center; gap: 0.4rem; min-height: 2.75rem; padding: 0 1.15rem; border-radius: 0.8rem; font-weight: 800; }
.fq__send { background: linear-gradient(135deg, #6ee7b7, #34d399); color: #04150e; }
.fq__send:disabled { opacity: 0.45; }
.fq__ghost { border: 1px solid rgb(var(--ink) / 0.2); }
.fq__err { font-size: 0.9rem; font-weight: 700; color: color-mix(in oklab, #fda4af var(--ck), #9f1239); }
.fq--done { display: flex; align-items: center; gap: 0.6rem; font-weight: 650; }
.fq--done > .v-icon, .fq--done a { color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt)); }
.fq--done p { flex: 1; min-width: 0; }
@keyframes fq-in { from { opacity: 0; transform: translateY(-6px); } }
@media (prefers-reduced-motion: reduce) { .fq { animation: none; } }
</style>
