<script setup lang="ts">
import { useRomScanner } from '~/composables/useRomScanner'

const scanner = useRomScanner()

// Use live results if a scan happened this session, otherwise load from cache
const cached  = scanner.loadCached()
const results = computed(() =>
  scanner.results.value.length > 0 ? scanner.results.value : (cached?.results ?? []),
)
const scannedAt = computed(() =>
  scanner.results.value.length > 0
    ? null
    : (cached?.scannedAt ? new Date(cached.scannedAt).toLocaleString() : null),
)
const totalRoms    = computed(() => results.value.reduce((a, r) => a + r.romCount, 0))
const totalSystems = computed(() => results.value.length)

// Sort: most ROMs first
const sorted = computed(() =>
  [...results.value].sort((a, b) => b.romCount - a.romCount),
)
</script>

<template>
  <main class="app-page systems-page">
    <div class="systems-inner">

      <!-- Header -->
      <div class="systems-header">
        <h1 class="app-page-title">Systems</h1>
        <div v-if="totalSystems > 0" class="systems-stats">
          <span class="systems-stat-badge">{{ totalSystems }} system{{ totalSystems !== 1 ? 's' : '' }}</span>
          <span class="systems-stat-badge">{{ totalRoms }} game{{ totalRoms !== 1 ? 's' : '' }}</span>
        </div>
        <p v-if="scannedAt" class="systems-scanned-at">Last scanned: {{ scannedAt }}</p>
        <p v-else-if="scanner.isScanning.value" class="systems-scanned-at systems-scanning-pulse">
          {{ scanner.message.value }}
        </p>
      </div>

      <!-- Empty state -->
      <div v-if="!scanner.isScanning.value && totalSystems === 0" class="systems-empty">
        <svg viewBox="0 0 24 24" fill="none" class="systems-empty-icon" aria-hidden="true">
          <rect x="2" y="6" width="20" height="14" rx="2" stroke="currentColor" stroke-width="1.5"/>
          <path d="M6 6V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2" stroke="currentColor" stroke-width="1.5"/>
          <path d="M12 11v4M10 13h4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        </svg>
        <p class="systems-empty-text">No games found yet.</p>
        <p class="systems-empty-sub">Complete the onboarding and set your ROM folder to start a scan.</p>
      </div>

      <!-- Scanning placeholder -->
      <div v-else-if="scanner.isScanning.value && totalSystems === 0" class="systems-empty">
        <div class="systems-scanning-spinner" aria-hidden="true" />
        <p class="systems-empty-text">Scanning…</p>
      </div>

      <!-- Systems list -->
      <ul v-else class="systems-list">
        <li v-for="r in sorted" :key="r.systemId" class="systems-item">
          <div
            class="systems-item-color"
            :style="{ background: 'var(--accentColor)' }"
            aria-hidden="true"
          />
          <div class="systems-item-body">
            <span class="systems-item-name">{{ r.systemName }}</span>
            <span class="systems-item-id">{{ r.systemId }}</span>
          </div>
          <div class="systems-item-right">
            <span class="systems-item-count">{{ r.romCount }}</span>
            <span class="systems-item-label">game{{ r.romCount !== 1 ? 's' : '' }}</span>
          </div>
          <span
            class="systems-item-source"
            :class="r.source === 'drive' ? 'systems-item-source--drive' : 'systems-item-source--local'"
          >
            {{ r.source === 'drive' ? '☁' : '💾' }}
          </span>
        </li>
      </ul>

    </div>
  </main>
</template>
