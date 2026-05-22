/**
 * useFilePicker — cross-platform folder picker.
 *
 * Platform behaviour:
 *  - Tauri (desktop)      → native OS dialog via @tauri-apps/plugin-dialog
 *                           → returns absolute path, no file reading involved
 *  - Web (modern)         → File System Access API (showDirectoryPicker)
 *                           → grants access to the ACTUAL folder on disk,
 *                             no files are copied or uploaded to memory
 *                           → handle is persisted in IndexedDB for future sessions
 *  - Capacitor Android    → File System Access API if available, otherwise
 *                           falls back to single-file <input> (no mass-upload)
 *  - iOS                  → returns null (dedicated screen handled separately)
 *
 * ── Why NOT <input webkitdirectory> ────────────────────────────────────────
 *  The webkitdirectory input reads every file into memory and triggers a
 *  browser "Upload N files?" warning. For a ROM folder with thousands of files
 *  this is slow, heavy, and misleading. The File System Access API avoids all
 *  of that — it works with the folder in-place on disk.
 */

import { FilePicker } from '@capawesome/capacitor-file-picker'

// ── Types ────────────────────────────────────────────────────────────────────

export interface PickedFolder {
  /** Absolute path (Tauri) or folder name (web/Capacitor — no real FS path). */
  path: string
  /** Human-readable folder name shown in the UI. */
  name: string
  /** Which platform/method was used. */
  platform: 'tauri' | 'web-fsa' | 'capacitor' | 'web-input'
  /**
   * The live FileSystemDirectoryHandle (web/Capacitor only).
   * Stored in IndexedDB so permission persists across sessions.
   * Not serialisable to JSON — export/import only stores the display name.
   */
  handle?: FileSystemDirectoryHandle
}

// ── Platform detection ────────────────────────────────────────────────────────

function isTauri(): boolean {
  return typeof window !== 'undefined' && !!(window as Record<string, unknown>).__TAURI_INTERNALS__
}

function isCapacitor(): boolean {
  return typeof window !== 'undefined'
    && !!(window as Record<string, unknown>).Capacitor
}

function isIOS(): boolean {
  const cap = (window as Record<string, unknown>).Capacitor as { getPlatform?: () => string } | undefined
  return cap?.getPlatform?.() === 'ios'
}

function isAndroid(): boolean {
  const cap = (window as Record<string, unknown>).Capacitor as { getPlatform?: () => string } | undefined
  return cap?.getPlatform?.() === 'android'
}

function hasFSA(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window
}

// ── Android content URI → real path ──────────────────────────────────────────
// ACTION_OPEN_DOCUMENT_TREE returns a content URI like:
//   content://com.android.externalstorage.documents/tree/primary%3AROMs
// @capacitor/filesystem uses Java's File class and can't handle content URIs.
// We decode the tree segment to get a usable absolute path.
export function contentUriToFilePath(uri: string): string | null {
  if (!uri.startsWith('content://')) return uri  // already a real path
  try {
    const match = uri.match(/\/tree\/([^/]+)/)
    if (!match) return null
    const treeId   = decodeURIComponent(match[1])
    const colonIdx = treeId.indexOf(':')
    if (colonIdx === -1) return null
    const volume   = treeId.substring(0, colonIdx)
    const relative = treeId.substring(colonIdx + 1)
    const base     = volume === 'primary' ? '/storage/emulated/0' : `/storage/${volume}`
    return relative ? `${base}/${relative}` : base
  } catch {
    return null
  }
}

// ── IndexedDB handle store ────────────────────────────────────────────────────
// FileSystemDirectoryHandle objects must live in IndexedDB — they cannot be
// JSON-serialised into localStorage. Storing them here lets the app reuse a
// previously-granted permission without making the user re-select every time.

