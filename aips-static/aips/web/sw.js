/* AIPS service worker — precaches the whole app so it works offline.
 * Bump VERSION on every release (the deploy workflow does it automatically). */
const VERSION = "aips-468840dfd5";
const PRECACHE = [
  "./",
  "css/app.css",
  "data/config.json",
  "data/intel.json",
  "data/metrics.json",
  "data/model.json",
  "data/samples.json",
  "icons/apple-touch-icon.png",
  "icons/favicon.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon.ico",
  "icons/maskable-192.png",
  "icons/maskable-512.png",
  "index.html",
  "js/app.js",
  "js/charts.js",
  "js/config.js",
  "js/csv.js",
  "js/enforce.js",
  "js/engine.js",
  "js/i18n.js",
  "js/log.js",
  "js/md.js",
  "js/monitor-core.js",
  "js/monitor-service.js",
  "js/online.js",
  "js/pages/about.js",
  "js/pages/alerts.js",
  "js/pages/copilot.js",
  "js/pages/csv.js",
  "js/pages/dashboard.js",
  "js/pages/detection.js",
  "js/pages/get.js",
  "js/pages/history.js",
  "js/pages/intel.js",
  "js/pages/monitor.js",
  "js/pages/prevention.js",
  "js/pages/settings.js",
  "js/pages/stream.js",
  "js/platform.js",
  "js/report.js",
  "js/samples.js",
  "js/services.js",
  "js/settings.js",
  "js/store.js",
  "js/util.js",
  "js/workflow.js",
  "js/xlsx.js",
  "manifest.webmanifest"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(PRECACHE.map((u) => new Request(u, { cache: "reload" })))));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("message", (e) => { if (e.data === "skipWaiting") self.skipWaiting(); });

self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname.includes("/downloads/")) return;                       // big installers: always network
  if (url.pathname.endsWith("/data/config.json")) {                      // small, editable: network first
    e.respondWith(fetch(req).catch(() => caches.match(req))); return;
  }
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => (req.mode === "navigate" ? caches.match("index.html") : undefined)))
  );
});
