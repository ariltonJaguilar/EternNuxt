<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useGameScraper, ssRegionText, ssLangText, ssMediaUrl, ssRating } from '~/composables/useGameScraper'
import { useFavorites } from '~/composables/useFavorites'

const props = defineProps<{
  systemId: string
  systemName: string
  romName:   string
}>()

const emit = defineEmits<{ (e: 'close'): void }>()

const scraper = useGameScraper()
const fav     = useFavorites()

// ── State ────────────────────────────────────────────────────────────────────

const jeu     = ref<any | null>(scraper.getCached(props.systemId, props.romName))
const loading = ref(false)
const error   = ref<string | null>(null)

async function load(force = false) {
  loading.value = true
  error.value   = null
  try {
    const result = await scraper.scrapeGame(props.systemId, props.romName, force)
    if (result) jeu.value = result
    else error.value = scraper.getError(props.systemId, props.romName) ?? 'Not found'
  } finally {
    loading.value = false
  }
}

// Auto-load if not cached yet
if (!jeu.value) load()

// ── Derived helpers ──────────────────────────────────────────────────────────

const title = computed(() =>
  jeu.value ? ssRegionText(jeu.value.noms, ['wor', 'us', 'eu', 'jp']) || displayName.value : displayName.value,
)

/** ROM filename without extension, prettified. */
const displayName = computed(() =>
  props.romName.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' '),
)

const description = computed(() =>
  jeu.value ? ssLangText(jeu.value.synopsis, ['en', 'fr', 'es', 'de']) : '',
)

const year = computed(() => {
  if (!jeu.value?.dates?.length) return ''
  const dateStr = ssRegionText(jeu.value.dates, ['wor', 'us', 'eu'])
  return dateStr ? dateStr.substring(0, 4) : ''
})

const publisher  = computed(() => jeu.value?.editeur?.text  ?? '')
const developer  = computed(() => jeu.value?.developpeur?.text ?? '')
const players    = computed(() => jeu.value?.joueurs?.text   ?? '')
const rating     = computed(() => ssRating(jeu.value?.note))
const ratingStars = computed(() => {
  const r = rating.value
  if (r === null) return ''
  return '★'.repeat(Math.round(r)) + '☆'.repeat(5 - Math.round(r))
})

const genres = computed<string[]>(() => {
  if (!jeu.value?.genres?.length) return []
  return jeu.value.genres
    .map((g: any) => ssLangText(g.noms, ['en', 'fr']))
    .filter(Boolean)
})

const boxArtUrl = computed(() => ssMediaUrl(jeu.value?.medias, 'box-2D'))
const screenshotUrl = computed(() => ssMediaUrl(jeu.value?.medias, 'ss'))
const wheelUrl  = computed(() => ssMediaUrl(jeu.value?.medias, 'wheel'))
const fanartUrl = computed(() => ssMediaUrl(jeu.value?.medias, 'fanart'))

const screenshots = computed<string[]>(() => {
  const medias: Array<{ type: string; url: string; region?: string }> = jeu.value?.medias ?? []
  return medias.filter(m => m.type === 'ss').map(m => m.url).slice(0, 6)
})

const isFav = computed(() => fav.isGameFavorited(props.systemId, props.romName))
</script>

