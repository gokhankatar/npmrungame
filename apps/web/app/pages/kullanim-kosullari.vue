<script setup lang="ts">
import LegalDocPage from "~/components/legal/LegalDocPage.vue";

definePageMeta({ layout: false });

useSeoMeta({
  title: tt("Kullanım koşulları | npmrungame"),
  description:
    tt("npmrungame kullanım koşulları: hesap sorumluluğu, platform bağlantıları ve kabul edilebilir kullanım."),
});
</script>

<template>
  <LegalDocPage
    :eyebrow="tt('Yasal')"
    :title="tt('Kullanım koşulları')"
    :lead="tt('npmrungame’i kullanarak aşağıdaki basit kuralları kabul etmiş olursun. Amaç: adil kullanım ve herkes için güvenli bir panel.')"
    :updated="tt('20 Aralık 2026')"
  >
    <h2>{{ tt("1. Hizmet") }}</h2>
    <p>
      {{ tt("npmrungame; oyun listeleri, Steam, PlayStation, Xbox, Epic Games, Nintendo ve YouTube özetleri, quiz ve rozetler, keşfet, mesajlaşma ve arkadaşlık gibi özellikler sunar. Hizmet “olduğu gibi” sunulur; üçüncü taraf hizmetler (oyun platformları, Google vb.) kesintiye uğrayabilir. Gösterilen fiyat ve kütüphane değerleri tahminîdir.") }}
    </p>

    <h2>{{ tt("2. Hesap") }}</h2>
    <ul>
      <li>{{ tt("Doğru iletişim bilgisi kullanırsın; hesabın güvenliğinden sen sorumlusun.") }}</li>
      <li>
        {{ tt("Başkasının hesabına izinsiz erişmeye, kimlik taklidine veya kötüye kullanıma izin vermeyiz.") }}
      </li>
      <li>
        {{ tt("Yönetici / owner hesapları topluluk güvenliği için sınırlı işlem yapabilir (ör. rapor, ban). Bu yetki, bağladığın platform hesaplarını kapsamaz.") }}
      </li>
    </ul>

    <h2>{{ tt("3. Platform bağlantıları") }}</h2>
    <p>
      {{ tt("Bir platform hesabı bağladığında yalnızca verdiğin izin kapsamında veri çekeriz. Bağlantıyı hesap ayarlarından kaldırabilirsin. Platform kuralları ayrıca geçerlidir.") }}
    </p>

    <h2>{{ tt("4. İçerik ve davranış") }}</h2>
    <ul>
      <li>{{ tt("Keşfet, mesaj ve önerilerde yasa dışı, nefret veya spam içerik yasaktır.") }}</li>
      <li>{{ tt("Forumda yazdıklarından sen sorumlusun. Yasa dışı içerik, hakaret, korsan oyun bağlantısı ve reklam yasaktır; bunları uyarmadan gizleyebilir ya da silebiliriz.") }}</li>
      <li>{{ tt("Başkalarının gizliliğine saygı gösterirsin.") }}</li>
      <li>{{ tt("Hizmeti bozacak otomatik saldırı / aşırı yük yasaktır.") }}</li>
    </ul>

    <h2>{{ tt("5. Fikri mülkiyet") }}</h2>
    <p>
      {{ tt("npmrungame markası, arayüz ve orijinal içerikler bize aittir. Oyun görselleri / markaları ilgili hak sahiplerine aittir; paneli kişisel takip amacıyla kullanırsın.") }}
    </p>

    <h2>{{ tt("6. Sorumluluk sınırı") }}</h2>
    <p>
      {{ tt("Üçüncü taraf servis hataları, kayıp ilerleme veya yanlış API verisi için garanti vermeyiz. Kritik veriyi yedeklemek senin sorumluluğundadır.") }}
    </p>

    <h2>{{ tt("7. Askıya alma") }}</h2>
    <p>
      {{ tt("Koşulları ihlalde hesabı kısıtlayabilir veya kapatabiliriz. İtiraz için") }}
      <NuxtLink to="/iletisim">{{ tt("iletişim") }}</NuxtLink> {{ tt("formu kullanılabilir.") }}
    </p>

    <h2>{{ tt("8. İletişim") }}</h2>
    <p>
      {{ tt("Soruların için") }}
      <a href="mailto:npmrungame@gmail.com">npmrungame@gmail.com</a>
      {{ tt("veya") }}
      <NuxtLink to="/iletisim">/iletisim</NuxtLink>.
    </p>
  </LegalDocPage>
</template>
