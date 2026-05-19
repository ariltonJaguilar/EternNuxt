/**
 * useMediaCache — IndexedDB store for large media blobs (videos, etc.).
 *
 * Blobs are stored by their original URL so they can be looked up after a
 * page reload without re-downloading from the network.
 *
 * Usage:
 *   await mediaCacheStore(url, blob)        // persist
 *   const blob = await mediaCacheGet(url)   // retrieve (null if missing)
 *   const ok   = await mediaCacheHas(url)   // existence check
 */

const DB_NAME    = 'etern-media'
const DB_VERSION = 1
const STORE      = 'blobs'

let _db:      IDBDatabase | null = null
let _opening: Promise<IDBDatabase> | null = null

function _open(): Promise<IDBDatabase> {
  if (_db) return Promise.resolve(_db)
  if (_opening) return _opening
  _opening = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = (e) => {
      (e.target as IDBOpenDBRequest).result.createObjectStore(STORE)
    }
    req.onsuccess = () => { _db = req.result; resolve(_db!) }
    req.onerror   = () => reject(req.error)
  })
  return _opening
}

export async function mediaCacheStore(url: string, blob: Blob): Promise<void> {
  const db = await _open()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(blob, url)
    tx.oncomplete = () => resolve()
    tx.onerror    = () => reject(tx.error)
  })
}

export async function mediaCacheGet(url: string): Promise<Blob | null> {
  const db = await _open()
  return new Promise((resolve, reject) => {
    const tx  = db.transaction(STORE, 'readonly')
    const req = tx.objectStore(STORE).get(url)
    req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null)
    req.onerror   = () => reject(req.error)
  })
}

export async function mediaCacheHas(url: string): Promise<boolean> {
  const db = await _open()
  return new Promise((resolve, reject) => {
    const tx  = db.transaction(STORE, 'readonly')
    const req = tx.objectStore(STORE).getKey(url)
    req.onsuccess = () => resolve(req.result != null)
    req.onerror   = () => reject(req.error)
  })
}
