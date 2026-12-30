// Browser smoke test: the real page, in Chromium, at phone and desktop sizes.
//   npm run test:e2e                       against a local server, drawn in software
//   GPU=hardware npm run test:e2e          the same, in a real window on this machine's GPU
//   BASE_URL=https://… npm run test:e2e    against a deployment
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { serve } from '../../tools/serve.mjs';

const PHONE = { width: 390, height: 664 }, DESKTOP = { width: 1280, height: 800 };
const HARDWARE = process.env.GPU === 'hardware';
let server, browser, base;

// A deployment's host can answer an automated client with a challenge page in place of the file it asked for
// (Vercel marks the response x-vercel-mitigated). That is the host refusing the test's network, not the game
// failing. It is counted and named, and the page is asked for again; whatever else goes wrong is still a failure.
const challenged = new WeakMap(), forget = new WeakMap();
let challenges = 0, askedAgain = 0;
const isChallenge = (r) => !!r.headers()['x-vercel-mitigated'];
function noteChallenge(r) {
  if (!isChallenge(r)) return;
  challenges++;
  try { const page = r.frame().page(); challenged.set(page, (challenged.get(page) || 0) + 1); } catch { /* not a page's request */ }
}

before(async () => {
  if (process.env.BASE_URL) base = process.env.BASE_URL.replace(/\/?$/, '/');
  else { server = await serve(0); base = `http://127.0.0.1:${server.address().port}/`; }
  // software WebGL by default, so the test runs the same on a laptop and on a CI runner with no GPU
  browser = await chromium.launch(HARDWARE
    ? { headless: false, args: ['--use-gl=angle', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] }
    : { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (...a) => { const context = await newContext(...a); context.on('response', noteChallenge); return context; };
});
after(async () => {
  if (challenges) console.log(`# the host challenged this client: ${challenges} responses refused, ${askedAgain} page loads asked for again`);
  await browser?.close(); server?.close();
});
// A test that fails part-way must not leave its page rendering under the tests that follow.
const opened = new Set();
afterEach(async () => { for (const c of opened) await c.close().catch(() => {}); opened.clear(); });

async function open(viewport, { touch = false } = {}) {
  const context = await browser.newContext({ viewport, hasTouch: touch });
  opened.add(context);
  const page = await context.newPage();
  const errors = [];
  forget.set(page, () => { errors.length = 0; });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${isChallenge(r) ? 'the host challenged this client (not the game): ' : ''}${r.status()} ${r.url()}`); });
  await page.goto(base);
  return { context, page, errors };
}
const game = (page) => page.evaluate(() => ({ state: window.__game.state, depth: window.__game.depth, dug: window.__game.blocksDug, funding: window.__game.funding }));
// The title is up and the first picture behind it. A load the host challenged is waited out and asked for again.
async function ready(page) {
  for (let attempt = 0, since = Date.now(); ; ) {
    try { return await page.waitForSelector('#title[data-ready]', { timeout: 1000 }); } catch (e) {
      if (!challenged.get(page)) { if (Date.now() - since < 30000) continue; throw e; }
      if (++attempt > 3) throw new Error('the host challenged this client on every attempt (x-vercel-mitigated): the test could not reach the game');
      askedAgain++;
      await page.waitForTimeout(30000);          // the challenge says when to come back: retry-after 30
      challenged.delete(page); forget.get(page)?.();
      await page.reload(); since = Date.now();
    }
  }
}

test('loads to the title with nothing missing, on a phone and on a desktop', async () => {
  for (const viewport of [PHONE, DESKTOP]) {
    const { context, page, errors } = await open(viewport);
    await ready(page);
    assert.equal(await page.isVisible('#btn-start'), true);
    assert.equal(await page.isVisible('#loading'), false);
    const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && [...document.querySelectorAll('#title *')].every((n) => n.getBoundingClientRect().right <= window.innerWidth + 1));
    assert.ok(fits, `title fits ${viewport.width} px`);
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test('keyboard: digging goes down, pays, and survives a reload', async () => {
  const { context, page, errors } = await open(DESKTOP);
  await ready(page);
  await page.click('#btn-start');
  await page.keyboard.down('ArrowDown');
  await page.waitForFunction(() => window.__game.depth >= 3, null, { timeout: 30000 });
  await page.keyboard.up('ArrowDown');
  const before = await game(page);
  assert.equal(before.state, 'playing');
  assert.ok(before.funding >= 30 && before.dug >= 3, JSON.stringify(before));
  assert.equal(await page.textContent('#depth-value'), String(before.depth));

  await page.reload();
  await ready(page);
  assert.match(await page.textContent('#btn-start'), /Resume dig/);
  await page.click('#btn-start');
  const restored = await game(page);
  assert.ok(restored.depth >= before.depth && restored.dug >= before.dug, `restored ${JSON.stringify(restored)} from ${JSON.stringify(before)}`);
  assert.deepEqual(errors, []);
  await context.close();
});

test('phone: one thumb dragged down digs, and the HUD stays on screen', async () => {
  const { context, page, errors } = await open(PHONE, { touch: true });
  await ready(page);
  await page.click('#btn-start');
  await page.mouse.move(195, 420); await page.mouse.down(); await page.mouse.move(195, 480, { steps: 4 });
  await page.waitForFunction(() => window.__game.blocksDug >= 2, null, { timeout: 30000 });
  await page.mouse.up();
  const off = await page.evaluate(() => [...document.querySelectorAll('#hud .plate, #hud .btn')].filter((n) => n.offsetParent).filter((n) => { const r = n.getBoundingClientRect(); return r.left < 0 || r.right > window.innerWidth || r.top < 0 || r.bottom > window.innerHeight; }).map((n) => n.id || n.className));
  assert.deepEqual(off, []);
  for (const id of ['btn-hoist', 'btn-menu']) {
    const box = await page.locator(`#${id}`).boundingBox();
    assert.ok(box.width >= 44 && box.height >= 44, `${id} is a ${box.width}×${box.height} target`);
  }
  assert.deepEqual(errors, []);
  await context.close();
});

