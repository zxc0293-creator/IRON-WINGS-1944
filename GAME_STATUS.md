# IRON WINGS 1944 — 현황 리포트 (`GAME_STATUS.md`)

> 본 문서는 `c:/Users/admin/Desktop/game2` 실제 소스 코드 전수 조사 및 Node.js 수식·시뮬레이션 검증 결과를 바탕으로 작성되었습니다.
> (**v3.0 업데이트** — 기체 4종 무기/차지/필살기 완전 차별화, 간이 스테이지 전환 & 최종 결과창 분리, 오락실 핵심 시스템 6종, 모바일 몰입형 전체화면 적용 기준)

## 1. 프로젝트 개요 & 파일 구성

### 1.1 전체 파일 목록
| 파일 경로 | 크기(bytes) | 역할 요약 |
|---|---:|---|
| `index.html` | 27,435 | 메인 HTML 셸(`v3.0` 마키·타이틀·업데이트 엠블럼), 데스크톱 캐비닛 프레임, 인게임 HUD(포메이션 버튼 포함), 간이 정산 오버레이(`#quick-clear-overlay`) 및 최종 결과 DOM |
| `style.css` | 47,967 | 90년대 아케이드 캐비닛/CRT 스타일, 모바일 세로 전체화면(`100vw × 100dvh`) 및 Safe Area 대응, v3.0 간이 정산·종합 랭크 스타일 |
| `data.js` | 63,621 | 전역 `CONFIG`, 난이도, 스킨 3종, 업적 12종, 무전 대사, v3.0 기체 4종 완전 차별화(`LV.1~4` 주무기·보조기 4기·차지·필살기), 적 24종, 보스 5종(`speedKillTime`), 스테이지 5종(`hiddenBonus` 배치) |
| `combat.js` | 130,613 | 플레이어 이동/사격/차지 4종/하이퍼/필살기 4종, `rail_pierce`/`bomb` 정확 틱 카운터, 보스 2페이즈 메카 변신·테크니컬 보너스, 히트 콤보, 숨겨진 1UP 조각, 격파 0.45초 슬로우 별 변환, `respawnState` 격추·재출격·산개 P 회수 |
| `renderer.js` | 167,313 | HiDPI Canvas 2D 렌더러 (`shadowBlur` 미사용 최적화, LV.1~4 기체·보조기 4기 외형 진화, 기체별 고유 탄환·네이팜/블랙홀/레일건/궤도격자 연출, 보스 메카 변신·약점 코어, 히트 콤보 게이지) |
| `engine.js` | 88,650 | 아케이드 상태 머신(ATTRACT/SELECT/PLAYING/PAUSED/QUICK_CLEAR/CLEAR/CONTINUE/NAME_ENTRY/GAMEOVER), Stage 1~4 간이 정산 2.8초 자동 전환 vs 최종 결과창(`S/A/B/C` 랭크) 분리, 포메이션 전환(`AUTO/FOCUS/WIDE`, `F`키) |
| `audio.js` | 35,118 | Web Audio API 기반 FM 신스 BGM 9트랙 및 프로시저럴 아케이드 SFX 31종 합성기(`playRespawn`, `playTechnicalBonus`, `playLightning` 포함) |
| `manifest.webmanifest` | 729 | PWA 매니페스트 (`display: fullscreen`, `display_override: [fullscreen, standalone]`, `portrait`) |
| `sw.js` | 1,661 | 오프라인 실행용 Service Worker (`CACHE_NAME = iron-wings-1944-v3.0`, Cache-First + 백그라운드 갱신) |
| `assets/keyart.jpg` | 255,041 | 스플래시 및 어트랙트 타이틀 화면 배경 키아트 이미지 |
| `assets/icon-192.png` | 115,206 | PWA 192×192 앱 아이콘 (any maskable) |
| `assets/icon-512.png` | 767,367 | PWA 512×512 앱 아이콘 (any maskable) |
| `assets/apple-touch-icon.png` | 101,510 | iOS 홈 화면 추가용 Apple Touch 아이콘 |

### 1.2 구현 현황 체크리스트
| 항목 | 상태 | 실제 코드 근거 |
|---|---|---|
| HiDPI 렌더링 | 완료 | `renderer.js`: `dpr = Math.min(window.devicePixelRatio || 1, 2)`, 동적 세로 높이 `CFG.height`(`640~900`) × `dpr` 스케일링 |
| 기체·배경 업그레이드 | 완료 | `renderer.js`: 4종 기체 프로시저럴 금속 그라데이션·프로펠러 블러·캐노피·도색 스킨 3종, 5종 테마 배경(해협/사막철도/석양/극야빙해/성층권) |
| 4단계 폭발 | 완료 | `renderer.js` `drawExplosions`: ① 순백 섬광 링·코어 → ② 화염구 → ③ 확산 연기 → ④ `combat.js` `debris`/`spark`/`smoke` 파티클 |
| 머즐 플래시 | 완료 | `combat.js` `firePrimary`: `state.muzzleFlashes.push(...)` (발사당 최대 3포구, `life: 0.055s`) |
| 탄환 형태 다양화 | 완료 | `renderer.js`: `needle`, `plasma`, `diamond`, 기본 원형(에너지구) 등 적탄 모양 분기 + 플레이어 `normal`/`shell`/`wing`/`rocket`/`flak` |
| 히트스톱 | 완료 | `combat.js` `addHitstop`: 하이퍼(0.045s), 중형/보스 격파·부위 파괴(0.04~0.065s), 페이즈 전환(0.05~0.065s) |
| 중파 연기 | 완료 | `combat.js` `emitDamageSmoke`: 체력 저하 적/보스에서 `kind: "smoke"` 파티클 주기 방출 |
| 출격 인트로 | 완료 | `combat.js` `state.intro`: 0.9초 이륙 연출(`startY = cfg.height + 46` → `targetY`), 조작 잠금 및 고속 스크롤(1.5배) |
| 보스 경고·변신 연출 | 완료 | `combat.js` `bossWarningTimer = 2.6s` + `#boss-warning` 사선 위험 테이프 + `enterBossPhase2`/`enterBossPhase3` 코어 개방/메카 변신 |
| CRT 스캔라인 옵션 | 완료 | `index.html` `#crt-overlay`, `engine.js` `CRT_KEY` 저장, 타이틀/일시정지/데스크톱 딥스위치 토글 |
| BGM (스테이지별·보스별) | 완료 | `audio.js`: 9트랙 (`select`, `stage1~5`, `boss`, `final_boss`, `true_boss`) 모두 구현 |
| SFX | 완료 | `audio.js`: 총 31종 프로시저럴 SFX (`playShoot`, `playExplosion`, `playGraze`, `playHyperStart`, `playBossTransform`, `playRespawn`, `playTechnicalBonus`, `playLightning` 등) |
| Stage 1·2·3 (+4·5) 구현 | 완료 | `data.js` `STAGES`: Stage 1~5 총 5개 스테이지 및 보스 5종 전부 구현 (보스 러시·연습 모드 포함) |
| `NORMAL`·`ACE` 난이도 | 완료 | `data.js` `DIFFICULTIES`: `normal`, `ace` 구현 (`DIFF_KEY` 저장) |
| 스테이지 간이 정산 / 최종 결과창 분리 | 완료 | `engine.js`: Stage 1~4 클리어 시 `#quick-clear-overlay`(2.8초 자동 전환 + 터치/키 스킵), 진짜 종료(ALL CLEAR / RUSH CLEAR / PRAC / GAMEOVER) 시 풀 결과창 + 종합 랭크(`S/A/B/C`) |
| v3.0 아케이드 핵심 시스템 6종 | 완료 | 보스 2페이즈 메카 변신·테크니컬 보너스(`+10,000` & `-6% HP`), 보조기 포메이션(`AUTO/FOCUS/WIDE`), 연속 격추 히트 콤보 게이지, 숨겨진 1UP 조각(3개→1UP), 중보스/보스 격파 0.45초 슬로우 별 변환 샤워 |
| 메달 체인 | 완료 | `combat.js` `collectItem`: `MAX` 연속 획득 시 `medalChain` 증가 (1→2000, 2→3000, 3→4000, 4+→5000점) |
| 기체별 최고 기록 | 완료 | `engine.js`: `SHIP_BEST_KEY = "iron_wings_1944_ship_best"` + TOP 5 아케이드 리더보드(`LEADERBOARD_KEY`) |
| PWA·앱 아이콘 | 완료 | `manifest.webmanifest`, `sw.js`, `assets/icon-192.png`, `icon-512.png`, `apple-touch-icon.png`, 설치 버튼(`beforeinstallprompt`) |

### 1.3 유지 제약 확인
- **기체 중앙 피격점 표시 여부:** `완료 (조건부 표시)` — `renderer.js` 4180행 기준, PC `SHIFT` 정밀 저속 이동 중 또는 모바일 터치 드래그(`touchActive`) 중에만 실제 피탄 코어(`hitboxRadius`)와 그레이즈/위험 감지 링을 시각화합니다. 평상시 키보드 이동 중에는 표시되지 않습니다.
- **모바일 진동(햅틱) 코드 포함 여부:** `미구현` — 전체 JS 파일에서 `navigator.vibrate` 호출 없음.
- **파티클·연기·파편 상한선 값:** `CONFIG.maxParticles = 150` (상한 도달 시 `kind === "smoke"` 신규 생성 스킵, `debris`/`spark` 등 비-연기 파티클은 가장 오래된 항목 교체), `CONFIG.maxExplosions = 30`.

## 2. 핵심 규칙 & 시스템 수치 (`CONFIG` / 난이도 / 루프)

