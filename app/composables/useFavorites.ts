/**
 * useFavorites — simple localStorage-backed favorites for systems and games.
 */

const KEY = 'etern:favorites'

interface FavStore {
  systems: string[]
  games: Record<string, string[]> // systemId -> array of game names
  gameOrder?: string[]             // flat ordered list: "systemId::romName" keys
}

function defaultStore(): FavStore {
  return { systems: [], games: {}, gameOrder: [] }
}

const _store     = ref<FavStore>(defaultStore())
const _gameOrder = ref<string[]>([])

// Hydrate
if (typeof localStorage !== 'undefined') {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const s = JSON.parse(raw) as FavStore
      _store.value = s
      if (Array.isArray(s.gameOrder)) _gameOrder.value = s.gameOrder
    }
  } catch { /* ignore */ }
}

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify({
      ..._store.value,
      gameOrder: _gameOrder.value,
    }))
  } catch { }
}

// Flat ordered game list — respects _gameOrder, appends newly favourited games at end
const _orderedGameList = computed(() => {
  const allKeys = new Set<string>()
  for (const [sysId, games] of Object.entries(_store.value.games)) {
    for (const rom of (games as string[])) allKeys.add(`${sysId}::${rom}`)
  }
  const result: Array<{ systemId: string; romName: string }> = []
  const seen = new Set<string>()
  for (const k of _gameOrder.value) {
    if (allKeys.has(k) && !seen.has(k)) {
      seen.add(k)
      const sep = k.indexOf('::')
      result.push({ systemId: k.slice(0, sep), romName: k.slice(sep + 2) })
    }
  }
  for (const k of allKeys) {
    if (!seen.has(k)) {
      const sep = k.indexOf('::')
      result.push({ systemId: k.slice(0, sep), romName: k.slice(sep + 2) })
    }
  }
  return result
})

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

  /** Swap two items in the home screen order by their flat list indices */
  function swapHomeGames(indexA: number, indexB: number): void {
    const list = _orderedGameList.value
    if (indexA < 0 || indexA >= list.length || indexB < 0 || indexB >= list.length) return
    const keys = list.map(g => `${g.systemId}::${g.romName}`)
    ;[keys[indexA], keys[indexB]] = [keys[indexB]!, keys[indexA]!]
    _gameOrder.value = keys
    persist()
  }

  return {
    systems:       readonly(_store.value.systems),
    games:         readonly(_store.value.games),
    orderedGames:  _orderedGameList,
    isSystemFavorited,
    toggleSystem,
    isGameFavorited,
    toggleGame,
    swapHomeGames,
  }
}
