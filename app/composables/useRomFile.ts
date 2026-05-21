/**
 * useRomFile — resolves a ROM (systemId + rom filename) to an actual byte
 * Blob that can be fed into EmulatorJS.
 *
 * Sources, in order of preference:
 *  1. Tauri desktop: read the file directly from the absolute path stored in
 *     the user's `romsFolder` setting via `@tauri-apps/plugin-fs`.
 *  2. Web / Capacitor: use the FileSystemDirectoryHandle previously stored in
 *     IndexedDB (see useFilePicker), walk into the system sub-folder and grab
 *     the file handle.
 *
 * Google Drive ROMs are not yet supported here — scan results only carry
 * counts today, not file IDs.
 */

import { restoreHandle }                              from './useFilePicker'
import { useUserSettings }                            from './useUserSettings'
import { useGoogleDrive, listFolders, listFiles, downloadDriveFile, type DriveDownloadProgress } from './useGoogleDrive'
import { readFile as _tauriReadFile, exists as _tauriExists } from '@tauri-apps/plugin-fs'
import { Filesystem as _capFilesystem, Directory as _capDirectory } from '@capacitor/filesystem'
import { contentUriToFilePath } from './useFilePicker'
import { storageReadFile, storageListDirectory } from './useStoragePlugin'
import { readImportedRomBlob, importedRomExists } from './useImportedRoms'

export interface RomLoadProgress {
  loaded: number
  total: number
  source: 'drive'
}

interface RawSystemFile {
  system: { folders?: string[] }
}

async function fetchSystemFolders(systemId: string): Promise<string[]> {
  try {
    const res = await fetch(`/systems/${systemId}.json`)
    if (!res.ok) return [systemId]
    const data = await res.json() as RawSystemFile
    const folders = data.system?.folders ?? []
    return folders.length ? folders : [systemId]
  } catch {
    return [systemId]
  }
}

async function loadFromTauri(absRoot: string, systemId: string, romName: string): Promise<Blob | null> {
  try {
    const readFile = _tauriReadFile
    const folders = await fetchSystemFolders(systemId)
    for (const folder of folders) {
      try {
        const bytes = await readFile(`${absRoot}/${folder}/${romName}`)
        // Cast through ArrayBufferLike to satisfy Blob signature
        return new Blob([bytes as unknown as BlobPart])
      } catch { /* try next folder */ }
    }
  } catch (e) {
    console.warn('[useRomFile] Tauri fs not available:', e)
  }
  return null
}

async function loadFromCapacitor(absRoot: string, systemId: string, romName: string): Promise<Blob | null> {
  // Content URI from SAF picker — use DocumentFile API via StoragePlugin.
  // @capacitor/filesystem cannot read via arbitrary paths on Android 11+ scoped storage,
  // but DocumentFile works with the SAF permission granted by ACTION_OPEN_DOCUMENT_TREE.
  if (absRoot.startsWith('content://')) {
    const folders = await fetchSystemFolders(systemId)
    for (const folder of folders) {
      const base64 = await storageReadFile(absRoot, `${folder}/${romName}`)
      if (base64) {
        const binary = atob(base64)
        const bytes  = new Uint8Array(binary.length)
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
        return new Blob([bytes])
      }
    }
    return null
  }

  // Absolute path fallback (older plugin versions / pre-SAF installs)
  const capRoot  = contentUriToFilePath(absRoot) ?? absRoot
  const extRoot  = '/storage/emulated/0'
  const relToExt = capRoot.startsWith(extRoot + '/') ? capRoot.slice(extRoot.length + 1) : null
  try {
    const folders = await fetchSystemFolders(systemId)
    for (const folder of folders) {
      const filePath = `${capRoot}/${folder}/${romName}`
      try {
        const result = await _capFilesystem.readFile({ path: filePath })
        const binary = atob(result.data as string)
        const bytes  = new Uint8Array(binary.length)
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
        return new Blob([bytes])
      } catch {
        // Fallback via Directory.ExternalStorage on Android 11+
        if (relToExt !== null) {
          try {
            const r2 = await _capFilesystem.readFile({ path: `${relToExt}/${folder}/${romName}`, directory: _capDirectory.ExternalStorage })
            const binary = atob(r2.data as string)
            const bytes  = new Uint8Array(binary.length)
            for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
            return new Blob([bytes])
          } catch { /* try next folder */ }
        }
      }
    }
  } catch (e) {
    console.warn('[useRomFile] Capacitor fs not available:', e)
  }
  return null
}

async function loadFromFSA(systemId: string, romName: string): Promise<Blob | null> {
  const root = await restoreHandle('roms').catch(() => null)
  if (!root) return null
  const folders = await fetchSystemFolders(systemId)
  for (const folder of folders) {
    try {
      const sub = await root.getDirectoryHandle(folder, { create: false })
      try {
        const fh = await sub.getFileHandle(romName, { create: false })
        const file = await fh.getFile()
        return file
      } catch {
        // Try case-insensitive match
        for await (const [name, entry] of sub as unknown as AsyncIterable<[string, FileSystemHandle]>) {
          if (entry.kind === 'file' && name.toLowerCase() === romName.toLowerCase()) {
            const fh = await sub.getFileHandle(name, { create: false })
            return await fh.getFile()
          }
        }
      }
    } catch { /* try next folder */ }
  }
  return null
}

