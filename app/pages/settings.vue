<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useInputManager } from '~/composables/useInputManager'
import { useBottomBar }   from '~/composables/useBottomBar'
import HintGlyph from '~/components/HintGlyph.vue'
import { usePlatform } from '~/composables/usePlatform'
import { useScreenscraper, loginScreenscraper, logoutScreenscraper } from '~/composables/useScreenscraper'
import { useRetroAchievements, loginRa, logoutRa, connectRaApiKey, disconnectRaApiKey } from '~/composables/useRetroAchievements'
import { useUserSettings } from '~/composables/useUserSettings'
import { pickFolder } from '~/composables/useFilePicker'
import { SS_REGIONS, useGameScraper } from '~/composables/useGameScraper'
import { useRomScanner, listRomsForSystem } from '~/composables/useRomScanner'
import { useAppToast } from '~/composables/useAppToast'
import {
  type SystemEmulators,
  loadAllSystemEmulators,
  getSelectedEmulatorId,
  setSelectedEmulatorId,
  resolveEmulator,
  getEmulatorExecutablePath,
  setEmulatorExecutablePath,
} from '~/composables/useEmulatorSettings'
import { pickExecutable } from '~/composables/useFilePicker'
import { useEmulatorJs } from '~/composables/useEmulatorJs'
import { useGoogleDrive, type GDriveFolder } from '~/composables/useGoogleDrive'

const { t } = useI18n()

const router = useRouter()
const route  = useRoute()
const input  = useInputManager()

// ── Sidebar nav ──────────────────────────────────────────────────────────────
const NAV_ITEMS = [
  { id: 'general'   },
  { id: 'library'   },
  { id: 'accounts'  },
  { id: 'emulators' },
  { id: 'help'      },
] as const
type NavId = typeof NAV_ITEMS[number]['id']

const activeNav         = ref<NavId>('general')
const sidebarFocusIdx   = ref(0)
const focusZone         = ref<'sidebar' | 'content'>('sidebar')
const showMobileContent = ref(false)

// ── Bottom bar hints ──────────────────────────────────────────────────────────
const bar = useBottomBar()
bar.setNavMenu(true)
bar.setHints([{ action: 'confirm', label: t('hints.select'), side: 'right' }])
watch(focusZone, (zone) => {
  bar.setHintsLive(
    zone === 'sidebar'
      ? [{ action: 'confirm', label: t('hints.select'), side: 'right' }]
      : [
          { action: 'confirm', label: t('hints.select'), side: 'right' },
          { action: 'cancel',  label: t('hints.back'),   side: 'left'  },
        ]
  )
})

function selectNavItem(id: NavId, idx: number, enterContent = false) {
  activeNav.value       = id
  sidebarFocusIdx.value = idx
  if (enterContent) {
    showMobileContent.value = true
    focusZone.value         = 'content'
  }
}

function goBackMobile() {
  showMobileContent.value = false
  focusZone.value         = 'sidebar'
}

// ── Library sub-tabs ─────────────────────────────────────────────────────────
const LIBRARY_TABS = [
  { id: 'games'    },
  { id: 'consoles' },
  { id: 'scanning' },
] as const
type LibTabId = typeof LIBRARY_TABS[number]['id']
const activeLibTab = ref<LibTabId>('games')

function prevLibTab() {
  const idx = LIBRARY_TABS.findIndex(t => t.id === activeLibTab.value)
  const prev = LIBRARY_TABS[idx - 1]
  if (prev) activeLibTab.value = prev.id
}
function nextLibTab() {
  const idx = LIBRARY_TABS.findIndex(t => t.id === activeLibTab.value)
  const next = LIBRARY_TABS[idx + 1]
  if (next) activeLibTab.value = next.id
}

// ── Settings state (placeholder) ─────────────────────────────────────────────
const viewMode            = ref<'grid' | 'list'>('grid')
const dynamicTheming      = ref(true)
const showBetweenOptions  = ref(false)
const showDiscCount       = ref(true)
const showLogo            = ref(true)
const autoShowSidebar     = ref(false)
const playVideoPreview    = ref(true)
const showRecommendations = ref(true)
const hideNoMetadata      = ref(true)
const hideNoCover         = ref(true)
const downloadManuals     = computed({
  get: () => userSettings.downloadManuals.value,
  set: (v: boolean) => userSettings.setDownloadManuals(v),
})
const downloadVideos = computed({
  get: () => userSettings.downloadVideos.value,
  set: (v: boolean) => userSettings.setDownloadVideos(v),
})
const basicDataOnly = computed({
  get: () => userSettings.basicDataOnly.value,
  set: (v: boolean) => userSettings.setBasicDataOnly(v),
})

// ── Platform ─────────────────────────────────────────────────────────────────
const platform = usePlatform()

// ── User settings: artwork folder ────────────────────────────────────────────
const userSettings       = useUserSettings()
const artworkFolderName  = computed(() => userSettings.artworkFolder.value?.name ?? '')
const romsFolderName     = computed(() => userSettings.romsFolder.value?.name  ?? '')
const biosFolderName     = computed(() => userSettings.biosFolder.value?.name  ?? '')
const pickingFolder      = ref(false)

// ── Google Drive ──────────────────────────────────────────────────────────────
const gdrive              = useGoogleDrive()
const driveFolderList     = ref<GDriveFolder[]>([])
const driveFolderLoading  = ref(false)
const showDriveFolderList = ref(false)

async function openDriveFolderPicker() {
  showDriveFolderList.value = true
  driveFolderLoading.value  = true
  try {
    driveFolderList.value = await gdrive.listFolders()
  } catch (e) {
    console.error('[Settings Drive folder picker]', e)
  } finally {
    driveFolderLoading.value = false
  }
}

function pickDriveFolder(folder: GDriveFolder) {
  gdrive.selectFolder(folder)
  showDriveFolderList.value = false
}

async function onPickArtworkFolder() {
  pickingFolder.value = true
  try {
    const folder = await pickFolder()
    if (folder) userSettings.setArtworkFolder(folder)
  } finally {
    pickingFolder.value = false
  }
}

function clearArtworkFolder() {
  userSettings.setArtworkFolder(null)
}

async function onPickRomsFolder() {
  pickingFolder.value = true
  try {
    const folder = await pickFolder()
    if (folder) userSettings.setRomsFolder(folder)
  } finally {
    pickingFolder.value = false
  }
}
function clearRomsFolder() { userSettings.setRomsFolder(null) }

async function onPickBiosFolder() {
  pickingFolder.value = true
  try {
    const folder = await pickFolder()
    if (folder) userSettings.setBiosFolder(folder)
  } finally {
    pickingFolder.value = false
  }
}
function clearBiosFolder() { userSettings.setBiosFolder(null) }

// ── Emulators ──────────────────────────────────────────────────────────────

const emuSystems    = ref<SystemEmulators[]>([])
const emuLoading    = ref(false)
const emuLoaded     = ref(false)
const emuSelectedIds = ref<Record<string, string>>({})

async function loadEmulators() {
  if (emuLoaded.value || emuLoading.value) return
  emuLoading.value = true
  try {
    const platformKey = platform.platform.value === 'web' ? 'android' : platform.platform.value
    const systems = await loadAllSystemEmulators(platformKey)
    emuSystems.value = systems
    // Initialise selection: saved → default → first
    const initial: Record<string, string> = {}
    for (const sys of systems) {
      const saved   = getSelectedEmulatorId(sys.systemId)
      const resolved = resolveEmulator(sys.emulators, saved)
      if (resolved) initial[sys.systemId] = resolved.uniqueId
    }
    emuSelectedIds.value = initial
    emuLoaded.value = true
  } finally {
    emuLoading.value = false
  }
}

function currentEmulator(systemId: string): string {
  const sys = emuSystems.value.find(s => s.systemId === systemId)
  if (!sys) return ''
  const id = emuSelectedIds.value[systemId]
  return sys.emulators.find(e => e.uniqueId === id)?.name ?? sys.emulators[0]?.name ?? ''
}

function isCurrentEmuRaCompatible(systemId: string): boolean {
  const sys = emuSystems.value.find(s => s.systemId === systemId)
  if (!sys) return false
  const id = emuSelectedIds.value[systemId]
  return sys.emulators.find(e => e.uniqueId === id)?.isRaCompatible ?? false
}

function prevEmulator(sys: SystemEmulators) {
  const current = emuSelectedIds.value[sys.systemId]
  const idx = sys.emulators.findIndex(e => e.uniqueId === current)
  const prev = idx <= 0 ? sys.emulators.length - 1 : idx - 1
  const newId = sys.emulators[prev]!.uniqueId
  emuSelectedIds.value = { ...emuSelectedIds.value, [sys.systemId]: newId }
  setSelectedEmulatorId(sys.systemId, newId)
}

function nextEmulator(sys: SystemEmulators) {
  const current = emuSelectedIds.value[sys.systemId]
  const idx = sys.emulators.findIndex(e => e.uniqueId === current)
  const next = (idx + 1) % sys.emulators.length
  const newId = sys.emulators[next]!.uniqueId
  emuSelectedIds.value = { ...emuSelectedIds.value, [sys.systemId]: newId }
  setSelectedEmulatorId(sys.systemId, newId)
}

watch(activeNav, (nav) => {
  if (nav === 'emulators') void loadEmulators()
})

// ── Emulator executable paths (Tauri desktop only) ───────────────────────

/** uniqueId → stored absolute path (empty string = not set) */
const emuExePaths = ref<Record<string, string>>({})

/** Returns the stored exe path for the currently selected emulator of a system. */
function currentExePath(systemId: string): string {
  const id = emuSelectedIds.value[systemId]
  if (!id) return ''
  return emuExePaths.value[id] ?? ''
}

/** True when the current emulator for a system is NOT EmulatorJS (needs a real binary). */
function currentEmuIsNative(systemId: string): boolean {
  const sys = emuSystems.value.find(s => s.systemId === systemId)
  if (!sys) return false
  const id  = emuSelectedIds.value[systemId]
  const emu = sys.emulators.find(e => e.uniqueId === id)
  return !!emu && !emu.isEmulatorJs
}

