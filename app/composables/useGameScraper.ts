/**
 * useGameScraper — fetches rich per-game metadata from Screenscraper API.
 *
 * Extracts every field Screenscraper returns:
 *   • Text: names (all regions), descriptions (all languages), release dates,
 *           publisher, developer, players, rating, genres, families
 *   • Media: all types (wheel, box-2D/-3D, mixrbv1/v2, ss, disc, fanart, video…)
 *            stored as allMediaItems + mediaUrls map (best URL per type)
 *
 * Shows the AppToast ("Scraping Artwork" / "X of Y") while preloading images.
 *
 * Cache: localStorage under `etern:gs:{systemId}::{encodedRomName}`
 */

import { reactive } from 'vue'
import { ssApiParams } from './useScreenscraper'
import { useAppToast } from './useAppToast'
import { useMediaStorage } from './useMediaStorage'
import { scraperRegionRef, downloadManualsRef, downloadVideosRef, basicDataOnlyRef } from './useUserSettings'

const BASE = 'https://api.screenscraper.fr/api2'
const CACHE_PREFIX = 'etern:gs:'

// ── Media type lists (matches Flutter app's allowed/mandatory sets) ───────────

/** Image media types we preload into browser cache and count in progress. */
const IMAGE_MEDIA_TYPES = new Set([
  'wheel', 'wheel-hd', 'wheel-carbon', 'wheel-steel',
  'box-2D', 'box-2D-side', 'box-2D-back', 'box-3D', 'box-texture',
  'mixrbv2', 'mixrbv1',
  'ss', 'ss-reg', 'sstitle',
  'disc', 'support-texture',
  'fanart', 'screenmarquee', 'steamgrid',
])

/** All media types stored in the data model (images + video + manual). */
const ALLOWED_MEDIA_TYPES = new Set([
  ...IMAGE_MEDIA_TYPES,
  'video', 'video-normalized', 'manuel',
])

// ── Public types ─────────────────────────────────────────────────────────────

export interface ScrapedMediaItem {
  type:    string
  url:     string
  format?: string
  region?: string
  parent?: string
}

export interface ScrapedGameData {
  /** Screenscraper game ID */
  id: string
  /** All localised names, e.g. [{region:'wor',text:'Super Mario Bros.'}] */
  names: Array<{ region: string; text: string }>
  /** All localised synopses, e.g. [{langue:'en',text:'...'}] */
  descriptions: Array<{ langue: string; text: string }>
  /** All regional release dates, e.g. [{region:'wor',text:'1985-09-13'}] */
  releaseDates: Array<{ region: string; text: string }>
  publisher: string
  developer: string
  players: string
  /** Raw rating value, e.g. '3200' */
  rating: string
  /** Rating maximum, e.g. '5000' */
  ratingTotal: string
  genres:   Array<{ id: string; names: Array<{ langue: string; text: string }> }>
  families: Array<{ id: string; names: Array<{ langue: string; text: string }> }>
  /** Every allowed media entry from Screenscraper */
  allMediaItems: ScrapedMediaItem[]
  /** Best URL per media type (prefers wor > us > eu > jp) */
  mediaUrls: Record<string, string>
  ssSystemId:   string
  ssSystemName: string
  scrapedAt: number
}

// ── Region / language helpers ─────────────────────────────────────────────────

/** All regions supported by ScreenScraper, in display order. */
export const SS_REGIONS = [
  { code: 'wor', label: 'World'          },
  { code: 'us',  label: 'USA'            },
  { code: 'eu',  label: 'Europe'         },
  { code: 'br',  label: 'Brazil'         },
  { code: 'jp',  label: 'Japan'          },
  { code: 'fr',  label: 'France'         },
  { code: 'de',  label: 'Germany'        },
  { code: 'it',  label: 'Italy'          },
  { code: 'sp',  label: 'Spain'          },
  { code: 'uk',  label: 'United Kingdom' },
  { code: 'pt',  label: 'Portugal'       },
  { code: 'ca',  label: 'Canada'         },
  { code: 'au',  label: 'Australia'      },
  { code: 'kr',  label: 'Korea'          },
  { code: 'cn',  label: 'China'          },
  { code: 'asi', label: 'Asia'           },
  { code: 'ame', label: 'Americas'       },
  { code: 'mex', label: 'Mexico'         },
] as const

