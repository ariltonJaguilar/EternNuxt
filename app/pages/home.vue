<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { useFavorites }   from '~/composables/useFavorites'
import { useGameScraper, localMediaUrl } from '~/composables/useGameScraper'
import { useInputManager } from '~/composables/useInputManager'
import { useRomScanner }  from '~/composables/useRomScanner'
import { useBottomBar }   from '~/composables/useBottomBar'
import { useGameHistory } from '~/composables/useGameHistory'
import { useRetroAchievements, fetchGameAchievements, type RaGameProgress } from '~/composables/useRetroAchievements'

const { t } = useI18n()

const fav     = useFavorites()
const scraper = useGameScraper()
const input   = useInputManager()
const scanner = useRomScanner()
const bar     = useBottomBar()
const ra      = useRetroAchievements()
const { lastPlayed } = useGameHistory()

// ── Recently played: scraped title + RA progress ──────────────────────────────
const recentGameTitle = computed(() => {
  const lp = lastPlayed.value
  if (!lp) return ''
  const cached = scraper.getCached(lp.systemId, lp.romName)
  if (cached?.names?.length) {
    return cached.names.find(n => n.region === 'wor')?.text ?? cached.names[0]?.text ?? lp.romName.replace(/\.\w+$/, '')
  }
  return lp.romName.replace(/\.\w+$/, '')
})

const recentRaProgress = ref<RaGameProgress | null>(null)

watch([lastPlayed, recentGameTitle], async ([lp, title]) => {
  if (!lp || !title || !ra.isRaLoggedIn.value) { recentRaProgress.value = null; return }
  recentRaProgress.value = await fetchGameAchievements(lp.systemId, title)
}, { immediate: true })

// ── Search overlay ────────────────────────────────────────────────────────────
const searchOpen = ref(false)

