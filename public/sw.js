/* PWA Service Worker — kein Whoop-Cloud-Sync mehr (BLE-first, ohne Abo). */
self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('fetch', (event) => {
  event.respondWith(fetch(event.request))
})

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = {}
  }
  const title = typeof data.title === 'string' ? data.title : 'YouTube-Kommentare'
  const body = typeof data.body === 'string' ? data.body : 'Neue Videos'
  const url = typeof data.url === 'string' ? data.url : '/youtube?modus=kommentare'
  const tag = typeof data.tag === 'string' ? data.tag : 'yt-kommentare'
  event.waitUntil(self.registration.showNotification(title, { body, tag, data: { url } }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const raw = event.notification?.data?.url
  const path = typeof raw === 'string' && raw.startsWith('/') ? raw : '/fitnessdaten'
  const ziel = new URL(path, self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          await client.focus()
          if (path.startsWith('/youtube') && typeof client.navigate === 'function') {
            try {
              await client.navigate(ziel)
            } catch {
              /* Tab bleibt offen */
            }
          }
          return
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(ziel)
    }),
  )
})
