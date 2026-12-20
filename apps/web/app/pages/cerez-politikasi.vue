<script setup lang="ts">
import LegalDocPage from "~/components/legal/LegalDocPage.vue";

definePageMeta({ layout: false });

const { reopen: reopenConsent } = useCookieConsent();

useSeoMeta({
  title: "Çerez politikası | npmrungame",
  description:
    "npmrungame çerez ve yerel depolama kullanımı: oturum, dil, tema ve güvenlik.",
});
</script>

<template>
  <LegalDocPage
    eyebrow="Yasal"
    title="Çerez politikası"
    lead="Siteyi çalıştırmak için gerekli oturum ve tercih verilerini tutarız. Reklam ağı için üçüncü taraf takip çerezi satmıyoruz."
    updated="20 Aralık 2026"
  >
    <h2>1. Ne kullanırız?</h2>
    <p>
      Klasik “reklam çerezi” yerine çoğunlukla tarayıcı
      <strong>çerezleri</strong> ve
      <strong>yerel depolama (localStorage)</strong> kullanırız.
    </p>

    <h2>2. Zorunlu / işlevsel</h2>
    <ul>
      <li>
        <strong>Oturum:</strong> Firebase Authentication ile giriş durumun
        (güvenli oturum çerezleri / token’lar).
      </li>
      <li>
        <strong>Dil:</strong> panel dili tercihin (ör. TR / EN).
      </li>
      <li>
        <strong>Tema:</strong> açık / koyu / sistem görünümü.
      </li>
      <li>
        <strong>Para birimi:</strong> fiyatların gösterildiği birim. Elle
        seçmediysen, IP adresinden bulunan ülkeye göre seçilir. Bu işlem kendi
        sunucumuzda yapılır; IP adresin bunun için kaydedilmez ve kimseye
        gönderilmez. Ülke bilgisi
        <a href="https://lite.ip2location.com" target="_blank" rel="noopener">IP2Location LITE</a>
        verisinden gelir.
      </li>
    </ul>

    <h2>3. Analitik ve güvenlik</h2>
    <p>
      <strong>Google Analytics (GA4):</strong> Hangi sayfaların ziyaret
      edildiğini ve bazı butonlara tıklanıp tıklanmadığını anonim olarak
      ölçmek için kullanırız. Bu analitik çerezler
      <strong>yalnızca onay verirsen</strong> yüklenir; reddedersen Google
      Analytics hiç çalışmaz. Reklam profili oluşturmayız.
    </p>
    <p>
      <button type="button" class="cp-btn" @click="reopenConsent()">
        Çerez tercihimi değiştir
      </button>
    </p>
    <p>
      <strong>Sentry:</strong> hata ve performans raporları için teknik veri
      toplar. Bir hata oluştuğunda o andaki ekranın kısa bir kaydı da
      gönderilebilir; bu kayıtta yazılar ve görseller gizlenir. Amaç hizmeti
      düzeltmektir; reklam profili oluşturmak
      değildir.
    </p>

    <h2>4. Üçüncü taraflar</h2>
    <p>
      Google (Firebase / giriş), Supabase, Steam, PlayStation, Xbox, Epic Games,
      Nintendo ve YouTube gibi servislere bağlandığında o servislerin kendi çerez / gizlilik kuralları
      geçerli olabilir. Bunları ilgili platform ayarlarından yönetirsin.
    </p>

    <h2>5. Nasıl kontrol edersin?</h2>
    <ul>
      <li>Tarayıcı ayarlarından çerezleri silebilir veya engelleyebilirsin.</li>
      <li>Çıkış yaptığında oturum verisi temizlenir.</li>
      <li>
        Zorunlu oturum verisini kapatırsan panele giriş çalışmayabilir.
      </li>
    </ul>

    <h2>6. Daha fazla bilgi</h2>
    <p>
      Ayrıntılı veri işleme için
      <NuxtLink to="/gizlilik">gizlilik politikası</NuxtLink>na bak. Sorular:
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
