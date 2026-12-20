<script setup lang="ts">
import { usePwaInstall } from "~/composables/ui/usePwaInstall";

/** Anasayfada kalıcı "Uygulamayı yükle" butonu — yüklenebiliyorsa doğrudan pencere, değilse adım adım anlatım */
const {
  installed,
  canPrompt,
  isIos,
  isAndroid,
  isFirefox,
  isSafariDesktop,
  install,
} = usePwaInstall();

const mounted = ref(false);
const helpOpen = ref(false);
const busy = ref(false);

onMounted(() => {
  mounted.value = true;
});

const visible = computed(() => mounted.value && !installed.value);

const isMobile = computed(() => isIos || isAndroid);

/** Telefonda "Ana ekrana ekle", bilgisayarda "Masaüstüne yükle" */
const title = computed(() =>
  isMobile.value ? "Ana ekrana ekle" : "Masaüstüne yükle"
);
const hint = computed(() => {
  if (isIos) return "Paylaş menüsünden · uygulama gibi açılır";
  if (isAndroid) return "Ücretsiz · uygulama gibi açılır";
  return "Ücretsiz · ayrı pencerede açılır";
});

async function onClick() {
  if (busy.value) return;
  if (canPrompt.value) {
    busy.value = true;
    const res = await install();
    busy.value = false;
    if (res === "unavailable") helpOpen.value = true;
    return;
  }
  helpOpen.value = true;
}

type Step = { icon: string; text: string };
const steps = computed<Step[]>(() => {
  if (isIos) {
    return [
      { icon: "mdi-export-variant", text: "Tarayıcının altındaki (ya da üstündeki) Paylaş düğmesine dokun." },
      { icon: "mdi-plus-box-outline", text: "Listeden “Ana Ekrana Ekle”yi seç." },
      { icon: "mdi-check-circle-outline", text: "“Ekle”ye dokun. npmrungame ana ekranında uygulama gibi açılır." },
    ];
  }
  if (isAndroid) {
    return [
      { icon: "mdi-dots-vertical", text: "Tarayıcı menüsünü (⋮) aç." },
      { icon: "mdi-cellphone-arrow-down", text: "“Uygulamayı yükle” ya da “Ana ekrana ekle”yi seç." },
      { icon: "mdi-check-circle-outline", text: "Onayla. npmrungame ana ekranında uygulama gibi açılır." },
    ];
  }
  if (isSafariDesktop) {
    return [
      { icon: "mdi-apple-safari", text: "Safari’de menüden Dosya → “Dock’a Ekle”yi seç." },
      { icon: "mdi-check-circle-outline", text: "Adı onayla. npmrungame ayrı pencerede, Dock’tan açılır." },
    ];
  }
  if (isFirefox) {
    return [
      { icon: "mdi-alert-circle-outline", text: "Firefox masaüstünde uygulama yüklemeyi desteklemiyor." },
      { icon: "mdi-google-chrome", text: "Siteyi Chrome ya da Edge ile aç; sonra bu düğme tek tıkla yükler." },
    ];
  }
  return [
    { icon: "mdi-web", text: "Adres çubuğunun sağındaki yükle simgesine (⊕ / monitör) tıkla." },
    { icon: "mdi-dots-vertical", text: "Simge yoksa tarayıcı menüsünden (⋮) “npmrungame’i yükle” ya da Edge’de “Uygulamalar → Bu siteyi uygulama olarak yükle”yi seç." },
    { icon: "mdi-check-circle-outline", text: "Onayla. Masaüstü kısayolu ve ayrı bir pencere oluşur." },
  ];
});
</script>

