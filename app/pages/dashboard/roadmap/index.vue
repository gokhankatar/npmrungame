<script setup lang="ts">
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import store from "~/store/store";
import { canAccessAdminArea } from "~/utils/userRoles";
import { useAppLocale } from "~/composables/useAppLocale";
import { useProductRoadmap } from "~/composables/useProductRoadmap";
import {
  ROADMAP_ICONS,
  ROADMAP_STATUSES,
  type RoadmapStatus,
} from "~/utils/productRoadmap";

definePageMeta({
  layout: "panel",
  ssr: false,
  middleware: "auth",
});

const { tx } = useAppLocale();
const _store = store();
const router = useRouter();

const {
  loading,
  saving,
  errorMsg,
  isOwner,
  items,
  load,
  addCustomItem,
  setItemStatus,
  removeCustomItem,
} = useProductRoadmap();

useSeoMeta({
  title: () => `${tx("panel.roadmap.title")} | npmrungame`,
  robots: "noindex, nofollow",
});

function statusLabel(status: RoadmapStatus) {
  return tx(`panel.roadmap.status.${status}`);
}

const formOpen = ref(false);
const formTitle = ref("");
const formBlurb = ref("");
const formStatus = ref<RoadmapStatus>("planned");
const formIcon = ref<string>(ROADMAP_ICONS[0]);
const formError = ref("");

async function submitAdd() {
  formError.value = "";
  try {
    await addCustomItem({
      title: formTitle.value,
      blurb: formBlurb.value,
      status: formStatus.value,
      icon: formIcon.value,
    });
    formTitle.value = "";
    formBlurb.value = "";
    formStatus.value = "planned";
    formIcon.value = ROADMAP_ICONS[0];
    formOpen.value = false;
  } catch (e: any) {
    formError.value = e?.message || tx("panel.roadmap.saveFail");
  }
}

async function onStatusChange(id: string, ev: Event) {
  const value = (ev.target as HTMLSelectElement).value as RoadmapStatus;
  if (!ROADMAP_STATUSES.includes(value)) return;
  try {
    await setItemStatus(id, value);
  } catch {
    /* errorMsg set in composable */
  }
}

async function onRemove(id: string) {
  if (!confirm(tx("panel.roadmap.deleteConfirm"))) return;
  try {
    await removeCustomItem(id);
  } catch {
    /* errorMsg set */
  }
}

watch(
  () => _store.user?.uid,
  async (uid) => {
    if (!uid) return;
    if (!canAccessAdminArea(uid, _store.user?.role)) {
      await router.replace("/dashboard");
      return;
    }
    await load();
  },
  { immediate: true }
);
</script>

