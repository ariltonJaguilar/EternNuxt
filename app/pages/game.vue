<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Browser } from '@capacitor/browser'
import {
  useGameScraper,
  ssRegionText, ssLangText, ssMedia, ssRating,
  localMediaUrl, localFirstMediaUrl, localItemUrl,
  type ScrapedGameData,
} from '~/composables/useGameScraper'
import { useMediaStorage } from '~/composables/useMediaStorage'
import { useEmulator }     from '~/composables/useEmulator'
import { useEmulatorJs, ejsCoreForSystem, isCoreCached, downloadCore } from '~/composables/useEmulatorJs'
import {
  loadEmulatorsForSystem,
  getSelectedEmulatorId,
  resolveEmulator,
} from '~/composables/useEmulatorSettings'
import { useRomFile }      from '~/composables/useRomFile'
import { usePlatform }     from '~/composables/usePlatform'
import { setPlaySession, getStoredPlaytime, formatPlaytime, type GameMeta }  from '~/composables/usePlaySession'
import { useAppToast }     from '~/composables/useAppToast'
import { useFavorites }    from '~/composables/useFavorites'
import { useBottomBar }    from '~/composables/useBottomBar'
import { useInputManager } from '~/composables/useInputManager'
import {
  useRetroAchievements,
  fetchGameAchievementsDetailed,
  fetchGameLeaderboards,
  fetchLeaderboardEntries,
  fetchUserGameLeaderboards,
  fetchGameComments,
  fetchAchievementComments,
  type RaGameAchievements,
  type RaAchievement,
  type RaLeaderboard,
  type RaLeaderboardEntry,
  type RaUserLeaderboardResult,
  type RaComment,
} from '~/composables/useRetroAchievements'
import { useScreenscraper } from '~/composables/useScreenscraper'
import HintGlyph from '~/components/HintGlyph.vue'

const route  = useRoute()
const router = useRouter()
const scraper  = useGameScraper()
const emulator = useEmulator()
const fav      = useFavorites()
const bar      = useBottomBar()
const input    = useInputManager()
const { isRaLoggedIn, raLoggedUsername } = useRetroAchievements()
const ss           = useScreenscraper()
const mediaStorage = useMediaStorage()
const { t }        = useI18n()

// ── Route params ─────────────────────────────────────────────────────────────
const systemId   = computed(() => route.query.system  as string || '')
const romName    = computed(() => route.query.rom     as string || '')
const systemName = computed(() => route.query.sysname as string || '')

// ── Bottom bar hints ─────────────────────────────────────────────────────────
bar.setNavMenu(false)
bar.setHints([
  { action: 'confirm', label: t('hints.play'), side: 'right' },
])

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

const storedPlaytimeLabel = computed(() =>
  formatPlaytime(getStoredPlaytime(systemId.value, romName.value))
)
const genres      = computed<string[]>(() =>
  (data.value?.genres ?? [])
    .map((g: any) => ssLangText(g.noms ?? g.names))
    .filter(Boolean),
)
const rating = computed(() => ssRating(data.value))
const families = computed<string[]>(() =>
  (data.value?.families ?? [])
    .map((f: any) => ssLangText(f.noms ?? f.names))
    .filter(Boolean),
)

// ── Media ─────────────────────────────────────────────────────────────────────
const heroImg = computed(() =>
  localFirstMediaUrl(systemId.value, romName.value, 'fanart', 'mixrbv2', 'mixrbv1'),
)
const boxArtUrl = computed(() => customCoverUrl.value || localMediaUrl(systemId.value, romName.value, 'box-2D'))
function _dedupeByUrl<T extends { url: string }>(items: T[]): T[] {
  const seen = new Set<string>()
  return items.filter(m => { if (!m.url || seen.has(m.url)) return false; seen.add(m.url); return true })
}

const allScreenshots = computed<string[]>(() =>
  _dedupeByUrl((data.value?.allMediaItems ?? [])
    .filter(m => m.type === 'ss' || m.type === 'ss-reg' || m.type === 'sstitle'))
    .map(m => localItemUrl(m.url)),
)
const mainScreenshot   = computed(() => allScreenshots.value[0] || '')
const thumbScreenshots = computed(() => allScreenshots.value.slice(1, 3))

// Hero: fanart → mix v2 → mix v1 → screenshot
const pageHeroImg = computed(() => customHeroUrl.value || heroImg.value || mainScreenshot.value)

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
const TABS = ['overview', 'achievements', 'leaderboards', 'media', 'community', 'option'] as const
type TabId = typeof TABS[number]
const activeTab = ref<TabId>('overview')

// ── Media categories ──────────────────────────────────────────────────────────
const mediaScreenshots = computed(() =>
  _dedupeByUrl((data.value?.allMediaItems ?? []).filter(m => ['ss','ss-reg','sstitle'].includes(m.type)))
)
// Use mediaUrls (one per type, region-preferred) to avoid showing multiple
// regional variants of the same artwork type as duplicates.
const mediaArtwork = computed(() => {
  const urls = data.value?.mediaUrls ?? {}
  return (['fanart','screenmarquee','steamgrid','mixrbv2','mixrbv1'] as const)
    .filter(t => urls[t])
    .map(t => ({ type: t as string, url: urls[t]! }))
})
const mediaBoxArt = computed(() => {
  const urls = data.value?.mediaUrls ?? {}
  return (['box-2D','box-2D-side','box-2D-back','box-3D','box-texture'] as const)
    .filter(t => urls[t])
    .map(t => ({ type: t as string, url: urls[t]! }))
})
const mediaVideos = computed(() =>
  _dedupeByUrl((data.value?.allMediaItems ?? []).filter(m => ['video','video-normalized'].includes(m.type)))
)
const mediaManuals = computed(() =>
  _dedupeByUrl((data.value?.allMediaItems ?? []).filter(m => m.type === 'manuel'))
)
const hasAnyMedia = computed(() =>
  mediaScreenshots.value.length > 0 || mediaArtwork.value.length > 0 ||
  mediaBoxArt.value.length > 0 || mediaVideos.value.length > 0 || mediaManuals.value.length > 0
)

// ── Gallery preview: cycles image → video ────────────────────────────────────
type GalleryItem = { kind: 'image' | 'video'; url: string }
const galleryIdx     = ref(0)
let   galleryTimer: ReturnType<typeof setTimeout> | null = null
// Blob URLs for videos — populated from IndexedDB on mount (never fetched from
// the network on page open; videos are downloaded once during scrapeGame()).
const videoBlobUrls  = ref<Record<string, string>>({})

function markVideoBroken(url: string) {
  if (videoBlobUrls.value[url]) {
    const next = { ...videoBlobUrls.value }
    URL.revokeObjectURL(next[url]!)
    delete next[url]
    videoBlobUrls.value = next
  }
}

/** Load any locally-cached video blobs from local storage (no network requests). */
async function loadCachedVideos(): Promise<void> {
  for (const v of mediaVideos.value) {
    if (videoBlobUrls.value[v.url]) continue
    const blobUrl = await mediaStorage.readMedia(systemId.value, romName.value, v)
    if (blobUrl) videoBlobUrls.value = { ...videoBlobUrls.value, [v.url]: blobUrl }
  }
}

// Re-check cache whenever scraped data changes (e.g. after a fresh scrape)
watch(() => mediaVideos.value, () => { void loadCachedVideos() })

// ── Manual blobs (PDFs stored locally) ───────────────────────────────────────
const manualBlobUrls = ref<Record<string, string>>({})
async function loadCachedManuals(): Promise<void> {
  for (const m of mediaManuals.value) {
    if (manualBlobUrls.value[m.url]) continue
    const blobUrl = await mediaStorage.readMedia(systemId.value, romName.value, m)
    if (blobUrl) manualBlobUrls.value = { ...manualBlobUrls.value, [m.url]: blobUrl }
  }
}
watch(() => mediaManuals.value, () => { void loadCachedManuals() })

// ── Media lightbox ────────────────────────────────────────────────────────────
const mediaFocusIdx = ref(0)
const lightboxOpen  = ref(false)
const lightboxIdx   = ref(0)

// Flat ordered list: videos → screenshots → artwork → box art → manuals
const flatMediaItems = computed(() => [
  ...mediaVideos.value.map(item      => ({ kind: 'video'  as const, item })),
  ...mediaScreenshots.value.map(item => ({ kind: 'image'  as const, item })),
  ...mediaArtwork.value.map(item     => ({ kind: 'image'  as const, item })),
  ...mediaBoxArt.value.map(item      => ({ kind: 'image'  as const, item })),
  ...mediaManuals.value.map(item     => ({ kind: 'manual' as const, item })),
])

// Per-section offsets into flatMediaItems
const MEDIA_COLS       = 2 // columns per row in the media grid (for ↑/↓ navigation)
const screenshotOffset = computed(() => mediaVideos.value.length)
const artworkOffset    = computed(() => screenshotOffset.value + mediaScreenshots.value.length)
const boxArtOffset     = computed(() => artworkOffset.value   + mediaArtwork.value.length)
const manualOffset     = computed(() => boxArtOffset.value    + mediaBoxArt.value.length)

function openLightbox(idx: number) { lightboxIdx.value = idx; lightboxOpen.value = true }
function closeLightbox()           { lightboxOpen.value = false }
function lightboxPrev()            { if (lightboxIdx.value > 0) lightboxIdx.value-- }
function lightboxNext()            { if (lightboxIdx.value < flatMediaItems.value.length - 1) lightboxIdx.value++ }

// Type-safe src computeds for lightbox (avoids "possibly undefined" TS errors in template)
const lightboxVideoSrc  = computed(() => {
  const it = flatMediaItems.value[lightboxIdx.value]
  return it?.kind === 'video'  ? (videoBlobUrls.value[it.item.url] || '') : ''
})
const lightboxImageSrc  = computed(() => {
  const it = flatMediaItems.value[lightboxIdx.value]
  return it?.kind === 'image'  ? localItemUrl(it.item.url) : ''
})
const lightboxManualSrc = computed(() => {
  const it = flatMediaItems.value[lightboxIdx.value]
  return it?.kind === 'manual' ? (manualBlobUrls.value[it.item.url] || it.item.url) : ''
})
/** Original remote URL of the current manual item (for native open). */
const lightboxManualOriginalUrl = computed(() => {
  const it = flatMediaItems.value[lightboxIdx.value]
  return it?.kind === 'manual' ? it.item.url : ''
})
async function openManualExternal() {
  const url = lightboxManualOriginalUrl.value
  if (!url) return
  try { await Browser.open({ url }) } catch { window.open(url, '_blank') }
}

