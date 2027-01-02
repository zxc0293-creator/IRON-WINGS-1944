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
  const MEDALS_KEY = "iron_wings_1944_medals";
  const SKIN_KEY = "iron_wings_1944_skin";
  const RADIO_KEY = "iron_wings_1944_radio";
  const ONECC_KEY = "iron_wings_1944_1cc";
  const TOUCH_MODE_KEY = "iron_wings_1944_touch_mode";
  const TOUCH_SENS_KEY = "iron_wings_1944_touch_sens";
  const TOUCH_LAYOUT_KEY = "iron_wings_1944_touch_layout";
  const QUALITY_KEY = "iron_wings_1944_quality";
  const FORMATION_KEY = "iron_wings_1944_formation";
  const QUICK_CLEAR_DURATION = 2.8;
  const TOUCH_OFFSET_Y = 105; // FULL 모드 오프셋 추종 시 손가락 위쪽으로 기체를 띄우는 거리(논리 px)
  const TOUCH_SENS_STEPS = [1.15, 1.35, 1.6];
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
  const ACTIVE_RENDERER = RENDERER;

  // DOM 참조
  const el = {
    crtOverlay: document.getElementById("crt-overlay"),
    arcadeShutter: document.getElementById("arcade-shutter"),
    hud: document.getElementById("hud"),
    hudScore: document.getElementById("hud-score"),
    hudBest: document.getElementById("hud-best"),
    hudStage: document.getElementById("hud-stage"),
    hudGraze: document.getElementById("hud-graze"),
    hudChain: document.getElementById("hud-chain"),
    hudMedal: document.getElementById("hud-medal"),
    hudLives: document.getElementById("hud-lives"),
    hudPower: document.getElementById("hud-power"),
    hudBombs: document.getElementById("hud-bombs"),
    psikyoBombNum: document.getElementById("psikyo-bomb-num"),
    hudExtendPieces: document.getElementById("hud-extend-pieces"),
    chargeBarWrap: document.getElementById("charge-bar-wrap"),
    chargeBarFill: document.getElementById("charge-bar-fill"),
    chargeBarOver: document.getElementById("charge-bar-over"),
    chargeText: document.getElementById("charge-text"),
    btnPause: document.getElementById("btn-pause"),
    quickClearOverlay: document.getElementById("quick-clear-overlay"),
    qcTitle: document.getElementById("qc-title"),
    qcLines: document.getElementById("qc-lines"),

    // v3.1 모바일 하단 조종 덱 & FULL 플로팅 바
    mobileDeck: document.getElementById("mobile-control-deck"),
    deckTrackpad: document.getElementById("deck-trackpad"),
    deckBtnBomb: document.getElementById("deck-btn-bomb"),
    deckBombCount: document.getElementById("deck-bomb-count"),
    deckBtnCharge: document.getElementById("deck-btn-charge"),
    deckChargePct: document.getElementById("deck-charge-pct"),
    deckBtnForm: document.getElementById("deck-btn-form"),
    fullActionBar: document.getElementById("full-action-bar"),
    fullBtnBomb: document.getElementById("full-btn-bomb"),
    fullBombCount: document.getElementById("full-bomb-count"),
    fullBtnCharge: document.getElementById("full-btn-charge"),
    fullBtnForm: document.getElementById("full-btn-form"),

    bossBarWrap: document.getElementById("boss-bar-wrap"),
    bossName: document.getElementById("boss-name"),
    bossPhase: document.getElementById("boss-phase"),
    bossHpFill: document.getElementById("boss-hp-fill"),
    bossHpTrail: document.getElementById("boss-hp-trail"),
    bossWarning: document.getElementById("boss-warning"),
    bossWarningSub: document.getElementById("boss-warning-sub"),

    // v2.0 무전 통신 & 훈장 토스트 + v6.0 포트레이트/컷인
    radioBanner: document.getElementById("radio-banner"),
    radioPortrait: document.getElementById("radio-portrait"),
    radioSender: document.getElementById("radio-sender"),
    radioText: document.getElementById("radio-text"),
    arcadeCutin: document.getElementById("arcade-cutin"),
    cutinPortrait: document.getElementById("cutin-portrait"),
    cutinKicker: document.getElementById("cutin-kicker"),
    cutinTitle: document.getElementById("cutin-title"),
    cutinQuote: document.getElementById("cutin-quote"),
    medalToast: document.getElementById("medal-toast"),
    medalToastIcon: document.getElementById("medal-toast-icon"),
    medalToastTitle: document.getElementById("medal-toast-title"),

    // 오버레이 화면들
    screenAttract: document.getElementById("screen-attract"),
    screenSelect: document.getElementById("screen-select"),
    screenPause: document.getElementById("screen-pause"),
    screenClear: document.getElementById("screen-clear"),
    screenContinue: document.getElementById("screen-continue"),
    screenNameEntry: document.getElementById("screen-name-entry"),
    screenOver: document.getElementById("screen-gameover"),
    screenMedals: document.getElementById("screen-medals"),
    medalsProgress: document.getElementById("medals-progress"),
    medalsGrid: document.getElementById("medals-grid"),
    btnOpenMedals: document.getElementById("btn-open-medals"),
    btnCloseMedals: document.getElementById("btn-close-medals"),

    // 어트랙트 요소
    appSplash: document.getElementById("app-splash"),
    splashBarFill: document.getElementById("splash-bar-fill"),
    splashHint: document.getElementById("splash-hint"),
    btnInstallApp: document.getElementById("btn-install-app"),
    attract1up: document.getElementById("attract-1up"),
    attractHi: document.getElementById("attract-hi"),
    attractCredit: document.getElementById("attract-credit"),
    attractHero: document.getElementById("attract-hero"),
    attractRanking: document.getElementById("attract-ranking"),
    rankingBody: document.getElementById("ranking-body"),
    attractPrompt: document.getElementById("attract-prompt"),
    btnTitleModeArcade: document.getElementById("btn-title-mode-arcade"),
    btnTitleModeRush: document.getElementById("btn-title-mode-rush"),
    btnTitleModePractice: document.getElementById("btn-title-mode-practice"),
    btnTitleDiffNormal: document.getElementById("btn-title-diff-normal"),
    btnTitleDiffAce: document.getElementById("btn-title-diff-ace"),
    btnInsertCoin: document.getElementById("btn-insert-coin"),
    btnPressStart: document.getElementById("btn-press-start"),
    btnToggleRank: document.getElementById("btn-toggle-rank"),
    btnAttractCrt: document.getElementById("btn-attract-crt"),
    btnAttractSound: document.getElementById("btn-attract-sound"),
    btnAttractFullscreen: document.getElementById("btn-attract-fullscreen"),

    // 기체 선택 격납고 요소
    btnBackAttract: document.getElementById("btn-back-attract"),
    btnSelectFullscreen: document.getElementById("btn-select-fullscreen"),
    selectTimer: document.getElementById("select-timer"),
    selectCredit: document.getElementById("select-credit"),
    showcaseCanvas: document.getElementById("ship-showcase-canvas"),
    showcaseShipName: document.getElementById("showcase-ship-name"),
    showcaseDemoLv: document.getElementById("showcase-demo-lv"),
    showcaseRole: document.getElementById("showcase-role"),
    showcaseHi: document.getElementById("showcase-hi"),
    showcasePilotCard: document.getElementById("showcase-pilot-card"),
    showcasePilotPortrait: document.getElementById("showcase-pilot-portrait"),
    showcasePilotName: document.getElementById("showcase-pilot-name"),
    showcasePilotQuote: document.getElementById("showcase-pilot-quote"),
    shipList: document.getElementById("ship-list"),
    shipDetail: document.getElementById("ship-detail"),
    btnModeArcade: document.getElementById("btn-mode-arcade"),
    btnModeRush: document.getElementById("btn-mode-rush"),
    btnModePractice: document.getElementById("btn-mode-practice"),
    practiceOptions: document.getElementById("practice-options"),
    btnPracStage: document.getElementById("btn-prac-stage"),
    btnPracPower: document.getElementById("btn-prac-power"),
    btnSkinDefault: document.getElementById("btn-skin-default"),
    btnSkinNight: document.getElementById("btn-skin-night"),
    btnSkinGold: document.getElementById("btn-skin-gold"),
    btnDiffNormal: document.getElementById("btn-diff-normal"),
    btnDiffAce: document.getElementById("btn-diff-ace"),
    btnStart: document.getElementById("btn-start"),

    // 일시정지 요소
    pauseStats: document.getElementById("pause-stats"),
    btnToggleBgm: document.getElementById("btn-toggle-bgm"),
    btnToggleSfx: document.getElementById("btn-toggle-sfx"),
    sliderBgmVol: document.getElementById("slider-bgm-vol"),
    sliderSfxVol: document.getElementById("slider-sfx-vol"),
    valBgmVol: document.getElementById("val-bgm-vol"),
    valSfxVol: document.getElementById("val-sfx-vol"),
    btnToggleCrt: document.getElementById("btn-toggle-crt"),
    btnToggleQuality: document.getElementById("btn-toggle-quality"),
    btnToggleAutoBomb: document.getElementById("btn-toggle-autobomb"),
    btnToggleRadio: document.getElementById("btn-toggle-radio"),
    btnToggleLayout: document.getElementById("btn-toggle-layout"),
    btnToggleTouchMode: document.getElementById("btn-toggle-touchmode"),
    btnToggleTouchSens: document.getElementById("btn-toggle-touchsens"),
    btnToggleFormation: document.getElementById("btn-toggle-formation"),
    btnToggleFullscreen: document.getElementById("btn-toggle-fullscreen"),
    btnResume: document.getElementById("btn-resume"),
    btnRestartPause: document.getElementById("btn-restart-pause"),
    btnToTitlePause: document.getElementById("btn-to-title-pause"),

    // 스테이지 클리어 요소
    clearKicker: document.getElementById("clear-kicker"),
    clearTitle: document.getElementById("clear-title"),
    clearEndingWrap: document.getElementById("clear-ending-wrap"),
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
    cabBtnQuality: document.getElementById("cab-btn-quality"),
    cabBtnAutoBomb: document.getElementById("cab-btn-autobomb"),
    cabBtnRadio: document.getElementById("cab-btn-radio"),
  };

  // ==================== 앱 상태 ====================
  // "ATTRACT" | "SELECT" | "PLAYING" | "PAUSED" | "CLEAR" | "CONTINUE" | "NAME_ENTRY" | "GAMEOVER"
  let mode = "ATTRACT";
  let credits = 0;
  let lastScore = 0;
  let selectedShipId = GAME_DATA.SHIPS[0].id;
  let selectedDiffId = loadDifficultySetting();
  let selectedGameMode = loadGameModeSetting();
  let selectedSkinId = loadSkinSetting();
  function getRecommendedPracticePower(stageIdx) {
    return stageIdx >= 4 ? 5 : stageIdx >= 3 ? 4 : stageIdx >= 1 ? 3 : 1;
  }

  let practiceStageIdx = 0;
  let practicePower = getRecommendedPracticePower(practiceStageIdx);
  let radioEnabled = loadRadioSetting();
  let autoBombEnabled = loadAutoBombSetting();
  let touchMode = loadTouchModeSetting(); // "relative" | "offset"
  let touchSens = loadTouchSensSetting(); // 1.15 | 1.35 | 1.6
  let touchLayout = loadTouchLayoutSetting(); // "deck" | "full"
  let qualityMode = loadQualitySetting(); // "high" | "lite"
  let wingFormationMode = loadFormationSetting(); // "auto" | "focus" | "wide"
  let selectTimerVal = 20;
  let selectTimerPaused = false;
  const showcaseDemo = {
    shipId: null,
    time: 0,
    fireAcc: 0,
    level: 1,
    bullets: [],
  };
  let deferredInstallPrompt = null;
  let manualFullscreenExit = false;
  let autoFullscreenAttempted = false;
  let gameHistoryPushed = false;
  let quickClearTimer = 0;
  let quickClearLastTick = 0;
  let isNewShipRecord = false;
  let unlockedShips = loadUnlockedShips();
  let unlockedMedals = loadUnlockedMedals();
  let has1ccClear = loadHas1cc();
  let radioTimer = 0;
  let toastQueue = [];
  let toastTimer = 0;
  let secretTapCount = 0;
  let newlyUnlockedShipName = "";
  let state = null;
  let leaderboard = loadLeaderboard();
  let bestScore = Math.max(loadBestScore(), leaderboard[0]?.score || 0);
  let shipBestScores = loadShipBestScores();
  let crtMode = loadCrtSetting(); // "arcade" | "crisp" | "off"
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
  let cachedExtendPieces = -1;
  let cachedChargePct = -1;

  // 입력 상태
  const keys = {};
  const drag = {
    active: false,
    pointerId: null,
    fromPad: false,
    lastX: 0,
    lastY: 0,
    dx: 0,
    dy: 0,
    targetX: null,
    targetY: null,
  };
  const queuedActions = { charge: false, bomb: false };
  const prevPadButtons = { charge: false, bomb: false, pause: false };

  // ==================== 저장소 & 포맷 유틸 ====================

  function padScore(num) {
    return String(Math.max(0, Math.floor(num || 0))).padStart(8, "0");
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
    isNewShipRecord = false;
    if (score > bestScore) {
      bestScore = score;
      isOverallNew = true;
      try {
        localStorage.setItem(BEST_KEY, String(bestScore));
      } catch (_) {}
    }
    if (shipId && score > (shipBestScores[shipId] || 0)) {
      shipBestScores[shipId] = score;
      isNewShipRecord = true;
      try {
        localStorage.setItem(SHIP_BEST_KEY, JSON.stringify(shipBestScores));
      } catch (_) {}
    }
    return isOverallNew;
  }

  function loadFormationSetting() {
    try {
      const v = localStorage.getItem(FORMATION_KEY);
      if (v === "focus" || v === "wide") return v;
      return "auto";
    } catch (_) {
      return "auto";
    }
  }

  function applyFormationUi() {
    const shortLabel =
      wingFormationMode === "focus" ? "FOC" : wingFormationMode === "wide" ? "WID" : "AUTO";
    const fullLabel =
      wingFormationMode === "focus"
        ? "FORM: FOCUS"
        : wingFormationMode === "wide"
        ? "FORM: WIDE"
        : "FORM: AUTO";
    [el.deckBtnForm, el.fullBtnForm].forEach((btn) => {
      if (!btn) return;
      btn.textContent = shortLabel;
      btn.classList.toggle("wide", wingFormationMode === "wide");
    });
    if (el.btnToggleFormation) {
      el.btnToggleFormation.textContent = fullLabel;
      el.btnToggleFormation.classList.toggle("on", wingFormationMode !== "wide");
    }
  }

  function cycleFormationMode() {
    AUDIO.unlock();
    AUDIO.playUi();
    const order = ["auto", "focus", "wide"];
    wingFormationMode = order[(order.indexOf(wingFormationMode) + 1) % order.length];
    if (state) state.wingFormationMode = wingFormationMode;
    try {
      localStorage.setItem(FORMATION_KEY, wingFormationMode);
    } catch (_) {}
    applyFormationUi();
  }

  function loadCrtSetting() {
    try {
      const val = localStorage.getItem(CRT_KEY);
      if (val === "0" || val === "off") return "off";
      if (val === "crisp") return "crisp";
      return "arcade";
    } catch (_) {
      return "arcade";
    }
  }

  function loadGameModeSetting() {
    try {
      const m = localStorage.getItem(MODE_KEY);
      if (m === "boss_rush" || m === "practice") return m;
      return "arcade";
    } catch (_) {
      return "arcade";
    }
  }

  function loadSkinSetting() {
    try {
      return localStorage.getItem(SKIN_KEY) || "default";
    } catch (_) {
      return "default";
    }
  }

  function loadRadioSetting() {
    try {
      return localStorage.getItem(RADIO_KEY) !== "0";
    } catch (_) {
      return true;
    }
  }

  function loadTouchModeSetting() {
    try {
      return localStorage.getItem(TOUCH_MODE_KEY) === "offset" ? "offset" : "relative";
    } catch (_) {
      return "relative";
    }
  }

  function loadTouchSensSetting() {
    try {
      const val = parseFloat(localStorage.getItem(TOUCH_SENS_KEY) || "1.35");
      return TOUCH_SENS_STEPS.includes(val) ? val : 1.35;
    } catch (_) {
      return 1.35;
    }
  }

  function loadTouchLayoutSetting() {
    try {
      const saved = localStorage.getItem("ironWings_touchLayout_v7");
      return saved === "deck" ? "deck" : "full";
    } catch (_) {
      return "full";
    }
  }

  function loadQualitySetting() {
    try {
      return localStorage.getItem(QUALITY_KEY) === "lite" ? "lite" : "high";
    } catch (_) {
      return "high";
    }
  }

  function applyTouchLayoutUi() {
    document.body.classList.toggle("layout-deck", touchLayout === "deck");
    document.body.classList.toggle("layout-full", touchLayout === "full");
    if (el.btnToggleLayout) {
      el.btnToggleLayout.textContent = touchLayout === "deck" ? "LAY: DECK" : "LAY: FULL";
      el.btnToggleLayout.classList.toggle("on", touchLayout === "deck");
    }
    if (el.mobileDeck) {
      el.mobileDeck.classList.toggle("hidden", !(mode === "PLAYING" && touchLayout === "deck"));
    }
    if (el.fullActionBar) {
      el.fullActionBar.classList.toggle("hidden", !(mode === "PLAYING" && touchLayout === "full"));
    }
    if (ACTIVE_RENDERER && ACTIVE_RENDERER.setDeckMode) {
      ACTIVE_RENDERER.setDeckMode(mode === "PLAYING" && touchLayout === "deck");
    }
    if (ACTIVE_RENDERER && ACTIVE_RENDERER.resize) {
      requestAnimationFrame(() => ACTIVE_RENDERER.resize());
    }
  }

  function toggleTouchLayout() {
    AUDIO.unlock();
    AUDIO.playUi();
    touchLayout = touchLayout === "deck" ? "full" : "deck";
    try { localStorage.setItem("ironWings_touchLayout_v7", touchLayout); } catch (_) {}
    applyTouchLayoutUi();
  }

  function applyQualityUi() {
    CFG.quality = qualityMode;
    CFG.activeMaxParticles = qualityMode === "lite" ? 80 : CFG.maxParticles || 150;
    if (ACTIVE_RENDERER && ACTIVE_RENDERER.setQuality) {
      ACTIVE_RENDERER.setQuality(qualityMode);
    }
    if (el.btnToggleQuality) {
      el.btnToggleQuality.textContent = qualityMode === "lite" ? "QUAL: LITE" : "QUAL: HIGH";
      el.btnToggleQuality.classList.toggle("on", qualityMode === "high");
    }
    if (el.cabBtnQuality) {
      el.cabBtnQuality.classList.toggle("on", qualityMode === "high");
      const st = el.cabBtnQuality.querySelector(".dip-state");
      if (st) st.textContent = qualityMode === "lite" ? "LITE" : "HIGH";
    }
  }

  function toggleQuality() {
    AUDIO.unlock();
    AUDIO.playUi();
    qualityMode = qualityMode === "high" ? "lite" : "high";
    try { localStorage.setItem(QUALITY_KEY, qualityMode); } catch (_) {}
    applyQualityUi();
  }

  function triggerShutter() {
    if (!el.arcadeShutter) return;
    el.arcadeShutter.classList.remove("active");
    void el.arcadeShutter.offsetWidth;
    el.arcadeShutter.classList.add("active");
  }

  function applyTouchUi() {
    if (el.btnToggleTouchMode) {
      el.btnToggleTouchMode.textContent = touchMode === "offset" ? "TOUCH: OFFSET" : "TOUCH: DRAG";
      el.btnToggleTouchMode.classList.toggle("on", true);
    }
    if (el.btnToggleTouchSens) {
      el.btnToggleTouchSens.textContent = `SENS: ${touchSens.toFixed(2).replace(/0$/, "")}x`;
      el.btnToggleTouchSens.classList.toggle("on", touchMode === "relative");
    }
  }

  function toggleTouchMode() {
    AUDIO.unlock();
    AUDIO.playUi();
    touchMode = touchMode === "relative" ? "offset" : "relative";
    try { localStorage.setItem(TOUCH_MODE_KEY, touchMode); } catch (_) {}
    applyTouchUi();
  }

  function cycleTouchSens() {
    AUDIO.unlock();
    AUDIO.playUi();
    const idx = TOUCH_SENS_STEPS.indexOf(touchSens);
    touchSens = TOUCH_SENS_STEPS[(idx + 1) % TOUCH_SENS_STEPS.length];
    try { localStorage.setItem(TOUCH_SENS_KEY, String(touchSens)); } catch (_) {}
    applyTouchUi();
  }

  function loadUnlockedMedals() {
    try {
      const raw = localStorage.getItem(MEDALS_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function saveUnlockedMedals() {
    try {
      localStorage.setItem(MEDALS_KEY, JSON.stringify(unlockedMedals));
    } catch (_) {}
  }

  function loadHas1cc() {
    try {
      return localStorage.getItem(ONECC_KEY) === "1";
    } catch (_) {
      return false;
    }
  }

  function getUnlockedMedalCount() {
    return Object.keys(unlockedMedals).filter((k) => unlockedMedals[k]).length;
  }

  function isSkinUnlocked(skinDef) {
    if (!skinDef || skinDef.id === "default") return true;
    if (skinDef.unlockOn1cc && has1ccClear) return true;
    return getUnlockedMedalCount() >= (skinDef.unlockMedals || 0);
  }

  function unlockAchievement(id) {
    if (unlockedMedals[id]) return false;
    const def = (GAME_DATA.ACHIEVEMENTS || []).find((a) => a.id === id);
    if (!def) return false;
    unlockedMedals[id] = true;
    saveUnlockedMedals();
    toastQueue.push(def);
    return true;
  }

  function checkAchievements(st, isClear = false) {
    if (!st || st.gameMode === "practice") return;
    if ((st.bossKilledCount || 0) >= 1) unlockAchievement("first_boss");
    if ((st.totalHyperUsed || 0) >= 1) unlockAchievement("hyper_master");
    if ((st.maxHyperKills || 0) >= 15) unlockAchievement("hyper_reaper");
    if ((st.grazeCount || 0) >= 50) unlockAchievement("steel_nerves");
    if ((st.maxMedalChain || 0) >= 10) unlockAchievement("golden_chain");
    if ((st.partsDestroyed || 0) >= 4) unlockAchievement("part_breaker");

    if (isClear) {
      if (st.stageDef.number >= 3) unlockAchievement("stage3_clear");
      if (st.stageDef.number >= 4) unlockAchievement("arctic_hunter");
      const isFinalStage = st.stageIndex >= GAME_DATA.STAGES.length - 1;
      if (isFinalStage) {
        if (st.gameMode === "boss_rush") {
          unlockAchievement("boss_slayer");
        } else {
          unlockAchievement("eclipse_clear");
          if (st.continues === 0) {
            has1ccClear = true;
            try { localStorage.setItem(ONECC_KEY, "1"); } catch (_) {}
            unlockAchievement("one_cc");
          }
          if (st.difficultyId === "ace") {
            unlockAchievement("ace_clear");
          }
        }
      }
    }
  }

  function renderMedalsModal() {
    if (!el.medalsGrid) return;
    const list = GAME_DATA.ACHIEVEMENTS || [];
    const cnt = getUnlockedMedalCount();
    if (el.medalsProgress) el.medalsProgress.textContent = `${cnt}/${list.length}`;
    el.medalsGrid.innerHTML = list
      .map((m) => {
        const ok = !!unlockedMedals[m.id];
        return `
          <div class="medal-item ${ok ? "unlocked" : "locked"}">
            <span class="medal-ico">${ok ? m.icon : "🔒"}</span>
            <div>
              <div class="medal-name">${m.title}</div>
              <div class="medal-desc">${m.desc}</div>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function applyRadioUi() {
    if (el.btnToggleRadio) {
      el.btnToggleRadio.textContent = radioEnabled ? "RADIO ON" : "RADIO OFF";
      el.btnToggleRadio.classList.toggle("on", radioEnabled);
    }
    if (el.cabBtnRadio) {
      el.cabBtnRadio.classList.toggle("on", radioEnabled);
      const st = el.cabBtnRadio.querySelector(".dip-state");
      if (st) st.textContent = radioEnabled ? "ON" : "OFF";
    }
    if (!radioEnabled && el.radioBanner) {
      el.radioBanner.classList.add("hidden");
      radioTimer = 0;
    }
  }

  function toggleRadio() {
    AUDIO.unlock();
    AUDIO.playUi();
    radioEnabled = !radioEnabled;
    try { localStorage.setItem(RADIO_KEY, radioEnabled ? "1" : "0"); } catch (_) {}
    applyRadioUi();
  }

  function updateSkinUi() {
    const skins = GAME_DATA.SHIP_SKINS || [];
    const curDef = skins.find((s) => s.id === selectedSkinId);
    if (!curDef || !isSkinUnlocked(curDef)) selectedSkinId = "default";

    [
      [el.btnSkinDefault, "default"],
      [el.btnSkinNight, "night_ops"],
      [el.btnSkinGold, "royal_gold"],
    ].forEach(([btn, sid]) => {
      if (!btn) return;
      const def = skins.find((s) => s.id === sid);
      const ok = isSkinUnlocked(def);
      btn.classList.toggle("selected", selectedSkinId === sid);
      btn.classList.toggle("locked-skin", !ok);
      btn.title = def ? def.desc : "";
      btn.textContent = ok ? (def ? def.badge : sid) : "🔒";
    });
  }

  function updatePracticeUi() {
    if (el.practiceOptions) {
      el.practiceOptions.classList.toggle("hidden", selectedGameMode !== "practice");
    }
    if (el.btnPracStage) {
      el.btnPracStage.textContent = `ST.${practiceStageIdx + 1}`;
    }
    if (el.btnPracPower) {
      el.btnPracPower.textContent = practicePower >= CFG.maxPowerLevel ? "PWR MAX" : `PWR LV.${practicePower}`;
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
    [
      [el.btnModeArcade, "arcade"],
      [el.btnModeRush, "boss_rush"],
      [el.btnModePractice, "practice"],
      [el.btnTitleModeArcade, "arcade"],
      [el.btnTitleModeRush, "boss_rush"],
      [el.btnTitleModePractice, "practice"],
    ].forEach(([btn, gm]) => {
      if (btn) btn.classList.toggle("selected", selectedGameMode === gm);
    });
    updatePracticeUi();
    if (el.btnStart) {
      el.btnStart.innerHTML =
        selectedGameMode === "practice"
          ? `SCRAMBLE! <span>연습 출격 (FREE)</span>`
          : `SCRAMBLE! <span>출격하기 (1 CREDIT)</span>`;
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
        el.attractPrompt.textContent = "INSERT COIN / TOUCH TO START";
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
    const isOn = crtMode !== "off";
    const isCrisp = crtMode === "crisp";
    const label = crtMode === "arcade" ? "CRT: ARC" : crtMode === "crisp" ? "CRT: CRISP" : "CRT OFF";
    const shortLabel = crtMode === "arcade" ? "ARCADE" : crtMode === "crisp" ? "CRISP" : "OFF";
    if (el.crtOverlay) {
      el.crtOverlay.classList.toggle("hidden", !isOn);
      el.crtOverlay.classList.toggle("crt-crisp", isCrisp);
    }
    if (el.btnToggleCrt) {
      el.btnToggleCrt.textContent = label;
      el.btnToggleCrt.classList.toggle("on", isOn);
    }
    if (el.btnAttractCrt) {
      el.btnAttractCrt.textContent = label;
      el.btnAttractCrt.classList.toggle("active", isOn);
    }
    if (el.cabBtnCrt) {
      el.cabBtnCrt.classList.toggle("on", isOn);
      const st = el.cabBtnCrt.querySelector(".dip-state");
      if (st) st.textContent = shortLabel;
    }
  }

  // ==================== 모바일 몰입형 전체화면 컨트롤러 ====================

  function isMobileDevice() {
    return (
      !!window.matchMedia?.("(pointer: coarse)").matches ||
      "ontouchstart" in window ||
      (navigator.maxTouchPoints || 0) > 0 ||
      window.innerWidth <= 819
    );
  }

  function isFullscreen() {
    return !!(document.fullscreenElement || document.webkitFullscreenElement);
  }

  function supportsFullscreen() {
    const root = document.documentElement;
    return !!(
      root &&
      (typeof root.requestFullscreen === "function" ||
        typeof root.webkitRequestFullscreen === "function")
    );
  }

  function lockPortraitOrientation() {
    try {
      if (screen.orientation && typeof screen.orientation.lock === "function") {
        const res = screen.orientation.lock("portrait");
        if (res && typeof res.catch === "function") {
          res.catch(() => {});
        }
      }
    } catch (_) {}
  }

  function updateFullscreenUi() {
    const active = isFullscreen();
    if (el.btnToggleFullscreen) {
      el.btnToggleFullscreen.textContent = active ? "FULLSCREEN ON" : "FULLSCREEN OFF";
      el.btnToggleFullscreen.classList.toggle("on", active);
    }
    if (el.btnAttractFullscreen) {
      el.btnAttractFullscreen.textContent = active ? "FULL ON" : "FULLSCREEN";
      el.btnAttractFullscreen.classList.toggle("active", active);
    }
    if (el.btnSelectFullscreen) {
      el.btnSelectFullscreen.textContent = active ? "EXIT" : "FULL";
      el.btnSelectFullscreen.classList.toggle("active", active);
    }
  }

  function enterImmersiveFullscreen({ force = false } = {}) {
    if (isFullscreen() || !supportsFullscreen()) return Promise.resolve(false);
    if (!force && (!isMobileDevice() || manualFullscreenExit)) return Promise.resolve(false);

    const root = document.documentElement;
    try {
      let req = null;
      if (typeof root.requestFullscreen === "function") {
        try {
          req = root.requestFullscreen({ navigationUI: "hide" });
        } catch (_) {
          req = root.requestFullscreen();
        }
      } else if (typeof root.webkitRequestFullscreen === "function") {
        req = root.webkitRequestFullscreen();
      }

      if (req && typeof req.then === "function") {
        return req
          .then(() => {
            lockPortraitOrientation();
            updateFullscreenUi();
            return true;
          })
          .catch(() => {
            updateFullscreenUi();
            return false;
          });
      }

      lockPortraitOrientation();
      updateFullscreenUi();
      return Promise.resolve(true);
    } catch (_) {
      updateFullscreenUi();
      return Promise.resolve(false);
    }
  }

  function exitFullscreen() {
    manualFullscreenExit = true;
    if (!isFullscreen()) {
      updateFullscreenUi();
      return Promise.resolve(false);
    }
    try {
      const req =
        typeof document.exitFullscreen === "function"
          ? document.exitFullscreen()
          : typeof document.webkitExitFullscreen === "function"
          ? document.webkitExitFullscreen()
          : null;
      if (req && typeof req.then === "function") {
        return req
          .then(() => {
            updateFullscreenUi();
            return true;
          })
          .catch(() => {
            updateFullscreenUi();
            return false;
          });
      }
      updateFullscreenUi();
      return Promise.resolve(true);
    } catch (_) {
      updateFullscreenUi();
      return Promise.resolve(false);
    }
  }

  function toggleFullscreen() {
    AUDIO.unlock();
    AUDIO.playUi();
    if (!supportsFullscreen()) return;
    if (isFullscreen()) {
      exitFullscreen();
    } else {
      manualFullscreenExit = false;
      enterImmersiveFullscreen({ force: true });
    }
  }

  function tryAutoImmersiveFullscreen() {
    if (!isMobileDevice() || manualFullscreenExit || autoFullscreenAttempted || isFullscreen()) {
      return;
    }
    autoFullscreenAttempted = true;
    enterImmersiveFullscreen();
  }

  function pushGameHistoryState() {
    if (gameHistoryPushed) return;
    try {
      history.pushState({ ironWingsPlaying: true }, "");
      gameHistoryPushed = true;
    } catch (_) {}
  }

  function toggleCrt() {
    AUDIO.unlock();
    AUDIO.playUi();
    crtMode = crtMode === "arcade" ? "crisp" : crtMode === "crisp" ? "off" : "arcade";
    try {
      localStorage.setItem(CRT_KEY, crtMode);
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
    const bgmVolPct = Math.round((AUDIO.getBgmVolume ? AUDIO.getBgmVolume() : 1) * 100);
    const sfxVolPct = Math.round((AUDIO.getSfxVolume ? AUDIO.getSfxVolume() : 1) * 100);
    if (el.sliderBgmVol) el.sliderBgmVol.value = String(bgmVolPct);
    if (el.valBgmVol) el.valBgmVol.textContent = bgmOn ? `${bgmVolPct}%` : "OFF";
    if (el.sliderSfxVol) el.sliderSfxVol.value = String(sfxVolPct);
    if (el.valSfxVol) el.valSfxVol.textContent = sfxOn ? `${sfxVolPct}%` : "OFF";
  }

  function updateDifficultyUi() {
    [el.btnDiffNormal, el.btnTitleDiffNormal].forEach((b) => {
      if (b) b.classList.toggle("selected", selectedDiffId === "normal");
    });
    [el.btnDiffAce, el.btnTitleDiffAce].forEach((b) => {
      if (b) b.classList.toggle("selected", selectedDiffId === "ace");
    });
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

  function buildBlockGaugeHtml(pct, cls) {
    const blocks = Math.max(1, Math.min(7, Math.round((pct / 100) * 7)));
    let html = '<div class="block-gauge">';
    for (let i = 0; i < 7; i++) {
      html += `<span class="bg-pip${i < blocks ? " on " + cls : ""}"></span>`;
    }
    html += "</div>";
    return html;
  }

  function resetShowcaseDemo(shipId) {
    showcaseDemo.shipId = shipId;
    showcaseDemo.time = 0;
    showcaseDemo.fireAcc = 0;
    showcaseDemo.level = 1;
    showcaseDemo.bullets = [];
  }

  function resetSelectTimer(pauseIt = true) {
    selectTimerVal = 20;
    if (pauseIt) selectTimerPaused = true;
    if (el.selectTimer) el.selectTimer.textContent = String(Math.ceil(selectTimerVal)).padStart(2, "0");
  }

  // v6.0 아케이드 컷인 상태
  let cutinTimer = 0;

  function resolvePortraitSrc(portraitKey, shipId) {
    if (!portraitKey || portraitKey === "hq") {
      return (GAME_DATA.PORTRAITS && GAME_DATA.PORTRAITS.hq) || "assets/portraits/comms_hq.jpg";
    }
    if (portraitKey === "player") {
      const ship = GAME_DATA.SHIPS.find((s) => s.id === (shipId || selectedShipId)) || GAME_DATA.SHIPS[0];
      return (ship && ship.pilot && ship.pilot.portrait) || "assets/portraits/pilot_falcon.jpg";
    }
    if (GAME_DATA.PORTRAITS && GAME_DATA.PORTRAITS[portraitKey]) {
      return GAME_DATA.PORTRAITS[portraitKey];
    }
    return portraitKey;
  }

  function triggerArcadeCutin(cfg) {
    if (!cfg || !el.arcadeCutin) return;
    if (el.cutinPortrait && cfg.portrait) {
      el.cutinPortrait.src = cfg.portrait;
    }
    if (el.cutinKicker) el.cutinKicker.textContent = cfg.kicker || "SPECIAL";
    if (el.cutinTitle) el.cutinTitle.textContent = cfg.title || "";
    if (el.cutinQuote) el.cutinQuote.textContent = cfg.quote ? `"${cfg.quote}"` : "";
    el.arcadeCutin.classList.remove("hidden", "cutin-bomb", "cutin-hyper", "cutin-boss");
    // 애니메이션 재트리거
    void el.arcadeCutin.offsetWidth;
    if (cfg.type === "hyper") el.arcadeCutin.classList.add("cutin-hyper");
    else if (cfg.type === "boss") el.arcadeCutin.classList.add("cutin-boss");
    else el.arcadeCutin.classList.add("cutin-bomb");
    cutinTimer = cfg.duration || 1.05;
  }

  function clearArcadeCutin() {
    cutinTimer = 0;
    if (el.arcadeCutin) {
      el.arcadeCutin.classList.add("hidden");
    }
  }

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
      ACTIVE_RENDERER.drawShipPreview(preview, ship.id, { size: 28, skinId: selectedSkinId });
      previewCanvases[ship.id] = preview;

      const nameEl = document.createElement("div");
      nameEl.className = "ship-name";
      nameEl.textContent = unlocked ? ship.name : "???";

      const hiEl = document.createElement("div");
      hiEl.className = "ship-hi";
      const sBest = shipBestScores[ship.id] || 0;
      hiEl.textContent = unlocked ? `HI ${sBest.toLocaleString()}` : "LOCKED";

      btn.appendChild(preview);
      btn.appendChild(nameEl);
      btn.appendChild(hiEl);

      btn.addEventListener("click", () => {
        AUDIO.unlock();
        resetSelectTimer(true);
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
              <div class="detail-weapons-compact">
                <div><strong>SECRET</strong> ${ship.unlockHint || "올클리어 시 해금됩니다."}</div>
              </div>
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
    const bombStat =
      (cur.specs && cur.specs.bomb) ||
      (cur.id === "fortress" ? 95 : cur.id === "valkyrie" ? 92 : cur.id === "falcon" ? 82 : 76);

    if (showcaseDemo.shipId !== cur.id) {
      resetShowcaseDemo(cur.id);
    }
    if (el.showcaseShipName) el.showcaseShipName.textContent = cur.name.toUpperCase();
    if (el.showcaseRole) el.showcaseRole.textContent = cur.role;
    if (el.showcaseHi) el.showcaseHi.textContent = `HI ${curBest.toLocaleString()}`;
    if (el.showcasePilotCard && cur.pilot) {
      const curUnlocked = isShipUnlocked(cur);
      el.showcasePilotCard.classList.toggle("locked", !curUnlocked);
      if (el.showcasePilotPortrait) el.showcasePilotPortrait.src = cur.pilot.portrait;
      if (el.showcasePilotName) {
        el.showcasePilotName.textContent = curUnlocked ? `${cur.pilot.callsign} · ${cur.pilot.name}` : "CLASSIFIED PILOT";
      }
      if (el.showcasePilotQuote) {
        el.showcasePilotQuote.textContent = curUnlocked ? `"${cur.pilot.selectQuote}"` : "???";
      }
    }

    el.shipDetail.innerHTML = `
      <div class="block-stats-grid">
        <div class="block-stat-row">
          <span class="block-stat-label">FIRE</span>
          ${buildBlockGaugeHtml(cur.specs.power, "fire")}
        </div>
        <div class="block-stat-row">
          <span class="block-stat-label">SPEED</span>
          ${buildBlockGaugeHtml(cur.specs.speed, "speed")}
        </div>
        <div class="block-stat-row">
          <span class="block-stat-label">ARMOR</span>
          ${buildBlockGaugeHtml(cur.specs.armor, "armor")}
        </div>
        <div class="block-stat-row">
          <span class="block-stat-label">BOMB</span>
          ${buildBlockGaugeHtml(bombStat, "bomb")}
        </div>
      </div>
      <div class="detail-weapons-compact">
        <div><strong>MAIN</strong> ${cur.weaponText}</div>
        ${cur.abilityText ? `<div><strong class="ability-tag">ABILITY</strong> ${cur.abilityText}</div>` : ""}
        <div><strong>CHG / BOMB</strong> ${cur.chargeText} · ${cur.bombText}</div>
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

  function calcOverallRank(st, isAllClear = false) {
    let pts = 0;
    if (isAllClear) pts += 40;
    if (st.continues === 0) pts += 25;
    if (st.score >= 250000) pts += 35;
    else if (st.score >= 120000) pts += 25;
    else if (st.score >= 50000) pts += 15;
    if ((st.maxHitCombo || 0) >= 50) pts += 15;
    else if ((st.maxHitCombo || 0) >= 20) pts += 8;
    if (st.difficultyId === "ace") pts += 10;
    if (pts >= 85) return "S";
    if (pts >= 58) return "A";
    if (pts >= 32) return "B";
    return "C";
  }

  function buildStatsHtml(st, opts = {}) {
    const { showRank = false, isAllClear = false } = opts;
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
    const rank = calcOverallRank(st, isAllClear);
    const shipBestBadge = isNewShipRecord
      ? `<span class="ship-record-pill">NEW SHIP BEST!</span>`
      : "";
    const rankRow = showRank
      ? `<div class="rank-summary-row"><span>종합 랭크 ${shipBestBadge}</span><strong class="rank-letter rank-${rank}">${rank}</strong></div>`
      : "";
    return `
      ${rankRow}
      <div class="stat-line"><span>도달 구역</span><strong>${modeTag}ST.${st.stageDef.number}${loopText} · ${diffLabel}${autoTag}</strong></div>
      <div class="stat-line"><span>최종 점수</span><strong>${padScore(st.score)}${contText}</strong></div>
      ${rushLine}
      <div class="stat-line"><span>총 격추 / 그레이즈</span><strong>${st.kills}기 · GRZ ${st.grazeCount || 0}</strong></div>
      <div class="stat-line"><span>최대 히트 콤보</span><strong>${st.maxHitCombo || 0} HIT</strong></div>
      <div class="stat-line"><span>MAX 금괴 / 수집</span><strong>${st.maxMedals || 0} / ${st.medalsCollected}개${chainStr}</strong></div>
    `;
  }

  function buildQuickClearLinesHtml(st, progress = 1) {
    const b = st.stageBonus || {
      clearBonus: st.stageDef.number * 5000,
      medalBonus: 0,
      noMissBonus: 0,
      noBombBonus: 0,
      speedKillBonus: 0,
      totalBonus: 0,
    };
    const p = Math.max(0, Math.min(1, progress));
    const cVal = Math.round(b.clearBonus * Math.min(1, p * 2.4));
    const mVal = Math.round(b.medalBonus * Math.max(0, Math.min(1, (p - 0.18) * 2.4)));
    const spTarget = (b.noMissBonus || 0) + (b.noBombBonus || 0) + (b.speedKillBonus || 0);
    const spVal = Math.round(spTarget * Math.max(0, Math.min(1, (p - 0.36) * 2.4)));
    const tVal = Math.round(b.totalBonus * p);
    const tags = [];
    if (b.noMissBonus > 0) tags.push("NO MISS");
    if (b.noBombBonus > 0) tags.push("NO BOMB");
    if (b.speedKillBonus > 0) tags.push("SPEED");
    const spLabel = tags.length > 0 ? tags.join(" · ") : "SPECIAL";

    return `
      <div class="qc-row"><span>CLEAR BONUS</span><strong>+${cVal.toLocaleString()}</strong></div>
      <div class="qc-row"><span>MEDAL (${st.stageMaxMedals || 0} MAX)</span><strong>+${mVal.toLocaleString()}</strong></div>
      <div class="qc-row"><span>${spLabel}</span><strong>+${spVal.toLocaleString()}</strong></div>
      <div class="qc-row total"><span>STAGE TOTAL</span><strong>+${tVal.toLocaleString()}</strong></div>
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
    const prevMode = mode;
    mode = nextMode;
    if (nextMode !== "PLAYING") clearArcadeCutin();

    if (
      (prevMode === "ATTRACT" && nextMode === "SELECT") ||
      (prevMode === "SELECT" && nextMode === "PLAYING") ||
      (prevMode === "SELECT" && nextMode === "ATTRACT") ||
      (prevMode === "PLAYING" && nextMode === "ATTRACT")
    ) {
      triggerShutter();
    }

    el.screenAttract.classList.toggle("hidden", mode !== "ATTRACT");
    el.screenSelect.classList.toggle("hidden", mode !== "SELECT");
    el.screenPause.classList.toggle("hidden", mode !== "PAUSED");
    el.screenClear.classList.toggle("hidden", mode !== "CLEAR");
    el.screenContinue.classList.toggle("hidden", mode !== "CONTINUE");
    el.screenNameEntry.classList.toggle("hidden", mode !== "NAME_ENTRY");
    el.screenOver.classList.toggle("hidden", mode !== "GAMEOVER");
    if (el.quickClearOverlay) {
      el.quickClearOverlay.classList.toggle("hidden", mode !== "QUICK_CLEAR");
    }
    if (el.screenMedals) el.screenMedals.classList.add("hidden");

    const showHud = mode !== "ATTRACT" && mode !== "SELECT";
    el.hud.classList.toggle("hidden", !showHud);
    document.body.classList.toggle("mode-playing", mode === "PLAYING");
    applyTouchLayoutUi();

    if (mode !== "PLAYING") {
      drag.active = false;
      drag.pointerId = null;
      drag.targetX = null;
      drag.targetY = null;
    }

    syncCreditsUi();

    if (mode === "ATTRACT") {
      if (AUDIO.playBgm) AUDIO.playBgm("title");
      el.bossBarWrap.classList.add("hidden");
      el.bossWarning.classList.add("hidden");
      if (el.attract1up) el.attract1up.textContent = padScore(lastScore);
      if (el.attractHi) el.attractHi.textContent = padScore(bestScore);
      updateGameModeUi();
      updateDifficultyUi();
      renderRankingTable();
      setAttractView(lastHighlightRank >= 0 ? "ranking" : "hero");
    } else if (mode === "SELECT") {
      el.bossBarWrap.classList.add("hidden");
      el.bossWarning.classList.add("hidden");
      selectTimerVal = 20;
      selectTimerPaused = false;
      if (el.selectTimer) el.selectTimer.textContent = "20";
      resetShowcaseDemo(selectedShipId);
      updateSkinUi();
      renderShipSelector();
      updateGameModeUi();
      updateDifficultyUi();
      if (AUDIO.playBgm) AUDIO.playBgm("title");
    } else if (mode === "PAUSED" && state) {
      if (AUDIO.pauseBgm) AUDIO.pauseBgm();
      el.pauseStats.innerHTML = buildStatsHtml(state);
      updateAudioUi();
      applyCrtSetting();
      applyQualityUi();
      applyAutoBombUi();
      applyRadioUi();
      applyTouchUi();
      applyTouchLayoutUi();
      applyFormationUi();
      updateFullscreenUi();
    } else if (mode === "QUICK_CLEAR" && state) {
      if (state.gameMode !== "practice") {
        lastScore = state.score;
        saveBestScore(state.score, state.shipId);
      }
      checkAchievements(state, true);
      quickClearTimer = 0;
      quickClearLastTick = 0;
      if (el.qcTitle) {
        el.qcTitle.textContent =
          state.gameMode === "boss_rush"
            ? `BOSS ${state.stageDef.number} DOWN!`
            : `STAGE ${state.stageDef.number} CLEAR`;
      }
      if (el.qcLines) {
        el.qcLines.innerHTML = buildQuickClearLinesHtml(state, 0);
      }
      el.bossBarWrap.classList.add("hidden");
      el.bossWarning.classList.add("hidden");
    } else if (mode === "CLEAR" && state) {
      const isPractice = state.gameMode === "practice";
      if (!isPractice) {
        lastScore = state.score;
        saveBestScore(state.score, state.shipId);
      }
      checkAchievements(state, true);
      tallyTimer = 0;
      tallyLastTick = 0;
      const isFinalStage = state.stageIndex >= GAME_DATA.STAGES.length - 1;
      const isRush = state.gameMode === "boss_rush";
      const isTrueClear = !isPractice && !isRush && isFinalStage && (state.continues === 0 || state.difficultyId === "ace");
      newlyUnlockedShipName = "";
      if (isFinalStage && !isPractice) {
        if (unlockShip("valkyrie")) {
          newlyUnlockedShipName = "발키리-X";
          if (AUDIO.playExtend) AUDIO.playExtend();
        }
      }
      if (el.clearKicker) {
        el.clearKicker.textContent = isPractice
          ? "PRACTICE COMPLETE"
          : isRush
          ? isFinalStage
            ? "BOSS RUSH CONQUERED"
            : "BOSS DESTROYED"
          : isTrueClear
          ? "★ TRUE ENDING · OPERATION ECLIPSE ★"
          : isFinalStage
          ? "ALL STAGE CLEAR"
          : "MISSION ACCOMPLISHED";
      }
      if (el.clearTitle) {
        el.clearTitle.textContent = isPractice
          ? `STAGE ${state.stageDef.number} CLEAR`
          : isRush
          ? isFinalStage
            ? "BOSS RUSH CLEAR!"
            : `BOSS ${state.stageDef.number} DOWN!`
          : isFinalStage
          ? "ALL CLEAR!"
          : `STAGE ${state.stageDef.number} CLEAR`;
      }
      if (el.btnNextLoop) {
        el.btnNextLoop.textContent = isPractice
          ? `RETRY PRACTICE · STAGE ${state.stageDef.number}`
          : isRush
          ? isFinalStage
            ? `BOSS RUSH LOOP ${state.loop + 2}`
            : `NEXT BOSS · STAGE ${state.stageDef.number + 1}`
          : isFinalStage
          ? `LOOP ${state.loop + 2} · 에이스 루프 출격`
          : `NEXT MISSION · STAGE ${state.stageDef.number + 1}`;
      }
      el.clearStats.innerHTML =
        isFinalStage && !isPractice
          ? buildStatsHtml(state, { showRank: true, isAllClear: true }) + buildClearBonusHtml(state, 0)
          : buildClearBonusHtml(state, 0);
      if (el.clearEndingWrap) {
        el.clearEndingWrap.classList.toggle("hidden", !(isFinalStage && !isPractice));
      }
      el.bossBarWrap.classList.add("hidden");
      el.bossWarning.classList.add("hidden");
      clearArcadeCutin();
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
      el.overStats.innerHTML = buildStatsHtml(state, { showRank: true, isAllClear: false });
      el.bossBarWrap.classList.add("hidden");
      el.bossWarning.classList.add("hidden");
    }
  }

  function finishRunAfterContinue() {
    if (!state) return setMode("ATTRACT");
    if (state.gameMode === "practice") {
      isNewOverallRecord = false;
      setMode("GAMEOVER");
      return;
    }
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
    const isPractice = selectedGameMode === "practice" && !carry;
    const effectiveStageIdx = isPractice ? practiceStageIdx : stageIndex;
    if (consumeCredit && !isPractice) {
      if (credits <= 0) {
        insertCoin();
      }
      credits = Math.max(0, credits - 1);
      syncCreditsUi();
    }
    if (AUDIO.playSortie) AUDIO.playSortie();
    else if (AUDIO.playConfirm) AUDIO.playConfirm();
    else AUDIO.playUi();

    drag.active = false;
    drag.dx = 0;
    drag.dy = 0;
    queuedActions.charge = false;
    queuedActions.bomb = false;
    cachedLives = -1;
    cachedBombs = -1;
    cachedExtendPieces = -1;
    cachedChargePct = -1;

    state = COMBAT.createState(selectedShipId, effectiveStageIdx, loop, carry, selectedDiffId, {
      gameMode: selectedGameMode,
      autoBomb: autoBombEnabled,
      skinId: selectedSkinId,
      wingFormationMode,
      startPower: isPractice ? practicePower : undefined,
      startLives: isPractice ? 5 : undefined,
    });
    setMode("PLAYING");
    pushGameHistoryState();
    applyFormationUi();
    if (AUDIO.playBgm) AUDIO.playBgm(state.stageDef.bgm || "stage1");
    syncHud();
  }

  function buildCarryState(st) {
    return {
      gameMode: st.gameMode,
      skinId: st.skinId,
      autoBombEnabled: st.autoBombEnabled,
      wingFormationMode: st.wingFormationMode || wingFormationMode,
      lives: st.player.lives,
      bombs: st.player.bombs,
      power: st.player.power,
      charge: st.player.charge,
      score: st.score,
      nextExtendIdx: st.nextExtendIdx || 0,
      continues: st.continues || 0,
      kills: st.kills,
      medalsCollected: st.medalsCollected,
      maxMedals: st.maxMedals,
      maxMedalChain: st.maxMedalChain,
      maxHitCombo: st.maxHitCombo || 0,
      extendPieces: st.extendPieces || 0,
      grazeCount: st.grazeCount || 0,
      rushTotalTime: st.rushTotalTime || 0,
      totalHyperUsed: st.totalHyperUsed || 0,
      maxHyperKills: st.maxHyperKills || 0,
      partsDestroyed: st.partsDestroyed || 0,
      bossKilledCount: st.bossKilledCount || 0,
    };
  }

  function proceedToNextStage() {
    if (!state) return startNewGame(0, 0, null, false);
    if (state.gameMode === "practice") {
      startNewGame(practiceStageIdx, 0, null, false);
      return;
    }
    const carry = buildCarryState(state);
    const hasNextStage = state.stageIndex + 1 < GAME_DATA.STAGES.length;
    if (hasNextStage) {
      startNewGame(state.stageIndex + 1, state.loop, carry, false);
    } else {
      startNewGame(0, state.loop + 1, carry, false);
    }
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
    const rushPrefix =
      state.gameMode === "boss_rush" ? "RUSH " : state.gameMode === "practice" ? "PRAC " : "";
    const stageNumStr = `${state.loop + 1}-${state.stageDef.number}`;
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
      el.hudLives.innerHTML = p.lives > 0 ? LIFE_SVG.repeat(Math.min(p.lives, 5)) : "—";
    }

    // 폭탄 SVG 아이콘 (좌하단 스트라이커즈 스타일 1아이콘 + 개수 표기) + 모바일 덱 폭탄 수 배지
    if (p.bombs !== cachedBombs) {
      cachedBombs = p.bombs;
      el.hudBombs.innerHTML = p.bombs > 0 ? BOMB_SVG : "—";
      if (el.psikyoBombNum) el.psikyoBombNum.textContent = String(Math.max(0, p.bombs));
      if (el.deckBombCount) el.deckBombCount.textContent = String(Math.max(0, p.bombs));
      if (el.fullBombCount) el.fullBombCount.textContent = String(Math.max(0, p.bombs));
    }

    // 1UP 조각 표시
    const pieces = state.extendPieces || 0;
    if (pieces !== cachedExtendPieces) {
      cachedExtendPieces = pieces;
      if (el.hudExtendPieces) {
        el.hudExtendPieces.textContent = `1UP ${pieces}/3`;
        el.hudExtendPieces.classList.toggle("hidden", pieces <= 0);
      }
    }

    // 주무기 파워 (스트라이커즈 스타일 LV.1 / LV.2 / LV.3 / MAX)
    const isMax = p.power >= CFG.maxPowerLevel;
    el.hudPower.textContent = isMax ? `LV.${CFG.maxPowerLevel} MAX` : `LV.${p.power}`;
    el.hudPower.classList.toggle("max", isMax);

    // 상단 통합 차지 / 하이퍼 게이지 바 (0~100% 시안/골드 -> 100~200% 무지개/마젠타 점멸)
    const pct = Math.floor((p.charge / CFG.chargeMax) * 100);
    const isHyperActive = p.hyperTimer > 0;
    const isHyperReady = pct >= 200;

    if (isHyperActive) {
      const hRatio = Math.max(0, Math.min(100, (p.hyperTimer / (CFG.hyperDuration || 6.5)) * 100));
      if (el.chargeBarFill) el.chargeBarFill.style.width = "100%";
      if (el.chargeBarOver) el.chargeBarOver.style.width = `${hRatio.toFixed(1)}%`;
      if (el.chargeText) el.chargeText.textContent = `HYP ${p.hyperTimer.toFixed(1)}`;
      if (el.chargeBarWrap) {
        el.chargeBarWrap.classList.add("ready", "hyper");
      }
      cachedChargePct = -1;
    } else if (pct !== cachedChargePct) {
      cachedChargePct = pct;
      const baseW = Math.min(100, Math.max(0, pct));
      const overW = pct > 100 ? Math.min(100, pct - 100) : 0;
      if (el.chargeBarFill) el.chargeBarFill.style.width = `${baseW}%`;
      if (el.chargeBarOver) el.chargeBarOver.style.width = `${overW}%`;
      if (el.chargeText) {
        el.chargeText.textContent = isHyperReady ? "HYPER" : pct >= 100 ? "READY" : `${pct}%`;
      }
      if (el.chargeBarWrap) {
        el.chargeBarWrap.classList.toggle("ready", pct >= 100);
        el.chargeBarWrap.classList.toggle("hyper", isHyperReady);
      }
    }

    // 모바일 덱 & FULL 모드 원형 버튼 상태 동기화
    const chargeDisabled = pct < 100 || mode !== "PLAYING" || isHyperActive;
    const bombDisabled = p.bombs <= 0 || state.bombs.length > 0 || mode !== "PLAYING";
    [el.deckBtnCharge, el.fullBtnCharge].forEach((btn) => {
      if (!btn) return;
      btn.disabled = chargeDisabled;
      btn.classList.toggle("hyper-ready", isHyperReady && mode === "PLAYING");
      const mainSpan = btn.querySelector(".btn-main");
      const keySpan = btn.querySelector(".btn-key");
      if (mainSpan) mainSpan.textContent = isHyperReady ? "HYPER!" : pct >= 100 ? "READY" : "CHG";
      if (keySpan) keySpan.textContent = isHyperActive ? `${p.hyperTimer.toFixed(1)}s` : `${pct}%`;
    });
    [el.deckBtnBomb, el.fullBtnBomb].forEach((btn) => {
      if (btn) btn.disabled = bombDisabled;
    });

    // 보스 경고 배너
    if (state.bossWarningTimer > 0) {
      const bossDef = GAME_DATA.BOSSES[state.stageDef.bossId];
      el.bossWarningSub.textContent = bossDef ? bossDef.warningSub : "BOSS APPROACHING";
      el.bossWarning.classList.remove("hidden");
    } else {
      el.bossWarning.classList.add("hidden");
    }

    // 보스 체력바 (3페이즈 지원 + 노란 잔상 데미지 바)
    if (state.boss && state.boss.state !== "dying") {
      el.bossBarWrap.classList.remove("hidden");
      el.bossName.textContent = state.boss.def.name;
      el.bossPhase.textContent =
        state.boss.phase === 3
          ? state.boss.def.phase3Label || "PHASE 3"
          : state.boss.phase === 2
          ? state.boss.def.phase2Label || "PHASE 2"
          : state.boss.def.phase1Label || "PHASE 1";
      const ratio = Math.max(0, (state.boss.hp / state.boss.maxHp) * 100);
      el.bossHpFill.style.width = `${ratio}%`;
      if (el.bossHpTrail) el.bossHpTrail.style.width = `${ratio}%`;
    } else {
      el.bossBarWrap.classList.add("hidden");
      if (el.bossHpTrail) el.bossHpTrail.style.width = "100%";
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
      dragGain: touchSens,
      targetX: drag.active && touchMode === "offset" && !drag.fromPad ? drag.targetX : null,
      targetY: drag.active && touchMode === "offset" && !drag.fromPad ? drag.targetY : null,
      touchActive: drag.active,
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
      pushGameHistoryState();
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
        resetSelectTimer(true);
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
        if (e.code === "KeyF") cycleFormationMode();
        if (e.code === "Escape" || e.code === "KeyP") togglePause();
      } else if (mode === "QUICK_CLEAR") {
        if (e.code === "KeyZ" || e.code === "KeyX" || e.code === "Enter" || e.code === "Space") {
          proceedToNextStage();
        }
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

    // 터치/마우스 상대 드래그 + 오프셋 추종 + 멀티터치 서브 탭(차지샷) + 하단 엄지 패드
    function updateOffsetTarget(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const lx = ((clientX - rect.left) / Math.max(1, rect.width)) * CFG.width;
      const ly = ((clientY - rect.top) / Math.max(1, rect.height)) * CFG.height;
      drag.targetX = lx;
      drag.targetY = ly - TOUCH_OFFSET_Y;
    }

    function bindDragSurface(targetEl, fromPad) {
      if (!targetEl) return;
      targetEl.addEventListener("pointerdown", (e) => {
        AUDIO.unlock();
        if (mode !== "PLAYING") return;
        tryAutoImmersiveFullscreen();
        // 이미 한 손가락으로 드래그 중일 때 두 번째 손가락 탭 -> 차지샷/하이퍼 즉시 발동!
        if (drag.active && e.pointerId !== drag.pointerId) {
          queuedActions.charge = true;
          return;
        }
        drag.active = true;
        drag.pointerId = e.pointerId;
        drag.fromPad = fromPad;
        drag.lastX = e.clientX;
        drag.lastY = e.clientY;
        if (touchMode === "offset" && !fromPad && touchLayout === "full") {
          updateOffsetTarget(e.clientX, e.clientY);
        } else {
          drag.targetX = null;
          drag.targetY = null;
        }
        try {
          targetEl.setPointerCapture(e.pointerId);
        } catch (_) {}
      });

      targetEl.addEventListener("pointermove", (e) => {
        if (!drag.active || e.pointerId !== drag.pointerId || mode !== "PLAYING") return;
        const rect = canvas.getBoundingClientRect();
        const scaleX = CFG.width / Math.max(1, rect.width);
        const scaleY = CFG.height / Math.max(1, rect.height);
        if (touchMode === "offset" && !drag.fromPad && touchLayout === "full") {
          updateOffsetTarget(e.clientX, e.clientY);
        } else {
          drag.dx += (e.clientX - drag.lastX) * scaleX;
          drag.dy += (e.clientY - drag.lastY) * scaleY;
        }
        drag.lastX = e.clientX;
        drag.lastY = e.clientY;
      });

      const endDrag = (e) => {
        if (drag.active && e.pointerId === drag.pointerId) {
          drag.active = false;
          drag.pointerId = null;
          drag.fromPad = false;
          drag.targetX = null;
          drag.targetY = null;
        }
      };
      targetEl.addEventListener("pointerup", endDrag);
      targetEl.addEventListener("pointercancel", endDrag);
    }

    bindDragSurface(canvas, false);
    bindDragSurface(el.deckTrackpad, true);

    // 화면 크기/방향 변경 및 전체화면 전환 시 즉시 캔버스 리사이즈 + 플레이어 Y 좌표 안전 보정
    const clampPlayerToViewport = () => {
      if (state && state.player) {
        state.player.y = Math.max(38, Math.min(CFG.height - 58, state.player.y));
      }
    };
    const syncViewportResize = () => {
      ACTIVE_RENDERER.resize();
      clampPlayerToViewport();
      updateFullscreenUi();
    };
    window.addEventListener("resize", clampPlayerToViewport);
    window.addEventListener("orientationchange", () => setTimeout(syncViewportResize, 120));
    document.addEventListener("fullscreenchange", () => {
      syncViewportResize();
      setTimeout(syncViewportResize, 120);
    });
    document.addEventListener("webkitfullscreenchange", () => {
      syncViewportResize();
      setTimeout(syncViewportResize, 120);
    });
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", syncViewportResize);
    }

    // 안드로이드 뒤로가기 버튼 오작동 방지: 플레이 중 뒤로가기 시 종료 대신 일시정지 전환
    window.addEventListener("popstate", () => {
      if (mode === "PLAYING") {
        gameHistoryPushed = false;
        AUDIO.playUi();
        setMode("PAUSED");
      } else {
        gameHistoryPushed = false;
      }
    });

    // 앱 스플래시 화면 탭 시 즉시 스킵 + 모바일 몰입형 전체화면 1회 시도
    if (el.appSplash) {
      el.appSplash.addEventListener("pointerdown", () => {
        tryAutoImmersiveFullscreen();
        el.appSplash.classList.add("fade-out");
        setTimeout(() => el.appSplash?.classList.add("hidden"), 260);
      });
    }

    // PWA 앱 설치 버튼
    el.btnInstallApp?.addEventListener("click", async () => {
      AUDIO.unlock();
      AUDIO.playUi();
      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        try {
          const choice = await deferredInstallPrompt.userChoice;
          if (choice && choice.outcome === "accepted") {
            el.btnInstallApp.classList.add("hidden");
          }
        } catch (_) {}
        deferredInstallPrompt = null;
      } else {
        // iOS Safari 등 beforeinstallprompt 미지원 환경 안내
        alert("브라우저 메뉴의 [공유 ⬆] → [홈 화면에 추가]를 누르면 앱처럼 설치할 수 있습니다!");
      }
    });

    // 어트랙트 버튼 & 1줄 아케이드 셀렉트 바
    el.attractPrompt?.addEventListener("click", () => {
      tryAutoImmersiveFullscreen();
      if (credits <= 0) insertCoin();
      triggerStartFromAttract();
    });
    el.btnInsertCoin?.addEventListener("click", insertCoin);
    el.btnPressStart?.addEventListener("click", () => {
      tryAutoImmersiveFullscreen();
      triggerStartFromAttract();
    });
    [el.btnTitleModeArcade, el.btnTitleModeRush, el.btnTitleModePractice].forEach((btn) => {
      if (!btn) return;
      btn.addEventListener("click", () => {
        AUDIO.unlock();
        if (AUDIO.playCursor) AUDIO.playCursor();
        selectedGameMode = btn.dataset.mode || "arcade";
        try { localStorage.setItem(MODE_KEY, selectedGameMode); } catch (_) {}
        updateGameModeUi();
      });
    });
    [el.btnTitleDiffNormal, el.btnTitleDiffAce].forEach((btn) => {
      if (!btn) return;
      btn.addEventListener("click", () => {
        AUDIO.unlock();
        if (AUDIO.playCursor) AUDIO.playCursor();
        selectedDiffId = btn.dataset.diff === "ace" ? "ace" : "normal";
        try { localStorage.setItem(DIFF_KEY, selectedDiffId); } catch (_) {}
        updateDifficultyUi();
      });
    });
    el.btnToggleRank?.addEventListener("click", () => {
      AUDIO.unlock();
      if (AUDIO.playCursor) AUDIO.playCursor();
      setAttractView(attractView === "hero" ? "ranking" : "hero");
    });
    el.btnAttractCrt?.addEventListener("click", toggleCrt);
    el.btnAttractFullscreen?.addEventListener("click", toggleFullscreen);
    el.btnSelectFullscreen?.addEventListener("click", toggleFullscreen);
    el.btnOpenMedals?.addEventListener("click", () => {
      AUDIO.unlock();
      AUDIO.playUi();
      renderMedalsModal();
      if (el.screenMedals) el.screenMedals.classList.remove("hidden");
    });
    el.btnCloseMedals?.addEventListener("click", () => {
      AUDIO.playUi();
      if (el.screenMedals) el.screenMedals.classList.add("hidden");
    });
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
    el.cabBtnQuality?.addEventListener("click", toggleQuality);
    el.cabBtnBgm?.addEventListener("click", () => {
      if (AUDIO.toggleBgm) AUDIO.toggleBgm();
      updateAudioUi();
    });
    el.cabBtnSfx?.addEventListener("click", () => {
      if (AUDIO.toggleSfx) AUDIO.toggleSfx();
      updateAudioUi();
    });
    el.cabBtnAutoBomb?.addEventListener("click", toggleAutoBomb);
    el.cabBtnRadio?.addEventListener("click", toggleRadio);

    // 격납고 선택 화면 버튼
    el.btnBackAttract?.addEventListener("click", () => {
      AUDIO.playUi();
      setMode("ATTRACT");
    });
    [el.btnSkinDefault, el.btnSkinNight, el.btnSkinGold].forEach((btn) => {
      if (!btn) return;
      btn.addEventListener("click", () => {
        AUDIO.unlock();
        const sid = btn.dataset.skin;
        const def = (GAME_DATA.SHIP_SKINS || []).find((s) => s.id === sid);
        if (!isSkinUnlocked(def)) {
          AUDIO.playUi();
          return;
        }
        if (AUDIO.playCursor) AUDIO.playCursor();
        selectedSkinId = sid;
        try { localStorage.setItem(SKIN_KEY, selectedSkinId); } catch (_) {}
        updateSkinUi();
        renderShipSelector();
      });
    });
    [el.btnModeArcade, el.btnModeRush, el.btnModePractice].forEach((btn) => {
      if (!btn) return;
      btn.addEventListener("click", () => {
        AUDIO.unlock();
        if (AUDIO.playCursor) AUDIO.playCursor();
        selectedGameMode = btn.dataset.mode || "arcade";
        try {
          localStorage.setItem(MODE_KEY, selectedGameMode);
        } catch (_) {}
        updateGameModeUi();
      });
    });
    el.btnPracStage?.addEventListener("click", () => {
      AUDIO.unlock();
      if (AUDIO.playCursor) AUDIO.playCursor();
      practiceStageIdx = (practiceStageIdx + 1) % GAME_DATA.STAGES.length;
      practicePower = getRecommendedPracticePower(practiceStageIdx);
      updatePracticeUi();
    });
    el.btnPracPower?.addEventListener("click", () => {
      AUDIO.unlock();
      if (AUDIO.playCursor) AUDIO.playCursor();
      practicePower = (practicePower % CFG.maxPowerLevel) + 1;
      updatePracticeUi();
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
    el.btnStart?.addEventListener("click", () => {
      tryAutoImmersiveFullscreen();
      startNewGame(0, 0, null, true);
    });

    // 인게임 HUD & 모바일 조종 덱 / FULL 액션 버튼
    el.btnPause?.addEventListener("click", () => togglePause());
    el.quickClearOverlay?.addEventListener("pointerdown", () => {
      if (mode === "QUICK_CLEAR") proceedToNextStage();
    });

    [el.deckBtnForm, el.fullBtnForm].forEach((btn) => {
      if (!btn) return;
      btn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        cycleFormationMode();
      });
    });

    [el.deckBtnCharge, el.fullBtnCharge].forEach((btn) => {
      if (!btn) return;
      btn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        AUDIO.unlock();
        if (mode === "PLAYING") queuedActions.charge = true;
      });
    });

    [el.deckBtnBomb, el.fullBtnBomb].forEach((btn) => {
      if (!btn) return;
      btn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        AUDIO.unlock();
        if (mode === "PLAYING") queuedActions.bomb = true;
      });
    });

    // 일시정지 버튼 (SERVICE / DIP SWITCH)
    el.btnToggleBgm?.addEventListener("click", () => {
      if (AUDIO.toggleBgm) AUDIO.toggleBgm();
      updateAudioUi();
    });
    el.btnToggleSfx?.addEventListener("click", () => {
      if (AUDIO.toggleSfx) AUDIO.toggleSfx();
      updateAudioUi();
    });
    el.sliderBgmVol?.addEventListener("input", (e) => {
      const val = Number(e.target.value) / 100;
      if (AUDIO.setBgmVolume) AUDIO.setBgmVolume(val);
      updateAudioUi();
    });
    el.sliderSfxVol?.addEventListener("input", (e) => {
      const val = Number(e.target.value) / 100;
      if (AUDIO.setSfxVolume) AUDIO.setSfxVolume(val);
      updateAudioUi();
    });
    el.sliderSfxVol?.addEventListener("change", () => {
      if (AUDIO.playUi) AUDIO.playUi();
    });
    el.btnToggleCrt?.addEventListener("click", toggleCrt);
    el.btnToggleQuality?.addEventListener("click", toggleQuality);
    el.btnToggleAutoBomb?.addEventListener("click", toggleAutoBomb);
    el.btnToggleRadio?.addEventListener("click", toggleRadio);
    el.btnToggleLayout?.addEventListener("click", toggleTouchLayout);
    el.btnToggleTouchMode?.addEventListener("click", toggleTouchMode);
    el.btnToggleTouchSens?.addEventListener("click", cycleTouchSens);
    el.btnToggleFormation?.addEventListener("click", cycleFormationMode);
    el.btnToggleFullscreen?.addEventListener("click", toggleFullscreen);
    el.btnResume?.addEventListener("click", () => togglePause());
    el.btnRestartPause?.addEventListener("click", () => startNewGame(0, 0, null, false));
    el.btnToTitlePause?.addEventListener("click", () => {
      AUDIO.playUi();
      if (state && state.gameMode !== "practice") {
        finishRunAfterContinue();
      } else {
        state = null;
        setMode("ATTRACT");
      }
    });

    // 스테이지 클리어 버튼
    el.btnNextLoop?.addEventListener("click", proceedToNextStage);
    el.btnToTitleClear?.addEventListener("click", () => {
      AUDIO.playUi();
      if (state && state.gameMode !== "practice" && getLeaderboardRank(state.score) >= 0) {
        finishRunAfterContinue();
      } else {
        state = null;
        setMode("ATTRACT");
      }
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
    // 다음 프레임을 항상 먼저 예약하여 예외 시 게임 영구 멈춤 방지
    requestAnimationFrame(tick);

    try {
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
        // 카운트다운 표시 (사용자 조작 시 멈춤/리셋)
        if (!selectTimerPaused && selectTimerVal > 0) {
          selectTimerVal = Math.max(0, selectTimerVal - dt);
          if (el.selectTimer) {
            el.selectTimer.textContent = String(Math.ceil(selectTimerVal)).padStart(2, "0");
          }
          if (selectTimerVal <= 0) {
            selectTimerVal = 20;
            if (el.selectTimer) el.selectTimer.textContent = "20";
          }
        }
        // 중앙 라이브 미니 캔버스 시연 (LV.1 -> LV.4 진화 탄환 발사)
        if (el.showcaseCanvas && ACTIVE_RENDERER.drawShipShowcase) {
          const demoLv = ACTIVE_RENDERER.drawShipShowcase(
            el.showcaseCanvas,
            selectedShipId,
            showcaseDemo,
            dt,
            timeSec,
            selectedSkinId
          );
          if (el.showcaseDemoLv) {
            const maxLv = CFG.maxPowerLevel || 5;
            el.showcaseDemoLv.textContent = demoLv >= maxLv ? `DEMO LV.${maxLv} MAX` : `DEMO LV.${demoLv}`;
            el.showcaseDemoLv.classList.toggle("max", demoLv >= maxLv);
          }
        }
        // 선택된 기체 슬롯 프리뷰 프로펠러 애니메이션
        const activeCanvas = previewCanvases[selectedShipId];
        if (activeCanvas) {
          ACTIVE_RENDERER.drawShipPreview(activeCanvas, selectedShipId, {
            size: 28,
            propPhase: timeSec * 42,
            timeSec,
            boost: 1.25,
            skinId: selectedSkinId,
          });
        }
      } else if (mode === "PLAYING" && state) {
        const input = pollInput();
        COMBAT.update(state, dt, input);
        checkAchievements(state, false);
        syncHud();

        // v6.0 아케이드 캐릭터 컷인 큐 소비 (폭탄 / 하이퍼 / 보스 경고)
        if (state.pendingCutin) {
          triggerArcadeCutin(state.pendingCutin);
          state.pendingCutin = null;
        }
        if (cutinTimer > 0) {
          cutinTimer -= dt;
          if (cutinTimer <= 0) clearArcadeCutin();
        }

        // v2.0 + v6.0 실시간 무전 통신 큐 처리 (포트레이트 연동)
        if (radioEnabled && state.radioQueue && state.radioQueue.length > 0 && radioTimer <= 0) {
          const msg = state.radioQueue.shift();
          if (el.radioBanner && el.radioSender && el.radioText) {
            const pilotObj = state.player && state.player.shipDef && state.player.shipDef.pilot;
            el.radioSender.textContent =
              msg.portrait === "player" && pilotObj ? pilotObj.callsign : msg.sender || "HQ COMMAND";
            el.radioText.textContent = msg.text || "";
            if (el.radioPortrait) {
              el.radioPortrait.src = resolvePortraitSrc(msg.portrait || (msg.side === "enemy" ? "baron" : "hq"), state.shipId);
            }
            el.radioBanner.classList.toggle("enemy", msg.side === "enemy");
            el.radioBanner.classList.remove("hidden");
            radioTimer = 2.9;
            if (AUDIO.playRadioBeep) AUDIO.playRadioBeep();
          }
        }
        if (radioTimer > 0) {
          radioTimer -= dt;
          if (radioTimer <= 0 && el.radioBanner) {
            el.radioBanner.classList.add("hidden");
          }
        }

        if (state.result === "clear") {
          const isFinalStage = state.stageIndex >= GAME_DATA.STAGES.length - 1;
          if (!isFinalStage && state.gameMode !== "practice") {
            setMode("QUICK_CLEAR");
          } else {
            setMode("CLEAR");
          }
        } else if (state.result === "gameover") {
          setMode("CONTINUE");
        }
      } else if (mode === "QUICK_CLEAR" && state) {
        state.scrollY += CFG.scrollSpeed * 1.45 * dt;
        quickClearTimer += dt;
        const qProg = Math.min(1, quickClearTimer / 0.95);
        if (el.qcLines) {
          el.qcLines.innerHTML = buildQuickClearLinesHtml(state, qProg);
        }
        if (quickClearTimer - quickClearLastTick >= 0.085 && qProg < 1) {
          quickClearLastTick = quickClearTimer;
          if (AUDIO.playTally) AUDIO.playTally();
        }
        if (quickClearTimer >= QUICK_CLEAR_DURATION) {
          proceedToNextStage();
        }
      } else if (mode === "CLEAR" && state && tallyTimer < TALLY_DURATION) {
        tallyTimer = Math.min(TALLY_DURATION, tallyTimer + dt);
        const progress = tallyTimer / TALLY_DURATION;
        const isFinalStage = state.stageIndex >= GAME_DATA.STAGES.length - 1;
        el.clearStats.innerHTML =
          isFinalStage && state.gameMode !== "practice"
            ? buildStatsHtml(state, { showRank: true, isAllClear: true }) + buildClearBonusHtml(state, progress)
            : buildClearBonusHtml(state, progress);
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

      // v2.0 훈장 해금 토스트 큐 처리 (모든 화면 공용)
      if (toastTimer > 0) {
        toastTimer -= dt;
        if (toastTimer <= 0 && el.medalToast) {
          el.medalToast.classList.add("hidden");
        }
      } else if (toastQueue.length > 0 && el.medalToast) {
        const nextMedal = toastQueue.shift();
        if (el.medalToastIcon) el.medalToastIcon.textContent = nextMedal.icon || "🏆";
        if (el.medalToastTitle) el.medalToastTitle.textContent = nextMedal.title;
        el.medalToast.classList.remove("hidden");
        toastTimer = 3.0;
        if (AUDIO.playMedalUnlock) AUDIO.playMedalUnlock();
      }

      const freezeDt = mode === "PAUSED" || mode === "CONTINUE" || mode === "NAME_ENTRY" ? 0 : dt;
      ACTIVE_RENDERER.renderGame(state, titleScrollY, freezeDt, timeSec);
    } catch (err) {
      console.error("[IRON WINGS] Frame error recovered:", err);
    }
  }

  // ==================== PWA 설치 & 서비스 워커 ====================

  function initPwa() {
    const isStandalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      window.navigator.standalone === true;

    if (!isStandalone) {
      window.addEventListener("beforeinstallprompt", (e) => {
        e.preventDefault();
        deferredInstallPrompt = e;
        el.btnInstallApp?.classList.remove("hidden");
      });

      window.addEventListener("appinstalled", () => {
        deferredInstallPrompt = null;
        el.btnInstallApp?.classList.add("hidden");
      });

      // iOS Safari에서는 홈 화면 추가 안내 버튼 노출
      const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
      if (isIos) {
        el.btnInstallApp?.classList.remove("hidden");
      }
    }

    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
      let swRefreshing = false;
      const hadController = Boolean(navigator.serviceWorker.controller);
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (!hadController || swRefreshing) return;
        swRefreshing = true;
        window.location.reload();
      });
      navigator.serviceWorker
        .register("./sw.js", { updateViaCache: "none" })
        .then((reg) => {
          reg.update().catch(() => {});
        })
        .catch(() => {});
    }
  }

  // ==================== 초기화 ====================

  function init() {
    ACTIVE_RENDERER.init(canvas);
    applyCrtSetting();
    applyQualityUi();
    applyAutoBombUi();
    applyRadioUi();
    applyTouchUi();
    applyTouchLayoutUi();
    applyFormationUi();
    updateFullscreenUi();
    updateAudioUi();
    updateSkinUi();
    updateGameModeUi();
    updateDifficultyUi();
    syncCreditsUi();
    bindEvents();
    initPwa();
    setMode("ATTRACT");

    // 앱 실행 스플래시: 2D 핵심 스프라이트 프리로드 진행률 연동 + 자동 페이드아웃
    if (el.appSplash) {
      let splashDismissed = false;
      const dismissSplash = () => {
        if (splashDismissed) return;
        splashDismissed = true;
        el.appSplash?.classList.add("fade-out");
        setTimeout(() => el.appSplash?.classList.add("hidden"), 320);
      };
      if (ACTIVE_RENDERER.preloadCoreSprites) {
        const minHold = new Promise((r) => setTimeout(r, 750));
        const maxWait = new Promise((r) => setTimeout(r, 2400));
        const loadTask = ACTIVE_RENDERER.preloadCoreSprites((prog) => {
          const pct = Math.round((prog.ratio || 0) * 100);
          if (el.splashBarFill) {
            el.splashBarFill.style.animation = "none";
            el.splashBarFill.style.width = `${Math.max(12, pct)}%`;
          }
          if (el.splashHint) {
            el.splashHint.textContent =
              pct >= 100
                ? "2D ARCADE EDITION v5.0 · READY!"
                : `2D ARCADE EDITION v5.0 · LOADING ROM ${pct}%`;
          }
        });
        Promise.race([Promise.all([minHold, loadTask]), maxWait]).then(dismissSplash);
      } else {
        setTimeout(dismissSplash, 1350);
      }
    }

    requestAnimationFrame(tick);
  }

  init();
})();
