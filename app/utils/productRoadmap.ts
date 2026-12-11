/** Ürün yol haritası — yöneticilere gösterilen plan maddeleri */

export type RoadmapStatus = "planned" | "research" | "in_progress" | "done";

export type RoadmapItem = {
  id: string;
  /** i18n key: panel.roadmap.items.{id}.title */
  titleKey: string;
  /** i18n key: panel.roadmap.items.{id}.blurb */
  blurbKey: string;
  status: RoadmapStatus;
  icon: string;
};

/** Owner’ın arayüzden eklediği maddeler (Firestore) */
export type ProductRoadmapCustomItem = {
  id: string;
  title: string;
  blurb: string;
  status: RoadmapStatus;
  icon: string;
  createdAtMs: number;
};

export type RoadmapViewItem = {
  id: string;
  title: string;
  blurb: string;
  status: RoadmapStatus;
  icon: string;
  source: "builtin" | "custom";
};

export const ROADMAP_STATUSES: RoadmapStatus[] = [
  "planned",
  "research",
  "in_progress",
  "done",
];

/** Vuetify chip prepend ikonları */
export const ROADMAP_STATUS_ICONS: Record<RoadmapStatus, string> = {
  planned: "mdi-calendar-clock-outline",
  research: "mdi-magnify-scan",
  in_progress: "mdi-progress-clock",
  done: "mdi-check-circle",
};

export const ROADMAP_STATUS_COLORS: Record<RoadmapStatus, string> = {
  planned: "#60a5fa",
  research: "#fbbf24",
  in_progress: "#69f0ae",
  done: "#94a3b8",
};

export const ROADMAP_ICONS = [
  "mdi-map-marker-path",
  "mdi-storefront-outline",
  "mdi-microsoft-xbox",
  "mdi-gamepad-variant-outline",
  "mdi-controller-classic-outline",
  "mdi-steam",
  "mdi-sony-playstation",
  "mdi-youtube",
  "mdi-lightning-bolt-outline",
  "mdi-puzzle-outline",
  "mdi-account-group-outline",
  "mdi-cellphone",
] as const;

export const PRODUCT_ROADMAP: RoadmapItem[] = [
  {
    id: "epic",
    titleKey: "panel.roadmap.items.epic.title",
    blurbKey: "panel.roadmap.items.epic.blurb",
    status: "planned",
    icon: "mdi-storefront-outline",
  },
  {
    id: "xbox",
    titleKey: "panel.roadmap.items.xbox.title",
    blurbKey: "panel.roadmap.items.xbox.blurb",
    status: "in_progress",
    icon: "mdi-microsoft-xbox",
  },
  {
    id: "ea",
    titleKey: "panel.roadmap.items.ea.title",
    blurbKey: "panel.roadmap.items.ea.blurb",
    status: "planned",
    icon: "mdi-gamepad-variant-outline",
  },
  {
    id: "ubisoft",
    titleKey: "panel.roadmap.items.ubisoft.title",
    blurbKey: "panel.roadmap.items.ubisoft.blurb",
    status: "planned",
    icon: "mdi-controller-classic-outline",
  },
];
