import { ref } from 'vue'

const BASE = 'https://api.screenscraper.fr/api2'
const DEV_ID = (import.meta.env as any).VITE_SCREENSCRAPER_DEV_ID      ?? 'retroquest'
const DEV_PW = (import.meta.env as any).VITE_SCREENSCRAPER_DEV_PASSWORD ?? '1npkHveJFkq'
const SOFT   = (import.meta.env as any).VITE_SCREENSCRAPER_SOFT_NAME    ?? 'etern'

type LoginResult = {
  success: boolean
  profile?: any
  error?: string
}

const isLoggedIn     = ref(false)
const profile        = ref<any | null>(null)
const loggedUsername = ref<string | null>(null)
/** Password stored locally — same approach as the reference Flutter app. */
const loggedPassword = ref<string | null>(null)

const SS_KEY = 'etern:screenscraper'
if (typeof localStorage !== 'undefined') {
  try {
    const raw = localStorage.getItem(SS_KEY)
    if (raw) {
      const s = JSON.parse(raw) as Record<string, unknown>
      // Require both username AND password — without sspassword the API treats
      // the request as anonymous (very low quota → 430 errors).
      if (
        s.isLoggedIn === true &&
        typeof s.username === 'string' &&
        typeof s.password === 'string' && s.password !== ''
      ) {
        isLoggedIn.value     = true
        loggedUsername.value = s.username
        profile.value        = (s.profile as any) ?? null
        loggedPassword.value = s.password
      } else {
        // Stale session without password — clear it so user is prompted to re-login
        localStorage.removeItem(SS_KEY)
      }
    }
  } catch { /* corrupt storage — use defaults */ }
}

function _persistSS() {
  try {
    if (typeof localStorage !== 'undefined') {
      if (isLoggedIn.value) {
        localStorage.setItem(SS_KEY, JSON.stringify({
          isLoggedIn: true,
          username:   loggedUsername.value,
          password:   loggedPassword.value,
          profile:    profile.value,
        }))
      } else {
        localStorage.removeItem(SS_KEY)
      }
    }
  } catch { /* ignore */ }
}

function _buildUrl(path: string, params: Record<string, string>) {
  const url = new URL(`${BASE}/${path}`)
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v))
  return url.toString()
}

export async function loginScreenscraper(username: string, password: string): Promise<LoginResult> {
  try {
    const url = _buildUrl('ssuserInfos.php', {
      devid: DEV_ID,
      devpassword: DEV_PW,
      softname: SOFT,
      output: 'json',
      ssid: username,
      sspassword: password,
    })

    const res = await fetch(url, { method: 'GET' })
    if (!res.ok) return { success: false, error: `HTTP ${res.status}` }
    const json = await res.json()
    const ok = json?.header?.success === 'true' || json?.response?.ssuser
    if (!ok) return { success: false, error: json?.header?.message ?? 'Login failed' }

    profile.value        = json.response?.ssuser ?? json.response
    isLoggedIn.value     = true
    loggedUsername.value = username
    loggedPassword.value = password
    _persistSS()
    return { success: true, profile: profile.value }
  } catch (err: any) {
    return { success: false, error: err?.message ?? String(err) }
  }
}

export function logoutScreenscraper() {
  isLoggedIn.value     = false
  profile.value        = null
  loggedUsername.value = null
  loggedPassword.value = null
  _persistSS()
}

/** Dev credentials + optional user credentials for API calls. */
export function ssApiParams(extra: Record<string, string> = {}): Record<string, string> {
  const p: Record<string, string> = {
    devid:       DEV_ID,
    devpassword: DEV_PW,
    softname:    SOFT,
    output:      'json',
    ...extra,
  }
  // Only add user credentials when BOTH are present.
  // ssid without sspassword is treated as anonymous by the API (very low quota → 430).
  if (loggedUsername.value && loggedPassword.value) {
    p.ssid       = loggedUsername.value
    p.sspassword = loggedPassword.value
  }
  return p
}

export function useScreenscraper() {
  return {
    isLoggedIn,
    profile,
    loggedUsername,
    loggedPassword,
    loginScreenscraper,
    logoutScreenscraper,
  }
}

export default useScreenscraper
