<script setup lang="ts">
import { ref, computed } from 'vue'
import { useGameScraper } from '~/composables/useGameScraper'
import { useFavorites }   from '~/composables/useFavorites'
import { useEmulator }    from '~/composables/useEmulator'

const props = defineProps<{
  systemId:   string
  systemName: string
  romName:    string
}>()

const emit = defineEmits<{
  close:       []
  openDetail:  []
  achievements: []
}>()

// ── Data ─────────────────────────────────────────────────────────────────────

const scraper  = useGameScraper()
const favs     = useFavorites()
const emulator = useEmulator()

const scraped = computed(() => scraper.getCached(props.systemId, props.romName))

const coverUrl = computed(() =>
  scraped.value?.mediaUrls?.['box-2D'] ?? null,
)

const gameTitle = computed(() => {
  const names = scraped.value?.names
  if (names?.length) {
    return names.find(n => n.region === 'wor')?.text ?? names[0]?.text
  }
  return props.romName.replace(/\.\w+$/, '')
})

const systemLabel = computed(() =>
  scraped.value?.ssSystemName ?? props.systemName,
)

// ── 3-dot dropdown ────────────────────────────────────────────────────────────

const showDropdown = ref(false)

function toggleDropdown() { showDropdown.value = !showDropdown.value }
function closeDropdown()  { showDropdown.value = false }

// ── Actions ───────────────────────────────────────────────────────────────────

function playNow() {
  emulator.launchRetroArch({ romPath: props.romName })
}

async function scrapeGame() {
  closeDropdown()
  await scraper.scrapeGame(props.systemId, props.romName, true)
}

function removeFromHome() {
  closeDropdown()
  favs.toggleGame(props.systemId, props.romName)
  emit('close')
}
</script>

<template>
  <Teleport to="body">
    <!-- Backdrop -->
    <div class="hgp-overlay" @click="emit('close')" />

    <!-- Panel -->
    <div class="hgp-panel" @click.stop="closeDropdown">
      <!-- Cover art + game info -->
      <div class="hgp-header">
        <div class="hgp-cover-wrap">
          <img v-if="coverUrl" :src="coverUrl" class="hgp-cover" :alt="gameTitle" draggable="false" />
          <div v-else class="hgp-cover-empty">
            <svg viewBox="0 0 24 24" fill="none" width="32" height="32">
              <rect x="3" y="3" width="18" height="18" rx="2" stroke="currentColor" stroke-width="1.5"/>
              <circle cx="8.5" cy="8.5" r="1.5" fill="currentColor"/>
              <path d="M21 15l-5-5L5 21" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
            </svg>
          </div>
        </div>

        <div class="hgp-info">
          <span class="hgp-chip">Favorites</span>
          <h2 class="hgp-title">{{ gameTitle }}</h2>
          <span class="hgp-system">{{ systemLabel }}</span>
        </div>

        <button class="hgp-close-btn" @click="emit('close')" aria-label="Close">
          <svg viewBox="0 0 24 24" fill="none" width="18" height="18">
            <path d="M18 6L6 18M6 6l12 12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
          </svg>
        </button>
      </div>

      <div class="hgp-divider" />

      <!-- Play Now + 3-dot menu -->
      <div class="hgp-actions">
        <button class="hgp-play-btn" :disabled="emulator.isLaunching.value" @click="playNow">
          <svg viewBox="0 0 24 24" fill="currentColor" width="14" height="14">
            <path d="M8 5v14l11-7z"/>
          </svg>
          Play Now
        </button>

        <div class="hgp-more-wrap">
          <button class="hgp-more-btn" @click.stop="toggleDropdown" aria-label="More options">
            <svg viewBox="0 0 24 24" fill="currentColor" width="18" height="18">
              <circle cx="12" cy="5" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="12" cy="19" r="1.5"/>
            </svg>
          </button>

          <Transition name="hgp-drop">
            <div v-if="showDropdown" class="hgp-dropdown-inner">
              <button class="hgp-drop-item" @click.stop="closeDropdown">
                <svg viewBox="0 0 24 24" fill="none" width="14" height="14">
                  <path d="M3 12l4-4m0 0l5 5 5-8m-5 8l4-4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
                Change position
              </button>
              <button class="hgp-drop-item hgp-drop-item--danger" @click.stop="removeFromHome">
                <svg viewBox="0 0 24 24" fill="none" width="14" height="14">
                  <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
                Remove from Homescreen
              </button>
              <button class="hgp-drop-item" @click.stop="scrapeGame">
                <svg viewBox="0 0 24 24" fill="none" width="14" height="14">
                  <circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="1.7"/>
                  <path d="M21 21l-4-4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
                </svg>
                Scrape Game Info
              </button>
            </div>
          </Transition>
        </div>
      </div>

      <!-- Menu items -->
      <nav class="hgp-menu">
        <button class="hgp-menu-item" @click="emit('openDetail')">
          <svg class="hgp-menu-icon" viewBox="0 0 24 24" fill="none" width="18" height="18">
            <path d="M2 12C2 12 5 5 12 5s10 7 10 7-3 7-10 7S2 12 2 12z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
            <circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.7"/>
          </svg>
          <span>View in Library</span>
        </button>

        <button class="hgp-menu-item" @click="emit('achievements')">
          <svg class="hgp-menu-icon" viewBox="0 0 24 24" fill="none" width="18" height="18">
            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"
              stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>
          </svg>
          <span>Achievements</span>
        </button>

        <button class="hgp-menu-item hgp-menu-item--arrow">
          <svg class="hgp-menu-icon" viewBox="0 0 24 24" fill="none" width="18" height="18">
            <circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.7"/>
            <path d="M19.07 4.93a10 10 0 0 1 0 14.14M4.93 4.93a10 10 0 0 0 0 14.14"
              stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
          </svg>
          <span>ROM Settings</span>
          <svg class="hgp-menu-arrow" viewBox="0 0 24 24" fill="none" width="16" height="16">
            <path d="M9 18l6-6-6-6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </button>
      </nav>
    </div>
  </Teleport>
</template>
