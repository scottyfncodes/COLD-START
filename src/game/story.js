// The operation's voice: the objective line, radio traffic from the Bureau and the surface, and
// the things that are not rock. Deadpan, short, and never more than one message per beat.

import { WORLD, TOOLS } from './config.js';
import { M } from './materials.js';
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
  { name: 'A thermos', text: 'Tea, with milk, still hot. Down here that proves nothing, and Forensics has asked us to stop bringing it up.', pay: 640 },
  { name: 'A handwheel', text: 'Cast iron, orange paint: the valve’s own. Procedure says whoever shuts a valve takes the wheel with them, so nobody opens it behind them. Somebody has.', pay: 800 },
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

// What the HUD's NEXT line says: always the one thing that moves the dig forward. item: what it is asking for,
// if that is something in the catalogue.
export function objective(state) {
  const s = state;
  if (s.flags.started) {
    const o = currentOrder(s);
    if (!o) return { title: 'The core is running', detail: 'Next service is due in 4.5 billion years.' };
    return { title: `Purchase order No. ${o.n}`, detail: `${o.name} ${Math.min(s.stores[o.item], o.qty)}/${o.qty} · pays §${o.pay}. The core is running. Next service is due in 4.5 billion years.` };
  }
  if (s.built.core) return { title: 'Start the core', detail: 'It went down on the hoist ahead of you and is fitted. The plate says how to start it from cold: strike once.' };
  if (s.flags.core) return { title: 'Build the replacement core', item: 'core', detail: costLine(s, 'core') };
  if (s.built.valve) {
    if (s.maxDepth < WORLD.mantleRow) return { title: 'Take the manway', detail: 'Sixth column, right of the valve, straight down through the supply line. It unlatched when the valve opened.' };
    return { title: 'Keep digging', detail: `Melt runs downhill and sets when it stops. Nickel is for the core. Relays carried: ${s.relayStock}. Placed: ${s.relays.length}.` };
  }
  if (s.flags.valve) return { title: 'Build the valve handwheel', item: 'wheel', detail: costLine(s, 'wheel') };
  if (s.tool >= 3) {
    if (s.maxDepth <= WORLD.deepRow) return { title: 'Cut the service hatch', detail: 'Second column from the left, straight down through the return line.' };
    if (s.flags.hitSill && s.tool < 4) return { title: 'Fit the tungsten tip', item: 'tip', detail: `The olivine sill wants a harder point. ${costLine(s, 'tip')}` };
    return { title: 'Keep digging', detail: `Uncooled rock will cook you. Coolant relays carried: ${s.relayStock}. Placed: ${s.relays.length}.` };
  }
  if (s.built.tap) return { title: 'Requisition the thermal lance', item: 'lance', detail: `Phase Two is funded: under the return line. ${costLine(s, 'lance')}` };
  if (s.flags.anomaly) return { title: 'Build the thermal tap', item: 'tap', detail: costLine(s, 'tap') };
  if (s.flags.drained || (s.maxDepth > WORLD.aquifer[1] + 1)) return { title: 'Keep digging', detail: 'The rock is getting warm. Nobody upstairs expected that.' };
  if (s.built.pump) return { title: 'Pump running', detail: 'The aquifer is draining. Dig through when it is dry.' };
  if (s.flags.hitWater) return { title: 'Build the dewatering pump', item: 'pump', detail: costLine(s, 'pump') };
  if (s.tool >= 2) return { title: 'Keep digging', detail: s.built.lift ? 'Below the shelf: shale, copper, loose boulders.' : `Bucket line: ${costLine(s, 'lift')}` };
  if (s.flags.hitGranite) {
    if (!s.built.furnace) return { title: 'Build Furnace No. 1', item: 'furnace', detail: `Granite needs the drill, the drill needs steel. ${costLine(s, 'furnace')}` };
    return { title: 'Requisition the pneumatic drill', item: 'drill', detail: costLine(s, 'drill') };
  }
  if (s.tool >= 1) {
    if (!s.built.furnace) return { title: 'Build Furnace No. 1', item: 'furnace', detail: `Bring up iron ore and coal. ${costLine(s, 'furnace')}` };
    return { title: 'Keep digging', detail: 'Smelt steel as you go. Something harder is down there.' };
  }
  if (s.flags.hitRock) return { title: 'Requisition a pickaxe', item: 'pickaxe', detail: `The shovel is not rated for rock. Hoist to the surface. ${costLine(s, 'pickaxe')}` };
  if (s.maxDepth < 2) return { title: 'Dig', detail: 'Down. The core is 6,371 km that way.' };
  return { title: 'Keep digging', detail: 'Funding is paid per metre, and per piece of ore brought up.' };
}

