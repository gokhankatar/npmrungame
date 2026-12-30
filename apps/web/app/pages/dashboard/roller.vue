<script setup lang="ts">
/**
 * Rol yönetimi (yalnızca site sahibi): yönetici ve üst yönetici hangi sayfaları görür, neleri yapabilir.
 * Kaydedilen tablo ops/role_permissions'a yazılır; menü, site sunucusu ve api belge kuralları aynı tabloyu kullanır.
 */
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import store from "~/store/store";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useRoleCaps } from "~/composables/admin/useRoleCaps";
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import type { RoleCap, RolePerms, StaffKind } from "../../../../../packages/shared/src/rolePerms";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });

type Member = { uid: string; name: string; photo: string | null };
type Resp = { perms: RolePerms; defaults: RolePerms; members: Record<StaffKind, Member[]> };
type Row = { cap: RoleCap; icon: string };

const { tx } = useAppLocale();
const _store = store();
const router = useRouter();
const { $auth } = useNuxtApp() as any;
const roleCaps = useRoleCaps();

useSeoMeta({ title: () => `${tx("panel.nav.roles")} | npmrungame`, robots: "noindex, nofollow" });

const KINDS: StaffKind[] = ["manager", "senior"];
const SECTIONS: { key: string; icon: string; rows: Row[] }[] = [
  {
    key: "pages",
    icon: "mdi-view-dashboard-outline",
    rows: [
      { cap: "page.players", icon: "mdi-view-dashboard-variant-outline" },
      { cap: "page.roadmap", icon: "mdi-map-marker-path" },
      { cap: "page.traffic", icon: "mdi-chart-line" },
      { cap: "page.desktop", icon: "mdi-monitor-dashboard" },
    ],
  },
  {
    key: "members",
    icon: "mdi-account-group-outline",
    rows: [
      { cap: "members.read", icon: "mdi-account-search-outline" },
      { cap: "members.write", icon: "mdi-account-edit-outline" },
      { cap: "ban", icon: "mdi-account-cancel-outline" },
      { cap: "emails", icon: "mdi-email-outline" },
      { cap: "notifications", icon: "mdi-bell-outline" },
    ],
  },
  {
    key: "inbox",
    icon: "mdi-inbox-outline",
    rows: [
      { cap: "suggestions.read", icon: "mdi-lightbulb-on-outline" },
      { cap: "suggestions.write", icon: "mdi-reply-outline" },
      { cap: "support.read", icon: "mdi-lifebuoy" },
      { cap: "support.write", icon: "mdi-check-circle-outline" },
      { cap: "messages.read", icon: "mdi-email-open-outline" },
      { cap: "messages.write", icon: "mdi-delete-outline" },
    ],
  },
  {
    key: "site",
    icon: "mdi-web",
    rows: [{ cap: "discover", icon: "mdi-compass-outline" }],
  },
  {
    key: "forum",
    icon: "mdi-forum-outline",
    rows: [{ cap: "forum", icon: "mdi-check-circle-outline" }],
  },
];
/** Tabloda olmayan, yalnızca site sahibinin işleri (bilgi için) */
const OWNER_ONLY = [
  { key: "roles", icon: "mdi-shield-key-outline" },
  { key: "assign", icon: "mdi-account-key-outline" },
  { key: "announcements", icon: "mdi-bullhorn-outline" },
  { key: "forum", icon: "mdi-forum-outline" },
  { key: "quiz", icon: "mdi-head-question-outline" },
  { key: "roadmapEdit", icon: "mdi-map-marker-path" },
  { key: "endless", icon: "mdi-infinity" },
  { key: "content", icon: "mdi-star-outline" },
];

const loading = ref(true);
const saving = ref(false);
const error = ref("");
const savedAt = ref(0);
const data = ref<Resp | null>(null);
const draft = ref<RolePerms | null>(null);

const label = (cap: RoleCap) => tx(`panel.roles.cap.${cap}`);
const desc = (cap: RoleCap) => tx(`panel.roles.capDesc.${cap}`);

