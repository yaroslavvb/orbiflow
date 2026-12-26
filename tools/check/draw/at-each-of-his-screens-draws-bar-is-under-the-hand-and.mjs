import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, state, rest } from '../harness.mjs';

// ---- Draw (his note of Sat 12 Dec 2026, 19:51, and his typed ask of 21:20) ----
// The list his note names is "iPad, the phone, and the MacBook": the bar is checked at each of his screens
// (tools/lib/devices.mjs), in its own window and in Spacesheep's frame, with the hand each has, for every tool the
// bar holds (read from the bar). The other list, the surfaces and the charts of each, is tools/draw-sweep.mjs's.
section('his note of Sat 12 Dec 2026, 19:51 ("another layer in the patterns view called Draw … It should support both iPad, the phone, and the MacBook"): at each of his screens Draw\'s bar is under the hand and inside the window with every tool, it moves none of the page\'s keys, and a line drawn by that device\'s hand is kept', async () => {
  const err0 = errors.length;
  const look = (pg) => pg.evaluate(() => {
    const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
    const up = (e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
    const top = (e) => { const r = e.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2), lab = h && h.closest('label'); return !!h && (h === e || e.contains(h) || (!!lab && lab.contains(e))); };
    const inWin = (a) => a.l >= -0.5 && a.t >= -0.5 && a.r <= innerWidth + 0.5 && a.b <= innerHeight + 0.5;
    const name = (e) => e.getAttribute('aria-label') || e.textContent.trim() || e.id || String(e.className);
    const bar = document.getElementById('draw-bar'), d = window.orbiflow.draw(), s = window.orbiflow.state();
    const keys = [...bar.querySelectorAll('button, input')].filter(up).map((e) => ({ name: name(e), ...box(e), hit: top(e), in: inWin(box(e)), button: e.tagName === 'BUTTON', popped: !!e.closest('.draw-more') || (bar.dataset.fit === 'tight' && !!e.closest('.draw-inks')) }));
    const own = [...document.querySelectorAll('.win button, .win input, .win select, .win [role="tab"]')].filter((e) => !bar.contains(e) && up(e)).map((e) => ({ name: e.id || name(e), ...box(e), hit: top(e) }));
    // (ink on the print's own canvas: every 16th pixel of its middle half)
    let ink = -1;
    const cv = document.getElementById('drawing');
    try {
      if (cv && cv.width) {
        const g = cv.getContext('2d'), w = cv.width, h = cv.height, px = g.getImageData(Math.floor(w / 4), Math.floor(h / 4), Math.floor(w / 2), Math.floor(h / 2)).data;
        ink = 0;
        for (let i = 3; i < px.length; i += 64) if (px[i] > 24) ink++;
      }
    } catch { ink = -2; }
    const c2 = box(document.getElementById('c2'));
    // (what a narrow window puts behind the key of the sizes: the two sliders, and the counts of the tool that has any)
    const more = [...bar.querySelectorAll('.draw-more > .draw-row')].some((r) => !r.hidden);
    return { print: s.print, shown: up(bar), bar: { ...box(bar), round: getComputedStyle(bar).borderTopLeftRadius }, keys, own, more, stage: box(document.getElementById('stage2')), c2, docH: document.documentElement.scrollHeight, docW: document.documentElement.scrollWidth, winH: innerHeight, winW: innerWidth, ui: d.ui || {}, on: !!d.on, drawn: d.drawn || 0, ink };
  });
  const named = (list) => { const m = new Map(), n = {}; for (const k of list) { n[k.name] = (n[k.name] || 0) + 1; m.set(`${k.name}#${n[k.name]}`, k); } return m; };
  const off = (a, b) => Math.max(Math.abs(a.l - b.l), Math.abs(a.t - b.t), Math.abs(a.w - b.w), Math.abs(a.h - b.h));
  const bad = [], moved = [], small = [], lines = [], kept = [], pops = [], said = [], alone = [];
  let screens = 0, views = 0, popped = 0, least = Infinity;
  // (and his phones on their side, where the bar stands in the column beside the picture: until Fri 25 Dec 2026 all of it stood open there, and Solve lay under the window's edge)
  const turned = [{ id: 'the Pixel 10 on its side', viewport: { width: 771, height: 443 }, dpr: 2.44, touch: true }, { id: 'the Pixel 9 on its side', viewport: { width: 875, height: 412 }, dpr: 2.25, touch: true }];
  for (const device of [...pickDevices('all'), ...turned]) {
    const { ctx, page: P } = await openBare(contextOf(device), 'k=*632&print=clocks');
    await rest(P);
    const cdp = device.touch ? await ctx.newCDPSession(P) : null;
    const finger = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x: Math.round(x), y: Math.round(y), id: 1 })) });
    // (a press by this device's hand on a key of the bar; a key that is not under the hand is not pressed, and is said)
    const press = async (sel, what) => {
      const at = await P.evaluate((sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.width > 0 && h && (h === e || e.contains(h)) ? [r.left + r.width / 2, r.top + r.height / 2] : null; }, sel);
      if (!at) { bad.push(`${device.id} ${what}: the key ${sel} is not under the hand`); return false; }
      if (device.touch) await P.touchscreen.tap(at[0], at[1]); else await P.mouse.click(at[0], at[1]);
      await waitFrames(P, 3);
      return true;
    };
    const under = await look(P);                      // under the Clocks: where the page's own keys and the picture stand
    await P.evaluate(() => window.orbiflow.setPrint('draw'));
    await P.waitForFunction(() => { const d = window.orbiflow.draw(); return d.on && d.drawn > 0; }, null, { timeout: 15000 });
    await waitFrames(P, 4);
    const tools = await P.evaluate(() => [...document.querySelectorAll('#draw-bar [data-tool]')].map((b) => b.dataset.tool));
    screens++;
    const narrow = device.viewport.width < 640 || turned.includes(device);
    for (const tool of tools) {
      if (!(await press(`#draw-bar [data-tool="${tool}"]`, tool))) continue;
      const g = await look(P);
      views++;
      if (!(g.shown && g.print === 'draw' && g.ui.tool === tool)) bad.push(`${device.id} ${tool}: the bar is ${g.shown ? 'shown' : 'not shown'} and says ${g.ui.tool}`);
      for (const k of g.keys) {
        if (!k.in || !k.hit) bad.push(`${device.id} ${tool}: "${k.name}" ${k.in ? '' : `outside the window (${Math.round(k.l)}, ${Math.round(k.t)} to ${Math.round(k.r)}, ${Math.round(k.b)} of ${g.winW} by ${g.winH})`}${k.hit ? '' : ' not under the hand'}`);
        if (k.button) { least = Math.min(least, k.w, k.h); if (device.touch && Math.min(k.w, k.h) < 33.5) small.push(`${device.id} ${tool}: "${k.name}" ${Math.round(k.w)} by ${Math.round(k.h)} px`); }
      }
      // (the page is no taller and no wider for the bar than it is under the Clocks, and never taller than a phone's window)
      if (g.docW > g.winW || g.docH > Math.max(under.docH, narrow ? g.winH + 1 : 0) + 1) moved.push(`${device.id} ${tool}: the page is ${g.docW} by ${g.docH} in a window of ${g.winW} by ${g.winH} (under the Clocks ${under.docW} by ${under.docH})`);
      if (off(g.stage, under.stage) > 0.6) moved.push(`${device.id} ${tool}: the picture stands at ${Math.round(g.stage.l)}, ${Math.round(g.stage.t)}, ${Math.round(g.stage.w)} by ${Math.round(g.stage.h)}; under the Clocks at ${Math.round(under.stage.l)}, ${Math.round(under.stage.t)}, ${Math.round(under.stage.w)} by ${Math.round(under.stage.h)}`);
      const was = named(under.own), now = named(g.own);
      let both = 0;
      for (const [id, a] of was) {
        const b = now.get(id);
        if (!b) continue;
        both++;
        if (off(a, b) > 0.6 || (a.hit && !b.hit)) moved.push(`${device.id} ${tool}: the page's key ${id} ${off(a, b) > 0.6 ? `moved ${off(a, b).toFixed(1)} px` : 'is covered'}`);
      }
      if (both < 6) moved.push(`${device.id} ${tool}: only ${both} of the page's keys stand under both prints`);
      // (a narrow window: the sizes and the tool's counts behind a key, and the inks behind another where there is no room for their row)
      const key = g.keys.find((k) => /^Width, /.test(k.name));
      if (narrow && !g.more) { if (key) pops.push(`${device.id} ${tool}: a key for sizes the tool does not have`); continue; }
      if (narrow) {
        if (!key) { pops.push(`${device.id} ${tool}: no key for the sizes`); continue; }
        await press('#draw-bar .draw-more-key', `${tool}, the sizes' key`);
        const o = await look(P);
        const inside = o.keys.filter((k) => k.popped);
        if (!(o.ui.pop === 'more' && inside.length >= 2 && inside.every((k) => k.in && k.hit) && o.keys.every((k) => k.in))) pops.push(`${device.id} ${tool}: the sizes open ${o.ui.pop === 'more'}, ${inside.length} keys in them, ${inside.filter((k) => !k.in || !k.hit).map((k) => `"${k.name}"`).join(' ') || 'none'} out of reach`);
        await press('#draw-bar .draw-more-key', `${tool}, the sizes' key again`);
        const c = await look(P);
        if (c.ui.pop) pops.push(`${device.id} ${tool}: a second press leaves the sizes open`);
        popped++;
        if (g.ui.fit === 'tight') {
          await press('#draw-bar .draw-ink-key', `${tool}, the inks' key`);
          const i = await look(P), sw = i.keys.filter((k) => k.popped);
          if (!(i.ui.pop === 'inks' && sw.length >= 8 && sw.every((k) => k.in && k.hit))) pops.push(`${device.id} ${tool}: the inks open ${i.ui.pop === 'inks'}, ${sw.length} of them, ${sw.filter((k) => !k.in || !k.hit).length} out of reach`);
          await press('#draw-bar .draw-inks [data-ink="c3"]', `${tool}, an ink`);
          const j = await look(P);
          if (!(j.ui.ink === 'c3' && !j.ui.pop)) pops.push(`${device.id} ${tool}: an ink pressed gives ${j.ui.ink}, and its sheet is ${j.ui.pop ? 'open' : 'shut'}`);
          popped++;
        } else if (!g.keys.some((k) => k.name === 'White')) pops.push(`${device.id} ${tool}: where the inks have room for their row, they are not in it`);
      } else if (key) pops.push(`${device.id} ${tool}: a wide window has a key for the sizes`);
    }
    said.push(`${device.id} ${Math.round(under.docH)}/${device.viewport.height}`);
    // The picture alone on the whole screen: the bar is all that stays with it, and where it lay on the picture before it stays where it was. (Until Thu 24 Dec 2026 it lay under the picture on the laptop and the iPad)
    const beside = (await look(P)).bar;
    await press('#full-btn', 'the whole screen');
    const w = await look(P), lost = w.keys.filter((k) => !k.in || !k.hit);
    if (!narrow && (off(w.bar, beside) > 0.6 || w.bar.round !== beside.round)) alone.push(`${device.id}: the bar stood at ${Math.round(beside.l)}, ${Math.round(beside.t)}, its corners ${beside.round} round, and stands at ${Math.round(w.bar.l)}, ${Math.round(w.bar.t)}, ${w.bar.round} round`);
    if (!(w.shown && w.keys.length >= tools.length && lost.length === 0 && w.c2.w >= w.winW - 1)) alone.push(`${device.id}: ${w.shown ? `${lost.length} of ${w.keys.length} keys of the bar out of reach` : 'no bar'}, the picture ${Math.round(w.c2.w)} px wide in a window of ${w.winW}`);
    await P.keyboard.press('Escape'); await waitFrames(P, 3);
    // A line by this device's hand, across the middle of the picture.
    await press('#draw-bar [data-tool="pen"]', 'the pen');
    const g0 = await look(P), m = Math.min(g0.c2.w, g0.c2.h), cx = g0.c2.l + g0.c2.w / 2, cy = g0.c2.t + g0.c2.h / 2;
    const pts = Array.from({ length: 15 }, (_, i) => [cx - 0.14 * m + (0.26 * m * i) / 14, cy - 0.05 * m + 0.05 * m * Math.sin(i / 3)]);
    if (device.touch) {
      await finger('touchStart', [pts[0]]); await waitFrames(P, 2);
      for (const p of pts.slice(1)) { await finger('touchMove', [p]); await waitFrames(P, 1); }
      await finger('touchEnd', []); await waitFrames(P, 3);
    } else {
      await P.mouse.move(pts[0][0], pts[0][1]); await P.mouse.down(); await waitFrames(P, 2);
      for (const p of pts.slice(1)) { await P.mouse.move(p[0], p[1]); await waitFrames(P, 1); }
      await P.mouse.up(); await waitFrames(P, 3);
    }
    const g1 = await look(P);
    await press('#draw-bar [aria-label="Undo"]', 'Undo');
    const g2 = await look(P);
    await press('#draw-bar [aria-label="Redo"]', 'Redo');
    const g3 = await look(P);
    if (!(g1.ui.strokes === g0.ui.strokes + 1 && g1.ink > g0.ink && g1.drawn > 1 && g2.ui.strokes === g0.ui.strokes && g2.ink < g1.ink && g3.ui.strokes === g1.ui.strokes && g3.ink > g2.ink)) {
      lines.push(`${device.id} by ${device.touch ? 'a finger' : 'the mouse'}: ${g0.ui.strokes} lines, then ${g1.ui.strokes}, after Undo ${g2.ui.strokes}, after Redo ${g3.ui.strokes}; ink ${g0.ink}, ${g1.ink}, ${g2.ink}, ${g3.ink}; ${g1.drawn} copies drawn`);
    }
    // The page loaded again, a moment after the line: the drawing is the one he left.
    await P.waitForTimeout(700);
    await P.reload({ waitUntil: 'load' });
    await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && window.orbiflow.draw().on && window.orbiflow.draw().drawn > 0, null, { timeout: 30000 });
    await waitFrames(P, 4);
    const g4 = await look(P);
    if (!(g4.print === 'draw' && g4.ui.strokes === g3.ui.strokes && g4.ui.wheels === g3.ui.wheels && g4.ui.cannons === g3.ui.cannons && g4.ui.tool === 'pen')) kept.push(`${device.id}: ${g3.ui.strokes} lines, ${g3.ui.wheels} wheels, ${g3.ui.cannons} cannons and the pen before; ${g4.ui.strokes}, ${g4.ui.wheels}, ${g4.ui.cannons} and the ${g4.ui.tool} after`);
    await ctx.close();
  }
  ok(bad.length === 0 && screens >= 11 && views >= 66, 'with each of its tools chosen by the hand, every key the bar shows is inside the window and under the hand: on the laptop, the iPad and both phones, in their own windows and in Spacesheep\'s frame, and on both phones on their side',
    bad.length ? bad.slice(0, 6).join('; ') : `(${views} views at ${screens} screens; the smallest key ${least.toFixed(0)} px)`);
  ok(alone.length === 0, 'and with the picture alone on the whole screen, at each of them, the bar is over it, every key of it inside the window and under the hand; on the laptop and the iPad it stands as it stood', alone.slice(0, 6).join('; '));
  ok(small.length === 0, 'on a screen that is touched no key of the bar is under 34 px either way, an ink no more than a tool', small.slice(0, 6).join('; '));
  ok(moved.length === 0, 'the bar takes nothing from the page: the picture and every key of the page stand where they stand under the Clocks and are not covered, and the page is no taller for it, nor taller than a phone\'s window',
    moved.length ? moved.slice(0, 6).join('; ') : `(the page's height under the Clocks, of the window's: ${said.join('; ')})`);
  ok(pops.length === 0 && popped >= 15, 'in a phone\'s window the sizes and a tool\'s counts stand behind one key, and the inks behind another where their row has no room: each opens inside the window with every key of it under the hand, and shuts by its key or by a choice; a wide window has neither key',
    pops.length ? pops.slice(0, 6).join('; ') : `(opened ${popped} times)`);
  ok(lines.length === 0, 'a line drawn across the picture by the device\'s own hand (the mouse; a finger) is one line more, in ink, in every copy; Undo takes it back and Redo brings it again', lines.slice(0, 6).join('; '));
  ok(kept.length === 0, 'the page loaded again a moment later has the same drawing and the same tool', kept.slice(0, 6).join('; '));
  // Draw stands on every pattern round one centre, also where the fluid has no piece and the Clocks do not stand.
  {
    const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), 'k=4.&print=scrolls');
    await rest(P);
    const out = [];
    for (const sig of ['4.', '*5.', '.14.', '*7.', '1.']) {
      await P.evaluate((sig) => { location.hash = `k=${encodeURIComponent(sig)}&print=draw`; }, sig);
      await P.waitForFunction((sig) => { const s = window.orbiflow.state(); return s.print === 'draw' && window.orbiflow.draw().drawn > 0 && !s.moving; }, sig, { timeout: 15000 }).catch(() => null);
      await waitFrames(P, 4);
      const g0 = await look(P), listed = (await state(P)).prints, m = Math.min(g0.c2.w, g0.c2.h), cx = g0.c2.l + g0.c2.w / 2, cy = g0.c2.t + g0.c2.h / 2;
      await P.evaluate(() => window.orbiflow.drawDo('tool', 'pen'));
      await P.mouse.move(cx - 0.2 * m, cy + 0.11 * m); await P.mouse.down(); await waitFrames(P, 2);
      for (let i = 1; i <= 10; i++) { await P.mouse.move(cx - 0.2 * m + 0.03 * m * i, cy + 0.11 * m + 0.012 * m * i); await waitFrames(P, 1); }
      await P.mouse.up(); await waitFrames(P, 3);
      const g1 = await look(P);
      out.push({ sig, well: g0.print === 'draw' && g0.on && g0.drawn > 0 && listed[listed.length - 1] === 'draw' && g1.ui.strokes === g0.ui.strokes + 1 && g1.ink > g0.ink && g1.ui.never > 0 && g1.ui.open === 0 && !g1.ui.solveShown, say: `${sig}: ${g0.print}, ${g0.drawn} copies, the list ends in ${listed[listed.length - 1]}, lines ${g0.ui.strokes} then ${g1.ui.strokes}, ink ${g0.ink} then ${g1.ink}, ${g1.ui.never} cannons that no way closes and ${g1.ui.open} called open, Solve ${g1.ui.solveShown ? 'offered' : 'not offered'}` });
    }
    ok(out.every((o) => o.well), 'Draw is the last print of every pattern round one centre (4•, ∗5•, (14)•, ∗7• and 1•; two of them have no fluid piece and no Clocks): the drawing it comes with is drawn, a line by the mouse is one more, and no Solve is offered where no way closes', out.map((o) => o.say).join('; '));
    await ctx.close();
  }
  ok(errors.length === err0, 'and nothing is logged', errors.slice(err0, err0 + 3).join(' | '));
}, 30);
