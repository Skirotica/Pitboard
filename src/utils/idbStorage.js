// ── IndexedDB storage adapter for Zustand persist ─────────────────────────────
// Replaces localStorage so data survives browser storage eviction.
// Automatically migrates existing localStorage data on first load.

const DB_NAME = 'pitboard-store'
const KV_STORE = 'kv'

let _db = null

function openDB() {
  if (_db) return Promise.resolve(_db)
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore(KV_STORE)
    }
    req.onsuccess = () => {
      _db = req.result
      resolve(_db)
    }
    req.onerror = () => reject(req.error)
  })
}

async function idbGet(name) {
  const db = await openDB()
  return new Promise((resolve) => {
    const tx = db.transaction(KV_STORE, 'readonly')
    const req = tx.objectStore(KV_STORE).get(name)
    req.onsuccess = () => resolve(req.result ?? null)
    req.onerror = () => resolve(null)
  })
}

async function idbSet(name, value) {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(KV_STORE, 'readwrite')
    tx.objectStore(KV_STORE).put(value, name)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

async function idbDel(name) {
  const db = await openDB()
  return new Promise((resolve) => {
    const tx = db.transaction(KV_STORE, 'readwrite')
    tx.objectStore(KV_STORE).delete(name)
    tx.oncomplete = () => resolve()
    tx.onerror = () => resolve()
  })
}

// Zustand createJSONStorage-compatible async adapter.
// On first getItem call, migrates any existing localStorage data into IDB.
export const idbStorage = {
  async getItem(name) {
    let value = await idbGet(name)

    // One-time migration from localStorage
    if (value === null) {
      const lsValue = localStorage.getItem(name)
      if (lsValue) {
        await idbSet(name, lsValue)
        localStorage.removeItem(name) // clean up old storage
        return lsValue
      }
    }

    return value
  },

  async setItem(name, value) {
    await idbSet(name, value)
  },

  async removeItem(name) {
    await idbDel(name)
  },
}

// Request persistent storage — prevents the browser from ever evicting this
// origin's IndexedDB under storage pressure. Granted automatically for
// installed PWAs; may show a one-time permission prompt otherwise.
export async function requestPersistentStorage() {
  if (navigator.storage?.persist) {
    const granted = await navigator.storage.persist()
    if (!granted) {
      console.info('[pitboard] Persistent storage not granted — data may be evicted under extreme disk pressure.')
    }
  }
}
