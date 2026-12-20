<script setup lang="ts">
/** Bir oyuncunun tüm rozetleri: kategori kategori, kazanılanlar renkli, diğerleri kilitli. */
import BadgeMedal from "~/components/badges/BadgeMedal.vue";
import { BADGE_CATEGORIES, badgeDesc, badgesFor, isSingle, TIER_NAMES, type BadgeDef, type BadgeMap } from "~/utils/badges/badges";

const props = defineProps<{ uid: string; map: BadgeMap; name: string; level: number }>();
const emit = defineEmits<{ pick: [id: string] }>();
const open = defineModel<boolean>({ required: true });

const tierOf = (d: BadgeDef) => props.map[d.id]?.t || 0;
const all = computed(() => badgesFor(props.uid));
const earned = computed(() => all.value.filter((d) => tierOf(d) > 0).length);
const groups = computed(() =>
  BADGE_CATEGORIES.map((c) => ({ ...c, items: all.value.filter((d) => d.category === c.id).sort((a, b) => tierOf(b) - tierOf(a)) })).filter((c) => c.items.length)
);
const sub = (d: BadgeDef) => {
  const t = tierOf(d);
  if (!t) return badgeDesc(d, 0);
  return isSingle(d) ? tt("Kazanıldı") : TIER_NAMES[t];
};
</script>

<template>
  <v-dialog v-model="open" max-width="820" scrollable>
    <div class="abd">
      <header>
        <div>
          <h2>{{ name }} {{ tt("· Rozetler") }}</h2>
          <p>{{ tt("Seviye") }} {{ level }} · {{ all.length }} {{ tt("rozetten") }} {{ earned }} {{ tt("tanesi kazanıldı") }}</p>
        </div>
        <button type="button" :aria-label="tt('Kapat')" @click="open = false"><v-icon icon="mdi-close" size="22" /></button>
      </header>
      <div class="abd__body">
        <section v-for="c in groups" :key="c.id">
          <h3>{{ c.name }}</h3>
          <ul>
            <li v-for="d in c.items" :key="d.id">
              <button type="button" :class="{ off: !tierOf(d) }" @click="emit('pick', d.id)">
                <BadgeMedal :id="d.id" :t="tierOf(d)" :size="48" :locked="!tierOf(d)" :title="false" />
                <span><b>{{ d.name }}</b><small>{{ sub(d) }}</small></span>
                <v-icon v-if="!tierOf(d)" icon="mdi-lock" size="15" :aria-label="tt('Kilitli')" />
              </button>
            </li>
          </ul>
        </section>
      </div>
    </div>
  </v-dialog>
</template>

<style scoped>
.abd { display: flex; flex-direction: column; overflow: hidden; max-height: 86vh; border: 1px solid rgb(148 163 184 / 0.25); border-radius: 1.1rem; background: color-mix(in srgb, #0a0f18 var(--dk), #fff); color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a); font-family: "Montserrat", ui-sans-serif, system-ui, sans-serif; }
.abd header { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 1.1rem 1.25rem; border-bottom: 1px solid rgb(148 163 184 / 0.16); }
.abd h2 { margin: 0; font-size: 1.15rem; font-weight: 800; }
.abd header p { margin: 0.15rem 0 0; color: color-mix(in oklab, #a7b2c2 var(--tk), #0b1220); font-size: 0.86rem; }
.abd header button { display: grid; flex: none; place-items: center; width: 2.5rem; height: 2.5rem; border-radius: 0.65rem; }
.abd header button:hover { background: rgb(148 163 184 / 0.16); }
.abd__body { display: grid; gap: 1.4rem; overflow-y: auto; padding: 1.1rem 1.25rem 1.4rem; }
.abd h3 { margin: 0 0 0.6rem; color: color-mix(in oklab, #a7b2c2 var(--tk), #0b1220); font-size: 0.86rem; font-weight: 700; }
.abd ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr)); gap: 0.5rem; margin: 0; padding: 0; list-style: none; }
.abd li button { display: flex; align-items: center; gap: 0.75rem; width: 100%; height: 100%; padding: 0.6rem 0.75rem; border-radius: 0.8rem; background: rgb(148 163 184 / 0.1); text-align: left; transition: background 0.15s ease; }
.abd li button:hover { background: rgb(148 163 184 / 0.2); }
.abd li button.off { background: rgb(148 163 184 / 0.05); color: color-mix(in oklab, #a7b2c2 var(--tk), #0b1220); }
.abd li span:not(.bmd) { flex: 1; min-width: 0; }
.abd b { display: block; font-size: 0.9rem; font-weight: 700; }
.abd small { display: block; color: color-mix(in oklab, #a7b2c2 var(--tk), #0b1220); font-size: 0.78rem; line-height: 1.35; }
.abd button:focus-visible { outline: 2px solid color-mix(in srgb, #34d399 var(--gk), var(--gb)); outline-offset: 2px; }
</style>
