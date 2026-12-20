<script setup lang="ts">
import LegalDocPage from "~/components/legal/LegalDocPage.vue";

definePageMeta({ layout: false });

useSeoMeta({
  title: "Gizlilik politikası | npmrungame",
  description:
    "npmrungame hangi verileri tutar, hesaplarına nasıl bakılır ve neleri yapamayız — şeffaf gizlilik özeti.",
});
</script>

<template>
  <LegalDocPage
    eyebrow="Yasal"
    title="Gizlilik politikası"
    lead="Hesabın sana aittir. Panelini yönetmek için gerekli veriyi tutarız; gereksiz yetki istemez, şifreni göremeyiz ve oyun hesaplarını senin yerine yönetmeyiz."
    updated="20 Aralık 2026"
  >
    <h2>1. Kimiz?</h2>
    <p>
      npmrungame kişisel oyun takip paneli ve sosyal keşif özellikleriyle
      çalışan bir web uygulamasıdır. İletişim:
      <NuxtLink to="/iletisim">/iletisim</NuxtLink>
      veya
      <a href="mailto:npmrungame@gmail.com">npmrungame@gmail.com</a>.
    </p>

    <h2>2. Hangi verileri tutarız?</h2>
    <ul>
      <li>
        <strong>Hesap:</strong> e-posta, görünen ad, kullanıcı adı, isteğe bağlı
        profil fotoğrafı.
      </li>
      <li>
        <strong>Panel içerikleri:</strong> oyun listelerin (oynuyor, bitirdi,
        radar, backlog, bu yıl), hedefler, quiz sonuçların, puanların,
        rozetlerin, arkadaşlıkların, mesajların ve keşfet tercihlerin.
      </li>
      <li>
        <strong>Bağlı platformlar:</strong> Steam ID; PlayStation, Xbox ve
        YouTube için bağlantı anahtarları (token); masaüstü uygulamamızla
        bağlarsan Epic Games ve Nintendo oyun, süre ve başarım bilgilerin.
        Bağlantı anahtarlarını diğer üyeler göremez; yalnızca senin verilerini
        çekmek için kullanılır.
      </li>
      <li>
        <strong>İletişim formu:</strong> ad, e-posta ve mesajın (yanıt için).
      </li>
      <li>
        <strong>Teknik kayıtlar:</strong> güvenlik ve hata ayıklama için sınırlı
        sunucu log’ları (IP adresi dahil).
      </li>
      <li>
        <strong>Yaklaşık konum:</strong> para birimini seçmek için IP
        adresinden yalnızca ülken bulunur. Bu işlem kendi sunucumuzda yapılır,
        sonucu hesabına kaydedilmez.
      </li>
    </ul>

    <h2>3. Neleri yapamayız / yapmayız?</h2>
    <ul>
      <li>
        Şifreni düz metin olarak saklamayız; Firebase Authentication kimlik
        doğrular — biz şifreni okuyamayız veya sıfırlayamayız (sen e-posta ile
        sıfırlarsın).
      </li>
      <li>
        Bağladığın platform hesaplarına “yönetici” olarak girmez;
        senin verdiğin bağlantı ile yalnızca senin paneline veri çekeriz.
      </li>
      <li>
        Oyun satın alma, ban kaldırma, mağaza hesabı işlemleri yapamayız —
        bunlar ilgili platformun yetkisindedir.
      </li>
      <li>
        Verilerini satmayız, spam için paylaşmayız.
      </li>
    </ul>

    <h2>4. Veri nerede tutulur?</h2>
    <p>
      Site, Türkiye’de kiraladığımız kendi sunucumuzda çalışır. Şu hizmetlerden
      de yararlanırız; bunların sunucuları yurt dışında olabilir:
    </p>
    <ul>
      <li>
        <strong>Google Firebase:</strong> giriş işlemleri ile hesap ve panel
        verilerinin saklanması.
      </li>
      <li><strong>Supabase:</strong> yüklediğin profil görselleri.</li>
      <li>
        <strong>Gmail (Google):</strong> doğrulama, şifre ve iletişim
        e-postalarının gönderimi.
      </li>
      <li>
        <strong>Sentry:</strong> hata kayıtları. Bir hata oluştuğunda, hatayı
        anlayabilmek için o andaki ekranın kısa bir kaydı da gönderilebilir; bu
        kayıtta yazılar ve görseller gizlenir.
      </li>
      <li>
        <strong>Google Analytics:</strong> yalnızca çerez onayı verirsen
        ziyaret ölçümü.
      </li>
    </ul>
    <p>
      Verileri adım adım kendi sunucumuza taşıyoruz. Taşınan her bölümde bu
      listeyi güncelleriz.
    </p>

    <h2>5. Keşfet ve görünürlük</h2>
    <p>
      Keşfet’te görünmek isteğe bağlıdır. Hesap ayarlarından canlı oyun, listeler
      ve platform ikonlarının görünürlüğünü kısıtlayabilirsin.
    </p>

    <h2>6. Hakların</h2>
    <p>
      6698 sayılı Kişisel Verilerin Korunması Kanunu’nun (KVKK) 11. maddesi
      kapsamında verilerinin işlenip işlenmediğini öğrenebilir, verilerine
      erişmeyi, düzeltilmesini veya hesabının silinmesini isteyebilirsin.
      Panelden listelerini yönetebilir; kalıcı silme / ban kaldırma için
      <NuxtLink to="/iletisim">iletişime</NuxtLink> yazabilirsin.
    </p>

    <h2>7. Değişiklikler</h2>
    <p>
      Bu metni güncellediğimizde tarih yenilenir. Önemli değişikliklerde paneli
      veya iletişim kanalını kullanırız.
    </p>
  </LegalDocPage>
</template>
