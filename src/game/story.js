// The operation's voice: the objective line, radio traffic from the Bureau and the surface, and
// the things that are not rock. Deadpan, short, and never more than one message per beat.

import { WORLD, TOOLS } from './config.js';
import { CATALOGUE, missing, RESOURCE_NAMES } from './economy.js';
import { globalTemp, stageOf } from './climate.js';
import { currentOrder } from './orders.js';

export const DIRECTOR = 'Director Halvorsen, B.P.M.';
export const BROADCAST = 'Surface broadcast';

export const CURIOS = [
  { name: 'A boot', text: 'Left foot. Size 9. Seven metres down. The Bureau has opened a file.', pay: 40 },
  { name: 'An ammonite', text: 'Has been waiting 180 million years for something to happen. Today something did.', pay: 60 },
  { name: 'A shovel', text: 'Standard issue, older pattern. Somebody has been assigned this before. Records has no comment.', pay: 90 },
  { name: 'A filing cabinet', text: 'Locked. Sixty metres into shale. The tab on the drawer reads RETURNS.', pay: 140 },
  { name: 'A rivet', text: 'Brass, the size of a dinner plate, and warm. It is not from anything of ours.', pay: 200 },
  { name: 'A lunch box', text: 'Under the return line, in rock nobody has been in. One sandwich. Geology dates the bread to a Tuesday.', pay: 320 },
  { name: 'A clipboard', text: 'A job sheet, mostly burnt. Legible: ISOLATE SUPPLY. REPLACE CORE. RESTORE SUPPLY. Only the first line is ticked.', pay: 480 },
];

function costLine(state, id) {
  const item = CATALOGUE.find((c) => c.id === id);
  const lack = missing(state, item);
  const parts = Object.entries(item.cost).map(([k, need]) => {
    const have = need - (lack[k] || 0);
    return k === 'funding' ? `§${need}` : `${RESOURCE_NAMES[k].toLowerCase()} ${have}/${need}`;
  });
  return parts.join(' · ');
}

// What the HUD's NEXT line says: always the one thing that moves the dig forward.
export function objective(state) {
  const s = state;
  if (s.built.valve) {
    const o = currentOrder(s);
    return { title: `Purchase order No. ${o.n}`, detail: `${o.name} ${Math.min(s.stores[o.item], o.qty)}/${o.qty} · pays §${o.pay}. The valve is open. Phase Three is the core, and is pending everything.` };
  }
  if (s.flags.valve) return { title: 'Build the valve handwheel', detail: costLine(s, 'wheel') };
  if (s.tool >= 3) {
    if (s.maxDepth <= WORLD.deepRow) return { title: 'Cut the service hatch', detail: 'Second column from the left, straight down through the return line.' };
    if (s.flags.hitSill && s.tool < 4) return { title: 'Fit the tungsten tip', detail: `The olivine sill wants a harder point. ${costLine(s, 'tip')}` };
    return { title: 'Keep digging', detail: `Uncooled rock will cook you. Coolant relays carried: ${s.relayStock}. Placed: ${s.relays.length}.` };
  }
  if (s.built.tap) return { title: 'Requisition the thermal lance', detail: `Phase Two is funded: under the return line. ${costLine(s, 'lance')}` };
  if (s.flags.anomaly) return { title: 'Build the thermal tap', detail: costLine(s, 'tap') };
  if (s.flags.drained || (s.maxDepth > WORLD.aquifer[1] + 1)) return { title: 'Keep digging', detail: 'The rock is getting warm. Nobody upstairs expected that.' };
  if (s.built.pump) return { title: 'Pump running', detail: 'The aquifer is draining. Dig through when it is dry.' };
  if (s.flags.hitWater) return { title: 'Build the dewatering pump', detail: costLine(s, 'pump') };
  if (s.tool >= 2) return { title: 'Keep digging', detail: s.built.lift ? 'Below the shelf: shale, copper, loose boulders.' : `Bucket line: ${costLine(s, 'lift')}` };
  if (s.flags.hitGranite) {
    if (!s.built.furnace) return { title: 'Build Furnace No. 1', detail: `Granite needs the drill, the drill needs steel. ${costLine(s, 'furnace')}` };
    return { title: 'Requisition the pneumatic drill', detail: costLine(s, 'drill') };
  }
  if (s.tool >= 1) {
    if (!s.built.furnace) return { title: 'Build Furnace No. 1', detail: `Bring up iron ore and coal. ${costLine(s, 'furnace')}` };
    return { title: 'Keep digging', detail: 'Smelt steel as you go. Something harder is down there.' };
  }
  if (s.flags.hitRock) return { title: 'Requisition a pickaxe', detail: `The shovel is not rated for rock. Hoist to the surface. ${costLine(s, 'pickaxe')}` };
  if (s.maxDepth < 2) return { title: 'Dig', detail: 'Down. The core is 6,371 km that way.' };
  return { title: 'Keep digging', detail: 'Funding is paid per metre, and per piece of ore brought up.' };
}

