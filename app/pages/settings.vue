<script setup lang="ts">
import { watch } from 'vue'
import { useUserSettings } from '~/composables/useUserSettings'
import { useGoogleDrive } from '~/composables/useGoogleDrive'
import { useScreenscraper } from '~/composables/useScreenscraper'
import { useRetroAchievements } from '~/composables/useRetroAchievements'
import { useRomScanner } from '~/composables/useRomScanner'
import { useRaGameLists } from '~/composables/useRaGameLists'
import { useAppToast } from '~/composables/useAppToast'

const settings = useUserSettings()
const gdrive   = useGoogleDrive()
const ss       = useScreenscraper()
const ra       = useRetroAchievements()
const router   = useRouter()
const scanner  = useRomScanner()
const raLists  = useRaGameLists()
const toast    = useAppToast()

function goToOnboard() {
  settings.setOnboardCompleted(false)
  void router.push('/onboard')
}

function syncRaGameLists() {
  toast.show('Syncing RA game lists…', 'Preparing…', 0)

  const stopWatch = watch(
    [raLists.isSyncing, raLists.message, raLists.progress, raLists.done],
    () => {
      if (raLists.isSyncing.value) {
        toast.update(raLists.message.value, raLists.progress.value)
      } else if (raLists.done.value) {
        toast.show(
          'RA sync complete',
          `${raLists.syncedCount.value} systems updated`,
          4000,
        )
        stopWatch()
      }
    },
    { immediate: false },
  )

  void raLists.sync(true)
}

function runManualScan() {
  toast.show('Scanning games…', 'Preparing…', 0)

  const stopWatch = watch(
    [scanner.isScanning, scanner.message, scanner.progress, scanner.done],
    () => {
      if (scanner.isScanning.value) {
        toast.update(scanner.message.value, scanner.progress.value)
      } else if (scanner.done.value) {
        const total   = scanner.results.value.reduce((a, r) => a + r.romCount, 0)
        const systems = scanner.results.value.length
        toast.show(
          'Scan complete',
          `${total} game${total !== 1 ? 's' : ''} across ${systems} system${systems !== 1 ? 's' : ''}`,
          4000,
        )
        stopWatch()
      }
    },
    { immediate: false },
  )

  void scanner.scan()
}
</script>

<template>
  <main class="app-page settings-page">
    <div class="settings-inner">

      <h1 class="app-page-title">Settings</h1>
      <p class="settings-subtitle">Collected during onboarding — for testing purposes.</p>

      <!-- ── Folders ────────────────────────────────────────────── -->
      <section class="settings-section">
        <h2 class="settings-section-title">Folders</h2>

        <div class="settings-row">
          <span class="settings-label">ROMs folder</span>
          <span v-if="settings.romsFolder.value" class="settings-value">
            {{ settings.romsFolder.value.name }}
            <em class="settings-value-sub">({{ settings.romsFolder.value.platform }})</em>
          </span>
          <span v-else class="settings-value settings-value--empty">Not set</span>
        </div>

        <div class="settings-row">
          <span class="settings-label">BIOS folder</span>
          <span v-if="settings.biosFolder.value" class="settings-value">
            {{ settings.biosFolder.value.name }}
            <em class="settings-value-sub">({{ settings.biosFolder.value.platform }})</em>
          </span>
          <span v-else class="settings-value settings-value--empty">Not set</span>
        </div>
      </section>

      <!-- ── Google Drive ───────────────────────────────────────── -->
      <section class="settings-section">
        <h2 class="settings-section-title">Google Drive</h2>

        <div class="settings-row">
          <span class="settings-label">Connected</span>
          <span class="settings-value" :class="gdrive.isConnected.value ? 'settings-value--ok' : 'settings-value--empty'">
            {{ gdrive.isConnected.value ? 'Yes' : 'No' }}
          </span>
        </div>

        <div class="settings-row">
          <span class="settings-label">ROMs folder</span>
          <span v-if="gdrive.folder.value" class="settings-value">
            {{ gdrive.folder.value.name }}
            <em class="settings-value-sub">({{ gdrive.folder.value.id }})</em>
          </span>
          <span v-else class="settings-value settings-value--empty">Not set</span>
        </div>
      </section>

      <!-- ── Screenscraper ──────────────────────────────────────── -->
      <section class="settings-section">
        <h2 class="settings-section-title">Screenscraper</h2>

        <div class="settings-row">
          <span class="settings-label">Logged in</span>
          <span class="settings-value" :class="ss.isLoggedIn.value ? 'settings-value--ok' : 'settings-value--empty'">
            {{ ss.isLoggedIn.value ? 'Yes' : 'No' }}
          </span>
        </div>

        <div v-if="ss.isLoggedIn.value" class="settings-row">
          <span class="settings-label">Username</span>
          <span class="settings-value">{{ ss.loggedUsername.value ?? '—' }}</span>
        </div>
      </section>

      <!-- ── RetroAchievements ──────────────────────────────────── -->
      <section class="settings-section">
        <h2 class="settings-section-title">RetroAchievements</h2>

        <div class="settings-row">
          <span class="settings-label">Logged in</span>
          <span class="settings-value" :class="ra.isRaLoggedIn.value ? 'settings-value--ok' : 'settings-value--empty'">
            {{ ra.isRaLoggedIn.value ? 'Yes' : 'No' }}
          </span>
        </div>

        <div v-if="ra.isRaLoggedIn.value" class="settings-row">
          <span class="settings-label">Username</span>
          <span class="settings-value">{{ ra.raLoggedUsername.value ?? '—' }}</span>
        </div>

        <div class="settings-row">
          <span class="settings-label">API connected</span>
          <span class="settings-value" :class="ra.isRaApiConnected.value ? 'settings-value--ok' : 'settings-value--empty'">
            {{ ra.isRaApiConnected.value ? 'Yes' : 'No' }}
          </span>
        </div>
      </section>

      <!-- ── Actions ────────────────────────────────────────────── -->
      <div class="settings-actions">
        <button type="button" class="settings-btn-onboard" @click="goToOnboard">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M18 12H5.5M11.5 18L5.5 12L11.5 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
          Run onboarding again
        </button>
        <button type="button" class="settings-btn-scan" @click="runManualScan">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M21 12A9 9 0 1 1 12 3v3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M21 3v6h-6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
          Reescanear pastas
        </button>
        <button type="button" class="settings-btn-scan" @click="syncRaGameLists">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 2a10 10 0 1 0 10 10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
            <path d="M17 7l5-5M22 7V2h-5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
            <circle cx="12" cy="12" r="2.5" fill="currentColor"/>
          </svg>
          Sincronizar listas RA
        </button>
      </div>

    </div>
  </main>
</template>