| 항목 | 변수명 | 실제 값 |
|---|---|---|
| 논리 해상도 | `CONFIG.width` / `CONFIG.height` | `360 × 640` (기본 9:16, 모바일 세로 전체화면 시 `renderer.js`에서 `height`를 `640~900` 동적 확장) |
| 스크롤 속도 | `CONFIG.scrollSpeed` | `54 px/s` (출격 인트로 중 1.5배) |
| 드래그 감도 | `CONFIG.playerDragGain` / `TOUCH_SENS_STEPS` | 기본 `1.15`, 인게임 옵션 `[1.15, 1.35, 1.6]` (오프셋 모드 Y오프셋 `58px`) |
| 저속 이동 배율 | `CONFIG.slowMoveRatio` | `0.48` (48%) |
| 피격 무적 시간 | `CONFIG.invulnDuration` / `bombInvulnDuration` | 재출격 진입(`0.65s`) 후 `2.0s` / 폭탄 `2.1s` / 컨티뉴 `3.0s` / 하이퍼 `0.9s` |
| 피격 시 적탄 소거 반경 | `CONFIG.hitClearBulletRadius` | `95 px` (화면 위 기존 P/B 아이템 유지) |
| 피격 시 격추·재출격 & 파워 규칙 | `combat.js` `damagePlayer` / `respawnState` | `autoBombEnabled` ON & 폭탄 ≥1이면 자동 폭탄 생존. 그 외 즉시 격추(`"dead"` `0.75s`, 대형 폭발) + `p.power = 1` 리셋 + 직전 파워 기준 `LV.2~3 → P 1개`, `LV.4 → P 2개` 화면 중앙 방향 산개(`isRecovery`, `8회` 튕김, 초반 `0.95s` 하강 완화). 잔기 남으면 하단 출격(`"entering"` `0.65s`, 폭탄 최소 `2개` 재보급, 진입 중 획득 허용) → `2.0s` 무적 |
| 최대 파워 레벨 / 튕김 / 오버플로우 | `maxPowerLevel` / `powerBounceLimit` / `powerOverflowScore` | `LV.4` / 벽면 튕김 `5회` / MAX 추가 P 획득 시 `+2000점` + 차지 `+12` |
| 차지 게이지 & 하이퍼 | `chargeMax` / `hyperMax` / `chargePerHit` / `chargePerKill` / `chargeHitCooldown` | 일반 차지 `100`, 하이퍼 `200` / 적중 `+0.72` (보스 `×0.8 = 0.576`) / 격파 `+1.8` / 내부 쿨타임 **있음** (`0.075s`) |
| 그레이즈 / 탄 소거 별 / 1UP | `grazeRadius` / `grazeCharge` / `grazeScore` / `cancelStarScore` / `extendScores` | 반경 `22px`, 차지 `+2.2`, `+150점` / 별 `+250점` + 차지 `+0.4` / 1UP: `50000, 150000, 300000, 500000` (최대 잔기 `6`) |
| 하이퍼 오버드라이브 (200%) | `hyperDuration` / `hyperScoreMult` / `hyperFireRateMult` | 지속 `6.5s`, 점수 `×2`, 주무기 연사 `×0.72` (데미지 `×1.32`), 윙맨 연사 `×0.68` (데미지 `×1.35`), 발동 시 반경 `165px` 적탄 별 변환 |
| 근접 격파 보너스 | `pointBlankRadius` / `pointBlankBonus` | 반경 `86px` 이내 격파 시 점수 `×1.5` |
| 금괴(메달) 주기 & 타이밍 점수 | `medalCycle` / `medalTiers` | 주기 `1.2s` — phase `≤0.22`: `MAX +2000` / `≤0.50`: `GOOD +1000` / `≤1.00`: `+400` |
| 메달 체인 배율 규칙 | `combat.js` `collectItem` | `MAX` 연속 획득 시 `chainTier = Math.min(4, medalChain)`, 점수 = `2000 + (chainTier - 1) × 1000` (1연속 2000 → 2연속 3000 → 3연속 4000 → 4연속 이상 5000). 비-MAX 획득 또는 피격/컨티뉴 시 체인 초기화 |

### 2.1 난이도 (`DIFFICULTIES`) 및 2회차 루프 보정 (`loopScaling`)
| 구분 | HP 배율 | 적탄속 배율 | 공격 쿨타임 배율 | 추가 탄수 | 점수 배율 |
|---|---:|---:|---:|---:|---:|
| `normal` (NORMAL) | ×1 | ×1 | ×1 | +0 | ×1 |
| `ace` (ACE) | ×1.15 | ×1.2 | ×0.8 | +2 | ×1.5 |
| 루프당 증가 (`loopScaling`, 2회차 `loop=1` 기준) | +35%/루프 | +14%/루프 | -8%/루프 | +2/루프 | +50%/루프 |

## 3. 플레이어 기체별 스펙 & 실제 DPS / 차지·폭탄 분석

### 3.1 기체 기본 스펙 & 레벨별 화력·DPS 표
> 계산식: 주무기 기본 DPS = `dmg × 줄기 / fireRate` (+ 팔콘 LV.3 유도미사일 `38.5` / LV.4 네이팜 로켓 2발 `45.3`, 스핏 LV.4 중앙 연속 레이저 `190.0` 합산), 보조기 DPS = `wingmen × wingman.dmg / wingman.fireRate` (`LV.2~4` 활성).

| 기체 (`id`) | 기본 HP(잔기) | 시작 폭탄 | 이동속도 | 히트박스 | 보조기 (dmg/CD/탄속) | LV | 주무기 DPS | 보조기(수) DPS | **합산 DPS** |
|---|---:|---:|---:|---:|---|---:|---:|---:|---:|
| **팔콘-P** (`falcon`) | 3 | 2 | 245 | 4.5 | 4 / 0.24s / 540 | LV.1 | 153.8 | 0.0 (0) | **153.8** |
| ↳ |  |  |  |  | (윙맨 편대) | LV.2 | 200.0 | 33.3 (2) | **233.3** |
| ↳ |  |  |  |  | (+LV.3 유도미사일 38.5) | LV.3 | 290.8 | 33.3 (2) | **324.1** |
| ↳ |  |  |  |  | (+LV.4 네이팜로켓 45.3) | LV.4 | 333.3 | 66.7 (4) | **400.0** |
| **스핏-Z** (`spit`) | 3 | 2 | 295 | 3.8 | 3.8 / 0.22s / 680 | LV.1 | 163.6 | 0.0 (0) | **163.6** |
| ↳ |  |  |  |  | (자동조준 레이저 비트) | LV.2 | 205.7 | 34.5 (2) | **240.3** |
| ↳ |  |  |  |  | (+LV.3 체인 번개 2연쇄) | LV.3 | 288.0 | 34.5 (2) | **322.5** |
| ↳ |  |  |  |  | (+LV.4 연속레이저 190.0) | LV.4 | 330.0 | 69.1 (4) | **399.1** |
| **포트리스-B** (`fortress`) | 4 | 3 | 205 | 5.2 | 4.5 / 0.26s / 480 | LV.1 | 144.4 | 0.0 (0) | **144.4** |
| ↳ |  |  |  |  | (중장갑 방어 포대) | LV.2 | 200.0 | 34.6 (2) | **234.6** |
| ↳ |  |  |  |  | (+LV.3 화염 파편 3분열) | LV.3 | 258.3 | 34.6 (2) | **292.9** |
| ↳ |  |  |  |  | (+LV.4 열압력탄 광역42px) | LV.4 | 324.6 | 69.2 (4) | **393.8** |
| **발키리-X** (`valkyrie`) | 3 | 3 | 288 | 3.6 | 4.0 / 0.22s / 680 | LV.1 | 173.9 | 0.0 (0) | **173.9** |
| ↳ |  |  |  |  | (오비트 드론 공전) | LV.2 | 204.5 | 36.4 (2) | **240.9** |
| ↳ |  |  |  |  | (+LV.3 굴절 초승달파) | LV.3 | 274.3 | 54.5 (3) | **328.8** |
| ↳ |  |  |  |  | (+LV.4 관통 에너지 창) | LV.4 | 355.0 | 72.7 (4) | **427.7** |

- **기체 간 MAX(LV.4) 합산 DPS 편차 (v3.0 실측):** 최저 `fortress` (**393.8**) ~ 최고 `valkyrie` (**427.7**, 해금 기체) → **8.61%** (목표 ±12% 이내 충족; 초기 3기체 편차 **1.57%**).
- 참고: 집중(SHIFT/FOCUS) 시 보조기 연사 `×0.85` 가속, 하이퍼(200%) 시 주무기 연사 `×0.72`·데미지 `×1.32` + 보조기 연사 `×0.68`·데미지 `×1.35` 적용.

### 3.2 차지 샷 분석 & 0% → 100% 실제 충전 시간 (v3.0 실측)
> 계산 근거: `chargePerHit = 0.72 × ship.chargeMult` (보스 타격 시 `×0.8`), 내부 쿨타임 `chargeHitCooldown = 0.075s`. Node.js 60FPS 시뮬레이션 실측값(MAX LV.4, 다줄기+보조기 4기 기준; 발당 다중 적중으로 70% 명중에서도 내부 쿨타임 포화로 100%와 거의 동일).

| 기체 (`chargeMult`) | 타입 | 데미지 (실측) | 특징 | 일반 적 100% | 일반 적 70% | 보스전 100% | 보스전 70% |
|---|---|---:|---|---:|---:|---:|---:|
| **팔콘-P** (`1.12`) | `homing_rockets` | 78×8=624 | 빨간 `LOCK` 멀티 락온 유도 미사일 8발 | 15.5s | 15.5s | 19.4s | 19.4s |
| **스핏-Z** (`1.00`) | `rail_pierce` | 660 (정확 660) | 0.2초 차징 → 폭 34px 관통 레일건 + 전기 아크 (`ticksDone < ticks` 보정 완료) | 13.8s | 13.8s | 17.3s | 17.3s |
| **포트리스-B** (`1.45`) | `flak_shell` | 580 | 거대 기화 폭뢰 (반경 135px 적탄 전부 소각) | 15.4s | 15.4s | 18.9s | 18.9s |
| **발키리-X** (`0.96`) | `singularity` | 680 (정확 680) | 2.0초 싱귤래리티 블랙홀 (적·적탄 흡인 후 대폭발) | 14.4s | 14.4s | 18.0s | 18.0s |

