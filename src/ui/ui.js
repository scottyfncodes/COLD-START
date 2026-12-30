// The Bureau's paperwork: title, HUD, radio, the requisitions sheet, incident and survey reports.
// Reads the simulation, never writes it; every change goes through the actions it is handed.
// Anything that came out of a save (log text) is written with textContent, never as markup.

import { layerAt } from '../game/materials.js';
import { packCount, packCap, smeltTime, ITEMS, SMELTS } from '../game/state.js';
import { globalTemp, stageName, formatTemp, trend } from '../game/climate.js';
import { cooled } from '../game/deep.js';
import { visibleItems, canBuy, missing, RESOURCE_NAMES } from '../game/economy.js';
import { objective, refusal } from '../game/story.js';
import { createRadio } from '../game/radio.js';
import { WORLD, START, FLOW } from '../game/config.js';
import { TERMS } from '../game/lots.js';
import { drawCore } from './coresample.js';
import { currentOrder, canFill } from '../game/orders.js';
import { COMMENDATIONS, earnedCount, grade, allowance } from '../game/career.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};
const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };
const show = (node, on) => { if (node.hidden === on) node.hidden = !on; };
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

const INCIDENTS = {
  boulder: 'Employee located under boulder',
  charge: 'Employee stood next to own charge',
  seam: 'Employee stood next to volatile seam',
  heat: 'Employee served medium rare',
  melt: 'Employee stood where the mantle was going',
};
// The reports: what each reveal found, in the Bureau's words.
const REPORTS = {
  line: {
    eyebrow: 'Survey report · Phase One', title: 'The Earth has a nameplate.',
    memo: 'At 120 m the lease lands on plating that is not rock, is warm, and is wider than anything the Bureau has a form for. The planet appears to be equipment. The equipment appears to be overdue for service.',
    next: 'Phase Two is the crust under it, and is pending funding. In the meantime: there is heat in that pipe, and a camp upstairs that could use it.',
  },
  valve: {
    eyebrow: 'Survey report · Phase Two', title: 'The Earth was switched off.',
    memo: 'At 230 m: a supply line, an isolation valve, and a lock-out tag. Somebody shut the heating off to replace the core, ticked the first box on the job sheet, and has not been back. The handwheel is missing.',
    next: 'The Bureau can make a handwheel. Opening the valve restores supply from whatever is left of the old core, and releases the manway beside it. Phase Three is under that.',
  },
  core: {
    eyebrow: 'Survey report · Phase Three', title: 'The Earth takes one core.',
    memo: 'At 298 m: the core, in its housing, spent. The figure of 6,371 km was taken from the brochure. The plate gives the type, iron and nickel, one off, and a starting procedure two words long.',
    next: 'The Bureau has never made a core. The drawing is on the back of the plate, the furnace is lit, and the mantle is full of nickel. Form 1-A is in the catalogue.',
  },
  start: {
    eyebrow: 'Completion report · Project COLD START', title: 'The Earth is running.',
    memo: 'One core, fitted and started from cold by one employee with a thermal lance. Supply is restored. All three lines of the job sheet are now ticked. The Bureau ticked one of them.',
    next: 'Your lease runs on: the Bureau still buys steel, and the service record still has room. The next service is due in 4.5 billion years. A reminder has been put in the diary.',
    close: 'Carry on',
  },
};
const VERB = { tool: 'Requisition', gear: 'Requisition', machine: 'Build', consumable: 'Buy' };