test('the camp sells things, and the dig carries on afterwards', async () => {
  const { context, page, errors } = await open(PHONE, { touch: true });
  await ready(page);
  await page.click('#btn-start');
  await page.evaluate(() => window.__game.debug.scene('camp'));
  await page.waitForSelector('#camp[data-open]');
  const before = (await game(page)).funding;
  await page.click('#catalogue .item.ready .btn');
  await page.waitForFunction((f) => window.__game.funding < f, before);
  await page.click('#btn-descend');
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 15000 });
  assert.deepEqual(errors, []);
  await context.close();
});

test('after Phase One the camp fills purchase orders and files a service record', async () => {
  const { context, page, errors } = await open(PHONE, { touch: true });
  await ready(page);
  await page.click('#btn-start');
  await page.evaluate(() => window.__game.debug.scene('works'));
  await page.waitForSelector('#camp[data-open]');
  const before = (await game(page)).funding;
  // the sheet opens on what the dig needs next, and says what an order would cost it
  assert.equal(await page.getAttribute('#catalogue .item:first-child', 'data-item'), 'lance');
  assert.match(await page.textContent('#catalogue .item.order .effect'), /leaves the thermal lance 1 copper short/);
  await page.click('#catalogue .item.order .btn');
  await page.waitForFunction((f) => window.__game.funding > f, before);
  await page.click('#tab-record');
  await page.waitForSelector('#record .citation.earned');
  const record = JSON.parse(await page.evaluate(() => localStorage.getItem('cold-start.career.v1')));
  assert.equal(record.leases, 1);
  assert.equal(record.earned.phase1, true);
  // every control in the sheet is a full-size touch target, and nothing is set smaller than 12 px
  const small = await page.evaluate(() => [...document.querySelectorAll('#camp button')]
    .filter((b) => b.offsetParent && (b.offsetWidth < 44 || b.offsetHeight < 44)).map((b) => b.id || b.textContent));
  assert.deepEqual(small, []);
  const tiny = await page.evaluate(() => [...document.querySelectorAll('#camp *, #hud *')]
    .filter((n) => n.offsetParent && n.childElementCount === 0 && n.textContent.trim() && parseFloat(getComputedStyle(n).fontSize) < 12).map((n) => n.textContent));
  assert.deepEqual(tiny, []);
  assert.deepEqual(errors, []);
  await context.close();
});

test('the anomaly is reached, revealed and reported', async () => {
  const { context, page, errors } = await open(PHONE);
  await ready(page);
  await page.click('#btn-start');
  await page.evaluate(() => window.__game.debug.scene('anomaly'));
  await page.waitForFunction(() => window.__game.anomalyRevealed === true, null, { timeout: 60000 });
  await page.waitForSelector('#report[data-open]', { timeout: 60000 });
  await page.click('#btn-report-close');
  await page.waitForFunction(() => window.__game.state === 'playing');
  assert.deepEqual(errors, []);
  await context.close();
});

