import { ref } from 'vue'

const RA_KEY  = 'etern:retroachievements'
const RA_BASE = 'https://retroachievements.org/API'

// Internal app API key — set VITE_RETROACHIEVEMENTS_API_KEY in .env
const _appKey = () => (import.meta.env as any).VITE_RETROACHIEVEMENTS_API_KEY ?? ''

type RaResult = { success: boolean; error?: string }

// ── Singleton state ───────────────────────────────────────────────────────────
const isRaLoggedIn     = ref(false)
const raLoggedUsername = ref<string | null>(null)
const raProfile        = ref<any | null>(null)
const raStoredApiKey   = ref('')
const isRaApiConnected = ref(false)

// Hydrate from localStorage on first import (client-only)
if (typeof localStorage !== 'undefined') {
  try {
    const raw = localStorage.getItem(RA_KEY)
    if (raw) {
      const s = JSON.parse(raw) as Record<string, unknown>
      if (s.isLoggedIn === true && typeof s.username === 'string') {
        isRaLoggedIn.value = true
        raLoggedUsername.value = s.username
        raProfile.value = (s.profile as any) ?? null
      }
      if (typeof s.apiKey === 'string' && s.apiKey) raStoredApiKey.value = s.apiKey
      if (s.isApiConnected === true) isRaApiConnected.value = true
    }
  } catch { /* corrupt storage — use defaults */ }
}

function _persist() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(RA_KEY, JSON.stringify({
        isLoggedIn:    isRaLoggedIn.value,
        username:      raLoggedUsername.value,
        profile:       raProfile.value,
        apiKey:        raStoredApiKey.value,
        isApiConnected: isRaApiConnected.value,
      }))
    }
  } catch { /* storage full or unavailable */ }
}

/** Resolved API key: prefer user-supplied, fall back to app key */
export function resolvedRaApiKey() {
  return raStoredApiKey.value || _appKey()
}

export async function loginRa(username: string): Promise<RaResult> {
  try {
    const key = resolvedRaApiKey()
    const url = `${RA_BASE}/API_GetUserProfile.php?u=${encodeURIComponent(username)}&y=${encodeURIComponent(key)}`
    const res = await fetch(url)
    if (!res.ok) return { success: false, error: 'Network error' }
    const data = await res.json() as Record<string, unknown> | null
    if (!data || typeof data.User !== 'string') {
      return { success: false, error: 'User not found' }
    }
    isRaLoggedIn.value = true
    raLoggedUsername.value = (data.User as string) || username
    raProfile.value = data
    _persist()
    return { success: true }
  } catch {
    return { success: false, error: 'Network error' }
  }
}

export function logoutRa() {
  isRaLoggedIn.value = false
  raLoggedUsername.value = null
  raProfile.value = null
  _persist()
}

export async function connectRaApiKey(apiKey: string): Promise<RaResult> {
  const username = raLoggedUsername.value
  try {
    const key = apiKey || _appKey()
    if (username) {
      const url = `${RA_BASE}/API_GetUserProfile.php?u=${encodeURIComponent(username)}&y=${encodeURIComponent(key)}`
      const res = await fetch(url)
      if (!res.ok) return { success: false, error: 'Invalid key' }
      const data = await res.json() as Record<string, unknown> | null
      if (!data?.User) return { success: false, error: 'Invalid key' }
    }
    raStoredApiKey.value = apiKey
    isRaApiConnected.value = true
    _persist()
    return { success: true }
  } catch {
    return { success: false, error: 'Network error' }
  }
}

export function disconnectRaApiKey() {
  isRaApiConnected.value = false
  raStoredApiKey.value = ''
  _persist()
}

// ── Per-game achievement fetching ────────────────────────────────────────────

export interface RaGameProgress {
  gameId:          string
  numAchievements: number
  numAwarded:      number
  points:          number
  pointsEarned:    number
}

/** In-memory game list cache (per session) — keyed by RA console ID */
const _raListCache = new Map<number, Array<{ ID: number; Title: string }>>()

