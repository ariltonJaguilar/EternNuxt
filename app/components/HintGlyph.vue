<script setup lang="ts">
import type { GameAction } from '~/composables/useControlGlyphs'

const props = defineProps<{ action: GameAction }>()

const { activeInput } = useInputManager()

// ── Keyboard key labels ───────────────────────────────────────────────────────
const KEYBOARD_LABELS: Record<GameAction, string> = {
  confirm:   'Enter',
  cancel:    'Esc',
  menu:      'Space',
  options:   'Tab',
  info:      'Y',
  delete:    'F',
  up:        '↑',
  down:      '↓',
  left:      'Z',
  right:     'X',
  trigger_l: 'Q',
  trigger_r: 'E',
}

// ── Gamepad button symbols per family ────────────────────────────────────────
// PlayStation uses standard symbol notation; Xbox/Switch/Generic use letters.
type GamepadFamily = 'xbox' | 'playstation' | 'switch' | 'gamepad'

const GAMEPAD_SYMBOLS: Record<GamepadFamily, Record<GameAction, string>> = {
  xbox:        { confirm: 'A', cancel: 'B', menu: '☰', options: '⋯', info: 'Y', delete: 'Y',
    up: '↑', down: '↓', left: '←', right: '→', trigger_l: 'LB', trigger_r: 'RB' },
  playstation: { confirm: '✕', cancel: '○', menu: 'Opt', options: '⋯', info: '△', delete: '△',
    up: '↑', down: '↓', left: '←', right: '→', trigger_l: 'L1', trigger_r: 'R1' },
  switch:      { confirm: 'A', cancel: 'B', menu: '+', options: '−', info: 'X', delete: 'Y',
    up: '↑', down: '↓', left: '←', right: '→', trigger_l: 'L', trigger_r: 'R' },
  gamepad:     { confirm: 'A', cancel: 'B', menu: 'St', options: 'Se', info: 'Y', delete: 'Y',
    up: '↑', down: '↓', left: '←', right: '→', trigger_l: 'LB', trigger_r: 'RB' },
}

const isKeyboard = computed(() => activeInput.value === 'keyboard')
const isGamepad  = computed(() =>
  activeInput.value === 'xbox'        ||
  activeInput.value === 'playstation' ||
  activeInput.value === 'switch'      ||
  activeInput.value === 'gamepad'
)

const keyLabel = computed(() => KEYBOARD_LABELS[props.action] ?? props.action)

const gamepadSymbol = computed(() => {
  const family = activeInput.value as GamepadFamily
  // For left/right navigation, prefer trigger buttons (L1/R1, LB/RB, etc.)
  if (props.action === 'left') {
    return GAMEPAD_SYMBOLS[family]?.['trigger_l'] ?? GAMEPAD_SYMBOLS[family]?.['left'] ?? props.action
  }
  if (props.action === 'right') {
    return GAMEPAD_SYMBOLS[family]?.['trigger_r'] ?? GAMEPAD_SYMBOLS[family]?.['right'] ?? props.action
  }
  return GAMEPAD_SYMBOLS[family]?.[props.action] ?? props.action
})
</script>

<template>
  <!-- Keyboard: rounded rectangle key cap -->
  <span v-if="isKeyboard" class="hint-glyph-key">{{ keyLabel }}</span>

  <!-- Gamepad: circle with button symbol -->
  <span v-else-if="isGamepad" class="hint-glyph-btn">{{ gamepadSymbol }}</span>

  <!-- Touch: render nothing (hints are hidden at BottomBar level) -->
</template>
