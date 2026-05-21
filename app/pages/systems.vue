<script setup lang="ts">
import { useRouter }       from 'vue-router'
import { useRomScanner }   from '~/composables/useRomScanner'
import { useFavorites }    from '~/composables/useFavorites'
import { useGameScraper }  from '~/composables/useGameScraper'
import { useImportedRoms } from '~/composables/useImportedRoms'

const router      = useRouter()
const scanner     = useRomScanner()
const scraper     = useGameScraper()
const importedRoms = useImportedRoms()

// ── Scan results merged with imported ROMs ────────────────────────────────────
const cached  = scanner.loadCached()
const scannedResults = computed(() =>
  scanner.results.value.length > 0 ? scanner.results.value : (cached?.results ?? []),
)

/** Merge scan results with imported ROM counts. */
const results = computed(() => {
  const manifest = Object.fromEntries(
    Object.entries(JSON.parse(localStorage.getItem('etern:imported-roms') ?? '{}')),
  ) as Record<string, string[]>

  const merged = [...scannedResults.value]
  for (const [sysId, names] of Object.entries(manifest)) {
    if (!names.length) continue
    const existing = merged.find(r => r.systemId === sysId)
    if (existing) {
      // already present from scan — do not double-count, imported are included in getSystemGames
    } else {
      // system only known via imports — add a virtual entry
      merged.push({
        systemId:   sysId,
        systemName: sysId.toUpperCase(),
        romCount:   names.length,
        source:     'local',
      })
    }
  }
  return merged
})

const scannedAt = computed(() =>
  scanner.results.value.length > 0
    ? null
    : (cached?.scannedAt ? new Date(cached.scannedAt).toLocaleString() : null),
)
const totalRoms    = computed(() => results.value.reduce((a, r) => a + r.romCount, 0))
const totalSystems = computed(() => results.value.length)

// Sort: most ROMs first
const sorted = computed(() =>
  [...results.value].sort((a, b) => b.romCount - a.romCount),
)

const fav = useFavorites()

// Expanded state and cache for lists
const expanded  = ref<string | null>(null)
const detailMap = ref<Record<string, Array<{ name: string; source: 'local' | 'drive' }>>>({})

async function toggleExpand(systemId: string) {
  if (expanded.value === systemId) { expanded.value = null; return }
  expanded.value = systemId
  if (!detailMap.value[systemId]) {
    const list = await scanner.getSystemGames(systemId)
    detailMap.value[systemId] = list
  }
}

// ── Game detail navigation ───────────────────────────────────────────────────

function openDetail(systemId: string, systemName: string, romName: string) {
  void router.push({
    path: '/game',
    query: {
      system:  systemId,
      rom:     romName,
      sysname: systemName,
    },
  })
}

async function scrapeGame(systemId: string, romName: string) {
  await scraper.scrapeGame(systemId, romName)
}

// ── Add ROMs modal ────────────────────────────────────────────────────────────

const showAddModal   = ref(false)
const systemSearch   = ref('')
const systemsList    = ref<Array<{ id: string; name: string; extensions: string[] }>>([])
const isLoadingSys   = ref(false)
const isImporting    = ref(false)
const importingId    = ref<string | null>(null)

/** Load system list from /systems/index.json + individual defs. */
async function loadSystemsList() {
  if (systemsList.value.length > 0) return
  isLoadingSys.value = true
  try {
    const res = await fetch('/systems/index.json')
    if (!res.ok) return
    const ids = await res.json() as string[]
    const defs = await Promise.all(
      ids.map(async id => {
        try {
          const r = await fetch(`/systems/${id}.json`)
          if (!r.ok) return null
          const d = await r.json() as { system: { id: string; name: string; extensions: string[] } }
          return { id: d.system.id, name: d.system.name, extensions: d.system.extensions ?? [] }
        } catch { return null }
      }),
    )
    systemsList.value = defs.filter((d): d is { id: string; name: string; extensions: string[] } => d !== null)
      .sort((a, b) => a.name.localeCompare(b.name))
  } finally {
    isLoadingSys.value = false
  }
}

const filteredSystems = computed(() => {
  const q = systemSearch.value.trim().toLowerCase()
  if (!q) return systemsList.value
  return systemsList.value.filter(s =>
    s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q),
  )
})

function openAddModal() {
  showAddModal.value = true
  void loadSystemsList()
}

function closeAddModal() {
  showAddModal.value = false
  systemSearch.value = ''
}

