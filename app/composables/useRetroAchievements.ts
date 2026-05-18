import { ref } from 'vue'

const RA_KEY  = 'etern:retroachievements'
const RA_BASE = 'https://retroachievements.org/API'

// Internal app API key — set VITE_RETROACHIEVEMENTS_API_KEY in .env
const _appKey = () => (import.meta.env as any).VITE_RETROACHIEVEMENTS_API_KEY ?? ''

type RaResult = { success: boolean; error?: string }

// ── Singleton state ───────────────────────────────────────────────────────────
const isRaLoggedIn     = ref(false)
const raLoggedUsername = ref<string | null>(null)
const raProfile        = ref<any | null>(null)
const raStoredApiKey   = ref('')
const isRaApiConnected = ref(false)

// Hydrate from localStorage on first import (client-only)
if (typeof localStorage !== 'undefined') {
  try {
    const raw = localStorage.getItem(RA_KEY)
    if (raw) {
      const s = JSON.parse(raw) as Record<string, unknown>
      if (s.isLoggedIn === true && typeof s.username === 'string') {
        isRaLoggedIn.value = true
        raLoggedUsername.value = s.username
        raProfile.value = (s.profile as any) ?? null
      }
      if (typeof s.apiKey === 'string' && s.apiKey) raStoredApiKey.value = s.apiKey
      if (s.isApiConnected === true) isRaApiConnected.value = true
    }
  } catch { /* corrupt storage — use defaults */ }
}

function _persist() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(RA_KEY, JSON.stringify({
        isLoggedIn:    isRaLoggedIn.value,
        username:      raLoggedUsername.value,
        profile:       raProfile.value,
        apiKey:        raStoredApiKey.value,
        isApiConnected: isRaApiConnected.value,
      }))
    }
  } catch { /* storage full or unavailable */ }
}

/** Resolved API key: prefer user-supplied, fall back to app key */
export function resolvedRaApiKey() {
  return raStoredApiKey.value || _appKey()
}

export async function loginRa(username: string): Promise<RaResult> {
  try {
    const key = resolvedRaApiKey()
    const url = `${RA_BASE}/API_GetUserProfile.php?u=${encodeURIComponent(username)}&y=${encodeURIComponent(key)}`
    const res = await fetch(url)
    if (!res.ok) return { success: false, error: 'Network error' }
    const data = await res.json() as Record<string, unknown> | null
    if (!data || typeof data.User !== 'string') {
      return { success: false, error: 'User not found' }
    }
    isRaLoggedIn.value = true
    raLoggedUsername.value = (data.User as string) || username
    raProfile.value = data
    _persist()
    return { success: true }
  } catch {
    return { success: false, error: 'Network error' }
  }
}

export function logoutRa() {
  isRaLoggedIn.value = false
  raLoggedUsername.value = null
  raProfile.value = null
  _persist()
}

export async function connectRaApiKey(apiKey: string): Promise<RaResult> {
  const username = raLoggedUsername.value
  try {
    const key = apiKey || _appKey()
    if (username) {
      const url = `${RA_BASE}/API_GetUserProfile.php?u=${encodeURIComponent(username)}&y=${encodeURIComponent(key)}`
      const res = await fetch(url)
      if (!res.ok) return { success: false, error: 'Invalid key' }
      const data = await res.json() as Record<string, unknown> | null
      if (!data?.User) return { success: false, error: 'Invalid key' }
    }
    raStoredApiKey.value = apiKey
    isRaApiConnected.value = true
    _persist()
    return { success: true }
  } catch {
    return { success: false, error: 'Network error' }
  }
}

export function disconnectRaApiKey() {
  isRaApiConnected.value = false
  raStoredApiKey.value = ''
  _persist()
}

export function useRetroAchievements() {
  return {
    isRaLoggedIn,
    raLoggedUsername,
    raProfile,
    raStoredApiKey,
    isRaApiConnected,
    resolvedRaApiKey,
    loginRa,
    logoutRa,
    connectRaApiKey,
    disconnectRaApiKey,
  }
}

export default useRetroAchievements