// ── Bottom bar hints ──────────────────────────────────────────────────────────
bar.setNavMenu(true)
bar.setHints([
  { action: 'options', label: t('hints.editHomescreen'), side: 'left' },
  { action: 'confirm', label: t('hints.open'),           side: 'right' },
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
const selectedIndex = ref(0)
const editMode      = ref(false)
const grabbedIndex  = ref<number | null>(null)

// The 2×2 "recently played" tile occupies 4 slots on page 0 when available.
// Require itemsPerPage > 4 so at least one regular item fits alongside the tile.
const hasRecentTile = computed(() =>
  lastPlayed.value !== null && cols.value >= 2 && rows.value >= 2 && itemsPerPage.value > 4
)
// True only on page 0 where the tile is actually rendered
const tileActive = computed(() => page.value === 0 && hasRecentTile.value)
// How many regular game slots fit on page 0 when the recent tile is present
const page0Capacity = computed(() =>
  hasRecentTile.value ? Math.max(0, itemsPerPage.value - 4) : itemsPerPage.value
)

// +1 slot for the "Add" cell (hidden in edit mode)
const totalDisplayItems = computed(() =>
  editMode.value ? allFavGames.value.length : allFavGames.value.length + 1
)
const totalPages = computed(() => {
  const total = totalDisplayItems.value
  if (total <= 0) return 1
  // page 0 holds page0Capacity, subsequent pages hold itemsPerPage
  const afterPage0 = Math.max(0, total - page0Capacity.value)
  return Math.max(1, 1 + Math.ceil(afterPage0 / itemsPerPage.value))
})
const pageItems = computed(() => {
  if (page.value === 0) {
    return allFavGames.value.slice(0, page0Capacity.value)
  }
  const start = page0Capacity.value + (page.value - 1) * itemsPerPage.value
  return allFavGames.value.slice(start, start + itemsPerPage.value)
})

// Global offset for the current page (used for swap operations)
const pageGlobalOffset = computed(() => {
  if (page.value === 0) return 0
  return page0Capacity.value + (page.value - 1) * itemsPerPage.value
})

// Add cell lives at global index allFavGames.length; show it on whichever page it lands
const addCellLocalIndex = computed(() => {
  return allFavGames.value.length - pageGlobalOffset.value
})

const showAddCell = computed(() => {
  if (editMode.value) return false
  if (addCellLocalIndex.value < 0) return false
  const cap = page.value === 0 ? page0Capacity.value : itemsPerPage.value
  return addCellLocalIndex.value < cap
})
// Total navigable slots on current page (real items + optional add cell)
const pageItemCount = computed(() =>
  pageItems.value.length + (showAddCell.value ? 1 : 0)
)

watch(totalPages, (total) => { if (page.value >= total) page.value = Math.max(0, total - 1) })

watch([editMode, grabbedIndex, allFavGames], () => {
  if (allFavGames.value.length === 0) {
    bar.setHintsLive([{ action: 'confirm', label: t('hints.addGame'), side: 'right' }])
    return
  }
  if (editMode.value) {
    bar.setHintsLive([
      { action: 'options', label: t('hints.exitEditMode'), side: 'left' },
      { action: 'delete',  label: t('hints.remove'),       side: 'right' },
      { action: 'confirm', label: grabbedIndex.value !== null ? t('hints.drop') : t('hints.grab'), side: 'right' },
    ])
  } else {
    bar.setHintsLive([
      { action: 'options', label: t('hints.editHomescreen'), side: 'left' },
      { action: 'confirm', label: t('hints.open'),           side: 'right' },
    ])
  }
}, { immediate: true })

watch(pageItemCount, (count) => {
  if (selectedIndex.value >= count) selectedIndex.value = Math.max(0, count - 1)
})

watch(hasRecentTile, (hasTile) => {
  if (!hasTile && selectedIndex.value === -1) selectedIndex.value = 0
})

// ── Virtual position helpers (for grid nav with the 2×2 recent tile) ──────────

/**
 * Returns the visual {row, col} of a local item index.
 * idx === -1 means the 2×2 recent tile (anchored at row=0, col=0).
 * When tileActive, items are laid out:
 *   rows 0-1: cols [2..c-1] — beside the tile
 *   row  2+:  cols [0..c-1] — below the tile
 */
function getVirtualPos(idx: number): { row: number; col: number } {
  if (idx === -1) return { row: 0, col: 0 }
  if (!tileActive.value) {
    return { row: Math.floor(idx / cols.value), col: idx % cols.value }
  }
  const c = cols.value
  const rightCols = c - 2           // columns available beside the tile
  const inTileRows = 2 * rightCols  // items placed in rows 0-1
  if (rightCols > 0 && idx < inTileRows) {
    return { row: Math.floor(idx / rightCols), col: 2 + (idx % rightCols) }
  }
  const j = idx - inTileRows
  return { row: 2 + Math.floor(j / c), col: j % c }
}

/**
 * Returns the local item index at a virtual grid position, or null if empty/OOB.
 * Returns -1 when (row, col) falls inside the tile zone (rows 0-1, cols 0-1).
 */
function getIndexAtVirtualPos(row: number, col: number): number | null {
  const c = cols.value
  const r = rows.value
  if (row < 0 || row >= r || col < 0 || col >= c) return null
  if (!tileActive.value) {
    const idx = row * c + col
    return idx < pageItemCount.value ? idx : null
  }
  // 2×2 tile zone
  if (row < 2 && col < 2) return -1
  const rightCols = c - 2
  const inTileRows = 2 * rightCols
  if (row < 2 && col >= 2 && rightCols > 0) {
    const idx = row * rightCols + (col - 2)
    return idx < pageItemCount.value ? idx : null
  }
  const idx = inTileRows + (row - 2) * c + col
  return idx < pageItemCount.value ? idx : null
}

function navigate(rowD: number, colD: number) {
  // Edit mode with grabbed item: swap positions instead of moving cursor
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
        pageGlobalOffset.value + grabbed,
        pageGlobalOffset.value + targetLocal,
      )
      grabbedIndex.value  = targetLocal
      selectedIndex.value = targetLocal
    }
    return
  }

  const c = cols.value
  const r = rows.value

  // ── Tile is currently selected ────────────────────────────────────────────
  if (selectedIndex.value === -1) {
    if (colD > 0) {
      // Right: jump to first item beside the tile (col 2, row 0)
      const ni = getIndexAtVirtualPos(0, 2)
      if (ni !== null && ni !== -1) selectedIndex.value = ni
    } else if (colD < 0) {
      if (page.value > 0) { page.value--; nextTick(() => { selectedIndex.value = 0 }) }
    } else if (rowD > 0) {
      // Down: jump to first item below the tile (row 2, col 0)
      const ni = getIndexAtVirtualPos(2, 0)
      if (ni !== null && ni !== -1) selectedIndex.value = ni
    }
    // Up from tile: no-op (already at top)
    return
  }

  // ── Regular item selected ─────────────────────────────────────────────────
  const cur = getVirtualPos(selectedIndex.value)

  if (colD !== 0) {
    const newCol = cur.col + colD
    if (newCol < 0) {
      if (page.value > 0) {
        page.value--
        nextTick(() => {
          // Land on rightmost item of same row on previous page
          for (let col = c - 1; col >= 0; col--) {
            const ni = getIndexAtVirtualPos(cur.row, col)
            if (ni !== null) { selectedIndex.value = ni === -1 ? -1 : ni; return }
          }
          selectedIndex.value = Math.max(0, pageItems.value.length - 1)
        })
      }
      return
    }
    if (newCol >= c) {
      if (page.value < totalPages.value - 1) {
        page.value++
        nextTick(() => {
          const ni = getIndexAtVirtualPos(cur.row, 0)
          selectedIndex.value = ni !== null ? ni : 0
        })
      }
      return
    }
    const ni = getIndexAtVirtualPos(cur.row, newCol)
    if (ni !== null) selectedIndex.value = ni
    return
  }

  if (rowD !== 0) {
    const newRow = Math.max(0, Math.min(r - 1, cur.row + rowD))
    const ni = getIndexAtVirtualPos(newRow, cur.col)
    if (ni !== null) selectedIndex.value = ni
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
  // HomeSearch component handles keys while open
  if (searchOpen.value) return
  if ((e.target as HTMLElement)?.tagName === 'INPUT') return
  // Panel is open — it handles its own keys via capture listener; ignore here
  if (panelGame.value) return
  // Empty state: only Enter matters
  if (allFavGames.value.length === 0) {
    if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); searchOpen.value = true }
    return
  }
  switch (e.code) {
    case 'ArrowRight': e.preventDefault(); navigate(0,  1); break
    case 'ArrowLeft':  e.preventDefault(); navigate(0, -1); break
    case 'ArrowDown':  e.preventDefault(); navigate(1,  0); break
    case 'ArrowUp':    e.preventDefault(); navigate(-1, 0); break
    case 'Enter': case 'Space': e.preventDefault(); openSelected(); break
    case 'Tab':        e.preventDefault(); toggleEditMode(); break
    case 'KeyF':       e.preventDefault(); if (editMode.value) removeSelected(); break
    case 'PageDown':   e.preventDefault(); if (!editMode.value) nextPage(); break
    case 'PageUp':     e.preventDefault(); if (!editMode.value) prevPage(); break
  }
}

