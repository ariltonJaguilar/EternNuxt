/**
 * playSession — transient module-level state used by /play. Avoids encoding
 * binary ROM data in URLs (which is impossible) and survives a single SPA
 * navigation from the game detail page to the player page.
 */

export interface PlaySession {
  systemId: string
  core:     string
  romName:  string
  romBlob:  Blob
}

let _pending: PlaySession | null = null

export function setPlaySession(s: PlaySession): void { _pending = s }
export function takePlaySession(): PlaySession | null {
  const s = _pending
  _pending = null
  return s
}