const IDB_NAME    = 'etern-fsa'
const IDB_VERSION = 1
const IDB_STORE   = 'handles'

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION)
    req.onupgradeneeded = () => { req.result.createObjectStore(IDB_STORE) }
    req.onsuccess = () => resolve(req.result)
    req.onerror   = () => reject(req.error)
  })
}

export async function saveHandle(key: string, handle: FileSystemDirectoryHandle): Promise<void> {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx  = db.transaction(IDB_STORE, 'readwrite')
    const req = tx.objectStore(IDB_STORE).put(handle, key)
    req.onsuccess = () => resolve()
    req.onerror   = () => reject(req.error)
  })
}

export async function loadHandle(key: string): Promise<FileSystemDirectoryHandle | null> {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx  = db.transaction(IDB_STORE, 'readonly')
    const req = tx.objectStore(IDB_STORE).get(key)
    req.onsuccess = () => resolve((req.result as FileSystemDirectoryHandle) ?? null)
    req.onerror   = () => reject(req.error)
  })
}

/**
 * Tries to restore a previously-saved handle and re-request permission.
 * Returns null if not found or if the user denies.
 *
 * Uses queryPermission first (no user gesture needed) to avoid triggering
 * the permission prompt when permission was already granted in the same
 * session. Only falls back to requestPermission when the status is 'prompt'.
 */
export async function restoreHandle(key: string): Promise<FileSystemDirectoryHandle | null> {
  try {
    const handle = await loadHandle(key)
    if (!handle) return null
    // Check existing permission without requiring a user gesture.
    const current = await handle.queryPermission({ mode: 'readwrite' })
    if (current === 'granted') return handle
    // Status is 'prompt' — need user gesture to call requestPermission.
    const perm = await handle.requestPermission({ mode: 'readwrite' })
    return perm === 'granted' ? handle : null
  } catch {
    return null
  }
}

// ── Main picker ───────────────────────────────────────────────────────────────

/**
 * Opens a folder picker appropriate for the current platform.
 * Returns null if the user cancels or if the platform is iOS.
 */
