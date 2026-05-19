<script setup lang="ts">
/**
 * /play — EmulatorJS host page.
 *
 * Reads a PlaySession (rom blob + core + system) handed over by the game
 * detail page, configures the EJS_* globals, then loads the EmulatorJS
 * loader from the CDN. Locally-cached cores are served from IndexedDB via
 * blob URLs through `EJS_paths`.
 *
 * SSR is disabled — everything depends on `window`.
 */

import { ref, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { takePlaySession, type PlaySession } from '~/composables/usePlaySession'
import { EJS_CDN_BASE, buildCorePaths, buildLoaderBlobUrl, isCoreCached, downloadCore, type DownloadProgress } from '~/composables/useEmulatorJs'

definePageMeta({ ssr: false })

const router = useRouter()

const status        = ref<'preparing' | 'downloading' | 'launching' | 'running' | 'error' | 'missing'>('preparing')
const errorMessage  = ref<string | null>(null)
const dlProgress    = ref<DownloadProgress | null>(null)

let _romBlobUrl:    string | null = null
let _loaderBlobUrl: string | null = null
let _coreCleanup:   (() => void) | null = null
const session = ref<PlaySession | null>(null)

function exit() {
  void router.back()
}

async function startEmulator(s: PlaySession) {
  status.value = 'preparing'
  errorMessage.value = null

  // 1. Make sure the core is downloaded.
  if (!(await isCoreCached(s.core))) {
    status.value = 'downloading'
    try {
      await downloadCore(s.core, (p) => { dlProgress.value = p })
    } catch (err) {
      status.value = 'error'
      errorMessage.value = err instanceof Error ? err.message : String(err)
      return
    }
  }

  // 2. Materialise cached blobs as URLs the EJS loader can fetch.
  const { paths, cleanup } = await buildCorePaths(s.core)
  _coreCleanup = cleanup

  // 3. Materialise the ROM blob.
  _romBlobUrl = URL.createObjectURL(s.romBlob)

  // 4. Configure EmulatorJS globals.
  const w = window as unknown as Record<string, unknown>
  w.EJS_player        = '#game'
  w.EJS_gameUrl       = _romBlobUrl
  w.EJS_core          = s.core
  w.EJS_pathtodata    = EJS_CDN_BASE
  w.EJS_startOnLoaded = true
  w.EJS_gameName      = s.romName.replace(/\.[^.]+$/, '')
  w.EJS_paths         = paths
  w.EJS_Buttons       = { exit: true }
  // Useful diagnostics in dev:
  w.EJS_DEBUG_XX      = false

  // 5. Resolve loader URL — prefer the cached offline copy, fall back to CDN.
  _loaderBlobUrl = await buildLoaderBlobUrl()
  const loaderSrc = _loaderBlobUrl ?? `${EJS_CDN_BASE}loader.js`

  // 6. Inject the loader script.
  status.value = 'launching'
  const existing = document.getElementById('ejs-loader-script') as HTMLScriptElement | null
  if (existing) existing.remove()

  await new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.id    = 'ejs-loader-script'
    script.src   = loaderSrc
    script.async = true
    script.onload  = () => resolve()
    script.onerror = () => {
      // If the cached blob URL failed for some reason, retry from CDN once.
      if (loaderSrc !== `${EJS_CDN_BASE}loader.js`) {
        const fallback = document.createElement('script')
        fallback.id    = 'ejs-loader-script'
        fallback.src   = `${EJS_CDN_BASE}loader.js`
        fallback.async = true
        fallback.onload  = () => resolve()
        fallback.onerror = () => reject(new Error('Failed to load EmulatorJS loader'))
        script.replaceWith(fallback)
      } else {
        reject(new Error('Failed to load EmulatorJS loader from CDN'))
      }
    }
    document.body.appendChild(script)
  }).then(
    () => { status.value = 'running' },
    (err) => {
      status.value = 'error'
      errorMessage.value = err instanceof Error ? err.message : String(err)
    },
  )
}

