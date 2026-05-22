/**
 * useStoragePlugin — TypeScript bridge to the native StoragePlugin.
 *
 * Provides:
 *  storageListDirectory(uri, childPath?): list files in a content:// tree URI
 *  storageOpenSettings():                open All Files Access settings for this app
 *
 * Both functions are no-ops outside of Android Capacitor (returns [] / void).
 */

import { registerPlugin } from '@capacitor/core'

interface StoragePluginDefinition {
  listDirectory(options: { uri: string; childPath?: string }): Promise<{ files: Array<{ name: string; type: string }> }>
  readFile(options: { uri: string; childPath: string }): Promise<{ data: string }>
  openManageStorageSettings(): Promise<void>
  launchIntent(options: {
    action?:   string
    package?:  string
    activity?: string
    dataUri?:  string
    filePath?: string
    mimeType?: string
    extras?:   Record<string, string>
  }): Promise<void>
}

const _native = registerPlugin<StoragePluginDefinition>('Storage')

function _isAndroidCapacitor(): boolean {
  try {
    const cap = (window as Record<string, unknown>).Capacitor as { isNativePlatform?: () => boolean; getPlatform?: () => string } | undefined
    return cap?.isNativePlatform?.() === true && cap?.getPlatform?.() === 'android'
  } catch {
    return false
  }
}

/**
 * List files inside a content:// tree URI, optionally navigating to a
 * sub-directory first (case-insensitive match per segment).
 *
 * Examples:
 *   storageListDirectory('content://...', 'a5200')
 *   storageListDirectory('content://...', 'ROMs/a5200')
 *   storageListDirectory('content://...')  // lists the root
 *
 * Returns an empty array when: not on Android, plugin unavailable,
 * child path not found, or any other error.
 */
export async function storageListDirectory(
  uri: string,
  childPath?: string,
): Promise<Array<{ name: string; type: string }>> {
  if (typeof window === 'undefined' || !_isAndroidCapacitor()) return []
  try {
    const result = await _native.listDirectory({ uri, childPath })
    return result.files
  } catch (e) {
    console.warn('[StoragePlugin] listDirectory failed:', e instanceof Error ? e.message : String(e))
    return []
  }
}

/**
 * Open the All Files Access (MANAGE_EXTERNAL_STORAGE) settings page for this app.
 * No-op outside of Android Capacitor.
 */
export async function storageOpenSettings(): Promise<void> {
  if (typeof window === 'undefined' || !_isAndroidCapacitor()) return
  try {
    await _native.openManageStorageSettings()
  } catch { /* ignore — settings already open or not available */ }
}

/**
 * Read a file inside a content:// tree URI via the DocumentFile API.
 * Returns base64-encoded content, or null when unavailable / not Android.
 *
 * @param uri       The tree URI returned by pickDirectory()
 * @param childPath Slash-separated path from the tree root, e.g. "snes/game.smc"
 */
export async function storageReadFile(uri: string, childPath: string): Promise<string | null> {
  if (typeof window === 'undefined' || !_isAndroidCapacitor()) return null
  try {
    const result = await _native.readFile({ uri, childPath })
    return result.data
  } catch (e) {
    console.warn('[StoragePlugin] readFile failed:', e instanceof Error ? e.message : String(e))
    return null
  }
}

/**
 * Launch an Android Intent — used to start external emulators (RetroArch, etc.).
 *
 * No-op outside Android Capacitor. Throws on failure so the caller can show
 * the user a meaningful error.
 */
export async function storageLaunchIntent(options: {
  action?:   string
  package?:  string
  activity?: string
  dataUri?:  string
  filePath?: string
  mimeType?: string
  extras?:   Record<string, string>
}): Promise<void> {
  if (typeof window === 'undefined' || !_isAndroidCapacitor()) {
    throw new Error('launchIntent is only available on Android (Capacitor).')
  }
  await _native.launchIntent(options)
}