<template>
  <div v-if="visible" class="pib">
    <button
      type="button"
      class="pib__btn"
      :disabled="busy"
      aria-haspopup="dialog"
      @click="onClick"
    >
      <span class="pib__icon" aria-hidden="true">
        <v-icon
          :icon="isMobile ? 'mdi-cellphone-arrow-down' : 'mdi-download'"
          size="20"
        />
      </span>
      <span class="pib__copy">
        <strong>{{ title }}</strong>
        <small>{{ hint }}</small>
      </span>
    </button>

    <v-dialog v-model="helpOpen" max-width="440">
      <div class="pib-dlg" role="dialog" aria-label="Uygulamayı yükle">
        <header class="pib-dlg__head">
          <img
            src="/pwa/icon-192.png"
            alt=""
            width="44"
            height="44"
            class="pib-dlg__logo"
          />
          <div>
            <h2>
              {{ isMobile ? "npmrungame’i ana ekrana ekle" : "npmrungame’i masaüstüne yükle" }}
            </h2>
            <p>
              {{
                isMobile
                  ? "Ana ekrandaki simgeye dokunarak uygulama gibi aç."
                  : "Masaüstü kısayolundan tek tıkla, ayrı pencerede aç."
              }}
            </p>
          </div>
        </header>
        <ol class="pib-dlg__steps">
          <li v-for="(s, i) in steps" :key="i">
            <span class="pib-dlg__ico"><v-icon :icon="s.icon" size="18" /></span>
            <span>{{ s.text }}</span>
          </li>
        </ol>
        <button type="button" class="pib-dlg__close" @click="helpOpen = false">
          Tamam
        </button>
      </div>
    </v-dialog>
  </div>
</template>

<style scoped>
.pib {
  margin-top: 0.95rem;
  animation: pib-rise 0.7s ease 0.28s both;
}

.pib__btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 0.8rem;
  padding: 0.6rem 1.25rem 0.6rem 0.65rem;
  border-radius: 999px;
  border: 1px solid rgba(52, 211, 153, 0.35);
  background:
    linear-gradient(135deg, rgba(52, 211, 153, 0.14), rgba(59, 130, 246, 0.1)),
    rgba(8, 14, 24, 0.6);
  color: #e8eef7;
  text-align: left;
  cursor: pointer;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.28);
  transition:
    transform 0.2s ease,
    border-color 0.2s ease,
    box-shadow 0.2s ease;
}

.pib__btn:hover {
  transform: translateY(-2px);
  border-color: rgba(110, 231, 183, 0.65);
  box-shadow:
    0 0 0 1px rgba(52, 211, 153, 0.25),
    0 14px 34px rgba(16, 185, 129, 0.25);
}

.pib__btn:disabled {
  opacity: 0.7;
  cursor: progress;
}

.pib__icon {
  display: grid;
  place-items: center;
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 999px;
  background: linear-gradient(135deg, #6ee7b7, #059669);
  color: #04150e;
  flex-shrink: 0;
}

.pib__copy {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}

.pib__copy strong {
  font-size: 0.95rem;
  font-weight: 800;
  letter-spacing: -0.01em;
}

.pib__copy small {
  font-size: 0.72rem;
  font-weight: 650;
  color: #94a3b8;
}

.pib-dlg {
  padding: 1.25rem 1.25rem 1.1rem;
  border-radius: 1.1rem;
  border: 1px solid rgba(52, 211, 153, 0.3);
  background: #0a1019;
  color: #e8eef7;
}

.pib-dlg__head {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  margin-bottom: 1rem;
}

.pib-dlg__logo {
  border-radius: 0.8rem;
}

.pib-dlg__head h2 {
  margin: 0;
  font-size: 1.1rem;
  font-weight: 800;
}

.pib-dlg__head p {
  margin: 0.15rem 0 0;
  font-size: 0.8rem;
  color: #94a3b8;
}

.pib-dlg__steps {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.65rem;
}

.pib-dlg__steps li {
  display: flex;
  align-items: flex-start;
  gap: 0.7rem;
  padding: 0.7rem 0.8rem;
  border-radius: 0.85rem;
  border: 1px solid rgba(148, 163, 184, 0.16);
  background: rgba(255, 255, 255, 0.03);
  font-size: 0.86rem;
  line-height: 1.4;
}

.pib-dlg__ico {
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  flex-shrink: 0;
  border-radius: 0.6rem;
  background: rgba(52, 211, 153, 0.14);
  color: #6ee7b7;
}

.pib-dlg__close {
  width: 100%;
  margin-top: 1rem;
  min-height: 2.6rem;
  border-radius: 0.8rem;
  border: 1px solid rgba(52, 211, 153, 0.4);
  background: rgba(52, 211, 153, 0.14);
  color: #6ee7b7;
  font-weight: 800;
  cursor: pointer;
}

@keyframes pib-rise {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .pib {
    animation: none;
  }
}
</style>
