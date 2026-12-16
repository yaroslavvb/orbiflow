// jitter-120hz-check.mjs — headless 120 Hz smoothness, layout-thrash, and CriOS COOP audit for Orbiflow.
//
// Usage:
//   node tools/jitter-120hz-check.mjs                    # headless 120 Hz suite against built docs/
//   node tools/jitter-120hz-check.mjs --dir <dir>        # test an isolated build directory
//   node tools/jitter-120hz-check.mjs --url <http-url>   # test a live/Tailscale URL

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';

const args = process.argv.slice(2);
const opt = {};
for (let i = 0; i < args.length; i++) {
  if (!args[i].startsWith('--')) continue;
  const k = args[i].slice(2);
  opt[k] = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true;
}

const here = path.dirname(new URL(import.meta.url).pathname);
const docsDir = opt.dir ? path.resolve(opt.dir) : path.resolve(here, '..', 'docs');

const { chromium } = await loadPlaywright();
const chromeBin = resolveChromeBin();

function startStaticServer(dir) {
  const reqUrls = [];
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    if (pathname === '/favicon.ico') { res.writeHead(204).end(); return; }
    reqUrls.push(req.url || '/');
    let file = path.join(dir, 'index.html');
    let type = 'text/html; charset=utf-8';
    if (pathname.endsWith('orbiflow-coi-sw.js')) {
      file = path.join(dir, 'orbiflow-coi-sw.js');
      type = 'text/javascript; charset=utf-8';
    }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404).end(); return; }
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
      res.end(buf);
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port, reqUrls })));
}

const pct = (arr, p) => (arr.length ? arr[Math.min(arr.length - 1, Math.floor(arr.length * p))] : 0);

const srv = opt.url ? null : await startStaticServer(docsDir);
const baseUrl = opt.url || `http://localhost:${srv.port}/index.html`;

const browser = await chromium.launch({
  headless: true,
  executablePath: chromeBin,
  args: [
    '--use-gl=angle',
    '--use-angle=metal',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--disable-frame-rate-limit',
    '--disable-gpu-vsync',
  ],
});