const galleryItems = computed<GalleryItem[]>(() => {
  const items: GalleryItem[] = []
  const firstSS = allScreenshots.value[0]
  if (firstSS) items.push({ kind: 'image', url: firstSS })
  // Only include a video that has a local blob URL
  const firstVid = mediaVideos.value.find(m => videoBlobUrls.value[m.url])
  if (firstVid) items.push({ kind: 'video', url: firstVid.url })
  return items
})

const currentGalleryItem = computed(() => galleryItems.value[galleryIdx.value] ?? null)

function scheduleGalleryNext() {
  if (galleryItems.value.length <= 1) return
  // Images show for 2 s, videos get 7 s before cycling back
  const delay = currentGalleryItem.value?.kind === 'image' ? 2000 : 7000
  galleryTimer = setTimeout(() => {
    galleryIdx.value = (galleryIdx.value + 1) % galleryItems.value.length
    scheduleGalleryNext()
  }, delay)
}

watch(galleryItems, (items) => {
  galleryIdx.value = 0
  if (galleryTimer) { clearTimeout(galleryTimer); galleryTimer = null }
  if (items.length > 1) scheduleGalleryNext()
}, { immediate: true })

// ── RetroAchievements per-game data ───────────────────────────────────────────
const raData      = ref<RaGameAchievements | null>(null)
const raLoading   = ref(false)
const raLoadError = ref(false)

const sortedAchievements = computed(() => {
  const achs = raData.value?.achievements ?? []
  return [...achs].sort((a, b) => {
    const aScore = a.earnedAtHardcore ? 2 : a.earnedAt ? 1 : 0
    const bScore = b.earnedAtHardcore ? 2 : b.earnedAt ? 1 : 0
    return bScore - aScore
  })
})

async function loadAchievements() {
  if (!isRaLoggedIn.value || raData.value || raLoading.value) return
  raLoading.value = true
  raLoadError.value = false
  try {
    raData.value = await fetchGameAchievementsDetailed(systemId.value, title.value)
    if (!raData.value) raLoadError.value = true
  } catch {
    raLoadError.value = true
  } finally {
    raLoading.value = false
  }
}

// ── Achievement detail ────────────────────────────────────────────────────────
const achFocusIdx        = ref(0)
const achSelectedAch     = ref<RaAchievement | null>(null)
const achComments        = ref<RaComment[]>([])
const achCommentsLoading = ref(false)
const _achCommentsCache  = new Map<string, RaComment[]>()

async function openAchDetail(ach: RaAchievement) {
  achSelectedAch.value = ach
  // Only use cache if we actually got comments before (don't cache empty — could be a transient error)
  if (_achCommentsCache.has(ach.id)) {
    achComments.value = _achCommentsCache.get(ach.id)!
    return
  }
  achCommentsLoading.value = true
  achComments.value = []
  const comments = await fetchAchievementComments(ach.id)
  console.log('[RA] achievement comments for', ach.id, ':', comments.length, comments)
  // Only cache if we got results — lets the user retry on transient failures
  if (comments.length > 0) _achCommentsCache.set(ach.id, comments)
  achComments.value = comments
  achCommentsLoading.value = false
}

function closeAchDetail() {
  achSelectedAch.value = null
  achComments.value = []
}

watch(activeTab, (tab) => {
  if (tab === 'achievements') { achFocusIdx.value = 0; loadAchievements() }
  if (tab === 'leaderboards') { lbFocusIdx.value = 0; void loadLeaderboards() }
  if (tab === 'community')    { cmFocusIdx.value = 0; void loadComments() }
  if (tab === 'media') { mediaFocusIdx.value = 0; void loadCachedManuals() }
  if (tab === 'option') { optFocusIdx.value = 0 }
})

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
  scrolled.value = (contentRef.value?.scrollTop ?? 0) > 1
}
watch(contentRef, (newEl, oldEl) => {
  oldEl?.removeEventListener('scroll', onContentScroll)
  scrolled.value = false
  newEl?.addEventListener('scroll', onContentScroll, { passive: true })
})

// ── Leaderboards ──────────────────────────────────────────────────────────────
const lbBoards         = ref<RaLeaderboard[]>([])
const lbLoading        = ref(false)
const lbError          = ref(false)
const lbFocusIdx       = ref(0)
const lbSelectedBoard  = ref<RaLeaderboard | null>(null)
const lbEntries        = ref<RaLeaderboardEntry[]>([])
const lbEntriesLoading = ref(false)
const lbUserMap        = ref<Record<number, RaUserLeaderboardResult>>({})

function formatLbDate(date: string | null): string {
  if (!date) return ''
  try {
    return new Date(date).toLocaleDateString(undefined, { year: 'numeric', month: '2-digit', day: '2-digit' })
  } catch { return date }
}

async function loadLeaderboards() {
  if (!isRaLoggedIn.value || lbBoards.value.length || lbLoading.value) return
  lbLoading.value = true
  lbError.value = false
  try {
    const [boards, userResults] = await Promise.all([
      fetchGameLeaderboards(systemId.value, title.value),
      fetchUserGameLeaderboards(systemId.value, title.value),
    ])
    lbBoards.value = boards
    if (!boards.length) lbError.value = true
    const map: Record<number, RaUserLeaderboardResult> = {}
    for (const r of userResults) map[r.lbId] = r
    lbUserMap.value = map
  } catch {
    lbError.value = true
  } finally {
    lbLoading.value = false
  }
}

async function openLeaderboard(board: RaLeaderboard) {
  lbSelectedBoard.value = board
  lbEntriesLoading.value = true
  lbEntries.value = []
  lbEntries.value = await fetchLeaderboardEntries(board.id)
  lbEntriesLoading.value = false
}

function closeLeaderboard() {
  lbSelectedBoard.value = null
  lbEntries.value = []
}

// ── Community ─────────────────────────────────────────────────────────────────
const cmComments  = ref<RaComment[]>([])
const cmLoading   = ref(false)
const cmError     = ref(false)
const cmFocusIdx  = ref(0)

function formatCmDate(submitted: string): string {
  if (!submitted) return ''
  try {
    return new Date(submitted).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
  } catch { return submitted }
}

async function loadComments() {
  if (!isRaLoggedIn.value || cmComments.value.length || cmLoading.value) return
  cmLoading.value = true
  cmError.value = false
  try {
    const comments = await fetchGameComments(systemId.value, title.value)
    cmComments.value = comments
    if (!comments.length) cmError.value = true
  } catch {
    cmError.value = true
  } finally {
    cmLoading.value = false
  }
}

// ── Options tab ─────────────────────────────────────────────────────────────
const optFocusIdx = ref(0)
const OPT_COUNT = 3

const _customCoverKey = computed(() => `etern:customCover:${systemId.value}:${romName.value}`)
const _customHeroKey  = computed(() => `etern:customHero:${systemId.value}:${romName.value}`)
const customCoverUrl  = ref<string | null>(null)
const customHeroUrl   = ref<string | null>(null)

function _loadCustomImages() {
  try {
    customCoverUrl.value = localStorage.getItem(_customCoverKey.value) || null
    customHeroUrl.value  = localStorage.getItem(_customHeroKey.value)  || null
  } catch { /* storage unavailable */ }
}
onMounted(_loadCustomImages)
watch([systemId, romName], _loadCustomImages)

const customCoverInput = ref<HTMLInputElement | null>(null)
const customHeroInput  = ref<HTMLInputElement | null>(null)
const coverPickBtnRef  = ref<HTMLElement | null>(null)
const heroPickBtnRef   = ref<HTMLElement | null>(null)
const optScrapeRef     = ref<HTMLElement | null>(null)

async function _readImageAsDataUrl(file: File): Promise<string | null> {
  if (file.size > 3_000_000) {
    useAppToast().show('Image too large', 'Please use an image under 3 MB', 3000)
    return null
  }
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload  = () => resolve(reader.result as string)
    reader.onerror = () => resolve(null)
    reader.readAsDataURL(file)
  })
}

async function onCoverFilePicked(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  const dataUrl = await _readImageAsDataUrl(file)
  if (!dataUrl) return
  try { localStorage.setItem(_customCoverKey.value, dataUrl) } catch { useAppToast().show('Storage error', 'Could not save image', 2000); return }
  customCoverUrl.value = dataUrl
  if (customCoverInput.value) customCoverInput.value.value = ''
}

async function onHeroFilePicked(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  const dataUrl = await _readImageAsDataUrl(file)
  if (!dataUrl) return
  try { localStorage.setItem(_customHeroKey.value, dataUrl) } catch { useAppToast().show('Storage error', 'Could not save image', 2000); return }
  customHeroUrl.value = dataUrl
  if (customHeroInput.value) customHeroInput.value.value = ''
}

function clearCustomCover() {
  try { localStorage.removeItem(_customCoverKey.value) } catch { /* */ }
  customCoverUrl.value = null
}
function clearCustomHero() {
  try { localStorage.removeItem(_customHeroKey.value) } catch { /* */ }
  customHeroUrl.value = null
}

// ── Context menu ──────────────────────────────────────────────────────────────
const menuOpen     = ref(false)
const menuFocusIdx = ref(0)
watch(menuOpen, (open) => { if (open) menuFocusIdx.value = 0 })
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
// ── Play (EmulatorJS or external) ────────────────────────────────────────
const romFile  = useRomFile()
const platform = usePlatform()
const isLaunching = ref(false)

interface LaunchModal {
  phase: 'preparing' | 'downloading' | 'loading-rom' | 'loading-rom-drive' | 'error'
  progress?: number   // 0–100
  errorMsg?: string
}
const launchModal = ref<LaunchModal | null>(null)

function dismissLaunchModal() {
  launchModal.value = null
  isLaunching.value = false
}

