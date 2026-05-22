/**
 * useEmulator — launches external native emulators per-platform.
 *
 * Mirrors the Flutter `EmulatorService` flow:
 *  - Android   → Intent (am-style: -n pkg/activity --es KEY VALUE  OR  -a VIEW -d {uri} -t mime)
 *  - iOS       → Share Sheet (UIActivityViewController) so the user can pick a
 *                target emulator (RetroArch, Delta, Provenance…). No URL scheme
 *                is reliable across sideloaded emulators; sharing the .rom file
 *                is the cross-emulator pattern Flutter uses too.
 *  - Windows / macOS / Linux → Tauri Rust command `launch_emulator` (spawns
 *                a detached process; resolves bare exe names on Windows and
 *                handles macOS `.app` bundles via `open -a … --args …`).
 *
 * The emulator + its argument template come from `/systems/<id>.json` — same
 * format the Flutter project uses, with `{file.path}` / `{file.uri}` tokens
 * replaced with the resolved ROM location.
 */

import { ref } from 'vue'
import { usePlatform, type Platform } from './usePlatform'
import {
  loadEmulatorsForSystem,
  getSelectedEmulatorId,
  resolveEmulator,
  getEmulatorExecutablePath,
  type EmulatorInfo,
} from './useEmulatorSettings'
import { resolveRomPath } from './useRomFile'
import { storageLaunchIntent } from './useStoragePlugin'

// ── Public types ─────────────────────────────────────────────────────────────

export interface LaunchOptions {
  /** Already-resolved emulator (skips JSON lookup). */
  emulator?: EmulatorInfo
}

export interface LaunchResult {
  ok:           boolean
  error:        string | null
  /** True when the chosen emulator is the in-app EmulatorJS — caller should route to /play. */
  isEmulatorJs: boolean
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Split a shell-style argument string, respecting double-quoted groups. */
function parseShellArgs(argsStr: string): string[] {
  const out: string[] = []
  const re = /"[^"]*"|[^\s]+/g
  for (const m of argsStr.matchAll(re)) {
    let a = m[0]
    if (a.length >= 2 && a.startsWith('"') && a.endsWith('"')) a = a.slice(1, -1)
    out.push(a)
  }
  return out
}

interface AndroidIntentSpec {
  package?:  string
  activity?: string
  action?:   string
  dataUri?:  string
  mimeType?: string
  extras:    Record<string, string>
}

/** Parse Flutter-style `launch_arguments` (am-style) into an Intent spec. */
function parseAndroidIntentArgs(raw: string): AndroidIntentSpec {
  const args = parseShellArgs(raw)
  const spec: AndroidIntentSpec = { extras: {} }

  for (let i = 0; i < args.length; i++) {
    const tok = args[i]
    if (tok === '-n' && i + 1 < args.length) {
      const comp = args[++i]!
      const slash = comp.indexOf('/')
      if (slash > 0) {
        spec.package  = comp.slice(0, slash)
        spec.activity = comp.slice(slash + 1)
      } else {
        spec.package = comp
      }
    } else if ((tok === '--es' || tok === '-e') && i + 2 < args.length) {
      const k = args[++i]!
      const v = args[++i]!
      spec.extras[k] = v
    } else if (tok === '-a' && i + 1 < args.length) {
      spec.action = args[++i]!
    } else if (tok === '-d' && i + 1 < args.length) {
      spec.dataUri = args[++i]!
    } else if (tok === '-t' && i + 1 < args.length) {
      spec.mimeType = args[++i]!
    } else if (tok === '-p' && i + 1 < args.length) {
      spec.package = args[++i]!
    }
  }
  return spec
}

function isSteamUri(s: string): boolean {
  return s.startsWith('steam://')
}

// ── Composable ───────────────────────────────────────────────────────────────

