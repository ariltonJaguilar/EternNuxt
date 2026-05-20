/**
 * useRomScanner — scans the ROM folder (local FSA + Google Drive) for known systems.
 *
 * System definitions are loaded from /public/systems/{id}.json at runtime.
 * The index of available systems is in /public/systems/index.json.
 *
 * ── Scan sources ──────────────────────────────────────────────────────────────
 *  Local (web/Capacitor): FileSystemDirectoryHandle stored in IndexedDB via useFilePicker.
 *  Local (Tauri):         @tauri-apps/plugin-fs (optional — skipped if not installed).
 *  Google Drive:          useGoogleDrive().listFolders / listFiles (if connected + folder set).
 *
 * ── Results ───────────────────────────────────────────────────────────────────
 *  Persisted in localStorage under 'etern:scan-results' after each completed scan.
 *  Reactive refs: isScanning, progress (0–100), message, results, done.
 */

import { loadHandle, restoreHandle } from './useFilePicker'
import { useGoogleDrive } from './useGoogleDrive'
import { useUserSettings } from './useUserSettings'
import { readDir as _tauriReadDir } from '@tauri-apps/plugin-fs'

// ── Types ─────────────────────────────────────────────────────────────────────

/** Shape of the raw JSON files in public/systems/{id}.json */
interface RawSystemFile {
  system: {
    id:         string
    name:       string
    short_name: string
    folders:    string[]
    extensions: string[]
    ids?: {
      screenscraper?:      number
      retroachievements?:  number
    }
    colors?: string[]
  }
  emulators?: unknown[]
}

/** Normalised system definition used internally by the scanner */
export interface SystemDef {
  id:                string
  name:              string
  short_name:        string
  folders:           string[]
  extensions:        string[]
  screenscraper_id?: number
  ra_id?:            number
  colors:            string[]
}

export interface ScanResult {
  systemId:   string
  systemName: string
  romCount:   number
  source:     'local' | 'drive'
}

export interface ScanSummary {
  scannedAt: string
  results:   ScanResult[]
}

const SCAN_KEY = 'etern:scan-results'

// ── Singleton reactive state ──────────────────────────────────────────────────

const _isScanning = ref(false)
const _progress   = ref(0)
const _message    = ref('')
const _results    = ref<ScanResult[]>([])
const _done       = ref(false)

// ── Helpers ───────────────────────────────────────────────────────────────────

async function fetchSystemIndex(): Promise<string[]> {
  try {
    const res = await fetch('/systems/index.json')
    if (!res.ok) return []
    return await res.json() as string[]
  } catch {
    return []
  }
}

async function fetchSystemDef(id: string): Promise<SystemDef | null> {
  try {
    const res = await fetch(`/systems/${id}.json`)
    if (!res.ok) return null
    const data = await res.json() as RawSystemFile
    const s = data.system
    return {
      id:               s.id,
      name:             s.name,
      short_name:       s.short_name ?? s.id.toUpperCase(),
      folders:          s.folders   ?? [],
      extensions:       s.extensions ?? [],
      screenscraper_id: s.ids?.screenscraper,
      ra_id:            s.ids?.retroachievements,
      colors:           s.colors ?? [],
    }
  } catch {
    return null
  }
}

/**
 * Count ROM files inside a FileSystemDirectoryHandle.
 * If extensions is empty, every file counts.
 */
async function countRomsInHandle(
  dirHandle: FileSystemDirectoryHandle,
  extensions: string[],
): Promise<number> {
  let count = 0
  try {
    for await (const [, entry] of dirHandle) {
      if (entry.kind === 'file') {
        const ext = entry.name.split('.').pop()?.toLowerCase() ?? ''
        if (extensions.length === 0 || extensions.includes(ext)) count++
      }
    }
  } catch { /* access denied or non-existent */ }
  return count
}

// ── Scanner ───────────────────────────────────────────────────────────────────