/** Returns just the file/app name from a path for compact display. */
function exeDisplayName(path: string): string {
  if (!path) return ''
  return path.replace(/\\/g, '/').split('/').filter(Boolean).pop() ?? path
}

async function browseExecutable(systemId: string) {
  const id = emuSelectedIds.value[systemId]
  if (!id) return
  const picked = await pickExecutable()
  if (!picked) return
  setEmulatorExecutablePath(id, picked)
  emuExePaths.value = { ...emuExePaths.value, [id]: picked }
}

function clearExecutable(systemId: string) {
  const id = emuSelectedIds.value[systemId]
  if (!id) return
  setEmulatorExecutablePath(id, null)
  const copy = { ...emuExePaths.value }
  delete copy[id]
  emuExePaths.value = copy
}

// Reload stored paths whenever the emulator selection changes or systems load.
watch([emuSelectedIds, emuSystems], () => {
  const paths: Record<string, string> = {}
  for (const sys of emuSystems.value) {
    const id = emuSelectedIds.value[sys.systemId]
    if (!id) continue
    const stored = getEmulatorExecutablePath(id)
    if (stored) paths[id] = stored
  }
  emuExePaths.value = paths
}, { immediate: true })



// ── EmulatorJS cores ─────────────────────────────────────────────────────
const ejs = useEmulatorJs()

/** Returns the EmulatorJS info for the currently selected emulator of a
 *  system, or null if the user has picked a different (native) emulator. */
function currentEjs(systemId: string): { core: string } | null {
  const sys = emuSystems.value.find(s => s.systemId === systemId)
  if (!sys) return null
  const id = emuSelectedIds.value[systemId]
  const emu = sys.emulators.find(e => e.uniqueId === id)
  if (emu?.isEmulatorJs && emu.ejsCore) return { core: emu.ejsCore }
  return null
}

function isCoreReady(core: string): boolean {
  return ejs.cachedCores.value[core] === true
}

async function downloadCoreFor(systemId: string) {
  const info = currentEjs(systemId)
  if (!info) return
  await ejs.ensureCore(info.core)
}

// Refresh cache status whenever the loaded systems list changes.
watch(emuSystems, async (systems) => {
  const cores = new Set<string>()
  for (const sys of systems)
    for (const e of sys.emulators)
      if (e.isEmulatorJs && e.ejsCore) cores.add(e.ejsCore)
  await ejs.refreshCacheStatus([...cores])
})

/**
 * Flat ordered list of focusable rows in the emulators panel.
 * Each system contributes 1 row (picker) + optionally 1 row (EJS download)
 * when EmulatorJS is currently selected for that system.
 */
interface EmuFocusEntry { systemId: string; rowType: 'picker' | 'download' | 'exe' }
const emuFocusMap = computed((): EmuFocusEntry[] => {
  if (activeNav.value !== 'emulators') return []
  const entries: EmuFocusEntry[] = []
  for (const sys of emuSystems.value) {
    entries.push({ systemId: sys.systemId, rowType: 'picker' })
    if (currentEjs(sys.systemId)) entries.push({ systemId: sys.systemId, rowType: 'download' })
    if (platform.isTauri.value && currentEmuIsNative(sys.systemId))
      entries.push({ systemId: sys.systemId, rowType: 'exe' })
  }
  return entries
})

/** Lookup maps: systemId → contentFocusIdx for picker, download, and exe rows. */
const emuRowIdx = computed(() => {
  const picker: Record<string, number> = {}
  const download: Record<string, number> = {}
  const exe: Record<string, number> = {}
  emuFocusMap.value.forEach((entry, i) => {
    if (entry.rowType === 'picker')   picker[entry.systemId]   = i
    else if (entry.rowType === 'download') download[entry.systemId] = i
    else                               exe[entry.systemId]     = i
  })
  return { picker, download, exe }
})

// ── General: Region preference ─────────────────────────────────────────────

const currentRegionCode  = computed(() => userSettings.scraperRegion.value)
const currentRegionLabel = computed(() => {
  const r = SS_REGIONS.find(r => r.code === currentRegionCode.value)
  return r?.label ?? currentRegionCode.value
})
const regionFocusIdx = computed(() => {
  let idx = showFullscreenToggle.value ? 1 : 0
  idx += romsFolderName.value ? 2 : 1   // ROMs folder items
  idx += biosFolderName.value ? 2 : 1   // BIOS folder items
  idx += 1                               // Rescan button
  return idx
})

const toast = useAppToast()
async function forceRescan() {
  if (romScanner.isScanning.value) return

  // Show the path being scanned so the user can verify it looks correct
  const romsPath = userSettings.romsFolder.value
  const pathLabel = romsPath?.path
    ? romsPath.path.split(/[/\\]/).slice(-2).join('/')
    : romsPath?.name ?? '(nenhuma pasta configurada)'
  toast.show('Escaneando biblioteca…', pathLabel, 0)

  const stopWatch = watch(
    [romScanner.isScanning, romScanner.message, romScanner.progress, romScanner.done],
    () => {
      if (romScanner.isScanning.value) {
        toast.update(romScanner.message.value, romScanner.progress.value ?? undefined)
      } else if (romScanner.done.value) {
        const total   = romScanner.results.value.reduce((a, r) => a + r.romCount, 0)
        const systems = romScanner.results.value.length
        stopWatch()
        if (systems > 0) {
          toast.complete(
            `${total} jogo${total !== 1 ? 's' : ''} encontrado${total !== 1 ? 's' : ''}`,
            `${systems} sistema${systems !== 1 ? 's' : ''} detectado${systems !== 1 ? 's' : ''}`,
          )
        } else {
          toast.complete('Scan completo', 'Nenhum jogo encontrado na pasta configurada')
        }
      }
    },
    { immediate: false },
  )

  await romScanner.scan()
}
function prevRegion() {
  const idx = SS_REGIONS.findIndex(r => r.code === currentRegionCode.value)
  const prev = idx <= 0 ? SS_REGIONS.length - 1 : idx - 1
  userSettings.setScraperRegion(SS_REGIONS[prev]!.code)
}
function nextRegion() {
  const idx = SS_REGIONS.findIndex(r => r.code === currentRegionCode.value)
  const next = (idx + 1) % SS_REGIONS.length
  userSettings.setScraperRegion(SS_REGIONS[next]!.code)
}

// ── General: Fullscreen & Close ─────────────────────────────────────────────
const fullscreenOnStartup  = ref(
  typeof localStorage !== 'undefined'
    ? localStorage.getItem('etern:fullscreen') !== 'false'
    : true
)
const showFullscreenToggle = computed(() => !platform.isNative.value)
const showCloseButton      = computed(() => platform.platform.value !== 'ios')

async function applyFullscreen(enable: boolean) {
  if (platform.isTauri.value) {
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window')
      await getCurrentWindow().setFullscreen(enable)
    } catch {}
  } else if (platform.isWeb.value) {
    if (enable && !document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {})
    } else if (!enable && document.fullscreenElement) {
      document.exitFullscreen().catch(() => {})
    }
  }
}

watch(fullscreenOnStartup, (val) => {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('etern:fullscreen', String(val))
  }
  void applyFullscreen(val)
})

async function closeApp() {
  if (platform.isTauri.value) {
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window')
      await getCurrentWindow().close()
    } catch { window.close() }
  } else {
    window.close()
  }
}

// ── Accounts: Screenscraper ──────────────────────────────────────────────────
const ss              = useScreenscraper()
const ssUsernameInput = ref('')
const ssPasswordInput = ref('')
const ssShowPassword  = ref(false)
const ssLoading       = ref(false)
const ssError         = ref('')

async function doSsLogin() {
  if (!ssUsernameInput.value.trim() || !ssPasswordInput.value.trim()) return
  ssLoading.value = true
  ssError.value   = ''
  const result = await loginScreenscraper(ssUsernameInput.value.trim(), ssPasswordInput.value.trim())
  ssLoading.value = false
  if (result.success) {
    ssUsernameInput.value = ''
    ssPasswordInput.value = ''
  } else {
    ssError.value = result.error ?? t('settings.accounts.loginError')
  }
}

function doSsLogout() {
  logoutScreenscraper()
  ssError.value = ''
}

// ── Accounts: RetroAchievements ──────────────────────────────────────────────
const ra              = useRetroAchievements()
const raUsernameInput = ref('')
const raLoading       = ref(false)
const raError         = ref('')
const raApiKeyInput   = ref(ra.raStoredApiKey.value || '')
const raApiLoading    = ref(false)
const raApiError      = ref('')

async function doRaLogin() {
  if (!raUsernameInput.value.trim()) return
  raLoading.value = true
  raError.value   = ''
  const result = await loginRa(raUsernameInput.value.trim())
  raLoading.value = false
  if (result.success) {
    raUsernameInput.value = ''
  } else {
    raError.value = result.error ?? t('settings.accounts.loginError')
  }
}

function doRaLogout() {
  logoutRa()
  raError.value = ''
}

async function doRaConnect() {
  if (!raApiKeyInput.value.trim()) return
  raApiLoading.value = true
  raApiError.value   = ''
  const result = await connectRaApiKey(raApiKeyInput.value.trim())
  raApiLoading.value = false
  if (!result.success) raApiError.value = result.error ?? t('settings.accounts.apiKeyConnectError')
}

function doRaDisconnect() {
  disconnectRaApiKey()
  raApiKeyInput.value = ''
  raApiError.value    = ''
}

// ── Library: batch scraping ──────────────────────────────────────────────────
const romScanner       = useRomScanner()
const scraper          = useGameScraper()
const selectedSystems  = ref<Set<string>>(new Set())
const batchScraping    = ref(false)
const batchCancelled   = ref(false)
const batchCurrentGame = ref('')
const batchProgress    = ref({ current: 0, total: 0 })
const batchStats       = ref({ successes: 0, failed: 0, skipped: 0 })
const batchDone           = ref(false)
const rescrapeExisting    = ref(false)
const systemsAccordionOpen = ref(false)
const selectedCount       = computed(() => selectedSystems.value.size)

