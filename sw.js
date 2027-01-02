// Saves the whole app and Bible on the device so it opens with no internet.
// Change the number in CACHE whenever any file changes.
const CACHE = 'daily-bread-14';
const FILES = ['./', 'index.html', 'app.js', 'data.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', ...Array.from({ length: 66 }, (_, i) => `kjv/${i}.json`)];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('daily-bread-') && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const font = /fonts\.(googleapis|gstatic)\.com$/.test(new URL(e.request.url).hostname);
  e.respondWith(caches.match(e.request, { ignoreSearch: !font }).then(hit => hit || fetch(e.request).then(r => { if (font) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; })));
});

// The daily reminder. The sender only says "now"; the day's reading comes from what the app left on this phone.
self.addEventListener('push', e => e.waitUntil((async () => {
  let kind = 'daily', j = null; try { kind = e.data.json().kind; } catch {}
  try { j = await (await (await caches.open('db-next')).match('next.json')).json(); } catch {}
  const n = new Date(), iso = n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0') + '-' + String(n.getDate()).padStart(2, '0'), d = j?.days?.[iso];
  let title = d ? `Day ${d[0]}` : j?.name || 'Daily Bread', body = d ? d[1] : 'Your reading for today is ready.';   // phones add "from Daily Bread" themselves
  if (d && j.done === iso) { title += ' is done'; body = 'Well read!'; }
  if (kind === 'test') { body = `${title}: ${body}`; title = 'Reminders are working'; }
  await self.registration.showNotification(title, { body, icon: 'icon-192.png', tag: 'daily-bread', renotify: true });
})()));
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => { const c = l[0]; if (c) { c.postMessage('today'); return c.focus(); } return self.clients.openWindow('./#today'); })); });