### 3.3 폭탄 분석 & 스테이지 보스 최대 체력 대비 실제 피해 비율 (v3.0 실측 · 보스 0.65배 저항 유지)
> `b.ticksDone < ticks` 카운터로 표기 `bomb.dmg`와 일반 적 실제 피해량이 **100% 일치**하며, 보스 대상 폭탄 피해(`fromBomb` 파생탄 및 스플래시 포함)에는 **`0.65` 배율**이 엄격히 유지됩니다.

| 기체 | 타입 | 일반 적 피해 (실측) | 보스 실제 피해 (×0.65) | 지속시간 | ST.1(11,200) | ST.2(12,200) | ST.3(13,200) | ST.4(13,800) | ST.5(14,800) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **팔콘-P** (`falcon`) | `ally_squadron` (네이팜 장판) | 1250 | **813** | 2.5s | 7.3% | 6.7% | 6.2% | 5.9% | 5.5% |
| **스핏-Z** (`spit`) | `emp_storm` (EMP 35% 슬로우) | 1350 | **878** | 2.5s | 7.8% | 7.2% | 6.7% | 6.4% | 5.9% |
| **포트리스-B** (`fortress`) | `armored_rush` (메카 변신 돌격) | 1500 | **975** | 2.5s | 8.7% | 8.0% | 7.4% | 7.1% | 6.6% |
| **발키리-X** (`valkyrie`) | `orbital_grid` (X자·격자 궤도 포격) | 1550 | **1008** | 2.2s | 9.0% | 8.3% | 7.6% | 7.3% | 6.8% |

## 4. 적 유닛 전체 스탯 & 탄막 / TTK 표

> 예상 파워 기준(초기 3기체 평균 합산 DPS): ST.1 첫 등장 → LV.2 (**242.6 DPS**), ST.2 첫 등장 → LV.3 (**319 DPS**), ST.3~5 첫 등장 → LV.4 (**393.1 DPS**).

| `id` (이름) | 등장 스테이지 | 레이어 | HP | 반경 | 이동속도 | 점수 | AI 타입 | 공격 패턴 | 드롭 | 예상 TTK(초) |
|---|---|---|---:|---:|---:|---:|---|---|---|---:|
| `fighter` (정찰 전투기) | ST.1,ST.2,ST.3,ST.4 | air | 40 | 11 | 150 | 150 | `sine_fly` | type=aimed_single / CD 1.35s / 탄속 265 | - | **0.16s** (LV.2) |
| `interceptor` (붉은 요격기) | ST.1,ST.2,ST.3,ST.4,ST.5 | air | 62 | 12 | 175 | 260 | `dive_burst` | type=aimed_burst / 2발 / 탄속 285 / 리드샷(0.24) | medal (25%) | **0.26s** (LV.2) |
| `bomber` (쌍발 중폭격기) | ST.1,ST.2,ST.3 | air | 780 | 20 | 72 | 800 | `hover_strafe` | type=fan_spread / 각도[-24,-12,0,12,24] (5발) / CD 1.12s / 탄속 215 / 홀짝교대 | medal (100%) | **3.22s** (LV.2) |
| `transport` (보급 수송기) | ST.1,ST.2,ST.3,ST.4,ST.5 | air | 160 | 16 | 82 | 500 | `straight` | 없음 (접촉/자폭형) | power (100%) | **0.66s** (LV.2) |
| `turret` (연안 대공 포대) | ST.1 | ground | 135 | 12 | 0 | 300 | `ground_scroll` | type=aimed_spread / 각도[-13,0,13] (3발) / CD 1.28s / 탄속 220 / 홀짝교대 | medal (85%) | **0.56s** (LV.2) |
| `gunboat` (해상 경비정) | ST.1 | ground | 165 | 14 | 14 | 350 | `sea_cruise` | type=aimed_single / CD 1.18s / 탄속 260 | medal (60%) | **0.68s** (LV.2) |
| `destroyer` (호위 구축함) | ST.1,ST.4 | ground | 1150 | 22 | -10 | 1400 | `sea_cruise` | type=ring_and_aim / 링10발 / CD 1.32s / 탄속 205 / 리드샷(0.22) | medal (100%) | **4.74s** (LV.2) |
| `aa_tank` (대공 전차) | ST.2 | ground | 195 | 14 | 0 | 420 | `ground_scroll` | type=aimed_spread / 각도[-16,0,16] (3발) / CD 1.2s / 탄속 230 / 홀짝교대 | medal (80%) | **0.61s** (LV.3) |
| `rail_turret` (선로 이동 포대) | ST.2 | ground | 290 | 15 | 100 | 620 | `rail_slide` | type=straight_burst / 3발 / CD 1.12s / 탄속 295 | medal (90%) | **0.91s** (LV.3) |
| `desert_ace` (사막 고속 요격기) | ST.2,ST.3,ST.4,ST.5 | air | 74 | 12 | 225 | 360 | `side_swoop` | type=aimed_burst / 2발 / 탄속 295 / 리드샷(0.28) | medal (35%) | **0.23s** (LV.3) |
| `ace_interceptor` (정예 에이스 편대) | ST.3,ST.4,ST.5 | air | 95 | 13 | 235 | 520 | `ace_sweep` | type=aimed_needle_spread / 각도[-14,0,14] (3발) / CD 0.98s / 탄속 305 / 리드샷(0.25) / 홀짝교대 | medal (45%) | **0.24s** (LV.4) |
| `sky_cruiser` (공중 호위 순양기) | ST.3,ST.5 | air | 1380 | 24 | 68 | 1800 | `hover_strafe` | type=ring_and_fan / 각도[-28,-14,0,14,28] (5발) / 링12발 / CD 1.12s / 탄속 225 / 홀짝교대 | medal (100%) | **3.51s** (LV.4) |
| `oil_tank` (연료 저장 탱크) | ST.1,ST.2 | ground | 70 | 14 | 0 | 400 | `ground_scroll` | 없음 (접촉/자폭형) | medal (100%) | **0.29s** (LV.2) |
| `supply_bunker` (야전 보급 창고) | ST.1,ST.2 | ground | 110 | 16 | 0 | 600 | `ground_scroll` | 없음 (접촉/자폭형) | medal (100%) | **0.45s** (LV.2) |
| `sub_carrier` (KRAKEN SUB-CARRIER) **[중보스]** | ST.1 | ground | 2450 | 28 | 62 | 4500 | `hover_strafe` | type=ring_and_fan / 각도[-30,-15,0,15,30] (5발) / 링12발 / CD 1.08s / 탄속 220 / 홀짝교대 | power (100%) | **10.1s** (LV.2) |
| `armored_vanguard` (IRON VANGUARD) **[중보스]** | ST.2 | ground | 2950 | 28 | 78 | 5500 | `rail_slide` | type=ring_and_aim / 링12발 / CD 1.04s / 탄속 230 / 리드샷(0.25) | bomb (100%) | **9.25s** (LV.3) |
| `crimson_ace` (RED BARON ACE) **[중보스]** | ST.3 | air | 3450 | 24 | 205 | 6800 | `ace_sweep` | type=aimed_needle_spread / 각도[-24,-12,0,12,24] (5발) / CD 0.74s / 탄속 295 / 리드샷(0.25) / 홀짝교대 | power_or_bomb (100%) | **8.78s** (LV.4) |
| `ice_corvette` (쇄빙 초계함) | ST.4 | ground | 260 | 15 | 8 | 520 | `sea_cruise` | type=aimed_spread / 각도[-18,0,18] (3발) / CD 1.15s / 탄속 240 / 홀짝교대 | medal (80%) | **0.66s** (LV.4) |
| `night_bomber` (야간 스텔스 폭격기) | ST.4 | air | 1050 | 21 | 78 | 1150 | `hover_strafe` | type=ring_and_aim / 링12발 / CD 1.08s / 탄속 225 / 리드샷(0.25) | medal (100%) | **2.67s** (LV.4) |
| `sea_mine` (부유 기뢰) | ST.4 | ground | 65 | 13 | 0 | 480 | `ground_scroll` | 없음 (접촉/자폭형) | medal (100%) | **0.17s** (LV.4) |
| `frost_cruiser` (FROST AEGIS) **[중보스]** | ST.4 | ground | 3850 | 29 | 56 | 7800 | `hover_strafe` | type=ring_and_fan / 각도[-30,-15,0,15,30] (5발) / 링14발 / CD 1s / 탄속 235 / 홀짝교대 | power_or_bomb (100%) | **9.79s** (LV.4) |
| `orbital_drone` (궤도 레이저 드론) | ST.5 | air | 115 | 13 | 235 | 640 | `ace_sweep` | type=aimed_needle_spread / 각도[-16,0,16] (3발) / CD 0.9s / 탄속 320 / 리드샷(0.3) / 홀짝교대 | medal (55%) | **0.29s** (LV.4) |
| `heavy_gunship` (성층권 중장갑 건십) | ST.5 | air | 1550 | 25 | 66 | 2200 | `hover_strafe` | type=ring_and_fan / 각도[-32,-16,0,16,32] (5발) / 링14발 / CD 1.04s / 탄속 235 / 홀짝교대 | medal (100%) | **3.94s** (LV.4) |
| `eclipse_guard` (ECLIPSE SENTINEL) **[중보스]** | ST.5 | air | 4350 | 27 | 198 | 9500 | `ace_sweep` | type=ring_and_fan / 각도[-28,-14,0,14,28] (5발) / 링14발 / CD 0.9s / 탄속 245 / 홀짝교대 | bomb (100%) | **11.07s** (LV.4) |

## 5. 스테이지 타임라인 & 공백/드롭 분석

