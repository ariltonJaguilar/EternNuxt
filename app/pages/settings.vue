<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useInputManager } from '~/composables/useInputManager'
import { useBottomBar }   from '~/composables/useBottomBar'
import HintGlyph from '~/components/HintGlyph.vue'

const { t } = useI18n()

const router = useRouter()
const route  = useRoute()
const input  = useInputManager()

// ── Sidebar nav ──────────────────────────────────────────────────────────────
const NAV_ITEMS = [
  { id: 'general'   },
  { id: 'library'   },
  { id: 'accounts'  },
  { id: 'emulators' },
  { id: 'help'      },
] as const
type NavId = typeof NAV_ITEMS[number]['id']

const activeNav         = ref<NavId>('library')
const sidebarFocusIdx   = ref(1)
const focusZone         = ref<'sidebar' | 'content'>('sidebar')
const showMobileContent = ref(false)

// ── Bottom bar hints ──────────────────────────────────────────────────────────
const bar = useBottomBar()
bar.setNavMenu(true)
bar.setHints([{ action: 'confirm', label: t('hints.select'), side: 'right' }])
watch(focusZone, (zone) => {
  bar.setHintsLive(
    zone === 'sidebar'
      ? [{ action: 'confirm', label: t('hints.select'), side: 'right' }]
      : [
          { action: 'confirm', label: t('hints.select'), side: 'right' },
          { action: 'cancel',  label: t('hints.back'),   side: 'left'  },
        ]
  )
})

function selectNavItem(id: NavId, idx: number, enterContent = false) {
  activeNav.value       = id
  sidebarFocusIdx.value = idx
  if (enterContent) {
    showMobileContent.value = true
    focusZone.value         = 'content'
  }
}

function goBackMobile() {
  showMobileContent.value = false
  focusZone.value         = 'sidebar'
}