watch(romScanner.results, (results) => {
  if (results.length > 0 && selectedSystems.value.size === 0) {
    selectedSystems.value = new Set(results.map(r => r.systemId))
  }
}, { immediate: true })

function toggleSystemSelection(systemId: string) {
  const s = new Set(selectedSystems.value)
  s.has(systemId) ? s.delete(systemId) : s.add(systemId)
  selectedSystems.value = s
}

async function startBatchScrape() {
  if (batchScraping.value) return
  const systems = romScanner.results.value.filter(r => selectedSystems.value.has(r.systemId))
  if (!systems.length) return

  batchScraping.value    = true
  batchCancelled.value   = false
  batchDone.value        = false
  batchStats.value       = { successes: 0, failed: 0, skipped: 0 }
  batchProgress.value    = { current: 0, total: 0 }
  batchCurrentGame.value = ''

  // Build full ROM queue (enumerate filesystem per system)
  const queue: Array<{ systemId: string; romName: string }> = []
  for (const sys of systems) {
    if (batchCancelled.value) break
    const roms = await listRomsForSystem(sys.systemId)
    queue.push(...roms.map(rom => ({ systemId: sys.systemId, romName: rom })))
  }
  batchProgress.value = { current: 0, total: queue.length }

  for (const item of queue) {
    if (batchCancelled.value) break
    batchCurrentGame.value = item.romName.replace(/\.[^.]+$/, '')
    try {
      if (!rescrapeExisting.value && scraper.getCached(item.systemId, item.romName)) {
        batchStats.value = { ...batchStats.value, skipped: batchStats.value.skipped + 1 }
      } else {
        const result = await scraper.scrapeGame(item.systemId, item.romName, rescrapeExisting.value)
        batchStats.value = result
          ? { ...batchStats.value, successes: batchStats.value.successes + 1 }
          : { ...batchStats.value, failed: batchStats.value.failed + 1 }
      }
    } catch {
      batchStats.value = { ...batchStats.value, failed: batchStats.value.failed + 1 }
    }
    batchProgress.value = { ...batchProgress.value, current: batchProgress.value.current + 1 }
  }

  batchScraping.value = false
  batchDone.value     = !batchCancelled.value
}

function cancelBatchScrape() {
  batchCancelled.value = true
}

// Focus index helpers for the scraping sub-tab
const artworkFolderItemCount  = computed(() => artworkFolderName.value ? 2 : 1)
const scrapeSystemsHeaderIdx  = computed(() => artworkFolderItemCount.value)          // accordion toggle
const scrapeSystemsBodyOffset = computed(() => artworkFolderItemCount.value + 1)       // first system row
const scrapeRescrapeIdx       = computed(() => scrapeSystemsBodyOffset.value + (systemsAccordionOpen.value ? romScanner.results.value.length : 0))
const scrapeStartIdx          = computed(() => scrapeRescrapeIdx.value + 1)
const scrapeCancelIdx         = computed(() => artworkFolderItemCount.value)
const scrapeLoginBtnIdx       = computed(() => artworkFolderItemCount.value)

// ── Help accordions ─────────────────────────────────────────────────────
const HELP_TOPICS = [  'retroachievements',
  'emulators',
  'roms',
  'folders',
  'platforms',
  'gettingHelp',
] as const
const openAccordions = ref<Set<number>>(new Set())
function toggleAccordion(idx: number) {
  const s = new Set(openAccordions.value)
  s.has(idx) ? s.delete(idx) : s.add(idx)
  openAccordions.value = s
}

// ── Content focus ───────────────────────────────────────────────────────────────
const contentFocusIdx = ref(0)
watch([activeNav, activeLibTab], () => { contentFocusIdx.value = 0 })
// When scraping starts, ensure focus lands on the cancel button
watch(batchScraping, (v) => {
  if (v) nextTick(() => { contentFocusIdx.value = artworkFolderItemCount.value })
})

const panelScrollRef = ref<HTMLElement | null>(null)
watch(contentFocusIdx, () => {
  nextTick(() => {
    panelScrollRef.value?.querySelector('.st-item--focused, .nav-focused')
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  })
})

// ── Scroll-to-shrink header ────────────────────────────────────────────
const headerScrolled = ref(false)
function onPanelScroll() {
  headerScrolled.value = (panelScrollRef.value?.scrollTop ?? 0) > 40
}
watch(panelScrollRef, (newEl, oldEl) => {
  if (oldEl) oldEl.removeEventListener('scroll', onPanelScroll)
  headerScrolled.value = false
  if (newEl) newEl.addEventListener('scroll', onPanelScroll, { passive: true })
})
watch(activeNav, () => { headerScrolled.value = false })

// Focus offset helpers for accounts panel
const ssFocusCount    = computed(() => ss.isLoggedIn.value   ? 1 : 2)
const raFocusOffset   = computed(() => ssFocusCount.value)
// API key item is always last in RA section (after login/logout items)
const raApiFocusIdx   = computed(() => raFocusOffset.value + (ra.isRaLoggedIn.value ? 1 : 2))

const contentItems = computed((): Array<{ activate: () => void; disabled?: boolean }> => {
  if (activeNav.value === 'general') {
    const items: Array<{ activate: () => void; disabled?: boolean }> = []
    if (showFullscreenToggle.value) {
      items.push({ activate: () => { fullscreenOnStartup.value = !fullscreenOnStartup.value } })
    }
    // ROMs folder
    if (romsFolderName.value) {
      items.push({ activate: () => clearRomsFolder() })
      items.push({ activate: () => { void onPickRomsFolder() }, disabled: pickingFolder.value })
    } else {
      items.push({ activate: () => { void onPickRomsFolder() }, disabled: pickingFolder.value })
    }
    // BIOS folder
    if (biosFolderName.value) {
      items.push({ activate: () => clearBiosFolder() })
      items.push({ activate: () => { void onPickBiosFolder() }, disabled: pickingFolder.value })
    } else {
      items.push({ activate: () => { void onPickBiosFolder() }, disabled: pickingFolder.value })
    }
    // Rescan library
    items.push({ activate: () => { void forceRescan() }, disabled: romScanner.isScanning.value })
    // Region selector — always present; Enter/Confirm advances to next region
    items.push({ activate: () => { nextRegion() } })
    // System/Close — always last
    if (showCloseButton.value) {
      items.push({ activate: () => { void closeApp() } })
    }
    return items
  }
  if (activeNav.value === 'accounts') {
    const items: Array<{ activate: () => void }> = []
    if (ss.isLoggedIn.value) {
      items.push({ activate: () => doSsLogout() })
    } else {
      items.push({ activate: () => window.open('https://www.screenscraper.fr/membreinscription.php', '_blank', 'noopener,noreferrer') })
      items.push({ activate: () => { void doSsLogin() } })
    }
    if (ra.isRaLoggedIn.value) {
      items.push({ activate: () => doRaLogout() })
    } else {
      items.push({ activate: () => window.open('https://retroachievements.org/createaccount.php', '_blank', 'noopener,noreferrer') })
      items.push({ activate: () => { void doRaLogin() } })
    }
    // API key connect/disconnect is always present in RA section
    items.push(
      ra.isRaApiConnected.value
        ? { activate: () => doRaDisconnect() }
        : { activate: () => { void doRaConnect() } }
    )
    return items
  }
  if (activeNav.value === 'help') {
    return HELP_TOPICS.map((_, idx) => ({ activate: () => toggleAccordion(idx) }))
  }
  if (activeNav.value === 'library' && activeLibTab.value === 'games') {
    return [
      { activate: () => { downloadManuals.value = !downloadManuals.value } },
      { activate: () => { downloadVideos.value  = !downloadVideos.value  } },
      { activate: () => { basicDataOnly.value   = !basicDataOnly.value   } },
    ]
  }
  if (activeNav.value === 'library' && activeLibTab.value === 'scanning') {
    const items: Array<{ activate: () => void }> = []
    // Artwork folder
    if (artworkFolderName.value) {
      items.push({ activate: () => clearArtworkFolder() })
      items.push({ activate: () => { void onPickArtworkFolder() } })
    } else {
      items.push({ activate: () => { void onPickArtworkFolder() } })
    }
    // Scraping section
    if (ss.isLoggedIn.value) {
      if (batchScraping.value) {
        items.push({ activate: () => cancelBatchScrape() })
      } else if (romScanner.results.value.length > 0) {
        // Systems accordion header (Enter = toggle, ← = None, → = All)
        items.push({ activate: () => { systemsAccordionOpen.value = !systemsAccordionOpen.value } })
        if (systemsAccordionOpen.value) {
          for (const sys of romScanner.results.value) {
            items.push({ activate: () => toggleSystemSelection(sys.systemId) })
          }
        }
        items.push({ activate: () => { rescrapeExisting.value = !rescrapeExisting.value } })
        items.push({ activate: () => { if (selectedCount.value > 0) void startBatchScrape() } })
      }
    } else {
      items.push({ activate: () => selectNavItem('accounts', 2, true) })
    }
    return items
  }
  if (activeNav.value === 'emulators') {
    return emuFocusMap.value.map(entry => {
      const sys = emuSystems.value.find(s => s.systemId === entry.systemId)!
      if (entry.rowType === 'picker') return { activate: () => nextEmulator(sys) }
      // download/remove row
      const ejsInfo = currentEjs(entry.systemId)
      return {
        activate: () => {
          if (ejsInfo && isCoreReady(ejsInfo.core)) void ejs.removeCore(ejsInfo.core)
          else void downloadCoreFor(entry.systemId)
        },
      }
    })
  }
  return []
})
// ── Keyboard navigation ───────────────────────────────────────────────────────
function onKey(e: KeyboardEvent) {
  if ((e.target as HTMLElement)?.tagName === 'INPUT') return

  if (focusZone.value === 'sidebar') {
    switch (e.code) {
      case 'ArrowUp': {
        e.preventDefault()
        const newIdx = Math.max(0, sidebarFocusIdx.value - 1)
        const nav = NAV_ITEMS[newIdx]
        if (nav) selectNavItem(nav.id, newIdx)
        break
      }
      case 'ArrowDown': {
        e.preventDefault()
        const newIdx = Math.min(NAV_ITEMS.length - 1, sidebarFocusIdx.value + 1)
        const nav = NAV_ITEMS[newIdx]
        if (nav) selectNavItem(nav.id, newIdx)
        break
      }
      case 'Enter':
      case 'ArrowRight': {
        e.preventDefault()
        showMobileContent.value = true
        focusZone.value = 'content'
        break
      }
      case 'Escape':
        e.preventDefault()
        void router.back()
        break
    }
  } else {
    switch (e.code) {
      case 'Escape':
        e.preventDefault()
        goBackMobile()
        break
      case 'ArrowUp': {
        e.preventDefault()
        const items = contentItems.value
        let idx = contentFocusIdx.value - 1
        while (idx >= 0 && items[idx]?.disabled) idx--
        if (idx >= 0) contentFocusIdx.value = idx
        break
      }
      case 'ArrowDown': {
        e.preventDefault()
        const items = contentItems.value
        let idx = contentFocusIdx.value + 1
        while (idx < items.length && items[idx]?.disabled) idx++
        if (idx < items.length) contentFocusIdx.value = idx
        break
      }
      case 'Enter':
      case 'Space': {
        e.preventDefault()
        contentItems.value[contentFocusIdx.value]?.activate()
        break
      }
      case 'ArrowLeft': {
        e.preventDefault()
        if (activeNav.value === 'general' && contentFocusIdx.value === regionFocusIdx.value) {
          prevRegion()
        } else if (activeNav.value === 'emulators') {
          const entry = emuFocusMap.value[contentFocusIdx.value]
          if (entry?.rowType === 'picker') {
            const sys = emuSystems.value.find(s => s.systemId === entry.systemId)
            if (sys) prevEmulator(sys)
          }
        } else if (activeNav.value === 'library' && activeLibTab.value === 'scanning' && contentFocusIdx.value === scrapeSystemsHeaderIdx.value) {
          selectedSystems.value = new Set()
        }
        break
      }
      case 'ArrowRight': {
        e.preventDefault()
        if (activeNav.value === 'general' && contentFocusIdx.value === regionFocusIdx.value) {
          nextRegion()
        } else if (activeNav.value === 'emulators') {
          const entry = emuFocusMap.value[contentFocusIdx.value]
          if (entry?.rowType === 'picker') {
            const sys = emuSystems.value.find(s => s.systemId === entry.systemId)
            if (sys) nextEmulator(sys)
          }
        } else if (activeNav.value === 'library' && activeLibTab.value === 'scanning' && contentFocusIdx.value === scrapeSystemsHeaderIdx.value) {
          selectedSystems.value = new Set(romScanner.results.value.map(r => r.systemId))
        }
        break
      }
      case 'KeyQ':
        e.preventDefault()
        if (activeNav.value === 'library') prevLibTab()
        break
      case 'KeyE':
        e.preventDefault()
        if (activeNav.value === 'library') nextLibTab()
        break
    }
  }
}

