// Sound. Recorded assets for music, ambience and the punctuation (collect, upgrade, splash, blast);
// short synthesised bursts for the dig itself, so soil, rock and metal each answer differently and
// no two strikes are identical. Everything starts on the first touch, as browsers require.

import { MATERIALS } from '../game/materials.js';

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
  let lance = false;
  // older Safari cannot decode Ogg Vorbis: the same sounds are shipped as AAC beside it
  const ogg = typeof Audio !== 'undefined' && new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
  const urlOf = (name) => (ogg ? SOUNDS[name] : `assets/audio/aac/${name}.m4a`);

  function ensure() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = settings.sound ? 1 : 0; master.connect(ctx.destination);
    sfx = ctx.createGain(); sfx.gain.value = 0.9; sfx.connect(master);
    musicGain = ctx.createGain(); musicGain.gain.value = 0; musicGain.connect(master);
    caveGain = ctx.createGain(); caveGain.gain.value = 0; caveGain.connect(master);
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

  function play(name, { volume = 1, rate = 1 } = {}) {
    if (!ctx || !buffers[name]) return;
    const src = ctx.createBufferSource(); src.buffer = buffers[name]; src.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.value = volume;
    src.connect(g); g.connect(sfx); src.start();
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

  // A big engine turning over: two short low growls. The old core does this on its own, and the new
  // one does it twice before it catches.
  function turnOver(delay = 0, volume = 0.5) {
    for (const d of [0, 0.2]) burst({ freq: 150, dur: 0.17, volume: volume * 0.6, tone: 52, toneDur: 0.18, toneVol: volume, toneSweep: 1.25, delay: delay + d });
  }

  // The cold start, timed to the picture: it turns over twice, catches, runs up, and is left running.
  function coldStart() {
    clank();
    turnOver(0.7, 0.7); turnOver(1.5, 0.8);
    burst({ freq: 200, dur: 0.5, volume: 0.6, tone: 60, toneDur: 0.5, toneVol: 0.9, toneSweep: 1.6, delay: 2.4 });        // it catches
    burst({ freq: 300, dur: 4, volume: 0.35, tone: 55, toneDur: 4.2, toneVol: 0.8, toneSweep: 4, sweep: 6, delay: 2.6 }); // and runs up
    for (let i = 0; i < 4; i++) burst({ type: 'bandpass', freq: 900 + i * 300, q: 6, dur: 0.5, volume: 0.16, tone: 330 * 2 ** (i / 3), toneDur: 0.9, toneVol: 0.22, toneSweep: 1, delay: 2.8 + i * 0.5 });
    setTimeout(() => play('powerup', { volume: 0.6, rate: 0.6 }), 2400);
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
    unlock() { if (ensure()) { if (ctx.state === 'suspended') ctx.resume(); load(); } },
    setSound(on) { settings.sound = on; if (master) master.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.05); },
    suspend() { if (ctx && ctx.state === 'running') ctx.suspend(); },
    resume() { if (ctx && ctx.state === 'suspended') ctx.resume(); },
    ui() { play('click', { volume: 0.5 }); },
    // depth01: 0 on the surface, 1 underground. freeze: 0..1. onTitle: music up.
    mix(depth01, freeze, mode) {
      if (!ctx) return;
      const t = ctx.currentTime;
      const musicOn = settings.music && (mode === 'title' || mode === 'camp');
      musicGain.gain.setTargetAtTime(musicOn ? 0.3 : settings.music && depth01 < 0.5 ? 0.1 : 0, t, 0.8);
      caveGain.gain.setTargetAtTime(depth01 * 0.5, t, 0.5);
      windGain.gain.setTargetAtTime((1 - depth01) * (0.25 + freeze * 0.35), t, 0.5);
      updateDrill();
    },
    onEvents(events) {
      if (!ctx) return;
      for (const e of events) {
        switch (e.type) {
          case 'hit': strike(e.mat, e.tool); break;
          case 'break': if (e.cause !== 'blast') crumble(e.mat); break;
          case 'clank': clank(); break;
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
          case 'radio': burst({ type: 'bandpass', freq: 1800, q: 4, dur: 0.12, volume: 0.12 }); break;
          default: break;
        }
      }
    },
  };
}
