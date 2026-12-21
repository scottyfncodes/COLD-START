// The deep crust's one rule: rock under the return line is too hot to stand in unless something is
// cooling it. Shared by the simulation, the renderer and the HUD so they agree on where is safe.

import { WORLD, DEEP } from './config.js';

export const isDeep = (row) => row >= WORLD.deepRow;

// Is this row kept workable, by the return line overhead or by a coolant relay?
export function cooled(state, row) {
  if (row < WORLD.deepRow + DEEP.line_reach) return true;
  for (const r of state.relays) if (Math.abs(r.y - row) <= DEEP.relay_range) return true;
  return false;
}

// Seconds a digger lasts in uncooled rock at this row.
export function heatTime(state, row) {
  // the mantle is as hot as the bottom of the deep crust, and no hotter: it has other ways of ending a shift
  const k = Math.max(0, Math.min(1, (row - WORLD.deepRow) / (WORLD.valveRow - WORLD.deepRow)));
  return (DEEP.heat_s + (DEEP.heat_bottom_s - DEEP.heat_s) * k) * (state.suit ? DEEP.suit_factor : 1);
}
