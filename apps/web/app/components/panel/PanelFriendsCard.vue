<script setup lang="ts">
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useFriendInbox } from "~/composables/social/useFriendInbox";

const { tx } = useAppLocale();
const { friends, incomingRequests, loading, refresh } = useFriendInbox();

const preview = computed(() => friends.value.slice(0, 6));
const countLabel = computed(() =>
  tx("panel.friends.cardLead").replace("{n}", String(friends.value.length))
);

onMounted(() => {
  void refresh();
});
</script>

<template>
  <section class="pfc" aria-labelledby="pfc-title">
    <div class="pfc__head">
      <div>
        <h2 id="pfc-title" class="pfc__title">
          <v-icon icon="mdi-account-group-outline" size="20" />
          {{ tx("panel.friends.cardTitle") }}
        </h2>
        <p class="pfc__lead">
          <template v-if="loading && !friends.length">…</template>
          <template v-else>{{ countLabel }}</template>
          <span v-if="incomingRequests.length" class="pfc__req">
            · {{ incomingRequests.length }} {{ tt("istek") }}
          </span>
        </p>
      </div>
      <NuxtLink to="/dashboard/friends" class="pfc__more">
        {{ tx("panel.friends.cardMore") }}
        <v-icon icon="mdi-chevron-right" size="18" />
      </NuxtLink>
    </div>

    <div v-if="preview.length" class="pfc__row">
      <div
        v-for="f in preview"
        :key="f.otherUid"
        class="pfc__chip"
        :title="f.otherName"
      >
        <img
          v-if="f.otherPhoto"
          :src="f.otherPhoto"
          alt=""
          class="pfc__av"
        />
        <span v-else class="pfc__av pfc__av--fb">{{
          f.otherName.slice(0, 1)
        }}</span>
        <span class="pfc__name">{{ f.otherName }}</span>
      </div>
      <span v-if="friends.length > preview.length" class="pfc__more-n">
        +{{ friends.length - preview.length }}
      </span>
    </div>
    <div v-else class="pfc__empty">
      <p>{{ tx("panel.friends.cardEmpty") }}</p>
      <NuxtLink to="/kesfet" class="pfc__cta">
        <v-icon icon="mdi-compass-outline" size="15" />
        {{ tx("panel.friends.toDiscover") }}
      </NuxtLink>
    </div>
  </section>
</template>

<style scoped>
.pfc {
  margin: 1.15rem 0;
  padding: 1rem 1.1rem 1.05rem;
  border-radius: 1.1rem;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.14));
  background:
    radial-gradient(
      90% 80% at 0% 0%,
      color-mix(in srgb, var(--panel-accent, #69f0ae) 10%, transparent),
      transparent 55%
    ),
    var(--panel-card, #0c1220);
  box-shadow: var(--panel-card-shadow, none);
}

.pfc__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.pfc__title {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  margin: 0;
  font-size: 1.02rem;
  font-weight: 850;
  letter-spacing: -0.02em;
  color: var(--panel-text, #e8eef7);
}

.pfc__lead {
  margin: 0.3rem 0 0;
  font-size: 0.8rem;
  font-weight: 650;
  color: var(--panel-muted, #94a3b8);
}

.pfc__req {
  color: var(--panel-accent, #69f0ae);
  font-weight: 750;
}

.pfc__more {
  display: inline-flex;
  align-items: center;
  gap: 0.15rem;
  color: var(--panel-accent, #69f0ae);
  text-decoration: none;
  font-size: 0.8rem;
  font-weight: 750;
}

.pfc__row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.85rem;
  align-items: center;
}

.pfc__chip {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  max-width: 10rem;
  padding: 0.28rem 0.55rem 0.28rem 0.28rem;
  border-radius: 999px;
  border: 1px solid var(--panel-border, rgb(15 23 42 / 0.12));
  background: var(--panel-soft, #1a2333);
}

.pfc__av {
  width: 1.65rem;
  height: 1.65rem;
  border-radius: 999px;
  object-fit: cover;
  flex-shrink: 0;
}

.pfc__av--fb {
  display: grid;
  place-items: center;
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 16%, transparent);
  color: var(--panel-accent, #69f0ae);
  font-size: 0.68rem;
  font-weight: 850;
  text-transform: uppercase;
}

.pfc__name {
  font-size: 0.75rem;
  font-weight: 750;
  color: var(--panel-text, #e8eef7);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pfc__more-n {
  font-size: 0.78rem;
  font-weight: 800;
  color: var(--panel-muted, #94a3b8);
}

.pfc__empty {
  margin-top: 0.75rem;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.65rem 1rem;
}

.pfc__empty p {
  margin: 0;
  font-size: 0.84rem;
  color: var(--panel-muted, #94a3b8);
  font-weight: 650;
}

.pfc__cta {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.35rem 0.7rem;
  border-radius: 999px;
  text-decoration: none;
  font-size: 0.76rem;
  font-weight: 750;
  color: var(--panel-accent, #69f0ae);
  border: 1px solid color-mix(in srgb, var(--panel-accent, #69f0ae) 35%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 10%, transparent);
}
</style>