export async function pickFolder(): Promise<PickedFolder | null> {
  if (typeof window === 'undefined') return null

  // ── iOS Capacitor: native document/folder picker via Files app ─────────────
  // showDirectoryPicker is not supported on iOS Safari/WebView.
  // @capawesome/capacitor-file-picker wraps UIDocumentPickerViewController
  // and supports pickDirectory() on iOS.
  if (isIOS() && isCapacitor()) {
    try {
      const result = await FilePicker.pickDirectory()
      if (!result?.path) return null
      const uri  = result.path
      const name = uri.replace(/\/+$/, '').split('/').filter(Boolean).pop() ?? 'ROMs'
      return { path: uri, name, platform: 'capacitor' }
    } catch (e) {
      if ((e as { message?: string }).message?.includes('cancel') ||
          (e as Error).name === 'AbortError') return null
      console.error('[useFilePicker] iOS pickDirectory error:', e)
      return null
    }
  }

  // ── Tauri desktop: real OS dialog → real absolute path ─────────────────────
  if (isTauri()) {    try {
      const { open } = await import('@tauri-apps/plugin-dialog')
      const result = await open({ directory: true, multiple: false })
      if (!result) return null
      const path = typeof result === 'string' ? result : (result as string[])[0]
      const name = path.split(/[/\\]/).filter(Boolean).pop() ?? path
      return { path, name, platform: 'tauri' }
    } catch (e) {
      console.error('[useFilePicker] Tauri dialog error:', e)
      return null
    }
  }

  // ── Android Capacitor: native folder picker via ACTION_OPEN_DOCUMENT_TREE ──
  // Android WebView does not support showDirectoryPicker.
  // @capawesome/capacitor-file-picker wraps the native document tree picker
  // and returns a real filesystem path.
  if (isAndroid() && isCapacitor()) {
    try {
      const result = await FilePicker.pickDirectory()
      if (!result?.path) return null
      const uri = result.path

      // Extract a display name from the content URI tree segment.
      // e.g. content://...docs/tree/primary%3AROMS  →  "ROMS"
      let name = 'ROMs'
      if (uri.startsWith('content://')) {
        const match = uri.match(/\/tree\/([^/]+)/)
        if (match) {
          const treeId   = decodeURIComponent(match[1])
          const colonIdx = treeId.indexOf(':')
          const relative = colonIdx >= 0 ? treeId.substring(colonIdx + 1) : treeId
          name = relative.split('/').filter(Boolean).pop() ?? relative
        }
      } else {
        // Already a real path (older plugin versions)
        name = uri.replace(/\/+$/, '').split('/').filter(Boolean).pop() ?? uri
      }

      // Store the raw content URI so the scanner can use DocumentFile API
      // (which works without MANAGE_EXTERNAL_STORAGE on Android 11+).
      return { path: uri, name, platform: 'capacitor' }
    } catch (e) {
      if ((e as { message?: string }).message?.includes('cancel') ||
          (e as Error).name === 'AbortError') return null
      console.error('[useFilePicker] Android pickDirectory error:', e)
      return null
    }
  }

  // ── Modern web / Capacitor: File System Access API ─────────────────────────
  // The browser accesses the folder in-place on disk — zero files are read
  // into memory, zero uploads happen, no "upload N files?" warning.
  if (hasFSA()) {
    try {
      type ShowDirPicker = (opts?: { mode?: string; id?: string }) => Promise<FileSystemDirectoryHandle>
      const handle = await (window as unknown as { showDirectoryPicker: ShowDirPicker })
        .showDirectoryPicker({ mode: 'readwrite', id: 'etern-folder' })
      const name     = handle.name
      const platform = isCapacitor() ? 'capacitor' : 'web-fsa'
      return { path: name, name, platform, handle }
    } catch (e) {
      if ((e as DOMException).name !== 'AbortError') {
        console.error('[useFilePicker] showDirectoryPicker error:', e)
      }
      return null // AbortError = user cancelled, that's fine
    }
  }

  // ── Last-resort fallback (old browsers without FSA) ────────────────────────
  // Single-file input to at least get a folder name — does NOT load files.
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type  = 'file'
    input.style.display = 'none'

    input.addEventListener('change', () => {
      const file = input.files?.[0]
      if (!file) { resolve(null); input.remove(); return }
      const rel  = (file as File & { webkitRelativePath?: string }).webkitRelativePath
      const name = rel ? rel.split('/')[0] : file.name
      resolve({ path: name, name, platform: 'web-input' })
      input.remove()
    })
    input.addEventListener('cancel', () => { resolve(null); input.remove() })
    document.body.appendChild(input)
    input.click()
  })
}

/**
 * Opens a native file picker restricted to executables (Tauri desktop only).
 * Returns the absolute path string, or null if the user cancels.
 *
 * Filters:
 *  - macOS  → .app bundles + all files
 *  - Windows → .exe + all files
 *  - Linux  → all files
 */
export async function pickExecutable(): Promise<string | null> {
  if (!isTauri()) return null
  try {
    const { open } = await import('@tauri-apps/plugin-dialog')
    const ua = navigator.userAgent.toLowerCase()
    const isWin = ua.includes('windows nt')
    const isMac = ua.includes('mac os x') || ua.includes('macintosh')

    const filters = isWin
      ? [{ name: 'Executable', extensions: ['exe'] }, { name: 'All files', extensions: ['*'] }]
      : isMac
        ? [{ name: 'Applications', extensions: ['app'] }, { name: 'All files', extensions: ['*'] }]
        : [{ name: 'All files', extensions: ['*'] }]

    const result = await open({ directory: false, multiple: false, filters })
    if (!result) return null
    return typeof result === 'string' ? result : (result as string[])[0] ?? null
  } catch (e) {
    console.error('[useFilePicker] pickExecutable error:', e)
    return null
  }
}
