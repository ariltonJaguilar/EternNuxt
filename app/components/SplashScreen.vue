<template>
  <div class="fixed inset-0 z-50 flex items-center justify-center">
    <div class="absolute inset-0 bg-cover bg-center" :style="bgStyle"></div>
    <div class="relative z-10 flex items-center justify-center">
        <transition name="logo-fade">
          <img src="/etern-logo.png" alt="Etern" class="w-48 h-auto" />
        </transition>
      </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
const bgStyle = computed(() => "background-image: url('/background.jpg')")
</script>

<style scoped>
.bg-cover { background-repeat: no-repeat; }
</style>