test('Phase Two: the lance cuts the hatch, and the deep crust asks for a relay', async () => {
  const { context, page, errors } = await open(PHONE, { touch: true });
  await ready(page);
  await page.click('#btn-start');
  await page.evaluate(() => window.__game.debug.scene('hatch'));
  await page.waitForFunction(() => window.__game.depth > 128, null, { timeout: 90000 });
  await page.evaluate(() => window.__game.debug.scene('deep'));
  // the staged scene carries two relays and stands in uncooled rock; wait for the HUD to show that scene
  await page.waitForFunction(() => document.getElementById('relay-count').textContent === '2' && /uncooled/i.test(document.getElementById('heat-label').textContent));
  assert.equal(await page.isVisible('#heat'), true);
  assert.equal(await page.isVisible('#btn-relay'), true);
  await page.tap('#btn-relay');
  await page.waitForFunction(() => document.getElementById('relay-count').textContent === '1');
  await page.waitForFunction(() => /· cooled/i.test(document.getElementById('heat-label').textContent));
  // the gauge and the relay button are real touch targets and stay on the screen
  for (const id of ['#btn-relay', '#heat']) {
    const box = await page.locator(id).boundingBox();
    assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= PHONE.width && box.y + box.height <= PHONE.height, `${id} is on screen`);
  }
  const relay = await page.locator('#btn-relay').boundingBox();
  assert.ok(relay.width >= 44 && relay.height >= 44);
  assert.deepEqual(errors, []);
  await context.close();
});

test('Phase Two: the valve is found, reported, opened, and the planet starts to warm', async () => {
  const { context, page, errors } = await open(PHONE, { touch: true });
  await ready(page);
  await page.click('#btn-start');
  await page.evaluate(() => window.__game.debug.scene('valve'));
  await page.waitForSelector('#report[data-open]', { timeout: 90000 });
  assert.match(await page.textContent('#report-title'), /switched off/);
  assert.match(await page.textContent('#report-eyebrow'), /Phase Two/);
  await page.click('#btn-report-close');
  await page.waitForFunction(() => window.__game.state === 'playing');
  await page.evaluate(() => window.__game.debug.scene('thaw'));
  await page.waitForSelector('#camp[data-open]');
  await page.click('#catalogue .item[data-item="wheel"] .btn');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('cold-start.career.v1') || '{}').earned?.phase2 === true);
  await page.click('#btn-descend');
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 15000 });
  await page.waitForFunction(() => /▲/.test(document.getElementById('temp-stage').textContent));
  assert.deepEqual(errors, []);
  await context.close();
});

test('Phase Three: the open manway is a way down into the mantle', async () => {
  const { context, page, errors } = await open(PHONE, { touch: true });
  await ready(page);
  await page.click('#btn-start');
  await page.evaluate(() => window.__game.debug.scene('manway'));
  await page.waitForFunction(() => window.__game.depth === 230 && /manway/i.test(document.getElementById('objective-title').textContent));
  // two steps right is the opening; let go over it and the digger comes out on top of the mantle
  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(() => window.__game.x === 5);
  await page.keyboard.up('ArrowRight');
  await page.waitForFunction(() => window.__game.depth === 238 && window.__game.state === 'playing', null, { timeout: 15000 });
  await page.evaluate(() => window.__game.debug.scene('mantle'));
  await page.waitForFunction(() => /Eclogite/.test(document.getElementById('layer-name').textContent) && /Melt runs downhill/.test(document.getElementById('objective-detail').textContent));
  assert.equal(await page.isVisible('#btn-relay'), true);
  assert.deepEqual(errors, []);
  await context.close();
});