### 5.1 스테이지 요약 및 드롭·공백·과밀 비교
| 스테이지 | ID / 배경 테마 | `bossTime` | 웨이브 수 | 확정 `P` | 확정 `B` | 확정 금괴 | MAX 파워 도달 시점 | 2.5s+ 활성 공백 | 2.5s+ 스폰 간격(속공 시 체감 공백) | 최대 과밀 시점 (동시 적 / 추정 탄수) |
|---|---|---:|---:|---:|---:|---:|---:|---|---|---|
| **ST.1** STAGE 1 · 산호초 해협 | `coral_strait` / `sea` | 72s | 34 | 4 | 1 | 11 | 35.5s | 없음 | 69.2s~72s (2.8s, 보스 직전) | 56s (10기 / ~40탄: bomber×2+turret×2+fighter×6) |
| **ST.2** STAGE 2 · 붉은 사막 철도 | `red_canyon_rail` / `desert` | 78s | 36 | 3 | 2 | 13 | 70.6s | 없음 | 74.9s~78s (3.1s, 보스 직전) | 60s (11기 / ~46탄: bomber×2+fighter×6+aa_tank×3) |
| **ST.3** STAGE 3 · 석양의 성채 | `sunset_citadel` / `sunset` | 82s | 36 | 3 | 1 | 14 | 76.2s | 없음 | 없음 | 70s (11기 / ~58탄: bomber×2+ace_interceptor×5+desert_ace×4) |
| **ST.4** STAGE 4 · 극야의 빙해 | `arctic_night` / `arctic` | 84s | 37 | 3 | 1 | 23 | 77.2s | 없음 | 없음 | 71s (11기 / ~50탄: ice_corvette×2+ace_interceptor×5+desert_ace×4) |
| **ST.5** STAGE 5 · 성층권 이클립스 | `orbital_eclipse` / `orbital` | 86s | 37 | 3 | 2 | 15 | 79.4s | 없음 | 없음 | 71s (12기 / ~80탄: heavy_gunship×2+ace_interceptor×4+orbital_drone×6) |

### 5.2 STAGE 1: STAGE 1 · 산호초 해협 (`coral_strait`, 배경 `sea`, `bossTime = 72s`)
| 시간(s) | 적 ID | 수량 | 대형 | 편대/확정 드롭 |
|---:|---|---:|---|---|
| 1 | `fighter` | 5 | `diag_left` | medal |
| 3.3 | `gunboat` | 1 | `center` | - |
| 5 | `fighter` | 5 | `diag_right` | medal |
| 7.2 | `turret` | 2 | `flank_pair` | - |
| 8.8 | `transport` | 1 | `center` | power×1(개체확정) |
| 10.6 | `gunboat` | 2 | `flank_pair` | - |
| 12.8 | `interceptor` | 3 | `line_h` | - |
| 15 | `fighter` | 5 | `diag_left` | - |
| 17 | `turret` | 2 | `line_h` | - |
| 18.2 | `oil_tank` | 2 | `line_h` | medal×2(개체확정) |
| 19.6 | `fighter` | 6 | `v_shape` | medal |
| 21.8 | `gunboat` | 2 | `flank_pair` | - |
| 24 | `bomber` | 1 | `center` | medal×1(개체확정) |
| 26.2 | `interceptor` | 3 | `line_h` | - |
| 28.4 | `supply_bunker` | 1 | `center` | medal×1(개체확정) |
| 29.8 | `turret` | 2 | `flank_pair` | - |
| 31.4 | `transport` | 1 | `center` | power×1(개체확정) |
| 33.4 | `fighter` | 5 | `diag_right` | - |
| 35.5 | `sub_carrier` | 1 | `center` | power×1(개체확정) |
| 37.8 | `fighter` | 5 | `diag_left` | medal |
| 40.2 | `interceptor` | 2 | `flank_pair` | - |
| 42.6 | `turret` | 2 | `flank_pair` | - |
| 44.8 | `fighter` | 5 | `diag_right` | - |
| 46.8 | `interceptor` | 3 | `v_shape` | - |
| 49 | `gunboat` | 3 | `line_h` | - |
| 51.4 | `bomber` | 2 | `flank_pair` | medal×2(개체확정) |
| 53.8 | `turret` | 2 | `flank_pair` | - |
| 56 | `fighter` | 6 | `diag_right` | bomb |
| 58.3 | `interceptor` | 3 | `line_h` | - |
| 60.5 | `destroyer` | 1 | `center` | medal×1(개체확정) |
| 62.8 | `transport` | 1 | `center` | power×1(개체확정) |
| 64.8 | `gunboat` | 2 | `flank_pair` | - |
| 66.8 | `interceptor` | 4 | `line_h` | - |
| 69.2 | `fighter` | 6 | `v_shape` | - |

### 5.3 STAGE 2: STAGE 2 · 붉은 사막 철도 (`red_canyon_rail`, 배경 `desert`, `bossTime = 78s`)
| 시간(s) | 적 ID | 수량 | 대형 | 편대/확정 드롭 |
|---:|---|---:|---|---|
| 1 | `fighter` | 5 | `diag_left` | medal |
| 3.3 | `aa_tank` | 2 | `flank_pair` | - |
| 5.6 | `fighter` | 5 | `diag_right` | - |
| 7.8 | `desert_ace` | 3 | `side_left` | medal |
| 10.2 | `rail_turret` | 1 | `center` | - |
| 12.4 | `aa_tank` | 2 | `flank_pair` | - |
| 14.5 | `transport` | 1 | `center` | power×1(개체확정) |
| 16.6 | `interceptor` | 3 | `line_h` | - |
| 18.6 | `aa_tank` | 3 | `line_h` | - |
| 19.6 | `oil_tank` | 2 | `flank_pair` | medal×2(개체확정) |
| 21.5 | `desert_ace` | 4 | `side_right` | medal |
| 23.8 | `fighter` | 5 | `diag_left` | - |
| 25.8 | `rail_turret` | 2 | `flank_pair` | - |
| 28 | `bomber` | 1 | `center` | medal×1(개체확정) |
| 30.2 | `aa_tank` | 2 | `flank_pair` | - |
| 32 | `supply_bunker` | 1 | `center` | medal×1(개체확정) |
| 33.6 | `fighter` | 6 | `v_shape` | medal |
| 35.8 | `desert_ace` | 3 | `side_left` | - |
| 37.6 | `transport` | 1 | `center` | power×1(개체확정) |
| 39.6 | `armored_vanguard` | 1 | `center` | bomb×1(개체확정) |
| 42 | `interceptor` | 3 | `line_h` | - |
| 44.4 | `aa_tank` | 2 | `flank_pair` | - |
| 46.6 | `oil_tank` | 2 | `flank_pair` | medal×2(개체확정) |
| 48 | `rail_turret` | 2 | `flank_pair` | - |
| 50.2 | `desert_ace` | 4 | `side_left` | bomb |
| 52.6 | `aa_tank` | 2 | `flank_pair` | - |
| 54.8 | `bomber` | 2 | `flank_pair` | medal×2(개체확정) |
| 57.2 | `fighter` | 6 | `v_shape` | - |
| 59.5 | `aa_tank` | 3 | `line_h` | - |
| 61.8 | `desert_ace` | 4 | `side_right` | medal |
| 64.2 | `interceptor` | 3 | `v_shape` | - |
| 66.5 | `rail_turret` | 2 | `flank_pair` | - |
| 68.8 | `aa_tank` | 2 | `flank_pair` | - |
| 70.6 | `transport` | 1 | `center` | power×1(개체확정) |
| 72.5 | `interceptor` | 4 | `v_shape` | - |
| 74.9 | `desert_ace` | 4 | `side_left` | - |

### 5.4 STAGE 3: STAGE 3 · 석양의 성채 (`sunset_citadel`, 배경 `sunset`, `bossTime = 82s`)
| 시간(s) | 적 ID | 수량 | 대형 | 편대/확정 드롭 |
|---:|---|---:|---|---|
| 1 | `ace_interceptor` | 3 | `diag_left` | medal |
| 3.4 | `fighter` | 5 | `v_shape` | - |
| 5.5 | `ace_interceptor` | 3 | `diag_right` | medal |
| 7.8 | `transport` | 1 | `center` | power×1(개체확정) |
| 9.8 | `interceptor` | 3 | `line_h` | - |
| 12 | `desert_ace` | 4 | `side_left` | medal |
| 14.3 | `ace_interceptor` | 3 | `diag_right` | - |
| 16.5 | `sky_cruiser` | 1 | `center` | medal×1(개체확정) |
| 18.8 | `desert_ace` | 3 | `side_right` | - |
| 21.2 | `fighter` | 6 | `v_shape` | medal |
| 23.6 | `interceptor` | 3 | `flank_pair` | - |
| 26 | `ace_interceptor` | 4 | `line_h` | - |
| 28.4 | `fighter` | 5 | `diag_left` | - |
| 30.6 | `bomber` | 2 | `flank_pair` | medal×2(개체확정) |
| 33 | `ace_interceptor` | 3 | `diag_right` | - |
| 35.2 | `desert_ace` | 4 | `side_right` | medal |
| 37.5 | `interceptor` | 3 | `v_shape` | - |
| 39.2 | `transport` | 1 | `center` | power×1(개체확정) |
| 41.2 | `crimson_ace` | 1 | `center` | power_or_bomb×1(개체확정) |
| 43.6 | `fighter` | 5 | `diag_right` | - |
| 46 | `ace_interceptor` | 4 | `diag_left` | bomb |
| 48.4 | `desert_ace` | 3 | `side_right` | - |
| 50.8 | `sky_cruiser` | 1 | `center` | medal×1(개체확정) |
| 53.2 | `ace_interceptor` | 3 | `diag_left` | - |
| 55.6 | `interceptor` | 4 | `v_shape` | - |
| 58 | `fighter` | 6 | `diag_right` | - |
| 60.2 | `desert_ace` | 4 | `side_left` | medal |
| 62.6 | `bomber` | 2 | `flank_pair` | medal×2(개체확정) |
| 65 | `interceptor` | 4 | `line_h` | - |
| 67.4 | `ace_interceptor` | 5 | `v_shape` | medal |
| 69.8 | `desert_ace` | 4 | `side_right` | - |
| 72 | `sky_cruiser` | 1 | `center` | medal×1(개체확정) |
| 74.4 | `ace_interceptor` | 3 | `diag_left` | - |
| 76.2 | `transport` | 1 | `center` | power×1(개체확정) |
| 77.8 | `ace_interceptor` | 4 | `line_h` | - |
| 79.8 | `desert_ace` | 4 | `side_left` | - |

