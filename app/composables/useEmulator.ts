/**
 * useEmulator — placeholder for emulator launcher integration.
 *
 * Future integrations:
 *  - Tauri: shell plugin to spawn RetroArch / external emulators
 *  - Capacitor: AppLauncher plugin on mobile
 *  - EmulatorJS: in-browser emulation (no native required)
 */

export interface EmulatorOptions {
  core?: string          // e.g. 'nestopia', 'mgba', 'pcsx_rearmed'
  romPath?: string       // absolute path to ROM file
  saveStatePath?: string // path to a save-state file
}

export const useEmulator = () => {
  const isLaunching = ref(false)
  const lastError   = ref<string | null>(null)

  /**
   * Launch RetroArch with the given ROM.
   * TODO: implement via `@tauri-apps/plugin-shell` on desktop,
   *       or via Capacitor AppLauncher on mobile.
   */
  async function launchRetroArch(options: EmulatorOptions = {}): Promise<void> {
    isLaunching.value = true
    lastError.value   = null
    try {
      console.info('[useEmulator] launchRetroArch — not yet implemented', options)
      // Example (Tauri, future):
      // const { Command } = await import('@tauri-apps/plugin-shell')
      // await Command.create('retroarch', [options.romPath ?? '']).execute()
    } catch (err) {
      lastError.value = String(err)
      console.error('[useEmulator] launchRetroArch error:', err)
    } finally {
      isLaunching.value = false
    }
  }

  /**
   * Launch any external emulator by ID.
   * TODO: maintain a registry of known emulators and their launch commands.
   */
  async function launchExternalEmulator(
    emulatorId: string,
    options: EmulatorOptions = {},
  ): Promise<void> {
    isLaunching.value = true
    lastError.value   = null
    try {
      console.info('[useEmulator] launchExternalEmulator — not yet implemented', { emulatorId, options })
    } catch (err) {
      lastError.value = String(err)
      console.error('[useEmulator] launchExternalEmulator error:', err)
    } finally {
      isLaunching.value = false
    }
  }

  return { isLaunching, lastError, launchRetroArch, launchExternalEmulator }
}
