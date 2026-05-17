<template>
  <div class="topbar fixed top-0 left-0 right-0 z-40 flex items-center justify-between px-3 h-14 bg-gradient-to-b from-black/40 to-transparent backdrop-blur-md">

    <!-- Left: gray rounded square (avatar / menu placeholder) -->
    <div class="w-7 h-7 rounded-lg bg-slate-400/20 border border-slate-400/20 shrink-0" />

    <!-- Right: time + network + battery -->
    <div class="flex items-center gap-3">

      <!-- Current time -->
      <span class="text-white/90 text-xs font-medium tabular-nums">{{ currentTime }}</span>

      <!-- Network indicator -->
      <div class="relative shrink-0 flex items-center justify-center" style="width:18px;height:14px">

        <!-- Ethernet / cabo de rede -->
        <template v-if="connectionType === 'ethernet'">
          <svg width="18" height="14" viewBox="0 0 24 20" fill="none" aria-hidden="true">
            <rect x="3" y="5" width="18" height="9" rx="2"
              stroke="rgba(255,255,255,0.95)" stroke-width="1.8"/>
            <line x1="7"  y1="5" x2="7"  y2="2"
              stroke="rgba(255,255,255,0.95)" stroke-width="1.8" stroke-linecap="round"/>
            <line x1="12" y1="5" x2="12" y2="2"
              stroke="rgba(255,255,255,0.95)" stroke-width="1.8" stroke-linecap="round"/>
            <line x1="17" y1="5" x2="17" y2="2"
              stroke="rgba(255,255,255,0.95)" stroke-width="1.8" stroke-linecap="round"/>
            <line x1="12" y1="14" x2="12" y2="19"
              stroke="rgba(255,255,255,0.95)" stroke-width="2" stroke-linecap="round"/>
          </svg>
        </template>

        <!-- WiFi (0 = sem sinal, 1-4 = níveis) -->
        <template v-else>
          <img :src="`/wifi/wifi-${wifiLevel}.svg`" width="17" height="14" alt="" />
          <!-- X vermelho no canto quando sem sinal -->
          <svg v-if="wifiLevel === 0"
            class="absolute"
            style="bottom:0;right:-2px"
            width="9" height="9" viewBox="0 0 9 9" fill="none" aria-hidden="true">
            <line x1="1" y1="1" x2="8" y2="8"
              stroke="#f87171" stroke-width="2.2" stroke-linecap="round"/>
            <line x1="8" y1="1" x2="1" y2="8"
              stroke="#f87171" stroke-width="2.2" stroke-linecap="round"/>
          </svg>
        </template>

      </div>

      <!-- Battery -->
      <div class="flex items-center gap-1.5 shrink-0">
        <!-- on-1..6 quando carregando, off-1..6 quando na bateria -->
        <img v-if="batteryLevel !== null"
          :src="`/battery/${isCharging ? 'on' : 'off'}-${batteryIconLevel}.svg`"
          width="22" height="12" alt="" />
        <!-- Fallback quando bateria não disponível na plataforma -->
        <svg v-else width="22" height="12" viewBox="0 0 25 14" fill="none" aria-hidden="true">
          <rect x="0.75" y="1" width="20.5" height="12" rx="2.5"
            stroke="rgba(255,255,255,0.35)" stroke-width="1.2"/>
          <rect x="21.75" y="4.5" width="2.5" height="5" rx="1.5"
            fill="rgba(255,255,255,0.25)"/>
        </svg>
        <span v-if="batteryLevel !== null"
          class="text-white/90 text-xs tabular-nums leading-none">
          {{ batteryLevel }}%
        </span>
      </div>

    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useDeviceStatus } from '~/composables/useDeviceStatus'

const { currentTime, batteryLevel, isCharging, wifiLevel, connectionType } = useDeviceStatus()

// Mapeia 0–100% → nível 1–6 para nome do arquivo SVG
// ceil(0 / 16.67) = 0 → max(1, 0) = 1 ✓
// ceil(100 / 16.67) = 6 → min(6, 6) = 6 ✓
const batteryIconLevel = computed(() =>
  batteryLevel.value === null
    ? 1
    : Math.max(1, Math.min(6, Math.ceil(batteryLevel.value / (100 / 6))))
)
</script>

<style scoped>
/* Fundo: degrade preto→transparente com blur que some junto */
.topbar {
  -webkit-mask-image: linear-gradient(to bottom, black 45%, transparent 100%);
  mask-image: linear-gradient(to bottom, black 45%, transparent 100%);
  align-items: flex-start;
  padding-top: 0.375rem;
}
</style>
