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
        <button
          @click="getStarted"
          class="onboard-cta"
          :class="{ 'nav-focused': !isTouch }"
          :aria-label="t('onboard.index.ctaAriaLabel')"
        >
          <span class="onboard-cta-text">{{ t('onboard.index.cta') }}</span>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><path d="M6 12H18.5M12.5 18L18.5 12L12.5 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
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

// ── BottomBar: no NavMenu on onboard; single "Advance" hint ──────────────────
const { setHints, setNavMenu } = useBottomBar()
setNavMenu(false)
setHints([{ action: 'confirm', label: t('hints.advance'), side: 'right' }])

// ── Navigation: one item → CTA button is always focused ──────────────────────
const { activeInput } = useInputManager()
const isTouch = computed(() => activeInput.value === 'touch')
const { setItems } = useNavigation()

function getStarted() {
  void router.push('/onboard/setup')
}

setItems(1, getStarted)
</script>

<style scoped>
.bg-cover { background-repeat: no-repeat; }
</style>
