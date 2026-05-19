<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import {
  useGameScraper,
  ssRegionText, ssLangText, ssRating,
  localMediaUrl, localFirstMediaUrl, localItemUrl,
  type ScrapedGameData,
} from '~/composables/useGameScraper'
import { useMediaStorage } from '~/composables/useMediaStorage'
import { useFavorites } from '~/composables/useFavorites'

const props = defineProps<{
  systemId:   string
  systemName: string
  romName:    string
}>()

const emit = defineEmits<{ (e: 'close'): void }>()

const scraper = useGameScraper()
const fav     = useFavorites()

// ── State ─────────────────────────────────────────────────────────────────────

const data    = ref<ScrapedGameData | null>(scraper.getCached(props.systemId, props.romName))
const loading = ref(false)
const error   = ref<string | null>(null)

async function load(force = false) {
  loading.value = true
  error.value   = null
  try {
    const result = await scraper.scrapeGame(props.systemId, props.romName, force)
    if (result) {
      data.value  = result
      error.value = null
    } else {
      error.value = scraper.getError(props.systemId, props.romName) ?? 'Not found on Screenscraper'
    }
  } finally {
    loading.value = false
  }
}

// Only show cached data — scraping is always triggered manually by the player.
// If the cache has an old schema (no mediaUrls), treat it as empty so the UI
// shows the "no data" state with the scrape action available.
if (data.value && !data.value.mediaUrls) {
  data.value = null
}

// ── Derived ───────────────────────────────────────────────────────────────────

const displayName = computed(() =>
  props.romName.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' '),
)

const title = computed(() =>
  data.value
    ? (ssRegionText(data.value.names) || displayName.value)
    : displayName.value,
)

const description = computed(() =>
  data.value ? ssLangText(data.value.descriptions) : '',
)

const year = computed(() => {
  if (!data.value?.releaseDates?.length) return ''
  return ssRegionText(data.value.releaseDates).substring(0, 4)
})

const genres = computed<string[]>(() =>
  (data.value?.genres ?? [])
    .map((g: any) => ssLangText(g.noms ?? g.names))
    .filter(Boolean),
)

const families = computed<string[]>(() =>
  (data.value?.families ?? [])
    .map((f: any) => ssLangText(f.noms ?? f.names))
    .filter(Boolean),
)

const rating = computed(() => ssRating(data.value))
const ratingStars = computed(() => {
  const r = rating.value
  if (r === null) return ''
  return '★'.repeat(Math.round(r)) + '☆'.repeat(5 - Math.round(r))
})

// ── Media (all served from local IndexedDB blobs, never from remote URLs) ────

const boxArtUrl  = computed(() => localMediaUrl(props.systemId, props.romName, 'box-2D') || '')
const wheelUrl   = computed(() => localFirstMediaUrl(props.systemId, props.romName, 'wheel-hd', 'wheel'))
const discUrl    = computed(() => localFirstMediaUrl(props.systemId, props.romName, 'disc', 'support-texture'))
const marqueeUrl = computed(() => localFirstMediaUrl(props.systemId, props.romName, 'screenmarquee', 'steamgrid'))
const heroImg    = computed(() =>
  localFirstMediaUrl(props.systemId, props.romName, 'fanart', 'mixrbv2', 'mixrbv1')
  || screenshots.value[0]
  || '',
)

// Hero video — loaded from local storage only (never from SS remote URL)
const mediaStorage = useMediaStorage()
const showVideo    = ref(false)
const videoRef     = ref<HTMLVideoElement | null>(null)
const videoBlobUrl = ref<string | null>(null)
let _videoTimer: ReturnType<typeof setTimeout> | null = null

watch(data, async (d, _old, onCleanup) => {
  if (_videoTimer) { clearTimeout(_videoTimer); _videoTimer = null }
  showVideo.value = false
  if (videoBlobUrl.value) { URL.revokeObjectURL(videoBlobUrl.value); videoBlobUrl.value = null }
  let cancelled = false
  onCleanup(() => { cancelled = true })
  if (!d?.allMediaItems) return
  const item = d.allMediaItems.find(m => m.type === 'video' || m.type === 'video-normalized')
  if (!item) return
  const blob = await mediaStorage.readMedia(props.systemId, props.romName, item)
  if (cancelled || !blob) return
  videoBlobUrl.value = blob
  _videoTimer = setTimeout(() => { showVideo.value = true }, 2000)
}, { immediate: true })

// Explicitly call .play() after the <video> element renders — autoplay on
// dynamically-inserted elements can be blocked by WebKit without a direct call.
watch(showVideo, (val) => {
  if (val) {
    nextTick(() => {
      videoRef.value?.play().catch(() => { /* silently ignore if blocked */ })
    })
  }
})

onUnmounted(() => { if (_videoTimer) clearTimeout(_videoTimer) })

function _dedupeByUrl<T extends { url: string }>(items: T[]): T[] {
  const seen = new Set<string>()
  return items.filter(m => { if (!m.url || seen.has(m.url)) return false; seen.add(m.url); return true })
}

