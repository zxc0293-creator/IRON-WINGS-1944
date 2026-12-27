// audio.js - IRON WINGS 1944 Web Audio API 90년대 아케이드 FM 신스 BGM + SFX 믹서 엔진
const AUDIO = (() => {
  const MUTE_KEY = "iron_wings_1944_muted";
  const BGM_KEY = "iron_wings_1944_bgm";
  const SFX_KEY = "iron_wings_1944_sfx";

  let ctx = null;
  let masterGain = null;
  let bgmGain = null;
  let sfxGain = null;
  let compressor = null;
  let noiseBuffer = null;

  let muted = false;
  let bgmEnabled = true;
  let sfxEnabled = true;

  // 짧은 간격으로 중복 재생돼 소리가 찢어지는 걸 막는 쿨타임 기록
  const lastPlayed = {};

  // BGM 시퀀서 상태
  let currentTrack = null; // "stage1" | "stage2" | "stage3" | "boss" | "final_boss" | null
  let bgmPaused = false;
  let seqTimer = null;
  let nextStepTime = 0;
  let currentStep = 0;

  try {
    muted = localStorage.getItem(MUTE_KEY) === "1";
    bgmEnabled = localStorage.getItem(BGM_KEY) !== "0";
    sfxEnabled = localStorage.getItem(SFX_KEY) !== "0";
  } catch (_) {}

  function midiToFreq(note) {
    return 440 * Math.pow(2, (note - 69) / 12);
  }

  function updateGainBuses() {
    if (!ctx || !masterGain || !bgmGain || !sfxGain) return;
    const now = ctx.currentTime;
    masterGain.gain.setTargetAtTime(muted ? 0 : 0.46, now, 0.015);
    // BGM은 효과음(기관포/폭발)을 덮지 않도록 0.34 밸런스로 분리
    bgmGain.gain.setTargetAtTime(bgmEnabled && !bgmPaused ? 0.34 : 0, now, 0.03);
    sfxGain.gain.setTargetAtTime(sfxEnabled ? 1.0 : 0, now, 0.015);
  }

  // 브라우저 자동재생 정책 해제 및 오디오 컨텍스트 초기화
  function unlock() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;

      ctx = new AudioCtx();
      compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-14, ctx.currentTime);
      compressor.knee.setValueAtTime(16, ctx.currentTime);
      compressor.ratio.setValueAtTime(5, ctx.currentTime);
      compressor.attack.setValueAtTime(0.003, ctx.currentTime);
      compressor.release.setValueAtTime(0.16, ctx.currentTime);

      masterGain = ctx.createGain();
      bgmGain = ctx.createGain();
      sfxGain = ctx.createGain();

      bgmGain.connect(masterGain);
      sfxGain.connect(masterGain);
      masterGain.connect(compressor);
      compressor.connect(ctx.destination);

      noiseBuffer = createNoiseBuffer(ctx, 1.5);
      updateGainBuses();
    }

    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return true;
  }

  // 폭발·기관포·드럼용 화이트 노이즈 버퍼 1회 생성
  function createNoiseBuffer(audioCtx, durationSec) {
    const length = Math.floor(audioCtx.sampleRate * durationSec);
    const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  function canPlaySfx(key, minGapMs) {
    if (muted || !sfxEnabled) return false;
    if (!ctx) unlock();
    if (!ctx || ctx.state === "suspended") return false;

    const now = performance.now();
    if (minGapMs && lastPlayed[key] && now - lastPlayed[key] < minGapMs) {
      return false;
    }
    lastPlayed[key] = now;
    return true;
  }

  function isMuted() {
    return muted;
  }

  function isBgmEnabled() {
    return bgmEnabled;
  }

  function isSfxEnabled() {
    return sfxEnabled;
  }

  function toggleMute() {
    muted = !muted;
    try {
      localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
    } catch (_) {}

    if (!muted) unlock();
    updateGainBuses();
    if (!muted) playUi();
    return muted;
  }

  function toggleBgm() {
    bgmEnabled = !bgmEnabled;
    try {
      localStorage.setItem(BGM_KEY, bgmEnabled ? "1" : "0");
    } catch (_) {}
    if (bgmEnabled) unlock();
    updateGainBuses();
    playUi();
    return bgmEnabled;
  }

  function toggleSfx() {
    sfxEnabled = !sfxEnabled;
    try {
      localStorage.setItem(SFX_KEY, sfxEnabled ? "1" : "0");
    } catch (_) {}
    if (sfxEnabled) unlock();
    updateGainBuses();
    if (sfxEnabled) playUi();
    return sfxEnabled;
  }

  // ==================== SFX 합성 헬퍼 (sfxGain 버스) ====================

  function tone(type, startFreq, endFreq, duration, volume, delay = 0) {
    if (!ctx || !sfxGain) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, startFreq), t0);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
    }

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(gain);
    gain.connect(sfxGain);

    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  function noise(filterType, freqStart, freqEnd, duration, volume, delay = 0, q = 1) {
    if (!ctx || !sfxGain || !noiseBuffer) return;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(q, t0);
    filter.frequency.setValueAtTime(Math.max(40, freqStart), t0);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t0 + duration);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(sfxGain);

    src.start(t0, Math.random() * 0.35, duration + 0.02);
    src.stop(t0 + duration + 0.03);
  }

  // ==================== 90년대 아케이드 FM 신스 BGM 시퀀서 ====================

  // FM 신스 음색 헬퍼 (캐리어 + 모듈레이터로 16비트 오락실 FM 사운드 구현)
  function playFmNote(freq, time, dur, vol, modRatio = 2, modIndex = 120, carrierType = "sawtooth") {
    if (!ctx || !bgmGain) return;
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const env = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    carrier.type = carrierType;
    carrier.frequency.setValueAtTime(freq, time);

    mod.type = "sine";
    mod.frequency.setValueAtTime(freq * modRatio, time);
    modGain.gain.setValueAtTime(modIndex, time);
    modGain.gain.exponentialRampToValueAtTime(Math.max(8, modIndex * 0.18), time + dur);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(Math.min(5400, freq * 6), time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 2.1), time + dur);

    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(vol, time + 0.008);
    env.gain.setValueAtTime(vol * 0.78, time + dur * 0.65);
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(filter);
    filter.connect(env);
    env.connect(bgmGain);

    carrier.start(time);
    mod.start(time);
    carrier.stop(time + dur + 0.03);
    mod.stop(time + dur + 0.03);
  }

  function playKick(time, vol = 0.42) {
    if (!ctx || !bgmGain) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(145, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.09);
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.12);
    osc.connect(gain);
    gain.connect(bgmGain);
    osc.start(time);
    osc.stop(time + 0.14);
  }

  function playSnare(time, vol = 0.24) {
    if (!ctx || !bgmGain || !noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1900, time);
    filter.Q.setValueAtTime(0.9, time);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.11);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(bgmGain);
    src.start(time, Math.random() * 0.3, 0.12);
    src.stop(time + 0.13);

    // 스네어 바디
    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(210, time);
    osc.frequency.exponentialRampToValueAtTime(110, time + 0.06);
    og.gain.setValueAtTime(vol * 0.65, time);
    og.gain.exponentialRampToValueAtTime(0.0001, time + 0.07);
    osc.connect(og);
    og.connect(bgmGain);
    osc.start(time);
    osc.stop(time + 0.08);
  }

  function playHat(time, open = false, vol = 0.09) {
    if (!ctx || !bgmGain || !noiseBuffer) return;
    const dur = open ? 0.11 : 0.032;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.setValueAtTime(6800, time);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(bgmGain);
    src.start(time, Math.random() * 0.3, dur + 0.01);
    src.stop(time + dur + 0.02);
  }

  // 스테이지 1 메인 BGM (140 BPM, D Minor 90년대 오락실 락 슈팅 테마, 64스텝 4마디 루프)
  const STAGE1_TRACK = {
    bpm: 140,
    steps: 64,
    // 16분음표 드라이빙 베이스 (D2=38, F2=41, G2=43, A2=45, Bb2=46, C3=48)
    bass: [
      38, 38, 50, 38, 38, 38, 50, 38, 38, 38, 50, 38, 41, 43, 45, 43,
      46, 46, 58, 46, 46, 46, 58, 46, 48, 48, 60, 48, 45, 45, 43, 45,
      38, 38, 50, 38, 38, 38, 50, 38, 41, 41, 53, 41, 43, 43, 55, 43,
      46, 46, 58, 46, 48, 48, 60, 48, 45, 45, 57, 45, 45, 43, 41, 40,
    ],
    // 히어로익 아케이드 리드 멜로디 (0 = 쉼표)
    lead: [
      62, 0, 65, 0, 69, 0, 69, 67, 65, 0, 62, 0, 65, 67, 69, 0,
      70, 0, 69, 0, 67, 0, 65, 0, 67, 0, 69, 0, 64, 0, 0, 0,
      74, 0, 72, 0, 69, 0, 65, 67, 69, 0, 72, 0, 74, 0, 76, 0,
      77, 0, 76, 0, 74, 0, 72, 0, 69, 0, 72, 0, 73, 0, 69, 0,
    ],
    arp: [
      57, 62, 65, 62, 57, 62, 65, 62, 57, 62, 65, 62, 57, 62, 65, 62,
      58, 62, 65, 62, 58, 62, 65, 62, 60, 64, 67, 64, 57, 61, 64, 61,
      57, 62, 65, 62, 57, 62, 65, 62, 60, 65, 69, 65, 62, 67, 71, 67,
      58, 62, 65, 62, 60, 64, 67, 64, 57, 61, 64, 69, 64, 61, 57, 61,
    ],
  };

  // 스테이지 2 메인 BGM (132 BPM, 묵직한 행진곡풍 사막 철도 C Minor 베이스라인, 64스텝 루프)
  const STAGE2_TRACK = {
    bpm: 132,
    steps: 64,
    style: "march",
    // 철도 레일 리듬처럼 묵직하게 밀고 나가는 행진 베이스 (C2=36, Eb2=39, F2=41, G2=43, Ab2=44, Bb2=46)
    bass: [
      36, 0, 36, 36, 48, 0, 36, 43, 36, 0, 36, 36, 39, 41, 43, 41,
      44, 0, 44, 44, 56, 0, 44, 43, 46, 0, 46, 46, 43, 0, 41, 39,
      36, 0, 36, 36, 48, 0, 36, 43, 41, 0, 41, 41, 43, 44, 46, 43,
      44, 0, 44, 44, 46, 0, 46, 46, 43, 43, 55, 43, 43, 41, 39, 38,
    ],
    // 결연한 군가풍 브라스/신스 리드
    lead: [
      60, 0, 0, 63, 67, 0, 65, 63, 60, 0, 63, 0, 67, 0, 0, 0,
      68, 0, 67, 0, 65, 0, 63, 0, 65, 0, 67, 0, 62, 0, 0, 0,
      72, 0, 0, 70, 68, 0, 67, 65, 63, 0, 65, 0, 67, 0, 70, 0,
      68, 0, 70, 0, 72, 0, 74, 0, 75, 0, 74, 72, 71, 0, 67, 0,
    ],
    arp: [
      48, 55, 60, 55, 48, 55, 60, 55, 48, 55, 60, 55, 51, 55, 60, 55,
      56, 60, 63, 60, 56, 60, 63, 60, 58, 62, 65, 62, 55, 59, 62, 59,
      48, 55, 60, 55, 53, 56, 60, 56, 53, 56, 60, 56, 55, 58, 62, 58,
      56, 60, 63, 60, 58, 62, 65, 62, 55, 59, 62, 67, 62, 59, 55, 59,
    ],
  };

  // 스테이지 3 메인 BGM (154 BPM, 비장하고 빠른 석양 공중전 A Minor 테마, 64스텝 루프)
  const STAGE3_TRACK = {
    bpm: 154,
    steps: 64,
    style: "sky",
    // 고속 공중전 질주 베이스 (A2=45, G2=43, F2=41, E2=40, D2=38, C3=48)
    bass: [
      45, 45, 57, 45, 45, 45, 57, 45, 43, 43, 55, 43, 43, 43, 55, 43,
      41, 41, 53, 41, 41, 41, 53, 41, 40, 40, 52, 40, 40, 41, 43, 44,
      45, 45, 57, 45, 48, 48, 60, 48, 50, 50, 62, 50, 48, 48, 60, 48,
      41, 41, 53, 41, 43, 43, 55, 43, 40, 40, 52, 40, 44, 47, 52, 47,
    ],
    // 비장하게 비상하는 하이 리드 멜로디
    lead: [
      69, 0, 72, 0, 76, 0, 76, 74, 72, 0, 71, 0, 69, 0, 67, 0,
      65, 0, 69, 0, 72, 0, 71, 69, 68, 0, 71, 0, 76, 0, 0, 0,
      81, 0, 79, 0, 76, 0, 74, 72, 74, 0, 76, 0, 79, 0, 81, 0,
      77, 0, 76, 0, 74, 0, 72, 0, 71, 0, 74, 0, 76, 0, 71, 0,
    ],
    arp: [
      57, 60, 64, 60, 57, 60, 64, 60, 55, 59, 62, 59, 55, 59, 62, 59,
      53, 57, 60, 57, 53, 57, 60, 57, 52, 56, 59, 56, 52, 56, 59, 64,
      57, 60, 64, 60, 60, 64, 67, 64, 62, 65, 69, 65, 60, 64, 67, 64,
      53, 57, 60, 57, 55, 59, 62, 59, 52, 56, 59, 64, 59, 56, 52, 56,
    ],
  };

  // 보스전 전용 BGM (148 BPM, 긴박한 E Minor / Phrygian 메탈 신스, 64스텝 루프)
  const BOSS_TRACK = {
    bpm: 148,
    steps: 64,
    style: "boss",
    // 질주하는 저음 메탈 리프 (E2=40, F2=41, G2=43, A2=45, Bb2=46, B2=47)
    bass: [
      40, 40, 40, 52, 40, 40, 41, 40, 40, 40, 40, 52, 43, 41, 40, 39,
      40, 40, 40, 52, 40, 40, 43, 40, 45, 45, 46, 45, 43, 41, 40, 39,
      43, 43, 43, 55, 43, 43, 45, 43, 41, 41, 41, 53, 40, 40, 41, 43,
      47, 47, 59, 47, 46, 46, 58, 46, 45, 45, 57, 45, 43, 41, 40, 47,
    ],
    lead: [
      76, 0, 76, 75, 76, 0, 79, 0, 77, 0, 76, 0, 72, 0, 71, 0,
      76, 0, 76, 79, 81, 0, 79, 0, 77, 76, 74, 72, 71, 0, 0, 0,
      79, 0, 79, 77, 79, 0, 83, 0, 81, 0, 79, 0, 77, 0, 76, 0,
      83, 0, 82, 0, 81, 0, 79, 0, 77, 76, 74, 72, 71, 0, 75, 0,
    ],
    arp: [
      64, 67, 71, 67, 64, 67, 71, 67, 65, 69, 72, 69, 64, 67, 71, 67,
      64, 67, 71, 67, 64, 67, 71, 67, 69, 72, 76, 72, 66, 71, 75, 71,
      67, 71, 74, 71, 67, 71, 74, 71, 65, 69, 72, 69, 64, 67, 71, 67,
      71, 75, 78, 75, 70, 74, 77, 74, 69, 72, 76, 72, 67, 71, 75, 71,
    ],
  };

  // 최종 보스전 전용 BGM (162 BPM, 초고속 결전 F# Minor 신스 메탈, 64스텝 루프)
  const FINAL_BOSS_TRACK = {
    bpm: 162,
    steps: 64,
    style: "final_boss",
    // F#2=42, G2=43, A2=45, B2=47, C3=48, C#3=49, D3=50
    bass: [
      42, 42, 54, 42, 42, 42, 54, 42, 42, 42, 54, 42, 45, 43, 42, 41,
      42, 42, 54, 42, 45, 45, 57, 45, 47, 47, 59, 47, 49, 47, 45, 43,
      50, 50, 62, 50, 49, 49, 61, 49, 47, 47, 59, 47, 45, 45, 57, 45,
      43, 43, 55, 43, 42, 42, 54, 42, 49, 49, 61, 49, 49, 47, 45, 49,
    ],
    lead: [
      78, 0, 78, 81, 80, 0, 78, 0, 81, 0, 83, 0, 85, 0, 81, 0,
      86, 0, 85, 0, 83, 0, 81, 0, 80, 78, 80, 81, 83, 0, 78, 0,
      86, 0, 86, 85, 86, 0, 88, 0, 85, 0, 85, 83, 85, 0, 81, 0,
      83, 81, 80, 78, 81, 80, 78, 76, 85, 0, 83, 0, 81, 0, 80, 0,
    ],
    arp: [
      66, 69, 73, 69, 66, 69, 73, 69, 66, 69, 73, 78, 73, 69, 66, 69,
      69, 73, 76, 73, 71, 74, 78, 74, 73, 76, 80, 76, 73, 76, 80, 76,
      74, 78, 81, 78, 73, 77, 80, 77, 71, 74, 78, 74, 69, 73, 76, 73,
      67, 71, 74, 71, 66, 69, 73, 69, 73, 77, 80, 85, 80, 77, 73, 77,
    ],
  };

  // 격납고 / 기체 선택 전용 BGM (128 BPM, 경쾌한 90년대 아케이드 브리핑 테마, 32스텝 루프)
  const SELECT_TRACK = {
    bpm: 128,
    steps: 32,
    style: "stage1",
    bass: [
      45, 0, 57, 45, 45, 0, 57, 48, 43, 0, 55, 43, 43, 0, 55, 45,
      41, 0, 53, 41, 41, 0, 53, 43, 40, 0, 52, 40, 43, 45, 47, 52,
    ],
    lead: [
      69, 0, 72, 0, 76, 0, 72, 74, 71, 0, 67, 0, 71, 0, 74, 0,
      69, 0, 65, 0, 69, 0, 72, 0, 71, 0, 74, 0, 76, 0, 0, 0,
    ],
    arp: [
      57, 60, 64, 60, 57, 60, 64, 60, 55, 59, 62, 59, 55, 59, 62, 59,
      53, 57, 60, 57, 53, 57, 60, 57, 52, 56, 59, 64, 59, 56, 52, 59,
    ],
  };

  // 스테이지 4 메인 BGM (142 BPM, 차갑고 긴장감 넘치는 극야의 빙해 G Minor 아르페지오 테마, 64스텝 루프)
  const STAGE4_TRACK = {
    bpm: 142,
    steps: 64,
    style: "sky",
    bass: [
      43, 43, 55, 43, 43, 43, 55, 43, 41, 41, 53, 41, 41, 41, 53, 41,
      39, 39, 51, 39, 39, 39, 51, 39, 38, 38, 50, 38, 38, 41, 43, 46,
      43, 43, 55, 43, 46, 46, 58, 46, 48, 48, 60, 48, 46, 46, 58, 46,
      39, 39, 51, 39, 41, 41, 53, 41, 38, 38, 50, 38, 42, 45, 50, 45,
    ],
    lead: [
      67, 0, 70, 0, 74, 0, 72, 70, 69, 0, 65, 0, 69, 0, 72, 0,
      70, 0, 67, 0, 63, 0, 67, 70, 69, 0, 66, 0, 62, 0, 0, 0,
      79, 0, 77, 0, 74, 0, 72, 70, 72, 0, 74, 0, 77, 0, 79, 0,
      75, 0, 74, 0, 72, 0, 70, 0, 69, 0, 72, 0, 74, 0, 69, 0,
    ],
    arp: [
      55, 58, 62, 58, 55, 58, 62, 58, 53, 57, 60, 57, 53, 57, 60, 57,
      51, 55, 58, 55, 51, 55, 58, 55, 50, 54, 57, 62, 57, 54, 50, 54,
      55, 58, 62, 58, 58, 62, 65, 62, 60, 63, 67, 63, 58, 62, 65, 62,
      51, 55, 58, 55, 53, 57, 60, 57, 50, 54, 57, 62, 57, 54, 50, 54,
    ],
  };

  // 스테이지 5 메인 BGM (160 BPM, 성층권 돌파 질주 B Minor 테마, 64스텝 루프)
  const STAGE5_TRACK = {
    bpm: 160,
    steps: 64,
    style: "sky",
    bass: [
      47, 47, 59, 47, 47, 47, 59, 47, 45, 45, 57, 45, 45, 45, 57, 45,
      43, 43, 55, 43, 43, 43, 55, 43, 42, 42, 54, 42, 42, 45, 47, 49,
      47, 47, 59, 47, 50, 50, 62, 50, 52, 52, 64, 52, 50, 50, 62, 50,
      43, 43, 55, 43, 45, 45, 57, 45, 42, 42, 54, 42, 46, 49, 54, 49,
    ],
    lead: [
      71, 0, 74, 0, 78, 0, 78, 76, 74, 0, 73, 0, 71, 0, 69, 0,
      67, 0, 71, 0, 74, 0, 73, 71, 70, 0, 73, 0, 78, 0, 0, 0,
      83, 0, 81, 0, 78, 0, 76, 74, 76, 0, 78, 0, 81, 0, 83, 0,
      79, 0, 78, 0, 76, 0, 74, 0, 73, 0, 76, 0, 78, 0, 73, 0,
    ],
    arp: [
      59, 62, 66, 62, 59, 62, 66, 62, 57, 61, 64, 61, 57, 61, 64, 61,
      55, 59, 62, 59, 55, 59, 62, 59, 54, 58, 61, 66, 61, 58, 54, 58,
      59, 62, 66, 62, 62, 66, 69, 66, 64, 67, 71, 67, 62, 66, 69, 66,
      55, 59, 62, 59, 57, 61, 64, 61, 54, 58, 61, 66, 61, 58, 54, 58,
    ],
  };

  // Stage 5 진보스 전용 BGM (168 BPM, 최후의 결전 ECLIPSE OVERDRIVE, 64스텝 루프)
  const TRUE_BOSS_TRACK = {
    bpm: 168,
    steps: 64,
    style: "final_boss",
    bass: [
      44, 44, 56, 44, 44, 44, 56, 44, 44, 44, 56, 44, 47, 45, 44, 43,
      44, 44, 56, 44, 47, 47, 59, 47, 49, 49, 61, 49, 51, 49, 47, 45,
      52, 52, 64, 52, 51, 51, 63, 51, 49, 49, 61, 49, 47, 47, 59, 47,
      45, 45, 57, 45, 44, 44, 56, 44, 51, 51, 63, 51, 51, 49, 47, 51,
    ],
    lead: [
      80, 0, 80, 83, 82, 0, 80, 0, 83, 0, 85, 0, 87, 0, 83, 0,
      88, 0, 87, 0, 85, 0, 83, 0, 82, 80, 82, 83, 85, 0, 80, 0,
      88, 0, 88, 87, 88, 0, 90, 0, 87, 0, 87, 85, 87, 0, 83, 0,
      85, 83, 82, 80, 83, 82, 80, 78, 87, 0, 85, 0, 83, 0, 82, 0,
    ],
    arp: [
      68, 71, 75, 71, 68, 71, 75, 71, 68, 71, 75, 80, 75, 71, 68, 71,
      71, 75, 78, 75, 73, 76, 80, 76, 75, 78, 82, 78, 75, 78, 82, 78,
      76, 80, 83, 80, 75, 79, 82, 79, 73, 76, 80, 76, 71, 75, 78, 75,
      69, 73, 76, 73, 68, 71, 75, 71, 75, 79, 82, 87, 82, 79, 75, 79,
    ],
  };

  const TRACKS = {
    select: SELECT_TRACK,
    stage1: STAGE1_TRACK,
    stage2: STAGE2_TRACK,
    stage3: STAGE3_TRACK,
    stage4: STAGE4_TRACK,
    stage5: STAGE5_TRACK,
    boss: BOSS_TRACK,
    final_boss: FINAL_BOSS_TRACK,
    true_boss: TRUE_BOSS_TRACK,
  };

  function scheduleStep(track, stepIdx, time, stepDur) {
    const s = stepIdx % track.steps;
    const style = track.style || "stage1";
    const isBoss = style === "boss" || style === "final_boss";
    const isFinal = style === "final_boss";
    const isMarch = style === "march";

    // 1) 베이스라인
    const bassNote = track.bass[s];
    if (bassNote > 0) {
      const bassMod = isFinal ? 230 : isBoss ? 190 : isMarch ? 165 : 140;
      playFmNote(midiToFreq(bassNote), time, stepDur * (isMarch ? 1.05 : 0.9), isMarch ? 0.31 : 0.28, 1, bassMod, "sawtooth");
    }

    // 2) 리드 멜로디
    const leadNote = track.lead[s];
    if (leadNote > 0) {
      const nextEmpty = track.lead[(s + 1) % track.steps] === 0;
      const dur = stepDur * (nextEmpty ? 1.85 : 0.92);
      const leadMod = isFinal ? 270 : isBoss ? 220 : style === "sky" ? 185 : 150;
      const leadVol = isFinal ? 0.23 : 0.2;
      playFmNote(midiToFreq(leadNote), time, dur, leadVol, 2, leadMod, isFinal ? "sawtooth" : "square");
    }

    // 3) 백킹 아르페지오 (은은하게 공간감 채움)
    const arpNote = track.arp[s];
    if (arpNote > 0 && (isFinal || s % 2 === 0)) {
      playFmNote(midiToFreq(arpNote), time, stepDur * 1.05, isFinal ? 0.095 : 0.085, 3, 60, "triangle");
    }

    // 4) 아케이드 드럼 비트
    const beatPos = s % 16;
    if (isFinal) {
      // 최종 보스: 초고속 질주 더블 킥 & 강렬한 스네어
      if (beatPos % 2 === 0 && beatPos !== 4 && beatPos !== 12) {
        playKick(time, 0.45);
      }
      if (beatPos === 4 || beatPos === 12 || beatPos === 15) {
        playSnare(time, beatPos === 15 ? 0.2 : 0.3);
      }
      playHat(time, beatPos === 14, s % 2 === 0 ? 0.09 : 0.055);
    } else if (isBoss) {
      // 보스전: 더블 킥 & 강렬한 스네어
      if (beatPos === 0 || beatPos === 2 || beatPos === 6 || beatPos === 8 || beatPos === 10 || beatPos === 14) {
        playKick(time, 0.44);
      }
      if (beatPos === 4 || beatPos === 12) {
        playSnare(time, 0.28);
      }
      if (s % 2 === 0) playHat(time, beatPos === 14, 0.085);
    } else if (isMarch) {
      // 스테이지 2: 묵직한 사막 철도 행진곡 드럼
      if (beatPos === 0 || beatPos === 4 || beatPos === 8 || beatPos === 12) {
        playKick(time, 0.44);
      }
      if (beatPos === 4 || beatPos === 12 || beatPos === 14 || beatPos === 15) {
        playSnare(time, beatPos >= 14 ? 0.16 : 0.27);
      }
      if (s % 2 === 0) playHat(time, beatPos === 8, 0.075);
    } else if (style === "sky") {
      // 스테이지 3: 빠르고 비장한 공중전 비트
      if (beatPos === 0 || beatPos === 3 || beatPos === 6 || beatPos === 8 || beatPos === 11 || beatPos === 14) {
        playKick(time, 0.42);
      }
      if (beatPos === 4 || beatPos === 12) {
        playSnare(time, 0.26);
      }
      if (s % 2 === 0) playHat(time, beatPos === 10 || beatPos === 14, 0.085);
    } else {
      // 스테이지 1: 경쾌한 90년대 락 비트
      if (beatPos === 0 || beatPos === 6 || beatPos === 8 || beatPos === 14) {
        playKick(time, 0.4);
      }
      if (beatPos === 4 || beatPos === 12) {
        playSnare(time, 0.24);
      }
      if (s % 2 === 0) playHat(time, beatPos === 10, 0.08);
    }
  }

  function sequencerTick() {
    if (!ctx || !currentTrack || bgmPaused) return;
    if (ctx.state === "suspended") return;

    const track = TRACKS[currentTrack] || STAGE1_TRACK;
    const stepDur = 60 / track.bpm / 4; // 16분음표 길이
    const lookahead = 0.12;

    if (nextStepTime < ctx.currentTime - 0.2) {
      nextStepTime = ctx.currentTime + 0.03;
    }

    while (nextStepTime < ctx.currentTime + lookahead) {
      if (!muted && bgmEnabled) {
        scheduleStep(track, currentStep, nextStepTime, stepDur);
      }
      nextStepTime += stepDur;
      currentStep = (currentStep + 1) % track.steps;
    }
  }

  function playBgm(trackName = "stage1") {
    unlock();
    if (currentTrack === trackName && seqTimer && !bgmPaused) return;
    currentTrack = trackName;
    bgmPaused = false;
    currentStep = 0;
    if (ctx) nextStepTime = ctx.currentTime + 0.05;
    updateGainBuses();

    if (!seqTimer) {
      seqTimer = setInterval(sequencerTick, 25);
    }
  }

  function stopBgm() {
    currentTrack = null;
    bgmPaused = false;
    if (seqTimer) {
      clearInterval(seqTimer);
      seqTimer = null;
    }
  }

  function pauseBgm() {
    bgmPaused = true;
    updateGainBuses();
  }

  function resumeBgm() {
    if (!currentTrack) return;
    bgmPaused = false;
    if (ctx) nextStepTime = ctx.currentTime + 0.05;
    updateGainBuses();
  }

  // ==================== 개별 효과음 ====================

  function playUi() {
    if (!canPlaySfx("ui", 35)) return;
    tone("square", 660, 880, 0.045, 0.13);
  }

  function playShoot(shipId = "falcon") {
    if (!canPlaySfx("shoot", 55)) return;

    if (shipId === "fortress") {
      tone("triangle", 220, 75, 0.085, 0.22);
      noise("lowpass", 900, 260, 0.07, 0.17);
    } else if (shipId === "valkyrie") {
      tone("sine", 980, 420, 0.048, 0.12);
      tone("triangle", 1480, 660, 0.036, 0.09);
    } else if (shipId === "spit") {
      tone("sawtooth", 760, 260, 0.045, 0.11);
      noise("bandpass", 2400, 1100, 0.03, 0.09, 0, 1.5);
    } else {
      tone("square", 460, 160, 0.05, 0.12);
      noise("bandpass", 1700, 700, 0.035, 0.1, 0, 1.2);
    }
  }

  function playHit(isArmored = false) {
    if (!canPlaySfx("hit", 40)) return;
    if (isArmored) {
      tone("triangle", 1180, 620, 0.045, 0.15);
      tone("square", 420, 240, 0.035, 0.09);
    } else {
      tone("square", 320, 140, 0.035, 0.1);
    }
  }

  function playExplosion(size = "small") {
    const gap = size === "small" ? 45 : 70;
    if (!canPlaySfx("exp_" + size, gap)) return;

    if (size === "small") {
      noise("lowpass", 1200, 180, 0.18, 0.26);
      tone("triangle", 170, 48, 0.15, 0.24);
    } else if (size === "medium") {
      noise("lowpass", 950, 120, 0.34, 0.36);
      tone("sawtooth", 140, 38, 0.28, 0.3);
    } else if (size === "large") {
      noise("lowpass", 820, 90, 0.52, 0.44);
      tone("triangle", 115, 32, 0.44, 0.38);
      noise("bandpass", 520, 160, 0.35, 0.22, 0.06, 0.8);
    } else {
      for (let i = 0; i < 4; i++) {
        const d = i * 0.16;
        noise("lowpass", 900 - i * 80, 80, 0.55, 0.44, d);
        tone("sawtooth", 125 - i * 12, 28, 0.48, 0.36, d);
      }
    }
  }

  function playPowerUp() {
    if (!canPlaySfx("power", 80)) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      tone("square", f, f * 1.01, 0.08, 0.17, i * 0.055);
    });
  }

  function playBombPickup() {
    if (!canPlaySfx("bomb_pick", 80)) return;
    tone("triangle", 392, 523.25, 0.1, 0.23, 0);
    tone("square", 587.33, 783.99, 0.14, 0.19, 0.08);
  }

  function playMedal(isMax = false) {
    if (!canPlaySfx("medal", 50)) return;
    if (isMax) {
      tone("sine", 1318.5, 1318.5, 0.07, 0.22, 0);
      tone("sine", 1760, 1760, 0.09, 0.24, 0.055);
      tone("triangle", 2637, 2637, 0.18, 0.22, 0.11);
    } else {
      tone("sine", 987.77, 987.77, 0.06, 0.17, 0);
      tone("triangle", 1318.5, 1318.5, 0.11, 0.16, 0.05);
    }
  }

  function playChargeReady() {
    if (!canPlaySfx("charge_ready", 300)) return;
    tone("sine", 740, 1110, 0.09, 0.17, 0);
    tone("triangle", 1110, 1480, 0.14, 0.18, 0.07);
  }

  function playChargeShot(type = "homing_rockets") {
    if (!canPlaySfx("charge_shot", 120)) return;
    if (type === "rail_pierce") {
      tone("sawtooth", 980, 220, 0.42, 0.3);
      tone("square", 490, 180, 0.45, 0.22, 0.03);
      noise("highpass", 1600, 600, 0.35, 0.22);
    } else if (type === "flak_shell") {
      tone("triangle", 260, 52, 0.36, 0.38);
      noise("lowpass", 1100, 140, 0.42, 0.38);
    } else if (type === "nova_burst" || type === "singularity") {
      tone("sine", 880, 140, 0.45, 0.3);
      tone("triangle", 1320, 280, 0.38, 0.24, 0.02);
      noise("bandpass", 2200, 380, 0.42, 0.24, 0, 1.1);
    } else {
      for (let i = 0; i < 4; i++) {
        noise("bandpass", 1800, 600, 0.14, 0.2, i * 0.05, 1.4);
        tone("sawtooth", 420 + i * 50, 210, 0.12, 0.15, i * 0.05);
      }
    }
  }

  function playBomb() {
    if (!canPlaySfx("bomb", 250)) return;
    tone("sawtooth", 190, 55, 0.9, 0.32);
    noise("lowpass", 650, 110, 1.1, 0.46);
    for (let i = 0; i < 3; i++) {
      noise("lowpass", 950, 120, 0.4, 0.36, 0.2 + i * 0.22);
      tone("triangle", 120, 34, 0.32, 0.32, 0.2 + i * 0.22);
    }
  }

  function playPlayerHit() {
    if (!canPlaySfx("player_hit", 200)) return;
    tone("sawtooth", 310, 65, 0.34, 0.36);
    noise("lowpass", 1000, 160, 0.32, 0.38);
  }

  function playWarning() {
    if (!canPlaySfx("warning", 1500)) return;
    for (let i = 0; i < 3; i++) {
      const d = i * 0.52;
      tone("sawtooth", 440, 820, 0.24, 0.22, d);
      tone("sawtooth", 820, 440, 0.24, 0.22, d + 0.24);
    }
  }

  function playBossPhase() {
    if (!canPlaySfx("boss_phase", 300)) return;
    noise("lowpass", 900, 120, 0.55, 0.4);
    tone("sawtooth", 140, 520, 0.42, 0.26, 0.08);
    tone("square", 280, 110, 0.35, 0.22, 0.42);
  }

  function playStageClear() {
    if (!canPlaySfx("clear", 500)) return;
    const melody = [
      [523.25, 0.12, 0.0],
      [659.25, 0.12, 0.12],
      [783.99, 0.12, 0.24],
      [1046.5, 0.28, 0.38],
      [783.99, 0.12, 0.68],
      [1046.5, 0.42, 0.82],
    ];
    melody.forEach(([freq, dur, delay]) => {
      tone("square", freq, freq, dur, 0.2, delay);
      tone("triangle", freq / 2, freq / 2, dur, 0.18, delay);
    });
  }

  function playGameOver() {
    if (!canPlaySfx("gameover", 500)) return;
    const notes = [
      [440, 0.16, 0.0],
      [392, 0.16, 0.18],
      [349.23, 0.18, 0.36],
      [293.66, 0.45, 0.56],
    ];
    notes.forEach(([freq, dur, delay]) => {
      tone("sawtooth", freq, freq * 0.96, dur, 0.18, delay);
    });
  }

  // 오락실 코인 투입음 (클래식 2음 B5 -> E6 차임)
  function playCoin() {
    if (!canPlaySfx("coin", 70)) return;
    tone("square", 987.77, 987.77, 0.075, 0.24, 0.0);
    tone("triangle", 1975.53, 1975.53, 0.07, 0.12, 0.0);
    tone("square", 1318.51, 1318.51, 0.36, 0.24, 0.075);
    tone("triangle", 2637.02, 2637.02, 0.32, 0.11, 0.075);
  }

  // 아케이드 커서 이동 틱음
  function playCursor() {
    if (!canPlaySfx("cursor", 35)) return;
    tone("square", 740, 920, 0.045, 0.14, 0.0);
  }

  // 아케이드 출격/확정 팡파레 톤
  function playConfirm() {
    if (!canPlaySfx("confirm", 90)) return;
    tone("square", 523.25, 523.25, 0.06, 0.18, 0.0);
    tone("square", 659.25, 659.25, 0.06, 0.18, 0.055);
    tone("square", 1046.5, 1046.5, 0.18, 0.22, 0.11);
    tone("triangle", 523.25, 1046.5, 0.18, 0.14, 0.11);
  }

  // CONTINUE? 카운트다운 초당 경고음
  function playTick() {
    if (!canPlaySfx("tick", 120)) return;
    tone("sawtooth", 330, 220, 0.11, 0.2, 0.0);
    tone("square", 660, 440, 0.07, 0.12, 0.0);
  }

  // 스테이지 클리어 보너스 점수 정산 틱음
  function playTally() {
    if (!canPlaySfx("tally", 40)) return;
    tone("square", 1180, 1480, 0.032, 0.11, 0.0);
  }

  // 이어하기(CONTINUE) 부활 상승 아르페지오
  function playContinue() {
    if (!canPlaySfx("continue", 200)) return;
    const notes = [440, 554.37, 659.25, 880, 1108.73];
    notes.forEach((f, idx) => {
      tone("square", f, f * 1.01, 0.09, 0.2, idx * 0.055);
      tone("triangle", f / 2, f / 2, 0.09, 0.14, idx * 0.055);
    });
  }

  // 그레이즈(아슬아슬 회피) 금속 스파크음
  function playGraze() {
    if (!canPlaySfx("graze", 45)) return;
    tone("sine", 1680, 2420, 0.04, 0.13);
    noise("highpass", 3200, 1800, 0.028, 0.07);
  }

  // 1UP EXTEND 팡파레
  function playExtend() {
    if (!canPlaySfx("extend", 400)) return;
    const notes = [659.25, 783.99, 1046.5, 1318.5, 1567.98, 2093.0];
    notes.forEach((f, idx) => {
      tone("square", f, f * 1.005, 0.085, 0.2, idx * 0.06);
      tone("triangle", f * 0.5, f * 0.5, 0.085, 0.16, idx * 0.06);
    });
  }

  // 탄 소거 황금 별 회수 딩음 (연쇄 시 상승 음계)
  let starPitchStep = 0;
  let lastStarTime = 0;
  function playStarPickup() {
    if (!canPlaySfx("star", 26)) return;
    const now = performance.now();
    if (now - lastStarTime > 380) starPitchStep = 0;
    else starPitchStep = Math.min(12, starPitchStep + 1);
    lastStarTime = now;
    const scale = Math.pow(1.06, starPitchStep);
    tone("sine", 1180 * scale, 1580 * scale, 0.048, 0.12);
  }

  // v3.0 테크니컬 보너스 / 숨겨진 훈장 고음 팡파레
  function playTechnicalBonus() {
    if (!canPlaySfx("tech_bonus", 200)) return;
    const notes = [880, 1108.73, 1318.5, 1760, 2217.46];
    notes.forEach((f, idx) => {
      tone("square", f, f * 1.01, 0.09, 0.2, idx * 0.045);
      tone("triangle", f * 0.5, f * 0.5, 0.1, 0.14, idx * 0.045);
    });
  }

  // v3.0 체인 번개 / EMP 스파크음
  function playLightning() {
    if (!canPlaySfx("lightning", 80)) return;
    noise("highpass", 2600, 900, 0.12, 0.18);
    tone("sawtooth", 1420, 340, 0.09, 0.14);
  }

  // v2.0 하이퍼 오버드라이브 발동 사운드
  function playHyperStart() {
    if (!canPlaySfx("hyper", 250)) return;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
    notes.forEach((f, idx) => {
      tone("sawtooth", f, f * 1.03, 0.14, 0.22, idx * 0.035);
      tone("triangle", f * 0.5, f * 0.5, 0.16, 0.16, idx * 0.035);
    });
    noise("bandpass", 1600, 3800, 0.28, 0.18, 0.05, 1.5);
  }

  // v2.0 최종 보스 가변/변신 중저음 굉음
  function playBossTransform() {
    if (!canPlaySfx("boss_tr", 300)) return;
    tone("sawtooth", 180, 58, 0.48, 0.3, 0.0);
    tone("square", 440, 880, 0.25, 0.16, 0.18);
    noise("lowpass", 1200, 260, 0.52, 0.28, 0.0, 1.2);
  }

  // v2.0 아케이드 무전 비프음
  function playRadioBeep() {
    if (!canPlaySfx("radio", 180)) return;
    tone("square", 1240, 1240, 0.035, 0.09, 0.0);
    tone("square", 1560, 1560, 0.045, 0.09, 0.05);
  }

  // v2.0 훈장(업적) 해금 팡파레
  function playMedalUnlock() {
    if (!canPlaySfx("medal_unlock", 250)) return;
    const notes = [587.33, 739.99, 880, 1174.66];
    notes.forEach((f, idx) => {
      tone("square", f, f, 0.11, 0.18, idx * 0.07);
      tone("triangle", f * 0.5, f * 0.5, 0.11, 0.13, idx * 0.07);
    });
  }

  // 새 기체 하단 재출격 & 스테이지 클리어 애프터버너 가속음
  function playRespawn() {
    if (!canPlaySfx("respawn", 180)) return;
    noise("bandpass", 420, 1900, 0.36, 0.24);
    tone("triangle", 190, 560, 0.32, 0.18);
  }

  return {
    unlock,
    isMuted,
    toggleMute,
    isBgmEnabled,
    isSfxEnabled,
    toggleBgm,
    toggleSfx,
    playBgm,
    stopBgm,
    pauseBgm,
    resumeBgm,
    playUi,
    playCoin,
    playCursor,
    playConfirm,
    playTick,
    playTally,
    playContinue,
    playGraze,
    playExtend,
    playStarPickup,
    playTechnicalBonus,
    playLightning,
    playHyperStart,
    playBossTransform,
    playRadioBeep,
    playMedalUnlock,
    playRespawn,
    playShoot,
    playHit,
    playExplosion,
    playPowerUp,
    playBombPickup,
    playMedal,
    playChargeReady,
    playChargeShot,
    playBomb,
    playPlayerHit,
    playWarning,
    playBossPhase,
    playStageClear,
    playGameOver,
  };
})();
