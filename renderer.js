// renderer.js - IRON WINGS 1944 90년대 32비트 아케이드 HiDPI Canvas 2D 렌더러
const RENDERER = (() => {
  const CFG = GAME_DATA.CONFIG;
  const TWO_PI = Math.PI * 2;

  let canvas = null;
  let ctx = null;
  let dpr = 1;
  let qualityMode = "high"; // "high" | "lite"
  let deckModeActive = false;

  // v3.1 스테이지 배경 그라데이션 캐시 (resize/스테이지 변경 시 1회 생성 후 재사용)
  let bgGradCache = Object.create(null);

  // v3.1 오프스크린 스프라이트 베이킹 캐시 (적탄/아군탄/아이템/소형 잡몹 고속 drawImage 스탬핑)
  const SpriteCache = {
    enemyBullets: Object.create(null),
    playerBullets: Object.create(null),
    items: Object.create(null),
    enemies: Object.create(null),
  };

  function isTouchMobile() {
    if (typeof window === "undefined") return false;
    return (
      !!window.matchMedia?.("(pointer: coarse)").matches ||
      "ontouchstart" in window ||
      (navigator.maxTouchPoints || 0) > 0 ||
      window.innerWidth <= 819
    );
  }

  function getBgGrad(key, factory) {
    const fullKey = `${key}_${CFG.height}`;
    let g = bgGradCache[fullKey];
    if (!g) {
      g = factory();
      bgGradCache[fullKey] = g;
    }
    return g;
  }

  function makeOffscreen(w, h, drawFn) {
    if (typeof document === "undefined") return null;
    const scale = 2;
    const c = document.createElement("canvas");
    c.width = Math.ceil(w * scale);
    c.height = Math.ceil(h * scale);
    const g = c.getContext("2d");
    g.setTransform(scale, 0, 0, scale, (w * scale) * 0.5, (h * scale) * 0.5);
    drawFn(g);
    return { canvas: c, w, h, hw: w * 0.5, hh: h * 0.5 };
  }

  function setQuality(q) {
    qualityMode = q === "lite" ? "lite" : "high";
    bgGradCache = Object.create(null);
    resize();
  }

  function setDeckMode(active) {
    deckModeActive = !!active;
    resize();
  }

  // 추후 EXTERNAL_SPRITES에 PNG 경로를 넣으면 자동으로 로드해 교체하는 훅
  const externalImages = {};

  // 2개 고도층 구름 (하층 그림자 구름 + 상층 반투명 구름)
  const lowerClouds = Array.from({ length: 5 }, (_, i) => ({
    x: (i * 89 + 40) % CFG.width,
    y: (i * 145) % (CFG.height + 200) - 100,
    r: 34 + (i % 3) * 14,
    speed: 38 + (i % 2) * 10,
    seed: i * 1.7 + 0.5,
  }));

  const upperClouds = Array.from({ length: 6 }, (_, i) => ({
    x: (i * 71 + 20) % CFG.width,
    y: (i * 124) % (CFG.height + 200) - 100,
    r: 38 + (i % 3) * 16,
    speed: 96 + (i % 3) * 22,
    seed: i * 2.3 + 1.1,
  }));

  function init(canvasEl) {
    canvas = canvasEl;
    ctx = canvas.getContext("2d", { alpha: false });
    resize();
    initExternalSprites();
    window.addEventListener("resize", resize);
    window.addEventListener("orientationchange", () => setTimeout(resize, 80));
  }

  function resize() {
    if (!canvas || !ctx) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const dynamicH = Math.round(CFG.width * (rect.height / rect.width));
      // 모바일 DECK 모드에서는 640~700px로 안정적인 9:16 시야와 탄밀도를 유지
      const maxH = deckModeActive ? 700 : 900;
      CFG.height = Math.max(640, Math.min(maxH, dynamicH));
    } else {
      CFG.height = 640;
    }
    const maxDpr = qualityMode === "lite" ? 1 : isTouchMobile() ? 1.5 : 2;
    dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    const targetW = Math.round(CFG.width * dpr);
    const targetH = Math.round(CFG.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    bgGradCache = Object.create(null);
  }

  // ==================== 0. 32비트 도트 스프라이트 프리로더 & Auto-Trim 캐시 ====================

  const SPRITE_MANIFEST = {
    bg_stage1: { src: "assets/sprites_opt/bg_stage1.jpg", fallback: "assets/sprites/bg_stage1.png", cols: 1, rows: 1, noTrim: true, opt: true },
    bg_stage2: { src: "assets/sprites_opt/bg_stage2.jpg", fallback: "assets/sprites/bg_stage2.png", cols: 1, rows: 1, noTrim: true, opt: true },
    bg_stage3: { src: "assets/sprites_opt/bg_stage3.jpg", fallback: "assets/sprites/bg_stage3.png", cols: 1, rows: 1, noTrim: true, opt: true },
    bg_stage4: { src: "assets/sprites_opt/bg_stage4.jpg", fallback: "assets/sprites/bg_stage4.png", cols: 1, rows: 1, noTrim: true, opt: true },
    bg_stage5: { src: "assets/sprites_opt/bg_stage5.jpg", fallback: "assets/sprites/bg_stage5.png", cols: 1, rows: 1, noTrim: true, opt: true },

    player_falcon: { src: "assets/sprites_opt/player_falcon.png", fallback: "assets/sprites/player_falcon.png", cols: 3, rows: 1, opt: true },
    player_spit: { src: "assets/sprites_opt/player_spit.png", fallback: "assets/sprites/player_spit.png", cols: 3, rows: 1, opt: true },
    player_fortress: { src: "assets/sprites_opt/player_fortress.png", fallback: "assets/sprites/player_fortress.png", cols: 3, rows: 1, opt: true },
    player_tempest: { src: "assets/sprites_opt/player_tempest.png", cols: 3, rows: 1, opt: true },
    player_crimson: { src: "assets/sprites_opt/player_crimson.png", cols: 3, rows: 1, opt: true },
    player_valkyrie: { src: "assets/sprites_opt/player_valkyrie.png", fallback: "assets/sprites/player_valkyrie.png", cols: 3, rows: 1, opt: true },

    boss1_p1: { src: "assets/sprites_opt/boss1_p1.png", fallback: "assets/sprites/boss1_p1.png", cols: 1, rows: 1, opt: true },
    boss1_p2: { src: "assets/sprites_opt/boss1_p2.png", fallback: "assets/sprites/boss1_p2.png", cols: 1, rows: 1, opt: true },
    boss2_p1: { src: "assets/sprites_opt/boss2_p1.png", fallback: "assets/sprites/boss2_p1.png", cols: 1, rows: 1, opt: true },
    boss2_p2: { src: "assets/sprites_opt/boss2_p2.png", fallback: "assets/sprites/boss2_p2.png", cols: 1, rows: 1, opt: true },
    boss3_p1: { src: "assets/sprites_opt/boss3_p1.png", fallback: "assets/sprites/boss3_p1.png", cols: 1, rows: 1, opt: true },
    boss3_p2: { src: "assets/sprites_opt/boss3_p2.png", fallback: "assets/sprites/boss3_p2.png", cols: 1, rows: 1, opt: true },
    boss4_p1: { src: "assets/sprites_opt/boss4_p1.png", fallback: "assets/sprites/boss4_p1.png", cols: 1, rows: 1, opt: true },
    boss4_p2: { src: "assets/sprites_opt/boss4_p2.png", fallback: "assets/sprites/boss4_p2.png", cols: 1, rows: 1, opt: true },
    boss5_p1: { src: "assets/sprites_opt/boss5_p1.png", fallback: "assets/sprites/boss5_p1.png", cols: 1, rows: 1, opt: true },
    boss5_p2: { src: "assets/sprites_opt/boss5_p2.png", fallback: "assets/sprites/boss5_p2.png", cols: 1, rows: 1, opt: true },

    enemies_air: { src: "assets/sprites_opt/enemies_air.png", fallback: "assets/sprites/enemies_air.png", cols: 3, rows: 2, opt: true },
    enemies_ground: { src: "assets/sprites_opt/enemies_ground.png", fallback: "assets/sprites/enemies_ground.png", cols: 2, rows: 2, opt: true },
    items_sheet: { src: "assets/sprites_opt/items_sheet.png", fallback: "assets/sprites/items_sheet.png", cols: 3, rows: 4, opt: true },
    effects_sheet: { src: "assets/sprites_opt/effects_sheet.png", fallback: "assets/sprites/effects_sheet.png", cols: 6, rows: 4, opt: true },
    // v7.0 사이쿄식 다관절 보스 파츠, 발광 탄막, 유기적 구름, 대형 폭발 시트
    boss_parts_sheet: { src: "assets/sprites_opt/boss_parts_sheet.png", cols: 4, rows: 2, opt: true },
    bullets_enemy: { src: "assets/sprites_opt/bullets_enemy.png", cols: 4, rows: 3, opt: true },
    bullets_player: { src: "assets/sprites_opt/bullets_player.png", cols: 4, rows: 3, opt: true },
    clouds_organic: { src: "assets/sprites_opt/clouds_organic.png", cols: 2, rows: 2, noTrim: true, opt: true },
    explosions_mega: { src: "assets/sprites_opt/explosions_mega.png", cols: 4, rows: 2, opt: true },
  };

  const CORE_PRELOAD_KEYS = [
    "bg_stage1",
    "player_falcon",
    "player_spit",
    "player_fortress",
    "player_tempest",
    "player_crimson",
    "player_valkyrie",
    "enemies_air",
    "enemies_ground",
    "items_sheet",
    "effects_sheet",
    "boss_parts_sheet",
    "bullets_enemy",
    "bullets_player",
    "clouds_organic",
    "explosions_mega",
  ];
  const preloadListeners = [];

  function getCorePreloadProgress() {
    let done = 0;
    for (let i = 0; i < CORE_PRELOAD_KEYS.length; i++) {
      const e = spriteSheets[CORE_PRELOAD_KEYS[i]];
      if (e && (e.ready || e.failed)) done++;
    }
    return { done, total: CORE_PRELOAD_KEYS.length, ratio: done / CORE_PRELOAD_KEYS.length };
  }

  function notifyPreloadListeners() {
    if (preloadListeners.length === 0) return;
    const prog = getCorePreloadProgress();
    for (let i = preloadListeners.length - 1; i >= 0; i--) {
      const fn = preloadListeners[i];
      try {
        fn(prog);
      } catch (_) {}
      if (prog.done >= prog.total) {
        preloadListeners.splice(i, 1);
      }
    }
  }

  function preloadCoreSprites(onProgress) {
    initExternalSprites();
    return new Promise((resolve) => {
      const cur = getCorePreloadProgress();
      if (onProgress) onProgress(cur);
      if (cur.done >= cur.total) {
        resolve(cur);
        return;
      }
      preloadListeners.push((prog) => {
        if (onProgress) onProgress(prog);
        if (prog.done >= prog.total) resolve(prog);
      });
    });
  }

  const spriteSheets = Object.create(null);
  const previewRedrawHooks = Object.create(null);
  let trimCanvas = null;
  let trimCtx = null;

  // 스테이지 배경 페이드 전환 상태
  let lastBgKey = null;
  const bgFade = { prevKey: null, alpha: 0 };

  // v3.4 에셋 워터마크 자동 제거 (스프라이트/보스: 우측 하단 7%×7% 모서리 투명화)
  function preprocessSpriteWatermark(img) {
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (typeof document === "undefined" || w <= 0 || h <= 0) return img;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0);
    const maskW = Math.max(1, Math.ceil(w * 0.07));
    const maskH = Math.max(1, Math.ceil(h * 0.07));
    g.clearRect(w - maskW, h - maskH, maskW, maskH);
    return c;
  }

  // v5.0 스테이지 배경 심리스 타일 생성 (최적화 에셋은 워터마크 사전 크롭됨)
  function buildSeamlessBgTile(img, alreadyCropped = false) {
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (typeof document === "undefined" || srcW <= 0 || srcH <= 0) return img;

    // 1) 원본 PNG 폴백일 때만 하단 8% 워터마크 크롭
    const cropSrcH = alreadyCropped ? srcH : Math.max(2, Math.floor(srcH * 0.92));

    // 논리 해상도 360px 기준 최대 2x(720px)로 정규화해 선명도 유지 & VRAM 절약
    const tileW = Math.min(srcW, 720);
    const croppedH = Math.max(4, Math.round(cropSrcH * (tileW / srcW)));
    const blendH = Math.max(1, Math.round(croppedH * 0.15));
    const tileH = Math.max(2, croppedH - blendH);

    // 원본에서 상단 15% / 나머지 85%의 소스 픽셀 높이
    const srcBlendH = cropSrcH * (blendH / croppedH);
    const srcTileH = cropSrcH - srcBlendH;

    const tileCanvas = document.createElement("canvas");
    tileCanvas.width = tileW;
    tileCanvas.height = tileH;
    const tCtx = tileCanvas.getContext("2d");
    tCtx.imageSmoothingEnabled = true;

    // 2) [blendH .. croppedH] 구간을 타일 [0 .. tileH]에 배치 (상단 Mid + 하단 Bot)
    tCtx.drawImage(img, 0, srcBlendH, srcW, srcTileH, 0, 0, tileW, tileH);

    // 3) [0 .. blendH] 상단 15%를 알파 0→1 수직 그라데이션으로 마스킹해 타일 하단 15%에 크로스페이드
    const blendCanvas = document.createElement("canvas");
    blendCanvas.width = tileW;
    blendCanvas.height = blendH;
    const bCtx = blendCanvas.getContext("2d");
    bCtx.imageSmoothingEnabled = true;
    bCtx.drawImage(img, 0, 0, srcW, srcBlendH, 0, 0, tileW, blendH);
    bCtx.globalCompositeOperation = "destination-in";
    const grad = bCtx.createLinearGradient(0, 0, 0, blendH);
    grad.addColorStop(0, "rgba(0, 0, 0, 0)");
    grad.addColorStop(1, "rgba(0, 0, 0, 1)");
    bCtx.fillStyle = grad;
    bCtx.fillRect(0, 0, tileW, blendH);

    tCtx.globalCompositeOperation = "source-over";
    tCtx.drawImage(blendCanvas, 0, tileH - blendH);

    // 임시 캔버스 메모리 즉시 반환
    blendCanvas.width = 1;
    blendCanvas.height = 1;
    return tileCanvas;
  }

  function computeTrimmedCells(img, cols, rows, noTrim) {
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const cells = new Array(cols * rows);

    if (noTrim || typeof document === "undefined") {
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const sx = Math.floor((c * w) / cols);
          const sy = Math.floor((r * h) / rows);
          const sw = Math.max(1, Math.floor(((c + 1) * w) / cols) - sx);
          const sh = Math.max(1, Math.floor(((r + 1) * h) / rows) - sy);
          cells[r * cols + c] = { img, sx, sy, sw, sh, aspect: sw / sh };
        }
      }
      return cells;
    }

    if (!trimCanvas) {
      trimCanvas = document.createElement("canvas");
      trimCtx = trimCanvas.getContext("2d", { willReadFrequently: true });
    }
    trimCanvas.width = w;
    trimCanvas.height = h;
    trimCtx.clearRect(0, 0, w, h);
    trimCtx.drawImage(img, 0, 0);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cellX = Math.floor((c * w) / cols);
        const cellY = Math.floor((r * h) / rows);
        const cellW = Math.max(1, Math.floor(((c + 1) * w) / cols) - cellX);
        const cellH = Math.max(1, Math.floor(((r + 1) * h) / rows) - cellY);

        let minX = cellW;
        let minY = cellH;
        let maxX = -1;
        let maxY = -1;

        try {
          const data = trimCtx.getImageData(cellX, cellY, cellW, cellH).data;
          const step = cellW > 512 || cellH > 512 ? 2 : 1;
          for (let y = 0; y < cellH; y += step) {
            const rowOff = y * cellW * 4;
            for (let x = 0; x < cellW; x += step) {
              if (data[rowOff + x * 4 + 3] > 12) {
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
              }
            }
          }
          if (maxX >= minX && maxY >= minY) {
            minX = Math.max(0, minX - step);
            minY = Math.max(0, minY - step);
            maxX = Math.min(cellW - 1, maxX + step);
            maxY = Math.min(cellH - 1, maxY + step);
          }
        } catch (err) {
          // file:// 등 getImageData 보안 제한 환경에서는 원본 셀 영역으로 안전 폴백
          minX = 0;
          minY = 0;
          maxX = cellW - 1;
          maxY = cellH - 1;
        }

        if (maxX < minX || maxY < minY) {
          cells[r * cols + c] = { img, sx: cellX, sy: cellY, sw: cellW, sh: cellH, aspect: cellW / cellH };
        } else {
          const sw = maxX - minX + 1;
          const sh = maxY - minY + 1;
          cells[r * cols + c] = {
            img,
            sx: cellX + minX,
            sy: cellY + minY,
            sw,
            sh,
            aspect: sw / sh,
          };
        }
      }
    }

    // 스캔 직후 임시 오프스크린 버퍼 메모리 반환
    trimCanvas.width = 1;
    trimCanvas.height = 1;
    return cells;
  }

  function initExternalSprites() {
    const ext = GAME_DATA.EXTERNAL_SPRITES || {};
    Object.keys(ext).forEach((key) => {
      const img = new Image();
      img.src = ext[key];
      externalImages[key] = img;
    });

    Object.keys(SPRITE_MANIFEST).forEach((key) => {
      if (spriteSheets[key]) return;
      const def = SPRITE_MANIFEST[key];
      const entry = {
        img: null,
        cols: def.cols,
        rows: def.rows,
        cells: null,
        ready: false,
        failed: false,
      };
      spriteSheets[key] = entry;

      let triedFallback = false;
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          const isStageBg = key.startsWith("bg_stage");
          const isOpt = !triedFallback && !!def.opt;
          const processed = isStageBg
            ? buildSeamlessBgTile(img, isOpt)
            : isOpt
            ? img
            : preprocessSpriteWatermark(img);
          entry.img = processed;
          entry.cells = computeTrimmedCells(processed, def.cols, def.rows, isStageBg || !!def.noTrim);
          entry.ready = true;
          if (key.startsWith("player_")) {
            const shipId = key.slice(7);
            const hook = previewRedrawHooks[shipId];
            if (hook && hook.canvas) {
              drawShipPreview(hook.canvas, shipId, hook.opts);
            }
          }
        } else {
          entry.failed = true;
        }
        notifyPreloadListeners();
      };
      img.onerror = () => {
        if (!triedFallback && def.fallback) {
          triedFallback = true;
          img.src = def.fallback;
          return;
        }
        entry.failed = true;
        notifyPreloadListeners();
      };
      img.src = def.src;
    });
  }

  function getSpriteImage(key) {
    const entry = spriteSheets[key];
    return entry && entry.ready ? entry.img : null;
  }

  function getSpriteCell(key, col = 0, row = 0) {
    const entry = spriteSheets[key];
    if (!entry || !entry.ready || !entry.cells) return null;
    const c = Math.max(0, Math.min(entry.cols - 1, col));
    const r = Math.max(0, Math.min(entry.rows - 1, row));
    return entry.cells[r * entry.cols + c] || null;
  }

  // v5.0 오프스크린 순백 히트 플래시 & 실루엣 그림자 지연 베이킹 (source-in, shadowBlur 미사용)
  function getBakedCellVariant(cell, mode) {
    if (!cell || !cell.img || typeof document === "undefined") return null;
    const cacheKey = mode === "shadow" ? "_shadowCanvas" : "_whiteCanvas";
    if (cell[cacheKey]) return cell[cacheKey];
    const maxDim = 256;
    const scale = Math.min(1, maxDim / Math.max(cell.sw, cell.sh));
    const cw = Math.max(2, Math.round(cell.sw * scale));
    const ch = Math.max(2, Math.round(cell.sh * scale));
    const oc = document.createElement("canvas");
    oc.width = cw;
    oc.height = ch;
    const og = oc.getContext("2d");
    og.imageSmoothingEnabled = true;
    og.imageSmoothingQuality = "high";
    og.drawImage(cell.img, cell.sx, cell.sy, cell.sw, cell.sh, 0, 0, cw, ch);
    og.globalCompositeOperation = "source-in";
    og.fillStyle = mode === "shadow" ? "#020617" : "#ffffff";
    og.fillRect(0, 0, cw, ch);
    cell[cacheKey] = oc;
    return oc;
  }

  function drawTrimmedCell(c, cell, x, y, maxW, maxH, opts = {}) {
    if (!cell || !cell.img) return false;
    let dw = maxW;
    let dh = maxH;
    if (cell.aspect >= maxW / maxH) {
      dw = maxW;
      dh = maxW / cell.aspect;
    } else {
      dh = maxH;
      dw = maxH * cell.aspect;
    }

    c.save();
    // 2x 이상 고해상도 스프라이트를 부드럽고 선명하게 다운샘플링해 지글거림(Aliasing) 방지
    c.imageSmoothingEnabled = opts.crisp !== true;
    if (c.imageSmoothingEnabled && "imageSmoothingQuality" in c) {
      c.imageSmoothingQuality = "high";
    }
    if (opts.alpha !== undefined) c.globalAlpha *= opts.alpha;
    if (opts.filter && opts.filter !== "none") c.filter = opts.filter;
    c.translate(x, y);
    if (opts.rotate) c.rotate(opts.rotate);
    if (opts.flipX) c.scale(-1, 1);

    const dx = -dw * 0.5;
    const dy = -dh * 0.5;

    if (opts.shadowOnly) {
      const shCanvas = getBakedCellVariant(cell, "shadow");
      if (shCanvas) {
        c.globalAlpha *= opts.shadowAlpha !== undefined ? opts.shadowAlpha : 0.34;
        c.drawImage(shCanvas, 0, 0, shCanvas.width, shCanvas.height, dx, dy, dw, dh);
      }
      c.restore();
      return true;
    }

    c.drawImage(cell.img, cell.sx, cell.sy, cell.sw, cell.sh, dx, dy, dw, dh);

    if (opts.flash) {
      const baseAlpha = c.globalAlpha;
      if (opts.solidWhite) {
        const whiteCanvas = getBakedCellVariant(cell, "white");
        if (whiteCanvas) {
          c.globalAlpha = baseAlpha * (opts.flashAlpha || 0.72);
          c.drawImage(whiteCanvas, 0, 0, whiteCanvas.width, whiteCanvas.height, dx, dy, dw, dh);
        }
      } else {
        // v7.0 정통 아케이드 가산 하이라이트 플래시 (도트 디테일을 100% 보존하면서 번쩍임)
        c.globalCompositeOperation = "lighter";
        c.globalAlpha = baseAlpha * (opts.flashAlpha || 0.36);
        c.drawImage(cell.img, cell.sx, cell.sy, cell.sw, cell.sh, dx, dy, dw, dh);
        if (opts.flashBoost) {
          c.globalAlpha = baseAlpha * 0.24;
          c.drawImage(cell.img, cell.sx, cell.sy, cell.sw, cell.sh, dx, dy, dw, dh);
        }
      }
    }
    c.restore();
    return true;
  }

  function getExternalImage(key) {
    const img = externalImages[key];
    if (img && img.complete && img.naturalWidth > 0) return img;
    return null;
  }

  // ==================== 공용 드로잉 헬퍼 ====================

  function drawMetalGrad(c, x1, y1, x2, y2, c0, c1, c2) {
    const g = c.createLinearGradient(x1, y1, x2, y2);
    g.addColorStop(0, c0);
    g.addColorStop(0.5, c1);
    g.addColorStop(1, c2);
    return g;
  }

  function drawCockpitGlass(c, x, y, rx, ry, tint = "#38bdf8") {
    c.save();
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, TWO_PI);
    const g = c.createLinearGradient(x - rx, y - ry, x + rx, y + ry);
    g.addColorStop(0, "#e0f2fe");
    g.addColorStop(0.35, tint);
    g.addColorStop(1, "#0c4a6e");
    c.fillStyle = g;
    c.fill();
    c.lineWidth = 1;
    c.strokeStyle = "#0f172a";
    c.stroke();

    // 유리 반사광
    c.beginPath();
    c.ellipse(x - rx * 0.28, y - ry * 0.3, rx * 0.32, ry * 0.42, -0.25, 0, TWO_PI);
    c.fillStyle = "rgba(255, 255, 255, 0.78)";
    c.fill();
    c.restore();
  }

  function drawPropBlur(c, x, y, width, phase) {
    const spin = 0.78 + Math.sin(phase) * 0.22;
    const w = width * spin;
    c.save();
    c.fillStyle = "rgba(226, 232, 240, 0.38)";
    c.beginPath();
    c.ellipse(x, y, w * 0.55, 2.2, 0, 0, TWO_PI);
    c.fill();

    c.fillStyle = "rgba(255, 255, 255, 0.85)";
    c.fillRect(x - w * 0.48, y - 0.8, w * 0.96, 1.6);

    // 프로펠러 스피너 허브
    c.fillStyle = "#e2e8f0";
    c.beginPath();
    c.arc(x, y, 1.8, 0, TWO_PI);
    c.fill();
    c.restore();
  }

  function drawAfterburner(c, x, y, len, width, timeSec, boost = 1) {
    const flicker = 0.82 + Math.sin(timeSec * 65 + x) * 0.18;
    const h = len * flicker * boost;
    const w = width * (0.9 + (boost - 1) * 0.35);

    c.save();
    const g = c.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, "rgba(255, 255, 255, 0.95)");
    g.addColorStop(0.28, "rgba(250, 204, 21, 0.9)");
    g.addColorStop(0.65, "rgba(249, 115, 22, 0.65)");
    g.addColorStop(1, "rgba(239, 68, 68, 0)");
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(x - w * 0.5, y);
    c.lineTo(x + w * 0.5, y);
    c.lineTo(x, y + h);
    c.closePath();
    c.fill();
    c.restore();
  }

  // ==================== 1. 입체 스크롤 배경 (32비트 스프라이트 무한 종스크롤 + 폴백) ====================

  const BG_KEY_BY_KIND = {
    sea: "bg_stage1",
    desert: "bg_stage2",
    sunset: "bg_stage3",
    arctic: "bg_stage4",
    orbital: "bg_stage5",
  };

  function drawTiledBackgroundImage(img, scrollY, alpha = 1) {
    const imgW = img.naturalWidth || img.width;
    const imgH = img.naturalHeight || img.height;
    if (!imgW || !imgH) return;
    const drawW = CFG.width;
    const drawH = Math.max(1, Math.round(drawW * (imgH / imgW)));
    const offsetY = ((scrollY % drawH) + drawH) % drawH;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    if ("imageSmoothingQuality" in ctx) ctx.imageSmoothingQuality = "high";
    if (alpha < 1) ctx.globalAlpha = alpha;
    for (let y = offsetY - drawH; y < CFG.height; y += drawH) {
      ctx.drawImage(img, 0, Math.floor(y), drawW, drawH + 1);
    }
    ctx.restore();
  }

  function drawBackground(scrollY, stageDef, timeSec, dt = 0) {
    const kind = (stageDef && stageDef.theme && stageDef.theme.kind) || "sea";
    const bgKey =
      (stageDef && stageDef.number >= 1 && stageDef.number <= 5
        ? `bg_stage${stageDef.number}`
        : BG_KEY_BY_KIND[kind]) || "bg_stage1";

    if (lastBgKey && lastBgKey !== bgKey) {
      bgFade.prevKey = lastBgKey;
      bgFade.alpha = 1;
    }
    lastBgKey = bgKey;
    if (bgFade.alpha > 0) {
      bgFade.alpha = Math.max(0, bgFade.alpha - Math.max(0.001, dt || 0.016) * 1.35);
      if (bgFade.alpha <= 0) bgFade.prevKey = null;
    }

    const bgImg = getSpriteImage(bgKey);
    if (bgImg) {
      drawTiledBackgroundImage(bgImg, scrollY, 1);
      if (bgFade.prevKey && bgFade.alpha > 0.01) {
        const prevImg = getSpriteImage(bgFade.prevKey);
        if (prevImg) {
          drawTiledBackgroundImage(prevImg, scrollY, bgFade.alpha);
        }
      }
      // v5.0 탄막·기체 시인성 강화를 위한 은은한 전투 대비 틴트
      ctx.fillStyle = kind === "desert" || kind === "sunset" ? "rgba(6, 10, 22, 0.18)" : "rgba(4, 10, 24, 0.12)";
      ctx.fillRect(0, 0, CFG.width, CFG.height);
      // v6.0 스테이지별 다층 패럴랙스 환경 레이어 (단층 JPG 느낌 해소)
      drawParallaxEnvironment(scrollY, kind, timeSec);
      return;
    }

    if (kind === "desert") {
      drawDesertCanyon(scrollY, stageDef, timeSec);
    } else if (kind === "sunset") {
      drawSunsetSky(scrollY, stageDef, timeSec);
    } else if (kind === "arctic") {
      drawArcticNight(scrollY, stageDef, timeSec);
    } else if (kind === "orbital") {
      drawOrbitalEclipse(scrollY, stageDef, timeSec);
    } else {
      drawSeaAndIslands(scrollY, stageDef, timeSec);
    }
  }

  function drawParallaxEnvironment(scrollY, kind, timeSec) {
    if (qualityMode === "lite") return;
    ctx.save();
    if (kind === "sea") {
      // 수면 태양 반짝임 글린트 (1.28x) + 원경 대공포 연막(flak puffs, 1.45x)
      const glintY = (scrollY * 1.28) % 160;
      ctx.fillStyle = "rgba(186, 230, 253, 0.16)";
      for (let i = 0; i < 9; i++) {
        const gx = ((i * 53 + Math.sin(timeSec * 1.6 + i) * 14) % (CFG.width - 20)) + 10;
        const gy = ((glintY + i * 74) % (CFG.height + 40)) - 20;
        const tw = 8 + Math.sin(timeSec * 5 + i * 2.1) * 5;
        ctx.fillRect(gx - tw * 0.5, gy, tw, 1.6);
      }
      // 원경 대공포 검은 연막 3개
      for (let f = 0; f < 3; f++) {
        const fx = 48 + f * 128 + Math.sin(timeSec * 0.4 + f * 2) * 26;
        const fy = ((scrollY * 1.45 + f * 230) % (CFG.height + 120)) - 60;
        const pulse = (timeSec * 0.7 + f * 0.33) % 1;
        ctx.fillStyle = `rgba(15, 23, 42, ${(0.24 * (1 - pulse)).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(fx, fy, 7 + pulse * 14, 0, TWO_PI);
        ctx.fill();
        if (pulse < 0.18) {
          ctx.fillStyle = "rgba(251, 146, 60, 0.45)";
          ctx.beginPath();
          ctx.arc(fx, fy, 5, 0, TWO_PI);
          ctx.fill();
        }
      }
    } else if (kind === "desert") {
      // 사막 대각선 모래바람 줄기 (1.6x)
      ctx.strokeStyle = "rgba(253, 186, 116, 0.14)";
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 8; i++) {
        const sy = ((scrollY * 1.6 + i * 88) % (CFG.height + 80)) - 40;
        const sx = ((timeSec * 95 + i * 67) % (CFG.width + 120)) - 60;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + 52, sy + 18);
        ctx.stroke();
      }
    } else if (kind === "sunset") {
      // 석양 대각선 햇살(god-ray) 밴드
      ctx.fillStyle = "rgba(254, 215, 170, 0.08)";
      for (let i = 0; i < 3; i++) {
        const rx = 30 + i * 135 + Math.sin(timeSec * 0.5 + i) * 18;
        ctx.beginPath();
        ctx.moveTo(rx, 0);
        ctx.lineTo(rx + 46, 0);
        ctx.lineTo(rx - 38, CFG.height);
        ctx.lineTo(rx - 84, CFG.height);
        ctx.closePath();
        ctx.fill();
      }
    } else if (kind === "arctic") {
      // 극야 오로라 띠 + 사선 눈보라
      ctx.fillStyle = "rgba(56, 189, 248, 0.07)";
      for (let i = 0; i < 2; i++) {
        const ay = 70 + i * 120 + Math.sin(timeSec * 0.9 + i) * 14;
        ctx.fillRect(0, ay, CFG.width, 28);
      }
      ctx.fillStyle = "rgba(224, 242, 254, 0.42)";
      for (let i = 0; i < 16; i++) {
        const sx = ((i * 31 - timeSec * 44) % CFG.width + CFG.width) % CFG.width;
        const sy = ((i * 53 + scrollY * 1.9 + timeSec * 90) % CFG.height + CFG.height) % CFG.height;
        ctx.fillRect(sx, sy, 2, 2);
      }
    } else if (kind === "orbital") {
      // 성층권 고속 스피드라인 & 별빛 (2.1x)
      ctx.fillStyle = "rgba(192, 132, 252, 0.32)";
      for (let i = 0; i < 14; i++) {
        const sx = (i * 47 + 19) % CFG.width;
        const sy = ((scrollY * 2.1 + i * 61) % (CFG.height + 60)) - 30;
        ctx.fillRect(sx, sy, 1.5, 14 + (i % 3) * 8);
      }
    }
    ctx.restore();
  }

  // v6.0 Stage 1 항공모함 출격 갑판 (이륙 시퀀스)
  function drawCarrierLaunchDeck(state, timeSec) {
    if (!state || typeof state.carrierDeckY !== "number") return;
    const dy = state.carrierDeckY;
    if (dy > CFG.height + 360 || dy < -420) return;

    const cx = CFG.width * 0.5;
    const deckW = 148;
    const deckH = 340;
    const left = cx - deckW * 0.5;

    ctx.save();
    // 항모 뒤쪽 거대한 하얀 물보라 항적
    drawShipWake(cx, dy + deckH * 0.5 + 18, 66, 95, timeSec, 0.55);

    // 갑판 본체 그림자
    ctx.fillStyle = "rgba(2, 6, 23, 0.55)";
    ctx.fillRect(left + 10, dy - deckH * 0.5 + 10, deckW, deckH);

    // 강철 비행갑판 베이스
    ctx.fillStyle = "#334155";
    ctx.fillRect(left, dy - deckH * 0.5, deckW, deckH);
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(left + 8, dy - deckH * 0.5 + 6, deckW - 16, deckH - 12);

    // 갑판 외곽 테두리 & 안전선
    ctx.strokeStyle = "#64748b";
    ctx.lineWidth = 2;
    ctx.strokeRect(left, dy - deckH * 0.5, deckW, deckH);

    // 활주로 노란 가이드라인 & 중앙 흰색 점선
    ctx.fillStyle = "#facc15";
    ctx.fillRect(left + 14, dy - deckH * 0.5 + 12, 3, deckH - 24);
    ctx.fillRect(left + deckW - 17, dy - deckH * 0.5 + 12, 3, deckH - 24);

    ctx.fillStyle = "#f8fafc";
    for (let y = dy - deckH * 0.5 + 24; y < dy + deckH * 0.5 - 24; y += 28) {
      ctx.fillRect(cx - 2, y, 4, 15);
    }

    // 갑판 번호 "44" 스텐실
    ctx.fillStyle = "rgba(248, 250, 252, 0.58)";
    ctx.font = "bold 28px 'Chakra Petch', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("44", cx, dy - deckH * 0.5 + 56);

    // 우측 함교(아일랜드) 구조물
    ctx.fillStyle = "#475569";
    ctx.fillRect(left + deckW - 20, dy - 56, 26, 94);
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(left + deckW - 14, dy - 42, 14, 24);
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(left + deckW - 20, dy - 56, 26, 94);

    // 캐터펄트 증기 스팀 연출
    const steamPulse = (timeSec * 2.5) % 1;
    ctx.fillStyle = `rgba(226, 232, 240, ${(0.34 * (1 - steamPulse)).toFixed(2)})`;
    for (let s = 0; s < 3; s++) {
      const sy = dy + 40 - s * 42 - steamPulse * 18;
      ctx.beginPath();
      ctx.arc(cx - 12 + s * 8, sy, 8 + steamPulse * 12, 0, TWO_PI);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawArcticNight(scrollY, stageDef, timeSec) {
    // 1) 깊은 극야 빙해 그라데이션 (캐싱)
    const seaGrad = getBgGrad("arctic_sea", () => {
      const g = ctx.createLinearGradient(0, 0, 0, CFG.height);
      g.addColorStop(0, "#030b17");
      g.addColorStop(0.55, "#07182b");
      g.addColorStop(1, "#0b223d");
      return g;
    });
    ctx.fillStyle = seaGrad;
    ctx.fillRect(0, 0, CFG.width, CFG.height);

    // 2) 상단 오로라 커튼 웨이브
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const yBase = 48 + i * 38;
      const g = ctx.createLinearGradient(0, yBase - 24, CFG.width, yBase + 40);
      g.addColorStop(0, "rgba(34, 211, 238, 0)");
      g.addColorStop(0.35, i % 2 === 0 ? "rgba(34, 211, 238, 0.14)" : "rgba(168, 85, 247, 0.13)");
      g.addColorStop(0.7, "rgba(52, 211, 153, 0.11)");
      g.addColorStop(1, "rgba(34, 211, 238, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, yBase);
      for (let x = 0; x <= CFG.width; x += 24) {
        const wy = yBase + Math.sin(x * 0.018 + timeSec * (0.9 + i * 0.3) + i) * 16;
        ctx.lineTo(x, wy);
      }
      ctx.lineTo(CFG.width, yBase + 48);
      ctx.lineTo(0, yBase + 48);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // 3) 차가운 파도 결 & 빙산(유빙)
    const waveOff = (scrollY * 0.9) % 44;
    ctx.strokeStyle = "rgba(186, 230, 253, 0.08)";
    ctx.lineWidth = 1.2;
    for (let y = -44; y < CFG.height + 44; y += 44) {
      const yy = y + waveOff;
      ctx.beginPath();
      ctx.moveTo(0, yy);
      for (let x = 0; x <= CFG.width; x += 36) {
        ctx.lineTo(x, yy + Math.sin(x * 0.05 + timeSec * 1.8) * 3);
      }
      ctx.stroke();
    }

    const icebergs = (stageDef && stageDef.icebergs) || [];
    const loopLen = 3400;
    for (let i = 0; i < icebergs.length; i++) {
      const ib = icebergs[i];
      const cy = ((scrollY - ib.triggerY) % loopLen + loopLen) % loopLen - 140;
      if (cy < -140 || cy > CFG.height + 140) continue;
      ctx.save();
      ctx.translate(ib.x, cy);
      // 수면 아래 얼음 그림자
      ctx.fillStyle = "rgba(56, 189, 248, 0.18)";
      ctx.beginPath();
      ctx.ellipse(0, 4, ib.rx * 1.12, ib.ry * 1.08, 0.15, 0, TWO_PI);
      ctx.fill();
      // 각진 빙산 본체
      ctx.fillStyle = "#cbd5e1";
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -ib.ry * 0.85);
      ctx.lineTo(ib.rx * 0.82, -ib.ry * 0.2);
      ctx.lineTo(ib.rx * 0.65, ib.ry * 0.72);
      ctx.lineTo(-ib.rx * 0.25, ib.ry * 0.85);
      ctx.lineTo(-ib.rx * 0.85, ib.ry * 0.15);
      ctx.lineTo(-ib.rx * 0.52, -ib.ry * 0.62);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 설면 하이라이트
      ctx.fillStyle = "#f1f5f9";
      ctx.beginPath();
      ctx.moveTo(0, -ib.ry * 0.72);
      ctx.lineTo(ib.rx * 0.42, -ib.ry * 0.1);
      ctx.lineTo(-ib.rx * 0.1, ib.ry * 0.35);
      ctx.lineTo(-ib.rx * 0.45, -ib.ry * 0.35);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 4) 야간 해전 스포트라이트 탐조등 2줄기
    ctx.save();
    for (let s = 0; s < 2; s++) {
      const originX = s === 0 ? 42 : CFG.width - 42;
      const sweep = Math.sin(timeSec * (0.7 + s * 0.25) + s * 2.1) * 90;
      const beamGrad = ctx.createLinearGradient(originX, CFG.height, originX + sweep, 80);
      beamGrad.addColorStop(0, "rgba(224, 242, 254, 0.12)");
      beamGrad.addColorStop(1, "rgba(224, 242, 254, 0)");
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(originX - 8, CFG.height);
      ctx.lineTo(originX + 8, CFG.height);
      ctx.lineTo(originX + sweep + 54, 40);
      ctx.lineTo(originX + sweep - 54, 40);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawOrbitalEclipse(scrollY, stageDef, timeSec) {
    // 1) 성층권 ~ 우주 경계 그라데이션 (캐싱)
    const skyGrad = getBgGrad("orbital_sky", () => {
      const g = ctx.createLinearGradient(0, 0, 0, CFG.height);
      g.addColorStop(0, "#02040a");
      g.addColorStop(0.55, "#0b132b");
      g.addColorStop(0.84, "#172554");
      g.addColorStop(1, "#1e3a8a");
      return g;
    });
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, CFG.width, CFG.height);

    // 2) 다층 고속 별빛 스크롤
    const starCount = qualityMode === "lite" ? 32 : 65;
    for (let i = 0; i < starCount; i++) {
      const sx = (i * 73 + 19) % CFG.width;
      const layer = (i % 3) + 1;
      const sy = ((i * 131 + scrollY * (0.35 * layer)) % (CFG.height + 20)) - 10;
      const tw = 0.45 + 0.55 * Math.sin(timeSec * 3.5 + i);
      ctx.fillStyle = layer === 3 ? `rgba(196, 181, 253, ${tw.toFixed(2)})` : `rgba(248, 250, 252, ${(tw * 0.85).toFixed(2)})`;
      ctx.fillRect(sx, sy, layer === 3 ? 2 : 1.3, layer === 3 ? 2 : 1.3);
    }

    // 3) 하단 푸른 지구 곡선 지평선 & 대기광 (캐싱)
    ctx.save();
    const earthGrad = getBgGrad("orbital_earth", () => {
      const g = ctx.createRadialGradient(CFG.width * 0.5, CFG.height + 340, 290, CFG.width * 0.5, CFG.height + 340, 460);
      g.addColorStop(0, "#1e3a8a");
      g.addColorStop(0.75, "#2563eb");
      g.addColorStop(0.92, "#38bdf8");
      g.addColorStop(1, "rgba(56, 189, 248, 0)");
      return g;
    });
    ctx.fillStyle = earthGrad;
    ctx.beginPath();
    ctx.arc(CFG.width * 0.5, CFG.height + 340, 460, Math.PI * 1.15, Math.PI * 1.85);
    ctx.lineTo(CFG.width, CFG.height);
    ctx.lineTo(0, CFG.height);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 4) 원경 궤도 구조물(거대 프레임 트러스) 실루엣
    const trussStep = 140;
    const trussOff = (scrollY * 0.55) % trussStep;
    ctx.save();
    ctx.strokeStyle = "rgba(148, 163, 184, 0.12)";
    ctx.lineWidth = 2;
    for (let y = -trussStep; y < CFG.height + trussStep; y += trussStep) {
      const yy = y + trussOff;
      ctx.strokeRect(18, yy, 34, 90);
      ctx.strokeRect(CFG.width - 52, yy + 35, 34, 90);
    }
    ctx.restore();
  }

  function drawWeatherOverlay(themeKind, timeSec) {
    ctx.save();
    if (themeKind === "arctic") {
      // 대각선 눈보라 파티클
      ctx.fillStyle = "rgba(224, 242, 254, 0.65)";
      for (let i = 0; i < 34; i++) {
        const x = ((i * 53 - timeSec * (65 + (i % 4) * 18)) % CFG.width + CFG.width) % CFG.width;
        const y = ((i * 97 + timeSec * (115 + (i % 3) * 28)) % CFG.height);
        const r = 1.1 + (i % 3) * 0.55;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TWO_PI);
        ctx.fill();
      }
    } else if (themeKind === "desert") {
      // 미세한 사막 모래바람 줄기
      ctx.strokeStyle = "rgba(253, 224, 71, 0.12)";
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 12; i++) {
        const x = ((i * 89 + timeSec * 160) % (CFG.width + 80)) - 40;
        const y = (i * 61 + timeSec * 55) % CFG.height;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 36, y + 12);
        ctx.stroke();
      }
    } else if (themeKind === "sunset") {
      // 석양 대각선 갓레이(빛줄기)
      const g = ctx.createLinearGradient(0, 0, CFG.width, CFG.height * 0.7);
      g.addColorStop(0, "rgba(251, 146, 60, 0.08)");
      g.addColorStop(0.5, "rgba(253, 224, 71, 0.03)");
      g.addColorStop(1, "rgba(251, 146, 60, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, CFG.width, CFG.height);
    } else if (themeKind === "orbital") {
      // 성층권 고속 플라즈마 유성 줄기
      ctx.strokeStyle = "rgba(192, 132, 252, 0.24)";
      ctx.lineWidth = 1.3;
      for (let i = 0; i < 8; i++) {
        const x = (i * 59 + 25) % CFG.width;
        const y = (i * 113 + timeSec * 290) % (CFG.height + 60) - 30;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y - 24);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawDesertCanyon(scrollY, stageDef, timeSec) {
    // 1) 황토·적갈색 사막 협곡 지형 그라데이션 (캐싱)
    const sandGrad = getBgGrad("desert_sand", () => {
      const g = ctx.createLinearGradient(0, 0, 0, CFG.height);
      g.addColorStop(0, "#7c4221");
      g.addColorStop(0.5, "#9a582e");
      g.addColorStop(1, "#854824");
      return g;
    });
    ctx.fillStyle = sandGrad;
    ctx.fillRect(0, 0, CFG.width, CFG.height);

    // 2) 사막 지형 단차/모래 언덕 텍스처
    const ridgeStep = 96;
    const ridgeOff = scrollY % ridgeStep;
    for (let y = -ridgeStep; y < CFG.height + ridgeStep; y += ridgeStep) {
      const yy = y + ridgeOff;
      ctx.fillStyle = "rgba(67, 29, 13, 0.22)";
      ctx.beginPath();
      ctx.moveTo(0, yy);
      ctx.quadraticCurveTo(90, yy + 14, 180, yy + 4);
      ctx.quadraticCurveTo(270, yy - 10, CFG.width, yy + 8);
      ctx.lineTo(CFG.width, yy + 24);
      ctx.lineTo(0, yy + 24);
      ctx.closePath();
      ctx.fill();
    }

    // 3) 좌/우 협곡 절벽 음영 및 암반 계단
    const cliffStep = 140;
    const cliffOff = scrollY % cliffStep;
    for (let side = 0; side < 2; side++) {
      const isLeft = side === 0;
      const baseX = isLeft ? 0 : CFG.width;
      const dir = isLeft ? 1 : -1;

      // 절벽 그림자
      ctx.fillStyle = "rgba(28, 12, 6, 0.34)";
      ctx.beginPath();
      ctx.moveTo(baseX, -cliffStep);
      for (let y = -cliffStep; y <= CFG.height + cliffStep; y += 35) {
        const yy = y + cliffOff;
        const w = 36 + Math.sin((y - scrollY) * 0.015 + side * 2) * 10;
        ctx.lineTo(baseX + dir * (w + 9), yy);
      }
      ctx.lineTo(baseX, CFG.height + cliffStep);
      ctx.closePath();
      ctx.fill();

      // 절벽 상판
      ctx.fillStyle = "#5c2b16";
      ctx.beginPath();
      ctx.moveTo(baseX, -cliffStep);
      for (let y = -cliffStep; y <= CFG.height + cliffStep; y += 35) {
        const yy = y + cliffOff;
        const w = 34 + Math.sin((y - scrollY) * 0.015 + side * 2) * 10;
        ctx.lineTo(baseX + dir * w, yy);
      }
      ctx.lineTo(baseX, CFG.height + cliffStep);
      ctx.closePath();
      ctx.fill();

      // 절벽 하이라이트 테두리
      ctx.strokeStyle = "#b46b3c";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // 4) 세로 복선 철로 및 간헐적 철교 구조물
    const tracks = (stageDef.theme && stageDef.theme.railTracksX) || [118, 242];
    const tieStep = 16;
    const tieOff = scrollY % tieStep;
    tracks.forEach((tx) => {
      // 자갈 노반
      ctx.fillStyle = "rgba(42, 24, 16, 0.52)";
      ctx.fillRect(tx - 15, 0, 30, CFG.height);

      // 나무 침목
      ctx.fillStyle = "#451a03";
      for (let y = -tieStep; y < CFG.height + tieStep; y += tieStep) {
        ctx.fillRect(tx - 11, y + tieOff, 22, 4);
      }

      // 강철 레일 2줄
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(tx - 7, 0, 2.4, CFG.height);
      ctx.fillRect(tx + 4.6, 0, 2.4, CFG.height);
      ctx.fillStyle = "#e2e8f0";
      ctx.fillRect(tx - 6.4, 0, 1, CFG.height);
      ctx.fillRect(tx + 5.2, 0, 1, CFG.height);
    });

    // 철로 위 철교 트러스 구조물 (주기적 배치)
    const trestleCycle = 640;
    const trestleOff = scrollY % trestleCycle;
    for (let y = -trestleCycle; y < CFG.height + trestleCycle; y += trestleCycle) {
      const ty = y + trestleOff;
      if (ty < -80 || ty > CFG.height + 80) continue;
      ctx.fillStyle = "rgba(15, 23, 42, 0.35)";
      ctx.fillRect(96, ty + 6, 168, 56);
      ctx.fillStyle = "#334155";
      ctx.fillRect(96, ty, 168, 52);
      ctx.strokeStyle = "#64748b";
      ctx.lineWidth = 1.6;
      ctx.strokeRect(96, ty, 168, 52);
      // X자 트러스 빔
      ctx.beginPath();
      for (let bx = 96; bx < 264; bx += 28) {
        ctx.moveTo(bx, ty);
        ctx.lineTo(bx + 28, ty + 52);
        ctx.moveTo(bx + 28, ty);
        ctx.lineTo(bx, ty + 52);
      }
      ctx.stroke();
    }

    // 5) 기름 탱크 & 보급 창고 오브젝트
    const loopLen = 3200;
    const depots = stageDef.depots || [];
    for (let i = 0; i < depots.length; i++) {
      const dp = depots[i];
      const rel = (scrollY - dp.triggerY) % loopLen;
      const y = rel < -120 ? rel + loopLen : rel;
      if (y < -60 || y > CFG.height + 60) continue;

      ctx.save();
      ctx.translate(dp.x, y);
      if (dp.kind === "oil") {
        // 원형 기름 탱크 2기
        [-11, 11].forEach((oy) => {
          ctx.fillStyle = "rgba(15, 23, 42, 0.4)";
          ctx.beginPath();
          ctx.arc(3, oy + 3, 10, 0, TWO_PI);
          ctx.fill();
          ctx.fillStyle = drawMetalGrad(ctx, -10, oy - 10, 10, oy + 10, "#cbd5e1", "#94a3b8", "#475569");
          ctx.beginPath();
          ctx.arc(0, oy, 10, 0, TWO_PI);
          ctx.fill();
          ctx.strokeStyle = "#1e293b";
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.fillStyle = "#b91c1c";
          ctx.fillRect(-6, oy - 1.5, 12, 3);
        });
      } else {
        // 사막 보급 창고
        ctx.fillStyle = "rgba(15, 23, 42, 0.42)";
        ctx.fillRect(-15, -21, 34, 46);
        ctx.fillStyle = "#64748b";
        ctx.fillRect(-17, -23, 34, 46);
        ctx.fillStyle = "#94a3b8";
        ctx.fillRect(-15, -21, 15, 42);
        ctx.strokeStyle = "#1e293b";
        ctx.lineWidth = 1.2;
        ctx.strokeRect(-17, -23, 34, 46);
        ctx.fillStyle = "#d97706";
        ctx.fillRect(-12, -5, 24, 10);
      }
      ctx.restore();
    }

    // 6) 바람에 흐르는 연한 모래 먼지 스트립
    ctx.save();
    for (let i = 0; i < 6; i++) {
      const sy = ((i * 118 + timeSec * (48 + i * 8)) % (CFG.height + 80)) - 40;
      const sx = ((i * 83 + timeSec * (95 + i * 14)) % (CFG.width + 180)) - 90;
      const dustGrad = ctx.createLinearGradient(sx - 65, sy, sx + 65, sy + 14);
      dustGrad.addColorStop(0, "rgba(254, 215, 170, 0)");
      dustGrad.addColorStop(0.5, "rgba(254, 215, 170, 0.14)");
      dustGrad.addColorStop(1, "rgba(254, 215, 170, 0)");
      ctx.fillStyle = dustGrad;
      ctx.fillRect(sx - 65, sy, 130, 12 + (i % 3) * 5);
    }
    ctx.restore();
  }

  function drawHorizontalSteelBridge(bridgeY) {
    if (bridgeY < -70) return;
    ctx.save();
    const h = 50;
    const top = bridgeY - h * 0.5;

    // 다리 하부 그림자
    ctx.fillStyle = "rgba(10, 6, 4, 0.55)";
    ctx.fillRect(0, top + 10, CFG.width, h + 4);

    // v7.0 도트 강철 트러스 철교 타일 (boss_parts_sheet col 3, row 1)
    const bridgeCell = getSpriteCell("boss_parts_sheet", 3, 1);
    if (bridgeCell) {
      const tileW = Math.max(72, Math.round(h * bridgeCell.aspect));
      ctx.imageSmoothingEnabled = true;
      for (let x = 0; x < CFG.width + tileW; x += tileW - 2) {
        ctx.drawImage(
          bridgeCell.img,
          bridgeCell.sx,
          bridgeCell.sy,
          bridgeCell.sw,
          bridgeCell.sh,
          x,
          top,
          tileW,
          h
        );
      }
      ctx.restore();
      return;
    }

    // 폴백 철교 거더
    const girderGrad = ctx.createLinearGradient(0, top, 0, top + h);
    girderGrad.addColorStop(0, "#475569");
    girderGrad.addColorStop(0.5, "#1e293b");
    girderGrad.addColorStop(1, "#334155");
    ctx.fillStyle = girderGrad;
    ctx.fillRect(0, top, CFG.width, h);
    ctx.restore();
  }

  function drawSunsetSky(scrollY, stageDef, timeSec) {
    // 1) 깊은 붉은 노을 + 보라빛 고공 하늘 그라데이션 (캐싱)
    const skyGrad = getBgGrad("sunset_sky", () => {
      const g = ctx.createLinearGradient(0, 0, 0, CFG.height);
      g.addColorStop(0, "#1c0e36");
      g.addColorStop(0.35, "#4c153d");
      g.addColorStop(0.72, "#9a2736");
      g.addColorStop(1, "#d95b26");
      return g;
    });
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, CFG.width, CFG.height);

    // 2) 수평선 석양 태양 후광 (캐싱)
    const sunY = CFG.height * 0.84;
    const sunGlow = getBgGrad("sunset_sun", () => {
      const g = ctx.createRadialGradient(CFG.width * 0.5, sunY, 12, CFG.width * 0.5, sunY, 220);
      g.addColorStop(0, "rgba(254, 240, 138, 0.55)");
      g.addColorStop(0.35, "rgba(251, 146, 60, 0.28)");
      g.addColorStop(1, "rgba(251, 146, 60, 0)");
      return g;
    });
    ctx.fillStyle = sunGlow;
    ctx.fillRect(0, sunY - 220, CFG.width, 300);

    // 3) 구름 사이로 비치는 대공 서치라이트 빛줄기
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const baseX = 55 + i * 125;
      const sway = Math.sin(timeSec * (0.7 + i * 0.25) + i * 2.1) * 0.32;
      ctx.save();
      ctx.translate(baseX, CFG.height + 20);
      ctx.rotate(sway);
      const beamG = ctx.createLinearGradient(0, 0, 0, -CFG.height * 0.92);
      beamG.addColorStop(0, "rgba(254, 240, 138, 0.16)");
      beamG.addColorStop(0.6, "rgba(254, 215, 170, 0.06)");
      beamG.addColorStop(1, "rgba(254, 215, 170, 0)");
      ctx.fillStyle = beamG;
      ctx.beginPath();
      ctx.moveTo(-12, 0);
      ctx.lineTo(12, 0);
      ctx.lineTo(44, -CFG.height * 0.95);
      ctx.lineTo(-44, -CFG.height * 0.95);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // 4) 하층 붉게 물든 운해 1겹 (느린 원경)
    const cloudBand1 = 140;
    const off1 = (scrollY * 1.15) % cloudBand1;
    for (let row = -1; row < 7; row++) {
      const y = row * cloudBand1 + off1;
      for (let col = 0; col < 5; col++) {
        const cx = ((col * 92 + (row % 2) * 44) % (CFG.width + 60)) - 30;
        const r = 46 + ((col + row) % 3) * 14;
        const cg = ctx.createRadialGradient(cx, y - 6, r * 0.1, cx, y, r);
        cg.addColorStop(0, "rgba(251, 146, 60, 0.26)");
        cg.addColorStop(0.55, "rgba(153, 27, 56, 0.22)");
        cg.addColorStop(1, "rgba(76, 21, 61, 0)");
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(cx, y, r, 0, TWO_PI);
        ctx.fill();
      }
    }

    // 5) 하층 붉게 물든 운해 2겹 (빠른 근경)
    const cloudBand2 = 110;
    const off2 = (scrollY * 2.1) % cloudBand2;
    for (let row = -1; row < 8; row++) {
      const y = row * cloudBand2 + off2;
      for (let col = 0; col < 4; col++) {
        const cx = ((col * 108 + (row % 2) * 52) % (CFG.width + 80)) - 40;
        const r = 38 + ((col * 2 + row) % 3) * 12;
        const cg = ctx.createRadialGradient(cx, y - 5, r * 0.1, cx, y, r);
        cg.addColorStop(0, "rgba(254, 215, 170, 0.28)");
        cg.addColorStop(0.5, "rgba(234, 88, 12, 0.2)");
        cg.addColorStop(1, "rgba(154, 52, 18, 0)");
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(cx, y, r, 0, TWO_PI);
        ctx.fill();
      }
    }

    // 6) 고속 비행 기류선 (스피드감 연출)
    ctx.save();
    ctx.lineCap = "round";
    for (let i = 0; i < 10; i++) {
      const lx = (i * 41 + 19) % CFG.width;
      const ly = ((i * 97 + timeSec * (340 + (i % 3) * 85)) % (CFG.height + 120)) - 60;
      const len = 28 + (i % 4) * 14;
      ctx.strokeStyle = "rgba(255, 237, 213, 0.16)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(lx, ly + len);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawSeaAndIslands(scrollY, stageDef, timeSec) {
    // 1) 깊이감 있는 해수면 그라데이션 (캐싱)
    const seaGrad = getBgGrad("sea_water", () => {
      const g = ctx.createLinearGradient(0, 0, 0, CFG.height);
      g.addColorStop(0, "#07253e");
      g.addColorStop(0.5, "#0b3556");
      g.addColorStop(1, "#092a46");
      return g;
    });
    ctx.fillStyle = seaGrad;
    ctx.fillRect(0, 0, CFG.width, CFG.height);

    // 2) 해저 수심 음영 대역 (LITE 모드에서는 간소화)
    if (qualityMode !== "lite") {
      const bandSpacing = 128;
      const deepOffset = (scrollY * 0.42) % bandSpacing;
      ctx.fillStyle = "rgba(4, 20, 36, 0.22)";
      for (let y = -bandSpacing; y < CFG.height + bandSpacing; y += bandSpacing) {
        ctx.fillRect(0, y + deepOffset, CFG.width, 52);
      }
    }

    // 3) 반짝이는 파도 하이라이트 (LITE 모드에서는 반사광 간소화)
    const waveStep = qualityMode === "lite" ? 72 : 44;
    const waveOff = scrollY % waveStep;
    const waveCols = qualityMode === "lite" ? 3 : 6;
    ctx.lineCap = "round";
    for (let row = -1; row < Math.ceil(CFG.height / waveStep) + 1; row++) {
      const y = row * waveStep + waveOff;
      for (let col = 0; col < waveCols; col++) {
        const seed = row * 7 + col * 13;
        const wx = ((col * (qualityMode === "lite" ? 120 : 68) + (row % 2) * 34 + Math.sin(timeSec * 1.4 + seed) * 7) % (CFG.width + 40)) - 20;
        const sparkle = 0.08 + 0.12 * (0.5 + 0.5 * Math.sin(timeSec * 3.1 + seed));
        ctx.strokeStyle = `rgba(186, 230, 253, ${sparkle.toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(wx - 9, y);
        ctx.quadraticCurveTo(wx, y - 2.4, wx + 9, y);
        ctx.stroke();

        if (qualityMode !== "lite" && (col + row) % 3 === 0) {
          ctx.fillStyle = `rgba(224, 242, 254, ${(sparkle * 1.35).toFixed(3)})`;
          ctx.fillRect(wx - 2, y + 5, 5, 1.2);
        }
      }
    }

    // 4) 산호초 섬 (절벽 음영 + 모래사장 + 밀림 + 군사 기지 활주로/관제탑)
    const loopLen = 3600;
    const islands = stageDef.islands || [];
    for (let i = 0; i < islands.length; i++) {
      const isl = islands[i];
      const rel = (scrollY - isl.triggerY) % loopLen;
      const y = rel < -260 ? rel + loopLen : rel;
      if (y < -isl.ry - 45 || y > CFG.height + isl.ry + 45) continue;
      drawDetailedIsland(isl.x, y, isl.rx, isl.ry, i, timeSec);
    }
  }

  function traceOrganicBlob(c, cx, cy, rx, ry, seed) {
    const pts = 18;
    c.beginPath();
    for (let i = 0; i <= pts; i++) {
      const a = (i / pts) * TWO_PI;
      const wobble =
        1 +
        0.09 * Math.sin(a * 3 + seed) +
        0.05 * Math.cos(a * 5 - seed * 1.3);
      const px = cx + Math.cos(a) * rx * wobble;
      const py = cy + Math.sin(a) * ry * wobble;
      if (i === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    }
    c.closePath();
  }

  function drawDetailedIsland(cx, cy, rx, ry, idx, timeSec) {
    const seed = idx * 2.17 + 0.8;

    // 1) 얕은 산호초 청록색 수역
    ctx.save();
    traceOrganicBlob(ctx, cx, cy, rx + 18, ry + 18, seed);
    const reefGrad = ctx.createRadialGradient(cx, cy, Math.min(rx, ry) * 0.4, cx, cy, Math.max(rx, ry) + 20);
    reefGrad.addColorStop(0, "rgba(20, 184, 166, 0.36)");
    reefGrad.addColorStop(0.65, "rgba(14, 116, 144, 0.25)");
    reefGrad.addColorStop(1, "rgba(14, 116, 144, 0)");
    ctx.fillStyle = reefGrad;
    ctx.fill();

    // 2) 해안선 하얀 파도 거품 (살짝 출렁임)
    const foamPulse = Math.sin(timeSec * 2.6 + idx) * 2.2;
    traceOrganicBlob(ctx, cx, cy, rx + 5 + foamPulse, ry + 5 + foamPulse, seed);
    ctx.strokeStyle = "rgba(224, 242, 254, 0.48)";
    ctx.lineWidth = 2.6;
    ctx.stroke();

    // 3) 모래사장
    traceOrganicBlob(ctx, cx, cy, rx, ry, seed);
    const sandGrad = ctx.createLinearGradient(cx - rx, cy - ry, cx + rx, cy + ry);
    sandGrad.addColorStop(0, "#e5cf99");
    sandGrad.addColorStop(0.6, "#c2a266");
    sandGrad.addColorStop(1, "#9a7c45");
    ctx.fillStyle = sandGrad;
    ctx.fill();

    // 4) 절벽 음영 (우하단 드롭 섀도우)
    traceOrganicBlob(ctx, cx + 4, cy + 5, rx * 0.82, ry * 0.82, seed + 0.4);
    ctx.fillStyle = "rgba(15, 23, 42, 0.38)";
    ctx.fill();

    // 5) 내륙 암반 + 초원
    traceOrganicBlob(ctx, cx - 1, cy - 1, rx * 0.8, ry * 0.8, seed + 0.4);
    const landGrad = ctx.createLinearGradient(cx - rx * 0.7, cy - ry * 0.7, cx + rx * 0.7, cy + ry * 0.7);
    landGrad.addColorStop(0, "#4d8b46");
    landGrad.addColorStop(0.55, "#2f6b3c");
    landGrad.addColorStop(1, "#1c4527");
    ctx.fillStyle = landGrad;
    ctx.fill();

    // 6) 고지대 절벽 테두리
    traceOrganicBlob(ctx, cx - rx * 0.1, cy - ry * 0.1, rx * 0.48, ry * 0.48, seed + 1.1);
    ctx.fillStyle = "#225431";
    ctx.fill();

    // 7) 밀림 나무 덩어리 클러스터
    const trees = 9;
    for (let t = 0; t < trees; t++) {
      const a = (t / trees) * TWO_PI + seed;
      const dist = 0.25 + ((t * 37) % 10) * 0.04;
      const tx = cx + Math.cos(a) * rx * dist;
      const ty = cy + Math.sin(a) * ry * dist;
      const tr = 6 + (t % 3) * 3.5;

      ctx.fillStyle = "rgba(10, 26, 16, 0.45)";
      ctx.beginPath();
      ctx.arc(tx + 2, ty + 2.5, tr, 0, TWO_PI);
      ctx.fill();

      ctx.fillStyle = t % 2 === 0 ? "#2d6a38" : "#3b7e41";
      ctx.beginPath();
      ctx.arc(tx, ty, tr, 0, TWO_PI);
      ctx.fill();

      ctx.fillStyle = "rgba(134, 239, 172, 0.22)";
      ctx.beginPath();
      ctx.arc(tx - tr * 0.25, ty - tr * 0.25, tr * 0.45, 0, TWO_PI);
      ctx.fill();
    }

    // 8) 군사 기지 디테일 (활주로 + 관제탑 + 격납고) - 큰 섬에 배치
    if (rx >= 60) {
      const rw = 16;
      const rh = Math.min(ry * 0.95, 76);
      const rxPos = cx + (idx % 2 === 0 ? 10 : -18);
      const ryPos = cy - rh * 0.45;

      // 활주로 아스팔트
      ctx.fillStyle = "#334155";
      ctx.fillRect(rxPos, ryPos, rw, rh);
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 1;
      ctx.strokeRect(rxPos, ryPos, rw, rh);

      // 중앙 흰색 파선
      ctx.fillStyle = "rgba(248, 250, 252, 0.72)";
      for (let sy = ryPos + 6; sy < ryPos + rh - 8; sy += 10) {
        ctx.fillRect(rxPos + rw * 0.5 - 1, sy, 2, 5);
      }

      // 작은 격납고 & 관제탑
      const bx = rxPos + (idx % 2 === 0 ? -16 : rw + 4);
      const by = ryPos + 14;
      ctx.fillStyle = "rgba(2, 6, 23, 0.42)";
      ctx.fillRect(bx + 2, by + 2, 12, 16);
      ctx.fillStyle = "#64748b";
      ctx.fillRect(bx, by, 12, 16);
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(bx + 1, by + 1, 10, 4);

      // 관제탑
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(bx + 2, by + 22, 8, 8);
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(bx + 3.5, by + 23.5, 5, 5);
    }

    ctx.restore();
  }

  function drawOrganicCloudSprite(c, x, y, size, alpha, idx, isShadow) {
    const col = idx % 2;
    const row = Math.floor(idx / 2) % 2;
    const cell = getSpriteCell("clouds_organic", col, row);
    if (!cell) return false;
    drawTrimmedCell(c, cell, x, y, size, size, {
      alpha,
      shadowOnly: isShadow,
      shadowAlpha: isShadow ? alpha : undefined,
    });
    return true;
  }

  function updateAndDrawLowerClouds(dt) {
    if (qualityMode === "lite") return;
    for (let i = 0; i < lowerClouds.length; i++) {
      const c = lowerClouds[i];
      c.y += c.speed * dt;
      if (c.y > CFG.height + 130) {
        c.y = -130;
        c.x = (c.x + 127) % CFG.width;
      }
      const sz = c.r * 3.8;
      drawOrganicCloudSprite(ctx, c.x + 18, c.y + 22, sz, 0.14, i, true);
      drawOrganicCloudSprite(ctx, c.x, c.y, sz * 0.96, 0.24, i, false);
    }
  }

  function updateAndDrawUpperClouds(dt) {
    const step = qualityMode === "lite" ? 2 : 1;
    for (let i = 0; i < upperClouds.length; i += step) {
      const c = upperClouds[i];
      c.y += c.speed * dt;
      if (c.y > CFG.height + 150) {
        c.y = -150;
        c.x = (c.x + 113) % CFG.width;
      }
      const sz = c.r * 4.2;
      drawOrganicCloudSprite(ctx, c.x, c.y, sz, 0.34, i + 1, false);
    }
  }

  // ==================== 2. 함선 하얀 V자 항적(포말) ====================

  function drawShipWake(x, y, width, length, timeSec, alpha = 0.45) {
    ctx.save();
    const sway = Math.sin(timeSec * 8 + x * 0.1) * 2.5;
    const g = ctx.createLinearGradient(x, y, x, y - length);
    g.addColorStop(0, `rgba(224, 242, 254, ${alpha})`);
    g.addColorStop(0.45, `rgba(186, 230, 253, ${alpha * 0.55})`);
    g.addColorStop(1, "rgba(186, 230, 253, 0)");

    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x - width * 0.35, y);
    ctx.lineTo(x + width * 0.35, y);
    ctx.lineTo(x + width * 1.25 + sway, y - length);
    ctx.lineTo(x - width * 1.25 + sway, y - length);
    ctx.closePath();
    ctx.fill();

    // V자 좌우 포말선
    ctx.strokeStyle = `rgba(240, 249, 255, ${alpha * 1.1})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x - width * 0.38, y + 2);
    ctx.lineTo(x - width * 1.15 + sway, y - length * 0.85);
    ctx.moveTo(x + width * 0.38, y + 2);
    ctx.lineTo(x + width * 1.15 + sway, y - length * 0.85);
    ctx.stroke();
    ctx.restore();
  }

  // ==================== 3. 32비트급 아군 전투기 3종 & 윙맨 ====================

  function drawPlayerAircraft(c, shipId, x, y, opts = {}) {
    const {
      bank = 0,
      propPhase = 0,
      timeSec = 0,
      shadow = false,
      boost = 1,
      scale = 1,
      skinId = "default",
      power = 1,
      armoredMode = false,
    } = opts;

    const skinDef =
      !shadow && skinId && skinId !== "default" && GAME_DATA.SHIP_SKINS
        ? GAME_DATA.SHIP_SKINS.find((sk) => sk.id === skinId)
        : null;

    const extImg = getExternalImage(shipId);
    if (!shadow && extImg) {
      c.save();
      c.imageSmoothingEnabled = false;
      if (skinDef && skinDef.filter && skinDef.filter !== "none") c.filter = skinDef.filter;
      c.translate(x, y);
      c.rotate(bank * 0.14);
      c.scale((1 - Math.abs(bank) * 0.2) * scale, scale);
      c.drawImage(extImg, -extImg.width * 0.5, -extImg.height * 0.5);
      c.restore();
      return;
    }

    // 32비트 도트 스프라이트 기체 (3열×1행: [0] 정면, [1] 좌측 뱅킹, [1] 좌우반전 우측 뱅킹)
    const sheetKey = `player_${shipId}`;
    const isBanking = Math.abs(bank) >= 0.22;
    const playerCell = getSpriteCell(sheetKey, isBanking ? 1 : 0, 0);
    if (playerCell) {
      const effScale = armoredMode ? scale * 1.38 : scale;
      const baseSize = shipId === "fortress" ? 48 : shipId === "valkyrie" ? 46 : 44;
      const drawSize = baseSize * effScale;
      const flipX = isBanking && bank > 0;
      const rot = isBanking ? bank * 0.05 : bank * 0.08;

      // 실제 기체 실루엣 그림자 투영 (스트라이커즈식 선명한 고도 그림자)
      if (shadow) {
        drawTrimmedCell(c, playerCell, x, y, drawSize * 0.9, drawSize * 0.9, {
          flipX,
          rotate: rot,
          shadowOnly: true,
          shadowAlpha: 0.62,
        });
        return;
      }

      // LV.4 오라 & LV.5(MAX OVERDRIVE) 이중 회전 오라
      if (power >= 4) {
        const isLv5 = power >= 5;
        const auraAlpha = (isLv5 ? 0.42 : 0.28) + Math.sin(timeSec * (isLv5 ? 18 : 14)) * 0.14;
        const accentAura =
          shipId === "spit"
            ? `rgba(56, 189, 248, ${auraAlpha.toFixed(2)})`
            : shipId === "valkyrie"
            ? `rgba(232, 121, 249, ${auraAlpha.toFixed(2)})`
            : shipId === "fortress"
            ? `rgba(249, 115, 22, ${auraAlpha.toFixed(2)})`
            : shipId === "tempest"
            ? `rgba(16, 185, 129, ${auraAlpha.toFixed(2)})`
            : shipId === "crimson"
            ? `rgba(244, 63, 94, ${auraAlpha.toFixed(2)})`
            : `rgba(250, 204, 21, ${auraAlpha.toFixed(2)})`;
        c.save();
        c.translate(x, y);
        c.strokeStyle = accentAura;
        c.lineWidth = isLv5 ? 2.2 : 1.6;
        c.beginPath();
        c.ellipse(0, 0, 24 * effScale, 21 * effScale, 0, 0, TWO_PI);
        c.stroke();
        if (isLv5) {
          c.rotate(timeSec * 3.2);
          c.strokeStyle = `rgba(254, 240, 138, ${(auraAlpha + 0.16).toFixed(2)})`;
          c.lineWidth = 1.8;
          c.setLineDash([8, 6]);
          c.beginPath();
          c.arc(0, 0, 28 * effScale, 0, TWO_PI);
          c.stroke();
          c.setLineDash([]);
        }
        c.restore();
      }

      // 포트리스-B 아머드 모드 오라
      if (armoredMode) {
        c.save();
        c.translate(x, y);
        c.fillStyle = "rgba(249, 115, 22, 0.24)";
        c.strokeStyle = "#f97316";
        c.lineWidth = 1.8;
        c.beginPath();
        c.arc(0, 0, 28 * scale, 0, TWO_PI);
        c.fill();
        c.stroke();
        c.restore();
      }

      // v5.0 스프라이트 뒤쪽 엔진 노즐 프로시저럴 애프터버너 합성
      const pwrBoost = boost * (power >= 5 ? 1.55 : power >= 4 ? 1.32 : power >= 2 ? 1.16 : 1.0);
      c.save();
      c.translate(x, y);
      c.rotate(rot);
      c.scale(effScale, effScale);
      if (shipId === "falcon") {
        drawAfterburner(c, -8.5, 13.5, 10, 4.0, timeSec, pwrBoost);
        drawAfterburner(c, 8.5, 13.5, 10, 4.0, timeSec, pwrBoost);
      } else if (shipId === "spit") {
        drawAfterburner(c, 0, 15.5, 13, 4.8, timeSec, pwrBoost);
      } else if (shipId === "fortress") {
        drawAfterburner(c, -10, 14.5, 11, 4.4, timeSec, pwrBoost);
        drawAfterburner(c, 10, 14.5, 11, 4.4, timeSec, pwrBoost);
      } else if (shipId === "tempest") {
        const fl = 0.85 + Math.sin(timeSec * 68) * 0.15;
        [-4.8, 4.8].forEach((ox) => {
          const h = 14.5 * fl * pwrBoost;
          c.fillStyle = "rgba(16, 185, 129, 0.54)";
          c.beginPath();
          c.moveTo(ox - 3.4, 14);
          c.lineTo(ox + 3.4, 14);
          c.lineTo(ox, 14 + h * 1.18);
          c.closePath();
          c.fill();
          c.fillStyle = "#ecfdf5";
          c.beginPath();
          c.moveTo(ox - 1.6, 14);
          c.lineTo(ox + 1.6, 14);
          c.lineTo(ox, 14 + h * 0.68);
          c.closePath();
          c.fill();
        });
      } else if (shipId === "crimson") {
        const fl = 0.85 + Math.sin(timeSec * 72) * 0.15;
        [-4.2, 4.2].forEach((ox) => {
          const h = 15.5 * fl * pwrBoost;
          c.fillStyle = "rgba(244, 63, 94, 0.62)";
          c.beginPath();
          c.moveTo(ox - 3.8, 15);
          c.lineTo(ox + 3.8, 15);
          c.lineTo(ox, 15 + h * 1.2);
          c.closePath();
          c.fill();
          c.fillStyle = "#fef08a";
          c.beginPath();
          c.moveTo(ox - 1.8, 15);
          c.lineTo(ox + 1.8, 15);
          c.lineTo(ox, 15 + h * 0.72);
          c.closePath();
          c.fill();
        });
      } else if (shipId === "valkyrie") {
        const fl = 0.85 + Math.sin(timeSec * 70) * 0.15;
        [-5.5, 5.5].forEach((ox) => {
          const h = 14 * fl * pwrBoost;
          c.fillStyle = "rgba(192, 132, 252, 0.48)";
          c.beginPath();
          c.moveTo(ox - 3.6, 13);
          c.lineTo(ox + 3.6, 13);
          c.lineTo(ox, 13 + h * 1.15);
          c.closePath();
          c.fill();
          c.fillStyle = "#e0f2fe";
          c.beginPath();
          c.moveTo(ox - 1.8, 13);
          c.lineTo(ox + 1.8, 13);
          c.lineTo(ox, 13 + h * 0.68);
          c.closePath();
          c.fill();
        });
      }
      c.restore();

      drawTrimmedCell(c, playerCell, x, y, drawSize, drawSize, {
        flipX,
        rotate: rot,
        filter: skinDef && skinDef.filter ? skinDef.filter : null,
      });

      // 프로펠러 기체 고속 회전 블러 합성 (32비트 아케이드 생동감)
      if (!isBanking && (shipId === "falcon" || shipId === "spit" || shipId === "fortress")) {
        c.save();
        c.translate(x, y);
        c.rotate(rot);
        c.scale(effScale, effScale);
        if (shipId === "falcon") {
          drawPropBlur(c, -8.5, -14.5, 10, propPhase);
          drawPropBlur(c, 8.5, -14.5, 10, propPhase + 1.2);
        } else if (shipId === "spit") {
          drawPropBlur(c, 0, -17.5, 12, propPhase);
        } else if (shipId === "fortress") {
          drawPropBlur(c, -10, -15.5, 10, propPhase);
          drawPropBlur(c, 10, -15.5, 10, propPhase + 1.1);
        }
        c.restore();
      }
      return;
    }

    c.save();
    if (skinDef && skinDef.filter && skinDef.filter !== "none") {
      c.filter = skinDef.filter;
    }
    c.translate(x, y);
    const bankScaleX = 1 - Math.abs(bank) * 0.22;
    c.rotate(bank * 0.14);
    const effScale = armoredMode ? scale * 1.48 : scale;
    c.scale(bankScaleX * effScale, effScale);

    if (shadow) {
      c.globalAlpha = 0.32;
      c.fillStyle = "#020617";
      drawPlayerSilhouette(c, shipId);
      c.restore();
      return;
    }

    // LV.4(MAX): 은은한 MAX 오라 라인 표시
    if (power >= 4) {
      const auraAlpha = 0.28 + Math.sin(timeSec * 14) * 0.12;
      c.save();
      c.strokeStyle =
        shipId === "spit"
          ? `rgba(56, 189, 248, ${auraAlpha.toFixed(2)})`
          : shipId === "valkyrie"
          ? `rgba(232, 121, 249, ${auraAlpha.toFixed(2)})`
          : shipId === "fortress"
          ? `rgba(249, 115, 22, ${auraAlpha.toFixed(2)})`
          : `rgba(250, 204, 21, ${auraAlpha.toFixed(2)})`;
      c.lineWidth = 1.6;
      c.beginPath();
      c.ellipse(0, 0, 24, 21, 0, 0, TWO_PI);
      c.stroke();
      c.restore();
    }

    // 배기 화염 (LV.2 이상 강화)
    const pwrBoost = boost * (power >= 4 ? 1.32 : power >= 2 ? 1.16 : 1.0);
    if (shipId === "falcon") {
      drawAfterburner(c, -9.5, 11, 10, 4.2, timeSec, pwrBoost);
      drawAfterburner(c, 9.5, 11, 10, 4.2, timeSec, pwrBoost);
    } else if (shipId === "spit") {
      drawAfterburner(c, 0, 14, 13, 5.2, timeSec, pwrBoost);
    } else if (shipId === "valkyrie") {
      const fl = 0.85 + Math.sin(timeSec * 70) * 0.15;
      [-5.5, 5.5].forEach((ox) => {
        const h = 15 * fl * pwrBoost;
        const g = c.createLinearGradient(ox, 12, ox, 12 + h);
        g.addColorStop(0, "#ffffff");
        g.addColorStop(0.3, "#38bdf8");
        g.addColorStop(0.7, "#a855f7");
        g.addColorStop(1, "rgba(168, 85, 247, 0)");
        c.fillStyle = g;
        c.beginPath();
        c.moveTo(ox - 2.6, 12);
        c.lineTo(ox + 2.6, 12);
        c.lineTo(ox, 12 + h);
        c.closePath();
        c.fill();
      });
    } else {
      drawAfterburner(c, -10.5, 10, 9, 4.5, timeSec, pwrBoost);
      drawAfterburner(c, 10.5, 10, 9, 4.5, timeSec, pwrBoost);
      drawAfterburner(c, 0, 15, 11, 5, timeSec, pwrBoost);
    }

    if (shipId === "falcon") {
      drawFalconDetailed(c, bank, propPhase);
    } else if (shipId === "spit") {
      drawSpitDetailed(c, bank, propPhase);
    } else if (shipId === "valkyrie") {
      drawValkyrieDetailed(c, bank, timeSec);
    } else {
      drawFortressDetailed(c, bank, propPhase);
    }

    // LV.3+ 기체 날개/장갑 추가 파츠 (하드포인트 / 에너지 핀 / 중장갑 날개)
    if (power >= 3) {
      c.save();
      if (shipId === "falcon") {
        // 양 날개 주황 철갑 미사일 포드
        [-15, 15].forEach((px) => {
          c.fillStyle = "#f97316";
          c.fillRect(px - 2.2, -5.5, 4.4, 8);
          c.fillStyle = "#fef08a";
          c.fillRect(px - 1, -6.5, 2, 2.5);
        });
      } else if (shipId === "spit") {
        // 시안 전격 에너지 핀
        c.strokeStyle = "#7dd3fc";
        c.lineWidth = 1.8;
        c.beginPath();
        c.moveTo(-19, -2);
        c.lineTo(-14, -9);
        c.moveTo(19, -2);
        c.lineTo(14, -9);
        c.stroke();
      } else if (shipId === "fortress") {
        // 중장갑 날개 전개 장갑판
        c.fillStyle = "#4d7c0f";
        c.strokeStyle = "#facc15";
        c.lineWidth = 1;
        c.fillRect(-25, -3, 5, 9);
        c.strokeRect(-25, -3, 5, 9);
        c.fillRect(20, -3, 5, 9);
        c.strokeRect(20, -3, 5, 9);
      } else if (shipId === "valkyrie") {
        // 네온 시안-마젠타 에너지 블레이드 핀
        c.strokeStyle = "#38bdf8";
        c.lineWidth = 1.6;
        c.beginPath();
        c.moveTo(-21, -7);
        c.lineTo(-14, -14);
        c.moveTo(21, -7);
        c.lineTo(14, -14);
        c.stroke();
      }
      c.restore();
    }

    // 포트리스-B 아머드 모드 변신 장갑 (2.5초 필살기)
    if (armoredMode) {
      c.save();
      c.fillStyle = "rgba(249, 115, 22, 0.25)";
      c.beginPath();
      c.arc(0, 0, 26, 0, TWO_PI);
      c.fill();
      // 거대 어깨 대구경 포대 & 메카 장갑
      c.fillStyle = "#334155";
      c.strokeStyle = "#f97316";
      c.lineWidth = 1.5;
      c.fillRect(-24, -10, 8, 16);
      c.strokeRect(-24, -10, 8, 16);
      c.fillRect(16, -10, 8, 16);
      c.strokeRect(16, -10, 8, 16);
      c.fillStyle = "#fef08a";
      c.fillRect(-21.5, -16, 3, 7);
      c.fillRect(18.5, -16, 3, 7);
      c.restore();
    }

    c.restore();
  }

  function drawValkyrieDetailed(c, bank, timeSec) {
    // 전진익 스텔스 실험 제트기
    c.save();
    // 주익 (전진익 실루엣)
    c.beginPath();
    c.moveTo(0, -18);
    c.lineTo(5, -6);
    c.lineTo(19, -8);
    c.lineTo(20, -1);
    c.lineTo(10, 7);
    c.lineTo(13, 14);
    c.lineTo(6, 14);
    c.lineTo(3, 10);
    c.lineTo(-3, 10);
    c.lineTo(-6, 14);
    c.lineTo(-13, 14);
    c.lineTo(-10, 7);
    c.lineTo(-20, -1);
    c.lineTo(-19, -8);
    c.lineTo(-5, -6);
    c.closePath();
    c.fillStyle = drawMetalGrad(c, -20, -18, 20, 14, "#312e81", "#6366f1", "#1e1b4b");
    c.fill();
    c.lineWidth = 1.2;
    c.strokeStyle = "#0f172a";
    c.stroke();

    // 중앙 스텔스 동체
    c.beginPath();
    c.moveTo(0, -20);
    c.lineTo(5.5, -5);
    c.lineTo(6.5, 11);
    c.lineTo(0, 14);
    c.lineTo(-6.5, 11);
    c.lineTo(-5.5, -5);
    c.closePath();
    c.fillStyle = drawMetalGrad(c, -6, -20, 6, 14, "#e2e8f0", "#94a3b8", "#334155");
    c.fill();
    c.stroke();

    // 플라즈마 날개 네온 스트라이프
    const pulse = 0.65 + Math.sin(timeSec * 12) * 0.35;
    c.strokeStyle = `rgba(192, 132, 252, ${pulse})`;
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(-17, -4);
    c.lineTo(-6, 2);
    c.moveTo(17, -4);
    c.lineTo(6, 2);
    c.stroke();

    // 에너지 캐노피
    drawCockpitGlass(c, bank * 1.1, -6, 2.8, 5.6, "#c084fc");
    c.restore();
  }

  function drawPlayerSilhouette(c, shipId) {
    c.beginPath();
    if (shipId === "falcon") {
      c.moveTo(0, -17);
      c.lineTo(5, -6);
      c.lineTo(19, -2);
      c.lineTo(19, 5);
      c.lineTo(11, 6);
      c.lineTo(11, 15);
      c.lineTo(-11, 15);
      c.lineTo(-11, 6);
      c.lineTo(-19, 5);
      c.lineTo(-19, -2);
      c.lineTo(-5, -6);
    } else if (shipId === "valkyrie") {
      c.moveTo(0, -20);
      c.lineTo(5, -6);
      c.lineTo(20, -8);
      c.lineTo(19, 0);
      c.lineTo(12, 14);
      c.lineTo(-12, 14);
      c.lineTo(-19, 0);
      c.lineTo(-20, -8);
      c.lineTo(-5, -6);
    } else if (shipId === "tempest") {
      c.moveTo(0, -19);
      c.lineTo(5, -6);
      c.lineTo(20, -11);
      c.lineTo(18, -3);
      c.lineTo(8, 7);
      c.lineTo(11, 16);
      c.lineTo(-11, 16);
      c.lineTo(-8, 7);
      c.lineTo(-18, -3);
      c.lineTo(-20, -11);
      c.lineTo(-5, -6);
    } else if (shipId === "crimson") {
      c.moveTo(0, -20);
      c.lineTo(7, -8);
      c.lineTo(21, 5);
      c.lineTo(19, 12);
      c.lineTo(7, 11);
      c.lineTo(6, 17);
      c.lineTo(-6, 17);
      c.lineTo(-7, 11);
      c.lineTo(-19, 12);
      c.lineTo(-21, 5);
      c.lineTo(-7, -8);
    } else if (shipId === "spit") {
      c.moveTo(0, -19);
      c.lineTo(4, -7);
      c.lineTo(18, 0);
      c.lineTo(17, 6);
      c.lineTo(5, 6);
      c.lineTo(9, 15);
      c.lineTo(-9, 15);
      c.lineTo(-5, 6);
      c.lineTo(-17, 6);
      c.lineTo(-18, 0);
      c.lineTo(-4, -7);
    } else {
      c.moveTo(0, -17);
      c.lineTo(6, -8);
      c.lineTo(22, -4);
      c.lineTo(21, 5);
      c.lineTo(8, 7);
      c.lineTo(11, 16);
      c.lineTo(-11, 16);
      c.lineTo(-8, 7);
      c.lineTo(-21, 5);
      c.lineTo(-22, -4);
      c.lineTo(-6, -8);
    }
    c.closePath();
    c.fill();
  }

  // 팔콘-P (쌍동 동체 P-38 스타일 실버/골드 전투기)
  function drawFalconDetailed(c, bank, propPhase) {
    const shadeL = bank < 0 ? 0.22 : 0;
    const shadeR = bank > 0 ? 0.22 : 0;

    // 주익
    c.beginPath();
    c.moveTo(-19, -1);
    c.lineTo(-5, -6);
    c.lineTo(5, -6);
    c.lineTo(19, -1);
    c.lineTo(18, 5);
    c.lineTo(-18, 5);
    c.closePath();
    c.fillStyle = drawMetalGrad(c, -19, 0, 19, 0, "#94a3b8", "#f1f5f9", "#64748b");
    c.fill();
    c.lineWidth = 1.2;
    c.strokeStyle = "#0f172a";
    c.stroke();

    // 뱅킹 음영 변화
    if (shadeL > 0) {
      c.fillStyle = `rgba(15,23,42,${shadeL})`;
      c.fillRect(-19, -5, 19, 10);
    }
    if (shadeR > 0) {
      c.fillStyle = `rgba(15,23,42,${shadeR})`;
      c.fillRect(0, -5, 19, 10);
    }

    // 날개 노란 식별 띠 + 패널 라인
    c.fillStyle = "#f59e0b";
    c.fillRect(-16, -1.5, 3.5, 6);
    c.fillRect(12.5, -1.5, 3.5, 6);
    c.strokeStyle = "rgba(15, 23, 42, 0.45)";
    c.lineWidth = 0.8;
    c.beginPath();
    c.moveTo(-18, 2);
    c.lineTo(18, 2);
    c.stroke();

    // 수평 미익 (쌍동 붐 연결)
    c.fillStyle = drawMetalGrad(c, -11, 11, 11, 15, "#64748b", "#cbd5e1", "#475569");
    c.fillRect(-11, 11, 22, 4);
    c.strokeStyle = "#0f172a";
    c.lineWidth = 1;
    c.strokeRect(-11, 11, 22, 4);

    // 좌우 쌍동 붐
    [-9.5, 9.5].forEach((bx) => {
      c.fillStyle = drawMetalGrad(c, bx - 3, -11, bx + 3, 14, "#64748b", "#e2e8f0", "#475569");
      c.beginPath();
      c.roundRect(bx - 2.6, -12, 5.2, 27, 2.2);
      c.fill();
      c.strokeStyle = "#0f172a";
      c.lineWidth = 1.1;
      c.stroke();
      // 엔진 카울링 노란 포인트
      c.fillStyle = "#facc15";
      c.fillRect(bx - 2.2, -10, 4.4, 2.2);
    });

    // 중앙 동체 포드
    c.beginPath();
    c.moveTo(0, -17);
    c.quadraticCurveTo(4.2, -11, 3.8, 3);
    c.lineTo(0, 7);
    c.lineTo(-3.8, 3);
    c.quadraticCurveTo(-4.2, -11, 0, -17);
    c.closePath();
    c.fillStyle = drawMetalGrad(c, -4, -14, 4, 6, "#94a3b8", "#f8fafc", "#475569");
    c.fill();
    c.strokeStyle = "#0f172a";
    c.lineWidth = 1.2;
    c.stroke();

    // 유리 콕핏
    drawCockpitGlass(c, 0, -6.5, 2.4, 4.8, "#38bdf8");

    // 쌍발 프로펠러 블러
    drawPropBlur(c, -9.5, -13.5, 10, propPhase);
    drawPropBlur(c, 9.5, -13.5, 10, propPhase + 1.5);
  }

  // 스핏-Z (고속 요격형 네이비 블루 + 화이트 스트라이프)
  function drawSpitDetailed(c, bank, propPhase) {
    // 주익 (타원형 고속익)
    c.beginPath();
    c.moveTo(-18.5, 1);
    c.quadraticCurveTo(-14, -5.5, -3.5, -6);
    c.lineTo(3.5, -6);
    c.quadraticCurveTo(14, -5.5, 18.5, 1);
    c.quadraticCurveTo(15, 6.5, 3, 5.5);
    c.lineTo(-3, 5.5);
    c.quadraticCurveTo(-15, 6.5, -18.5, 1);
    c.closePath();
    c.fillStyle = drawMetalGrad(c, -18, 0, 18, 0, "#1d4ed8", "#3b82f6", "#1e3a8a");
    c.fill();
    c.lineWidth = 1.2;
    c.strokeStyle = "#0f172a";
    c.stroke();

    // 뱅킹 음영
    if (bank !== 0) {
      c.fillStyle = `rgba(2,6,23,${Math.abs(bank) * 0.26})`;
      c.fillRect(bank < 0 ? -19 : 0, -6, 19, 13);
    }

    // 침공 스트라이프 (흰색/하늘색)
    c.fillStyle = "#e0f2fe";
    c.fillRect(-11.5, -3.5, 2.5, 8.5);
    c.fillRect(9, -3.5, 2.5, 8.5);

    // 미익
    c.beginPath();
    c.moveTo(-8.5, 11.5);
    c.lineTo(8.5, 11.5);
    c.lineTo(6.5, 15.5);
    c.lineTo(-6.5, 15.5);
    c.closePath();
    c.fillStyle = "#2563eb";
    c.fill();
    c.strokeStyle = "#0f172a";
    c.lineWidth = 1;
    c.stroke();

    // 날렵한 중앙 동체
    c.beginPath();
    c.moveTo(0, -18.5);
    c.quadraticCurveTo(4.2, -10, 3.6, 4);
    c.lineTo(1.8, 15.5);
    c.lineTo(-1.8, 15.5);
    c.lineTo(-3.6, 4);
    c.quadraticCurveTo(-4.2, -10, 0, -18.5);
    c.closePath();
    c.fillStyle = drawMetalGrad(c, -4, -18, 4, 15, "#1e40af", "#60a5fa", "#1e3a8a");
    c.fill();
    c.strokeStyle = "#0f172a";
    c.lineWidth = 1.2;
    c.stroke();

    // 기수 오렌지 노즈콘
    c.fillStyle = "#f97316";
    c.beginPath();
    c.moveTo(0, -18.5);
    c.lineTo(2.4, -13);
    c.lineTo(-2.4, -13);
    c.closePath();
    c.fill();

    // 유리 콕핏
    drawCockpitGlass(c, 0, -4, 2.2, 5.2, "#7dd3fc");

    // 고속 단일 프로펠러
    drawPropBlur(c, 0, -19.5, 12, propPhase);
  }

  // 포트리스-B (중장갑 올리브 폭격기, 4발/쌍발 중무장)
  function drawFortressDetailed(c, bank, propPhase) {
    // 넓은 중장갑 주익
    c.beginPath();
    c.moveTo(-22, -2);
    c.lineTo(-6, -7.5);
    c.lineTo(6, -7.5);
    c.lineTo(22, -2);
    c.lineTo(21, 5.5);
    c.lineTo(6, 6.5);
    c.lineTo(-6, 6.5);
    c.lineTo(-21, 5.5);
    c.closePath();
    c.fillStyle = drawMetalGrad(c, -22, 0, 22, 0, "#3f6212", "#65a30d", "#365314");
    c.fill();
    c.lineWidth = 1.25;
    c.strokeStyle = "#0f172a";
    c.stroke();

    if (bank !== 0) {
      c.fillStyle = `rgba(2,6,23,${Math.abs(bank) * 0.25})`;
      c.fillRect(bank < 0 ? -22 : 0, -8, 22, 15);
    }

    // 패널 라인 + 노란 마킹
    c.fillStyle = "#facc15";
    c.fillRect(-18, -1, 3, 5.5);
    c.fillRect(15, -1, 3, 5.5);
    c.strokeStyle = "rgba(15,23,42,0.45)";
    c.lineWidth = 0.8;
    c.beginPath();
    c.moveTo(-20, 2);
    c.lineTo(20, 2);
    c.stroke();

    // 좌우 엔진 나셀
    [-11, 11].forEach((nx) => {
      c.fillStyle = drawMetalGrad(c, nx - 3, -9, nx + 3, 6, "#365314", "#84cc16", "#1a2e05");
      c.beginPath();
      c.roundRect(nx - 2.8, -10.5, 5.6, 15, 2);
      c.fill();
      c.strokeStyle = "#0f172a";
      c.lineWidth = 1;
      c.stroke();
      drawPropBlur(c, nx, -12, 9.5, propPhase + (nx > 0 ? 1 : 0));
    });

    // 넓은 수평 미익
    c.fillStyle = "#4d7c0f";
    c.beginPath();
    c.moveTo(-10, 11);
    c.lineTo(10, 11);
    c.lineTo(8, 15.5);
    c.lineTo(-8, 15.5);
    c.closePath();
    c.fill();
    c.strokeStyle = "#0f172a";
    c.lineWidth = 1;
    c.stroke();

    // 두툼한 중앙 동체
    c.beginPath();
    c.moveTo(0, -17);
    c.quadraticCurveTo(5.5, -11, 4.8, 5);
    c.lineTo(2.4, 16);
    c.lineTo(-2.4, 16);
    c.lineTo(-4.8, 5);
    c.quadraticCurveTo(-5.5, -11, 0, -17);
    c.closePath();
    c.fillStyle = drawMetalGrad(c, -5, -15, 5, 15, "#365314", "#84cc16", "#1a2e05");
    c.fill();
    c.strokeStyle = "#0f172a";
    c.lineWidth = 1.25;
    c.stroke();

    // 대형 유리 기수 & 콕핏
    drawCockpitGlass(c, 0, -8, 3.1, 4.6, "#38bdf8");
    drawPropBlur(c, 0, -18, 9, propPhase + 2);
  }

  function drawWingman(x, y, propPhase, shadow = false, shipId = "falcon") {
    const wingCell = getSpriteCell(`player_${shipId}`, 2, 0);
    if (wingCell) {
      drawTrimmedCell(ctx, wingCell, x, y, 22, 22, {
        shadowOnly: shadow,
        shadowAlpha: 0.3,
      });
      return;
    }

    ctx.save();
    ctx.translate(x, y);
    if (shadow) {
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = "#020617";
      ctx.beginPath();
      ctx.arc(0, 0, 6.5, 0, TWO_PI);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (shipId === "spit") {
      // 스핏-Z 자동 조준 레이저 비트
      ctx.fillStyle = "#0ea5e9";
      ctx.strokeStyle = "#e0f2fe";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(6, 0);
      ctx.lineTo(0, 7);
      ctx.lineTo(-6, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(0, -1, 2, 0, TWO_PI);
      ctx.fill();
    } else if (shipId === "fortress") {
      // 포트리스-B 중장갑 방어 포대
      ctx.fillStyle = "#3f6212";
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect(-6.5, -5.5, 13, 11, 2.5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#f97316";
      ctx.fillRect(-1.8, -9, 3.6, 5);
    } else if (shipId === "tempest") {
      // 템페스트-V 에메랄드 블레이드 드론
      ctx.fillStyle = "#10b981";
      ctx.strokeStyle = "#a7f3d0";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(8, -2);
      ctx.lineTo(3, 7);
      ctx.lineTo(-3, 7);
      ctx.lineTo(-8, -2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (shipId === "crimson") {
      // 크림슨-R 피닉스 화염 포대
      ctx.fillStyle = "#e11d48";
      ctx.strokeStyle = "#fde047";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(7, 3);
      ctx.lineTo(0, 7);
      ctx.lineTo(-7, 3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (shipId === "valkyrie") {
      // 발키리-X 오비트 드론
      ctx.strokeStyle = "#c084fc";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, TWO_PI);
      ctx.stroke();
      ctx.fillStyle = "#38bdf8";
      ctx.beginPath();
      ctx.arc(0, 0, 3, 0, TWO_PI);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(0, 0, 1.3, 0, TWO_PI);
      ctx.fill();
    } else {
      // 팔콘-P 윙맨 편대기
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(9, 1);
      ctx.lineTo(8, 4);
      ctx.lineTo(2.5, 4);
      ctx.lineTo(2, 7.5);
      ctx.lineTo(-2, 7.5);
      ctx.lineTo(-2.5, 4);
      ctx.lineTo(-8, 4);
      ctx.lineTo(-9, 1);
      ctx.closePath();
      ctx.fillStyle = drawMetalGrad(ctx, -9, 0, 9, 0, "#64748b", "#e2e8f0", "#475569");
      ctx.fill();
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 1;
      ctx.stroke();

      drawCockpitGlass(ctx, 0, -1.5, 1.5, 2.8, "#38bdf8");
      drawPropBlur(ctx, 0, -9, 6, propPhase);
    }
    ctx.restore();
  }

  // ==================== 4. 32비트급 적 기체 (스프라이트 시트 매핑 + 폴백) ====================

  const ENEMY_SPRITE_MAP = {
    // 공중 적기 시트 (enemies_air.png, 3열×2행)
    // Row 0: [0,0] 소형 프로펠러 / [1,0] 중형 제트 / [2,0] SF 드론
    // Row 1: [0,1] 쌍발 폭격기 / [1,1] 중장갑 건십 / [2,1] SF 중형 코어 전함
    fighter: { sheet: "enemies_air", col: 0, row: 0, size: 30 },
    interceptor: { sheet: "enemies_air", col: 0, row: 0, size: 33 },
    desert_ace: { sheet: "enemies_air", col: 1, row: 0, size: 34 },
    ace_interceptor: { sheet: "enemies_air", col: 1, row: 0, size: 38 },
    crimson_ace: { sheet: "enemies_air", col: 1, row: 0, size: 64 },
    orbital_drone: { sheet: "enemies_air", col: 2, row: 0, size: 34 },
    bomber: { sheet: "enemies_air", col: 0, row: 1, size: 58 },
    transport: { sheet: "enemies_air", col: 0, row: 1, size: 48 },
    night_bomber: { sheet: "enemies_air", col: 0, row: 1, size: 60 },
    sky_cruiser: { sheet: "enemies_air", col: 1, row: 1, size: 66 },
    heavy_gunship: { sheet: "enemies_air", col: 1, row: 1, size: 68 },
    eclipse_guard: { sheet: "enemies_air", col: 2, row: 1, size: 74 },

    // 지상·해상 적기 시트 (enemies_ground.png, 2열×2행)
    // Row 0: [0,0] 탱크 / [1,0] 고정 벙커 포탑
    // Row 1: [0,1] 해상 구축함 / [1,1] SF 에너지 코어 포탑
    aa_tank: { sheet: "enemies_ground", col: 0, row: 0, size: 36, aimRotate: true },
    armored_vanguard: { sheet: "enemies_ground", col: 0, row: 0, size: 70 },
    turret: { sheet: "enemies_ground", col: 1, row: 0, size: 32, aimRotate: true },
    rail_turret: { sheet: "enemies_ground", col: 1, row: 0, size: 38 },
    supply_bunker: { sheet: "enemies_ground", col: 1, row: 0, size: 40 },
    oil_tank: { sheet: "enemies_ground", col: 1, row: 0, size: 34 },
    gunboat: { sheet: "enemies_ground", col: 0, row: 1, size: 42 },
    destroyer: { sheet: "enemies_ground", col: 0, row: 1, size: 68 },
    ice_corvette: { sheet: "enemies_ground", col: 0, row: 1, size: 46 },
    sub_carrier: { sheet: "enemies_ground", col: 0, row: 1, size: 78 },
    frost_cruiser: { sheet: "enemies_ground", col: 0, row: 1, size: 80 },
    sea_mine: { sheet: "enemies_ground", col: 1, row: 1, size: 32 },
  };

  function drawEnemy(e, timeSec, player, shadow = false) {
    const flash = e.hitFlash > 0;
    const extImg = getExternalImage(e.def.sprite);
    if (!shadow && !flash && extImg) {
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.translate(e.x, e.y);
      ctx.drawImage(extImg, -extImg.width * 0.5, -extImg.height * 0.5);
      ctx.restore();
      return;
    }

    const mapDef = ENEMY_SPRITE_MAP[e.id];
    if (mapDef) {
      const cell = getSpriteCell(mapDef.sheet, mapDef.col, mapDef.row);
      if (cell) {
        let rot = 0;
        if (mapDef.aimRotate && player) {
          rot = Math.atan2(player.y - e.y, player.x - e.x) - Math.PI * 0.5;
        } else if (e.layer === "air" && e.tilt) {
          rot = e.tilt;
        }
        drawTrimmedCell(ctx, cell, e.x, e.y, mapDef.size, mapDef.size, {
          rotate: rot,
          shadowOnly: shadow,
          shadowAlpha: 0.32,
          flash: !shadow && flash,
          flashAlpha: 0.88,
        });
        return;
      }
    }

    ctx.save();
    ctx.translate(e.x, e.y);

    if (shadow) {
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = "#020617";
      ctx.beginPath();
      ctx.ellipse(0, 0, e.radius * 0.95, e.radius * 0.85, 0, 0, TWO_PI);
      ctx.fill();
      ctx.restore();
      return;
    }

    const id = e.id;
    // v3.1 반복 등장 소형 잡몹 5종 오프스크린 스프라이트 베이킹 스탬핑
    if (
      !flash &&
      (id === "fighter" ||
        id === "interceptor" ||
        id === "desert_ace" ||
        id === "ace_interceptor" ||
        id === "orbital_drone")
    ) {
      let sp = SpriteCache.enemies[id];
      if (!sp) {
        sp = makeOffscreen(44, 44, (g) => {
          if (id === "fighter") drawEnemyFighter(g, false, 0);
          else if (id === "interceptor") drawEnemyInterceptor(g, false, 0);
          else if (id === "desert_ace") drawDesertAce(g, false, 0);
          else if (id === "ace_interceptor") drawAceInterceptor(g, false, 0);
          else if (id === "orbital_drone") drawOrbitalDrone(g, false, 0);
        });
        SpriteCache.enemies[id] = sp;
      }
      if (sp) {
        ctx.drawImage(sp.canvas, -sp.hw, -sp.hh, sp.w, sp.h);
        ctx.restore();
        return;
      }
    }

    if (id === "fighter") {
      drawEnemyFighter(ctx, flash, timeSec);
    } else if (id === "interceptor") {
      drawEnemyInterceptor(ctx, flash, timeSec);
    } else if (id === "bomber") {
      drawEnemyBomber(ctx, flash, timeSec);
    } else if (id === "transport") {
      drawEnemyTransport(ctx, flash, timeSec);
    } else if (id === "turret") {
      const aim = player ? Math.atan2(player.y - e.y, player.x - e.x) : Math.PI * 0.5;
      drawGroundTurret(ctx, flash, aim);
    } else if (id === "gunboat") {
      drawSeaGunboat(ctx, flash, timeSec);
    } else if (id === "destroyer") {
      drawSeaDestroyer(ctx, flash, timeSec);
    } else if (id === "aa_tank") {
      const aim = player ? Math.atan2(player.y - e.y, player.x - e.x) : Math.PI * 0.5;
      drawAATank(ctx, flash, aim);
    } else if (id === "rail_turret") {
      drawRailTurret(ctx, flash, timeSec);
    } else if (id === "desert_ace") {
      drawDesertAce(ctx, flash, timeSec);
    } else if (id === "ace_interceptor") {
      drawAceInterceptor(ctx, flash, timeSec);
    } else if (id === "sky_cruiser") {
      drawSkyCruiser(ctx, flash, timeSec);
    } else if (id === "oil_tank") {
      drawOilTankProp(ctx, flash);
    } else if (id === "supply_bunker") {
      drawSupplyBunkerProp(ctx, flash);
    } else if (id === "sub_carrier") {
      drawSubCarrierMidBoss(ctx, flash, timeSec);
    } else if (id === "armored_vanguard") {
      drawArmoredVanguardMidBoss(ctx, flash, timeSec);
    } else if (id === "crimson_ace") {
      drawCrimsonAceMidBoss(ctx, flash, timeSec);
    } else if (id === "ice_corvette") {
      drawIceCorvette(ctx, flash, timeSec);
    } else if (id === "night_bomber") {
      drawNightBomber(ctx, flash, timeSec);
    } else if (id === "sea_mine") {
      drawSeaMineProp(ctx, flash, timeSec);
    } else if (id === "frost_cruiser") {
      drawFrostCruiserMidBoss(ctx, flash, timeSec);
    } else if (id === "orbital_drone") {
      drawOrbitalDrone(ctx, flash, timeSec);
    } else if (id === "heavy_gunship") {
      drawHeavyGunship(ctx, flash, timeSec);
    } else if (id === "eclipse_guard") {
      drawEclipseGuardMidBoss(ctx, flash, timeSec);
    }

    ctx.restore();
  }

  function drawIceCorvette(c, flash, timeSec) {
    c.fillStyle = flash ? "#ffffff" : "#475569";
    c.strokeStyle = "#0f172a";
    c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(0, 20);
    c.lineTo(10, 6);
    c.lineTo(9, -17);
    c.lineTo(-9, -17);
    c.lineTo(-10, 6);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = flash ? "#e0f2fe" : "#94a3b8";
    c.fillRect(-5, -10, 10, 18);
    c.fillStyle = "#38bdf8";
    c.beginPath();
    c.arc(0, 2, 3.2 + Math.sin(timeSec * 8) * 0.4, 0, TWO_PI);
    c.fill();
  }

  function drawNightBomber(c, flash, timeSec) {
    c.fillStyle = flash ? "#ffffff" : "#1e1b4b";
    c.strokeStyle = "#6366f1";
    c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(0, 18);
    c.lineTo(24, -4);
    c.lineTo(18, -14);
    c.lineTo(0, -6);
    c.lineTo(-18, -14);
    c.lineTo(-24, -4);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = "#818cf8";
    c.beginPath();
    c.arc(0, 4, 4.2 + Math.sin(timeSec * 10) * 0.5, 0, TWO_PI);
    c.fill();
  }

  function drawSeaMineProp(c, flash, timeSec) {
    c.fillStyle = flash ? "#ffffff" : "#334155";
    c.strokeStyle = "#0f172a";
    c.lineWidth = 1.4;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      c.beginPath();
      c.moveTo(Math.cos(a) * 6, Math.sin(a) * 6);
      c.lineTo(Math.cos(a) * 13, Math.sin(a) * 13);
      c.stroke();
    }
    c.beginPath();
    c.arc(0, 0, 9, 0, TWO_PI);
    c.fill();
    c.stroke();
    const blink = Math.sin(timeSec * 9) > 0;
    c.fillStyle = blink ? "#ef4444" : "#7f1d1d";
    c.beginPath();
    c.arc(0, 0, 3.2, 0, TWO_PI);
    c.fill();
  }

  function drawFrostCruiserMidBoss(c, flash, timeSec) {
    c.fillStyle = flash ? "#ffffff" : "#334155";
    c.strokeStyle = "#38bdf8";
    c.lineWidth = 1.8;
    c.beginPath();
    c.moveTo(0, 34);
    c.lineTo(22, 10);
    c.lineTo(24, -24);
    c.lineTo(-24, -24);
    c.lineTo(-22, 10);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = flash ? "#e0f2fe" : "#64748b";
    c.fillRect(-14, -18, 28, 34);
    c.fillStyle = "#38bdf8";
    c.beginPath();
    c.arc(0, 2, 7.5 + Math.sin(timeSec * 9) * 1, 0, TWO_PI);
    c.fill();
    c.fillStyle = "#ffffff";
    c.beginPath();
    c.arc(0, 2, 3.4, 0, TWO_PI);
    c.fill();
  }

  function drawOrbitalDrone(c, flash, timeSec) {
    c.fillStyle = flash ? "#ffffff" : "#312e81";
    c.strokeStyle = "#c084fc";
    c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(0, 14);
    c.lineTo(13, 0);
    c.lineTo(7, -12);
    c.lineTo(-7, -12);
    c.lineTo(-13, 0);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = "#e879f9";
    c.beginPath();
    c.arc(0, 1, 3.5 + Math.sin(timeSec * 14) * 0.6, 0, TWO_PI);
    c.fill();
  }

  function drawHeavyGunship(c, flash, timeSec) {
    c.fillStyle = flash ? "#ffffff" : "#1e293b";
    c.strokeStyle = "#f43f5e";
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(0, 22);
    c.lineTo(26, 4);
    c.lineTo(22, -18);
    c.lineTo(10, -22);
    c.lineTo(-10, -22);
    c.lineTo(-22, -18);
    c.lineTo(-26, 4);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = "#fb7185";
    c.fillRect(-16, -8, 6, 18);
    c.fillRect(10, -8, 6, 18);
    c.fillStyle = "#fde047";
    c.beginPath();
    c.arc(0, 4, 5 + Math.sin(timeSec * 10) * 0.7, 0, TWO_PI);
    c.fill();
  }

  function drawEclipseGuardMidBoss(c, flash, timeSec) {
    c.fillStyle = flash ? "#ffffff" : "#1e1b4b";
    c.strokeStyle = "#c084fc";
    c.lineWidth = 1.8;
    c.beginPath();
    c.moveTo(0, 28);
    c.lineTo(30, -4);
    c.lineTo(22, -24);
    c.lineTo(0, -14);
    c.lineTo(-22, -24);
    c.lineTo(-30, -4);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = "#38bdf8";
    c.beginPath();
    c.arc(0, 2, 8 + Math.sin(timeSec * 12) * 1.1, 0, TWO_PI);
    c.fill();
    c.fillStyle = "#ffffff";
    c.beginPath();
    c.arc(0, 2, 3.8, 0, TWO_PI);
    c.fill();
  }

  function drawMidBossHpBar(e) {
    const bw = 72;
    const bx = e.x - bw * 0.5;
    const by = e.y - e.radius - 16;
    ctx.save();
    ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
    ctx.fillRect(bx - 1, by - 1, bw + 2, 7);
    const ratio = Math.max(0, e.hp / e.maxHp);
    ctx.fillStyle = ratio <= 0.35 ? "#ef4444" : "#f59e0b";
    ctx.fillRect(bx, by, bw * ratio, 5);
    ctx.font = '700 8px "Courier New", monospace';
    ctx.textAlign = "center";
    ctx.fillStyle = "#fde047";
    ctx.fillText(e.def.name || "MID-BOSS", e.x, by - 3);
    ctx.restore();
  }

  function drawOilTankProp(c, flash) {
    // 붉은/황색 위험 줄무늬 연료 탱크
    c.fillStyle = flash ? "#ffffff" : "#b91c1c";
    c.strokeStyle = "#0f172a";
    c.lineWidth = 1.4;
    c.beginPath();
    c.arc(0, 0, 12, 0, TWO_PI);
    c.fill();
    c.stroke();

    if (!flash) {
      c.fillStyle = "#ef4444";
      c.beginPath();
      c.arc(-2, -2, 8.5, 0, TWO_PI);
      c.fill();
      c.fillStyle = "#facc15";
      c.fillRect(-7, -2.5, 14, 5);
      c.fillStyle = "#0f172a";
      c.fillRect(-2, -2.5, 4, 5);
    }
  }

  function drawSupplyBunkerProp(c, flash) {
    // 카키색 야전 보급 창고
    c.fillStyle = flash ? "#ffffff" : "#4d7c0f";
    c.strokeStyle = "#0f172a";
    c.lineWidth = 1.4;
    c.beginPath();
    c.roundRect(-14, -12, 28, 24, 3);
    c.fill();
    c.stroke();

    if (!flash) {
      c.fillStyle = "#65a30d";
      c.fillRect(-11, -9, 22, 18);
      c.strokeStyle = "#1e293b";
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(-11, 0);
      c.lineTo(11, 0);
      c.stroke();
      c.fillStyle = "#facc15";
      c.fillRect(-4, -4, 8, 8);
    }
  }

  function drawSubCarrierMidBoss(c, flash, timeSec) {
    // Stage 1 중간보스: 잠항 항공모함 (거대 선체 + 비행갑판 + 쌍발 포탑)
    c.fillStyle = flash ? "#ffffff" : drawMetalGrad(c, -28, -32, 28, 32, "#334155", "#64748b", "#1e293b");
    c.strokeStyle = "#0f172a";
    c.lineWidth = 1.6;
    c.beginPath();
    c.roundRect(-24, -32, 48, 64, 14);
    c.fill();
    c.stroke();

    if (!flash) {
      // 비행갑판 스트라이프
      c.fillStyle = "#1e293b";
      c.fillRect(-12, -26, 24, 52);
      c.strokeStyle = "#facc15";
      c.setLineDash([4, 4]);
      c.beginPath();
      c.moveTo(0, -24);
      c.lineTo(0, 24);
      c.stroke();
      c.setLineDash([]);

      // 우측 함교 & 좌/우 대공 포탑
      c.fillStyle = "#475569";
      c.fillRect(12, -10, 9, 22);
      c.strokeStyle = "#0f172a";
      c.strokeRect(12, -10, 9, 22);

      const pulse = 0.5 + 0.5 * Math.sin(timeSec * 8);
      c.fillStyle = `rgba(56, 189, 248, ${0.5 + pulse * 0.45})`;
      c.beginPath();
      c.arc(0, 0, 5.5, 0, TWO_PI);
      c.fill();
    }
  }

  function drawArmoredVanguardMidBoss(c, flash, timeSec) {
    // Stage 2 중간보스: 철도 장갑 선두열차
    c.fillStyle = flash ? "#ffffff" : drawMetalGrad(c, -26, -30, 26, 30, "#78350f", "#b45309", "#451a03");
    c.strokeStyle = "#0f172a";
    c.lineWidth = 1.6;
    c.beginPath();
    c.roundRect(-24, -30, 48, 60, 6);
    c.fill();
    c.stroke();

    if (!flash) {
      // 좌우 확장 장갑판 + 중앙 회전 포탑
      c.fillStyle = "#334155";
      c.fillRect(-30, -14, 10, 28);
      c.fillRect(20, -14, 10, 28);
      c.strokeRect(-30, -14, 10, 28);
      c.strokeRect(20, -14, 10, 28);

      c.fillStyle = "#475569";
      c.beginPath();
      c.arc(0, 2, 12, 0, TWO_PI);
      c.fill();
      c.stroke();

      c.fillStyle = "#1e293b";
      c.fillRect(-5, 6, 3.5, 16);
      c.fillRect(1.5, 6, 3.5, 16);

      const glow = 0.6 + 0.4 * Math.sin(timeSec * 10);
      c.fillStyle = `rgba(249, 115, 22, ${glow})`;
      c.beginPath();
      c.arc(0, 2, 4.5, 0, TWO_PI);
      c.fill();
    }
  }

  function drawCrimsonAceMidBoss(c, flash, timeSec) {
    // Stage 3 중간보스: 진홍색 쌍발 정예 에이스기
    c.fillStyle = flash ? "#ffffff" : drawMetalGrad(c, -28, -22, 28, 22, "#991b1b", "#ef4444", "#7f1d1d");
    c.strokeStyle = "#0f172a";
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(0, 24);
    c.lineTo(7, 8);
    c.lineTo(28, -2);
    c.lineTo(26, -12);
    c.lineTo(9, -8);
    c.lineTo(13, -22);
    c.lineTo(4, -20);
    c.lineTo(0, -14);
    c.lineTo(-4, -20);
    c.lineTo(-13, -22);
    c.lineTo(-9, -8);
    c.lineTo(-26, -12);
    c.lineTo(-28, -2);
    c.lineTo(-7, 8);
    c.closePath();
    c.fill();
    c.stroke();

    if (!flash) {
      // 황금 에이스 스트라이프 & 발광 콕핏
      c.fillStyle = "#facc15";
      c.fillRect(-20, -6, 10, 3);
      c.fillRect(10, -6, 10, 3);
      drawCockpitGlass(c, 0, 5, 3.4, 6.2, "#fbbf24");
      drawPropBlur(c, -11, 10, 12, timeSec * 44);
      drawPropBlur(c, 11, 10, 12, timeSec * 44 + 1.1);
    }
  }

  function drawEnemyFighter(c, flash, timeSec) {
    // 아래를 향하는 적 정찰 전투기
    c.beginPath();
    c.moveTo(-14, -2);
    c.lineTo(14, -2);
    c.lineTo(12, 4);
    c.lineTo(-12, 4);
    c.closePath();
    c.fillStyle = flash ? "#ffffff" : drawMetalGrad(c, -14, 0, 14, 0, "#334155", "#64748b", "#1e293b");
    c.fill();
    c.strokeStyle = "#0f172a";
    c.lineWidth = 1.1;
    c.stroke();

    // 붉은 적 마킹
    if (!flash) {
      c.fillStyle = "#dc2626";
      c.beginPath();
      c.arc(-8.5, 1, 2.2, 0, TWO_PI);
      c.arc(8.5, 1, 2.2, 0, TWO_PI);
      c.fill();
    }

    // 동체 & 미익
    c.fillStyle = flash ? "#ffffff" : "#475569";
    c.fillRect(-6, -11.5, 12, 3);
    c.strokeRect(-6, -11.5, 12, 3);

    c.beginPath();
    c.moveTo(0, 13);
    c.lineTo(3.2, 3);
    c.lineTo(2, -12);
    c.lineTo(-2, -12);
    c.lineTo(-3.2, 3);
    c.closePath();
    c.fillStyle = flash ? "#ffffff" : drawMetalGrad(c, -3, -10, 3, 12, "#475569", "#94a3b8", "#1e293b");
    c.fill();
    c.stroke();

    if (!flash) drawCockpitGlass(c, 0, 1.5, 1.8, 3.4, "#f97316");
    drawPropBlur(c, 0, 13.8, 8, timeSec * 42);
  }

  function drawEnemyInterceptor(c, flash, timeSec) {
    // 붉은 돌격형 요격기
    c.beginPath();
    c.moveTo(-15, -4);
    c.lineTo(-3, 2);
    c.lineTo(3, 2);
    c.lineTo(15, -4);
    c.lineTo(13, 4);
    c.lineTo(0, 9);
    c.lineTo(-13, 4);
    c.closePath();
    c.fillStyle = flash ? "#ffffff" : drawMetalGrad(c, -15, 0, 15, 0, "#991b1b", "#ef4444", "#7f1d1d");
    c.fill();
    c.strokeStyle = "#0f172a";
    c.lineWidth = 1.2;
    c.stroke();

    // 동체
    c.beginPath();
    c.moveTo(0, 15);
    c.lineTo(3.8, 4);
    c.lineTo(2.4, -12);
    c.lineTo(-2.4, -12);
    c.lineTo(-3.8, 4);
    c.closePath();
    c.fillStyle = flash ? "#ffffff" : drawMetalGrad(c, -4, -10, 4, 14, "#b91c1c", "#f87171", "#7f1d1d");
    c.fill();
    c.stroke();

    if (!flash) {
      c.fillStyle = "#facc15";
      c.fillRect(-10, -1, 3, 4);
      c.fillRect(7, -1, 3, 4);
      drawCockpitGlass(c, 0, 2.5, 2, 4, "#fef08a");
    }
    drawPropBlur(c, 0, 15.8, 9, timeSec * 48);
  }

  function drawEnemyBomber(c, flash, timeSec) {
    // 쌍발 중형 폭격기
    c.beginPath();
    c.moveTo(-25, -4);
    c.lineTo(25, -4);
    c.lineTo(23, 5);
    c.lineTo(6, 7);
    c.lineTo(-6, 7);
    c.lineTo(-23, 5);
    c.closePath();
    c.fillStyle = flash ? "#ffffff" : drawMetalGrad(c, -25, 0, 25, 0, "#334155", "#64748b", "#1e293b");
    c.fill();
    c.strokeStyle = "#0f172a";
    c.lineWidth = 1.3;
    c.stroke();

    // 패널 라인 & 적군 마킹
    if (!flash) {
      c.strokeStyle = "rgba(15, 23, 42, 0.5)";
      c.lineWidth = 0.9;
      c.beginPath();
      c.moveTo(-23, 0.5);
      c.lineTo(23, 0.5);
      c.stroke();
      c.fillStyle = "#dc2626";
      c.beginPath();
      c.arc(-17, 0.5, 3, 0, TWO_PI);
      c.arc(17, 0.5, 3, 0, TWO_PI);
      c.fill();
    }

    // 쌍발 엔진 나셀
    [-11.5, 11.5].forEach((nx) => {
      c.fillStyle = flash ? "#ffffff" : "#475569";
      c.beginPath();
      c.roundRect(nx - 3.2, -5, 6.4, 14, 2);
      c.fill();
      c.strokeStyle = "#0f172a";
      c.lineWidth = 1;
      c.stroke();
      drawPropBlur(c, nx, 10.5, 9, timeSec * 40 + nx);
    });

    // 수평 미익
    c.fillStyle = flash ? "#ffffff" : "#475569";
    c.fillRect(-10, -16, 20, 4.5);
    c.strokeRect(-10, -16, 20, 4.5);

    // 중앙 동체
    c.beginPath();
    c.moveTo(0, 17);
    c.quadraticCurveTo(5.5, 10, 4.6, -4);
    c.lineTo(2.6, -16.5);
    c.lineTo(-2.6, -16.5);
    c.lineTo(-4.6, -4);
    c.quadraticCurveTo(-5.5, 10, 0, 17);
    c.closePath();
    c.fillStyle = flash ? "#ffffff" : drawMetalGrad(c, -5, -14, 5, 16, "#334155", "#94a3b8", "#1e293b");
    c.fill();
    c.stroke();

    if (!flash) {
      drawCockpitGlass(c, 0, 8, 3.2, 4.5, "#38bdf8");
      // 상부 기관총 포탑 돔
      c.fillStyle = "#f97316";
      c.beginPath();
      c.arc(0, -2, 2.6, 0, TWO_PI);
      c.fill();
    }
  }

  function drawEnemyTransport(c, flash, timeSec) {
    // 황금/카키 보급 수송기 (P 아이템 확정 드롭)
    c.beginPath();
    c.moveTo(-21, -3);
    c.lineTo(21, -3);
    c.lineTo(19, 5);
    c.lineTo(-19, 5);
    c.closePath();
    c.fillStyle = flash ? "#ffffff" : drawMetalGrad(c, -21, 0, 21, 0, "#854d0e", "#eab308", "#713f12");
    c.fill();
    c.strokeStyle = "#0f172a";
    c.lineWidth = 1.2;
    c.stroke();

    // 엔진 나셀
    [-10, 10].forEach((nx) => {
      c.fillStyle = flash ? "#ffffff" : "#a16207";
      c.fillRect(nx - 2.6, -4, 5.2, 12);
      c.strokeRect(nx - 2.6, -4, 5.2, 12);
      drawPropBlur(c, nx, 9.5, 8.5, timeSec * 36 + nx);
    });

    // 미익 & 동체
    c.fillStyle = flash ? "#ffffff" : "#a16207";
    c.fillRect(-8, -14, 16, 4);
    c.strokeRect(-8, -14, 16, 4);

    c.beginPath();
    c.roundRect(-5, -14, 10, 28, 4.5);
    c.fillStyle = flash ? "#ffffff" : drawMetalGrad(c, -5, 0, 5, 0, "#a16207", "#fde047", "#854d0e");
    c.fill();
    c.stroke();

    if (!flash) {
      drawCockpitGlass(c, 0, 8, 3.4, 3.2, "#38bdf8");
      c.fillStyle = "#dc2626";
      c.fillRect(-3.5, -4, 7, 3);
    }
  }

  function drawGroundTurret(c, flash, aimAngle) {
    // 팔각형 콘크리트/강철 연안 대공 포대
    c.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TWO_PI + Math.PI / 8;
      const px = Math.cos(a) * 12.5;
      const py = Math.sin(a) * 12.5;
      if (i === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    }
    c.closePath();
    c.fillStyle = flash ? "#ffffff" : drawMetalGrad(c, -12, -12, 12, 12, "#64748b", "#475569", "#1e293b");
    c.fill();
    c.strokeStyle = "#0f172a";
    c.lineWidth = 1.3;
    c.stroke();

    // 회전 포탑 + 쌍열 포신
    c.save();
    c.rotate(aimAngle);
    c.fillStyle = flash ? "#ffffff" : "#334155";
    c.fillRect(2, -4.2, 12, 2.8);
    c.fillRect(2, 1.4, 12, 2.8);
    c.strokeStyle = "#0f172a";
    c.lineWidth = 0.9;
    c.strokeRect(2, -4.2, 12, 2.8);
    c.strokeRect(2, 1.4, 12, 2.8);

    c.beginPath();
    c.arc(0, 0, 6.8, 0, TWO_PI);
    c.fillStyle = flash ? "#ffffff" : "#94a3b8";
    c.fill();
    c.stroke();

    if (!flash) {
      c.fillStyle = "#ef4444";
      c.beginPath();
      c.arc(0, 0, 2.4, 0, TWO_PI);
      c.fill();
    }
    c.restore();
  }

  function drawSeaGunboat(c, flash, timeSec) {
    // 해상 경비정 (아래를 향함)
    c.beginPath();
    c.moveTo(0, 19);
    c.quadraticCurveTo(8, 10, 7.5, -14);
    c.lineTo(4.5, -18);
    c.lineTo(-4.5, -18);
    c.lineTo(-7.5, -14);
    c.quadraticCurveTo(-8, 10, 0, 19);
    c.closePath();
    c.fillStyle = flash ? "#ffffff" : drawMetalGrad(c, -8, 0, 8, 0, "#334155", "#64748b", "#1e293b");
    c.fill();
    c.strokeStyle = "#0f172a";
    c.lineWidth = 1.2;
    c.stroke();

    if (!flash) {
      // 갑판 & 함교
      c.fillStyle = "#475569";
      c.fillRect(-4.5, -13, 9, 23);
      c.fillStyle = "#94a3b8";
      c.fillRect(-3.8, -5, 7.6, 8);
      c.fillStyle = "#0f172a";
      c.fillRect(-2.8, -3, 5.6, 2);
      // 선수 포탑
      c.fillStyle = "#cbd5e1";
      c.beginPath();
      c.arc(0, 9, 3.2, 0, TWO_PI);
      c.fill();
      c.fillStyle = "#1e293b";
      c.fillRect(-1, 9, 2, 6);
    }
  }

  function drawSeaDestroyer(c, flash, timeSec) {
    // 호위 구축함 (대형 함선)
    c.beginPath();
    c.moveTo(0, 28);
    c.quadraticCurveTo(12, 16, 11.5, -20);
    c.lineTo(7, -27);
    c.lineTo(-7, -27);
    c.lineTo(-11.5, -20);
    c.quadraticCurveTo(-12, 16, 0, 28);
    c.closePath();
    c.fillStyle = flash ? "#ffffff" : drawMetalGrad(c, -12, 0, 12, 0, "#334155", "#64748b", "#1e293b");
    c.fill();
    c.strokeStyle = "#0f172a";
    c.lineWidth = 1.4;
    c.stroke();

    if (!flash) {
      // 갑판 철판
      c.fillStyle = "#475569";
      c.fillRect(-7.5, -22, 15, 40);
      c.strokeStyle = "rgba(15,23,42,0.45)";
      c.lineWidth = 0.8;
      c.strokeRect(-7.5, -22, 15, 40);

      // 중앙 상부 구조물 (함교 + 연돌)
      c.fillStyle = "#1e293b";
      c.fillRect(-6, -10, 12, 19);
      c.fillStyle = "#94a3b8";
      c.fillRect(-5, -8, 10, 14);
      c.fillStyle = "#dc2626";
      c.fillRect(-3, -2, 6, 3);

      // 전/후방 쌍열 주포
      [14, -15].forEach((ty) => {
        c.fillStyle = "#cbd5e1";
        c.beginPath();
        c.arc(0, ty, 4.4, 0, TWO_PI);
        c.fill();
        c.strokeStyle = "#0f172a";
        c.stroke();
        c.fillStyle = "#1e293b";
        const dir = ty > 0 ? 1 : -1;
        c.fillRect(-2.2, ty, 1.6, 7 * dir);
        c.fillRect(0.6, ty, 1.6, 7 * dir);
      });
    }
  }

  // Stage 2: 대공 전차 (aa_tank)
  function drawAATank(c, flash, aimAngle) {
    // 궤도 그림자
    c.fillStyle = "rgba(15, 10, 5, 0.45)";
    c.fillRect(-13, -15, 28, 32);

    // 좌/우 무한궤도
    c.fillStyle = flash ? "#ffffff" : "#1e293b";
    c.fillRect(-13, -16, 5, 32);
    c.fillRect(8, -16, 5, 32);
    c.strokeStyle = "#0f172a";
    c.lineWidth = 1;
    c.strokeRect(-13, -16, 5, 32);
    c.strokeRect(8, -16, 5, 32);

    // 사막 위장 전차 차체
    c.fillStyle = flash ? "#ffffff" : drawMetalGrad(c, -9, -14, 9, 14, "#b45309", "#d97706", "#78350f");
    c.beginPath();
    c.roundRect(-9, -14, 18, 28, 3);
    c.fill();
    c.stroke();

    // 회전 대공 포탑 + 3열 대공포신
    c.save();
    c.rotate(aimAngle);
    c.fillStyle = flash ? "#ffffff" : "#475569";
    c.fillRect(3, -4.5, 13, 2.2);
    c.fillRect(3, -1.1, 14, 2.2);
    c.fillRect(3, 2.3, 13, 2.2);
    c.strokeStyle = "#0f172a";
    c.lineWidth = 0.8;
    c.strokeRect(3, -4.5, 13, 2.2);
    c.strokeRect(3, -1.1, 14, 2.2);
    c.strokeRect(3, 2.3, 13, 2.2);

    c.beginPath();
    c.arc(0, 0, 7.2, 0, TWO_PI);
    c.fillStyle = flash ? "#ffffff" : "#92400e";
    c.fill();
    c.stroke();
    if (!flash) {
      c.fillStyle = "#ef4444";
      c.beginPath();
      c.arc(-1, 0, 2.5, 0, TWO_PI);
      c.fill();
    }
    c.restore();
  }

  // Stage 2: 선로 이동 포대 (rail_turret)
  function drawRailTurret(c, flash, timeSec) {
    // 장갑 화차 베이스
    c.fillStyle = flash ? "#ffffff" : drawMetalGrad(c, -12, -18, 12, 18, "#334155", "#64748b", "#1e293b");
    c.beginPath();
    c.roundRect(-11, -18, 22, 36, 3);
    c.fill();
    c.strokeStyle = "#0f172a";
    c.lineWidth = 1.3;
    c.stroke();

    if (!flash) {
      // 노란/검정 경고 스트라이프
      c.fillStyle = "#f59e0b";
      c.fillRect(-9, -15, 18, 4);
      c.fillRect(-9, 11, 18, 4);

      // 고정식 고속 직선 레일포 쌍열 포신
      c.fillStyle = "#1e293b";
      c.fillRect(-4.5, 2, 3, 19);
      c.fillRect(1.5, 2, 3, 19);
      c.strokeStyle = "#0f172a";
      c.lineWidth = 0.9;
      c.strokeRect(-4.5, 2, 3, 19);
      c.strokeRect(1.5, 2, 3, 19);

      // 중앙 포탑 장갑
      c.fillStyle = "#94a3b8";
      c.beginPath();
      c.roundRect(-7.5, -8, 15, 14, 3);
      c.fill();
      c.stroke();

      c.fillStyle = "#ef4444";
      c.beginPath();
      c.arc(0, -1, 2.6 + Math.sin(timeSec * 12) * 0.4, 0, TWO_PI);
      c.fill();
    }
  }

  // Stage 2: 사막 고속 요격기 (desert_ace)
  function drawDesertAce(c, flash, timeSec) {
    // 사선 후퇴익
    c.beginPath();
    c.moveTo(0, 14);
    c.lineTo(16, -2);
    c.lineTo(14, -7);
    c.lineTo(4, -3);
    c.lineTo(2.5, -13);
    c.lineTo(-2.5, -13);
    c.lineTo(-4, -3);
    c.lineTo(-14, -7);
    c.lineTo(-16, -2);
    c.closePath();
    c.fillStyle = flash ? "#ffffff" : drawMetalGrad(c, -16, 0, 16, 0, "#92400e", "#f59e0b", "#78350f");
    c.fill();
    c.strokeStyle = "#0f172a";
    c.lineWidth = 1.2;
    c.stroke();

    if (!flash) {
      c.fillStyle = "#dc2626";
      c.fillRect(-12, -4, 3.5, 4);
      c.fillRect(8.5, -4, 3.5, 4);
      drawCockpitGlass(c, 0, 2, 2, 4.2, "#38bdf8");
    }
    drawPropBlur(c, 0, 15, 9, timeSec * 52);
  }

  // Stage 3: 정예 에이스 편대 (ace_interceptor)
  function drawAceInterceptor(c, flash, timeSec) {
    // 다크 스텔스 델타익
    c.beginPath();
    c.moveTo(0, 16);
    c.lineTo(17, -4);
    c.lineTo(13, -11);
    c.lineTo(5, -6);
    c.lineTo(3, -14);
    c.lineTo(-3, -14);
    c.lineTo(-5, -6);
    c.lineTo(-13, -11);
    c.lineTo(-17, -4);
    c.closePath();
    c.fillStyle = flash ? "#ffffff" : drawMetalGrad(c, -17, 0, 17, 0, "#1e1b4b", "#475569", "#0f172a");
    c.fill();
    c.strokeStyle = "#020617";
    c.lineWidth = 1.25;
    c.stroke();

    if (!flash) {
      // 크림슨 에이스 스트라이프
      c.fillStyle = "#f43f5e";
      c.beginPath();
      c.moveTo(-12, -3);
      c.lineTo(-7, -3);
      c.lineTo(-5, 3);
      c.lineTo(-10, 3);
      c.closePath();
      c.moveTo(12, -3);
      c.lineTo(7, -3);
      c.lineTo(5, 3);
      c.lineTo(10, 3);
      c.closePath();
      c.fill();
      drawCockpitGlass(c, 0, 3, 2.2, 4.6, "#fb7185");
      // 상단 제트 배기광
      c.fillStyle = "rgba(251, 146, 60, 0.85)";
      c.beginPath();
      c.arc(0, -14.5, 2.6 + Math.sin(timeSec * 40) * 0.5, 0, TWO_PI);
      c.fill();
    }
  }

  // Stage 3: 공중 호위 순양기 (sky_cruiser)
  function drawSkyCruiser(c, flash, timeSec) {
    // 대형 전함급 주익
    c.beginPath();
    c.moveTo(-34, -5);
    c.lineTo(34, -5);
    c.lineTo(30, 7);
    c.lineTo(10, 10);
    c.lineTo(-10, 10);
    c.lineTo(-30, 7);
    c.closePath();
    c.fillStyle = flash ? "#ffffff" : drawMetalGrad(c, -34, 0, 34, 0, "#312e81", "#64748b", "#1e293b");
    c.fill();
    c.strokeStyle = "#0f172a";
    c.lineWidth = 1.4;
    c.stroke();

    // 4발 엔진 나셀 & 프로펠러
    [-23, -12, 12, 23].forEach((nx) => {
      c.fillStyle = flash ? "#ffffff" : "#334155";
      c.fillRect(nx - 2.6, -6, 5.2, 14);
      c.strokeStyle = "#0f172a";
      c.lineWidth = 1;
      c.strokeRect(nx - 2.6, -6, 5.2, 14);
      drawPropBlur(c, nx, 9.5, 8.5, timeSec * 44 + nx);
    });

    // 수평 미익
    c.fillStyle = flash ? "#ffffff" : "#475569";
    c.fillRect(-14, -21, 28, 5);
    c.strokeRect(-14, -21, 28, 5);

    // 중장갑 중앙 동체
    c.beginPath();
    c.moveTo(0, 23);
    c.quadraticCurveTo(8, 14, 7, -6);
    c.lineTo(4, -22);
    c.lineTo(-4, -22);
    c.lineTo(-7, -6);
    c.quadraticCurveTo(-8, 14, 0, 23);
    c.closePath();
    c.fillStyle = flash ? "#ffffff" : drawMetalGrad(c, -8, -18, 8, 22, "#334155", "#94a3b8", "#1e293b");
    c.fill();
    c.stroke();

    if (!flash) {
      c.fillStyle = "#dc2626";
      c.fillRect(-29, -1, 5, 4);
      c.fillRect(24, -1, 5, 4);
      drawCockpitGlass(c, 0, 11, 4, 5.2, "#38bdf8");
      // 상부 대공 포탑 2기
      [-16, 16].forEach((tx) => {
        c.fillStyle = "#f97316";
        c.beginPath();
        c.arc(tx, 1, 3, 0, TWO_PI);
        c.fill();
      });
    }
  }

  // ==================== 5. 스테이지별 보스 3종 & 2페이즈 개방 연출 ====================

  function drawBossWarningSilhouette(state, timeSec) {
    if (state.bossWarningTimer <= 0) return;
    const prog = 1 - Math.min(1, state.bossWarningTimer / 2.6);
    const bossId = state.stageDef.bossId;

    // 1) 화면 상단/테두리 붉은 경고 비네트 점멸
    const pulse = 0.45 + 0.55 * Math.abs(Math.sin(timeSec * 8));
    const topVignette = ctx.createLinearGradient(0, 0, 0, 180);
    topVignette.addColorStop(0, `rgba(220, 38, 38, ${(0.42 * pulse).toFixed(3)})`);
    topVignette.addColorStop(1, "rgba(220, 38, 38, 0)");
    ctx.fillStyle = topVignette;
    ctx.fillRect(0, 0, CFG.width, 180);

    const sx = CFG.width * 0.5;
    if (bossId === "armored_train") {
      // 철교 위로 진입하는 장갑 열차 어두운 실루엣
      const sy = Math.max(-40, state.bridgeY);
      ctx.save();
      ctx.globalAlpha = 0.55 * prog;
      ctx.fillStyle = "#020617";
      ctx.fillRect(sx - 130, sy - 24, 260, 48);
      ctx.restore();
      return;
    }

    if (bossId === "sky_citadel") {
      // 석양 하늘 상단에서 내려오는 초대형 전익기 실루엣
      const sy = -100 + prog * 95;
      ctx.save();
      ctx.globalAlpha = 0.62 * prog;
      ctx.fillStyle = "#020617";
      ctx.beginPath();
      ctx.moveTo(sx, sy + 52);
      ctx.lineTo(sx + 140, sy - 10);
      ctx.lineTo(sx + 120, sy - 48);
      ctx.lineTo(sx, sy - 26);
      ctx.lineTo(sx - 120, sy - 48);
      ctx.lineTo(sx - 140, sy - 10);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }

    // 2) 거대 전함의 어두운 실루엣 & 물보라가 상단에서 서서히 올라옴
    const sy = -95 + prog * 72;
    drawShipWake(sx - 84, sy + 28, 34, 64, timeSec, 0.35 * prog);
    drawShipWake(sx + 84, sy + 28, 34, 64, timeSec, 0.35 * prog);

    ctx.save();
    ctx.globalAlpha = 0.58 * prog;
    ctx.fillStyle = "#020617";
    ctx.beginPath();
    ctx.roundRect(sx - 118, sy - 50, 56, 102, 10);
    ctx.roundRect(sx + 62, sy - 50, 56, 102, 10);
    ctx.roundRect(sx - 66, sy - 34, 132, 74, 6);
    ctx.fill();
    ctx.restore();
  }

  const BOSS_SPRITE_PREFIX = {
    iron_dreadnought: "boss1",
    armored_train: "boss2",
    sky_citadel: "boss3",
    leviathan_sub: "boss4",
    eclipse_emperor: "boss5",
  };

  // 보스별 코어 및 추진기 상대 좌표 (캔버스 네온 글로우 + 추진기 불꽃 오버레이용)
  const BOSS_FX_ANCHORS = {
    iron_dreadnought: {
      core: { x: 0, y: 6, r: 22, colorP1: "#38bdf8", colorP2: "#f43f5e" },
      thrusters: [
        { x: -58, y: -44, w: 12, len: 24 },
        { x: 58, y: -44, w: 12, len: 24 },
      ],
    },
    armored_train: {
      core: { x: 0, y: 4, r: 20, colorP1: "#fb923c", colorP2: "#ef4444" },
      thrusters: [
        { x: -72, y: -32, w: 11, len: 20 },
        { x: 72, y: -32, w: 11, len: 20 },
      ],
    },
    sky_citadel: {
      core: { x: 0, y: 8, r: 24, colorP1: "#facc15", colorP2: "#38bdf8" },
      thrusters: [
        { x: -64, y: -46, w: 14, len: 28 },
        { x: 0, y: -50, w: 16, len: 32 },
        { x: 64, y: -46, w: 14, len: 28 },
      ],
    },
    leviathan_sub: {
      core: { x: 0, y: 6, r: 22, colorP1: "#38bdf8", colorP2: "#22d3ee" },
      thrusters: [
        { x: -66, y: -42, w: 12, len: 24 },
        { x: 66, y: -42, w: 12, len: 24 },
      ],
    },
    eclipse_emperor: {
      core: { x: 0, y: 4, r: 26, colorP1: "#c084fc", colorP2: "#f43f5e" },
      thrusters: [
        { x: -54, y: -48, w: 13, len: 30 },
        { x: 54, y: -48, w: 13, len: 30 },
      ],
    },
  };

  function drawBossCoreAndThrusters(c, boss, timeSec, phaseNum) {
    if (boss.submerged || boss.state === "dying") return;
    const anchor = BOSS_FX_ANCHORS[boss.def.id] || BOSS_FX_ANCHORS.iron_dreadnought;
    const isP2 = phaseNum >= 2;
    const isRush = boss.aiState === "rush_in" || boss.aiState === "rush_prep";
    const boost = (isP2 ? 1.25 : 1.0) * (isRush ? 1.55 : 1.0);

    // 추진기 불꽃 (상단 후방으로 뿜어지는 아케이드 애프터버너)
    for (let i = 0; i < anchor.thrusters.length; i++) {
      const t = anchor.thrusters[i];
      const flick = 0.8 + Math.sin(timeSec * 58 + i * 2.1) * 0.2;
      const len = t.len * boost * flick;
      const w = t.w * (isRush ? 1.2 : 1.0);
      c.save();
      c.globalCompositeOperation = "lighter";
      const g = c.createLinearGradient(t.x, t.y, t.x, t.y - len);
      g.addColorStop(0, "rgba(255, 255, 255, 0.92)");
      g.addColorStop(0.35, isP2 ? "rgba(56, 189, 248, 0.85)" : "rgba(251, 146, 60, 0.85)");
      g.addColorStop(1, "rgba(239, 68, 68, 0)");
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(t.x - w * 0.5, t.y);
      c.lineTo(t.x + w * 0.5, t.y);
      c.lineTo(t.x, t.y - len);
      c.closePath();
      c.fill();
      c.restore();
    }

    // 보스 코어 맥동 네온 글로우 (shadowBlur 미사용, radialGradient + lighter)
    const core = anchor.core;
    const chargeBoost = boss.chargeProgress > 0 ? 1 + boss.chargeProgress * 1.1 : 1;
    const pulse = (0.86 + Math.sin(timeSec * (isP2 ? 14 : 8)) * 0.14) * chargeBoost;
    const r = core.r * (isP2 ? 1.22 : 0.95) * pulse;
    const col = isP2 ? core.colorP2 : core.colorP1;

    c.save();
    c.globalCompositeOperation = "lighter";
    const cg = c.createRadialGradient(core.x, core.y, 1, core.x, core.y, r);
    cg.addColorStop(0, "rgba(255, 255, 255, 0.78)");
    cg.addColorStop(0.38, col);
    cg.addColorStop(1, "rgba(0, 0, 0, 0)");
    c.globalAlpha = boss.chargeProgress > 0 ? 0.88 : isP2 ? 0.58 : 0.42;
    c.fillStyle = cg;
    c.beginPath();
    c.arc(core.x, core.y, r, 0, TWO_PI);
    c.fill();
    c.restore();
  }

  function drawBossChargeTelegraph(boss, timeSec) {
    if (boss.aiState !== "charge_prep" || boss.chargeProgress <= 0) return;
    const prog = boss.chargeProgress;
    const cx = boss.x;
    const cy = boss.y + 12;

    // 코어에 모이는 에너지 수렴 링 & 빛
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const ringR = Math.max(6, (1 - prog) * 52 + 8);
    ctx.strokeStyle = boss.chargeMode === "laser" ? "#f43f5e" : "#fde047";
    ctx.lineWidth = 2.2;
    ctx.globalAlpha = 0.45 + prog * 0.55;
    ctx.beginPath();
    ctx.arc(cx, cy, ringR, 0, TWO_PI);
    ctx.stroke();

    const coreR = 8 + prog * 18 + Math.sin(timeSec * 40) * 2.5;
    const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, coreR);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.45, boss.chargeMode === "laser" ? "#f43f5e" : "#facc15");
    g.addColorStop(1, "rgba(244, 63, 94, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, coreR, 0, TWO_PI);
    ctx.fill();
    ctx.restore();

    // 고속 집중 탄막용 얇은 붉은 조준선 (레이저 모드는 drawBossCannons에서 붉은 조준선 표시)
    if (boss.chargeMode === "barrage") {
      const ang = boss.chargeAimAngle || Math.PI * 0.5;
      const len = CFG.height + 120;
      const blink = Math.floor(timeSec * 26) % 2 === 0;
      ctx.save();
      ctx.strokeStyle = blink ? "rgba(239, 68, 68, 0.92)" : "rgba(254, 202, 202, 0.55)";
      ctx.lineWidth = 1.4 + prog * 1.4;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(cx, cy + 6);
      ctx.lineTo(cx + Math.cos(ang) * len, cy + 6 + Math.sin(ang) * len);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  function drawBoss(boss, timeSec, player) {
    const bossPrefix = BOSS_SPRITE_PREFIX[boss.def.id] || "boss1";
    const visPhase = boss.visualPhase || (boss.phase >= 2 ? 2 : 1);
    const bossSpriteKey = `${bossPrefix}_${visPhase >= 2 ? "p2" : "p1"}`;
    const bossCell = getSpriteCell(bossSpriteKey, 0, 0);

    // 평시 살아있는 모션: 미세 상하 부유 + 크기 맥동(1.00~1.02) + 이동 기울기(±5도) + 사격 반동 + 변신 팝 스케일
    const isTransforming = boss.transformTimer > 0;
    const isDying = boss.state === "dying";
    const hoverY = isTransforming || isDying ? 0 : Math.sin(timeSec * 3.1) * 3.2;
    const breathScale = isTransforming || isDying ? 1.0 : 1.01 + Math.sin(timeSec * 4.2) * 0.01;
    const popScale = boss.transformPopScale || 1.0;
    const totalScale = breathScale * popScale;
    const recoilY = boss.recoilY || 0;
    const tilt = isTransforming || isDying ? 0 : boss.tilt || 0;

    let shakeX = 0;
    let shakeY = 0;
    if (isTransforming && !boss.transformSwapped) {
      const intensity = 5 + (boss.phase2Anim || 0) * 10;
      shakeX = (Math.random() - 0.5) * intensity * 2;
      shakeY = (Math.random() - 0.5) * intensity * 1.5;
    } else if (isDying) {
      shakeX = (Math.random() - 0.5) * 14;
      shakeY = (Math.random() - 0.5) * 10;
    }

    const drawX = boss.x + shakeX;
    const drawY = boss.y + hoverY + recoilY + shakeY;

    if (bossCell) {
      const flash = boss.hitFlash > 0;
      ctx.save();
      // ST.4 레비아탄 잠수 시 수면 파문 + 반투명 처리
      if (boss.submerged) {
        const pulse = (timeSec * 2.2) % 1;
        ctx.strokeStyle = `rgba(186, 230, 253, ${(0.55 * (1 - pulse)).toFixed(2)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(boss.x, boss.y, 68 + pulse * 54, 34 + pulse * 26, 0, 0, TWO_PI);
        ctx.stroke();
      }

      const targetW = Math.max(boss.def.width * 1.06, 230);
      const targetH = Math.max(boss.def.height * 1.85, 200);

      // 공중 보스 실루엣 그림자 투영 (고도감)
      const isAirBoss = boss.def.id === "sky_citadel" || boss.def.id === "eclipse_emperor";
      if (isAirBoss && !boss.submerged) {
        ctx.save();
        ctx.translate(drawX + 18, drawY + 24);
        if (tilt) ctx.rotate(tilt);
        if (totalScale !== 1) ctx.scale(totalScale * 0.92, totalScale * 0.92);
        drawTrimmedCell(ctx, bossCell, 0, 0, targetW, targetH, {
          shadowOnly: true,
          shadowAlpha: 0.32,
        });
        ctx.restore();
      }

      ctx.translate(drawX, drawY);
      if (tilt) ctx.rotate(tilt);
      if (totalScale !== 1) ctx.scale(totalScale, totalScale);

      // 추진기 불꽃은 본체 뒤 레이어에 먼저 그림
      drawBossCoreAndThrusters(ctx, boss, timeSec, visPhase);

      const rig = boss.def.rig || {
        wingPartKind: "turret",
        wingPodSize: 56,
        armOffsetX: 68,
        armOffsetY: 12,
        armSize: 78,
        shieldOffsetX: 54,
        shieldOffsetY: -10,
        coreOffsetY: 22,
        coreSize: 66,
      };
      const wingOpen = boss.wingOpen || 0;
      const coreExtend = boss.coreExtend || 0;
      const armSwingL = boss.armSwingL || 0;
      const armSwingR = boss.armSwingR || 0;
      const cannonRecoil = boss.cannonRecoil || 0;
      const muzzleCell = getSpriteCell("bullets_player", Math.floor(timeSec * 28) % 2, 2);

      // v7.0 레이어 1: 2페이즈 전개형 좌/우 다관절 기계 암 (boss_parts_sheet col 2, row 0)
      if (!boss.submerged && wingOpen > 0.04) {
        const armCell = getSpriteCell("boss_parts_sheet", 2, 0);
        if (armCell) {
          const armW = (rig.armSize || 78) * (0.72 + wingOpen * 0.32);
          const ax = (rig.armOffsetX || 68) + wingOpen * 22;
          const ay = (rig.armOffsetY || 12) + wingOpen * 16;
          // 좌측 암 (미러링 + 스윙 회전)
          ctx.save();
          ctx.translate(-ax, ay);
          ctx.rotate(armSwingL);
          drawTrimmedCell(ctx, armCell, 0, armW * 0.24, armW, armW, {
            flipX: true,
            flash,
            flashAlpha: 0.34,
          });
          ctx.restore();
          // 우측 암
          ctx.save();
          ctx.translate(ax, ay);
          ctx.rotate(armSwingR);
          drawTrimmedCell(ctx, armCell, 0, armW * 0.24, armW, armW, {
            flash,
            flashAlpha: 0.34,
          });
          ctx.restore();
        }
      }

      // v7.0 레이어 2: 본체 스프라이트 (순백 뭉개짐 폐기 → 가산 하이라이트 플래시로 디테일 100% 유지)
      const transformFlash = isTransforming && !boss.transformSwapped && Math.floor(timeSec * 24) % 2 === 0;
      const dyingFlash = isDying && Math.floor(timeSec * 22) % 2 === 0;
      drawTrimmedCell(ctx, bossCell, 0, 0, targetW, targetH, {
        alpha: boss.submerged ? 0.34 : 1,
        flash: flash || transformFlash || dyingFlash,
        flashAlpha: dyingFlash ? 0.58 : transformFlash ? 0.52 : 0.34,
        flashBoost: transformFlash || dyingFlash,
      });

      // v7.0 레이어 3: 2페이즈 슬라이드 개방형 어깨 장갑판 (boss_parts_sheet col 2, row 1)
      if (!boss.submerged && !isDying && wingOpen > 0.05) {
        const shieldCell = getSpriteCell("boss_parts_sheet", 2, 1);
        if (shieldCell) {
          const sx = (rig.shieldOffsetX || 54) + wingOpen * 28;
          const sy = (rig.shieldOffsetY || -10) - wingOpen * 10;
          const sSize = 48;
          drawTrimmedCell(ctx, shieldCell, -sx, sy, sSize, sSize, {
            rotate: -wingOpen * 0.28,
            flipX: true,
            flash,
            flashAlpha: 0.3,
          });
          drawTrimmedCell(ctx, shieldCell, sx, sy, sSize, sSize, {
            rotate: wingOpen * 0.28,
            flash,
            flashAlpha: 0.3,
          });
        }
      }

      // v5.0 2페이즈 변신 순간 화이트 쇼크웨이브 링
      if (isTransforming && boss.transformSwapped && boss.transformTimer > 0) {
        const tp = 1 - Math.min(1, boss.transformTimer / 0.55);
        const sr = 28 + tp * 145;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - tp);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = Math.max(1.5, 9 * (1 - tp));
        ctx.beginPath();
        ctx.arc(0, 0, sr, 0, TWO_PI);
        ctx.stroke();
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = Math.max(1, 4 * (1 - tp));
        ctx.beginPath();
        ctx.arc(0, 0, sr * 0.82, 0, TWO_PI);
        ctx.stroke();
        ctx.restore();
      }

      // v7.0 레이어 4: 1페이즈 도트 회전 포탑/엔진 포드 & 파괴 시 파손 크레이터 (벡터 포탑 완전 폐기!)
      if (!boss.submerged && !isDying && boss.parts && boss.parts.length > 0) {
        const craterCell = getSpriteCell("boss_parts_sheet", 1, 1);
        const turretCell = getSpriteCell("boss_parts_sheet", 0, 1);
        const leftWingCell = getSpriteCell("boss_parts_sheet", 0, 0);
        const rightWingCell = getSpriteCell("boss_parts_sheet", 1, 0);
        const isWingPod = rig.wingPartKind === "wing_pod";
        const partSz = rig.wingPodSize || 56;

        for (let pi = 0; pi < boss.parts.length; pi++) {
          const part = boss.parts[pi];
          const px = (part.def && part.def.offsetX) || part.offsetX || 0;
          const py = (part.def && part.def.offsetY) || part.offsetY || 0;
          const isLeft = px < 0;

          if (part.alive) {
            const aim = player
              ? Math.atan2(player.y - (drawY + py), player.x - (drawX + px))
              : Math.PI * 0.5;
            const recoilShift = part.recoil || 0;
            const partCell = isWingPod ? (isLeft ? leftWingCell : rightWingCell) : turretCell;
            if (partCell) {
              // 도트 포탑은 아래쪽(+Y, Math.PI/2)을 향하므로 (aim - PI/2)로 정밀 조준 회전
              const rot = isWingPod ? Math.max(-0.24, Math.min(0.24, (aim - Math.PI * 0.5) * 0.35)) : aim - Math.PI * 0.5;
              const rx = px - Math.cos(aim) * recoilShift;
              const ry = py - Math.sin(aim) * recoilShift;
              drawTrimmedCell(ctx, partCell, rx, ry, partSz, partSz, {
                rotate: rot,
                flash: (part.hitFlash || 0) > 0,
                flashAlpha: 0.42,
              });
              if (recoilShift > 2.2 && muzzleCell) {
                const mx = rx + Math.cos(aim) * (partSz * 0.46);
                const my = ry + Math.sin(aim) * (partSz * 0.46);
                ctx.save();
                ctx.globalCompositeOperation = "lighter";
                drawTrimmedCell(ctx, muzzleCell, mx, my, 24, 24, { rotate: aim });
                ctx.restore();
              }
            }
          } else {
            // 파괴된 부위: 도트 파손 기계 크레이터 + 화염 + 스파크 + 상승 흑연 연기
            if (craterCell) {
              drawTrimmedCell(ctx, craterCell, px, py, 44, 44, { flipX: !isLeft });
            }
            const fPulse = 0.78 + Math.sin(timeSec * 24 + pi * 2.3) * 0.25;
            ctx.save();
            ctx.globalCompositeOperation = "lighter";
            ctx.fillStyle = "rgba(234, 88, 12, 0.72)";
            ctx.beginPath();
            ctx.arc(px, py, 8.5 * fPulse, 0, TWO_PI);
            ctx.fill();
            ctx.fillStyle = "rgba(254, 240, 138, 0.88)";
            ctx.beginPath();
            ctx.arc(px, py - 1, 4.2 * fPulse, 0, TWO_PI);
            ctx.fill();
            ctx.restore();
            // 상승 흑연 연기
            const smokeCycle = (timeSec * 2.2 + pi * 0.37) % 1;
            ctx.fillStyle = `rgba(20, 24, 34, ${(0.56 * (1 - smokeCycle)).toFixed(2)})`;
            ctx.beginPath();
            ctx.arc(px + Math.sin(timeSec * 5 + pi) * 4, py - smokeCycle * 26, 6 + smokeCycle * 12, 0, TWO_PI);
            ctx.fill();
            // 주기적 전기 스파크
            if (Math.sin(timeSec * 28 + pi * 4.1) > 0.56) {
              ctx.strokeStyle = "#fef08a";
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.moveTo(px - 8, py - 2);
              ctx.lineTo(px, py + 4);
              ctx.lineTo(px + 9, py - 5);
              ctx.stroke();
            }
          }
        }
      }

      // v7.0 레이어 5: 2페이즈 돌출형 중앙 대구경 코어 주포 (boss_parts_sheet col 3, row 0)
      if (!boss.submerged && !isDying && coreExtend > 0.08) {
        const coreCannonCell = getSpriteCell("boss_parts_sheet", 3, 0);
        if (coreCannonCell) {
          const cy = (rig.coreOffsetY || 22) - 14 + coreExtend * 18 - cannonRecoil;
          const cSz = (rig.coreSize || 66) * (0.8 + coreExtend * 0.22);
          drawTrimmedCell(ctx, coreCannonCell, 0, cy, cSz, cSz, {
            flash,
            flashAlpha: 0.38,
          });
          if (cannonRecoil > 2.5 && muzzleCell) {
            ctx.save();
            ctx.globalCompositeOperation = "lighter";
            drawTrimmedCell(ctx, muzzleCell, 0, cy + cSz * 0.45, 36, 36);
            ctx.restore();
          }
        }
      }

      // 체력 45% 이하 보스 갑판 위 추가 파손 화재 연출
      if (!boss.submerged && !isDying && boss.hp < boss.maxHp * 0.45) {
        const fireCount = boss.hp < boss.maxHp * 0.22 ? 3 : 1;
        for (let fi = 0; fi < fireCount; fi++) {
          const fx = (fi === 0 ? -24 : fi === 1 ? 26 : 0) + Math.sin(timeSec * 4 + fi) * 2;
          const fy = fi === 2 ? -14 : 6;
          const fp = 0.75 + Math.sin(timeSec * 22 + fi * 1.9) * 0.25;
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.fillStyle = "rgba(249, 115, 22, 0.68)";
          ctx.beginPath();
          ctx.arc(fx, fy, 7.5 * fp, 0, TWO_PI);
          ctx.fill();
          ctx.fillStyle = "rgba(254, 249, 195, 0.85)";
          ctx.beginPath();
          ctx.arc(fx, fy, 3.6 * fp, 0, TWO_PI);
          ctx.fill();
          ctx.restore();
        }
      }

      // 코어 맥동 네온 글로우를 본체 위에도 은은하게 덧그림
      if (!boss.submerged && !isDying) {
        const anchor = BOSS_FX_ANCHORS[boss.def.id] || BOSS_FX_ANCHORS.iron_dreadnought;
        const core = anchor.core;
        const isP2 = visPhase >= 2;
        const pulse = 0.85 + Math.sin(timeSec * (isP2 ? 14 : 8)) * 0.15;
        const r = core.r * (isP2 ? 0.95 : 0.72) * pulse * (1 + (boss.chargeProgress || 0) * 0.8);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const cg = ctx.createRadialGradient(core.x, core.y, 1, core.x, core.y, r);
        cg.addColorStop(0, "rgba(255, 255, 255, 0.75)");
        cg.addColorStop(0.42, isP2 ? core.colorP2 : core.colorP1);
        cg.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.globalAlpha = boss.chargeProgress > 0 ? 0.85 : isP2 ? 0.55 : 0.36;
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(core.x, core.y, r, 0, TWO_PI);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    } else {
      // 폴백: 기존 도형 보스 렌더러
      if (boss.phase >= 2 && boss.phase2Anim > 0.02 && !boss.submerged) {
        const spread = boss.phase2Anim * 24;
        ctx.save();
        ctx.translate(drawX, drawY);
        [-1, 1].forEach((side) => {
          const ax = side * (boss.def.width * 0.36 + spread);
          ctx.fillStyle = "#334155";
          ctx.strokeStyle = "#facc15";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.roundRect(ax - 12, -10, 24, 34, 4);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#ef4444";
          ctx.fillRect(ax - 4, 20, 8, 9);
        });
        ctx.restore();
      }

      if (boss.def.id === "armored_train") {
        drawArmoredTrainBoss(boss, timeSec, player);
      } else if (boss.def.id === "sky_citadel") {
        drawSkyCitadelBoss(boss, timeSec, player);
      } else if (boss.def.id === "leviathan_sub") {
        drawLeviathanSubBoss(boss, timeSec, player);
      } else if (boss.def.id === "eclipse_emperor") {
        drawEclipseEmperorBoss(boss, timeSec, player);
      } else {
        drawDreadnoughtBoss(boss, timeSec, player);
      }
    }

    // 등장 중 경고 표시 (화면 상단 밖에서 내려오는 동안 무적 경고)
    if (boss.state === "enter") {
      const blink = Math.floor(timeSec * 12) % 2 === 0;
      ctx.save();
      ctx.textAlign = "center";
      ctx.font = '900 10px "Courier New", monospace';
      ctx.fillStyle = blink ? "#ef4444" : "#fef08a";
      ctx.fillText("⚠ WARNING · BOSS APPROACHING ⚠", CFG.width * 0.5, Math.max(74, boss.y + 72));
      ctx.restore();
    }

    // 패턴 B 차징 예고 (에너지 수렴 + 붉은 조준선)
    drawBossChargeTelegraph(boss, timeSec);

    // v3.1 테크니컬 보너스 약점 발광 코어 & 회전 조준 링 (변신 및 무적 완료 후 2.2초)
    if (
      boss.phase === 2 &&
      boss.transformTimer <= 0 &&
      boss.invuln <= 0 &&
      boss.techWindow > 0 &&
      !boss.techTriggered &&
      !boss.submerged
    ) {
      ctx.save();
      ctx.translate(boss.x, boss.y + 8);
      const pulse = 0.75 + Math.sin(timeSec * 24) * 0.25;
      ctx.fillStyle = `rgba(56, 189, 248, ${(0.35 * pulse).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(0, 0, 28, 0, TWO_PI);
      ctx.fill();
      ctx.rotate(timeSec * 5);
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2.2;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, TWO_PI);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#e0f2fe";
      ctx.beginPath();
      ctx.arc(0, 0, 9 * pulse, 0, TWO_PI);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.textAlign = "center";
      ctx.font = '900 9px "Courier New", monospace';
      ctx.fillStyle = "#7dd3fc";
      ctx.fillText("TECH CHANCE!", boss.x, boss.y + 44);
      ctx.restore();
    }

    drawBossCannons(boss, timeSec);
  }

  // Stage 4 보스: 초대형 쇄빙 잠수항모 (LEVIATHAN SUB)
  function drawLeviathanSubBoss(boss, timeSec, player) {
    const flash = boss.hitFlash > 0;
    ctx.save();
    ctx.translate(boss.x, boss.y);
    if (boss.submerged) {
      ctx.globalAlpha = 0.34;
      // 잠수 중 수면 파문 링
      ctx.strokeStyle = "rgba(186, 230, 253, 0.7)";
      ctx.lineWidth = 2;
      const r = 46 + ((timeSec * 45) % 40);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.8, r * 0.7, 0, 0, TWO_PI);
      ctx.stroke();
    } else {
      drawShipWake(-78, 36, 28, 56, timeSec, 0.45);
      drawShipWake(78, 36, 28, 56, timeSec, 0.45);
    }

    // 잠수함 쌍동선 외곽 장갑
    const hullGrad = ctx.createLinearGradient(-130, 0, 130, 0);
    hullGrad.addColorStop(0, flash ? "#ffffff" : "#1e293b");
    hullGrad.addColorStop(0.5, flash ? "#e0f2fe" : "#334155");
    hullGrad.addColorStop(1, flash ? "#ffffff" : "#1e293b");
    ctx.fillStyle = hullGrad;
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 56);
    ctx.lineTo(126, 22);
    ctx.lineTo(132, -32);
    ctx.lineTo(90, -52);
    ctx.lineTo(-90, -52);
    ctx.lineTo(-132, -32);
    ctx.lineTo(-126, 22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 중앙 갑판 개방 (2페이즈)
    const open = boss.phase >= 2 ? boss.phase2Anim : 0;
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(-38, -24, 76, 54);
    if (open > 0.05) {
      const pulse = 0.8 + Math.sin(timeSec * 14) * 0.2;
      const cg = ctx.createRadialGradient(0, 4, 4, 0, 4, 30 * open);
      cg.addColorStop(0, "#ffffff");
      cg.addColorStop(0.45, "#38bdf8");
      cg.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(0, 4, 30 * open * pulse, 0, TWO_PI);
      ctx.fill();
    }
    // 좌우 슬라이딩 갑판 도어
    const slide = open * 28;
    ctx.fillStyle = "#475569";
    ctx.fillRect(-38 - slide, -24, 38, 54);
    ctx.fillRect(slide, -24, 38, 54);

    // 좌우 미사일 사일로 부위
    boss.parts.forEach((pt) => {
      const ox = pt.def.offsetX;
      const oy = pt.def.offsetY;
      if (pt.alive) {
        const aim = player ? Math.atan2(player.y - (boss.y + oy), player.x - (boss.x + ox)) : Math.PI * 0.5;
        drawBossTurret(ctx, ox, oy, aim, pt.hitFlash > 0);
      } else {
        ctx.fillStyle = "#0f172a";
        ctx.beginPath();
        ctx.arc(ox, oy, 15, 0, TWO_PI);
        ctx.fill();
      }
    });

    ctx.restore();
  }

  // Stage 5 최종 진보스: 3페이즈 변신 궤도 요새 (ECLIPSE EMPEROR)
  function drawEclipseEmperorBoss(boss, timeSec, player) {
    const flash = boss.hitFlash > 0;
    const p2 = boss.phase >= 2 ? boss.phase2Anim : 0;
    const p3 = boss.phase >= 3 ? boss.phase3Anim : 0;

    ctx.save();
    ctx.translate(boss.x, boss.y);

    // Phase 3 최종 이클립스 에너지 헤일로 & 광익
    if (p3 > 0.05) {
      ctx.save();
      ctx.rotate(timeSec * 1.4);
      ctx.strokeStyle = `rgba(244, 63, 94, ${(0.55 * p3).toFixed(2)})`;
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, 96 * p3, 0, TWO_PI);
      ctx.stroke();
      ctx.restore();

      // 에너지 광익 2쌍
      [-1, 1].forEach((dir) => {
        const wg = ctx.createLinearGradient(0, 0, dir * 145, -35);
        wg.addColorStop(0, "rgba(253, 224, 71, 0.7)");
        wg.addColorStop(0.5, "rgba(192, 132, 252, 0.45)");
        wg.addColorStop(1, "rgba(244, 63, 94, 0)");
        ctx.fillStyle = wg;
        ctx.beginPath();
        ctx.moveTo(dir * 26, -8);
        ctx.lineTo(dir * (128 * p3 + 20), -46);
        ctx.lineTo(dir * (112 * p3 + 16), 24);
        ctx.closePath();
        ctx.fill();
      });
    }

    // Phase 1 요새 날개 (Phase 2 변신 시 뒤로 접히며 메카닉 어깨 장갑으로 변형)
    const wingSpread = 1 - p2 * 0.35;
    ctx.fillStyle = flash ? "#ffffff" : "#1e1b4b";
    ctx.strokeStyle = p3 > 0.1 ? "#f43f5e" : "#c084fc";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, 56 - p2 * 10);
    ctx.lineTo(136 * wingSpread, 12 + p2 * 22);
    ctx.lineTo(118 * wingSpread, -46);
    ctx.lineTo(36, -34 - p2 * 14);
    ctx.lineTo(-36, -34 - p2 * 14);
    ctx.lineTo(-118 * wingSpread, -46);
    ctx.lineTo(-136 * wingSpread, 12 + p2 * 22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Phase 2/3 인간형 메카닉 코어 & 양팔 캐논 전개
    if (p2 > 0.05) {
      const armOut = 48 + p2 * 26;
      ctx.fillStyle = flash ? "#ffffff" : "#312e81";
      ctx.strokeStyle = "#fde047";
      ctx.lineWidth = 1.8;
      // 좌/우 메카닉 암
      ctx.fillRect(-armOut - 14, -10, 20, 52 * p2);
      ctx.strokeRect(-armOut - 14, -10, 20, 52 * p2);
      ctx.fillRect(armOut - 6, -10, 20, 52 * p2);
      ctx.strokeRect(armOut - 6, -10, 20, 52 * p2);
      // 중앙 메카닉 흉부 장갑
      ctx.beginPath();
      ctx.moveTo(0, 44);
      ctx.lineTo(32, 8);
      ctx.lineTo(26, -34);
      ctx.lineTo(-26, -34);
      ctx.lineTo(-32, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // 중앙 리액터 코어
    const coreR = (14 + p2 * 8 + p3 * 6) * (0.9 + Math.sin(timeSec * 16) * 0.12);
    const cg = ctx.createRadialGradient(0, 2, 2, 0, 2, coreR * 1.6);
    cg.addColorStop(0, "#ffffff");
    cg.addColorStop(0.4, p3 > 0.1 ? "#f43f5e" : "#c084fc");
    cg.addColorStop(0.8, p3 > 0.1 ? "#fde047" : "#38bdf8");
    cg.addColorStop(1, "rgba(192, 132, 252, 0)");
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(0, 2, coreR * 1.6, 0, TWO_PI);
    ctx.fill();

    // 1페이즈 좌우 궤도 주포
    boss.parts.forEach((pt) => {
      const ox = pt.def.offsetX;
      const oy = pt.def.offsetY;
      if (pt.alive) {
        const aim = player ? Math.atan2(player.y - (boss.y + oy), player.x - (boss.x + ox)) : Math.PI * 0.5;
        drawBossTurret(ctx, ox, oy, aim, pt.hitFlash > 0);
      } else if (boss.phase === 1) {
        ctx.fillStyle = "#0f172a";
        ctx.beginPath();
        ctx.arc(ox, oy, 16, 0, TWO_PI);
        ctx.fill();
      }
    });

    ctx.restore();
  }

  function drawBossCannons(boss, timeSec) {
    if (!boss.cannon) return;
    const cn = boss.cannon;
    const offsets = cn.offsetsX || [0];
    const beamTop = boss.y + 18;
    const beamH = CFG.height - beamTop;

    for (let i = 0; i < offsets.length; i++) {
      const bx = boss.x + offsets[i];
      if (cn.age < cn.telegraph) {
        const prog = Math.min(1, cn.age / Math.max(0.01, cn.telegraph));
        const blink = Math.floor(cn.age * 26) % 2 === 0;
        ctx.fillStyle = blink ? "rgba(239, 68, 68, 0.22)" : "rgba(250, 204, 21, 0.12)";
        ctx.fillRect(bx - cn.width * 0.5, beamTop, cn.width, beamH);
        // 중앙 얇은 붉은 조준선 (텔래그래프)
        ctx.strokeStyle = blink ? "#ef4444" : "#fecaca";
        ctx.lineWidth = 1.6 + prog * 1.4;
        ctx.beginPath();
        ctx.moveTo(bx, beamTop);
        ctx.lineTo(bx, CFG.height);
        ctx.stroke();
        // 양쪽 폭 경계 점선
        ctx.strokeStyle = "rgba(239, 68, 68, 0.72)";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(bx - cn.width * 0.5, beamTop);
        ctx.lineTo(bx - cn.width * 0.5, CFG.height);
        ctx.moveTo(bx + cn.width * 0.5, beamTop);
        ctx.lineTo(bx + cn.width * 0.5, CFG.height);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        const wobble = Math.sin(timeSec * 52 + i) * 3.5;
        const w = cn.width + wobble;
        ctx.fillStyle = "rgba(239, 68, 68, 0.42)";
        ctx.fillRect(bx - w * 0.7, beamTop, w * 1.4, beamH);
        ctx.fillStyle = "#f97316";
        ctx.fillRect(bx - w * 0.5, beamTop, w, beamH);
        ctx.fillStyle = "#fef9c3";
        ctx.fillRect(bx - w * 0.24, beamTop, w * 0.48, beamH);
        // 발사구 섬광
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(bx, beamTop, w * 0.48, 0, TWO_PI);
        ctx.fill();
      }
    }
  }

  function drawArmoredTrainBoss(boss, timeSec, player) {
    const x = boss.x;
    const y = boss.y;
    const flash = boss.hitFlash > 0;

    ctx.save();
    ctx.translate(x, y);

    // 열차 그림자
    ctx.fillStyle = "rgba(10, 6, 4, 0.5)";
    ctx.fillRect(-130, -24, 264, 58);

    // 객차 연결 커플러
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(-62, -9, 124, 18);
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-62, -9, 124, 18);

    // 중앙 기관차 본체
    ctx.fillStyle = flash ? "#ffffff" : drawMetalGrad(ctx, -56, -32, 56, 32, "#475569", "#78716c", "#1c1917");
    ctx.beginPath();
    ctx.roundRect(-54, -30, 108, 60, 6);
    ctx.fill();
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2;
    ctx.stroke();

    if (!flash) {
      // 기관차 상판 장갑 + 경고 줄무늬
      ctx.fillStyle = "#292524";
      ctx.fillRect(-46, -22, 92, 44);
      ctx.fillStyle = "#d97706";
      ctx.fillRect(-52, 22, 104, 4);
      ctx.fillRect(-52, -26, 104, 4);

      // 양옆 증기 배기구
      [-40, 40].forEach((ex) => {
        ctx.fillStyle = "#0f172a";
        ctx.beginPath();
        ctx.arc(ex, -14, 5, 0, TWO_PI);
        ctx.fill();
        ctx.strokeStyle = "#94a3b8";
        ctx.lineWidth = 1.4;
        ctx.stroke();
      });
    }

    // 2페이즈 기관차 레일포 코어 개방
    const openAmt = boss.phase === 1 ? 0 : Math.min(1, boss.phase2Anim || 1);
    if (openAmt > 0.02) {
      ctx.fillStyle = "#090d16";
      ctx.fillRect(-32, -18, 64, 38);
      ctx.strokeStyle = "#475569";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-32, -18, 64, 38);

      const pulse = 0.8 + Math.sin(timeSec * 18) * 0.2;
      // 거대 레일포 포신
      ctx.fillStyle = "#64748b";
      ctx.fillRect(-10, 4, 20, 26 * openAmt);
      ctx.strokeStyle = "#0f172a";
      ctx.strokeRect(-10, 4, 20, 26 * openAmt);

      // 발광 원자로 코어
      const aura = ctx.createRadialGradient(0, 0, 3, 0, 0, 28);
      aura.addColorStop(0, `rgba(254, 240, 138, ${0.9 * pulse})`);
      aura.addColorStop(0.5, `rgba(239, 68, 68, ${0.6 * pulse})`);
      aura.addColorStop(1, "rgba(239, 68, 68, 0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, 28, 0, TWO_PI);
      ctx.fill();

      ctx.fillStyle = flash ? "#ffffff" : "#ef4444";
      ctx.beginPath();
      ctx.arc(0, 0, 12 * (0.6 + openAmt * 0.4), 0, TWO_PI);
      ctx.fill();
      ctx.fillStyle = "#fef9c3";
      ctx.beginPath();
      ctx.arc(0, 0, 6 * (0.6 + openAmt * 0.4), 0, TWO_PI);
      ctx.fill();
    }

    // 좌우 슬라이드 기관차 상판 해치
    const slide = openAmt * 26;
    if (openAmt < 0.98) {
      [-1, 1].forEach((side) => {
        const dx = side === -1 ? -30 - slide : slide;
        ctx.fillStyle = flash ? "#ffffff" : drawMetalGrad(ctx, dx, -18, dx + 30, 18, "#78716c", "#a8a29e", "#44403c");
        ctx.fillRect(dx, -18, 30, 36);
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(dx, -18, 30, 36);
        if (!flash) {
          ctx.fillStyle = "#b91c1c";
          ctx.fillRect(dx + (side === -1 ? 14 : 6), -4, 10, 8);
        }
      });
    }

    // 좌/우 부위 파괴 포탑 객차
    boss.parts.forEach((pt) => {
      const px = pt.def.offsetX;
      const py = pt.def.offsetY;
      // 객차 차체
      ctx.fillStyle = pt.hitFlash > 0 ? "#ffffff" : pt.alive ? "#57534e" : "#1c1917";
      ctx.beginPath();
      ctx.roundRect(px - 32, py - 24, 64, 48, 5);
      ctx.fill();
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 1.8;
      ctx.stroke();

      if (pt.alive) {
        const aim = player ? Math.atan2(player.y - (y + py), player.x - (x + px)) : Math.PI * 0.5;
        drawBossTurret(ctx, px, py, aim, pt.hitFlash > 0);
        if (pt.hp < pt.maxHp) {
          const bw = 34;
          ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
          ctx.fillRect(px - bw * 0.5, py - 30, bw, 4);
          ctx.fillStyle = "#f97316";
          ctx.fillRect(px - bw * 0.5, py - 30, bw * Math.max(0, pt.hp / pt.maxHp), 4);
        }
      } else {
        // 파괴된 객차 잔해
        ctx.fillStyle = "#090d16";
        ctx.beginPath();
        ctx.arc(px, py, 15, 0, TWO_PI);
        ctx.fill();
        ctx.strokeStyle = "#44403c";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    });

    ctx.restore();
  }

  function drawSkyCitadelBoss(boss, timeSec, player) {
    const x = boss.x;
    const y = boss.y;
    const flash = boss.hitFlash > 0;

    ctx.save();
    ctx.translate(x, y);

    // 1) 거대 전익기 하부 그림자
    ctx.fillStyle = "rgba(10, 6, 20, 0.42)";
    ctx.beginPath();
    ctx.moveTo(0, 62);
    ctx.lineTo(142, 6);
    ctx.lineTo(126, -38);
    ctx.lineTo(36, -54);
    ctx.lineTo(-36, -54);
    ctx.lineTo(-126, -38);
    ctx.lineTo(-142, 6);
    ctx.closePath();
    ctx.fill();

    // 2) 초대형 전익기 동체 (Flying Wing)
    ctx.beginPath();
    ctx.moveTo(0, 52);
    ctx.lineTo(44, 34);
    ctx.lineTo(138, 2);
    ctx.lineTo(124, -36);
    ctx.lineTo(46, -48);
    ctx.lineTo(0, -54);
    ctx.lineTo(-46, -48);
    ctx.lineTo(-124, -36);
    ctx.lineTo(-138, 2);
    ctx.lineTo(-44, 34);
    ctx.closePath();
    ctx.fillStyle = flash ? "#ffffff" : drawMetalGrad(ctx, -138, -40, 138, 40, "#312e81", "#64748b", "#1e1b4b");
    ctx.fill();
    ctx.strokeStyle = "#020617";
    ctx.lineWidth = 2.2;
    ctx.stroke();

    if (!flash) {
      // 내부 장갑 패널 & 진홍색 에이스 도색
      ctx.strokeStyle = "rgba(15, 23, 42, 0.55)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-126, -12);
      ctx.lineTo(126, -12);
      ctx.moveTo(-88, -38);
      ctx.lineTo(-64, 24);
      ctx.moveTo(88, -38);
      ctx.lineTo(64, 24);
      ctx.stroke();

      ctx.fillStyle = "#dc2626";
      ctx.beginPath();
      ctx.moveTo(-118, -18);
      ctx.lineTo(-96, -22);
      ctx.lineTo(-86, 4);
      ctx.lineTo(-110, 6);
      ctx.closePath();
      ctx.moveTo(118, -18);
      ctx.lineTo(96, -22);
      ctx.lineTo(86, 4);
      ctx.lineTo(110, 6);
      ctx.closePath();
      ctx.fill();

      // 양 날개 쌍둥이 레이저 발사구 포드
      [-86, 86].forEach((lx) => {
        ctx.fillStyle = "#1e293b";
        ctx.fillRect(lx - 10, 22, 20, 12);
        ctx.fillStyle = "#f97316";
        ctx.fillRect(lx - 6, 30, 12, 4);
      });
    }

    // 3) 2페이즈 중앙 붉은 원자로 코어 개방
    const openAmt = boss.phase === 1 ? 0 : Math.min(1, boss.phase2Anim || 1);
    if (openAmt > 0.02) {
      ctx.fillStyle = "#090d16";
      ctx.beginPath();
      ctx.roundRect(-34, -22, 68, 46, 8);
      ctx.fill();
      ctx.strokeStyle = "#f43f5e";
      ctx.lineWidth = 1.6;
      ctx.stroke();

      const pulse = 0.8 + Math.sin(timeSec * 20) * 0.2;
      const aura = ctx.createRadialGradient(0, 1, 4, 0, 1, 40);
      aura.addColorStop(0, `rgba(255, 255, 255, ${0.9 * pulse})`);
      aura.addColorStop(0.35, `rgba(244, 63, 94, ${0.72 * pulse})`);
      aura.addColorStop(1, "rgba(244, 63, 94, 0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 1, 40, 0, TWO_PI);
      ctx.fill();

      // 회전 원자로 링
      ctx.save();
      ctx.translate(0, 1);
      ctx.rotate(-timeSec * 3.2);
      ctx.strokeStyle = "#fda4af";
      ctx.lineWidth = 2.6;
      ctx.setLineDash([8, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, 20 * (0.6 + openAmt * 0.4), 0, TWO_PI);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      ctx.fillStyle = flash ? "#ffffff" : "#e11d48";
      ctx.beginPath();
      ctx.arc(0, 1, 14 * (0.6 + openAmt * 0.4), 0, TWO_PI);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(0, 1, 6.5 * (0.6 + openAmt * 0.4), 0, TWO_PI);
      ctx.fill();
    }

    // 중앙 장갑판 개방 해치
    const slide = openAmt * 30;
    if (openAmt < 0.98) {
      [-1, 1].forEach((side) => {
        const dx = side === -1 ? -32 - slide : slide;
        ctx.fillStyle = flash ? "#ffffff" : drawMetalGrad(ctx, dx, -22, dx + 32, 22, "#475569", "#94a3b8", "#1e293b");
        ctx.fillRect(dx, -22, 32, 44);
        ctx.strokeStyle = "#020617";
        ctx.lineWidth = 1.6;
        ctx.strokeRect(dx, -22, 32, 44);
      });
      if (!flash && openAmt < 0.2) {
        drawCockpitGlass(ctx, 0, 14, 10, 5.5, "#38bdf8");
      }
    }

    // 4) 양 날개 대형 제트 엔진 2기 (부위 파괴 대상)
    boss.parts.forEach((pt) => {
      const px = pt.def.offsetX;
      const py = pt.def.offsetY;
      if (pt.alive) {
        // 상단 제트 화염
        const jetH = 18 + Math.sin(timeSec * 45 + px) * 5;
        const jg = ctx.createLinearGradient(px, py - 24, px, py - 24 - jetH);
        jg.addColorStop(0, "rgba(255, 255, 255, 0.9)");
        jg.addColorStop(0.4, "rgba(56, 189, 248, 0.85)");
        jg.addColorStop(1, "rgba(56, 189, 248, 0)");
        ctx.fillStyle = jg;
        ctx.beginPath();
        ctx.moveTo(px - 8, py - 22);
        ctx.lineTo(px + 8, py - 22);
        ctx.lineTo(px, py - 24 - jetH);
        ctx.closePath();
        ctx.fill();

        // 제트 엔진 하우징
        ctx.fillStyle = pt.hitFlash > 0 ? "#ffffff" : drawMetalGrad(ctx, px - 15, py - 22, px + 15, py + 18, "#94a3b8", "#475569", "#1e293b");
        ctx.beginPath();
        ctx.roundRect(px - 14, py - 22, 28, 38, 6);
        ctx.fill();
        ctx.strokeStyle = "#020617";
        ctx.lineWidth = 1.6;
        ctx.stroke();

        if (pt.hitFlash <= 0) {
          ctx.fillStyle = "#38bdf8";
          ctx.fillRect(px - 8, py - 6, 16, 10);
          ctx.fillStyle = "#f43f5e";
          ctx.fillRect(px - 6, py + 8, 12, 5);
        }

        if (pt.hp < pt.maxHp) {
          const bw = 34;
          ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
          ctx.fillRect(px - bw * 0.5, py - 30, bw, 4);
          ctx.fillStyle = "#f43f5e";
          ctx.fillRect(px - bw * 0.5, py - 30, bw * Math.max(0, pt.hp / pt.maxHp), 4);
        }
      } else {
        // 파괴된 제트 엔진 분화구
        ctx.fillStyle = "#090d16";
        ctx.beginPath();
        ctx.arc(px, py, 14, 0, TWO_PI);
        ctx.fill();
        ctx.strokeStyle = "#475569";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    });

    ctx.restore();
  }

  function drawDreadnoughtBoss(boss, timeSec, player) {
    const x = boss.x;
    const y = boss.y;
    const flash = boss.hitFlash > 0;

    // 1) 거대 쌍동 전함 V자 항적(포말)
    drawShipWake(x - 86, y - 42, 30, 56, timeSec, 0.52);
    drawShipWake(x + 86, y - 42, 30, 56, timeSec, 0.52);

    ctx.save();
    ctx.translate(x, y);

    // 2) 해수면 그림자
    ctx.fillStyle = "rgba(2, 6, 23, 0.45)";
    ctx.beginPath();
    ctx.roundRect(-114, -44, 58, 104, 12);
    ctx.roundRect(64, -44, 58, 104, 12);
    ctx.roundRect(-62, -28, 130, 74, 6);
    ctx.fill();

    // 3) 좌/우 쌍동 선체 (금속 그라데이션 + 리벳 + 장갑판)
    [-90, 90].forEach((hx) => {
      ctx.beginPath();
      ctx.moveTo(hx, 56);
      ctx.quadraticCurveTo(hx + 28, 42, hx + 27, -40);
      ctx.lineTo(hx + 18, -52);
      ctx.lineTo(hx - 18, -52);
      ctx.lineTo(hx - 27, -40);
      ctx.quadraticCurveTo(hx - 28, 42, hx, 56);
      ctx.closePath();
      ctx.fillStyle = flash ? "#ffffff" : drawMetalGrad(ctx, hx - 28, 0, hx + 28, 0, "#334155", "#64748b", "#1e293b");
      ctx.fill();
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 2;
      ctx.stroke();

      if (!flash) {
        // 내부 갑판
        ctx.fillStyle = drawMetalGrad(ctx, hx - 18, -42, hx + 18, 42, "#475569", "#94a3b8", "#334155");
        ctx.beginPath();
        ctx.roundRect(hx - 17, -40, 34, 82, 6);
        ctx.fill();
        ctx.strokeStyle = "rgba(15, 23, 42, 0.55)";
        ctx.lineWidth = 1;
        ctx.stroke();

        // 철판 패널 라인 & 경고 띠
        ctx.strokeStyle = "rgba(15, 23, 42, 0.4)";
        for (let py = -26; py <= 30; py += 14) {
          ctx.beginPath();
          ctx.moveTo(hx - 16, py);
          ctx.lineTo(hx + 16, py);
          ctx.stroke();
        }
        ctx.fillStyle = "#b91c1c";
        ctx.fillRect(hx - 14, -36, 28, 4);
      }
    });

    // 4) 중앙 연결 갑판
    ctx.fillStyle = flash ? "#ffffff" : drawMetalGrad(ctx, -64, -34, 64, 40, "#334155", "#64748b", "#1e293b");
    ctx.beginPath();
    ctx.roundRect(-64, -34, 128, 72, 6);
    ctx.fill();
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2;
    ctx.stroke();

    if (!flash) {
      ctx.fillStyle = "#475569";
      ctx.fillRect(-56, -26, 112, 56);
      ctx.strokeStyle = "rgba(15,23,42,0.5)";
      ctx.lineWidth = 1;
      ctx.strokeRect(-56, -26, 112, 56);
    }

    // 5) 중앙 함교(1페이즈) -> 갑판 좌우 개방 & 코어 상승(2페이즈)
    const openAmt = boss.phase === 1 ? 0 : Math.min(1, boss.phase2Anim || 1);

    // 내부 기계실 코어 베이 (2페이즈 개방 시 노출)
    if (openAmt > 0.02) {
      ctx.fillStyle = "#090d16";
      ctx.fillRect(-30, -20, 60, 42);
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-30, -20, 60, 42);

      // 붉은 에너지 코어 상승 연출
      const coreScale = 0.55 + openAmt * 0.45;
      const pulse = 0.78 + Math.sin(timeSec * 16) * 0.22;

      ctx.save();
      ctx.translate(0, 1);
      ctx.scale(coreScale, coreScale);

      // 발광 오라
      const aura = ctx.createRadialGradient(0, 0, 4, 0, 0, 34);
      aura.addColorStop(0, `rgba(254, 240, 138, ${0.85 * pulse})`);
      aura.addColorStop(0.45, `rgba(239, 68, 68, ${0.55 * pulse})`);
      aura.addColorStop(1, "rgba(239, 68, 68, 0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, 34, 0, TWO_PI);
      ctx.fill();

      // 회전 기계 링
      ctx.rotate(timeSec * 2.2);
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = 3;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, 19, 0, TWO_PI);
      ctx.stroke();
      ctx.setLineDash([]);

      // 코어 구체
      const coreGrad = ctx.createRadialGradient(-3, -3, 2, 0, 0, 14);
      coreGrad.addColorStop(0, "#ffffff");
      coreGrad.addColorStop(0.4, "#fef08a");
      coreGrad.addColorStop(0.75, flash ? "#ffffff" : "#ef4444");
      coreGrad.addColorStop(1, "#7f1d1d");
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, TWO_PI);
      ctx.fill();
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }

    // 좌우로 갈라지는 중앙 장갑 해치
    const slide = openAmt * 26;
    if (openAmt < 0.98) {
      [-1, 1].forEach((side) => {
        const dx = side === -1 ? -28 - slide : slide;
        ctx.fillStyle = flash ? "#ffffff" : drawMetalGrad(ctx, dx, -18, dx + 28, 20, "#64748b", "#94a3b8", "#334155");
        ctx.fillRect(dx, -18, 28, 38);
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(dx, -18, 28, 38);

        if (!flash) {
          ctx.fillStyle = "#dc2626";
          ctx.fillRect(dx + (side === -1 ? 14 : 4), -4, 10, 6);
        }
      });
    }

    // 6) 좌/우 부위 파괴 주포
    boss.parts.forEach((pt) => {
      const px = pt.def.offsetX;
      const py = pt.def.offsetY;
      if (pt.alive) {
        const aim = player ? Math.atan2(player.y - (y + py), player.x - (x + px)) : Math.PI * 0.5;
        drawBossTurret(ctx, px, py, aim, pt.hitFlash > 0);
        if (pt.hp < pt.maxHp) {
          const bw = 30;
          ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
          ctx.fillRect(px - bw * 0.5, py - 24, bw, 4);
          ctx.fillStyle = "#f97316";
          ctx.fillRect(px - bw * 0.5, py - 24, bw * Math.max(0, pt.hp / pt.maxHp), 4);
        }
      } else {
        // 검게 탄 파괴 포좌
        ctx.fillStyle = "#090d16";
        ctx.beginPath();
        ctx.arc(px, py, 14, 0, TWO_PI);
        ctx.fill();
        ctx.strokeStyle = "#334155";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = "#1e293b";
        ctx.beginPath();
        ctx.arc(px, py, 7, 0, TWO_PI);
        ctx.fill();
      }
    });

    ctx.restore();
  }

  function drawBossTurret(c, x, y, aimAngle, flash) {
    c.save();
    c.translate(x, y);

    // 포좌 베이스
    c.fillStyle = "#1e293b";
    c.beginPath();
    c.arc(0, 0, 15, 0, TWO_PI);
    c.fill();
    c.strokeStyle = "#0f172a";
    c.lineWidth = 1.5;
    c.stroke();

    c.rotate(aimAngle);
    // 쌍열 대구경 포신
    c.fillStyle = flash ? "#ffffff" : "#475569";
    c.fillRect(4, -6.5, 17, 4);
    c.fillRect(4, 2.5, 17, 4);
    c.strokeStyle = "#0f172a";
    c.lineWidth = 1.1;
    c.strokeRect(4, -6.5, 17, 4);
    c.strokeRect(4, 2.5, 17, 4);

    // 포탑 본체
    c.beginPath();
    c.roundRect(-11, -11, 20, 22, 5);
    c.fillStyle = flash ? "#ffffff" : drawMetalGrad(c, -11, -11, 10, 11, "#94a3b8", "#64748b", "#334155");
    c.fill();
    c.stroke();

    if (!flash) {
      c.fillStyle = "#ef4444";
      c.fillRect(-5, -3.5, 8, 7);
    }
    c.restore();
  }

  // ==================== 6. 아이템 (P / B / 반짝이는 금괴 메달 — 오프스크린 베이킹) ====================

  function getBakedItemSprite(key) {
    if (SpriteCache.items[key]) return SpriteCache.items[key];
    let sp = null;
    if (key === "star") {
      sp = makeOffscreen(24, 24, (g) => {
        const s = 6.8;
        g.fillStyle = "rgba(250, 204, 21, 0.35)";
        g.beginPath();
        g.arc(0, 0, s * 1.25, 0, TWO_PI);
        g.fill();
        g.fillStyle = "#fef08a";
        g.strokeStyle = "#f59e0b";
        g.lineWidth = 1.1;
        g.beginPath();
        for (let k = 0; k < 8; k++) {
          const r = k % 2 === 0 ? s : s * 0.42;
          const a = (k * Math.PI) / 4;
          if (k === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        g.closePath();
        g.fill();
        g.stroke();
      });
    } else if (key === "power" || key === "bomb") {
      const isP = key === "power";
      sp = makeOffscreen(28, 28, (g) => {
        g.fillStyle = "#0f172a";
        g.fillRect(-12, -12, 24, 24);
        const grad = g.createLinearGradient(-10, -10, 10, 10);
        if (isP) {
          grad.addColorStop(0, "#fca5a5");
          grad.addColorStop(0.5, "#dc2626");
          grad.addColorStop(1, "#7f1d1d");
        } else {
          grad.addColorStop(0, "#7dd3fc");
          grad.addColorStop(0.5, "#2563eb");
          grad.addColorStop(1, "#1e3a8a");
        }
        g.fillStyle = grad;
        g.fillRect(-10, -10, 20, 20);
        g.strokeStyle = "rgba(255,255,255,0.7)";
        g.lineWidth = 1.2;
        g.strokeRect(-8.5, -8.5, 17, 17);
        g.fillStyle = "#ffffff";
        g.font = '900 13px "Arial Black", sans-serif';
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(isP ? "P" : "B", 0, 1);
      });
    } else if (key === "medal_normal" || key === "medal_peak") {
      const isPeak = key === "medal_peak";
      sp = makeOffscreen(36, 36, (g) => {
        g.fillStyle = "#0f172a";
        g.fillRect(-9, -11, 18, 22);
        const mg = g.createLinearGradient(-7, -9, 7, 9);
        if (isPeak) {
          mg.addColorStop(0, "#ffffff");
          mg.addColorStop(0.45, "#fef08a");
          mg.addColorStop(1, "#f59e0b");
        } else {
          mg.addColorStop(0, "#fef08a");
          mg.addColorStop(0.5, "#eab308");
          mg.addColorStop(1, "#a16207");
        }
        g.fillStyle = mg;
        g.fillRect(-7.2, -9.2, 14.4, 18.4);
        g.strokeStyle = "#854d0e";
        g.lineWidth = 1;
        g.strokeRect(-4.5, -6.2, 9, 12.4);
        if (isPeak) {
          const starR = 14.5;
          g.fillStyle = "rgba(255, 255, 255, 0.92)";
          g.beginPath();
          g.moveTo(0, -starR);
          g.lineTo(2.2, -2.2);
          g.lineTo(starR, 0);
          g.lineTo(2.2, 2.2);
          g.lineTo(0, starR);
          g.lineTo(-2.2, 2.2);
          g.lineTo(-starR, 0);
          g.lineTo(-2.2, -2.2);
          g.closePath();
          g.fill();
        }
      });
    }
    if (sp) SpriteCache.items[key] = sp;
    return sp;
  }

  const ITEM_SPRITE_MAP = {
    power: { col: 0, row: 0, size: 24 },
    max: { col: 1, row: 0, size: 26 },
    weapon: { col: 2, row: 0, size: 24 },
    bomb: { col: 0, row: 1, size: 24 },
    charge: { col: 2, row: 1, size: 22 },
    shield: { col: 0, row: 2, size: 24 },
    heal: { col: 1, row: 2, size: 24 },
    hidden_medal: { col: 2, row: 2, size: 26 },
    // 4행 개별 고정 아이템: [0,3] 그린 메달(star), [1,3] 골드 메달(medal), [2,3] 왕관(crown)
    star: { col: 0, row: 3, size: 16 },
    medal_gold: { col: 1, row: 3, size: 22 },
    medal_crown: { col: 2, row: 3, size: 24 },
  };

  // v3.4 드롭 아이템 대각선 반짝임(Glint) 효과 (셀 교체 없이 코드 오버레이만 적용)
  function drawItemGlint(c, x, y, size, timeSec, seed = 0, forceActive = false) {
    const cycle = 2.4;
    const phase = ((timeSec + seed * 0.73) % cycle) / cycle;
    const glintWindow = forceActive ? 0.32 : 0.16;
    if (phase > glintWindow) return;

    const t = phase / glintWindow; // 0 -> 1
    const half = size * 0.45;
    const offset = (t * 2 - 1) * half * 1.15;
    const alpha = Math.sin(t * Math.PI) * (forceActive ? 0.9 : 0.72);

    c.save();
    c.translate(x, y);
    c.globalAlpha = alpha;
    c.globalCompositeOperation = "lighter";
    c.rotate(-Math.PI / 4);
    c.fillStyle = "#ffffff";
    c.fillRect(offset - 1.4, -half * 0.95, 2.8, half * 1.9);
    c.fillStyle = "rgba(254, 240, 138, 0.75)";
    c.fillRect(offset - 3.0, -half * 0.72, 6.0, half * 1.44);
    c.restore();

    // 정점 부근 4각 별빛 반짝임
    if (t > 0.25 && t < 0.75) {
      const sp = 1 - Math.abs(t - 0.5) * 4;
      const sr = (3.5 + size * 0.16) * sp;
      const sx = x + half * 0.32;
      const sy = y - half * 0.32;
      c.save();
      c.translate(sx, sy);
      c.globalAlpha = Math.min(1, sp * 0.95);
      c.fillStyle = "#ffffff";
      c.beginPath();
      c.moveTo(0, -sr);
      c.lineTo(sr * 0.22, -sr * 0.22);
      c.lineTo(sr, 0);
      c.lineTo(sr * 0.22, sr * 0.22);
      c.lineTo(0, sr);
      c.lineTo(-sr * 0.22, sr * 0.22);
      c.lineTo(-sr, 0);
      c.lineTo(-sr * 0.22, -sr * 0.22);
      c.closePath();
      c.fill();
      c.restore();
    }
  }

  function drawItem(it, timeSec) {
    const x = it.x;
    const y = it.y;
    const seed = (it.x * 0.03 + it.age * 1.1);
    const floatBob = Math.sin(timeSec * 5.2 + it.age * 3.4) * 2.1;

    if (it.type === "star") {
      // [0,3] 그린 메달 고정 셀 유지 + 미세 부유 & 간헐 대각선 반짝임
      const starCell = getSpriteCell("items_sheet", ITEM_SPRITE_MAP.star.col, ITEM_SPRITE_MAP.star.row);
      if (starCell) {
        drawTrimmedCell(ctx, starCell, x, y + floatBob * 0.7, ITEM_SPRITE_MAP.star.size, ITEM_SPRITE_MAP.star.size);
        drawItemGlint(ctx, x, y + floatBob * 0.7, ITEM_SPRITE_MAP.star.size, timeSec, seed);
        return;
      }
      const sp = getBakedItemSprite("star");
      if (sp) {
        ctx.save();
        ctx.translate(x, y + floatBob * 0.7);
        ctx.drawImage(sp.canvas, -sp.hw, -sp.hh, sp.w, sp.h);
        ctx.restore();
        return;
      }
    }

    if (it.type === "power" || it.type === "bomb") {
      const isP = it.type === "power";
      const maxBounces = it.bounceLimit || CFG.powerBounceLimit || 5;
      const remBounces = maxBounces - (it.bounces || 0);
      const lowBounceBlink = isP && remBounces <= 2 && Math.floor(timeSec * 16) % 2 === 0;
      const pulse = 1 + Math.sin(timeSec * 10 + it.age * 4) * 0.05;
      const itemDef = ITEM_SPRITE_MAP[it.type];
      const itemCell = itemDef ? getSpriteCell("items_sheet", itemDef.col, itemDef.row) : null;
      if (itemCell) {
        const s = itemDef.size * pulse;
        drawTrimmedCell(ctx, itemCell, x, y + floatBob, s, s, {
          alpha: lowBounceBlink ? 0.3 : 1,
        });
        if (!lowBounceBlink) drawItemGlint(ctx, x, y + floatBob, s, timeSec, seed);
        return;
      }
      const sp = getBakedItemSprite(it.type);
      if (sp) {
        ctx.save();
        if (lowBounceBlink) ctx.globalAlpha = 0.3;
        ctx.translate(x, y + floatBob);
        ctx.scale(pulse, pulse);
        ctx.drawImage(sp.canvas, -sp.hw, -sp.hh, sp.w, sp.h);
        ctx.restore();
        return;
      }
    } else if (it.type === "hidden_medal") {
      // v3.0 숨겨진 지형 보너스 (황금 에이스 훈장 / 1UP 조각)
      const oneUpCell = getSpriteCell("items_sheet", ITEM_SPRITE_MAP.hidden_medal.col, ITEM_SPRITE_MAP.hidden_medal.row);
      if (oneUpCell) {
        const pulse = 1 + Math.sin(timeSec * 10) * 0.05;
        const s = ITEM_SPRITE_MAP.hidden_medal.size * pulse;
        drawTrimmedCell(ctx, oneUpCell, x, y + floatBob, s, s);
        drawItemGlint(ctx, x, y + floatBob, s, timeSec, seed, true);
        return;
      }
      ctx.save();
      ctx.translate(x, y + floatBob);
      const glow = 15 + Math.sin(timeSec * 16) * 2.5;
      ctx.fillStyle = "rgba(250, 204, 21, 0.32)";
      ctx.beginPath();
      ctx.arc(0, 0, glow, 0, TWO_PI);
      ctx.fill();
      ctx.fillStyle = "#fde047";
      ctx.strokeStyle = "#b45309";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.lineTo(10, -3);
      ctx.lineTo(6, 10);
      ctx.lineTo(-6, 10);
      ctx.lineTo(-10, -3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.font = '900 7px "Arial Black", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("1UP", 0, 1);
      ctx.restore();
      return;
    } else if (it.type === "medal") {
      // [1,3] 골드 메달 고정 셀 유지 (왕관/그린 메달로 변신하지 않음)
      const tier = COMBAT.getMedalTier(it.age);
      const mDef = ITEM_SPRITE_MAP.medal_gold;
      const medalCell = getSpriteCell("items_sheet", mDef.col, mDef.row);
      if (medalCell) {
        const s = mDef.size;
        drawTrimmedCell(ctx, medalCell, x, y + floatBob, s, s, {
          flash: tier.isPeak && Math.floor(timeSec * 12) % 2 === 0,
          flashAlpha: 0.35,
        });
        drawItemGlint(ctx, x, y + floatBob, s, timeSec, seed, tier.isPeak);
        return;
      }
      const sp = getBakedItemSprite(tier.isPeak ? "medal_peak" : "medal_normal");
      if (sp) {
        ctx.drawImage(sp.canvas, x - sp.hw, y + floatBob - sp.hh, sp.w, sp.h);
        return;
      }
    } else if (it.type === "crown" || it.type === "medal_crown") {
      // [2,3] 왕관 고정 셀
      const cDef = ITEM_SPRITE_MAP.medal_crown;
      const crownCell = getSpriteCell("items_sheet", cDef.col, cDef.row);
      if (crownCell) {
        drawTrimmedCell(ctx, crownCell, x, y + floatBob, cDef.size, cDef.size);
        drawItemGlint(ctx, x, y + floatBob, cDef.size, timeSec, seed, true);
        return;
      }
    } else if (ITEM_SPRITE_MAP[it.type]) {
      const def = ITEM_SPRITE_MAP[it.type];
      const cell = getSpriteCell("items_sheet", def.col, def.row);
      if (cell) {
        drawTrimmedCell(ctx, cell, x, y + floatBob, def.size, def.size);
        drawItemGlint(ctx, x, y + floatBob, def.size, timeSec, seed);
        return;
      }
    }
  }

  // ==================== 7. 아군 예광탄, 총구 화염, 적 탄막(4종 형태) ====================

  function drawPlayerBullets(bullets, timeSec) {
    const hasPlayerSheet = !!getSpriteImage("bullets_player");
    for (let i = 0; i < bullets.length; i++) {
      const b = bullets[i];
      const isCustomStyle =
        b.kind === "flak" ||
        b.kind === "boomerang" ||
        b.style === "valkyrie_crescent" ||
        b.style === "valkyrie_ring" ||
        b.style === "valkyrie_dual_spear" ||
        b.style === "tempest_cutter" ||
        b.style === "tempest_giga_cutter" ||
        b.style === "tempest_blade" ||
        b.style === "tempest_boomerang" ||
        b.style === "crimson_flame" ||
        b.style === "crimson_hellfire" ||
        b.style === "crimson_orb";
      if (hasPlayerSheet && !isCustomStyle) {
        let col = 0;
        let row = 0;
        let szW = 14;
        let szH = 26;
        let additive = true;
        if (b.style === "falcon_napalm_rocket" || b.style === "fortress_thermobaric") {
          col = 1; row = 1; szW = 18; szH = 28; additive = false;
        } else if (b.kind === "rocket" || b.style === "falcon_mini_rocket") {
          col = 0; row = 1; szW = 15; szH = 24; additive = false;
        } else if (b.style === "spit_bolt" || b.style === "spit_core_bolt" || b.style === "spit_wing" || b.style === "spit_electric") {
          col = b.style === "spit_core_bolt" ? 2 : 1;
          row = b.style === "spit_core_bolt" ? 1 : 0;
          szW = b.style === "spit_core_bolt" ? 16 : 14;
          szH = b.style === "spit_core_bolt" ? 30 : 26;
        } else if (b.style === "valkyrie_spear") {
          col = 3; row = 0; szW = 15; szH = 28;
        } else if (b.style === "falcon_ap" || b.style === "fortress_shell" || b.style === "fortress_rocket" || b.style === "fortress_incendiary") {
          col = 2; row = 0; szW = 15; szH = 26; additive = false;
        } else {
          // 스트라이커즈 스타일 청백색 고속 수직 연사탄 (Row 0, Col 0)
          col = b.kind === "wing" ? 1 : 0;
          row = 0;
          szW = b.kind === "wing" ? 11 : 13;
          szH = b.kind === "wing" ? 22 : 28;
        }
        const cell = getSpriteCell("bullets_player", col, row);
        if (cell) {
          const ang = Math.atan2(b.vy, b.vx) + Math.PI * 0.5;
          ctx.save();
          if (additive) ctx.globalCompositeOperation = "lighter";
          drawTrimmedCell(ctx, cell, b.x, b.y, szW, szH, {
            rotate: Math.abs(ang) > 0.01 ? ang : 0,
          });
          ctx.restore();
          continue;
        }
      }
      if (b.kind === "flak") {
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(timeSec * 8);
        ctx.fillStyle = "#0f172a";
        ctx.beginPath();
        ctx.arc(0, 0, b.radius + 2, 0, TWO_PI);
        ctx.fill();
        const fg = ctx.createRadialGradient(-2, -2, 1, 0, 0, b.radius);
        fg.addColorStop(0, "#fef08a");
        fg.addColorStop(0.5, "#84cc16");
        fg.addColorStop(1, "#365314");
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(0, 0, b.radius, 0, TWO_PI);
        ctx.fill();
        ctx.restore();
      } else if (b.kind === "boomerang" || b.style === "tempest_boomerang") {
        // 템페스트-V 회전 에메랄드 부메랑 디스크
        const r = b.giga ? 13.5 : 10;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(timeSec * 24 + (b.age || 0) * 18);
        ctx.fillStyle = "rgba(16, 185, 129, 0.34)";
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.22, 0, TWO_PI);
        ctx.fill();
        ctx.fillStyle = "#10b981";
        for (let k = 0; k < 4; k++) {
          ctx.rotate(Math.PI * 0.5);
          ctx.beginPath();
          ctx.moveTo(0, -r * 0.28);
          ctx.lineTo(r * 1.12, -r * 0.42);
          ctx.lineTo(r * 0.55, r * 0.22);
          ctx.closePath();
          ctx.fill();
        }
        ctx.fillStyle = "#ecfdf5";
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.34, 0, TWO_PI);
        ctx.fill();
        ctx.restore();
      } else if (b.style === "tempest_cutter" || b.style === "tempest_giga_cutter" || b.style === "tempest_blade") {
        // 템페스트-V 에메랄드 윈드 커터 참격탄
        const ang = Math.atan2(b.vy, b.vx) + Math.PI * 0.5;
        const isGiga = b.style === "tempest_giga_cutter";
        const w = isGiga ? 9.5 : b.style === "tempest_blade" ? 5.5 : 7.5;
        const h = isGiga ? 15 : 11;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.fillStyle = "rgba(16, 185, 129, 0.38)";
        ctx.beginPath();
        ctx.moveTo(0, -h);
        ctx.quadraticCurveTo(w * 1.3, -2, w, h * 0.55);
        ctx.quadraticCurveTo(0, -1, -w, h * 0.55);
        ctx.quadraticCurveTo(-w * 1.3, -2, 0, -h);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#34d399";
        ctx.beginPath();
        ctx.moveTo(0, -h * 0.85);
        ctx.quadraticCurveTo(w * 0.9, -2, w * 0.72, h * 0.38);
        ctx.quadraticCurveTo(0, -2, -w * 0.72, h * 0.38);
        ctx.quadraticCurveTo(-w * 0.9, -2, 0, -h * 0.85);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(-1.2, -h * 0.68, 2.4, h * 0.65);
        ctx.restore();
      } else if (b.style === "crimson_flame" || b.style === "crimson_hellfire" || b.style === "crimson_orb") {
        // 크림슨-R 도탄 플라즈마 & 헬파이어 불꽃탄
        const ang = Math.atan2(b.vy, b.vx) + Math.PI * 0.5;
        const isHell = b.style === "crimson_hellfire";
        const isOrb = b.style === "crimson_orb";
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        const rx = isHell ? 5.8 : isOrb ? 4.4 : 4.6;
        const ry = isHell ? 13 : isOrb ? 7.5 : 10.5;
        ctx.fillStyle = "rgba(244, 63, 94, 0.42)";
        ctx.beginPath();
        ctx.ellipse(0, 2, rx * 1.45, ry * 1.3, 0, 0, TWO_PI);
        ctx.fill();
        ctx.fillStyle = isHell ? "#f43f5e" : "#fb7185";
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, TWO_PI);
        ctx.fill();
        ctx.fillStyle = "#fef08a";
        ctx.beginPath();
        ctx.ellipse(0, -ry * 0.16, rx * 0.54, ry * 0.56, 0, 0, TWO_PI);
        ctx.fill();
        ctx.restore();
      } else if (b.style === "falcon_napalm_rocket") {
        // 팔콘-P LV.4 불꽃 꼬리 네이팜 로켓 (kind: "rocket"보다 먼저 분기)
        const ang = Math.atan2(b.vy, b.vx) + Math.PI * 0.5;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        drawAfterburner(ctx, 0, 6, 13, 5, timeSec, 1.2);
        ctx.fillStyle = "#dc2626";
        ctx.beginPath();
        ctx.moveTo(0, -9.5);
        ctx.lineTo(3.8, -1);
        ctx.lineTo(3.2, 6);
        ctx.lineTo(-3.2, 6);
        ctx.lineTo(-3.8, -1);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#fef08a";
        ctx.fillRect(-1.2, -6, 2.4, 8);
        ctx.restore();
      } else if (b.style === "falcon_mini_rocket") {
        // 팔콘-P LV.3 유도 미니 미사일 & 윙맨 3발마다 발사되는 미니 로켓
        const ang = Math.atan2(b.vy, b.vx) + Math.PI * 0.5;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        drawAfterburner(ctx, 0, 4.5, 8, 3, timeSec, 0.9);
        ctx.fillStyle = "#0f172a";
        ctx.beginPath();
        ctx.moveTo(0, -7.5);
        ctx.lineTo(3.2, -1);
        ctx.lineTo(2.8, 5);
        ctx.lineTo(-2.8, 5);
        ctx.lineTo(-3.2, -1);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#f59e0b";
        ctx.beginPath();
        ctx.moveTo(0, -6.2);
        ctx.lineTo(2.1, -1);
        ctx.lineTo(1.9, 4);
        ctx.lineTo(-1.9, 4);
        ctx.lineTo(-2.1, -1);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#fef9c3";
        ctx.fillRect(-0.8, -4.2, 1.6, 5.2);
        ctx.restore();
      } else if (b.kind === "rocket") {
        const ang = Math.atan2(b.vy, b.vx) + Math.PI * 0.5;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        // 로켓 꼬리 불꽃
        drawAfterburner(ctx, 0, 6, 10, 4, timeSec, 1);
        ctx.fillStyle = "#0f172a";
        ctx.beginPath();
        ctx.moveTo(0, -9);
        ctx.lineTo(4, -2);
        ctx.lineTo(3.5, 6);
        ctx.lineTo(-3.5, 6);
        ctx.lineTo(-4, -2);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#38bdf8";
        ctx.beginPath();
        ctx.moveTo(0, -7.5);
        ctx.lineTo(2.6, -2);
        ctx.lineTo(2.4, 5);
        ctx.lineTo(-2.4, 5);
        ctx.lineTo(-2.6, -2);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(-1, -5, 2, 7);
        ctx.restore();
      } else if (b.style === "fortress_thermobaric") {
        // 포트리스-B LV.4: 거대 붉은 열압력탄
        const ang = Math.atan2(b.vy, b.vx) + Math.PI * 0.5;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.fillStyle = "rgba(239, 68, 68, 0.32)";
        ctx.beginPath();
        ctx.arc(0, 0, 10.5, 0, TWO_PI);
        ctx.fill();
        ctx.fillStyle = "#ef4444";
        ctx.beginPath();
        ctx.ellipse(0, -1, 6.2, 11.5, 0, 0, TWO_PI);
        ctx.fill();
        ctx.fillStyle = "#fef08a";
        ctx.beginPath();
        ctx.ellipse(0, -2, 3.2, 6.5, 0, 0, TWO_PI);
        ctx.fill();
        ctx.restore();
      } else if (b.style === "fortress_shrapnel") {
        // 포트리스-B LV.3+ 화염 파편
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.fillStyle = "#fb923c";
        ctx.beginPath();
        ctx.arc(0, 0, 3.8, 0, TWO_PI);
        ctx.fill();
        ctx.fillStyle = "#fef9c3";
        ctx.beginPath();
        ctx.arc(0, 0, 1.8, 0, TWO_PI);
        ctx.fill();
        ctx.restore();
      } else if (b.style === "valkyrie_dual_spear") {
        // 발키리-X LV.4: 네온 시안·마젠타 이중 광채 관통 에너지 창
        const ang = Math.atan2(b.vy, b.vx) + Math.PI * 0.5;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.fillStyle = "rgba(56, 189, 248, 0.36)";
        ctx.beginPath();
        ctx.moveTo(0, -20);
        ctx.lineTo(5.8, 0);
        ctx.lineTo(0, 22);
        ctx.lineTo(-5.8, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#e879f9";
        ctx.beginPath();
        ctx.moveTo(0, -16);
        ctx.lineTo(3.2, 0);
        ctx.lineTo(0, 14);
        ctx.lineTo(-3.2, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.moveTo(0, -13);
        ctx.lineTo(1.4, 0);
        ctx.lineTo(0, 9);
        ctx.lineTo(-1.4, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (b.style === "fortress_rocket" || b.kind === "shell") {
        // 포트리스-B: 굵은 철갑 로켓 탄두 + 뒤쪽 붉은 추진 화염
        const ang = Math.atan2(b.vy, b.vx) + Math.PI * 0.5;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);

        const flicker = 0.85 + Math.sin(timeSec * 55 + i) * 0.2;
        const tg = ctx.createLinearGradient(0, 4, 0, 22 * flicker);
        tg.addColorStop(0, "rgba(254, 240, 138, 0.92)");
        tg.addColorStop(0.4, "rgba(239, 68, 68, 0.85)");
        tg.addColorStop(1, "rgba(239, 68, 68, 0)");
        ctx.fillStyle = tg;
        ctx.beginPath();
        ctx.moveTo(-3.4, 5);
        ctx.lineTo(3.4, 5);
        ctx.lineTo(0, 22 * flicker);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "#0f172a";
        ctx.beginPath();
        ctx.moveTo(0, -11);
        ctx.quadraticCurveTo(5.4, -4, 4.8, 6.2);
        ctx.lineTo(-4.8, 6.2);
        ctx.quadraticCurveTo(-5.4, -4, 0, -11);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "#64748b";
        ctx.beginPath();
        ctx.moveTo(0, -9.2);
        ctx.quadraticCurveTo(3.8, -3, 3.5, 5);
        ctx.lineTo(-3.5, 5);
        ctx.quadraticCurveTo(-3.8, -3, 0, -9.2);
        ctx.closePath();
        ctx.fill();

        // 붉은 고폭 탄두 팁 + 하이라이트
        ctx.fillStyle = "#f97316";
        ctx.beginPath();
        ctx.moveTo(0, -9.2);
        ctx.lineTo(2.7, -3.5);
        ctx.lineTo(-2.7, -3.5);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "#fef9c3";
        ctx.beginPath();
        ctx.ellipse(0, -1.5, 1.3, 4.0, 0, 0, TWO_PI);
        ctx.fill();
        ctx.restore();
      } else if (b.style === "fortress_incendiary") {
        // 포트리스-B 윙맨: 작은 주황 소이탄
        const ang = Math.atan2(b.vy, b.vx) + Math.PI * 0.5;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.fillStyle = "rgba(249, 115, 22, 0.35)";
        ctx.beginPath();
        ctx.ellipse(0, 4, 3.6, 8, 0, 0, TWO_PI);
        ctx.fill();
        ctx.fillStyle = "#f97316";
        ctx.beginPath();
        ctx.arc(0, -1, 3.6, 0, TWO_PI);
        ctx.fill();
        ctx.fillStyle = "#fef08a";
        ctx.beginPath();
        ctx.arc(0, -1.5, 1.9, 0, TWO_PI);
        ctx.fill();
        ctx.restore();
      } else if (b.style === "falcon_ap") {
        const sp = getBakedPlayerBullet("falcon_ap", b.color);
        if (sp) {
          const ang = Math.atan2(b.vy, b.vx) + Math.PI * 0.5;
          ctx.save();
          ctx.translate(b.x, b.y);
          if (Math.abs(ang) > 0.01) ctx.rotate(ang);
          ctx.drawImage(sp.canvas, -sp.hw, -sp.hh, sp.w, sp.h);
          ctx.restore();
        }
      } else if (b.style === "spit_bolt" || b.style === "spit_core_bolt" || b.style === "spit_wing" || b.style === "spit_electric") {
        const key = b.style === "spit_core_bolt" ? "spit_core_bolt" : b.style === "spit_wing" ? "spit_wing" : "spit_bolt";
        const sp = getBakedPlayerBullet(key, b.color);
        if (sp) {
          const ang = Math.atan2(b.vy, b.vx) + Math.PI * 0.5;
          ctx.save();
          ctx.translate(b.x, b.y);
          if (Math.abs(ang) > 0.01) ctx.rotate(ang);
          ctx.drawImage(sp.canvas, -sp.hw, -sp.hh, sp.w, sp.h);
          ctx.restore();
        }
      } else if (b.style === "valkyrie_spear") {
        const sp = getBakedPlayerBullet("valkyrie_spear", b.color);
        if (sp) {
          const ang = Math.atan2(b.vy, b.vx) + Math.PI * 0.5;
          ctx.save();
          ctx.translate(b.x, b.y);
          if (Math.abs(ang) > 0.01) ctx.rotate(ang);
          ctx.drawImage(sp.canvas, -sp.hw, -sp.hh, sp.w, sp.h);
          ctx.restore();
        }
      } else if (b.style === "valkyrie_crescent") {
        // 발키리-X 외곽: 진행 방향으로 휘어진 보라/시안 초승달 에너지파
        const ang = Math.atan2(b.vy, b.vx) + Math.PI * 0.5;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);

        ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
        ctx.lineWidth = 4.6;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(0, 5, 9, -Math.PI * 0.82, -Math.PI * 0.18);
        ctx.stroke();

        ctx.strokeStyle = "#c084fc";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 5, 9, -Math.PI * 0.8, -Math.PI * 0.2);
        ctx.stroke();

        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(0, 4.5, 9, -Math.PI * 0.72, -Math.PI * 0.28);
        ctx.stroke();
        ctx.restore();
      } else if (b.style === "valkyrie_ring") {
        // 발키리-X 윙맨: 사인파 궤적 트윈 에너지 링
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(0, 0, 4.8, 0, TWO_PI);
        ctx.stroke();
        ctx.strokeStyle = "#e879f9";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, 4.4, 0, TWO_PI);
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(0, 0, 1.6, 0, TWO_PI);
        ctx.fill();
        ctx.restore();
      } else {
        // 팔콘-P 기본 예광탄 (오프스크린 베이킹)
        const key = b.kind === "wing" ? "falcon_wing" : "falcon_default";
        const sp = getBakedPlayerBullet(key, b.color || "#f5b942");
        if (sp) {
          const ang = Math.atan2(b.vy, b.vx) + Math.PI * 0.5;
          ctx.save();
          ctx.translate(b.x, b.y);
          if (Math.abs(ang) > 0.01) ctx.rotate(ang);
          ctx.drawImage(sp.canvas, -sp.hw, -sp.hh, sp.w, sp.h);
          ctx.restore();
        }
      }
    }
  }

  function drawMuzzleFlashes(flashes) {
    const hasPlayerSheet = !!getSpriteImage("bullets_player");
    const hasEffectSheet = !!getSpriteImage("effects_sheet");
    for (let i = 0; i < flashes.length; i++) {
      const mf = flashes[i];
      const frac = Math.min(0.999, Math.max(0, mf.age / Math.max(0.001, mf.life)));
      const alpha = Math.max(0, 1 - frac);

      if (hasPlayerSheet) {
        const col = frac < 0.45 ? 0 : 1;
        const cell = getSpriteCell("bullets_player", col, 2);
        if (cell) {
          const sz = Math.max(15, mf.size * 2.6);
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          drawTrimmedCell(ctx, cell, mf.x, mf.y - 4, sz, sz, { alpha });
          ctx.restore();
          continue;
        }
      }

      if (hasEffectSheet) {
        const frame = Math.min(2, Math.floor(frac * 3));
        const cell = getSpriteCell("effects_sheet", 3 + frame, 3);
        if (cell) {
          const sz = Math.max(12, mf.size * 2.4);
          // effects_sheet 4행 col 3~5 총구 화염은 +X(우측) 방향이므로 -90° 회전해 위쪽(-Y) 사격에 정렬
          drawTrimmedCell(ctx, cell, mf.x, mf.y - sz * 0.25, sz, sz, {
            rotate: -Math.PI * 0.5,
            alpha,
          });
          continue;
        }
      }

      const r = mf.size * (0.7 + (mf.age / mf.life) * 0.5);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(mf.x, mf.y);

      if (mf.style === "spit_spark") {
        // 스핏-Z: 날카로운 청백색 전기 스파크 머즐 플래시
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(-r * 1.3, 0);
        ctx.lineTo(r * 1.3, 0);
        ctx.moveTo(0, -r * 1.6);
        ctx.lineTo(0, r * 0.7);
        ctx.stroke();

        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(-r * 0.85, -r * 0.45);
        ctx.lineTo(r * 0.85, r * 0.25);
        ctx.moveTo(r * 0.85, -r * 0.45);
        ctx.lineTo(-r * 0.85, r * 0.25);
        ctx.stroke();
      } else if (mf.style === "fortress_blast") {
        // 포트리스-B: 묵직한 주황 원형 포염
        ctx.fillStyle = "rgba(249, 115, 22, 0.55)";
        ctx.beginPath();
        ctx.arc(0, -r * 0.25, r * 1.25, 0, TWO_PI);
        ctx.fill();
        ctx.fillStyle = "#fb923c";
        ctx.beginPath();
        ctx.arc(0, -r * 0.2, r * 0.85, 0, TWO_PI);
        ctx.fill();
        ctx.fillStyle = "#fef9c3";
        ctx.beginPath();
        ctx.arc(0, -r * 0.15, r * 0.45, 0, TWO_PI);
        ctx.fill();
      } else if (mf.style === "valkyrie_muzzle") {
        // 발키리-X: 마젠타/시안 에너지 다이아몬드 섬광
        ctx.fillStyle = "rgba(192, 132, 252, 0.65)";
        ctx.beginPath();
        ctx.moveTo(0, -r * 1.45);
        ctx.lineTo(r * 0.9, -r * 0.2);
        ctx.lineTo(0, r * 0.65);
        ctx.lineTo(-r * 0.9, -r * 0.2);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(0, -r * 0.2, r * 0.42, 0, TWO_PI);
        ctx.fill();
      } else {
        ctx.fillStyle = mf.color;
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.35, r * 0.75, r * 1.15, 0, 0, TWO_PI);
        ctx.fill();

        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(0, -r * 0.2, r * 0.48, 0, TWO_PI);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function getBakedPlayerBullet(styleKey, color) {
    const k = `${styleKey}_${color || ""}`;
    if (SpriteCache.playerBullets[k]) return SpriteCache.playerBullets[k];
    let sp = null;
    if (styleKey === "falcon_ap") {
      sp = makeOffscreen(14, 34, (g) => {
        const tail = g.createLinearGradient(0, -6, 0, 18);
        tail.addColorStop(0, "rgba(254, 240, 138, 0.92)");
        tail.addColorStop(0.45, "rgba(249, 115, 22, 0.78)");
        tail.addColorStop(1, "rgba(239, 68, 68, 0)");
        g.fillStyle = tail;
        g.beginPath();
        g.moveTo(-2.6, 2); g.lineTo(2.6, 2); g.lineTo(0, 17);
        g.closePath(); g.fill();
        g.fillStyle = "#ea580c";
        g.beginPath();
        g.moveTo(0, -10.5); g.lineTo(3.4, -2); g.lineTo(2.8, 5); g.lineTo(-2.8, 5); g.lineTo(-3.4, -2);
        g.closePath(); g.fill();
        g.fillStyle = "#fef08a";
        g.beginPath();
        g.moveTo(0, -8.5); g.lineTo(1.8, -1.5); g.lineTo(1.2, 3.5); g.lineTo(-1.2, 3.5); g.lineTo(-1.8, -1.5);
        g.closePath(); g.fill();
      });
    } else if (styleKey === "spit_bolt" || styleKey === "spit_core_bolt" || styleKey === "spit_wing") {
      const isCore = styleKey === "spit_core_bolt";
      const isWing = styleKey === "spit_wing";
      const len = isCore ? 29 : isWing ? 16 : 22;
      const w = isCore ? 3.2 : isWing ? 1.8 : 2.3;
      sp = makeOffscreen(16, len * 2 + 28, (g) => {
        const tail = g.createLinearGradient(0, -len * 0.45, 0, len + 12);
        tail.addColorStop(0, isCore ? "rgba(125, 211, 252, 0.92)" : "rgba(56, 189, 248, 0.78)");
        tail.addColorStop(0.45, "rgba(56, 189, 248, 0.35)");
        tail.addColorStop(1, "rgba(56, 189, 248, 0)");
        g.fillStyle = tail;
        g.beginPath();
        g.moveTo(0, -len * 0.65); g.lineTo(w * 1.45, 2); g.lineTo(0, len + 12); g.lineTo(-w * 1.45, 2);
        g.closePath(); g.fill();
        g.fillStyle = "#e0f2fe";
        g.beginPath();
        g.moveTo(0, -len * 0.6); g.lineTo(w * 0.8, 2); g.lineTo(0, len * 0.45); g.lineTo(-w * 0.8, 2);
        g.closePath(); g.fill();
        g.fillStyle = "#ffffff";
        g.fillRect(-w * 0.32, -len * 0.48, w * 0.64, len * 0.72);
      });
    } else if (styleKey === "valkyrie_spear") {
      sp = makeOffscreen(16, 44, (g) => {
        const sg = g.createLinearGradient(0, -14, 0, 20);
        sg.addColorStop(0, "rgba(232, 121, 249, 0.92)");
        sg.addColorStop(0.55, "rgba(192, 132, 252, 0.5)");
        sg.addColorStop(1, "rgba(56, 189, 248, 0)");
        g.fillStyle = sg;
        g.beginPath();
        g.moveTo(0, -15); g.lineTo(4.2, -1); g.lineTo(0, 20); g.lineTo(-4.2, -1);
        g.closePath(); g.fill();
        g.fillStyle = "#f0abfc";
        g.beginPath();
        g.moveTo(0, -13); g.lineTo(2.4, 0); g.lineTo(0, 9); g.lineTo(-2.4, 0);
        g.closePath(); g.fill();
        g.fillStyle = "#ffffff";
        g.beginPath();
        g.moveTo(0, -10.5); g.lineTo(1.1, 0); g.lineTo(0, 6); g.lineTo(-1.1, 0);
        g.closePath(); g.fill();
      });
    } else if (styleKey === "falcon_default" || styleKey === "falcon_wing") {
      const isWing = styleKey === "falcon_wing";
      const len = isWing ? 13 : 18;
      const w = isWing ? 2.2 : 2.9;
      sp = makeOffscreen(14, len * 2 + 26, (g) => {
        const tail = g.createLinearGradient(0, 0, 0, len + 11);
        tail.addColorStop(0, "#fde047");
        tail.addColorStop(0.45, "rgba(249, 115, 22, 0.7)");
        tail.addColorStop(1, "rgba(249, 115, 22, 0)");
        g.fillStyle = tail;
        g.beginPath();
        g.moveTo(-w * 0.9, 1); g.lineTo(w * 0.9, 1); g.lineTo(0, len + 11);
        g.closePath(); g.fill();
        g.fillStyle = color || "#f5b942";
        g.beginPath();
        g.moveTo(0, -len * 0.65); g.lineTo(w, 2); g.lineTo(0, 6); g.lineTo(-w, 2);
        g.closePath(); g.fill();
        g.fillStyle = "#ffffff";
        g.beginPath();
        g.moveTo(0, -len * 0.52); g.lineTo(w * 0.48, 1.5); g.lineTo(0, 4.5); g.lineTo(-w * 0.48, 1.5);
        g.closePath(); g.fill();
      });
    }
    if (sp) SpriteCache.playerBullets[k] = sp;
    return sp;
  }

  function getBakedEnemyBullet(shape, color, radius) {
    const rq = Math.max(2, Math.round(radius * 2) / 2);
    const key = `${shape}_${color}_${rq}`;
    if (SpriteCache.enemyBullets[key]) return SpriteCache.enemyBullets[key];
    const r = rq;
    let sp = null;
    if (shape === "needle") {
      const sz = Math.ceil(r * 6.4 + 8);
      sp = makeOffscreen(sz, sz, (g) => {
        g.save();
        g.globalAlpha = 0.32;
        g.fillStyle = color;
        g.beginPath(); g.ellipse(0, -r * 0.25, r * 1.75, r * 2.9, 0, 0, TWO_PI); g.fill();
        g.restore();
        g.fillStyle = "#020617";
        g.beginPath();
        g.moveTo(0, -r * 2.75); g.lineTo(r * 1.38, r * 0.88); g.lineTo(0, r * 1.85); g.lineTo(-r * 1.38, r * 0.88);
        g.closePath(); g.fill();
        g.fillStyle = color;
        g.beginPath();
        g.moveTo(0, -r * 2.2); g.lineTo(r * 0.96, r * 0.7); g.lineTo(0, r * 1.36); g.lineTo(-r * 0.96, r * 0.7);
        g.closePath(); g.fill();
        g.fillStyle = "#ffffff";
        g.beginPath();
        g.moveTo(0, -r * 1.5); g.lineTo(r * 0.52, r * 0.48); g.lineTo(0, r * 0.95); g.lineTo(-r * 0.52, r * 0.48);
        g.closePath(); g.fill();
      });
    } else if (shape === "plasma") {
      const sz = Math.ceil(r * 5.6 + 8);
      sp = makeOffscreen(sz, sz, (g) => {
        g.save();
        g.globalAlpha = 0.34;
        g.fillStyle = color;
        g.beginPath(); g.ellipse(0, 0, r * 1.85, r * 2.45, 0, 0, TWO_PI); g.fill();
        g.restore();
        g.fillStyle = "#020617";
        g.beginPath(); g.ellipse(0, 0, r * 1.32, r * 1.94, 0, 0, TWO_PI); g.fill();
        g.fillStyle = color;
        g.beginPath(); g.ellipse(0, 0, r * 1.0, r * 1.54, 0, 0, TWO_PI); g.fill();
        g.fillStyle = "#ffffff";
        g.beginPath(); g.ellipse(0, -r * 0.12, r * 0.56, r * 1.0, 0, 0, TWO_PI); g.fill();
      });
    } else if (shape === "diamond") {
      const s = r * 1.48;
      const sz = Math.ceil((s + 5.5) * 2.3);
      sp = makeOffscreen(sz, sz, (g) => {
        g.save();
        g.globalAlpha = 0.34;
        g.fillStyle = color;
        g.beginPath(); g.moveTo(0, -s - 4.2); g.lineTo(s + 4.2, 0); g.lineTo(0, s + 4.2); g.lineTo(-s - 4.2, 0); g.closePath(); g.fill();
        g.restore();
        g.fillStyle = "#020617";
        g.beginPath(); g.moveTo(0, -s - 2.2); g.lineTo(s + 2.2, 0); g.lineTo(0, s + 2.2); g.lineTo(-s - 2.2, 0); g.closePath(); g.fill();
        g.fillStyle = color;
        g.beginPath(); g.moveTo(0, -s); g.lineTo(s, 0); g.lineTo(0, s); g.lineTo(-s, 0); g.closePath(); g.fill();
        g.fillStyle = "#ffffff";
        g.beginPath(); g.moveTo(0, -s * 0.64); g.lineTo(s * 0.64, 0); g.lineTo(0, s * 0.64); g.lineTo(-s * 0.64, 0); g.closePath(); g.fill();
      });
    } else {
      const sz = Math.ceil((r + 5.8) * 2.3);
      sp = makeOffscreen(sz, sz, (g) => {
        g.save();
        g.globalAlpha = 0.34;
        g.fillStyle = color;
        g.beginPath(); g.arc(0, 0, r + 4.6, 0, TWO_PI); g.fill();
        g.restore();
        g.fillStyle = "#020617";
        g.beginPath(); g.arc(0, 0, r + 2.3, 0, TWO_PI); g.fill();
        g.fillStyle = color;
        g.beginPath(); g.arc(0, 0, r + 1.0, 0, TWO_PI); g.fill();
        g.fillStyle = "#ffffff";
        g.beginPath(); g.arc(0, 0, Math.max(2.4, r * 0.66), 0, TWO_PI); g.fill();
      });
    }
    if (sp) SpriteCache.enemyBullets[key] = sp;
    return sp;
  }

  function drawHitSparkSprites(sparks) {
    if (!sparks || sparks.length === 0) return;
    if (!getSpriteImage("bullets_player")) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < sparks.length; i++) {
      const hs = sparks[i];
      const prog = Math.min(1, hs.age / Math.max(0.001, hs.life));
      const cell = getSpriteCell("bullets_player", hs.variant || 2, 2);
      if (!cell) continue;
      const sz = (14 + prog * 10) * (hs.scale || 1);
      drawTrimmedCell(ctx, cell, hs.x, hs.y, sz, sz, {
        rotate: hs.rot,
        alpha: Math.max(0, 1 - prog * prog),
      });
    }
    ctx.restore();
  }

  function drawEnemyBullets(bullets, timeSec) {
    const hasEnemySheet = !!getSpriteImage("bullets_enemy");
    const pulseFrame = Math.floor(timeSec * 14) % 2;
    for (let i = 0; i < bullets.length; i++) {
      const b = bullets[i];
      const shape = b.shape || "orb";
      if (hasEnemySheet) {
        let col = 0;
        let row = 0;
        let rot = 0;
        let sz = Math.max(11, b.radius * 3.15);
        const c = (b.color || "").toLowerCase();

        if (shape === "needle") {
          if (c.includes("ef4444") || c.includes("f97316") || c.includes("facc15")) {
            col = 1; row = 2; sz = Math.max(13, b.radius * 3.4);
          } else {
            col = 0; row = 1; sz = Math.max(14, b.radius * 3.8);
          }
          rot = Math.atan2(b.vy, b.vx) - Math.PI * 0.5;
        } else if (shape === "plasma") {
          if (c.includes("c084") || c.includes("818c")) {
            col = 2; row = 2; sz = Math.max(13, b.radius * 3.3);
          } else if (c.includes("f97316") || c.includes("f59e0b") || c.includes("ef4444")) {
            col = 1; row = 0; sz = Math.max(12, b.radius * 3.25);
          } else {
            col = 1; row = 1; sz = Math.max(13, b.radius * 3.6);
            rot = Math.atan2(b.vy, b.vx) - Math.PI * 0.5;
          }
        } else if (shape === "diamond") {
          if (c.includes("facc15") || c.includes("fde047")) {
            col = 3; row = 1;
          } else {
            col = 2; row = 1;
          }
          sz = Math.max(13, b.radius * 3.5);
          rot = timeSec * 7.5 + i * 0.7;
        } else {
          // 스트라이커즈 정통 발광 오렌지/시안/보라 에너지 오브 (검은 테두리 ZERO!)
          if (c.includes("38bd") || c.includes("22d3")) {
            col = 3; row = 2; sz = Math.max(12, b.radius * 3.2);
          } else if (c.includes("c084") || c.includes("a855")) {
            col = 2; row = 2; sz = Math.max(12, b.radius * 3.2);
          } else if (b.radius >= 5.2) {
            col = pulseFrame ? 3 : 2; row = 0; sz = Math.max(17, b.radius * 3.6);
          } else {
            col = pulseFrame ? 1 : 0; row = 0; sz = Math.max(11.5, b.radius * 3.2);
          }
        }

        const cell = getSpriteCell("bullets_enemy", col, row);
        if (cell) {
          drawTrimmedCell(ctx, cell, b.x, b.y, sz, sz, { rotate: rot });
          continue;
        }
      }

      const sp = getBakedEnemyBullet(shape, b.color || "#fb7185", b.radius);
      if (sp) {
        if (shape === "orb") {
          ctx.drawImage(sp.canvas, b.x - sp.hw, b.y - sp.hh, sp.w, sp.h);
        } else {
          ctx.save();
          ctx.translate(b.x, b.y);
          if (shape === "diamond") {
            ctx.rotate(timeSec * 7 + i * 0.7);
          } else {
            ctx.rotate(Math.atan2(b.vy, b.vx) + Math.PI * 0.5);
          }
          ctx.drawImage(sp.canvas, -sp.hw, -sp.hh, sp.w, sp.h);
          ctx.restore();
        }
      }
    }
  }

  // ==================== 8. 4단계 다층 폭발 & 파티클 & 윙팁 비행운 ====================

  function drawWingtipTrails(trails) {
    if (!trails) return;
    [trails.left, trails.right].forEach((pts) => {
      if (!pts || pts.length < 2) return;
      ctx.save();
      ctx.lineCap = "round";
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        const frac = i / pts.length;
        ctx.strokeStyle = `rgba(226, 232, 240, ${(frac * 0.36).toFixed(3)})`;
        ctx.lineWidth = 0.7 + frac * 1.1;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.restore();
    });
  }

  function drawExplosions(explosions) {
    const hasMegaSheet = !!getSpriteImage("explosions_mega");
    const hasEffectSheet = !!getSpriteImage("effects_sheet");
    for (let i = 0; i < explosions.length; i++) {
      const ex = explosions[i];
      const p = Math.min(0.999, Math.max(0, ex.age / Math.max(0.001, ex.life)));
      const baseR = ex.radius;

      // v7.0 스트라이커즈식 초대형 뭉게 화염·연기 다층 폭발 (explosions_mega.png 8프레임)
      if (hasMegaSheet && (ex.mega || baseR >= 22)) {
        const subs = ex.subBlasts || [{ ox: 0, oy: 0, scale: 1.0, delay: 0 }];
        const count = qualityMode === "lite" ? Math.min(2, subs.length) : subs.length;
        for (let k = 0; k < count; k++) {
          const sb = subs[k];
          const subAge = ex.age - (sb.delay || 0);
          if (subAge < 0) continue;
          const subLife = Math.max(0.18, ex.life - (sb.delay || 0));
          const sp = Math.min(0.999, subAge / subLife);
          const fIdx = Math.min(7, Math.floor(sp * 8));
          const col = fIdx % 4;
          const row = Math.floor(fIdx / 4);
          const cell = getSpriteCell("explosions_mega", col, row);
          if (cell) {
            const sz = baseR * (sb.scale || 1.0) * (2.6 + sp * 0.95);
            drawTrimmedCell(ctx, cell, ex.x + sb.ox * (0.65 + sp * 0.5), ex.y + sb.oy * (0.65 + sp * 0.5), sz, sz, {
              rotate: (ex.rot || 0) + k * 1.15,
              alpha: sp > 0.78 ? Math.max(0, 1 - (sp - 0.78) / 0.22) : 1,
            });
          }
        }
        continue;
      }

      if (hasEffectSheet) {
        const row = baseR >= 28 ? 2 : baseR >= 18 ? 1 : 0;
        const frame = Math.min(5, Math.floor(p * 6));
        const cell = getSpriteCell("effects_sheet", frame, row);
        if (cell) {
          const drawSize = baseR * (row === 2 ? 3.4 : row === 1 ? 3.2 : 3.0);
          drawTrimmedCell(ctx, cell, ex.x, ex.y, drawSize, drawSize);
          continue;
        }
      }

      ctx.save();
      ctx.translate(ex.x, ex.y);

      // ③ 짙은 회색 연기 구름 (0.20 ~ 1.0)
      if (p > 0.16) {
        const sp = (p - 0.16) / 0.84;
        const smokeAlpha = Math.max(0, (1 - sp) * 0.62);
        ctx.fillStyle = `rgba(30, 41, 59, ${smokeAlpha.toFixed(3)})`;
        const subs = ex.subBlasts || [];
        for (let k = 0; k < subs.length; k++) {
          const sb = subs[k];
          const sx = sb.ox * (0.6 + sp * 1.1);
          const sy = sb.oy * (0.6 + sp * 1.1) - sp * 8;
          const sr = baseR * sb.scale * (0.55 + sp * 0.75);
          ctx.beginPath();
          ctx.arc(sx, sy, sr, 0, TWO_PI);
          ctx.fill();
        }
      }

      // ② 겹쳐 퍼지는 노랑/주황 화구 (0.05 ~ 0.68)
      if (p < 0.72) {
        const fp = p / 0.72;
        const fireAlpha = Math.max(0, 1 - fp * fp);
        const subs = ex.subBlasts || [{ ox: 0, oy: 0, scale: 1 }];
        for (let k = 0; k < subs.length; k++) {
          const sb = subs[k];
          const fx = sb.ox * (0.35 + fp * 0.85);
          const fy = sb.oy * (0.35 + fp * 0.85);
          const fr = baseR * sb.scale * (0.35 + fp * 0.72);
          const fg = ctx.createRadialGradient(fx, fy, fr * 0.1, fx, fy, fr);
          fg.addColorStop(0, `rgba(255, 255, 230, ${fireAlpha.toFixed(3)})`);
          fg.addColorStop(0.42, `rgba(250, 204, 21, ${(fireAlpha * 0.92).toFixed(3)})`);
          fg.addColorStop(0.75, `rgba(249, 115, 22, ${(fireAlpha * 0.8).toFixed(3)})`);
          fg.addColorStop(1, "rgba(220, 38, 38, 0)");
          ctx.fillStyle = fg;
          ctx.beginPath();
          ctx.arc(fx, fy, fr, 0, TWO_PI);
          ctx.fill();
        }
      }

      // ① 순백 섬광 링 & 코어 플래시 (0.0 ~ 0.30)
      if (p < 0.32) {
        const rp = p / 0.32;
        const ringAlpha = 1 - rp;
        ctx.strokeStyle = `rgba(255, 255, 255, ${ringAlpha.toFixed(3)})`;
        ctx.lineWidth = Math.max(1, (1 - rp) * 3.5);
        ctx.beginPath();
        ctx.arc(0, 0, baseR * (0.4 + rp * 1.25), 0, TWO_PI);
        ctx.stroke();

        if (rp < 0.65) {
          ctx.fillStyle = `rgba(255, 255, 255, ${(1 - rp / 0.65).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(0, 0, baseR * (0.65 - rp * 0.4), 0, TWO_PI);
          ctx.fill();
        }
      }

      ctx.restore();
    }
  }

  function drawParticles(particles) {
    const hasEffectSheet = !!getSpriteImage("effects_sheet");
    for (let i = 0; i < particles.length; i++) {
      const pt = particles[i];
      const frac = Math.min(0.999, Math.max(0, pt.age / Math.max(0.001, pt.life)));
      const alpha = Math.max(0, 1 - frac);

      if (pt.kind === "smoke") {
        ctx.fillStyle = `rgba(30, 41, 59, ${(alpha * 0.55).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * (0.8 + frac * 1.4), 0, TWO_PI);
        ctx.fill();
      } else if (pt.kind === "spark") {
        if (hasEffectSheet) {
          const frame = Math.min(2, Math.floor(frac * 3));
          const sparkCell = getSpriteCell("effects_sheet", frame, 3);
          if (sparkCell) {
            const sz = Math.max(10, pt.size * 5.2);
            drawTrimmedCell(ctx, sparkCell, pt.x, pt.y, sz, sz, { alpha });
            continue;
          }
        }
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = Math.max(1.2, pt.size * 0.7);
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
        ctx.lineTo(pt.x - pt.vx * 0.035, pt.y - pt.vy * 0.035);
        ctx.stroke();
        ctx.restore();
      } else if (pt.kind === "casing") {
        // 팔콘-P 금색 탄피 파티클
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(pt.x, pt.y);
        ctx.rotate((pt.rot || 0) + pt.age * (pt.vrot || 14));
        ctx.fillStyle = "#d97706";
        ctx.fillRect(-2.1, -0.9, 4.2, 1.8);
        ctx.fillStyle = "#fef08a";
        ctx.fillRect(-1.4, -0.5, 2.8, 0.9);
        ctx.restore();
      } else if (pt.kind === "cross_flash") {
        // 스핏-Z 피격 십자(+) 전기 섬광
        const s = pt.size * (0.6 + frac * 0.9);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(pt.x, pt.y);
        ctx.strokeStyle = pt.color || "#38bdf8";
        ctx.lineWidth = 2.6 * (1 - frac * 0.6);
        ctx.beginPath();
        ctx.moveTo(-s, 0);
        ctx.lineTo(s, 0);
        ctx.moveTo(0, -s);
        ctx.lineTo(0, s);
        ctx.stroke();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.2 * (1 - frac * 0.5);
        ctx.beginPath();
        ctx.moveTo(-s * 0.7, 0);
        ctx.lineTo(s * 0.7, 0);
        ctx.moveTo(0, -s * 0.7);
        ctx.lineTo(0, s * 0.7);
        ctx.stroke();
        ctx.restore();
      } else if (pt.kind === "shock_ring") {
        // 포트리스-B 광역 충격파 링
        const r = pt.size * (0.35 + frac * 0.78);
        ctx.save();
        ctx.globalAlpha = alpha * 0.9;
        ctx.strokeStyle = pt.color || "#f97316";
        ctx.lineWidth = Math.max(1.2, (1 - frac) * 3.8);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r, 0, TWO_PI);
        ctx.stroke();
        ctx.strokeStyle = "rgba(254, 240, 138, 0.85)";
        ctx.lineWidth = Math.max(0.8, (1 - frac) * 1.6);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r * 0.86, 0, TWO_PI);
        ctx.stroke();
        ctx.restore();
      } else if (pt.kind === "energy_ring") {
        // 발키리-X 보라/시안 에너지 링 피격 이펙트
        const r = pt.size * (0.28 + frac * 0.95);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = pt.color || "#c084fc";
        ctx.lineWidth = Math.max(1.1, (1 - frac) * 3.0);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r, 0, TWO_PI);
        ctx.stroke();
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = Math.max(0.8, (1 - frac) * 1.4);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r * 0.72, 0, TWO_PI);
        ctx.stroke();
        ctx.restore();
      } else if (pt.kind === "thruster") {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = alpha * 0.85;
        ctx.fillStyle = pt.color || "#fb923c";
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * (1 - frac * 0.55), 0, TWO_PI);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * 0.42 * (1 - frac * 0.5), 0, TWO_PI);
        ctx.fill();
        ctx.restore();
      } else if (pt.kind === "debris") {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(pt.x, pt.y);
        ctx.rotate((pt.rot || 0) + pt.age * (pt.vrot || 8));
        ctx.fillStyle = pt.color;
        ctx.fillRect(-pt.size * 0.6, -pt.size * 0.35, pt.size * 1.2, pt.size * 0.7);
        ctx.restore();
      } else {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * 0.55, 0, TWO_PI);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  // ==================== 9. 스테이지 출격 인트로 배너 ====================

  function drawStageIntroBanner(state) {
    const intro = state.intro;
    if (!intro || !intro.active || state.bossWarningTimer > 0) return;

    const elapsed = intro.duration - intro.timer;
    if (elapsed < 0.15 || elapsed > intro.duration - 0.05) return;

    let alpha = 1;
    let slideX = 0;
    if (elapsed < 0.4) {
      const t = (elapsed - 0.15) / 0.25;
      alpha = t;
      slideX = (1 - t) * -40;
    } else if (elapsed > intro.duration - 0.45) {
      const t = (intro.duration - elapsed) / 0.45;
      alpha = Math.max(0, t);
      slideX = (1 - t) * 40;
    }

    const cy = CFG.height * 0.38;
    ctx.save();
    ctx.globalAlpha = alpha;

    // 90년대 오락실 각진 메탈 컷인 배너
    ctx.fillStyle = "rgba(5, 10, 20, 0.92)";
    ctx.fillRect(0, cy - 34, CFG.width, 68);
    ctx.fillStyle = "#facc15";
    ctx.fillRect(0, cy - 34, CFG.width, 3);
    ctx.fillRect(0, cy + 31, CFG.width, 3);
    ctx.fillStyle = "#dc2626";
    ctx.fillRect(14 + slideX * 0.4, cy - 28, CFG.width - 28, 2);
    ctx.fillRect(14 - slideX * 0.4, cy + 26, CFG.width - 28, 2);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const introName = state.stageDef.introTitle || "CORAL STRAIT";
    const diffSuffix = state.difficultyId === "ace" ? " [ACE]" : "";
    const stageLabel =
      state.loop > 0
        ? `STAGE ${state.stageDef.number}-${state.loop + 1} · ${introName}${diffSuffix}`
        : `STAGE ${state.stageDef.number} · ${introName}${diffSuffix}`;

    ctx.font = '800 11px "Courier New", monospace';
    ctx.fillStyle = "#38bdf8";
    ctx.fillText(stageLabel, CFG.width * 0.5 + slideX, cy - 13);

    const readyBlink = Math.floor(elapsed * 12) % 2 === 0;
    const cutinText = `STAGE ${state.stageDef.number} · READY!`;
    ctx.font = '900 20px "Arial Black", Impact, sans-serif';
    ctx.fillStyle = "#020617";
    ctx.fillText(cutinText, CFG.width * 0.5 + slideX + 2.5, cy + 12.5);
    ctx.fillStyle = readyBlink ? "#ffffff" : "#fef08a";
    ctx.fillText(cutinText, CFG.width * 0.5 + slideX, cy + 10);

    ctx.restore();
  }

  // 스테이지 클리어 전진 이탈(Phase 2) 아케이드 배너
  function drawStageOutroBanner(state) {
    const outro = state.stageOutro;
    if (!outro || !outro.active || outro.phase < 2) return;

    const p2t = Math.max(0, outro.timer - 0.65);
    const alpha = Math.min(1, p2t / 0.22);
    const cy = CFG.height * 0.42;

    ctx.save();
    ctx.globalAlpha = alpha;

    const bg = ctx.createLinearGradient(0, cy - 36, 0, cy + 38);
    bg.addColorStop(0, "rgba(7, 13, 24, 0)");
    bg.addColorStop(0.2, "rgba(7, 13, 24, 0.86)");
    bg.addColorStop(0.8, "rgba(7, 13, 24, 0.86)");
    bg.addColorStop(1, "rgba(7, 13, 24, 0)");
    ctx.fillStyle = bg;
    ctx.fillRect(0, cy - 36, CFG.width, 74);

    ctx.fillStyle = "#facc15";
    ctx.fillRect(24, cy - 28, CFG.width - 48, 2);
    ctx.fillRect(24, cy + 30, CFG.width - 48, 2);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = '800 11px "Courier New", monospace';
    ctx.fillStyle = "#38bdf8";
    ctx.fillText("MISSION ACCOMPLISHED", CFG.width * 0.5, cy - 12);

    const flashOn = Math.floor(p2t * 10) % 2 === 0;
    ctx.font = '900 22px "Arial Black", Impact, sans-serif';
    ctx.fillStyle = "#020617";
    ctx.fillText("STAGE CLEAR", CFG.width * 0.5 + 2, cy + 13);
    ctx.fillStyle = flashOn ? "#fef08a" : "#ffffff";
    ctx.fillText("STAGE CLEAR", CFG.width * 0.5, cy + 11);

    ctx.restore();
  }

  // ==================== 10. 타이틀 기체 프리뷰 렌더링 ====================

  function drawShipPreview(previewCanvas, shipId, opts = {}) {
    previewRedrawHooks[shipId] = { canvas: previewCanvas, opts: { ...opts } };
    const pctx = previewCanvas.getContext("2d");
    const pdpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssSize = opts.size || 52;
    if (previewCanvas.width !== cssSize * pdpr || previewCanvas.height !== cssSize * pdpr) {
      previewCanvas.width = cssSize * pdpr;
      previewCanvas.height = cssSize * pdpr;
    }
    pctx.setTransform(pdpr, 0, 0, pdpr, 0, 0);
    pctx.imageSmoothingEnabled = false;
    pctx.clearRect(0, 0, cssSize, cssSize);

    drawPlayerAircraft(pctx, shipId, cssSize * 0.5, cssSize * 0.52, {
      bank: opts.bank || 0,
      propPhase: opts.propPhase !== undefined ? opts.propPhase : 0.7,
      timeSec: opts.timeSec !== undefined ? opts.timeSec : 0.2,
      boost: opts.boost || 1.15,
      scale: opts.scale || (cssSize <= 38 ? 0.72 : 1.05),
      skinId: opts.skinId || "default",
    });
  }

  // v3.1 기체 선택 격납고 중앙 라이브 시연 미니 캔버스 (좌우 비행 + 주무기/보조기/LV.1->LV.4 진화 탄환 발사)
  function drawShipShowcase(targetCanvas, shipId, demo, dt, timeSec, skinId = "default") {
    const sc = targetCanvas.getContext("2d");
    const rect = targetCanvas.getBoundingClientRect();
    const cssW = Math.max(240, Math.round(rect.width || 320));
    const cssH = Math.max(120, Math.round(rect.height || 142));
    const sdpr = Math.min(window.devicePixelRatio || 1, qualityMode === "lite" ? 1 : 1.5);
    const tw = Math.round(cssW * sdpr);
    const th = Math.round(cssH * sdpr);
    if (targetCanvas.width !== tw || targetCanvas.height !== th) {
      targetCanvas.width = tw;
      targetCanvas.height = th;
    }
    sc.setTransform(sdpr, 0, 0, sdpr, 0, 0);
    sc.imageSmoothingEnabled = false;

    // 1) 격납고 메탈 그리드 배경 (스크롤)
    sc.fillStyle = "#060e1c";
    sc.fillRect(0, 0, cssW, cssH);
    const gridStep = 24;
    const gridOff = (timeSec * 42) % gridStep;
    sc.strokeStyle = "rgba(56, 189, 248, 0.14)";
    sc.lineWidth = 1;
    sc.beginPath();
    for (let x = 0; x <= cssW; x += gridStep) {
      sc.moveTo(x, 0);
      sc.lineTo(x, cssH);
    }
    for (let y = -gridStep; y <= cssH + gridStep; y += gridStep) {
      sc.moveTo(0, y + gridOff);
      sc.lineTo(cssW, y + gridOff);
    }
    sc.stroke();

    // 2) 데모 상태 업데이트 (LV.1 -> LV.5 MAX 순환 + 탄환 발사)
    demo.time += dt;
    const maxLv = CFG.maxPowerLevel || 5;
    const lv = (Math.floor(demo.time / 2.0) % maxLv) + 1;
    demo.level = lv;

    const shipX = cssW * 0.5 + Math.sin(demo.time * 1.6) * (cssW * 0.24);
    const shipY = cssH * 0.72;
    const bank = Math.cos(demo.time * 1.6) * 0.65;

    const fireRate =
      shipId === "spit" ? 0.105 : shipId === "fortress" ? 0.185 : shipId === "tempest" ? 0.12 : shipId === "crimson" ? 0.125 : 0.135;
    demo.fireAcc += dt;
    if (demo.fireAcc >= fireRate) {
      demo.fireAcc -= fireRate;
      const spreadCount = lv === 1 ? 2 : lv === 2 ? 3 : lv === 3 ? 4 : lv === 4 ? 5 : 7;
      for (let i = 0; i < spreadCount; i++) {
        const frac = spreadCount === 1 ? 0 : i / (spreadCount - 1) - 0.5;
        const vx = frac * (shipId === "fortress" ? 105 : shipId === "valkyrie" ? 140 : shipId === "crimson" ? 155 : 90);
        const vy = shipId === "spit" ? -440 : shipId === "fortress" ? -300 : -365;
        const col =
          shipId === "spit"
            ? lv >= 5
              ? "#7dd3fc"
              : "#38bdf8"
            : shipId === "fortress"
            ? lv >= 4
              ? "#ef4444"
              : "#f97316"
            : shipId === "tempest"
            ? lv >= 5
              ? "#6ee7b7"
              : "#10b981"
            : shipId === "crimson"
            ? lv >= 5
              ? "#fef08a"
              : "#f43f5e"
            : shipId === "valkyrie"
            ? i % 2 === 0
              ? "#e879f9"
              : "#38bdf8"
            : lv >= 3
            ? "#f97316"
            : "#facc15";
        demo.bullets.push({
          x: shipX + frac * 22,
          y: shipY - 14,
          vx,
          vy,
          color: col,
          w: shipId === "fortress" ? (lv >= 5 ? 6.5 : 5) : lv >= 5 ? 4 : 3,
          h: shipId === "spit" ? 18 : lv >= 5 ? 14 : 11,
        });
      }
      if (lv >= 2) {
        const wingOffsets = lv >= 4 ? [-24, 24, -40, 40] : [-24, 24];
        wingOffsets.forEach((ox) => {
          demo.bullets.push({
            x: shipX + ox,
            y: shipY + 2,
            vx: ox * 0.35,
            vy: -320,
            color:
              shipId === "valkyrie"
                ? "#c084fc"
                : shipId === "tempest"
                ? "#34d399"
                : shipId === "crimson"
                ? "#fb7185"
                : "#fef08a",
            w: lv >= 5 ? 3.2 : 2.5,
            h: lv >= 5 ? 11 : 9,
          });
        });
      }
    }

    // 3) 데모 탄환 업데이트 및 렌더 (in-place compaction)
    let write = 0;
    for (let i = 0; i < demo.bullets.length; i++) {
      const b = demo.bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.y > -20 && b.x > -20 && b.x < cssW + 20) {
        demo.bullets[write++] = b;
        sc.fillStyle = b.color;
        sc.fillRect(b.x - b.w * 0.5, b.y - b.h * 0.5, b.w, b.h);
        sc.fillStyle = "#ffffff";
        sc.fillRect(b.x - b.w * 0.25, b.y - b.h * 0.4, b.w * 0.5, b.h * 0.65);
      }
    }
    demo.bullets.length = write;

    // 스핏-Z LV.4(2줄) / LV.5(초극태 3줄 프리즘) 연속 레이저 시연
    if (shipId === "spit" && lv >= 4) {
      const beamW = lv >= 5 ? 24 : 14;
      sc.fillStyle = "rgba(56, 189, 248, 0.38)";
      sc.fillRect(shipX - beamW * 0.5, 0, beamW, shipY - 12);
      sc.fillStyle = lv >= 5 ? "#fef08a" : "#e0f2fe";
      sc.fillRect(shipX - (lv >= 5 ? 4.5 : 2.5), 0, lv >= 5 ? 9 : 5, shipY - 12);
      sc.fillStyle = "#ffffff";
      sc.fillRect(shipX - 2, 0, 4, shipY - 12);
    }
    // 크림슨-R LV.4~5 연속 드래곤 화염 방사 시연
    if (shipId === "crimson" && lv >= 4) {
      const coneW = lv >= 5 ? 36 : 22;
      const flH = lv >= 5 ? shipY - 4 : shipY * 0.78;
      sc.fillStyle = "rgba(244, 63, 94, 0.44)";
      sc.beginPath();
      sc.moveTo(shipX - 6, shipY - 12);
      sc.lineTo(shipX + 6, shipY - 12);
      sc.lineTo(shipX + coneW, shipY - 12 - flH);
      sc.lineTo(shipX - coneW, shipY - 12 - flH);
      sc.closePath();
      sc.fill();
      sc.fillStyle = "rgba(254, 240, 138, 0.75)";
      sc.beginPath();
      sc.moveTo(shipX - 3, shipY - 12);
      sc.lineTo(shipX + 3, shipY - 12);
      sc.lineTo(shipX + coneW * 0.42, shipY - 12 - flH * 0.85);
      sc.lineTo(shipX - coneW * 0.42, shipY - 12 - flH * 0.85);
      sc.closePath();
      sc.fill();
    }
    // 템페스트-V LV.3+ 공전 블레이드 가드 시연
    if (shipId === "tempest" && lv >= 3) {
      const bCnt = lv >= 5 ? 4 : 2;
      for (let k = 0; k < bCnt; k++) {
        const a = timeSec * 5.2 + (TWO_PI * k) / bCnt;
        const bx = shipX + Math.cos(a) * 28;
        const by = shipY + Math.sin(a) * 20;
        sc.fillStyle = "#34d399";
        sc.beginPath();
        sc.arc(bx, by, 4.5, 0, TWO_PI);
        sc.fill();
        sc.fillStyle = "#ffffff";
        sc.beginPath();
        sc.arc(bx, by, 2, 0, TWO_PI);
        sc.fill();
      }
    }

    // 4) 보조기(윙맨) LV.2+ (LV.4+ 4기) 시연
    if (lv >= 2) {
      const showcaseWingCell = getSpriteCell(`player_${shipId}`, 2, 0);
      const wList = lv >= 4 ? [[-24, 2], [24, 2], [-40, 10], [40, 10]] : [[-24, 2], [24, 2]];
      wList.forEach(([ox, oy]) => {
        if (showcaseWingCell) {
          drawTrimmedCell(sc, showcaseWingCell, shipX + ox, shipY + oy, 18, 18);
        } else {
          sc.fillStyle = "#38bdf8";
          sc.beginPath();
          sc.moveTo(shipX + ox, shipY + oy - 6);
          sc.lineTo(shipX + ox + 5, shipY + oy + 4);
          sc.lineTo(shipX + ox - 5, shipY + oy + 4);
          sc.closePath();
          sc.fill();
        }
      });
    }

    // 5) 기체 그림자 + 본체
    drawPlayerAircraft(sc, shipId, shipX + 10, shipY + 12, {
      bank,
      shadow: true,
      scale: 0.9,
    });
    drawPlayerAircraft(sc, shipId, shipX, shipY, {
      bank,
      propPhase: timeSec * 44,
      timeSec,
      boost: 1.35,
      scale: 0.98,
      skinId,
      power: lv,
    });

    return lv;
  }

  // 어트랙트 타이틀 화면용 3기체 V자 편대 라이브 비행 데모
  function drawAttractFormation(timeSec) {
    const swayX = Math.sin(timeSec * 0.9) * 34;
    const bank = Math.cos(timeSec * 0.9) * 0.55;
    const baseY = 365 + Math.sin(timeSec * 1.4) * 14;

    const formation = [
      { id: "falcon", x: CFG.width * 0.5 + swayX, y: baseY - 34, scale: 1.02 },
      { id: "spit", x: CFG.width * 0.5 - 58 + swayX * 0.92, y: baseY + 8, scale: 0.94 },
      { id: "fortress", x: CFG.width * 0.5 + 58 + swayX * 0.92, y: baseY + 12, scale: 0.94 },
      { id: "tempest", x: CFG.width * 0.5 - 110 + swayX * 0.84, y: baseY + 52, scale: 0.88 },
      { id: "crimson", x: CFG.width * 0.5 + 110 + swayX * 0.84, y: baseY + 54, scale: 0.88 },
    ];

    // 그림자 레이어
    formation.forEach((f) => {
      drawPlayerAircraft(ctx, f.id, f.x + 16, f.y + 22, {
        bank,
        shadow: true,
        scale: f.scale * 0.88,
      });
    });

    // 아군 편대기 본체 + 은은한 예광탄 연출
    formation.forEach((f, idx) => {
      const pulse = (timeSec * 2.2 + idx * 0.35) % 1;
      if (pulse < 0.28) {
        const travel = pulse * 320;
        ctx.save();
        ctx.fillStyle = "rgba(254, 240, 138, 0.55)";
        ctx.fillRect(f.x - 5, f.y - 26 - travel, 2.2, 14);
        ctx.fillRect(f.x + 3, f.y - 26 - travel, 2.2, 14);
        ctx.restore();
      }

      drawPlayerAircraft(ctx, f.id, f.x, f.y, {
        bank,
        propPhase: timeSec * 40 + idx * 1.3,
        timeSec,
        boost: 1.25,
        scale: f.scale,
      });
    });
  }

  // ==================== 11. 메인 프레임 렌더링 ====================

  function renderGame(state, titleScrollY, dt, timeSec) {
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;

    const activeStage = state ? state.stageDef : GAME_DATA.STAGES[0];
    const scrollVal = state ? state.scrollY : titleScrollY;

    ctx.save();

    // 화면 흔들림
    if (state && state.shake.timer > 0 && state.shake.intensity > 0) {
      const sx = (Math.random() - 0.5) * state.shake.intensity * 1.9;
      const sy = (Math.random() - 0.5) * state.shake.intensity * 1.9;
      ctx.translate(sx, sy);
    }

    // 1) 스테이지 테마별 배경 (32비트 스프라이트 무한 종스크롤 + 다층 패럴랙스 + 스테이지 페이드)
    drawBackground(scrollVal, activeStage, timeSec, dt);

    if (!state) {
      updateAndDrawLowerClouds(dt);
      drawAttractFormation(timeSec);
      updateAndDrawUpperClouds(dt);
      ctx.restore();
      return;
    }

    // 1-2) v6.0 Stage 1 항공모함 출격 갑판 & 수면 추락 물보라 링
    drawCarrierLaunchDeck(state, timeSec);
    if (state.splashes && state.splashes.length > 0) {
      for (let i = 0; i < state.splashes.length; i++) {
        const sp = state.splashes[i];
        const prog = sp.age / sp.life;
        const r = 4 + sp.maxRadius * prog;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - prog);
        ctx.strokeStyle = "#e0f2fe";
        ctx.lineWidth = 2.6 * (1 - prog * 0.6);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, r, 0, TWO_PI);
        ctx.stroke();
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, r * 0.62, 0, TWO_PI);
        ctx.stroke();
        ctx.restore();
      }
    }

    const themeKind = (activeStage.theme && activeStage.theme.kind) || "sea";

    // 2) 파괴된 지상/해상 잔해
    for (let i = 0; i < state.wrecks.length; i++) {
      const w = state.wrecks[i];
      ctx.save();
      ctx.globalAlpha = w.alpha;
      if (w.kind === "crater") {
        ctx.fillStyle = "#1c1917";
        ctx.beginPath();
        ctx.arc(w.x, w.y, w.radius, 0, TWO_PI);
        ctx.fill();
        ctx.fillStyle = "#44403c";
        ctx.beginPath();
        ctx.arc(w.x, w.y, w.radius * 0.52, 0, TWO_PI);
        ctx.fill();
      } else if (w.kind === "tank_wreck" || w.kind === "rail_wreck") {
        ctx.fillStyle = "#0c0a09";
        ctx.beginPath();
        ctx.roundRect(w.x - w.radius * 0.85, w.y - w.radius * 1.05, w.radius * 1.7, w.radius * 2.1, 3);
        ctx.fill();
        ctx.fillStyle = "#292524";
        ctx.beginPath();
        ctx.arc(w.x, w.y, w.radius * 0.52, 0, TWO_PI);
        ctx.fill();
      } else {
        ctx.fillStyle = "rgba(15, 23, 42, 0.62)";
        ctx.beginPath();
        ctx.ellipse(w.x, w.y, w.radius * 0.9, w.radius * 1.2, 0, 0, TWO_PI);
        ctx.fill();
        ctx.strokeStyle = "rgba(186, 230, 253, 0.25)";
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3) 해상/지상 적 (V자 항적 포함)
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.layer !== "ground") continue;
      if (e.id === "gunboat" || e.id === "ice_corvette") {
        drawShipWake(e.x, e.y - 16, 10, 26, timeSec, 0.42);
      } else if (e.id === "destroyer") {
        drawShipWake(e.x, e.y - 24, 16, 40, timeSec, 0.48);
      } else if (e.id === "sub_carrier" || e.id === "frost_cruiser") {
        drawShipWake(e.x, e.y - 26, 22, 46, timeSec, 0.55);
      }
      drawEnemy(e, timeSec, state.player, false);
      if (e.def.isMidBoss && e.hp > 0) {
        drawMidBossHpBar(e);
      }
    }

    // Stage 2 보스전 가로 철교 (열차 보스 바로 아래 레이어)
    if (themeKind === "desert" && state.bridgeY > -70) {
      drawHorizontalSteelBridge(state.bridgeY);
    }

    // 4) 보스 경고 실루엣 & 보스 (바다/철도/빙해 보스는 지상 레이어, 석양/성층권 보스는 공중 레이어)
    const isAirBossStage = themeKind === "sunset" || themeKind === "orbital";
    if (state.bossWarningTimer > 0) {
      drawBossWarningSilhouette(state, timeSec);
    }
    if (state.boss && !isAirBossStage) {
      drawBoss(state.boss, timeSec, state.player);
    }

    // 4-2) v7.0 물리 분리 추락 중인 보스 파츠 (날개/포탑) + 공중 적 추락 잔해
    if (state.detachedParts && state.detachedParts.length > 0) {
      for (let i = 0; i < state.detachedParts.length; i++) {
        const dp = state.detachedParts[i];
        const cell = getSpriteCell("boss_parts_sheet", dp.cellCol || 0, dp.cellRow || 0);
        if (cell) {
          const sz = (dp.size || 58) * (dp.scale || 1);
          drawTrimmedCell(ctx, cell, dp.x, dp.y, sz, sz, {
            rotate: dp.rot,
            alpha: Math.max(0.28, 1 - (dp.age / dp.life) * 0.55),
            flash: Math.floor(timeSec * 16 + i) % 2 === 0,
            flashAlpha: 0.32,
          });
        }
      }
    }

    // 4-2b) v6.0 격파 후 회전·축소 추락 중인 공중 적 (구름 아래 레이어로 낙하감 표현)
    if (state.fallingWrecks && state.fallingWrecks.length > 0) {
      for (let i = 0; i < state.fallingWrecks.length; i++) {
        const fw = state.fallingWrecks[i];
        const mapDef = ENEMY_SPRITE_MAP[fw.id];
        const cell = mapDef ? getSpriteCell(mapDef.sheet, mapDef.col, mapDef.row) : null;
        ctx.save();
        ctx.globalAlpha = Math.max(0.25, 1 - (fw.age / fw.life) * 0.55);
        if (cell) {
          const sz = mapDef.size * fw.scale;
          drawTrimmedCell(ctx, cell, fw.x, fw.y, sz, sz, {
            rotate: fw.rot,
            flash: Math.floor(timeSec * 18 + i) % 2 === 0,
            flashAlpha: 0.35,
          });
        } else {
          ctx.translate(fw.x, fw.y);
          ctx.rotate(fw.rot);
          ctx.fillStyle = "#1e293b";
          ctx.fillRect(-fw.radius * fw.scale, -fw.radius * fw.scale, fw.radius * 2 * fw.scale, fw.radius * 2 * fw.scale);
        }
        ctx.restore();
      }
    }

    // 5) 하층 구름 레이어 (해상/사막 위, 공중 아래)
    updateAndDrawLowerClouds(dt);

    // 공중/궤도 요새 보스는 하층 구름 위에 렌더링
    if (state.boss && isAirBossStage) {
      drawBoss(state.boss, timeSec, state.player);
    }

    // 6) 공중 적 그림자 -> 본체
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.layer !== "air") continue;
      ctx.save();
      ctx.translate(12, 16);
      drawEnemy(e, timeSec, state.player, true);
      ctx.restore();
    }
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.layer !== "air") continue;
      drawEnemy(e, timeSec, state.player, false);
      if (e.def.isMidBoss && e.hp > 0) {
        drawMidBossHpBar(e);
      } else if (e.maxHp >= 90 && e.hp < e.maxHp) {
        const bw = 30;
        ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
        ctx.fillRect(e.x - bw * 0.5, e.y - e.radius - 9, bw, 3.5);
        ctx.fillStyle = e.hp / e.maxHp <= 0.5 ? "#ef4444" : "#facc15";
        ctx.fillRect(e.x - bw * 0.5, e.y - e.radius - 9, bw * Math.max(0, e.hp / e.maxHp), 3.5);
      }
    }

    // 7) 드롭 아이템
    for (let i = 0; i < state.items.length; i++) {
      drawItem(state.items[i], timeSec);
    }

    // 7-2) 팔콘-P 네이팜 화염 장판 & 발키리-X 싱귤래리티 블랙홀 (shadowBlur 미사용)
    if (state.napalmZones && state.napalmZones.length > 0) {
      for (let i = 0; i < state.napalmZones.length; i++) {
        const nz = state.napalmZones[i];
        const fade = Math.min(1, (1 - nz.age / nz.life) * 2.2);
        const pulse = 0.92 + Math.sin(timeSec * 22 + i * 2) * 0.08;
        const r = nz.radius * pulse;
        ctx.save();
        ctx.globalAlpha = fade * 0.72;
        ctx.fillStyle = "rgba(220, 38, 38, 0.36)";
        ctx.beginPath();
        ctx.arc(nz.x, nz.y, r, 0, TWO_PI);
        ctx.fill();
        ctx.fillStyle = "rgba(249, 115, 22, 0.45)";
        ctx.beginPath();
        ctx.arc(nz.x, nz.y, r * 0.68, 0, TWO_PI);
        ctx.fill();
        ctx.fillStyle = "rgba(254, 240, 138, 0.52)";
        ctx.beginPath();
        ctx.arc(nz.x, nz.y, r * 0.34, 0, TWO_PI);
        ctx.fill();
        ctx.restore();
      }
    }

    if (state.blackHoles && state.blackHoles.length > 0) {
      for (let i = 0; i < state.blackHoles.length; i++) {
        const bh = state.blackHoles[i];
        const fade = Math.min(1, (1 - bh.age / bh.duration) * 3);
        const r = bh.radius * (0.45 + Math.min(0.55, bh.age * 1.6));
        ctx.save();
        ctx.translate(bh.x, bh.y);
        ctx.globalAlpha = fade;
        // 외곽 중력장 링
        ctx.strokeStyle = "rgba(192, 132, 252, 0.35)";
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.88, 0, TWO_PI);
        ctx.stroke();
        // 회전 강착 원반
        ctx.rotate(timeSec * 6.5);
        ctx.strokeStyle = "rgba(56, 189, 248, 0.7)";
        ctx.lineWidth = 2.6;
        ctx.setLineDash([12, 8]);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.56, 0, TWO_PI);
        ctx.stroke();
        ctx.setLineDash([]);
        // 암흑 코어
        ctx.fillStyle = "#090414";
        ctx.strokeStyle = "#e879f9";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 22 + Math.sin(timeSec * 20) * 2.5, 0, TWO_PI);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 7-3) v8.0 팔콘 네이팜 잔불 장판, 템페스트 소우 사이클론/참격 폭풍, 크림슨 불사조/운석
    if (state.flameZones && state.flameZones.length > 0) {
      for (let i = 0; i < state.flameZones.length; i++) {
        const fz = state.flameZones[i];
        const fade = Math.min(1, (1 - fz.age / fz.life) * 2.2);
        const r = fz.radius * (0.9 + Math.sin(timeSec * 24 + i * 3) * 0.1);
        ctx.save();
        ctx.globalAlpha = fade * 0.72;
        ctx.fillStyle = "rgba(234, 88, 12, 0.42)";
        ctx.beginPath();
        ctx.arc(fz.x, fz.y, r, 0, TWO_PI);
        ctx.fill();
        ctx.fillStyle = "rgba(254, 240, 138, 0.62)";
        ctx.beginPath();
        ctx.arc(fz.x, fz.y, r * 0.44, 0, TWO_PI);
        ctx.fill();
        ctx.restore();
      }
    }

    if (state.sawCyclones && state.sawCyclones.length > 0) {
      for (let i = 0; i < state.sawCyclones.length; i++) {
        const sc = state.sawCyclones[i];
        const r = sc.radius;
        ctx.save();
        ctx.translate(sc.x, sc.y);
        ctx.rotate(timeSec * 22 * (i % 2 === 0 ? 1 : -1));
        ctx.fillStyle = "rgba(16, 185, 129, 0.34)";
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.25, 0, TWO_PI);
        ctx.fill();
        ctx.fillStyle = "#10b981";
        ctx.strokeStyle = "#ecfdf5";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        const teeth = 8;
        for (let t = 0; t < teeth * 2; t++) {
          const a = (TWO_PI * t) / (teeth * 2);
          const rad = t % 2 === 0 ? r * 1.08 : r * 0.66;
          if (t === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.28, 0, TWO_PI);
        ctx.fill();
        ctx.restore();
      }
    }

    if (state.phoenixWaves && state.phoenixWaves.length > 0) {
      for (let i = 0; i < state.phoenixWaves.length; i++) {
        const ph = state.phoenixWaves[i];
        const hw = ph.width * 0.56;
        const pulse = 0.92 + Math.sin(timeSec * 36) * 0.1;
        ctx.save();
        ctx.translate(ph.x, ph.y);
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = "rgba(244, 63, 94, 0.72)";
        ctx.beginPath();
        ctx.moveTo(0, -44 * pulse);
        ctx.quadraticCurveTo(hw * 0.75, -18, hw * 1.25, 22);
        ctx.quadraticCurveTo(hw * 0.55, 8, 16, 40);
        ctx.lineTo(0, 20);
        ctx.lineTo(-16, 40);
        ctx.quadraticCurveTo(-hw * 0.55, 8, -hw * 1.25, 22);
        ctx.quadraticCurveTo(-hw * 0.75, -18, 0, -44 * pulse);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#fef08a";
        ctx.beginPath();
        ctx.moveTo(0, -34 * pulse);
        ctx.quadraticCurveTo(hw * 0.45, -8, hw * 0.72, 16);
        ctx.lineTo(0, 6);
        ctx.lineTo(-hw * 0.72, 16);
        ctx.quadraticCurveTo(-hw * 0.45, -8, 0, -34 * pulse);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    if (state.bladeSlashes && state.bladeSlashes.length > 0) {
      for (let i = 0; i < state.bladeSlashes.length; i++) {
        const bs = state.bladeSlashes[i];
        const fade = Math.max(0, 1 - bs.age / bs.life);
        ctx.save();
        ctx.translate(bs.x, bs.y);
        ctx.rotate(bs.angle);
        ctx.globalAlpha = fade;
        ctx.fillStyle = bs.color || "#10b981";
        ctx.beginPath();
        ctx.moveTo(-bs.len * 0.5, 0);
        ctx.quadraticCurveTo(0, -10 * fade, bs.len * 0.5, 0);
        ctx.quadraticCurveTo(0, 10 * fade, -bs.len * 0.5, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(-bs.len * 0.42, -1.6 * fade, bs.len * 0.84, 3.2 * fade);
        ctx.restore();
      }
    }

    if (state.meteors && state.meteors.length > 0) {
      for (let i = 0; i < state.meteors.length; i++) {
        const mt = state.meteors[i];
        if (mt.delay > 0 || mt.curX === undefined) continue;
        ctx.save();
        ctx.strokeStyle = "rgba(244, 63, 94, 0.7)";
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(mt.curX, mt.curY);
        ctx.lineTo(mt.curX + 32, mt.curY - 72);
        ctx.stroke();
        ctx.fillStyle = "#f97316";
        ctx.beginPath();
        ctx.arc(mt.curX, mt.curY, 12, 0, TWO_PI);
        ctx.fill();
        ctx.fillStyle = "#fef08a";
        ctx.beginPath();
        ctx.arc(mt.curX, mt.curY, 6, 0, TWO_PI);
        ctx.fill();
        ctx.restore();
      }
    }

    // 8) 스핏-Z LV.4(2줄)/LV.5(3줄 초극태 프리즘) 연속 레이저 & 크림슨-R LV.4~5 드래곤 화염 방사
    const pCur = state.player;
    if (
      pCur &&
      pCur.alive &&
      pCur.respawnState === "active" &&
      pCur.shipDef.id === "spit" &&
      pCur.power >= 4 &&
      !(state.intro && state.intro.active) &&
      !(state.stageOutro && state.stageOutro.active)
    ) {
      const topY = pCur.spitLaserEndY || 0;
      const botY = pCur.y - 16;
      if (botY > topY) {
        const pulse = 1 + Math.sin(timeSec * 48) * 0.16;
        const isPrism = pCur.power >= 5;
        const beamXs = isPrism ? [-11, 0, 11] : [-4.5, 4.5];
        beamXs.forEach((ox, bIdx) => {
          const lx = pCur.x + ox;
          const isCenter = isPrism && bIdx === 1;
          ctx.fillStyle = isCenter ? "rgba(254, 240, 138, 0.36)" : "rgba(56, 189, 248, 0.36)";
          ctx.fillRect(lx - (isCenter ? 8.5 : 5.2) * pulse, topY, (isCenter ? 17 : 10.4) * pulse, botY - topY);
          ctx.fillStyle = isCenter ? "#7dd3fc" : "#38bdf8";
          ctx.fillRect(lx - (isCenter ? 4.2 : 2.5), topY, isCenter ? 8.4 : 5, botY - topY);
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(lx - (isCenter ? 2.0 : 1.0), topY, isCenter ? 4.0 : 2.0, botY - topY);
        });
        if (topY > 0) {
          ctx.fillStyle = isPrism ? "rgba(254, 240, 138, 0.78)" : "rgba(125, 211, 252, 0.7)";
          ctx.beginPath();
          ctx.arc(pCur.x, topY, (isPrism ? 16 : 9) * pulse, 0, TWO_PI);
          ctx.fill();
        }
      }
    }

    if (
      pCur &&
      pCur.alive &&
      pCur.respawnState === "active" &&
      pCur.shipDef.id === "crimson" &&
      pCur.power >= 4 &&
      !(state.intro && state.intro.active) &&
      !(state.stageOutro && state.stageOutro.active)
    ) {
      const topY = pCur.crimsonFlameEndY || 0;
      const botY = pCur.y - 16;
      if (botY > topY) {
        const isHell = pCur.power >= 5;
        const flick = 0.9 + Math.sin(timeSec * 52) * 0.14;
        const topHalfW = (isHell ? 42 : 24) * flick;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = "rgba(225, 29, 72, 0.45)";
        ctx.beginPath();
        ctx.moveTo(pCur.x - (isHell ? 10 : 6), botY);
        ctx.lineTo(pCur.x + (isHell ? 10 : 6), botY);
        ctx.lineTo(pCur.x + topHalfW, topY);
        ctx.lineTo(pCur.x - topHalfW, topY);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "rgba(249, 115, 22, 0.56)";
        ctx.beginPath();
        ctx.moveTo(pCur.x - (isHell ? 6 : 4), botY);
        ctx.lineTo(pCur.x + (isHell ? 6 : 4), botY);
        ctx.lineTo(pCur.x + topHalfW * 0.62, topY + 14);
        ctx.lineTo(pCur.x - topHalfW * 0.62, topY + 14);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "rgba(254, 240, 138, 0.78)";
        ctx.beginPath();
        ctx.moveTo(pCur.x - 3, botY);
        ctx.lineTo(pCur.x + 3, botY);
        ctx.lineTo(pCur.x + topHalfW * 0.25, topY + 28);
        ctx.lineTo(pCur.x - topHalfW * 0.25, topY + 28);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    for (let i = 0; i < state.playerBeams.length; i++) {
      const bm = state.playerBeams[i];
      const delay = bm.chargeDelay || 0;
      const ringCell = getSpriteCell("bullets_player", 3, 1);
      // 스트라이커즈 레퍼런스 3번 사진: 양 날개 쌍열 수직 슈퍼 레이저 빔
      const beamOffsets = [-18, 18];
      if (bm.age < delay) {
        const cProg = bm.age / Math.max(0.01, delay);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        beamOffsets.forEach((ox) => {
          if (ringCell) {
            const rSz = 16 + cProg * 28;
            drawTrimmedCell(ctx, ringCell, bm.x + ox, bm.y - 4, rSz, rSz, {
              rotate: timeSec * 12 * (ox < 0 ? 1 : -1),
              alpha: 0.7 + cProg * 0.3,
            });
          }
        });
        ctx.restore();
      } else {
        const activeAge = bm.age - delay;
        const fade = Math.max(0, 1 - activeAge / bm.duration);
        const pulse = 0.88 + Math.sin(timeSec * 65) * 0.14;
        const bw = Math.max(12, bm.width * 0.44) * pulse * Math.min(1, fade * 3.2);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        beamOffsets.forEach((ox) => {
          const bx = bm.x + ox;
          // 외곽 청색 플라즈마 글로우
          const g = ctx.createLinearGradient(bx - bw * 1.15, 0, bx + bw * 1.15, 0);
          g.addColorStop(0, "rgba(37, 99, 235, 0)");
          g.addColorStop(0.22, "rgba(56, 189, 248, 0.78)");
          g.addColorStop(0.5, "rgba(255, 255, 255, 1)");
          g.addColorStop(0.78, "rgba(56, 189, 248, 0.78)");
          g.addColorStop(1, "rgba(37, 99, 235, 0)");
          ctx.fillStyle = g;
          ctx.fillRect(bx - bw * 1.15, 0, bw * 2.3, bm.y);
          // 눈부신 순백 중심 코어
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(bx - bw * 0.28, 0, bw * 0.56, bm.y);
          // 기체 날개 발사구 플라즈마 링
          if (ringCell) {
            drawTrimmedCell(ctx, ringCell, bx, bm.y - 2, 34 * pulse, 34 * pulse, {
              rotate: timeSec * 14 * (ox < 0 ? 1 : -1),
            });
          }
        });
        ctx.restore();
      }
    }

    if (state.lightningArcs && state.lightningArcs.length > 0) {
      for (let i = 0; i < state.lightningArcs.length; i++) {
        const arc = state.lightningArcs[i];
        const alpha = Math.max(0, 1 - arc.age / arc.life);
        ctx.save();
        ctx.globalAlpha = alpha;
        const segs = 5;
        ctx.strokeStyle = arc.color || "#38bdf8";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(arc.x1, arc.y1);
        for (let s = 1; s < segs; s++) {
          const t = s / segs;
          const mx = arc.x1 + (arc.x2 - arc.x1) * t + (Math.sin(timeSec * 80 + s * 7 + i) * 10);
          const my = arc.y1 + (arc.y2 - arc.y1) * t + (Math.cos(timeSec * 70 + s * 5 + i) * 8);
          ctx.lineTo(mx, my);
        }
        ctx.lineTo(arc.x2, arc.y2);
        ctx.stroke();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }
    }

    if (state.novaRings) {
      for (let i = 0; i < state.novaRings.length; i++) {
        const nr = state.novaRings[i];
        const prog = nr.age / nr.life;
        const r = nr.maxRadius * (0.18 + 0.82 * Math.pow(prog, 0.65));
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - prog);
        ctx.strokeStyle = nr.color || "#c084fc";
        ctx.lineWidth = 10 * (1 - prog * 0.7);
        ctx.beginPath();
        ctx.arc(nr.x, nr.y, r, 0, TWO_PI);
        ctx.stroke();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 3 * (1 - prog * 0.6);
        ctx.beginPath();
        ctx.arc(nr.x, nr.y, r * 0.92, 0, TWO_PI);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 9) 플레이어 투사체 & 총구 화염
    drawPlayerBullets(state.playerBullets, timeSec);
    if (state.muzzleFlashes) drawMuzzleFlashes(state.muzzleFlashes);

    // 10) 폭탄(지원 폭격) 아군 편대기 & 발키리-X 위성 궤도 격자 포격
    for (let i = 0; i < state.bombs.length; i++) {
      const bm = state.bombs[i];
      if (bm.type === "orbital_grid" || bm.type === "orbital_beam") {
        const tel = bm.telegraph || 0.3;
        if (bm.age < tel) {
          // 0.3초 붉은 X자·격자 조준선
          const blink = 0.55 + Math.sin(timeSec * 45) * 0.4;
          ctx.save();
          ctx.strokeStyle = `rgba(239, 68, 68, ${blink.toFixed(2)})`;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          // X자 대각선
          ctx.moveTo(0, 0); ctx.lineTo(CFG.width, CFG.height);
          ctx.moveTo(CFG.width, 0); ctx.lineTo(0, CFG.height);
          // 세로/가로 격자
          [90, 180, 270].forEach((gx) => { ctx.moveTo(gx, 0); ctx.lineTo(gx, CFG.height); });
          [160, 320, 480].forEach((gy) => { ctx.moveTo(0, gy); ctx.lineTo(CFG.width, gy); });
          ctx.stroke();
          ctx.restore();
        } else {
          // 궤도 광선 격자 일제 포격
          const fade = Math.min(1, (1 - (bm.age - tel) / Math.max(0.1, bm.duration - tel)) * 2.5);
          const w = (26 + Math.sin(timeSec * 50) * 5) * fade;
          ctx.save();
          ctx.strokeStyle = `rgba(192, 132, 252, ${(0.42 * fade).toFixed(2)})`;
          ctx.lineWidth = w * 1.6;
          ctx.beginPath();
          ctx.moveTo(0, 0); ctx.lineTo(CFG.width, CFG.height);
          ctx.moveTo(CFG.width, 0); ctx.lineTo(0, CFG.height);
          [90, 180, 270].forEach((gx) => { ctx.moveTo(gx, 0); ctx.lineTo(gx, CFG.height); });
          [160, 320, 480].forEach((gy) => { ctx.moveTo(0, gy); ctx.lineTo(CFG.width, gy); });
          ctx.stroke();

          ctx.strokeStyle = `rgba(56, 189, 248, ${(0.78 * fade).toFixed(2)})`;
          ctx.lineWidth = w * 0.72;
          ctx.stroke();

          ctx.strokeStyle = `rgba(255, 255, 255, ${(0.95 * fade).toFixed(2)})`;
          ctx.lineWidth = w * 0.28;
          ctx.stroke();
          ctx.restore();
        }
      }
      for (let j = 0; j < bm.planes.length; j++) {
        const pl = bm.planes[j];
        ctx.save();
        ctx.translate(pl.x + 14, pl.y + 18);
        if (pl.vx) ctx.rotate(Math.PI * 0.5);
        drawPlayerAircraft(ctx, "fortress", 0, 0, { shadow: true, scale: 1.05 });
        ctx.restore();

        ctx.save();
        ctx.translate(pl.x, pl.y);
        if (pl.vx) ctx.rotate(Math.PI * 0.5);
        drawPlayerAircraft(ctx, "fortress", 0, 0, {
          propPhase: timeSec * 42,
          timeSec,
          boost: 1.35,
          scale: 1.05,
        });
        ctx.restore();
      }
    }

    // 11) 플레이어 윙팁 비행운 + 윙맨 + 아군 기체 ("dead" 구간에는 화면에서 완전히 숨김)
    const p = state.player;
    if (p.alive && p.respawnState !== "dead") {
      drawWingtipTrails(p.trails);

      const isEntering = p.respawnState === "entering";
      const isOutroFly = state.stageOutro && state.stageOutro.active && state.stageOutro.phase === 2;
      const blinkHide =
        p.invuln > 0 &&
        !isEntering &&
        !isOutroFly &&
        !(state.intro && state.intro.active) &&
        Math.floor(p.invuln * 18) % 2 === 0;
      const lvl = p.shipDef.levels[Math.min(p.power - 1, p.shipDef.levels.length - 1)];

      // v2.0 하이퍼 오버드라이브 잔상(애프터이미지) & 황금 에너지 오라
      if (p.afterimages && p.afterimages.length > 0) {
        for (let i = 0; i < p.afterimages.length; i++) {
          const ai = p.afterimages[i];
          ctx.save();
          ctx.globalAlpha = Math.max(0, (1 - ai.age / ai.life) * 0.36);
          drawPlayerAircraft(ctx, p.shipDef.id, ai.x, ai.y, {
            bank: ai.bank,
            propPhase: p.propPhase,
            timeSec,
            boost: 1.5,
            skinId: "royal_gold",
          });
          ctx.restore();
        }
      }
      if (p.hyperTimer > 0) {
        ctx.save();
        const auraR = 26 + Math.sin(timeSec * 22) * 3;
        const ag = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, auraR);
        ag.addColorStop(0, "rgba(254, 240, 138, 0.45)");
        ag.addColorStop(0.6, "rgba(56, 189, 248, 0.25)");
        ag.addColorStop(1, "rgba(254, 240, 138, 0)");
        ctx.fillStyle = ag;
        ctx.beginPath();
        ctx.arc(p.x, p.y, auraR, 0, TWO_PI);
        ctx.fill();
        ctx.restore();
      }

      const activeWings = p.hyperTimer > 0 ? Math.max(lvl.wingmen || 0, 2) : lvl.wingmen || 0;
      if (activeWings >= 2) {
        for (let wi = 0; wi < activeWings && wi < p.wingmen.length; wi++) {
          const w = p.wingmen[wi];
          drawWingman(w.x + 10, w.y + 14, p.propPhase, true, p.shipDef.id);
          if (!blinkHide) drawWingman(w.x, w.y, p.propPhase, false, p.shipDef.id);
        }
      }

      const introBoost = isOutroFly
        ? 2.8
        : isEntering
        ? 2.15
        : state.intro && state.intro.active && state.intro.timer > state.intro.duration - 1.1
        ? 2.1
        : p.hyperTimer > 0
        ? 1.75
        : 1;

      // v7.0 스트라이커즈식 선명한 고도 그림자 (우하단 넉넉한 고도 오프셋)
      let takeoffScale = 1;
      let shadowDx = 24;
      let shadowDy = 28;
      if (state.intro && state.intro.active && state.stageDef && state.stageDef.number === 1 && state.gameMode !== "boss_rush") {
        const tProg = Math.max(0, Math.min(1, 1 - state.intro.timer / Math.max(0.1, state.intro.duration)));
        const lift = Math.min(1, tProg / 0.72);
        const easeLift = 1 - Math.pow(1 - lift, 2);
        takeoffScale = 0.64 + 0.36 * easeLift;
        shadowDx = 3 + 21 * easeLift;
        shadowDy = 5 + 23 * easeLift;
      }

      if (!blinkHide) {
        drawPlayerAircraft(ctx, p.shipDef.id, p.x + shadowDx, p.y + shadowDy, {
          bank: p.bank,
          shadow: true,
          scale: (p.armoredModeTimer > 0 ? 1.15 : 0.74) * takeoffScale,
        });
        drawPlayerAircraft(ctx, p.shipDef.id, p.x, p.y, {
          bank: p.bank,
          propPhase: p.propPhase,
          timeSec,
          boost: introBoost,
          skinId: p.skinId || "default",
          power: p.power,
          armoredMode: p.armoredModeTimer > 0,
          scale: takeoffScale,
        });

        // v8.0 기체별 고유 능력 시각 표시 (shadowBlur 미사용)
        if (p.shipDef.id === "fortress" && p.armShieldReady) {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(timeSec * 0.8);
          const sr = 27 + Math.sin(timeSec * 8) * 1.4;
          ctx.strokeStyle = "rgba(163, 230, 53, 0.82)";
          ctx.fillStyle = "rgba(132, 204, 22, 0.12)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          for (let h = 0; h < 6; h++) {
            const ha = (TWO_PI * h) / 6;
            if (h === 0) ctx.moveTo(Math.cos(ha) * sr, Math.sin(ha) * sr);
            else ctx.lineTo(Math.cos(ha) * sr, Math.sin(ha) * sr);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        if (p.shipDef.id === "spit" && p.overclockTimer > 0) {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(-timeSec * 6);
          ctx.strokeStyle = "rgba(56, 189, 248, 0.88)";
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.arc(0, 0, 26, 0, TWO_PI);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }

        if (p.shipDef.id === "valkyrie" && (p.focused || p.formationFocused) && p.valkyrieDeflectCd <= 0) {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.strokeStyle = "rgba(232, 121, 249, 0.55)";
          ctx.lineWidth = 1.6;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.arc(0, 0, 35, 0, TWO_PI);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }

        if (p.shipDef.id === "tempest" && lvl.bladeGuardCount > 0) {
          const bCount = lvl.bladeGuardCount;
          const guardR = p.power >= 5 ? 32 : 28;
          for (let bi = 0; bi < bCount; bi++) {
            const ang = (p.tempestGuardAngle || 0) + (TWO_PI * bi) / bCount;
            const bx = p.x + Math.cos(ang) * guardR;
            const by = p.y + Math.sin(ang) * guardR;
            ctx.save();
            ctx.translate(bx, by);
            ctx.rotate(ang + Math.PI * 0.5);
            ctx.fillStyle = p.tempestGuardCd <= 0 ? "#34d399" : "rgba(16, 185, 129, 0.52)";
            ctx.beginPath();
            ctx.moveTo(0, -8);
            ctx.lineTo(4.5, 2);
            ctx.lineTo(0, 7);
            ctx.lineTo(-4.5, 2);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = "#ecfdf5";
            ctx.fillRect(-1.1, -5, 2.2, 8);
            ctx.restore();
          }
        }
      }

      // SHIFT 정밀 저속 이동 또는 모바일 터치 드래그 시 피탄 판정 코어 & 그레이즈/위험 감지 링 시각화
      if (!isEntering && !isOutroFly && (p.focused || p.touchActive)) {
        const hitR = p.shipDef.stats.hitboxRadius;
        const grazeR = CFG.grazeRadius || 22;
        let nearDanger = false;
        const dangerRSq = 62 * 62;
        for (let bi = 0; bi < state.enemyBullets.length; bi++) {
          const eb = state.enemyBullets[bi];
          const dx = eb.x - p.x;
          const dy = eb.y - p.y;
          if (dx * dx + dy * dy <= dangerRSq) {
            nearDanger = true;
            break;
          }
        }

        ctx.save();
        ctx.translate(p.x, p.y);
        // 외곽 그레이즈 / 근접 탄막 위험 감지 링 (점선 회전)
        ctx.save();
        ctx.rotate(timeSec * (nearDanger ? 5.2 : 2.4));
        ctx.strokeStyle = nearDanger
          ? "rgba(248, 113, 113, 0.78)"
          : p.focused
          ? "rgba(56, 189, 248, 0.48)"
          : "rgba(56, 189, 248, 0.28)";
        ctx.lineWidth = nearDanger ? 1.5 : 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, grazeR, 0, TWO_PI);
        ctx.stroke();
        ctx.restore();

        // 실제 피탄 코어 (붉은 글로우 + 선명한 흰색 중심점)
        ctx.fillStyle = nearDanger ? "rgba(239, 68, 68, 0.65)" : "rgba(239, 68, 68, 0.42)";
        ctx.beginPath();
        ctx.arc(0, 0, hitR + 3, 0, TWO_PI);
        ctx.fill();

        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = "#ef4444";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, hitR, 0, TWO_PI);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 12) 4단계 다층 폭발, 피탄 도트 스파크 & 파티클
    drawExplosions(state.explosions);
    if (state.hitSparkSprites) drawHitSparkSprites(state.hitSparkSprites);
    drawParticles(state.particles);

    // 13) 상층 반투명 구름 & 스테이지별 기상 효과 (눈보라/모래바람/갓레이/유성)
    updateAndDrawUpperClouds(dt);
    drawWeatherOverlay(themeKind, timeSec);

    // 13-2) 팔콘-P 멀티 락온 표적(LOCK) & 스핏-Z EMP 타임 슬로우 틴트 & 도돈파치식 히트 콤보 게이지
    if (state.lockReticles && state.lockReticles.length > 0) {
      for (let i = 0; i < state.lockReticles.length; i++) {
        const lr = state.lockReticles[i];
        const alpha = Math.max(0, 1 - lr.age / lr.life);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(lr.x, lr.y);
        const s = 14 + (1 - alpha) * 4;
        ctx.strokeStyle = "#ef4444";
        ctx.lineWidth = 2;
        ctx.strokeRect(-s, -s, s * 2, s * 2);
        ctx.fillStyle = "#fca5a5";
        ctx.font = '900 8px "Courier New", monospace';
        ctx.textAlign = "center";
        ctx.fillText("LOCK", 0, -s - 4);
        ctx.restore();
      }
    }

    if (state.empSlowTimer > 0) {
      ctx.save();
      ctx.fillStyle = "rgba(14, 165, 233, 0.12)";
      ctx.fillRect(0, 0, CFG.width, CFG.height);
      ctx.restore();
    }

    if (state.hitCombo >= 5 && state.comboTimer > 0) {
      const ratio = Math.max(0, Math.min(1, state.comboTimer / 2.6));
      const mult =
        state.hitCombo >= 80
          ? "x2.5"
          : state.hitCombo >= 50
          ? "x2.0"
          : state.hitCombo >= 25
          ? "x1.5"
          : state.hitCombo >= 10
          ? "x1.2"
          : "";
      const cx = CFG.width - 10;
      const cy = 82;
      ctx.save();
      ctx.textAlign = "right";
      ctx.font = '900 16px "Arial Black", Impact, sans-serif';
      ctx.fillStyle = "#020617";
      ctx.fillText(`${state.hitCombo} HIT!`, cx + 1.5, cy + 1.5);
      ctx.fillStyle = state.hitCombo >= 50 ? "#fde047" : state.hitCombo >= 25 ? "#fb923c" : "#38bdf8";
      ctx.fillText(`${state.hitCombo} HIT!`, cx, cy);
      if (mult) {
        ctx.font = '800 9px "Courier New", monospace';
        ctx.fillStyle = "#fef08a";
        ctx.fillText(`BONUS ${mult}`, cx, cy + 12);
      }
      // 콤보 게이지 바
      const barW = 74;
      ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
      ctx.fillRect(cx - barW, cy + 16, barW, 5);
      ctx.fillStyle = ratio < 0.3 ? "#ef4444" : "#facc15";
      ctx.fillRect(cx - barW, cy + 16, barW * ratio, 5);
      ctx.restore();
    }

    // v2.0 하이퍼 오버드라이브 화면 외곽 골드 프레임 펄스
    if (p.alive && p.hyperTimer > 0) {
      ctx.save();
      const hpulse = 0.35 + 0.35 * Math.sin(timeSec * 16);
      ctx.strokeStyle = `rgba(250, 204, 21, ${hpulse.toFixed(2)})`;
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, CFG.width - 6, CFG.height - 6);
      ctx.restore();
    }

    // 14) 적 탄환 (시인성 최우선: 구름 위 최상단 레이어)
    drawEnemyBullets(state.enemyBullets, timeSec);

    // 15) 플로팅 텍스트
    ctx.textAlign = "center";
    ctx.font = '900 11px "Courier New", monospace';
    for (let i = 0; i < state.floatingTexts.length; i++) {
      const ft = state.floatingTexts[i];
      ctx.globalAlpha = Math.max(0, 1 - ft.age / ft.life);
      ctx.fillStyle = "#020617";
      ctx.fillText(ft.text, ft.x + 1.2, ft.y + 1.2);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;

    // 16) 스테이지 출격 인트로 & 클리어 전진 이탈 배너
    drawStageIntroBanner(state);
    drawStageOutroBanner(state);

    // 17) 화면 플래시
    if (state.flash.alpha > 0.01) {
      ctx.fillStyle = state.flash.color;
      ctx.globalAlpha = state.flash.alpha;
      ctx.fillRect(0, 0, CFG.width, CFG.height);
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  return {
    init,
    resize,
    renderGame,
    drawShipPreview,
    drawShipShowcase,
    setQuality,
    setDeckMode,
    preloadCoreSprites,
  };
})();