### 5.5 STAGE 4: STAGE 4 · 극야의 빙해 (`arctic_night`, 배경 `arctic`, `bossTime = 84s`)
| 시간(s) | 적 ID | 수량 | 대형 | 편대/확정 드롭 |
|---:|---|---:|---|---|
| 1 | `interceptor` | 4 | `diag_left` | medal |
| 3.4 | `ice_corvette` | 2 | `flank_pair` | - |
| 5.8 | `fighter` | 6 | `diag_right` | - |
| 8.2 | `sea_mine` | 3 | `line_h` | medal×3(개체확정) |
| 10.2 | `interceptor` | 3 | `v_shape` | - |
| 12 | `transport` | 1 | `center` | power×1(개체확정) |
| 14.2 | `night_bomber` | 1 | `center` | medal×1(개체확정) |
| 16.5 | `ice_corvette` | 2 | `flank_pair` | - |
| 18.6 | `desert_ace` | 3 | `side_right` | - |
| 20.6 | `ace_interceptor` | 4 | `side_left` | medal |
| 23 | `ice_corvette` | 3 | `line_h` | - |
| 25.4 | `interceptor` | 4 | `diag_right` | - |
| 27.6 | `sea_mine` | 2 | `flank_pair` | medal×2(개체확정) |
| 29.8 | `night_bomber` | 2 | `flank_pair` | medal×2(개체확정) |
| 32.2 | `ice_corvette` | 2 | `flank_pair` | - |
| 34.6 | `desert_ace` | 4 | `side_right` | medal |
| 37 | `ace_interceptor` | 3 | `diag_left` | - |
| 39 | `transport` | 1 | `center` | power×1(개체확정) |
| 40.6 | `sea_mine` | 3 | `line_h` | medal×3(개체확정) |
| 42.2 | `frost_cruiser` | 1 | `center` | power_or_bomb×1(개체확정) |
| 44.6 | `interceptor` | 4 | `diag_left` | - |
| 47 | `ace_interceptor` | 4 | `diag_right` | bomb |
| 49.4 | `ice_corvette` | 2 | `flank_pair` | - |
| 51.8 | `sea_mine` | 3 | `line_h` | medal×3(개체확정) |
| 54 | `desert_ace` | 4 | `side_left` | - |
| 56.2 | `ice_corvette` | 2 | `flank_pair` | - |
| 58.6 | `night_bomber` | 2 | `flank_pair` | medal×2(개체확정) |
| 61 | `ace_interceptor` | 4 | `line_h` | - |
| 63.4 | `destroyer` | 1 | `center` | medal×1(개체확정) |
| 65.8 | `ice_corvette` | 2 | `flank_pair` | - |
| 68.2 | `ace_interceptor` | 5 | `v_shape` | medal |
| 70.6 | `desert_ace` | 4 | `side_right` | - |
| 73 | `night_bomber` | 2 | `flank_pair` | medal×2(개체확정) |
| 75.4 | `ice_corvette` | 2 | `flank_pair` | - |
| 77.2 | `transport` | 1 | `center` | power×1(개체확정) |
| 79.4 | `interceptor` | 4 | `line_h` | - |
| 81.8 | `ace_interceptor` | 4 | `v_shape` | - |

### 5.6 STAGE 5: STAGE 5 · 성층권 이클립스 (`orbital_eclipse`, 배경 `orbital`, `bossTime = 86s`)
| 시간(s) | 적 ID | 수량 | 대형 | 편대/확정 드롭 |
|---:|---|---:|---|---|
| 1 | `orbital_drone` | 4 | `diag_left` | medal |
| 3.4 | `ace_interceptor` | 3 | `line_h` | - |
| 5.6 | `orbital_drone` | 4 | `diag_right` | medal |
| 7.8 | `desert_ace` | 4 | `side_left` | - |
| 9.8 | `transport` | 1 | `center` | power×1(개체확정) |
| 12 | `heavy_gunship` | 1 | `center` | medal×1(개체확정) |
| 14.4 | `orbital_drone` | 4 | `diag_left` | - |
| 16.8 | `ace_interceptor` | 4 | `v_shape` | medal |
| 19.2 | `desert_ace` | 4 | `side_right` | - |
| 21.4 | `interceptor` | 4 | `line_h` | - |
| 23.6 | `orbital_drone` | 5 | `side_left` | medal |
| 26 | `ace_interceptor` | 4 | `diag_right` | - |
| 28.2 | `heavy_gunship` | 2 | `flank_pair` | medal×2(개체확정) |
| 30.6 | `orbital_drone` | 4 | `v_shape` | - |
| 33 | `orbital_drone` | 5 | `side_right` | medal |
| 35.4 | `ace_interceptor` | 4 | `line_h` | - |
| 37.8 | `sky_cruiser` | 1 | `center` | medal×1(개체확정) |
| 40 | `orbital_drone` | 4 | `diag_left` | - |
| 41.8 | `transport` | 1 | `center` | power×1(개체확정) |
| 44 | `eclipse_guard` | 1 | `center` | bomb×1(개체확정) |
| 46.4 | `ace_interceptor` | 4 | `diag_right` | - |
| 48.8 | `orbital_drone` | 4 | `diag_left` | bomb |
| 51.2 | `desert_ace` | 4 | `side_right` | - |
| 53.6 | `heavy_gunship` | 1 | `center` | medal×1(개체확정) |
| 56 | `orbital_drone` | 4 | `line_h` | - |
| 58.4 | `ace_interceptor` | 5 | `v_shape` | medal |
| 60.8 | `orbital_drone` | 4 | `side_left` | - |
| 63.2 | `interceptor` | 4 | `line_h` | - |
| 65.5 | `heavy_gunship` | 2 | `flank_pair` | medal×2(개체확정) |
| 67.9 | `ace_interceptor` | 4 | `diag_left` | - |
| 70.3 | `orbital_drone` | 6 | `v_shape` | medal |
| 72.7 | `desert_ace` | 4 | `side_right` | - |
| 75.1 | `sky_cruiser` | 1 | `center` | medal×1(개체확정) |
| 77.5 | `orbital_drone` | 4 | `diag_right` | - |
| 79.4 | `transport` | 1 | `center` | power×1(개체확정) |
| 81.4 | `orbital_drone` | 4 | `line_h` | - |
| 83.6 | `ace_interceptor` | 5 | `v_shape` | - |

## 6. 보스 전체 스펙 & 교전 시간·공정성 검증

- **공통 전환 규칙 (`combat.js`):** 1페이즈→2페이즈 전환 시 무적 `1.25s` + 잔여 부위 일괄 폭파 + 전체 적탄 별 변환 소거(`clearEnemyBullets(..., true)`). 양쪽 부위 모두 파괴 시 체력 비율과 무관하게 즉시 2페이즈 돌입. (부위 피격 시 본체 HP도 `65%` 연동 감소)
- **Stage 5 최종 보스 3페이즈 (`enterBossPhase3`):** `hp <= maxHp × 0.28` 도달 시 무적 `1.4s` + 전체 적탄 별 변환 소거 후 `FINAL ECLIPSE` 패턴 돌입.
- **회피 공정성 검증 기준:** 가장 느린 기체 **포트리스-B** (`fortress`, `moveSpeed = 205 px/s`, `hitboxRadius = 5.2 px`)가 예고선(`telegraph`) 동안 이동 가능한 거리 vs `레이저 반폭 + 히트박스`.

### 6.1 IRON DREADNOUGHT (`iron_dreadnought`)
- **총 HP:** `11,200` | **점수:** `12,000` | **2페이즈 전환:** `hp ≤ 55%` 또는 양 부위 파괴
- **1페이즈 부위:**
  - **좌현 주포**: HP `2700`, 파괴 점수 `2500`, 드롭 `medal`, 공격: type=aimed_fan / 각도[-16,0,16] (3발) / CD 1.25s / 탄속 230 / 홀짝교대
  - **우현 주포**: HP `2700`, 파괴 점수 `2500`, 드롭 `medal`, 공격: type=aimed_fan / 각도[-16,0,16] (3발) / CD 1.25s / 탄속 230 / 홀짝교대
- **2페이즈 패턴** (`moveSpeed=68`, `patternInterval=1.12s`):
  - `spiral_burst`: {"type":"spiral_burst","count":14,"spinDeg":14,"repeat":5,"delay":0.21,"speed":210,"radius":4,"color":"#ef4444"}
  - `center_cannon`: {"type":"center_cannon","telegraph":0.72,"duration":0.95,"width":44}
  - `aimed_barrage`: {"type":"aimed_barrage","angles":[-24,-12,0,12,24],"repeat":4,"delay":0.19,"speed":280,"radius":3.5,"color":"#38bdf8","alternateEvenOdd":true,"lead":0.22}
- **기체별 예상 교전 시간 (MAX LV.4 합산 DPS × 명중률 75%, 페이즈 전환 무적 포함):**
  | 기체 | 1페이즈 | 2페이즈 | 3페이즈 | **총 교전 시간** |
  |---|---:|---:|---:|---:|
  | 팔콘-P (`falcon`) | 16.7s | 20.4s | - | **38.3s** |
  | 스핏-Z (`spit`) | 17.3s | 21.1s | - | **39.7s** |
  | 포트리스-B (`fortress`) | 17.3s | 21.1s | - | **39.7s** |
  | 발키리-X (`valkyrie`) | 15.6s | 19.1s | - | **36s** |
- **레이저 회피 공정성 검증 (`포트리스-B` 기준):**
  - [P2] `center_cannon` (폭 `44px`, 예고 `0.72s`, 지속 `0.95s`): 필요 탈출 거리 `27.2px` vs 이동 가능 거리 `147.6px` → **회피 가능** (여유 `+120.4px`)

### 6.2 IRON LOCOMOTIVE (`armored_train`)
- **총 HP:** `12,200` | **점수:** `16,000` | **2페이즈 전환:** `hp ≤ 55%` 또는 양 부위 파괴
- **1페이즈 부위:**
  - **좌측 포탑 객차**: HP `3000`, 파괴 점수 `3200`, 드롭 `medal`, 공격: type=car_barrage / 각도[-13,0,13] (3발) / 링8발 / CD 1.32s / 탄속 230 / 홀짝교대
  - **우측 포탑 객차**: HP `3000`, 파괴 점수 `3200`, 드롭 `medal`, 공격: type=car_barrage / 각도[-13,0,13] (3발) / 링8발 / CD 1.32s / 탄속 230 / 홀짝교대
