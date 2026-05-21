<script setup lang="ts">
/**
 * /play — EmulatorJS host page.
 *
 * Reads a PlaySession (rom blob + core + system) handed over by the game
 * detail page, configures the EJS_* globals, then loads the EmulatorJS
 * loader from the CDN. Locally-cached cores are served from IndexedDB via
 * blob URLs through `EJS_paths`.
 *
 * SSR is disabled — everything depends on `window`.
 */

import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { takePlaySession, getStoredPlaytime, addStoredPlaytime, formatPlaytime, type PlaySession } from '~/composables/usePlaySession'
import { recordPlay } from '~/composables/useGameHistory'
import { EJS_CDN_BASE, buildCorePaths, buildLoaderBlobUrl, isCoreCached, downloadCore, type DownloadProgress } from '~/composables/useEmulatorJs'
import { useInputManager } from '~/composables/useInputManager'
import { fetchGameAchievementsDetailed, type RaGameAchievements, type RaAchievement } from '~/composables/useRetroAchievements'
import HintGlyph from '~/components/HintGlyph.vue'

definePageMeta({ ssr: false })

const { t } = useI18n()
const router = useRouter()

const status = ref<'preparing' | 'downloading' | 'launching' | 'running' | 'error' | 'missing'>('preparing')
const errorMessage = ref<string | null>(null)
const dlProgress = ref<DownloadProgress | null>(null)

let _romBlobUrl: string | null = null
let _loaderBlobUrl: string | null = null
let _coreCleanup: (() => void) | null = null
const session = ref<PlaySession | null>(null)

// ── Game menu state ─────────────────────────────────────────────────────────
const menuOpen = ref(false)
const isPaused = ref(false)
const isMuted = ref(false)
const volumeLevel = ref(80)
const activePanel = ref<'state' | 'settings' | null>(null)
const showGameInfo = ref(true)
let _showGameInfoTimer: ReturnType<typeof setTimeout> | null = null
const achievementsOpen = ref(false)
const achFocusIdx = ref(-1)         // index of focused achievement in the list
const achListRef = ref<HTMLElement | null>(null)
// EJS native panel navigation state
const ejsPanel = ref<'gamepad' | 'cheats' | 'cache' | 'settings' | null>(null)
const ejsFocusIdx = ref(0)
const stateSlot = ref(1)
const playtimeMs = ref(0)  // current session only
const savedPlaytimeMs = ref(0)  // loaded from localStorage on mount
let _playtimeTimer: ReturnType<typeof setInterval> | null = null

type EjsApi = {
  // Lifecycle — assigned directly on the instance
  pause?: (dontUpdate?: boolean) => void
  play?: (dontUpdate?: boolean) => void
  setVolume?: (vol: number) => void
  callEvent?: (e: string, data?: unknown) => number
  openCacheMenu?: () => void
  // RetroArch game manager — holds actual save/load/restart
  gameManager?: {
    restart?: () => void
    quickSave?: (slot: number | string) => boolean
    quickLoad?: (slot: number | string) => void
  }
  // EJS panel elements — shown by setting .style.display directly
  controlMenu?: { style: CSSStyleDeclaration; removeAttribute: (a: string) => void }
  cheatMenu?: { style: CSSStyleDeclaration; removeAttribute: (a: string) => void }
  settingsMenu?: { style: CSSStyleDeclaration }
  settingsMenuOpen?: boolean
  closePopup?: () => void
  closeSettingsMenu?: () => void
  currentPopup?: HTMLElement | null
}
const getEjs = (): EjsApi | undefined =>
  (window as unknown as Record<string, unknown>).EJS_emulator as EjsApi | undefined

const input = useInputManager()

// Total = previous sessions + current session
const totalPlaytimeMs = computed(() => savedPlaytimeMs.value + playtimeMs.value)
const playtimeLabel = computed(() => formatPlaytime(totalPlaytimeMs.value) ?? '0s')
const tooMuchScreenTime = computed(() => playtimeMs.value >= 2 * 3600 * 1000)

const gameTitle = computed(() =>
  session.value?.gameMeta?.title
  ?? session.value?.romName.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ')
  ?? '',
)

// Full RA achievements fetched independently at runtime
const raGameData = ref<RaGameAchievements | null>(null)

// Unified achievements data (combines gameMeta summary + detailed RA list)
const achievementsData = computed(() => {
  const ra = raGameData.value
  const gm = session.value?.gameMeta?.achievements
  if (!ra && !gm) return null
  return {
    earned: ra?.numAwarded ?? gm?.earned ?? 0,
    total: ra?.numAchievements ?? gm?.total ?? 0,
    points: ra?.pointsEarned ?? gm?.points ?? 0,
    lastDate: gm?.lastDate,
    list: ra?.achievements ?? null as RaAchievement[] | null,
  }
})

const hasAchievements = computed(() => (achievementsData.value?.total ?? 0) > 0)

function fmtDate(iso?: string): string {
  if (!iso) return ''
  try {
    const d = new Date(iso.includes('T') ? iso : iso.replace(' ', 'T'))
    return d.toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric' })
  } catch { return '' }
}

function openMenu() {
  getEjs()?.pause?.()
  isPaused.value = true
  menuOpen.value = true
  activePanel.value = null
  achievementsOpen.value = false
}
function closeMenu() {
  menuOpen.value = false
  activePanel.value = null
  achievementsOpen.value = false
  if (_showGameInfoTimer) { clearTimeout(_showGameInfoTimer); _showGameInfoTimer = null }
  showGameInfo.value = true
  getEjs()?.play?.()
  isPaused.value = false
}
function togglePanel(p: 'state' | 'settings') {
  const next = activePanel.value === p ? null : p
  activePanel.value = next
  if (next) {
    if (_showGameInfoTimer) { clearTimeout(_showGameInfoTimer); _showGameInfoTimer = null }
    showGameInfo.value = false
  } else {
    _showGameInfoTimer = setTimeout(() => { showGameInfo.value = true }, 160)
  }
}
function togglePause() {
  if (isPaused.value) {
    closeMenu()
  } else {
    getEjs()?.pause?.()
    isPaused.value = true
  }
}
async function doRestart() {
  closeMenu()          // unpause + close overlay
  await nextTick()     // let Vue finish removing the overlay
  getEjs()?.gameManager?.restart?.()
}
function doSaveState(slot: number = stateSlot.value) {
  // quickSave works while paused — it just serialises emulator state
  const ok = getEjs()?.gameManager?.quickSave?.(slot)
  if (ok === false) console.warn('[Etern] quickSave failed for slot', slot)
}
function doLoadState(slot: number = stateSlot.value) {
  closeMenu()                                   // unpause first
  getEjs()?.gameManager?.quickLoad?.(slot)
}
function setVolumeLevel(v: number) {
  volumeLevel.value = v
  if (!isMuted.value) getEjs()?.setVolume?.(v / 100)
}
function toggleMute() {
  isMuted.value = !isMuted.value
  getEjs()?.setVolume?.(isMuted.value ? 0 : volumeLevel.value / 100)
}
function doFullscreen() {
  // On iOS (Capacitor), calling requestFullscreen triggers the iOS 16+ system
  // fullscreen indicator banner — skip it since the app is already fullscreen.
  if (document.documentElement.classList.contains('cap-ios')) return
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => { })
  } else {
    document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => { })
  }
}
async function openGamepadConfig() {
  const ejs = getEjs()
  if (!ejs?.controlMenu) return
  // Remove the HTML `hidden` attribute EJS sets on creation, then show via display
  ejs.controlMenu.removeAttribute('hidden')
  ejs.controlMenu.style.display = ''
  ejsPanel.value = 'gamepad'
  await nextTick(); ejsFocusIdx.value = 0; applyEjsNavFocus()
}
async function openCheats() {
  const ejs = getEjs()
  if (!ejs?.cheatMenu) return
  ejs.cheatMenu.removeAttribute('hidden')
  ejs.cheatMenu.style.display = ''
  ejsPanel.value = 'cheats'
  await nextTick(); ejsFocusIdx.value = 0; applyEjsNavFocus()
}
async function openCacheManager() {
  getEjs()?.openCacheMenu?.()
  ejsPanel.value = 'cache'
  await nextTick(); ejsFocusIdx.value = 0; applyEjsNavFocus()
}
async function openContextMenu() {
  const ejs = getEjs()
  if (!ejs?.settingsMenu) return
  ejs.settingsMenuOpen = true
  ejs.settingsMenu.style.display = ''
    // Recalculate panel dimensions — EJS measures at startup and the size can be stale
    ; (ejs as any).handleSettingsResize?.()
  ejsPanel.value = 'settings'
  await nextTick(); ejsFocusIdx.value = 0; applyEjsNavFocus()
}

// ── EJS native panel navigation helpers ─────────────────────────────────────
function closeEjsPanel() {
  const ejs = getEjs()
  const panel = ejsPanel.value
  ejsPanel.value = null
  ejsFocusIdx.value = 0
  document.querySelectorAll('.ejs-nav-focus').forEach(el => el.classList.remove('ejs-nav-focus'))
  if (panel === 'gamepad') { if (ejs?.controlMenu) ejs.controlMenu.style.display = 'none' }
  else if (panel === 'cheats') { if (ejs?.cheatMenu) ejs.cheatMenu.style.display = 'none' }
  else if (panel === 'cache') { ejs?.closePopup?.() }
  else if (panel === 'settings') {
    ejs?.closeSettingsMenu?.()
    // Explicitly hide the DOM element — closeSettingsMenu() may only flip the flag
    if (ejs?.settingsMenu) (ejs.settingsMenu as unknown as HTMLElement).style.display = 'none'
    if (ejs) ejs.settingsMenuOpen = false
  }
}

function getEjsFocusables(): HTMLElement[] {
  const ejs = getEjs()
  const panel = ejsPanel.value
  if (!panel || !ejs) return []
  const isVis = (el: HTMLElement): boolean =>
    el.offsetParent !== null && !el.closest('[hidden]')

  if (panel === 'settings') {
    const c = ejs.settingsMenu as unknown as HTMLElement | null
    if (!c) return []
    return Array.from(c.querySelectorAll<HTMLElement>(
      '.ejs_back_button, .ejs_settings_main_bar, .ejs_option_row'
    )).filter(isVis)
  }
  if (panel === 'gamepad') {
    const c = ejs.controlMenu as unknown as HTMLElement | null
    if (!c) return []
    const items: HTMLElement[] = []
    c.querySelectorAll<HTMLElement>('.ejs_control_player_bar a').forEach(el => { if (isVis(el)) items.push(el) })
    c.querySelectorAll<HTMLElement>('.ejs_control_set_button').forEach(el => { if (isVis(el)) items.push(el) })
    c.querySelectorAll<HTMLElement>('.ejs_button').forEach(el => { if (isVis(el)) items.push(el) })
    return items
  }
  if (panel === 'cheats') {
    const c = ejs.cheatMenu as unknown as HTMLElement | null
    if (!c) return []
    const items: HTMLElement[] = []
    c.querySelectorAll<HTMLElement>('.ejs_cheat_row label').forEach(el => { if (isVis(el)) items.push(el) })
    c.querySelectorAll<HTMLElement>('.ejs_button').forEach(el => { if (isVis(el)) items.push(el) })
    return items
  }
  if (panel === 'cache') {
    const c = ejs.currentPopup
    if (!c) return []
    return Array.from(c.querySelectorAll<HTMLElement>('.ejs_button, .ejs_button_button')).filter(isVis)
  }
  return []
}

function applyEjsNavFocus() {
  document.querySelectorAll('.ejs-nav-focus').forEach(el => el.classList.remove('ejs-nav-focus'))
  const items = getEjsFocusables()
  if (!items.length) return
  if (ejsFocusIdx.value >= items.length) ejsFocusIdx.value = items.length - 1
  const focused = items[ejsFocusIdx.value]
  focused?.classList.add('ejs-nav-focus')
  focused?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
}

// ── Menu navigation (gamepad + keyboard) ────────────────────────────────────
// Toolbar button order: 0=Exit 1=Restart 2=Trophy 3=Pause 4=State 5=Settings 6=Fullscreen
const GM_TOOLBAR_COUNT = 7
// Panel item counts: state → 3 (slot-row, save, load); settings → 6
const gmFocusArea = ref<'toolbar' | 'panel'>('toolbar')
const gmToolbarIdx = ref(4)   // default focus: State button
const gmPanelIdx = ref(0)

const gmPanelCount = computed(() => {
  if (activePanel.value === 'state') return 3  // slot-row, save, load
  if (activePanel.value === 'settings') return 6  // gamepad, cheats, cache, mute, vol, ctx
  return 0
})

watch(menuOpen, (open) => {
  if (open) { gmFocusArea.value = 'toolbar'; gmToolbarIdx.value = 4; gmPanelIdx.value = 0 }
})
watch(activePanel, (p) => {
  if (p) { gmFocusArea.value = 'panel'; gmPanelIdx.value = 0 }
  else { gmFocusArea.value = 'toolbar' }
})
// Focus first achievement when panel opens (or when list arrives after spinner)
watch(achievementsOpen, (open) => {
  achFocusIdx.value = open && (achievementsData.value?.list?.length ?? 0) > 0 ? 0 : -1
})
watch(() => achievementsData.value?.list, (list) => {
  if (list && achievementsOpen.value && achFocusIdx.value < 0) achFocusIdx.value = 0
})
// Scroll focused achievement into view
watch(achFocusIdx, (idx) => {
  if (idx < 0 || !achListRef.value) return
  const item = achListRef.value.children[idx] as HTMLElement | null
  item?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
})
// Update EJS panel focus highlight when index changes
watch(ejsFocusIdx, applyEjsNavFocus)

function activateToolbarItem(idx: number) {
  switch (idx) {
    case 0: exit(); break
    case 1: doRestart(); break
    case 2: achievementsOpen.value = !achievementsOpen.value; break
    case 3: togglePause(); break
    case 4: togglePanel('state'); break
    case 5: togglePanel('settings'); break
    case 6: doFullscreen(); break
  }
}
function activatePanelItem(idx: number) {
  if (activePanel.value === 'state') {
    if (idx === 1) doSaveState()
    else if (idx === 2) doLoadState()
  } else if (activePanel.value === 'settings') {
    if (idx === 0) openGamepadConfig()
    else if (idx === 1) openCheats()
    else if (idx === 2) openCacheManager()
    else if (idx === 3) toggleMute()
    // idx 4 = volume, handled by left/right
    else if (idx === 5) openContextMenu()
  }
}