const dirty = computed(() => !!draft.value && !!data.value && JSON.stringify(draft.value) !== JSON.stringify(data.value.perms));
const changedCount = computed(() => {
  if (!draft.value || !data.value) return 0;
  let n = 0;
  for (const k of KINDS) for (const s of SECTIONS) for (const r of s.rows) if (draft.value[k][r.cap] !== data.value.perms[k][r.cap]) n++;
  return n;
});
const isDefault = (k: StaffKind, cap: RoleCap) => !data.value || draft.value?.[k][cap] === data.value.defaults[k][cap];
const onCount = (k: StaffKind) => (draft.value ? SECTIONS.flatMap((s) => s.rows).filter((r) => draft.value![k][r.cap]).length : 0);
const total = SECTIONS.flatMap((s) => s.rows).length;

async function call<T>(body?: Record<string, unknown>): Promise<T> {
  const token = await $auth?.currentUser?.getIdToken?.();
  return (await $fetch("/api/admin/roles", { method: body ? "POST" : "GET", body, headers: { Authorization: `Bearer ${token || ""}` }, retry: 0 })) as T;
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    data.value = await call<Resp>();
    draft.value = structuredClone(toRaw(data.value.perms));
  } catch {
    error.value = tx("panel.roles.loadFail");
  } finally {
    loading.value = false;
  }
}

function toggle(k: StaffKind, cap: RoleCap) {
  if (!draft.value) return;
  draft.value[k][cap] = !draft.value[k][cap];
}
function setAll(k: StaffKind, on: boolean) {
  if (!draft.value) return;
  for (const s of SECTIONS) for (const r of s.rows) draft.value[k][r.cap] = on;
}
function resetDefaults() {
  if (data.value) draft.value = structuredClone(toRaw(data.value.defaults));
}
function undo() {
  if (data.value) draft.value = structuredClone(toRaw(data.value.perms));
}

async function save() {
  if (!draft.value || !data.value || saving.value) return;
  saving.value = true;
  error.value = "";
  try {
    const r = await call<{ perms: RolePerms }>({ perms: draft.value });
    data.value = { ...data.value, perms: r.perms };
    draft.value = structuredClone(r.perms);
    savedAt.value = Date.now();
    void roleCaps.load(true);
  } catch {
    error.value = tx("panel.roles.saveFail");
  } finally {
    saving.value = false;
  }
}

watch(
  () => _store.user?.uid,
  (uid) => {
    if (!uid) return;
    if (!isChannelOwner(uid)) void router.replace("/dashboard");
    else void load();
  },
  { immediate: true }
);
</script>

