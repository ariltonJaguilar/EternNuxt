<template>
  <div class="min-h-screen flex items-center justify-center bg-black">
    <div class="flex flex-col items-center gap-4 text-center px-6">
      <!-- Loading -->
      <template v-if="status === 'loading'">
        <svg class="animate-spin" width="40" height="40" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
          <circle cx="12" cy="12" r="10" stroke="rgba(255,255,255,0.2)" stroke-width="3"/>
          <path d="M12 2a10 10 0 0 1 10 10" stroke="#EC7C0D" stroke-width="3" stroke-linecap="round"/>
        </svg>
        <p class="text-white text-lg" style="font-family: ClashGroteskLocal, sans-serif">Connecting to Google Drive…</p>
      </template>

      <!-- Success -->
      <template v-else-if="status === 'success'">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
          <circle cx="12" cy="12" r="12" fill="#22c55e"/>
          <path d="M7 12.5l3.5 3.5L17 9" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        <p class="text-white text-lg" style="font-family: ClashGroteskLocal, sans-serif">Connected! Redirecting…</p>
      </template>

      <!-- Error -->
      <template v-else>
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
          <circle cx="12" cy="12" r="12" fill="#ef4444"/>
          <path d="M8 8l8 8M16 8l-8 8" stroke="white" stroke-width="2" stroke-linecap="round"/>
        </svg>
        <p class="text-white text-lg" style="font-family: ClashGroteskLocal, sans-serif">Connection failed.</p>
        <button class="onboard-cta mt-2" @click="router.replace('/onboard/setup')">
          <span class="onboard-cta-text">Back to Setup</span>
        </button>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
const route  = useRoute()
const router = useRouter()
const { handleCallback } = useGoogleDrive()

const status = ref<'loading' | 'success' | 'error'>('loading')

onMounted(async () => {
  const code  = route.query.code as string | undefined
  const error = route.query.error as string | undefined

  // Is this page running inside a popup opened by the main app?
  const isPopup = typeof window !== 'undefined'
    && !!window.opener
    && !window.opener.closed

  function notifyParent(type: 'gdrive:connected' | 'gdrive:error', message?: string) {
    if (!isPopup) return
    window.opener.postMessage({ type, message }, window.location.origin)
  }

  if (error || !code) {
    status.value = 'error'
    if (isPopup) {
      await new Promise(r => setTimeout(r, 700))
      notifyParent('gdrive:error', error ?? 'Access denied')
      window.close()
    }
    return
  }

  const ok = await handleCallback(code)
  status.value = ok ? 'success' : 'error'

  if (ok) {
    await new Promise(r => setTimeout(r, 500))
    if (isPopup) {
      notifyParent('gdrive:connected')
      window.close()
      return
    }
    // Fallback: full-redirect flow (popup was blocked)
    const returnPath = localStorage.getItem('etern:gdrive:return_path') ?? '/onboard/setup'
    localStorage.removeItem('etern:gdrive:return_path')
    void router.replace(returnPath)
  } else {
    if (isPopup) {
      await new Promise(r => setTimeout(r, 800))
      notifyParent('gdrive:error', 'Token exchange failed')
      window.close()
    }
  }
})
</script>
