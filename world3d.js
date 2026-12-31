// world3d.js - IRON WINGS 1944 v4.0 5스테이지 3D 입체 패럴랙스 월드 · 다층 구름 · 실시간 조명
const WORLD3D = (() => {
  const WORLD_W = 46;
  const WORLD_H = 72;
  const GROUND_Z = -6.0;

  let sceneRef = null;
  let worldGroup = null;
  let envGroup = null;
  let cloudGroup = null;
  let currentKind = null;

  // 조명 참조
  let hemiLight = null;
  let dirLight = null;
  let rimLight = null;
  let warnLight = null;

  // 스크롤 대상
  let groundMesh = null;
  let groundTex = null;
  let propPool = [];
  let cloudPool = [];
  let highQuality = true;

  function makeProceduralGroundTex(kind) {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const g = c.getContext("2d");

    if (kind === "desert") {
      g.fillStyle = "#92400e";
      g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 120; i++) {
        g.fillStyle = i % 2 === 0 ? "rgba(180,83,9,0.35)" : "rgba(69,26,3,0.28)";
        g.fillRect(Math.random() * 256, Math.random() * 256, 18 + Math.random() * 44, 6 + Math.random() * 16);
      }
      // 중앙 철도 레일
      g.fillStyle = "#451a03";
      g.fillRect(112, 0, 32, 256);
      g.fillStyle = "#78716c";
      for (let y = 0; y < 256; y += 16) {
        g.fillRect(114, y, 28, 4);
      }
      g.fillStyle = "#cbd5e1";
      g.fillRect(118, 0, 4, 256);
      g.fillRect(134, 0, 4, 256);
    } else if (kind === "sunset") {
      const grad = g.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0, "#7c2d12");
      grad.addColorStop(0.5, "#9a3412");
      grad.addColorStop(1, "#7c2d12");
      g.fillStyle = grad;
      g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 45; i++) {
        g.fillStyle = "rgba(251, 146, 60, 0.22)";
        g.beginPath();
        g.ellipse(Math.random() * 256, Math.random() * 256, 36 + Math.random() * 40, 14 + Math.random() * 22, 0, 0, Math.PI * 2);
        g.fill();
      }
    } else if (kind === "arctic") {
      g.fillStyle = "#082f49";
      g.fillRect(0, 0, 256, 256);
      g.strokeStyle = "rgba(186, 230, 253, 0.16)";
      g.lineWidth = 2;
      for (let y = 8; y < 256; y += 18) {
        g.beginPath();
        g.moveTo(0, y);
        for (let x = 0; x <= 256; x += 32) {
          g.lineTo(x, y + Math.sin(x * 0.08 + y) * 3);
        }
        g.stroke();
      }
    } else if (kind === "orbital") {
      g.fillStyle = "#030712";
      g.fillRect(0, 0, 256, 256);
      const neb = g.createRadialGradient(128, 128, 8, 128, 128, 120);
      neb.addColorStop(0, "rgba(126, 34, 206, 0.25)");
      neb.addColorStop(1, "rgba(3, 7, 18, 0)");
      g.fillStyle = neb;
      g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 90; i++) {
        g.fillStyle = i % 5 === 0 ? "#a5f3fc" : "#ffffff";
        const s = i % 7 === 0 ? 2.5 : 1.3;
        g.fillRect(Math.random() * 256, Math.random() * 256, s, s);
      }
    } else {
      // sea (산호초 해협 깊은 바다 + 파도 결)
      g.fillStyle = "#0c4a6e";
      g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 55; i++) {
        g.fillStyle = i % 2 === 0 ? "rgba(14, 116, 144, 0.42)" : "rgba(7, 89, 133, 0.45)";
        g.beginPath();
        g.ellipse(Math.random() * 256, Math.random() * 256, 28 + Math.random() * 44, 8 + Math.random() * 14, 0, 0, Math.PI * 2);
        g.fill();
      }
      g.strokeStyle = "rgba(186, 230, 253, 0.24)";
      g.lineWidth = 2;
      for (let y = 10; y < 256; y += 20) {
        g.beginPath();
        g.moveTo(0, y);
        for (let x = 0; x <= 256; x += 24) {
          g.lineTo(x, y + Math.sin(x * 0.1 + y * 0.3) * 3.5);
        }
        g.stroke();
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(kind === "desert" ? 1 : 2.5, 4);
    return tex;
  }

  function makeCloudTexture() {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const g = c.getContext("2d");
    const rad = g.createRadialGradient(64, 64, 10, 64, 64, 60);
    rad.addColorStop(0, "rgba(255,255,255,0.68)");
    rad.addColorStop(0.55, "rgba(226,232,240,0.28)");
    rad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = rad;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  let sharedCloudTex = null;

  function init(scene) {
    sceneRef = scene;
    worldGroup = new THREE.Group();
    envGroup = new THREE.Group();
    cloudGroup = new THREE.Group();
    worldGroup.add(envGroup, cloudGroup);
    scene.add(worldGroup);

    // 기본 3점 아케이드 조명
    hemiLight = new THREE.HemisphereLight(0xbae6fd, 0x0f172a, 0.95);
    scene.add(hemiLight);

    dirLight = new THREE.DirectionalLight(0xfffbeb, 1.35);
    dirLight.position.set(14, 16, 22);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 1024;
    dirLight.shadow.mapSize.height = 1024;
    dirLight.shadow.camera.near = 2;
    dirLight.shadow.camera.far = 60;
    dirLight.shadow.camera.left = -16;
    dirLight.shadow.camera.right = 16;
    dirLight.shadow.camera.top = 22;
    dirLight.shadow.camera.bottom = -22;
    scene.add(dirLight);

    rimLight = new THREE.DirectionalLight(0x38bdf8, 0.55);
    rimLight.position.set(-14, -10, 10);
    scene.add(rimLight);

    warnLight = new THREE.PointLight(0xef4444, 0, 45);
    warnLight.position.set(0, 8, 8);
    scene.add(warnLight);

    sharedCloudTex = makeCloudTexture();
    setStageTheme("sea");
  }

  function clearGroup(grp) {
    while (grp.children.length > 0) {
      const ch = grp.children[0];
      grp.remove(ch);
    }
  }

  function buildIslandProp() {
    const g = new THREE.Group();
    const sand = new THREE.Mesh(
      new THREE.CylinderGeometry(2.4, 3.2, 0.55, 7),
      new THREE.MeshStandardMaterial({ color: 0xd6b272, roughness: 0.9, metalness: 0.05 })
    );
    sand.rotation.x = Math.PI * 0.5;
    sand.receiveShadow = true;
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.65, 0),
      new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.85, flatShading: true })
    );
    rock.scale.set(1.1, 1.0, 0.65);
    rock.position.set(0.2, 0.1, 0.65);
    rock.castShadow = true;
    rock.receiveShadow = true;
    const tree = new THREE.Mesh(
      new THREE.ConeGeometry(0.95, 1.2, 6),
      new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.8, flatShading: true })
    );
    tree.rotation.x = Math.PI * 0.5;
    tree.position.set(-0.6, -0.3, 0.9);
    const foam = new THREE.Mesh(
      new THREE.RingGeometry(3.1, 3.55, 14),
      new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.35, depthWrite: false })
    );
    foam.position.z = -0.1;
    g.add(sand, rock, tree, foam);
    return g;
  }

  function buildMesaProp() {
    const g = new THREE.Group();
    const mesa = new THREE.Mesh(
      new THREE.CylinderGeometry(1.8, 3.2, 2.2, 6),
      new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.88, flatShading: true })
    );
    mesa.rotation.x = Math.PI * 0.5;
    mesa.castShadow = true;
    mesa.receiveShadow = true;
    g.add(mesa);
    return g;
  }

  function buildIcebergProp() {
    const g = new THREE.Group();
    const ice = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.9, 0),
      new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        emissive: 0x0284c7,
        emissiveIntensity: 0.18,
        roughness: 0.3,
        metalness: 0.2,
        flatShading: true,
      })
    );
    ice.scale.set(1.2, 1.4, 0.65);
    ice.castShadow = true;
    ice.receiveShadow = true;
    g.add(ice);
    return g;
  }

  function buildOrbitalGirderProp() {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.82, roughness: 0.28 });
    const bar = new THREE.Mesh(new THREE.BoxGeometry(16, 0.8, 0.8), mat);
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xc084fc })
    );
    beacon.position.set(0, 0, 0.5);
    g.add(bar, beacon);
    return g;
  }

  function setStageTheme(kind) {
    if (!sceneRef || currentKind === kind) return;
    currentKind = kind || "sea";
    clearGroup(envGroup);
    clearGroup(cloudGroup);
    propPool = [];
    cloudPool = [];

    const presets = {
      sea: { bg: 0x082f49, fog: 0x0c4a6e, fogD: 0.014, sky: 0xbae6fd, ground: 0x0c4a6e, dir: 0xfffbeb, dirI: 1.4, rim: 0x38bdf8, cloud: 0xffffff },
      desert: { bg: 0x451a03, fog: 0x78350f, fogD: 0.016, sky: 0xfde68a, ground: 0x78350f, dir: 0xffedd5, dirI: 1.5, rim: 0xf97316, cloud: 0xfed7aa },
      sunset: { bg: 0x431407, fog: 0x7c2d12, fogD: 0.017, sky: 0xfdba74, ground: 0x431407, dir: 0xfb923c, dirI: 1.55, rim: 0xf43f5e, cloud: 0xfdba74 },
      arctic: { bg: 0x020617, fog: 0x082f49, fogD: 0.016, sky: 0x7dd3fc, ground: 0x020617, dir: 0xbae6fd, dirI: 1.25, rim: 0x22d3ee, cloud: 0xbae6fd },
      orbital: { bg: 0x02030a, fog: 0x0f0728, fogD: 0.012, sky: 0xd8b4fe, ground: 0x020617, dir: 0xe9d5ff, dirI: 1.35, rim: 0xc084fc, cloud: 0xa855f7 },
    };
    const p = presets[currentKind] || presets.sea;

    sceneRef.background = new THREE.Color(p.bg);
    sceneRef.fog = new THREE.FogExp2(p.fog, p.fogD);
    hemiLight.color.setHex(p.sky);
    hemiLight.groundColor.setHex(p.ground);
    dirLight.color.setHex(p.dir);
    dirLight.intensity = p.dirI;
    rimLight.color.setHex(p.rim);

    // 1) 바닥 지형/바다 평면
    groundTex = makeProceduralGroundTex(currentKind);
    const groundMat = new THREE.MeshStandardMaterial({
      map: groundTex,
      roughness: currentKind === "sea" || currentKind === "arctic" ? 0.35 : 0.85,
      metalness: currentKind === "sea" || currentKind === "arctic" ? 0.38 : 0.1,
    });
    groundMesh = new THREE.Mesh(new THREE.PlaneGeometry(WORLD_W, WORLD_H), groundMat);
    groundMesh.position.set(0, 0, GROUND_Z);
    groundMesh.receiveShadow = true;
    envGroup.add(groundMesh);

    // 2) 3D 지형 오브젝트 (섬 / 협곡 / 빙산 / 궤도 구조물)
    const propCount = highQuality ? 10 : 6;
    for (let i = 0; i < propCount; i++) {
      let mesh;
      if (currentKind === "desert") mesh = buildMesaProp();
      else if (currentKind === "arctic") mesh = buildIcebergProp();
      else if (currentKind === "orbital") mesh = buildOrbitalGirderProp();
      else mesh = buildIslandProp();

      const side = i % 2 === 0 ? -1 : 1;
      const xPos = currentKind === "orbital" ? 0 : side * (6.2 + Math.random() * 7.5);
      const yPos = -WORLD_H * 0.5 + (i / propCount) * WORLD_H + Math.random() * 4;
      const zPos = currentKind === "orbital" ? GROUND_Z + 1.2 : GROUND_Z + 0.3;
      const sc = currentKind === "orbital" ? 1 : 0.75 + Math.random() * 0.75;
      mesh.position.set(xPos, yPos, zPos);
      mesh.scale.setScalar(sc);
      if (currentKind !== "orbital") mesh.rotation.z = Math.random() * Math.PI * 2;
      if (currentKind === "sunset") mesh.visible = false;
      envGroup.add(mesh);
      propPool.push({ mesh, speedMult: currentKind === "orbital" ? 1.45 : 1.0 });
    }

    // 3) 다층 3D 구름 패럴랙스 (전투 평면 아래 Z = -3.6 ~ -1.8)
    const cloudCount = currentKind === "orbital" ? 4 : highQuality ? 16 : 8;
    for (let i = 0; i < cloudCount; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: sharedCloudTex,
        color: p.cloud,
        transparent: true,
        opacity: currentKind === "sunset" ? 0.52 : currentKind === "orbital" ? 0.16 : 0.34,
        depthWrite: false,
      });
      const size = currentKind === "sunset" ? 9 + Math.random() * 8 : 5.5 + Math.random() * 6.5;
      const cMesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
      cMesh.position.set(
        (Math.random() - 0.5) * 28,
        (Math.random() - 0.5) * WORLD_H,
        -3.6 + Math.random() * 1.8
      );
      cloudGroup.add(cMesh);
      cloudPool.push({ mesh: cMesh, speedMult: 1.55 + Math.random() * 0.65 });
    }
  }

  function setQuality(isHigh) {
    highQuality = !!isHigh;
    if (dirLight) dirLight.castShadow = highQuality;
  }

  function update(scrollY, stageDef, timeSec, dt, bossWarningTimer = 0) {
    const kind = (stageDef && stageDef.theme && stageDef.theme.kind) || "sea";
    if (kind !== currentKind) {
      setStageTheme(kind);
    }

    const step = Math.max(0, dt || 0.016) * 2.8;

    if (groundTex) {
      groundTex.offset.y = (scrollY * 0.0022) % 1;
    }

    for (let i = 0; i < propPool.length; i++) {
      const p = propPool[i];
      p.mesh.position.y -= step * p.speedMult;
      if (p.mesh.position.y < -WORLD_H * 0.52) {
        p.mesh.position.y += WORLD_H;
      }
    }

    for (let i = 0; i < cloudPool.length; i++) {
      const c = cloudPool[i];
      c.mesh.position.y -= step * c.speedMult;
      if (c.mesh.position.y < -WORLD_H * 0.52) {
        c.mesh.position.y += WORLD_H;
        c.mesh.position.x = (Math.random() - 0.5) * 28;
      }
    }

    if (warnLight) {
      if (bossWarningTimer > 0) {
        warnLight.intensity = 2.8 * (0.5 + 0.5 * Math.sin(timeSec * 16));
      } else {
        warnLight.intensity = 0;
      }
    }
  }

  return {
    GROUND_Z,
    init,
    setStageTheme,
    setQuality,
    update,
  };
})();
