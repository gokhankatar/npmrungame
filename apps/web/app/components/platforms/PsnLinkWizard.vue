<script setup lang="ts">
/** PlayStation bağlama: hesap ayarlarında ve PlayStation sayfasında aynı adımlar */
import { doc, serverTimestamp, updateDoc } from "~/data/docs";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import store from "~/store/store";
import { savePrivateProfile } from "~/utils/auth/privateProfile";
import { desktopApp } from "~/utils/desktop/desktopApp";

withDefaults(defineProps<{ connectText?: string; center?: boolean }>(), { connectText: "", center: false });
const emit = defineEmits<{ linked: [onlineId: string] }>();

const { $auth, $db } = useNuxtApp();
const _store = store();
const { tx } = useAppLocale();
const user = computed(() => _store.user);
const busy = ref(false);
const error = ref("");
const code = ref("");
/** 0 = kapalı, 1 = giriş, 2 = kod al, 3 = yapıştır */
const step = ref(0);

/** playstation.com'daki "Giriş yap" düğmesinin adresi (eski /ac/sign-in/ artık 404) */
const LOGIN_URL =
  "https://web.np.playstation.com/api/session/v1/signin?redirect_uri=https%3A%2F%2Fio.playstation.com%2Fcentral%2Fauth%2Flogin%3FpostSignInURL%3Dhttps%253A%252F%252Fwww.playstation.com%252F%26cancelURL%3Dhttps%253A%252F%252Fwww.playstation.com%252F&smcid=web%3Apdc";
const CODE_URL = "https://ca.account.sony.com/api/v1/ssocookie";

