<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useInputManager } from '~/composables/useInputManager'
import HintGlyph from '~/components/HintGlyph.vue'

const router = useRouter()
const input  = useInputManager()

// ── Sidebar nav ──────────────────────────────────────────────────────────────
const NAV_ITEMS = [
  { id: 'general',   label: 'General'        },
  { id: 'library',   label: 'Library'        },
  { id: 'accounts',  label: 'Accounts'       },
  { id: 'emulators', label: 'Emulators'      },
  { id: 'help',      label: 'Help & Support' },
] as const
type NavId = typeof NAV_ITEMS[number]['id']

const activeNav         = ref<NavId>('library')
const sidebarFocusIdx   = ref(1)
const focusZone         = ref<'sidebar' | 'content'>('sidebar')
const showMobileContent = ref(false)

const currentNavLabel = computed(() => NAV_ITEMS.find(n => n.id === activeNav.value)?.label ?? '')

function selectNavItem(id: NavId, idx: number) {
  activeNav.value         = id
  sidebarFocusIdx.value   = idx
  showMobileContent.value = true
  focusZone.value         = 'content'
}

function goBackMobile() {
  showMobileContent.value = false
  focusZone.value         = 'sidebar'
}

// ── Library sub-tabs ─────────────────────────────────────────────────────────
const LIBRARY_TABS = [
  { id: 'games',    label: 'Games'    },
  { id: 'consoles', label: 'Consoles' },
  { id: 'scanning', label: 'Scanning' },
] as const
type LibTabId = typeof LIBRARY_TABS[number]['id']
const activeLibTab = ref<LibTabId>('games')

function prevLibTab() {
  const idx = LIBRARY_TABS.findIndex(t => t.id === activeLibTab.value)
  const prev = LIBRARY_TABS[idx - 1]
  if (prev) activeLibTab.value = prev.id
}
function nextLibTab() {
  const idx = LIBRARY_TABS.findIndex(t => t.id === activeLibTab.value)
  const next = LIBRARY_TABS[idx + 1]
  if (next) activeLibTab.value = next.id
}

// ── Settings state (placeholder) ─────────────────────────────────────────────
const viewMode            = ref<'grid' | 'list'>('grid')
const dynamicTheming      = ref(true)
const showBetweenOptions  = ref(false)
const showDiscCount       = ref(true)
const showLogo            = ref(true)
const autoShowSidebar     = ref(false)
const playVideoPreview    = ref(true)
const showRecommendations = ref(true)
const hideNoMetadata      = ref(true)
const hideNoCover         = ref(true)

// ── Keyboard navigation ───────────────────────────────────────────────────────
function onKey(e: KeyboardEvent) {
  if ((e.target as HTMLElement)?.tagName === 'INPUT') return

  if (focusZone.value === 'sidebar') {
    switch (e.code) {
      case 'ArrowUp':
        e.preventDefault()
        sidebarFocusIdx.value = Math.max(0, sidebarFocusIdx.value - 1)
        break
      case 'ArrowDown':
        e.preventDefault()
        sidebarFocusIdx.value = Math.min(NAV_ITEMS.length - 1, sidebarFocusIdx.value + 1)
        break
      case 'Enter':
      case 'ArrowRight': {
        e.preventDefault()
        const item = NAV_ITEMS[sidebarFocusIdx.value]
        if (item) selectNavItem(item.id, sidebarFocusIdx.value)
        break
      }
      case 'Escape':
        e.preventDefault()
        void router.back()
        break
    }
  } else {
    switch (e.code) {
      case 'ArrowLeft':
      case 'Escape':
        e.preventDefault()
        goBackMobile()
        break
      case 'KeyQ':
        e.preventDefault()
        if (activeNav.value === 'library') prevLibTab()
        break
      case 'KeyE':
        e.preventDefault()
        if (activeNav.value === 'library') nextLibTab()
        break
    }
  }
}

