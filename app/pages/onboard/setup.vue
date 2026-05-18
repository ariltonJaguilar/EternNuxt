<template>
  <div class="min-h-screen flex flex-col relative">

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

    <!-- Step content — fills remaining height, centred vertically -->
    <div class="flex-1 flex items-center justify-center px-6 pt-8 pb-16 lg:pt-0">
      <div class="w-full" style="max-width: 720px;">

        <!-- ── Step 0: Folders ───────────────────────────────────────────── -->
        <template v-if="isActive(0)">
          <h2 class="step-title">Let's find your games</h2>

          <p class="step-subtitle mt-3">First, we need to locate the location of your legally obtained retro games backups folder.</p>

          <div class="flex items-center gap-3 mt-3">
            <div class="help-circle !text-[#FCB27F] !border-[#FCB27F]">?</div>
            <a class="help-link" :class="{ 'nav-focused': focusedRow === 0 }" href="#">How to organize my roms for Etern?</a>
          </div>

          <div class="step-spacer" />

          <!-- ROMS folder -->
          <label class="folder-label">
            Add your <strong>local ROMS</strong> folder
            <svg class="label-help-icon" width="16" height="16" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="10" cy="10" r="8.5" stroke="#9D9EA2" stroke-width="1.5"/><text x="10" y="14" text-anchor="middle" font-size="10" fill="#9D9EA2" font-family="InterLocal">?</text></svg>
          </label>
          <div class="input-row mt-2">
            <div class="input-field">
              <svg class="folder-icon" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" fill="currentColor"/></svg>
              <input ref="romInput" class="input-text" type="text" placeholder="Choose a folder" readonly tabindex="-1" />
            </div>
            <button type="button" class="browse-btn" :class="{ 'nav-focused': focusedRow === 1 }" @click="romFile?.click()">Browse</button>
            <input ref="romFile" type="file" style="display:none" @change="onRomPicked" />
          </div>

          <!-- Google Drive connect (below ROMS input) -->
          <div class="gdrive-section">
            <div class="gdrive-divider">
              <div class="gdrive-divider-line" />
              <span class="gdrive-divider-label">or sync from cloud</span>
              <div class="gdrive-divider-line" />
            </div>

            <template v-if="!gdrive.isConnected.value">
              <button
                type="button"
                class="btn-gdrive"
                :class="{ 'nav-focused': focusedRow === 2 }"
                :disabled="gdrive.loading.value"
                @click="gdrive.connect()"
              >
                <!-- Google Drive icon (simplified) -->
                <svg width="20" height="18" viewBox="0 0 87 77" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                  <path d="M6.5 64.5L22 38.5L37.5 64.5H6.5Z" fill="#4285F4"/>
                  <path d="M49.5 64.5L65 38.5L80.5 64.5H49.5Z" fill="#34A853"/>
                  <path d="M22 38.5L37.5 12.5H49.5L65 38.5H22Z" fill="#FBBC05"/>
                  <path d="M37.5 64.5H49.5L65 38.5H22L37.5 64.5Z" fill="#EA4335"/>
                </svg>
                <span>{{ gdrive.loading.value ? 'Connecting…' : 'Connect Google Drive' }}</span>
              </button>
              <p class="gdrive-desc">Access your ROMS from Google Drive on every device</p>
              <p v-if="gdrive.error.value" class="gdrive-error">{{ gdrive.error.value }}</p>
            </template>

            <template v-else>
              <div class="gdrive-connected">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#22c55e"/><path d="M7 12.5l3.5 3.5L17 9" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
                <span class="gdrive-connected-label">Google Drive connected</span>
                <button type="button" class="gdrive-disconnect" @click="gdrive.disconnect()">Disconnect</button>
              </div>
              <p v-if="gdrive.folder.value" class="gdrive-folder-name">
                Folder: <strong>{{ gdrive.folder.value.name }}</strong>
              </p>
            </template>
          </div>

          <!-- BIOS folder -->
          <label class="folder-label mt-4">
            Add your <strong>BIOS</strong> folder
            <svg class="label-help-icon" width="16" height="16" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="10" cy="10" r="8.5" stroke="#9D9EA2" stroke-width="1.5"/><text x="10" y="14" text-anchor="middle" font-size="10" fill="#9D9EA2" font-family="InterLocal">?</text></svg>
          </label>
          <div class="input-row mt-2">
            <div class="input-field">
              <svg class="folder-icon" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" fill="currentColor"/></svg>
              <input ref="biosInput" class="input-text" type="text" placeholder="Choose a folder" readonly tabindex="-1" />
            </div>
            <button type="button" class="browse-btn" :class="{ 'nav-focused': focusedRow === 3 }" @click="biosFile?.click()">Browse</button>
            <input ref="biosFile" type="file" style="display:none" @change="onBiosPicked" />
          </div>

          <div class="step-spacer" />

          <!-- Action buttons -->
          <div class="step-buttons">
            <button type="button" class="btn-back" :class="{ 'nav-focused': focusedRow === 4 && focusedCol === 0 }" @click="goBack">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><path d="M18 12H5.5M11.5 18L5.5 12L11.5 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
              Back
            </button>
            <button type="button" class="btn-continue" :class="{ 'nav-focused': focusedRow === 4 && focusedCol === 1 }" @click="goNext">
              Continue
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><path d="M6 12H18.5M12.5 18L18.5 12L12.5 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </button>
          </div>
        </template>

      </div>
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
const { setCustomNav } = useNavigation()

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

