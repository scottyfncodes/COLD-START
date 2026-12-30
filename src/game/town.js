// The harbour behind the camp: who is up there, and how they are getting on. Everything the radio says about
// the surface is true here first. Worked out from the lease as it stands, so there is nothing extra to save.

import { CLIMATE, TOWN } from './config.js';
import { globalTemp, stageOf, spring01 } from './climate.js';

const clamp01 = (v) => Math.max(0, Math.min(1, v));

// Metres of ice out from the shore. It takes the shallows first, then the ferry's lane, then all of it.
export function iceReach(temp) {
  const steps = TOWN.ice;
  if (temp >= steps[0][0]) return 0;
  for (let i = 1; i < steps.length; i++) {
    const [t0, m0] = steps[i - 1], [t1, m1] = steps[i];
    if (temp >= t1) return m0 + ((t0 - temp) / (t0 - t1)) * (m1 - m0);
  }
  return steps.at(-1)[1];
}

export function townOf(state) {
  const temp = globalTemp(state), spring = spring01(temp);
  const tap = state.tapClock == null ? -1 : state.clock - state.tapClock;
  const valve = state.valveClock == null ? -1 : state.clock - state.valveClock;
  const started = state.startClock == null ? -1 : state.clock - state.startClock;
  const ice = iceReach(temp);
  const broken = valve < 0 ? 0 : clamp01((valve - TOWN.break_after_s) / TOWN.break_s);      // the sheet comes apart into floes
  const frozen = ice >= TOWN.lane_m && broken < 1;
  // a window goes dark for every household that has moved in with another one
  const cold = clamp01((CLIMATE.start_c - temp) / (CLIMATE.start_c - CLIMATE.stages[3]));
  const dim = 1 - 0.85 * cold;
  const lights = valve < 0 ? dim : dim + (1 - dim) * clamp01(valve / TOWN.lights_back_s);
  return {
    ice, broken, spring,
    lights: Math.max(lights, spring),
    ferry: frozen ? 'stuck' : 'running',
    skaters: frozen && broken === 0 && ice >= TOWN.skate_m && stageOf(temp) < 4 ? TOWN.skaters : 0,
    // both of these count people as they arrive, so 3.4 is three there and one on the way
    queue: tap < 0 ? 0 : Math.min(TOWN.queue, 1 + tap / TOWN.queue_s),
    crowd: started < 0 ? 0 : Math.max(0, Math.min(TOWN.crowd, (started - CLIMATE.start_delay_s) / TOWN.crowd_s)),
    leaver: started < TOWN.leaves_s || started > TOWN.leaves_s + TOWN.leaving_s ? -1 : (started - TOWN.leaves_s) / TOWN.leaving_s,
  };
}
