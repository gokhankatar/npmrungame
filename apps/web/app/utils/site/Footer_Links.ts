import type { Footer_Link, Footer_Social_Links } from "~/composables/core/interfaces";

export const footer_links: Footer_Link[] = [
  {
    title: "Keşfet",
    items: [
      {
        subtitle: "Anasayfa",
        path: "/",
      },
      {
        subtitle: "En çok oynananlar",
        path: "/en-cok-oynananlar",
      },
      {
        subtitle: "Top 9",
        path: "/top-9",
      },
      {
        subtitle: "Hakkımızda",
        path: "/hakkimizda",
      },
      {
        subtitle: "İletişim",
        path: "/iletisim",
      },
      {
        subtitle: "Rehberler",
        path: "/rehber",
      },
      {
        subtitle: "Steam gizlilik",
        path: "/rehber/steam-gizlilik",
      },
      {
        subtitle: "Sıralama algoritması",
        path: "/rehber/siralama-algoritmasi",
      },
    ],
  },
  {
    title: "Hesap",
    items: [
      {
        subtitle: "Giriş",
        path: "/auth/login",
      },
      {
        subtitle: "Kayıt ol",
        path: "/auth/register",
      },
      {
        subtitle: "Panel",
        path: "/dashboard",
      },
    ],
  },
];

export const footer_social_links: Footer_Social_Links[] = [
  {
    title: "Twitter",
    icon: "mdi-twitter",
    link: "https://x.com/gokhan_vue",
  },
  {
    title: "Youtube",
    icon: "mdi-youtube",
    link: "https://www.youtube.com/@npmrungame",
  },
  {
    title: "Linkedin",
    icon: "mdi-linkedin",
    link: "https://www.linkedin.com/in/gokhankatar/",
  },
  {
    title: "Github",
    icon: "mdi-github",
    link: "https://github.com/gokhankatar",
  },
];