<template>
  <div class="gd-overlay" @click.self="emit('close')">
    <div class="gd-drawer">

      <!-- Header bar -->
      <div class="gd-header">
        <button class="gd-back-btn" @click="emit('close')" aria-label="Back">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none">
            <path d="M15 18l-6-6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </button>
        <span class="gd-header-title">{{ displayName }}</span>
        <div class="gd-header-actions">
          <button class="gd-fav-btn" @click="fav.toggleGame(systemId, romName)" :aria-label="isFav ? 'Unfavorite' : 'Favorite'">
            <svg v-if="isFav" viewBox="0 0 24 24" width="20" height="20">
              <path fill="#FFD54F" d="M12 17.3L5.6 20l1-6.1L2 9.6l6.2-.9L12 3l3.8 5.7 6.2.9-4.6 4.3L18.4 20z"/>
            </svg>
            <svg v-else viewBox="0 0 24 24" width="20" height="20">
              <path fill="rgba(255,255,255,0.4)" d="M12 17.3L5.6 20l1-6.1L2 9.6l6.2-.9L12 3l3.8 5.7 6.2.9-4.6 4.3L18.4 20z"/>
            </svg>
          </button>
          <button class="gd-scrape-btn" @click="load(true)" :disabled="loading" aria-label="Re-scrape">
            <svg v-if="loading" class="gd-spin" viewBox="0 0 24 24" width="18" height="18" fill="none">
              <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2" stroke-dasharray="30 30" stroke-linecap="round"/>
            </svg>
            <svg v-else viewBox="0 0 24 24" width="18" height="18" fill="none">
              <path d="M4 12a8 8 0 0 1 14.93-4M20 12a8 8 0 0 1-14.93 4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
              <path d="M19 5l1.5 3.5L17 7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
              <path d="M5 19l-1.5-3.5L7 17" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </button>
        </div>
      </div>

      <!-- Scrollable content -->
      <div class="gd-body">

        <!-- Loading state -->
        <div v-if="loading && !jeu" class="gd-loading">
          <div class="gd-loading-spinner" />
          <span class="gd-loading-text">Fetching from Screenscraper…</span>
        </div>

        <!-- Error state (no cached data) -->
        <div v-else-if="error && !jeu" class="gd-error">
          <svg viewBox="0 0 24 24" width="40" height="40" fill="none" class="gd-error-icon">
            <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="1.5"/>
            <path d="M12 8v4M12 16h.01" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          </svg>
          <p class="gd-error-title">Not found</p>
          <p class="gd-error-sub">{{ error }}</p>
          <button class="gd-retry-btn" @click="load(true)">Try again</button>
        </div>

        <!-- Game data -->
        <template v-else-if="jeu">

          <!-- Hero: box art + fanart -->
          <div class="gd-hero" :style="fanartUrl ? `background-image: url('${fanartUrl}')` : ''">
            <img v-if="boxArtUrl" :src="boxArtUrl" class="gd-box-art" :alt="title" />
            <div v-else class="gd-box-art-placeholder">
              <svg viewBox="0 0 24 24" width="48" height="48" fill="none">
                <rect x="3" y="3" width="18" height="18" rx="2" stroke="currentColor" stroke-width="1.5"/>
                <circle cx="8.5" cy="8.5" r="1.5" fill="currentColor"/>
                <path d="M21 15l-5-5L5 21" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
              </svg>
            </div>
          </div>

          <!-- Title + meta row -->
          <div class="gd-title-block">
            <h2 class="gd-game-title">{{ title }}</h2>
            <div class="gd-meta-row">
              <span v-if="year" class="gd-meta-chip">{{ year }}</span>
              <span v-if="publisher" class="gd-meta-chip">{{ publisher }}</span>
              <span v-if="players" class="gd-meta-chip">{{ players }}P</span>
              <span v-if="rating !== null" class="gd-meta-chip gd-rating">{{ ratingStars }}</span>
            </div>
            <div v-if="genres.length" class="gd-genres-row">
              <span v-for="g in genres" :key="g" class="gd-genre-tag">{{ g }}</span>
            </div>
          </div>

          <!-- Description -->
          <p v-if="description" class="gd-description">{{ description }}</p>

          <!-- Details table -->
          <div class="gd-details-table">
            <div v-if="developer" class="gd-detail-row">
              <span class="gd-detail-label">Developer</span>
              <span class="gd-detail-value">{{ developer }}</span>
            </div>
            <div v-if="publisher" class="gd-detail-row">
              <span class="gd-detail-label">Publisher</span>
              <span class="gd-detail-value">{{ publisher }}</span>
            </div>
            <div v-if="year" class="gd-detail-row">
              <span class="gd-detail-label">Released</span>
              <span class="gd-detail-value">{{ year }}</span>
            </div>
            <div v-if="players" class="gd-detail-row">
              <span class="gd-detail-label">Players</span>
              <span class="gd-detail-value">{{ players }}</span>
            </div>
            <div v-if="rating !== null" class="gd-detail-row">
              <span class="gd-detail-label">Rating</span>
              <span class="gd-detail-value">{{ rating }}/5</span>
            </div>
            <div v-if="systemName" class="gd-detail-row">
              <span class="gd-detail-label">System</span>
              <span class="gd-detail-value">{{ systemName }}</span>
            </div>
          </div>

          <!-- Screenshot strip -->
          <div v-if="screenshots.length > 1" class="gd-screenshots">
            <h3 class="gd-section-title">Screenshots</h3>
            <div class="gd-screenshots-strip">
              <img
                v-for="(url, i) in screenshots"
                :key="i"
                :src="url"
                class="gd-screenshot"
                :alt="`Screenshot ${i + 1}`"
              />
            </div>
          </div>

        </template>

        <!-- Not yet scraped (cached null / not attempted) -->
        <div v-else class="gd-empty">
          <svg viewBox="0 0 24 24" width="40" height="40" fill="none" class="gd-empty-icon">
            <path d="M12 3a9 9 0 1 0 0 18A9 9 0 0 0 12 3z" stroke="currentColor" stroke-width="1.5"/>
            <path d="M8.5 9C9 7.5 10.5 6.5 12 6.5c1.9 0 3.5 1.6 3.5 3.5 0 2-2 3-3 3.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
            <circle cx="12" cy="17" r="0.75" fill="currentColor"/>
          </svg>
          <p class="gd-empty-text">No data scraped yet</p>
          <p class="gd-empty-sub">Tap the refresh button to fetch from Screenscraper</p>
        </div>

        <!-- Inline loading overlay (re-scraping while showing cached data) -->
        <div v-if="loading && jeu" class="gd-refresh-indicator">
          <div class="gd-loading-spinner gd-loading-spinner--sm" />
          <span>Refreshing…</span>
        </div>

        <!-- Inline error (re-scraping failed but cached data still shown) -->
        <div v-if="error && jeu" class="gd-refresh-error">{{ error }}</div>

        <div class="gd-bottom-spacer" />
      </div>
    </div>
  </div>
</template>
