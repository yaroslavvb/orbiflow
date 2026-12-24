import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, mainTab, rest } from '../harness.mjs';

section('his note of Fri 11 Dec 2026, 16:40, of the Surface: "The pattern visualization has a play, reload, and full screen. I think I should still have the same, three buttons. the reload one just puts it in the standard location": the round arrow and the whole screen\'s key stand over the figure, Unfold and Zip it up where they stand over the pattern, and work there', async () => {
  // (What Play is to do over a figure is his to say: it is not there, and its place is kept, so that no key moves.)
  const err0 = errors.length;
  const row = (P) => P.evaluate(() => {
    const key = (id) => {
      const e = document.getElementById(id), r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, at = r.width > 0 ? document.elementFromPoint(x, y) : null;
      return { x, y, w: r.width, h: r.height, shown: r.width > 0 && getComputedStyle(e).visibility === 'visible', hit: !!at && (at === e || e.contains(at)), name: e.title };
    };
    return { play: key('go2'), back: key('reset2'), full: key('full-btn'), own: key('reset3'), main: window.orbiflow.state().main, guest: document.getElementById('stage3').dataset.guest || '', group: document.getElementById('pat-keys').getAttribute('aria-label'), sideways: document.documentElement.scrollWidth - window.innerWidth };
  });
  const same = (a, b) => Math.abs(a.x - b.x) < 0.6 && Math.abs(a.y - b.y) < 0.6 && Math.abs(a.w - b.w) < 0.6 && Math.abs(a.h - b.h) < 0.6;
  const at = (k) => `${k.shown ? '' : 'not shown, '}${Math.round(k.x)}, ${Math.round(k.y)}${k.hit ? '' : ' (out of reach)'}`;
  const OVER = [['the figure', null], ['Unfold', 'unf'], ['Zip it up', 'zip']];
  // (a key is pressed where it stood over the pattern: that the place is the same is the rule)
  const press = (P, device, k) => (device.touch ? P.touchscreen.tap(k.x, k.y) : P.mouse.click(k.x, k.y));
  const putUp = async (P, device, guest) => {
    if (!guest) return true;
    // The shared key remembers the previous guest. Switch on its strip
    // when it opened the other one, using the same hand as for the keys above.
    const centre = (id) => P.evaluate(id => {
      const e = document.getElementById(id);
      if (!e || e.disabled || e.getAttribute('aria-disabled') === 'true') return null;
      const r = e.getBoundingClientRect();
      return r.width && r.height ? { x: r.left + r.width / 2, y: r.top + r.height / 2, kind: e.dataset.kind } : null;
    }, id);
    const key = await centre('unf-open');
    if (!key) return false;
    await press(P, device, key);
    if (key.kind !== guest) {
      await waitFrames(P, 3);
      const swap = await centre(key.kind + '-kind');
      if (!swap) return false;
      await press(P, device, swap);
    }
    await P.waitForFunction((g) => { const v = (g === 'unf' ? window.orbiflow.unfold : window.orbiflow.zip).state(); return v.open && v.drawn && !v.playing && !v.holding && !v.busy; }, guest, { timeout: 40000 }).catch(() => null);
    await rest(P);
    return P.evaluate((g) => (g === 'unf' ? window.orbiflow.unfold : window.orbiflow.zip).state().open, guest);
  };
  const away = async (P, guest) => { if (guest) { await P.evaluate((g) => (g === 'unf' ? window.orbiflow.unfold : window.orbiflow.zip).close(), guest); await P.waitForFunction((g) => document.getElementById(g + 'view').hidden, guest, { timeout: 6000 }).catch(() => null); } };
  // ---- the places: at each of his screens, in Spacesheep's frame, and with the iPad upright and the phone on its side
  {
    const rows = [], said = [], turned = (d) => ({ ...d, id: d.id + ' turned', ctx: { ...contextOf(d), viewport: { width: d.viewport.height, height: d.viewport.width } } });
    for (const device of [...pickDevices('all'), ...pickDevices('ipad-chrome,pixel-10').map(turned)]) {
      const { ctx: xc, page: P } = await openBare(device.ctx || contextOf(device), 'k=632&print=pebbles&marks=0');
      await rest(P);
      const p = await row(P);
      await mainTab(P, 'surface'); await rest(P);
      for (const [name, guest] of OVER) {
        const up = await putUp(P, device, guest), r = await row(P);
        if (!(up && r.main === 'surface' && r.guest === (guest || '') && r.back.shown && r.back.hit && same(r.back, p.back) && r.full.shown && r.full.hit && same(r.full, p.full) && !r.play.shown && !r.own.shown && r.back.name === 'Reset view' && p.back.name === 'Centre the pattern' && r.group === 'The surface' && p.group === 'The pattern' && r.sideways <= 0)) {
          rows.push(`${device.id}, ${name}${up ? '' : ' (did not open)'}: the arrow at ${at(r.back)} ("${r.back.name}") where the pattern's is at ${at(p.back)}; the whole screen's key at ${at(r.full)} where it is at ${at(p.full)}; Play ${r.play.shown ? 'shown' : 'away'}; an arrow in the corner ${r.own.shown ? 'too' : 'not'}; the keys' group is "${r.group}"; ${r.sideways} px too wide`);
        }
        await away(P, guest);
      }
      await mainTab(P, 'pattern'); await waitFrames(P, 3);
      const q = await row(P);
      if (!(q.play.shown && same(q.back, p.back) && same(q.full, p.full) && q.back.name === 'Centre the pattern' && !q.own.shown)) rows.push(`${device.id}, the pattern again: Play ${q.play.shown ? 'shown' : 'AWAY'}, the arrow at ${at(q.back)} ("${q.back.name}")`);
      // (a bad orbifold has its figure and its diagram, and Play over neither)
      await P.evaluate(() => { window.orbiflow.setMain('surface'); }); await P.fill('#custom-in', '23'); await P.evaluate(() => document.getElementById('custom-in').blur());
      await P.waitForFunction(() => window.orbiflow.state().sig === '23', null, { timeout: 6000 }).catch(() => null); await rest(P);
      const b = await row(P); await mainTab(P, 'pattern'); await waitFrames(P, 3); const c = await row(P);
      if (!(b.main === 'surface' && c.main === 'pattern' && b.back.shown && b.back.hit && same(b.back, c.back) && b.full.shown && b.full.hit && same(b.full, c.full) && !b.play.shown && !c.play.shown && !b.own.shown && b.back.name === 'Reset view')) rows.push(`${device.id}, the bad orbifold 23: the arrow at ${at(b.back)} ("${b.back.name}") and the whole screen's key at ${at(b.full)} over its figure, ${at(c.back)} and ${at(c.full)} over its diagram; Play ${b.play.shown || c.play.shown ? 'SHOWN' : 'away'}`);
      said.push(`${device.id} ${Math.round(p.back.x)} and ${Math.round(p.full.x)}`);
      await xc.close();
    }
    ok(rows.length === 0 && said.length === 11, 'the places: over the figure, Unfold and Zip it up the round arrow and the whole screen\'s key stand to the pixel where they stand over the pattern, shown and in reach, at each of his screens, in Spacesheep\'s frame, with the iPad upright and the phone on its side, and on a bad orbifold; the corner of the picture has no arrow of its own there, Play is not shown and its place is kept; over the pattern again all is as it was',
      rows.length ? rows.slice(0, 6).join('; ') : `(the middles of the two keys, px from the left: ${said.join('; ')})`);
  }
  // ---- the presses: a hand turns the picture and brings it nearer, the arrow puts it as it stood when it was
  // opened; the other key lays it over the whole screen, and the way back brings the page as it was. A Play that
  // waits behind the figure goes on waiting (the arrow is the figure's there, and puts nothing else back).
  {
    const rows = [], said = [];
    const eye = (P, guest) => P.evaluate((g) => { const o = window.orbiflow, z = g === 'zip' ? o.zip.state() : null; return z ? [...z.q, z.zoom] : [...o.stage.q, o.stage.view.zoom]; }, guest);
    const far = (a, b) => Math.max(...a.map((x, i) => Math.abs(x - b[i])));
    const box = (P) => P.evaluate(() => { const r = document.getElementById('stage3').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, pic: [r.left, r.top, r.width, r.height].map(Math.round).join(' '), win: [0, 0, document.documentElement.clientWidth, window.innerHeight].join(' '), full: document.documentElement.classList.contains('full'), out: (() => { const e = document.getElementById('full-exit').getBoundingClientRect(); return { x: e.left + e.width / 2, y: e.top + e.height / 2 }; })(), s: (() => { const s = window.orbiflow.state(); return [s.main, s.playWaits, /&play=1/.test(s.address)].join(' '); })() }; });
    for (const device of pickDevices('laptop,ipad-chrome,pixel-10')) {
      for (const sig of ['3333', '632', '532']) {
        const { ctx: xc, page: P } = await openBare(contextOf(device), 'k=' + sig + '&print=pebbles&marks=0&play=1');
        await P.waitForFunction(() => { const q = window.orbiflow.play(); return !!q && q.kind === 'go' && q.done > 0.02; }, null, { timeout: 20000 }).catch(() => null);
        const k = await row(P);
        await mainTab(P, 'surface'); await rest(P);
        for (const [name, guest] of OVER) {
          const up = await putUp(P, device, guest);
          // (Unfold plays to its tile, which lies in the picture's plane: no eye turns that, nor the copies. It is held where the surface stands half open)
          if (guest === 'unf') { await P.evaluate(() => window.orbiflow.unfold.to(0.25)); await rest(P); }
          const e0 = await eye(P, guest), b0 = await box(P);
          await P.mouse.move(b0.x, b0.y); await P.mouse.down(); await P.mouse.move(b0.x + 90, b0.y + 40, { steps: 8 }); await P.waitForTimeout(160); await P.mouse.up();
          await P.keyboard.down('Control'); await P.mouse.wheel(0, -60); await P.keyboard.up('Control');
          await P.waitForTimeout(300); await rest(P);
          const e1 = await eye(P, guest);
          await press(P, device, k.back); await P.waitForTimeout(500); await rest(P);
          const e2 = await eye(P, guest), b1 = await box(P);
          await press(P, device, k.full); await P.waitForTimeout(420);
          const b2 = await box(P);
          // (the way back is there for 2.6 seconds, and a touch on the picture brings it up again: on a busy machine the
          //  first press may come after it has faded)
          for (let i = 0; i < 4 && (await box(P)).full; i++) { await press(P, device, b2.out); await P.waitForTimeout(300); }
          await waitFrames(P, 3);
          const b3 = await box(P);
          said.push(`${device.id} ${sig} ${name} ${far(e0, e1).toFixed(2)}`);
          if (!(up && far(e0, e1) > 0.1 && far(e0, e2) < 1e-6 && b2.full && b2.pic === b2.win && !b3.full && b3.pic === b0.pic && b0.s === 'surface true true' && b1.s === b0.s && b3.s === b0.s)) {
            rows.push(`${device.id}, ${sig}, ${name}${up ? '' : ' (did not open)'}: turned by ${far(e0, e1).toFixed(3)}, after the arrow ${far(e0, e2).toExponential(1)} from where it was; the whole screen ${b2.full ? 'on' : 'NOT ON'}, the picture ${b2.pic} of ${b2.win}, then ${b3.pic} from ${b0.pic}; the tab, Play waiting and play=1: ${b0.s}, ${b1.s}, ${b3.s}`);
          }
          await away(P, guest); await rest(P);
        }
        await xc.close();
      }
    }
    ok(rows.length === 0 && said.length === 27, 'the presses: over each of them a picture that was turned and brought nearer is put by the round arrow as it stood when it was opened, and the whole screen\'s key lays it over the window and the way back brings it home; a Play that waits behind it goes on waiting, with play=1 in the address: on 3333, 632 and 532, on the laptop, the iPad and the Pixel 10',
      rows.length ? rows.slice(0, 5).join('; ') : `(how far each was turned: ${said.join('; ')})`);
  }
  // ---- with the scissors on a wide screen has both pictures up, and each its own arrow: the pattern's in the row,
  // the figure's in its corner; a narrow one has the figure alone, and its arrow in the row
  {
    const rows = [];
    for (const device of pickDevices('laptop,ipad-chrome,pixel-10')) {
      const { ctx: xc, page: P } = await openBare(contextOf(device), 'k=3333&print=pebbles&marks=0&tab=surface&dec=1', false);
      await rest(P);
      const r = await row(P), wide = device.viewport.width >= 900;
      if (!(r.back.shown && r.back.hit && r.full.shown && r.full.hit && !r.play.shown && r.own.shown === wide && r.back.name === (wide ? 'Centre the pattern' : 'Reset view') && (!wide || (r.own.hit && r.own.name === 'Reset view')))) rows.push(`${device.id}: the row's arrow ${at(r.back)} ("${r.back.name}"), the corner's ${r.own.shown ? at(r.own) : 'not shown'}, Play ${r.play.shown ? 'shown' : 'away'}`);
      await xc.close();
    }
    ok(rows.length === 0, 'with the scissors on, a wide screen has both pictures up and an arrow for each, the pattern\'s in the row and the figure\'s in its corner; the Pixel 10 has the figure alone, with its arrow in the row', rows.join('; '));
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
