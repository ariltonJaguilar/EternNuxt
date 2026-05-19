/**
 * useEmulatorJs — integration with EmulatorJS (https://emulatorjs.org).
 *
 * Strategy:
 *  - EmulatorJS itself (loader + UI assets) is fetched from the CDN
 *    `https://cdn.emulatorjs.org/stable/data/`.
 *  - Cores are downloaded on demand by the user (Settings → Emulators or
 *    auto-triggered when the user hits Play) and stored as Blobs inside
 *    IndexedDB so they work offline on every subsequent launch.
 *  - At launch time we materialise the cached blobs as blob: URLs and pass
 *    them to EmulatorJS via the global `EJS_paths` override so the loader
 *    uses the local copy instead of hitting the CDN again.
 *
 * Works on every platform Etern supports because EmulatorJS is pure web —
 * the same code runs in the browser, in the Capacitor WebView (Android/iOS)
 * and in the Tauri WebView (Windows/macOS/Linux).
 */

// ── Constants ────────────────────────────────────────────────────────────────

/** CDN base where EmulatorJS hosts its loader + cores. */
export const EJS_CDN_BASE = 'https://cdn.emulatorjs.org/stable/data/'

/**
 * EmulatorJS runtime files that are shared across all cores.
 * These are bundled together with every core download so that the whole
 * emulator can run fully offline once any core has been fetched.
 */
const EJS_RUNTIME_FILES = [
  'loader.js',
  'emulator.min.js',
  'emulator.min.css',
] as const

/** IDB key for a runtime file (namespaced to avoid collisions with core keys). */
function runtimeKey(name: string): string { return `runtime/${name}` }

/**
 * Core data files to download per core.
 *
 * The CDN only ships `.data` files — there is no per-core `.js` file.
 * Each core exists in two variants; EmulatorJS auto-selects at runtime:
 *   - `{core}-wasm.data`        — standard (no SharedArrayBuffer required)
 *   - `{core}-thread-wasm.data` — threaded (faster, needs COOP/COEP headers)
 *
 * We download both so the correct one is always available offline.
 */
function coreFiles(core: string): string[] {
  return [
    `cores/${core}-wasm.data`,
    `cores/${core}-thread-wasm.data`,
  ]
}

/** All download items (runtime + core) needed for fully-offline play. */
interface DlItem { key: string; url: string; name: string }
function allDownloadItems(core: string): DlItem[] {
  return [
    ...EJS_RUNTIME_FILES.map(f => ({ key: runtimeKey(f), url: EJS_CDN_BASE + f, name: f })),
    ...coreFiles(core).map(f  => ({ key: f,              url: EJS_CDN_BASE + f, name: f })),
  ]
}

// ── System → core mapping ────────────────────────────────────────────────────

/**
 * Map of system IDs (as used by Etern's /public/systems/*.json) to their
 * recommended EmulatorJS core. Systems not in this map are not supported by
 * EmulatorJS and won't get the option in the UI.
 */
