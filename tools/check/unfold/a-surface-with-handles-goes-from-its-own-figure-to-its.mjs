import { section, errors, ok, waitFrames, baseFor, open } from '../harness.mjs';
import { gvCorner } from '../helpers/gv-corner.mjs';

section('his note of Wed 9 Dec 2026 ("Inspired by the unfolding example of "The Twist of O," can you also add more unfolding visualizations to groups with O symmetry? Groups with handles ... I want to have ability to click unfold and visualize the unfolding for them"): a surface with handles goes from its own figure to its pattern: the handles are cut and drawn back, the ball opens like a book', async () => {
  let { ctx: xc, page: P } = await open({ viewport: { width: 900, height: 700 } }, 'k=o2&tab=surface&coat=plane', true, true);
  const err0 = errors.length;
  const us = () => P.evaluate(() => window.orbiflow.unfold.state());
  // [the signature, its key, its handles, its cone points]
  const CASES = [['o2', 'h:o2', 1, 1], ['o33', 'h:o3.3', 1, 2], ['o2222', 'h:o2.2.2.2', 1, 4], ['oo', 'h:oo', 2, 0], ['ooo', 'h:ooo', 3, 0], ['ooooooo', 'h:ooooooo', 7, 0]];
  const bad = [], kinds = [], jumps = [], loose = [], out = [], said = [], lit = [], notes = [], shapes = [], shapeSaid = [];
  let worstJump = 0;
  // (the picture of the box as it is seen, above the strip of keys, 240 px wide: the share of it that is the sheet,
  // how much of the sheet is teal, the outside, and how much sand, the inside; and the holes: the patches of ground
  // the sheet shuts in, which no way leads out of to the picture's edge. By a picture of the box, since a canvas of
  // WebGL cannot be read once it has been shown. The share that is the sheet is asked of the pattern as the
  // hyperbolic section asks it: there by brightness, here by what is not the ground.)
  const seen = async () => {
    const shot = (await P.locator('#stage3').screenshot()).toString('base64');
    return P.evaluate(async (b64) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const box = document.getElementById('stage3').getBoundingClientRect(), foot = (document.getElementById('unf-nav').getBoundingClientRect().top - box.top) / box.height;
      const W = 240, H0 = Math.round((240 * img.height) / img.width), o = document.createElement('canvas'); o.width = W; o.height = H0;
      const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, W, H0);
      // (above the strip, and below the round arrow in the corner)
      const y0 = 22, H = Math.max(8, Math.floor(H0 * foot) - 3 - y0), d = g.getImageData(0, y0, W, H).data, on = new Uint8Array(W * H);
      // (the ground is whatever the box's own corner is, by day or by night: the sheet is what differs from it)
      const g0 = [d[0], d[1], d[2]];
      let n = 0, teal = 0, sand = 0;
      for (let i = 0, q = 0; i < d.length; i += 4, q++) if (Math.max(Math.abs(d[i] - g0[0]), Math.abs(d[i + 1] - g0[1]), Math.abs(d[i + 2] - g0[2])) > 34) { on[q] = 1; n++; if (d[i + 2] > d[i] + 14) teal++; else if (d[i] > d[i + 2] + 14) sand++; }
      // the ground that the edge reaches
      const mark = new Uint8Array(W * H), st = [];
      const push = (x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const q = y * W + x; if (on[q] || mark[q]) return; mark[q] = 1; st.push(q); };
      for (let x = 0; x < W; x++) { push(x, 0); push(x, H - 1); }
      for (let y = 0; y < H; y++) { push(0, y); push(W - 1, y); }
      while (st.length) { const q = st.pop(), x = q % W, y = (q - x) / W; push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1); }
      // what is left of the ground: a hole, if it is more than a speck
      const holes = [];
      for (let q0 = 0; q0 < W * H; q0++) {
        if (on[q0] || mark[q0]) continue;
        let area = 0; mark[q0] = 2; st.push(q0);
        while (st.length) { const q = st.pop(), x = q % W, y = (q - x) / W; area++; for (const [a, b] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) { if (a < 0 || b < 0 || a >= W || b >= H) continue; const r = b * W + a; if (!on[r] && !mark[r]) { mark[r] = 2; st.push(r); } } }
        if (area >= 10) holes.push(area);
      }
      return { share: n / (W * H), teal: n ? teal / n : 0, sand: n ? sand / n : 0, holes: holes.length, areas: holes };
    }, shot);
  };
  for (const [sig, key, g, k] of CASES) {
    await P.goto(baseFor() + '#k=' + encodeURIComponent(sig) + '&tab=surface&coat=plane&unf=1' + (sig === 'oo' || sig === 'ooo' ? '&sv=figure' : '')); await P.reload();
    const up = await P.waitForFunction(() => window.orbiflow && window.orbiflow.unfold && window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 30000 }).then(() => true, () => false);
    if (!up) { bad.push(`${sig}: the view did not open`); continue; }
    await waitFrames(P, 2);
    const a = await us(), corner = await gvCorner(P), atPattern = await seen();
    if (!(atPattern.share > 0.2)) lit.push(`${sig}: ${Math.round(100 * atPattern.share)} in a hundred of the box is the sheet`);
    const r = await P.evaluate(() => {
      const U = window.orbiflow.unfold, el = (id) => document.getElementById(id);
      const held = (u) => { const c = window.orbiflow.stage.camera(); return !!c && !!u.frame && Math.hypot(c.target[0] - u.frame.c[0], c.target[1] - u.frame.c[1], c.target[2] - u.frame.c[2]) < 1e-6 * u.frame.r && Math.abs(c.radius - u.frame.r) < 1e-6 * u.frame.r; };
      const strip = el('unf-nav').getBoundingClientRect().top - el('unfc').getBoundingClientRect().top;
      const at = (j) => { U.to(j); const u = U.state(); return { j: u.j, w: u.w, t: u.t, tile: u.tile, page: u.page, guest: u.guest, r: u.frame.r, c: u.frame.c, bad: u.nonFinite, held: held(u), stop: u.stop, n: u.marks.length, shown: u.shown, low: Math.max(0, ...u.marks.map((m) => m.y - strip)), side: Math.max(0, ...u.marks.map((m) => Math.max(-m.x, m.x - u.box[0], -m.y))) }; };
      const b = at(0), u0 = U.state(), sameHome = Math.hypot(b.c[0] - u0.home.c[0], b.c[1] - u0.home.c[1], b.c[2] - u0.home.c[2]) < 1e-9 * u0.home.r && Math.abs(b.r - u0.home.r) < 1e-9 * u0.home.r;
      // (where the handles are in: the place the rail marks between the surface and the tile)
      const A = u0.a, inAt = (u0.ticks.find((t) => t.label === 'handles cut') || { at: -1 }).at;
      // (no jump where one part of the journey gives way to the next: the frame a hair before and a hair after)
      const e = 1e-4, cuts = [[0, e], [A * u0.lam - e, A * u0.lam + e], [inAt - e, inAt + e], [A - e, A + e], [1 - e, 1]];
      let jump = 0;
      for (const [x, y] of cuts) { const p = at(Math.max(0, x)), q = at(Math.min(1, y)); jump = Math.max(jump, Math.abs(Math.log(q.r / p.r)), Math.hypot(q.c[0] - p.c[0], q.c[1] - p.c[1], q.c[2] - p.c[2]) / p.r); }
      // (along the fold's half, two hundred steps: the frame never steps by more than a little)
      let fstep = 0, prev = at(0), worstBad = 0;
      for (let i = 1; i <= 200; i++) { const f = at((A * i) / 200); fstep = Math.max(fstep, Math.abs(Math.log(f.r / prev.r)), Math.hypot(f.c[0] - prev.c[0], f.c[1] - prev.c[1], f.c[2] - prev.c[2]) / prev.r); worstBad = Math.max(worstBad, f.bad); prev = f; }
      // (and along the pattern's half, a hundred steps: the eye backs away, never comes nearer, and by little at a step)
      let back = 0, step = 0;
      prev = at(A);
      for (let i = 1; i <= 100; i++) { const f = at(A + ((1 - A) * i) / 100); back = Math.max(back, (prev.r - f.r) / prev.r); step = Math.max(step, Math.abs(Math.log(f.r / prev.r))); prev = f; }
      const closed = at(A * u0.lam), cutAt = at((A * u0.lam + inAt) / 2), ins = at(inAt), tile = at(A), mid = at(A + 0.5 * (1 - A)), end = at(1);
      const note = [...document.querySelectorAll('#unf-pop p')].filter((p) => getComputedStyle(p).display !== 'none').map((p) => p.textContent.trim());
      return { b, sameHome, jump, fstep, worstBad, back, step, closed, cutAt, ins, tile, mid, end, a: A, lam: u0.lam, inAt, lead: u0.lead, geo: el('unfview').dataset.geo, fold: el('unfview').dataset.fold, note, ticks: u0.ticks.filter((t) => t.main).map((t) => t.label).join(' | ') };
    });
    const okA = a.id === key && corner.key === key && !!corner.unf && corner.unf.hit && a.stop === 'pattern' && a.shown === a.copies && a.copies >= 100 && a.nonFinite === 0 && a.print === 'shapes' && !!a.stats && a.stats.triangles > 0 && a.page === 0 && a.guest === 1
      && a.edges === 2 * (4 * g + k) - 4 && a.cones === 2 * k && a.mirrors === 0 && /^ball with /.test(a.shape);
    const okB = r.b.j === 0 && r.b.bad === 0 && r.b.page === 1 && r.b.guest === 0 && r.sameHome && r.b.stop === 'surface';
    const okM = r.worstBad === 0 && r.closed.t === 1 && r.closed.w === 1 && r.cutAt.t < 1 && r.cutAt.t > r.ins.t && r.ins.t > 0.3 && r.ins.t < 0.9 && r.tile.stop === 'tile' && r.tile.bad === 0 && r.mid.shown > 1 && r.mid.shown < a.copies && r.end.stop === 'pattern' && r.end.bad === 0 && r.end.shown === a.copies && r.closed.n === k && r.tile.n === 2 * k;
    if (!(okA && okB && okM)) bad.push(`${sig}${okA ? '' : ` (at the pattern: key ${corner.key}, ${a.shown} of ${a.copies} copies, print ${a.print}, ${a.edges} sides, ${a.cones} marks, "${a.shape}")`}${okB ? '' : ' (on its figure)'}${okM ? '' : ` (between: ${r.closed.n} marks closed, ${r.tile.n} flat, t ${r.cutAt.t.toFixed(2)} ${r.ins.t.toFixed(2)})`}`);
    if (!(r.lead === 'fade' && Math.abs(r.a - 0.5) < 1e-9 && r.ticks === 'surface | tile | pattern' && r.inAt > r.a * r.lam && r.inAt < r.a && r.geo === 'h' && r.fold === 'handle')) kinds.push(`${sig}: ${r.lead}, the tile at ${r.a}, the handles in at ${r.inAt}, ${r.ticks}, ${r.geo}/${r.fold}`);
    worstJump = Math.max(worstJump, r.jump);
    if (!(r.jump < 2e-3 && r.back < 1e-9 && r.step < 0.12 && r.fstep < 0.08)) jumps.push(`${sig} ${(100 * r.jump).toFixed(2)} % at a seam of the journey, ${(100 * r.fstep).toFixed(1)} % at a step of the fold, ${(100 * r.back).toExponential(1)} % back, ${(100 * r.step).toFixed(1)} % at a step of the pattern`);
    if (!(r.b.held && r.closed.held && r.ins.held && r.tile.held && r.mid.held && r.end.held)) loose.push(sig);
    for (const [name, v] of [['tile', r.tile], ['pattern', r.end]]) if (v.low > 2 || v.side > 0) out.push(`${sig} at the ${name}: ${v.low.toFixed(0)} px into the strip, ${v.side.toFixed(0)} px out of the box`);
    if (!(r.note.length === 2 && /hyperbolic/.test(r.note[0]) && /each handle is a tube/.test(r.note[0]) && /cuts each handle round its middle/.test(r.note[1]) && /Poincaré disc/.test(r.note[1]) && !r.note.some((t) => /paper/.test(t)))) notes.push(`${sig}: ${r.note.length} paragraphs, "${(r.note[0] || '').slice(0, 40)}"`);
    // as it is seen: closed, a teal ball with a hole under each handle; the handles cut and half drawn back, no hole,
    // still teal; the handles in, no hole; the tile, sand
    const pic = {};
    for (const [name, j] of [['closed', r.a * r.lam], ['cut', (r.a * r.lam + r.inAt) / 2], ['in', r.inAt], ['tile', r.a]]) { await P.evaluate((x) => window.orbiflow.unfold.to(x), j); await waitFrames(P, 3); pic[name] = await seen(); }
    const wantHoles = g <= 3;                                       // (seven handles: their holes are a few pixels each in this picture)
    const okS = pic.closed.share > 0.1 && pic.closed.teal > 0.7 && (!wantHoles || pic.closed.holes === g) && pic.cut.holes === 0 && pic.cut.teal > 0.7 && pic.in.holes === 0 && pic.in.teal > 0.6 && pic.tile.sand > 0.8 && pic.tile.holes === 0;
    if (!okS) shapes.push(`${sig}: closed ${pic.closed.holes} holes (${pic.closed.areas.join(',')}), ${Math.round(100 * pic.closed.teal)} % teal; cut ${pic.cut.holes} holes; in ${pic.in.holes} holes, ${Math.round(100 * pic.in.teal)} % teal; tile ${Math.round(100 * pic.tile.sand)} % sand, ${pic.tile.holes} holes`);
    shapeSaid.push(`${sig} ${pic.closed.holes}`);
    said.push(`${sig} ${a.shape}, ${a.edges} sides, ${a.copies} copies`);
  }
  ok(bad.length === 0, 'each of six closed surfaces with handles (a torus with one, two and four cone points; two, three and seven handles) has the Unfold key and unfolds in the box: the page\'s own figure in its own frame, the ball with its handles, the tile with a side for each side of each cut, the pattern with every copy that reaches the disc, with no bad point on the way', `(${bad.length ? 'not: ' + bad.join('; ') : said.join('; ')})`);
  ok(kinds.length === 0, 'every one has three places, surface — tile — pattern, the tile in the middle, and between the surface and the tile the place where the handles are in; the page\'s figure fades into the ball where it stands', kinds.join('; '));
  ok(jumps.length === 0, 'the frame does not jump where one part of the journey gives way to the next (the figure, the handles, the book, the pattern) nor step by more than a twelfth along the fold, and over the pattern the eye backs away without ever coming nearer', jumps.length ? `(${jumps.join('; ')})` : `(${(100 * worstJump).toFixed(3)} % of the frame at most, a hair before to a hair after)`);
  ok(loose.length === 0, 'and the Surface\'s camera holds the frame the view asks for, at once, at every place', loose.join(' '));
  ok(out.length === 0, 'at the tile and at the pattern the marked points are in the box and above the strip', out.join('; '));
  ok(lit.length === 0, 'at the pattern a fifth of the picture\'s box or more is the sheet', lit.join('; '));
  ok(shapes.length === 0, 'as it is seen: closed, the ball is teal and has a hole under each handle (one, one, one, two, three); with the handles cut and half drawn back, and with them in, it has none; and the flat tile is sand, the surface\'s inside', shapes.length ? shapes.join('; ') : `(holes when closed: ${shapeSaid.join(', ')})`);
  ok(notes.length === 0, 'the question mark\'s note says what the key does here: each handle is a tube, the key cuts it round its middle and draws the halves back, then opens the ball like a book into the Poincaré disc', notes.join('; '));

  // -- the key itself: pressed, the surface unfolds by itself to its tile; once more, to its pattern
  await P.goto(baseFor() + '#k=oo&tab=surface&coat=plane&sv=figure'); await P.reload();
  await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && !window.orbiflow.state().moving, null, { timeout: 30000 }); await waitFrames(P, 2);
  const c0 = await gvCorner(P);
  await P.click('#unf-open');
  const toTile = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && !u.playing && !u.holding && u.stop === 'tile'; }, null, { timeout: 30000 }).then(() => true, () => false);
  const t1 = await us();
  await P.click('#unf-next');
  const toPattern = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && !u.playing && u.stop === 'pattern'; }, null, { timeout: 30000 }).then(() => true, () => false);
  const t2 = await us(), addr = await P.evaluate(() => window.orbiflow.state().address);
  await P.keyboard.press('Escape'); await waitFrames(P, 3);
  const t3 = await us();
  ok(c0.key === 'h:oo' && !!c0.unf && c0.unf.hit && c0.shut && toTile && t1.plays >= 1 && t1.nonFinite === 0 && toPattern && t2.shown === t2.copies && /(^|&)unf=1(&|$)/.test(addr) && !t3.open,
    'on oo the key is in the Surface\'s corner; pressed, the surface unfolds by itself to its flat tile; the key on once more, and its copies make the pattern, and the address says so; Escape shuts the view',
    `(key ${c0.key}; to the tile: ${toTile}, in ${t1.plays} play${t1.plays === 1 ? '' : 's'}, ${t1.foldSeconds} s of fold; to the pattern: ${toPattern}, ${t2.shown} of ${t2.copies} copies in ${t2.tileSeconds} s; ${addr}; open after Escape: ${t3.open})`);
  // -- a pillow's note is as it was
  await P.goto(baseFor() + '#k=3333&tab=surface&coat=plane&unf=0.5&sv=figure'); await P.reload();
  await P.waitForFunction(() => window.orbiflow && window.orbiflow.unfold && window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 20000 }).catch(() => null);
  const pillow = await P.evaluate(() => ({ fold: document.getElementById('unfview').dataset.fold, note: [...document.querySelectorAll('#unf-pop p')].filter((p) => getComputedStyle(p).display !== 'none').map((p) => p.textContent.trim()) }));
  ok(pillow.fold === 'hinge' && pillow.note.length === 2 && /^A hyperbolic sheet, folded shut/.test(pillow.note[0]) && !pillow.note.some((t) => /handle/.test(t)),
    'a pillow\'s note is its own: no word of a handle', `(${pillow.fold}; ${pillow.note.length} paragraphs; "${(pillow.note[0] || '').slice(0, 44)}")`);
  // -- handles with funnels (of, off, 2of): unfold from the page's figure to its pattern in the Poincaré disc, plus of's reported view
  const fBad = [], fSaid = [];
  for (const [sig, key, g, f, k] of [['of', 'h:of', 1, 1, 0], ['off', 'h:off', 1, 2, 0], ['2of', 'h:o2f', 1, 1, 1]]) {
    await P.goto(baseFor() + '#k=' + encodeURIComponent(sig) + '&tab=surface&coat=plane&unf=1'); await P.reload();
    const up = await P.waitForFunction(() => window.orbiflow && window.orbiflow.unfold && window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 30000 }).then(() => true, () => false);
    if (!up) { fBad.push(`${sig}: the view did not open`); continue; }
    await waitFrames(P, 2);
    const a = await us(), corner = await gvCorner(P), atPat = await seen();
    const rf = await P.evaluate(() => {
      const U = window.orbiflow.unfold, el = (id) => document.getElementById(id);
      const strip = el('unf-nav').getBoundingClientRect().top - el('unfc').getBoundingClientRect().top;
      const at = (j) => { U.to(j); const u = U.state(); return { j: u.j, t: u.t, page: u.page, guest: u.guest, r: u.frame.r, c: u.frame.c, bad: u.nonFinite, stop: u.stop, n: u.marks.length, shown: u.shown, low: Math.max(0, ...u.marks.map((m) => m.y - strip)), side: Math.max(0, ...u.marks.map((m) => Math.max(-m.x, m.x - u.box[0], -m.y))) }; };
      const u0 = U.state(), A = u0.a, inAt = (u0.ticks.find((t) => t.label === 'handles cut') || { at: -1 }).at;
      const b = at(0), closed = at(A * u0.lam), tile = at(A), end = at(1);
      const sameHome = Math.hypot(b.c[0] - u0.home.c[0], b.c[1] - u0.home.c[1], b.c[2] - u0.home.c[2]) < 1e-9 * u0.home.r && Math.abs(b.r - u0.home.r) < 1e-9 * u0.home.r;
      let worstBad = Math.max(b.bad, closed.bad, tile.bad, end.bad);
      for (let i = 1; i <= 40; i++) worstBad = Math.max(worstBad, at(i / 40).bad);
      return { b, closed, tile, end, sameHome, worstBad, inAt, lead: u0.lead, geo: el('unfview').dataset.geo, fold: el('unfview').dataset.fold };
    });
    const pass = a.id === key && corner.key === key && !!corner.unf && corner.unf.hit && a.stop === 'pattern' && a.shown === a.copies && a.copies >= 100 && a.nonFinite === 0
      && a.edges === 2 * (4 * g + 2 * f + k) - 4 && a.cones === 2 * k && a.mirrors === 0 && /^ball with /.test(a.shape) && atPat.share > 0.2
      && rf.b.bad === 0 && rf.b.page === 1 && rf.b.guest === 0 && rf.sameHome && rf.worstBad === 0
      && rf.closed.n === k && rf.tile.n === 2 * k && rf.tile.low <= 2 && rf.tile.side <= 0 && rf.end.low <= 2 && rf.end.side <= 0
      && rf.lead === 'fade' && rf.geo === 'h' && rf.fold === 'handle';
    if (!pass) fBad.push(`${sig}: key ${a.id}, ${a.shown}/${a.copies}, edges ${a.edges}, share ${atPat.share.toFixed(2)}, bad ${rf.worstBad}`);
    fSaid.push(`${sig} (${a.edges} sides, ${a.copies} copies)`);
  }
  await P.goto(baseFor() + '#k=of&p=aAb&c=2_0_1_o0/2.4_0_2_m0&chart=uhp&print=scrolls&marks=0&v=0_1.5707963268_0.4425222438_-3.1415926536&eye=-0.354_0.198_1_-0.942&tab=surface&coat=plane');
  await P.reload();
  await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && !window.orbiflow.state().moving, null, { timeout: 30000 });
  await waitFrames(P, 2);
  const rc0 = await gvCorner(P);
  await P.click('#unf-open');
  const rToTile = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && !u.playing && !u.holding && u.stop === 'tile'; }, null, { timeout: 30000 }).then(() => true, () => false);
  const rt1 = await us();
  await P.click('#unf-next');
  const rToPat = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && !u.playing && u.stop === 'pattern'; }, null, { timeout: 30000 }).then(() => true, () => false);
  const rt2 = await us();
  await P.keyboard.press('Escape'); await waitFrames(P, 3);
  const rt3 = await us();
  ok(fBad.length === 0 && rc0.key === 'h:of' && !!rc0.unf && rc0.unf.hit && rToTile && rt1.nonFinite === 0 && rToPat && rt2.shown === rt2.copies && !rt3.open,
    'handles with funnels (of, off, 2of) unfold smoothly from their own 3D figure to the Poincaré disc pattern and respond to the Unfold key',
    fBad.length ? fBad.join('; ') : `(${fSaid.join('; ')}; repro of: tile=${rToTile}, pat=${rToPat} ${rt2.shown}/${rt2.copies})`);

  // -- staggered handle unfolding (n-1214-160818): oooo's reported view and handle peers stagger copies across phases
  await P.goto(baseFor() + '#k=oooo&p=aAe.bBf.cCg.dDh.efi.igh&c=2_0_1_o0/2_0_2_o1/2_0_3_o2/2_0_4_o3/3.6_0_0/3.6_0_0/3.6_0_0/3.6_0_0/3.6_0_0&print=pebbles&marks=0&v=1_-0.0347617146_1.3338215903_0.6720003808&eye=-0.11_-0.145_1_0.991&tab=surface&coat=plane&unf=0.571');
  await P.reload();
  const upOooo = await P.waitForFunction(() => window.orbiflow?.unfold?.state()?.open && window.orbiflow?.unfold?.state()?.drawn, null, { timeout: 30000 }).then(() => true, () => false);
  await waitFrames(P, 2);
  const stagBad = [], stagSaid = [];
  if (!upOooo) stagBad.push('oooo repro did not open');
  else {
    const s0 = await us();
    if (!(s0.id === 'h:oooo' && s0.nonFinite === 0 && s0.shown >= 4 && s0.shown < s0.copies && s0.stats?.triangles > 0)) {
      stagBad.push(`oooo repro at 0.571: shown=${s0.shown}/${s0.copies}, bad=${s0.nonFinite}`);
    }
    stagSaid.push(`oooo@0.571 ${s0.shown}/${s0.copies}`);
    for (const [sig, extra, js] of [
      ['oooo', '', [0.75, 0.80, 0.86]],
      ['ooo', '&sv=figure', [0.65, 0.80]],
      ['oo', '&sv=figure', [0.65, 0.80]],
      ['ooooooo', '', [0.65, 0.80]],
      ['ox', '', [0.80]],
      ['of', '', [0.80]],
    ]) {
      await P.goto(baseFor() + '#k=' + encodeURIComponent(sig) + extra + '&print=pebbles&marks=0&tab=surface&coat=plane&unf=' + js[0]);
      await P.reload();
      const up = await P.waitForFunction(() => window.orbiflow?.unfold?.state()?.open && window.orbiflow?.unfold?.state()?.drawn, null, { timeout: 30000 }).then(() => true, () => false);
      if (!up) { stagBad.push(`${sig}: did not open`); continue; }
      for (const j of js) {
        await P.evaluate((x) => window.orbiflow.unfold.to(x), j);
        await waitFrames(P, 2);
        const st = await us();
        if (!(st.nonFinite === 0 && st.shown > 1 && st.shown < st.copies && st.stats?.triangles > 0)) {
          stagBad.push(`${sig}@${j}: shown=${st.shown}/${st.copies}, bad=${st.nonFinite}`);
        }
      }
      const pic = await seen();
      if (!(pic.share > 0.15 && pic.sand > 0.5)) stagBad.push(`${sig}: share=${pic.share.toFixed(2)}, sand=${pic.sand.toFixed(2)}`);
      stagSaid.push(`${sig} (${js.join(',')})`);
    }
  }
  ok(stagBad.length === 0, 'n-1214-160818: oooo (reported view) and handle peers (ooo, oo, ooooooo, ox, of) stagger unfolding copies cleanly across unf=0.571..0.86',
    stagBad.length ? stagBad.join('; ') : `(${stagSaid.join('; ')})`);

  // -- handles with mirrors/cusps (n-1214-131309 o∗∗) & weird hyperbolic cross-caps (n-1214-215025 ∞f∗×) in disc & Klein
  const wBad = [], wSaid = [];
  for (const [label, hash, wantKey] of [
    ['o** reported', 'k=o**&p=aAd.dbc&c=2_0_1_o0/2.4_0_2_m0/2.4_0_3_m1/3.6_0_0&print=jets&eye=-0.288_0.341_1_0.108&tab=surface&coat=plane', 'h:o**'],
    ['o** klein', 'k=o**&p=aAd.dbc&c=2_0_1_o0/2.4_0_2_m0/2.4_0_3_m1/3.6_0_0&print=jets&eye=-0.288_0.341_1_0.108&tab=surface&coat=plane&chart=klein', 'h:o**'],
    ['o*', 'k=o*&tab=surface&coat=plane', 'h:o*'],
    ['oii', 'k=oii&tab=surface&coat=plane', 'h:oi.i'],
    ['if*x reported', 'k=if*x&p=0ad.dbc&c=2.4_0_1_m0/2.4_0_2_m1/2.4_0_3_x0/3.6_0_0&print=jets&eye=-0.106_-0.076_1&tab=surface&coat=plane&dec=0', 'h:i*fx'],
    ['if*x klein', 'k=if*x&p=0ad.dbc&c=2.4_0_1_m0/2.4_0_2_m1/2.4_0_3_x0/3.6_0_0&print=jets&eye=-0.106_-0.076_1&tab=surface&coat=plane&dec=0&chart=klein', 'h:i*fx'],
    ['2*x', 'k=2*x&tab=surface&coat=plane', 'h:2*x'],
    ['xxx', 'k=xxx&tab=surface&coat=plane', 'h:xxx'],
  ]) {
    await P.goto(baseFor() + '#' + hash + '&unf=1'); await P.reload();
    const up = await P.waitForFunction(() => window.orbiflow?.unfold?.state()?.open && window.orbiflow?.unfold?.state()?.drawn, null, { timeout: 30000 }).then(() => true, () => false);
    if (!up) { wBad.push(`${label}: did not open`); continue; }
    await waitFrames(P, 2);
    const a = await us(), corner = await gvCorner(P), pic = await seen();
    const rw = await P.evaluate(() => {
      const U = window.orbiflow.unfold;
      const at = (j) => { U.to(j); const u = U.state(); return { ...u, bad: u.nonFinite }; };
      const u0 = U.state(), A = u0.a;
      const b = at(0), mid = at(A * u0.lam), tile = at(A), end = at(1);
      return { b, mid, tile, end, lead: u0.lead };
    });
    const okW = a.id === wantKey && corner.key === wantKey && !!corner.unf && corner.unf.hit && a.stop === 'pattern' && a.shown === a.copies && a.copies >= 50 && a.nonFinite === 0
      && pic.share > 0.12 && rw.b.bad === 0 && rw.mid.bad === 0 && rw.tile.bad === 0 && rw.end.bad === 0;
    if (!okW) wBad.push(`${label}: key=${a.id}/${corner.key} copies=${a.shown}/${a.copies} share=${pic.share.toFixed(2)} bad=${a.nonFinite},${rw.b.bad},${rw.tile.bad},${rw.end.bad}`);
    wSaid.push(`${label} (${a.copies})`);
  }
  ok(wBad.length === 0, 'n-1214-131309 (o∗∗) & n-1214-215025 (∞f∗× and peers) unfold smoothly from reported views and disc/Klein charts to their hyperbolic patterns',
    wBad.length ? wBad.join('; ') : `(${wSaid.join('; ')})`);

  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
  await xc.close();
}, 16);
