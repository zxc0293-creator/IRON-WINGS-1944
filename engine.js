// engine.js - IRON WINGS 1944 메인 루프, 입력 처리, HUD/오버레이 UI 제어 (렌더링은 renderer.js 담당)
(() => {
  const BEST_KEY = "iron_wings_1944_best";
  const SHIP_BEST_KEY = "iron_wings_1944_ship_best";
  const DIFF_KEY = "iron_wings_1944_diff";
  const CRT_KEY = "iron_wings_1944_crt";
  const CFG = GAME_DATA.CONFIG;

  const canvas = document.getElementById("game-canvas");

  // DOM 참조
  const el = {
    crtOverlay: document.getElementById("crt-overlay"),
    hud: document.getElementById("hud"),
    hudBottom: document.getElementById("hud-bottom"),
    hudScore: document.getElementById("hud-score"),
    hudBest: document.getElementById("hud-best"),
    hudStage: document.getElementById("hud-stage"),
    hudChain: document.getElementById("hud-chain"),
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
    btnDiffNormal: document.getElementById("btn-diff-normal"),
    btnDiffAce: document.getElementById("btn-diff-ace"),
    btnStart: document.getElementById("btn-start"),

    pauseStats: document.getElementById("pause-stats"),
    btnToggleBgm: document.getElementById("btn-toggle-bgm"),
    btnToggleSfx: document.getElementById("btn-toggle-sfx"),
    btnToggleCrt: document.getElementById("btn-toggle-crt"),
    btnResume: document.getElementById("btn-resume"),
    btnRestartPause: document.getElementById("btn-restart-pause"),
    btnToTitlePause: document.getElementById("btn-to-title-pause"),

    clearKicker: document.getElementById("clear-kicker"),
    clearTitle: document.getElementById("clear-title"),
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
  let selectedDiffId = loadDifficultySetting();
  let state = null;
  let bestScore = loadBestScore();
  let shipBestScores = loadShipBestScores();
  let crtEnabled = loadCrtSetting();
  let titleScrollY = 0;
  let lastTime = performance.now();

  // 입력 상태 (키보드 + 모바일 상대 드래그 + 게임패드)
  const keys = {};
  const drag = { active: false, pointerId: null, lastX: 0, lastY: 0, dx: 0, dy: 0 };
  const queuedActions = { charge: false, bomb: false };
  const prevPadButtons = { charge: false, bomb: false, pause: false };

  // ==================== 설정 & 최고 점수 저장 ====================

  function loadBestScore() {
    try {
      return Math.max(0, parseInt(localStorage.getItem(BEST_KEY) || "0", 10) || 0);
    } catch (_) {
      return 0;
    }
  }

  function loadShipBestScores() {
    try {
      const raw = localStorage.getItem(SHIP_BEST_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function loadDifficultySetting() {
    try {
      const saved = localStorage.getItem(DIFF_KEY);
      return saved === "ace" ? "ace" : "normal";
    } catch (_) {
      return "normal";
    }
  }

  function saveBestScore(score, shipId = null) {
    let isOverallNew = false;
    if (score > bestScore) {
      bestScore = score;
      isOverallNew = true;
      try {
        localStorage.setItem(BEST_KEY, String(bestScore));
      } catch (_) {}
    }
    if (shipId && score > (shipBestScores[shipId] || 0)) {
      shipBestScores[shipId] = score;
      try {
        localStorage.setItem(SHIP_BEST_KEY, JSON.stringify(shipBestScores));
      } catch (_) {}
    }
    return isOverallNew;
  }

  function updateDifficultyUi() {
    if (el.btnDiffNormal) {
      el.btnDiffNormal.classList.toggle("selected", selectedDiffId === "normal");
    }
    if (el.btnDiffAce) {
      el.btnDiffAce.classList.toggle("selected", selectedDiffId === "ace");
    }
  }

  function loadCrtSetting() {
    try {
      return localStorage.getItem(CRT_KEY) === "1";
    } catch (_) {
      return false;
    }
  }

  function applyCrtSetting() {
    if (el.crtOverlay) {
      el.crtOverlay.classList.toggle("hidden", !crtEnabled);
    }
    if (el.btnToggleCrt) {
      el.btnToggleCrt.textContent = crtEnabled ? "CRT ON" : "CRT OFF";
      el.btnToggleCrt.classList.toggle("on", crtEnabled);
    }
  }

  // ==================== 타이틀 기체 선택 UI 생성 ====================

  function renderShipSelector() {
    el.shipList.innerHTML = "";

    GAME_DATA.SHIPS.forEach((ship) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ship-card" + (ship.id === selectedShipId ? " selected" : "");

      const preview = document.createElement("canvas");
      preview.className = "ship-preview";
      RENDERER.drawShipPreview(preview, ship.id);

      const nameEl = document.createElement("div");
      nameEl.className = "ship-name";
      nameEl.textContent = ship.name;

      const roleEl = document.createElement("div");
      roleEl.className = "ship-role";
      roleEl.textContent = ship.role;

      const hiEl = document.createElement("div");
      hiEl.className = "ship-hi";
      const sBest = shipBestScores[ship.id] || 0;
      hiEl.textContent = `HI ${sBest.toLocaleString()}`;

      btn.appendChild(preview);
      btn.appendChild(nameEl);
      btn.appendChild(roleEl);
      btn.appendChild(hiEl);

      btn.addEventListener("click", () => {
        AUDIO.unlock();
        AUDIO.playUi();
        selectedShipId = ship.id;
        renderShipSelector();
      });

      el.shipList.appendChild(btn);
    });

    const cur = GAME_DATA.SHIPS.find((s) => s.id === selectedShipId) || GAME_DATA.SHIPS[0];
    const curBest = shipBestScores[cur.id] || 0;
    el.shipDetail.innerHTML = `
      <div class="detail-head">
        <span class="detail-title">${cur.name}</span>
        <span class="detail-tag">${cur.role} · HI ${curBest.toLocaleString()}</span>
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
    const diffLabel = st.difficultyDef ? st.difficultyDef.label : "NORMAL";
    const chainStr = st.maxMedalChain >= 2 ? ` · MAX x${st.maxMedalChain}` : "";
    return `
      <div class="stat-line"><span>작전 구역</span><strong>STAGE ${st.stageDef.number}${loopText} · ${diffLabel}</strong></div>
      <div class="stat-line"><span>최종 점수</span><strong>${st.score.toLocaleString()}</strong></div>
      <div class="stat-line"><span>격추 수</span><strong>${st.kills}기</strong></div>
      <div class="stat-line"><span>금괴 수집</span><strong>${st.medalsCollected}개 (MAX ${st.maxMedals}${chainStr})</strong></div>
    `;
  }

  function buildClearBonusHtml(st) {
    const loopText = st.loop > 0 ? ` (${st.loop + 1}회차)` : "";
    const diffLabel = st.difficultyDef ? st.difficultyDef.label : "NORMAL";
    const b = st.stageBonus || {
      clearBonus: st.stageDef.number * 5000,
      lifeBonus: st.player.lives * 3000,
      bombBonus: st.player.bombs * 1500,
      medalBonus: st.stageMaxMedals * 1000,
      chainBonus: 0,
      totalBonus: 0,
    };
    const chainTag = st.stageMaxMedalChain >= 2 ? ` + CH x${st.stageMaxMedalChain}` : "";
    return `
      <div class="stat-line"><span>작전 구역</span><strong>STAGE ${st.stageDef.number}${loopText} · ${diffLabel}</strong></div>
      <div class="bonus-divider"></div>
      <div class="stat-line bonus-line"><span>CLEAR BONUS (ST.${st.stageDef.number})</span><strong>+${b.clearBonus.toLocaleString()}</strong></div>
      <div class="stat-line bonus-line"><span>LIFE BONUS (×${st.player.lives})</span><strong>+${b.lifeBonus.toLocaleString()}</strong></div>
      <div class="stat-line bonus-line"><span>BOMB BONUS (×${st.player.bombs})</span><strong>+${b.bombBonus.toLocaleString()}</strong></div>
      <div class="stat-line bonus-line"><span>MEDAL BONUS (MAX ${st.stageMaxMedals}${chainTag})</span><strong>+${b.medalBonus.toLocaleString()}</strong></div>
      <div class="bonus-divider"></div>
      <div class="stat-line total-line"><span>STAGE BONUS</span><strong>+${b.totalBonus.toLocaleString()}</strong></div>
      <div class="stat-line total-line"><span>TOTAL SCORE</span><strong>${st.score.toLocaleString()}</strong></div>
    `;
  }

  // ==================== 화면 전환 & HUD 동기화 ====================

  function updateAudioUi() {
    el.btnMute.textContent = AUDIO.isMuted() ? "🔇" : "🔊";
    if (el.btnToggleBgm && AUDIO.isBgmEnabled) {
      const on = AUDIO.isBgmEnabled();
      el.btnToggleBgm.textContent = on ? "BGM ON" : "BGM OFF";
      el.btnToggleBgm.classList.toggle("on", on);
    }
    if (el.btnToggleSfx && AUDIO.isSfxEnabled) {
      const on = AUDIO.isSfxEnabled();
      el.btnToggleSfx.textContent = on ? "SFX ON" : "SFX OFF";
      el.btnToggleSfx.classList.toggle("on", on);
    }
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
      if (AUDIO.stopBgm) AUDIO.stopBgm();
      el.bossBarWrap.classList.add("hidden");
      el.bossWarning.classList.add("hidden");
      el.titleBest.textContent = bestScore.toLocaleString();
      renderShipSelector();
      updateDifficultyUi();
    } else if (mode === "PAUSED" && state) {
      if (AUDIO.pauseBgm) AUDIO.pauseBgm();
      el.pauseStats.innerHTML = buildStatsHtml(state);
      updateAudioUi();
      applyCrtSetting();
    } else if (mode === "CLEAR" && state) {
      saveBestScore(state.score, state.shipId);
      const isFinalStage = state.stageIndex >= GAME_DATA.STAGES.length - 1;
      if (el.clearKicker) {
        el.clearKicker.textContent = isFinalStage ? "ALL STAGE CLEAR" : "MISSION ACCOMPLISHED";
      }
      if (el.clearTitle) {
        el.clearTitle.textContent = isFinalStage ? "ALL CLEAR!" : `STAGE ${state.stageDef.number} CLEAR`;
      }
      if (el.btnNextLoop) {
        el.btnNextLoop.textContent = isFinalStage
          ? `${state.loop + 2}회차 에이스 루프 출격`
          : `다음 작전 출격 (STAGE ${state.stageDef.number + 1})`;
      }
      el.clearStats.innerHTML = buildClearBonusHtml(state);
      el.bossBarWrap.classList.add("hidden");
      el.bossWarning.classList.add("hidden");
    } else if (mode === "GAMEOVER" && state) {
      const isNew = saveBestScore(state.score, state.shipId);
      el.newRecordBadge.classList.toggle("hidden", !isNew || state.score <= 0);
      el.overStats.innerHTML = buildStatsHtml(state);
      el.bossBarWrap.classList.add("hidden");
      el.bossWarning.classList.add("hidden");
    }
  }

  function startNewGame(stageIndex = 0, loop = 0, carry = null) {
    AUDIO.unlock();
    AUDIO.playUi();
    drag.active = false;
    drag.dx = 0;
    drag.dy = 0;
    queuedActions.charge = false;
    queuedActions.bomb = false;

    state = COMBAT.createState(selectedShipId, stageIndex, loop, carry, selectedDiffId);
    setMode("PLAYING");
    if (AUDIO.playBgm) AUDIO.playBgm(state.stageDef.bgm || "stage1");
    syncHud();
  }

  function syncHud() {
    if (!state) return;
    const p = state.player;
    const displayBest = Math.max(bestScore, state.score);

    el.hudScore.textContent = state.score.toLocaleString();
    el.hudBest.textContent = displayBest.toLocaleString();
    const diffLabel = state.difficultyDef ? state.difficultyDef.label : "NORMAL";
    const stageNumStr =
      state.loop > 0 ? `STAGE ${state.stageDef.number}-${state.loop + 1}` : `STAGE ${state.stageDef.number}`;
    el.hudStage.textContent = `${stageNumStr} · ${diffLabel}`;

    // 금괴 체인 콤보 배지
    if (el.hudChain) {
      if (state.medalChain >= 2) {
        el.hudChain.textContent = `CHAIN x${state.medalChain}`;
        el.hudChain.classList.remove("hidden");
      } else {
        el.hudChain.classList.add("hidden");
      }
    }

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
      el.bossPhase.textContent =
        state.boss.phase === 1
          ? state.boss.def.phase1Label || "PHASE 1 · TURRETS"
          : state.boss.def.phase2Label || "PHASE 2 · CORE";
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
      if (AUDIO.resumeBgm) AUDIO.resumeBgm();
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
      updateAudioUi();
    });

    el.btnPause.addEventListener("click", () => togglePause());

    if (el.btnToggleBgm) {
      el.btnToggleBgm.addEventListener("click", () => {
        if (AUDIO.toggleBgm) AUDIO.toggleBgm();
        updateAudioUi();
      });
    }

    if (el.btnToggleSfx) {
      el.btnToggleSfx.addEventListener("click", () => {
        if (AUDIO.toggleSfx) AUDIO.toggleSfx();
        updateAudioUi();
      });
    }

    if (el.btnToggleCrt) {
      el.btnToggleCrt.addEventListener("click", () => {
        AUDIO.playUi();
        crtEnabled = !crtEnabled;
        try {
          localStorage.setItem(CRT_KEY, crtEnabled ? "1" : "0");
        } catch (_) {}
        applyCrtSetting();
      });
    }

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

    // 난이도 선택 버튼
    [el.btnDiffNormal, el.btnDiffAce].forEach((btn) => {
      if (!btn) return;
      btn.addEventListener("click", () => {
        AUDIO.unlock();
        AUDIO.playUi();
        selectedDiffId = btn.dataset.diff === "ace" ? "ace" : "normal";
        try {
          localStorage.setItem(DIFF_KEY, selectedDiffId);
        } catch (_) {}
        updateDifficultyUi();
      });
    });

    // 화면 전환 버튼
    el.btnStart.addEventListener("click", () => startNewGame(0, 0, null));
    el.btnResume.addEventListener("click", () => togglePause());
    el.btnRestartPause.addEventListener("click", () => startNewGame(0, 0, null));
    el.btnToTitlePause.addEventListener("click", () => {
      AUDIO.playUi();
      state = null;
      setMode("TITLE");
    });

    el.btnNextLoop.addEventListener("click", () => {
      if (!state) return startNewGame(0, 0, null);
      const carry = {
        lives: state.player.lives,
        bombs: state.player.bombs,
        power: state.player.power,
        charge: state.player.charge,
        score: state.score,
        kills: state.kills,
        medalsCollected: state.medalsCollected,
        maxMedals: state.maxMedals,
        maxMedalChain: state.maxMedalChain,
      };
      const hasNextStage = state.stageIndex + 1 < GAME_DATA.STAGES.length;
      if (hasNextStage) {
        startNewGame(state.stageIndex + 1, state.loop, carry);
      } else {
        startNewGame(0, state.loop + 1, carry);
      }
    });

    el.btnToTitleClear.addEventListener("click", () => {
      AUDIO.playUi();
      state = null;
      setMode("TITLE");
    });

    el.btnRetry.addEventListener("click", () => startNewGame(0, 0, null));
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

    RENDERER.renderGame(state, titleScrollY, mode === "PAUSED" ? 0 : dt, now / 1000);
    requestAnimationFrame(tick);
  }

  // ==================== 초기화 ====================

  function init() {
    RENDERER.init(canvas);
    applyCrtSetting();
    updateAudioUi();
    bindEvents();
    setMode("TITLE");
    requestAnimationFrame(tick);
  }

  init();
})();
