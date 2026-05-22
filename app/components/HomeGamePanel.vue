<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { useGameScraper, ssLangText, localMediaUrl, localFirstMediaUrl } from '~/composables/useGameScraper'
import { useMediaStorage }  from '~/composables/useMediaStorage'
import { useFavorites }   from '~/composables/useFavorites'
import { useEmulator }    from '~/composables/useEmulator'
import { useInputManager } from '~/composables/useInputManager'
import { useRetroAchievements, fetchGameAchievements, type RaGameProgress } from '~/composables/useRetroAchievements'
import { useEmulatorJs, ejsCoreForSystem, isCoreCached, downloadCore } from '~/composables/useEmulatorJs'
import { loadEmulatorsForSystem, getSelectedEmulatorId, resolveEmulator } from '~/composables/useEmulatorSettings'
import { useRomFile }    from '~/composables/useRomFile'
import { usePlatform }   from '~/composables/usePlatform'
import { setPlaySession, type GameMeta } from '~/composables/usePlaySession'
import { useAppToast }   from '~/composables/useAppToast'

const props = defineProps<{
  systemId:   string
  systemName: string
  romName:    string
}>()

const emit = defineEmits<{
  close:        []
  openDetail:   [tab?: string]
  startEdit:    []
}>()

// ── Data ─────────────────────────────────────────────────────────────────────

const scraper  = useGameScraper()
const favs     = useFavorites()
const emulator = useEmulator()
const input    = useInputManager()
const ra       = useRetroAchievements()
const router   = useRouter()
const romFile  = useRomFile()
const platform = usePlatform()
const toast    = useAppToast()

// ── Launch modal ──────────────────────────────────────────────────────────────

interface LaunchModal {
  phase:     'preparing' | 'downloading' | 'loading-rom' | 'loading-rom-drive' | 'error'
  progress?: number
  errorMsg?: string
}
const launchModal  = ref<LaunchModal | null>(null)
const isLaunching  = ref(false)
function dismissLaunchModal() { launchModal.value = null; isLaunching.value = false }

// ── RetroAchievements ────────────────────────────────────────────────────────

const raProgress  = ref<RaGameProgress | null>(null)
const raLoading   = ref(false)

async function loadAchievements() {
  if (!ra.isRaLoggedIn.value) return
  raLoading.value = true
  try {
    raProgress.value = await fetchGameAchievements(props.systemId, gameTitle.value)
  } finally {
    raLoading.value = false
  }
}

const scraped = computed(() => scraper.getCached(props.systemId, props.romName))

const coverUrl = computed(() =>
  localMediaUrl(props.systemId, props.romName, 'box-2D') || null,
)

// Hero art: artwork (fanart → mix) → screenshot → box-2D as last resort
const heroUrl = computed(() =>
  localFirstMediaUrl(props.systemId, props.romName,
    'fanart', 'mixrbv2', 'mixrbv1', 'ss', 'ss-reg', 'sstitle', 'box-2D',
  ) || null,
)

const gameTitle = computed(() => {
  const names = scraped.value?.names
  if (names?.length) {
    return names.find(n => n.region === 'wor')?.text ?? names[0]?.text ?? ''
  }
  return props.romName.replace(/\.\w+$/, '')
})

const systemLabel = computed(() =>
  scraped.value?.ssSystemName ?? props.systemName,
)

const gameDescription = computed(() =>
  ssLangText(scraped.value?.descriptions ?? []) || null,
)

// ── Hero video — loaded from local storage only, never from SS API ────────────
// mediaUrls contains raw screenscraper URLs; using them directly would trigger
// live API calls. Instead we read the locally-cached blob (IndexedDB / folder).

const mediaStorage = useMediaStorage()
const showVideo  = ref(false)
const videoRef   = ref<HTMLVideoElement | null>(null)
const videoBlobUrl = ref<string | null>(null)
let _videoTimer: ReturnType<typeof setTimeout> | null = null

watch(() => scraped.value, async (data, _old, onCleanup) => {
  // Cancel any pending timer and revoke the previous blob
  if (_videoTimer) { clearTimeout(_videoTimer); _videoTimer = null }
  showVideo.value = false
  if (videoBlobUrl.value) { URL.revokeObjectURL(videoBlobUrl.value); videoBlobUrl.value = null }

  let cancelled = false
  onCleanup(() => { cancelled = true })

  if (!data?.allMediaItems) return
  const item = data.allMediaItems.find(m => m.type === 'video' || m.type === 'video-normalized')
  if (!item) return

  const blob = await mediaStorage.readMedia(props.systemId, props.romName, item)
  if (cancelled) return

  if (blob) {
    videoBlobUrl.value = blob
    _videoTimer = setTimeout(() => { showVideo.value = true }, 2000)
  }
}, { immediate: true })

