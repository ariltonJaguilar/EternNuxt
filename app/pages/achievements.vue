<template>
  <main class="ach-page">
    <!-- ── Header ── -->
    <div class="ach-header">
      <h1 class="ach-title">{{ $t('achievements.title') }}</h1>
    </div>

    <!-- ── Tab bar ── -->
    <div class="ach-tabs-row">
      <HintGlyph v-if="input.activeInput.value !== 'touch'" action="trigger_l" class="ach-tab-glyph" />
      <div class="ach-tabs">
        <button
          v-for="tab in TABS"
          :key="tab.id"
          class="ach-tab"
          :class="{ 'ach-tab--active': activeTab === tab.id }"
          @click="activeTab = tab.id"
        >{{ $t('achievements.tabs.' + tab.id) }}</button>
      </div>
      <HintGlyph v-if="input.activeInput.value !== 'touch'" action="trigger_r" class="ach-tab-glyph" />
    </div>
    <div class="ach-tabs-rule" />

    <!-- ══ Retroachievements tab ══ -->
    <div v-if="activeTab === 'retro'" class="ach-retro">

      <!-- Info row: user · softcore score · hardcore score · recent game -->
      <div class="ach-info-row">

        <!-- User card -->
        <div class="ach-card ach-user-card">
          <img
            v-if="avatarUrl"
            :src="avatarUrl"
            class="ach-avatar"
            :alt="$t('common.avatarAlt')"
          />
          <div v-else class="ach-avatar ach-avatar--placeholder">
            <svg viewBox="0 0 24 24" fill="none" width="32" height="32">
              <circle cx="12" cy="8" r="4" stroke="currentColor" stroke-width="1.5"/>
              <path d="M4 20c0-4 3.58-7 8-7s8 3 8 7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
            </svg>
          </div>
          <div class="ach-user-info">
            <div class="ach-user-name">{{ ra.raProfile.value?.User ?? ra.raLoggedUsername.value ?? '—' }}</div>
            <div v-if="ra.raProfile.value?.RichPresenceMsg" class="ach-rich-presence">
              {{ ra.raProfile.value.RichPresenceMsg }}
            </div>
          </div>
        </div>

        <!-- Points score card -->
        <div class="ach-card ach-score-card">
          <div class="ach-score-type">{{ $t('achievements.points') }}</div>
          <div class="ach-score-value">
            <svg class="ach-score-icon" viewBox="0 0 16 16" fill="none" width="16" height="16">
              <path d="M8 1l1.96 3.97 4.38.64-3.17 3.09.75 4.35L8 10.77l-3.92 2.28.75-4.35L1.66 5.61l4.38-.64L8 1z" fill="var(--accentColor)"/>
            </svg>
            {{ Number(ra.raProfile.value?.TotalPoints ?? 0).toLocaleString() }}
          </div>
          <div class="ach-score-label">{{ $t('achievements.hardcore') }}</div>
          <div v-if="ra.raProfile.value?.Rank" class="ach-score-rank">
            {{ $t('achievements.rank', { rank: Number(ra.raProfile.value.Rank).toLocaleString() }) }}
          </div>
        </div>

        <!-- RetroPoints score card -->
        <div class="ach-card ach-score-card ach-score-card--hardcore">
          <div class="ach-score-type">{{ $t('achievements.retroPoints') }}</div>
          <div class="ach-score-value ach-score-value--hc">
            <svg class="ach-score-icon" viewBox="0 0 16 16" fill="none" width="16" height="16">
              <path d="M8 1l1.96 3.97 4.38.64-3.17 3.09.75 4.35L8 10.77l-3.92 2.28.75-4.35L1.66 5.61l4.38-.64L8 1z" fill="rgba(255,255,255,0.7)"/>
            </svg>
            {{ Number(ra.raProfile.value?.TotalTruePoints ?? 0).toLocaleString() }}
          </div>
          <div class="ach-score-label">{{ $t('achievements.weightedByRarity') }}</div>
          <div v-if="ra.raProfile.value?.TotalRanked" class="ach-score-rank">
            {{ $t('achievements.rankedUsers', { count: Number(ra.raProfile.value.TotalRanked).toLocaleString() }) }}
          </div>
        </div>

        <!-- Recent game card -->
        <div v-if="mostRecentGame" class="ach-card ach-recent-card">
          <div class="ach-recent-meta">
            <span class="ach-recent-badge">{{ $t('achievements.playedRecently') }}</span>
            <span class="ach-recent-date">{{ formatDate(mostRecentGame.lastPlayed) }}</span>
          </div>
          <div class="ach-recent-body">
            <img :src="mostRecentGame.imageIcon" class="ach-recent-cover" alt="Cover" />
            <div class="ach-recent-info">
              <div class="ach-recent-name">{{ mostRecentGame.title }}</div>
              <div class="ach-recent-console">{{ mostRecentGame.consoleName }}</div>
              <!-- Progress bar -->
              <div class="ach-game-bar-wrap" style="margin-top: 6px;">
                <div class="ach-game-bar-fill" :style="{ width: gameProgress(mostRecentGame) + '%' }" />
              </div>
              <div class="ach-recent-progress">
                <span class="ach-recent-progress-count">
                  {{ mostRecentGame.numAchieved }}/{{ mostRecentGame.numAchievements }}
                </span>
                <span class="ach-recent-progress-pts">{{ $t('achievements.pts', { score: mostRecentGame.score }) }}</span>
              </div>
            </div>
          </div>
        </div>
        <div v-else-if="loadingRecent" class="ach-card ach-recent-card ach-card--loading">
          <div class="ach-spinner" />
        </div>
        <div v-else class="ach-card ach-recent-card ach-card--empty">
          <p>{{ $t('achievements.noRecentGame') }}</p>
        </div>

      </div><!-- /ach-info-row -->

      <!-- Recently Played grid -->
      <div class="ach-section">
        <div class="ach-section-header">
          <h2 class="ach-section-title">{{ $t('achievements.recentlyPlayed') }}</h2>
          <span v-if="recentGames.length" class="ach-section-count">{{ $t('achievements.gamesCount', { count: recentGames.length }) }}</span>
        </div>

        <div v-if="loadingRecent" class="ach-games-loading">
          <div class="ach-spinner" />
        </div>
        <div v-else-if="recentGames.length === 0" class="ach-games-empty">
          <p>{{ $t('achievements.noRecentFound') }}</p>
        </div>
        <div
          v-else
          ref="gridRef"
          class="ach-games-grid"
          :style="{ '--ach-cols': cols }"
        >
          <div
            v-for="(game, idx) in recentGames"
            :key="game.gameId"
            :data-game-idx="idx"
            class="ach-game-card"
            :class="{ 'ach-game-card--selected': selectedIdx === idx }"
            @mouseenter="selectedIdx = idx"
            @click="selectedIdx = idx"
          >
            <img :src="game.imageIcon" class="ach-game-cover" :alt="game.title" />
            <div class="ach-game-info">
              <div class="ach-game-title">{{ game.title }}</div>
              <div class="ach-game-console">{{ game.consoleName }}</div>
              <div class="ach-game-bar-wrap">
                <div class="ach-game-bar-fill" :style="{ width: gameProgress(game) + '%' }" />
              </div>
              <div class="ach-game-stats">
                <span>{{ game.numAchieved }}/{{ game.numAchievements }}</span>
                <span class="ach-game-pts">{{ $t('achievements.pts', { score: game.score }) }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

    </div><!-- /ach-retro -->

    <!-- ══ Other tabs ══ -->
    <div v-else class="ach-coming-soon">
      <svg viewBox="0 0 48 48" fill="none" width="48" height="48" class="ach-cs-icon">
        <circle cx="24" cy="24" r="22" stroke="rgba(255,255,255,0.15)" stroke-width="2"/>
        <path d="M24 14v12M24 34v1" stroke="rgba(255,255,255,0.35)" stroke-width="2.5" stroke-linecap="round"/>
      </svg>
      <p>{{ $t('achievements.comingSoon') }}</p>
    </div>

  </main>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { useRetroAchievements, type RaRecentGame } from '~/composables/useRetroAchievements'
import { useBottomBar }    from '~/composables/useBottomBar'
import { useInputManager } from '~/composables/useInputManager'
import HintGlyph from '~/components/HintGlyph.vue'

const { t } = useI18n()

const ra    = useRetroAchievements()
const bar   = useBottomBar()
const input = useInputManager()

bar.setNavMenu(true)
bar.setHints([
  { action: 'confirm', label: t('hints.select'), side: 'right' },
  { action: 'cancel',  label: t('hints.back'),   side: 'right' },
])

// ── Tabs ──────────────────────────────────────────────────────────────────────
const TABS = [
  { id: 'retro', label: 'Retroachievements'    },
  { id: 'steam', label: 'Steam Achievements'   },
  { id: 'psn',   label: 'Playstation Trophies' },
  { id: 'xbox',  label: 'XBOX Achievements'    },
] as const
type TabId = typeof TABS[number]['id']
const activeTab = ref<TabId>('retro')

function prevTab() {
  const idx = TABS.findIndex(t => t.id === activeTab.value)
  const prev = TABS[idx - 1]
  if (prev) activeTab.value = prev.id
}
function nextTab() {
  const idx = TABS.findIndex(t => t.id === activeTab.value)
  const next = TABS[idx + 1]
  if (next) activeTab.value = next.id
}

// ── RA data ───────────────────────────────────────────────────────────────────
const loadingRecent = ref(false)
const recentGames   = ref<RaRecentGame[]>([])

const avatarUrl = computed(() => {
  const pic = ra.raProfile.value?.UserPic
  return pic ? `https://retroachievements.org${pic}` : null
})

const mostRecentGame = computed(() => recentGames.value[0] ?? null)

function gameProgress(game: RaRecentGame): number {
  if (!game.numAchievements) return 0
  return Math.round((game.numAchieved / game.numAchievements) * 100)
}

function formatDate(raw: string): string {
  if (!raw) return ''
  try {
    return new Date(raw).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  } catch { return raw }
}

// ── Responsive grid ───────────────────────────────────────────────────────────
const gridRef      = ref<HTMLElement | null>(null)
const gridWidth    = ref(360)

const cols = computed(() => {
  const w = gridWidth.value
  if (w < 500)  return 1
  if (w < 780)  return 2
  if (w < 1100) return 3
  return 4
})

let _resizeObs: ResizeObserver | null = null

watch(gridRef, (el) => {
  _resizeObs?.disconnect()
  if (!el) return
  _resizeObs = new ResizeObserver(entries => {
    gridWidth.value = entries[0]?.contentRect.width ?? el.clientWidth
  })
  _resizeObs.observe(el)
  gridWidth.value = el.clientWidth
})

// ── Grid navigation ───────────────────────────────────────────────────────────
const selectedIdx = ref(0)

watch(recentGames, () => { selectedIdx.value = 0 })

function navigate(rowD: number, colD: number) {
  const c     = cols.value
  const total = recentGames.value.length
  if (total === 0) return

  const row = Math.floor(selectedIdx.value / c)
  const col = selectedIdx.value % c

  if (colD !== 0) {
    const newCol = col + colD
    if (newCol < 0 || newCol >= c) return
    const ni = row * c + newCol
    if (ni < total) { selectedIdx.value = ni; scrollToSelected() }
    return
  }

  if (rowD !== 0) {
    const ni = (row + rowD) * c + col
    if (ni >= 0 && ni < total) { selectedIdx.value = ni; scrollToSelected() }
  }
}

async function scrollToSelected() {
  await nextTick()
  const el = document.querySelector<HTMLElement>(`[data-game-idx="${selectedIdx.value}"]`)
  el?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
}

// ── Keyboard ──────────────────────────────────────────────────────────────────
function onKey(e: KeyboardEvent) {
  if ((e.target as HTMLElement)?.tagName === 'INPUT') return
  switch (e.code) {
    case 'ArrowRight': e.preventDefault(); navigate(0,  1); break
    case 'ArrowLeft':  e.preventDefault(); navigate(0, -1); break
    case 'ArrowDown':  e.preventDefault(); navigate(1,  0); break
    case 'ArrowUp':    e.preventDefault(); navigate(-1, 0); break
    case 'KeyQ':       e.preventDefault(); prevTab(); break
    case 'KeyE':       e.preventDefault(); nextTab(); break
  }
}

// ── Gamepad ───────────────────────────────────────────────────────────────────
const _prevBtns = ref<Set<number>>(new Set())
watch(input.pressedButtons, (buttons) => {
  const newPresses = [...buttons].filter(b => !_prevBtns.value.has(b))
  for (const btn of newPresses) {
    if (btn === 4)  prevTab()
    if (btn === 5)  nextTab()
    if (btn === 12) navigate(-1, 0)
    if (btn === 13) navigate(1,  0)
    if (btn === 14) navigate(0, -1)
    if (btn === 15) navigate(0,  1)
  }
  _prevBtns.value = new Set(buttons)
})

// ── Lifecycle ─────────────────────────────────────────────────────────────────
onMounted(async () => {
  window.addEventListener('keydown', onKey)
  if (!ra.isRaLoggedIn.value) return
  // Log full profile response so we can verify point values
  console.log('[RA] Profile:', JSON.parse(JSON.stringify(ra.raProfile.value ?? {})))
  loadingRecent.value = true
  recentGames.value = await ra.fetchRecentlyPlayedGames(100)
  loadingRecent.value = false
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKey)
  _resizeObs?.disconnect()
})
</script>
