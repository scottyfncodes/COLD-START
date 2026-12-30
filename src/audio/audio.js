// Sound. Recorded assets for music, ambience and the punctuation (collect, upgrade, splash, blast);
// short synthesised bursts for the dig itself, so soil, rock and metal each answer differently and
// no two strikes are identical. Everything starts on the first touch, as browsers require.

import { MATERIALS } from '../game/materials.js';
import { START } from '../game/config.js';

// Each sound by its real path. Older Safari cannot decode Ogg Vorbis, so the same sound sits beside it as AAC.
const SOUNDS = {
  hit: 'assets/audio/hit.ogg', coin: 'assets/audio/coin.ogg', click: 'assets/audio/click.ogg',
  powerup: 'assets/audio/powerup.ogg', splash: 'assets/audio/splash.ogg', explosion: 'assets/audio/explosion.ogg',
  ambience_cave: 'assets/audio/ambience_cave.ogg', ambience_ocean: 'assets/audio/ambience_ocean.ogg', music: 'assets/audio/music.ogg',
};
const FILES = Object.keys(SOUNDS);

export function createAudio(settings) {
  let ctx = null, master = null, sfx = null, musicGain = null, caveGain = null, windGain = null;
  const buffers = {};
  let loading = null, noise = null, drill = null, drillGain = null, drillUntil = 0, combo = 0, comboAt = 0;
  let lance = false, scoreGain = null, echo = null, noteAt = 0, step = 0;
  // older Safari cannot decode Ogg Vorbis: the same sounds are shipped as AAC beside it
  const ogg = typeof Audio !== 'undefined' && new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
  const urlOf = (name) => (ogg ? SOUNDS[name] : `assets/audio/aac/${name}.m4a`);

  function ensure() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    // a limiter on the way out: the loud moments stack several sounds, and clipping is the one thing they must not do
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9; limiter.knee.value = 6; limiter.ratio.value = 12; limiter.attack.value = 0.003; limiter.release.value = 0.2;
    limiter.connect(ctx.destination);
    master = ctx.createGain(); master.gain.value = settings.sound ? 1 : 0; master.connect(limiter);
    sfx = ctx.createGain(); sfx.gain.value = 0.9; sfx.connect(master);
    musicGain = ctx.createGain(); musicGain.gain.value = 0; musicGain.connect(master);
    caveGain = ctx.createGain(); caveGain.gain.value = 0; caveGain.connect(master);
    // the score below ground: a few notes at a time into a long echo, on a channel of its own
    scoreGain = ctx.createGain(); scoreGain.gain.value = 0; scoreGain.connect(master);
    echo = ctx.createDelay(1.5); echo.delayTime.value = 0.62;
    const back = ctx.createGain(); back.gain.value = 0.46;
    const dull = ctx.createBiquadFilter(); dull.type = 'lowpass'; dull.frequency.value = 1500;
    echo.connect(dull); dull.connect(back); back.connect(echo); dull.connect(scoreGain);
    windGain = ctx.createGain(); windGain.gain.value = 0; windGain.connect(master);
    const len = ctx.sampleRate;
    noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return true;
  }

  async function load() {
    if (loading) return loading;
    loading = Promise.all(FILES.map(async (name) => {
      try {
        const res = await fetch(urlOf(name));
        if (!res.ok) throw new Error(String(res.status));
        const raw = await res.arrayBuffer();
        buffers[name] = await new Promise((ok, fail) => ctx.decodeAudioData(raw, ok, fail));
      } catch { buffers[name] = null; }      // a missing sound is silence, never a broken game
    })).then(() => {
      startLoop('music', musicGain); startLoop('ambience_cave', caveGain); startLoop('ambience_ocean', windGain);
    });
    return loading;
  }

  function startLoop(name, gain) {
    if (!buffers[name]) return;
    const src = ctx.createBufferSource();
    src.buffer = buffers[name]; src.loop = true; src.connect(gain); src.start();
  }

  function play(name, { volume = 1, rate = 1, delay = 0 } = {}) {
    if (!ctx || !buffers[name]) return;
    const src = ctx.createBufferSource(); src.buffer = buffers[name]; src.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.value = volume;
    src.connect(g); g.connect(sfx); src.start(ctx.currentTime + delay);
  }

  // A filtered noise burst with an optional pitched body: the raw material of every strike.
  // delay: seconds from now, for sounds that are part of a sequence
  function burst({ type = 'lowpass', freq = 800, q = 1, dur = 0.12, volume = 0.5, tone = 0, toneDur = 0.08, toneVol = 0.3, sweep = 1, toneSweep = 0.6, delay = 0 }) {
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweep !== 1) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * sweep), t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(volume, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(sfx);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
    if (tone) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(tone, t);
      o.frequency.exponentialRampToValueAtTime(tone * toneSweep, t + toneDur);
      const og = ctx.createGain(); og.gain.setValueAtTime(toneVol, t); og.gain.exponentialRampToValueAtTime(0.001, t + toneDur);
      o.connect(og); og.connect(sfx); o.start(t); o.stop(t + toneDur + 0.02);
    }
  }

  const vary = (v, by = 0.12) => v * (1 + (Math.random() - 0.5) * 2 * by);

  function strike(mat, tool) {
    const family = MATERIALS[mat].family;
    if (tool === 'drill' || tool === 'lance') { drillUntil = ctx.currentTime + 0.16; lance = tool === 'lance'; return; }
    if (family === 'soft') burst({ freq: vary(520), dur: 0.11, volume: 0.5, tone: vary(110), toneDur: 0.09, toneVol: 0.5, sweep: 0.4 });
    else { burst({ type: 'bandpass', freq: vary(2600), q: 2.5, dur: 0.07, volume: 0.42, tone: vary(tool === 'pickaxe' ? 1500 : 900), toneDur: 0.05, toneVol: 0.16 }); play('hit', { volume: 0.35, rate: vary(1, 0.15) }); }
  }

  function crumble(mat) {
    const family = MATERIALS[mat].family;
    if (family === 'soft') burst({ freq: vary(700), dur: 0.22, volume: 0.6, tone: vary(80), toneDur: 0.16, toneVol: 0.6, sweep: 0.3 });
    else { burst({ type: 'bandpass', freq: vary(1300), q: 0.8, dur: 0.26, volume: 0.6, sweep: 0.35, tone: vary(150), toneDur: 0.14, toneVol: 0.5 }); play('hit', { volume: 0.5, rate: vary(0.7, 0.1) }); }
  }

  function clank() {
    burst({ type: 'bandpass', freq: vary(3400), q: 6, dur: 0.09, volume: 0.35, tone: vary(2100), toneDur: 0.22, toneVol: 0.2 });
    burst({ type: 'bandpass', freq: vary(5200), q: 8, dur: 0.14, volume: 0.15 });
  }

  // The voice of a big machine: detuned saws through a low-pass. Saws, not sines, because a phone
  // speaker plays nothing under about 200 Hz and it is the harmonics that carry the pitch there.
  // swell: build to the end and stop dead, instead of striking and dying away.
  function growl({ delay = 0, dur = 0.17, from = 52, to = 65, volume = 0.5, open = 700, openTo = open, swell = false }) {
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.8;
    f.frequency.setValueAtTime(open, t); f.frequency.exponentialRampToValueAtTime(openTo, t + dur);
    const g = ctx.createGain();
    if (swell) { g.gain.setValueAtTime(volume * 0.12, t); g.gain.exponentialRampToValueAtTime(volume, t + dur - 0.05); g.gain.linearRampToValueAtTime(0, t + dur); }
    else { g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(volume, t + Math.min(0.03, dur * 0.2)); g.gain.exponentialRampToValueAtTime(0.001, t + dur); }
    f.connect(g); g.connect(sfx);
    for (const voice of [1, 1.012, 2.005]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(from * voice, t); o.frequency.exponentialRampToValueAtTime(to * voice, t + dur);
      o.connect(f); o.start(t); o.stop(t + dur + 0.02);
    }
  }

  // A big engine turning over: two short growls. The old core does this on its own, and the new one
  // does it twice before it catches. pitch: 1 as it is; a little more when it very nearly has it.
  function turnOver(delay = 0, volume = 0.5, pitch = 1) {
    for (const d of [0, 0.2]) {
      growl({ delay: delay + d, from: 52 * pitch, to: 66 * pitch, volume: volume * 0.55 });
      burst({ freq: 150, dur: 0.17, volume: volume * 0.4, tone: 52 * pitch, toneDur: 0.18, toneVol: volume * 0.6, toneSweep: 1.25, delay: delay + d });
    }
  }

  // The cold start, timed to the picture (START): it turns over twice, catches, and runs up until the cut.
  function coldStart() {
    clank();
    START.turns_s.forEach((t, i) => turnOver(t, 0.75 + i * 0.1, 1 + i * 0.14));
    const c = START.catch_s;
    growl({ delay: c, dur: 0.7, from: 58, to: 132, volume: 0.6, open: 500, openTo: 1900 });                          // it catches
    burst({ type: 'bandpass', freq: 420, q: 0.9, dur: 0.6, volume: 0.4, sweep: 2.2, tone: 60, toneDur: 0.5, toneVol: 0.5, toneSweep: 1.6, delay: c });
    play('powerup', { volume: 0.45, rate: 0.6, delay: c });
    growl({ delay: c + 0.3, dur: START.cut_s - c - 0.3, from: 66, to: 236, volume: 0.42, open: 420, openTo: 3400, swell: true });   // and runs up
    // one note for each ring as it lights
    for (let i = 0; i < 4; i++) burst({ type: 'bandpass', freq: 900 + i * 300, q: 6, dur: 0.5, volume: 0.14, tone: 330 * 2 ** (i / 3), toneDur: 0.9, toneVol: 0.2, toneSweep: 1, delay: c + 0.4 + i * 0.5 });
  }

  // One struck note: a soft bell with a fifth in it, into the given channel.
  function chime(freq, { delay = 0, volume = 0.2, dur = 0.5, type = 'sine', out = sfx, attack = 0.005 } = {}) {
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    for (const [ratio, level] of [[1, 1], [2.01, 0.28], [3.02, 0.1]]) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq * ratio;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(volume * level, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur / ratio ** 0.5);
      o.connect(g); g.connect(out); if (out === scoreGain) g.connect(echo);
      o.start(t); o.stop(t + dur + 0.05);
    }
  }
  const semis = (n, root = 220) => root * 2 ** (n / 12);
  // each run climbs the same five notes, so a long one is a tune and a broken one is noticed
  const CLIMB = [0, 2, 4, 7, 9];
  const climb = (n) => CLIMB[n % 5] + 12 * Math.min(2, Math.floor(n / 5));

  // The score by zone: [to this row, root, scale, seconds between notes]. Colder and slower at first;
  // lower and closer together as it gets hot.
  const ZONES = [
    [45, 220, [0, 3, 7, 10, 12, 15], 3.4],
    [84, 196, [0, 2, 3, 7, 10, 14], 3.1],
    [124, 174.6, [0, 3, 7, 8, 12, 15], 2.9],
    [230, 146.8, [0, 1, 5, 7, 8, 12], 2.5],
    [999, 130.8, [0, 1, 4, 7, 8, 11], 2.1],
  ];
  function score(row, lively) {
    const now = ctx.currentTime;
    if (now < noteAt) return;
    const [, root, scale, gap] = ZONES.find(([to]) => row < to);
    noteAt = now + gap * (lively ? 0.5 : 1) * (0.7 + Math.random() * 0.7);
    step++;
    chime(semis(scale[Math.floor(Math.random() * scale.length)], root * (Math.random() < 0.3 ? 2 : 1)), { volume: 0.13, dur: 2.6, out: scoreGain, attack: 0.03 });
    if (step % 4 === 1) chime(root / 2, { volume: 0.2, dur: 6, type: 'triangle', out: scoreGain, attack: 0.9 });
  }

  function updateDrill() {
    if (!ctx) return;
    const on = ctx.currentTime < drillUntil;
    if (on && !drill) {
      drill = ctx.createOscillator(); drill.type = 'sawtooth'; drill.frequency.value = 58;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 31; const lg = ctx.createGain(); lg.gain.value = 22;
      lfo.connect(lg); lg.connect(drill.frequency); lfo.start();
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
      drillGain = ctx.createGain(); drillGain.gain.value = 0;
      drill.connect(f); f.connect(drillGain); drillGain.connect(sfx); drill.start();
      drill.userData = lfo;
    }
    if (drillGain) drillGain.gain.setTargetAtTime(on ? 0.22 : 0, ctx.currentTime, 0.03);
    // the lance is the same motor an octave up, with a hiss on top
    if (drill) drill.frequency.setTargetAtTime(lance ? 104 : 58, ctx.currentTime, 0.05);
    if (on && lance && Math.random() < 0.25) burst({ type: 'highpass', freq: 5200, dur: 0.09, volume: 0.07 });
  }

  return {
    // Called from the first user gesture.
    // not only 'suspended': a phone call or the lock screen leaves iOS Safari in a state of its own, 'interrupted'
    unlock() { if (ensure()) { if (ctx.state !== 'running') ctx.resume(); load(); } },
    setSound(on) { settings.sound = on; if (master) master.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.05); },
    suspend() { if (ctx && ctx.state === 'running') ctx.suspend(); },
    resume() { if (ctx && ctx.state !== 'running') ctx.resume(); },
    ui() { play('click', { volume: 0.5 }); },
    // depth01: 0 on the surface, 1 underground. freeze: 0..1. onTitle: music up.
    // row: how deep, for the score. lively: a run is on.
    mix(depth01, freeze, mode, row = 0, lively = false) {
      if (!ctx) return;
      const t = ctx.currentTime;
      const musicOn = settings.music && (mode === 'title' || mode === 'camp');
      musicGain.gain.setTargetAtTime(musicOn ? 0.3 : settings.music && depth01 < 0.5 ? 0.1 : 0, t, 0.8);
      caveGain.gain.setTargetAtTime(depth01 * 0.5, t, 0.5);
      windGain.gain.setTargetAtTime((1 - depth01) * (0.25 + freeze * 0.35), t, 0.5);
      const below = settings.music && mode === 'playing' && depth01 > 0.6;
      scoreGain.gain.setTargetAtTime(below ? 0.75 : 0, t, 0.9);
      if (below) score(row, lively);
      updateDrill();
    },
    onEvents(events) {
      if (!ctx) return;
      for (const e of events) {
        switch (e.type) {
          case 'hit': strike(e.mat, e.tool); break;
          case 'break': if (e.cause !== 'blast') crumble(e.mat); break;
          case 'clank': clank(); break;
          case 'run':
            if (e.n >= 3) chime(semis(climb(e.n - 3), e.overtime ? 440 : 330), { volume: e.overtime ? 0.1 : 0.07, dur: 0.28 });
            if (e.began) [0, 7, 12].forEach((n, i) => chime(semis(n, 660), { delay: i * 0.09, volume: 0.16, dur: 0.8 }));
            break;
          case 'runOver': chime(330, { volume: 0.1, dur: 0.3 }); chime(247, { delay: 0.11, volume: 0.1, dur: 0.5 }); break;
          case 'vein': [0, 4, 7, 12, 16].slice(0, Math.max(3, Math.min(5, e.size))).forEach((n, i) => chime(semis(n, 523), { delay: i * 0.07, volume: 0.15, dur: 0.7 })); break;
          case 'plunge':
            play('explosion', { volume: Math.min(0.75, 0.3 + e.n * 0.09), rate: 1.25 - Math.min(0.4, e.n * 0.05) });
            burst({ freq: 260, dur: 0.4, volume: 0.6, tone: 78, toneDur: 0.35, toneVol: 0.8, sweep: 0.3, toneSweep: 0.45 });
            break;
          case 'packRefuse': burst({ freq: 300, dur: 0.08, volume: 0.3, tone: 160, toneDur: 0.1, toneVol: 0.3 }); break;
          case 'collect': {
            const now = ctx.currentTime;
            combo = now - comboAt < 1.2 ? Math.min(8, combo + 1) : 0; comboAt = now;
            play('coin', { volume: 0.4, rate: 0.9 + combo * 0.06 });
            break;
          }
          case 'curio': play('powerup', { volume: 0.6, rate: 0.8 }); break;
          case 'depth': play('click', { volume: 0.12, rate: 1.6 }); break;
          case 'land': if (e.speed > 4) burst({ freq: 240, dur: 0.14, volume: Math.min(0.7, e.speed / 20), tone: 70, toneDur: 0.12, toneVol: 0.6, sweep: 0.5 }); break;
          case 'boulderWarn': burst({ freq: 180, dur: 0.6, volume: 0.5, tone: 55, toneDur: 0.6, toneVol: 0.5, sweep: 0.8 }); break;
          case 'boulderLand': play('explosion', { volume: 0.5, rate: 1.5 }); break;
          case 'chargePlaced': play('click', { volume: 0.6, rate: 0.7 }); break;
          case 'explode': play('explosion', { volume: 0.9, rate: 0.95 }); break;
          case 'water': play('splash', { volume: 0.5, rate: vary(1) }); break;
          case 'drain': play('splash', { volume: 0.3, rate: 0.7 }); break;
          case 'hoist': case 'descend': burst({ type: 'bandpass', freq: 500, q: 3, dur: 1.2, volume: 0.25, sweep: e.type === 'hoist' ? 3 : 0.4 }); break;
          case 'unload': play('coin', { volume: 0.5, rate: 0.7 }); break;
          case 'smelted': if (e.audible) burst({ type: 'bandpass', freq: 2200, q: 5, dur: 0.3, volume: 0.2, tone: 1200, toneDur: 0.3, toneVol: 0.12 }); break;
          case 'incident': play('explosion', { volume: 0.7, rate: 0.6 }); break;
          case 'anomaly': if (e.key === 'start') { coldStart(); break; } clank(); burst({ freq: 120, dur: 2.5, volume: 0.5, tone: 48, toneDur: 3, toneVol: 0.7, sweep: 0.9 }); break;
          case 'pulse': if (e.core) { turnOver(0, 0.3 + e.near * 0.5); break; } burst({ freq: 90, dur: 0.5, volume: 0.25 + e.near * 0.4, tone: 44 - e.near * 8, toneDur: 0.7, toneVol: 0.5 + e.near * 0.4, sweep: 0.6 }); break;
          case 'meltFlow': if (e.wake) burst({ type: 'bandpass', freq: 700, q: 1.2, dur: 0.9, volume: 0.32, sweep: 0.5, tone: 90, toneDur: 0.5, toneVol: 0.3 }); break;
          case 'meltSet': burst({ type: 'highpass', freq: 2400, dur: 0.35, volume: 0.12, sweep: 0.4 }); break;
          case 'seamLit': burst({ type: 'highpass', freq: 3000, dur: 0.85, volume: 0.3, sweep: 2.2 }); break;
          case 'relayPlaced': play('powerup', { volume: 0.4, rate: 1.5 }); burst({ type: 'bandpass', freq: 900, q: 6, dur: 0.5, volume: 0.15, sweep: 1.6 }); break;
          case 'relayNone': burst({ freq: 300, dur: 0.08, volume: 0.3, tone: 160, toneDur: 0.1, toneVol: 0.3 }); break;
          case 'heatWarn': burst({ type: 'bandpass', freq: 1400, q: 8, dur: 0.12, volume: 0.25, tone: e.level > 1 ? 1320 : 990, toneDur: 0.16, toneVol: 0.3 }); break;
          case 'closeCall': play('coin', { volume: 0.5, rate: 1.3 }); break;
          case 'bought': play('powerup', { volume: 0.55 }); break;
          // the ferry, from across the water: two reeds not quite in tune, long and then short
          case 'horn': for (const [delay, dur] of [[0.5, 1.5], [2.3, 0.8]]) { growl({ delay, dur, from: 98, to: 97, volume: 0.2, open: 420 }); growl({ delay, dur, from: 124, to: 123, volume: 0.12, open: 380 }); } break;
          case 'radio': burst({ type: 'bandpass', freq: 1800, q: 4, dur: 0.12, volume: 0.12 }); break;
          default: break;
        }
      }
    },
  };
}