// Story beats: each fires once, when its condition first holds.
const BEATS = [
  { id: 'start', when: () => true, from: DIRECTOR,
    text: 'Welcome to Project COLD START. Your assignment is the centre of the Earth. Your equipment is a shovel. Questions go on Form 3.' },
  { id: 'd5', when: (s) => s.maxDepth >= 5, from: DIRECTOR,
    text: 'Five metres. At this rate you arrive in roughly 1,400 years. The Bureau is encouraged.' },
  { id: 'rock', when: (s) => s.flags.hitRock && s.tool === 0, from: DIRECTOR,
    text: 'That is rock. The shovel is rated for soil. Come up: there is a pickaxe in the catalogue and a form to go with it.' },
  { id: 'pick', when: (s) => s.tool >= 1, from: DIRECTOR,
    text: 'Pickaxe issued. If you find iron or coal, bring it up. We are told a furnace can do something with it.' },
  { id: 'furnace', when: (s) => s.built.furnace, from: DIRECTOR,
    text: 'Furnace No. 1 is lit. It will smelt whatever you bring it, unattended. This is the first thing here that works without you.' },
  { id: 'orders', when: (s) => s.stores.steel >= 1 || s.orders > 0, from: DIRECTOR,
    text: 'Steel. The Bureau will buy any it has not thought of a use for: purchase orders are on the sheet. So is the drill, which also wants steel. Your call.' },
  { id: 'd30', when: (s) => s.maxDepth >= 30, from: DIRECTOR,
    text: 'Thirty metres. Accounts would like it noted that you are now the deepest item on the balance sheet.' },
  { id: 'granite', when: (s) => s.flags.hitGranite && s.tool < 2, from: DIRECTOR,
    text: 'Granite, the full width of the lease. Geology calls it a shelf. Procurement calls it a reason to build the drill. Six steel.' },
  { id: 'drill', when: (s) => s.tool >= 2, from: DIRECTOR,
    text: 'Model 7 issued. Hold it against the rock and do not let go. That is the entire manual.' },
  { id: 'd60', when: (s) => s.maxDepth >= 60, from: DIRECTOR,
    text: 'Sixty metres. Mind the loose boulders. They fall when you take away what they are sitting on, which is how falling works.' },
  { id: 'water', when: (s) => s.flags.hitWater && !s.built.pump, from: DIRECTOR,
    text: 'You have found the water table by standing in it. There is a pump in the catalogue. Copper and steel.' },
  { id: 'pump', when: (s) => s.built.pump, from: DIRECTOR,
    text: 'Pump is running. It will drain the aquifer without supervision. Please do not supervise it.' },
  { id: 'lift', when: (s) => s.built.lift, from: DIRECTOR,
    text: 'Bucket line commissioned. Ore now leaves the hole without you. You are free to concentrate on the hole.' },
  { id: 'hearth', when: (s) => s.built.hearth, from: DIRECTOR,
    text: 'Furnace No. 2 is lit. Output has doubled. So, we are told, has the argument.' },
  { id: 'warm', when: (s) => s.maxDepth >= WORLD.warmRow + 4, from: DIRECTOR,
    text: 'The rock at your depth is warmer than the model allows. The model has been asked to explain itself.' },
  { id: 'knock', when: (s) => s.maxDepth >= 98, from: DIRECTOR,
    text: 'Seismology reports a knock from directly below you. Regular. They would like it on record that it is not them.' },
  { id: 'd105', when: (s) => s.maxDepth >= 105, from: DIRECTOR,
    text: 'Instruments say there is something regular below you. Rock is not regular. Proceed.' },
  { id: 'anomaly', when: (s) => s.flags.anomaly, from: DIRECTOR,
    text: 'Stop digging. Do not touch it. ...What does the plate say?' },
  { id: 'tap', when: (s) => s.built.tap, from: BROADCAST,
    text: 'Unconfirmed reports of a warm building at the COLD START site. A queue has formed. The Bureau asks the public to stop hugging the radiator.' },
  // Phase Two
  { id: 'lance', when: (s) => s.tool >= 3, from: DIRECTOR,
    text: 'Thermal lance issued. There is a service hatch in the return line, second column from the left. Whoever fitted it expected company.' },
  { id: 'through', when: (s) => s.maxDepth > WORLD.deepRow, from: DIRECTOR,
    text: 'You are under the return line. Nobody has a map for this. The rock is hot enough to end your shift: stay near the line, or leave coolant relays behind you as you go.' },
  { id: 'relay', when: (s) => s.relays.length >= 1, from: DIRECTOR,
    text: 'Relay running. That is eight metres either side of it you can work in. Procurement notes they are made of copper and you are standing in some.' },
  { id: 'tungsten', when: (s) => s.stores.tungsten + s.stores.tungstenBar > 0, from: DIRECTOR,
    text: 'Tungsten. The furnace will take it. Metallurgy would like some for a tip on that lance, and a suit so you stop coming back medium rare.' },
  { id: 'seam', when: (s) => s.maxDepth >= WORLD.deepRow + 14, from: DIRECTOR,
    text: 'The bright seams are volatile. Break one and it goes off a second later, three metres square. Take them from the side, with somewhere to step back to. Never from above.' },
  { id: 'sill', when: (s) => s.flags.hitSill && s.tool < 4, from: DIRECTOR,
    text: 'Olivine, wall to wall. The lance is warming it up nicely and nothing else. It wants a tungsten tip: eight bars.' },
  { id: 'tip', when: (s) => s.tool >= 4, from: DIRECTOR,
    text: 'Tungsten tip fitted. Below the sill the model has no opinion at all. You are the model now.' },
  { id: 'knock2', when: (s) => s.maxDepth >= 206, from: DIRECTOR,
    text: 'That knocking again. Slower than the return line, and heavier. Like something trying a door.' },
  { id: 'valve', when: (s) => s.flags.valve, from: DIRECTOR,
    text: 'Read me the tag. ...Say the last line again.' },
  { id: 'wheel', when: (s) => s.built.valve, from: BROADCAST,
    text: 'Every thermometer on Earth has just ticked up at once. Meteorologists are calling it "a Tuesday". The Bureau is calling it Phase Two.' },
  { id: 'thaw', when: (s) => s.valveClock != null && s.clock - s.valveClock > 75, from: BROADCAST,
    text: 'The harbour ice is breaking up. The ferry has sounded its horn, and nobody will admit to telling it to.' },
  // The surface, on its own clock
  { id: 's1', when: (s) => !s.built.valve && stageOf(globalTemp(s)) >= 1, from: BROADCAST,
    text: 'First hard frost recorded at every station at once. Gardeners are advised to lower their expectations.' },
  { id: 's2', when: (s) => !s.built.valve && stageOf(globalTemp(s)) >= 2, from: BROADCAST,
    text: 'The harbour is icing from the shore outward. The ferry will run until it cannot.' },
  { id: 's3', when: (s) => !s.built.valve && stageOf(globalTemp(s)) >= 3, from: BROADCAST,
    text: 'The sea has frozen over. Skating is permitted. Morale is not improved by skating.' },
  { id: 's4', when: (s) => !s.built.valve && stageOf(globalTemp(s)) >= 4, from: BROADCAST,
    text: 'Schools closed until further notice. The notice is the temperature. If you are the person in the hole: please hurry.' },
];

// Returns the beats that just became true, marks them told and appends them to the log.
export function advanceStory(state) {
  const fired = [];
  for (const beat of BEATS) {
    if (state.told[beat.id] || !beat.when(state)) continue;
    state.told[beat.id] = true;
    const entry = { from: beat.from, text: beat.text, at: state.clock, kind: 'radio' };
    state.log.push(entry);
    fired.push(entry);
  }
  if (state.log.length > 60) state.log.splice(0, state.log.length - 60);
  return fired;
}

export function recordCurio(state, n) {
  const c = CURIOS[n];
  if (!c) return null;
  state.funding += c.pay;
  const entry = { from: `Found: ${c.name}`, text: `${c.text} Finder's fee: §${c.pay}.`, at: state.clock, kind: 'find' };
  state.log.push(entry);
  return entry;
}

// What to say when the tool bounces.
export function refusal(mat, need, state) {
  if (need >= 99) return 'That is not rock.';
  const tool = TOOLS[need];
  return `${TOOLS[state.tool].name} will not dig this. Needs: ${tool.name.toLowerCase()}.`;
}
