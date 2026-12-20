<script setup lang="ts">
import { usePwaInstall } from "~/composables/ui/usePwaInstall";
import { isWindowsBrowser, useAppDownload } from "~/composables/ui/useAppDownload";
import { desktopApp } from "~/utils/desktop/desktopApp";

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

/** Windows'ta kendi uygulamamız var, tarayıcı kısayolu yerine o önerilir */
const isWindows = isWindowsBrowser();
const { released, load, start } = useAppDownload();
const mounted = ref(false);
const helpOpen = ref(false);
const busy = ref(false);

onMounted(async () => {
  if (isWindows) await load();
  mounted.value = true;
});

/** Windows'ta eski kısayoldan bakan da uygulamayı görsün */
const visible = computed(() => mounted.value && !desktopApp() && (isWindows || !installed.value));

const isMobile = computed(() => isIos || isAndroid);

/** Telefonda "Ana ekrana ekle", bilgisayarda "Masaüstüne yükle" */
const title = computed(() =>
  isWindows ? (released.value ? tt("Masaüstü uygulamamızı indir") : tt("Masaüstü uygulamamız geliyor")) : isMobile.value ? tt("Ana ekrana ekle") : tt("Masaüstüne yükle")
);
const hint = computed(() => {
  if (isWindows) return released.value ? tt("Ücretsiz · Windows için") : tt("Windows için hazırlanıyor");
  if (isIos) return tt("Paylaş menüsünden · uygulama gibi açılır");
  if (isAndroid) return tt("Ücretsiz · uygulama gibi açılır");
  return tt("Ücretsiz · ayrı pencerede açılır");
});

async function onClick() {
  if (isWindows) {
    // Önce kurulum adımları açılsın, indirme onun üstünde başlasın
    await navigateTo("/indir");
    if (released.value) start();
    return;
  }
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
      { icon: "mdi-export-variant", text: tt("Tarayıcının altındaki (ya da üstündeki) Paylaş düğmesine dokun.") },
      { icon: "mdi-plus-box-outline", text: tt("Listeden “Ana Ekrana Ekle”yi seç.") },
      { icon: "mdi-check-circle-outline", text: tt("“Ekle”ye dokun. npmrungame ana ekranında uygulama gibi açılır.") },
    ];
  }
  if (isAndroid) {
    return [
      { icon: "mdi-dots-vertical", text: tt("Tarayıcı menüsünü (⋮) aç.") },
      { icon: "mdi-cellphone-arrow-down", text: tt("“Uygulamayı yükle” ya da “Ana ekrana ekle”yi seç.") },
      { icon: "mdi-check-circle-outline", text: tt("Onayla. npmrungame ana ekranında uygulama gibi açılır.") },
    ];
  }
  if (isSafariDesktop) {
    return [
      { icon: "mdi-apple-safari", text: tt("Safari’de menüden Dosya → “Dock’a Ekle”yi seç.") },
      { icon: "mdi-check-circle-outline", text: tt("Adı onayla. npmrungame ayrı pencerede, Dock’tan açılır.") },
    ];
  }
  if (isFirefox) {
    return [
      { icon: "mdi-alert-circle-outline", text: tt("Firefox masaüstünde uygulama yüklemeyi desteklemiyor.") },
      { icon: "mdi-google-chrome", text: tt("Siteyi Chrome ya da Edge ile aç; sonra bu düğme tek tıkla yükler.") },
    ];
  }
  return [
    { icon: "mdi-web", text: tt("Adres çubuğunun sağındaki yükle simgesine (⊕ / monitör) tıkla.") },
    { icon: "mdi-dots-vertical", text: tt("Simge yoksa tarayıcı menüsünden (⋮) “npmrungame’i yükle” ya da Edge’de “Uygulamalar → Bu siteyi uygulama olarak yükle”yi seç.") },
    { icon: "mdi-check-circle-outline", text: tt("Onayla. Masaüstü kısayolu ve ayrı bir pencere oluşur.") },
  ];
});
</script>

