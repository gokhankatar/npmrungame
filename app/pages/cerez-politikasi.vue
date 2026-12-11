<script setup lang="ts">
import LegalDocPage from "~/components/legal/LegalDocPage.vue";

definePageMeta({ layout: false });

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
    updated="11 Aralık 2026"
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
    </ul>

    <h2>3. Analitik ve güvenlik</h2>
    <p>
      Hata izleme (ör. Sentry) yapılandırılmışsa performans ve hata raporları
      için sınırlı teknik veri toplanabilir. Amaç hizmeti düzeltmektir; reklam
      profili oluşturmak değildir.
    </p>

    <h2>4. Üçüncü taraflar</h2>
    <p>
      Google (Firebase / giriş), Steam, PlayStation, YouTube, Supabase gibi
      servislere bağlandığında o servislerin kendi çerez / gizlilik kuralları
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