async function playGame() {
  if (isLaunching.value) return
  if (!systemId.value || !romName.value) return

  isLaunching.value = true
  launchModal.value = { phase: 'preparing' }
  const startTime = Date.now()
  try {
    // Resolve the selected emulator for this system.
    const platformKey = platform.platform.value === 'web' ? 'android' : platform.platform.value
    const sys   = await loadEmulatorsForSystem(systemId.value, platformKey)
    const saved = getSelectedEmulatorId(systemId.value)
    const chosen = sys ? resolveEmulator(sys.emulators, saved) : null

    const isEjs = chosen?.isEmulatorJs === true
      || (!chosen && ejsCoreForSystem(systemId.value) !== null)

    if (!isEjs) {
      const result = await emulator.launchExternal(systemId.value, romName.value, { emulator: chosen ?? undefined })
      if (!result.ok) {
        launchModal.value = { phase: 'error', errorMsg: result.error ?? 'Falha ao iniciar emulador.' }
        return
      }
      launchModal.value = null
      return
    }

    const core = chosen?.ejsCore ?? ejsCoreForSystem(systemId.value)
    if (!core) {
      launchModal.value = { phase: 'error', errorMsg: 'This system is not supported by EmulatorJS.' }
      return
    }

    // Download core if not already cached.
    if (!(await isCoreCached(core))) {
      launchModal.value = { phase: 'downloading', progress: 0 }
      try {
        await downloadCore(core, (p) => {
          const pct = Math.round((p.loaded / Math.max(1, p.total)) * 100)
          launchModal.value = { phase: 'downloading', progress: pct }
        })
      } catch (err) {
        launchModal.value = { phase: 'error', errorMsg: err instanceof Error ? err.message : String(err) }
        return
      }
    }

    // Load ROM bytes — local first, then Google Drive with progress.
    launchModal.value = { phase: 'loading-rom' }
    const blob = await romFile.loadRomBlob(
      systemId.value,
      romName.value,
      (p) => {
        const pct = Math.round((p.loaded / Math.max(1, p.total)) * 100)
        launchModal.value = { phase: 'loading-rom-drive', progress: pct }
      },
    )
    if (!blob) {
      launchModal.value = { phase: 'error', errorMsg: 'ROM not found. Re-pick your ROMs folder in Settings.' }
      return
    }

    // Ensure the modal stays visible for at least 2 seconds.
    const elapsed = Date.now() - startTime
    if (elapsed < 2000) await new Promise<void>(r => setTimeout(r, 2000 - elapsed))

    // Build game metadata to display in the in-game overlay.
    const earnedAchs = sortedAchievements.value.filter(a => a.earnedAt)
    const lastDate = earnedAchs
      .map(a => a.earnedAtHardcore ?? a.earnedAt)
      .filter((d): d is string => !!d)
      .sort()
      .reverse()[0]
    const gameMeta: GameMeta = {
      title:       title.value,
      description: description.value || undefined,
      coverUrl:    boxArtUrl.value   || undefined,
      achievements: raData.value ? {
        earned:   earnedAchs.length,
        total:    sortedAchievements.value.length,
        points:   earnedAchs.reduce((sum, a) => sum + a.points, 0),
        lastDate,
      } : undefined,
    }

    setPlaySession({ systemId: systemId.value, core, romName: romName.value, romBlob: blob, gameMeta, systemName: systemName.value })
    launchModal.value = null
    await router.push('/play')
  } catch (err) {
    launchModal.value = { phase: 'error', errorMsg: err instanceof Error ? err.message : String(err) }
  } finally {
    // Only reset isLaunching if the modal was dismissed (not on error — user must dismiss)
    if (!launchModal.value || launchModal.value.phase !== 'error') {
      isLaunching.value = false
    }
  }
}

// Mark `useEmulatorJs` as used so tree-shaking keeps it available for the
// /play page in any build mode. (No-op at runtime.)
void useEmulatorJs
async function doScrape() {
  if (!ss.isLoggedIn.value) {
    void router.push('/settings')
    return
  }
  const result = await scraper.scrapeGame(systemId.value, romName.value, true)
  if (result) data.value = result
}

// ── Keyboard navigation ───────────────────────────────────────────────────────
const focusedEl = ref<'play' | 'add' | 'content'>('play')
watch(activeTab, () => { focusedEl.value = 'play' })

function onKey(e: KeyboardEvent) {
  if ((e.target as HTMLElement)?.tagName === 'INPUT') return

  // Lightbox captures navigation keys while open
  if (lightboxOpen.value) {
    if (e.code === 'ArrowLeft')  { e.preventDefault(); lightboxPrev(); return }
    if (e.code === 'ArrowRight') { e.preventDefault(); lightboxNext(); return }
    if (e.code === 'Escape')     { e.preventDefault(); closeLightbox(); return }
    return
  }

  // Menu captures all navigation while open
  if (menuOpen.value) {
    e.preventDefault()
    if (e.code === 'Escape') { menuOpen.value = false; return }
    if (e.code === 'Enter' || e.code === 'Space') { toggleHomescreen(); return }
    return
  }

  switch (e.code) {
    case 'ArrowRight':
      e.preventDefault()
      if (focusedEl.value === 'content' && activeTab.value === 'media') {
        mediaFocusIdx.value = Math.min(mediaFocusIdx.value + 1, flatMediaItems.value.length - 1)
      } else if (focusedEl.value === 'play') focusedEl.value = 'add'
      else if (focusedEl.value === 'add') focusedEl.value = 'play'
      break
    case 'ArrowLeft':
      e.preventDefault()
      if (focusedEl.value === 'content' && activeTab.value === 'media') {
        mediaFocusIdx.value = Math.max(mediaFocusIdx.value - 1, 0)
      } else if (focusedEl.value === 'add') focusedEl.value = 'play'
      else if (focusedEl.value === 'play') focusedEl.value = 'add'
      break
    case 'ArrowDown':
      e.preventDefault()
      if (focusedEl.value === 'content' && activeTab.value === 'media') {
        mediaFocusIdx.value = Math.min(mediaFocusIdx.value + MEDIA_COLS, flatMediaItems.value.length - 1)
      } else if (focusedEl.value === 'content' && activeTab.value === 'achievements' && !achSelectedAch.value) {
        achFocusIdx.value = Math.min(achFocusIdx.value + 1, sortedAchievements.value.length - 1)
      } else if (focusedEl.value === 'content' && activeTab.value === 'leaderboards' && !lbSelectedBoard.value) {
        lbFocusIdx.value = Math.min(lbFocusIdx.value + 1, lbBoards.value.length - 1)
      } else if (focusedEl.value === 'content' && activeTab.value === 'community') {
        cmFocusIdx.value = Math.min(cmFocusIdx.value + 1, cmComments.value.length - 1)
      } else if (focusedEl.value === 'content' && activeTab.value === 'option') {
        optFocusIdx.value = Math.min(optFocusIdx.value + 1, OPT_COUNT - 1)
      } else if (focusedEl.value !== 'content') {
        focusedEl.value = 'content'
      }
      break
    case 'ArrowUp':
      e.preventDefault()
      if (focusedEl.value === 'content' && activeTab.value === 'media') {
        if (mediaFocusIdx.value < MEDIA_COLS) focusedEl.value = 'play'
        else mediaFocusIdx.value -= MEDIA_COLS
      } else if (focusedEl.value === 'content' && activeTab.value === 'achievements' && !achSelectedAch.value) {
        if (achFocusIdx.value === 0) focusedEl.value = 'play'
        else achFocusIdx.value--
      } else if (focusedEl.value === 'content' && activeTab.value === 'leaderboards' && !lbSelectedBoard.value) {
        if (lbFocusIdx.value === 0) focusedEl.value = 'play'
        else lbFocusIdx.value--
      } else if (focusedEl.value === 'content' && activeTab.value === 'community') {
        if (cmFocusIdx.value === 0) focusedEl.value = 'play'
        else cmFocusIdx.value--
      } else if (focusedEl.value === 'content' && activeTab.value === 'option') {
        if (optFocusIdx.value === 0) focusedEl.value = 'play'
        else optFocusIdx.value--
      } else if (focusedEl.value === 'content') {
        focusedEl.value = 'play'
      }
      break
    case 'Enter':
    case 'Space':
      e.preventDefault()
      if (focusedEl.value === 'play') { playGame(); break }
      if (focusedEl.value === 'add') { menuOpen.value = !menuOpen.value; break }
      if (focusedEl.value === 'content' && activeTab.value === 'overview') { void doScrape(); break }
      if (focusedEl.value === 'content' && activeTab.value === 'achievements' && !achSelectedAch.value && sortedAchievements.value[achFocusIdx.value]) {
        void openAchDetail(sortedAchievements.value[achFocusIdx.value]!); break
      }
      if (focusedEl.value === 'content' && activeTab.value === 'media') { openLightbox(mediaFocusIdx.value); break }
      if (focusedEl.value === 'content' && activeTab.value === 'leaderboards' && !lbSelectedBoard.value && lbBoards.value[lbFocusIdx.value]) {
        openLeaderboard(lbBoards.value[lbFocusIdx.value]!); break
      }
      if (focusedEl.value === 'content' && activeTab.value === 'option') {
        if (optFocusIdx.value === 0) coverPickBtnRef.value?.click()
        else if (optFocusIdx.value === 1) heroPickBtnRef.value?.click()
        else if (optFocusIdx.value === 2) { void doScrape() }
        break
      }
      break
    case 'KeyQ':   e.preventDefault(); prevTab(); break
    case 'KeyE':   e.preventDefault(); nextTab(); break
    case 'Escape':
      e.preventDefault()
      if (achSelectedAch.value) { closeAchDetail(); break }
      if (lbSelectedBoard.value) { closeLeaderboard(); break }
      void router.back()
      break
  }
}