async function scanLocalFSA(
  romsHandle: FileSystemDirectoryHandle,
  systems: SystemDef[],
  onTick: (msg: string) => void,
): Promise<ScanResult[]> {
  const found: ScanResult[] = []
  console.group('[RomScanner] Local FSA scan')

  for (const sys of systems) {
    onTick(`Scanning local: ${sys.name}`)
    let matched = false

    for (const folder of sys.folders) {
      try {
        const subHandle = await (romsHandle as FileSystemDirectoryHandle).getDirectoryHandle(folder, { create: false })
        const count = await countRomsInHandle(subHandle, sys.extensions)
        if (count > 0) {
          found.push({ systemId: sys.id, systemName: sys.name, romCount: count, source: 'local' })
          console.log(`  ✓ ${sys.name}: ${count} ROMs  (folder "${folder}")`)
          matched = true
          break
        }
      } catch (err) {
        const name = (err as DOMException)?.name
        if (name && name !== 'NotFoundError') console.warn(`  ! ${sys.name} / "${folder}": ${name}`, err)
      }
    }

    if (!matched) console.log(`  – ${sys.name}: no matching folder found locally`)
  }

  console.groupEnd()
  return found
}

interface TauriDirEntry { name?: string | null; isFile: boolean; isDirectory: boolean }

