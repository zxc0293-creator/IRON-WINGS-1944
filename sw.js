// sw.js - IRON WINGS 1944 오프라인 지원 및 PWA 캐시 관리
const CACHE_NAME = "iron-wings-1944-v8.0.0";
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
  "./assets/sprites_opt/bg_stage1.jpg",
  "./assets/sprites_opt/bg_stage2.jpg",
  "./assets/sprites_opt/bg_stage3.jpg",
  "./assets/sprites_opt/bg_stage4.jpg",
  "./assets/sprites_opt/bg_stage5.jpg",
  "./assets/sprites_opt/player_falcon.png",
  "./assets/sprites_opt/player_spit.png",
  "./assets/sprites_opt/player_fortress.png",
  "./assets/sprites_opt/player_tempest.png",
  "./assets/sprites_opt/player_crimson.png",
  "./assets/sprites_opt/player_valkyrie.png",
  "./assets/sprites_opt/enemies_air.png",
  "./assets/sprites_opt/enemies_ground.png",
  "./assets/sprites_opt/items_sheet.png",
  "./assets/sprites_opt/effects_sheet.png",
  "./assets/sprites_opt/boss_parts_sheet.png",
  "./assets/sprites_opt/bullets_enemy.png",
  "./assets/sprites_opt/bullets_player.png",
  "./assets/sprites_opt/clouds_organic.png",
  "./assets/sprites_opt/explosions_mega.png",
  "./assets/portraits/pilot_falcon.jpg",
  "./assets/portraits/pilot_spit.jpg",
  "./assets/portraits/pilot_fortress.jpg",
  "./assets/portraits/pilot_tempest.jpg",
  "./assets/portraits/pilot_crimson.jpg",
  "./assets/portraits/pilot_valkyrie.jpg",
  "./assets/portraits/comms_hq.jpg",
  "./assets/portraits/boss_baron.jpg",
  "./assets/portraits/boss_ai.jpg",
  "./assets/portraits/ending_clear.jpg",
  "./assets/portraits/boss1_cutin.jpg",
  "./assets/portraits/boss2_cutin.jpg",
  "./assets/portraits/boss3_cutin.jpg",
  "./assets/portraits/boss4_cutin.jpg",
  "./assets/portraits/boss5_cutin.jpg",
  "./assets/portraits/hangar_bg.jpg",
  "./assets/portraits/continue_bg.jpg",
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
