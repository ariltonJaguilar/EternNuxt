/**
 * Capacitor client-side plugin.
 * The `.client.ts` suffix ensures this runs only in the browser —
 * never during any server-side rendering pass.
 */
import { defineNuxtPlugin } from '#app'
import { Capacitor } from '@capacitor/core'

export default defineNuxtPlugin(async () => {
  // Hide the native Android status bar so our custom TopBar is the only one shown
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
