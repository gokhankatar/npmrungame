<script setup lang="ts">
import { useAppLocale } from "~/composables/ui/useAppLocale";

/** Bağlantı ayarları: alınan veriler, cihazlar, yeniden eşleştir, bağlantıyı kes. */
defineProps<{
  platform: string;
  rows: { k: string; value: string }[];
  devices: { id: string; name: string; seen: string }[];
}>();
const emit = defineEmits<{
  (e: "revoke", id: string): void;
  (e: "again"): void;
  (e: "disconnect"): void;
}>();
const { tx } = useAppLocale();
</script>

<template>
  <div class="pm">
    <ul class="pm-data">
      <li v-for="r in rows" :key="r.k">
        <span>{{ tx(`panel.import.data.${r.k}`) }}</span>
        <span class="pm-chip">{{ r.value }}</span>
      </li>
    </ul>
    <p class="pm-note">{{ tx(`panel.import.data.note.${platform}`) }}</p>
    <ul v-if="devices.length" class="pm-devices">
      <li v-for="d in devices" :key="d.id">
        <span><v-icon icon="mdi-laptop" size="16" /> {{ d.name }} · {{ tx("panel.import.comp.lastSeen") }} {{ d.seen }}</span>
        <button type="button" class="pm-btn pm-btn--danger" @click="emit('revoke', d.id)">
          <v-icon icon="mdi-link-off" size="16" />
          {{ tx("panel.import.comp.revoke") }}
        </button>
      </li>
    </ul>
    <div class="pm-actions">
      <button type="button" class="pm-btn" @click="emit('again')">
        <v-icon icon="mdi-link-variant" size="16" />
        {{ tx("panel.import.connect.again") }}
      </button>
      <button type="button" class="pm-btn pm-btn--danger" @click="emit('disconnect')">
        <v-icon icon="mdi-power-plug-off-outline" size="16" />
        {{ tx("panel.import.comp.disconnect") }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.pm {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  font-size: 0.85rem;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}
.pm-data,
.pm-devices {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.35rem;
}
.pm-data li,
.pm-devices li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  padding: 0.45rem 0.7rem;
  border-radius: 0.7rem;
  background: rgb(var(--ink) / 0.04);
}
.pm-chip {
  padding: 0.12rem 0.55rem;
  border-radius: 999px;
  border: 1px solid rgb(var(--ink) / 0.14);
  font-size: 0.72rem;
  font-weight: 700;
}
.pm-note {
  margin: 0;
  font-size: 0.8rem;
}
.pm-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.pm-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.45rem 0.8rem;
  border-radius: 0.7rem;
  border: 1px solid rgb(var(--ink) / 0.16);
  background: transparent;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  font-size: 0.8rem;
  font-weight: 700;
  cursor: pointer;
}
.pm-btn:hover {
  border-color: color-mix(in srgb, #69f0ae var(--gk), var(--gb));
}
.pm-btn--danger {
  color: color-mix(in oklab, #f87171 var(--ck), #ac2530);
  border-color: rgb(248 113 113 / 0.4);
}
</style>
