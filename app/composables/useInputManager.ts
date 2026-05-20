// ── Types ─────────────────────────────────────────────────────────────────────
export type InputDevice =
  | 'touch'
  | 'keyboard'
  | 'xbox'
  | 'playstation'
  | 'switch'
  | 'gamepad'

export const INPUT_DEVICE_LABELS: Record<InputDevice, string> = {
  touch:       'Touch',
  keyboard:    'Keyboard & Mouse',
  xbox:        'Xbox Controller',
  playstation: 'PlayStation Controller',
  switch:      'Nintendo Switch',
  gamepad:     'Gamepad',
}

// ── Platform capability checks ────────────────────────────────────────────────
// Gamepad API: available on Web, Android WebView, Tauri (WebView2/WKWebView).
// NOT available on iOS WKWebView < 16.2, and unreliable on Linux WebKitGTK
// (gamepadconnected event often doesn't fire there).
function _supportsGamepad(): boolean {
  return typeof navigator !== 'undefined' &&
    typeof navigator.getGamepads === 'function'
}

// Touch: true on Android, iOS, and touch-capable desktop screens.
function _isTouchDevice(): boolean {
  return typeof window !== 'undefined' &&
    ('ontouchstart' in window || navigator.maxTouchPoints > 0)
}

// ── Singleton state (shared across all component instances) ───────────────────
// Default to 'touch' on touch-capable devices, 'keyboard' otherwise.
// This is re-evaluated inside _init() which runs client-side only.
const _activeInput    = ref<InputDevice>('keyboard')
const _pressedKeys    = shallowRef<Set<string>>(new Set())
const _pressedButtons = shallowRef<Set<number>>(new Set())

// ── Helpers ───────────────────────────────────────────────────────────────────
function identifyGamepad(id: string): InputDevice {
  const s = id.toLowerCase()
  if (s.includes('xbox') || s.includes('045e')) return 'xbox'
  if (
    s.includes('playstation') || s.includes('dualshock') ||
    s.includes('dualsense')   || s.includes('054c')
  ) return 'playstation'
  if (
    s.includes('nintendo')       || s.includes('057e') ||
    s.includes('pro controller') || s.includes('joy-con')
  ) return 'switch'
  return 'gamepad'
}

function switchInput(device: InputDevice): void {
  if (_activeInput.value !== device) {
    console.log(`Changing input to: ${device}`)
    _activeInput.value = device
  }
}

// ── Safe getGamepads wrapper ──────────────────────────────────────────────────
// navigator.getGamepads() is absent on iOS < 16.2 and may throw on some
// WebKitGTK builds. Always call through this wrapper.
function _getGamepads(): Gamepad[] {
  try {
    return Array.from(navigator.getGamepads())
      .filter((g): g is Gamepad => g !== null)
  } catch {
    return []
  }
}

// ── Gamepad polling via requestAnimationFrame ─────────────────────────────────
let _rafId: number | null = null

function _pollGamepads(): void {
  const gamepads = _getGamepads()
  for (const gp of gamepads) {
    // Detect stick movement as gamepad input
    const axisActive = gp.axes.some(a => Math.abs(a) > 0.3)

    const newPressed = new Set<number>()
    for (let b = 0; b < gp.buttons.length; b++) {
      if (gp.buttons[b]!.pressed) newPressed.add(b)
    }

    const hasNewButton = [...newPressed].some(b => !_pressedButtons.value.has(b))
    if (hasNewButton || axisActive) switchInput(identifyGamepad(gp.id))

    const changed =
      newPressed.size !== _pressedButtons.value.size ||
      [...newPressed].some(b => !_pressedButtons.value.has(b))

    if (changed) _pressedButtons.value = newPressed
  }
  _rafId = requestAnimationFrame(_pollGamepads)
}

function _startPolling(): void {
  if (_rafId === null) _rafId = requestAnimationFrame(_pollGamepads)
}

function _stopPolling(): void {
  if (_rafId !== null) { cancelAnimationFrame(_rafId); _rafId = null }
}

// ── DOM event handlers ────────────────────────────────────────────────────────
function _onKeyDown(e: KeyboardEvent): void {
  const next = new Set(_pressedKeys.value)
  next.add(e.code)
  _pressedKeys.value = next
  switchInput('keyboard')
}

function _onKeyUp(e: KeyboardEvent): void {
  const next = new Set(_pressedKeys.value)
  next.delete(e.code)
  _pressedKeys.value = next
}

// On Android, every touchend is followed by synthetic mousemove + mousedown
// events fired by the OS for legacy compatibility. Guard against these fakes
// by suppressing pointer-based switching for a short window after any touch.
let _lastTouchMs = 0
const _TOUCH_GUARD_MS = 600

const _onPointer = (): void => {
  if (Date.now() - _lastTouchMs < _TOUCH_GUARD_MS) return  // synthetic event — ignore
  switchInput('keyboard')
}

const _onTouch = (): void => {
  _lastTouchMs = Date.now()
  switchInput('touch')
}

// ── Gamepad setup ─────────────────────────────────────────────────────────────
function _setupGamepad(): void {
  if (!_supportsGamepad()) return

  // Standard event — fires on Web, Android WebView, Tauri/WebView2, Tauri/WKWebView
  window.addEventListener('gamepadconnected', (e: GamepadEvent) => {
    switchInput(identifyGamepad(e.gamepad.id))
    _startPolling()
  })

  window.addEventListener('gamepaddisconnected', () => {
    if (_getGamepads().length === 0) _stopPolling()
  })

  // Proactive fallback poll every 1 s — needed for:
  //   • Linux/WebKitGTK where gamepadconnected often doesn't fire
  //   • Gamepads connected before the page loaded (e.g. hot reload)
  const _probeInterval = setInterval(() => {
    const gp = _getGamepads()[0]
    if (gp && _rafId === null) {
      switchInput(identifyGamepad(gp.id))
      _startPolling()
    }
  }, 1000)

  // Run once immediately to catch pre-connected gamepads
  const existing = _getGamepads()[0]
  if (existing) {
    switchInput(identifyGamepad(existing.id))
    _startPolling()
  }

  // Silence unused-variable lint; interval intentionally kept alive
  void _probeInterval
}

// ── Initialization (runs exactly once) ────────────────────────────────────────
let _initialized = false

function _init(): void {
  if (_initialized || typeof window === 'undefined') return
  _initialized = true

  // Set sensible default for touch-first platforms (Android, iOS)
  if (_isTouchDevice()) _activeInput.value = 'touch'

  window.addEventListener('keydown',    _onKeyDown)
  window.addEventListener('keyup',      _onKeyUp)
  window.addEventListener('mousemove',  _onPointer, { passive: true })
  window.addEventListener('mousedown',  _onPointer, { passive: true })
  window.addEventListener('touchstart', _onTouch,   { passive: true })

  _setupGamepad()
}

// ── Public composable ─────────────────────────────────────────────────────────
export function useInputManager() {
  _init()

  return {
    /** Currently active input device */
    activeInput:    readonly(_activeInput),
    /** Set of currently pressed KeyboardEvent.code values (e.g. 'Space', 'KeyA') */
    pressedKeys:    readonly(_pressedKeys),
    /** Set of currently pressed Gamepad button indices (standard layout) */
    pressedButtons: readonly(_pressedButtons),
  }
}
