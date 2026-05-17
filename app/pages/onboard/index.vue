<template>
  <div class="min-h-screen flex items-center justify-center">
    <div class="absolute inset-0 bg-cover bg-center" :style="bgStyle"></div>

    <div class="relative z-10 max-w-lg mx-auto p-6 bg-black/40 rounded-lg text-center">
      <h2 class="text-3xl font-bold text-white">Bem-vindo ao Etern</h2>
      <p class="mt-3 text-white/90">Aqui começa sua jornada — configurar emuladores e jogos localmente.</p>

      <div class="mt-6 flex justify-center gap-3">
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
