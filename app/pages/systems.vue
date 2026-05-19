<script setup lang="ts">
import { useRomScanner } from '~/composables/useRomScanner'
import { useFavorites } from '~/composables/useFavorites'
import { useGameScraper } from '~/composables/useGameScraper'

const scanner = useRomScanner()
const scraper = useGameScraper()

// Use live results if a scan happened this session, otherwise load from cache
const cached  = scanner.loadCached()
const results = computed(() =>
  scanner.results.value.length > 0 ? scanner.results.value : (cached?.results ?? []),
)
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

// ── Game detail drawer ────────────────────────────────────────────────────────

const openGame = ref<{ systemId: string; systemName: string; romName: string } | null>(null)

function openDetail(systemId: string, systemName: string, romName: string) {
  openGame.value = { systemId, systemName, romName }
}

function closeDetail() {
  openGame.value = null
}

async function scrapeGame(systemId: string, romName: string) {
  await scraper.scrapeGame(systemId, romName)
}
</script>

<template>
  <main class="app-page systems-page">
    <div class="systems-inner">

      <!-- Header -->
      <div class="systems-header">
        <h1 class="app-page-title">{{ $t('systems.title') }}</h1>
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

  <!-- Game detail drawer (portal to body via Teleport) -->
  <Teleport to="body">
    <GameDetailDrawer
      v-if="openGame"
      :system-id="openGame.systemId"
      :system-name="openGame.systemName"
      :rom-name="openGame.romName"
      @close="closeDetail"
    />
  </Teleport>
</template>
