import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, open, rest } from '../harness.mjs';

// ---- his note of Thu 24 Dec 2026, 11:03, on 3333 on the iPad: "When I start unfolding, the cut button disappears and is replaced by the layers. I need a better location for the cut button, so I can
// always activate it". The class: every key of the Surface's row, at every screen of his, closed, on the way, at the tile, at the pattern and under Zip it up; and a press on the scissors from each of
// them. (The Pattern's tab leaves them out unless the cutting is on, by his asks of Fri 4 Dec 2026: "the scissors and the names".)
section('his note of Thu 24 Dec 2026, 11:03: the scissors keep their place while a surface unfolds, and a press folds it up and cuts it', async () => {
  const err0 = errors.length, moved = [], taken = [];
  for (const device of pickDevices('all')) {
    const { ctx: xc, page: P } = await open(contextOf(device), 'k=3333&print=quotient&tab=surface&sv=figure', true, true);
    await rest(P);
    const press = (sel) => (device.touch ? P.tap(sel) : P.click(sel));
    const row = () => P.evaluate(() => Object.fromEntries([...document.querySelectorAll('.win-bar .btn-icon')].filter((el) => el.checkVisibility({ visibilityProperty: true })).map((el) => [el.id, el.getBoundingClientRect()]).map(([id, r]) => { const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return [id, { x: r.left, y: r.top, own: !!at && !!at.closest('#' + id) }]; })));
    const at = async (j) => { await P.evaluate((j) => window.orbiflow.unfold.open(j), j); await P.waitForFunction((j) => { const u = window.orbiflow.unfold.state(); return u.open && Math.abs(u.j - j) < 1e-6; }, j, { timeout: 30000 }); await rest(P); };
    const was = await row();
    const same = async (name) => { const now = await row(); for (const id of Object.keys(was)) if (!now[id] || !now[id].own || Math.hypot(now[id].x - was[id].x, now[id].y - was[id].y) > 1) moved.push(`${device.id}, ${name}: ${id} ${now[id] ? `at ${now[id].x.toFixed(0)}, ${now[id].y.toFixed(0)}, was at ${was[id].x.toFixed(0)}, ${was[id].y.toFixed(0)}` : 'is gone'}`); };
    if (!was.dec) moved.push(`${device.id}: no scissors on the closed surface`);
    for (const j of [0.2, 0.5, 1]) { await at(j); await same(`at ${j}`); }
    // (from the pattern, and from half way to the tile: the shape is seen to fold up, and is cut when it is closed)
    for (const j of [1, 0.25]) {
      if (j !== 1) await at(j);
      await P.evaluate(() => { const seen = window.__up = []; const look = () => { const u = window.orbiflow.unfold.state(); if (u.open) { seen.push(u.j); requestAnimationFrame(look); } }; look(); });
      await press('#dec');
      const on = await P.waitForFunction(() => window.orbiflow.state().dec, null, { timeout: 8000 }).then(() => true, () => false);
      await rest(P);
      const s = await P.evaluate(() => ({ seen: window.__up, open: window.orbiflow.unfold.state().open, main: window.orbiflow.state().main, sv: window.orbiflow.surfaceViews.state().at, pressed: document.getElementById('dec').getAttribute('aria-pressed') }));
      const down = s.seen.every((v, i) => !i || v <= s.seen[i - 1] + 1e-9), last = s.seen.at(-1);
      if (!(on && !s.open && s.main === 'surface' && s.pressed === 'true' && down && s.seen.length > 4 && last < 0.2)) taken.push(`${device.id}, from ${j}: scissors ${on}, Unfold open ${s.open}, ${s.seen.length} steps down to ${last}`);
      await press('#dec'); await P.waitForFunction(() => !window.orbiflow.state().dec); await rest(P);
    }
    await P.evaluate(() => window.orbiflow.zip.open()); await P.waitForFunction(() => window.orbiflow.zip.state().open, null, { timeout: 20000 }); await rest(P);
    { const z = await row(); if (!z.dec || !z.dec.own || Math.hypot(z.dec.x - was.dec.x, z.dec.y - was.dec.y) > 1) moved.push(`${device.id}, Zip it up: the scissors ${z.dec ? 'have moved' : 'are gone'}`); }
    await press('#dec');
    const cut = await P.waitForFunction(() => window.orbiflow.state().dec && !window.orbiflow.zip.state().open, null, { timeout: 8000 }).then(() => true, () => false);
    if (!cut) taken.push(`${device.id}, from Zip it up: no scissors`);
    await xc.close();
  }
  ok(moved.length === 0, 'at every screen of his each key of the row stays where it is as the surface unfolds, and the scissors under Zip it up as well', moved.slice(0, 6).join('; '));
  ok(taken.length === 0, 'and a press on them from the pattern, from the way and from Zip it up folds the surface up, step by step, and brings the scissors to the closed shape', taken.slice(0, 6).join('; '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
