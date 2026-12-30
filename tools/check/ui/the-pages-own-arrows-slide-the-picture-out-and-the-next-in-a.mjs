import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, ok, waitFrames, openBare, state, rest } from '../harness.mjs';

section('his note of Sun 6 Dec 2026, 16:22: the page\'s own arrows slide the picture out and the next in; a sweep across the page\'s head does the same', async () => {
  const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true };
  const warm = async (pg) => { await pg.evaluate(() => window.orbiflow.famous.tree()); await pg.waitForFunction(() => { const w = window.orbiflow.famous.where(); return w && w.n > 10; }); await waitFrames(pg, 2); };
  const over = async (pg) => { await pg.waitForFunction(() => !window.orbiflow.famous.sliding().on, null, { timeout: 5000 }); await waitFrames(pg, 2); };
  // (do `act` in the page and watch the picture frame by frame until the slide is over)
  const watch = (pg, act) => pg.evaluate(async (act) => {
    const slot = document.getElementById('slot-main'), win = document.getElementById('win'), g = document.getElementById('orbiflow-slide-blur-g'), W = slot.clientWidth, out = [];
    const home = slot.getBoundingClientRect().left;
    // (the two arrows after the title are gone, his word of Fri 11 Dec 2026, 18:10: a step is an arrow key's)
    const key = act === 'next' ? 'ArrowRight' : act === 'prev' ? 'ArrowLeft' : act;
    if (key) document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    for (let k = 0; k < 120; k++) {
      const s = window.orbiflow.famous.sliding();
      out.push({ on: s.on, x: slot.getBoundingClientRect().left - home, sig: window.orbiflow.state().sig, opacity: parseFloat(getComputedStyle(slot).opacity || '1'), filt: slot.style.filter, clip: win.hasAttribute('data-sliding') && getComputedStyle(win).overflow === 'hidden' });
      if (k > 2 && !s.on) break;
      await new Promise((r) => requestAnimationFrame(r));
    }
    return { W, out, n: window.orbiflow.famous.sliding().n, rest: { x: slot.getBoundingClientRect().left - home, transform: slot.style.transform, filter: slot.style.filter, opacity: slot.style.opacity, clip: win.hasAttribute('data-sliding'), sigma: g ? g.getAttribute('stdDeviation') : '0 0', sig: window.orbiflow.state().sig, where: window.orbiflow.famous.where() } };
  }, act);
  for (const [what, view] of [['a phone', phone], ['a desk', { viewport: { width: 1280, height: 860 } }]]) {
    const { ctx: xc, page: P } = await openBare(view, 'k=333&print=chain');
    await rest(P); await warm(P);
    const w0 = await P.evaluate(() => window.orbiflow.famous.where());
    let w = await watch(P, 'next'), mv = w.out.filter((f) => f.on);
    const outs = mv.filter((f) => f.sig === '333'), ins = mv.filter((f) => f.sig !== '333');
    const firstIn = ins[0], lastOut = outs[outs.length - 1];
    ok(mv.length >= 10 && outs.length >= 4 && ins.length >= 4 && outs.every((f, i) => f.x <= 0.5 && (i === 0 || f.x <= outs[i - 1].x + 0.5)) && lastOut.x < -0.55 * w.W && firstIn.x > 0.35 * w.W && ins.every((f, i) => f.x >= -0.5 && (i === 0 || f.x <= ins[i - 1].x + 0.5)) && w.rest.sig !== '333' && w.rest.where.at === w0.at + 1,
      `${what}: the right arrow key slides the picture out to the left, and the next famous orbifold comes in from the right ("this nice, smooth sliding motion ... the entire thing sliding to the next")`, `(${outs.length} frames out to ${Math.round(lastOut.x)} px, ${ins.length} in from ${Math.round(firstIn.x)}; the picture ${w.W} px; ${w.rest.sig})`);
    ok(new Set(mv.map((f) => f.sig)).size === 2 && mv.findIndex((f) => f.sig !== '333') === outs.length, 'the picture is changed once, while it is out of sight, and not before');
    const minOp = Math.min(...mv.map((f) => f.opacity));
    ok(minOp < 0.9 && mv.every((f) => !f.filt) && w.rest.opacity === '', 'it glides smoothly via compositor-only transform and opacity without expensive SVG blur stalls', `(min opacity ${minOp.toFixed(2)})`);
    ok(mv.every((f) => f.clip) && Math.abs(w.rest.x) < 0.6 && w.rest.transform === '' && w.rest.filter === '' && !w.rest.clip, 'nothing of it shows outside its box on the way, and at the end it stands in place, sharp', `(${w.rest.x.toFixed(1)} px off)`);
    w = await watch(P, 'prev'); mv = w.out.filter((f) => f.on);
    ok(mv.length >= 10 && Math.max(...mv.filter((f) => f.sig !== '333').map((f) => f.x)) > 0.55 * w.W && Math.min(...mv.filter((f) => f.sig === '333').map((f) => f.x)) < -0.35 * w.W && w.rest.sig === '333', 'the left arrow key slides it out to the right, and the one before comes in from the left');
    const n0 = w.n;
    w = await watch(P, 'ArrowRight');
    ok(w.n === n0 + 1 && w.out.filter((f) => f.on).length >= 10 && w.rest.sig !== '333', 'and so it does again, from the one before');
    await over(P);
    // -- a step while a slide still goes: both are made at once
    const sA = (await state(P)).sig, atA = (await P.evaluate(() => window.orbiflow.famous.where())).at;
    const fast = await P.evaluate(async () => { const step = () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); step(); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); const mid = window.orbiflow.state().sig; step(); const s = window.orbiflow.famous.sliding(); return { mid, on: s.on, x: s.x, sig: window.orbiflow.state().sig, at: window.orbiflow.famous.where().at, clip: document.getElementById('win').hasAttribute('data-sliding') }; });
    ok(fast.mid === sA && !fast.on && fast.x === 0 && !fast.clip && fast.sig !== sA && fast.at === atA + 2, 'a second press while the slide still goes ends it at once, two on and in place: a held key leafs through as fast as it did', `(${sA} → ${fast.sig})`);
    // -- the hook the other checks use steps at once
    const hook = await P.evaluate(() => { const a = window.orbiflow.state().sig; window.orbiflow.famous.walk(-1); return { a, b: window.orbiflow.state().sig, on: window.orbiflow.famous.sliding().on }; });
    ok(hook.a !== hook.b && !hook.on, 'a step the page makes for itself (fn.famous.walk) is made at once, without a slide');
    await xc.close();
  }
  { // -- a sweep across the head
    const { ctx: xc, page: P } = await openBare(phone, 'k=333&print=chain');
    await rest(P); await warm(P);
    const cdp = await xc.newCDPSession(P);
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: Math.round(x), y: Math.round(y), id: 1 }] });
    const sweep = async (x, y, dx, dy = 0, n = 5, ms = 14) => { await touch('touchStart', x, y); for (let i = 1; i <= n; i++) { await touch('touchMove', x + (dx * i) / n, y + (dy * i) / n); await P.waitForTimeout(ms); } await touch('touchEnd'); await P.waitForTimeout(40); };
    const head = await P.evaluate(() => { const t = document.querySelector('.title-row h1').getBoundingClientRect(), p = document.getElementById('stage2').getBoundingClientRect(); return { x: t.left + 120, y: t.top + t.height / 2, px: p.left + p.width / 2, py: p.top + p.height / 2 }; });
    const sl = () => P.evaluate(() => ({ ...window.orbiflow.famous.sliding(), sig: window.orbiflow.state().sig, at: window.orbiflow.famous.where().at }));
    const a0 = await sl(), w0 = await P.evaluate(() => window.orbiflow.famous.where());
    await sweep(head.x + 60, head.y, -130);
    const mid = await sl(); await over(P); const a1 = await sl();
    ok(mid.on && a1.n === a0.n + 1 && a1.swept === a0.swept + 1 && a1.at === w0.at + 1 && a1.sig !== a0.sig, 'a finger swept to the left across the title\'s line goes to the next famous orbifold, with the slide ("maybe the swipe motion should also work")', `(${a0.sig} → ${a1.sig})`);
    await sweep(head.x - 60, head.y, 130);
    await over(P); const a2 = await sl();
    ok(a2.sig === a0.sig && a2.swept === a1.swept + 1, 'swept to the right, to the one before');
    // (steep: more than 0.85 of its length down, since main's ace76304; 0.6 until then, and 110 px down was steep)
    await sweep(head.x, head.y, 30); await sweep(head.x + 60, head.y, -130, 150); await sweep(head.x + 60, head.y, -130, 0, 6, 170);
    await over(P); const a3 = await sl();
    ok(a3.sig === a0.sig && a3.swept === a2.swept, 'a short one, a steep one and a slow one do nothing');
    await sweep(head.px + 60, head.py, -130);
    await rest(P); const a4 = await sl();
    ok(a4.sig === a0.sig && a4.swept === a2.swept && a4.n === a2.n, 'a sweep across the picture is the pattern\'s own, as it was: no step');
    await xc.close();
  }
  { // -- where less motion is asked for: no slide
    const { ctx: rc, page: Q } = await openBare({ ...phone, reducedMotion: 'reduce' }, 'k=333&print=chain');
    await rest(Q); await warm(Q);
    const w2 = await watch(Q, 'next');
    ok(w2.out.every((f) => !f.on && Math.abs(f.x) < 0.6) && w2.rest.sig !== '333' && w2.n === 0, 'where less motion is asked for the next is there at once: no slide');
    await rc.close();
  }
}, 8);

