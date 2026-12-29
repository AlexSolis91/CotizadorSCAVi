/* Service worker del cotizador: permite instalarlo como app.
   Siempre pide la versión más nueva a internet (nunca se queda con código viejo);
   solo si no hay conexión muestra la última pantalla guardada. No toca Firebase. */
const CACHE = "scavi-cotizador-v2";
const BASE = ["./", "./index.html", "./manifest.webmanifest", "./img/icon-192.png", "./img/icon-512.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASE)).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const r = e.request;
  if (/\.mp4$/.test(new URL(r.url).pathname)) return; // el video se pide por partes (Range): directo al servidor
  if (r.method !== "GET" || new URL(r.url).origin !== self.location.origin) return; // Firebase, fuentes, etc.: directo
  e.respondWith(
    (r.mode === "navigate" ? fetch(r) : fetch(r.url, {cache: "no-cache", credentials: "same-origin"})).then(resp => { // siempre confirma con el servidor que es la versión más nueva
      if (resp.ok && (r.mode === "navigate" || BASE.some(b => r.url.endsWith(b.slice(1))))) {
        const copia = resp.clone(); caches.open(CACHE).then(c => c.put(r, copia));
      }
      return resp;
    }).catch(() => caches.match(r).then(c => c || (r.mode === "navigate" ? caches.match("./index.html") : Response.error())))
  );
});
