const VERSION = "community-5";
const CACHE = 'community-shell-' + VERSION;
const SHELL = ['./', './index.html', './styles.css', './start.js', './app.js', './model.js', './client.js',
  './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/touch.png', './icons/maskable.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL.map(path => new Request(path, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('community-shell-') && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  const local = SHELL.some(path => new URL(path, self.registration.scope).pathname === url.pathname);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !local) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (event.request.mode === 'navigate') {
      // Keep navigation and modules on the same release until the new shell installs.
      return await cache.match('./') ?? fetch(event.request);
    }
    return await cache.match(event.request, { ignoreSearch: true }) ?? fetch(event.request);
  })());
});

self.addEventListener('message', event => {
  if (event.data === 'pulse-ready') event.ports[0]?.postMessage(VERSION);
});