let passed = 0, failed = 0;
function record(label, ok, detail) {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label} | ${detail}`);
}

try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 960 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));

  await page.addInitScript(() => {
    const PERIOD = 1000 / 120;
    let nextId = 1, queue = new Map(), timer = 0, vNow = performance.now();
    window.__perfProbe = {
      active: false, frames: [], layoutReads: 0, styleReads: 0, who: [],
      reset() { this.frames = []; this.layoutReads = 0; this.styleReads = 0; this.who = []; this.t0 = performance.now(); this.active = true; },
      stop() { this.active = false; return { frames: this.frames, layoutReads: this.layoutReads, styleReads: this.styleReads, who: this.who }; },
    };
    const origGbr = Element.prototype.getBoundingClientRect;
    // (who measured, and when: printed with a case that measured more than it may)
    Element.prototype.getBoundingClientRect = function () {
      const pr = window.__perfProbe;
      if (pr.active) { pr.layoutReads++; if (pr.who.length < 6) pr.who.push(`${this.id || this.className || this.tagName}@${Math.round(performance.now() - pr.t0)}ms ` + String(new Error().stack).split('\n').slice(2, 6).map((l) => l.trim().replace(/^at /, '').replace(/\(?https?:[^)\s]*?:(\d+:\d+)\)?/, '$1')).join('<')); }
      return origGbr.call(this);
    };
    const origGcs = window.getComputedStyle;
    window.getComputedStyle = function (...a) { if (window.__perfProbe.active) window.__perfProbe.styleReads++; return origGcs.apply(this, a); };
    function pump() {
      timer = 0;
      const wall = performance.now();
      while (vNow + PERIOD <= wall + 0.25) vNow += PERIOD;
      const ts = vNow;
      const batch = [...queue.entries()];
      queue.clear();
      const t0 = performance.now();
      for (const [, cb] of batch) { try { cb(ts); } catch (e) { console.error(e); } }
      const jsMs = performance.now() - t0;
      if (window.__perfProbe.active) window.__perfProbe.frames.push({ ts, wall: t0, jsMs });
      if (queue.size) schedule();
    }
    function schedule() { if (!timer) timer = setTimeout(pump, Math.max(0, (vNow + PERIOD) - performance.now())); }
    window.requestAnimationFrame = (cb) => { const id = nextId++; queue.set(id, cb); schedule(); return id; };
    window.cancelAnimationFrame = (id) => { queue.delete(id); };
  });

  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  const getLayoutCount = async () => {
    const { metrics } = await cdp.send('Performance.getMetrics');
    return (metrics.find((m) => m.name === 'LayoutCount') || { value: 0 }).value;
  };

  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.waitForTimeout(250);
  // (since Thu 3 Dec 2026 the surface beside the pattern and the cards with their sliders are on the page only while
  // Decompose is pressed: these cases are measured with all of it there, as they were. A build from before has no
  // such switch, and all of it on the page from the start.)
  await page.evaluate(() => {
    const app = window.orbiflow;
    if (app?.setDecompose) app.setDecompose(true);
    // Some surfaces now open in Jets. Start the chain/commas alternation on its named print.
    if (app?.setPrint) app.setPrint('chain');
  });
  await page.waitForTimeout(250);

  async function wheelStream(cx, cy, n, gapMs, dxFn, dyFn) {
    const t0 = performance.now();
    for (let i = 0; i < n; i++) {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: cx, y: cy, deltaX: dxFn(i), deltaY: dyFn(i) });
      const wait = (t0 + (i + 1) * gapMs) - performance.now();
      if (wait > 1) await page.waitForTimeout(wait);
    }
    await page.waitForTimeout(240);
  }

  async function runCheck(label, fn, { maxDrops = 1, maxGbr = 1, maxGcs = 0, maxDlay = 0, minFrames = 30 } = {}) {
    const box = await page.locator('#c2').boundingBox();
    const cx = Math.round(box.x + box.width / 2), cy = Math.round(box.y + box.height / 2);
    const lay0 = await getLayoutCount();
    await page.evaluate(() => window.__perfProbe.reset());
    await fn(cx, cy);
    const lay1 = await getLayoutCount();
    const res = await page.evaluate(() => ({ probe: window.__perfProbe.stop(), times: { ...window.orbiflow.times }, state: window.orbiflow.state() }));
    const fs = res.probe.frames;
    const dts = [];
    for (let i = 1; i < fs.length; i++) dts.push(fs[i].wall - fs[i - 1].wall);
    const js = fs.map((f) => f.jsMs).sort((a, b) => a - b);
    const dtsS = [...dts].sort((a, b) => a - b);
    const drops = dts.filter((d) => d > 12.5).length;
    // (where the long gaps lie: ms after the case's first frame, and how long each was)
    const long = [];
    for (let i = 1; i < fs.length; i++) if (fs[i].wall - fs[i - 1].wall > 12.5) long.push(`${(fs[i - 1].wall - fs[0].wall).toFixed(0)}:${(fs[i].wall - fs[i - 1].wall).toFixed(0)}`);
    const dLay = lay1 - lay0;
    const ok = fs.length >= minFrames
      && drops <= maxDrops
      && pct(dtsS, 0.5) < 9.5
      && res.probe.layoutReads <= maxGbr
      && res.probe.styleReads <= maxGcs
      && dLay <= maxDlay;
    record(
      label,
      ok,
      `fr=${fs.length} drops=${drops} dt50/95/max=${pct(dtsS, 0.5).toFixed(1)}/${pct(dtsS, 0.95).toFixed(1)}/${pct(dtsS, 1).toFixed(1)}ms js50/95=${pct(js, 0.5).toFixed(1)}/${pct(js, 0.95).toFixed(1)}ms gbr=${res.probe.layoutReads} gcs=${res.probe.styleReads} dLay=${dLay}${long.length ? ' long@' + long.slice(0, 6).join(',') : ''}${res.probe.layoutReads > maxGbr ? ' measured by: ' + res.probe.who.join(' ; ') : ''}`,
    );
  }

  async function dragCircle(cx, cy, steps = 42, gapMs = 8.333) {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx, y: cy });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', clickCount: 1 });
    const t0 = performance.now();
    for (let i = 1; i <= steps; i++) {
      const x = cx + Math.round(110 * Math.sin(i * 0.16));
      const y = cy + Math.round(110 * Math.cos(i * 0.16)) - 110;
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, buttons: 1 });
      const wait = (t0 + i * gapMs) - performance.now();
      if (wait > 1) await page.waitForTimeout(wait);
    }
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx, y: cy, button: 'left', clickCount: 1 });
    await page.waitForTimeout(180);
  }

  // From the chainmail to the commas, or back. (Since Wed 2 Dec 2026 the print is chosen from a list; a build from
  // before that has a tick box, and this tool is run on such builds too, to compare.)
  const flipPrint = () => page.evaluate(() => { const box = document.getElementById('chain'); if (box) box.click(); else window.orbiflow.setPrint(window.orbiflow.state().print === 'chain' ? 'commas' : 'chain'); });
  await runCheck('1. 3333 Chainmail wheel (60Hz-on-120Hz)', (cx, cy) => wheelStream(cx, cy, 40, 16.667, (i) => Math.round(60 * Math.sin(i * 0.2)), () => 140));

  await flipPrint();
  await page.waitForTimeout(200);
  await runCheck('2. 3333 Commas(WebGL2) wheel', (cx, cy) => wheelStream(cx, cy, 40, 16.667, (i) => Math.round(60 * Math.sin(i * 0.2)), () => 140));
  await runCheck('3. 3333 Commas(WebGL2) pointer drag', (cx, cy) => dragCircle(cx, cy, 42, 8.333), { maxGbr: 2 });

  await flipPrint();
  for (const [idx, sig] of [['4', 'o33'], ['5', 'oo'], ['6', '23∞'], ['7', '2222']]) {
    await page.fill('#custom-in', sig);
    await page.waitForTimeout(250);
    await runCheck(`${idx}. ${sig} Chainmail wheel`, (cx, cy) => wheelStream(cx, cy, 35, 16.667, (i) => Math.round(70 * Math.sin(i * 0.25)), () => 190));
  }

  await page.fill('#custom-in', 'oo');
  await page.waitForTimeout(250);
  await runCheck('8. oo Chainmail pointer drag', (cx, cy) => dragCircle(cx, cy, 42, 8.333), { maxDrops: 1 });

  await runCheck('9. 3D Surface (#c3) wheel orbit', async () => {
    const b3 = await page.locator('#c3').boundingBox();
    await wheelStream(Math.round(b3.x + b3.width / 2), Math.round(b3.y + b3.height / 2), 35, 16.667, () => 40, () => 20);
  });

  async function scrubActive(label, selector) {
    // Multiple cuts can have cards in the DOM. Scrub the active card,
    // even when an earlier, hidden card has sliders with the same prefix.
    const sl = page.locator(selector + ':visible:enabled').first();
    await sl.scrollIntoViewIfNeeded();
    await page.waitForTimeout(100);
    const b = await sl.boundingBox();
    await page.mouse.move(b.x + b.width * 0.25, b.y + b.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(30);
    await runCheck(label, async () => {
      const t0 = performance.now();
      for (let i = 0; i < 36; i++) {
        await page.mouse.move(b.x + b.width * (0.25 + 0.5 * i / 35), b.y + b.height / 2);
        const wait = (t0 + (i + 1) * 8.333) - performance.now();
        if (wait > 1) await page.waitForTimeout(wait);
      }
    }, { maxDrops: 2, maxGbr: 0, maxDlay: 45, minFrames: 25 });
    await page.mouse.up();
    await page.mouse.move(10, 10);
    await page.waitForTimeout(150);
  }

  await scrubActive('10. oo Chainmail Twist slider', 'input[id^="tw"]');
  await flipPrint();
  await page.waitForTimeout(300);
  await scrubActive('11. oo Commas(WebGL2) Length slider', 'input[id^="len"]');

  // 14, 15. A corner at infinity (22*∞, since Wed 2 Dec 2026). The page draws both of its prints itself, and the
  // mirror's lines to a corner are one stroke a corner, in an ink that fades towards it (a radial gradient). The
  // wheel goes into a corner as far as the picture goes: where most of that fading is on the screen.
  // (A build from before that day does not take 22*∞ and stays on oo: its two rows say nothing.)
  await page.fill('#custom-in', '22*∞');
  await page.waitForTimeout(300);
  await runCheck('14. 22*∞ Commas wheel', (cx, cy) => wheelStream(cx, cy, 35, 16.667, (i) => Math.round(70 * Math.sin(i * 0.25)), () => 190));
  await flipPrint();
  await page.waitForTimeout(300);
  await runCheck('15. 22*∞ Chainmail pointer drag', (cx, cy) => dragCircle(cx, cy, 42, 8.333), { maxDrops: 1 });

  // 18 to 23. The other prints (his ask of Wed 2 Dec 2026: "instead of Voronoi, have a clickable thing ... select
  // other patterns"): pebbles, rings and ripples, dragged at 120 Hz, on cone points alone, with a handle (its ends'
  // cells are bands of many turns) and with a cusp (a thousand copies in the picture). A build from before that day
  // has no such prints: its rows are not printed.
  // (The first of them may read the canvas's place twice, as case 3 may: the surface before it stood otherwise on
  // the page, so the pointer that comes over the pattern reads where it is now, and the press reads it again, as
  // every press does. Both before the drag's first frame: the tool names who read, when a case reads more than it may.)
  // 24 to 27: the weave (since Wed 2 Dec 2026): a drag on four cone points, on a handle, on six cone points (the
  // most bands: 800 in the picture), and a Twist under the hand (the classes are read anew every frame, and searched
  // for again whenever one may have come in sight).
  for (const [n, sig, kind] of [['18', '3333', 'pebbles'], ['19', 'o33', 'pebbles'], ['20', '23∞', 'pebbles'], ['21', '3333', 'rings'], ['22', 'o33', 'ripples'], ['23', '23∞', 'ripples'], ['24', '3333', 'weave'], ['25', 'o33', 'weave'], ['26', '234567', 'weave']]) {
    await page.fill('#custom-in', sig);
    await page.waitForTimeout(300);
    const has = await page.evaluate((k) => { if (!window.orbiflow.setPrint) return false; window.orbiflow.setPrint(k); return window.orbiflow.state().print === k; }, kind);
    await page.waitForTimeout(300);
    if (!has) continue;
    await runCheck(`${n}. ${sig} ${kind[0].toUpperCase()}${kind.slice(1)} pointer drag`, (cx, cy) => dragCircle(cx, cy, 42, 8.333), { maxDrops: 1, maxGbr: n === '18' ? 2 : 1 });
  }
  {
    await page.fill('#custom-in', 'oo');
    await page.waitForTimeout(300);
    const has = await page.evaluate(() => { if (!window.orbiflow.setPrint) return false; window.orbiflow.setPrint('weave'); return window.orbiflow.state().print === 'weave'; });
    await page.waitForTimeout(300);
    if (has) await scrubActive('27. oo Weave Twist slider', 'input[id^="tw"]');
  }
  await page.evaluate(() => { if (window.orbiflow.setPrint) window.orbiflow.setPrint('chain'); });
  await page.fill('#custom-in', '22*∞');
  await page.waitForTimeout(400);

  // 16, 17. A finger on the glass (his note of Wed 2 Dec 2026, on the iPad): its moves are taken in as a swipe's are
  // and played out by the same filter, and the picture runs on when the finger lets go while it moves. The stroke of
  // case 15 at 120 Hz, made by a touch and let go at speed; 0.6 s of the run is watched with it. Then a touch stops
  // the picture (at that speed the touch chooses nothing), so that the next case begins at rest: that touch is not
  // part of what is measured (the frames in which the picture is stopped came 21 ms apart, and show nothing).
  async function fingerStroke(cx, cy, steps = 42, gapMs = 8.333) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy }] });
    const t0 = performance.now();
    for (let i = 1; i <= steps; i++) {
      const x = cx + Math.round(110 * Math.sin(i * 0.16));
      const y = cy + Math.round(110 * Math.cos(i * 0.16)) - 110;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
      const wait = (t0 + i * gapMs) - performance.now();
      if (wait > 1) await page.waitForTimeout(wait);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(600);
  }
  async function fingerStop(cx, cy) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(250);
  }
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await page.waitForTimeout(200);
  await runCheck('16. 22*∞ Chainmail finger and its run', (cx, cy) => fingerStroke(cx, cy, 42, 8.333), { maxDrops: 1 });
  { const b2 = await page.locator('#c2').boundingBox(); await fingerStop(Math.round(b2.x + b2.width / 2), Math.round(b2.y + b2.height / 2)); }
  const b3f = await page.locator('#c3').boundingBox(), fx = Math.round(b3f.x + b3f.width / 2), fy = Math.round(b3f.y + b3f.height / 2);
  // (as long again as case 9 by a quarter, and of the same kind: a frame of 12.6 to 12.9 ms now and then, one in two
  // rounds of three and two in the third; main's build, where a finger dragged strictly, lost 26 frames in each)
  await runCheck('17. 3D Surface (#c3) finger and its run', () => fingerStroke(fx, fy, 42, 8.333), { maxDrops: 2 });
  await fingerStop(fx, fy);

  await page.fill('#custom-in', '222f');
  await page.waitForTimeout(300);
  const funnelGlVis = await page.evaluate(() => {
    const c = document.querySelector('.chain-gl');
    return c ? getComputedStyle(c).visibility !== 'hidden' : false;
  });
  record('29. 222f Chainmail uses WebGL2 (.chain-gl visible)', funnelGlVis, `chainGLVisible=${funnelGlVis}`);
  await runCheck('30. 222f Chainmail pointer drag', (cx, cy) => dragCircle(cx, cy, 42, 8.333), { maxDrops: 1 });

  // 28. Verify 60 Hz refresh-counted 2-frame flow blur activates during motion and snaps crisp at rest across
  // Chainmail (H FBO), Commas (pane WebGL2 FBO), Weave 3333 (H 2D->GL), and Weave 2222 (E periodic lattice wrap).
  {
    const blurCases = [
      { sig: '3333', print: 'chain', label: '3333 Chainmail' },
      { sig: '222f', print: 'chain', label: '222f Chainmail' },
      { sig: '3333', print: 'commas', label: '3333 Commas' },
      { sig: '3333', print: 'weave', label: '3333 Weave' },
      { sig: '2222', print: 'weave', label: '2222 Weave (periodic)' },
    ];
    const summaryParts = [];
    let allBlurOk = true;
    for (const bc of blurCases) {
      await page.fill('#custom-in', bc.sig);
      await page.waitForTimeout(250);
      await page.evaluate((p) => window.orbiflow.setPrint(p), bc.print);
      await page.waitForTimeout(250);
      const before = await page.evaluate(() => window.orbiflow.motion.get());
      const box = await page.locator('#c2').boundingBox();
      const bx = Math.round(box.x + box.width / 2), by = Math.round(box.y + box.height / 2);
      await wheelStream(bx, by, 18, 16.667, () => 40, () => 180);
      await page.waitForTimeout(300);
      const after = await page.evaluate(() => ({ m: window.orbiflow.motion.get(), b: window.orbiflow.motion.blurInfo() }));
      const dBlur = after.m.blurredDraws - before.blurredDraws;
      const dDraws = after.m.draws - before.draws;
      const okCase = after.m.div === 2 && after.m.shutter === 2 && dBlur >= 8 && dDraws > 0 && !after.b.blurActive;
      if (!okCase) allBlurOk = false;
      summaryParts.push(`${bc.label}:blur=${dBlur}/${dDraws},rest=${after.b.blurActive ? 'BLUR' : 'sharp'}`);
    }
    record('28. 60Hz 2-frame flow blur & crisp rest (Chainmail/Commas/Weave/2222)', allBlurOk, summaryParts.join(' | '));
  }
  await ctx.close();

  // 12. CriOS iPadOS Chrome COOP single-boot at 60Hz + auto-unlock at ?rate=native + zero CSS transitions + mobile 390x844 overflow check
  if (!opt.url) {
    const IPAD_CRIOS_UA = 'Mozilla/5.0 (iPad; CPU OS 26_6_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/158.0.8127.35 Mobile/15E148 Safari/604.1';
    const ctxIpad = await browser.newContext({ userAgent: IPAD_CRIOS_UA, viewport: { width: 390, height: 844 } });
    const pIpad = await ctxIpad.newPage();
    const ipadErrs = [];
    pIpad.on('pageerror', (e) => ipadErrs.push(e.message));
    const reqIdx0 = srv.reqUrls.length;
    await pIpad.goto(`${baseUrl}#k=o33&p=aAb.01b&c=2_0.25_1_o0/3.6_0_0`, { waitUntil: 'load' });
    await pIpad.waitForFunction(() => window.orbiflow && window.orbiflow.state && window.orbiflow.state().sig === 'o33', { timeout: 10000 });
    await pIpad.waitForTimeout(350);
    const ciDefault = await pIpad.evaluate(() => {
      let meta = null;
      try { meta = JSON.parse(localStorage.getItem('orbiflow_coi_meta_v1') || 'null'); } catch {}
      return {
        coi: window.crossOriginIsolated,
        coiState: window.orbiflow.coi(),
        meta,
        hasClass: document.documentElement.classList.contains('ios-wk-120'),
        cutTr: getComputedStyle(document.getElementById('cut')).transitionDuration,
        vw: window.innerWidth,
        sw: document.documentElement.scrollWidth,
        sig: window.orbiflow.state().sig,
        tw: window.orbiflow.state().cuts[0].tw,
      };
    });
    const noMetaNonce = !ciDefault.meta || (!ciDefault.meta.nonce && ciDefault.meta.expectedCoi === undefined);
    const okSingleBoot = !ciDefault.coi && !ciDefault.coiState.flipping && noMetaNonce
      && ciDefault.hasClass && ciDefault.cutTr === '0s' && ciDefault.sw <= ciDefault.vw
      && ciDefault.sig === 'o33' && Math.abs(ciDefault.tw - 0.25) < 1e-3 && ipadErrs.length === 0;
    record('12a. CriOS 60Hz single-boot (no COI flip) & 390x844 layout', okSingleBoot, `coi=${ciDefault.coi} flipping=${ciDefault.coiState.flipping} noMetaNonce=${noMetaNonce} cls=${ciDefault.hasClass} cutTr=${ciDefault.cutTr} sw=${ciDefault.sw}/${ciDefault.vw} sig=${ciDefault.sig} reqs=${srv.reqUrls.slice(reqIdx0).length} errs=${ipadErrs.length}`);

    const reqIdxNative = srv.reqUrls.length;
    await pIpad.goto(`${baseUrl}?rate=native#k=o33&p=aAb.01b&c=2_0.25_1_o0/3.6_0_0`, { waitUntil: 'load' });
    await pIpad.waitForFunction(() => window.crossOriginIsolated === true, { timeout: 10000 });
    await pIpad.waitForTimeout(200);
    const ciNative = await pIpad.evaluate(() => ({
      coi: window.crossOriginIsolated,
      hasClass: document.documentElement.classList.contains('ios-wk-120'),
      cutTr: getComputedStyle(document.getElementById('cut')).transitionDuration,
      vw: window.innerWidth,
      sw: document.documentElement.scrollWidth,
      sig: window.orbiflow.state().sig,
      tw: window.orbiflow.state().cuts[0].tw,
      flipCount: window.orbiflow.coi().flipCount,
    }));
    const upstreamHits = srv.reqUrls.slice(reqIdxNative);
    const strippedQuery = upstreamHits.every((u) => !/[?&](n|coi)=/.test(u));
    const okCriosNative = ciNative.coi && ciNative.hasClass && ciNative.cutTr === '0s' && ciNative.sw <= ciNative.vw && ciNative.sig === 'o33' && Math.abs(ciNative.tw - 0.25) < 1e-3 && strippedQuery && ipadErrs.length === 0;
    record('12b. CriOS ?rate=native COOP auto-unlock & SW n/coi strip', okCriosNative, `coi=${ciNative.coi} cls=${ciNative.hasClass} sw=${ciNative.sw}/${ciNative.vw} sig=${ciNative.sig} flips=${ciNative.flipCount} stripped=${strippedQuery} errs=${ipadErrs.length}`);
    await ctxIpad.close();
  }

  record('Errors check', pageErrors.length === 0, `pageErrors=${pageErrors.length}`);
} finally {
  await browser.close();
  if (srv) srv.server.close();
}

console.log(`\n${passed} ok, ${failed} FAIL (headless 120Hz pacer)`);
process.exit(failed ? 1 : 0);