- **2페이즈 패턴** (`moveSpeed=78`, `patternInterval=1.08s`):
  - `center_cannon`: {"type":"center_cannon","telegraph":0.7,"duration":0.95,"width":46}
  - `side_fans`: {"type":"side_fans","offsetsX":[-68,68],"angles":[-24,-12,0,12,24],"repeat":3,"delay":0.26,"speed":230,"radius":4,"color":"#f97316","alternateEvenOdd":true}
  - `aimed_barrage`: {"type":"aimed_barrage","angles":[-20,-10,0,10,20],"repeat":4,"delay":0.16,"speed":295,"radius":3.5,"color":"#ef4444","alternateEvenOdd":true,"lead":0.25}
- **기체별 예상 교전 시간 (MAX LV.4 합산 DPS × 명중률 75%, 페이즈 전환 무적 포함):**
  | 기체 | 1페이즈 | 2페이즈 | 3페이즈 | **총 교전 시간** |
  |---|---:|---:|---:|---:|
  | 팔콘-P (`falcon`) | 18.2s | 22.3s | - | **41.8s** |
  | 스핏-Z (`spit`) | 18.8s | 23s | - | **43s** |
  | 포트리스-B (`fortress`) | 18.8s | 23s | - | **43s** |
  | 발키리-X (`valkyrie`) | 17s | 20.8s | - | **39s** |
- **레이저 회피 공정성 검증 (`포트리스-B` 기준):**
  - [P2] `center_cannon` (폭 `46px`, 예고 `0.7s`, 지속 `0.95s`): 필요 탈출 거리 `28.2px` vs 이동 가능 거리 `143.5px` → **회피 가능** (여유 `+115.3px`)

### 6.3 VALKYRIE FORTRESS (`sky_citadel`)
- **총 HP:** `13,200` | **점수:** `25,000` | **2페이즈 전환:** `hp ≤ 50%` 또는 양 부위 파괴
- **1페이즈 부위:**
  - **좌측 제트 엔진**: HP `3300`, 파괴 점수 `4000`, 드롭 `medal`, 공격: type=engine_barrage / 각도[-14,0,14] (3발) / 링10발 / CD 1.22s / 탄속 235 / 홀짝교대
  - **우측 제트 엔진**: HP `3300`, 파괴 점수 `4000`, 드롭 `medal`, 공격: type=engine_barrage / 각도[-14,0,14] (3발) / 링10발 / CD 1.22s / 탄속 235 / 홀짝교대
- **2페이즈 패턴** (`moveSpeed=72`, `patternInterval=1.02s`):
  - `cross_spiral`: {"type":"cross_spiral","count":12,"spinDeg":16,"repeat":5,"delay":0.21,"speed":210,"radius":3.8,"colorA":"#ef4444","colorB":"#facc15"}
  - `twin_cannon`: {"type":"twin_cannon","offsetsX":[-86,86],"telegraph":0.74,"duration":0.95,"width":44}
  - `ace_barrage`: {"type":"ace_barrage","angles":[-18,-6,6,18],"repeat":5,"delay":0.14,"speed":305,"radius":3.5,"color":"#38bdf8","alternateEvenOdd":true,"lead":0.28}
- **기체별 예상 교전 시간 (MAX LV.4 합산 DPS × 명중률 75%, 페이즈 전환 무적 포함):**
  | 기체 | 1페이즈 | 2페이즈 | 3페이즈 | **총 교전 시간** |
  |---|---:|---:|---:|---:|
  | 팔콘-P (`falcon`) | 21.9s | 21.9s | - | **45s** |
  | 스핏-Z (`spit`) | 22.6s | 22.6s | - | **46.5s** |
  | 포트리스-B (`fortress`) | 22.6s | 22.6s | - | **46.5s** |
  | 발키리-X (`valkyrie`) | 20.5s | 20.5s | - | **42.3s** |
- **레이저 회피 공정성 검증 (`포트리스-B` 기준):**
  - [P2] `twin_cannon` (폭 `44px`, 예고 `0.74s`, 지속 `0.95s`): 필요 탈출 거리 `27.2px` vs 이동 가능 거리 `151.7px` → **회피 가능** (여유 `+124.5px`)

### 6.4 LEVIATHAN SUB (`leviathan_sub`)
- **총 HP:** `13,800` | **점수:** `32,000` | **2페이즈 전환:** `hp ≤ 52%` 또는 양 부위 파괴
- **1페이즈 부위:**
  - **좌현 미사일 사일로**: HP `3500`, 파괴 점수 `4800`, 드롭 `medal`, 공격: type=engine_barrage / 각도[-16,0,16] (3발) / 링10발 / CD 1.18s / 탄속 240 / 홀짝교대
  - **우현 미사일 사일로**: HP `3500`, 파괴 점수 `4800`, 드롭 `medal`, 공격: type=engine_barrage / 각도[-16,0,16] (3발) / 링10발 / CD 1.18s / 탄속 240 / 홀짝교대
- **2페이즈 패턴** (`moveSpeed=70`, `patternInterval=0.98s`):
  - `cross_spiral`: {"type":"cross_spiral","count":14,"spinDeg":15,"repeat":5,"delay":0.2,"speed":220,"radius":3.8,"colorA":"#38bdf8","colorB":"#facc15"}
  - `center_cannon`: {"type":"center_cannon","telegraph":0.7,"duration":1,"width":48}
  - `ace_barrage`: {"type":"ace_barrage","angles":[-24,-12,0,12,24],"repeat":5,"delay":0.14,"speed":310,"radius":3.5,"color":"#f43f5e","alternateEvenOdd":true,"lead":0.28}
- **기체별 예상 교전 시간 (MAX LV.4 합산 DPS × 명중률 75%, 페이즈 전환 무적 포함):**
  | 기체 | 1페이즈 | 2페이즈 | 3페이즈 | **총 교전 시간** |
  |---|---:|---:|---:|---:|
  | 팔콘-P (`falcon`) | 22s | 23.8s | - | **47s** |
  | 스핏-Z (`spit`) | 22.7s | 24.6s | - | **48.5s** |
  | 포트리스-B (`fortress`) | 22.7s | 24.6s | - | **48.5s** |
  | 발키리-X (`valkyrie`) | 20.6s | 22.3s | - | **44.2s** |
- **레이저 회피 공정성 검증 (`포트리스-B` 기준):**
  - [P2] `center_cannon` (폭 `48px`, 예고 `0.7s`, 지속 `1s`): 필요 탈출 거리 `29.2px` vs 이동 가능 거리 `143.5px` → **회피 가능** (여유 `+114.3px`)

### 6.5 ECLIPSE EMPEROR (`eclipse_emperor`)
- **총 HP:** `14,800` | **점수:** `50,000` | **2페이즈 전환:** `hp ≤ 62%` 또는 양 부위 파괴 | **3페이즈 전환:** `hp ≤ 28%`
- **1페이즈 부위:**
  - **좌현 궤도 주포**: HP `3700`, 파괴 점수 `5500`, 드롭 `medal`, 공격: type=engine_barrage / 각도[-16,0,16] (3발) / 링12발 / CD 1.12s / 탄속 245 / 홀짝교대
  - **우현 궤도 주포**: HP `3700`, 파괴 점수 `5500`, 드롭 `medal`, 공격: type=engine_barrage / 각도[-16,0,16] (3발) / 링12발 / CD 1.12s / 탄속 245 / 홀짝교대
- **2페이즈 패턴** (`moveSpeed=76`, `patternInterval=0.96s`):
  - `cross_spiral`: {"type":"cross_spiral","count":14,"spinDeg":15,"repeat":5,"delay":0.19,"speed":220,"radius":3.8,"colorA":"#c084fc","colorB":"#38bdf8"}
  - `twin_cannon`: {"type":"twin_cannon","offsetsX":[-76,76],"telegraph":0.7,"duration":0.95,"width":42}
  - `ace_barrage`: {"type":"ace_barrage","angles":[-24,-12,0,12,24],"repeat":5,"delay":0.13,"speed":315,"radius":3.5,"color":"#facc15","alternateEvenOdd":true,"lead":0.3}
- **3페이즈 패턴** (`moveSpeed=88`, `patternInterval=0.84s`):
  - `cross_spiral`: {"type":"cross_spiral","count":16,"spinDeg":13,"repeat":6,"delay":0.18,"speed":230,"radius":3.8,"colorA":"#ef4444","colorB":"#fde047"}
  - `center_cannon`: {"type":"center_cannon","telegraph":0.66,"duration":0.9,"width":52}
  - `side_fans`: {"type":"side_fans","offsetsX":[-74,74],"angles":[-30,-15,0,15,30],"repeat":3,"delay":0.2,"speed":240,"radius":3.8,"color":"#c084fc","alternateEvenOdd":true}
  - `ace_barrage`: {"type":"ace_barrage","angles":[-26,-13,0,13,26],"repeat":5,"delay":0.12,"speed":325,"radius":3.5,"color":"#38bdf8","alternateEvenOdd":true,"lead":0.32}
- **기체별 예상 교전 시간 (MAX LV.4 합산 DPS × 명중률 75%, 페이즈 전환 무적 포함):**
  | 기체 | 1페이즈 | 2페이즈 | 3페이즈 | **총 교전 시간** |
  |---|---:|---:|---:|---:|
  | 팔콘-P (`falcon`) | 18.7s | 16.7s | 13.8s | **51.9s** |
  | 스핏-Z (`spit`) | 19.3s | 17.3s | 14.2s | **53.4s** |
  | 포트리스-B (`fortress`) | 19.3s | 17.2s | 14.2s | **53.4s** |
  | 발키리-X (`valkyrie`) | 17.5s | 15.6s | 12.9s | **48.6s** |
