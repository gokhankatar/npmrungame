<script setup lang="ts">
/** Rehber üretiminin adımları: kaynaklar → plan → bölümler (tek tek) → onaya hazır. Kalan süre tahminiyle */
import type { GuideAdminView } from "../../../../../packages/shared/src/guide";

const props = defineProps<{ guide: GuideAdminView }>();
const { locale } = useAppLocale();
const L = (t: string, e: string) => (locale.value === "en" ? e : t);

/** Worker'daki aralık (SECTION_GAP_MS) + yazım süresi */
const SECTION_S = 45;
const PLAN_S = 60;

const sections = computed(() => props.guide.sections);
const finished = computed(() => sections.value.filter((s) => s.status !== "planned" && s.status !== "writing").length);
const writing = computed(() => sections.value.find((s) => s.status === "writing"));
const planned = computed(() => sections.value.length > 0);
const ready = computed(() => props.guide.status !== "draft");

type State = "done" | "active" | "wait";
const steps = computed<{ key: string; icon: string; title: string; text: string; state: State }[]>(() => {
  const stage = props.guide.stage;
  const sourcesDone = planned.value || stage === "plan";
  return [
    {
      key: "sources",
      icon: "mdi-magnify",
      title: L("Kaynaklar taranıyor", "Scanning sources"),
      text: sourcesDone
        ? props.guide.wiki
          ? L(`Wiki bulundu: ${props.guide.wiki.replace(/^https:\/\/|\.fandom\.com\/api\.php$/g, "")}`, `Wiki found: ${props.guide.wiki.replace(/^https:\/\/|\.fandom\.com\/api\.php$/g, "")}`)
          : L("Wiki yok, Wikipedia kullanılacak", "No wiki, using Wikipedia")
        : L("Oyunun wiki'si, Wikipedia ve Steam başarımları aranıyor", "Looking for the game's wiki, Wikipedia and Steam achievements"),
      state: sourcesDone ? "done" : "active",
    },
    {
      key: "plan",
      icon: "mdi-format-list-checks",
      title: L("Bölüm planı", "Section plan"),
      text: planned.value ? L(`${sections.value.length} bölüm planlandı`, `${sections.value.length} sections planned`) : L("Yapay zekâ hangi bölümlerin yazılacağına karar veriyor", "The AI is deciding which sections to write"),
      state: planned.value ? "done" : sourcesDone ? "active" : "wait",
    },
    {
      key: "write",
      icon: "mdi-pencil-outline",
      title: L("Bölümler yazılıyor", "Writing sections"),
      text: !planned.value
        ? L("Plan bitince başlar", "Starts after the plan")
        : writing.value
          ? L(`Şimdi: ${writing.value.title}`, `Now: ${writing.value.title}`)
          : finished.value < sections.value.length
            ? L("Sıradaki bölüm birazdan başlar (istekler arası kısa mola)", "Next section starts shortly (short pause between requests)")
            : L("Hepsi yazıldı", "All written"),
      state: !planned.value ? "wait" : finished.value >= sections.value.length ? "done" : "active",
    },
    {
      key: "review",
      icon: "mdi-check-decagram-outline",
      title: L("Onaya hazır", "Ready for review"),
      text: ready.value ? L("Bölümleri okuyup yayınlayabilirsin", "Read the sections and publish") : L("Bitince sana bildirim gelir", "You'll be notified when done"),
      state: ready.value ? "done" : "wait",
    },
  ];
});

const pct = computed(() => (sections.value.length ? Math.round((finished.value / sections.value.length) * 100) : 0));
const leftText = computed(() => {
  if (ready.value) return "";
  const left = sections.value.length ? (sections.value.length - finished.value) * SECTION_S : PLAN_S + 11 * SECTION_S;
  const min = Math.max(1, Math.round(left / 60));
  return planned.value ? L(`yaklaşık ${min} dk kaldı`, `about ${min} min left`) : L("plan çıkınca süre belli olur", "time shows after the plan");
});
const ICON: Record<string, string> = { planned: "mdi-circle-outline", writing: "mdi-loading", done: "mdi-check-circle", empty: "mdi-minus-circle-outline", failed: "mdi-alert-circle-outline" };
</script>

<template>
  <section class="gpr" :aria-label="L('Rehber hazırlanıyor', 'Guide in progress')">
    <header class="gpr__head">
      <div class="gpr__orb" aria-hidden="true"><span /><v-icon icon="mdi-robot-outline" size="22" /></div>
      <div>
        <h3>{{ ready ? L("Taslak hazır", "Draft ready") : L("Rehber hazırlanıyor", "Preparing the guide") }}</h3>
        <p>{{ planned ? `${finished}/${sections.length} ${L("bölüm", "sections")} · %${pct}` : L("Başlangıç", "Starting") }}<template v-if="leftText"> · {{ leftText }}</template></p>
      </div>
    </header>

    <div class="gpr__bar" aria-hidden="true"><i :style="{ width: `${planned ? Math.max(4, pct) : guide.stage === 'plan' ? 12 : 5}%` }" /></div>

    <ol class="gpr__steps">
      <li v-for="s in steps" :key="s.key" :data-state="s.state">
        <span class="gpr__dot"><v-icon :icon="s.state === 'done' ? 'mdi-check' : s.icon" size="16" /></span>
        <div>
          <strong>{{ s.title }}</strong>
          <small>{{ s.text }}</small>
        </div>
      </li>
    </ol>

    <div v-if="planned && !ready" class="gpr__chips">
      <span v-for="s in sections" :key="s.key" :data-status="s.status">
        <v-icon :icon="ICON[s.status] || 'mdi-circle-outline'" size="14" :class="{ 'gpr__spin': s.status === 'writing' }" />{{ s.title }}
      </span>
    </div>
  </section>
