# IRON WINGS 1944 — 프로젝트 현황서 (v6.0 ARCADE CINEMA EDITION)

> **버전:** `v6.0` (`CACHE_NAME = "iron-wings-1944-v6.0.0"`)  
> **장르:** 90년대 32비트 정통 세로 스크롤 아케이드 슈팅 (Strikers 1945 / 도돈파치 스타일)  
> **기술 스택:** 순수 HTML5 Canvas 2D (HiDPI 2x 스프라이트 베이킹), Web Audio API 프로시저럴 FM/PSG 사운드, PWA (오프라인 캐시)

---

## 0. v6.0 아케이드 시네마 & 얼라이브 에디션 핵심 개편 사항
- **90년대 아케이드 애니 셀화풍 일러스트 8종 추가 (`assets/portraits/`, 총 ~395 KB 경량화):**
  - 파일럿 4인 (`pilot_falcon.jpg`, `pilot_spit.jpg`, `pilot_fortress.jpg`, `pilot_valkyrie.jpg`), 연합군 사령관 (`comms_hq.jpg`), 적 지휘관 붉은 남작 (`boss_baron.jpg`), 궤도 AI (`boss_ai.jpg`), 올클리어 엔딩 CG (`ending_clear.jpg`)
  - 기체 선택 격납고 파일럿 카드 & 대사, 실시간 무전 배너 포트레이트, 폭탄/하이퍼/보스 경고 사선 캐릭터 컷인(`#arcade-cutin`), 올클리어 엔딩 CG 프레임 통합
- **인게임 "살아있는 모션 & 시퀀스" 개편:**
  - **Stage 1 항공모함 출격 이륙 시퀀스:** 강철 비행갑판·활주로 마킹·증기 캐터펄트 위에서 기체 스케일(`0.64 → 1.0`)과 그림자 거리가 상승 보간되며 이륙
  - **보스 라이브 회전 포탑 & 파괴 화재 연출:** 정지 보스 스프라이트 위 `boss.parts` 좌표에 플레이어를 조준 회전하는 라이브 포탑·포구 화염과 파괴 부위 그을음·2단 화재 불꽃·전기 스파크 합성
  - **중형 이상 적 회전 추락(`fallingWrecks`):** 격파 시 화염·연기를 뿜으며 회전·축소 추락 후 수면 물보라 링(`splashes`) 또는 2차 폭발 발생
  - **스테이지별 다층 패럴랙스 환경 레이어:** 바다 글린트/대공포 연막, 사막 모래바람, 석양 햇살 밴드, 극야 오로라/눈보라, 성층권 고속 스피드라인 추가 (`QUALITY: LITE` 시 자동 간소화)

---

## 0-1. v5.0 고퀄리티 2D 아케이드 전환 내역
- **3D 레이어 완전 제거:** Three.js(`vendor/three.min.js`) 및 `models3d.js`, `world3d.js`, `renderer3d.js`, `#game-canvas-3d`를 제거하고 순수 HiDPI Canvas 2D 엔진으로 단일화했습니다.
- **23종 32비트 픽셀아트 에셋 93.5% 경량화 (`assets/sprites_opt/`):** 원본 99.1 MB를 고품질 리샘플링 및 워터마크 사전 크롭을 거쳐 **6.48 MB**(배경 5종 고화질 JPG + 기체/보스/적/아이템/이펙트 투명 PNG)로 경량화하고, 앱 스플래시 로딩 바와 `sw.js` 오프라인 캐시에 연동했습니다.
- **오락실 2D 비주얼 & 타격감(Juice) 고도화:**
  - `source-in` 오프스크린 지연 베이킹으로 **실제 기체·적·공중보스 실루엣 그림자** 및 **순백 아케이드 히트 플래시** 적용
  - 플레이어 4기체 스프라이트 뒤쪽 엔진 노즐에 **프로시저럴 애프터버너 화염 & 프로펠러 회전 블러** 합성
  - 보스 파괴 부위 지속 흑연 연기·전기 스파크, 2페이즈 변신 화이트 쇼크웨이브 링 및 히트스톱(`0.065s`), 보스 격파 `0.95s` 아케이드 슬로우모션 적용
  - 배경 미세 대비 틴트 + 4단 네온 코어 적 탄막으로 화려한 배경 위에서도 탄막 시인성 극대화
  - `SERVICE / DIP SWITCH`에서 `CRT: ARCADE / CRISP / OFF` 3단 프리셋 지원

---

## 1. 파일 구성

