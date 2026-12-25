// Opt-in offline test. Verify camera evidence and trace persistence through
// the real page in a disposable tab. No telemetry can leave the browser.
// node test/pan-drift.browser.mjs --probe docs/index.html
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { contextOf, pick } from '../tools/lib/devices.mjs';
import { loadPlaywright, resolveChromeBin } from '../tools/lib/playwright.mjs';

async function probe(browser, html, device, hash, gesture, fault = false) {
  const context = await browser.newContext({ ...contextOf(pick(device)[0]), offline: true, serviceWorkers: 'block' });
  try {
    const page = await context.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(html + '#' + hash);
    await page.waitForFunction(() => !!window.orbiflow?.skipLog);
    await page.waitForTimeout(500);
    const { x, y, kind, chart } = await page.evaluate(fault => {
      const api = window.orbiflow, m = api.model(), rect = document.querySelector('#c2').getBoundingClientRect();
      api.skipLog.flush('manual');
      if (fault) {
        // Hold the model camera still. All gestures, time and pacing stay
        // real. Only this throwaway tab gets a missing update.
        const view = m.st.view.slice();
        Object.defineProperty(m.st, 'view', { get: () => view, set() {}, configurable: true });
      }
      const d = api.disc;
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, kind: m.kind,
        chart: m.kind === 'H' ? d.chart : m.kind === 'E' ? d.euclidChart : d.sphereChart };
    }, fault);
    if (gesture === 'wheel') {
      await page.evaluate(async ([x,y]) => {
        const canvas = document.querySelector('#c2');
        for (const deltaX of [52, 32, 24, 12, -12, -24, -32, -52]) {
          canvas.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true,
            clientX: x, clientY: y, deltaX, deltaY: deltaX / 4 }));
          await new Promise(r => setTimeout(r, 17));
        }
      }, [x,y]);
    } else {
      await page.mouse.move(x - 40, y - 35);
      await page.mouse.down();
      await page.mouse.move(x + 40, y + 35, { steps: 14 });
      await page.mouse.up();
    }
    await page.waitForTimeout(650);
    const result = await page.evaluate(() => {
      const api = window.orbiflow, log = api.skipLog;
      log.flush('manual');
      const episodes = log.list();
      return {
        stats: episodes.map(e => e.diagnostics?.panDrift).filter(Boolean),
        actions: episodes.filter(e => e.diagnostics?.panDrift?.samples).map(e => e.primaryAction),
        paths: episodes.flatMap(e => (e.trace || []).filter(s => s.wheelPath).map(s => s.wheelPath)),
        hits: episodes.flatMap(e => (e.anomalies || []).filter(a => a.kind === 'pan-drift')),
      };
    });
    const n = result.stats.reduce((s, x) => s + x.samples, 0);
    const wheels = result.stats.reduce((s, x) => s + x.wheelSamples, 0);
    const peak = Math.max(0, ...result.stats.map(x => x.maxErrorPx || 0));
    console.log(device, kind, chart, gesture, fault ? 'camera held' : 'normal', n, wheels, peak, result.hits.length,
      'path lengths', result.paths.map(p => p.length), 'errors', errors.length);
    assert.equal(errors.length, 0, errors[0]);
    assert.ok(n > 0, JSON.stringify(result.stats));
    assert.equal(wheels, gesture === 'wheel' ? n : 0);
    assert.ok(result.actions.includes(gesture), JSON.stringify(result.actions));
    if (gesture === 'wheel') {
      const path = result.paths.flat();
      assert.ok(path.some(p => p[1] > 0) && path.some(p => p[1] < 0), 'both legs of a zero-net gesture');
      if (kind === 'H') {
        const replay = await page.evaluate(async () => {
          const api = window.orbiflow, log = api.skipLog;
          const event = log.list().flatMap(e => e.trace || []).find(s => s.wheelPath);
          const count = api.fidelity.get().anomalies.filter(a => a.kind === 'pan-drift').length;
          const res = await api.repro.run({ trace: [{ ...event, t: 0 }] }, { mount: false });
          return { status: res.status, paused: log.isPaused(), drift: res.replay?.panDrift,
            liveAlerts: api.fidelity.get().anomalies.filter(a => a.kind === 'pan-drift').length, count };
        });
        console.log('offline replay', replay.status, replay.paused, replay.drift?.samples, replay.drift?.maxErrorPx);
        assert.equal(replay.status, 'done');
        assert.equal(replay.paused, true);
        assert.ok(replay.drift?.wheelSamples > 0);
        assert.equal(replay.drift.flagged > 0, fault);
        assert.ok(replay.liveAlerts <= replay.count, 'a replay cannot add real alerts');
      }
    }
    if (fault) {
      assert.ok(result.hits.some(a => a.source === gesture && a.driftPx <= peak &&
        (a.driftPx >= 8 || (a.samples >= 2 && a.driftPx >= 2))));
      if (gesture === 'wheel') assert.ok(peak > 8);
      assert.ok(result.stats.some(x => x.flagged > 0));
    } else {
      assert.equal(result.hits.length, 0);
      assert.ok(peak < 0.1);
    }
  } finally { await context.close(); }
}