// ── Google Drive ──────────────────────────────────────────────────────────────
const gdrive = useGoogleDrive()

// ── Step 0 2D focus state ─────────────────────────────────────────────────────
// Row 0 = help link | 1 = ROM browse | 2 = GDrive connect | 3 = BIOS browse | 4 = Back/Continue
const ROW_COUNT  = 5
const focusedRow = ref(0)
const focusedCol = ref(1)   // 0 = Back, 1 = Continue (only on row 4)

watch(focusedRow, (row) => {
  const isBrowse = row === 1 || row === 3
  setHints([
    { action: 'cancel',  label: t('hints.back'), side: 'left' },
    ...(isBrowse ? [{ action: 'info' as const, label: t('hints.help'), side: 'left' as const }] : []),
    { action: 'confirm', label: t('hints.next'), side: 'right' },
  ])
}, { immediate: true })

function navConfirm() {
  switch (focusedRow.value) {
    case 0: break                              // help link — future modal
    case 1: romFile.value?.click(); break
    case 2: gdrive.connect(); break
    case 3: biosFile.value?.click(); break
    case 4: focusedCol.value === 0 ? goBack() : goNext(); break
  }
}

setNavMenu(false)
setCustomNav({
  up()      { focusedRow.value = (focusedRow.value - 1 + ROW_COUNT) % ROW_COUNT },
  down()    { focusedRow.value = (focusedRow.value + 1) % ROW_COUNT },
  left()    { if (focusedRow.value === 4) focusedCol.value = 0 },
  right()   { if (focusedRow.value === 4) focusedCol.value = 1 },
  confirm() { navConfirm() },
  cancel()  { goBack() },
  extra()   { /* help modal — future */ },
})

// ── Browse refs (file inputs hidden behind buttons) ───────────────────────────
const romInput  = ref<HTMLInputElement | null>(null)
const biosInput = ref<HTMLInputElement | null>(null)
const romFile   = ref<HTMLInputElement | null>(null)
const biosFile  = ref<HTMLInputElement | null>(null)

function onRomPicked(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (romInput.value && file)
    romInput.value.value = file.webkitRelativePath || file.name
}

function onBiosPicked(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (biosInput.value && file)
    biosInput.value.value = file.webkitRelativePath || file.name
}
</script>
