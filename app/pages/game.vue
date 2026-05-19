<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  useGameScraper,
  ssRegionText, ssLangText, ssMedia, ssRating,
  type ScrapedGameData,
} from '~/composables/useGameScraper'
import { useEmulator }     from '~/composables/useEmulator'
import { useFavorites }    from '~/composables/useFavorites'
import { useBottomBar }    from '~/composables/useBottomBar'
import { useInputManager } from '~/composables/useInputManager'
import HintGlyph from '~/components/HintGlyph.vue'

const route  = useRoute()
const router = useRouter()
const scraper  = useGameScraper()
const emulator = useEmulator()
const fav      = useFavorites()
const bar      = useBottomBar()
const input    = useInputManager()

// ── Route params ─────────────────────────────────────────────────────────────
const systemId   = computed(() => route.query.system  as string || '')
const romName    = computed(() => route.query.rom     as string || '')
const systemName = computed(() => route.query.sysname as string || '')

// ── Bottom bar: no hints, no nav pill ────────────────────────────────────────
bar.setNavMenu(false)
bar.setHints([])

// ── Game data ─────────────────────────────────────────────────────────────────
const data = ref<ScrapedGameData | null>(null)

// ── Derived fields ────────────────────────────────────────────────────────────
const displayName = computed(() =>
  romName.value.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' '),
)
const title = computed(() =>
  data.value ? (ssRegionText(data.value.names) || displayName.value) : displayName.value,
)
const year = computed(() => {
  if (!data.value?.releaseDates?.length) return ''
  return ssRegionText(data.value.releaseDates).substring(0, 4)
})
const releaseDate = computed(() => {
  if (!data.value?.releaseDates?.length) return ''
  const raw = ssRegionText(data.value.releaseDates)
  if (!raw) return ''
  const parts = raw.split('-')
  if (parts.length >= 2) {
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, parts[2] ? Number(parts[2]) : 1)
    if (!isNaN(d.getTime())) {
      return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
    }
  }
  return raw
})
const description = computed(() => data.value ? ssLangText(data.value.descriptions) : '')
const publisher   = computed(() => data.value?.publisher || '')
const developer   = computed(() => data.value?.developer || '')
const players     = computed(() => data.value?.players   || '')
const genres      = computed<string[]>(() =>
  (data.value?.genres ?? [])
    .map((g: any) => ssLangText(g.noms ?? g.names))
    .filter(Boolean),
)
const rating = computed(() => ssRating(data.value))

// ── Media ─────────────────────────────────────────────────────────────────────
const heroImg = computed(() =>
  ssMedia(data.value, 'mixrbv2') ||
  ssMedia(data.value, 'mixrbv1') ||
  ssMedia(data.value, 'fanart'),
)
const boxArtUrl = computed(() => ssMedia(data.value, 'box-2D'))
const allScreenshots = computed<string[]>(() =>
  (data.value?.allMediaItems ?? [])
    .filter(m => m.type === 'ss' || m.type === 'ss-reg' || m.type === 'sstitle')
    .map(m => m.url),
)
const mainScreenshot   = computed(() => allScreenshots.value[0] || '')
const thumbScreenshots = computed(() => allScreenshots.value.slice(1, 3))

// Hero: prefer mix image, fall back to first screenshot
const pageHeroImg = computed(() => heroImg.value || mainScreenshot.value)

// ── Tags ──────────────────────────────────────────────────────────────────────
const tags = computed(() => {
  const t: string[] = []
  genres.value.forEach(g => t.push(g))
  if (players.value) t.push(players.value === '1' ? 'Single Player' : `${players.value}P`)
  if (year.value)    t.push(year.value)
  const pub = [developer.value, publisher.value].filter(Boolean).join(' / ')
  if (pub) t.push(pub)
  return t
})

// ── Tabs ──────────────────────────────────────────────────────────────────────
const TABS = ['overview', 'achievements', 'media', 'community', 'option'] as const
type TabId = typeof TABS[number]
const activeTab = ref<TabId>('overview')

function prevTab() {
  const idx = TABS.indexOf(activeTab.value)
  if (idx > 0) activeTab.value = TABS[idx - 1]!
}
function nextTab() {
  const idx = TABS.indexOf(activeTab.value)
  if (idx < TABS.length - 1) activeTab.value = TABS[idx + 1]!
}

