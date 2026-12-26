// engine.js - IRON WINGS 1944 아케이드 상태 머신, 코인/크레딧, 랭킹, 컨티뉴, HUD/캐비닛 제어
(() => {
  const BEST_KEY = "iron_wings_1944_best";
  const SHIP_BEST_KEY = "iron_wings_1944_ship_best";
  const LEADERBOARD_KEY = "iron_wings_1944_leaderboard";
  const DIFF_KEY = "iron_wings_1944_diff";
  const CRT_KEY = "iron_wings_1944_crt";
  const UNLOCK_KEY = "iron_wings_1944_unlocks";
  const AUTOBOMB_KEY = "iron_wings_1944_autobomb";
  const MODE_KEY = "iron_wings_1944_mode";
  const CFG = GAME_DATA.CONFIG;

  const INITIAL_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-";
  const DEFAULT_LEADERBOARD = [
    { name: "ACE", score: 50000, stage: "ST.3", ship: "falcon" },
    { name: "P44", score: 38000, stage: "ST.2", ship: "spit" },
    { name: "SKY", score: 26000, stage: "ST.2", ship: "fortress" },
    { name: "FOX", score: 15000, stage: "ST.1", ship: "falcon" },
    { name: "WNG", score: 8000, stage: "ST.1", ship: "spit" },
  ];

  const LIFE_SVG =
    '<svg class="hud-svg-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1l2 5 5 2v2l-5-.5V13l2 1.5V15l-4-1-4 1v-.5L6 13V9.5L1 10V8l5-2z" fill="#facc15" stroke="#451a03" stroke-width="0.8"/></svg>';
  const BOMB_SVG =
    '<svg class="hud-svg-icon" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="9.5" r="4.8" fill="#ef4444" stroke="#fef08a" stroke-width="1"/><rect x="6.6" y="2.5" width="2.8" height="2.6" rx="0.6" fill="#f97316"/><path d="M8 1v1.5M5.5 2l1 1M10.5 2l-1 1" stroke="#fef08a" stroke-width="1.2" stroke-linecap="round"/></svg>';

  const canvas = document.getElementById("game-canvas");

  // DOM 참조
  const el = {
    crtOverlay: document.getElementById("crt-overlay"),
    hud: document.getElementById("hud"),
    hudBottom: document.getElementById("hud-bottom"),
    hudScore: document.getElementById("hud-score"),
    hudBest: document.getElementById("hud-best"),
    hudStage: document.getElementById("hud-stage"),
    hudGraze: document.getElementById("hud-graze"),
    hudChain: document.getElementById("hud-chain"),
    hudMedal: document.getElementById("hud-medal"),
    hudLives: document.getElementById("hud-lives"),
    hudPower: document.getElementById("hud-power"),
    hudBombs: document.getElementById("hud-bombs"),
    chargeText: document.getElementById("charge-text"),
    chargeLed: document.getElementById("charge-led"),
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

    // 오버레이 화면들
    screenAttract: document.getElementById("screen-attract"),
    screenSelect: document.getElementById("screen-select"),
    screenPause: document.getElementById("screen-pause"),
    screenClear: document.getElementById("screen-clear"),
    screenContinue: document.getElementById("screen-continue"),
    screenNameEntry: document.getElementById("screen-name-entry"),
    screenOver: document.getElementById("screen-gameover"),

    // 어트랙트 요소
    attract1up: document.getElementById("attract-1up"),
    attractHi: document.getElementById("attract-hi"),
    attractCredit: document.getElementById("attract-credit"),
    attractHero: document.getElementById("attract-hero"),
    attractRanking: document.getElementById("attract-ranking"),
    rankingBody: document.getElementById("ranking-body"),
    attractPrompt: document.getElementById("attract-prompt"),
    btnInsertCoin: document.getElementById("btn-insert-coin"),
    btnPressStart: document.getElementById("btn-press-start"),
    btnToggleRank: document.getElementById("btn-toggle-rank"),
    btnAttractCrt: document.getElementById("btn-attract-crt"),
    btnAttractSound: document.getElementById("btn-attract-sound"),

    // 기체 선택 격납고 요소
    btnBackAttract: document.getElementById("btn-back-attract"),
    selectCredit: document.getElementById("select-credit"),
    shipList: document.getElementById("ship-list"),
    shipDetail: document.getElementById("ship-detail"),
    btnModeArcade: document.getElementById("btn-mode-arcade"),
    btnModeRush: document.getElementById("btn-mode-rush"),
    btnDiffNormal: document.getElementById("btn-diff-normal"),
    btnDiffAce: document.getElementById("btn-diff-ace"),
    btnStart: document.getElementById("btn-start"),

    // 일시정지 요소
    pauseStats: document.getElementById("pause-stats"),
    btnToggleBgm: document.getElementById("btn-toggle-bgm"),
    btnToggleSfx: document.getElementById("btn-toggle-sfx"),
    btnToggleCrt: document.getElementById("btn-toggle-crt"),
    btnToggleAutoBomb: document.getElementById("btn-toggle-autobomb"),
    btnResume: document.getElementById("btn-resume"),
    btnRestartPause: document.getElementById("btn-restart-pause"),
    btnToTitlePause: document.getElementById("btn-to-title-pause"),

    // 스테이지 클리어 요소
    clearKicker: document.getElementById("clear-kicker"),
    clearTitle: document.getElementById("clear-title"),
    clearStats: document.getElementById("clear-stats"),
    btnNextLoop: document.getElementById("btn-next-loop"),
    btnToTitleClear: document.getElementById("btn-to-title-clear"),

    // 컨티뉴 카운트다운 요소
    continueCount: document.getElementById("continue-count"),
    continueCredit: document.getElementById("continue-credit"),
    btnContinue: document.getElementById("btn-continue"),
    btnContinueCoin: document.getElementById("btn-continue-coin"),
    btnGiveup: document.getElementById("btn-giveup"),

    // 3글자 이니셜 등록 요소
    entryRankInfo: document.getElementById("entry-rank-info"),
    entrySlots: document.getElementById("entry-slots"),
    btnEntryConfirm: document.getElementById("btn-entry-confirm"),

    // 게임 오버 요소
    newRecordBadge: document.getElementById("new-record-badge"),
    overStats: document.getElementById("over-stats"),
    btnRetry: document.getElementById("btn-retry"),
    btnToTitleOver: document.getElementById("btn-to-title-over"),

    // 데스크톱 캐비닛 하드웨어 패널
    cabCredit: document.getElementById("cab-credit"),
    cabBtnCoin: document.getElementById("cab-btn-coin"),
    cabBtnStart: document.getElementById("cab-btn-start"),
    cabBtnCrt: document.getElementById("cab-btn-crt"),
    cabBtnBgm: document.getElementById("cab-btn-bgm"),
    cabBtnSfx: document.getElementById("cab-btn-sfx"),
    cabBtnAutoBomb: document.getElementById("cab-btn-autobomb"),
  };

  // ==================== 앱 상태 ====================
  // "ATTRACT" | "SELECT" | "PLAYING" | "PAUSED" | "CLEAR" | "CONTINUE" | "NAME_ENTRY" | "GAMEOVER"
  let mode = "ATTRACT";
  let credits = 0;
  let lastScore = 0;
  let selectedShipId = GAME_DATA.SHIPS[0].id;
  let selectedDiffId = loadDifficultySetting();
  let selectedGameMode = loadGameModeSetting();
  let autoBombEnabled = loadAutoBombSetting();
  let unlockedShips = loadUnlockedShips();
  let secretTapCount = 0;
  let newlyUnlockedShipName = "";
  let state = null;
  let leaderboard = loadLeaderboard();
  let bestScore = Math.max(loadBestScore(), leaderboard[0]?.score || 0);
  let shipBestScores = loadShipBestScores();
  let crtEnabled = loadCrtSetting();
  let titleScrollY = 0;
  let lastTime = performance.now();

  // 어트랙트 뷰 순환 상태 (로고 <-> 랭킹)
  let attractView = "hero"; // "hero" | "ranking"
  let attractCycleTimer = 0;
  let lastHighlightRank = -1;

  // 격납고 프리뷰 캔버스 캐시 (프로펠러 애니메이션)
  let previewCanvases = {};

  // 컨티뉴 카운트다운 상태
  let continueVal = 9;
  let continueAcc = 0;

  // 3글자 이니셜 입력 상태
  let entryChars = [0, 0, 0]; // INITIAL_CHARS 인덱스
  let entryCursor = 0;
  let entryPendingRank = -1;
  let isNewOverallRecord = false;

  // 스테이지 클리어 점수 카운트업 상태
  let tallyTimer = 0;
  let tallyLastTick = 0;
  const TALLY_DURATION = 1.05;

  // HUD DOM 변경 최소화 캐시
  let cachedLives = -1;
  let cachedBombs = -1;
  let cachedLedLit = -1;
  const ledSegs = el.chargeLed ? Array.from(el.chargeLed.querySelectorAll(".led-seg")) : [];

  // 입력 상태
  const keys = {};
  const drag = { active: false, pointerId: null, lastX: 0, lastY: 0, dx: 0, dy: 0 };
  const queuedActions = { charge: false, bomb: false };
  const prevPadButtons = { charge: false, bomb: false, pause: false };

  // ==================== 저장소 & 포맷 유틸 ====================

  function padScore(num) {
    return String(Math.max(0, Math.floor(num || 0))).padStart(7, "0");
  }

  function padCredit(num) {
    return String(Math.max(0, Math.min(99, num))).padStart(2, "0");
  }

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

  function loadLeaderboard() {
    try {
      const raw = localStorage.getItem(LEADERBOARD_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.slice(0, 5);
        }
      }
    } catch (_) {}
    return DEFAULT_LEADERBOARD.map((r) => ({ ...r }));
  }

  function saveLeaderboard() {
    try {
      localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(leaderboard.slice(0, 5)));
    } catch (_) {}
  }

  function getLeaderboardRank(score) {
    if (score <= 0) return -1;
    for (let i = 0; i < 5; i++) {
      if (!leaderboard[i] || score > leaderboard[i].score) {
        return i;
      }
    }
    return -1;
  }

  function insertLeaderboardEntry(name, score, stageStr, shipId) {
    const cleanName = (name || "ACE").toUpperCase().slice(0, 3).padEnd(3, "A");
    const rank = getLeaderboardRank(score);
    if (rank < 0) return -1;
    leaderboard.splice(rank, 0, {
      name: cleanName,
      score: Math.floor(score),
      stage: stageStr || "ST.1",
      ship: shipId || "falcon",
    });
    leaderboard = leaderboard.slice(0, 5);
    saveLeaderboard();
    lastHighlightRank = rank;
    return rank;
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

  function loadCrtSetting() {
    try {
      const val = localStorage.getItem(CRT_KEY);
      // 최초 실행 시 아케이드 CRT 기본 ON ("0"일 때만 OFF)
      return val !== "0";
    } catch (_) {
      return true;
    }
  }

  function loadGameModeSetting() {
    try {
      return localStorage.getItem(MODE_KEY) === "boss_rush" ? "boss_rush" : "arcade";
    } catch (_) {
      return "arcade";
    }
  }

  function loadAutoBombSetting() {
    try {
      return localStorage.getItem(AUTOBOMB_KEY) === "1";
    } catch (_) {
      return false;
    }
  }

  function loadUnlockedShips() {
    try {
      const raw = localStorage.getItem(UNLOCK_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function saveUnlockedShips() {
    try {
      localStorage.setItem(UNLOCK_KEY, JSON.stringify(unlockedShips));
    } catch (_) {}
  }

  function isShipUnlocked(ship) {
    return !ship.secret || !!unlockedShips[ship.id];
  }

  function unlockShip(shipId) {
    if (unlockedShips[shipId]) return false;
    unlockedShips[shipId] = true;
    saveUnlockedShips();
    return true;
  }

  function applyAutoBombUi() {
    if (el.btnToggleAutoBomb) {
      el.btnToggleAutoBomb.textContent = autoBombEnabled ? "AUTO BOMB ON" : "AUTO BOMB OFF";
      el.btnToggleAutoBomb.classList.toggle("on", autoBombEnabled);
    }
    if (el.cabBtnAutoBomb) {
      el.cabBtnAutoBomb.classList.toggle("on", autoBombEnabled);
      const st = el.cabBtnAutoBomb.querySelector(".dip-state");
      if (st) st.textContent = autoBombEnabled ? "ON" : "OFF";
    }
  }

  function toggleAutoBomb() {
    AUDIO.unlock();
    AUDIO.playUi();
    autoBombEnabled = !autoBombEnabled;
    if (state) state.autoBombEnabled = autoBombEnabled;
    try {
      localStorage.setItem(AUTOBOMB_KEY, autoBombEnabled ? "1" : "0");
    } catch (_) {}
    applyAutoBombUi();
  }

  function updateGameModeUi() {
    if (el.btnModeArcade) {
      el.btnModeArcade.classList.toggle("selected", selectedGameMode === "arcade");
    }
    if (el.btnModeRush) {
      el.btnModeRush.classList.toggle("selected", selectedGameMode === "boss_rush");
    }
  }

  // ==================== 크레딧 / CRT / 오디오 UI 동기화 ====================

  function syncCreditsUi() {
    const crStr = padCredit(credits);
    if (el.attractCredit) el.attractCredit.textContent = crStr;
    if (el.selectCredit) el.selectCredit.textContent = crStr;
    if (el.continueCredit) el.continueCredit.textContent = crStr;
    if (el.cabCredit) el.cabCredit.textContent = crStr;

    if (el.attractPrompt) {
      if (credits > 0) {
        el.attractPrompt.textContent = "PRESS 1P START";
        el.attractPrompt.classList.add("ready");
      } else {
        el.attractPrompt.textContent = "INSERT COIN";
        el.attractPrompt.classList.remove("ready");
      }
    }

    if (el.btnPressStart) {
      el.btnPressStart.classList.toggle("needs-coin", credits <= 0);
    }

    if (el.btnContinue) {
      el.btnContinue.textContent =
        credits > 0 ? `CONTINUE (1 CREDIT)` : `INSERT COIN TO CONTINUE`;
    }

    if (el.btnRetry) {
      el.btnRetry.textContent =
        credits > 0 ? `PLAY AGAIN (1 CREDIT)` : `INSERT COIN & PLAY AGAIN`;
    }
  }

  function insertCoin() {
    AUDIO.unlock();
    if (credits < 99) {
      credits += 1;
    }
    if (AUDIO.playCoin) AUDIO.playCoin();
    else AUDIO.playUi();
    syncCreditsUi();
  }

  function applyCrtSetting() {
    if (el.crtOverlay) {
      el.crtOverlay.classList.toggle("hidden", !crtEnabled);
    }
    if (el.btnToggleCrt) {
      el.btnToggleCrt.textContent = crtEnabled ? "CRT ON" : "CRT OFF";
      el.btnToggleCrt.classList.toggle("on", crtEnabled);
    }
    if (el.btnAttractCrt) {
      el.btnAttractCrt.textContent = crtEnabled ? "CRT ON" : "CRT OFF";
      el.btnAttractCrt.classList.toggle("active", crtEnabled);
    }
    if (el.cabBtnCrt) {
      el.cabBtnCrt.classList.toggle("on", crtEnabled);
      const st = el.cabBtnCrt.querySelector(".dip-state");
      if (st) st.textContent = crtEnabled ? "ON" : "OFF";
    }
  }

  function toggleCrt() {
    AUDIO.unlock();
    AUDIO.playUi();
    crtEnabled = !crtEnabled;
    try {
      localStorage.setItem(CRT_KEY, crtEnabled ? "1" : "0");
    } catch (_) {}
    applyCrtSetting();
  }

  function updateAudioUi() {
    const muted = AUDIO.isMuted();
    const bgmOn = AUDIO.isBgmEnabled ? AUDIO.isBgmEnabled() : true;
    const sfxOn = AUDIO.isSfxEnabled ? AUDIO.isSfxEnabled() : true;

    if (el.btnMute) {
      el.btnMute.textContent = muted ? "OFF" : "SFX";
      el.btnMute.classList.toggle("muted", muted);
    }
    if (el.btnAttractSound) {
      el.btnAttractSound.textContent = muted ? "MUTE" : "SFX ON";
      el.btnAttractSound.classList.toggle("active", !muted);
    }
    if (el.btnToggleBgm) {
      el.btnToggleBgm.textContent = bgmOn ? "BGM ON" : "BGM OFF";
      el.btnToggleBgm.classList.toggle("on", bgmOn);
    }
    if (el.btnToggleSfx) {
      el.btnToggleSfx.textContent = sfxOn ? "SFX ON" : "SFX OFF";
      el.btnToggleSfx.classList.toggle("on", sfxOn);
    }
    if (el.cabBtnBgm) {
      el.cabBtnBgm.classList.toggle("on", bgmOn && !muted);
      const st = el.cabBtnBgm.querySelector(".dip-state");
      if (st) st.textContent = bgmOn && !muted ? "ON" : "OFF";
    }
    if (el.cabBtnSfx) {
      el.cabBtnSfx.classList.toggle("on", sfxOn && !muted);
      const st = el.cabBtnSfx.querySelector(".dip-state");
      if (st) st.textContent = sfxOn && !muted ? "ON" : "OFF";
    }
  }

  function updateDifficultyUi() {
    if (el.btnDiffNormal) {
      el.btnDiffNormal.classList.toggle("selected", selectedDiffId === "normal");
    }
    if (el.btnDiffAce) {
      el.btnDiffAce.classList.toggle("selected", selectedDiffId === "ace");
    }
  }

  // ==================== 어트랙트 랭킹 & 뷰 전환 ====================

  function renderRankingTable() {
    if (!el.rankingBody) return;
    const rankLabels = ["1ST", "2ND", "3RD", "4TH", "5TH"];
    el.rankingBody.innerHTML = leaderboard
      .slice(0, 5)
      .map((row, idx) => {
        const hl = idx === lastHighlightRank ? " highlight" : "";
        return `
          <div class="ranking-row rank-${idx + 1}${hl}">
            <span>${rankLabels[idx] || `${idx + 1}TH`}</span>
            <span>${padScore(row.score)}</span>
            <span>${row.stage}</span>
            <span>${row.name}</span>
          </div>
        `;
      })
      .join("");
  }

  function setAttractView(view) {
    attractView = view;
    attractCycleTimer = 0;
    if (el.attractHero) el.attractHero.classList.toggle("hidden", view !== "hero");
    if (el.attractRanking) el.attractRanking.classList.toggle("hidden", view !== "ranking");
    if (el.btnToggleRank) {
      el.btnToggleRank.textContent = view === "ranking" ? "TITLE LOGO" : "HIGH SCORES";
      el.btnToggleRank.classList.toggle("active", view === "ranking");
    }
  }

  // ==================== 격납고 기체 선택 UI ====================

  function renderShipSelector() {
    if (!el.shipList) return;
    el.shipList.innerHTML = "";
    previewCanvases = {};

    GAME_DATA.SHIPS.forEach((ship) => {
      const unlocked = isShipUnlocked(ship);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className =
        "ship-card" +
        (ship.secret ? " secret" : "") +
        (!unlocked ? " locked" : "") +
        (ship.id === selectedShipId && unlocked ? " selected" : "");

      const preview = document.createElement("canvas");
      preview.className = "ship-preview";
      RENDERER.drawShipPreview(preview, ship.id, { size: 44 });
      previewCanvases[ship.id] = preview;

      const nameEl = document.createElement("div");
      nameEl.className = "ship-name";
      nameEl.textContent = unlocked ? ship.name : "???";

      const roleEl = document.createElement("div");
      roleEl.className = "ship-role";
      roleEl.textContent = unlocked ? ship.role : "LOCKED";

      const hiEl = document.createElement("div");
      hiEl.className = "ship-hi";
      const sBest = shipBestScores[ship.id] || 0;
      hiEl.textContent = unlocked ? `HI ${sBest.toLocaleString()}` : "CLEAR UNLOCK";

      btn.appendChild(preview);
      btn.appendChild(nameEl);
      btn.appendChild(roleEl);
      btn.appendChild(hiEl);

      btn.addEventListener("click", () => {
        AUDIO.unlock();
        if (!unlocked) {
          secretTapCount += 1;
          if (secretTapCount >= 5) {
            secretTapCount = 0;
            unlockShip(ship.id);
            selectedShipId = ship.id;
            if (AUDIO.playExtend) AUDIO.playExtend();
            renderShipSelector();
            return;
          }
          AUDIO.playUi();
          if (el.shipDetail) {
            el.shipDetail.innerHTML = `
              <div class="detail-head">
                <span class="detail-title">SECRET AIRCRAFT · LOCKED</span>
                <span class="detail-tag">HIDDEN</span>
              </div>
              <p class="detail-desc">${ship.unlockHint || "올클리어 시 해금됩니다."}</p>
            `;
          }
          return;
        }
        secretTapCount = 0;
        if (AUDIO.playCursor) AUDIO.playCursor();
        else AUDIO.playUi();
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

  function cycleShip(delta) {
    const list = GAME_DATA.SHIPS.filter((s) => isShipUnlocked(s));
    const idx = Math.max(0, list.findIndex((s) => s.id === selectedShipId));
    const next = (idx + delta + list.length) % list.length;
    selectedShipId = list[next].id;
    if (AUDIO.playCursor) AUDIO.playCursor();
    renderShipSelector();
  }

  function toggleDifficulty() {
    selectedDiffId = selectedDiffId === "normal" ? "ace" : "normal";
    try {
      localStorage.setItem(DIFF_KEY, selectedDiffId);
    } catch (_) {}
    if (AUDIO.playCursor) AUDIO.playCursor();
    updateDifficultyUi();
  }

  // ==================== 통계 & 스테이지 클리어 카운트업 ====================

  function buildStatsHtml(st) {
    const loopText = st.loop > 0 ? ` (${st.loop + 1}회차)` : "";
    const diffLabel = st.difficultyDef ? st.difficultyDef.label : "NORMAL";
    const modeTag = st.gameMode === "boss_rush" ? "RUSH · " : "";
    const autoTag = st.autoBombEnabled ? " · AUTO" : "";
    const chainStr = st.maxMedalChain >= 2 ? ` · MAX x${st.maxMedalChain}` : "";
    const contText = st.continues > 0 ? ` (${st.continues} CONT)` : " (1CC)";
    const rushLine =
      st.gameMode === "boss_rush"
        ? `<div class="stat-line"><span>러시 타임</span><strong>${st.rushTotalTime.toFixed(1)}초</strong></div>`
        : "";
    return `
      <div class="stat-line"><span>작전 구역</span><strong>${modeTag}ST.${st.stageDef.number}${loopText} · ${diffLabel}${autoTag}</strong></div>
      <div class="stat-line"><span>최종 점수</span><strong>${padScore(st.score)}${contText}</strong></div>
      ${rushLine}
      <div class="stat-line"><span>격추 / 그레이즈</span><strong>${st.kills}기 · GRZ ${st.grazeCount || 0}</strong></div>
      <div class="stat-line"><span>금괴 수집</span><strong>${st.medalsCollected}개${chainStr}</strong></div>
    `;
  }

  function buildClearBonusHtml(st, progress = 1) {
    const loopText = st.loop > 0 ? ` (${st.loop + 1}회차)` : "";
    const diffLabel = st.difficultyDef ? st.difficultyDef.label : "NORMAL";
    const modeTag = st.gameMode === "boss_rush" ? "RUSH · " : "";
    const b = st.stageBonus || {
      clearBonus: st.stageDef.number * 5000,
      lifeBonus: st.player.lives * 3000,
      bombBonus: st.player.bombs * 1500,
      medalBonus: st.stageMaxMedals * 1000,
      noMissBonus: 0,
      noBombBonus: 0,
      speedKillBonus: 0,
      grazeBonus: 0,
      chainBonus: 0,
      totalBonus: 0,
    };
    const p = Math.max(0, Math.min(1, progress));
    const cVal = Math.round(b.clearBonus * Math.min(1, p * 2.5));
    const lVal = Math.round(b.lifeBonus * Math.max(0, Math.min(1, (p - 0.12) * 2.5)));
    const bmVal = Math.round(b.bombBonus * Math.max(0, Math.min(1, (p - 0.24) * 2.5)));
    const mVal = Math.round(b.medalBonus * Math.max(0, Math.min(1, (p - 0.36) * 2.5)));
    const extraTarget =
      (b.noMissBonus || 0) + (b.noBombBonus || 0) + (b.speedKillBonus || 0) + (b.grazeBonus || 0);
    const eVal = Math.round(extraTarget * Math.max(0, Math.min(1, (p - 0.48) * 2.5)));
    const tVal = cVal + lVal + bmVal + mVal + eVal;
    const baseScore = Math.max(0, st.score - b.totalBonus);
    const dispScore = baseScore + tVal;
    const chainTag = st.stageMaxMedalChain >= 2 ? ` +CHx${st.stageMaxMedalChain}` : "";

    const aceTags = [];
    if (b.noMissBonus > 0) aceTags.push("NO MISS");
    if (b.noBombBonus > 0) aceTags.push("NO BOMB");
    if (b.speedKillBonus > 0) aceTags.push("SPEED");
    if (st.stageGrazeCount > 0) aceTags.push(`GRZ ${st.stageGrazeCount}`);
    const aceLabel = aceTags.length > 0 ? aceTags.join(" · ") : "ACE BONUS";

    const unlockHtml = newlyUnlockedShipName
      ? `<div class="unlock-banner">★ NEW AIRCRAFT UNLOCKED: ${newlyUnlockedShipName} ★</div>`
      : "";

    return `
      <div class="stat-line"><span>작전 구역</span><strong>${modeTag}ST.${st.stageDef.number}${loopText} · ${diffLabel}</strong></div>
      <div class="bonus-divider"></div>
      <div class="stat-line bonus-line"><span>CLEAR BONUS</span><strong>+${cVal.toLocaleString()}</strong></div>
      <div class="stat-line bonus-line"><span>LIFE BONUS (×${st.player.lives})</span><strong>+${lVal.toLocaleString()}</strong></div>
      <div class="stat-line bonus-line"><span>BOMB BONUS (×${st.player.bombs})</span><strong>+${bmVal.toLocaleString()}</strong></div>
      <div class="stat-line bonus-line"><span>MEDAL (${st.stageMaxMedals}${chainTag})</span><strong>+${mVal.toLocaleString()}</strong></div>
      <div class="stat-line bonus-line"><span>${aceLabel}</span><strong>+${eVal.toLocaleString()}</strong></div>
      <div class="bonus-divider"></div>
      <div class="stat-line total-line"><span>STAGE BONUS</span><strong>+${tVal.toLocaleString()}</strong></div>
      <div class="stat-line total-line"><span>TOTAL SCORE</span><strong>${padScore(dispScore)}</strong></div>
      ${unlockHtml}
    `;
  }

  // ==================== 3글자 이니셜 등록 UI ====================

  function renderNameEntrySlots() {
    if (!el.entrySlots) return;
    el.entrySlots.innerHTML = "";
    for (let i = 0; i < 3; i++) {
      const slot = document.createElement("div");
      slot.className = "initial-slot" + (i === entryCursor ? " active" : "");

      const btnUp = document.createElement("button");
      btnUp.type = "button";
      btnUp.className = "slot-arrow";
      btnUp.textContent = "▲";
      btnUp.addEventListener("click", (e) => {
        e.stopPropagation();
        entryCursor = i;
        shiftInitialChar(i, 1);
      });

      const ch = document.createElement("div");
      ch.className = "slot-char";
      ch.textContent = INITIAL_CHARS[entryChars[i]];

      const btnDown = document.createElement("button");
      btnDown.type = "button";
      btnDown.className = "slot-arrow";
      btnDown.textContent = "▼";
      btnDown.addEventListener("click", (e) => {
        e.stopPropagation();
        entryCursor = i;
        shiftInitialChar(i, -1);
      });

      slot.addEventListener("click", () => {
        entryCursor = i;
        if (AUDIO.playCursor) AUDIO.playCursor();
        renderNameEntrySlots();
      });

      slot.appendChild(btnUp);
      slot.appendChild(ch);
      slot.appendChild(btnDown);
      el.entrySlots.appendChild(slot);
    }
  }

  function shiftInitialChar(slotIdx, delta) {
    const len = INITIAL_CHARS.length;
    entryChars[slotIdx] = (entryChars[slotIdx] + delta + len) % len;
    if (AUDIO.playCursor) AUDIO.playCursor();
    renderNameEntrySlots();
  }

  function confirmNameEntry() {
    if (!state) return setMode("GAMEOVER");
    const initials = entryChars.map((idx) => INITIAL_CHARS[idx]).join("");
    const stStr = `ST.${state.stageDef.number}${state.loop > 0 ? `+${state.loop}` : ""}`;
    insertLeaderboardEntry(initials, state.score, stStr, state.shipId);
    if (AUDIO.playConfirm) AUDIO.playConfirm();
    setMode("GAMEOVER");
  }

  // ==================== 화면 상태 전환 (Arcade State Machine) ====================

  function setMode(nextMode) {
    mode = nextMode;

    el.screenAttract.classList.toggle("hidden", mode !== "ATTRACT");
    el.screenSelect.classList.toggle("hidden", mode !== "SELECT");
    el.screenPause.classList.toggle("hidden", mode !== "PAUSED");
    el.screenClear.classList.toggle("hidden", mode !== "CLEAR");
    el.screenContinue.classList.toggle("hidden", mode !== "CONTINUE");
    el.screenNameEntry.classList.toggle("hidden", mode !== "NAME_ENTRY");
    el.screenOver.classList.toggle("hidden", mode !== "GAMEOVER");

    const showHud = mode !== "ATTRACT" && mode !== "SELECT";
    el.hud.classList.toggle("hidden", !showHud);
    el.hudBottom.classList.toggle("hidden", !showHud);

    syncCreditsUi();

    if (mode === "ATTRACT") {
      if (AUDIO.stopBgm) AUDIO.stopBgm();
      el.bossBarWrap.classList.add("hidden");
      el.bossWarning.classList.add("hidden");
      if (el.attract1up) el.attract1up.textContent = padScore(lastScore);
      if (el.attractHi) el.attractHi.textContent = padScore(bestScore);
      renderRankingTable();
      setAttractView(lastHighlightRank >= 0 ? "ranking" : "hero");
    } else if (mode === "SELECT") {
      el.bossBarWrap.classList.add("hidden");
      el.bossWarning.classList.add("hidden");
      renderShipSelector();
      updateGameModeUi();
      updateDifficultyUi();
      if (AUDIO.playBgm) AUDIO.playBgm("select");
    } else if (mode === "PAUSED" && state) {
      if (AUDIO.pauseBgm) AUDIO.pauseBgm();
      el.pauseStats.innerHTML = buildStatsHtml(state);
      updateAudioUi();
      applyCrtSetting();
      applyAutoBombUi();
    } else if (mode === "CLEAR" && state) {
      lastScore = state.score;
      saveBestScore(state.score, state.shipId);
      tallyTimer = 0;
      tallyLastTick = 0;
      const isFinalStage = state.stageIndex >= GAME_DATA.STAGES.length - 1;
      const isRush = state.gameMode === "boss_rush";
      newlyUnlockedShipName = "";
      if (isFinalStage) {
        if (unlockShip("valkyrie")) {
          newlyUnlockedShipName = "발키리-X";
          if (AUDIO.playExtend) AUDIO.playExtend();
        }
      }
      if (el.clearKicker) {
        el.clearKicker.textContent = isRush
          ? isFinalStage
            ? "BOSS RUSH CONQUERED"
            : "BOSS DESTROYED"
          : isFinalStage
          ? "ALL STAGE CLEAR"
          : "MISSION ACCOMPLISHED";
      }
      if (el.clearTitle) {
        el.clearTitle.textContent = isRush
          ? isFinalStage
            ? "BOSS RUSH CLEAR!"
            : `BOSS ${state.stageDef.number} DOWN!`
          : isFinalStage
          ? "ALL CLEAR!"
          : `STAGE ${state.stageDef.number} CLEAR`;
      }
      if (el.btnNextLoop) {
        el.btnNextLoop.textContent = isRush
          ? isFinalStage
            ? `BOSS RUSH LOOP ${state.loop + 2}`
            : `NEXT BOSS · STAGE ${state.stageDef.number + 1}`
          : isFinalStage
          ? `LOOP ${state.loop + 2} · 에이스 루프 출격`
          : `NEXT MISSION · STAGE ${state.stageDef.number + 1}`;
      }
      el.clearStats.innerHTML = buildClearBonusHtml(state, 0);
      el.bossBarWrap.classList.add("hidden");
      el.bossWarning.classList.add("hidden");
    } else if (mode === "CONTINUE" && state) {
      continueVal = 9;
      continueAcc = 0;
      if (el.continueCount) {
        el.continueCount.textContent = String(continueVal);
        el.continueCount.classList.remove("pop");
        void el.continueCount.offsetWidth;
        el.continueCount.classList.add("pop");
      }
      el.bossWarning.classList.add("hidden");
      if (AUDIO.playTick) AUDIO.playTick();
    } else if (mode === "NAME_ENTRY" && state) {
      entryChars = [0, 0, 0];
      entryCursor = 0;
      const rankNum = entryPendingRank + 1;
      if (el.entryRankInfo) {
        el.entryRankInfo.textContent = `RANK #${rankNum} · ${padScore(state.score)}`;
      }
      renderNameEntrySlots();
      el.bossBarWrap.classList.add("hidden");
      el.bossWarning.classList.add("hidden");
    } else if (mode === "GAMEOVER" && state) {
      lastScore = state.score;
      el.newRecordBadge.classList.toggle("hidden", !isNewOverallRecord || state.score <= 0);
      el.overStats.innerHTML = buildStatsHtml(state);
      el.bossBarWrap.classList.add("hidden");
      el.bossWarning.classList.add("hidden");
    }
  }

  function finishRunAfterContinue() {
    if (!state) return setMode("ATTRACT");
    lastScore = state.score;
    isNewOverallRecord = saveBestScore(state.score, state.shipId);
    entryPendingRank = getLeaderboardRank(state.score);
    if (entryPendingRank >= 0) {
      setMode("NAME_ENTRY");
    } else {
      setMode("GAMEOVER");
    }
  }

  function triggerStartFromAttract() {
    AUDIO.unlock();
    if (credits <= 0) {
      // 크레딧이 없으면 INSERT COIN 프롬프트 강조
      if (AUDIO.playUi) AUDIO.playUi();
      if (el.attractPrompt) {
        el.attractPrompt.style.transform = "scale(1.12)";
        setTimeout(() => {
          if (el.attractPrompt) el.attractPrompt.style.transform = "";
        }, 140);
      }
      return;
    }
    if (AUDIO.playConfirm) AUDIO.playConfirm();
    lastHighlightRank = -1;
    setMode("SELECT");
  }

  function startNewGame(stageIndex = 0, loop = 0, carry = null, consumeCredit = true) {
    AUDIO.unlock();
    if (consumeCredit) {
      if (credits <= 0) {
        insertCoin();
      }
      credits = Math.max(0, credits - 1);
      syncCreditsUi();
    }
    if (AUDIO.playConfirm) AUDIO.playConfirm();
    else AUDIO.playUi();

    drag.active = false;
    drag.dx = 0;
    drag.dy = 0;
    queuedActions.charge = false;
    queuedActions.bomb = false;
    cachedLives = -1;
    cachedBombs = -1;
    cachedLedLit = -1;

    state = COMBAT.createState(selectedShipId, stageIndex, loop, carry, selectedDiffId, {
      gameMode: selectedGameMode,
      autoBomb: autoBombEnabled,
    });
    setMode("PLAYING");
    if (AUDIO.playBgm) AUDIO.playBgm(state.stageDef.bgm || "stage1");
    syncHud();
  }

  function triggerContinue() {
    AUDIO.unlock();
    if (!state) return;
    if (credits <= 0) {
      insertCoin();
      return;
    }
    credits = Math.max(0, credits - 1);
    syncCreditsUi();
    cachedLives = -1;
    cachedBombs = -1;
    COMBAT.continueGame(state);
    setMode("PLAYING");
    syncHud();
  }

  // ==================== 인게임 HUD 동기화 ====================

  function syncHud() {
    if (!state) return;
    const p = state.player;
    const displayBest = Math.max(bestScore, state.score);

    el.hudScore.textContent = padScore(state.score);
    el.hudBest.textContent = padScore(displayBest);

    const diffShort = state.difficultyDef && state.difficultyDef.id === "ace" ? " ACE" : "";
    const rushPrefix = state.gameMode === "boss_rush" ? "RUSH " : "";
    const stageNumStr =
      state.loop > 0 ? `ST.${state.stageDef.number}-${state.loop + 1}` : `ST.${state.stageDef.number}`;
    el.hudStage.textContent = `${rushPrefix}${stageNumStr}${diffShort}`;

    // 그레이즈 카운터 배지
    if (el.hudGraze) {
      if (state.stageGrazeCount > 0) {
        el.hudGraze.textContent = `GRZ ${state.stageGrazeCount}`;
        el.hudGraze.classList.remove("hidden");
      } else {
        el.hudGraze.classList.add("hidden");
      }
    }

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

    // 잔기 SVG 아이콘
    if (p.lives !== cachedLives) {
      cachedLives = p.lives;
      el.hudLives.innerHTML = p.lives > 0 ? LIFE_SVG.repeat(Math.min(p.lives, 6)) : "—";
    }

    // 폭탄 SVG 아이콘
    if (p.bombs !== cachedBombs) {
      cachedBombs = p.bombs;
      el.hudBombs.innerHTML = p.bombs > 0 ? BOMB_SVG.repeat(Math.min(p.bombs, 6)) : "—";
    }

    // 주무기 파워
    const isMax = p.power >= CFG.maxPowerLevel;
    el.hudPower.textContent = isMax ? "MAX" : `LV.${p.power}`;
    el.hudPower.classList.toggle("max", isMax);

    // 10칸 세그먼트 LED 차지 게이지
    const pct = Math.floor((p.charge / CFG.chargeMax) * 100);
    el.chargeText.textContent = pct >= 100 ? "READY!" : `${pct}%`;
    const litCount = pct >= 100 ? 10 : Math.floor(pct / 10);
    if (litCount !== cachedLedLit) {
      cachedLedLit = litCount;
      for (let i = 0; i < ledSegs.length; i++) {
        ledSegs[i].classList.toggle("lit", i < litCount);
      }
    }
    if (el.chargeLed) el.chargeLed.classList.toggle("ready", pct >= 100);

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
          ? state.boss.def.phase1Label || "PHASE 1"
          : state.boss.def.phase2Label || "PHASE 2";
      const ratio = Math.max(0, (state.boss.hp / state.boss.maxHp) * 100);
      el.bossHpFill.style.width = `${ratio}%`;
    } else {
      el.bossBarWrap.classList.add("hidden");
    }
  }

  // ==================== 입력 수집 ====================

  function pollInput() {
    let moveX = 0;
    let moveY = 0;
    let slow = !!(keys.ShiftLeft || keys.ShiftRight);

    if (keys.ArrowLeft || keys.KeyA) moveX -= 1;
    if (keys.ArrowRight || keys.KeyD) moveX += 1;
    if (keys.ArrowUp || keys.KeyW) moveY -= 1;
    if (keys.ArrowDown || keys.KeyS) moveY += 1;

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

  // ==================== 이벤트 바인딩 ====================

  function bindEvents() {
    window.addEventListener("keydown", (e) => {
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
        e.preventDefault();
      }
      keys[e.code] = true;

      // 전역 코인 투입 단축키 (5 또는 C, 이니셜 입력 중에는 제외)
      if (mode !== "NAME_ENTRY" && (e.code === "Digit5" || e.code === "KeyC")) {
        insertCoin();
        return;
      }

      if (mode === "ATTRACT") {
        if (e.code === "Digit1" || e.code === "Enter" || e.code === "Space") {
          triggerStartFromAttract();
        } else if (e.code === "Tab" || e.code === "KeyH") {
          e.preventDefault();
          AUDIO.unlock();
          if (AUDIO.playCursor) AUDIO.playCursor();
          setAttractView(attractView === "hero" ? "ranking" : "hero");
        }
      } else if (mode === "SELECT") {
        if (e.code === "ArrowLeft" || e.code === "KeyA") cycleShip(-1);
        else if (e.code === "ArrowRight" || e.code === "KeyD") cycleShip(1);
        else if (e.code === "ArrowUp" || e.code === "ArrowDown" || e.code === "KeyW" || e.code === "KeyS") {
          toggleDifficulty();
        } else if (e.code === "Enter" || e.code === "Space" || e.code === "Digit1") {
          startNewGame(0, 0, null, true);
        } else if (e.code === "Escape") {
          AUDIO.playUi();
          setMode("ATTRACT");
        }
      } else if (mode === "PLAYING") {
        if (e.code === "KeyX" || e.code === "KeyZ") queuedActions.charge = true;
        if (e.code === "Space") queuedActions.bomb = true;
        if (e.code === "Escape" || e.code === "KeyP") togglePause();
      } else if (mode === "PAUSED") {
        if (e.code === "Escape" || e.code === "KeyP") togglePause();
      } else if (mode === "CONTINUE") {
        if (e.code === "Enter" || e.code === "Space" || e.code === "Digit1") {
          triggerContinue();
        } else if (e.code === "Escape") {
          finishRunAfterContinue();
        }
      } else if (mode === "NAME_ENTRY") {
        if (e.code === "ArrowUp") shiftInitialChar(entryCursor, 1);
        else if (e.code === "ArrowDown") shiftInitialChar(entryCursor, -1);
        else if (e.code === "ArrowLeft") {
          entryCursor = (entryCursor + 2) % 3;
          if (AUDIO.playCursor) AUDIO.playCursor();
          renderNameEntrySlots();
        } else if (e.code === "ArrowRight") {
          entryCursor = (entryCursor + 1) % 3;
          if (AUDIO.playCursor) AUDIO.playCursor();
          renderNameEntrySlots();
        } else if (e.code === "Backspace") {
          entryCursor = Math.max(0, entryCursor - 1);
          if (AUDIO.playCursor) AUDIO.playCursor();
          renderNameEntrySlots();
        } else if (e.code === "Enter") {
          confirmNameEntry();
        } else if (e.key && e.key.length === 1) {
          const idx = INITIAL_CHARS.indexOf(e.key.toUpperCase());
          if (idx >= 0) {
            entryChars[entryCursor] = idx;
            entryCursor = Math.min(2, entryCursor + 1);
            if (AUDIO.playCursor) AUDIO.playCursor();
            renderNameEntrySlots();
          }
        }
      }
    });

    window.addEventListener("keyup", (e) => {
      keys[e.code] = false;
    });

    // 터치/마우스 상대 드래그
    canvas.addEventListener("pointerdown", (e) => {
      AUDIO.unlock();
      if (mode !== "PLAYING" || drag.active) return;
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

    // 어트랙트 버튼
    el.btnInsertCoin?.addEventListener("click", insertCoin);
    el.btnPressStart?.addEventListener("click", triggerStartFromAttract);
    el.btnToggleRank?.addEventListener("click", () => {
      AUDIO.unlock();
      if (AUDIO.playCursor) AUDIO.playCursor();
      setAttractView(attractView === "hero" ? "ranking" : "hero");
    });
    el.btnAttractCrt?.addEventListener("click", toggleCrt);
    el.btnAttractSound?.addEventListener("click", () => {
      AUDIO.toggleMute();
      updateAudioUi();
    });

    // 데스크톱 캐비닛 하드웨어 패널 버튼
    el.cabBtnCoin?.addEventListener("click", insertCoin);
    el.cabBtnStart?.addEventListener("click", () => {
      if (mode === "ATTRACT") triggerStartFromAttract();
      else if (mode === "SELECT") startNewGame(0, 0, null, true);
      else if (mode === "CONTINUE") triggerContinue();
      else if (mode === "GAMEOVER") startNewGame(0, 0, null, true);
    });
    el.cabBtnCrt?.addEventListener("click", toggleCrt);
    el.cabBtnBgm?.addEventListener("click", () => {
      if (AUDIO.toggleBgm) AUDIO.toggleBgm();
      updateAudioUi();
    });
    el.cabBtnSfx?.addEventListener("click", () => {
      if (AUDIO.toggleSfx) AUDIO.toggleSfx();
      updateAudioUi();
    });
    el.cabBtnAutoBomb?.addEventListener("click", toggleAutoBomb);

    // 격납고 선택 화면 버튼
    el.btnBackAttract?.addEventListener("click", () => {
      AUDIO.playUi();
      setMode("ATTRACT");
    });
    [el.btnModeArcade, el.btnModeRush].forEach((btn) => {
      if (!btn) return;
      btn.addEventListener("click", () => {
        AUDIO.unlock();
        if (AUDIO.playCursor) AUDIO.playCursor();
        selectedGameMode = btn.dataset.mode === "boss_rush" ? "boss_rush" : "arcade";
        try {
          localStorage.setItem(MODE_KEY, selectedGameMode);
        } catch (_) {}
        updateGameModeUi();
      });
    });
    [el.btnDiffNormal, el.btnDiffAce].forEach((btn) => {
      if (!btn) return;
      btn.addEventListener("click", () => {
        AUDIO.unlock();
        if (AUDIO.playCursor) AUDIO.playCursor();
        selectedDiffId = btn.dataset.diff === "ace" ? "ace" : "normal";
        try {
          localStorage.setItem(DIFF_KEY, selectedDiffId);
        } catch (_) {}
        updateDifficultyUi();
      });
    });
    el.btnStart?.addEventListener("click", () => startNewGame(0, 0, null, true));

    // 인게임 HUD 버튼
    el.btnMute?.addEventListener("click", () => {
      AUDIO.toggleMute();
      updateAudioUi();
    });
    el.btnPause?.addEventListener("click", () => togglePause());

    el.btnCharge?.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      AUDIO.unlock();
      if (mode === "PLAYING") queuedActions.charge = true;
    });

    el.btnBomb?.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      AUDIO.unlock();
      if (mode === "PLAYING") queuedActions.bomb = true;
    });

    // 일시정지 버튼
    el.btnToggleBgm?.addEventListener("click", () => {
      if (AUDIO.toggleBgm) AUDIO.toggleBgm();
      updateAudioUi();
    });
    el.btnToggleSfx?.addEventListener("click", () => {
      if (AUDIO.toggleSfx) AUDIO.toggleSfx();
      updateAudioUi();
    });
    el.btnToggleCrt?.addEventListener("click", toggleCrt);
    el.btnToggleAutoBomb?.addEventListener("click", toggleAutoBomb);
    el.btnResume?.addEventListener("click", () => togglePause());
    el.btnRestartPause?.addEventListener("click", () => startNewGame(0, 0, null, false));
    el.btnToTitlePause?.addEventListener("click", () => {
      AUDIO.playUi();
      state = null;
      setMode("ATTRACT");
    });

    // 스테이지 클리어 버튼
    el.btnNextLoop?.addEventListener("click", () => {
      if (!state) return startNewGame(0, 0, null, false);
      const carry = {
        gameMode: state.gameMode,
        autoBombEnabled: state.autoBombEnabled,
        lives: state.player.lives,
        bombs: state.player.bombs,
        power: state.player.power,
        charge: state.player.charge,
        score: state.score,
        nextExtendIdx: state.nextExtendIdx || 0,
        continues: state.continues || 0,
        kills: state.kills,
        medalsCollected: state.medalsCollected,
        maxMedals: state.maxMedals,
        maxMedalChain: state.maxMedalChain,
        grazeCount: state.grazeCount || 0,
        rushTotalTime: state.rushTotalTime || 0,
      };
      const hasNextStage = state.stageIndex + 1 < GAME_DATA.STAGES.length;
      if (hasNextStage) {
        startNewGame(state.stageIndex + 1, state.loop, carry, false);
      } else {
        startNewGame(0, state.loop + 1, carry, false);
      }
    });
    el.btnToTitleClear?.addEventListener("click", () => {
      AUDIO.playUi();
      state = null;
      setMode("ATTRACT");
    });

    // 컨티뉴 화면 버튼
    el.btnContinue?.addEventListener("click", triggerContinue);
    el.btnContinueCoin?.addEventListener("click", insertCoin);
    el.btnGiveup?.addEventListener("click", () => {
      AUDIO.playUi();
      finishRunAfterContinue();
    });

    // 이니셜 등록 확정 버튼
    el.btnEntryConfirm?.addEventListener("click", confirmNameEntry);

    // 게임오버 버튼
    el.btnRetry?.addEventListener("click", () => startNewGame(0, 0, null, true));
    el.btnToTitleOver?.addEventListener("click", () => {
      AUDIO.playUi();
      state = null;
      setMode("ATTRACT");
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
    const timeSec = now / 1000;

    if (mode === "ATTRACT") {
      titleScrollY += CFG.scrollSpeed * 0.8 * dt;
      attractCycleTimer += dt;
      if (attractCycleTimer >= 7.5) {
        setAttractView(attractView === "hero" ? "ranking" : "hero");
      }
    } else if (mode === "SELECT") {
      titleScrollY += CFG.scrollSpeed * 0.55 * dt;
      // 선택된 기체 프리뷰 프로펠러 라이브 애니메이션
      const activeCanvas = previewCanvases[selectedShipId];
      if (activeCanvas) {
        RENDERER.drawShipPreview(activeCanvas, selectedShipId, {
          size: 44,
          propPhase: timeSec * 42,
          timeSec,
          boost: 1.25,
        });
      }
    } else if (mode === "PLAYING" && state) {
      const input = pollInput();
      COMBAT.update(state, dt, input);
      syncHud();

      if (state.result === "clear") {
        setMode("CLEAR");
      } else if (state.result === "gameover") {
        setMode("CONTINUE");
      }
    } else if (mode === "CLEAR" && state && tallyTimer < TALLY_DURATION) {
      tallyTimer = Math.min(TALLY_DURATION, tallyTimer + dt);
      const progress = tallyTimer / TALLY_DURATION;
      el.clearStats.innerHTML = buildClearBonusHtml(state, progress);
      if (tallyTimer - tallyLastTick >= 0.085 && progress < 1) {
        tallyLastTick = tallyTimer;
        if (AUDIO.playTally) AUDIO.playTally();
      }
    } else if (mode === "CONTINUE" && state) {
      continueAcc += dt;
      if (continueAcc >= 1.0) {
        continueAcc -= 1.0;
        continueVal -= 1;
        if (continueVal < 0) {
          finishRunAfterContinue();
        } else {
          if (el.continueCount) {
            el.continueCount.textContent = String(continueVal);
            el.continueCount.classList.remove("pop");
            void el.continueCount.offsetWidth;
            el.continueCount.classList.add("pop");
          }
          if (AUDIO.playTick) AUDIO.playTick();
        }
      }
    }

    const freezeDt = mode === "PAUSED" || mode === "CONTINUE" || mode === "NAME_ENTRY" ? 0 : dt;
    RENDERER.renderGame(state, titleScrollY, freezeDt, timeSec);
    requestAnimationFrame(tick);
  }

  // ==================== 초기화 ====================

  function init() {
    RENDERER.init(canvas);
    applyCrtSetting();
    applyAutoBombUi();
    updateAudioUi();
    syncCreditsUi();
    bindEvents();
    setMode("ATTRACT");
    requestAnimationFrame(tick);
  }

  init();
})();
