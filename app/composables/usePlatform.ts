/**
 * usePlatform — detects the current runtime environment.
 *
 * Priority:
 *  1. Capacitor native (Android / iOS)
 *  2. Tauri desktop (Windows / macOS / Linux)
 *  3. Web browser
 */

export type Platform = 'web' | 'android' | 'ios' | 'windows' | 'macos' | 'linux'

export const usePlatform = () => {
  const { t } = useI18n()
  const platform = ref<Platform>('web')

  const platformLabel       = computed(() => t(`platform.${platform.value}.label`))
  const platformIcon        = computed(() => ({
    web:     '🌐',
    android: '🤖',
    ios:     '🍎',
    windows: '🪟',
    macos:   '🍎',
    linux:   '🐧',
  }[platform.value]))
  const platformDescription = computed(() => t(`platform.${platform.value}.description`))

  const isNative = computed(() => platform.value === 'android' || platform.value === 'ios')
  const isTauri  = computed(() => ['windows', 'macos', 'linux'].includes(platform.value))
  const isWeb    = computed(() => platform.value === 'web')

  async function detectPlatform(): Promise<void> {
    if (typeof window === 'undefined') return

    // ── 1. Capacitor native platform ──────────────────────────────────────
    try {
      const { Capacitor } = await import('@capacitor/core')
      if (Capacitor.isNativePlatform()) {
        const p = Capacitor.getPlatform()
        if (p === 'android') { platform.value = 'android'; return }
        if (p === 'ios')     { platform.value = 'ios';     return }
      }
    } catch {
      // Capacitor not available in this runtime — expected on desktop / web
    }

    // ── 2. Tauri desktop environment ──────────────────────────────────────
    const isTauriWindow =
      '__TAURI_INTERNALS__' in window || // Tauri v2
      '__TAURI__' in window              // Tauri v1 fallback

    if (isTauriWindow) {
      const ua = navigator.userAgent.toLowerCase()
      if (ua.includes('windows nt'))                           { platform.value = 'windows'; return }
      if (ua.includes('mac os x') || ua.includes('macintosh')) { platform.value = 'macos';   return }
      platform.value = 'linux'
      return
    }

    // ── 3. Default: web browser ───────────────────────────────────────────
    platform.value = 'web'
  }

  return {
    platform,
    platformLabel,
    platformIcon,
    platformDescription,
    isNative,
    isTauri,
    isWeb,
    detectPlatform,
  }
}
