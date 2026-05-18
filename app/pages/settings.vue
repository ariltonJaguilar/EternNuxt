<script setup lang="ts">
import { useUserSettings } from '~/composables/useUserSettings'
import { useGoogleDrive } from '~/composables/useGoogleDrive'
import { useScreenscraper } from '~/composables/useScreenscraper'
import { useRetroAchievements } from '~/composables/useRetroAchievements'

const settings = useUserSettings()
const gdrive   = useGoogleDrive()
const ss       = useScreenscraper()
const ra       = useRetroAchievements()
const router   = useRouter()

function goToOnboard() {
  settings.setOnboardCompleted(false)
  void router.push('/onboard')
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
      </div>

    </div>
  </main>
</template>
