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
    status: "planned",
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
