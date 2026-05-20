<template>
  <main class="ach-page" :class="{ 'ach-page--scrolled': scrolled }">

    <!-- ── Sticky top: header + tabs ── -->
    <div class="ach-sticky-top">
      <div class="ach-header">
        <h1 class="ach-title">{{ $t('achievements.title') }}</h1>
      </div>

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
    </div>

    <!-- ── Scrollable content ── -->
    <div class="ach-content-scroll" ref="contentScrollRef">

    <!-- ══ Retroachievements tab ══ -->
    <div v-if="activeTab === 'retro'" class="ach-retro">

      <!-- ── NOT LOGGED IN ── -->
      <template v-if="!ra.isRaLoggedIn.value">
        <h2 class="step-title" style="margin-bottom:8px;">{{ $t('achievements.notLoggedIn') }}</h2>
        <p class="step-subtitle" style="margin-bottom:32px;">{{ $t('achievements.notLoggedInSubtitle') }}</p>

        <div class="flex flex-col md:flex-row gap-6">
          <!-- LEFT — User Login -->
          <div class="flex-1 min-w-0">
            <div class="ra-section-header">{{ $t('achievements.userLogin') }}</div>

            <label class="folder-label" for="ach-ra-username">{{ $t('achievements.loginLabel') }}</label>
            <div class="input-row mt-2">
              <div class="input-field input-field--editable flex-1">
                <input
                  id="ach-ra-username"
                  class="input-text"
                  type="text"
                  v-model="achRaUsername"
                  :placeholder="$t('achievements.loginPlaceholder')"
                  autocomplete="username"
                  spellcheck="false"
                  @keydown.enter="doAchRaLogin"
                />
              </div>
            </div>

            <div v-if="achRaError" class="ss-error-row" style="margin-top:10px; margin-bottom:6px;">
              <span class="ss-error-circle" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none"><path d="M12 5v7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 17h.01" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
              </span>
              <span>{{ achRaError }}</span>
            </div>

            <div class="flex gap-3 items-center mt-4">
              <a
                href="https://retroachievements.org/createaccount.php"
                target="_blank"
                rel="noopener noreferrer"
                class="btn-sm-outline"
              >
                {{ $t('achievements.createAccount') }}
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><polyline points="15 3 21 3 21 9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><line x1="10" y1="14" x2="21" y2="3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
              </a>
              <button
                type="button"
                class="browse-btn"
                :disabled="achRaLoading"
                @click="doAchRaLogin"
              >
                <span v-if="achRaLoading" class="st-btn-spinner" style="margin-right:6px;" />
                {{ $t('achievements.login') }}
              </button>
            </div>
          </div>

          <!-- Vertical divider -->
          <div class="ra-col-divider" />

          <!-- RIGHT — API Connect -->
          <div class="flex-1 min-w-0">
            <div class="ra-section-header">{{ $t('achievements.apiConnectTitle') }}</div>

            <template v-if="!ra.isRaApiConnected.value">
              <label class="folder-label" for="ach-ra-apikey">{{ $t('achievements.apiKeyLabel') }}</label>
              <div class="input-row mt-2">
                <div class="input-field input-field--editable flex-1">
                  <input
                    id="ach-ra-apikey"
                    class="input-text"
                    type="text"
                    v-model="achRaApiKey"
                    :placeholder="$t('achievements.apiKeyPlaceholder')"
                    autocomplete="off"
                    spellcheck="false"
                    @keydown.enter="doAchRaConnect"
                  />
                </div>
              </div>
              <div v-if="achRaApiError" class="ss-error-row" style="margin-top:10px; margin-bottom:6px;">
                <span class="ss-error-circle" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none"><path d="M12 5v7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 17h.01" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
                </span>
                <span>{{ achRaApiError }}</span>
              </div>
              <div class="flex justify-end mt-4">
                <button type="button" class="browse-btn" :disabled="achRaApiLoading" @click="doAchRaConnect">
                  <span v-if="achRaApiLoading" class="st-btn-spinner" style="margin-right:6px;" />
                  {{ $t('achievements.connect') }}
                </button>
              </div>
            </template>

            <template v-else>
              <div class="ss-success-row mb-2">
                <span class="ss-success-circle" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none"><path d="M20 6L9 17l-5-5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
                </span>
                <span>{{ $t('achievements.connected') }}</span>
              </div>
              <div class="flex justify-end mt-4">
                <button type="button" class="logout-btn" @click="doAchRaDisconnect">
                  {{ $t('achievements.disconnect') }}
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M16 17l5-5-5-5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M21 12H9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M9 19H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
                </button>
              </div>
            </template>
          </div>
        </div>
      </template>

      <!-- ── LOGGED IN ── -->
      <template v-if="ra.isRaLoggedIn.value">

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
            @click="selectedIdx = idx; openSelectedGame()"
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
      </div><!-- /ach-games-grid container -->

      </template><!-- /logged-in -->

    </div><!-- /ach-retro -->

    <!-- ══ Other tabs ══ -->
    <div v-else class="ach-coming-soon">
      <svg viewBox="0 0 48 48" fill="none" width="48" height="48" class="ach-cs-icon">
        <circle cx="24" cy="24" r="22" stroke="rgba(255,255,255,0.15)" stroke-width="2"/>
        <path d="M24 14v12M24 34v1" stroke="rgba(255,255,255,0.35)" stroke-width="2.5" stroke-linecap="round"/>
      </svg>
      <p>{{ $t('achievements.comingSoon') }}</p>
    </div>

    </div><!-- /ach-content-scroll -->

  </main>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { useRetroAchievements, loginRa, connectRaApiKey, disconnectRaApiKey, type RaRecentGame } from '~/composables/useRetroAchievements'
