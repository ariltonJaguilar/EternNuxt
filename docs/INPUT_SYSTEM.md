# Input System

Etern detects and reacts to the active input device in real-time. The system runs client-side only, is initialized at app boot via `app/plugins/input-manager.client.ts`, and exposes a singleton reactive state that any component can subscribe to.

---

## Supported Input Devices

| Type | Value | Triggered by |
|------|-------|--------------|
| Touch | `'touch'` | `touchstart` event |
| Keyboard & Mouse | `'keyboard'` | `keydown`, `mousemove`, `mousedown` |
| Xbox Controller | `'xbox'` | Gamepad API — id matches `xbox` or vendor `045e` |
| PlayStation | `'playstation'` | Gamepad API — id matches `playstation`, `dualshock`, `dualsense` or vendor `054c` |
| Nintendo Switch | `'switch'` | Gamepad API — id matches `nintendo`, `057e`, `pro controller`, `joy-con` |
| Generic Gamepad | `'gamepad'` | Gamepad API — anything else |

Whenever the active input changes, the following line is printed to the console:
```
Changing input to: {device}
```

---

## Architecture

```
app/plugins/input-manager.client.ts   ← boots the system once at app start
app/composables/useInputManager.ts    ← singleton state + event listeners
app/composables/useControlGlyphs.ts  ← maps GameAction → glyph image path
```

### `useInputManager()` — singleton pattern

All global state (`activeInput`, `pressedKeys`, `pressedButtons`) is held at **module level** (outside the composable function). Calling `useInputManager()` from multiple components always returns the **same reactive refs** — no provider/inject needed.

Event listeners are registered exactly once via an `_initialized` flag.

### Gamepad polling

The Gamepad API does not fire events for button presses — it requires polling. The system starts a `requestAnimationFrame` loop as soon as a gamepad is connected. The loop:
1. Reads `navigator.getGamepads()` every frame
2. Compares the new button state with the previous
3. Switches `activeInput` if a new button press or axis movement (> 0.3 threshold) is detected
4. Updates `pressedButtons` only when the state changes (avoids unnecessary re-renders)

---

## Usage

### 1. Detect the active input

```vue
<script setup lang="ts">
const { activeInput, pressedKeys, pressedButtons } = useInputManager()
</script>

<template>
  <!-- Show device label -->
  <p>Active: {{ activeInput }}</p>

  <!-- Conditional UI by input type -->
  <TouchHint v-if="activeInput === 'touch'" />
  <KeyboardHint v-else-if="activeInput === 'keyboard'" />
</template>
```

### 2. React to key presses

`pressedKeys` is a `Set<string>` of currently held `KeyboardEvent.code` values.

```vue
<script setup lang="ts">
const { pressedKeys } = useInputManager()

const isConfirming = computed(() => pressedKeys.value.has('Enter') || pressedKeys.value.has('Space'))
const isMovingUp   = computed(() => pressedKeys.value.has('ArrowUp') || pressedKeys.value.has('KeyW'))
</script>
```

Common key codes: `'Enter'`, `'Escape'`, `'Space'`, `'Tab'`, `'ArrowUp'`, `'ArrowDown'`, `'ArrowLeft'`, `'ArrowRight'`, `'KeyA'`…`'KeyZ'`.

### 3. React to gamepad button presses

`pressedButtons` is a `Set<number>` of currently held button indices (Gamepad API standard layout).

```vue
<script setup lang="ts">
const { pressedButtons } = useInputManager()

const isConfirming = computed(() => pressedButtons.value.has(0)) // A / Cross / B
</script>
```

**Standard button layout:**

| Index | Xbox | PlayStation | Switch |
|-------|------|-------------|--------|
| 0 | A | Cross | B |
| 1 | B | Circle | A |
| 2 | X | Square | Y |
| 3 | Y | Triangle | X |
| 4 | LB | L1 | L |
| 5 | RB | R1 | R |
| 6 | LT | L2 | ZL |
| 7 | RT | R2 | ZR |
| 8 | Back / Select | Share | − |
| 9 | Start / Menu | Options | + |
| 12 | D-Pad ↑ | D-Pad ↑ | D-Pad ↑ |
| 13 | D-Pad ↓ | D-Pad ↓ | D-Pad ↓ |
| 14 | D-Pad ← | D-Pad ← | D-Pad ← |
| 15 | D-Pad → | D-Pad → | D-Pad → |

