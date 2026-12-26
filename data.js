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
  },

  // 7. 스테이지 1 보스: 거대 쌍동 전함 (부위 파괴 -> 2페이즈 코어 변신)
  BOSSES: {
    iron_dreadnought: {
      id: "iron_dreadnought",
      name: "IRON DREADNOUGHT",
      warningSub: "GIANT TWIN-HULL BATTLESHIP APPROACHING",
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
  },

  // 8. 스테이지 1: 산호초 해협 (연속 스크롤 75초 + 보스전)
  STAGES: [
    {
      id: "coral_strait",
      number: 1,
      name: "STAGE 1 · 산호초 해협",
      bossTime: 72, // 72초에 경고 사이렌 -> 보스 등장
      bossId: "iron_dreadnought",
      theme: {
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

        // 16~32초: 연안 포대 + 첫 쌍발 중폭격기
        { time: 17.0, enemyId: "turret",      count: 2, interval: 0.2,  formation: "line_h",     x: 265 },
        { time: 19.5, enemyId: "fighter",     count: 6, interval: 0.22, formation: "v_shape",    x: 180, formationDrop: "medal" },
        { time: 24.0, enemyId: "bomber",      count: 1, interval: 0,    formation: "center",     x: 180 },
        { time: 26.5, enemyId: "interceptor", count: 3, interval: 0.45, formation: "line_h",     x: 180 },
        { time: 31.0, enemyId: "transport",   count: 1, interval: 0,    formation: "center",     x: 105 },

        // 33~50초: 호위 구축함 + 복합 공습
        { time: 34.5, enemyId: "destroyer",   count: 1, interval: 0,    formation: "center",     x: 240 },
        { time: 37.5, enemyId: "fighter",     count: 5, interval: 0.24, formation: "diag_left",  x: 70,  formationDrop: "medal" },
        { time: 41.0, enemyId: "turret",      count: 2, interval: 0.2,  formation: "flank_pair", x: 85 },
        { time: 44.5, enemyId: "interceptor", count: 3, interval: 0.4,  formation: "v_shape",    x: 180 },
        { time: 48.0, enemyId: "gunboat",     count: 3, interval: 0.3,  formation: "line_h",     x: 180 },

        // 51~69초: 보스 직전 총공세 + 폭탄(B) 보급
        { time: 52.0, enemyId: "bomber",      count: 2, interval: 0.5,  formation: "flank_pair", x: 110 },
        { time: 56.0, enemyId: "fighter",     count: 6, interval: 0.2,  formation: "diag_right", x: 290, formationDrop: "bomb" },
        { time: 60.5, enemyId: "destroyer",   count: 1, interval: 0,    formation: "center",     x: 120 },
        { time: 63.5, enemyId: "transport",   count: 1, interval: 0,    formation: "center",     x: 260 },
        { time: 66.0, enemyId: "interceptor", count: 4, interval: 0.35, formation: "line_h",     x: 180 },
      ],
    },
  ],
};