// The simulation: the digger, the rock, and the machines that run without them.
// No rendering and no DOM. update(dt, input) advances the world and returns the events that
// happened, which the renderer, audio and UI turn into feedback.

import { WORLD, FEEL, TOOLS, HAZARD, ECONOMY, PULSE, DEEP, MANTLE, FLOW, PLUNGE, VEIN } from './config.js';
import { M, MATERIALS, isSolid, isOre } from './materials.js';
import { packCount, packCap, lampRadius, smeltTime, royaltyOn, ITEMS, SMELTS } from './state.js';
import { termsOf } from './lots.js';
import { cooled, heatTime } from './deep.js';
import { CURIO_ROWS } from './worldgen.js';

const { width: W, rows: H } = WORLD;
const SURFACE = -1;

export function createSim(state) {
  const fresh = () => ({
    mode: 'title',            // title | playing | hoisting | camp | descending | incident | reveal
    px: state.player.x, py: state.player.y,
    cx: state.player.x, cy: state.player.y,
    facing: 1, aim: { x: 0, y: 1 },
    move: null,               // { tx, ty, speed } while stepping between cells
    falling: false, vy: 0, fallFrom: 0, force: null, smashed: 0,
    run: 0, runT: 0, carry: 0,        // blocks broken without a break, seconds left to break another, damage left over from the last
    veins: new Map(),                 // ore cell -> the vein it belongs to: { item, size, left }
    swingT: 0, swingPhase: 0, striking: false,
    dmgIndex: -1, dmg: 0, dmgIdle: 0,
    hitStop: 0,
    boulders: [],             // { x, y, t, falling, vy }
    charges: [],              // { x, y, t, seam }: a placed charge, or a volatile seam that has been broken
    lift: [],                 // { item, t }
    returnPos: null,
    incident: null,           // { cause, lost, t }
    revealT: 0,
    revealRow: WORLD.anomalyRow,   // where the reveal is looking: the return line, the valve or the core
    revealKey: 'line',             // which report it ends on: line | valve | core | start
    meltT: 0, meltTick: 0, meltMoving: false,
    holdOff: null,                 // { dx, dy }: a held direction that must be let go before it walks the digger under melt
    melt: new Map(),               // cell index -> seconds a melt cell has been at rest in the open
    heat: 0, heatLevel: 0,    // 0..1 dose of deep-crust heat, and the warning level last raised
    anomalyRevealed: false,
    throttle: 0,
    pulseT: PULSE.far_s * 0.5,
    time: 0,
    events: [],
  });
  const rt = fresh();

  const idx = (x, y) => y * W + x;
  const emit = (type, data) => rt.events.push({ type, ...data });

  function cell(x, y) {
    if (x < 0 || x >= W) return M.ALLOY;        // the lease boundary: nothing digs it
    if (y < 0) return M.AIR;
    if (y >= H) return M.ALLOY;
    return state.cells[idx(x, y)];
  }
  const solidAt = (x, y) => (x < 0 || x >= W ? true : y < 0 ? false : isSolid(cell(x, y)) || cell(x, y) === M.WATER);

  function reveal() {
    const r = lampRadius(state);
    let changed = false;
    const y0 = Math.max(0, Math.floor(rt.cy - r)), y1 = Math.min(H - 1, Math.ceil(rt.cy + r));
    for (let y = y0; y <= y1; y++) {
      for (let x = 0; x < W; x++) {
        if ((x - rt.cx) ** 2 + (y - rt.cy) ** 2 <= r * r && !state.seen[idx(x, y)]) { state.seen[idx(x, y)] = 1; changed = true; }
      }
    }
    if (changed) emit('reveal');
  }

  function depthPay(row) {
    let pay = 0;
    for (const [from, per] of ECONOMY.depthPay) if (row >= from) pay = per;
    return Math.round(pay * (termsOf(state).depth || 1));
  }

  function arrive() {
    state.player.x = rt.cx; state.player.y = rt.cy;
    if (rt.cy + 1 > state.maxDepth) {
      for (let row = state.maxDepth + 1; row <= rt.cy + 1; row++) state.funding += depthPay(row - 1);
      const gained = rt.cy + 1 - state.maxDepth;
      state.maxDepth = rt.cy + 1;
      emit('depth', { depth: state.maxDepth, gained });
    }
    reveal();
  }

  // ---- the run: blocks broken without a break ----
  const overtime = () => rt.run >= FLOW.overtime;
  const haste = () => 1 + FLOW.haste * Math.min(1, rt.run / FLOW.full);
  function runOn() {
    rt.run++; rt.runT = FLOW.window_s;
    state.stats.run = Math.max(state.stats.run, rt.run);
    emit('run', { n: rt.run, overtime: overtime(), began: rt.run === FLOW.overtime });
  }
  function runOver() {
    if (rt.run >= FLOW.overtime) emit('runOver', { n: rt.run });
    rt.run = 0; rt.runT = 0; rt.carry = 0;
  }

  // Which vein a piece of ore belongs to: everything of its kind it touches, worked out the first time any of it is dug.
  function veinOf(x, y) {
    const from = idx(x, y), known = rt.veins.get(from);
    if (known) return known;
    const mat = cell(x, y), vein = { size: 0, left: 0 }, queue = [[x, y]];
    rt.veins.set(from, vein);
    for (let q = 0; q < queue.length; q++) {
      const [cx, cy] = queue[q];
      vein.size++; vein.left++;
      for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
        if (nx < 0 || nx >= W || ny < 0 || ny >= H || rt.veins.has(idx(nx, ny)) || cell(nx, ny) !== mat) continue;
        rt.veins.set(idx(nx, ny), vein); queue.push([nx, ny]);
      }
    }
    return vein;
  }

  function collect(item, x, y) {
    state.stats.ore++;
    if (overtime()) {
      const pay = Math.ceil(royaltyOn(state, item) * FLOW.overtime_pay);
      state.funding += pay; state.stats.overtime += pay;
      emit('overtimePay', { x, y, pay });
    }
    if (state.built.lift) rt.lift.push({ item, t: ECONOMY.lift_delay_s });
    else state.pack[item]++;
    emit('collect', { item, x, y, viaLift: state.built.lift });
    if (!state.built.lift && packCount(state) >= packCap(state)) emit('packFull');
  }

  function checkBoulderAbove(x, y) {
    if (cell(x, y - 1) === M.BOULDER && !rt.boulders.some((b) => b.x === x && Math.round(b.y) === y - 1)) {
      rt.boulders.push({ x, y: y - 1, t: HAZARD.boulder_warn_s, falling: false, vy: 0 });
      emit('boulderWarn', { x, y: y - 1 });
    }
  }

  function breakCell(x, y, cause) {
    const mat = cell(x, y);
    const vein = isOre(mat) ? veinOf(x, y) : null;
    state.cells[idx(x, y)] = M.AIR;
    state.stats.blocks++;
    if (rt.dmgIndex === idx(x, y)) { rt.dmgIndex = -1; rt.dmg = 0; }
    emit('break', { x, y, mat, cause });
    const def = MATERIALS[mat];
    if (def.yields === 'curio') {
      const n = CURIO_ROWS.indexOf(y);
      if (n >= 0 && !state.curios.includes(n)) { state.curios.push(n); emit('curio', { n, x, y }); }
    } else if (def.yields) collect(def.yields, x, y);
    if (vein) {
      vein.left--; rt.veins.delete(idx(x, y));
      if (vein.left === 0 && vein.size >= VEIN.min) {
        const pay = vein.size * royaltyOn(state, def.yields) * VEIN.factor;
        state.funding += pay; state.stats.veins++;
        emit('vein', { x, y, item: def.yields, size: vein.size, pay });
      }
    }
    if (mat === M.VOLATILE) { rt.charges.push({ x, y, t: DEEP.seam_fuse_s, seam: true }); emit('seamLit', { x, y }); }
    checkBoulderAbove(x, y);
  }

  const packFull = () => !state.built.lift && packCount(state) >= packCap(state);

  function strike(tx, ty, tool) {
    const mat = cell(tx, ty);
    const def = MATERIALS[mat];
    if (mat === M.WATER) {
      if (!state.flags.hitWater) state.flags.hitWater = true;
      emit('water', { x: tx, y: ty });
      return;
    }
    if (def.tier > tool.tier) {
      const inLease = tx >= 0 && tx < W;
      const discover = (flag, row, key) => {
        state.flags[flag] = true;
        rt.mode = 'reveal'; rt.revealT = 0; rt.revealRow = row; rt.revealKey = key; rt.anomalyRevealed = false;
        rt.move = null; rt.striking = false;
        emit('anomaly', { x: tx, y: ty, row, key });
      };
      if (inLease && (mat === M.ALLOY || mat === M.HATCH) && ty >= WORLD.anomalyRow && ty < WORLD.deepRow) {
        if (!state.flags.anomaly) { discover('anomaly', WORLD.anomalyRow, 'line'); return; }
      } else if (inLease && (mat === M.ALLOY || mat === M.MANWAY) && ty >= WORLD.valveRow && ty < WORLD.mantleRow) {
        if (!state.flags.valve) { discover('valve', WORLD.valveRow, 'valve'); return; }
      } else if (inLease && mat === M.ALLOY && ty >= WORLD.coreRow) {
        if (!state.flags.core) { discover('core', WORLD.coreRow, 'core'); return; }
        // the new core is fitted: one strike, from cold, and the planet is running again
        if (state.built.core && !state.flags.started) { state.startClock = state.clock; discover('started', WORLD.coreRow, 'start'); return; }
      } else if (def.tier === 1) state.flags.hitRock = true;
      else if (mat === M.GRANITE) state.flags.hitGranite = true;
      else if (mat === M.PERIDOTITE) state.flags.hitSill = true;
      runOver();
      emit('clank', { x: tx, y: ty, mat, need: def.tier });
      return;
    }
    if (isOre(mat) && packFull()) { emit('packRefuse', { x: tx, y: ty }); return; }
    const i = idx(tx, ty);
    // what the last block did not need goes into this one
    if (rt.dmgIndex !== i) { rt.dmgIndex = i; rt.dmg = rt.carry; }
    rt.carry = 0;
    rt.dmg += tool.damage * (def.family === 'soft' ? tool.softBonus : 1);
    rt.dmgIdle = 0; rt.runT = FLOW.window_s;
    emit('hit', { x: tx, y: ty, mat, progress: Math.min(1, rt.dmg / def.hp), tool: tool.id });
    if (rt.dmg >= def.hp) {
      const over = Math.min(rt.dmg - def.hp, tool.damage);
      runOn();
      breakCell(tx, ty, 'dig'); rt.carry = over; rt.hitStop = FEEL.break_hit_stop_ms / 1000;
      // What was holding melt up has just been dug away, and the melt is on its way down into the gap.
      // The direction still held from the dig does not carry the digger in under it.
      if (cell(tx, ty - 1) === M.MELT) rt.holdOff = { dx: tx - rt.cx, dy: ty - rt.cy };
    }
  }

  // Landing with the tool held down. The fall is spent on whatever is underneath, block after block, until
  // there is none of it left or something will not give. Returns true if there is still somewhere to fall.
  function plunge(x, y) {
    const tool = TOOLS[state.tool], fell = Math.min(PLUNGE.max_m, rt.cy - rt.fallFrom);
    if (rt.force == null) {
      if (fell < PLUNGE.min_m) return false;
      rt.force = fell * PLUNGE.per_m * Math.max(1, tool.damage); rt.smashed = 0;
    }
    const mat = cell(x, y), def = MATERIALS[mat];
    if (y >= H || !isSolid(mat) || def.tier > tool.tier || def.hp <= 0 || (isOre(mat) && packFull())) return false;
    const soft = def.family === 'soft' ? tool.softBonus : 1, i = idx(x, y);
    const had = rt.dmgIndex === i ? rt.dmg : 0, need = (def.hp - had) / soft;
    if (rt.force < need) {
      rt.dmgIndex = i; rt.dmg = had + rt.force * soft; rt.dmgIdle = 0; rt.runT = FLOW.window_s; rt.force = 0;
      return false;
    }
    rt.force -= need; rt.smashed++;
    runOn();
    breakCell(x, y, 'plunge');
    // it carries on down, but not into whatever was being held up beside it
    return cell(x, y - 1) !== M.MELT && !solidAt(x, y);
  }

  function startIncident(cause) {
    runOver();    const lost = packCount(state);
    for (const k of ITEMS) state.pack[k] = 0;
    state.stats.incidents++;
    rt.incident = { cause, lost, t: HAZARD.incident_s };
    rt.returnPos = null;
    rt.mode = 'incident';
    rt.move = null; rt.falling = false; rt.vy = 0; rt.striking = false;
    emit('incident', { cause, lost });
  }

  function unload() {
    const cargo = { ...state.pack };
    const total = packCount(state);
    let royalty = 0;
    for (const k of Object.keys(cargo)) { state.stores[k] += cargo[k]; state.pack[k] = 0; royalty += cargo[k] * royaltyOn(state, k); }
    state.funding += royalty;
    if (total > 0) emit('unload', { cargo, total, royalty });
  }

  function toSurface() {
    rt.px = rt.cx = WORLD.shaftX; rt.py = rt.cy = SURFACE;
    state.player.x = rt.cx; state.player.y = rt.cy;
    rt.move = null; rt.falling = false; rt.vy = 0;
    rt.heat = 0; rt.heatLevel = 0;
    unload();
    rt.mode = 'camp';
    emit('camp');
  }

  // Where the hoist can set the digger down again: the old spot if it is still open, else the nearest opening.
  function findReturn(pos) {
    if (!pos) return null;
    if (cell(pos.x, pos.y) === M.AIR) return pos;
    for (let y = pos.y - 1; y >= 0; y--) if (cell(pos.x, y) === M.AIR && solidAt(pos.x, y + 1)) return { x: pos.x, y };
    for (let r = 1; r < W; r++) {
      for (const x of [pos.x - r, pos.x + r]) {
        if (x < 0 || x >= W) continue;
        for (let y = pos.y; y >= 0; y--) if (cell(x, y) === M.AIR && solidAt(x, y + 1)) return { x, y };
      }
    }
    return null;
  }

  function updatePlayer(dt, input) {
    rt.striking = false;
    if (input.hoist) {
      if (rt.cy === SURFACE && !rt.move && !rt.falling) { toSurface(); return; }
      if (rt.cy > SURFACE) {
        rt.returnPos = { x: rt.cx, y: rt.cy };
        runOver();
        rt.move = null; rt.falling = false; rt.vy = 0;
        rt.mode = 'hoisting';
        state.stats.hoists++;
        emit('hoist', { from: rt.cy });
        return;
      }
    }
    if (input.charge && state.charges > 0 && rt.cy > SURFACE) {
      state.charges--;
      rt.charges.push({ x: rt.cx, y: rt.cy, t: HAZARD.charge_fuse_s });
      emit('chargePlaced', { x: rt.cx, y: rt.cy });
    }
    if (input.relay && rt.cy >= WORLD.deepRow) {
      if (state.relayStock <= 0) emit('relayNone');
      else if (!state.relays.some((r) => r.x === rt.cx && r.y === rt.cy)) {
        state.relayStock--;
        state.relays.push({ x: rt.cx, y: rt.cy });
        emit('relayPlaced', { x: rt.cx, y: rt.cy });
      }
    }

    if (rt.move) {
      const m = rt.move;
      const dx = m.tx - rt.px, dy = m.ty - rt.py;
      const dist = Math.hypot(dx, dy), step = m.speed * dt;
      if (dist <= step) {
        rt.px = m.tx; rt.py = m.ty; rt.cx = m.tx; rt.cy = m.ty; rt.move = null;
        arrive();
      } else { rt.px += (dx / dist) * step; rt.py += (dy / dist) * step; }
      return;
    }

    if (rt.falling) {
      rt.vy = Math.min(FEEL.fall_speed_max_m_s, rt.vy + FEEL.fall_gravity_m_s2 * dt);
      rt.py += rt.vy * dt;
      while (rt.py >= rt.cy + 1) {
        rt.cy += 1;
        arrive();
        if (solidAt(rt.cx, rt.cy + 1)) {
          const speed = rt.vy;
          if (input.dy > 0 && plunge(rt.cx, rt.cy + 1)) { rt.vy *= 0.8; continue; }
          rt.py = rt.cy; rt.falling = false; rt.vy = 0;
          emit('land', { x: rt.cx, y: rt.cy, speed });
          if (rt.smashed > 0) { state.stats.plunge = Math.max(state.stats.plunge, rt.smashed); emit('plunge', { x: rt.cx, y: rt.cy, n: rt.smashed }); }
          break;
        }
      }
      return;
    }

    // Nothing underfoot: the digger drops, unless they are climbing, or hanging on to work the wall
    // beside them (dig it, or step across onto a ledge).
    if (!solidAt(rt.cx, rt.cy + 1) && rt.cy >= SURFACE && !(input.dy < 0)) {
      const sx = rt.cx + input.dx;
      const side = input.dx !== 0 && input.dy === 0 && sx >= 0 && sx < W && rt.cy > SURFACE;
      const holds = side && (cell(sx, rt.cy) !== M.AIR || solidAt(sx, rt.cy + 1));
      if (!holds) { rt.falling = true; rt.vy = 1.5; rt.fallFrom = rt.cy; rt.force = null; rt.smashed = 0; return; }
    }

    const dx = input.dx, dy = input.dy;
    if (!dx && !dy) { rt.holdOff = null; rt.swingT = Math.min(rt.swingT, 0.06); return; }
    if (dx) rt.facing = dx;
    rt.aim = { x: dx, y: dy };
    const tx = rt.cx + dx, ty = rt.cy + dy;
    if (ty < SURFACE) return;
    if (ty === SURFACE && (tx < 0 || tx >= W)) return;
    const target = cell(tx, ty);
    if (rt.holdOff && (dx !== rt.holdOff.dx || dy !== rt.holdOff.dy || target !== M.AIR)) rt.holdOff = null;
    if (rt.holdOff) return;
    if (target === M.AIR && tx >= 0 && tx < W) {
      rt.move = { tx, ty, speed: dy < 0 ? FEEL.climb_speed_m_s : FEEL.walk_speed_m_s };
      rt.swingT = 0.06;
      return;
    }
    if (tx < 0 || tx >= W) {
      if (rt.throttle <= 0) { rt.throttle = 0.5; emit('boundary', { x: tx, y: ty }); }
      return;
    }
    const tool = TOOLS[state.tool];
    rt.striking = true;
    rt.swingT -= dt * haste();
    rt.swingPhase = Math.max(0, Math.min(1, 1 - rt.swingT / tool.swing));
    if (rt.swingT <= 0) { rt.swingT += tool.swing; if (rt.swingT < 0) rt.swingT = tool.swing; strike(tx, ty, tool); }
  }

  function updateBoulders(dt) {
    for (let i = rt.boulders.length - 1; i >= 0; i--) {
      const b = rt.boulders[i];
      if (!b.falling) {
        b.t -= dt;
        if (b.t > 0) continue;
        if (cell(b.x, b.y) !== M.BOULDER) { rt.boulders.splice(i, 1); continue; }      // dug out during the warning
        if (solidAt(b.x, b.y + 1)) { rt.boulders.splice(i, 1); continue; }             // something filled the gap
        state.cells[idx(b.x, b.y)] = M.AIR;
        b.falling = true; b.vy = 2;
        emit('boulderDrop', { x: b.x, y: b.y });
        checkBoulderAbove(b.x, b.y);
      }
      b.vy = Math.min(HAZARD.boulder_fall_m_s, b.vy + FEEL.fall_gravity_m_s2 * dt);
      b.y += b.vy * dt;
      const by = Math.floor(b.y + 0.5);
      if (rt.mode === 'playing' && b.x === Math.round(rt.px) && Math.abs(b.y - rt.py) < 0.7) { startIncident('boulder'); }
      if (solidAt(b.x, by + 1) && b.y >= by) {
        state.cells[idx(b.x, by)] = M.BOULDER;
        rt.boulders.splice(i, 1);
        emit('boulderLand', { x: b.x, y: by });
        // It came down in the next cell and the digger is still standing: that is worth something.
        if (rt.mode === 'playing' && Math.abs(b.x - rt.cx) <= 1 && Math.abs(by - rt.cy) <= 1) {
          state.stats.closeCalls++;
          state.funding += HAZARD.close_call_pay;
          emit('closeCall', { x: b.x, y: by, pay: HAZARD.close_call_pay });
        }
      }
    }
  }

  function updateCharges(dt) {
    for (let i = rt.charges.length - 1; i >= 0; i--) {
      const c = rt.charges[i];
      c.t -= dt;
      if (c.t > 0) continue;
      rt.charges.splice(i, 1);
      const R = HAZARD.charge_radius;
      emit('explode', { x: c.x, y: c.y });
      for (let y = c.y - R; y <= c.y + R; y++) {
        for (let x = c.x - R; x <= c.x + R; x++) {
          if (x < 0 || x >= W || y < 0 || y >= H) continue;
          const mat = cell(x, y);
          // a blasting charge moves soil and soft rock; a volatile seam moves whatever the lance can cut
          if (!isSolid(mat) || mat === M.HATCH || MATERIALS[mat].tier > (c.seam ? 3 : 1)) continue;
          if (isOre(mat) && packFull()) continue;
          breakCell(x, y, 'blast');
        }
      }
      if (rt.mode === 'playing' && Math.abs(Math.round(rt.px) - c.x) <= R && Math.abs(Math.round(rt.py) - c.y) <= R) startIncident(c.seam ? 'seam' : 'charge');
    }
  }

  // Melt: liquid mantle. It moves like wet sand, a metre at a time: straight down into open space, or
  // sideways off a ledge. Wherever it stops with open air beside or above it, it sets to basalt.
  function updateMelt(dt) {
    const under = () => rt.mode === 'playing' && cell(Math.round(rt.px), Math.round(rt.py)) === M.MELT;
    if (under()) { state.stats.melts++; startIncident('melt'); }
    rt.meltT -= dt;
    if (rt.meltT > 0) return;
    rt.meltT = MANTLE.melt_step_s;
    rt.meltTick++;
    const y0 = Math.max(WORLD.mantleRow, rt.cy - MANTLE.melt_window), y1 = Math.min(WORLD.coreRow - 1, rt.cy + MANTLE.melt_window);
    if (y1 < y0) { rt.meltMoving = false; return; }
    const open = (x, y) => x >= 0 && x < W && y < WORLD.coreRow && cell(x, y) === M.AIR;
    const resting = new Map(), arrived = new Set();
    let moved = 0, at = null;
    for (let y = y1; y >= y0; y--) {
      for (let x = 0; x < W; x++) {
        const i = idx(x, y);
        if (state.cells[i] !== M.MELT || arrived.has(i)) continue;
        let tx = x;
        const ty = open(x, y + 1) ? y + 1 : y;
        if (ty === y) {
          const first = (x + y + rt.meltTick) & 1 ? 1 : -1;
          for (const d of [first, -first]) if (open(x + d, y) && open(x + d, y + 1)) { tx = x + d; break; }
        }
        if (tx !== x || ty !== y) {
          state.cells[i] = M.AIR; state.cells[idx(tx, ty)] = M.MELT;
          arrived.add(idx(tx, ty));
          moved++; at = { x: tx, y: ty };
          checkBoulderAbove(x, y);
        } else if (open(x - 1, y) || open(x + 1, y) || open(x, y - 1)) {
          const t = (rt.melt.get(i) || 0) + MANTLE.melt_step_s;
          if (t >= MANTLE.melt_set_s) { state.cells[i] = M.BASALT; emit('meltSet', { x, y }); } else resting.set(i, t);
        }
      }
    }
    rt.melt = resting;
    if (moved) emit('meltFlow', { ...at, n: moved, wake: !rt.meltMoving });
    rt.meltMoving = moved > 0;
    if (under()) { state.stats.melts++; startIncident('melt'); }
  }

  // Machines: these run in every mode but the title, so the furnace keeps working while you dig.
  function updateMachines(dt) {
    for (let i = rt.lift.length - 1; i >= 0; i--) {
      rt.lift[i].t -= dt;
      if (rt.lift[i].t <= 0) { state.stores[rt.lift[i].item]++; state.funding += royaltyOn(state, rt.lift[i].item); emit('delivered', { item: rt.lift[i].item }); rt.lift.splice(i, 1); }
    }
    if (state.built.furnace) {
      const f = state.furnace;
      if (!f.job) {
        // whichever ore there is most of goes in next
        const ore = Object.keys(SMELTS).reduce((best, k) => (state.stores[k] > (best ? state.stores[best] : 0) ? k : best), null);
        if (ore) {
          if (f.fuel <= 0 && state.stores.coal > 0) { state.stores.coal--; f.fuel += ECONOMY.ingots_per_coal; }
          if (f.fuel > 0) { f.fuel--; state.stores[ore]--; f.job = ore; f.t = 0; }
        }
      } else {
        f.t += dt;
        if (f.t >= smeltTime(state)) {
          const out = SMELTS[f.job];
          state.stores[out]++; f.job = null; f.t = 0;
          emit('smelted', { item: out });
        }
      }
    }
    if (state.built.pump && !state.flags.drained) {
      state.pumpT += dt;
      if (state.pumpT >= ECONOMY.pump_row_s) {
        state.pumpT = 0;
        let drained = false;
        for (let y = WORLD.aquifer[0]; y <= WORLD.aquifer[1] && !drained; y++) {
          for (let x = 0; x < W; x++) if (cell(x, y) === M.WATER) { state.cells[idx(x, y)] = M.AIR; drained = true; }
          if (drained) emit('drain', { y });
        }
        if (!drained) { state.flags.drained = true; emit('drained'); }
      }
    }
  }

  // Heat: builds in uncooled deep rock, drains near the line and around relays, and ends the shift at 1.
  function updateHeat(dt) {
    const fast = state.suit ? DEEP.suit_factor : 1;
    if (rt.cy < WORLD.deepRow || cooled(state, rt.cy)) rt.heat = Math.max(0, rt.heat - (dt * fast) / DEEP.cool_s);
    else rt.heat += dt / heatTime(state, rt.cy);
    const level = rt.heat >= 0.8 ? 2 : rt.heat >= 0.45 ? 1 : 0;
    if (level > rt.heatLevel) emit('heatWarn', { level });
    rt.heatLevel = level;
    if (rt.heat >= 1) { state.stats.overheats++; startIncident('heat'); }
  }

  // Deep enough, the digger feels the return line knocking: slow at first, quicker the closer it is.
  function updatePulse(dt) {
    // above the line it is the line knocking; under it, the valve; under that, the old core failing to turn over
    const core = rt.cy >= WORLD.mantleRow;
    if (core && state.flags.started) return;
    const [from, to] = core ? [PULSE.coreFromRow, WORLD.coreRow - 1]
      : rt.cy < WORLD.deepRow ? [PULSE.fromRow, WORLD.anomalyRow - 1] : [PULSE.deepFromRow, WORLD.valveRow - 1];
    if (rt.cy < from) return;
    const near = Math.min(1, (rt.cy - from) / (to - from));
    rt.pulseT -= dt;
    if (rt.pulseT > 0) return;
    rt.pulseT = PULSE.far_s + (PULSE.near_s - PULSE.far_s) * near;
    emit('pulse', { near, core });
  }

  // Events raised between updates (a button that calls descend(), say) are delivered with the next one.
  function update(dt, input) {
    step(dt, input);
    const out = rt.events;
    rt.events = [];
    return out;
  }

  function step(dt, input) {
    if (rt.mode === 'title') return;
    rt.time += dt;
    state.clock += dt;
    rt.throttle = Math.max(0, rt.throttle - dt);
    updateMachines(dt);

    if (rt.hitStop > 0) { rt.hitStop -= dt; return; }

    if (rt.dmgIndex >= 0) {
      rt.dmgIdle += dt;
      if (rt.dmgIdle > HAZARD.damage_regen_s) { rt.dmgIndex = -1; rt.dmg = 0; emit('heal'); }
    }

    // a run waits for nobody, but it does not count a fall against you
    if (rt.run > 0 && !rt.falling) { rt.runT -= dt; if (rt.runT <= 0) runOver(); }

    switch (rt.mode) {
      case 'playing':
        updatePlayer(dt, input);
        break;
      case 'hoisting':
        rt.py -= FEEL.hoist_speed_m_s * dt;
        rt.px += (WORLD.shaftX - rt.px) * Math.min(1, dt * 6);
        if (rt.py <= SURFACE) { state.flags.firstHoist = true; toSurface(); }
        break;
      case 'descending': {
        const to = rt.returnPos;
        rt.py += FEEL.hoist_speed_m_s * dt;
        rt.px += (to.x - rt.px) * Math.min(1, dt * 6);
        if (rt.py >= to.y) {
          rt.px = rt.cx = to.x; rt.py = rt.cy = to.y;
          rt.mode = 'playing';
          arrive();
          emit('arrived');
        }
        break;
      }
      case 'incident':
        rt.incident.t -= dt;
        if (rt.incident.t <= 0) { rt.incident = null; toSurface(); }
        break;
      case 'reveal':
        rt.revealT += dt;
        if (rt.revealT > 4.2 && !rt.anomalyRevealed) { rt.anomalyRevealed = true; emit('revealed'); }
        break;
      default: break;
    }
    if (rt.mode !== 'camp' && rt.mode !== 'title') { updateBoulders(dt); updateCharges(dt); updateMelt(dt); }
    if (rt.mode === 'playing') updatePulse(dt);
    if (rt.mode === 'playing') updateHeat(dt);
  }

  return {
    rt, state, update, cell, solidAt,
    // After the state object has been replaced in place (a new dig), start the runtime over from it.
    reset() { Object.assign(rt, fresh()); },
    begin() {
      rt.px = rt.cx = state.player.x; rt.py = rt.cy = state.player.y;
      rt.mode = 'playing';
      for (let x = 0; x < W; x++) state.seen[idx(x, 0)] = 1;
      reveal();
    },
    openCamp() { if (rt.mode === 'playing' && rt.cy === SURFACE) toSurface(); },
    descend() {
      if (rt.mode !== 'camp') return;
      const to = findReturn(rt.returnPos);
      rt.returnPos = to;
      if (!to) { rt.mode = 'playing'; emit('arrived'); return; }
      rt.mode = 'descending';
      emit('descend', { to: to.y });
    },
    closeReport() {
      if (rt.mode !== 'reveal') return;
      state.flags[{ line: 'reportSeen', valve: 'report2Seen', core: 'report3Seen', start: 'report4Seen' }[rt.revealKey]] = true;
      rt.mode = 'playing';
    },
    // Back on a save whose discovery was made but whose report was never read.
    resumeReveal(row, key) { rt.mode = 'reveal'; rt.revealRow = row; rt.revealKey = key; rt.revealT = 30; rt.anomalyRevealed = true; },
    damageOf(x, y) { return rt.dmgIndex === idx(x, y) ? rt.dmg / MATERIALS[state.cells[idx(x, y)]].hp : 0; },
    flushLift() { for (const l of rt.lift) { state.stores[l.item]++; state.funding += royaltyOn(state, l.item); } rt.lift = []; },
  };
}
