<script setup lang="ts">
import { addDoc, collection, serverTimestamp } from "~/data/docs";
import { VForm } from "vuetify/components";
import { type FeedbackMessageOnContact } from "~/composables/core/interfaces";
import { footer_social_links } from "~/utils/site/Footer_Links";
import successfullyDoneImg from "~/assets/img/successfully_done_anim.gif";
import warningImg from "~/assets/img/warning_anim.gif";
import GiftNavLink from "~/components/layout/GiftNavLink.vue";
import SubtitleNavLink from "~/components/layout/SubtitleNavLink.vue";
import PublicNavMenu from "~/components/layout/PublicNavMenu.vue";

const { $db } = useNuxtApp();
const display = useDisplay();
const { locale } = useAppLocale();
const L = (t: string, e: string) => (locale.value === "en" ? e : t);

const contactForm = ref<InstanceType<typeof VForm> | null>(null);
const isLoadingFormSubmit = ref(false);

const BRAND: Record<string, string> = { Twitter: "#e7e9ea", Youtube: "#ff3d3d", Linkedin: "#3b9cf0", Github: "#c9d1d9" };
const HANDLE: Record<string, string> = { Twitter: "@gokhan_vue", Youtube: "@npmrungame", Linkedin: "gokhankatar", Github: "gokhankatar" };
const socialLinks = footer_social_links.map((s) => ({ ...s, color: BRAND[s.title] || "#69f0ae", handle: HANDLE[s.title] || "" }));

type Topic = "oneri" | "isbirligi" | "hata" | "oyun" | "diger";
const topic = ref<Topic>("oneri");
const topics = computed(() => [
  { key: "oneri" as Topic, icon: "mdi-lightbulb-on-outline", label: L("Öneri", "Suggestion"), tag: "Öneri", hint: L("Siteye eklenmesini istediğin bir şey mi var? Anlat.", "Something you'd like to see on the site? Tell us.") },
  { key: "hata" as Topic, icon: "mdi-bug-outline", label: L("Hata bildirimi", "Bug report"), tag: "Hata", hint: L("Hangi sayfada, ne yaparken oldu? Ne kadar ayrıntı, o kadar hızlı çözüm.", "Which page, what were you doing? More detail, faster fix.") },
  { key: "isbirligi" as Topic, icon: "mdi-handshake-outline", label: L("İşbirliği", "Partnership"), tag: "İşbirliği", hint: L("Sponsorluk, PR, oyun incelemesi ya da ortak etkinlik.", "Sponsorship, PR, game reviews or joint events.") },
  { key: "oyun" as Topic, icon: "mdi-gamepad-variant-outline", label: L("Oyun önerisi", "Game tip"), tag: "Oyun önerisi", hint: L("Radar'a eklememizi istediğin oyunu yaz.", "Tell us a game to add to the Radar.") },
  { key: "diger" as Topic, icon: "mdi-chat-outline", label: L("Diğer", "Other"), tag: "Diğer", hint: L("Sadece merhaba demek de serbest.", "Just saying hi is fine too.") },
]);
const activeTopic = computed(() => topics.value.find((t) => t.key === topic.value)!);

const perks = computed(() => [
  { icon: "mdi-clock-fast", title: L("24–48 saat", "24–48 hours"), sub: L("içinde yanıt", "reply time") },
  { icon: "mdi-account-heart-outline", title: L("Gerçek kişi", "A real person"), sub: L("her mesajı okur", "reads every message") },
  { icon: "mdi-shield-lock-outline", title: L("Gizli kalır", "Kept private"), sub: L("adresin paylaşılmaz", "your email isn't shared") },
]);

const formModels = ref({ name: "", email: "", msg: "" });

const rules = computed(() => ({
  name: [
    (v: string) => !!v || L("Adın gerekli", "Name is required"),
    (v: string) => (v && v.length >= 3) || L("Adın en az 3 karakter olmalı", "At least 3 characters"),
  ],
  email: [
    (v: string) => !!v || L("E-posta gerekli", "Email is required"),
    (v: string) => (v && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) || L("Geçerli bir e-posta gir", "Enter a valid email"),
  ],
  msg: [
    (v: string) => !!v || L("Mesaj gerekli", "Message is required"),
    (v: string) => (v && v.length >= 10) || L("Mesaj en az 10 karakter olmalı", "At least 10 characters"),
  ],
}));

