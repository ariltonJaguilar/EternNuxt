<template>
  <div class="min-h-screen flex items-center justify-center relative">
    <div class="absolute inset-0 bg-cover bg-center" :style="bgStyle"></div>

    <div class="relative z-10 flex flex-col items-center justify-center text-center px-6">
      <img src="/LogoE.png" alt="Etern" class="onboard-logo" />

      <h1 class="onboard-title">Welcome to Etern.</h1>

      <p class="onboard-subtitle">
        A platform to connect, organize and play <strong>your games</strong> like never before.
      </p>

      <div class="mt-10">
        <button @click="getStarted" class="onboard-cta" aria-label="Get Started">
          <span class="onboard-cta-text">Get Started</span>
          <img src="/buttom-chevron-right.svg" alt="chevron" />
        </button>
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
function getStarted() {
  // default action: go to root (home)
  void router.push('/')
}
</script>

<style scoped>
.bg-cover { background-repeat: no-repeat; }
</style>
