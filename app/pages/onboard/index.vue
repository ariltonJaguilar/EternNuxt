<template>
  <div class="min-h-screen flex items-center justify-center relative">
    <div class="absolute inset-0 bg-cover bg-center" :style="bgStyle"></div>

    <div class="relative z-10 flex flex-col items-center justify-center text-center px-6">
      <img src="/LogoE.png" alt="Etern" class="onboard-logo" />

      <h1 class="onboard-title">Welcome to Etern.</h1>

      <p class="onboard-subtitle">
        A platform to connect, organize and play <strong>your games</strong> like never before.
      </p>

      <div class="mt-8 flex gap-3">
        <button @click="next" class="px-4 py-2 bg-violet-600 hover:bg-violet-700 rounded text-white">Próximo</button>
        <button @click="skip" class="px-4 py-2 bg-transparent border border-white/30 rounded text-white">Pular</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'

const router = useRouter()
const bgStyle = computed(() => "background-image: url('/onboard-background.jpg')")

function next() {
  void router.push('/')
}
function skip() {
  void router.push('/')
}
</script>

<style scoped>
.bg-cover { background-repeat: no-repeat; }
</style>
