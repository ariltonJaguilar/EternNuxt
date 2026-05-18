<template>
  <main class="ach-page">
    <!-- ── Header ── -->
    <div class="ach-header">
      <h1 class="ach-title">Achievements</h1>
    </div>

    <!-- ── Tab bar ── -->
    <div class="ach-tabs">
      <button
        v-for="tab in TABS"
        :key="tab.id"
        class="ach-tab"
        :class="{ 'ach-tab--active': activeTab === tab.id }"
        @click="activeTab = tab.id"
      >{{ tab.label }}</button>
    </div>
    <div class="ach-tabs-rule" />

    <!-- ══ Retroachievements tab ══ -->
    <div v-if="activeTab === 'retro'" class="ach-retro">

      <!-- Info row: user · score · recent game -->
      <div class="ach-info-row">

        <!-- User card -->
        <div class="ach-card ach-user-card">
          <img
            v-if="avatarUrl"
            :src="avatarUrl"
            class="ach-avatar"
            alt="Avatar"
          />
          <div v-else class="ach-avatar ach-avatar--placeholder">
            <svg viewBox="0 0 24 24" fill="none" width="32" height="32">
              <circle cx="12" cy="8" r="4" stroke="currentColor" stroke-width="1.5"/>
              <path d="M4 20c0-4 3.58-7 8-7s8 3 8 7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
            </svg>
          </div>
          <div class="ach-user-info">
            <div class="ach-user-name">{{ ra.raProfile.value?.User ?? ra.raLoggedUsername.value ?? '—' }}</div>
          </div>
        </div>

        <!-- Score card -->
        <div class="ach-card ach-score-card">
          <div class="ach-score-value">
            <svg class="ach-score-icon" viewBox="0 0 16 16" fill="none" width="18" height="18">
              <path d="M8 1l1.96 3.97 4.38.64-3.17 3.09.75 4.35L8 10.77l-3.92 2.28.75-4.35L1.66 5.61l4.38-.64L8 1z" fill="var(--accentColor)"/>
            </svg>
            {{ ra.raProfile.value?.TotalPoints ?? '—' }}
          </div>
          <div class="ach-score-label">Points</div>
          <div v-if="ra.raProfile.value?.Rank" class="ach-score-rank">
            #{{ Number(ra.raProfile.value.Rank).toLocaleString() }} softscore rank
          </div>
        </div>

        <!-- Recent game card -->
        <div v-if="recentGames.length" class="ach-card ach-recent-card">
          <div class="ach-recent-meta">
            <span class="ach-recent-badge">Played Recently</span>
            <span class="ach-recent-date">{{ formatDate(recentGames[0].lastPlayed) }}</span>
          </div>
          <div class="ach-recent-body">
            <img :src="recentGames[0].imageIcon" class="ach-recent-cover" alt="Cover" />
            <div class="ach-recent-info">
              <div class="ach-recent-name">{{ recentGames[0].title }}</div>
              <div class="ach-recent-console">{{ recentGames[0].consoleName }}</div>
              <div class="ach-recent-progress">
                <span class="ach-recent-progress-count">
                  {{ recentGames[0].numAchieved }}/{{ recentGames[0].numAchievements }} achievements
                </span>
                <span class="ach-recent-progress-pts">{{ recentGames[0].score }} pts</span>
              </div>
            </div>
          </div>
        </div>
        <div v-else-if="loadingRecent" class="ach-card ach-recent-card ach-card--loading">
          <div class="ach-spinner" />
        </div>
        <div v-else class="ach-card ach-recent-card ach-card--empty">
          <p>No recent games</p>
        </div>

      </div><!-- /ach-info-row -->

      <!-- Recently Played section -->
      <div class="ach-section">
        <div class="ach-section-header">
          <h2 class="ach-section-title">Recently Played</h2>
          <span v-if="recentGames.length" class="ach-section-count">{{ recentGames.length }} games</span>
        </div>

        <div v-if="loadingRecent" class="ach-games-loading">
          <div class="ach-spinner" />
        </div>
        <div v-else-if="recentGames.length === 0" class="ach-games-empty">
          <p>No recently played games found.</p>
        </div>
        <div v-else class="ach-games-row">
          <div
            v-for="game in recentGames"
            :key="game.gameId"
            class="ach-game-card"
          >
            <img :src="game.imageIcon" class="ach-game-cover" :alt="game.title" />
            <div class="ach-game-info">
              <div class="ach-game-title">{{ game.title }}</div>
              <div class="ach-game-console">{{ game.consoleName }}</div>
              <div class="ach-game-bar-wrap">
                <div
                  class="ach-game-bar-fill"
                  :style="{ width: gameProgress(game) + '%' }"
                />
              </div>
              <div class="ach-game-stats">
                <span>{{ game.numAchieved }}/{{ game.numAchievements }}</span>
                <span class="ach-game-pts">{{ game.score }} pts</span>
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
      <p>Coming soon</p>
    </div>

  </main>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRetroAchievements, type RaRecentGame } from '~/composables/useRetroAchievements'
import { useBottomBar } from '~/composables/useBottomBar'

const ra  = useRetroAchievements()
const bar = useBottomBar()

bar.setNavMenu(true)
bar.setHints([
  { action: 'info',    label: 'Search',  side: 'left'  },
  { action: 'options', label: 'Profile', side: 'left'  },
  { action: 'confirm', label: 'Select',  side: 'right' },
  { action: 'cancel',  label: 'Back',    side: 'right' },
])

// ── Tabs ──────────────────────────────────────────────────────────────────────
const TABS = [
  { id: 'retro', label: 'Retroachievements'    },
  { id: 'steam', label: 'Steam Achievements'         },
  { id: 'psn',   label: 'Playstation Trophies' },
  { id: 'xbox',  label: 'XBOX Achievements'    },
] as const
type TabId = typeof TABS[number]['id']
const activeTab = ref<TabId>('retro')

// ── RA data ───────────────────────────────────────────────────────────────────
const loadingRecent = ref(false)
const recentGames   = ref<RaRecentGame[]>([])

const avatarUrl = computed(() => {
  const pic = ra.raProfile.value?.UserPic
  return pic ? `https://retroachievements.org${pic}` : null
})

const subtitle = computed(() => {
  const pts  = ra.raProfile.value?.TotalPoints
  const rank = ra.raProfile.value?.Rank
  if (pts == null) return ''
  const parts: string[] = [`${Number(pts).toLocaleString()} pts`]
  if (rank) parts.push(`Rank #${Number(rank).toLocaleString()}`)
  return parts.join(' · ')
})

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

onMounted(async () => {
  if (!ra.isRaLoggedIn.value) return
  loadingRecent.value = true
  recentGames.value = await ra.fetchRecentlyPlayedGames(20)
  loadingRecent.value = false
})
</script>
