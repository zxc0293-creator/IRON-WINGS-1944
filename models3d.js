// models3d.js - IRON WINGS 1944 v4.0 모듈형 3D 기체 · 적기 · 다관절 변신 보스 빌더
// Three.js (r147 UMD) 기반 · 절차적 메탈 패널 텍스처 + 실시간 회전 포탑 + 부위 파괴 크레이터 + 페이즈 변신
const MODELS3D = (() => {
  const SCALE = 0.05; // 논리 20px = 1.0 3D 유닛 (360×640 → 18×32)

  // 공용 절차적 텍스처 & 재질 캐시
  const texCache = Object.create(null);
  const matCache = Object.create(null);

  function createPanelTexture(baseHex, lineHex, accentHex, stripes = false) {
    const key = `${baseHex}_${lineHex}_${accentHex}_${stripes ? 1 : 0}`;
    if (texCache[key]) return texCache[key];
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const g = c.getContext("2d");

    // 베이스 메탈 그라데이션
    const grad = g.createLinearGradient(0, 0, 128, 128);
    grad.addColorStop(0, baseHex);
    grad.addColorStop(0.5, lineHex);
    grad.addColorStop(1, baseHex);
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);

    // 패널 라인 & 리벳 디테일
    g.strokeStyle = "rgba(0,0,0,0.34)";
    g.lineWidth = 2;
    g.strokeRect(4, 4, 120, 120);
    g.beginPath();
    g.moveTo(0, 64);
    g.lineTo(128, 64);
    g.moveTo(64, 0);
    g.lineTo(64, 128);
    g.stroke();

    g.strokeStyle = "rgba(255,255,255,0.18)";
    g.lineWidth = 1;
    g.strokeRect(6, 6, 116, 116);

    // 리벳 점
    g.fillStyle = "rgba(255,255,255,0.28)";
    for (let y = 12; y < 128; y += 26) {
      for (let x = 12; x < 128; x += 26) {
        g.fillRect(x, y, 2, 2);
      }
    }

    if (accentHex) {
      g.fillStyle = accentHex;
      g.fillRect(0, 56, 128, 10);
    }

    if (stripes) {
      g.fillStyle = "#facc15";
      g.fillRect(0, 0, 128, 18);
      g.fillStyle = "#111827";
      for (let i = -16; i < 144; i += 18) {
        g.beginPath();
        g.moveTo(i, 0);
        g.lineTo(i + 9, 0);
        g.lineTo(i, 18);
        g.lineTo(i - 9, 18);
        g.closePath();
        g.fill();
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    texCache[key] = tex;
    return tex;
  }

  function makeMetalMat(color, opts = {}) {
    const tex = opts.panel
      ? createPanelTexture(opts.panel[0], opts.panel[1], opts.panel[2] || null, !!opts.stripes)
      : null;
    return new THREE.MeshStandardMaterial({
      color: tex ? 0xffffff : color,
      map: tex || null,
      metalness: opts.metalness !== undefined ? opts.metalness : 0.68,
      roughness: opts.roughness !== undefined ? opts.roughness : 0.32,
      emissive: opts.emissive !== undefined ? opts.emissive : 0x000000,
      emissiveIntensity: opts.emissiveIntensity !== undefined ? opts.emissiveIntensity : 0.0,
      flatShading: !!opts.flatShading,
    });
  }

  function makeGlowMat(color, opacity = 0.92) {
    return new THREE.MeshBasicMaterial({
      color,
      transparent: opacity < 1,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
  }

  function makeCanopyMat(color = 0x38bdf8, emissive = 0x0c4a6e) {
    return new THREE.MeshStandardMaterial({
      color,
      emissive,
      emissiveIntensity: 0.45,
      metalness: 0.92,
      roughness: 0.08,
    });
  }

  function makePropellerDisc(radius = 0.42) {
    const g = new THREE.Group();
    const bladeGeo = new THREE.BoxGeometry(radius * 2, 0.05, 0.08);
    const bladeMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.7,
      roughness: 0.3,
    });
    const b1 = new THREE.Mesh(bladeGeo, bladeMat);
    const b2 = new THREE.Mesh(bladeGeo, bladeMat);
    b2.rotation.z = Math.PI * 0.5;
    const blur = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.25, radius, 16),
      new THREE.MeshBasicMaterial({
        color: 0xe2e8f0,
        transparent: true,
        opacity: 0.26,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    blur.rotation.x = Math.PI * 0.5;
    g.add(b1, b2, blur);
    return g;
  }

  function makeThrusterCone(radius = 0.16, length = 0.65, color = 0x38bdf8) {
    const group = new THREE.Group();
    const outer = new THREE.Mesh(
      new THREE.ConeGeometry(radius, length, 8),
      makeGlowMat(color, 0.75)
    );
    outer.rotation.x = Math.PI; // -Y 방향(아래)으로 분사
    outer.position.y = -length * 0.5;
    const inner = new THREE.Mesh(
      new THREE.ConeGeometry(radius * 0.52, length * 0.72, 8),
      makeGlowMat(0xffffff, 0.95)
    );
    inner.rotation.x = Math.PI;
    inner.position.y = -length * 0.36;
    group.add(outer, inner);
    return group;
  }

  function makeShadowMesh(rx = 1.0, ry = 1.1) {
    const mesh = new THREE.Mesh(
      new THREE.CircleGeometry(1, 14),
      new THREE.MeshBasicMaterial({
        color: 0x020617,
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
      })
    );
    mesh.scale.set(rx, ry, 1);
    return mesh;
  }

  function enableShadows(group) {
    group.traverse((obj) => {
      if (obj.isMesh && obj.material && !obj.material.transparent) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
  }

  // 히트 플래시 대상 재질 목록 수집 (매 프레임 재귀 순회 방지)
  function collectFlashMaterials(group) {
    const list = [];
    group.traverse((obj) => {
      if (obj.isMesh && obj.material && obj.material.emissive) {
        // 독립 제어용으로 복제하지 않고 원래 emissive 보관
        if (!obj.material.userData._baseEmissive) {
          obj.material.userData._baseEmissive = obj.material.emissive.clone();
          obj.material.userData._baseEmissiveInt = obj.material.emissiveIntensity || 0;
        }
        list.push(obj.material);
      }
    });
    return list;
  }

  function setGroupFlash(group, active, flashColor = 0xffffff, intensity = 0.85) {
    if (!group || !group.userData) return;
    const prev = !!group.userData._flashing;
    if (prev === !!active) return;
    group.userData._flashing = !!active;
    const mats = group.userData.flashMats || [];
    for (let i = 0; i < mats.length; i++) {
      const m = mats[i];
      if (active) {
        m.emissive.setHex(flashColor);
        m.emissiveIntensity = intensity;
      } else if (m.userData._baseEmissive) {
        m.emissive.copy(m.userData._baseEmissive);
        m.emissiveIntensity = m.userData._baseEmissiveInt;
      }
    }
  }

  // ==================== 1. 플레이어 4기체 3D 모델 + 윙맨 ====================

  function getSkinPalette(shipId, skinId) {
    if (skinId === "night_ops") {
      return {
        primary: ["#1e293b", "#0f172a", "#dc2626"],
        secondary: 0x0f172a,
        accent: 0xef4444,
        canopy: 0xf43f5e,
        thruster: 0xf43f5e,
      };
    }
    if (skinId === "royal_gold") {
      return {
        primary: ["#eab308", "#a16207", "#fef08a"],
        secondary: 0x713f12,
        accent: 0xfef08a,
        canopy: 0x38bdf8,
        thruster: 0xfde047,
      };
    }
    if (shipId === "spit") {
      return {
        primary: ["#cbd5e1", "#64748b", "#0284c7"],
        secondary: 0x1e3a5f,
        accent: 0x38bdf8,
        canopy: 0x7dd3fc,
        thruster: 0x38bdf8,
      };
    }
    if (shipId === "fortress") {
      return {
        primary: ["#65a30d", "#3f6212", "#f59e0b"],
        secondary: 0x365314,
        accent: 0xf97316,
        canopy: 0xfde047,
        thruster: 0xf97316,
      };
    }
    if (shipId === "valkyrie") {
      return {
        primary: ["#e2e8f0", "#475569", "#c026d3"],
        secondary: 0x312e81,
        accent: 0xe879f9,
        canopy: 0xf0abfc,
        thruster: 0xd946ef,
      };
    }
    // falcon (default P-38 twin-boom silver & royal blue)
    return {
      primary: ["#e2e8f0", "#94a3b8", "#2563eb"],
      secondary: 0x1d4ed8,
      accent: 0xfacc15,
      canopy: 0xfbbf24,
      thruster: 0x38bdf8,
    };
  }

  function buildPlayerShip(shipId, skinId = "default") {
    const pal = getSkinPalette(shipId, skinId);
    const root = new THREE.Group();
    const bodyMat = makeMetalMat(0xffffff, { panel: pal.primary, metalness: 0.72, roughness: 0.28 });
    const darkMat = makeMetalMat(pal.secondary, { metalness: 0.65, roughness: 0.35 });
    const accentMat = makeMetalMat(pal.accent, {
      metalness: 0.5,
      roughness: 0.25,
      emissive: pal.accent,
      emissiveIntensity: 0.22,
    });
    const canopyMat = makeCanopyMat(pal.canopy, pal.secondary);
    const propellers = [];
    const thrusters = [];
    let armorShield = null;

    if (shipId === "falcon") {
      // P-38 쌍발 동체 전투기
      const centerPod = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 1.35, 10), bodyMat);
      centerPod.position.set(0, 0.25, 0.06);
      root.add(centerPod);

      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.45, 10), accentMat);
      nose.position.set(0, 1.12, 0.06);
      root.add(nose);

      const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), canopyMat);
      canopy.scale.set(0.95, 1.85, 0.75);
      canopy.position.set(0, 0.35, 0.22);
      root.add(canopy);

      // 주익
      const mainWing = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.46, 0.09), bodyMat);
      mainWing.position.set(0, 0.08, 0.0);
      root.add(mainWing);

      // 양쪽 윙 팁 스트라이프
      [-1.18, 1.18].forEach((wx) => {
        const tip = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.42, 0.11), accentMat);
        tip.position.set(wx, 0.08, 0.01);
        root.add(tip);
      });

      // 쌍발 엔진 붐 + 회전 프로펠러 + 추진 불꽃
      [-0.56, 0.56].forEach((bx) => {
        const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 1.95, 8), bodyMat);
        boom.position.set(bx, -0.08, 0.02);
        root.add(boom);

        const cowling = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.28, 8), darkMat);
        cowling.position.set(bx, 0.96, 0.02);
        root.add(cowling);

        const prop = makePropellerDisc(0.36);
        prop.position.set(bx, 1.14, 0.02);
        root.add(prop);
        propellers.push(prop);

        const vTail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 0.34), darkMat);
        vTail.position.set(bx, -0.92, 0.18);
        root.add(vTail);

        const thr = makeThrusterCone(0.11, 0.55, pal.thruster);
        thr.position.set(bx, -1.06, 0.0);
        root.add(thr);
        thrusters.push(thr);
      });

      // 수평 미익 연결 바
      const hTail = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.22, 0.07), darkMat);
      hTail.position.set(0, -0.95, 0.08);
      root.add(hTail);
    } else if (shipId === "spit") {
      // 초음속 후퇴익 전격 요격기
      const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.24, 2.2, 10), bodyMat);
      fuselage.position.set(0, 0.05, 0.04);
      root.add(fuselage);

      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.62, 10), darkMat);
      nose.position.set(0, 1.44, 0.04);
      root.add(nose);

      const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), canopyMat);
      canopy.scale.set(0.85, 2.2, 0.72);
      canopy.position.set(0, 0.45, 0.2);
      root.add(canopy);

      // 후퇴익 좌/우
      [-1, 1].forEach((side) => {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.54, 0.08), bodyMat);
        wing.position.set(side * 0.66, -0.18, 0.0);
        wing.rotation.z = side * -0.34;
        root.add(wing);

        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.1, 0.11), accentMat);
        strip.position.set(side * 0.72, -0.22, 0.02);
        strip.rotation.z = side * -0.34;
        root.add(strip);

        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.45, 0.38), darkMat);
        fin.position.set(side * 0.32, -0.82, 0.22);
        fin.rotation.y = side * 0.18;
        root.add(fin);

        const thr = makeThrusterCone(0.13, 0.75, pal.thruster);
        thr.position.set(side * 0.19, -1.08, 0.02);
        root.add(thr);
        thrusters.push(thr);
      });
    } else if (shipId === "fortress") {
      // 중장갑 화력 요새 건쉽
      const hull = new THREE.Mesh(new THREE.BoxGeometry(0.82, 1.82, 0.38), bodyMat);
      hull.position.set(0, 0.02, 0.06);
      root.add(hull);

      const canopy = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.52, 0.24), canopyMat);
      canopy.position.set(0, 0.48, 0.26);
      root.add(canopy);

      // 두꺼운 중장갑 날개 + 양쪽 중포 포드
      const wing = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.68, 0.18), bodyMat);
      wing.position.set(0, 0.05, 0.02);
      root.add(wing);

      [-0.86, 0.86].forEach((px) => {
        const pod = new THREE.Mesh(new THREE.BoxGeometry(0.44, 1.15, 0.32), darkMat);
        pod.position.set(px, 0.12, 0.04);
        root.add(pod);

        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.62, 8), accentMat);
        barrel.position.set(px, 0.82, 0.04);
        root.add(barrel);

        const prop = makePropellerDisc(0.34);
        prop.position.set(px, 0.72, 0.22);
        root.add(prop);
        propellers.push(prop);

        const thr = makeThrusterCone(0.16, 0.62, pal.thruster);
        thr.position.set(px, -0.52, 0.02);
        root.add(thr);
        thrusters.push(thr);
      });

      const tail = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.28, 0.1), darkMat);
      tail.position.set(0, -0.88, 0.12);
      root.add(tail);

      // 아머드 모드 전용 3D 전개 실드 (평소 숨김)
      armorShield = new THREE.Mesh(
        new THREE.TorusGeometry(1.55, 0.09, 8, 24),
        makeGlowMat(0xf97316, 0.88)
      );
      armorShield.visible = false;
      root.add(armorShield);
    } else {
      // valkyrie: 전진익 미래형 궤도기
      const coreHull = new THREE.Mesh(new THREE.OctahedronGeometry(0.48, 1), bodyMat);
      coreHull.scale.set(0.85, 2.2, 0.52);
      coreHull.position.set(0, 0.12, 0.05);
      root.add(coreHull);

      const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), canopyMat);
      canopy.scale.set(0.85, 1.9, 0.65);
      canopy.position.set(0, 0.44, 0.22);
      root.add(canopy);

      // 전진익
      [-1, 1].forEach((side) => {
        const fWing = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.34, 0.08), bodyMat);
        fWing.position.set(side * 0.72, 0.24, 0.02);
        fWing.rotation.z = side * 0.38;
        root.add(fWing);

        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.88, 0.12), accentMat);
        blade.position.set(side * 1.26, 0.52, 0.04);
        root.add(blade);
      });

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.56, 0.05, 8, 20),
        makeGlowMat(pal.accent, 0.85)
      );
      ring.position.set(0, -0.35, 0.04);
      root.add(ring);

      const thr = makeThrusterCone(0.2, 0.82, pal.thruster);
      thr.position.set(0, -0.95, 0.04);
      root.add(thr);
      thrusters.push(thr);
    }

    // LV.4 MAX 오라 링 (평소 숨김)
    const maxAura = new THREE.Mesh(
      new THREE.RingGeometry(1.22, 1.35, 24),
      makeGlowMat(pal.accent, 0.55)
    );
    maxAura.position.z = -0.12;
    maxAura.visible = false;
    root.add(maxAura);

    enableShadows(root);
    root.userData = {
      shipId,
      skinId,
      propellers,
      thrusters,
      armorShield,
      maxAura,
      flashMats: collectFlashMaterials(root),
    };
    return root;
  }

  function buildWingman(shipId) {
    const pal = getSkinPalette(shipId, "default");
    const g = new THREE.Group();
    const mat = makeMetalMat(0xffffff, { panel: pal.primary, metalness: 0.75, roughness: 0.25 });
    const glow = makeGlowMat(pal.accent, 0.9);
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.62, 6), mat);
    const wings = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.2, 0.06), mat);
    wings.position.y = -0.06;
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), glow);
    core.position.set(0, 0.02, 0.14);
    const thr = makeThrusterCone(0.08, 0.34, pal.thruster);
    thr.position.y = -0.32;
    g.add(body, wings, core, thr);
    enableShadows(g);
    g.userData = { thrusters: [thr] };
    return g;
  }

  // ==================== 2. 적기 3D 모델 (공중 / 중형 / 지상·해상 포탑) ====================

  function buildEnemyModel(enemyId, layer = "air") {
    const root = new THREE.Group();
    const propellers = [];
    const thrusters = [];
    const turrets = [];

    // 색상/실루엣 분류
    const isOrbital = enemyId === "orbital_drone" || enemyId === "eclipse_guard" || enemyId === "heavy_gunship";
    const isAce = enemyId === "crimson_ace" || enemyId === "desert_ace" || enemyId === "ace_interceptor";
    const isShip =
      enemyId === "gunboat" ||
      enemyId === "destroyer" ||
      enemyId === "ice_corvette" ||
      enemyId === "sub_carrier" ||
      enemyId === "frost_cruiser";
    const isTank = enemyId === "turret" || enemyId === "aa_tank" || enemyId === "rail_turret" || enemyId === "armored_vanguard";
    const isStructure = enemyId === "oil_tank" || enemyId === "supply_bunker" || enemyId === "sea_mine";
    const isBomber = enemyId === "bomber" || enemyId === "transport" || enemyId === "sky_cruiser" || enemyId === "night_bomber";

    if (isShip) {
      // 해상 함정 (각 함급별 크기·포탑 개수 차별화)
      const scaleLen =
        enemyId === "sub_carrier" || enemyId === "frost_cruiser"
          ? 2.85
          : enemyId === "destroyer"
          ? 2.2
          : 1.45;
      const scaleW =
        enemyId === "sub_carrier" || enemyId === "frost_cruiser"
          ? 1.15
          : enemyId === "destroyer"
          ? 0.72
          : 0.56;
      const hullColor =
        enemyId === "frost_cruiser" || enemyId === "ice_corvette"
          ? ["#94a3b8", "#475569", "#38bdf8"]
          : ["#64748b", "#334155", "#f59e0b"];
      const hullMat = makeMetalMat(0xffffff, { panel: hullColor, stripes: true, metalness: 0.65, roughness: 0.38 });
      const deckMat = makeMetalMat(0x334155, { metalness: 0.55, roughness: 0.48 });
      const gunMat = makeMetalMat(0x1e293b, { metalness: 0.8, roughness: 0.25 });

      // 선체 + 뾰족한 선수
      const hull = new THREE.Mesh(new THREE.BoxGeometry(scaleW, scaleLen, 0.36), hullMat);
      root.add(hull);
      const bow = new THREE.Mesh(new THREE.ConeGeometry(scaleW * 0.52, scaleLen * 0.32, 4), hullMat);
      bow.rotation.z = Math.PI; // -Y 방향이 앞(플레이어 쪽)
      bow.rotation.y = Math.PI * 0.25;
      bow.position.y = -scaleLen * 0.62;
      root.add(bow);

      // 함교
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(scaleW * 0.58, scaleLen * 0.28, 0.42), deckMat);
      bridge.position.set(0, scaleLen * 0.12, 0.34);
      root.add(bridge);

      // 독립 회전 포탑 (함급에 따라 1~2문)
      const turretYs = scaleLen > 2.0 ? [-scaleLen * 0.28, scaleLen * 0.36] : [-scaleLen * 0.12];
      turretYs.forEach((ty) => {
        const tGroup = new THREE.Group();
        tGroup.position.set(0, ty, 0.34);
        const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.2, 8), deckMat);
        housing.rotation.x = Math.PI * 0.5;
        tGroup.add(housing);
        [-0.08, 0.08].forEach((bx) => {
          const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.52, 6), gunMat);
          barrel.position.set(bx, -0.28, 0.04);
          tGroup.add(barrel);
        });
        root.add(tGroup);
        turrets.push(tGroup);
      });

      // 해상 물보라(Wake)
      const wake = new THREE.Mesh(
        new THREE.PlaneGeometry(scaleW * 1.45, scaleLen * 0.9),
        new THREE.MeshBasicMaterial({
          color: 0xe0f2fe,
          transparent: true,
          opacity: 0.26,
          depthWrite: false,
        })
      );
      wake.position.set(0, scaleLen * 0.58, -0.16);
      root.add(wake);
    } else if (isTank) {
      // 지상 전차 / 대공포탑 / 장갑차
      const isBig = enemyId === "armored_vanguard";
      const s = isBig ? 1.55 : 1.0;
      const bodyMat = makeMetalMat(0xffffff, {
        panel: isBig ? ["#b45309", "#78350f", "#facc15"] : ["#57534e", "#292524", "#f97316"],
        stripes: isBig,
      });
      const treadMat = makeMetalMat(0x1c1917, { metalness: 0.4, roughness: 0.7 });

      const base = new THREE.Mesh(new THREE.BoxGeometry(0.86 * s, 1.05 * s, 0.32 * s), bodyMat);
      root.add(base);
      [-0.46 * s, 0.46 * s].forEach((tx) => {
        const tread = new THREE.Mesh(new THREE.BoxGeometry(0.18 * s, 1.15 * s, 0.26 * s), treadMat);
        tread.position.set(tx, 0, -0.04);
        root.add(tread);
      });

      // 회전 포탑
      const tGroup = new THREE.Group();
      tGroup.position.set(0, 0, 0.26 * s);
      const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.28 * s, 0.34 * s, 0.24 * s, 8), bodyMat);
      dome.rotation.x = Math.PI * 0.5;
      tGroup.add(dome);
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055 * s, 0.065 * s, 0.68 * s, 6),
        makeMetalMat(0x0f172a, { metalness: 0.85, roughness: 0.2 })
      );
      barrel.position.set(0, -0.38 * s, 0.04);
      tGroup.add(barrel);
      root.add(tGroup);
      turrets.push(tGroup);
    } else if (isStructure) {
      if (enemyId === "sea_mine") {
        const mat = makeMetalMat(0x334155, { metalness: 0.8, roughness: 0.25 });
        const sphere = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 0), mat);
        const core = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), makeGlowMat(0xef4444, 0.95));
        core.position.z = 0.32;
        root.add(sphere, core);
      } else {
        const mat = makeMetalMat(0xffffff, {
          panel: enemyId === "oil_tank" ? ["#dc2626", "#7f1d1d", "#facc15"] : ["#64748b", "#334155", "#22c55e"],
          stripes: true,
        });
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.58, 0.48, 12), mat);
        cyl.rotation.x = Math.PI * 0.5;
        root.add(cyl);
      }
    } else if (isBomber || enemyId === "heavy_gunship" || enemyId === "eclipse_guard") {
      // 대형 폭격기 / 중무장 건쉽 / 궤도 가드
      const s = enemyId === "sky_cruiser" || enemyId === "eclipse_guard" ? 1.45 : 1.15;
      const panel = isOrbital
        ? ["#334155", "#0f172a", "#a855f7"]
        : enemyId === "night_bomber"
        ? ["#1e293b", "#0f172a", "#38bdf8"]
        : ["#4d7c0f", "#365314", "#facc15"];
      const bodyMat = makeMetalMat(0xffffff, { panel, stripes: !isOrbital });
      const darkMat = makeMetalMat(0x1e293b, { metalness: 0.75, roughness: 0.3 });

      const fuse = new THREE.Mesh(new THREE.BoxGeometry(0.62 * s, 1.85 * s, 0.36 * s), bodyMat);
      root.add(fuse);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(2.65 * s, 0.62 * s, 0.14 * s), bodyMat);
      wing.position.set(0, -0.05, 0.04);
      root.add(wing);

      [-0.78 * s, 0.78 * s].forEach((ex) => {
        const nac = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * s, 0.18 * s, 0.85 * s, 8), darkMat);
        nac.position.set(ex, -0.18 * s, 0.04);
        root.add(nac);
        if (!isOrbital) {
          const prop = makePropellerDisc(0.32 * s);
          prop.position.set(ex, -0.66 * s, 0.04);
          root.add(prop);
          propellers.push(prop);
        } else {
          const orb = new THREE.Mesh(new THREE.SphereGeometry(0.18 * s, 8, 8), makeGlowMat(0xc084fc, 0.9));
          orb.position.set(ex, 0.0, 0.22 * s);
          root.add(orb);
        }
      });

      // 상부 회전 포탑
      const tGroup = new THREE.Group();
      tGroup.position.set(0, 0.15 * s, 0.26 * s);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.22 * s, 8, 8), darkMat);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.045 * s, 0.045 * s, 0.52 * s, 6), darkMat);
      barrel.position.set(0, -0.3 * s, 0.04);
      tGroup.add(dome, barrel);
      root.add(tGroup);
      turrets.push(tGroup);
    } else {
      // 일반 공중 전투기 / 에이스기 / 궤도 드론 (아래 방향 -Y가 기수)
      const panel = isOrbital
        ? ["#312e81", "#1e1b4b", "#c084fc"]
        : isAce
        ? ["#dc2626", "#7f1d1d", "#facc15"]
        : enemyId === "interceptor"
        ? ["#475569", "#1e293b", "#f97316"]
        : ["#52525b", "#27272a", "#ef4444"];
      const bodyMat = makeMetalMat(0xffffff, { panel, metalness: 0.72, roughness: 0.3 });
      const darkMat = makeMetalMat(0x18181b, { metalness: 0.8, roughness: 0.25 });

      const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.1, 1.35, 8), bodyMat);
      root.add(fuse);

      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.38, 8), darkMat);
      nose.rotation.z = Math.PI;
      nose.position.set(0, -0.82, 0);
      root.add(nose);

      const wing = new THREE.Mesh(new THREE.BoxGeometry(isAce ? 1.85 : 1.52, 0.36, 0.08), bodyMat);
      wing.position.set(0, -0.05, 0.02);
      root.add(wing);

      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.18, 0.06), darkMat);
      tail.position.set(0, 0.58, 0.06);
      root.add(tail);

      const canopy = new THREE.Mesh(
        new THREE.SphereGeometry(0.13, 8, 6),
        makeCanopyMat(isOrbital ? 0xe879f9 : 0xfbbf24, 0x451a03)
      );
      canopy.scale.set(0.9, 1.6, 0.7);
      canopy.position.set(0, -0.1, 0.16);
      root.add(canopy);

      if (!isOrbital) {
        const prop = makePropellerDisc(0.28);
        prop.position.set(0, -1.02, 0);
        root.add(prop);
        propellers.push(prop);
      } else {
        const glow = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.3, 12), makeGlowMat(0xc084fc, 0.9));
        glow.position.z = 0.16;
        root.add(glow);
      }
    }

    enableShadows(root);
    root.userData = {
      enemyId,
      layer,
      propellers,
      thrusters,
      turrets,
      flashMats: collectFlashMaterials(root),
    };
    return root;
  }

  // ==================== 3. 5종 다관절 3D 보스 (부위 파괴 + 페이즈 변신) ====================

  function buildDestructibleTurret(style = "cannon") {
    const g = new THREE.Group();
    const armorMat = makeMetalMat(0xffffff, {
      panel: style === "silo" ? ["#475569", "#1e293b", "#38bdf8"] : ["#64748b", "#334155", "#f59e0b"],
      stripes: true,
    });
    const gunMat = makeMetalMat(0x0f172a, { metalness: 0.88, roughness: 0.2 });

    const base = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.35, 0.72), armorMat);
    g.add(base);

    const turretPivot = new THREE.Group();
    turretPivot.position.set(0, 0, 0.45);
    const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.54, 0.36, 10), armorMat);
    dome.rotation.x = Math.PI * 0.5;
    turretPivot.add(dome);

    [-0.16, 0.16].forEach((bx) => {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 1.15, 8), gunMat);
      barrel.position.set(bx, -0.62, 0.06);
      turretPivot.add(barrel);
    });

    const coreLight = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 8, 8),
      makeGlowMat(style === "silo" ? 0x38bdf8 : 0xf97316, 0.9)
    );
    coreLight.position.set(0, 0, 0.24);
    turretPivot.add(coreLight);

    g.add(turretPivot);
    g.userData = { turretPivot };
    return g;
  }

  function buildSmokingCrater() {
    const g = new THREE.Group();
    const scorch = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.72, 0.22, 10),
      makeMetalMat(0x18181b, { metalness: 0.3, roughness: 0.9 })
    );
    scorch.rotation.x = Math.PI * 0.5;
    const ember = new THREE.Mesh(new THREE.CircleGeometry(0.38, 10), makeGlowMat(0xf97316, 0.85));
    ember.position.z = 0.13;
    g.add(scorch, ember);
    g.visible = false;
    return g;
  }

  function buildBossModel(bossDef) {
    const id = bossDef.id;
    const root = new THREE.Group();
    const partsMap = Object.create(null);
    const cratersMap = Object.create(null);
    const turrets = [];
    const thrusters = [];

    // 보스별 컬러 테마
    const palettes = {
      iron_dreadnought: { hull: ["#64748b", "#334155", "#facc15"], dark: 0x1e293b, core: 0xef4444 },
      armored_train: { hull: ["#78350f", "#451a03", "#f59e0b"], dark: 0x1c1917, core: 0xf97316 },
      sky_citadel: { hull: ["#7c2d12", "#431407", "#fbbf24"], dark: 0x292524, core: 0xfacc15 },
      leviathan_sub: { hull: ["#334155", "#0f172a", "#38bdf8"], dark: 0x0f172a, core: 0x38bdf8 },
      eclipse_emperor: { hull: ["#312e81", "#0f172a", "#d946ef"], dark: 0x09090b, core: 0xe879f9 },
    };
    const pal = palettes[id] || palettes.iron_dreadnought;
    const hullMat = makeMetalMat(0xffffff, { panel: pal.hull, stripes: true, metalness: 0.72, roughness: 0.3 });
    const darkMat = makeMetalMat(pal.dark, { metalness: 0.8, roughness: 0.28 });

    // 중앙 본체 프레임
    const w3d = Math.max(8.5, bossDef.width * SCALE);
    const h3d = Math.max(4.4, bossDef.height * SCALE);

    const mainHull = new THREE.Mesh(new THREE.BoxGeometry(w3d * 0.62, h3d * 0.92, 1.15), hullMat);
    root.add(mainHull);

    // 전방 선수 장갑 (플레이어 방향 -Y)
    const prow = new THREE.Mesh(new THREE.CylinderGeometry(w3d * 0.22, w3d * 0.32, h3d * 0.48, 6), hullMat);
    prow.position.set(0, -h3d * 0.52, -0.05);
    root.add(prow);

    // 좌/우 대형 윙 또는 쌍동선 선체 (2페이즈 변신 시 바깥으로 전개)
    const leftWing = new THREE.Group();
    const rightWing = new THREE.Group();
    const wingGeo = new THREE.BoxGeometry(w3d * 0.34, h3d * 0.78, 0.78);
    const lwMesh = new THREE.Mesh(wingGeo, hullMat);
    const rwMesh = new THREE.Mesh(wingGeo, hullMat);
    leftWing.add(lwMesh);
    rightWing.add(rwMesh);
    leftWing.position.set(-w3d * 0.34, 0.1, -0.1);
    rightWing.position.set(w3d * 0.34, 0.1, -0.1);
    root.add(leftWing, rightWing);

    // 2페이즈 개폐형 중앙 장갑 해치 도어 (좌/우로 슬라이드 오픈!)
    const leftDoor = new THREE.Mesh(new THREE.BoxGeometry(1.35, 2.1, 0.32), darkMat);
    const rightDoor = new THREE.Mesh(new THREE.BoxGeometry(1.35, 2.1, 0.32), darkMat);
    leftDoor.position.set(-0.68, -0.1, 0.68);
    rightDoor.position.set(0.68, -0.1, 0.68);
    root.add(leftDoor, rightDoor);

    // 2페이즈 노출 중앙 메카 코어 (회전 링 + 발광 구체)
    const coreGroup = new THREE.Group();
    coreGroup.position.set(0, -0.1, 0.25);
    const coreOrb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.75, 1), makeGlowMat(pal.core, 0.95));
    const coreRing1 = new THREE.Mesh(
      new THREE.TorusGeometry(1.05, 0.08, 8, 24),
      makeMetalMat(0xfacc15, { emissive: pal.core, emissiveIntensity: 0.6 })
    );
    const coreRing2 = new THREE.Mesh(
      new THREE.TorusGeometry(1.28, 0.05, 8, 24),
      makeGlowMat(0xffffff, 0.75)
    );
    coreGroup.add(coreOrb, coreRing1, coreRing2);
    root.add(coreGroup);

    // 보스 후방 거대 추진기 불꽃 2~4기
    [-w3d * 0.24, w3d * 0.24].forEach((tx) => {
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.48, 0.55, 10), darkMat);
      nozzle.position.set(tx, h3d * 0.55, -0.1);
      root.add(nozzle);
      const thr = makeThrusterCone(0.36, 1.35, pal.core);
      thr.rotation.z = Math.PI; // +Y 방향(위쪽)으로 분사
      thr.position.set(tx, h3d * 0.75, -0.1);
      root.add(thr);
      thrusters.push(thr);
    });

    // 파괴 가능한 부위 파츠 매핑 (data.js bossDef.parts와 1:1 좌표 일치!)
    const partDefs = bossDef.parts || [];
    for (let i = 0; i < partDefs.length; i++) {
      const pd = partDefs[i];
      const px = pd.offsetX * SCALE;
      const py = -pd.offsetY * SCALE; // 2D +Y(아래) → 3D -Y
      const turretStyle = id === "leviathan_sub" ? "silo" : "cannon";
      const partMesh = buildDestructibleTurret(turretStyle);
      partMesh.position.set(px, py, 0.52);
      root.add(partMesh);
      partsMap[pd.id] = partMesh;
      if (partMesh.userData.turretPivot) {
        turrets.push({ pivot: partMesh.userData.turretPivot, partId: pd.id });
      }

      const crater = buildSmokingCrater();
      crater.position.set(px, py, 0.48);
      root.add(crater);
      cratersMap[pd.id] = crater;
    }

    enableShadows(root);
    root.userData = {
      bossId: id,
      w3d,
      h3d,
      leftWing,
      rightWing,
      leftDoor,
      rightDoor,
      coreGroup,
      coreRing1,
      coreRing2,
      partsMap,
      cratersMap,
      turrets,
      thrusters,
      flashMats: collectFlashMaterials(root),
    };
    return root;
  }

  // ==================== 4. 3D 아이템 (P / B / 금괴 / 1UP) ====================

  function buildItemModel(type) {
    const g = new THREE.Group();
    if (type === "medal" || type === "hidden_medal") {
      const goldMat = makeMetalMat(type === "hidden_medal" ? 0x22c55e : 0xfacc15, {
        metalness: 0.9,
        roughness: 0.15,
        emissive: type === "hidden_medal" ? 0x16a34a : 0xca8a04,
        emissiveIntensity: 0.45,
      });
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.36, 0.24), goldMat);
      g.add(bar);
    } else if (type === "power" || type === "bomb") {
      const col = type === "power" ? 0xef4444 : 0x22c55e;
      const mat = makeMetalMat(col, {
        metalness: 0.65,
        roughness: 0.22,
        emissive: col,
        emissiveIntensity: 0.55,
      });
      const octa = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), mat);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.05, 6, 16), makeGlowMat(0xfef08a, 0.85));
      g.add(octa, ring);
    } else {
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), makeGlowMat(0xfef08a, 0.95));
      g.add(star);
    }
    return g;
  }

  return {
    SCALE,
    buildPlayerShip,
    buildWingman,
    buildEnemyModel,
    buildBossModel,
    buildItemModel,
    makeShadowMesh,
    makeGlowMat,
    makeMetalMat,
    setGroupFlash,
  };
})();
