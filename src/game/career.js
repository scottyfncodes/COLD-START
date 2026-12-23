// The service record: what outlives a lease. Commendations are earned on a lease that reached
// Phase One, are kept for good, and raise the field allowance the next lease starts with.
// Kept apart from the dig's save so abandoning a dig never costs a career.

import { CURIOS } from './story.js';
import { stageOf, tempAt } from './climate.js';

export const CAREER_KEY = 'cold-start.career.v1';
export const ALLOWANCE_PER_COMMENDATION = 40;

// Each test reads a lease whose thermal tap is running.
export const COMMENDATIONS = [
  { id: 'phase1', name: 'Phase One', text: 'Fit a thermal tap to the return line.', test: () => true },
  { id: 'prompt', name: 'Promptness', text: 'Tap running inside 30 minutes on site.', test: (s) => s.tapClock <= 30 * 60 },
  { id: 'water', name: 'Open water', text: 'Tap running before the sea freezes over.', test: (s) => stageOf(tempAt(s, s.tapClock)) < 3 },
  { id: 'safe', name: 'Nil incidents', text: 'Finish the lease without an incident report.', test: (s) => s.stats.incidents === 0 },
  { id: 'property', name: 'Lost property', text: 'Hand in everything that is not rock.', test: (s) => s.curios.length >= CURIOS.length },
  { id: 'hazard', name: 'Hazard pay', text: 'Log three near misses and keep the paperwork.', test: (s) => s.stats.closeCalls >= 3 },
  { id: 'supplier', name: 'Preferred supplier', text: 'Fill six purchase orders on one lease.', test: (s) => s.orders >= 6 },
  { id: 'overtime', name: 'Time and a half', text: 'Break forty blocks without stopping.', test: (s) => s.stats.run >= 40 },
  { id: 'gravity', name: 'Gravity assist', text: 'Go through five blocks in one drop.', test: (s) => s.stats.plunge >= 5 },
  { id: 'phase2', name: 'Phase Two', text: 'Open the isolation valve on the supply line.', test: (s) => s.built.valve },
  { id: 'rare', name: 'Served rare', text: 'Open the valve without one overheating report.', test: (s) => s.built.valve && s.stats.overheats === 0 },
  { id: 'phase3', name: 'Cold start', text: 'Fit a new core and start it.', test: (s) => !!s.flags.started },
  { id: 'dry', name: 'Dry boots', text: 'Start the core without once standing under the mantle.', test: (s) => !!s.flags.started && s.stats.melts === 0 },
];

const GRADES = [[0, 'Excavator, probationary'], [1, 'Excavator'], [3, 'Senior Excavator'], [5, 'Principal Excavator'], [7, 'Chief Excavator'], [9, 'Excavator Emeritus'], [11, 'Excavator of Record']];

export const newCareer = () => ({ leases: 0, best: null, earned: {} });
export const earnedCount = (career) => COMMENDATIONS.filter((c) => career.earned[c.id]).length;
export const allowance = (career) => earnedCount(career) * ALLOWANCE_PER_COMMENDATION;
export function grade(career) {
  const n = earnedCount(career);
  let name = GRADES[0][1];
  for (const [from, g] of GRADES) if (n >= from) name = g;
  return name;
}

// Brings the record up to date with a lease. Returns the commendations it just earned.
export function fileLease(career, state) {
  if (!state.built.tap || state.tapClock == null) return [];
  if (!state.flags.filed) {
    state.flags.filed = true;
    career.leases++;
    if (career.best == null || state.tapClock < career.best) career.best = Math.round(state.tapClock);
  }
  const fresh = COMMENDATIONS.filter((c) => !career.earned[c.id] && c.test(state));
  for (const c of fresh) career.earned[c.id] = true;
  return fresh;
}

export const serializeCareer = (career) => JSON.stringify({ v: 1, ...career });

// Storage is untrusted: anything unreadable is a clean record, and only known commendations count.
export function deserializeCareer(text) {
  const out = newCareer();
  let raw;
  try { raw = JSON.parse(text); } catch { return out; }
  if (!raw || typeof raw !== 'object' || raw.v !== 1) return out;
  if (Number.isFinite(raw.leases)) out.leases = Math.max(0, Math.min(9999, Math.round(raw.leases)));
  if (Number.isFinite(raw.best) && raw.best > 0) out.best = Math.min(1e7, Math.round(raw.best));
  for (const c of COMMENDATIONS) if (raw.earned?.[c.id] === true) out.earned[c.id] = true;
  return out;
}
