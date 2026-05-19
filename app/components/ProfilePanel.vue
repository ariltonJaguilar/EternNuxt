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

const points = computed(() => {
  const p = ra.raProfile.value?.TotalPoints as number | string | undefined
  if (p == null) return ''
  const n = Number(p)
  return isNaN(n) ? '' : n.toLocaleString() + ' pts'
})

// ── Keyboard / gamepad navigation ─────────────────────────────────────────────

const ITEM_COUNT   = 4
const focusedIndex = ref(0)

function focusNext() { focusedIndex.value = (focusedIndex.value + 1) % ITEM_COUNT }
function focusPrev() { focusedIndex.value = (focusedIndex.value - 1 + ITEM_COUNT) % ITEM_COUNT }

function activateFocused() {
  switch (focusedIndex.value) {
    case 0: viewProfile();    break
    case 1: goAchievements(); break
    case 2: goSettings();     break
    case 3: exitApp();        break
  }
}

function viewProfile() {
  panel.close()
  void router.push('/achievements')
}
function goAchievements() {
  panel.close()
  void router.push('/achievements')
}
function goSettings() {
  panel.close()
  void router.push('/settings?nav=accounts')
}
function exitApp() {
  panel.close()
  const cap = (window as any).Capacitor
  if (cap?.isNativePlatform?.()) {
    try { cap.Plugins?.App?.exitApp?.(); return } catch { /* ignore */ }
  }
  window.close()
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

      <!-- Scrollable content -->
      <div class="hgp-content">

        <!-- User info section — horizontal row -->
        <div class="pp-user-section">
          <div class="pp-avatar-wrap">
            <img v-if="avatarUrl" :src="avatarUrl" class="pp-avatar" :alt="displayName" />
            <div v-else class="pp-avatar-placeholder">
              <svg viewBox="0 0 24 24" fill="none" width="22" height="22">
                <circle cx="12" cy="8" r="4" stroke="currentColor" stroke-width="1.5"/>
                <path d="M4 20c0-4 3.58-7 8-7s8 3 8 7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
              </svg>
            </div>
          </div>
          <div class="pp-user-info">
            <span class="pp-username">{{ displayName }}</span>
            <span v-if="points" class="pp-score">{{ points }}</span>
          </div>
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
            <img src="/avatar_menu/user.svg" class="hgp-menu-icon" width="18" height="18" alt="" />
            <span>{{ $t('profile.viewProfile') }}</span>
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
            <img src="/avatar_menu/trophy.svg" class="hgp-menu-icon" width="18" height="18" alt="" />
            <span>{{ $t('profile.achievements') }}</span>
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
            <img src="/avatar_menu/settings.svg" class="hgp-menu-icon" width="18" height="18" alt="" />
            <span>{{ $t('profile.accountSettings') }}</span>
            <svg class="pp-arrow" viewBox="0 0 24 24" fill="none" width="16" height="16">
              <path d="M9 18l6-6-6-6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </button>
        </nav>

      </div>

      <!-- Exit — pinned at bottom -->
      <div class="pp-exit-section">
        <div class="hgp-divider" />
        <button
          class="pp-exit-btn"
          :class="{ 'hgp-item-focused': focusedIndex === 3 }"
          @click="exitApp"
          @mouseenter="focusedIndex = 3"
        >
          <svg class="hgp-menu-icon" viewBox="0 0 24 24" fill="none" width="18" height="18">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
            <polyline points="16 17 21 12 16 7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
            <line x1="21" y1="12" x2="9" y2="12" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
          </svg>
          <span>{{ $t('profile.exit') }}</span>
        </button>
      </div>

    </div>
  </Teleport>
</template>
