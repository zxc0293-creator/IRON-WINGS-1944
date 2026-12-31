// renderer3d.js - IRON WINGS 1944 v4.0 Three.js 3D + 고시인성 2D 탄막 하이브리드 렌더러
// 기존 RENDERER 인터페이스를 100% 구현하며 WebGL 불가 시 기존 2D RENDERER로 자동 폴백
const RENDERER3D = (() => {
  const CFG = GAME_DATA.CONFIG;
  const SCALE = MODELS3D.SCALE;
  const TWO_PI = Math.PI * 2;
  const isTouchDevice =
    typeof window !== "undefined" &&
    ("ontouchstart" in window || (navigator && navigator.maxTouchPoints > 0));

  let webglAvailable = false;
  let canvas2d = null;
  let ctx = null;
  let canvas3d = null;

  let renderer = null;
  let scene = null;
  let camera = null;
  let dpr = 1;
  let qualityMode = "high";
  let deckMode = false;

  // 카메라 상태
  let camSwayX = 0;
  let camZoomPulse = 0;
  const tmpVec = typeof THREE !== "undefined" ? new THREE.Vector3() : null;

  // 엔티티 3D 메시 풀/맵
  let playerMesh = null;
  let playerShadow = null;
  let playerMeshKey = "";
  const wingmanMeshes = [];
  let wingmanShipId = "";

  const enemyMeshMap = new Map();
  const enemyShadowMap = new Map();

  let bossMesh = null;
  let bossMeshId = "";

  const itemMeshMap = new Map();

  // 3D 폭발/파편/동적 광원 풀
  const fxGroup = typeof THREE !== "undefined" ? new THREE.Group() : null;
  const explosionMap = new Map();
  const debrisList = [];
  const dynamicLights = [];
  const smokeTrailList = [];

  // 공유 3D 지오메트리 (GC 방지)
  let geoSphere = null;
  let geoRing = null;
  let geoDebris = null;

  // 3D 격납고 쇼케이스 전용 오프스크린 렌더러
  let showcaseRenderer = null;
  let showcaseScene = null;
  let showcaseCam = null;
  let showcaseShip = null;
  let showcaseKey = "";
  let showcaseBullets = [];
  let showcaseFireTimer = 0;

  function toWorldX(x) {
    return (x - CFG.width * 0.5) * SCALE;
  }

  function toWorldY(y) {
    return (CFG.height * 0.5 - y) * SCALE;
  }

  // 3D 월드 좌표를 현재 카메라 투영으로 2D 캔버스 논리 좌표에 정확히 일치시킴
  function projectTo2D(wx, wy, wz = 0) {
    if (!camera || !tmpVec) {
      return { x: wx / SCALE + CFG.width * 0.5, y: CFG.height * 0.5 - wy / SCALE, scale: 1 };
    }
    tmpVec.set(wx, wy, wz);
    tmpVec.project(camera);
    return {
      x: (tmpVec.x * 0.5 + 0.5) * CFG.width,
      y: (-tmpVec.y * 0.5 + 0.5) * CFG.height,
    };
  }

  function toScreen(x, y, z = 0) {
    return projectTo2D(toWorldX(x), toWorldY(y), z);
  }

  function isSupported() {
    if (typeof THREE === "undefined") return false;
    try {
      const test = document.createElement("canvas");
      const gl = test.getContext("webgl2") || test.getContext("webgl") || test.getContext("experimental-webgl");
      return !!gl;
    } catch (_) {
      return false;
    }
  }

  function init(overlayCanvas, glCanvas) {
    canvas2d = overlayCanvas;
    ctx = canvas2d.getContext("2d");
    canvas3d = glCanvas || document.getElementById("game-canvas-3d");

    if (!canvas3d || !isSupported()) {
      webglAvailable = false;
      if (typeof RENDERER !== "undefined" && RENDERER.init) {
        RENDERER.init(overlayCanvas);
      }
      return false;
    }

    try {
      renderer = new THREE.WebGLRenderer({
        canvas: canvas3d,
        antialias: !isTouchDevice,
        alpha: false,
        powerPreference: "high-performance",
      });
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;

      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(44, CFG.width / CFG.height, 1, 140);
      camera.position.set(0, -5.2, 41.5);
      camera.lookAt(0, 0.2, 0);

      WORLD3D.init(scene);
      scene.add(fxGroup);

      geoSphere = new THREE.SphereGeometry(1, 10, 8);
      geoRing = new THREE.RingGeometry(0.72, 1.0, 20);
      geoDebris = new THREE.BoxGeometry(0.32, 0.22, 0.14);

      // 동적 폭발/발사 광원 풀 (최대 4개)
      for (let i = 0; i < 4; i++) {
        const pl = new THREE.PointLight(0xff922b, 0, 18);
        pl.position.set(0, 0, 2.5);
        scene.add(pl);
        dynamicLights.push({ light: pl, life: 0, maxLife: 0.25, peak: 3.5 });
      }

      webglAvailable = true;
      resize();
      return true;
    } catch (err) {
      webglAvailable = false;
      if (typeof RENDERER !== "undefined" && RENDERER.init) {
        RENDERER.init(overlayCanvas);
      }
      return false;
    }
  }

  function resize() {
    if (!webglAvailable) {
      if (typeof RENDERER !== "undefined" && RENDERER.resize) RENDERER.resize();
      return;
    }
    if (!canvas2d || !canvas3d) return;
    const isLite = qualityMode === "lite";
    const maxDpr = isLite ? 1 : isTouchDevice ? 1.5 : 2;
    dpr = Math.min(window.devicePixelRatio || 1, maxDpr);

    const rect = canvas2d.getBoundingClientRect();
    let logicalH = 640;
    if (rect.width > 0 && rect.height > 0) {
      const maxH = deckMode ? 700 : 820;
      const ratioH = Math.round((rect.height / rect.width) * CFG.width);
      logicalH = Math.max(600, Math.min(maxH, ratioH));
    }
    CFG.height = logicalH;

    const targetW = Math.round(CFG.width * dpr);
    const targetH = Math.round(CFG.height * dpr);
    if (canvas2d.width !== targetW || canvas2d.height !== targetH) {
      canvas2d.width = targetW;
      canvas2d.height = targetH;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    renderer.setPixelRatio(dpr);
    renderer.setSize(CFG.width, CFG.height, false);

    const aspect = CFG.width / CFG.height;
    camera.aspect = aspect;
    // 논리 높이(32 유닛)가 화면에 꽉 차도록 카메라 Z 거리 자동 보정
    const halfWorldH = CFG.height * 0.5 * SCALE;
    const fovRad = THREE.MathUtils.degToRad(camera.fov);
    const dist = halfWorldH / Math.tan(fovRad * 0.5);
    camera.userData.baseZ = dist * 1.03;
    camera.updateProjectionMatrix();
  }

  function setDeckMode(enabled) {
    deckMode = !!enabled;
    if (!webglAvailable && typeof RENDERER !== "undefined" && RENDERER.setDeckMode) {
      RENDERER.setDeckMode(enabled);
    }
  }

  function setQuality(mode) {
    qualityMode = mode === "lite" ? "lite" : "high";
    if (!webglAvailable) {
      if (typeof RENDERER !== "undefined" && RENDERER.setQuality) RENDERER.setQuality(mode);
      return;
    }
    const isHigh = qualityMode === "high";
    if (renderer) renderer.shadowMap.enabled = isHigh;
    WORLD3D.setQuality(isHigh);
    resize();
  }

  // ==================== 동적 광원 & 3D 파편 / 연기 ====================

  function triggerDynamicLight(wx, wy, colorHex = 0xff922b, peak = 4.2, duration = 0.24) {
    if (qualityMode === "lite") return;
    let slot = dynamicLights[0];
    for (let i = 0; i < dynamicLights.length; i++) {
      if (dynamicLights[i].life <= 0) {
        slot = dynamicLights[i];
        break;
      }
      if (dynamicLights[i].life < slot.life) slot = dynamicLights[i];
    }
    slot.light.color.setHex(colorHex);
    slot.light.position.set(wx, wy, 2.6);
    slot.peak = peak;
    slot.maxLife = duration;
    slot.life = duration;
  }

  function spawnDebrisBurst(wx, wy, wz, count, colorHex = 0x94a3b8, speedScale = 1.0) {
    const cap = qualityMode === "lite" ? 28 : 75;
    const n = qualityMode === "lite" ? Math.ceil(count * 0.5) : count;
    for (let i = 0; i < n; i++) {
      if (debrisList.length >= cap) break;
      const mat = new THREE.MeshStandardMaterial({
        color: i % 3 === 0 ? 0xf97316 : colorHex,
        emissive: i % 3 === 0 ? 0xf97316 : 0x000000,
        emissiveIntensity: i % 3 === 0 ? 0.9 : 0,
        metalness: 0.75,
        roughness: 0.3,
      });
      const mesh = new THREE.Mesh(geoDebris, mat);
      const sc = 0.6 + Math.random() * 1.4;
      mesh.scale.set(sc, sc * 0.8, sc * 0.6);
      mesh.position.set(wx, wy, wz);
      const ang = Math.random() * TWO_PI;
      const spd = (3.5 + Math.random() * 7.5) * speedScale;
      fxGroup.add(mesh);
      debrisList.push({
        mesh,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        vz: (2.0 + Math.random() * 5.0) * speedScale,
        rx: (Math.random() - 0.5) * 14,
        ry: (Math.random() - 0.5) * 14,
        life: 0.55 + Math.random() * 0.45,
        maxLife: 1.0,
      });
    }
  }

  function spawnSmokePuff(wx, wy, wz, size = 0.42, colorHex = 0x1e293b) {
    const cap = qualityMode === "lite" ? 24 : 55;
    if (smokeTrailList.length >= cap) return;
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geoSphere, mat);
    mesh.position.set(wx, wy, wz);
    mesh.scale.setScalar(size);
    fxGroup.add(mesh);
    smokeTrailList.push({
      mesh,
      vy: -2.2 - Math.random() * 1.4,
      grow: 1.6,
      life: 0.48,
      maxLife: 0.48,
    });
  }

  function updateFxPools(dt) {
    // 동적 광원 감쇠
    for (let i = 0; i < dynamicLights.length; i++) {
      const dl = dynamicLights[i];
      if (dl.life > 0) {
        dl.life = Math.max(0, dl.life - dt);
        dl.light.intensity = dl.peak * (dl.life / dl.maxLife);
      } else {
        dl.light.intensity = 0;
      }
    }

    // 3D 파편 물리
    let w = 0;
    for (let i = 0; i < debrisList.length; i++) {
      const d = debrisList[i];
      d.life -= dt;
      if (d.life <= 0) {
        fxGroup.remove(d.mesh);
        d.mesh.material.dispose();
        continue;
      }
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.y += d.vy * dt;
      d.mesh.position.z += d.vz * dt;
      d.vz -= 12.0 * dt; // 중력 낙하
      d.mesh.rotation.x += d.rx * dt;
      d.mesh.rotation.y += d.ry * dt;
      const fade = Math.min(1, d.life * 2.5);
      d.mesh.scale.multiplyScalar(0.985);
      if (fade < 0.2) d.mesh.visible = Math.floor(d.life * 40) % 2 === 0;
      debrisList[w++] = d;
    }
    debrisList.length = w;

    // 연기 파티클
    let sw = 0;
    for (let i = 0; i < smokeTrailList.length; i++) {
      const s = smokeTrailList[i];
      s.life -= dt;
      if (s.life <= 0) {
        fxGroup.remove(s.mesh);
        s.mesh.material.dispose();
        continue;
      }
      s.mesh.position.y += s.vy * dt;
      const sFactor = 1 + s.grow * dt;
      s.mesh.scale.multiplyScalar(sFactor);
      s.mesh.material.opacity = 0.55 * (s.life / s.maxLife);
      smokeTrailList[sw++] = s;
    }
    smokeTrailList.length = sw;
  }

  // ==================== 3D 엔티티 동기화 ====================

  function syncPlayer(state, timeSec) {
    const p = state.player;
    const key = `${state.shipId}_${state.skinId || "default"}`;
    if (!playerMesh || playerMeshKey !== key) {
      if (playerMesh) scene.remove(playerMesh);
      if (playerShadow) scene.remove(playerShadow);
      playerMesh = MODELS3D.buildPlayerShip(state.shipId, state.skinId || "default");
      playerShadow = MODELS3D.makeShadowMesh(1.25, 1.35);
      scene.add(playerMesh, playerShadow);
      playerMeshKey = key;
    }

    const visible = p && p.alive && p.respawnState !== "dead";
    const blinkHide = visible && p.invuln > 0 && Math.floor(timeSec * 20) % 2 === 0;
    playerMesh.visible = visible && !blinkHide;
    playerShadow.visible = visible;

    if (visible) {
      const wx = toWorldX(p.x);
      const wy = toWorldY(p.y);
      // 스테이지 시작 인트로 시 저고도에서 솟아오르는 3D 출격 연출
      let wz = 0;
      if (state.intro && state.intro.active) {
        const prog = 1 - Math.max(0, state.intro.timer / Math.max(0.01, state.intro.duration));
        wz = -3.6 * Math.pow(1 - prog, 2);
      }
      playerMesh.position.set(wx, wy, wz);

      // 부드러운 연속 3D 롤링 & 피치
      const bank = p.bank || 0;
      playerMesh.rotation.y = bank * 0.62; // 좌우 선회 롤링!
      playerMesh.rotation.z = -bank * 0.14;
      playerMesh.rotation.x = Math.max(-0.22, Math.min(0.22, -(p.vy || 0) * 0.0007));

      const armored = p.armoredModeTimer > 0;
      const sc = armored ? 1.34 : 1.0;
      playerMesh.scale.setScalar(sc);

      const ud = playerMesh.userData;
      if (ud.propellers) {
        for (let i = 0; i < ud.propellers.length; i++) {
          ud.propellers[i].rotation.y += 0.85;
        }
      }
      if (ud.thrusters) {
        const pulse = 0.85 + Math.sin(timeSec * 45) * 0.25 + (p.hyperTimer > 0 ? 0.55 : 0);
        for (let i = 0; i < ud.thrusters.length; i++) {
          ud.thrusters[i].scale.set(1, pulse, 1);
        }
      }
      if (ud.armorShield) {
        ud.armorShield.visible = armored;
        if (armored) ud.armorShield.rotation.z = timeSec * 5;
      }
      if (ud.maxAura) {
        ud.maxAura.visible = p.power >= 4 || p.hyperTimer > 0;
        if (ud.maxAura.visible) {
          const aSc = 0.95 + Math.sin(timeSec * 12) * 0.08;
          ud.maxAura.scale.setScalar(aSc);
        }
      }

      // 바다/지면 위 실시간 그림자 (우하단 오프셋)
      playerShadow.position.set(wx + 1.15, wy - 1.35, WORLD3D.GROUND_Z + 0.12);
      playerShadow.rotation.z = -bank * 0.12;
      playerShadow.scale.set(1.25 * (1 - Math.abs(bank) * 0.25), 1.35, 1);
    }

    // 윙맨 3D 동기화
    const lvDef = p && p.shipDef && p.shipDef.levels[Math.max(0, (p.power || 1) - 1)];
    const activeWingmen = visible && lvDef ? lvDef.wingmen || 0 : 0;
    if (wingmanShipId !== state.shipId) {
      for (let i = 0; i < wingmanMeshes.length; i++) scene.remove(wingmanMeshes[i]);
      wingmanMeshes.length = 0;
      for (let i = 0; i < 4; i++) {
        const wm = MODELS3D.buildWingman(state.shipId);
        wm.visible = false;
        scene.add(wm);
        wingmanMeshes.push(wm);
      }
      wingmanShipId = state.shipId;
    }
    for (let i = 0; i < wingmanMeshes.length; i++) {
      const wm = wingmanMeshes[i];
      if (i < activeWingmen && p.wingmen && p.wingmen[i]) {
        wm.visible = true;
        wm.position.set(toWorldX(p.wingmen[i].x), toWorldY(p.wingmen[i].y), 0.1);
        wm.rotation.y = (p.bank || 0) * 0.55;
      } else {
        wm.visible = false;
      }
    }
  }

  function syncEnemies(state, timeSec, dt) {
    const activeSet = new Set();
    const p = state.player;
    const pwx = p ? toWorldX(p.x) : 0;
    const pwy = p ? toWorldY(p.y) : -8;

    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      activeSet.add(e);
      let mesh = enemyMeshMap.get(e);
      let sh = enemyShadowMap.get(e);
      if (!mesh) {
        mesh = MODELS3D.buildEnemyModel(e.id, e.layer || "air");
        scene.add(mesh);
        enemyMeshMap.set(e, mesh);
        if ((e.layer || "air") === "air") {
          sh = MODELS3D.makeShadowMesh(0.85, 0.9);
          scene.add(sh);
          enemyShadowMap.set(e, sh);
        }
      }

      const wx = toWorldX(e.x);
      const wy = toWorldY(e.y);
      const isGround = e.layer === "ground";
      // 지상/해상 적은 전투 평면 아래 Z = -1.65에 배치해 확실한 고도 차이 구현
      const wz = isGround ? -1.65 : e.z3d || 0;
      mesh.position.set(wx, wy, wz);

      // 공중 적기 뱅크/선회 모션
      if (!isGround) {
        const vx = e.vx || 0;
        mesh.rotation.y = Math.max(-0.55, Math.min(0.55, vx * 0.0045));
        mesh.rotation.z = Math.max(-0.28, Math.min(0.28, vx * 0.002));
      }

      // 프로펠러 회전 & 포탑 실시간 플레이어 조준
      const ud = mesh.userData;
      if (ud.propellers) {
        for (let k = 0; k < ud.propellers.length; k++) {
          ud.propellers[k].rotation.y += 0.72;
        }
      }
      if (ud.turrets && ud.turrets.length > 0) {
        const aimAngle = Math.atan2(pwy - wy, pwx - wx) + Math.PI * 0.5;
        for (let k = 0; k < ud.turrets.length; k++) {
          ud.turrets[k].rotation.z = aimAngle;
        }
      }

      // 피격 플래시
      MODELS3D.setGroupFlash(mesh, e.hitFlash > 0, 0xffffff, 0.95);

      // HP 40% 이하 손상 연기 분출
      if (e.hp > 0 && e.maxHp > 35 && e.hp / e.maxHp < 0.4 && Math.random() < dt * 11) {
        spawnSmokePuff(wx + (Math.random() - 0.5) * 0.5, wy, wz + 0.25, 0.28, 0x1e293b);
      }

      if (sh) {
        sh.position.set(wx + 0.95, wy - 1.15, WORLD3D.GROUND_Z + 0.14);
      }
    }

    // 제거된 적기 정리
    for (const [e, mesh] of enemyMeshMap.entries()) {
      if (!activeSet.has(e)) {
        scene.remove(mesh);
        enemyMeshMap.delete(e);
        const sh = enemyShadowMap.get(e);
        if (sh) {
          scene.remove(sh);
          enemyShadowMap.delete(e);
        }
      }
    }
  }

  function syncBoss(state, timeSec, dt) {
    const boss = state.boss;
    if (!boss || boss.state === "dead") {
      if (bossMesh) {
        scene.remove(bossMesh);
        bossMesh = null;
        bossMeshId = "";
      }
      return;
    }

    if (!bossMesh || bossMeshId !== boss.def.id) {
      if (bossMesh) scene.remove(bossMesh);
      bossMesh = MODELS3D.buildBossModel(boss.def);
      scene.add(bossMesh);
      bossMeshId = boss.def.id;
    }

    const wx = toWorldX(boss.x);
    const wy = toWorldY(boss.y);
    const hoverZ = boss.submerged ? -4.8 : Math.sin(timeSec * 3.0) * 0.22;
    let shakeX = 0;
    let shakeY = 0;
    if (boss.transformTimer > 0 || boss.state === "dying") {
      const mag = boss.state === "dying" ? 0.42 : 0.28;
      shakeX = (Math.random() - 0.5) * mag;
      shakeY = (Math.random() - 0.5) * mag;
    }
    bossMesh.position.set(wx + shakeX, wy + shakeY, hoverZ);
    bossMesh.rotation.y = (boss.tilt || 0) * 1.4;
    bossMesh.rotation.z = -(boss.tilt || 0) * 0.35;

    const ud = bossMesh.userData;
    const p2 = Math.max(0, Math.min(1, boss.phase2Anim || (boss.phase >= 2 ? 1 : 0)));

    // 2페이즈 물리적 변신 애니메이션 (양 날개 확장 + 중앙 해치 슬라이드 개방 + 코어 상승)
    if (ud.leftWing && ud.rightWing) {
      const spread = p2 * 1.45;
      ud.leftWing.position.x = -ud.w3d * 0.34 - spread;
      ud.rightWing.position.x = ud.w3d * 0.34 + spread;
      ud.leftWing.rotation.y = -p2 * 0.28;
      ud.rightWing.rotation.y = p2 * 0.28;
    }
    if (ud.leftDoor && ud.rightDoor) {
      ud.leftDoor.position.x = -0.68 - p2 * 1.35;
      ud.rightDoor.position.x = 0.68 + p2 * 1.35;
    }
    if (ud.coreGroup) {
      ud.coreGroup.position.z = 0.22 + p2 * 0.85;
      ud.coreGroup.scale.setScalar(0.85 + p2 * 0.35 + Math.sin(timeSec * (p2 > 0.5 ? 12 : 6)) * 0.08);
      if (ud.coreRing1) ud.coreRing1.rotation.z = timeSec * (p2 > 0.5 ? 3.2 : 1.2);
      if (ud.coreRing2) {
        ud.coreRing2.rotation.x = timeSec * 2.1;
        ud.coreRing2.rotation.y = timeSec * 1.7;
      }
    }

    // 추진기 불꽃
    if (ud.thrusters) {
      const pulse = 0.85 + Math.sin(timeSec * 38) * 0.25 + p2 * 0.35;
      for (let i = 0; i < ud.thrusters.length; i++) {
        ud.thrusters[i].scale.set(1, pulse, 1);
      }
    }

    // 부위 파괴 파츠 가시성 + 파괴 크레이터 연기 + 포탑 실시간 플레이어 추적
    const p = state.player;
    const pwx = p ? toWorldX(p.x) : 0;
    const pwy = p ? toWorldY(p.y) : -8;

    const parts = boss.parts || [];
    for (let i = 0; i < parts.length; i++) {
      const pt = parts[i];
      const partObj = ud.partsMap[pt.id];
      const craterObj = ud.cratersMap[pt.id];
      if (partObj) {
        partObj.visible = pt.alive;
        if (pt.alive && partObj.userData.turretPivot) {
          const tWorldX = wx + pt.offsetX * SCALE;
          const tWorldY = wy - pt.offsetY * SCALE;
          partObj.userData.turretPivot.rotation.z = Math.atan2(pwy - tWorldY, pwx - tWorldX) + Math.PI * 0.5;
        }
      }
      if (craterObj) {
        craterObj.visible = !pt.alive;
        if (!pt.alive && Math.random() < dt * 10) {
          spawnSmokePuff(wx + pt.offsetX * SCALE, wy - pt.offsetY * SCALE, hoverZ + 0.65, 0.44, 0x111827);
        }
      }
    }

    // 피격/변신/격파 플래시
    const flash =
      boss.hitFlash > 0 ||
      (boss.transformTimer > 0 && Math.floor(timeSec * 24) % 2 === 0) ||
      (boss.state === "dying" && Math.floor(timeSec * 20) % 2 === 0);
    MODELS3D.setGroupFlash(bossMesh, flash, 0xffffff, boss.hitFlash > 0 ? 0.95 : 0.72);
  }

  function syncItems(state, timeSec) {
    const activeSet = new Set();
    for (let i = 0; i < state.items.length; i++) {
      const it = state.items[i];
      activeSet.add(it);
      let mesh = itemMeshMap.get(it);
      if (!mesh) {
        mesh = MODELS3D.buildItemModel(it.type);
        scene.add(mesh);
        itemMeshMap.set(it, mesh);
      }
      mesh.position.set(toWorldX(it.x), toWorldY(it.y), 0.25 + Math.sin(timeSec * 6 + i) * 0.12);
      mesh.rotation.y = timeSec * 3.8 + i;
      mesh.rotation.x = Math.sin(timeSec * 2.5) * 0.35;
    }
    for (const [it, mesh] of itemMeshMap.entries()) {
      if (!activeSet.has(it)) {
        scene.remove(mesh);
        itemMeshMap.delete(it);
      }
    }
  }

  function syncExplosions(state) {
    const activeSet = new Set();
    for (let i = 0; i < state.explosions.length; i++) {
      const ex = state.explosions[i];
      activeSet.add(ex);
      let entry = explosionMap.get(ex);
      const wx = toWorldX(ex.x);
      const wy = toWorldY(ex.y);
      if (!entry) {
        const g = new THREE.Group();
        const coreMat = new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const fireMat = new THREE.MeshBasicMaterial({
          color: 0xf97316,
          transparent: true,
          opacity: 0.88,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xfde047,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const core = new THREE.Mesh(geoSphere, coreMat);
        const fire = new THREE.Mesh(geoSphere, fireMat);
        const ring = new THREE.Mesh(geoRing, ringMat);
        g.add(fire, core, ring);
        g.position.set(wx, wy, 0.3);
        fxGroup.add(g);
        entry = { g, core, fire, ring, coreMat, fireMat, ringMat };
        explosionMap.set(ex, entry);

        // 폭발 생성 시 동적 광원 + 3D 금속 파편 분출!
        const rad3d = (ex.radius || 28) * SCALE;
        const isBig = rad3d >= 1.8;
        triggerDynamicLight(wx, wy, isBig ? 0xff7b00 : 0xffb703, isBig ? 6.2 : 3.2, isBig ? 0.32 : 0.18);
        spawnDebrisBurst(wx, wy, 0.3, isBig ? 14 : 6, 0x64748b, isBig ? 1.35 : 0.85);
        if (isBig) camZoomPulse = Math.min(1.6, camZoomPulse + 0.7);
      }

      const prog = Math.max(0, Math.min(1, ex.age / Math.max(0.01, ex.duration)));
      const baseR = (ex.radius || 26) * SCALE * 0.92;
      const fireScale = baseR * (0.35 + Math.pow(prog, 0.45) * 1.15);
      entry.fire.scale.setScalar(fireScale);
      entry.fireMat.opacity = Math.max(0, (1 - prog) * 0.92);
      // 백→황→주황→암적색 색상 변화
      if (prog < 0.25) entry.fireMat.color.setHex(0xfef08a);
      else if (prog < 0.6) entry.fireMat.color.setHex(0xf97316);
      else entry.fireMat.color.setHex(0x991b1b);

      entry.core.scale.setScalar(baseR * Math.max(0.01, (1 - prog * 1.45) * 0.75));
      entry.coreMat.opacity = Math.max(0, 1 - prog * 1.7);

      const ringScale = baseR * (0.4 + prog * 2.1);
      entry.ring.scale.setScalar(ringScale);
      entry.ringMat.opacity = Math.max(0, (1 - prog) * 0.78);
    }

    for (const [ex, entry] of explosionMap.entries()) {
      if (!activeSet.has(ex)) {
        fxGroup.remove(entry.g);
        entry.coreMat.dispose();
        entry.fireMat.dispose();
        entry.ringMat.dispose();
        explosionMap.delete(ex);
      }
    }

    // 보스 부위 파괴 탈락 파편 이벤트 소비
    if (state.detachedParts && state.detachedParts.length > 0) {
      while (state.detachedParts.length > 0) {
        const dp = state.detachedParts.pop();
        const wx = toWorldX(dp.x);
        const wy = toWorldY(dp.y);
        triggerDynamicLight(wx, wy, 0xff5400, 7.5, 0.42);
        spawnDebrisBurst(wx, wy, 0.6, 22, 0xf59e0b, 1.55);
        camZoomPulse = Math.min(2.2, camZoomPulse + 1.25);
      }
    }
  }

  // ==================== 2D 오버레이 (고시인성 탄막 · 레이저 · 히트박스 · HUD FX) ====================

  function draw2DOverlay(state, timeSec) {
    ctx.clearRect(0, 0, CFG.width, CFG.height);
    if (!state) return;

    // 1) 네이팜 장판 / 블랙홀 / 노바 링
    if (state.napalmZones) {
      for (let i = 0; i < state.napalmZones.length; i++) {
        const nz = state.napalmZones[i];
        const pt = toScreen(nz.x, nz.y, 0);
        const alpha = Math.min(0.65, nz.life * 0.8);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const g = ctx.createRadialGradient(pt.x, pt.y, 4, pt.x, pt.y, nz.radius);
        g.addColorStop(0, `rgba(254,240,138,${alpha})`);
        g.addColorStop(0.55, `rgba(249,115,22,${alpha * 0.7})`);
        g.addColorStop(1, "rgba(239,68,68,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, nz.radius, 0, TWO_PI);
        ctx.fill();
        ctx.restore();
      }
    }

    if (state.blackHoles) {
      for (let i = 0; i < state.blackHoles.length; i++) {
        const bh = state.blackHoles[i];
        const pt = toScreen(bh.x, bh.y, 0);
        ctx.save();
        ctx.strokeStyle = "#e879f9";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, bh.radius * (0.7 + Math.sin(timeSec * 14) * 0.08), 0, TWO_PI);
        ctx.stroke();
        ctx.fillStyle = "rgba(15, 5, 32, 0.82)";
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 16, 0, TWO_PI);
        ctx.fill();
        ctx.restore();
      }
    }

    if (state.novaRings) {
      for (let i = 0; i < state.novaRings.length; i++) {
        const nr = state.novaRings[i];
        const pt = toScreen(nr.x, nr.y, 0);
        const prog = nr.age / Math.max(0.01, nr.duration);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.strokeStyle = nr.color || "#38bdf8";
        ctx.globalAlpha = Math.max(0, 1 - prog);
        ctx.lineWidth = 4 * (1 - prog) + 1;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, nr.maxRadius * prog, 0, TWO_PI);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 2) 플레이어 탄환 (고속 발광 트레이서)
    const pBullets = state.playerBullets || [];
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < pBullets.length; i++) {
      const b = pBullets[i];
      const pt = toScreen(b.x, b.y, 0);
      const ang = Math.atan2(b.vy || -1, b.vx || 0);
      const len = b.isRocket || b.blastRadius ? 18 : 14;
      const wid = b.isRocket || b.blastRadius ? 5.2 : 3.2;
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(ang + Math.PI * 0.5);
      ctx.fillStyle = b.color || "#fde047";
      ctx.fillRect(-wid * 0.5, -len * 0.5, wid, len);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(-wid * 0.25, -len * 0.42, wid * 0.5, len * 0.78);
      ctx.restore();
    }
    ctx.restore();

    // 3) 플레이어 빔 / 스핏 연속 레이저 / 체인 라이트닝
    if (state.playerBeams) {
      for (let i = 0; i < state.playerBeams.length; i++) {
        const bm = state.playerBeams[i];
        const pt = toScreen(bm.x, bm.y, 0);
        const w = (bm.width || 28) * (0.85 + Math.sin(timeSec * 40) * 0.15);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = bm.color || "rgba(56, 189, 248, 0.72)";
        ctx.fillRect(pt.x - w * 0.5, 0, w, pt.y);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(pt.x - w * 0.22, 0, w * 0.44, pt.y);
        ctx.restore();
      }
    }

    if (state.player && state.player.alive && state.player.spitLaserTimer > 0) {
      const p0 = toScreen(state.player.x, state.player.y - 14, 0);
      const p1 = toScreen(state.player.x, state.player.spitLaserEndY || 0, 0);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = "rgba(56, 189, 248, 0.7)";
      ctx.fillRect(p0.x - 6, p1.y, 12, Math.max(0, p0.y - p1.y));
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(p0.x - 2.5, p1.y, 5, Math.max(0, p0.y - p1.y));
      ctx.restore();
    }

    if (state.lightningArcs) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = "#7dd3fc";
      ctx.lineWidth = 2.2;
      for (let i = 0; i < state.lightningArcs.length; i++) {
        const a = state.lightningArcs[i];
        const p0 = toScreen(a.x1, a.y1, 0);
        const p1 = toScreen(a.x2, a.y2, 0);
        const mx = (p0.x + p1.x) * 0.5 + (Math.random() - 0.5) * 14;
        const my = (p0.y + p1.y) * 0.5 + (Math.random() - 0.5) * 14;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(mx, my);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4) 보스 중앙 레이저 예고선 및 발사
    if (state.boss && state.boss.laser && state.boss.laser.active) {
      const l = state.boss.laser;
      const bp = toScreen(state.boss.x, state.boss.y + 20, 0);
      ctx.save();
      if (l.phase === "telegraph") {
        ctx.strokeStyle = "rgba(239, 68, 68, 0.85)";
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(bp.x, bp.y);
        ctx.lineTo(bp.x, CFG.height);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.globalCompositeOperation = "lighter";
        const lw = l.width || 42;
        ctx.fillStyle = "rgba(239, 68, 68, 0.78)";
        ctx.fillRect(bp.x - lw * 0.5, bp.y, lw, CFG.height - bp.y);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(bp.x - lw * 0.24, bp.y, lw * 0.48, CFG.height - bp.y);
      }
      ctx.restore();
    }

    // 5) 적 탄환 (오락실 고시인성: 네온 글로우 링 + 선명한 순백 코어)
    const eBullets = state.enemyBullets || [];
    for (let i = 0; i < eBullets.length; i++) {
      const b = eBullets[i];
      const pt = toScreen(b.x, b.y, 0);
      const r = Math.max(3.6, (b.radius || 4) * 1.18);
      const col = b.color || "#ef4444";

      // 외곽 네온 림
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r + 1.6, 0, TWO_PI);
      ctx.fill();

      // 순백 발광 코어
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r * 0.62, 0, TWO_PI);
      ctx.fill();
    }

    // 6) 플레이어 정밀 피탄 코어 (Shift 저속 집중 시 강조)
    if (state.player && state.player.alive && state.player.respawnState !== "dead") {
      const pp = toScreen(state.player.x, state.player.y, 0);
      const hr = state.player.shipDef.stats.hitboxRadius || 4.2;
      if (state.player.focused) {
        ctx.save();
        ctx.strokeStyle = "#f43f5e";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(pp.x, pp.y, hr + 5, 0, TWO_PI);
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(pp.x, pp.y, hr, 0, TWO_PI);
        ctx.fill();
        ctx.restore();
      }
    }

    // 7) 락온 레티클
    if (state.lockReticles) {
      ctx.save();
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 1.6;
      for (let i = 0; i < state.lockReticles.length; i++) {
        const lr = state.lockReticles[i];
        const pt = toScreen(lr.x, lr.y, 0);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 14, 0, TWO_PI);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 8) 플로팅 텍스트 & 히트 콤보
    const texts = state.floatingTexts || [];
    if (texts.length > 0) {
      ctx.save();
      ctx.font = '700 11px "Chakra Petch", sans-serif';
      ctx.textAlign = "center";
      for (let i = 0; i < texts.length; i++) {
        const t = texts[i];
        const pt = toScreen(t.x, t.y, 0);
        const alpha = Math.max(0, Math.min(1, t.life / Math.max(0.01, t.maxLife || 0.9)));
        ctx.globalAlpha = alpha;
        ctx.fillStyle = "#020617";
        ctx.fillText(t.text, pt.x + 1, pt.y + 1);
        ctx.fillStyle = t.color || "#fde047";
        ctx.fillText(t.text, pt.x, pt.y);
      }
      ctx.restore();
    }

    if (state.hitCombo >= 3) {
      ctx.save();
      ctx.textAlign = "right";
      ctx.font = '700 18px "Press Start 2P", monospace';
      ctx.fillStyle = "#020617";
      ctx.fillText(`${state.hitCombo} HIT`, CFG.width - 11, 86);
      ctx.fillStyle = state.hitCombo >= 20 ? "#f43f5e" : "#facc15";
      ctx.fillText(`${state.hitCombo} HIT`, CFG.width - 12, 85);
      ctx.restore();
    }

    // 9) 화면 플래시 (폭탄 / 피격 / 보스 변신)
    if (state.flash && state.flash.alpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.85, state.flash.alpha);
      ctx.fillStyle = state.flash.color || "#ffffff";
      ctx.fillRect(0, 0, CFG.width, CFG.height);
      ctx.restore();
    }
  }

  // ==================== 메인 렌더 루프 ====================

  function renderGame(state, titleScrollY, dt, timeSec) {
    if (!webglAvailable) {
      if (typeof RENDERER !== "undefined" && RENDERER.renderGame) {
        RENDERER.renderGame(state, titleScrollY, dt, timeSec);
      }
      return;
    }

    const safeDt = Math.min(0.05, Math.max(0.001, dt || 0.016));
    const scrollY = state ? state.scrollY : titleScrollY || 0;
    const stageDef = state ? state.stageDef : GAME_DATA.STAGES[0];
    const warnTimer = state ? state.bossWarningTimer || 0 : 0;

    // 1) 3D 월드 & 조명 업데이트
    WORLD3D.update(scrollY, stageDef, timeSec, safeDt, warnTimer);

    // 2) 카메라 다이내믹 패닝 + 쉐이크 + 폭발 줌 펄스
    const targetSway = state && state.player && state.player.alive
      ? ((state.player.x / CFG.width) - 0.5) * 3.4
      : Math.sin(timeSec * 0.45) * 1.4;
    camSwayX += (targetSway - camSwayX) * Math.min(1, safeDt * 6.5);
    camZoomPulse = Math.max(0, camZoomPulse - safeDt * 4.5);

    let shakeX = 0;
    let shakeY = 0;
    if (state && state.shake && state.shake.timer > 0) {
      const mag = (state.shake.intensity || 4) * SCALE * 1.45;
      shakeX = (Math.random() - 0.5) * mag;
      shakeY = (Math.random() - 0.5) * mag;
    }
    const baseZ = camera.userData.baseZ || 41.5;
    camera.position.set(camSwayX + shakeX, -5.2 + shakeY, baseZ - camZoomPulse * 1.4);
    camera.lookAt(camSwayX * 0.38, 0.25, 0);

    // 3) 게임 엔티티 3D 동기화
    if (state) {
      syncPlayer(state, timeSec);
      syncEnemies(state, timeSec, safeDt);
      syncBoss(state, timeSec, safeDt);
      syncItems(state, timeSec);
      syncExplosions(state);
    } else {
      if (playerMesh) playerMesh.visible = false;
      if (playerShadow) playerShadow.visible = false;
      for (let i = 0; i < wingmanMeshes.length; i++) wingmanMeshes[i].visible = false;
      if (bossMesh) bossMesh.visible = false;
    }

    updateFxPools(safeDt);

    // 4) WebGL 3D 씬 렌더 + 2D 오버레이 렌더
    renderer.render(scene, camera);
    draw2DOverlay(state, timeSec);
  }

  // ==================== 3D 격납고 프리뷰 & 라이브 시연 ====================

  function ensureShowcase3D() {
    if (showcaseRenderer || !webglAvailable) return;
    showcaseRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    showcaseRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    showcaseRenderer.setSize(280, 140, false);
    showcaseScene = new THREE.Scene();
    showcaseCam = new THREE.PerspectiveCamera(40, 280 / 140, 0.5, 40);
    showcaseCam.position.set(0, -3.4, 5.2);
    showcaseCam.lookAt(0, 0.1, 0);

    const hLight = new THREE.HemisphereLight(0xbae6fd, 0x0f172a, 1.1);
    const dLight = new THREE.DirectionalLight(0xffffff, 1.5);
    dLight.position.set(4, 5, 8);
    const rLight = new THREE.DirectionalLight(0x38bdf8, 0.8);
    rLight.position.set(-4, -3, 3);
    showcaseScene.add(hLight, dLight, rLight);

    // 격납고 회전 패드 링
    const pad = new THREE.Mesh(
      new THREE.RingGeometry(1.5, 1.72, 32),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
    );
    pad.position.z = -0.65;
    showcaseScene.add(pad);
  }

  function drawShipPreview(targetCanvas, shipId, opts = {}) {
    if (!webglAvailable) {
      if (typeof RENDERER !== "undefined" && RENDERER.drawShipPreview) {
        RENDERER.drawShipPreview(targetCanvas, shipId, opts);
      }
      return;
    }
    ensureShowcase3D();
    const skinId = opts.skinId || "default";
    const key = `${shipId}_${skinId}`;
    if (!showcaseShip || showcaseKey !== key) {
      if (showcaseShip) showcaseScene.remove(showcaseShip);
      showcaseShip = MODELS3D.buildPlayerShip(shipId, skinId);
      showcaseScene.add(showcaseShip);
      showcaseKey = key;
    }
    showcaseShip.position.set(0, 0, 0);
    showcaseShip.rotation.set(0.25, 0.35, -0.15);
    showcaseRenderer.render(showcaseScene, showcaseCam);

    const c = targetCanvas.getContext("2d");
    c.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
    c.drawImage(showcaseRenderer.domElement, 0, 0, targetCanvas.width, targetCanvas.height);
  }

  function drawShipShowcase(targetCanvas, shipId, timeSec, opts = {}) {
    if (!webglAvailable) {
      if (typeof RENDERER !== "undefined" && RENDERER.drawShipShowcase) {
        return RENDERER.drawShipShowcase(targetCanvas, shipId, timeSec, opts);
      }
      return 1;
    }
    ensureShowcase3D();
    const skinId = opts.skinId || "default";
    const key = `${shipId}_${skinId}`;
    if (!showcaseShip || showcaseKey !== key) {
      if (showcaseShip) showcaseScene.remove(showcaseShip);
      showcaseShip = MODELS3D.buildPlayerShip(shipId, skinId);
      showcaseScene.add(showcaseShip);
      showcaseKey = key;
      showcaseBullets = [];
    }

    const demoLv = (Math.floor(timeSec / 2.2) % 4) + 1;
    const bank = Math.sin(timeSec * 1.9);
    showcaseShip.position.set(bank * 0.9, -0.35, 0);
    showcaseShip.rotation.set(0.18, bank * 0.52, -bank * 0.14);
    if (showcaseShip.userData.propellers) {
      showcaseShip.userData.propellers.forEach((p) => { p.rotation.y += 0.8; });
    }
    showcaseRenderer.render(showcaseScene, showcaseCam);

    const c = targetCanvas.getContext("2d");
    const w = targetCanvas.width;
    const h = targetCanvas.height;
    c.fillStyle = "#061121";
    c.fillRect(0, 0, w, h);

    // 격납고 원근 그리드
    c.strokeStyle = "rgba(56, 189, 248, 0.16)";
    c.lineWidth = 1;
    const gridOff = (timeSec * 48) % 24;
    for (let y = gridOff; y < h; y += 24) {
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(w, y);
      c.stroke();
    }

    // 쇼케이스 무기 발사 연출
    showcaseFireTimer -= 0.016;
    if (showcaseFireTimer <= 0) {
      showcaseFireTimer = 0.14;
      const sx = w * 0.5 + bank * 42;
      const sy = h * 0.58;
      const spread = demoLv === 1 ? [0] : demoLv === 2 ? [-10, 0, 10] : demoLv === 3 ? [-16, -6, 6, 16] : [-22, -11, 0, 11, 22];
      spread.forEach((deg) => {
        const rad = (deg * Math.PI) / 180;
        showcaseBullets.push({ x: sx, y: sy, vx: Math.sin(rad) * 260, vy: -Math.cos(rad) * 260 });
      });
    }
    c.save();
    c.fillStyle = shipId === "spit" ? "#38bdf8" : shipId === "valkyrie" ? "#e879f9" : "#facc15";
    for (let i = showcaseBullets.length - 1; i >= 0; i--) {
      const b = showcaseBullets[i];
      b.x += b.vx * 0.016;
      b.y += b.vy * 0.016;
      if (b.y < -12) {
        showcaseBullets.splice(i, 1);
        continue;
      }
      c.fillRect(b.x - 1.5, b.y - 6, 3, 12);
    }
    c.restore();

    // 3D 턴테이블 기체 합성
    c.drawImage(showcaseRenderer.domElement, 0, 0, w, h);
    return demoLv;
  }

  return {
    init,
    resize,
    setDeckMode,
    setQuality,
    renderGame,
    drawShipPreview,
    drawShipShowcase,
    isWebGLActive: () => webglAvailable,
  };
})();
