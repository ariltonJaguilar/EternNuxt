/**
 * useRaGameLists — syncs RA game lists per system from the RetroAchievements API.
 *
 * Each system's game list is cached in localStorage under 'etern:ra-gl:{raId}'
 * and considered fresh for 7 days. Only games that have achievements are fetched
 * (API called with f=1&h=0 — achievements only, no hash list).
 *
 * ── Cache layout ───────────────────────────────────────────────────────────
 *  Key:   etern:ra-gl:{raId}
 *  Value: { fetched_at: ISO string, system_id: number, games: RaGame[] }
 *
 * ── Typical usage ──────────────────────────────────────────────────────────
 *  const raLists = useRaGameLists()
 *  await raLists.sync()                   // skip fresh caches (7-day TTL)
 *  await raLists.sync(true)               // force re-download everything
 *  raLists.getLocalGameList(7)            // read NES list from cache (raId=7)
 *  raLists.hasAchievements(7, 'Contra')   // boolean — title match
 */

import { resolvedRaApiKey } from './useRetroAchievements'

// ── Constants ─────────────────────────────────────────────────────────────────

const CACHE_PREFIX     = 'etern:ra-gl:'
const CACHE_EXPIRY_MS  = 7 * 24 * 60 * 60 * 1_000   // 7 days
const REQUEST_DELAY_MS = 300
const RA_BASE          = 'https://retroachievements.org/API'

// ── Types ─────────────────────────────────────────────────────────────────────

export interface RaGame {
  ID:              number
  Title:           string
  ConsoleID:       number
  ConsoleName:     string
  ImageIcon:       string
  NumAchievements: number
  Points:          number
  NumLeaderboards: number
  DateModified:    string
  ForumTopicID:    number
  [key: string]:   unknown
}

export interface RaGameListCache {
  fetched_at: string   // ISO UTC timestamp
  system_id:  number
  games:      RaGame[]
}

// ── Singleton reactive state ──────────────────────────────────────────────────

const _isSyncing   = ref(false)
const _progress    = ref(0)
const _message     = ref('')
const _syncedCount = ref(0)
const _failedCount = ref(0)
const _done        = ref(false)

// ── Cache helpers ─────────────────────────────────────────────────────────────

function cacheKey(raId: number): string {
  return `${CACHE_PREFIX}${raId}`
}

function readCached(raId: number): RaGameListCache | null {
  try {
    const raw = localStorage.getItem(cacheKey(raId))
    return raw ? (JSON.parse(raw) as RaGameListCache) : null
  } catch {
    return null
  }
}

function writeCached(raId: number, entry: RaGameListCache): void {
  try {
    localStorage.setItem(cacheKey(raId), JSON.stringify(entry))
  } catch { /* storage quota exceeded — tolerate gracefully */ }
}

function isCacheStale(entry: RaGameListCache): boolean {
  try {
    return Date.now() - new Date(entry.fetched_at).getTime() > CACHE_EXPIRY_MS
  } catch {
    return true
  }
}

// ── Fetch helpers ─────────────────────────────────────────────────────────────

async function fetchSystemIndex(): Promise<string[]> {
  try {
    const res = await fetch('/systems/index.json')
    return res.ok ? (await res.json() as string[]) : []
  } catch { return [] }
}

interface _SystemPartial { system?: { ids?: { retroachievements?: number } } }

async function fetchRaIdForSystem(systemId: string): Promise<{ systemId: string; raId: number } | null> {
  try {
    const res = await fetch(`/systems/${systemId}.json`)
    if (!res.ok) return null
    const data = await res.json() as _SystemPartial
    const raId = data?.system?.ids?.retroachievements ?? null
    return raId !== null ? { systemId, raId } : null
  } catch {
    return null
  }
}

