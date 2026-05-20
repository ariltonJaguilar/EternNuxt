/**
 * Capacitor client-side plugin.
 * The `.client.ts` suffix ensures this runs only in the browser —
 * never during any server-side rendering pass.
 */
import { defineNuxtPlugin } from '#app'
import { Capacitor } from '@capacitor/core'

export default defineNuxtPlugin(async () => {
  // Hide the native Android status bar so our custom TopBar is the only one shown.
  // Also re-hide on app resume and window focus — the system temporarily shows the
  // status bar when the user pulls down the notification centre; without this the
  // bar stays visible after the shade is dismissed.
  if (Capacitor.getPlatform() === 'android') {
    try {
      const { StatusBar } = await import('@capacitor/status-bar')
      const { App }       = await import('@capacitor/app')

      await StatusBar.hide()

      // Re-hide after notification shade is dismissed (restores focus to the WebView)
      window.addEventListener('focus', () => { void StatusBar.hide() })

      // Re-hide when the user returns to the app from the recent-apps switcher
      App.addListener('appStateChange', ({ isActive }) => {
        if (isActive) void StatusBar.hide()
      })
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
