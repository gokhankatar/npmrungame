<script setup lang="ts">
import {
  addDoc,
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  setDoc,
  deleteDoc,
  doc,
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
  normalizeSuggestionKind,
  normalizeSuggestionPriority,
  SUGGESTION_KINDS,
  SUGGESTION_PRIORITIES,
  type SuggestionKind,
  type SuggestionPriority,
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
const isOwner = computed(() => isChannelOwner(_store.user?.uid) || roleCaps.can("suggestions.read"));
/** Cevaplama ve okundu işareti: owner ya da "Önerileri işaretler" açık rol */
const canWrite = computed(() => roleCaps.can("suggestions.write"));

useSeoMeta({
  title: () =>
    `${
      isOwner.value
        ? tx("panel.suggestions.inboxTitle")
        : tx("panel.suggestions.formTitle")
    } | npmrungame`,
  robots: "noindex, nofollow",
});

type SuggestionRow = {
  id: string;
  uid: string;
  displayName: string;
  email: string;
  text: string;
  kind: SuggestionKind;
  priority: SuggestionPriority;
  status: "new" | "read";
  createdAtMs: number | null;
  /** Kanal sahibinin cevabı (kullanıcıya bildirim olarak gider) */
  reply: string | null;
  replyText: string | null;
};

/** Hazır cevaplar — seçilen metin öneriyi gönderene bildirim olarak gider */
const REPLIES = [
  { key: "applied", icon: "mdi-check-decagram", label: "Uygulandı", text: "Önerini uyguladık! 🎉 Katkın için çok teşekkürler." },
  { key: "planned", icon: "mdi-rocket-launch-outline", label: "Planladık", text: "Önerini yol haritamıza ekledik, yakında geliyor 🚀 Teşekkürler!" },
  { key: "fixed", icon: "mdi-bug-check-outline", label: "Hata düzeltildi", text: "Bildirdiğin hatayı düzelttik ✅ Haber verdiğin için teşekkürler!" },
  { key: "reviewing", icon: "mdi-eye-outline", label: "İnceliyoruz", text: "Önerini aldık, inceliyoruz 👀 Teşekkürler!" },
  { key: "declined", icon: "mdi-hand-heart-outline", label: "Şimdilik değil", text: "Önerin için teşekkürler 🙏 Şimdilik plana almıyoruz ama aklımızda." },
] as const;
const replyBusy = ref<string | null>(null);
const customReply = reactive<Record<string, string>>({});
const customOpen = reactive<Record<string, boolean>>({});

async function sendReply(row: SuggestionRow, key: string, text: string) {
  const me = _store.user?.uid;
  const body = text.trim().slice(0, 300);
  if (!$db || !me || !row.uid || !body || replyBusy.value || !canWrite.value) return;
  replyBusy.value = row.id;
  try {
    await updateDoc(doc($db, "dev_suggestions", row.id), {
      status: "read",
      reply: key,
      replyText: body,
      repliedAt: serverTimestamp(),
    });
    await setDoc(doc($db, "registered_users", row.uid, "notifications", `sugg_${row.id}`), {
      type: "suggestion_reply",
      fromUid: me,
      fromName: "npmrungame",
      fromPhoto: "/pwa/icon-192.png",
      message: body,
      snippet: row.text.slice(0, 90),
      read: false,
      createdAtMs: Date.now(),
    });
    row.status = "read";
    row.reply = key;
    row.replyText = body;
    customOpen[row.id] = false;
    okMsg.value = tt(`{0} kişisine bildirim gönderildi.`, [row.displayName]);
  } catch (e: any) {
    errorMsg.value = e?.message || tt("Cevap gönderilemedi.");
  } finally {
    replyBusy.value = null;
  }
}

const loading = ref(true);
const saving = ref(false);
const errorMsg = ref("");
const okMsg = ref("");
const draft = ref("");
const draftKind = ref<SuggestionKind>("idea");
const draftPriority = ref<SuggestionPriority>("medium");
const items = ref<SuggestionRow[]>([]);
const filterKind = ref<"all" | SuggestionKind>("all");

const KIND_ICON: Record<string, string> = {
  all: "mdi-view-grid-outline",
  bug: "mdi-bug-outline",
  idea: "mdi-lightbulb-on-outline",
};
const PRIORITY_ICON: Record<string, string> = {
  high: "mdi-chevron-double-up",
  medium: "mdi-equal",
  low: "mdi-chevron-down",
};
const kindCount = (k: string) =>
  k === "all" ? items.value.length : items.value.filter((r) => r.kind === k).length;

const filteredItems = computed(() => {
  if (filterKind.value === "all") return items.value;
  return items.value.filter((r) => r.kind === filterKind.value);
});

async function loadInbox() {
  if (!$db || !isOwner.value) return;
  loading.value = true;
  errorMsg.value = "";
  try {
    const snap = await getDocs(
      query(
        collection($db, "dev_suggestions"),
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
        kind: normalizeSuggestionKind(data.kind),
        priority: normalizeSuggestionPriority(data.priority),
        status: data.status === "read" ? "read" : "new",
        createdAtMs: typeof createdAtMs === "number" ? createdAtMs : null,
        reply: data.reply ? String(data.reply) : null,
        replyText: data.replyText ? String(data.replyText) : null,
      };
    });
  } catch (e: any) {
    errorMsg.value =
      e?.message ||
      tt("Öneriler alınamadı.");
    items.value = [];
  } finally {
    loading.value = false;
  }
}

