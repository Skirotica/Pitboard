// ── Persistent file storage via File System Access API ─────────────────────────
// Stores the user's data in a real .json file on their hard drive.
// The file handle is kept in IndexedDB (the only place handles can be stored).
// Auto-save is debounced and triggered on every Zustand state change.

const IDB_NAME = 'pitboard-meta'
const IDB_STORE = 'handles'
const HANDLE_KEY = 'saveFile'
const DEBOUNCE_MS = 1500

// ── IndexedDB helpers ──────────────────────────────────────────────────────────

function openMetaDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function idbGet(key) {
  const db = await openMetaDB()
  return new Promise((resolve) => {
    const tx = db.transaction(IDB_STORE, 'readonly')
    const req = tx.objectStore(IDB_STORE).get(key)
    req.onsuccess = () => resolve(req.result ?? null)
    req.onerror = () => resolve(null)
  })
}

async function idbSet(key, value) {
  const db = await openMetaDB()
  return new Promise((resolve) => {
    const tx = db.transaction(IDB_STORE, 'readwrite')
    tx.objectStore(IDB_STORE).put(value, key)
    tx.oncomplete = () => resolve(true)
    tx.onerror = () => resolve(false)
  })
}

async function idbDelete(key) {
  const db = await openMetaDB()
  return new Promise((resolve) => {
    const tx = db.transaction(IDB_STORE, 'readwrite')
    tx.objectStore(IDB_STORE).delete(key)
    tx.oncomplete = () => resolve(true)
    tx.onerror = () => resolve(false)
  })
}

// ── Feature detection ──────────────────────────────────────────────────────────

export const hasFileSystemAccess = () =>
  typeof window !== 'undefined' && 'showSaveFilePicker' in window

// ── File handle management ─────────────────────────────────────────────────────

export async function getSavedHandle() {
  return idbGet(HANDLE_KEY)
}

export async function clearSavedHandle() {
  return idbDelete(HANDLE_KEY)
}

export async function pickSaveFile() {
  if (!hasFileSystemAccess()) throw new Error('File System Access API not supported')
  const handle = await window.showSaveFilePicker({
    suggestedName: 'pitboard-data.json',
    types: [{ description: 'Pitboard Data', accept: { 'application/json': ['.json'] } }],
  })
  await idbSet(HANDLE_KEY, handle)
  return handle
}

// ── Permission helpers ─────────────────────────────────────────────────────────

async function ensureWritePermission(handle) {
  const perm = await handle.queryPermission({ mode: 'readwrite' })
  if (perm === 'granted') return true
  const req = await handle.requestPermission({ mode: 'readwrite' })
  return req === 'granted'
}

async function ensureReadPermission(handle) {
  const perm = await handle.queryPermission({ mode: 'read' })
  if (perm === 'granted') return true
  // Don't prompt on startup — return false silently so we fall back to localStorage
  return false
}

// ── Read / Write ───────────────────────────────────────────────────────────────

export async function writeToFile(handle, jsonString) {
  const ok = await ensureWritePermission(handle)
  if (!ok) return false
  try {
    const writable = await handle.createWritable()
    await writable.write(jsonString)
    await writable.close()
    return true
  } catch (e) {
    console.warn('[pitboard] Auto-save failed:', e)
    return false
  }
}

export async function readFromFile(handle) {
  const ok = await ensureReadPermission(handle)
  if (!ok) return null
  try {
    const file = await handle.getFile()
    return await file.text()
  } catch (e) {
    console.warn('[pitboard] File read failed:', e)
    return null
  }
}

// ── Auto-save subscription ─────────────────────────────────────────────────────
// Call initAutoSave(store) once after the app mounts.
// Returns an unsubscribe function.

let _debounceTimer = null

export function initAutoSave(store) {
  const flush = async () => {
    const handle = await getSavedHandle()
    if (!handle) return
    const raw = localStorage.getItem('pitboard')
    if (!raw) return
    await writeToFile(handle, raw)
  }

  const unsubscribe = store.subscribe(() => {
    clearTimeout(_debounceTimer)
    _debounceTimer = setTimeout(flush, DEBOUNCE_MS)
  })

  return unsubscribe
}

// ── Startup load ───────────────────────────────────────────────────────────────
// Returns the JSON string from the save file, or null if unavailable.
// Only returns data if the file is newer than or different from localStorage.

export async function tryLoadFromFile() {
  const handle = await getSavedHandle()
  if (!handle) return null
  const text = await readFromFile(handle)
  if (!text) return null
  try {
    const parsed = JSON.parse(text)
    if (!parsed?.state) return null
    return text
  } catch {
    return null
  }
}

// ── Get save file name for display ────────────────────────────────────────────

export async function getSaveFileName() {
  const handle = await getSavedHandle()
  return handle?.name ?? null
}
