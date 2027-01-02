// audio.js - IRON WINGS 1944 v3.4 중앙 집중식 Web Audio API 90년대 아케이드 SoundEngine
// 100% 코드 합성 (외부 오디오 파일 없음) · FM 신스 BGM 8트랙 시퀀서 + 아케이드 SFX 엔진
const SoundEngine = (() => {
  const MUTE_KEY = "iron_wings_1944_muted";
  const BGM_KEY = "iron_wings_1944_bgm";
  const SFX_KEY = "iron_wings_1944_sfx";
  const BGM_VOL_KEY = "iron_wings_1944_bgm_vol";
  const SFX_VOL_KEY = "iron_wings_1944_sfx_vol";

  // BGM은 효과음(타격·폭발)을 가리지 않도록 기본 40% 밸런스 유지
  const BGM_BASE_BALANCE = 0.40;
  const MASTER_LEVEL = 0.72;

  let ctx = null;
  let bgmGain = null;
  let sfxGain = null;
  let compressor = null;
  let masterGain = null;

  // 초기화 시 최초 1회만 생성·캐싱해 재사용하는 노이즈 버퍼
  let whiteNoiseBuffer = null;
  let pinkNoiseBuffer = null;

  // 사용자 오디오 설정 (localStorage 연동)
  let muted = false;
  let bgmEnabled = true;
  let sfxEnabled = true;
  let bgmVolume = 1.0; // 0.0 ~ 1.0
  let sfxVolume = 1.0; // 0.0 ~ 1.0

  // SFX 쓰로틀링(Throttling) 기록
  const lastPlayed = {};

  // BGM Lookahead 시퀀서 상태
  let currentTrack = null;
  let userPaused = false;
  let hiddenPaused = false;
  let seqTimer = null;
  let fadeTimer = null;
  let nextStepTime = 0;
  let currentStep = 0;
  let starPitchStep = 0;
  let lastStarTime = 0;

  // localStorage 설정 복원
  try {
    muted = localStorage.getItem(MUTE_KEY) === "1";
    bgmEnabled = localStorage.getItem(BGM_KEY) !== "0";
    sfxEnabled = localStorage.getItem(SFX_KEY) !== "0";
    const savedBgmVol = parseFloat(localStorage.getItem(BGM_VOL_KEY));
    if (Number.isFinite(savedBgmVol)) bgmVolume = Math.max(0, Math.min(1, savedBgmVol));
    const savedSfxVol = parseFloat(localStorage.getItem(SFX_VOL_KEY));
    if (Number.isFinite(savedSfxVol)) sfxVolume = Math.max(0, Math.min(1, savedSfxVol));
  } catch (_) {}

  function midiToFreq(note) {
    return 440 * Math.pow(2, (note - 69) / 12);
  }

  function targetBgmGain() {
    if (muted || !bgmEnabled || userPaused || hiddenPaused) return 0;
    return BGM_BASE_BALANCE * bgmVolume;
  }

  function targetSfxGain() {
    if (muted || !sfxEnabled) return 0;
    return sfxVolume;
  }

  function updateGainBuses(rampSec = 0.025) {
    if (!ctx || !masterGain || !bgmGain || !sfxGain) return;
    const now = ctx.currentTime;
    const tc = Math.max(0.008, rampSec);
    masterGain.gain.setTargetAtTime(muted ? 0 : MASTER_LEVEL, now, 0.015);
    bgmGain.gain.setTargetAtTime(targetBgmGain(), now, tc);
    sfxGain.gain.setTargetAtTime(targetSfxGain(), now, 0.015);
  }

  // 화이트 노이즈 버퍼 최초 1회 생성
  function createWhiteNoiseBuffer(audioCtx, durationSec) {
    const length = Math.floor(audioCtx.sampleRate * durationSec);
    const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  // 핑크 노이즈 버퍼 최초 1회 생성 (Paul Kellet IIR 필터 근사 - 묵직한 폭발/충격파용)
  function createPinkNoiseBuffer(audioCtx, durationSec) {
    const length = Math.floor(audioCtx.sampleRate * durationSec);
    const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11));
      b6 = white * 0.115926;
    }
    return buffer;
  }

  // 오디오 컨텍스트 초기화 & 마스터 라우팅 구성
  // [BGM Gain] + [SFX Gain] -> DynamicsCompressorNode -> Master Gain -> ctx.destination
  function unlock() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;

      ctx = new AudioCtx();

      bgmGain = ctx.createGain();
      sfxGain = ctx.createGain();

      compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-16, ctx.currentTime);
      compressor.knee.setValueAtTime(14, ctx.currentTime);
      compressor.ratio.setValueAtTime(6, ctx.currentTime);
      compressor.attack.setValueAtTime(0.002, ctx.currentTime);
      compressor.release.setValueAtTime(0.14, ctx.currentTime);

      masterGain = ctx.createGain();

      bgmGain.connect(compressor);
      sfxGain.connect(compressor);
      compressor.connect(masterGain);
      masterGain.connect(ctx.destination);

      // 노이즈 버퍼 2종 최초 1회 캐싱
      whiteNoiseBuffer = createWhiteNoiseBuffer(ctx, 2.0);
      pinkNoiseBuffer = createPinkNoiseBuffer(ctx, 2.0);

      updateGainBuses(0.01);
    }

    if (ctx.state === "suspended") {
      ctx.resume().then(() => {
        if (currentTrack && !userPaused && !hiddenPaused) {
          nextStepTime = ctx.currentTime + 0.04;
          updateGainBuses(0.04);
        }
      }).catch(() => {});
    }
    return true;
  }

  // 첫 사용자 상호작용(터치/클릭/키 입력) 시 자동 AudioContext.resume()
  if (typeof window !== "undefined") {
    const autoUnlock = () => {
      if (!ctx || ctx.state === "suspended") {
        unlock();
      }
    };
    window.addEventListener("pointerdown", autoUnlock, { passive: true });
    window.addEventListener("touchstart", autoUnlock, { passive: true });
    window.addEventListener("keydown", autoUnlock, { passive: true });
  }

  // 탭 전환 / 모바일 백그라운드 진입 시 BGM 자동 일시정지 및 복귀 시 자연 재개
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        hiddenPaused = true;
        updateGainBuses(0.04);
      } else {
        hiddenPaused = false;
        if (ctx && ctx.state === "suspended") {
          ctx.resume().catch(() => {});
        }
        if (ctx && currentTrack && !userPaused) {
          nextStepTime = ctx.currentTime + 0.06;
        }
        updateGainBuses(0.08);
      }
    });
  }

  function canPlaySfx(key, minGapMs) {
    if (muted || !sfxEnabled || sfxVolume <= 0.001) return false;
    if (!ctx) unlock();
    if (!ctx || ctx.state === "suspended") return false;

    const now = performance.now();
    if (minGapMs && lastPlayed[key] && now - lastPlayed[key] < minGapMs) {
      return false;
    }
    lastPlayed[key] = now;
    return true;
  }

  // ==================== 설정 & 상태 API ====================

  function isMuted() { return muted; }
  function isBgmEnabled() { return bgmEnabled; }
  function isSfxEnabled() { return sfxEnabled; }
  function getBgmVolume() { return bgmVolume; }
  function getSfxVolume() { return sfxVolume; }
  function getCurrentTrack() { return currentTrack; }

  function toggleMute() {
    muted = !muted;
    try { localStorage.setItem(MUTE_KEY, muted ? "1" : "0"); } catch (_) {}
    if (!muted) unlock();
    updateGainBuses();
    if (!muted) playUi();
    return muted;
  }

  function toggleBgm() {
    bgmEnabled = !bgmEnabled;
    try { localStorage.setItem(BGM_KEY, bgmEnabled ? "1" : "0"); } catch (_) {}
    if (bgmEnabled) unlock();
    updateGainBuses();
    playUi();
    return bgmEnabled;
  }

  function toggleSfx() {
    sfxEnabled = !sfxEnabled;
    try { localStorage.setItem(SFX_KEY, sfxEnabled ? "1" : "0"); } catch (_) {}
    if (sfxEnabled) unlock();
    updateGainBuses();
    if (sfxEnabled) playUi();
    return sfxEnabled;
  }

  function setBgmVolume(vol) {
    bgmVolume = Math.max(0, Math.min(1, Number(vol) || 0));
    try { localStorage.setItem(BGM_VOL_KEY, bgmVolume.toFixed(2)); } catch (_) {}
    if (bgmVolume > 0 && !bgmEnabled) {
      bgmEnabled = true;
      try { localStorage.setItem(BGM_KEY, "1"); } catch (_) {}
    }
    unlock();
    updateGainBuses(0.02);
    return bgmVolume;
  }

  function setSfxVolume(vol) {
    sfxVolume = Math.max(0, Math.min(1, Number(vol) || 0));
    try { localStorage.setItem(SFX_VOL_KEY, sfxVolume.toFixed(2)); } catch (_) {}
    if (sfxVolume > 0 && !sfxEnabled) {
      sfxEnabled = true;
      try { localStorage.setItem(SFX_KEY, "1"); } catch (_) {}
    }
    unlock();
    updateGainBuses(0.02);
    return sfxVolume;
  }

  // ==================== 핵심 합성 프리미티브 (FM · 피치 엔벨로프 · 노이즈) ====================

  // 피치 엔벨로프 오실레이터 (SFX 버스)
  function pitchTone(type, startFreq, endFreq, duration, volume, delay = 0, attack = 0.004) {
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
    gain.gain.linearRampToValueAtTime(volume, t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(gain);
    gain.connect(sfxGain);

    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  // FM 변조 SFX 신스 (캐리어 + 모듈레이터 + 옵션 필터)
  function fmSfx({
    startFreq,
    endFreq = startFreq,
    duration,
    volume,
    delay = 0,
    carrierType = "sine",
    modType = "sine",
    modRatio = 2,
    modIndex = 180,
    modEndIndex = 15,
    attack = 0.004,
    filterType = null,
    filterStart = 4200,
    filterEnd = 900,
  }) {
    if (!ctx || !sfxGain) return;
    const t0 = ctx.currentTime + delay;

    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const env = ctx.createGain();

    carrier.type = carrierType;
    carrier.frequency.setValueAtTime(Math.max(20, startFreq), t0);
    if (endFreq !== startFreq) {
      carrier.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
    }

    mod.type = modType;
    mod.frequency.setValueAtTime(Math.max(20, startFreq * modRatio), t0);
    if (endFreq !== startFreq) {
      mod.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq * modRatio), t0 + duration);
    }

    modGain.gain.setValueAtTime(Math.max(1, modIndex), t0);
    modGain.gain.exponentialRampToValueAtTime(Math.max(1, modEndIndex), t0 + duration);

    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(volume, t0 + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);

    if (filterType) {
      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(Math.max(40, filterStart), t0);
      if (filterEnd !== filterStart) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(40, filterEnd), t0 + duration);
      }
      carrier.connect(filter);
      filter.connect(env);
    } else {
      carrier.connect(env);
    }

    env.connect(sfxGain);

    carrier.start(t0);
    mod.start(t0);
    carrier.stop(t0 + duration + 0.025);
    mod.stop(t0 + duration + 0.025);
  }

  // 캐싱된 화이트/핑크 노이즈 필터 스윕 (SFX 버스)
  function filteredNoise({
    kind = "white",
    filterType = "lowpass",
    freqStart,
    freqEnd = freqStart,
    duration,
    volume,
    delay = 0,
    q = 1.0,
    attack = 0.006,
  }) {
    const buf = kind === "pink" ? pinkNoiseBuffer : whiteNoiseBuffer;
    if (!ctx || !sfxGain || !buf) return;

    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(q, t0);
    filter.frequency.setValueAtTime(Math.max(35, freqStart), t0);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(35, freqEnd), t0 + duration);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(sfxGain);

    const maxOffset = Math.max(0.01, buf.duration - duration - 0.05);
    src.start(t0, Math.random() * Math.min(0.6, maxOffset), duration + 0.03);
    src.stop(t0 + duration + 0.04);
  }

  // ==================== 90년대 아케이드 FM 신스 BGM 시퀀서 ====================

  function playBgmFmVoice(freq, time, dur, cfg) {
    if (!ctx || !bgmGain) return;
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    carrier.type = cfg.type || "sawtooth";
    carrier.frequency.setValueAtTime(freq, time);

    mod.type = "sine";
    mod.frequency.setValueAtTime(freq * (cfg.modRatio || 2), time);
    const modIndex = cfg.modIndex || 150;
    modGain.gain.setValueAtTime(modIndex, time);
    modGain.gain.exponentialRampToValueAtTime(Math.max(6, modIndex * 0.16), time + dur);

    const fMul = cfg.filterMul || 5.5;
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(Math.min(6400, freq * fMul), time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(360, freq * 2.0), time + dur);

    const vol = cfg.vol || 0.2;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(vol, time + 0.007);
    env.gain.setValueAtTime(vol * 0.78, time + dur * 0.62);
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

  function playDrumKick(time, vol = 0.42, punch = 150) {
    if (!ctx || !bgmGain) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(punch, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.085);
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.125);
    osc.connect(gain);
    gain.connect(bgmGain);
    osc.start(time);
    osc.stop(time + 0.14);
  }

  function playDrumSnare(time, vol = 0.24, toneFreq = 215) {
    if (!ctx || !bgmGain || !whiteNoiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = whiteNoiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(2050, time);
    filter.Q.setValueAtTime(0.85, time);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.11);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(bgmGain);
    src.start(time, Math.random() * 0.4, 0.12);
    src.stop(time + 0.13);

    // 스네어 바디
    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(toneFreq, time);
    osc.frequency.exponentialRampToValueAtTime(105, time + 0.055);
    og.gain.setValueAtTime(vol * 0.65, time);
    og.gain.exponentialRampToValueAtTime(0.0001, time + 0.07);
    osc.connect(og);
    og.connect(bgmGain);
    osc.start(time);
    osc.stop(time + 0.08);
  }

  function playDrumHat(time, open = false, vol = 0.085) {
    if (!ctx || !bgmGain || !whiteNoiseBuffer) return;
    const dur = open ? 0.105 : 0.03;
    const src = ctx.createBufferSource();
    src.buffer = whiteNoiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.setValueAtTime(7200, time);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(bgmGain);
    src.start(time, Math.random() * 0.4, dur + 0.01);
    src.stop(time + dur + 0.02);
  }

  function scheduleDrums(drumStyle, s, time) {
    const b = s % 16;
    switch (drumStyle) {
      case "arcade_groove": // title
        if (b === 0 || b === 6 || b === 10) playDrumKick(time, 0.36, 138);
        if (b === 4 || b === 12) playDrumSnare(time, 0.21, 220);
        if (s % 2 === 0) playDrumHat(time, b === 14, 0.075);
        break;
      case "rail_march": // stage2 - 철도/전차 기계식 행진 리듬
        if (b === 0 || b === 4 || b === 8 || b === 12) playDrumKick(time, 0.44, 155);
        if (b === 4 || b === 12 || b === 14 || b === 15) playDrumSnare(time, b >= 14 ? 0.17 : 0.27, 195);
        if (s % 2 === 0 || b === 7 || b === 15) playDrumHat(time, b === 8, 0.07);
        break;
      case "sky_drive": // stage3 - 성층권 신코페이션 고속 비트
        if (b === 0 || b === 3 || b === 6 || b === 8 || b === 11 || b === 14) playDrumKick(time, 0.42, 152);
        if (b === 4 || b === 12) playDrumSnare(time, 0.26, 225);
        if (s % 2 === 0) playDrumHat(time, b === 10 || b === 14, 0.085);
        break;
      case "arctic_pulse": // stage4 - 차갑고 정밀한 16비트 하이햇 펄스
        if (b === 0 || b === 6 || b === 8 || b === 12) playDrumKick(time, 0.39, 140);
        if (b === 4 || b === 12) playDrumSnare(time, 0.23, 240);
        playDrumHat(time, b === 14, s % 2 === 0 ? 0.08 : 0.042);
        break;
      case "orbital_rush": // stage5 - 우주 돌입 추진력 투비트
        if (b === 0 || b === 2 || b === 6 || b === 8 || b === 10 || b === 14) playDrumKick(time, 0.43, 158);
        if (b === 4 || b === 12 || b === 15) playDrumSnare(time, b === 15 ? 0.17 : 0.28, 220);
        if (s % 2 === 0) playDrumHat(time, b === 6 || b === 14, 0.085);
        break;
      case "boss_metal": // boss ST.1~4 - 공격적 보스 더블 킥
        if (b === 0 || b === 2 || b === 6 || b === 8 || b === 10 || b === 14) playDrumKick(time, 0.45, 162);
        if (b === 4 || b === 12) playDrumSnare(time, 0.29, 205);
        if (s % 2 === 0) playDrumHat(time, b === 14, 0.085);
        break;
      case "final_overdrive": // final_boss ST.5 - 초고속 파이널 더블 킥 & 필인
        if (b % 2 === 0 && b !== 4 && b !== 12) playDrumKick(time, 0.46, 168);
        if (b === 4 || b === 12 || b === 15) playDrumSnare(time, b === 15 ? 0.21 : 0.31, 210);
        playDrumHat(time, b === 14, s % 2 === 0 ? 0.09 : 0.055);
        break;
      case "arcade_rock": // stage1 - 호쾌한 90년대 락 비트
      default:
        if (b === 0 || b === 6 || b === 8 || b === 14) playDrumKick(time, 0.41, 148);
        if (b === 4 || b === 12) playDrumSnare(time, 0.25, 215);
        if (s % 2 === 0) playDrumHat(time, b === 10, 0.08);
        break;
    }
  }

  function scheduleStep(track, stepIdx, time, stepDur) {
    const s = stepIdx % track.steps;
    const synth = track.synth || {};

    // Ch.1 드라이빙 베이스
    const bassNote = track.bass[s];
    if (bassNote > 0) {
      const nextBassEmpty = track.bass[(s + 1) % track.steps] === 0;
      const bDur = stepDur * (nextBassEmpty ? 1.45 : 0.92);
      playBgmFmVoice(midiToFreq(bassNote), time, bDur, synth.bass || { type: "sawtooth", modRatio: 1, modIndex: 150, vol: 0.28 });
    }

    // Ch.2 FM 리드 신스
    const leadNote = track.lead[s];
    if (leadNote > 0) {
      const nextLeadEmpty = track.lead[(s + 1) % track.steps] === 0;
      const lDur = stepDur * (nextLeadEmpty ? 1.85 : 0.92);
      playBgmFmVoice(midiToFreq(leadNote), time, lDur, synth.lead || { type: "square", modRatio: 2, modIndex: 175, vol: 0.21 });
    }

    // Ch.3 하모니 / 아르페지오
    const arpNote = track.arp[s];
    const denseArp = track.drumStyle === "final_overdrive" || track.drumStyle === "arctic_pulse" || track.drumStyle === "orbital_rush";
    if (arpNote > 0 && (denseArp || s % 2 === 0)) {
      playBgmFmVoice(midiToFreq(arpNote), time, stepDur * 1.05, synth.arp || { type: "triangle", modRatio: 3, modIndex: 60, vol: 0.085 });
    }

    // Ch.4 아케이드 드럼
    scheduleDrums(track.drumStyle, s, time);
  }

  function resolveTrack(trackName) {
    const bank = typeof BGM_TRACKS !== "undefined" ? BGM_TRACKS : null;
    if (!bank) return null;
    return bank[trackName] || bank.stage1 || null;
  }

  function sequencerTick() {
    if (!ctx || !currentTrack || userPaused || hiddenPaused) return;
    if (ctx.state === "suspended") return;

    const track = resolveTrack(currentTrack);
    if (!track) return;

    const stepDur = 60 / track.bpm / 4; // 16분음표
    const lookahead = 0.12;

    if (nextStepTime < ctx.currentTime - 0.2) {
      nextStepTime = ctx.currentTime + 0.03;
    }

    while (nextStepTime < ctx.currentTime + lookahead) {
      if (!muted && bgmEnabled && bgmVolume > 0.001) {
        scheduleStep(track, currentStep, nextStepTime, stepDur);
      }
      nextStepTime += stepDur;
      currentStep = (currentStep + 1) % track.steps;
    }
  }

  function playBgm(trackName = "stage1", opts = {}) {
    unlock();
    const resolved = resolveTrack(trackName);
    const canonicalName = resolved ? resolved.id : trackName;

    if (fadeTimer) {
      clearTimeout(fadeTimer);
      fadeTimer = null;
    }

    // 같은 트랙이 이미 재생 중이면 끊지 않고 유지
    if (currentTrack === canonicalName && seqTimer && !userPaused) {
      updateGainBuses(0.06);
      return;
    }

    const fadeOutSec = currentTrack && seqTimer && !userPaused ? (opts.fadeOut ?? 0.22) : 0;

    const startNewTrack = () => {
      currentTrack = canonicalName;
      userPaused = false;
      currentStep = 0;
      if (ctx) {
        nextStepTime = ctx.currentTime + 0.04;
        if (bgmGain) {
          bgmGain.gain.cancelScheduledValues(ctx.currentTime);
          bgmGain.gain.setValueAtTime(0.0001, ctx.currentTime);
          bgmGain.gain.linearRampToValueAtTime(targetBgmGain(), ctx.currentTime + 0.12);
        }
      }
      if (!seqTimer) {
        seqTimer = setInterval(sequencerTick, 25);
      }
    };

    if (fadeOutSec > 0 && ctx && bgmGain) {
      const now = ctx.currentTime;
      bgmGain.gain.cancelScheduledValues(now);
      bgmGain.gain.setValueAtTime(Math.max(0.0001, bgmGain.gain.value), now);
      bgmGain.gain.linearRampToValueAtTime(0.0001, now + fadeOutSec);
      fadeTimer = setTimeout(() => {
        fadeTimer = null;
        startNewTrack();
      }, Math.round(fadeOutSec * 1000));
    } else {
      startNewTrack();
    }
  }

  function stopBgm(fadeSec = 0.18) {
    if (fadeTimer) {
      clearTimeout(fadeTimer);
      fadeTimer = null;
    }
    if (!currentTrack && !seqTimer) return;

    const clearSeq = () => {
      currentTrack = null;
      userPaused = false;
      if (seqTimer) {
        clearInterval(seqTimer);
        seqTimer = null;
      }
    };

    if (fadeSec > 0 && ctx && bgmGain && !muted && bgmEnabled) {
      const now = ctx.currentTime;
      bgmGain.gain.cancelScheduledValues(now);
      bgmGain.gain.setValueAtTime(Math.max(0.0001, bgmGain.gain.value), now);
      bgmGain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
      fadeTimer = setTimeout(() => {
        fadeTimer = null;
        clearSeq();
      }, Math.round(fadeSec * 1000));
    } else {
      clearSeq();
    }
  }

  function pauseBgm() {
    userPaused = true;
    updateGainBuses(0.04);
  }

  function resumeBgm() {
    if (!currentTrack) return;
    userPaused = false;
    if (ctx) nextStepTime = ctx.currentTime + 0.05;
    updateGainBuses(0.06);
  }

  // ==================== 90년대 오락실 SFX 합성 (FM · 피치 · 필터 노이즈) ====================

  // 1-A. 동전 투입: 오락실 특유의 밝은 FM 벨 + 스퀘어 2연음 "띠링!"
  function playCoin() {
    if (!canPlaySfx("coin", 70)) return;
    // B5 (987.77 Hz) -> E6 (1318.51 Hz) FM 벨 조합
    fmSfx({ startFreq: 987.77, duration: 0.085, volume: 0.24, carrierType: "sine", modRatio: 3.5, modIndex: 420, modEndIndex: 40 });
    pitchTone("square", 987.77, 987.77, 0.075, 0.10, 0);

    fmSfx({ startFreq: 1318.51, duration: 0.42, volume: 0.26, delay: 0.075, carrierType: "sine", modRatio: 3.5, modIndex: 520, modEndIndex: 30 });
    pitchTone("square", 1318.51, 1318.51, 0.34, 0.11, 0.075);
  }

  // 1-B. 기체 선택 / 메뉴 이동: 기계식 "철컥" 클릭음
  function playUi() {
    if (!canPlaySfx("ui", 35)) return;
    filteredNoise({ kind: "white", filterType: "bandpass", freqStart: 3600, freqEnd: 1600, duration: 0.024, volume: 0.14, q: 2.2, attack: 0.002 });
    fmSfx({ startFreq: 760, endFreq: 520, duration: 0.036, volume: 0.13, carrierType: "square", modRatio: 2.4, modIndex: 220, modEndIndex: 20, attack: 0.002 });
  }

  function playCursor() {
    if (!canPlaySfx("cursor", 35)) return;
    filteredNoise({ kind: "white", filterType: "highpass", freqStart: 2800, freqEnd: 4400, duration: 0.02, volume: 0.12, attack: 0.002 });
    fmSfx({ startFreq: 880, endFreq: 1120, duration: 0.04, volume: 0.14, carrierType: "square", modRatio: 2.0, modIndex: 180, modEndIndex: 30, attack: 0.002 });
  }

  // 게임 시작 / 확정 밝은 2~3연음 FM 팡파르
  function playConfirm() {
    if (!canPlaySfx("confirm", 90)) return;
    const notes = [523.25, 659.25, 1046.5];
    notes.forEach((f, i) => {
      const d = i * 0.055;
      const dur = i === 2 ? 0.24 : 0.07;
      fmSfx({ startFreq: f, duration: dur, volume: 0.2, delay: d, carrierType: "square", modRatio: 2, modIndex: 240, modEndIndex: 30 });
      pitchTone("triangle", f * 0.5, f * 0.5, dur, 0.12, d);
    });
  }

  // 1-C. 출격(Sortie): 짧은 제트 엔진 점화 상승음
  function playSortie() {
    if (!canPlaySfx("sortie", 200)) return;
    // 점화 버스트 + 애프터버너 상승 스윕
    filteredNoise({ kind: "pink", filterType: "bandpass", freqStart: 260, freqEnd: 2400, duration: 0.48, volume: 0.34, q: 1.4, attack: 0.02 });
    filteredNoise({ kind: "white", filterType: "highpass", freqStart: 1200, freqEnd: 4600, duration: 0.36, volume: 0.14, delay: 0.08, attack: 0.03 });
    fmSfx({ startFreq: 130, endFreq: 680, duration: 0.44, volume: 0.22, carrierType: "sawtooth", modRatio: 1.5, modIndex: 260, modEndIndex: 90, filterType: "lowpass", filterStart: 700, filterEnd: 3200 });
  }

  // 2-A. 아군 일반 샷: 고속 연사 리듬에 맞춘 경쾌하고 쨉싼 아케이드 기관포 펀치 (최소 65ms 쓰로틀, 귀 피로 최소화)
  function playShoot(shipId = "falcon") {
    if (!canPlaySfx("shoot", 65)) return;

    if (shipId === "fortress") {
      // 중장갑 중포: 묵직하고 깔끔한 저역 펀치
      pitchTone("triangle", 220, 68, 0.062, 0.135, 0, 0.002);
      filteredNoise({ kind: "pink", filterType: "lowpass", freqStart: 920, freqEnd: 220, duration: 0.048, volume: 0.10 });
    } else if (shipId === "valkyrie") {
      // 플라즈마/레이저: 타이트한 중역 FM 펄스
      fmSfx({ startFreq: 580, endFreq: 195, duration: 0.044, volume: 0.088, carrierType: "triangle", modRatio: 2, modIndex: 120, modEndIndex: 18, attack: 0.002 });
      pitchTone("sine", 320, 130, 0.038, 0.082, 0, 0.002);
    } else if (shipId === "tempest") {
      // 전진익 요격기: 날카롭고 경쾌한 초고속 윈드 발칸
      fmSfx({ startFreq: 720, endFreq: 260, duration: 0.038, volume: 0.085, carrierType: "triangle", modRatio: 2.5, modIndex: 140, modEndIndex: 20, attack: 0.002 });
      filteredNoise({ kind: "white", filterType: "bandpass", freqStart: 2400, freqEnd: 1150, duration: 0.022, volume: 0.055, q: 1.5 });
    } else if (shipId === "crimson") {
      // 중전폭기: 묵직하고 깔끔한 중기관포 펀치
      pitchTone("triangle", 250, 82, 0.052, 0.12, 0, 0.002);
      filteredNoise({ kind: "pink", filterType: "lowpass", freqStart: 1100, freqEnd: 280, duration: 0.040, volume: 0.088 });
    } else if (shipId === "spit") {
      // 고속 기관포: 타이트하고 시원한 아케이드 펄스
      pitchTone("square", 360, 120, 0.036, 0.075, 0, 0.002);
      pitchTone("triangle", 200, 78, 0.042, 0.095, 0, 0.002);
      filteredNoise({ kind: "white", filterType: "bandpass", freqStart: 1850, freqEnd: 820, duration: 0.024, volume: 0.055, q: 1.4 });
    } else {
      // 기본 팔콘: 스트라이커즈 스타일 경쾌한 중저역 기관포
      pitchTone("triangle", 280, 92, 0.046, 0.115, 0, 0.002);
      pitchTone("square", 420, 148, 0.036, 0.068, 0, 0.002);
      filteredNoise({ kind: "white", filterType: "bandpass", freqStart: 1480, freqEnd: 620, duration: 0.024, volume: 0.052, q: 1.2 });
    }
  }

  // 2-B. 적 피격음(Armor Hit): 샷음을 뚫고 찰지게 꽂히는 오락실 금속 "탁-탁-탁!" (최소 38ms 쓰로틀)
  function playHit(isArmored = false) {
    if (!canPlaySfx("hit", 38)) return;
    if (isArmored) {
      // 보스·중장갑: 단단하고 명쾌한 메탈 임팩트 + 저중역 어택
      filteredNoise({ kind: "white", filterType: "bandpass", freqStart: 1650, freqEnd: 720, duration: 0.045, volume: 0.22, q: 2.1, attack: 0.0015 });
      fmSfx({ startFreq: 560, endFreq: 205, duration: 0.052, volume: 0.21, carrierType: "triangle", modRatio: 2.75, modIndex: 420, modEndIndex: 45, attack: 0.0015 });
      pitchTone("sine", 175, 78, 0.048, 0.17, 0, 0.0015);
    } else {
      // 일반 적: 명쾌하고 찰진 아케이드 타격음
      filteredNoise({ kind: "white", filterType: "bandpass", freqStart: 2650, freqEnd: 1180, duration: 0.032, volume: 0.175, q: 2.3, attack: 0.0015 });
      fmSfx({ startFreq: 920, endFreq: 360, duration: 0.036, volume: 0.155, carrierType: "square", modRatio: 3.0, modIndex: 310, modEndIndex: 28, attack: 0.0015 });
    }
  }

  // 3. 폭발 3단계 (소형 잡몹 / 중형 폭격기·포탑 / 대형·보스 다단 연쇄)
  function playExplosion(size = "small") {
    const gap = size === "small" ? 45 : 70;
    if (!canPlaySfx("exp_" + size, gap)) return;

    if (size === "small") {
      // 소형 폭발: 짧고 경쾌한 "펑!" (필터 노이즈 + 빠른 킥 드롭)
      filteredNoise({ kind: "white", filterType: "lowpass", freqStart: 1650, freqEnd: 220, duration: 0.17, volume: 0.28, attack: 0.004 });
      pitchTone("sine", 185, 48, 0.13, 0.26, 0, 0.003);
      fmSfx({ startFreq: 240, endFreq: 68, duration: 0.11, volume: 0.15, carrierType: "triangle", modRatio: 1.7, modIndex: 200, modEndIndex: 20 });
    } else if (size === "medium") {
      // 중형 폭발: 묵직한 "쾅!" (로우패스 스윕 핑크 노이즈 + 서브 베이스)
      filteredNoise({ kind: "pink", filterType: "lowpass", freqStart: 1200, freqEnd: 110, duration: 0.36, volume: 0.40, q: 1.2 });
      filteredNoise({ kind: "white", filterType: "bandpass", freqStart: 920, freqEnd: 240, duration: 0.22, volume: 0.18, q: 1.1 });
      pitchTone("sine", 130, 34, 0.30, 0.34, 0, 0.004);
      fmSfx({ startFreq: 165, endFreq: 42, duration: 0.26, volume: 0.20, carrierType: "sawtooth", modRatio: 1.4, modIndex: 260, modEndIndex: 25 });
    } else if (size === "large") {
      // 대형 폭발: 강렬한 3단 아케이드 충격 + 깊은 우퍼 서브베이스
      filteredNoise({ kind: "pink", filterType: "lowpass", freqStart: 1250, freqEnd: 75, duration: 0.62, volume: 0.54, q: 1.4 });
      pitchTone("sine", 120, 24, 0.54, 0.48, 0, 0.003);
      filteredNoise({ kind: "white", filterType: "bandpass", freqStart: 950, freqEnd: 160, duration: 0.42, volume: 0.28, delay: 0.05, q: 0.9 });
      fmSfx({ startFreq: 165, endFreq: 30, duration: 0.48, volume: 0.28, delay: 0.04, carrierType: "sawtooth", modRatio: 1.35, modIndex: 360, modEndIndex: 30 });
    } else {
      // 보스 격파: "콰-콰-콰쾅!" 5단 연쇄 폭발 + 거대한 파이널 저음 울림
      const bursts = [0, 0.15, 0.31, 0.48, 0.68];
      bursts.forEach((d, idx) => {
        const isFinal = idx === bursts.length - 1;
        const dur = isFinal ? 0.92 : 0.42;
        const vol = isFinal ? 0.52 : 0.38;
        filteredNoise({ kind: "pink", filterType: "lowpass", freqStart: 1150 - idx * 90, freqEnd: 65, duration: dur, volume: vol, delay: d, q: 1.2 });
        filteredNoise({ kind: "white", filterType: "bandpass", freqStart: 1400 - idx * 120, freqEnd: 180, duration: dur * 0.65, volume: vol * 0.48, delay: d, q: 1.0 });
        pitchTone("sine", isFinal ? 105 : 135 - idx * 10, 24, dur * 0.85, isFinal ? 0.46 : 0.32, d, 0.004);
        fmSfx({ startFreq: 150 - idx * 12, endFreq: 30, duration: dur * 0.72, volume: 0.22, delay: d, carrierType: "sawtooth", modRatio: 1.45, modIndex: 340, modEndIndex: 25 });
      });
    }
  }

  // 4-A. 파워업(P, MAX, W): 도파민 터지는 빠른 상승 FM 아르페지오
  function playPowerUp(isMax = false) {
    if (!canPlaySfx("power", 80)) return;
    const notes = isMax
      ? [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98, 2093.0]
      : [523.25, 659.25, 783.99, 1046.5, 1318.51];
    const step = isMax ? 0.042 : 0.048;
    notes.forEach((f, i) => {
      fmSfx({
        startFreq: f,
        endFreq: f * 1.015,
        duration: i === notes.length - 1 ? 0.22 : 0.085,
        volume: 0.20,
        delay: i * step,
        carrierType: "square",
        modRatio: 2,
        modIndex: 260,
        modEndIndex: 35,
      });
    });
  }

  // 4-B. 메달 / 스코어: 맑고 경쾌한 하이톤 FM 차임
  function playMedal(isMax = false) {
    if (!canPlaySfx("medal", 48)) return;
    if (isMax) {
      const freqs = [1318.51, 1760.0, 2637.02];
      freqs.forEach((f, i) => {
        fmSfx({ startFreq: f, duration: i === 2 ? 0.22 : 0.09, volume: 0.22, delay: i * 0.05, carrierType: "sine", modRatio: 3.5, modIndex: 380, modEndIndex: 25 });
      });
    } else {
      fmSfx({ startFreq: 1046.5, duration: 0.075, volume: 0.17, carrierType: "sine", modRatio: 3, modIndex: 280, modEndIndex: 20 });
      fmSfx({ startFreq: 1567.98, duration: 0.14, volume: 0.18, delay: 0.048, carrierType: "sine", modRatio: 3, modIndex: 320, modEndIndex: 20 });
    }
  }

  // 4-C. 실드 / 폭탄 보급 / 회복 / 1UP: 기분 좋은 짧은 팡파르 징글
  function playBombPickup() {
    if (!canPlaySfx("bomb_pick", 80)) return;
    const notes = [392.0, 523.25, 659.25, 783.99];
    notes.forEach((f, i) => {
      fmSfx({ startFreq: f, duration: i === 3 ? 0.18 : 0.08, volume: 0.21, delay: i * 0.05, carrierType: "triangle", modRatio: 2, modIndex: 220, modEndIndex: 30 });
    });
  }

  function playExtend() {
    if (!canPlaySfx("extend", 400)) return;
    const notes = [659.25, 783.99, 1046.5, 1318.51, 1567.98, 2093.0];
    notes.forEach((f, idx) => {
      const dur = idx === notes.length - 1 ? 0.34 : 0.09;
      fmSfx({ startFreq: f, duration: dur, volume: 0.22, delay: idx * 0.055, carrierType: "square", modRatio: 2, modIndex: 260, modEndIndex: 30 });
      pitchTone("triangle", f * 0.5, f * 0.5, dur, 0.15, idx * 0.055);
    });
  }

  // 4-D. 폭탄(Bomb): 짧은 에너지 응축 상승음(0~0.18s) 직후 화면을 울리는 거대한 충격파 폭발음
  function playBomb() {
    if (!canPlaySfx("bomb", 250)) return;
    // 1) 에너지 응축 상승음
    fmSfx({ startFreq: 220, endFreq: 1320, duration: 0.18, volume: 0.26, carrierType: "sawtooth", modRatio: 2, modIndex: 320, modEndIndex: 80 });
    filteredNoise({ kind: "white", filterType: "bandpass", freqStart: 500, freqEnd: 3400, duration: 0.18, volume: 0.20, q: 2.0 });

    // 2) 거대 충격파 메인 폭발 (0.16s~)
    filteredNoise({ kind: "pink", filterType: "lowpass", freqStart: 1300, freqEnd: 70, duration: 1.25, volume: 0.54, delay: 0.16, q: 1.2 });
    pitchTone("sine", 130, 26, 1.05, 0.48, 0.16, 0.005);
    fmSfx({ startFreq: 190, endFreq: 32, duration: 0.95, volume: 0.30, delay: 0.16, carrierType: "sawtooth", modRatio: 1.5, modIndex: 420, modEndIndex: 35 });

    // 3) 연쇄 여진 파동
    for (let i = 0; i < 3; i++) {
      const d = 0.34 + i * 0.21;
      filteredNoise({ kind: "pink", filterType: "lowpass", freqStart: 980 - i * 140, freqEnd: 90, duration: 0.42, volume: 0.36, delay: d });
      pitchTone("triangle", 115 - i * 12, 30, 0.34, 0.30, d);
    }
  }

  // 5-A. 보스 경고(WARNING): 긴박한 오락실 듀얼 톤 FM 사이렌 ("위잉— 위잉—")
  function playWarning() {
    if (!canPlaySfx("warning", 1500)) return;
    for (let i = 0; i < 3; i++) {
      const d = i * 0.62;
      // 상승 위잉
      fmSfx({
        startFreq: 390,
        endFreq: 860,
        duration: 0.28,
        volume: 0.26,
        delay: d,
        carrierType: "sawtooth",
        modRatio: 1.5,
        modIndex: 280,
        modEndIndex: 180,
        filterType: "bandpass",
        filterStart: 900,
        filterEnd: 2400,
      });
      // 하강 위잉
      fmSfx({
        startFreq: 860,
        endFreq: 390,
        duration: 0.28,
        volume: 0.24,
        delay: d + 0.28,
        carrierType: "sawtooth",
        modRatio: 1.5,
        modIndex: 260,
        modEndIndex: 120,
        filterType: "bandpass",
        filterStart: 2400,
        filterEnd: 850,
      });
      // 저음 경고 펄스
      pitchTone("square", 195, 220, 0.24, 0.12, d);
    }
  }

  // 5-B. 피격 / 실드 파괴: 날카로운 파열음 + 하강 경보음
  function playPlayerHit() {
    if (!canPlaySfx("player_hit", 200)) return;
    // 날카로운 파열음
    filteredNoise({ kind: "white", filterType: "highpass", freqStart: 2600, freqEnd: 700, duration: 0.16, volume: 0.30, attack: 0.002 });
    filteredNoise({ kind: "pink", filterType: "lowpass", freqStart: 1200, freqEnd: 130, duration: 0.36, volume: 0.38 });
    // 하강 경보음
    fmSfx({ startFreq: 640, endFreq: 110, duration: 0.34, volume: 0.30, carrierType: "sawtooth", modRatio: 2.2, modIndex: 360, modEndIndex: 40 });
    pitchTone("square", 480, 140, 0.28, 0.18, 0.04);
  }

  // 5-C. 스테이지 클리어: 아케이드풍 클리어 팡파르
  function playStageClear() {
    if (!canPlaySfx("clear", 500)) return;
    const melody = [
      [523.25, 0.11, 0.0],
      [659.25, 0.11, 0.11],
      [783.99, 0.11, 0.22],
      [1046.5, 0.28, 0.35],
      [783.99, 0.11, 0.66],
      [1046.5, 0.48, 0.79],
    ];
    melody.forEach(([freq, dur, delay]) => {
      fmSfx({ startFreq: freq, duration: dur, volume: 0.22, delay, carrierType: "square", modRatio: 2, modIndex: 240, modEndIndex: 40 });
      pitchTone("triangle", freq * 0.5, freq * 0.5, dur, 0.18, delay);
    });
  }

  // 5-D. 게임 오버: 아케이드풍 게임 오버 징글
  function playGameOver() {
    if (!canPlaySfx("gameover", 500)) return;
    const notes = [
      [440.0, 0.18, 0.0],
      [392.0, 0.18, 0.19],
      [349.23, 0.20, 0.38],
      [329.63, 0.18, 0.59],
      [293.66, 0.52, 0.78],
    ];
    notes.forEach(([freq, dur, delay]) => {
      fmSfx({ startFreq: freq, endFreq: freq * 0.96, duration: dur, volume: 0.21, delay, carrierType: "sawtooth", modRatio: 1.5, modIndex: 210, modEndIndex: 35, filterType: "lowpass", filterStart: 2200, filterEnd: 600 });
      pitchTone("triangle", freq * 0.5, freq * 0.48, dur, 0.14, delay);
    });
  }

  // ==================== 보조 아케이드 SFX (기존 게임 로직 완벽 호환) ====================

  function playBossPhase() {
    if (!canPlaySfx("boss_phase", 300)) return;
    filteredNoise({ kind: "pink", filterType: "lowpass", freqStart: 1000, freqEnd: 100, duration: 0.58, volume: 0.42 });
    fmSfx({ startFreq: 140, endFreq: 560, duration: 0.42, volume: 0.26, delay: 0.06, carrierType: "sawtooth", modRatio: 2, modIndex: 320, modEndIndex: 60 });
    fmSfx({ startFreq: 320, endFreq: 95, duration: 0.38, volume: 0.22, delay: 0.40, carrierType: "square", modRatio: 1.5, modIndex: 260, modEndIndex: 30 });
  }

  function playBossTransform() {
    if (!canPlaySfx("boss_tr", 300)) return;
    fmSfx({ startFreq: 190, endFreq: 54, duration: 0.52, volume: 0.30, carrierType: "sawtooth", modRatio: 1.4, modIndex: 380, modEndIndex: 45 });
    fmSfx({ startFreq: 420, endFreq: 920, duration: 0.28, volume: 0.18, delay: 0.16, carrierType: "square", modRatio: 2.5, modIndex: 240, modEndIndex: 40 });
    filteredNoise({ kind: "pink", filterType: "lowpass", freqStart: 1300, freqEnd: 220, duration: 0.56, volume: 0.32, q: 1.2 });
  }

  function playChargeReady() {
    if (!canPlaySfx("charge_ready", 300)) return;
    fmSfx({ startFreq: 740, endFreq: 1110, duration: 0.09, volume: 0.18, carrierType: "sine", modRatio: 2.5, modIndex: 220, modEndIndex: 30 });
    fmSfx({ startFreq: 1110, endFreq: 1480, duration: 0.15, volume: 0.20, delay: 0.07, carrierType: "triangle", modRatio: 2.5, modIndex: 260, modEndIndex: 30 });
  }

  function playChargeShot(type = "homing_rockets") {
    if (!canPlaySfx("charge_shot", 120)) return;
    if (type === "rail_pierce") {
      fmSfx({ startFreq: 1040, endFreq: 210, duration: 0.44, volume: 0.30, carrierType: "sawtooth", modRatio: 2.5, modIndex: 420, modEndIndex: 40 });
      filteredNoise({ kind: "white", filterType: "highpass", freqStart: 1800, freqEnd: 650, duration: 0.34, volume: 0.22 });
    } else if (type === "flak_shell") {
      pitchTone("sine", 240, 44, 0.38, 0.38);
      filteredNoise({ kind: "pink", filterType: "lowpass", freqStart: 1200, freqEnd: 130, duration: 0.44, volume: 0.40 });
    } else if (type === "nova_burst" || type === "singularity") {
      fmSfx({ startFreq: 920, endFreq: 135, duration: 0.46, volume: 0.30, carrierType: "sine", modRatio: 3, modIndex: 440, modEndIndex: 35 });
      filteredNoise({ kind: "pink", filterType: "bandpass", freqStart: 2200, freqEnd: 340, duration: 0.42, volume: 0.24, q: 1.2 });
    } else if (type === "saw_cyclone") {
      fmSfx({ startFreq: 860, endFreq: 420, duration: 0.38, volume: 0.26, carrierType: "sawtooth", modRatio: 3.5, modIndex: 340, modEndIndex: 60 });
      filteredNoise({ kind: "white", filterType: "bandpass", freqStart: 2600, freqEnd: 900, duration: 0.32, volume: 0.22, q: 1.8 });
    } else if (type === "crimson_phoenix") {
      pitchTone("sawtooth", 340, 82, 0.45, 0.30);
      fmSfx({ startFreq: 680, endFreq: 180, duration: 0.44, volume: 0.26, carrierType: "triangle", modRatio: 1.8, modIndex: 320, modEndIndex: 40 });
      filteredNoise({ kind: "pink", filterType: "lowpass", freqStart: 1600, freqEnd: 200, duration: 0.48, volume: 0.34 });
    } else {
      for (let i = 0; i < 4; i++) {
        filteredNoise({ kind: "white", filterType: "bandpass", freqStart: 1900, freqEnd: 620, duration: 0.13, volume: 0.19, delay: i * 0.05, q: 1.5 });
        fmSfx({ startFreq: 440 + i * 55, endFreq: 200, duration: 0.12, volume: 0.16, delay: i * 0.05, carrierType: "sawtooth", modRatio: 2, modIndex: 220, modEndIndex: 25 });
      }
    }
  }

  function playTick() {
    if (!canPlaySfx("tick", 120)) return;
    fmSfx({ startFreq: 350, endFreq: 210, duration: 0.11, volume: 0.20, carrierType: "sawtooth", modRatio: 2, modIndex: 200, modEndIndex: 30 });
    pitchTone("square", 700, 440, 0.065, 0.11);
  }

  function playTally() {
    if (!canPlaySfx("tally", 40)) return;
    fmSfx({ startFreq: 1180, endFreq: 1520, duration: 0.032, volume: 0.11, carrierType: "square", modRatio: 2, modIndex: 140, modEndIndex: 20 });
  }

  function playContinue() {
    if (!canPlaySfx("continue", 200)) return;
    const notes = [440, 554.37, 659.25, 880, 1108.73];
    notes.forEach((f, idx) => {
      fmSfx({ startFreq: f, duration: 0.10, volume: 0.20, delay: idx * 0.055, carrierType: "square", modRatio: 2, modIndex: 230, modEndIndex: 30 });
      pitchTone("triangle", f * 0.5, f * 0.5, 0.10, 0.13, idx * 0.055);
    });
  }

  function playGraze() {
    if (!canPlaySfx("graze", 45)) return;
    fmSfx({ startFreq: 1680, endFreq: 2460, duration: 0.038, volume: 0.12, carrierType: "sine", modRatio: 3, modIndex: 260, modEndIndex: 20 });
    filteredNoise({ kind: "white", filterType: "highpass", freqStart: 3600, freqEnd: 2000, duration: 0.024, volume: 0.07 });
  }

  function playStarPickup() {
    if (!canPlaySfx("star", 26)) return;
    const now = performance.now();
    if (now - lastStarTime > 380) starPitchStep = 0;
    else starPitchStep = Math.min(12, starPitchStep + 1);
    lastStarTime = now;
    const scale = Math.pow(1.06, starPitchStep);
    fmSfx({ startFreq: 1180 * scale, endFreq: 1580 * scale, duration: 0.048, volume: 0.12, carrierType: "sine", modRatio: 3, modIndex: 200, modEndIndex: 18 });
  }

  function playTechnicalBonus() {
    if (!canPlaySfx("tech_bonus", 200)) return;
    const notes = [880, 1108.73, 1318.51, 1760, 2217.46];
    notes.forEach((f, idx) => {
      fmSfx({ startFreq: f, duration: 0.10, volume: 0.20, delay: idx * 0.045, carrierType: "square", modRatio: 2, modIndex: 240, modEndIndex: 30 });
      pitchTone("triangle", f * 0.5, f * 0.5, 0.10, 0.13, idx * 0.045);
    });
  }

  function playLightning() {
    if (!canPlaySfx("lightning", 80)) return;
    filteredNoise({ kind: "white", filterType: "highpass", freqStart: 2800, freqEnd: 900, duration: 0.12, volume: 0.18 });
    fmSfx({ startFreq: 1480, endFreq: 320, duration: 0.095, volume: 0.15, carrierType: "sawtooth", modRatio: 3.3, modIndex: 360, modEndIndex: 30 });
  }

  function playShieldBlock() {
    if (!canPlaySfx("shield_block", 80)) return;
    fmSfx({ startFreq: 960, endFreq: 1580, duration: 0.11, volume: 0.22, carrierType: "triangle", modRatio: 2.5, modIndex: 260, modEndIndex: 30 });
    filteredNoise({ kind: "white", filterType: "bandpass", freqStart: 2800, freqEnd: 1200, duration: 0.08, volume: 0.16, q: 2.0 });
  }

  function playHyperStart() {
    if (!canPlaySfx("hyper", 250)) return;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
    notes.forEach((f, idx) => {
      fmSfx({ startFreq: f, endFreq: f * 1.03, duration: 0.15, volume: 0.22, delay: idx * 0.035, carrierType: "sawtooth", modRatio: 2, modIndex: 290, modEndIndex: 40 });
      pitchTone("triangle", f * 0.5, f * 0.5, 0.16, 0.15, idx * 0.035);
    });
    filteredNoise({ kind: "pink", filterType: "bandpass", freqStart: 1400, freqEnd: 3800, duration: 0.30, volume: 0.20, delay: 0.04, q: 1.5 });
  }

  function playRadioBeep() {
    if (!canPlaySfx("radio", 180)) return;
    fmSfx({ startFreq: 1240, duration: 0.034, volume: 0.09, carrierType: "square", modRatio: 2, modIndex: 120, modEndIndex: 15 });
    fmSfx({ startFreq: 1560, duration: 0.044, volume: 0.09, delay: 0.05, carrierType: "square", modRatio: 2, modIndex: 120, modEndIndex: 15 });
  }

  function playMedalUnlock() {
    if (!canPlaySfx("medal_unlock", 250)) return;
    const notes = [587.33, 739.99, 880, 1174.66];
    notes.forEach((f, idx) => {
      fmSfx({ startFreq: f, duration: 0.12, volume: 0.19, delay: idx * 0.068, carrierType: "square", modRatio: 2, modIndex: 220, modEndIndex: 30 });
      pitchTone("triangle", f * 0.5, f * 0.5, 0.12, 0.13, idx * 0.068);
    });
  }

  function playRespawn() {
    if (!canPlaySfx("respawn", 180)) return;
    filteredNoise({ kind: "pink", filterType: "bandpass", freqStart: 380, freqEnd: 2100, duration: 0.36, volume: 0.26, q: 1.3 });
    fmSfx({ startFreq: 180, endFreq: 580, duration: 0.32, volume: 0.19, carrierType: "triangle", modRatio: 1.5, modIndex: 200, modEndIndex: 40 });
  }

  return {
    unlock,
    isMuted,
    toggleMute,
    isBgmEnabled,
    isSfxEnabled,
    toggleBgm,
    toggleSfx,
    getBgmVolume,
    setBgmVolume,
    getSfxVolume,
    setSfxVolume,
    getCurrentTrack,
    playBgm,
    stopBgm,
    pauseBgm,
    resumeBgm,
    playUi,
    playCoin,
    playCursor,
    playConfirm,
    playSortie,
    playTick,
    playTally,
    playContinue,
    playGraze,
    playExtend,
    playStarPickup,
    playTechnicalBonus,
    playLightning,
    playShieldBlock,
    playHyperStart,
    playBossTransform,
    playRadioBeep,
    playMedalUnlock,
    playRespawn,
    playShoot,
    playHit,
    playExplosion,
    playPartBreak() {
      if (!canPlaySfx("part_break", 90)) return;
      // 중금속 장갑 파열 + 2단 묵직한 아케이드 폭발
      filteredNoise({ kind: "white", filterType: "bandpass", freqStart: 2400, freqEnd: 420, duration: 0.22, volume: 0.36, q: 1.8, attack: 0.002 });
      fmSfx({ startFreq: 420, endFreq: 68, duration: 0.36, volume: 0.32, carrierType: "sawtooth", modRatio: 2.35, modIndex: 480, modEndIndex: 40, attack: 0.002 });
      filteredNoise({ kind: "pink", filterType: "lowpass", freqStart: 1300, freqEnd: 70, duration: 0.65, volume: 0.56, delay: 0.04, q: 1.3 });
      pitchTone("sine", 130, 22, 0.58, 0.52, 0.02, 0.003);
    },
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

// 기존 게임 로직(engine.js, combat.js)과의 100% 하위 호환 별칭
const AUDIO = SoundEngine;