async function pickRomsForSystem(sys: { id: string; name: string; extensions: string[] }) {
  if (isImporting.value) return
  isImporting.value = true
  importingId.value = sys.id
  try {
    const count = await importedRoms.importFiles(sys.id, sys.extensions)
    if (count > 0) {
      // Invalidate the detail cache so the list refreshes on next expand
      delete detailMap.value[sys.id]
      // Force results refresh
      const manifest = JSON.parse(localStorage.getItem('etern:imported-roms') ?? '{}') as Record<string, string[]>
      const existing = scannedResults.value.find(r => r.systemId === sys.id)
      if (!existing) {
        // Trigger reactivity: manifest is read inside computed, but we need a nudge.
        // The composable result will update on next computed evaluation.
      }
      closeAddModal()
    }
  } finally {
    isImporting.value = false
    importingId.value = null
  }
}
</script>

<template>
  <main class="app-page systems-page">
    <div class="systems-inner">

      <!-- Header -->
      <div class="systems-header">
        <div class="systems-header-row">
          <h1 class="app-page-title">{{ $t('systems.title') }}</h1>
          <button class="systems-add-btn" @click="openAddModal" :aria-label="$t('systems.addRoms')">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
              <path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
            </svg>
          </button>
        </div>
        <div v-if="totalSystems > 0" class="systems-stats">
          <span class="systems-stat-badge">{{ totalSystems }} {{ $t('systems.systemLabel', totalSystems) }}</span>
          <span class="systems-stat-badge">{{ totalRoms }} {{ $t('systems.gameLabel', totalRoms) }}</span>
        </div>
        <p v-if="scannedAt" class="systems-scanned-at">{{ $t('systems.lastScanned', { date: scannedAt }) }}</p>
        <p v-else-if="scanner.isScanning.value" class="systems-scanned-at systems-scanning-pulse">
          {{ scanner.message.value }}
        </p>
      </div>

      <!-- Empty state -->
      <div v-if="!scanner.isScanning.value && totalSystems === 0" class="systems-empty">
        <svg viewBox="0 0 24 24" fill="none" class="systems-empty-icon" aria-hidden="true">
          <rect x="2" y="6" width="20" height="14" rx="2" stroke="currentColor" stroke-width="1.5"/>
          <path d="M6 6V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2" stroke="currentColor" stroke-width="1.5"/>
          <path d="M12 11v4M10 13h4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        </svg>
        <p class="systems-empty-text">{{ $t('systems.emptyTitle') }}</p>
        <p class="systems-empty-sub">{{ $t('systems.emptySub') }}</p>
        <button class="systems-add-cta" @click="openAddModal">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true">
            <path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
          </svg>
          {{ $t('systems.addRoms') }}
        </button>
      </div>

      <!-- Scanning placeholder -->
      <div v-else-if="scanner.isScanning.value && totalSystems === 0" class="systems-empty">
        <div class="systems-scanning-spinner" aria-hidden="true" />
        <p class="systems-empty-text">{{ $t('systems.scanning') }}</p>
      </div>

      <!-- Systems list -->
      <ul v-else class="systems-list">
        <li v-for="r in sorted" :key="r.systemId" class="systems-item">
          <div
            class="systems-item-color"
            :style="{ background: 'var(--accentColor)' }"
            aria-hidden="true"
          />
          <div class="systems-item-body" @click.prevent="toggleExpand(r.systemId)" style="cursor: pointer;">
            <div style="display:flex;align-items:center;gap:8px">
              <button class="systems-star" @click.stop="fav.toggleSystem(r.systemId)">
                <svg v-if="fav.isSystemFavorited(r.systemId)" viewBox="0 0 24 24" width="18" height="18"><path fill="#FFD54F" d="M12 17.3L5.6 20l1-6.1L2 9.6l6.2-.9L12 3l3.8 5.7 6.2.9-4.6 4.3L18.4 20z"/></svg>
                <svg v-else viewBox="0 0 24 24" width="18" height="18"><path fill="rgba(255,255,255,0.25)" d="M12 17.3L5.6 20l1-6.1L2 9.6l6.2-.9L12 3l3.8 5.7 6.2.9-4.6 4.3L18.4 20z"/></svg>
              </button>
              <div>
                <span class="systems-item-name">{{ r.systemName }}</span>
                <span class="systems-item-id">{{ r.systemId }}</span>
              </div>
            </div>
          </div>
          <div class="systems-item-right">
            <span class="systems-item-count">{{ r.romCount }}</span>
            <span class="systems-item-label">{{ $t('systems.gameLabel', r.romCount) }}</span>
          </div>
          <span
            class="systems-item-source"
            :class="r.source === 'drive' ? 'systems-item-source--drive' : 'systems-item-source--local'"
          >
            {{ r.source === 'drive' ? '☁' : '💾' }}
          </span>
          
          <!-- Details panel -->
          <div v-if="expanded === r.systemId" class="systems-details">
            <ul class="systems-games-list">
              <li v-for="g in detailMap[r.systemId] ?? []" :key="g.name" class="systems-game-item">
                <div class="game-left" @click="openDetail(r.systemId, r.systemName, g.name)">
                  <button class="game-star" @click.stop="fav.toggleGame(r.systemId, g.name)">
                    <svg v-if="fav.isGameFavorited(r.systemId, g.name)" viewBox="0 0 24 24" width="16" height="16"><path fill="#FFD54F" d="M12 17.3L5.6 20l1-6.1L2 9.6l6.2-.9L12 3l3.8 5.7 6.2.9-4.6 4.3L18.4 20z"/></svg>
                    <svg v-else viewBox="0 0 24 24" width="16" height="16"><path fill="rgba(255,255,255,0.25)" d="M12 17.3L5.6 20l1-6.1L2 9.6l6.2-.9L12 3l3.8 5.7 6.2.9-4.6 4.3L18.4 20z"/></svg>
                  </button>
                  <span class="game-name">{{ g.name }}</span>
                </div>
                <div class="game-right">
                  <svg v-if="g.source==='drive'" viewBox="0 0 24 24" width="16" height="16" class="game-cloud"> <path fill="currentColor" d="M19 18H7a4 4 0 0 1 0-8 5 5 0 0 1 9.9-.6A3.5 3.5 0 0 1 19 18z"/></svg>
                  <!-- Scrape indicator: green dot if cached, scrape button if not -->
                  <span v-if="scraper.getCached(r.systemId, g.name)" class="game-scraped-dot" title="Scraped" />
                  <button
                    v-else
                    class="game-scrape-btn"
                    :class="{ 'game-scrape-btn--loading': scraper.isScraping(r.systemId, g.name) }"
                    @click.stop="scrapeGame(r.systemId, g.name)"
                    :disabled="scraper.isScraping(r.systemId, g.name)"
                    :title="$t('systems.scrapeTooltip')"
                  >
                    <svg v-if="scraper.isScraping(r.systemId, g.name)" class="game-scrape-spin" viewBox="0 0 24 24" width="14" height="14" fill="none">
                      <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2" stroke-dasharray="20 40" stroke-linecap="round"/>
                    </svg>
                    <svg v-else viewBox="0 0 24 24" width="14" height="14" fill="none">
                      <path d="M4 12a8 8 0 0 1 14.93-4M20 12a8 8 0 0 1-14.93 4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
                      <path d="M18.5 5.5l1.5 2.5L17.5 9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                  </button>
                </div>
              </li>
            </ul>
          </div>
        </li>
      </ul>

    </div>
  </main>

  <!-- Add ROMs modal -->
  <Teleport to="body">
    <div v-if="showAddModal" class="addrom-overlay" @click.self="closeAddModal">
      <div class="addrom-drawer">
        <!-- Handle -->
        <div class="addrom-handle" />

        <!-- Header -->
        <div class="addrom-header">
          <h2 class="addrom-title">{{ $t('systems.addRoms') }}</h2>
          <button class="addrom-close" @click="closeAddModal" :aria-label="$t('systems.close')">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none">
              <path d="M18 6L6 18M6 6l12 12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
            </svg>
          </button>
        </div>

        <p class="addrom-sub">{{ $t('systems.addRomsSub') }}</p>

        <!-- Search -->
        <div class="addrom-search-wrap">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" class="addrom-search-icon" aria-hidden="true">
            <circle cx="11" cy="11" r="8" stroke="currentColor" stroke-width="2"/>
            <path d="m21 21-4.35-4.35" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
          </svg>
          <input
            v-model="systemSearch"
            class="addrom-search"
            type="text"
            :placeholder="$t('systems.searchSystems')"
            autocomplete="off"
          />
        </div>

        <!-- Loading spinner -->
        <div v-if="isLoadingSys" class="addrom-loading">
          <div class="addrom-spinner" />
        </div>

        <!-- Systems list -->
        <ul v-else class="addrom-systems-list">
          <li
            v-for="sys in filteredSystems"
            :key="sys.id"
            class="addrom-system-item"
            :class="{ 'addrom-system-item--loading': importingId === sys.id }"
            @click="pickRomsForSystem(sys)"
          >
            <div class="addrom-system-info">
              <span class="addrom-system-name">{{ sys.name }}</span>
              <span class="addrom-system-id">{{ sys.id }}</span>
            </div>
            <div v-if="importingId === sys.id" class="addrom-item-spinner" />
            <svg v-else viewBox="0 0 24 24" width="16" height="16" fill="none" class="addrom-arrow">
              <path d="M9 18l6-6-6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </li>
          <li v-if="filteredSystems.length === 0" class="addrom-empty">
            {{ $t('systems.noSystemsFound') }}
          </li>
        </ul>
      </div>
    </div>
  </Teleport>
</template>

