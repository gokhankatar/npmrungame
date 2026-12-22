<script setup lang="ts">
import store from "~/store/store";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useUserProfile } from "~/composables/auth/useUserProfile";
import { useChatInbox } from "~/composables/social/useChatInbox";
import { useFriendInbox } from "~/composables/social/useFriendInbox";
import { levelFromXp } from "~/utils/badges/badges";
import PanelUserAvatar from "~/components/panel/PanelUserAvatar.vue";

const { tx, locale } = useAppLocale();
const { $auth } = useNuxtApp();
const _store = store();
const { displayName, avatarSrc } = useUserProfile();

const open = ref(false);
const { unreadCount: notifUnread } = useFriendInbox();
const { unreadCount: chatUnread } = useChatInbox();
const loggingOut = ref(false);
const root = ref<HTMLElement | null>(null);

/** Rozet puanından seviye; puan henüz yüklenmediyse çizilmez */
const level = computed(() => {
  const xp = (_store.user as any)?.badgeXp;
  return xp == null ? null : { ...levelFromXp(Number(xp) || 0), xp: Number(xp) || 0 };
});
const en = computed(() => locale.value === "en");
const fmt = (n: number) => n.toLocaleString(en.value ? "en-US" : "tr-TR");

const email = computed(() => _store.user?.email || "");

function onDocumentClick(e: MouseEvent) {
  if (!root.value?.contains(e.target as Node)) open.value = false;
}

onMounted(() => document.addEventListener("click", onDocumentClick));
onUnmounted(() => document.removeEventListener("click", onDocumentClick));

async function logout() {
  if (loggingOut.value) return;
  loggingOut.value = true;
  open.value = false;
  try {
    await $auth.signOut();
    _store.clearUser();
    await navigateTo("/");
  } finally {
    loggingOut.value = false;
  }
}

function go(to: string) {
  open.value = false;
  navigateTo(to);
}

const links = computed(() => [
  { to: "/", icon: "mdi-home-outline", label: tx("panel.profile.home"), count: 0 },
  { to: "/dashboard/account", icon: "mdi-account-cog-outline", label: tx("panel.profile.account"), count: 0 },
  { to: "/dashboard/rozetler", icon: "mdi-medal-outline", label: tx("panel.profile.badges"), count: 0 },
  { to: "/dashboard/notifications", icon: "mdi-bell-outline", label: tx("panel.profile.notifications"), count: notifUnread.value },
  { to: "/dashboard/messages", icon: "mdi-message-text-outline", label: tx("panel.profile.messages"), count: chatUnread.value },
]);
</script>

<template>
  <div ref="root" class="ppm">
    <button
      type="button"
      class="ppm__trigger"
      :aria-expanded="open"
      :aria-label="tx('panel.profile.menu')"
      @click="open = !open"
    >
      <PanelUserAvatar :src="avatarSrc" :name="displayName" :size="36" />
      <span class="ppm__trigger-meta">
        <strong>{{ displayName }}</strong>
        <small v-if="email">{{ email }}</small>
      </span>
      <v-icon
        icon="mdi-chevron-down"
        size="18"
        class="ppm__chevron"
        :class="{ 'ppm__chevron--open': open }"
      />
    </button>

    <Transition name="ppm-pop">
      <div v-if="open" class="ppm__menu" role="menu">
        <div class="ppm__head">
          <PanelUserAvatar :src="avatarSrc" :name="displayName" :size="44" />
          <div class="ppm__head-text">
            <strong>{{ displayName }}</strong>
            <small v-if="email">{{ email }}</small>
          </div>
        </div>

        <button v-if="level" type="button" class="ppm__level" role="menuitem" @click="go('/dashboard/rozetler')">
          <span class="ppm__level-top">
            <strong>{{ en ? `Level ${level.level}` : `Seviye ${level.level}` }}</strong>
            <small>{{ fmt(level.xp) }} / {{ fmt(level.next) }} XP</small>
          </span>
          <span class="ppm__level-bar" aria-hidden="true"><span :style="{ transform: `scaleX(${level.pct / 100})` }" /></span>
          <small>{{ en ? `${fmt(level.next - level.xp)} XP to level ${level.level + 1}` : `Seviye ${level.level + 1} için ${fmt(level.next - level.xp)} XP kaldı` }}</small>
        </button>

        <div class="ppm__divider" />

        <button v-for="l in links" :key="l.to" type="button" class="ppm__item" role="menuitem" @click="go(l.to)">
          <v-icon :icon="l.icon" size="18" />
          <span>{{ l.label }}</span>
          <b v-if="l.count" class="ppm__count">{{ l.count > 99 ? "99+" : l.count }}</b>
        </button>

        <button
          type="button"
          class="ppm__item ppm__item--danger"
          role="menuitem"
          :disabled="loggingOut"
          @click="logout"
        >
          <v-icon icon="mdi-logout" size="18" />
          <span>{{ tx("auth.logout") }}</span>
        </button>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.ppm {
  position: relative;
}

