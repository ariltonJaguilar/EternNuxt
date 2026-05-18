/**
 * useGameScraper — fetches per-game metadata from the Screenscraper API.
 *
 * Cache: localStorage under `etern:gs:{systemId}::{encodedRomName}`
 * Primary: jeuInfos.php (by romnom)
 * Fallback: jeuRecherche.php (by title) → jeuInfos.php (by gameid)
 */

import { reactive } from 'vue'
import { ssApiParams } from './useScreenscraper'

const BASE = 'https://api.screenscraper.fr/api2'
const CACHE_PREFIX = 'etern:gs:'

// ── Screenscraper response helpers ──────────────────────────────────────────

/** Pick the best localised name from a `[{region, text}]` array. */
export function ssRegionText(
  arr: Array<{ region: string; text: string }> | undefined,
  prefer = ['wor', 'us', 'eu', 'jp'],
): string {
  if (!arr?.length) return ''
  for (const reg of prefer) {
    const found = arr.find(x => x.region === reg)
    if (found?.text) return found.text
  }
  return arr[0]?.text ?? ''
}

/** Pick the best localised synopsis from a `[{langue, text}]` array. */
export function ssLangText(
  arr: Array<{ langue: string; text: string }> | undefined,
  prefer = ['en', 'fr', 'es', 'de'],
): string {
  if (!arr?.length) return ''
  for (const lang of prefer) {
    const found = arr.find(x => x.langue === lang)
    if (found?.text) return found.text
  }
  return arr[0]?.text ?? ''
}

/** Get a media URL of a given type, preferring specific regions. */
export function ssMediaUrl(
  medias: Array<{ type: string; url: string; region?: string }> | undefined,
  type: string,
  prefer = ['wor', 'us', 'eu', 'jp', 'ss'],
): string {
  if (!medias?.length) return ''
  const matches = medias.filter(m => m.type === type)
  if (!matches.length) return ''
  for (const reg of prefer) {
    const found = matches.find(m => m.region === reg)
    if (found?.url) return found.url
  }
  return matches[0]?.url ?? ''
}

/** Convert Screenscraper note → 0-5 float. */
export function ssRating(note: { text?: string; total?: string } | undefined): number | null {
  if (!note?.text || !note?.total) return null
  const v = parseFloat(note.text)
  const t = parseFloat(note.total)
  if (!t || isNaN(v) || isNaN(t)) return null
  return Math.round((v / t) * 5 * 10) / 10
}

// ── Cache ────────────────────────────────────────────────────────────────────

function _cacheKey(systemId: string, romName: string) {
  return `${CACHE_PREFIX}${systemId}::${encodeURIComponent(romName)}`
}

function _readCache(systemId: string, romName: string): any | null {
  try {
    const raw = localStorage.getItem(_cacheKey(systemId, romName))
    return raw ? JSON.parse(raw) : null
  } catch { return null }
}

function _writeCache(systemId: string, romName: string, data: any): void {
  try {
    localStorage.setItem(_cacheKey(systemId, romName), JSON.stringify(data))
  } catch { /* storage full */ }
}

// ── Per-game reactive state ──────────────────────────────────────────────────

const _scraping = reactive<Set<string>>(new Set())
const _errors   = reactive<Record<string, string>>({})

function _key(systemId: string, romName: string) {
  return `${systemId}::${romName}`
}

// ── API calls ────────────────────────────────────────────────────────────────

function _buildUrl(path: string, extra: Record<string, string>): string {
  const url = new URL(`${BASE}/${path}`)
  Object.entries(ssApiParams(extra)).forEach(([k, v]) => url.searchParams.set(k, v))
  return url.toString()
}

async function _jeuInfosByRomnom(ssSystemId: number, romName: string): Promise<any | null> {
  const url = _buildUrl('jeuInfos.php', {
    systemeid: String(ssSystemId),
    romnom:    romName,
  })
  const res = await fetch(url)
  if (!res.ok) return null
  const json = await res.json()
  return json?.response?.jeu ?? null
}

async function _jeuInfosByGameId(gameId: string): Promise<any | null> {
  const url = _buildUrl('jeuInfos.php', { gameid: gameId })
  const res = await fetch(url)
  if (!res.ok) return null
  const json = await res.json()
  return json?.response?.jeu ?? null
}

async function _jeuRecherche(ssSystemId: number, searchTerm: string): Promise<string | null> {
  const url = _buildUrl('jeuRecherche.php', {
    systemeid: String(ssSystemId),
    recherche: searchTerm,
  })
  const res = await fetch(url)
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
    // Different JSON schemas use different paths
    return (
      data?.system?.ids?.screenscraper ??
      data?.screenscraper_id ??
      null
    )
  } catch { return null }
}

// ── Public composable ────────────────────────────────────────────────────────

export function useGameScraper() {
  function isScraping(systemId: string, romName: string): boolean {
    return _scraping.has(_key(systemId, romName))
  }

  function getError(systemId: string, romName: string): string | undefined {
    return _errors[_key(systemId, romName)]
  }

  function getCached(systemId: string, romName: string): any | null {
    return _readCache(systemId, romName)
  }

  async function scrapeGame(
    systemId: string,
    romName: string,
    force = false,
  ): Promise<any | null> {
    const k = _key(systemId, romName)
    if (_scraping.has(k)) return _readCache(systemId, romName)

    if (!force) {
      const cached = _readCache(systemId, romName)
      if (cached) return cached
    }

    _scraping.add(k)
    delete _errors[k]

    try {
      const ssId = await _getSSSystemId(systemId)
      if (!ssId) {
        _errors[k] = 'No Screenscraper system ID for this system'
        return null
      }

      // Attempt 1: by ROM filename
      let jeu = await _jeuInfosByRomnom(ssId, romName)

      // Attempt 2: search by display name (strip extension + clean)
      if (!jeu) {
        const searchTerm = romName
          .replace(/\.[^.]+$/, '')
          .replace(/\s*\(.*?\)/g, '')
          .replace(/[_\-]+/g, ' ')
          .trim()
        const gameId = await _jeuRecherche(ssId, searchTerm)
        if (gameId) jeu = await _jeuInfosByGameId(gameId)
      }

      if (!jeu) {
        _errors[k] = 'Game not found on Screenscraper'
        return null
      }

      _writeCache(systemId, romName, jeu)
      return jeu
    } catch (e) {
      _errors[k] = e instanceof Error ? e.message : 'Network error'
      return null
    } finally {
      _scraping.delete(k)
    }
  }

  return { isScraping, getError, getCached, scrapeGame }
}

export default useGameScraper
