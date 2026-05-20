/**
 * Capacitor client-side plugin.
 * The `.client.ts` suffix ensures this runs only in the browser —
 * never during any server-side rendering pass.
 */
import { defineNuxtPlugin } from '#app'
import { Capacitor } from '@capacitor/core'

export default defineNuxtPlugin(async () => {
  // Status bar hiding is handled natively in MainActivity.java via
  // onWindowFocusChanged + WindowInsetsControllerCompat, which correctly
  // re-hides the bar after the notification shade is dismissed.
  if (Capacitor.getPlatform() === 'android') {
    try {
      const { StatusBar } = await import('@capacitor/status-bar')
      await StatusBar.hide()
    } catch { /* not a native build — ignore */ }
  }

  return {
    provide: {
      capacitor: Capacitor,
      isNative:       Capacitor.isNativePlatform(),
      nativePlatform: Capacitor.getPlatform(),   // 'web' | 'android' | 'ios'
    },
  }
})