/** Maps ScreenScraper region code → primary description language. */
const SS_REGION_LANG: Record<string, string> = {
  wor: 'en', us: 'en', eu: 'en', uk: 'en', au: 'en', ca: 'en', asi: 'en', ame: 'en',
  br: 'pt', pt: 'pt',
  fr: 'fr',
  de: 'de',
  it: 'it',
  sp: 'es', mex: 'es',
  jp: 'ja',
  cn: 'zh',
  kr: 'ko',
}

/** Build the ordered region-preference list based on the user's preferred region. */
function _regionPref(): string[] {
  const r = scraperRegionRef.value ?? 'wor'
  if (r === 'wor') return ['wor', 'us', 'eu', 'jp', 'ss', '']
  return [r, 'wor', 'us', 'eu', 'jp', 'ss', '']
}

/** Build the ordered language-preference list derived from the user's preferred region. */
function _langPref(): string[] {
  const primary = SS_REGION_LANG[scraperRegionRef.value ?? 'wor'] ?? 'en'
  const base = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'zh', 'ko']
  if (primary === 'en') return base
  return [primary, ...base.filter(l => l !== primary)]
}


/** Pick the best localised text from a [{region,text}] array. */
export function ssRegionText(
  arr: Array<{ region: string; text: string }> | undefined,
  prefer?: string[],
): string {
  const pref = prefer ?? _regionPref()
  if (!arr?.length) return ''
  for (const reg of pref) {
    const found = arr.find(x => x.region === reg)
    if (found?.text) return found.text
  }
  return arr[0]?.text ?? ''
}

/** Pick the best localised text from a [{langue,text}] array. */
export function ssLangText(
  arr: Array<{ langue: string; text: string }> | undefined,
  prefer?: string[],
): string {
  const pref = prefer ?? _langPref()
  if (!arr?.length) return ''
  for (const lang of pref) {
    const found = arr.find(x => x.langue === lang)
    if (found?.text) return found.text
  }
  return arr[0]?.text ?? ''
}

/** Get a media URL by type from the mediaUrls map (or fallback to allMediaItems). */
export function ssMedia(data: ScrapedGameData | null, type: string): string {
  return data?.mediaUrls?.[type] ?? ''
}

/** Convert Screenscraper note text/total to a 0-5 float, or null. */
export function ssRating(data: ScrapedGameData | null): number | null {
  if (!data?.rating) return null
  const v = parseFloat(data.rating)
  if (isNaN(v) || v < 0) return null
  // ScreenScraper rating is out of 20 (same convention used in the Flutter app).
  // Use ratingTotal when present and valid, otherwise fall back to 20.
  const rawTotal = data.ratingTotal ? parseFloat(data.ratingTotal) : NaN
  const denominator = (!isNaN(rawTotal) && rawTotal > 0) ? rawTotal : 20
  return Math.round((v / denominator) * 5 * 10) / 10
}

// ── Cache ─────────────────────────────────────────────────────────────────────

function _cacheKey(systemId: string, romName: string) {
  return `${CACHE_PREFIX}${systemId}::${encodeURIComponent(romName)}`
}

function _readCache(systemId: string, romName: string): ScrapedGameData | null {
  try {
    const raw = localStorage.getItem(_cacheKey(systemId, romName))
    return raw ? (JSON.parse(raw) as ScrapedGameData) : null
  } catch { return null }
}

function _writeCache(systemId: string, romName: string, data: ScrapedGameData): void {
  try {
    localStorage.setItem(_cacheKey(systemId, romName), JSON.stringify(data))
  } catch { /* storage full */ }
}

// ── Per-game reactive state ───────────────────────────────────────────────────

const _scraping = reactive<Set<string>>(new Set())
const _errors   = reactive<Record<string, string>>({})

// ── Session-scoped blob URL cache ─────────────────────────────────────────────
// After blobs are fetched from IndexedDB they are exposed as blob:// URLs.
// Blob URLs survive SPA navigation (same document), so we cache them once per
// session and serve them instantly on subsequent page visits.
const _localUrls        = reactive<Record<string, string>>({})
const _resolveAttempted = new Set<string>()

/**
 * Returns the local blob URL for a media type (resolved from IndexedDB/FSA),
 * or falls back to the remote Screenscraper URL from the localStorage cache.
 * Reactive — Vue templates re-render automatically when the blob URL is ready.
 */
export function localMediaUrl(systemId: string, romName: string, type: string): string {
  return _localUrls[`${systemId}::${romName}::${type}`]
    || _readCache(systemId, romName)?.mediaUrls?.[type]
    || ''
}

