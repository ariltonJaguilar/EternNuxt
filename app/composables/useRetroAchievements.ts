import { ref } from 'vue'

const RA_KEY = 'etern:retroachievements'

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

export async function loginRa(username: string, _password: string): Promise<RaResult> {
  // TODO: call actual RetroAchievements login API
  isRaLoggedIn.value = true
  raLoggedUsername.value = username
  raProfile.value = { username }
  _persist()
  return { success: true }
}

export function logoutRa() {
  isRaLoggedIn.value = false
  raLoggedUsername.value = null
  raProfile.value = null
  _persist()
}

export async function connectRaApiKey(apiKey: string): Promise<RaResult> {
  // TODO: validate key against RetroAchievements API
  raStoredApiKey.value = apiKey
  isRaApiConnected.value = true
  _persist()
  return { success: true }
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
    loginRa,
    logoutRa,
    connectRaApiKey,
    disconnectRaApiKey,
  }
}

export default useRetroAchievements