// Gamepad: intercept Start+Select to open menu; other nav while menu is open
const _prevBtns = ref<Set<number>>(new Set())
watch(input.pressedButtons, (buttons) => {
  // EJS native panel navigation takes priority (gamepad config, cheats, cache, settings)
  if (ejsPanel.value !== null) {
    // Detect if EJS closed the panel externally (e.g. settings click-outside handler)
    const _ejs = getEjs()
    const _panelOpen = _ejs && (
      (ejsPanel.value === 'gamepad' && _ejs.controlMenu?.style.display !== 'none') ||
      (ejsPanel.value === 'cheats' && _ejs.cheatMenu?.style.display !== 'none') ||
      (ejsPanel.value === 'cache' && _ejs.currentPopup != null) ||
      (ejsPanel.value === 'settings' && _ejs.settingsMenuOpen === true)
    )
    if (!_panelOpen) {
      document.querySelectorAll('.ejs-nav-focus').forEach(el => el.classList.remove('ejs-nav-focus'))
      ejsPanel.value = null
      ejsFocusIdx.value = 0
      // Fall through to normal input handling below
    } else {
      const newPresses = [...buttons].filter(b => !_prevBtns.value.has(b))
      _prevBtns.value = new Set(buttons)
      for (const btn of newPresses) {
        if (btn === 1 || btn === 9) { closeEjsPanel(); continue }         // B / Start → close
        if (btn === 0) {                                                   // A / Cross → confirm
          const items = getEjsFocusables()
          if (items.length) { items[ejsFocusIdx.value]?.click(); ejsFocusIdx.value = 0; void nextTick(applyEjsNavFocus) }
          continue
        }
        if (btn === 12) { ejsFocusIdx.value = Math.max(0, ejsFocusIdx.value - 1); continue }
        if (btn === 13) {
          ejsFocusIdx.value = Math.min(getEjsFocusables().length - 1, ejsFocusIdx.value + 1)
          continue
        }
      }
      return
    }
  }
  if (!menuOpen.value) {
    const newPresses = [...buttons].filter(b => !_prevBtns.value.has(b))
    _prevBtns.value = new Set(buttons)
    // Start (9) + Select (8) simultaneously → open menu
    if (newPresses.length && buttons.has(8) && buttons.has(9) && status.value === 'running') {
      openMenu()
    }
    return
  }
  const newPresses = [...buttons].filter(b => !_prevBtns.value.has(b))
  _prevBtns.value = new Set(buttons)
  for (const btn of newPresses) {
    // Achievements panel captures all input while open
    if (achievementsOpen.value) {
      if (btn === 1 || btn === 9) { achievementsOpen.value = false; continue }  // B / Start → close
      const list = achievementsData.value?.list
      if (list) {
        if (btn === 12) { achFocusIdx.value = Math.max(0, achFocusIdx.value - 1); continue }
        if (btn === 13) { achFocusIdx.value = Math.min(list.length - 1, achFocusIdx.value + 1); continue }
      }
      continue  // absorb all other buttons
    }
    // B / Circle — back or close menu
    if (btn === 1) {
      if (gmFocusArea.value === 'panel') gmFocusArea.value = 'toolbar'
      else closeMenu()
      continue
    }
    // Start / Options — close menu
    if (btn === 9) { closeMenu(); continue }
    // A / Cross — confirm
    if (btn === 0) {
      if (gmFocusArea.value === 'toolbar') activateToolbarItem(gmToolbarIdx.value)
      else activatePanelItem(gmPanelIdx.value)
      continue
    }
    // D-pad Up (12)
    if (btn === 12) {
      if (gmFocusArea.value === 'toolbar' && activePanel.value) {
        gmFocusArea.value = 'panel'; gmPanelIdx.value = 0
      } else if (gmFocusArea.value === 'panel') {
        if (gmPanelIdx.value > 0) gmPanelIdx.value--
        else gmFocusArea.value = 'toolbar'
      }
      continue
    }
    // D-pad Down (13)
    if (btn === 13) {
      if (gmFocusArea.value === 'toolbar' && activePanel.value) {
        gmFocusArea.value = 'panel'; gmPanelIdx.value = 0
      } else if (gmFocusArea.value === 'panel') {
        if (gmPanelIdx.value < gmPanelCount.value - 1) gmPanelIdx.value++
        else gmFocusArea.value = 'toolbar'
      }
      continue
    }
    // D-pad Left (14)
    if (btn === 14) {
      if (gmFocusArea.value === 'toolbar') {
        let next = gmToolbarIdx.value - 1
        if (next === 2 && !hasAchievements.value) next--
        gmToolbarIdx.value = Math.max(0, next)
      } else if (activePanel.value === 'state') {
        stateSlot.value = Math.max(1, stateSlot.value - 1)
      } else if (activePanel.value === 'settings' && gmPanelIdx.value === 4) {
        setVolumeLevel(Math.max(0, volumeLevel.value - 10))
      }
      continue
    }
    // D-pad Right (15)
    if (btn === 15) {
      if (gmFocusArea.value === 'toolbar') {
        let next = gmToolbarIdx.value + 1
        if (next === 2 && !hasAchievements.value) next++
        gmToolbarIdx.value = Math.min(GM_TOOLBAR_COUNT - 1, next)
      } else if (activePanel.value === 'state') {
        stateSlot.value = Math.min(5, stateSlot.value + 1)
      } else if (activePanel.value === 'settings' && gmPanelIdx.value === 4) {
        setVolumeLevel(Math.min(100, volumeLevel.value + 10))
      }
      continue
    }
  }
})

function onKeydown(e: KeyboardEvent) {
  if (status.value !== 'running') return

  // EJS native panel keyboard navigation
  if (ejsPanel.value !== null) {
    // Detect if EJS closed the panel externally
    const _ejs2 = getEjs()
    const _panelOpen2 = _ejs2 && (
      (ejsPanel.value === 'gamepad' && _ejs2.controlMenu?.style.display !== 'none') ||
      (ejsPanel.value === 'cheats' && _ejs2.cheatMenu?.style.display !== 'none') ||
      (ejsPanel.value === 'cache' && _ejs2.currentPopup != null) ||
      (ejsPanel.value === 'settings' && _ejs2.settingsMenuOpen === true)
    )
    if (!_panelOpen2) {
      document.querySelectorAll('.ejs-nav-focus').forEach(el => el.classList.remove('ejs-nav-focus'))
      ejsPanel.value = null
      ejsFocusIdx.value = 0
      // Fall through to normal key handling below
    } else {
      if (e.key === 'Escape') { e.preventDefault(); closeEjsPanel(); return }
      if (!['ArrowUp', 'ArrowDown', 'Enter'].includes(e.key)) return
      e.preventDefault()
      if (e.code === 'ArrowUp') { ejsFocusIdx.value = Math.max(0, ejsFocusIdx.value - 1); return }
      if (e.code === 'ArrowDown') {
        ejsFocusIdx.value = Math.min(getEjsFocusables().length - 1, ejsFocusIdx.value + 1); return
      }
      if (e.code === 'Enter') {
        const items = getEjsFocusables()
        if (items.length) { items[ejsFocusIdx.value]?.click(); ejsFocusIdx.value = 0; void nextTick(applyEjsNavFocus) }
        return
      }
      return
    }
  }

  if (!menuOpen.value) {
    if (e.key === 'Escape') { openMenu(); e.preventDefault() }
    return
  }

  // Achievements panel captures keyboard while open
  if (achievementsOpen.value) {
    if (!['ArrowUp', 'ArrowDown', 'Escape'].includes(e.key)) return
    e.preventDefault()
    if (e.code === 'Escape') { achievementsOpen.value = false; return }
    const list = achievementsData.value?.list
    if (list) {
      if (e.code === 'ArrowUp') { achFocusIdx.value = Math.max(0, achFocusIdx.value - 1); return }
      if (e.code === 'ArrowDown') { achFocusIdx.value = Math.min(list.length - 1, achFocusIdx.value + 1); return }
    }
    return
  }

  // Menu is open — absorb all navigation keys
  if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape', ' '].includes(e.key)) return
  e.preventDefault()

  if (e.code === 'Escape') {
    if (gmFocusArea.value === 'panel') gmFocusArea.value = 'toolbar'
    else closeMenu()
    return
  }

  if (gmFocusArea.value === 'toolbar') {
    if (e.code === 'ArrowLeft') {
      let next = gmToolbarIdx.value - 1
      if (next === 2 && !hasAchievements.value) next--
      gmToolbarIdx.value = Math.max(0, next)
      return
    }
    if (e.code === 'ArrowRight') {
      let next = gmToolbarIdx.value + 1
      if (next === 2 && !hasAchievements.value) next++
      gmToolbarIdx.value = Math.min(GM_TOOLBAR_COUNT - 1, next)
      return
    }
    if ((e.code === 'ArrowUp' || e.code === 'ArrowDown') && activePanel.value) {
      gmFocusArea.value = 'panel'; gmPanelIdx.value = 0; return
    }
    if (e.code === 'Enter' || e.code === 'Space') { activateToolbarItem(gmToolbarIdx.value); return }
  } else {
    if (e.code === 'ArrowUp') {
      if (gmPanelIdx.value > 0) gmPanelIdx.value--
      else gmFocusArea.value = 'toolbar'
      return
    }
    if (e.code === 'ArrowDown') {
      if (gmPanelIdx.value < gmPanelCount.value - 1) gmPanelIdx.value++
      else gmFocusArea.value = 'toolbar'
      return
    }
    if (e.code === 'ArrowLeft') {
      if (activePanel.value === 'state') { stateSlot.value = Math.max(1, stateSlot.value - 1); return }
      if (activePanel.value === 'settings' && gmPanelIdx.value === 4) { setVolumeLevel(Math.max(0, volumeLevel.value - 10)); return }
      gmFocusArea.value = 'toolbar'; return
    }
    if (e.code === 'ArrowRight') {
      if (activePanel.value === 'state') { stateSlot.value = Math.min(5, stateSlot.value + 1); return }
      if (activePanel.value === 'settings' && gmPanelIdx.value === 4) { setVolumeLevel(Math.min(100, volumeLevel.value + 10)); return }
      return
    }
    if (e.code === 'Enter' || e.code === 'Space') { activatePanelItem(gmPanelIdx.value); return }
  }
}

// ── Android back-button / edge-swipe interception ──────────────────────────
// On Android, the hardware back button and the edge-swipe gesture would
// navigate the WebView history and close the game unexpectedly.
// Instead we intercept them to toggle the in-game overlay.
let _androidBackCleanup: (() => void) | null = null
let _hasDummy = false  // true while a dummy history entry is alive

async function setupAndroidBack() {
  try {
    const { Capacitor } = await import('@capacitor/core')
    if (Capacitor.getPlatform() !== 'android') return

    const { App } = await import('@capacitor/app')

    // Push a dummy history entry so the edge-swipe back gesture triggers
    // a popstate event instead of navigating the router away from play.vue.
    history.pushState({ ejsBack: true }, '', location.href)
    _hasDummy = true

    function handlePop() {
      _hasDummy = false
      if (status.value === 'running') {
        menuOpen.value ? closeMenu() : openMenu()
        // Re-push so the next gesture is also intercepted
        history.pushState({ ejsBack: true }, '', location.href)
        _hasDummy = true
      }
    }
    window.addEventListener('popstate', handlePop)

    // Hardware back button (Capacitor's onBackPressed hook)
    const listener = await App.addListener('backButton', () => {
      if (status.value === 'running') {
        menuOpen.value ? closeMenu() : openMenu()
      }
    })

    _androidBackCleanup = () => {
      window.removeEventListener('popstate', handlePop)
      listener.remove()
    }
  } catch { /* not on Android or plugin unavailable */ }
}

async function exit() {
  // Remove Android back interceptors first so they don't re-open the overlay
  if (_androidBackCleanup) {
    _androidBackCleanup()
    _androidBackCleanup = null
  }
  // Pop the dummy history entry before navigating away
  if (_hasDummy) {
    _hasDummy = false
    await new Promise<void>(resolve => {
      window.addEventListener('popstate', () => resolve(), { once: true })
      history.back()
    })
  }
  void router.back()
}