// ── Gamepad handling (edge-triggered via pressedButtons watch) ────────────────

const _prevButtons = ref<Set<number>>(new Set())

watch(input.pressedButtons, (buttons) => {
  const newPresses = [...buttons].filter(b => !_prevButtons.value.has(b))
  for (const btn of newPresses) {
    if (searchOpen.value) continue                      // search overlay active
    if (panelGame.value) continue                       // panel handles its own gamepad input
    if (allFavGames.value.length === 0) {
      if (btn === 0) searchOpen.value = true             // A / Cross → open search when empty
      continue
    }
    if (btn === 8)  { toggleEditMode(); continue }     // Select → toggle edit mode
    if (btn === 3)  { if (editMode.value) removeSelected(); continue }  // Y → remove in edit mode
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

const selectedItem = computed(() => {
  if (selectedIndex.value === -1) return lastPlayed.value
  return pageItems.value[selectedIndex.value] ?? null
})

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
  if (allFavGames.value.length === 0) return   // nothing to edit when list is empty
  editMode.value = !editMode.value
  if (!editMode.value) grabbedIndex.value = null
  if (editMode.value && selectedIndex.value === -1) selectedIndex.value = 0
}

/** Remove the currently selected game from favorites */
function removeSelected() {
  const item = pageItems.value[selectedIndex.value]
  if (!item) return
  if (grabbedIndex.value === selectedIndex.value) grabbedIndex.value = null
  fav.toggleGame(item.systemId, item.romName)
}

/** Remove a specific game from favorites (used by the X button in template) */
function removeFavGame(item: { systemId: string; romName: string }) {
  fav.toggleGame(item.systemId, item.romName)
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
      pageGlobalOffset.value + grabbedIndex.value,
      pageGlobalOffset.value + i,
    )
    grabbedIndex.value = null
  }
  selectedIndex.value = grabbedIndex.value ?? i
}

