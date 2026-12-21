<script setup lang="ts">
/**
 * Yönetim → Dashboard (yalnızca site sahibi): sonu olmayan oyunlar listesi.
 * Bu oyunlar oynama süresiyle "bitti" sayılmaz (otomatik takip, bitirme senkronu). Listeden çıkarılan
 * oyun diğerleri gibi süresiyle değerlendirilir. Süreler IGDB oyuncu bildirimlerinden.
 */
type Times = { igdbId: number; cover: string | null; main: number | null; extra: number | null; full: number | null; count: number; manual: boolean; endlessNow: boolean } | null;
type Row = { key: string; name: string; added: boolean; active: boolean; times: Times };

const { $auth } = useNuxtApp() as any;
const rows = ref<Row[]>([]);
/** Kendi sayfasında açık gelir */
const props = defineProps<{ startOpen?: boolean }>();
const open = ref(!!props.startOpen);
const loading = ref(false);
const failed = ref(false);
const busy = ref<string | null>(null);
const q = ref("");
const newName = ref("");
const showRemoved = ref(true);

async function call<T>(body?: Record<string, unknown>): Promise<T> {
  const token = await $auth?.currentUser?.getIdToken?.();
  return (await $fetch("/api/admin/endless-games", { method: body ? "POST" : "GET", body, headers: { Authorization: `Bearer ${token || ""}` }, retry: 0 })) as T;
}