watch(showVideo, (val) => {
  if (val) nextTick(() => { videoRef.value?.play().catch(() => {}) })
})

// ── 3-dot dropdown — open state (behaviour overridden in nav section below) ──

const showDropdown = ref(false)
function closeDropdown() { showDropdown.value = false }

// ── Menu focus / keyboard navigation ─────────────────────────────────────────
// Items: 0=Play Now, 1=... (more), 2=View in Library, 3=Achievements, 4=ROM Settings

const ITEM_COUNT = 5
const focusedIndex = ref(0)

// Layout: Play (0) and "..." (1) are side-by-side; menu items (2,3,4) are vertical below
function focusDown() {
  const i = focusedIndex.value
  if (i <= 1) focusedIndex.value = 2
  else if (i < ITEM_COUNT - 1) focusedIndex.value = i + 1
  else focusedIndex.value = 0
}
function focusUp() {
  const i = focusedIndex.value
  if (i <= 1) focusedIndex.value = ITEM_COUNT - 1
  else if (i === 2) focusedIndex.value = 0
  else focusedIndex.value = i - 1
}
function focusLR() {
  if (focusedIndex.value === 0) focusedIndex.value = 1
  else if (focusedIndex.value === 1) focusedIndex.value = 0
}

function activateFocused() {
  switch (focusedIndex.value) {
    case 0: playNow(); break
    case 1: toggleDropdown(); break          // "..." button
    case 2: emit('openDetail'); break                      // View in Library → overview
    case 3: emit('openDetail', 'achievements'); break       // Achievements → achievements tab
    case 4: emit('openDetail', 'option'); break             // ROM Settings → option tab
  }
}

// ── 3-dot dropdown — keyboard/gamepad navigation ──────────────────────────────

const DROPDOWN_ITEM_COUNT = 3
const dropdownFocusedIndex = ref(0)

function activateDropdownItem(idx: number) {
  switch (idx) {
    case 0: emit('startEdit'); break         // Change position → edit mode
    case 1: removeFromHome(); break          // Remove from Homescreen
    case 2: scrapeGame(); break              // Scrape Game Info
  }
}

function toggleDropdown() {
  showDropdown.value = !showDropdown.value
  if (showDropdown.value) dropdownFocusedIndex.value = 0
}

// Override closeDropdown to keep focus on the ... button
function closeDropdownReturnFocus() {
  showDropdown.value = false
  focusedIndex.value = 1
}

// Capture-phase listener so it runs before home.vue's bubble listener
function onKeyDown(e: KeyboardEvent) {
  if ((e.target as HTMLElement)?.tagName === 'INPUT') return

  if (showDropdown.value) {
    switch (e.code) {
      case 'ArrowUp':
        e.preventDefault(); e.stopPropagation()
        dropdownFocusedIndex.value = (dropdownFocusedIndex.value - 1 + DROPDOWN_ITEM_COUNT) % DROPDOWN_ITEM_COUNT
        break
      case 'ArrowDown':
        e.preventDefault(); e.stopPropagation()
        dropdownFocusedIndex.value = (dropdownFocusedIndex.value + 1) % DROPDOWN_ITEM_COUNT
        break
      case 'Enter':
      case 'Space':
        e.preventDefault(); e.stopPropagation()
        activateDropdownItem(dropdownFocusedIndex.value)
        break
      case 'Escape':
        e.preventDefault(); e.stopPropagation()
        closeDropdownReturnFocus()
        break
    }
    return
  }

  switch (e.code) {
    case 'ArrowUp':
        e.preventDefault(); e.stopPropagation(); focusUp(); break
      case 'ArrowDown':
        e.preventDefault(); e.stopPropagation(); focusDown(); break
      case 'ArrowLeft':
      case 'ArrowRight':
        e.preventDefault(); e.stopPropagation(); focusLR(); break
    case 'Enter':
    case 'Space':
      e.preventDefault(); e.stopPropagation(); activateFocused(); break
    case 'Escape':
      e.preventDefault(); e.stopPropagation(); emit('close'); break
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeyDown, true)
  loadAchievements()
  void scraper.resolveLocalUrls(props.systemId, props.romName,
    ['box-2D', 'fanart', 'mixrbv2', 'mixrbv1', 'ss', 'ss-reg', 'sstitle']
  )
  // Check ROM existence in background and warn if missing
  void romFile.checkRomExists(props.systemId, props.romName).then(exists => {
    if (!exists) toast.error('ROM not found', `"${props.romName}" could not be found in your ROMs folder.`, 5000)
  })
})
onUnmounted(() => {
  window.removeEventListener('keydown', onKeyDown, true)
  if (_videoTimer) clearTimeout(_videoTimer)
})

