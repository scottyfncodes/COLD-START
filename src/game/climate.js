// The world-condition model. The planet cools on the play clock whether anyone digs or not;
// the thermal tap is the first thing the operation builds that the surface answers to.

import { CLIMATE } from './config.js';

export function globalTemp(state) {
  const { clock } = state;
  const tap = state.tapClock ?? Infinity, valve = state.valveClock ?? Infinity;
  const cooling = Math.min(clock, tap, valve) / 60;                    // minutes at the full rate
  const tapped = Math.max(0, Math.min(clock, valve) - tap) / 60;       // minutes with the tap slowing it
  const open = Math.max(0, clock - valve) / 60;                        // minutes with the valve open
  const low = Math.max(CLIMATE.floor_c, CLIMATE.start_c + CLIMATE.per_minute_c * (cooling + tapped * CLIMATE.tap_factor));
  return Math.min(CLIMATE.start_c, low + CLIMATE.valve_per_minute_c * open);
}

// Degrees per minute the global mean is moving at right now.
export function trend(state) {
  if (state.valveClock != null) return globalTemp(state) >= CLIMATE.start_c ? 0 : CLIMATE.valve_per_minute_c;
  return CLIMATE.per_minute_c * (state.tapClock != null ? CLIMATE.tap_factor : 1);
}

// The global mean before any tap, at a given moment on the play clock.
export const tempAt = (clock) => Math.max(CLIMATE.floor_c, CLIMATE.start_c + CLIMATE.per_minute_c * (clock / 60));

// 0 chilly, 1 frost, 2 freezing, 3 frozen over, 4 deep freeze
export function stageOf(temp) {
  let stage = 0;
  for (const limit of CLIMATE.stages) if (temp < limit) stage++;
  return stage;
}

export const STAGE_NAMES = ['Chilly', 'Frost', 'Freezing', 'Frozen over', 'Deep freeze'];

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
