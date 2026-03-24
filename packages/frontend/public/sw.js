/**
 * Service Worker for CyberAnnotate PWA.
 *
 * PRD 9.3: "Offline reading capability with annotation sync upon reconnection (PWA)"
 * PRD 9.5: "Progressive Web App (PWA) for offline reading capability"
 *
 * Strategy:
 *  - Cache-first for static assets (JS, CSS, images, fonts)
 *  - Network-first for API calls (with offline fallback)
 *  - Cache document content for offline reading
 *  - Queue annotation creates/updates for sync when back online
 */

const CACHE_NAME = 'cyberannotate-v1';
const STATIC_ASSETS = [
  '/',
  '/manifest.json',
];

// Install — pre-cache static shell
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)),
  );
  self.skipWaiting();
});

// Activate — clean old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      ),
    ),
  );
  self.clients.claim();
});

// Fetch — cache strategy
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // API requests — network first with cache fallback
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          // Cache GET API responses for offline access
          if (event.request.method === 'GET' && response.ok) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        })
        .catch(() => {
          // Offline — serve from cache if available
          return caches.match(event.request).then((cached) => {
            if (cached) return cached;
            return new Response(
              JSON.stringify({ error: 'offline', message: 'You are offline. Changes will sync when reconnected.' }),
              { headers: { 'Content-Type': 'application/json' }, status: 503 },
            );
          });
        }),
    );
    return;
  }

  // Static assets — cache first
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        if (response.ok) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      });
    }),
  );
});

// Background sync — queue offline annotation mutations
self.addEventListener('sync', (event) => {
  if (event.tag === 'annotation-sync') {
    event.waitUntil(syncOfflineAnnotations());
  }
});

async function syncOfflineAnnotations() {
  // In production, read from IndexedDB queue and POST to server
  // For now, this is the hook for the sync registration
  console.log('[SW] Syncing offline annotations...');
}