const feedback = ref<FeedbackMessageOnContact>({ show: false, display_name: "", type: "success", message: "" });

const showFeedbackMessage = (name: string, type: "success" | "error", message: string, duration: number) => {
  feedback.value = { show: true, display_name: name, type, message };
  setTimeout(() => {
    feedback.value.show = false;
  }, duration);
};

const fullMessage = () => `[${activeTopic.value.tag}] ${formModels.value.msg.trim()}`;

const sendToDb = async () => {
  try {
    await addDoc(collection($db, "messages"), {
      name: formModels.value.name,
      email: formModels.value.email,
      message: fullMessage(),
      topic: topic.value,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error: any) {
    console.error("Error while send to db  :", error.message);
  }
};

const handleForm = async () => {
  const result = await contactForm.value?.validate();
  if (!result || !result.valid) return;

  const name = formModels.value.name;
  try {
    isLoadingFormSubmit.value = true;
    await sendToDb();
    await $fetch("/api/contact", {
      method: "POST",
      body: { name, email: formModels.value.email, msg: fullMessage() },
    });
    showFeedbackMessage(name, "success", L("Mesajın başarıyla iletildi. En kısa sürede dönüş yapacağım 🙌", "Your message is on its way. I'll get back to you soon 🙌"), 3500);
    contactForm.value?.reset();
  } catch (error: any) {
    showFeedbackMessage(name, "error", L("Bir hata oluştu. Lütfen biraz sonra tekrar dene.", "Something went wrong. Please try again in a bit."), 3500);
    console.error(error.message);
  } finally {
    isLoadingFormSubmit.value = false;
  }
};
</script>

<template>
  <div class="ct">
    <div class="ct__glow ct__glow--a" aria-hidden="true" />
    <div class="ct__glow ct__glow--b" aria-hidden="true" />

    <header class="ct__nav">
      <NuxtLink to="/" class="ct__brand">
        <img src="/media/brand/oyuntakip-logo.png" alt="" width="40" height="40" />
        <span>npmrungame</span>
      </NuxtLink>
      <nav class="ct__nav-links pnm-desktop" :aria-label="tt('Ana menü')">
        <GiftNavLink chip />
        <SubtitleNavLink chip />
        <NuxtLink to="/en-cok-oynananlar">{{ tt("En çok oynananlar") }}</NuxtLink>
        <NuxtLink to="/rehber">{{ L("S.S.S.", "FAQ") }}</NuxtLink>
        <NuxtLink to="/basla" class="ct__cta">{{ tt("Başla") }}</NuxtLink>
      </nav>
      <PublicNavMenu />
    </header>

    <div class="ct__wrap">
      <!-- Banner -->
      <header class="ct-hero k-dark">
        <CommonDailyBackdrop class="ct-hero__img" />
        <div class="ct-hero__veil" aria-hidden="true" />
        <div class="ct-hero__grid" aria-hidden="true" />

        <div class="ct-hero__body">
          <div class="ct-hero__text">
            <span class="ct-hero__eyebrow">
              <span class="ct-hero__dot" />
              {{ L("İletişim · açığız", "Contact · we're open") }}
            </span>
            <h1 class="ct-hero__title">
              {{ L("Bir mesaj", "Just one message") }}
              <span class="ct-hero__grad">{{ L("uzağındayız.", "away.") }}</span>
            </h1>
            <p class="ct-hero__lead">
              {{ L("Öneri, hata bildirimi, işbirliği ya da sadece merhaba — formu doldur, mesajın doğrudan bize ulaşsın.", "Suggestions, bug reports, partnerships or just hello — fill in the form and it lands straight in our inbox.") }}
            </p>
            <div class="ct-hero__perks">
              <div v-for="p in perks" :key="p.icon" class="ct-perk">
                <v-icon :icon="p.icon" size="18" />
                <div>
                  <b>{{ p.title }}</b>
                  <small>{{ p.sub }}</small>
                </div>
              </div>
            </div>
          </div>

          <div class="ct-hero__art" aria-hidden="true">
            <span class="ct-ring ct-ring--1" />
            <span class="ct-ring ct-ring--2" />
            <span class="ct-ring ct-ring--3" />
            <div class="ct-env">
              <v-icon icon="mdi-email-send-outline" size="54" />
            </div>
            <span class="ct-chip ct-chip--a"><v-icon icon="mdi-gamepad-variant" size="16" /></span>
            <span class="ct-chip ct-chip--b"><v-icon icon="mdi-heart" size="16" /></span>
            <span class="ct-chip ct-chip--c"><v-icon icon="mdi-trophy-outline" size="16" /></span>
          </div>
        </div>
      </header>

      <div class="ct__layout">
        <!-- Form -->
        <section class="ct-card ct-form">
          <div class="ct-form__head">
            <h2>{{ L("Mesaj gönder", "Send a message") }}</h2>
            <p>{{ L("Önce konuyu seç, sonra yaz.", "Pick a topic, then write.") }}</p>
          </div>

          <div class="ct-topics" role="radiogroup" :aria-label="L('Konu', 'Topic')">
            <button
              v-for="t in topics"
              :key="t.key"
              type="button"
              role="radio"
              :aria-checked="topic === t.key"
              class="ct-topic"
              :class="{ 'is-on': topic === t.key }"
              @click="topic = t.key"
            >
              <v-icon :icon="t.icon" size="17" />
              <span>{{ t.label }}</span>
            </button>
          </div>
          <p class="ct-topic-hint">
            <v-icon icon="mdi-information-outline" size="15" />
            {{ activeTopic.hint }}
          </p>

          <v-form ref="contactForm" @submit.prevent="handleForm">
            <div class="ct-fields">
              <div class="ct-fields__row">
                <v-text-field
                  v-model="formModels.name"
                  :rules="rules.name"
                  :label="L('Adın', 'Your name')"
                  variant="outlined"
                  prepend-inner-icon="mdi-account-outline"
                  rounded="lg"
                  density="comfortable"
                  color="green-accent-2"
                  class="ct-field"
                  autocomplete="name"
                  hide-details="auto"
                />
                <v-text-field
                  v-model="formModels.email"
                  :rules="rules.email"
                  :label="L('E-posta', 'Email')"
                  type="email"
                  variant="outlined"
                  prepend-inner-icon="mdi-email-outline"
                  rounded="lg"
                  density="comfortable"
                  color="green-accent-2"
                  class="ct-field"
                  placeholder="ornek@email.com"
                  autocomplete="email"
                  hide-details="auto"
                />
              </div>
              <v-textarea
                v-model="formModels.msg"
                :rules="rules.msg"
                :label="L('Mesajın', 'Your message')"
                variant="outlined"
                rounded="lg"
                density="comfortable"
                color="green-accent-2"
                class="ct-field"
                :placeholder="L('Ne söylemek istediğini buraya yaz...', 'Write what you want to say...')"
                rows="6"
                counter
                maxlength="500"
                hide-details="auto"
                no-resize
              />
            </div>

            <div class="ct-form__foot">
              <span class="ct-form__note">
                <v-icon icon="mdi-lock-outline" size="14" />
                {{ L("E-postanı yalnızca sana dönmek için kullanırız.", "We only use your email to reply to you.") }}
              </span>
              <v-btn
                type="submit"
                :loading="isLoadingFormSubmit"
                variant="flat"
                rounded="lg"
                size="large"
                class="ct-submit"
                append-icon="mdi-send"
                :ripple="false"
                :block="display.xs.value"
              >
                {{ L("Gönder", "Send") }}
              </v-btn>
            </div>
          </v-form>
        </section>

        <!-- Yan kolon -->
        <aside class="ct-side">
          <NuxtLink to="/rehber" class="ct-card ct-faq">
            <span class="ct-faq__icon"><v-icon icon="mdi-frequently-asked-questions" size="22" /></span>
            <div>
              <b>{{ L("Önce S.S.S.'ye göz at", "Check the FAQ first") }}</b>
              <small>{{ L("Masaüstü uygulaması, güvenlik, rozetler... Cevabın orada olabilir.", "Desktop app, security, badges... your answer may be there.") }}</small>
            </div>
            <v-icon icon="mdi-arrow-right" size="18" class="ct-faq__go" />
          </NuxtLink>

          <div class="ct-card ct-social">
            <h3>{{ L("Sosyal medyada", "On social") }}</h3>
            <p>{{ L("Duyurular ve yenilikler için takip et.", "Follow for news and updates.") }}</p>
            <div class="ct-social__grid">
              <a
                v-for="s in socialLinks"
                :key="s.title"
                :href="s.link"
                target="_blank"
                rel="noopener noreferrer"
                class="ct-soc"
                :style="{ '--c': s.color }"
              >
                <span class="ct-soc__icon"><v-icon :icon="s.icon" size="20" /></span>
                <span class="ct-soc__txt">
                  <b>{{ s.title }}</b>
                  <small>{{ s.handle }}</small>
                </span>
                <v-icon icon="mdi-open-in-new" size="14" class="ct-soc__go" />
              </a>
            </div>
          </div>

          <div class="ct-card ct-steps">
            <h3>{{ L("Sonra ne olur?", "What happens next?") }}</h3>
            <ol>
              <li><span>1</span>{{ L("Mesajın anında kutumuza düşer.", "Your message lands in our inbox instantly.") }}</li>
              <li><span>2</span>{{ L("Okuruz, gerekirse ekibe iletiriz.", "We read it and loop in the team if needed.") }}</li>
              <li><span>3</span>{{ L("Verdiğin e-postaya yanıt yazarız.", "We reply to the email you gave.") }}</li>
            </ol>
          </div>
        </aside>
      </div>
    </div>

    <v-dialog v-model="feedback.show" :max-width="440">
      <div class="ct-fb" :class="`ct-fb--${feedback.type}`">
        <v-btn variant="text" size="small" :ripple="false" icon="mdi-close" class="ct-fb__close" @click="feedback.show = false" />
        <img :src="feedback.type === 'success' ? successfullyDoneImg : warningImg" :width="display.smAndDown.value ? 56 : 72" alt="" />
        <p class="ct-fb__name">{{ L(`Sevgili ${feedback.display_name},`, `Dear ${feedback.display_name},`) }}</p>
        <p class="ct-fb__msg">{{ feedback.message }}</p>
      </div>
    </v-dialog>
  </div>
</template>

<style scoped>
.ct {
  position: relative;
  min-height: 100vh;
  overflow-x: hidden;
  padding-bottom: 4rem;
  background: color-mix(in srgb, #070b14 var(--dk), #f5f7fa);
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  font-family: Montserrat, ui-sans-serif, system-ui, sans-serif;
}

.ct__glow {
  position: fixed;
  width: min(560px, 70vw);
  height: min(560px, 70vw);
  border-radius: 50%;
  filter: blur(100px);
  opacity: 0.3;
  pointer-events: none;
  z-index: 0;
}
.ct__glow--a {
  top: 30%;
  left: -14%;
  background: radial-gradient(circle, color-mix(in srgb, rgb(105 240 174 / 0.35) var(--gk), rgb(37 99 235 / 0.25)), transparent 70%);
}
.ct__glow--b {
  bottom: -5%;
  right: -12%;
  background: radial-gradient(circle, rgb(100 181 246 / 0.22), transparent 70%);
}

.ct__nav {
  position: relative;
  z-index: 2;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  max-width: max(1180px * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 1.1rem 1.25rem 1.25rem;
}
.ct__brand {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  color: inherit;
  text-decoration: none;
  font-weight: 850;
}
.ct__brand img {
  border-radius: 0.55rem;
}
.ct__nav-links {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  flex-wrap: wrap;
}
.ct__nav-links a {
  color: color-mix(in oklab, rgba(232, 238, 247, 0.78) var(--tn), rgb(11 18 32 / 0.98));
  text-decoration: none;
  font-size: 0.9rem;
  font-weight: 650;
}
.ct__nav-links a:hover {
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}
.ct__nav-links a.ct__cta {
  padding: 0.4rem 0.85rem;
  border-radius: 999px;
  background: rgba(102, 192, 244, 0.16);
  color: color-mix(in oklab, #d7eefc var(--tn), #0f172a);
  font-weight: 800;
  font-size: 0.88rem;
}

.ct__wrap {
  position: relative;
  z-index: 1;
  max-width: max(1180px * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 0 1.25rem;
}

/* Banner */
.ct-hero {
  position: relative;
  overflow: hidden;
  border-radius: 28px;
  border: 1px solid rgb(255 255 255 / 0.1);
  box-shadow: 0 30px 80px rgb(0 0 0 / calc(0.35 * var(--sh, 1) + 0.1));
  color: #f1f5f9;
  isolation: isolate;
  animation: ct-up 0.6s ease backwards;
}
.ct-hero__img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  z-index: -3;
  transform: scale(1.06);
  animation: ct-pan 30s ease-in-out infinite alternate;
}
.ct-hero__veil {
  position: absolute;
  inset: 0;
  z-index: -2;
  background:
    radial-gradient(120% 90% at 85% 20%, rgb(105 240 174 / 0.22), transparent 55%),
    radial-gradient(80% 80% at 0% 100%, rgb(59 130 246 / 0.28), transparent 60%),
    linear-gradient(100deg, rgb(6 10 20 / 0.94) 0%, rgb(6 10 20 / 0.78) 45%, rgb(6 10 20 / 0.45) 100%);
}
.ct-hero__grid {
  position: absolute;
  inset: 0;
  z-index: -1;
  background-image: linear-gradient(rgb(255 255 255 / 0.05) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255 / 0.05) 1px, transparent 1px);
  background-size: 44px 44px;
  mask-image: linear-gradient(90deg, transparent, #000 60%);
}
.ct-hero__body {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
  align-items: center;
  gap: 2rem;
  padding: clamp(1.6rem, 4vw, 3.4rem);
  min-height: 340px;
}
.ct-hero__eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.35rem 0.85rem;
  border-radius: 999px;
  background: rgb(105 240 174 / 0.12);
  border: 1px solid rgb(105 240 174 / 0.3);
  color: #b9f6ca;
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.ct-hero__dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #69f0ae;
  box-shadow: 0 0 0 0 rgb(105 240 174 / 0.6);
  animation: ct-pulse 2s infinite;
}
.ct-hero__title {
  margin: 1rem 0 0.75rem;
  font-size: clamp(2rem, 4.6vw, 3.4rem);
  line-height: 1.05;
  font-weight: 900;
  letter-spacing: -0.02em;
}
.ct-hero__grad {
  display: block;
  background: linear-gradient(110deg, #69f0ae, #64b5f6 60%, #b388ff);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}
.ct-hero__lead {
  max-width: 34rem;
  margin: 0;
  color: rgb(226 232 240 / 0.82);
  font-size: 1.02rem;
  line-height: 1.6;
}
.ct-hero__perks {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
  margin-top: 1.5rem;
}
.ct-perk {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.55rem 0.85rem;
  border-radius: 14px;
  background: rgb(255 255 255 / 0.06);
  border: 1px solid rgb(255 255 255 / 0.1);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}
.ct-perk .v-icon {
  color: #69f0ae;
}
.ct-perk b,
.ct-perk small {
  display: block;
  line-height: 1.2;
}
.ct-perk b {
  font-size: 0.86rem;
}
.ct-perk small {
  font-size: 0.72rem;
  color: rgb(203 213 225 / 0.75);
}

.ct-hero__art {
  position: relative;
  justify-self: center;
  width: 240px;
  height: 240px;
  display: grid;
  place-items: center;
}
.ct-ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  border: 1px solid rgb(105 240 174 / 0.25);
  animation: ct-ring 4.5s ease-out infinite;
}
.ct-ring--2 {
  animation-delay: 1.5s;
}
.ct-ring--3 {
  animation-delay: 3s;
}
.ct-env {
  position: relative;
  width: 116px;
  height: 116px;
  border-radius: 32px;
  display: grid;
  place-items: center;
  color: #07140f;
  background: linear-gradient(140deg, #b9f6ca, #69f0ae 45%, #64b5f6);
  box-shadow: 0 20px 50px rgb(105 240 174 / 0.35), inset 0 1px 0 rgb(255 255 255 / 0.6);
  transform: rotate(-8deg);
  animation: ct-float 5s ease-in-out infinite;
}
.ct-chip {
  position: absolute;
  width: 38px;
  height: 38px;
  border-radius: 12px;
  display: grid;
  place-items: center;
  background: rgb(15 23 42 / 0.75);
  border: 1px solid rgb(255 255 255 / 0.14);
  backdrop-filter: blur(6px);
  animation: ct-float 6s ease-in-out infinite;
}
.ct-chip--a {
  top: 14%;
  left: 6%;
  color: #64b5f6;
}
.ct-chip--b {
  top: 8%;
  right: 12%;
  color: #ff6b8b;
  animation-delay: -2s;
}
.ct-chip--c {
  bottom: 10%;
  right: 4%;
  color: #ffd54f;
  animation-delay: -4s;
}

/* İçerik */
.ct__layout {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr);
  gap: 1.25rem;
  margin-top: 1.5rem;
}
.ct-card {
  border-radius: 22px;
  background: color-mix(in srgb, rgb(13 19 33 / 0.78) var(--dk), #fff);
  border: 1px solid rgb(var(--ink, 255 255 255) / 0.09);
  box-shadow: 0 10px 30px rgb(var(--shade, 0 0 0) / calc(0.06 + 0.14 * var(--sh, 1)));
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  animation: ct-up 0.6s ease backwards;
}
.ct-form {
  padding: clamp(1.2rem, 3vw, 2rem);
  animation-delay: 0.08s;
}
.ct-form__head h2 {
  margin: 0;
  font-size: 1.35rem;
  font-weight: 850;
}
.ct-form__head p {
  margin: 0.25rem 0 0;
  color: color-mix(in oklab, #94a3b8 var(--tn), #526077);
  font-size: 0.9rem;
}

.ct-topics {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 1.2rem;
}
.ct-topic {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.5rem 0.9rem;
  border-radius: 999px;
  border: 1px solid rgb(var(--ink, 255 255 255) / 0.12);
  background: rgb(var(--ink, 255 255 255) / 0.03);
  color: inherit;
  font: inherit;
  font-size: 0.85rem;
  font-weight: 650;
  cursor: pointer;
  transition: background 0.18s, border-color 0.18s, color 0.18s, transform 0.18s;
}
.ct-topic:hover {
  transform: translateY(-1px);
  border-color: color-mix(in srgb, rgb(105 240 174 / 0.5) var(--gk), rgb(37 99 235 / 0.5));
}
.ct-topic.is-on {
  background: color-mix(in srgb, rgb(105 240 174 / 0.14) var(--gk), rgb(37 99 235 / 0.1));
  border-color: color-mix(in srgb, rgb(105 240 174 / 0.6) var(--gk), rgb(37 99 235 / 0.55));
  color: color-mix(in srgb, #b9f6ca var(--gk), #1d4ed8);
}
.ct-topic-hint {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin: 0.75rem 0 1.1rem;
  font-size: 0.82rem;
  color: color-mix(in oklab, #94a3b8 var(--tn), #526077);
}

.ct-fields {
  display: grid;
  gap: 0.9rem;
}
.ct-fields__row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.9rem;
}

.ct-form__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  margin-top: 1.2rem;
}
.ct-form__note {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.78rem;
  color: color-mix(in oklab, #94a3b8 var(--tn), #526077);
}
.ct-submit {
  min-width: 160px;
  font-weight: 800 !important;
  letter-spacing: 0.02em;
  text-transform: none;
  color: #07140f !important;
  background: linear-gradient(120deg, #69f0ae, #64b5f6) !important;
  box-shadow: 0 10px 26px rgb(105 240 174 / 0.25);
}

/* Yan kolon */
.ct-side {
  display: grid;
  gap: 1.25rem;
  align-content: start;
}
.ct-faq {
  display: flex;
  align-items: center;
  gap: 0.9rem;
  padding: 1.1rem 1.2rem;
  color: inherit;
  text-decoration: none;
  animation-delay: 0.14s;
  transition: transform 0.2s, border-color 0.2s;
}
.ct-faq:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, rgb(105 240 174 / 0.45) var(--gk), rgb(37 99 235 / 0.45));
}
.ct-faq__icon {
  flex: none;
  width: 46px;
  height: 46px;
  border-radius: 14px;
  display: grid;
  place-items: center;
  color: color-mix(in srgb, #69f0ae var(--gk), #2563eb);
  background: color-mix(in srgb, rgb(105 240 174 / 0.12) var(--gk), rgb(37 99 235 / 0.1));
}
.ct-faq b,
.ct-faq small {
  display: block;
}
.ct-faq b {
  font-size: 0.95rem;
}
.ct-faq small {
  margin-top: 0.15rem;
  font-size: 0.8rem;
  line-height: 1.4;
  color: color-mix(in oklab, #94a3b8 var(--tn), #526077);
}
.ct-faq__go {
  margin-left: auto;
  flex: none;
  opacity: 0.6;
}

.ct-social,
.ct-steps {
  padding: 1.2rem;
  animation-delay: 0.2s;
}
.ct-social h3,
.ct-steps h3 {
  margin: 0;
  font-size: 1rem;
  font-weight: 800;
}
.ct-social p {
  margin: 0.2rem 0 0.9rem;
  font-size: 0.82rem;
  color: color-mix(in oklab, #94a3b8 var(--tn), #526077);
}
.ct-social__grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.6rem;
}
.ct-soc {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.65rem 0.7rem;
  border-radius: 14px;
  color: inherit;
  text-decoration: none;
  background: rgb(var(--ink, 255 255 255) / 0.03);
  border: 1px solid rgb(var(--ink, 255 255 255) / 0.09);
  transition: transform 0.18s, border-color 0.18s, background 0.18s;
  min-width: 0;
}
.ct-soc:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--c) 55%, transparent);
  background: color-mix(in srgb, var(--c) 10%, transparent);
}
.ct-soc__icon {
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  color: color-mix(in srgb, var(--c) var(--ck, 100%), #0f172a);
  background: color-mix(in srgb, var(--c) 14%, transparent);
}
.ct-soc__txt {
  min-width: 0;
}
.ct-soc__txt b,
.ct-soc__txt small {
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ct-soc__txt b {
  font-size: 0.85rem;
}
.ct-soc__txt small {
  font-size: 0.72rem;
  color: color-mix(in oklab, #94a3b8 var(--tn), #526077);
}
.ct-soc__go {
  position: absolute;
  top: 0.45rem;
  right: 0.45rem;
  opacity: 0.4;
}

.ct-steps {
  animation-delay: 0.26s;
}
.ct-steps ol {
  list-style: none;
  margin: 0.8rem 0 0;
  padding: 0;
  display: grid;
  gap: 0.65rem;
}
.ct-steps li {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  font-size: 0.86rem;
  color: color-mix(in oklab, #cbd5e1 var(--tn), #334155);
}
.ct-steps li span {
  flex: none;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 0.78rem;
  font-weight: 800;
  color: color-mix(in srgb, #69f0ae var(--gk), #2563eb);
  background: color-mix(in srgb, rgb(105 240 174 / 0.12) var(--gk), rgb(37 99 235 / 0.1));
}

/* Geri bildirim */
.ct-fb {
  position: relative;
  padding: 2rem 1.5rem 1.6rem;
  border-radius: 22px;
  text-align: center;
  background: color-mix(in srgb, #0d1321 var(--dk), #fff);
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  border: 1px solid rgb(var(--ink, 255 255 255) / 0.1);
}
.ct-fb--success {
  border-color: rgb(105 240 174 / 0.4);
}
.ct-fb--error {
  border-color: rgb(255 82 82 / 0.45);
}
.ct-fb img {
  margin: 0 auto 0.6rem;
}
.ct-fb__close {
  position: absolute;
  top: 0.4rem;
  right: 0.4rem;
}
.ct-fb__name {
  margin: 0;
  font-weight: 800;
}
.ct-fb__msg {
  margin: 0.35rem 0 0;
  font-size: 0.92rem;
  color: color-mix(in oklab, #cbd5e1 var(--tn), #334155);
}

@keyframes ct-up {
  from {
    opacity: 0;
    transform: translateY(14px);
  }
}
@keyframes ct-pan {
  to {
    transform: scale(1.14) translate(-1.5%, -1%);
  }
}
@keyframes ct-pulse {
  70% {
    box-shadow: 0 0 0 10px rgb(105 240 174 / 0);
  }
  100% {
    box-shadow: 0 0 0 0 rgb(105 240 174 / 0);
  }
}
@keyframes ct-ring {
  from {
    transform: scale(0.45);
    opacity: 0.9;
  }
  to {
    transform: scale(1.15);
    opacity: 0;
  }
}
@keyframes ct-float {
  50% {
    translate: 0 -8px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ct-hero__img,
  .ct-ring,
  .ct-env,
  .ct-chip,
  .ct-hero__dot {
    animation: none;
  }
}

@media (max-width: 960px) {
  .ct__layout {
    grid-template-columns: 1fr;
  }
  .ct-hero__body {
    grid-template-columns: 1fr;
    min-height: 0;
  }
  .ct-hero__art {
    display: none;
  }
}
@media (max-width: 600px) {
  .ct__wrap {
    padding: 0 0.75rem;
  }
  .ct__nav {
    padding: 0.9rem 0.75rem 1rem;
  }
  .ct-hero {
    border-radius: 22px;
  }
  .ct-fields__row {
    grid-template-columns: 1fr;
  }
  .ct-perk {
    flex: 1 1 100%;
  }
  .ct-social__grid {
    grid-template-columns: 1fr;
  }
}
</style>
