<template>
  <div class="fixed top-0 left-0 right-0 z-40 flex items-center justify-between px-3 h-10 bg-black/30 backdrop-blur-md">

    <!-- Left: gray rounded square (avatar / menu placeholder) -->
    <div class="w-7 h-7 rounded-lg bg-slate-500/60 border border-slate-400/20 shrink-0" />

    <!-- Right: time + wifi + battery -->
    <div class="flex items-center gap-3">

      <!-- Current time -->
      <span class="text-white/90 text-xs font-medium tabular-nums">{{ currentTime }}</span>

      <!-- WiFi signal bars (Heroicons-style arcs, 3 levels) -->
      <svg width="17" height="14" viewBox="0 0 24 19" fill="none" class="shrink-0" aria-hidden="true">
        <!-- outer arc -->
        <path d="M1.924 8.674c5.565-5.565 14.587-5.565 20.152 0"
          stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
          :stroke="networkBars >= 3 ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.25)'" />
        <!-- middle arc -->
        <path d="M5.106 11.856c3.807-3.808 9.98-3.808 13.788 0"
          stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
          :stroke="networkBars >= 2 ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.25)'" />
        <!-- inner arc -->
        <path d="M8.288 15.038a5.25 5.25 0 0 1 7.424 0"
          stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
          :stroke="networkBars >= 1 ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.25)'" />
        <!-- dot -->
        <circle cx="12" cy="18" r="1.4"
          :fill="networkBars >= 1 ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.25)'" />
      </svg>

      <!-- Battery -->
      <div class="flex items-center gap-1.5 shrink-0">
        <svg width="22" height="12" viewBox="0 0 25 14" fill="none" class="shrink-0" aria-hidden="true">
          <!-- Body -->
          <rect x="0.75" y="1" width="20.5" height="12" rx="2.5"
            stroke="rgba(255,255,255,0.7)" stroke-width="1.2" />
          <!-- Nub -->
          <rect x="21.75" y="4.5" width="2.5" height="5" rx="1.5"
            fill="rgba(255,255,255,0.6)" />
          <!-- Fill -->
          <rect v-if="batteryLevel !== null"
            x="2.5" y="3"
            :width="batteryFillWidth"
            height="8"
            rx="1.5"
            :fill="batteryColor" />
          <!-- Charging bolt -->
          <path v-if="isCharging"
            d="M13 3.5L10.5 7H12.5L10 10.5L14.5 6.5H12.5L14.5 3.5H13Z"
            fill="white" />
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

const { currentTime, batteryLevel, isCharging, networkBars } = useDeviceStatus()

// Max fill area width: from x=2.5 to x=19.5 → 17px
const batteryFillWidth = computed(() => {
  if (batteryLevel.value === null) return 0
  return Math.max(1, Math.round((batteryLevel.value / 100) * 17))
})

const batteryColor = computed(() => {
  if (batteryLevel.value === null) return 'rgba(255,255,255,0.4)'
  if (batteryLevel.value > 50) return '#4ade80'   // green
  if (batteryLevel.value > 20) return '#facc15'   // yellow
  return '#f87171'                                  // red
})
</script>
