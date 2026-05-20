<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { useRomScanner }   from '~/composables/useRomScanner'
import { useGameScraper, localMediaUrl } from '~/composables/useGameScraper'
import { useFavorites }    from '~/composables/useFavorites'
import { useInputManager } from '~/composables/useInputManager'

const emit = defineEmits<{ close: [] }>()

const scanner = useRomScanner()
const scraper  = useGameScraper()
const fav      = useFavorites()
const input    = useInputManager()

// ── State ─────────────────────────────────────────────────────────────────────
const query     = ref('')
const inputRef  = ref<HTMLInputElement | null>(null)
const gameCache = ref<Record<string, string[]>>({})
const loading   = ref(false)

// Single source of truth for selection (same pattern as home.vue's selectedIndex)
type NavZone = 'back' | 'input' | 'results'
const navZone   = ref<NavZone>('input')
const navSysIdx = ref(0)
const navRomIdx = ref(0)

// ── Derived selected game ─────────────────────────────────────────────────────
// Strip + border show only while navZone === 'results', exactly like home's title strip.
const selectedGame = computed(() => {
  if (navZone.value !== 'results') return null
  const row = searchResults.value[navSysIdx.value]
  if (!row) return null
  const rom = row.roms[navRomIdx.value]
  return rom ? { systemId: row.systemId, romName: rom } : null
})

// ── Load all game lists on mount ──────────────────────────────────────────────
onMounted(async () => {
  inputRef.value?.focus()
  const systems = scanner.loadCached()?.results ?? []
  if (systems.length === 0) return
  loading.value = true
  await Promise.all(
    systems.map(async (sys) => {
      const games = await scanner.getSystemGames(sys.systemId)
      gameCache.value = { ...gameCache.value, [sys.systemId]: games.map(g => g.name) }
    })
  )
  loading.value = false
})

// ── Search results ────────────────────────────────────────────────────────────
const allSystems = computed(() => scanner.loadCached()?.results ?? [])

const searchResults = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (q.length < 2) return []
  const out: Array<{ systemId: string; systemName: string; roms: string[] }> = []
  for (const sys of allSystems.value) {
    const roms = gameCache.value[sys.systemId] ?? []
    const matching = roms.filter(f =>
      f.replace(/\.[^.]+$/, '').toLowerCase().includes(q)
    )
    if (matching.length) out.push({ systemId: sys.systemId, systemName: sys.systemName, roms: matching })
  }
  return out
})

// Reset nav when results change; also pre-warm blob URL cache for covers
watch(searchResults, (results) => {
  navSysIdx.value = 0
  navRomIdx.value = 0
  navZone.value = 'input'
  for (const row of results) {
    for (const rom of row.roms) {
      void scraper.resolveLocalUrls(row.systemId, rom, ['box-2D'])
    }
  }
})

// ── Scroll selected item into view ────────────────────────────────────────────
async function scrollToSelected() {
  await nextTick()
  const el = document.querySelector<HTMLElement>(
    `[data-nav="${navSysIdx.value}-${navRomIdx.value}"]`
  )
  if (!el) return

  // Vertical: scroll the outer .hs-results container (works fine via scrollIntoView)
  el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })

  // Horizontal: WebKit doesn't scroll nested overflow containers via scrollIntoView,
  // so we manually drive .hs-covers-row's scrollLeft.
  const row = el.closest<HTMLElement>('.hs-covers-row')
  if (!row) return
  const elRect  = el.getBoundingClientRect()
  const rowRect = row.getBoundingClientRect()
  // Absolute position of the element within the scroll container
  const absLeft  = elRect.left - rowRect.left + row.scrollLeft
  const absRight = absLeft + el.offsetWidth
  const pad = 8 // mirror the row's gap
  if (absLeft - pad < row.scrollLeft) {
    row.scrollTo({ left: absLeft - pad, behavior: 'smooth' })
  } else if (absRight + pad > row.scrollLeft + row.clientWidth) {
    row.scrollTo({ left: absRight + pad - row.clientWidth, behavior: 'smooth' })
  }
}

// ── Nav helpers ───────────────────────────────────────────────────────────────
function clampNav() {
  navSysIdx.value = Math.max(0, Math.min(navSysIdx.value, searchResults.value.length - 1))
  const row = searchResults.value[navSysIdx.value]
  if (row) navRomIdx.value = Math.max(0, Math.min(navRomIdx.value, row.roms.length - 1))
}