async function _getRaConsoleId(systemId: string): Promise<number | null> {
  try {
    const res = await fetch(`/systems/${systemId}.json`)
    if (!res.ok) return null
    const data = await res.json()
    return data?.system?.ids?.retroachievements ?? null
  } catch { return null }
}

function _normalizeTitle(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function _cacheGameId(systemId: string, title: string, gameId: string) {
  try { localStorage.setItem(`etern:ra:gid:${systemId}:${_normalizeTitle(title).slice(0, 60)}`, gameId) } catch {}
}

function _getCachedGameId(systemId: string, title: string): string | null {
  try { return localStorage.getItem(`etern:ra:gid:${systemId}:${_normalizeTitle(title).slice(0, 60)}`) } catch { return null }
}

/**
 * Find the RA game ID for a given app systemId + game title.
 * First checks localStorage cache, then fetches the console's game list,
 * matches by normalised title, and caches the result.
 */
async function _resolveRaGameId(systemId: string, gameTitle: string): Promise<string | null> {
  const cached = _getCachedGameId(systemId, gameTitle)
  if (cached) return cached

  const consoleId = await _getRaConsoleId(systemId)
  if (!consoleId) return null

  const apiKey = resolvedRaApiKey()
  if (!apiKey) return null

  // Fetch game list (in-memory cache per session)
  let gameList = _raListCache.get(consoleId)
  if (!gameList) {
    try {
      const url = `${RA_BASE}/API_GetGameList.php?i=${consoleId}&y=${encodeURIComponent(apiKey)}`
      const res = await fetch(url)
      if (!res.ok) return null
      gameList = await res.json() as Array<{ ID: number; Title: string }>
      _raListCache.set(consoleId, gameList)
    } catch { return null }
  }

  // Exact normalized match first, then partial
  const normTarget = _normalizeTitle(gameTitle)
  let match = gameList.find(g => _normalizeTitle(g.Title) === normTarget)
  if (!match) {
    match = gameList.find(g => {
      const n = _normalizeTitle(g.Title)
      return n.includes(normTarget) || normTarget.includes(n)
    })
  }
  if (!match) return null

  const gameId = String(match.ID)
  _cacheGameId(systemId, gameTitle, gameId)
  return gameId
}

/**
 * Fetch achievement progress for the logged-in user for a specific game.
 * Returns null if not logged in, game not found, or request fails.
 */
export async function fetchGameAchievements(
  systemId: string,
  gameTitle: string,
): Promise<RaGameProgress | null> {
  const username = raLoggedUsername.value
  const apiKey   = resolvedRaApiKey()
  if (!isRaLoggedIn.value || !username || !apiKey) return null

  const gameId = await _resolveRaGameId(systemId, gameTitle)
  if (!gameId) return null

  try {
    const url = `${RA_BASE}/API_GetGameInfoAndUserProgress.php?u=${encodeURIComponent(username)}&g=${gameId}&y=${encodeURIComponent(apiKey)}`
    // Debug: log the exact RetroAchievements endpoint used to fetch game progress
    try { console.log('[RA] fetchGameAchievements URL:', url) } catch {}
    const res = await fetch(url)
    if (!res.ok) return null
    const data = await res.json()
    // Debug: log the full JSON response for inspection
    try { console.log('[RA] fetchGameAchievements response:', data) } catch {}
    // RA API's top-level PointsEarned is unreliable — compute from achievement list
    const achMap: Record<string, any> = data.Achievements ?? {}
    const achValues = Object.values(achMap)
    const totalPoints  = achValues.reduce((sum: number, a: any) => sum + Number(a.Points ?? 0), 0)
    const earnedPoints = achValues
      .filter((a: any) => !!(a.DateEarned || a.DateEarnedHardcore))
      .reduce((sum: number, a: any) => sum + Number(a.Points ?? 0), 0)
    return {
      gameId,
      numAchievements: Number(data.NumAchievements  ?? achValues.length),
      numAwarded:      Number(data.NumAwardedToUser  ?? 0),
      points:          totalPoints,
      pointsEarned:    earnedPoints,
    }
  } catch { return null }
}


export interface RaRecentGame {
  gameId:          string
  title:           string
  consoleName:     string
  imageIcon:       string   // full URL
  lastPlayed:      string   // ISO-like date string
  numAchievements: number   // total in game
  numAchieved:     number   // earned by user (softcore)
  score:           number   // points earned
  maxScore:        number   // possible score
}

/**
 * Fetch the logged-in user's recently played games from RetroAchievements.
 * @param count how many to return (default 20)
 */
export async function fetchRecentlyPlayedGames(count = 20): Promise<RaRecentGame[]> {
  const username = raLoggedUsername.value
  const apiKey   = resolvedRaApiKey()
  if (!isRaLoggedIn.value || !username || !apiKey) return []

  try {
    const url = `${RA_BASE}/API_GetUserRecentlyPlayedGames.php`
      + `?u=${encodeURIComponent(username)}&c=${count}&y=${encodeURIComponent(apiKey)}`
    const res = await fetch(url)
    if (!res.ok) return []
    const data = await res.json() as Array<Record<string, unknown>>
    if (!Array.isArray(data)) return []
    return data.map(g => ({
      gameId:          String(g.GameID ?? ''),
      title:           String(g.Title ?? ''),
      consoleName:     String(g.ConsoleName ?? ''),
      imageIcon:       `https://retroachievements.org${g.ImageIcon ?? ''}`,
      lastPlayed:      String(g.LastPlayed ?? ''),
      numAchievements: Number(g.NumPossibleAchievements ?? g.NumAchievements ?? 0),
      numAchieved:     Number(g.NumAchievedSoftcore ?? g.NumAchieved ?? 0),
      score:           Number(g.ScoreAchievedSoftcore ?? g.ScoreAchieved ?? 0),
      maxScore:        Number(g.PossibleScore ?? 0),
    }))
  } catch { return [] }
}

/** Silently re-fetches the logged-in user's RA profile to update avatar / username. */
export async function refreshRaProfile(): Promise<void> {
  if (!isRaLoggedIn.value || !raLoggedUsername.value) return
  try {
    const key = resolvedRaApiKey()
    const url = `${RA_BASE}/API_GetUserProfile.php?u=${encodeURIComponent(raLoggedUsername.value)}&y=${encodeURIComponent(key)}`
    const res = await fetch(url)
    if (!res.ok) return
    const data = await res.json() as Record<string, unknown> | null
    if (!data || typeof data.User !== 'string') return
    raLoggedUsername.value = data.User
    raProfile.value = data
    _persist()
  } catch { /* silent — use cached data if network unavailable */ }
}

export interface RaAchievement {
  id:                string
  title:             string
  description:       string
  points:            number
  badgeUrl:          string
  earnedAt:          string | null       // softcore unlock date
  earnedAtHardcore:  string | null       // hardcore unlock date
}

export interface RaGameAchievements {
  gameId:          string
  title:           string
  points:          number
  pointsEarned:    number
  numAchievements: number
  numAwarded:      number
  achievements:    RaAchievement[]
}

/**
 * Fetch full achievement list with per-user unlock status (softcore + hardcore).
 * Returns null if not logged in, game not found, or request fails.
 */
export async function fetchGameAchievementsDetailed(
  systemId: string,
  gameTitle: string,
): Promise<RaGameAchievements | null> {
  const username = raLoggedUsername.value
  const apiKey   = resolvedRaApiKey()
  if (!isRaLoggedIn.value || !username || !apiKey) return null

  const gameId = await _resolveRaGameId(systemId, gameTitle)
  if (!gameId) return null

  try {
    const url = `${RA_BASE}/API_GetGameInfoAndUserProgress.php`
      + `?u=${encodeURIComponent(username)}&g=${gameId}&y=${encodeURIComponent(apiKey)}`
    // Debug: log the exact RetroAchievements endpoint used to fetch full achievements + user progress
    try { console.log('[RA] fetchGameAchievementsDetailed URL:', url) } catch {}
    const res = await fetch(url)
    if (!res.ok) return null
    const data = await res.json()
    // Debug: log the full JSON response (achievements + user progress)
    try { console.log('[RA] fetchGameAchievementsDetailed response:', data) } catch {}

    const achMap: Record<string, any> = data.Achievements ?? {}
    const achievements: RaAchievement[] = Object.values(achMap).map((a: any) => ({
      id:               String(a.ID ?? ''),
      title:            String(a.Title ?? ''),
      description:      String(a.Description ?? ''),
      points:           Number(a.Points ?? 0),
      badgeUrl:         a.BadgeName
        ? `https://media.retroachievements.org/Badge/${a.BadgeName}.png`
        : '',
      earnedAt:         a.DateEarned          || null,
      earnedAtHardcore: a.DateEarnedHardcore  || null,
    }))

    // RA API does not include top-level Points/PointsEarned in all endpoint responses.
    // Compute from the achievement list to be reliable.
    const totalPoints  = achievements.reduce((sum, a) => sum + a.points, 0)
    const earnedPoints = achievements
      .filter(a => !!(a.earnedAt || a.earnedAtHardcore))
      .reduce((sum, a) => sum + a.points, 0)
    return {
      gameId,
      title:           String(data.Title        ?? ''),
      points:          totalPoints,
      pointsEarned:    earnedPoints,
      numAchievements: Number(data.NumAchievements   ?? achievements.length),
      numAwarded:      Number(data.NumAwardedToUser   ?? 0),
      achievements,
    }
  } catch { return null }
}

// ── Leaderboards ─────────────────────────────────────────────────────────────

export interface RaLeaderboard {
  id:          number
  title:       string
  description: string
  format:      string
  rankAsc:     boolean
  topUser:     string | null
  topScore:    string | null
}

export interface RaLeaderboardEntry {
  rank:  number
  user:  string
  score: string
  date:  string | null
}

export interface RaUserLeaderboardResult {
  lbId:  number
  rank:  number
  score: string
  date:  string | null
}

export async function fetchGameLeaderboards(
  systemId: string,
  gameTitle: string,
): Promise<RaLeaderboard[]> {
  const apiKey = resolvedRaApiKey()
  if (!apiKey) return []
  const gameId = await _resolveRaGameId(systemId, gameTitle)
  if (!gameId) return []
  try {
    const url = `${RA_BASE}/API_GetGameLeaderboards.php?i=${gameId}&y=${encodeURIComponent(apiKey)}&c=500`
    const res = await fetch(url)
    if (!res.ok) return []
    const data = await res.json()
    const results: any[] = Array.isArray(data) ? data : (data?.Results ?? [])
    return results.map((lb: any) => ({
      id:          Number(lb.ID ?? 0),
      title:       String(lb.Title ?? ''),
      description: String(lb.Description ?? ''),
      format:      String(lb.Format ?? ''),
      rankAsc:     !!lb.RankAsc,
      topUser:     lb.TopEntry?.User ?? null,
        topScore:    (lb.TopEntry?.FormattedScore ?? String(lb.TopEntry?.Score ?? '')) || null,
    }))
  } catch { return [] }
}

export async function fetchLeaderboardEntries(lbId: number): Promise<RaLeaderboardEntry[]> {
  const apiKey = resolvedRaApiKey()
  if (!apiKey) return []
  try {
    const url = `${RA_BASE}/API_GetLeaderboardEntries.php?i=${lbId}&y=${encodeURIComponent(apiKey)}&c=500`
    const res = await fetch(url)
    if (!res.ok) return []
    const data = await res.json()
    const results: any[] = Array.isArray(data) ? data : (data?.Results ?? [])
    const entries = results.map((e: any) => ({
      rank:  Number(e.Rank ?? 9999),
      user:  String(e.User ?? ''),
      score: String(e.FormattedScore ?? e.Score ?? ''),
      date:  (e.DateSubmitted ?? null) as string | null,
    }))
    entries.sort((a, b) => a.rank - b.rank)
    return entries
  } catch { return [] }
}

export async function fetchUserGameLeaderboards(
  systemId: string,
  gameTitle: string,
): Promise<RaUserLeaderboardResult[]> {
  const username = raLoggedUsername.value
  const apiKey   = resolvedRaApiKey()
  if (!isRaLoggedIn.value || !username || !apiKey) return []
  const gameId = await _resolveRaGameId(systemId, gameTitle)
  if (!gameId) return []
  try {
    const url = `${RA_BASE}/API_GetUserGameLeaderboards.php?i=${gameId}&u=${encodeURIComponent(username)}&y=${encodeURIComponent(apiKey)}&c=500`
    const res = await fetch(url)
    if (!res.ok) return []
    const data = await res.json()
    const results: any[] = Array.isArray(data) ? data : (data?.Results ?? [])
    return results
      .filter((lb: any) => lb.UserEntry)
      .map((lb: any) => ({
        lbId:  Number(lb.ID ?? 0),
        rank:  Number(lb.UserEntry?.Rank ?? 9999),
        score: String(lb.UserEntry?.FormattedScore ?? lb.UserEntry?.Score ?? ''),
        date:  (lb.UserEntry?.DateUpdated ?? null) as string | null,
      }))
  } catch { return [] }
}

export interface RaComment {
  user:      string
  text:      string
  submitted: string
}

export async function fetchGameComments(
  systemId: string,
  gameTitle: string,
): Promise<RaComment[]> {
  const apiKey = resolvedRaApiKey()
  if (!apiKey) return []
  const gameId = await _resolveRaGameId(systemId, gameTitle)
  if (!gameId) return []
  try {
    const url = `${RA_BASE}/API_GetComments.php?t=1&i=${gameId}&y=${encodeURIComponent(apiKey)}&c=500`
    const res = await fetch(url)
    if (!res.ok) return []
    const data = await res.json()
    const results: any[] = Array.isArray(data) ? data : (data?.Results ?? [])
    return results
      .filter((c: any) => String(c.User ?? '').toLowerCase() !== 'server')
      .map((c: any) => ({
        user:      String(c.User ?? ''),
        text:      String(c.CommentText ?? ''),
        submitted: String(c.Submitted ?? ''),
      }))
      .sort((a, b) => new Date(b.submitted).getTime() - new Date(a.submitted).getTime())
  } catch { return [] }
}

export async function fetchAchievementComments(achId: string): Promise<RaComment[]> {
  const apiKey = resolvedRaApiKey()
  if (!apiKey) return []
  try {
    const url = `${RA_BASE}/API_GetComments.php?t=2&i=${achId}&y=${encodeURIComponent(apiKey)}&c=500`
    try { console.log('[RA] fetchAchievementComments URL:', url) } catch {}
    const res = await fetch(url)
    if (!res.ok) { console.warn('[RA] fetchAchievementComments non-OK:', res.status); return [] }
    const data = await res.json()
    try { console.log('[RA] fetchAchievementComments raw data:', data) } catch {}
    const results: any[] = Array.isArray(data) ? data : (data?.Results ?? [])
    return results
      .filter((c: any) => String(c.User ?? '').toLowerCase() !== 'server')
      .map((c: any) => ({
        user:      String(c.User ?? ''),
        text:      String(c.CommentText ?? ''),
        submitted: String(c.Submitted ?? ''),
      }))
      .sort((a, b) => new Date(b.submitted).getTime() - new Date(a.submitted).getTime())
  } catch (e) { console.error('[RA] fetchAchievementComments error:', e); return [] }
}

export function useRetroAchievements() {
  return {
    isRaLoggedIn,
    raLoggedUsername,
    raProfile,
    raStoredApiKey,
    isRaApiConnected,
    resolvedRaApiKey,
    loginRa,
    logoutRa,
    connectRaApiKey,
    disconnectRaApiKey,
    refreshRaProfile,
    fetchRecentlyPlayedGames,
    fetchGameAchievementsDetailed,
    fetchGameLeaderboards,
    fetchLeaderboardEntries,
    fetchUserGameLeaderboards,
    fetchGameComments,
    fetchAchievementComments,
  }
}

export default useRetroAchievements
