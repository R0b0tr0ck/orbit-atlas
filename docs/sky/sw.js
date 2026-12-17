const VERSION="1f4485764107ec0d", FILES=["orbits.gz","index.html","style.css","manrope.woff2","mono.woff2","licenses.txt","app.js","worker.js","mark.svg","apple.png","icon-192.png","icon-512.png","manifest.webmanifest","qr.svg"];
// Only this app's folder is in scope. No location or sensor input enters this cache.
const prefix = 'orbit-atlas-sky-';
const cacheName = prefix + VERSION;
const base = self.registration.scope;
self.addEventListener('install', (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      await cache.addAll(FILES.map((file) => new Request(base + file, { cache: 'reload' })));
      await self.skipWaiting();
    })()
  )
);
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name);
      await self.clients.claim();
    })()
  )
);
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || !url.href.startsWith(base)) return;
  const file = url.href.slice(base.length).split('?')[0] || 'index.html';
  if (!FILES.includes(file)) return;
  e.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      if (file === 'orbits.gz') {
        try {
          const response = await fetch(e.request, { signal: AbortSignal.timeout(8000) });
          if (response.ok) {
            await cache.put(base + file, response.clone());
            return response;
          }
        } catch {
          /* Use the last saved orbit snapshot. */
        }
      }
      return (await cache.match(base + file)) || fetch(e.request);
    })()
  );
});
