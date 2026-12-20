// The whole saved game in one plain object, plus (de)serialisation with validation.
// Anything read back from storage is untrusted: it is checked field by field and clamped.

import { WORLD, SAVE_VERSION, PACK_SIZES, LAMP_RADII, TOOLS, MAX_CHARGES, ECONOMY } from './config.js';
import { MATERIALS } from './materials.js';
import { generate } from './worldgen.js';

const CELLS = WORLD.width * WORLD.rows;
const ITEMS = ['coal', 'iron', 'copper'];
const STORES = ['coal', 'iron', 'copper', 'steel', 'copperBar'];
const BUILDS = ['furnace', 'hearth', 'pump', 'lift', 'tap'];
const FLAGS = ['hitRock', 'hitGranite', 'hitWater', 'anomaly', 'reportSeen', 'firstHoist', 'drained', 'filed'];

export function newState(seed = (Math.random() * 0x7fffffff) | 0) {
  return {
    v: SAVE_VERSION,
    seed,
    cells: generate(seed),
    seen: new Uint8Array(CELLS).fill(1, 0, WORLD.width * 3),   // the top three metres were surveyed from above
    player: { x: WORLD.shaftX, y: -1 },
    tool: 0,
    packTier: 0,
    lampTier: 0,
    charges: 0,
    pack: { coal: 0, iron: 0, copper: 0 },
    stores: { coal: 0, iron: 0, copper: 0, steel: 0, copperBar: 0 },
    funding: 0,
    built: { furnace: false, hearth: false, pump: false, lift: false, tap: false },
    furnace: { fuel: 0, job: null, t: 0 },
    pumpT: 0,
    orders: 0,         // purchase orders filled on this lease
    maxDepth: 0,
    clock: 0,          // seconds of play: the planet cools on this
    tapClock: null,    // clock value when the thermal tap came on
    flags: {},
    told: {},          // story beats already delivered
    curios: [],        // indices of curios found
    log: [],           // radio and discovery log, newest last
    stats: { blocks: 0, hoists: 0, incidents: 0, ore: 0, closeCalls: 0 },
  };
}

export const packCount = (s) => s.pack.coal + s.pack.iron + s.pack.copper;
export const packCap = (s) => PACK_SIZES[s.packTier];
export const lampRadius = (s) => LAMP_RADII[s.lampTier];
export const smeltTime = (s) => ECONOMY.smelt_s * (s.built.hearth ? ECONOMY.hearth_factor : 1);

function toBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}
function fromBase64(text, length) {
  const bin = atob(text);
  if (bin.length !== length) throw new Error('wrong length');
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function serialize(s) {
  return JSON.stringify({ ...s, cells: toBase64(s.cells), seen: toBase64(s.seen) });
}

const int = (v, lo, hi, d = lo) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : d);
const num = (v, lo, hi, d = lo) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);

// Returns a valid state, or null when the text is not a save this version can read.
export function deserialize(text) {
  let raw;
  try { raw = JSON.parse(text); } catch { return null; }
  if (!raw || typeof raw !== 'object' || raw.v !== SAVE_VERSION) return null;
  try {
    const s = newState(int(raw.seed, 0, 0x7fffffff));
    s.cells = fromBase64(String(raw.cells), CELLS);
    for (let i = 0; i < CELLS; i++) if (s.cells[i] >= MATERIALS.length) return null;
    s.seen = fromBase64(String(raw.seen), CELLS);
    s.player = { x: int(raw.player?.x, 0, WORLD.width - 1, WORLD.shaftX), y: int(raw.player?.y, -1, WORLD.rows - 1, -1) };
    s.tool = int(raw.tool, 0, TOOLS.length - 1);
    s.packTier = int(raw.packTier, 0, PACK_SIZES.length - 1);
    s.lampTier = int(raw.lampTier, 0, LAMP_RADII.length - 1);
    s.charges = int(raw.charges, 0, MAX_CHARGES);
    for (const k of ITEMS) s.pack[k] = int(raw.pack?.[k], 0, 999);
    for (const k of STORES) s.stores[k] = int(raw.stores?.[k], 0, 99999);
    s.funding = int(raw.funding, 0, 9999999);
    for (const k of BUILDS) s.built[k] = raw.built?.[k] === true;
    s.furnace.fuel = int(raw.furnace?.fuel, 0, 99);
    s.furnace.job = raw.furnace?.job === 'iron' || raw.furnace?.job === 'copper' ? raw.furnace.job : null;
    s.furnace.t = num(raw.furnace?.t, 0, 60, 0);
    s.pumpT = num(raw.pumpT, 0, 60, 0);
    s.orders = int(raw.orders, 0, 9999);
    s.maxDepth = int(raw.maxDepth, 0, WORLD.rows);
    s.clock = num(raw.clock, 0, 1e7, 0);
    s.tapClock = raw.tapClock == null ? null : num(raw.tapClock, 0, 1e7, 0);
    for (const k of FLAGS) if (raw.flags?.[k] === true) s.flags[k] = true;
    if (raw.told && typeof raw.told === 'object') for (const k of Object.keys(raw.told).slice(0, 200)) if (/^[\w.-]{1,40}$/.test(k)) s.told[k] = true;
    if (Array.isArray(raw.curios)) s.curios = raw.curios.filter((n) => Number.isInteger(n) && n >= 0 && n < 16).slice(0, 16);
    if (Array.isArray(raw.log)) {
      s.log = raw.log.slice(-60)
        .filter((e) => e && typeof e.text === 'string' && typeof e.from === 'string')
        .map((e) => ({ from: e.from.slice(0, 60), text: e.text.slice(0, 400), at: num(e.at, 0, 1e7, 0), kind: e.kind === 'find' ? 'find' : 'radio' }));
    }
    for (const k of Object.keys(s.stats)) s.stats[k] = int(raw.stats?.[k], 0, 1e7);
    return s;
  } catch { return null; }
}