// ── Scroll tracking — hero area collapses on scroll ───────────────────────────
const scrolled   = ref(false)
const contentRef = ref<HTMLElement | null>(null)
function onContentScroll() {
  scrolled.value = (contentRef.value?.scrollTop ?? 0) > 50
}
watch(contentRef, (newEl, oldEl) => {
  oldEl?.removeEventListener('scroll', onContentScroll)
  scrolled.value = false
  newEl?.addEventListener('scroll', onContentScroll, { passive: true })
})

// ── Context menu ──────────────────────────────────────────────────────────────
const menuOpen = ref(false)
function onAddClick(e: MouseEvent) {
  e.stopPropagation()
  menuOpen.value = !menuOpen.value
}
function onDocClick() { menuOpen.value = false }

// ── Actions ───────────────────────────────────────────────────────────────────
const isFav = computed(() => fav.isGameFavorited(systemId.value, romName.value))

function toggleHomescreen() {
  fav.toggleGame(systemId.value, romName.value)
  menuOpen.value = false
}
function playGame() {
  void emulator.launchRetroArch({ romPath: romName.value })
}

// ── Keyboard navigation ───────────────────────────────────────────────────────
function onKey(e: KeyboardEvent) {
  if ((e.target as HTMLElement)?.tagName === 'INPUT') return
  switch (e.code) {
    case 'KeyQ':   e.preventDefault(); prevTab(); break
    case 'KeyE':   e.preventDefault(); nextTab(); break
    case 'Escape': e.preventDefault(); void router.back(); break
  }
}

// ── Gamepad navigation ────────────────────────────────────────────────────────
const _prevBtns = ref<Set<number>>(new Set())
watch(input.pressedButtons, (buttons) => {
  const newPresses = [...buttons].filter(b => !_prevBtns.value.has(b))
  _prevBtns.value = new Set(buttons)
  for (const btn of newPresses) {
    if (btn === 4) prevTab()
    if (btn === 5) nextTab()
    if (btn === 1) void router.back()
  }
})

// ── Lifecycle ─────────────────────────────────────────────────────────────────
onMounted(() => {
  const cached = scraper.getCached(systemId.value, romName.value)
  if (cached?.mediaUrls) data.value = cached
  window.addEventListener('keydown', onKey)
  document.addEventListener('click', onDocClick)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  document.removeEventListener('click', onDocClick)
})
</script>