export function createUi({ sim, view, settings, career, actions }) {
  const { state, rt } = sim;
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const dom = {};
  for (const id of ['loading', 'loading-bar', 'error', 'error-title', 'error-text', 'error-retry', 'title', 'title-temp',
    'btn-start', 'btn-new', 'hud', 'depth-value', 'layer-name', 'funding-value', 'pack', 'temp-value', 'temp-stage',
    'objective', 'objective-title', 'objective-detail', 'radio', 'radio-from', 'radio-text', 'hint', 'btn-menu',
    'btn-charge', 'charge-count', 'btn-relay', 'relay-count', 'heat', 'heat-fill', 'heat-label', 'scorch', 'whiteout', 'title-status', 'title-mean', 'title-arrow', 'title-core', 'report-eyebrow', 'report-title', 'report-memo', 'report-next', 'btn-hoist', 'hoist-label', 'camp', 'tab-catalogue', 'tab-log', 'tab-record', 'stores',
    'catalogue', 'log', 'record', 'title-record', 'btn-descend', 'incident', 'incident-cause', 'incident-lost', 'report', 'report-stats',
    'btn-report-close', 'menu', 'btn-sound', 'btn-music', 'btn-quit', 'btn-resume', 'btn-export', 'btn-import', 'import-file', 'rail-core', 'rail-mark', 'run', 'run-count', 'run-word', 'run-left', 'floats', 'lots', 'lots-list', 'lots-note', 'btn-lots-back']) dom[id] = $(id);
  const hoistGlyph = dom['btn-hoist'].querySelector('.glyph');
  const actionsBox = dom['btn-hoist'].parentElement;

  let shownFunding = state.funding, packSig = '', objSig = '', campSig = '', storesSig = '', logSig = '', recordSig = '';
  let tab = 'catalogue', menuOpen = false, introHint = false, objOpen = 0, railSig = '';
  const radio = createRadio();
  let onAir = null;
  let hintT = 0, warnT = 0, titleT = 0, deepHint = false;

  // ---- hints and radio ----
  function hint(text, seconds = 2.6) {
    setText(dom.hint, text);
    hintT = seconds;
  }
  const say = (entry) => radio.say(entry);
  function putOnAir(e) {
    if (e === onAir) return;
    onAir = e;
    show(dom.radio, false);
    if (!e) return;
    setText(dom['radio-from'], e.from); setText(dom['radio-text'], e.text);
    dom.radio.classList.toggle('find', e.kind === 'find');
    void dom.radio.offsetWidth; show(dom.radio, true);      // replay the slide
    actions.sound('radio');
    if (e.id === 'thaw') actions.sound('horn');             // it says so itself
  }
  dom.radio.addEventListener('click', () => radio.skip());

  // ---- pack pips ----
  function renderPack() {
    const cap = packCap(state), n = packCount(state);
    const sig = state.built.lift ? 'lift' : `${cap}:${ITEMS.map((k) => state.pack[k]).join(':')}`;
    if (sig === packSig) return;
    packSig = sig;
    dom.pack.textContent = '';
    if (state.built.lift) { dom.pack.append(el('span', 'word', 'Bucket line')); dom.pack.classList.remove('full'); dom.pack.setAttribute('aria-label', 'Bucket line'); return; }
    const kinds = ITEMS.flatMap((k) => Array(state.pack[k]).fill(k));
    if (cap <= 10) for (let i = 0; i < cap; i++) dom.pack.append(el('i', kinds[i] || ''));
    dom.pack.append(el('span', 'word', n >= cap ? 'Full' : cap <= 10 ? '' : `Pack ${n}/${cap}`));
    dom.pack.classList.toggle('full', n >= cap);
    dom.pack.setAttribute('aria-label', `Pack ${n} of ${cap}`);
  }

  // ---- camp ----
  function costChip(key, need, lack) {
    const have = need - (lack[key] || 0);
    const text = key === 'funding' ? `§${need}` : `${RESOURCE_NAMES[key]} ${have}/${need}`;
    return el('span', lack[key] ? 'cost short' : 'cost', text);
  }
  function furnaceLine() {
    const f = state.furnace;
    if (f.job) return [`${Math.round((f.t / smeltTime(state)) * 100)}%`, `Smelting ${RESOURCE_NAMES[SMELTS[f.job]].toLowerCase()}`, true];
    if (Object.keys(SMELTS).every((k) => state.stores[k] === 0)) return ['Idle', 'Furnace: no ore', false];
    return ['Cold', 'Furnace: no coal', false];
  }
  function renderStores() {
    const s = state.stores;
    const rows = [[s.coal, 'Coal'], [s.iron, 'Iron ore'], [s.copper, 'Copper ore']];
    const deep = state.tool >= 3;
    const mantle = state.built.valve;
    if (deep) rows.push([s.tungsten, 'Tungsten ore']);
    if (mantle) rows.push([s.nickel, 'Nickel ore']);
    if (state.built.furnace) {
      // what things are priced in, beside the money; then the furnace, and what it has left to work through
      const bars = [[s.steel, 'Steel'], [s.copperBar, 'Copper']];
      if (deep) bars.push([s.tungstenBar, 'Tungsten']);
      if (mantle) bars.push([s.nickelBar, 'Nickel']);
      rows.unshift(...bars, furnaceLine());
    }
    rows.unshift([`§${state.funding}`, 'Funding']);
    if (state.charges) rows.push([state.charges, 'Charges']);
    if (deep) rows.push([state.relayStock, 'Relays']);
    const sig = JSON.stringify(rows);
    if (sig === storesSig) return;
    storesSig = sig;
    dom.stores.textContent = '';
    for (const [value, label, working] of rows) {
      const box = el('div', working ? 'store working' : 'store');
      box.append(el('b', null, String(value)), el('span', null, label));
      dom.stores.append(box);
    }
  }
  // The open purchase order: the one card that pays instead of costing.
  const orderSig = () => { const o = currentOrder(state); return o ? `#${o.n}:${state.stores[o.item]}` : ''; };
  function orderCard(next) {
    const o = currentOrder(state);
    if (!o) return null;
    // selling what the dig is waiting for is allowed, but not by accident
    const short = next ? Math.max(0, (next.cost[o.item] || 0) - (state.stores[o.item] - o.qty)) : 0;
    const ok = canFill(state), clash = ok && short > 0, have = Math.min(state.stores[o.item], o.qty);
    const card = el('article', ok && !clash ? 'item order ready' : 'item order');
    const head = el('div');
    head.append(el('p', 'form', `PURCHASE ORDER No. ${o.n}`), el('h3', null, `${o.qty} ${o.name}`));
    const btn = el('button', ok && !clash ? 'btn primary' : 'btn', 'Deliver');
    btn.type = 'button'; btn.disabled = !ok;
    btn.addEventListener('click', () => actions.fillOrder());
    const costs = el('div', 'costs');
    costs.append(el('span', ok ? 'cost' : 'cost short', `${o.name} ${have}/${o.qty}`), el('span', 'cost', `Pays §${o.pay}`));
    card.append(head, btn, el('p', 'effect', clash ? `Delivering this leaves the ${next.name.toLowerCase()} ${short} ${o.name.toLowerCase()} short.` : 'The Bureau buys from stores. The next order is larger and pays more.'), costs);
    return card;
  }
  function renderRecord() {
    const sig = `${earnedCount(career)}:${career.leases}:${career.best}`;
    if (sig === recordSig) return;
    recordSig = sig;
    dom.record.textContent = '';
    const head = el('article', 'service');
    head.append(el('p', 'label', 'Service record · kept between leases'), el('h3', null, grade(career)),
      el('p', 'memo', `Leases completed ${career.leases} · Fastest tap ${career.best == null ? 'none on file' : clock(career.best)} · Field allowance on the next lease §${allowance(career)}`));
    dom.record.append(head);
    for (const c of COMMENDATIONS) {
      const got = !!career.earned[c.id];
      const row = el('article', got ? 'citation earned' : 'citation');
      row.append(el('h3', null, c.name), el('span', 'stamp', got ? 'Awarded' : 'Open'), el('p', null, c.text));
      dom.record.append(row);
    }
  }
  function renderCatalogue() {
    const items = visibleItems(state), wanted = objective(state).item;
    const sig = items.map((it) => `${it.id}${it.owned(state) ? 'o' : ''}${canBuy(state, it) ? 'y' : ''}${JSON.stringify(missing(state, it))}`).join('|') + state.charges + state.relayStock + orderSig() + wanted;
    if (sig === campSig) return;
    campSig = sig;
    dom.catalogue.textContent = '';
    // The sheet opens on what the dig is waiting for, then on what pays, then equipment newest first and supplies.
    const next = items.find((it) => it.id === wanted && !it.owned(state)), order = orderCard(next);
    const unowned = items.filter((it) => !it.owned(state)), owned = items.filter((it) => it.owned(state));
    const open = [...unowned.filter((it) => it.kind !== 'consumable').reverse(), ...unowned.filter((it) => it.kind === 'consumable')];
    if (next) itemCard(next);
    if (order) dom.catalogue.append(order);
    open.filter((it) => it !== next).forEach(itemCard);
    function itemCard(it) {
      const ok = canBuy(state, it), lack = missing(state, it);
      const card = el('article', ok ? 'item ready' : 'item');
      card.dataset.item = it.id;
      const head = el('div');
      head.append(el('p', 'form', it === next ? `FORM ${it.form} · Needed next` : `FORM ${it.form}`), el('h3', null, it.name));
      const btn = el('button', ok ? 'btn primary' : 'btn', VERB[it.kind]);
      btn.type = 'button'; btn.disabled = !ok;
      if (it.available && !it.available(state)) btn.textContent = 'Full';
      btn.addEventListener('click', () => actions.buy(it.id));
      const costs = el('div', 'costs');
      for (const [key, need] of Object.entries(it.cost)) costs.append(costChip(key, need, lack));
      card.append(head, btn, el('p', 'effect', it.effect), el('p', 'desc', it.desc), costs);
      dom.catalogue.append(card);
    }
    for (const it of owned) {
      const card = el('article', 'item owned');
      card.append(el('h3', null, it.name), el('span', 'stamp', it.kind === 'machine' ? 'Built' : 'Issued'));
      dom.catalogue.append(card);
    }
  }
  function renderLog() {
    const sig = `${state.log.length}:${state.log.at(-1)?.at}`;
    if (sig === logSig) return;
    logSig = sig;
    dom.log.textContent = '';
    if (!state.log.length) { dom.log.append(el('p', 'empty memo', 'Nothing on file.')); return; }
    for (let i = state.log.length - 1; i >= 0; i--) {
      const e = state.log[i];
      const row = el('div', e.kind === 'find' ? 'entry find' : 'entry');
      row.append(el('span', 'label', `${e.from} · ${clock(e.at)}`), el('p', 'memo', e.text));
      dom.log.append(row);
    }
  }
  function setTab(next) {
    tab = next;
    dom['tab-catalogue'].setAttribute('aria-selected', String(tab === 'catalogue'));
    dom['tab-log'].setAttribute('aria-selected', String(tab === 'log'));
    dom['tab-record'].setAttribute('aria-selected', String(tab === 'record'));
    show(dom.catalogue, tab === 'catalogue'); show(dom.log, tab === 'log'); show(dom.record, tab === 'record');
  }
  dom['tab-record'].addEventListener('click', () => { actions.sound('ui'); setTab('record'); });
  dom['tab-catalogue'].addEventListener('click', () => { actions.sound('ui'); setTab('catalogue'); });
  dom['tab-log'].addEventListener('click', () => { actions.sound('ui'); radio.missed = 0; setTab('log'); });
  dom['btn-descend'].addEventListener('click', () => actions.descend());

  // ---- report ----
  function renderReport() {
    const text = REPORTS[rt.revealKey] || REPORTS.line;
    for (const key of ['eyebrow', 'title', 'memo', 'next']) setText(dom[`report-${key}`], text[key]);
    setText(dom['btn-report-close'], text.close || 'Return to the dig');
    const done = rt.revealKey === 'start';
    const rows = [['Depth', `${state.maxDepth} m`], ['Time on site', clock(state.clock)], ['Best run', state.stats.run],
      ['Veins cleared', state.stats.veins], ['Incidents', state.stats.incidents], ['Global mean', formatTemp(globalTemp(state))]];
    dom['report-stats'].textContent = '';
    for (const [k, v] of rows) {
      const d = el('div'); d.append(el('dt', null, k), el('dd', k !== 'Global mean' ? null : done ? 'ok' : 'cold', String(v)));
      dom['report-stats'].append(d);
    }
  }
  dom['btn-report-close'].addEventListener('click', () => actions.closeReport());

  // ---- menu ----
  function syncMenu() {
    for (const [id, key] of [['btn-sound', 'sound'], ['btn-music', 'music']]) {
      dom[id].setAttribute('aria-pressed', String(settings[key]));
      dom[id].querySelector('b').textContent = settings[key] ? 'On' : 'Off';
    }
  }
  function openMenu(on) {
    if (rt.mode === 'title' && on) return;
    menuOpen = on; show(dom.menu, on); actions.pause(on);
    // what is in the air stays in the air
    for (const n of document.querySelectorAll('.fly, #floats span')) for (const m of n.getAnimations()) { if (on) m.pause(); else m.play(); }
    if (on) { syncMenu(); dom['btn-resume'].focus({ preventScroll: true }); }
  }
  dom['btn-menu'].addEventListener('click', () => { actions.sound('ui'); openMenu(true); });
  dom['btn-resume'].addEventListener('click', () => { actions.sound('ui'); openMenu(false); });
  dom['btn-sound'].addEventListener('click', () => { actions.setSetting('sound', !settings.sound); syncMenu(); actions.sound('ui'); });
  dom['btn-music'].addEventListener('click', () => { actions.setSetting('music', !settings.music); syncMenu(); actions.sound('ui'); });
  dom['btn-quit'].addEventListener('click', () => { openMenu(false); actions.quit(); });
  dom['btn-export'].addEventListener('click', () => { actions.sound('ui'); actions.exportSave(); });
  dom['btn-import'].addEventListener('click', () => dom['import-file'].click());
  dom['import-file'].addEventListener('change', async () => {
    const file = dom['import-file'].files[0];
    dom['import-file'].value = '';
    if (!file) return;
    const ok = file.size <= 2_000_000 && actions.importSave(await file.text());
    openMenu(false);
    hint(ok ? 'Dig imported.' : 'That file is not a COLD START dig.', 4);
  });
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Escape') return;
    if (!dom.lots.hidden) { closeLots(); return; }
    if (rt.mode === 'camp' && !menuOpen) actions.descend(); else openMenu(!menuOpen);
  });

  // ---- title ----
  dom['btn-start'].addEventListener('click', () => actions.start());
  // the next lease: three real holes, drawn as the cores somebody has already pulled out of them
  dom['btn-new'].addEventListener('click', () => {
    actions.sound('ui');
    setText(dom['lots-note'], state.built.tap ? 'Signing for one hands back the lease you have.' : `Signing for one abandons the lease you have, and ${state.maxDepth} m of work.`);
    dom['lots-list'].textContent = '';
    for (const lot of actions.offers()) {
      const t = TERMS[lot.terms], card = el('button', 'lot'), core = document.createElement('canvas'), words = el('span');
      card.type = 'button'; card.dataset.terms = lot.terms;
      drawCore(core, lot.cells, WORLD.granite[0]);              // as far as the drill bit lasted
      words.append(el('span', 'form', `LOT ${lot.no}`), el('strong', null, t.name), el('em', null, t.pitch), el('span', 'good', `+ ${t.bonus}`), el('span', 'bad', `− ${t.catch}`));
      card.append(core, words);
      card.addEventListener('click', () => { show(dom.lots, false); actions.newDig(lot); });
      dom['lots-list'].append(card);
    }
    show(dom.lots, true);
    dom['lots-list'].firstChild.focus({ preventScroll: true });
  });
  const closeLots = () => { show(dom.lots, false); dom['btn-new'].focus({ preventScroll: true }); };
  dom['btn-lots-back'].addEventListener('click', () => { actions.sound('ui'); closeLots(); });
  dom.objective.addEventListener('click', () => { objOpen = objOpen > 0 ? 0 : 7; });
  dom['btn-hoist'].addEventListener('click', () => actions.hoist());
  dom['btn-charge'].addEventListener('click', () => actions.charge());
  dom['btn-relay'].addEventListener('click', () => actions.relay());

  // an ore chip flies from the rock face to the pack readout
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  function fly(item, x, y) {
    if (document.querySelectorAll('.fly').length > 8) return;
    const from = view.project(x, y), to = dom.pack.getBoundingClientRect();
    const chip = el('i', `fly ${item}`);
    document.body.append(chip);
    chip.animate([{ transform: `translate(${from.x - 6}px, ${from.y - 6}px)`, opacity: 1 }, { transform: `translate(${to.left + 8}px, ${to.top + 2}px) scale(0.6)`, opacity: 0.4 }],
      { duration: still.matches ? 1 : 430, easing: 'cubic-bezier(0.5, 0, 0.3, 1)' }).onfinish = () => chip.remove();
  }

  // a word that rises out of the rock where the thing happened
  function float(x, y, text, small = null) {
    while (dom.floats.childElementCount > 5) dom.floats.firstChild.remove();
    const p = el('p', small ? 'big' : null), s = el('span', null, text), at = view.project(x, y);
    if (small) s.append(el('small', null, small));
    p.append(s); dom.floats.append(p);
    const w = p.offsetWidth;
    p.style.transform = `translate(${Math.max(8, Math.min(window.innerWidth - w - 8, at.x - w / 2))}px, ${Math.max(204, at.y - 34)}px)`;
    s.addEventListener('animationend', () => p.remove());
  }

  return {
    say, hint,
    loading(p) { dom['loading-bar'].style.width = `${Math.round(p * 100)}%`; },
    error(title, text) {
      show(dom.loading, false); show(dom.title, false); show(dom.hud, false);
      setText(dom['error-title'], title); setText(dom['error-text'], text); show(dom.error, true);
      dom['error-retry'].addEventListener('click', () => location.reload(), { once: true });
      dom['error-retry'].focus({ preventScroll: true });
    },
    // Back to (or first arrival at) the title screen.
    title(hasSave) {
      show(dom.loading, false);
      setText(dom['btn-start'], hasSave ? `Resume dig · ${state.maxDepth} m` : 'Begin dig');
      setText(dom['btn-new'], state.built.tap ? 'Sign a new lease' : 'Abandon this dig and start a new one');
      // the file on the planet: what it says depends on how far this lease has got
      const running = !!state.flags.started;
      setText(dom['title-status'], running ? 'Running' : 'Critical');
      dom['title-status'].className = running ? 'ok' : 'warn';
      dom['title-mean'].className = state.built.valve ? 'ok' : 'cold';
      setText(dom['title-core'], state.flags.core ? `${WORLD.coreRow} m ↓` : '6,371 km ↓');
      show(dom['btn-new'], hasSave);
      const n = earnedCount(career);
      show(dom['title-record'], career.leases > 0);
      if (career.leases > 0) {
        dom['title-record'].textContent = '';
        dom['title-record'].append(el('b', null, grade(career)), ` · ${n} of ${COMMENDATIONS.length} commendations`);
      }
      show(dom.lots, false); radio.clear(); putOnAir(null); show(dom.hint, false);
      show(dom.title, true);
      dom.title.setAttribute('data-ready', '');
      dom['btn-start'].focus({ preventScroll: true });
    },
    reset() {
      shownFunding = state.funding; packSig = objSig = campSig = storesSig = logSig = recordSig = ''; introHint = false;
      radio.clear(); putOnAir(null); hintT = 0; warnT = 0; deepHint = false;
      railSig = ''; dom.floats.textContent = '';
    },
    menuOpen: () => menuOpen,
    closeMenu() { if (menuOpen) openMenu(false); },

    onEvents(events) {
      for (const e of events) {
        switch (e.type) {
          case 'collect': fly(e.item, e.x, e.y); break;
          case 'packFull':
            hint('Pack full. Hoist to unload.', 4);
            dom['btn-hoist'].classList.remove('pulse'); void dom['btn-hoist'].offsetWidth; dom['btn-hoist'].classList.add('pulse');
            break;
          case 'run':
            setText(dom['run-count'], String(e.n));
            dom.run.classList.toggle('overtime', e.overtime); setText(dom['run-word'], e.overtime ? 'Overtime' : 'Run');
            dom.run.classList.remove('bump'); void dom.run.offsetWidth; dom.run.classList.add('bump');
            if (e.began) float(rt.cx, rt.cy + 1.7, 'Overtime', 'Faster, and ore pays half again');
            break;
          case 'overtimePay': float(e.x, e.y, `+§${e.pay}`); break;
          case 'vein': float(e.x, e.y - 0.6, 'Vein cleared', `${e.size} ${RESOURCE_NAMES[e.item].replace(' ore', '').toLowerCase()} · §${e.pay}`); break;
          case 'plunge': if (e.n > 1) float(e.x, e.y - 1.2, `Straight through ×${e.n}`); break;
          case 'packRefuse': hint('Pack full. Hoist to unload.'); break;
          // a pick still swinging does not talk over a warning about what is moving
          case 'clank': if (warnT <= 0) hint(refusal(e.mat, e.need, state, e.y)); break;
          case 'water': hint(state.built.pump ? 'Flooded. The pump is working on it.' : 'Flooded. Needs the dewatering pump.'); break;
          case 'boundary': hint('Edge of the lease. The Bureau rented seven metres.'); break;
          case 'depth': {
            const v = dom['depth-value'].parentElement;
            v.classList.remove('tick'); void v.offsetWidth; v.classList.add('tick');
            break;
          }
          case 'relayPlaced': hint(`Relay running. ${state.relayStock} carried.`, 2.4); break;
          case 'relayNone': hint('No relays carried. They are in the catalogue.', 3); break;
          case 'heatWarn': hint(e.level > 1 ? 'Too hot. Get back to cooled rock, or place a relay.' : 'Uncooled rock. Heat is building.', 3); break;
          case 'seamLit': hint('Volatile seam lit. Stand clear.', 1.6); break;
          case 'meltFlow': if (e.wake) { hint('Melt is moving. Do not be under it.', 2.4); warnT = 2.4; } break;
          case 'closeCall': hint(`Near miss logged. Hazard pay §${e.pay}.`, 3); break;
          case 'unload': hint(`Unloaded ${e.total} to stores. Royalty §${e.royalty}.`, 2.2); break;
          case 'incident':
            setText(dom['incident-cause'], INCIDENTS[e.cause] || 'Incident');
            setText(dom['incident-lost'], e.lost ? `${e.lost} ore` : 'Nothing');
            break;
          case 'camp': setTab('catalogue'); dom.catalogue.scrollTop = 0; break;
          default: break;
        }
      }
    },

    // Once per frame.
    update(dt) {
      const mode = rt.mode;
      const inGame = mode !== 'title';
      show(dom.title, mode === 'title');
      const cinematic = mode === 'reveal';
      show(dom.hud, inGame && !cinematic);
      if (dom.hud.dataset.mode !== mode) dom.hud.dataset.mode = mode;
      const camp = mode === 'camp';
      if (camp !== dom.camp.hasAttribute('data-open')) {
        dom.camp.toggleAttribute('data-open', camp); show(dom.camp, camp);
        if (camp) dom['btn-descend'].focus({ preventScroll: true });
      }
      show(dom.incident, mode === 'incident');
      const report = mode === 'reveal' && rt.revealT >= (rt.revealKey === 'start' ? START.report_s : 8);
      // the cold start: white on the way up from the core, clearing over the camp
      const t = mode === 'reveal' && rt.revealKey === 'start' ? rt.revealT : -1;
      const white = t < 0 ? 0 : t < START.cut_s ? Math.max(0, 1 - (START.cut_s - t) / 1.1) : Math.max(0, 1 - (t - START.cut_s - 0.3) / 2.2);
      show(dom.whiteout, white > 0);
      if (white > 0) dom.whiteout.style.opacity = String(Math.min(1, white));
      if (report !== dom.report.hasAttribute('data-open')) {
        if (report) renderReport();
        dom.report.toggleAttribute('data-open', report); show(dom.report, report);
        if (report) dom['btn-report-close'].focus({ preventScroll: true });
      }

      const temp = globalTemp(state);
      if (mode === 'title') {
        // the reading never holds still, even before anyone picks up the shovel
        titleT += dt;
        const c = temp + trend(state) * (titleT / 60);
        setText(dom['title-temp'], `${c < 0 ? '−' : ''}${Math.abs(c).toFixed(3)}°C`);
        setText(dom['title-arrow'], trend(state) > 0 ? '▲' : trend(state) < 0 ? '▼' : '');
        return;
      }

      // readouts
      const row = Math.round(rt.py);
      setText(dom['depth-value'], String(Math.max(0, row + 1)));
      setText(dom['layer-name'], row < 0 ? 'Surface camp' : layerAt(row).sub);
      if (shownFunding !== state.funding) {
        const d = state.funding - shownFunding;
        shownFunding = Math.abs(d) < 1 ? state.funding : shownFunding + d * Math.min(1, dt * 10);
        if (Math.abs(state.funding - shownFunding) < 1) shownFunding = state.funding;
      }
      setText(dom['funding-value'], String(Math.round(shownFunding)));
      renderPack();
      setText(dom['temp-value'], formatTemp(temp));
      setText(dom['temp-stage'], `${stageName(temp)} ${trend(state) === 0 ? '' : state.built.valve ? '▲' : state.built.tap ? '▾' : '▼'}`.trim());
      dom['temp-value'].parentElement.parentElement.classList.toggle('warming', state.built.valve);

      const obj = objective(state);
      const sig = obj.title + obj.detail;
      if (sig !== objSig) {
        const first = objSig === '';
        objSig = sig;
        setText(dom['objective-title'], obj.title); setText(dom['objective-detail'], obj.detail);
        objOpen = 8;
        if (!first) { dom.objective.classList.remove('changed'); void dom.objective.offsetWidth; dom.objective.classList.add('changed'); }
      }

      if (objOpen > 0) objOpen -= dt;
      dom.objective.classList.toggle('open', objOpen > 0 || camp);

      // the core sample fills in as the dig goes down
      const dug = `${state.maxDepth}:${state.stats.blocks}`;
      if (railSig !== dug) { railSig = dug; drawCore(dom['rail-core'], state.cells, WORLD.coreRow, state.maxDepth); }
      dom['rail-mark'].style.top = `${Math.max(0, Math.min(100, ((rt.py + 1) / WORLD.coreRow) * 100)).toFixed(2)}%`;

      // controls
      const playing = mode === 'playing';
      // the run shows from the third block, so that it never flickers on and off
      show(dom.run, rt.run >= 3 && playing);
      if (rt.run >= 3) dom['run-left'].style.transform = `scaleX(${Math.max(0, Math.min(1, rt.runT / FLOW.window_s)).toFixed(3)})`;
      show(actionsBox, playing); show(dom['btn-menu'], !camp && mode !== 'incident');
      if (playing) {
        const top = rt.cy < 0;
        setText(dom['hoist-label'], top ? 'Camp' : 'Hoist'); setText(hoistGlyph, top ? '§' : '▲');
        dom['btn-hoist'].setAttribute('aria-label', top ? 'Open the requisitions catalogue' : 'Hoist to the surface');
        show(dom['btn-charge'], state.charges > 0 && !top);
        setText(dom['charge-count'], String(state.charges));
        const deep = rt.cy >= WORLD.deepRow;
        show(dom['btn-relay'], deep);
        setText(dom['relay-count'], String(state.relayStock));
        dom['btn-relay'].classList.toggle('empty', state.relayStock === 0);
        if (deep && !deepHint && !cooled(state, rt.cy)) { deepHint = true; hint(coarse ? 'Too hot here. Tap Relay to cool the rock around you.' : 'Too hot here. Press R to place a coolant relay.', 6); }
        if (!introHint && state.stats.blocks === 0) {
          introHint = true;
          hint(coarse ? 'Drag anywhere to dig' : 'Arrow keys or WASD to dig', 60);
        } else if (introHint && state.stats.blocks > 0 && hintT > 10) hintT = 0.4;
      }

      // heat: the gauge shows under the line, the edges of the screen redden as the dose builds
      const hot = playing && (rt.cy >= WORLD.deepRow || rt.heat > 0);
      show(dom.heat, hot); show(dom.scorch, hot && rt.heat > 0.02);
      if (hot) {
        const safe = cooled(state, rt.cy);
        dom['heat-fill'].style.width = `${Math.round(rt.heat * 100)}%`;
        dom.heat.setAttribute('aria-valuenow', String(Math.round(rt.heat * 100)));
        if (dom.heat.dataset.level !== String(rt.heatLevel)) dom.heat.dataset.level = String(rt.heatLevel);
        dom.heat.toggleAttribute('data-cool', safe);
        setText(dom['heat-label'], safe ? 'Heat · cooled' : 'Heat · uncooled');
        dom.scorch.style.opacity = String(Math.min(1, rt.heat * rt.heat * 1.2));
      }

      if (camp) { renderStores(); if (tab === 'catalogue') renderCatalogue(); else if (tab === 'log') renderLog(); else renderRecord(); }

      // hint and radio timers
      if (hintT > 0) { hintT -= dt; if (hintT <= 0) hintT = 0; }
      if (warnT > 0) warnT -= dt;
      show(dom.hint, hintT > 0 && playing);
      const place = camp ? 'camp' : playing || mode === 'descending' || mode === 'hoisting' ? 'dig' : null;
      putOnAir(radio.step(dt, place));
      dom['tab-log'].toggleAttribute('data-unread', radio.missed > 0);
      show(dom.objective, dom.radio.hidden);          // one message slot: the radio borrows the objective's place
    },
  };
}
