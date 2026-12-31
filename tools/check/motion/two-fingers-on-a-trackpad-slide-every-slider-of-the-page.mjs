import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, openPrints, rest } from '../harness.mjs';
import { EQUATION_IDS } from '../../../src/fields.js';

section('his note of Sat 12 Dec 2026, 19:50, in Unfold on the laptop ("the slider should support the two-fingered left and right ... I shouldn\'t need to click the button"): two fingers on a trackpad slide every slider of the page, with no press first', async () => {
  const err0 = errors.length, desk = contextOf(pickDevices('laptop')[0]);
  const middle = (pg, sel) => pg.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; }, sel);
  const wheel = async (pg, dx, dy, n) => { for (let i = 0; i < n; i++) { await pg.mouse.wheel(dx, dy); await pg.waitForTimeout(12); } await waitFrames(pg, 2); };
  const trackOf = (pg, sel) => pg.evaluate((sel) => { const e = document.querySelector(sel), t = parseFloat(getComputedStyle(e).getPropertyValue('--thumb')) || 0; return e.getBoundingClientRect().width - t; }, sel);
  const val = (pg, id) => pg.evaluate((id) => { const e = document.getElementById(id); return { v: Number(e.value), lo: Number(e.min), hi: Number(e.max), step: Number(e.step) || 0 }; }, id);
  const bad = [], said = [];
  // [what, the address, what opens it, the slider, where the fingers are, the box that is its way]
  const list = [
    ['Unfold (his view)', 'k=*532&print=clocks&marks=0&tab=surface&unf=0.5', null, 'unf-range', '#unf-scrub', '#unf-scrub'],
    ['Unfold, over a key of its strip', 'k=442&tab=surface&unf=0.5', null, 'unf-range', '#unf-next', '#unf-scrub'],
    ['Unfold, a hyperbolic surface', 'k=*2223&tab=surface&unf=0.5', null, 'unf-range', '#unf-scrub', '#unf-scrub'],
    ['Zip it up', 'k=x&tab=surface&zip=0.5', null, 'zip-range', '#zip-scrub', '#zip-scrub'],
    // (from the middle of its way: the page opens with the nozzles near the slider's right end)
    ['the nozzles', 'k=3333&print=jets&nozzle=0.4', 'prints', 'nozzle-range', '#nozzle-range', '#nozzle-range'],
    ['the viscosity', 'k=3333&print=jets', 'prints', 'visc-range', '#visc-range', '#visc-range'],
    ['the size of the Waves', 'k=3333&print=fields', 'prints', 'fsize-range', '#fsize-range', '#fsize-range'],
    ['Play\'s pace', 'k=442&print=chain', 'pace', 'path-rate', '#path-rate', '#path-rate'],
  ];
  for (const [what, hash, opens, id, over, way] of list) {
    const { ctx, page: P } = await openBare(desk, hash);
    await rest(P);
    if (opens === 'pace') await P.click('#go2', { button: 'right' }); else if (opens === 'prints') await openPrints(P, true); else if (opens) await P.click(opens);
    if (id === 'unf-range') await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && u.drawn && !u.playing; }, null, { timeout: 60000 }).catch(() => null);
    if (id === 'zip-range') await P.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.open && z.drawn && !z.busy; }, null, { timeout: 60000 }).catch(() => null);
    await waitFrames(P, 4);
    const at = await middle(P, over), px = await trackOf(P, way), a = await val(P, id);
    await P.evaluate(() => { window.__way = 0; window.addEventListener('wheel', (e) => { window.__way -= e.deltaX; }, { capture: true }); });
    const went = () => P.evaluate(() => { const w = window.__way; window.__way = 0; return w; });
    await P.mouse.move(at.x, at.y); await waitFrames(P, 2);
    // (with macOS's own way of scrolling, fingers going right send a negative deltaX, and the knob goes right with them.
    //  How far they went is what the events say: headless Chrome halves it where a css pixel is two of the screen's)
    await wheel(P, -8, 0, 6); await P.waitForTimeout(260);
    const b = await val(P, id), r = await went();
    await wheel(P, 8, 0, 12); await P.waitForTimeout(260);
    const c = await val(P, id), l = await went();
    await wheel(P, 0, 20, 6); await P.waitForTimeout(260);
    const d = await val(P, id), all = a.hi - a.lo, should = (from, way) => Math.max(a.lo, Math.min(a.hi, from + (way * all) / px));
    const near = (v, w) => Math.abs(v - w) <= a.step / 2 + 0.004 * all;
    // (the way back begins where the fingers had stopped, between two steps of the slider, and not where the knob showed them: wheel-slide.js)
    const right = should(a.v, r), left = should(right, l);
    const line = `${what}: ${a.v.toFixed(2)}, ${b.v.toFixed(2)}, ${c.v.toFixed(2)}`;
    said.push(line);
    if (!(r > 20 && l < -40 && near(b.v, right) && b.v > a.v && near(c.v, left) && c.v < a.v && Math.abs(d.v - c.v) < 1e-9)) bad.push(`${line}, for ${right.toFixed(3)} and ${left.toFixed(3)} (${r} px right and ${-l} px left on a way of ${Math.round(px)}); up and down ${d.v.toFixed(2)}`);
    await ctx.close();
  }
  ok(bad.length === 0 && said.length === list.length, 'two fingers going right over Unfold\'s rail (and over the keys beside it), Zip it up\'s, the nozzles, the viscosity, the size of the Waves and Play\'s pace take the knob as far as they go, going left back, and up and down not at all; the cut cards\' Length and Twist had it', bad.length ? bad.join('; ') : `(${said.join('; ')})`);

  // Dye wells uses integer stops and starts at the natural count, which can be an endpoint.
  {
    const { ctx, page: P } = await openBare(desk, 'k=*2223&p=k0-k1-c1.c1-k2-k3&c=1.31696_0_1_a0&print=jets&tc=g1_p4.1032.0213.2310_t2.1.1.0&dec=0');
    await rest(P);
    await openPrints(P, true);
    // (how many times the list has given way for the row under the fingers: since Wed 30 Dec 2026 it is whole again a moment after their last stroke, and stays away between two of them)
    await P.evaluate(() => { const m = document.getElementById('print-menu'); window.gaveWay = 0; new MutationObserver(() => { if (m.classList.contains('tuning')) window.gaveWay++; }).observe(m, { attributes: true, attributeFilter: ['class'] }); });
    const read = () => P.evaluate(() => {
      const r = document.getElementById('wells-range');
      return {
        gaveWay: window.gaveWay,
        focus: document.activeElement.id, value: Number(r.value), max: Number(r.max),
        count: Number(document.getElementById('wells-out').textContent), wells: window.orbiflow.jets()?.wells?.length,
        alone: getComputedStyle(document.getElementById('print-visc')).visibility === 'hidden' && r.checkVisibility({ visibilityProperty: true }),
      };
    });
    const icon = await middle(P, 'label[for=wells-range]');
    await P.mouse.move(icon.x, icon.y);
    await wheel(P, 100, 0, 6); await P.waitForTimeout(260);
    const first = await read();
    await wheel(P, -100, 0, 6); await P.waitForTimeout(260);
    const last = await read();
    await P.waitForTimeout(700); const gone = await read();
    ok(first.alone && last.alone && gone.gaveWay === 1 && !gone.alone && first.value === 0 && last.value === last.max && first.count < last.count &&
       first.count === first.wells && last.count === last.wells,
      'two fingers over the Dye wells icon reach both ends of the slider and change the simulation; the list gives way while they slide, stays away between two strokes of theirs, and is whole again a moment after the last', JSON.stringify({ first, last, gone }));
    await P.keyboard.press('Escape');
    await P.focus('#print-pick');
    await P.keyboard.press('ArrowDown');
    await P.keyboard.press('Tab');
    const nozzle = await read();
    await P.keyboard.press('Tab');
    const visc = await read();
    await P.keyboard.press('Tab');
    await P.keyboard.press('ArrowLeft');
    const lower = await read();
    await P.keyboard.press('Shift+Tab');
    const back = await read();
    ok(nozzle.focus === 'nozzle-range' && visc.focus === 'visc-range' && lower.focus === 'wells-range' && lower.alone && lower.value === last.value - 1 &&
       lower.count === lower.wells && lower.count < last.count && back.focus === 'visc-range' && !back.alone,
      'Tab goes from the prints to Nozzle and on from slider to slider, Left selects the preceding well count and Shift+Tab returns to Viscosity', JSON.stringify({ nozzle, visc, lower, back }));
    await P.click('#jet-style-toggle');
    const moved = [];
    for (const id of ['jet-curl', 'jet-speed', 'jet-kick', 'jet-trail']) {
      const at = await middle(P, '#' + id);
      await P.mouse.move(at.x, at.y);
      await wheel(P, -2 * at.w, 0, 2);
      const { v, hi } = await val(P, id);
      if (v === hi) moved.push(id);
    }
    ok(moved.length === 4, 'Two fingers can adjust every Turbulence slider without pressing.', moved.join(', '));
    await ctx.close();
  }

  // The Waves' other two: the equation, a stop for each, of which the page opens on the first; and the equation's own number, which may open at an end as well. Both are taken from end to end, and what is drawn goes with them.
  {
    const { ctx, page: P } = await openBare(desk, 'k=3333&print=fields&dec=0');
    await rest(P);
    await openPrints(P, true);
    const ends = [];
    for (const id of ['equation-range', 'fshape-range']) {
      const at = await middle(P, '#' + id);
      await P.mouse.move(at.x, at.y);
      // (the list has given way to the slider before this one, and is whole again a moment after its last stroke: until then the fingers are over the picture)
      await P.waitForFunction(([id, x, y]) => document.elementFromPoint(x, y)?.id === id, [id, at.x, at.y], { timeout: 4000 }).catch(() => null);
      for (const [end, dx] of [['hi', -100], ['lo', 100]]) {
        await wheel(P, dx, 0, 6); await P.waitForTimeout(260);
        const r = await val(P, id), look = await P.evaluate(() => window.orbiflow.fieldLook());
        ends.push({ id, end, there: r.hi > r.lo && r.v === r[end], drawn: id === 'equation-range' ? look.equation === EQUATION_IDS[r.v] : Math.abs(look.shape - r.v) < 1e-9 });
      }
    }
    ok(ends.every((e) => e.there && e.drawn), 'two fingers take the Waves\' equation, and the equation\'s own number, from one end of the slider to the other, and what is drawn goes with them', JSON.stringify(ends));
    await ctx.close();
  }

  // ---- they take over what plays, as a hand on the rail does: an unfolding on its way stops under them
  {
    const { ctx, page: P } = await openBare(desk, 'k=*532&print=clocks&marks=0&tab=surface');
    await rest(P);
    await P.click('#unf-open');
    await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && u.playing && Number(document.getElementById('unf-range').value) > 0.05; }, null, { timeout: 60000 }).catch(() => null);
    const at = await middle(P, '#unf-scrub'); await P.mouse.move(at.x, at.y);
    const a = await P.evaluate(() => window.orbiflow.unfold.state().playing);
    await wheel(P, -3, 0, 5); await P.waitForTimeout(260);
    const b = await val(P, 'unf-range'); await P.waitForTimeout(700);
    const c = await val(P, 'unf-range'), s = await P.evaluate(() => window.orbiflow.unfold.state().playing);
    ok(a && !s && Math.abs(c.v - b.v) < 1e-9, 'an unfolding that plays is taken over where it is by two fingers on its strip, and stays there', `(playing ${a}, then ${s}; at ${b.v.toFixed(3)}, 0.7 s on ${c.v.toFixed(3)})`);
    await ctx.close();
  }
  ok(errors.length === err0, 'no error on the page through it', errors.slice(err0, err0 + 3).join(' | '));
}, 8);
