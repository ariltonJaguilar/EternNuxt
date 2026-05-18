<template>
  <div class="min-h-screen flex items-center justify-center relative">
    <div class="absolute inset-0 bg-cover bg-center" :style="bgStyle"></div>

    <div class="relative z-10 flex flex-col items-center justify-center text-center px-6">
      <img src="/LogoE.png" :alt="t('onboard.index.logoAlt')" class="onboard-logo" />

      <h1 class="onboard-title">{{ t('onboard.index.title') }}</h1>

      <i18n-t keypath="onboard.index.subtitle" tag="p" class="onboard-subtitle">
        <template #bold><strong>{{ t('onboard.index.subtitleBold') }}</strong></template>
      </i18n-t>

      <div class="mt-10">
        <button @click="getStarted" class="onboard-cta" :aria-label="t('onboard.index.ctaAriaLabel')">
          <span class="onboard-cta-text">{{ t('onboard.index.cta') }}</span>
          <img src="/buttom-chevron-right.svg" alt="chevron" />
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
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
