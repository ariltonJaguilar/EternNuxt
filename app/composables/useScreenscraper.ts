import { ref } from 'vue'

const BASE = 'https://api.screenscraper.fr/api2'
const DEV_ID = process.env.SCREENSCRAPER_DEV_ID ?? 'retroquest'
const DEV_PW = process.env.SCREENSCRAPER_DEV_PASSWORD ?? '1npkHveJFkq'
const SOFT = process.env.SCREENSCRAPER_SOFT_NAME ?? 'etern'

type LoginResult = {
  success: boolean
  profile?: any
  error?: string
}

const isLoggedIn = ref(false)
const profile = ref<any | null>(null)
const loggedUsername = ref<string | null>(null)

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
    // Typical payload: { header: { success: 'true' }, response: { ssuser: { ... } } }
    const ok = json?.header?.success === 'true' || json?.response?.ssuser
    if (!ok) return { success: false, error: json?.header?.message ?? 'Login failed' }

    profile.value = json.response?.ssuser ?? json.response
    isLoggedIn.value = true
    loggedUsername.value = username
    return { success: true, profile: profile.value }
  } catch (err: any) {
    return { success: false, error: err?.message ?? String(err) }
  }
}

export function logoutScreenscraper() {
  isLoggedIn.value = false
  profile.value = null
  loggedUsername.value = null
}

export function useScreenscraper() {
  return {
    isLoggedIn,
    profile,
    loggedUsername,
    loginScreenscraper,
    logoutScreenscraper,
  }
}

export default useScreenscraper
