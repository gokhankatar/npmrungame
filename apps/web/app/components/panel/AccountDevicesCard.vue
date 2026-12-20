<script setup lang="ts">
/** Hesap sayfası: hangi cihazlarda giriş açık; uzaktan kapatma */
import type { DeviceRow } from "../../../../../packages/shared/src/session";
import { authErrorMessage } from "~/composables/auth/useAuth";
import { deviceOf } from "~/utils/auth/deviceName";
import { dateLocale } from "~/utils/tt";

const { $auth } = useNuxtApp();
const rows = ref<DeviceRow[] | null>(null);
const error = ref("");
/** Kapatılmakta olan cihaz; "all" hepsi */
const busy = ref("");

const fail = (e: any) => (error.value = authErrorMessage(e?.code, tt("İşlem yapılamadı. Yeniden dene.")));
async function load() {
  error.value = "";
  try {
    rows.value = await $auth.authed<DeviceRow[]>("GET", "devices");
  } catch (e) {
    fail(e);
  }
}
onMounted(load);

const list = computed(() =>
  [...(rows.value ?? [])]
    .sort((a, b) => Number(b.current) - Number(a.current) || b.lastSeenAtMs - a.lastSeenAtMs)
    .map((d) => {
      const k = deviceOf(d.userAgent);
      const where = k.app ? tt("npmrungame uygulaması") : k.browser;
      return { ...d, icon: k.icon, name: [k.os, where].filter(Boolean).join(" · ") || tt("Bilinmeyen cihaz"), seen: seenText(d) };
    })
);

function seenText(d: DeviceRow) {
  if (d.current) return tt("Bu cihaz");
  const min = Math.floor((Date.now() - d.lastSeenAtMs) / 60_000);
  // Açık sayfa jetonunu 10 dakikada bir yeniler
  if (min < 12) return tt("Şu an açık");
  if (min < 60) return tt("{0} dakika önce", [min]);
  if (min < 24 * 60) return tt("{0} saat önce", [Math.floor(min / 60)]);
  return new Date(d.lastSeenAtMs).toLocaleDateString(dateLocale(), { day: "numeric", month: "long", year: "numeric" });
}

async function close(d: { id: string; name: string }) {
  busy.value = d.id;
  error.value = "";
  try {
    await $auth.authed("DELETE", `devices?id=${encodeURIComponent(d.id)}`);
    rows.value = (rows.value ?? []).filter((r) => r.id !== d.id);
  } catch (e) {
    fail(e);
  } finally {
    busy.value = "";
  }
}

async function closeAll() {
  if (!window.confirm(tt("Bu cihaz dahil bütün cihazlardan çıkış yapılacak. Devam edilsin mi?"))) return;
  busy.value = "all";
  error.value = "";
  try {
    await $auth.authed("DELETE", "devices");
    await $auth.signOut();
    await navigateTo("/auth/login");
  } catch (e) {
    fail(e);
  } finally {
    busy.value = "";
  }
}
</script>

<template>
  <section aria-labelledby="devices-title">
    <h2 id="devices-title" class="dev__title">{{ tt("Giriş yapılan cihazlar") }}</h2>
    <p class="dev__hint">{{ tt("Tanımadığın bir cihaz varsa çıkış yaptır ve şifreni değiştir.") }}</p>

    <p v-if="!rows && !error" class="dev__hint">{{ tt("Yükleniyor…") }}</p>
    <ul v-else class="dev__list">
      <li v-for="d in list" :key="d.id" class="dev__row">
        <v-icon :icon="d.icon" size="24" class="dev__ico" />
        <div class="dev__copy">
          <strong>{{ d.name }}</strong>
          <span :class="{ dev__here: d.current }">{{ d.seen }}</span>
        </div>
        <button v-if="!d.current" type="button" class="dev__btn" :disabled="!!busy" :aria-label="`${d.name}: ${tt('Çıkış yaptır')}`" @click="close(d)">
          {{ busy === d.id ? tt("Kapatılıyor…") : tt("Çıkış yaptır") }}
        </button>
      </li>
    </ul>

    <p v-if="error" class="dev__err" role="alert">{{ error }}</p>
    <button v-if="rows" type="button" class="dev__btn dev__btn--all" :disabled="!!busy" @click="closeAll">
      <v-icon icon="mdi-logout" size="18" />
      {{ tt("Tüm cihazlardan çık") }}
    </button>
  </section>
</template>

<style scoped>
.dev__title {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 800;
}
.dev__hint {
  margin: 0.4rem 0 0;
  color: rgb(var(--ink) / calc(0.66 + var(--ia)));
  font-size: 0.88rem;
  line-height: 1.5;
}
.dev__list {
  margin: 0.75rem 0 1rem;
  padding: 0;
  list-style: none;
}
.dev__row {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  padding: 0.8rem 0;
  border-bottom: 1px solid rgb(var(--ink) / 0.1);
}
.dev__ico {
  flex: none;
  opacity: 0.8;
}
.dev__copy {
  flex: 1;
  min-width: 0;
}
.dev__copy strong,
.dev__copy span {
  display: block;
}
.dev__copy strong {
  font-size: 0.94rem;
  font-weight: 700;
}
.dev__copy span {
  margin-top: 0.1rem;
  color: rgb(var(--ink) / calc(0.62 + var(--ia)));
  font-size: 0.82rem;
}
.dev__copy .dev__here {
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
  font-weight: 700;
}
.dev__btn {
  flex: none;
  min-height: 2.5rem;
  padding: 0 0.9rem;
  border-radius: 0.7rem;
  border: 1px solid rgb(var(--ink) / 0.18);
  background: transparent;
  color: inherit;
  font-size: 0.84rem;
  font-weight: 700;
  cursor: pointer;
}
.dev__btn:hover {
  background: rgb(var(--ink) / 0.06);
}
.dev__btn:disabled {
  opacity: 0.55;
  cursor: default;
}
.dev__btn--all {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  border-color: rgb(239 68 68 / 0.5);
  color: color-mix(in oklab, #fca5a5 var(--tn), #b91c1c);
}
.dev__err {
  margin: 0 0 0.75rem;
  color: color-mix(in oklab, #fca5a5 var(--tn), #b91c1c);
  font-size: 0.88rem;
}
</style>