import { useBottomBar }    from '~/composables/useBottomBar'
import { useInputManager } from '~/composables/useInputManager'
import { useAppToast }     from '~/composables/useAppToast'
import HintGlyph from '~/components/HintGlyph.vue'

const router = useRouter()
const toast  = useAppToast()

const { t } = useI18n()

const ra    = useRetroAchievements()
const bar   = useBottomBar()
const input = useInputManager()

// ── RA login form (shown when not logged in) ──────────────────────────────────
const achRaUsername   = ref('')
const achRaLoading    = ref(false)
const achRaError      = ref('')
const achRaApiKey     = ref(ra.raStoredApiKey.value || '')
const achRaApiLoading = ref(false)
const achRaApiError   = ref('')

async function doAchRaLogin() {
  if (!achRaUsername.value.trim()) return
  achRaLoading.value = true
  achRaError.value   = ''
  const result = await loginRa(achRaUsername.value.trim())
  achRaLoading.value = false
  if (result.success) {
    achRaUsername.value = ''
    loadingRecent.value = true
    recentGames.value = await ra.fetchRecentlyPlayedGames(100)
    loadingRecent.value = false
  } else {
    achRaError.value = result.error ?? t('achievements.loginError')
  }
}

async function doAchRaConnect() {
  if (!achRaApiKey.value.trim()) return
  achRaApiLoading.value = true
  achRaApiError.value   = ''
  const result = await connectRaApiKey(achRaApiKey.value.trim())
  achRaApiLoading.value = false
  if (!result.success) achRaApiError.value = result.error ?? t('achievements.connectError')
}

function doAchRaDisconnect() {
  disconnectRaApiKey()
  achRaApiKey.value   = ''
  achRaApiError.value = ''
}

bar.setNavMenu(true)
bar.setHints([
  { action: 'confirm', label: t('hints.select'), side: 'right' },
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

// ── Library match — open game details for selected RA recent game ─────────────
const SCRAPER_CACHE_PREFIX = 'etern:gs:'

function _normTitle(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function openSelectedGame() {
  const game = recentGames.value[selectedIdx.value]
  if (!game) return

  const targetNorm = _normTitle(game.title)

  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (!key?.startsWith(SCRAPER_CACHE_PREFIX)) continue
    try {
      const raw = localStorage.getItem(key)
      if (!raw) continue
      const cached = JSON.parse(raw) as { names?: Array<{ text: string }>; ssSystemName?: string }
      const names: Array<{ text: string }> = cached.names ?? []
      const matches = names.some(n => _normTitle(n.text) === targetNorm)
      if (!matches) continue

      // Parse systemId and romName from key: etern:gs:{systemId}::{encodedRomName}
      const rest = key.slice(SCRAPER_CACHE_PREFIX.length)
      const sep  = rest.indexOf('::')
      if (sep === -1) continue
      const systemId   = rest.slice(0, sep)
      const romName    = decodeURIComponent(rest.slice(sep + 2))
      const systemName = cached.ssSystemName ?? ''
      void router.push({
        path:  '/game',
        query: { system: systemId, rom: romName, sysname: systemName },
      })
      return
    } catch { /* ignore malformed cache entries */ }
  }

  toast.show('Game not found in library', `"${game.title}" hasn't been scraped yet`, 3000)
}

// ── Keyboard ──────────────────────────────────────────────────────────────────
function onKey(e: KeyboardEvent) {
  if ((e.target as HTMLElement)?.tagName === 'INPUT') return
  switch (e.code) {
    case 'ArrowRight': e.preventDefault(); navigate(0,  1); break
    case 'ArrowLeft':  e.preventDefault(); navigate(0, -1); break
    case 'ArrowDown':  e.preventDefault(); navigate(1,  0); break
    case 'ArrowUp':    e.preventDefault(); navigate(-1, 0); break
    case 'Enter':
    case 'Space':
      if (activeTab.value === 'retro' && ra.isRaLoggedIn.value) {
        e.preventDefault(); openSelectedGame()
      }
      break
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
    if (btn === 0 && activeTab.value === 'retro' && ra.isRaLoggedIn.value) openSelectedGame()
  }
  _prevBtns.value = new Set(buttons)
})

// ── Scroll-to-shrink header (mobile landscape only) ────────────────────────────
const scrolled        = ref(false)
const contentScrollRef = ref<HTMLElement | null>(null)
function onPageScroll() { scrolled.value = (contentScrollRef.value?.scrollTop ?? 0) > 40 }
watch(contentScrollRef, (newEl, oldEl) => {
  if (oldEl) oldEl.removeEventListener('scroll', onPageScroll)
  scrolled.value = false
  if (newEl) newEl.addEventListener('scroll', onPageScroll, { passive: true })
})

// ── Lifecycle ─────────────────────────────────────────────────────────────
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
