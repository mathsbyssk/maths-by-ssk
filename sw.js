/* SSK Prep Zone — service worker (v13).
   Keeps the app's own files on the phone so it opens without internet.
   - index.html: always tried from the internet first (so a new version shows at once); the saved copy is used when offline or very slow.
   - the libraries the app loads from fixed-version links (Firebase, KaTeX, fonts, QR, PDF viewer, Excel): saved the first time, then read from the phone.
   - everything else (Firebase data, sign-in, YouTube): not touched.
   Upload this file once, beside index.html. It only needs uploading again when Claude says sw.js changed. */
const CACHE = 'ssk-app-v1';
const SHELL = ['./', 'index.html', 'manifest.json', 'icon-192.png', 'icon-512.png'];
const LIBS = ['https://www.gstatic.com/firebasejs/', 'https://cdn.jsdelivr.net/npm/', 'https://fonts.googleapis.com/', 'https://fonts.gstatic.com/', 'https://cdn.sheetjs.com/'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => null)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('ssk-app-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const put = (req, res) => { if (res && (res.ok || res.type === 'opaque')) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)).catch(() => { }); } return res; };
// the app page: internet first; after 6 seconds, or with no internet, the saved copy
function pageFirst(req) {
  return caches.open(CACHE).then(c => c.match(req, { ignoreSearch: true }).then(hit => c.match('index.html').then(idx => {
    const saved = hit || idx;
    const net = fetch(req).then(res => { if (res && res.ok) { c.put('index.html', res.clone()).catch(() => { }); c.put('./', res.clone()).catch(() => { }); } return res; });
    if (!saved) return net;
    return new Promise(resolve => {
      const t = setTimeout(() => resolve(saved), 6000);
      net.then(res => { clearTimeout(t); resolve(res && res.ok ? res : saved); }, () => { clearTimeout(t); resolve(saved); });
    });
  })));
}
// fixed-version library files: the saved copy first
function savedFirst(req) { return caches.match(req).then(hit => hit || fetch(req).then(res => put(req, res))); }
// small files of the app (manifest, icons): saved copy now, refreshed in the background
function savedThenFresh(req) {
  return caches.match(req).then(hit => { const net = fetch(req).then(res => put(req, res)).catch(() => hit); return hit || net; });
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    if (url.pathname.endsWith('/sw.js')) return;
    if (req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('/index.html')) return e.respondWith(pageFirst(req));
    return e.respondWith(savedThenFresh(req));
  }
  if (LIBS.some(p => req.url.startsWith(p))) return e.respondWith(savedFirst(req));
});
