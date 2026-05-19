/**
 * useMediaStorage — cross-platform storage for scraped media blobs.
 *
 * Backends (in priority order):
 *  1. User-chosen artwork folder
 *     - Tauri desktop  → native FS via @tauri-apps/plugin-fs  (absolute path)
 *     - Web / Capacitor → File System Access API              (FSA handle)
 *  2. IndexedDB fallback (when no folder is configured)
 *
 * File layout on disk:
 *  <artworkFolder>/<systemId>/<safe-rom-name>/<type>.<ext>
 *
 * Example:
 *  /Users/alice/games/artwork/7/Super Mario Bros (USA)/box-2D.jpg
 */

import { useUserSettings } from './useUserSettings'
import { loadHandle }      from './useFilePicker'
import { mediaCacheStore, mediaCacheGet, mediaCacheHas } from './useMediaCache'

// ── Minimal interface (avoids circular dep with useGameScraper) ───────────────

export interface MediaItem {
  type:    string
  url:     string
  format?: string
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Derive a file extension from a media item's format hint or URL. */
function _ext(item: MediaItem): string {
  if (item.format) return item.format.toLowerCase()
  const m = item.url.match(/\.(\w{2,5})(?:[?#]|$)/i)
  if (m) return m[1]!.toLowerCase()
  if (['video', 'video-normalized'].includes(item.type)) return 'mp4'
  if (item.type === 'manuel') return 'pdf'
  return 'jpg'
}

/** Make a filesystem-safe directory name from a ROM filename. */
function _safeDir(str: string): string {
  return str.replace(/\.[^.]+$/, '').replace(/[^\w\- .]/g, '_').slice(0, 120)
}

// ── FSA backend (Web / Capacitor) ─────────────────────────────────────────────

async function _fsaGameDir(
  root: FileSystemDirectoryHandle,
  systemId: string,
  romName: string,
  create: boolean,
): Promise<FileSystemDirectoryHandle | null> {
  try {
    const sysDir  = await root.getDirectoryHandle(String(systemId), { create })
    return await sysDir.getDirectoryHandle(_safeDir(romName), { create })
  } catch {
    return null
  }
}

async function _fsaWrite(
  root: FileSystemDirectoryHandle,
  systemId: string,
  romName: string,
  item: MediaItem,
  blob: Blob,
): Promise<void> {
  const dir = await _fsaGameDir(root, systemId, romName, true)
  if (!dir) return
  const fileHandle = await dir.getFileHandle(`${item.type}.${_ext(item)}`, { create: true })
  const writable   = await fileHandle.createWritable()
  await writable.write(blob)
  await writable.close()
}

async function _fsaRead(
  root: FileSystemDirectoryHandle,
  systemId: string,
  romName: string,
  item: MediaItem,
): Promise<Blob | null> {
  try {
    const dir = await _fsaGameDir(root, systemId, romName, false)
    if (!dir) return null
    const fileHandle = await dir.getFileHandle(`${item.type}.${_ext(item)}`)
    return await fileHandle.getFile()
  } catch {
    return null
  }
}

async function _fsaHas(
  root: FileSystemDirectoryHandle,
  systemId: string,
  romName: string,
  item: MediaItem,
): Promise<boolean> {
  try {
    const dir = await _fsaGameDir(root, systemId, romName, false)
    if (!dir) return false
    await dir.getFileHandle(`${item.type}.${_ext(item)}`)
    return true
  } catch {
    return false
  }
}

// ── Tauri backend ─────────────────────────────────────────────────────────────

function _tauriPath(
  basePath: string,
  systemId: string,
  romName: string,
  item: MediaItem,
): string {
  return `${basePath}/${systemId}/${_safeDir(romName)}/${item.type}.${_ext(item)}`
}

async function _tauriWrite(
  basePath: string,
  systemId: string,
  romName: string,
  item: MediaItem,
  blob: Blob,
): Promise<void> {
  const { writeFile, mkdir } = await import('@tauri-apps/plugin-fs')
  const dir = `${basePath}/${systemId}/${_safeDir(romName)}`
  await mkdir(dir, { recursive: true }).catch(() => {})
  await writeFile(_tauriPath(basePath, systemId, romName, item), new Uint8Array(await blob.arrayBuffer()))
}

async function _tauriRead(
  basePath: string,
  systemId: string,
  romName: string,
  item: MediaItem,
): Promise<Blob | null> {
  try {
    const { readFile } = await import('@tauri-apps/plugin-fs')
    const buf = await readFile(_tauriPath(basePath, systemId, romName, item))
    return new Blob([buf])
  } catch {
    return null
  }
}

async function _tauriHas(
  basePath: string,
  systemId: string,
  romName: string,
  item: MediaItem,
): Promise<boolean> {
  try {
    const { exists } = await import('@tauri-apps/plugin-fs')
    return await exists(_tauriPath(basePath, systemId, romName, item))
  } catch {
    return false
  }
}

// ── FSA handle cache (module-level, invalidated on folder path change) ────────

let _fsaHandle:    FileSystemDirectoryHandle | null = null
let _fsaHandleKey: string | null = null

async function _getFsaHandle(folderKey: string): Promise<FileSystemDirectoryHandle | null> {
  if (_fsaHandle && _fsaHandleKey === folderKey) return _fsaHandle
  _fsaHandle    = null
  _fsaHandleKey = null
  const handle  = await loadHandle('artwork')
  if (!handle) return null
  try {
    const perm = await handle.requestPermission({ mode: 'readwrite' })
    if (perm === 'granted') {
      _fsaHandle    = handle
      _fsaHandleKey = folderKey
      return _fsaHandle
    }
  } catch { /* permission denied */ }
  return null
}

// ── Public composable ─────────────────────────────────────────────────────────

export function useMediaStorage() {
  const us = useUserSettings()

  async function saveMedia(
    systemId: string,
    romName: string,
    item: MediaItem,
    blob: Blob,
  ): Promise<void> {
    const folder = us.artworkFolder.value

    if (folder?.platform === 'tauri' && folder.path) {
      await _tauriWrite(folder.path, systemId, romName, item, blob)
      return
    }

    if (folder?.platform === 'web-fsa' || folder?.platform === 'capacitor') {
      const handle = await _getFsaHandle(folder.path)
      if (handle) {
        await _fsaWrite(handle, systemId, romName, item, blob)
        return
      }
    }

    // Fallback: IndexedDB (keyed by original URL)
    await mediaCacheStore(item.url, blob)
  }

  async function readMedia(
    systemId: string,
    romName: string,
    item: MediaItem,
  ): Promise<string | null> {
    const folder = us.artworkFolder.value
    let blob: Blob | null = null

    if (folder?.platform === 'tauri' && folder.path) {
      blob = await _tauriRead(folder.path, systemId, romName, item)
    } else if (folder?.platform === 'web-fsa' || folder?.platform === 'capacitor') {
      const handle = await _getFsaHandle(folder.path)
      if (handle) blob = await _fsaRead(handle, systemId, romName, item)
    }

    // Fallback: IndexedDB
    if (!blob) blob = await mediaCacheGet(item.url)

    return blob ? URL.createObjectURL(blob) : null
  }

  async function hasMedia(
    systemId: string,
    romName: string,
    item: MediaItem,
  ): Promise<boolean> {
    const folder = us.artworkFolder.value

    if (folder?.platform === 'tauri' && folder.path) {
      return _tauriHas(folder.path, systemId, romName, item)
    }

    if (folder?.platform === 'web-fsa' || folder?.platform === 'capacitor') {
      const handle = await _getFsaHandle(folder.path)
      if (handle) return _fsaHas(handle, systemId, romName, item)
    }

    // Fallback: IndexedDB
    return mediaCacheHas(item.url)
  }

  return { saveMedia, readMedia, hasMedia }
}