// ── Gamepad ───────────────────────────────────────────────────────────────────

const _prevBtns = ref<Set<number>>(new Set())

watch(input.pressedButtons, (buttons) => {
  const newPresses = [...buttons].filter(b => !_prevBtns.value.has(b))
  _prevBtns.value = new Set(buttons)
  for (const btn of newPresses) {
    if (showDropdown.value) {
      if (btn === 1)  { closeDropdownReturnFocus(); break }                                       // B = close dropdown
      if (btn === 0)  { activateDropdownItem(dropdownFocusedIndex.value); break }                // A = activate
      if (btn === 12) { dropdownFocusedIndex.value = (dropdownFocusedIndex.value - 1 + DROPDOWN_ITEM_COUNT) % DROPDOWN_ITEM_COUNT; break } // D-up
      if (btn === 13) { dropdownFocusedIndex.value = (dropdownFocusedIndex.value + 1) % DROPDOWN_ITEM_COUNT; break }                      // D-down
    } else {
      if (btn === 1)  { emit('close'); break }
      if (btn === 0)  { activateFocused(); break }
      if (btn === 12) { focusUp(); break }
      if (btn === 13) { focusDown(); break }
      if (btn === 14) { focusLR(); break }    // D-left
      if (btn === 15) { focusLR(); break }    // D-right
    }
  }
})

// ── Actions ───────────────────────────────────────────────────────────────────

async function playNow() {
  if (isLaunching.value) return
  isLaunching.value = true
  launchModal.value = { phase: 'preparing' }
  const startTime = Date.now()
  try {
    const platformKey = platform.platform.value === 'web' ? 'android' : platform.platform.value
    const sys    = await loadEmulatorsForSystem(props.systemId, platformKey)
    const saved  = getSelectedEmulatorId(props.systemId)
    const chosen = sys ? resolveEmulator(sys.emulators, saved) : null
    const isEjs  = chosen?.isEmulatorJs === true || (!chosen && ejsCoreForSystem(props.systemId) !== null)
    if (!isEjs) {
      const result = await emulator.launchExternal(props.systemId, props.romName, { emulator: chosen ?? undefined })
      if (!result.ok) {
        launchModal.value = { phase: 'error', errorMsg: result.error ?? 'Falha ao iniciar emulador.' }
        return
      }
      launchModal.value = null
      return
    }
    const core = chosen?.ejsCore ?? ejsCoreForSystem(props.systemId)
    if (!core) { launchModal.value = { phase: 'error', errorMsg: 'No emulator core found for this system.' }; return }
    if (!(await isCoreCached(core))) {
      launchModal.value = { phase: 'downloading', progress: 0 }
      await downloadCore(core, (p) => {
        launchModal.value = { phase: 'downloading', progress: Math.round(p.loaded / Math.max(1, p.total) * 100) }
      })
    }
    launchModal.value = { phase: 'loading-rom' }
    const blob = await romFile.loadRomBlob(props.systemId, props.romName, (p) => {
      launchModal.value = { phase: 'loading-rom-drive', progress: Math.round(p.loaded / Math.max(1, p.total) * 100) }
    })
    if (!blob) {
      launchModal.value = null
      isLaunching.value = false
      toast.error('ROM not found', `"${props.romName}" could not be found in your ROMs folder.`, 5000)
      return
    }
    const elapsed = Date.now() - startTime
    if (elapsed < 2000) await new Promise<void>(r => setTimeout(r, 2000 - elapsed))
    const gameMeta: GameMeta = { title: gameTitle.value, description: gameDescription.value || undefined, coverUrl: coverUrl.value || undefined }
    setPlaySession({ systemId: props.systemId, core, romName: props.romName, romBlob: blob, gameMeta, systemName: props.systemName })
    launchModal.value = null
    await router.push('/play')
  } catch (err) {
    launchModal.value = { phase: 'error', errorMsg: err instanceof Error ? err.message : String(err) }
  } finally {
    if (!launchModal.value || launchModal.value.phase !== 'error') isLaunching.value = false
  }
}

