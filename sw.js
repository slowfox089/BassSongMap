// Offline-Cache für Bass SongMap.
// Bei jedem Update CACHE-Nummer erhöhen (zusammen mit VERSION in index.html).
const CACHE = 'bass-songmap-v6';
const DATEIEN = ['./', './index.html', './app1.js', './app2.js', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(DATEIEN.map(f => c.add(new Request(f, { cache: 'reload' })).catch(() => null)))));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  // nur eigene alte Caches löschen (die Leadsheet-App liegt auf derselben Adresse)
  e.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(k => k.startsWith('bass-songmap-') && k !== CACHE).map(k => caches.delete(k))
  )).then(() => self.clients.claim()));
});

// Alle Dateien: zuerst online (max. 4 Sekunden), sonst aus dem Cache -> Updates kommen sofort an.
async function holen(req) {
  const c = await caches.open(CACHE);
  const url = new URL(req.url);
  const seite = req.mode === 'navigate' || /\/(index\.html)?$/.test(url.pathname);
  const schluessel = seite ? './index.html' : url.pathname;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4000);
    let r = await fetch(url.pathname, { cache: 'no-cache', credentials: 'same-origin', signal: ctrl.signal });
    clearTimeout(t);
    if (r && r.ok) {
      if (r.redirected) r = new Response(await r.blob(), { status: r.status, statusText: r.statusText, headers: r.headers });
      c.put(schluessel, r.clone());
      return r;
    }
    throw new Error('HTTP ' + (r && r.status));
  } catch (err) {
    return (await c.match(schluessel)) || (await c.match(req, { ignoreSearch: true })) || (seite ? await c.match('./') : null) || Response.error();
  }
}

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(holen(req));
});
