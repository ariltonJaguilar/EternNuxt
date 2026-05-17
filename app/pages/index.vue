<script setup lang="ts">
import { usePlatform } from '~/composables/usePlatform'

const { platformLabel, platformIcon, platformDescription, detectPlatform } = usePlatform()

const launching = ref(false)
const launched = ref(false)

onMounted(async () => {
  await detectPlatform()
})

function handleLaunch() {
  if (launching.value) return
  launching.value = true
  // Mock launch — replace with real emulator call when ready
  setTimeout(() => {
    launching.value = false
    launched.value = true
    setTimeout(() => (launched.value = false), 3000)
  }, 1800)
}
</script>

<template>
  <main
    class="relative min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-4 overflow-hidden"
  >
    <!-- Ambient radial glow -->
    <div
      class="pointer-events-none absolute inset-0 flex items-center justify-center"
      aria-hidden="true"
    >
      <div class="w-[700px] h-[700px] rounded-full bg-violet-700/10 blur-3xl" />
    </div>

    <!-- Grid overlay -->
    <div
      class="pointer-events-none absolute inset-0 opacity-[0.03]"
      style="background-image: linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px); background-size: 48px 48px;"
      aria-hidden="true"
    />

    <div class="relative z-10 w-full max-w-xl">
      <!-- Top pill badge -->
      <div class="flex justify-center mb-6">
        <span
          class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-violet-500/10 border border-violet-500/20 text-violet-400 text-xs font-medium tracking-widest uppercase"
        >
          <span class="w-1.5 h-1.5 rounded-full bg-violet-400 animate-pulse" />
          Universal Emulator Frontend
        </span>
      </div>

      <!-- Title -->
      <h1 class="text-center text-4xl sm:text-5xl font-bold tracking-tight leading-tight mb-3">
        Hello<br />
        <span class="text-violet-400">Emulator Frontend</span>
      </h1>
      <p class="text-center text-slate-400 text-base mb-10">
        One codebase &middot; Every platform &middot; Fully offline
      </p>

      <!-- Status grid -->
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        <StatusBadge label="Nuxt" status="ready" />
        <StatusBadge label="Tailwind" status="ready" />
        <StatusBadge label="Capacitor" status="ready" />
        <StatusBadge label="Tauri" status="ready" />
      </div>

      <!-- Platform detection card -->
      <div
        class="bg-slate-900/80 backdrop-blur-sm border border-slate-800 rounded-2xl p-5 mb-6"
      >
        <p class="text-slate-500 text-xs uppercase tracking-widest font-medium mb-3">
          Detected Platform
        </p>
        <div class="flex items-center gap-4">
          <span class="text-4xl leading-none select-none">{{ platformIcon }}</span>
          <div>
            <p class="text-lg font-semibold text-white">{{ platformLabel }}</p>
            <p class="text-slate-500 text-sm">{{ platformDescription }}</p>
          </div>
        </div>
      </div>

      <!-- Launch button -->
      <button
        type="button"
        :disabled="launching"
        class="w-full py-4 rounded-xl font-semibold text-base transition-all duration-200 bg-violet-600 hover:bg-violet-500 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed shadow-lg shadow-violet-900/40 flex items-center justify-center gap-2 cursor-pointer"
        @click="handleLaunch"
      >
        <!-- Default state -->
        <template v-if="!launching && !launched">
          <span>🎮</span>
          <span>Launch Future Emulator</span>
        </template>

        <!-- Launching spinner -->
        <template v-else-if="launching">
          <span
            class="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin"
          />
          <span>Launching…</span>
        </template>

        <!-- Done state -->
        <template v-else>
          <span>✅</span>
          <span>Emulator Ready</span>
        </template>
      </button>

      <!-- Footer note -->
      <p class="text-center text-slate-700 text-xs mt-6 select-none">
        Offline-first · No backend · Capacitor + Tauri
      </p>
    </div>
  </main>
</template>