// The lamp has found a volatile seam somewhere round here.
function seamInSight(s) {
  if (s.maxDepth <= WORLD.deepRow) return false;
  const from = Math.max(WORLD.deepRow, s.player.y - 7) * WORLD.width, to = (s.player.y + 8) * WORLD.width;
  for (let i = from; i < Math.min(to, s.cells.length); i++) if (s.cells[i] === M.VOLATILE && s.seen[i]) return true;
  return false;
}

// Story beats: each fires once, when its condition first holds. urgent: the player needs it where they are
// standing, so it does not wait its turn (see radio.js).
const BEATS = [
  { id: 'start', when: () => true, from: DIRECTOR,
    text: 'Welcome to Project COLD START. Your assignment is the centre of the Earth. Your equipment is a shovel. Questions go on Form 3.' },
  { id: 'd5', when: (s) => s.maxDepth >= 5, from: DIRECTOR,
    text: 'Five metres. At this rate you arrive in roughly 1,400 years. The Bureau is encouraged.' },
  { id: 'rock', urgent: true, when: (s) => s.flags.hitRock && s.tool === 0, from: DIRECTOR,
    text: 'That is rock. The shovel is rated for soil. Come up: there is a pickaxe in the catalogue and a form to go with it.' },
  { id: 'pick', when: (s) => s.tool >= 1, from: DIRECTOR,
    text: 'Pickaxe issued. If you find iron or coal, bring it up. We are told a furnace can do something with it.' },
  { id: 'furnace', when: (s) => s.built.furnace, from: DIRECTOR,
    text: 'Furnace No. 1 is lit. It will smelt whatever you bring it, unattended. This is the first thing here that works without you.' },
  { id: 'orders', when: (s) => s.stores.steel >= 1 || s.orders > 0, from: DIRECTOR,
    text: 'Steel. The Bureau will buy any it has not thought of a use for: purchase orders are on the sheet. So is the drill, which also wants steel. Your call.' },
  { id: 'run', when: (s) => s.stats.run >= 8, from: DIRECTOR,
    text: 'Payroll has noticed you not stopping. Eight blocks without a break counts as overtime: you work faster and ore pays time and a half. Lean on the shovel and it ends.' },
  { id: 'plunge', when: (s) => s.tool >= 1 && s.stats.hoists >= 1 && s.maxDepth >= 16, from: DIRECTOR,
    text: 'A note from Health and Safety. Staff who drop down a hole holding the pick downward have been going straight through the floor. This is a complaint. It is not a suggestion.' },
  { id: 'vein', when: (s) => s.stats.veins >= 1, from: DIRECTOR,
    text: 'Assay pays a bonus when a vein is taken out whole. They like the paperwork to match. Leave a piece behind and it is just ore.' },
  { id: 'd30', when: (s) => s.maxDepth >= 30, from: DIRECTOR,
    text: 'Thirty metres. Accounts would like it noted that you are now the deepest item on the balance sheet.' },
  { id: 'granite', urgent: true, when: (s) => s.flags.hitGranite && s.tool < 2, from: DIRECTOR,
    text: 'Granite, the full width of the lease. Geology calls it a shelf. Procurement calls it a reason to build the drill. Six steel.' },
  { id: 'drill', when: (s) => s.tool >= 2, from: DIRECTOR,
    text: 'Model 7 issued. Hold it against the rock and do not let go. That is the entire manual.' },
  { id: 'd60', when: (s) => s.maxDepth >= 60, from: DIRECTOR,
    text: 'Sixty metres. Mind the loose boulders. They fall when you take away what they are sitting on, which is how falling works.' },
  { id: 'water', urgent: true, when: (s) => s.flags.hitWater && !s.built.pump, from: DIRECTOR,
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
  { id: 'through', urgent: true, when: (s) => s.maxDepth > WORLD.deepRow, from: DIRECTOR,
    text: 'You are under the return line. Nobody has a map for this. The rock is hot enough to end your shift: stay near the line, or leave coolant relays behind you as you go.' },
  { id: 'relay', when: (s) => s.relays.length >= 1, from: DIRECTOR,
    text: 'Relay running. That is eight metres either side of it you can work in. Procurement notes they are made of copper and you are standing in some.' },
  { id: 'tungsten', when: (s) => s.stores.tungsten + s.stores.tungstenBar > 0, from: DIRECTOR,
    text: 'Tungsten. The furnace will take it. Metallurgy would like some for a tip on that lance, and a suit so you stop coming back medium rare.' },
  { id: 'seam', urgent: true, when: seamInSight, from: DIRECTOR,
    text: 'The bright seams are volatile. Break one and it goes off a second later, three metres square. Take them from the side, with somewhere to step back to. Never from above.' },
  { id: 'sill', urgent: true, when: (s) => s.flags.hitSill && s.tool < 4, from: DIRECTOR,
    text: 'Olivine, wall to wall. The lance is warming it up nicely and nothing else. It wants a tungsten tip: eight bars.' },
  { id: 'tip', when: (s) => s.tool >= 4, from: DIRECTOR,
    text: 'Tungsten tip fitted. Below the sill the model has no opinion at all. You are the model now.' },
  { id: 'knock2', when: (s) => s.maxDepth >= 206, from: DIRECTOR,
    text: 'That knocking again. Slower than the return line, and heavier. Like something trying a door.' },
  { id: 'valve', urgent: true, when: (s) => s.flags.valve, from: DIRECTOR,
    text: 'Read me the tag. ...Say the last line again.' },
  { id: 'wheel', when: (s) => s.built.valve, from: BROADCAST,
    text: 'Every thermometer on Earth has just ticked up at once. Meteorologists are calling it "a Tuesday". The Bureau is calling it Phase Two.' },
  { id: 'thaw', when: (s) => s.valveClock != null && s.clock - s.valveClock > 75, from: BROADCAST,
    text: 'The harbour ice is breaking up. The ferry has sounded its horn, and nobody will admit to telling it to.' },
  // Phase Three
  { id: 'manway', when: (s) => s.built.valve, from: DIRECTOR,
    text: 'Valve open, and something beside it has unlatched: a manway, straight down through the supply line. Phase Three is funded. Phase Three is the core.' },
  { id: 'mantle', urgent: true, when: (s) => s.maxDepth > WORLD.mantleRow, from: DIRECTOR,
    text: 'You are in the mantle. Parts of it are liquid. Melt goes wherever you make room for it, and sets when it stops. Do not make room for it where you are standing.' },
  { id: 'nickel', when: (s) => s.stores.nickel + s.stores.nickelBar > 0, from: DIRECTOR,
    text: 'Nickel. The furnace will take it. Keep every bar: the old core was iron and nickel, and the Bureau has a feeling about what comes next.' },
  { id: 'melt', urgent: true, when: (s) => s.stats.melts >= 1, from: DIRECTOR,
    text: 'For the file: it was the mantle, it was liquid, and it was above you. Dig beside melt, never under it, and leave a wall between it and yourself.' },
  { id: 'knock3', when: (s) => s.maxDepth >= WORLD.coreRow - 22 && !s.flags.started, from: DIRECTOR,
    text: 'Seismology again. Directly under you something very large is turning over and not catching. Like a car on a cold morning.' },
  { id: 'core', urgent: true, when: (s) => s.flags.core, from: DIRECTOR,
    text: 'That is it. That is the core. ...It is a good deal closer than the brochure said. Read me the plate.' },
  { id: 'coreBuilt', when: (s) => s.built.core, from: DIRECTOR,
    text: 'One core, iron and nickel, built to the plate, gone down on the hoist. Nobody here has ever started a planet. The instructions are two words long. Go and follow them.' },
  { id: 'started', when: (s) => s.flags.started, from: BROADCAST,
    text: 'Every thermometer on Earth is rising, and this time it is not stopping at chilly. The Bureau has issued a statement. The statement is one exclamation mark.' },
  { id: 'timesheet', when: (s) => s.startClock != null && s.clock - s.startClock > 45, from: DIRECTOR,
    text: 'One more thing. Somebody clocked out on the site timesheet a minute ago. It was not you. Accounts has decided not to look into it.' },
  { id: 'spring', when: (s) => s.startClock != null && s.clock - s.startClock > 150, from: BROADCAST,
    text: 'The harbour is open water. Skating is cancelled. Morale, against all modelling, has improved.' },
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
    fired.push({ ...entry, id: beat.id, urgent: !!beat.urgent });      // the log is saved; these two are only for the telling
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

// Commendations earned at the same moment arrive in one envelope.
export function recordCommendations(state, earned) {
  const names = earned.map((c) => c.name);
  const entry = earned.length === 1
    ? { from: `Commendation: ${names[0]}`, text: `The citation reads: “${earned[0].text}” Entered on your service record.` }
    : { from: `${earned.length} commendations`, text: `${names.slice(0, -1).join(', ')} and ${names.at(-1)}. The citations are on your service record, at the camp.` };
  Object.assign(entry, { at: state.clock, kind: 'find' });
  state.log.push(entry);
  return entry;
}

// What to say when the tool bounces.
export function refusal(mat, need, state, row = 0) {
  if (mat === M.MELT) return 'Melt. It cannot be dug. Go round, never under.';
  if (mat === M.MANWAY) return 'Manway, interlocked. It opens when the valve does.';
  if (row >= WORLD.coreRow) return state.flags.started ? 'Running. Leave it alone.' : 'The old core. Spent. It wants replacing.';
  if (need >= 99) return 'That is not rock.';
  const tool = TOOLS[need];
  return `${TOOLS[state.tool].name} will not dig this. Needs: ${tool.name.toLowerCase()}.`;
}