| 파일 | 역할 |
|---|---|
| `index.html` | 데스크톱 아케이드 캐비닛 프레임, v3.1 상단 2줄 통합 HUD, 모바일 하단 전용 조종 덱, 90년대 아케이드 로비/격납고/SERVICE DIP SWITCH 메뉴 |
| `style.css` | 각진 메탈 베벨 프레임(`border-radius: 0~2px`), `backdrop-filter` 0건, 경량 단층 CRT 스캔라인, 아케이드 셔터 와이프 전환, 모바일 80%/20% 분할 조종 덱 레이아웃 |
| `data.js` | 5개 스테이지, 4기체(팔콘-P, 스핏-Z, 포트리스-B, 발키리-X) 고유 무기·LV.1~LV.4 진화·차지샷·필살기, 보스/적/업적/무전 데이터 |
| `combat.js` | 전투 시뮬레이션, 6종 아케이드 시스템, 보스 2/3페이즈 변신 및 테크니컬 보너스(`techWindow`), 인플레이스 배열 압축(in-place compaction) 핫패스 |
| `renderer.js` | HiDPI Canvas 2D 렌더러, 오프스크린 `SpriteCache` 베이킹, 배경 그라데이션 캐싱, DPR 제한(`1.5`/`1.0`), `QUALITY: HIGH/LITE`, 격납고 라이브 시연 미니 캔버스 |
| `engine.js` | 아케이드 상태 머신(`ATTRACT → SELECT → PLAYING → QUICK_CLEAR/CLEAR → CONTINUE → NAME_ENTRY → GAMEOVER`), 상단 HUD/조종 덱 동기화, 키보드/터치/게임패드 입력 |
| `audio.js` | Web Audio API 기반 스테이지별 FM BGM & 아케이드 SFX |
| `sw.js` | PWA 오프라인 캐시 (`iron-wings-1944-v3.1`) |
| `manifest.webmanifest` | PWA 설치 매니페스트 |

---

## 2. v3.1 핵심 개편 사항

### 2.1 상단 통합 2줄 아케이드 HUD (PC · 모바일 공통)
- 기존 하단 `#hud-bottom`을 완전히 제거하고, 화면 최상단 2줄 콤팩트 HUD(약 `48~54px` + Safe Area)로 모든 전투 정보를 통합했습니다.
  - **1행:** `1P` + 8자리 0패딩 점수 | `HI-SCORE` | `ST.X` 배지 + 일시정지(`⏸`) 버튼
  - **2행:** 목숨(전투기 SVG) + 폭탄(폭탄 SVG) + `1UP` 조각(`1UP X/3`) | `PWR LV.1~MAX` 배지 | 차지/하이퍼 게이지 바 (`0~100%` 시안/골드 → `100~200%` 무지개/마젠타 점멸 + `READY`/`HYPER`)
- 보스 체력바(`#boss-bar-wrap`), 무전 배너(`#radio-banner`), 훈장 토스트(`#medal-toast`), 우측 캔버스 `HIT COMBO`(`cy = 82`)를 2줄 HUD 아래에 겹침 없이 정렬했습니다.

### 2.2 모바일 하단 전용 아케이드 조종 덱 (`DECK` 기본 + `FULL` 선택)
- 모바일 세로 화면(`max-width: 819px`, `orientation: portrait`) 플레이 시 화면을 상·하로 분리합니다.
  - **상단 전투 화면 (~80%):** `CFG.width = 360`, 논리 높이 `640~700px`로 시야와 탄밀도를 균일하게 유지합니다.
  - **하단 아케이드 조종 덱 (~20%, `118~155px` + 하단 Safe Area):**
    - 중앙 넓은 상대 드래그 트랙패드(`#deck-trackpad`, 감도 `1.35x` 기본, 전투 화면 직접 드래그 폴백 유지) → **손가락 화면 가림 원천 제거**
    - 좌측 빨간 `BOMB` 원형 버튼 (남은 폭탄 수 배지, 0개 시 비활성)
    - 우측 파란/황금 `CHARGE / HYPER` 원형 버튼 (100% 점멸, 200% `HYPER!` 강렬 점멸)
    - 우측 상단 보조 `FORM` 버튼 (`AUTO` / `FOC` / `WID` 즉시 순환)
- 일시정지 메뉴(`SERVICE / DIP SWITCH`)에서 `LAY: DECK / FULL` 전환을 제공하며, `FULL` + `OFFSET` 추종 시 Y 오프셋 `105px`을 적용합니다.

### 2.3 90년대 정통 오락실 UI & 기체 선택 라이브 시연
- 모든 오버레이·모달·버튼의 둥근 모서리를 `0~2px` 각진 메탈 베벨 프레임으로 통일하고 `backdrop-filter: blur`를 전면 제거했습니다.
- 화면 전환 시 짧은 아케이드 셔터 와이프(`#arcade-shutter`)와 스테이지 시작 시 각진 메탈 컷인 **`STAGE X · READY!`**를 적용했습니다.
- **타이틀 화면 (`#screen-attract`):** 상단 `VER 3.1 ARCADE` 배지, 점멸하는 `INSERT COIN / TOUCH TO START`, 1줄 아케이드 셀렉트 바(`ARCADE / RUSH / PRAC` + `NORM / ACE`)로 정리했습니다.
- **기체 선택 격납고 (`#screen-select`):**
  - `SELECT FIGHTER` 헤더 + 조작 시 멈춤/리셋되는 `TIME 20` 카운트다운
  - **중앙 라이브 시연 미니 캔버스(`#ship-showcase-canvas`):** 선택한 기체가 좌우 비행하며 LV.1 → LV.4 진화 주무기와 보조기를 실시간 시연 발사
  - **`FIRE / SPEED / ARMOR / BOMB`** 7칸 색깔 블록 게이지(`■■■■■□□`)
