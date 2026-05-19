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
  w.EJS_DEBUG_XX      = false
  // Hide our overlay as soon as EJS fires the game-start event.
  w.EJS_onGameStart   = () => { status.value = 'running' }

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
  }).catch((err) => {
    status.value = 'error'
    errorMessage.value = err instanceof Error ? err.message : String(err)
  })
  // status stays 'launching' until EJS_onGameStart fires.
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
    'EJS_onGameStart',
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

    <!-- Frostglass loading card — visible until EJS fires game-start -->
    <div
      v-if="status !== 'running' && status !== 'error' && status !== 'missing'"
      class="play-launch-overlay"
    >
      <div class="play-launch-card">
        <div class="play-launch-spinner" />
        <h2 class="play-launch-title">Starting game…</h2>
        <p class="play-launch-sub">
          <template v-if="status === 'preparing'">Preparing…</template>
          <template v-else-if="status === 'downloading'">
            Downloading core…
            <template v-if="dlProgress">
              ({{ Math.round((dlProgress.loaded / Math.max(1, dlProgress.total)) * 100) }}%)
            </template>
          </template>
          <template v-else-if="status === 'launching'">Loading game…</template>
        </p>
        <div v-if="status === 'downloading' && dlProgress" class="play-launch-progress">
          <div class="play-launch-track">
            <div
              class="play-launch-bar"
              :style="{ width: `${Math.round((dlProgress.loaded / Math.max(1, dlProgress.total)) * 100)}%` }"
            />
          </div>
        </div>
      </div>
    </div>

    <!-- Error / missing overlays -->
    <div v-if="status === 'missing'" class="play-overlay play-overlay--error">
      <p>No game to play.</p>
      <button class="play-retry" type="button" @click="exit">Back</button>
    </div>

    <div v-if="status === 'error'" class="play-overlay play-overlay--error">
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

/* ── Frostglass loading card ─────────────────────────────────────── */
.play-launch-overlay {
  position: absolute;
  inset: 0;
  z-index: 9998;
  background: rgba(0, 0, 0, 0.60);
  backdrop-filter: blur(14px) saturate(120%);
  -webkit-backdrop-filter: blur(14px) saturate(120%);
  display: flex;
  align-items: center;
  justify-content: center;
  animation: pl-in 0.2s ease;
}
@keyframes pl-in { from { opacity: 0 } to { opacity: 1 } }

.play-launch-card {
  background: rgba(18, 18, 26, 0.80);
  backdrop-filter: blur(24px) saturate(160%);
  -webkit-backdrop-filter: blur(24px) saturate(160%);
  border: 1px solid rgba(255, 255, 255, 0.11);
  border-radius: 24px;
  padding: 32px 28px;
  min-width: 260px;
  max-width: 340px;
  width: 90%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65);
  text-align: center;
  color: #fff;
}

.play-launch-spinner {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  border: 3px solid rgba(255, 255, 255, 0.15);
  border-top-color: rgba(255, 255, 255, 0.9);
  animation: pl-spin 0.75s linear infinite;
  flex-shrink: 0;
}
@keyframes pl-spin { to { transform: rotate(360deg) } }

.play-launch-title {
  font-family: system-ui, -apple-system, sans-serif;
  font-size: 18px;
  font-weight: 700;
  margin: 0;
}

.play-launch-sub {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.55);
  margin: 0;
}

.play-launch-progress { width: 100%; }
.play-launch-track {
  width: 100%;
  height: 4px;
  background: rgba(255, 255, 255, 0.12);
  border-radius: 2px;
  overflow: hidden;
}
.play-launch-bar {
  height: 4px;
  background: #fff;
  border-radius: 2px;
  transition: width 0.12s ease;
  min-width: 4px;
}

/* ── Error overlays ──────────────────────────────────────────────── */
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
  z-index: 9999;
  font-family: system-ui, -apple-system, sans-serif;
}
.play-overlay-sub { font-size: 13px; opacity: 0.7; }
.play-overlay--error { color: #ff8a80; }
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
