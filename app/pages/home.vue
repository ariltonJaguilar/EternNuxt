<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { useFavorites }   from '~/composables/useFavorites'
import { useGameScraper } from '~/composables/useGameScraper'
import { useInputManager } from '~/composables/useInputManager'
import { useRomScanner }  from '~/composables/useRomScanner'
import { useBottomBar }   from '~/composables/useBottomBar'

const fav     = useFavorites()
const scraper = useGameScraper()
const input   = useInputManager()
const scanner = useRomScanner()
const bar     = useBottomBar()

// ── Bottom bar hints ──────────────────────────────────────────────────────────
bar.setNavMenu(true)
bar.setHints([
  { action: 'options', label: 'Edit Homescreen', side: 'left' },
  { action: 'confirm', label: 'Open', side: 'right' },
])

// ── Build flat list of all favorited games ────────────────────────────────────

const systemNames = computed<Record<string, string>>(() => {
  const names: Record<string, string> = {}
  for (const r of scanner.loadCached()?.results ?? []) names[r.systemId] = r.systemName
  return names
})

const allFavGames = computed(() =>
  fav.orderedGames.value.map(g => ({
    ...g,
    systemName: systemNames.value[g.systemId] ?? g.systemId,
  }))
)

// ── Responsive grid sizing via ResizeObserver ─────────────────────────────────

const gridAreaRef     = ref<HTMLElement | null>(null)
const containerWidth  = ref(360)
const containerHeight = ref(600)
const GAP = 12
// Reserve height for dots row + gap when paginated (≈ 28px)
const DOTS_RESERVE = 28

// Base target cell size: 100px on small screens, 200px on large
// Target cell size based on available content width:
//   < 900px  → 100px  (phones, small tablets — ~6 cols at 700px)
//   < 1400px → 150px  (standard laptops — ~6 cols at 1280px)
//   ≥ 1400px → 200px  (large desktops — ~7 cols at 1920px)
const baseCellSize = computed(() => {
  const w = containerWidth.value
  if (w < 900)  return 100
  if (w < 1400) return 150
  return 200
})

// How many cells fit in each dimension at the target size
const cols = computed(() =>
  Math.max(1, Math.floor((containerWidth.value + GAP) / (baseCellSize.value + GAP))),
)
const rows = computed(() => {
  // Always at least 2 rows so landscape / tiny screens never collapse to a single strip
  const availH = Math.max(0, containerHeight.value - DOTS_RESERVE)
  return Math.max(2, Math.floor((availH + GAP) / (baseCellSize.value + GAP)))
})

// Actual cell size: constrained so grid never overflows either dimension
const cellSizeW = computed(() =>
  Math.floor((containerWidth.value - (cols.value - 1) * GAP) / cols.value),
)
const cellSizeH = computed(() => {
  const availH = Math.max(0, containerHeight.value - DOTS_RESERVE)
  return Math.max(1, Math.floor((availH - (rows.value - 1) * GAP) / rows.value))
})
const cellSize = computed(() => Math.min(cellSizeW.value, cellSizeH.value))

// ── Pagination ────────────────────────────────────────────────────────────────

const itemsPerPage = computed(() => rows.value * cols.value)
const page         = ref(0)
const totalPages   = computed(() =>
  Math.max(1, Math.ceil(allFavGames.value.length / itemsPerPage.value)),
)
const pageItems = computed(() => {
  const start = page.value * itemsPerPage.value
  return allFavGames.value.slice(start, start + itemsPerPage.value)
})

watch(totalPages, (total) => { if (page.value >= total) page.value = Math.max(0, total - 1) })

// ── Selection state ───────────────────────────────────────────────────────────

const selectedIndex = ref(0)
const editMode      = ref(false)
const grabbedIndex  = ref<number | null>(null)

watch([editMode, grabbedIndex], () => {
  if (editMode.value) {
    bar.setHintsLive([
      { action: 'options', label: 'Exit Edit Mode', side: 'left' },
      { action: 'confirm', label: grabbedIndex.value !== null ? 'Drop' : 'Grab', side: 'right' },
    ])
  } else {
    bar.setHintsLive([
      { action: 'options', label: 'Edit Homescreen', side: 'left' },
      { action: 'confirm', label: 'Open', side: 'right' },
    ])
  }
})

watch(pageItems, (items) => {
  if (selectedIndex.value >= items.length) selectedIndex.value = Math.max(0, items.length - 1)
})

