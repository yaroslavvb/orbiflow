import { section, errors, ok, waitFrames, open, rest } from '../harness.mjs';
import { holdBook } from '../helpers/famous-still.mjs';

// His voice notes of Thu 10 Dec 2026, 17:28:11, 17:29:23, 17:31:43, and of Fri 11 Dec, 10:15:31, 10:18:33 and
// 10:20:18: six suggestions about the interface, each read here on the page as shipped (the other sections open the
// page with Unfold's two presses kept apart, `opt=unfold.through:0`; this one passes `shipped`).
section('his notes of Thu 10 Dec 2026, 17:28 to 17:31, and of Fri 11 Dec, 10:15 to 10:20 ("To unfold and tile, it requires two presses of a button. Make it so that it\'s just a single press"; "if an orbifold has no adjustable parameter, the cut button should look grayed out ... a message, something like no adjustable parameters"; "Instead of using a dot ... make the other ones a little bit less prominent"; "the swipe down should go up a level of catalog and swipe up again should dismiss it"; "swiping up should bring me back to the original ... I was looking at"; "just highlight the mirror or the rotation generator. Don\'t draw the extra arrows"): one press of Unfold goes through the tile to the pattern; the scissors of a rigid surface are gray and say why; the catalog marks its storied groups without dots; a swipe down in the catalog goes up a level and a swipe up comes back; a generator is drawn as its line or its centre alone', async () => {
  const err0 = errors.length;
  const desk = { viewport: { width: 1100, height: 800 }, colorScheme: 'dark' };

  // ---- Unfold: one press, a rest at the tile, the pattern; a press on the way stops it
  let { ctx: xc, page: P } = await open(desk, 'k=2222&tab=surface&sv=figure', true, true, false, { shipped: true });
  const us = () => P.evaluate(() => { const u = window.orbiflow.unfold.state(); return { open: u.open, j: u.j, stop: u.stop, playing: u.playing, holding: u.holding, resting: u.resting, through: u.through, next: u.next, plays: u.plays, shown: u.shown, copies: u.copies }; });
  await P.waitForFunction(() => !!document.getElementById('unf-open') && !document.getElementById('unf-open').hidden);
  const t0 = Date.now();
  await P.click('#unf-open');
  const rested = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && u.resting && u.stop === 'tile'; }, null, { timeout: 25000 }).then(() => true, () => false);
  const r1 = await us(), tRest = Date.now() - t0;
  const ended = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && !u.playing && !u.holding && u.stop === 'pattern'; }, null, { timeout: 40000 }).then(() => true, () => false);
  const r2 = await us(), tEnd = Date.now() - t0, addr = await P.evaluate(() => window.orbiflow.state().address);
  ok(rested && r1.through && !r1.playing && r1.holding && r1.next === 'Pause' && ended && r2.plays === 2 && r2.shown === r2.copies && r2.copies > 4 && /(^|&)unf=1(&|$)/.test(addr),
    'one press of Unfold on 2222 unfolds the surface to its tile, rests there with the key still Pause, and goes on by itself to the pattern: nothing is pressed a second time',
    `(at the tile after ${(tRest / 1000).toFixed(1)} s, the key "${r1.next}"; the pattern after ${(tEnd / 1000).toFixed(1)} s, ${r2.plays} legs played, ${r2.shown} of ${r2.copies} copies; ${addr})`);
  // (the rest is not a second's worth of nothing: the address waits for the end, and the picture stands at the tile)
  ok(tEnd - tRest > 900 && Math.abs(r1.j - (await P.evaluate(() => window.orbiflow.unfold.state().a))) < 1e-6, 'the rest at the tile is a rest: the picture stands at the tile for most of a second before the copies come', `(${((tEnd - tRest) / 1000).toFixed(1)} s from the rest's beginning to the pattern)`);
  // again from the surface; this time the key is pressed in the rest: it stops there, and a press more goes on
  await P.evaluate(() => window.orbiflow.unfold.to(0)); await waitFrames(P, 3);
  await P.click('#unf-next');
  await P.waitForFunction(() => window.orbiflow.unfold.state().resting, null, { timeout: 25000 }).catch(() => null);
  await P.click('#unf-next'); await waitFrames(P, 3);
  const s1 = await us();
  await P.waitForTimeout(1500);
  const s2 = await us();
  await P.click('#unf-next');
  const went = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return !u.playing && !u.holding && u.stop === 'pattern'; }, null, { timeout: 30000 }).then(() => true, () => false);
  ok(!s1.playing && !s1.holding && !s1.resting && s1.stop === 'tile' && s1.next === 'Tile' && s2.stop === 'tile' && !s2.playing && went,
    'a press in the rest stops the journey at the tile, where it stays; the key is then Tile, and a press more makes the pattern',
    `(after the press: at the ${s1.stop}, the key "${s1.next}"; a second and a half on: at the ${s2.stop}; then the pattern ${went})`);
  // a press while a leg is under way stops it where it is, as before
  await P.evaluate(() => window.orbiflow.unfold.to(0)); await waitFrames(P, 3);
  await P.click('#unf-next'); await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.playing && u.j > 0.08; }, null, { timeout: 15000 }).catch(() => null);
  await P.click('#unf-next'); await waitFrames(P, 4);
  const m1 = await us(); await P.waitForTimeout(1300); const m2 = await us();
  ok(!m1.playing && !m1.holding && m1.j > 0.05 && m1.j < 0.49 && Math.abs(m2.j - m1.j) < 1e-9, 'a press while the surface is unfolding stops it where it is, and nothing goes on behind it', `(stopped at ${m1.j.toFixed(3)} of the way; ${m2.j.toFixed(3)} a second later)`);
  await xc.close();
  // the same under a finger, on a phone, on a surface of the hyperbolic plane: one tap
  ({ ctx: xc, page: P } = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' }, 'k=237&tab=surface&sv=figure', true, true, false, { shipped: true }));
  await rest(P);
  await P.tap('#unf-open');
  const hRest = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && u.resting && u.stop === 'tile'; }, null, { timeout: 40000 }).then(() => true, () => false);
  const hEnd = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && !u.playing && !u.holding && u.stop === 'pattern'; }, null, { timeout: 60000 }).then(() => true, () => false);
  const k2 = await us();
  ok(hRest && hEnd && k2.plays >= 2 && k2.shown === k2.copies && k2.copies > 4, 'on a phone one tap of Unfold takes 237, a pillow of the hyperbolic plane, through its tile to its pattern too', `(rested at the tile ${hRest}; ${k2.plays} legs; ${k2.shown} of ${k2.copies} copies)`);
  await xc.close();

  // ---- the scissors of a surface with nothing to cut and nothing to adjust
  ({ ctx: xc, page: P } = await open(desk, 'k=*642&tab=surface', true, true));
  const dec = () => P.evaluate(() => {
    const b = document.getElementById('dec'), n = document.getElementById('key-note'), cs = getComputedStyle(b), r = b.getBoundingClientRect(), nr = n ? n.getBoundingClientRect() : null;
    const on = nr ? [...document.querySelectorAll('button, input')].filter((e) => { const k = e.getBoundingClientRect(); return e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && k.width > 3 && k.left < nr.right - 1 && k.right > nr.left + 1 && k.top < nr.bottom - 1 && k.bottom > nr.top + 1; }).map((e) => e.id || e.className) : [];
    return { none: b.dataset.none, off: b.getAttribute('aria-disabled'), pressed: b.getAttribute('aria-pressed'), opacity: Number(cs.opacity), title: b.title, seen: b.checkVisibility({ visibilityProperty: true }), dec: !!window.orbiflow.state().dec,
      note: n ? { text: n.textContent, lit: n.dataset.on, opacity: Number(getComputedStyle(n).opacity), gap: Math.max(r.top - nr.bottom, nr.top - r.bottom), on, inside: nr.left >= 0 && nr.top >= 0 && nr.right <= innerWidth && nr.bottom <= innerHeight, right: Math.abs(nr.right - r.right) } : null };
  });
  const d0 = await dec();
  await P.evaluate(() => document.getElementById('dec').click()); await P.waitForTimeout(350);
  const d1 = await dec();
  await P.waitForTimeout(2600);
  const d2 = await dec();
  ok(d0.seen && d0.none === '1' && d0.off === 'true' && d0.opacity < 0.5 && /^No adjustable parameters/.test(d0.title) && !d0.dec && !d0.note,
    '∗642 is one pair of pants, with nothing to cut and nothing to adjust: its scissors are gray', `(opacity ${d0.opacity}; "${d0.title}")`);
  ok(!d1.dec && d1.pressed === 'false' && !!d1.note && d1.note.text === 'No adjustable parameters' && d1.note.on.length === 0 && d1.note.lit === '1' && d1.note.opacity > 0.9 && d1.note.gap >= 0 && d1.note.gap < 60 && d1.note.inside && d1.note.right < 2 && !!d2.note && d2.note.lit === '0' && d2.note.opacity < 0.05,
    'a press on them opens nothing and says "No adjustable parameters" in a few words beside the key, on no other key and inside the window, which go away by themselves',
    d1.note ? `("${d1.note.text}", opacity ${d1.note.opacity.toFixed(2)}, ${d1.note.gap.toFixed(0)} px from the key, on ${d1.note.on.join(', ') || 'no key'}; two and a half seconds on: opacity ${d2.note ? d2.note.opacity.toFixed(2) : '?'})` : '(no words)');
  // (one press of the hand is one dead press to the telemetry, by the key's own reason. It was two: 'disabled' at the
  //  pointer's lift, and 'rigid' at the click, which a key that is only aria-disabled still gets.)
  const dkb = await P.evaluate(() => {
    window.__decGot = [];
    window.addEventListener('orbiflow:ui-noop', (ev) => window.__decGot.push(ev.detail.control + ':' + ev.detail.reason));
    const r = document.getElementById('dec').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await P.mouse.click(dkb.x, dkb.y); await P.waitForTimeout(120);
  const dGot = await P.evaluate(() => window.__decGot.slice());
  ok(dGot.length === 1 && dGot[0] === 'dec:rigid', 'a press of the hand on the gray scissors is one dead press to the telemetry, and its reason is the key\'s own', `(heard: ${dGot.join(' ') || 'nothing'})`);
  // scissors that are on (the bench was open when the surface came) can still be put away
  await P.evaluate(() => window.orbiflow.setDecompose(true)); await waitFrames(P, 3);
  const d3 = await dec();
  await P.evaluate(() => document.getElementById('dec').click()); await waitFrames(P, 3);
  const d4 = await dec();
  ok(d3.dec && d3.pressed === 'true' && d3.opacity > 0.9 && d3.off === 'false' && !d4.dec && d4.off === 'true', 'scissors that are on keep their look there and are no key that is off, and a press puts them away', `(on: opacity ${d3.opacity}, off to a reader ${d3.off}; after the press: on ${d4.dec}, off to a reader ${d4.off})`);
  // and where there is something to cut or to adjust they are as they were
  const kinds = [];
  for (const [sig, want] of [['3333', '0'], ['2222', '0'], ['o', '0'], ['*532', '1'], ['237', '1'], ['oo', '0'], ['*2222', '0'], ['5.', '1']]) {
    await P.fill('#custom-in', sig).catch(() => null);
    await P.waitForFunction((s) => window.orbiflow.state().sig.replace(/∗/g, '*').replace(/•/g, '.') === s, sig, { timeout: 8000 }).catch(() => null);
    await waitFrames(P, 3);
    const d = await dec();
    kinds.push({ sig, want, none: d.none, opacity: d.opacity });
  }
  ok(kinds.every((k) => k.none === k.want && (k.want === '1' ? k.opacity < 0.5 : k.opacity > 0.9)),
    'gray on the rigid ones (∗532, 237, a rosette), as they were on what can be cut or adjusted (3333, 2222, the torus, two handles, ∗2222)', `(${kinds.map((k) => `${k.sig}: ${k.none === '1' ? 'gray' : 'plain'}`).join(', ')})`);
  await xc.close();

  // ---- the catalog: no dots; the groups without a history a little quieter
  ({ ctx: xc, page: P } = await open(desk, 'k=*642&print=jets', true, true));
  await P.click('#famous-key'); await P.waitForFunction(() => window.orbiflow.famous.state().open); await waitFrames(P, 4);
  const marksIn = (pg) => pg.evaluate(() => {
    const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    const lum = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
    const parse = (s) => { const m = /rgba?\(([^)]+)\)/.exec(s || ''); if (!m) return null; const p = m[1].split(/[,/ ]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
    // (a key's face: the two ends of its gradient, or its one colour)
    const faces = (el) => { const cs = getComputedStyle(el), out = [], re = /rgba?\([^)]+\)/g; let m; while ((m = re.exec(cs.backgroundImage))) out.push(parse(m[0])); if (!out.length) out.push(parse(cs.backgroundColor)); return out.filter((x) => x && x.a > 0.5); };
    return [...document.querySelectorAll('#famous .famous-mini, #famous .famous-tile')].filter((b) => b.dataset.live === '1' && b.getAttribute('aria-current') !== 'true').map((b) => {
      const cs = getComputedStyle(b), af = getComputedStyle(b, '::after'), ink = parse(cs.color), li = lum(ink);
      let c = 99;
      for (const f of faces(b)) { const lf = lum(f); c = Math.min(c, (Math.max(li, lf) + 0.05) / (Math.min(li, lf) + 0.05)); }
      return { story: b.dataset.story === '1', alpha: ink.a, ink: li, contrast: c, weight: Number(cs.fontWeight), hue: cs.getPropertyValue('--h').trim(), dot: af.content !== 'none' && af.content !== 'normal' && af.content !== '' };
    });
  });
  // (the lifted ink against the plain ink of a key of the same hue: brighter by night, darker by day)
  const told = (L, night) => {
    const a = L.filter((x) => x.story), b = L.filter((x) => !x.story);
    const lifted = a.filter((x) => { const q = b.find((y) => y.hue === x.hue); return !q || (night ? x.ink > q.ink + 0.02 : x.ink < q.ink - 0.004); }).length;
    return { a, b, lifted, least: L.length ? Math.min(...L.map((x) => x.contrast)) : 0, leastPlain: b.length ? Math.min(...b.map((x) => x.contrast)) : 0,
      ok: a.length >= 3 && b.length >= 3 && L.every((x) => !x.dot && x.alpha > 0.99 && x.contrast >= 4.5) && a.every((x) => x.weight >= 700) && b.every((x) => x.weight <= 520) && lifted === a.length };
  };
  // (the short book first, which a press opens since Sun 20 Dec 2026; then the whole one, its kinds and an open bag of it)
  const books = async (pg) => {
    const s = await marksIn(pg);
    await pg.evaluate(() => window.orbiflow.famous.open()); await waitFrames(pg, 6);
    const k = await marksIn(pg);
    await pg.evaluate(() => window.orbiflow.famous.go('hyperbolic-triangles')); await waitFrames(pg, 6);
    return [s, k, await marksIn(pg)];
  };
  const [S, K, T] = (await books(P)).map((l) => told(l, true));
  // (and by day)
  const { ctx: lc, page: LP } = await open({ viewport: { width: 1100, height: 800 }, colorScheme: 'light' }, 'k=*642&print=jets&theme=light', true, true);
  await LP.click('#famous-key'); await LP.waitForFunction(() => window.orbiflow.famous.state().open); await waitFrames(LP, 4);
  const [DS, DK, DT] = (await books(LP)).map((l) => told(l, false));
  await lc.close();
  const two = (v) => v.toFixed(2);
  ok(S.ok && DS.ok && K.ok && T.ok && DK.ok && DT.ok, 'in the catalog no key has a dot; a group whose card has a history has its sign in a lifted ink (brighter by night, darker by day) and a heavy hand, and the others have the ink every sign had in a thinner hand; no sign is faded, and each reads at 4.5 to 1 or better against its own key, on the kinds, in an open bag and in the short book, by night and by day',
    `(by night, the short book: ${S.a.length} with a history, ${S.b.length} without, the least contrast ${two(S.least)}; the kinds: ${K.a.length} with a history, ${K.b.length} without, the least contrast ${two(K.least)}; the triangles: ${T.a.length} and ${T.b.length}, ${two(T.least)}; by day: ${DS.a.length} and ${DS.b.length}, ${two(DS.least)}; ${DK.a.length} and ${DK.b.length}, ${two(DK.least)}; ${DT.a.length} and ${DT.b.length}, ${two(DT.least)}; weights ${K.a[0] ? K.a[0].weight : '?'} and ${K.b[0] ? K.b[0].weight : '?'})`);

  // ---- the catalog: two fingers down on a trackpad go up a level, up comes back; the tail of a swipe is no second swipe
  const fs = () => P.evaluate(() => { const s = window.orbiflow.famous.state(); return { open: s.open, level: s.level, cat: s.cat, cameFrom: s.cameFrom, downTo: s.downTo, sliding: s.slide.on, zoom: window.orbiflow.state().zoom }; });
  const box = await P.evaluate(() => { const r = document.querySelector('#famous .famous-sheet').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  // (a trackpad's stream: whole pixels, a little of it across, sixty to the second; `n` events of `dy` each. Each event says when it was made, a sixtieth of a second after the one before, however long the browser takes to hand it over: told the machine's
  //  own time one swipe with its tail was two on a busy one, with a wait of a tenth of a second somewhere in it, and put the sheet away. So was a finger's quick swipe a slow one, below. One run in five or so, on every tree and machine, until Thu 31 Dec 2026)
  const handAt = (ms = 0) => { const t0 = Date.now() + ms; return (i) => (t0 + 16 * i) / 1000; };
  const wheelCdp = await xc.newCDPSession(P);
  const pad = async (dy, n = 6) => { await P.mouse.move(box.x, box.y); const at = handAt(); for (let i = 0; i < n; i++) { await wheelCdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: box.x, y: box.y, deltaX: 0.5, deltaY: dy, timestamp: at(i) }); await P.waitForTimeout(16); } };
  const calm = async () => { await P.waitForFunction(() => !window.orbiflow.famous.state().slide.on, null, { timeout: 5000 }).catch(() => null); await P.waitForTimeout(320); };
  const w0 = await fs();
  await pad(-24); await calm();
  const w1 = await fs();
  await pad(24); await calm();
  const w2 = await fs();
  ok(w0.level === 1 && w0.cat === 'hyperbolic-triangles' && w1.open && w1.level === 0 && w1.cameFrom === 'hyperbolic-triangles' && w2.level === 1 && w2.cat === 'hyperbolic-triangles' && w2.cameFrom === null,
    'in an open bag two fingers down on a trackpad go up a level, to the kinds, as a finger\'s pull does; two fingers up then bring back the bag one was looking at',
    `(${w0.cat} → level ${w1.level}, from ${w1.cameFrom} → level ${w2.level}, ${w2.cat})`);
  // one long swipe with its tail (forty events going on for half a second and more) is one step
  await pad(-30, 40); await calm();
  const w3 = await fs();
  ok(w3.open && w3.level === 0, 'a swipe down with a long tail is one step up, not two: the sheet is still open, on the kinds', `(open ${w3.open}, level ${w3.level})`);
  // a mouse's wheel is no swipe (its notches as Chrome on a Mac tells of them: 4 px, and one notch in the old count)
  const notches = (dir) => P.evaluate(async ([x, y, dir]) => {
    const el = document.elementFromPoint(x, y);
    for (let i = 0; i < 4; i++) {
      const e = new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: x, clientY: y, deltaX: 0, deltaY: dir * 4, deltaMode: 0 });
      Object.defineProperty(e, 'wheelDeltaY', { value: -dir * 120 }); Object.defineProperty(e, 'wheelDeltaX', { value: 0 });
      el.dispatchEvent(e);
      await new Promise((r) => setTimeout(r, 34));
    }
  }, [box.x, box.y, dir]);
  await P.waitForTimeout(400);
  await notches(1); await calm();
  const w4 = await fs();
  await notches(-1); await calm();
  const w4b = await fs();
  ok(w4.open && w4.level === 0 && w4b.open && w4b.level === 0, 'a mouse\'s wheel there is no swipe: its notches, either way, change no level and put nothing away', `(away from the hand: open ${w4.open}, level ${w4.level}; towards it: open ${w4b.open}, level ${w4b.level})`);
  // from the kinds two fingers down put the sheet away, and the swipe's tail does not reach the picture under it
  await pad(-24, 30); await P.waitForTimeout(500);
  const w5 = await fs();
  ok(!w5.open && Math.abs(w5.zoom - w0.zoom) < 1e-9, 'from the kinds two fingers down put the sheet away, as a finger\'s pull does, and what is left of the swipe does not zoom the picture under it', `(open ${w5.open}; zoom ${w5.zoom})`);
  await xc.close();

  // ---- the same under a finger, on a tablet: a pull down, then a swipe up
  const pad10 = { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, hasTouch: true, colorScheme: 'dark' };
  ({ ctx: xc, page: P } = await open(pad10, 'k=3333&print=jets', true, true));
  // (the whole book, by a hold on its key: the kinds and their bags are in that one alone since Sun 20 Dec 2026, his note of 11:43)
  await holdBook(P);
  const cdp = await xc.newCDPSession(P);
  const sheet = await P.evaluate(() => { const r = document.querySelector('#famous .famous-sheet').getBoundingClientRect(); return { x: r.left + r.width / 2, top: r.top, h: r.height }; });
  const finger = async (y0, y1) => {
    const pt = (y) => [{ x: Math.round(sheet.x), y: Math.round(y), id: 1, radiusX: 4, radiusY: 4, force: 1 }], at = handAt();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(y0), timestamp: at(0) });
    for (let i = 1; i <= 10; i++) { await P.waitForTimeout(16); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(y0 + ((y1 - y0) * i) / 10), timestamp: at(i) }); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: at(11) });
    await P.waitForFunction(() => !window.orbiflow.famous.state().slide.on, null, { timeout: 5000 }).catch(() => null); await P.waitForTimeout(300);
  };
  // (a swipe is told by its pace, which is that of the hand: until Thu 31 Dec 2026 the page took the times at which it came to hear of it,
  //  src/famous.js, and three tries that this had did not always do on a busy machine. One does now)
  const swiped = async (y0, y1) => { await finger(y0, y1); return fs(); };
  const f0 = await fs();
  const f1 = await swiped(sheet.top + 0.7 * sheet.h, sheet.top + 0.25 * sheet.h);
  const f2 = await swiped(sheet.top + 0.3 * sheet.h, sheet.top + 0.85 * sheet.h);
  const f3 = await swiped(sheet.top + 0.7 * sheet.h, sheet.top + 0.25 * sheet.h);
  ok(f0.level === 0 && !!f0.downTo && f1.level === 1 && f1.cat === f0.downTo && f2.level === 0 && f2.cameFrom === f1.cat && f3.level === 1 && f3.cat === f1.cat,
    'under a finger: on the kinds a swipe up goes down into the bag of the group on the page; a pull down comes up to the kinds; and a swipe up brings that bag back',
    `(the kinds → ${f1.cat} → level ${f2.level}, from ${f2.cameFrom} → ${f3.cat})`);
  await cdp.detach().catch(() => null);
  await xc.close();

  // ---- Time + Color: a generator under the pointer is its own line, or its own centre, and (since his note of Sat 12 Dec
  // 2026, 21:50: "I also want to highlight all the copies of the generators") that line or centre's copies: nothing is
  // filled, and no arrow goes from one place to another
  ({ ctx: xc, page: P } = await open({ viewport: { width: 1280, height: 800 }, colorScheme: 'dark' }, 'k=*632&print=jets', true, true));
  const drawn = () => P.evaluate(() => {
    const c = document.getElementById('tc-over'), o = window.orbiflow.tc().over;
    if (!c || c.hidden || !c.width) return { on: o.on, type: o.type, n: 0, box: null, total: 0 };
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    // (the inked places that hang together, each with its box in px of the page; and the widest square that is inked all
    // over, which a line or a mark has none of beyond its own width)
    const W = c.width, H = c.height, k = W / c.clientWidth, on = new Uint8Array(W * H), run = new Uint16Array(W * H), boxes = [];
    let n = 0, solid = 0;
    for (let i = 0; i < W * H; i++) if (d[4 * i + 3] > 40) { on[i] = 1; n++; }
    for (let y = 1; y < H; y++) for (let x = 1; x < W; x++) { const i = y * W + x; if (on[i]) { run[i] = 1 + Math.min(run[i - 1], run[i - W], run[i - W - 1]); if (run[i] > solid) solid = run[i]; } }
    const seen = new Uint8Array(W * H), todo = [];
    for (let s = 0; s < W * H; s++) {
      if (!on[s] || seen[s]) continue;
      let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1; todo.push(s); seen[s] = 1;
      while (todo.length) {
        const i = todo.pop(), x = i % W, y = (i - x) / W;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const j = Y * W + X; if (on[j] && !seen[j]) { seen[j] = 1; todo.push(j); } }
      }
      boxes.push([(x1 - x0 + 1) / k, (y1 - y0 + 1) / k]);
    }
    return { on: o.on, type: o.type, n, total: W * H, solid: solid / k, boxes, copies: o.copies, dpr: k };
  });
  const openCard = async () => { await P.click('#print-tc'); await waitFrames(P, 6); };
  await openCard();
  await P.hover('.tc-gen[data-gen="1"] .tc-name'); await waitFrames(P, 6);
  const g1 = await drawn();
  // (lines three and one and a half px wide with their halos, six and three and a half px in all: where many of them
  // cross at a corner of order six they ink a square a little larger. The piece and its copy, filled, were 60 px and more.)
  ok(g1.on && g1.type === 'mirror' && g1.n > 400 && g1.copies && g1.copies.lines >= 5 && g1.solid < 24, 'on ∗632 a mirror under the pointer is drawn as its own line across the picture with its copies, and nothing is filled: no piece, no copy of it, no arrow', `(${g1.copies ? g1.copies.lines : '-'} copies; ${(100 * g1.n / g1.total).toFixed(2)} in a hundred of the canvas; the widest inked square ${g1.solid.toFixed(0)} px)`);
  await P.fill('#custom-in', '333').catch(() => null);
  await P.waitForFunction(() => window.orbiflow.state().sig === '333', null, { timeout: 8000 }).catch(() => null); await waitFrames(P, 4);
  if (!(await P.evaluate(() => window.orbiflow.tc().card.open))) await openCard();
  await P.hover('.tc-gen[data-gen="0"] .tc-name'); await waitFrames(P, 6);
  const g2 = await drawn();
  // (his notes of Fri 11 Dec 2026, 15:37 and 18:26, replaced the dot in a ring by the crystallographic mark of the
  // turn's order: with tails until Mon 28 Dec, 37 px across with its halo on 333, where the dot in its ring was within
  // 34, and since then with nothing on without. What this check asks is what he asked on the 10th and still wants: the
  // centres alone, its own and since the 12th its copies', nothing drawn across the picture. The mark's shape and its
  // tails in colors are checked in the section of those notes.)
  // (within 44 until Mon 28 Dec 2026, when the marks became twice as large: a lit one of the largest is 45 px across here, and a line of copies would be hundreds)
  ok(g2.on && g2.type === 'turn' && g2.n > 100 && g2.copies && g2.copies.marks >= 4 && g2.boxes.length === 1 + g2.copies.marks && g2.boxes.every((q) => q[0] <= 60 && q[1] <= 60), 'on 333 a rotation under the pointer is drawn as its centre and its copies\' centres alone: the mark of its order, each of them within 60 px', `(${g2.boxes.length} marks, the largest ${Math.round(Math.max(...g2.boxes.flat()))} px across; ${g2.copies ? g2.copies.marks : '-'} copies)`);
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
  await xc.close();
}, 16);
