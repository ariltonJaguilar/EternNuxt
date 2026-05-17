/**
 * useFilesystem — placeholder for local ROM / asset filesystem access.
 *
 * Future integrations:
 *  - Desktop (Tauri):  `@tauri-apps/plugin-fs` for native FS access
 *  - Mobile (Capacitor): `@capacitor/filesystem` plugin
 *  - Web:              File System Access API (Chromium) or OPFS
 */

export interface GameFile {
  name:      string
  path:      string
  extension: string
  sizeBytes: number
  platform?: string // inferred from extension, e.g. 'NES', 'GBA'
}

const ROM_EXTENSIONS: Record<string, string> = {
  nes: 'NES',  sfc: 'SNES',  smc: 'SNES',
  gb:  'Game Boy',  gbc: 'Game Boy Color',  gba: 'Game Boy Advance',
  n64: 'Nintendo 64',  z64: 'Nintendo 64',  v64: 'Nintendo 64',
  nds: 'Nintendo DS',  '3ds': 'Nintendo 3DS',
  md:  'Mega Drive',  gen: 'Mega Drive',  smd: 'Mega Drive',
  iso: 'Disc',  bin: 'Disc',  cue: 'Disc',  chd: 'Disc',
  psx: 'PlayStation',  ps2: 'PlayStation 2',
}

export const useFilesystem = () => {
  const isScanning = ref(false)
  const lastError  = ref<string | null>(null)

  /**
   * Scan a directory for ROM files.
   * TODO: implement with @tauri-apps/plugin-fs (desktop) or @capacitor/filesystem (mobile).
   */
  async function scanRoms(directory?: string): Promise<GameFile[]> {
    isScanning.value = true
    lastError.value  = null
    try {
      console.info('[useFilesystem] scanRoms — not yet implemented', { directory })
      // Future implementation:
      // const { readDir } = await import('@tauri-apps/plugin-fs')
      // const entries = await readDir(directory ?? '~', { recursive: true })
      // return entries.filter(e => isRomFile(e.name)).map(toGameFile)
      return []
    } catch (err) {
      lastError.value = String(err)
      console.error('[useFilesystem] scanRoms error:', err)
      return []
    } finally {
      isScanning.value = false
    }
  }

  /**
   * List all known local games from previously scanned directories.
   * TODO: persist scan results in IndexedDB / SQLite via Capacitor or Tauri.
   */
  async function listLocalGames(): Promise<GameFile[]> {
    console.info('[useFilesystem] listLocalGames — not yet implemented')
    return []
  }

  /** Infer platform name from file extension. */
  function inferPlatform(filename: string): string {
    const ext = filename.split('.').pop()?.toLowerCase() ?? ''
    return ROM_EXTENSIONS[ext] ?? 'Unknown'
  }

  return { isScanning, lastError, scanRoms, listLocalGames, inferPlatform }
}
