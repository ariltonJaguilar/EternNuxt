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
  systemId: string
  core:     string
  romName:  string
  romBlob:  Blob
  gameMeta?: GameMeta
}

let _pending: PlaySession | null = null

export function setPlaySession(s: PlaySession): void { _pending = s }
export function takePlaySession(): PlaySession | null {
  const s = _pending
  _pending = null
  return s
}
