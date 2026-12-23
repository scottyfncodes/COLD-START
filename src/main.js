// Boot, the frame loop, saving, and the wiring between the simulation and everything that shows it.

import { WORLD, SAVE_KEY, START, FLOW } from './game/config.js';
import { M } from './game/materials.js';
import { newState, serialize, deserialize } from './game/state.js';
import { generate, openManway } from './game/worldgen.js';
import { offerLots } from './game/lots.js';
import { createSim } from './game/sim.js';
import { buy } from './game/economy.js';
import { fillOrder } from './game/orders.js';
import { CAREER_KEY, deserializeCareer, serializeCareer, fileLease, allowance } from './game/career.js';
import { advanceStory, recordCurio } from './game/story.js';
import { globalTemp, freeze01 } from './game/climate.js';
import { loadAssets } from './render/assets.js';
import { createView } from './render/view.js';
import { createInput } from './input/input.js';
import { createAudio } from './audio/audio.js';
import { createUi } from './ui/ui.js';

const SETTINGS_KEY = 'cold-start.settings.v1';
const STEP = 1 / 60;
const AUTOSAVE_S = 8;
const $ = (id) => document.getElementById(id);

function fail(title, text) {
  for (const id of ['loading', 'title', 'hud']) $(id).hidden = true;
  $('error-title').textContent = title;
  $('error-text').textContent = text;
  $('error').hidden = false;
  $('error-retry').addEventListener('click', () => location.reload(), { once: true });
}

function readStore(key) { try { return localStorage.getItem(key); } catch { return null; } }
function writeStore(key, value) { try { localStorage.setItem(key, value); return true; } catch { return false; } }

function loadSettings() {
  const out = { sound: true, music: true };
  try {
    const raw = JSON.parse(readStore(SETTINGS_KEY) || '{}');
    if (raw.sound === false) out.sound = false;
    if (raw.music === false) out.music = false;
  } catch { /* defaults */ }
  return out;
}

function webglAvailable() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

