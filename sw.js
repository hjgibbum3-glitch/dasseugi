const BUILD_ID = "c23ad5801c91"
const SHELL_URLS = ["assets/account-DGlJwokM.js","assets/index-BPxS24Yt.css","assets/index-uskqcMgZ.js","assets/ort-wasm-simd-threaded-xRxoZKkW.mjs","assets/recognizer.worker-CyN_hWyF.js","icon-192.png","icon-512.png","index.html","manifest.webmanifest","notebook.svg"]
// BUILD_ID and SHELL_URLS are added by Vite. The shell database contains only
// replaceable app files. The user's notebook lives in a separate database.
const scopePath = new URL(self.registration.scope).pathname
const shellDatabase = scopePath === '/' ? 'dasseugi-app-files' : 'dasseugi-app-files:' + scopePath
let connection
function openShell() {
  if (!connection) {
    connection = new Promise((resolve, reject) => {
      const request = indexedDB.open(shellDatabase, 1)
      request.onupgradeneeded = () => request.result.createObjectStore('files')
      request.onerror = () => {
        connection = undefined
        reject(request.error)
      }
      request.onsuccess = () => resolve(request.result)
    })
  }
  return connection
}
function completed(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = resolve
    transaction.onabort = () =>
      reject(transaction.error || new Error('Offline storage interrupted'))
  })
}
async function installShell() {
  const files = await Promise.all(
    SHELL_URLS.map(async (path) => {
      const url = new URL(path, self.registration.scope)
      if (path === 'index.html') url.searchParams.set('release', BUILD_ID)
      const response = await fetch(url, { cache: 'reload' })
      if (!response.ok) throw new Error('Could not cache ' + path)
      const body = await response.arrayBuffer()
      if (
        path === 'index.html' &&
        !new TextDecoder().decode(body).includes('name="talktail-build" content="' + BUILD_ID + '"')
      ) {
        throw new Error('App and worker releases changed during download')
      }
      return { path, type: response.headers.get('Content-Type'), body }
    }),
  )
  const db = await openShell()
  const tx = db.transaction('files', 'readwrite')
  for (const file of files) tx.objectStore('files').put(file, [BUILD_ID, file.path])
  await completed(tx)
  await self.skipWaiting()
}
async function activateShell() {
  const db = await openShell()
  const tx = db.transaction('files', 'readwrite')
  const store = tx.objectStore('files'),
    request = store.openKeyCursor()
  request.onsuccess = () => {
    const cursor = request.result
    if (!cursor) return
    if (cursor.key[0] !== BUILD_ID) store.delete(cursor.key)
    cursor.continue()
  }
  await completed(tx)
  await self.clients.claim()
}
async function asset(path, request) {
  try {
    const db = await openShell()
    const read = db.transaction('files').objectStore('files').get([BUILD_ID, path])
    const file = await new Promise((resolve, reject) => {
      read.onsuccess = () => resolve(read.result)
      read.onerror = () => reject(read.error)
    })
    if (file)
      return new Response(file.body, {
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
      })
  } catch {
    /* Online access can recover if the browser evicts its app files. */
  }
  return fetch(request)
}
self.addEventListener('install', (event) => event.waitUntil(installShell()))
self.addEventListener('activate', (event) => event.waitUntil(activateShell()))
self.addEventListener('message', (event) => {
  if (event.data === 'talktail:get-build') {
    event.source?.postMessage({ type: 'talktail:build', version: BUILD_ID })
  }
})
self.addEventListener('fetch', (event) => {
  const request = event.request,
    url = new URL(request.url)
  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    !url.pathname.startsWith(scopePath) ||
    url.pathname === scopePath + 'update' ||
    url.pathname.startsWith(scopePath + 'update/')
  )
    return
  const path = request.mode === 'navigate' ? 'index.html' : url.pathname.slice(scopePath.length)
  if (SHELL_URLS.includes(path)) event.respondWith(asset(path, request))
})
