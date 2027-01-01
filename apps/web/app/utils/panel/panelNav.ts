/** Epic Games logosu (Simple Icons, CC0) — MDI'da yok; Vuetify `svg:` ön ekiyle çizilir */
export const EPIC_GAMES_ICON =
  "svg:M3.537 0C2.165 0 1.66.506 1.66 1.879V18.44a4.262 4.262 0 00.02.433c.031.3.037.59.316.92.027.033.311.245.311.245.153.075.258.13.43.2l8.335 3.491c.433.199.614.276.928.27h.002c.314.006.495-.071.928-.27l8.335-3.492c.172-.07.277-.124.43-.2 0 0 .284-.211.311-.243.28-.33.285-.621.316-.92a4.261 4.261 0 00.02-.434V1.879c0-1.373-.506-1.88-1.878-1.88zm13.366 3.11h.68c1.138 0 1.688.553 1.688 1.696v1.88h-1.374v-1.8c0-.369-.17-.54-.523-.54h-.235c-.367 0-.537.17-.537.539v5.81c0 .369.17.54.537.54h.262c.353 0 .523-.171.523-.54V8.619h1.373v2.143c0 1.144-.562 1.71-1.7 1.71h-.694c-1.138 0-1.7-.566-1.7-1.71V4.82c0-1.144.562-1.709 1.7-1.709zm-12.186.08h3.114v1.274H6.117v2.603h1.648v1.275H6.117v2.774h1.74v1.275h-3.14zm3.816 0h2.198c1.138 0 1.7.564 1.7 1.708v2.445c0 1.144-.562 1.71-1.7 1.71h-.799v3.338h-1.4zm4.53 0h1.4v9.201h-1.4zm-3.13 1.235v3.392h.575c.354 0 .523-.171.523-.54V4.965c0-.368-.17-.54-.523-.54zm-3.74 10.147a1.708 1.708 0 01.591.108 1.745 1.745 0 01.49.299l-.452.546a1.247 1.247 0 00-.308-.195.91.91 0 00-.363-.068.658.658 0 00-.28.06.703.703 0 00-.224.163.783.783 0 00-.151.243.799.799 0 00-.056.299v.008a.852.852 0 00.056.31.7.7 0 00.157.245.736.736 0 00.238.16.774.774 0 00.303.058.79.79 0 00.445-.116v-.339h-.548v-.565H7.37v1.255a2.019 2.019 0 01-.524.307 1.789 1.789 0 01-.683.123 1.642 1.642 0 01-.602-.107 1.46 1.46 0 01-.478-.3 1.371 1.371 0 01-.318-.455 1.438 1.438 0 01-.115-.58v-.008a1.426 1.426 0 01.113-.57 1.449 1.449 0 01.312-.46 1.418 1.418 0 01.474-.309 1.58 1.58 0 01.598-.111 1.708 1.708 0 01.045 0zm11.963.008a2.006 2.006 0 01.612.094 1.61 1.61 0 01.507.277l-.386.546a1.562 1.562 0 00-.39-.205 1.178 1.178 0 00-.388-.07.347.347 0 00-.208.052.154.154 0 00-.07.127v.008a.158.158 0 00.022.084.198.198 0 00.076.066.831.831 0 00.147.06c.062.02.14.04.236.061a3.389 3.389 0 01.43.122 1.292 1.292 0 01.328.17.678.678 0 01.207.24.739.739 0 01.071.337v.008a.865.865 0 01-.081.382.82.82 0 01-.229.285 1.032 1.032 0 01-.353.18 1.606 1.606 0 01-.46.061 2.16 2.16 0 01-.71-.116 1.718 1.718 0 01-.593-.346l.43-.514c.277.223.578.335.9.335a.457.457 0 00.236-.05.157.157 0 00.082-.142v-.008a.15.15 0 00-.02-.077.204.204 0 00-.073-.066.753.753 0 00-.143-.062 2.45 2.45 0 00-.233-.062 5.036 5.036 0 01-.413-.113 1.26 1.26 0 01-.331-.16.72.72 0 01-.222-.243.73.73 0 01-.082-.36v-.008a.863.863 0 01.074-.359.794.794 0 01.214-.283 1.007 1.007 0 01.34-.185 1.423 1.423 0 01.448-.066 2.006 2.006 0 01.025 0zm-9.358.025h.742l1.183 2.81h-.825l-.203-.499H8.623l-.198.498h-.81zm2.197.02h.814l.663 1.08.663-1.08h.814v2.79h-.766v-1.602l-.711 1.091h-.016l-.707-1.083v1.593h-.754zm3.469 0h2.235v.658h-1.473v.422h1.334v.61h-1.334v.442h1.493v.658h-2.255zm-5.3.897l-.315.793h.624zm-1.145 5.19h8.014l-4.09 1.348z";

