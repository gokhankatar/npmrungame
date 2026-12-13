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
  /** Yalnızca yönetici (owner değil) */
  managerOnly?: boolean;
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
    title: "Bildirimler",
    titleKey: "panel.nav.notifications",
    to: "/dashboard/notifications",
    icon: "mdi-bell-outline",
  },
  {
    title: "Arkadaşlarım",
    titleKey: "panel.nav.friends",
    to: "/dashboard/friends",
    icon: "mdi-account-group-outline",
  },
  {
    title: "Top 9 listem",
    titleKey: "panel.nav.top9",
    to: "/top-10",
    icon: "mdi-numeric-9-plus-box-multiple-outline",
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
        title: "Bir ara oynayacaklarım",
        titleKey: "panel.nav.toPlay",
        to: "/dashboard/to-play",
        icon: "mdi-playlist-play",
      },
      {
        title: "Bu yıl bitirdiklerim",
        titleKey: "panel.nav.target2026",
        to: "/dashboard/target-2026",
        icon: "mdi-calendar-check",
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
        title: "YouTube",
        titleKey: "panel.nav.platforms.youtube",
        to: "/dashboard/platforms/youtube",
        icon: "mdi-youtube",
      },
      {
        title: "Epic Games",
        titleKey: "panel.nav.platforms.epic",
        to: "/dashboard/platforms/epic",
        icon: "mdi-storefront-outline",
      },
      {
        title: "PlayStation",
        titleKey: "panel.nav.platforms.playstation",
        to: "/dashboard/platforms/playstation",
        icon: "mdi-sony-playstation",
      },
      {
        title: "Xbox",
        titleKey: "panel.nav.platforms.xbox",
        to: "/dashboard/platforms/xbox",
        icon: "mdi-microsoft-xbox",
      },
    ],
  },
  {
    title: "Yönetim",
    titleKey: "panel.nav.admin",
    icon: "mdi-shield-account",
    adminAccess: true,
    children: [
      {
        title: "Dashboard",
        titleKey: "panel.nav.players",
        to: "/dashboard/players",
        icon: "mdi-view-dashboard-variant-outline",
        ownerOnly: true,
      },
      {
        title: "Geliştirme önerisi",
        titleKey: "panel.nav.devSuggest",
        to: "/dashboard/suggestions",
        icon: "mdi-lightbulb-on-outline",
        managerOnly: true,
      },
      {
        title: "Geliştirme önerileri",
        titleKey: "panel.nav.devSuggestInbox",
        to: "/dashboard/suggestions",
        icon: "mdi-message-text-outline",
        ownerOnly: true,
      },
      {
        title: "Destek talebi",
        titleKey: "panel.nav.support",
        to: "/dashboard/support",
        icon: "mdi-lifebuoy",
        managerOnly: true,
      },
      {
        title: "Destek kuyruğu",
        titleKey: "panel.nav.supportInbox",
        to: "/dashboard/support",
        icon: "mdi-headset",
        ownerOnly: true,
      },
      {
        title: "Yol haritası",
        titleKey: "panel.nav.roadmap",
        to: "/dashboard/roadmap",
        icon: "mdi-map-marker-path",
      },
      {
        title: "Duyurular",
        titleKey: "panel.nav.announcements",
        to: "/dashboard/announcements",
        icon: "mdi-bullhorn-outline",
        ownerOnly: true,
      },
      {
        title: "Site trafiği",
        titleKey: "panel.nav.traffic",
        to: "/dashboard/traffic",
        icon: "mdi-chart-line",
        ownerOnly: true,
      },
    ],
  },
];

/** Kart / sayım için düz liste (grupları açar) */
export function flattenPanelNav(items: PanelNavItem[]): PanelNavItem[] {
  return items.flatMap((item) =>
    item.children?.length ? item.children : [item]
  );
}
