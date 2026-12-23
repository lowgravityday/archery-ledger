// Offline support: the app shell is cached on install; fonts are cached the
// first time they load. Bump VERSION whenever a file changes.
const VERSION = 'archery-ledger-v29';
const SHELL = [
  './',
  'index.html',
  'css/style.css',
  'css/nightops.css',
  'css/treestand.css',
  'css/camo.svg',
  'css/glass.css',
  'js/app.js',
  'js/targets.js',
  'js/geometry.js',
  'js/assign.js',
  'js/stats.js',
  'js/store.js',
  'js/photo.js',
  'js/detect.js',
  'js/stage.js',
  'js/plots.js',
  'js/terrain.js',
  'js/ballistics.js',
  'manifest.webmanifest',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network first, so updates show up as soon as you're online; the cache
// answers when there's no connection (e.g. out on the range).
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  const isFont = url.hostname.endsWith('fonts.googleapis.com') || url.hostname.endsWith('fonts.gstatic.com');
  if (url.origin !== self.location.origin && !isFont) return;

  // Page loads go to the network untouched (Safari is strict about altering
  // a navigation request); files are revalidated so updates show up quickly.
  const isPage = e.request.mode === 'navigate';
  const network = isPage ? fetch(e.request) : fetch(e.request, { cache: 'no-cache' });

  e.respondWith(
    network
      .then((res) => {
        if ((res.ok && !res.redirected) || res.type === 'opaque') {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(async () => {
        // Offline: answer from the cache, and never leave the page with nothing.
        const hit = await caches.match(e.request, { ignoreSearch: true });
        if (hit) return hit;
        if (isPage) {
          const shell = (await caches.match('index.html')) || (await caches.match('./'));
          if (shell) return shell;
        }
        return Response.error();
      })
  );
});