// ── Gamepad ───────────────────────────────────────────────────────────────────
const _prevBtns = ref<Set<number>>(new Set())
watch(input.pressedButtons, (buttons) => {
  const newPresses = [...buttons].filter(b => !_prevBtns.value.has(b))
  _prevBtns.value = new Set(buttons)

  for (const btn of newPresses) {
    if (focusZone.value === 'sidebar') {
      if (btn === 12) {
        const newIdx = Math.max(0, sidebarFocusIdx.value - 1)
        const nav = NAV_ITEMS[newIdx]
        if (nav) selectNavItem(nav.id, newIdx)
        break
      }
      if (btn === 13) {
        const newIdx = Math.min(NAV_ITEMS.length - 1, sidebarFocusIdx.value + 1)
        const nav = NAV_ITEMS[newIdx]
        if (nav) selectNavItem(nav.id, newIdx)
        break
      }
      if (btn === 0 || btn === 15) {
        showMobileContent.value = true
        focusZone.value = 'content'
        break
      }
      if (btn === 1) { void router.back(); break }
    } else {
      if (btn === 1) { goBackMobile(); break }
      if (btn === 0) {
        contentItems.value[contentFocusIdx.value]?.activate()
        break
      }
      if (btn === 12) {
        const items = contentItems.value
        let idx = contentFocusIdx.value - 1
        while (idx >= 0 && items[idx]?.disabled) idx--
        if (idx >= 0) contentFocusIdx.value = idx
        break
      }
      if (btn === 13) {
        const items = contentItems.value
        let idx = contentFocusIdx.value + 1
        while (idx < items.length && items[idx]?.disabled) idx++
        if (idx < items.length) contentFocusIdx.value = idx
        break
      }
      if (btn === 4 && activeNav.value === 'library') { prevLibTab(); break }
      if (btn === 5 && activeNav.value === 'library') { nextLibTab(); break }
      if (btn === 14) {
        if (activeNav.value === 'emulators') {
          const entry = emuFocusMap.value[contentFocusIdx.value]
          if (entry?.rowType === 'picker') {
            const sys = emuSystems.value.find(s => s.systemId === entry.systemId)
            if (sys) prevEmulator(sys)
          }
        } else if (activeNav.value === 'library' && activeLibTab.value === 'scanning' && contentFocusIdx.value === scrapeSystemsHeaderIdx.value) {
          selectedSystems.value = new Set()
        }
        break
      }
      if (btn === 15) {
        if (activeNav.value === 'emulators') {
          const entry = emuFocusMap.value[contentFocusIdx.value]
          if (entry?.rowType === 'picker') {
            const sys = emuSystems.value.find(s => s.systemId === entry.systemId)
            if (sys) nextEmulator(sys)
          }
        } else if (activeNav.value === 'library' && activeLibTab.value === 'scanning' && contentFocusIdx.value === scrapeSystemsHeaderIdx.value) {
          selectedSystems.value = new Set(romScanner.results.value.map(r => r.systemId))
        }
        break
      }
    }
  }
})

