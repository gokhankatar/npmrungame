<script setup lang="ts">
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import store from "~/store/store";
import { canAccessAdminArea } from "~/utils/userRoles";
import { useAppLocale } from "~/composables/useAppLocale";
import { useSiteFeatureAnnouncements } from "~/composables/useSiteFeatureAnnouncements";
import {
  FEATURE_ANNOUNCE_ACCENTS,
  FEATURE_ANNOUNCE_ICONS,
} from "~/utils/featureAnnouncements";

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
  items,
  isOwner,
  load,
  upsert,
  setActive,
  remove,
} = useSiteFeatureAnnouncements();

useSeoMeta({
  title: () => `${tx("panel.announcements.title")} | npmrungame`,
  robots: "noindex, nofollow",
});

const formOpen = ref(false);
const editingId = ref<string | null>(null);
const formTitle = ref("");
const formBody = ref("");
const formCtaLabel = ref("İncele");
const formCtaTo = ref("/dashboard");
const formSecondaryLabel = ref("");
const formSecondaryTo = ref("");
const formIcon = ref<string>(FEATURE_ANNOUNCE_ICONS[0]);
const formAccent = ref<string>(FEATURE_ANNOUNCE_ACCENTS[0]);
const formActive = ref(true);
const formError = ref("");

function resetForm() {
  editingId.value = null;
  formTitle.value = "";
  formBody.value = "";
  formCtaLabel.value = "İncele";
  formCtaTo.value = "/dashboard";
  formSecondaryLabel.value = "";
  formSecondaryTo.value = "";
  formIcon.value = FEATURE_ANNOUNCE_ICONS[0];
  formAccent.value = FEATURE_ANNOUNCE_ACCENTS[0];
  formActive.value = true;
  formError.value = "";
}

function fillPwaExample() {
  formTitle.value = "PWA geldi — uygulamayı yükle";
  formBody.value =
    "npmrungame artık ana ekrana eklenebilir. Telefonda tarayıcı menüsünden “Ana ekrana ekle” / “Yükle” ile uygulama gibi aç. Panel, Keşfet ve bildirimler aynı yerde.";
  formCtaLabel.value = "Panele dön";
  formCtaTo.value = "/dashboard";
  formSecondaryLabel.value = "Keşfet’e bak";
  formSecondaryTo.value = "/kesfet";
  formIcon.value = "mdi-cellphone-link";
  formAccent.value = "#34d399";
  formActive.value = true;
}

function startEdit(id: string) {
  const row = items.value.find((x) => x.id === id);
  if (!row) return;
  editingId.value = row.id;
  formTitle.value = row.title;
  formBody.value = row.body;
  formCtaLabel.value = row.ctaLabel;
  formCtaTo.value = row.ctaTo;
  formSecondaryLabel.value = row.secondaryLabel;
  formSecondaryTo.value = row.secondaryTo;
  formIcon.value = row.icon;
  formAccent.value = row.accent;
  formActive.value = row.active;
  formOpen.value = true;
  formError.value = "";
}

async function submitForm() {
  formError.value = "";
  try {
    await upsert({
      id: editingId.value || undefined,
      title: formTitle.value,
      body: formBody.value,
      ctaLabel: formCtaLabel.value,
      ctaTo: formCtaTo.value,
      secondaryLabel: formSecondaryLabel.value,
      secondaryTo: formSecondaryTo.value,
      icon: formIcon.value,
      accent: formAccent.value,
      active: formActive.value,
    });
    formOpen.value = false;
    resetForm();
  } catch (e: any) {
    formError.value = e?.message || tx("panel.announcements.saveFail");
  }
}

async function onToggle(id: string, active: boolean) {
  try {
    await setActive(id, active);
  } catch {
    /* errorMsg */
  }
}