async function boot() {
  if (!webglAvailable()) {
    fail('This device cannot draw the dig', 'COLD START needs WebGL, which this browser has switched off or does not support. Try a current version of Safari, Chrome or Firefox.');
    return;
  }
  const bar = $('loading-bar');
  const assets = await loadAssets((p) => { bar.style.width = `${Math.round(p * 90)}%`; });

  const saved = deserialize(readStore(SAVE_KEY) || '');
  const state = saved || newState();
  const settings = loadSettings();
  const career = deserializeCareer(readStore(CAREER_KEY) || '');
  const canvas = $('view');
  const sim = createSim(state);
  const view = createView(canvas, assets, sim);
  const input = createInput(canvas, $('stick'));
  const audio = createAudio(settings);
  const { rt } = sim;

  let paused = false, saveT = 0, storyT = 0, saveWarned = false;
  let forced = null;                         // debug scenes can hold a direction for the digger

  function save(final = false) {
    if (rt.mode === 'title' && !final) return;
    if (final) sim.flushLift();
    if (!writeStore(SAVE_KEY, serialize(state)) && !saveWarned) {
      saveWarned = true;
      ui.hint('This browser is not letting the dig be saved.', 6);
    }
  }
  const hasProgress = () => state.clock > 0;

  function tellStory() {
    for (const entry of advanceStory(state)) ui.say(entry);
  }

  // The service record is filed whenever a lease could have earned something new.
  function file() {
    const before = career.leases;
    const fresh = fileLease(career, state);
    if (!fresh.length && career.leases === before) return;
    writeStore(CAREER_KEY, serializeCareer(career));
    for (const c of fresh) {
      const entry = { from: `Commendation: ${c.name}`, text: `The citation reads: “${c.text}” Entered on your service record.`, at: state.clock, kind: 'find' };
      state.log.push(entry); ui.say(entry);
    }
  }

  function start() {
    audio.unlock();
    sim.begin();
    // a discovery made but never read about: the report is waiting, newest first
    const f = state.flags;
    if (f.started && !f.report4Seen) sim.resumeReveal(WORLD.coreRow, 'start');
    else if (f.core && !f.report3Seen) sim.resumeReveal(WORLD.coreRow, 'core');
    else if (f.valve && !f.report2Seen) sim.resumeReveal(WORLD.valveRow, 'valve');
    else if (f.anomaly && !f.reportSeen) sim.resumeReveal(WORLD.anomalyRow, 'line');
    view.markDirty();
    tellStory(); file();
  }

  const actions = {
    start() { audio.ui(); start(); },
    offers: () => offerLots(Math.random, state.terms).map((lot) => ({ ...lot, cells: generate(lot.seed, lot.terms) })),
    newDig(lot) {
      Object.assign(state, newState(lot.seed, lot.terms));
      state.funding = allowance(career);            // the field allowance a service record has earned
      sim.reset(); ui.reset(); view.markDirty();
      audio.ui(); start(); save();
    },
    quit() { save(true); input.clear(); rt.mode = 'title'; ui.title(hasProgress()); },
    hoist() { input.pressHoist(); },
    charge() { input.pressCharge(); },
    relay() { input.pressRelay(); },
    descend() { audio.ui(); sim.descend(); save(); },
    closeReport() { audio.ui(); sim.closeReport(); view.snapCamera(); tellStory(); file(); save(); },
    buy(id) {
      if (!buy(state, id)) return;
      audio.onEvents([{ type: 'bought' }]);
      tellStory(); file(); save();
    },
    fillOrder() {
      const order = fillOrder(state);
      if (!order) return;
      audio.onEvents([{ type: 'unload' }]);
      tellStory(); file(); save();
    },
    exportSave() {
      const url = URL.createObjectURL(new Blob([serialize(state)], { type: 'application/json' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: `cold-start-dig-${state.maxDepth}m.json` });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    // An imported file is as untrusted as anything else read back: it goes through the same validation.
    importSave(text) {
      const loaded = deserialize(text);
      if (!loaded) return false;
      Object.assign(state, loaded);
      sim.reset(); ui.reset(); start(); view.snapCamera(); save();
      return true;
    },
    pause(on) { paused = on; input.clear(); if (on) save(); },      // nothing pressed behind the menu is carried out of it
    setSetting(key, on) {
      settings[key] = on;
      if (key === 'sound') audio.setSound(on);
      writeStore(SETTINGS_KEY, JSON.stringify(settings));
    },
    sound(kind) { if (kind === 'ui') audio.ui(); else audio.onEvents([{ type: kind }]); },
  };
  const ui = createUi({ sim, view, settings, career, actions });

  function handle(events) {
    if (!events.length) return;
    for (const e of events) {
      if (e.type === 'curio') { const entry = recordCurio(state, e.n); if (entry) ui.say(entry); file(); }
      else if (e.type === 'closeCall') file();
      else if (e.type === 'relayPlaced') saveT = AUTOSAVE_S;
      else if (e.type === 'smelted') e.audible = rt.mode === 'camp';
      else if (e.type === 'camp' || e.type === 'anomaly' || e.type === 'drained') saveT = AUTOSAVE_S;
    }
    view.onEvents(events); audio.onEvents(events); ui.onEvents(events);
    tellStory();
  }

  // A device that cannot keep up gets fewer pixels, not fewer frames: measured a second or so at a time, and
  // only ever downwards, so the picture never flickers between two sizes.
  const SHARP = [1, 0.8, 0.64];
  let sharp = 0, slowT = 0, slowN = 0;
  function watchPace(ms) {
    if (ms > 1500) return;                   // the tab was away: not the pace of play
    slowT += ms; slowN++;
    if (slowN < 50 && slowT < 2500) return;      // fifty frames, or as many as fit in two and a half seconds
    if (slowT / slowN > 25 && sharp < SHARP.length - 1) view.setQuality(SHARP[++sharp]);
    slowT = slowN = 0;
  }

  let last = performance.now(), acc = 0, raf = 0, simMs = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const ms = now - last, dt = Math.min(0.1, ms / 1000);
    last = now;
    if (!paused) {
      watchPace(ms);
      acc += dt;
      const events = [];
      while (acc >= STEP) {
        // input is timed on the game's own clock, so a late frame cannot swallow a tap before its swing lands
        const inp = input.read(simMs += STEP * 1000);
        if (forced) { inp.dx = forced.dx; inp.dy = forced.dy; }
        for (const e of sim.update(STEP, inp)) events.push(e);
        acc -= STEP;
      }
      handle(events);
      if (rt.mode !== 'title') {
        storyT += dt; if (storyT > 1) { storyT = 0; tellStory(); }      // the surface runs on its own clock
        saveT += dt; if (saveT >= AUTOSAVE_S) { saveT = 0; save(); }
      }
    }
    view.render(paused ? 0 : dt);
    ui.update(paused ? 0 : dt);          // notices and the radio wait behind the menu too
    // the end of the cold start is heard from the surface, where it is seen from
    const above = rt.mode === 'reveal' && rt.revealKey === 'start' && rt.revealT >= START.cut_s;
    const depth01 = above ? 0 : Math.max(0, Math.min(1, (rt.py + 1) / 6));
    audio.mix(depth01, freeze01(globalTemp(state)), above ? 'camp' : rt.mode, rt.py, rt.run >= FLOW.overtime);
  }

  // Away from the tab: stop drawing, stop the clock, keep the save current.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { cancelAnimationFrame(raf); raf = 0; save(true); audio.suspend(); input.clear(); }
    else if (!raf) { last = performance.now(); acc = 0; audio.resume(); raf = requestAnimationFrame(frame); }
  });
  window.addEventListener('pagehide', () => save(true));
  window.addEventListener('resize', () => view.resize());
  window.addEventListener('orientationchange', () => view.resize());
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); save(true);
    fail('The picture was lost', 'The browser took the graphics away, usually to save memory. Your dig is saved.');
  });
  canvas.addEventListener('pointerdown', () => audio.unlock(), { passive: true });

  // ---- test and capture hooks: read-only facts, plus staged scenes ----
  const idx = (x, y) => y * WORLD.width + x;
  function stage(depth, setup) {
    Object.assign(state, newState(7));
    // the staged shaft runs down the main column, and through the return line by its hatch
    const col = (y) => (y >= WORLD.anomalyRow && y < WORLD.deepRow ? WORLD.hatchX : y >= WORLD.valveRow && y < WORLD.mantleRow ? WORLD.manX : WORLD.shaftX);
    for (let y = 0; y <= depth; y++) state.cells[idx(col(y), y)] = M.AIR;
    for (let y = Math.max(0, depth - 8); y <= Math.min(WORLD.rows - 1, depth + 5); y++) for (let x = 0; x < WORLD.width; x++) state.seen[idx(x, y)] = 1;
    for (let y = 0; y <= depth; y++) for (let x = WORLD.shaftX - 1; x <= WORLD.shaftX + 1; x++) state.seen[idx(x, y)] = 1;
    state.player = { x: WORLD.shaftX, y: depth };
    state.maxDepth = depth + 1;
    state.flags.firstHoist = true;
    setup?.();
    advanceStory(state); state.log.length = 0;      // those conversations have already happened
    forced = null; paused = false;
    ui.closeMenu(); sim.reset(); ui.reset(); sim.begin(); view.markDirty(); view.snapCamera();
  }
  const deep = () => {
    state.tool = 2; state.packTier = 2; state.lampTier = 2;
    Object.assign(state.built, { furnace: true, pump: true, lift: true });
    Object.assign(state.flags, { hitRock: true, hitGranite: true, hitWater: true, drained: true });
    state.funding = 640; state.clock = 1200;
    Object.assign(state.stores, { steel: 7, copperBar: 5, coal: 4 });
  };
  const under = () => {
    deep(); state.tool = 3; state.built.tap = true; state.tapClock = 1100; state.clock = 1500; state.funding = 900;
    Object.assign(state.flags, { anomaly: true, reportSeen: true });
  };
  // a lease at the end of Phase Two: tipped lance, suit, valve open and the manway with it
  const below = () => {
    under(); state.tool = 4; state.suit = true; state.clock = 2400; state.funding = 1200; state.relayStock = 2;
    state.built.valve = true; state.valveClock = 2100; openManway(state.cells);
    Object.assign(state.flags, { valve: true, report2Seen: true, hitSill: true });
    Object.assign(state.stores, { steel: 9, copperBar: 7, tungstenBar: 3, coal: 5 });
  };
  const scenes = {
    dig() {
      stage(21, () => { state.tool = 1; state.packTier = 1; state.lampTier = 1; state.funding = 240; state.clock = 300; state.flags.hitRock = true; state.pack.iron = 2; state.pack.coal = 1; });
    },
    camp() {
      stage(-1, () => { state.tool = 1; state.funding = 310; state.clock = 420; state.maxDepth = 18; state.flags.hitRock = true; Object.assign(state.stores, { iron: 5, coal: 3 }); });
      sim.openCamp();
    },
    anomaly() { stage(WORLD.anomalyRow - 1, deep); forced = { dx: 0, dy: 1 }; },
    boulder() {
      stage(30, () => { state.tool = 1; state.lampTier = 1; state.clock = 500; state.pack.iron = 3; });
      state.cells[idx(WORLD.shaftX, 26)] = M.BOULDER;
      rt.boulders.push({ x: WORLD.shaftX, y: 26, t: 0.5, falling: false, vy: 0 });
    },
    works() {
      stage(-1, () => {
        deep(); state.maxDepth = WORLD.anomalyRow; state.built.tap = true; state.tapClock = 1100;
        Object.assign(state.flags, { anomaly: true, reportSeen: true });
        Object.assign(state.stores, { steel: 9, copperBar: 6, iron: 4 });
      });
      sim.openCamp();
    },
    report() {
      stage(WORLD.anomalyRow - 1, deep);
      state.flags.anomaly = true; sim.resumeReveal(WORLD.anomalyRow, 'line');
    },
    // Phase Two: under the line with the lance, between two relays, with a seam and tungsten in reach
    deep() {
      stage(150, () => {
        under(); state.cells[idx(WORLD.shaftX, 151)] = M.GABBRO;
        state.cells[idx(WORLD.shaftX + 1, 150)] = M.TUNGSTEN; state.cells[idx(WORLD.shaftX - 2, 149)] = M.VOLATILE;
        state.relays = [{ x: WORLD.shaftX, y: 138 }]; state.relayStock = 2;
      });
    },
    hatch() { stage(WORLD.anomalyRow - 1, () => { under(); state.player.x = WORLD.hatchX; for (let y = 0; y < WORLD.anomalyRow; y++) state.cells[idx(WORLD.hatchX, y)] = M.AIR; state.maxDepth = WORLD.anomalyRow; }); forced = { dx: 0, dy: 1 }; },
    valve() { stage(WORLD.valveRow - 1, () => { under(); state.tool = 4; state.suit = true; state.relays = [{ x: WORLD.shaftX, y: WORLD.valveRow - 4 }]; }); forced = { dx: 0, dy: 1 }; },
    // Phase Three: on the supply line beside the open manway
    manway() { stage(WORLD.valveRow - 1, () => { below(); state.player.x = WORLD.manX - 2; state.maxDepth = WORLD.valveRow; for (let x = WORLD.manX - 2; x <= WORLD.shaftX; x++) state.cells[idx(x, WORLD.valveRow - 1)] = M.AIR; }); },
    // in the mantle: a relay overhead, nickel in reach, and a pocket of melt one wall away
    mantle() {
      stage(256, () => {
        below(); state.relays = [{ x: WORLD.shaftX, y: 250 }];
        for (let y = 254; y <= 259; y++) for (let x = 0; x < WORLD.width; x++) if (x !== WORLD.shaftX || y > 256) state.cells[idx(x, y)] = M.ECLOGITE;
        for (const [x, y] of [[5, 255], [5, 256], [6, 256], [5, 257]]) state.cells[idx(x, y)] = M.MELT;
        state.cells[idx(1, 256)] = M.NICKEL; state.cells[idx(2, 256)] = M.NICKEL; state.cells[idx(1, 257)] = M.NICKEL;
      });
    },
    // the same pocket with the wall gone: melt on the move
    melt() { scenes.mantle(); state.cells[idx(4, 256)] = M.AIR; state.cells[idx(4, 257)] = M.AIR; state.cells[idx(4, 258)] = M.AIR; view.markDirty(); },
    core() { stage(WORLD.coreRow - 1, () => { below(); state.relays = [{ x: WORLD.shaftX, y: WORLD.coreRow - 4 }]; }); forced = { dx: 0, dy: 1 }; },
    // the new core fitted and waiting: one strike starts the ending
    fit() {
      stage(WORLD.coreRow - 1, () => {
        below(); state.relays = [{ x: WORLD.shaftX, y: WORLD.coreRow - 4 }]; state.built.core = true;
        Object.assign(state.flags, { core: true, report3Seen: true });
      });
    },
    start() { scenes.fit(); forced = { dx: 0, dy: 1 }; },
    // the camp with the core found and the parts for a new one in stores
    foundry() {
      stage(-1, () => {
        below(); state.maxDepth = WORLD.coreRow; Object.assign(state.flags, { core: true, report3Seen: true });
        Object.assign(state.stores, { nickelBar: 12, steel: 15, tungstenBar: 5, nickel: 3 }); state.funding = 3400;
      });
      sim.openCamp();
    },
    // the camp some minutes after the cold start
    spring() {
      stage(-1, () => {
        below(); state.maxDepth = WORLD.coreRow; state.built.core = true; state.startClock = state.clock - 400;
        Object.assign(state.flags, { core: true, report3Seen: true, started: true, report4Seen: true });
      });
      sim.openCamp();
    },
    thaw() {
      stage(-1, () => {
        under(); state.tool = 4; state.maxDepth = WORLD.valveRow; state.clock = 1700;
        Object.assign(state.flags, { valve: true, report2Seen: true });
        Object.assign(state.stores, { tungstenBar: 12, steel: 14 }); state.funding = 1800;
      });
      sim.openCamp();
    },
  };
  window.__game = {
    get state() { return rt.mode; },
    get depth() { return Math.max(0, rt.cy + 1); },
    get x() { return rt.cx; },
    get blocksDug() { return state.stats.blocks; },
    get funding() { return state.funding; },
    get score() { return state.maxDepth; },
    get time() { return state.clock; },
    get anomalyRevealed() { return rt.anomalyRevealed; },
    debug: { scene(name) { if (!scenes[name]) throw new Error(`no scene ${name}`); scenes[name](); return true; } },
  };

  view.resize();
  view.snapCamera();
  // Where the scene can be made ready without holding the page still, the title waits for it: it arrives
  // with its picture behind it and answers the first press. Elsewhere the wait is the same either way,
  // so the title is not kept back for it.
  const ready = view.precompile();
  if (ready) {
    await ready;
    view.render(0);
    bar.style.width = '100%';
    // let that first frame reach the screen
    await new Promise((ok) => { requestAnimationFrame(() => requestAnimationFrame(ok)); setTimeout(ok, 1500); });
  }
  ui.title(hasProgress() && !!saved);
  raf = requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error(err);
  fail('The dig could not start', 'Something needed to draw the planet did not arrive. Check your connection and try again.');
});
