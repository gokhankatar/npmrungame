<script setup lang="ts">
import { desktopApp } from "~/utils/desktop/desktopApp";
import { adminServiceItems, panelNavItems } from "~/utils/panel/panelNav";
import { useRoleCaps } from "~/composables/admin/useRoleCaps";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useAppTheme } from "~/composables/ui/useAppTheme";
import { useUserProfile } from "~/composables/auth/useUserProfile";
import { usePanelStreak } from "~/composables/panel/usePanelStreak";
import { useQuickAccess } from "~/composables/panel/useQuickAccess";
import PanelProfileMenu from "~/components/panel/PanelProfileMenu.vue";
import PanelNotifyBell from "~/components/panel/PanelNotifyBell.vue";
import PanelSearch from "~/components/panel/PanelSearch.vue";
import { useChatInbox, useChatLive } from "~/composables/social/useChatInbox";
import { useFriendInbox } from "~/composables/social/useFriendInbox";
import { useConnectorSync } from "~/composables/platforms/useConnectorSync";
import PanelFeatureAnnounce from "~/components/panel/PanelFeatureAnnounce.vue";
import PanelWideSuggest from "~/components/panel/PanelWideSuggest.vue";
import BadgeCelebrate from "~/components/badges/BadgeCelebrate.vue";
import { isWindowsBrowser } from "~/composables/ui/useAppDownload";
import store from "~/store/store";
import { formatAppVersionLabel } from "~/utils/site/appVersion";
import { REF_STORAGE_KEY } from "~/utils/referral/referral";
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { canViewSiteTraffic, isAppManager } from "~/utils/admin/userRoles";

const runtimeConfig = useRuntimeConfig();
const appVersionLabel = computed(() =>
  formatAppVersionLabel(String(runtimeConfig.public.appVersion || "1.3.0"))
);

const RAIL_STORAGE_KEY = "npmrungame.panel.rail";

