// engine.js - IRON WINGS 1944 메인 루프, 도트 렌더러, 입력 처리, UI 제어
(() => {
  const BEST_KEY = "iron_wings_1944_best";
  const CFG = GAME_DATA.CONFIG;

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;

  // DOM 참조
  const el = {
    hud: document.getElementById("hud"),
    hudBottom: document.getElementById("hud-bottom"),
    hudScore: document.getElementById("hud-score"),
    hudBest: document.getElementById("hud-best"),
    hudStage: document.getElementById("hud-stage"),
    hudMedal: document.getElementById("hud-medal"),
    hudLives: document.getElementById("hud-lives"),
    hudPower: document.getElementById("hud-power"),
    hudBombs: document.getElementById("hud-bombs"),
    chargeText: document.getElementById("charge-text"),
    chargeFill: document.getElementById("charge-fill"),
    btnMute: document.getElementById("btn-mute"),
    btnPause: document.getElementById("btn-pause"),
    btnCharge: document.getElementById("btn-charge"),
    btnBomb: document.getElementById("btn-bomb"),

    bossBarWrap: document.getElementById("boss-bar-wrap"),
    bossName: document.getElementById("boss-name"),
    bossPhase: document.getElementById("boss-phase"),
    bossHpFill: document.getElementById("boss-hp-fill"),
    bossWarning: document.getElementById("boss-warning"),
    bossWarningSub: document.getElementById("boss-warning-sub"),

    screenTitle: document.getElementById("screen-title"),
    screenPause: document.getElementById("screen-pause"),
    screenClear: document.getElementById("screen-clear"),
    screenOver: document.getElementById("screen-gameover"),

    titleBest: document.getElementById("title-best"),
    shipList: document.getElementById("ship-list"),
    shipDetail: document.getElementById("ship-detail"),
    btnStart: document.getElementById("btn-start"),

    pauseStats: document.getElementById("pause-stats"),
    btnResume: document.getElementById("btn-resume"),
    btnRestartPause: document.getElementById("btn-restart-pause"),
    btnToTitlePause: document.getElementById("btn-to-title-pause"),

    clearStats: document.getElementById("clear-stats"),
    btnNextLoop: document.getElementById("btn-next-loop"),
    btnToTitleClear: document.getElementById("btn-to-title-clear"),

    newRecordBadge: document.getElementById("new-record-badge"),
    overStats: document.getElementById("over-stats"),
    btnRetry: document.getElementById("btn-retry"),
    btnToTitleOver: document.getElementById("btn-to-title-over"),
  };

  // 게임 앱 상태
  let mode = "TITLE"; // "TITLE" | "PLAYING" | "PAUSED" | "CLEAR" | "GAMEOVER"
  let selectedShipId = GAME_DATA.SHIPS[0].id;
  let state = null;
  let bestScore = loadBestScore();
  let titleScrollY = 0;
  let lastTime = performance.now();

  // 구름 레이어 (고도감 연출용)
  const clouds = Array.from({ length: 7 }, (_, i) => ({
    x: (i * 67 + 30) % CFG.width,
    y: (i * 108) % (CFG.height + 160) - 80,
    w: 58 + (i % 3) * 24,
    h: 22 + (i % 2) * 10,
    speed: 78 + (i % 3) * 18,
    alpha: 0.14 + (i % 2) * 0.06,
  }));

  // 입력 상태 (키보드 + 모바일 상대 드래그 + 게임패드)
  const keys = {};
  const drag = { active: false, pointerId: null, lastX: 0, lastY: 0, dx: 0, dy: 0 };
  const queuedActions = { charge: false, bomb: false };
  const prevPadButtons = { charge: false, bomb: false, pause: false };

  // ==================== 최고 점수 저장 ====================

  function loadBestScore() {
    try {
      return Math.max(0, parseInt(localStorage.getItem(BEST_KEY) || "0", 10) || 0);
    } catch (_) {
      return 0;
    }
  }

  function saveBestScore(score) {
    if (score > bestScore) {
      bestScore = score;
      try {
        localStorage.setItem(BEST_KEY, String(bestScore));
      } catch (_) {}
      return true;
    }
    return false;
  }

  // ==================== 도트 스프라이트 캐시 & PNG 로더 ====================

  const spriteCache = {};
  const externalImages = {};

  function bakeSprite(grid, scale, tintColor = null) {
    const rows = grid.length;
    const cols = grid[0].length;
    const off = document.createElement("canvas");
    off.width = cols * scale;
    off.height = rows * scale;
    const octx = off.getContext("2d");

    for (let r = 0; r < rows; r++) {
      const line = grid[r];
      for (let c = 0; c < cols; c++) {
        const ch = line[c];
        const color = GAME_DATA.PALETTE[ch];
        if (!color) continue;
        octx.fillStyle = tintColor || color;
        octx.fillRect(c * scale, r * scale, scale, scale);
      }
    }
    return off;
  }

  function initSprites() {
    const sprites = GAME_DATA.SPRITES;
    Object.keys(sprites).forEach((key) => {
      const def = sprites[key];
      spriteCache[key] = {
        normal: bakeSprite(def.grid, def.scale),
        flash: bakeSprite(def.grid, def.scale, "#ffffff"),
        shadow: bakeSprite(def.grid, def.scale, "#020617"),
      };
    });

    // 추후 EXTERNAL_SPRITES에 PNG 경로를 넣으면 자동으로 로드해 교체
    const ext = GAME_DATA.EXTERNAL_SPRITES || {};
    Object.keys(ext).forEach((key) => {
      const img = new Image();
      img.src = ext[key];
      externalImages[key] = img;
    });
  }

  function drawSprite(key, x, y, opts = {}) {
    const { flash = false, shadow = false, scaleX = 1, scaleY = 1, rot = 0, alpha = 1 } = opts;

    const extImg = externalImages[key];
    let img = null;
    if (!shadow && !flash && extImg && extImg.complete && extImg.naturalWidth > 0) {
      img = extImg;
    } else if (spriteCache[key]) {
      img = shadow ? spriteCache[key].shadow : flash ? spriteCache[key].flash : spriteCache[key].normal;
    }
    if (!img) return;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(Math.round(x), Math.round(y));
    if (rot) ctx.rotate(rot);
    if (scaleX !== 1 || scaleY !== 1) ctx.scale(scaleX, scaleY);
    ctx.drawImage(img, -img.width * 0.5, -img.height * 0.5);
    ctx.restore();
  }

  // ==================== 타이틀 기체 선택 UI 생성 ====================

  function renderShipSelector() {
    el.shipList.innerHTML = "";

    GAME_DATA.SHIPS.forEach((ship) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ship-card" + (ship.id === selectedShipId ? " selected" : "");

      const preview = document.createElement("canvas");
      preview.width = 44;
      preview.height = 44;
      preview.className = "ship-preview";
      const pctx = preview.getContext("2d");
      pctx.imageSmoothingEnabled = false;
      const spr = spriteCache[ship.sprite]?.normal;
      if (spr) {
        pctx.drawImage(spr, (44 - spr.width) * 0.5, (44 - spr.height) * 0.5);
      }

      const nameEl = document.createElement("div");
      nameEl.className = "ship-name";
      nameEl.textContent = ship.name;

      const roleEl = document.createElement("div");
      roleEl.className = "ship-role";
      roleEl.textContent = ship.role;

      btn.appendChild(preview);
      btn.appendChild(nameEl);
      btn.appendChild(roleEl);

      btn.addEventListener("click", () => {
        AUDIO.unlock();
        AUDIO.playUi();
        selectedShipId = ship.id;
        renderShipSelector();
      });

      el.shipList.appendChild(btn);
    });

    const cur = GAME_DATA.SHIPS.find((s) => s.id === selectedShipId) || GAME_DATA.SHIPS[0];
    el.shipDetail.innerHTML = `
      <div class="detail-head">
        <span class="detail-title">${cur.name}</span>
        <span class="detail-tag">${cur.role}</span>
      </div>
      <p class="detail-desc">${cur.desc}</p>
      <div class="detail-weapons">
        <div><strong>기관포</strong> ${cur.weaponText}</div>
        <div><strong>차지샷</strong> ${cur.chargeText}</div>
        <div><strong>지원폭격</strong> ${cur.bombText}</div>
      </div>
      <div class="detail-specs">
        <div class="spec-row">
          <span class="spec-label">화력</span>
          <div class="spec-bar"><div class="spec-fill" style="width:${cur.specs.power}%"></div></div>
        </div>
        <div class="spec-row">
          <span class="spec-label">기동성</span>
          <div class="spec-bar"><div class="spec-fill" style="width:${cur.specs.speed}%"></div></div>
        </div>
        <div class="spec-row">
          <span class="spec-label">장갑</span>
          <div class="spec-bar"><div class="spec-fill" style="width:${cur.specs.armor}%"></div></div>
        </div>
      </div>
    `;
  }

  function buildStatsHtml(st) {
    const loopText = st.loop > 0 ? ` (${st.loop + 1}회차)` : "";
    return `
      <div class="stat-line"><span>작전 구역</span><strong>STAGE ${st.stageDef.number}${loopText}</strong></div>
      <div class="stat-line"><span>최종 점수</span><strong>${st.score.toLocaleString()}</strong></div>
      <div class="stat-line"><span>격추 수</span><strong>${st.kills}기</strong></div>
      <div class="stat-line"><span>금괴 수집</span><strong>${st.medalsCollected}개 (MAX ${st.maxMedals})</strong></div>
    `;
  }

  // ==================== 화면 전환 & HUD 동기화 ====================

  function updateMuteIcon() {
    el.btnMute.textContent = AUDIO.isMuted() ? "🔇" : "🔊";
  }

  function setMode(nextMode) {
    mode = nextMode;

    el.screenTitle.classList.toggle("hidden", mode !== "TITLE");
    el.screenPause.classList.toggle("hidden", mode !== "PAUSED");
    el.screenClear.classList.toggle("hidden", mode !== "CLEAR");
    el.screenOver.classList.toggle("hidden", mode !== "GAMEOVER");

    const showHud = mode !== "TITLE";
    el.hud.classList.toggle("hidden", !showHud);
    el.hudBottom.classList.toggle("hidden", !showHud);

    if (mode === "TITLE") {
      el.bossBarWrap.classList.add("hidden");
      el.bossWarning.classList.add("hidden");
      el.titleBest.textContent = bestScore.toLocaleString();
      renderShipSelector();
    } else if (mode === "PAUSED" && state) {
      el.pauseStats.innerHTML = buildStatsHtml(state);
    } else if (mode === "CLEAR" && state) {
      saveBestScore(state.score);
      el.clearStats.innerHTML = buildStatsHtml(state);
      el.bossBarWrap.classList.add("hidden");
      el.bossWarning.classList.add("hidden");
    } else if (mode === "GAMEOVER" && state) {
      const isNew = saveBestScore(state.score);
      el.newRecordBadge.classList.toggle("hidden", !isNew || state.score <= 0);
      el.overStats.innerHTML = buildStatsHtml(state);
      el.bossBarWrap.classList.add("hidden");
      el.bossWarning.classList.add("hidden");
    }
  }

  function startNewGame(loop = 0, carry = null) {
    AUDIO.unlock();
    AUDIO.playUi();
    drag.active = false;
    drag.dx = 0;
    drag.dy = 0;
    queuedActions.charge = false;
    queuedActions.bomb = false;

    state = COMBAT.createState(selectedShipId, 0, loop, carry);
    setMode("PLAYING");
    syncHud();
  }

  function syncHud() {
    if (!state) return;
    const p = state.player;
    const displayBest = Math.max(bestScore, state.score);

    el.hudScore.textContent = state.score.toLocaleString();
    el.hudBest.textContent = displayBest.toLocaleString();
    el.hudStage.textContent =
      state.loop > 0 ? `STAGE ${state.stageDef.number}-${state.loop + 1}` : `STAGE ${state.stageDef.number}`;

    // 금괴 배너
    if (state.medalBanner.timer > 0) {
      el.hudMedal.textContent = state.medalBanner.text;
      el.hudMedal.classList.remove("hidden");
    } else {
      el.hudMedal.classList.add("hidden");
    }

    // 하단 상태
    el.hudLives.textContent = p.lives > 0 ? "✈".repeat(p.lives) : "—";
    el.hudPower.textContent = p.power >= CFG.maxPowerLevel ? "MAX" : `LV.${p.power}`;
    el.hudBombs.textContent = String(p.bombs);

    // 차지 게이지
    const pct = Math.floor((p.charge / CFG.chargeMax) * 100);
    el.chargeText.textContent = pct >= 100 ? "READY" : `${pct}%`;
    el.chargeFill.style.width = `${pct}%`;
    el.chargeFill.classList.toggle("ready", pct >= 100);
    el.btnCharge.disabled = pct < 100 || mode !== "PLAYING";
    el.btnBomb.disabled = p.bombs <= 0 || state.bombs.length > 0 || mode !== "PLAYING";

    // 보스 경고 배너
    if (state.bossWarningTimer > 0) {
      const bossDef = GAME_DATA.BOSSES[state.stageDef.bossId];
      el.bossWarningSub.textContent = bossDef ? bossDef.warningSub : "BOSS APPROACHING";
      el.bossWarning.classList.remove("hidden");
    } else {
      el.bossWarning.classList.add("hidden");
    }

    // 보스 체력바
    if (state.boss && state.boss.state !== "dying") {
      el.bossBarWrap.classList.remove("hidden");
      el.bossName.textContent = state.boss.def.name;
      el.bossPhase.textContent = state.boss.phase === 1 ? "PHASE 1 · TURRETS" : "PHASE 2 · CORE";
      const ratio = Math.max(0, (state.boss.hp / state.boss.maxHp) * 100);
      el.bossHpFill.style.width = `${ratio}%`;
    } else {
      el.bossBarWrap.classList.add("hidden");
    }
  }

  // ==================== 입력 수집 (키보드 / 터치 / 게임패드) ====================

  function pollInput() {
    let moveX = 0;
    let moveY = 0;
    let slow = !!(keys.ShiftLeft || keys.ShiftRight);

    if (keys.ArrowLeft || keys.KeyA) moveX -= 1;
    if (keys.ArrowRight || keys.KeyD) moveX += 1;
    if (keys.ArrowUp || keys.KeyW) moveY -= 1;
    if (keys.ArrowDown || keys.KeyS) moveY += 1;

    // Gamepad API 지원
    if (navigator.getGamepads) {
      const pads = navigator.getGamepads();
      const pad = pads && pads[0];
      if (pad) {
        const ax = pad.axes[0] || 0;
        const ay = pad.axes[1] || 0;
        if (Math.abs(ax) > 0.2) moveX += ax;
        if (Math.abs(ay) > 0.2) moveY += ay;
        if (pad.buttons[14]?.pressed) moveX -= 1;
        if (pad.buttons[15]?.pressed) moveX += 1;
        if (pad.buttons[12]?.pressed) moveY -= 1;
        if (pad.buttons[13]?.pressed) moveY += 1;
        if (pad.buttons[4]?.pressed || pad.buttons[6]?.pressed) slow = true;

        const padCharge = !!(pad.buttons[0]?.pressed || pad.buttons[2]?.pressed);
        const padBomb = !!(pad.buttons[1]?.pressed || pad.buttons[3]?.pressed);
        const padPause = !!pad.buttons[9]?.pressed;

        if (padCharge && !prevPadButtons.charge) queuedActions.charge = true;
        if (padBomb && !prevPadButtons.bomb) queuedActions.bomb = true;
        if (padPause && !prevPadButtons.pause) togglePause();

        prevPadButtons.charge = padCharge;
        prevPadButtons.bomb = padBomb;
        prevPadButtons.pause = padPause;
      }
    }

    const input = {
      moveX,
      moveY,
      dragDx: drag.dx,
      dragDy: drag.dy,
      slow,
      triggerCharge: queuedActions.charge,
      triggerBomb: queuedActions.bomb,
    };

    drag.dx = 0;
    drag.dy = 0;
    queuedActions.charge = false;
    queuedActions.bomb = false;

    return input;
  }

  function togglePause() {
    if (mode === "PLAYING") {
      AUDIO.playUi();
      setMode("PAUSED");
    } else if (mode === "PAUSED") {
      AUDIO.playUi();
      setMode("PLAYING");
      lastTime = performance.now();
    }
  }

  function bindEvents() {
    // 키보드
    window.addEventListener("keydown", (e) => {
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
        e.preventDefault();
      }
      keys[e.code] = true;

      if (mode === "PLAYING") {
        if (e.code === "KeyX" || e.code === "KeyZ") queuedActions.charge = true;
        if (e.code === "Space") queuedActions.bomb = true;
        if (e.code === "Escape" || e.code === "KeyP") togglePause();
      } else if (mode === "PAUSED") {
        if (e.code === "Escape" || e.code === "KeyP") togglePause();
      }
    });

    window.addEventListener("keyup", (e) => {
      keys[e.code] = false;
    });

    // 모바일 & 마우스 상대 좌표 드래그 (기체를 가리지 않는 조작)
    canvas.addEventListener("pointerdown", (e) => {
      AUDIO.unlock();
      if (mode !== "PLAYING") return;
      if (drag.active) return;

      drag.active = true;
      drag.pointerId = e.pointerId;
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!drag.active || e.pointerId !== drag.pointerId || mode !== "PLAYING") return;
      const rect = canvas.getBoundingClientRect();
      const scaleX = CFG.width / Math.max(1, rect.width);
      const scaleY = CFG.height / Math.max(1, rect.height);

      drag.dx += (e.clientX - drag.lastX) * scaleX;
      drag.dy += (e.clientY - drag.lastY) * scaleY;
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;
    });

    const endDrag = (e) => {
      if (drag.active && e.pointerId === drag.pointerId) {
        drag.active = false;
        drag.pointerId = null;
      }
    };
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);

    // HUD 버튼
    el.btnMute.addEventListener("click", () => {
      AUDIO.toggleMute();
      updateMuteIcon();
    });

    el.btnPause.addEventListener("click", () => togglePause());

    el.btnCharge.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      AUDIO.unlock();
      if (mode === "PLAYING") queuedActions.charge = true;
    });

    el.btnBomb.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      AUDIO.unlock();
      if (mode === "PLAYING") queuedActions.bomb = true;
    });

    // 화면 전환 버튼
    el.btnStart.addEventListener("click", () => startNewGame(0, null));
    el.btnResume.addEventListener("click", () => togglePause());
    el.btnRestartPause.addEventListener("click", () => startNewGame(0, null));
    el.btnToTitlePause.addEventListener("click", () => {
      AUDIO.playUi();
      state = null;
      setMode("TITLE");
    });

    el.btnNextLoop.addEventListener("click", () => {
      if (!state) return startNewGame(0, null);
      const carry = {
        lives: state.player.lives,
        bombs: state.player.bombs,
        power: state.player.power,
        charge: state.player.charge,
        score: state.score,
        kills: state.kills,
        medalsCollected: state.medalsCollected,
        maxMedals: state.maxMedals,
      };
      startNewGame(state.loop + 1, carry);
    });

    el.btnToTitleClear.addEventListener("click", () => {
      AUDIO.playUi();
      state = null;
      setMode("TITLE");
    });

    el.btnRetry.addEventListener("click", () => startNewGame(0, null));
    el.btnToTitleOver.addEventListener("click", () => {
      AUDIO.playUi();
      state = null;
      setMode("TITLE");
    });

    // 탭 전환 시 자동 일시정지
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && mode === "PLAYING") {
        setMode("PAUSED");
      }
    });
  }

  // ==================== 배경 & 구름 렌더링 ====================

  function drawSeaAndIslands(scrollY, stageDef, timeSec) {
    const t = stageDef.theme;

    // 1) 바다 기본색
    ctx.fillStyle = t.seaBase;
    ctx.fillRect(0, 0, CFG.width, CFG.height);

    // 2) 심해 음영 스트립 (느린 스크롤로 깊이감 표현)
    ctx.fillStyle = t.seaDeep;
    const bandH = 44;
    const offsetDeep = (scrollY * 0.5) % (bandH * 2);
    for (let y = -bandH * 2; y < CFG.height + bandH; y += bandH * 2) {
      ctx.fillRect(0, Math.floor(y + offsetDeep), CFG.width, bandH);
    }

    // 3) 도트 파도 반짝임
    ctx.fillStyle = t.waveHighlight;
    const waveOffset = scrollY % 40;
    for (let row = -1; row < 18; row++) {
      const y = Math.floor(row * 40 + waveOffset);
      for (let col = 0; col < 5; col++) {
        const x = ((col * 78 + (row % 2) * 36 + Math.sin(timeSec + row) * 6) % (CFG.width + 20)) - 10;
        ctx.fillRect(Math.floor(x), y, 16, 2);
        ctx.fillRect(Math.floor(x) + 4, y + 4, 8, 2);
      }
    }

    // 4) 산호초 섬 (3600px 주기로 반복 배치해 보스전에서도 자연스럽게 흐름)
    const loopLen = 3600;
    const islands = stageDef.islands || [];
    for (let i = 0; i < islands.length; i++) {
      const isl = islands[i];
      const rel = (scrollY - isl.triggerY) % loopLen;
      const y = rel < -240 ? rel + loopLen : rel;
      if (y < -isl.ry - 30 || y > CFG.height + isl.ry + 30) continue;

      // 해안선 거품
      ctx.fillStyle = "rgba(186, 230, 253, 0.24)";
      drawPixelOval(isl.x, y, isl.rx + 8, isl.ry + 8);
      // 모래사장
      ctx.fillStyle = t.sandColor;
      drawPixelOval(isl.x, y, isl.rx, isl.ry);
      // 초원/밀림
      ctx.fillStyle = t.grassColor;
      drawPixelOval(isl.x, y - 2, isl.rx * 0.78, isl.ry * 0.78);
      // 고지대 어두운 수풀
      ctx.fillStyle = t.grassDark;
      drawPixelOval(isl.x - isl.rx * 0.14, y - 8, isl.rx * 0.42, isl.ry * 0.45);
    }
  }

  function drawPixelOval(cx, cy, rx, ry) {
    const step = 4;
    for (let dy = -ry; dy <= ry; dy += step) {
      const ratio = 1 - (dy * dy) / (ry * ry);
      if (ratio <= 0) continue;
      const halfW = Math.floor((Math.sqrt(ratio) * rx) / step) * step;
      if (halfW <= 0) continue;
      ctx.fillRect(Math.round(cx - halfW), Math.round(cy + dy), halfW * 2, step);
    }
  }

  function updateAndDrawClouds(dt) {
    for (let i = 0; i < clouds.length; i++) {
      const c = clouds[i];
      c.y += c.speed * dt;
      if (c.y > CFG.height + 60) {
        c.y = -70;
        c.x = (c.x + 113) % CFG.width;
      }

      ctx.fillStyle = `rgba(241, 245, 249, ${c.alpha})`;
      ctx.fillRect(Math.round(c.x - c.w * 0.5), Math.round(c.y), c.w, c.h);
      ctx.fillRect(Math.round(c.x - c.w * 0.32), Math.round(c.y - 8), Math.round(c.w * 0.64), 8);
      ctx.fillRect(Math.round(c.x - c.w * 0.25), Math.round(c.y + c.h), Math.round(c.w * 0.5), 6);
    }
  }

  // ==================== 보스 쌍동 전함 렌더링 ====================

  function drawBoss(boss, timeSec) {
    const def = boss.def;
    const x = Math.round(boss.x);
    const y = Math.round(boss.y);
    const flash = boss.hitFlash > 0;

    // 1) 해상 항적(물보라)
    ctx.fillStyle = "rgba(186, 230, 253, 0.25)";
    const wakeLen = 28 + Math.sin(timeSec * 10) * 6;
    ctx.fillRect(x - 86, y - 56 - wakeLen, 26, wakeLen);
    ctx.fillRect(x + 60, y - 56 - wakeLen, 26, wakeLen);

    // 2) 전함 그림자
    ctx.fillStyle = "rgba(2, 6, 23, 0.4)";
    ctx.fillRect(x - 114, y - 42, 236, 98);

    // 3) 거대 쌍동 전함 본체 (도트 블록 스타일)
    const hullMain = flash ? "#f8fafc" : "#475569";
    const hullLight = flash ? "#ffffff" : "#64748b";
    const hullDark = flash ? "#cbd5e1" : "#1e293b";

    // 좌/우 쌍동 선체
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(x - 118, y - 50, 56, 102);
    ctx.fillRect(x + 62, y - 50, 56, 102);
    ctx.fillRect(x - 66, y - 34, 132, 74);

    ctx.fillStyle = hullMain;
    ctx.fillRect(x - 114, y - 46, 48, 94);
    ctx.fillRect(x + 66, y - 46, 48, 94);
    ctx.fillRect(x - 62, y - 30, 124, 66);

    // 갑판 하이라이트 및 철판 라인
    ctx.fillStyle = hullLight;
    ctx.fillRect(x - 106, y - 38, 32, 78);
    ctx.fillRect(x + 74, y - 38, 32, 78);
    ctx.fillRect(x - 50, y - 22, 100, 46);

    ctx.fillStyle = hullDark;
    ctx.fillRect(x - 102, y + 40, 24, 8);
    ctx.fillRect(x + 78, y + 40, 24, 8);
    ctx.fillRect(x - 36, y + 26, 16, 14);
    ctx.fillRect(x + 20, y + 26, 16, 14);

    // 4) 좌/우 부위 파괴 주포
    boss.parts.forEach((pt) => {
      const px = x + pt.def.offsetX;
      const py = y + pt.def.offsetY;
      if (pt.alive) {
        drawSprite("boss_turret", px, py, { flash: pt.hitFlash > 0 });
        if (pt.hp < pt.maxHp) {
          const bw = 28;
          ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
          ctx.fillRect(px - bw * 0.5, py - 24, bw, 4);
          ctx.fillStyle = "#f97316";
          ctx.fillRect(px - bw * 0.5, py - 24, bw * Math.max(0, pt.hp / pt.maxHp), 4);
        }
      } else {
        // 파괴된 주포 자국 (검게 탄 포좌)
        ctx.fillStyle = "#0f172a";
        ctx.beginPath();
        ctx.arc(px, py, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#334155";
        ctx.beginPath();
        ctx.arc(px, py, 8, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    // 5) 중앙 함교(1페이즈) vs 레트로 코어 개방(2페이즈)
    if (boss.phase === 1) {
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(x - 28, y - 16, 56, 36);
      ctx.fillStyle = flash ? "#ffffff" : "#94a3b8";
      ctx.fillRect(x - 22, y - 10, 44, 24);
      ctx.fillStyle = "#dc2626";
      ctx.fillRect(x - 10, y - 2, 20, 6);
    } else {
      // 2페이즈 코어 발광 오라
      const pulse = 0.7 + Math.sin(timeSec * 14) * 0.3;
      ctx.fillStyle = `rgba(239, 68, 68, ${0.32 * pulse})`;
      ctx.beginPath();
      ctx.arc(x, y + 2, 28, 0, Math.PI * 2);
      ctx.fill();
      drawSprite("boss_core", x, y + 2, { flash });
    }

    // 6) 2페이즈 중앙 레이저(예고선 -> 발사)
    if (boss.cannon) {
      const cn = boss.cannon;
      const beamTop = y + 18;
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
        const wobble = Math.sin(timeSec * 50) * 3;
        const w = cn.width + wobble;
        ctx.fillStyle = "rgba(239, 68, 68, 0.45)";
        ctx.fillRect(x - w * 0.65, beamTop, w * 1.3, beamH);
        ctx.fillStyle = "#f97316";
        ctx.fillRect(x - w * 0.5, beamTop, w, beamH);
        ctx.fillStyle = "#fef9c3";
        ctx.fillRect(x - w * 0.24, beamTop, w * 0.48, beamH);
      }
    }
  }

  // ==================== 전체 전투 프레임 렌더링 ====================

  function renderGame(dt, timeSec) {
    const activeStage = state ? state.stageDef : GAME_DATA.STAGES[0];
    const scrollVal = state ? state.scrollY : titleScrollY;

    ctx.save();

    // 화면 흔들림 (Screen Shake)
    if (state && state.shake.timer > 0 && state.shake.intensity > 0) {
      const sx = (Math.random() - 0.5) * state.shake.intensity * 1.8;
      const sy = (Math.random() - 0.5) * state.shake.intensity * 1.8;
      ctx.translate(Math.round(sx), Math.round(sy));
    }

    // 1) 바다 + 산호초 섬
    drawSeaAndIslands(scrollVal, activeStage, timeSec);

    if (!state) {
      updateAndDrawClouds(dt);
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
        ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#44403c";
        ctx.beginPath();
        ctx.arc(w.x, w.y, w.radius * 0.55, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = "rgba(15, 23, 42, 0.65)";
        ctx.beginPath();
        ctx.ellipse(w.x, w.y, w.radius * 0.9, w.radius * 1.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(186, 230, 253, 0.28)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3) 해상/지상 적 (구름 아래 레이어)
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.layer !== "ground") continue;
      if (e.id === "gunboat" || e.id === "destroyer") {
        ctx.fillStyle = "rgba(186, 230, 253, 0.25)";
        ctx.fillRect(Math.round(e.x - 4), Math.round(e.y - e.radius - 14), 8, 16);
      }
      drawSprite(e.def.sprite, e.x, e.y, { flash: e.hitFlash > 0 });
    }

    // 4) 보스 전함 (해상 최상위)
    if (state.boss) {
      drawBoss(state.boss, timeSec);
    }

    // 5) 중간 고도 구름 레이어
    updateAndDrawClouds(dt);

    // 6) 공중 적 그림자 -> 본체
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.layer !== "air") continue;
      drawSprite(e.def.sprite, e.x + 12, e.y + 16, { shadow: true, alpha: 0.32, scaleX: 0.82, scaleY: 0.82 });
    }
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.layer !== "air") continue;
      drawSprite(e.def.sprite, e.x, e.y, { flash: e.hitFlash > 0 });
      // 중형기 이상 체력바 표시
      if (e.maxHp >= 90 && e.hp < e.maxHp) {
        const bw = 28;
        ctx.fillStyle = "rgba(15, 23, 42, 0.8)";
        ctx.fillRect(e.x - bw * 0.5, e.y - e.radius - 8, bw, 3);
        ctx.fillStyle = "#facc15";
        ctx.fillRect(e.x - bw * 0.5, e.y - e.radius - 8, bw * (e.hp / e.maxHp), 3);
      }
    }

    // 7) 드롭 아이템 (P, B, 반짝이는 금괴 메달)
    for (let i = 0; i < state.items.length; i++) {
      const it = state.items[i];
      if (it.type === "power") {
        drawSprite("item_power", it.x, it.y);
      } else if (it.type === "bomb") {
        drawSprite("item_bomb", it.x, it.y);
      } else if (it.type === "medal") {
        const tier = COMBAT.getMedalTier(it.age);
        const bob = Math.sin(it.age * 8) * 1.5;
        drawSprite("item_medal", it.x, it.y + bob, { flash: tier.isPeak && Math.floor(it.age * 20) % 2 === 0 });
        if (tier.isPeak) {
          // MAX +2000 황금 십자 반짝임
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(Math.round(it.x - 1), Math.round(it.y - 13), 2, 26);
          ctx.fillRect(Math.round(it.x - 13), Math.round(it.y - 1), 26, 2);
        }
      }
    }

    // 8) 플레이어 차지 빔 (스핏-Z)
    for (let i = 0; i < state.playerBeams.length; i++) {
      const bm = state.playerBeams[i];
      const fade = 1 - bm.age / bm.duration;
      const w = bm.width * (0.85 + Math.sin(timeSec * 60) * 0.15) * Math.min(1, fade * 3);
      ctx.fillStyle = "rgba(56, 189, 248, 0.35)";
      ctx.fillRect(bm.x - w * 0.75, 0, w * 1.5, bm.y);
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(bm.x - w * 0.45, 0, w * 0.9, bm.y);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(bm.x - w * 0.2, 0, w * 0.4, bm.y);
    }

    // 9) 플레이어 투사체
    for (let i = 0; i < state.playerBullets.length; i++) {
      const b = state.playerBullets[i];
      if (b.kind === "flak") {
        ctx.fillStyle = "#0f172a";
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius + 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#84cc16";
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fef08a";
        ctx.fillRect(b.x - 2, b.y - 2, 4, 4);
      } else if (b.kind === "rocket") {
        const ang = Math.atan2(b.vy, b.vx) + Math.PI * 0.5;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.fillStyle = "#0f172a";
        ctx.fillRect(-3, -7, 6, 14);
        ctx.fillStyle = "#38bdf8";
        ctx.fillRect(-2, -6, 4, 10);
        ctx.fillStyle = "#fef08a";
        ctx.fillRect(-1.5, 4, 3, 4);
        ctx.restore();
      } else if (b.kind === "shell") {
        ctx.fillStyle = "#0f172a";
        ctx.fillRect(b.x - 4, b.y - 7, 8, 14);
        ctx.fillStyle = "#f97316";
        ctx.fillRect(b.x - 3, b.y - 6, 6, 12);
        ctx.fillStyle = "#fef08a";
        ctx.fillRect(b.x - 1.5, b.y - 4, 3, 6);
      } else {
        ctx.fillStyle = b.color;
        ctx.fillRect(b.x - 2.5, b.y - 7, 5, 13);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(b.x - 1, b.y - 6, 2, 10);
      }
    }

    // 10) 폭탄(지원 폭격) 아군 편대기
    for (let i = 0; i < state.bombs.length; i++) {
      const bm = state.bombs[i];
      for (let j = 0; j < bm.planes.length; j++) {
        const pl = bm.planes[j];
        const rot = pl.vx ? Math.PI * 0.5 : 0;
        drawSprite("fortress", pl.x + 14, pl.y + 18, { shadow: true, alpha: 0.35, rot });
        drawSprite("fortress", pl.x, pl.y, { rot });
      }
    }

    // 11) 플레이어 기체 + 윙맨 (그림자, 기울기, 프로펠러)
    const p = state.player;
    if (p.alive) {
      const blinkHide = p.invuln > 0 && Math.floor(p.invuln * 18) % 2 === 0;
      const lvl = p.shipDef.levels[Math.min(p.power - 1, p.shipDef.levels.length - 1)];

      // 윙맨 2기 (파워 Lv.2 이상)
      if (lvl.wingmen >= 2) {
        p.wingmen.forEach((w) => {
          drawSprite("wingman", w.x + 10, w.y + 14, { shadow: true, alpha: 0.3 });
          if (!blinkHide) drawSprite("wingman", w.x, w.y);
        });
      }

      const bankScaleX = 1 - Math.abs(p.bank) * 0.22;
      const bankRot = p.bank * 0.14;

      // 그림자
      drawSprite(p.shipDef.sprite, p.x + 14, p.y + 18, {
        shadow: true,
        alpha: 0.35,
        scaleX: bankScaleX * 0.85,
        scaleY: 0.85,
        rot: bankRot,
      });

      if (!blinkHide) {
        drawSprite(p.shipDef.sprite, p.x, p.y, {
          scaleX: bankScaleX,
          scaleY: 1,
          rot: bankRot,
        });

        // 회전 프로펠러 반짝임
        const propW = 8 + Math.sin(p.propPhase) * 4;
        ctx.fillStyle = "rgba(248, 250, 252, 0.85)";
        if (p.shipDef.id === "falcon") {
          ctx.fillRect(Math.round(p.x - 10 - propW * 0.5), Math.round(p.y - 13), Math.round(propW), 2);
          ctx.fillRect(Math.round(p.x + 10 - propW * 0.5), Math.round(p.y - 13), Math.round(propW), 2);
        } else {
          ctx.fillRect(Math.round(p.x - propW * 0.5), Math.round(p.y - 17), Math.round(propW), 2);
        }
      }
    }

    // 12) 폭발 & 파티클
    for (let i = 0; i < state.explosions.length; i++) {
      const ex = state.explosions[i];
      const prog = ex.age / ex.life;
      const r = ex.radius * (0.45 + prog * 0.85);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - prog);
      ctx.fillStyle = ex.color;
      ctx.beginPath();
      ctx.arc(ex.x, ex.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fef9c3";
      ctx.beginPath();
      ctx.arc(ex.x, ex.y, r * 0.52, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (let i = 0; i < state.particles.length; i++) {
      const pt = state.particles[i];
      ctx.globalAlpha = Math.max(0, 1 - pt.age / pt.life);
      ctx.fillStyle = pt.color;
      ctx.fillRect(Math.round(pt.x), Math.round(pt.y), Math.ceil(pt.size), Math.ceil(pt.size));
    }
    ctx.globalAlpha = 1;

    // 13) 적 탄환 (시인성 최우선: 흰 코어 + 선명한 원색 테두리)
    for (let i = 0; i < state.enemyBullets.length; i++) {
      const b = state.enemyBullets[i];
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius + 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius + 0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(b.x, b.y, Math.max(1.8, b.radius * 0.56), 0, Math.PI * 2);
      ctx.fill();
    }

    // 14) 플로팅 텍스트 (점수 / POWER UP / MEDAL)
    ctx.textAlign = "center";
    ctx.font = 'bold 11px "Courier New", monospace';
    for (let i = 0; i < state.floatingTexts.length; i++) {
      const ft = state.floatingTexts[i];
      ctx.globalAlpha = Math.max(0, 1 - ft.age / ft.life);
      ctx.fillStyle = "#020617";
      ctx.fillText(ft.text, Math.round(ft.x) + 1, Math.round(ft.y) + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, Math.round(ft.x), Math.round(ft.y));
    }
    ctx.globalAlpha = 1;

    // 15) 화면 플래시 (폭탄 / 피격 / 변신)
    if (state.flash.alpha > 0.01) {
      ctx.fillStyle = state.flash.color;
      ctx.globalAlpha = state.flash.alpha;
      ctx.fillRect(0, 0, CFG.width, CFG.height);
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  // ==================== 메인 루프 ====================

  function tick(now) {
    const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;

    if (mode === "TITLE") {
      titleScrollY += CFG.scrollSpeed * 0.7 * dt;
    } else if (mode === "PLAYING" && state) {
      const input = pollInput();
      COMBAT.update(state, dt, input);
      syncHud();

      if (state.result === "clear") {
        setMode("CLEAR");
      } else if (state.result === "gameover") {
        setMode("GAMEOVER");
      }
    }

    renderGame(mode === "PAUSED" ? 0 : dt, now / 1000);
    requestAnimationFrame(tick);
  }

  // ==================== 초기화 ====================

  function init() {
    initSprites();
    updateMuteIcon();
    bindEvents();
    setMode("TITLE");
    requestAnimationFrame(tick);
  }

  init();
})();