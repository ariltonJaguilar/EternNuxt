// ── Singleton state ───────────────────────────────────────────────────────────
const _focusedIndex   = ref(0)
const _itemCount      = ref(0)
const _onConfirm      = shallowRef<(() => void) | null>(null)
const _onCancel       = shallowRef<(() => void) | null>(null)
let _navVersion       = 0

// Custom 2D navigation override
export type CustomNavHandler = {
  up?():      void
  down?():    void
  left?():    void
  right?():   void
  confirm?(): void
  cancel?():  void
  extra?():   void   // Y (Xbox) / X (Switch) / △ (PS) / I (keyboard)
}
const _customNav     = shallowRef<CustomNavHandler | null>(null)
let _customNavVersion = 0

let _navInitialized   = false
let _prevGpButtons: boolean[] = []
let _analogOnCooldown = false

const ANALOG_DEADZONE  = 0.5
const ANALOG_REPEAT_MS = 280

// ── Internal helpers ──────────────────────────────────────────────────────────
function _move(delta: number) {
  if (_itemCount.value <= 1) return
  _focusedIndex.value =
    ((_focusedIndex.value + delta) + _itemCount.value) % _itemCount.value
}

function _confirm() {
  _onConfirm.value?.()
}

function _cancel() {
  _onCancel.value?.()
}

function _startAnalogCooldown() {
  _analogOnCooldown = true
  setTimeout(() => { _analogOnCooldown = false }, ANALOG_REPEAT_MS)
}

function _getGamepads(): (Gamepad | null)[] {
  try {
    return typeof navigator?.getGamepads === 'function' ? navigator.getGamepads() : []
  } catch {
    return []
  }
}

function _pollGamepadNav() {
  const gp = _getGamepads().find(g => g != null)
  if (!gp) { _prevGpButtons = []; return }

  const buttons = gp.buttons.map(b => b.pressed)
  const was = (i: number) => _prevGpButtons[i] ?? false
  const custom = _customNav.value

  if (custom) {
    if (!was(12) && buttons[12]) custom.up?.()
    if (!was(13) && buttons[13]) custom.down?.()
    if (!was(14) && buttons[14]) custom.left?.()
    if (!was(15) && buttons[15]) custom.right?.()
    if (!was(0)  && buttons[0])  custom.confirm?.()
    if (!was(1)  && buttons[1])  custom.cancel?.()
    if (!was(3)  && buttons[3])  custom.extra?.()   // Y / △ / X

    if (!_analogOnCooldown) {
      const lx = gp.axes[0] ?? 0
      const ly = gp.axes[1] ?? 0
      if (Math.abs(ly) >= Math.abs(lx)) {
        if      (ly < -ANALOG_DEADZONE) { custom.up?.();   _startAnalogCooldown() }
        else if (ly >  ANALOG_DEADZONE) { custom.down?.(); _startAnalogCooldown() }
      } else {
        if      (lx < -ANALOG_DEADZONE) { custom.left?.();  _startAnalogCooldown() }
        else if (lx >  ANALOG_DEADZONE) { custom.right?.(); _startAnalogCooldown() }
      }
    }
    _prevGpButtons = buttons
    return
  }

  // Default linear navigation
  // DPad (standard gamepad mapping)
  if (!was(12) && buttons[12]) _move(-1)   // DPad Up
  if (!was(13) && buttons[13]) _move(1)    // DPad Down
  if (!was(14) && buttons[14]) _move(-1)   // DPad Left
  if (!was(15) && buttons[15]) _move(1)    // DPad Right
  if (!was(0)  && buttons[0])  _confirm()  // A / Cross
  if (!was(1)  && buttons[1])  _cancel()   // B / Circle / East

  // Left analog stick — dominant axis only to avoid diagonal double-moves
  if (!_analogOnCooldown) {
    const lx = gp.axes[0] ?? 0
    const ly = gp.axes[1] ?? 0

    if (Math.abs(ly) >= Math.abs(lx)) {
      // Vertical dominant
      if      (ly < -ANALOG_DEADZONE) { _move(-1); _startAnalogCooldown() }
      else if (ly >  ANALOG_DEADZONE) { _move(1);  _startAnalogCooldown() }
    } else {
      // Horizontal dominant
      if      (lx < -ANALOG_DEADZONE) { _move(-1); _startAnalogCooldown() }
      else if (lx >  ANALOG_DEADZONE) { _move(1);  _startAnalogCooldown() }
    }
  }

  // Right analog stick — proportional page scroll (no cooldown, continuous)
  const rx = gp.axes[2] ?? 0
  const ry = gp.axes[3] ?? 0
  if (Math.abs(ry) > 0.15) window.scrollBy(0, ry * 25)
  if (Math.abs(rx) > 0.15) window.scrollBy(rx * 15, 0)

  _prevGpButtons = buttons
}

function _initNavigation() {
  if (_navInitialized || typeof window === 'undefined') return
  _navInitialized = true

  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.repeat) return

    // When a text input or textarea is focused, let it handle its own keys.
    // Only Escape is forwarded (to allow blurring the field via controller cancel).
    const target = e.target as HTMLElement
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') {
      if (e.key === 'Escape') {
        // Only blur — do NOT call cancel. A second Escape (unfocused) will go back.
        target.blur()
      }
      return
    }

    const custom = _customNav.value
    if (custom) {
      switch (e.key) {
        case 'ArrowUp':    e.preventDefault(); custom.up?.();      break
        case 'ArrowDown':  e.preventDefault(); custom.down?.();    break
        case 'ArrowLeft':  e.preventDefault(); custom.left?.();    break
        case 'ArrowRight': e.preventDefault(); custom.right?.();   break
        case 'Enter':      custom.confirm?.(); break
        case 'Escape':     custom.cancel?.();  break
        case 'i': case 'I': custom.extra?.();  break
      }
      return
    }
    switch (e.key) {
      case 'ArrowUp':
      case 'ArrowLeft':
        e.preventDefault()
        _move(-1)
        break
      case 'ArrowDown':
      case 'ArrowRight':
        e.preventDefault()
        _move(1)
        break
      case 'Enter':
        _confirm()
        break
      case 'Escape':
        _cancel()
        break
    }
  })

  // Poll gamepad at 20 fps for nav inputs
  setInterval(_pollGamepadNav, 50)
}

// ── Public composable ─────────────────────────────────────────────────────────
export function useNavigation() {
  _initNavigation()

  /**
   * Register the current screen's navigable items.
   * `onConfirm` fires on Enter / A / Cross.
   * `onCancel` fires on Escape / B / Circle.
   * Both handlers reset automatically on component unmount,
   * but only if no later call has replaced them.
   */
  function setItems(count: number, onConfirm?: () => void, onCancel?: () => void) {
    const v = ++_navVersion
    _itemCount.value    = count
    _focusedIndex.value = 0
    _onConfirm.value    = onConfirm ?? null
    _onCancel.value     = onCancel  ?? null

    onUnmounted(() => {
      if (_navVersion !== v) return
      _itemCount.value    = 0
      _focusedIndex.value = 0
      _onConfirm.value    = null
      _onCancel.value     = null
    })
  }

  /**
   * Override ALL navigation with a custom 2D handler.
   * Pass `null` to remove the override.
   * Automatically cleared when the calling component unmounts.
   */
  function setCustomNav(handler: CustomNavHandler | null) {
    const v = ++_customNavVersion
    _customNav.value = handler
    onUnmounted(() => {
      if (_customNavVersion !== v) return
      _customNav.value = null
    })
  }

  return {
    focusedIndex: readonly(_focusedIndex),
    setItems,
    setCustomNav,
  }
}
