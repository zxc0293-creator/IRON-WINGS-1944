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
    const defaultPracticePower = stageDef.number >= 3 ? 3 : stageDef.number === 2 ? 2 : 1;
    const initPower =
      carry
        ? carry.power
        : isPractice
        ? clamp(options.startPower || defaultPracticePower, 1, cfg.maxPowerLevel)
        : isBossRush
        ? 3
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
      nextSquadId: 1,
      timelineDone: new Array(stageDef.timeline.length).fill(isBossRush),
      spawnQueue: [],
      squads: {},
      radioQueue: initialRadio,

      intro: {
        active: true,
        timer: 2.1,
        duration: 2.1,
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
        respawnState: "active", // "active" | "dead" | "entering"
        respawnTimer: 0,
        wingmen: [
          { x: startX - shipDef.wingman.offsetX, y: cfg.height + 54 },
          { x: startX + shipDef.wingman.offsetX, y: cfg.height + 54 },
        ],
        trails: { left: [], right: [] },
        alive: true,
      },

      playerBullets: [],
      playerBeams: [],
      novaRings: [],
      enemyBullets: [],
      enemies: [],
      items: [],
      bombs: [],
      wrecks: [],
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
    const cap = GAME_DATA.CONFIG.maxParticles || 150;
    if (state.particles.length >= cap) {
      if (particle.kind === "smoke") return;
      state.particles.shift();
    }
    state.particles.push(particle);
  }

  function spawnExplosion(state, x, y, radius, color = "#f97316") {
    const expCap = GAME_DATA.CONFIG.maxExplosions || 30;
    if (state.explosions.length >= expCap) {
      state.explosions.shift();
    }
    const isLarge = radius >= 26;
    const subCount = isLarge ? 5 : radius >= 16 ? 4 : 3;
    const subBlasts = [{ ox: 0, oy: 0, scale: 1.0 }];
    for (let i = 1; i < subCount; i++) {
      const a = (i / (subCount - 1)) * Math.PI * 2 + Math.random() * 0.8;
      const d = radius * (0.28 + Math.random() * 0.35);
      subBlasts.push({
        ox: Math.cos(a) * d,
        oy: Math.sin(a) * d,
        scale: 0.55 + Math.random() * 0.38,
      });
    }

    state.explosions.push({
      x,
      y,
      radius,
      color,
      subBlasts,
      age: 0,
      life: isLarge ? 0.56 : 0.42,
    });

    // ④ 튀어 나가는 금속 파편(debris) & 잔불 스파크(spark) & 연기(smoke)
    const debrisCount = isLarge ? 10 : radius >= 16 ? 6 : 4;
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

  function spawnHitSparks(state, x, y, color = "#fef08a") {
    for (let i = 0; i < 5; i++) {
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
    if (style === "valkyrie_spear" || style === "valkyrie_crescent" || style === "valkyrie_ring") {
      pushParticle(state, {
        kind: "energy_ring",
        x,
        y,
        vx: 0,
        vy: 0,
        size: style === "valkyrie_spear" ? 19 : 15,
        color: style === "valkyrie_crescent" ? "#38bdf8" : "#c084fc",
        age: 0,
        life: 0.19,
      });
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

  function clearEnemyBullets(state, radiusCenter = null, radius = Infinity, convertToStars = false) {
    const kept = [];
    const rSq = radius * radius;
    let starCount = 0;
    for (let i = 0; i < state.enemyBullets.length; i++) {
      const b = state.enemyBullets[i];
      const shouldRemove =
        !radiusCenter || distSq(b.x, b.y, radiusCenter.x, radiusCenter.y) <= rSq;
      if (shouldRemove) {
        if (convertToStars && starCount < 55) {
          starCount += 1;
          state.items.push({
            type: "star",
            x: b.x,
            y: b.y,
            vx: (Math.random() - 0.5) * 65,
            vy: -45 - Math.random() * 45,
            bounces: 0,
            age: 0,
          });
        } else {
          pushParticle(state, {
            x: b.x,
            y: b.y,
            vx: (Math.random() - 0.5) * 40,
            vy: (Math.random() - 0.5) * 40,
            size: 3,
            color: "#e0f2fe",
            age: 0,
            life: 0.2,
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

    if (type === "medal") {
      state.items.push({
        type: "medal",
        x: clampedX,
        y: clampedY,
        vx: (Math.random() - 0.5) * 14,
        vy: 56,
        bounces: 0,
        age: Math.random() * cfg.medalCycle,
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
      const speed = p.shipDef.stats.moveSpeed * (input.slow ? cfg.slowMoveRatio : 1);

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

    // 윙맨 부드러운 추종 (WIDE / SHIFT FOCUS / HYPER OVERDRIVE 3단 포메이션)
    const wm = p.shipDef.wingman;
    let targets;
    if (p.hyperTimer > 0) {
      const orbAng = state.stageTime * 5.2;
      targets = [
        { x: p.x + Math.cos(orbAng) * 32, y: p.y + Math.sin(orbAng) * 20 - 4 },
        { x: p.x + Math.cos(orbAng + Math.PI) * 32, y: p.y + Math.sin(orbAng + Math.PI) * 20 - 4 },
      ];
    } else {
      const wmOffX = p.focused ? wm.offsetX * 0.48 : wm.offsetX;
      const wmOffY = p.focused ? wm.offsetY - 12 : wm.offsetY;
      targets = [
        { x: p.x - wmOffX, y: p.y + wmOffY },
        { x: p.x + wmOffX, y: p.y + wmOffY },
      ];
    }
    for (let i = 0; i < 2; i++) {
      p.wingmen[i].x += (targets[i].x - p.wingmen[i].x) * Math.min(1, dt * 12);
      p.wingmen[i].y += (targets[i].y - p.wingmen[i].y) * Math.min(1, dt * 12);
    }

    if (inIntroFly) return;

    // 기본 무기 자동 연사 (하이퍼 오버드라이브 시 연사 가속)
    const lvl = p.shipDef.levels[clamp(p.power - 1, 0, p.shipDef.levels.length - 1)];
    const hyperRateMult = p.hyperTimer > 0 ? cfg.hyperFireRateMult || 0.72 : 1.0;
    p.fireTimer -= dt;
    if (p.fireTimer <= 0) {
      p.fireTimer += lvl.fireRate * hyperRateMult;
      firePrimary(state, p, lvl);
    }

    // 윙맨 자동 연사 (파워 Lv.2 이상 또는 하이퍼 중, 집중/하이퍼 시 연사 가속)
    if (lvl.wingmen >= 2 || p.hyperTimer > 0) {
      p.wingTimer -= dt;
      if (p.wingTimer <= 0) {
        p.wingTimer += wm.fireRate * (p.hyperTimer > 0 ? 0.68 : p.focused ? 0.85 : 1.0);
        p.wingShotCount = (p.wingShotCount || 0) + 1;
        const shipId = p.shipDef.id;
        const isFalconMiniRocket = shipId === "falcon" && p.wingShotCount % 3 === 0;
        const wingStyle = isFalconMiniRocket
          ? "falcon_mini_rocket"
          : p.shipDef.wingStyle || "falcon_wing";

        for (let i = 0; i < 2; i++) {
          const wx = p.wingmen[i].x;
          const wy = p.wingmen[i].y - 8;
          state.playerBullets.push({
            kind: "wing",
            style: wingStyle,
            x: wx,
            y: wy,
            baseX: wx,
            wavePhase: i * Math.PI,
            waveAmp: shipId === "valkyrie" ? 7 : 0,
            waveFreq: 16,
            age: 0,
            vx: 0,
            vy: -(isFalconMiniRocket ? wm.speed * 0.92 : wm.speed),
            dmg: p.hyperTimer > 0 ? Math.round(wm.dmg * 1.35) : wm.dmg,
            radius: isFalconMiniRocket ? 4.5 : p.hyperTimer > 0 ? 4 : 3,
            color: p.hyperTimer > 0 ? "#fde047" : p.shipDef.accent,
            blastRadius: isFalconMiniRocket ? 14 : 0,
          });
        }
      }
    }

    if (input.triggerCharge) triggerChargeShot(state);
    if (input.triggerBomb) triggerBomb(state);
  }

  function firePrimary(state, p, lvl) {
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
      if (shipId === "spit" && p.power >= 4 && pairs[i].ang === 0 && pairs[i].ox === 0) {
        bulletStyle = "spit_core_bolt";
      } else if (shipId === "valkyrie") {
        bulletStyle = Math.abs(pairs[i].ang) <= 3.5 ? "valkyrie_spear" : "valkyrie_crescent";
      }

      state.playerBullets.push({
        kind: isExplosive ? "shell" : "normal",
        style: bulletStyle,
        x: bx,
        y: by,
        vx: Math.sin(rad) * lvl.speed,
        vy: -Math.cos(rad) * lvl.speed,
        dmg: isHyper ? Math.round(lvl.dmg * 1.32) : lvl.dmg,
        radius: isExplosive ? (isHyper ? 6 : 5) : isHyper ? 4.5 : 3.5,
        color: isHyper ? "#fde047" : isExplosive ? "#f97316" : p.shipDef.accent,
        blastRadius: lvl.blastRadius || 0,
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
              : isExplosive
              ? "#fb923c"
              : "#fef08a",
          age: 0,
          life: 0.055,
        });
      }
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
      return true;
    }

    const cs = p.shipDef.chargeShot;
    p.charge = Math.max(0, p.charge - cfg.chargeMax);
    p.chargeReadyNotified = p.charge >= cfg.chargeMax;
    p.hyperReadyNotified = false;
    AUDIO.playChargeShot(cs.type);
    addShake(state, 5, 0.25);

    if (cs.type === "homing_rockets") {
      // 팔콘-P: 유도 로켓 8발 부채꼴 발사
      for (let i = 0; i < cs.count; i++) {
        const spread = -42 + (84 / Math.max(1, cs.count - 1)) * i;
        const rad = spread * DEG2RAD;
        state.playerBullets.push({
          kind: "rocket",
          x: p.x + Math.sin(rad) * 14,
          y: p.y - 10,
          vx: Math.sin(rad) * (cs.speed * 0.7),
          vy: -Math.cos(rad) * (cs.speed * 0.7),
          speed: cs.speed,
          turnRate: 7.2,
          dmg: cs.dmg,
          radius: 5.5,
          color: "#38bdf8",
          blastRadius: 28,
          age: 0,
        });
      }
      addFloatingText(state, p.x, p.y - 26, "HOMING SALVO!", "#38bdf8");
    } else if (cs.type === "rail_pierce") {
      // 스핏-Z: 정면 관통 고속 철갑 빔
      state.playerBeams.push({
        x: p.x,
        y: p.y - 16,
        width: cs.width,
        totalDmg: cs.dmg,
        duration: cs.duration,
        age: 0,
        tickTimer: 0,
        tickInterval: 0.075,
      });
      addFlash(state, "#38bdf8", 0.2);
      addFloatingText(state, p.x, p.y - 26, "RAIL PIERCE!", "#38bdf8");
    } else if (cs.type === "flak_shell") {
      // 포트리스-B: 적탄 소거 대형 공중 폭뢰
      state.playerBullets.push({
        kind: "flak",
        x: p.x,
        y: p.y - 18,
        vx: 0,
        vy: -320,
        dmg: cs.dmg,
        radius: 9,
        flakRadius: cs.radius,
        clearBullets: cs.clearBullets,
        color: "#84cc16",
        age: 0,
        detonateTime: 0.42,
      });
      addFloatingText(state, p.x, p.y - 26, "FLAK SHELL!", "#a3e635");
    } else if (cs.type === "nova_burst") {
      // 발키리-X: 기체 중심 광역 플라즈마 노바 (적탄 별 변환 소거 + 광역 고화력)
      clearEnemyBullets(state, { x: p.x, y: p.y }, cs.radius * 1.15, true);
      damageAllEnemiesInArea(state, p.x, p.y, cs.radius, cs.dmg, false);
      state.novaRings.push({
        x: p.x,
        y: p.y,
        maxRadius: cs.radius,
        age: 0,
        life: 0.48,
        color: "#c084fc",
      });
      addFlash(state, "#c084fc", 0.3);
      addShake(state, 7, 0.3);
      addFloatingText(state, p.x, p.y - 26, "PLASMA NOVA!", "#e879f9");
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
    p.invuln = Math.max(p.invuln, GAME_DATA.CONFIG.bombInvulnDuration);

    AUDIO.playBomb();
    clearEnemyBullets(state);
    addShake(state, 9, 0.7);
    addFlash(state, bombDef.type === "orbital_beam" ? "#c084fc" : "#fef08a", 0.45);
    addFloatingText(
      state,
      p.x,
      p.y - 30,
      bombDef.type === "orbital_beam" ? "ORBITAL STRIKE!" : "AIR SUPPORT!",
      bombDef.type === "orbital_beam" ? "#e879f9" : "#facc15"
    );

    const planes = [];
    if (bombDef.type === "ally_squadron") {
      const xs = [55, 118, 180, 242, 305];
      xs.forEach((px, idx) => {
        planes.push({
          x: px,
          y: GAME_DATA.CONFIG.height + 30 + Math.abs(idx - 2) * 26,
          vy: -430,
        });
      });
    } else if (bombDef.type === "cross_strike") {
      planes.push({ x: 180, y: GAME_DATA.CONFIG.height + 40, vy: -560 });
      planes.push({ x: -30, y: 260, vx: 390, vy: 0 });
    } else if (bombDef.type === "orbital_beam") {
      // 궤도 레이저 폭격: 화면 종단 3개 빔 컬럼 (renderer.js에서 전용 연출)
    } else {
      // carpet_bomb: 대형 편대 3기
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
      age: 0,
      tickTimer: 0,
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

      // 폭격 지속 중 적탄 계속 소거
      if (state.enemyBullets.length > 0) {
        clearEnemyBullets(state);
      }

      // 지원 편대 이동 및 연속 폭발 연출
      for (let j = 0; j < b.planes.length; j++) {
        const pl = b.planes[j];
        pl.x += (pl.vx || 0) * dt;
        pl.y += (pl.vy || 0) * dt;
      }

      const ticks = Math.max(1, Math.floor(b.duration / b.tickInterval));
      b.tickTimer -= dt;
      if (b.tickTimer <= 0 && b.ticksDone < ticks) {
        b.tickTimer += b.tickInterval;
        b.ticksDone += 1;
        const tickDmg = b.totalDmg / ticks;

        // 화면 곳곳에 폭격 화염 생성
        const blasts = b.type === "carpet_bomb" ? 5 : 4;
        for (let k = 0; k < blasts; k++) {
          const ex = 36 + Math.random() * (cfg.width - 72);
          const ey = 65 + Math.random() * (cfg.height - 180);
          spawnExplosion(state, ex, ey, 26 + Math.random() * 14, "#f97316");
        }
        addShake(state, 5, 0.16);

        // 모든 적 및 보스에 광역 피해 적용 (보스 대상 0.65 저항 배율 적용)
        damageAllEnemiesInArea(state, cfg.width * 0.5, cfg.height * 0.5, 999, tickDmg, false, 0.65);
      }

      if (b.age >= b.duration) {
        state.bombs.splice(i, 1);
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
        spawnEnemy(state, q.enemyId, q.x, q.y, q.squadId);
        state.spawnQueue.splice(i, 1);
      }
    }

    // 3) 보스 등장 타이밍 체크
    if (!state.bossTriggered && state.stageTime >= stage.bossTime) {
      state.bossTriggered = true;
      state.bossWarningTimer = 2.6;
      state.spawnQueue = [];
      if (AUDIO.stopBgm) AUDIO.stopBgm();
      AUDIO.playWarning();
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
      });
    }
  }

  function spawnEnemy(state, enemyId, x, y, squadId = null) {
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
      e.age += dt;
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);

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

    // v2.0 근접 격파(Point-Blank) 보너스 판정
    let scorePts = def.score;
    if (p && p.alive && !def.destructibleProp) {
      const pbR = cfg.pointBlankRadius || 86;
      if (distSq(p.x, p.y, e.x, e.y) <= pbR * pbR) {
        scorePts = Math.round(def.score * (cfg.pointBlankBonus || 1.5));
        addFloatingText(state, e.x, e.y - 18, "CLOSE x1.5!", "#38bdf8");
      }
    }

    addScore(state, scorePts);
    state.kills += 1;
    if (giveCharge) addCharge(state, cfg.chargePerKill);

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
      addHitstop(state, 0.04);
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

    // 개별 드롭 판정
    if (def.drop) {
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

    // 중간보스 격파 시 탄 소거 황금 별 변환 + 추가 금괴 보너스
    if (def.isMidBoss) {
      clearEnemyBullets(state, { x: e.x, y: e.y }, 999, true);
      addShake(state, 9, 0.45);
      addHitstop(state, 0.055);
      addFlash(state, "#fef08a", 0.3);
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

    const maxHp = Math.round(def.maxHp * state.loopScale.hp);
    state.boss = {
      def,
      x: GAME_DATA.CONFIG.width * 0.5,
      y: -86,
      hp: maxHp,
      maxHp,
      phase: 1,
      phase2Anim: 0,
      phase3Anim: 0,
      state: "enter", // "enter" | "fight" | "dying"
      moveDir: 1,
      invuln: 1.0,
      hitFlash: 0,
      patternTimer: 1.0,
      patternIdx: 0,
      activePattern: null,
      cannon: null, // 2/3페이즈 주포 레이저 상태
      spinAngle: 0,
      submergeCooldown: def.canSubmerge ? 8.5 : 999,
      submergeTimer: 0,
      submerged: false,
      parts: def.parts.map((pt) => ({
        def: pt,
        hp: Math.round(pt.hp * state.loopScale.hp),
        maxHp: Math.round(pt.hp * state.loopScale.hp),
        alive: true,
        hitFlash: 0,
        fireTimer: 1.1 + Math.random() * 0.4,
      })),
    };
  }

  function enterBossPhase2(state) {
    const boss = state.boss;
    if (!boss || boss.phase >= 2) return;

    boss.phase = 2;
    // 양 부위 파괴로 2페이즈 조기 개방 시 HP를 2페이즈 기준 비율 이하로 보정
    boss.hp = Math.min(boss.hp, Math.round(boss.maxHp * boss.def.phase2HpRatio));
    boss.phase2Anim = 0;
    boss.invuln = 1.25;
    boss.submerged = false;
    boss.submergeTimer = 0;
    boss.activePattern = null;
    boss.cannon = null;
    boss.patternIdx = 0;
    boss.patternTimer = 1.1;

    // 남아 있는 부위 주포 일괄 파쇄 연출
    boss.parts.forEach((pt) => {
      if (pt.alive) {
        pt.alive = false;
        pt.hp = 0;
        spawnExplosion(state, boss.x + pt.def.offsetX, boss.y + pt.def.offsetY, 26, "#ef4444");
      }
    });

    clearEnemyBullets(state, null, Infinity, true);
    if (boss.def.id === "eclipse_emperor" && AUDIO.playBossTransform) {
      AUDIO.playBossTransform();
    } else {
      AUDIO.playBossPhase();
    }
    addHitstop(state, 0.05);
    addShake(state, 9, 0.55);
    addFlash(state, "#fef08a", 0.35);
    addFloatingText(
      state,
      boss.x,
      boss.y + 18,
      boss.def.id === "eclipse_emperor" ? "MECHA FORM!" : "CORE EXPOSED!",
      "#ef4444"
    );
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

  function damageBoss(state, dmg, partIndex = -1, giveCharge = true) {
    const boss = state.boss;
    if (!boss || boss.state !== "fight" || boss.invuln > 0 || boss.submerged) return;

    if (giveCharge) addCharge(state, GAME_DATA.CONFIG.chargePerHit * 0.8, true);

    // 1페이즈 부위 주포 피격 처리
    if (partIndex >= 0 && boss.parts[partIndex] && boss.parts[partIndex].alive) {
      const pt = boss.parts[partIndex];
      pt.hp -= dmg;
      pt.hitFlash = 0.08;
      // 주포 피격 시 본체 체력도 65% 연동 감소
      boss.hp = Math.max(1, boss.hp - dmg * 0.65);
      boss.hitFlash = 0.06;

      if (pt.hp <= 0) {
        pt.alive = false;
        state.partsDestroyed = (state.partsDestroyed || 0) + 1;
        const px = boss.x + pt.def.offsetX;
        const py = boss.y + pt.def.offsetY;
        addScore(state, pt.def.score);
        AUDIO.playExplosion("large");
        spawnExplosion(state, px, py, 30, "#f97316");
        addHitstop(state, 0.045);
        addShake(state, 7, 0.32);
        addFloatingText(state, px, py - 10, `${pt.def.name} 파괴!`, "#facc15");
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
    boss.hitFlash = 0.07;
    AUDIO.playHit(true);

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
      state.bossDyingTimer = 1.9;
      state.bossKilledCount = (state.bossKilledCount || 0) + 1;
      clearEnemyBullets(state, null, Infinity, true);
      addScore(state, boss.def.score);
      AUDIO.playExplosion("boss");
      if (AUDIO.stopBgm) AUDIO.stopBgm();
      addHitstop(state, 0.06);
      addShake(state, 11, 1.4);
      addFlash(state, "#ffffff", 0.55);
      addFloatingText(state, boss.x, boss.y, `+${Math.round(boss.def.score * state.loopScale.score)}`, "#facc15");
      // 보스 격파 축하 금괴 3개 드롭
      [-42, 0, 42].forEach((ox) => spawnItem(state, "medal", boss.x + ox, boss.y + 10));
    }
  }

  function updateBoss(state, dt) {
    const boss = state.boss;
    if (!boss) return;

    const def = boss.def;
    const p = state.player;
    if (boss.invuln > 0) boss.invuln = Math.max(0, boss.invuln - dt);
    if (boss.hitFlash > 0) boss.hitFlash = Math.max(0, boss.hitFlash - dt);
    if (boss.phase >= 2 && boss.phase2Anim < 1) {
      boss.phase2Anim = Math.min(1, boss.phase2Anim + dt * 1.15);
    }
    if (boss.phase >= 3 && boss.phase3Anim < 1) {
      boss.phase3Anim = Math.min(1, boss.phase3Anim + dt * 1.3);
    }

    // Stage 4 잠수항모(LEVIATHAN SUB) 잠수/부상 기믹
    if (def.canSubmerge && boss.state === "fight" && !boss.cannon) {
      if (boss.submerged) {
        boss.submergeTimer -= dt;
        boss.x += boss.moveDir * 92 * dt;
        if (boss.x <= def.moveBoundsX[0]) { boss.x = def.moveBoundsX[0]; boss.moveDir = 1; }
        else if (boss.x >= def.moveBoundsX[1]) { boss.x = def.moveBoundsX[1]; boss.moveDir = -1; }
        if (boss.submergeTimer <= 0) {
          boss.submerged = false;
          boss.submergeCooldown = 11.5;
          addShake(state, 5, 0.25);
          addFloatingText(state, boss.x, boss.y + 10, "SURFACING!", "#38bdf8");
        }
        return;
      } else {
        boss.submergeCooldown -= dt;
        if (boss.submergeCooldown <= 0 && !boss.activePattern) {
          boss.submerged = true;
          boss.submergeTimer = 1.85;
          addFloatingText(state, boss.x, boss.y + 10, "DIVE!", "#bae6fd");
          return;
        }
      }
    }

    // 체력 50% 이하 보스 본체에서 검은 연기/스파크
    if (boss.state === "fight" && boss.hp <= boss.maxHp * 0.5) {
      emitDamageSmoke(state, boss.x + (Math.random() - 0.5) * 90, boss.y + (Math.random() - 0.5) * 30, dt, 22);
    }

    // 1) 보스 격파 연쇄 폭발 연출
    if (boss.state === "dying") {
      state.bossDyingTimer -= dt;
      if (Math.random() < dt * 11) {
        const ex = boss.x + (Math.random() - 0.5) * def.width * 0.85;
        const ey = boss.y + (Math.random() - 0.5) * def.height * 0.8;
        spawnExplosion(state, ex, ey, 22 + Math.random() * 18, "#f97316");
      }
      if (state.bossDyingTimer <= 0) {
        spawnExplosion(state, boss.x, boss.y, 58, "#fef08a");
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

    // 2) 보스 등장 진입
    if (boss.state === "enter") {
      boss.y += 72 * dt;
      if (boss.y >= def.entryY) {
        boss.y = def.entryY;
        boss.state = "fight";
        boss.invuln = 0.2;
      }
      return;
    }

    // 3) 보스 좌우 기동 (중앙 레이저 발사 중에는 정지)
    state.bossFightTime += dt;
    const phaseCfg = boss.phase === 3 && def.phase3 ? def.phase3 : boss.phase === 2 ? def.phase2 : def.phase1;
    const trueModeMult =
      boss.phase === 3 && (state.continues === 0 || state.difficultyId === "ace") ? 0.88 : 1.0;
    if (!boss.cannon) {
      boss.x += boss.moveDir * phaseCfg.moveSpeed * dt;
      if (boss.x <= def.moveBoundsX[0]) {
        boss.x = def.moveBoundsX[0];
        boss.moveDir = 1;
      } else if (boss.x >= def.moveBoundsX[1]) {
        boss.x = def.moveBoundsX[1];
        boss.moveDir = -1;
      }
    }

    // 4) 1페이즈 살아 있는 부위 주포/객차/엔진 개별 사격 + 손상 연기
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
        pt.fireTimer -= dt;
        if (pt.fireTimer <= 0) {
          const atk = pt.def.attack;
          pt.fireTimer += atk.cooldown * state.loopScale.cooldown;
          const aim = Math.atan2(p.y - (oy + 10), p.x - ox);
          const spd = atk.speed * state.loopScale.bulletSpeed;
          const extra = state.loopScale.extraBullets || 0;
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

    // 5) 2페이즈 중앙/쌍둥이 레이저(center_cannon / twin_cannon) 진행 + 측면 느린 견제탄
    if (boss.cannon) {
      boss.cannon.age += dt;
      const isFiring = boss.cannon.age >= boss.cannon.telegraph;
      if (isFiring) {
        // 레이저 발사 구간 동안 보스 좌우에서 느린 측면 견제탄(2~3발, speed 175) 2회 발사
        const firingElapsed = boss.cannon.age - boss.cannon.telegraph;
        const flankShotsDone = boss.cannon.flankShotsDone || 0;
        const nextFlankTime = flankShotsDone === 0 ? 0.14 : 0.54;
        if (flankShotsDone < 2 && firingElapsed >= nextFlankTime) {
          boss.cannon.flankShotsDone = flankShotsDone + 1;
          const flankSpd = 175 * state.loopScale.bulletSpeed;
          const flankOffsets = boss.cannon.kind === "twin_cannon" ? [-24, 24] : [-72, 72];
          const spreadDegs = flankShotsDone === 0 ? [-18, 0, 18] : [-12, 12];
          flankOffsets.forEach((ox) => {
            const sx = boss.x + ox;
            const sy = boss.y + 22;
            const baseAng = Math.PI * 0.5 + (ox < 0 ? -0.18 : 0.18);
            spreadDegs.forEach((deg) => {
              const a = baseAng + deg * DEG2RAD;
              spawnEnemyBullet(
                state,
                sx,
                sy,
                Math.cos(a) * flankSpd,
                Math.sin(a) * flankSpd,
                3.8,
                "#facc15",
                "orb"
              );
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

    // 6) 본체 탄막 패턴 실행기
    if (boss.activePattern) {
      boss.activePattern.timer -= dt;
      if (boss.activePattern.timer <= 0) {
        executeBossPatternStep(state, boss, boss.activePattern);
        boss.activePattern.left -= 1;
        if (boss.activePattern.left <= 0) {
          boss.activePattern = null;
        } else {
          boss.activePattern.timer = boss.activePattern.def.delay;
        }
      }
    } else if (!boss.cannon) {
      boss.patternTimer -= dt;
      if (boss.patternTimer <= 0) {
        boss.patternTimer = phaseCfg.patternInterval * state.loopScale.cooldown * trueModeMult;
        const pat = phaseCfg.patterns[boss.patternIdx % phaseCfg.patterns.length];
        boss.patternIdx += 1;

        if (pat.type === "center_cannon" || pat.type === "twin_cannon") {
          boss.cannon = {
            kind: pat.type,
            offsetsX: pat.offsetsX || [0],
            telegraph: pat.telegraph,
            duration: pat.duration,
            width: pat.width,
            age: 0,
          };
          AUDIO.playChargeReady();
        } else {
          boss.activePattern = {
            def: pat,
            left: pat.repeat || 1,
            timer: 0,
          };
        }
      }
    }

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

  function damageAllEnemiesInArea(state, cx, cy, radius, dmg, giveCharge = true, bossMult = 1.0) {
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
            damageBoss(state, bossDmg * 0.8, k, giveCharge);
            hitPart = true;
          }
        }
      }
      if (!hitPart && distSq(cx, cy, boss.x, boss.y) <= rSq + 65 * 65) {
        damageBoss(state, bossDmg, -1, giveCharge);
      }
    }
  }

  function detonateFlak(state, b) {
    spawnExplosion(state, b.x, b.y, b.flakRadius * 0.72, "#a3e635");
    AUDIO.playExplosion("large");
    addShake(state, 6, 0.25);
    if (b.clearBullets) {
      clearEnemyBullets(state, { x: b.x, y: b.y }, b.flakRadius * 1.15);
    }
    damageAllEnemiesInArea(state, b.x, b.y, b.flakRadius, b.dmg, false);
  }

  function updatePlayerBullets(state, dt) {
    const cfg = GAME_DATA.CONFIG;

    for (let i = state.playerBullets.length - 1; i >= 0; i--) {
      const b = state.playerBullets[i];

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
        // 연기 꼬리 파티클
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
          state.playerBullets.splice(i, 1);
          continue;
        }
      }

      // 포트리스 중구경 로켓 & 팔콘 윙맨 미니 로켓: 짧은 회색 연기 꼬리 (과밀 시 생략)
      if (
        (b.style === "fortress_rocket" || b.style === "falcon_mini_rocket") &&
        state.particles.length < (cfg.maxParticles || 150) - 24 &&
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

      // 발키리 윙맨 트윈 에너지 링: 사인파 좌우 진동 궤적
      if (b.style === "valkyrie_ring" && b.waveAmp) {
        b.age = (b.age || 0) + dt;
        b.y += b.vy * dt;
        b.x = b.baseX + Math.sin(b.age * (b.waveFreq || 16) + (b.wavePhase || 0)) * b.waveAmp;
      } else {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
      }

      if (b.y < -30 || b.y > cfg.height + 30 || b.x < -30 || b.x > cfg.width + 30) {
        state.playerBullets.splice(i, 1);
        continue;
      }

      let hit = false;

      // 1) 일반 적 피격 체크
      for (let j = state.enemies.length - 1; j >= 0; j--) {
        const e = state.enemies[j];
        if (!e || e.dead) continue;
        const r = b.radius + e.radius;
        if (distSq(b.x, b.y, e.x, e.y) <= r * r) {
          hit = true;
          if (b.kind === "flak") {
            detonateFlak(state, b);
          } else if (b.blastRadius > 0) {
            spawnExplosion(state, b.x, b.y, b.blastRadius * 0.65, b.color);
            spawnHitEffect(state, b.x, b.y, b.style, b.blastRadius);
            damageAllEnemiesInArea(state, b.x, b.y, b.blastRadius, b.dmg, b.kind !== "rocket");
          } else {
            spawnHitEffect(state, b.x, b.y, b.style, 0);
            damageEnemy(state, e, j, b.dmg, true);
          }
          break;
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
          hit = true;
          if (b.kind === "flak") {
            detonateFlak(state, b);
          } else {
            if (b.blastRadius > 0) {
              spawnExplosion(state, b.x, b.y, b.blastRadius * 0.58, b.color);
            }
            spawnHitEffect(state, b.x, b.y, b.style, b.blastRadius);
            damageBoss(state, b.dmg, hitPartIdx, b.kind !== "rocket");
          }
        }
      }

      if (hit) {
        state.playerBullets.splice(i, 1);
      }
    }
  }

  function updatePlayerBeams(state, dt) {
    const p = state.player;
    for (let i = state.playerBeams.length - 1; i >= 0; i--) {
      const bm = state.playerBeams[i];
      bm.age += dt;
      bm.x = p.x;
      bm.y = p.y - 16;
      bm.tickTimer -= dt;

      if (bm.tickTimer <= 0) {
        bm.tickTimer += bm.tickInterval;
        const ticks = Math.max(1, Math.floor(bm.duration / bm.tickInterval));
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
                damageBoss(state, tickDmg, k, false);
                hitPart = true;
              }
            }
          }
          if (!hitPart && Math.abs(boss.x - bm.x) <= halfW + boss.def.width * 0.4) {
            damageBoss(state, tickDmg, -1, false);
          }
        }
      }

      if (bm.age >= bm.duration) {
        state.playerBeams.splice(i, 1);
      }
    }
  }

  function updateEnemyBullets(state, dt) {
    const cfg = GAME_DATA.CONFIG;
    const p = state.player;

    for (let i = state.enemyBullets.length - 1; i >= 0; i--) {
      const b = state.enemyBullets[i];
      if (!b) continue;
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      if (b.x < -20 || b.x > cfg.width + 20 || b.y < -20 || b.y > cfg.height + 20) {
        state.enemyBullets.splice(i, 1);
        continue;
      }

      if (p.alive && p.respawnState === "active" && p.invuln <= 0) {
        const dSq = distSq(b.x, b.y, p.x, p.y);
        const hitR = b.radius * 0.8 + p.shipDef.stats.hitboxRadius;
        if (dSq <= hitR * hitR) {
          state.enemyBullets.splice(i, 1);
          damagePlayer(state);
          break;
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
    }
  }

  function damagePlayer(state) {
    const p = state.player;
    const cfg = GAME_DATA.CONFIG;
    if (!p.alive || p.respawnState !== "active" || p.invuln > 0) return;
    if (state.stageOutro && state.stageOutro.active) return;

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

    // 아케이드 1945식 파워 산개 드롭: LV.2~3 -> 1개, LV.4 -> 2개
    if (prevPower >= 4) {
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

    for (let i = state.items.length - 1; i >= 0; i--) {
      const it = state.items[i];
      it.age += dt;

      if (inOutroCollect && (it.type === "medal" || it.type === "star" || it.type === "power")) {
        // 스테이지 클리어 Phase 1 (0.0~0.65s): 남은 금괴·별·P 아이템 고속 자석 흡수
        const ang = Math.atan2(p.y - it.y, p.x - it.x);
        const magSpd = 920;
        it.vx = Math.cos(ang) * magSpd;
        it.vy = Math.sin(ang) * magSpd;
        it.x += it.vx * dt;
        it.y += it.vy * dt;
      } else if (it.type === "star") {
        // 탄 소거 황금 별: 생성 직후 살짝 튀었다가 플레이어에게 고속 자석 흡인
        if (p.alive && p.respawnState !== "dead" && it.age > 0.1) {
          const ang = Math.atan2(p.y - it.y, p.x - it.x);
          const magSpd = Math.min(480, 210 + it.age * 520);
          it.vx += (Math.cos(ang) * magSpd - it.vx) * Math.min(1, dt * 11);
          it.vy += (Math.sin(ang) * magSpd - it.vy) * Math.min(1, dt * 11);
        }
        it.x += it.vx * dt;
        it.y += it.vy * dt;
      } else if (it.type === "medal") {
        it.x += it.vx * dt;
        it.y += it.vy * dt;
      } else {
        // P / B 아이템 중력 + 벽면 통통 튕김 (피격 산개 P는 초반 0.95초 하강 가속 완화 & +3회 튕김 유예)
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

      // 플레이어 획득 판정 ("dead" 중에는 비활성화, "active" / "entering" 상태에서는 허용)
      const pickR = it.type === "star" ? 28 : 24;
      if (p.alive && p.respawnState !== "dead" && distSq(it.x, it.y, p.x, p.y) <= pickR * pickR) {
        collectItem(state, it);
        state.items.splice(i, 1);
        continue;
      }

      if (it.y > cfg.height + 36 || it.x < -36 || it.x > cfg.width + 36) {
        state.items.splice(i, 1);
      }
    }
  }

  function collectItem(state, it) {
    const p = state.player;
    const cfg = GAME_DATA.CONFIG;

    if (it.type === "power") {
      AUDIO.playPowerUp();
      if (p.power < cfg.maxPowerLevel) {
        p.power += 1;
        addFloatingText(state, p.x, p.y - 20, `POWER LV.${p.power}!`, "#facc15");
      } else {
        addScore(state, cfg.powerOverflowScore);
        addCharge(state, 12);
        addFloatingText(state, p.x, p.y - 20, `MAX +${cfg.powerOverflowScore}`, "#fde047");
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

    // 지상 잔해는 배경과 같은 속도로 스크롤
    for (let i = state.wrecks.length - 1; i >= 0; i--) {
      state.wrecks[i].y += cfg.scrollSpeed * dt;
      if (state.wrecks[i].y > cfg.height + 40) state.wrecks.splice(i, 1);
    }

    for (let i = state.explosions.length - 1; i >= 0; i--) {
      state.explosions[i].age += dt;
      if (state.explosions[i].age >= state.explosions[i].life) state.explosions.splice(i, 1);
    }

    for (let i = state.muzzleFlashes.length - 1; i >= 0; i--) {
      state.muzzleFlashes[i].age += dt;
      if (state.muzzleFlashes[i].age >= state.muzzleFlashes[i].life) state.muzzleFlashes.splice(i, 1);
    }

    if (state.novaRings) {
      for (let i = state.novaRings.length - 1; i >= 0; i--) {
        state.novaRings[i].age += dt;
        if (state.novaRings[i].age >= state.novaRings[i].life) state.novaRings.splice(i, 1);
      }
    }

    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.age += dt;
      if (pt.kind === "casing") {
        pt.vy += 260 * dt;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      if (pt.age >= pt.life) state.particles.splice(i, 1);
    }

    for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
      const ft = state.floatingTexts[i];
      ft.age += dt;
      ft.y += ft.vy * dt;
      if (ft.age >= ft.life) state.floatingTexts.splice(i, 1);
    }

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

    if (state.intro && state.intro.active) {
      state.intro.timer -= safeDt;
      if (state.intro.timer <= 0) {
        state.intro.active = false;
        state.intro.timer = 0;
      }
    }

    const introFlyLocked = state.intro && state.intro.active && state.intro.timer > state.intro.duration - 0.9;
    const outroPhase2 = state.stageOutro && state.stageOutro.active && state.stageOutro.phase === 2;
    if (!introFlyLocked && !(state.stageOutro && state.stageOutro.active)) {
      state.stageTime += safeDt;
      if (state.gameMode === "boss_rush") {
        state.rushTotalTime += safeDt;
      }
    }
    const scrollMult = outroPhase2 ? 2.4 : introFlyLocked ? 1.5 : 1;
    state.scrollY += GAME_DATA.CONFIG.scrollSpeed * scrollMult * safeDt;

    updatePlayer(state, safeDt, input);
    if (!introFlyLocked && !(state.stageOutro && state.stageOutro.active)) {
      updateStageTimeline(state, safeDt);
    }
    updateBombs(state, safeDt);
    updateEnemies(state, safeDt);
    updateBoss(state, safeDt);
    updatePlayerBullets(state, safeDt);
    updatePlayerBeams(state, safeDt);
    updateEnemyBullets(state, safeDt);
    updateItems(state, safeDt);
    updateEffects(state, safeDt);

    // 스테이지 클리어 오락실식 전진 비행 연출 (Phase 1: 0~0.65s 회수, Phase 2: 0.65~1.85s 전진 가속 이탈)
    if (state.stageOutro && state.stageOutro.active && !state.result) {
      state.stageOutro.timer += safeDt;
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