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
  // On iOS, disable the HTML5 Fullscreen API entirely.
  // When any element calls requestFullscreen(), WebKit shows a native banner:
  // "capacitor://localhost is in fullscreen — swipe down to exit"
  // Replacing the API with a no-op prevents this banner from ever appearing,
  // since the app is already running fullscreen via the native Capacitor wrapper.
  if (Capacitor.getPlatform() === 'ios') {
    const noop = () => Promise.resolve()
    try { Element.prototype.requestFullscreen = noop } catch { /* */ }
    try { HTMLElement.prototype.requestFullscreen = noop } catch { /* */ }
    try { document.exitFullscreen = noop } catch { /* */ }
    try { Object.defineProperty(document, 'fullscreenEnabled', { get: () => false, configurable: true }) } catch { /* */ }
    try { Object.defineProperty(document, 'fullscreenElement', { get: () => null, configurable: true }) } catch { /* */ }
  }

  // Hide the OS status bar on both Android and iOS so the app runs fullscreen.
  if (Capacitor.isNativePlatform()) {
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
