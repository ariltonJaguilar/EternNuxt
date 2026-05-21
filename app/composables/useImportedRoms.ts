/**
 * useImportedRoms — manages individually imported ROM files on mobile.
 *
 * ROMs are copied into the app's Documents/ROMs/<systemId>/ directory via
 * @capacitor/filesystem, so they persist across launches without needing
 * external storage permissions.
 *
 * The manifest (list of filenames per system) is persisted in localStorage
 * under 'etern:imported-roms'.
 *
 * File picker uses @capawesome/capacitor-file-picker on Capacitor and the
 * native <input type="file"> fallback on web.
 */

import { ref, readonly }                                 from 'vue'
import { FilePicker }                                    from '@capawesome/capacitor-file-picker'
import { Filesystem as _capFilesystem, Directory as _capDirectory } from '@capacitor/filesystem'

const MANIFEST_KEY = 'etern:imported-roms'

// ── Module-level reactive manifest (shared across all composable instances) ───
// Using a module-level ref means all components share the same reactive state.
// Any call to writeManifest() updates this ref and triggers computed re-evaluation.
const _manifestRef = ref<ImportedRomManifest>({})

function _initManifest() {
  if (typeof window !== 'undefined') {
    try { _manifestRef.value = JSON.parse(localStorage.getItem(MANIFEST_KEY) ?? '{}') as ImportedRomManifest }
    catch { _manifestRef.value = {} }
  }
}
if (typeof window !== 'undefined') _initManifest()

/** Reactive read-only view of the persisted manifest. Use as a computed dependency. */
export const importedRomsManifest = readonly(_manifestRef)

// ── Types ─────────────────────────────────────────────────────────────────────

/** Filename-only manifest, persisted per systemId. */
export type ImportedRomManifest = Record<string, string[]>

/** Per-ROM metadata returned to the UI. */
export interface ImportedRomEntry {
  systemId: string
  name:     string
}

// ── Platform helpers ──────────────────────────────────────────────────────────

function isCapacitor(): boolean {
  try {
    const cap = (window as Record<string, unknown>).Capacitor as { isNativePlatform?: () => boolean } | undefined
    return cap?.isNativePlatform?.() === true
  } catch { return false }
}

// ── Manifest helpers ──────────────────────────────────────────────────────────

function readManifest(): ImportedRomManifest {
  if (typeof window === 'undefined') return {}
  try { return JSON.parse(localStorage.getItem(MANIFEST_KEY) ?? '{}') as ImportedRomManifest }
  catch { return {} }
}

function writeManifest(data: ImportedRomManifest): void {
  if (typeof window === 'undefined') return
  localStorage.setItem(MANIFEST_KEY, JSON.stringify(data))
  _manifestRef.value = { ...data }  // trigger Vue reactivity
}

// ── Base64 ↔ Blob helpers ─────────────────────────────────────────────────────

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload  = () => {
      const result = reader.result as string
      // Strip the "data:...;base64," prefix
      resolve(result.split(',')[1] ?? result)
    }
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

export function base64ToBlob(base64: string, mimeType = 'application/octet-stream'): Blob {
  const binary = atob(base64)
  const bytes  = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return new Blob([bytes], { type: mimeType })
}

// ── Filesystem helpers ────────────────────────────────────────────────────────

/** Writes a base64 string to Documents/ROMs/<systemId>/<filename>. */
async function writeRomFile(systemId: string, filename: string, base64: string): Promise<void> {
  await _capFilesystem.writeFile({
    path:      `ROMs/${systemId}/${filename}`,
    data:      base64,
    directory: _capDirectory.Documents,
    recursive: true,
  })
}

/** Returns the URI for Documents/ROMs/<systemId>/<filename>. */
export async function getImportedRomUri(systemId: string, filename: string): Promise<string | null> {
  try {
    const { uri } = await _capFilesystem.getUri({
      path:      `ROMs/${systemId}/${filename}`,
      directory: _capDirectory.Documents,
    })
    return uri
  } catch {
    return null
  }
}

/** Reads Documents/ROMs/<systemId>/<filename> and returns it as a Blob. */
export async function readImportedRomBlob(systemId: string, filename: string): Promise<Blob | null> {
  try {
    const { data } = await _capFilesystem.readFile({
      path:      `ROMs/${systemId}/${filename}`,
      directory: _capDirectory.Documents,
    })
    return base64ToBlob(data as string)
  } catch {
    return null
  }
}