<template>
  <main class="gp-page" :class="{ 'gp-page--scrolled': scrolled }">

    <!-- ── Full-page blurred background ── -->
    <div
      class="gp-bg"
      :style="pageHeroImg ? `background-image:url('${pageHeroImg}')` : ''"
    />
    <div class="gp-bg-overlay" />

    <!-- ── Sticky top section ── -->
    <div class="gp-sticky">

      <!-- Hero image area: collapses when scrolled -->
      <div class="gp-hero-area">
        <img v-if="pageHeroImg" :src="pageHeroImg" class="gp-hero-img" alt="" />
        <div class="gp-hero-fade" />
        <!-- Back button floated over hero -->
   
      </div>

      <!-- Title + actions (always visible below hero) -->
      <div class="gp-title-area">
        <div class="gp-title-row">
          <div class="gp-title-info">
                 <button class="gp-back-btn" @click="router.back()">
          <svg viewBox="0 0 16 16" fill="none" width="13" height="13">
            <path d="M10 3L5 8l5 5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
          {{ $t('common.back') }}
        </button>
            <h1 class="gp-title">{{ title }}</h1>
            <span class="gp-title-sub">
              <span v-if="year">{{ year }}</span>
              <template v-if="year && publisher"> · </template>
              <span v-if="publisher">{{ publisher }}</span>
            </span>
          </div>
          <div class="gp-title-actions">
            <button class="gp-add-btn" @click="onAddClick" aria-label="Options">
              <svg viewBox="0 0 24 24" fill="none" width="18" height="18">
                <path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
              </svg>
            </button>
            <button class="gp-play-btn" @click="playGame" :disabled="emulator.isLaunching.value">
              <svg viewBox="0 0 24 24" fill="currentColor" width="13" height="13">
                <path d="M5 3l14 9-14 9V3z"/>
              </svg>
              {{ $t('game.play') }}
            </button>
          </div>
        </div>
      </div>

      <!-- Context menu dropdown -->
      <div v-if="menuOpen" class="gp-ctx-menu" @click.stop>
        <button class="gp-ctx-item" @click="toggleHomescreen">
          <svg viewBox="0 0 24 24" fill="none" width="15" height="15">
            <path d="M3 12l9-9 9 9v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-8z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
          {{ isFav ? $t('game.menu.removeFromHomescreen') : $t('game.menu.addToHomescreen') }}
          <svg class="gp-ctx-chevron" viewBox="0 0 16 16" fill="none" width="13" height="13">
            <path d="M6 4l4 4-4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </button>
        <button class="gp-ctx-item gp-ctx-item--disabled">
          <svg viewBox="0 0 24 24" fill="none" width="15" height="15">
            <rect x="3" y="3" width="18" height="18" rx="2" stroke="currentColor" stroke-width="1.5"/>
            <path d="M3 9h18M9 21V9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          </svg>
          {{ $t('game.menu.addToCollection') }}
          <svg class="gp-ctx-chevron" viewBox="0 0 16 16" fill="none" width="13" height="13">
            <path d="M6 4l4 4-4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </button>
        <button class="gp-ctx-item gp-ctx-item--disabled">
          <svg viewBox="0 0 24 24" fill="none" width="15" height="15">
            <circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.5"/>
            <path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.22 4.22l1.42 1.42m12.72 12.72 1.42 1.42M4.22 19.78l1.42-1.42m12.72-12.72 1.42-1.42" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          </svg>
          {{ $t('game.menu.romSettings') }}
          <svg class="gp-ctx-chevron" viewBox="0 0 16 16" fill="none" width="13" height="13">
            <path d="M6 4l4 4-4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </button>
      </div>

      <!-- Tabs with shoulder-button glyphs — achievements style -->
      <div class="gp-tabs-row">
        <HintGlyph v-if="input.activeInput.value !== 'touch'" action="trigger_l" class="gp-tab-glyph" />
        <div class="gp-tabs">
          <button
            v-for="tabId in TABS"
            :key="tabId"
            class="gp-tab"
            :class="{ 'gp-tab--active': activeTab === tabId }"
            @click="activeTab = tabId"
          >{{ $t('game.tabs.' + tabId) }}</button>
        </div>
        <HintGlyph v-if="input.activeInput.value !== 'touch'" action="trigger_r" class="gp-tab-glyph" />
      </div>
      <div class="gp-tabs-rule" />

    </div><!-- /gp-sticky -->

    <!-- ── Scrollable content ── -->
    <div class="gp-content" ref="contentRef">

      <!-- ══ Overview tab ══ -->
      <template v-if="activeTab === 'overview'">

        <!-- Media row: screenshots (flex-left) + box art (right, full portrait) -->
        <div v-if="data" class="gp-overview-media">

          <!-- Screenshots area -->
          <div class="gp-screenshots-area">
            <div class="gp-large-ss">
              <img v-if="mainScreenshot" :src="mainScreenshot" class="gp-ss-img" alt="" />
              <div v-else class="gp-ss-placeholder">
                <svg viewBox="0 0 24 24" fill="none" width="40" height="40">
                  <rect x="3" y="3" width="18" height="18" rx="2" stroke="currentColor" stroke-width="1.5"/>
                  <circle cx="8.5" cy="8.5" r="1.5" fill="currentColor" opacity=".4"/>
                  <path d="M21 15l-5-5L5 21" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity=".4"/>
                </svg>
              </div>
            </div>
            <div class="gp-thumbs-row">
              <img
                v-for="(url, i) in thumbScreenshots"
                :key="i"
                :src="url"
                class="gp-thumb-img"
                alt=""
              />
              <div v-if="allScreenshots.length > 3" class="gp-view-more">
                <span class="gp-view-more-text">{{ $t('game.viewMore', { count: allScreenshots.length - 1 }) }}</span>
                <span class="gp-more-dots">···</span>
              </div>
            </div>
          </div>

          <!-- Box art: full portrait, no crop -->
          <div class="gp-box-art-col">
            <img v-if="boxArtUrl" :src="boxArtUrl" class="gp-box-art-img" alt="" />
            <div v-else class="gp-box-art-placeholder">
              <svg viewBox="0 0 24 24" fill="none" width="28" height="28">
                <rect x="3" y="3" width="18" height="18" rx="2" stroke="currentColor" stroke-width="1.5" opacity=".3"/>
              </svg>
            </div>
          </div>

        </div>

        <!-- Tags -->
        <div class="gp-tags-row">
          <span v-for="tag in tags" :key="tag" class="gp-tag">{{ tag }}</span>
        </div>

        <!-- Search -->
        <button class="gp-search-btn">
          <svg viewBox="0 0 24 24" fill="none" width="14" height="14">
            <circle cx="11" cy="11" r="8" stroke="currentColor" stroke-width="1.5"/>
            <path d="m21 21-4.35-4.35" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          </svg>
          {{ $t('game.search') }}
        </button>

        <!-- Description -->
        <p v-if="description" class="gp-description">{{ description }}</p>

        <!-- Details card -->
        <div v-if="data" class="gp-details-card">
          <div class="gp-dc-left">
            <div class="gp-dc-title-row">
              <span class="gp-dc-title">{{ title }}</span>
              <span v-if="year" class="gp-dc-year">{{ year }}</span>
            </div>
            <div class="gp-dc-tags">
              <span v-for="tag in tags" :key="tag" class="gp-dc-tag">{{ tag }}</span>
            </div>
            <div v-if="releaseDate" class="gp-dc-row">
              <span class="gp-dc-label">{{ $t('game.launchDate') }}</span>
              <span class="gp-dc-value">{{ releaseDate }}</span>
            </div>
            <button class="gp-search-btn" style="margin-top:12px; margin-bottom:0;">
              <svg viewBox="0 0 24 24" fill="none" width="14" height="14">
                <circle cx="11" cy="11" r="8" stroke="currentColor" stroke-width="1.5"/>
                <path d="m21 21-4.35-4.35" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
              </svg>
              {{ $t('game.search') }}
            </button>
          </div>
          <div class="gp-dc-right">
            <div v-if="rating !== null" class="gp-rating-block">
              <span class="gp-rating-score">{{ rating.toFixed(1) }}</span>
              <div class="gp-rating-stars">
                <svg v-for="i in 5" :key="i" viewBox="0 0 24 24" width="16" height="16">
                  <path
                    :fill="i <= Math.round(rating) ? '#F59E0B' : 'rgba(255,255,255,0.15)'"
                    d="M12 17.3L5.6 20l1-6.1L2 9.6l6.2-.9L12 3l3.8 5.7 6.2.9-4.6 4.3L18.4 20z"
                  />
                </svg>
              </div>
            </div>
            <div class="gp-dc-meta">
              <div v-if="releaseDate" class="gp-dc-meta-row">
                <span class="gp-dc-meta-label">{{ $t('game.launchDate') }}</span>
                <span class="gp-dc-meta-value">{{ releaseDate }}</span>
              </div>
              <div class="gp-dc-meta-row">
                <span class="gp-dc-meta-label">{{ $t('game.platform') }}</span>
                <span class="gp-dc-meta-value">{{ data.ssSystemName || systemName || systemId }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- No data state -->
        <div v-if="!data" class="gp-no-data">
          <svg viewBox="0 0 24 24" fill="none" width="40" height="40">
            <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="1.5" opacity=".3"/>
            <path d="M12 8v4M12 16h.01" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity=".3"/>
          </svg>
          <p class="gp-no-data-text">{{ $t('game.noData') }}</p>
          <p class="gp-no-data-sub">{{ displayName }}</p>
        </div>

      </template>

      <!-- ══ Media tab ══ -->
      <template v-else-if="activeTab === 'media'">
        <div v-if="allScreenshots.length" class="gp-media-gallery">
          <img
            v-for="(url, i) in allScreenshots"
            :key="i"
            :src="url"
            class="gp-gallery-img"
            :alt="`Screenshot ${i + 1}`"
          />
        </div>
        <div v-else class="gp-coming-soon">
          <p>{{ $t('common.comingSoon') }}</p>
        </div>
      </template>

      <!-- ══ Other tabs ══ -->
      <div v-else class="gp-coming-soon">
        <svg viewBox="0 0 48 48" fill="none" width="40" height="40">
          <circle cx="24" cy="24" r="22" stroke="rgba(255,255,255,0.15)" stroke-width="2"/>
          <path d="M24 14v12M24 34v1" stroke="rgba(255,255,255,0.3)" stroke-width="2.5" stroke-linecap="round"/>
        </svg>
        <p>{{ $t('common.comingSoon') }}</p>
      </div>

    </div><!-- /gp-content -->
  </main>
</template>