// ── Gamepad navigation ────────────────────────────────────────────────────────
const _prevBtns = ref<Set<number>>(new Set())
watch(input.pressedButtons, (buttons) => {
  const newPresses = [...buttons].filter(b => !_prevBtns.value.has(b))
  _prevBtns.value = new Set(buttons)
  for (const btn of newPresses) {
    // Lightbox intercepts all buttons while open
    if (lightboxOpen.value) {
      if (btn === 1)  { closeLightbox(); continue }
      if (btn === 14) { lightboxPrev();  continue }
      if (btn === 15) { lightboxNext();  continue }
      continue
    }
    // Menu intercepts all buttons while open
    if (menuOpen.value) {
      if (btn === 0) { toggleHomescreen(); continue }
      if (btn === 1) { menuOpen.value = false; continue }
      continue
    }
    if (btn === 15) {
      if (focusedEl.value === 'content' && activeTab.value === 'media') {
        mediaFocusIdx.value = Math.min(mediaFocusIdx.value + 1, flatMediaItems.value.length - 1); continue
      }
      if (focusedEl.value === 'play') { focusedEl.value = 'add'; continue }
      if (focusedEl.value === 'add')  { focusedEl.value = 'play'; continue }
    }
    if (btn === 14) {
      if (focusedEl.value === 'content' && activeTab.value === 'media') {
        mediaFocusIdx.value = Math.max(mediaFocusIdx.value - 1, 0); continue
      }
      if (focusedEl.value === 'add')  { focusedEl.value = 'play'; continue }
      if (focusedEl.value === 'play') { focusedEl.value = 'add'; continue }
    }
    if (btn === 13) {
      if (focusedEl.value === 'content' && activeTab.value === 'media') {
        mediaFocusIdx.value = Math.min(mediaFocusIdx.value + MEDIA_COLS, flatMediaItems.value.length - 1); continue
      }
      if (focusedEl.value === 'content' && activeTab.value === 'achievements' && !achSelectedAch.value) {
        achFocusIdx.value = Math.min(achFocusIdx.value + 1, sortedAchievements.value.length - 1); continue
      }
      if (focusedEl.value === 'content' && activeTab.value === 'leaderboards' && !lbSelectedBoard.value) {
        lbFocusIdx.value = Math.min(lbFocusIdx.value + 1, lbBoards.value.length - 1); continue
      }
      if (focusedEl.value === 'content' && activeTab.value === 'community') {
        cmFocusIdx.value = Math.min(cmFocusIdx.value + 1, cmComments.value.length - 1); continue
      }
      if (focusedEl.value === 'content' && activeTab.value === 'option') {
        optFocusIdx.value = Math.min(optFocusIdx.value + 1, OPT_COUNT - 1); continue
      }
      if (focusedEl.value !== 'content') { focusedEl.value = 'content'; continue }
    }
    if (btn === 12) {
      if (focusedEl.value === 'content' && activeTab.value === 'media') {
        if (mediaFocusIdx.value < MEDIA_COLS) { focusedEl.value = 'play'; continue }
        mediaFocusIdx.value -= MEDIA_COLS; continue
      }
      if (focusedEl.value === 'content' && activeTab.value === 'achievements' && !achSelectedAch.value) {
        if (achFocusIdx.value === 0) { focusedEl.value = 'play'; continue }
        achFocusIdx.value--; continue
      }
      if (focusedEl.value === 'content' && activeTab.value === 'leaderboards' && !lbSelectedBoard.value) {
        if (lbFocusIdx.value === 0) { focusedEl.value = 'play'; continue }
        lbFocusIdx.value--; continue
      }
      if (focusedEl.value === 'content' && activeTab.value === 'community') {
        if (cmFocusIdx.value === 0) { focusedEl.value = 'play'; continue }
        cmFocusIdx.value--; continue
      }
      if (focusedEl.value === 'content' && activeTab.value === 'option') {
        if (optFocusIdx.value === 0) { focusedEl.value = 'play'; continue }
        optFocusIdx.value--; continue
      }
      if (focusedEl.value === 'content') { focusedEl.value = 'play'; continue }
    }
    if (btn === 0) {
      if (focusedEl.value === 'play') { playGame(); continue }
      if (focusedEl.value === 'add')  { menuOpen.value = !menuOpen.value; continue }
      if (focusedEl.value === 'content' && activeTab.value === 'overview') { void doScrape(); continue }
      if (focusedEl.value === 'content' && activeTab.value === 'achievements' && !achSelectedAch.value && sortedAchievements.value[achFocusIdx.value]) {
        void openAchDetail(sortedAchievements.value[achFocusIdx.value]!); continue
      }
      if (focusedEl.value === 'content' && activeTab.value === 'media') { openLightbox(mediaFocusIdx.value); continue }
      if (focusedEl.value === 'content' && activeTab.value === 'leaderboards' && !lbSelectedBoard.value && lbBoards.value[lbFocusIdx.value]) {
        openLeaderboard(lbBoards.value[lbFocusIdx.value]!); continue
      }
      if (focusedEl.value === 'content' && activeTab.value === 'option') {
        if (optFocusIdx.value === 0) coverPickBtnRef.value?.click()
        else if (optFocusIdx.value === 1) heroPickBtnRef.value?.click()
        else if (optFocusIdx.value === 2) void doScrape()
        continue
      }
    }
    if (btn === 4) prevTab()
    if (btn === 5) nextTab()
    if (btn === 1) {
      if (achSelectedAch.value) { closeAchDetail(); continue }
      if (lbSelectedBoard.value) { closeLeaderboard(); continue }
      void router.back()
    }
  }
})