async function startEmulator(s: PlaySession) {
  status.value = 'preparing'
  errorMessage.value = null

  // 1. Make sure the core is downloaded.
  if (!(await isCoreCached(s.core))) {
    status.value = 'downloading'
    try {
      await downloadCore(s.core, (p) => { dlProgress.value = p })
    } catch (err) {
      status.value = 'error'
      errorMessage.value = err instanceof Error ? err.message : String(err)
      return
    }
  }

  // 2. Materialise cached blobs as URLs the EJS loader can fetch.
  const { paths, cleanup } = await buildCorePaths(s.core)
  _coreCleanup = cleanup

  // 3. Materialise the ROM blob.
  _romBlobUrl = URL.createObjectURL(s.romBlob)

  // 4. Configure EmulatorJS globals.
  const w = window as unknown as Record<string, unknown>
  w.EJS_player = '#game'
  w.EJS_gameUrl = _romBlobUrl
  w.EJS_core = s.core
  w.EJS_pathtodata = EJS_CDN_BASE
  // Reset per-system overrides so a previous session's settings don't bleed
  // into the next game when the page is not reloaded (SPA navigation).
  delete w.EJS_controlScheme
  delete w.EJS_VirtualGamepadSettings
  w.EJS_startOnLoaded = true
  w.EJS_gameName = s.romName.replace(/\.[^.]+$/, '')
  w.EJS_paths = paths
  w.EJS_Buttons = {
    playPause: false, restart: false, mute: false, volume: false,
    fullscreen: false, saveState: false, loadState: false,
    screenRecord: false, screenshot: false, saveSavFiles: false,
    loadSavFiles: false, quickSave: false, quickLoad: false,
    exitEmulation: false,
    // Keep these four so callEvent('settings' | 'gamepad' | 'cheat' | 'cacheManager') works.
    settings: true, gamepad: true, cheat: true, cacheManager: true,
  }
  w.EJS_DEBUG_XX = false

  // ── Explicit EJS control-scheme overrides ─────────────────────────────────
  // EJS getCore(true) searches getCores() in insertion order and returns the
  // FIRST scheme key whose array contains the core name.  When a single core
  // (e.g. genesis_plus_gx) serves multiple systems that have DIFFERENT button
  // layouts (SMS vs MD vs GG vs SCD) the first-match is always "segaMS" —
  // only 2 buttons.  Setting EJS_controlScheme before the loader runs makes
  // getControlScheme() return the override string instead of calling getCore().
  const SCHEME_OVERRIDE: Record<string, string> = {
    // Sega Mega Drive / Genesis — needs 6-button layout (A B C X Y Z + Start)
    md:       'segaMD',
    genesis:  'segaMD',
    // Sega CD — same 6-button pad as MD
    scd:      'segaCD',
    // Sega 32X — same 6-button pad as MD
    '32x':    'sega32x',
    // Sega Game Gear — 2 buttons + Start (slightly different from segaMS)
    gg:       'segaGG',
    // These already map correctly but be explicit for safety
    sms:      'segaMS',
    sg1k:     'segaMS',
    sat:      'segaSaturn',
  }
  const schemeOverride = SCHEME_OVERRIDE[s.systemId]
  if (schemeOverride) {
    w.EJS_controlScheme = schemeOverride
  }

  // ── Per-system virtual gamepad overrides ──────────────────────────────────
  // EJS falls through to a generic (SNES-like) layout for any core whose name
  // doesn't match a built-in scheme. PS1 cores get a full DualShock layout here.

  // N64 — EJS built-in scheme uses type:"zone" for BOTH the analog stick and
  // the D-pad, so both look like circular joystick UIs on screen. Override to
  // replace the D-pad zone with a proper cross-shaped type:"dpad". All positions
  // are kept identical to the EJS built-in layout.
  // Fast/Slow must be listed explicitly because EJS only auto-appends them for
  // its own scheme branches, not when VirtualGamepadSettings is provided.
  const n64Cores = ['mupen64plus_next', 'parallel_n64']
  if (n64Cores.includes(s.core)) {
    w.EJS_VirtualGamepadSettings = [
      { type: 'button', text: 'B', id: 'b', location: 'right', left: -10, top:  95, bold: true, input_value: 1 },
      { type: 'button', text: 'A', id: 'a', location: 'right', left:  40, top: 150, bold: true, input_value: 0 },
      // Left panel: analog stick at bottom, D-pad cross at top
      { type: 'zone', id: 'stick', location: 'left', left: '50%', top: '100%', joystickInput: true,  inputValues: [16, 17, 18, 19] },
      { type: 'dpad', id: 'dpad',  location: 'left', left: '50%', top:   '0%', joystickInput: false, inputValues: [4, 5, 6, 7] },
      // Center / top bar
      { type: 'button', text: 'Start', id: 'start', location: 'center', left: 30, top: -10, fontSize: 15, block: true, input_value: 3 },
      { type: 'button', text: 'L', id: 'l', location: 'top', left:  10, top: -40, bold: true, block: true, input_value: 10 },
      { type: 'button', text: 'R', id: 'r', location: 'top', right: 10, top: -40, bold: true, block: true, input_value: 11 },
      { type: 'button', text: 'Z', id: 'z', location: 'top', left:  10,           bold: true, block: true, input_value: 12 },
      // C-buttons (right panel)
      { fontSize: 20, type: 'button', text: 'CU', id: 'cu', location: 'right', left:  25, top: -65, input_value: 23 },
      { fontSize: 20, type: 'button', text: 'CD', id: 'cd', location: 'right', left:  25, top:  15, input_value: 22 },
      { fontSize: 20, type: 'button', text: 'CL', id: 'cl', location: 'right', left: -15, top: -25, input_value: 21 },
      { fontSize: 20, type: 'button', text: 'CR', id: 'cr', location: 'right', left:  65, top: -25, input_value: 20 },
      // Speed controls
      { type: 'button', text: 'Fast', id: 'speed_fast', location: 'center', left: -35, top: 50, fontSize: 15, block: true, input_value: 27 },
      { type: 'button', text: 'Slow', id: 'speed_slow', location: 'center', left:  95, top: 50, fontSize: 15, block: true, input_value: 29 },
    ]
  }

  const psxCores = ['mednafen_psx_hw', 'pcsx_rearmed']
  if (psxCores.includes(s.core)) {
    w.EJS_VirtualGamepadSettings = [
      // ── Face buttons (right panel, upper diamond) ─────────────────────────
      { type: 'button', text: '△', id: 'triangle', location: 'right', left: 40, top:  0,  bold: true, input_value: 9 },
      { type: 'button', text: '□', id: 'square',   location: 'right', left:  0, top: 40,  bold: true, input_value: 1 },
      { type: 'button', text: '○', id: 'circle',   location: 'right', left: 81, top: 40,  bold: true, input_value: 8 },
      { type: 'button', text: '✕', id: 'cross',    location: 'right', left: 40, top: 80,  bold: true, input_value: 0 },
      // ── D-pad (left panel, upper area) ───────────────────────────────────
      { type: 'dpad', id: 'dpad', location: 'left', left: '50%', top: '28%', joystickInput: false, inputValues: [4, 5, 6, 7] },
      // ── Left analog stick (left panel, lower area) ────────────────────────
      { type: 'zone', id: 'lstick', location: 'left', left: '50%', top: '72%', joystickInput: true, inputValues: [16, 17, 18, 19] },
      // ── Right analog stick (right panel, lower area) ──────────────────────
      { type: 'zone', id: 'rstick', location: 'right', left: '50%', top: '72%', joystickInput: true, inputValues: [20, 21, 22, 23] },
      // ── Shoulder buttons ─────────────────────────────────────────────────
      { type: 'button', text: 'L1', id: 'l1', location: 'left',  left: 3,  top: -55,  bold: true, block: true, input_value: 10 },
      { type: 'button', text: 'L2', id: 'l2', location: 'left',  left: 3,  top: -100, bold: true, block: true, input_value: 12 },
      { type: 'button', text: 'R1', id: 'r1', location: 'right', right: 3, top: -55,  bold: true, block: true, input_value: 11 },
      { type: 'button', text: 'R2', id: 'r2', location: 'right', right: 3, top: -100, bold: true, block: true, input_value: 13 },
      // ── L3 / R3 — below the analog zones, in their respective panels ──────
      { type: 'button', text: 'L3', id: 'l3', location: 'left',  left: 3,  top: 148,  fontSize: 13, input_value: 14 },
      { type: 'button', text: 'R3', id: 'r3', location: 'right', right: 3, top: 148,  fontSize: 13, input_value: 15 },
      // ── Start / Select ───────────────────────────────────────────────────
      { type: 'button', text: 'Start',  id: 'start',  location: 'center', left:  60, fontSize: 15, block: true, input_value: 3 },
      { type: 'button', text: 'Select', id: 'select', location: 'center', left:  -5, fontSize: 15, block: true, input_value: 2 },
      // ── Speed controls ───────────────────────────────────────────────────
      { type: 'button', text: 'Fast', id: 'speed_fast', location: 'center', left: -35, top: 50, fontSize: 15, block: true, input_value: 27 },
      { type: 'button', text: 'Slow', id: 'speed_slow', location: 'center', left:  95, top: 50, fontSize: 15, block: true, input_value: 29 },
    ]
  }

  // Atari 5200 — "atari5200" is not a scheme EJS recognises in setVirtualGamepad,
  // so it falls to the generic SNES-like else block.  Override with a simple
  // joystick + fire layout that matches the real 5200 controller.
  if (s.core === 'a5200') {
    w.EJS_VirtualGamepadSettings = [
      // Two fire buttons (left side = Button 2, right side = Button 1/Fire)
      { type: 'button', text: 'Fire',   id: 'fire',  location: 'right', left:  0, top: 40, bold: true, input_value: 0 },
      { type: 'button', text: 'Fire 2', id: 'fire2', location: 'right', left: 81, top: 40, bold: true, input_value: 8 },
      { type: 'zone',   id: 'stick', location: 'left', left: '50%', top: '50%', joystickInput: true, inputValues: [16, 17, 18, 19] },
      { type: 'button', text: 'Start',  id: 'start',  location: 'center', left:  60, fontSize: 15, block: true, input_value: 3 },
      { type: 'button', text: 'Pause',  id: 'pause',  location: 'center', left:  -5, fontSize: 15, block: true, input_value: 2 },
      { type: 'button', text: 'Reset',  id: 'reset',  location: 'center', left:  -35, top: 50, fontSize: 15, block: true, input_value: 9 },
      { type: 'button', text: 'Fast',   id: 'speed_fast', location: 'center', left: 95, top: 50, fontSize: 15, block: true, input_value: 27 },
    ]
  }

  // Neo Geo — 4-button horizontal layout (A B C D) + 8-way joystick
  if (s.systemId === 'neogeo') {
    w.EJS_VirtualGamepadSettings = [
      // Right panel: 4 buttons in horizontal line (A B C D)
      { type: 'button', text: 'A', id: 'a', location: 'right', left:  0, top: 35, bold: true, input_value: 8  },
      { type: 'button', text: 'B', id: 'b', location: 'right', left: 40, top: 35, bold: true, input_value: 0  },
      { type: 'button', text: 'C', id: 'c', location: 'right', left: 81, top: 35, bold: true, input_value: 10 },
      { type: 'button', text: 'D', id: 'd', location: 'right', left: 122, top: 35, bold: true, input_value: 1 },
      // 8-way arcade joystick (digital, not analog — zone with joystickInput:false allows diagonals)
      { type: 'zone', id: 'joystick', location: 'left', left: '50%', top: '50%', joystickInput: false, inputValues: [4, 5, 6, 7] },
      // Center: Coin (=Select), Start
      { type: 'button', text: 'Coin',  id: 'coin',  location: 'center', left:  -5, fontSize: 15, block: true, input_value: 2 },
      { type: 'button', text: 'Start', id: 'start', location: 'center', left:  60, fontSize: 15, block: true, input_value: 3 },
      { type: 'button', text: 'Fast', id: 'speed_fast', location: 'center', left: -35, top: 50, fontSize: 15, block: true, input_value: 27 },
      { type: 'button', text: 'Slow', id: 'speed_slow', location: 'center', left:  95, top: 50, fontSize: 15, block: true, input_value: 29 },
    ]
  }
  // Arcade / FBNeo / MAME — "arcade" and "mame" scheme keys have no dedicated
  // virtual gamepad layout in EJS (falls to generic else which uses a zone, not
  // a D-pad).  Provide a proper D-pad + 6-button arcade layout (Street Fighter style).
  else {
    const arcadeCores = ['fbneo', 'fbalpha2012_cps1', 'fbalpha2012_cps2', 'mame2003_plus', 'mame2003']
    if (arcadeCores.includes(s.core)) {
      w.EJS_VirtualGamepadSettings = [
        // Right panel: 3-button top row (Y X Z) + 3-button bottom row (B A C)
        { type: 'button', text: 'Y', id: 'y', location: 'right', left:  0, top:  0, bold: true, input_value: 9  },
        { type: 'button', text: 'X', id: 'x', location: 'right', left: 40, top:  0, bold: true, input_value: 1  },
        { type: 'button', text: 'Z', id: 'z', location: 'right', left: 81, top:  0, bold: true, input_value: 11 },
        { type: 'button', text: 'B', id: 'b', location: 'right', left:  0, top: 70, bold: true, input_value: 0  },
        { type: 'button', text: 'A', id: 'a', location: 'right', left: 40, top: 70, bold: true, input_value: 8  },
        { type: 'button', text: 'C', id: 'c', location: 'right', left: 81, top: 70, bold: true, input_value: 10 },
        // D-pad
        { type: 'dpad', id: 'dpad', location: 'left', left: '50%', top: '50%', joystickInput: false, inputValues: [4, 5, 6, 7] },
        // Center: Coin (=Select), Start
        { type: 'button', text: 'Coin',  id: 'coin',  location: 'center', left:  -5, fontSize: 15, block: true, input_value: 2 },
        { type: 'button', text: 'Start', id: 'start', location: 'center', left:  60, fontSize: 15, block: true, input_value: 3 },
        { type: 'button', text: 'Fast', id: 'speed_fast', location: 'center', left: -35, top: 50, fontSize: 15, block: true, input_value: 27 },
        { type: 'button', text: 'Slow', id: 'speed_slow', location: 'center', left:  95, top: 50, fontSize: 15, block: true, input_value: 29 },
      ]
    }
  }

  // EJS detects mobile via `navigator.maxTouchPoints > 0` and `'ontouchstart' in window`.
  // On Tauri desktop both are false so the virtual gamepad is never created.
  // Faking touch detection BEFORE the loader script runs makes EJS build the
  // virtual gamepad DOM. On real Android/iOS touch is already present, so this
  // is a no-op there. On Tauri desktop it enables the gamepad — acceptable because
  // the primary Tauri use-case is portrait/touch-screen devices.
  if (!('ontouchstart' in window)) {
    ; (w as Record<string, unknown>).ontouchstart = null   // property existence triggers EJS mobile mode
  }
  // Hide EJS native toolbar (we provide our own UI) while keeping button handlers alive.
  w.EJS_onGameStart = () => {
    const style = document.createElement('style')
    style.id = 'ejs-hide-controls'
    // Hide the EJS native toolbar — we provide our own UI.
    // Use visibility:hidden (not display:none) so absolutely-positioned child
    // panels (settingsMenu, etc.) can still calculate their size & position.
    style.textContent = `
      /* ── EJS native toolbar: hidden but children keep layout ── */
      #game .ejs_menu_bar { visibility: hidden !important; pointer-events: none !important; }
      #game .ejs_menu_bar .ejs_settings_parent { visibility: visible !important; pointer-events: auto !important; }
      #game .ejs_virtualGamepad_open { display: none !important; }

      /* ── Dark theme: base font / color ── */
      #game .ejs_popup_container,
      #game .ejs_settings_parent {
        font-family: 'ClashGroteskLocal','ClashGrotesk',-apple-system,sans-serif !important;
        color: rgba(255,255,255,0.92) !important;
      }

      /* ── Popup containers (Gamepad Config, Cheats, Cache Manager) ── */
      /* .ejs_popup_container is a FULL-SCREEN overlay (height:100%, width:100%);
         do NOT add border-radius/border/box-shadow — only change background/color */
      #game .ejs_popup_container {
        backdrop-filter: blur(18px) saturate(160%);
        -webkit-backdrop-filter: blur(18px) saturate(160%);
        background: rgba(255,255,255,0.12) !important;
      }
      #game .ejs_popup_container > h4 {
        color: rgba(255,255,255,0.95) !important;
        font-weight: 600 !important;
        border-bottom: 1px solid rgba(255,255,255,0.08) !important;
        padding: 16px 20px 12px !important;
        margin: 0 !important;
      }
      /* EJS uses height:calc(100% - 130px) on the body — do NOT set max-height */
      #game .ejs_popup_body {
        padding: 12px 16px !important;
        overflow-y: auto !important;
      }
      #game .ejs_popup_container > .ejs_button {
        background: rgba(255,255,255,0.08) !important;
        color: rgba(255,255,255,0.9) !important;
        border: 1px solid rgba(255,255,255,0.12) !important;
        border-radius: 10px !important;
        padding: 8px 18px !important;
        margin: 4px 6px !important;
        cursor: pointer !important;
      }
      #game .ejs_popup_container > .ejs_button:hover { background: rgba(255,255,255,0.14) !important; }

      /* ── Settings panel ── */
      #game .ejs_settings_parent {
        background: rgba(255,255,255,0.12) !important;
        border: 1px solid rgba(255,255,255,0.1) !important;
        border-radius: 16px !important;
        box-shadow: 0 16px 48px rgba(0,0,0,0.8) !important;
      }
      #game .ejs_settings_main_bar {
        color: rgba(255,255,255,0.85) !important;
        border-bottom: 1px solid rgba(255,255,255,0.06) !important;
        padding: 10px 14px !important;
        cursor: pointer !important;
      }
      #game .ejs_settings_main_bar:hover { background: rgba(255,255,255,0.07) !important; }
      #game .ejs_settings_main_bar_selected { color: rgba(255,255,255,0.45) !important; font-size: 11px !important; }
      #game .ejs_back_button {
        background: transparent !important;
        color: rgba(255,255,255,0.7) !important;
        border: none !important;
        padding: 8px 14px !important;
        cursor: pointer !important;
        font-family: inherit !important;
      }
      #game .ejs_back_button:hover { color: #fff !important; }
      #game .ejs_menu_text_a { color: rgba(255,255,255,0.92) !important; }
      #game .ejs_option_row {
        background: rgba(255,255,255,0.04) !important;
        color: rgba(255,255,255,0.8) !important;
        border: none !important;
        border-radius: 8px !important;
        padding: 9px 12px !important;
        margin: 2px 0 !important;
        cursor: pointer !important;
        width: 100% !important;
        text-align: left !important;
        font-family: inherit !important;
      }
      #game .ejs_option_row:hover { background: rgba(255,255,255,0.09) !important; }
      #game .ejs_option_row_selected {
        background: rgba(26,175,255,0.18) !important;
        color: #fff !important;
        font-weight: 500 !important;
      }

      /* ── Gamepad config panel ── */
      #game .ejs_control_player_bar {
        background: rgba(255,255,255,0.04) !important;
        border-bottom: 1px solid rgba(255,255,255,0.08) !important;
        list-style: none !important;
        margin: 0 0 8px !important;
        padding: 0 !important;
        display: flex !important;
      }
      #game .ejs_control_player_bar li a {
        color: rgba(255,255,255,0.6) !important;
        padding: 8px 14px !important;
        display: block !important;
        text-decoration: none !important;
      }
      #game .ejs_control_player_bar .ejs_control_selected a {
        color: rgba(26,175,255,1) !important;
        border-bottom: 2px solid rgba(26,175,255,1) !important;
      }
      #game .ejs_control_bar { border-bottom: 1px solid rgba(255,255,255,0.05) !important; }
      #game .ejs_control_set_button {
        background: rgba(255,255,255,0.09) !important;
        color: rgba(255,255,255,0.85) !important;
        border-radius: 6px !important;
        padding: 3px 10px !important;
        text-decoration: none !important;
        font-size: 11px !important;
        cursor: pointer !important;
      }
      #game .ejs_control_set_button:hover { background: rgba(255,255,255,0.16) !important; }
      #game .ejs_control_body input[type="text"] {
        background: rgba(255,255,255,0.07) !important;
        color: rgba(255,255,255,0.85) !important;
        border: 1px solid rgba(255,255,255,0.12) !important;
        border-radius: 5px !important;
      }
      #game .ejs_gamepad_dropdown {
        background: rgba(30,32,42,1) !important;
        color: rgba(255,255,255,0.85) !important;
        border: 1px solid rgba(255,255,255,0.12) !important;
        border-radius: 6px !important;
      }

      /* ── Cheats panel ── */
      #game .ejs_cheat_header { border-bottom: 1px solid rgba(255,255,255,0.08) !important; }
      #game .ejs_cheat_heading { color: rgba(255,255,255,0.95) !important; }
      #game .ejs_cheat_close {
        background: rgba(255,255,255,0.07) !important;
        color: rgba(255,255,255,0.7) !important;
        border: none !important;
        border-radius: 8px !important;
        cursor: pointer !important;
      }
      #game .ejs_cheat_close:hover { background: rgba(255,255,255,0.14) !important; color: #fff !important; }
      #game .ejs_cheat_row {
        border-bottom: 1px solid rgba(255,255,255,0.05) !important;
        padding: 6px 0 !important;
        color: rgba(255,255,255,0.85) !important;
      }
      #game .ejs_cheat_row label { cursor: pointer !important; }
      #game .ejs_cheat_row_button { color: rgba(255,255,255,0.4) !important; cursor: pointer !important; }
      #game .ejs_cheat_row_button:hover { color: rgba(255,100,100,0.9) !important; }
      #game .ejs_cheat_code,
      #game .ejs_cheat_parent textarea,
      #game .ejs_cheat_parent input[type="text"],
      #game .ejs_cheat_parent select {
        background: rgba(255,255,255,0.07) !important;
        color: rgba(255,255,255,0.85) !important;
        border: 1px solid rgba(255,255,255,0.12) !important;
        border-radius: 6px !important;
      }
      #game .ejs_button_button {
        background: rgba(255,255,255,0.08) !important;
        color: rgba(255,255,255,0.9) !important;
        border: 1px solid rgba(255,255,255,0.12) !important;
        border-radius: 8px !important;
        padding: 7px 16px !important;
        cursor: pointer !important;
        font-family: inherit !important;
      }
      #game .ejs_button_button:hover { background: rgba(255,255,255,0.14) !important; }

      /* ── Scrollbars ── */
      #game .ejs_popup_body::-webkit-scrollbar,
      #game .ejs_settings_transition::-webkit-scrollbar { width: 4px !important; }
      #game .ejs_popup_body::-webkit-scrollbar-track,
      #game .ejs_settings_transition::-webkit-scrollbar-track { background: transparent !important; }
      #game .ejs_popup_body::-webkit-scrollbar-thumb,
      #game .ejs_settings_transition::-webkit-scrollbar-thumb {
        background: rgba(255,255,255,0.2) !important;
        border-radius: 2px !important;
      }

      /* ── Gamepad/keyboard nav focus highlight ── */
      #game .ejs-nav-focus {
        outline: 2px solid rgba(26,175,255,0.85) !important;
        outline-offset: 2px !important;
        border-radius: 8px !important;
        background: rgba(26,175,255,0.12) !important;
      }
    `
    document.head.appendChild(style)
    // Override L/R shoulder labels and set data-label on all bottom bar buttons.
    // Labels are rendered via CSS ::after so they stay resize-proof.
    ;(function ensureGamepadLabels() {
      const labelMap: Record<string, string> = {
        b_l:           'L',
        b_r:           'R',
        b_start:       'Start',
        b_select:      'Select',
        b_speed_fast:  '+',
        b_speed_slow:  '−',
      }
      function applyAll() {
        const host = document.getElementById('game')
        if (!host) return false
        let ok = false
        for (const [cls, label] of Object.entries(labelMap)) {
          host.querySelectorAll<HTMLElement>(`.${cls}`).forEach(el => {
            // L and R are shown as innerText on the pill itself
            if (cls === 'b_l' || cls === 'b_r') {
              el.innerText = label
            } else {
              // All others: hide the pill text (font-size:0) and show via ::after
              el.dataset.label = label
            }
            ok = true
          })
        }
        return ok
      }
      if (applyAll()) return
      const host = document.getElementById('game') || document.body
      const obs = new MutationObserver(() => { if (applyAll()) obs.disconnect() })
      obs.observe(host, { childList: true, subtree: true })
      setTimeout(() => obs.disconnect(), 2500)
    })()
    status.value = 'running'
    _playtimeTimer && clearInterval(_playtimeTimer)
    _playtimeTimer = setInterval(() => { playtimeMs.value += 1000 }, 1000)
    recordPlay(s.systemId, s.romName, s.systemName)
    // Fetch full RA achievements so the trophy button + list work regardless
    // of whether the user opened the achievements tab on the game detail page.
    if (!raGameData.value) {
      const title = s.gameMeta?.title ?? s.romName.replace(/\.[^.]+$/, '')
      void fetchGameAchievementsDetailed(s.systemId, title).then(d => { raGameData.value = d })
    }
  }

  // 5. Resolve loader URL — prefer the cached offline copy, fall back to CDN.
  _loaderBlobUrl = await buildLoaderBlobUrl()
  const loaderSrc = _loaderBlobUrl ?? `${EJS_CDN_BASE}loader.js`

  // 6. Inject the loader script.
  status.value = 'launching'
  const existing = document.getElementById('ejs-loader-script') as HTMLScriptElement | null
  if (existing) existing.remove()

  await new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.id = 'ejs-loader-script'
    script.src = loaderSrc
    script.async = true
    script.onload = () => resolve()
    script.onerror = () => {
      // If the cached blob URL failed for some reason, retry from CDN once.
      if (loaderSrc !== `${EJS_CDN_BASE}loader.js`) {
        const fallback = document.createElement('script')
        fallback.id = 'ejs-loader-script'
        fallback.src = `${EJS_CDN_BASE}loader.js`
        fallback.async = true
        fallback.onload = () => resolve()
        fallback.onerror = () => reject(new Error('Failed to load EmulatorJS loader'))
        script.replaceWith(fallback)
      } else {
        reject(new Error('Failed to load EmulatorJS loader from CDN'))
      }
    }
    document.body.appendChild(script)
  }).catch((err) => {
    status.value = 'error'
    errorMessage.value = err instanceof Error ? err.message : String(err)
  })
  // status stays 'launching' until EJS_onGameStart fires.
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  void setupAndroidBack()
  const s = takePlaySession()
  if (!s) {
    status.value = 'missing'
    return
  }
  session.value = s
  savedPlaytimeMs.value = getStoredPlaytime(s.systemId, s.romName)
  void startEmulator(s)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  if (_androidBackCleanup) { _androidBackCleanup(); _androidBackCleanup = null }
  _playtimeTimer && clearInterval(_playtimeTimer)
  // Persist the time played this session
  if (session.value && playtimeMs.value > 0) {
    addStoredPlaytime(session.value.systemId, session.value.romName, playtimeMs.value)
  }
  document.getElementById('ejs-hide-controls')?.remove()

  if (_romBlobUrl) URL.revokeObjectURL(_romBlobUrl)
  if (_loaderBlobUrl) URL.revokeObjectURL(_loaderBlobUrl)
  if (_coreCleanup) _coreCleanup()

  // Tear down EmulatorJS so a subsequent launch starts fresh.
  const w = window as unknown as Record<string, unknown>
  const ejs = w.EJS_emulator as { callEvent?: (e: string) => void; destroy?: () => void } | undefined
  try { ejs?.callEvent?.('exit') } catch { /* ignore */ }
  try { ejs?.destroy?.() } catch { /* ignore */ }
  for (const key of [
    'EJS_player', 'EJS_gameUrl', 'EJS_core', 'EJS_pathtodata', 'EJS_startOnLoaded',
    'EJS_gameName', 'EJS_paths', 'EJS_Buttons', 'EJS_DEBUG_XX', 'EJS_emulator',
    'EJS_onGameStart',
  ]) delete w[key]
  const script = document.getElementById('ejs-loader-script')
  if (script) script.remove()
  const host = document.getElementById('game')
  if (host) host.innerHTML = ''
})
</script>

