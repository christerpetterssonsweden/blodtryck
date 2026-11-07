// Enkel service worker: gör appen installerbar och startbar även utan nät.
// Nätverket först, så nya versioner av appen slår igenom direkt.
const CACHE = 'blodtryck-v2';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(req).then(res => {
      // Spara bara lyckade svar, så att t.ex. en 404 inte ersätter en fungerande kopia
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy));
      }
      return res;
    }).catch(() => caches.match(req).then(r => {
      if (r) return r;
      // Startsidan är reserv bara för sidnavigering, inte för bilder och andra filer
      if (req.mode === 'navigate') return caches.match('./');
      return Response.error();
    }))
  );
});