async function submitSuggestion() {
  const text = draft.value.trim();
  if (!text || !$db || !_store.user?.uid) return;
  if (text.length < 8) {
    errorMsg.value = tx("panel.suggestions.tooShort");
    return;
  }
  saving.value = true;
  errorMsg.value = "";
  okMsg.value = "";
  try {
    await addDoc(collection($db, "dev_suggestions"), {
      uid: _store.user.uid,
      displayName: displayName.value,
      email: String(_store.user.email || ""),
      text,
      kind: draftKind.value,
      priority: draftPriority.value,
      status: "new",
      createdAt: serverTimestamp(),
    });
    draft.value = "";
    draftKind.value = "idea";
    draftPriority.value = "medium";
    okMsg.value = tx("panel.suggestions.sent");
    void refreshMyBadges();
  } catch (e: any) {
    errorMsg.value = e?.message || tt("Öneri gönderilemedi.");
  } finally {
    saving.value = false;
  }
}

/** Silme yalnızca site sahibinde (api de aynı kuralı uygular); ilk tık onay ister */
const canDelete = computed(() => isChannelOwner(_store.user?.uid));
const confirmDelete = ref<string | null>(null);
const deleteBusy = ref<string | null>(null);
async function deleteSuggestion(row: SuggestionRow) {
  if (!$db || !canDelete.value || deleteBusy.value) return;
  if (confirmDelete.value !== row.id) {
    confirmDelete.value = row.id;
    return;
  }
  deleteBusy.value = row.id;
  try {
    await deleteDoc(doc($db, "dev_suggestions", row.id));
    if (row.uid) {
      await deleteDoc(doc($db, "registered_users", row.uid, "notifications", `sugg_${row.id}`)).catch(() => {});
    }
    items.value = items.value.filter((r) => r.id !== row.id);
  } catch {
    /* ignore */
  } finally {
    deleteBusy.value = null;
    confirmDelete.value = null;
  }
}