<template>
  <div class="rm">
    <header class="rm__head">
      <div>
        <PanelPageTitle :text="tx('panel.roadmap.title')" />
        <p class="rm__sub">{{ tx("panel.roadmap.lead") }}</p>
      </div>
      <button
        v-if="isOwner"
        type="button"
        class="rm__add-btn"
        :disabled="saving"
        @click="formOpen = !formOpen"
      >
        <v-icon
          :icon="formOpen ? 'mdi-close' : 'mdi-plus'"
          size="18"
        />
        {{
          formOpen
            ? tx("panel.roadmap.cancelAdd")
            : tx("panel.roadmap.addItem")
        }}
      </button>
    </header>

    <p v-if="errorMsg" class="rm__err">{{ errorMsg }}</p>

    <section v-if="isOwner && formOpen" class="rm__form">
      <h2 class="rm__form-title">{{ tx("panel.roadmap.addItem") }}</h2>
      <p class="rm__form-lead">{{ tx("panel.roadmap.addLead") }}</p>

      <label class="rm__field">
        <span>{{ tx("panel.roadmap.fieldTitle") }}</span>
        <input
          v-model="formTitle"
          type="text"
          maxlength="120"
          :placeholder="tx('panel.roadmap.fieldTitlePh')"
        />
      </label>

      <label class="rm__field">
        <span>{{ tx("panel.roadmap.fieldBlurb") }}</span>
        <textarea
          v-model="formBlurb"
          rows="3"
          maxlength="500"
          :placeholder="tx('panel.roadmap.fieldBlurbPh')"
        />
      </label>

      <div class="rm__form-row">
        <label class="rm__field">
          <span>{{ tx("panel.roadmap.fieldStatus") }}</span>
          <select v-model="formStatus">
            <option
              v-for="st in ROADMAP_STATUSES"
              :key="st"
              :value="st"
            >
              {{ statusLabel(st) }}
            </option>
          </select>
        </label>

        <label class="rm__field">
          <span>{{ tx("panel.roadmap.fieldIcon") }}</span>
          <select v-model="formIcon">
            <option v-for="ic in ROADMAP_ICONS" :key="ic" :value="ic">
              {{ ic.replace("mdi-", "") }}
            </option>
          </select>
        </label>
      </div>

      <div class="rm__form-preview" aria-hidden="true">
        <v-icon :icon="formIcon" size="22" />
      </div>

      <p v-if="formError" class="rm__err">{{ formError }}</p>

      <button
        type="button"
        class="rm__save"
        :disabled="saving || formTitle.trim().length < 2"
        @click="submitAdd"
      >
        <v-progress-circular
          v-if="saving"
          indeterminate
          size="16"
          width="2"
          color="success"
        />
        <v-icon v-else icon="mdi-content-save-outline" size="18" />
        {{ tx("panel.roadmap.save") }}
      </button>
    </section>

    <div v-if="loading" class="rm__loading">
      <v-progress-circular indeterminate size="28" width="2" color="success" />
      <span>{{ tx("panel.roadmap.loading") }}</span>
    </div>

    <ul v-else class="rm__list">
      <li
        v-for="(item, i) in items"
        :key="item.id"
        class="rm__card"
        :style="{ '--i': i }"
        :data-status="item.status"
      >
        <div class="rm__icon" aria-hidden="true">
          <v-icon :icon="item.icon" size="22" />
        </div>
        <div class="rm__body">
          <div class="rm__row">
            <h2 class="rm__title">
              {{ item.title }}
              <span v-if="item.source === 'custom'" class="rm__custom-tag">{{
                tx("panel.roadmap.customTag")
              }}</span>
            </h2>
            <span
              v-if="!isOwner"
              class="rm__badge"
              :data-status="item.status"
              >{{ statusLabel(item.status) }}</span
            >
            <select
              v-else
              class="rm__status-select"
              :value="item.status"
              :disabled="saving"
              :aria-label="tx('panel.roadmap.fieldStatus')"
              @change="onStatusChange(item.id, $event)"
            >
              <option
                v-for="st in ROADMAP_STATUSES"
                :key="st"
                :value="st"
              >
                {{ statusLabel(st) }}
              </option>
            </select>
          </div>
          <p v-if="item.blurb" class="rm__blurb">{{ item.blurb }}</p>
          <button
            v-if="isOwner && item.source === 'custom'"
            type="button"
            class="rm__delete"
            :disabled="saving"
            @click="onRemove(item.id)"
          >
            <v-icon icon="mdi-delete-outline" size="16" />
            {{ tx("panel.roadmap.delete") }}
          </button>
        </div>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.rm {
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
  width: 100%;
  max-width: 72rem;
  margin: 0 auto;
  padding: 0.5rem 0.25rem 2rem;
  box-sizing: border-box;
}

.rm__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}

.rm__sub {
  margin: 0.35rem 0 0;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.9rem;
  line-height: 1.45;
  max-width: 34rem;
}

