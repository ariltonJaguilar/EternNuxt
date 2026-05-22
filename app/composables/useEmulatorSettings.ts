/**
 * useEmulatorSettings — loads emulator definitions from system JSONs and
 * persists per-system emulator selections in localStorage.
 *
 * Mirrors the Flutter emulator_service logic:
 *  - loadEmulatorsForSystem(systemId, platformKey) → filters by platform
 *  - getSelectedEmulatorId / setSelectedEmulatorId → localStorage persistence
 *  - resolveEmulator() → priority: saved → default → first
 */

import { EJS_SUPPORTED_SYSTEMS, ejsUniqueId } from './useEmulatorJs'

const EMU_PREFIX = 'etern:emulator:'

// ── Types ─────────────────────────────────────────────────────────────────────

export interface EmulatorInfo {
  name:           string
  uniqueId:       string
  isDefault:      boolean
  isRaCompatible: boolean
  /** True for the synthetic EmulatorJS entry (runs in-app, no native launcher). */
  isEmulatorJs?:  boolean
  /** EmulatorJS core name (only set when `isEmulatorJs` is true). */
  ejsCore?:       string
}

export interface SystemEmulators {
  systemId:   string
  systemName: string
  shortName:  string
  colors:     string[]
  emulators:  EmulatorInfo[]
}

// ── Persistence ───────────────────────────────────────────────────────────────

export function getSelectedEmulatorId(systemId: string): string | null {
  try { return localStorage.getItem(`${EMU_PREFIX}${systemId}`) } catch { return null }
}

export function setSelectedEmulatorId(systemId: string, uniqueId: string): void {
  try { localStorage.setItem(`${EMU_PREFIX}${systemId}`, uniqueId) } catch {}
}

const EXE_PREFIX = 'etern:emulator:exe:'

/**
 * Get the user-configured absolute path for a specific emulator (by its
 * uniqueId). Returns null when the user hasn't picked a path yet — the
 * launch code will then fall back to the executable name from the system JSON.
 */
export function getEmulatorExecutablePath(uniqueId: string): string | null {
  try { return localStorage.getItem(`${EXE_PREFIX}${uniqueId}`) } catch { return null }
}

/** Persist (or clear, when path === null) the executable path for an emulator. */
export function setEmulatorExecutablePath(uniqueId: string, path: string | null): void {
  try {
    if (path === null) localStorage.removeItem(`${EXE_PREFIX}${uniqueId}`)
    else               localStorage.setItem(`${EXE_PREFIX}${uniqueId}`, path)
  } catch {}
}

// ── Loader ────────────────────────────────────────────────────────────────────

/**
 * Fetches /systems/{systemId}.json and returns the emulators available for
 * the given platformKey ('android' | 'ios' | 'macos' | 'windows' | 'linux').
 * Returns null if the system has no emulators for this platform.
 */
export async function loadEmulatorsForSystem(
  systemId: string,
  platformKey: string,
): Promise<SystemEmulators | null> {
  try {
    const res = await fetch(`/systems/${systemId}.json`)
    if (!res.ok) return null
    const data = await res.json()
    const raw: any[] = data.emulators ?? []
    const emulators: EmulatorInfo[] = raw
      .filter((e: any) => e.platforms && platformKey in e.platforms)
      .map((e: any) => ({
        name:           String(e.name ?? ''),
        uniqueId:       String(e.unique_id ?? ''),
        isDefault:      e.default === true,
        isRaCompatible: e.is_retroachievements_compatible === true,
      }))

    // Inject the synthetic EmulatorJS option at the top of the list when
    // this system is supported. It becomes the default (other defaults are
    // demoted) since EmulatorJS works on every platform out-of-the-box.
    const ejs = EJS_SUPPORTED_SYSTEMS[systemId]
    if (ejs) {
      for (const e of emulators) e.isDefault = false
      emulators.unshift({
        name:           ejs.label,
        uniqueId:       ejsUniqueId(systemId),
        isDefault:      true,
        isRaCompatible: false,
        isEmulatorJs:   true,
        ejsCore:        ejs.core,
      })
    }

    if (emulators.length === 0) return null
    return {
      systemId,
      systemName: String(data.system?.name ?? systemId),
      shortName:  String(data.system?.short_name ?? systemId.toUpperCase()),
      colors:     (data.system?.colors ?? []) as string[],
      emulators,
    }
  } catch { return null }
}

/**
 * Returns the effective emulator for a system, following the priority:
 * 1. Saved user selection (if still in the list)
 * 2. Emulator marked `default: true`
 * 3. First in the list
 */
export function resolveEmulator(
  emulators: EmulatorInfo[],
  savedId: string | null | undefined,
): EmulatorInfo | null {
  if (!emulators.length) return null
  if (savedId) {
    const found = emulators.find(e => e.uniqueId === savedId)
    if (found) return found
  }
  return emulators.find(e => e.isDefault) ?? emulators[0]!
}

/**
 * Loads ALL systems from /systems/index.json, filters by the current platform,
 * and returns a sorted list of SystemEmulators.
 * Fetches in parallel for speed.
 */
export async function loadAllSystemEmulators(platformKey: string): Promise<SystemEmulators[]> {
  const res = await fetch('/systems/index.json')
  if (!res.ok) return []
  const ids: string[] = await res.json()
  const settled = await Promise.allSettled(
    ids.map(id => loadEmulatorsForSystem(id, platformKey)),
  )
  const results: SystemEmulators[] = []
  for (const r of settled) {
    if (r.status === 'fulfilled' && r.value) results.push(r.value)
  }
  return results.sort((a, b) => a.systemName.localeCompare(b.systemName))
}
