import { section, errors, ok, waitFrames, open, rest } from '../harness.mjs';

// ---- his note of Sat 5 Dec 2026, 16:25: "the star two two two, I think it's in a sphere, but the surface shows a
// triangular sheath, so maybe the surfaces need to be updated for the spherical groups. Double-check the math there."
// The surface of ∗222 is a triangle with three right angles: an eighth of the sphere. The Surface drew it as a flat
// sheet with three corners, a little puffed. It now draws the piece of the sphere itself, and so for every group of
// the sphere whose surface is a mirror polygon and nothing else: ∗ (half the sphere), ∗nn (a lune), ∗22n, ∗332, ∗432,
// ∗532 (triangles). The others stand for their surface as they did (test/round-plate.test.js has the math).
section('his note of Sat 5 Dec 2026, 16:25: a mirror group of the sphere is drawn as the piece of the sphere it is', async () => {
  const err0 = errors.length;
  const desk = { viewport: { width: 1100, height: 800 }, colorScheme: 'dark' }, phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' };
  // (the figure itself, with no print on it: since Tue 22 Dec 2026 it wears one, the Quotient, unless it is Plain)
  const surface = async (pg) => { await pg.click('#tab-surface'); await pg.waitForFunction(() => window.orbiflow.state().main === 'surface' && !!window.orbiflow.stage.pose, null, { timeout: 15000 }).catch(() => null); await pg.evaluate(() => window.orbiflow.setPrint('plane')); await rest(pg); await waitFrames(pg, 4); };
  const type = async (pg, text, sig) => {
    await pg.fill('#custom-in', text); await pg.press('#custom-in', 'Enter');
    await pg.waitForFunction((sig) => window.orbiflow.state().sig === sig && !window.orbiflow.state().moving, sig, { timeout: 15000 }).catch(() => null);
    await pg.evaluate(() => window.orbiflow.setPrint('plane')); await rest(pg); await waitFrames(pg, 4);
  };
  // (the figure as the stage holds it: its one piece, and where the eye sees its corners)
  const plate = (pg) => pg.evaluate(() => {
    const S = window.orbiflow.stage, p = S.pose.pieces[0], pl = p.plate || null;
    S.render(performance.now());
    const r = S.rect();
    return {
      n: S.pose.pieces.length, shape: p.shape, ends: (p.ends || []).length, round: pl && pl.round ? { R: pl.round.R, off: pl.round.off } : null,
      edge: pl ? pl.contour.length : 0, high: pl ? pl.contour.filter((q) => Math.abs(q.h || 0) > 1e-6).length : 0, hemisphere: pl ? !!pl.hemisphere : null,
      corners: pl ? pl.cornerPts.map((cp) => { const w = S.project([p.c[0] + cp.p[0], p.c[1] + cp.p[1], p.c[2] + cp.p[2]]); return { order: cp.order, x: w ? w.x / r.width : -1, y: w ? w.y / r.height : -1 }; }) : [],
      status: (document.getElementById('status') || {}).textContent || '', sig: window.orbiflow.state().sig,
    };
  });
  // (the picture of the figure, 200 across: where it is lit, in parts of the picture; how much of it is the outside's
  // colour, the inside's and the mirror's; and what colour it has at given places)
  const look = (pg, at = []) => pg.evaluate((at) => {
    const c = document.getElementById('c3'), S = window.orbiflow.stage;
    S.render(performance.now());
    const W = 200, H = Math.max(2, Math.round((200 * c.height) / c.width)), t = document.createElement('canvas'); t.width = W; t.height = H;
    const g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H).data;
    const kind = (i) => { if (d[i + 3] < 60) return ''; const r = d[i], gg = d[i + 1], b = d[i + 2]; return r > 150 && gg < 0.62 * r && b < 0.62 * r ? 'red' : gg > r + 18 && b > r + 8 ? 'teal' : r > b + 28 && gg > b + 12 ? 'cream' : 'other'; };
    const box = { x0: W, y0: H, x1: -1, y1: -1 }, red = { x0: W, y0: H, x1: -1, y1: -1 }, n = { red: 0, teal: 0, cream: 0, other: 0 }, sum = { teal: [0, 0], cream: [0, 0] };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const k = kind(4 * (y * W + x));
      if (!k) continue;
      n[k]++; box.x0 = Math.min(box.x0, x); box.x1 = Math.max(box.x1, x); box.y0 = Math.min(box.y0, y); box.y1 = Math.max(box.y1, y);
      if (k === 'red') { red.x0 = Math.min(red.x0, x); red.x1 = Math.max(red.x1, x); red.y0 = Math.min(red.y0, y); red.y1 = Math.max(red.y1, y); }
      if (sum[k]) { sum[k][0] += x; sum[k][1] += y; }
    }
    const lit = n.red + n.teal + n.cream + n.other, pct = (k) => (100 * n[k]) / Math.min(W, H) ** 2;
    // (a corner is seen where its bead is, within 3 of its place: a bead is 5 across at this size. The bead was the
    // mirror's red; since Sat 12 Dec 2026 it has its feature's colour, as its sign has, told here by its shares of red,
    // green and blue)
    const inks = ['#0072B2', '#D55E00', '#009E73', '#882E72', '#E69F00'].map((h) => { const c = [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16)), s = c[0] + c[1] + c[2]; return c.map((v) => v / s); });
    const bead = (i) => { const s = d[i] + d[i + 1] + d[i + 2]; return d[i + 3] >= 60 && s > 0 && inks.some((c) => Math.abs(d[i] / s - c[0]) + Math.abs(d[i + 1] / s - c[1]) + Math.abs(d[i + 2] / s - c[2]) < 0.2); };
    const near = at.map(([fx, fy]) => { const X = Math.round(fx * W), Y = Math.round(fy * H); for (let y = Y - 3; y <= Y + 3; y++) for (let x = X - 3; x <= X + 3; x++) if (x >= 0 && y >= 0 && x < W && y < H && (kind(4 * (y * W + x)) === 'red' || bead(4 * (y * W + x)))) return true; return false; });
    return { lit: (100 * lit) / Math.min(W, H) ** 2, red: pct('red'), teal: pct('teal'), cream: pct('cream'), box: lit ? [box.x0 / W, box.y0 / H, (box.x1 + 1) / W, (box.y1 + 1) / H] : null, redBox: n.red ? [red.x0 / W, red.y0 / H, (red.x1 + 1) / W, (red.y1 + 1) / H] : null,
      wide: lit ? ((box.x1 + 1 - box.x0) * c.width) / W : 0, tall: lit ? ((box.y1 + 1 - box.y0) * c.height) / H : 0, tealY: n.teal ? sum.teal[1] / n.teal / H : -1, creamY: n.cream ? sum.cream[1] / n.cream / H : -1, near };
  }, at);
  const eyeTo = async (pg, v) => { await pg.evaluate((v) => { window.orbiflow.stage.view = v; window.orbiflow.stage.render(performance.now()); }, v); await waitFrames(pg, 3); };
  const f3 = (v) => v.toFixed(3), r1 = (v) => v.toFixed(1);

  // -- ∗222: an eighth of the sphere
  const { ctx, page: P } = await open(desk, 'k=*222', true, true);
  await surface(P);
  const a = await plate(P);
  ok(a.sig === '*222' && a.n === 1 && a.shape === 'plate' && a.round && Math.abs(a.round.R - 1.06 / Math.sqrt(2 / 3)) < 1e-9 && Math.abs(a.round.off - 1 / Math.sqrt(3)) < 1e-9 && a.edge === 96 && a.high > 80 && a.corners.length === 3 && a.corners.every((c) => c.order === 2) && a.hemisphere === false,
    'the Surface of ∗222 is an eighth of a sphere: one piece, its edge three quarter circles that stand out of the sheet\'s plane, three corners of order 2', `(the sphere's radius ${f3(a.round ? a.round.R : 0)}, its middle ${f3(a.round ? a.round.off * a.round.R : 0)} behind the corners; ${a.high} of ${a.edge} edge points out of the plane)`);
  ok(/^∗222 — A disc: an eighth of the sphere\. Its edge is a mirror with three corners of order 2\. Spherical orbifolds are rigid/.test(a.status), 'and the line under it says so: a disc, an eighth of the sphere', `(${a.status.slice(0, 96)})`);
  const a1 = await look(P, a.corners.map((c) => [c.x, c.y]));
  ok(a1.teal > 12 && a1.red > 0.8 && a1.cream < 0.2 && a1.near.every(Boolean) && a1.box && a1.box[0] > 0.02 && a1.box[1] > 0.02 && a1.box[2] < 0.98 && a1.box[3] < 0.98,
    'it is painted: the outside of the piece towards the eye, the mirror round it, a bead at each of the three corners in sight, all inside the picture', `(${r1(a1.teal)} in a hundred of the picture the piece, ${r1(a1.red)} the mirror; corners ${a1.near.map((v) => (v ? 'seen' : 'hidden')).join(' ')})`);
  // (seen from the side, along the sheet: the flat sheet it replaces stood 0.18 over 1.6, about one part in seven
  // with its rim and beads; an eighth of a sphere stands 0.55 over 1.6, about one in three)
  await eyeTo(P, { az: Math.PI / 2, el: 0, zoom: 1 });
  const a2 = await look(P);
  ok(a2.box && a2.wide / a2.tall > 0.26 && a2.wide / a2.tall < 0.46, 'seen from the side it has the depth of a sphere\'s eighth: its middle stands out of the plane of its corners by a third of its height (the flat sheet stood out a seventh)', `(${r1(a2.wide)} by ${r1(a2.tall)} px: ${f3(a2.wide / a2.tall)})`);
  // (and from behind: the inside of the piece)
  await eyeTo(P, { az: Math.PI - 0.3, el: 0.2, zoom: 1 });
  const a3 = await look(P);
  ok(a3.cream > 12 && a3.teal < 0.5 && a3.red > 0.8, 'turned about, it shows its inside, the hollow of the same sphere', `(${r1(a3.cream)} in a hundred the inside, ${r1(a3.teal)} the outside)`);
  await P.evaluate(() => window.orbiflow.stage.resetView()); await waitFrames(P, 3);

  // -- ∗: half the sphere, a dome with its edge whole
  await type(P, '*', '*');
  const h = await plate(P), h1 = await look(P);
  ok(h.shape === 'plate' && h.round && Math.abs(h.round.R - 1.06 / Math.hypot(1, 0.3)) < 1e-9 && h.edge === 96 && h.corners.length === 0 && h.hemisphere === false && /^∗ — A disc: half of the sphere\. Its edge is a mirror\./.test(h.status),
    'the Surface of ∗ is half a sphere, and is said to be', `(radius ${f3(h.round ? h.round.R : 0)}; ${h.status.slice(0, 60)})`);
  ok(h1.teal > 15 && h1.cream > 4 && h1.red > 1.5 && h1.redBox && h1.box && (h1.redBox[2] - h1.redBox[0]) > 0.97 * (h1.box[2] - h1.box[0]) && h1.tealY < h1.creamY && h1.box[0] > 0.02 && h1.box[1] > 0.02 && h1.box[2] < 0.98 && h1.box[3] < 0.98,
    'it stands as a dome with the eye a little under its edge: the outside above, the inside seen through the opening, and the mirror whole, from one side of the figure to the other', `(outside ${r1(h1.teal)}, inside ${r1(h1.cream)}, mirror ${r1(h1.red)} in a hundred; the mirror spans ${f3((h1.redBox[2] - h1.redBox[0]) / (h1.box[2] - h1.box[0]))} of the figure's width)`);
  ok(Math.abs((h1.box[1] + h1.box[3]) / 2 - 0.5) < 0.12, 'and it is about the middle of the picture', `(from ${f3(h1.box[1])} to ${f3(h1.box[3])} of the picture's height)`);

  // -- ∗nn: a lune, both of its corners in sight
  for (const [text, sig, words] of [['*22', '*22', 'a quarter'], ['*66', '*66', 'a twelfth']]) {
    await type(P, text, sig);
    const l = await plate(P), l1 = await look(P, l.corners.map((c) => [c.x, c.y]));
    ok(l.shape === 'plate' && l.round && Math.abs(l.round.R - 1.06) < 1e-9 && l.round.off === 0 && l.corners.length === 2 && l1.near.every(Boolean) && Math.abs(l.corners[0].y - l.corners[1].y) < 0.02 && l.corners[0].x > l.corners[1].x + 0.5 && l1.teal > 5 && l1.cream < 0.2 && new RegExp(`A disc: ${words} of the sphere`).test(l.status),
      `the Surface of ∗${sig.slice(1)} is a lune of the sphere, ${words} of it, pole to pole: both corners in sight, level, at the two ends of the picture`, `(corners at ${l.corners.map((c) => f3(c.x) + ', ' + f3(c.y)).join(' and ')}: ${l1.near.map((v) => (v ? 'seen' : 'hidden')).join(' ')}; outside ${r1(l1.teal)} in a hundred)`);
  }

  // -- the triangles of the solids, and a sliver
  for (const [text, sig, n, words] of [['*532', '*532', 3, 'one part in 120'], ['*432', '*432', 3, 'one part in 48'], ['*332', '*332', 3, 'one part in 24'], ['*227', '*227', 3, 'one part in 28']]) {
    await type(P, text, sig);
    const t = await plate(P), t1 = await look(P, t.corners.map((c) => [c.x, c.y]));
    ok(t.shape === 'plate' && t.round && t.round.off > 0.4 && t.corners.length === n && t1.near.every(Boolean) && t1.teal > 2 && t1.red > 0.5 && new RegExp(`A disc: ${words} of the sphere`).test(t.status),
      `the Surface of ∗${sig.slice(1)} is its triangle of the sphere, ${words} of it, every corner in sight`, `(radius ${f3(t.round ? t.round.R : 0)}; outside ${r1(t1.teal)}, mirror ${r1(t1.red)} in a hundred)`);
  }

  // -- the others are as they were: they stand for their surface
  await type(P, '532', '532');
  const b = await plate(P);
  ok(b.n === 1 && b.shape !== 'plate' && b.shape !== 'tube' && b.ends === 3 && !b.round && /^532 — A sphere with cone points of orders 5, 3 and 2\./.test(b.status), 'the sphere with three cone points (532) is the ball with three spikes it was', `(a ${b.shape || 'ball'}, ${b.ends} ends; ${b.status.slice(0, 60)})`);
  await type(P, '3*2', '3*2');
  const c = await plate(P);
  ok(c.shape === 'plate' && !c.round && c.high === 0, 'a disc with a cone point (3∗2) is the plate with a spike it was', `(${c.shape}, round ${!!c.round})`);
  await type(P, '*2222', '*2222');
  const e = await plate(P);
  ok(e.shape === 'plate' && !e.round && e.high === 0 && !/of the sphere/.test(e.status), 'and a flat mirror polygon (∗2222) is the flat sheet it was', `(${e.status.slice(0, 70)})`);
  await ctx.close();

  // -- a phone
  {
    const { ctx: c2, page: Q } = await open(phone, 'k=*222', true, true);
    await surface(Q);
    const p = await plate(Q), p1 = await look(Q, p.corners.map((c) => [c.x, c.y]));
    ok(p.round && p1.teal > 8 && p1.near.every(Boolean) && p1.box && p1.box[0] > 0.01 && p1.box[1] > 0.01 && p1.box[2] < 0.99 && p1.box[3] < 0.99, 'at a phone\'s width the eighth of the sphere is whole in its picture, its three corners in sight', `(from ${p1.box.map(f3).join(', ')} of the picture; outside ${r1(p1.teal)} in a hundred)`);
    await c2.close();
  }
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 8);
