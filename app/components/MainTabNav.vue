<script setup lang="ts">
import { useRouter, useRoute } from 'vue-router'
import { watch } from 'vue'
import { useInputManager } from '~/composables/useInputManager'
import HintGlyph from './HintGlyph.vue'

const router = useRouter()
const route = useRoute()
const { pressedButtons } = useInputManager()

const tabs = [
  { to: '/home', label: 'Home', icon: `<path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z" fill="currentColor"/>` },
  { to: '/systems', label: 'Systems', icon: `<path d="M21 6H3a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h18a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1zm-1 10H4V8h16v8zM8 10H6v2h2v-2zm0 3H6v2h2v-2zm3-3h-2v2h2v-2zm0 3h-2v2h2v-2zm7-3h-5v2h5v-2zm0 3h-5v2h5v-2z" fill="currentColor"/>` },
  { to: '/achievements', label: 'Trophies', icon: `<path d="M19 5h-2V3H7v2H5c-1.1 0-2 .9-2 2v1c0 2.55 1.92 4.63 4.39 4.94A5.01 5.01 0 0 0 11 15.9V18H9v2h6v-2h-2v-2.1a5.01 5.01 0 0 0 3.61-2.96C19.08 12.63 21 10.55 21 8V7c0-1.1-.9-2-2-2zm-2 3c0 1.66-1.34 3-3 3H10c-1.66 0-3-1.34-3-3V5h10v3zM5 8V7h2v3H6a1 1 0 0 1-1-1zm14 0a1 1 0 0 1-1 1h-1V7h2v1z" fill="currentColor"/>` },
  { to: '/settings', label: 'Settings', icon: `<path d="M19.14 12.94c.04-.3.06-.61.06-.94s-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96a7.04 7.04 0 0 0-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.48.48 0 0 0-.59.22L2.74 8.87a.47.47 0 0 0 .12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32a.47.47 0 0 0-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z" fill="currentColor"/>` },
]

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

// Keyboard handlers (Z = left, X = right)
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.code === 'KeyZ') prev()
    if (e.code === 'KeyX') next()
  })
}

// Watch gamepad button presses (use indices: 4=L1,5=R1,6=L2,7=R2)
watch(pressedButtons, (set) => {
  if (!set) return
  if (set.has(4) || set.has(6)) prev()
  if (set.has(5) || set.has(7)) next()
})
</script>

<template>
  <div class="main-tab-nav-frosted" role="navigation" aria-label="Main tabs">
    <button class="nav-chevron nav-chevron--left" :disabled="activeIndex() === 0" @click="prev" aria-label="Previous">
      <!-- chevron-left svg (same style as onboard buttons) -->
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M15 18l-6-6 6-6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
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
        <svg class="tab-icon" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" v-html="tab.icon" />
      </NuxtLink>
    </div>

    <div class="nav-glyph nav-glyph--right" :class="{ 'disabled': activeIndex() === tabs.length - 1 }">
      <HintGlyph :action="'right'" />
    </div>

    <button class="nav-chevron nav-chevron--right" :disabled="activeIndex() === tabs.length - 1" @click="next" aria-label="Next">
      <!-- chevron-right svg -->
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </button>
  </div>
</template>
