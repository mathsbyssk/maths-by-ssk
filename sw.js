/* SSK Prep Zone — service worker (v13; changed in v22).
   Keeps the app's own files on the phone so it opens without internet.
   - index.html (v22): the saved copy opens AT ONCE; the newest one is fetched behind it. When it is different, it is saved and the
     open app is told ("A new version is ready · Update now"); the next opening uses it anyway. The first time ever: from the internet.
   - the libraries the app loads from fixed-version links (Firebase, KaTeX, fonts, QR, PDF viewer, Excel): saved the first time, then read from the phone.
   - everything else (Firebase data, sign-in, YouTube): not touched.
   Upload this file beside index.html. It only needs uploading again when Claude says sw.js changed (it did in Version 22). */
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
// the app page (v22): the saved copy at once; the newest one is fetched behind it and kept for next time
const tell = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => cs.forEach(cl => cl.postMessage({ type: 'ssk-new-version' }))).catch(() => { });
function pageFast(e) {
  const req = e.request;
  return caches.open(CACHE).then(c => c.match(req, { ignoreSearch: true }).then(hit => c.match('index.html').then(idx => {
    const saved = idx || hit; const show = saved ? saved.clone() : null, old = saved ? saved.clone() : null;
    const net = fetch(req, { cache: 'no-cache' }).then(async res => {
      if (!res || !res.ok) return res;
      let changed = true;
      if (old) { try { const [a, b] = await Promise.all([res.clone().text(), old.text()]); changed = a !== b; } catch (err) { changed = true; } }
      if (changed) { await c.put('index.html', res.clone()); await c.put('./', res.clone()); if (old) tell(); }
      return res;
    });
    if (!show) return net;
    e.waitUntil(net.catch(() => null));
    return show;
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
    if (req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('/index.html')) return e.respondWith(pageFast(e));
    return e.respondWith(savedThenFresh(req));
  }
  if (LIBS.some(p => req.url.startsWith(p))) return e.respondWith(savedFirst(req));
});
