/**
 * Google Drive integration — OAuth 2.0 PKCE, no backend required.
 *
 * ── SETUP ──────────────────────────────────────────────────────────────────
 *  1. https://console.cloud.google.com → create a project
 *  2. APIs & Services → Enable "Google Drive API"
 *  3. OAuth consent screen → add scope "drive.readonly"
 *  4. Credentials → Create OAuth client → type: "Desktop app"
 *  5. Authorized redirect URIs — add all of:
 *       http://localhost:3000/auth/google          (dev — web & Tauri devUrl)
 *       https://yourdomain.com/auth/google         (prod web)
 *       tauri://localhost/auth/google              (Tauri prod)
 *       <VITE_OAUTH_ANDROID_RELAY_URL>             (Capacitor Android & iOS relay)
 *  6. Copy the Client ID to .env:
 *       VITE_GOOGLE_CLIENT_ID=<your-client-id>.apps.googleusercontent.com
 *
 * ── HOW IT WORKS ON ANDROID & iOS ───────────────────────────────────────────
 *  Google blocks OAuth inside Android WebViews (Error 403: disallowed_useragent).
 *  Capacitor iOS always serves at capacitor://localhost regardless of iosScheme
 *  (the native bridge rejects http/https as custom scheme handlers), so a
 *  full-page WKWebView redirect would send an unregistered redirect_uri.
 *
 *  On both Android and iOS we open a system browser (@capacitor/browser):
 *  — Android: Chrome Custom Tabs
 *  — iOS:     SFSafariViewController
 *
 *  The relay page (VITE_OAUTH_ANDROID_RELAY_URL) receives the code from Google
 *  and redirects to com.etern.app://auth/google?code=... which the OS routes
 *  back to the app (Android intent filter / iOS CFBundleURLTypes).
 */

import { Capacitor } from '@capacitor/core'
import { App }       from '@capacitor/app'
import { Browser }   from '@capacitor/browser'

const CLIENT_ID         = import.meta.env.VITE_GOOGLE_CLIENT_ID         as string | undefined
const CLIENT_SECRET     = import.meta.env.VITE_GOOGLE_CLIENT_SECRET     as string | undefined
const NATIVE_RELAY_URL  = import.meta.env.VITE_OAUTH_ANDROID_RELAY_URL  as string | undefined
const SCOPE             = 'https://www.googleapis.com/auth/drive.readonly'

