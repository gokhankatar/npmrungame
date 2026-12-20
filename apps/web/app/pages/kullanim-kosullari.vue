<script setup lang="ts">
import LegalDocPage from "~/components/legal/LegalDocPage.vue";

definePageMeta({ layout: false });

useSeoMeta({
  title: "Kullanım koşulları | npmrungame",
  description:
    "npmrungame kullanım koşulları: hesap sorumluluğu, platform bağlantıları ve kabul edilebilir kullanım.",
});
</script>

<template>
  <LegalDocPage
    eyebrow="Yasal"
    title="Kullanım koşulları"
    lead="npmrungame’i kullanarak aşağıdaki basit kuralları kabul etmiş olursun. Amaç: adil kullanım ve herkes için güvenli bir panel."
    updated="20 Aralık 2026"
  >
    <h2>1. Hizmet</h2>
    <p>
      npmrungame; oyun listeleri, Steam, PlayStation, Xbox, Epic Games, Nintendo
      ve YouTube özetleri, quiz ve rozetler, keşfet, mesajlaşma ve arkadaşlık
      gibi özellikler sunar. Hizmet “olduğu gibi” sunulur; üçüncü taraf
      hizmetler (oyun platformları, Google vb.) kesintiye uğrayabilir. Gösterilen
      fiyat ve kütüphane değerleri tahminîdir.
    </p>

    <h2>2. Hesap</h2>
    <ul>
      <li>Doğru iletişim bilgisi kullanırsın; hesabın güvenliğinden sen sorumlusun.</li>
      <li>
        Başkasının hesabına izinsiz erişmeye, kimlik taklidine veya kötüye
        kullanıma izin vermeyiz.
      </li>
      <li>
        Yönetici / owner hesapları topluluk güvenliği için sınırlı işlem
        yapabilir (ör. rapor, ban). Bu yetki, bağladığın platform hesaplarını
        kapsamaz.
      </li>
    </ul>

    <h2>3. Platform bağlantıları</h2>
    <p>
      Bir platform hesabı bağladığında yalnızca verdiğin izin
      kapsamında veri çekeriz. Bağlantıyı hesap ayarlarından kaldırabilirsin.
      Platform kuralları ayrıca geçerlidir.
    </p>

    <h2>4. İçerik ve davranış</h2>
    <ul>
      <li>Keşfet, mesaj ve önerilerde yasa dışı, nefret veya spam içerik yasaktır.</li>
      <li>Başkalarının gizliliğine saygı gösterirsin.</li>
      <li>Hizmeti bozacak otomatik saldırı / aşırı yük yasaktır.</li>
    </ul>

    <h2>5. Fikri mülkiyet</h2>
    <p>
      npmrungame markası, arayüz ve orijinal içerikler bize aittir. Oyun
      görselleri / markaları ilgili hak sahiplerine aittir; paneli kişisel
      takip amacıyla kullanırsın.
    </p>

    <h2>6. Sorumluluk sınırı</h2>
    <p>
      Üçüncü taraf servis hataları, kayıp ilerleme veya yanlış API verisi için
      garanti vermeyiz. Kritik veriyi yedeklemek senin sorumluluğundadır.
    </p>

    <h2>7. Askıya alma</h2>
    <p>
      Koşulları ihlalde hesabı kısıtlayabilir veya kapatabiliriz. İtiraz için
      <NuxtLink to="/iletisim">iletişim</NuxtLink> formu kullanılabilir.
    </p>

    <h2>8. İletişim</h2>
    <p>
      Soruların için
      <a href="mailto:npmrungame@gmail.com">npmrungame@gmail.com</a>
      veya
      <NuxtLink to="/iletisim">/iletisim</NuxtLink>.
    </p>
  </LegalDocPage>
</template>