async function load() {
  loading.value = true;
  failed.value = false;
  try {
    rows.value = (await call<{ items: Row[] }>()).items;
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
}

function toggleOpen() {
  open.value = !open.value;
  if (open.value && !rows.value.length && !loading.value) void load();
}

async function change(action: "remove" | "restore" | "add", key?: string) {
  busy.value = key || "add";
  try {
    await call({ action, key, name: action === "add" ? newName.value : undefined });
    if (action === "add") newName.value = "";
    await load();
  } catch {
    failed.value = true;
  } finally {
    busy.value = null;
  }
}

const activeCount = computed(() => rows.value.filter((r) => r.active).length);
/** Süre verisi dolu olan önce: ana + yan + %100 (3), sonra oyuncu sayısı */
const filled = (t: Times) => (t ? [t.main, t.extra, t.full].filter((x) => x && x > 0).length * 1000 + Math.min(t.count, 999) : -1);
const shown = computed(() => {
  const s = q.value.trim().toLocaleLowerCase("tr");
  return rows.value
    .filter((r) => (showRemoved.value || r.active) && (!s || r.name.toLocaleLowerCase("tr").includes(s)))
    .sort((a, b) => Number(b.active) - Number(a.active) || filled(b.times) - filled(a.times) || a.name.localeCompare(b.name, "tr"));
});
const h = (v: number | null | undefined) => (v ? `${v < 10 ? Math.round(v * 10) / 10 : Math.round(v)} sa` : "—");
onMounted(() => {
  if (open.value) void load();
});
</script>

<template>
  <section class="aeg" aria-labelledby="aeg-title">
    <button type="button" class="aeg__head" :aria-expanded="open" @click="toggleOpen">
      <span class="aeg__chip"><v-icon icon="mdi-infinity" size="14" /> Sonu olmayan oyunlar</span>
      <span class="aeg__sum">
        <strong id="aeg-title">{{ rows.length ? activeCount : "~70" }}</strong>
        oyun süresiyle "bitti" sayılmıyor
      </span>
      <v-icon :icon="open ? 'mdi-chevron-up' : 'mdi-chevron-down'" size="20" class="aeg__caret" />
    </button>

    <div v-if="open" class="aeg__body">
      <p class="aeg__muted">
        Bu oyunlar otomatik takipte ve bitirme senkronunda bitmiş sayılmaz. Listeden çıkardığın oyun diğerleri gibi ana hikâye süresiyle değerlendirilir.
        Süreler IGDB'ye bildiren oyunculardan gelir; IGDB oyunu yalnızca çok oyunculu görüyorsa listeden çıkarsan da süresiz kalır.
      </p>

      <div class="aeg__tools">
        <label class="aeg__search">
          <v-icon icon="mdi-magnify" size="16" />
          <input v-model="q" type="search" placeholder="Oyun ara" aria-label="Oyun ara" />
        </label>
        <label class="aeg__check"><input v-model="showRemoved" type="checkbox" /> Çıkarılanları da göster</label>
        <form class="aeg__add" @submit.prevent="newName.trim() && change('add')">
          <input v-model="newName" type="text" maxlength="120" placeholder="Listeye oyun ekle (tam adı)" aria-label="Listeye oyun ekle" />
          <button type="submit" class="aeg__btn" :disabled="!newName.trim() || busy === 'add'">
            <v-icon icon="mdi-plus" size="16" /> Ekle
          </button>
        </form>
      </div>

      <div v-if="loading && !rows.length" class="aeg__skel" aria-hidden="true">
        <span v-for="n in 6" :key="n" />
      </div>
      <p v-else-if="failed" class="aeg__muted">Liste şu an alınamadı.</p>
      <ul v-else class="aeg__grid">
        <li v-for="r in shown" :key="r.key" class="aeg__card" :class="{ 'aeg__card--off': !r.active }">
          <span class="aeg__cover">
            <img v-if="r.times?.cover" :src="r.times.cover" alt="" loading="lazy" referrerpolicy="no-referrer" />
            <v-icon v-else icon="mdi-gamepad-variant-outline" size="20" />
          </span>
          <div class="aeg__info">
            <p class="aeg__title">
              <span class="aeg__name">{{ r.name }}</span>
              <span v-if="r.added" class="aeg__tag">eklendi</span>
              <span v-if="!r.active" class="aeg__tag aeg__tag--off">listede değil</span>
              <span v-if="!r.active && r.times?.endlessNow" class="aeg__tag aeg__tag--warn" title="IGDB oyunu yalnızca çok oyunculu görüyor">IGDB: süresiz</span>
            </p>
            <div class="aeg__chips">
              <span class="aeg__time" :class="{ 'aeg__time--none': !r.times?.main }">
                <v-icon icon="mdi-flag-checkered" size="12" /> Ana <b>{{ h(r.times?.main) }}</b>
              </span>
              <span class="aeg__time" :class="{ 'aeg__time--none': !r.times?.extra }">
                <v-icon icon="mdi-map-marker-path" size="12" /> Ana + yan <b>{{ h(r.times?.extra) }}</b>
              </span>
              <span class="aeg__time" :class="{ 'aeg__time--none': !r.times?.full }">
                <v-icon icon="mdi-trophy-outline" size="12" /> %100 <b>{{ h(r.times?.full) }}</b>
              </span>
              <span class="aeg__src" :class="{ 'aeg__src--hltb': r.times?.manual }">
                <template v-if="r.times?.manual"><v-icon icon="mdi-pencil" size="11" /> HLTB (elle)</template>
                <template v-else-if="r.times?.count"><v-icon icon="mdi-account-group-outline" size="12" /> {{ r.times.count }} oyuncu</template>
                <template v-else-if="r.times">süre verisi yok</template>
                <template v-else>IGDB'de bulunamadı</template>
              </span>
            </div>
          </div>
          <button
            v-if="r.active"
            type="button"
            class="aeg__btn aeg__btn--ghost"
            :disabled="busy === r.key"
            :title="'Listeden çıkar: süresiyle bitmiş sayılabilir'"
            @click="change('remove', r.key)"
          >
            <v-icon icon="mdi-minus-circle-outline" size="15" /> Çıkar
          </button>
          <button v-else type="button" class="aeg__btn aeg__btn--ghost aeg__btn--back" :disabled="busy === r.key" @click="change('restore', r.key)">
            <v-icon icon="mdi-undo" size="15" /> Geri al
          </button>
        </li>
        <li v-if="!shown.length" class="aeg__muted aeg__empty">Eşleşen oyun yok.</li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.aeg {
  margin-top: 0.85rem;
  border-radius: 1.05rem;
  border: 1px solid color-mix(in srgb, #f59e0b 26%, transparent);
  background:
    radial-gradient(120% 140% at 100% 0%, rgb(245 158 11 / 0.1), transparent 55%),
    var(--panel-card, #0c1220);
}
.aeg__head {
  display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; width: 100%;
  padding: 0.95rem 1.05rem; text-align: left; color: inherit;
}
.aeg__chip {
  display: inline-flex; align-items: center; gap: 0.3rem;
  padding: 0.22rem 0.6rem; border-radius: 999px;
  background: rgb(245 158 11 / 0.16); color: color-mix(in oklab, #fcd34d var(--tk, 100%), #a16207);
  font-size: 0.72rem; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase;
}
.aeg__sum { flex: 1; font-size: 0.88rem; opacity: 0.85; }
.aeg__sum strong { font-size: 1.15rem; font-weight: 900; margin-right: 0.2rem; }
.aeg__caret { opacity: 0.6; }
.aeg__body { display: grid; gap: 0.75rem; padding: 0 1.05rem 1.05rem; }
.aeg__muted { margin: 0; font-size: 0.8rem; opacity: 0.7; }
.aeg__tools { display: flex; align-items: center; gap: 0.6rem; flex-wrap: wrap; }
.aeg__search, .aeg__add {
  display: flex; align-items: center; gap: 0.4rem;
  padding: 0.3rem 0.35rem 0.3rem 0.65rem; border-radius: 0.7rem;
  background: rgb(148 163 184 / 0.08); border: 1px solid rgb(148 163 184 / 0.14);
}
.aeg__search { min-width: 12rem; padding-right: 0.65rem; }
.aeg__add { flex: 1; min-width: 16rem; }
.aeg__search input, .aeg__add input { flex: 1; min-width: 0; background: none; border: 0; outline: none; color: inherit; font-size: 0.85rem; }
.aeg__check { display: inline-flex; align-items: center; gap: 0.35rem; font-size: 0.8rem; opacity: 0.8; }
.aeg__btn {
  display: inline-flex; align-items: center; gap: 0.25rem; white-space: nowrap;
  height: 1.9rem; padding: 0 0.7rem; border-radius: 0.55rem;
  font-size: 0.78rem; font-weight: 800; color: #1c1300; background: #f59e0b;
}
.aeg__btn:disabled { opacity: 0.45; }
.aeg__btn--ghost { color: inherit; background: transparent; border: 1px solid rgb(148 163 184 / 0.22); }
.aeg__btn--ghost:hover:not(:disabled) { border-color: rgb(245 158 11 / 0.6); color: #f59e0b; }
.aeg__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(26rem, 1fr));
  gap: 0.5rem;
  max-height: 34rem;
  overflow-y: auto;
  margin: 0;
  padding: 0 0.15rem 0 0;
  list-style: none;
}
.aeg__card {
  display: flex; align-items: center; gap: 0.75rem; min-width: 0;
  padding: 0.55rem 0.65rem; border-radius: 0.85rem;
  border: 1px solid rgb(148 163 184 / 0.12);
  background: rgb(148 163 184 / 0.05);
  transition: border-color 0.15s ease, background 0.15s ease;
}
.aeg__card:hover { border-color: rgb(245 158 11 / 0.35); background: rgb(245 158 11 / 0.05); }
.aeg__card--off { opacity: 0.6; border-style: dashed; }
.aeg__card--off:hover { opacity: 0.9; }
.aeg__cover {
  flex: none; display: grid; place-items: center;
  width: 2.75rem; height: 3.65rem; border-radius: 0.5rem; overflow: hidden;
  background: rgb(148 163 184 / 0.12); opacity: 0.95;
}
.aeg__cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.aeg__info { flex: 1; min-width: 0; display: grid; gap: 0.35rem; }
.aeg__title { margin: 0; display: flex; align-items: center; flex-wrap: wrap; gap: 0.3rem; }
.aeg__name { font-weight: 800; font-size: 0.9rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.aeg__chips { display: flex; flex-wrap: wrap; gap: 0.3rem; }
.aeg__time, .aeg__src {
  display: inline-flex; align-items: center; gap: 0.25rem;
  padding: 0.12rem 0.5rem; border-radius: 999px; font-size: 0.7rem; white-space: nowrap;
}
.aeg__time { background: rgb(245 158 11 / 0.12); color: color-mix(in oklab, #fde68a var(--tk, 100%), #92400e); }
.aeg__time b { font-weight: 800; }
.aeg__time--none { background: rgb(148 163 184 / 0.1); color: inherit; opacity: 0.55; }
.aeg__src { background: rgb(148 163 184 / 0.1); opacity: 0.8; }
.aeg__src--hltb { background: rgb(124 156 255 / 0.16); color: color-mix(in oklab, #b9c8ff var(--tk, 100%), #3346a8); opacity: 1; }
.aeg__btn--back { border-color: rgb(105 240 174 / 0.4); }
.aeg__empty { grid-column: 1 / -1; text-align: center; padding: 1rem; }
.aeg__skel { display: grid; gap: 0.4rem; }
.aeg__skel span { height: 2.1rem; border-radius: 0.55rem; background: rgb(148 163 184 / 0.1); animation: aeg-pulse 1.4s ease-in-out infinite; }
@keyframes aeg-pulse { 50% { opacity: 0.5; } }
@media (prefers-reduced-motion: reduce) { .aeg__skel span { animation: none; } }
@media (max-width: 700px) {
  .aeg__grid { grid-template-columns: 1fr; }
  .aeg__search, .aeg__add { min-width: 0; flex-basis: 100%; }
}
</style>