function navigate(rowD: number, colD: number) {
  // In edit mode with a grabbed item: swap positions instead of moving cursor
  if (editMode.value && grabbedIndex.value !== null) {
    const c       = cols.value
    const grabbed = grabbedIndex.value
    const row     = Math.floor(grabbed / c)
    const col     = grabbed % c
    let targetLocal: number | null = null
    if (colD !== 0) {
      const newCol = col + colD
      if (newCol >= 0 && newCol < c) {
        const ni = row * c + newCol
        if (ni < pageItems.value.length) targetLocal = ni
      }
    } else if (rowD !== 0) {
      const newRow = row + rowD
      if (newRow >= 0) {
        const ni = newRow * c + col
        if (ni >= 0 && ni < pageItems.value.length) targetLocal = ni
      }
    }
    if (targetLocal !== null) {
      fav.swapHomeGames(
        page.value * itemsPerPage.value + grabbed,
        page.value * itemsPerPage.value + targetLocal,
      )
      grabbedIndex.value  = targetLocal
      selectedIndex.value = targetLocal
    }
    return
  }
  const c     = cols.value
  const r     = rows.value
  const total = pageItems.value.length
  const row   = Math.floor(selectedIndex.value / c)
  const col   = selectedIndex.value % c

  if (colD !== 0) {
    const newCol = col + colD
    if (newCol < 0) {
      if (page.value > 0) {
        page.value--
        nextTick(() => {
          const n       = pageItems.value.length
          const rowLast = Math.min(row * c + c - 1, n - 1)
          selectedIndex.value = rowLast >= row * c ? rowLast : Math.max(0, n - 1)
        })
      }
      return
    }
    if (newCol >= c) {
      if (page.value < totalPages.value - 1) {
        page.value++
        nextTick(() => {
          const rowStart = row * c
          selectedIndex.value = rowStart < pageItems.value.length ? rowStart : 0
        })
      }
      return
    }
    const ni = row * c + newCol
    if (ni < total) selectedIndex.value = ni
    return
  }

  if (rowD !== 0) {
    const newRow = Math.max(0, Math.min(r - 1, row + rowD))
    const ni = newRow * c + col
    if (ni < total) selectedIndex.value = ni
  }
}

function prevPage() {
  if (page.value > 0) { page.value--; selectedIndex.value = 0 }
}

function nextPage() {
  if (page.value < totalPages.value - 1) { page.value++; selectedIndex.value = 0 }
}

// ── Keyboard handling ─────────────────────────────────────────────────────────

function onKeyDown(e: KeyboardEvent) {
  if ((e.target as HTMLElement)?.tagName === 'INPUT') return
  // Panel is open — it handles its own keys via capture listener; ignore here
  if (panelGame.value) return
  switch (e.code) {
    case 'ArrowRight': e.preventDefault(); navigate(0,  1); break
    case 'ArrowLeft':  e.preventDefault(); navigate(0, -1); break
    case 'ArrowDown':  e.preventDefault(); navigate(1,  0); break
    case 'ArrowUp':    e.preventDefault(); navigate(-1, 0); break
    case 'Enter': case 'Space': e.preventDefault(); openSelected(); break
    case 'Tab':        e.preventDefault(); toggleEditMode(); break
    case 'PageDown':   e.preventDefault(); if (!editMode.value) nextPage(); break
    case 'PageUp':     e.preventDefault(); if (!editMode.value) prevPage(); break
  }
}

// ── Gamepad handling (edge-triggered via pressedButtons watch) ────────────────

const _prevButtons = ref<Set<number>>(new Set())

watch(input.pressedButtons, (buttons) => {
  const newPresses = [...buttons].filter(b => !_prevButtons.value.has(b))
  for (const btn of newPresses) {
    if (panelGame.value) continue   // panel handles its own gamepad input
    if (btn === 8)  { toggleEditMode(); continue }     // Select → toggle edit mode
    if (btn === 0)  { openSelected(); continue }       // A / Cross
    if (btn === 12) { navigate(-1, 0); continue }      // D-pad Up
    if (btn === 13) { navigate(1,  0); continue }      // D-pad Down
    if (btn === 14) { navigate(0, -1); continue }      // D-pad Left
    if (btn === 15) { navigate(0,  1); continue }      // D-pad Right
    if (!editMode.value) {
      if (btn === 4)  prevPage()                       // L shoulder
      if (btn === 5)  nextPage()                       // R shoulder
    }
  }
  _prevButtons.value = new Set(buttons)
})