test('Phase Three: the core is found, replaced and started cold, and the lease remembers it', async () => {
  const { context, page, errors } = await open(PHONE, { touch: true });
  await ready(page);
  assert.match(await page.textContent('#title-core'), /6,371 km/);
  await page.click('#btn-start');
  await page.evaluate(() => window.__game.debug.scene('core'));
  await page.waitForSelector('#report[data-open]', { timeout: 90000 });
  assert.match(await page.textContent('#report-title'), /takes one core/);
  assert.match(await page.textContent('#report-eyebrow'), /Phase Three/);
  await page.click('#btn-report-close');
  await page.waitForFunction(() => window.__game.state === 'playing');
  // the camp can build one
  await page.evaluate(() => window.__game.debug.scene('foundry'));
  await page.waitForSelector('#camp[data-open]');
  await page.click('#catalogue .item[data-item="core"] .btn');
  await page.waitForFunction(() => /Start the core/.test(document.getElementById('objective-title').textContent));
  // one strike: the ending plays through to the completion report with the screen clear again
  await page.evaluate(() => window.__game.debug.scene('start'));
  await page.waitForSelector('#report[data-open]', { timeout: 120000 });
  assert.match(await page.textContent('#report-title'), /Earth is running/);
  assert.equal(await page.textContent('#btn-report-close'), 'Carry on');
  const plate = await page.locator('#report .report-plate').boundingBox();
  assert.ok(plate.y >= 0 && plate.y + plate.height <= PHONE.height, 'the completion report fits a phone');
  await page.waitForFunction(() => document.getElementById('whiteout').hidden);
  await page.click('#btn-report-close');
  await page.waitForFunction(() => window.__game.state === 'playing');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('cold-start.career.v1') || '{}').earned?.phase3 === true);
  await page.waitForFunction(() => /^Mild$/.test(document.getElementById('temp-stage').textContent), null, { timeout: 30000 });
  // and it is still running after the page is closed and opened again
  await page.reload();
  await ready(page);
  assert.equal(await page.textContent('#title-status'), 'Running');
  assert.match(await page.textContent('#title-core'), /298 m/);
  assert.deepEqual(errors, []);
  await context.close();
});

test('a thumb pushed at melt gets a notice that stays clear of the buttons, and no incident', async () => {
  const { context, page, errors } = await open(PHONE, { touch: true });
  await ready(page);
  await page.click('#btn-start');
  await page.evaluate(() => window.__game.debug.scene('mantle'));
  await page.waitForFunction(() => window.__game.depth === 257);
  // a drag to the right and held: through a metre of rock and into the side of the pocket
  await page.mouse.move(195, 420); await page.mouse.down(); await page.mouse.move(255, 420, { steps: 4 });
  await page.waitForFunction(() => /^Melt\./.test(document.getElementById('hint').textContent) && !document.getElementById('hint').hidden, null, { timeout: 30000 });
  const clear = await page.evaluate(() => {
    const h = document.getElementById('hint').getBoundingClientRect();
    return [...document.querySelectorAll('.actions button:not([hidden]), #btn-menu')].every((b) => { const r = b.getBoundingClientRect(); return h.right <= r.left || h.left >= r.right || h.bottom <= r.top || h.top >= r.bottom; }) && h.left >= 0 && h.right <= window.innerWidth;
  });
  assert.ok(clear, 'the notice is not under the relay or hoist buttons');
  // the thumb stays down while the skin sets, breaks and the melt above comes down: the digger is not under it
  await page.waitForFunction(() => /Melt is moving/.test(document.getElementById('hint').textContent), null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  await page.mouse.up();
  assert.equal((await game(page)).state, 'playing');
  assert.equal(await page.isVisible('#incident'), false);
  assert.deepEqual(errors, []);
  await context.close();
});

test('the cold start survives being closed half way through', async () => {
  const { context, page, errors } = await open(PHONE, { touch: true });
  await ready(page);
  await page.click('#btn-start');
  await page.evaluate(() => window.__game.debug.scene('start'));
  await page.waitForFunction(() => window.__game.state === 'reveal');
  await page.reload();
  await ready(page);
  assert.equal(await page.textContent('#title-status'), 'Running');
  // picking the dig back up goes straight to the report that was owed
  await page.click('#btn-start');
  await page.waitForSelector('#report[data-open]', { timeout: 30000 });
  assert.match(await page.textContent('#report-title'), /Earth is running/);
  await page.click('#btn-report-close');
  await page.waitForFunction(() => window.__game.state === 'playing' && window.__game.depth === 298);
  assert.deepEqual(errors, []);
  await context.close();
});

test('arriving somewhere new does not rebuild every material on screen', async () => {
  const context = await browser.newContext({ viewport: PHONE, hasTouch: true });
  opened.add(context);
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.__links = 0;
    const link = WebGL2RenderingContext.prototype.linkProgram;
    WebGL2RenderingContext.prototype.linkProgram = function (...a) { window.__links++; return link.apply(this, a); };
  });
  await page.goto(base);
  await ready(page);
  await page.click('#btn-start');
  const settle = async () => { await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(ok))))); return page.evaluate(() => window.__links); };
  await page.evaluate(() => window.__game.debug.scene('dig'));
  let links = await settle();
  // each of these puts a different set of lamps in view: the return line, melt, the core, the camp and its furnace.
  // A place may bring a material or two of its own; what it must not do is send everything already drawn back to be rebuilt.
  for (const scene of ['anomaly', 'deep', 'melt', 'core', 'works', 'dig']) {
    await page.evaluate((s) => window.__game.debug.scene(s), scene);
    const now = await settle();
    assert.ok(now - links <= 5, `${scene}: ${now - links} shader programs built on arrival`);
    links = now;
  }
  await context.close();
});