<template>
  <div v-if="visible" class="pib">
    <button
      type="button"
      class="pib__btn"
      :disabled="busy"
      :aria-haspopup="isWindows ? undefined : 'dialog'"
      @click="onClick"
    >
      <span class="pib__icon" aria-hidden="true">
        <v-icon
          :icon="isWindows ? 'mdi-microsoft-windows' : isMobile ? 'mdi-cellphone-arrow-down' : 'mdi-download'"
          size="20"
        />
      </span>
      <span class="pib__copy">
        <strong>{{ title }}</strong>
        <small>{{ hint }}</small>
      </span>
      <span v-if="isWindows" class="pib__new">{{ released ? tt("Yeni") : tt("Yakında") }}</span>
    </button>

    <v-dialog v-model="helpOpen" max-width="440">
      <div class="pib-dlg" role="dialog" :aria-label="tt('Uygulamayı yükle')">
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
              {{ isMobile ? tt("npmrungame’i ana ekrana ekle") : tt("npmrungame’i masaüstüne yükle") }}
            </h2>
            <p>
              {{
                isMobile
                  ? tt("Ana ekrandaki simgeye dokunarak uygulama gibi aç.")
                  : tt("Masaüstü kısayolundan tek tıkla, ayrı pencerede aç.")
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
          {{ tt("Tamam") }}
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
  max-width: 100%;
  align-items: center;
  gap: 0.8rem;
  padding: 0.6rem 1.25rem 0.6rem 0.65rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, rgba(52, 211, 153, 0.35) var(--gk), rgb(37 99 235 / 0.35));
  background:
    linear-gradient(135deg, color-mix(in srgb, rgba(52, 211, 153, 0.14) var(--gk), rgb(37 99 235 / 0.14)), rgba(59, 130, 246, 0.1)),
    color-mix(in srgb, rgba(8, 14, 24, 0.6) var(--dk), rgb(255 255 255 / 0.6));
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  text-align: left;
  cursor: pointer;
  box-shadow: 0 10px 28px rgb(0 0 0 / calc(0.28 * var(--sh)));
  transition:
    transform 0.2s ease,
    border-color 0.2s ease,
    box-shadow 0.2s ease;
}

.pib__btn:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, rgba(110, 231, 183, 0.65) var(--gk), rgb(37 99 235 / 0.65));
  box-shadow:
    0 0 0 1px color-mix(in srgb, rgba(52, 211, 153, 0.25) var(--gk), rgb(37 99 235 / 0.25)),
    0 14px 34px color-mix(in srgb, rgba(16, 185, 129, 0.25) var(--gk), rgb(37 99 235 / 0.25));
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
  background: linear-gradient(135deg, color-mix(in srgb, #6ee7b7 var(--gk), var(--gb)), color-mix(in srgb, #059669 var(--gk), var(--gb)));
  color: color-mix(in srgb, #04150e var(--gk), #fff);
  flex-shrink: 0;
}

.pib__new {
  position: relative;
  flex: none;
  overflow: hidden;
  margin-left: 0.35rem;
  padding: 0.3rem 0.7rem;
  border-radius: 999px;
  background: color-mix(in srgb, #34d399 var(--gk), var(--gb));
  color: color-mix(in srgb, #04150e var(--gk), #fff);
  font-size: 0.74rem;
  font-weight: 850;
  white-space: nowrap;
  animation: pib-pulse 2.4s ease-out infinite;
}

/* Üstünden geçen ışık */
.pib__new::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(105deg, transparent 35%, rgb(255 255 255 / 0.65) 50%, transparent 65%);
  animation: pib-shine 2.4s ease-in-out infinite;
}

@keyframes pib-pulse {
  from {
    box-shadow: 0 0 0 0 color-mix(in srgb, rgb(52 211 153 / 0.55) var(--gk), rgb(37 99 235 / 0.5));
  }
  60%,
  to {
    box-shadow: 0 0 0 0.6rem transparent;
  }
}

@keyframes pib-shine {
  from {
    transform: translateX(-100%);
  }
  55%,
  to {
    transform: translateX(100%);
  }
}

.pib__copy {
  min-width: 0;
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
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}

.pib-dlg {
  padding: 1.25rem 1.25rem 1.1rem;
  border-radius: 1.1rem;
  border: 1px solid color-mix(in srgb, rgba(52, 211, 153, 0.3) var(--gk), rgb(37 99 235 / 0.3));
  background: color-mix(in srgb, #0a1019 var(--dk), #fff);
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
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
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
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
  background: rgb(var(--ink) / 0.03);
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
  background: color-mix(in srgb, rgba(52, 211, 153, 0.14) var(--gk), rgb(37 99 235 / 0.14));
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
}

.pib-dlg__close {
  width: 100%;
  margin-top: 1rem;
  min-height: 2.6rem;
  border-radius: 0.8rem;
  border: 1px solid color-mix(in srgb, rgba(52, 211, 153, 0.4) var(--gk), rgb(37 99 235 / 0.4));
  background: color-mix(in srgb, rgba(52, 211, 153, 0.14) var(--gk), rgb(37 99 235 / 0.14));
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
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

/* Dar ekran: düğme tam genişlik, rozet yazıdan yer çalmasın diye köşede */
@media (max-width: 480px) {
  .pib__btn {
    display: flex;
    width: 100%;
    padding: 0.8rem 1rem 0.8rem 0.8rem;
    border-radius: 1.2rem;
  }
  .pib__new {
    position: absolute;
    top: -1.05rem;
    right: 0.9rem;
    margin: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pib,
  .pib__new,
  .pib__new::after {
    animation: none;
  }
  .pib__new::after {
    display: none;
  }
}
</style>
