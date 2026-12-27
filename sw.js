/* ═══════════════════════════════════════════════════════════════
   MyTeam — Service Worker (PWA offline-first)
   Sem backend: todas as requisições servidas do cache.
   Cache first → rede como fallback → cache antigo como último recurso.
═══════════════════════════════════════════════════════════════ */

const CACHE_NOME = 'myteam-v2';

const ASSETS = [
  './',
  './index.html',
  './css/app.css',
  './js/db.js',
  './js/pdf.js',
  './js/app.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  // Libs CDN — salvas no cache para uso offline
  'https://cdn.jsdelivr.net/npm/d3@7.9.0/dist/d3.min.js',
  'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
];

// ── Instalação ────────────────────────────────────────────────
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NOME).then(cache =>
      // no-cors para CDN; same-origin para assets locais
      Promise.allSettled(
        ASSETS.map(url =>
          cache.add(new Request(url, {
            mode: url.startsWith('http') ? 'no-cors' : 'same-origin',
            credentials: 'same-origin',
          })).catch(err => console.warn('[SW] Não cacheou:', url, err))
        )
      )
    ).then(() => self.skipWaiting())
  );
});

// ── Ativação ──────────────────────────────────────────────────
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(nomes => Promise.all(
        nomes.filter(n => n !== CACHE_NOME).map(n => caches.delete(n))
      ))
      .then(() => self.clients.claim())
  );
});

// ── Interceptação ─────────────────────────────────────────────
self.addEventListener('fetch', event => {
  // Ignora requisições não-GET (nenhuma existe neste app sem backend)
  if (event.request.method !== 'GET') return;

  // Ignora extensões do browser e chrome-extension
  const url = new URL(event.request.url);
  if (!['http:', 'https:'].includes(url.protocol)) return;

  event.respondWith(
    caches.match(event.request).then(cached => {
      // Cache hit: devolve imediatamente e atualiza em background
      if (cached) {
        // Stale-while-revalidate
        const atualizar = fetch(event.request)
          .then(resp => {
            if (resp && resp.status === 200) {
              caches.open(CACHE_NOME)
                .then(c => c.put(event.request, resp.clone()));
            }
            return resp;
          })
          .catch(() => {});
        return cached;
      }

      // Cache miss: vai à rede e guarda no cache
      return fetch(event.request).then(resp => {
        if (resp && resp.status === 200) {
          const clone = resp.clone();
          caches.open(CACHE_NOME).then(c => c.put(event.request, clone));
        }
        return resp;
      }).catch(() => caches.match('./index.html'));
    })
  );
});