/**
 * Like localMediaUrl but tries multiple types in priority order.
 * Returns the first local blob URL found, then the first available remote URL.
 */
export function localFirstMediaUrl(systemId: string, romName: string, ...types: string[]): string {
  for (const type of types) {
    const local = _localUrls[`${systemId}::${romName}::${type}`]
    if (local) return local
  }
  const cached = _readCache(systemId, romName)
  for (const type of types) {
    const remote = cached?.mediaUrls?.[type]
    if (remote) return remote
  }
  return ''
}

/**
 * Get the local blob URL for an individual allMediaItems entry (keyed by its
 * original URL). Falls back to the original URL so it is always safe to use.
 * Reactive — templates re-render when the blob URL becomes available.
 */
export function localItemUrl(originalUrl: string): string {
  if (!originalUrl) return ''
  return _localUrls[`item::${originalUrl}`] || originalUrl
}

function _key(systemId: string, romName: string) {
  return `${systemId}::${romName}`
}
/** Thrown when Screenscraper returns HTTP 430 (daily quota exceeded). */
class SsQuotaExceededError extends Error {
  constructor() { super('quota_exceeded') }
}
// ── API calls ─────────────────────────────────────────────────────────────────

function _buildUrl(path: string, extra: Record<string, string>): string {
  const url = new URL(`${BASE}/${path}`)
  Object.entries(ssApiParams(extra)).forEach(([k, v]) => url.searchParams.set(k, v))
  return url.toString()
}

async function _jeuInfosByRomnom(ssSystemId: number, romName: string): Promise<any | null> {
  const url = _buildUrl('jeuInfos.php', {
    systemeid:    String(ssSystemId),
    romnom:       romName,
    // Explicitly request videos and manuals — without these params screenscraper
    // may default to 0 and omit them from the medias array.
    maxvideosjeu: '3',
    maxmanuels:   '1',
  })
  const res = await fetch(url)
  if (res.status === 430) throw new SsQuotaExceededError()
  if (!res.ok) return null
  const json = await res.json()
  return json?.response?.jeu ?? null
}

async function _jeuInfosByGameId(gameId: string): Promise<any | null> {
  const url = _buildUrl('jeuInfos.php', {
    gameid:       gameId,
    maxvideosjeu: '3',
    maxmanuels:   '1',
  })
  const res = await fetch(url)
  if (res.status === 430) throw new SsQuotaExceededError()
  if (!res.ok) return null
  const json = await res.json()
  return json?.response?.jeu ?? null
}

async function _jeuRecherche(ssSystemId: number, searchTerm: string): Promise<string | null> {
  const url = _buildUrl('jeuRecherche.php', { systemeid: String(ssSystemId), recherche: searchTerm })
  const res = await fetch(url)
  if (res.status === 430) throw new SsQuotaExceededError()
  if (!res.ok) return null
  const json = await res.json()
  const list = json?.response?.jeux as Array<{ id: string }> | undefined
  return list?.[0]?.id ?? null
}

async function _getSSSystemId(systemId: string): Promise<number | null> {
  try {
    const res = await fetch(`/systems/${systemId}.json`)
    if (!res.ok) return null
    const data = await res.json()
    return data?.system?.ids?.screenscraper ?? data?.screenscraper_id ?? null
  } catch { return null }
}

// ── Data extraction ───────────────────────────────────────────────────────────

function _extractData(jeu: any): ScrapedGameData {
  const rawMedias: any[] = jeu.medias ?? []

  const allMediaItems: ScrapedMediaItem[] = rawMedias
    .filter(m => ALLOWED_MEDIA_TYPES.has(m.type))
    .map(m => ({
      type:   m.type   ?? '',
      url:    m.url    ?? '',
      format: m.format,
      region: m.region,
      parent: m.parent,
    }))

  // Best URL per type — prefers user's region > wor > us > eu > jp
  const mediaUrls: Record<string, string> = {}
  for (const type of new Set(allMediaItems.map(m => m.type))) {
    const matches = allMediaItems.filter(m => m.type === type)
    let chosen = ''
    for (const reg of _regionPref()) {
      const found = matches.find(m => (m.region ?? '') === reg)
      if (found?.url) { chosen = found.url; break }
    }
    if (!chosen && matches.length) chosen = matches[0].url
    if (chosen) mediaUrls[type] = chosen
  }

  return {
    id:           String(jeu.id ?? ''),
    names:        jeu.noms        ?? [],
    descriptions: jeu.synopsis    ?? [],
    releaseDates: jeu.dates       ?? [],
    publisher:    jeu.editeur?.text     ?? '',
    developer:    jeu.developpeur?.text ?? '',
    players:      jeu.joueurs?.text     ?? '',
    rating:       jeu.note?.text        ?? '',
    ratingTotal:  jeu.note?.total       ?? '',
    genres:       jeu.genres    ?? [],
    families:     jeu.familles  ?? [],
    allMediaItems,
    mediaUrls,
    ssSystemId:   String(jeu.systeme?.id   ?? ''),
    ssSystemName: String(jeu.systeme?.text ?? ''),
    scrapedAt:    Date.now(),
  }
}