// ── Title bar helpers ─────────────────────────────────────────────────────────

/** Returns the best display name for a game (scraped world name → first scraped name → stripped romName). */
function gameDisplayName(item: { systemId: string; romName: string }): string {
  const cached = scraper.getCached(item.systemId, item.romName)
  if (cached?.names?.length) {
    const name = cached.names.find(n => n.region === 'wor')?.text ?? cached.names[0]?.text
    if (name) return name
  }
  return item.romName.replace(/\.\w+$/, '')
}

const selectedItem = computed(() => pageItems.value[selectedIndex.value] ?? null)

/**
 * Ordered info parts for the title bar: [title, year?, systemName?]
 * Separated by dots in the template.
 */
const selectedMetaParts = computed((): string[] => {
  const item = selectedItem.value
  if (!item) return []
  const cached = scraper.getCached(item.systemId, item.romName)
  const name = cached?.names?.length
    ? (cached.names.find(n => n.region === 'wor')?.text ?? cached.names[0]?.text ?? item.romName.replace(/\.\w+$/, ''))
    : item.romName.replace(/\.\w+$/, '')
  const dateEntry = cached?.releaseDates?.find(d => d.region === 'wor') ?? cached?.releaseDates?.[0]
  const year = dateEntry?.text?.split('-')[0]
  const parts: string[] = [name]
  if (year) parts.push(year)
  if (item.systemName) parts.push(item.systemName)
  return parts
})

// ── Game panel + detail drawer ───────────────────────────────────────────────

const panelGame = ref<{ systemId: string; systemName: string; romName: string } | null>(null)
const openGame  = ref<{ systemId: string; systemName: string; romName: string } | null>(null)

function toggleEditMode() {
  editMode.value = !editMode.value
  if (!editMode.value) grabbedIndex.value = null
}

function grabDrop(i: number) {
  if (grabbedIndex.value === null) {
    // Nothing grabbed yet — pick this item up
    grabbedIndex.value = i
  } else if (grabbedIndex.value === i) {
    // Tapped the grabbed item again — drop it in place
    grabbedIndex.value = null
  } else {
    // Tapped a different item — swap with the grabbed one then clear
    fav.swapHomeGames(
      page.value * itemsPerPage.value + grabbedIndex.value,
      page.value * itemsPerPage.value + i,
    )
    grabbedIndex.value = null
  }
  selectedIndex.value = grabbedIndex.value ?? i
}

function openSelected() {
  if (editMode.value) { grabDrop(selectedIndex.value); return }
  const item = pageItems.value[selectedIndex.value]
  if (item) panelGame.value = { ...item }
}

function openItem(i: number) {
  selectedIndex.value = i
  if (editMode.value) { grabDrop(i); return }
  const item = pageItems.value[i]
  if (item) panelGame.value = { ...item }
}

// ── Touch swipe for page change ───────────────────────────────────────────────

let _touchStartX: number | null = null

function onTouchStart(e: TouchEvent) {
  _touchStartX = e.touches[0]?.clientX ?? null
}

function onTouchEnd(e: TouchEvent) {
  if (_touchStartX === null) return
  const dx = (e.changedTouches[0]?.clientX ?? _touchStartX) - _touchStartX
  _touchStartX = null
  if (Math.abs(dx) < 40) return    // ignore taps / tiny movements
  if (editMode.value) return        // no page swipe during edit mode
  if (dx < 0) nextPage()            // swipe left  → next page
  else         prevPage()            // swipe right → previous page
}

// ── Lifecycle ─────────────────────────────────────────────────────────────────

let _ro: ResizeObserver | null = null

// Use watch (not just onMounted) so the observer still connects when the ref
// becomes available after mount — e.g. after a hydration-mismatch re-render
// caused by localStorage being unavailable on the server.
watch(gridAreaRef, (el) => {
  _ro?.disconnect()
  _ro = null
  if (!el) return
  _ro = new ResizeObserver(([entry]) => {
    containerWidth.value  = entry!.contentRect.width
    containerHeight.value = entry!.contentRect.height
  })
  _ro.observe(el)
}, { immediate: true })

onMounted(() => { window.addEventListener('keydown', onKeyDown) })
onUnmounted(() => { window.removeEventListener('keydown', onKeyDown); _ro?.disconnect() })
</script>

