// The requisitions catalogue: everything the operation can buy or build, what it costs and what it changes.
// Each entry changes what the digger can do; none is a bigger number for its own sake.

import { MAX_CHARGES, DEEP } from './config.js';
import { openManway } from './worldgen.js';

export const RESOURCE_NAMES = {
  funding: 'Funding', steel: 'Steel', copperBar: 'Copper', tungstenBar: 'Tungsten', nickelBar: 'Nickel', coal: 'Coal', iron: 'Iron ore', copper: 'Copper ore', tungsten: 'Tungsten ore', nickel: 'Nickel ore',
};

export const CATALOGUE = [
  {
    id: 'pickaxe', form: '12-A', name: 'Pickaxe', kind: 'tool',
    desc: 'Rated for rock. The shovel was rated for optimism.',
    effect: 'Digs limestone, sandstone, shale and ore.',
    cost: { funding: 120 },
    visible: () => true, owned: (s) => s.tool >= 1,
    apply: (s) => { s.tool = Math.max(s.tool, 1); },
  },
  {
    id: 'pack1', form: '14-C', name: 'Pack frame, large', kind: 'gear',
    desc: 'Holds ten. The Bureau weighed a person and subtracted.',
    effect: 'Pack carries 10 instead of 6.',
    cost: { funding: 150 },
    visible: (s) => s.flags.firstHoist, owned: (s) => s.packTier >= 1,
    apply: (s) => { s.packTier = Math.max(s.packTier, 1); },
  },
  {
    id: 'lamp1', form: '14-D', name: 'Carbide lamp', kind: 'gear',
    desc: 'See the ore before you find out the hard way.',
    effect: 'Lights rock 4 m around you instead of 2.5.',
    cost: { funding: 180 },
    visible: (s) => s.flags.firstHoist, owned: (s) => s.lampTier >= 1,
    apply: (s) => { s.lampTier = Math.max(s.lampTier, 1); },
  },
  {
    id: 'furnace', form: '20-A', name: 'Furnace No. 1', kind: 'machine',
    desc: 'The crew call it Bessie. There is no crew.',
    effect: 'Smelts iron ore into steel and copper ore into copper, on its own, while it has coal. The more ore waiting, the hotter it burns.',
    cost: { funding: 260 },
    visible: (s) => s.tool >= 1, owned: (s) => s.built.furnace,
    apply: (s) => { s.built.furnace = true; },
  },
  {
    id: 'charge', form: '31-X', name: 'Blasting charge', kind: 'consumable',
    desc: 'Clears a three-metre square. Stand elsewhere.',
    effect: 'One charge. Breaks soil and rock, not granite.',
    cost: { funding: 35 },
    visible: (s) => s.tool >= 1, owned: () => false,
    available: (s) => s.charges < MAX_CHARGES,
    apply: (s) => { s.charges = Math.min(MAX_CHARGES, s.charges + 1); },
  },
  {
    id: 'drill', form: '22-B', name: 'Pneumatic drill, Model 7', kind: 'tool',
    desc: 'The Persuader. Granite has not yet been persuaded of anything.',
    effect: 'Drills continuously. Passes granite and basalt.',
    cost: { steel: 6, funding: 380 },
    visible: (s) => s.built.furnace, owned: (s) => s.tool >= 2,
    apply: (s) => { s.tool = Math.max(s.tool, 2); },
  },
  {
    id: 'pack2', form: '14-E', name: 'Pack frame, steel', kind: 'gear',
    desc: 'Holds sixteen. Do not ask what it weighs empty.',
    effect: 'Pack carries 16.',
    cost: { steel: 4 },
    visible: (s) => s.built.furnace && s.packTier >= 1, owned: (s) => s.packTier >= 2,
    apply: (s) => { s.packTier = 2; },
  },
  {
    id: 'lamp2', form: '14-F', name: 'Arc lamp', kind: 'gear',
    desc: 'Technically a searchlight. Technically yours.',
    effect: 'Lights rock 6 m around you.',
    cost: { copperBar: 3, funding: 200 },
    visible: (s) => s.built.furnace && s.lampTier >= 1, owned: (s) => s.lampTier >= 2,
    apply: (s) => { s.lampTier = 2; },
  },
  {
    id: 'hearth', form: '20-B', name: 'Furnace No. 2', kind: 'machine',
    desc: 'Bessie has a sister. They are not speaking, which has not affected output.',
    effect: 'A second hearth. Everything smelts twice as fast.',
    cost: { steel: 6, copperBar: 4, funding: 300 },
    visible: (s) => s.tool >= 2, owned: (s) => s.built.hearth,
    apply: (s) => { s.built.hearth = true; },
  },
  {
    id: 'pump', form: '24-A', name: 'Dewatering pump', kind: 'machine',
    desc: 'Nameplate reads BIG SIP. Nobody will say who ordered the nameplate.',
    effect: 'Drains the aquifer by itself, a row at a time.',
    cost: { steel: 4, copperBar: 6, funding: 200 },
    visible: (s) => s.flags.hitWater || s.tool >= 2, owned: (s) => s.built.pump,
    apply: (s) => { s.built.pump = true; },
  },
  {
    id: 'lift', form: '26-A', name: 'Bucket line', kind: 'machine',
    desc: 'Hauls ore to the surface without you. Your pack is now largely ceremonial.',
    effect: 'Everything you dig is sent up automatically. The pack never fills.',
    cost: { steel: 8, copperBar: 4, funding: 550 },
    visible: (s) => s.tool >= 2, owned: (s) => s.built.lift,
    apply: (s) => { s.built.lift = true; },
  },
  {
    id: 'tap', form: '40-A', name: 'Thermal tap', kind: 'machine',
    desc: 'Clamp it to the warm thing. Do not think about what the warm thing is for.',
    effect: 'Pipes heat from the return line to the camp. The surface notices.',
    cost: { steel: 10, copperBar: 10, funding: 400 },
    visible: (s) => s.flags.anomaly, owned: (s) => s.built.tap,
    apply: (s) => { s.built.tap = true; s.tapClock = s.clock; },
  },
  // The Bureau sells back what it bought, at a price: a lease that has sold or mined out its ore is never stuck.
  {
    id: 'steelStock', form: '60-A', name: 'Steel, Bureau stock', kind: 'consumable',
    desc: 'The same steel you sold us. The price reflects handling.',
    effect: 'Two steel, delivered to stores.',
    cost: { funding: 170 },
    visible: (s) => s.built.tap, owned: () => false,
    apply: (s) => { s.stores.steel += 2; },
  },
  {
    id: 'copperStock', form: '60-B', name: 'Copper, Bureau stock', kind: 'consumable',
    desc: 'Lightly used. Do not ask what it was wired to.',
    effect: 'Two copper, delivered to stores.',
    cost: { funding: 230 },
    visible: (s) => s.built.tap, owned: () => false,
    apply: (s) => { s.stores.copperBar += 2; },
  },
  {
    id: 'coalStock', form: '60-C', name: 'Coal, Bureau stock', kind: 'consumable',
    desc: 'Dug up by somebody, somewhere, once. Now it is your turn to burn it.',
    effect: 'Four coal, delivered to stores.',
    cost: { funding: 90 },
    visible: (s) => s.built.tap, owned: () => false,
    apply: (s) => { s.stores.coal += 4; },
  },
  // ---- Phase Two: under the return line ----
  {
    id: 'lance', form: '41-A', name: 'Thermal lance', kind: 'tool',
    desc: 'Runs off the tap. Cuts what the drill only annoys.',
    effect: 'Cuts the service hatch through the return line, and the rock under it.',
    cost: { steel: 6, copperBar: 4, funding: 700 },
    visible: (s) => s.built.tap, owned: (s) => s.tool >= 3,
    apply: (s) => { s.tool = Math.max(s.tool, 3); },
  },
  {
    id: 'relay', form: '33-C', name: 'Coolant relay', kind: 'consumable',
    desc: 'A copper coil and a fan. The fan is doing its best.',
    effect: `One relay. Placed in the deep crust, it keeps ${DEEP.relay_range} m above and below it cool enough to work.`,
    cost: { copperBar: 2, funding: 60 },
    visible: (s) => s.tool >= 3, owned: () => false,
    available: (s) => s.relayStock < DEEP.max_relays,
    apply: (s) => { s.relayStock = Math.min(DEEP.max_relays, s.relayStock + 1); },
  },
  {
    id: 'suit', form: '14-H', name: 'Heat suit', kind: 'gear',
    desc: 'Lined with tungsten foil. Smells of toast. That is you.',
    effect: 'You last twice as long in uncooled rock, and cool off twice as fast.',
    cost: { tungstenBar: 4, copperBar: 4, funding: 300 },
    visible: (s) => s.tool >= 3 && (s.stores.tungsten > 0 || s.stores.tungstenBar > 0 || s.suit || s.tool >= 4), owned: (s) => s.suit,
    apply: (s) => { s.suit = true; },
  },
  {
    id: 'tip', form: '41-B', name: 'Tungsten tip', kind: 'tool',
    desc: 'The lance, with a point on it. Olivine has been notified.',
    effect: 'Cuts the olivine sill, and everything else faster.',
    cost: { tungstenBar: 8, funding: 600 },
    visible: (s) => s.tool >= 3 && (s.flags.hitSill || s.stores.tungstenBar > 0), owned: (s) => s.tool >= 4,
    apply: (s) => { s.tool = Math.max(s.tool, 4); },
  },
  {
    id: 'wheel', form: '50-A', name: 'Valve handwheel', kind: 'machine',
    desc: 'The original is missing. This one is ours, so it is on a form.',
    effect: 'Opens the isolation valve on the supply line, and the manway interlocked with it. The planet gets its heating back.',
    cost: { tungstenBar: 10, steel: 12, funding: 1500 },
    visible: (s) => s.flags.valve, owned: (s) => s.built.valve,
    apply: (s) => { s.built.valve = true; s.valveClock = s.clock; openManway(s.cells); },
  },
  // ---- Phase Three: the mantle, and what is under it ----
  {
    id: 'core', form: '1-A', name: 'Core, replacement', kind: 'machine',
    desc: 'One off. The drawing was on the back of the nameplate. The Bureau has never made a core, and has decided this is an advantage.',
    effect: 'Iron and nickel, to the plate. Goes down on the hoist and fits where the old one is. Then somebody starts it.',
    cost: { nickelBar: 12, steel: 14, tungstenBar: 4, funding: 3000 },
    visible: (s) => s.flags.core, owned: (s) => s.built.core,
    apply: (s) => { s.built.core = true; },
  },
];

const have = (s, key) => (key === 'funding' ? s.funding : s.stores[key]);

export function missing(state, item) {
  const lack = {};
  for (const [key, need] of Object.entries(item.cost)) {
    const short = need - have(state, key);
    if (short > 0) lack[key] = short;
  }
  return lack;
}

export function canBuy(state, item) {
  if (!item.visible(state) || item.owned(state)) return false;
  if (item.available && !item.available(state)) return false;
  return Object.keys(missing(state, item)).length === 0;
}

export function buy(state, id) {
  const item = CATALOGUE.find((c) => c.id === id);
  if (!item || !canBuy(state, item)) return false;
  for (const [key, need] of Object.entries(item.cost)) {
    if (key === 'funding') state.funding -= need; else state.stores[key] -= need;
  }
  item.apply(state);
  return true;
}

export const visibleItems = (state) => CATALOGUE.filter((c) => c.visible(state));