/** Set selection from mouse hover — unifies with keyboard navigation */
function setNavTo(sysIdx: number, romIdx: number) {
  navZone.value = 'results'
  navSysIdx.value = sysIdx
  navRomIdx.value = romIdx
}

function enterResults() {
  if (searchResults.value.length === 0) return
  navZone.value = 'results'
  clampNav()
  scrollToSelected()
}

function navigate(dy: number, dx: number) {
  if (searchResults.value.length === 0) return
  clampNav()

  if (dx !== 0) {
    const row = searchResults.value[navSysIdx.value]
    const next = navRomIdx.value + dx
    if (next >= 0 && next < row.roms.length) navRomIdx.value = next
  }

  if (dy !== 0) {
    const nextSys = navSysIdx.value + dy
    if (dy < 0 && nextSys < 0) {
      navZone.value = 'input'
      nextTick(() => inputRef.value?.focus())
      return
    }
    if (nextSys >= 0 && nextSys < searchResults.value.length) {
      navSysIdx.value = nextSys
      const row = searchResults.value[nextSys]
      navRomIdx.value = Math.min(navRomIdx.value, row.roms.length - 1)
    }
  }

  scrollToSelected()
}

// ── Actions ───────────────────────────────────────────────────────────────────
function displayName(romName: string) {
  return romName.replace(/\.[^.]+$/, '')
}

function coverUrl(systemId: string, romName: string): string | null {
  return localMediaUrl(systemId, romName, 'box-2D') || null
}

function toggleFav(sysIdx: number, romIdx: number) {
  const row = searchResults.value[sysIdx]
  if (!row) return
  setNavTo(sysIdx, romIdx)
  fav.toggleGame(row.systemId, row.roms[romIdx])
}

function confirmSelected() {
  if (navZone.value === 'results') {
    toggleFav(navSysIdx.value, navRomIdx.value)
  } else if (navZone.value === 'back') {
    emit('close')
  }
}

// ── Keyboard ──────────────────────────────────────────────────────────────────
function onKey(e: KeyboardEvent) {
  if (e.code === 'Escape') {
    e.preventDefault()
    if (navZone.value === 'results') {
      navZone.value = 'input'
      nextTick(() => inputRef.value?.focus())
    } else {
      emit('close')
    }
    return
  }

  if (navZone.value === 'results') {
    if (e.code === 'ArrowLeft')  { e.preventDefault(); navigate(0, -1); return }
    if (e.code === 'ArrowRight') { e.preventDefault(); navigate(0,  1); return }
    if (e.code === 'ArrowUp')    { e.preventDefault(); navigate(-1, 0); return }
    if (e.code === 'ArrowDown')  { e.preventDefault(); navigate(1,  0); return }
    if (e.code === 'Enter' || e.code === 'Space') {
      e.preventDefault(); confirmSelected(); return
    }
    // Printable key → jump back to input and type
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      navZone.value = 'input'
      inputRef.value?.focus()
    }
    return
  }

  if (navZone.value === 'input') {
    if (e.code === 'ArrowDown') { e.preventDefault(); enterResults() }
  }
}

// ── Gamepad ───────────────────────────────────────────────────────────────────
const _prevBtns = ref<Set<number>>(new Set())
watch(input.pressedButtons, (buttons) => {
  const newPresses = [...buttons].filter(b => !_prevBtns.value.has(b))
  for (const btn of newPresses) {
    if (btn === 1) {
      if (navZone.value === 'results') { navZone.value = 'input'; nextTick(() => inputRef.value?.focus()) }
      else emit('close')
    }
    if (btn === 0)  confirmSelected()
    if (btn === 12) { if (navZone.value === 'results') navigate(-1, 0) }
    if (btn === 13) { if (navZone.value === 'results') navigate(1, 0); else enterResults() }
    if (btn === 14) { if (navZone.value === 'results') navigate(0, -1) }
    if (btn === 15) { if (navZone.value === 'results') navigate(0,  1) }
  }
  _prevBtns.value = new Set(buttons)
})