async function fetchGameListFromApi(raId: number, apiKey: string): Promise<RaGame[] | null> {
  try {
    const url = `${RA_BASE}/API_GetGameList.php?i=${raId}&f=1&h=0&y=${encodeURIComponent(apiKey)}`
    const res = await fetch(url)
    if (!res.ok) {
      console.warn(`[RaGameLists] HTTP ${res.status} for raId=${raId}`)
      return null
    }
    const data: unknown = await res.json()
    return Array.isArray(data) ? (data as RaGame[]) : null
  } catch (e) {
    console.warn(`[RaGameLists] fetch error for raId=${raId}:`, e)
    return null
  }
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

// ── Public composable ─────────────────────────────────────────────────────────

export function useRaGameLists() {
  /**
   * Sync game lists for all systems with a retroachievements ID.
   * Skips systems whose cache is still fresh (< 7 days old).
   * Pass force=true to re-download all caches unconditionally.
   */
  async function sync(force = false): Promise<void> {
    if (_isSyncing.value) return

    const apiKey = resolvedRaApiKey()
    if (!apiKey) {
      console.warn('[RaGameLists] No RA API key — sync aborted.')
      return
    }

    _isSyncing.value   = true
    _done.value        = false
    _progress.value    = 0
    _syncedCount.value = 0
    _failedCount.value = 0
    _message.value     = 'Loading system definitions…'

    // ── 1. Discover all systems that have a retroachievements ID ─────────────
    const systemIds = await fetchSystemIndex()
    // Fetch all system JSONs in parallel — they are local static files
    const raEntries = (
      await Promise.all(systemIds.map(fetchRaIdForSystem))
    ).filter((e): e is { systemId: string; raId: number } => e !== null)

    if (raEntries.length === 0) {
      console.warn('[RaGameLists] No systems with retroachievements IDs found.')
      _message.value   = 'No RA systems found'
      _isSyncing.value = false
      _done.value      = true
      return
    }

    console.group(`[RaGameLists] Sync — ${raEntries.length} systems with RA IDs`)

    // ── 2. Download stale lists (sequential + polite delay) ──────────────────
    let step = 0
    for (const { systemId, raId } of raEntries) {
      step++
      _progress.value = Math.min(99, Math.round((step / raEntries.length) * 100))

      const cached = readCached(raId)
      if (!force && cached && !isCacheStale(cached)) {
        _message.value = `Skipping ${systemId} (cached)`
        console.log(`  ↷ ${systemId} (raId=${raId}): cache valid (${cached.games.length} games)`)
        continue
      }

      _message.value = `Syncing ${systemId}…`
      const games = await fetchGameListFromApi(raId, apiKey)

      if (games === null) {
        _failedCount.value++
        console.warn(`  ✗ ${systemId} (raId=${raId}): fetch failed`)
      } else {
        writeCached(raId, {
          fetched_at: new Date().toISOString(),
          system_id:  raId,
          games,
        })
        _syncedCount.value++
        console.log(`  ✓ ${systemId} (raId=${raId}): ${games.length} games with achievements`)
      }

      await delay(REQUEST_DELAY_MS)
    }

    console.groupEnd()
    console.log(`[RaGameLists] Done — synced ${_syncedCount.value}, failed ${_failedCount.value}`)

    _progress.value  = 100
    _message.value   = `RA lists: ${_syncedCount.value} updated, ${_failedCount.value} failed`
    _isSyncing.value = false
    _done.value      = true
  }

  /** Read the cached game list for a given RA system ID. Returns null if not cached. */
  function getLocalGameList(raId: number): RaGame[] | null {
    return readCached(raId)?.games ?? null
  }

  /**
   * Returns true if a game with the given title exists in the RA system
   * and has at least one achievement. Case-insensitive match.
   */
  function hasAchievements(raId: number, title: string): boolean {
    const games = getLocalGameList(raId)
    if (!games) return false
    const needle = title.toLowerCase()
    return games.some(g => g.Title.toLowerCase() === needle && g.NumAchievements > 0)
  }

  return {
    isSyncing:   readonly(_isSyncing),
    progress:    readonly(_progress),
    message:     readonly(_message),
    syncedCount: readonly(_syncedCount),
    failedCount: readonly(_failedCount),
    done:        readonly(_done),
    sync,
    getLocalGameList,
    hasAchievements,
  }
}