function isCapacitorAndroid(): boolean {
  try { return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android' }
  catch { return false }
}

function isCapacitorIOS(): boolean {
  try { return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios' }
  catch { return false }
}

/**
 * Android and iOS both use the relay URL so that Google redirects to a real
 * HTTPS page, which then issues location.replace('com.etern.app://auth/google?…').
 * That custom-scheme URL is caught by the OS (Android intent filter /
 * iOS CFBundleURLTypes) and delivered to the app via App.addListener('appUrlOpen').
 *
 * Web / Tauri navigate the WebView directly to the callback page at the app origin.
 */
function getRedirectUri(): string {
  if (typeof window === 'undefined') return ''
  if (isCapacitorAndroid() || isCapacitorIOS()) return NATIVE_RELAY_URL ?? ''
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
      // Treat as connected if the access token is still valid OR if a
      // refresh token is stored (getValidToken will renew it on first use).
      _isConnected.value = t.expiresAt > Date.now() || !!t.refreshToken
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
        ...(CLIENT_SECRET ? { client_secret: CLIENT_SECRET } : {}),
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
    // Store current path so the callback page can redirect back here
    localStorage.setItem(K_RETURN, window.location.pathname + window.location.search)

    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
    url.searchParams.set('client_id',             CLIENT_ID!)
    url.searchParams.set('redirect_uri',          getRedirectUri())
    url.searchParams.set('response_type',         'code')
    url.searchParams.set('scope',                 SCOPE)
    url.searchParams.set('access_type',           'offline')
    url.searchParams.set('prompt',                'consent')
    url.searchParams.set('code_challenge',        challenge)
    url.searchParams.set('code_challenge_method', 'S256')

    if (isCapacitorAndroid() || isCapacitorIOS()) {
      // Android (Chrome Custom Tabs) & iOS (SFSafariViewController):
      // Google redirects to the relay URL → relay → com.etern.app://auth/google?code=…
      // Android routes it via the intent filter; iOS via CFBundleURLTypes in Info.plist.
      // We capture it with App.addListener('appUrlOpen').
      const listener = await App.addListener('appUrlOpen', async (event) => {
        await listener.remove()
        try { await Browser.close() } catch { /* already closed */ }
        try {
          const redirectUrl = new URL(event.url)
          const code        = redirectUrl.searchParams.get('code')
          const oauthError  = redirectUrl.searchParams.get('error')
          if (oauthError || !code) {
            _error.value   = oauthError ?? 'Authentication cancelled'
            _loading.value = false
            return
          }
          await handleCallback(code)
        } catch {
          _error.value   = 'Authentication failed'
          _loading.value = false
        }
      })
      await Browser.open({ url: url.toString() })
    } else {
      // Web / Tauri: full-page redirect inside the WebView to the callback page.
      window.location.href = url.toString()
    }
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
  if (!verifier || !CLIENT_ID) {
    _error.value = 'Missing PKCE verifier or client ID — please try connecting again'
    return false
  }
  try {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method:  'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id:     CLIENT_ID,
        ...(CLIENT_SECRET ? { client_secret: CLIENT_SECRET } : {}),
        redirect_uri:  getRedirectUri(),
        code_verifier: verifier,
        grant_type:    'authorization_code',
      }),
    })
    const data = await res.json() as {
      error?: string
      error_description?: string
      access_token?: string
      refresh_token?: string
      expires_in?: number
    }
    if (data.error || !data.access_token) {
      _error.value = data.error_description ?? data.error ?? 'Token exchange failed'
      return false
    }

    const tokens: TokenSet = {
      accessToken:  data.access_token,
      refreshToken: data.refresh_token,
      expiresAt:    Date.now() + (data.expires_in ?? 3600) * 1000,
    }
    localStorage.setItem(K_TOKENS, JSON.stringify(tokens))
    localStorage.removeItem(K_VERIFIER)
    _isConnected.value = true
    return true
  } catch (e) {
    _error.value = e instanceof Error ? e.message : 'Network error during token exchange'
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
export async function listFolders(parentId = 'root'): Promise<GDriveFolder[]> {
  const safe = parentId.replace(/'/g, "\\'")
  return driveList({
    q:       `'${safe}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`,
    fields:  'files(id,name)',
    orderBy: 'name',
  })
}

/** List all files inside a folder (up to 1 000 items). */
export async function listFiles(folderId: string): Promise<GDriveFile[]> {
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

/**
 * Downloads the raw bytes of a Drive file by its ID.
 * Requires a valid OAuth token (will auto-refresh if needed).
 * Returns `null` if the user is not authenticated or the request fails.
 */
export interface DriveDownloadProgress { loaded: number; total: number }

export async function downloadDriveFile(
  fileId: string,
  onProgress?: (p: DriveDownloadProgress) => void,
): Promise<Blob | null> {
  const token = await getValidToken()
  if (!token) return null
  try {
    const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
    if (!res.ok) return null
    // Stream the response to report download progress.
    if (onProgress && res.body) {
      const contentLength = Number(res.headers.get('content-length') ?? 0)
      const reader = res.body.getReader()
      const chunks: Uint8Array[] = []
      let loaded = 0
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        chunks.push(value)
        loaded += value.byteLength
        onProgress({ loaded, total: contentLength || loaded })
      }
      return new Blob(chunks)
    }
    return await res.blob()
  } catch { return null }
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