<template>
  <main class="play-page">
      <div id="custom-game-overlay" class="custom-overlay-bar"></div>

  <img id="custom-game-overlay-logo" src="/etern-logotype.png" alt="logo" class="custom-overlay-logo" />
    <!-- EmulatorJS attaches its UI here. -->
<div id="game" class="play-host">



</div>

    <!-- Frostglass loading card — visible until EJS fires game-start -->
    <div v-if="status !== 'running' && status !== 'error' && status !== 'missing'" class="play-launch-overlay">
      <div class="play-launch-card">
        <div class="play-launch-spinner" />
        <h2 class="play-launch-title">Starting game…</h2>
        <p class="play-launch-sub">
          <template v-if="status === 'preparing'">Preparing…</template>
          <template v-else-if="status === 'downloading'">
            Downloading core…
            <template v-if="dlProgress">
              ({{ Math.round((dlProgress.loaded / Math.max(1, dlProgress.total)) * 100) }}%)
            </template>
          </template>
          <template v-else-if="status === 'launching'">Loading game…</template>
        </p>
        <div v-if="status === 'downloading' && dlProgress" class="play-launch-progress">
          <div class="play-launch-track">
            <div class="play-launch-bar"
              :style="{ width: `${Math.round((dlProgress.loaded / Math.max(1, dlProgress.total)) * 100)}%` }" />
          </div>
        </div>
      </div>
    </div>

    <!-- Floating menu button (shown when game is running and menu is closed) -->
    <button v-if="status === 'running' && !menuOpen" class="play-menu-fab" type="button" title="Menu (Esc)"
      @click="openMenu">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"
        stroke-linecap="round">
        <line x1="3" y1="6" x2="21" y2="6" />
        <line x1="3" y1="12" x2="21" y2="12" />
        <line x1="3" y1="18" x2="21" y2="18" />
      </svg>
    </button>

    <!-- ── In-game menu overlay ─────────────────────────────────────────── -->
    <Transition name="gm-fade">
      <div v-if="menuOpen && status === 'running'" class="gm-overlay" role="dialog" aria-modal="true">

        <!-- Main scroll area -->
        <div class="gm-main">

          <!-- Top row: cover badge (left) + achievement card (right) -->
          <div class="gm-top-row">
            <div class="gm-cover-badge">
              <img v-if="session?.gameMeta?.coverUrl" :src="session.gameMeta.coverUrl" class="gm-cover-img"
                alt="Cover" />
              <div v-else class="gm-cover-placeholder">{{ gameTitle.charAt(0).toUpperCase() }}</div>
            </div>

            <div v-if="achievementsData" class="gm-ach-card">
              <img v-if="session?.gameMeta?.coverUrl" :src="session.gameMeta.coverUrl" class="gm-ach-thumb" alt="" />
              <div class="gm-ach-info">
                <p class="gm-ach-label">Last achievement</p>
                <p class="gm-ach-date">{{ fmtDate(achievementsData.lastDate) || 'None yet' }}</p>
                <div class="gm-ach-counts">
                  <span>{{ achievementsData.earned }}/{{ achievementsData.total }} achievements</span>
                  <span>{{ achievementsData.points }} pts</span>
                </div>
                <div class="gm-ach-bar-track">
                  <div class="gm-ach-bar-fill"
                    :style="{ width: `${Math.round((achievementsData.earned / Math.max(1, achievementsData.total)) * 100)}%` }" />
                </div>
              </div>
            </div>
          </div>

          <!-- Content row: title+description (left) + active panel (right) -->
          <div class="gm-content-row">
            <div v-show="showGameInfo" class="gm-game-info">
              <h1 class="gm-game-title">{{ gameTitle }}</h1>
              <p v-if="session?.gameMeta?.description" class="gm-game-desc">{{ session.gameMeta.description }}</p>
            </div>

            <!-- Right panel (State or Settings) -->
            <Transition name="gm-panel-slide">
              <div v-if="activePanel" class="gm-panel">

                <!-- State panel -->
                <template v-if="activePanel === 'state'">
                  <p class="gm-panel-head">Save slot</p>
                  <!-- Slot row — idx 0: Left/Right changes slot -->
                  <div :class="['gm-slot-row', gmFocusArea === 'panel' && gmPanelIdx === 0 && 'gm-focused-row']"
                    @click="gmFocusArea = 'panel'; gmPanelIdx = 0">
                    <button v-for="s in 5" :key="s" class="gm-slot-btn" :class="{ active: stateSlot === s }"
                      @click.stop="stateSlot = s">{{ s }}</button>
                  </div>
                  <!-- Save State — idx 1 -->
                  <button :class="['gm-panel-action', gmFocusArea === 'panel' && gmPanelIdx === 1 && 'gm-focused']"
                    @click="doSaveState()">
                    <svg class="gm-pa-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                      stroke-width="2">
                      <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
                      <polyline points="17 21 17 13 7 13 7 21" />
                      <polyline points="7 3 7 8 15 8" />
                    </svg>
                    <span>{{ t('play.overlay.saveState') }}</span>
                    <span class="gm-pa-arrow">›</span>
                  </button>
                  <!-- Load State — idx 2 -->
                  <button :class="['gm-panel-action', gmFocusArea === 'panel' && gmPanelIdx === 2 && 'gm-focused']"
                    @click="doLoadState()">
                    <svg class="gm-pa-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                      stroke-width="2">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                      <polyline points="7 10 12 15 17 10" />
                      <line x1="12" y1="15" x2="12" y2="3" />
                    </svg>
                    <span>{{ t('play.overlay.loadState') }}</span>
                    <span class="gm-pa-arrow">›</span>
                  </button>
                </template>

                <!-- Settings panel -->
                <template v-else-if="activePanel === 'settings'">
                  <!-- Gamepad Config — idx 0 -->
                  <button :class="['gm-panel-action', gmFocusArea === 'panel' && gmPanelIdx === 0 && 'gm-focused']"
                    @click="openGamepadConfig">
                    <svg class="gm-pa-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                      stroke-width="2">
                      <rect x="2" y="7" width="20" height="15" rx="3" />
                      <polyline points="12 7 12 3" />
                      <line x1="8" y1="12" x2="8" y2="12" />
                      <line x1="16" y1="12" x2="16" y2="12" />
                      <line x1="12" y1="10" x2="12" y2="14" />
                    </svg>
                    <span>{{ t('play.overlay.gamepadConfig') }}</span>
                    <span class="gm-pa-arrow">›</span>
                  </button>
                  <!-- Cheats — idx 1 -->
                  <button :class="['gm-panel-action', gmFocusArea === 'panel' && gmPanelIdx === 1 && 'gm-focused']"
                    @click="openCheats">
                    <svg class="gm-pa-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                      stroke-width="2">
                      <polygon
                        points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                    </svg>
                    <span>{{ t('play.overlay.cheats') }}</span>
                    <span class="gm-pa-arrow">›</span>
                  </button>
                  <!-- Cache Manager — idx 2 -->
                  <button :class="['gm-panel-action', gmFocusArea === 'panel' && gmPanelIdx === 2 && 'gm-focused']"
                    @click="openCacheManager">
                    <svg class="gm-pa-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                      stroke-width="2">
                      <ellipse cx="12" cy="5" rx="9" ry="3" />
                      <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
                      <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
                    </svg>
                    <span>{{ t('play.overlay.cacheManager') }}</span>
                    <span class="gm-pa-arrow">›</span>
                  </button>
                  <div class="gm-panel-divider" />
                  <!-- Mute — idx 3 -->
                  <div :class="['gm-panel-toggle', gmFocusArea === 'panel' && gmPanelIdx === 3 && 'gm-focused']"
                    @click="toggleMute">
                    <span>{{ t('play.overlay.mute') }}</span>
                    <div class="gm-toggle-switch" :class="{ on: isMuted }">
                      <div class="gm-toggle-knob" />
                    </div>
                  </div>
                  <!-- Volume — idx 4: Left/Right to adjust -->
                  <div :class="['gm-panel-slider', gmFocusArea === 'panel' && gmPanelIdx === 4 && 'gm-focused']">
                    <span>{{ t('play.overlay.volume') }}</span>
                    <input type="range" min="0" max="100" :value="volumeLevel" class="gm-volume-slider"
                      :disabled="isMuted" @input="setVolumeLevel(+($event.target as HTMLInputElement).value)" />
                    <span class="gm-vol-pct">{{ volumeLevel }}%</span>
                  </div>
                  <div class="gm-panel-divider" />
                  <!-- Context Menu — idx 5 -->
                  <button :class="['gm-panel-action', gmFocusArea === 'panel' && gmPanelIdx === 5 && 'gm-focused']"
                    @click="openContextMenu">
                    <svg class="gm-pa-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                      stroke-width="2">
                      <circle cx="12" cy="12" r="3" />
                      <path
                        d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                    </svg>
                    <span>{{ t('play.overlay.settings') }}</span>
                    <span class="gm-pa-arrow">›</span>
                  </button>
                </template>

              </div>
            </Transition>
          </div>
        </div>

        <!-- Achievements floating panel -->
        <Transition name="gm-fade">
          <div v-if="achievementsOpen" class="gm-ach-float-backdrop" @click="achievementsOpen = false" />
        </Transition>
        <Transition name="gm-panel-slide">
          <div v-if="achievementsOpen && achievementsData" class="gm-ach-float">
            <!-- Header -->
            <div class="gm-ach-float-header">
              <img src="/play/trophy.svg" width="18" height="18" alt="" />
              <span>{{ t('play.overlay.achievements') }}</span>
              <button class="gm-ach-float-close" @click="achievementsOpen = false">✕</button>
            </div>

            <!-- Progress summary -->
            <div class="gm-ach-float-summary">
              <div class="gm-ach-float-counts">
                <span class="gm-ach-float-earned">{{ achievementsData.earned }}</span>
                <span class="gm-ach-float-sep">/</span>
                <span class="gm-ach-float-total">{{ achievementsData.total }}</span>
                <span class="gm-ach-float-label">{{ t('play.overlay.unlocked') }}</span>
                <span class="gm-ach-float-pts">· {{ achievementsData.points }} pts</span>
              </div>
              <div class="gm-ach-bar-track gm-ach-float-bar">
                <div class="gm-ach-bar-fill"
                  :style="{ width: `${Math.round((achievementsData.earned / Math.max(1, achievementsData.total)) * 100)}%` }" />
              </div>
            </div>

            <!-- Achievement list -->
            <ul v-if="achievementsData.list" ref="achListRef" class="gm-ach-list">
              <li v-for="(ach, i) in achievementsData.list" :key="ach.id"
                :class="['gm-ach-item', (ach.earnedAt || ach.earnedAtHardcore) && 'gm-ach-item--earned', i === achFocusIdx && 'gm-ach-item--focused']">
                <div class="gm-ach-item-badge">
                  <img v-if="ach.badgeUrl" :src="ach.badgeUrl" width="44" height="44" alt="" />
                  <div v-else class="gm-ach-item-badge-placeholder">?</div>
                  <svg v-if="ach.earnedAt || ach.earnedAtHardcore" class="gm-ach-item-check" width="16" height="16"
                    viewBox="0 0 24 24" fill="none">
                    <circle cx="12" cy="12" r="12" fill="#22c55e" />
                    <polyline points="5 12 10 17 19 7" stroke="#fff" stroke-width="2.5" stroke-linecap="round"
                      stroke-linejoin="round" />
                  </svg>
                </div>
                <div class="gm-ach-item-info">
                  <p class="gm-ach-item-title">{{ ach.title }}</p>
                  <p class="gm-ach-item-desc">{{ ach.description }}</p>
                </div>
                <div class="gm-ach-item-pts">{{ ach.points }}<span>{{ t('play.overlay.pts') }}</span></div>
              </li>
            </ul>

            <!-- Fallback when list isn't loaded yet -->
            <div v-else class="gm-ach-float-loading">
              <div class="gm-ach-float-spinner" />
              <span>{{ t('play.overlay.loading') }}</span>
            </div>
          </div>
        </Transition>

        <!-- Bottom toolbar -->
        <div class="gm-toolbar">
          <div class="gm-toolbar-left">
            <!-- Exit (idx 0) -->
            <button :class="['gm-btn', 'gm-btn--exit', gmFocusArea === 'toolbar' && gmToolbarIdx === 0 && 'gm-focused']"
              :title="t('play.overlay.exit')" @click="exit">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                stroke-linecap="round" stroke-linejoin="round">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
            </button>
            <!-- Restart (idx 1) -->
            <button :class="['gm-btn', gmFocusArea === 'toolbar' && gmToolbarIdx === 1 && 'gm-focused']"
              :title="t('play.overlay.restart')" @click="doRestart">
              <img src="/play/reset.svg" width="17" height="17" alt="" />
              <span>{{ t('play.overlay.restart') }}</span>
            </button>
            <!-- Achievements (idx 2) -->
            <button v-show="hasAchievements"
              :class="['gm-btn', achievementsOpen && 'gm-btn--active', gmFocusArea === 'toolbar' && gmToolbarIdx === 2 && 'gm-focused']"
              :title="t('play.overlay.achievements')" @click="achievementsOpen = !achievementsOpen; activePanel = null">
              <img src="/play/trophy.svg" width="17" height="17" alt="" />
            </button>
          </div>

          <div class="gm-toolbar-right">
            <!-- Pause / Play (idx 3) -->
            <button :class="['gm-btn', gmFocusArea === 'toolbar' && gmToolbarIdx === 3 && 'gm-focused']"
              :title="isPaused ? t('play.overlay.resume') : t('play.overlay.pause')" @click="togglePause">
              <svg v-if="!isPaused" width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
                <rect x="6" y="4" width="4" height="16" rx="1" />
                <rect x="14" y="4" width="4" height="16" rx="1" />
              </svg>
              <svg v-else width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
                <polygon points="5 3 19 12 5 21 5 3" />
              </svg>
            </button>
            <!-- State (idx 4) -->
            <button
              :class="['gm-btn', activePanel === 'state' && 'gm-btn--active', gmFocusArea === 'toolbar' && gmToolbarIdx === 4 && 'gm-focused']"
              :title="t('play.overlay.titleState')" @click="togglePanel('state')">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                stroke-linecap="round" stroke-linejoin="round">
                <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
                <polyline points="17 21 17 13 7 13 7 21" />
                <polyline points="7 3 7 8 15 8" />
              </svg>
              <span>{{ t('play.overlay.state') }}</span>
            </button>
            <!-- Settings (idx 5) -->
            <button
              :class="['gm-btn', activePanel === 'settings' && 'gm-btn--active', gmFocusArea === 'toolbar' && gmToolbarIdx === 5 && 'gm-focused']"
              :title="t('play.overlay.titleSettings')" @click="togglePanel('settings')">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="3" />
                <path
                  d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </button>
            <!-- Fullscreen (idx 6) -->
            <button :class="['gm-btn', gmFocusArea === 'toolbar' && gmToolbarIdx === 6 && 'gm-focused']"
              :title="t('play.overlay.fullscreen')" @click="doFullscreen">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                stroke-linecap="round" stroke-linejoin="round">
                <path
                  d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
              </svg>
            </button>
          </div>
        </div>

        <!-- Status bar -->
        <div class="gm-statusbar">
          <div class="gm-statusbar-left">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
            <span>{{ t('play.overlay.total') }} {{ playtimeLabel }}</span>
            <template v-if="tooMuchScreenTime">
              <span class="gm-status-sep">|</span>
              <span class="gm-status-warning">{{ t('play.overlay.screenTimeWarning') }}</span>
              <button class="gm-go-outside" @click="closeMenu">{{ t('play.overlay.goOutside') }}</button>
            </template>
          </div>
          <div class="gm-statusbar-hints">
            <template v-if="ejsPanel !== null || achievementsOpen">
              <span>
                <HintGlyph action="confirm" /> {{ t('hints.select') }}
              </span>
              <span>
                <HintGlyph action="cancel" /> {{ t('play.overlay.close') }}
              </span>
            </template>
            <template v-else>
              <span>
                <HintGlyph action="confirm" /> {{ t('hints.select') }}
              </span>
              <span>
                <HintGlyph action="cancel" /> {{ t('hints.back') }}
              </span>
            </template>
          </div>
        </div>

      </div>
    </Transition>

    <!-- Error / missing overlays -->
    <div v-if="status === 'missing'" class="play-overlay play-overlay--error">
      <p>No game to play.</p>
      <button class="play-retry" type="button" @click="exit">Back</button>
    </div>

    <div v-if="status === 'error'" class="play-overlay play-overlay--error">
      <p>Could not start the emulator.</p>
      <p v-if="errorMessage" class="play-overlay-sub">{{ errorMessage }}</p>
      <button class="play-retry" type="button" @click="exit">Back</button>
    </div>
  </main>