async function onRemove(id: string) {
  if (!confirm(tx("panel.announcements.deleteConfirm"))) return;
  try {
    await remove(id);
  } catch {
    /* errorMsg */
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
  <div class="ann">
    <header class="ann__head">
      <div>
        <PanelPageTitle :text="tx('panel.announcements.title')" />
        <p class="ann__sub">{{ tx("panel.announcements.lead") }}</p>
      </div>
      <button
        v-if="isOwner"
        type="button"
        class="ann__add-btn"
        :disabled="saving"
        @click="
          formOpen = !formOpen;
          if (!formOpen) resetForm();
        "
      >
        <v-icon :icon="formOpen ? 'mdi-close' : 'mdi-plus'" size="18" />
        {{
          formOpen
            ? tx("panel.announcements.cancel")
            : tx("panel.announcements.add")
        }}
      </button>
    </header>

    <p v-if="errorMsg" class="ann__err">{{ errorMsg }}</p>

    <section v-if="isOwner && formOpen" class="ann__form">
      <div class="ann__form-top">
        <h2 class="ann__form-title">
          {{
            editingId
              ? tx("panel.announcements.edit")
              : tx("panel.announcements.add")
          }}
        </h2>
        <button
          type="button"
          class="ann__example"
          @click="fillPwaExample"
        >
          {{ tx("panel.announcements.pwaExample") }}
        </button>
      </div>
      <p class="ann__form-lead">{{ tx("panel.announcements.addLead") }}</p>

      <label class="ann__field">
        <span>{{ tx("panel.announcements.fieldTitle") }}</span>
        <input
          v-model="formTitle"
          type="text"
          maxlength="120"
          :placeholder="tx('panel.announcements.fieldTitlePh')"
        />
      </label>

      <label class="ann__field">
        <span>{{ tx("panel.announcements.fieldBody") }}</span>
        <textarea
          v-model="formBody"
          rows="4"
          maxlength="800"
          :placeholder="tx('panel.announcements.fieldBodyPh')"
        />
      </label>

      <div class="ann__form-row">
        <label class="ann__field">
          <span>{{ tx("panel.announcements.fieldCta") }}</span>
          <input v-model="formCtaLabel" type="text" maxlength="40" />
        </label>
        <label class="ann__field">
          <span>{{ tx("panel.announcements.fieldCtaTo") }}</span>
          <input
            v-model="formCtaTo"
            type="text"
            maxlength="120"
            placeholder="/dashboard"
          />
        </label>
      </div>

      <div class="ann__form-row">
        <label class="ann__field">
          <span>{{ tx("panel.announcements.fieldSecondary") }}</span>
          <input v-model="formSecondaryLabel" type="text" maxlength="40" />
        </label>
        <label class="ann__field">
          <span>{{ tx("panel.announcements.fieldSecondaryTo") }}</span>
          <input
            v-model="formSecondaryTo"
            type="text"
            maxlength="120"
            placeholder="/kesfet"
          />
        </label>
      </div>

      <div class="ann__field">
        <span>{{ tx("panel.announcements.fieldIcon") }}</span>
        <div
          class="ann__icon-grid"
          role="listbox"
          :aria-label="tx('panel.announcements.fieldIcon')"
        >
          <button
            v-for="ic in FEATURE_ANNOUNCE_ICONS"
            :key="ic"
            type="button"
            class="ann__icon-pick"
            role="option"
            :aria-selected="formIcon === ic"
            :data-on="formIcon === ic ? '1' : undefined"
            :title="ic.replace('mdi-', '')"
            @click="formIcon = ic"
          >
            <v-icon :icon="ic" size="22" />
          </button>
        </div>
      </div>

      <div class="ann__field">
        <span>{{ tx("panel.announcements.fieldAccent") }}</span>
        <div
          class="ann__swatch-row"
          role="listbox"
          :aria-label="tx('panel.announcements.fieldAccent')"
        >
          <button
            v-for="c in FEATURE_ANNOUNCE_ACCENTS"
            :key="c"
            type="button"
            class="ann__swatch"
            role="option"
            :aria-selected="formAccent === c"
            :data-on="formAccent === c ? '1' : undefined"
            :style="{ '--swatch': c }"
            :title="c"
            @click="formAccent = c"
          />
        </div>
      </div>

      <label class="ann__check">
        <input v-model="formActive" type="checkbox" />
        <span>{{ tx("panel.announcements.fieldActive") }}</span>
      </label>

      <div
        class="ann__preview"
        :style="{ '--ann-accent': formAccent }"
        aria-hidden="true"
      >
        <p class="ann__preview-eyebrow">{{ tx("panel.announce.badge") }}</p>
        <span class="ann__preview-icon">
          <v-icon :icon="formIcon" size="26" />
        </span>
        <strong>{{ formTitle || "…" }}</strong>
        <p>{{ formBody || "…" }}</p>
        <div class="ann__preview-actions">
          <span class="ann__preview-btn ann__preview-btn--primary">
            {{ formCtaLabel || "…" }}
          </span>
          <span
            v-if="formSecondaryLabel.trim()"
            class="ann__preview-btn ann__preview-btn--ghost"
          >
            {{ formSecondaryLabel }}
          </span>
          <span class="ann__preview-btn ann__preview-btn--text">
            {{ tx("panel.announce.later") }}
          </span>
        </div>
      </div>

      <p v-if="formError" class="ann__err">{{ formError }}</p>

      <button
        type="button"
        class="ann__save"
        :disabled="
          saving ||
          formTitle.trim().length < 2 ||
          formBody.trim().length < 8
        "
        @click="submitForm"
      >
        <v-progress-circular
          v-if="saving"
          indeterminate
          size="16"
          width="2"
          color="success"
        />
        <v-icon v-else icon="mdi-content-save-outline" size="18" />
        {{ tx("panel.announcements.save") }}
      </button>
    </section>

    <div v-if="loading" class="ann__loading">
      <v-progress-circular indeterminate size="28" width="2" color="success" />
      <span>{{ tx("panel.announcements.loading") }}</span>
    </div>

    <template v-else>
      <p v-if="!items.length" class="ann__empty">
        {{ tx("panel.announcements.empty") }}
      </p>
      <ul v-else class="ann__list">
        <li
          v-for="(item, i) in items"
          :key="item.id"
          class="ann__card"
          :style="{ '--i': i, '--ann-accent': item.accent }"
          :data-active="item.active ? '1' : '0'"
        >
          <div class="ann__icon" aria-hidden="true">
            <v-icon :icon="item.icon" size="22" />
          </div>
          <div class="ann__body">
            <div class="ann__row">
              <h3>{{ item.title }}</h3>
              <span
                class="ann__badge"
                :data-on="item.active ? '1' : undefined"
              >
                {{
                  item.active
                    ? tx("panel.announcements.active")
                    : tx("panel.announcements.inactive")
                }}
              </span>
            </div>
            <p>{{ item.body }}</p>
            <div v-if="isOwner" class="ann__actions">
              <button
                type="button"
                class="ann__action"
                :disabled="saving"
                @click="onToggle(item.id, !item.active)"
              >
                {{
                  item.active
                    ? tx("panel.announcements.deactivate")
                    : tx("panel.announcements.activate")
                }}
              </button>
              <button
                type="button"
                class="ann__action"
                :disabled="saving"
                @click="startEdit(item.id)"
              >
                {{ tx("panel.announcements.edit") }}
              </button>
              <button
                type="button"
                class="ann__action ann__action--danger"
                :disabled="saving"
                @click="onRemove(item.id)"
              >
                {{ tx("panel.announcements.delete") }}
              </button>
            </div>
          </div>
        </li>
      </ul>
    </template>
  </div>
</template>

<style scoped>
.ann {
  max-width: 52rem;
  margin: 0 auto;
  padding: 0.25rem 0 2.5rem;
  font-family: Montserrat, system-ui, sans-serif;
}

.ann__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  margin-bottom: 1.25rem;
}

.ann__sub {
  margin: 0.35rem 0 0;
  color: rgba(148, 163, 184, 0.95);
  font-size: 0.9rem;
  font-weight: 600;
  max-width: 36rem;
  line-height: 1.4;
}

.ann__add-btn,
.ann__save,
.ann__example,
.ann__action {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 2.35rem;
  padding: 0 0.95rem;
  border-radius: 0.75rem;
  border: 1px solid rgba(52, 211, 153, 0.35);
  background: rgba(52, 211, 153, 0.12);
  color: #6ee7b7;
  font-size: 0.84rem;
  font-weight: 750;
  cursor: pointer;
}

.ann__add-btn:disabled,
.ann__save:disabled,
.ann__action:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.ann__err {
  color: #fca5a5;
  font-weight: 700;
  font-size: 0.88rem;
}

.ann__form {
  display: grid;
  gap: 0.75rem;
  padding: 1.1rem;
  margin-bottom: 1.25rem;
  border-radius: 1rem;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(8, 12, 20, 0.55);
}

.ann__form-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.ann__form-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 850;
}