async function markRead(row: SuggestionRow) {
  if (!$db || row.status === "read" || !canWrite.value) return;
  try {
    await updateDoc(doc($db, "dev_suggestions", row.id), {
      status: "read",
      readAt: serverTimestamp(),
    });
    row.status = "read";
  } catch {
    /* ignore */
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
  <div class="sug">
    <header class="sug__head">
      <div>
        <PanelPageTitle
          :text="
            isOwner
              ? tx('panel.suggestions.inboxTitle')
              : tx('panel.suggestions.formTitle')
          "
        />
        <p class="sug__sub">
          {{
            isOwner
              ? tx("panel.suggestions.inboxLead")
              : tx("panel.suggestions.formLead")
          }}
        </p>
      </div>
      <button
        v-if="isOwner"
        type="button"
        class="sug__refresh"
        :disabled="loading"
        @click="loadInbox"
      >
        <v-icon icon="mdi-refresh" size="18" />
        {{ tx("panel.suggestions.refresh") }}
      </button>
    </header>

    <p v-if="errorMsg" class="sug__err">{{ errorMsg }}</p>
    <p v-if="okMsg" class="sug__ok">{{ okMsg }}</p>

    <AppRatingCard />

    <!-- Üye formu -->
    <section v-if="!isOwner" class="sug__form-card">
      <div class="sug__tags">
        <div class="sug__tag-block">
          <span class="sug__label">{{ tx("panel.suggestions.kindLabel") }}</span>
          <div class="sug__seg">
            <button
              v-for="k in SUGGESTION_KINDS"
              :key="k"
              type="button"
              class="sug__chip"
              :data-kind="k"
              :class="{ 'sug__chip--on': draftKind === k }"
              @click="draftKind = k"
            >
              <v-icon :icon="KIND_ICON[k]" size="15" />
              {{ tx(`panel.suggestions.kind.${k}`) }}
            </button>
          </div>
        </div>
        <div class="sug__tag-block">
          <span class="sug__label">{{
            tx("panel.suggestions.priorityLabel")
          }}</span>
          <div class="sug__seg">
            <button
              v-for="p in SUGGESTION_PRIORITIES"
              :key="p"
              type="button"
              class="sug__chip"
              :data-priority="p"
              :class="{ 'sug__chip--on': draftPriority === p }"
              @click="draftPriority = p"
            >
              <v-icon :icon="PRIORITY_ICON[p]" size="15" />
              {{ tx(`panel.suggestions.priority.${p}`) }}
            </button>
          </div>
        </div>
      </div>
      <label class="sug__label" for="sug-text">{{
        tx("panel.suggestions.textareaLabel")
      }}</label>
      <textarea
        id="sug-text"
        v-model="draft"
        class="sug__textarea"
        rows="7"
        maxlength="4000"
        :placeholder="tx('panel.suggestions.placeholder')"
      />
      <div class="sug__form-foot">
        <span class="sug__count">{{ draft.trim().length }} / 4000</span>
        <button
          type="button"
          class="sug__send"
          :disabled="saving || draft.trim().length < 8"
          @click="submitSuggestion"
        >
          <v-progress-circular
            v-if="saving"
            indeterminate
            size="16"
            width="2"
            color="#04120a"
          />
          <v-icon v-else icon="mdi-send" size="16" />
          {{ tx("panel.suggestions.send") }}
        </button>
      </div>
    </section>

    <!-- Owner inbox -->
    <template v-if="isOwner">
      <div v-if="loading" class="sug__loading">
        <v-progress-circular
          indeterminate
          color="success"
          size="32"
          width="3"
        />
        <span>{{ tx("panel.suggestions.loading") }}</span>
      </div>
      <div v-else-if="!items.length" class="sug__empty" role="status">
        <div class="sug__empty-art" aria-hidden="true">
          <svg
            class="sug__empty-svg"
            viewBox="0 0 280 160"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <ellipse cx="140" cy="142" rx="78" ry="8" fill="currentColor" opacity="0.08" />
            <path
              d="M48 118c18-22 38-34 62-34 12 0 22 4 30 10"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              opacity="0.22"
            />
            <path
              d="M210 108c12 8 22 22 28 34"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              opacity="0.18"
            />
            <path
              d="M38 98c6-14 4-24-2-32M36 78l-8-4m10 2l2-9"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              opacity="0.28"
            />
            <path
              d="M236 86c8-10 6-20 0-28M236 70l8-3m-8 5l-1-8"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              opacity="0.28"
            />
            <rect
              x="92"
              y="48"
              width="96"
              height="72"
              rx="14"
              fill="currentColor"
              fill-opacity="0.06"
              stroke="currentColor"
              stroke-width="2"
              stroke-opacity="0.35"
            />
            <path
              d="M92 68h96"
              stroke="currentColor"
              stroke-width="2"
              opacity="0.28"
            />
            <path
              d="M110 48v20l30 14 30-14V48"
              stroke="currentColor"
              stroke-width="2.2"
              stroke-linejoin="round"
              opacity="0.55"
            />
            <circle cx="140" cy="92" r="14" fill="currentColor" opacity="0.1" />
            <path
              d="M140 82v8m0 4.5v.5m-6-6.5a6 6 0 1 1 12 0c0 2.2-1.2 3.4-3 4.6-.9.6-1.5 1.4-1.5 2.4"
              stroke="var(--panel-accent, #69f0ae)"
              stroke-width="2.4"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
            <circle
              cx="198"
              cy="42"
              r="3"
              fill="var(--panel-accent, #69f0ae)"
              opacity="0.7"
            />
            <circle cx="78" cy="56" r="2.2" fill="currentColor" opacity="0.35" />
            <circle
              cx="214"
              cy="74"
              r="2"
              fill="var(--panel-accent, #69f0ae)"
              opacity="0.45"
            />
          </svg>
        </div>
        <h2 class="sug__empty-title">
          {{ tx("panel.suggestions.emptyTitle") }}
        </h2>
        <p class="sug__empty-lead">
          {{ tx("panel.suggestions.emptyLead") }}
        </p>
        <button
          type="button"
          class="sug__empty-btn"
          :disabled="loading"
          @click="loadInbox"
        >
          <v-icon icon="mdi-refresh" size="16" />
          {{ tx("panel.suggestions.refresh") }}
        </button>
      </div>
      <template v-else>
        <div class="sug__filters">
          <button
            type="button"
            class="sug__chip"
            :class="{ 'sug__chip--on': filterKind === 'all' }"
            @click="filterKind = 'all'"
          >
            <v-icon :icon="KIND_ICON.all" size="15" />
            {{ tx("panel.suggestions.filterAll") }}
            <span class="sug__chip-n">{{ kindCount("all") }}</span>
          </button>
          <button
            v-for="k in SUGGESTION_KINDS"
            :key="k"
            type="button"
            class="sug__chip"
            :data-kind="k"
            :class="{ 'sug__chip--on': filterKind === k }"
            @click="filterKind = k"
          >
            <v-icon :icon="KIND_ICON[k]" size="15" />
            {{ tx(`panel.suggestions.kind.${k}`) }}
            <span class="sug__chip-n">{{ kindCount(k) }}</span>
          </button>
        </div>
        <p v-if="!filteredItems.length" class="sug__filter-empty">
          {{ tx("panel.suggestions.filterEmpty") }}
        </p>
        <ul v-else class="sug__list">
          <li
            v-for="row in filteredItems"
            :key="row.id"
            class="sug__item"
            :data-kind="row.kind"
            :class="{ 'sug__item--new': row.status === 'new' }"
          >
            <div class="sug__item-head">
              <div>
                <strong>{{ row.displayName }}</strong>
                <small>{{ row.email || row.uid }}</small>
                <div class="sug__badges">
                  <span class="sug__badge" :data-kind="row.kind">
                    <v-icon :icon="KIND_ICON[row.kind]" size="13" />
                    {{ tx(`panel.suggestions.kind.${row.kind}`) }}
                  </span>
                  <span class="sug__badge" :data-priority="row.priority">
                    <v-icon :icon="PRIORITY_ICON[row.priority]" size="13" />
                    {{ tx(`panel.suggestions.priority.${row.priority}`) }}
                  </span>
                </div>
              </div>
              <div class="sug__item-meta">
                <span class="sug__status" :data-status="row.status">
                  {{
                    row.status === "new"
                      ? tx("panel.suggestions.statusNew")
                      : tx("panel.suggestions.statusRead")
                  }}
                </span>
                <time>{{ formatWhen(row.createdAtMs) }}</time>
                <button
                  v-if="canDelete"
                  type="button"
                  class="sug__del"
                  :class="{ 'sug__del--confirm': confirmDelete === row.id }"
                  :disabled="deleteBusy === row.id"
                  :title="tt('Öneriyi sil')"
                  @click="deleteSuggestion(row)"
                  @blur="confirmDelete === row.id && (confirmDelete = null)"
                >
                  <v-icon icon="mdi-trash-can-outline" size="15" />
                  <span v-if="confirmDelete === row.id">{{ tt("Silinsin mi?") }}</span>
                </button>
              </div>
            </div>
            <p class="sug__text">{{ row.text }}</p>

            <p v-if="row.replyText" class="sug__replied">
              <v-icon icon="mdi-reply" size="15" />
              <span><b>{{ tt("Cevabın:") }}</b> {{ row.replyText }}</span>
            </p>

            <div v-if="row.uid && canWrite" class="sug__reply">
              <span class="sug__reply-h">{{ row.replyText ? "Yeniden cevapla:" : tt("Hazır cevap gönder:") }}</span>
              <button
                v-for="r in REPLIES"
                :key="r.key"
                type="button"
                class="sug__rbtn"
                :data-k="r.key"
                :class="{ 'sug__rbtn--on': row.reply === r.key }"
                :disabled="replyBusy === row.id"
                :title="r.text"
                @click="sendReply(row, r.key, r.text)"
              >
                <v-icon :icon="r.icon" size="15" />
                {{ r.label }}
              </button>
              <button type="button" class="sug__rbtn" @click="customOpen[row.id] = !customOpen[row.id]">
                <v-icon icon="mdi-pencil-outline" size="15" />
                {{ tt("Kendi cevabım") }}
              </button>
              <form v-if="customOpen[row.id]" class="sug__custom" @submit.prevent="sendReply(row, 'custom', customReply[row.id] || '')">
                <input
                  v-model="customReply[row.id]"
                  type="text"
                  maxlength="300"
                  :placeholder="tt('Kısa bir cevap yaz… (bildirim olarak gider)')"
                />
                <button type="submit" class="sug__rbtn sug__rbtn--send" :disabled="!customReply[row.id]?.trim() || replyBusy === row.id">
                  <v-icon icon="mdi-send" size="15" />
                  {{ tt("Gönder") }}
                </button>
              </form>
            </div>

            <button
              v-if="row.status === 'new' && canWrite"
              type="button"
              class="sug__mark"
              @click="markRead(row)"
            >
              {{ tx("panel.suggestions.markRead") }}
            </button>
          </li>
        </ul>
      </template>
    </template>
  </div>
</template>

<style scoped>
.sug {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  width: 100%;
  max-width: max(72rem * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 0.5rem 0.25rem 2rem;
  box-sizing: border-box;
}

.sug__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1.15rem;
}

.sug__sub {
  margin: 0.4rem 0 0;
  max-width: 40rem;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.9rem;
  line-height: 1.45;
}

.sug__refresh,
.sug__send,
.sug__mark {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 2.35rem;
  padding: 0.4rem 0.85rem;
  border-radius: 0.75rem;
  border: 1px solid color-mix(in srgb, var(--panel-accent, #69f0ae) 40%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 12%, transparent);
  color: var(--panel-accent, #69f0ae);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 750;
  cursor: pointer;
}

.sug__refresh:disabled,
.sug__send:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.sug__err {
  margin: 0 0 0.85rem;
  color: color-mix(in oklab, #fca5a5 var(--ck), #984044);
  font-weight: 650;
}

.sug__ok {
  margin: 0 0 0.85rem;
  color: var(--panel-accent, #69f0ae);
  font-weight: 700;
}

.sug__form-card {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  padding: 1.15rem;
  border-radius: 1rem;
  border: 1px solid rgba(251, 191, 36, 0.28);
  background:
    radial-gradient(120% 90% at 0% 0%, rgba(251, 191, 36, 0.1), transparent 55%),
    var(--panel-card, #0c1220);
}

.sug__tags {
  display: grid;
  gap: 0.75rem;
}

@media (min-width: 640px) {
  .sug__tags {
    grid-template-columns: 1fr 1fr;
  }
}

.sug__tag-block {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.sug__seg,
.sug__filters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.sug__filters {
  margin-bottom: 0.85rem;
}

.sug__filter-empty {
  margin: 0.5rem 0 0;
  padding: 1.25rem;
  border-radius: 0.85rem;
  border: 1px dashed var(--panel-border, rgb(15 23 42 / 0.2));
  color: var(--panel-muted, #94a3b8);
  font-size: 0.9rem;
  font-weight: 650;
  text-align: center;
}

.sug__chip {
  --cc: var(--panel-accent, #69f0ae);
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 2rem;
  padding: 0.3rem 0.7rem;
  border-radius: 999px;
  border: 1px solid var(--panel-border, rgb(15 23 42 / 0.2));
  background: var(--panel-soft, #1a2333);
  color: var(--panel-muted, #94a3b8);
  font: inherit;
  font-size: 0.76rem;
  font-weight: 750;
  cursor: pointer;
}

.sug__chip[data-kind="bug"] { --cc: #f87171; }
.sug__chip[data-kind="idea"] { --cc: #fbbf24; }
.sug__chip[data-priority="high"] { --cc: #fb7185; }
.sug__chip[data-priority="medium"] { --cc: #60a5fa; }
.sug__chip[data-priority="low"] { --cc: #94a3b8; }

.sug__chip .v-icon {
  color: color-mix(in oklab, var(--cc) var(--tk), #0b1220);
  opacity: 0.85;
}

.sug__chip:hover {
  border-color: color-mix(in srgb, var(--cc) 35%, transparent);
}

.sug__chip--on {
  border-color: color-mix(in srgb, var(--cc) 50%, transparent);
  background: color-mix(in srgb, var(--cc) 15%, transparent);
  color: color-mix(in oklab, var(--cc) var(--tk), #0b1220);
}

.sug__chip--on .v-icon {
  opacity: 1;
}

.sug__chip-n {
  min-width: 1.2rem;
  padding: 0 0.35rem;
  border-radius: 999px;
  font-size: 0.66rem;
  font-weight: 850;
  text-align: center;
  background: rgb(var(--shade) / calc(0.25 * var(--sh)));
}

.sug__item[data-kind="bug"] {
  border-left: 3px solid rgba(248, 113, 113, 0.65);
}

.sug__item[data-kind="idea"] {
  border-left: 3px solid rgba(251, 191, 36, 0.65);
}

.sug__badges {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.4rem;
}

.sug__badge {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.15rem 0.5rem;
  border-radius: 999px;
  font-size: 0.68rem;
  font-weight: 800;
  letter-spacing: 0.02em;
  border: 1px solid transparent;
}

.sug__badge[data-kind="bug"] {
  color: color-mix(in oklab, #fca5a5 var(--ck), #984044);
  border-color: rgba(252, 165, 165, 0.35);
  background: rgba(252, 165, 165, 0.1);
}

.sug__badge[data-kind="idea"] {
  color: color-mix(in oklab, #fde68a var(--ck), #715f09);
  border-color: rgba(251, 191, 36, 0.35);
  background: rgba(251, 191, 36, 0.1);
}

.sug__badge[data-priority="high"] {
  color: color-mix(in oklab, #fda4af var(--ck), #983e4e);
  border-color: rgba(251, 113, 133, 0.4);
  background: rgba(251, 113, 133, 0.12);
}

.sug__badge[data-priority="medium"] {
  color: color-mix(in oklab, #93c5fd var(--ck), #2b639c);
  border-color: rgba(96, 165, 250, 0.35);
  background: rgba(96, 165, 250, 0.1);
}

.sug__badge[data-priority="low"] {
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  border-color: rgba(148, 163, 184, 0.3);
  background: rgba(148, 163, 184, 0.08);
}

.sug__label {
  font-size: 0.85rem;
  font-weight: 750;
}

.sug__textarea {
  width: 100%;
  resize: vertical;
  min-height: 9rem;
  padding: 0.85rem 1rem;
  border-radius: 0.85rem;
  border: 1px solid var(--panel-border, rgb(15 23 42 / 0.2));
  background: var(--panel-soft, #1a2333);
  color: var(--panel-text, #e8eef7);
  font: inherit;
  font-size: 0.92rem;
  line-height: 1.5;
}

.sug__textarea:focus {
  outline: 2px solid color-mix(in srgb, var(--panel-accent, #69f0ae) 45%, transparent);
  outline-offset: 1px;
}

.sug__form-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.sug__count {
  color: var(--panel-muted, #94a3b8);
  font-size: 0.75rem;
  font-weight: 650;
}

.sug__send {
  background: var(--panel-accent, #69f0ae);
  border-color: transparent;
  color: var(--panel-accent-ink, #04120a);
}

.sug__loading {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-height: 8rem;
  color: var(--panel-muted, #94a3b8);
  font-weight: 650;
}

.sug__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 0.65rem;
  min-height: min(52vh, 28rem);
  margin-top: 0.35rem;
  padding: 2.25rem 1.5rem 2.5rem;
  border-radius: 1.15rem;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.14));
  background:
    radial-gradient(
      70% 55% at 50% 18%,
      color-mix(in srgb, var(--panel-accent, #69f0ae) 10%, transparent),
      transparent 70%
    ),
    var(--panel-card, #0c1220);
  color: var(--panel-muted, #94a3b8);
}

.sug__empty-art {
  display: grid;
  place-items: center;
  width: min(100%, 18rem);
  margin-bottom: 0.35rem;
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
}

.sug__empty-svg {
  width: 100%;
  height: auto;
  max-width: 17.5rem;
}

.sug__empty-title {
  margin: 0;
  font-family: "Montserrat", ui-sans-serif, system-ui, sans-serif;
  font-size: clamp(1.35rem, 3.2vw, 1.75rem);
  font-weight: 800;
  letter-spacing: -0.03em;
  color: var(--panel-text, #e8eef7);
}

.sug__empty-lead {
  margin: 0;
  max-width: 26rem;
  font-size: 0.92rem;
  line-height: 1.55;
  font-weight: 550;
  color: var(--panel-muted, #8b949e);
}

.sug__empty-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  margin-top: 0.55rem;
  min-height: 2.25rem;
  padding: 0.4rem 0.9rem;
  border-radius: 0.75rem;
  border: 1px solid color-mix(in srgb, var(--panel-accent, #69f0ae) 38%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 10%, transparent);
  color: var(--panel-accent, #69f0ae);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 750;
  cursor: pointer;
}

.sug__empty-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.sug__empty-btn:hover:not(:disabled) {
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 18%, transparent);
}

.sug__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.75rem;
}

.sug__item {
  padding: 1rem 1.1rem;
  border-radius: 1rem;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.14));
  background: var(--panel-card, #0c1220);
}

.sug__item--new {
  border-color: rgba(251, 191, 36, 0.35);
  background:
    radial-gradient(100% 80% at 0% 0%, rgba(251, 191, 36, 0.08), transparent 50%),
    var(--panel-card, #0c1220);
}

.sug__item-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.65rem;
}

.sug__item-head strong {
  display: block;
  font-size: 0.95rem;
}

.sug__item-head small {
  color: var(--panel-muted, #94a3b8);
  font-size: 0.78rem;
}

.sug__item-meta {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.25rem;
}

.sug__item-meta time {
  color: var(--panel-muted, #94a3b8);
  font-size: 0.75rem;
}

.sug__status {
  padding: 0.12rem 0.45rem;
  border-radius: 999px;
  font-size: 0.65rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.sug__status[data-status="new"] {
  background: rgba(251, 191, 36, 0.16);
  color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01);
}

.sug__status[data-status="read"] {
  background: rgba(148, 163, 184, 0.14);
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}

.sug__text {
  margin: 0.75rem 0 0;
  white-space: pre-wrap;
  line-height: 1.5;
  font-size: 0.92rem;
}

.sug__mark {
  margin-top: 0.85rem;
}

.sug__del {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  min-height: 1.9rem;
  padding: 0.2rem 0.5rem;
  border-radius: 0.6rem;
  border: 1px solid transparent;
  background: transparent;
  color: color-mix(in srgb, currentColor 55%, transparent);
  font: inherit;
  font-size: 0.75rem;
  font-weight: 750;
  cursor: pointer;
  transition: color 0.15s, background 0.15s, border-color 0.15s;
}

.sug__del:hover,
.sug__del--confirm {
  color: #f87171;
  border-color: rgb(248 113 113 / 0.4);
  background: rgb(248 113 113 / 0.1);
}

.sug__replied {
  display: flex;
  gap: 0.4rem;
  align-items: flex-start;
  margin: 0.6rem 0 0;
  padding: 0.55rem 0.75rem;
  border-radius: 0.8rem;
  background: color-mix(in srgb, rgb(52 211 153 / 0.08) var(--gk), rgb(37 99 235 / 0.08));
  border: 1px solid color-mix(in srgb, rgb(52 211 153 / 0.25) var(--gk), rgb(37 99 235 / 0.25));
  font-size: 0.85rem;
  color: color-mix(in oklab, #a7f3d0 var(--gk), var(--gt));
}
.sug__reply {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
  margin-top: 0.7rem;
}
.sug__reply-h {
  font-size: 0.75rem;
  font-weight: 800;
  color: var(--panel-muted, #94a3b8);
  margin-right: 0.2rem;
}
.sug__rbtn {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.32rem 0.7rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--panel-text, #e8eef7) 14%, transparent);
  background: color-mix(in srgb, var(--panel-text, #e8eef7) 4%, transparent);
  color: var(--panel-text, #e8eef7);
  font-size: 0.78rem;
  font-weight: 750;
  cursor: pointer;
  transition: all 0.15s ease;
}
.sug__rbtn:hover:not(:disabled) {
  border-color: color-mix(in srgb, rgb(52 211 153 / 0.5) var(--gk), rgb(37 99 235 / 0.5));
  background: color-mix(in srgb, rgb(52 211 153 / 0.1) var(--gk), rgb(37 99 235 / 0.1));
}
.sug__rbtn:disabled {
  opacity: 0.5;
  cursor: default;
}
.sug__rbtn--on {
  border-color: color-mix(in srgb, rgb(52 211 153 / 0.6) var(--gk), rgb(37 99 235 / 0.6));
  background: color-mix(in srgb, rgb(52 211 153 / 0.16) var(--gk), rgb(37 99 235 / 0.16));
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
}
.sug__rbtn[data-k="declined"]:hover:not(:disabled) {
  border-color: rgb(248 113 113 / 0.5);
  background: rgb(248 113 113 / 0.1);
}
.sug__custom {
  display: flex;
  gap: 0.4rem;
  width: 100%;
  margin-top: 0.3rem;
}
.sug__custom input {
  flex: 1;
  min-width: 0;
  padding: 0.45rem 0.75rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--panel-text, #e8eef7) 16%, transparent);
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 0.85rem;
}
.sug__rbtn--send {
  background: linear-gradient(135deg, color-mix(in srgb, #10b981 var(--gk), var(--gb)), #0ea5e9);
  border-color: transparent;
  color: #fff;
}
</style>