export const useEmulator = () => {
  const isLaunching = ref(false)
  const lastError   = ref<string | null>(null)

  function fail(msg: string): LaunchResult {
    lastError.value = msg
    console.error('[useEmulator]', msg)
    return { ok: false, error: msg, isEmulatorJs: false }
  }

  async function launchAndroid(
    cfg: Record<string, unknown>,
    rom: { kind: 'absolute'; path: string } | { kind: 'content'; uri: string } | null,
  ): Promise<LaunchResult> {
    let raw = String(cfg.launch_arguments ?? cfg.args ?? '')
    if (!raw) return fail('launch_arguments ausente no JSON do emulador.')

    const absPath = rom?.kind === 'absolute' ? rom.path : ''
    const fileUri = rom?.kind === 'content'
      ? rom.uri
      : (absPath ? `file://${encodeURI(absPath)}` : '')

    raw = raw
      .replaceAll('{file.path}', `"${absPath}"`)
      .replaceAll('{file.uri}',  `"${fileUri}"`)

    const spec = parseAndroidIntentArgs(raw)
    if (!spec.package && !spec.action) {
      return fail('Intent inválido (sem package nem action).')
    }

    try {
      await storageLaunchIntent({
        action:   spec.action,
        package:  spec.package,
        activity: spec.activity,
        dataUri:  spec.dataUri,
        // Provide filePath so the plugin can synthesize a FileProvider URI
        // when the JSON only referenced {file.path} (no explicit -d).
        filePath: !spec.dataUri && rom?.kind === 'absolute' ? rom.path : undefined,
        mimeType: spec.mimeType,
        extras:   spec.extras,
      })
      return { ok: true, error: null, isEmulatorJs: false }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      if (/activitynotfound|no app/i.test(msg)) {
        return fail('Emulador não encontrado. Instale o app correspondente e tente novamente.')
      }
      return fail(`Falha ao iniciar emulador: ${msg}`)
    }
  }

  async function launchIos(
    rom: { kind: 'absolute'; path: string } | { kind: 'content'; uri: string } | null,
  ): Promise<LaunchResult> {
    if (!rom || rom.kind !== 'absolute') {
      return fail('ROM não disponível como arquivo local. Importe-a para o app antes de jogar.')
    }
    try {
      // Lazy-load so web/desktop builds don't bundle @capacitor/share.
      const mod = await import('@capacitor/share').catch(() => null as unknown as { Share?: { share: (o: Record<string, unknown>) => Promise<unknown> } })
      const Share = mod?.Share
      if (!Share) {
        return fail('Plugin @capacitor/share não instalado. Rode: npm install @capacitor/share && npx cap sync ios')
      }
      const fileUri = rom.path.startsWith('file://') ? rom.path : `file://${rom.path}`
      await Share.share({
        title:       'Abrir ROM',
        url:         fileUri,
        dialogTitle: 'Abrir com…',
      })
      return { ok: true, error: null, isEmulatorJs: false }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      if (/cancel/i.test(msg)) {
        return { ok: true, error: null, isEmulatorJs: false }  // user dismissed
      }
      return fail(`Falha ao abrir o seletor: ${msg}`)
    }
  }

  async function launchDesktop(
    cfg: Record<string, unknown>,
    rom: { kind: 'absolute'; path: string } | { kind: 'content'; uri: string } | null,
    emulatorUniqueId?: string,
  ): Promise<LaunchResult> {
    if (!rom || rom.kind !== 'absolute') {
      return fail('Caminho da ROM não encontrado. Verifique a pasta de ROMs em Configurações.')
    }
    // User-configured path takes priority over the JSON default.
    const customExe  = emulatorUniqueId ? getEmulatorExecutablePath(emulatorUniqueId) : null
    const executable = (customExe || String(cfg.executable ?? '')).trim()
    const rawArgs    = String(cfg.args ?? cfg.launch_arguments ?? '').trim()
    if (!executable) return fail('Executável não configurado. Defina o caminho do emulador em Configurações → Emuladores.')

    // Steam-style URIs go through the OS shell.
    if (isSteamUri(executable)) {
      try {
        const { open: openShell } = await import('@tauri-apps/plugin-shell')
        await openShell(executable)
        return { ok: true, error: null, isEmulatorJs: false }
      } catch (err) {
        return fail(`Falha ao abrir Steam: ${err instanceof Error ? err.message : String(err)}`)
      }
    }

    const resolved = rawArgs
      .replaceAll('{file.path}', rom.path)
      .replaceAll('{file.uri}',  `file://${encodeURI(rom.path)}`)
    const args = parseShellArgs(resolved)
    if (!rawArgs.includes('{file.path}') && !rawArgs.includes('{file.uri}')) {
      args.push(rom.path)
    }

    try {
      const { invoke } = await import('@tauri-apps/api/core')
      await invoke<number>('launch_emulator', { executable, args })
      return { ok: true, error: null, isEmulatorJs: false }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      return fail(`Falha ao iniciar emulador: ${msg}`)
    }
  }

  /**
   * Launch the user's selected emulator for `systemId` with `romName`.
   *
   * Returns `isEmulatorJs: true` when the chosen entry is the synthetic
   * in-app EmulatorJS — the caller is then expected to navigate to /play
   * instead of relying on a native launch.
   */
  async function launchExternal(
    systemId: string,
    romName:  string,
    opts:     LaunchOptions = {},
  ): Promise<LaunchResult> {
    isLaunching.value = true
    lastError.value   = null
    try {
      const platformApi  = usePlatform()
      const detected     = platformApi.platform.value
      const platformKey: Platform = detected === 'web' ? 'android' : detected

      // 1. Pick the emulator
      let chosen: EmulatorInfo | null = opts.emulator ?? null
      if (!chosen) {
        const sys   = await loadEmulatorsForSystem(systemId, platformKey)
        const saved = getSelectedEmulatorId(systemId)
        chosen      = sys ? resolveEmulator(sys.emulators, saved) : null
      }
      if (!chosen) {
        return fail(`Nenhum emulador configurado para ${systemId} em ${platformKey}.`)
      }
      if (chosen.isEmulatorJs) {
        return { ok: true, error: null, isEmulatorJs: true }
      }

      // 2. Load full platform config from /systems/<id>.json
      let platformCfg: Record<string, unknown> | undefined
      try {
        const res = await fetch(`/systems/${systemId}.json`)
        if (!res.ok) return fail(`Não foi possível carregar /systems/${systemId}.json`)
        const data = await res.json() as {
          emulators?: Array<{ unique_id: string; platforms?: Record<string, Record<string, unknown>> }>
        }
        const raw = (data.emulators ?? []).find(e => e.unique_id === chosen!.uniqueId)
        platformCfg = raw?.platforms?.[platformKey]
      } catch (err) {
        return fail(`Erro ao ler configuração do sistema: ${err instanceof Error ? err.message : String(err)}`)
      }
      if (!platformCfg) {
        return fail(`O emulador "${chosen.name}" não tem configuração para ${platformKey}.`)
      }

      // 3. Resolve ROM
      const rom = await resolveRomPath(systemId, romName)
      if (!rom) {
        return fail(`ROM "${romName}" não encontrada localmente. Importe-a ou ajuste a pasta de ROMs.`)
      }

      // 4. Dispatch
      if (platformKey === 'android') return await launchAndroid(platformCfg, rom)
      if (platformKey === 'ios')     return await launchIos(rom)
      return await launchDesktop(platformCfg, rom, chosen.uniqueId)

    } catch (err) {
      return fail(err instanceof Error ? err.message : String(err))
    } finally {
      isLaunching.value = false
    }
  }

  /** @deprecated Use `launchExternal(systemId, romName)`. Kept for backward compat. */
  async function launchRetroArch(_options: { romPath?: string; core?: string } = {}): Promise<void> {
    console.warn('[useEmulator] launchRetroArch() is deprecated — use launchExternal()')
  }

  return {
    isLaunching,
    lastError,
    launchExternal,
    launchRetroArch,
  }
}
