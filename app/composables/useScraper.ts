/**
 * useScraper — placeholder for local metadata / media scraping.
 *
 * Offline-first approach: no external API calls.
 * Future integrations:
 *  - Local SQLite DB (imported ROM metadata databases)
 *  - ScreenScraper or IGDB offline data dumps
 *  - Local video / image asset scanning
 */

export interface GameMetadata {
  title:       string
  description?: string
  year?:       number
  genre?:      string
  developer?:  string
  publisher?:  string
  players?:    number
  rating?:     number   // 0–10
  coverPath?:  string   // local file path
  videoPath?:  string   // local file path
  screenshots?: string[] // local file paths
}

export const useScraper = () => {
  const isScraping = ref(false)
  const lastError  = ref<string | null>(null)

  /**
   * Scan for local video previews for a given game.
   * TODO: look for video files in configured preview directories.
   */
  async function scanGameVideos(gameTitle: string): Promise<string[]> {
    isScraping.value = true
    lastError.value  = null
    try {
      console.info('[useScraper] scanGameVideos — not yet implemented', { gameTitle })
      // Future: scan local directories for <gameTitle>.mp4 / .avi / .mkv
      return []
    } catch (err) {
      lastError.value = String(err)
      console.error('[useScraper] scanGameVideos error:', err)
      return []
    } finally {
      isScraping.value = false
    }
  }

  /**
   * Fetch game metadata from the local offline database.
   * TODO: query embedded SQLite DB or imported JSON data dumps.
   */
  async function fetchGameMetadata(gameTitle: string): Promise<GameMetadata | null> {
    isScraping.value = true
    lastError.value  = null
    try {
      console.info('[useScraper] fetchGameMetadata — not yet implemented', { gameTitle })
      return null
    } catch (err) {
      lastError.value = String(err)
      console.error('[useScraper] fetchGameMetadata error:', err)
      return null
    } finally {
      isScraping.value = false
    }
  }

  return { isScraping, lastError, scanGameVideos, fetchGameMetadata }
}