- **레이저 회피 공정성 검증 (`포트리스-B` 기준):**
  - [P2] `twin_cannon` (폭 `42px`, 예고 `0.7s`, 지속 `0.95s`): 필요 탈출 거리 `26.2px` vs 이동 가능 거리 `143.5px` → **회피 가능** (여유 `+117.3px`)
  - [P3] `center_cannon` (폭 `52px`, 예고 `0.66s`, 지속 `0.9s`): 필요 탈출 거리 `31.2px` vs 이동 가능 거리 `135.3px` → **회피 가능** (여유 `+104.1px`)

## 7. 비주얼·사운드·조작·UI 현재 상태

### 7.1 BGM & SFX 현황 (`audio.js`)
- **BGM 트랙 목록 (9종, Web Audio FM 신스 64스텝 루프):**
  | 트랙 키 | BPM | 전환 타이밍 |
  |---|---:|---|
  | `select` | 128 | 기체 선택 격납고 진입 시 |
  | `stage1` | 140 | Stage 1 출격 시 |
  | `stage2` | 132 | Stage 2 진입 시 |
  | `stage3` | 154 | Stage 3 진입 시 |
  | `stage4` | 142 | Stage 4 진입 시 |
  | `stage5` | 160 | Stage 5 진입 시 |
  | `boss` | 148 | Stage 1·2·4 보스전 진입 시 |
  | `final_boss` | 162 | Stage 3 보스전 진입 시 |
  | `true_boss` | 168 | Stage 5 최종 보스전 진입 시 |
- **SFX 목록 (31종):** `playUi`, `playCoin`, `playCursor`, `playConfirm`, `playTick`, `playTally`, `playContinue`, `playGraze`, `playExtend`, `playStarPickup`, `playTechnicalBonus`, `playLightning`, `playHyperStart`, `playBossTransform`, `playRadioBeep`, `playMedalUnlock`, `playRespawn`, `playShoot`, `playHit`, `playExplosion`, `playPowerUp`, `playBombPickup`, `playMedal`, `playChargeReady`, `playChargeShot`, `playBomb`, `playPlayerHit`, `playWarning`, `playBossPhase`, `playStageClear`, `playGameOver`.
- **음소거 / BGM·SFX 분리 제어:** `완료` — 전체 음소거(`toggleMute`)와 별개로 BGM(`BGM_KEY`) 및 SFX(`SFX_KEY`) 독립 토글을 일시정지 메뉴 및 데스크톱 캐비닛 DIP 스위치에서 제공.

### 7.2 시각·조작·UI 현재 구성
- **모바일 세로 전체화면 적용:** 모바일 세로 모드(`max-width: 819px` & `orientation: portrait`)에서 `#game-wrap`을 `100vw × 100dvh`로 확장하고, `renderer.js` `resize()`가 `CFG.width = 360` 고정 하에 `CFG.height`를 `640~900`으로 동적 산출해 1:1 정사각 픽셀 비율 유지. HUD/오버레이는 `env(safe-area-inset-top/bottom)`으로 노치·제스처 바 회피.
- **데스크톱 캐비닛 UI:** `820px × 620px` 이상 화면에서 마키 간판, 좌측 조작/스코어링 가이드, 우측 코인 투입구 & DIP 스위치(CRT/BGM/SFX/AUTO-BOMB/RADIO) 표시.
- **화면 흐름 (8개 상태):** 앱 스플래시(`#app-splash`) → 어트랙트 타이틀(`#screen-attract`, 키아트 배경 + TOP 5 랭킹 순환 + 훈장 도감 모달) → 기체 선택 격납고(`#screen-select`, 4기체·3스킨·ARCADE/RUSH/PRAC 모드·NORMAL/ACE) → 인게임(`#hud` + `#hud-bottom` + 보스바 + 무전 배너 + 훈장 토스트) → 일시정지(`#screen-pause`, BGM/SFX/CRT/AUTO-BOMB/RADIO/TOUCH MODE/SENS 설정) → 스테이지 클리어 정산(`#screen-clear`) → 10초 컨티뉴(`#screen-continue`) → TOP 5 이니셜 등록(`#screen-name-entry`) → 게임 오버(`#screen-gameover`).
- **조작 방식:** 키보드(방향키/WASD, SHIFT 저속, X/Z 차지·하이퍼, SPACE 폭탄, 5/C 코인, 1/ENTER 스타트, P/ESC 일시정지), 게임패드 지원, 모바일 터치(상대 드래그 / 오프셋 추종 모드 선택, 감도 3단계, 드래그 중 두 번째 손가락 탭으로 차지/하이퍼 즉시 발동).

## 8. 코드 점검 메모 (버그·위험 요소·체감 이슈)

### 8.1 잠재 버그 · 미사용 키 · 기술 위험 요소
1. **폭탄 실제 피해량이 표기 `bomb.dmg`보다 +12.5%~+14.3% 높음 (`combat.js` `updateBombs`):** `tickTimer`가 `0`으로 시작하고 `ticks = Math.floor(duration / 0.25)`로 틱당 피해량을 나눈 뒤 `t=0` 프레임에 즉시 1틱을 주고 `0.25s`마다 반복하므로, 예컨대 `duration=2.0s` 폭탄은 8틱이 아니라 총 9틱(`112.5%`)이 들어갑니다.
2. **보스 부위 2개 파괴 시 HP와 무관하게 2페이즈 조기 진입 (`combat.js` `damageBoss`):** 부위 피격 시 본체 HP가 `65%`만 연동 감소하므로, ST.1 보스(`maxHp=11200`, 부위 2500×2)의 양 주포를 먼저 파괴하면 본체 HP가 `7,950 (71%)`인 상태에서 2페이즈가 열려 오히려 2페이즈 체력이 길어지는 현상이 생깁니다.
3. **미사용 레거시 데이터 (`data.js`):** `GAME_DATA.PALETTE` 및 `GAME_DATA.SPRITES`(16개 도트 매트릭스)는 `renderer.js`가 프로시저럴 HiDPI 렌더링으로 전환된 이후 코드 어디에서도 참조되지 않아 파일 용량만 차지하고 있습니다. `EXTERNAL_SPRITES`도 현재 빈 객체(`{}`)입니다.
4. **잔여 숨김 DOM (`index.html` / `engine.js`):** 모바일 세로 전체화면 적용으로 `.mobile-thumb-pad`가 `display: none` 상태이지만, HTML 요소와 `engine.js`의 `hidden` 토글 코드는 하위 호환용으로 남아 있습니다.
5. **버전 표기 불일치:** `index.html` 타이틀/마키는 `v1.6`, `data.js` 주석은 `v2.0`, `sw.js` 캐시는 `v1.8`로 혼재되어 있습니다.
6. **모바일 프레임·터치 주의 지점:** `shadowBlur`·다중 그라데이션·CRT 오버레이가 동시 활성화된 상태에서 Stage 5 피크 구간(동시 적 12기 / 추정 ~80탄 + 폭발/파티클 150개)에서는 보급형 모바일 기기에서 프레임 드랍 가능성이 있습니다. 또한 `renderer.js`에서 동적 `CFG.height`가 `800`까지 확장되면 적탄/적이 화면 하단까지 도달하는 체류 시간이 기존 640px 대비 약 25% 늘어나므로 체감 탄밀도가 소폭 상승할 수 있습니다.

### 8.2 현재 코드 수치 기준 "쉬워 보이거나 어색한 부분 TOP 5"
1. **Stage 2~5의 MAX 파워 도달 시점이 지나치게 늦음 (이어하기·연습 모드 기준):** Stage 1은 `35.5s`에 확정 `P` 3개를 얻어 MAX 도달하지만, Stage 2(`70.6s`), Stage 3(`76.2s`), Stage 4(`77.2s`), Stage 5(`79.4s`)는 스테이지 종료 직전 보스 코앞에야 3번째 `P`가 나옵니다. Stage 2 이후 피격으로 파워가 떨어지거나 연습 모드(`LV.1`)로 진입하면 복구가 매우 답답합니다.
2. **폭탄 1발의 보스 피해 비율이 후반부에도 8.4%~13.8%로 낮지 않으며 실제 틱 버그 포함 시 최대 ~15.5%:** 폭탄 3발 보유(`fortress`, `valkyrie`) 상태로 보스전에 진입하면 폭탄 3연타만으로 보스 전체 체력의 35~45%를 무적 상태로 삭제할 수 있어 보스전 긴장감이 급감할 수 있습니다.
3. **레이저 예고선 회피 여유가 모든 보스에서 과도하게 넉넉함:** 가장 느린 `포트리스-B`(`205 px/s`) 기준으로도 모든 보스 레이저(예고 `0.66~0.74s`, 폭 `42~52px`)에서 탈출 필요 거리(`26.2~31.2px`) 대비 이동 가능 거리(`135.3~151.7px`)가 **4.3~5.5배**에 달해, 레이저 위협도가 낮습니다.
4. **`포트리스-B`의 차지 충전 속도가 타 기체 대비 크게 느림:** `fireRate=0.175s`와 `chargeHitCooldown=0.075s` 구조 때문에 MAX 레벨 일반 적 100% 명중 시 `스핏-Z`(`10.4s`) 대비 `포트리스-B`(`15.5s`)는 **약 49% 더 오래** 걸리며, 보스전 70% 명중 기준으로는 `27.6s`로 보스전 1페이즈 내내 차지 샷을 1번도 못 쏠 수 있습니다.
5. **Stage 1~5 전 구간에서 `스피드 킬 보너스(≤45s)` 조건이 후반 보스 교전 시간과 아슬아슬하게 어긋남:** 명중률 75% 순수 사격 기준 ST.4 보스 예상 교전 시간은 `44.2~48.5s`, ST.5 최종 보스는 `48.6~53.4s`로, 폭탄/하이퍼 없이는 45초 컷 달성이 기체(`발키리-X` vs `스핏-Z`/`포트리스-B`)에 따라 불공정하게 갈립니다.

## 9. v1.9 업데이트 적용 및 Node.js 검증 결과

