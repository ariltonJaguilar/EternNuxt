/**
 * Capacitor client-side plugin.
 * The `.client.ts` suffix ensures this runs only in the browser —
 * never during any server-side rendering pass.
 */
import { defineNuxtPlugin } from '#app'
import { Capacitor } from '@capacitor/core'

export default defineNuxtPlugin(async () => {
  // Stamp platform on <html> so CSS can reliably target native vs web.
  // • Real native (Android/iOS): Capacitor.isNativePlatform() is 100% accurate.
  // • Chrome DevTools mobile simulator: matchMedia('pointer: coarse') is true.
  // Both cases get cap-native so the same CSS rules apply in both environments.
  if (Capacitor.isNativePlatform()) {
    document.documentElement.classList.add('cap-native', `cap-${Capacitor.getPlatform()}`)
  } else if (window.matchMedia('(pointer: coarse)').matches) {
    document.documentElement.classList.add('cap-native')
  }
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
