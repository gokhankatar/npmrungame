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
    updated="11 Aralık 2026"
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
        radar, backlog, bu yıl), hedefler, arkadaşlık ve keşfet tercihleri.
      </li>
      <li>
        <strong>Bağlı platformlar:</strong> Steam ID; PlayStation / YouTube için
        oturum token’ları (yalnız hesabınla ilgili API çağrıları için).
      </li>
      <li>
        <strong>İletişim formu:</strong> ad, e-posta ve mesajın (yanıt için).
      </li>
      <li>
        <strong>Teknik kayıtlar:</strong> güvenlik ve hata ayıklama için sınırlı
        sunucu log’ları.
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
        Steam / PlayStation / YouTube hesaplarına “yönetici” olarak girmez;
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
      Kimlik ve panel verileri Firebase (Google) üzerinde; profil görselleri
      Supabase depolamada tutulabilir. E-posta bildirimleri (doğrulama, iletişim)
      yapılandırılmış mail servisi üzerinden gider.
    </p>

    <h2>5. Keşfet ve görünürlük</h2>
    <p>
      Keşfet’te görünmek isteğe bağlıdır. Hesap ayarlarından canlı oyun, listeler
      ve platform ikonlarının görünürlüğünü kısıtlayabilirsin.
    </p>

    <h2>6. Hakların</h2>
    <p>
      Verilerine erişim, düzeltme veya hesabının silinmesini talep edebilirsin.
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