import type { RoleCap } from "../../../../../packages/shared/src/rolePerms";
import { recapOpen } from "~/utils/recap/recapRules";

export type PanelNavItem = {
  title: string;
  /** i18n key for title */
  titleKey: string;
  icon: string;
  to?: string;
  /** Sadece kanal sahibi (owner UUID) görür */
  ownerOnly?: boolean;
  /** Owner veya yönetici (manager) görür */
  adminAccess?: boolean;
  /** Kanal sahibi dışındaki herkes */
  memberOnly?: boolean;
  /** Owner veya üst yönetici görür */
  seniorAccess?: boolean;
  /** Rol yönetimindeki yetki: owner ya da bu yetkisi açık rol görür */
  cap?: RoleCap;
  /** Servisler: içinde en az bir kart görünen herkes */
  staffAccess?: boolean;
  /** Yalnızca Epic / Nintendo / Ubisoft connector bağlı kullanıcı görür */
  connectorOnly?: boolean;
  /** Grup hızlı erişim önerilerinde gösterilmez */
  noQuickAccess?: boolean;
  /** Parent menü — alt öğeler */
  children?: PanelNavItem[];
};

export const panelNavItems: PanelNavItem[] = [
  {
    title: "Özet",
    titleKey: "panel.nav.home",
    to: "/dashboard",
    icon: "mdi-view-dashboard-outline",
  },
  {
    title: "Keşfet",
    titleKey: "panel.nav.discover",
    to: "/kesfet",
    icon: "mdi-compass-outline",
  },
  {
    title: "Forum",
    titleKey: "panel.nav.forum",
    to: "/forum",
    icon: "mdi-forum-outline",
  },
  {
    title: "Oyunlarım",
    titleKey: "panel.nav.myGames",
    icon: "mdi-gamepad-variant-outline",
    children: [
      {
        title: "Şu an oynadıklarım",
        titleKey: "panel.nav.playing",
        to: "/dashboard/playing",
        icon: "mdi-play-circle-outline",
      },
      {
        title: "Bitirdiğim oyunlar",
        titleKey: "panel.nav.completed",
        to: "/dashboard/completed",
        icon: "mdi-trophy-outline",
      },
      {
        title: "Radarımdaki oyunlar",
        titleKey: "panel.nav.radar",
        to: "/dashboard/radar",
        icon: "mdi-radar",
      },
      {
        title: "Bu yıl bitirdiklerim",
        titleKey: "panel.nav.target2026",
        to: "/dashboard/target-2026",
        icon: "mdi-calendar-check",
      },
      // Yıl özeti yalnızca açık olduğu dönemde (15 – 31 Aralık) menüde
      ...(recapOpen()
        ? [
            {
              title: "Yıl özetim",
              titleKey: "panel.nav.recap",
              to: "/dashboard/yil-ozeti",
              icon: "mdi-movie-open-star-outline",
            },
          ]
        : []),
      {
        title: "Top 9 listem",
        titleKey: "panel.nav.top9",
        to: "/top-10",
        icon: "mdi-numeric-9-plus-box-multiple-outline",
      },
    ],
  },
  {
    title: "Sosyal",
    titleKey: "panel.nav.social",
    icon: "mdi-account-heart-outline",
    children: [
      {
        title: "Arkadaşlarım",
        titleKey: "panel.nav.friends",
        to: "/dashboard/friends",
        icon: "mdi-account-group-outline",
      },
      {
        title: "Mesajlar",
        titleKey: "panel.nav.messages",
        to: "/dashboard/messages",
        icon: "mdi-message-text-outline",
      },
      {
        title: "Bildirimler",
        titleKey: "panel.nav.notifications",
        to: "/dashboard/notifications",
        icon: "mdi-bell-outline",
      },
    ],
  },
  {
    title: "Asistan",
    titleKey: "panel.nav.suggest",
    icon: "mdi-robot-happy-outline",
    children: [
      {
        title: "Ne oynasam",
        titleKey: "panel.nav.playFit",
        to: "/dashboard/ne-oynasam",
        icon: "mdi-lightbulb-on-outline",
      },
      {
        title: "Oynama planım",
        titleKey: "panel.nav.playPlan",
        to: "/dashboard/oynama-plani",
        icon: "mdi-calendar-clock",
      },
      {
        title: "Oyuncu kimliğim",
        titleKey: "panel.nav.identity",
        to: "/dashboard/oyuncu-kimligi",
        icon: "mdi-card-account-details-star-outline",
      },
      {
        title: "Ne izlesem",
        titleKey: "panel.nav.watchFit",
        to: "/dashboard/ne-izlesem",
        icon: "mdi-popcorn",
      },
      {
        title: "HOKS POKS",
        titleKey: "panel.nav.hoksPoks",
        to: "/dashboard/hoks-poks",
        icon: "mdi-auto-fix",
      },
      {
        title: "Oyun rehberleri",
        titleKey: "panel.nav.gameGuides",
        to: "/oyun-rehberi",
        icon: "mdi-compass-outline",
      },
    ],
  },
  {
    title: "Oyun alanı",
    titleKey: "panel.nav.playground",
    icon: "mdi-gamepad-square-outline",
    children: [
      {
        title: "Quizler",
        titleKey: "panel.nav.quiz",
        to: "/dashboard/quiz",
        icon: "mdi-head-question-outline",
      },
      {
        title: "Piksel Avı",
        titleKey: "panel.nav.pixel",
        to: "/dashboard/piksel-avi",
        icon: "mdi-dots-grid",
      },
      {
        title: "Oyun hediyesi",
        titleKey: "panel.nav.gift",
        to: "/dashboard/oyun-hediyesi",
        icon: "mdi-gift-outline",
        // Kampanyanın hukuki durumu netleşene kadar yalnızca site sahibi görür
        ownerOnly: true,
      },
    ],
  },
  {
    title: "Platformlar",
    titleKey: "panel.nav.platforms",
    icon: "mdi-devices",
    children: [
      {
        title: "Steam",
        titleKey: "panel.nav.platforms.steam",
        to: "/dashboard/platforms/steam",
        icon: "mdi-steam",
      },
      {
        title: "Epic Games",
        titleKey: "panel.nav.platforms.epic",
        to: "/dashboard/platforms/epic",
        icon: EPIC_GAMES_ICON,
      },
      {
        title: "Xbox",
        titleKey: "panel.nav.platforms.xbox",
        to: "/dashboard/platforms/xbox",
        icon: "mdi-microsoft-xbox",
      },
      {
        title: "Nintendo",
        titleKey: "panel.nav.platforms.nintendo",
        to: "/dashboard/platforms/nintendo",
        icon: "mdi-nintendo-switch",
      },
      {
        title: "Ubisoft",
        titleKey: "panel.nav.platforms.ubisoft",
        to: "/dashboard/platforms/ubisoft",
        icon: "mdi-ubisoft",
      },
      {
        title: "PlayStation",
        titleKey: "panel.nav.platforms.playstation",
        to: "/dashboard/platforms/playstation",
        icon: "mdi-sony-playstation",
      },
      {
        title: "YouTube",
        titleKey: "panel.nav.platforms.youtube",
        to: "/dashboard/platforms/youtube",
        icon: "mdi-youtube",
      },
      {
        title: "Uygulama ve senkronizasyon",
        titleKey: "panel.nav.sync",
        to: "/dashboard/sync",
        icon: "mdi-sync",
        connectorOnly: true,
      },
    ],
  },
  {
    title: "Öneri ve destek",
    titleKey: "panel.nav.feedback",
    icon: "mdi-lightbulb-on-outline",
    noQuickAccess: true,
    children: [
      {
        title: "Geliştirme önerisi",
        titleKey: "panel.nav.devSuggest",
        to: "/dashboard/suggestions",
        icon: "mdi-lightbulb-on-outline",
        memberOnly: true,
      },
      {
        title: "Destek talebi",
        titleKey: "panel.nav.support",
        to: "/dashboard/support",
        icon: "mdi-lifebuoy",
        memberOnly: true,
      },
    ],
  },
  {
    title: "Yönetim",
    titleKey: "panel.nav.admin",
    icon: "mdi-shield-account",
    // Grup herkese açık; her alt öğe kendi yetkisiyle süzülür (boş grup gizlenir)
    noQuickAccess: true,
    children: [
      {
        title: "Dashboard",
        titleKey: "panel.nav.players",
        to: "/dashboard/players",
        icon: "mdi-view-dashboard-variant-outline",
        cap: "page.players",
      },
      {
        title: "Servisler",
        titleKey: "panel.nav.services",
        to: "/dashboard/servisler",
        icon: "mdi-view-grid-plus-outline",
        staffAccess: true,
      },
    ],
  },
];