test('the glow is drawn while something underground is alight, and costs nothing anywhere else', async () => {
  const context = await browser.newContext({ viewport: PHONE, hasTouch: true });
  opened.add(context);
  const page = await context.newPage();
  await page.addInitScript(() => {
    // draws that go into a picture of their own rather than to the screen
    window.__aside = 0;
    const P = WebGL2RenderingContext.prototype;
    for (const n of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) { const f = P[n]; P[n] = function (...a) { if (this.getParameter(this.DRAW_FRAMEBUFFER_BINDING)) window.__aside++; return f.apply(this, a); }; }
    // The renderer under test is slow enough for the game to give it a smaller picture, which has no glow.
    // Told that every frame is a sixtieth of a second, it keeps the full one.
    let clock = 0;
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (f) => raf(() => f(clock += 1000 / 60));
    performance.now = () => clock;
  });
  await page.goto(base);
  await ready(page);
  await page.click('#btn-start');
  const aside = async (scene) => {
    await page.evaluate((s) => window.__game.debug.scene(s), scene);
    return page.evaluate(async () => {
      const frames = async (n) => { for (let i = 0; i < n; i++) await new Promise((ok) => requestAnimationFrame(ok)); };
      await frames(60);                            // long enough for sparks thrown in the last place to burn out
      const from = window.__aside; await frames(3); return window.__aside - from;
    });
  };
  assert.equal(await aside('works'), 0, 'nothing is drawn aside at the camp');
  assert.equal(await aside('dig'), 0, 'nor in cold rock near the surface');
  assert.ok(await aside('melt') > 0, 'melt in view glows');
  assert.equal(await aside('dig'), 0, 'and the work stops when it is left behind');
  await context.close();
});