// ── Gamepad ───────────────────────────────────────────────────────────────────
const _prevBtns = ref<Set<number>>(new Set())
watch(input.pressedButtons, (buttons) => {
  const newPresses = [...buttons].filter(b => !_prevBtns.value.has(b))
  _prevBtns.value = new Set(buttons)

  for (const btn of newPresses) {
    if (focusZone.value === 'sidebar') {
      if (btn === 12) { sidebarFocusIdx.value = Math.max(0, sidebarFocusIdx.value - 1); break }
      if (btn === 13) { sidebarFocusIdx.value = Math.min(NAV_ITEMS.length - 1, sidebarFocusIdx.value + 1); break }
      if (btn === 0 || btn === 15) {
        const item = NAV_ITEMS[sidebarFocusIdx.value]
        if (item) selectNavItem(item.id, sidebarFocusIdx.value)
        break
      }
      if (btn === 1) { void router.back(); break }
    } else {
      if (btn === 1 || btn === 14) { goBackMobile(); break }
      if (btn === 4 && activeNav.value === 'library') { prevLibTab(); break }
      if (btn === 5 && activeNav.value === 'library') { nextLibTab(); break }
    }
  }
})

onMounted(() => window.addEventListener('keydown', onKey))
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <main class="app-page settings-page">

    <!-- ── Left sidebar ── -->
    <aside
      class="st-sidebar"
      :class="{ 'st-sidebar--hidden': showMobileContent }"
      @mouseenter="focusZone = 'sidebar'"
    >
      <div class="st-sidebar-logo">
        <svg viewBox="0 0 32 32" fill="none" width="28" height="28">
          <rect x="2"  y="2"  width="12" height="12" rx="3" fill="rgba(255,255,255,0.18)"/>
          <rect x="18" y="2"  width="12" height="12" rx="3" fill="rgba(255,255,255,0.18)"/>
          <rect x="2"  y="18" width="12" height="12" rx="3" fill="rgba(255,255,255,0.18)"/>
          <rect x="18" y="18" width="12" height="12" rx="3" fill="rgba(255,255,255,0.18)"/>
        </svg>
      </div>

      <nav class="st-nav">
        <button
          v-for="(item, idx) in NAV_ITEMS"
          :key="item.id"
          class="st-nav-item"
          :class="{
            'st-nav-item--active':  activeNav === item.id,
            'st-nav-item--focused': focusZone === 'sidebar' && sidebarFocusIdx === idx,
          }"
          @click="selectNavItem(item.id, idx)"
          @mouseenter="sidebarFocusIdx = idx"
        >
          <!-- General icon -->
          <template v-if="item.id === 'general'">
            <svg class="st-nav-icon" viewBox="0 0 20 20" fill="none" width="18" height="18">
              <circle cx="10" cy="10" r="3" stroke="currentColor" stroke-width="1.5"/>
              <path d="M10 2v2M10 16v2M2 10h2M16 10h2M4.22 4.22l1.42 1.42M14.36 14.36l1.42 1.42M4.22 15.78l1.42-1.42M14.36 5.64l1.42-1.42" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
            </svg>
          </template>
          <!-- Library icon -->
          <template v-else-if="item.id === 'library'">
            <svg class="st-nav-icon" viewBox="0 0 20 20" fill="none" width="18" height="18">
              <rect x="2" y="4.5" width="16" height="2.5" rx="1.25" fill="currentColor" opacity=".8"/>
              <rect x="2" y="8.75" width="16" height="2.5" rx="1.25" fill="currentColor" opacity=".8"/>
              <rect x="2" y="13" width="10" height="2.5" rx="1.25" fill="currentColor" opacity=".8"/>
            </svg>
          </template>
          <!-- Accounts icon -->
          <template v-else-if="item.id === 'accounts'">
            <svg class="st-nav-icon" viewBox="0 0 20 20" fill="none" width="18" height="18">
              <circle cx="10" cy="7" r="3.5" stroke="currentColor" stroke-width="1.5"/>
              <path d="M3 17c0-3.87 3.13-7 7-7s7 3.13 7 7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
            </svg>
          </template>
          <!-- Emulators icon -->
          <template v-else-if="item.id === 'emulators'">
            <svg class="st-nav-icon" viewBox="0 0 20 20" fill="none" width="18" height="18">
              <rect x="2" y="6" width="16" height="8" rx="2.5" stroke="currentColor" stroke-width="1.5"/>
              <path d="M7 10H9M8 9v2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
              <circle cx="13" cy="10" r="1" fill="currentColor"/>
            </svg>
          </template>
          <!-- Help icon -->
          <template v-else>
            <svg class="st-nav-icon" viewBox="0 0 20 20" fill="none" width="18" height="18">
              <circle cx="10" cy="10" r="8" stroke="currentColor" stroke-width="1.5"/>
              <path d="M7.5 7.5a2.5 2.5 0 0 1 5 0c0 1.5-2.5 2-2.5 3.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
              <circle cx="10" cy="14" r=".8" fill="currentColor"/>
            </svg>
          </template>
          <span>{{ item.label }}</span>
        </button>
      </nav>
    </aside>

    <!-- ── Right content panel ── -->
    <div
      class="st-content"
      :class="{ 'st-content--visible': showMobileContent }"
      @mouseenter="focusZone = 'content'"
    >
      <!-- Top bar: back btn + title (always rendered, back btn hidden on desktop) -->
      <div class="st-content-topbar">
        <button class="st-back-btn" @click="goBackMobile">
          <svg viewBox="0 0 16 16" fill="none" width="14" height="14">
            <path d="M10 3L5 8l5 5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
          Back
        </button>
        <div class="st-content-heading">
          <h1 class="st-content-title">Settings</h1>
          <span class="st-content-subtitle">{{ currentNavLabel }}</span>
        </div>
      </div>

      <!-- ══ Library section ══ -->
      <template v-if="activeNav === 'library'">
        <div class="st-tab-row">
          <HintGlyph
            v-if="input.activeInput.value !== 'touch'"
            action="trigger_l"
            class="st-tab-glyph"
          />
          <div class="st-tabs">
            <button
              v-for="tab in LIBRARY_TABS"
              :key="tab.id"
              class="st-tab"
              :class="{ 'st-tab--active': activeLibTab === tab.id }"
              @click="activeLibTab = tab.id"
            >{{ tab.label }}</button>
          </div>
          <HintGlyph
            v-if="input.activeInput.value !== 'touch'"
            action="trigger_r"
            class="st-tab-glyph"
          />
        </div>
        <div class="st-tab-rule" />

        <!-- Games tab -->
        <div v-if="activeLibTab === 'games'" class="st-panel-scroll">

          <section class="st-section">
            <div class="st-section-header">
              <h2 class="st-section-title">Visualization</h2>
              <p class="st-section-desc">Configure how your games are displayed</p>
            </div>

            <!-- View mode radio cards -->
            <div class="st-setting-block">
              <div class="st-setting-info">
                <span class="st-setting-label">View games</span>
                <span class="st-setting-sublabel">Changes how your roms are displayed</span>
              </div>
              <div class="st-view-options">
                <button
                  class="st-view-card"
                  :class="{ 'st-view-card--selected': viewMode === 'grid' }"
                  @click="viewMode = 'grid'"
                >
                  <div class="st-radio-dot" :class="{ 'st-radio-dot--on': viewMode === 'grid' }" />
                  <span class="st-view-card-title">Grid</span>
                  <span class="st-view-card-desc">Dynamic and sexy, but also kinda square</span>
                  <div class="st-preview st-preview--grid">
                    <div v-for="i in 6" :key="i" class="st-preview-cell" />
                  </div>
                </button>
                <button
                  class="st-view-card"
                  :class="{ 'st-view-card--selected': viewMode === 'list' }"
                  @click="viewMode = 'list'"
                >
                  <div class="st-radio-dot" :class="{ 'st-radio-dot--on': viewMode === 'list' }" />
                  <span class="st-view-card-title">List</span>
                  <span class="st-view-card-desc">If you like your games one on top of the other.</span>
                  <div class="st-preview st-preview--list">
                    <div v-for="i in 4" :key="i" class="st-preview-row" />
                  </div>
                </button>
              </div>
            </div>

            <div class="st-row-divider" />
            <div class="st-setting-row">
              <div class="st-setting-info">
                <span class="st-setting-label">Dinamic theming</span>
                <span class="st-setting-sublabel">Changes the color theme dynamically according to the active game.</span>
              </div>
              <button class="st-toggle" :class="{ 'st-toggle--on': dynamicTheming }" @click="dynamicTheming = !dynamicTheming" />
            </div>

            <div class="st-row-divider" />
            <div class="st-setting-row">
              <div class="st-setting-info">
                <span class="st-setting-label">Show content between options</span>
                <span class="st-setting-sublabel">Automatically hides info about region, version, etc.</span>
              </div>
              <button class="st-toggle" :class="{ 'st-toggle--on': showBetweenOptions }" @click="showBetweenOptions = !showBetweenOptions" />
            </div>

            <div class="st-row-divider" />
            <div class="st-setting-row">
              <div class="st-setting-info">
                <span class="st-setting-label">Show number of discs</span>
              </div>
              <button class="st-toggle" :class="{ 'st-toggle--on': showDiscCount }" @click="showDiscCount = !showDiscCount" />
            </div>
          </section>

          <section class="st-section">
            <div class="st-section-header">
              <h2 class="st-section-title">Show information</h2>
              <p class="st-section-desc">Choose which information to show in your library for all games</p>
            </div>

            <div class="st-setting-row">
              <div class="st-setting-info"><span class="st-setting-label">Logo</span></div>
              <button class="st-toggle" :class="{ 'st-toggle--on': showLogo }" @click="showLogo = !showLogo" />
            </div>

            <div class="st-row-divider" />
            <div class="st-setting-row">
              <div class="st-setting-info">
                <span class="st-setting-label">Auto show info sidebar</span>
                <span class="st-setting-sublabel">Opens the game info sidebar when a game is highlighted.</span>
              </div>
              <button class="st-toggle" :class="{ 'st-toggle--on': autoShowSidebar }" @click="autoShowSidebar = !autoShowSidebar" />
            </div>

            <div class="st-row-divider" />
            <div class="st-setting-row st-setting-row--disabled">
              <div class="st-setting-info">
                <span class="st-setting-label">Play video preview when highlighted</span>
              </div>
              <button class="st-toggle" :class="{ 'st-toggle--on': playVideoPreview }" disabled />
            </div>

            <div class="st-row-divider" />
            <div class="st-setting-row">
              <div class="st-setting-info"><span class="st-setting-label">Show recommendations</span></div>
              <button class="st-toggle" :class="{ 'st-toggle--on': showRecommendations }" @click="showRecommendations = !showRecommendations" />
            </div>

            <div class="st-row-divider" />
            <div class="st-setting-row">
              <div class="st-setting-info"><span class="st-setting-label">Hide games without metadata</span></div>
              <button class="st-toggle" :class="{ 'st-toggle--on': hideNoMetadata }" @click="hideNoMetadata = !hideNoMetadata" />
            </div>

            <div class="st-row-divider" />
            <div class="st-setting-row">
              <div class="st-setting-info"><span class="st-setting-label">Hide games without cover art</span></div>
              <button class="st-toggle" :class="{ 'st-toggle--on': hideNoCover }" @click="hideNoCover = !hideNoCover" />
            </div>
          </section>

        </div><!-- /games -->

        <div v-else class="st-panel-scroll st-empty-panel">
          <span class="st-coming-soon">
            {{ LIBRARY_TABS.find(t => t.id === activeLibTab)?.label }} settings coming soon
          </span>
        </div>
      </template>

      <!-- ══ Other nav sections ══ -->
      <div v-else class="st-panel-scroll st-empty-panel">
        <span class="st-coming-soon">{{ currentNavLabel }} settings coming soon</span>
      </div>

      <!-- Footer -->
      <div class="st-footer">
        <button class="st-reset-btn">
          <svg viewBox="0 0 16 16" fill="none" width="14" height="14">
            <path d="M2 8a6 6 0 1 0 1.1-3.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
            <path d="M2 4v4h4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
          Reset to Default
        </button>
      </div>

    </div><!-- /st-content -->

  </main>
</template>
