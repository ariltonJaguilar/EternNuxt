<template>
  <NuxtRouteAnnouncer />

  <TopBar v-if="!showSplash" />

  <transition name="fade" mode="out-in">
    <SplashScreen v-if="showSplash" key="splash" />
    <div v-else key="content" class="">
      <NuxtPage />
    </div>
  </transition>

  <BottomBar v-if="!showSplash">
    <template #nav>
      <MainTabNav />
    </template>
  </BottomBar>

  <AppToast />

  <!-- Global profile panel (teleports to body, visible on all pages) -->
  <ProfilePanel v-if="profilePanel.isOpen.value" />
</template>

<script setup lang="ts">
import { ref, watch, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import SplashScreen from '~/components/SplashScreen.vue'
import TopBar       from '~/components/TopBar.vue'
import BottomBar    from '~/components/BottomBar.vue'
import AppToast     from '~/components/AppToast.vue'
import ProfilePanel from '~/components/ProfilePanel.vue'
import { useUserSettings }       from '~/composables/useUserSettings'
import { useRomScanner }         from '~/composables/useRomScanner'
import { useAppToast }           from '~/composables/useAppToast'
import { useRaGameLists }        from '~/composables/useRaGameLists'
import { refreshRaProfile }      from '~/composables/useRetroAchievements'
import { useProfilePanel }       from '~/composables/useProfilePanel'
import { useInputManager }       from '~/composables/useInputManager'

const showSplash = ref(true)
const router     = useRouter()
const settings   = useUserSettings()
const scanner    = useRomScanner()
const toast      = useAppToast()
const raLists    = useRaGameLists()
const profilePanel = useProfilePanel()
const input      = useInputManager()

// Keep <html data-input="touch|keyboard|…"> in sync so CSS can adapt
watch(input.activeInput, (mode) => {
  document.documentElement.dataset.input = mode
}, { immediate: true })

onMounted(() => {
  const isTauri = '__TAURI_INTERNALS__' in window || '__TAURI__' in window
  // Tag <html> so CSS can add padding-top for macOS transparent titlebar
  if (isTauri) {
    const ua = navigator.userAgent.toLowerCase()
    if (ua.includes('mac os x') || ua.includes('macintosh')) {
      document.documentElement.dataset.tauriMacos = ''
    }
  }

  // Apply fullscreen preference on startup (Tauri desktop + Web)
  // Default is true (fullscreen) when the key has never been set.
  if (typeof localStorage !== 'undefined' && localStorage.getItem('etern:fullscreen') !== 'false') {
    if (isTauri) {
      import('@tauri-apps/api/window').then(({ getCurrentWindow }) => {
        getCurrentWindow().setFullscreen(true).catch(() => {})
      }).catch(() => {})
    } else if (document.documentElement.requestFullscreen) {
      // Browser requires a user gesture; may silently fail on page load
      document.documentElement.requestFullscreen().catch(() => {})
    }
  }

  // Auth callback routes (e.g. /auth/google) must not be interrupted by the
  // splash screen redirect — they run in a popup and need to postMessage + close.
  const isAuthRoute = router.currentRoute.value.path.startsWith('/auth')
  if (isAuthRoute) {
    showSplash.value = false
    return
  }

  setTimeout(() => {
    showSplash.value = false

    if (settings.onboardCompleted.value) {
      void router.push('/home')
      runAutoScan()
      // RA game list sync runs independently — checks 7-day cache on every open
      void raLists.sync()
      // Silently refresh RA user profile (avatar / username) in the background
      void refreshRaProfile()
    } else {
      void router.push('/onboard')
    }
  }, 3000)
})

function runAutoScan() {
  toast.show('Scanning games…', 'Preparing…', 0)

  // Sync progress + message from scanner into toast
  const stopWatch = watch(
    [scanner.isScanning, scanner.message, scanner.progress, scanner.done],
    () => {
      if (scanner.isScanning.value) {
        toast.update('This may take a while', scanner.progress.value)
      } else if (scanner.done.value) {
        const total   = scanner.results.value.reduce((a, r) => a + r.romCount, 0)
        const systems = scanner.results.value.length
        toast.complete(
          'Scan complete',
          `${total} game${total !== 1 ? 's' : ''} across ${systems} system${systems !== 1 ? 's' : ''}`,
        )
        stopWatch()
      }
    },
    { immediate: false },
  )

  void scanner.scan()
}
</script>
