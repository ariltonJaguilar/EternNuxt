/**
 * useFilePicker — cross-platform folder / file picker.
 *
 * Platform behaviour:
 *  - Tauri (desktop)   → native OS dialog via @tauri-apps/plugin-dialog
 *  - Capacitor Android → <input webkitdirectory> (native picker via WebView)
 *  - Web browser       → <input webkitdirectory> — returns display name only
 *                        (browsers don't expose the real FS path for security)
 *  - iOS               → skipped (handled separately with a dedicated screen)
 */

export interface PickedFolder {
  /** Absolute path (Tauri/Android) or the folder's display name (web). */
  path: string
  /** Human-readable folder name (last segment of path). */
  name: string
  /** Where the path came from — useful for display and persistence. */
  platform: 'tauri' | 'capacitor' | 'web'
}

function isTauri(): boolean {
  return typeof window !== 'undefined' && !!(window as Record<string, unknown>).__TAURI_INTERNALS__
}

function isCapacitorNative(): boolean {
  const cap = (window as Record<string, unknown>).Capacitor as { isNative?: boolean; getPlatform?: () => string } | undefined
  return !!cap?.isNative
}

function isIOS(): boolean {
  const cap = (window as Record<string, unknown>).Capacitor as { getPlatform?: () => string } | undefined
  return cap?.getPlatform?.() === 'ios'
}

/**
 * Opens a folder picker appropriate for the current platform.
 * Returns null if the user cancels or if the platform is iOS.
 */
export async function pickFolder(): Promise<PickedFolder | null> {
  if (typeof window === 'undefined') return null

  // ── iOS: skip (handled by a dedicated import screen) ───────────────────────
  if (isIOS()) return null

  // ── Tauri desktop: native OS dialog ────────────────────────────────────────
  if (isTauri()) {
    try {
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

  // ── Capacitor Android / Web: <input webkitdirectory> ───────────────────────
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    // webkitdirectory lets the user pick an entire folder
    input.setAttribute('webkitdirectory', '')
    // On Android/Chrome this opens the system file manager
    input.setAttribute('directory', '')

    input.addEventListener('change', () => {
      const files = input.files
      if (!files || files.length === 0) { resolve(null); return }

      // The folder path comes from the first file's webkitRelativePath
      // e.g. "MyROMs/snes/game.sfc" → folder = "MyROMs"
      const relativePath = files[0].webkitRelativePath
      const name = relativePath ? relativePath.split('/')[0] : files[0].name

      // On web we don't get an absolute path, so we store the display name
      // On Capacitor Android, the path may be more complete depending on the WebView
      const platform = isCapacitorNative() ? 'capacitor' : 'web'
      resolve({ path: name, name, platform })

      // Cleanup
      input.remove()
    })

    input.addEventListener('cancel', () => { resolve(null); input.remove() })

    // Must be attached to DOM to work reliably in some browsers
    input.style.display = 'none'
    document.body.appendChild(input)
    input.click()
  })
}
