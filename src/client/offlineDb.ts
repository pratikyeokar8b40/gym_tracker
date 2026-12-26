/**
 * Lightweight IndexedDB offline queue for Indian basement gyms with dead zones.
 * Queues workout set logs & check-ins locally and auto-syncs when online.
 */
import { send } from './core'

const DB_NAME = 'ironhouse-offline'
const STORE_NAME = 'writes'

export type OfflineWriteItem = {
  id: string
  path: string
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  createdAt: number
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export async function queueOfflineAction(
  path: string,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  body?: unknown,
): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  const db = await openDb()
  const item: OfflineWriteItem = {
    id: crypto.randomUUID(),
    path,
    method,
    body,
    createdAt: Date.now(),
  }
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    tx.objectStore(STORE_NAME).put(item)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
}

export async function flushIndexedDbQueue(): Promise<number> {
  if (typeof indexedDB === 'undefined' || !navigator.onLine) return 0
  const db = await openDb()
  const items = await new Promise<OfflineWriteItem[]>((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const req = tx.objectStore(STORE_NAME).getAll()
    req.onsuccess = () => resolve((req.result as OfflineWriteItem[]) ?? [])
    req.onerror = () => resolve([])
  })
  let synced = 0
  for (const item of items.sort((a, b) => a.createdAt - b.createdAt)) {
    try {
      await send(item.path, item.method, item.body)
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        tx.objectStore(STORE_NAME).delete(item.id)
        tx.oncomplete = () => resolve()
        tx.onerror = () => resolve()
      })
      synced += 1
    } catch {
      break
    }
  }
  db.close()
  return synced
}
