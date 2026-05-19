<script setup lang="ts">
const { activeInput }           = useInputManager()
const { hints, showNavMenu }    = useBottomBar()

const isTouch      = computed(() => activeInput.value === 'touch')
const leftHints    = computed(() => hints.value.filter(h => h.side === 'left'))
const rightHints   = computed(() => hints.value.filter(h => h.side === 'right'))
const allHints     = computed(() => hints.value)
</script>

<template>
  <div class="bottombar" :class="{ 'bottombar--touch': isTouch }">

    <!-- No navmenu: all hints centered in one group -->
    <template v-if="!showNavMenu">
      <div class="bb-hints flex items-center justify-center gap-4 w-full">
        <template v-if="!isTouch">
          <div
            v-for="hint in allHints"
            :key="hint.action"
            class="flex items-center gap-1.5"
          >
            <HintGlyph :action="hint.action" />
            <span class="hint-label">{{ hint.label }}</span>
          </div>
        </template>
      </div>
    </template>

    <!-- Navmenu visible: 3-column layout (left | center | right) -->
    <template v-else>
      <div class="bb-hints flex-1 flex items-center justify-center gap-3">
        <template v-if="!isTouch">
          <div
            v-for="hint in leftHints"
            :key="hint.action"
            class="flex items-center gap-1.5"
          >
            <HintGlyph :action="hint.action" />
            <span class="hint-label">{{ hint.label }}</span>
          </div>
        </template>
      </div>

      <div class="flex-1 flex items-center justify-center">
        <slot name="nav" />
      </div>

      <div class="bb-hints flex-1 flex items-center justify-center gap-3">
        <template v-if="!isTouch">
          <div
            v-for="hint in rightHints"
            :key="hint.action"
            class="flex items-center gap-1.5"
          >
            <HintGlyph :action="hint.action" />
            <span class="hint-label">{{ hint.label }}</span>
          </div>
        </template>
      </div>
    </template>

  </div>
</template>