const { tx } = useAppLocale();
const { theme } = useAppTheme();
const route = useRoute();
const { displayName, avatarSrc, user } = useUserProfile();
const { touchPanelVisit } = usePanelStreak();
const quickAccess = useQuickAccess();
const { unreadCount: chatUnread } = useChatInbox();
const userEmail = computed(() => String(user.value?.email || "").trim());
const userInitials = computed(() => {
  const n = displayName.value.trim();
  if (!n) return "?";
  const parts = n.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] || ""}${parts[1]![0] || ""}`.toUpperCase();
  }
  return n.slice(0, 2).toUpperCase();
});
const _store = store();
useChatLive(() => _store.user?.uid);
const mobileOpen = ref(false);
const searchOpen = ref(false);
/** Kısayol ipucu tarayıcıya göre; sunucuda bilinmediği için mount sonrası yazılır */
const searchHint = ref("");
const rail = ref(false);
/** Windows'ta tarayıcıdan bakana uygulamayı öner; mount sonrası bilinir */
const offerApp = ref(false);
/** Uygulamayı zaten kullanan (açık masaüstü oturumu olan) üyeye önerilmez */
onMounted(async () => {
  if (!isWindowsBrowser()) return;
  const token = await (useNuxtApp() as any).$auth?.currentUser?.getIdToken?.().catch(() => null);
  const r = token
    ? await $fetch<{ installed: boolean }>("/api/account/desktop-app", { headers: { Authorization: `Bearer ${token}` }, retry: 0 }).catch(() => null)
    : null;
  offerApp.value = !r?.installed;
});
/** Kayıtta girilen kayıt kodu (tarayıcıda bekliyor): hesap açıldıysa bir kez gönderilir; kesin cevapta silinir */
onMounted(async () => {
  let code = "";
  try {
    code = localStorage.getItem(REF_STORAGE_KEY) || "";
  } catch {
    return;
  }
  if (!code) return;
  const token = await (useNuxtApp() as any).$auth?.currentUser?.getIdToken?.().catch(() => null);
  if (!token) return;
  try {
    await $fetch("/api/referral/claim", { method: "POST", body: { code }, headers: { Authorization: `Bearer ${token}` }, retry: 0 });
    localStorage.removeItem(REF_STORAGE_KEY);
  } catch (e: any) {
    // 4xx (geçersiz kod, süresi geçti, kendi kodu) kesin: bir daha denenmez. Ağ / sunucu hatasında sonraki açılışta yeniden
    if (Number(e?.statusCode) >= 400 && Number(e?.statusCode) < 500 && e?.statusCode !== 429) localStorage.removeItem(REF_STORAGE_KEY);
  }
});
/** "Uygulama ve senkronizasyon": Epic / Nintendo bağlıysa ya da masaüstü uygulamasının içindeyse menüde görünür */
const connectorSync = useConnectorSync();
const inDesktopApp = ref(false);
onMounted(() => (inDesktopApp.value = !!desktopApp()));
watch(
  () => _store.user?.uid,
  (uid) => {
    if (uid) void connectorSync.load();
  },
  { immediate: true }
);

/** Rol yönetimindeki yetkiler (menü görünümü; denetim sunucuda) */
const roleCaps = useRoleCaps();

const visibleNavItems = computed(() => {
  const uid = _store.user?.uid;
  const connectorLinked = connectorSync.hasLinked.value || inDesktopApp.value;
  const owner = isChannelOwner(uid);
  const manager = isAppManager(uid, _store.user?.role);
  const admin = owner || manager;
  const senior = canViewSiteTraffic(uid, _store.user?.role);

  function canSee(item: (typeof panelNavItems)[number]): boolean {
    if (item.ownerOnly && !owner) return false;
    if (item.seniorAccess && !senior) return false;
    if (item.memberOnly && owner) return false;
    if (item.adminAccess && !admin) return false;
    if (item.cap && !roleCaps.can(item.cap)) return false;
    // Servisler: içinde görebileceği en az bir kart varsa
    if (item.staffAccess && !adminServiceItems.some((s) => canSee(s))) return false;
    if (item.connectorOnly && !connectorLinked) return false;
    return true;
  }

  return panelNavItems
    .filter((item) => canSee(item))
    .map((item) => {
      if (!item.children?.length) return item;
      return {
        ...item,
        children: item.children.filter((c) => canSee(c)),
      };
    })
    .filter((item) => !item.children || item.children.length > 0);
});

/** Servisler içindeki sayfalar açıkken menüde "Servisler" seçili görünür */
const SERVICE_PATHS = adminServiceItems.map((s) => s.to!).filter(Boolean);
/** Öneri / destek sayfaları üyeler için kendi menü satırlarında (owner için gelen kutusu) */
const isMemberPage = () => !isChannelOwner(_store.user?.uid) && /^\/dashboard\/(suggestions|support)(\/|$)/.test(route.path);
function isActive(to?: string) {
  if (!to) return false;
  if (to === "/dashboard/servisler" && SERVICE_PATHS.some((p) => route.path === p || route.path.startsWith(`${p}/`)) && !isMemberPage()) return true;
  if (to === "/dashboard") return route.path === "/dashboard";
  return route.path === to || route.path.startsWith(`${to}/`);
}

function isGroupActive(item: (typeof panelNavItems)[number]) {
  return !!item.children?.some((c) => isActive(c.to));
}

/** Aktif alt rota / rail iken ilgili <details> açık kalsın (Vue :open yok — native) */
function syncOpenNavGroups() {
  nextTick(() => {
    document.querySelectorAll<HTMLDetailsElement>(".panel-nav__group").forEach((el) => {
      if (rail.value) {
        el.open = true;
        return;
      }
      const activeChild = el.querySelector(
        ".panel-nav__link--child.panel-nav__link--active"
      );
      if (activeChild) el.open = true;
    });
  });
}

function onGroupToggle(ev: Event) {
  const el = ev.target as HTMLDetailsElement;
  if (!(el instanceof HTMLDetailsElement) || !el.open) return;
  // Rail'de hepsi birden açılır; kaydırma menüyü ortadan başlatıyordu
  if (rail.value) return;
  // Akordeon: biri açılınca açık olan diğer grupları kapat
  document
    .querySelectorAll<HTMLDetailsElement>(".panel-nav__group[open]")
    .forEach((other) => {
      if (other !== el) other.open = false;
    });
  nextTick(() => {
    el.scrollIntoView({ block: "nearest", behavior: "smooth" });
  });
}

function toggleRail() {
  rail.value = !rail.value;
  try {
    localStorage.setItem(RAIL_STORAGE_KEY, rail.value ? "1" : "0");
  } catch {
    /* ignore */
  }
}

onMounted(() => {
  searchHint.value = /mac|iphone|ipad/i.test(navigator.platform) ? " (⌘K)" : " (Ctrl K)";
  try {
    rail.value = localStorage.getItem(RAIL_STORAGE_KEY) === "1";
  } catch {
    rail.value = false;
  }
  touchPanelVisit();
  void quickAccess.hydrate().then(() => quickAccess.track(route.path));
  syncOpenNavGroups();
});

watch(
  () => _store.user?.uid,
  (uid) => {
    if (uid) {
      touchPanelVisit();
      void quickAccess.hydrate();
    }
  }
);

watch(
  () => route.path,
  (p) => {
    quickAccess.track(p);
    mobileOpen.value = false;
    syncOpenNavGroups();
  }
);

watch(rail, (isRail) => {
  if (!isRail) {
    // Rail'den çıkınca sadece aktif alt rotası olan grup açık kalsın
    nextTick(() => {
      document.querySelectorAll<HTMLDetailsElement>(".panel-nav__group").forEach((el) => {
        el.open = !!el.querySelector(
          ".panel-nav__link--child.panel-nav__link--active"
        );
      });
    });
    return;
  }
  syncOpenNavGroups();
});
</script>

<template>
  <div
    class="panel-shell"
    :class="{ 'panel-shell--rail': rail }"
    :data-theme="theme"
  >
    <!-- App bar (desktop + mobile) -->
    <header class="panel-appbar">
      <button
        type="button"
        class="panel-icon-btn panel-icon-btn--menu"
        :aria-label="tx('panel.menu')"
        @click="mobileOpen = !mobileOpen"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
          <path stroke-linecap="round" d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>

      <NuxtLink to="/dashboard" class="panel-brand panel-brand--bar">
        <img src="/media/brand/oyuntakip-logo.png" alt="" class="panel-brand__logo" />
        <span class="panel-brand__wordmark">
          <span class="panel-brand__title">{{ tx("panel.brand") }}</span>
          <span class="panel-brand__sub">{{ tx("panel.brand.sub") }}</span>
        </span>
      </NuxtLink>

      <div class="panel-appbar__spacer" aria-hidden="true" />

      <div class="panel-appbar__right">
        <button
          type="button"
          class="panel-icon-btn"
          aria-haspopup="dialog"
          :aria-label="tx('panel.search')"
          :title="tx('panel.search') + searchHint"
          @click="searchOpen = true"
        >
          <v-icon icon="mdi-magnify" size="20" />
        </button>
        <NuxtLink
          to="/"
          class="panel-icon-btn panel-icon-btn--home"
          :aria-label="tx('panel.profile.home')"
          :title="tx('panel.profile.home')"
        >
          <v-icon icon="mdi-home-outline" size="20" />
        </NuxtLink>
        <NuxtLink v-if="offerApp" to="/indir" class="panel-icon-btn" :aria-label="tt('Windows uygulamasını indir')" :title="tt('Windows uygulamasını indir')">
          <v-icon icon="mdi-download" size="20" />
        </NuxtLink>
        <PanelNotifyBell />
        <PanelProfileMenu />
      </div>
    </header>

    <div
      v-if="mobileOpen"
      class="panel-backdrop"
      aria-hidden="true"
      @click="mobileOpen = false"
    />

    <aside
      class="panel-sidebar"
      :class="{
        'panel-sidebar--open': mobileOpen,
        'panel-sidebar--rail': rail,
      }"
    >
      <div class="panel-sidebar__head">
        <NuxtLink
          to="/dashboard/account"
          class="panel-user"
          :title="displayName"
        >
          <img
            v-if="avatarSrc"
            :src="avatarSrc"
            alt=""
            class="panel-user__avatar"
          />
          <span
            v-else
            class="panel-user__avatar panel-user__avatar--fallback"
            aria-hidden="true"
          >{{ userInitials }}</span>
          <div class="panel-user__meta">
            <strong>{{ displayName }}</strong>
            <small v-if="userEmail">{{ userEmail }}</small>
          </div>
        </NuxtLink>

        <button
          type="button"
          class="panel-rail-btn"
          :aria-label="rail ? tx('panel.rail.expand') : tx('panel.rail.collapse')"
          :title="rail ? tx('panel.rail.expand') : tx('panel.rail.collapse')"
          @click="toggleRail"
        >
          <v-icon
            :icon="rail ? 'mdi-chevron-double-right' : 'mdi-chevron-double-left'"
            size="20"
          />
        </button>
      </div>

      <nav class="panel-nav" :aria-label="tx('panel.navLabel')">
        <template v-for="item in visibleNavItems" :key="item.titleKey">
          <details
            v-if="item.children?.length"
            class="panel-nav__group"
            :class="{
              'panel-nav__group--rail': rail,
              'panel-nav__group--active': isGroupActive(item),
            }"
            @toggle="onGroupToggle"
          >
            <summary
              class="panel-nav__link panel-nav__link--parent"
              :class="{ 'panel-nav__link--active': isGroupActive(item) }"
              :title="tx(item.titleKey)"
            >
              <v-icon
                class="panel-nav__icon"
                :icon="item.icon || 'mdi-shield-account'"
                size="20"
              />
              <span class="panel-nav__label">{{ tx(item.titleKey) }}</span>
              <span
                v-if="chatUnread > 0 && item.children.some((c) => c.to === '/dashboard/messages')"
                class="panel-nav__badge panel-nav__badge--group"
                >{{ chatUnread > 9 ? "9+" : chatUnread }}</span
              >
              <v-icon
                class="panel-nav__chevron"
                icon="mdi-chevron-down"
                size="18"
              />
            </summary>

            <div
              class="panel-nav__children"
              :class="{ 'panel-nav__children--rail': rail }"
            >
              <NuxtLink
                v-for="child in item.children"
                :key="child.to"
                :to="child.to!"
                class="panel-nav__link panel-nav__link--child"
                :class="{ 'panel-nav__link--active': isActive(child.to) }"
                :title="tx(child.titleKey)"
              >
                <v-icon :icon="child.icon" size="18" />
                <span class="panel-nav__label">{{ tx(child.titleKey) }}</span>
                <span
                  v-if="child.to === '/dashboard/messages' && chatUnread > 0"
                  class="panel-nav__badge"
                  >{{ chatUnread > 9 ? "9+" : chatUnread }}</span
                >
              </NuxtLink>
            </div>
          </details>

          <NuxtLink
            v-else-if="item.to"
            :to="item.to"
            class="panel-nav__link"
            :class="{ 'panel-nav__link--active': isActive(item.to) }"
            :title="tx(item.titleKey)"
          >
            <v-icon :icon="item.icon" size="20" />
            <span class="panel-nav__label">{{ tx(item.titleKey) }}</span>
          </NuxtLink>
        </template>
      </nav>

      <div class="panel-sidebar__foot">
        <div class="panel-sidebar__prefs">
          <CommonAppPreferences variant="inline" />
        </div>
        <p
          class="panel-sidebar__version"
          :title="`npmrungame ${appVersionLabel}`"
        >
          {{ appVersionLabel }}
        </p>
      </div>
    </aside>

    <main class="panel-main">
      <slot />
    </main>

    <PanelSearch v-model:open="searchOpen" :nav-items="visibleNavItems" />
    <PanelFeatureAnnounce />
    <ClientOnly><PanelWideSuggest /></ClientOnly>
    <PanelFriendsDock v-if="_store.user?.uid" />
    <ClientOnly><BadgeCelebrate /></ClientOnly>
  </div>
</template>

<style scoped>
.panel-shell {
  --panel-side-w: 16.5rem;
  --panel-rail-w: 4.5rem;
  --panel-appbar-h: 3.65rem;
  min-height: 100vh;
  min-height: 100dvh;
  max-width: 100%;
  padding-top: var(--panel-appbar-h);
  /* overflow-x clip → fixed sidebar / alt menüyü kırpabiliyor; taşmayı main’de kes */
  background: var(--panel-bg);
  color: var(--panel-text);
  font-family: "Montserrat", ui-sans-serif, system-ui, sans-serif;
  color-scheme: dark;
}

.panel-shell[data-theme="light"] {
  color-scheme: light;
}

.panel-appbar {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 55;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 0.45rem;
  height: var(--panel-appbar-h);
  width: 100%;
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
  padding: 0 0.65rem 0 0.55rem;
  border-bottom: 1px solid var(--panel-border);
  background: color-mix(in srgb, rgb(12 18 32 / 0.92) var(--dk), rgb(255 255 255 / 0.92));
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  /* overflow:hidden dropdown menüleri (TR / Sistem / profil) kesiyordu */
  overflow: visible;
}

.panel-shell[data-theme="light"] .panel-appbar {
  background: #ffffff;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
}

.panel-appbar__spacer {
  flex: 1 1 auto;
  min-width: 0.5rem;
}

.panel-appbar__right {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  flex: 0 0 auto;
  margin-left: auto;
  min-width: 0;
}

.panel-brand--bar {
  flex: 1 1 auto;
  min-width: 0;
  margin: 0;
  justify-content: flex-start;
  order: 0;
  overflow: hidden; /* sadece başlık ellipsis — menüleri etkilemez */
}

.panel-icon-btn {
  display: inline-flex;
  width: 2.25rem;
  height: 2.25rem;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--panel-border);
  border-radius: 0.65rem;
  background: transparent;
  color: var(--panel-text);
  text-decoration: none;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    color 0.15s ease,
    background 0.15s ease;
}

/* Zil ikonuyla aynı hover */
.panel-icon-btn:hover,
.panel-icon-btn:focus-visible {
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 45%, transparent);
  color: var(--panel-accent, #69f0ae);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 8%, transparent);
}

.panel-icon-btn svg {
  width: 1.15rem;
  height: 1.15rem;
}

@media (min-width: 1024px) {
  .panel-icon-btn--menu {
    display: none;
  }
}

.panel-brand {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  color: inherit;
  text-decoration: none;
  font-weight: 700;
  font-size: 0.9rem;
  min-width: 0;
}

.panel-brand__logo {
  width: 1.85rem;
  height: 1.85rem;
  border-radius: 9999px;
  object-fit: cover;
  flex-shrink: 0;
}

.panel-brand__wordmark {
  display: flex;
  flex-direction: column;
  gap: 0.05rem;
  min-width: 0;
  line-height: 1.1;
}

.panel-brand__title {
  background: var(
    --panel-title-grad,
    linear-gradient(120deg, #ffffff 0%, #69f0ae 52%, #b9f6ca 100%)
  );
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  font-size: 0.95rem;
  font-weight: 800;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}

.panel-brand--bar .panel-brand__title {
  font-size: clamp(0.92rem, 2vw, 1.28rem);
  letter-spacing: 0.04em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}

.panel-brand__sub {
  font-size: 0.65rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: lowercase;
  color: var(--panel-muted);
}

@media (max-width: 1023px) {
  /* Telefon ve tablet: ana sayfa bağlantısı profil menüsünde */
  .panel-icon-btn--home {
    display: none;
  }
}

@media (max-width: 520px) {
  .panel-brand__sub {
    display: none;
  }

  .panel-appbar {
    gap: 0.3rem;
    padding: 0 0.45rem 0 0.4rem;
  }

  .panel-appbar__right {
    gap: 0.25rem;
  }

  .panel-icon-btn {
    width: 2.05rem;
    height: 2.05rem;
  }
}

@media (max-width: 380px) {
  .panel-brand--bar .panel-brand__wordmark {
    display: none;
  }
}

.panel-user {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  flex: 1;
  min-width: 0;
  margin-right: 0;
  padding: 0.15rem 0;
  color: inherit;
  text-decoration: none;
}
.panel-user__avatar {
  width: 2.45rem;
  height: 2.45rem;
  border-radius: 9999px;
  object-fit: cover;
  flex-shrink: 0;
  border: 1.5px solid var(--panel-border);
  background: var(--panel-soft, rgb(0 0 0 / 0.22));
}
.panel-user__avatar--fallback {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.02em;
  color: var(--panel-accent, #69f0ae);
  background: var(--panel-icon-bg, rgb(105 240 174 / 0.12));
  border-color: var(--panel-icon-border, rgb(105 240 174 / 0.28));
}
.panel-user__meta {
  min-width: 0;
}
.panel-user__meta strong {
  display: block;
  font-size: 0.92rem;
  font-weight: 800;
  color: var(--panel-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.panel-user__meta small {
  display: block;
  margin-top: 0.18rem;
  font-size: 0.72rem;
  font-weight: 500;
  color: var(--panel-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}


.panel-backdrop {
  position: fixed;
  inset: 0;
  z-index: 45;
  background: rgb(var(--shade) / calc(0.45 * var(--sh)));
}

@media (min-width: 1024px) {
  .panel-backdrop {
    display: none;
  }
}

.panel-sidebar {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 50;
  display: flex;
  width: min(18rem, 88vw);
  height: 100vh;
  height: 100dvh;
  padding-top: var(--panel-appbar-h);
  box-sizing: border-box;
  flex-direction: column;
  border-right: 1px solid var(--panel-border);
  background: var(--panel-side);
  transform: translateX(-105%);
  transition:
    transform 0.2s ease,
    width 0.2s ease;
}

.panel-sidebar--open {
  transform: translateX(0);
}

@media (min-width: 1024px) {
  .panel-sidebar {
    transform: none;
    width: var(--panel-side-w);
  }

  .panel-sidebar--rail {
    width: var(--panel-rail-w);
  }
}

.panel-sidebar__head {
  display: flex;
  align-items: flex-start;
  gap: 0.35rem;
  padding: 1.1rem 0.75rem 0.75rem;
  border-bottom: 1px solid var(--panel-border);
}

.panel-rail-btn {
  display: none;
  flex-shrink: 0;
  width: 2rem;
  height: 2rem;
  align-items: center;
  justify-content: center;
  margin-top: 0.15rem;
  border: 1px solid var(--panel-border);
  border-radius: 0.55rem;
  background: transparent;
  color: var(--panel-muted);
  cursor: pointer;
}

.panel-rail-btn:hover {
  color: var(--panel-text);
  background: color-mix(in srgb, rgb(105 240 174 / 0.08) var(--gk), rgb(37 99 235 / 0.08));
}

@media (min-width: 1024px) {
  .panel-rail-btn {
    display: inline-flex;
  }
}

.panel-nav {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.25rem;
  padding: 0.85rem 0.65rem;
  overflow-y: auto;
  overflow-x: hidden;
}

.panel-nav__link {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
  padding: 0.65rem 0.7rem;
  border-radius: 0.75rem;
  color: var(--panel-muted);
  text-decoration: none;
  font-size: 0.875rem;
  font-weight: 500;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.panel-nav__link:hover {
  background: color-mix(in srgb, rgb(105 240 174 / 0.08) var(--gk), rgb(37 99 235 / 0.08));
  color: var(--panel-text);
}

.panel-nav__link--active {
  background: color-mix(in srgb, rgb(105 240 174 / 0.14) var(--gk), rgb(37 99 235 / 0.14));
  color: var(--panel-accent);
}

.panel-nav__link--parent {
  display: flex;
  width: 100%;
  border: 0;
  background: transparent;
  cursor: pointer;
  text-align: left;
  font-family: inherit;
  /* summary default rengi ezmesin — link ile aynı muted */
  color: var(--panel-muted);
}

.panel-nav__label {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.panel-nav__badge {
  flex-shrink: 0;
  min-width: 1.15rem;
  height: 1.15rem;
  padding: 0 0.3rem;
  border-radius: 999px;
  background: var(--panel-accent);
  color: var(--panel-accent-ink, #07140f);
  font-size: 0.65rem;
  font-weight: 900;
  line-height: 1.15rem;
  text-align: center;
}

/* Grup açıkken sayı zaten "Mesajlar" satırında */
.panel-nav__group[open] .panel-nav__badge--group {
  display: none;
}

.panel-nav__icon {
  flex-shrink: 0;
  width: 1.25rem;
  height: 1.25rem;
}

.panel-nav__chevron {
  margin-left: auto;
  opacity: 0.7;
  flex: 0 0 auto;
  width: 1.125rem;
  height: 1.125rem;
  transition: transform 0.15s ease;
}

.panel-nav__group {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
  max-width: 100%;
}

.panel-nav__group > summary {
  list-style: none;
  display: flex;
  align-items: center;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
  color: var(--panel-muted);
}

.panel-nav__group > summary:hover,
.panel-nav__link--parent:hover {
  color: var(--panel-text);
}

.panel-nav__group > summary.panel-nav__link--active,
.panel-nav__link--parent.panel-nav__link--active {
  color: var(--panel-accent);
}

.panel-nav__group > summary::-webkit-details-marker {
  display: none;
}

.panel-nav__group[open] > summary {
  color: var(--panel-text);
  background: rgb(105 240 174 / 0.08);
}

.panel-nav__group[open] .panel-nav__chevron {
  transform: rotate(180deg);
}

.panel-nav__children {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  padding: 0.15rem 0 0.35rem 0.55rem;
  margin-left: 0.55rem;
  border-left: 1px solid color-mix(in srgb, rgb(105 240 174 / 0.22) var(--gk), rgb(37 99 235 / 0.22));
}

.panel-nav__link--child {
  padding: 0.55rem 0.7rem;
  font-size: 0.82rem;
}

.panel-shell[data-theme="light"] .panel-nav__link--active {
  color: #1e40af;
  background: rgb(37 99 235 / 0.14);
  font-weight: 800;
}

.panel-shell[data-theme="light"] .panel-brand__title {
  /* clip + light green = kayboluyor; solid koyu başlık */
  background: none;
  -webkit-background-clip: unset;
  background-clip: unset;
  -webkit-text-fill-color: #1e40af;
  color: #1e40af;
}

.panel-sidebar__foot {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0.55rem;
  padding: 0.85rem 1rem;
  border-top: 1px solid var(--panel-border);
}

.panel-sidebar__prefs {
  width: 100%;
}

.panel-sidebar__version {
  margin: 0;
  width: 100%;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-align: center;
  text-transform: lowercase;
  color: var(--panel-muted);
  opacity: 0.85;
  user-select: none;
}

.panel-main {
  min-height: calc(100vh - var(--panel-appbar-h));
  min-height: calc(100dvh - var(--panel-appbar-h));
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
  /* üstte navbar'a yapışık para birimi sekmesine yer aç */
  padding: 1.9rem 0.65rem 2rem;
  overflow-x: clip;
  transition: margin-left 0.2s ease;
}

@media (max-width: 520px) {
  .panel-main {
    padding: 1.8rem 0.7rem 2rem;
  }
}

@media (min-width: 1024px) {
  .panel-main {
    margin-left: var(--panel-side-w);
    padding: 2.15rem 1.5rem 2.5rem;
  }

  .panel-shell--rail .panel-main {
    margin-left: var(--panel-rail-w);
  }

  .panel-sidebar--rail .panel-sidebar__head {
    flex-direction: column;
    align-items: center;
    padding: 0.85rem 0.4rem;
  }

  .panel-sidebar--rail .panel-user {
    justify-content: center;
    align-items: center;
  }

  .panel-sidebar--rail .panel-user__meta,
  .panel-sidebar--rail .panel-nav__label,
  .panel-sidebar--rail .panel-nav__badge {
    display: none;
  }

  /* Dar menüye sığmıyor; dil ve tema üst çubukta da var */
  .panel-sidebar--rail .panel-sidebar__prefs {
    display: none;
  }

  .panel-sidebar--rail .panel-sidebar__version {
    font-size: 0.62rem;
    letter-spacing: 0.04em;
    writing-mode: horizontal-tb;
  }

  .panel-sidebar--rail .panel-nav {
    padding: 0.65rem 0.4rem;
  }

  .panel-sidebar--rail .panel-nav__link {
    justify-content: center;
    padding: 0.7rem 0.35rem;
    gap: 0;
  }

  .panel-sidebar--rail .panel-nav__link--parent,
  .panel-sidebar--rail .panel-nav__group > summary {
    display: none;
  }

  .panel-sidebar--rail .panel-nav__children {
    padding: 0;
    margin: 0;
    border: 0;
  }

  /* Başlıklar gizli; gruplar ince çizgiyle ayrılır */
  .panel-sidebar--rail .panel-nav__group {
    margin-top: 0.3rem;
    padding-top: 0.3rem;
    border-top: 1px solid var(--panel-border);
  }

  .panel-sidebar--rail .panel-nav__chevron {
    display: none;
  }

  .panel-sidebar--rail .panel-sidebar__foot {
    padding: 0.55rem 0.4rem;
    align-items: center;
  }

  .panel-sidebar--rail .panel-rail-btn {
    margin-top: 0.35rem;
  }
}
</style>
