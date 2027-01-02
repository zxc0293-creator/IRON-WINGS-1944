// combat.js - IRON WINGS 1944 전투, 탄막, 적 AI, 보스 부위 파괴, 아이템 로직
const COMBAT = (() => {
  const DEG2RAD = Math.PI / 180;

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function distSq(ax, ay, bx, by) {
    const dx = ax - bx;
    const dy = ay - by;
    return dx * dx + dy * dy;
  }

  // 금괴 메달의 현재 반짝임 주기에 따른 점수 구간 계산 (engine.js 렌더링에서도 공용 사용)
  function getMedalTier(age) {
    const cfg = GAME_DATA.CONFIG;
    const phase = (age % cfg.medalCycle) / cfg.medalCycle;
    for (let i = 0; i < cfg.medalTiers.length; i++) {
      if (phase <= cfg.medalTiers[i].maxPhase) {
        return { ...cfg.medalTiers[i], phase, isPeak: i === 0 };
      }
    }
    const last = cfg.medalTiers[cfg.medalTiers.length - 1];
    return { ...last, phase, isPeak: false };
  }

  // 새 작전(또는 다음 스테이지 / 2회차 루프 / 보스 러시) 상태 생성
  function createState(shipId, stageIndex = 0, loop = 0, carry = null, difficultyId = "normal", options = {}) {
    const cfg = GAME_DATA.CONFIG;
    const shipDef = GAME_DATA.SHIPS.find((s) => s.id === shipId) || GAME_DATA.SHIPS[0];
    const stageDef = GAME_DATA.STAGES[stageIndex % GAME_DATA.STAGES.length];
    const gameMode = options.gameMode || (carry && carry.gameMode) || "arcade";
    const autoBombEnabled =
      options.autoBomb !== undefined ? !!options.autoBomb : !!(carry && carry.autoBombEnabled);
    const diffDef = (GAME_DATA.DIFFICULTIES && GAME_DATA.DIFFICULTIES[difficultyId]) || {
      id: "normal",
      label: "NORMAL",
      hpMult: 1.0,
      bulletSpeedMult: 1.0,
      cooldownMult: 1.0,
      extraBullets: 0,
      scoreMult: 1.0,
    };
    const loopScale = {
      hp: (1 + loop * cfg.loopScaling.hpPerLoop) * diffDef.hpMult,
      bulletSpeed: (1 + loop * cfg.loopScaling.bulletSpeedPerLoop) * diffDef.bulletSpeedMult,
      cooldown: Math.max(0.62, diffDef.cooldownMult * (1 - loop * (cfg.loopScaling.cooldownPerLoop || 0.08))),
      extraBullets: (diffDef.extraBullets || 0) + loop * (cfg.loopScaling.extraBulletsPerLoop || 2),
      score: (1 + loop * cfg.loopScaling.scorePerLoop) * diffDef.scoreMult,
    };

    const startX = cfg.width * 0.5;
    const startY = cfg.height - 115;
    const isBossRush = gameMode === "boss_rush";
    const isPractice = gameMode === "practice";
    const skinId = options.skinId || (carry && carry.skinId) || "default";
    const defaultPracticePower = stageDef.number >= 4 ? 4 : stageDef.number >= 2 ? 3 : 1;
    const initPower =
      carry
        ? carry.power
        : isPractice
        ? clamp(options.startPower || defaultPracticePower, 1, cfg.maxPowerLevel)
        : isBossRush
        ? 4
        : 1;
    const initLives =
      carry
        ? carry.lives
        : isPractice && options.startLives
        ? clamp(options.startLives, 1, cfg.maxLivesCap || 6)
        : shipDef.stats.maxLives;

    const initialRadio = [];
    if (GAME_DATA.RADIO_COMMS && GAME_DATA.RADIO_COMMS.stageStart && GAME_DATA.RADIO_COMMS.stageStart[stageDef.number]) {
      initialRadio.push(GAME_DATA.RADIO_COMMS.stageStart[stageDef.number]);
    }

    return {
      shipId: shipDef.id,
      skinId,
      gameMode,
      autoBombEnabled,
      difficultyId: diffDef.id,
      difficultyDef: diffDef,
      stageIndex,
      loop,
      loopScale,
      stageDef,
      stageTime: isBossRush ? Math.max(0, stageDef.bossTime - 0.6) : 0,
      scrollY: 0,
      bridgeY: -90,
      carrierDeckY: stageDef.number === 1 && !isBossRush ? cfg.height - 220 : cfg.height + 500,
      nextSquadId: 1,
      timelineDone: new Array(stageDef.timeline.length).fill(isBossRush),
      spawnQueue: [],
      squads: {},
      radioQueue: initialRadio,
      pendingCutin: null,

      intro: {
        active: true,
        timer: stageDef.number === 1 && !isBossRush ? 2.4 : 2.1,
        duration: stageDef.number === 1 && !isBossRush ? 2.4 : 2.1,
        startY: cfg.height + 46,
        targetY: startY,
      },
      stageOutro: {
        active: false,
        timer: 0,
        phase: 0,
        startX: startX,
        startY: startY,
      },
      hitstop: 0,

      player: {
        shipDef,
        skinId,
        x: startX,
        y: cfg.height + 46,
        vx: 0,
        vy: 0,
        bank: 0, // -1(좌) ~ 1(우) 기체 기울기 연출용
        focused: false,
        propPhase: 0,
        lives: initLives,
        bombs: carry
          ? isBossRush
            ? Math.min(5, carry.bombs + 1)
            : carry.bombs
          : isBossRush
          ? Math.max(3, shipDef.stats.startBombs)
          : shipDef.stats.startBombs,
        power: initPower,
        charge: carry ? carry.charge : 0,
        chargeHitCd: 0,
        chargeReadyNotified: carry ? carry.charge >= cfg.chargeMax : false,
        hyperReadyNotified: carry ? carry.charge >= (cfg.hyperMax || 200) : false,
        hyperTimer: 0,
        hyperKills: 0,
        afterimages: [],
        invuln: 2.2,
        fireTimer: 0.1,
        wingTimer: 0.2,
        wingShotCount: 0,
        primaryShotCount: 0,
        spitLaserTimer: 0,
        spitLaserEndY: 0,
        spitBossShockCount: 0,
        armoredModeTimer: 0,
        armoredShotTimer: 0,
        // v8.0 기체별 고유 능력 상태
        armShieldReady: shipDef.id === "fortress",
        armShieldTimer: 0,
        overclockTimer: 0,
        falconKillCount: 0,
        falconSupportCd: 0,
        valkyrieDeflectCd: 0,
        tempestGuardCd: 0,
        tempestGuardHitCd: 0,
        tempestGuardAngle: 0,
        crimsonFlameTimer: 0,
        crimsonFlameEndY: 0,
        formationFocused: false,
        respawnState: "active", // "active" | "dead" | "entering"
        respawnTimer: 0,
        wingmen: [
          { x: startX - shipDef.wingman.offsetX, y: cfg.height + 54 },
          { x: startX + shipDef.wingman.offsetX, y: cfg.height + 54 },
          { x: startX - shipDef.wingman.offsetX * 1.5, y: cfg.height + 64 },
          { x: startX + shipDef.wingman.offsetX * 1.5, y: cfg.height + 64 },
        ],
        trails: { left: [], right: [] },
        alive: true,
      },

      playerBullets: [],
      playerBeams: [],
      novaRings: [],
      lockReticles: [],
      napalmZones: [],
      flameZones: [],
      lightningArcs: [],
      blackHoles: [],
      sawCyclones: [],
      phoenixWaves: [],
      bladeSlashes: [],
      meteors: [],
      enemyBullets: [],
      enemies: [],
      items: [],
      bombs: [],
      wrecks: [],
      fallingWrecks: [],
      splashes: [],
      detachedParts: [],
      hitSparkSprites: [],
      explosions: [],
      muzzleFlashes: [],
      particles: [],
      floatingTexts: [],

      boss: null,
      bossTriggered: false,
      bossWarningTimer: 0,
      bossDyingTimer: 0,
      bossFightTime: 0,
      rushTotalTime: carry ? carry.rushTotalTime || 0 : 0,
      empSlowTimer: 0,
      slowMoTimer: 0,

      hitCombo: 0,
      maxHitCombo: carry ? carry.maxHitCombo || 0 : 0,
      comboTimer: 0,
      comboExtendCd: 0,
      extendPieces: carry ? carry.extendPieces || 0 : 0,
      wingFormationMode: options.wingFormationMode || (carry && carry.wingFormationMode) || "auto",

      score: carry ? carry.score : 0,
      nextExtendIdx: carry ? carry.nextExtendIdx || 0 : 0,
      continues: carry ? carry.continues || 0 : 0,
      kills: carry ? carry.kills : 0,
      medalsCollected: carry ? carry.medalsCollected : 0,
      maxMedals: carry ? carry.maxMedals : 0,
      medalChain: 0,
      maxMedalChain: carry ? carry.maxMedalChain || 0 : 0,
      grazeCount: carry ? carry.grazeCount || 0 : 0,
      totalHyperUsed: carry ? carry.totalHyperUsed || 0 : 0,
      maxHyperKills: carry ? carry.maxHyperKills || 0 : 0,
      partsDestroyed: carry ? carry.partsDestroyed || 0 : 0,
      bossKilledCount: carry ? carry.bossKilledCount || 0 : 0,

      stageMedalsCollected: 0,
      stageMaxMedals: 0,
      stageMaxMedalChain: 0,
      stageGrazeCount: 0,
      stageHitsTaken: 0,
      stageBombsUsed: 0,
      stageBonus: null,

      medalBanner: { text: "", timer: 0 },
      shake: { intensity: 0, timer: 0 },
      flash: { color: "#ffffff", alpha: 0 },
      result: null, // "clear" | "gameover"
      clearDelay: 0,
    };
  }

  // ==================== 연출 & 유틸리티 ====================

  function pushRadio(state, msg) {
    if (!msg || !state || !state.radioQueue) return;
    state.radioQueue.push(msg);
  }

  function addScore(state, basePoints) {
    const hyperMult =
      state.player && state.player.hyperTimer > 0 ? GAME_DATA.CONFIG.hyperScoreMult || 2.0 : 1.0;
    state.score += Math.round(basePoints * state.loopScale.score * hyperMult);
    const thresholds = GAME_DATA.CONFIG.extendScores;
    if (thresholds && state.player && state.player.alive) {
      while (
        state.nextExtendIdx < thresholds.length &&
        state.score >= thresholds[state.nextExtendIdx]
      ) {
        state.nextExtendIdx += 1;
        const cap = GAME_DATA.CONFIG.maxLivesCap || 6;
        if (state.player.lives < cap) {
          state.player.lives += 1;
        }
        if (AUDIO.playExtend) AUDIO.playExtend();
        addFlash(state, "#fde047", 0.32);
        addFloatingText(state, state.player.x, state.player.y - 34, "1UP EXTEND!", "#fde047");
      }
    }
  }

  function addCharge(state, amount, isHit = false) {
    const p = state.player;
    if (p.hyperTimer > 0) return; // 하이퍼 중에는 게이지 재충전 중지
    const cfg = GAME_DATA.CONFIG;
    if (isHit) {
      if ((p.chargeHitCd || 0) > 0) return;
      p.chargeHitCd = cfg.chargeHitCooldown || 0.075;
      amount *= p.shipDef.chargeMult || 1.0;
    }
    if (p.shipDef.id === "spit" && p.overclockTimer > 0) {
      amount *= 1.4;
    }
    const cMax = cfg.chargeMax || 100;
    const hMax = cfg.hyperMax || 200;
    if (p.charge >= hMax) return;
    p.charge = Math.min(hMax, p.charge + amount);
    if (p.charge >= cMax && !p.chargeReadyNotified) {
      p.chargeReadyNotified = true;
      AUDIO.playChargeReady();
      addFloatingText(state, p.x, p.y - 26, "CHARGE READY!", "#38bdf8");
    }
    if (p.charge >= hMax && !p.hyperReadyNotified) {
      p.hyperReadyNotified = true;
      AUDIO.playChargeReady();
      addFlash(state, "#fde047", 0.22);
      addFloatingText(state, p.x, p.y - 34, "HYPER 200% MAX!", "#fde047");
    }
  }

  function addShake(state, intensity, duration) {
    if (intensity >= state.shake.intensity || state.shake.timer <= 0) {
      state.shake.intensity = intensity;
      state.shake.timer = Math.max(state.shake.timer, duration);
    }
  }

  function addFlash(state, color, alpha) {
    state.flash.color = color;
    state.flash.alpha = Math.max(state.flash.alpha, alpha);
  }

  function addFloatingText(state, x, y, text, color = "#facc15") {
    state.floatingTexts.push({
      x,
      y,
      text,
      color,
      vy: -36,
      age: 0,
      life: 0.9,
    });
  }

  function addHitstop(state, duration = 0.04) {
    state.hitstop = Math.max(state.hitstop || 0, duration);
  }

  function pushParticle(state, particle) {
    const cap = GAME_DATA.CONFIG.activeMaxParticles || GAME_DATA.CONFIG.maxParticles || 150;
    if (state.particles.length >= cap) {
      if (particle.kind === "smoke") return;
      state.particles.shift();
    }
    state.particles.push(particle);
  }

  function spawnExplosion(state, x, y, radius, color = "#f97316", mega = false) {
    const expCap = GAME_DATA.CONFIG.maxExplosions || 30;
    if (state.explosions.length >= expCap) {
      state.explosions.shift();
    }
    const isLarge = mega || radius >= 24;
    const subCount = mega ? 6 : isLarge ? 5 : radius >= 16 ? 4 : 3;
    const subBlasts = [{ ox: 0, oy: 0, scale: mega ? 1.25 : 1.0, delay: 0 }];
    for (let i = 1; i < subCount; i++) {
      const a = (i / (subCount - 1)) * Math.PI * 2 + Math.random() * 0.8;
      const d = radius * (0.28 + Math.random() * (mega ? 0.52 : 0.35));
      subBlasts.push({
        ox: Math.cos(a) * d,
        oy: Math.sin(a) * d,
        scale: (mega ? 0.72 : 0.55) + Math.random() * 0.42,
        delay: mega ? i * 0.035 : 0,
      });
    }

    state.explosions.push({
      x,
      y,
      radius: mega ? radius * 1.18 : radius,
      color,
      mega: isLarge,
      driftY: isLarge ? 26 : 12,
      rot: Math.random() * Math.PI * 2,
      subBlasts,
      age: 0,
      life: mega ? 0.82 : isLarge ? 0.64 : 0.42,
    });

    // ④ 튀어 나가는 금속 파편(debris) & 잔불 스파크(spark) & 연기(smoke) (LITE 모드 시 절반 축소)
    const baseDebris = isLarge ? 10 : radius >= 16 ? 6 : 4;
    const debrisCount = GAME_DATA.CONFIG.quality === "lite" ? Math.max(2, Math.floor(baseDebris * 0.5)) : baseDebris;
    for (let i = 0; i < debrisCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 65 + Math.random() * (radius * 4.5);
      pushParticle(state, {
        kind: i % 2 === 0 ? "debris" : "spark",
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: i % 2 === 0 ? 3 + Math.random() * 2.5 : 2 + Math.random() * 1.6,
        color: i % 3 === 0 ? "#fef08a" : i % 2 === 0 ? "#94a3b8" : color,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 18,
        age: 0,
        life: 0.28 + Math.random() * 0.34,
      });
    }

    const smokeCount = isLarge ? 5 : 3;
    for (let i = 0; i < smokeCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 12 + Math.random() * 28;
      pushParticle(state, {
        kind: "smoke",
        x: x + (Math.random() - 0.5) * radius * 0.5,
        y: y + (Math.random() - 0.5) * radius * 0.5,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd + 14,
        size: 5 + Math.random() * (radius * 0.28),
        color: "#1e293b",
        age: 0,
        life: 0.45 + Math.random() * 0.35,
      });
    }
  }

  function spawnDetachedBossPart(state, boss, pt) {
    if (!state.detachedParts) state.detachedParts = [];
    const px = boss.x + pt.def.offsetX;
    const py = boss.y + pt.def.offsetY;
    const side = pt.def.offsetX < 0 ? -1 : 1;
    const rig = boss.def.rig || {};
    const isWingPod = rig.wingPartKind === "wing_pod";
    state.detachedParts.push({
      x: px,
      y: py,
      vx: side * (58 + Math.random() * 44),
      vy: 36 + Math.random() * 32,
      rot: 0,
      vrot: side * (3.2 + Math.random() * 2.6),
      scale: 1.0,
      size: rig.wingPodSize || 58,
      side,
      cellCol: isWingPod ? (side < 0 ? 0 : 1) : 0,
      cellRow: isWingPod ? 0 : 1,
      age: 0,
      life: 1.35,
      smokeCd: 0,
      partId: pt.def.id,
    });
  }

  function spawnHitSparkSprite(state, x, y, scale = 1.0) {
    if (!state.hitSparkSprites) state.hitSparkSprites = [];
    if (state.hitSparkSprites.length >= 28) state.hitSparkSprites.shift();
    state.hitSparkSprites.push({
      x: x + (Math.random() - 0.5) * 8,
      y: y + (Math.random() - 0.5) * 8,
      rot: Math.random() * Math.PI * 2,
      scale: scale * (0.82 + Math.random() * 0.48),
      variant: Math.random() < 0.5 ? 2 : 3,
      age: 0,
      life: 0.13,
    });
  }

  function spawnHitSparks(state, x, y, color = "#fef08a") {
    spawnHitSparkSprite(state, x, y, 1.0);
    for (let i = 0; i < 4; i++) {
      const ang = Math.PI * 0.5 + (Math.random() - 0.5) * 2.4;
      const spd = 85 + Math.random() * 135;
      pushParticle(state, {
        kind: "spark",
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 1.8 + Math.random() * 1.2,
        color: i === 0 ? "#ffffff" : color,
        age: 0,
        life: 0.12 + Math.random() * 0.1,
      });
    }
  }

  // 기체별 고유 피격 이펙트 (파티클 상한선 maxParticles=150 준수)
  function spawnHitEffect(state, x, y, style, blastRadius = 0) {
    spawnHitSparkSprite(state, x, y, blastRadius > 0 ? 1.25 : 0.92);
    if (style === "spit_bolt" || style === "spit_core_bolt" || style === "spit_wing") {
      pushParticle(state, {
        kind: "cross_flash",
        x,
        y,
        vx: 0,
        vy: 0,
        size: style === "spit_core_bolt" ? 12 : 9,
        color: "#38bdf8",
        age: 0,
        life: 0.13,
      });
      for (let i = 0; i < 2; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 95 + Math.random() * 110;
        pushParticle(state, {
          kind: "spark",
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          size: 1.8,
          color: i === 0 ? "#ffffff" : "#7dd3fc",
          age: 0,
          life: 0.11,
        });
      }
      return;
    }
    if (style === "fortress_rocket" || style === "fortress_incendiary") {
      const ringR = blastRadius > 0 ? blastRadius : 16;
      pushParticle(state, {
        kind: "shock_ring",
        x,
        y,
        vx: 0,
        vy: 0,
        size: ringR,
        color: "#f97316",
        age: 0,
        life: 0.22,
      });
      spawnHitSparks(state, x, y, "#fb923c");
      return;
    }
    if (style === "valkyrie_spear" || style === "valkyrie_dual_spear" || style === "valkyrie_crescent" || style === "valkyrie_ring") {
      pushParticle(state, {
        kind: "energy_ring",
        x,
        y,
        vx: 0,
        vy: 0,
        size: style === "valkyrie_spear" || style === "valkyrie_dual_spear" ? 19 : 15,
        color: style === "valkyrie_crescent" ? "#38bdf8" : "#c084fc",
        age: 0,
        life: 0.19,
      });
      return;
    }
    if (style === "tempest_cutter" || style === "tempest_giga_cutter" || style === "tempest_blade" || style === "tempest_boomerang") {
      pushParticle(state, {
        kind: "cross_flash",
        x,
        y,
        vx: 0,
        vy: 0,
        size: style === "tempest_giga_cutter" || style === "tempest_boomerang" ? 13 : 9,
        color: "#10b981",
        age: 0,
        life: 0.14,
      });
      spawnHitSparks(state, x, y, "#34d399");
      return;
    }
    if (style === "crimson_flame" || style === "crimson_hellfire" || style === "crimson_orb") {
      pushParticle(state, {
        kind: "shock_ring",
        x,
        y,
        vx: 0,
        vy: 0,
        size: style === "crimson_hellfire" ? 20 : 14,
        color: "#f43f5e",
        age: 0,
        life: 0.18,
      });
      spawnHitSparks(state, x, y, "#fb7185");
      return;
    }
    // falcon 기본: 날카로운 황금 불꽃 스파크
    spawnHitSparks(state, x, y, "#facc15");
  }

  function emitDamageSmoke(state, x, y, dt, rate = 18) {
    if (Math.random() < dt * rate) {
      pushParticle(state, {
        kind: "smoke",
        x: x + (Math.random() - 0.5) * 12,
        y: y + (Math.random() - 0.5) * 10,
        vx: (Math.random() - 0.5) * 18,
        vy: 28 + Math.random() * 22,
        size: 4 + Math.random() * 3.5,
        color: "#1e293b",
        age: 0,
        life: 0.45 + Math.random() * 0.28,
      });
    }
    if (Math.random() < dt * (rate * 0.55)) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 65;
      pushParticle(state, {
        kind: "spark",
        x: x + (Math.random() - 0.5) * 10,
        y: y + (Math.random() - 0.5) * 8,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 1.8,
        color: Math.random() < 0.5 ? "#fef08a" : "#f97316",
        age: 0,
        life: 0.16 + Math.random() * 0.12,
      });
    }
  }

  function getComboMultiplier(combo) {
    if (combo >= 80) return 2.5;
    if (combo >= 50) return 2.0;
    if (combo >= 25) return 1.5;
    if (combo >= 10) return 1.2;
    return 1.0;
  }

  function clearEnemyBullets(state, radiusCenter = null, radius = Infinity, convertToStars = false, homingDelay = 0.1) {
    const kept = [];
    const rSq = radius * radius;
    let starCount = 0;
    for (let i = 0; i < state.enemyBullets.length; i++) {
      const b = state.enemyBullets[i];
      const shouldRemove =
        !radiusCenter || distSq(b.x, b.y, radiusCenter.x, radiusCenter.y) <= rSq;
      if (shouldRemove) {
        if (convertToStars && starCount < 60) {
          starCount += 1;
          state.items.push({
            type: "star",
            x: b.x,
            y: b.y,
            vx: (Math.random() - 0.5) * 65,
            vy: -55 - Math.random() * 45,
            homingDelay,
            bounces: 0,
            age: 0,
          });
        } else {
          pushParticle(state, {
            kind: "spark",
            x: b.x,
            y: b.y,
            vx: (Math.random() - 0.5) * 90,
            vy: (Math.random() - 0.5) * 90,
            size: 2.4,
            color: b.color || "#e0f2fe",
            age: 0,
            life: 0.24,
          });
        }
      } else {
        kept.push(b);
      }
    }
    state.enemyBullets = kept;
  }

  // ==================== 아이템 스폰 & 이동 ====================

  function spawnItem(state, type, x, y, popUp = false, extraOpts = null) {
    const cfg = GAME_DATA.CONFIG;
    const clampedX = clamp(x, 22, cfg.width - 22);
    const clampedY = clamp(y, 20, cfg.height - 40);

    if (type === "medal" || type === "hidden_medal") {
      state.items.push({
        type,
        x: clampedX,
        y: clampedY,
        vx: (Math.random() - 0.5) * 14,
        vy: type === "hidden_medal" ? 44 : 56,
        bounces: 0,
        age: type === "hidden_medal" ? 0 : Math.random() * cfg.medalCycle,
      });
      return;
    }

    // P / B 아이템: 화면 가장자리를 통통 튀며 떠다님
    const dirX = Math.random() < 0.5 ? -1 : 1;
    const item = {
      type,
      x: clampedX,
      y: clampedY,
      vx: extraOpts && extraOpts.vx !== undefined ? extraOpts.vx : dirX * (68 + Math.random() * 24),
      vy: extraOpts && extraOpts.vy !== undefined ? extraOpts.vy : popUp ? -115 : -55,
      bounces: 0,
      bounceLimit: extraOpts && extraOpts.bounceLimit ? extraOpts.bounceLimit : cfg.powerBounceLimit,
      isRecovery: !!(extraOpts && extraOpts.isRecovery),
      age: 0,
    };
    state.items.push(item);
  }

  // 정통 오락실 피격 격추 시 P 아이템 산개 드롭 (구석 갇힘 방지 & 1.4초 재출격 공백 유예)
  function spawnRecoveryPowerItems(state, x, y, count) {
    if (count <= 0) return;
    const cfg = GAME_DATA.CONFIG;
    const bounceLimit = (cfg.powerBounceLimit || 5) + 3;
    const nearLeft = x < 60;
    const nearRight = x > cfg.width - 60;
    const nearTop = y < 140;
    const inwardDir = nearLeft ? 1 : nearRight ? -1 : x < cfg.width * 0.5 ? 1 : -1;

    if (count === 1) {
      spawnItem(state, "power", x, y - 6, true, {
        vx: inwardDir * 74,
        vy: nearTop ? 36 : -118,
        isRecovery: true,
        bounceLimit,
      });
      return;
    }

    if (count >= 3) {
      // LV.5 격추 시 3개 산개 드롭 (좌·중·우)
      spawnItem(state, "power", x, y - 10, true, {
        vx: inwardDir * 16,
        vy: nearTop ? 30 : -132,
        isRecovery: true,
        bounceLimit,
      });
      spawnItem(state, "power", x - 12, y - 6, true, {
        vx: nearLeft ? 74 : -84,
        vy: nearTop ? 44 : -114,
        isRecovery: true,
        bounceLimit,
      });
      spawnItem(state, "power", x + 12, y - 6, true, {
        vx: nearRight ? -74 : 84,
        vy: nearTop ? 44 : -114,
        isRecovery: true,
        bounceLimit,
      });
      return;
    }

    // 2개 드롭: 구석이면 둘 다 중앙 방향으로 각도/속도 분리, 중앙부면 좌우 대칭 산개
    if (nearLeft || nearRight) {
      spawnItem(state, "power", x + inwardDir * 6, y - 8, true, {
        vx: inwardDir * 64,
        vy: nearTop ? 32 : -128,
        isRecovery: true,
        bounceLimit,
      });
      spawnItem(state, "power", x + inwardDir * 18, y - 4, true, {
        vx: inwardDir * 108,
        vy: nearTop ? 58 : -94,
        isRecovery: true,
        bounceLimit,
      });
    } else {
      spawnItem(state, "power", x - 10, y - 8, true, {
        vx: -78,
        vy: nearTop ? 36 : -120,
        isRecovery: true,
        bounceLimit,
      });
      spawnItem(state, "power", x + 10, y - 8, true, {
        vx: 78,
        vy: nearTop ? 36 : -120,
        isRecovery: true,
        bounceLimit,
      });
    }
  }

  // ==================== 플레이어 조작 & 사격 ====================

  function updatePlayer(state, dt, input) {
    const p = state.player;
    if (!p.alive) return;

    const cfg = GAME_DATA.CONFIG;
    p.propPhase += dt * (p.hyperTimer > 0 ? 58 : 38);
    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
    if (p.chargeHitCd > 0) p.chargeHitCd = Math.max(0, p.chargeHitCd - dt);
    if (p.overclockTimer > 0) p.overclockTimer = Math.max(0, p.overclockTimer - dt);
    if (p.falconSupportCd > 0) p.falconSupportCd = Math.max(0, p.falconSupportCd - dt);
    if (p.valkyrieDeflectCd > 0) p.valkyrieDeflectCd = Math.max(0, p.valkyrieDeflectCd - dt);
    if (p.tempestGuardCd > 0) p.tempestGuardCd = Math.max(0, p.tempestGuardCd - dt);
    if (p.tempestGuardHitCd > 0) p.tempestGuardHitCd = Math.max(0, p.tempestGuardHitCd - dt);
    p.tempestGuardAngle = (p.tempestGuardAngle || 0) + dt * (p.power >= 5 ? 6.2 : 4.6);

    // 포트리스-B 고유 능력: 18초 자동 재생 리액티브 아머 쉴드
    if (p.shipDef.id === "fortress" && !p.armShieldReady && p.respawnState === "active") {
      p.armShieldTimer = Math.max(0, (p.armShieldTimer || 0) - dt);
      if (p.armShieldTimer <= 0) {
        p.armShieldReady = true;
        if (AUDIO.playShieldBlock) AUDIO.playShieldBlock();
        else AUDIO.playChargeReady();
        state.novaRings.push({ x: p.x, y: p.y, maxRadius: 46, age: 0, life: 0.28, color: "#84cc16" });
        addFloatingText(state, p.x, p.y - 26, "ARMOR SHIELD UP!", "#a3e635");
      }
    }

    // 1) 오락실 피격 격추 공백("dead", 0.75s): 기체 부재, 사격·이동·충돌·획득 비활성화
    if (p.respawnState === "dead") {
      p.respawnTimer -= dt;
      if (p.respawnTimer <= 0) {
        if (p.lives > 0) {
          p.respawnState = "entering";
          p.respawnTimer = 0.65;
          p.x = cfg.width * 0.5;
          p.y = cfg.height + 44;
          p.vx = 0;
          p.vy = 0;
          p.bank = 0;
          p.invuln = 2.65;
          // 오락실 재보급 규칙: 폭탄이 기본 보유량(최소 2개)보다 적으면 2개까지 재보급
          const minBombs = Math.min(p.shipDef.stats.startBombs || 2, 2);
          if (p.bombs < minBombs) p.bombs = minBombs;
          const wm = p.shipDef.wingman;
          p.wingmen[0].x = p.x - wm.offsetX;
          p.wingmen[0].y = p.y + wm.offsetY + 12;
          p.wingmen[1].x = p.x + wm.offsetX;
          p.wingmen[1].y = p.y + wm.offsetY + 12;
          if (p.wingmen[2]) { p.wingmen[2].x = p.x - wm.offsetX * 1.45; p.wingmen[2].y = p.y + wm.offsetY + 22; }
          if (p.wingmen[3]) { p.wingmen[3].x = p.x + wm.offsetX * 1.45; p.wingmen[3].y = p.y + wm.offsetY + 22; }
          p.trails.left.length = 0;
          p.trails.right.length = 0;
          if (AUDIO.playRespawn) AUDIO.playRespawn();
        } else {
          p.alive = false;
          state.result = "gameover";
          if (AUDIO.stopBgm) AUDIO.stopBgm();
          AUDIO.playGameOver();
        }
      }
      return;
    }

    // 2) 새 기체 하단 출격 진입("entering", 0.65s): 무적, 조작/사격 잠금, 진입 경로 아이템 획득 가능
    if (p.respawnState === "entering") {
      p.respawnTimer -= dt;
      const prog = clamp(1 - p.respawnTimer / 0.65, 0, 1);
      const easeOut = 1 - Math.pow(1 - prog, 3);
      const startY = cfg.height + 44;
      const targetY = cfg.height - 115;
      p.x = cfg.width * 0.5;
      p.y = startY + (targetY - startY) * easeOut;
      p.bank *= 0.85;
      p.invuln = Math.max(p.invuln, 0.2);

      // 양 날개 끝 비행운 및 윙맨 추종
      const wingSpan = p.shipDef.id === "fortress" ? 21 : 18;
      if (p.trails) {
        for (let i = 0; i < p.trails.left.length; i++) p.trails.left[i].y += cfg.scrollSpeed * 2.4 * dt;
        for (let i = 0; i < p.trails.right.length; i++) p.trails.right[i].y += cfg.scrollSpeed * 2.4 * dt;
        p.trails.left.push({ x: p.x - wingSpan, y: p.y + 4 });
        p.trails.right.push({ x: p.x + wingSpan, y: p.y + 4 });
        if (p.trails.left.length > 10) p.trails.left.shift();
        if (p.trails.right.length > 10) p.trails.right.shift();
      }
      const wm = p.shipDef.wingman;
      p.wingmen[0].x += (p.x - wm.offsetX - p.wingmen[0].x) * Math.min(1, dt * 14);
      p.wingmen[0].y += (p.y + wm.offsetY - p.wingmen[0].y) * Math.min(1, dt * 14);
      p.wingmen[1].x += (p.x + wm.offsetX - p.wingmen[1].x) * Math.min(1, dt * 14);
      p.wingmen[1].y += (p.y + wm.offsetY - p.wingmen[1].y) * Math.min(1, dt * 14);
      if (p.wingmen[2]) {
        p.wingmen[2].x += (p.x - wm.offsetX * 1.45 - p.wingmen[2].x) * Math.min(1, dt * 14);
        p.wingmen[2].y += (p.y + wm.offsetY + 10 - p.wingmen[2].y) * Math.min(1, dt * 14);
      }
      if (p.wingmen[3]) {
        p.wingmen[3].x += (p.x + wm.offsetX * 1.45 - p.wingmen[3].x) * Math.min(1, dt * 14);
        p.wingmen[3].y += (p.y + wm.offsetY + 10 - p.wingmen[3].y) * Math.min(1, dt * 14);
      }

      if (p.respawnTimer <= 0) {
        p.respawnState = "active";
        p.respawnTimer = 0;
        p.y = targetY;
        p.invuln = cfg.invulnDuration || 2.0; // 진입 완료 직후 2.0초 추가 깜빡임 무적
      }
      return;
    }

    // 3) 스테이지 클리어 전진 가속 이탈 연출 (Phase 2: 0.65s ~ 1.85s)
    if (state.stageOutro && state.stageOutro.active && state.stageOutro.phase === 2) {
      const p2t = Math.max(0, state.stageOutro.timer - 0.65);
      const targetX = cfg.width * 0.5;
      const dx = (targetX - p.x) * Math.min(1, dt * 7.5);
      p.x += dx;
      const flySpeed = 220 + p2t * p2t * 1050;
      p.y -= flySpeed * dt;
      p.bank += (clamp(dx * 12, -0.7, 0.7) - p.bank) * Math.min(1, dt * 10);
      p.focused = false;

      const wingSpan = p.shipDef.id === "fortress" ? 21 : 18;
      if (p.trails) {
        for (let i = 0; i < p.trails.left.length; i++) p.trails.left[i].y += cfg.scrollSpeed * 3.2 * dt;
        for (let i = 0; i < p.trails.right.length; i++) p.trails.right[i].y += cfg.scrollSpeed * 3.2 * dt;
        p.trails.left.push({ x: p.x - wingSpan, y: p.y + 4 });
        p.trails.right.push({ x: p.x + wingSpan, y: p.y + 4 });
        if (p.trails.left.length > 14) p.trails.left.shift();
        if (p.trails.right.length > 14) p.trails.right.shift();
      }
      const wm = p.shipDef.wingman;
      p.wingmen[0].x += (p.x - wm.offsetX * 0.85 - p.wingmen[0].x) * Math.min(1, dt * 12);
      p.wingmen[0].y += (p.y + wm.offsetY + 6 - p.wingmen[0].y) * Math.min(1, dt * 12);
      p.wingmen[1].x += (p.x + wm.offsetX * 0.85 - p.wingmen[1].x) * Math.min(1, dt * 12);
      p.wingmen[1].y += (p.y + wm.offsetY + 6 - p.wingmen[1].y) * Math.min(1, dt * 12);
      if (p.wingmen[2]) {
        p.wingmen[2].x += (p.x - wm.offsetX * 1.35 - p.wingmen[2].x) * Math.min(1, dt * 12);
        p.wingmen[2].y += (p.y + wm.offsetY + 16 - p.wingmen[2].y) * Math.min(1, dt * 12);
      }
      if (p.wingmen[3]) {
        p.wingmen[3].x += (p.x + wm.offsetX * 1.35 - p.wingmen[3].x) * Math.min(1, dt * 12);
        p.wingmen[3].y += (p.y + wm.offsetY + 16 - p.wingmen[3].y) * Math.min(1, dt * 12);
      }
      return;
    }

    // v2.0 하이퍼 오버드라이브 지속시간 및 잔상(애프터이미지) 업데이트
    if (p.hyperTimer > 0) {
      p.hyperTimer = Math.max(0, p.hyperTimer - dt);
      if (Math.random() < dt * 24) {
        p.afterimages.push({ x: p.x, y: p.y, bank: p.bank, age: 0, life: 0.22 });
        if (p.afterimages.length > 8) p.afterimages.shift();
      }
      if (p.hyperTimer <= 0) {
        p.hyperKills = 0;
        addFloatingText(state, p.x, p.y - 24, "HYPER END", "#94a3b8");
      }
    }
    if (p.afterimages && p.afterimages.length > 0) {
      for (let i = p.afterimages.length - 1; i >= 0; i--) {
        p.afterimages[i].age += dt;
        p.afterimages[i].y += cfg.scrollSpeed * 0.6 * dt;
        if (p.afterimages[i].age >= p.afterimages[i].life) p.afterimages.splice(i, 1);
      }
    }

    // 스테이지 출격 인트로: 하단 바깥에서 애프터버너를 뿜으며 진입
    const inIntroFly = state.intro && state.intro.active && state.intro.timer > state.intro.duration - 0.9;
    if (inIntroFly) {
      const flyProg = (state.intro.duration - state.intro.timer) / 0.9;
      const easeOut = 1 - Math.pow(1 - clamp(flyProg, 0, 1), 3);
      p.y = state.intro.startY + (state.intro.targetY - state.intro.startY) * easeOut;
      p.bank *= 0.85;
    } else {
      // 이동 계산 (PC 키보드 + 모바일 상대 드래그 동시 지원)
      let dx = 0;
      let dy = 0;
      const ocMoveMult = p.shipDef.id === "spit" && p.overclockTimer > 0 ? 1.12 : 1.0;
      const speed = p.shipDef.stats.moveSpeed * ocMoveMult * (input.slow ? cfg.slowMoveRatio : 1);

      if (input.moveX || input.moveY) {
        let mx = input.moveX;
        let my = input.moveY;
        const len = Math.hypot(mx, my);
        if (len > 1) {
          mx /= len;
          my /= len;
        }
        dx += mx * speed * dt;
        dy += my * speed * dt;
      }

      if (input.dragDx || input.dragDy) {
        const gain = input.dragGain || cfg.playerDragGain;
        dx += input.dragDx * gain;
        dy += input.dragDy * gain;
      }

      const prevX = p.x;
      const prevY = p.y;
      const bottomLimit = input.touchActive ? cfg.height - 58 : cfg.height - 48;

      if (input.targetX != null && input.targetY != null) {
        // 오프셋 추종 모드: 손가락 위쪽으로 기체를 띄워 시야 가림 방지
        const tx = clamp(input.targetX, 18, cfg.width - 18);
        const ty = clamp(input.targetY, 38, bottomLimit);
        const follow = Math.min(1, dt * 26);
        p.x += (tx - p.x) * follow;
        p.y += (ty - p.y) * follow;
        dx = p.x - prevX;
        dy = p.y - prevY;
      } else {
        p.x = clamp(p.x + dx, 18, cfg.width - 18);
        p.y = clamp(p.y + dy, 38, bottomLimit);
      }

      // 약한 리드샷(예측 조준)용 플레이어 이동 속도 보간 추적
      const invDt = dt > 0.001 ? 1 / dt : 60;
      const rawVx = clamp((p.x - prevX) * invDt, -340, 340);
      const rawVy = clamp((p.y - prevY) * invDt, -340, 340);
      const velLerp = Math.min(1, dt * 10);
      p.vx = (p.vx || 0) + (rawVx - (p.vx || 0)) * velLerp;
      p.vy = (p.vy || 0) + (rawVy - (p.vy || 0)) * velLerp;

      // 좌우 이동량에 따른 뱅킹(기체 기울기) 부드럽게 보간
      const targetBank = clamp(dx / Math.max(0.001, speed * dt * 0.65), -1, 1);
      p.bank += (targetBank - p.bank) * Math.min(1, dt * 14);
      p.focused = !!input.slow;
      p.touchActive = !!input.touchActive;
    }

    // 양 날개 끝 얇은 비행운(윙팁 트레일) 갱신
    const wingSpan = p.shipDef.id === "fortress" ? 21 : 18;
    const effSpan = wingSpan * (1 - Math.abs(p.bank) * 0.22);
    const wingY = p.y + 4;
    if (p.trails) {
      for (let i = 0; i < p.trails.left.length; i++) p.trails.left[i].y += cfg.scrollSpeed * 2.1 * dt;
      for (let i = 0; i < p.trails.right.length; i++) p.trails.right[i].y += cfg.scrollSpeed * 2.1 * dt;
      p.trails.left.push({ x: p.x - effSpan, y: wingY });
      p.trails.right.push({ x: p.x + effSpan, y: wingY });
      if (p.trails.left.length > 10) p.trails.left.shift();
      if (p.trails.right.length > 10) p.trails.right.shift();
    }

    // v3.0 포트리스-B 아머드 모드 변신 돌격 지속
    if (p.armoredModeTimer > 0) {
      p.armoredModeTimer = Math.max(0, p.armoredModeTimer - dt);
      p.invuln = Math.max(p.invuln, 0.2);
      p.armoredShotTimer -= dt;
      if (p.armoredShotTimer <= 0) {
        p.armoredShotTimer = 0.095;
        const fan = [-35, -18, 0, 18, 35];
        fan.forEach((deg) => {
          const rad = deg * DEG2RAD;
          state.playerBullets.push({
            kind: "shell",
            style: "fortress_thermobaric",
            x: p.x + Math.sin(rad) * 18,
            y: p.y - 16,
            vx: Math.sin(rad) * 560,
            vy: -Math.cos(rad) * 560,
            dmg: 10,
            radius: 6,
            color: "#ef4444",
            blastRadius: 24,
            fromBomb: true,
          });
        });
      }
    }

    // 윙맨 부드러운 추종 (WIDE / FOCUS / AUTO FOCUS / HYPER OVERDRIVE 포메이션, 최대 4기)
    const wm = p.shipDef.wingman;
    const lvl = p.shipDef.levels[clamp(p.power - 1, 0, p.shipDef.levels.length - 1)];
    const activeWings = p.hyperTimer > 0 ? Math.max(lvl.wingmen || 0, 2) : lvl.wingmen || 0;
    const hasMidBoss = state.enemies.some((e) => !e.dead && e.def.isMidBoss);
    const fMode = state.wingFormationMode || "auto";
    p.formationFocused =
      p.focused || fMode === "focus" || (fMode === "auto" && (!!state.boss || hasMidBoss));

    const targets = [];
    if (p.shipDef.id === "valkyrie") {
      // 발키리-X: 기체 주위 공전 오비트 드론 (LV.2=2기, LV.3=3기, LV.4=4기)
      const count = Math.max(2, activeWings);
      const orbR = p.formationFocused ? 20 : 30;
      const orbRY = p.formationFocused ? 14 : 21;
      for (let i = 0; i < 4; i++) {
        const ang = state.stageTime * 3.8 + (Math.PI * 2 * (i % count)) / count;
        targets.push({
          x: p.x + Math.cos(ang) * orbR,
          y: p.y + Math.sin(ang) * orbRY - (p.formationFocused ? 8 : 2),
        });
      }
    } else if (p.hyperTimer > 0) {
      const count = Math.max(2, activeWings);
      for (let i = 0; i < 4; i++) {
        const orbAng = state.stageTime * 5.2 + (Math.PI * 2 * (i % count)) / count;
        targets.push({
          x: p.x + Math.cos(orbAng) * 32,
          y: p.y + Math.sin(orbAng) * 20 - 4,
        });
      }
    } else if (p.formationFocused) {
      // 집중 대형(FOCUS): 기체 전방 좁은 각도로 밀집
      targets.push(
        { x: p.x - wm.offsetX * 0.44, y: p.y - 12 },
        { x: p.x + wm.offsetX * 0.44, y: p.y - 12 },
        { x: p.x - wm.offsetX * 0.82, y: p.y - 2 },
        { x: p.x + wm.offsetX * 0.82, y: p.y - 2 }
      );
    } else {
      // 확산 대형(WIDE): 좌우로 넓게 전개 (V자 4기 편대)
      targets.push(
        { x: p.x - wm.offsetX * 0.88, y: p.y + wm.offsetY },
        { x: p.x + wm.offsetX * 0.88, y: p.y + wm.offsetY },
        { x: p.x - wm.offsetX * 1.56, y: p.y + wm.offsetY + 11 },
        { x: p.x + wm.offsetX * 1.56, y: p.y + wm.offsetY + 11 }
      );
    }

    for (let i = 0; i < 4; i++) {
      if (!p.wingmen[i]) p.wingmen[i] = { x: targets[i].x, y: targets[i].y };
      p.wingmen[i].x += (targets[i].x - p.wingmen[i].x) * Math.min(1, dt * 13);
      p.wingmen[i].y += (targets[i].y - p.wingmen[i].y) * Math.min(1, dt * 13);
    }

    if (inIntroFly) return;

    // v8.0 발키리-X 고유 능력: 집중(FOCUS/SHIFT) 시 위상 디플렉터 (2.4초마다 근접 적탄 1발 소멸 + 차지 4%)
    if (p.shipDef.id === "valkyrie" && (p.focused || p.formationFocused) && p.valkyrieDeflectCd <= 0 && state.enemyBullets.length > 0) {
      const defRSq = 38 * 38;
      for (let bi = state.enemyBullets.length - 1; bi >= 0; bi--) {
        const eb = state.enemyBullets[bi];
        if (distSq(eb.x, eb.y, p.x, p.y) <= defRSq) {
          state.enemyBullets.splice(bi, 1);
          p.valkyrieDeflectCd = cfg.valkyrieDeflectCd || 2.4;
          addCharge(state, 4);
          if (AUDIO.playShieldBlock) AUDIO.playShieldBlock();
          state.novaRings.push({ x: eb.x, y: eb.y, maxRadius: 28, age: 0, life: 0.22, color: "#c084fc" });
          addFloatingText(state, p.x, p.y - 24, "PHASE NULL +4%", "#e879f9");
          break;
        }
      }
    }

    // v8.0 템페스트-V 고유 능력: LV.3+ 공전 블레이드 가드 (근접 적 절단 + 2.2초마다 적탄 1발 황금별 변환)
    if (p.shipDef.id === "tempest" && lvl.bladeGuardCount > 0) {
      const bCount = lvl.bladeGuardCount;
      const guardR = p.power >= 5 ? 32 : 28;
      let cutDone = false;
      let hitDone = false;
      for (let bi = 0; bi < bCount; bi++) {
        const ang = (p.tempestGuardAngle || 0) + (Math.PI * 2 * bi) / bCount;
        const bx = p.x + Math.cos(ang) * guardR;
        const by = p.y + Math.sin(ang) * guardR;
        if (!cutDone && p.tempestGuardCd <= 0 && state.enemyBullets.length > 0) {
          for (let ei = state.enemyBullets.length - 1; ei >= 0; ei--) {
            const eb = state.enemyBullets[ei];
            if (distSq(eb.x, eb.y, bx, by) <= 18 * 18) {
              state.enemyBullets.splice(ei, 1);
              state.items.push({ type: "star", x: eb.x, y: eb.y, vx: (Math.random() - 0.5) * 45, vy: -50, homingDelay: 0.08, bounces: 0, age: 0 });
              p.tempestGuardCd = cfg.tempestGuardCd || 2.2;
              if (AUDIO.playShieldBlock) AUDIO.playShieldBlock();
              spawnHitEffect(state, bx, by, "tempest_blade", 0);
              addFloatingText(state, bx, by - 14, "BLADE CUT!", "#34d399");
              cutDone = true;
              break;
            }
          }
        }
        if (!hitDone && p.tempestGuardHitCd <= 0) {
          for (let ei = state.enemies.length - 1; ei >= 0; ei--) {
            const e = state.enemies[ei];
            if (!e || e.dead) continue;
            const hr = 14 + e.radius;
            if (distSq(e.x, e.y, bx, by) <= hr * hr) {
              p.tempestGuardHitCd = 0.14;
              spawnHitEffect(state, bx, by, "tempest_blade", 0);
              damageEnemy(state, e, ei, p.power >= 5 ? 24 : 15, true);
              hitDone = true;
              break;
            }
          }
        }
      }
    }

    // 기본 무기 자동 연사 (하이퍼 오버드라이브 + 스핏 오버클럭 시 연사 가속)
    const hyperRateMult = p.hyperTimer > 0 ? cfg.hyperFireRateMult || 0.72 : 1.0;
    const ocRateMult = p.shipDef.id === "spit" && p.overclockTimer > 0 ? 0.85 : 1.0;
    const effRateMult = hyperRateMult * ocRateMult;
    p.fireTimer -= dt;
    if (p.fireTimer <= 0) {
      p.fireTimer += lvl.fireRate * effRateMult;
      firePrimary(state, p, lvl);
    }

    // 스핏-Z LV.4(2줄) / LV.5(초극태 3줄 프리즘) 연속 플라즈마 레이저
    if (p.shipDef.id === "spit" && lvl.continuousLaserDmg) {
      let impactY = 0;
      let hitTarget = null;
      let hitTargetKind = null;
      let hitPartIdx = -1;
      const beamHalfW = lvl.prismLaser ? 21 : 11;

      for (let i = 0; i < state.enemies.length; i++) {
        const e = state.enemies[i];
        if (!e || e.dead || e.y >= p.y - 14) continue;
        if (Math.abs(e.x - p.x) <= beamHalfW + e.radius && e.y > impactY) {
          impactY = e.y;
          hitTarget = e;
          hitTargetKind = "enemy";
        }
      }
      if (state.boss && state.boss.state === "fight" && !state.boss.submerged && state.boss.y < p.y - 14) {
        const boss = state.boss;
        let partHit = -1;
        if (boss.phase === 1) {
          for (let k = 0; k < boss.parts.length; k++) {
            const pt = boss.parts[k];
            if (!pt.alive) continue;
            const px = boss.x + pt.def.offsetX;
            const py = boss.y + pt.def.offsetY;
            if (Math.abs(px - p.x) <= beamHalfW + pt.def.radius && py > impactY) {
              impactY = py;
              partHit = k;
            }
          }
        }
        if (partHit >= 0) {
          hitTarget = boss;
          hitTargetKind = "boss";
          hitPartIdx = partHit;
        } else if (Math.abs(boss.x - p.x) <= beamHalfW + boss.def.width * 0.4 && boss.y > impactY) {
          impactY = boss.y + boss.def.height * 0.2;
          hitTarget = boss;
          hitTargetKind = "boss";
          hitPartIdx = -1;
        }
      }
      p.spitLaserEndY = impactY;

      p.spitLaserTimer -= dt;
      if (p.spitLaserTimer <= 0) {
        p.spitLaserTimer += (lvl.continuousLaserTick || 0.1) * effRateMult;
        const laserDmg = p.hyperTimer > 0 ? Math.round(lvl.continuousLaserDmg * 1.32) : lvl.continuousLaserDmg;
        if (hitTargetKind === "enemy" && hitTarget) {
          spawnHitEffect(state, hitTarget.x, hitTarget.y, "spit_core_bolt", 0);
          triggerChainLightning(state, hitTarget, laserDmg * 0.42, lvl.chainCount || 4);
          damageEnemy(state, hitTarget, -1, laserDmg, true);
        } else if (hitTargetKind === "boss" && hitTarget) {
          spawnHitEffect(state, p.x, impactY, "spit_core_bolt", 0);
          p.spitBossShockCount = (p.spitBossShockCount || 0) + 1;
          let totalTickDmg = laserDmg;
          if (p.spitBossShockCount % 4 === 0) {
            totalTickDmg += lvl.prismLaser ? 30 : 18;
            state.lightningArcs.push({
              x1: p.x + (Math.random() - 0.5) * 28,
              y1: impactY + 18,
              x2: hitTarget.x + (Math.random() - 0.5) * 44,
              y2: hitTarget.y,
              age: 0,
              life: 0.16,
              color: "#38bdf8",
            });
            if (AUDIO.playLightning) AUDIO.playLightning();
          }
          damageBoss(state, totalTickDmg, hitPartIdx, true, false);
        }
      }
    } else {
      p.spitLaserEndY = 0;
    }

    // 크림슨-R LV.4 / LV.5(헬파이어 3갈래) 연속 드래곤 화염 방사
    if (p.shipDef.id === "crimson" && lvl.flameBreathDmg) {
      const maxLen = lvl.hellfireBreath ? 285 : 215;
      const topLimit = Math.max(0, p.y - 16 - maxLen);
      const flameHalfW = (lvl.flameBreathWidth || 28) * 0.5;
      p.crimsonFlameEndY = topLimit;
      p.crimsonFlameTimer -= dt;
      if (p.crimsonFlameTimer <= 0) {
        p.crimsonFlameTimer += (lvl.flameBreathTick || 0.1) * effRateMult;
        const baseFlameDmg = p.hyperTimer > 0 ? Math.round(lvl.flameBreathDmg * 1.32) : lvl.flameBreathDmg;
        const pbDistSq = (cfg.crimsonPointBlankDist || 120) * (cfg.crimsonPointBlankDist || 120);
        const pbMult = cfg.crimsonPointBlankMult || 1.35;
        const snapshot = state.enemies.slice();
        for (let i = snapshot.length - 1; i >= 0; i--) {
          const e = snapshot[i];
          if (!e || e.dead || e.y >= p.y - 10 || e.y < topLimit) continue;
          const coneBonus = ((p.y - e.y) / maxLen) * (lvl.hellfireBreath ? 22 : 12);
          if (Math.abs(e.x - p.x) <= flameHalfW + coneBonus + e.radius) {
            const isClose = distSq(p.x, p.y, e.x, e.y) <= pbDistSq;
            const dmg = isClose ? baseFlameDmg * pbMult : baseFlameDmg;
            e.burnTimer = cfg.crimsonBurnDuration || 2.4;
            e.burnDps = lvl.hellfireBreath ? 28 : 18;
            spawnHitEffect(state, e.x, e.y, "crimson_hellfire", 0);
            damageEnemy(state, e, -1, dmg, true);
          }
        }
        if (state.boss && state.boss.state === "fight" && !state.boss.submerged && state.boss.y < p.y - 10 && state.boss.y + state.boss.def.height * 0.4 >= topLimit) {
          const boss = state.boss;
          if (Math.abs(boss.x - p.x) <= flameHalfW + boss.def.width * 0.45) {
            const isClose = distSq(p.x, p.y, boss.x, boss.y) <= (pbDistSq * 1.4);
            const dmg = isClose ? baseFlameDmg * pbMult : baseFlameDmg;
            spawnHitEffect(state, p.x, Math.max(topLimit, boss.y + 12), "crimson_hellfire", 0);
            damageBoss(state, dmg, -1, true, false);
          }
        }
      }
    } else {
      p.crimsonFlameEndY = 0;
    }

    // 윙맨 자동 연사 (LV.2=2기, LV.3 발키리=3기, LV.4=4기, LV.5=오버드라이브 4기)
    if (activeWings >= 2) {
      p.wingTimer -= dt;
      if (p.wingTimer <= 0) {
        const wingOd = !!lvl.wingOverdrive;
        p.wingTimer += wm.fireRate * (p.hyperTimer > 0 ? 0.68 : p.formationFocused ? 0.85 : 1.0) * (wingOd ? 0.78 : 1.0) * ocRateMult;
        p.wingShotCount = (p.wingShotCount || 0) + 1;
        const shipId = p.shipDef.id;
        const rocketPeriod = wingOd ? 2 : 3;
        const isFalconMiniRocket = shipId === "falcon" && p.wingShotCount % rocketPeriod === 0;
        const wingStyle = isFalconMiniRocket
          ? "falcon_mini_rocket"
          : shipId === "spit"
          ? "spit_wing"
          : p.shipDef.wingStyle || "falcon_wing";

        for (let i = 0; i < activeWings; i++) {
          const wx = p.wingmen[i].x;
          const wy = p.wingmen[i].y - 8;
          let vx = 0;
          let vy = -(isFalconMiniRocket ? wm.speed * 0.92 : wm.speed);

          // 스핏-Z 자동 조준 레이저 비트: 가장 가까운 적을 향해 조준 발사
          if (shipId === "spit") {
            const tgt = findNearestTarget(state, wx, wy);
            if (tgt && tgt.y < wy + 20) {
              const ang = Math.atan2(tgt.y - wy, tgt.x - wx);
              vx = Math.cos(ang) * wm.speed;
              vy = Math.sin(ang) * wm.speed;
            }
          }

          const baseWingDmg = wingOd ? wm.dmg * 1.38 : wm.dmg;
          state.playerBullets.push({
            kind: "wing",
            style: wingStyle,
            x: wx,
            y: wy,
            baseX: wx,
            wavePhase: i * Math.PI * 0.5,
            waveAmp: shipId === "valkyrie" ? 7 : 0,
            waveFreq: 16,
            age: 0,
            vx,
            vy,
            dmg: p.hyperTimer > 0 ? Math.round(baseWingDmg * 1.35) : baseWingDmg,
            radius: isFalconMiniRocket ? 4.8 : wingOd || p.hyperTimer > 0 ? 4.2 : 3,
            color: p.hyperTimer > 0 ? "#fde047" : p.shipDef.accent,
            blastRadius: isFalconMiniRocket || shipId === "fortress" ? (wingOd ? 18 : 14) : shipId === "crimson" && wingOd ? 14 : 0,
            chainLightning: shipId === "spit" && wingOd,
            chainCount: shipId === "spit" && wingOd ? 2 : 0,
            isCrimson: shipId === "crimson",
            burnChance: shipId === "crimson" && wingOd ? 0.45 : 0,
          });
        }
      }
    }

    if (input.triggerCharge) triggerChargeShot(state);
    if (input.triggerBomb) triggerBomb(state);
  }

  function triggerChainLightning(state, sourceEnemy, chainDmg, maxJumps = 3) {
    if (!sourceEnemy) return;
    let jumps = 0;
    const rangeSq = 105 * 105;
    for (let i = 0; i < state.enemies.length && jumps < maxJumps; i++) {
      const other = state.enemies[i];
      if (!other || other === sourceEnemy || other.dead || other.hp <= 0) continue;
      if (distSq(sourceEnemy.x, sourceEnemy.y, other.x, other.y) <= rangeSq) {
        jumps += 1;
        state.lightningArcs.push({
          x1: sourceEnemy.x,
          y1: sourceEnemy.y,
          x2: other.x,
          y2: other.y,
          age: 0,
          life: 0.14,
          color: "#7dd3fc",
        });
        damageEnemy(state, other, -1, chainDmg, false);
      }
    }
    if (jumps > 0 && AUDIO.playLightning) AUDIO.playLightning();
  }

  function spawnFortressShrapnel(state, x, y, count, dmg) {
    for (let s = 0; s < count; s++) {
      const ang = -Math.PI * 0.5 + (s - (count - 1) * 0.5) * 0.85 + (Math.random() - 0.5) * 0.25;
      const spd = 290;
      state.playerBullets.push({
        kind: "shrapnel",
        style: "fortress_shrapnel",
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        dmg,
        radius: 3.2,
        color: "#fb923c",
        blastRadius: 0,
        age: 0,
        maxLife: 0.24,
      });
    }
  }

  function firePrimary(state, p, lvl) {
    p.primaryShotCount = (p.primaryShotCount || 0) + 1;
    const angles = lvl.angles;
    const offsets = lvl.offsetsX;
    const pairs = [];

    if (angles.length === offsets.length) {
      for (let i = 0; i < angles.length; i++) {
        pairs.push({ ang: angles[i], ox: offsets[i] });
      }
    } else if (angles.length === 1) {
      for (let i = 0; i < offsets.length; i++) {
        pairs.push({ ang: angles[0], ox: offsets[i] });
      }
    } else {
      for (let i = 0; i < angles.length; i++) {
        pairs.push({ ang: angles[i], ox: offsets[0] || 0 });
      }
    }

    const shipId = p.shipDef.id;
    const isExplosive = !!lvl.blastRadius;
    const isHyper = p.hyperTimer > 0;
    const muzzleStyle =
      shipId === "spit"
        ? "spit_spark"
        : shipId === "fortress"
        ? "fortress_blast"
        : shipId === "valkyrie"
        ? "valkyrie_muzzle"
        : "falcon_muzzle";

    for (let i = 0; i < pairs.length; i++) {
      const rad = pairs[i].ang * DEG2RAD;
      const bx = p.x + pairs[i].ox;
      const by = p.y - 16;

      let bulletStyle = p.shipDef.bulletStyle || "falcon_tracer";
      let curvedCrescent = false;
      let pierceLeft = 0;
      let resonanceBlast = 0;
      let bouncesLeft = 0;
      if (shipId === "falcon" && p.power >= 3) {
        bulletStyle = "falcon_ap";
      } else if (shipId === "spit" && p.power >= 3) {
        bulletStyle = p.power >= 5 && Math.abs(pairs[i].ang) <= 4 ? "spit_core_bolt" : "spit_electric";
      } else if (shipId === "fortress" && lvl.thermobaric) {
        bulletStyle = "fortress_thermobaric";
      } else if (shipId === "valkyrie") {
        if (Math.abs(pairs[i].ang) <= 3.5) {
          bulletStyle = p.power >= 4 ? "valkyrie_dual_spear" : "valkyrie_spear";
          pierceLeft = lvl.pierceCount || 0;
          resonanceBlast = lvl.resonanceBlast || 0;
        } else {
          bulletStyle = "valkyrie_crescent";
          curvedCrescent = !!lvl.curvedCrescent;
        }
      } else if (shipId === "tempest") {
        bulletStyle = p.power >= 5 ? "tempest_giga_cutter" : "tempest_cutter";
      } else if (shipId === "crimson") {
        bulletStyle = p.power >= 5 ? "crimson_hellfire" : "crimson_flame";
        if (lvl.ricochetOuter && Math.abs(pairs[i].ang) >= 12) {
          bouncesLeft = lvl.ricochetOuter;
        }
      }

      state.playerBullets.push({
        kind: isExplosive ? "shell" : "normal",
        style: bulletStyle,
        x: bx,
        y: by,
        vx: Math.sin(rad) * lvl.speed,
        vy: -Math.cos(rad) * lvl.speed,
        speed: lvl.speed,
        dmg: isHyper ? Math.round(lvl.dmg * 1.32) : lvl.dmg,
        radius: isExplosive ? (lvl.thermobaric ? (p.power >= 5 ? 8.2 : 7) : isHyper ? 6 : 5) : isHyper || p.power >= 5 ? 4.8 : 3.5,
        color: isHyper ? "#fde047" : lvl.thermobaric ? "#ef4444" : isExplosive ? "#f97316" : p.shipDef.accent,
        blastRadius: lvl.blastRadius || 0,
        burnBulletsRadius: lvl.burnBulletsRadius || 0,
        chainLightning: !!lvl.chainLightning,
        chainCount: lvl.chainCount || 2,
        shrapnelCount: lvl.shrapnelCount || 0,
        shrapnelDmg: lvl.shrapnelDmg || 0,
        curvedCrescent,
        pierceLeft,
        resonanceBlast,
        bouncesLeft,
        isCrimson: shipId === "crimson",
        burnChance: lvl.burnChance || 0,
        hitIds: pierceLeft > 0 ? new Set() : null,
      });

      // 포구 총구 화염 (기체별 고유 머즐 플래시)
      if (i < 3) {
        state.muzzleFlashes.push({
          style: muzzleStyle,
          x: bx,
          y: by - 1,
          size: isExplosive ? 8.2 : shipId === "spit" ? 6.4 : 5.4,
          color:
            shipId === "spit"
              ? "#7dd3fc"
              : shipId === "valkyrie"
              ? "#e879f9"
              : shipId === "tempest"
              ? "#34d399"
              : shipId === "crimson"
              ? "#fb7185"
              : isExplosive
              ? "#fb923c"
              : "#fef08a",
          age: 0,
          life: 0.055,
        });
      }
    }

    // 팔콘-P LV.3 유도 미니 미사일 / LV.4 2연장 / LV.5 3연장 네이팜 로켓 + 잔불 장판
    if (shipId === "falcon" && lvl.bonusMissileDmg && p.primaryShotCount % (lvl.bonusMissileEvery || 2) === 0) {
      const side = p.primaryShotCount % 4 === 0 ? -1 : 1;
      state.playerBullets.push({
        kind: "rocket",
        style: "falcon_mini_rocket",
        x: p.x + side * 14,
        y: p.y - 8,
        vx: side * 80,
        vy: -360,
        speed: 440,
        turnRate: 6.5,
        dmg: isHyper ? Math.round(lvl.bonusMissileDmg * 1.32) : lvl.bonusMissileDmg,
        radius: 4.5,
        color: "#f97316",
        blastRadius: 18,
        age: 0,
        fromPrimary: true,
      });
    } else if (shipId === "falcon" && lvl.napalmRocketDmg && p.primaryShotCount % (lvl.napalmRocketEvery || 3) === 0) {
      const launchOffsets = lvl.napalmTriShot ? [-22, 0, 22] : [-16, 16];
      launchOffsets.forEach((ox) => {
        state.playerBullets.push({
          kind: "rocket",
          style: "falcon_napalm_rocket",
          x: p.x + ox,
          y: p.y - 8,
          vx: ox * 4.2,
          vy: -405,
          speed: lvl.napalmTriShot ? 510 : 470,
          turnRate: 6.2,
          dmg: isHyper ? Math.round(lvl.napalmRocketDmg * 1.32) : lvl.napalmRocketDmg,
          radius: lvl.napalmTriShot ? 6.0 : 5.2,
          color: "#ef4444",
          blastRadius: lvl.napalmTriShot ? 32 : 24,
          napalmEmber: !!lvl.napalmEmber,
          age: 0,
          fromPrimary: true,
        });
      });
    }

    // 템페스트-V LV.3~5: 왕복 부메랑 디스크 (LV.5 기가 3발)
    if (shipId === "tempest" && lvl.boomerangDmg && p.primaryShotCount % (lvl.boomerangEvery || 3) === 0) {
      const bOffsets = lvl.gigaBoomerang ? [-22, 0, 22] : [-16, 16];
      bOffsets.forEach((ox) => {
        state.playerBullets.push({
          kind: "boomerang",
          style: "tempest_boomerang",
          x: p.x + ox,
          y: p.y - 14,
          vx: ox * 5.2,
          vy: lvl.gigaBoomerang ? -540 : -470,
          dmg: isHyper ? Math.round(lvl.boomerangDmg * 1.32) : lvl.boomerangDmg,
          radius: lvl.gigaBoomerang ? 13 : 9.5,
          color: "#10b981",
          age: 0,
          maxLife: 1.45,
          giga: !!lvl.gigaBoomerang,
          hitCooldowns: new Map(),
          bossHitCd: 0,
        });
      });
    }

    // 팔콘-P 개성 연출: 기체 양옆으로 아주 작은 금색 탄피가 포물선으로 튕겨 나감 (과밀 시 생략)
    if (shipId === "falcon" && state.particles.length < (GAME_DATA.CONFIG.maxParticles || 150) - 24) {
      for (let side = -1; side <= 1; side += 2) {
        pushParticle(state, {
          kind: "casing",
          x: p.x + side * 8,
          y: p.y - 2,
          vx: side * (52 + Math.random() * 28),
          vy: -(24 + Math.random() * 20),
          size: 2.2,
          color: "#facc15",
          rot: Math.random() * Math.PI,
          vrot: side * (12 + Math.random() * 8),
          age: 0,
          life: 0.34,
        });
      }
    }

    AUDIO.playShoot(p.shipDef.id);
  }

  // ==================== 차지 샷 & 폭탄(지원 폭격) ====================

  function triggerChargeShot(state) {
    const p = state.player;
    const cfg = GAME_DATA.CONFIG;
    if (!p.alive || p.respawnState !== "active" || state.result) return false;
    if (state.stageOutro && state.stageOutro.active && state.stageOutro.phase >= 2) return false;
    if (p.charge < cfg.chargeMax) return false;

    // v2.0: 200% MAX 과충전 상태에서는 하이퍼 오버드라이브 발동!
    const hMax = cfg.hyperMax || 200;
    if (p.charge >= hMax && p.hyperTimer <= 0) {
      p.charge = 0;
      p.chargeReadyNotified = false;
      p.hyperReadyNotified = false;
      p.hyperTimer = cfg.hyperDuration || 6.5;
      p.hyperKills = 0;
      p.invuln = Math.max(p.invuln, 0.9);
      state.totalHyperUsed = (state.totalHyperUsed || 0) + 1;

      clearEnemyBullets(state, { x: p.x, y: p.y }, 165, true);
      state.novaRings.push({
        x: p.x,
        y: p.y,
        maxRadius: 165,
        age: 0,
        life: 0.45,
        color: "#fde047",
      });
      if (AUDIO.playHyperStart) AUDIO.playHyperStart();
      addHitstop(state, 0.045);
      addShake(state, 7, 0.35);
      addFlash(state, "#fde047", 0.38);
      addFloatingText(state, p.x, p.y - 34, "HYPER OVERDRIVE!", "#fde047");
      if (GAME_DATA.RADIO_COMMS && GAME_DATA.RADIO_COMMS.hyper) {
        pushRadio(state, GAME_DATA.RADIO_COMMS.hyper);
      }
      if (p.shipDef && p.shipDef.pilot) {
        state.pendingCutin = {
          type: "hyper",
          portrait: p.shipDef.pilot.portrait,
          kicker: `${p.shipDef.pilot.callsign} · 200% OVERDRIVE`,
          title: "HYPER OVERDRIVE!",
          quote: p.shipDef.pilot.hyperQuote,
          duration: 1.15,
        };
      }
      return true;
    }

    const cs = p.shipDef.chargeShot;
    p.charge = Math.max(0, p.charge - cfg.chargeMax);
    p.chargeReadyNotified = p.charge >= cfg.chargeMax;
    p.hyperReadyNotified = false;
    AUDIO.playChargeShot(cs.type);
    addShake(state, 5, 0.25);

    if (cs.type === "homing_rockets") {
      // 팔콘-P: 멀티 락온 미사일 (화면 적/보스 부위에 빨간 LOCK 표적 후 일제 유도)
      const lockTargets = [];
      for (let j = 0; j < state.enemies.length; j++) {
        const e = state.enemies[j];
        if (!e.dead && e.y > 0 && e.y < cfg.height - 40) {
          lockTargets.push({ x: e.x, y: e.y, ref: e });
        }
      }
      if (state.boss && state.boss.state === "fight" && !state.boss.submerged) {
        const boss = state.boss;
        if (boss.phase === 1) {
          boss.parts.forEach((pt) => {
            if (pt.alive) lockTargets.push({ x: boss.x + pt.def.offsetX, y: boss.y + pt.def.offsetY, boss, pt });
          });
        }
        lockTargets.push({ x: boss.x, y: boss.y, boss });
      }
      for (let k = 0; k < Math.min(cs.count, lockTargets.length); k++) {
        const lt = lockTargets[k];
        state.lockReticles.push({ x: lt.x, y: lt.y, ref: lt.ref || null, boss: lt.boss || null, pt: lt.pt || null, age: 0, life: 0.55 });
      }
      for (let i = 0; i < cs.count; i++) {
        const spread = -46 + (92 / Math.max(1, cs.count - 1)) * i;
        const rad = spread * DEG2RAD;
        state.playerBullets.push({
          kind: "rocket",
          x: p.x + Math.sin(rad) * 16,
          y: p.y - 10,
          vx: Math.sin(rad) * (cs.speed * 0.72),
          vy: -Math.cos(rad) * (cs.speed * 0.72),
          speed: cs.speed,
          turnRate: 8.2,
          dmg: cs.dmg,
          radius: 5.5,
          color: "#ef4444",
          blastRadius: 28,
          isChargeShot: true,
          age: 0,
        });
      }
      addFloatingText(state, p.x, p.y - 26, "MULTI LOCK-ON!", "#f87171");
    } else if (cs.type === "rail_pierce") {
      // 스핏-Z: 0.2초 차징 후 화면 세로 관통 초극태 레일건
      state.playerBeams.push({
        x: p.x,
        y: p.y - 16,
        width: cs.width,
        totalDmg: cs.dmg,
        chargeDelay: cs.chargeDelay || 0.2,
        duration: cs.duration,
        age: 0,
        tickTimer: 0,
        tickInterval: 0.075,
        ticksDone: 0,
        isChargeShot: true,
      });
      addFlash(state, "#38bdf8", 0.22);
      addFloatingText(state, p.x, p.y - 26, "HYPER RAILGUN!", "#38bdf8");
    } else if (cs.type === "flak_shell") {
      // 포트리스-B: 거대 기화 폭뢰 (135px 내 적탄 전부 소각 + 광역 대폭발)
      state.playerBullets.push({
        kind: "flak",
        x: p.x,
        y: p.y - 18,
        vx: 0,
        vy: -310,
        dmg: cs.dmg,
        radius: 10.5,
        flakRadius: cs.radius || 135,
        clearBullets: cs.clearBullets,
        color: "#f97316",
        isChargeShot: true,
        age: 0,
        detonateTime: 0.42,
      });
      addFloatingText(state, p.x, p.y - 26, "THERMOBARIC NUKE!", "#fb923c");
    } else if (cs.type === "singularity" || cs.type === "nova_burst") {
      // 발키리-X: 2초간 싱귤래리티 블랙홀 (적·적탄 흡인 지속 피해 후 대폭발)
      const bhY = Math.max(115, p.y - 140);
      state.blackHoles.push({
        x: p.x,
        y: bhY,
        radius: cs.radius || 135,
        duration: cs.duration || 2.0,
        totalDmg: cs.dmg,
        age: 0,
        tickTimer: 0,
        tickInterval: 0.16,
        ticksDone: 0,
        isChargeShot: true,
      });
      addFlash(state, "#c084fc", 0.26);
      addShake(state, 6, 0.32);
      addFloatingText(state, p.x, p.y - 26, "SINGULARITY!", "#e879f9");
    } else if (cs.type === "saw_cyclone") {
      // 템페스트-V: 초대형 회전 플라즈마 톱날 3발 왕복 사출 (적탄 절단 + 다단 관통)
      const offsets = [-36, 0, 36];
      offsets.forEach((ox, idx) => {
        state.sawCyclones.push({
          x: p.x + ox * 0.5,
          y: p.y - 18,
          vx: ox * 2.2,
          vy: idx === 1 ? -460 : -410,
          radius: cs.radius || 28,
          totalDmg: cs.dmg || 260,
          duration: cs.duration || 1.55,
          age: 0,
          tickTimer: 0,
          tickInterval: 0.12,
          isChargeShot: true,
        });
      });
      addFlash(state, "#10b981", 0.24);
      addShake(state, 6, 0.28);
      addFloatingText(state, p.x, p.y - 26, "SAW CYCLONE!", "#34d399");
    } else if (cs.type === "crimson_phoenix") {
      // 크림슨-R: 초대형 불사조 에너지 파동 전방 관통 돌진 (경로 적탄 전량 소각 + 보스 연타)
      state.phoenixWaves.push({
        x: p.x,
        y: p.y - 24,
        vy: -(cs.speed || 460),
        width: cs.width || 76,
        totalDmg: cs.dmg || 740,
        age: 0,
        tickTimer: 0,
        tickInterval: 0.08,
        hitBossCount: 0,
        isChargeShot: true,
      });
      addFlash(state, "#f43f5e", 0.30);
      addShake(state, 7, 0.34);
      addFloatingText(state, p.x, p.y - 26, "CRIMSON PHOENIX!", "#fb7185");
    }

    return true;
  }

  function triggerBomb(state) {
    const p = state.player;
    if (!p.alive || p.respawnState !== "active" || state.result) return false;
    if (state.stageOutro && state.stageOutro.active && state.stageOutro.phase >= 2) return false;
    if (p.bombs <= 0) return false;
    // 이미 폭탄 연출 중이면 중복 발동 방지
    if (state.bombs.length > 0) return false;

    const bombDef = p.shipDef.bomb;
    p.bombs -= 1;
    state.stageBombsUsed += 1;
    p.invuln = Math.max(p.invuln, bombDef.duration || GAME_DATA.CONFIG.bombInvulnDuration);

    AUDIO.playBomb();
    clearEnemyBullets(state);
    addHitstop(state, 0.045);
    addShake(state, 9, 0.7);
    const flashCol =
      bombDef.type === "orbital_grid" || bombDef.type === "orbital_beam"
        ? "#c084fc"
        : bombDef.type === "emp_storm"
        ? "#38bdf8"
        : bombDef.type === "armored_rush"
        ? "#f97316"
        : bombDef.type === "blade_tempest"
        ? "#10b981"
        : bombDef.type === "meteor_rain"
        ? "#f43f5e"
        : "#fef08a";
    const bombTitle =
      bombDef.type === "orbital_grid" || bombDef.type === "orbital_beam"
        ? "ORBITAL GRID STRIKE!"
        : bombDef.type === "emp_storm"
        ? "EMP TIME SLOW!"
        : bombDef.type === "armored_rush"
        ? "ARMORED MECHA RUSH!"
        : bombDef.type === "blade_tempest"
        ? "BLADE TEMPEST!"
        : bombDef.type === "meteor_rain"
        ? "METEOR STRIKE!"
        : "NAPALM CARPET STRIKE!";
    addFlash(state, flashCol, 0.45);
    addFloatingText(state, p.x, p.y - 30, bombTitle, flashCol);
    if (p.shipDef && p.shipDef.pilot) {
      state.pendingCutin = {
        type: "bomb",
        portrait: p.shipDef.pilot.portrait,
        kicker: `${p.shipDef.pilot.callsign} · SPECIAL BOMB`,
        title: bombTitle,
        quote: p.shipDef.pilot.bombQuote,
        duration: 1.0,
      };
    }

    const planes = [];
    if (bombDef.type === "ally_squadron") {
      const xs = [60, 120, 180, 240, 300];
      xs.forEach((px, idx) => {
        planes.push({
          x: px,
          y: GAME_DATA.CONFIG.height + 30 + Math.abs(idx - 2) * 26,
          vy: -430,
        });
      });
      // 2.5초간 지속되는 4개 구역 화염 장판 생성
      const zones = [
        { x: 95, y: 195 },
        { x: 265, y: 215 },
        { x: 180, y: 310 },
        { x: 180, y: 135 },
      ];
      zones.forEach((z) => {
        state.napalmZones.push({ x: z.x, y: z.y, radius: 66, age: 0, life: bombDef.duration || 2.5 });
      });
    } else if (bombDef.type === "emp_storm") {
      // 스핏-Z: EMP 번개 폭풍 + 2.5초 타임 슬로우(35%)
      state.empSlowTimer = Math.max(state.empSlowTimer || 0, bombDef.slowDuration || 2.5);
      if (AUDIO.playLightning) AUDIO.playLightning();
      for (let k = 0; k < 6; k++) {
        state.lightningArcs.push({
          x1: 30 + k * 60,
          y1: 0,
          x2: 40 + ((k * 73) % 280),
          y2: GAME_DATA.CONFIG.height - 80,
          age: 0,
          life: 0.45,
          color: "#38bdf8",
        });
      }
    } else if (bombDef.type === "armored_rush") {
      // 포트리스-B: 2.5초 아머드 모드 메카 변신 돌격
      p.armoredModeTimer = bombDef.duration || 2.5;
      p.armoredShotTimer = 0;
    } else if (bombDef.type === "blade_tempest") {
      // 템페스트-V: 전 화면 초음속 크로스 슬래시 폭풍 (적탄 전부 황금 별 변환)
      clearEnemyBullets(state, null, Infinity, true, 0.14);
      for (let s = 0; s < 6; s++) {
        state.bladeSlashes.push({
          x: 40 + Math.random() * (GAME_DATA.CONFIG.width - 80),
          y: 70 + Math.random() * (GAME_DATA.CONFIG.height - 160),
          angle: (Math.random() - 0.5) * Math.PI,
          len: 170 + Math.random() * 140,
          age: 0,
          life: 0.32,
          color: s % 2 === 0 ? "#10b981" : "#a7f3d0",
        });
      }
    } else if (bombDef.type === "meteor_rain") {
      // 크림슨-R: 성층권 붉은 운석 12발 순차 낙하
      const totalM = bombDef.count || 12;
      for (let m = 0; m < totalM; m++) {
        const tx = 44 + ((m * 97 + 35) % (GAME_DATA.CONFIG.width - 88));
        const ty = 80 + ((m * 131 + 40) % (GAME_DATA.CONFIG.height - 200));
        state.meteors.push({
          x: tx + 110,
          y: ty - 260,
          tx,
          ty,
          delay: m * 0.16,
          age: 0,
          travel: 0.34,
          impacted: false,
        });
      }
    } else if (bombDef.type === "orbital_grid" || bombDef.type === "orbital_beam") {
      // 발키리-X: 0.3초 X자·격자 조준선 후 궤도 광선 포격
    } else {
      [85, 180, 275].forEach((px, idx) => {
        planes.push({
          x: px,
          y: GAME_DATA.CONFIG.height + 45 + (idx === 1 ? 0 : 28),
          vy: -360,
        });
      });
    }

    state.bombs.push({
      type: bombDef.type,
      totalDmg: bombDef.dmg,
      duration: bombDef.duration,
      telegraph: bombDef.telegraph || 0,
      age: 0,
      tickTimer: bombDef.telegraph || 0,
      tickInterval: 0.25,
      ticksDone: 0,
      planes,
    });

    return true;
  }

  function updateBombs(state, dt) {
    const cfg = GAME_DATA.CONFIG;
    for (let i = state.bombs.length - 1; i >= 0; i--) {
      const b = state.bombs[i];
      b.age += dt;

      // 폭격 지속 중 적탄 계속 소거 (오비탈 그리드는 조준선 종료 후 소거, 템페스트는 황금별 변환)
      if (state.enemyBullets.length > 0 && b.age >= (b.telegraph || 0)) {
        clearEnemyBullets(state, null, Infinity, b.type === "blade_tempest");
      }

      // 지원 편대 이동
      for (let j = 0; j < b.planes.length; j++) {
        const pl = b.planes[j];
        pl.x += (pl.vx || 0) * dt;
        pl.y += (pl.vy || 0) * dt;
      }

      const activeDur = Math.max(0.25, b.duration - (b.telegraph || 0));
      const ticks = Math.max(1, Math.floor(activeDur / b.tickInterval));
      b.tickTimer -= dt;
      if (b.age >= (b.telegraph || 0) && b.tickTimer <= 0 && b.ticksDone < ticks) {
        b.tickTimer += b.tickInterval;
        b.ticksDone += 1;
        const tickDmg = b.totalDmg / ticks;

        if (b.type === "emp_storm") {
          for (let k = 0; k < 3; k++) {
            state.lightningArcs.push({
              x1: 30 + Math.random() * (cfg.width - 60),
              y1: 0,
              x2: 30 + Math.random() * (cfg.width - 60),
              y2: 120 + Math.random() * (cfg.height - 200),
              age: 0,
              life: 0.22,
              color: "#7dd3fc",
            });
          }
          if (AUDIO.playLightning) AUDIO.playLightning();
        } else if (b.type === "blade_tempest") {
          for (let k = 0; k < 4; k++) {
            state.bladeSlashes.push({
              x: 36 + Math.random() * (cfg.width - 72),
              y: 64 + Math.random() * (cfg.height - 150),
              angle: (Math.random() - 0.5) * Math.PI,
              len: 170 + Math.random() * 140,
              age: 0,
              life: 0.28,
              color: k % 2 === 0 ? "#10b981" : "#6ee7b7",
            });
          }
          if (AUDIO.playShieldBlock) AUDIO.playShieldBlock();
        } else if (b.type === "meteor_rain") {
          // 운석 폭발은 state.meteors에서 별도 연출 + 보스/광역 피해는 틱으로 안정 적용
          for (let k = 0; k < 2; k++) {
            const ex = 40 + Math.random() * (cfg.width - 80);
            const ey = 70 + Math.random() * (cfg.height - 180);
            spawnExplosion(state, ex, ey, 32 + Math.random() * 16, "#f43f5e");
          }
        } else {
          const blasts = b.type === "armored_rush" ? 5 : 4;
          const col = b.type === "orbital_grid" ? "#c084fc" : "#f97316";
          for (let k = 0; k < blasts; k++) {
            const ex = 36 + Math.random() * (cfg.width - 72);
            const ey = 65 + Math.random() * (cfg.height - 180);
            spawnExplosion(state, ex, ey, 24 + Math.random() * 14, col);
          }
        }
        addShake(state, 5, 0.16);

        // 모든 적 및 보스에 광역 피해 적용 (보스 대상 0.65 저항 배율 엄격 유지)
        damageAllEnemiesInArea(state, cfg.width * 0.5, cfg.height * 0.5, 999, tickDmg, false, 0.65);
      }

      if (b.age >= b.duration) {
        state.bombs.splice(i, 1);
      }
    }

    // 화염 장판(팔콘 네이팜 폭탄) 수명 & 적탄 소거
    if (state.napalmZones) {
      let nw = 0;
      for (let i = 0; i < state.napalmZones.length; i++) {
        const nz = state.napalmZones[i];
        nz.age += dt;
        clearEnemyBullets(state, { x: nz.x, y: nz.y }, nz.radius);
        if (nz.age < nz.life) state.napalmZones[nw++] = nz;
      }
      state.napalmZones.length = nw;
    }

    // v8.0 팔콘-P LV.4~5 네이팜 잔불 장판 (1.4초 지속 화염 피해 + 초근접 적탄 소각)
    if (state.flameZones && state.flameZones.length > 0) {
      let fw = 0;
      for (let i = 0; i < state.flameZones.length; i++) {
        const fz = state.flameZones[i];
        fz.age += dt;
        fz.tickTimer -= dt;
        clearEnemyBullets(state, { x: fz.x, y: fz.y }, fz.radius * 0.55);
        if (fz.tickTimer <= 0) {
          fz.tickTimer += 0.22;
          damageAllEnemiesInArea(state, fz.x, fz.y, fz.radius, fz.dmg, false, 0.75);
        }
        if (fz.age < fz.life) state.flameZones[fw++] = fz;
      }
      state.flameZones.length = fw;
    }

    // v8.0 템페스트-V 차지 샷: 소우 사이클론 (초대형 회전 톱날 왕복)
    if (state.sawCyclones && state.sawCyclones.length > 0) {
      const p = state.player;
      let sw = 0;
      for (let i = 0; i < state.sawCyclones.length; i++) {
        const sc = state.sawCyclones[i];
        sc.age += dt;
        // 전반부는 감속 전진, 후반부는 플레이어 쪽으로 빠르게 복귀
        if (sc.age < sc.duration * 0.52) {
          sc.vy += 640 * dt;
          sc.vx *= Math.pow(0.25, dt);
        } else if (p && p.alive) {
          const ang = Math.atan2(p.y - sc.y, p.x - sc.x);
          sc.vx += (Math.cos(ang) * 440 - sc.vx) * Math.min(1, dt * 6);
          sc.vy += (Math.sin(ang) * 440 - sc.vy) * Math.min(1, dt * 6);
        }
        sc.x = clamp(sc.x + sc.vx * dt, 16, cfg.width - 16);
        sc.y += sc.vy * dt;
        clearEnemyBullets(state, { x: sc.x, y: sc.y }, sc.radius + 10, true, 0.08);

        sc.tickTimer -= dt;
        if (sc.tickTimer <= 0) {
          sc.tickTimer += sc.tickInterval;
          const tickDmg = sc.totalDmg / Math.max(1, Math.floor(sc.duration / sc.tickInterval));
          damageAllEnemiesInArea(state, sc.x, sc.y, sc.radius + 8, tickDmg, false, 1.0, true);
        }
        if (sc.age < sc.duration) state.sawCyclones[sw++] = sc;
      }
      state.sawCyclones.length = sw;
    }

    // v8.0 크림슨-R 차지 샷: 크림슨 피닉스 (거대 불사조 파동 전방 관통 돌진)
    if (state.phoenixWaves && state.phoenixWaves.length > 0) {
      let pw = 0;
      for (let i = 0; i < state.phoenixWaves.length; i++) {
        const ph = state.phoenixWaves[i];
        ph.age += dt;
        ph.y += ph.vy * dt;
        clearEnemyBullets(state, { x: ph.x, y: ph.y }, ph.width * 0.72, false);

        ph.tickTimer -= dt;
        if (ph.tickTimer <= 0) {
          ph.tickTimer += ph.tickInterval;
          const tickDmg = ph.totalDmg * 0.24;
          damageAllEnemiesInArea(state, ph.x, ph.y, ph.width * 0.65, tickDmg, false, 0.9, true);
          if (Math.random() < 0.7) {
            spawnExplosion(state, ph.x + (Math.random() - 0.5) * ph.width * 0.6, ph.y + 10, 18, "#f43f5e");
          }
        }
        if (ph.y > -90 && ph.age < 1.8) state.phoenixWaves[pw++] = ph;
      }
      state.phoenixWaves.length = pw;
    }

    // v8.0 템페스트-V 폭탄 참격 이펙트
    if (state.bladeSlashes && state.bladeSlashes.length > 0) {
      let bw = 0;
      for (let i = 0; i < state.bladeSlashes.length; i++) {
        const bs = state.bladeSlashes[i];
        bs.age += dt;
        if (bs.age < bs.life) state.bladeSlashes[bw++] = bs;
      }
      state.bladeSlashes.length = bw;
    }

    // v8.0 크림슨-R 메테오 스트라이크 운석 낙하 업데이트
    if (state.meteors && state.meteors.length > 0) {
      let mw = 0;
      for (let i = 0; i < state.meteors.length; i++) {
        const mt = state.meteors[i];
        if (mt.delay > 0) {
          mt.delay -= dt;
          state.meteors[mw++] = mt;
          continue;
        }
        mt.age += dt;
        const prog = clamp(mt.age / mt.travel, 0, 1);
        mt.curX = mt.x + (mt.tx - mt.x) * prog;
        mt.curY = mt.y + (mt.ty - mt.y) * prog;
        if (prog >= 1 && !mt.impacted) {
          mt.impacted = true;
          spawnExplosion(state, mt.tx, mt.ty, 42, "#f43f5e", true);
          state.novaRings.push({ x: mt.tx, y: mt.ty, maxRadius: 68, age: 0, life: 0.34, color: "#fb7185" });
          AUDIO.playExplosion("medium");
          addShake(state, 6, 0.2);
          continue;
        }
        if (!mt.impacted) state.meteors[mw++] = mt;
      }
      state.meteors.length = mw;
    }

    // 발키리-X 싱귤래리티 블랙홀 업데이트 (적·적탄 중앙 흡인 + 지속 피해 + 최종 대폭발)
    if (state.blackHoles) {
      for (let i = state.blackHoles.length - 1; i >= 0; i--) {
        const bh = state.blackHoles[i];
        bh.age += dt;
        const pullR = bh.radius * 1.25;
        const pullRSq = pullR * pullR;

        // 적탄 흡인 및 소멸
        for (let bi = state.enemyBullets.length - 1; bi >= 0; bi--) {
          const eb = state.enemyBullets[bi];
          const dSq = distSq(eb.x, eb.y, bh.x, bh.y);
          if (dSq <= 24 * 24) {
            state.enemyBullets.splice(bi, 1);
          } else if (dSq <= pullRSq) {
            const d = Math.max(1, Math.sqrt(dSq));
            eb.x += ((bh.x - eb.x) / d) * 260 * dt;
            eb.y += ((bh.y - eb.y) / d) * 260 * dt;
          }
        }

        // 잡몹 흡인
        for (let ei = 0; ei < state.enemies.length; ei++) {
          const e = state.enemies[ei];
          if (!e || e.dead || e.def.isMidBoss || e.layer === "ground") continue;
          const dSq = distSq(e.x, e.y, bh.x, bh.y);
          if (dSq <= pullRSq && dSq > 16 * 16) {
            const d = Math.sqrt(dSq);
            e.x += ((bh.x - e.x) / d) * 155 * dt;
            e.y += ((bh.y - e.y) / d) * 155 * dt;
          }
        }

        const ticks = Math.max(1, Math.floor(bh.duration / bh.tickInterval));
        bh.tickTimer -= dt;
        if (bh.tickTimer <= 0 && bh.ticksDone < ticks) {
          bh.tickTimer += bh.tickInterval;
          bh.ticksDone += 1;
          const dotDmg = (bh.totalDmg * 0.6) / ticks;
          damageAllEnemiesInArea(state, bh.x, bh.y, bh.radius, dotDmg, false, 1.0, true);
        }

        if (bh.age >= bh.duration) {
          // 최종 대폭발
          spawnExplosion(state, bh.x, bh.y, 54, "#c084fc");
          state.novaRings.push({ x: bh.x, y: bh.y, maxRadius: bh.radius, age: 0, life: 0.4, color: "#c084fc" });
          clearEnemyBullets(state, { x: bh.x, y: bh.y }, bh.radius, true);
          damageAllEnemiesInArea(state, bh.x, bh.y, bh.radius, bh.totalDmg * 0.4, false, 1.0, true);
          AUDIO.playExplosion("large");
          addShake(state, 7, 0.3);
          state.blackHoles.splice(i, 1);
        }
      }
    }
  }

  // ==================== 스테이지 타임라인 & 적 스폰 ====================

  function updateStageTimeline(state, dt) {
    const stage = state.stageDef;

    // 1) 일반 타임라인 이벤트 예약
    if (!state.bossTriggered) {
      for (let i = 0; i < stage.timeline.length; i++) {
        if (!state.timelineDone[i] && state.stageTime >= stage.timeline[i].time) {
          state.timelineDone[i] = true;
          enqueueFormation(state, stage.timeline[i]);
        }
      }
    }

    // 2) 예약된 편대 기체 시간차 스폰
    for (let i = state.spawnQueue.length - 1; i >= 0; i--) {
      const q = state.spawnQueue[i];
      q.delay -= dt;
      if (q.delay <= 0) {
        spawnEnemy(state, q.enemyId, q.x, q.y, q.squadId, !!q.hiddenBonus);
        state.spawnQueue.splice(i, 1);
      }
    }

    // 3) 보스 등장 타이밍 체크
    if (!state.bossTriggered && state.stageTime >= stage.bossTime) {
      state.bossTriggered = true;
      state.bossWarningTimer = 2.6;
      state.spawnQueue = [];
      if (AUDIO.stopBgm) AUDIO.stopBgm(0.25);
      AUDIO.playWarning();
      const bCutin = GAME_DATA.BOSS_CUTINS && GAME_DATA.BOSS_CUTINS[stage.bossId];
      if (bCutin) {
        state.pendingCutin = {
          type: "boss",
          portrait: bCutin.portrait,
          kicker: bCutin.kicker,
          title: bCutin.title,
          quote: bCutin.quote,
          duration: 1.85,
        };
      }
    }

    if (state.bossWarningTimer > 0) {
      state.bossWarningTimer -= dt;
      // Stage 2: 보스 경고 동안 상단 가로 철교가 내려옴
      if (stage.theme && stage.theme.kind === "desert") {
        const bossDef = GAME_DATA.BOSSES[stage.bossId];
        const targetY = bossDef ? bossDef.entryY : 112;
        const prog = 1 - Math.max(0, state.bossWarningTimer / 2.6);
        state.bridgeY = -90 + (targetY + 90) * Math.min(1, prog * 1.15);
      }
      if (state.bossWarningTimer <= 0 && !state.boss) {
        if (stage.theme && stage.theme.kind === "desert") {
          const bossDef = GAME_DATA.BOSSES[stage.bossId];
          state.bridgeY = bossDef ? bossDef.entryY : 112;
        }
        spawnBoss(state, stage.bossId);
        if (AUDIO.playBgm) AUDIO.playBgm(stage.bossBgm || "boss");
      }
    }
  }

  function enqueueFormation(state, ev) {
    const cfg = GAME_DATA.CONFIG;
    const squadId = ev.formationDrop ? state.nextSquadId++ : null;
    if (squadId) {
      state.squads[squadId] = {
        remaining: ev.count,
        drop: ev.formationDrop,
        allKilledByPlayer: true,
      };
    }

    for (let i = 0; i < ev.count; i++) {
      let x = ev.x;
      let y = -26;
      const delay = i * (ev.interval || 0);

      if (ev.formation === "diag_left") {
        x = ev.x + i * 24;
      } else if (ev.formation === "diag_right") {
        x = ev.x - i * 24;
      } else if (ev.formation === "flank_pair") {
        x = i % 2 === 0 ? ev.x : cfg.width - ev.x;
      } else if (ev.formation === "line_h") {
        const span = 56;
        const offset = (i - (ev.count - 1) * 0.5) * span;
        x = ev.x + offset;
      } else if (ev.formation === "v_shape") {
        const idx = i - (ev.count - 1) * 0.5;
        x = ev.x + idx * 34;
        y = -26 - Math.abs(idx) * 18;
      } else if (ev.formation === "side_left") {
        x = -18;
        y = 32 + i * 26;
      } else if (ev.formation === "side_right") {
        x = cfg.width + 18;
        y = 32 + i * 26;
      }

      if (ev.formation !== "side_left" && ev.formation !== "side_right") {
        x = clamp(x, 26, cfg.width - 26);
      }
      state.spawnQueue.push({
        enemyId: ev.enemyId,
        x,
        y,
        delay,
        squadId,
        hiddenBonus: !!ev.hiddenBonus && i === 0,
      });
    }
  }

  function spawnEnemy(state, enemyId, x, y, squadId = null, hiddenBonus = false) {
    const def = GAME_DATA.ENEMIES[enemyId];
    if (!def) return;

    if (def.isMidBoss && GAME_DATA.RADIO_COMMS && GAME_DATA.RADIO_COMMS.midBoss && GAME_DATA.RADIO_COMMS.midBoss[enemyId]) {
      pushRadio(state, GAME_DATA.RADIO_COMMS.midBoss[enemyId]);
    }

    const maxHp = Math.round(def.hp * state.loopScale.hp);
    state.enemies.push({
      id: enemyId,
      def,
      layer: def.layer,
      x,
      y,
      baseX: x,
      vx: 0,
      vy: 0,
      hp: maxHp,
      maxHp,
      radius: def.radius,
      age: 0,
      hitFlash: 0,
      fireTimer: def.attack ? (0.28 + Math.random() * 0.24) * state.loopScale.cooldown : 99,
      burstLeft: 0,
      burstTimer: 0,
      attackToggle: 0,
      state: "enter",
      hoverTimer: 0,
      strafeDir: x < GAME_DATA.CONFIG.width * 0.5 ? 1 : -1,
      squadId,
      hiddenBonus,
    });
  }

  // ==================== 적 AI & 탄막 ====================

  function updateEnemies(state, dt) {
    const cfg = GAME_DATA.CONFIG;
    const p = state.player;

    for (let i = state.enemies.length - 1; i >= 0; i--) {
      const e = state.enemies[i];
      if (!e || e.dead) continue;
      const def = e.def;
      const prevX = e.x;
      e.age += dt;
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);

      // v8.0 크림슨-R 화상(Burn) 지속 피해 처리
      if (e.burnTimer > 0) {
        e.burnTimer = Math.max(0, e.burnTimer - dt);
        e.burnTickCd = (e.burnTickCd || 0) - dt;
        if (e.burnTickCd <= 0) {
          e.burnTickCd = 0.25;
          pushParticle(state, {
            kind: "spark",
            x: e.x + (Math.random() - 0.5) * e.radius,
            y: e.y + (Math.random() - 0.5) * e.radius,
            vx: (Math.random() - 0.5) * 40,
            vy: -35 - Math.random() * 25,
            size: 2.2,
            color: Math.random() < 0.5 ? "#f43f5e" : "#fb923c",
            age: 0,
            life: 0.18,
          });
          if (damageEnemy(state, e, i, (e.burnDps || 18) * 0.25, false)) {
            continue;
          }
        }
      }

      // AI별 이동 로직
      if (def.ai === "sine_fly") {
        e.y += def.speed * dt;
        e.x = clamp(e.baseX + Math.sin(e.age * def.aiParams.freq) * def.aiParams.amp, 20, cfg.width - 20);
      } else if (def.ai === "dive_burst") {
        if (e.state === "enter") {
          e.y += def.speed * dt;
          if (e.y >= def.aiParams.stopY) {
            e.state = "hover";
            e.hoverTimer = def.aiParams.hoverTime;
            e.burstLeft = def.attack ? def.attack.count : 0;
            e.burstTimer = 0.15;
          }
        } else if (e.state === "hover") {
          e.hoverTimer -= dt;
          if (e.burstLeft > 0) {
            e.burstTimer -= dt;
            if (e.burstTimer <= 0) {
              fireEnemyAttack(state, e);
              e.burstLeft -= 1;
              e.burstTimer = def.attack.burstDelay;
            }
          }
          if (e.hoverTimer <= 0) e.state = "exit";
        } else {
          e.y += def.aiParams.exitSpeed * dt;
        }
      } else if (def.ai === "hover_strafe") {
        if (e.state === "enter") {
          e.y += def.speed * dt;
          if (e.y >= def.aiParams.stopY) {
            e.state = "hover";
            e.hoverTimer = def.aiParams.stayTime;
          }
        } else if (e.state === "hover") {
          e.x += e.strafeDir * def.aiParams.strafeSpeed * dt;
          if (e.x < 46) {
            e.x = 46;
            e.strafeDir = 1;
          } else if (e.x > cfg.width - 46) {
            e.x = cfg.width - 46;
            e.strafeDir = -1;
          }
          e.hoverTimer -= dt;
          if (e.hoverTimer <= 0) e.state = "exit";
        } else {
          e.y -= def.speed * 1.15 * dt;
        }
      } else if (def.ai === "straight") {
        e.y += def.speed * dt;
      } else if (def.ai === "ground_scroll") {
        e.y += cfg.scrollSpeed * dt;
      } else if (def.ai === "sea_cruise") {
        e.y += (cfg.scrollSpeed + def.speed) * dt;
      } else if (def.ai === "rail_slide") {
        // 세로 철로 위를 감속 이동하며 위아래로 순찰 후 이탈
        if (e.state === "enter") {
          e.y += def.speed * dt;
          if (e.y >= def.aiParams.stopY) {
            e.state = "hover";
            e.hoverTimer = def.aiParams.stayTime;
            e.railBaseY = e.y;
            e.railPhase = 0;
          }
        } else if (e.state === "hover") {
          e.railPhase += dt * def.aiParams.oscFreq;
          e.y = e.railBaseY + Math.sin(e.railPhase) * def.aiParams.oscAmp;
          e.hoverTimer -= dt;
          if (e.hoverTimer <= 0) e.state = "exit";
        } else {
          e.y += (cfg.scrollSpeed + 45) * dt;
        }
      } else if (def.ai === "side_swoop") {
        // 좌우 측면에서 사선 급강하 -> 조준 2연사 -> 고속 이탈
        if (e.state === "enter") {
          e.x += e.strafeDir * def.speed * 0.78 * dt;
          e.y += def.speed * 0.74 * dt;
          if (e.y >= def.aiParams.swoopY) {
            e.state = "hover";
            e.hoverTimer = 0.55;
            e.burstLeft = def.attack ? def.attack.count : 0;
            e.burstTimer = 0.08;
          }
        } else if (e.state === "hover") {
          e.x += e.strafeDir * def.speed * 0.35 * dt;
          e.y += def.speed * 0.25 * dt;
          e.hoverTimer -= dt;
          if (e.burstLeft > 0) {
            e.burstTimer -= dt;
            if (e.burstTimer <= 0) {
              fireEnemyAttack(state, e);
              e.burstLeft -= 1;
              e.burstTimer = def.attack.burstDelay;
            }
          }
          if (e.hoverTimer <= 0) e.state = "exit";
        } else {
          e.x += e.strafeDir * def.aiParams.exitSpeed * 0.65 * dt;
          e.y += def.aiParams.exitSpeed * 0.85 * dt;
        }
      } else if (def.ai === "ace_sweep") {
        // 정예 에이스: 화면 상단으로 빠르게 진입 후 좌우 고속 횡단 기동
        if (e.state === "enter") {
          e.y += def.speed * dt;
          if (e.y >= def.aiParams.sweepY) {
            e.state = "hover";
            e.hoverTimer = def.aiParams.stayTime;
          }
        } else if (e.state === "hover") {
          e.x += e.strafeDir * def.aiParams.sweepSpeed * dt;
          e.y += Math.sin(e.age * 5.2) * 28 * dt;
          if (e.x < 34) {
            e.x = 34;
            e.strafeDir = 1;
          } else if (e.x > cfg.width - 34) {
            e.x = cfg.width - 34;
            e.strafeDir = -1;
          }
          e.hoverTimer -= dt;
          if (e.hoverTimer <= 0) e.state = "exit";
        } else {
          e.x += e.strafeDir * def.speed * 0.45 * dt;
          e.y += def.speed * 1.15 * dt;
        }
      }

      // 체력 50% 이하 중형기/구축함에서 검은 연기 + 불꽃 스파크 연출
      if (e.maxHp >= 90 && e.hp > 0 && e.hp <= e.maxHp * 0.5) {
        emitDamageSmoke(state, e.x, e.y, dt, e.maxHp >= 200 ? 22 : 14);
      }

      // 일반 사격 처리 (dive_burst / side_swoop 제외, 긴 화면 기기 난이도 편차 방지 Y 하한 적용)
      const fireMaxY = Math.min(cfg.height - 130, 560);
      if (def.attack && def.ai !== "dive_burst" && def.ai !== "side_swoop" && e.y > 16 && e.y < fireMaxY) {
        if (e.burstLeft > 0) {
          e.burstTimer -= dt;
          if (e.burstTimer <= 0) {
            fireEnemyAttack(state, e);
            e.burstLeft -= 1;
            e.burstTimer = def.attack.burstDelay || 0.16;
          }
        } else {
          e.fireTimer -= dt;
          if (e.fireTimer <= 0) {
            e.fireTimer += def.attack.cooldown * state.loopScale.cooldown;
            if (def.attack.type === "straight_burst") {
              fireEnemyAttack(state, e);
              e.burstLeft = Math.max(0, (def.attack.count || 2) - 1);
              e.burstTimer = def.attack.burstDelay || 0.16;
            } else {
              fireEnemyAttack(state, e);
            }
          }
        }
      }

      if (e.layer === "air" && dt > 0.0001) {
        const vxEst = (e.x - prevX) / dt;
        const targetTilt = clamp(vxEst * 0.0018, -0.26, 0.26);
        e.tilt = (e.tilt || 0) + (targetTilt - (e.tilt || 0)) * Math.min(1, dt * 9);
      }

      // 화면 밖 이탈 처리
      if (e.y > cfg.height + 55 || e.y < -80 || e.x < -60 || e.x > cfg.width + 60) {
        if (e.squadId && state.squads[e.squadId]) {
          state.squads[e.squadId].remaining -= 1;
          state.squads[e.squadId].allKilledByPlayer = false;
        }
        e.dead = true;
        const curIdx = state.enemies.indexOf(e);
        if (curIdx >= 0) state.enemies.splice(curIdx, 1);
        continue;
      }

      // 공중 적과 플레이어 기체 충돌 판정 (지상/해상 적은 상공 통과 가능)
      if (p.alive && p.respawnState === "active" && p.invuln <= 0 && e.layer === "air" && !e.dead) {
        const hitR = e.radius * 0.72 + p.shipDef.stats.hitboxRadius;
        if (distSq(e.x, e.y, p.x, p.y) <= hitR * hitR) {
          damagePlayer(state);
          damageEnemy(state, e, i, 40, false);
        }
      }
    }
  }

  function spawnEnemyBullet(state, x, y, vx, vy, radius, color, shape = "orb") {
    state.enemyBullets.push({ x, y, vx, vy, radius, color, shape });
  }

  // 직접 조준 + 약한 리드샷(최대 ±20도 제한으로 공정성 유지)
  function getAimAngle(srcX, srcY, p, bulletSpeed, leadFactor = 0) {
    const direct = Math.atan2(p.y - srcY, p.x - srcX);
    if (!leadFactor || (!p.vx && !p.vy)) return direct;
    const dist = Math.hypot(p.x - srcX, p.y - srcY);
    const t = Math.min(0.45, dist / Math.max(120, bulletSpeed)) * leadFactor;
    const predX = clamp(p.x + (p.vx || 0) * t, 18, GAME_DATA.CONFIG.width - 18);
    const predY = clamp(p.y + (p.vy || 0) * t, 38, GAME_DATA.CONFIG.height - 48);
    const leadAng = Math.atan2(predY - srcY, predX - srcX);
    let diff = leadAng - direct;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const maxLead = 20 * DEG2RAD;
    return direct + clamp(diff, -maxLead, maxLead);
  }

  // 짝수/홀수 교대 조준탄 및 ACE/2회차 추가 탄수 확장
  function buildSpreadAngles(baseAngles, toggle, alternateEvenOdd, extraBullets = 0) {
    if (!baseAngles || baseAngles.length === 0) return [0];
    let arr = baseAngles.slice();
    const step = arr.length >= 2 ? Math.abs(arr[1] - arr[0]) : 14;
    if (alternateEvenOdd && toggle % 2 === 1) {
      const half = step * 0.5;
      const shifted = [];
      for (let i = 0; i < arr.length; i++) {
        shifted.push(arr[i] - half);
      }
      shifted.push(arr[arr.length - 1] + half);
      arr = shifted;
    }
    const extraPairs = Math.floor(Math.max(0, extraBullets) / 2);
    for (let k = 1; k <= extraPairs; k++) {
      arr.unshift(arr[0] - step);
      arr.push(arr[arr.length - 1] + step);
    }
    return arr;
  }

  function fireEnemyAttack(state, e) {
    const atk = e.def.attack;
    if (!atk) return;
    const p = state.player;
    const spd = atk.speed * state.loopScale.bulletSpeed;
    const extra = state.loopScale.extraBullets || 0;
    const toggle = e.attackToggle || 0;
    e.attackToggle = toggle + 1;
    const useLead = atk.lead && toggle % 2 === 1 ? atk.lead : 0;
    const aimAngle = getAimAngle(e.x, e.y + 8, p, spd, useLead);

    if (atk.type === "aimed_single" || atk.type === "aimed_burst") {
      spawnEnemyBullet(
        state,
        e.x,
        e.y + 8,
        Math.cos(aimAngle) * spd,
        Math.sin(aimAngle) * spd,
        atk.radius,
        atk.color,
        "needle"
      );
    } else if (atk.type === "aimed_spread") {
      const angs = buildSpreadAngles(atk.angles, toggle, atk.alternateEvenOdd, extra);
      angs.forEach((deg) => {
        const a = aimAngle + deg * DEG2RAD;
        spawnEnemyBullet(state, e.x, e.y + 6, Math.cos(a) * spd, Math.sin(a) * spd, atk.radius, atk.color, "plasma");
      });
    } else if (atk.type === "fan_spread") {
      const angs = buildSpreadAngles(atk.angles, toggle, atk.alternateEvenOdd, extra);
      angs.forEach((deg) => {
        const a = Math.PI * 0.5 + deg * DEG2RAD;
        spawnEnemyBullet(state, e.x, e.y + 12, Math.cos(a) * spd, Math.sin(a) * spd, atk.radius, atk.color, "plasma");
      });
    } else if (atk.type === "straight_burst") {
      spawnEnemyBullet(state, e.x, e.y + 12, 0, spd, atk.radius, atk.color, "needle");
      if (extra >= 2 && toggle % 2 === 1) {
        [-10, 10].forEach((deg) => {
          const a = Math.PI * 0.5 + deg * DEG2RAD;
          spawnEnemyBullet(state, e.x, e.y + 12, Math.cos(a) * (spd * 0.92), Math.sin(a) * (spd * 0.92), atk.radius, atk.color, "needle");
        });
      }
    } else if (atk.type === "aimed_needle_spread") {
      const angs = buildSpreadAngles(atk.angles, toggle, atk.alternateEvenOdd, extra);
      angs.forEach((deg) => {
        const a = aimAngle + deg * DEG2RAD;
        spawnEnemyBullet(state, e.x, e.y + 8, Math.cos(a) * spd, Math.sin(a) * spd, atk.radius, atk.color, "needle");
      });
    } else if (atk.type === "ring_and_fan") {
      if (e.attackToggle % 2 === 1) {
        const count = (atk.ringCount || 10) + extra;
        const offset = e.age * 0.8;
        for (let i = 0; i < count; i++) {
          const a = offset + (Math.PI * 2 * i) / count;
          spawnEnemyBullet(state, e.x, e.y + 4, Math.cos(a) * (spd * 0.92), Math.sin(a) * (spd * 0.92), atk.radius, atk.color, "diamond");
        }
      } else {
        const angs = buildSpreadAngles(atk.angles, Math.floor(toggle / 2), atk.alternateEvenOdd, extra);
        angs.forEach((deg) => {
          const a = Math.PI * 0.5 + deg * DEG2RAD;
          spawnEnemyBullet(state, e.x, e.y + 14, Math.cos(a) * spd, Math.sin(a) * spd, atk.radius, "#facc15", "plasma");
        });
      }
    } else if (atk.type === "ring_and_aim") {
      const count = (atk.ringCount || 8) + extra;
      const offset = e.age * 0.7;
      for (let i = 0; i < count; i++) {
        const a = offset + (Math.PI * 2 * i) / count;
        spawnEnemyBullet(state, e.x, e.y, Math.cos(a) * spd, Math.sin(a) * spd, atk.radius, atk.color, "diamond");
      }
      spawnEnemyBullet(
        state,
        e.x,
        e.y,
        Math.cos(aimAngle) * (spd * 1.2),
        Math.sin(aimAngle) * (spd * 1.2),
        atk.radius + 1.2,
        "#facc15",
        "orb"
      );
    }
  }

  function damageEnemy(state, e, index, dmg, giveCharge = true) {
    if (!e || e.dead) return false;
    e.hp -= dmg;
    e.hitFlash = 0.08;
    if (giveCharge) addCharge(state, GAME_DATA.CONFIG.chargePerHit, true);

    // 중보스 타격 시 히트 콤보 타이머 소량 연장 (+0.18s)
    if (e.def && e.def.isMidBoss && state.comboTimer > 0 && (state.comboExtendCd || 0) <= 0) {
      state.comboTimer = Math.min(2.6, state.comboTimer + 0.18);
      state.comboExtendCd = 0.12;
    }

    if (e.hp <= 0) {
      killEnemy(state, e, index, giveCharge);
      return true;
    }
    AUDIO.playHit(e.maxHp >= 140);
    return false;
  }

  function killEnemy(state, e, index, giveCharge = true) {
    if (!e || e.dead) return;
    e.dead = true;
    const def = e.def;
    const cfg = GAME_DATA.CONFIG;
    const p = state.player;

    // v3.0 연속 격추 히트 콤보 게이지 갱신
    state.hitCombo = (state.hitCombo || 0) + 1;
    state.maxHitCombo = Math.max(state.maxHitCombo || 0, state.hitCombo);
    state.comboTimer = 2.6;
    const comboMult = getComboMultiplier(state.hitCombo);

    // v2.0 근접 격파(Point-Blank) 보너스 + v3.0 콤보 배율 적용
    let scorePts = Math.round(def.score * comboMult);
    if (p && p.alive && !def.destructibleProp) {
      const pbR = cfg.pointBlankRadius || 86;
      if (distSq(p.x, p.y, e.x, e.y) <= pbR * pbR) {
        scorePts = Math.round(scorePts * (cfg.pointBlankBonus || 1.5));
        addFloatingText(state, e.x, e.y - 18, "CLOSE x1.5!", "#38bdf8");
      }
    }

    addScore(state, scorePts);
    state.kills += 1;
    if (giveCharge) addCharge(state, cfg.chargePerKill);

    // v8.0 팔콘-P 고유 능력: 적 5기 격파마다 자동 추적 지원 미사일 발사 (LV.5는 4발!)
    if (p && p.alive && p.respawnState === "active" && p.shipDef.id === "falcon" && !def.destructibleProp) {
      p.falconKillCount = (p.falconKillCount || 0) + 1;
      const every = cfg.falconKillMissileEvery || 5;
      if (p.falconKillCount % every === 0 && (p.falconSupportCd || 0) <= 0) {
        p.falconSupportCd = cfg.falconSupportCd || 1.6;
        const mOffsets = p.power >= 5 ? [-28, -12, 12, 28] : [-18, 18];
        const mDmg = p.power >= 5 ? 36 : 24;
        mOffsets.forEach((ox) => {
          state.playerBullets.push({
            kind: "rocket",
            style: "falcon_mini_rocket",
            x: p.x + ox,
            y: p.y - 6,
            vx: ox * 4.5,
            vy: -360,
            speed: 480,
            turnRate: 8.0,
            dmg: mDmg,
            radius: 4.8,
            color: "#f59e0b",
            blastRadius: 20,
            age: 0,
          });
        });
        addFloatingText(state, p.x, p.y - 28, "WING LOCK!", "#fde047");
      }
    }

    // v2.0 하이퍼 오버드라이브 중 격파 시 주변 적탄을 황금 캔슬 별로 변환!
    if (p && p.hyperTimer > 0) {
      p.hyperKills = (p.hyperKills || 0) + 1;
      state.maxHyperKills = Math.max(state.maxHyperKills || 0, p.hyperKills);
      clearEnemyBullets(state, { x: e.x, y: e.y }, 118, true);
    }

    const expSize = def.hp >= 200 ? "large" : def.hp >= 80 ? "medium" : "small";
    AUDIO.playExplosion(expSize);
    spawnExplosion(state, e.x, e.y, def.radius * 1.45, def.layer === "ground" ? "#f97316" : "#fb923c");
    if (expSize === "large") {
      addShake(state, 6, 0.28);
      addHitstop(state, 0.045);
    } else if (expSize === "medium") {
      addShake(state, 3.2, 0.14);
      addHitstop(state, 0.022);
    }

    // v6.0 중형 이상 공중 적 격파 시 화염·연기 회전 추락 연출 (스트라이커즈 1945 감성)
    if (e.layer === "air" && (def.hp >= 60 || def.isMidBoss) && state.fallingWrecks && state.fallingWrecks.length < 12) {
      state.fallingWrecks.push({
        id: e.id,
        x: e.x,
        y: e.y,
        vx: (Math.random() - 0.5) * 58,
        vy: 54 + Math.random() * 34,
        rot: e.tilt || 0,
        rotSpeed: (Math.random() < 0.5 ? -1 : 1) * (4.2 + Math.random() * 3.8),
        scale: 1.0,
        age: 0,
        life: def.hp >= 200 || def.isMidBoss ? 0.72 : 0.52,
        smokeCd: 0,
        radius: def.radius,
      });
    }

    // 지상/해상 목표물은 배경 속도로 흘러가는 그을음/기름띠/전차 잔해를 남김
    if (e.layer === "ground") {
      const wreckKind =
        def.id === "turret"
          ? "crater"
          : def.id === "aa_tank"
          ? "tank_wreck"
          : def.id === "rail_turret"
          ? "rail_wreck"
          : "oil";
      state.wrecks.push({
        x: e.x,
        y: e.y,
        radius: def.radius * 0.9,
        kind: wreckKind,
        alpha: 0.88,
      });
    }

    // v3.0 숨겨진 지형 보너스 아이템 (라이덴 훈장/1UP 조각)
    if (e.hiddenBonus) {
      spawnItem(state, "hidden_medal", e.x, e.y);
    } else if (def.drop) {
      if (Math.random() <= def.drop.chance) {
        let dropType = def.drop.type;
        if (dropType === "power_or_bomb") {
          dropType = state.player.power < GAME_DATA.CONFIG.maxPowerLevel ? "power" : "bomb";
        }
        spawnItem(state, dropType, e.x, e.y);
      }
      if (def.drop.extraDrop) {
        let extraType = def.drop.extraDrop;
        if (extraType === "power_or_bomb") {
          extraType = state.player.power < GAME_DATA.CONFIG.maxPowerLevel ? "power" : "bomb";
        }
        spawnItem(state, extraType, e.x + 12, e.y - 8);
      }
    }

    // v3.0 중간보스 격파 시 0.45초 슬로우 모션 + 전체 적탄 황금 별 변환 샤워
    if (def.isMidBoss) {
      state.slowMoTimer = 0.45;
      clearEnemyBullets(state, { x: e.x, y: e.y }, 999, true, 0.25);
      addShake(state, 9, 0.45);
      addHitstop(state, 0.055);
      addFlash(state, "#fef08a", 0.35);
      addFloatingText(state, e.x, e.y - 16, "MID-BOSS DOWN!", "#fde047");
      spawnItem(state, "medal", e.x - 24, e.y + 6);
      spawnItem(state, "medal", e.x + 24, e.y + 6);
    }

    // 편대 전멸 보상 체크
    if (e.squadId && state.squads[e.squadId]) {
      const sq = state.squads[e.squadId];
      sq.remaining -= 1;
      if (sq.remaining <= 0 && sq.allKilledByPlayer && sq.drop) {
        spawnItem(state, sq.drop, e.x, e.y);
        addFloatingText(state, e.x, e.y - 12, "SQUAD CLEAR!", "#facc15");
      }
    }

    const curIdx = state.enemies.indexOf(e);
    if (curIdx >= 0) state.enemies.splice(curIdx, 1);

    // 연료 저장 탱크 등 파괴 가능 오브젝트의 연쇄 폭발 처리
    if (def.chainBlastRadius && def.chainBlastDmg && !e._chainTriggered) {
      e._chainTriggered = true;
      spawnExplosion(state, e.x, e.y, def.chainBlastRadius * 0.62, "#ef4444");
      addShake(state, 5, 0.22);
      addFloatingText(state, e.x, e.y - 14, "CHAIN BLAST!", "#fb923c");
      damageAllEnemiesInArea(state, e.x, e.y, def.chainBlastRadius, def.chainBlastDmg, false);
    }
  }

  // ==================== 보스 (부위 파괴 + 2페이즈 변신) ====================

  function spawnBoss(state, bossId) {
    const def = GAME_DATA.BOSSES[bossId];
    if (!def) return;

    const cfg = GAME_DATA.CONFIG;
    const maxHp = Math.round(def.maxHp * state.loopScale.hp);
    state.boss = {
      def,
      x: cfg.width * 0.5,
      y: -110,
      vx: 0,
      vy: 0,
      tilt: 0,
      recoilY: 0,
      hoverPhase: 0,
      hp: maxHp,
      maxHp,
      phase: 1,
      visualPhase: 1,
      phase2Anim: 0,
      phase3Anim: 0,
      transformTimer: 0,
      transformDuration: 1.8,
      transformSwapped: false,
      transformExplodeCd: 0,
      transformPopScale: 1.0,
      techWindow: 0,
      techDamage: 0,
      techTriggered: false,
      state: "enter", // "enter" | "fight" | "dying"
      moveDir: 1,
      invuln: 2.2,
      hitFlash: 0,
      patternTimer: 0.8,
      patternIdx: 0,
      activePattern: null,
      cannon: null,
      // v3.4 상태 머신 기반 다중 패턴 AI
      aiState: "maneuver", // "maneuver" | "charge_prep" | "charge_fire" | "rush_prep" | "rush_in" | "rush_burst" | "rush_out"
      aiTimer: 2.8,
      aiCycleIdx: 0,
      targetX: cfg.width * 0.5,
      targetY: def.entryY,
      movePickCd: 0.4,
      maneuverFireCd: 0.65,
      chargeMode: "laser", // "laser" | "barrage"
      chargeProgress: 0,
      chargeAimX: cfg.width * 0.5,
      chargeAimAngle: Math.PI * 0.5,
      chargeBurstLeft: 0,
      chargeBurstCd: 0,
      rushTargetX: cfg.width * 0.5,
      rushTargetY: Math.min(cfg.height * 0.48, 305),
      rushBurstsLeft: 0,
      rushBurstCd: 0,
      thrusterCd: 0,
      dyingExplodeCd: 0,
      spinAngle: 0,
      submergeCooldown: def.canSubmerge ? 11.5 : 999,
      submergeTimer: 0,
      submerged: false,
      // v7.0 사이쿄식 다관절 파츠 애니메이션 상태
      wingOpen: 0,
      coreExtend: 0,
      armSwingL: 0,
      armSwingR: 0,
      cannonRecoil: 0,
      parts: def.parts.map((pt) => ({
        def: pt,
        hp: Math.round(pt.hp * state.loopScale.hp),
        maxHp: Math.round(pt.hp * state.loopScale.hp),
        alive: true,
        hitFlash: 0,
        recoil: 0,
        fireTimer: 1.1 + Math.random() * 0.4,
      })),
    };
  }

  function enterBossPhase2(state) {
    const boss = state.boss;
    if (!boss || boss.phase >= 2) return;

    boss.phase = 2;
    boss.visualPhase = 1; // 절정 순간까지 p1 유지 후 교체
    // 양 부위 파괴로 2페이즈 조기 개방 시 HP를 2페이즈 기준 비율(50%) 이하로 보정
    boss.hp = Math.min(boss.hp, Math.round(boss.maxHp * (boss.def.phase2HpRatio || 0.5)));
    boss.phase2Anim = 0;
    boss.transformDuration = 1.8;
    boss.transformTimer = 1.8;
    boss.transformSwapped = false;
    boss.transformExplodeCd = 0.05;
    boss.transformPopScale = 1.0;
    boss.techWindow = 2.2;
    boss.techDamage = 0;
    boss.techTriggered = false;
    boss.invuln = 1.85;
    boss.submerged = false;
    boss.submergeTimer = 0;
    boss.activePattern = null;
    boss.cannon = null;
    boss.patternIdx = 0;
    boss.patternTimer = 0.5;
    boss.aiState = "maneuver";
    boss.aiTimer = 2.2;
    boss.aiCycleIdx = 0;
    boss.maneuverFireCd = 0.45;
    boss.chargeProgress = 0;
    boss.targetX = GAME_DATA.CONFIG.width * 0.5;
    boss.targetY = boss.def.entryY;

    // 남아 있는 부위 주포 일괄 파쇄 + 물리 분리 추락 연출
    boss.parts.forEach((pt) => {
      if (pt.alive) {
        pt.alive = false;
        pt.hp = 0;
        const px = boss.x + pt.def.offsetX;
        const py = boss.y + pt.def.offsetY;
        spawnExplosion(state, px, py, 38, "#f97316", true);
        spawnDetachedBossPart(state, boss, pt);
      }
    });

    // 기존 화면의 적탄 전부 파티클로 소멸
    clearEnemyBullets(state, null, Infinity, false);
    if (AUDIO.playBossTransform) AUDIO.playBossTransform();
    else AUDIO.playBossPhase();
    // 짧은 히트스톱 0.15초
    addHitstop(state, 0.15);
    addShake(state, 7, 1.35);
    addFlash(state, "#fef08a", 0.25);
    addFloatingText(state, boss.x, boss.y + 18, "PHASE 2 · TRANSFORM!", "#38bdf8");
    if (GAME_DATA.RADIO_COMMS && GAME_DATA.RADIO_COMMS.bossPhase2 && GAME_DATA.RADIO_COMMS.bossPhase2[boss.def.id]) {
      pushRadio(state, GAME_DATA.RADIO_COMMS.bossPhase2[boss.def.id]);
    }
  }

  function enterBossPhase3(state) {
    const boss = state.boss;
    if (!boss || boss.phase >= 3 || !boss.def.phase3) return;

    boss.phase = 3;
    boss.phase3Anim = 0;
    boss.invuln = 1.4;
    boss.activePattern = null;
    boss.cannon = null;
    boss.patternIdx = 0;
    boss.patternTimer = 1.0;

    clearEnemyBullets(state, null, Infinity, true);
    if (AUDIO.playBossTransform) AUDIO.playBossTransform();
    AUDIO.playBossPhase();
    addHitstop(state, 0.065);
    addShake(state, 12, 0.7);
    addFlash(state, "#f43f5e", 0.45);
    addFloatingText(state, boss.x, boss.y + 18, "FINAL ECLIPSE!", "#f43f5e");
    if (GAME_DATA.RADIO_COMMS && GAME_DATA.RADIO_COMMS.bossPhase3 && GAME_DATA.RADIO_COMMS.bossPhase3[boss.def.id]) {
      pushRadio(state, GAME_DATA.RADIO_COMMS.bossPhase3[boss.def.id]);
    }
  }

  function damageBoss(state, dmg, partIndex = -1, giveCharge = true, isChargeShot = false) {
    const boss = state.boss;
    if (!boss || boss.state !== "fight" || boss.invuln > 0 || boss.submerged) return;

    if (giveCharge) addCharge(state, GAME_DATA.CONFIG.chargePerHit * 0.8, true);

    // 보스 타격 시 히트 콤보 타이머 소량 연장 (+0.18s)
    if (state.comboTimer > 0 && (state.comboExtendCd || 0) <= 0) {
      state.comboTimer = Math.min(2.6, state.comboTimer + 0.18);
      state.comboExtendCd = 0.12;
    }

    // 1페이즈 부위 주포 피격 처리
    if (partIndex >= 0 && boss.parts[partIndex] && boss.parts[partIndex].alive) {
      const pt = boss.parts[partIndex];
      pt.hp -= dmg;
      pt.hitFlash = 0.048;
      // 주포 피격 시 본체 체력도 65% 연동 감소
      boss.hp = Math.max(1, boss.hp - dmg * 0.65);
      boss.hitFlash = 0.036;

      if (pt.hp <= 0) {
        pt.alive = false;
        state.partsDestroyed = (state.partsDestroyed || 0) + 1;
        const px = boss.x + pt.def.offsetX;
        const py = boss.y + pt.def.offsetY;
        addScore(state, pt.def.score);
        if (AUDIO.playPartBreak) AUDIO.playPartBreak();
        else AUDIO.playExplosion("large");
        spawnExplosion(state, px, py, 44, "#f97316", true);
        spawnExplosion(state, px + (pt.def.offsetX < 0 ? -16 : 16), py + 10, 32, "#ef4444", true);
        spawnDetachedBossPart(state, boss, pt);
        addHitstop(state, 0.075);
        addShake(state, 12, 0.45);
        addFlash(state, "#fde047", 0.24);
        addFloatingText(state, px, py - 10, `${pt.def.name} BREAK!`, "#facc15");
        if (pt.def.drop) spawnItem(state, pt.def.drop, px, py);

        // 양쪽 주포 모두 파괴 시 즉시 2페이즈 개방
        if (boss.parts.every((part) => !part.alive)) {
          enterBossPhase2(state);
        }
      } else {
        AUDIO.playHit(true);
      }
      return;
    }

    // 본체(또는 2/3페이즈 코어) 피격 처리
    boss.hp -= dmg;
    boss.hitFlash = 0.042;
    // 피격 시 effects_sheet.png 4행 스파크 보장 출력
    if (Math.random() < 0.72) {
      const sx = boss.x + (Math.random() - 0.5) * boss.def.width * 0.55;
      const sy = boss.y + (Math.random() - 0.5) * boss.def.height * 0.45;
      pushParticle(state, {
        kind: "spark",
        x: sx,
        y: sy,
        vx: (Math.random() - 0.5) * 140,
        vy: 45 + Math.random() * 110,
        size: 2.4 + Math.random() * 1.4,
        color: "#fef08a",
        age: 0,
        life: 0.16 + Math.random() * 0.08,
      });
    }
    AUDIO.playHit(true);

    // v3.1 스트라이커즈 1945식 테크니컬 보너스 판정 (변신 + 무적 완료 후 온전 2.2초 내 차지샷 또는 근접 150px 누적 450 피해)
    if (boss.phase === 2 && boss.transformTimer <= 0 && boss.invuln <= 0 && boss.techWindow > 0 && !boss.techTriggered) {
      const p = state.player;
      const closeEnough = p && p.alive && distSq(p.x, p.y, boss.x, boss.y) <= 150 * 150;
      if (closeEnough) boss.techDamage = (boss.techDamage || 0) + dmg;
      if (isChargeShot || (boss.techDamage || 0) >= 450) {
        boss.techTriggered = true;
        boss.techWindow = 0;
        addScore(state, 10000);
        const bonusDmg = Math.round(boss.maxHp * 0.06);
        boss.hp = Math.max(1, boss.hp - bonusDmg);
        state.novaRings.push({
          x: boss.x,
          y: boss.y + 8,
          maxRadius: 125,
          age: 0,
          life: 0.45,
          color: "#38bdf8",
        });
        if (AUDIO.playTechnicalBonus) AUDIO.playTechnicalBonus();
        addFlash(state, "#38bdf8", 0.34);
        addShake(state, 8, 0.35);
        addFloatingText(state, boss.x, boss.y + 26, "TECHNICAL BONUS +10,000!", "#38bdf8");
      }
    }

    if (boss.phase === 1 && boss.hp <= boss.maxHp * boss.def.phase2HpRatio) {
      enterBossPhase2(state);
      return;
    }

    if (boss.phase === 2 && boss.def.phase3 && boss.hp <= boss.maxHp * (boss.def.phase3HpRatio || 0.28)) {
      enterBossPhase3(state);
      return;
    }

    if (boss.hp <= 0) {
      boss.hp = 0;
      boss.state = "dying";
      boss.submerged = false;
      boss.cannon = null;
      boss.activePattern = null;
      boss.chargeProgress = 0;
      boss.dyingExplodeCd = 0.02;
      state.bossDyingTimer = 1.5;
      state.bossKilledCount = (state.bossKilledCount || 0) + 1;
      // v5.0 보스 격파 1.5초 연쇄 폭발 + 0.95초 아케이드 슬로우 모션 + 파편 비산
      state.slowMoTimer = 0.95;
      clearEnemyBullets(state, null, Infinity, true, 0.25);
      addScore(state, boss.def.score);
      AUDIO.playExplosion("large");
      if (AUDIO.stopBgm) AUDIO.stopBgm();
      addHitstop(state, 0.08);
      addShake(state, 10, 1.5);
      addFlash(state, "#ffffff", 0.45);
      addFloatingText(state, boss.x, boss.y, `+${Math.round(boss.def.score * state.loopScale.score)}`, "#facc15");
      // 보스 격파 축하 금괴 3개 드롭
      [-42, 0, 42].forEach((ox) => spawnItem(state, "medal", boss.x + ox, boss.y + 10));
    }
  }

  function kickBossRecoil(boss, amount = 6) {
    boss.recoilY = Math.max(-15, (boss.recoilY || 0) - amount);
  }

  function emitBossMetalDebris(state, cx, cy, count, spreadSpeed = 190) {
    const isLite = GAME_DATA.CONFIG.quality === "lite";
    const n = isLite ? Math.max(2, Math.floor(count * 0.5)) : count;
    for (let i = 0; i < n; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 75 + Math.random() * spreadSpeed;
      pushParticle(state, {
        kind: i % 3 === 0 ? "spark" : "debris",
        x: cx + (Math.random() - 0.5) * 32,
        y: cy + (Math.random() - 0.5) * 24,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: i % 3 === 0 ? 2.4 + Math.random() * 1.4 : 3.2 + Math.random() * 2.8,
        color: i % 3 === 0 ? "#fef08a" : i % 2 === 0 ? "#cbd5e1" : "#64748b",
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 20,
        age: 0,
        life: 0.35 + Math.random() * 0.38,
      });
    }
  }

  function pickBossManeuverTarget(boss, cfg) {
    const bounds = boss.def.moveBoundsX || [68, cfg.width - 68];
    const minX = Math.max(58, bounds[0]);
    const maxX = Math.min(cfg.width - 58, bounds[1]);
    const goRight = boss.x < cfg.width * 0.5;
    const span = (maxX - minX) * 0.48;
    const baseX = goRight
      ? cfg.width * 0.5 + 34 + Math.random() * span
      : cfg.width * 0.5 - 34 - Math.random() * span;
    boss.targetX = clamp(baseX, minX, maxX);
    const yRange = boss.phase >= 2 ? 64 : 38;
    boss.targetY = clamp(boss.def.entryY - 14 + Math.random() * yRange, 88, 195);
  }

  function updateBoss(state, dt) {
    const boss = state.boss;
    if (!boss) return;

    const cfg = GAME_DATA.CONFIG;
    const def = boss.def;
    const p = state.player;
    const prevX = boss.x;

    if (boss.invuln > 0) boss.invuln = Math.max(0, boss.invuln - dt);
    if (boss.hitFlash > 0) boss.hitFlash = Math.max(0, boss.hitFlash - dt);
    boss.hoverPhase = (boss.hoverPhase || 0) + dt;
    // 사격 반동 부드러운 복귀
    if (boss.recoilY) {
      boss.recoilY *= Math.pow(0.0012, dt);
      if (Math.abs(boss.recoilY) < 0.05) boss.recoilY = 0;
    }
    if (boss.cannonRecoil) {
      boss.cannonRecoil *= Math.pow(0.0008, dt);
      if (Math.abs(boss.cannonRecoil) < 0.05) boss.cannonRecoil = 0;
    }

    // v7.0 다관절 보스 가동 파츠 실시간 보간 (외장 개방, 코어 주포 돌출, 좌우 기계 암 스윙)
    const targetWingOpen = boss.phase >= 2 ? (boss.transformSwapped || boss.transformTimer <= 0 ? 1 : boss.phase2Anim || 0) : 0;
    const targetCoreExtend = boss.phase >= 2 ? (boss.aiState === "charge_prep" || boss.aiState === "charge_fire" ? 1.35 : 1.0) : 0;
    boss.wingOpen = (boss.wingOpen || 0) + (targetWingOpen - (boss.wingOpen || 0)) * Math.min(1, dt * 4.5);
    boss.coreExtend = (boss.coreExtend || 0) + (targetCoreExtend - (boss.coreExtend || 0)) * Math.min(1, dt * 5.2);

    const tNow = boss.hoverPhase || 0;
    let targetArmL = 0;
    let targetArmR = 0;
    if (boss.phase >= 2) {
      if (boss.aiState === "rush_in" || boss.aiState === "rush_burst") {
        targetArmL = 0.52;
        targetArmR = -0.52;
      } else if (boss.aiState === "charge_prep" || boss.aiState === "charge_fire") {
        targetArmL = -0.36;
        targetArmR = 0.36;
      } else {
        targetArmL = 0.18 + Math.sin(tNow * 2.4) * 0.28;
        targetArmR = -0.18 + Math.cos(tNow * 2.1) * 0.28;
      }
    }
    boss.armSwingL = (boss.armSwingL || 0) + (targetArmL - (boss.armSwingL || 0)) * Math.min(1, dt * 4.2);
    boss.armSwingR = (boss.armSwingR || 0) + (targetArmR - (boss.armSwingR || 0)) * Math.min(1, dt * 4.2);

    // 0) 1페이즈 -> 2페이즈 1.8초 변신 시퀀스
    if (boss.transformTimer > 0) {
      const totalDur = boss.transformDuration || 1.8;
      boss.transformTimer = Math.max(0, boss.transformTimer - dt);
      boss.phase2Anim = Math.min(1, 1 - boss.transformTimer / totalDur);
      boss.x += (cfg.width * 0.5 - boss.x) * Math.min(1, dt * 2.5);
      boss.y += (def.entryY - boss.y) * Math.min(1, dt * 3.0);
      boss.vx *= Math.pow(0.02, dt);
      boss.tilt *= Math.pow(0.02, dt);

      const climaxThreshold = 0.52;
      if (!boss.transformSwapped && boss.transformTimer > climaxThreshold) {
        // 격렬한 진동 + 연쇄 폭발 + 금속 파편 비산
        boss.transformExplodeCd = (boss.transformExplodeCd || 0) - dt;
        if (boss.transformExplodeCd <= 0) {
          boss.transformExplodeCd = 0.14;
          const ex = boss.x + (Math.random() - 0.5) * def.width * 0.72;
          const ey = boss.y + (Math.random() - 0.5) * def.height * 0.75;
          spawnExplosion(state, ex, ey, 22 + Math.random() * 16, "#f97316");
          emitBossMetalDebris(state, ex, ey, 6, 210);
          AUDIO.playExplosion("small");
          addShake(state, 7 + boss.phase2Anim * 5, 0.18);
        }
      } else if (!boss.transformSwapped) {
        // 절정 순간: 히트스톱 + 화면 화이트 플래시 + 강한 흔들림 + 원형 충격파 링 + p1 -> p2 교체
        boss.transformSwapped = true;
        boss.visualPhase = 2;
        boss.transformPopScale = 1.22;
        addHitstop(state, 0.065);
        addFlash(state, "#ffffff", 0.78);
        addShake(state, 14, 0.52);
        state.novaRings.push({
          x: boss.x,
          y: boss.y,
          maxRadius: 225,
          age: 0,
          life: 0.52,
          color: "#ffffff",
        });
        state.novaRings.push({
          x: boss.x,
          y: boss.y,
          maxRadius: 155,
          age: 0,
          life: 0.42,
          color: "#38bdf8",
        });
        spawnExplosion(state, boss.x, boss.y, 44, "#fef08a");
        emitBossMetalDebris(state, boss.x, boss.y, 14, 260);
        AUDIO.playExplosion("large");
        AUDIO.playBossPhase();
      }

      if (boss.transformSwapped) {
        // 교체 직후 scale 1.22 -> 1.0 묵직하게 착지
        const postProg = 1 - boss.transformTimer / climaxThreshold;
        const ease = Math.pow(1 - clamp(postProg, 0, 1), 2.2);
        boss.transformPopScale = 1.0 + 0.22 * ease;
      }

      if (boss.transformTimer <= 0) {
        boss.transformPopScale = 1.0;
        boss.visualPhase = Math.max(2, boss.phase);
      }
      return;
    } else {
      if (boss.phase >= 2) {
        boss.visualPhase = boss.phase;
        if (boss.phase2Anim < 1) boss.phase2Anim = Math.min(1, boss.phase2Anim + dt * 1.15);
      }
      if (boss.transformPopScale > 1.001) {
        boss.transformPopScale = 1.0 + (boss.transformPopScale - 1.0) * Math.pow(0.01, dt);
      } else {
        boss.transformPopScale = 1.0;
      }
    }

    if (boss.transformTimer <= 0 && boss.invuln <= 0 && boss.techWindow > 0 && !boss.techTriggered) {
      boss.techWindow = Math.max(0, boss.techWindow - dt);
    }
    if (boss.phase >= 3 && boss.phase3Anim < 1) {
      boss.phase3Anim = Math.min(1, boss.phase3Anim + dt * 1.3);
    }

    // 추진기 불꽃 파티클 실시간 분사
    if (boss.state !== "dying" && !boss.submerged && cfg.quality !== "lite") {
      boss.thrusterCd = (boss.thrusterCd || 0) - dt;
      if (boss.thrusterCd <= 0) {
        boss.thrusterCd = boss.aiState === "rush_in" ? 0.045 : 0.085;
        const side = Math.random() < 0.5 ? -1 : 1;
        const ox = side * (def.width * 0.24);
        const oy = -def.height * 0.36;
        pushParticle(state, {
          kind: "thruster",
          x: boss.x + ox + (Math.random() - 0.5) * 6,
          y: boss.y + oy,
          vx: (Math.random() - 0.5) * 18,
          vy: -(55 + Math.random() * 55),
          size: boss.aiState === "rush_in" ? 4.2 : 3.0,
          color: boss.phase >= 2 ? "#38bdf8" : "#fb923c",
          age: 0,
          life: 0.16 + Math.random() * 0.1,
        });
      }
    }

    // 1) 보스 격파 1.5초 초대형 다층 연쇄 폭발 + 파편 비산 + 화면 흔들림 후 마지막 대폭발
    if (boss.state === "dying") {
      state.bossDyingTimer -= dt;
      boss.dyingExplodeCd = (boss.dyingExplodeCd || 0) - dt;
      if (boss.dyingExplodeCd <= 0) {
        boss.dyingExplodeCd = 0.09 + Math.random() * 0.05;
        const ex = boss.x + (Math.random() - 0.5) * def.width * 0.92;
        const ey = boss.y + (Math.random() - 0.5) * def.height * 0.95;
        spawnExplosion(state, ex, ey, 34 + Math.random() * 24, "#f97316", true);
        emitBossMetalDebris(state, ex, ey, 5, 230);
        AUDIO.playExplosion("small");
        addShake(state, 10, 0.22);
      }
      if (state.bossDyingTimer <= 0) {
        // 마지막 스트라이커즈식 초대형 다층 화염·연기 대폭발 + 원형 충격파 + 화이트 플래시
        spawnExplosion(state, boss.x, boss.y, 76, "#fef08a", true);
        [
          [-48, -24],
          [48, -24],
          [-42, 28],
          [42, 28],
          [0, 36],
        ].forEach(([ox, oy]) => {
          spawnExplosion(state, boss.x + ox, boss.y + oy, 46, "#f97316", true);
        });
        emitBossMetalDebris(state, boss.x, boss.y, 18, 280);
        state.novaRings.push({
          x: boss.x,
          y: boss.y,
          maxRadius: 245,
          age: 0,
          life: 0.58,
          color: "#fef08a",
        });
        addFlash(state, "#ffffff", 0.82);
        addShake(state, 16, 0.65);
        AUDIO.playExplosion("boss");
        state.lastBossSpeedKillTime = boss.def.speedKillTime || 45;
        state.boss = null;
        clearEnemyBullets(state);
        state.stageOutro = {
          active: true,
          timer: 0,
          phase: 1,
          startX: p.x,
          startY: p.y,
        };
      }
      return;
    }

    // 2) 보스 등장 연출 (화면 상단 밖에서 묵직하게 하강, 등장 중 무적)
    if (boss.state === "enter") {
      boss.invuln = Math.max(boss.invuln, 0.25);
      const remY = def.entryY - boss.y;
      const stepY = Math.max(54, remY * 2.15) * dt;
      boss.y += stepY;
      if (boss.y >= def.entryY - 0.5) {
        boss.y = def.entryY;
        boss.state = "fight";
        boss.invuln = 0.15;
        boss.aiState = "maneuver";
        boss.aiTimer = 2.8;
        boss.maneuverFireCd = 0.55;
        pickBossManeuverTarget(boss, cfg);
      }
      return;
    }

    // Stage 4 잠수항모(LEVIATHAN SUB) 잠수/부상 기믹 유지
    if (def.canSubmerge && boss.state === "fight" && !boss.cannon && boss.aiState === "maneuver") {
      if (boss.submerged) {
        boss.submergeTimer -= dt;
        boss.x += boss.moveDir * 96 * dt;
        if (boss.x <= def.moveBoundsX[0]) { boss.x = def.moveBoundsX[0]; boss.moveDir = 1; }
        else if (boss.x >= def.moveBoundsX[1]) { boss.x = def.moveBoundsX[1]; boss.moveDir = -1; }
        if (boss.submergeTimer <= 0) {
          boss.submerged = false;
          boss.submergeCooldown = 12.0;
          addShake(state, 5, 0.25);
          addFloatingText(state, boss.x, boss.y + 10, "SURFACING!", "#38bdf8");
        }
        return;
      } else {
        boss.submergeCooldown -= dt;
        if (boss.submergeCooldown <= 0 && !boss.activePattern) {
          boss.submerged = true;
          boss.submergeTimer = 1.75;
          addFloatingText(state, boss.x, boss.y + 10, "DIVE!", "#bae6fd");
          return;
        }
      }
    }

    // 체력 50% 이하 보스 본체에서 검은 연기/스파크
    if (boss.hp <= boss.maxHp * 0.5) {
      emitDamageSmoke(state, boss.x + (Math.random() - 0.5) * 90, boss.y + (Math.random() - 0.5) * 30, dt, 22);
    }

    state.bossFightTime += dt;
    const isP2 = boss.phase >= 2;
    const isP3 = boss.phase >= 3;
    const tempo = isP3 ? 1.48 : isP2 ? 1.32 : 1.0;
    const extra = state.loopScale.extraBullets || 0;
    const bSpdMult = state.loopScale.bulletSpeed;
    const cdMult = state.loopScale.cooldown;
    const trueModeMult = isP3 && (state.continues === 0 || state.difficultyId === "ace") ? 0.88 : 1.0;

    // 3) 1페이즈 살아 있는 부위 주포 개별 사격 + 손상 연기
    if (boss.phase === 1) {
      boss.parts.forEach((pt) => {
        const ox = boss.x + pt.def.offsetX;
        const oy = boss.y + pt.def.offsetY;
        if (!pt.alive) {
          emitDamageSmoke(state, ox, oy, dt, 10);
          return;
        }
        if (pt.hp <= pt.maxHp * 0.5) {
          emitDamageSmoke(state, ox, oy, dt, 16);
        }
        if (pt.hitFlash > 0) pt.hitFlash = Math.max(0, pt.hitFlash - dt);
        if (pt.recoil > 0) pt.recoil = Math.max(0, pt.recoil - dt * 28);
        pt.fireTimer -= dt;
        if (pt.fireTimer <= 0) {
          const atk = pt.def.attack;
          pt.fireTimer += atk.cooldown * cdMult;
          pt.recoil = 6.5;
          const aim = Math.atan2(p.y - (oy + 10), p.x - ox);
          const spd = atk.speed * bSpdMult;
          pt.attackToggle = (pt.attackToggle || 0) + 1;
          if (atk.type === "car_barrage" || atk.type === "engine_barrage") {
            if (pt.attackToggle % 2 === 1) {
              const count = (atk.ringCount || 6) + extra;
              const baseAng = boss.spinAngle + (pt.def.offsetX < 0 ? 0 : 0.4);
              for (let k = 0; k < count; k++) {
                const a = baseAng + (Math.PI * 2 * k) / count;
                spawnEnemyBullet(state, ox, oy + 6, Math.cos(a) * (spd * 0.88), Math.sin(a) * (spd * 0.88), atk.radius, atk.color, "diamond");
              }
            } else {
              const angs = buildSpreadAngles(atk.angles, Math.floor(pt.attackToggle / 2), atk.alternateEvenOdd, extra);
              angs.forEach((deg) => {
                const a = aim + deg * DEG2RAD;
                spawnEnemyBullet(state, ox, oy + 10, Math.cos(a) * spd, Math.sin(a) * spd, atk.radius, "#facc15", "plasma");
              });
            }
          } else {
            const angs = buildSpreadAngles(atk.angles, pt.attackToggle, atk.alternateEvenOdd, extra);
            angs.forEach((deg) => {
              const a = aim + deg * DEG2RAD;
              spawnEnemyBullet(state, ox, oy + 10, Math.cos(a) * spd, Math.sin(a) * spd, atk.radius, atk.color, "plasma");
            });
          }
        }
      });
    }

    // 4) 레이저 캐논(boss.cannon) 진행 & 충돌 판정
    if (boss.cannon) {
      boss.cannon.age += dt;
      const isFiring = boss.cannon.age >= boss.cannon.telegraph;
      if (isFiring) {
        if (!boss.cannon.didRecoil) {
          boss.cannon.didRecoil = true;
          kickBossRecoil(boss, 12);
          boss.cannonRecoil = 14;
          addShake(state, 7, 0.35);
          AUDIO.playExplosion("medium");
        }
        // 레이저 발사 구간 동안 보스 좌우에서 측면 견제탄 발사 (2페이즈 추가 강화)
        const firingElapsed = boss.cannon.age - boss.cannon.telegraph;
        const flankShotsDone = boss.cannon.flankShotsDone || 0;
        const maxFlanks = isP2 ? 3 : 2;
        const nextFlankTime = 0.14 + flankShotsDone * 0.32;
        if (flankShotsDone < maxFlanks && firingElapsed >= nextFlankTime) {
          boss.cannon.flankShotsDone = flankShotsDone + 1;
          const flankSpd = (isP2 ? 195 : 175) * bSpdMult;
          const flankOffsets = boss.cannon.kind === "twin_cannon" ? [-26, 26] : [-72, 72];
          const spreadDegs = flankShotsDone % 2 === 0 ? [-18, 0, 18] : [-12, 12];
          flankOffsets.forEach((ox) => {
            const sx = boss.x + ox;
            const sy = boss.y + 22;
            const baseAng = Math.PI * 0.5 + (ox < 0 ? -0.18 : 0.18);
            spreadDegs.forEach((deg) => {
              const a = baseAng + deg * DEG2RAD;
              spawnEnemyBullet(state, sx, sy, Math.cos(a) * flankSpd, Math.sin(a) * flankSpd, 3.8, "#facc15", "orb");
            });
          });
        }

        if (p.alive && p.respawnState === "active" && p.invuln <= 0) {
          const halfW = boss.cannon.width * 0.5 + p.shipDef.stats.hitboxRadius - 2;
          const offsets = boss.cannon.offsetsX || [0];
          for (let cIdx = 0; cIdx < offsets.length; cIdx++) {
            const beamX = boss.x + offsets[cIdx];
            if (Math.abs(p.x - beamX) <= halfW && p.y > boss.y + 10) {
              damagePlayer(state);
              break;
            }
          }
        }
      }
      if (boss.cannon.age >= boss.cannon.telegraph + boss.cannon.duration) {
        boss.cannon = null;
      }
    }

    // 5) 상태 머신 기반 다중 패턴 AI (패턴 A: 기동 견제 -> 패턴 B: 차징 강공격 -> 패턴 C: 압박 돌진)
    if (boss.aiState === "maneuver") {
      // 패턴 A: 목표 지점으로 부드럽게 기동하며 부채꼴 + 플레이어 조준탄 조합
      boss.chargeProgress = 0;
      const dx = boss.targetX - boss.x;
      const dy = boss.targetY - boss.y;
      const dist = Math.hypot(dx, dy);
      const moveSpd = (isP2 ? 132 : 90) * (isP3 ? 1.15 : 1);
      if (dist > 6) {
        const step = Math.min(dist, moveSpd * dt);
        boss.x += (dx / dist) * step;
        boss.y += (dy / dist) * step;
      } else {
        boss.movePickCd = (boss.movePickCd || 0) - dt;
        if (boss.movePickCd <= 0) {
          pickBossManeuverTarget(boss, cfg);
          boss.movePickCd = isP2 ? 0.3 : 0.55;
        }
      }

      boss.maneuverFireCd = (boss.maneuverFireCd || 0) - dt;
      if (boss.maneuverFireCd <= 0) {
        boss.maneuverFireCd = (isP2 ? 0.78 : 1.12) * cdMult * trueModeMult;
        boss.patternIdx = (boss.patternIdx || 0) + 1;
        kickBossRecoil(boss, 5.5);

        // 부채꼴 탄막
        const fanBase = isP2 ? [-42, -28, -14, 0, 14, 28, 42] : [-30, -15, 0, 15, 30];
        const fanAngs = buildSpreadAngles(fanBase, boss.patternIdx, true, extra);
        const fanSpd = (isP2 ? 225 : 198) * bSpdMult;
        fanAngs.forEach((deg) => {
          const a = Math.PI * 0.5 + deg * DEG2RAD;
          spawnEnemyBullet(state, boss.x, boss.y + 22, Math.cos(a) * fanSpd, Math.sin(a) * fanSpd, 4.0, isP2 ? "#f97316" : "#facc15", "orb");
        });

        // 플레이어 조준탄 조합
        const aimSpd = (isP2 ? 290 : 255) * bSpdMult;
        const aim = getAimAngle(boss.x, boss.y + 20, p, aimSpd, isP2 ? 0.22 : 0.08);
        const aimSpread = isP2 ? [-14, -7, 0, 7, 14] : [-10, 0, 10];
        aimSpread.forEach((deg) => {
          const a = aim + deg * DEG2RAD;
          spawnEnemyBullet(state, boss.x, boss.y + 20, Math.cos(a) * aimSpd, Math.sin(a) * aimSpd, 3.6, "#38bdf8", "needle");
        });
      }

      boss.aiTimer -= dt;
      if (boss.aiTimer <= 0) {
        // 다음 패턴 선택: B (차징 강공격) 또는 C (압박 돌진) 교대
        boss.aiCycleIdx = (boss.aiCycleIdx || 0) + 1;
        if (boss.aiCycleIdx % 2 === 1) {
          // 패턴 B 진입 (0.8초 차징 예고)
          boss.aiState = "charge_prep";
          boss.aiTimer = 0.8;
          boss.chargeProgress = 0;
          boss.chargeMode = Math.floor(boss.aiCycleIdx / 2) % 2 === 0 ? "laser" : "barrage";
          boss.chargeAimX = p.x;
          boss.chargeAimAngle = Math.atan2(p.y - (boss.y + 18), p.x - boss.x);
          AUDIO.playChargeReady();
          if (boss.chargeMode === "laser") {
            const isTwin = isP2 && (def.id === "sky_citadel" || def.id === "leviathan_sub" || def.id === "eclipse_emperor");
            boss.cannon = {
              kind: isTwin ? "twin_cannon" : "center_cannon",
              offsetsX: isTwin ? [-48, 48] : [0],
              telegraph: 0.8,
              duration: isP2 ? 1.05 : 0.85,
              width: isP2 ? (isTwin ? 34 : 48) : 38,
              age: 0,
            };
          }
        } else {
          // 패턴 C 진입 (압박 돌진 예고)
          boss.aiState = "rush_prep";
          boss.aiTimer = isP2 ? 0.28 : 0.38;
          boss.rushTargetX = clamp(p.x * 0.65 + cfg.width * 0.175, 84, cfg.width - 84);
          boss.rushTargetY = Math.min(cfg.height * 0.48, isP2 ? 320 : 295);
          AUDIO.playChargeReady();
        }
      }
    } else if (boss.aiState === "charge_prep") {
      // 패턴 B 예고: 제자리 정지 + 0.8초간 코어 에너지 수렴 & 붉은 조준선
      boss.chargeProgress = clamp(1 - boss.aiTimer / 0.8, 0, 1);
      if (boss.chargeMode === "barrage") {
        // 조준선은 초반 0.5초간 플레이어를 추적 후 락온
        if (boss.chargeProgress < 0.65) {
          boss.chargeAimX = p.x;
          boss.chargeAimAngle = Math.atan2(p.y - (boss.y + 18), p.x - boss.x);
        }
      }
      // 코어로 빨려 들어가는 차징 파티클
      if (Math.random() < dt * 28) {
        const ang = Math.random() * Math.PI * 2;
        const dist = 42 + Math.random() * 26;
        pushParticle(state, {
          kind: "spark",
          x: boss.x + Math.cos(ang) * dist,
          y: boss.y + 12 + Math.sin(ang) * dist,
          vx: -Math.cos(ang) * (dist * 4.5),
          vy: -Math.sin(ang) * (dist * 4.5),
          size: 2.1,
          color: boss.chargeMode === "laser" ? "#f43f5e" : "#fde047",
          age: 0,
          life: 0.18,
        });
      }

      boss.aiTimer -= dt;
      if (boss.aiTimer <= 0) {
        boss.aiState = "charge_fire";
        boss.chargeProgress = 1;
        if (boss.chargeMode === "laser") {
          boss.aiTimer = isP2 ? 1.08 : 0.88;
        } else {
          boss.chargeBurstLeft = isP2 ? 7 : 5;
          boss.chargeBurstCd = 0;
          boss.aiTimer = isP2 ? 1.1 : 0.9;
        }
      }
    } else if (boss.aiState === "charge_fire") {
      // 패턴 B 발사: 굵은 레이저 또는 고속 집중 탄막
      if (boss.chargeMode === "barrage") {
        boss.chargeBurstCd -= dt;
        if (boss.chargeBurstLeft > 0 && boss.chargeBurstCd <= 0) {
          boss.chargeBurstLeft -= 1;
          boss.chargeBurstCd = isP2 ? 0.1 : 0.13;
          kickBossRecoil(boss, 7.5);
          const spd = (isP2 ? 345 : 310) * bSpdMult;
          const angs = isP2 ? [-10, -5, 0, 5, 10] : [-6, 0, 6];
          angs.forEach((deg) => {
            const a = boss.chargeAimAngle + deg * DEG2RAD;
            spawnEnemyBullet(state, boss.x, boss.y + 18, Math.cos(a) * spd, Math.sin(a) * spd, 4.0, "#ef4444", "needle");
          });
          if (isP2 && boss.chargeBurstLeft % 2 === 0) {
            [-36, 36].forEach((ox) => {
              const a = boss.chargeAimAngle + (ox < 0 ? -0.18 : 0.18);
              spawnEnemyBullet(state, boss.x + ox, boss.y + 18, Math.cos(a) * (spd * 0.78), Math.sin(a) * (spd * 0.78), 4.0, "#facc15", "plasma");
            });
          }
          AUDIO.playExplosion("small");
        }
        if (boss.chargeBurstLeft <= 0 && boss.aiTimer <= 0.15) {
          boss.aiTimer = 0;
        }
      }

      boss.aiTimer -= dt;
      if (boss.aiTimer <= 0 && !boss.cannon) {
        boss.chargeProgress = 0;
        boss.aiState = "maneuver";
        boss.aiTimer = (isP2 ? 2.1 : 3.0) * trueModeMult;
        boss.maneuverFireCd = isP2 ? 0.42 : 0.65;
        pickBossManeuverTarget(boss, cfg);
      }
    } else if (boss.aiState === "rush_prep") {
      // 패턴 C 예고: 살짝 뒤로 당기며 추진기 부스트
      boss.y += (def.entryY - 16 - boss.y) * Math.min(1, dt * 8);
      boss.aiTimer -= dt;
      if (boss.aiTimer <= 0) {
        boss.aiState = "rush_in";
        addShake(state, 4, 0.2);
      }
    } else if (boss.aiState === "rush_in") {
      // 패턴 C 전진 돌진: 화면 중하단으로 빠르게 돌진
      const dx = boss.rushTargetX - boss.x;
      const dy = boss.rushTargetY - boss.y;
      const dist = Math.hypot(dx, dy);
      const rushSpd = (isP2 ? 360 : 275) * (isP3 ? 1.12 : 1);
      if (dist > 8) {
        const step = Math.min(dist, rushSpd * dt);
        boss.x += (dx / dist) * step;
        boss.y += (dy / dist) * step;
      } else {
        boss.aiState = "rush_burst";
        boss.rushBurstsLeft = isP2 ? 3 : 2;
        boss.rushBurstCd = 0.04;
      }
    } else if (boss.aiState === "rush_burst") {
      // 패턴 C 정점: 원형 / 교차 나선 탄막 살포
      boss.rushBurstCd -= dt;
      if (boss.rushBurstsLeft > 0 && boss.rushBurstCd <= 0) {
        boss.rushBurstsLeft -= 1;
        boss.rushBurstCd = isP2 ? 0.22 : 0.30;
        kickBossRecoil(boss, 7);
        const count = (isP2 ? 14 : 12) + extra;
        const spd = (isP2 ? 215 : 190) * bSpdMult;
        for (let i = 0; i < count; i++) {
          const a = boss.spinAngle + (Math.PI * 2 * i) / count;
          spawnEnemyBullet(state, boss.x, boss.y + 12, Math.cos(a) * spd, Math.sin(a) * spd, 4.0, isP2 ? "#ef4444" : "#f97316", "diamond");
          if (isP2) {
            const a2 = -boss.spinAngle + (Math.PI * 2 * i) / count;
            spawnEnemyBullet(state, boss.x, boss.y + 12, Math.cos(a2) * (spd * 0.82), Math.sin(a2) * (spd * 0.82), 3.8, "#facc15", "orb");
          }
        }
        boss.spinAngle += (isP2 ? 18 : 14) * DEG2RAD;
        AUDIO.playExplosion("small");
      }
      if (boss.rushBurstsLeft <= 0 && boss.rushBurstCd <= -0.18) {
        boss.aiState = "rush_out";
        pickBossManeuverTarget(boss, cfg);
        boss.targetY = def.entryY;
        if (isP2) {
          // 2페이즈 후퇴 시작 시 추가 조준 견제탄
          const aim = getAimAngle(boss.x, boss.y + 16, p, 265 * bSpdMult, 0.15);
          [-18, 0, 18].forEach((deg) => {
            const a = aim + deg * DEG2RAD;
            spawnEnemyBullet(state, boss.x, boss.y + 16, Math.cos(a) * 265 * bSpdMult, Math.sin(a) * 265 * bSpdMult, 3.8, "#38bdf8", "needle");
          });
        }
      }
    } else if (boss.aiState === "rush_out") {
      // 패턴 C 후퇴: 상단 전투 위치로 복귀
      const dx = boss.targetX - boss.x;
      const dy = boss.targetY - boss.y;
      const dist = Math.hypot(dx, dy);
      const backSpd = isP2 ? 265 : 210;
      if (dist > 8) {
        const step = Math.min(dist, backSpd * dt);
        boss.x += (dx / dist) * step;
        boss.y += (dy / dist) * step;
      } else {
        boss.aiState = "maneuver";
        boss.aiTimer = (isP2 ? 2.2 : 3.0) * trueModeMult;
        boss.maneuverFireCd = isP2 ? 0.45 : 0.65;
        pickBossManeuverTarget(boss, cfg);
      }
    }

    // 좌우 이동 속도에 비례한 미세 기울기 계산 (최대 ±5도)
    const instVx = dt > 0.0001 ? (boss.x - prevX) / dt : 0;
    boss.vx += (instVx - boss.vx) * Math.min(1, dt * 10);
    const maxTilt = 5 * DEG2RAD;
    boss.tilt = clamp((boss.vx / 135) * maxTilt, -maxTilt, maxTilt);

    // 7) 보스 선체와 플레이어 직접 충돌 체크
    if (p.alive && p.respawnState === "active" && p.invuln <= 0) {
      const hitX = Math.abs(p.x - boss.x) < def.width * 0.36;
      const hitY = Math.abs(p.y - boss.y) < def.height * 0.36;
      if (hitX && hitY) {
        damagePlayer(state);
      }
    }
  }

  function executeBossPatternStep(state, boss, active) {
    const pat = active.def;
    const p = state.player;
    const spd = (pat.speed || 200) * state.loopScale.bulletSpeed;
    const extra = state.loopScale.extraBullets || 0;
    active.stepIdx = (active.stepIdx || 0) + 1;
    const stepToggle = active.stepIdx - 1;

    if (pat.type === "twin_stream") {
      pat.offsetsX.forEach((ox) => {
        spawnEnemyBullet(state, boss.x + ox, boss.y + 34, 0, spd, pat.radius, pat.color, "needle");
      });
      if (extra >= 2 && stepToggle % 2 === 1) {
        const aim = getAimAngle(boss.x, boss.y + 26, p, spd * 0.95, 0.2);
        spawnEnemyBullet(state, boss.x, boss.y + 26, Math.cos(aim) * (spd * 0.95), Math.sin(aim) * (spd * 0.95), pat.radius, "#facc15", "needle");
      }
    } else if (pat.type === "wide_fan") {
      const angs = buildSpreadAngles(pat.angles, stepToggle, pat.alternateEvenOdd, extra);
      angs.forEach((deg) => {
        const a = Math.PI * 0.5 + deg * DEG2RAD;
        spawnEnemyBullet(state, boss.x, boss.y + 24, Math.cos(a) * spd, Math.sin(a) * spd, pat.radius + 0.8, pat.color, "orb");
      });
    } else if (pat.type === "spiral_burst") {
      const count = (pat.count || 12) + extra;
      for (let i = 0; i < count; i++) {
        const a = boss.spinAngle + (Math.PI * 2 * i) / count;
        spawnEnemyBullet(state, boss.x, boss.y + 12, Math.cos(a) * spd, Math.sin(a) * spd, pat.radius, pat.color, "diamond");
      }
      boss.spinAngle += (pat.spinDeg || 14) * DEG2RAD;
    } else if (pat.type === "aimed_barrage" || pat.type === "ace_barrage") {
      const useLead = pat.lead && stepToggle % 2 === 1 ? pat.lead : 0;
      const aim = getAimAngle(boss.x, boss.y + 20, p, spd, useLead);
      const angs = buildSpreadAngles(pat.angles, stepToggle, pat.alternateEvenOdd, extra);
      angs.forEach((deg) => {
        const a = aim + deg * DEG2RAD;
        spawnEnemyBullet(state, boss.x, boss.y + 20, Math.cos(a) * spd, Math.sin(a) * spd, pat.radius, pat.color, "needle");
      });
    } else if (pat.type === "side_fans") {
      const angs = buildSpreadAngles(pat.angles, stepToggle, pat.alternateEvenOdd, extra);
      pat.offsetsX.forEach((ox) => {
        angs.forEach((deg) => {
          const a = Math.PI * 0.5 + deg * DEG2RAD;
          spawnEnemyBullet(state, boss.x + ox, boss.y + 20, Math.cos(a) * spd, Math.sin(a) * spd, pat.radius, pat.color, "plasma");
        });
      });
    } else if (pat.type === "cross_spiral") {
      const count = (pat.count || 10) + extra;
      for (let i = 0; i < count; i++) {
        const a1 = boss.spinAngle + (Math.PI * 2 * i) / count;
        const a2 = -boss.spinAngle + (Math.PI * 2 * i) / count;
        spawnEnemyBullet(state, boss.x, boss.y + 12, Math.cos(a1) * spd, Math.sin(a1) * spd, pat.radius, pat.colorA || "#ef4444", "diamond");
        spawnEnemyBullet(state, boss.x, boss.y + 12, Math.cos(a2) * (spd * 0.88), Math.sin(a2) * (spd * 0.88), pat.radius, pat.colorB || "#facc15", "orb");
      }
      boss.spinAngle += (pat.spinDeg || 16) * DEG2RAD;
    }
  }

  // ==================== 투사체 & 충돌 판정 ====================

  function findNearestTarget(state, x, y) {
    let best = null;
    let bestD = Infinity;

    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.y < -10) continue;
      const d = distSq(x, y, e.x, e.y);
      if (d < bestD) {
        bestD = d;
        best = { x: e.x, y: e.y };
      }
    }

    if (state.boss && state.boss.state === "fight") {
      const boss = state.boss;
      const d = distSq(x, y, boss.x, boss.y);
      if (d < bestD) {
        best = { x: boss.x, y: boss.y };
      }
    }
    return best;
  }

  function damageAllEnemiesInArea(state, cx, cy, radius, dmg, giveCharge = true, bossMult = 1.0, isChargeShot = false) {
    const rSq = radius * radius;
    const snapshot = state.enemies.slice();
    for (let i = snapshot.length - 1; i >= 0; i--) {
      const e = snapshot[i];
      if (!e || e.dead || e.hp <= 0) continue;
      if (distSq(cx, cy, e.x, e.y) <= (radius + e.radius) * (radius + e.radius)) {
        damageEnemy(state, e, -1, dmg, giveCharge);
      }
    }

    const boss = state.boss;
    if (boss && boss.state === "fight") {
      const bossDmg = dmg * bossMult;
      let hitPart = false;
      if (boss.phase === 1) {
        for (let k = 0; k < boss.parts.length; k++) {
          const pt = boss.parts[k];
          if (!pt.alive) continue;
          const px = boss.x + pt.def.offsetX;
          const py = boss.y + pt.def.offsetY;
          if (distSq(cx, cy, px, py) <= (radius + pt.def.radius) * (radius + pt.def.radius)) {
            damageBoss(state, bossDmg * 0.8, k, giveCharge, isChargeShot);
            hitPart = true;
          }
        }
      }
      if (!hitPart && distSq(cx, cy, boss.x, boss.y) <= rSq + 65 * 65) {
        damageBoss(state, bossDmg, -1, giveCharge, isChargeShot);
      }
    }
  }

  function detonateFlak(state, b) {
    spawnExplosion(state, b.x, b.y, b.flakRadius * 0.78, "#f97316");
    state.novaRings.push({ x: b.x, y: b.y, maxRadius: b.flakRadius, age: 0, life: 0.36, color: "#fb923c" });
    AUDIO.playExplosion("large");
    addShake(state, 7, 0.28);
    if (b.clearBullets) {
      clearEnemyBullets(state, { x: b.x, y: b.y }, b.flakRadius);
    }
    damageAllEnemiesInArea(state, b.x, b.y, b.flakRadius, b.dmg, false, 1.0, !!b.isChargeShot);
  }

  function updatePlayerBullets(state, dt) {
    const cfg = GAME_DATA.CONFIG;
    const bullets = state.playerBullets;
    const initialLen = bullets.length;
    let write = 0;

    for (let i = 0; i < initialLen; i++) {
      const b = bullets[i];

      // 유도 로켓 추적 조향
      if (b.kind === "rocket") {
        b.age += dt;
        const target = findNearestTarget(state, b.x, b.y);
        if (target) {
          const desired = Math.atan2(target.y - b.y, target.x - b.x);
          const cur = Math.atan2(b.vy, b.vx);
          let diff = desired - cur;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const next = cur + clamp(diff, -b.turnRate * dt, b.turnRate * dt);
          b.vx = Math.cos(next) * b.speed;
          b.vy = Math.sin(next) * b.speed;
        }
        if (Math.random() < 0.45) {
          pushParticle(state, {
            x: b.x,
            y: b.y,
            vx: 0,
            vy: 25,
            size: 2.5,
            color: "#bae6fd",
            age: 0,
            life: 0.16,
          });
        }
      }

      // 포트리스 공중 폭뢰 타이머 기폭
      if (b.kind === "flak") {
        b.age += dt;
        if (b.age >= b.detonateTime) {
          detonateFlak(state, b);
          continue;
        }
      }

      // 포트리스 중구경 로켓 & 팔콘 윙맨 미니 로켓: 짧은 회색 연기 꼬리 (과밀 시 생략)
      if (
        (b.style === "fortress_rocket" || b.style === "falcon_mini_rocket") &&
        state.particles.length < (cfg.activeMaxParticles || cfg.maxParticles || 150) - 24 &&
        Math.random() < (b.style === "fortress_rocket" ? 0.32 : 0.4)
      ) {
        pushParticle(state, {
          kind: "smoke",
          x: b.x + (Math.random() - 0.5) * 2,
          y: b.y + 7,
          vx: (Math.random() - 0.5) * 10,
          vy: 26,
          size: b.style === "fortress_rocket" ? 3.2 : 2.3,
          color: "#64748b",
          age: 0,
          life: 0.16,
        });
      }

      // 포트리스 화염 파편 수명 만료
      if (b.kind === "shrapnel") {
        b.age = (b.age || 0) + dt;
        if (b.age >= (b.maxLife || 0.24)) {
          continue;
        }
      }

      // 발키리-X LV.3+ 외곽 초승달 굴절파: 적 쪽으로 부드럽게 휘어짐
      if (b.curvedCrescent) {
        const tgt = findNearestTarget(state, b.x, b.y);
        if (tgt && tgt.y < b.y + 40) {
          const desired = Math.atan2(tgt.y - b.y, tgt.x - b.x);
          const cur = Math.atan2(b.vy, b.vx);
          let diff = desired - cur;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const next = cur + clamp(diff, -2.6 * dt, 2.6 * dt);
          const spd = b.speed || Math.hypot(b.vx, b.vy);
          b.vx = Math.cos(next) * spd;
          b.vy = Math.sin(next) * spd;
        }
      }

      // 템페스트-V 왕복 부메랑 디스크 업데이트
      if (b.kind === "boomerang") {
        b.age = (b.age || 0) + dt;
        b.vy += (b.giga ? 940 : 880) * dt;
        b.vx *= Math.pow(0.28, dt);
        if (b.bossHitCd > 0) b.bossHitCd = Math.max(0, b.bossHitCd - dt);
        if (b.age >= (b.maxLife || 1.45)) continue;
      }

      // 발키리 윙맨 트윈 에너지 링: 사인파 좌우 진동 궤적
      if (b.style === "valkyrie_ring" && b.waveAmp) {
        b.age = (b.age || 0) + dt;
        b.y += b.vy * dt;
        b.x = b.baseX + Math.sin(b.age * (b.waveFreq || 16) + (b.wavePhase || 0)) * b.waveAmp;
      } else {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
      }

      // 크림슨-R 외곽 도탄 플라즈마: 화면 좌우 벽면 반사
      if (b.bouncesLeft > 0) {
        if (b.x < 10 && b.vx < 0) {
          b.x = 10;
          b.vx = -b.vx;
          b.bouncesLeft -= 1;
          spawnHitSparks(state, b.x, b.y, "#fb7185");
        } else if (b.x > cfg.width - 10 && b.vx > 0) {
          b.x = cfg.width - 10;
          b.vx = -b.vx;
          b.bouncesLeft -= 1;
          spawnHitSparks(state, b.x, b.y, "#fb7185");
        }
      }

      if (b.y < -30 || b.y > cfg.height + 30 || b.x < -30 || b.x > cfg.width + 30) {
        continue;
      }

      let hit = false;
      const pRef = state.player;
      const pbDistSq = (cfg.crimsonPointBlankDist || 120) * (cfg.crimsonPointBlankDist || 120);
      const pbMult = cfg.crimsonPointBlankMult || 1.35;

      // 1) 일반 적 피격 체크
      for (let j = state.enemies.length - 1; j >= 0; j--) {
        const e = state.enemies[j];
        if (!e || e.dead) continue;
        if (b.hitIds && b.hitIds.has(e)) continue;
        if (b.kind === "boomerang" && b.hitCooldowns) {
          const nextOk = b.hitCooldowns.get(e) || 0;
          if (b.age < nextOk) continue;
        }
        const r = b.radius + e.radius;
        if (distSq(b.x, b.y, e.x, e.y) <= r * r) {
          let effDmg = b.dmg;
          if (b.isCrimson && pRef && distSq(pRef.x, pRef.y, e.x, e.y) <= pbDistSq) {
            effDmg *= pbMult;
          }
          if (b.burnChance && Math.random() < b.burnChance) {
            e.burnTimer = cfg.crimsonBurnDuration || 2.4;
            e.burnDps = pRef && pRef.power >= 5 ? 28 : 18;
          }
          if (b.kind === "flak") {
            hit = true;
            detonateFlak(state, b);
          } else if (b.kind === "boomerang") {
            if (b.hitCooldowns) b.hitCooldowns.set(e, b.age + 0.18);
            spawnHitEffect(state, b.x, b.y, b.style, 0);
            damageEnemy(state, e, j, effDmg, true);
            hit = false;
          } else if (b.blastRadius > 0) {
            hit = true;
            spawnExplosion(state, b.x, b.y, b.blastRadius * 0.65, b.color);
            spawnHitEffect(state, b.x, b.y, b.style, b.blastRadius);
            if (b.burnBulletsRadius > 0) {
              clearEnemyBullets(state, { x: b.x, y: b.y }, b.burnBulletsRadius, false);
            }
            if (b.napalmEmber && state.flameZones && state.flameZones.length < 6) {
              state.flameZones.push({
                x: b.x,
                y: b.y,
                radius: pRef && pRef.power >= 5 ? 38 : 30,
                age: 0,
                life: 1.4,
                tickTimer: 0.05,
                dmg: pRef && pRef.power >= 5 ? 11 : 7,
              });
            }
            damageAllEnemiesInArea(state, b.x, b.y, b.blastRadius, effDmg, !b.isChargeShot && !b.fromBomb, b.fromBomb ? 0.65 : 1.0, !!b.isChargeShot);
            if (b.shrapnelCount > 0) {
              spawnFortressShrapnel(state, b.x, b.y, b.shrapnelCount, b.shrapnelDmg || 4.5);
            }
          } else {
            spawnHitEffect(state, b.x, b.y, b.style, 0);
            if (b.chainLightning) {
              triggerChainLightning(state, e, effDmg * 0.45, b.chainCount || 3);
            }
            damageEnemy(state, e, j, effDmg, !b.isChargeShot && !b.fromBomb);
            if (b.resonanceBlast > 0) {
              state.novaRings.push({ x: e.x, y: e.y, maxRadius: b.resonanceBlast, age: 0, life: 0.22, color: "#c084fc" });
              damageAllEnemiesInArea(state, e.x, e.y, b.resonanceBlast, effDmg * 0.52, false, 0.5);
            }
            if (b.pierceLeft > 0) {
              b.pierceLeft -= 1;
              if (b.hitIds) b.hitIds.add(e);
              hit = false;
            } else {
              hit = true;
            }
          }
          if (hit) break;
        }
      }

      // 2) 보스 및 부위 주포 피격 체크
      if (!hit && state.boss && state.boss.state === "fight") {
        const boss = state.boss;
        let hitPartIdx = -1;

        if (boss.phase === 1) {
          for (let k = 0; k < boss.parts.length; k++) {
            const pt = boss.parts[k];
            if (!pt.alive) continue;
            const px = boss.x + pt.def.offsetX;
            const py = boss.y + pt.def.offsetY;
            const r = b.radius + pt.def.radius;
            if (distSq(b.x, b.y, px, py) <= r * r) {
              hitPartIdx = k;
              break;
            }
          }
        }

        const hitHull =
          hitPartIdx >= 0 ||
          (Math.abs(b.x - boss.x) <= boss.def.width * 0.42 + b.radius &&
            Math.abs(b.y - boss.y) <= boss.def.height * 0.36 + b.radius);

        if (hitHull) {
          if (b.kind === "boomerang") {
            if ((b.bossHitCd || 0) <= 0) {
              b.bossHitCd = 0.26;
              spawnHitEffect(state, b.x, b.y, b.style, 0);
              damageBoss(state, b.dmg, hitPartIdx, true, false);
            }
            hit = false;
          } else {
            hit = true;
            let effDmg = b.fromBomb ? b.dmg * 0.65 : b.dmg;
            if (b.isCrimson && pRef && distSq(pRef.x, pRef.y, boss.x, boss.y) <= pbDistSq * 1.45) {
              effDmg *= pbMult;
            }
            if (b.kind === "flak") {
              detonateFlak(state, b);
            } else {
              if (b.blastRadius > 0) {
                spawnExplosion(state, b.x, b.y, b.blastRadius * 0.58, b.color);
              }
              if (b.burnBulletsRadius > 0) {
                clearEnemyBullets(state, { x: b.x, y: b.y }, b.burnBulletsRadius, false);
              }
              if (b.napalmEmber && state.flameZones && state.flameZones.length < 6) {
                state.flameZones.push({
                  x: b.x,
                  y: b.y,
                  radius: pRef && pRef.power >= 5 ? 38 : 30,
                  age: 0,
                  life: 1.4,
                  tickTimer: 0.05,
                  dmg: pRef && pRef.power >= 5 ? 11 : 7,
                });
              }
              spawnHitEffect(state, b.x, b.y, b.style, b.blastRadius);
              if (b.chainLightning && pRef) {
                pRef.spitBossShockCount = (pRef.spitBossShockCount || 0) + 1;
                if (pRef.spitBossShockCount % 8 === 0) {
                  effDmg += pRef.power >= 5 ? 26 : 16;
                  state.lightningArcs.push({
                    x1: b.x,
                    y1: b.y,
                    x2: boss.x + (Math.random() - 0.5) * 40,
                    y2: boss.y,
                    age: 0,
                    life: 0.14,
                    color: "#7dd3fc",
                  });
                }
              }
              if (b.resonanceBlast > 0) {
                state.novaRings.push({ x: b.x, y: b.y, maxRadius: b.resonanceBlast, age: 0, life: 0.2, color: "#c084fc" });
                effDmg *= 1.18;
              }
              damageBoss(state, effDmg, hitPartIdx, !b.isChargeShot && !b.fromBomb, !!b.isChargeShot);
              if (b.shrapnelCount > 0) {
                spawnFortressShrapnel(state, b.x, b.y, b.shrapnelCount, b.shrapnelDmg || 4.5);
              }
            }
          }
        }
      }

      if (!hit) {
        bullets[write++] = b;
      }
    }

    // 루프 중 새로 추가된 파편 탄환 보존
    for (let i = initialLen; i < bullets.length; i++) {
      bullets[write++] = bullets[i];
    }
    bullets.length = write;
  }

  function updatePlayerBeams(state, dt) {
    const p = state.player;
    for (let i = state.playerBeams.length - 1; i >= 0; i--) {
      const bm = state.playerBeams[i];
      bm.age += dt;
      bm.x = p.x;
      bm.y = p.y - 16;

      const delay = bm.chargeDelay || 0;
      if (bm.age < delay) continue;

      const ticks = Math.max(1, Math.floor(bm.duration / bm.tickInterval));
      bm.tickTimer -= dt;
      if (bm.tickTimer <= 0 && (bm.ticksDone || 0) < ticks) {
        bm.tickTimer += bm.tickInterval;
        bm.ticksDone = (bm.ticksDone || 0) + 1;
        const tickDmg = bm.totalDmg / ticks;
        const halfW = bm.width * 0.5;

        const beamSnapshot = state.enemies.slice();
        for (let j = beamSnapshot.length - 1; j >= 0; j--) {
          const e = beamSnapshot[j];
          if (!e || e.dead || e.hp <= 0) continue;
          if (e.y < bm.y && Math.abs(e.x - bm.x) <= halfW + e.radius) {
            spawnHitSparks(state, e.x, e.y, "#38bdf8");
            damageEnemy(state, e, -1, tickDmg, false);
          }
        }

        const boss = state.boss;
        if (boss && boss.state === "fight" && boss.y < bm.y) {
          let hitPart = false;
          if (boss.phase === 1) {
            for (let k = 0; k < boss.parts.length; k++) {
              const pt = boss.parts[k];
              if (!pt.alive) continue;
              if (Math.abs(boss.x + pt.def.offsetX - bm.x) <= halfW + pt.def.radius) {
                damageBoss(state, tickDmg, k, false, !!bm.isChargeShot);
                hitPart = true;
              }
            }
          }
          if (!hitPart && Math.abs(boss.x - bm.x) <= halfW + boss.def.width * 0.4) {
            damageBoss(state, tickDmg, -1, false, !!bm.isChargeShot);
          }
        }
      }

      if (bm.age >= delay + bm.duration) {
        state.playerBeams.splice(i, 1);
      }
    }
  }

  function updateEnemyBullets(state, dt) {
    const cfg = GAME_DATA.CONFIG;
    const p = state.player;
    const bullets = state.enemyBullets;
    const canHitPlayer = p.alive && p.respawnState === "active" && p.invuln <= 0;
    let write = 0;
    let playerHit = false;

    for (let i = 0; i < bullets.length; i++) {
      const b = bullets[i];
      if (!b) continue;
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      if (b.x < -20 || b.x > cfg.width + 20 || b.y < -20 || b.y > cfg.height + 20) {
        continue;
      }

      if (canHitPlayer && !playerHit) {
        const dSq = distSq(b.x, b.y, p.x, p.y);
        const hitR = b.radius * 0.8 + p.shipDef.stats.hitboxRadius;
        if (dSq <= hitR * hitR) {
          playerHit = true;
          continue;
        }
        // 그레이즈(스치기 회피) 판정
        const grazeR = (cfg.grazeRadius || 22) + b.radius * 0.5;
        if (!b.grazed && dSq <= grazeR * grazeR) {
          b.grazed = true;
          state.grazeCount += 1;
          state.stageGrazeCount += 1;
          addCharge(state, cfg.grazeCharge || 3.5);
          addScore(state, cfg.grazeScore || 150);
          if (AUDIO.playGraze) AUDIO.playGraze();
          // v8.0 스핏-Z 고유 능력: 그레이즈 시 2.5초 OVERCLOCK 버프!
          if (p.shipDef.id === "spit") {
            const wasActive = p.overclockTimer > 0;
            p.overclockTimer = cfg.spitOverclockDuration || 2.5;
            if (!wasActive) {
              addFloatingText(state, p.x, p.y - 30, "OVERCLOCK!", "#38bdf8");
            }
          }
          for (let g = 0; g < 3; g++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 70 + Math.random() * 90;
            pushParticle(state, {
              kind: "spark",
              x: (p.x + b.x) * 0.5,
              y: (p.y + b.y) * 0.5,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              size: 1.8,
              color: g === 0 ? "#ffffff" : "#38bdf8",
              age: 0,
              life: 0.14,
            });
          }
          if (state.stageGrazeCount % 5 === 0) {
            addFloatingText(state, p.x, p.y - 22, `GRAZE x${state.stageGrazeCount}`, "#38bdf8");
          }
        }
      }

      bullets[write++] = b;
    }
    bullets.length = write;

    if (playerHit) {
      damagePlayer(state);
    }
  }

  function damagePlayer(state) {
    const p = state.player;
    const cfg = GAME_DATA.CONFIG;
    if (!p.alive || p.respawnState !== "active" || p.invuln > 0) return;
    if (state.stageOutro && state.stageOutro.active) return;

    // v8.0 포트리스-B 고유 능력: 리액티브 아머 쉴드 (피탄 1회 무효 + 130px 충격파 반격, 목숨·파워 보존)
    if (p.shipDef.id === "fortress" && p.armShieldReady) {
      p.armShieldReady = false;
      p.armShieldTimer = cfg.fortressShieldCooldown || 18.0;
      p.invuln = 1.25;
      clearEnemyBullets(state, { x: p.x, y: p.y }, 130, true, 0.08);
      damageAllEnemiesInArea(state, p.x, p.y, 130, 140, false, 0.5);
      state.novaRings.push({ x: p.x, y: p.y, maxRadius: 130, age: 0, life: 0.42, color: "#a3e635" });
      if (AUDIO.playShieldBlock) AUDIO.playShieldBlock();
      else AUDIO.playExplosion("medium");
      addHitstop(state, 0.045);
      addShake(state, 7, 0.3);
      addFlash(state, "#a3e635", 0.32);
      addFloatingText(state, p.x, p.y - 30, "ARMOR BLOCK!", "#bef264");
      return;
    }

    // AUTO-BOMB DIP 스위치 ON: 폭탄이 남아있으면 잔기 대신 자동 폭격 발동
    if (state.autoBombEnabled && p.bombs > 0 && state.bombs.length === 0) {
      triggerBomb(state);
      addFloatingText(state, p.x, p.y - 40, "AUTO-BOMB!", "#fde047");
      return;
    }

    const prevPower = p.power;
    state.stageHitsTaken += 1;
    p.lives -= 1;
    state.medalChain = 0;
    state.hitCombo = 0;
    state.comboTimer = 0;
    p.power = 1; // 정통 오락실 규칙: 피격 즉시 LV.1 초기화
    p.hyperTimer = 0;
    if (p.afterimages) p.afterimages.length = 0;
    if (p.trails) {
      p.trails.left.length = 0;
      p.trails.right.length = 0;
    }

    // 정통 오락실 격추 상태("dead", 0.75초): 화면에서 즉시 사라지고 대형 4단계 폭발
    p.respawnState = "dead";
    p.respawnTimer = 0.75;
    p.invuln = 0;

    AUDIO.playPlayerHit();
    AUDIO.playExplosion("large");
    addShake(state, 10, 0.45);
    addFlash(state, "#ef4444", 0.45);
    spawnExplosion(state, p.x, p.y, 44, "#ef4444");
    spawnExplosion(state, p.x - 10, p.y - 6, 22, "#f97316");
    spawnExplosion(state, p.x + 10, p.y + 6, 20, "#fef08a");

    // 아케이드 1945식 파워 산개 드롭: LV.2~3 -> 1개, LV.4 -> 2개, LV.5 -> 3개
    if (prevPower >= 5) {
      spawnRecoveryPowerItems(state, p.x, p.y, 3);
    } else if (prevPower >= 4) {
      spawnRecoveryPowerItems(state, p.x, p.y, 2);
    } else if (prevPower >= 2) {
      spawnRecoveryPowerItems(state, p.x, p.y, 1);
    }

    // 격추 지점 반경 95px 적탄만 소거 (화면 위 P/B 아이템은 절대 지우지 않음)
    clearEnemyBullets(state, { x: p.x, y: p.y }, cfg.hitClearBulletRadius || 95);
  }

  // ==================== 아이템 업데이트 & 획득 ====================

  function updateItems(state, dt) {
    const cfg = GAME_DATA.CONFIG;
    const p = state.player;
    const inOutroCollect =
      state.stageOutro && state.stageOutro.active && state.stageOutro.phase === 1 && p.alive && p.respawnState !== "dead";
    const items = state.items;
    let write = 0;

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      it.age += dt;

      if (inOutroCollect && (it.type === "medal" || it.type === "hidden_medal" || it.type === "star" || it.type === "power")) {
        const ang = Math.atan2(p.y - it.y, p.x - it.x);
        const magSpd = 920;
        it.vx = Math.cos(ang) * magSpd;
        it.vy = Math.sin(ang) * magSpd;
        it.x += it.vx * dt;
        it.y += it.vy * dt;
      } else if (it.type === "star") {
        const hDelay = it.homingDelay !== undefined ? it.homingDelay : 0.1;
        if (p.alive && p.respawnState !== "dead" && it.age > hDelay) {
          const ang = Math.atan2(p.y - it.y, p.x - it.x);
          const magSpd = Math.min(540, 240 + (it.age - hDelay) * 620);
          it.vx += (Math.cos(ang) * magSpd - it.vx) * Math.min(1, dt * 12);
          it.vy += (Math.sin(ang) * magSpd - it.vy) * Math.min(1, dt * 12);
        }
        it.x += it.vx * dt;
        it.y += it.vy * dt;
      } else if (it.type === "medal" || it.type === "hidden_medal") {
        it.x += it.vx * dt;
        it.y += it.vy * dt;
      } else {
        const softFall = it.isRecovery && it.age < 0.95;
        const grav = softFall ? 28 : 75;
        const maxVy = softFall ? 58 : 115;
        it.vy = Math.min(maxVy, it.vy + grav * dt);
        it.x += it.vx * dt;
        it.y += it.vy * dt;

        const maxBounces = it.bounceLimit || cfg.powerBounceLimit;
        if (it.bounces < maxBounces) {
          if (it.x < 18) {
            it.x = 18;
            it.vx = Math.abs(it.vx);
            it.bounces += 1;
          } else if (it.x > cfg.width - 18) {
            it.x = cfg.width - 18;
            it.vx = -Math.abs(it.vx);
            it.bounces += 1;
          }
          if (it.y < 36) {
            it.y = 36;
            it.vy = Math.abs(it.vy) * 0.85;
            it.bounces += 1;
          } else if (it.y > cfg.height - 64) {
            it.y = cfg.height - 64;
            it.vy = -Math.max(85, Math.abs(it.vy));
            it.bounces += 1;
          }
        }
      }

      const pickR = it.type === "star" ? 28 : 24;
      if (p.alive && p.respawnState !== "dead" && distSq(it.x, it.y, p.x, p.y) <= pickR * pickR) {
        collectItem(state, it);
        continue;
      }

      if (it.y > cfg.height + 36 || it.x < -36 || it.x > cfg.width + 36) {
        continue;
      }

      items[write++] = it;
    }
    items.length = write;
  }

  function collectItem(state, it) {
    const p = state.player;
    const cfg = GAME_DATA.CONFIG;

    if (it.type === "power") {
      if (p.power < cfg.maxPowerLevel) {
        p.power += 1;
        if (p.power >= cfg.maxPowerLevel) {
          AUDIO.playPowerUp(true);
          // LV.5(MAX OVERDRIVE) 달성: 황금+기체색 이중 충격파 + 근거리 적탄 소거!
          clearEnemyBullets(state, { x: p.x, y: p.y }, 110, true, 0.08);
          state.novaRings.push({ x: p.x, y: p.y, maxRadius: 155, age: 0, life: 0.52, color: "#fde047" });
          state.novaRings.push({ x: p.x, y: p.y, maxRadius: 112, age: 0, life: 0.38, color: p.shipDef.accent || "#38bdf8" });
          addFlash(state, "#fde047", 0.34);
          addShake(state, 6.5, 0.28);
          addFloatingText(state, p.x, p.y - 26, "LV.5 MAX OVERDRIVE!", "#fde047");
        } else {
          AUDIO.playPowerUp(false);
          // 일반 파워업: 짧은 링 파동
          state.novaRings.push({ x: p.x, y: p.y, maxRadius: 68, age: 0, life: 0.3, color: "#38bdf8" });
          addFloatingText(state, p.x, p.y - 20, `POWER LV.${p.power}!`, "#facc15");
        }
      } else {
        AUDIO.playPowerUp(true);
        state.novaRings.push({ x: p.x, y: p.y, maxRadius: 56, age: 0, life: 0.26, color: "#fde047" });
        addScore(state, cfg.powerOverflowScore);
        addCharge(state, 12);
        addFloatingText(state, p.x, p.y - 20, `MAX +${cfg.powerOverflowScore}`, "#fde047");
      }
    } else if (it.type === "hidden_medal") {
      // v3.0 숨겨진 지형 보너스 (황금 에이스 훈장 / 1UP 조각)
      addScore(state, 5000);
      state.extendPieces = (state.extendPieces || 0) + 1;
      if (AUDIO.playTechnicalBonus) AUDIO.playTechnicalBonus();
      else AUDIO.playMedal(true);
      addFloatingText(state, it.x, it.y - 14, `HIDDEN BONUS +5,000! (${state.extendPieces}/3)`, "#fde047");
      if (state.extendPieces >= 3) {
        state.extendPieces -= 3;
        const cap = cfg.maxLivesCap || 6;
        if (p.lives < cap) p.lives += 1;
        if (AUDIO.playExtend) AUDIO.playExtend();
        addFlash(state, "#fde047", 0.35);
        addFloatingText(state, p.x, p.y - 36, "1UP! (3 MEDALS)", "#4ade80");
      }
    } else if (it.type === "bomb") {
      AUDIO.playBombPickup();
      p.bombs = Math.min(5, p.bombs + 1);
      addFloatingText(state, p.x, p.y - 20, "BOMB +1!", "#38bdf8");
    } else if (it.type === "star") {
      addScore(state, cfg.cancelStarScore || 250);
      addCharge(state, 0.4);
      if (AUDIO.playStarPickup) AUDIO.playStarPickup();
    } else if (it.type === "medal") {
      const tier = getMedalTier(it.age);
      state.medalsCollected += 1;
      state.stageMedalsCollected += 1;
      if (tier.isPeak) {
        state.maxMedals += 1;
        state.stageMaxMedals += 1;
        state.medalChain += 1;
        state.maxMedalChain = Math.max(state.maxMedalChain, state.medalChain);
        state.stageMaxMedalChain = Math.max(state.stageMaxMedalChain, state.medalChain);
        // CHAIN 1 -> 2000, 2 -> 3000, 3 -> 4000, 4+ -> 5000
        const chainTier = Math.min(4, state.medalChain);
        const pts = 2000 + (chainTier - 1) * 1000;
        addScore(state, pts);
        AUDIO.playMedal(true);
        const label = state.medalChain >= 2 ? `CHAIN x${state.medalChain} +${pts}` : `MAX +${pts}`;
        addFloatingText(state, it.x, it.y - 10, label, "#fef08a");
        state.medalBanner = {
          text: state.medalChain >= 2 ? `CHAIN x${state.medalChain} · +${pts}` : `MEDAL MAX +${pts}`,
          timer: 1.5,
        };
      } else {
        state.medalChain = 0;
        addScore(state, tier.score);
        AUDIO.playMedal(false);
        addFloatingText(state, it.x, it.y - 10, tier.label, "#facc15");
        state.medalBanner = { text: `MEDAL ${tier.label}`, timer: 1.1 };
      }
    }
  }

  // ==================== 잔해, 폭발, 파티클, 텍스트 ====================

  function updateEffects(state, dt) {
    const cfg = GAME_DATA.CONFIG;
    let w = 0;

    // 지상 잔해 (in-place compaction)
    for (let i = 0; i < state.wrecks.length; i++) {
      const wr = state.wrecks[i];
      wr.y += cfg.scrollSpeed * dt;
      if (wr.y <= cfg.height + 40) state.wrecks[w++] = wr;
    }
    state.wrecks.length = w;

    w = 0;
    for (let i = 0; i < state.explosions.length; i++) {
      const ex = state.explosions[i];
      ex.age += dt;
      if (ex.driftY) ex.y += ex.driftY * dt;
      if (ex.age < ex.life) state.explosions[w++] = ex;
    }
    state.explosions.length = w;

    w = 0;
    for (let i = 0; i < state.muzzleFlashes.length; i++) {
      const mf = state.muzzleFlashes[i];
      mf.age += dt;
      if (mf.age < mf.life) state.muzzleFlashes[w++] = mf;
    }
    state.muzzleFlashes.length = w;

    if (state.novaRings) {
      w = 0;
      for (let i = 0; i < state.novaRings.length; i++) {
        const nr = state.novaRings[i];
        nr.age += dt;
        if (nr.age < nr.life) state.novaRings[w++] = nr;
      }
      state.novaRings.length = w;
    }

    if (state.lockReticles) {
      w = 0;
      for (let i = 0; i < state.lockReticles.length; i++) {
        const lr = state.lockReticles[i];
        lr.age += dt;
        if (lr.ref && !lr.ref.dead) {
          lr.x = lr.ref.x;
          lr.y = lr.ref.y;
        } else if (lr.boss && lr.boss.state === "fight") {
          lr.x = lr.pt ? lr.boss.x + lr.pt.def.offsetX : lr.boss.x;
          lr.y = lr.pt ? lr.boss.y + lr.pt.def.offsetY : lr.boss.y;
        }
        if (lr.age < lr.life) state.lockReticles[w++] = lr;
      }
      state.lockReticles.length = w;
    }

    if (state.lightningArcs) {
      w = 0;
      for (let i = 0; i < state.lightningArcs.length; i++) {
        const la = state.lightningArcs[i];
        la.age += dt;
        if (la.age < la.life) state.lightningArcs[w++] = la;
      }
      state.lightningArcs.length = w;
    }

    // v6.0 Stage 1 항공모함 출격 갑판 스크롤
    if (state.carrierDeckY < GAME_DATA.CONFIG.height + 420) {
      state.carrierDeckY += GAME_DATA.CONFIG.scrollSpeed * 1.65 * dt;
    }

    // v6.0 추락 중인 공중 적 업데이트 (회전·축소·화염 연기 -> 수면 물보라/2차 폭발)
    if (state.fallingWrecks && state.fallingWrecks.length > 0) {
      const themeKind = (state.stageDef && state.stageDef.theme && state.stageDef.theme.kind) || "sea";
      const isWater = themeKind === "sea" || themeKind === "arctic";
      w = 0;
      for (let i = 0; i < state.fallingWrecks.length; i++) {
        const fw = state.fallingWrecks[i];
        fw.age += dt;
        const prog = Math.min(1, fw.age / fw.life);
        fw.x += fw.vx * dt;
        fw.y += (fw.vy + GAME_DATA.CONFIG.scrollSpeed * 0.45) * dt;
        fw.rot += fw.rotSpeed * dt;
        fw.scale = Math.max(0.32, 1 - prog * 0.66);
        fw.smokeCd -= dt;
        if (fw.smokeCd <= 0) {
          fw.smokeCd = 0.055;
          pushParticle(state, {
            x: fw.x + (Math.random() - 0.5) * 6,
            y: fw.y + (Math.random() - 0.5) * 6,
            vx: (Math.random() - 0.5) * 18,
            vy: -14 + Math.random() * 14,
            size: 3.5 + (1 - prog) * 3.5,
            color: Math.random() < 0.45 ? "#f97316" : "#334155",
            age: 0,
            life: 0.28,
          });
        }
        if (fw.age < fw.life) {
          state.fallingWrecks[w++] = fw;
        } else if (isWater && state.splashes) {
          if (state.splashes.length < 16) {
            state.splashes.push({
              x: fw.x,
              y: fw.y,
              maxRadius: Math.max(16, fw.radius * 1.35),
              age: 0,
              life: 0.52,
            });
          }
        } else {
          spawnExplosion(state, fw.x, fw.y, Math.max(12, fw.radius * 0.72), "#f97316");
        }
      }
      state.fallingWrecks.length = w;
    }

    // v7.0 파괴 분리된 보스 파츠(날개/포탑) 물리 추락 + 화염·연기 꼬리
    if (state.detachedParts && state.detachedParts.length > 0) {
      const themeKind = (state.stageDef && state.stageDef.theme && state.stageDef.theme.kind) || "sea";
      const isWater = themeKind === "sea" || themeKind === "arctic";
      w = 0;
      for (let i = 0; i < state.detachedParts.length; i++) {
        const dp = state.detachedParts[i];
        dp.age += dt;
        const prog = Math.min(1, dp.age / dp.life);
        dp.x += dp.vx * dt;
        dp.vy += 88 * dt;
        dp.y += (dp.vy + GAME_DATA.CONFIG.scrollSpeed * 0.45) * dt;
        dp.rot += dp.vrot * dt;
        dp.scale = Math.max(0.42, 1.0 - prog * 0.56);
        dp.smokeCd -= dt;
        if (dp.smokeCd <= 0) {
          dp.smokeCd = 0.045;
          pushParticle(state, {
            kind: "smoke",
            x: dp.x + (Math.random() - 0.5) * 10,
            y: dp.y + (Math.random() - 0.5) * 10,
            vx: (Math.random() - 0.5) * 24,
            vy: -12 + Math.random() * 18,
            size: 5.5 + (1 - prog) * 5.5,
            color: Math.random() < 0.42 ? "#ea580c" : "#1e293b",
            age: 0,
            life: 0.34,
          });
        }
        if (dp.age < dp.life) {
          state.detachedParts[w++] = dp;
        } else if (isWater && state.splashes && state.splashes.length < 16) {
          state.splashes.push({ x: dp.x, y: dp.y, maxRadius: 34, age: 0, life: 0.6 });
        } else {
          spawnExplosion(state, dp.x, dp.y, 26, "#f97316", true);
        }
      }
      state.detachedParts.length = w;
    }

    // v7.0 탄환 피탄 도트 스파크 스프라이트 업데이트
    if (state.hitSparkSprites && state.hitSparkSprites.length > 0) {
      w = 0;
      for (let i = 0; i < state.hitSparkSprites.length; i++) {
        const hs = state.hitSparkSprites[i];
        hs.age += dt;
        if (hs.age < hs.life) state.hitSparkSprites[w++] = hs;
      }
      state.hitSparkSprites.length = w;
    }

    // v6.0 수면 추락 물보라 링 업데이트
    if (state.splashes && state.splashes.length > 0) {
      w = 0;
      for (let i = 0; i < state.splashes.length; i++) {
        const sp = state.splashes[i];
        sp.age += dt;
        sp.y += GAME_DATA.CONFIG.scrollSpeed * dt;
        if (sp.age < sp.life) state.splashes[w++] = sp;
      }
      state.splashes.length = w;
    }

    // 히트 콤보 타이머 감소
    if (state.comboExtendCd > 0) state.comboExtendCd = Math.max(0, state.comboExtendCd - dt);
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) {
        state.comboTimer = 0;
        state.hitCombo = 0;
      }
    }

    w = 0;
    for (let i = 0; i < state.particles.length; i++) {
      const pt = state.particles[i];
      pt.age += dt;
      if (pt.kind === "casing") {
        pt.vy += 260 * dt;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      if (pt.age < pt.life) state.particles[w++] = pt;
    }
    state.particles.length = w;

    w = 0;
    for (let i = 0; i < state.floatingTexts.length; i++) {
      const ft = state.floatingTexts[i];
      ft.age += dt;
      ft.y += ft.vy * dt;
      if (ft.age < ft.life) state.floatingTexts[w++] = ft;
    }
    state.floatingTexts.length = w;

    if (state.medalBanner.timer > 0) {
      state.medalBanner.timer = Math.max(0, state.medalBanner.timer - dt);
    }
    if (state.shake.timer > 0) {
      state.shake.timer = Math.max(0, state.shake.timer - dt);
      if (state.shake.timer <= 0) state.shake.intensity = 0;
    }
    if (state.flash.alpha > 0) {
      state.flash.alpha = Math.max(0, state.flash.alpha - dt * 1.6);
    }
  }

  // ==================== 메인 전투 프레임 업데이트 ====================

  function update(state, dt, input) {
    if (!state || state.result) return;
    const safeDt = Math.min(dt, 0.05);

    // 묵직한 손맛용 히트스톱(타격 경직)
    if (state.hitstop > 0) {
      state.hitstop = Math.max(0, state.hitstop - safeDt);
      if (state.shake.timer > 0) state.shake.timer = Math.max(0, state.shake.timer - safeDt);
      return;
    }

    // v3.0 중보스/보스 격파 0.45초 슬로우 모션 (timeScale = 0.35)
    let simDt = safeDt;
    if (state.slowMoTimer > 0) {
      state.slowMoTimer = Math.max(0, state.slowMoTimer - safeDt);
      simDt = safeDt * 0.35;
    }

    // v3.0 스핏-Z EMP 타임 슬로우 (2.5초간 적·적탄 35% 속도)
    let enemyDt = simDt;
    if (state.empSlowTimer > 0) {
      state.empSlowTimer = Math.max(0, state.empSlowTimer - safeDt);
      enemyDt = simDt * 0.35;
    }

    if (state.intro && state.intro.active) {
      state.intro.timer -= simDt;
      if (state.intro.timer <= 0) {
        state.intro.active = false;
        state.intro.timer = 0;
      }
    }

    const introFlyLocked = state.intro && state.intro.active && state.intro.timer > state.intro.duration - 0.9;
    const outroPhase2 = state.stageOutro && state.stageOutro.active && state.stageOutro.phase === 2;
    if (!introFlyLocked && !(state.stageOutro && state.stageOutro.active)) {
      state.stageTime += simDt;
      if (state.gameMode === "boss_rush") {
        state.rushTotalTime += simDt;
      }
    }
    const scrollMult = outroPhase2 ? 2.4 : introFlyLocked ? 1.5 : 1;
    state.scrollY += GAME_DATA.CONFIG.scrollSpeed * scrollMult * simDt;

    updatePlayer(state, simDt, input);
    if (!introFlyLocked && !(state.stageOutro && state.stageOutro.active)) {
      updateStageTimeline(state, enemyDt);
    }
    updateBombs(state, simDt);
    updateEnemies(state, enemyDt);
    updateBoss(state, enemyDt);
    updatePlayerBullets(state, simDt);
    updatePlayerBeams(state, simDt);
    updateEnemyBullets(state, enemyDt);
    updateItems(state, simDt);
    updateEffects(state, simDt);

    // 스테이지 클리어 오락실식 전진 비행 연출 (Phase 1: 0~0.65s 회수, Phase 2: 0.65~1.85s 전진 가속 이탈)
    if (state.stageOutro && state.stageOutro.active && !state.result) {
      state.stageOutro.timer += simDt;
      if (state.stageOutro.phase === 1) {
        if (state.enemyBullets.length > 0) clearEnemyBullets(state);
        if (state.stageOutro.timer >= 0.65) {
          state.stageOutro.phase = 2;
          if (AUDIO.playRespawn) AUDIO.playRespawn();
        }
      } else if (state.stageOutro.phase === 2) {
        if (state.player.y < -70 || state.stageOutro.timer >= 1.85) {
          state.stageOutro.active = false;
          finalizeStageClear(state);
        }
      }
    }

    // 하위 호환용 clearDelay 처리
    if (state.clearDelay > 0) {
      state.clearDelay -= safeDt;
      if (state.clearDelay <= 0 && !state.result) {
        finalizeStageClear(state);
      }
    }
  }

  function finalizeStageClear(state) {
    if (state.result) return;
    const bossDef = GAME_DATA.BOSSES && GAME_DATA.BOSSES[state.stageDef.bossId];
    const speedLimit = state.lastBossSpeedKillTime || (bossDef && bossDef.speedKillTime) || 45;
    const clearBonus = state.stageDef.number * 5000;
    const lifeBonus = state.player.lives * 3000;
    const bombBonus = state.player.bombs * 1500;
    const chainBonus = state.stageMaxMedalChain >= 2 ? state.stageMaxMedalChain * 500 : 0;
    const medalBonus = state.stageMaxMedals * 1000 + chainBonus;
    const noMissBonus = state.stageHitsTaken === 0 ? 10000 : 0;
    const noBombBonus = state.stageBombsUsed === 0 ? 5000 : 0;
    const speedKillBonus = state.bossFightTime > 0 && state.bossFightTime <= speedLimit ? 5000 : 0;
    const grazeBonus = state.stageGrazeCount * 100;
    const totalBonus =
      clearBonus +
      lifeBonus +
      bombBonus +
      medalBonus +
      noMissBonus +
      noBombBonus +
      speedKillBonus +
      grazeBonus;

    state.stageBonus = {
      clearBonus,
      lifeBonus,
      bombBonus,
      medalBonus,
      chainBonus,
      noMissBonus,
      noBombBonus,
      speedKillBonus,
      speedLimit,
      grazeBonus,
      totalBonus,
    };
    state.score += totalBonus;
    state.result = "clear";
    if (AUDIO.stopBgm) AUDIO.stopBgm();
    AUDIO.playStageClear();
  }

  // 오락실 컨티뉴(이어하기): 현재 스테이지·진행도 유지, 제자리 부활 + 정통 1CC 구분 점수 리셋
  function continueGame(state) {
    if (!state) return false;
    const cfg = GAME_DATA.CONFIG;
    const p = state.player;

    state.continues = (state.continues || 0) + 1;
    state.score = state.continues; // 정통 오락실 규칙: 1의 자리로 이어하기 횟수 표기
    state.result = null;
    state.medalChain = 0;

    p.alive = true;
    p.respawnState = "active";
    p.respawnTimer = 0;
    p.lives = p.shipDef.stats.maxLives;
    p.bombs = Math.max(p.bombs, p.shipDef.stats.startBombs);
    p.invuln = 3.0;
    p.x = cfg.width * 0.5;
    p.y = cfg.height - 96;
    p.bank = 0;
    p.trails.left.length = 0;
    p.trails.right.length = 0;

    clearEnemyBullets(state, { x: cfg.width * 0.5, y: cfg.height * 0.5 }, 999);
    addFlash(state, "#38bdf8", 0.55);
    addShake(state, 5, 0.28);
    addFloatingText(state, p.x, p.y - 28, "CONTINUE!", "#fde047");

    if (AUDIO.playContinue) AUDIO.playContinue();
    if (AUDIO.playBgm) {
      const track = state.boss
        ? state.stageDef.bossBgm || "boss"
        : state.stageDef.bgm || "stage1";
      AUDIO.playBgm(track);
    }
    return true;
  }

  return {
    createState,
    continueGame,
    update,
    triggerChargeShot,
    triggerBomb,
    getMedalTier,
  };
})();