// (`QUEUE.md`, item 72, met in the night of Mon 28 Dec 2026.) The next surface comes while the board is a whole width out, the bar over it changes its height then, and the panes read their places anew. Until Tue 29 Dec 2026 they kept what
// they read there: the figure stood 180 px beside its place next to the controls, 7 % too large in the laptop's window inside Spacesheep's frame, 3 to 17 % too small on the Pixel 10, and leapt to its own as a hand came down.
section('an arrow through the book brings a figure to the place and the size that its own address gives it, on each of his screens', async () => {
  /** Where the page takes the Surface and the Pattern to stand, beside where they do, px; how large the figure is, and how far it is put aside for the controls. */
  const stands = (pg) => pg.evaluate(() => {
    const { stage, disc } = window.orbiflow, off = (its, id) => Math.round(its.rect().left - document.getElementById(id).getBoundingClientRect().left);
    return { sig: window.orbiflow.state().sig, radius: Math.round(stage.figurePx()), aside: Number(stage.camera().shiftX.toFixed(3)), stage: off(stage, 'c3'), disc: off(disc, 'c2') };
  });
  for (const id of ['laptop-frame', 'laptop', 'ipad-chrome', 'pixel-10']) {
    const device = pickDevices(id)[0], { ctx, page: P } = await openBare(contextOf(device), 'k=3*2&print=chain&tab=surface'), bad = [], came = [];
    await rest(P);
    await P.evaluate(() => window.orbiflow.famous.tree()); await P.waitForFunction(() => window.orbiflow.famous.where()?.n > 10);
    for (let i = 0; i < 2; i++) {
      await P.keyboard.press('ArrowLeft'); await waitFrames(P, 4);
      await P.waitForFunction(() => !window.orbiflow.famous.sliding().on, null, { timeout: 8000 }); await rest(P); await waitFrames(P, 20);
      const by = await stands(P), { ctx: xc, page: Q } = await openBare(contextOf(device), (await P.evaluate(() => location.hash)).slice(1));
      await rest(Q); await waitFrames(Q, 20);
      const own = await stands(Q);
      came.push(`${by.sig} ${by.radius} px`);
      if (JSON.stringify(by) !== JSON.stringify(own)) bad.push(`${JSON.stringify(by)}, and by its own address ${JSON.stringify(own)}`);
      await xc.close();
    }
    ok(!bad.length && new Set(came).size === 2, `${device.name}: two arrows, and each figure stands where its own address has it, and as large`, bad.length ? bad.join('; ') : `(${came.join(', ')})`);
    await ctx.close();
  }
}, 12);
