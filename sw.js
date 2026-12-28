// sw.js - IRON WINGS 1944 오프라인 지원 및 PWA 캐시 관리
const CACHE_NAME = "iron-wings-1944-v3.3";
const CORE_ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./data.js",
  "./bgm_tracks.js",
  "./audio.js",
  "./combat.js",
  "./renderer.js",
  "./engine.js",
  "./manifest.webmanifest",
  "./assets/keyart.jpg",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./assets/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // 동일 출처 리소스: 캐시 우선 + 백그라운드 갱신 (오프라인 즉시 실행)
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const networkFetch = fetch(req)
          .then((res) => {
            if (res && res.status === 200 && res.type === "basic") {
              const clone = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    );
  }
});
