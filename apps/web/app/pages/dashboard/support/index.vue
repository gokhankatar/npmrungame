<script setup lang="ts">
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from "~/data/docs";
import AppRatingCard from "~/components/panel/AppRatingCard.vue";
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import store from "~/store/store";
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { useRoleCaps } from "~/composables/admin/useRoleCaps";
import { refreshMyBadges } from "~/utils/badges/refreshBadges";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useUserProfile } from "~/composables/auth/useUserProfile";
import {
  normalizeSupportCategory,
  normalizeSupportStatus,
  SUPPORT_CATEGORIES,
  type SupportCategory,
  type SupportStatus,
} from "~/utils/admin/managerOps";

definePageMeta({
  layout: "panel",
  ssr: false,
  middleware: "auth",
});

const { tx } = useAppLocale();
const { displayName } = useUserProfile();
const _store = store();
const { $db } = useNuxtApp();

/** Gelen kutusu: owner ya da rol yönetiminde bu sayfası açık rol (veriyi api ayrıca denetler) */
const roleCaps = useRoleCaps();
const isOwner = computed(() => isChannelOwner(_store.user?.uid) || roleCaps.can("support.read"));
/** Durum, not ve silme: owner ya da "Destek taleplerini değiştirir" açık rol */
const canWrite = computed(() => roleCaps.can("support.write"));

useSeoMeta({
  title: () =>
    `${
      isOwner.value
        ? tx("panel.support.inboxTitle")
        : tx("panel.support.formTitle")
    } | npmrungame`,
  robots: "noindex, nofollow",
});

type TicketRow = {
  id: string;
  uid: string;
  displayName: string;
  email: string;
  text: string;
  category: SupportCategory;
  status: SupportStatus;
  ownerNote: string;
  createdAtMs: number | null;
};

const loading = ref(true);
const saving = ref(false);
const errorMsg = ref("");
const okMsg = ref("");
const draft = ref("");
const draftCategory = ref<SupportCategory>("steam");

// "Şu an oynadıklarım" → "Sorun mu yaşıyorsun?": konu hazır gelsin
{
  const route = useRoute();
  if (route.query.konu === "oyun-takibi") {
    draftCategory.value = "other";
    draft.value = tx("panel.support.trackingPrefill");
  }
}
const items = ref<TicketRow[]>([]);
const filterStatus = ref<"all" | SupportStatus>("all");

const filteredItems = computed(() => {
  if (filterStatus.value === "all") return items.value;
  return items.value.filter((r) => r.status === filterStatus.value);
});

async function loadInbox() {
  if (!$db || !isOwner.value) return;
  loading.value = true;
  errorMsg.value = "";
  try {
    const snap = await getDocs(
      query(
        collection($db, "support_tickets"),
        orderBy("createdAt", "desc"),
        limit(100)
      )
    );
    items.value = snap.docs.map((d) => {
      const data = d.data() as Record<string, any>;
      const createdAtMs =
        data.createdAt?.toMillis?.() ??
        (data.createdAt?.seconds != null
          ? data.createdAt.seconds * 1000
          : null);
      return {
        id: d.id,
        uid: String(data.uid || ""),
        displayName: String(data.displayName || "Oyuncu"),
        email: String(data.email || ""),
        text: String(data.text || ""),
        category: normalizeSupportCategory(data.category),
        status: normalizeSupportStatus(data.status),
        ownerNote: String(data.ownerNote || ""),
        createdAtMs: typeof createdAtMs === "number" ? createdAtMs : null,
      };
    });
  } catch (e: any) {
    errorMsg.value =
      e?.message ||
      tt("Destek talepleri alınamadı.");
    items.value = [];
  } finally {
    loading.value = false;
  }
}

async function submitTicket() {
  const text = draft.value.trim();
  if (!text || !$db || !_store.user?.uid) return;
  if (text.length < 12) {
    errorMsg.value = tx("panel.support.tooShort");
    return;
  }
  saving.value = true;
  errorMsg.value = "";
  okMsg.value = "";
  try {
    await addDoc(collection($db, "support_tickets"), {
      uid: _store.user.uid,
      displayName: displayName.value,
      email: String(_store.user.email || ""),
      text,
      category: draftCategory.value,
      status: "new",
      ownerNote: "",
      createdAt: serverTimestamp(),
    });
    draft.value = "";
    draftCategory.value = "steam";
    okMsg.value = tx("panel.support.sent");
    void refreshMyBadges();
  } catch (e: any) {
    errorMsg.value = e?.message || tt("Destek talebi gönderilemedi.");
  } finally {
    saving.value = false;
  }
}

