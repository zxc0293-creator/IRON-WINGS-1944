// renderer.js - IRON WINGS 1944 90년대 32비트 아케이드 HiDPI Canvas 2D 렌더러
const RENDERER = (() => {
  const CFG = GAME_DATA.CONFIG;
  const TWO_PI = Math.PI * 2;

  let canvas = null;
  let ctx = null;
  let dpr = 1;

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
  }

  function resize() {
    if (!canvas || !ctx) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(CFG.width * dpr);
    const targetH = Math.round(CFG.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
  }

  function initExternalSprites() {
    const ext = GAME_DATA.EXTERNAL_SPRITES || {};
    Object.keys(ext).forEach((key) => {
      const img = new Image();
      img.src = ext[key];
      externalImages[key] = img;
    });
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

  // ==================== 1. 입체 스크롤 배경 (바다 / 섬 / 2층 구름) ====================

  function drawSeaAndIslands(scrollY, stageDef, timeSec) {
    // 1) 깊이감 있는 해수면 그라데이션
    const seaGrad = ctx.createLinearGradient(0, 0, 0, CFG.height);
    seaGrad.addColorStop(0, "#07253e");
    seaGrad.addColorStop(0.5, "#0b3556");
    seaGrad.addColorStop(1, "#092a46");
    ctx.fillStyle = seaGrad;
    ctx.fillRect(0, 0, CFG.width, CFG.height);

    // 2) 해저 수심 음영 대역 (느린 스크롤로 입체감)
    const bandSpacing = 128;
    const deepOffset = (scrollY * 0.42) % bandSpacing;
    for (let y = -bandSpacing; y < CFG.height + bandSpacing; y += bandSpacing) {
      const yy = y + deepOffset;
      const bg = ctx.createLinearGradient(0, yy, 0, yy + 72);
      bg.addColorStop(0, "rgba(4, 20, 36, 0)");
      bg.addColorStop(0.5, "rgba(4, 20, 36, 0.28)");
      bg.addColorStop(1, "rgba(4, 20, 36, 0)");
      ctx.fillStyle = bg;
      ctx.fillRect(0, yy, CFG.width, 72);
    }

    // 3) 반짝이는 파도 하이라이트 (2겹 파도)
    const waveStep = 44;
    const waveOff = scrollY % waveStep;
    ctx.lineCap = "round";
    for (let row = -1; row < 17; row++) {
      const y = row * waveStep + waveOff;
      for (let col = 0; col < 6; col++) {
        const seed = row * 7 + col * 13;
        const wx = ((col * 68 + (row % 2) * 34 + Math.sin(timeSec * 1.4 + seed) * 7) % (CFG.width + 40)) - 20;
        const sparkle = 0.08 + 0.12 * (0.5 + 0.5 * Math.sin(timeSec * 3.1 + seed));
        ctx.strokeStyle = `rgba(186, 230, 253, ${sparkle.toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(wx - 9, y);
        ctx.quadraticCurveTo(wx, y - 2.4, wx + 9, y);
        ctx.stroke();

        if ((col + row) % 3 === 0) {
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

  function drawCloudCluster(c, x, y, r, alpha, isShadow) {
    c.save();
    const g = c.createRadialGradient(x - r * 0.2, y - r * 0.2, r * 0.1, x, y, r * 1.4);
    if (isShadow) {
      g.addColorStop(0, `rgba(4, 15, 28, ${alpha})`);
      g.addColorStop(1, "rgba(4, 15, 28, 0)");
    } else {
      g.addColorStop(0, `rgba(248, 250, 252, ${alpha})`);
      g.addColorStop(0.55, `rgba(226, 232, 240, ${alpha * 0.65})`);
      g.addColorStop(1, "rgba(203, 213, 225, 0)");
    }
    c.fillStyle = g;
    const puffs = [
      [0, 0, 1.0],
      [-r * 0.65, r * 0.18, 0.72],
      [r * 0.68, r * 0.14, 0.76],
      [-r * 0.25, -r * 0.36, 0.65],
      [r * 0.3, -r * 0.3, 0.6],
    ];
    for (let i = 0; i < puffs.length; i++) {
      c.beginPath();
      c.arc(x + puffs[i][0], y + puffs[i][1], r * puffs[i][2], 0, TWO_PI);
      c.fill();
    }
    c.restore();
  }

  function updateAndDrawLowerClouds(dt) {
    for (let i = 0; i < lowerClouds.length; i++) {
      const c = lowerClouds[i];
      c.y += c.speed * dt;
      if (c.y > CFG.height + 90) {
        c.y = -90;
        c.x = (c.x + 127) % CFG.width;
      }
      drawCloudCluster(ctx, c.x + 12, c.y + 16, c.r, 0.16, true);
      drawCloudCluster(ctx, c.x, c.y, c.r * 0.9, 0.09, false);
    }
  }

  function updateAndDrawUpperClouds(dt) {
    for (let i = 0; i < upperClouds.length; i++) {
      const c = upperClouds[i];
      c.y += c.speed * dt;
      if (c.y > CFG.height + 100) {
        c.y = -100;
        c.x = (c.x + 113) % CFG.width;
      }
      drawCloudCluster(ctx, c.x, c.y, c.r, 0.18, false);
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
    } = opts;

    const extImg = getExternalImage(shipId);
    if (!shadow && extImg) {
      c.save();
      c.translate(x, y);
      c.rotate(bank * 0.14);
      c.scale((1 - Math.abs(bank) * 0.2) * scale, scale);
      c.drawImage(extImg, -extImg.width * 0.5, -extImg.height * 0.5);
      c.restore();
      return;
    }

    c.save();
    c.translate(x, y);
    const bankScaleX = 1 - Math.abs(bank) * 0.22;
    c.rotate(bank * 0.14);
    c.scale(bankScaleX * scale, scale);

    if (shadow) {
      c.globalAlpha = 0.32;
      c.fillStyle = "#020617";
      drawPlayerSilhouette(c, shipId);
      c.restore();
      return;
    }

    // 배기 화염 (기체 아래)
    if (shipId === "falcon") {
      drawAfterburner(c, -9.5, 11, 10, 4.2, timeSec, boost);
      drawAfterburner(c, 9.5, 11, 10, 4.2, timeSec, boost);
    } else if (shipId === "spit") {
      drawAfterburner(c, 0, 14, 13, 5.2, timeSec, boost);
    } else {
      drawAfterburner(c, -10.5, 10, 9, 4.5, timeSec, boost);
      drawAfterburner(c, 10.5, 10, 9, 4.5, timeSec, boost);
      drawAfterburner(c, 0, 15, 11, 5, timeSec, boost);
    }

    if (shipId === "falcon") {
      drawFalconDetailed(c, bank, propPhase);
    } else if (shipId === "spit") {
      drawSpitDetailed(c, bank, propPhase);
    } else {
      drawFortressDetailed(c, bank, propPhase);
    }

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

  function drawWingman(x, y, propPhase, shadow = false) {
    ctx.save();
    ctx.translate(x, y);
    if (shadow) {
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = "#020617";
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(9, 2);
      ctx.lineTo(3, 7);
      ctx.lineTo(-3, 7);
      ctx.lineTo(-9, 2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }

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
    ctx.restore();
  }

  // ==================== 4. 32비트급 적 기체 7종 ====================

  function drawEnemy(e, timeSec, player, shadow = false) {
    const flash = e.hitFlash > 0;
    const extImg = getExternalImage(e.def.sprite);
    if (!shadow && !flash && extImg) {
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.drawImage(extImg, -extImg.width * 0.5, -extImg.height * 0.5);
      ctx.restore();
      return;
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
    }

    ctx.restore();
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

  // ==================== 5. 보스 거대 쌍동 전함 & 2페이즈 개방 연출 ====================

  function drawBossWarningSilhouette(state, timeSec) {
    if (state.bossWarningTimer <= 0) return;
    const prog = 1 - Math.min(1, state.bossWarningTimer / 2.6);

    // 1) 화면 상단/테두리 붉은 경고 비네트 점멸
    const pulse = 0.45 + 0.55 * Math.abs(Math.sin(timeSec * 8));
    const topVignette = ctx.createLinearGradient(0, 0, 0, 180);
    topVignette.addColorStop(0, `rgba(220, 38, 38, ${(0.42 * pulse).toFixed(3)})`);
    topVignette.addColorStop(1, "rgba(220, 38, 38, 0)");
    ctx.fillStyle = topVignette;
    ctx.fillRect(0, 0, CFG.width, 180);

    // 2) 거대 전함의 어두운 실루엣 & 물보라가 상단에서 서서히 올라옴
    const sx = CFG.width * 0.5;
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

  function drawBoss(boss, timeSec, player) {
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

    // 7) 2페이즈 중앙 레이저(예고선 -> 발사)
    if (boss.cannon) {
      const cn = boss.cannon;
      const beamTop = y + 16;
      const beamH = CFG.height - beamTop;

      if (cn.age < cn.telegraph) {
        const blink = Math.floor(cn.age * 24) % 2 === 0;
        ctx.fillStyle = blink ? "rgba(239, 68, 68, 0.24)" : "rgba(250, 204, 21, 0.14)";
        ctx.fillRect(x - cn.width * 0.5, beamTop, cn.width, beamH);
        ctx.strokeStyle = "#ef4444";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x - cn.width * 0.5, beamTop);
        ctx.lineTo(x - cn.width * 0.5, CFG.height);
        ctx.moveTo(x + cn.width * 0.5, beamTop);
        ctx.lineTo(x + cn.width * 0.5, CFG.height);
        ctx.stroke();
      } else {
        const wobble = Math.sin(timeSec * 52) * 3.5;
        const w = cn.width + wobble;
        ctx.fillStyle = "rgba(239, 68, 68, 0.42)";
        ctx.fillRect(x - w * 0.7, beamTop, w * 1.4, beamH);
        ctx.fillStyle = "#f97316";
        ctx.fillRect(x - w * 0.5, beamTop, w, beamH);
        ctx.fillStyle = "#fef9c3";
        ctx.fillRect(x - w * 0.24, beamTop, w * 0.48, beamH);
        // 발사구 섬광
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(x, beamTop, w * 0.48, 0, TWO_PI);
        ctx.fill();
      }
    }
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

  // ==================== 6. 아이템 (P / B / 반짝이는 금괴 메달) ====================

  function drawItem(it, timeSec) {
    const x = it.x;
    const y = it.y;

    if (it.type === "power" || it.type === "bomb") {
      const isP = it.type === "power";
      const pulse = 1 + Math.sin(timeSec * 10 + it.age * 4) * 0.06;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(pulse, pulse);

      // 외곽 베벨 엠블럼
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.roundRect(-12, -12, 24, 24, 5);
      ctx.fill();

      const g = ctx.createLinearGradient(-10, -10, 10, 10);
      if (isP) {
        g.addColorStop(0, "#fca5a5");
        g.addColorStop(0.5, "#dc2626");
        g.addColorStop(1, "#7f1d1d");
      } else {
        g.addColorStop(0, "#7dd3fc");
        g.addColorStop(0.5, "#2563eb");
        g.addColorStop(1, "#1e3a8a");
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.roundRect(-10, -10, 20, 20, 4);
      ctx.fill();

      ctx.strokeStyle = "rgba(255,255,255,0.65)";
      ctx.lineWidth = 1;
      ctx.strokeRect(-8.5, -8.5, 17, 17);

      ctx.fillStyle = "#ffffff";
      ctx.font = '900 13px "Arial Black", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(isP ? "P" : "B", 0, 1);
      ctx.restore();
    } else if (it.type === "medal") {
      const tier = COMBAT.getMedalTier(it.age);
      const bob = Math.sin(it.age * 8) * 1.5;
      ctx.save();
      ctx.translate(x, y + bob);

      // 금괴 본체
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.roundRect(-9, -11, 18, 22, 3);
      ctx.fill();

      const mg = ctx.createLinearGradient(-7, -9, 7, 9);
      if (tier.isPeak) {
        mg.addColorStop(0, "#ffffff");
        mg.addColorStop(0.45, "#fef08a");
        mg.addColorStop(1, "#f59e0b");
      } else {
        mg.addColorStop(0, "#fef08a");
        mg.addColorStop(0.5, "#eab308");
        mg.addColorStop(1, "#a16207");
      }
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.roundRect(-7.2, -9.2, 14.4, 18.4, 2);
      ctx.fill();

      // 내부 각인
      ctx.strokeStyle = "#854d0e";
      ctx.lineWidth = 1;
      ctx.strokeRect(-4.5, -6.2, 9, 12.4);

      // MAX 타이밍 십자 별빛 반짝임
      if (tier.isPeak) {
        const starR = 14 + Math.sin(it.age * 30) * 3;
        ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
        ctx.beginPath();
        ctx.moveTo(0, -starR);
        ctx.lineTo(2.2, -2.2);
        ctx.lineTo(starR, 0);
        ctx.lineTo(2.2, 2.2);
        ctx.lineTo(0, starR);
        ctx.lineTo(-2.2, 2.2);
        ctx.lineTo(-starR, 0);
        ctx.lineTo(-2.2, -2.2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // ==================== 7. 아군 예광탄, 총구 화염, 적 탄막(4종 형태) ====================

  function drawPlayerBullets(bullets, timeSec) {
    for (let i = 0; i < bullets.length; i++) {
      const b = bullets[i];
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
      } else if (b.kind === "shell") {
        // 포트리스 중구경 철갑 폭발탄 (뾰족한 포탄 + 꼬리 잔상)
        const ang = Math.atan2(b.vy, b.vx) + Math.PI * 0.5;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);

        const tg = ctx.createLinearGradient(0, 0, 0, 22);
        tg.addColorStop(0, "rgba(249, 115, 22, 0.7)");
        tg.addColorStop(1, "rgba(249, 115, 22, 0)");
        ctx.fillStyle = tg;
        ctx.fillRect(-3, 2, 6, 20);

        ctx.fillStyle = "#0f172a";
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.quadraticCurveTo(5, -4, 4.5, 6);
        ctx.lineTo(-4.5, 6);
        ctx.quadraticCurveTo(-5, -4, 0, -10);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "#f97316";
        ctx.beginPath();
        ctx.moveTo(0, -8.2);
        ctx.quadraticCurveTo(3.4, -3, 3.2, 4.8);
        ctx.lineTo(-3.2, 4.8);
        ctx.quadraticCurveTo(-3.4, -3, 0, -8.2);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "#fef9c3";
        ctx.beginPath();
        ctx.ellipse(0, -2, 1.4, 4.2, 0, 0, TWO_PI);
        ctx.fill();
        ctx.restore();
      } else {
        // 고속 예광탄 (끝이 뾰족한 트레이서 + 반투명 꼬리 잔상)
        const ang = Math.atan2(b.vy, b.vx) + Math.PI * 0.5;
        const isWing = b.kind === "wing";
        const len = isWing ? 13 : 17;
        const w = isWing ? 2.2 : 2.8;

        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);

        // 반투명 꼬리 잔상
        const tail = ctx.createLinearGradient(0, 0, 0, len + 10);
        tail.addColorStop(0, b.color);
        tail.addColorStop(1, "rgba(255, 255, 255, 0)");
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = tail;
        ctx.beginPath();
        ctx.moveTo(-w * 0.85, 1);
        ctx.lineTo(w * 0.85, 1);
        ctx.lineTo(0, len + 10);
        ctx.closePath();
        ctx.fill();

        // 뾰족한 탄두 + 밝은 흰색 코어
        ctx.globalAlpha = 1;
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.moveTo(0, -len * 0.62);
        ctx.lineTo(w, 2);
        ctx.lineTo(0, 6);
        ctx.lineTo(-w, 2);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.moveTo(0, -len * 0.5);
        ctx.lineTo(w * 0.48, 1.5);
        ctx.lineTo(0, 4.5);
        ctx.lineTo(-w * 0.48, 1.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
  }

  function drawMuzzleFlashes(flashes) {
    for (let i = 0; i < flashes.length; i++) {
      const mf = flashes[i];
      const alpha = Math.max(0, 1 - mf.age / mf.life);
      const r = mf.size * (0.7 + (mf.age / mf.life) * 0.5);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(mf.x, mf.y);

      ctx.fillStyle = mf.color;
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.35, r * 0.75, r * 1.15, 0, 0, TWO_PI);
      ctx.fill();

      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(0, -r * 0.2, r * 0.48, 0, TWO_PI);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawEnemyBullets(bullets, timeSec) {
    for (let i = 0; i < bullets.length; i++) {
      const b = bullets[i];
      const shape = b.shape || "orb";
      const r = b.radius;

      ctx.save();
      ctx.translate(b.x, b.y);

      if (shape === "needle") {
        // 침탄 (길쭉한 화살촉형)
        const ang = Math.atan2(b.vy, b.vx) + Math.PI * 0.5;
        ctx.rotate(ang);

        ctx.fillStyle = "#020617";
        ctx.beginPath();
        ctx.moveTo(0, -r * 2.5);
        ctx.lineTo(r * 1.15, r * 0.8);
        ctx.lineTo(0, r * 1.6);
        ctx.lineTo(-r * 1.15, r * 0.8);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.moveTo(0, -r * 2.05);
        ctx.lineTo(r * 0.85, r * 0.65);
        ctx.lineTo(0, r * 1.25);
        ctx.lineTo(-r * 0.85, r * 0.65);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.moveTo(0, -r * 1.35);
        ctx.lineTo(r * 0.42, r * 0.45);
        ctx.lineTo(0, r * 0.85);
        ctx.lineTo(-r * 0.42, r * 0.45);
        ctx.closePath();
        ctx.fill();
      } else if (shape === "plasma") {
        // 타원 플라즈마탄
        const ang = Math.atan2(b.vy, b.vx) + Math.PI * 0.5;
        ctx.rotate(ang);

        ctx.fillStyle = "#020617";
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.18, r * 1.75, 0, 0, TWO_PI);
        ctx.fill();

        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.9, r * 1.42, 0, 0, TWO_PI);
        ctx.fill();

        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.15, r * 0.46, r * 0.88, 0, 0, TWO_PI);
        ctx.fill();
      } else if (shape === "diamond") {
        // 회전 다이아몬드탄
        ctx.rotate(timeSec * 7 + i * 0.7);
        const s = r * 1.38;

        ctx.fillStyle = "#020617";
        ctx.beginPath();
        ctx.moveTo(0, -s - 1.5);
        ctx.lineTo(s + 1.5, 0);
        ctx.lineTo(0, s + 1.5);
        ctx.lineTo(-s - 1.5, 0);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(s, 0);
        ctx.lineTo(0, s);
        ctx.lineTo(-s, 0);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.55);
        ctx.lineTo(s * 0.55, 0);
        ctx.lineTo(0, s * 0.55);
        ctx.lineTo(-s * 0.55, 0);
        ctx.closePath();
        ctx.fill();
      } else {
        // 대형 에너지구 (어두운 외곽선 + 네온 테두리 + 흰색 발광 코어)
        const pulse = 1 + Math.sin(timeSec * 18 + i) * 0.08;
        ctx.scale(pulse, pulse);

        ctx.fillStyle = "#020617";
        ctx.beginPath();
        ctx.arc(0, 0, r + 2, 0, TWO_PI);
        ctx.fill();

        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.arc(0, 0, r + 0.7, 0, TWO_PI);
        ctx.fill();

        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(2, r * 0.58), 0, TWO_PI);
        ctx.fill();
      }
      ctx.restore();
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
    for (let i = 0; i < explosions.length; i++) {
      const ex = explosions[i];
      const p = Math.min(1, ex.age / ex.life);
      const baseR = ex.radius;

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
    for (let i = 0; i < particles.length; i++) {
      const pt = particles[i];
      const frac = Math.min(1, pt.age / pt.life);
      const alpha = Math.max(0, 1 - frac);

      if (pt.kind === "smoke") {
        ctx.fillStyle = `rgba(30, 41, 59, ${(alpha * 0.55).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * (0.8 + frac * 1.4), 0, TWO_PI);
        ctx.fill();
      } else if (pt.kind === "spark") {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = Math.max(1.2, pt.size * 0.7);
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
        ctx.lineTo(pt.x - pt.vx * 0.035, pt.y - pt.vy * 0.035);
        ctx.stroke();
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
    if (!intro || !intro.active) return;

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

    // 어두운 아케이드 띠 배경
    const bg = ctx.createLinearGradient(0, cy - 34, 0, cy + 36);
    bg.addColorStop(0, "rgba(7, 13, 24, 0)");
    bg.addColorStop(0.2, "rgba(7, 13, 24, 0.84)");
    bg.addColorStop(0.8, "rgba(7, 13, 24, 0.84)");
    bg.addColorStop(1, "rgba(7, 13, 24, 0)");
    ctx.fillStyle = bg;
    ctx.fillRect(0, cy - 34, CFG.width, 70);

    // 금색 수평 라인
    ctx.fillStyle = "#f5b942";
    ctx.fillRect(28 + slideX * 0.4, cy - 26, CFG.width - 56, 1.5);
    ctx.fillRect(28 - slideX * 0.4, cy + 28, CFG.width - 56, 1.5);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const stageLabel =
      state.loop > 0
        ? `STAGE ${state.stageDef.number}-${state.loop + 1} · CORAL STRAIT`
        : `STAGE ${state.stageDef.number} · CORAL STRAIT`;

    ctx.font = '800 12px "Courier New", monospace';
    ctx.fillStyle = "#f5b942";
    ctx.fillText(stageLabel, CFG.width * 0.5 + slideX, cy - 10);

    const readyBlink = Math.floor(elapsed * 10) % 2 === 0;
    ctx.font = '900 22px "Arial Black", Impact, sans-serif';
    ctx.fillStyle = "#020617";
    ctx.fillText("READY!", CFG.width * 0.5 + slideX + 2, cy + 13);
    ctx.fillStyle = readyBlink ? "#ffffff" : "#fef08a";
    ctx.fillText("READY!", CFG.width * 0.5 + slideX, cy + 11);

    ctx.restore();
  }

  // ==================== 10. 타이틀 기체 프리뷰 렌더링 ====================

  function drawShipPreview(previewCanvas, shipId) {
    const pctx = previewCanvas.getContext("2d");
    const pdpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssSize = 48;
    previewCanvas.width = cssSize * pdpr;
    previewCanvas.height = cssSize * pdpr;
    pctx.setTransform(pdpr, 0, 0, pdpr, 0, 0);
    pctx.clearRect(0, 0, cssSize, cssSize);

    drawPlayerAircraft(pctx, shipId, cssSize * 0.5, cssSize * 0.52, {
      bank: 0,
      propPhase: 0.7,
      timeSec: 0.2,
      scale: 0.98,
    });
  }

  // ==================== 11. 메인 프레임 렌더링 ====================

  function renderGame(state, titleScrollY, dt, timeSec) {
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const activeStage = state ? state.stageDef : GAME_DATA.STAGES[0];
    const scrollVal = state ? state.scrollY : titleScrollY;

    ctx.save();

    // 화면 흔들림
    if (state && state.shake.timer > 0 && state.shake.intensity > 0) {
      const sx = (Math.random() - 0.5) * state.shake.intensity * 1.9;
      const sy = (Math.random() - 0.5) * state.shake.intensity * 1.9;
      ctx.translate(sx, sy);
    }

    // 1) 바다 + 산호초 섬
    drawSeaAndIslands(scrollVal, activeStage, timeSec);

    if (!state) {
      updateAndDrawLowerClouds(dt);
      updateAndDrawUpperClouds(dt);
      ctx.restore();
      return;
    }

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
      if (e.id === "gunboat") {
        drawShipWake(e.x, e.y - 16, 10, 26, timeSec, 0.42);
      } else if (e.id === "destroyer") {
        drawShipWake(e.x, e.y - 24, 16, 40, timeSec, 0.48);
      }
      drawEnemy(e, timeSec, state.player, false);
    }

    // 4) 보스 경고 실루엣 & 보스 전함
    if (state.bossWarningTimer > 0) {
      drawBossWarningSilhouette(state, timeSec);
    }
    if (state.boss) {
      drawBoss(state.boss, timeSec, state.player);
    }

    // 5) 하층 구름 레이어 (해상 위, 공중 아래)
    updateAndDrawLowerClouds(dt);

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
      if (e.maxHp >= 90 && e.hp < e.maxHp) {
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

    // 8) 스핏-Z 관통 차지 빔
    for (let i = 0; i < state.playerBeams.length; i++) {
      const bm = state.playerBeams[i];
      const fade = 1 - bm.age / bm.duration;
      const w = bm.width * (0.85 + Math.sin(timeSec * 60) * 0.15) * Math.min(1, fade * 3);
      ctx.fillStyle = "rgba(56, 189, 248, 0.34)";
      ctx.fillRect(bm.x - w * 0.8, 0, w * 1.6, bm.y);
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(bm.x - w * 0.45, 0, w * 0.9, bm.y);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(bm.x - w * 0.2, 0, w * 0.4, bm.y);
    }

    // 9) 플레이어 투사체 & 총구 화염
    drawPlayerBullets(state.playerBullets, timeSec);
    if (state.muzzleFlashes) drawMuzzleFlashes(state.muzzleFlashes);

    // 10) 폭탄(지원 폭격) 아군 편대기
    for (let i = 0; i < state.bombs.length; i++) {
      const bm = state.bombs[i];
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

    // 11) 플레이어 윙팁 비행운 + 윙맨 + 아군 기체
    const p = state.player;
    if (p.alive) {
      drawWingtipTrails(p.trails);

      const blinkHide = p.invuln > 0 && !(state.intro && state.intro.active) && Math.floor(p.invuln * 18) % 2 === 0;
      const lvl = p.shipDef.levels[Math.min(p.power - 1, p.shipDef.levels.length - 1)];

      if (lvl.wingmen >= 2) {
        p.wingmen.forEach((w) => {
          drawWingman(w.x + 10, w.y + 14, p.propPhase, true);
          if (!blinkHide) drawWingman(w.x, w.y, p.propPhase, false);
        });
      }

      const introBoost = state.intro && state.intro.active && state.intro.timer > state.intro.duration - 1.1 ? 2.1 : 1;

      drawPlayerAircraft(ctx, p.shipDef.id, p.x + 14, p.y + 18, {
        bank: p.bank,
        shadow: true,
        scale: 0.88,
      });

      if (!blinkHide) {
        drawPlayerAircraft(ctx, p.shipDef.id, p.x, p.y, {
          bank: p.bank,
          propPhase: p.propPhase,
          timeSec,
          boost: introBoost,
        });
      }
    }

    // 12) 4단계 다층 폭발 & 파티클
    drawExplosions(state.explosions);
    drawParticles(state.particles);

    // 13) 상층 반투명 구름 (고도감)
    updateAndDrawUpperClouds(dt);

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

    // 16) 스테이지 출격 인트로 배너
    drawStageIntroBanner(state);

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
  };
})();