export const EJS_SUPPORTED_SYSTEMS: Record<string, { core: string; label: string }> = {
  // Nintendo
  nes:    { core: 'fceumm',            label: 'EmulatorJS (FCEUmm)' },
  fc:     { core: 'fceumm',            label: 'EmulatorJS (FCEUmm)' },
  fds:    { core: 'fceumm',            label: 'EmulatorJS (FCEUmm)' },
  snes:   { core: 'snes9x',            label: 'EmulatorJS (Snes9x)' },
  sfc:    { core: 'snes9x',            label: 'EmulatorJS (Snes9x)' },
  satellaview: { core: 'snes9x',       label: 'EmulatorJS (Snes9x)' },
  n64:    { core: 'mupen64plus_next',  label: 'EmulatorJS (Mupen64Plus-Next)' },
  gb:     { core: 'gambatte',          label: 'EmulatorJS (Gambatte)' },
  gbc:    { core: 'gambatte',          label: 'EmulatorJS (Gambatte)' },
  gba:    { core: 'mgba',              label: 'EmulatorJS (mGBA)' },
  ds:     { core: 'melonds',           label: 'EmulatorJS (melonDS)' },
  vb:     { core: 'beetle_vb',         label: 'EmulatorJS (Beetle VB)' },

  // Sega
  sms:    { core: 'genesis_plus_gx',   label: 'EmulatorJS (Genesis Plus GX)' },
  md:     { core: 'genesis_plus_gx',   label: 'EmulatorJS (Genesis Plus GX)' },
  genesis:{ core: 'genesis_plus_gx',   label: 'EmulatorJS (Genesis Plus GX)' },
  gg:     { core: 'genesis_plus_gx',   label: 'EmulatorJS (Genesis Plus GX)' },
  sg1k:   { core: 'genesis_plus_gx',   label: 'EmulatorJS (Genesis Plus GX)' },
  scd:    { core: 'genesis_plus_gx',   label: 'EmulatorJS (Genesis Plus GX)' },
  '32x':  { core: 'picodrive',         label: 'EmulatorJS (PicoDrive)' },
  sat:    { core: 'yabause',           label: 'EmulatorJS (Yabause)' },

  // Sony
  ps1:    { core: 'mednafen_psx_hw',   label: 'EmulatorJS (Beetle PSX HW)' },
  psx:    { core: 'mednafen_psx_hw',   label: 'EmulatorJS (Beetle PSX HW)' },

  // Atari
  '2600': { core: 'stella2014',        label: 'EmulatorJS (Stella)' },
  '5200': { core: 'a5200',             label: 'EmulatorJS (a5200)' },
  '7800': { core: 'prosystem',         label: 'EmulatorJS (ProSystem)' },
  lynx:   { core: 'handy',             label: 'EmulatorJS (Handy)' },
  jag:    { core: 'virtualjaguar',     label: 'EmulatorJS (Virtual Jaguar)' },

  // NEC
  pce:    { core: 'mednafen_pce',      label: 'EmulatorJS (Beetle PCE)' },
  tg16:   { core: 'mednafen_pce',      label: 'EmulatorJS (Beetle PCE)' },
  pccd:   { core: 'mednafen_pce',      label: 'EmulatorJS (Beetle PCE)' },
  tgcd:   { core: 'mednafen_pce',      label: 'EmulatorJS (Beetle PCE)' },
  pcfx:   { core: 'mednafen_pcfx',     label: 'EmulatorJS (Beetle PC-FX)' },

  // SNK
  neogeo:    { core: 'fbneo',          label: 'EmulatorJS (FB Neo)' },
  ngp:       { core: 'mednafen_ngp',   label: 'EmulatorJS (Beetle NGP)' },
  ngpc:      { core: 'mednafen_ngp',   label: 'EmulatorJS (Beetle NGP)' },

  // Bandai
  ws:     { core: 'mednafen_wswan',    label: 'EmulatorJS (Beetle WonderSwan)' },
  wsc:    { core: 'mednafen_wswan',    label: 'EmulatorJS (Beetle WonderSwan)' },

  // Arcade
  arc:    { core: 'fbneo',             label: 'EmulatorJS (FB Neo)' },
  fbneo:  { core: 'fbneo',             label: 'EmulatorJS (FB Neo)' },
  mame:   { core: 'mame2003_plus',     label: 'EmulatorJS (MAME 2003 Plus)' },

  // Commodore
  c64:    { core: 'vice_x64sc',        label: 'EmulatorJS (VICE x64sc)' },
  vic20:  { core: 'vice_xvic',         label: 'EmulatorJS (VICE xvic)' },
  amiga:  { core: 'puae',              label: 'EmulatorJS (PUAE)' },

  // Misc
  '3do':  { core: 'opera',             label: 'EmulatorJS (Opera)' },
  cdi:    { core: 'same_cdi',          label: 'EmulatorJS (SAME CDi)' },
  cv:     { core: 'gearcoleco',        label: 'EmulatorJS (Gearcoleco)' },
  // pico8, intv (freeintv), msx (fmsx) are NOT available on the CDN.
}

