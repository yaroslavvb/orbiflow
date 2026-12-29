import { section, errors, ok, waitFrames, open, rest } from '../harness.mjs';

// ---- Zip it up: its two sections stand further down, with Unfold's ("Unfold and Zip it up in the Surface's own
// box", his notes of Sun 6 Dec 2026): both views play in the Surface's box since then, with one strip of the page's keys.

// ---- his note of Sat 5 Dec 2026, 22:54: "double-check the surface functionality for the Rosette symmetries: does it
// make sense to use the cone and the zipper tape? Also, I also need to check if it's correct." The cone and the wedge
// are the right figures (test/rosettes.test.js pins their angles). Zip it up was not right: it gave every open end a
// rim of its own, also where a mirror runs out to it, so that ∗n• and ∗• ended as a ball with two holes though a
// wedge and a half-plane are one disc, and the friezes ∗∞∞, 2∗∞ and ∗22∞ likewise. Now such an end is a stretch of
// its mirror's rim; a rosette's turn is one wedge and one zip. (Where a surface was one disc, as those are, there was no
// Zip button, for there was nothing to zip, until his note of Mon 28 Dec 2026, 14:43: "when I only have a single zip in
// the zip proof, I still want to include it". Now the rim of each has its seam, as it has beside a cone point.)
// An audit of every surface of the book found three more of the kind on hyperbolic surfaces (test/zipword.test.js).
section('his note of Sat 5 Dec 2026, 22:54: a rosette\'s Surface, and what Zip it up makes of an open flat surface', async () => {
  const err0 = errors.length;
  const { ctx, page: P } = await open({ viewport: { width: 1280, height: 800 }, colorScheme: 'dark' }, 'k=5.&tab=surface&dec=0&gk=zip', true, true);
  await rest(P);
  const zs = (pg = P) => pg.evaluate(() => window.orbiflow.zip.state());
  const landed = async (pg = P) => { await pg.waitForFunction(() => !window.orbiflow.zip.state().busy, null, { timeout: 30000 }); await waitFrames(pg, 2); };
  const opened = async (pg = P) => { await pg.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.open && z.drawn && !z.busy; }, null, { timeout: 30000 }); await waitFrames(pg, 2); };
  const go = async (sig, shown, more = '&dec=0') => {
    // (one key carries Unfold and Zip it up since his note of Mon 14 Dec 2026, 10:00: here Zip it up is the view chosen, gk=zip)
    await P.evaluate((h) => { location.hash = h; }, `k=${sig}&tab=surface&gk=zip${more}`);
    await P.waitForFunction((shown) => window.orbiflow.state().sig === shown && !window.orbiflow.state().moving, shown, { timeout: 20000 }).catch(() => null);
    await rest(P);
  };
  const btn = (pg = P) => pg.evaluate(() => { const z = document.getElementById('unf-open'), r = z.getBoundingClientRect(); return { shown: !z.hidden && z.dataset.kind === 'zip' && getComputedStyle(z).display !== 'none' && r.width > 20 && r.height > 20, steps: window.orbiflow.state().zipSteps, sig: window.orbiflow.state().sig }; });
  // (the surface in sight, from its Zip button to the last zip: the view as it opens, and as it ends. plays: each step by a press, else all of them at a stroke)
  const run = async (plays = true) => {
    await P.click('#unf-open'); await opened();
    const a = await zs();
    if (plays) for (let k = 0; k < a.steps; k++) { await P.click('#zip-next'); await landed(); }
    else { await P.evaluate((n) => window.orbiflow.zip.to(n), a.steps); await waitFrames(P, 2); }
    const b = await zs();
    await P.click('#unf-open'); await P.waitForFunction(() => !window.orbiflow.zip.state().open); await waitFrames(P, 2);
    return { a, b };
  };
  const ends = (b, o, star, x) => b.done && b.pos === b.steps && !b.tooBig && b.counts.length === 1 && b.counts[0].o === o && b.counts[0].star === star && b.counts[0].x + b.counts[0].X === x;

  // -- a rosette's turn: one wedge, one zip
  const b5 = await btn();
  let { a, b } = await run();
  ok(b5.sig === '5•' && b5.shown && b5.steps === 1 && a.word === 'P P- e!' && a.steps === 1 && a.pre === 0 && a.pieces === 0 && a.looks.join() === 'poly'
    && /^One patch: a wedge of the plane, a fifth of a turn wide, drawn as a triangle\. Its far side, the edge without an arrow, stays open/.test(a.cap),
  '5•: Zip it up opens on one patch, a wedge of the plane a fifth of a turn wide: two sides to zip, and the far side open (it was a wedge and a band, the band for an "open funnel")', `(${a.word}; ${a.steps} step; "${a.cap.slice(0, 64)}…")`);
  ok(ends(b, 0, 1, 0) && b.looks.join() === 'ball' && /a cone point of order 5\./.test(b.cap) && /The rim that is left is the far side of the wedge: the open end\./.test(b.cap) && !/funnel/i.test(a.cap + b.cap),
    'one zip and it is the cone: its point of order 5 and one rim, the open end. No funnel is spoken of', `("…${b.cap.slice(-118)}")`);
  const wide = [];
  for (const [sig, shown, part] of [['2.', '2•', 'half a turn'], ['(12).', '(12)•', 'a twelfth of a turn']]) {
    await go(sig, shown);
    const r = await run();
    if (!(r.a.word === 'P P- e!' && r.a.steps === 1 && r.a.cap.includes(`a wedge of the plane, ${part} wide`) && ends(r.b, 0, 1, 0))) wide.push(`${shown}: ${r.a.word}, ${r.a.steps} steps, "${r.a.cap.slice(0, 60)}"`);
  }
  ok(wide.length === 0, 'a half turn and a twelfth of a turn are the same patch, each as wide as its turn says', wide.length ? `(${wide.join('; ')})` : '(2•: half a turn; (12)•: a twelfth of a turn)');

  // -- what is one disc has one zip, the seam out to its rim: the plane, a half-plane, a wedge between two mirrors, the
  // strip between two mirrors; and a disc of mirrors whose corners are all at infinity, which was zipped into a sphere
  const single = [], seen = [];
  for (const [sig, shown, word, corners, says] of [
    ['.', '•', 'h m! h-', 0, /it is the open end, where the surface runs on for ever\./], ['*.', '*•', 'h e! m! h-', 0, /its rim is the mirror, and where the mirror runs out the rim is open \(the open end\)\./],
    ['*5.', '*5•', 'h m1! e! m2! h-', 1, /a mirror with a corner, and where the mirror runs out the rim is open \(the open end\)\./], ['*2.', '*2•', 'h m1! e! m2! h-', 1, /a mirror with a corner, and where/],
    ['*ii', '*∞∞', 'h e1! m1! e2! m2! h-', 0, /the rim is open \(the two open ends\)\./], ['*22i', '*22∞', 'h m1! m2! e! m3! h-', 2, /a mirror with two corners, and where the mirror runs out the rim is open \(the open end\)\./],
    ['*iii', '*∞∞∞', 'h mx1! mx2! mx3! h-', 3, /its rim is the crown, a mirror with three corners\./]]) {
    await go(sig, shown);
    const q = await btn(), r = q.shown ? await run(false) : null;
    seen.push(`${q.sig}: ${r ? r.a.word : 'no button'}`);
    if (!(q.sig === shown && q.steps === 1 && r && r.a.word === word && r.a.steps === 1 && r.a.pre === 0 && ends(r.b, 0, 1, 0) && r.b.corners.length === corners && says.test(r.b.cap))) single.push(`${shown}: on ${q.sig}, ${q.steps} steps, ${r ? `${r.a.word}, ends ${JSON.stringify(r.b.counts)} with ${r.b.corners.length} corners, "${r.b.cap}"` : 'no button'}`);
  }
  ok(single.length === 0, 'the plane, a half-plane, a wedge between mirrors, the strip between two mirrors and a disc of mirrors with its corners at infinity are one disc each, and one zip makes it: the seam out to its rim, on which the corners stand', single.length ? `(${single.join('; ')})` : `(${seen.join('; ')})`);
  // -- and an address written before opens the view there as it did, with the zip still to come
  const kept = [];
  for (const [sig, shown] of [['*5.', '*5•'], ['.', '•'], ['*ii', '*∞∞']]) {
    await go(sig, shown, '&dec=0&zip=0'); await opened();
    const z = await zs();
    if (!(z.open && z.steps === 1 && z.pos === 0 && z.looks.join() === 'poly' && /^One patch: /.test(z.cap))) kept.push(`${shown}: ${z.word}, at ${z.pos} of ${z.steps} steps, "${z.cap}"`);
    await P.click('#unf-open'); await P.waitForFunction(() => !window.orbiflow.zip.state().open); await waitFrames(P, 2);
  }
  ok(kept.length === 0, 'an address that names the view on such a surface opens it (∗5•, ∗∞∞, •): one patch, and nothing zipped yet', kept.join('; '));

  // -- the friezes: an end of its own is a rim; an end that a mirror runs out to is a stretch of the mirror's rim
  await go('ii', '∞∞');
  ({ a, b } = await run());
  ok(a.word === 'h1 m1! h1- h2 m2! h2-' && a.steps === 3 && /^Two pieces: two bands for the open ends\./.test(a.cap) && ends(b, 0, 2, 0) && /it is the open end, where the surface runs on for ever\./.test(b.cap) && !/funnel/i.test(a.cap + b.cap),
    '∞∞, a cylinder: two bands, one for each open end, and zipped up it has its two rims. They are open ends, not funnels', `(${a.word}; "…${b.cap.slice(0, 110)}")`);
  await go('2*i', '2*∞');
  ({ a, b } = await run());
  ok(a.word === 'P P- h e! m! h-' && a.steps === 3 && ends(b, 0, 1, 0) && /its rim is the mirror, and where the mirror runs out the rim is open \(the open end\)\./.test(b.cap),
    '2∗∞: one rim, the mirror, open where it runs out (it ended with two rims, the end a hole of its own)', `(${a.word}; ${b.counts.map((c) => c.star + ' rim').join()}; "…${b.cap.slice(0, 140)}")`);

  // -- what the audit of every surface found beside them
  const more = [], tell = [];
  for (const [sig, shown, word, o, star, x, re] of [
    ['2*ii', '2*∞∞', 'P P- h mx1! mx2! h-', 0, 1, 0, /its rim is the crown, a mirror with two corners\./],          // (it was P P-: no mirror at all)
    ['*2*3', '*2*3', 'h1 m1! h1- h2 m2! h2-', 0, 2, 0, /its rim is the crown, a mirror with a corner\./],            // (it was one disc, both corners on its rim)
    ['f*', 'f*', 'h1 m1! h1- h2 m2! h2-', 0, 2, 0, /it is the open funnel, where the surface flares out\./],          // (it had no funnel)
    ['xf', 'f×', 'x x h m! h-', 0, 1, 1, /a crosscap\./]]) {                                                          // (nor this)
    await go(sig, shown);
    const q = await btn();
    if (!q.shown) { more.push(`${shown}: no Zip button (${q.steps} steps, on ${q.sig})`); continue; }
    const r = await run();
    tell.push(`${shown}: ${r.a.word}`);
    if (!(r.a.word === word && ends(r.b, o, star, x) && re.test(r.b.cap))) more.push(`${shown}: ${r.a.word}, ends ${JSON.stringify(r.b.counts)}, "${r.b.cap.slice(0, 90)}"`);
  }
  ok(more.length === 0, 'a corner at infinity is a corner (2∗∞∞ has its crown); a corner is of the mirror it lies on (∗2∗3 is a band, not a disc); the funnel of f∗ and of f× is a rim', more.length ? `(${more.join('; ')})` : `(${tell.join('; ')})`);

  // -- the line that asks for a tap (by the features; on the figure too until Sat 12 Dec 2026): not there where no cut
  // can be made
  const hint = () => P.evaluate(() => { const h = document.getElementById('hint3'), c = document.getElementById('cut'), s = document.getElementById('sub3'); return { onFigure: getComputedStyle(h).display !== 'none', shown: s.getBoundingClientRect().height > 4 && /\btap\b/i.test(s.textContent), cut: c.dataset.none, text: s.textContent.trim() }; });
  const lines = [];
  for (const [sig, shown, there] of [['5.', '5•', false], ['*5.', '*5•', false], ['.', '•', false], ['ii', '∞∞', false], ['2345', '2345', true], ['o33', 'o33', true]]) {
    await go(sig, shown, '&dec=1');
    const h = await hint();
    lines.push(`${shown} ${h.shown ? 'shown' : 'gone'}`);
    if (h.shown !== there || h.cut !== (there ? '0' : '1') || h.onFigure) lines.push(`WRONG on ${shown}: shown ${h.shown}, a line on the figure ${h.onFigure}, the Cut button's mark ${h.cut}, "${h.text}"`);
  }
  ok(!lines.some((l) => /^WRONG/.test(l)), 'with the scissors on, no line asks for a tap where no cut can be made (a rosette, a frieze), and one does where one can (2345, o33)', `(${lines.join('; ')})`);

  // -- the 3D figure of the frieze 2∗∞, found while the open flat surfaces were audited: the strip's near end is
  // folded shut about the cone point, so its two long edges are ONE mirror, which runs round that end. It was painted
  // with a square end, the mirror across the end and along one long edge only. Read from the picture itself: the
  // mirror's red, column by column of the figure
  {
    await go('2*i', '2*∞');
    await waitFrames(P, 6);
    // (named: the bare figure in the one that wears its print, as this one does since Thu 24 Dec 2026)
    const pose = await P.evaluate(() => { const stands = window.orbiflow.stage.pose, t = (stands.named ?? stands).pieces[0].tube || {}; return { style: t.style, foot: t.cones && t.cones[0] ? t.cones[0].base : null, halfH: t.halfH, waistR: t.waistR }; });
    // (the figure alone: on a wide window the title and the keys lie over the picture's corner)
    const bare = await P.addStyleTag({ content: 'main.app > .fps-row, main.app > .top, main.app > .ctrl-bar, .win-foot, main.app::after { visibility: hidden !important; }' });
    // (the key of the surface's other drawings lies over the picture, and what it shows has red rims too: since Mon 28 Dec 2026 this one has some)
    await P.evaluate(() => { document.getElementById('sv-key').style.visibility = 'hidden'; });
    const shot = (await P.locator('#c3').screenshot()).toString('base64');
    await bare.evaluate((el) => el.remove());
    const g = await P.evaluate(async (b64) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const x2 = c.getContext('2d', { willReadFrequently: true }); x2.drawImage(img, 0, 0);
      const d = x2.getImageData(0, 0, c.width, c.height).data, cols = [];
      for (let x = 0; x < c.width; x++) {
        let lo = -1, hi = -1, n = 0;
        for (let y = 0; y < c.height; y++) { const o = 4 * (y * c.width + x); if (d[o] > 150 && d[o + 1] < 110 && d[o + 2] < 110 && d[o] > 1.8 * d[o + 1] && d[o + 2] > 0.12 * d[o]) { if (lo < 0) lo = y; hi = y; n++; } }
        if (n) cols.push({ x, lo, hi, n });
      }
      if (cols.length < 40) return { cols: cols.length };
      const LO = Math.min(...cols.map((q) => q.lo)), HI = Math.max(...cols.map((q) => q.hi)), span = HI - LO, k = Math.max(2, Math.round(0.03 * cols.length));
      // (an end where the mirror closes: its red there is in the middle of the strip's width, off both long edges.
      // Where the strip only fades out, what is left of the red is still on an edge)
      const closes = (list) => list.some((q) => q.lo > LO + 0.25 * span && q.hi < HI - 0.25 * span);
      const left = closes(cols.slice(0, k)), right = closes(cols.slice(-k));
      // (the middle of the mirror's length: red at the top of the figure and at its foot, and none between)
      const mid = cols.slice(Math.round(0.35 * cols.length), Math.round(0.75 * cols.length));
      const both = mid.filter((q) => q.hi - q.lo > 0.7 * span && q.n < 0.45 * (q.hi - q.lo)).length;
      return { cols: cols.length, span, left, right, both, mid: mid.length, w: c.width, h: c.height };
    }, shot);
    ok(pose.style === 'cone-strip' && pose.foot && Math.abs(pose.foot[0] - (0.85 * pose.halfH - pose.waistR)) < 1e-9 && g.cols >= 40 && g.both >= 0.9 * g.mid && g.left !== g.right,
      'the frieze 2∗∞ in 3D: its mirror runs along both long edges and round a round near end, the cone point in the round (it was painted along one long edge and across a square end)',
      g.cols >= 40 ? `(the red is ${g.span} px apart along the strip, on both edges in ${g.both} of ${g.mid} columns of its middle; it closes at ${g.left && g.right ? 'both ends' : g.left ? 'the left end' : g.right ? 'the right end' : 'neither end'})` : `(only ${g.cols} columns of red; ${JSON.stringify(pose)})`);
  }
  await ctx.close();

  // -- a phone
  {
    const { ctx: xc, page: Q } = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: 'dark' }, 'k=5.&tab=surface&dec=0&gk=zip', true, true);
    await rest(Q);
    const q = await btn(Q);
    let z = null, z1 = null;
    if (q.shown) { await Q.tap('#unf-open'); await opened(Q); z = await zs(Q); await Q.tap('#zip-next'); await landed(Q); z1 = await zs(Q); }
    ok(q.shown && z && z.word === 'P P- e!' && z.steps === 1 && z1 && z1.done && z1.counts[0].star === 1 && z1.counts[0].o === 0, 'on a phone the same: the Zip button on 5•, one patch, one tap on Zip and it is the cone', z ? `(${z.word}; ${z.steps} step; done ${z1 && z1.done})` : `(button shown ${q.shown})`);
    await xc.close();
  }
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 10);
