import path from 'node:path';
import { here, section, errors, ok, waitFrames, baseFor, open, rest } from '../harness.mjs';
import { gvCorner, gvNoUnfold } from '../helpers/gv-corner.mjs';

section('his ask of Fri 11 Dec 2026 ("try to find add unfolding animations to the missing categories"): every rosette and every frieze of the catalogue goes from its own figure, which the sheet stands on exactly, to its tile and its copies; a surface with several mirrors unfolds too', async () => {
  let { ctx: xc, page: P } = await open({ viewport: { width: 900, height: 700 } }, 'k=5.&tab=surface&coat=plane', true, true);
  const err0 = errors.length;
  const us = () => P.evaluate(() => window.orbiflow.unfold.state());
  // The surfaces are the catalogue's own (famous-data.js): a rosette or a frieze added there is looked at here.
  // How each opens: a cone, a tube and a pillow's end are rolled shut and slit; 2∗∞ opens like a fan; the band is cut
  // across; a wedge and a strip between mirrors are not folded. How many copies the pattern has: a rosette's group,
  // a frieze's row (unfold-open.js, OPEN.reach).
  const FAM = (await import(path.join(here, '..', 'src', 'famous-data.js'))).FAMOUS;
  const LIST = FAM.entries.filter((e) => (e.cat === 'rosettes' && e.ascii !== '.') || e.cat === 'friezes').map((e) => e.ascii);
  const FOLD = { ii: 'roll', 'i*': 'roll', '22i': 'roll', '2*i': 'fan', ix: 'band', '*ii': 'disc', '*22i': 'disc' }, ROW = { ii: 3, ix: 3, 'i*': 6, '*ii': 5, '22i': 5, '2*i': 11, '*22i': 10 };
  const foldOf = (s) => FOLD[s] || (s[0] === '*' ? 'disc' : 'roll');
  const copiesOf = (s) => (ROW[s] !== undefined ? ROW[s] : s === '*.' ? 2 : s[0] === '*' ? 2 * parseInt(s.slice(1), 10) : parseInt(s, 10));
  // (a strip between mirrors is drawn with a swell on the page: its tile lies down from it, a motion; the others do not move)
  const SWELL = new Set(['*ii', '*22i']);
  const bad = [], kinds = [], jumps = [], loose = [], out = [], said = [], notes = [], seats = [], seatSaid = [], same = [], sameSaid = [], slow = [], slowSaid = [];
  let worstJump = 0, worstStep = 0;
  // (the picture's ink: what has a colour. alone: the sheet with the page's figure put out of sight under it.)
  const inkOf = async (alone = false) => {
    // (the page's marks are out of sight both times: each stands a little beyond its point, outside the outline that is
    // measured here, and since Sat 12 Dec 2026 it has its feature's colour, where it was a gray and so no ink)
    const away = alone ? ['c3', 'labels3'] : ['labels3'];
    await P.evaluate((ids) => { for (const id of ids) { const el = document.getElementById(id); el.dataset.was = el.style.visibility; el.style.visibility = 'hidden'; for (const c of id === 'labels3' ? el.children : []) { c.dataset.was = c.style.visibility; c.style.visibility = 'hidden'; } } }, away);
    const shot = (await P.locator('#stage3').screenshot()).toString('base64');
    await P.evaluate((ids) => { for (const id of ids) { const el = document.getElementById(id); for (const c of [el, ...(id === 'labels3' ? el.children : [])]) { c.style.visibility = c.dataset.was || ''; delete c.dataset.was; } } }, away);
    return P.evaluate(async (b64) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const W = img.width, H = img.height, o = document.createElement('canvas'); o.width = W; o.height = H;
      const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
      const box = document.getElementById('stage3').getBoundingClientRect(), k = H / box.height;
      const top = Math.floor((document.getElementById('unf-nav').getBoundingClientRect().top - box.top) * k) - 4;
      const d = g.getImageData(0, 0, W, top).data;
      let x0 = W, x1 = -1, y0 = top, y1 = -1, n = 0;
      for (let y = 0; y < top; y++) for (let x = 0; x < W; x++) {
        const i = 4 * (y * W + x), R = d[i], G = d[i + 1], B = d[i + 2];
        // (the sheet's own two colours, a teal and a sand: its seams' lines and its mirrors' are other colours, and
        // run on to the rim at their full strength where the sheet has paled)
        const teal = G - R > 22 && B - R > 12, sand = R - B > 30 && G - B > 18 && R >= G - 12;
        if (!(teal || sand)) continue;
        n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
      return { w: x1 - x0, h: y1 - y0, n, x0, x1, y0, y1 };
    }, shot);
  };
  for (const sig of LIST) {
    await P.goto(baseFor() + '#k=' + encodeURIComponent(sig) + '&tab=surface&coat=plane&unf=1'); await P.reload();
    const up = await P.waitForFunction(() => window.orbiflow && window.orbiflow.unfold && window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 30000 }).then(() => true, () => false);
    if (!up) { bad.push(`${sig}: the view did not open`); continue; }
    await waitFrames(P, 3);
    const a = await us(), corner = await gvCorner(P), still = foldOf(sig) === 'disc';
    // (on its own figure: each marked point of the sheet on the figure's own point, as the Surface's camera sees them)
    await P.evaluate(() => window.orbiflow.unfold.to(0)); await waitFrames(P, 3); await rest(P);
    const seat = await P.evaluate(() => {
      const u = window.orbiflow.unfold.state(), S3 = window.orbiflow.stage, P3 = S3.pose, one = P3 && P3.pieces && P3.pieces.length === 1 ? P3.pieces[0] : null, tb = one && one.tube;
      // (a cone's point, a pillow's two, the folded strip's: each where the figure has its tip)
      const pts = tb ? (tb.cones || []).map((ic) => [one.c[0] + ic.tip[0], one.c[1] + ic.tip[1], one.c[2] + ic.tip[2]]) : [];
      const px = pts.map((p) => S3.project(p));
      let far = 0;
      for (const q of px) far = Math.max(far, u.marks.length ? Math.min(...u.marks.map((m) => Math.hypot(q.x - m.x, q.y - m.y))) : 1e9);
      return { marks: u.marks.length, px: Math.min(u.box[0], u.box[1]), pts: px.length, far, moving: window.orbiflow.state().moving };
    });
    if (seat.pts) {
      const tol = 0.012 * seat.px + 1;
      seatSaid.push(`${sig} ${seat.far.toFixed(1)}`);
      if (!(seat.marks >= seat.pts && seat.far < tol && !seat.moving)) seats.push(`${sig}: ${seat.marks} marks for ${seat.pts} points of the figure, a point ${seat.far.toFixed(1)} px from the nearest mark, ${tol.toFixed(1)} allowed`);
    }
    const r = await P.evaluate(() => {
      const U = window.orbiflow.unfold, el = (id) => document.getElementById(id);
      const held = (u) => { const c = window.orbiflow.stage.camera(); return !!c && !!u.frame && Math.hypot(c.target[0] - u.frame.c[0], c.target[1] - u.frame.c[1], c.target[2] - u.frame.c[2]) < 1e-6 * u.frame.r && Math.abs(c.radius - u.frame.r) < 1e-6 * u.frame.r; };
      const strip = el('unf-nav').getBoundingClientRect().top - el('unfc').getBoundingClientRect().top;
      const at = (j) => { U.to(j); const u = U.state(); return { j: u.j, w: u.w, t: u.t, tile: u.tile, page: u.page, guest: u.guest, r: u.frame.r, c: u.frame.c, bad: u.nonFinite, held: held(u), stop: u.stop, n: u.marks.length, shown: u.shown, low: Math.max(0, ...u.marks.map((m) => m.y - strip)), side: Math.max(0, ...u.marks.map((m) => Math.max(-m.x, m.x - u.box[0], -m.y))) }; };
      const b = at(0), u0 = U.state(), sameHome = Math.hypot(b.c[0] - u0.home.c[0], b.c[1] - u0.home.c[1], b.c[2] - u0.home.c[2]) < 1e-9 * u0.home.r && Math.abs(b.r - u0.home.r) < 1e-9 * u0.home.r;
      // (no jump where one part of the journey gives way to the next: the frame a hair before and a hair after)
      const e = 1e-4, A = u0.a, cuts = [[0, e], [A * u0.lam - e, A * u0.lam + e], [A - e, A + e], [1 - e, 1]];
      let jump = 0;
      for (const [x, y] of cuts) { const p = at(Math.max(0, x)), q = at(Math.min(1, y)); jump = Math.max(jump, Math.abs(Math.log(q.r / p.r)), Math.hypot(q.c[0] - p.c[0], q.c[1] - p.c[1], q.c[2] - p.c[2]) / p.r); }
      // (along the pattern's half, a hundred steps: the eye backs away, never comes nearer, and by little at a step)
      let back = 0, step = 0, prev = at(A);
      for (let i = 1; i <= 100; i++) { const f = at(A + ((1 - A) * i) / 100); back = Math.max(back, (prev.r - f.r) / prev.r); step = Math.max(step, Math.abs(Math.log(f.r / prev.r))); prev = f; }
      // (and what a frame of the journey costs here: the whole way in two hundred steps, each mapped and handed to the renderer)
      const t0 = performance.now();
      let most = 0;
      for (let i = 0; i <= 200; i++) { const s0 = performance.now(); U.to(i / 200); most = Math.max(most, performance.now() - s0); }
      const mean = (performance.now() - t0) / 201;
      const m = at(0.3), tile = at(A), mid = at(0.75), end = at(1);
      const note = [...document.querySelectorAll('#unf-pop p')].filter((p) => getComputedStyle(p).display !== 'none').map((p) => p.textContent.trim());
      const v = el('unfview');
      return { b, sameHome, jump, back, step, mean, most, m, tile, mid, end, a: A, lam: u0.lam, lead: u0.lead, exact: !!u0.leadExact, geo: v.dataset.geo, fold: v.dataset.fold, open: v.dataset.open, note, ticks: u0.ticks.filter((t) => t.main).map((t) => t.label).join(' | ') };
    });
    // (the sheet as it has come up, the page's figure out of sight under it, against the figure a moment before:
    // it stands where the figure does, so the picture's ink is as wide and as tall, in the same place)
    await P.evaluate(() => window.orbiflow.unfold.to(0)); await waitFrames(P, 3);
    const fig = await inkOf();
    await P.evaluate((j) => window.orbiflow.unfold.to(j), (SWELL.has(sig) ? 0.2 : 0.7) * r.a * r.lam); await waitFrames(P, 3);
    const sheet = await inkOf(true), uu = await us();
    await P.evaluate(() => window.orbiflow.unfold.to(0)); await waitFrames(P, 2);
    // (each side of the ink's box, the sheet's against the figure's. A wedge's two mirrors are thick tubes on the
    // figure, which meet over its corner and hide the sheet there, and lines on the sheet: its foot is the sheet's
    // own corner, lower by what the tubes hid)
    const tol = 0.035 * Math.max(fig.w, fig.h) + 4, foot = sig[0] === '*' && sig !== '*.' && sig.endsWith('.') ? 0.13 * fig.h : tol;
    const off = [Math.abs(sheet.x0 - fig.x0), Math.abs(sheet.x1 - fig.x1), Math.abs(sheet.y0 - fig.y0), Math.abs(sheet.y1 - fig.y1)];
    sameSaid.push(`${sig} ${fig.w}×${fig.h} then ${sheet.w}×${sheet.h}`);
    if (!(fig.n > 1500 && sheet.n > 1500 && uu.guest > 0.5 && off[0] < tol && off[1] < tol && off[2] < tol && off[3] < foot && sheet.n > 0.7 * fig.n && sheet.n < 1.3 * fig.n))
      same.push(`${sig}: the figure's ink is ${fig.w}×${fig.h} px from (${fig.x0}, ${fig.y0}), ${fig.n} px of it; the sheet over it ${sheet.w}×${sheet.h} from (${sheet.x0}, ${sheet.y0}), ${sheet.n} px; its sides are ${off.join(', ')} px off, ${tol.toFixed(0)} allowed (the sheet ${uu.guest.toFixed(2)} in)`);
    const order = copiesOf(sig), key = 'e:' + sig, few = order <= 3;
    const okA = a.id === key && corner.key === key && !!corner.unf && corner.unf.hit && corner.none === '0' && a.stop === 'pattern' && a.shown === a.copies && a.copies === order && a.nonFinite === 0 && a.print === 'shapes' && !!a.stats && a.stats.triangles > 0 && a.page === 0 && a.guest === 1;
    const okB = r.b.j === 0 && r.b.bad === 0 && r.b.page === 1 && r.b.guest === 0 && r.sameHome && r.b.stop === 'surface';
    const okM = r.m.bad === 0 && (still ? r.m.w > 0.55 && r.m.w < 0.65 && r.m.t === 0 : r.m.w === 1 && r.m.t > 0 && r.m.t < 1) && r.tile.stop === 'tile' && r.tile.bad === 0 && r.tile.shown <= 1 && (few ? r.mid.shown >= 1 : r.mid.shown > 1 && r.mid.shown <= a.copies) && r.end.stop === 'pattern' && r.end.bad === 0 && r.end.shown === a.copies;
    if (!(okA && okB && okM)) bad.push(`${sig}${okA ? '' : ` (at the pattern: key ${corner.key}, ${a.shown} of ${a.copies} copies, ${order} looked for, print ${a.print})`}${okB ? '' : ' (on its figure)'}${okM ? '' : ` (between: at 0.3 w ${r.m.w} t ${r.m.t}; the tile ${r.tile.stop}, ${r.tile.shown} shown; at 0.75 ${r.mid.shown} shown)`}`);
    const lead = SWELL.has(sig) ? 'plate' : 'fade';
    if (!(r.lead === lead && r.exact === !SWELL.has(sig) && Math.abs(r.a - 0.5) < 1e-9 && (still ? r.lam === 1 : r.lam > 0.05 && r.lam < 0.6) && r.ticks === 'surface | tile | pattern' && r.geo === 'e' && r.fold === foldOf(sig) && r.open === '1')) kinds.push(`${sig}: ${r.lead}${r.exact ? ', exact' : ''}, the tile at ${r.a}, the first leg ${r.lam.toFixed(3)} of its half, ${r.ticks}, ${r.geo}/${r.fold}, open ${r.open}`);
    worstJump = Math.max(worstJump, r.jump); worstStep = Math.max(worstStep, r.step);
    if (!(r.jump < 2e-3 && r.back < 1e-9 && r.step < 0.12)) jumps.push(`${sig} ${(100 * r.jump).toFixed(2)} % at a seam of the journey, ${(100 * r.back).toExponential(1)} % back, ${(100 * r.step).toFixed(1)} % at a step`);
    if (!(r.b.held && r.m.held && r.tile.held && r.mid.held && r.end.held)) loose.push(sig);
    for (const [name, v] of [['tile', r.tile], ['pattern', r.end]]) if (v.low > 2 || v.side > 0) out.push(`${sig} at the ${name}: ${v.low.toFixed(0)} px into the strip, ${v.side.toFixed(0)} px out of the box`);
    // (the note: a flat sheet, or a tile beside its mirrors; that it runs on; and nothing of a globe or a disc)
    if (!(r.note.length === 3 && (still ? /between mirrors/ : /^A sheet of paper/).test(r.note[0]) && r.note.some((t) => /runs on without end/.test(t)) && !r.note.some((t) => /sphere|globe|hyperbolic|Poincaré|polygon/.test(t)))) notes.push(`${sig}: ${r.note.length} paragraphs, "${(r.note[0] || '').slice(0, 44)}"`);
    slowSaid.push(`${sig} ${r.mean.toFixed(1)}/${r.most.toFixed(0)}`);
    if (!(r.mean < 6)) slow.push(`${sig}: ${r.mean.toFixed(1)} ms a step, ${r.most.toFixed(0)} at most`);
    said.push(`${sig} ${a.shape} ${a.copies}`);
  }
  ok(LIST.length >= 22 && bad.length === 0, `each of the catalogue's ${LIST.length} rosettes and friezes (all but the plane with no symmetry) has the Unfold key and unfolds in the box: the page's own figure in its own frame, the sheet, the tile, and its copies (a rosette's whole group; a frieze's row), with no bad point on the way`, `(${bad.length ? 'not: ' + bad.join('; ') : said.join('; ')})`);
  ok(kinds.length === 0, 'every one has three places, surface — tile — pattern, the tile in the middle; the sheet stands on the page\'s figure exactly and nothing moves in the first leg, but for the two strips between mirrors, whose tile lies down from the swell the page draws; a wedge and a strip are not folded (the first leg is their whole first half); the view is told that the surface runs on', kinds.join('; '));
  ok(same.length === 0 && sameSaid.length === LIST.length, 'the sheet stands exactly where the page\'s figure does: seen alone as it comes up, its own two colours reach as far to every side as the figure\'s did, within a thirtieth of the picture (a wedge\'s foot apart: the figure\'s two mirrors are thick where they meet, and hide its corner), and cover as much within three tenths; its rim pales as the figure\'s does', same.length ? same.join('; ') : `(${sameSaid.join('; ')})`);
  ok(seats.length === 0 && seatSaid.length === 9, 'and its marked points are on the figure\'s own: a cone\'s point on the cone\'s tip, the two cone points of 22∞ on the two ends of the pillow\'s seam, the cone point of 2∗∞ on the tip of its spike, as the Surface\'s own camera sees them', seats.length ? seats.join('; ') : `(px apart at most: ${seatSaid.join(', ')})`);
  ok(jumps.length === 0, 'the frame does not jump where one part of the journey gives way to the next, and over the pattern the eye backs away without ever coming nearer, by a tenth of the frame at a hundredth of the way at most', jumps.length ? `(${jumps.join('; ')})` : `(${(100 * worstJump).toFixed(3)} % of the frame at most, a hair before to a hair after; ${(100 * worstStep).toFixed(1)} % at a step at most)`);
  ok(loose.length === 0, 'and the Surface\'s camera holds the frame the view asks for, at once, at every place', loose.join(' '));
  ok(out.length === 0, 'at the tile and at the pattern the marked points are in the box and above the strip', out.join('; '));
  ok(notes.length === 0, 'the question mark\'s note speaks of a flat sheet of paper, or of a tile that lies beside its mirrors (not of a polygon with a mirror along every side: it has a rim that runs on), says that the surface runs on where the sheet pales, and nowhere speaks of a sphere, a globe or the hyperbolic plane', notes.join('; '));
  ok(slow.length === 0, 'a step of the journey (the sheet mapped, or its copies, and handed to the renderer) takes under 6 ms on this machine, on every one of them', slow.length ? slow.join('; ') : `(ms a step, and at most: ${slowSaid.join(', ')})`);

  // -- the rim that runs on thins away: the sheet's ink falls off toward it, and no line is drawn along it
  await P.goto(baseFor() + '#k=' + encodeURIComponent('*5.') + '&tab=surface&coat=plane&unf=0.5'); await P.reload();
  await P.waitForFunction(() => window.orbiflow && window.orbiflow.unfold && window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 30000 }); await waitFrames(P, 3);
  const rim = await (async () => {
    const shot = (await P.locator('#unfc').screenshot()).toString('base64');
    return P.evaluate(async (b64) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const o = document.createElement('canvas'); o.width = img.width; o.height = img.height;
      const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
      const c = document.getElementById('unfc').getBoundingClientRect(), k = img.width / c.width;
      // the wedge's corner (its one mark) and the middle of its rim: the tile's point at 0.4, 0.8 and 0.97 of the way between them
      const U = window.orbiflow.unfold, u = U.state(), m = u.marks[0], W = u.frame;
      const top = U.probe([0, -0.95 + 1.9, 0]).screen, sat = (f) => { const x = Math.round((m.x + f * (top[0] - m.x)) * k), y = Math.round((m.y + f * (top[1] - m.y)) * k), d = g.getImageData(x, y, 1, 1).data; return Math.max(d[0], d[1], d[2]) - Math.min(d[0], d[1], d[2]); };
      return { in: sat(0.4), near: sat(0.8), at: sat(0.97), r: W.r };
    }, shot);
  })();
  ok(rim.in > 40 && rim.near < rim.in && rim.at < 0.5 * rim.in, 'the tile of ∗5• pales toward its rim, as the page\'s figure does: up the middle of the wedge the sheet has its full colour at four tenths of the way, less at eight, and less than half of it at the rim', `(how far from gray: ${rim.in} at 0.4, ${rim.near} at 0.8, ${rim.at} at 0.97)`);

  // -- the key itself, on the page as it ships: one press takes a rosette all the way to its pattern; Escape shuts the view
  await xc.close();
  ({ ctx: xc, page: P } = await open({ viewport: { width: 900, height: 700 } }, 'k=5.&tab=surface&coat=plane', true, true, false, { shipped: true }));
  await rest(P);
  const c0 = await gvCorner(P);
  await P.click('#unf-open');
  const toPattern = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && !u.playing && !u.resting && !u.holding && u.stop === 'pattern'; }, null, { timeout: 40000 }).then(() => true, () => false);
  const t2 = await us(), addr = await P.evaluate(() => window.orbiflow.state().address);
  await P.keyboard.press('Escape'); await waitFrames(P, 3);
  const t3 = await us();
  ok(c0.key === 'e:5.' && !!c0.unf && c0.unf.hit && c0.shut && c0.none === '0' && c0.off === 'false' && toPattern && t2.plays >= 2 && t2.nonFinite === 0 && t2.shown === 5 && t2.copies === 5 && /(^|&)unf=1(&|$)/.test(addr) && !t3.open,
    'on 5• the key is in the Surface\'s corner, and is not gray; one press, and the cone opens by itself to its sector, rests, and makes its five copies round the cone point, and the address says so; Escape shuts the view',
    `(key ${c0.key}; to the pattern: ${toPattern}, in ${t2.plays} plays; ${t2.shown} of ${t2.copies} copies; ${addr}; open after Escape: ${t3.open})`);
  await xc.close();

  // -- a phone: a frieze's row is in the box, above the strip
  ({ ctx: xc, page: P } = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'k=ii&tab=surface&coat=plane&unf=1', true, true));
  await P.waitForFunction(() => window.orbiflow && window.orbiflow.unfold && window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 30000 }); await waitFrames(P, 3);
  const ph = await inkOf(), pu = await us(), pc = await gvCorner(P);
  ok(pu.shown === 3 && pu.copies === 3 && ph.n > 1500 && ph.w > 0.5 * pu.box[0] * 2 && ph.w <= pu.box[0] * 2 && ph.x0 > 0 && ph.x1 < pu.box[0] * 2 - 1 && !!pc.unf && pc.unf.hit && pc.unf.w >= 36, 'on a phone the three tiles of ∞∞ lie in a row across the box, more than half of its width and none of it cut off, and the key is there to be pressed', `(ink ${ph.w}×${ph.h} px of a box ${pu.box[0] * 2} wide; ${pu.shown} of ${pu.copies} copies)`);
  await xc.close();

  // (The first leg. What the page draws as one ball with a neck, a mirror's rim with no corner or a funnel, beside cone
  // points and cusps, starts with a motion: the sheet comes up on the ball and the ball becomes the sheet, unfold-lead.js
  // necksPlan. His note of 18:27 that evening, on 22×: "I need to make sure the transitions are nice at the very
  // beginning". A tube whose mirror has corners, ∗22∗, and a plate with half funnels, ∗|∗|∗, start on theirs too since
  // his note of 20:54: "I need smooth transitions for all examples".
  // Which a surface is, is asked of the page's own figure.)
  const MODEL = await import(path.join(here, '..', 'src', 'model.js')), FIGURE = await import(path.join(here, '..', 'src', 'figure.js')), LAYOUT = await import(path.join(here, '..', 'src', 'figure-layout.js'));
  const neckBall = (sig) => {
    try {
      const m = MODEL.makeModel(MODEL.parseSignature(sig));
      if (m.kind !== 'H') return false;
      const view = { orders: m.st.orders, pieces: MODEL.piecesOf(m), cuts: MODEL.cutsOf(m) }, pose = FIGURE.pose(LAYOUT.build(view), view), b = pose.pieces.length === 1 ? pose.pieces[0] : null;
      return !!b && !b.shape && !(pose.tubes || []).length && (b.ends || []).length >= 2 && b.ends.every((e) => e.kind === 'spike' || e.kind === 'mirror') && b.ends.some((e) => e.kind === 'mirror');
    } catch { return false; }
  };
  /** The page draws it as one plate with one cone point on it and corners on its mirror, none of them at infinity. */
  const conePlate = (sig) => {
    try {
      const m = MODEL.makeModel(MODEL.parseSignature(sig));
      if (m.kind !== 'H') return false;
      const view = { orders: m.st.orders, pieces: MODEL.piecesOf(m), cuts: MODEL.cutsOf(m) }, pose = FIGURE.pose(LAYOUT.build(view), view), b = pose.pieces.length === 1 ? pose.pieces[0] : null;
      return !!b && b.shape === 'plate' && !!b.plate && (b.plate.interiorCones || []).length === 1 && (b.plate.cornerPts || []).length > 0 && !b.plate.cornerPts.some((c) => c.ideal);
    } catch { return false; }
  };
  // -- several mirrors: the pair of pants with a mirror round each leg, ∗∗∗, and ∗22∗
  ({ ctx: xc, page: P } = await open({ viewport: { width: 900, height: 700 } }, 'k=***&tab=surface&coat=plane', true, true));
  const sev = [], sevSaid = [];
  for (const [sig, key, shape] of [['***', 'h:***', 'pair of pants'], ['*22*', 'h:*2.2*', 'sleeve']]) {
    await P.goto(baseFor() + '#k=' + encodeURIComponent(sig) + '&tab=surface&coat=plane&unf=1'); await P.reload();
    const up = await P.waitForFunction(() => window.orbiflow && window.orbiflow.unfold && window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 30000 }).then(() => true, () => false);
    if (!up) { sev.push(`${sig}: the view did not open`); continue; }
    await waitFrames(P, 3);
    const a = await us(), corner = await gvCorner(P);
    const r = await P.evaluate(() => {
      const U = window.orbiflow.unfold, at = (j) => { U.to(j); const u = U.state(); return { t: u.t, w: u.w, bad: u.nonFinite, stop: u.stop, shown: u.shown, mirrors: u.mirrors, edges: u.edges, page: u.page }; };
      return { b: at(0), m: at(0.3), tile: at(0.5), end: at(1), lead: U.state().lead, fold: document.getElementById('unfview').dataset.fold, geo: document.getElementById('unfview').dataset.geo };
    });
    sevSaid.push(`${sig} ${a.shape} ${a.copies} copies, ${r.tile.mirrors} of ${r.tile.edges} edges mirrors`);
    if (!(a.id === key && corner.key === key && a.shape === shape && a.stop === 'pattern' && a.shown === a.copies && a.copies > 40 && a.nonFinite === 0 && r.b.page === 1 && r.b.stop === 'surface' && r.m.t > 0 && r.m.t < 1 && r.m.bad === 0 && r.tile.stop === 'tile' && r.tile.bad === 0 && r.tile.mirrors >= 3 && r.tile.edges > r.tile.mirrors && r.end.shown === a.copies && r.fold === 'hinge' && r.geo === 'h' && r.lead === (neckBall(sig) ? 'necks' : 'tube')))
      sev.push(`${sig}: key ${corner.key}, "${a.shape}", ${a.shown} of ${a.copies} copies, ${r.tile.mirrors} mirrors of ${r.tile.edges} edges, ${r.geo}/${r.fold}, lead ${r.lead}, bad ${r.m.bad}/${r.tile.bad}`);
  }
  ok(sev.length === 0 && sevSaid.length === 2, '∗∗∗ and ∗22∗ unfold: the pair of pants opens along its three seams into the tile of two right-angled hexagons, its three mirrors in red, and its copies fill the disc; ∗22∗ likewise', sev.length ? sev.join('; ') : `(${sevSaid.join('; ')})`);

  // -- funnels: every entry of the catalogue with a funnel or a half funnel and no handle (the page's own list). One
  // that has an area inside its waists unfolds: the sheet ends in a collar beyond each waist, which pales; the tile
  // is cut at the waists, and no copy lies across one. One that is all funnel (ff, 22f) has a gray key.
  const funnelled = FAM.entries.map((e) => e.ascii).filter((a) => /[f|]/.test(a) && !/[ox]/.test(a));
  const fun = [], funSaid = [], flat = [];
  for (const sig of funnelled) {
    await P.goto(baseFor() + '#k=' + encodeURIComponent(sig) + '&tab=surface&coat=plane&unf=1'); await P.reload();
    await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && !window.orbiflow.state().moving, null, { timeout: 30000 }).catch(() => null);
    const st = await P.evaluate(() => ({ key: window.orbiflow.state().unfold, why: window.orbiflow.state().unfoldWhy }));
    if (!st.key) { if (st.why === 'All funnel: no tile to unfold') flat.push(sig); else fun.push(`${sig}: no key, "${st.why}"`); continue; }
    const up = await P.waitForFunction(() => window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 40000 }).then(() => true, () => false);
    if (!up) { fun.push(`${sig}: the view did not open`); continue; }
    await waitFrames(P, 3);
    const a = await us();
    const r = await P.evaluate(() => {
      const U = window.orbiflow.unfold, v = document.getElementById('unfview'), at = (j) => { U.to(j); const u = U.state(); return { t: u.t, bad: u.nonFinite, stop: u.stop, shown: u.shown, page: u.page }; };
      const b = at(0), m = at(0.3), tile = at(0.5), end = at(1);
      const note = [...document.querySelectorAll('#unf-pop p')].filter((p) => getComputedStyle(p).display !== 'none').map((p) => p.textContent.trim());
      return { b, m, tile, end, lead: U.state().lead, fold: v.dataset.fold, geo: v.dataset.geo, open: v.dataset.open, runsOn: note.some((t) => /runs on without end/.test(t)) };
    });
    funSaid.push(`${sig} ${a.copies}`);
    if (!(a.id === st.key && /[f|]/.test(st.key) && a.stop === 'pattern' && a.shown === a.copies && a.copies >= 13 && a.nonFinite === 0 && r.b.page === 1 && r.b.stop === 'surface' && r.m.bad === 0 && r.tile.stop === 'tile' && r.tile.bad === 0 && r.end.shown === a.copies && r.geo === 'h' && r.open === '1' && r.runsOn && r.lead === (neckBall(sig) ? 'necks' : 'plate')))
      fun.push(`${sig}: key ${st.key}, ${a.shown} of ${a.copies} copies at ${a.stop}, ${r.geo}/${r.fold}, open ${r.open}, the note says it runs on: ${r.runsOn}, lead ${r.lead}, bad ${r.m.bad}/${r.tile.bad}`);
  }
  ok(fun.length === 0 && funSaid.length >= 8 && flat.join(' ') === 'ff 22f', `every entry of the catalogue with a funnel or a half funnel and no handle (${funnelled.length} of them, from the page's own list): each that has an area inside its waists unfolds to its tile and its copies with no bad point, and its note says that the surface runs on; the two that are all funnel have a gray key that says so`, fun.length ? fun.join('; ') : `(${funSaid.join(', ')}; all funnel: ${flat.join(' ')})`);
  // -- the first leg of every ball with necks in the catalogue (the page's own list, the page's own figure): a motion.
  // The sheet comes up ON the figure. By the picture: the figure's ink at the start, and the sheet's a quarter of the
  // way through the leg with the figure put out of sight under it (the sheet is all there by then, and has not begun
  // to move: unfold-first-leg.js, leadLook), share nearly every pixel. Measured on the mini, Fri 11 Dec 2026: 98.6 to 99.6 % of
  // what either inks; with the fade this replaces, 26 to 77 %, the sheet standing there as another shape. And the
  // leg has no bad point, the page's figure whole at its start and the sheet alone at its end.
  const inkShot = async (alone) => {
    if (alone) await P.evaluate(() => { for (const id of ['c3', 'labels3']) document.getElementById(id).style.visibility = 'hidden'; });
    const shot = (await P.locator('#stage3').screenshot()).toString('base64');
    if (alone) await P.evaluate(() => { for (const id of ['c3', 'labels3']) document.getElementById(id).style.visibility = ''; });
    return shot;
  };
  const sharedInk = (figShot, sheetShot) => P.evaluate(async ([fa, fb]) => {
    const mask = async (b64) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const W = img.width, H = img.height, o = document.createElement('canvas'); o.width = W; o.height = H;
      const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
      const box = document.getElementById('stage3').getBoundingClientRect(), k = H / box.height, top = Math.floor((document.getElementById('unf-nav').getBoundingClientRect().top - box.top) * k) - 4;
      const d = g.getImageData(0, 0, W, top).data, m = new Uint8Array(W * top);
      // (ink: what is not the ground's colour, by a fair margin. The figure's dark bands and coloured bells count, and so does a collar that has paled.)
      for (let i = 0; i < W * top; i++) m[i] = Math.abs(d[4 * i] - d[0]) + Math.abs(d[4 * i + 1] - d[1]) + Math.abs(d[4 * i + 2] - d[2]) > 24 ? 1 : 0;
      return m;
    };
    const A = await mask(fa), B = await mask(fb);
    let both = 0, onlyA = 0, onlyB = 0;
    for (let i = 0; i < A.length; i++) { if (A[i] && B[i]) both++; else if (A[i]) onlyA++; else if (B[i]) onlyB++; }
    return { fig: both + onlyA, sheet: both + onlyB, shared: both / Math.max(1, both + onlyA + onlyB), bare: onlyA / Math.max(1, both + onlyA), beyond: onlyB / Math.max(1, both + onlyB) };
  }, [figShot, sheetShot]);
  // (and the plates with a cone point, his note of 20:54 that evening on ∗642: "I need smooth transitions for all
  // examples": the catalogue's, by the page's own figure, and typed ones whose cell has four and five sides, where a
  // corner of the plate is a corner of both leaves. unfold-figure-ways.js, conePlateHyp)
  const balls = FAM.entries.map((e) => e.ascii).filter(neckBall), legs = [], legSaid = [];
  const plates = [...new Set([...FAM.entries.map((e) => e.ascii).filter(conePlate), '2*33', '2*222', '2*2222'])], plateLegs = [], plateSaid = [];
  const caps = FAM.entries.filter((e) => e.cat === 'spherical' && e.ascii.endsWith('x')).map((e) => e.ascii);
  const capLegs = [], capSaid = [];
  for (const [sig, want] of [...balls.map((s) => [s, 'necks']), ...plates.map((s) => [s, 'cone-plate']), ...caps.map((s) => [s, 'projective'])]) {
    const bads = want === 'necks' ? legs : want === 'projective' ? capLegs : plateLegs, said = want === 'necks' ? legSaid : want === 'projective' ? capSaid : plateSaid;
    // (a plate's mirror is a thick tube round its rim and its corners are balls; the sheet's mirror is a line. So the
    // sheet leaves the outer half of the tube bare: 4.8 to 8.1 % of the plate's ink on the mini, Fri 11 Dec 2026,
    // with 91.9 to 95.2 % shared and nothing of the sheet beyond the plate. With the fade this replaces: 50 to 71 %
    // shared, and 27 to 47 % of the plate bare or 37 % of the sheet beyond it.)
    const plate = want === 'cone-plate', least = plate ? 0.88 : 0.95, bareMost = plate ? 0.11 : 0.03, beyondMost = plate ? 0.01 : 0.03;
    await P.goto(baseFor() + '#k=' + encodeURIComponent(sig) + '&tab=surface&coat=plane&unf=0'); await P.reload();
    await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && !window.orbiflow.state().moving, null, { timeout: 30000 }).catch(() => null);
    const key = await P.evaluate(() => window.orbiflow.state().unfold);
    if (!key) continue;                                                       // (all funnel, 22f: no unfolding, and a gray key)
    const up = await P.waitForFunction(() => window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 40000 }).then(() => true, () => false);
    if (!up) { bads.push(`${sig}: the view did not open`); continue; }
    await waitFrames(P, 3);
    const r = await P.evaluate(() => {
      const U = window.orbiflow.unfold, u0 = U.state(), A = u0.a, lam = u0.lam, end = A * lam;
      let bad = 0, pageAt0 = null, guestAt0 = null, pageEnd = null, guestEnd = null, w1 = 0;
      for (let i = 0; i <= 60; i++) {
        U.to((end * i) / 60);
        const u = U.state();
        bad += u.nonFinite;
        if (i === 0) { pageAt0 = u.page; guestAt0 = u.guest; }
        if (i === 60) { pageEnd = u.page; guestEnd = u.guest; w1 = u.w; }
      }
      return { lead: u0.lead, secs: u0.leadSeconds, a: A, lam, bad, pageAt0, guestAt0, pageEnd, guestEnd, w1 };
    });
    await P.evaluate(() => window.orbiflow.unfold.to(0)); await waitFrames(P, 3);
    const figShot = await inkShot(false);
    await P.evaluate((j) => window.orbiflow.unfold.to(j), 0.25 * r.a * r.lam); await waitFrames(P, 3);
    const uu = await us(), ink = await sharedInk(figShot, await inkShot(true));
    await P.evaluate(() => window.orbiflow.unfold.to(0)); await waitFrames(P, 2);
    said.push(`${sig} ${(100 * ink.shared).toFixed(1)} %`);
    if (!(r.lead === want && Math.abs(r.secs - 2.4) < 1e-9 && r.lam > 0.05 && r.lam < 0.6 && r.bad === 0 && r.pageAt0 === 1 && r.guestAt0 === 0 && r.pageEnd === 0 && r.guestEnd === 1 && Math.abs(r.w1 - 1) < 1e-6
      && ink.fig > 5000 && uu.guest > 0.9 && ink.shared > least && ink.bare < bareMost && ink.beyond < beyondMost))
      bads.push(`${sig}: lead ${r.lead}, ${r.secs} s, ${(100 * r.lam).toFixed(0)} % of its half, ${r.bad} bad points, the page ${r.pageAt0} then ${r.pageEnd}, the sheet ${r.guestAt0} then ${r.guestEnd}; the figure inks ${ink.fig} px and the sheet ${ink.sheet}, ${(100 * ink.shared).toFixed(1)} % shared, ${(100 * ink.bare).toFixed(1)} % of the figure bare, ${(100 * ink.beyond).toFixed(1)} % of the sheet beyond it (the sheet ${uu.guest.toFixed(2)} in)`);
  }
  ok(legs.length === 0 && legSaid.length >= 9, `no ball with necks begins with a fade of two shapes: each of the catalogue's (${balls.length} by the page's own figure, a mirror's rim or a funnel beside cone points and cusps; the one that is all funnel has no unfolding) begins with a motion of 2.4 s, and the sheet comes up on the figure itself: with the figure out of sight under it, the sheet inks over 95 % of what the two ink between them, under 3 % of the figure bare and under 3 % of the sheet beyond it; no bad point on the leg, the page's figure whole at its start and the sheet alone at its end`, legs.length ? legs.join('; ') : `(shared: ${legSaid.join(', ')})`);
  ok(capLegs.length === 0 && capSaid.length === caps.length && caps.length >= 3, 'every spherical cross-cap starts on the figure, sharing over 95 % of its ink before the paired rim opens, with no bad points', capLegs.length ? capLegs.join('; ') : capSaid.join(', '));
  ok(plateLegs.length === 0 && plateSaid.length >= 6 && ['2*32', '3*4', '4*3'].every((s) => plates.includes(s)), `no plate with a cone point begins with a fade of two shapes: each of the catalogue's (2∗32, 3∗4 and 4∗3 by the page's own figure) and typed ones whose plate's corners are corners of both leaves (2∗33, 2∗222, 2∗2222) begins with a motion of 2.4 s, and the sheet comes up on the plate itself: with the plate out of sight under it, the sheet inks over 88 % of what the two ink between them, under 1 % of it beyond the plate, and what it leaves bare is the outer half of the plate's thick rim, under 11 % of the plate; no bad point on the leg, the page's figure whole at its start and the sheet alone at its end`, plateLegs.length ? plateLegs.join('; ') : `(shared: ${plateSaid.join(', ')})`);
  // (the collar beyond a waist pales, and the pattern leaves the funnel's place empty: on fff, at the tile, the sheet's
  // colour up the middle of a collar falls off from the waist to the collar's rim)
  await P.goto(baseFor() + '#k=fff&tab=surface&coat=plane&unf=0.5'); await P.reload();
  await P.waitForFunction(() => window.orbiflow && window.orbiflow.unfold && window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 30000 }); await waitFrames(P, 3);
  const collar = await (async () => {
    const shot = (await P.locator('#unfc').screenshot()).toString('base64');
    return P.evaluate(async (b64) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const o = document.createElement('canvas'); o.width = img.width; o.height = img.height;
      const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
      const c = document.getElementById('unfc').getBoundingClientRect(), k = img.width / c.width, U = window.orbiflow.unfold;
      // (along a ray from the middle of the tile: the first place where the sheet's sand gives way to the ground, and how the colour falls before it)
      const at = (x, y) => { const s = U.probe([x, y, 0]).screen, d = g.getImageData(Math.round(s[0] * k), Math.round(s[1] * k), 1, 1).data; return Math.max(d[0], d[1], d[2]) - Math.min(d[0], d[1], d[2]); };
      let best = null;
      for (let a = 0; a < 360; a += 5) {
        const ca = Math.cos((a * Math.PI) / 180), sa = Math.sin((a * Math.PI) / 180), run = [];
        for (let r = 0.3; r < 0.97; r += 0.01) run.push(at(r * ca, r * sa));
        // (a collar: the colour falls by steps to under a third of what it was, with no line's ink at its end)
        const top = Math.max(...run.slice(0, 20)), end = run.findIndex((v, i) => i > 20 && v < 0.3 * top);
        if (end < 0) continue;
        const mid = run[Math.max(0, end - 4)];
        if (!best || (mid > 0.3 * top && mid < 0.9 * top && end > best.end)) best = { a, top, mid, end, last: run[end] };
      }
      return best;
    }, shot);
  })();
  ok(!!collar && collar.top > 40 && collar.mid < 0.9 * collar.top && collar.mid > collar.last && collar.last < 0.3 * collar.top, 'the sheet of fff pales in its collar beyond a waist, as the page\'s figure pales along a funnel: outward from the middle of the tile the sheet has its full colour, less in the collar, and under a third of it at the collar\'s rim', collar ? `(how far from gray: ${collar.top} inside, ${collar.mid} in the collar, ${collar.last} at its rim; along the ray at ${collar.a}°)` : '(no collar found)');

  // -- a surface with no unfolding. One that can never have one has no key (his note of Fri 11 Dec 2026, 20:38, on •: "clicking the folding button says no symmetry to unfold. In such cases, you can just hide the folding button"):
  // the bare plane and the bare sphere, a surface that is all funnel, a bad orbifold. One whose unfolding is not made
  // yet has Unfold all the same, gray, and a press of the hand says so over it, opens nothing and is told to the
  // telemetry once (principle 6). Since his note of Mon 14 Dec 2026, 10:00, one key carries Unfold and Zip it up: where
  // there is something to zip that key brings Zip it up, and the gray Unfold is the switch at the end of the zipper's
  // strip; where there is not, the key itself. An address opens the view on neither.
  const gray = [], graySaid = [];
  for (const [sig, why] of [['.', 'No symmetry to unfold'], ['1', 'No symmetry to unfold'], ['ff', 'All funnel: no tile to unfold'], ['22f', 'All funnel: no tile to unfold'], ['23', 'No pattern to unfold into'], ['o*234', 'No unfolding yet'], ['2345678', 'No unfolding yet']]) {
    await P.goto(baseFor() + '#k=' + encodeURIComponent(sig) + '&tab=surface&coat=plane&unf=0.5'); await P.reload();
    await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && !window.orbiflow.state().moving, null, { timeout: 30000 }); await waitFrames(P, 2);
    const q = await gvCorner(P), st = await P.evaluate(() => ({ why: window.orbiflow.state().unfoldWhy, title: document.getElementById('unf-open').title, hidden: document.getElementById('unf-open').hidden }));
    const never = why !== 'No unfolding yet';
    graySaid.push(`${sig}: "${st.why}", ${!q.unf ? 'no key' : q.kind === 'zip' ? (never ? 'the zipper alone' : 'the zipper, and Unfold gray on its strip') : 'a gray key'}`);
    if (never) {
      if (!(gvNoUnfold(q, why, true) && st.why === why && q.key === null && q.shut && !(await us()).open)) gray.push(`${sig}: the key ${q.unf ? (q.kind === 'zip' ? 'is the zipper' : 'is there') : 'is gone'}, "${st.why}", key ${q.key}`);
      continue;
    }
    // (where there is something to zip, the one key brings Zip it up and the gray Unfold is the last key of its strip)
    const viaZip = q.kind === 'zip', gk = viaZip ? 'zip-kind' : 'unf-open';
    if (viaZip) { await P.click('#unf-open'); await P.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.open && z.drawn && !z.busy; }, null, { timeout: 20000 }).catch(() => null); await waitFrames(P, 2); }
    const sw = await P.evaluate((id) => { const b = document.getElementById(id), r = b.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2), svg = [...b.querySelectorAll('svg')].find((s) => getComputedStyle(s).display !== 'none'); return { hit: r.width > 0 && !!h && (h === b || b.contains(h)), none: b.dataset.none || '', off: b.getAttribute('aria-disabled') || '', why: b.dataset.why || '', title: b.title, name: b.getAttribute('aria-label') || '', dim: svg ? Number(getComputedStyle(svg).opacity) : 1 }; }, gk);
    // (a press of the hand: the pointer down, its lift and the click, as the telemetry hears them)
    const kb = await P.evaluate((id) => {
      window.__grayGot = [];
      window.__grayOn = (ev) => window.__grayGot.push(ev.detail.control + ':' + ev.detail.reason);
      window.addEventListener('orbiflow:ui-noop', window.__grayOn);
      const r = document.getElementById(id).getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }, gk);
    await P.mouse.click(kb.x, kb.y);
    await P.waitForTimeout(80);
    const noops = await P.evaluate((id) => {
      window.removeEventListener('orbiflow:ui-noop', window.__grayOn);
      const got = window.__grayGot.slice();
      const n = document.getElementById('key-note'), b = n ? n.getBoundingClientRect() : null, s = document.getElementById('stage3').getBoundingClientRect(), k = document.getElementById(id).getBoundingClientRect();
      return { got, note: n ? n.textContent : '', on: n ? n.dataset.on : '', inBox: !!b && b.left >= s.left - 1 && b.right <= s.right + 1 && b.top >= s.top - 1, over: !!b && b.bottom <= k.top + 1, open: window.orbiflow.unfold.state().open, zip: window.orbiflow.zip.state().open };
    }, gk);
    if (!(gvNoUnfold(q, why, false) && sw.hit && sw.none === '1' && sw.off === 'true' && sw.why === why && st.why === why && sw.title === why && /^Unfold: /.test(sw.name) && sw.dim < 0.5 && q.key === null && q.shut && !(await us()).open && noops.note === why && noops.on === '1' && noops.inBox && noops.over && !noops.open && noops.zip === viaZip && noops.got.length === 1 && noops.got[0] === gk + ':unavailable'))
      gray.push(`${sig}: key ${q.key}, the key shows ${q.kind}, #${gk}: none ${sw.none}, off ${sw.off}, "${sw.why}" / "${st.why}" / "${sw.title}", "${sw.name}", dim ${sw.dim}, note "${noops.note}" on ${noops.on} in the box ${noops.inBox} over the key ${noops.over}, the zipper ${noops.zip ? 'open' : 'shut'}, events ${noops.got.join(' ')}`);
  }
  ok(gray.length === 0, 'a surface that can never be unfolded has no Unfold, on the key or as a switch: the bare plane and the bare sphere (no symmetry to unfold), a surface that is all funnel (no tile), a bad orbifold (no pattern); one whose unfolding is not made yet has Unfold all the same, gray, and it says so, to a reader of the screen too (where there is something to zip the one key brings Zip it up, and the gray Unfold is the last key of the zipper\'s strip): a press of the hand shows the words over it, opens nothing, and is told to the telemetry once; an address cannot open the view on any of them', gray.length ? gray.join('; ') : `(${graySaid.join('; ')})`);
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
  await xc.close();
}, 30);