// Where two screenshots differ, for the failure message.
const where = (page, a, b) => page.evaluate(async (shots) => {
  const [p, q] = await Promise.all(shots.map(async (s) => {
    const img = await createImageBitmap(new Blob([Uint8Array.from(atob(s), (c) => c.charCodeAt(0))])), g = new OffscreenCanvas(img.width, img.height).getContext('2d');
    g.drawImage(img, 0, 0); return g.getImageData(0, 0, img.width, img.height);
  }));
  let n = 0, most = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  for (let i = 0; i < p.data.length; i++) {
    const d = Math.abs(p.data[i] - q.data[i]); if (!d) continue;
    const x = (i >> 2) % p.width, y = Math.floor((i >> 2) / p.width);
    n++; most = Math.max(most, d); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return `at ${x0},${y0} to ${x1},${y1}: ${n} values, by up to ${most}`;
}, [a, b].map((s) => s.toString('base64')));

test('pausing straight after a strike holds the whole picture still, and the notice waits', async () => {
  const { context, page, errors } = await open(DESKTOP);
  await ready(page);
  await page.click('#btn-start');
  await page.evaluate(() => window.__game.debug.scene('dig'));
  await page.waitForFunction(() => window.__game.state === 'playing');
  await page.waitForTimeout(600);
  // a strike shakes the camera and raises a notice; the menu opens in the middle of both
  await page.keyboard.down('ArrowDown');
  await page.waitForTimeout(350);
  await page.keyboard.press('Escape');
  await page.keyboard.up('ArrowDown');
  await page.waitForSelector('#menu:not([hidden])');
  await page.waitForTimeout(400);
  const dug = (await game(page)).dug;
  const frames = [];
  for (let i = 0; i < 4; i++) { frames.push(await page.screenshot()); await page.waitForTimeout(300); }
  for (let i = 1; i < frames.length; i++) if (!frames[i].equals(frames[0])) assert.fail(`frame ${i} of the paused game differs from the first ${await where(page, frames[0], frames[i])}`);
  assert.equal((await game(page)).dug, dug);
  await page.keyboard.press('Escape');
  await page.keyboard.down('ArrowDown');
  await page.waitForFunction((n) => window.__game.blocksDug > n, dug);
  await page.keyboard.up('ArrowDown');
  assert.deepEqual(errors, []);
  await context.close();
});

test('a new lease is one of three lots, on terms the dig then keeps', async () => {
  const { context, page, errors } = await open(PHONE, { touch: true });
  await ready(page);
  await page.evaluate(() => window.__game.debug.scene('dig'));
  await page.click('#btn-menu'); await page.click('#btn-quit');
  await page.click('#btn-new');
  assert.equal(await page.locator('#lots .lot').count(), 3);
  assert.ok(await page.evaluate(() => [...document.querySelectorAll('#lots button')].every((b) => { const r = b.getBoundingClientRect(); return r.height >= 44 && r.left >= 0 && r.right <= innerWidth; })));
  // thinking better of it costs nothing
  await page.click('#btn-lots-back');
  assert.equal(await page.isVisible('#lots'), false);
  assert.match(await page.textContent('#btn-start'), /22 m/);
  await page.click('#btn-new');
  const pick = page.locator('#lots .lot').nth(1), terms = await pick.getAttribute('data-terms');
  await pick.click();
  await page.waitForFunction(() => window.__game.state === 'playing' && window.__game.depth === 0, null, { timeout: 10000 });
  await page.click('#btn-menu'); await page.click('#btn-quit');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('cold-start.save.v1')).terms), terms);
  assert.deepEqual(errors, []);
  await context.close();
});

test('everything on the page sits inside the main landmark', async () => {
  const { context, page } = await open(PHONE, { touch: true });
  await ready(page);
  const outside = await page.evaluate(() => [...document.body.children].filter((e) => !['MAIN', 'SCRIPT'].includes(e.tagName)).map((e) => e.outerHTML.slice(0, 60)));
  assert.deepEqual(outside, []);
  assert.equal(await page.getAttribute('#view', 'role'), 'img');
  // and the dig still takes a thumb
  await page.click('#btn-start');
  await page.waitForFunction(() => window.__game.state === 'playing');
  await page.mouse.move(195, 330); await page.mouse.down(); await page.mouse.move(195, 400, { steps: 4 });
  await page.waitForFunction(() => window.__game.blocksDug > 0, null, { timeout: 30000 });
  await page.mouse.up();
  await context.close();
});

