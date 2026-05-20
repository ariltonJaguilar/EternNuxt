<script setup lang="ts">
import { useRouter, useRoute } from 'vue-router'
import { watch } from 'vue'
import { useInputManager } from '~/composables/useInputManager'
import HintGlyph from './HintGlyph.vue'

const router = useRouter()
const route = useRoute()
const { pressedButtons } = useInputManager()

const tabs = [
  { to: '/home', label: 'Home', icon: '/main_menu/home.svg', iconActive: '/main_menu/home_selected.svg' },
  { to: '/systems', label: 'Systems', icon: '/main_menu/joystick.svg', iconActive: '/main_menu/joystick_selected.svg' },
  { to: '/achievements', label: 'Trophies', icon: '/main_menu/trophy.svg', iconActive: '/main_menu/trophy_selected.svg' },
  { to: '/settings', label: 'Settings', icon: '/main_menu/settings.svg', iconActive: '/main_menu/settings_selected.svg' },
]

/** Only allow tab-switching when one of the main tabs is the active route. */
function isMainTabRoute(): boolean {
  return tabs.some(t => route.path.startsWith(t.to))
}

function activeIndex() {
  const p = route.path
  const idx = tabs.findIndex(t => p.startsWith(t.to))
  return idx === -1 ? 0 : idx
}

function goToIndex(idx: number) {
  const clamped = Math.max(0, Math.min(tabs.length - 1, idx))
  if (clamped !== activeIndex()) router.push(tabs[clamped].to)
}

function next() { goToIndex(activeIndex() + 1) }
function prev() { goToIndex(activeIndex() - 1) }

// Keyboard handlers (Z = left, X = right) — only fire on main tab routes
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (!isMainTabRoute()) return
    if (e.code === 'KeyZ') prev()
    if (e.code === 'KeyX') next()
  })
}

// Watch gamepad button presses (4=L1, 5=R1, 6=L2, 7=R2) — only on main tab routes
watch(pressedButtons, (set) => {
  if (!set || !isMainTabRoute()) return
  if (set.has(4) || set.has(6)) prev()
  if (set.has(5) || set.has(7)) next()
})
</script>

<template>
  <div class="main-tab-nav-frosted" role="navigation" aria-label="Main tabs">
    <button class="nav-chevron nav-chevron--left" :disabled="activeIndex() === 0" @click="prev" aria-label="Previous">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M18.5 12H6M12 18L6 12L12 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    </button>

    <div class="nav-glyph nav-glyph--left" :class="{ 'disabled': activeIndex() === 0 }">
      <HintGlyph :action="'left'" />
    </div>

    <div class="main-tab-nav">
      <NuxtLink
        v-for="(tab, i) in tabs"
        :key="tab.to"
        :to="tab.to"
        class="tab-item"
        :class="{ 'tab-item--active': route.path.startsWith(tab.to) }"
      >
        <img :src="route.path.startsWith(tab.to) ? tab.iconActive : tab.icon" class="tab-icon-img" alt="" aria-hidden="true" />
      </NuxtLink>
    </div>

    <div class="nav-glyph nav-glyph--right" :class="{ 'disabled': activeIndex() === tabs.length - 1 }">
      <HintGlyph :action="'right'" />
    </div>

    <button class="nav-chevron nav-chevron--right" :disabled="activeIndex() === tabs.length - 1" @click="next" aria-label="Next">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M6 12H18.5M12.5 18L18.5 12L12.5 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    </button>
  </div>
</template>