<template>
  <main class="app-page home-page">

    <!-- Title bar: full-bleed accent strip with selected game info -->
    <div class="home-titlebar">
      <div v-if="selectedMetaParts.length" class="home-titlebar-inner">
        <template v-for="(part, i) in selectedMetaParts" :key="i">
          <span v-if="i > 0" class="home-titlebar-dot" aria-hidden="true">●</span>
          <span :class="i === 0 ? 'home-titlebar-name' : 'home-titlebar-meta'">{{ part }}</span>
        </template>
      </div>
    </div>

    <!-- Grid area — always rendered so ResizeObserver connects immediately at mount -->
    <div ref="gridAreaRef" class="home-grid-wrap"
      @touchstart.passive="onTouchStart"
      @touchend.passive="onTouchEnd"
    >

      <!-- Empty state -->
      <div v-if="allFavGames.length === 0" class="home-empty">
        <svg viewBox="0 0 24 24" width="52" height="52" fill="none" class="home-empty-icon">
          <path d="M12 17.3L5.6 20l1-6.1L2 9.6l6.2-.9L12 3l3.8 5.7 6.2.9-4.6 4.3L18.4 20z"
            stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
        </svg>
        <p class="home-empty-title">No favorites yet</p>
        <p class="home-empty-sub">Open the Systems tab, expand a platform and tap ★ on any game.</p>
      </div>

      <!-- Grid -->
      <template v-else>
        <div class="home-grid-canvas">
        <Transition name="hg-fade" mode="out-in">
          <div
            :key="page"
            class="home-grid"
            :class="{ 'home-grid--edit': editMode }"
            :style="{
              gridTemplateColumns: `repeat(${cols}, ${cellSize}px)`,
              gap: `${GAP}px`,
              justifyContent: 'center',
            }"
          >
            <div
              v-for="(item, i) in pageItems"
              :key="`${item.systemId}::${item.romName}`"
              class="fav-cell"
              :class="{
                'fav-cell--selected': i === selectedIndex,
                'fav-cell--grabbed':  editMode && i === grabbedIndex,
                'fav-cell--edit':     editMode && i !== grabbedIndex,
              }"
              :style="{ '--cs': `${cellSize}px` }"
              @click="openItem(i)"
              @mouseenter="selectedIndex = i"
            >
              <!-- Cover art (box-2D from scraped cache) -->
              <img
                v-if="scraper.getCached(item.systemId, item.romName)?.mediaUrls?.['box-2D']"
                :src="scraper.getCached(item.systemId, item.romName)!.mediaUrls['box-2D']"
                class="fav-cell-art"
                :alt="item.romName"
                draggable="false"
              />
              <!-- No-art placeholder -->
              <div v-else class="fav-cell-noart">
                <svg viewBox="0 0 24 24" fill="none" width="36" height="36" class="fav-cell-noart-icon">
                  <rect x="3" y="3" width="18" height="18" rx="2" stroke="currentColor" stroke-width="1.5"/>
                  <circle cx="8.5" cy="8.5" r="1.5" fill="currentColor"/>
                  <path d="M21 15l-5-5L5 21" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
                </svg>
                <div class="fav-cell-label">
                  <span class="fav-cell-name">{{ gameDisplayName(item) }}</span>
                </div>
              </div>

              <!-- Selection ring -->
              <div v-if="i === selectedIndex" class="fav-cell-ring" />
            </div>
          </div>
        </Transition>
        </div>

        <!-- Page dots -->
        <div v-if="totalPages > 1" class="home-dots">
          <button
            v-for="p in totalPages"
            :key="p"
            class="home-dot"
            :class="{ 'home-dot--active': p - 1 === page }"
            @click="page = p - 1; selectedIndex = 0"
            :aria-label="`Page ${p}`"
          />
        </div>
      </template>

    </div>

    <!-- Home game panel (quick-action side panel) -->
    <Teleport to="body">
      <HomeGamePanel
        v-if="panelGame"
        :system-id="panelGame.systemId"
        :system-name="panelGame.systemName"
        :rom-name="panelGame.romName"
        @close="panelGame = null"
        @open-detail="openGame = { ...panelGame! }; panelGame = null"
        @achievements="navigateTo('/achievements'); panelGame = null"
      />
    </Teleport>

    <!-- Game detail drawer (opened from panel → View in Library) -->
    <Teleport to="body">
      <GameDetailDrawer
        v-if="openGame"
        :system-id="openGame.systemId"
        :system-name="openGame.systemName"
        :rom-name="openGame.romName"
        @close="openGame = null"
      />
    </Teleport>

  </main>
</template>