test('where shaders build off the main thread, the title waits for the first picture and nothing is built after it', async () => {
  const context = await browser.newContext({ viewport: PHONE, hasTouch: true });
  opened.add(context);
  const page = await context.newPage();
  await page.addInitScript(() => {
    const S = window.__boot = { programs: 0, draws: 0, drawsAtTitle: -1, stoodIn: false };
    const P = WebGL2RenderingContext.prototype;
    // the software renderer under test cannot build shaders in parallel; real browsers can, so stand in for them
    // there, and only there: on a real GPU the browser's own answer is the one used
    const DONE = 0x91B1, ext = P.getExtension, param = P.getProgramParameter;
    P.getExtension = function (name) {
      const real = ext.call(this, name);
      if (name !== 'KHR_parallel_shader_compile' || real) return real;
      S.stoodIn = true; return { COMPLETION_STATUS_KHR: DONE };
    };
    P.getProgramParameter = function (program, name) { return name === DONE && S.stoodIn ? true : param.call(this, program, name); };
    const link = P.linkProgram; P.linkProgram = function (...a) { S.programs++; return link.apply(this, a); };
    for (const n of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) { const f = P[n]; P[n] = function (...a) { S.draws++; return f.apply(this, a); }; }
    new MutationObserver(() => { const t = document.getElementById('title'); if (t && !t.hidden && S.drawsAtTitle < 0) S.drawsAtTitle = S.draws; }).observe(document, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
  });
  await page.goto(base);
  await ready(page);
  const atTitle = await page.evaluate(() => ({ ...window.__boot }));
  assert.ok(atTitle.drawsAtTitle > 0, 'the scene behind the title was drawn before the title was offered');
  if (HARDWARE) assert.equal(atTitle.stoodIn, false, 'on a real GPU the browser itself builds shaders in parallel');
  await page.click('#btn-start');
  await page.keyboard.down('ArrowDown');
  await page.waitForFunction(() => window.__game.blocksDug >= 2, null, { timeout: 30000 });
  await page.keyboard.up('ArrowDown');
  assert.equal(await page.evaluate(() => window.__boot.programs), atTitle.programs, 'beginning the dig builds no shader');
  await context.close();
});

test('what the first screen does not need is fetched after the page has loaded, not before', async () => {
  const context = await browser.newContext({ viewport: PHONE });
  opened.add(context);
  const page = await context.newPage();
  // a picture is the last thing the first screen is waiting for, as it is on a slow connection
  await page.route('**/stone_basecolor.png', async (r) => { await new Promise((ok) => setTimeout(ok, 400)); await r.continue(); });
  await page.goto(base);
  await ready(page);
  // an image still on its way holds the page's load event back, behind the first frame on a slow machine
  const t = await page.evaluate(async () => {
    const find = () => performance.getEntriesByType('resource').find((e) => /energy_flipbook\.png/.test(e.name));
    for (let i = 0; i < 100 && !find(); i++) await new Promise((ok) => setTimeout(ok, 100));
    return { asked: find()?.startTime, loaded: performance.getEntriesByType('navigation')[0].loadEventStart };
  });
  assert.ok(t.loaded > 0 && t.asked >= t.loaded, `discharge asked for at ${t.asked} ms, page loaded at ${t.loaded} ms`);
  await context.close();
});

test('the dig starts, and the return line is revealed, without the discharge effect', { skip: !!process.env.BASE_URL }, async () => {
  const context = await browser.newContext({ viewport: PHONE });
  opened.add(context);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/energy_flipbook.png', (r) => r.abort());
  await page.goto(base);
  await ready(page);
  await page.click('#btn-start');
  await page.evaluate(() => window.__game.debug.scene('anomaly'));
  await page.waitForFunction(() => window.__game.anomalyRevealed === true, null, { timeout: 60000 });
  await page.waitForSelector('#report[data-open]', { timeout: 60000 });
  assert.deepEqual(errors, []);
  await context.close();
});

test('a flick that is over before the next frame still lands a strike, even through a late frame', async () => {
  const context = await browser.newContext({ viewport: PHONE, hasTouch: true });
  opened.add(context);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // the page's frames arrive on a clock the test sets: steady, except where it asks for a late one
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    let real = -1, t = 0;
    window.__frames = [];
    window.requestAnimationFrame = (cb) => raf((now) => {
      if (now !== real) { real = now; t = t ? t + (window.__frames.shift() ?? 1000 / 60) : performance.now(); }
      cb(t);
    });
  });
  await page.goto(base);
  await ready(page);
  await page.click('#btn-start');
  await page.waitForFunction(() => window.__game.state === 'playing');
  const frames = (n) => page.evaluate((n) => new Promise((ok) => {
    const tick = () => (n-- > 0 ? requestAnimationFrame(tick) : ok());
    tick();
  }), n);
  await frames(30);
  // down, across the dead zone and up again inside one task: no frame ever sees the thumb held.
  // The frame that notices it is on time, and the one after comes late, as one does when a phone hitches.
  const flick = () => page.evaluate(() => {
    const c = document.getElementById('view');
    const ev = (type, y) => c.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: 195, clientY: y, bubbles: true, cancelable: true }));
    ev('pointerdown', 330); ev('pointermove', 400); ev('pointerup', 400);
    window.__frames = [1000 / 60, 180];
  });
  // frozen topsoil takes two strikes of the shovel
  for (let i = 0; i < 2; i++) { await flick(); await frames(40); }
  assert.equal((await game(page)).dug, 1, 'two flicks, two strikes, one block');
  // a made-up pointer cannot be captured, which the browser reports; nothing else may go wrong
  assert.deepEqual(errors.filter((e) => !/setPointerCapture/.test(e)), []);
  await context.close();
});

test('a missing asset ends in a readable notice, not a blank screen', { skip: !!process.env.BASE_URL }, async () => {
  const context = await browser.newContext({ viewport: PHONE });
  opened.add(context);
  const page = await context.newPage();
  await page.route('**/stone_basecolor.png', (r) => r.abort());
  await page.goto(base);
  await page.waitForSelector('#error:not([hidden])', { timeout: 30000 });
  assert.match(await page.textContent('#error-title'), /could not start/i);
  assert.equal(await page.isVisible('#error-retry'), true);
  await context.close();
});

