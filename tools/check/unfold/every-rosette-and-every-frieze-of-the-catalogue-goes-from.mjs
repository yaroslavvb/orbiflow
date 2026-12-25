import path from 'node:path';
import { here, section, errors, ok, waitFrames, baseFor, open, rest } from '../harness.mjs';
import { gvCorner, gvNoUnfold } from '../helpers/gv-corner.mjs';
import { goThroughAll, isUp, load, seenIn, take } from '../helpers/opens.mjs';

// (Until Thu 24 Dec 2026 a sheet of paper came up over the figure and was rolled, slit, fanned or bent open in its place; that it lay on the figure as it came up was asked by how much of its ink the
// two shared. The page's own figure opens now, and at the press nothing in the picture changes: helpers/opens.mjs. The sheet paled toward a rim where the surface runs on; what opens now is solid
// (his words of Wed 23 Dec 2026: "Solid shapes, no opacity"), and such a rim is known by having no edge drawn)
section('his ask of Fri 11 Dec 2026 ("try to find add unfolding animations to the missing categories"): every rosette and every frieze of the catalogue goes from its own figure, which the sheet stands on exactly, to its tile and its copies; a surface with several mirrors unfolds too', async () => {
  let { ctx: xc, page: P } = await open({ viewport: { width: 900, height: 700 } }, 'k=5.&tab=surface&coat=plane', true, true);
  const err0 = errors.length;
  const us = () => P.evaluate(() => window.orbiflow.unfold.state());
  // The surfaces are the catalogue's own (famous-data.js): a rosette or a frieze added there is looked at here.
  const FAM = (await import(path.join(here, '..', 'src', 'famous-data.js'))).FAMOUS;
  const LIST = FAM.entries.filter((e) => (e.cat === 'rosettes' && e.ascii !== '.') || e.cat === 'friezes').map((e) => e.ascii);
  // How many copies: a rosette's whole group; a frieze's row from side to side of the box and past it, 21 at the least. And the points that a surface has
  const rosette = (s) => s.endsWith('.'), kaleido = (s) => s[0] === '*';
  const orderOf = (s) => (s === '*.' ? 2 : kaleido(s) ? 2 * parseInt(s.slice(1), 10) : parseInt(s, 10));
  const pointsOf = (s) => (rosette(s) ? +(s !== '*.') : (s.match(/2/g) || []).length);
  const slow = [], slowSaid = [];
  const f = await goThroughAll(P, LIST.map((sig) => ({ sig })), async ({ sig }, r, f) => {
    const { byLink: a, corner, note } = r, key = 'e:' + sig, still = kaleido(sig), points = pointsOf(sig);
    if (!(a.id === key && corner.key === key && !!corner.unf && corner.unf.hit && corner.none === '0' && (rosette(sig) ? a.copies === orderOf(sig) : a.copies >= 21) && a.print === 'plane')) f.bad.push(`${sig}: key ${corner.key} (${a.id}), ${a.copies} copies, print ${a.print}`);
    if (!(r.at0.marks.n === points && r.tile.marks.n === points)) f.bad.push(`${sig}: ${r.at0.marks.n} marks closed and ${r.tile.marks.n} on the tile for ${points} points`);
    if (!(Math.abs(r.a - 0.5) < 1e-9 && r.ticks === 'surface | tile | pattern' && r.geo === 'e' && r.fold === (still ? 'disc' : 'petals') && r.runsOn === '1' && a.mirrors === (still ? 2 - +(sig === '*.') + +(sig === '*22i') : a.mirrors))) f.kinds.push(`${sig}: the tile at ${r.a}, ${r.ticks}, ${r.geo}/${r.fold}, runs on ${r.runsOn}, ${a.mirrors} mirrors`);
    // (the note: the surface itself, or a tile between its mirrors, not a polygon with a mirror along every side, for it has a rim that runs on; and nothing of a globe or a disc)
    if (!(note.length === 3 && (still ? /between mirrors/ : /cut open from its front/).test(note[0]) && note.some((t) => /runs on without end/.test(t)) && !note.some((t) => /paper|sphere|globe|hyperbolic|Poincaré|polygon/.test(t)))) f.notes.push(`${sig}: ${note.length} paragraphs, "${(note[0] || '').slice(0, 44)}"`);
    // (what a picture of the way costs here: the whole of it in two hundred steps, each bent and handed to the graphics card)
    const c = await P.evaluate(() => { const U = window.orbiflow.unfold, S = window.orbiflow.stage, t0 = performance.now(); let most = 0; for (let i = 0; i <= 200; i++) { const s0 = performance.now(); U.to(i / 200); S.render(s0); most = Math.max(most, performance.now() - s0); } return { mean: (performance.now() - t0) / 201, most }; });
    slowSaid.push(`${sig} ${c.mean.toFixed(1)}/${c.most.toFixed(0)}`);
    if (!(c.mean < 6)) slow.push(`${sig}: ${c.mean.toFixed(1)} ms a step, ${c.most.toFixed(0)} at most`);
  });
  const jumpSaid = (g) => (g.jumps.length ? `(${g.jumps.join('; ')})` : `(${g.worst.toFixed(2)} of 255 at most, a hair before to a hair after)`);
  ok(LIST.length >= 22 && f.bad.length === 0, `each of the catalogue's ${LIST.length} rosettes and friezes (all but the plane with no symmetry) has the Unfold key and unfolds in the box: the page's own figure, its tile, and its copies (a rosette's whole group; a frieze's row from side to side), with no bad point on the way; and a mark at each of its points, closed and on the tile`, `(${f.bad.length ? 'not: ' + f.bad.join('; ') : f.said.join('; ')})`);
  ok(f.kinds.length === 0, 'every one has three places, surface — tile — pattern, the tile in the middle; a wedge and a strip between mirrors are not cut, and lie down as they are; the view is told that the surface runs on', f.kinds.join('; '));
  ok(f.jumps.length === 0, 'the picture does not jump: not at the press, not where one part of the way gives way to the next, nor back at the figure at a stroke; and over the pattern the eye goes one way, by a tenth at a hundredth of the way at most', jumpSaid(f));
  ok(f.loose.length === 0, 'and the Surface\'s camera stands where it stood before the press, at every place', f.loose.join(' '));
  ok(f.out.length === 0, 'at the tile the marked points are in the box and above the strip, and at the pattern they are gone', f.out.join('; '));
  ok(f.notes.length === 0, 'the question mark\'s note speaks of the surface cut open from its front, or of a tile that lies between its mirrors (not of a polygon with a mirror along every side: it has a rim that runs on), says of an edge with no colour that the surface runs on there, and nowhere speaks of a sphere, a globe or the hyperbolic plane', f.notes.join('; '));
  ok(slow.length === 0, 'a step of the way (the sheet bent, or its copies, and handed to the graphics card) takes under 6 ms on this machine, on every one of them', slow.length ? slow.join('; ') : `(ms a step, and at most: ${slowSaid.join(', ')})`);

  // -- a rim that the surface runs on past is cut off there, solid, and no line is drawn along it; a cut's side and a mirror have theirs.
  // (all round the tile from its middle, 5° by 5°: over how many px of 240 its colour goes from nine tenths to three, and whether a third ink stands at its border, which is no mixture of the sheet's and the ground's)
  const borderOf = (name) => P.evaluate((name) => {
    const { w, h, d } = window.__takes.all[name], at = (x, y) => { const i = 4 * (Math.min(h - 1, Math.max(0, Math.round(y))) * w + Math.min(w - 1, Math.max(0, Math.round(x)))); return [d[i], d[i + 1], d[i + 2]]; };
    const off = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), ground = at(0, 0), on = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (off(at(x, y), ground) > 40) on.push([x, y]);
    const cx = on.reduce((s, p) => s + p[0], 0) / on.length, cy = on.reduce((s, p) => s + p[1], 0) / on.length, out = [];
    for (let a = 0; a < 360; a += 5) {
      const ca = Math.cos((a * Math.PI) / 180), sa = Math.sin((a * Math.PI) / 180);
      let end = 0; for (let r = 0; r < w; r += 0.5) if (off(at(cx + r * ca, cy + r * sa), ground) > 40) end = r;
      // (the sheet's own colour a little inside its border: the comma on it is another shade of it)
      const own = at(cx + (end - 6) * ca, cy + (end - 6) * sa), full = off(own, ground), u = own.map((v, i) => (v - ground[i]) / full);
      let from = 0, till = 0, ink = 0;
      for (let r = end - 6; r < end + 4; r += 0.5) {
        const p = at(cx + r * ca, cy + r * sa), v = p.map((x, i) => x - ground[i]), l = v[0] * u[0] + v[1] * u[1] + v[2] * u[2];
        ink = Math.max(ink, Math.hypot(v[0] - l * u[0], v[1] - l * u[1], v[2] - l * u[2]));
        if (l > 0.9 * full) from = r; if (l > 0.3 * full) till = r;
      }
      out.push({ a, end, fall: till - from, ink });
    }
    // (across the border, and not along the ray: a cut that the ray from the middle meets aslant is no softer for that)
    return out.map((q, i) => { const n = out.length, by = (out[(i + 1) % n].end - out[(i + n - 1) % n].end) / (2 * Math.max(1, q.end) * ((2 * Math.PI) / n)); return { ...q, fall: q.fall / Math.hypot(1, by) }; });
  }, name);
  const rims = [], rimSaid = [];
  for (const [sig, lines] of [['*5.', 'two mirrors'], ['5.', 'one cut'], ['*ii', 'two mirrors'], ['fff', 'three cuts']]) {
    await load(P, `k=${encodeURIComponent(sig)}&tab=surface&coat=plane&unf=0.5`); await isUp(P); await rest(P); await waitFrames(P, 3);
    // (without the marks: that of a cone point stands beside the tile's tip, and was taken for the tile's end)
    await take(P, 'tile', false);
    const b = await borderOf('tile'), bare = b.filter((q) => q.ink < 14).length, lined = b.filter((q) => q.ink > 26).length, soft = Math.max(...b.map((q) => q.fall));
    rimSaid.push(`${sig}, with ${lines}: ${bare} and ${lined}, ${soft.toFixed(1)}`);
    if (!(bare >= 8 && lined >= 24 && soft <= 3)) rims.push(`${sig}, with ${lines}: of 72 directions ${bare} have no line at the border and ${lined} have one; the sheet's colour goes in ${soft.toFixed(1)} px of 240 at most`);
  }
  ok(rims.length === 0, 'the tiles of ∗5•, 5•, ∗∞∞ and fff are solid up to their border all round: where the surface runs on past it no line is drawn, and the mirrors and the cuts have their lines', rims.length ? rims.join('; ') : `(directions without a line and with one, and over how many px of 240 the colour goes: ${rimSaid.join('; ')})`);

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

  // -- a phone: a frieze's row goes across the box, as the Pattern has it, and the key is there to be pressed
  ({ ctx: xc, page: P } = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'k=ii&tab=surface&coat=plane&unf=1', true, true));
  await isUp(P); await rest(P); await waitFrames(P, 3); await take(P, 'row');
  const ph = await seenIn(P, 'row'), pu = await us(), pc = await gvCorner(P);
  ok(pu.own && pu.shown === pu.copies && pu.copies >= 21 && ph.w >= 238 && ph.holes === 0 && !!pc.unf && pc.unf.hit && pc.unf.w >= 36, 'on a phone the tiles of ∞∞ lie in a row across the box from side to side, and the key is there to be pressed', `(the sheet ${ph.w}×${ph.h} of a box 240 wide; ${pu.shown} of ${pu.copies} copies)`);
  await xc.close();

  // -- several mirrors, funnels, necks and plates. Which a surface is, is asked of the page's own figure: a ball with a neck, a mirror's rim with no corner or a funnel, beside cone points and cusps; a
  // plate with a cone point on it. (His note of Fri 11 Dec 2026, 18:27, on 22×: "I need to make sure the transitions are nice at the very beginning", and of 20:54, on ∗642: "I need smooth transitions for all examples")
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
  ({ ctx: xc, page: P } = await open({ viewport: { width: 900, height: 700 } }, 'k=***&tab=surface&coat=plane', true, true));
  // (every entry of the catalogue with a funnel or a half funnel and no handle, from the page's own list: one that has an area inside its waists unfolds; one that is all funnel, ff or 22f, never can)
  const all = FAM.entries.map((e) => e.ascii), funnelled = all.filter((a) => /[f|]/.test(a) && !/[ox]/.test(a)), allFunnel = ['ff', '22f'];
  // (one mirror all round, and nothing else but what is on it: it is not cut. By its key, which has the open ends of a mirror after it, ∗|||, where the catalogue writes ∗|∗|∗)
  const mirrorsAllRound = (id) => /^h:[*][^*ox]*$/.test(id);
  const balls = all.filter(neckBall), plates = [...new Set([...all.filter(conePlate), '2*33', '2*222', '2*2222'])], mirrored = [['***', 'h:***'], ['*22*', 'h:*2.2*']];
  const h = await goThroughAll(P, [...new Set([...mirrored.map(([sig]) => sig), ...funnelled, ...balls, ...plates])].filter((sig) => !allFunnel.includes(sig)).map((sig) => ({ sig })), ({ sig }, r, f) => {
    const { byLink: a, corner, note } = r, funnel = /[f|]/.test(sig), mirrors = mirrored.find(([s]) => s === sig);
    if (!(corner.key === a.id && !!corner.unf && corner.unf.hit && a.copies >= 13 && r.geo === 'h' && r.fold === (mirrorsAllRound(a.id) ? 'disc' : 'petals') && r.ticks === 'surface | tile | pattern')) f.bad.push(`${sig}: key ${corner.key} (${a.id}), ${a.copies} copies, ${r.geo}/${r.fold}, ${r.ticks}`);
    if (mirrors && !(a.id === mirrors[1] && a.copies > 40 && r.tile.mirrors >= 3 && r.tile.edges > r.tile.mirrors)) f.bad.push(`${sig}: key ${a.id}, ${a.copies} copies, ${r.tile.mirrors} mirrors of ${r.tile.edges} edges`);
    if (funnel !== (r.runsOn === '1' && note.some((t) => /runs on without end/.test(t)))) f.notes.push(`${sig}: told that it runs on: ${r.runsOn}, ${note.length} paragraphs`);
  });
  const some = (list) => h.said.filter((t) => list.includes(t.split(' ')[0]));
  ok(h.bad.length === 0 && some(mirrored.map(([sig]) => sig)).length === 2 && some(funnelled).length >= 8, `∗∗∗ and ∗22∗ unfold, their three mirrors in red among the tile's edges; and every entry of the catalogue with a funnel or a half funnel and no handle that has an area inside its waists (${funnelled.length} of them, but for the two that are all funnel), with no bad point on the way`, `(${h.bad.length ? 'not: ' + h.bad.join('; ') : h.said.join('; ')})`);
  ok(h.notes.length === 0, 'the note of a surface with a funnel says that it runs on without end, and no other one\'s does', h.notes.join('; '));
  ok(h.jumps.length === 0 && some(balls).length >= 9 && some(plates).length >= 6 && ['2*32', '3*4', '4*3'].every((s) => plates.includes(s)), `no ball with necks (${balls.length} in the catalogue by the page's own figure) and no plate with a cone point on it (${plates.length}, three of them typed) begins with a fade of two shapes, nor does any of the others: at the press nothing in the picture changes, nor where one part of the way gives way to the next, nor back at the figure at a stroke; and over the pattern the eye goes one way`, jumpSaid(h));
  ok(h.loose.length === 0 && h.out.length === 0, 'and the Surface\'s camera stands where it stood before the press, and the marks are in the box above the strip', [...h.loose, ...h.out].join('; '));

  // -- a surface with no unfolding. One that can never have one has no key (his note of Fri 11 Dec 2026, 20:38, on •: "clicking the folding button says no symmetry to unfold. In such cases, you can just hide the folding button"):
  // the bare plane and the bare sphere, a surface that is all funnel, a bad orbifold. One whose unfolding is not made
  // yet has Unfold all the same, gray, and a press of the hand says so beside it, opens nothing and is told to the
  // telemetry once (principle 6). Since his note of Mon 14 Dec 2026, 10:00, one key carries Unfold and Zip it up: where
  // there is something to zip that key brings Zip it up, and the gray Unfold is the switch at the end of the zipper's
  // strip; where there is not, the key itself. An address opens the view on neither.
  // (o∗234 and 2345678 were the two whose unfolding was not made yet until Thu 24 Dec 2026, and ∗2345678 for some hours more. Nine cross-caps and more are what is left)
  const gray = [], graySaid = [];
  for (const [sig, why] of [['.', 'No symmetry to unfold'], ['1', 'No symmetry to unfold'], ['ff', 'All funnel: no tile to unfold'], ['22f', 'All funnel: no tile to unfold'], ['23', 'No pattern to unfold into'], ['xxxxxxxxx', 'No unfolding yet'], ['xxxxxxxxxxx', 'No unfolding yet']]) {
    await P.goto(baseFor() + '#k=' + encodeURIComponent(sig) + '&tab=surface&coat=plane&unf=0.5'); await P.reload();
    await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && !window.orbiflow.state().moving, null, { timeout: 30000 }); await waitFrames(P, 2);
    // (one that comes with the scissors on has the key when they are put away)
    if (await P.evaluate(() => document.getElementById('work').dataset.dec === '1')) { await P.evaluate(() => window.orbiflow.setDecompose(false)); await P.waitForTimeout(300); await rest(P); await waitFrames(P, 2); }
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
      return { got, note: n ? n.textContent : '', on: n ? n.dataset.on : '', inBox: !!b && b.left >= s.left - 1 && b.right <= s.right + 1 && b.top >= s.top - 1, by: !!b && (b.bottom <= k.top + 1 || b.top >= k.bottom - 1), open: window.orbiflow.unfold.state().open, zip: window.orbiflow.zip.state().open };
    }, gk);
    if (!(gvNoUnfold(q, why, false) && sw.hit && sw.none === '1' && sw.off === 'true' && sw.why === why && st.why === why && sw.title === why && /^Unfold: /.test(sw.name) && sw.dim < 0.5 && q.key === null && q.shut && !(await us()).open && noops.note === why && noops.on === '1' && noops.inBox && noops.by && !noops.open && noops.zip === viaZip && noops.got.length === 1 && noops.got[0] === gk + ':unavailable'))
      gray.push(`${sig}: key ${q.key}, the key shows ${q.kind}, #${gk}: none ${sw.none}, off ${sw.off}, "${sw.why}" / "${st.why}" / "${sw.title}", "${sw.name}", dim ${sw.dim}, note "${noops.note}" on ${noops.on} in the box ${noops.inBox} beside the key ${noops.by}, the zipper ${noops.zip ? 'open' : 'shut'}, events ${noops.got.join(' ')}`);
  }
  ok(gray.length === 0, 'a surface that can never be unfolded has no Unfold, on the key or as a switch: the bare plane and the bare sphere (no symmetry to unfold), a surface that is all funnel (no tile), a bad orbifold (no pattern); one whose unfolding is not made yet has Unfold all the same, gray, and it says so, to a reader of the screen too (where there is something to zip the one key brings Zip it up, and the gray Unfold is the last key of the zipper\'s strip): a press of the hand shows the words beside it, opens nothing, and is told to the telemetry once; an address cannot open the view on any of them', gray.length ? gray.join('; ') : `(${graySaid.join('; ')})`);
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
  await xc.close();
}, 260);