function openSelected() {
  if (allFavGames.value.length === 0) { searchOpen.value = true; return }
  if (editMode.value) { if (selectedIndex.value !== -1) grabDrop(selectedIndex.value); return }
  if (selectedIndex.value === -1 && lastPlayed.value) {
    panelGame.value = { systemId: lastPlayed.value.systemId, systemName: lastPlayed.value.systemName, romName: lastPlayed.value.romName }
    return
  }
  if (showAddCell.value && selectedIndex.value === addCellLocalIndex.value) { searchOpen.value = true; return }
  const item = pageItems.value[selectedIndex.value]
  if (item) panelGame.value = { ...item }
}

function openFromPanel(tab?: string) {
  if (!panelGame.value) return
  const q: Record<string, string> = {
    system:  panelGame.value.systemId,
    rom:     panelGame.value.romName,
    sysname: panelGame.value.systemName,
  }
  if (tab) q.tab = tab
  panelGame.value = null
  void navigateTo({ path: '/game', query: q })
}

function startEditFromPanel() {
  if (!panelGame.value) return
  const globalIdx = allFavGames.value.findIndex(
    g => g.systemId === panelGame.value!.systemId && g.romName === panelGame.value!.romName,
  )
  panelGame.value = null
  if (globalIdx === -1) return
  // Determine which page this game lands on accounting for page0Capacity
  let targetPage = 0
  let localIdx   = globalIdx
  if (globalIdx >= page0Capacity.value) {
    const afterPage0 = globalIdx - page0Capacity.value
    targetPage = 1 + Math.floor(afterPage0 / itemsPerPage.value)
    localIdx   = afterPage0 % itemsPerPage.value
  }
  page.value = targetPage
  selectedIndex.value = localIdx
  editMode.value      = true
  grabbedIndex.value  = localIdx
}

