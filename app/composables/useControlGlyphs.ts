import type { InputDevice } from '~/composables/useInputManager'

// ── Types ─────────────────────────────────────────────────────────────────────
export type GameAction =
  | 'confirm'
  | 'cancel'
  | 'menu'
  | 'options'
  | 'info'
  | 'delete'
  | 'up' | 'down' | 'left' | 'right'
  | 'trigger_l' | 'trigger_r'

type GlyphMap = Record<GameAction, string>

// ── Glyph paths per device ────────────────────────────────────────────────────
// Place image files under public/glyphs/{device}/{file}.png
// See docs/INPUT_SYSTEM.md for the full expected file tree.
const GLYPHS: Record<InputDevice, GlyphMap> = {
  keyboard: {
    confirm:   '/glyphs/keyboard/enter.png',
    cancel:    '/glyphs/keyboard/escape.png',
    menu:      '/glyphs/keyboard/space.png',
    options:   '/glyphs/keyboard/tab.png',
    info:      '/glyphs/keyboard/i.png',
    delete:    '/glyphs/keyboard/f.png',
    up:        '/glyphs/keyboard/arrow-up.png',
    down:      '/glyphs/keyboard/arrow-down.png',
    left:      '/glyphs/keyboard/arrow-left.png',
    right:     '/glyphs/keyboard/arrow-right.png',
    trigger_l: '/glyphs/keyboard/q.png',
    trigger_r: '/glyphs/keyboard/e.png',
  },
  touch: {
    confirm:   '/glyphs/touch/tap.png',
    cancel:    '/glyphs/touch/swipe-left.png',
    menu:      '/glyphs/touch/swipe-up.png',
    options:   '/glyphs/touch/long-press.png',
    info:      '/glyphs/touch/long-press.png',
    delete:    '/glyphs/touch/long-press.png',
    up:        '/glyphs/touch/swipe-up.png',
    down:      '/glyphs/touch/swipe-down.png',
    left:      '/glyphs/touch/swipe-left.png',
    right:     '/glyphs/touch/swipe-right.png',
    trigger_l: '/glyphs/touch/two-finger-left.png',
    trigger_r: '/glyphs/touch/two-finger-right.png',
  },
  xbox: {
    confirm:   '/glyphs/xbox/a.png',
    cancel:    '/glyphs/xbox/b.png',
    menu:      '/glyphs/xbox/start.png',
    options:   '/glyphs/xbox/back.png',
    info:      '/glyphs/xbox/y.png',
    delete:    '/glyphs/xbox/y.png',
    up:        '/glyphs/xbox/dpad-up.png',
    down:      '/glyphs/xbox/dpad-down.png',
    left:      '/glyphs/xbox/dpad-left.png',
    right:     '/glyphs/xbox/dpad-right.png',
    trigger_l: '/glyphs/xbox/lb.png',
    trigger_r: '/glyphs/xbox/rb.png',
  },
  playstation: {
    confirm:   '/glyphs/playstation/cross.png',
    cancel:    '/glyphs/playstation/circle.png',
    menu:      '/glyphs/playstation/options.png',
    options:   '/glyphs/playstation/share.png',
    info:      '/glyphs/playstation/triangle.png',
    delete:    '/glyphs/playstation/triangle.png',
    up:        '/glyphs/playstation/dpad-up.png',
    down:      '/glyphs/playstation/dpad-down.png',
    left:      '/glyphs/playstation/dpad-left.png',
    right:     '/glyphs/playstation/dpad-right.png',
    trigger_l: '/glyphs/playstation/l1.png',
    trigger_r: '/glyphs/playstation/r1.png',
  },
  switch: {
    confirm:   '/glyphs/switch/a.png',
    cancel:    '/glyphs/switch/b.png',
    menu:      '/glyphs/switch/plus.png',
    options:   '/glyphs/switch/minus.png',
    info:      '/glyphs/switch/x.png',
    delete:    '/glyphs/switch/y.png',
    up:        '/glyphs/switch/dpad-up.png',
    down:      '/glyphs/switch/dpad-down.png',
    left:      '/glyphs/switch/dpad-left.png',
    right:     '/glyphs/switch/dpad-right.png',
    trigger_l: '/glyphs/switch/l.png',
    trigger_r: '/glyphs/switch/r.png',
  },
  gamepad: {
    confirm:   '/glyphs/gamepad/btn-south.png',
    cancel:    '/glyphs/gamepad/btn-east.png',
    menu:      '/glyphs/gamepad/start.png',
    options:   '/glyphs/gamepad/select.png',
    info:      '/glyphs/gamepad/btn-north.png',
    delete:    '/glyphs/gamepad/btn-north.png',
    up:        '/glyphs/gamepad/dpad-up.png',
    down:      '/glyphs/gamepad/dpad-down.png',
    left:      '/glyphs/gamepad/dpad-left.png',
    right:     '/glyphs/gamepad/dpad-right.png',
    trigger_l: '/glyphs/gamepad/lb.png',
    trigger_r: '/glyphs/gamepad/rb.png',
  },
}

// ── Composable ────────────────────────────────────────────────────────────────
export function useControlGlyphs() {
  const { activeInput } = useInputManager()

  /**
   * Returns the public path to the glyph image for the given action,
   * automatically resolved for the currently active input device.
   *
   * Usage: <img :src="glyph('confirm')" alt="Confirm" />
   */
  function glyph(action: GameAction): string {
    const map = GLYPHS[activeInput.value] ?? GLYPHS.keyboard
    return map[action] ?? ''
  }

  return { glyph, activeInput }
}