</template>

<style scoped>
.play-page {
  position: fixed;
  inset: 0;
  background: #000;
  z-index: 9999;
  display: flex;
  align-items: stretch;
  justify-content: stretch;
}

.play-host {
  flex: 1;
  width: 100%;
  height: 100%;
  background: #000;
}

/* ── Floating menu button ─────────────────────────────────────────── */
.play-menu-fab {
  position: fixed;
  bottom: 10px;
  left: 10px;
  z-index: 9500;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  border: 1px solid r;
  background: #222426;
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  color: rgba(255, 255, 255, 0.35);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.15s;
}

.play-menu-fab:hover {
  background: rgba(30, 30, 42, 0.90);
}

/* ── Frostglass loading card ──────────────────────────────────────── */
.play-launch-overlay {
  position: absolute;
  inset: 0;
  z-index: 9998;
  background: rgba(0, 0, 0, 0.60);
  backdrop-filter: blur(14px) saturate(120%);
  -webkit-backdrop-filter: blur(14px) saturate(120%);
  display: flex;
  align-items: center;
  justify-content: center;
  animation: pl-in 0.2s ease;
}

@keyframes pl-in {
  from {
    opacity: 0
  }

  to {
    opacity: 1
  }
}

.play-launch-card {
  background: rgba(18, 18, 26, 0.80);
  backdrop-filter: blur(24px) saturate(160%);
  -webkit-backdrop-filter: blur(24px) saturate(160%);
  border: 1px solid rgba(255, 255, 255, 0.11);
  border-radius: 24px;
  padding: 32px 28px;
  min-width: 260px;
  max-width: 340px;
  width: 90%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65);
  text-align: center;
  color: #fff;
}

