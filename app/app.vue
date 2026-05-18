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
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import SplashScreen from '~/components/SplashScreen.vue'
import TopBar from '~/components/TopBar.vue'
import BottomBar from '~/components/BottomBar.vue'

const showSplash = ref(true)
const router = useRouter()
onMounted(() => {
  // Auth callback routes (e.g. /auth/google) must not be interrupted by the
  // splash screen redirect — they run in a popup and need to postMessage + close.
  const isAuthRoute = router.currentRoute.value.path.startsWith('/auth')
  if (isAuthRoute) {
    showSplash.value = false
    return
  }

  setTimeout(() => {
    showSplash.value = false
    void router.push('/onboard')
  }, 3000)
})
</script>
