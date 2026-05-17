<template>
  <NuxtRouteAnnouncer />

  <template v-if="showSplash">
    <transition name="fade">
      <SplashScreen />
    </transition>
  </template>

  <NuxtPage v-else />
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import SplashScreen from '~/components/SplashScreen.vue'

const showSplash = ref(true)
onMounted(() => {
  setTimeout(() => { showSplash.value = false }, 5000)
})
</script>
