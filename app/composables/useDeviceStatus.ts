import { ref, onMounted, onUnmounted } from 'vue'

export function useDeviceStatus() {
  const currentTime = ref('--:--')
  const batteryLevel = ref<number | null>(null)
  const isCharging = ref(false)
  const wifiLevel = ref(4) // 0–4
  const connectionType = ref<'wifi' | 'cellular' | 'ethernet' | 'unknown'>('unknown')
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
      wifiLevel.value = 0
      connectionType.value = 'unknown'
      return
    }
    const conn: any =
      (navigator as any).connection ??
      (navigator as any).mozConnection ??
      (navigator as any).webkitConnection

    // Wired ethernet
    if (conn?.type === 'ethernet') {
      connectionType.value = 'ethernet'
      wifiLevel.value = 4
      return
    }

    connectionType.value = conn?.type === 'cellular' ? 'cellular' : 'wifi'

    if (conn?.effectiveType) {
      const map: Record<string, number> = { 'slow-2g': 1, '2g': 2, '3g': 3, '4g': 4 }
      wifiLevel.value = map[conn.effectiveType] ?? 4
    } else {
      wifiLevel.value = 4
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

  return { currentTime, batteryLevel, isCharging, wifiLevel, connectionType, isOnline }
}
