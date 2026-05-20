<template>
  <div class="min-h-screen flex items-center justify-center bg-black">
    <div class="flex flex-col items-center gap-4 text-center px-6">
      <!-- Loading -->
      <template v-if="status === 'loading'">
        <svg class="animate-spin" width="40" height="40" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
          <circle cx="12" cy="12" r="10" stroke="rgba(255,255,255,0.2)" stroke-width="3"/>
          <path d="M12 2a10 10 0 0 1 10 10" stroke="#EC7C0D" stroke-width="3" stroke-linecap="round"/>
        </svg>
        <p class="text-white text-lg" style="font-family: ClashGroteskLocal, sans-serif">{{ $t('auth.google.connecting') }}</p>
      </template>

      <!-- Success -->
      <template v-else-if="status === 'success'">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
          <circle cx="12" cy="12" r="12" fill="#22c55e"/>
          <path d="M7 12.5l3.5 3.5L17 9" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        <p class="text-white text-lg" style="font-family: ClashGroteskLocal, sans-serif">{{ $t('auth.google.connected') }}</p>
      </template>

      <!-- Error -->
      <template v-else>
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
          <circle cx="12" cy="12" r="12" fill="#ef4444"/>
          <path d="M8 8l8 8M16 8l-8 8" stroke="white" stroke-width="2" stroke-linecap="round"/>
        </svg>
        <p class="text-white text-lg" style="font-family: ClashGroteskLocal, sans-serif">{{ $t('auth.google.failed') }}</p>
        <p v-if="gdriveError" class="text-red-400 text-sm mt-1 max-w-xs">{{ gdriveError }}</p>
        <button class="onboard-cta mt-2" @click="router.replace('/onboard/setup')">
          <span class="onboard-cta-text">{{ $t('auth.google.backToSetup') }}</span>
        </button>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
const route  = useRoute()
const router = useRouter()
const { handleCallback, error: gdriveError } = useGoogleDrive()

const bar = useBottomBar()
bar.setNavMenu(false)
bar.setHints([])

const status = ref<'loading' | 'success' | 'error'>('loading')

onMounted(async () => {
  const code  = route.query.code as string | undefined
  const error = route.query.error as string | undefined

  if (error || !code) {
    status.value = 'error'
    return
  }

  const ok = await handleCallback(code)
  status.value = ok ? 'success' : 'error'

  if (ok) {
    // Brief success flash, then return to where the user was
    await new Promise(r => setTimeout(r, 700))
    const returnPath = localStorage.getItem('etern:gdrive:return_path') ?? '/onboard/setup'
    localStorage.removeItem('etern:gdrive:return_path')
    void router.replace(returnPath)
  }
})
</script>