.rm__add-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 2.35rem;
  padding: 0.4rem 0.85rem;
  border-radius: 0.75rem;
  border: 1px solid color-mix(in srgb, var(--panel-accent, #69f0ae) 40%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 12%, transparent);
  color: var(--panel-accent, #69f0ae);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 800;
  cursor: pointer;
}

.rm__add-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.rm__err {
  margin: 0;
  padding: 0.65rem 0.8rem;
  border-radius: 0.75rem;
  border: 1px solid rgba(248, 113, 113, 0.35);
  background: rgba(248, 113, 113, 0.1);
  color: #fca5a5;
  font-size: 0.84rem;
  font-weight: 650;
}

.rm__form {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 1rem 1.1rem;
  border-radius: 1rem;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.14));
  background: var(--panel-card, #0c1220);
}

.rm__form-title {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 850;
  color: var(--panel-text, #e8eef7);
}

.rm__form-lead {
  margin: 0;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.82rem;
  line-height: 1.45;
}

.rm__field {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  min-width: 0;
}

.rm__field span {
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--panel-muted, #94a3b8);
}

.rm__field input,
.rm__field textarea,
.rm__field select,
.rm__status-select {
  width: 100%;
  padding: 0.55rem 0.7rem;
  border-radius: 0.65rem;
  border: 1px solid var(--panel-border, rgb(15 23 42 / 0.18));
  background: var(--panel-soft, #1a2333);
  color: var(--panel-text, #e8eef7);
  font: inherit;
  font-size: 0.88rem;
}

.rm__field textarea {
  resize: vertical;
  min-height: 4.5rem;
}

.rm__form-row {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.75rem;
}

@media (min-width: 640px) {
  .rm__form-row {
    grid-template-columns: 1fr 1fr;
  }
}

.rm__form-preview {
  display: grid;
  place-items: center;
  width: 2.6rem;
  height: 2.6rem;
  border-radius: 0.85rem;
  border: 1px solid var(--panel-border, rgb(15 23 42 / 0.2));
  background: var(--panel-soft, #1a2333);
  color: var(--panel-accent, #69f0ae);
}

.rm__save {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  align-self: flex-start;
  min-height: 2.4rem;
  padding: 0.45rem 1rem;
  border-radius: 0.75rem;
  border: 0;
  background: var(--panel-accent, #69f0ae);
  color: #052e1c;
  font: inherit;
  font-size: 0.86rem;
  font-weight: 850;
  cursor: pointer;
}

.rm__save:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.rm__loading {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.88rem;
  font-weight: 650;
}

.rm__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.75rem;
}

@media (min-width: 820px) {
  .rm__list {
    grid-template-columns: 1fr 1fr;
  }
}

.rm__card {
  display: flex;
  gap: 0.9rem;
  align-items: flex-start;
  padding: 1rem 1.1rem;
  border-radius: 1rem;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.14));
  background:
    radial-gradient(
      120% 90% at 0% 0%,
      color-mix(in srgb, var(--panel-accent, #69f0ae) 8%, transparent),
      transparent 55%
    ),
    var(--panel-card, #0c1220);
  animation: rm-rise 0.4s ease both;
  animation-delay: calc(var(--i, 0) * 0.05s);
}

@keyframes rm-rise {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

.rm__icon {
  display: grid;
  place-items: center;
  width: 2.6rem;
  height: 2.6rem;
  flex-shrink: 0;
  border-radius: 0.85rem;
  border: 1px solid var(--panel-border, rgb(15 23 42 / 0.2));
  background: var(--panel-soft, #1a2333);
  color: var(--panel-accent, #69f0ae);
}

.rm__body {
  flex: 1;
  min-width: 0;
}

.rm__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
  flex-wrap: wrap;
}

.rm__title {
  margin: 0;
  font-size: 0.98rem;
  font-weight: 850;
  color: var(--panel-text, #e8eef7);
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.rm__custom-tag {
  display: inline-flex;
  padding: 0.1rem 0.4rem;
  border-radius: 999px;
  font-size: 0.62rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #c4b5fd;
  border: 1px solid rgba(167, 139, 250, 0.35);
  background: rgba(167, 139, 250, 0.12);
}

.rm__badge {
  display: inline-flex;
  padding: 0.18rem 0.55rem;
  border-radius: 999px;
  font-size: 0.68rem;
  font-weight: 800;
  letter-spacing: 0.02em;
  border: 1px solid transparent;
}

.rm__badge[data-status="planned"],
.rm__status-select[data-status="planned"] {
  color: #93c5fd;
}

.rm__badge[data-status="planned"] {
  border-color: rgba(96, 165, 250, 0.35);
  background: rgba(96, 165, 250, 0.1);
}

.rm__badge[data-status="research"] {
  color: #fde68a;
  border-color: rgba(251, 191, 36, 0.35);
  background: rgba(251, 191, 36, 0.1);
}

.rm__badge[data-status="in_progress"] {
  color: var(--panel-accent, #69f0ae);
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 40%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 12%, transparent);
}

.rm__badge[data-status="done"] {
  color: #94a3b8;
  border-color: rgba(148, 163, 184, 0.3);
  background: rgba(148, 163, 184, 0.08);
}

.rm__status-select {
  width: auto;
  min-width: 8.5rem;
  padding: 0.28rem 0.5rem;
  font-size: 0.72rem;
  font-weight: 800;
  cursor: pointer;
}

.rm__blurb {
  margin: 0.4rem 0 0;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.86rem;
  line-height: 1.5;
}

.rm__delete {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  margin-top: 0.55rem;
  padding: 0.25rem 0.5rem;
  border-radius: 0.55rem;
  border: 1px solid rgba(248, 113, 113, 0.3);
  background: rgba(248, 113, 113, 0.08);
  color: #fca5a5;
  font: inherit;
  font-size: 0.74rem;
  font-weight: 750;
  cursor: pointer;
}

.rm__delete:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
</style>
