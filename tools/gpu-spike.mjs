import { chromium } from 'playwright';
import { serve } from './serve.mjs';
const server = await serve(0); const base = `http://127.0.0.1:${server.address().port}/`;
for (const [label, mode, extra, full] of [
  ['headless shell', {}, [], false],
  ['new headless', { channel: 'chromium' }, [], true],
  ['headed', { channel: 'chromium', headless: false }, [], false],
  ['new headless, frame limit off', { channel: 'chromium' }, ['--disable-frame-rate-limit', '--disable-gpu-vsync'], false],
]) {
  const b = await chromium.launch({ ...mode, args: ['--no-sandbox', '--use-gl=angle', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', ...(extra || [])] });
    console.log('=== ' + label, b.version());
  const measure = (page, ms) => page.evaluate((ms) => new Promise((ok) => {
    const ts = []; const f = (t) => { ts.push(t); if (t - ts[0] < ms) requestAnimationFrame(f); else { const d = ts.slice(1).map((x, i) => x - ts[i]).sort((a, b) => a - b); ok({ frames: ts.length, fps: +(1000 * (ts.length - 1) / (ts[ts.length - 1] - ts[0])).toFixed(1), p50: +d[Math.floor(d.length * 0.5)].toFixed(1), p95: +d[Math.floor(d.length * 0.95)].toFixed(1), max: +d[d.length - 1].toFixed(1) }); } };
    requestAnimationFrame(f);
  }), ms);
  // 1. what the runner can do at all
  {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    await p.setContent('<canvas id=c width=1280 height=800></canvas>');
    console.log('blank page', JSON.stringify(await measure(p, 3000)));
    await p.evaluate(() => { const gl = document.getElementById('c').getContext('webgl2'); let i = 0; const f = () => { gl.clearColor((i++ % 60) / 60, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); requestAnimationFrame(f); }; f(); });
    console.log('webgl clear loop', JSON.stringify(await measure(p, 3000)));
  }
  for (const [name, opt] of [['desktop', { viewport: { width: 1280, height: 800 } }]].concat(full ? [['phone', { viewport: { width: 390, height: 664 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true }]] : [])) {
    const p = await (await b.newContext(opt)).newPage();
    await p.addInitScript(() => {
      window.__cb = []; const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (cb) => raf((t) => { const a = performance.now(); cb(t); window.__cb.push(performance.now() - a); });
      new MutationObserver(() => { const t = document.querySelector('#title[data-ready]'); if (t && !window.__titleAt) window.__titleAt = Math.round(performance.now()); }).observe(document, { subtree: true, attributes: true, childList: true });
    });
    await p.goto(base);
    await p.waitForSelector('#title[data-ready]', { timeout: 60000 });
    const boot = await p.evaluate(() => ({ title: window.__titleAt, load: Math.round(performance.getEntriesByType('navigation')[0].loadEventStart), lastAsset: Math.round(Math.max(...performance.getEntriesByType('resource').filter((e) => !/energy/.test(e.name)).map((e) => e.responseEnd))), canvas: [document.getElementById('view').width, document.getElementById('view').height] }));
    console.log(name, 'boot', JSON.stringify(boot));
    console.log(name, 'title idle', JSON.stringify(await measure(p, 3000)));
    await p.click('#btn-start');
    await p.keyboard.down('ArrowDown');
    for (const label of ['0-4s', '4-8s']) {
      await p.evaluate(() => { window.__cb.length = 0; });
      const m = await measure(p, 4000);
      const cb = await p.evaluate(() => { const c = window.__cb.slice().sort((a, b) => a - b); return { n: c.length, p50: +c[Math.floor(c.length / 2)].toFixed(1), p95: +c[Math.floor(c.length * 0.95)].toFixed(1) }; });
      console.log(name, 'dig', label, JSON.stringify(m), 'frame callback ms', JSON.stringify(cb));
    }
    await p.keyboard.up('ArrowDown');
  }
  await b.close();
}
server.close();