- **일시정지 화면 (`#screen-pause`):** PCB `SERVICE MODE / DIP SWITCH` 스타일로 `AUDIO · VIDEO`와 `CONTROLS · SYSTEM` 그룹을 정리했습니다.

### 2.4 모바일 성능 최적화
- **DPR 제한 및 그래픽 품질(`QUALITY: HIGH / LITE`):**
  - 모바일/터치 기기 `HIGH` 모드 최대 `dpr = 1.5` (데스크톱 `2.0` 유지)
  - `LITE` 모드: `dpr = 1`, 활성 파티클 상한 `80` (`CONFIG.maxParticles = 150` 상수 유지), 하층 구름/해수면 반사광 간소화, 폭발 파편 절반 축소
- **오프스크린 스프라이트 베이킹 (`SpriteCache`):**
  - 적 탄환 4종(`needle`, `plasma`, `diamond`, `orb`), 플레이어 공통 탄환, 아이템(`P`, `B`, 금괴 일반/MAX, 황금 별), 반복 등장 소형 적 5종(`fighter`, `interceptor`, `desert_ace`, `ace_interceptor`, `orbital_drone`)을 오프스크린 캔버스에 캐싱해 `drawImage()`로 고속 렌더링
  - 스테이지 배경 하늘/바다/사막/우주 그라데이션을 `resize()` 시 1회만 생성해 재사용
- **GC 스파이크 & CSS 경량화:**
  - `combat.js` 핫패스(`updatePlayerBullets`, `updateEnemyBullets`, `updateItems`, `updateEffects`)의 `splice(i, 1)` 반복 호출을 제자리 압축(in-place compaction) 루프로 교체
  - `#crt-overlay`를 `mix-blend-mode` 없는 단층 `repeating-linear-gradient`로 경량화

---

## 3. 유지되는 핵심 게임플레이 규칙 (v3.0 계승)
- **5개 스테이지 & 3종 모드:** `ARCADE`, `BOSS RUSH`, `PRACTICE` + `NORMAL` / `ACE` 난이도
- **4기체 완전 차별화:** 팔콘-P(밸런스/네이팜/멀티락온), 스핏-Z(고속 레이저/레일건/EMP), 포트리스-B(중화력 열압력탄/아머드 돌격), 발키리-X(관통 창/블랙홀/궤도 격자)
- **보스 밸런스 & 6종 아케이드 시스템:** 보스 폭탄 저항 `0.65배`, 메카 2페이즈 변신 + 테크니컬 보너스(`techWindow` 2.2초), 그레이즈, 금괴 MAX 체인, 히트 콤보, 숨겨진 지형 1UP 조각, 격추 재출격 및 산개 `P` 회수, Stage 1~4 간이 정산 vs 최종 결과창
- **v3.1 보스 `techWindow` 무적 겹침 보정:** 2페이즈 전환 무적(`1.25s`) 및 변신(`1.0s`)이 모두 끝난 시점(`boss.transformTimer <= 0 && boss.invuln <= 0`)부터 `techWindow(2.2s)` 카운트다운이 시작되도록 보정하여 온전한 `2.2s` 피격 기회를 보장합니다.
- **성능/호환 절대 규칙:** `CONFIG.maxParticles = 150`, `CONFIG.maxExplosions = 30`, `ctx.shadowBlur` 미사용, `navigator.vibrate` 미사용, `backdrop-filter` 미사용

---

## 4. v3.1 자동 검증 결과

| 항목 | 결과 |
|---|---|
| 전체 JS 문법 검사 (`node --check` 6개 파일) | **PASS** |
| 금지 API 점검 (`ctx.shadowBlur` / `navigator.vibrate` / `backdrop-filter`) | **0건 / 0건 / 0건 (PASS)** |
| 600프레임 전투 스트레스 테스트 (`HIGH` 모드) | **PASS** (`maxP=51 <= 150`, `maxE=3 <= 30`) |
| 600프레임 전투 스트레스 테스트 (`LITE` 모드) | **PASS** (`maxP=80 <= 80`, `maxE=14 <= 30`) |
| 보스 2페이즈 `techWindow` 실효 피격 시간 검증 | **PASS** (무적 `79프레임` 동안 유지 후 온전 `2.200s` 피격 가능) |
| PWA 캐시 버전 (`sw.js`) | **`"iron-wings-1944-v3.1"` (PASS)** |