const screenshots = computed<string[]>(() =>
  _dedupeByUrl((data.value?.allMediaItems ?? [])
    .filter(m => m.type === 'ss' || m.type === 'ss-reg' || m.type === 'sstitle'))
    .map(m => localItemUrl(m.url))
    .slice(0, 8),
)

// Extra artworks row (box-3D, wheel, disc, marquee)
const extraArts = computed(() => {
  const items: Array<{ label: string; url: string }> = []
  const box3d = localMediaUrl(props.systemId, props.romName, 'box-3D')
  if (box3d)            items.push({ label: 'Box 3D',  url: box3d })
  if (wheelUrl.value)   items.push({ label: 'Wheel',   url: wheelUrl.value })
  if (discUrl.value)    items.push({ label: 'Disc',    url: discUrl.value })
  if (marqueeUrl.value) items.push({ label: 'Marquee', url: marqueeUrl.value })
  return items
})

const isFav = computed(() => fav.isGameFavorited(props.systemId, props.romName))

const videos = computed<string[]>(() =>
  (data.value?.allMediaItems ?? [])
    .filter(m => m.type === 'video' || m.type === 'video-normalized')
    .map(m => localItemUrl(m.url))
)

const manualUrl = computed(() => localMediaUrl(props.systemId, props.romName, 'manuel') || null)

onMounted(() => {
  const allTypes = ['fanart', 'mixrbv2', 'mixrbv1', 'box-2D', 'box-3D',
    'wheel-hd', 'wheel', 'disc', 'support-texture', 'screenmarquee', 'steamgrid', 'manuel']
  void scraper.resolveLocalUrls(props.systemId, props.romName, allTypes)
  void scraper.resolveLocalItems(props.systemId, props.romName,
    ['ss', 'ss-reg', 'sstitle', 'video', 'video-normalized'])
})
watch(data, () => {
  const allTypes = ['fanart', 'mixrbv2', 'mixrbv1', 'box-2D', 'box-3D',
    'wheel-hd', 'wheel', 'disc', 'support-texture', 'screenmarquee', 'steamgrid', 'manuel']
  void scraper.resolveLocalUrls(props.systemId, props.romName, allTypes)
  void scraper.resolveLocalItems(props.systemId, props.romName,
    ['ss', 'ss-reg', 'sstitle', 'video', 'video-normalized'])
})
</script>