.ppm__trigger {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  max-width: 16rem;
  padding: 0.2rem;
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.1));
  border-radius: 999px;
  background: rgb(var(--ink) / 0.03);
  color: inherit;
  font: inherit;
  cursor: pointer;
  flex-shrink: 0;
  transition:
    background 0.15s ease,
    border-color 0.15s ease;
}

@media (min-width: 720px) {
  .ppm__trigger {
    padding: 0.25rem 0.45rem 0.25rem 0.25rem;
  }
}

.ppm__trigger:hover {
  background: color-mix(in srgb, rgb(105 240 174 / 0.08) var(--gk), rgb(37 99 235 / 0.08));
  border-color: color-mix(in srgb, rgb(105 240 174 / 0.28) var(--gk), rgb(37 99 235 / 0.28));
}

.ppm__trigger-meta {
  display: none;
  min-width: 0;
  text-align: left;
}

.ppm__trigger-meta strong {
  display: block;
  font-size: 0.8rem;
  font-weight: 700;
  line-height: 1.2;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ppm__trigger-meta small {
  display: block;
  margin-top: 0.05rem;
  font-size: 0.68rem;
  color: var(--panel-muted, #94a3b8);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ppm__chevron {
  display: none;
  color: var(--panel-muted, #94a3b8);
  transition: transform 0.15s ease;
}

.ppm__chevron--open {
  transform: rotate(180deg);
}

@media (min-width: 720px) {
  .ppm__trigger-meta,
  .ppm__chevron {
    display: block;
  }

  .ppm__chevron {
    display: inline-flex;
  }
}

.ppm__menu {
  position: absolute;
  top: calc(100% + 0.45rem);
  right: 0;
  z-index: 60;
  width: min(17.5rem, 86vw);
  padding: 0.55rem;
  border-radius: 1rem;
  border: 1px solid var(--panel-card-border, var(--panel-border, rgb(255 255 255 / 0.1)));
  background: var(--panel-card, var(--panel-side, #0c1220));
  box-shadow: var(--panel-card-shadow, 0 18px 48px rgb(0 0 0 / 0.45));
  color: var(--panel-text, #e8eef7);
}

.ppm__head {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  padding: 0.45rem 0.4rem 0.65rem;
}

.ppm__head-text {
  min-width: 0;
}

.ppm__head-text strong {
  display: block;
  font-size: 0.88rem;
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ppm__head-text small {
  display: block;
  margin-top: 0.15rem;
  font-size: 0.72rem;
  color: var(--panel-muted, #94a3b8);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ppm__level {
  display: grid;
  gap: 0.4rem;
  width: 100%;
  margin-bottom: 0.5rem;
  padding: 0.7rem 0.75rem;
  border: none;
  border-radius: 0.8rem;
  background: color-mix(in srgb, rgb(52 211 153 / 0.12) var(--gk), rgb(37 99 235 / 0.12));
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background 0.15s ease;
}
.ppm__level:hover { background: color-mix(in srgb, rgb(52 211 153 / 0.2) var(--gk), rgb(37 99 235 / 0.2)); }
.ppm__level-top { display: flex; align-items: baseline; justify-content: space-between; gap: 0.5rem; }
.ppm__level strong { font-size: 0.95rem; font-weight: 800; }
.ppm__level small { color: var(--panel-muted, #94a3b8); font-size: 0.74rem; font-variant-numeric: tabular-nums; }
.ppm__level-bar { height: 0.45rem; overflow: hidden; border-radius: 99px; background: rgb(148 163 184 / 0.25); }
.ppm__level-bar span { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, color-mix(in srgb, #34d399 var(--gk), var(--gb)), #22d3ee); transform-origin: left; }

.ppm__divider {
  height: 1px;
  margin: 0.15rem 0.35rem 0.4rem;
  background: var(--panel-border, rgb(255 255 255 / 0.08));
}

.ppm__item {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 0.65rem;
  padding: 0.7rem 0.75rem;
  border: none;
  border-radius: 0.7rem;
  background: transparent;
  color: var(--panel-text, #e8eef7);
  font: inherit;
  font-size: 0.85rem;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
  transition: background 0.15s ease;
}

.ppm__item:hover {
  background: color-mix(in srgb, rgb(105 240 174 / 0.1) var(--gk), rgb(37 99 235 / 0.1));
}

.ppm__count {
  min-width: 1.35rem;
  margin-left: auto;
  padding: 0.1rem 0.4rem;
  border-radius: 99px;
  background: #ef4444;
  color: #fff;
  font-size: 0.72rem;
  font-weight: 800;
  text-align: center;
}

.ppm__item--danger {
  color: color-mix(in oklab, #f87171 var(--ck), #ac2530);
}

.ppm__item--danger:hover {
  background: rgb(248 113 113 / 0.1);
}

.ppm-pop-enter-active,
.ppm-pop-leave-active {
  transition:
    opacity 0.15s ease,
    transform 0.15s ease;
}

.ppm-pop-enter-from,
.ppm-pop-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}
</style>
