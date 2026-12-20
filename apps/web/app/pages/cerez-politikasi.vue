<script setup lang="ts">
import LegalDocPage from "~/components/legal/LegalDocPage.vue";
import { desktopApp } from "~/utils/desktop/desktopApp";

definePageMeta({ layout: false });

const { reopen: reopenConsent } = useCookieConsent();
/** Masaüstü uygulamasında analitik hiç yok, değiştirilecek tercih de yok */
const inApp = ref(false);
onMounted(() => (inApp.value = !!desktopApp()));

useSeoMeta({
  title: tt("Çerez politikası | npmrungame"),
  description:
    tt("npmrungame çerez ve yerel depolama kullanımı: oturum, dil, tema ve güvenlik."),
});
</script>

<template>
  <LegalDocPage
    :eyebrow="tt('Yasal')"
    :title="tt('Çerez politikası')"
    :lead="tt('Siteyi çalıştırmak için gerekli oturum ve tercih verilerini tutarız. Reklam ağı için üçüncü taraf takip çerezi satmıyoruz.')"
    :updated="tt('20 Aralık 2026')"
  >
    <h2>{{ tt("1. Ne kullanırız?") }}</h2>
    <p>
      {{ tt("Klasik “reklam çerezi” yerine çoğunlukla tarayıcı") }}
      <strong>{{ tt("çerezleri") }}</strong> {{ tt("ve") }}
      <strong>{{ tt("yerel depolama (localStorage)") }}</strong> {{ tt("kullanırız.") }}
    </p>

    <h2>{{ tt("2. Zorunlu / işlevsel") }}</h2>
    <ul>
      <li>
        <strong>{{ tt("Oturum:") }}</strong> {{ tt("Firebase Authentication ile giriş durumun (güvenli oturum çerezleri / token’lar).") }}
      </li>
      <li>
        <strong>{{ tt("Dil:") }}</strong> {{ tt("panel dili tercihin (ör. TR / EN).") }}
      </li>
      <li>
        <strong>{{ tt("Tema:") }}</strong> {{ tt("açık / koyu / sistem görünümü.") }}
      </li>
      <li>
        <strong>{{ tt("Para birimi:") }}</strong> {{ tt("fiyatların gösterildiği birim. Elle seçmediysen, IP adresinden bulunan ülkeye göre seçilir. Bu işlem kendi sunucumuzda yapılır; IP adresin bunun için kaydedilmez ve kimseye gönderilmez. Ülke bilgisi") }}
        <a href="https://lite.ip2location.com" target="_blank" rel="noopener">IP2Location LITE</a>
        {{ tt("verisinden gelir.") }}
      </li>
    </ul>

    <h2>{{ tt("3. Analitik ve güvenlik") }}</h2>
    <p>
      <strong>{{ tt("Google Analytics (GA4):") }}</strong> {{ tt("Hangi sayfaların ziyaret edildiğini ve bazı butonlara tıklanıp tıklanmadığını anonim olarak ölçmek için kullanırız. Bu analitik çerezler") }}
      <strong>{{ tt("yalnızca onay verirsen") }}</strong> {{ tt("yüklenir; reddedersen Google Analytics hiç çalışmaz. Reklam profili oluşturmayız.") }}
    </p>
    <p>
      <button v-if="!inApp" type="button" class="cp-btn" @click="reopenConsent()">
        {{ tt("Çerez tercihimi değiştir") }}
      </button>
    </p>
    <p>
      <strong>{{ tt("Sentry:") }}</strong> {{ tt("hata ve performans raporları için teknik veri toplar. Bir hata oluştuğunda o andaki ekranın kısa bir kaydı da gönderilebilir; bu kayıtta yazılar ve görseller gizlenir. Amaç hizmeti düzeltmektir; reklam profili oluşturmak değildir.") }}
    </p>

    <h2>{{ tt("4. Üçüncü taraflar") }}</h2>
    <p>
      {{ tt("Google (Firebase / giriş), Supabase, Steam, PlayStation, Xbox, Epic Games, Nintendo ve YouTube gibi servislere bağlandığında o servislerin kendi çerez / gizlilik kuralları geçerli olabilir. Bunları ilgili platform ayarlarından yönetirsin.") }}
    </p>

    <h2>{{ tt("5. Nasıl kontrol edersin?") }}</h2>
    <ul>
      <li>{{ tt("Tarayıcı ayarlarından çerezleri silebilir veya engelleyebilirsin.") }}</li>
      <li>{{ tt("Çıkış yaptığında oturum verisi temizlenir.") }}</li>
      <li>
        {{ tt("Zorunlu oturum verisini kapatırsan panele giriş çalışmayabilir.") }}
      </li>
    </ul>

    <h2>{{ tt("6. Daha fazla bilgi") }}</h2>
    <p>
      {{ tt("Ayrıntılı veri işleme için") }}
      <NuxtLink to="/gizlilik">{{ tt("gizlilik politikası") }}</NuxtLink>{{ tt("na bak. Sorular:") }}
      <a href="mailto:npmrungame@gmail.com">npmrungame@gmail.com</a>.
    </p>
  </LegalDocPage>
</template>

<style scoped>
.cp-btn {
  padding: 0.5rem 1.1rem;
  border-radius: 999px;
  border: 1px solid currentColor;
  background: transparent;
  color: inherit;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
.cp-btn:hover {
  opacity: 0.8;
}
</style>
