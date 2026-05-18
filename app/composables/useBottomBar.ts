import type { GameAction } from '~/composables/useControlGlyphs'

export interface BottomBarHint {
  /** Which logical action this hint represents (maps to glyph + key symbol) */
  action: GameAction
  /** Display label shown next to the glyph, e.g. "Advance" */
  label: string
  /** Whether this hint appears on the left or right side of the bar */
  side: 'left' | 'right'
}

// ── Singleton state ───────────────────────────────────────────────────────────
const _hints       = ref<BottomBarHint[]>([])
const _showNavMenu  = ref(true)
// Version counters: cleanup only fires if no newer call has replaced the state
let _hintsVersion   = 0
let _navMenuVersion = 0

// ── Public composable ─────────────────────────────────────────────────────────
export function useBottomBar() {
  /**
   * Declare hints for the current screen.
   * Automatically clears when the calling component unmounts,
   * but only if no later call has already set new hints.
   */
  function setHints(hints: BottomBarHint[]): void {
    const v = ++_hintsVersion
    _hints.value = hints
    onUnmounted(() => { if (_hintsVersion === v) _hints.value = [] })
  }

  /** Update hints without registering a cleanup hook — safe to call from watchers */
  function setHintsLive(hints: BottomBarHint[]): void {
    _hints.value = hints
  }

  /**
   * Show or hide the centre NavMenu.
   * Defaults back to `true` when the calling component unmounts,
   * but only if no later call has already updated the flag.
   */
  function setNavMenu(show: boolean): void {
    const v = ++_navMenuVersion
    _showNavMenu.value = show
    onUnmounted(() => { if (_navMenuVersion === v) _showNavMenu.value = true })
  }

  return {
    hints:       readonly(_hints),
    showNavMenu: readonly(_showNavMenu),
    setHints,
    setHintsLive,
    setNavMenu,
  }
}