</template>

<style scoped>
.gpr { display: grid; gap: 1rem; padding: 1.15rem 1.2rem; border-radius: 1.2rem; background: linear-gradient(135deg, rgb(56 189 248 / 0.08), rgb(105 240 174 / 0.05)); border: 1px solid rgb(56 189 248 / 0.22); }
.gpr__head { display: flex; align-items: center; gap: 0.85rem; }
.gpr__head h3 { margin: 0; font-size: 1.05rem; font-weight: 900; }
.gpr__head p { margin: 0.15rem 0 0; font-size: 0.82rem; opacity: 0.75; }
.gpr__orb { position: relative; display: grid; place-items: center; width: 2.8rem; height: 2.8rem; flex: none; border-radius: 50%; color: #7dd3fc; background: rgb(56 189 248 / 0.12); }
.gpr__orb span { position: absolute; inset: -3px; border-radius: 50%; border: 2px solid transparent; border-top-color: #38bdf8; border-right-color: #69f0ae; animation: gpr-spin 1.1s linear infinite; }
.gpr__bar { height: 0.42rem; border-radius: 999px; overflow: hidden; background: rgb(255 255 255 / 0.07); }
.gpr__bar i { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, #38bdf8, #69f0ae); background-size: 200% 100%; animation: gpr-flow 2.4s linear infinite; transition: width 0.6s cubic-bezier(0.3, 0.8, 0.3, 1); }
.gpr__steps { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0.6rem; margin: 0; padding: 0; list-style: none; }
.gpr__steps li { position: relative; display: flex; gap: 0.6rem; align-items: flex-start; padding: 0.7rem; border-radius: 0.9rem; background: rgb(255 255 255 / 0.03); border: 1px solid rgb(255 255 255 / 0.07); transition: border-color 0.3s, background 0.3s, opacity 0.3s; }
.gpr__steps li[data-state="wait"] { opacity: 0.5; }
.gpr__steps li[data-state="active"] { border-color: rgb(56 189 248 / 0.5); background: rgb(56 189 248 / 0.08); }
.gpr__steps li[data-state="done"] { border-color: rgb(105 240 174 / 0.3); }
.gpr__steps strong { display: block; font-size: 0.86rem; font-weight: 850; }
.gpr__steps small { display: block; margin-top: 0.15rem; font-size: 0.75rem; line-height: 1.4; opacity: 0.72; word-break: break-word; }
.gpr__dot { display: grid; place-items: center; width: 1.8rem; height: 1.8rem; flex: none; border-radius: 50%; background: rgb(255 255 255 / 0.07); }
li[data-state="active"] .gpr__dot { color: #0b1220; background: #38bdf8; box-shadow: 0 0 0 0 rgb(56 189 248 / 0.6); animation: gpr-pulse 1.6s ease-out infinite; }
li[data-state="done"] .gpr__dot { color: #04140c; background: #69f0ae; }
.gpr__chips { display: flex; flex-wrap: wrap; gap: 0.4rem; }
.gpr__chips span { display: inline-flex; align-items: center; gap: 0.3rem; padding: 0.25rem 0.6rem; border-radius: 999px; font-size: 0.74rem; font-weight: 700; background: rgb(255 255 255 / 0.05); border: 1px solid rgb(255 255 255 / 0.08); opacity: 0.6; transition: all 0.3s; }
.gpr__chips span[data-status="writing"] { opacity: 1; border-color: rgb(56 189 248 / 0.55); color: #bae6fd; }
.gpr__chips span[data-status="done"] { opacity: 1; color: #bbf7d0; }
.gpr__chips span[data-status="done"] :deep(.v-icon) { color: #69f0ae; }
.gpr__chips span[data-status="failed"] { opacity: 1; color: #fecaca; }
.gpr__chips span[data-status="empty"] { opacity: 0.85; color: #fde68a; }
.gpr__spin { animation: gpr-spin 0.9s linear infinite; }
@keyframes gpr-spin { to { transform: rotate(360deg); } }
@keyframes gpr-flow { to { background-position: -200% 0; } }
@keyframes gpr-pulse { 0% { box-shadow: 0 0 0 0 rgb(56 189 248 / 0.55); } 70% { box-shadow: 0 0 0 9px rgb(56 189 248 / 0); } 100% { box-shadow: 0 0 0 0 rgb(56 189 248 / 0); } }
@media (max-width: 860px) {
  .gpr__steps { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
}
@media (max-width: 480px) {
  .gpr__steps { grid-template-columns: minmax(0, 1fr); }
}
@media (prefers-reduced-motion: reduce) {
  .gpr__orb span, .gpr__bar i, .gpr__spin, li[data-state="active"] .gpr__dot { animation: none; }
}
:global(.panel-shell[data-theme="light"] .gpr__steps li), :global(.panel-shell[data-theme="light"] .gpr__chips span) { background: rgb(15 23 42 / 0.03); border-color: rgb(15 23 42 / 0.1); }
:global(.panel-shell[data-theme="light"] .gpr__chips span[data-status="done"]) { color: #166534; }
:global(.panel-shell[data-theme="light"] .gpr__chips span[data-status="writing"]) { color: #075985; }
:global(.panel-shell[data-theme="light"] .gpr__bar) { background: rgb(15 23 42 / 0.08); }
</style>
