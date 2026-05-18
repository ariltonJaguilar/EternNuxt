/**
 * Google Drive integration — OAuth 2.0 PKCE, no backend required.
 *
 * ── SETUP ──────────────────────────────────────────────────────────────────
 *  1. https://console.cloud.google.com → create a project
 *  2. APIs & Services → Enable "Google Drive API"
 *  3. OAuth consent screen → add scope "drive.readonly"
 *  4. Credentials → Create OAuth client → type: "Desktop app"
 *     (Desktop credentials work without client_secret in token requests)
 *  5. Authorized redirect URIs — add all of:
 *       http://localhost:3000/auth/google          (dev — web & Tauri devUrl)
 *       https://yourdomain.com/auth/google         (prod web)
 *       tauri://localhost/auth/google              (Tauri prod)
 *       https://localhost/auth/google              (Capacitor / iOS)
 *  6. Copy the Client ID to .env:
 *       VITE_GOOGLE_CLIENT_ID=<your-client-id>.apps.googleusercontent.com
 *
 * ── PLATFORMS ──────────────────────────────────────────────────────────────
 *  Web / Tauri   — redirect flow via window.location  ✓ (fully implemented)
 *  Android/iOS   — same redirect flow inside Capacitor's WebView  ✓
 *                  (configure redirect_uri = https://localhost/auth/google
 *                   in Capacitor's server config and in Google Console)
 */

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined
const SCOPE     = 'https://www.googleapis.com/auth/drive.readonly'

function getRedirectUri(): string {
  if (typeof window === 'undefined') return ''
  return `${window.location.origin}/auth/google`
}

// ── PKCE helpers ──────────────────────────────────────────────────────────────

function b64url(buf: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')
}

async function generatePKCE(): Promise<{ verifier: string; challenge: string }> {
  const verifier  = b64url(crypto.getRandomValues(new Uint8Array(32)).buffer as ArrayBuffer)
  const challenge = b64url(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  )
  return { verifier, challenge }
}

// ── Storage keys ──────────────────────────────────────────────────────────────

const K_TOKENS   = 'etern:gdrive:tokens'
const K_VERIFIER = 'etern:gdrive:pkce_verifier'
const K_RETURN   = 'etern:gdrive:return_path'
const K_FOLDER   = 'etern:gdrive:folder'

interface TokenSet {
  accessToken:   string
  refreshToken?: string
  expiresAt:     number  // unix ms
}

// ── Singleton reactive state ──────────────────────────────────────────────────

const _isConnected = ref(false)
const _folder      = ref<GDriveFolder | null>(null)
const _loading     = ref(false)
const _error       = ref<string | null>(null)

// Hydrate from localStorage on first import (client-only — ssr: false)
if (typeof localStorage !== 'undefined') {
  try {
    const raw = localStorage.getItem(K_TOKENS)
    if (raw) {
      const t: TokenSet = JSON.parse(raw)
      _isConnected.value = t.expiresAt > Date.now()
    }
    const f = localStorage.getItem(K_FOLDER)
    if (f) _folder.value = JSON.parse(f)
  } catch { /* corrupt storage */ }
}

// ── Token management ──────────────────────────────────────────────────────────

async function getValidToken(): Promise<string | null> {
  try {
    const raw = localStorage.getItem(K_TOKENS)
    if (!raw) return null
    const tokens: TokenSet = JSON.parse(raw)

    // Still valid for at least 2 min
    if (tokens.expiresAt > Date.now() + 120_000) return tokens.accessToken

    // Refresh (Desktop-type credentials skip client_secret)
    if (!tokens.refreshToken) { _doDisconnect(); return null }

    const res = await fetch('https://oauth2.googleapis.com/token', {
      method:  'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id:     CLIENT_ID ?? '',
        grant_type:    'refresh_token',
        refresh_token: tokens.refreshToken,
      }),
    })
    const data = await res.json() as { error?: string; access_token?: string; expires_in?: number }
    if (data.error || !data.access_token) { _doDisconnect(); return null }

    const updated: TokenSet = {
      accessToken:  data.access_token,
      refreshToken: tokens.refreshToken,
      expiresAt:    Date.now() + (data.expires_in ?? 3600) * 1000,
    }
    localStorage.setItem(K_TOKENS, JSON.stringify(updated))
    return updated.accessToken
  } catch {
    return null
  }
}

// ── OAuth2 PKCE connect flow ──────────────────────────────────────────────────

