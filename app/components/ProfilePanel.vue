<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useRetroAchievements } from '~/composables/useRetroAchievements'
import { useProfilePanel }      from '~/composables/useProfilePanel'
import { useInputManager }      from '~/composables/useInputManager'
import { watch } from 'vue'

const ra     = useRetroAchievements()
const panel  = useProfilePanel()
const router = useRouter()
const input  = useInputManager()

// ── User data ─────────────────────────────────────────────────────────────────

const avatarUrl = computed(() => {
  if (!ra.isRaLoggedIn.value || !ra.raLoggedUsername.value) return null
  const pic = ra.raProfile.value?.UserPic as string | undefined
  if (pic) return `https://retroachievements.org${pic}`
  return `https://retroachievements.org/UserPic/${ra.raLoggedUsername.value}.png`
})

const displayName = computed(() => (ra.raProfile.value?.User as string | undefined) ?? ra.raLoggedUsername.value ?? '')
const handle      = computed(() => ra.raLoggedUsername.value ?? '')

// ── Keyboard / gamepad navigation ─────────────────────────────────────────────

const ITEM_COUNT   = 3
const focusedIndex = ref(0)

function focusNext() { focusedIndex.value = (focusedIndex.value + 1) % ITEM_COUNT }
function focusPrev() { focusedIndex.value = (focusedIndex.value - 1 + ITEM_COUNT) % ITEM_COUNT }

function activateFocused() {
  switch (focusedIndex.value) {
    case 0: viewProfile();     break
    case 1: goAchievements();  break
    case 2: goSettings();      break
  }
}

function viewProfile() {
  if (ra.raLoggedUsername.value) {
    window.open(`https://retroachievements.org/user/${ra.raLoggedUsername.value}`, '_blank')
  }
}
function goAchievements() {
  panel.close()
  void router.push('/achievements')
}
function goSettings() {
  panel.close()
  void router.push('/settings')
}

function onKeyDown(e: KeyboardEvent) {
  if ((e.target as HTMLElement)?.tagName === 'INPUT') return
  switch (e.code) {
    case 'ArrowUp':    e.preventDefault(); e.stopPropagation(); focusPrev(); break
    case 'ArrowDown':  e.preventDefault(); e.stopPropagation(); focusNext(); break
    case 'Enter':
    case 'Space':      e.preventDefault(); e.stopPropagation(); activateFocused(); break
    case 'Escape':     e.preventDefault(); e.stopPropagation(); panel.close(); break
  }
}

onMounted(() => { window.addEventListener('keydown', onKeyDown, true) })
onUnmounted(() => { window.removeEventListener('keydown', onKeyDown, true) })

const _prevBtns = ref<Set<number>>(new Set())
watch(input.pressedButtons, (buttons) => {
  const newPresses = [...buttons].filter(b => !_prevBtns.value.has(b))
  _prevBtns.value = new Set(buttons)
  for (const btn of newPresses) {
    if (btn === 1)  { panel.close(); break }
    if (btn === 0)  { activateFocused(); break }
    if (btn === 12) { focusPrev(); break }    // D-up
    if (btn === 13) { focusNext(); break }    // D-down
  }
})
</script>

<template>
  <Teleport to="body">
    <!-- Overlay: right side only, so frosted glass sees actual content behind -->
    <div class="pp-overlay" @click="panel.close()" />

    <!-- Panel -->
    <div class="pp-panel" @click.stop>

      <!-- Close button -->
      <button class="hgp-close-btn" @click="panel.close()" aria-label="Close">
        <svg viewBox="0 0 24 24" fill="none" width="16" height="16">
          <path d="M18 6L6 18M6 6l12 12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
        </svg>
      </button>

      <!-- Scrollable content -->
      <div class="hgp-content">

        <!-- User info section -->
        <div class="pp-user-section">
          <div class="pp-avatar-wrap">
            <img v-if="avatarUrl" :src="avatarUrl" class="pp-avatar" :alt="displayName" />
            <div v-else class="pp-avatar-placeholder">
              <svg viewBox="0 0 24 24" fill="none" width="32" height="32">
                <circle cx="12" cy="8" r="4" stroke="currentColor" stroke-width="1.5"/>
                <path d="M4 20c0-4 3.58-7 8-7s8 3 8 7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
              </svg>
            </div>
          </div>
          <h2 class="pp-username">{{ displayName }}</h2>
          <span class="pp-handle">{{ handle }}</span>
        </div>

        <div class="hgp-divider" />

        <!-- Menu -->
        <nav class="hgp-menu">
          <button
            class="hgp-menu-item"
            :class="{ 'hgp-item-focused': focusedIndex === 0 }"
            @click="viewProfile"
            @mouseenter="focusedIndex = 0"
          >
            <svg class="hgp-menu-icon" viewBox="0 0 24 24" fill="none" width="18" height="18">
              <circle cx="12" cy="8" r="4" stroke="currentColor" stroke-width="1.5"/>
              <path d="M4 20c0-4 3.58-7 8-7s8 3 8 7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
            </svg>
            <span>View profile</span>
            <svg class="pp-arrow" viewBox="0 0 24 24" fill="none" width="16" height="16">
              <path d="M9 18l6-6-6-6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </button>

          <button
            class="hgp-menu-item"
            :class="{ 'hgp-item-focused': focusedIndex === 1 }"
            @click="goAchievements"
            @mouseenter="focusedIndex = 1"
          >
            <img src="/game_menu/menu-trophy.svg" class="hgp-menu-icon" width="18" height="18" alt="" />
            <span>Achievements</span>
            <svg class="pp-arrow" viewBox="0 0 24 24" fill="none" width="16" height="16">
              <path d="M9 18l6-6-6-6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </button>

          <button
            class="hgp-menu-item"
            :class="{ 'hgp-item-focused': focusedIndex === 2 }"
            @click="goSettings"
            @mouseenter="focusedIndex = 2"
          >
            <svg class="hgp-menu-icon" viewBox="0 0 24 24" fill="none" width="18" height="18">
              <circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.5"/>
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14M4.93 4.93a10 10 0 0 0 0 14.14" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
            </svg>
            <span>Account Settings</span>
            <svg class="pp-arrow" viewBox="0 0 24 24" fill="none" width="16" height="16">
              <path d="M9 18l6-6-6-6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </button>
        </nav>

      </div>
    </div>
  </Teleport>
</template>