/** Unique-id used in the emulator picker (per system). */
export function ejsUniqueId(systemId: string): string {
  return `emulatorjs.${systemId}`
}

/** Returns the EmulatorJS core for a given system or `null` if unsupported. */
export function ejsCoreForSystem(systemId: string): string | null {
  return EJS_SUPPORTED_SYSTEMS[systemId]?.core ?? null
}

/** Returns the EmulatorJS display label for a given system or `null`. */
export function ejsLabelForSystem(systemId: string): string | null {
  return EJS_SUPPORTED_SYSTEMS[systemId]?.label ?? null
}

/** True if EmulatorJS supports this system. */
export function isEjsSupported(systemId: string): boolean {
  return systemId in EJS_SUPPORTED_SYSTEMS
}

// ── IndexedDB cache for cores ────────────────────────────────────────────────

const IDB_NAME    = 'etern-ejs-cores'
const IDB_VERSION = 1
const IDB_STORE   = 'files'

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION)
    req.onupgradeneeded = () => { req.result.createObjectStore(IDB_STORE) }
    req.onsuccess = () => resolve(req.result)
    req.onerror   = () => reject(req.error)
  })
}

async function idbGet(key: string): Promise<Blob | null> {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const req = db.transaction(IDB_STORE, 'readonly').objectStore(IDB_STORE).get(key)
    req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null)
    req.onerror   = () => reject(req.error)
  })
}

async function idbPut(key: string, blob: Blob): Promise<void> {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const req = db.transaction(IDB_STORE, 'readwrite').objectStore(IDB_STORE).put(blob, key)
    req.onsuccess = () => resolve()
    req.onerror   = () => reject(req.error)
  })
}

async function idbDelete(key: string): Promise<void> {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const req = db.transaction(IDB_STORE, 'readwrite').objectStore(IDB_STORE).delete(key)
    req.onsuccess = () => resolve()
    req.onerror   = () => reject(req.error)
  })
}

async function idbKeys(): Promise<string[]> {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const req = db.transaction(IDB_STORE, 'readonly').objectStore(IDB_STORE).getAllKeys()
    req.onsuccess = () => resolve((req.result as IDBValidKey[]).map(k => String(k)))
    req.onerror   = () => reject(req.error)
  })
}

// ── Public API ───────────────────────────────────────────────────────────────

/** True if all required files for the given core are present in IDB. */
export async function isCoreCached(core: string): Promise<boolean> {
  try {
    const files = coreFiles(core)
    for (const f of files) {
      const blob = await idbGet(f)
      if (!blob) return false
    }
    return true
  } catch { return false }
}

export interface DownloadProgress {
  fileIndex: number      // 0-based
  fileCount: number
  fileName:  string
  loaded:    number      // bytes
  total:     number      // bytes (0 if unknown)
}

/**
 * Downloads and caches every file required by `core`, including the shared
 * EmulatorJS runtime (loader + emulator bundle + CSS). Already-cached files
 * are skipped, so repeated calls are cheap. `onProgress` reports byte-level
 * progress across all files.
 */
export async function downloadCore(
  core: string,
  onProgress?: (p: DownloadProgress) => void,
): Promise<void> {
  const items = allDownloadItems(core)
  for (let i = 0; i < items.length; i++) {
    const { key, url, name } = items[i]!
    if (await idbGet(key)) continue

    const res = await fetch(url, { cache: 'no-store' })
    if (!res.ok) throw new Error(`Failed to download ${url}: HTTP ${res.status}`)

    const total = Number(res.headers.get('content-length') ?? 0)
    if (onProgress && res.body) {
      const reader  = res.body.getReader()
      const chunks: Uint8Array[] = []
      let loaded = 0
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        if (value) {
          chunks.push(value)
          loaded += value.byteLength
          onProgress({ fileIndex: i, fileCount: items.length, fileName: name, loaded, total })
        }
      }
      await idbPut(key, new Blob(chunks))
    } else {
      const blob = await res.blob()
      await idbPut(key, blob)
      onProgress?.({ fileIndex: i, fileCount: items.length, fileName: name, loaded: blob.size, total: blob.size })
    }
  }
}