/**
 * Servisler sayfasındaki yönetim araçları (menüde tek "Servisler" satırı olarak durur).
 * Her kart kendi yetkisiyle süzülür; açıkken menüde "Servisler" seçili görünür.
 */
export const adminServiceItems: PanelNavItem[] = [
  {
    title: "Geliştirme önerileri",
    titleKey: "panel.nav.devSuggestInbox",
    to: "/dashboard/suggestions",
    icon: "mdi-message-text-outline",
    cap: "suggestions.read",
  },
  {
    title: "Destek kuyruğu",
    titleKey: "panel.nav.supportInbox",
    to: "/dashboard/support",
    icon: "mdi-headset",
    cap: "support.read",
  },
  {
    title: "Yol haritası",
    titleKey: "panel.nav.roadmap",
    to: "/dashboard/roadmap",
    icon: "mdi-map-marker-path",
    cap: "page.roadmap",
  },
  {
    title: "Duyurular",
    titleKey: "panel.nav.announcements",
    to: "/dashboard/announcements",
    icon: "mdi-bullhorn-outline",
    ownerOnly: true,
  },
  {
    title: "Quiz yönetimi",
    titleKey: "panel.nav.quizAdmin",
    to: "/dashboard/quiz-sorulari",
    icon: "mdi-head-question-outline",
    ownerOnly: true,
  },
  {
    title: "Oyun rehberleri",
    titleKey: "panel.nav.guidesAdmin",
    to: "/dashboard/oyun-rehberleri",
    icon: "mdi-book-open-variant",
    ownerOnly: true,
  },
  {
    title: "Site trafiği",
    titleKey: "panel.nav.traffic",
    to: "/dashboard/traffic",
    icon: "mdi-chart-line",
    cap: "page.traffic",
  },
  {
    title: "Rol yönetimi",
    titleKey: "panel.nav.roles",
    to: "/dashboard/roller",
    icon: "mdi-shield-key-outline",
    ownerOnly: true,
  },
  {
    title: "Masaüstü kullanıcıları",
    titleKey: "panel.services.desktop",
    to: "/dashboard/masaustu-kullanicilari",
    icon: "mdi-monitor-dashboard",
    cap: "page.desktop",
  },
  {
    title: "Sonu olmayan oyunlar",
    titleKey: "panel.services.endless",
    to: "/dashboard/sonu-olmayan-oyunlar",
    icon: "mdi-infinity",
    ownerOnly: true,
  },
  {
    title: "Sunucumuzdaki veriler",
    titleKey: "panel.services.catalog",
    to: "/dashboard/katalog",
    icon: "mdi-database-sync-outline",
    ownerOnly: true,
  },
  {
    title: "Kayıt silmek isteyenler",
    titleKey: "panel.services.deletions",
    to: "/dashboard/hesap-silme",
    icon: "mdi-account-remove-outline",
    ownerOnly: true,
  },
  {
    title: "Analiz kayıtları",
    titleKey: "panel.services.analyses",
    to: "/dashboard/analiz-kayitlari",
    icon: "mdi-text-box-search-outline",
    ownerOnly: true,
  },
  {
    title: "Sunucu durumu",
    titleKey: "panel.services.server",
    to: "/dashboard/sunucu",
    icon: "mdi-server",
    ownerOnly: true,
  },
  {
    title: "Yapay zekâ kullanımı",
    titleKey: "panel.services.ai",
    to: "/dashboard/yapay-zeka",
    icon: "mdi-robot-outline",
    ownerOnly: true,
  },
  {
    title: "Oyun çevirisi",
    titleKey: "panel.services.translate",
    to: "/dashboard/oyun-cevirisi",
    icon: "mdi-translate",
    ownerOnly: true,
  },
  {
    title: "YouTube kuyruğu",
    titleKey: "panel.services.ytQueue",
    to: "/dashboard/youtube-kuyrugu",
    icon: "mdi-youtube",
    ownerOnly: true,
  },
  {
    title: "Jeton talepleri",
    titleKey: "panel.services.claims",
    to: "/dashboard/jeton-talepleri",
    icon: "mdi-star-circle-outline",
    ownerOnly: true,
  },
  {
    title: "Forum yönetimi",
    titleKey: "panel.services.forum",
    to: "/dashboard/forum-yonetimi",
    icon: "mdi-forum-outline",
    cap: "forum",
  },
  {
    title: "Mail deneme",
    titleKey: "panel.services.mailDemo",
    to: "/dashboard/mail-deneme",
    icon: "mdi-email-send-outline",
    ownerOnly: true,
  },
  {
    title: "Kampanya yönetimi",
    titleKey: "panel.services.gift",
    to: "/dashboard/kampanya-yonetimi",
    icon: "mdi-gift-outline",
    ownerOnly: true,
  },
];

/** Kart / sayım için düz liste (grupları açar) */
export function flattenPanelNav(items: PanelNavItem[]): PanelNavItem[] {
  return items.flatMap((item) =>
    item.children?.length ? item.children : [item]
  );
}