<template>
  <div class="rl">
    <header class="rl__head">
      <div>
        <PanelPageTitle :text="tx('panel.nav.roles')" />
        <p class="rl__lead">{{ tx("panel.roles.lead") }}</p>
      </div>
      <div class="rl__head-tools">
        <button type="button" class="rl__btn rl__btn--ghost" :disabled="loading || saving" @click="resetDefaults">
          <v-icon icon="mdi-restore" size="16" /> {{ tx("panel.roles.defaults") }}
        </button>
      </div>
    </header>

    <p class="rl__note"><v-icon icon="mdi-shield-check-outline" size="16" /> {{ tx("panel.roles.note") }}</p>

    <!-- Rol kartları -->
    <div class="rl__roles">
      <template v-if="loading">
        <div v-for="n in 2" :key="n" class="rl__role rl__role--skel"><span class="rl__skel rl__skel--t" /><span class="rl__skel" /></div>
      </template>
      <template v-else-if="data && draft">
        <div v-for="k in KINDS" :key="k" class="rl__role" :class="`rl__role--${k}`">
          <div class="rl__role-top">
            <span class="rl__role-ico"><v-icon :icon="k === 'senior' ? 'mdi-shield-star-outline' : 'mdi-shield-account-outline'" size="20" /></span>
            <div class="rl__role-txt">
              <strong>{{ tx(`panel.roles.kind.${k}`) }}</strong>
              <small>{{ tx("panel.roles.onOf").replace("{n}", String(onCount(k))).replace("{t}", String(total)) }}</small>
            </div>
            <div class="rl__role-all">
              <button type="button" @click="setAll(k, true)">{{ tx("panel.roles.allOn") }}</button>
              <button type="button" @click="setAll(k, false)">{{ tx("panel.roles.allOff") }}</button>
            </div>
          </div>
          <div class="rl__members">
            <template v-if="data.members[k].length">
              <span v-for="m in data.members[k].slice(0, 6)" :key="m.uid" class="rl__member" :title="m.name">
                <img v-if="m.photo" :src="m.photo" alt="" referrerpolicy="no-referrer" />
                <span v-else>{{ m.name.slice(0, 1) }}</span>
              </span>
              <small>{{ tx("panel.roles.members").replace("{n}", String(data.members[k].length)) }}</small>
            </template>
            <small v-else class="rl__muted">{{ tx("panel.roles.noMembers") }}</small>
          </div>
        </div>
      </template>
    </div>

    <p v-if="error" class="rl__err">{{ error }}</p>

    <!-- Yetki tablosu -->
    <section v-for="s in SECTIONS" :key="s.key" class="rl__sec">
      <h2 class="rl__sec-title"><v-icon :icon="s.icon" size="18" /> {{ tx(`panel.roles.sec.${s.key}`) }}</h2>
      <div class="rl__table">
        <div class="rl__thead">
          <span />
          <span v-for="k in KINDS" :key="k">{{ tx(`panel.roles.kind.${k}`) }}</span>
        </div>
        <template v-if="loading">
          <div v-for="r in s.rows" :key="r.cap" class="rl__row">
            <span class="rl__skel rl__skel--row" />
          </div>
        </template>
        <template v-else-if="draft">
          <div v-for="r in s.rows" :key="r.cap" class="rl__row">
            <div class="rl__cap">
              <span class="rl__cap-ico"><v-icon :icon="r.icon" size="18" /></span>
              <div>
                <strong>{{ label(r.cap) }}</strong>
                <small>{{ desc(r.cap) }}</small>
              </div>
            </div>
            <label v-for="k in KINDS" :key="k" class="rl__sw" :class="{ 'rl__sw--changed': !isDefault(k, r.cap) }">
              <span class="rl__sw-lbl">{{ tx(`panel.roles.kind.${k}`) }}</span>
              <input type="checkbox" :checked="draft[k][r.cap]" :aria-label="`${tx(`panel.roles.kind.${k}`)}: ${label(r.cap)}`" @change="toggle(k, r.cap)" />
              <span class="rl__sw-track"><span class="rl__sw-dot" /></span>
            </label>
          </div>
        </template>
      </div>
    </section>

    <!-- Yalnızca site sahibi -->
    <section class="rl__sec">
      <h2 class="rl__sec-title"><v-icon icon="mdi-lock-outline" size="18" /> {{ tx("panel.roles.sec.owner") }}</h2>
      <p class="rl__muted rl__sec-lead">{{ tx("panel.roles.ownerLead") }}</p>
      <div class="rl__locked">
        <span v-for="o in OWNER_ONLY" :key="o.key" class="rl__lock">
          <v-icon :icon="o.icon" size="16" /> {{ tx(`panel.roles.owner.${o.key}`) }}
        </span>
      </div>
    </section>

    <!-- Kaydet çubuğu -->
    <Transition name="rl-bar">
      <div v-if="dirty || savedAt" class="rl__bar" :class="{ 'rl__bar--ok': !dirty }">
        <template v-if="dirty">
          <span>{{ tx("panel.roles.unsaved").replace("{n}", String(changedCount)) }}</span>
          <button type="button" class="rl__btn rl__btn--ghost" :disabled="saving" @click="undo">{{ tx("panel.roles.undo") }}</button>
          <button type="button" class="rl__btn rl__btn--save" :disabled="saving" @click="save">
            <v-progress-circular v-if="saving" indeterminate size="14" width="2" />
            <v-icon v-else icon="mdi-check-bold" size="16" />
            {{ tx("panel.roles.save") }}
          </button>
        </template>
        <template v-else>
          <v-icon icon="mdi-check-bold" size="16" /> <span>{{ tx("panel.roles.saved") }}</span>
          <button type="button" class="rl__x" :aria-label="tx('panel.finSync.close')" @click="savedAt = 0"><v-icon icon="mdi-close" size="16" /></button>
        </template>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.rl {
  max-width: 1040px;
  margin: 0 auto;
  padding: 1.5rem 1rem 6rem;
  --on: var(--panel-accent, #69f0ae);
}
.rl__head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 1rem;
  flex-wrap: wrap;
}
.rl__lead,
.rl__muted {
  color: rgb(var(--v-theme-on-surface) / 0.6);
  font-size: 0.9rem;
}
.rl__lead {
  margin-top: 0.35rem;
}
.rl__note {
  display: flex;
  gap: 0.5rem;
  align-items: flex-start;
  margin: 1rem 0 1.2rem;
  padding: 0.7rem 0.9rem;
  border-radius: 12px;
  font-size: 0.82rem;
  background: color-mix(in srgb, var(--on) 8%, transparent);
  border: 1px solid color-mix(in srgb, var(--on) 22%, transparent);
  color: rgb(var(--v-theme-on-surface) / 0.8);
}
.rl__roles {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.9rem;
  margin-bottom: 1.4rem;
}
.rl__role {
  --tone: #38bdf8;
  padding: 1rem;
  border-radius: 16px;
  border: 1px solid color-mix(in srgb, var(--tone) 30%, transparent);
  background:
    radial-gradient(110% 90% at 100% 0%, color-mix(in srgb, var(--tone) 22%, transparent), transparent 60%),
    rgb(var(--v-theme-surface));
}
.rl__role--senior {
  --tone: #fbbf24;
}
.rl__role--skel {
  min-height: 116px;
  display: grid;
  gap: 0.6rem;
  align-content: start;
  --tone: #94a3b8;
}
.rl__role-top {
  display: flex;
  align-items: center;
  gap: 0.7rem;
}
.rl__role-ico {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--tone) 18%, transparent);
  color: var(--tone);
}
.rl__role-txt {
  display: grid;
  flex: 1;
  min-width: 0;
}
.rl__role-txt small {
  color: rgb(var(--v-theme-on-surface) / 0.6);
}
.rl__role-all {
  display: flex;
  gap: 0.3rem;
}
.rl__role-all button {
  font-size: 0.72rem;
  font-weight: 700;
  padding: 0.25rem 0.55rem;
  border-radius: 999px;
  background: rgb(var(--v-theme-on-surface) / 0.07);
}
.rl__role-all button:hover {
  background: color-mix(in srgb, var(--tone) 22%, transparent);
}
.rl__members {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  margin-top: 0.8rem;
  min-height: 28px;
}
.rl__member {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  overflow: hidden;
  display: grid;
  place-items: center;
  font-size: 0.75rem;
  font-weight: 800;
  background: rgb(var(--v-theme-on-surface) / 0.12);
  border: 2px solid rgb(var(--v-theme-surface));
  margin-right: -8px;
}
.rl__member img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.rl__members small {
  margin-left: 0.9rem;
  color: rgb(var(--v-theme-on-surface) / 0.65);
  font-size: 0.78rem;
}
.rl__sec {
  margin-top: 1.4rem;
}
.rl__sec-title {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.82rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgb(var(--v-theme-on-surface) / 0.75);
  margin-bottom: 0.6rem;
}
.rl__sec-lead {
  margin: -0.3rem 0 0.6rem;
  font-size: 0.82rem;
}
.rl__table {
  border-radius: 16px;
  border: 1px solid rgb(var(--v-theme-on-surface) / 0.1);
  background: rgb(var(--v-theme-surface));
  overflow: hidden;
}
.rl__thead,
.rl__row {
  display: grid;
  grid-template-columns: 1fr 120px 120px;
  align-items: center;
  gap: 0.5rem;
  padding: 0.7rem 1rem;
}
.rl__thead {
  font-size: 0.72rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: rgb(var(--v-theme-on-surface) / 0.55);
  background: rgb(var(--v-theme-on-surface) / 0.04);
}
.rl__thead span:not(:first-child) {
  text-align: center;
}
.rl__row + .rl__row {
  border-top: 1px solid rgb(var(--v-theme-on-surface) / 0.07);
}
.rl__row:hover {
  background: rgb(var(--v-theme-on-surface) / 0.025);
}
.rl__cap {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  min-width: 0;
}
.rl__cap div {
  display: grid;
  min-width: 0;
}
.rl__cap strong {
  font-size: 0.9rem;
}
.rl__cap small {
  font-size: 0.78rem;
  color: rgb(var(--v-theme-on-surface) / 0.58);
}
.rl__cap-ico {
  display: grid;
  place-items: center;
  flex: 0 0 34px;
  height: 34px;
  border-radius: 10px;
  background: rgb(var(--v-theme-on-surface) / 0.06);
  color: rgb(var(--v-theme-on-surface) / 0.75);
}
.rl__sw {
  position: relative;
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 0.5rem;
  cursor: pointer;
}
.rl__sw input {
  position: absolute;
  opacity: 0;
  width: 1px;
  height: 1px;
}
.rl__sw-lbl {
  display: none;
  font-size: 0.75rem;
  font-weight: 700;
  color: rgb(var(--v-theme-on-surface) / 0.6);
}
.rl__sw-track {
  position: relative;
  width: 42px;
  height: 24px;
  border-radius: 999px;
  background: rgb(var(--v-theme-on-surface) / 0.22);
  box-shadow: inset 0 0 0 1px rgb(var(--v-theme-on-surface) / 0.18);
  transition: background 0.18s ease;
}
.rl__sw-dot {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 3px rgb(0 0 0 / 0.3);
  transition: transform 0.18s ease;
}
.rl__sw input:checked + .rl__sw-track {
  background: var(--on);
}
.rl__sw input:checked + .rl__sw-track .rl__sw-dot {
  transform: translateX(18px);
}
.rl__sw input:focus-visible + .rl__sw-track {
  outline: 2px solid var(--on);
  outline-offset: 2px;
}
/* Varsayılandan farklı: küçük nokta */
.rl__sw--changed .rl__sw-track::after {
  content: "";
  position: absolute;
  top: -3px;
  right: -3px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #fbbf24;
  border: 2px solid rgb(var(--v-theme-surface));
}
.rl__locked {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}
.rl__lock {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.4rem 0.75rem;
  border-radius: 999px;
  font-size: 0.8rem;
  font-weight: 600;
  background: rgb(var(--v-theme-on-surface) / 0.06);
  color: rgb(var(--v-theme-on-surface) / 0.75);
}
.rl__btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.5rem 0.9rem;
  border-radius: 10px;
  font-size: 0.84rem;
  font-weight: 700;
}
.rl__btn:disabled {
  opacity: 0.55;
}
.rl__btn--ghost {
  background: rgb(var(--v-theme-on-surface) / 0.07);
}
.rl__btn--save {
  background: var(--on);
  color: #062016;
}
.rl__err {
  color: rgb(var(--v-theme-error));
  font-size: 0.85rem;
  margin-bottom: 0.8rem;
}
.rl__bar {
  position: fixed;
  left: 50%;
  bottom: 1.25rem;
  transform: translateX(-50%);
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.55rem 0.6rem 0.55rem 1rem;
  border-radius: 14px;
  font-size: 0.86rem;
  font-weight: 600;
  background: rgb(var(--v-theme-surface));
  border: 1px solid color-mix(in srgb, #fbbf24 45%, transparent);
  box-shadow: 0 18px 40px -16px rgb(0 0 0 / 0.6);
  max-width: calc(100vw - 1.5rem);
}
.rl__bar--ok {
  border-color: color-mix(in srgb, var(--on) 45%, transparent);
  color: var(--on);
}
.rl__x {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 8px;
}
.rl-bar-enter-active,
.rl-bar-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}
.rl-bar-enter-from,
.rl-bar-leave-to {
  opacity: 0;
  transform: translate(-50%, 10px);
}
.rl__skel {
  display: block;
  height: 14px;
  border-radius: 8px;
  width: 60%;
  background: linear-gradient(90deg, rgb(var(--v-theme-on-surface) / 0.06), rgb(var(--v-theme-on-surface) / 0.14), rgb(var(--v-theme-on-surface) / 0.06));
  background-size: 200% 100%;
  animation: rl-shimmer 1.2s linear infinite;
}
.rl__skel--t {
  width: 40%;
  height: 20px;
}
.rl__skel--row {
  grid-column: 1 / -1;
  width: 100%;
  height: 34px;
}
@keyframes rl-shimmer {
  to {
    background-position: -200% 0;
  }
}
@media (max-width: 640px) {
  .rl {
    padding: 1rem 0.75rem 6rem;
  }
  .rl__roles {
    grid-template-columns: 1fr;
  }
  .rl__thead {
    display: none;
  }
  .rl__row {
    grid-template-columns: 1fr 1fr;
    row-gap: 0.6rem;
  }
  .rl__cap {
    grid-column: 1 / -1;
  }
  .rl__sw {
    justify-content: space-between;
    padding: 0.4rem 0.6rem;
    border-radius: 10px;
    background: rgb(var(--v-theme-on-surface) / 0.05);
  }
  .rl__sw-lbl {
    display: inline;
  }
}
@media (prefers-reduced-motion: reduce) {
  .rl__skel {
    animation: none;
  }
}
</style>