function normalizeCode(raw: string) {
  const t = String(raw || "").trim();
  if (!t) return "";
  try {
    const j = JSON.parse(t);
    if (j?.npsso) return String(j.npsso).trim();
  } catch {
    /* plain token */
  }
  const m = t.match(/"npsso"\s*:\s*"([^"]+)"/i);
  if (m?.[1]) return m[1].trim();
  return t.replace(/^["']|["']$/g, "").trim();
}

function openLogin() {
  window.open(LOGIN_URL, "_blank", "noopener,noreferrer");
  step.value = 2;
}

function openCodePage() {
  window.open(CODE_URL, "_blank", "noopener,noreferrer");
  step.value = 3;
}

/** Masaüstü uygulaması: Sony penceresi açılır, kod kendiliğinden gelir; kopyala-yapıştır yok */
async function connectDesktop() {
  busy.value = true;
  error.value = "";
  const npsso = await desktopApp()!
    .psnLogin()
    .catch(() => null)
    .finally(() => (busy.value = false));
  if (!npsso) return;
  code.value = npsso;
  await connect();
  code.value = "";
}

function start() {
  if (desktopApp()) return void connectDesktop();
  code.value = "";
  step.value = 1;
}

function cancel() {
  step.value = 0;
  code.value = "";
}

async function connect() {
  const uid = user.value?.uid;
  const npsso = normalizeCode(code.value);
  if (!uid || !$db || !npsso) return;

  busy.value = true;
  error.value = "";
  try {
    const res = await $fetch<{
      success: boolean;
      data?: {
        onlineId?: string;
        accountId?: string | null;
        avatarUrl?: string | null;
        isPlus?: boolean;
        trophySummary?: {
          level?: number;
          progress?: number;
          earnedTrophies?: {
            bronze?: number;
            silver?: number;
            gold?: number;
            platinum?: number;
          };
        } | null;
        presence?: {
          gameName?: string | null;
          onlineStatus?: string | null;
        } | null;
        accessToken?: string;
        refreshToken?: string;
        expiresAt?: number;
        refreshTokenExpiresAt?: number;
      };
    }>("/api/psn/link", {
      method: "POST",
      body: { npsso },
      headers: { Authorization: `Bearer ${(await $auth?.currentUser?.getIdToken?.()) || ""}` },
    });

    const d = res?.data;
    if (!d?.onlineId || !d.accessToken) {
      throw new Error(tx("panel.account.psn.linkFail"));
    }

    await updateDoc(doc($db, "registered_users", uid), {
      psnOnlineId: d.onlineId,
      psnAccountId: d.accountId || null,
      psnAvatarUrl: d.avatarUrl
        ? String(d.avatarUrl).replace(/^http:\/\//i, "https://")
        : null,
      psnIsPlus: Boolean(d.isPlus),
      psnTrophyLevel: Number(d.trophySummary?.level || 0),
      psnTrophyProgress: Number(d.trophySummary?.progress || 0),
      psnEarnedTrophies: d.trophySummary?.earnedTrophies || null,
      psnLinkedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const priv = await savePrivateProfile($auth?.currentUser, {
      psnAccessToken: d.accessToken,
      psnRefreshToken: d.refreshToken || null,
      psnTokenExpiresAt: d.expiresAt || null,
      psnRefreshTokenExpiresAt: d.refreshTokenExpiresAt || null,
    });

    _store.setUser({
      ..._store.user,
      psnOnlineId: d.onlineId,
      psnAccountId: d.accountId || null,
      psnAvatarUrl: d.avatarUrl
        ? String(d.avatarUrl).replace(/^http:\/\//i, "https://")
        : null,
      psnIsPlus: Boolean(d.isPlus),
      psnTrophyLevel: Number(d.trophySummary?.level || 0),
      psnTrophyProgress: Number(d.trophySummary?.progress || 0),
      psnEarnedTrophies: d.trophySummary?.earnedTrophies || null,
      ...priv,
    });

    code.value = "";
    step.value = 0;
    emit("linked", d.onlineId);
  } catch (err: any) {
    error.value =
      err?.data?.message || err?.message || tx("panel.account.psn.linkFail");
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="psnw" :class="{ 'psnw--center': center }">
    <div v-if="step === 0" class="psnw__actions">
      <button
        type="button"
        class="psnw__btn psnw__btn--main"
        :disabled="busy"
        @click="start"
      >
        <v-icon icon="mdi-sony-playstation" size="18" />
        {{ busy ? tx("panel.account.psn.linking") : connectText || tx("panel.account.psn.connect") }}
      </button>
    </div>

    <div v-else class="psnw__wizard">
      <p class="psnw__step">
        {{
          tx("panel.account.psn.wizardStep").replace(
            "{n}",
            String(step)
          )
        }}
      </p>

      <template v-if="step === 1">
        <p class="psnw__text">
          {{ tx("panel.account.psn.wiz1Body") }}
        </p>
        <div class="psnw__actions">
          <button
            type="button"
            class="psnw__btn psnw__btn--main"
            @click="openLogin"
          >
            {{ tx("panel.account.psn.wiz1Cta") }}
          </button>
          <button
            type="button"
            class="psnw__btn psnw__btn--ghost"
            @click="step = 2"
          >
            {{ tx("panel.account.psn.alreadyIn") }}
          </button>
          <button
            type="button"
            class="psnw__btn psnw__btn--ghost"
            @click="cancel"
          >
            {{ tx("panel.goals.cancel") }}
          </button>
        </div>
      </template>

      <template v-else-if="step === 2">
        <p class="psnw__text">
          {{ tx("panel.account.psn.wiz2Body") }}
        </p>
        <div class="psnw__actions">
          <button
            type="button"
            class="psnw__btn psnw__btn--main"
            @click="openCodePage"
          >
            {{ tx("panel.account.psn.wiz2Cta") }}
          </button>
          <button
            type="button"
            class="psnw__btn psnw__btn--ghost"
            @click="step = 3"
          >
            {{ tx("panel.account.psn.codeReady") }}
          </button>
          <button
            type="button"
            class="psnw__btn psnw__btn--ghost"
            @click="cancel"
          >
            {{ tx("panel.goals.cancel") }}
          </button>
        </div>
      </template>

      <form
        v-else
        class="psnw__wizard"
        @submit.prevent="connect"
      >
        <p class="psnw__text">
          {{ tx("panel.account.psn.wiz3Body") }}
        </p>
        <label class="psnw__field">
          <span>{{ tx("panel.account.psn.codeLabel") }}</span>
          <textarea
            v-model="code"
            rows="3"
            autocomplete="off"
            spellcheck="false"
            :placeholder="tx('panel.account.psn.codePlaceholder')"
          />
        </label>
        <p class="psnw__text">
          {{ tx("panel.account.psn.privacyNote") }}
        </p>
        <div class="psnw__actions">
          <button
            type="submit"
            class="psnw__btn psnw__btn--main"
            :disabled="
              busy || normalizeCode(code).length < 20
            "
          >
            {{
              busy
                ? tx("panel.account.psn.linking")
                : tx("panel.account.psn.submit")
            }}
          </button>
          <button
            type="button"
            class="psnw__btn psnw__btn--ghost"
            :disabled="busy"
            @click="cancel"
          >
            {{ tx("panel.goals.cancel") }}
          </button>
        </div>
      </form>
    </div>
    <p v-if="error" class="psnw__err" role="alert">{{ error }}</p>
  </div>
</template>

<style scoped>
.psnw,
.psnw__wizard {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.psnw--center {
  width: 100%;
  max-width: 30rem;
  margin-inline: auto;
}

.psnw__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.psnw--center .psnw__actions {
  justify-content: center;
}

.psnw__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  min-height: 2.45rem;
  padding: 0.5rem 1.05rem;
  border-radius: 999px;
  border: 1px solid transparent;
  font: inherit;
  font-size: 0.85rem;
  font-weight: 700;
  cursor: pointer;
  transition:
    transform 0.15s ease,
    background 0.15s ease;
}

.psnw__btn:hover:not(:disabled) {
  transform: translateY(-1px);
}

.psnw__btn:disabled {
  opacity: 0.65;
  cursor: wait;
}

.psnw__btn--main {
  background: #0070d1;
  border-color: rgb(var(--ink) / 0.2);
  color: #fff;
}

.psnw__btn--main:hover:not(:disabled) {
  background: #005bab;
}

.psnw__btn--ghost {
  background: transparent;
  border-color: var(--panel-border, rgb(255 255 255 / 0.14));
  color: var(--panel-muted, #cbd5e1);
}

.psnw__step {
  margin: 0;
  color: color-mix(in oklab, #7ec8ff var(--ck), #07669b);
  font-size: 0.75rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.psnw__text {
  margin: 0;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.82rem;
  line-height: 1.5;
}

.psnw__field {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  text-align: left;
  font-size: 0.78rem;
  font-weight: 650;
}

.psnw__field textarea {
  width: 100%;
  min-height: 4.5rem;
  resize: vertical;
  padding: 0.65rem 0.75rem;
  border-radius: 0.7rem;
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.14));
  background: var(--panel-soft, rgb(0 0 0 / 0.28));
  color: inherit;
  font: inherit;
  font-size: 0.85rem;
  line-height: 1.4;
}

.psnw__err {
  margin: 0;
  color: color-mix(in oklab, #f87171 var(--ck), #ac2530);
  font-size: 0.82rem;
  font-weight: 600;
}
</style>