onMounted(() => {
  void platform.detectPlatform()
  window.addEventListener('keydown', onKey)
  const navParam = route.query.nav as string | undefined
  if (navParam) {
    const idx = NAV_ITEMS.findIndex(n => n.id === navParam)
    if (idx !== -1) selectNavItem(NAV_ITEMS[idx]!.id, idx, true)
  }
})
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <main class="app-page settings-page" :class="{ 'settings-page--scrolled': headerScrolled }">

    <!-- ── Page title (outside two-column layout, like achievements) ── -->
    <div class="st-page-header">
      <h1 class="st-page-title">{{ $t('settings.title') }}</h1>
    </div>

    <!-- ── Two-column layout ── -->
    <div class="st-layout">

    <!-- ── Left sidebar ── -->
    <aside
      class="st-sidebar"
      :class="{ 'st-sidebar--hidden': showMobileContent }"
      @mouseenter="focusZone = 'sidebar'"
    >
      

      <nav class="st-nav">
        <button
          v-for="(item, idx) in NAV_ITEMS"
          :key="item.id"
          class="st-nav-item"
          :class="{ 'st-nav-item--active': activeNav === item.id, 'st-nav-item--focused': focusZone === 'sidebar' && sidebarFocusIdx === idx }"
          @click="selectNavItem(item.id, idx, true)"
          @mouseenter="sidebarFocusIdx = idx; focusZone = 'sidebar'"
        >
          <span
            class="st-nav-icon"
            :style="{ WebkitMaskImage: `url(/settings_menu/${item.id}.svg)`, maskImage: `url(/settings_menu/${item.id}.svg)` }"
          />
          <span>{{ $t('settings.nav.' + item.id) }}</span>
        </button>
      </nav>
    </aside>

    <!-- ── Right content panel ── -->
    <div
      class="st-content"
      :class="{ 'st-content--visible': showMobileContent }"
      @mouseenter="focusZone = 'content'"
    >
      <!-- Top bar: back btn + section name only (title is outside) -->
      <div class="st-content-topbar">
        <button class="st-back-btn" @click="goBackMobile">
          <svg viewBox="0 0 16 16" fill="none" width="14" height="14">
            <path d="M10 3L5 8l5 5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
          {{ $t('settings.back') }}
        </button>
      </div>

      <!-- ══ Library section ══ -->
      <template v-if="activeNav === 'library'">
        <div class="st-tab-row">
          <HintGlyph
            v-if="input.activeInput.value !== 'touch'"
            action="trigger_l"
            class="st-tab-glyph"
          />
          <div class="st-tabs">
            <button
              v-for="tab in LIBRARY_TABS"
              :key="tab.id"
              class="st-tab"
              :class="{ 'st-tab--active': activeLibTab === tab.id }"
              @click="activeLibTab = tab.id"
            >{{ $t('settings.tabs.' + tab.id) }}</button>
          </div>
          <HintGlyph
            v-if="input.activeInput.value !== 'touch'"
            action="trigger_r"
            class="st-tab-glyph"
          />
        </div>

        <!-- Games tab -->
        <div v-if="activeLibTab === 'games'" ref="panelScrollRef" class="st-panel-scroll">

          <section v-if="false" class="st-section">
            <div class="st-section-header">
              <h2 class="st-section-title">{{ $t('settings.games.visualization') }}</h2>
              <p class="st-section-desc">{{ $t('settings.games.visualizationDesc') }}</p>
            </div>

            <!-- View mode radio cards -->
            <div class="st-setting-block">
              <div class="st-setting-info">
                <span class="st-setting-label">{{ $t('settings.games.viewGames') }}</span>
                <span class="st-setting-sublabel">{{ $t('settings.games.viewGamesSub') }}</span>
              </div>
              <div class="st-view-options">
                <button
                  class="st-view-card"
                  :class="{ 'st-view-card--selected': viewMode === 'grid', 'st-item--focused': focusZone === 'content' && contentFocusIdx === 0 }"
                  @click="viewMode = 'grid'"
                >
                  <div class="st-radio-dot" :class="{ 'st-radio-dot--on': viewMode === 'grid' }" />
                  <span class="st-view-card-title">{{ $t('settings.games.grid') }}</span>
                  <span class="st-view-card-desc">{{ $t('settings.games.gridDesc') }}</span>
                  <div class="st-preview st-preview--grid">
                    <div v-for="i in 6" :key="i" class="st-preview-cell" />
                  </div>
                </button>
                <button
                  class="st-view-card"
                  :class="{ 'st-view-card--selected': viewMode === 'list', 'st-item--focused': focusZone === 'content' && contentFocusIdx === 1 }"
                  @click="viewMode = 'list'"
                >
                  <div class="st-radio-dot" :class="{ 'st-radio-dot--on': viewMode === 'list' }" />
                  <span class="st-view-card-title">{{ $t('settings.games.list') }}</span>
                  <span class="st-view-card-desc">{{ $t('settings.games.listDesc') }}</span>
                  <div class="st-preview st-preview--list">
                    <div v-for="i in 4" :key="i" class="st-preview-row" />
                  </div>
                </button>
              </div>
            </div>

            <div class="st-row-divider" />
            <div class="st-setting-row" :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === 2 }">
              <div class="st-setting-info">
                <span class="st-setting-label">{{ $t('settings.games.dynamicTheming') }}</span>
                <span class="st-setting-sublabel">{{ $t('settings.games.dynamicThemingSub') }}</span>
              </div>
              <button class="st-toggle" :class="{ 'st-toggle--on': dynamicTheming }" @click="dynamicTheming = !dynamicTheming" />
            </div>

            <div class="st-row-divider" />
            <div class="st-setting-row" :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === 3 }">
              <div class="st-setting-info">
                <span class="st-setting-label">{{ $t('settings.games.showBetweenOptions') }}</span>
                <span class="st-setting-sublabel">{{ $t('settings.games.showBetweenOptionsSub') }}</span>
              </div>
              <button class="st-toggle" :class="{ 'st-toggle--on': showBetweenOptions }" @click="showBetweenOptions = !showBetweenOptions" />
            </div>

            <div class="st-row-divider" />
            <div class="st-setting-row" :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === 4 }">
              <div class="st-setting-info">
                <span class="st-setting-label">{{ $t('settings.games.showDiscCount') }}</span>
              </div>
              <button class="st-toggle" :class="{ 'st-toggle--on': showDiscCount }" @click="showDiscCount = !showDiscCount" />
            </div>
          </section>

          <section v-if="false" class="st-section">
            <div class="st-section-header">
              <h2 class="st-section-title">{{ $t('settings.games.showInfo') }}</h2>
              <p class="st-section-desc">{{ $t('settings.games.showInfoDesc') }}</p>
            </div>

            <div class="st-setting-row" :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === 5 }">
              <div class="st-setting-info"><span class="st-setting-label">{{ $t('settings.games.logo') }}</span></div>
              <button class="st-toggle" :class="{ 'st-toggle--on': showLogo }" @click="showLogo = !showLogo" />
            </div>

            <div class="st-row-divider" />
            <div class="st-setting-row" :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === 6 }">
              <div class="st-setting-info">
                <span class="st-setting-label">{{ $t('settings.games.autoShowSidebar') }}</span>
                <span class="st-setting-sublabel">{{ $t('settings.games.autoShowSidebarSub') }}</span>
              </div>
              <button class="st-toggle" :class="{ 'st-toggle--on': autoShowSidebar }" @click="autoShowSidebar = !autoShowSidebar" />
            </div>

            <div class="st-row-divider" />
            <div class="st-setting-row st-setting-row--disabled">
              <div class="st-setting-info">
                <span class="st-setting-label">{{ $t('settings.games.playVideoPreview') }}</span>
              </div>
              <button class="st-toggle" :class="{ 'st-toggle--on': playVideoPreview }" disabled />
            </div>

            <div class="st-row-divider" />
            <div class="st-setting-row" :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === 8 }">
              <div class="st-setting-info"><span class="st-setting-label">{{ $t('settings.games.showRecommendations') }}</span></div>
              <button class="st-toggle" :class="{ 'st-toggle--on': showRecommendations }" @click="showRecommendations = !showRecommendations" />
            </div>

            <div class="st-row-divider" />
            <div class="st-setting-row" :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === 9 }">
              <div class="st-setting-info"><span class="st-setting-label">{{ $t('settings.games.hideNoMetadata') }}</span></div>
              <button class="st-toggle" :class="{ 'st-toggle--on': hideNoMetadata }" @click="hideNoMetadata = !hideNoMetadata" />
            </div>

            <div class="st-row-divider" />
            <div class="st-setting-row" :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === 10 }">
              <div class="st-setting-info"><span class="st-setting-label">{{ $t('settings.games.hideNoCover') }}</span></div>
              <button class="st-toggle" :class="{ 'st-toggle--on': hideNoCover }" @click="hideNoCover = !hideNoCover" />
            </div>
          </section>

          <!-- Game Data section -->
          <section class="st-section">
            <div class="st-section-header">
              <h2 class="st-section-title">{{ $t('settings.games.gameDataTitle') }}</h2>
              <p class="st-section-desc">{{ $t('settings.games.gameDataDesc') }}</p>
            </div>

            <div class="st-setting-row" :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === 0 }">
              <div class="st-setting-info">
                <span class="st-setting-label">{{ $t('settings.games.downloadManuals') }}</span>
                <span class="st-setting-sublabel">{{ $t('settings.games.downloadManualsSub') }}</span>
              </div>
              <button class="st-toggle" :class="{ 'st-toggle--on': downloadManuals }" @click="downloadManuals = !downloadManuals" />
            </div>

            <div class="st-row-divider" />
            <div class="st-setting-row" :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === 1 }">
              <div class="st-setting-info">
                <span class="st-setting-label">{{ $t('settings.games.downloadVideos') }}</span>
                <span class="st-setting-sublabel">{{ $t('settings.games.downloadVideosSub') }}</span>
              </div>
              <button class="st-toggle" :class="{ 'st-toggle--on': downloadVideos }" @click="downloadVideos = !downloadVideos" />
            </div>

            <div class="st-row-divider" />
            <div class="st-setting-row" :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === 2 }">
              <div class="st-setting-info">
                <span class="st-setting-label">{{ $t('settings.games.basicDataOnly') }}</span>
                <span class="st-setting-sublabel">{{ $t('settings.games.basicDataOnlySub') }}</span>
              </div>
              <button class="st-toggle" :class="{ 'st-toggle--on': basicDataOnly }" @click="basicDataOnly = !basicDataOnly" />
            </div>
          </section>

        </div><!-- /games -->

        <!-- Scraping tab -->
        <div v-else-if="activeLibTab === 'scanning'" ref="panelScrollRef" class="st-panel-scroll">

          <!-- Artwork folder section (always visible) -->
          <section class="st-section">
            <div class="st-section-header">
              <h2 class="st-section-title">Artwork folder</h2>
              <p class="st-section-desc">Scraped images, videos and manuals will be downloaded here once and read locally. Choose a folder with enough free space — large libraries can reach hundreds of megabytes.</p>
            </div>
            <div class="st-setting-row">
              <div class="st-setting-info">
                <span class="st-setting-label">Download location</span>
                <span class="st-setting-sublabel">
                  <span v-if="artworkFolderName" class="st-folder-name">{{ artworkFolderName }}</span>
                  <template v-else>Not configured — falls back to app storage</template>
                </span>
              </div>
              <div class="st-folder-actions">
                <button
                  v-if="artworkFolderName"
                  class="st-folder-clear-btn"
                  :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === 0 }"
                  @click="clearArtworkFolder"
                  @mouseenter="contentFocusIdx = 0"
                >Clear</button>
                <button
                  class="st-folder-pick-btn"
                  :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === (artworkFolderName ? 1 : 0) }"
                  :disabled="pickingFolder"
                  @click="onPickArtworkFolder"
                  @mouseenter="contentFocusIdx = artworkFolderName ? 1 : 0"
                >{{ artworkFolderName ? 'Change' : 'Choose folder' }}</button>
              </div>
            </div>
          </section>

          <!-- ── Not logged in ───────────────────────────── -->
          <template v-if="!ss.isLoggedIn.value">
            <section class="st-section">
              <div class="st-section-header">
                <h2 class="st-section-title">Screenscraper</h2>
                <p class="st-section-desc">Log in to your Screenscraper account to automatically download artwork, box art, and metadata for all your games.</p>
              </div>
              <button
                class="st-folder-pick-btn"
                :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === scrapeLoginBtnIdx }"
                @click="selectNavItem('accounts', 2, true)"
                @mouseenter="contentFocusIdx = scrapeLoginBtnIdx"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true" style="margin-right:6px;flex-shrink:0">
                  <path d="M15 3h6v6M10 14L21 3M18 13v8H3V6h8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
                Log in to Screenscraper
              </button>
            </section>
          </template>

          <!-- ── Logged in ───────────────────────────────── -->
          <template v-else>

            <!-- Progress / done card -->
            <section v-if="batchScraping || batchDone" class="st-section">
              <div class="st-scrape-card">
                <div class="st-scrape-card-header">
                  <div class="st-scrape-card-title">
                    <span v-if="batchDone && !batchCancelled">Scraping complete</span>
                    <span v-else-if="batchCancelled">Scraping cancelled</span>
                    <span v-else>Scraping in progress…</span>
                  </div>
                  <span v-if="batchDone" class="st-scrape-status-dot" :class="batchCancelled ? 'st-scrape-status-dot--warn' : 'st-scrape-status-dot--ok'" />
                  <span v-else class="st-btn-spinner" />
                </div>

                <div v-if="batchScraping && batchCurrentGame" class="st-scrape-current">
                  {{ batchCurrentGame }}
                </div>

                <!-- Progress bar -->
                <div v-if="batchProgress.total > 0" class="st-scrape-bar-track">
                  <div class="st-scrape-bar-fill" :style="{ width: `${Math.round(batchProgress.current / batchProgress.total * 100)}%` }" />
                </div>

                <!-- Stats row -->
                <div class="st-scrape-stats">
                  <span v-if="batchProgress.total > 0" class="st-scrape-stat-count">
                    {{ batchProgress.current }}/{{ batchProgress.total }}
                  </span>
                  <span v-if="batchStats.successes" class="st-scrape-stat-ok">{{ batchStats.successes }} scraped</span>
                  <span v-if="batchStats.skipped" class="st-scrape-stat-skip">{{ batchStats.skipped }} skipped</span>
                  <span v-if="batchStats.failed" class="st-scrape-stat-fail">{{ batchStats.failed }} failed</span>
                </div>

                <!-- Cancel button (only while running) -->
                <button
                  v-if="batchScraping"
                  class="st-action-btn st-action-btn--danger"
                  style="margin-top:12px; width:100%; display:flex; align-items:center; justify-content:center; gap:6px;"
                  :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === scrapeCancelIdx }"
                  @click="cancelBatchScrape"
                  @mouseenter="contentFocusIdx = scrapeCancelIdx"
                >
                  <span v-if="batchCancelled" class="st-btn-spinner" style="width:12px;height:12px" />
                  {{ batchCancelled ? 'Cancelling…' : 'Cancel scraping' }}
                </button>
              </div>
            </section>

            <!-- No scan results hint -->
            <section v-if="!batchScraping && romScanner.results.value.length === 0" class="st-section">
              <div class="st-section-header">
                <h2 class="st-section-title">No systems found</h2>
                <p class="st-section-desc">Scan your library first from the Library tab so we know which systems you have ROMs for.</p>
              </div>
            </section>

            <!-- System selection + options + start (only when idle and systems are available) -->
            <template v-if="!batchScraping && romScanner.results.value.length > 0">

              <section class="st-section">
                <!-- Accordion header (Enter = toggle open/close, ← = None, → = All) -->
                <div
                  class="st-setting-row st-scrape-accordion-header"
                  :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === scrapeSystemsHeaderIdx }"
                  @click="systemsAccordionOpen = !systemsAccordionOpen"
                  @mouseenter="contentFocusIdx = scrapeSystemsHeaderIdx"
                >
                  <div class="st-setting-info">
                    <span class="st-setting-label">Systems</span>
                    <span class="st-setting-sublabel">{{ selectedCount }}/{{ romScanner.results.value.length }} selected &middot; ← None · All →</span>
                  </div>
                  <svg
                    class="st-scrape-accordion-chevron"
                    :class="{ 'st-scrape-accordion-chevron--open': systemsAccordionOpen }"
                    viewBox="0 0 24 24" fill="none" width="16" height="16"
                  >
                    <path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                  </svg>
                </div>

                <!-- System rows (accordion body) -->
                <template v-if="systemsAccordionOpen">
                  <div
                    v-for="(sys, idx) in romScanner.results.value"
                    :key="sys.systemId"
                    class="st-setting-row st-scrape-sys-row"
                    :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === scrapeSystemsBodyOffset + idx }"
                    role="checkbox"
                    :aria-checked="selectedSystems.has(sys.systemId)"
                    @click="toggleSystemSelection(sys.systemId)"
                    @mouseenter="contentFocusIdx = scrapeSystemsBodyOffset + idx"
                  >
                    <div class="st-setting-info">
                      <span class="st-setting-label">{{ sys.systemName }}</span>
                      <span class="st-setting-sublabel">{{ sys.romCount }} ROM{{ sys.romCount !== 1 ? 's' : '' }}</span>
                    </div>
                    <div class="st-scrape-checkbox" :class="{ 'st-scrape-checkbox--on': selectedSystems.has(sys.systemId) }">
                      <svg v-if="selectedSystems.has(sys.systemId)" viewBox="0 0 24 24" fill="none" width="13" height="13">
                        <path d="M20 6L9 17l-5-5" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
                      </svg>
                    </div>
                  </div>
                </template>
              </section>

              <!-- Options -->
              <section class="st-section">
                <div class="st-section-header">
                  <h2 class="st-section-title">Options</h2>
                </div>
                <div
                  class="st-setting-row"
                  :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === scrapeRescrapeIdx }"
                  @mouseenter="contentFocusIdx = scrapeRescrapeIdx"
                >
                  <div class="st-setting-info">
                    <span class="st-setting-label">Re-scrape existing games</span>
                    <span class="st-setting-sublabel">Re-download artwork even if it already exists locally.</span>
                  </div>
                  <button class="st-toggle" :class="{ 'st-toggle--on': rescrapeExisting }" @click="rescrapeExisting = !rescrapeExisting" />
                </div>
              </section>

              <!-- Start button -->
              <div class="st-scan-action">
                <button
                  class="st-folder-pick-btn st-scrape-start-btn"
                  :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === scrapeStartIdx, 'st-scrape-start-btn--disabled': selectedCount === 0 }"
                  :disabled="selectedCount === 0"
                  @click="startBatchScrape"
                  @mouseenter="contentFocusIdx = scrapeStartIdx"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true" style="margin-right:6px;flex-shrink:0">
                    <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="1.5"/>
                    <path d="M10 8l6 4-6 4V8z" fill="currentColor"/>
                  </svg>
                  Scrape {{ selectedCount }} system{{ selectedCount !== 1 ? 's' : '' }}
                </button>
              </div>

            </template>

          </template>

        </div><!-- /scanning -->

        <!-- Consoles tab and any other future tabs -->
        <div v-else class="st-panel-scroll st-empty-panel">
          <span class="st-coming-soon">
            {{ $t('settings.comingSoon', { section: $t('settings.tabs.' + activeLibTab) }) }}
          </span>
        </div>
      </template>

      <!-- ══ General section ══ -->
      <template v-else-if="activeNav === 'general'">
        <div class="st-panel-scroll" ref="panelScrollRef">

          <section v-if="showFullscreenToggle" class="st-section">
            <div class="st-section-header">
              <h2 class="st-section-title">{{ $t('settings.general.displayTitle') }}</h2>
            </div>
            <div
              class="st-setting-row"
              :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === 0 }"
            >
              <div class="st-setting-info">
                <span class="st-setting-label">{{ $t('settings.general.fullscreenOnStartup') }}</span>
                <span class="st-setting-sublabel">{{ $t('settings.general.fullscreenOnStartupSub') }}</span>
              </div>
              <button
                class="st-toggle"
                :class="{ 'st-toggle--on': fullscreenOnStartup }"
                @click="fullscreenOnStartup = !fullscreenOnStartup"
              />
            </div>
          </section>

          <!-- Folders -->
          <section class="st-section">
            <div class="st-section-header">
              <h2 class="st-section-title">Folders</h2>
              <p class="st-section-desc">Set the locations for your ROMs and BIOS files.</p>
            </div>

            <!-- ROMs folder -->
            <div class="st-setting-row">
              <div class="st-setting-info">
                <span class="st-setting-label">ROMs folder</span>
                <span class="st-setting-sublabel">
                  <span v-if="romsFolderName" class="st-folder-name">{{ romsFolderName }}</span>
                  <template v-else>Not configured</template>
                </span>
              </div>
              <div class="st-folder-actions">
                <button
                  v-if="romsFolderName"
                  class="st-folder-clear-btn"
                  :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === (showFullscreenToggle ? 1 : 0) }"
                  @click="clearRomsFolder"
                  @mouseenter="contentFocusIdx = showFullscreenToggle ? 1 : 0"
                >Clear</button>
                <button
                  class="st-folder-pick-btn"
                  :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === (showFullscreenToggle ? (romsFolderName ? 2 : 1) : (romsFolderName ? 1 : 0)) }"
                  :disabled="pickingFolder"
                  @click="onPickRomsFolder"
                  @mouseenter="contentFocusIdx = showFullscreenToggle ? (romsFolderName ? 2 : 1) : (romsFolderName ? 1 : 0)"
                >{{ romsFolderName ? 'Change' : 'Choose folder' }}</button>
              </div>
            </div>

            <!-- Google Drive connect (below ROMs folder) -->
            <div class="gdrive-section" style="margin-top: 12px;">
              <div class="gdrive-divider">
                <div class="gdrive-divider-line" />
                <span class="gdrive-divider-label">or</span>
                <div class="gdrive-divider-line" />
              </div>

              <template v-if="!gdrive.isConnected.value">
                <button
                  type="button"
                  class="btn-gdrive"
                  :disabled="gdrive.loading.value"
                  @click="gdrive.connect()"
                >
                  <img src="/google-drive.svg" width="20" height="20" alt="" aria-hidden="true" />
                  <span>{{ gdrive.loading.value ? 'Connecting…' : 'Connect Google Drive' }}</span>
                </button>
                <p v-if="gdrive.error.value" class="gdrive-error">{{ gdrive.error.value }}</p>
              </template>

              <template v-else>
                <div class="gdrive-connected">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#22c55e"/><path d="M7 12.5l3.5 3.5L17 9" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
                  <span class="gdrive-connected-label">Google Drive connected</span>
                  <button type="button" class="gdrive-disconnect" @click="gdrive.disconnect()">Disconnect</button>
                </div>

                <!-- Drive folder picker -->
                <div class="gdrive-folder-picker">
                  <div v-if="gdrive.folder.value" class="gdrive-folder-selected">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" fill="#EC7C0D"/></svg>
                    <span class="gdrive-folder-name-text">{{ gdrive.folder.value.name }}</span>
                    <button type="button" class="gdrive-change-btn" @click="openDriveFolderPicker">Change</button>
                  </div>
                  <button
                    v-else
                    type="button"
                    class="browse-btn"
                    :disabled="driveFolderLoading"
                    @click="openDriveFolderPicker"
                  >
                    {{ driveFolderLoading ? '…' : 'Choose Drive folder' }}
                  </button>

                  <!-- Folder list dropdown -->
                  <ul v-if="showDriveFolderList && !driveFolderLoading" class="gdrive-folder-list">
                    <li v-if="driveFolderList.length === 0" class="gdrive-folder-list-empty">No folders found in Drive root</li>
                    <li
                      v-for="f in driveFolderList"
                      :key="f.id"
                      class="gdrive-folder-list-item"
                      @click="pickDriveFolder(f)"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" fill="currentColor"/></svg>
                      {{ f.name }}
                    </li>
                  </ul>
                </div>
              </template>
            </div>

            <!-- BIOS folder -->
            <div class="st-setting-row" style="margin-top: 8px;">
              <div class="st-setting-info">
                <span class="st-setting-label">BIOS folder</span>
                <span class="st-setting-sublabel">
                  <span v-if="biosFolderName" class="st-folder-name">{{ biosFolderName }}</span>
                  <template v-else>Not configured</template>
                </span>
              </div>
              <div class="st-folder-actions">
                <button
                  v-if="biosFolderName"
                  class="st-folder-clear-btn"
                  :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === (showFullscreenToggle ? (romsFolderName ? 3 : 2) : (romsFolderName ? 2 : 1)) }"
                  @click="clearBiosFolder"
                  @mouseenter="contentFocusIdx = showFullscreenToggle ? (romsFolderName ? 3 : 2) : (romsFolderName ? 2 : 1)"
                >Clear</button>
                <button
                  class="st-folder-pick-btn"
                  :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === (regionFocusIdx - 2) }"
                  :disabled="pickingFolder"
                  @click="onPickBiosFolder"
                  @mouseenter="contentFocusIdx = regionFocusIdx - 2"
                >{{ biosFolderName ? 'Change' : 'Choose folder' }}</button>
              </div>
            </div>
            <!-- Rescan library -->
            <div class="st-setting-row" style="margin-top: 8px;">
              <div class="st-setting-info">
                <span class="st-setting-label">Rescan library</span>
                <span class="st-setting-sublabel">
                  <template v-if="romScanner.isScanning.value">{{ romScanner.message.value }}</template>
                  <template v-else-if="!romsFolderName">Choose a ROMs folder first</template>
                  <template v-else>Force a full rescan of your ROMs folder</template>
                </span>
              </div>
              <button
                class="st-folder-pick-btn"
                :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === (regionFocusIdx - 1) }"
                :disabled="romScanner.isScanning.value || !romsFolderName"
                @click="forceRescan"
                @mouseenter="contentFocusIdx = regionFocusIdx - 1"
              >{{ romScanner.isScanning.value ? 'Scanning…' : 'Rescan now' }}</button>
            </div>
          </section>

          <!-- Scraper & Metadata -->
          <section class="st-section">
            <div class="st-section-header">
              <h2 class="st-section-title">{{ $t('settings.general.scraperTitle') }}</h2>
              <p class="st-section-desc">{{ $t('settings.general.scraperDesc') }}</p>
            </div>
            <div
              class="st-setting-row"
              :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === regionFocusIdx }"
            >
              <div class="st-setting-info">
                <span class="st-setting-label">{{ $t('settings.general.preferredRegion') }}</span>
                <span class="st-setting-sublabel">{{ $t('settings.general.preferredRegionSub') }}</span>
              </div>
              <div class="st-region-picker">
                <button
                  class="st-region-arrow"
                  @click.stop="prevRegion()"
                  :aria-label="$t('settings.general.prevRegion')"
                >&#8249;</button>
                <span class="st-region-value">{{ currentRegionLabel }}</span>
                <button
                  class="st-region-arrow"
                  @click.stop="nextRegion()"
                  :aria-label="$t('settings.general.nextRegion')"
                >&#8250;</button>
              </div>
            </div>
          </section>

          <!-- System — always last -->
          <section v-if="showCloseButton" class="st-section">
            <div class="st-section-header">
              <h2 class="st-section-title">{{ $t('settings.general.systemTitle') }}</h2>
            </div>
            <div
              class="st-setting-row"
              :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === regionFocusIdx + 1 }"
            >
              <div class="st-setting-info">
                <span class="st-setting-label">{{ $t('settings.general.closeApp') }}</span>
                <span class="st-setting-sublabel">{{ $t('settings.general.closeAppSub') }}</span>
              </div>
              <button class="st-action-btn st-action-btn--danger" @click="closeApp()">
                {{ $t('settings.general.closeAppAction') }}
              </button>
            </div>
          </section>

        </div>
      </template>

      <!-- ══ Accounts section ══ -->
      <template v-else-if="activeNav === 'accounts'">
        <div class="st-panel-scroll" ref="panelScrollRef">

          <!-- Screenscraper -->
          <section class="st-section">
            <div class="st-section-header">
              <h2 class="st-section-title">{{ $t('settings.accounts.screenscraper') }}</h2>
              <p class="st-section-desc">{{ $t('settings.accounts.screenscrapeDesc') }}</p>
            </div>

            <!-- Logged in state -->
            <div v-if="ss.isLoggedIn.value" class="st-setting-row">
              <div class="st-setting-info">
                <span class="st-setting-label">{{ ss.loggedUsername.value }}</span>
                <span class="st-setting-sublabel">{{ $t('settings.accounts.loggedAs') }}</span>
              </div>
              <button
                class="logout-btn"
                :class="{ 'nav-focused': focusZone === 'content' && contentFocusIdx === 0 }"
                @click="doSsLogout"
              >
                {{ $t('settings.accounts.logout') }}
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M16 17l5-5-5-5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M21 12H9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M9 19H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
              </button>
            </div>

            <!-- Login form -->
            <template v-else>
              <label class="folder-label" for="settings-ss-username">{{ $t('settings.accounts.username') }}</label>
              <div class="input-row mt-2">
                <div class="input-field input-field--editable flex-1">
                  <input
                    id="settings-ss-username"
                    class="input-text"
                    type="text"
                    v-model="ssUsernameInput"
                    :placeholder="$t('settings.accounts.usernamePlaceholder')"
                    autocomplete="username"
                    spellcheck="false"
                  />
                </div>
              </div>

              <label class="folder-label mt-4" for="settings-ss-password">{{ $t('settings.accounts.password') }}</label>
              <div class="input-row mt-2">
                <div class="input-field input-field--editable flex-1">
                  <input
                    id="settings-ss-password"
                    class="input-text"
                    :type="ssShowPassword ? 'text' : 'password'"
                    v-model="ssPasswordInput"
                    :placeholder="$t('settings.accounts.passwordPlaceholder')"
                    autocomplete="current-password"
                    spellcheck="false"
                  />
                  <button type="button" class="eye-btn" @click="ssShowPassword = !ssShowPassword" :title="$t('settings.accounts.togglePassword')">
                    <svg v-if="!ssShowPassword" width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.5"/></svg>
                    <svg v-else width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><line x1="1" y1="1" x2="23" y2="23" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
                  </button>
                </div>
              </div>

              <div v-if="ssError" class="ss-error-row" style="margin-top:10px; margin-bottom:6px;">
                <span class="ss-error-circle" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none"><path d="M12 5v7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 17h.01" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
                </span>
                <span>{{ ssError }}</span>
              </div>

              <div class="flex gap-3 items-center justify-end mt-4">
                <a
                  href="https://www.screenscraper.fr/membreinscription.php"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="btn-sm-outline"
                  :class="{ 'nav-focused': focusZone === 'content' && contentFocusIdx === 0 }"
                >
                  {{ $t('settings.accounts.createAccount') }}
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><polyline points="15 3 21 3 21 9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><line x1="10" y1="14" x2="21" y2="3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
                </a>
                <button
                  type="button"
                  class="browse-btn"
                  :class="{ 'nav-focused': focusZone === 'content' && contentFocusIdx === 1 }"
                  :disabled="ssLoading"
                  @click="doSsLogin"
                >
                  <span v-if="ssLoading" class="st-btn-spinner" style="margin-right:6px;" />
                  {{ $t('settings.accounts.login') }}
                </button>
              </div>
            </template>
          </section>

          <!-- RetroAchievements -->
          <section class="st-section">
            <div class="st-section-header">
              <h2 class="st-section-title">{{ $t('settings.accounts.retroachievements') }}</h2>
              <p class="st-section-desc">{{ $t('settings.accounts.raDesc') }}</p>
            </div>

            <!-- Logged in state -->
            <div v-if="ra.isRaLoggedIn.value" class="st-setting-row">
              <div class="st-setting-info">
                <span class="st-setting-label">{{ ra.raLoggedUsername.value }}</span>
                <span class="st-setting-sublabel">{{ $t('settings.accounts.loggedAs') }}</span>
              </div>
              <button
                class="logout-btn"
                :class="{ 'nav-focused': focusZone === 'content' && contentFocusIdx === raFocusOffset }"
                @click="doRaLogout"
              >
                {{ $t('settings.accounts.logout') }}
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M16 17l5-5-5-5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M21 12H9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M9 19H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
              </button>
            </div>

            <!-- Login form -->
            <template v-else>
              <label class="folder-label" for="settings-ra-username">{{ $t('settings.accounts.username') }}</label>
              <div class="input-row mt-2">
                <div class="input-field input-field--editable flex-1">
                  <input
                    id="settings-ra-username"
                    class="input-text"
                    type="text"
                    v-model="raUsernameInput"
                    :placeholder="$t('settings.accounts.usernamePlaceholder')"
                    autocomplete="username"
                    spellcheck="false"
                  />
                </div>
              </div>

              <div v-if="raError" class="ss-error-row" style="margin-top:10px; margin-bottom:6px;">
                <span class="ss-error-circle" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none"><path d="M12 5v7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 17h.01" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
                </span>
                <span>{{ raError }}</span>
              </div>

              <div class="flex gap-3 items-center justify-end mt-4">
                <a
                  href="https://retroachievements.org/createaccount.php"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="btn-sm-outline"
                  :class="{ 'nav-focused': focusZone === 'content' && contentFocusIdx === raFocusOffset }"
                >
                  {{ $t('settings.accounts.createAccount') }}
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><polyline points="15 3 21 3 21 9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><line x1="10" y1="14" x2="21" y2="3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
                </a>
                <button
                  type="button"
                  class="browse-btn"
                  :class="{ 'nav-focused': focusZone === 'content' && contentFocusIdx === raFocusOffset + 1 }"
                  :disabled="raLoading"
                  @click="doRaLogin"
                >
                  <span v-if="raLoading" class="st-btn-spinner" style="margin-right:6px;" />
                  {{ $t('settings.accounts.login') }}
                </button>
              </div>
            </template>

            <!-- API Key section (always visible in RA) -->
            <div class="st-row-divider" style="margin: 16px 0;" />
            <div class="ra-section-header" style="font-size:14px; margin-bottom:8px;">
              {{ $t('settings.accounts.apiKeyLabel') }}
              <span style="font-size:12px; opacity:0.5; font-weight:400; margin-left:4px;">({{ $t('settings.accounts.apiKeyOptional') }})</span>
            </div>
            <p class="st-section-desc" style="margin-bottom:12px;">{{ $t('settings.accounts.apiKeyDesc') }}</p>

            <template v-if="!ra.isRaApiConnected.value">
              <div class="input-row">
                <div class="input-field input-field--editable flex-1">
                  <input
                    id="settings-ra-apikey"
                    class="input-text"
                    type="text"
                    v-model="raApiKeyInput"
                    :placeholder="$t('settings.accounts.apiKeyPlaceholder')"
                    autocomplete="off"
                    spellcheck="false"
                  />
                </div>
              </div>
              <div v-if="raApiError" class="ss-error-row" style="margin-top:10px; margin-bottom:6px;">
                <span class="ss-error-circle" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none"><path d="M12 5v7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 17h.01" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
                </span>
                <span>{{ raApiError }}</span>
              </div>
              <div class="flex justify-end mt-4">
                <button
                  type="button"
                  class="browse-btn"
                  :class="{ 'nav-focused': focusZone === 'content' && contentFocusIdx === raApiFocusIdx }"
                  :disabled="raApiLoading"
                  @click="doRaConnect"
                >
                  <span v-if="raApiLoading" class="st-btn-spinner" style="margin-right:6px;" />
                  {{ $t('settings.accounts.connectApiKey') }}
                </button>
              </div>
            </template>

            <template v-else>
              <div class="ss-success-row mb-2">
                <span class="ss-success-circle" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none"><path d="M20 6L9 17l-5-5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
                </span>
                <span>{{ $t('settings.accounts.apiKeyConnected') }}</span>
              </div>
              <div class="flex justify-end mt-4">
                <button
                  type="button"
                  class="logout-btn"
                  :class="{ 'nav-focused': focusZone === 'content' && contentFocusIdx === raApiFocusIdx }"
                  @click="doRaDisconnect"
                >
                  {{ $t('settings.accounts.disconnectApiKey') }}
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M16 17l5-5-5-5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M21 12H9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M9 19H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
                </button>
              </div>
            </template>
          </section>

        </div>
      </template>

      <!-- ══ Emulators section ══ -->
      <template v-else-if="activeNav === 'emulators'">
        <div class="st-panel-scroll" ref="panelScrollRef">

          <!-- Loading state -->
          <div v-if="emuLoading" class="st-emu-loading">
            <div class="st-emu-spinner" aria-hidden="true" />
            <span>{{ $t('settings.emulators.loading') }}</span>
          </div>

          <!-- Empty state (loaded but no emulators for this platform) -->
          <div v-else-if="emuLoaded && emuSystems.length === 0" class="st-emu-empty">
            <svg viewBox="0 0 24 24" fill="none" width="40" height="40" aria-hidden="true">
              <rect x="2" y="5" width="20" height="14" rx="2" stroke="currentColor" stroke-width="1.5"/>
              <circle cx="8" cy="12" r="1.5" fill="currentColor"/>
              <path d="M13 10h3M13 14h3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
            </svg>
            <p class="st-emu-empty-text">{{ $t('settings.emulators.noEmulators') }}</p>
          </div>

          <!-- Systems list -->
          <section v-else-if="emuLoaded" class="st-section">
            <div class="st-section-header">
              <h2 class="st-section-title">{{ $t('settings.emulators.title') }}</h2>
              <p class="st-section-desc">{{ $t('settings.emulators.desc') }}</p>
            </div>

            <template v-for="(sys, idx) in emuSystems" :key="sys.systemId">
              <div class="st-row-divider" v-if="idx > 0" />
              <div
                class="st-setting-row st-emu-row"
                :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === emuRowIdx.picker[sys.systemId] }"
              >
                <!-- System identity -->
                <div class="st-emu-system">
                  <span
                    class="st-emu-color-dot"
                    :style="{ background: sys.colors[0] ?? 'rgba(255,255,255,0.15)' }"
                  />
                  <div class="st-emu-names">
                    <span class="st-setting-label">{{ sys.systemName }}</span>
                    <span class="st-setting-sublabel">{{ sys.shortName }}</span>
                  </div>
                </div>

                <!-- Emulator picker — hidden when only one choice -->
                <div class="st-region-picker">
                  <button
                    class="st-region-arrow"
                    :disabled="sys.emulators.length <= 1"
                    :aria-label="$t('settings.emulators.prevEmulator')"
                    @click.stop="prevEmulator(sys)"
                  >&#8249;</button>
                  <span class="st-emu-picker-inner">
                    <span class="st-region-value st-emu-picker-value">{{ currentEmulator(sys.systemId) }}</span>
                    <span
                      v-if="isCurrentEmuRaCompatible(sys.systemId)"
                      class="st-emu-trophy-icon"
                      :title="$t('settings.emulators.raCompatible')"
                      :aria-label="$t('settings.emulators.raCompatible')"
                      role="img"
                    />
                  </span>
                  <button
                    class="st-region-arrow"
                    :disabled="sys.emulators.length <= 1"
                    :aria-label="$t('settings.emulators.nextEmulator')"
                    @click.stop="nextEmulator(sys)"
                  >&#8250;</button>
                </div>
              </div>

              <!-- EmulatorJS core download/status row -->
              <div
                v-if="currentEjs(sys.systemId)"
                class="st-setting-row st-emu-ejs-row"
                :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === emuRowIdx.download[sys.systemId] }"
              >
                <div class="st-emu-ejs-info">
                  <span class="st-setting-sublabel">
                    {{ $t('settings.emulators.coreLabel') }}:
                    <code>{{ currentEjs(sys.systemId)!.core }}</code>
                  </span>
                  <span
                    v-if="isCoreReady(currentEjs(sys.systemId)!.core)"
                    class="st-emu-ejs-status st-emu-ejs-status--ok"
                  >✓ {{ $t('settings.emulators.coreDownloaded') }}</span>
                </div>

                <button
                  v-if="!isCoreReady(currentEjs(sys.systemId)!.core)"
                  class="st-emu-ejs-btn"
                  type="button"
                  :disabled="ejs.isDownloading.value"
                  @click.stop="downloadCoreFor(sys.systemId)"
                >
                  <template v-if="ejs.isDownloading.value && ejs.progress.value?.fileName?.includes(currentEjs(sys.systemId)!.core)">
                    {{ $t('settings.emulators.downloading') }}
                    {{ Math.round((ejs.progress.value.loaded / Math.max(1, ejs.progress.value.total)) * 100) }}%
                  </template>
                  <template v-else>
                    {{ $t('settings.emulators.downloadCore') }}
                  </template>
                </button>

                <button
                  v-else
                  class="st-emu-ejs-btn st-emu-ejs-btn--ghost"
                  type="button"
                  @click.stop="ejs.removeCore(currentEjs(sys.systemId)!.core)"
                >
                  {{ $t('settings.emulators.removeCore') }}
                </button>
              </div>

              <!-- Executable path row — Tauri desktop only, native emulators only -->
              <div
                v-if="platform.isTauri.value && currentEmuIsNative(sys.systemId)"
                class="st-setting-row st-emu-exe-row"
                :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === emuRowIdx.exe[sys.systemId] }"
              >
                <div class="st-emu-exe-info">
                  <span class="st-setting-sublabel">{{ $t('settings.emulators.executableLabel') }}</span>
                  <span class="st-emu-exe-path" :class="{ 'st-emu-exe-path--empty': !currentExePath(sys.systemId) }">
                    {{ currentExePath(sys.systemId)
                        ? exeDisplayName(currentExePath(sys.systemId))
                        : $t('settings.emulators.executableDefault') }}
                  </span>
                </div>
                <div class="st-emu-exe-actions">
                  <button
                    v-if="currentExePath(sys.systemId)"
                    class="st-emu-exe-btn st-emu-exe-btn--ghost"
                    type="button"
                    :title="$t('settings.emulators.executableClear')"
                    :aria-label="$t('settings.emulators.executableClear')"
                    @click.stop="clearExecutable(sys.systemId)"
                  >✕</button>
                  <button
                    class="st-emu-exe-btn"
                    type="button"
                    @click.stop="browseExecutable(sys.systemId)"
                  >{{ $t('settings.emulators.executableBrowse') }}</button>
                </div>
              </div>
            </template>
          </section>

        </div>
      </template>

      <!-- ══ Help section ══ -->
      <template v-else-if="activeNav === 'help'">
        <div class="st-panel-scroll" ref="panelScrollRef">
          <section class="st-section">
            <div class="st-section-header">
              <h2 class="st-section-title">{{ $t('settings.nav.help') }}</h2>
            </div>

            <div
              v-for="(topic, idx) in HELP_TOPICS"
              :key="topic"
              class="st-accordion"
              :class="{ 'st-accordion--open': openAccordions.has(idx), 'nav-focused': focusZone === 'content' && contentFocusIdx === idx }"
              @click="toggleAccordion(idx)"
            >
              <div class="st-accordion-header">
                <span class="st-accordion-title">{{ $t('settings.help.' + topic + '.title') }}</span>
                <svg
                  class="st-accordion-chevron"
                  :class="{ 'st-accordion-chevron--open': openAccordions.has(idx) }"
                  viewBox="0 0 16 16" fill="none" width="16" height="16"
                >
                  <path d="M4 6l4 4 4-4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
              </div>
              <div v-if="openAccordions.has(idx)" class="st-accordion-body">
                {{ $t('settings.help.' + topic + '.body') }}
              </div>
            </div>
          </section>
        </div>
      </template>

      <!-- ══ Other nav sections ══ -->
      <div v-else class="st-panel-scroll st-empty-panel">
        <span class="st-coming-soon">{{ $t('settings.comingSoon', { section: $t('settings.nav.' + activeNav) }) }}</span>
      </div>

      <!-- Footer -->
      

    </div><!-- /st-content -->

    </div><!-- /st-layout -->

  </main>
</template>