async function scrapeGame() {
  closeDropdown()
  await scraper.scrapeGame(props.systemId, props.romName, true)
}

function removeFromHome() {
  closeDropdown()
  favs.toggleGame(props.systemId, props.romName)
  emit('close')
}
</script>

<template>
  <Teleport to="body">
    <!-- Overlay: right side of screen only, with margins -->
    <div class="hgp-overlay" @click="emit('close')" />

    <!-- Panel -->
    <div
      class="hgp-panel"
      @click.stop="closeDropdown"
    >

      <!-- Close button — absolute top-right, always visible -->
      <button class="hgp-close-btn" @click="emit('close')" aria-label="Close">
        <svg viewBox="0 0 24 24" fill="none" width="16" height="16">
          <path d="M18 6L6 18M6 6l12 12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
        </svg>
      </button>

      <!-- Scrollable content -->
      <div class="hgp-content">

        <!-- Hero section: image bg → video after 2 s; bottom gradient fuses with panel -->
        <div
          class="hgp-hero-section"
          :style="heroUrl ? { backgroundImage: `url('${heroUrl}')` } : {}"
        >
          <Transition name="hgp-hero-video">
            <video
              v-if="showVideo && videoBlobUrl"
              ref="videoRef"
              :src="videoBlobUrl"
              class="hgp-hero-video"
              autoplay loop muted playsinline
            />
          </Transition>
          <div class="hgp-hero-bottom-fade" />
        </div>
        <div class="hgp-header">
          <div class="hgp-cover-wrap">
            <img v-if="coverUrl" :src="coverUrl" class="hgp-cover" :alt="gameTitle" draggable="false" />
            <div v-else class="hgp-cover-empty">
              <svg viewBox="0 0 24 24" fill="none" width="28" height="28">
                <rect x="3" y="3" width="18" height="18" rx="2" stroke="currentColor" stroke-width="1.5"/>
                <circle cx="8.5" cy="8.5" r="1.5" fill="currentColor"/>
                <path d="M21 15l-5-5L5 21" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
              </svg>
            </div>
          </div>

          <div class="hgp-info">
            <h2 class="hgp-title">{{ gameTitle }}</h2>
            <span class="hgp-system">{{ systemLabel }}</span>

            <!-- RetroAchievements progress — only shown when achievements exist -->
            <template v-if="raProgress && raProgress.numAchievements > 0">
              <div class="hgp-ach-row">
                <span class="hgp-ach-count">{{ raProgress.numAwarded }}/{{ raProgress.numAchievements }} achievements</span>
                <span class="hgp-ach-pts">{{ raProgress.pointsEarned }} pts</span>
              </div>
              <div class="hgp-ach-bar-track">
                <div
                  class="hgp-ach-bar-fill"
                  :style="{ width: `${(raProgress.numAwarded / raProgress.numAchievements) * 100}%` }"
                />
              </div>
            </template>
          </div>
        </div>

        <div class="hgp-divider" />

        <!-- Game description (truncated to 3 lines max) -->
        <p v-if="gameDescription" class="hgp-description">{{ gameDescription }}</p>

        <!-- Play Now + 3-dot -->
        <div class="hgp-actions">
          <button
            class="hgp-play-btn"
            :class="{ 'hgp-item-focused': focusedIndex === 0 }"
            :disabled="emulator.isLaunching.value"
            @click="playNow"
            @mouseenter="focusedIndex = 0"
          >
            <svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14"><path d="M8 5v14l11-7z"/></svg>
            Play Now
          </button>

          <div class="hgp-more-wrap">
            <button
              class="hgp-more-btn"
              :class="{ 'hgp-item-focused': focusedIndex === 1 }"
              @click.stop="toggleDropdown"
              @mouseenter="focusedIndex = 1"
              aria-label="More options"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" width="18" height="18">
                <circle cx="12" cy="5" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="12" cy="19" r="1.5"/>
              </svg>
            </button>

            <Transition name="hgp-drop">
              <div v-if="showDropdown" class="hgp-dropdown-inner">
                <button
                  class="hgp-drop-item"
                  :class="{ 'hgp-drop-item--focused': dropdownFocusedIndex === 0 }"
                  @mouseenter="dropdownFocusedIndex = 0"
                  @click.stop="emit('startEdit')"
                >
                  <img src="/game_menu/menu-changing-position.svg" class="hgp-drop-icon" width="16" height="16" alt="" />
                  Change position
                </button>
                <button
                  class="hgp-drop-item"
                  :class="{ 'hgp-drop-item--focused': dropdownFocusedIndex === 1 }"
                  @mouseenter="dropdownFocusedIndex = 1"
                  @click.stop="removeFromHome"
                >
                  <img src="/game_menu/menu-remove-homescreen.svg" class="hgp-drop-icon" width="16" height="16" alt="" />
                  Remove from Homescreen
                </button>
                <button
                  class="hgp-drop-item"
                  :class="{ 'hgp-drop-item--focused': dropdownFocusedIndex === 2 }"
                  @mouseenter="dropdownFocusedIndex = 2"
                  @click.stop="scrapeGame"
                >
                  <img src="/game_menu/menu-scrape.svg" class="hgp-drop-icon" width="16" height="16" alt="" />
                  Scrape Game Info
                </button>
              </div>
            </Transition>
          </div>
        </div>

        <!-- Menu -->
        <nav class="hgp-menu">
          <button
            class="hgp-menu-item"
            :class="{ 'hgp-item-focused': focusedIndex === 2 }"
            @click="emit('openDetail')"
            @mouseenter="focusedIndex = 2"
          >
            <img src="/game_menu/menu-joystick.svg" class="hgp-menu-icon" width="18" height="18" alt="" />
            <span>View in Library</span>
          </button>

          <button
            class="hgp-menu-item"
            :class="{ 'hgp-item-focused': focusedIndex === 3 }"
            @click="emit('openDetail', 'achievements')"
            @mouseenter="focusedIndex = 3"
          >
            <img src="/game_menu/menu-trophy.svg" class="hgp-menu-icon" width="18" height="18" alt="" />
            <span>Achievements</span>
          </button>

          <button
            class="hgp-menu-item"
            :class="{ 'hgp-item-focused': focusedIndex === 4 }"
            @click="emit('openDetail', 'option')"
            @mouseenter="focusedIndex = 4"
          >
            <img src="/game_menu/menu-rom-settings.svg" class="hgp-menu-icon" width="18" height="18" alt="" />
            <span>ROM Settings</span>
          </button>
        </nav>

      </div>
    </div>
  </Teleport>

  <!-- Launch modal -->
  <Teleport to="body">
    <div v-if="launchModal" class="launch-overlay" @click.self="launchModal?.phase === 'error' && dismissLaunchModal()">
      <div class="launch-card">
        <div v-if="launchModal.phase !== 'error'" class="launch-spinner" />
        <svg v-else viewBox="0 0 24 24" fill="none" width="32" height="32" class="launch-error-icon">
          <circle cx="12" cy="12" r="10" stroke="rgba(255,80,80,0.9)" stroke-width="2"/>
          <path d="M8 8l8 8M16 8l-8 8" stroke="rgba(255,80,80,0.9)" stroke-width="2" stroke-linecap="round"/>
        </svg>
        <h2 class="launch-title">{{ launchModal.phase === 'error' ? 'Error' : 'Starting Game' }}</h2>
        <p class="launch-subtitle">
          <template v-if="launchModal.phase === 'preparing'">Preparing...</template>
          <template v-else-if="launchModal.phase === 'downloading'">Downloading core...</template>
          <template v-else-if="launchModal.phase === 'loading-rom'">Loading ROM...</template>
          <template v-else-if="launchModal.phase === 'loading-rom-drive'">Loading from Drive...</template>
          <template v-else-if="launchModal.phase === 'error'">{{ launchModal.errorMsg }}</template>
        </p>
        <div v-if="launchModal.phase === 'downloading' || launchModal.phase === 'loading-rom-drive'" class="launch-progress">
          <div class="launch-progress-track"><div class="launch-progress-bar" :style="{ width: `${launchModal.progress ?? 0}%` }"/></div>
          <span class="launch-progress-pct">{{ launchModal.progress ?? 0 }}%</span>
        </div>
        <button v-if="launchModal.phase === 'error'" class="launch-dismiss" @click="dismissLaunchModal">Close</button>
      </div>
    </div>
  </Teleport>
</template>