function openItem(i: number) {
  selectedIndex.value = i
  if (editMode.value) { grabDrop(i); return }
  if (showAddCell.value && i === addCellLocalIndex.value) { searchOpen.value = true; return }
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

onMounted(() => {
  window.addEventListener('keydown', onKeyDown)
  // Resolve cover art blob URLs for all favorited games so subsequent
  // visits to this page display instantly from local storage.
  for (const item of allFavGames.value) {
    void scraper.resolveLocalUrls(item.systemId, item.romName, ['box-2D'])
  }
})

// Also resolve covers for any newly-added games
watch(allFavGames, (games) => {
  for (const item of games) {
    void scraper.resolveLocalUrls(item.systemId, item.romName, ['box-2D'])
  }
})
onUnmounted(() => { window.removeEventListener('keydown', onKeyDown); _ro?.disconnect() })
</script>

<template>
  <main class="app-page home-page">

    <!-- Title bar: full-bleed accent strip with selected game info.
         Always rendered to reserve the 36px slot; hidden via CSS when empty. -->
    <div class="home-titlebar" :class="{ 'home-titlebar--empty': !selectedMetaParts.length }">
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
        <img src="/onboard-joystick.png" class="home-empty-img" alt="" draggable="false" />
        <p class="home-empty-title">Still no games in here :(</p>
        <p class="home-empty-sub">Add here your favorite games to quickly access them from the home screen</p>
        <button class="home-empty-add-btn" @click="searchOpen = true">+ Add a game</button>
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
            <!-- Recently played 2×2 tile — always first on page 0, cannot be moved -->
            <div
              v-if="page === 0 && hasRecentTile && lastPlayed"
              class="fav-cell fav-cell--recent"
              :class="{
                'fav-cell--selected':    selectedIndex === -1,
                'fav-cell--edit':        editMode,
                'fav-cell--recent--lg':  baseCellSize >= 150,
              }"
              style="grid-column: span 2; grid-row: span 2; aspect-ratio: 1;"
              @click="selectedIndex = -1; openSelected()"
              @mouseenter="selectedIndex = -1"
            >
              <!-- Cover art -->
              <img
                v-if="localMediaUrl(lastPlayed.systemId, lastPlayed.romName, 'box-2D')"
                :src="localMediaUrl(lastPlayed.systemId, lastPlayed.romName, 'box-2D')"
                class="fav-cell-art"
                :alt="lastPlayed.romName"
                draggable="false"
              />
              <div v-else class="fav-cell-noart">
                <svg viewBox="0 0 24 24" fill="none" width="56" height="56" class="fav-cell-noart-icon">
                  <rect x="3" y="3" width="18" height="18" rx="2" stroke="currentColor" stroke-width="1.5"/>
                  <circle cx="8.5" cy="8.5" r="1.5" fill="currentColor"/>
                  <path d="M21 15l-5-5L5 21" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
                </svg>
              </div>

              <!-- Dark overlay film -->
              <div class="fav-cell-recent-film" />

              <!-- Content overlay -->
              <div class="fav-cell-recent-content">
                <span class="fav-cell-recent-label">Played Recently</span>
                <span class="fav-cell-recent-name">{{ recentGameTitle || lastPlayed.romName.replace(/\.\w+$/, '') }}</span>

                <!-- RA progress (only when logged in and data available) -->
                <div v-if="recentRaProgress && recentRaProgress.numAchievements > 0" class="fav-cell-recent-ach">
                  <div class="fav-cell-recent-ach-header">
                    <span class="fav-cell-recent-ach-label">Achievements</span>
                    <span class="fav-cell-recent-ach-count">{{ recentRaProgress.numAwarded }}/{{ recentRaProgress.numAchievements }}</span>
                  </div>
                  <div class="fav-cell-recent-ach-track">
                    <div
                      class="fav-cell-recent-ach-bar"
                      :style="{ width: `${Math.round(recentRaProgress.numAwarded / recentRaProgress.numAchievements * 100)}%` }"
                    />
                  </div>
                </div>
              </div>

              <!-- Selection ring -->
              <div v-if="selectedIndex === -1" class="fav-cell-ring" />

              <!-- Lock icon in edit mode -->
              <div v-if="editMode" class="fav-cell-lock">
                <svg viewBox="0 0 24 24" fill="none" width="12" height="12">
                  <rect x="5" y="11" width="14" height="10" rx="2" stroke="currentColor" stroke-width="2"/>
                  <path d="M8 11V7a4 4 0 0 1 8 0v4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
                </svg>
              </div>
            </div>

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
              <!-- Cover art (box-2D from local blob cache, falls back to remote URL) -->
              <img
                v-if="localMediaUrl(item.systemId, item.romName, 'box-2D')"
                :src="localMediaUrl(item.systemId, item.romName, 'box-2D')"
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

              <!-- Remove button (edit mode only) -->
              <button
                v-if="editMode"
                class="fav-cell-remove"
                @click.stop="removeFavGame(item)"
                aria-label="Remove from favorites"
              >
                <svg viewBox="0 0 24 24" fill="none" width="12" height="12">
                  <path d="M18 6 6 18M6 6l12 12" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>
                </svg>
              </button>
            </div>

            <!-- Add game cell — always last slot, hidden in edit mode -->
            <div
              v-if="showAddCell"
              class="fav-cell fav-cell-add"
              :class="{ 'fav-cell--selected': selectedIndex === addCellLocalIndex }"
              :style="{ '--cs': `${cellSize}px` }"
              @click="openItem(addCellLocalIndex)"
              @mouseenter="selectedIndex = addCellLocalIndex"
            >
              <svg viewBox="0 0 24 24" fill="none" width="32" height="32" class="fav-cell-add-icon">
                <path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>
              </svg>
              <div v-if="selectedIndex === addCellLocalIndex" class="fav-cell-ring" />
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
        @open-detail="openFromPanel($event)"
        @start-edit="startEditFromPanel()"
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

  <!-- Search overlay -->
  <Teleport to="body">
    <Transition name="search-fade">
      <HomeSearch v-if="searchOpen" @close="searchOpen = false" />
    </Transition>
  </Teleport>
</template>