async function acrossReports(browser, html) {
  const context = await browser.newContext({ ...contextOf(pick('ipad-chrome')[0]), offline: true, serviceWorkers: 'block' });
  try {
    const page = await context.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(html + '#k=642&p=012&c=&print=jets');
    await page.waitForFunction(() => !!window.orbiflow?.skipLog);
    await page.waitForTimeout(500);
    const [x, y] = await page.evaluate(() => {
      const box = document.querySelector('#c2').getBoundingClientRect();
      window.orbiflow.skipLog.flush('manual');
      return [box.x + box.width/2, box.y + box.height/2];
    });
    await page.mouse.move(x,y);
    await page.mouse.down();
    for (const [dx, last] of [[80, false], [-32, true]]) {
      await page.mouse.move(x + dx, y + 34, { steps: 14 });
      if (last) await page.mouse.up();
      await page.waitForTimeout(250);
      const state = await page.evaluate(() => {
        const e = window.orbiflow.skipLog.flush('marker');
        return { sig:e.sig, duration:e.durationMs, steps:e.trace.map(s=>({ op:s.op, t:s.t,
          dt:s.dt, ptr:s.ptr, events:s.events, actualMs:s.actualMs })), swipes:e.swipes.length };
      });
      console.log('iPad-size pointer', JSON.stringify(state));
      assert.equal(state.sig, '642');
      const motion = state.steps.filter(s => s.op === 'pointer-motion');
      assert.equal(motion.length, 1);
      assert.ok(motion[0].events > 0 && motion[0].t + motion[0].dt <= state.duration + 2);
      assert.equal(motion[0].ptr, 'mouse');
      assert.ok(!state.steps.some(s => s.op === 'drag'));
      assert.equal(state.swipes, 0);
      if (last) assert.equal(motion[0].actualMs, undefined);
      else assert.ok(motion[0].actualMs >= 0);
    }
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
}

// Episode 16471 had five turns, each saved as two independent drags
// and a zoom. Verify simultaneous delivery on a fresh page, including
// the actual onZoom callback and capture listeners on the window.
async function pairedTurn(browser, html, device) {
  const context = await browser.newContext({ ...contextOf(pick(device)[0]), offline: true, serviceWorkers: 'block' });
  try {
    const errors = [];
    async function open() {
      const page = await context.newPage();
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(html + '#k=238&print=jets');
      await page.waitForFunction(() => !!window.orbiflow?.skipLog);
      await page.waitForTimeout(400);
      return page;
    }
    const page = await open();
    const trace = await page.evaluate(async () => {
      const api = window.orbiflow, c = document.querySelector('#c2'), b = c.getBoundingClientRect();
      const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
      const send = (type, finger, u, v) => c.dispatchEvent(new PointerEvent('pointer' + type, {
        pointerId: 51 + finger, pointerType: 'touch', isPrimary: finger === 0,
        bubbles: true, cancelable: true, button: type === 'move' ? -1 : 0, buttons: type === 'up' ? 0 : 1,
        clientX: b.left + u * b.width, clientY: b.top + v * b.height,
      }));
      api.skipLog.flush('manual');
      send('down', 0, 0.35, 0.5);
      send('down', 1, 0.65, 0.5);
      for (let n = 1; n <= 5; n++) {
        await frame();
        send('move', 0, 0.35 - 0.01 * n, 0.5 + 0.012 * n);
        send('move', 1, 0.65 + 0.02 * n, 0.5 - 0.012 * n);
      }
      await frame();
      send('up', 1, 0.75, 0.44);
      await frame();
      send('up', 0, 0.3, 0.56);
      await frame();
      return api.skipLog.flush('marker').trace;
    });
    const contacts = trace.filter(s => s.touchSlot !== undefined);
    assert.deepEqual(contacts.map(s => s.touchPath?.length), [7, 7]);
    const zoom = trace.find(s => s.op === 'zoom-pinch');
    assert.equal(zoom?.touchPair, contacts[0].touchPair);
    assert.ok(zoom.x >= 0.49 && zoom.x < 0.55 && Math.abs(zoom.y - 0.5) < 0.01);
    await page.close();
    const replay = await open();
    const out = await replay.evaluate(async trace => {
      const held = new Set(), canvas = document.querySelector('#c2');
      let moves = 0, presses = 0;
      canvas.addEventListener('pointerdown', e => { held.add(e.pointerId); presses++; });
      canvas.addEventListener('pointermove', () => { if (held.size === 2) moves++; });
      canvas.addEventListener('pointerup', e => held.delete(e.pointerId));
      const result = await window.orbiflow.repro.run({ trace, primaryAction: 'turn' }, { mount: false, settleAfterMs: 0 });
      return { parity: result.parity, presses, moves, held: held.size };
    }, trace);
    assert.deepEqual(errors, []);
    assert.deepEqual(out, { parity: 'full', presses: 2, moves: 10, held: 0 });
    console.log(device, 'two contacts, ten overlapping moves, one zoom summary, no extra gesture');
  } finally { await context.close(); }
}

if (['--probe', '--paired'].includes(process.argv[2])) {
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({ executablePath: resolveChromeBin(), headless: true });
  try {
    const html = pathToFileURL(process.argv[3] || 'docs/index.html').href;
    if (process.argv[2] === '--paired') {
      for (const device of ['ipad-chrome', 'pixel-10']) await pairedTurn(browser, html, device);
    } else {
      await acrossReports(browser, html);
      for (const spec of [
        ['laptop','k=*732&print=jets','wheel'],
        ['laptop','k=*732&print=jets','wheel',true],
        ['laptop','k=*732&print=jets','drag',true],
        ['ipad-chrome','k=*642&chart=klein&print=clocks','drag'],
        ['pixel-10','k=*732&chart=uhp&print=chain','drag'],
        ['ipad-chrome','k=642&p=012&c=&chart=band&print=quotient&marks=0','drag'],
        ['pixel-10','k=642&p=012&c=&chart=band&print=quotient&marks=0','drag'],
        ['laptop','k=333&print=jets','wheel'],
        ['laptop','k=432&print=chain&chart=globe','wheel'],
      ]) await probe(browser, html, ...spec);
    }
  } finally { await browser.close(); }
}