test('a script the host refuses ends in a readable notice, not an endless loading bar', { skip: !!process.env.BASE_URL }, async () => {
  const context = await browser.newContext({ viewport: PHONE });
  opened.add(context);
  const page = await context.newPage();
  // what a host's challenge looks like from the page: a web page where a script should be
  await page.route('**/src/game/sim.js', (r) => r.fulfill({ status: 403, contentType: 'text/html', body: '<!doctype html><title>Checking your browser</title>' }));
  await page.goto(base);
  await page.waitForSelector('#error:not([hidden])', { timeout: 30000 });
  assert.equal(await page.isVisible('#loading'), false);
  assert.match(await page.textContent('#error-title'), /could not start/i);
  assert.match(await page.textContent('#error-text'), /did not arrive/i);
  assert.equal(await page.isVisible('#error-retry'), true);
  await context.close();
});

test('on a hardware GPU the dig is drawn by that GPU and holds thirty frames a second', { skip: !HARDWARE }, async (t) => {
  const { context, page, errors } = await open(DESKTOP);
  await ready(page);
  const gpu = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2'), info = gl.getExtension('WEBGL_debug_renderer_info');
    return { renderer: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), parallel: !!gl.getExtension('KHR_parallel_shader_compile') };
  });
  t.diagnostic(`renderer: ${gpu.renderer}; shaders built in parallel: ${gpu.parallel}`);
  assert.doesNotMatch(gpu.renderer, /swiftshader|llvmpipe|software|basic render/i, 'a hardware run must not be drawn in software');
  await page.click('#btn-start');
  await page.keyboard.down('ArrowDown');
  await page.waitForFunction(() => window.__game.blocksDug >= 2, null, { timeout: 30000 });
  const frames = await page.evaluate(() => new Promise((ok) => {
    const at = [];
    const tick = (now) => { at.push(now); if (now - at[0] < 4000) requestAnimationFrame(tick); else ok(at); };
    requestAnimationFrame(tick);
  }));
  await page.keyboard.up('ArrowDown');
  const gaps = frames.slice(1).map((x, i) => x - frames[i]).sort((a, b) => a - b);
  const fps = 1000 * gaps.length / (frames[frames.length - 1] - frames[0]), p95 = gaps[Math.floor(gaps.length * 0.95)];
  t.diagnostic(`digging for four seconds: ${fps.toFixed(1)} frames a second, 95th percentile frame ${p95.toFixed(1)} ms`);
  assert.ok(fps >= 30, `${fps.toFixed(1)} frames a second`);
  assert.ok(p95 <= 60, `95th percentile frame ${p95.toFixed(1)} ms`);
  assert.deepEqual(errors, []);
  await context.close();
});

test('a dig can be exported to a file and imported into a fresh browser', async () => {
  const first = await open(DESKTOP);
  await ready(first.page);
  await first.page.click('#btn-start');
  await first.page.evaluate(() => window.__game.debug.scene('dig'));
  await first.page.click('#btn-menu');
  const [download] = await Promise.all([first.page.waitForEvent('download'), first.page.click('#btn-export')]);
  const saved = await readFile(await download.path());      // the file goes when its context closes
  assert.match(download.suggestedFilename(), /^cold-start-dig-22m\.json$/);
  await first.context.close();

  const second = await open(DESKTOP);
  await ready(second.page);
  await second.page.click('#btn-start');
  await second.page.click('#btn-menu');
  await second.page.setInputFiles('#import-file', { name: 'dig.json', mimeType: 'application/json', buffer: saved });
  await second.page.waitForFunction(() => window.__game.depth === 22 && window.__game.state === 'playing');
  await second.page.click('#btn-menu');
  await second.page.setInputFiles('#import-file', { name: 'junk.json', mimeType: 'application/json', buffer: Buffer.from('{"v":1,"cells":"nope"}') });
  await second.page.waitForFunction(() => /not a COLD START dig/.test(document.getElementById('hint').textContent));
  assert.equal((await game(second.page)).depth, 22, 'a bad file changes nothing');
  assert.deepEqual(second.errors, []);
  await second.context.close();
});
