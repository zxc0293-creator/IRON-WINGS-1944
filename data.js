// data.js - IRON WINGS 1944 전역 밸런스, 스테이지, 도트 스프라이트 데이터
const GAME_DATA = {
  // 1. 기본 게임 규칙 및 아케이드 파라미터
  CONFIG: {
    width: 360,
    height: 640,
    scrollSpeed: 54,          // 바다·섬·지상 적 공통 스크롤 속도 (px/s)
    playerDragGain: 1.15,     // 모바일 상대 드래그 감도
    slowMoveRatio: 0.48,      // PC Shift 정밀 저속 이동 배율
    invulnDuration: 2.0,      // 피격 후 무적 시간 (초)
    bombInvulnDuration: 2.4,  // 폭탄 사용 시 무적 시간 (초)
    chargeMax: 100,           // 차지 샷 게이지 최대치
    chargePerHit: 2.2,        // 일반 사격 적중당 게이지 충전량
    chargePerKill: 4.5,       // 적 격파 보너스 충전량
    maxPowerLevel: 4,         // 주무기 최대 레벨 (LV.1 ~ LV.4 MAX)
    powerOverflowScore: 2000, // MAX 상태에서 P 아이템 획득 시 보너스 점수
    powerBounceLimit: 5,      // P/B 아이템이 화면 벽에 튕기는 횟수
    // 금괴(메달) 반짝임 타이밍 점수 구간 (1.2초 주기)
    medalCycle: 1.2,
    medalTiers: [
      { maxPhase: 0.22, score: 2000, label: "MAX +2000" }, // 가장 밝게 빛나는 순간
      { maxPhase: 0.50, score: 1000, label: "GOOD +1000" },
      { maxPhase: 1.00, score: 400,  label: "+400" },
    ],
    // 2회차 이상(다음 작전) 난이도 배율
    loopScaling: {
      hpPerLoop: 0.35,
      bulletSpeedPerLoop: 0.12,
      scorePerLoop: 0.5,
    },
    // 파티클 / 폭발 상한선 (모바일 60FPS 유지)
    maxParticles: 150,
    maxExplosions: 30,
    // 그레이즈(스치기 회피), 탄 소거 별, 1UP EXTEND 규칙
    grazeRadius: 22,
    grazeCharge: 3.5,
    grazeScore: 150,
    cancelStarScore: 250,
    extendScores: [50000, 150000, 300000],
    maxLivesCap: 6,
  },

  // 1-2. 난이도 프리셋 (NORMAL / ACE)
  DIFFICULTIES: {
    normal: {
      id: "normal",
      label: "NORMAL",
      hpMult: 1.0,
      bulletSpeedMult: 1.0,
      cooldownMult: 1.0,
      scoreMult: 1.0,
    },
    ace: {
      id: "ace",
      label: "ACE",
      hpMult: 1.15,
      bulletSpeedMult: 1.18,
      cooldownMult: 0.85,
      scoreMult: 1.5,
    },
  },

  // 2. 16비트 밀리터리 도트 공용 팔레트 (문자 1개 = 픽셀 색상 1개)
  PALETTE: {
    ".": null,       // 투명
    "K": "#0f172a",  // 짙은 외곽선
    "W": "#f8fafc",  // 흰색 하이라이트 / 프로펠러 빛
    "G": "#94a3b8",  // 밝은 강철 회색
    "S": "#475569",  // 어두운 장갑 회색
    "D": "#1e293b",  // 심철/그림자
    "O": "#4d7c0f",  // 올리브 밀리터리 그린
    "L": "#84cc16",  // 밝은 그린 하이라이트
    "B": "#2563eb",  // 연합군 네이비 블루
    "C": "#38bdf8",  // 콕핏 유리 / 에너지 블루
    "R": "#dc2626",  // 적군 크림슨 레드 / 경고
    "P": "#f97316",  // 오렌지 화염 / 도색 포인트
    "Y": "#facc15",  // 금괴 / 노란 마킹
    "H": "#fef08a",  // 밝은 황금 빛
    "T": "#a16207",  // 황토/브라운 장갑
    "M": "#ef4444",  // 코어 발광 레드
  },

  // 3. 추후 외부 PNG 도트 이미지로 교체할 때 쓰는 매핑 훅
  // 예: { falcon: "assets/falcon.png" } 형태로 경로만 넣으면 도트 배열 대신 PNG 사용
  EXTERNAL_SPRITES: {},

  // 4. 코드 내장 도트 스프라이트 설계도 (모두 좌우 대칭 격자)
  SPRITES: {
    // 팔콘-P (쌍발 밸런스형, 15x15)
    falcon: {
      scale: 2,
      grid: [
        ".......K.......",
        "......KCK......",
        "..K...KCK...K..",
        "..GK..KCK..KG..",
        "..GGK.KCK.KGG..",
        ".KGGGGGGGGGGGK.",
        "KGGYGGGGGGGYGGK",
        "KGGGK.KCK.KGGGK",
        ".K.GK.KSK.KG.K.",
        "...GK..K..KG...",
        "...GK.....KG...",
        "..KGGK...KGGK..",
        "..KGGGGGGGGGK..",
        "...KK.....KK...",
        "...............",
      ],
    },
    // 스핏-Z (고속 요격형, 15x15)
    spit: {
      scale: 2,
      grid: [
        ".......K.......",
        "......KPK......",
        "......KBK......",
        ".....KBCBK.....",
        ".....KBCBK.....",
        "...KKBBBBBK....",
        ".KKBBWBBBWBBKK.",
        "KBBBBBBBBBBBBBK",
        "KBBKBBBBBBBKBBK",
        ".KK..KBBBK..KK.",
        ".....KBBBK.....",
        "......KBK......",
        "....KKBBBKK....",
        "....KBBBBBK....",
        ".....KKKKK.....",
      ],
    },
    // 포트리스-B (중장갑 폭격형, 17x15)
    fortress: {
      scale: 2,
      grid: [
        "........K........",
        ".......KOK.......",
        "....K..KCK..K....",
        "....OK.KCK.KO....",
        "..K.OOKKCKKOO.K..",
        ".KOKOOOOOOOOOKOK.",
        "KOOOLOOOOOOOLOOOK",
        "KOOYOOOOOOOOOYOOK",
        "KOOOOOOOOOOOOOOOK",
        ".KKKOOOKOKOOOKKK.",
        "....KK.KOK.KK....",
        ".......KOK.......",
        ".....KKOOOKK.....",
        ".....KOOOOOK.....",
        "......KKKKK......",
      ],
    },
    // 아군 보조 편대기 (윙맨, 7x7)
    wingman: {
      scale: 2,
      grid: [
        "...K...",
        "..KCK..",
        ".KGGGK.",
        "KGGGGGK",
        ".K.K.K.",
        "..K.K..",
        ".......",
      ],
    },
    // 적 정찰 전투기 (11x11, 아래를 향함)
    enemy_fighter: {
      scale: 2,
      grid: [
        "...KKKKK...",
        "....KDK....",
        "....KSK....",
        "K..KSSSK..K",
        "KKKSSRSSKKK",
        "KSSSSSSSSSK",
        ".KKSSSSSKK.",
        "...KSSSK...",
        "....KRK....",
        "....KSK....",
        ".....K.....",
      ],
    },
    // 적 고속 요격기 (11x13, 붉은 돌격형)
    enemy_interceptor: {
      scale: 2,
      grid: [
        "....KKK....",
        "....KRK....",
        "...KRRRK...",
        "..KRRRRRK..",
        ".KRRKYKRRK.",
        "KRRRRRRRRRK",
        "KRKRRRRRKRK",
        ".K..KRK..K.",
        "...KRRRK...",
        "...KRCKR...",
        "....KRK....",
        "....KPK....",
        ".....K.....",
      ],
    },
    // 적 쌍발 중형 폭격기 (17x15)
    enemy_bomber: {
      scale: 2,
      grid: [
        ".....KKKKKKK.....",
        "......KSSSK......",
        "....KKSSSSSKK....",
        "...KSSSKSSSKSS...",
        "..KSSSSSSSSSSSK..",
        "KKSSSRSSSSSRSSSKK",
        "KSSSSSSSSSSSSSSSK",
        "KSSYSSSKCKSSSYSSK",
        "KKSSSKSSSSSKSSSKK",
        "..KKK.KSSSK.KKK..",
        "......KSSSK......",
        "......KSRSK......",
        ".......KSK.......",
        ".......KDK.......",
        "........K........",
      ],
    },
    // 보급 수송기 (황금/카키색, 격파 시 P 확정, 15x13)
    enemy_transport: {
      scale: 2,
      grid: [
        "....KKKKKKK....",
        ".....KTTTK.....",
        "...KKTTTTTKK...",
        "..KTTTYTYTTTK..",
        "KKTTTTTTTTTTTKK",
        "KTTTHHTTTTHHTTK",
        "KTTTTTTTTTTTTTK",
        "KKTTTKKKKKTTTKK",
        "..KKK.KTK.KKK..",
        "......KCK......",
        "......KTK......",
        ".......K.......",
        "...............",
      ],
    },
    // 지상 연안 대공 포대 (11x11)
    ground_turret: {
      scale: 2,
      grid: [
        "..KKKKKKK..",
        ".KSSSSSSSK.",
        "KSSDDDDDSSK",
        "KSDGGGGGGSK",
        "KSDGYRGGDSK",
        "KSDGGGGGGSK",
        "KSSDDDDDSSK",
        ".KSSKKKSSK.",
        "..KK.K.KK..",
        ".....K.....",
        ".....K.....",
      ],
    },
    // 해상 경비정 (11x17)
    sea_gunboat: {
      scale: 2,
      grid: [
        "....KKK....",
        "...KSSSK...",
        "..KSSSSSK..",
        "..KSGGGSK..",
        "..KSGDGSK..",
        "..KSSSSSK..",
        "..KSKRKSK..",
        "..KSSSSSK..",
        "..KSGGGSK..",
        "..KSGGGSK..",
        "..KSSSSSK..",
        "..KSDDDSK..",
        "..KSSSSSK..",
        "...KSSSK...",
        "...KSSSK...",
        "....KSK....",
        ".....K.....",
      ],
    },
    // 해상 호위 구축함 (15x23)
    sea_destroyer: {
      scale: 2,
      grid: [
        "......KKK......",
        ".....KSSSK.....",
        "....KSSSSSK....",
        "...KSSGGSSSK...",
        "...KSSDDSSSK...",
        "..KSSSSSSSSSK..",
        "..KSSGKRGSSSK..",
        "..KSSGGGGSSSK..",
        "..KSSSSSSSSSK..",
        "..KSGDDDDDGSK..",
        "..KSGDGGGDGSK..",
        "..KSGDGRGDGSK..",
        "..KSGDDDDDGSK..",
        "..KSSSSSSSSSK..",
        "..KSSGKRGSSSK..",
        "..KSSSSSSSSSK..",
        "...KSSDDSSSK...",
        "...KSSGGSSSK...",
        "....KSSSSSK....",
        "....KSSSSSK....",
        ".....KSSSK.....",
        "......KSK......",
        ".......K.......",
      ],
    },
    // 파워업 P 아이템 (11x11)
    item_power: {
      scale: 2,
      grid: [
        ".KKKKKKKKK.",
        "KRRRRRRRRRK",
        "KRWWWWWWWRK",
        "KRWRRRWWWRK",
        "KRWRRWRWWRK",
        "KRWRRRWWWRK",
        "KRWRWWWWWRK",
        "KRWRWWWWWRK",
        "KRWWWWWWWRK",
        "KRRRRRRRRRK",
        ".KKKKKKKKK.",
      ],
    },
    // 폭탄 B 아이템 (11x11)
    item_bomb: {
      scale: 2,
      grid: [
        ".KKKKKKKKK.",
        "KBBBBBBBBBK",
        "KBWWWWWWWBK",
        "KBWBBBWWWBK",
        "KBWBBWBWWBK",
        "KBWBBBWWWBK",
        "KBWBBWBWWBK",
        "KBWBBBWWWBK",
        "KBWWWWWWWBK",
        "KBBBBBBBBBK",
        ".KKKKKKKKK.",
      ],
    },
    // 금괴 메달 (9x11)
    item_medal: {
      scale: 2,
      grid: [
        "..KKKKK..",
        ".KYYYYYK.",
        "KYHHHHHYK",
        "KYHYYYHYK",
        "KYHYTYHYK",
        "KYHYTYHYK",
        "KYHYTYHYK",
        "KYHYYYHYK",
        "KYTTTTTYK",
        ".KTTTTTK.",
        "..KKKKK..",
      ],
    },
    // 보스 부위 파괴용 주포 (13x15)
    boss_turret: {
      scale: 2,
      grid: [
        "..KKKKKKKKK..",
        ".KSSSSSSSSSK.",
        "KSSGGGGGGGSSK",
        "KSGDDDDDDGGSK",
        "KSGDRRRRRDGSK",
        "KSGDDDDDDGGSK",
        "KSSGGGGGGGSSK",
        ".KSSSDDDSSSK.",
        "..KKKDKDKKK..",
        "...KDK.KDK...",
        "...KDK.KDK...",
        "...KDK.KDK...",
        "...KDK.KDK...",
        "...KPK.KPK...",
        "....K...K....",
      ],
    },
    // 보스 2페이즈 노출 코어 (17x17)
    boss_core: {
      scale: 2,
      grid: [
        "....KKKKKKKKK....",
        "..KKSSSSSSSSSKK..",
        ".KSSGGGGGGGGGSSK.",
        ".KSGDDDDDDDDDGSK.",
        "KSGDDMMMMMMMDDGSK",
        "KSGDMMHHHHHMMDG SK".replace(/\s/g, ""),
        "KSGDMHWWWWWHMDGSK",
        "KSGDMHWWWWWHMDGSK",
        "KSGDMHWWWWWHMDGSK",
        "KSGDMMHHHHHMMDGSK",
        "KSGDDMMMMMMMDDGSK",
        ".KSGDDDDDDDDDGSK.",
        ".KSSGGGGGGGGGSSK.",
        "..KKSSSSSSSSSKK..",
        "....KKKDDKKKK....",
        "......KKKKK......",
        ".................",
      ],
    },
  },

  // 5. 플레이어 선택 기체 3종 (오리지널 2차 대전풍)
  SHIPS: [
    {
      id: "falcon",
      name: "팔콘-P",
      role: "쌍발 밸런스형",
      sprite: "falcon",
      accent: "#f5b942",
      desc: "넓은 확산 기관포와 적 추적 로켓으로 어떤 전장에서도 안정적인 표준 기체",
      weaponText: "부채꼴 쌍발 기관포 + 윙맨 2기",
      chargeText: "유도 로켓 8발 일제 사격",
      bombText: "아군 편대 통과 융단 폭격",
      specs: { power: 78, speed: 76, armor: 72 },
      stats: {
        maxLives: 3,
        startBombs: 2,
        moveSpeed: 245,
        hitboxRadius: 4.5,
      },
      // P 아이템으로 강화되는 1~4레벨 주무기
      levels: [
        { dmg: 11, fireRate: 0.13, speed: 560, angles: [0], offsetsX: [-6, 6], wingmen: 0 },
        { dmg: 11, fireRate: 0.125, speed: 580, angles: [-8, 0, 8], offsetsX: [0], wingmen: 2 },
        { dmg: 12, fireRate: 0.12, speed: 600, angles: [-14, -5, 5, 14], offsetsX: [0], wingmen: 2 },
        { dmg: 13, fireRate: 0.11, speed: 620, angles: [-18, -9, 0, 9, 18], offsetsX: [0], wingmen: 2 },
      ],
      wingman: { dmg: 8, fireRate: 0.24, speed: 540, offsetX: 26, offsetY: 8 },
      chargeShot: { type: "homing_rockets", count: 8, dmg: 38, speed: 420 },
      bomb: { type: "ally_squadron", dmg: 220, duration: 2.0 },
    },
    {
      id: "spit",
      name: "스핏-Z",
      role: "고속 요격형",
      sprite: "spit",
      accent: "#38bdf8",
      desc: "최고 수준의 기동력과 집중 연사, 정면을 뚫는 고속 철갑 빔으로 보스전에 특화",
      weaponText: "초고속 직선 집중 연사 + 윙맨 2기",
      chargeText: "정면 관통 고속 철갑 빔",
      bombText: "급강하 폭격기 십자 폭격",
      specs: { power: 86, speed: 95, armor: 55 },
      stats: {
        maxLives: 3,
        startBombs: 2,
        moveSpeed: 295,
        hitboxRadius: 3.8,
      },
      levels: [
        { dmg: 12, fireRate: 0.11, speed: 680, angles: [0], offsetsX: [-4, 4], wingmen: 0 },
        { dmg: 12, fireRate: 0.105, speed: 700, angles: [0, 0, 0], offsetsX: [-9, 0, 9], wingmen: 2 },
        { dmg: 13, fireRate: 0.10, speed: 720, angles: [-4, 0, 0, 4], offsetsX: [-10, -3, 3, 10], wingmen: 2 },
        { dmg: 14, fireRate: 0.092, speed: 750, angles: [-6, -2, 0, 2, 6], offsetsX: [-12, -5, 0, 5, 12], wingmen: 2 },
      ],
      wingman: { dmg: 9, fireRate: 0.21, speed: 660, offsetX: 22, offsetY: 6 },
      chargeShot: { type: "rail_pierce", dmg: 320, width: 26, duration: 0.75 },
      bomb: { type: "cross_strike", dmg: 250, duration: 1.9 },
    },
    {
      id: "fortress",
      name: "포트리스-B",
      role: "중장갑 폭격형",
      sprite: "fortress",
      accent: "#84cc16",
      desc: "이동은 묵직하지만 광역 폭발탄과 적탄을 지우는 대형 폭뢰로 탄막을 밀어내는 기체",
      weaponText: "광역 폭발 철갑탄 + 윙맨 2기",
      chargeText: "적탄 소거 대형 공중 폭뢰",
      bombText: "화면 전체 고폭 융단 폭격",
      specs: { power: 92, speed: 58, armor: 95 },
      stats: {
        maxLives: 4,
        startBombs: 3,
        moveSpeed: 205,
        hitboxRadius: 5.2,
      },
      levels: [
        { dmg: 19, fireRate: 0.20, speed: 480, angles: [0], offsetsX: [0], blastRadius: 24, wingmen: 0 },
        { dmg: 18, fireRate: 0.19, speed: 500, angles: [-5, 5], offsetsX: [-7, 7], blastRadius: 28, wingmen: 2 },
        { dmg: 20, fireRate: 0.18, speed: 520, angles: [-10, 0, 10], offsetsX: [0], blastRadius: 32, wingmen: 2 },
        { dmg: 22, fireRate: 0.17, speed: 540, angles: [-14, -5, 5, 14], offsetsX: [0], blastRadius: 36, wingmen: 2 },
      ],
      wingman: { dmg: 11, fireRate: 0.28, speed: 480, offsetX: 30, offsetY: 10 },
      chargeShot: { type: "flak_shell", dmg: 260, radius: 115, clearBullets: true },
      bomb: { type: "carpet_bomb", dmg: 280, duration: 2.2 },
    },
    {
      id: "valkyrie",
      name: "발키리-X",
      role: "실험용 스텔스 제트기",
      sprite: "valkyrie",
      accent: "#c084fc",
      secret: true,
      unlockHint: "올클리어 또는 보스 러시 클리어 시 해금",
      desc: "전진익 차세대 실험 제트기. 초고속 플라즈마 펄스와 기체 중심 노바 충격파, 궤도 레이저 폭격을 장비",
      weaponText: "플라즈마 트윈 펄스 + 유도 서브 윙맨",
      chargeText: "광역 플라즈마 노바 (주변 적탄 소거)",
      bombText: "3연속 궤도 레이저 스윕 폭격",
      specs: { power: 94, speed: 92, armor: 74 },
      stats: {
        maxLives: 3,
        startBombs: 3,
        moveSpeed: 288,
        hitboxRadius: 3.6,
      },
      levels: [
        { dmg: 13, fireRate: 0.115, speed: 700, angles: [0], offsetsX: [-7, 7], wingmen: 0 },
        { dmg: 13, fireRate: 0.11, speed: 720, angles: [-6, 0, 6], offsetsX: [-8, 0, 8], wingmen: 2 },
        { dmg: 14, fireRate: 0.102, speed: 740, angles: [-11, -3, 3, 11], offsetsX: [-10, -4, 4, 10], wingmen: 2 },
        { dmg: 15, fireRate: 0.095, speed: 760, angles: [-16, -7, 0, 7, 16], offsetsX: [-12, -5, 0, 5, 12], wingmen: 2 },
      ],
      wingman: { dmg: 10, fireRate: 0.20, speed: 680, offsetX: 24, offsetY: 6 },
      chargeShot: { type: "nova_burst", dmg: 310, radius: 155, clearBullets: true },
      bomb: { type: "orbital_beam", dmg: 300, duration: 2.1 },
    },
  ],

  // 6. 적 7종 (공중 4종 + 해상/지상 3종)
  ENEMIES: {
    // --- 공중 유닛 ---
    fighter: {
      id: "fighter",
      name: "정찰 전투기",
      layer: "air",
      sprite: "enemy_fighter",
      hp: 20,
      radius: 11,
      speed: 145,
      score: 150,
      ai: "sine_fly",
      aiParams: { amp: 45, freq: 2.8 },
      attack: { type: "aimed_single", cooldown: 1.7, speed: 185, radius: 3.5, color: "#fb923c" },
      drop: null,
    },
    interceptor: {
      id: "interceptor",
      name: "붉은 요격기",
      layer: "air",
      sprite: "enemy_interceptor",
      hp: 34,
      radius: 12,
      speed: 165,
      score: 260,
      ai: "dive_burst", // 상단 정지 -> 2연사 -> 고속 하강 이탈
      aiParams: { stopY: 155, hoverTime: 1.1, exitSpeed: 290 },
      attack: { type: "aimed_burst", count: 2, burstDelay: 0.22, speed: 225, radius: 3.5, color: "#ef4444" },
      drop: { type: "medal", chance: 0.25 },
    },
    bomber: {
      id: "bomber",
      name: "쌍발 중폭격기",
      layer: "air",
      sprite: "enemy_bomber",
      hp: 155,
      radius: 20,
      speed: 68,
      score: 800,
      ai: "hover_strafe",
      aiParams: { stopY: 135, strafeSpeed: 42, stayTime: 7.0 },
      attack: { type: "fan_spread", cooldown: 1.45, angles: [-24, -12, 0, 12, 24], speed: 175, radius: 4, color: "#f97316" },
      drop: { type: "medal", chance: 1.0 },
    },
    transport: {
      id: "transport",
      name: "보급 수송기",
      layer: "air",
      sprite: "enemy_transport",
      hp: 95,
      radius: 16,
      speed: 82,
      score: 500,
      ai: "straight",
      attack: null, // 비무장, 대신 P 아이템 확정 드롭
      drop: { type: "power", chance: 1.0 },
    },

    // --- 해상 / 지상 유닛 (배경 속도와 동일하게 스크롤 + 파괴 시 잔해 유지) ---
    turret: {
      id: "turret",
      name: "연안 대공 포대",
      layer: "ground",
      sprite: "ground_turret",
      hp: 58,
      radius: 12,
      speed: 0, // scrollSpeed 사용
      score: 300,
      ai: "ground_scroll",
      attack: { type: "aimed_spread", cooldown: 1.65, angles: [-12, 0, 12], speed: 175, radius: 3.5, color: "#facc15" },
      drop: { type: "medal", chance: 0.85 },
    },
    gunboat: {
      id: "gunboat",
      name: "해상 경비정",
      layer: "ground",
      sprite: "sea_gunboat",
      hp: 75,
      radius: 14,
      speed: 14, // 배경보다 아주 살짝 느리거나 빠르게 순항
      score: 350,
      ai: "sea_cruise",
      attack: { type: "aimed_single", cooldown: 1.5, speed: 180, radius: 3.5, color: "#38bdf8" },
      drop: { type: "medal", chance: 0.6 },
    },
    destroyer: {
      id: "destroyer",
      name: "호위 구축함",
      layer: "ground",
      sprite: "sea_destroyer",
      hp: 260,
      radius: 22,
      speed: -10, // 화면에 오래 머무르며 화력 압박
      score: 1400,
      ai: "sea_cruise",
      attack: { type: "ring_and_aim", cooldown: 1.7, ringCount: 8, speed: 165, radius: 4, color: "#fb923c" },
      drop: { type: "medal", chance: 1.0, extraDrop: "power" },
    },

    // --- Stage 2: 붉은 사막 철도 신규 적 3종 ---
    aa_tank: {
      id: "aa_tank",
      name: "대공 전차",
      layer: "ground",
      sprite: "aa_tank",
      hp: 76,
      radius: 14,
      speed: 0,
      score: 420,
      ai: "ground_scroll",
      attack: { type: "aimed_spread", cooldown: 1.55, angles: [-16, 0, 16], speed: 185, radius: 3.8, color: "#fb923c" },
      drop: { type: "medal", chance: 0.8 },
    },
    rail_turret: {
      id: "rail_turret",
      name: "선로 이동 포대",
      layer: "ground",
      sprite: "rail_turret",
      hp: 115,
      radius: 15,
      speed: 95,
      score: 620,
      ai: "rail_slide",
      aiParams: { stopY: 165, oscAmp: 55, oscFreq: 1.35, stayTime: 6.5 },
      attack: { type: "straight_burst", cooldown: 1.45, count: 2, burstDelay: 0.16, speed: 245, radius: 3.5, color: "#ef4444" },
      drop: { type: "medal", chance: 0.9 },
    },
    desert_ace: {
      id: "desert_ace",
      name: "사막 고속 요격기",
      layer: "air",
      sprite: "desert_ace",
      hp: 46,
      radius: 12,
      speed: 215,
      score: 360,
      ai: "side_swoop",
      aiParams: { swoopY: 165, exitSpeed: 310 },
      attack: { type: "aimed_burst", count: 2, burstDelay: 0.18, speed: 235, radius: 3.5, color: "#f97316" },
      drop: { type: "medal", chance: 0.35 },
    },

    // --- Stage 3: 석양의 성채 신규 적 2종 ---
    ace_interceptor: {
      id: "ace_interceptor",
      name: "정예 에이스 편대",
      layer: "air",
      sprite: "ace_interceptor",
      hp: 62,
      radius: 13,
      speed: 225,
      score: 520,
      ai: "ace_sweep",
      aiParams: { sweepY: 125, sweepSpeed: 135, stayTime: 3.2 },
      attack: { type: "aimed_needle_spread", cooldown: 1.25, angles: [-14, 0, 14], speed: 245, radius: 3.5, color: "#f43f5e" },
      drop: { type: "medal", chance: 0.45 },
    },
    sky_cruiser: {
      id: "sky_cruiser",
      name: "공중 호위 순양기",
      layer: "air",
      sprite: "sky_cruiser",
      hp: 320,
      radius: 24,
      speed: 64,
      score: 1800,
      ai: "hover_strafe",
      aiParams: { stopY: 130, strafeSpeed: 36, stayTime: 9.0 },
      attack: { type: "ring_and_fan", cooldown: 1.45, ringCount: 10, angles: [-28, -14, 0, 14, 28], speed: 185, radius: 4, color: "#fb923c" },
      drop: { type: "medal", chance: 1.0, extraDrop: "power_or_bomb" },
    },

    // --- 파괴 가능한 배경 전략 오브젝트 2종 ---
    oil_tank: {
      id: "oil_tank",
      name: "연료 저장 탱크",
      layer: "ground",
      sprite: "oil_tank",
      destructibleProp: true,
      chainBlastRadius: 78,
      chainBlastDmg: 85,
      hp: 45,
      radius: 14,
      speed: 0,
      score: 400,
      ai: "ground_scroll",
      attack: null,
      drop: { type: "medal", chance: 1.0 },
    },
    supply_bunker: {
      id: "supply_bunker",
      name: "야전 보급 창고",
      layer: "ground",
      sprite: "supply_bunker",
      destructibleProp: true,
      hp: 72,
      radius: 16,
      speed: 0,
      score: 600,
      ai: "ground_scroll",
      attack: null,
      drop: { type: "medal", chance: 1.0, extraDrop: "medal" },
    },

    // --- 스테이지별 중간보스 3종 ---
    sub_carrier: {
      id: "sub_carrier",
      name: "KRAKEN SUB-CARRIER",
      layer: "ground",
      sprite: "sub_carrier",
      isMidBoss: true,
      hp: 920,
      radius: 28,
      speed: 58,
      score: 4500,
      ai: "hover_strafe",
      aiParams: { stopY: 128, strafeSpeed: 32, stayTime: 13.0 },
      attack: { type: "ring_and_fan", cooldown: 1.35, ringCount: 10, angles: [-30, -15, 0, 15, 30], speed: 180, radius: 4, color: "#38bdf8" },
      drop: { type: "power", chance: 1.0, extraDrop: "medal" },
    },
    armored_vanguard: {
      id: "armored_vanguard",
      name: "IRON VANGUARD",
      layer: "ground",
      sprite: "armored_vanguard",
      isMidBoss: true,
      hp: 1120,
      radius: 28,
      speed: 74,
      score: 5500,
      ai: "rail_slide",
      aiParams: { stopY: 138, oscAmp: 36, oscFreq: 1.15, stayTime: 13.5 },
      attack: { type: "ring_and_aim", cooldown: 1.32, ringCount: 10, speed: 190, radius: 4, color: "#f97316" },
      drop: { type: "bomb", chance: 1.0, extraDrop: "medal" },
    },
    crimson_ace: {
      id: "crimson_ace",
      name: "RED BARON ACE",
      layer: "air",
      sprite: "crimson_ace",
      isMidBoss: true,
      hp: 1320,
      radius: 24,
      speed: 195,
      score: 6800,
      ai: "ace_sweep",
      aiParams: { sweepY: 118, sweepSpeed: 128, stayTime: 13.5 },
      attack: { type: "aimed_needle_spread", cooldown: 0.92, angles: [-24, -12, 0, 12, 24], speed: 240, radius: 3.6, color: "#f43f5e" },
      drop: { type: "power_or_bomb", chance: 1.0, extraDrop: "medal" },
    },
  },

  // 7. 스테이지별 보스 3종 (부위 파괴 -> 2페이즈 코어 변신)
  BOSSES: {
    iron_dreadnought: {
      id: "iron_dreadnought",
      name: "IRON DREADNOUGHT",
      warningSub: "GIANT TWIN-HULL BATTLESHIP APPROACHING",
      phase1Label: "PHASE 1 · TURRETS",
      phase2Label: "PHASE 2 · CORE",
      maxHp: 3800,
      width: 240,
      height: 112,
      entryY: 118,
      moveBoundsX: [130, 230],
      score: 12000,
      phase2HpRatio: 0.55, // 체력 55% 이하 또는 주포 2기 모두 파괴 시 2페이즈 변신
      // 1페이즈 부위 파괴 주포 2기
      parts: [
        {
          id: "left_turret",
          name: "좌현 주포",
          offsetX: -72,
          offsetY: 16,
          hp: 950,
          radius: 18,
          score: 2500,
          drop: "medal",
          attack: { type: "aimed_fan", cooldown: 1.55, angles: [-16, 0, 16], speed: 195, radius: 4, color: "#f97316" },
        },
        {
          id: "right_turret",
          name: "우현 주포",
          offsetX: 72,
          offsetY: 16,
          hp: 950,
          radius: 18,
          score: 2500,
          drop: "medal",
          attack: { type: "aimed_fan", cooldown: 1.55, angles: [-16, 0, 16], speed: 195, radius: 4, color: "#f97316" },
        },
      ],
      phase1: {
        moveSpeed: 38,
        patternInterval: 2.1,
        patterns: [
          { type: "twin_stream", offsetsX: [-28, 28], repeat: 4, delay: 0.14, speed: 230, radius: 3.5, color: "#38bdf8" },
          { type: "wide_fan", angles: [-36, -24, -12, 0, 12, 24, 36], repeat: 2, delay: 0.35, speed: 185, radius: 4, color: "#facc15" },
        ],
      },
      // 장갑이 열리며 중앙 레트로 메카 코어 노출
      phase2: {
        moveSpeed: 64,
        patternInterval: 1.45,
        patterns: [
          { type: "spiral_burst", count: 12, spinDeg: 14, repeat: 4, delay: 0.25, speed: 175, radius: 4, color: "#ef4444" },
          { type: "center_cannon", telegraph: 0.75, duration: 0.95, width: 42 },
          { type: "aimed_barrage", angles: [-24, -12, 0, 12, 24], repeat: 3, delay: 0.22, speed: 225, radius: 3.5, color: "#38bdf8" },
        ],
      },
    },

    // Stage 2 보스: 중장갑 철도 열차포
    armored_train: {
      id: "armored_train",
      name: "IRON LOCOMOTIVE",
      warningSub: "HEAVY ARMORED RAILGUN TRAIN APPROACHING",
      phase1Label: "PHASE 1 · RAIL CARS",
      phase2Label: "PHASE 2 · RAILGUN CORE",
      maxHp: 4800,
      width: 264,
      height: 82,
      entryY: 112,
      moveBoundsX: [142, 218],
      score: 16000,
      phase2HpRatio: 0.55,
      parts: [
        {
          id: "left_car",
          name: "좌측 포탑 객차",
          offsetX: -86,
          offsetY: 4,
          hp: 1150,
          radius: 20,
          score: 3200,
          drop: "medal",
          attack: { type: "car_barrage", cooldown: 1.65, ringCount: 6, angles: [-12, 0, 12], speed: 195, radius: 4, color: "#f59e0b" },
        },
        {
          id: "right_car",
          name: "우측 포탑 객차",
          offsetX: 86,
          offsetY: 4,
          hp: 1150,
          radius: 20,
          score: 3200,
          drop: "medal",
          attack: { type: "car_barrage", cooldown: 1.65, ringCount: 6, angles: [-12, 0, 12], speed: 195, radius: 4, color: "#f59e0b" },
        },
      ],
      phase1: {
        moveSpeed: 54,
        patternInterval: 2.0,
        patterns: [
          { type: "twin_stream", offsetsX: [-26, 26], repeat: 4, delay: 0.13, speed: 240, radius: 3.5, color: "#fb923c" },
          { type: "wide_fan", angles: [-42, -28, -14, 0, 14, 28, 42], repeat: 2, delay: 0.34, speed: 190, radius: 4, color: "#facc15" },
        ],
      },
      phase2: {
        moveSpeed: 74,
        patternInterval: 1.38,
        patterns: [
          { type: "center_cannon", telegraph: 0.72, duration: 0.95, width: 46 },
          { type: "side_fans", offsetsX: [-68, 68], angles: [-24, -12, 0, 12, 24], repeat: 2, delay: 0.3, speed: 195, radius: 4, color: "#f97316" },
          { type: "aimed_barrage", angles: [-20, -10, 0, 10, 20], repeat: 4, delay: 0.18, speed: 245, radius: 3.5, color: "#ef4444" },
        ],
      },
    },

    // Stage 3 최종 보스: 초대형 전익기 요새
    sky_citadel: {
      id: "sky_citadel",
      name: "VALKYRIE FORTRESS",
      warningSub: "COLOSSAL FLYING WING FORTRESS DETECTED",
      phase1Label: "PHASE 1 · JET ENGINES",
      phase2Label: "PHASE 2 · REACTOR OVERDRIVE",
      maxHp: 6200,
      width: 276,
      height: 118,
      entryY: 116,
      moveBoundsX: [144, 216],
      score: 25000,
      phase2HpRatio: 0.50,
      parts: [
        {
          id: "left_engine",
          name: "좌측 제트 엔진",
          offsetX: -88,
          offsetY: 14,
          hp: 1450,
          radius: 20,
          score: 4000,
          drop: "medal",
          attack: { type: "engine_barrage", cooldown: 1.55, ringCount: 8, angles: [-14, 0, 14], speed: 200, radius: 4, color: "#f43f5e" },
        },
        {
          id: "right_engine",
          name: "우측 제트 엔진",
          offsetX: 88,
          offsetY: 14,
          hp: 1450,
          radius: 20,
          score: 4000,
          drop: "medal",
          attack: { type: "engine_barrage", cooldown: 1.55, ringCount: 8, angles: [-14, 0, 14], speed: 200, radius: 4, color: "#f43f5e" },
        },
      ],
      phase1: {
        moveSpeed: 48,
        patternInterval: 1.85,
        patterns: [
          { type: "spiral_burst", count: 10, spinDeg: 18, repeat: 3, delay: 0.26, speed: 185, radius: 4, color: "#fb923c" },
          { type: "twin_stream", offsetsX: [-42, 42], repeat: 5, delay: 0.11, speed: 245, radius: 3.5, color: "#38bdf8" },
        ],
      },
      phase2: {
        moveSpeed: 68,
        patternInterval: 1.32,
        patterns: [
          { type: "cross_spiral", count: 10, spinDeg: 16, repeat: 5, delay: 0.24, speed: 175, radius: 3.8, colorA: "#ef4444", colorB: "#facc15" },
          { type: "twin_cannon", offsetsX: [-86, 86], telegraph: 0.78, duration: 0.95, width: 44 },
          { type: "ace_barrage", angles: [-18, -6, 6, 18], repeat: 4, delay: 0.16, speed: 255, radius: 3.5, color: "#38bdf8" },
        ],
      },
    },
  },

  // 8. 3개 스테이지 캠페인 (바다 -> 사막 철도 -> 석양 고공)
  STAGES: [
    {
      id: "coral_strait",
      number: 1,
      name: "STAGE 1 · 산호초 해협",
      introTitle: "CORAL STRAIT",
      bgm: "stage1",
      bossBgm: "boss",
      bossTime: 72, // 72초에 경고 사이렌 -> 보스 등장
      bossId: "iron_dreadnought",
      theme: {
        kind: "sea",
        seaBase: "#0c3554",
        seaDeep: "#082740",
        waveHighlight: "rgba(186, 230, 253, 0.14)",
        sandColor: "#c2a86b",
        grassColor: "#2f6b3c",
        grassDark: "#1f4d2b",
      },
      // 배경 섬 배치 (y는 스크롤 거리 기준)
      islands: [
        { x: 64,  triggerY: 180,  rx: 56, ry: 90 },
        { x: 300, triggerY: 640,  rx: 68, ry: 110 },
        { x: 88,  triggerY: 1320, rx: 64, ry: 95 },
        { x: 286, triggerY: 2050, rx: 74, ry: 125 },
        { x: 180, triggerY: 2900, rx: 86, ry: 88 },
      ],
      // 연속 스크롤 적 등장 타임라인 (초 단위)
      timeline: [
        // 0~15초: 초반 정찰 편대 + 첫 보급 수송기 (P 아이템)
        { time: 1.2,  enemyId: "fighter",     count: 5, interval: 0.28, formation: "diag_left",  x: 75,  formationDrop: "medal" },
        { time: 5.0,  enemyId: "fighter",     count: 5, interval: 0.28, formation: "diag_right", x: 285, formationDrop: "medal" },
        { time: 8.5,  enemyId: "transport",   count: 1, interval: 0,    formation: "center",     x: 180 },
        { time: 11.0, enemyId: "gunboat",     count: 2, interval: 0.4,  formation: "flank_pair", x: 95 },
        { time: 13.5, enemyId: "interceptor", count: 2, interval: 0.5,  formation: "flank_pair", x: 110 },

        // 16~32초: 연안 포대 + 파괴 가능 연료탱크 + 첫 쌍발 중폭격기
        { time: 17.0, enemyId: "turret",      count: 2, interval: 0.2,  formation: "line_h",     x: 265 },
        { time: 18.0, enemyId: "oil_tank",    count: 2, interval: 0.35, formation: "line_h",     x: 280 },
        { time: 19.5, enemyId: "fighter",     count: 6, interval: 0.22, formation: "v_shape",    x: 180, formationDrop: "medal" },
        { time: 24.0, enemyId: "bomber",      count: 1, interval: 0,    formation: "center",     x: 180 },
        { time: 26.5, enemyId: "interceptor", count: 3, interval: 0.45, formation: "line_h",     x: 180 },
        { time: 29.0, enemyId: "supply_bunker", count: 1, interval: 0,  formation: "center",     x: 84 },
        { time: 31.0, enemyId: "transport",   count: 1, interval: 0,    formation: "center",     x: 105 },

        // 33~50초: Stage 1 중간보스 (잠항 항공모함) + 호위 공습
        { time: 35.5, enemyId: "sub_carrier", count: 1, interval: 0,    formation: "center",     x: 180 },
        { time: 39.5, enemyId: "fighter",     count: 5, interval: 0.24, formation: "diag_left",  x: 70,  formationDrop: "medal" },
        { time: 43.0, enemyId: "turret",      count: 2, interval: 0.2,  formation: "flank_pair", x: 85 },
        { time: 46.0, enemyId: "interceptor", count: 3, interval: 0.4,  formation: "v_shape",    x: 180 },
        { time: 48.5, enemyId: "gunboat",     count: 3, interval: 0.3,  formation: "line_h",     x: 180 },

        // 51~69초: 보스 직전 총공세 + 폭탄(B) 보급
        { time: 52.0, enemyId: "bomber",      count: 2, interval: 0.5,  formation: "flank_pair", x: 110 },
        { time: 56.0, enemyId: "fighter",     count: 6, interval: 0.2,  formation: "diag_right", x: 290, formationDrop: "bomb" },
        { time: 60.5, enemyId: "destroyer",   count: 1, interval: 0,    formation: "center",     x: 120 },
        { time: 63.5, enemyId: "transport",   count: 1, interval: 0,    formation: "center",     x: 260 },
        { time: 66.0, enemyId: "interceptor", count: 4, interval: 0.35, formation: "line_h",     x: 180 },
      ],
    },
    {
      id: "red_canyon_rail",
      number: 2,
      name: "STAGE 2 · 붉은 사막 철도",
      introTitle: "RED CANYON RAIL",
      bgm: "stage2",
      bossBgm: "boss",
      bossTime: 78,
      bossId: "armored_train",
      theme: {
        kind: "desert",
        sandBase: "#9a5b32",
        sandDeep: "#733e20",
        canyonWall: "#5b2b16",
        railTracksX: [118, 242],
      },
      // 사막 보급 창고 및 기름 탱크 장식
      depots: [
        { x: 52,  triggerY: 220,  kind: "oil" },
        { x: 308, triggerY: 560,  kind: "depot" },
        { x: 54,  triggerY: 1080, kind: "depot" },
        { x: 306, triggerY: 1620, kind: "oil" },
        { x: 180, triggerY: 2240, kind: "depot" },
        { x: 56,  triggerY: 2860, kind: "oil" },
      ],
      timeline: [
        // 0~18초: 사막 정찰 + 대공 전차 + 선로 포대
        { time: 1.2,  enemyId: "fighter",     count: 5, interval: 0.24, formation: "diag_left",  x: 75,  formationDrop: "medal" },
        { time: 4.8,  enemyId: "aa_tank",     count: 2, interval: 0.3,  formation: "flank_pair", x: 64 },
        { time: 8.2,  enemyId: "desert_ace",  count: 3, interval: 0.35, formation: "side_left",  x: 30,  formationDrop: "medal" },
        { time: 11.5, enemyId: "rail_turret", count: 1, interval: 0,    formation: "center",     x: 118 },
        { time: 14.5, enemyId: "transport",   count: 1, interval: 0,    formation: "center",     x: 240 },

        // 19~38초: 철도 방어선 돌파 + 파괴 가능 연료 탱크/보급 창고
        { time: 18.5, enemyId: "aa_tank",     count: 3, interval: 0.25, formation: "line_h",     x: 180 },
        { time: 19.5, enemyId: "oil_tank",    count: 2, interval: 0.3,  formation: "flank_pair", x: 54 },
        { time: 21.5, enemyId: "desert_ace",  count: 4, interval: 0.32, formation: "side_right", x: 330, formationDrop: "medal" },
        { time: 25.5, enemyId: "rail_turret", count: 2, interval: 0.4,  formation: "flank_pair", x: 118 },
        { time: 29.5, enemyId: "bomber",      count: 1, interval: 0,    formation: "center",     x: 180 },
        { time: 32.0, enemyId: "supply_bunker", count: 1, interval: 0,  formation: "center",     x: 306 },
        { time: 33.5, enemyId: "fighter",     count: 6, interval: 0.2,  formation: "v_shape",    x: 180, formationDrop: "medal" },
        { time: 37.0, enemyId: "transport",   count: 1, interval: 0,    formation: "center",     x: 100 },

        // 39~58초: Stage 2 중간보스 (장갑 선두열차) + 협곡 포화
        { time: 39.5, enemyId: "armored_vanguard", count: 1, interval: 0, formation: "center",   x: 180 },
        { time: 43.0, enemyId: "interceptor", count: 3, interval: 0.35, formation: "line_h",     x: 180 },
        { time: 47.0, enemyId: "oil_tank",    count: 2, interval: 0.3,  formation: "flank_pair", x: 58 },
        { time: 48.0, enemyId: "rail_turret", count: 2, interval: 0.35, formation: "flank_pair", x: 118 },
        { time: 51.5, enemyId: "desert_ace",  count: 4, interval: 0.28, formation: "side_left",  x: 30,  formationDrop: "bomb" },
        { time: 55.0, enemyId: "bomber",      count: 2, interval: 0.5,  formation: "flank_pair", x: 108 },

        // 59~74초: 철교 진입 직전 총공세
        { time: 60.0, enemyId: "aa_tank",     count: 3, interval: 0.22, formation: "line_h",     x: 180 },
        { time: 63.5, enemyId: "desert_ace",  count: 4, interval: 0.28, formation: "side_right", x: 330, formationDrop: "medal" },
        { time: 67.0, enemyId: "rail_turret", count: 2, interval: 0.3,  formation: "flank_pair", x: 118 },
        { time: 70.5, enemyId: "transport",   count: 1, interval: 0,    formation: "center",     x: 180 },
        { time: 72.5, enemyId: "interceptor", count: 4, interval: 0.3,  formation: "v_shape",    x: 180 },
      ],
    },
    {
      id: "sunset_citadel",
      number: 3,
      name: "STAGE 3 · 석양의 성채",
      introTitle: "SUNSET CITADEL",
      bgm: "stage3",
      bossBgm: "final_boss",
      bossTime: 82,
      bossId: "sky_citadel",
      theme: {
        kind: "sunset",
        skyTop: "#1f1035",
        skyMid: "#6b1d3a",
        skyBot: "#c2410c",
      },
      timeline: [
        // 0~20초: 고공 에이스 요격전
        { time: 1.2,  enemyId: "ace_interceptor", count: 3, interval: 0.32, formation: "diag_left",  x: 78,  formationDrop: "medal" },
        { time: 5.2,  enemyId: "ace_interceptor", count: 3, interval: 0.32, formation: "diag_right", x: 282, formationDrop: "medal" },
        { time: 9.0,  enemyId: "transport",       count: 1, interval: 0,    formation: "center",     x: 180 },
        { time: 12.0, enemyId: "desert_ace",      count: 4, interval: 0.28, formation: "side_left",  x: 30,  formationDrop: "medal" },
        { time: 16.0, enemyId: "sky_cruiser",     count: 1, interval: 0,    formation: "center",     x: 180 },

        // 21~42초: 중형 편대 + 정예 에이스
        { time: 22.5, enemyId: "fighter",         count: 6, interval: 0.18, formation: "v_shape",    x: 180, formationDrop: "medal" },
        { time: 26.0, enemyId: "ace_interceptor", count: 4, interval: 0.3,  formation: "line_h",     x: 180 },
        { time: 30.5, enemyId: "bomber",          count: 2, interval: 0.45, formation: "flank_pair", x: 105 },
        { time: 35.0, enemyId: "desert_ace",      count: 4, interval: 0.26, formation: "side_right", x: 330, formationDrop: "medal" },
        { time: 39.0, enemyId: "transport",       count: 1, interval: 0,    formation: "center",     x: 255 },

        // 43~62초: Stage 3 중간보스 (크림슨 에이스) + 공중 순양기 협공
        { time: 41.0, enemyId: "crimson_ace",     count: 1, interval: 0,    formation: "center",     x: 180 },
        { time: 46.5, enemyId: "ace_interceptor", count: 4, interval: 0.28, formation: "diag_left",  x: 70,  formationDrop: "bomb" },
        { time: 51.5, enemyId: "sky_cruiser",     count: 1, interval: 0,    formation: "center",     x: 245 },
        { time: 56.0, enemyId: "interceptor",     count: 4, interval: 0.3,  formation: "v_shape",    x: 180 },
        { time: 59.5, enemyId: "desert_ace",      count: 4, interval: 0.26, formation: "side_left",  x: 30,  formationDrop: "medal" },

        // 63~78초: 최종 보스 직전 결전
        { time: 63.5, enemyId: "bomber",          count: 2, interval: 0.4,  formation: "flank_pair", x: 110 },
        { time: 67.5, enemyId: "ace_interceptor", count: 5, interval: 0.24, formation: "v_shape",    x: 180, formationDrop: "medal" },
        { time: 71.5, enemyId: "sky_cruiser",     count: 1, interval: 0,    formation: "center",     x: 180 },
        { time: 75.5, enemyId: "transport",       count: 1, interval: 0,    formation: "center",     x: 120 },
        { time: 77.5, enemyId: "ace_interceptor", count: 4, interval: 0.26, formation: "line_h",     x: 180 },
      ],
    },
  ],
};