async function scanLocalTauri(
  absolutePath: string,
  systems: SystemDef[],
  onTick: (msg: string) => void,
): Promise<ScanResult[]> {
  try {
    const readDir = _tauriReadDir
    const found: ScanResult[] = []
    console.group('[RomScanner] Local Tauri scan')
    console.log('  absolutePath:', absolutePath)

    for (const sys of systems) {
      onTick(`Scanning local: ${sys.name}`)
      let matched = false

      for (const folder of sys.folders) {
        try {
          const entries = await readDir(`${absolutePath}/${folder}`)
          const count = entries.filter((e) => {
            if (!e.name) return false
            if (e.isFile === false) return false  // explicitly a directory — skip
            const ext = e.name.split('.').pop()?.toLowerCase() ?? ''
            if (!ext || ext === e.name.toLowerCase()) return false // no extension = dir
            return sys.extensions.length === 0 || sys.extensions.includes(ext)
          }).length

          if (count > 0) {
            found.push({ systemId: sys.id, systemName: sys.name, romCount: count, source: 'local' })
            console.log(`  ✓ ${sys.name}: ${count} ROMs  (folder "${folder}")`)
            matched = true
            break
          }
        }
        catch (err) {
          const msg = err instanceof Error ? err.message : String(err)
          // "not allowed" / "scope" = permission issue; anything else = not found (normal)
          if (/allow|scope|forbid|denied/i.test(msg)) {
            console.error(`    [SCOPE ERROR] readDir blocked for "${absolutePath}/${folder}":`, msg)
          }
        }
      }

      if (!matched) console.log(`  – ${sys.name}: no matching folder in ${absolutePath}`)
    }

    // ── Flat-folder fallback ────────────────────────────────────────────────
    // If no system subfolders were found, the user may have ROMs dumped directly
    // in the root folder (e.g. ~/ROMs/game.nes). Scan the root and group by extension.
    if (found.length === 0) {
      onTick('Trying flat-folder scan…')
      try {
        const rootEntries = await readDir(absolutePath)
        const files = rootEntries.filter(e => {          if (!e.name || e.isFile === false) return false
          const ext = e.name.split('.').pop()?.toLowerCase() ?? ''
          return ext.length > 0 && ext !== e.name.toLowerCase()
        })

        if (files.length > 0) {
          console.log(`  Flat-folder fallback: ${files.length} file(s) in root`)
          // Build extension → first matching system map
          const extMap = new Map<string, SystemDef>()
          for (const sys of systems) {
            for (const ext of sys.extensions) {
              if (!extMap.has(ext)) extMap.set(ext, sys)
            }
          }
          const counts = new Map<string, number>()
          for (const file of files) {
            const ext = file.name!.split('.').pop()?.toLowerCase() ?? ''
            const sys = extMap.get(ext)
            if (sys) counts.set(sys.id, (counts.get(sys.id) ?? 0) + 1)
          }
          for (const [sysId, count] of counts) {
            const sys = systems.find(s => s.id === sysId)!
            found.push({ systemId: sys.id, systemName: sys.name, romCount: count, source: 'local' })
            console.log(`  ✓ [flat] ${sys.name}: ${count} ROM(s)`)
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        console.error('[RomScanner] Flat scan of root folder failed:', msg)
      }
    }

    console.groupEnd()
    return found

  }
  catch (e) {
    console.warn('[RomScanner] @tauri-apps/plugin-fs error:', e)
    for (const sys of systems) onTick(`Skipping local: ${sys.name}`)
    return []
  }
}

async function scanDrive(
  folderId: string,
  systems: SystemDef[],
  onTick: (msg: string) => void,
): Promise<ScanResult[]> {
  const { listFolders, listFiles } = useGoogleDrive()
  const found: ScanResult[] = []

  console.group('[RomScanner] Google Drive scan')

  try {
    const driveFolders = await listFolders(folderId)
    console.log(`  Root drive folder has ${driveFolders.length} subfolder(s)`)

    for (const sys of systems) {
      onTick(`Scanning Drive: ${sys.name}`)

      const match = driveFolders.find(df =>
        sys.folders.some(f => f.toLowerCase() === df.name.toLowerCase()),
      )

      if (!match) {
        console.log(`  – ${sys.name}: no Drive subfolder found`)
        continue
      }

      const files = await listFiles(match.id)
      const roms  = files.filter(f => {
        const ext = f.name.split('.').pop()?.toLowerCase() ?? ''
        return sys.extensions.length === 0 || sys.extensions.includes(ext)
      })

      if (roms.length > 0) {
        found.push({ systemId: sys.id, systemName: sys.name, romCount: roms.length, source: 'drive' })
        console.log(`  ✓ ${sys.name}: ${roms.length} ROMs on Drive  (folder "${match.name}")`)
      } else {
        console.log(`  – ${sys.name}: Drive folder "${match.name}" has no matching ROM files`)
      }
    }
  } catch (e) {
    console.warn('[RomScanner] Drive scan error:', e)
  }

  console.groupEnd()
  return found
}

// ── Public composable ─────────────────────────────────────────────────────────

/**
 * List every ROM filename for a given system from the configured local folder.
 * Returns an empty array if no folder is configured, the system folder is not
 * found, or the source is Google Drive (Drive ROMs aren't scraped locally).
 */
export async function listRomsForSystem(systemId: string): Promise<string[]> {
  const settings = useUserSettings()
  const folder   = settings.romsFolder.value
  if (!folder || folder.platform === 'drive') return []

  const def = await fetchSystemDef(systemId)
  if (!def) return []

  if (folder.platform === 'tauri' && folder.path) {
    try {
      const readDir = _tauriReadDir
      for (const f of def.folders) {
        try {
          const entries = await readDir(`${folder.path}/${f}`)
          const roms = entries
            .filter(e => {
              if (!e.name) return false
              if (e.isFile === false) return false
              const ext = e.name.split('.').pop()?.toLowerCase() ?? ''
              if (!ext || ext === e.name.toLowerCase()) return false
              return def.extensions.length === 0 || def.extensions.includes(ext)
            })
            .map(e => e.name!)
          if (roms.length > 0) return roms
        } catch { /* try next folder */ }
      }
    } catch { /* Tauri not available */ }
    return []
  }

  // FSA (web / Capacitor)
  const root = await restoreHandle('roms').catch(() => null)
  if (!root) return []

  for (const f of def.folders) {
    try {
      const sub = await root.getDirectoryHandle(f, { create: false })
      const roms: string[] = []
      for await (const [name, entry] of sub as unknown as AsyncIterable<[string, FileSystemHandle]>) {
        if (entry.kind === 'file') {
          const ext = name.split('.').pop()?.toLowerCase() ?? ''
          if (def.extensions.length === 0 || def.extensions.includes(ext)) roms.push(name)
        }
      }
      if (roms.length > 0) return roms
    } catch { /* try next folder */ }
  }
  return []
}

export function useRomScanner() {
  const gdrive   = useGoogleDrive()
  const settings = useUserSettings()

  async function scan(): Promise<ScanResult[]> {
    if (_isScanning.value) return _results.value

    _isScanning.value = true
    _done.value       = false
    _progress.value   = 0
    _message.value    = 'Loading system definitions…'
    _results.value    = []

    // ── 0. Request FSA permission NOW (user gesture still active) ───────────
    // Must happen before any await so Chrome's transient activation isn't lost.
    const romsPath = settings.romsFolder.value
    let fsaHandle: FileSystemDirectoryHandle | null = null
    if (romsPath?.platform !== 'tauri') {
      fsaHandle = await restoreHandle('roms').catch(() => null)
      if (fsaHandle)
        console.info('[RomScanner] FSA handle ready:', fsaHandle.name)
      else
        console.warn('[RomScanner] FSA: no handle in IDB or permission denied — local scan will be skipped')
    }

    // ── 1. Load system definitions ──────────────────────────────────────────
    const systemIds = await fetchSystemIndex()
    if (systemIds.length === 0) {
      _message.value    = 'No system definitions found in /systems/index.json'
      _isScanning.value = false
      _done.value       = true
      return []
    }

    const systemDefs = (
      await Promise.all(systemIds.map(fetchSystemDef))
    ).filter((s): s is SystemDef => s !== null)

    const hasDrive   = gdrive.isConnected.value && !!gdrive.folder.value
    const stepsTotal = systemDefs.length * (hasDrive ? 2 : 1)
    let   stepsDone  = 0

    function tick(msg: string) {
      stepsDone++
      _progress.value = Math.min(99, Math.round((stepsDone / stepsTotal) * 100))
      _message.value  = msg
    }

    // ── 2. Local scan ───────────────────────────────────────────────────────
    console.group('[RomScanner] Local scan — diagnosis')
    console.log('  romsPath:', JSON.stringify(romsPath))
    console.log('  platform field:', romsPath?.platform)
    console.log('  fsaHandle:', fsaHandle?.name ?? '(none)')
    console.groupEnd()

    if (romsPath?.platform === 'tauri' && romsPath.path) {
      // Tauri: try @tauri-apps/plugin-fs (optional)
      const localResults = await scanLocalTauri(romsPath.path, systemDefs, tick)
      _results.value.push(...localResults)
    } else if (fsaHandle) {
      // Web / Capacitor: File System Access API handle (permission already restored above)
      const localResults = await scanLocalFSA(fsaHandle, systemDefs, tick)
      _results.value.push(...localResults)
    } else {
      console.info('[RomScanner] No local handle — skipping local scan')
      for (const sys of systemDefs) tick(`Skipping local: ${sys.name}`)
    }

    // ── 3. Google Drive scan ────────────────────────────────────────────────
    console.group('[RomScanner] Drive scan — diagnosis')
    console.log('  gdrive.isConnected:', gdrive.isConnected.value)
    console.log('  gdrive.folder:', JSON.stringify(gdrive.folder.value))
    console.log('  hasDrive:', hasDrive)
    console.groupEnd()

    if (hasDrive && gdrive.folder.value) {
      // Exclude systems already found locally to avoid duplicates in the list
      const alreadyLocal = new Set(_results.value.map(r => r.systemId))
      const driveTargets = systemDefs.filter(s => !alreadyLocal.has(s.id))
      // Still tick for ALL systems so progress stays consistent
      const skippedSystems = systemDefs.filter(s => alreadyLocal.has(s.id))
      for (const sys of skippedSystems) tick(`Already found locally: ${sys.name}`)

      const driveResults = await scanDrive(gdrive.folder.value.id, driveTargets, tick)
      _results.value.push(...driveResults)
    }

    // ── 4. Summary ──────────────────────────────────────────────────────────
    const totalRoms    = _results.value.reduce((a, r) => a + r.romCount, 0)
    const totalSystems = _results.value.length

    console.group('[RomScanner] ── Summary ──')
    console.log(`  Systems detected: ${totalSystems}`)
    console.log(`  Total ROMs:       ${totalRoms}`)
    _results.value.forEach(r =>
      console.log(`  ${r.source === 'drive' ? '☁' : '💾'} ${r.systemName}: ${r.romCount} ROMs`),
    )
    console.groupEnd()

    // Persist to localStorage
    try {
      const summary: ScanSummary = {
        scannedAt: new Date().toISOString(),
        results:   _results.value,
      }
      localStorage.setItem(SCAN_KEY, JSON.stringify(summary))
    } catch { /* storage full */ }

    _progress.value   = 100
    _message.value    = `Found ${totalRoms} game${totalRoms !== 1 ? 's' : ''} across ${totalSystems} system${totalSystems !== 1 ? 's' : ''}.`
    _isScanning.value = false
    _done.value       = true

    return _results.value
  }

  /** Load the last persisted scan results without re-scanning. */
  function loadCached(): ScanSummary | null {
    try {
      const raw = localStorage.getItem(SCAN_KEY)
      return raw ? (JSON.parse(raw) as ScanSummary) : null
    } catch {
      return null
    }
  }

  return {
    isScanning: readonly(_isScanning),
    progress:   readonly(_progress),
    message:    readonly(_message),
    results:    readonly(_results),
    done:       readonly(_done),
    scan,
    loadCached,
    /**
     * Retrieve detailed list of game file names for a given systemId.
     * Attempts local FSA / Tauri and Drive depending on configuration.
     */
    async getSystemGames(systemId: string): Promise<Array<{ name: string; source: 'local' | 'drive' }>> {
      const def = await fetchSystemDef(systemId)
      if (!def) return []

      const out: Array<{ name: string; source: 'local' | 'drive' }> = []
      const romsPath = settings.romsFolder.value

      // Try local Tauri path
      if (romsPath?.platform === 'tauri' && romsPath.path) {
        try {
          const readDir = _tauriReadDir
          for (const folder of def.folders) {
            try {
              const entries = await readDir(`${romsPath.path}/${folder}`)
              for (const e of entries) {
                if (!e.name) continue
                if (e.isFile === false) continue
                const ext = e.name.split('.').pop()?.toLowerCase() ?? ''
                if (!ext || ext === e.name.toLowerCase()) continue
                if (def.extensions.length === 0 || def.extensions.includes(ext)) out.push({ name: e.name, source: 'local' })
              }
            } catch { /* ignore folder errors */ }
          }
        } catch { /* tauri not available */ }
      }

      // Try File System Access API handle (web / capacitor)
      if (romsPath?.platform !== 'tauri') {
        const handle = await restoreHandle('roms').catch(() => null)
        if (handle) {
          for (const folder of def.folders) {
            try {
              const sub = await handle.getDirectoryHandle(folder, { create: false })
              for await (const [, entry] of sub) {
                if (entry.kind !== 'file') continue
                const name = entry.name
                const ext = name.split('.').pop()?.toLowerCase() ?? ''
                if (def.extensions.length === 0 || def.extensions.includes(ext)) out.push({ name, source: 'local' })
              }
            } catch { /* ignore */ }
          }
        }
      }

      // Try Google Drive
      if (gdrive.isConnected.value && gdrive.folder.value) {
        try {
          const driveFolders = await gdrive.listFolders(gdrive.folder.value.id)
          const match = driveFolders.find(df => def.folders.some(f => f.toLowerCase() === df.name.toLowerCase()))
          if (match) {
            const files = await gdrive.listFiles(match.id)
            for (const f of files) {
              const ext = f.name.split('.').pop()?.toLowerCase() ?? ''
              if (def.extensions.length === 0 || def.extensions.includes(ext)) out.push({ name: f.name, source: 'drive' })
            }
          }
        } catch { /* ignore drive errors */ }
      }

      // Deduplicate by name
      const seen = new Set<string>()
      return out.filter(o => {
        if (seen.has(o.name)) return false
        seen.add(o.name)
        return true
      })
    },
  }
}