onMounted(() => window.addEventListener('keydown', onKey))
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="home-search-overlay">

    <!-- ── Topbar ─────────────────────────────────────────────────────────── -->
    <div class="home-search-topbar">

      <!-- Breadcrumb row -->
      <div class="hs-breadcrumb">
        <button
          class="hs-back-btn"
          :class="{ 'hs-back-btn--nav': navZone === 'back' }"
          @click="emit('close')"
          @focus="navZone = 'back'"
          aria-label="Back to Homescreen"
        >
          <svg viewBox="0 0 24 24" fill="none" width="18" height="18">
            <path d="M3 9.5L12 3l9 6.5V21a1 1 0 0 1-1 1H15v-6h-6v6H4a1 1 0 0 1-1-1V9.5z"
              stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>
          </svg>
        </button>
        <svg viewBox="0 0 24 24" fill="none" width="10" height="10" class="hs-breadcrumb-sep" aria-hidden="true">
          <path d="M9 18l6-6-6-6" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        <span class="hs-breadcrumb-crumb">Homescreen</span>
      </div>

      <!-- Search field row -->
      <div class="hs-field" :class="{ 'hs-field--focused': navZone === 'input' }">
        <svg viewBox="0 0 24 24" fill="none" width="18" height="18" class="hs-field-icon" aria-hidden="true">
          <circle cx="11" cy="11" r="8" stroke="currentColor" stroke-width="2"/>
          <path d="m21 21-4.35-4.35" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
        </svg>
        <input
          ref="inputRef"
          v-model="query"
          class="hs-field-input"
          type="text"
          placeholder="Search for a game…"
          autocomplete="off"
          spellcheck="false"
          @focus="navZone = 'input'"
        />
      </div>
    </div>

    <!-- ── Results ────────────────────────────────────────────────────────── -->
    <div class="hs-results">

      <div v-if="query.trim().length < 2" class="hs-prompt">
        <p>Type at least 2 characters to search all your games</p>
      </div>

      <div v-else-if="loading" class="hs-prompt">
        <svg class="hs-loading-spinner" viewBox="0 0 24 24" fill="none" width="24" height="24" aria-hidden="true">
          <circle cx="12" cy="12" r="10" stroke="rgba(255,255,255,0.2)" stroke-width="2.5"/>
          <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="2.5" stroke-dasharray="40" stroke-dashoffset="20" stroke-linecap="round"/>
        </svg>
        <p>Loading game library…</p>
      </div>

      <div v-else-if="searchResults.length === 0" class="hs-prompt">
        <p>No games found for "{{ query }}"</p>
      </div>

      <div v-else class="hs-groups">
        <div v-for="(sys, sIdx) in searchResults" :key="sys.systemId" class="hs-group">

          <!-- System name -->
          <h2 class="hs-system-name">{{ sys.systemName }}</h2>

          <!-- Horizontal cover row -->
          <div class="hs-covers-row">
            <div
              v-for="(rom, rIdx) in sys.roms"
              :key="rom"
              :data-nav="`${sIdx}-${rIdx}`"
              class="hs-cover-item"
              :class="{
                'hs-cover-item--selected': navZone === 'results' && navSysIdx === sIdx && navRomIdx === rIdx,
                'hs-cover-item--fav':      fav.isGameFavorited(sys.systemId, rom),
              }"
              @mouseenter="setNavTo(sIdx, rIdx)"
              @click="setNavTo(sIdx, rIdx)"
            >
              <img
                v-if="coverUrl(sys.systemId, rom)"
                :src="coverUrl(sys.systemId, rom)!"
                class="hs-cover-img"
                :alt="displayName(rom)"
                draggable="false"
              />
              <div v-else class="hs-cover-placeholder">
                <svg viewBox="0 0 24 24" fill="none" width="28" height="28" class="hs-cover-noart-icon">
                  <rect x="3" y="3" width="18" height="18" rx="2" stroke="currentColor" stroke-width="1.5"/>
                  <circle cx="8.5" cy="8.5" r="1.5" fill="currentColor"/>
                  <path d="M21 15l-5-5L5 21" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
                </svg>
                <span class="hs-cover-title">{{ displayName(rom) }}</span>
              </div>

              <!-- Star badge — always visible; yellow = favorited -->
              <button
                class="hs-cover-star"
                :class="{ 'hs-cover-star--fav': fav.isGameFavorited(sys.systemId, rom) }"
                @click.stop="toggleFav(sIdx, rIdx)"
                :aria-label="fav.isGameFavorited(sys.systemId, rom) ? 'Remove from favorites' : 'Add to favorites'"
                tabindex="-1"
              >★</button>
            </div>
          </div>

          <!-- Selected strip — only for the row that owns the selected game -->
          <div
            v-if="selectedGame && selectedGame.systemId === sys.systemId"
            class="hs-strip"
          >
            <span class="hs-strip-name">{{ displayName(selectedGame.romName) }}</span>
          </div>

        </div>
      </div>

    </div>
  </div>
</template>