async function setStatus(row: TicketRow, status: SupportStatus) {
  if (!$db || !canWrite.value) return;
  try {
    await updateDoc(doc($db, "support_tickets", row.id), {
      status,
      updatedAt: serverTimestamp(),
    });
    row.status = status;
  } catch (e: any) {
    errorMsg.value = e?.message || tt("Durum güncellenemedi.");
  }
}

async function saveNote(row: TicketRow) {
  if (!$db || !canWrite.value) return;
  try {
    await updateDoc(doc($db, "support_tickets", row.id), {
      ownerNote: row.ownerNote.trim().slice(0, 2000),
      updatedAt: serverTimestamp(),
    });
  } catch {
    /* ignore */
  }
}

async function removeTicket(row: TicketRow) {
  if (!$db || !canWrite.value) return;
  if (!window.confirm(tx("panel.support.deleteConfirm"))) return;
  try {
    await deleteDoc(doc($db, "support_tickets", row.id));
    items.value = items.value.filter((r) => r.id !== row.id);
  } catch (e: any) {
    errorMsg.value = e?.message || tt("Destek talebi silinemedi.");
  }
}

function formatWhen(ms: number | null) {
  if (ms == null) return "—";
  return new Date(ms).toLocaleString(dateLocale(), {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

watch(
  () => [_store.user?.uid, isOwner.value, roleCaps.loaded.value] as const,
  async ([uid]) => {
    if (!uid || !roleCaps.loaded.value) return;
    if (isOwner.value) await loadInbox();
    else loading.value = false;
  },
  { immediate: true }
);
</script>

<template>
  <div class="sup">
    <header class="sup__head">
      <div>
        <PanelPageTitle
          :text="
            isOwner
              ? tx('panel.support.inboxTitle')
              : tx('panel.support.formTitle')
          "
        />
        <p class="sup__sub">
          {{
            isOwner
              ? tx("panel.support.inboxLead")
              : tx("panel.support.formLead")
          }}
        </p>
      </div>
      <button
        v-if="isOwner"
        type="button"
        class="sup__refresh"
        :disabled="loading"
        @click="loadInbox"
      >
        <v-icon icon="mdi-refresh" size="18" />
        {{ tx("panel.support.refresh") }}
      </button>
    </header>

    <p v-if="errorMsg" class="sup__err">{{ errorMsg }}</p>
    <p v-if="okMsg" class="sup__ok">{{ okMsg }}</p>

    <AppRatingCard />

    <section v-if="!isOwner" class="sup__form-card">
      <div class="sup__tag-block">
        <span class="sup__label">{{ tx("panel.support.categoryLabel") }}</span>
        <div class="sup__seg">
          <button
            v-for="c in SUPPORT_CATEGORIES"
            :key="c"
            type="button"
            class="sup__chip"
            :class="{ 'sup__chip--on': draftCategory === c }"
            @click="draftCategory = c"
          >
            {{ tx(`panel.support.category.${c}`) }}
          </button>
        </div>
      </div>
      <label class="sup__label" for="sup-text">{{
        tx("panel.support.textareaLabel")
      }}</label>
      <textarea
        id="sup-text"
        v-model="draft"
        class="sup__textarea"
        rows="7"
        maxlength="4000"
        :placeholder="tx('panel.support.placeholder')"
      />
      <div class="sup__form-foot">
        <span class="sup__count">{{ draft.trim().length }} / 4000</span>
        <button
          type="button"
          class="sup__send"
          :disabled="saving || draft.trim().length < 12"
          @click="submitTicket"
        >
          <v-progress-circular
            v-if="saving"
            indeterminate
            size="16"
            width="2"
            color="#04120a"
          />
          <v-icon v-else icon="mdi-send" size="16" />
          {{ tx("panel.support.send") }}
        </button>
      </div>
    </section>

    <template v-if="isOwner">
      <div v-if="loading" class="sup__loading">
        <v-progress-circular
          indeterminate
          color="success"
          size="32"
          width="3"
        />
        <span>{{ tx("panel.support.loading") }}</span>
      </div>
      <div v-else-if="!items.length" class="sup__empty" role="status">
        <v-icon icon="mdi-headset" size="40" />
        <h2 class="sup__empty-title">
          {{ tx("panel.support.emptyTitle") }}
        </h2>
        <p class="sup__empty-lead">
          {{ tx("panel.support.emptyLead") }}
        </p>
      </div>
      <template v-else>
        <div class="sup__filters">
          <button
            type="button"
            class="sup__chip"
            :class="{ 'sup__chip--on': filterStatus === 'all' }"
            @click="filterStatus = 'all'"
          >
            {{ tx("panel.support.filterAll") }}
          </button>
          <button
            v-for="s in (['new', 'open', 'done'] as SupportStatus[])"
            :key="s"
            type="button"
            class="sup__chip"
            :class="{ 'sup__chip--on': filterStatus === s }"
            @click="filterStatus = s"
          >
            {{ tx(`panel.support.status.${s}`) }}
          </button>
        </div>
        <p v-if="!filteredItems.length" class="sup__filter-empty">
          {{ tx("panel.support.filterEmpty") }}
        </p>
        <ul v-else class="sup__list">
          <li
            v-for="row in filteredItems"
            :key="row.id"
            class="sup__item"
            :class="{ 'sup__item--new': row.status === 'new' }"
          >
            <div class="sup__item-head">
              <div>
                <strong>{{ row.displayName }}</strong>
                <small>{{ row.email || row.uid }}</small>
                <div class="sup__badges">
                  <span class="sup__badge" :data-cat="row.category">{{
                    tx(`panel.support.category.${row.category}`)
                  }}</span>
                  <span class="sup__badge" :data-status="row.status">{{
                    tx(`panel.support.status.${row.status}`)
                  }}</span>
                </div>
              </div>
              <time>{{ formatWhen(row.createdAtMs) }}</time>
            </div>
            <p class="sup__text">{{ row.text }}</p>
            <p v-if="!canWrite && row.ownerNote" class="sup__text">{{ row.ownerNote }}</p>
            <label v-if="canWrite" class="sup__note-label">
              {{ tx("panel.support.noteLabel") }}
              <textarea
                v-model="row.ownerNote"
                class="sup__note"
                rows="2"
                maxlength="2000"
                :placeholder="tx('panel.support.notePlaceholder')"
                @blur="saveNote(row)"
              />
            </label>
            <div v-if="canWrite" class="sup__actions">
              <button
                v-if="row.status === 'new'"
                type="button"
                class="sup__mark"
                @click="setStatus(row, 'open')"
              >
                {{ tx("panel.support.markOpen") }}
              </button>
              <button
                v-if="row.status !== 'done'"
                type="button"
                class="sup__mark"
                @click="setStatus(row, 'done')"
              >
                {{ tx("panel.support.markDone") }}
              </button>
              <button
                type="button"
                class="sup__del"
                @click="removeTicket(row)"
              >
                <v-icon icon="mdi-delete-outline" size="16" />
                {{ tx("panel.support.delete") }}
              </button>
            </div>
          </li>
        </ul>
      </template>
    </template>
  </div>
</template>

<style scoped>
.sup {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  width: 100%;
  max-width: max(72rem * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 0.5rem 0.25rem 2rem;
  box-sizing: border-box;
}

.sup__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}

.sup__sub {
  margin: 0.35rem 0 0;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.9rem;
  line-height: 1.45;
  max-width: 36rem;
}

.sup__refresh,
.sup__send,
.sup__mark,
.sup__del,
.sup__chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  min-height: 2.25rem;
  padding: 0.4rem 0.85rem;
  border-radius: 0.75rem;
  border: 1px solid var(--panel-border, rgb(15 23 42 / 0.2));
  background: var(--panel-soft, #1a2333);
  color: var(--panel-text, #e8eef7);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 750;
  cursor: pointer;
}

.sup__refresh:disabled,
.sup__send:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.sup__err,
.sup__ok {
  margin: 0;
  padding: 0.75rem 1rem;
  border-radius: 0.75rem;
  font-size: 0.88rem;
  font-weight: 650;
}

.sup__err {
  background: rgba(248, 113, 113, 0.12);
  border: 1px solid rgba(248, 113, 113, 0.35);
  color: color-mix(in oklab, #fecaca var(--ck), #90474a);
}

.sup__ok {
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--panel-accent, #69f0ae) 35%, transparent);
  color: var(--panel-accent, #69f0ae);
}

.sup__form-card {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  width: 100%;
  padding: 1.15rem;
  border-radius: 1rem;
  border: 1px solid rgba(56, 189, 248, 0.28);
  background:
    radial-gradient(120% 90% at 0% 0%, rgba(56, 189, 248, 0.1), transparent 55%),
    var(--panel-card, #0c1220);
}

.sup__tag-block {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.sup__seg,
.sup__filters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.sup__filters {
  margin-bottom: 0.35rem;
}

.sup__chip {
  min-height: 2rem;
  padding: 0.3rem 0.7rem;
  border-radius: 999px;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.76rem;
}

.sup__chip--on {
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 45%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 14%, transparent);
  color: var(--panel-accent, #69f0ae);
}

.sup__label {
  font-size: 0.85rem;
  font-weight: 750;
}

.sup__textarea,
.sup__note {
  width: 100%;
  resize: vertical;
  padding: 0.85rem 1rem;
  border-radius: 0.85rem;
  border: 1px solid var(--panel-border, rgb(15 23 42 / 0.2));
  background: var(--panel-soft, #1a2333);
  color: var(--panel-text, #e8eef7);
  font: inherit;
  font-size: 0.92rem;
  line-height: 1.5;
}

.sup__textarea {
  min-height: 9rem;
}

.sup__textarea:focus,
.sup__note:focus {
  outline: 2px solid color-mix(in srgb, var(--panel-accent, #69f0ae) 45%, transparent);
  outline-offset: 1px;
}

.sup__form-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.sup__count {
  color: var(--panel-muted, #94a3b8);
  font-size: 0.75rem;
  font-weight: 650;
}

.sup__send {
  background: var(--panel-accent, #69f0ae);
  border-color: transparent;
  color: var(--panel-accent-ink, #04120a);
}

.sup__loading,
.sup__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 0.65rem;
  min-height: min(36vh, 18rem);
  padding: 2rem 1.25rem;
  border-radius: 1.15rem;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.14));
  background: var(--panel-card, #0c1220);
  color: var(--panel-muted, #94a3b8);
}

.sup__empty-title {
  margin: 0;
  color: var(--panel-text, #e8eef7);
  font-size: 1.15rem;
  font-weight: 800;
}

.sup__empty-lead {
  margin: 0;
  max-width: 28rem;
  line-height: 1.5;
  font-size: 0.9rem;
}

.sup__filter-empty {
  margin: 0.5rem 0 0;
  padding: 1.25rem;
  border-radius: 0.85rem;
  border: 1px dashed var(--panel-border, rgb(15 23 42 / 0.2));
  color: var(--panel-muted, #94a3b8);
  font-size: 0.9rem;
  font-weight: 650;
  text-align: center;
}

.sup__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.sup__item {
  padding: 1rem 1.1rem;
  border-radius: 1rem;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.14));
  background: var(--panel-card, #0c1220);
}

.sup__item--new {
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 35%, transparent);
}

.sup__item-head {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
  align-items: flex-start;
  flex-wrap: wrap;
}

.sup__item-head strong {
  display: block;
  font-size: 0.95rem;
}

.sup__item-head small,
.sup__item-head time {
  display: block;
  margin-top: 0.15rem;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.75rem;
}

.sup__badges {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.4rem;
}

.sup__badge {
  display: inline-flex;
  padding: 0.15rem 0.5rem;
  border-radius: 999px;
  font-size: 0.68rem;
  font-weight: 800;
  border: 1px solid transparent;
}

.sup__badge[data-cat="steam"] {
  color: color-mix(in oklab, #93c5fd var(--ck), #2b639c);
  border-color: rgba(96, 165, 250, 0.35);
  background: rgba(96, 165, 250, 0.1);
}

.sup__badge[data-cat="psn"] {
  color: color-mix(in oklab, #c4b5fd var(--ck), #64519c);
  border-color: rgba(167, 139, 250, 0.35);
  background: rgba(167, 139, 250, 0.1);
}

.sup__badge[data-cat="score"] {
  color: color-mix(in oklab, #fde68a var(--ck), #715f09);
  border-color: rgba(251, 191, 36, 0.35);
  background: rgba(251, 191, 36, 0.1);
}

.sup__badge[data-cat="account"],
.sup__badge[data-cat="other"] {
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  border-color: rgba(148, 163, 184, 0.3);
  background: rgba(148, 163, 184, 0.08);
}

.sup__badge[data-status="new"] {
  color: var(--panel-accent, #69f0ae);
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 40%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 12%, transparent);
}

.sup__badge[data-status="open"] {
  color: color-mix(in oklab, #93c5fd var(--ck), #2b639c);
  border-color: rgba(96, 165, 250, 0.35);
  background: rgba(96, 165, 250, 0.1);
}

.sup__badge[data-status="done"] {
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  border-color: rgba(148, 163, 184, 0.3);
  background: rgba(148, 163, 184, 0.08);
}

.sup__text {
  margin: 0.75rem 0 0;
  white-space: pre-wrap;
  line-height: 1.55;
  font-size: 0.92rem;
}

.sup__note-label {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  margin-top: 0.85rem;
  font-size: 0.78rem;
  font-weight: 750;
  color: var(--panel-muted, #94a3b8);
}

.sup__note {
  min-height: 3.5rem;
  padding: 0.65rem 0.85rem;
  font-size: 0.85rem;
}

.sup__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin-top: 0.85rem;
}

.sup__mark {
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 14%, transparent);
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 35%, transparent);
  color: var(--panel-accent, #69f0ae);
}

.sup__del {
  margin-left: auto;
  color: color-mix(in oklab, #fca5a5 var(--ck), #984044);
  border-color: rgba(252, 165, 165, 0.35);
  background: rgba(252, 165, 165, 0.08);
}
</style>