async function connect(): Promise<void> {
  if (!CLIENT_ID) {
    _error.value = 'VITE_GOOGLE_CLIENT_ID is not set in .env'
    return
  }
  _error.value = null
  _loading.value = true
  try {
    const { verifier, challenge } = await generatePKCE()
    localStorage.setItem(K_VERIFIER, verifier)

    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
    url.searchParams.set('client_id',             CLIENT_ID)
    url.searchParams.set('redirect_uri',          getRedirectUri())
    url.searchParams.set('response_type',         'code')
    url.searchParams.set('scope',                 SCOPE)
    url.searchParams.set('access_type',           'offline')
    url.searchParams.set('prompt',                'consent')
    url.searchParams.set('code_challenge',        challenge)
    url.searchParams.set('code_challenge_method', 'S256')

    // Open as a popup so the user stays in the app
    const w = screen.width  / 2
    const h = screen.height / 2
    const left = Math.round((screen.width  - 500) / 2)
    const top  = Math.round((screen.height - 660) / 2)
    const popup = window.open(
      url.toString(),
      'gdrive-oauth',
      `width=500,height=660,left=${left},top=${top},scrollbars=yes,resizable=yes`,
    )

    if (!popup) {
      // Popup blocked — fall back to full redirect
      localStorage.setItem(K_RETURN, window.location.pathname + window.location.search)
      window.location.href = url.toString()
      return
    }

    function cleanup() {
      clearInterval(timer)
      window.removeEventListener('message', onMessage)
      try { if (!popup.closed) popup.close() } catch { /* ignore */ }
    }

    function onMessage(ev: MessageEvent) {
      if (ev.origin !== window.location.origin) return
      if (ev.data?.type === 'gdrive:connected') {
        cleanup()
        _isConnected.value = true
        _loading.value = false
        try {
          const f = localStorage.getItem(K_FOLDER)
          if (f) _folder.value = JSON.parse(f)
        } catch { /* ignore */ }
      } else if (ev.data?.type === 'gdrive:error') {
        cleanup()
        _error.value = (ev.data as { message?: string }).message ?? 'Authentication failed'
        _loading.value = false
      }
    }

    window.addEventListener('message', onMessage)

    // Detect if user closes the popup manually (no postMessage received)
    const timer = setInterval(() => {
      try { if (popup.closed) { cleanup(); _loading.value = false } }
      catch { cleanup(); _loading.value = false }
    }, 500)
  } catch {
    _error.value = 'Failed to start Google authentication'
    _loading.value = false
  }
}

/**
 * Called by /auth/google callback page after receiving the authorization code.
 * Exchanges code + PKCE verifier for access/refresh tokens.
 */
async function handleCallback(code: string): Promise<boolean> {
  const verifier = localStorage.getItem(K_VERIFIER)
  if (!verifier || !CLIENT_ID) return false
  try {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method:  'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id:     CLIENT_ID,
        redirect_uri:  getRedirectUri(),
        code_verifier: verifier,
        grant_type:    'authorization_code',
      }),
    })
    const data = await res.json() as {
      error?: string
      access_token?: string
      refresh_token?: string
      expires_in?: number
    }
    if (data.error || !data.access_token) return false

    const tokens: TokenSet = {
      accessToken:  data.access_token,
      refreshToken: data.refresh_token,
      expiresAt:    Date.now() + (data.expires_in ?? 3600) * 1000,
    }
    localStorage.setItem(K_TOKENS, JSON.stringify(tokens))
    localStorage.removeItem(K_VERIFIER)
    _isConnected.value = true
    return true
  } catch {
    return false
  }
}

function _doDisconnect(): void {
  localStorage.removeItem(K_TOKENS)
  localStorage.removeItem(K_FOLDER)
  _isConnected.value = false
  _folder.value = null
}

// ── Drive API ─────────────────────────────────────────────────────────────────

export interface GDriveFolder { id: string; name: string }
export interface GDriveFile   { id: string; name: string; mimeType: string; size?: string }

async function driveList(params: Record<string, string>): Promise<GDriveFile[]> {
  const token = await getValidToken()
  if (!token) return []
  const url = new URL('https://www.googleapis.com/drive/v3/files')
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v))
  try {
    const res  = await fetch(url.toString(), { headers: { Authorization: `Bearer ${token}` } })
    const data = await res.json() as { files?: GDriveFile[] }
    return data.files ?? []
  } catch {
    return []
  }
}

/** List all Drive folders inside `parentId` (default: root). */
async function listFolders(parentId = 'root'): Promise<GDriveFolder[]> {
  const safe = parentId.replace(/'/g, "\\'")
  return driveList({
    q:       `'${safe}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`,
    fields:  'files(id,name)',
    orderBy: 'name',
  })
}

/** List all files inside a folder (up to 1 000 items). */
async function listFiles(folderId: string): Promise<GDriveFile[]> {
  const safe = folderId.replace(/'/g, "\\'")
  return driveList({
    q:        `'${safe}' in parents and trashed=false`,
    fields:   'files(id,name,mimeType,size)',
    orderBy:  'name',
    pageSize: '1000',
  })
}

function selectFolder(f: GDriveFolder): void {
  _folder.value = f
  localStorage.setItem(K_FOLDER, JSON.stringify(f))
}

// ── Public composable ─────────────────────────────────────────────────────────

export function useGoogleDrive() {
  return {
    isConnected:      readonly(_isConnected),
    folder:           readonly(_folder),
    loading:          readonly(_loading),
    error:            readonly(_error),
    connect,
    disconnect:       _doDisconnect,
    handleCallback,
    listFolders,
    listFiles,
    selectFolder,
  }
}