// ── Library sub-tabs ─────────────────────────────────────────────────────────
const LIBRARY_TABS = [
  { id: 'games'    },
  { id: 'consoles' },
  { id: 'scanning' },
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
// ── Content focus ───────────────────────────────────────────────────────────────
const contentFocusIdx = ref(0)
watch([activeNav, activeLibTab], () => { contentFocusIdx.value = 0 })

const panelScrollRef = ref<HTMLElement | null>(null)
watch(contentFocusIdx, () => {
  nextTick(() => {
    panelScrollRef.value?.querySelector('.st-item--focused')
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  })
})

const contentItems = computed((): Array<{ activate: () => void; disabled?: boolean }> => {
  if (activeNav.value === 'library' && activeLibTab.value === 'games') {
    return [
      { activate: () => { viewMode.value = 'grid' } },
      { activate: () => { viewMode.value = 'list' } },
      { activate: () => { dynamicTheming.value = !dynamicTheming.value } },
      { activate: () => { showBetweenOptions.value = !showBetweenOptions.value } },
      { activate: () => { showDiscCount.value = !showDiscCount.value } },
      { activate: () => { showLogo.value = !showLogo.value } },
      { activate: () => { autoShowSidebar.value = !autoShowSidebar.value } },
      { activate: () => {}, disabled: true },
      { activate: () => { showRecommendations.value = !showRecommendations.value } },
      { activate: () => { hideNoMetadata.value = !hideNoMetadata.value } },
      { activate: () => { hideNoCover.value = !hideNoCover.value } },
    ]
  }
  return []
})
// ── Keyboard navigation ───────────────────────────────────────────────────────
function onKey(e: KeyboardEvent) {
  if ((e.target as HTMLElement)?.tagName === 'INPUT') return

  if (focusZone.value === 'sidebar') {
    switch (e.code) {
      case 'ArrowUp': {
        e.preventDefault()
        const newIdx = Math.max(0, sidebarFocusIdx.value - 1)
        const nav = NAV_ITEMS[newIdx]
        if (nav) selectNavItem(nav.id, newIdx)
        break
      }
      case 'ArrowDown': {
        e.preventDefault()
        const newIdx = Math.min(NAV_ITEMS.length - 1, sidebarFocusIdx.value + 1)
        const nav = NAV_ITEMS[newIdx]
        if (nav) selectNavItem(nav.id, newIdx)
        break
      }
      case 'Enter':
      case 'ArrowRight': {
        e.preventDefault()
        showMobileContent.value = true
        focusZone.value = 'content'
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
      case 'ArrowUp': {
        e.preventDefault()
        const items = contentItems.value
        let idx = contentFocusIdx.value - 1
        while (idx >= 0 && items[idx]?.disabled) idx--
        if (idx >= 0) contentFocusIdx.value = idx
        break
      }
      case 'ArrowDown': {
        e.preventDefault()
        const items = contentItems.value
        let idx = contentFocusIdx.value + 1
        while (idx < items.length && items[idx]?.disabled) idx++
        if (idx < items.length) contentFocusIdx.value = idx
        break
      }
      case 'Enter':
      case 'Space': {
        e.preventDefault()
        contentItems.value[contentFocusIdx.value]?.activate()
        break
      }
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
      if (btn === 12) {
        const newIdx = Math.max(0, sidebarFocusIdx.value - 1)
        const nav = NAV_ITEMS[newIdx]
        if (nav) selectNavItem(nav.id, newIdx)
        break
      }
      if (btn === 13) {
        const newIdx = Math.min(NAV_ITEMS.length - 1, sidebarFocusIdx.value + 1)
        const nav = NAV_ITEMS[newIdx]
        if (nav) selectNavItem(nav.id, newIdx)
        break
      }
      if (btn === 0 || btn === 15) {
        showMobileContent.value = true
        focusZone.value = 'content'
        break
      }
      if (btn === 1) { void router.back(); break }
    } else {
      if (btn === 1 || btn === 14) { goBackMobile(); break }
      if (btn === 0) {
        contentItems.value[contentFocusIdx.value]?.activate()
        break
      }
      if (btn === 12) {
        const items = contentItems.value
        let idx = contentFocusIdx.value - 1
        while (idx >= 0 && items[idx]?.disabled) idx--
        if (idx >= 0) contentFocusIdx.value = idx
        break
      }
      if (btn === 13) {
        const items = contentItems.value
        let idx = contentFocusIdx.value + 1
        while (idx < items.length && items[idx]?.disabled) idx++
        if (idx < items.length) contentFocusIdx.value = idx
        break
      }
      if (btn === 4 && activeNav.value === 'library') { prevLibTab(); break }
      if (btn === 5 && activeNav.value === 'library') { nextLibTab(); break }
    }
  }
})

onMounted(() => {
  window.addEventListener('keydown', onKey)
  const navParam = route.query.nav as string | undefined
  if (navParam) {
    const idx = NAV_ITEMS.findIndex(n => n.id === navParam)
    if (idx !== -1) selectNavItem(NAV_ITEMS[idx]!.id, idx, true)
  }
})
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <main class="app-page settings-page">

    <!-- ── Page title (outside two-column layout, like achievements) ── -->
    <div class="st-page-header">
      <h1 class="st-page-title">{{ $t('settings.title') }}</h1>
    </div>

    <!-- ── Two-column layout ── -->
    <div class="st-layout">

    <!-- ── Left sidebar ── -->
    <aside
      class="st-sidebar"
      :class="{ 'st-sidebar--hidden': showMobileContent }"
      @mouseenter="focusZone = 'sidebar'"
    >
      

      <nav class="st-nav">
        <button
          v-for="(item, idx) in NAV_ITEMS"
          :key="item.id"
          class="st-nav-item"
          :class="{ 'st-nav-item--active': activeNav === item.id }"
          @click="selectNavItem(item.id, idx, true)"
          @mouseenter="sidebarFocusIdx = idx"
        >
          <span
            class="st-nav-icon"
            :style="{ WebkitMaskImage: `url(/settings_menu/${item.id}.svg)`, maskImage: `url(/settings_menu/${item.id}.svg)` }"
          />
          <span>{{ $t('settings.nav.' + item.id) }}</span>
        </button>
      </nav>
    </aside>

    <!-- ── Right content panel ── -->
    <div
      class="st-content"
      :class="{ 'st-content--visible': showMobileContent }"
      @mouseenter="focusZone = 'content'"
    >
      <!-- Top bar: back btn + section name only (title is outside) -->
      <div class="st-content-topbar">
        <button class="st-back-btn" @click="goBackMobile">
          <svg viewBox="0 0 16 16" fill="none" width="14" height="14">
            <path d="M10 3L5 8l5 5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
          {{ $t('settings.back') }}
        </button>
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
            >{{ $t('settings.tabs.' + tab.id) }}</button>
          </div>
          <HintGlyph
            v-if="input.activeInput.value !== 'touch'"
            action="trigger_r"
            class="st-tab-glyph"
          />
        </div>

        <!-- Games tab -->
        <div v-if="activeLibTab === 'games'" ref="panelScrollRef" class="st-panel-scroll">

          <section class="st-section">
            <div class="st-section-header">
              <h2 class="st-section-title">{{ $t('settings.games.visualization') }}</h2>
              <p class="st-section-desc">{{ $t('settings.games.visualizationDesc') }}</p>
            </div>

            <!-- View mode radio cards -->
            <div class="st-setting-block">
              <div class="st-setting-info">
                <span class="st-setting-label">{{ $t('settings.games.viewGames') }}</span>
                <span class="st-setting-sublabel">{{ $t('settings.games.viewGamesSub') }}</span>
              </div>
              <div class="st-view-options">
                <button
                  class="st-view-card"
                  :class="{ 'st-view-card--selected': viewMode === 'grid', 'st-item--focused': focusZone === 'content' && contentFocusIdx === 0 }"
                  @click="viewMode = 'grid'"
                >
                  <div class="st-radio-dot" :class="{ 'st-radio-dot--on': viewMode === 'grid' }" />
                  <span class="st-view-card-title">{{ $t('settings.games.grid') }}</span>
                  <span class="st-view-card-desc">{{ $t('settings.games.gridDesc') }}</span>
                  <div class="st-preview st-preview--grid">
                    <div v-for="i in 6" :key="i" class="st-preview-cell" />
                  </div>
                </button>
                <button
                  class="st-view-card"
                  :class="{ 'st-view-card--selected': viewMode === 'list', 'st-item--focused': focusZone === 'content' && contentFocusIdx === 1 }"
                  @click="viewMode = 'list'"
                >
                  <div class="st-radio-dot" :class="{ 'st-radio-dot--on': viewMode === 'list' }" />
                  <span class="st-view-card-title">{{ $t('settings.games.list') }}</span>
                  <span class="st-view-card-desc">{{ $t('settings.games.listDesc') }}</span>
                  <div class="st-preview st-preview--list">
                    <div v-for="i in 4" :key="i" class="st-preview-row" />
                  </div>
                </button>
              </div>
            </div>

            <div class="st-row-divider" />
            <div class="st-setting-row" :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === 2 }">
              <div class="st-setting-info">
                <span class="st-setting-label">{{ $t('settings.games.dynamicTheming') }}</span>
                <span class="st-setting-sublabel">{{ $t('settings.games.dynamicThemingSub') }}</span>
              </div>
              <button class="st-toggle" :class="{ 'st-toggle--on': dynamicTheming }" @click="dynamicTheming = !dynamicTheming" />
            </div>

            <div class="st-row-divider" />
            <div class="st-setting-row" :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === 3 }">
              <div class="st-setting-info">
                <span class="st-setting-label">{{ $t('settings.games.showBetweenOptions') }}</span>
                <span class="st-setting-sublabel">{{ $t('settings.games.showBetweenOptionsSub') }}</span>
              </div>
              <button class="st-toggle" :class="{ 'st-toggle--on': showBetweenOptions }" @click="showBetweenOptions = !showBetweenOptions" />
            </div>

            <div class="st-row-divider" />
            <div class="st-setting-row" :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === 4 }">
              <div class="st-setting-info">
                <span class="st-setting-label">{{ $t('settings.games.showDiscCount') }}</span>
              </div>
              <button class="st-toggle" :class="{ 'st-toggle--on': showDiscCount }" @click="showDiscCount = !showDiscCount" />
            </div>
          </section>

          <section class="st-section">
            <div class="st-section-header">
              <h2 class="st-section-title">{{ $t('settings.games.showInfo') }}</h2>
              <p class="st-section-desc">{{ $t('settings.games.showInfoDesc') }}</p>
            </div>

            <div class="st-setting-row" :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === 5 }">
              <div class="st-setting-info"><span class="st-setting-label">{{ $t('settings.games.logo') }}</span></div>
              <button class="st-toggle" :class="{ 'st-toggle--on': showLogo }" @click="showLogo = !showLogo" />
            </div>

            <div class="st-row-divider" />
            <div class="st-setting-row" :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === 6 }">
              <div class="st-setting-info">
                <span class="st-setting-label">{{ $t('settings.games.autoShowSidebar') }}</span>
                <span class="st-setting-sublabel">{{ $t('settings.games.autoShowSidebarSub') }}</span>
              </div>
              <button class="st-toggle" :class="{ 'st-toggle--on': autoShowSidebar }" @click="autoShowSidebar = !autoShowSidebar" />
            </div>

            <div class="st-row-divider" />
            <div class="st-setting-row st-setting-row--disabled">
              <div class="st-setting-info">
                <span class="st-setting-label">{{ $t('settings.games.playVideoPreview') }}</span>
              </div>
              <button class="st-toggle" :class="{ 'st-toggle--on': playVideoPreview }" disabled />
            </div>

            <div class="st-row-divider" />
            <div class="st-setting-row" :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === 8 }">
              <div class="st-setting-info"><span class="st-setting-label">{{ $t('settings.games.showRecommendations') }}</span></div>
              <button class="st-toggle" :class="{ 'st-toggle--on': showRecommendations }" @click="showRecommendations = !showRecommendations" />
            </div>

            <div class="st-row-divider" />
            <div class="st-setting-row" :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === 9 }">
              <div class="st-setting-info"><span class="st-setting-label">{{ $t('settings.games.hideNoMetadata') }}</span></div>
              <button class="st-toggle" :class="{ 'st-toggle--on': hideNoMetadata }" @click="hideNoMetadata = !hideNoMetadata" />
            </div>

            <div class="st-row-divider" />
            <div class="st-setting-row" :class="{ 'st-item--focused': focusZone === 'content' && contentFocusIdx === 10 }">
              <div class="st-setting-info"><span class="st-setting-label">{{ $t('settings.games.hideNoCover') }}</span></div>
              <button class="st-toggle" :class="{ 'st-toggle--on': hideNoCover }" @click="hideNoCover = !hideNoCover" />
            </div>
          </section>

        </div><!-- /games -->

        <div v-else class="st-panel-scroll st-empty-panel">
          <span class="st-coming-soon">
            {{ $t('settings.comingSoon', { section: $t('settings.tabs.' + activeLibTab) }) }}
          </span>
        </div>
      </template>

      <!-- ══ Other nav sections ══ -->
      <div v-else class="st-panel-scroll st-empty-panel">
        <span class="st-coming-soon">{{ $t('settings.comingSoon', { section: $t('settings.nav.' + activeNav) }) }}</span>
      </div>

      <!-- Footer -->
      <div class="st-footer">
        <button class="st-reset-btn">
          <svg viewBox="0 0 16 16" fill="none" width="14" height="14">
            <path d="M2 8a6 6 0 1 0 1.1-3.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
            <path d="M2 4v4h4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
          {{ $t('settings.resetToDefault') }}
        </button>
      </div>

    </div><!-- /st-content -->

    </div><!-- /st-layout -->

  </main>
</template>
