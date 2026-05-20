/**
 * useGameHistory — tracks recently played games, persisted to localStorage.
 * Module-level singleton so all components share the same reactive state.
 */

import { ref, computed, readonly } from 'vue'

export interface HistoryEntry {
  systemId:   string
  romName:    string
  systemName: string
  playedAt:   number  // Date.now() timestamp
}

const HISTORY_KEY = 'etern:game-history'
const MAX_HISTORY = 50

function loadHistory(): HistoryEntry[] {
  if (typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(HISTORY_KEY)
    return raw ? (JSON.parse(raw) as HistoryEntry[]) : []
  } catch {
    return []
  }
}

function saveHistory(entries: HistoryEntry[]): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(entries))
  } catch { /* storage full */ }
}

// Module-level singleton
const _history = ref<HistoryEntry[]>(loadHistory())

export function recordPlay(systemId: string, romName: string, systemName: string): void {
  const without = _history.value.filter(
    e => !(e.systemId === systemId && e.romName === romName)
  )
  const next = [{ systemId, romName, systemName, playedAt: Date.now() }, ...without]
    .slice(0, MAX_HISTORY)
  _history.value = next
  saveHistory(next)
}

export function useGameHistory() {
  const lastPlayed = computed(() => _history.value[0] ?? null)
  return {
    history:    readonly(_history),
    lastPlayed,
  }
}
