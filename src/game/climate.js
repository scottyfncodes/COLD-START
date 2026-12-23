// The world-condition model. The planet cools on the play clock whether anyone digs or not;
// the thermal tap is the first thing the operation builds that the surface answers to.

import { CLIMATE } from './config.js';
import { termsOf } from './lots.js';

// Degrees a minute with nothing slowing it: a hard winter is in more of a hurry.
const rate = (state) => CLIMATE.per_minute_c * (termsOf(state).cooling || 1);

// The global mean with the old core, at a moment on the play clock.
function before(state, clock) {
  const tap = state.tapClock ?? Infinity, valve = state.valveClock ?? Infinity;
  const cooling = Math.min(clock, tap, valve) / 60;                    // minutes at the full rate
  const tapped = Math.max(0, Math.min(clock, valve) - tap) / 60;       // minutes with the tap slowing it
  const open = Math.max(0, clock - valve) / 60;                        // minutes with the valve open
  const low = Math.max(CLIMATE.floor_c, CLIMATE.start_c + rate(state) * (cooling + tapped * CLIMATE.tap_factor));
  return Math.min(CLIMATE.start_c, low + CLIMATE.valve_per_minute_c * open);
}

export function globalTemp(state) {
  if (state.startClock == null) return before(state, state.clock);
  // a new core: felt at the surface a few seconds after it catches, and then the planet comes up
  // from wherever the old one had left it to where a planet should be
  const from = before(state, state.startClock);
  return from + (CLIMATE.target_c - from) * risen(state);
}

// 0..1: how much of the new core's warming has arrived.
function risen(state) {
  const k = Math.max(0, Math.min(1, (state.clock - state.startClock - CLIMATE.start_delay_s) / CLIMATE.start_rise_s));
  return k * k * (3 - 2 * k);
}

// Degrees per minute the global mean is moving at right now.
export function trend(state) {
  if (state.startClock != null) return risen(state) >= 1 ? 0 : ((CLIMATE.target_c - before(state, state.startClock)) / CLIMATE.start_rise_s) * 60;
  if (state.valveClock != null) return globalTemp(state) >= CLIMATE.start_c ? 0 : CLIMATE.valve_per_minute_c;
  return rate(state) * (state.tapClock != null ? CLIMATE.tap_factor : 1);
}

// The global mean before any tap, at a given moment on the play clock.
export const tempAt = (state, clock) => Math.max(CLIMATE.floor_c, CLIMATE.start_c + rate(state) * (clock / 60));

// 0 chilly, 1 frost, 2 freezing, 3 frozen over, 4 deep freeze
export function stageOf(temp) {
  let stage = 0;
  for (const limit of CLIMATE.stages) if (temp < limit) stage++;
  return stage;
}

export const STAGE_NAMES = ['Chilly', 'Frost', 'Freezing', 'Frozen over', 'Deep freeze'];
export const stageName = (temp) => (temp >= CLIMATE.mild_c ? 'Mild' : STAGE_NAMES[stageOf(temp)]);

// 0 until a new core has the planet above where it started, 1 at the temperature it settles to: spring.
export const spring01 = (temp) => Math.max(0, Math.min(1, (temp - CLIMATE.start_c) / (CLIMATE.target_c - CLIMATE.start_c)));

// 0 at the starting temperature, 1 at the floor: what the surface renderer blends on.
export function freeze01(temp) {
  return Math.max(0, Math.min(1, (CLIMATE.start_c - temp) / (CLIMATE.start_c - CLIMATE.stages[3] + 1.5)));
}

// Rock temperature at depth, for the readout: cold at the top, warm near the return line.
export function rockTemp(row, globalC) {
  if (row < 0) return globalC;
  const base = Math.max(globalC, 2) + row * 0.08;
  return row >= 84 ? base + (row - 84) * 1.9 : base;
}

export const formatTemp = (c) => `${c < 0 ? '−' : ''}${Math.abs(c).toFixed(1)}°C`;
