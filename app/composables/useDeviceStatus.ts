import { ref, onMounted, onUnmounted } from 'vue'

export function useDeviceStatus() {
  const currentTime = ref('--:--')
  const batteryLevel = ref<number | null>(null)
  const isCharging = ref(false)
  const networkBars = ref(3) // 0–3
  const isOnline = ref(true)

  let clockTimer: ReturnType<typeof setInterval> | null = null
  let networkTimer: ReturnType<typeof setInterval> | null = null
  let batteryManager: any = null

  // ── Time ──────────────────────────────────────────────────────────────────
  function updateTime() {
    const d = new Date()
    currentTime.value =
      `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  }

  // ── Network ───────────────────────────────────────────────────────────────
  function updateNetwork() {
    isOnline.value = navigator.onLine
    if (!isOnline.value) {
      networkBars.value = 0
      return
    }
    const conn: any =
      (navigator as any).connection ??
      (navigator as any).mozConnection ??
      (navigator as any).webkitConnection
    if (conn?.effectiveType) {
      const map: Record<string, number> = { '4g': 3, '3g': 2, '2g': 1, 'slow-2g': 1 }
      networkBars.value = map[conn.effectiveType] ?? 3
    } else {
      networkBars.value = 3
    }
  }

  // ── Battery ───────────────────────────────────────────────────────────────
  async function initBattery() {
    // 1. Web Battery API — Chrome, Android WebView, some Electron/Tauri builds
    if ('getBattery' in navigator) {
      try {
        batteryManager = await (navigator as any).getBattery()
        const sync = () => {
          batteryLevel.value = Math.round(batteryManager.level * 100)
          isCharging.value = batteryManager.charging
        }
        sync()
        batteryManager.addEventListener('levelchange', sync)
        batteryManager.addEventListener('chargingchange', sync)
        return
      } catch { /* fallthrough to Capacitor */ }
    }

    // 2. Capacitor Device plugin — iOS WKWebView (Battery API not available there)
    try {
      const { Device } = await import('@capacitor/device')
      const info = await Device.getBatteryInfo()
      batteryLevel.value = info.batteryLevel != null ? Math.round(info.batteryLevel * 100) : null
      isCharging.value = info.isCharging ?? false
    } catch { /* battery not available on this platform */ }
  }

  // ── Lifecycle ─────────────────────────────────────────────────────────────
  onMounted(() => {
    updateTime()
    updateNetwork()
    void initBattery()

    clockTimer = setInterval(updateTime, 1_000)
    networkTimer = setInterval(updateNetwork, 30_000)

    window.addEventListener('online', updateNetwork)
    window.addEventListener('offline', updateNetwork)
  })

  onUnmounted(() => {
    if (clockTimer !== null) clearInterval(clockTimer)
    if (networkTimer !== null) clearInterval(networkTimer)
    window.removeEventListener('online', updateNetwork)
    window.removeEventListener('offline', updateNetwork)
  })

  return { currentTime, batteryLevel, isCharging, networkBars, isOnline }
}