onMounted(() => {
  const s = takePlaySession()
  if (!s) {
    status.value = 'missing'
    return
  }
  session.value = s
  void startEmulator(s)
})

onBeforeUnmount(() => {
  if (_romBlobUrl)    URL.revokeObjectURL(_romBlobUrl)
  if (_loaderBlobUrl) URL.revokeObjectURL(_loaderBlobUrl)
  if (_coreCleanup)   _coreCleanup()

  // Tear down EmulatorJS so a subsequent launch starts fresh.
  const w = window as unknown as Record<string, unknown>
  const ejs = w.EJS_emulator as { callEvent?: (e: string) => void; destroy?: () => void } | undefined
  try { ejs?.callEvent?.('exit') } catch { /* ignore */ }
  try { ejs?.destroy?.() } catch { /* ignore */ }
  for (const key of [
    'EJS_player', 'EJS_gameUrl', 'EJS_core', 'EJS_pathtodata', 'EJS_startOnLoaded',
    'EJS_gameName', 'EJS_paths', 'EJS_Buttons', 'EJS_DEBUG_XX', 'EJS_emulator',
  ]) delete w[key]
  const script = document.getElementById('ejs-loader-script')
  if (script) script.remove()
  const host = document.getElementById('game')
  if (host) host.innerHTML = ''
})
</script>

<template>
  <main class="play-page">
    <button class="play-exit" type="button" @click="exit" aria-label="Exit">✕</button>

    <!-- EmulatorJS attaches its UI here. -->
    <div id="game" class="play-host" />

    <!-- Overlays -->
    <div v-if="status === 'preparing'" class="play-overlay">
      <div class="play-spinner" />
      <p>Preparing…</p>
    </div>

    <div v-else-if="status === 'downloading'" class="play-overlay">
      <div class="play-spinner" />
      <p>Downloading core…</p>
      <p v-if="dlProgress" class="play-overlay-sub">
        {{ dlProgress.fileName }}
        — {{ Math.round((dlProgress.loaded / Math.max(1, dlProgress.total)) * 100) }}%
      </p>
    </div>

    <div v-else-if="status === 'launching'" class="play-overlay">
      <div class="play-spinner" />
      <p>Loading EmulatorJS…</p>
    </div>

    <div v-else-if="status === 'missing'" class="play-overlay play-overlay--error">
      <p>No game to play.</p>
      <button class="play-retry" type="button" @click="exit">Back</button>
    </div>

    <div v-else-if="status === 'error'" class="play-overlay play-overlay--error">
      <p>Could not start the emulator.</p>
      <p v-if="errorMessage" class="play-overlay-sub">{{ errorMessage }}</p>
      <button class="play-retry" type="button" @click="exit">Back</button>
    </div>
  </main>
</template>

<style scoped>
.play-page {
  position: fixed;
  inset: 0;
  background: #000;
  z-index: 9999;
  display: flex;
  align-items: stretch;
  justify-content: stretch;
}
.play-host {
  flex: 1;
  width: 100%;
  height: 100%;
  background: #000;
}
.play-exit {
  position: absolute;
  top: 12px;
  right: 12px;
  width: 36px;
  height: 36px;
  border-radius: 18px;
  border: none;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  font-size: 18px;
  cursor: pointer;
  z-index: 10000;
}
.play-exit:hover { background: rgba(0, 0, 0, 0.75); }
.play-overlay {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.85);
  color: #fff;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  z-index: 9998;
  font-family: system-ui, -apple-system, sans-serif;
}
.play-overlay-sub {
  font-size: 13px;
  opacity: 0.7;
}
.play-overlay--error { color: #ff8a80; }
.play-spinner {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  border: 3px solid rgba(255, 255, 255, 0.2);
  border-top-color: #fff;
  animation: play-spin 0.8s linear infinite;
}
@keyframes play-spin { to { transform: rotate(360deg); } }
.play-retry {
  margin-top: 8px;
  padding: 8px 18px;
  border-radius: 8px;
  background: #fff;
  color: #000;
  border: none;
  cursor: pointer;
  font-weight: 600;
}
</style>
