// audio.js - IRON WINGS 1944 Web Audio API 레트로 아케이드 사운드 엔진
const AUDIO = (() => {
  const MUTE_KEY = "iron_wings_1944_muted";

  let ctx = null;
  let masterGain = null;
  let compressor = null;
  let noiseBuffer = null;
  let muted = false;

  // 짧은 간격으로 중복 재생돼 소리가 찢어지는 걸 막는 쿨타임 기록
  const lastPlayed = {};

  try {
    muted = localStorage.getItem(MUTE_KEY) === "1";
  } catch (_) {
    muted = false;
  }

  // 브라우저 자동재생 정책 해제 및 오디오 컨텍스트 초기화
  function unlock() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;

      ctx = new AudioCtx();
      compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-16, ctx.currentTime);
      compressor.knee.setValueAtTime(18, ctx.currentTime);
      compressor.ratio.setValueAtTime(6, ctx.currentTime);
      compressor.attack.setValueAtTime(0.003, ctx.currentTime);
      compressor.release.setValueAtTime(0.18, ctx.currentTime);

      masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(muted ? 0 : 0.42, ctx.currentTime);

      masterGain.connect(compressor);
      compressor.connect(ctx.destination);

      noiseBuffer = createNoiseBuffer(ctx, 1.5);
    }

    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return true;
  }

  // 폭발·기관포 타격감용 화이트 노이즈 버퍼 1회 생성
  function createNoiseBuffer(audioCtx, durationSec) {
    const length = Math.floor(audioCtx.sampleRate * durationSec);
    const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  function canPlay(key, minGapMs) {
    if (muted) return false;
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

  function toggleMute() {
    muted = !muted;
    try {
      localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
    } catch (_) {}

    if (ctx && masterGain) {
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, ctx.currentTime, 0.015);
    }
    if (!muted) {
      unlock();
      playUi();
    }
    return muted;
  }

  // 기본 오실레이터 헬퍼
  function tone(type, startFreq, endFreq, duration, volume, delay = 0) {
    if (!ctx || !masterGain) return;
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
    gain.connect(masterGain);

    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  // 필터 노이즈 헬퍼 (폭발, 기관포 파열음)
  function noise(filterType, freqStart, freqEnd, duration, volume, delay = 0, q = 1) {
    if (!ctx || !masterGain || !noiseBuffer) return;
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
    gain.connect(masterGain);

    src.start(t0, Math.random() * 0.35, duration + 0.02);
    src.stop(t0 + duration + 0.03);
  }

  // ==================== 개별 효과음 ====================

  // 메뉴 선택 클릭음
  function playUi() {
    if (!canPlay("ui", 35)) return;
    tone("square", 660, 880, 0.045, 0.12);
  }

  // 기체별 기본 기관포 / 포탄 발사음
  function playShoot(shipId = "falcon") {
    if (!canPlay("shoot", 55)) return;

    if (shipId === "fortress") {
      // 묵직한 저음 폭발탄 발사
      tone("triangle", 220, 75, 0.085, 0.2);
      noise("lowpass", 900, 260, 0.07, 0.16);
    } else if (shipId === "spit") {
      // 날카롭고 빠른 고속 기관포
      tone("sawtooth", 760, 260, 0.045, 0.1);
      noise("bandpass", 2400, 1100, 0.03, 0.08, 0, 1.5);
    } else {
      // 밸런스형 '두두두' 쌍발 기관포
      tone("square", 460, 160, 0.05, 0.11);
      noise("bandpass", 1700, 700, 0.035, 0.09, 0, 1.2);
    }
  }

  // 적 장갑 피격음 (금속성 팅/딱 소리)
  function playHit(isArmored = false) {
    if (!canPlay("hit", 40)) return;
    if (isArmored) {
      tone("triangle", 1180, 620, 0.045, 0.14);
      tone("square", 420, 240, 0.035, 0.08);
    } else {
      tone("square", 320, 140, 0.035, 0.09);
    }
  }

  // 적·보스 폭발음 ("small" | "medium" | "large" | "boss")
  function playExplosion(size = "small") {
    const gap = size === "small" ? 45 : 70;
    if (!canPlay("exp_" + size, gap)) return;

    if (size === "small") {
      noise("lowpass", 1200, 180, 0.18, 0.24);
      tone("triangle", 170, 48, 0.15, 0.22);
    } else if (size === "medium") {
      noise("lowpass", 950, 120, 0.34, 0.34);
      tone("sawtooth", 140, 38, 0.28, 0.28);
    } else if (size === "large") {
      noise("lowpass", 820, 90, 0.52, 0.42);
      tone("triangle", 115, 32, 0.44, 0.36);
      noise("bandpass", 520, 160, 0.35, 0.2, 0.06, 0.8);
    } else {
      // 보스 격파 연쇄 대폭발
      for (let i = 0; i < 4; i++) {
        const d = i * 0.16;
        noise("lowpass", 900 - i * 80, 80, 0.55, 0.42, d);
        tone("sawtooth", 125 - i * 12, 28, 0.48, 0.34, d);
      }
    }
  }

  // 파워업 P 아이템 획득
  function playPowerUp() {
    if (!canPlay("power", 80)) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      tone("square", f, f * 1.01, 0.08, 0.16, i * 0.055);
    });
  }

  // 폭탄 B 아이템 획득
  function playBombPickup() {
    if (!canPlay("bomb_pick", 80)) return;
    tone("triangle", 392, 523.25, 0.1, 0.22, 0);
    tone("square", 587.33, 783.99, 0.14, 0.18, 0.08);
  }

  // 금괴 메달 획득 (반짝임 MAX 타이밍일 때 고음 띠링!)
  function playMedal(isMax = false) {
    if (!canPlay("medal", 50)) return;
    if (isMax) {
      tone("sine", 1318.5, 1318.5, 0.07, 0.2, 0);
      tone("sine", 1760, 1760, 0.09, 0.22, 0.055);
      tone("triangle", 2637, 2637, 0.18, 0.2, 0.11);
    } else {
      tone("sine", 987.77, 987.77, 0.06, 0.16, 0);
      tone("triangle", 1318.5, 1318.5, 0.11, 0.15, 0.05);
    }
  }

  // 차지 샷 게이지 100% 완충 알림
  function playChargeReady() {
    if (!canPlay("charge_ready", 300)) return;
    tone("sine", 740, 1110, 0.09, 0.15, 0);
    tone("triangle", 1110, 1480, 0.14, 0.16, 0.07);
  }

  // 기체별 차지 샷 발동
  function playChargeShot(type = "homing_rockets") {
    if (!canPlay("charge_shot", 120)) return;
    if (type === "rail_pierce") {
      tone("sawtooth", 980, 220, 0.42, 0.28);
      tone("square", 490, 180, 0.45, 0.2, 0.03);
      noise("highpass", 1600, 600, 0.35, 0.2);
    } else if (type === "flak_shell") {
      tone("triangle", 260, 52, 0.36, 0.36);
      noise("lowpass", 1100, 140, 0.42, 0.36);
    } else {
      // 유도 로켓 일제 발사 쉬익- 연타
      for (let i = 0; i < 4; i++) {
        noise("bandpass", 1800, 600, 0.14, 0.18, i * 0.05, 1.4);
        tone("sawtooth", 420 + i * 50, 210, 0.12, 0.14, i * 0.05);
      }
    }
  }

  // 지원 폭격(폭탄 B) 발동
  function playBomb() {
    if (!canPlay("bomb", 250)) return;
    // 편대 통과 저음 엔진 + 연속 폭격음
    tone("sawtooth", 190, 55, 0.9, 0.3);
    noise("lowpass", 650, 110, 1.1, 0.45);
    for (let i = 0; i < 3; i++) {
      noise("lowpass", 950, 120, 0.4, 0.35, 0.2 + i * 0.22);
      tone("triangle", 120, 34, 0.32, 0.3, 0.2 + i * 0.22);
    }
  }

  // 플레이어 피격
  function playPlayerHit() {
    if (!canPlay("player_hit", 200)) return;
    tone("sawtooth", 310, 65, 0.34, 0.34);
    noise("lowpass", 1000, 160, 0.32, 0.36);
  }

  // 보스 등장 WARNING 사이렌 (3회 왕복)
  function playWarning() {
    if (!canPlay("warning", 1500)) return;
    for (let i = 0; i < 3; i++) {
      const d = i * 0.52;
      tone("sawtooth", 440, 820, 0.24, 0.2, d);
      tone("sawtooth", 820, 440, 0.24, 0.2, d + 0.24);
    }
  }

  // 보스 2페이즈 변신(장갑 개방)
  function playBossPhase() {
    if (!canPlay("boss_phase", 300)) return;
    noise("lowpass", 900, 120, 0.55, 0.38);
    tone("sawtooth", 140, 520, 0.42, 0.24, 0.08);
    tone("square", 280, 110, 0.35, 0.2, 0.42);
  }

  // 스테이지 클리어 팡파르
  function playStageClear() {
    if (!canPlay("clear", 500)) return;
    const melody = [
      [523.25, 0.12, 0.0],
      [659.25, 0.12, 0.12],
      [783.99, 0.12, 0.24],
      [1046.5, 0.28, 0.38],
      [783.99, 0.12, 0.68],
      [1046.5, 0.42, 0.82],
    ];
    melody.forEach(([freq, dur, delay]) => {
      tone("square", freq, freq, dur, 0.18, delay);
      tone("triangle", freq / 2, freq / 2, dur, 0.16, delay);
    });
  }

  // 게임 오버 징글
  function playGameOver() {
    if (!canPlay("gameover", 500)) return;
    const notes = [
      [440, 0.16, 0.0],
      [392, 0.16, 0.18],
      [349.23, 0.18, 0.36],
      [293.66, 0.45, 0.56],
    ];
    notes.forEach(([freq, dur, delay]) => {
      tone("sawtooth", freq, freq * 0.96, dur, 0.16, delay);
    });
  }

  return {
    unlock,
    isMuted,
    toggleMute,
    playUi,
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