.play-launch-spinner {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  border: 3px solid rgba(255, 255, 255, 0.15);
  border-top-color: rgba(255, 255, 255, 0.9);
  animation: pl-spin 0.75s linear infinite;
  flex-shrink: 0;
}

@keyframes pl-spin {
  to {
    transform: rotate(360deg)
  }
}

.play-launch-title {
  font-family: system-ui, -apple-system, sans-serif;
  font-size: 18px;
  font-weight: 700;
  margin: 0;
}

.play-launch-sub {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.55);
  margin: 0;
}

.play-launch-progress {
  width: 100%;
}

.play-launch-track {
  width: 100%;
  height: 4px;
  background: rgba(255, 255, 255, 0.12);
  border-radius: 2px;
  overflow: hidden;
}

.play-launch-bar {
  height: 4px;
  background: #fff;
  border-radius: 2px;
  transition: width 0.12s ease;
  min-width: 4px;
}

/* ── Error overlays ───────────────────────────────────────────────── */
.play-overlay {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.85);
  color: #fff;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  z-index: 9999;
  font-family: system-ui, -apple-system, sans-serif;
}

.play-overlay-sub {
  font-size: 13px;
  opacity: 0.7;
}

.play-overlay--error {
  color: #ff8a80;
}

.play-retry {
  margin-top: 8px;
  padding: 8px 18px;
  border-radius: 8px;
  background: #fff;
  color: #000;
  border: none;
  cursor: pointer;
  font-weight: 600;
}

/* ════════════════════════════════════════════════════════════════════
   In-game menu overlay
   ════════════════════════════════════════════════════════════════════ */

/* Transition */
.gm-fade-enter-active,
.gm-fade-leave-active {
  transition: opacity 0.22s ease;
}

.gm-fade-enter-from,
.gm-fade-leave-to {
  opacity: 0;
}

.gm-panel-slide-enter-active,
.gm-panel-slide-leave-active {
  transition: opacity 0.15s ease, transform 0.15s ease;
}

.gm-panel-slide-enter-from,
.gm-panel-slide-leave-to {
  opacity: 0;
  transform: translateX(12px);
}

/* Overlay backdrop */
/* NOTE: backdrop-filter is intentionally ABSENT here.
   Adding backdrop-filter to the overlay creates a CSS backdrop root, which
   prevents every child element's backdrop-filter from seeing through to the
   actual game canvas — breaking all frosted-glass effects on toolbar, panel,
   ach-float, etc. Instead each individual element applies its own blur. */
.gm-overlay {
  position: fixed;
  backdrop-filter: blur(18px) saturate(160%);
  -webkit-backdrop-filter: blur(18px) saturate(160%);
  inset: 0;
  z-index: 9900;
  display: flex;
  flex-direction: column;
  background: rgba(0, 0, 0, 0.52);
  font-family: system-ui, -apple-system, sans-serif;
  color: #fff;
}

/* Main scroll area */
.gm-main {
  flex: 1;
  display: flex;
  flex-direction: column;
  padding: 22px 26px 14px;
  gap: 18px;
  min-height: 0;
  overflow: hidden;
}

/* ── Top row ─────────────────────────────────────────────────────── */
.gm-top-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-shrink: 0;
}

.gm-cover-badge {
  width: 72px;
  height: 100px;
  border-radius: 10px;
  overflow: hidden;
  flex-shrink: 0;
  border: 1px solid rgba(255, 255, 255, 0.14);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.55);
}

.gm-cover-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.gm-cover-placeholder {
  width: 100%;
  height: 100%;
  background: rgba(255, 255, 255, 0.08);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 30px;
  font-weight: 700;
}

/* Achievement card */
.gm-ach-card {
  display: flex;
  gap: 12px;
  background: rgba(255, 255, 255, 0.12);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 16px;
  padding: 14px;
  max-width: 320px;
  min-width: 220px;
  flex-shrink: 0;
}

.gm-ach-thumb {
  width: 52px;
  height: 70px;
  border-radius: 8px;
  object-fit: cover;
  flex-shrink: 0;
}

.gm-ach-info {
  display: flex;
  flex-direction: column;
  gap: 3px;
  flex: 1;
  min-width: 0;
}

.gm-ach-label {
  margin: 0;
  font-size: 10px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.45);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.gm-ach-date {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
}

.gm-ach-counts {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.65);
  margin-top: 2px;
}

.gm-ach-bar-track {
  margin-top: 7px;
  width: 100%;
  height: 4px;
  background: rgba(255, 255, 255, 0.14);
  border-radius: 2px;
  overflow: hidden;
}

.gm-ach-bar-fill {
  height: 100%;
  background: #D97706;
  border-radius: 2px;
  transition: width 0.3s ease;
}

/* ── Content row ─────────────────────────────────────────────────── */
.gm-content-row {
  flex: 1;
  display: flex;
  align-items: flex-end;
  gap: 24px;
  min-height: 0;
}

.gm-game-info {
  flex: 1;
  min-width: 0;
  padding-bottom: 8px;
}

.gm-game-title {
  font-family: 'FractulLocal', 'Fractul', sans-serif;
  font-size: clamp(48px, 5vw, 56px);
  font-weight: 800;
  margin: 0 0 10px;
  color: #fff;
  line-height: 1.08;
  text-shadow: 0 2px 14px rgba(0, 0, 0, 0.6);
}

@media (max-width: 600px) {
  .gm-game-title {
    font-size: 48px;
  }
}

.gm-game-desc {
  font-size: 14px;
  color: rgba(255, 255, 255, 0.62);
  line-height: 1.55;
  margin: 0;
  max-height: 88px;
  overflow: hidden;
  display: -webkit-box;
  line-clamp: 4;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  text-shadow: 0 1px 5px rgba(0, 0, 0, 0.5);
}

/* ── Right panel ─────────────────────────────────────────────────── */
.gm-panel {
  width: 264px;
  flex-shrink: 0;
  background: rgba(255, 255, 255, 0.12);
  backdrop-filter: blur(22px) saturate(160%);
  -webkit-backdrop-filter: blur(22px) saturate(160%);
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 18px;
  padding: 14px 12px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  right: 0;
  position: relative;
  margin-left: auto;
}

.gm-panel-head {
  margin: 0 0 4px;
  padding: 0 4px;
  font-size: 10px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.40);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

/* Slot buttons */
.gm-slot-row {
  display: flex;
  gap: 5px;
  padding: 0 4px 4px;
}

.gm-slot-btn {
  flex: 1;
  height: 32px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.07);
  color: rgba(255, 255, 255, 0.62);
  font-size: 13px;
  cursor: pointer;
  transition: background 0.12s, color 0.12s;
}

.gm-slot-btn.active {
  background: rgba(217, 119, 6, 0.30);
  border-color: #D97706;
  color: #fff;
}

/* Panel actions */
.gm-panel-action {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 11px 12px;
  background: rgba(255, 255, 255, 0.045);
  border: 1px solid transparent;
  border-radius: 12px;
  color: #fff;
  font-size: 14px;
  cursor: pointer;
  text-align: left;
  width: 100%;
  transition: background 0.12s;
}

.gm-panel-action:hover {
  background: rgba(255, 255, 255, 0.09);
}

.gm-pa-icon {
  flex-shrink: 0;
  opacity: 0.75;
}

.gm-pa-arrow {
  margin-left: auto;
  font-size: 18px;
  color: rgba(255, 255, 255, 0.35);
}

.gm-panel-divider {
  height: 1px;
  background: rgba(255, 255, 255, 0.09);
  margin: 4px;
}

/* Toggle row */
.gm-panel-toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  cursor: pointer;
  font-size: 14px;
  border-radius: 12px;
  transition: background 0.12s;
}

.gm-panel-toggle:hover {
  background: rgba(255, 255, 255, 0.06);
}

.gm-toggle-switch {
  width: 40px;
  height: 22px;
  border-radius: 11px;
  background: rgba(255, 255, 255, 0.16);
  border: 1px solid rgba(255, 255, 255, 0.18);
  position: relative;
  transition: background 0.2s;
  flex-shrink: 0;
}

.gm-toggle-switch.on {
  background: #D97706;
  border-color: #D97706;
}

.gm-toggle-knob {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #fff;
  transition: left 0.2s;
}

.gm-toggle-switch.on .gm-toggle-knob {
  left: 20px;
}

/* Volume slider */
.gm-panel-slider {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 7px 12px;
  font-size: 14px;
}

.gm-volume-slider {
  flex: 1;
  accent-color: #D97706;
  cursor: pointer;
}

.gm-volume-slider:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.gm-vol-pct {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.45);
  min-width: 30px;
  text-align: right;
}

/* ── Bottom toolbar ───────────────────────────────────────────────── */
.gm-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 22px;
  background: rgba(255, 255, 255, 0.12);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  gap: 8px;
  flex-shrink: 0;
  border-radius: 20px;
  margin-inline: 20px;
}

.gm-toolbar-left,
.gm-toolbar-right {
  display: flex;
  align-items: center;
  gap: 6px;
}

.gm-btn {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 8px 14px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.10);
  background: rgba(255, 255, 255, 0.06);
  color: rgba(255, 255, 255, 0.90);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.12s, border-color 0.12s;
}

.gm-btn:hover {
  background: rgba(255, 255, 255, 0.12);
}

.gm-btn--exit {
  background: rgba(217, 119, 6, 0.22);
  border-color: rgba(217, 119, 6, 0.50);
  color: #F59E0B;
}

.gm-btn--exit:hover {
  background: rgba(217, 119, 6, 0.38);
}

.gm-btn--active {
  background: rgba(255, 255, 255, 0.13);
  border-color: rgba(255, 255, 255, 0.28);
}

/* ── Controller / keyboard focus selector ───────────────────────────── */
.gm-focused {
  background: rgba(255, 255, 255, 0.18) !important;
  border-color: rgba(255, 255, 255, 0.55) !important;
  box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.22) !important;
  outline: none;
}

/* Slot-row focus — highlights the whole row container */
.gm-focused-row {
  border-radius: 8px;
  outline: 2px solid rgba(255, 255, 255, 0.55);
  outline-offset: 2px;
}

/* ── Status bar ───────────────────────────────────────────────────── */
.gm-statusbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 7px 22px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
  font-size: 12px;
  color: rgba(255, 255, 255, 0.50);
  flex-shrink: 0;
}

.gm-statusbar-left {
  display: flex;
  align-items: center;
  gap: 9px;
}

.gm-status-sep {
  color: rgba(255, 255, 255, 0.20);
}

.gm-status-warning {
  color: #FBBF24;
}

.gm-go-outside {
  background: rgba(251, 191, 36, 0.18);
  border: 1px solid rgba(251, 191, 36, 0.42);
  border-radius: 6px;
  color: #FBBF24;
  font-size: 11px;
  padding: 3px 10px;
  cursor: pointer;
}

.gm-statusbar-hints {
  display: flex;
  gap: 14px;
  color: rgba(255, 255, 255, 0.42);
}

.gm-hint-glyph {
  font-size: 14px;
  color: rgba(255, 255, 255, 0.68);
}

/* ── Achievements floating panel ──────────────────────────────────── */
.gm-ach-float-backdrop {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.45);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  z-index: 15;
}

.gm-ach-float {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: min(520px, calc(100vw - 24px));
  max-height: min(72vh, 600px);
  background: rgba(255, 255, 255, 0.12);
  backdrop-filter: blur(28px) saturate(160%);
  -webkit-backdrop-filter: blur(28px) saturate(160%);
  border: 1px solid rgba(255, 255, 255, 0.13);
  border-radius: 22px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  z-index: 20;
  box-shadow: 0 32px 80px rgba(0, 0, 0, 0.7);
}

.gm-ach-float-header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 16px 18px 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 15px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.95);
  flex-shrink: 0;
}

.gm-ach-float-header img {
  opacity: 0.90;
}

.gm-ach-float-close {
  margin-left: auto;
  background: none;
  border: none;
  cursor: pointer;
  color: rgba(255, 255, 255, 0.45);
  font-size: 16px;
  padding: 4px 6px;
  line-height: 1;
  border-radius: 6px;
  transition: color 0.12s, background 0.12s;
}

.gm-ach-float-close:hover {
  color: #fff;
  background: rgba(255, 255, 255, 0.10);
}

/* Progress summary */
.gm-ach-float-summary {
  padding: 14px 18px 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.07);
  flex-shrink: 0;
}

.gm-ach-float-counts {
  display: flex;
  align-items: baseline;
  gap: 4px;
  margin-bottom: 8px;
}

.gm-ach-float-earned {
  font-size: 36px;
  font-weight: 800;
  color: #fff;
  line-height: 1;
}

.gm-ach-float-sep {
  font-size: 22px;
  color: rgba(255, 255, 255, 0.30);
}

.gm-ach-float-total {
  font-size: 22px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.50);
}

.gm-ach-float-label {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.40);
  margin-left: 6px;
}

.gm-ach-float-pts {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.40);
  margin-left: 8px;
}

.gm-ach-float-bar {
  margin-top: 0 !important;
  height: 5px !important;
  border-radius: 3px !important;
}

/* Scrollable list */
.gm-ach-list {
  list-style: none;
  margin: 0;
  padding: 8px 10px 12px;
  overflow-y: auto;
  flex: 1;
  scrollbar-width: thin;
  scrollbar-color: rgba(255, 255, 255, 0.15) transparent;
}

.gm-ach-list::-webkit-scrollbar {
  width: 4px;
}

.gm-ach-list::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.15);
  border-radius: 2px;
}

.gm-ach-item {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 10px 8px;
  border-radius: 12px;
  opacity: 0.42;
  transition: background 0.12s;
}

.gm-ach-item:hover {
  background: rgba(255, 255, 255, 0.05);
}