// ── Image preloading ──────────────────────────────────────────────────────────

function _preloadImage(url: string): Promise<void> {
  return new Promise(resolve => {
    const img = new Image()
    img.onload  = () => resolve()
    img.onerror = () => resolve() // don't fail on 404 / auth-required images
    img.src = url
  })
}

// ── Dev proxy for neoclone.screenscraper.fr ───────────────────────────────────
// In the browser dev server, all media (images, videos, manuals) is served from
// neoclone.screenscraper.fr which has no CORS headers — fetch() is blocked.
// Vite's proxy at /ss-media → neoclone.screenscraper.fr transparently removes
// the CORS restriction in dev. On device (Capacitor / Tauri) native HTTP is
// used and CORS never applies, so the original URL is passed through unchanged.

function _resolveUrl(url: string): string {
  if (!import.meta.dev || typeof window === 'undefined') return url
  try {
    const u = new URL(url)
    if (u.hostname === 'neoclone.screenscraper.fr') {
      return '/ss-media' + u.pathname + u.search
    }
  } catch { /* invalid URL — use as-is */ }
  return url
}

// ── Public composable ─────────────────────────────────────────────────────────

export function useGameScraper() {
  // Capture toast reference during composable setup so HMR module reloads
  // don't disconnect it from the AppToast component's instance.
  const toast        = useAppToast()
  const mediaStorage = useMediaStorage()

  function isScraping(systemId: string, romName: string): boolean {
    return _scraping.has(_key(systemId, romName))
  }

  function getError(systemId: string, romName: string): string | undefined {
    return _errors[_key(systemId, romName)]
  }

  function getCached(systemId: string, romName: string): ScrapedGameData | null {
    return _readCache(systemId, romName)
  }

  /**
   * Resolve local blob URLs for the given types and store them in the session
   * cache. Safe to call repeatedly — skips types already attempted.
   */
  async function resolveLocalUrls(
    systemId: string,
    romName:  string,
    types:    string[],
  ): Promise<void> {
    const cached = _readCache(systemId, romName)
    if (!cached) return
    await Promise.all(types.map(async (type) => {
      const k = `${systemId}::${romName}::${type}`
      if (_resolveAttempted.has(k)) return
      _resolveAttempted.add(k)
      const item = cached.allMediaItems.find(m => m.type === type)
      if (!item?.url) return
      const blobUrl = await mediaStorage.readMedia(systemId, romName, item)
      if (blobUrl) _localUrls[k] = blobUrl
    }))
  }

  /**
   * Resolve ALL allMediaItems entries of the given types into blob URLs,
   * keyed by their original URL (for screenshot/artwork arrays).
   * Safe to call repeatedly — skips items already attempted.
   */
  async function resolveLocalItems(
    systemId: string,
    romName:  string,
    types:    string[],
  ): Promise<void> {
    const cached = _readCache(systemId, romName)
    if (!cached) return
    const items = cached.allMediaItems.filter(m => types.includes(m.type) && m.url)
    await Promise.all(items.map(async (item) => {
      const k = `item::${item.url}`
      if (_resolveAttempted.has(k)) return
      _resolveAttempted.add(k)
      const blobUrl = await mediaStorage.readMedia(systemId, romName, item)
      if (blobUrl) _localUrls[k] = blobUrl
    }))
  }

  /** Convenience: resolve every image type in one call. */
  async function resolveAllLocal(systemId: string, romName: string): Promise<void> {
    await Promise.all([
      resolveLocalUrls(systemId, romName, Array.from(IMAGE_MEDIA_TYPES)),
      resolveLocalItems(systemId, romName, Array.from(IMAGE_MEDIA_TYPES)),
    ])
  }

  async function scrapeGame(
    systemId: string,
    romName: string,
    force = false,
  ): Promise<ScrapedGameData | null> {
    const k = _key(systemId, romName)
    if (_scraping.has(k)) return _readCache(systemId, romName)

    if (!force) {
      const cached = _readCache(systemId, romName)
      if (cached) return cached
    }

    _scraping.add(k)
    delete _errors[k]

    const displayName = romName.replace(/\.[^.]+$/, '')
    toast.show('Scraping Artwork', displayName)

    try {
      const ssId = await _getSSSystemId(systemId)
      if (!ssId) {
        _errors[k] = 'No Screenscraper system ID for this system'
        toast.hide()
        return null
      }

      // Attempt 1: by ROM filename
      let jeu = await _jeuInfosByRomnom(ssId, romName)

      // Attempt 2: search by display name (strip extension + parenthetical tags)
      if (!jeu) {
        const searchTerm = romName
          .replace(/\.[^.]+$/, '')
          .replace(/\s*\(.*?\)/g, '')
          .replace(/\s*\[.*?\]/g, '')
          .replace(/[_\-]+/g, ' ')
          .trim()
        const gameId = await _jeuRecherche(ssId, searchTerm)
        if (gameId) jeu = await _jeuInfosByGameId(gameId)
      }

      if (!jeu) {
        _errors[k] = 'Game not found on Screenscraper'
        toast.hide()
        return null
      }

      const data = _extractData(jeu)

      // ── Download ALL media to local storage ───────────────────────────────
      // Images, videos, manuals — everything goes to the user's artwork folder
      // (or falls back to IndexedDB). Skips items already stored.
      // fetch() failures (CORS in dev, network errors) are silently ignored;
      // images also warm the browser HTTP cache for fast rendering.
      const mediaStorage   = useMediaStorage()
      const allDownloadable = data.allMediaItems.filter(m => m.url)

      // ── Respect user download preferences ──────────────────────────────────
      const BASIC_MEDIA = new Set(['box-2D', 'fanart', 'mixrbv2', 'mixrbv1', 'ss'])
      let downloadItems: typeof allDownloadable
      if (basicDataOnlyRef.value) {
        // Only keep the first item of each basic type
        const seen = new Set<string>()
        downloadItems = allDownloadable.filter(m => {
          if (!BASIC_MEDIA.has(m.type)) return false
          if (seen.has(m.type)) return false
          seen.add(m.type)
          return true
        })
      } else {
        downloadItems = allDownloadable
          .filter(m => downloadManualsRef.value || m.type !== 'manuel')
          .filter(m => downloadVideosRef.value  || (m.type !== 'video' && m.type !== 'video-normalized'))
      }

      const totalItems     = downloadItems.length
      let   savedCount     = 0

      if (totalItems > 0) {
        toast.update(`0 of ${totalItems}`, 0)

        await Promise.all(
          downloadItems.map(async (item) => {
            try {
              if (!await mediaStorage.hasMedia(systemId, romName, item)) {
                const res = await fetch(_resolveUrl(item.url))
                if (res.ok) {
                  await mediaStorage.saveMedia(systemId, romName, item, await res.blob())
                } else if (IMAGE_MEDIA_TYPES.has(item.type)) {
                  // CORS fallback: at minimum warm browser HTTP cache via <img>
                  await _preloadImage(item.url)
                }
              }
            } catch {
              if (IMAGE_MEDIA_TYPES.has(item.type)) {
                // Fallback for CORS-blocked images — still warm HTTP cache
                _preloadImage(item.url).catch(() => {})
              }
            } finally {
              savedCount++
              toast.update(`${savedCount} of ${totalItems}`, Math.round((savedCount / totalItems) * 99))
            }
          }),
        )
      }

      _writeCache(systemId, romName, data)
      // Pre-warm blob URL cache for ALL image types so subsequent renders
      // use local blobs instead of re-fetching from network.
      void resolveAllLocal(systemId, romName)
      toast.complete(
        'Scraping Artwork',
        `${savedCount} of ${totalItems} file${totalItems !== 1 ? 's' : ''} saved`,
      )
      return data
    } catch (e) {
      if (e instanceof SsQuotaExceededError) {
        toast.error('Daily scrape quota exceeded', 'Try again tomorrow')
      } else {
        _errors[k] = e instanceof Error ? e.message : 'Network error'
        toast.hide()
      }
      return null
    } finally {
      _scraping.delete(k)
    }
  }

  return { isScraping, getError, getCached, scrapeGame, resolveLocalUrls, resolveLocalItems, resolveAllLocal }
}

export default useGameScraper