/** Returns true if Documents/ROMs/<systemId>/<filename> exists. */
export async function importedRomExists(systemId: string, filename: string): Promise<boolean> {
  try {
    await _capFilesystem.stat({
      path:      `ROMs/${systemId}/${filename}`,
      directory: _capDirectory.Documents,
    })
    return true
  } catch {
    return false
  }
}

// ── Main composable ───────────────────────────────────────────────────────────

export function useImportedRoms() {

  /** List of filenames imported for a given system. */
  function getRoms(systemId: string): string[] {
    return readManifest()[systemId] ?? []
  }

  /** All imported ROMs across all systems as a flat list. */
  function getAllRoms(): ImportedRomEntry[] {
    const manifest = readManifest()
    return Object.entries(manifest).flatMap(([systemId, names]) =>
      names.map(name => ({ systemId, name })),
    )
  }

  /** Total count of imported ROMs for a system (used to merge into scan results). */
  function getCount(systemId: string): number {
    return getRoms(systemId).length
  }

  /**
   * Open the native file picker, pick one or more ROM files, copy them into
   * Documents/ROMs/<systemId>/ and register them in the manifest.
   *
   * @param systemId   e.g. "snes"
   * @param extensions e.g. ["smc","sfc","zip"]
   * @returns count of newly imported files (0 on cancel or error)
   */
  async function importFiles(systemId: string, extensions: string[]): Promise<number> {
    if (typeof window === 'undefined') return 0

    let files: Array<{ name: string; blob?: Blob; data?: string }> = []

    if (isCapacitor()) {
      // ── Capacitor: native picker ───────────────────────────────────────────
      try {
        const result = await FilePicker.pickFiles({
          multiple:  true,
          readData:  true,
        })
        files = (result.files ?? []).map(f => ({
          name: f.name,
          data: f.data, // base64
        }))
      } catch (e) {
        const msg = (e as { message?: string }).message ?? ''
        if (msg.toLowerCase().includes('cancel') || (e as Error).name === 'AbortError') return 0
        console.error('[useImportedRoms] FilePicker error:', e)
        return 0
      }
    } else {
      // ── Web: <input type="file"> fallback ──────────────────────────────────
      try {
        const picked = await new Promise<File[]>((resolve) => {
          const input = document.createElement('input')
          input.type = 'file'
          input.multiple = true
          if (extensions.length > 0) {
            input.accept = extensions.map(e => `.${e}`).join(',')
          }
          input.onchange = () => resolve(Array.from(input.files ?? []))
          input.oncancel = () => resolve([])
          input.click()
        })
        files = picked.map(f => ({ name: f.name, blob: f }))
      } catch {
        return 0
      }
    }

    if (files.length === 0) return 0

    const manifest  = readManifest()
    const existing  = new Set(manifest[systemId] ?? [])
    let imported    = 0

    for (const file of files) {
      if (!file.name) continue

      // Filter by extension if needed
      if (extensions.length > 0) {
        const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
        if (!extensions.includes(ext)) continue
      }

      try {
        let base64 = file.data
        if (!base64 && file.blob) {
          base64 = await blobToBase64(file.blob)
        }
        if (!base64) continue

        await writeRomFile(systemId, file.name, base64)
        existing.add(file.name)
        imported++
      } catch (e) {
        console.error(`[useImportedRoms] Failed to write ${file.name}:`, e)
      }
    }

    if (imported > 0) {
      manifest[systemId] = Array.from(existing)
      writeManifest(manifest)
    }

    return imported
  }

  /**
   * Delete a single imported ROM from the filesystem and manifest.
   */
  async function deleteRom(systemId: string, filename: string): Promise<void> {
    try {
      await _capFilesystem.deleteFile({
        path:      `ROMs/${systemId}/${filename}`,
        directory: _capDirectory.Documents,
      })
    } catch { /* file may already be gone */ }

    const manifest = readManifest()
    if (manifest[systemId]) {
      manifest[systemId] = manifest[systemId].filter(n => n !== filename)
      if (manifest[systemId].length === 0) delete manifest[systemId]
      writeManifest(manifest)
    }
  }

  return { getRoms, getAllRoms, getCount, importFiles, deleteRom }
}