> **적용 범위:** PART A (기체 4종 고유 탄환·머즐·피격 이펙트, 스테이지 클리어 `stageOutro` 전진 이탈, 정통 오락실 격추/재출격 `respawnState` + 피격 산개 `P` 재회수) + PART B (v2.1 밸런스·최적화 패치). 전체 UI/캐시 버전 표기 `v1.9` (`iron-wings-1944-v1.9`) 통일, `maxParticles = 150` 유지.

| 검증 항목 | 기대 동작 | Node.js 시뮬레이션 실측 결과 | 판정 |
|---|---|---|---|
| **전 파일 문법 검증** | `data.js`, `audio.js`, `combat.js`, `renderer.js`, `engine.js`, `sw.js` 무오류 | 6개 파일 모두 파싱 성공, `PALETTE`/`SPRITES` 제거 및 `EXTERNAL_SPRITES` 유지 확인 | PASS |
| **4기체 차지 충전 평준화** | `chargeMult` (`1.12 / 1.00 / 1.45 / 0.96`) 적용으로 편차 축소 | LV.4 일반 70% 기준 `18.0~18.7s`, 보스 70% 기준 `22.5~23.8s` (기존 49% 편차 → ~6% 이내) | PASS |
| **폭탄 틱 버그 수정 & 보스 저항** | `ticksDone < ticks` 일치 + 보스 `0.65` 배율 | 4기체 모두 일반 적 피해 = 표기 `dmg` 100% 일치, 보스 피해 = 정확히 `0.65배` (`813/878/975/1008`) | PASS |
| **보스 부위 파괴 2페이즈 HP 보정** | 양 부위 파괴 시 `phase2HpRatio` 이하로 HP 보정 | ST.1 보스(`11,200`, `0.55`) 양 주포 파괴 시 `phase = 2`, `hp = 6,160` 정확 보정 | PASS |
| **보스 레이저 측면 견제탄 & 스피드킬 기준** | 레이저 발사 중 측면 느린 탄(`speed: 175`) 2회 발사 + 보스별 `speedKillTime` (`42/46/50/52/58s`) | 레이저 1회 시전 중 측면 견제탄 생성 확인, ST.1 `41s` 격파 시 `speedLimit = 42`로 `speedKillBonus = +5000` | PASS |
| **Stage 2~5 파워 복구 지원** | 연습 모드 기본 시작 파워(`ST.1→1, ST.2→2, ST.3~5→3`) + 중보스 `power_or_bomb` `LV.4` 미만 시 `power` 우선 | `PRAC_DEFAULT_PWR = [1, 2, 3, 3, 3]`, 중보스 `power_or_bomb` 로직 확정 적용 | PASS |
| **`stageOutro` 클리어 전진 비행** | Phase 1(`0~0.65s`) 금괴·별·`P` 자석 흡수 + 적탄 소거 → Phase 2(`0.65~1.85s`) 2.4배 스크롤·가속 이탈(`y < -70`) → `clear` | Phase 1 종료 전 원거리 금괴+`P` 전원 흡수(`itemsCollectedP1 = true`, `power: 1→2`), Phase 2 `playerY = -86` 이탈 후 `result = "clear"` | PASS |
| **구석(`x=25, y=520`) `LV.4` 피격 & `P` 2개 재회수** | ① `LV.1` 리셋 + `"dead"`(`0.75s`) ② `P` 2개 중앙 방향(`vx > 0`) 산개 & `bounceLimit = 8` ③ `"dead"` 중 미획득 ④ `1.4s` 재출격 완료 시점까지 생존 + 폭탄 최소 2개 재보급 + `2.0s` 무적 ⑤ 재회수 시 고유 탄환·윙맨 즉시 복원 | ① `power = 1`, `respawnState = "dead"` ② `pItemsCount = 2`, `vx = 64, 108`, `bounceLimit = 8` ③ `pickedDuringDead = false` ④ `1.4s` 후 `state = "active"`, `invuln = 2.00s`, `bombs = 2`, `P` 2개 `(122, 365)`·`(196, 417)` 생존 ⑤ 재회수 후 `power = 3`, `valkyrie_spear`/`valkyrie_crescent`/`valkyrie_ring` 즉시 복원 | PASS |
| **잔기 0 격추 여운** | 마지막 잔기 피격 시 `0.75s` 폭발 여운 후 `gameover` 전환 | 피격 직후 `deadState = "dead"`, `result = null` → `0.75s` 후 `result = "gameover"`, `alive = false` | PASS |
| **모바일 최적화 & 파티클 상한** | 적 사격 Y 하한 `Math.min(height-130, 560)`, `shadowBlur` 미사용, `maxParticles = 150` | `renderer.js` `shadowBlur` 0건, 격추 시뮬레이션 중 `maxParticles = 33 ≤ 150` | PASS |

## 10. v3.0 아케이드 풀 개편 전수 검수 & Node.js 검증 결과

> **적용 범위:** Phase 1 (기체 4종 무기·파워업 외형/보조기 4기 진화·차지 샷·필살기 완전 차별화) + Phase 2 (Stage 1~4 간이 아케이드 정산 2.8초 자동 전환 & 진짜 종료 시에만 풀 결과창 + 종합 랭크 `S/A/B/C`) + Phase 3 (보스 2페이즈 메카 변신·테크니컬 보너스, 보조기 `WIDE/FOCUS/AUTO` 포메이션, 연속 격추 히트 콤보 게이지, 숨겨진 지형 보너스 1UP 조각, 중보스/보스 격파 0.45초 슬로우 모션 황금 별 변환 샤워). 전체 버전 `v3.0` 및 `sw.js` `iron-wings-1944-v3.0` 통일 완료.

### 10.1 v3.0 전수 검수 수정 내역 (5건)
1. **`combat.js` `updatePlayerBeams` (`rail_pierce`) 초과 틱 버그 수정:** `ticksDone` 카운터 누락으로 11틱(110%, 726 dmg) 들어가던 문제를 `ticksDone < ticks`로 보정하여 정확히 10틱(660 dmg) 일치.
2. **`combat.js` `updatePlayerBullets` `fromBomb` 스플래시 보스 저항 누락 수정:** 포트리스-B `armored_rush` 파생탄이 보스 인접 적에 명중해 `damageAllEnemiesInArea`가 호출될 때도 `bossMult = 0.65`가 적용되도록 통일.
3. **`combat.js` `updatePlayer` `entering`/`stageOutro` 보조기 3·4기 추종 누락 보완:** 재출격 진입(`entering`) 및 클리어 이탈(`stageOutro` Phase 2) 중 `p.wingmen[2..3]`도 함께 추종하도록 수정.
4. **`renderer.js` `drawPlayerBullets` 분기 순서 버그 및 `falcon_ap` 스타일 보완:** `falcon_napalm_rocket`과 `falcon_mini_rocket`이 `b.kind === "rocket"` 분기에 가려지던 순서를 바로잡고, LV.3~4 팔콘 철갑탄(`falcon_ap`) 전용 외형을 추가.
5. **`engine.js` 포메이션 전환 키보드 단축키(`F`) 추가:** 데스크톱 `PLAYING` 중 `KeyF`로 `AUTO/FOCUS/WIDE` 즉시 전환 가능하도록 보완.

### 10.2 Node.js 자동 검증 결과
| 검증 항목 | 기준 | Node.js 실측 결과 | 판정 |
|---|---|---|---|
| **전 JS 파일 문법 & 제약 검증** | 6개 JS 무오류, `navigator.vibrate` 0건, `ctx.shadowBlur` 0건, `sw.js` `v3.0` | 6개 파일 `node --check` 통과, `vibrate` 0건, `ctx.shadowBlur` 호출 0건, `CACHE_NAME = "iron-wings-1944-v3.0"` | PASS |
| **4기체 LV.4 합산 DPS 편차** | ±12% 이내 | `393.8` (`fortress`) ~ `427.7` (`valkyrie`) → **8.61%** (초기 3기체 `1.57%`) | PASS |
| **차지 0→100% 충전 시간** | 4기체 균형 유지 | 일반 `13.8~15.5s` / 보스 `17.3~19.4s` | PASS |
| **차지 샷 틱 정밀도** | `rail_pierce` 660 / `singularity` 680 | `rail_pierce` 실측 **660/660**, `singularity` 실측 **680/680** | PASS |
| **폭탄 틱 & 보스 저항 (0.65배)** | 일반 100% 일치 + 보스 `0.65` 배율 | 일반 `1250/1350/1500/1550` 100% 일치, 보스 `813/878/975/1008` (`5.5%~9.0%`) | PASS |
| **보스 부위 파괴 2페이즈 & 테크니컬 보너스** | 양 부위 파괴 시 `phase2HpRatio` 이하 보정 + 변신 후 차지샷 `TECHNICAL BONUS` | `phase = 2`, `hp ≤ 6160`, `transformTimer = 1.0s`, `techWindow = 2.2s` → 차지샷 적중 시 `techTriggered = true`, `+10,000점`, `-6% HP` | PASS |
| **숨겨진 1UP 조각 & 격파 슬로우 별 변환** | 3조각 → 잔기 +1 / 보스 격파 `slowMoTimer = 0.45s` + 적탄 별 변환 | 3조각 획득 시 `lives: 3→4`, `extendPieces: 0`, `+15,000점` / 보스 격파 시 `slowMo = 0.45s`, 적탄 전부 `star` 변환(`remainingEnemyBullets = 0`) | PASS |
| **구석(`x=25, y=520`) `LV.4` 피격 & `P` 회수** | `dead` 0.75s 미획득 + `entering` 0.65s 생존 + 재회수 `LV.3` 복원 | `pickedDuringDead = false`, `1.4s` 후 `respawnState = "active"`, `bombs = 2`, `invuln = 1.97s`, `P` 2개 `(124,363)·(200,416)` 생존 → 회수 후 `power = 3` | PASS |
| **600프레임 전투 스트레스 시뮬레이션** | 전 기체 크래시/`NaN` 0건, `maxParticles ≤ 150`, `maxExplosions ≤ 30` | 4기체 모두 600프레임 무오류, `NaN` 0건, 최대 파티클 `150/150`, 최대 폭발 `19/30` | PASS |
