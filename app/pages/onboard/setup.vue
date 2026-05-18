<template>
  <div class="min-h-screen relative">

    <!-- Timeline -->
    <div class="w-full pt-12 lg:pt-[90px]">
      <!--
        CSS Grid: 9 columns = 5 line segments (1fr each) + 4 step rects (40px each)
        Row 1 → lines + step rects
        Row 2 → empty cells + labels (labels overflow their 40px cell visually)
      -->
      <div class="setup-timeline">

        <!-- ── Row 1: Lines + step rects ────────────────────────────── -->

        <!-- Segment 0: left edge → step 0 (gap only on right) -->
        <div class="pr-[2px]"><div class="h-[2px] w-full" :class="lineClass(0)" /></div>

        <!-- Step 0 -->
        <div class="flex items-center justify-center">
          <div class="timeline-step" :class="stepClass(0)">
            <span v-if="isCompleted(0)">✓</span>
            <span v-else>1</span>
          </div>
        </div>

        <!-- Segment 1: step 0 → step 1 -->
        <div class="px-[2px]"><div class="h-[2px] w-full" :class="lineClass(1)" /></div>

        <!-- Step 1 -->
        <div class="flex items-center justify-center">
          <div class="timeline-step" :class="stepClass(1)">
            <span v-if="isCompleted(1)">✓</span>
            <span v-else>2</span>
          </div>
        </div>

        <!-- Segment 2: step 1 → step 2 -->
        <div class="px-[2px]"><div class="h-[2px] w-full" :class="lineClass(2)" /></div>

        <!-- Step 2 -->
        <div class="flex items-center justify-center">
          <div class="timeline-step" :class="stepClass(2)">
            <span v-if="isCompleted(2)">✓</span>
            <span v-else>3</span>
          </div>
        </div>

        <!-- Segment 3: step 2 → step 3 -->
        <div class="px-[2px]"><div class="h-[2px] w-full" :class="lineClass(3)" /></div>

        <!-- Step 3 -->
        <div class="flex items-center justify-center">
          <div class="timeline-step" :class="stepClass(3)">
            <span v-if="isCompleted(3)">✓</span>
            <span v-else>4</span>
          </div>
        </div>

        <!-- Segment 4: step 3 → right edge (gap only on left) -->
        <div class="pl-[2px]"><div class="h-[2px] w-full" :class="lineClass(4)" /></div>

        <!-- ── Row 2: Labels (overflow their 40px cell visually) ──── -->

        <div /><!-- empty seg 0 -->

        <div class="flex justify-center">
          <span class="timeline-step-label" :class="{ 'timeline-step-label--active': isActive(0) }">
            {{ t('onboard.setup.steps.folders') }}
          </span>
        </div>

        <div /><!-- empty seg 1 -->

        <div class="flex justify-center">
          <span class="timeline-step-label" :class="{ 'timeline-step-label--active': isActive(1) }">
            {{ t('onboard.setup.steps.screenscraper') }}
          </span>
        </div>

        <div /><!-- empty seg 2 -->

        <div class="flex justify-center">
          <span class="timeline-step-label" :class="{ 'timeline-step-label--active': isActive(2) }">
            {{ t('onboard.setup.steps.retroachievements') }}
          </span>
        </div>

        <div /><!-- empty seg 3 -->

        <div class="flex justify-center">
          <span class="timeline-step-label" :class="{ 'timeline-step-label--active': isActive(3) }">
            {{ t('onboard.setup.steps.scanLibrary') }}
          </span>
        </div>

        <div /><!-- empty seg 4 -->

      </div>
    </div>

    <!-- Step content area (populated per step in future) -->
    <div class="px-6 mt-8">
      <!-- Step {{ currentStep + 1 }} content goes here -->
    </div>

  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const router = useRouter()

// ── Step state ────────────────────────────────────────────────────────────────
const currentStep = ref(0)
const STEP_COUNT = 4

function isCompleted(i: number) { return i < currentStep.value }
function isActive(i: number)    { return i === currentStep.value }

function stepClass(i: number): string {
  if (isActive(i))    return 'timeline-step--active'
  if (isCompleted(i)) return 'timeline-step--completed'
  return 'timeline-step--upcoming'
}

/**
 * Segment i is accent-colored if i <= currentStep.
 * Segments 0–N enter the active/completed steps; segments above are upcoming (gray).
 */
function lineClass(seg: number): string {
  return seg <= currentStep.value ? 'timeline-line--active' : 'timeline-line--inactive'
}

// ── Navigation ────────────────────────────────────────────────────────────────
const { setHints, setNavMenu } = useBottomBar()
const { setItems } = useNavigation()

function goNext() {
  if (currentStep.value < STEP_COUNT - 1) {
    currentStep.value++
  } else {
    void router.push('/')
  }
}

function goBack() {
  if (currentStep.value > 0) {
    currentStep.value--
  } else {
    void router.push('/onboard')
  }
}

setNavMenu(false)
setHints([
  { action: 'cancel',  label: t('hints.back'), side: 'left' },
  { action: 'confirm', label: t('hints.next'), side: 'right' },
])
setItems(1, goNext, goBack)
// Escape and B/Circle are handled globally by useNavigation
</script>
