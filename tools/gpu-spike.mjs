import { chromium } from 'playwright';
import { serve } from './serve.mjs';
const server = await serve(0); const base = `http://127.0.0.1:${server.address().port}/`;
for (const headless of [true]) for (const exe of [chromium.executablePath()]) {
  console.log('exe', exe);
  const b = await chromium.launch({ headless, args: ['--no-sandbox', '--use-gl=angle', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  const t0 = Date.now();
  await p.goto(base);
  await p.waitForSelector('#title[data-ready]', { timeout: 60000 });
  console.log('title ms', Date.now() - t0);
  const info = await p.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2'); const d = gl.getExtension('WEBGL_debug_renderer_info'); return { renderer: d && gl.getParameter(d.UNMASKED_RENDERER_WEBGL), vendor: d && gl.getParameter(d.UNMASKED_VENDOR_WEBGL), parallel: !!gl.getExtension('KHR_parallel_shader_compile') }; });
  console.log(JSON.stringify(info));
  await p.click('#btn-start');
  await p.keyboard.down('ArrowDown');
  const fps = await p.evaluate(() => new Promise((ok) => { const ts = []; const f = (t) => { ts.push(t); if (ts.length < 240 && t - ts[0] < 6000) requestAnimationFrame(f); else { const d = ts.slice(1).map((x, i) => x - ts[i]).sort((a, b) => a - b); ok({ frames: ts.length, fps: 1000 * (ts.length - 1) / (ts[ts.length - 1] - ts[0]), p95: d[Math.floor(d.length * 0.95)] }); } }; requestAnimationFrame(f); }));
  console.log(JSON.stringify(fps));
  await b.close();
}
server.close();
