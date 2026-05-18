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
  info:      'I',
  up:        '↑',
  down:      '↓',
  left:      '←',
  right:     '→',
  trigger_l: 'Q',
  trigger_r: 'E',
}

// ── Gamepad button symbols per family ────────────────────────────────────────
// PlayStation uses standard symbol notation; Xbox/Switch/Generic use letters.
type GamepadFamily = 'xbox' | 'playstation' | 'switch' | 'gamepad'

const GAMEPAD_SYMBOLS: Record<GamepadFamily, Record<GameAction, string>> = {
  xbox: {
    confirm: 'A', cancel: 'B', menu: '☰', options: '⋯', info: 'Y',
    up: '↑', down: '↓', left: '←', right: '→',
    trigger_l: 'LB', trigger_r: 'RB',
  },
  playstation: {
    confirm: '✕', cancel: '○', menu: 'Opt', options: '⋯', info: '△',
    up: '↑', down: '↓', left: '←', right: '→',
    trigger_l: 'L1', trigger_r: 'R1',
  },
  switch: {
    confirm: 'A', cancel: 'B', menu: '+', options: '−', info: 'X',
    up: '↑', down: '↓', left: '←', right: '→',
    trigger_l: 'L', trigger_r: 'R',
  },
  gamepad: {
    confirm: 'A', cancel: 'B', menu: 'St', options: 'Se', info: 'Y',
    up: '↑', down: '↓', left: '←', right: '→',
    trigger_l: 'LB', trigger_r: 'RB',
  },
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
