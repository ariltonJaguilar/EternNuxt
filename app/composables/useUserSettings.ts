/**
 * useUserSettings — persistent, cross-platform user configuration store.
 *
 * Storage backend: localStorage (works on Web, Capacitor WebView, and Tauri).
 * The schema is versioned so future migrations are safe.
 * The full settings object is serialisable to/from JSON for export/import.
 *
 * ── Future export / import ─────────────────────────────────────────────────
 *  exportSettings() → JSON string  → save to file / share
 *  importSettings(json: string)    → validate version → merge → persist
 */

import type { PickedFolder } from './useFilePicker'
import { saveHandle } from './useFilePicker'

// ── Schema ───────────────────────────────────────────────────────────────────

export interface FolderSetting {
  /** Absolute path (Tauri) or display name (Web/Capacitor). */
  path: string
  /** Folder display name shown in the UI. */
  name: string
  /** Which picker platform was used when this was set. */
  platform: 'tauri' | 'web-fsa' | 'capacitor' | 'web-input'
}

export interface UserSettings {
  /** Increment when the schema changes. Used for safe migration. */
  version: 1
  /**
   * ScreenScraper region code used when downloading and displaying scraped media.
   * Follows the Screenscraper short-code convention: 'wor', 'us', 'eu', 'br', etc.
   * Default is 'wor' (World / region-agnostic).
   */
  scraperRegion: string
  folders: {
    roms:    FolderSetting | null
    bios:    FolderSetting | null
    /** Destination folder for all scraped media (images, videos, manuals). */
    artwork: FolderSetting | null
  }
  /**
   * Whether to download PDF manuals when scraping games.
   * Default: true.
   */
  downloadManuals: boolean
  /**
   * Whether to download game trailers/gameplay videos when scraping games.
   * Default: true.
   */
  downloadVideos: boolean
  /**
   * When true, only metadata + cover art + one hero image are downloaded.
   * Skips extra artwork, screenshots, videos, and manuals.
   * Default: false.
   */
  basicDataOnly: boolean
  /**
   * Placeholder for future per-step settings (Screenscraper, RetroAchievements…).
   * Kept as a loose record so settings saved by future versions survive a downgrade.
   */
  extra: Record<string, unknown>
}

const CURRENT_VERSION = 1 as const
const STORAGE_KEY = 'etern:user-settings'

function defaultSettings(): UserSettings {
  return {
    version: CURRENT_VERSION,
    scraperRegion:   'wor',
    downloadManuals: true,
    downloadVideos:  true,
    basicDataOnly:   false,
    folders: { roms: null, bios: null, artwork: null },
    extra:   {},
  }
}

function migrate(raw: Record<string, unknown>): UserSettings {
  // v1 → v1 (no-op; add cases here as versions grow)
  const base = defaultSettings()
  if (typeof raw.scraperRegion === 'string' && raw.scraperRegion) {
    base.scraperRegion = raw.scraperRegion
  }
  if (typeof raw.folders === 'object' && raw.folders !== null) {
    const f = raw.folders as Record<string, unknown>
    if (f.roms)    base.folders.roms    = f.roms    as FolderSetting
    if (f.bios)    base.folders.bios    = f.bios    as FolderSetting
    if (f.artwork) base.folders.artwork = f.artwork as FolderSetting
  }
  if (typeof raw.downloadManuals === 'boolean') base.downloadManuals = raw.downloadManuals
  if (typeof raw.downloadVideos  === 'boolean') base.downloadVideos  = raw.downloadVideos
  if (typeof raw.basicDataOnly   === 'boolean') base.basicDataOnly   = raw.basicDataOnly
  if (typeof raw.extra === 'object' && raw.extra !== null) {
    base.extra = raw.extra as Record<string, unknown>
  }
  return base
}

// ── Singleton reactive state ──────────────────────────────────────────────────

const _settings = ref<UserSettings>(defaultSettings())

// Hydrate from localStorage on first import (client-only)
if (typeof localStorage !== 'undefined') {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>
      _settings.value = migrate(parsed)
    }
  } catch { /* corrupt storage — use defaults */ }
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(_settings.value))
  } catch { /* storage full or unavailable */ }
}

/**
 * Module-level reactive export so other composables (e.g. useGameScraper) can
 * reactively read the scraper region without calling useUserSettings() inside
 * a setup context.
 */
export const scraperRegionRef    = computed(() => _settings.value.scraperRegion)
export const downloadManualsRef  = computed(() => _settings.value.downloadManuals)
export const downloadVideosRef   = computed(() => _settings.value.downloadVideos)
export const basicDataOnlyRef    = computed(() => _settings.value.basicDataOnly)

// ── Public API ────────────────────────────────────────────────────────────────

export function useUserSettings() {
  function setRomsFolder(folder: PickedFolder | null) {
    _settings.value.folders.roms = folder
    if (folder?.handle) saveHandle('roms', folder.handle).catch(() => {})
    persist()
  }

  function setBiosFolder(folder: PickedFolder | null) {
    _settings.value.folders.bios = folder
    if (folder?.handle) saveHandle('bios', folder.handle).catch(() => {})
    persist()
  }

  function setArtworkFolder(folder: PickedFolder | null) {
    _settings.value.folders.artwork = folder
    if (folder?.handle) saveHandle('artwork', folder.handle).catch(() => {})
    persist()
  }

  function setExtra(key: string, value: unknown) {
    _settings.value.extra[key] = value
    persist()
  }

  /** Serialise full settings to a JSON string for export. */
  function exportSettings(): string {
    return JSON.stringify(_settings.value, null, 2)
  }

  /**
   * Import settings from a JSON string.
   * Returns true on success, false if the JSON is invalid.
   */
  function importSettings(json: string): boolean {
    try {
      const parsed = JSON.parse(json) as Record<string, unknown>
      _settings.value = migrate(parsed)
      persist()
      return true
    } catch {
      return false
    }
  }

  function setScraperRegion(code: string) {
    _settings.value.scraperRegion = code
    persist()
  }

  function setDownloadManuals(v: boolean) {
    _settings.value.downloadManuals = v
    persist()
  }

  function setDownloadVideos(v: boolean) {
    _settings.value.downloadVideos = v
    persist()
  }

  function setBasicDataOnly(v: boolean) {
    _settings.value.basicDataOnly = v
    persist()
  }

  function setOnboardCompleted(v: boolean) {
    _settings.value.extra.onboardCompleted = v
    persist()
  }

  return {
    settings:           readonly(_settings),
    romsFolder:         computed(() => _settings.value.folders.roms),
    biosFolder:         computed(() => _settings.value.folders.bios),
    artworkFolder:      computed(() => _settings.value.folders.artwork),
    scraperRegion:      computed(() => _settings.value.scraperRegion),
    downloadManuals:    computed(() => _settings.value.downloadManuals),
    downloadVideos:     computed(() => _settings.value.downloadVideos),
    basicDataOnly:      computed(() => _settings.value.basicDataOnly),
    onboardCompleted:   computed(() => _settings.value.extra.onboardCompleted === true),
    setRomsFolder,
    setBiosFolder,
    setArtworkFolder,
    setScraperRegion,
    setDownloadManuals,
    setDownloadVideos,
    setBasicDataOnly,
    setExtra,
    setOnboardCompleted,
    exportSettings,
    importSettings,
  }
}