.ann__form-lead {
  margin: 0;
  color: rgba(148, 163, 184, 0.95);
  font-size: 0.84rem;
  font-weight: 600;
}

.ann__example {
  border-color: rgba(96, 165, 250, 0.35);
  background: rgba(96, 165, 250, 0.1);
  color: #93c5fd;
}

.ann__field {
  display: grid;
  gap: 0.35rem;
}

.ann__field span {
  font-size: 0.75rem;
  font-weight: 750;
  color: rgba(148, 163, 184, 0.95);
}

.ann__field input,
.ann__field textarea,
.ann__field select {
  width: 100%;
  padding: 0.65rem 0.75rem;
  border-radius: 0.65rem;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(4, 7, 13, 0.65);
  color: #e8eef7;
  font: inherit;
}

.ann__form-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.75rem;
}

.ann__check {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.86rem;
  font-weight: 700;
}

.ann__icon-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(2.65rem, 1fr));
  gap: 0.4rem;
}

.ann__icon-pick {
  display: grid;
  place-items: center;
  width: 100%;
  aspect-ratio: 1;
  border-radius: 0.7rem;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(4, 7, 13, 0.55);
  color: #cbd5e1;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    background 0.15s ease,
    color 0.15s ease;
}

.ann__icon-pick:hover {
  border-color: rgba(255, 255, 255, 0.28);
  color: #fff;
}

