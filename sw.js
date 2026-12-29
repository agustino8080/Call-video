/* ============================================================
   Nexo — Service Worker
   ------------------------------------------------------------
   • Precache del shell (HTML, manifest, iconos)
   • Estrategia: network-first para el HTML (para no quedarse
     con versiones viejas), cache-first para estáticos
   • Nunca intercepta WebSocket ni peticiones a otros orígenes
   ============================================================ */

const VERSION = "nexo-v1.0.0";
const SHELL = `${VERSION}-shell`;

const PRECACHE = [
  "./",
  "./index.html",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-192.png",
  "./icons/icon-maskable-512.png",
  "./icons/icon.svg",
  "./offline.html",
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(SHELL).then(cache =>
      // addAll falla entero si un recurso no existe: los añadimos de uno en uno
      Promise.all(PRECACHE.map(url => cache.add(url).catch(() => {})))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => !k.startsWith(VERSION)).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const req = event.request;

  // solo GET, mismo origen
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // el endpoint de salud y las peticiones de sala nunca se cachean
  if (url.pathname.endsWith("/health")) return;

  // HTML: network-first con respaldo en caché y luego offline.html
  if (req.mode === "navigate" || (req.headers.get("accept") || "").includes("text/html")) {
    event.respondWith(
      fetch(req)
        .then(res => {
          const copy = res.clone();
          caches.open(SHELL).then(c => c.put(req, copy)).catch(() => {});
          return res;
        })
        .catch(() =>
          caches.match(req)
            .then(hit => hit || caches.match("./index.html"))
            .then(hit => hit || caches.match("./offline.html"))
        )
    );
    return;
  }

  // estáticos: cache-first con actualización en segundo plano
  event.respondWith(
    caches.match(req).then(hit => {
      const network = fetch(req)
        .then(res => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(SHELL).then(c => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => hit);
      return hit || network;
    })
  );
});

/* permite que la página pida saltar la espera de una nueva versión */
self.addEventListener("message", event => {
  if (event.data === "skip-waiting") self.skipWaiting();
});
