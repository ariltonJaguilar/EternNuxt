<template>
  <div class="topbar fixed top-0 left-0 right-0 z-40 flex items-center justify-between px-3 lg:pr-10 h-14 bg-gradient-to-b from-black/40 to-transparent backdrop-blur-md" data-tauri-drag-region>

    <!-- Left: RA avatar button + keyboard hint -->
    <div class="flex items-center gap-2">
      <button class="topbar-avatar-btn" @click="!isOnboard && (profilePanel.isOpen.value ? profilePanel.close() : profilePanel.open())" aria-label="Profile">
        <img v-if="avatarUrl" :src="avatarUrl" class="topbar-avatar-img" :alt="username" />
        <div v-else class="topbar-avatar-placeholder">
          <svg viewBox="0 0 24 24" fill="none" width="14" height="14">
            <circle cx="12" cy="8" r="4" stroke="currentColor" stroke-width="1.6"/>
            <path d="M4 20c0-4 3.58-7 8-7s8 3 8 7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
          </svg>
        </div>
      </button>
      <div v-if="input.activeInput.value !== 'touch'" class="topbar-profile-hint">
        <!-- Keyboard: P key -->
        <template v-if="input.activeInput.value === 'keyboard'">
          <span class="hint-glyph-key">P</span>
        </template>
        <!-- Gamepad: START + SELECT circles -->
        <template v-else>
          <span class="hint-glyph-btn">{{ startLabel }}</span>
          <span class="topbar-hint-sep">+</span>
          <span class="hint-glyph-btn">{{ selectLabel }}</span>
        </template>
      </div>
    </div>

    <!-- Right: time + network + battery -->
    <div class="flex items-center gap-5 md:gap-8 lg:gap-10">

      <!-- Current time -->
      <span class="topbar-time">{{ currentTime }}</span>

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

      <!-- Battery (hidden on Tauri — desktop OS has no mobile battery API) -->
      <div v-if="!platform.isTauri.value" class="flex items-center gap-1.5 shrink-0">
        <!-- on-1..6 quando carregando, off-1..6 quando na bateria -->
        <img v-if="batteryLevel !== null"
          :src="`/battery/${isCharging ? 'on' : 'off'}-${batteryIconLevel}.svg`"
          width="22" height="12" alt="" />
        <!-- Fallback: bateria não disponível na plataforma (ex: WKWebView) -->
        <svg v-else width="22" height="12" viewBox="0 0 25 14" fill="none" aria-hidden="true">
          <rect x="0.75" y="1" width="20.5" height="12" rx="2.5"
            stroke="rgba(255,255,255,0.35)" stroke-width="1.2"/>
          <rect x="21.75" y="4.5" width="2.5" height="5" rx="1.5"
            fill="rgba(255,255,255,0.25)"/>
        </svg>
        <span v-if="batteryLevel !== null" class="topbar-battery">{{ batteryLevel }}%</span>
      </div>

    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useDeviceStatus }      from '~/composables/useDeviceStatus'
import { useRetroAchievements } from '~/composables/useRetroAchievements'
import { useProfilePanel }      from '~/composables/useProfilePanel'
import { useInputManager }      from '~/composables/useInputManager'
import { usePlatform }          from '~/composables/usePlatform'

const { currentTime, batteryLevel, isCharging, wifiLevel, connectionType } = useDeviceStatus()
const platform = usePlatform()
const ra           = useRetroAchievements()
const profilePanel = useProfilePanel()
const input        = useInputManager()
const route        = useRoute()
const isOnboard    = computed(() => route.path.startsWith('/onboard') || route.path.startsWith('/auth'))

// ── Global profile panel toggle: P key + START+SELECT ─────────────────────────
function onGlobalKey(e: KeyboardEvent) {
  if ((e.target as HTMLElement)?.tagName === 'INPUT') return
  if (e.code === 'KeyP' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault()
    if (isOnboard.value) return
    profilePanel.isOpen.value ? profilePanel.close() : profilePanel.open()
  }
}
onMounted(() => {
  window.addEventListener('keydown', onGlobalKey, true)
  void platform.detectPlatform()
})
onUnmounted(() => window.removeEventListener('keydown', onGlobalKey, true))

const _startSelectActive = ref(false)
watch(input.pressedButtons, (buttons) => {
  const both = buttons.has(8) && buttons.has(9) // Select + Start
  if (both && !_startSelectActive.value) {
    _startSelectActive.value = true
    if (!isOnboard.value) {
      profilePanel.isOpen.value ? profilePanel.close() : profilePanel.open()
    }
  } else if (!both) {
    _startSelectActive.value = false
  }
})

const avatarUrl = computed(() => {
  if (!ra.isRaLoggedIn.value || !ra.raLoggedUsername.value) return null
  const pic = ra.raProfile.value?.UserPic as string | undefined
  if (pic) return `https://retroachievements.org${pic}`
  return `https://retroachievements.org/UserPic/${ra.raLoggedUsername.value}.png`
})
const username = computed(() => ra.raLoggedUsername.value ?? '')

// Mapeia 0–100% → nível 1–6 para nome do arquivo SVG
// ceil(0 / 16.67) = 0 → max(1, 0) = 1 ✓
// ceil(100 / 16.67) = 6 → min(6, 6) = 6 ✓
const batteryIconLevel = computed(() =>
  batteryLevel.value === null
    ? 1
    : Math.max(1, Math.min(6, Math.ceil(batteryLevel.value / (100 / 6))))
)

const GAMEPAD_START:  Record<string, string> = { xbox: '\u2630', playstation: 'Opt', switch: '+', gamepad: 'St' }
const GAMEPAD_SELECT: Record<string, string> = { xbox: '\u22ef', playstation: '\u22ef', switch: '\u2212', gamepad: 'Se' }
const startLabel  = computed(() => GAMEPAD_START[input.activeInput.value]  ?? 'St')
const selectLabel = computed(() => GAMEPAD_SELECT[input.activeInput.value] ?? 'Se')
</script>

<style scoped>
/* Fundo: degrade preto→transparente com blur que some junto */
.topbar {
  -webkit-mask-image: linear-gradient(to bottom, black 45%, transparent 100%);
  mask-image: linear-gradient(to bottom, black 45%, transparent 100%);
  align-items: flex-start;
  padding-top: 0.375rem;
}

/* On macOS Tauri with transparent titlebar, push content below traffic lights */
:global([data-tauri-macos]) .topbar {
  padding-top: calc(0.375rem + 22px);
}
</style>