.gm-ach-item--earned {
  opacity: 1;
}

.gm-ach-item--focused {
  background: rgba(255, 255, 255, 0.10) !important;
  outline: 1px solid rgba(255, 255, 255, 0.40);
  outline-offset: -1px;
}

.gm-ach-item-badge {
  position: relative;
  flex-shrink: 0;
  width: 44px;
  height: 44px;
}

.gm-ach-item-badge img {
  width: 44px;
  height: 44px;
  border-radius: 8px;
  object-fit: cover;
  border: 1px solid rgba(255, 255, 255, 0.10);
}

.gm-ach-item-badge-placeholder {
  width: 44px;
  height: 44px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.08);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  color: rgba(255, 255, 255, 0.35);
  border: 1px solid rgba(255, 255, 255, 0.10);
}

.gm-ach-item-check {
  position: absolute;
  bottom: -4px;
  right: -4px;
  border-radius: 50%;
  background: #000;
}

.gm-ach-item-info {
  flex: 1;
  min-width: 0;
}

.gm-ach-item-title {
  margin: 0 0 3px;
  font-size: 13px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.95);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.gm-ach-item-desc {
  margin: 0;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.52);
  line-height: 1.4;
  display: -webkit-box;
  line-clamp: 2;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.gm-ach-item-pts {
  flex-shrink: 0;
  font-size: 13px;
  font-weight: 700;
  color: #D97706;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  line-height: 1;
  padding-top: 2px;
}

.gm-ach-item-pts span {
  font-size: 10px;
  font-weight: 400;
  color: rgba(217, 119, 6, 0.7);
}

/* Loading state */
.gm-ach-float-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 32px;
  color: rgba(255, 255, 255, 0.45);
  font-size: 14px;
}

.gm-ach-float-spinner {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: 2px solid rgba(255, 255, 255, 0.15);
  border-top-color: rgba(255, 255, 255, 0.7);
  animation: pl-spin 0.75s linear infinite;
}

/* ── Portrait mobile: hide toolbar button text, keep icons only ──── */
:root.cap-native {
@media (orientation: portrait) and (max-width: 600px) {
  .gm-toolbar .gm-btn span {
    display: none;
  }

  .gm-toolbar .gm-btn {
    padding: 8px 10px;
    gap: 0;
  }

  /* State/Settings panel: float over content instead of displacing the game
     title. Position is relative to .gm-overlay (position:fixed, inset:0)
     since gm-main and gm-content-row are not positioned ancestors. */
  .gm-panel {
    position: absolute;
    left: 16px;
    right: 16px;
    /* sit above toolbar (≈64px) + statusbar (≈28px) + breathing room */
    bottom: 100px;
    width: auto;
    max-height: 52vh;
    overflow-y: auto;
    z-index: 2;
  }
}
} /* end :root.cap-native */
</style>

<!-- ════════════════════════════════════════════════════════════════════
     EmulatorJS portrait-mobile skin (global, NOT scoped).

     IMPORTANT EJS DOM facts (read from upstream emulator.js):
     - The `#game` host element ITSELF receives `.ejs_parent`
       (`this.elements.parent.classList.add("ejs_parent")`).
       So `#game` and `#game.ejs_parent` are the SAME element — never use
       `#game .ejs_parent` (that requires `.ejs_parent` to be a descendant).
     - At gameplay start, the inner `<div>` swaps class:
         this.game.classList.remove("ejs_game");
         this.game.classList.add("ejs_canvas_parent");
         this.game.appendChild(this.canvas);
       So during play, the canvas-holding wrapper has class `.ejs_canvas_parent`
       (NOT `.ejs_game`). The inline style `--ejs-background-color` stays on it.
     - DOM tree during play:
         #game.ejs_parent       (height:100%, was background:#000)
           ├─ div.ejs_canvas_parent       (width:100%, height:100%)
           │    └─ canvas.ejs_canvas      (position:absolute, fills wrapper)
           └─ div.ejs_virtualGamepad_parent
                ├─ .ejs_virtualGamepad_top    (L, R)
                ├─ .ejs_virtualGamepad_bottom (Select, Start)
                ├─ .ejs_virtualGamepad_left   (D-pad)
                └─ .ejs_virtualGamepad_right  (A, B)

     Strategy: paint the gradient on `#game.ejs_parent` (the same element),
     and SHRINK `.ejs_canvas_parent` to a smaller rounded frame in the upper
     half. The canvas inside it keeps `width:100% height:100% object-fit:contain`,
     so the game image is letterboxed inside the rounded frame and the gradient
     shows around it.

     Does NOT touch the in-game overlay (.gm-*).
     ════════════════════════════════════════════════════════════════════ -->
<style>
:root.cap-native {
@media (orientation: portrait) and (max-width: 900px) {

  /* ── Two-tone surface on the host (#game IS .ejs_parent) ─────────── */
  #game,
  #game.ejs_parent {
    background:
      linear-gradient(to bottom,
        #141517 0% 55%,
        #343639 55% 100%) !important;
    --ejs-background-color: #2a2d31 !important;
  }

  /* Custom overlay (logo + bar) for mobile portrait */
  #custom-game-overlay {
    position: fixed !important;
    top: 55vh !important;
    left: 0 !important;
    width: 100% !important;
    height: 2px !important;
    background-color: #000 !important;
    z-index: 10 !important;
  }

  #custom-game-overlay-logo {
    position: fixed !important;
    left: 50% !important;
    top: 51.5vh !important;
    height: 16px !important;
    transform: translateX(-50%) !important;
    z-index: 10 !important;
  }

  /* ── Re-frame the canvas wrapper as a rounded screen at the top ──── */
  /* During play this div has class `ejs_canvas_parent`. Upstream CSS:
     `.ejs_canvas_parent { width:100%; height:100% }`.
     We turn it into a smaller, absolutely-positioned framed area. */
  #game>.ejs_canvas_parent,
  #game .ejs_canvas_parent {
    border-radius: 20px !important;
    position: fixed !important;
    left: 50% !important;
    bottom: 50vh;
    transform: translateX(-50%) translateY(-100%) !important;
    top: calc(50vh) !important;
    border: 1px solid black;

    /* Width drives the size; aspect-ratio keeps the frame proportional.
       4/3 covers NES/SNES/N64/GBA/etc. The canvas inside uses object-fit:contain
       so even non-4:3 games (e.g. GBA 3:2) are letter-boxed correctly. */
    width: 95% !important;
    height: auto !important;
    aspect-ratio: 4 / 3 !important;
    max-height: 48vh !important;
    border-radius: 20px !important;
    overflow: hidden !important;
    background: #000 !important;
  }

  /* Canvas keeps its upstream geometry (fills its wrapper, contain'd). */
  #game .ejs_canvas {
    top: 0 !important;
    left: 0 !important;
    width: 100% !important;
    height: 100% !important;
    background: #000 !important;
    object-fit: contain !important;
    image-rendering: pixelated;
    -ms-interpolation-mode: nearest-neighbor;
  }

  /* ── Virtual gamepad container: transparent so #game gradient shows through ─── */
  #game .ejs_virtualGamepad_parent {
    background: transparent !important;
    z-index: 2;
  }


  /* CONTROLES PERSONALIZADOS GBA. */

.b_l {
  width: 160px !important;
  height: 40px !important;
  left: -10px !important;
  top: -11.3vh !important;
  font-weight: bold !important;
  text-align: center !important;
  border-radius: 0px 10px 50px 0px !important;
      font-size: 28px!important;
    line-height: 38px!important;
}

.b_r {
  width: 160px !important;
  height: 40px !important;
  right: -10px !important;
  top: -11.3vh !important;
  font-weight: bold !important;
  text-align: center !important;
  border-radius: 10px 0px 0px 50px !important;
       font-size: 28px!important;
    line-height: 38px!important;
}

  /* ── Virtual buttons: graphite ──────────────────────────────────── */
  #game .ejs_virtualGamepad_button {
    background-color: #222426 !important;
    border: 1px solid rgba(0, 0, 0, 0.45) !important;
    color: rgb(255 255 255 / 25%) !important;
    font-weight: 700;
    transition: transform 0.05s ease, background-color 0.08s ease;

  }

  #game .ejs_virtualGamepad_button_down,
  #game .ejs_virtualGamepad_button:active {
    background-color: #1a1b1d !important;
    transform: translateY(1px);
  }

  /* ── Overflow: allow shoulder buttons to appear outside side panels ── */
  #game .ejs_virtualGamepad_left,
  #game .ejs_virtualGamepad_right,
  #game .b_dpad {
    overflow: visible !important;
  }

  /* D-pad: cross shape, rounded arm tips, dark outline, active state */
  #game .ejs_dpad_main {

    background: transparent !important;
    /* 1 px outline that traces the clipped cross edge */
    filter:
      drop-shadow(0px  1px 0px rgba(0,0,0,0.45))
      drop-shadow(0px -1px 0px rgba(0,0,0,0.45))
      drop-shadow( 1px 0px 0px rgba(0,0,0,0.45))
      drop-shadow(-1px 0px 0px rgba(0,0,0,0.45)) !important;
  }

  /* Bars: fill the cross arms with rounded tips */
  #game .ejs_dpad_bar {
    background: #222426 !important;
    border-radius: 7px !important;
  }

  /* Active: darken on press (EJS class + :active fallback) */
  #game .b_dpad.ejs_virtualGamepad_button_down .ejs_dpad_bar,
  #game .b_dpad:active .ejs_dpad_bar {
    background: #0f1011 !important;
  }

  /* Arrow tips: CSS triangles at each arm tip */
  #game .ejs_dpad_vertical::before,
  #game .ejs_dpad_vertical::after,
  #game .ejs_dpad_horizontal::before,
  #game .ejs_dpad_horizontal::after {
    display: block !important;
    content: '' !important;
    position: absolute !important;
    width: 0 !important;
    height: 0 !important;
    border: 5px solid transparent !important;
  }

  /* ↑ Up */
  #game .ejs_dpad_vertical::before {
    top: 5px !important;
    left: 50% !important;
    transform: translateX(-50%) !important;
    border-bottom: 7px solid rgba(255,255,255,0.55) !important;
    border-top-width: 0 !important;
  }

  /* ↓ Down */
  #game .ejs_dpad_vertical::after {
    bottom: 5px !important;
    left: 50% !important;
    transform: translateX(-50%) !important;
    border-top: 7px solid rgba(255,255,255,0.55) !important;
    border-bottom-width: 0 !important;
  }

  /* ← Left */
  #game .ejs_dpad_horizontal::before {
    left: 5px !important;
    top: 50% !important;
    transform: translateY(-50%) !important;
    border-right: 7px solid rgba(255,255,255,0.55) !important;
    border-left-width: 0 !important;
  }

  /* → Right */
  #game .ejs_dpad_horizontal::after {
    right: 5px !important;
    top: 50% !important;
    transform: translateY(-50%) !important;
    border-left: 7px solid rgba(255,255,255,0.55) !important;
    border-right-width: 0 !important;
  }
  /* ── N64  ─────────────────────────────── */
  .ejs_virtualGamepad_button.cs_n64.b_cr {
    left: 85px!important;
    top: -5px!important;
  }
  .ejs_virtualGamepad_button.cs_n64.b_cd {
    left: 45px!important;
    top: 35px!important;
  }
    .ejs_virtualGamepad_button.cs_n64.b_cu {
    left: 45px!important;
    top: -45px!important;
  }
      .ejs_virtualGamepad_button.cs_n64.b_cl {
    left: 5px!important;
    top: -5px!important;
  }

        .ejs_virtualGamepad_button.cs_n64.b_l {
width: 160px !important;
    height: 40px !important;
    border-radius: 0px 10px 30px 0px !important;
    top: -60px !important;
  }
        .ejs_virtualGamepad_button.cs_n64.b_r {
      width: 160px !important;
    height: 40px !important;
    border-radius: 10px 0px 0px 30px !important;
    top: -60px !important;
  }
        .ejs_virtualGamepad_button.cs_n64.b_z {
   width: 120px !important;
    height: 40px !important;
    border-radius: 0px 0px 30px 0px !important;
    left: 0px!important;
    top: -20px !important;
  }

  .cs_n64.b_dpad > div.ejs_dpad_main{
    width: 90%!important;
    height: 90%!important;
    top: -55px!important;
    left: 10px!important;
  }
  #nipple_0_0 > div.back{
    background: #666666!important;
  }
   #nipple_0_0 > div.front{
    background: #000000!important;
  }

  /* ── PS1 shoulder buttons (portrait) ─────────────────────────────── */
  /* L2 / R2: top row (highest, furthest from screen edge) */
  #game .b_l2 {
    width: 160px !important;
    height: 40px !important;
    left: -10px !important;
    top: -12.3vh !important;
    font-weight: bold !important;
    text-align: center !important;
    border-radius: 0px 10px 50px 0px !important;
    font-size: 15px !important;
    line-height: 36px !important;
  }
  /* L1: second row (closer to panel) */
  #game .b_l1 {
    width: 140px !important;
    height: 40px !important;
    left: -10px !important;
    top: -6.5vh !important;
    font-weight: bold !important;
    text-align: center !important;
    border-radius: 0px 8px 30px 0px !important;
    font-size: 15px !important;
    line-height: 34px !important;
  }
  /* R1: mirror of L1 */
  #game .b_r1 {
    width: 140px !important;
    height: 40px !important;
    right: -10px !important;
    top: -6.5vh !important;
    font-weight: bold !important;
    text-align: center !important;
    border-radius: 8px 0px 0px 30px !important;
    font-size: 15px !important;
    line-height: 34px !important;
  }
  /* R2: mirror of L2 */
  #game .b_r2 {
    width: 160px !important;
    height: 40px !important;
    right: 0px !important;
    top: -12.3vh !important;
    font-weight: bold !important;
    text-align: center !important;
    border-radius: 10px 0px 0px 50px !important;
    font-size: 15px !important;
    line-height: 36px !important;
  }

  /* Slightly larger touch targets in portrait */
  #game .ejs_virtualGamepad_left,
  #game .ejs_virtualGamepad_right {
    width: 145px !important;
    height: 145px !important;
  }

  /* L / R shoulder buttons (top group) — pill-shaped */
  #game .ejs_virtualGamepad_top .ejs_virtualGamepad_button {
   
    line-height: 32px !important;
    font-size: 14px !important;
  }
  .ejs_virtualGamepad_top{
    bottom: 290px!important;
  }

  /* Select / Start / speed buttons (bottom group) — small dark pills */
  #game .ejs_virtualGamepad_bottom .ejs_virtualGamepad_button {
    border-radius: 10px !important;
    height: 18px !important;
    line-height: 18px !important;
    font-size: 0 !important;      /* hide original text */
    width: 44px !important;
    background-color: #1f2124 !important;
  }

  /* Render the label set via JS (data-label attribute) centred inside each pill */
  #game .ejs_virtualGamepad_bottom .ejs_virtualGamepad_button[data-label]::after {
    content: attr(data-label);
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 9px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.35);
    white-space: nowrap;
    pointer-events: none;
  }
}
} /* end :root.cap-native */
</style>