<template>
  <div class="gd-overlay" @click.self="emit('close')">
    <div class="gd-drawer">

      <!-- ── Header ─────────────────────────────────────────────────────── -->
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

      <!-- ── Scrollable body ────────────────────────────────────────────── -->
      <div class="gd-body">

        <!-- Loading (no cached data yet) -->
        <div v-if="loading && !data" class="gd-loading">
          <div class="gd-loading-spinner" />
          <span class="gd-loading-text">Fetching from Screenscraper…</span>
        </div>

        <!-- Error (and no cached data) -->
        <div v-else-if="error && !data" class="gd-error">
          <svg viewBox="0 0 24 24" width="40" height="40" fill="none" class="gd-error-icon">
            <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="1.5"/>
            <path d="M12 8v4M12 16h.01" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          </svg>
          <p class="gd-error-title">Not found</p>
          <p class="gd-error-sub">{{ error }}</p>
          <button class="gd-retry-btn" @click="load(true)">Try again</button>
        </div>

        <!-- ── Rich game data ──────────────────────────────────────────── -->
        <template v-else-if="data">

          <!-- Hero: hero image for 2 s, then crossfades to video -->
          <div class="gd-hero" :style="!showVideo && heroImg ? `background-image:url('${heroImg}')` : ''">
            <Transition name="gd-hero-video">
              <video
                v-if="showVideo && videoBlobUrl"
                ref="videoRef"
                :src="videoBlobUrl"
                class="gd-hero-video"
                autoplay loop muted playsinline
              />
            </Transition>
            <div class="gd-hero-overlay" />
            <img v-if="boxArtUrl" :src="boxArtUrl" class="gd-box-art" :alt="title" />
            <div v-else class="gd-box-art-placeholder">
              <svg viewBox="0 0 24 24" width="48" height="48" fill="none">
                <rect x="3" y="3" width="18" height="18" rx="2" stroke="currentColor" stroke-width="1.5"/>
                <circle cx="8.5" cy="8.5" r="1.5" fill="currentColor"/>
                <path d="M21 15l-5-5L5 21" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
              </svg>
            </div>
          </div>

          <!-- Wheel logo (if available) -->
          <div v-if="wheelUrl" class="gd-wheel-row">
            <img :src="wheelUrl" class="gd-wheel-img" :alt="title + ' logo'" />
          </div>

          <!-- Title + chips -->
          <div class="gd-title-block">
            <h2 v-if="!wheelUrl" class="gd-game-title">{{ title }}</h2>
            <div class="gd-meta-row">
              <span v-if="year"              class="gd-meta-chip">{{ year }}</span>
              <span v-if="data.publisher"    class="gd-meta-chip">{{ data.publisher }}</span>
              <span v-if="data.players"      class="gd-meta-chip">{{ data.players }}P</span>
              <span v-if="rating !== null"   class="gd-meta-chip gd-rating">{{ ratingStars }}</span>
            </div>
            <div v-if="genres.length" class="gd-genres-row">
              <span v-for="g in genres" :key="g" class="gd-genre-tag">{{ g }}</span>
            </div>
            <div v-if="families.length" class="gd-families-row">
              <svg viewBox="0 0 24 24" width="12" height="12" fill="none" class="gd-family-icon">
                <path d="M3 6h18M3 12h18M3 18h18" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
              </svg>
              <span v-for="f in families" :key="f" class="gd-family-tag">{{ f }}</span>
            </div>
          </div>

          <!-- Description -->
          <p v-if="description" class="gd-description">{{ description }}</p>

          <!-- Details table -->
          <div class="gd-details-table">
            <div v-if="data.developer" class="gd-detail-row">
              <span class="gd-detail-label">Developer</span>
              <span class="gd-detail-value">{{ data.developer }}</span>
            </div>
            <div v-if="data.publisher" class="gd-detail-row">
              <span class="gd-detail-label">Publisher</span>
              <span class="gd-detail-value">{{ data.publisher }}</span>
            </div>
            <div v-if="year" class="gd-detail-row">
              <span class="gd-detail-label">Released</span>
              <span class="gd-detail-value">{{ year }}</span>
            </div>
            <div v-if="data.players" class="gd-detail-row">
              <span class="gd-detail-label">Players</span>
              <span class="gd-detail-value">{{ data.players }}</span>
            </div>
            <div v-if="rating !== null" class="gd-detail-row">
              <span class="gd-detail-label">Rating</span>
              <span class="gd-detail-value">{{ rating }} / 5</span>
            </div>
            <div class="gd-detail-row">
              <span class="gd-detail-label">System</span>
              <span class="gd-detail-value">{{ data.ssSystemName || systemName }}</span>
            </div>
          </div>

          <!-- Screenshots -->
          <div v-if="screenshots.length" class="gd-screenshots">
            <h3 class="gd-section-title">Screenshots</h3>
            <div class="gd-art-strip">
              <img
                v-for="(url, i) in screenshots"
                :key="i"
                :src="url"
                class="gd-screenshot"
                :alt="`Screenshot ${i + 1}`"
              />
            </div>
          </div>

          <!-- Extra artwork row: box-3D, wheel, disc, marquee -->
          <div v-if="extraArts.length" class="gd-extra-arts">
            <h3 class="gd-section-title">Artwork</h3>
            <div class="gd-art-strip">
              <div v-for="art in extraArts" :key="art.label" class="gd-art-item">
                <img :src="art.url" class="gd-art-img" :alt="art.label" />
                <span class="gd-art-label">{{ art.label }}</span>
              </div>
            </div>
          </div>

          <!-- Videos -->
          <div v-if="videos.length" class="gd-videos">
            <h3 class="gd-section-title">Videos</h3>
            <div class="gd-videos-list">
              <video
                v-for="(url, i) in videos"
                :key="i"
                :src="url"
                class="gd-video-player"
                controls
                muted
                playsinline
              />
            </div>
          </div>

          <!-- Manual -->
          <div v-if="manualUrl" class="gd-manual">
            <h3 class="gd-section-title">Manual</h3>
            <a :href="manualUrl" target="_blank" class="gd-manual-link">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none">
                <path d="M4 4h10l6 6v10H4V4z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
                <path d="M14 4v6h6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                <path d="M8 13h8M8 17h5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
              </svg>
              Open Manual (PDF)
            </a>
          </div>

          <!-- Inline re-scrape indicator -->
          <div v-if="loading" class="gd-refresh-indicator">
            <div class="gd-loading-spinner gd-loading-spinner--sm" />
            <span>Refreshing…</span>
          </div>
          <div v-if="error && data" class="gd-refresh-error">{{ error }}</div>

        </template>

        <!-- Not yet scraped -->
        <div v-else class="gd-empty">
          <svg viewBox="0 0 24 24" width="40" height="40" fill="none" class="gd-empty-icon">
            <path d="M12 3a9 9 0 1 0 0 18A9 9 0 0 0 12 3z" stroke="currentColor" stroke-width="1.5"/>
            <path d="M8.5 9C9 7.5 10.5 6.5 12 6.5c1.9 0 3.5 1.6 3.5 3.5 0 2-2 3-3 3.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
            <circle cx="12" cy="17" r="0.75" fill="currentColor"/>
          </svg>
          <p class="gd-empty-text">No data scraped yet</p>
          <p class="gd-empty-sub">Tap the refresh button to fetch artwork from Screenscraper</p>
        </div>

        <div class="gd-bottom-spacer" />
      </div>

    </div>
  </div>
</template>