/** Removes all cached files for `core`. */
export async function deleteCore(core: string): Promise<void> {
  for (const f of coreFiles(core)) await idbDelete(f)
}

/** Returns the list of core names that have at least one file cached. */
export async function listCachedCores(): Promise<string[]> {
  const keys = await idbKeys()
  const out  = new Set<string>()
  for (const k of keys) {
    // keys are like 'cores/<core>-wasm.data'
    const m = /^cores\/(.+?)-wasm\.(?:data|js)$/.exec(k)
    if (m) out.add(m[1]!)
  }
  return [...out]
}

/**
 * Builds an `EJS_paths` map that points the EmulatorJS loader at the
 * locally-cached blob URLs for `core` AND the shared runtime assets.
 * Returns the map plus a cleanup function that revokes the blob URLs.
 */
export async function buildCorePaths(core: string): Promise<{
  paths:   Record<string, string>
  cleanup: () => void
}> {
  const paths: Record<string, string> = {}
  const urls: string[] = []

  // Core-specific files
  for (const f of coreFiles(core)) {
    const blob = await idbGet(f)
    if (!blob) continue
    const url = URL.createObjectURL(blob)
    urls.push(url)
    paths[f] = url
    paths[f.replace(/^cores\//, '')] = url   // bare-name fallback
  }

  // Shared runtime assets EJS fetches after loader bootstraps
  for (const name of ['emulator.min.js', 'emulator.min.css'] as const) {
    const blob = await idbGet(runtimeKey(name))
    if (!blob) continue
    const url = URL.createObjectURL(blob)
    urls.push(url)
    paths[name] = url
  }

  return {
    paths,
    cleanup: () => { for (const u of urls) URL.revokeObjectURL(u) },
  }
}

/**
 * Returns a blob: URL pointing to the cached `loader.js`, or `null` if it
 * hasn't been downloaded yet. The caller is responsible for revoking the URL.
 */
export async function buildLoaderBlobUrl(): Promise<string | null> {
  try {
    const blob = await idbGet(runtimeKey('loader.js'))
    if (!blob) return null
    return URL.createObjectURL(blob)
  } catch { return null }
}

// ── Reactive composable wrapper ──────────────────────────────────────────────

export function useEmulatorJs() {
  const isDownloading = ref(false)
  const lastError     = ref<string | null>(null)
  const progress      = ref<DownloadProgress | null>(null)
  /** Map of core → true when cached. Populated lazily by `refreshCacheStatus`. */
  const cachedCores   = ref<Record<string, boolean>>({})

  async function refreshCacheStatus(cores: string[]): Promise<void> {
    const out: Record<string, boolean> = { ...cachedCores.value }
    await Promise.all(cores.map(async (c) => {
      out[c] = await isCoreCached(c)
    }))
    cachedCores.value = out
  }

  async function ensureCore(core: string): Promise<boolean> {
    if (isDownloading.value) return false
    if (await isCoreCached(core)) {
      cachedCores.value = { ...cachedCores.value, [core]: true }
      return true
    }
    isDownloading.value = true
    lastError.value     = null
    progress.value      = null
    try {
      await downloadCore(core, (p) => { progress.value = p })
      cachedCores.value = { ...cachedCores.value, [core]: true }
      return true
    } catch (err) {
      lastError.value = err instanceof Error ? err.message : String(err)
      return false
    } finally {
      isDownloading.value = false
      progress.value      = null
    }
  }

  async function removeCore(core: string): Promise<void> {
    await deleteCore(core)
    cachedCores.value = { ...cachedCores.value, [core]: false }
  }

  return {
    isDownloading,
    lastError,
    progress,
    cachedCores,
    refreshCacheStatus,
    ensureCore,
    removeCore,
  }
}
