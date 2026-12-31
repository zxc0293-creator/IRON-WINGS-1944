// sw.js - IRON WINGS 1944 오프라인 지원 및 PWA 캐시 관리
const CACHE_NAME = "iron-wings-1944-v4.0.1";
const CORE_ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./vendor/three.min.js",
  "./data.js",
  "./bgm_tracks.js",
  "./audio.js",
  "./combat.js",
  "./models3d.js",
  "./world3d.js",
  "./renderer.js",
  "./renderer3d.js",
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
      .then((cache) =>
        cache.addAll(CORE_ASSETS.map((url) => new Request(url, { cache: "reload" })))
      )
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

function isCodeOrHtmlRequest(req, url) {
  if (req.mode === "navigate") return true;
  return /\.(?:html|js|css|webmanifest)$/i.test(url.pathname) || url.pathname.endsWith("/");
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (url.origin !== self.location.origin) return;

  // HTML/JS/CSS/매니페스트: 네트워크 우선 (최신 업데이트 즉시 반영, 오프라인 시 캐시 폴백)
  if (isCodeOrHtmlRequest(req, url)) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === "basic") {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return res;
        })
        .catch(() => caches.match(req))
    );
    return;
  }

  // 이미지 등 정적 미디어 에셋: 캐시 우선 + 백그라운드 갱신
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
});