<style>
/* ════════════════════════════════════════════════════════════════════
   LANDSCAPE MODE — Virtual gamepad layout
   
   Game screen centered with controls on left and right sides.
   Based on the portrait layout but adapted for horizontal orientation.
   ════════════════════════════════════════════════════════════════════ */
:root.cap-native {
@media (orientation: landscape) and (max-height: 900px) {

  /* ── Two-tone surface on the host (#game IS .ejs_parent) ─────────── */
  #game,
  #game.ejs_parent {
    background:
      #343639;
    --ejs-background-color: #2a2d31 !important;
  }

  /* ── Re-frame the canvas wrapper as a centered screen ──── */
  #game>.ejs_canvas_parent,
  #game .ejs_canvas_parent {
    position: fixed !important;
    left: 50% !important;
    transform: translate(-50%) !important;
    border: 10px solid black;

    /* Size the game screen to fit in center with room for controls on sides */
    width: auto !important;
    height: 91vh !important;
    aspect-ratio: 4 / 3 !important;
    max-width: 55vw !important;
    border-radius: 0px 0px 16px 16px !important;
    overflow: hidden !important;
    background: #000 !important;
  }

  /* Canvas keeps its upstream geometry (fills its wrapper, contain'd). */
  #game .ejs_canvas {
    top: 0 !important;
    left: 0 !important;
    width: 100% !important;
    height: 100% !important;
    background: #000 !important;
    object-fit: contain !important;
    image-rendering: pixelated;
    -ms-interpolation-mode: nearest-neighbor;
  }

  /* ── Virtual gamepad container: transparent so #game gradient shows through ─── */
  #game .ejs_virtualGamepad_parent {
    background: transparent !important;
    z-index: 2;
  }

  /* ── Virtual buttons: graphite ──────────────────────────────────── */
  #game .ejs_virtualGamepad_button {
    background-color: #222426 !important;
    border: 1px solid rgba(0, 0, 0, 0.45) !important;
    color: rgb(255 255 255 / 25%) !important;
    font-weight: 700;
    transition: transform 0.05s ease, background-color 0.08s ease;
  }

  #game .ejs_virtualGamepad_button_down,
  #game .ejs_virtualGamepad_button:active {
    background-color: #1a1b1d !important;
    transform: translateY(1px);
  }

  /* ── Position control panels on sides ── */
  #game .ejs_virtualGamepad_left {
    position: fixed !important;
    left: 2vw !important;
    top: 50% !important;
    transform: translateY(-50%) !important;
    width: 160px !important;
    height: 160px !important;
    overflow: visible !important;
  }

  #game .ejs_virtualGamepad_right {
    position: fixed !important;
    right: 2vw !important;
    top: 50% !important;
    transform: translateY(-50%) !important;
    width: 160px !important;
    height: 160px !important;
    overflow: visible !important;
  }

  /* ── D-pad: cross shape with rounded arms ── */
  #game .ejs_dpad_main {
    background: transparent !important;
    filter:
      drop-shadow(0px  1px 0px rgba(0,0,0,0.45))
      drop-shadow(0px -1px 0px rgba(0,0,0,0.45))
      drop-shadow( 1px 0px 0px rgba(0,0,0,0.45))
      drop-shadow(-1px 0px 0px rgba(0,0,0,0.45)) !important;
  }

  #game .ejs_dpad_bar {
    background: #222426 !important;
    border-radius: 7px !important;
  }

  #game .b_dpad.ejs_virtualGamepad_button_down .ejs_dpad_bar,
  #game .b_dpad:active .ejs_dpad_bar {
    background: #0f1011 !important;
  }

  /* Arrow tips on D-pad */
  #game .ejs_dpad_vertical::before,
  #game .ejs_dpad_vertical::after,
  #game .ejs_dpad_horizontal::before,
  #game .ejs_dpad_horizontal::after {
    display: block !important;
    content: '' !important;
    position: absolute !important;
    width: 0 !important;
    height: 0 !important;
    border: 5px solid transparent !important;
  }

  /* ↑ Up */
  #game .ejs_dpad_vertical::before {
    top: 5px !important;
    left: 50% !important;
    transform: translateX(-50%) !important;
    border-bottom: 7px solid rgba(255,255,255,0.55) !important;
    border-top-width: 0 !important;
  }

  /* ↓ Down */
  #game .ejs_dpad_vertical::after {
    bottom: 5px !important;
    left: 50% !important;
    transform: translateX(-50%) !important;
    border-top: 7px solid rgba(255,255,255,0.55) !important;
    border-bottom-width: 0 !important;
  }

  /* ← Left */
  #game .ejs_dpad_horizontal::before {
    left: 5px !important;
    top: 50% !important;
    transform: translateY(-50%) !important;
    border-right: 7px solid rgba(255,255,255,0.55) !important;
    border-left-width: 0 !important;
  }

  /* → Right */
  #game .ejs_dpad_horizontal::after {
    right: 5px !important;
    top: 50% !important;
    transform: translateY(-50%) !important;
    border-left: 7px solid rgba(255,255,255,0.55) !important;
    border-right-width: 0 !important;
  }

  /* ── Shoulder buttons at top ── */
  #game .ejs_virtualGamepad_top {
    position: fixed !important;
    top: 50px !important;
    width: 100% !important;
    display: flex !important;
    gap: 20px !important;
  }

  /* GBA-style shoulder buttons */
  #game .b_l {
    left: -18px!important;
    width: 180px !important;
    height: 42px !important;
    font-weight: bold !important;
    text-align: center !important;
    border-radius: 0px 50px 50px 0px !important;
    font-size: 28px !important;
    line-height: 40px !important;
  }

  #game .b_r {
  right: -18px!important;
    width: 180px !important;
    height: 42px !important;
    font-weight: bold !important;
    text-align: center !important;
    border-radius: 50px 0px 0px 50px !important;
    font-size: 28px !important;
    line-height: 40px !important;
  }

  /* ── Bottom buttons (Select, Start, Speed) ── */
  #game .ejs_virtualGamepad_bottom {
    position: fixed !important;
    bottom: 5px !important;
    left: auto !important;
    right: 35px!important;
    display: flex !important;
    gap: 12px !important;
  }

  #game .ejs_virtualGamepad_bottom .ejs_virtualGamepad_button {
    border-radius: 10px !important;
    height: 24px !important;
    line-height: 24px !important;
    font-size: 0 !important;
    width: 60px !important;
    background-color: #1f2124 !important;
  }

  #game .ejs_virtualGamepad_bottom .ejs_virtualGamepad_button[data-label]::after {
    content: attr(data-label);
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 11px;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.35);
    white-space: nowrap;
    pointer-events: none;
  }

  .ejs_virtualGamepad_button.cs_gba.b_speed_fast{
left: -6px!important;
  }
    .ejs_virtualGamepad_button.cs_gba.b_speed_slow{
left: 59px!important;
  }


  /* ── N64 specific layout (landscape) ─────────────────────────────── */
  .ejs_virtualGamepad_button.cs_n64.b_cr {
    left: 95px !important;
    top: -10px !important;
  }
  .ejs_virtualGamepad_button.cs_n64.b_cd {
    left: 50px !important;
    top: 40px !important;
  }
  .ejs_virtualGamepad_button.cs_n64.b_cu {
    left: 50px !important;
    top: -60px !important;
  }
  .ejs_virtualGamepad_button.cs_n64.b_cl {
    left: 5px !important;
    top: -10px !important;
  }

  .ejs_virtualGamepad_button.cs_n64.b_l {
    width: 180px !important;
    height: 45px !important;
    border-radius: 0px 12px 35px 0px !important;
  }
  .ejs_virtualGamepad_button.cs_n64.b_r {
    width: 180px !important;
    height: 45px !important;
    border-radius: 12px 0px 0px 35px !important;
  }
  .ejs_virtualGamepad_button.cs_n64.b_z {
    width: 140px !important;
    height: 45px !important;
    border-radius: 0px 0px 35px 0px !important;
    left: 0px !important;
    top: 1px !important;
  }

  .cs_n64.b_dpad > div.ejs_dpad_main {
    width: 85% !important;
    height: 85% !important;
    top: -15px !important;
    left: 15px !important;
  }
.cs_n64.b_stick > div.nipple.collection_0{
  top:auto!important; 
  bottom: -30px!important;
  left: 85px!important;
}
  /* N64 joystick styling */
  #nipple_0_0 > div.back {
    background: #666666 !important;
  }
  #nipple_0_0 > div.front {
    background: #000000 !important;
  }
    .ejs_virtualGamepad_button.cs_n64.b_speed_fast{
    left: -195px!important;
    top: 5px!important;
  }
    .ejs_virtualGamepad_button.cs_n64.b_speed_slow{
left: -120px!important;
    top: 5px!important;
  }

  /* ── NES (landscape) ─────────────────────────────── */

  .ejs_virtualGamepad_button.cs_nes.b_start{
    top:-50px!important;
  }
   .ejs_virtualGamepad_button.cs_nes.b_select{
    top:-50px!important;
  }
  /* ── SNES (landscape) ─────────────────────────────── */

  .ejs_virtualGamepad_button.cs_snes.b_speed_fast{
        left: -200px!important;
    top: 5px!important;
  }
    .ejs_virtualGamepad_button.cs_snes.b_speed_slow{
      left: -130px!important;
    top: 5px!important;
  }

    /* ── Genesis (landscape) ─────────────────────────────── */

  .ejs_virtualGamepad_button.cs_segaMD.b_speed_fast{
        left: -200px!important;
    top: 5px!important;
  }
    .ejs_virtualGamepad_button.cs_segaMD.b_speed_slow{
      left: -130px!important;
    top: 5px!important;
    
  }
  .ejs_virtualGamepad_right:has(.cs_segaMD) {
   margin-right: -15px !important;
}
  /* ── PS1 shoulder buttons (landscape) ─────────────────────────────── */
  /* L2 / R2: top row (outer buttons) */
  #game .b_l2 {
    width: 180px !important;
    height: 42px !important;
    font-weight: bold !important;
    text-align: center !important;
    border-radius: 0px 12px 50px 0px !important;
    font-size: 16px !important;
    line-height: 40px !important;
  }

  /* L1: second row (inner buttons) */
  #game .b_l1 {
    width: 160px !important;
    height: 42px !important;
    font-weight: bold !important;
    text-align: center !important;
    border-radius: 0px 10px 35px 0px !important;
    font-size: 16px !important;
    line-height: 38px !important;
  }

  /* R1: mirror of L1 */
  #game .b_r1 {
    width: 160px !important;
    height: 42px !important;
    font-weight: bold !important;
    text-align: center !important;
    border-radius: 10px 0px 0px 35px !important;
    font-size: 16px !important;
    line-height: 38px !important;
  }

  /* R2: mirror of L2 */
  #game .b_r2 {
    width: 180px !important;
    height: 42px !important;
    font-weight: bold !important;
    text-align: center !important;
    border-radius: 12px 0px 0px 50px !important;
    font-size: 16px !important;
    line-height: 40px !important;
  }

  /* Custom overlay: show logo at bottom in mobile landscape; hide bar */
  #custom-game-overlay {
    display: none !important;
    visibility: hidden !important;
    pointer-events: none !important;
  }
  #custom-game-overlay-logo {
    position: fixed !important;
    bottom: 2vh !important;
    left: 50% !important;
    transform: translateX(-50%) !important;
    height: 18px !important;
    z-index: 10 !important;
    display: block !important;
    visibility: visible !important;
    pointer-events: none !important;
  }
}
} /* end :root.cap-native */
</style>

<style>
@media (hover: hover) and (pointer: fine) {
  /* Hide custom overlays on desktop (mouse devices) */
  #custom-game-overlay,
  #custom-game-overlay-logo {
    display: none !important;
    visibility: hidden !important;
    pointer-events: none !important;
  }
  
  /* Desktop: canvas fills the #game container naturally */
  /* Desktop: canvas fills the #game container naturally */
  #game>.ejs_canvas_parent,
  #game .ejs_canvas_parent {
    position: relative !important;
    width: 100% !important;
    height: 100% !important;
    aspect-ratio: unset !important;
    max-width: unset !important;
    max-height: unset !important;
    border-radius: 0 !important;
    border: none !important;
    transform: none !important;
    left: unset !important;
    top: unset !important;
    bottom: unset !important;
    overflow: hidden !important;
    background: #000 !important;
  }

  #game .ejs_canvas {
    position: absolute !important;
    top: 0 !important;
    left: 0 !important;
    width: 100% !important;
    height: 100% !important;
    object-fit: contain !important;
    background: #000 !important;
  }
}
</style>

<style>
/* ── PS1 face buttons: brighter symbols, readable in both orientations ── */
#game .b_triangle { color: rgba(180, 230, 210, 0.80) !important; font-size: 22px !important; }
#game .b_square   { color: rgba(210, 190, 230, 0.80) !important; font-size: 22px !important; }
#game .b_circle   { color: rgba(240, 160, 160, 0.80) !important; font-size: 22px !important; }
#game .b_cross    { color: rgba(140, 180, 240, 0.80) !important; font-size: 22px !important; }

/* Force-correct shoulder labels when EJS or localisation injects unexpected text */
/* Force-correct shoulder labels when EJS or localisation injects unexpected text.
   Hide the element's native text and draw a well-styled pseudo-element on top
   so we avoid duplicate labels and ensure consistent color/weight. */
#game .b_l2,
#game .b_r2 {
  position: relative !important;
  /* hide the raw text injected by EJS/locales while keeping layout */
  color: transparent !important;
}
#game .b_l2::after,
#game .b_r2::after {
  content: "L2" !important; /* overridden for the right side below */
  position: absolute !important;
  inset: 0 !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  font-weight: 700 !important;
  /* explicit colour to match other gamepad labels */
  color: rgba(255,255,255,0.92) !important;
  font-size: 15px !important;
  line-height: 1 !important;
  pointer-events: none !important;
  white-space: nowrap !important;
}
#game .b_r2::after { content: "R2" !important; }
</style>
