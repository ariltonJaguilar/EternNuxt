/**
 * playSession — transient module-level state used by /play. Avoids encoding
 * binary ROM data in URLs (which is impossible) and survives a single SPA
 * navigation from the game detail page to the player page.
 */

export interface GameMeta {
  title:        string
  description?: string
  coverUrl?:    string
  achievements?: {
    earned:    number
    total:     number
    points:    number
    lastDate?: string
  }
}

export interface PlaySession {
  systemId:   string
  core:       string
  romName:    string
  romBlob:    Blob
  systemName: string
  gameMeta?:  GameMeta
}

let _pending: PlaySession | null = null

export function setPlaySession(s: PlaySession): void { _pending = s }
export function takePlaySession(): PlaySession | null {
  const s = _pending
  _pending = null
  return s
}

// ── Per-game playtime persistence (localStorage) ──────────────────────────────
const _PT_PREFIX = 'etern:pt:'

function _ptKey(systemId: string, romName: string): string {
  return `${_PT_PREFIX}${systemId}:${romName}`
}

/** Total accumulated playtime for a game in milliseconds. */
export function getStoredPlaytime(systemId: string, romName: string): number {
  if (typeof localStorage === 'undefined') return 0
  try {
    const v = localStorage.getItem(_ptKey(systemId, romName))
    return v ? (parseInt(v, 10) || 0) : 0
  } catch { return 0 }
}

/** Add `ms` milliseconds to the stored total for a game. No-op if ms ≤ 0. */
export function addStoredPlaytime(systemId: string, romName: string, ms: number): void {
  if (ms <= 0 || typeof localStorage === 'undefined') return
  try {
    const current = getStoredPlaytime(systemId, romName)
    localStorage.setItem(_ptKey(systemId, romName), String(current + ms))
  } catch {}
}

/** Format milliseconds as a human-readable playtime string. Returns null for 0. */
export function formatPlaytime(ms: number): string | null {
  if (!ms) return null
  const total = Math.floor(ms / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`
  if (m > 0) return `${m}m`
  return `${s}s`
}