.ann__icon-pick[data-on="1"] {
  border-color: rgba(52, 211, 153, 0.55);
  background: rgba(52, 211, 153, 0.14);
  color: #6ee7b7;
  box-shadow: 0 0 0 1px rgba(52, 211, 153, 0.2);
}

.ann__swatch-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.ann__swatch {
  width: 2.15rem;
  height: 2.15rem;
  border-radius: 999px;
  border: 2px solid rgba(255, 255, 255, 0.12);
  background: var(--swatch, #34d399);
  cursor: pointer;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.25);
}

.ann__swatch[data-on="1"] {
  border-color: #fff;
  box-shadow:
    0 0 0 2px rgba(255, 255, 255, 0.2),
    inset 0 0 0 1px rgba(0, 0, 0, 0.25);
  transform: scale(1.08);
}

.ann__preview {
  display: grid;
  gap: 0.4rem;
  justify-items: center;
  text-align: center;
  padding: 1.15rem 1rem 1rem;
  border-radius: 1rem;
  border: 1px solid color-mix(in srgb, var(--ann-accent, #34d399) 35%, transparent);
  background:
    linear-gradient(
      160deg,
      color-mix(in srgb, var(--ann-accent, #34d399) 16%, transparent),
      transparent 48%
    ),
    #0c1220;
}

.ann__preview-eyebrow {
  margin: 0 !important;
  font-size: 0.68rem !important;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: color-mix(in srgb, var(--ann-accent, #34d399) 75%, #e8eef7) !important;
}

.ann__preview-icon {
  display: grid;
  place-items: center;
  width: 3.1rem;
  height: 3.1rem;
  border-radius: 0.85rem;
  color: #e8eef7;
  background: color-mix(in srgb, var(--ann-accent, #34d399) 22%, transparent);
  border: 1px solid color-mix(in srgb, var(--ann-accent, #34d399) 40%, transparent);
}

.ann__preview strong {
  font-size: 1.05rem;
  color: #e8eef7;
}

.ann__preview > p {
  margin: 0;
  font-size: 0.84rem;
  color: #94a3b8;
  white-space: pre-wrap;
  max-width: 22rem;
}

.ann__preview-actions {
  display: grid;
  gap: 0.4rem;
  width: min(100%, 16rem);
  margin-top: 0.55rem;
}

.ann__preview-btn {
  display: grid;
  place-items: center;
  min-height: 2.25rem;
  padding: 0.4rem 0.85rem;
  border-radius: 0.7rem;
  font-size: 0.82rem;
  font-weight: 750;
}

.ann__preview-btn--primary {
  background: var(--ann-accent, #34d399);
  color: #04120c;
}

.ann__preview-btn--ghost {
  border: 1px solid color-mix(in srgb, var(--ann-accent, #34d399) 45%, transparent);
  color: color-mix(in srgb, var(--ann-accent, #34d399) 85%, #fff);
}

.ann__preview-btn--text {
  color: #64748b;
  font-weight: 650;
}

.ann__save {
  justify-self: start;
}

.ann__loading,
.ann__empty {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-height: 6rem;
  color: #94a3b8;
  font-weight: 700;
}

.ann__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.75rem;
}

.ann__card {
  display: grid;
  grid-template-columns: 3rem minmax(0, 1fr);
  gap: 0.85rem;
  padding: 1rem;
  border-radius: 1rem;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(8, 12, 20, 0.55);
  animation: ann-rise 0.35s ease both;
  animation-delay: calc(var(--i, 0) * 0.04s);
}

.ann__card[data-active="0"] {
  opacity: 0.62;
}

.ann__icon {
  display: grid;
  place-items: center;
  width: 3rem;
  height: 3rem;
  border-radius: 0.85rem;
  color: #e8eef7;
  background: color-mix(in srgb, var(--ann-accent, #34d399) 22%, transparent);
  border: 1px solid color-mix(in srgb, var(--ann-accent, #34d399) 40%, transparent);
}

.ann__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
  flex-wrap: wrap;
}

.ann__row h3 {
  margin: 0;
  font-size: 1rem;
  font-weight: 850;
}

.ann__badge {
  font-size: 0.7rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  padding: 0.25rem 0.55rem;
  border-radius: 999px;
  border: 1px solid rgba(148, 163, 184, 0.35);
  color: #94a3b8;
}

.ann__badge[data-on="1"] {
  border-color: rgba(52, 211, 153, 0.45);
  color: #6ee7b7;
  background: rgba(52, 211, 153, 0.1);
}

.ann__body p {
  margin: 0.4rem 0 0;
  color: #94a3b8;
  font-size: 0.88rem;
  line-height: 1.45;
  white-space: pre-wrap;
}

.ann__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.75rem;
}

.ann__action {
  min-height: 2rem;
  font-size: 0.78rem;
  border-color: rgba(255, 255, 255, 0.14);
  background: transparent;
  color: #cbd5e1;
}

.ann__action--danger {
  border-color: rgba(248, 113, 113, 0.35);
  color: #fca5a5;
}

@keyframes ann-rise {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@media (max-width: 720px) {
  .ann__form-row {
    grid-template-columns: 1fr;
  }
}
</style>