// ── Scroll to follow selector when content is focused ─────────────────────────
const scrapeBtnRef = ref<HTMLElement | null>(null)
watch(focusedEl, (el) => {
  if (el !== 'content') return
  nextTick(() => {
    if (activeTab.value === 'media') {
      document.querySelector<HTMLElement>(`[data-media-idx="${mediaFocusIdx.value}"]`)
        ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    } else if (activeTab.value === 'achievements') {
      document.querySelector<HTMLElement>(`[data-ach-idx="${achFocusIdx.value}"]`)
        ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    } else if (activeTab.value === 'leaderboards') {
      document.querySelector<HTMLElement>(`[data-lb-idx="${lbFocusIdx.value}"]`)
        ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    } else if (activeTab.value === 'community') {
      document.querySelector<HTMLElement>(`[data-cm-idx="${cmFocusIdx.value}"]`)
        ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    } else if (activeTab.value === 'option') {
      document.querySelector<HTMLElement>(`[data-opt-idx="${optFocusIdx.value}"]`)
        ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    } else {
      scrapeBtnRef.value?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
  })
})

// Scroll focused media cell into view when selector moves
watch(mediaFocusIdx, (idx) => {
  if (activeTab.value !== 'media') return
  nextTick(() => {
    document.querySelector<HTMLElement>(`[data-media-idx="${idx}"]`)
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  })
})

// Scroll focused leaderboard board into view when selector moves
watch(lbFocusIdx, (idx) => {
  if (activeTab.value !== 'leaderboards' || lbSelectedBoard.value) return
  nextTick(() => {
    document.querySelector<HTMLElement>(`[data-lb-idx="${idx}"]`)
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  })
})

// Scroll focused achievement into view when selector moves
watch(achFocusIdx, (idx) => {
  if (activeTab.value !== 'achievements' || achSelectedAch.value) return
  nextTick(() => {
    document.querySelector<HTMLElement>(`[data-ach-idx="${idx}"]`)
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  })
})

// Scroll focused comment into view when selector moves
watch(cmFocusIdx, (idx) => {
  if (activeTab.value !== 'community') return
  nextTick(() => {
    document.querySelector<HTMLElement>(`[data-cm-idx="${idx}"]`)
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  })
})

// Scroll focused option item into view when selector moves
watch(optFocusIdx, (idx) => {
  if (activeTab.value !== 'option') return
  nextTick(() => {
    document.querySelector<HTMLElement>(`[data-opt-idx="${idx}"]`)
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  })
})

// Dynamic bottom bar hints
watch([lightboxOpen, menuOpen, achSelectedAch, lbSelectedBoard, focusedEl, activeTab], ([lb, menu, achBoard, lbBoard, focused, tab]) => {
  if (lb || achBoard || lbBoard) {
    bar.setHintsLive([{ action: 'cancel', label: t('hints.back'), side: 'left' }])
    return
  }
  if (menu) {
    bar.setHintsLive([
      { action: 'cancel',  label: t('hints.back'),   side: 'left' },
      { action: 'confirm', label: t('hints.select'), side: 'right' },
    ])
    return
  }
  if (focused === 'content' && tab === 'achievements') {
    bar.setHintsLive([{ action: 'confirm', label: t('hints.open'), side: 'right' }])
    return
  }
  if (focused === 'content' && tab === 'overview') {
    bar.setHintsLive([{ action: 'confirm', label: t('hints.fetchInfo'), side: 'right' }])
    return
  }
  if (focused === 'content' && tab === 'media') {
    bar.setHintsLive([{ action: 'confirm', label: t('hints.open'), side: 'right' }])
    return
  }
  if (focused === 'content' && tab === 'leaderboards' && !lbBoard) {
    bar.setHintsLive([{ action: 'confirm', label: t('hints.open'), side: 'right' }])
    return
  }
  if (focused === 'content' && tab === 'community') {
    bar.setHintsLive([])
    return
  }
  if (focused === 'content' && tab === 'option') {
    bar.setHintsLive([{ action: 'confirm', label: t('hints.select'), side: 'right' }])
    return
  }
  bar.setHintsLive([{ action: 'confirm', label: t('hints.play'), side: 'right' }])
}, { immediate: true })

// ── Lifecycle ─────────────────────────────────────────────────────────────────
// Re-warm blob cache whenever data changes (e.g. after a fresh scrape)
watch(data, () => {
  if (!data.value) return
  void scraper.resolveLocalUrls(systemId.value, romName.value,
    ['fanart', 'mixrbv2', 'mixrbv1', 'box-2D', 'box-3D',
     'wheel-hd', 'wheel', 'disc', 'support-texture', 'screenmarquee', 'steamgrid'])
  void scraper.resolveLocalItems(systemId.value, romName.value,
    ['ss', 'ss-reg', 'sstitle', 'fanart', 'mixrbv2', 'mixrbv1',
     'box-2D', 'box-2D-side', 'box-2D-back', 'box-3D', 'box-texture',
     'disc', 'support-texture', 'screenmarquee', 'steamgrid', 'wheel-hd', 'wheel'])
})

onMounted(() => {
  const cached = scraper.getCached(systemId.value, romName.value)
  if (cached?.mediaUrls) data.value = cached
  void loadCachedVideos()
  void loadCachedManuals()
  // Pre-warm local blob URL cache so images render from IndexedDB, not network
  void scraper.resolveLocalUrls(systemId.value, romName.value,
    ['fanart', 'mixrbv2', 'mixrbv1', 'box-2D', 'box-3D',
     'wheel-hd', 'wheel', 'disc', 'support-texture', 'screenmarquee', 'steamgrid'])
  void scraper.resolveLocalItems(systemId.value, romName.value,
    ['ss', 'ss-reg', 'sstitle', 'fanart', 'mixrbv2', 'mixrbv1',
     'box-2D', 'box-2D-side', 'box-2D-back', 'box-3D', 'box-texture',
     'disc', 'support-texture', 'screenmarquee', 'steamgrid', 'wheel-hd', 'wheel'])
  window.addEventListener('keydown', onKey)
  document.addEventListener('click', onDocClick)
  // Apply tab from URL query (e.g. opened from Achievements or ROM Settings)
  const tabParam = route.query.tab as string
  if (tabParam && (TABS as readonly string[]).includes(tabParam)) {
    activeTab.value = tabParam as typeof TABS[number]
  }
})

onBeforeUnmount(() => {
  if (galleryTimer) { clearTimeout(galleryTimer); galleryTimer = null }
  for (const blobUrl of Object.values(videoBlobUrls.value)) URL.revokeObjectURL(blobUrl)
  for (const blobUrl of Object.values(manualBlobUrls.value)) URL.revokeObjectURL(blobUrl)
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

    <!-- ── Hero image area — sibling of sticky so it never covers content ── -->
    <div class="gp-hero-area">
      <img v-if="pageHeroImg" :src="pageHeroImg" class="gp-hero-img" alt="" />
    </div>

    <!-- ── Sticky top section ── -->
    <div class="gp-sticky">

      <!-- Title + actions (always visible below hero) -->
      <div class="gp-title-area">
        <div class="gp-title-row">

          <!-- Back button — left of title -->
          <button class="gp-back-btn" @click="router.back()">
            <svg viewBox="0 0 16 16" fill="none" width="13" height="13">
              <path d="M10 3L5 8l5 5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </button>

          <div class="gp-title-info">
            <h1 class="gp-title">{{ title }}</h1>
            <span class="gp-title-sub">
              <span v-if="year">{{ year }}</span>
              <template v-if="year && publisher"> · </template>
              <span v-if="publisher">{{ publisher }}</span>
              <template v-if="(year || publisher) && storedPlaytimeLabel"> · </template>
              <span v-if="storedPlaytimeLabel" class="gp-playtime-label">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="display:inline;vertical-align:-1px"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                {{ storedPlaytimeLabel }}
              </span>
            </span>
          </div>
          <div class="gp-title-actions">
            <button class="gp-add-btn" :class="{ 'gp-btn--focused': focusedEl === 'add' }" @click="onAddClick" aria-label="Options">
              <svg viewBox="0 0 24 24" fill="none" width="18" height="18">
                <path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
              </svg>
            </button>
            <button class="gp-play-btn" :class="{ 'gp-btn--focused': focusedEl === 'play' }" @click="playGame" :disabled="emulator.isLaunching.value">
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
        <button class="gp-ctx-item"
          :class="{ 'gp-ctx-item--focused': menuFocusIdx === 0 }"
          @mouseenter="menuFocusIdx = 0"
          @click="toggleHomescreen"
        >
          <svg viewBox="0 0 24 24" fill="none" width="15" height="15">
            <path d="M3 12l9-9 9 9v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-8z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
          {{ isFav ? $t('game.menu.removeFromHomescreen') : $t('game.menu.addToHomescreen') }}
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

          <!-- Gallery preview: cycles a screenshot → video every 2 s -->
          <div class="gp-gallery-preview">
            <Transition name="gp-gallery" mode="out-in">
              <img
                v-if="currentGalleryItem?.kind === 'image'"
                :key="'gi-' + galleryIdx"
                :src="currentGalleryItem.url"
                class="gp-gallery-media"
                alt=""
              />
              <video
                v-else-if="currentGalleryItem?.kind === 'video'"
                :key="'gv-' + galleryIdx"
                :src="videoBlobUrls[currentGalleryItem.url]"
                class="gp-gallery-media"
                autoplay
                muted
                loop
                playsinline
                @error="markVideoBroken(currentGalleryItem!.url)"
              />
              <div v-else key="gp-ph" class="gp-gallery-placeholder">
                <svg viewBox="0 0 24 24" fill="none" width="40" height="40">
                  <rect x="3" y="3" width="18" height="18" rx="2" stroke="currentColor" stroke-width="1.5"/>
                  <circle cx="8.5" cy="8.5" r="1.5" fill="currentColor" opacity=".4"/>
                  <path d="M21 15l-5-5L5 21" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity=".4"/>
                </svg>
              </div>
            </Transition>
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

     
        <!-- Description -->
        <p v-if="description" class="gp-description">{{ description }}</p>

        <!-- Details card + rating block side by side -->
        <div class="gp-details-row">

          <div v-if="data || raData" class="gp-details-card">

            <!-- Title + release year header -->
            <div class="gp-dc-header">
              <span class="gp-dc-title">{{ title }}</span>
              <span v-if="releaseDate" class="gp-dc-release">{{ releaseDate }}</span>
            </div>

            <div v-if="data?.ssSystemName || systemName" class="gp-dc-row">
              <span class="gp-dc-label">{{ $t('game.platform') }}</span>
              <span class="gp-dc-value">{{ data?.ssSystemName || systemName || systemId }}</span>
            </div>

            <div v-if="developer" class="gp-dc-row">
              <span class="gp-dc-label">Developer</span>
              <span class="gp-dc-value">{{ developer }}</span>
            </div>

            <div v-if="publisher" class="gp-dc-row">
              <span class="gp-dc-label">Publisher</span>
              <span class="gp-dc-value">{{ publisher }}</span>
            </div>

            <div v-if="players" class="gp-dc-row">
              <span class="gp-dc-label">{{ $t('game.singlePlayer') }}</span>
              <span class="gp-dc-value">{{ players === '1' ? '1 Player' : `${players} Players` }}</span>
            </div>

            <div v-if="genres.length" class="gp-dc-row">
              <span class="gp-dc-label">Genre</span>
              <span class="gp-dc-value">{{ genres.join(', ') }}</span>
            </div>

            <div v-if="families.length" class="gp-dc-row">
              <span class="gp-dc-label">Series</span>
              <span class="gp-dc-value">{{ families.join(', ') }}</span>
            </div>

            <template v-if="raData && raData.numAchievements > 0">
              <div class="gp-dc-row">
                <span class="gp-dc-label">Achievements</span>
                <span class="gp-dc-value">{{ raData.numAwarded }} / {{ raData.numAchievements }} unlocked</span>
              </div>
              <div class="gp-dc-row">
                <span class="gp-dc-label">RA Points</span>
                <span class="gp-dc-value">{{ raData.pointsEarned }} / {{ raData.points }}</span>
              </div>
            </template>

            <div v-if="data?.id" class="gp-dc-row">
              <span class="gp-dc-label">Screenscraper ID</span>
              <span class="gp-dc-value">#{{ data.id }}</span>
            </div>

            <div v-if="raData?.gameId" class="gp-dc-row">
              <span class="gp-dc-label">RetroAchievements ID</span>
              <span class="gp-dc-value">#{{ raData.gameId }}</span>
            </div>

          </div>

          <!-- Rating block — shown to the right of the details card -->
          <div v-if="data" class="gp-rating-block">
            <template v-if="rating !== null">
              <div class="gp-rb-score">{{ rating!.toFixed(1) }}</div>
              <div class="gp-rb-stars">
                <svg v-for="i in 5" :key="i" viewBox="0 0 24 24" width="16" height="16" style="display:inline">
                  <path
                    :fill="i <= Math.round(rating!) ? '#F59E0B' : 'rgba(255,255,255,0.18)'"
                    d="M12 17.3L5.6 20l1-6.1L2 9.6l6.2-.9L12 3l3.8 5.7 6.2.9-4.6 4.3L18.4 20z"
                  />
                </svg>
              </div>
              <div class="gp-rb-label">Community<br>Rating</div>
              <div class="gp-rb-out">out of 5</div>
            </template>
            <template v-else>
              <div class="gp-rb-score" style="opacity:0.3">—</div>
              <div class="gp-rb-stars">
                <svg v-for="i in 5" :key="i" viewBox="0 0 24 24" width="16" height="16" style="display:inline">
                  <path fill="rgba(255,255,255,0.08)" d="M12 17.3L5.6 20l1-6.1L2 9.6l6.2-.9L12 3l3.8 5.7 6.2.9-4.6 4.3L18.4 20z" />
                </svg>
              </div>
              <div class="gp-rb-label" style="opacity:0.35">Community<br>Rating</div>
              <div class="gp-rb-out" style="opacity:0.35">not rated</div>
            </template>
          </div>

        </div><!-- /gp-details-row -->

        <!-- No data state -->
        <div v-if="!data" class="gp-no-data">
          <svg viewBox="0 0 24 24" fill="none" width="40" height="40">
            <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="1.5" opacity=".3"/>
            <path d="M12 8v4M12 16h.01" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity=".3"/>
          </svg>
          <p class="gp-no-data-text">{{ $t('game.noData') }}</p>
          <p class="gp-no-data-sub">{{ displayName }}</p>
        </div>

        <!-- Scrape / refresh game data -->
        <button ref="scrapeBtnRef" class="gp-scrape-btn" :class="{ 'gp-btn--focused': focusedEl === 'content' && activeTab === 'overview' }" @click="doScrape">
          <svg viewBox="0 0 24 24" fill="none" width="15" height="15">
            <circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="1.5"/>
            <path d="m21 21-4-4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          </svg>
          {{ ss.isLoggedIn.value ? 'Scrape game data' : 'Connect Screenscraper to search' }}
        </button>

      </template>

      <!-- ══ Achievements tab ══ -->
      <template v-else-if="activeTab === 'achievements'">

        <!-- Not connected to RA -->
        <div v-if="!isRaLoggedIn" class="gp-ach-empty">
          <svg viewBox="0 0 48 48" fill="none" width="40" height="40">
            <circle cx="24" cy="24" r="22" stroke="rgba(255,255,255,0.15)" stroke-width="2"/>
            <path d="M24 14v12M24 34v1" stroke="rgba(255,255,255,0.3)" stroke-width="2.5" stroke-linecap="round"/>
          </svg>
          <p>{{ $t('game.achievements.notConnected') }}</p>
        </div>

        <!-- Loading -->
        <div v-else-if="raLoading" class="gp-ach-empty">
          <p>{{ $t('game.achievements.loading') }}</p>
        </div>

        <!-- Not found -->
        <div v-else-if="raLoadError || (!raData && !raLoading)" class="gp-ach-empty">
          <svg viewBox="0 0 48 48" fill="none" width="40" height="40">
            <circle cx="24" cy="24" r="22" stroke="rgba(255,255,255,0.1)" stroke-width="2"/>
            <path d="M16 16l16 16M32 16L16 32" stroke="rgba(255,255,255,0.25)" stroke-width="2" stroke-linecap="round"/>
          </svg>
          <p>{{ $t('game.achievements.notFound') }}</p>
        </div>

        <!-- Achievement list -->
        <template v-else-if="raData">

          <!-- Game registered but has no achievements -->
          <div v-if="raData.numAchievements === 0" class="gp-ach-empty">
            <svg viewBox="0 0 48 48" fill="none" width="40" height="40">
              <circle cx="24" cy="24" r="22" stroke="rgba(255,255,255,0.1)" stroke-width="2"/>
              <path d="M24 16v10M24 34v1" stroke="rgba(255,255,255,0.25)" stroke-width="2.5" stroke-linecap="round"/>
            </svg>
            <p>{{ $t('game.achievements.noAchievements') }}</p>
          </div>

          <template v-else>
            <!-- Header: points + progress (list view only) -->
            <div v-if="!achSelectedAch" class="gp-ach-header">
              <div class="gp-ach-score-block">
                <div class="gp-ach-score-row">
                  <span class="gp-ach-score-earned">{{ raData.pointsEarned }}</span>
                  <span class="gp-ach-score-total">/ {{ raData.points }}</span>
                </div>
                <span class="gp-ach-score-label">{{ $t('game.achievements.points') }}</span>
              </div>
              <div class="gp-ach-progress-col">
                <div class="gp-ach-progress-label">
                  <span>{{ $t('game.achievements.progress') }}</span>
                  <span>{{ raData.numAwarded }} / {{ raData.numAchievements }}</span>
                </div>
                <div class="gp-ach-bar-track">
                  <div
                    class="gp-ach-bar-fill"
                    :class="{ 'gp-ach-bar-fill--hardcore': sortedAchievements.some(a => a.earnedAtHardcore) }"
                    :style="{ width: (raData.numAwarded / raData.numAchievements * 100).toFixed(1) + '%' }"
                  />
                </div>
              </div>
            </div>

            <!-- ─ Achievement detail view ─ -->
            <template v-if="achSelectedAch">

              <div class="gp-lb-header">
                <button class="gp-lb-back" @click="closeAchDetail">
                  <svg viewBox="0 0 24 24" fill="none" width="16" height="16">
                    <path d="M15 18l-6-6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
                  </svg>
                  {{ $t('game.achievements.back') }}
                </button>
                <div class="gp-lb-header-info">
                  <div class="gp-lb-header-title">{{ achSelectedAch.title }}</div>
                  <div class="gp-lb-header-desc">{{ achSelectedAch.description }}</div>
                </div>
                <span class="gp-ach-pts" style="font-size: 18px; flex-shrink: 0; align-self: center;">{{ achSelectedAch.points }}</span>
              </div>

              <!-- Badge row -->
              <div class="gp-ach-detail-badge-row">
                <img
                  v-if="achSelectedAch.badgeUrl"
                  :src="achSelectedAch.badgeUrl"
                  class="gp-ach-detail-badge"
                  :class="{ 'gp-ach-badge--locked': !achSelectedAch.earnedAt }"
                  alt=""
                />
                <div v-else class="gp-ach-detail-badge gp-ach-badge--locked" />
                <div class="gp-ach-detail-badge-info">
                  <span v-if="achSelectedAch.earnedAtHardcore" class="gp-ach-mode-badge gp-ach-mode-badge--hc">HC</span>
                  <span v-else-if="achSelectedAch.earnedAt" class="gp-ach-mode-badge gp-ach-mode-badge--sc">SC</span>
                  <span v-if="achSelectedAch.earnedAt" class="gp-ach-detail-date">
                    {{ formatLbDate(achSelectedAch.earnedAtHardcore ?? achSelectedAch.earnedAt) }}
                  </span>
                  <span v-else class="gp-ach-detail-locked">Locked</span>
                </div>
              </div>

              <!-- Comments loading -->
              <div v-if="achCommentsLoading" class="gp-ach-empty" style="padding: 40px 0">
                <p>{{ $t('game.leaderboards.loading') }}</p>
              </div>

              <!-- No comments -->
              <div v-else-if="!achComments.length" class="gp-ach-empty" style="padding: 40px 0">
                <svg viewBox="0 0 48 48" fill="none" width="40" height="40">
                  <circle cx="24" cy="24" r="22" stroke="rgba(255,255,255,0.1)" stroke-width="2"/>
                  <path d="M14 24h20M14 18h20M14 30h12" stroke="rgba(255,255,255,0.22)" stroke-width="2" stroke-linecap="round"/>
                </svg>
                <p>{{ $t('game.achievements.noComments') }}</p>
              </div>

              <!-- Comments list -->
              <template v-else>
                <p class="gp-cm-count">{{ achComments.length }} {{ $t('game.achievements.comments') }}</p>
                <div class="gp-cm-list">
                  <div v-for="(comment, cIdx) in achComments" :key="cIdx" class="gp-cm-card">
                    <div class="gp-cm-avatar">{{ comment.user.charAt(0).toUpperCase() }}</div>
                    <div class="gp-cm-body">
                      <div class="gp-cm-meta">
                        <span class="gp-cm-user">{{ comment.user }}</span>
                        <span class="gp-cm-date">{{ formatCmDate(comment.submitted) }}</span>
                      </div>
                      <p class="gp-cm-text">{{ comment.text }}</p>
                    </div>
                  </div>
                </div>
              </template>

            </template>

            <!-- ─ Achievement list ─ -->
            <template v-else>
            <div class="gp-ach-list">
            <div
              v-for="(ach, aIdx) in sortedAchievements"
              :key="ach.id"
              :data-ach-idx="aIdx"
              class="gp-ach-item"
              :class="{
                'gp-ach-item--focused':   focusedEl === 'content' && achFocusIdx === aIdx && !achSelectedAch,
                'gp-ach-item--earned':    !!ach.earnedAt,
                'gp-ach-item--hardcore':  !!ach.earnedAtHardcore,
                'gp-ach-item--locked':    !ach.earnedAt,
              }"
              @click="openAchDetail(ach)"
              @mouseenter="focusedEl = 'content'; achFocusIdx = aIdx"
            >
              <div class="gp-ach-badge-wrap">
                <img
                  v-if="ach.badgeUrl"
                  :src="ach.badgeUrl"
                  class="gp-ach-badge"
                  :class="{ 'gp-ach-badge--locked': !ach.earnedAt }"
                  alt=""
                />
                <div v-else class="gp-ach-badge" :class="{ 'gp-ach-badge--locked': !ach.earnedAt }" />
                <!-- Hardcore pip -->
                <div v-if="ach.earnedAtHardcore" class="gp-ach-hardcore-pip" />
              </div>
              <div class="gp-ach-info">
                <div class="gp-ach-title">{{ ach.title }}</div>
                <div class="gp-ach-desc">{{ ach.description }}</div>
              </div>
              <div class="gp-ach-right">
                <span v-if="ach.earnedAtHardcore" class="gp-ach-mode-badge gp-ach-mode-badge--hc">HC</span>
                <span v-else-if="ach.earnedAt" class="gp-ach-mode-badge gp-ach-mode-badge--sc">SC</span>
                <span class="gp-ach-pts">{{ ach.points }}</span>
              </div>
            </div>
          </div>
            </template><!-- /achievement list -->
          </template><!-- /v-else (numAchievements > 0) -->
        </template><!-- /v-else-if raData -->

      </template><!-- /achievements tab -->

      <!-- ══ Leaderboards tab ══ -->
      <template v-else-if="activeTab === 'leaderboards'">

        <!-- Not connected -->
        <div v-if="!isRaLoggedIn" class="gp-ach-empty">
          <svg viewBox="0 0 48 48" fill="none" width="40" height="40">
            <circle cx="24" cy="24" r="22" stroke="rgba(255,255,255,0.15)" stroke-width="2"/>
            <path d="M24 14v12M24 34v1" stroke="rgba(255,255,255,0.3)" stroke-width="2.5" stroke-linecap="round"/>
          </svg>
          <p>{{ $t('game.leaderboards.notConnected') }}</p>
        </div>

        <!-- Loading boards -->
        <div v-else-if="lbLoading" class="gp-ach-empty">
          <p>{{ $t('game.leaderboards.loading') }}</p>
        </div>

        <!-- Not found -->
        <div v-else-if="lbError || (!lbBoards.length && !lbLoading)" class="gp-ach-empty">
          <svg viewBox="0 0 48 48" fill="none" width="40" height="40">
            <circle cx="24" cy="24" r="22" stroke="rgba(255,255,255,0.1)" stroke-width="2"/>
            <path d="M16 16l16 16M32 16L16 32" stroke="rgba(255,255,255,0.25)" stroke-width="2" stroke-linecap="round"/>
          </svg>
          <p>{{ $t('game.leaderboards.notFound') }}</p>
        </div>

        <template v-else>

          <!-- ─ Entries view (a board is open) ─ -->
          <template v-if="lbSelectedBoard">

            <div class="gp-lb-header">
              <button class="gp-lb-back" @click="closeLeaderboard">
                <svg viewBox="0 0 24 24" fill="none" width="16" height="16">
                  <path d="M15 18l-6-6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
                </svg>
                {{ $t('game.leaderboards.back') }}
              </button>
              <div class="gp-lb-header-info">
                <div class="gp-lb-header-title">{{ lbSelectedBoard.title }}</div>
                <div v-if="lbSelectedBoard.description" class="gp-lb-header-desc">{{ lbSelectedBoard.description }}</div>
              </div>
              <span class="gp-lb-format-badge">{{ lbSelectedBoard.format }}</span>
            </div>

            <!-- User's result -->
            <div v-if="lbUserMap[lbSelectedBoard.id]" class="gp-lb-user-section">
              <p class="gp-lb-section-label">{{ $t('game.leaderboards.yourResult') }}</p>
              <div class="gp-lb-row gp-lb-row--me">
                <span class="gp-lb-rank">#{{ lbUserMap[lbSelectedBoard.id]!.rank }}</span>
                <span class="gp-lb-username">{{ raLoggedUsername }}</span>
                <span class="gp-lb-score">{{ lbUserMap[lbSelectedBoard.id]!.score }}</span>
                <span class="gp-lb-date">{{ formatLbDate(lbUserMap[lbSelectedBoard.id]!.date) }}</span>
              </div>
            </div>

            <!-- Loading entries -->
            <div v-if="lbEntriesLoading" class="gp-ach-empty" style="padding: 40px 0">
              <p>{{ $t('game.leaderboards.loading') }}</p>
            </div>

            <!-- Empty entries -->
            <div v-else-if="!lbEntries.length" class="gp-ach-empty" style="padding: 40px 0">
              <p>{{ $t('game.leaderboards.noEntries') }}</p>
            </div>

            <!-- Entries list -->
            <div v-else class="gp-lb-entries">
              <p class="gp-lb-entries-count">{{ lbEntries.length }} {{ $t('game.leaderboards.entries') }}</p>
              <div
                v-for="entry in lbEntries"
                :key="entry.rank"
                class="gp-lb-row"
                :class="{ 'gp-lb-row--me': entry.user === raLoggedUsername }"
              >
                <span class="gp-lb-rank">#{{ entry.rank }}</span>
                <span class="gp-lb-username">{{ entry.user }}</span>
                <span class="gp-lb-score">{{ entry.score }}</span>
                <span class="gp-lb-date">{{ formatLbDate(entry.date) }}</span>
              </div>
            </div>

          </template>

          <!-- ─ Boards list ─ -->
          <template v-else>
            <div class="gp-lb-boards">
              <button
                v-for="(board, bIdx) in lbBoards"
                :key="board.id"
                :data-lb-idx="bIdx"
                class="gp-lb-board"
                :class="{ 'gp-lb-board--focused': focusedEl === 'content' && lbFocusIdx === bIdx }"
                @click="openLeaderboard(board)"
                @mouseenter="focusedEl = 'content'; lbFocusIdx = bIdx"
              >
                <div class="gp-lb-board-left">
                  <div class="gp-lb-board-title">
                    {{ board.title }}
                    <svg v-if="!board.rankAsc" viewBox="0 0 16 16" fill="currentColor" width="10" height="10" class="gp-lb-board-dir">
                      <path d="M8 12L3 7h10l-5 5z"/>
                    </svg>
                    <svg v-else viewBox="0 0 16 16" fill="currentColor" width="10" height="10" class="gp-lb-board-dir">
                      <path d="M8 4l5 5H3L8 4z"/>
                    </svg>
                  </div>
                  <div v-if="board.description" class="gp-lb-board-desc">{{ board.description }}</div>
                </div>
                <div class="gp-lb-board-right">
                  <span v-if="lbUserMap[board.id]" class="gp-lb-board-rank">#{{ lbUserMap[board.id]!.rank }}</span>
                  <div v-if="board.topUser" class="gp-lb-board-top">
                    <span class="gp-lb-board-top-user">{{ board.topUser }}</span>
                    <span class="gp-lb-board-top-score">{{ board.topScore }}</span>
                  </div>
                  <span class="gp-lb-format-badge">{{ board.format }}</span>
                </div>
              </button>
            </div>
          </template>

        </template>

      </template><!-- /leaderboards tab -->

      <!-- ══ Media tab ══ -->
      <template v-else-if="activeTab === 'media'">

        <div v-if="!hasAnyMedia" class="gp-ach-empty">
          <svg viewBox="0 0 48 48" fill="none" width="40" height="40">
            <rect x="6" y="10" width="36" height="28" rx="3" stroke="rgba(255,255,255,0.15)" stroke-width="2"/>
            <circle cx="17" cy="22" r="4" stroke="rgba(255,255,255,0.22)" stroke-width="1.5"/>
            <path d="M6 34l10-10 7 7 5-5 10 10" stroke="rgba(255,255,255,0.18)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
          <p>{{ $t('game.media.noMedia') }}</p>
          <button class="gp-scrape-btn" style="max-width:200px;margin-top:8px" @click="doScrape">
            <svg viewBox="0 0 24 24" fill="none" width="15" height="15">
              <path d="M21 12a9 9 0 1 1-6.22-8.56" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
            </svg>
            {{ $t('game.scrapeData') }}
          </button>
        </div>

        <template v-else>
          <!-- Videos -->
          <div v-if="mediaVideos.length" class="gp-media-section">
            <p class="gp-media-section-title">{{ $t('game.media.videos') }}</p>
            <div class="gp-media-grid">
              <div
                v-for="(item, i) in mediaVideos"
                :key="i"
                :data-media-idx="i"
                class="gp-media-cell gp-media-cell--video"
                :class="{ 'gp-media-cell--focused': focusedEl === 'content' && mediaFocusIdx === i }"
                @click="openLightbox(i)"
                @mouseenter="focusedEl = 'content'; mediaFocusIdx = i"
              >
                <video
                  v-if="videoBlobUrls[item.url]"
                  :src="videoBlobUrls[item.url]"
                  class="gp-media-preview-video"
                  preload="metadata"
                  muted
                />
                <div v-else class="gp-media-no-video">
                  <svg viewBox="0 0 24 24" fill="none" width="28" height="28">
                    <rect x="2" y="7" width="15" height="10" rx="2" stroke="currentColor" stroke-width="1.5"/>
                    <path d="M17 10l5-3v10l-5-3V10z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
                  </svg>
                  <span>{{ $t('game.media.notDownloaded') }}</span>
                </div>
                <div class="gp-media-play-overlay">
                  <svg viewBox="0 0 24 24" fill="currentColor" width="30" height="30">
                    <path d="M8 5.14v14l11-7-11-7z"/>
                  </svg>
                </div>
              </div>
            </div>
          </div>

          <!-- Screenshots -->
          <div v-if="mediaScreenshots.length" class="gp-media-section">
            <p class="gp-media-section-title">{{ $t('game.media.screenshots') }}</p>
            <div class="gp-media-grid">
              <div
                v-for="(item, i) in mediaScreenshots"
                :key="i"
                :data-media-idx="screenshotOffset + i"
                class="gp-media-cell"
                :class="{ 'gp-media-cell--focused': focusedEl === 'content' && mediaFocusIdx === screenshotOffset + i }"
                @click="openLightbox(screenshotOffset + i)"
                @mouseenter="focusedEl = 'content'; mediaFocusIdx = screenshotOffset + i"
              >
                <img :src="localItemUrl(item.url)" class="gp-media-cell-img" alt="" />
              </div>
            </div>
          </div>

          <!-- Artwork (fanart, mix, marquee…) -->
          <div v-if="mediaArtwork.length" class="gp-media-section">
            <p class="gp-media-section-title">{{ $t('game.media.artwork') }}</p>
            <div class="gp-media-grid">
              <div
                v-for="(item, i) in mediaArtwork"
                :key="i"
                :data-media-idx="artworkOffset + i"
                class="gp-media-cell"
                :class="{ 'gp-media-cell--focused': focusedEl === 'content' && mediaFocusIdx === artworkOffset + i }"
                @click="openLightbox(artworkOffset + i)"
                @mouseenter="focusedEl = 'content'; mediaFocusIdx = artworkOffset + i"
              >
                <img :src="localItemUrl(item.url)" class="gp-media-cell-img" alt="" />
              </div>
            </div>
          </div>

          <!-- Box art -->
          <div v-if="mediaBoxArt.length" class="gp-media-section">
            <p class="gp-media-section-title">{{ $t('game.media.boxArt') }}</p>
            <div class="gp-media-grid">
              <div
                v-for="(item, i) in mediaBoxArt"
                :key="i"
                :data-media-idx="boxArtOffset + i"
                class="gp-media-cell gp-media-cell--portrait"
                :class="{ 'gp-media-cell--focused': focusedEl === 'content' && mediaFocusIdx === boxArtOffset + i }"
                @click="openLightbox(boxArtOffset + i)"
                @mouseenter="focusedEl = 'content'; mediaFocusIdx = boxArtOffset + i"
              >
                <img :src="localItemUrl(item.url)" class="gp-media-cell-img" style="object-fit: contain; background: rgba(0,0,0,0.35);" alt="" />
              </div>
            </div>
          </div>

          <!-- Manuals -->
          <div v-if="mediaManuals.length" class="gp-media-section">
            <p class="gp-media-section-title">{{ $t('game.media.manuals') }}</p>
            <div class="gp-media-grid">
              <div
                v-for="(item, i) in mediaManuals"
                :key="i"
                :data-media-idx="manualOffset + i"
                class="gp-media-cell gp-media-cell--manual"
                :class="{ 'gp-media-cell--focused': focusedEl === 'content' && mediaFocusIdx === manualOffset + i }"
                @click="openLightbox(manualOffset + i)"
                @mouseenter="focusedEl = 'content'; mediaFocusIdx = manualOffset + i"
              >
                <svg viewBox="0 0 24 24" fill="none" width="32" height="32">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                  <polyline points="14 2 14 8 20 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
                <span>{{ $t('game.media.openManual') }}{{ i > 0 ? ` ${i + 1}` : '' }}</span>
              </div>
            </div>
          </div>
        </template>

      </template>

      <!-- ══ Other tabs ══ -->
      <!-- ══ Community tab ══ -->
      <template v-else-if="activeTab === 'community'">

        <!-- Not connected -->
        <div v-if="!isRaLoggedIn" class="gp-ach-empty">
          <svg viewBox="0 0 48 48" fill="none" width="40" height="40">
            <circle cx="24" cy="24" r="22" stroke="rgba(255,255,255,0.15)" stroke-width="2"/>
            <path d="M24 14v12M24 34v1" stroke="rgba(255,255,255,0.3)" stroke-width="2.5" stroke-linecap="round"/>
          </svg>
          <p>{{ $t('game.community.notConnected') }}</p>
        </div>

        <!-- Loading -->
        <div v-else-if="cmLoading" class="gp-ach-empty">
          <p>{{ $t('game.community.loading') }}</p>
        </div>

        <!-- Empty -->
        <div v-else-if="cmError || (!cmComments.length && !cmLoading)" class="gp-ach-empty">
          <svg viewBox="0 0 48 48" fill="none" width="40" height="40">
            <circle cx="24" cy="24" r="22" stroke="rgba(255,255,255,0.1)" stroke-width="2"/>
            <path d="M14 24h20M14 18h20M14 30h12" stroke="rgba(255,255,255,0.22)" stroke-width="2" stroke-linecap="round"/>
          </svg>
          <p>{{ $t('game.community.notFound') }}</p>
        </div>

        <!-- Comment list -->
        <template v-else>
          <p class="gp-cm-count">{{ cmComments.length }} {{ $t('game.community.comments') }}</p>
          <div class="gp-cm-list">
            <div
              v-for="(comment, cIdx) in cmComments"
              :key="cIdx"
              :data-cm-idx="cIdx"
              class="gp-cm-card"
              :class="{ 'gp-cm-card--focused': focusedEl === 'content' && cmFocusIdx === cIdx }"
              @mouseenter="focusedEl = 'content'; cmFocusIdx = cIdx"
            >
              <div class="gp-cm-avatar">{{ comment.user.charAt(0).toUpperCase() }}</div>
              <div class="gp-cm-body">
                <div class="gp-cm-meta">
                  <span class="gp-cm-user">{{ comment.user }}</span>
                  <span class="gp-cm-date">{{ formatCmDate(comment.submitted) }}</span>
                </div>
                <p class="gp-cm-text">{{ comment.text }}</p>
              </div>
            </div>
          </div>
        </template>

      </template><!-- /community tab -->

      <!-- ══ Options tab ══ -->
      <template v-else-if="activeTab === 'option'">

        <!-- Hidden file inputs -->
        <input ref="customCoverInput" type="file" accept="image/*" class="gp-opt-hidden-input" @change="onCoverFilePicked" />
        <input ref="customHeroInput"  type="file" accept="image/*" class="gp-opt-hidden-input" @change="onHeroFilePicked" />

        <!-- Custom cover -->
        <p class="gp-opt-section-label">{{ $t('game.options.artwork') }}</p>

        <div
          :data-opt-idx="0"
          class="gp-opt-item"
          :class="{ 'gp-opt-item--focused': focusedEl === 'content' && optFocusIdx === 0 }"
          @mouseenter="focusedEl = 'content'; optFocusIdx = 0"
          @click="coverPickBtnRef?.click()"
        >
          <div class="gp-opt-thumb-wrap">
            <img v-if="customCoverUrl" :src="customCoverUrl" class="gp-opt-thumb" alt="" />
            <img v-else-if="boxArtUrl" :src="boxArtUrl" class="gp-opt-thumb gp-opt-thumb--default" alt="" />
            <div v-else class="gp-opt-thumb gp-opt-thumb--empty">
              <svg viewBox="0 0 24 24" fill="none" width="18" height="18">
                <rect x="3" y="3" width="18" height="18" rx="2" stroke="currentColor" stroke-width="1.5" opacity=".4"/>
                <path d="m3 16 5-5 4 4 3-3 6 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" opacity=".4"/>
              </svg>
            </div>
            <div v-if="customCoverUrl" class="gp-opt-thumb-badge">
              <svg viewBox="0 0 24 24" fill="none" width="10" height="10"><path d="M5 12l5 5L20 7" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>
            </div>
          </div>
          <div class="gp-opt-info">
            <div class="gp-opt-title">{{ $t('game.options.customCover') }}</div>
            <div class="gp-opt-sub">{{ customCoverUrl ? $t('game.options.customSet') : $t('game.options.coverSub') }}</div>
          </div>
          <div class="gp-opt-actions">
            <button
              ref="coverPickBtnRef"
              class="gp-opt-pick-btn"
              @click.stop="customCoverInput?.click()"
            >
              <svg viewBox="0 0 24 24" fill="none" width="14" height="14">
                <path d="M4 16v1a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-1M12 3v13M8 7l4-4 4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
              {{ $t('game.options.choose') }}
            </button>
            <button
              v-if="customCoverUrl"
              class="gp-opt-reset-btn"
              @click.stop="clearCustomCover"
            >
              <svg viewBox="0 0 24 24" fill="none" width="13" height="13">
                <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
                <path d="M3 3v5h5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
              {{ $t('game.options.reset') }}
            </button>
          </div>
        </div>

        <!-- Custom hero art -->
        <div
          :data-opt-idx="1"
          class="gp-opt-item"
          :class="{ 'gp-opt-item--focused': focusedEl === 'content' && optFocusIdx === 1 }"
          @mouseenter="focusedEl = 'content'; optFocusIdx = 1"
          @click="heroPickBtnRef?.click()"
        >
          <div class="gp-opt-thumb-wrap">
            <img v-if="customHeroUrl" :src="customHeroUrl" class="gp-opt-thumb gp-opt-thumb--wide" alt="" />
            <img v-else-if="pageHeroImg" :src="pageHeroImg" class="gp-opt-thumb gp-opt-thumb--wide gp-opt-thumb--default" alt="" />
            <div v-else class="gp-opt-thumb gp-opt-thumb--wide gp-opt-thumb--empty">
              <svg viewBox="0 0 24 24" fill="none" width="18" height="18">
                <rect x="3" y="3" width="18" height="18" rx="2" stroke="currentColor" stroke-width="1.5" opacity=".4"/>
                <path d="m3 16 5-5 4 4 3-3 6 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" opacity=".4"/>
              </svg>
            </div>
            <div v-if="customHeroUrl" class="gp-opt-thumb-badge">
              <svg viewBox="0 0 24 24" fill="none" width="10" height="10"><path d="M5 12l5 5L20 7" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>
            </div>
          </div>
          <div class="gp-opt-info">
            <div class="gp-opt-title">{{ $t('game.options.customHero') }}</div>
            <div class="gp-opt-sub">{{ customHeroUrl ? $t('game.options.customSet') : $t('game.options.heroSub') }}</div>
          </div>
          <div class="gp-opt-actions">
            <button
              ref="heroPickBtnRef"
              class="gp-opt-pick-btn"
              @click.stop="customHeroInput?.click()"
            >
              <svg viewBox="0 0 24 24" fill="none" width="14" height="14">
                <path d="M4 16v1a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-1M12 3v13M8 7l4-4 4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
              {{ $t('game.options.choose') }}
            </button>
            <button
              v-if="customHeroUrl"
              class="gp-opt-reset-btn"
              @click.stop="clearCustomHero"
            >
              <svg viewBox="0 0 24 24" fill="none" width="13" height="13">
                <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
                <path d="M3 3v5h5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
              {{ $t('game.options.reset') }}
            </button>
          </div>
        </div>

        <!-- Scrape game data -->
        <p class="gp-opt-section-label" style="margin-top: 20px;">{{ $t('game.options.data') }}</p>

        <div
          :data-opt-idx="2"
          class="gp-opt-item gp-opt-item--scrape"
          :class="{ 'gp-opt-item--focused': focusedEl === 'content' && optFocusIdx === 2 }"
          @mouseenter="focusedEl = 'content'; optFocusIdx = 2"
          @click="doScrape"
        >
          <div class="gp-opt-thumb-wrap gp-opt-thumb-wrap--icon">
            <svg viewBox="0 0 24 24" fill="none" width="22" height="22">
              <circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="1.5"/>
              <path d="m21 21-4-4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
            </svg>
          </div>
          <div class="gp-opt-info">
            <div class="gp-opt-title">{{ $t('game.options.scrapeTitle') }}</div>
            <div class="gp-opt-sub">{{ ss.isLoggedIn.value ? $t('game.options.scrapeSub') : $t('game.options.scrapeNoLogin') }}</div>
          </div>
          <button ref="optScrapeRef" class="gp-opt-pick-btn" @click.stop="doScrape">
            <svg viewBox="0 0 24 24" fill="none" width="14" height="14">
              <path d="M5 12h14M12 5l7 7-7 7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
            {{ $t('game.options.run') }}
          </button>
        </div>

      </template><!-- /option tab -->

      <div v-else class="gp-coming-soon">
        <svg viewBox="0 0 48 48" fill="none" width="40" height="40">
          <circle cx="24" cy="24" r="22" stroke="rgba(255,255,255,0.15)" stroke-width="2"/>
          <path d="M24 14v12M24 34v1" stroke="rgba(255,255,255,0.3)" stroke-width="2.5" stroke-linecap="round"/>
        </svg>
        <p>{{ $t('common.comingSoon') }}</p>
      </div>

    </div><!-- /gp-content -->
  </main>

  <!-- ══ Media Lightbox ══ -->
  <Teleport to="body">
    <div v-if="lightboxOpen" class="gp-lightbox" @click.self="closeLightbox">
      <div class="gp-lightbox-inner">
        <template v-if="flatMediaItems[lightboxIdx]?.kind === 'video'">
          <video
            :src="lightboxVideoSrc"
            class="gp-lightbox-media"
            controls
            autoplay
          />
        </template>
        <template v-else-if="flatMediaItems[lightboxIdx]?.kind === 'image'">
          <img :src="lightboxImageSrc" class="gp-lightbox-media" alt="" />
        </template>
        <template v-else-if="flatMediaItems[lightboxIdx]?.kind === 'manual'">
          <!-- Android WebView cannot render PDFs in <object> — show an open button instead -->
          <div v-if="platform.isNative.value" class="gp-lightbox-manual-native">
            <svg viewBox="0 0 24 24" fill="none" width="48" height="48">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" stroke="rgba(255,255,255,0.4)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
              <polyline points="14 2 14 8 20 8" stroke="rgba(255,255,255,0.4)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
            <p style="color:rgba(255,255,255,0.65);font-size:14px;text-align:center;padding:0 24px;">PDF preview is not available in the app. Open it in your browser.</p>
            <button class="gp-scrape-btn" style="max-width:220px" @click="openManualExternal">
              <svg viewBox="0 0 24 24" fill="none" width="15" height="15">
                <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                <polyline points="15 3 21 3 21 9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                <line x1="10" y1="14" x2="21" y2="3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
              </svg>
              Open in Browser
            </button>
          </div>
          <object
            v-else
            :data="lightboxManualSrc"
            type="application/pdf"
            class="gp-lightbox-iframe"
          >
            <p style="color:rgba(255,255,255,0.6);text-align:center;padding:40px 20px;">PDF preview not available on this platform.</p>
          </object>
        </template>
      </div>
      <button class="gp-lightbox-close" @click="closeLightbox">
        <svg viewBox="0 0 24 24" fill="none" width="20" height="20">
          <path d="M18 6L6 18M6 6l12 12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
        </svg>
      </button>
      <button v-if="lightboxIdx > 0" class="gp-lightbox-prev" @click="lightboxPrev">
        <svg viewBox="0 0 24 24" fill="none" width="20" height="20">
          <path d="M15 18l-6-6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
        </svg>
      </button>
      <button v-if="lightboxIdx < flatMediaItems.length - 1" class="gp-lightbox-next" @click="lightboxNext">
        <svg viewBox="0 0 24 24" fill="none" width="20" height="20">
          <path d="M9 18l6-6-6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
        </svg>
      </button>
    </div>
  </Teleport>

  <!-- ══ Launch modal ══ -->
  <Teleport to="body">
    <div v-if="launchModal" class="launch-overlay" @click.self="launchModal?.phase === 'error' && dismissLaunchModal()">
      <div class="launch-card">
        <div v-if="launchModal.phase !== 'error'" class="launch-spinner" />
        <svg v-else viewBox="0 0 24 24" fill="none" width="32" height="32" class="launch-error-icon">
          <circle cx="12" cy="12" r="10" stroke="rgba(255,80,80,0.9)" stroke-width="2"/>
          <path d="M8 8l8 8M16 8l-8 8" stroke="rgba(255,80,80,0.9)" stroke-width="2" stroke-linecap="round"/>
        </svg>

        <h2 class="launch-title">
          {{ launchModal.phase === 'error' ? $t('common.error') : $t('game.startingGame') }}
        </h2>

        <p class="launch-subtitle">
          <template v-if="launchModal.phase === 'preparing'">{{ $t('game.launchPreparing') }}</template>
          <template v-else-if="launchModal.phase === 'downloading'">{{ $t('game.launchDownloading') }}</template>
          <template v-else-if="launchModal.phase === 'loading-rom'">{{ $t('game.launchLoadingRom') }}</template>
          <template v-else-if="launchModal.phase === 'loading-rom-drive'">{{ $t('game.launchLoadingRomDrive') }}</template>
          <template v-else-if="launchModal.phase === 'error'">{{ launchModal.errorMsg }}</template>
        </p>

        <div v-if="launchModal.phase === 'downloading' || launchModal.phase === 'loading-rom-drive'" class="launch-progress">
          <div class="launch-progress-track">
            <div class="launch-progress-bar" :style="{ width: `${launchModal.progress ?? 0}%` }" />
          </div>
          <span class="launch-progress-pct">{{ launchModal.progress ?? 0 }}%</span>
        </div>

        <button v-if="launchModal.phase === 'error'" class="launch-dismiss" @click="dismissLaunchModal">
          {{ $t('common.close') }}
        </button>
      </div>
    </div>
  </Teleport>
</template>
