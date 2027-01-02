import {
  section, errors, ok, waitFrames, aboutRest, open, state, inkTo, mainTab, rest, pick, snap, inked,
} from '../harness.mjs';
import { MENU_IDS } from '../helpers/print-menu.mjs';

// ---- the rosettes
// His ask, Sat 5 Dec 2026: "Also, add the rosette groups (https://en.wikipedia.org/wiki/List_of_planar_symmetry_groups)
// support. Maybe it could just use the dot "." notation and also add the section in the catalog. For the
// visualizations, feel free to omit the ones that don't make sense, but . (infinite eucledian) and the jets pattern is
// the most important visualizations". Conway's n• and ∗n•, typed with a dot at the end: 5. *5. . *. (12).
section('the rosettes', async () => {
  const err0 = errors.length;
  const desk = (w, h, scheme = 'light') => ({ viewport: { width: w, height: h }, colorScheme: scheme });
  const TURN = 2 * Math.PI;
  const jetsUp = (pg) => pg.waitForFunction(() => { const s = window.orbiflow.state(), fl = window.orbiflow.fluid(); return s.print === 'jets' && fl.ready && fl.active && !s.moving && !!window.orbiflow.jets(); }, null, { timeout: 20000 });
  // (where the kept point stands in the picture, how far the picture is turned, and a pixel's worth of the plane)
  const whereOf = (pg) => pg.evaluate(() => { const m = window.orbiflow.model(), V = m.st.view, c = 3.2, half = window.orbiflow.disc.halfE(), at = [V[0] * c + V[1] * c + V[2], V[3] * c + V[4] * c + V[5]]; return { at, ang: Math.atan2(V[3], V[0]), scale: window.orbiflow.disc.scaleE, R: window.orbiflow.disc.Rpx(), half, corner: Math.hypot(half[0], half[1]), far: Math.hypot(half[0] + Math.abs(at[0]), half[1] + Math.abs(at[1])), zoom: window.orbiflow.state().zoom }; });
  // (the picture under a motion about its middle: how far a pixel is from its image, on average, over a disc; and how
  // much of the picture is coloured, in cool inks and in warm. Its middle is where the point stands, in the middle of the room
  // beside the controls and not of the window, since Wed 16 Dec 2026: his notes of 13 to 15 Dec on the round pictures)
  const symOf = (pg, list) => pg.evaluate((list) => {
    const sh = window.orbiflow.shot(), d = sh.data, w = sh.w, h = d.length / 4 / w, pv = window.orbiflow.paintView(), k = w / pv.W, cx = k * pv.cx - 0.5, cy = k * pv.cy - 0.5, R = 0.36 * Math.min(w, h);
    const at = (x, y) => { const i = 4 * (Math.round(y) * w + Math.round(x)); return [d[i], d[i + 1], d[i + 2]]; };
    const out = {};
    let col = 0, n0 = 0, cool = 0, warm = 0;
    // (in the square about that middle: the picture is as wide as the window since his notes of Fri 11 Dec 2026, 16:38 and 18:24)
    const x0 = Math.max(0, Math.round(cx - h / 2)), x1 = Math.min(w, Math.round(cx + h / 2));
    for (let y = 0; y < h; y += 3) for (let x = x0; x < x1; x += 3) { const [r, g, b] = at(x, y); n0++; if (Math.max(r, g, b) - Math.min(r, g, b) > 24) col++; if (b > r + 40) cool++; if (r > b + 50) warm++; }
    out.col = (100 * col) / n0; out.cool = (100 * cool) / n0; out.warm = (100 * warm) / n0;
    for (const [name, a, flip] of list) {
      let sum = 0, n = 0;
      for (let y = -R; y <= R; y += 4) for (let x = -R; x <= R; x += 4) {
        if (x * x + y * y > R * R) continue;
        const x1 = flip ? -x : x, p = at(cx + x, cy + y), q = at(cx + x1 * Math.cos(a) - y * Math.sin(a), cy + x1 * Math.sin(a) + y * Math.cos(a));
        sum += Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]); n++;
      }
      out[name] = sum / n;
    }
    return out;
  }, list);
  const f1 = (v) => v.toFixed(1);

  // -- typed with a dot: the surface, its address, the print it opens with and the prints it has
  const { ctx, page: R } = await open(desk(1100, 800), 'k=3333', true, true);
  await rest(R);
  const type = async (text, sig) => {
    await R.fill('#custom-in', text); await R.press('#custom-in', 'Enter');
    await R.waitForFunction((sig) => window.orbiflow.state().sig === sig && !window.orbiflow.state().moving, sig, { timeout: 15000 }).catch(() => null);
    await waitFrames(R, 3);
    return R.evaluate(() => { const s = window.orbiflow.state(); return { sig: s.sig, kind: s.kind, print: s.print, address: s.address, prints: [...document.querySelectorAll('#print-menu .print-opt')].filter((b) => !b.hidden).map((b) => b.dataset.print).join(), field: document.getElementById('custom-in').value, sub: (document.getElementById('sub3') || {}).textContent || '' }; });
  };
  {
    // [typed, the surface, its address, its print, its prints] (the Clocks stand on a rosette that has the Jets since Fri 11 Dec 2026: a scroll in each wedge;
    // Draw stands on every rosette since Sun 13 Dec 2026: it needs no fluid, only the wedge)
    const rows = [
      ['5.', '5•', 'k=5.', 'jets', 'jets,fields,scrolls,clocks,wheels,triskele,draw'], ['*5.', '*5•', 'k=*5.', 'jets', 'jets,fields,scrolls,clocks,wheels,triskele,draw'], ['.', '•', 'k=.', 'jets', 'jets,fields,scrolls,clocks,wheels,triskele,draw'], ['*.', '*•', 'k=*.', 'jets', 'jets,fields,scrolls,clocks,wheels,triskele,draw'],
      ['(12).', '(12)•', 'k=.12.', 'jets', 'jets,fields,scrolls,clocks,wheels,triskele,draw'], ['7•', '7•', 'k=7.', 'jets', 'jets,fields,scrolls,clocks,wheels,triskele,draw'], ['s3.', '*3•', 'k=*3.', 'jets', 'jets,fields,scrolls,clocks,wheels,triskele,draw'], ['*6.', '*6•', 'k=*6.', 'jets', 'jets,fields,scrolls,clocks,wheels,triskele,draw'],
      ['*7.', '*7•', 'k=*7.', 'scrolls', 'scrolls,wheels,triskele,draw'], ['(14).', '(14)•', 'k=.14.', 'scrolls', 'scrolls,wheels,triskele,draw'], ['2.', '2•', 'k=2.', 'jets', 'jets,fields,scrolls,clocks,wheels,triskele,draw'],
    ];
    const wrong = [], fields = [];
    for (const [text, sig, address, print, prints] of rows) {
      const g = await type(text, sig);
      fields.push(g.field);
      // (the figures of a rosette that has no Jets come up as the key stood: bare, after the Jets, and their address says so)
      if (!(g.sig === sig && g.kind === 'E' && g.address === address + '&print=' + print + (print === 'scrolls' ? '&marks=0' : '') && g.print === print && g.prints === prints && g.sub === 'Rosette: rigid')) wrong.push(`${text}: ${JSON.stringify(g)}`);
    }
    ok(wrong.length === 0, 'a signature that ends in a dot is a rosette: 5. *5. . *. (12). 7• s3. *6. open as 5• ∗5• • ∗• (12)• 7• ∗3• ∗6•, each flat and rigid, with the Jets, and a short address names it and its print (k=5.&print=jets, k=.12.&print=jets)', wrong.length ? `(${wrong.join('; ')})` : `(the field reads ${fields.slice(0, 5).join(' ')})`);
    ok(!wrong.some((t) => /^(\*7\.|\(14\)\.|2\.):/.test(t)), 'a rosette of more than twelve symmetries (∗7•, (14)•) has no fluid: it opens in Scrolls, the first of the four prints its list holds (it has no Clocks either, which stand on the fluid\'s piece; under it stand the Pinwheels, the Triskele and Draw, which need none), bare as the key stood in the Jets before it (marks=0 in its address); and the next rosette typed (2•) has the Jets again');
  }

  // -- its prints, and no others (Jets, Waves, Scrolls, Clocks and Draw)
  {
    await type('5.', '5•');
    await jetsUp(R);
    const listed = await R.evaluate(() => [...document.querySelectorAll('#print-menu .print-opt')].map((b) => b.dataset.print + (b.hidden ? ':no' : '')).join(' '));
    await R.evaluate(() => window.orbiflow.setPrint('weave')); await waitFrames(R, 3);
    const afterWeave = (await state(R)).print;
    await R.evaluate(() => window.orbiflow.setPrint('commas')); await R.waitForFunction(() => window.orbiflow.state().print === 'commas'); await waitFrames(R, 3);
    const c = await state(R), cInk = await inked(R, 'c2');
    await R.evaluate(() => window.orbiflow.setPrint('fluid')); await R.waitForFunction(() => { const s = window.orbiflow.state(), fl = window.orbiflow.fluid(); return s.print === 'fluid' && fl.ready && fl.active; }, null, { timeout: 20000 }); await waitFrames(R, 3);
    const f = await state(R);
    await R.evaluate(() => window.orbiflow.setPrint('jets')); await jetsUp(R);
    const j = await state(R);
    // (the page's own long list, of which a rosette shows these seven: the Quotient and the Pants, which came to it on 19 and 20 Dec 2026, have nothing to show of one; the Waves, since 30 Dec, go by the piece that the Jets have; the Pinwheels and the Triskele have its center)
    const seven = ['jets', 'fields', 'scrolls', 'clocks', 'wheels', 'triskele', 'draw'], want = MENU_IDS.map((id) => (seven.includes(id) ? id : id + ':no')).join(' ');
    ok(listed === want && afterWeave === 'jets' && c.print === 'commas' && c.address === 'k=5.&print=commas&marks=0' && cInk > 4 && f.print === 'fluid' && f.address === 'k=5.&print=fluid&marks=0' && j.print === 'jets' && j.address === 'k=5.&print=jets',
      'the rosette offers Jets, Waves, Scrolls, Swirls, Pinwheels, Triskele and Draw. Weave leaves it unchanged. Commas and Fluid remain available by name, with their addresses and marks preserved.', `(${listed}; the Weave asked for: ${afterWeave}; ${c.address}; ${f.address}; ${j.address})`);
  }

  // -- the hand: the point is tied to the middle of the picture by a leash (2.304, the same at every zoom), and a
  // drag slides the picture as far as that. (His note of 17:03 that day asked for a plane, not a circle: the picture
  // opens inside the pool. From that evening to his note of Sun 6 Dec 2026, 12:46 it was held inside the pool as
  // well, which at zoom 1 left a drag no room. On the plain plane •; the section of the note of 12:46 has the others.)
  {
    const VIEW = 2.88, REACH = 0.8 * VIEW;
    await type('.', '•'); await jetsUp(R);
    const box = await R.locator('#c2').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    const drag = async (dx, dy, n) => {
      await R.mouse.move(cx, cy); await R.mouse.down();
      for (let k = 1; k <= n; k++) { await R.mouse.move(cx + (dx * k) / n, cy + (dy * k) / n); await R.waitForTimeout(14); }
      await R.waitForTimeout(250); await R.mouse.up(); await rest(R); await R.waitForTimeout(400); await rest(R);
    };
    const far = (w) => Math.hypot(w.at[0], w.at[1]), f3 = (w) => w.at.map((v) => v.toFixed(3)).join(', ');
    const w0 = await whereOf(R);
    await drag(120, 60, 12);
    const w1 = await whereOf(R);
    ok(far(w0) < 1e-9 && Math.abs(w0.corner - VIEW) < 1e-6 && w1.zoom === 1 && Math.abs(w1.at[0] - 120 / w0.scale) < 0.02 && Math.abs(w1.at[1] + 60 / w0.scale) < 0.02 && Math.abs(w1.ang) < 1e-9,
      'the plain plane (•) opens with its point in the middle of the picture, whose corners are 2.88 from it, where the ink of its fluid begins to thin; a drag slides it with the hand there, at zoom 1, and turns nothing', `(corners at ${w0.corner.toFixed(4)}; after 120 px right and 60 down the point at ${f3(w1)}, wanted ${(120 / w0.scale).toFixed(3)}, ${(-60 / w0.scale).toFixed(3)})`);
    await R.evaluate(() => window.orbiflow.setZoom(2)); await rest(R);
    const w2 = await whereOf(R);
    await drag(120, 60, 12);
    const w3 = await whereOf(R);
    ok(w2.zoom === 2 && Math.abs(w2.scale - 2 * w0.scale) < 1e-6 && Math.hypot(w2.at[0] - w1.at[0], w2.at[1] - w1.at[1]) < 1e-9 && Math.abs(w3.at[0] - w2.at[0] - 120 / w2.scale) < 0.02 && Math.abs(w3.at[1] - w2.at[1] + 60 / w2.scale) < 0.02 && Math.abs(w3.ang) < 1e-9,
      'zoomed in twice about the middle, the point is where it was; a drag slides the plain plane with the hand and turns nothing', `(120 px right and 60 down: the point from ${f3(w2)} to ${f3(w3)}, wanted ${(120 / w2.scale).toFixed(3)}, ${(-60 / w2.scale).toFixed(3)} more)`);
    // (twice: the picture is as large as the window since his notes of Fri 11 Dec 2026, 16:38 and 18:24, and one drag
    // across half of it ends short of the leash's end)
    await drag(560, -360, 40); await drag(560, -360, 40);
    const w4 = await whereOf(R);
    await R.evaluate(() => window.orbiflow.setZoom(1)); await rest(R);
    const w5 = await whereOf(R);
    await R.evaluate(() => window.orbiflow.setZoom(2)); await rest(R);
    await drag(-300, 200, 24);
    const w6 = await whereOf(R);
    await R.click('#reset2'); await rest(R); await R.waitForTimeout(300); await rest(R);
    const w7 = await whereOf(R);
    await type('5.', '5•'); await jetsUp(R);                                // (the checks after this one are on 5•, as they were)
    ok(Math.abs(far(w4) - REACH) < 1e-6 && Math.abs(w4.ang) < 1e-9 && w5.zoom === 1 && Math.hypot(w5.at[0] - w4.at[0], w5.at[1] - w4.at[1]) < 1e-9 && far(w6) > 0.5 && far(w6) < REACH - 0.2 && w7.zoom === 1 && far(w7) < 1e-6 && Math.abs(w7.ang) < 1e-9,
      'a long drag stops at the end of the leash, the point 2.304 from the middle of the picture; zoomed out again about the middle it is where it was; a drag back takes it off the end; and the round arrow brings a picture that was zoomed and moved home', `(after 560 px by 360, twice, at zoom 2: the point at ${f3(w4)}, ${far(w4).toFixed(4)} from the middle; at zoom 1: ${f3(w5)}; dragged back: ${far(w6).toFixed(3)} from the middle; home: ${w7.at.map((v) => v.toFixed(4)).join(', ')} at zoom ${w7.zoom})`);
  }

  // -- Play: the rosette turns about its point
  {
    const line = await R.evaluate(() => window.orbiflow.goLine());
    await R.evaluate((len) => window.orbiflow.goOn(true, len, 2.5), TURN / 5);
    await R.waitForTimeout(200);
    const mid = await R.evaluate(() => { const p = window.orbiflow.play(); return p ? { spin: !!p.spin, kind: p.kind } : null; });
    await R.waitForFunction(() => !window.orbiflow.play(), null, { timeout: 15000 });
    await rest(R);
    const w = await whereOf(R), sym = await symOf(R, []);
    const title0 = await R.getAttribute('#go2', 'title');
    await R.click('#go2'); await R.waitForTimeout(500);
    const on = await R.evaluate(() => { const p = window.orbiflow.play(), b = document.getElementById('go2'); return { spin: !!(p && p.spin), title: b.title, pressed: b.getAttribute('aria-pressed') }; });
    await R.click('#go2'); await R.waitForFunction(() => !window.orbiflow.play(), null, { timeout: 15000 }); await rest(R);
    const w4 = await whereOf(R);
    ok(line && line.spin === true && Math.abs(line.len - TURN / 5) < 1e-9 && mid && mid.spin && Math.abs(w.ang - TURN / 5) < 1e-6 && Math.hypot(w.at[0], w.at[1]) < 1e-6 && sym.col > 3,
      'Play turns a rosette about its point, as a globe turns about its axis (it has no closed geodesic to slide along): one step of 5• is a fifth of a turn, and the point has not moved', `(turned ${((w.ang / TURN) * 5).toFixed(4)} fifths; the point at ${w.at.map((v) => v.toExponential(1)).join(', ')}; on its way ${mid ? (mid.spin ? 'a turn' : 'a ' + mid.kind) : 'nothing'}; ${sym.col.toFixed(1)} in a hundred of the picture in colour)`);
    ok(title0 === 'Let the rosette turn on, about its point' && on.spin && on.pressed === 'true' && on.title === 'Stop the pattern' && Math.hypot(w4.at[0], w4.at[1]) < 1e-6,
      'the Play key says so ("Let the rosette turn on, about its point"), turns it while it is lit, and stops it', `("${title0}"; lit: "${on.title}")`);
    await R.click('#reset2'); await rest(R);
  }

  // -- the words: the line under the picture, and the ⓘ's card
  {
    await type('7.', '7•');
    const status7 = await R.textContent('#status');
    await type('9.', '9•');
    await R.click('#info-btn'); await aboutRest(R);
    const cardOf = () => R.evaluate(() => { const b = document.getElementById('about-body'), c = b.querySelector('.ab-card'); return { name: (b.querySelector('#about-name') || {}).textContent || '', what: (b.querySelector('.ab-what') || {}).textContent || '', pills: [...b.querySelectorAll('.ab-pill')].map((x) => x.textContent.trim()), id: c ? c.dataset.id : '', own: c ? c.dataset.own : '', research: !!b.querySelector('a[href*="famous-orbifolds"]'), text: b.textContent }; });
    const c7 = await cardOf();
    const rd = await R.$('#about-body [data-toggle$=":reading"]');
    if (rd) { await rd.click(); await waitFrames(R, 3); }
    const reading = await R.evaluate(() => [...document.querySelectorAll('#about-body .ab-reading div')].map((d) => d.textContent));
    await R.click('#about-close'); await waitFrames(R, 3);
    ok(status7 === '7• — A cone that runs out for ever. It is the plane rolled up about a cone point of order 7. It is rigid: no number changes its shape or its size.',
      'the line under the picture says what a rosette is: a cone that runs out for ever, and rigid', `("${status7}")`);
    ok(c7.id === 'kind-rosette' && c7.own === '0' && c7.pills.includes('Flat: a rosette') && c7.pills.includes('9 symmetries') && c7.pills.includes('one shape only') && reading.length === 2 && /^9A cone point: the pattern turns about it by a ninth of a turn\.$/.test(reading[0]) && /^•The dot: this point is kept and nothing repeats\./.test(reading[1]) && !/\barea\b/i.test(c7.text),
      'the ⓘ\'s card of a rosette that is not on the list (9•) is its kind\'s card, under what it is itself: flat, a rosette, 9 symmetries, one shape only; and its signature is read as a cone point and the dot', `(card ${c7.id}; ${c7.pills.join(' | ')}; ${reading.join(' / ')})`);
    await type('*5.', '*5•');
    const statusS5 = await R.textContent('#status');
    await R.click('#info-btn'); await aboutRest(R);
    const c5 = await cardOf();
    await R.click('#about-close'); await waitFrames(R, 3);
    ok(/^∗5• — A wedge that runs out for ever\. Its two edges are mirrors, which meet at a corner of order 5\./.test(statusS5) && c5.id === 'rosette-star-5' && c5.own === '1' && c5.pills.includes('Flat: a rosette') && c5.pills.includes('10 symmetries') && !c5.research && c5.name.length >= 3 && !/\barea\b|scissors/i.test(c5.text),
      'a rosette of the list (∗5•) has a card of its own, with its 10 symmetries; and no link to the showcase, which does not hold the rosettes', `(card ${c5.id}, "${c5.name}"; ${c5.pills.join(' | ')})`);
  }

  // -- the surface in 3D: a cone, a wedge; nothing to cut
  {
    const figureOf = async (text, sig) => {
      await type(text, sig);
      await mainTab(R, 'surface'); await waitFrames(R, 4);
      // (the bare figure, as it stands under Plain: with a print on it there is no tube to be asked, since Thu 24 Dec 2026)
      await R.evaluate(() => { window.__was = window.orbiflow.state().print; window.orbiflow.setPrint('plane'); }); await waitFrames(R, 6);
      const g = await R.evaluate(() => { const P = window.orbiflow.stage.pose, t = P.pieces[0].tube || {}, c = document.getElementById('c3'), r = c.getBoundingClientRect(); return { pieces: P.pieces.length, variant: t.variant, style: t.style, sinA: t.sinA, cones: (t.cones || []).length, w: r.width, h: r.height }; });
      await R.evaluate(() => window.orbiflow.setDecompose(true)); await waitFrames(R, 4);
      g.cuts = await R.evaluate(() => /No cuts: a rosette is rigid\./.test(document.body.textContent));
      g.zip = await R.locator('#unf-open').isVisible();
      await R.evaluate(() => { window.orbiflow.setDecompose(false); window.orbiflow.setPrint(window.__was); }); await waitFrames(R, 2);
      await mainTab(R, 'pattern');
      return g;
    };
    const a = await figureOf('5.', '5•'), b = await figureOf('*5.', '*5•'), c = await figureOf('.', '•'), d = await figureOf('*.', '*•');
    ok([a, b, c, d].every((g) => g.pieces === 1 && g.variant === 'rosette' && g.w > 100 && g.h > 100) && a.style === 'cone' && Math.abs(a.sinA - 0.2) < 1e-9 && a.cones === 1 && b.style === 'wedge' && c.style === 'plane' && d.style === 'half',
      'the Surface of a rosette: 5• is a cone (its half-angle the one whose sine is 1/5), ∗5• a wedge between two mirrors, • the plane, ∗• a half-plane', `(${[a, b, c, d].map((g) => g.style).join(', ')}; sin a = ${a.sinA})`);
    ok([a, b, c, d].every((g) => g.cuts && !g.zip), 'a rosette has nothing to cut ("No cuts: a rosette is rigid."), and with the scissors on the key of Unfold and Zip it up is not shown');
  }
  await ctx.close();

  // -- the picture has the rosette's symmetry, and no more: the Jets, and the commas
  {
    const said = [];
    let good = true;
    // [address, the surface, its turns, a mirror?, its jets: the point's, the dot's, and those round it where there is room (src/jet-between.js)]
    for (const [hash, n, mirror, jets] of [['k=5.', 5, false, 3], ['k=*5.', 5, true, 2], ['k=.', 1, false, 7], ['k=*.', 1, true, 5], ['k=2.', 2, false, 5], ['k=*3.', 3, true, 2], ['k=5.&print=commas', 5, false, 0], ['k=*5.&print=commas', 5, true, 0]]) {
      const { ctx: sc, page: S } = await open(desk(1100, 800), hash, true, true);
      await rest(S);
      let count = 0;
      if (jets) { await jetsUp(S); count = await S.evaluate(() => window.orbiflow.jets().jets.length); await S.evaluate(() => window.orbiflow.jetsStep(300)); await waitFrames(S, 4); }
      const g = await symOf(S, [['turn', TURN / n, false], ['half', Math.PI / n, false], ['mirror', 0, true], ['odd', 1, false]]);
      // (what it must come back under, and what it must not: a turn by half its own, a turn by one radian, and, where
      // it has no mirror, the upright mirror)
      const keeps = [...(n > 1 ? [g.turn] : []), ...(mirror ? [g.mirror] : [])], breaks = [g.odd, ...(n > 1 ? [g.half] : []), ...(mirror ? [] : [g.mirror])];
      // (coloured: 1.5 in a hundred or more. The commas of ∗5• are 3.0 of a picture that opens whole, since his
      // note of Mon 7 Dec 2026, 21:30; they were 7.7 of one that showed 0.39 as much)
      const fine = count === jets && g.col > 1.5 && keeps.every((v) => v < 20) && breaks.every((v) => v > 30 && keeps.every((k) => v > 3 * k)) && (!jets || n < 2 || (g.cool > 2 && g.warm > 2));
      if (!fine) good = false;
      said.push(`${hash.slice(2)}: ${count} jets, ${f1(g.col)} % coloured, turn ${f1(g.turn)}, mirror ${f1(g.mirror)}, half a turn of its own ${f1(g.half)}, a radian ${f1(g.odd)}`);
      await sc.close();
    }
    ok(good, 'the picture of a rosette has its symmetry and no more, in the Jets and in the commas: a turn of its own (and its mirror, where it has one) brings every pixel back to within a little, and half that turn, a turn by one radian, or a mirror it has not, does not; the point\'s jet and the dot\'s are two colours', `(a pixel and its image differ, of 765, by: ${said.join('; ')})`);
  }

  // -- the Fluid runs on it, and the plain plane takes a stroke
  {
    const { ctx: fc, page: F } = await open(desk(1100, 800), 'k=.&print=fluid', true, true);
    await F.waitForFunction(() => { const s = window.orbiflow.state(), fl = window.orbiflow.fluid(); return s.print === 'fluid' && fl.ready && fl.active; }, null, { timeout: 20000 });
    await rest(F);
    await inkTo(F, 'draw');
    const box = await F.locator('#c2').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    await snap(F, 'r0');
    await F.mouse.move(cx - 120, cy - 40); await F.mouse.down();
    for (let k = 1; k <= 24; k++) { await F.mouse.move(cx - 120 + 10 * k, cy - 40 + 3 * k); await F.waitForTimeout(16); }
    await F.mouse.up(); await F.waitForTimeout(400);
    await snap(F, 'r1');
    const changed = JSON.parse(await F.evaluate(() => { const A = window.__r0, B = window.__r1; let n = 0; for (let i = 0; i < A.length; i += 4) if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 24) n++; return JSON.stringify({ n, of: A.length / 4 }); }));
    const s = await state(F);
    ok(s.sig === '•' && s.print === 'fluid' && s.fluidActive && changed.n > 400, 'the plain plane (•) in the Fluid: a stroke of the pencil paints it', `(${changed.n} of ${changed.of} pixels changed)`);
    await fc.close();
  }

  // -- the catalog: a bag of rosettes after the spheres, its trays by turn, a key
  {
    const { ctx: cc, page: C } = await open(desk(1100, 800), 'k=*5.', true, true);
    await rest(C);
    // (the long book, with every kind in it, is behind a hold or the right button since Sun 20 Dec 2026, his note of 11:43: "the single
    // press should just give me these three, three tabs"; and Mon 21 Dec: "the intention is to hide away rarely used groups away on long-click")
    await C.click('#famous-key', { button: 'right' });
    await C.waitForFunction(() => document.getElementById('famous').open);
    await C.evaluate(() => { const d = document.getElementById('famous'); return Promise.all(d.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => null))); });
    const bags = await C.evaluate(() => [...document.querySelectorAll('#famous-list .famous-bag')].map((b) => { const r = b.getBoundingClientRect(); return { cat: b.dataset.cat, here: b.dataset.here || '', peek: [...b.querySelectorAll('.famous-mini')].map((s) => s.textContent.trim()).join(' '), lit: [...b.querySelectorAll('.famous-mini[aria-current="true"]')].map((s) => s.textContent.trim()).join(' '), sign: !!b.querySelector('.famous-sign svg'), x: Math.round(r.left), y: Math.round(r.top), w: r.width, h: r.height }; }));
    const rose = bags.find((b) => b.cat === 'rosettes') || {};
    const rowsOf = (list) => { const ys = [...new Set(list.map((b) => Math.round(b.y / 12)))]; return ys.map((y) => list.filter((b) => Math.round(b.y / 12) === y).length).join(); };
    ok(bags.length === 8 && bags.map((b) => b.cat).join() === 'spherical,rosettes,friezes,wallpapers,hyperbolic-triangles,modular-cusped,funnels-schottky,surfaces-moduli' && rowsOf(bags) === '4,4' && rose.sign && rose.peek === '• 3• 5• 6• ∗• ∗3• ∗5• ∗6•' && rose.here === '1' && rose.lit === '∗5•',
      'the catalog has a bag of rosettes, the second of its eight, after the spheres: two rows of four bags; it shows • 3• 5• 6• ∗• ∗3• ∗5• ∗6•, and the one on the page (∗5•) is lit in it', `(${bags.map((b) => b.cat).join(' ')}; rows of ${rowsOf(bags)}; "${rose.peek}"; lit ${rose.lit})`);
    await C.click('.famous-bag[data-cat="rosettes"] .famous-sign');
    await C.waitForFunction(() => document.querySelectorAll('#famous-list .famous-tray').length > 0);
    await C.evaluate(() => { const d = document.getElementById('famous'); return Promise.all(d.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => null))); });
    const trays = await C.evaluate(() => [...document.querySelectorAll('#famous-list .famous-tray')].map((t) => ({ sign: !!t.querySelector('svg'), keys: [...t.querySelectorAll('.famous-tile')].map((k) => k.textContent.trim()).join(' '), least: Math.min(...[...t.querySelectorAll('.famous-tile')].map((k) => Math.min(k.getBoundingClientRect().width, k.getBoundingClientRect().height))) })));
    ok(trays.length === 8 && trays.map((t) => t.keys).join(' | ') === '∗• • | ∗2• 2• | ∗3• 3• | ∗4• 4• | ∗5• 5• | ∗6• 6• | ∗7• 7• | ∗8• 8•' && trays.every((t) => t.sign && t.least >= 44),
      'the bag of rosettes, opened, sorts them by their turn, from none to an eighth: on each tray the one with mirrors over the one without, each key 44 px or more', `(${trays.map((t) => t.keys).join(' | ')}; keys of ${Math.round(Math.min(...trays.map((t) => t.least)))} px)`);
    await C.click('.famous-tile[data-id="rosette-6"]');
    await C.waitForFunction(() => window.orbiflow.state().sig === '6•' && !document.getElementById('famous').open, null, { timeout: 15000 }).catch(() => null);
    await jetsUp(C).catch(() => null);
    const s6 = await C.evaluate(() => ({ sig: window.orbiflow.state().sig, print: window.orbiflow.state().print, address: window.orbiflow.state().address, open: document.getElementById('famous').open, jets: window.orbiflow.jets() ? window.orbiflow.jets().jets.length : 0 }));
    ok(s6.sig === '6•' && s6.print === 'jets' && s6.address === 'k=6.&print=jets' && !s6.open && s6.jets === 2, 'a key of the bag (6•) puts that rosette on the page, with its Jets, and the sheet goes away', `(${JSON.stringify(s6)})`);
    await cc.close();
    // (on a phone: the eight bags two a row, nothing cut off; the open bag's keys large enough for a finger)
    const { ctx: pc, page: P } = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'k=5.', true, true);
    await rest(P);
    // (a finger that holds the key until the long book is up)
    const key = await P.locator('#famous-key').boundingBox(), cdp = await pc.newCDPSession(P);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: key.x + key.width / 2, y: key.y + key.height / 2, id: 1 }] });
    await P.waitForFunction(() => document.getElementById('famous').open, null, { timeout: 8000 }).catch(() => null);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await P.evaluate(() => { const d = document.getElementById('famous'); return Promise.all(d.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => null))); });
    const pb = await P.evaluate(() => { const body = document.getElementById('famous-body').getBoundingClientRect(); return [...document.querySelectorAll('#famous-list .famous-bag')].map((b) => { const r = b.getBoundingClientRect(); return { cat: b.dataset.cat, y: Math.round(r.top), w: r.width, h: r.height, inside: r.left >= body.left - 0.5 && r.right <= body.right + 0.5 && r.right <= innerWidth + 0.5 }; }); });
    await P.tap('.famous-bag[data-cat="rosettes"] .famous-sign');
    await P.waitForFunction(() => document.querySelectorAll('#famous-list .famous-tray').length > 0);
    await P.evaluate(() => { const d = document.getElementById('famous'); return Promise.all(d.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => null))); });
    const pk = await P.evaluate(() => [...document.querySelectorAll('#famous-list .famous-tile')].map((k) => { const r = k.getBoundingClientRect(); return { t: k.textContent.trim(), s: Math.min(r.width, r.height), inside: r.left >= 0 && r.right <= innerWidth + 0.5 }; }));
    await P.tap('.famous-tile[data-id="rosette-star-3"]');
    await P.waitForFunction(() => window.orbiflow.state().sig === '*3•' && !document.getElementById('famous').open, null, { timeout: 15000 }).catch(() => null);
    const ps = await state(P);
    ok(pb.length === 8 && rowsOf(pb) === '2,2,2,2' && pb.every((b) => b.inside && b.w >= 150 && b.h >= 118) && pk.length === 16 && pk.every((k) => k.inside && k.s >= 44) && ps.sig === '*3•' && ps.print === 'jets',
      'on a phone (390 by 844) the eight bags stand two a row, none cut off; the rosettes\' sixteen keys are 44 px or more, and a tap on ∗3• opens it', `(rows of ${rowsOf(pb)}; keys of ${Math.round(Math.min(...pk.map((k) => k.s)))} px; ${ps.sig}, ${ps.print})`);
    await pc.close();
  }

  // -- a lone cone point, a lone corner: bad orbifolds still, and each offers its rosette first
  {
    const { ctx: bc, page: B } = await open(desk(1100, 800), 'k=5', true, true);
    await rest(B);
    // (the neighbours' keys are in the (i) card since Sun 13 Dec 2026: his note of 08:45, "I don't need that completion")
    const card = async (on) => { await B.click(on ? '#info-btn' : '#about-close'); await B.waitForFunction((want) => (window.orbiflow.state().info === true) === want, on, { timeout: 8000 }).catch(() => null); await aboutRest(B); };
    const offers = () => B.evaluate(() => ({ kind: window.orbiflow.state().kind, tries: [...document.querySelectorAll('#about .ab-tries .try-btn')].map((b) => b.textContent.trim()) }));
    await card(true);
    const b5 = await offers();
    await B.click('#about .ab-tries .try-btn');
    await B.waitForFunction(() => window.orbiflow.state().sig === '5•', null, { timeout: 15000 }).catch(() => null);
    const after = await state(B);
    if (after.info) await card(false);
    await pick(B, '*3'); await B.press('#custom-in', 'Enter').catch(() => null);
    await B.waitForFunction(() => window.orbiflow.state().kind === 'B', null, { timeout: 15000 }).catch(() => null);
    await rest(B);
    await card(true);
    const b3 = await offers();
    ok(b5.kind === 'B' && b5.tries[0] === '5•' && after.sig === '5•' && after.kind === 'E' && after.print === 'jets' && b3.kind === 'B' && b3.tries[0] === '∗3•',
      'a lone cone point (5) is still Thurston\'s teardrop, with no geometry, and a lone corner (∗3) the same: the first neighbour each offers is its rosette (5•, ∗3•), the same point on a plane that runs out, and the key opens it', `(5 offers ${b5.tries.join(' ')}; ∗3 offers ${b3.tries.join(' ')})`);
    await bc.close();
  }

  // -- by night, and nothing went wrong on the way
  {
    const { ctx: dc, page: D } = await open(desk(1100, 800, 'dark'), 'k=*5.', true, true);
    await jetsUp(D);
    await D.evaluate(() => window.orbiflow.jetsStep(200)); await waitFrames(D, 4);
    const g = await symOf(D, [['turn', TURN / 5, false], ['mirror', 0, true], ['half', Math.PI / 5, false]]);
    ok(g.col > 3 && g.turn < 20 && g.mirror < 20 && g.half > 3 * Math.max(g.turn, g.mirror), 'by night the rosette ∗5• runs the same: its Jets on a dark ground, with its five turns and its mirrors', `(${f1(g.col)} % coloured; turn ${f1(g.turn)}, mirror ${f1(g.mirror)}, half a turn of its own ${f1(g.half)})`);
    await dc.close();
  }
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 24);
