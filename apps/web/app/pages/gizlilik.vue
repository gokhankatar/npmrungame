<script setup lang="ts">
import LegalDocPage from "~/components/legal/LegalDocPage.vue";

definePageMeta({ layout: false });

useSeoMeta({
  title: tt("Gizlilik politikası | npmrungame"),
  description:
    tt("npmrungame hangi verileri tutar, hesaplarına nasıl bakılır ve neleri yapamayız — şeffaf gizlilik özeti."),
});
</script>

<template>
  <LegalDocPage
    :eyebrow="tt('Yasal')"
    :title="tt('Gizlilik politikası')"
    :lead="tt('Hesabın sana aittir. Panelini yönetmek için gerekli veriyi tutarız; gereksiz yetki istemez, şifreni göremeyiz ve oyun hesaplarını senin yerine yönetmeyiz.')"
    :updated="tt('20 Aralık 2026')"
  >
    <h2>{{ tt("1. Kimiz?") }}</h2>
    <p>
      {{ tt("npmrungame kişisel oyun takip paneli ve sosyal keşif özellikleriyle çalışan bir web uygulamasıdır. İletişim:") }}
      <NuxtLink to="/iletisim">/iletisim</NuxtLink>
      {{ tt("veya") }}
      <a href="mailto:npmrungame@gmail.com">npmrungame@gmail.com</a>.
    </p>

    <h2>{{ tt("2. Hangi verileri tutarız?") }}</h2>
    <ul>
      <li>
        <strong>{{ tt("Hesap:") }}</strong> {{ tt("e-posta, görünen ad, kullanıcı adı, isteğe bağlı profil fotoğrafı.") }}
      </li>
      <li>
        <strong>{{ tt("Panel içerikleri:") }}</strong> {{ tt("oyun listelerin (oynuyor, bitirdi, radar, backlog, bu yıl), hedefler, quiz sonuçların, puanların, rozetlerin, arkadaşlıkların, mesajların ve keşfet tercihlerin.") }}
      </li>
      <li>
        <strong>{{ tt("Bağlı platformlar:") }}</strong> {{ tt("Steam ID; PlayStation, Xbox ve YouTube için bağlantı anahtarları (token); masaüstü uygulamamızla bağlarsan Epic Games ve Nintendo oyun, süre ve başarım bilgilerin, bilgisayarında kurulu Ubisoft oyunların, kazandığın başarımlar ve oynama süren (uygulama ölçer; önceki süre için Windows'un yalnızca bu oyunlara ait kullanım kaydına bakılır). Bağlantı anahtarlarını diğer üyeler göremez; yalnızca senin verilerini çekmek için kullanılır.") }}
      </li>
      <li>
        <strong>{{ tt("Oyun çevirisi:") }}</strong> {{ tt("Oyun çevirisini kullanırsan hangi oyunu açtığın, çeviriyle kaç dakika oynadığın, gönderdiğin istek ve yamayı ne zaman indirdiğin. Ekran görüntün ve ekrandan okunan yazılar bilgisayarından çıkmaz.") }}
      </li>
      <li>
        <strong>{{ tt("Çeviri oylaması:") }}</strong> {{ tt("Oy verdiğin oyun. Üye olmadan oy verirsen kişi başına tek oy kuralı için bu tarayıcıya bir çerez bırakılır, IP adresin ve ülken kaydedilir. Bunları yalnızca site yönetimi görür; herkese açık sayfada yalnızca oy sayıları durur.") }}
      </li>
      <li>
        <strong>{{ tt("Forum:") }}</strong> {{ tt("Açtığın konular, cevapların, beğenilerin ve şikâyetlerin. Konu ve cevapların kullanıcı adınla herkese açıktır, arama motorlarında çıkabilir. Hesabın silinirse yazıların kalır ama adın kaldırılır.") }}
      </li>
      <li>
        <strong>{{ tt("İletişim formu:") }}</strong> {{ tt("ad, e-posta ve mesajın (yanıt için).") }}
      </li>
      <li>
        <strong>{{ tt("Teknik kayıtlar:") }}</strong> {{ tt("güvenlik ve hata ayıklama için sınırlı sunucu log’ları (IP adresi dahil).") }}
      </li>
      <li>
        <strong>{{ tt("Yaklaşık konum:") }}</strong> {{ tt("para birimini seçmek için IP adresinden yalnızca ülken bulunur. Bu işlem kendi sunucumuzda yapılır, sonucu hesabına kaydedilmez.") }}
      </li>
    </ul>

    <h2>{{ tt("3. Neleri yapamayız / yapmayız?") }}</h2>
    <ul>
      <li>
        {{ tt("Şifreni saklamayız; yalnızca geri çevrilemeyen bir özetini tutarız. Biz de okuyamayız, unutursan e-posta ile yenilersin.") }}
      </li>
      <li>
        {{ tt("Bağladığın platform hesaplarına “yönetici” olarak girmez; senin verdiğin bağlantı ile yalnızca senin paneline veri çekeriz.") }}
      </li>
      <li>
        {{ tt("Oyun satın alma, ban kaldırma, mağaza hesabı işlemleri yapamayız — bunlar ilgili platformun yetkisindedir.") }}
      </li>
      <li>
        {{ tt("Verilerini satmayız, spam için paylaşmayız.") }}
      </li>
    </ul>

    <h2>{{ tt("4. Veri nerede tutulur?") }}</h2>
    <p>
      {{ tt("Site, hesabın ve panel verilerin Türkiye’de kiraladığımız kendi sunucumuzdadır. Şu hizmetlerden de yararlanırız; bunların sunucuları yurt dışında olabilir:") }}
    </p>
    <ul>
      <li><strong>{{ tt("Google:") }}</strong> {{ tt("yalnızca Google ile giriş yaptığında kimliğini doğrulamak için.") }}</li>
      <li><strong>{{ tt("Supabase:") }}</strong> {{ tt("yüklediğin profil görselleri.") }}</li>
      <li>
        <strong>{{ tt("Gmail (Google):") }}</strong> {{ tt("doğrulama, şifre ve iletişim e-postalarının gönderimi.") }}
      </li>
      <li>
        <strong>{{ tt("Sentry:") }}</strong> {{ tt("hata kayıtları. Bir hata oluştuğunda, hatayı anlayabilmek için o andaki ekranın kısa bir kaydı da gönderilebilir; bu kayıtta yazılar ve görseller gizlenir.") }}
      </li>
      <li>
        <strong>{{ tt("Google Analytics:") }}</strong> {{ tt("yalnızca çerez onayı verirsen ziyaret ölçümü.") }}
      </li>
    </ul>
    <p>
      {{ tt("Verileri adım adım kendi sunucumuza taşıyoruz. Taşınan her bölümde bu listeyi güncelleriz.") }}
    </p>

    <h2>{{ tt("5. Keşfet ve görünürlük") }}</h2>
    <p>
      {{ tt("Keşfet’te görünmek isteğe bağlıdır. Hesap ayarlarından canlı oyun, listeler ve platform ikonlarının görünürlüğünü kısıtlayabilirsin.") }}
    </p>

    <h2>{{ tt("6. Hakların") }}</h2>
    <p>
      {{ tt("6698 sayılı Kişisel Verilerin Korunması Kanunu’nun (KVKK) 11. maddesi kapsamında verilerinin işlenip işlenmediğini öğrenebilir, verilerine erişmeyi, düzeltilmesini veya hesabının silinmesini isteyebilirsin. Panelden listelerini yönetebilir; kalıcı silme / ban kaldırma için") }}
      <NuxtLink to="/iletisim">{{ tt("iletişime") }}</NuxtLink> {{ tt("yazabilirsin.") }}
    </p>

    <h2>{{ tt("7. Değişiklikler") }}</h2>
    <p>
      {{ tt("Bu metni güncellediğimizde tarih yenilenir. Önemli değişikliklerde paneli veya iletişim kanalını kullanırız.") }}
    </p>
  </LegalDocPage>
</template>