export function useRomFile() {
  const settings = useUserSettings()

  async function loadRomBlob(
    systemId: string,
    romName: string,
    onProgress?: (p: RomLoadProgress) => void,
  ): Promise<Blob | null> {
    const folder = settings.romsFolder.value

    // 0. Check imported ROMs (files copied into Documents/ROMs/<systemId>/).
    const importedBlob = await readImportedRomBlob(systemId, romName)
    if (importedBlob) return importedBlob

    // 1. Try local source (Tauri readFile or FSA handle).
    let blob: Blob | null = null
    if (folder?.platform === 'tauri') {
      blob = await loadFromTauri(folder.path, systemId, romName)
    } else if (folder?.platform === 'capacitor') {
      blob = await loadFromCapacitor(folder.path, systemId, romName)
    } else if (folder) {
      blob = await loadFromFSA(systemId, romName)
    }
    if (blob) return blob

    // 2. Fall back to Google Drive — search the configured Drive folder for
    //    the system sub-directory and download the matching file.
    return loadFromDrive(systemId, romName, onProgress)
  }

  /**
   * Check if the ROM file exists in the local file system (Tauri or FSA).
   * Returns `true` when the ROM is found locally, the folder source is Drive,
   * or no folder is configured (so we never block a panel from opening).
   * Also returns `true` when Google Drive is connected with a folder configured
   * (Drive acts as a fallback source in loadRomBlob).
   * Only returns `false` when a local folder IS configured, Drive is not
   * available, and the file is definitively absent.
   */
  async function checkRomExists(systemId: string, romName: string): Promise<boolean> {
    // Imported ROMs are always considered present (stored in app sandbox)
    if (await importedRomExists(systemId, romName)) return true

    const folder = settings.romsFolder.value
    if (!folder || folder.platform === 'drive') return true   // Drive or unconfigured → assume present

    const folders = await fetchSystemFolders(systemId)

    // Helper: return true when Drive can serve as a fallback
    function driveAvailable(): boolean {
      const drive = useGoogleDrive()
      return drive.isConnected.value && !!drive.folder.value
    }

    if (folder.platform === 'tauri') {
      try {
        const exists = _tauriExists
        for (const f of folders) {
          if (await exists(`${folder.path}/${f}/${romName}`)) return true
        }
      } catch { return true }   // Tauri API unavailable → don't block
      return driveAvailable()
    }

    if (folder.platform === 'capacitor') {
      // Content URI from SAF: check via storageListDirectory (DocumentFile API)
      if (folder.path.startsWith('content://')) {
        try {
          for (const f of folders) {
            const files = await storageListDirectory(folder.path, f)
            if (files.some(fi => fi.type === 'file' && fi.name.toLowerCase() === romName.toLowerCase()))
              return true
          }
          return driveAvailable()
        } catch { return true }  // plugin unavailable → don't block
      }

      // Absolute path fallback
      const capPath  = contentUriToFilePath(folder.path) ?? folder.path
      const extRoot  = '/storage/emulated/0'
      const relToExt = capPath.startsWith(extRoot + '/') ? capPath.slice(extRoot.length + 1) : null
      try {
        for (const f of folders) {
          const filePath = `${capPath}/${f}/${romName}`
          try {
            await _capFilesystem.stat({ path: filePath })
            return true
          } catch {
            if (relToExt !== null) {
              try {
                await _capFilesystem.stat({ path: `${relToExt}/${f}/${romName}`, directory: _capDirectory.ExternalStorage })
                return true
              } catch { /* not found */ }
            }
          }
        }
      } catch { return true }   // plugin unavailable → don't block
      return driveAvailable()
    }

    // FSA (web / Capacitor)
    const root = await restoreHandle('roms').catch(() => null)
    if (!root) return true   // No handle → assume present
    for (const f of folders) {
      try {
        const sub = await root.getDirectoryHandle(f, { create: false })
        // Exact name match
        try {
          await sub.getFileHandle(romName, { create: false })
          return true
        } catch { /* try case-insensitive */ }
        // Case-insensitive fallback
        for await (const [name, entry] of sub as unknown as AsyncIterable<[string, FileSystemHandle]>) {
          if (entry.kind === 'file' && name.toLowerCase() === romName.toLowerCase()) return true
        }
      } catch { /* try next folder */ }
    }
    return driveAvailable()
  }

  return { loadRomBlob, checkRomExists }
}

// ── Google Drive fallback ─────────────────────────────────────────────────────

/**
 * Session-scoped cache: "systemId\x00romName" → Drive file ID.
 * Avoids redundant API calls when the user plays multiple games in one session.
 */
const _driveIdCache = new Map<string, string>()

async function findDriveFileId(systemId: string, romName: string): Promise<string | null> {
  const cacheKey = `${systemId}\x00${romName}`
  if (_driveIdCache.has(cacheKey)) return _driveIdCache.get(cacheKey)!

  const drive = useGoogleDrive()
  if (!drive.isConnected.value || !drive.folder.value) return null

  // 1. List Drive subfolders inside the user's configured Drive root folder.
  const driveFolders = await listFolders(drive.folder.value.id).catch(() => [])
  const candidates   = await fetchSystemFolders(systemId)

  const matchFolder = driveFolders.find(df =>
    candidates.some(f => f.toLowerCase() === df.name.toLowerCase()),
  )
  if (!matchFolder) return null

  // 2. Search files in that subfolder.
  const files = await listFiles(matchFolder.id).catch(() => [])
  const match = files.find(f => f.name.toLowerCase() === romName.toLowerCase())
  if (!match) return null

  _driveIdCache.set(cacheKey, match.id)
  return match.id
}

async function loadFromDrive(
  systemId: string,
  romName: string,
  onProgress?: (p: RomLoadProgress) => void,
): Promise<Blob | null> {
  try {
    const fileId = await findDriveFileId(systemId, romName)
    if (!fileId) return null
    const driveProgress = onProgress
      ? (p: DriveDownloadProgress) => onProgress({ loaded: p.loaded, total: p.total, source: 'drive' })
      : undefined
    return await downloadDriveFile(fileId, driveProgress)
  } catch { return null }
}