### 4. Show control glyphs

`useControlGlyphs()` returns a `glyph(action)` function that resolves the correct image path for the currently active device.

```vue
<script setup lang="ts">
const { glyph } = useControlGlyphs()
</script>

<template>
  <div class="flex items-center gap-2">
    <img :src="glyph('confirm')" alt="Confirm" class="h-6 w-auto" />
    <span>Press to confirm</span>
  </div>
</template>
```

---

## Available Actions

| Action | Keyboard | Touch | Xbox | PlayStation | Switch |
|--------|----------|-------|------|-------------|--------|
| `confirm` | Enter | Tap | A | Cross (✕) | A |
| `cancel` | Escape | Swipe ← | B | Circle (○) | B |
| `menu` | Space | Swipe ↑ | Start | Options | + |
| `options` | Tab | Long press | Back | Share | − |
| `up` | Arrow ↑ | Swipe ↑ | D-Pad ↑ | D-Pad ↑ | D-Pad ↑ |
| `down` | Arrow ↓ | Swipe ↓ | D-Pad ↓ | D-Pad ↓ | D-Pad ↓ |
| `left` | Arrow ← | Swipe ← | D-Pad ← | D-Pad ← | D-Pad ← |
| `right` | Arrow → | Swipe → | D-Pad → | D-Pad → | D-Pad → |
| `trigger_l` | Q | Two-finger ← | LB | L1 | L |
| `trigger_r` | E | Two-finger → | RB | R1 | R |

---

## Adding a New Action

1. Add the action string literal to `GameAction` in `app/composables/useControlGlyphs.ts`.
2. Add the path to each device entry in the `GLYPHS` map.
3. Place the image files in `public/glyphs/`.

---

## Glyph Image Files

Place images under `public/glyphs/` following this tree:

```
public/glyphs/
├── keyboard/
│   ├── enter.png       ← confirm
│   ├── escape.png      ← cancel
│   ├── space.png       ← menu
│   ├── tab.png         ← options
│   ├── arrow-up.png
│   ├── arrow-down.png
│   ├── arrow-left.png
│   ├── arrow-right.png
│   ├── q.png           ← trigger_l
│   └── e.png           ← trigger_r
├── touch/
│   ├── tap.png
│   ├── long-press.png
│   ├── swipe-up.png
│   ├── swipe-down.png
│   ├── swipe-left.png
│   ├── swipe-right.png
│   ├── two-finger-left.png
│   └── two-finger-right.png
├── xbox/
│   ├── a.png, b.png, start.png, back.png
│   ├── dpad-up.png, dpad-down.png, dpad-left.png, dpad-right.png
│   └── lb.png, rb.png
├── playstation/
│   ├── cross.png, circle.png, options.png, share.png
│   ├── dpad-up.png, dpad-down.png, dpad-left.png, dpad-right.png
│   └── l1.png, r1.png
├── switch/
│   ├── a.png, b.png, plus.png, minus.png
│   ├── dpad-up.png, dpad-down.png, dpad-left.png, dpad-right.png
│   └── l.png, r.png
└── gamepad/
    ├── btn-south.png, btn-east.png, start.png, select.png
    ├── dpad-up.png, dpad-down.png, dpad-left.png, dpad-right.png
    └── lb.png, rb.png
```

---

## Displaying Device Labels

```ts
import { INPUT_DEVICE_LABELS } from '~/composables/useInputManager'

const { activeInput } = useInputManager()
const label = computed(() => INPUT_DEVICE_LABELS[activeInput.value])
// e.g. "Xbox Controller", "Touch", "Keyboard & Mouse"
```
