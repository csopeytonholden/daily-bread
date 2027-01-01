// Saves the whole app and Bible on the device so it opens with no internet.
// Change the number in CACHE whenever any file changes.
const CACHE = 'daily-bread-6';
const FILES = ['./', 'index.html', 'app.js', 'data.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', ...Array.from({ length: 66 }, (_, i) => `kjv/${i}.json`)];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('daily-bread-') && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const font = /fonts\.(googleapis|gstatic)\.com$/.test(new URL(e.request.url).hostname);
  e.respondWith(caches.match(e.request, { ignoreSearch: !font }).then(hit => hit || fetch(e.request).then(r => { if (font) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; })));
});
