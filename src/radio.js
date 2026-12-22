/**
 * HBUE Canglong Island Multi-Channel Campus Radio
 * Channels:
 *  0 - 🎹 晚风钢琴《月光》(Clair de Lune MP3)
 *  1 - ☕ 图书馆 Lo-Fi 轻节拍 (Web Audio warm Rhodes chords + soft beats)
 *  2 - ⚡ 藏龙岛飙车电音 (Web Audio Synthwave groove)
 *  3 - 📂 本地自定义歌曲 (User imported MP3/Audio file)
 */
export function createCampusRadio({ audioEl, onStateChange }) {
  const CHANNELS = [
    { id: 'piano', short: '月光', title: '《月光》Clair de Lune', sub: 'Claude Debussy · 抒情钢琴独奏' },
    { id: 'lofi', short: 'Lo-Fi', title: '藏龙书海 · Lo-Fi 自习室', sub: '校园电台 · 温暖爵士电钢节拍' },
    { id: 'synth', short: '飙车FM', title: '杨桥湖夜驰 · Synthwave', sub: '校园电台 · 动感飙车电音节奏' },
    { id: 'custom', short: '自选曲', title: '自定义校园音乐', sub: '本地导入音频' },
  ];

  let channelIdx = 0;
  let playing = false;
  let volume = 0.45;
  let customUrl = null;
  let customName = '';

  // Procedural Web Audio engine for Lo-Fi & Synthwave channels
  let synthCtx = null;
  let synthGain = null;
  let synthTimer = null;
  let stepIdx = 0;

  function ensureSynth() {
    if (!synthCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      synthCtx = new AC();
      synthGain = synthCtx.createGain();
      synthGain.gain.value = volume * 0.45;
      synthGain.connect(synthCtx.destination);
    }
    if (synthCtx.state === 'suspended') synthCtx.resume().catch(() => {});
    return synthCtx;
  }

  function stopSynth() {
    if (synthTimer) {
      clearInterval(synthTimer);
      synthTimer = null;
    }
  }

  function startSynthChannel(kind) {
    stopSynth();
    const ctx = ensureSynth();
    if (!ctx) return;
    stepIdx = 0;

    // Warm Lo-Fi Jazz Maj7 chord progression (Fmaj7 -> Em7 -> Dm7 -> Cmaj7)
    const lofiChords = [
      [174.61, 220.0, 261.63, 329.63],
      [164.81, 196.0, 246.94, 293.66],
      [146.83, 174.61, 220.0, 261.63],
      [130.81, 164.81, 196.0, 246.94],
    ];
    // Energetic Synthwave bassline notes (A minor driving groove)
    const synthBass = [110, 110, 130.81, 146.83, 164.81, 164.81, 146.83, 130.81];
    const synthLead = [440, 523.25, 659.25, 587.33, 523.25, 659.25, 783.99, 659.25];

    const stepMs = kind === 'lofi' ? 420 : 210;

    synthTimer = setInterval(() => {
      if (!playing || !synthCtx || synthCtx.state !== 'running') return;
      const t = synthCtx.currentTime;
      synthGain.gain.setTargetAtTime(volume * 0.42, t, 0.08);

      if (kind === 'lofi') {
        // Play warm chord every 4 steps
        if (stepIdx % 4 === 0) {
          const chord = lofiChords[(stepIdx / 4) % lofiChords.length];
          for (const freq of chord) {
            const osc = synthCtx.createOscillator();
            const g = synthCtx.createGain();
            osc.type = 'sine';
            osc.frequency.value = freq;
            g.gain.setValueAtTime(0.001, t);
            g.gain.linearRampToValueAtTime(0.14, t + 0.08);
            g.gain.exponentialRampToValueAtTime(0.001, t + 1.55);
            osc.connect(g).connect(synthGain);
            osc.start(t);
            osc.stop(t + 1.6);
          }
        }
        // Soft lo-fi kick on beats 0, 2
        if (stepIdx % 2 === 0) {
          const k = synthCtx.createOscillator();
          const kg = synthCtx.createGain();
          k.type = 'sine';
          k.frequency.setValueAtTime(115, t);
          k.frequency.exponentialRampToValueAtTime(42, t + 0.14);
          kg.gain.setValueAtTime(0.28, t);
          kg.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
          k.connect(kg).connect(synthGain);
          k.start(t);
          k.stop(t + 0.18);
        }
      } else {
        // Synthwave driving bass + bright arpeggio
        const bf = synthBass[stepIdx % synthBass.length];
        const b = synthCtx.createOscillator();
        const bfFilter = synthCtx.createBiquadFilter();
        const bg = synthCtx.createGain();
        b.type = 'sawtooth';
        b.frequency.value = bf;
        bfFilter.type = 'lowpass';
        bfFilter.frequency.setValueAtTime(720, t);
        bfFilter.frequency.exponentialRampToValueAtTime(180, t + 0.18);
        bg.gain.setValueAtTime(0.22, t);
        bg.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
        b.connect(bfFilter).connect(bg).connect(synthGain);
        b.start(t);
        b.stop(t + 0.2);

        if (stepIdx % 2 === 0) {
          const lf = synthLead[(stepIdx / 2) % synthLead.length];
          const l = synthCtx.createOscillator();
          const lg = synthCtx.createGain();
          l.type = 'triangle';
          l.frequency.value = lf;
          lg.gain.setValueAtTime(0.12, t);
          lg.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
          l.connect(lg).connect(synthGain);
          l.start(t);
          l.stop(t + 0.26);
        }
      }
      stepIdx++;
    }, stepMs);
  }

  function notify() {
    const ch = CHANNELS[channelIdx];
    if (onStateChange) {
      onStateChange({
        playing,
        channelIdx,
        short: ch.id === 'custom' && customName ? customName.slice(0, 5) : ch.short,
        title: ch.id === 'custom' && customName ? customName : ch.title,
        sub: ch.sub,
      });
    }
  }

  async function play() {
    playing = true;
    const ch = CHANNELS[channelIdx];
    if (ch.id === 'piano' || ch.id === 'custom') {
      stopSynth();
      const targetSrc = ch.id === 'custom' && customUrl ? customUrl : './bgm.mp3';
      if (audioEl.getAttribute('data-cur') !== targetSrc) {
        audioEl.src = targetSrc;
        audioEl.setAttribute('data-cur', targetSrc);
      }
      audioEl.volume = volume;
      try {
        await audioEl.play();
      } catch {
        playing = false;
      }
    } else {
      audioEl.pause();
      startSynthChannel(ch.id);
    }
    notify();
    return playing;
  }

  function pause() {
    playing = false;
    audioEl.pause();
    stopSynth();
    notify();
  }

  function setChannel(idx) {
    if (idx === 3 && !customUrl) return;
    channelIdx = idx;
    if (playing) play();
    else notify();
  }

  function loadCustomFile(file) {
    if (!file) return;
    if (customUrl) URL.revokeObjectURL(customUrl);
    customUrl = URL.createObjectURL(file);
    customName = file.name.replace(/\.[^.]+$/, '');
    channelIdx = 3;
    play();
  }

  function setVolume(v) {
    volume = Math.max(0, Math.min(1, v));
    audioEl.volume = volume;
    if (synthGain && synthCtx) {
      synthGain.gain.setTargetAtTime(volume * 0.42, synthCtx.currentTime, 0.05);
    }
  }

  return {
    play,
    pause,
    toggle: () => (playing ? pause() : play()),
    setChannel,
    loadCustomFile,
    setVolume,
    isPlaying: () => playing,
    getChannelIdx: () => channelIdx,
  };
}
