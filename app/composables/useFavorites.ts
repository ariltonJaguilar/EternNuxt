/**
 * useFavorites — simple localStorage-backed favorites for systems and games.
 */

const KEY = 'etern:favorites'

interface FavStore {
  systems: string[]
  games: Record<string, string[]> // systemId -> array of game names
}

function defaultStore(): FavStore {
  return { systems: [], games: {} }
}

const _store = ref<FavStore>(defaultStore())

// Hydrate
if (typeof localStorage !== 'undefined') {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) _store.value = JSON.parse(raw) as FavStore
  } catch { /* ignore */ }
}

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(_store.value)) } catch { }
}

export function useFavorites() {
  function isSystemFavorited(systemId: string) {
    return _store.value.systems.includes(systemId)
  }

  function toggleSystem(systemId: string) {
    const i = _store.value.systems.indexOf(systemId)
    if (i >= 0) _store.value.systems.splice(i, 1)
    else _store.value.systems.push(systemId)
    persist()
  }

  function isGameFavorited(systemId: string, gameName: string) {
    const arr = _store.value.games[systemId] ?? []
    return arr.includes(gameName)
  }

  function toggleGame(systemId: string, gameName: string) {
    const arr = _store.value.games[systemId] ?? ([] as string[])
    const i = arr.indexOf(gameName)
    if (i >= 0) arr.splice(i, 1)
    else arr.push(gameName)
    _store.value.games[systemId] = arr
    persist()
  }

  return {
    systems: readonly(_store.value.systems),
    games:   readonly(_store.value.games),
    isSystemFavorited,
    toggleSystem,
    isGameFavorited,
    toggleGame,
  }
}
