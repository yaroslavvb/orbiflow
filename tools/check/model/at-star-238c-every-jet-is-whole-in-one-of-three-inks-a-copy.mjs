import path from 'node:path';
import { here, section, errors, ok, waitFrames, open, pictured, rest } from '../harness.mjs';

section('his notes of Wed 9 Dec 2026, 15:05 and 16:35 ("pick a subgroup of star two three eight, which is not normal, and um the generators of the group also permute the colors ... a perfect transitive coloring"; then "need to think of it at the level of jets ... a copy of it, it has a color determined by applying the generators of the spatial group ... I have a jet that\'s split between uh pink and yellow"): at ∗238c every jet is whole in one of three inks, a copy of a jet is in the ink the mirrors\' permutations give, and the Geodesics and the chainmail are coloured by the same rule', async () => {
  // (the page's own modules, in node: the same fold and the same permutations the page works with. The picture is
  // read off the page; which triangle a pixel lies in, and what the theory says of it, is worked out here.)
  const src = (f) => import(path.join(here, '..', 'src', f));
  const { makeModel } = await src('model.js');
  const { apply, fromDisc, toDisc, inv } = await src('hyp.js');
  const { buildFluidDomain, picToDomMatrix, foldPoint, tangentBasis } = await src('fluid-domain.js');
  const { buildJets } = await src('jets.js');
  const { SYM_INKS, inkParts, invPerm, swapPerm, keptBy } = await src('color-sym.js');
  const inkName = (slot) => (SYM_INKS[slot] ? SYM_INKS[slot].name : 'none');
  const m = makeModel('*238c'), dom = buildFluidDomain(m), pic = picToDomMatrix(m, dom), back = inv(pic.M), set = buildJets(m, dom);
  const swaps = dom.walls.map((w) => w.colorSwap || 0);
  const err0 = errors.length;
  // a pixel's colour as a mixture of the three inks: which of them leads, and how clearly
  const lead = (rgb) => {
    const w = inkParts([rgb[0] / 255, rgb[1] / 255, rgb[2] / 255]), k = w.indexOf(Math.max(...w)), rest = w.filter((_, i) => i !== k);
    const span = Math.max(...rgb) - Math.min(...rgb);
    return { k, strong: span > 46 && w[k] - Math.max(...rest) > 0.14 };
  };
  // (the same of something thin or pale: a ray two pixels wide, the rim of a stroke that is white in its middle)
  const leadRay = (rgb) => {
    const w = inkParts([rgb[0] / 255, rgb[1] / 255, rgb[2] / 255]), k = w.indexOf(Math.max(...w)), rest = w.filter((_, i) => i !== k);
    return { k, strong: Math.max(...rgb) - Math.min(...rgb) > 15 && w[k] - Math.max(...rest) > 0.1 };
  };
  // where a place of the fluid's own plane is in the picture (the page opens with the disc whole in its box)
  const frame = (P) => P.evaluate(() => {
    const box = document.getElementById('stage2').getBoundingClientRect(), D = window.orbiflow.disc, got = [];
    for (let y = 6; y < box.height - 6 && got.length < 4000; y += 5) for (let x = 6; x < box.width - 6; x += 5) { const at = D.toPoint(x, y); if (at && at.z && Math.hypot(at.z[0], at.z[1]) < 0.8) got.push([x, y, at.z[0], at.z[1]]); }
    return { got, view: window.orbiflow.model().st.view.slice(), perm: (window.orbiflow.model().st.colorPerm || []).slice(), zoom: window.orbiflow.state().zoom };
  });
  // (`peak`: of the pixels within two of the place, the one that is most coloured: a ray is two or three pixels wide)
  const read = (P, pts, peak = false) => P.evaluate(({ pts, peak }) => {
    const s = window.orbiflow.shot(), box = document.getElementById('stage2').getBoundingClientRect(), k = s.w / box.width, d = s.data, out = [], R = peak ? 2 : 1;
    for (const [x, y] of pts) {
      const px = Math.round(x * k), py = Math.round(y * k);
      let r = 0, g = 0, b = 0, n = 0, best = -1, top = [0, 0, 0];
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        const X = px + dx, Y = py + dy;
        if (X < 0 || Y < 0 || X >= s.w || Y * s.w * 4 >= d.length) continue;
        const i = 4 * (Y * s.w + X), span = Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]);
        r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
        if (span > best) { best = span; top = [d[i], d[i + 1], d[i + 2]]; }
      }
      out.push(peak ? top : n ? [r / n, g / n, b / n] : [0, 0, 0]);
    }
    return out;
  }, { pts, peak });
  const permAt = (z) => foldPoint(dom, apply(pic.M, fromDisc(z[0], z[1])), 48, pic.colorPerm);
  // The picture as a whole: two pixels that fold to one place of the triangle show that place's ink under their
  // own triangles' permutations. So the SLOT that leads at a place, the ink that leads there taken back by the
  // triangle's permutation, is the same from every triangle. `agree`: of the pixels that are clearly in one ink,
  // the share that say what most of their place's pixels say; over places seen from two permutations or more.
  const agreement = async (P) => {
    const fr = await frame(P), cols = await read(P, fr.got.map((g) => [g[0], g[1]])), cells = new Map(), inks = new Set();
    let strong = 0;
    fr.got.forEach((g, i) => {
      const l = lead(cols[i]);
      if (!l.strong) return;
      strong++; inks.add(l.k);
      const f = permAt([g[2], g[3]]), z = toDisc(f.q), key = `${Math.round(z[0] / 0.012)},${Math.round(z[1] / 0.012)}`;
      if (!cells.has(key)) cells.set(key, { votes: [0, 0, 0], perms: new Set() });
      const c = cells.get(key);
      c.votes[invPerm(f.colorPerm)[l.k]]++; c.perms.add(f.colorPerm.join(''));
    });
    let all = 0, top = 0, places = 0;
    for (const c of cells.values()) { const n = c.votes[0] + c.votes[1] + c.votes[2]; if (n < 4 || c.perms.size < 2) continue; places++; all += n; top += Math.max(...c.votes); }
    return { agree: all ? top / all : 0, strong, places, inks: inks.size, of: fr.got.length, view: fr.view, perm: fr.perm, zoom: fr.zoom, fit: fr.got };
  };
  // (the disc in its box: from two of the pixels asked)
  const screenOf = (fit) => {
    const a = fit[0], b = fit.reduce((best, g) => (Math.abs(g[2] - a[2]) > Math.abs(best[2] - a[2]) ? g : best), fit[0]);
    const R = (b[0] - a[0]) / (b[2] - a[2]), cx = a[0] - R * a[2], cy = a[1] + R * a[3];
    return (z) => [cx + R * z[0], cy - R * z[1]];
  };

  // ---- the Jets
  let { ctx: xc, page: P } = await open({ viewport: { width: 900, height: 760 }, colorScheme: 'dark' }, 'k=*238c&print=jets', true, true);
  await P.waitForFunction(() => window.orbiflow.fluid().ready && !!window.orbiflow.jets() && window.orbiflow.jets().jets.length === 3, null, { timeout: 20000 });
  const st0 = await P.evaluate(() => ({ print: window.orbiflow.state().print, sig: window.orbiflow.state().sig || '', jets: window.orbiflow.jets() }));
  const by = Object.fromEntries(st0.jets.jets.map((j) => [j.order, j]));
  ok(by[2] && by[3] && by[8] && [by[2].slot, by[3].slot, by[8].slot].slice().sort().join('') === '012', 'three corners, three inks: each jet has a slot of its own', `(2: ${by[2] && by[2].slot} ${by[2] && by[2].hue}, 3: ${by[3] && by[3].slot} ${by[3] && by[3].hue}, 8: ${by[8] && by[8].slot} ${by[8] && by[8].hue})`);
  ok(st0.jets.jets.every((j) => j.beside >= 0 && keptBy(swaps[j.beside]).includes(j.slot)), 'each jet\'s slot is one the mirror it runs beside keeps: the jet and its image across that mirror are one plume of one colour', `(${st0.jets.jets.map((j) => `${j.order}: beside the mirror with swap ${swaps[j.beside]}, slot ${j.slot}`).join('; ')})`);
  ok(st0.jets.jets.every((j, i) => j.slot === set.jets[i].cslot && j.hue === inkName(j.slot)), 'and they are the slots the page\'s own modules give here', `(${set.jets.map((j) => j.cslot).join(' ')})`);
  ok(st0.jets.wells.length === 3 && st0.jets.wells.every((w) => w.hue === inkName(w.slot)), 'the three wells have their slots too', `(${st0.jets.wells.map((w) => `${w.slot} ${w.hue}`).join(', ')})`);
  // (no white of a flash and no dark band while the picture is read: an ink is then an ink)
  await P.evaluate(() => window.orbiflow.jetsTune({ jets: { darkPlume: 0, hot: 0 } }));
  for (let i = 0; i < 9; i++) { await P.evaluate(() => window.orbiflow.jetsStep(100)); await P.waitForTimeout(30); }
  const A = await agreement(P), toScreen = screenOf(A.fit);
  ok(A.view.every((v, i) => Math.abs(v - m.st.view[i]) < 1e-9) && A.perm.join('') === '012', 'the page stands as its model does when it opens: what is worked out here is of the picture it shows', `(zoom ${A.zoom})`);
  ok(A.inks === 3 && A.strong > 0.25 * A.of, 'the picture is in three inks', `(${A.strong} of ${A.of} pixels asked are clearly in one of them; ${A.inks} inks)`);
  ok(A.places > 60 && A.agree > 0.9, 'the picture has the colour symmetry: a place of the triangle shows the same slot in the lead from every triangle that shows it', `(${(100 * A.agree).toFixed(1)}% of the pixels agree with their place, over ${A.places} places seen under two permutations or more)`);
  // every copy of every jet, where it stands: in the ink the word that carries it there gives, and so is its
  // image across the mirror it runs beside
  // (the copies of the triangle near the middle of the picture, each with the word's permutation: outwards from
  // the triangle itself, a wall at a time)
  const { mul } = await src('hyp.js');
  const copiesOfF = (() => {
    const p0 = fromDisc(0.011, 0.007), keyOf = (g) => { const x = apply(g, p0); return `${x[0].toFixed(5)},${x[1].toFixed(5)}`; };
    const I = [1, 0, 0, 0, 1, 0, 0, 0, 1], out = [{ g: I, perm: pic.colorPerm.slice() }], seen = new Set([keyOf(I)]);
    for (let head = 0; head < out.length && out.length < 900; head++) {
      for (let i = 0; i < dom.walls.length; i++) {
        // (g R_i: the copy of the triangle across the wall i of the copy g; its permutation is g's with that wall's swap after it)
        const g = mul(out[head].g, dom.walls[i].g), k = keyOf(g), z = toDisc(apply(back, apply(g, p0)));
        if (seen.has(k) || Math.hypot(z[0], z[1]) > 0.8) continue;
        seen.add(k); out.push({ g, perm: swapPerm(out[head].perm, swaps[i]) });
      }
    }
    return out;
  })();
  // (a jet and its image run side by side along their mirror, and the middle of the plume the two make is that
  // mirror's own line. So a copy is read ON the line, at three places down the stream from the nozzle's foot on
  // it: the first that is clearly in an ink. And whether the plume is whole is read off the two places a step to
  // either side of the line there, one in the jet's triangle and one in its image's.)
  const DOWN = [0.04, 0.08, 0.13], ASIDE = 0.02;
  const md = (x, y) => x[0] * y[0] + x[1] * y[1] - x[2] * y[2];
  const want = [], pts = [];
  for (const j of set.jets) {
    const w = dom.walls[j.beside].w, k = 1 / Math.sqrt(2 * (w[2] - 1)), nrm = [w[0] * k, w[1] * k, (w[2] - 1) * k];
    const tb = tangentBasis(toDisc(j.q)), T = [0, 1, 2].map((c) => j.ahead[0] * tb.e1[c] + j.ahead[1] * tb.e2[c]);
    const sh = -md(j.q, nrm), ch = Math.sqrt(1 + sh * sh), foot = [0, 1, 2].map((c) => (j.q[c] + sh * nrm[c]) / ch);
    // (the line's own way at the foot: square to the mirror's normal and to the foot itself, and with the stream)
    let u = [nrm[1] * foot[2] - nrm[2] * foot[1], nrm[2] * foot[0] - nrm[0] * foot[2], -(nrm[0] * foot[1] - nrm[1] * foot[0])];
    const ul = Math.sqrt(Math.max(1e-12, md(u, u)));
    u = u.map((x) => x / ul);
    if (md(u, T) < 0) u = u.map((x) => -x);
    const places = [];
    for (const d of DOWN) {
      const mid = [0, 1, 2].map((c) => foot[c] * Math.cosh(d) + u[c] * Math.sinh(d));
      places.push(mid, [0, 1, 2].map((c) => mid[c] * Math.cosh(ASIDE) - nrm[c] * Math.sinh(ASIDE)), [0, 1, 2].map((c) => mid[c] * Math.cosh(ASIDE) + nrm[c] * Math.sinh(ASIDE)));
    }
    // (of the copies of this jet in sight, the five nearest the middle of the picture in each of the three inks)
    const seen = new Set(), found = [];
    for (const c of copiesOfF) {
      const zs = places.map((x) => toDisc(apply(back, apply(c.g, x)))), key = `${zs[0][0].toFixed(3)},${zs[0][1].toFixed(3)}`;
      if (seen.has(key) || zs.some((z) => Math.hypot(z[0], z[1]) > 0.72)) continue;
      seen.add(key);
      found.push({ zs, ink: c.perm[j.cslot], r: Math.hypot(zs[0][0], zs[0][1]) });
    }
    found.sort((a, b) => a.r - b.r);
    for (const ink of [0, 1, 2]) for (const f of found.filter((x) => x.ink === ink).slice(0, 5)) {
      want.push({ order: j.order, ink: f.ink });
      for (const z of f.zs) pts.push(toScreen(z));
    }
  }
  const got = await read(P, pts);
  let clear = 0, right = 0, whole = 0, pairs = 0;
  const inksOf = { 2: new Set(), 3: new Set(), 8: new Set() }, wrong = [];
  want.forEach((w, i) => {
    const at = (d, which) => lead(got[3 * (DOWN.length * i + d) + which]);
    const d0 = DOWN.findIndex((_, d) => at(d, 0).strong), d2 = DOWN.findIndex((_, d) => at(d, 1).strong && at(d, 2).strong);
    if (d0 >= 0) { const a = at(d0, 0); clear++; if (a.k === w.ink) { right++; inksOf[w.order].add(a.k); } else wrong.push(`${w.order}-corner: ${SYM_INKS[a.k].name} for ${SYM_INKS[w.ink].name}`); }
    if (d2 >= 0) { pairs++; if (at(d2, 1).k === at(d2, 2).k) whole++; }
  });
  // (how many are bright at the moment of the reading is the jets' own affair, each flashing in its own time: 32 to
  // 45 of 45 over a dozen runs. More than half is asked; what is said of the lit ones is asked of every one.)
  ok(want.length >= 30 && clear >= 0.55 * want.length, 'the jets are lit where their copies stand', `(${clear} of ${want.length} copies clearly in an ink, on the line their plume runs along)`);
  ok(clear > 0 && right === clear, 'every copy of a jet is in the ink the word that carries it there gives: the walls\' permutations, one after another', `(${right} of ${clear}${wrong.length ? '; ' + wrong.slice(0, 4).join('; ') : ''})`);
  ok(pairs >= 0.4 * want.length && whole === pairs, 'and to either side of the mirror it runs beside the plume is in one ink: no jet is in two colours', `(${whole} of ${pairs} plumes read on both sides)`);
  const told = { 2: new Set(), 3: new Set(), 8: new Set() };
  for (const w of want) told[w.order].add(w.ink);
  ok([2, 3, 8].every((o) => told[o].size === 3) && [2, 3, 8].every((o) => inksOf[o].size >= 2) && inksOf[2].size === 3 && inksOf[3].size === 3, 'the copies of each jet are in all three inks, as the words say and as the picture shows: the colouring is transitive', `(inks seen of the copies of the 2-, 3- and 8-corner's jets: ${[2, 3, 8].map((o) => inksOf[o].size).join(', ')}; an octagon's own eight are in two, and the third is in the octagons next to it, where the jets are a pixel or two wide in this picture)`);
  // A stroke of the pencil: it takes the ink under it, shows that ink where it is drawn, whichever triangle that
  // is, and its image across a mirror that swaps the ink shows the swapped one.
  {
    const fr = await frame(P), cols = await read(P, fr.got.map((g) => [g[0], g[1]]));
    // (a start well inside a triangle that the home triangle's permutation does not colour, on a pixel clearly in an ink)
    let start = null;
    fr.got.forEach((g, i) => {
      if (start) return;
      const r = Math.hypot(g[2], g[3]), l = lead(cols[i]);
      if (r < 0.2 || r > 0.5 || !l.strong || Math.max(...cols[i]) < 120) return;
      const mid = fr.got.find((h) => Math.abs(h[0] - (g[0] + 5)) < 1 && Math.abs(h[1] - (g[1] + 5)) < 1);
      if (!mid) return;
      const f0 = permAt([g[2], g[3]]), f1 = permAt([mid[2], mid[3]]), far = Math.min(...dom.walls.map((w) => { const q = f1.q; return (q[2] * w.w[2] - q[0] * w.w[0] - q[1] * w.w[1] - q[2]) / Math.sqrt(2 * (w.w[2] - 1)); }));
      if (f0.colorPerm.join('') === '012' || f0.colorPerm.join('') !== f1.colorPerm.join('') || far < 0.035) return;
      start = { x: g[0], y: g[1], mid, f: f1 };
    });
    ok(!!start, 'for the pencil: a place to draw, in a triangle that shows the inks permuted', start ? `(permutation ${start.f.colorPerm.join('')})` : '');
    if (start) {
      const box = await P.evaluate(() => { const r = document.getElementById('stage2').getBoundingClientRect(); return { x: r.left, y: r.top }; });
      const before = await P.evaluate(() => { window.orbiflow.setFluidMode('draw'); return window.orbiflow.painted().strokes; });
      await P.mouse.move(box.x + start.x, box.y + start.y); await P.mouse.down();
      for (let i = 1; i <= 10; i++) { await P.mouse.move(box.x + start.x + i, box.y + start.y + i); await waitFrames(P, 1); }
      await P.mouse.up(); await waitFrames(P, 3);
      const told = await P.evaluate(() => ({ ...window.orbiflow.painted(), mode: window.orbiflow.state().fluidMode }));
      const last = told.last ? told.last.map((x) => 255 * x) : [0, 0, 0], inkOfIt = lead(last);
      // its image across each wall of its triangle: the copy of the triangle it lies in, and that copy's neighbours
      const here = copiesOfF.find((c) => { const z = toDisc(apply(back, apply(c.g, start.f.q))); return Math.hypot(z[0] - start.mid[2], z[1] - start.mid[3]) < 0.01; });
      const images = here ? dom.walls.map((w, i) => ({ z: toDisc(apply(back, apply(mul(here.g, w.g), start.f.q))), ink: swapPerm(here.perm, swaps[i])[invPerm(here.perm)[inkOfIt.k]], swap: swaps[i] })).filter((im) => Math.hypot(im.z[0], im.z[1]) < 0.75) : [];
      // (a stroke is white-hot along its middle while it is fresh: the most coloured pixel within two of the place is read)
      const seenNow = await read(P, [[start.mid[0], start.mid[1]], ...images.map((im) => toScreen(im.z))], true), at = leadRay(seenNow[0]);
      ok(told.mode === 'draw' && told.strokes > before && inkOfIt.strong, 'the pencil draws, in an ink', `(${told.strokes - before} stroke, ${told.splats} splats; its colour ${last.map((x) => Math.round(x)).join(' ')}, ${SYM_INKS[inkOfIt.k].name})`);
      ok(at.strong && at.k === inkOfIt.k, 'the stroke shows the ink it was drawn in, in a triangle that permutes the inks', `(${SYM_INKS[at.k].name} on the picture for ${SYM_INKS[inkOfIt.k].name}; the pixel ${seenNow[0].map((x) => Math.round(x)).join(' ')})`);
      const moved = images.filter((im) => im.ink !== inkOfIt.k), readOf = (im) => leadRay(seenNow[1 + images.indexOf(im)]);
      ok(!!here && images.length >= 2 && images.every((im) => readOf(im).strong && readOf(im).k === im.ink) && moved.length >= 1, 'and its images across the mirrors of its triangle show what those mirrors make of that ink', `(${images.map((im) => `swap ${im.swap}: ${SYM_INKS[readOf(im).k].name}${readOf(im).strong ? '' : '?'} for ${SYM_INKS[im.ink].name}`).join('; ')})`);
      await P.evaluate(() => window.orbiflow.setFluidMode('pan'));
    }
  }
  await xc.close();

  // ---- the chainmail: collars in the three inks, whole across the octagon's edges, at every zoom
  ({ ctx: xc, page: P } = await open({ viewport: { width: 900, height: 760 }, colorScheme: 'dark' }, 'k=*238c&print=chain', true, true));
  await P.waitForFunction(() => window.orbiflow.state().print === 'chain', null, { timeout: 20000 });
  await P.waitForTimeout(900);
  const C = await agreement(P);
  ok(C.inks === 3 && C.places > 20 && C.agree > 0.9, 'the chainmail: its collars are in the three inks, permuted triangle by triangle as the inks of the Jets are', `(${(100 * C.agree).toFixed(1)}% over ${C.places} places; ${C.strong} pixels clearly in an ink)`);
  // the octagon in the middle has its tint, far in as well as out (zoomed in, another painter used to take over, one that knows nothing of the colouring), and one tint in all its sixteen triangles. By day it is the ground's. By night the
  // ground is black since his note of Fri 18 Dec 2026, 14:58 ("my Voronoi disk has a tinted background; it should be completely black"), and the mirrors' lines have it
  const tint = async () => {
    const got = [];
    for (const theme of ['light', 'dark']) {
      await P.evaluate((t) => window.orbiflow.setTheme(t), theme); await rest(P);
      got.push(await P.evaluate(() => {
        const s = window.orbiflow.shot(), d = s.data, H = Math.floor(d.length / 4 / s.w), seen = [], times = new Map();
        for (let y = Math.floor(H / 2 - 40); y < H / 2 + 40; y++) for (let x = Math.floor(s.w / 2 - 40); x < s.w / 2 + 40; x++) {
          const r = Math.hypot(x + 0.5 - s.w / 2, y + 0.5 - H / 2);
          if (r > 40 || r < 10) continue;                                    // (inside the band round the middle, and off the mark in it)
          const c = [0, 1, 2].map((k) => d[4 * (y * s.w + x) + k]);
          seen.push(c); times.set(c.join(), (times.get(c.join()) || 0) + 1);
        }
        const ground = [...times].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number), off = (c) => Math.max(...c.map((v, k) => Math.abs(v - ground[k])));
        const bare = seen.filter((c) => off(c) < 12), lines = seen.filter((c) => off(c) > 40);
        return { ground, one: bare.filter((c) => off(c) < 2).length / bare.length, line: [0, 1, 2].map((k) => Math.round(lines.reduce((t, c) => t + c[k], 0) / lines.length)) };
      }));
    }
    return { day: got[0], night: got[1] };
  };
  const warm = ([r, g]) => r > g + 4, tinted = ({ day, night }) => warm(day.ground) && day.one > 0.7 && night.ground.every((v) => v === 0) && warm(night.line);
  const of = ({ day, night }) => `by day a ground of ${day.ground.join(' ')}, ${(100 * day.one).toFixed(0)} % of it that one; by night of ${night.ground.join(' ')}, the lines ${night.line.join(' ')}`;
  const t1 = await tint();
  await xc.close();
  // (a page that opens far in, and stands still there: it is then that the other painter used to paint, once the
  // folding painter's picture of the ground was stretched: from about 9 times in on this screen, 4 on a denser one)
  ({ ctx: xc, page: P } = await open({ viewport: { width: 900, height: 760 }, colorScheme: 'dark' }, 'k=*238c&print=chain&z=24', true, true));
  await P.waitForFunction(() => window.orbiflow.state().print === 'chain' && !window.orbiflow.state().moving, null, { timeout: 20000 });
  await P.waitForTimeout(1500);
  const t24 = await tint();
  ok(tinted(t1) && tinted(t24), 'the octagon in the middle has its tint on a page that opens 24 times in, as it has at 1: the colouring does not go out with the zoom', `(at 1: ${of(t1)}; at 24: ${of(t24)})`);
  await xc.close();

  // ---- and ∗238 without the letter is as it was: the page's own inks, no permutation
  ({ ctx: xc, page: P } = await open({ viewport: { width: 900, height: 760 }, colorScheme: 'dark' }, 'k=*238&print=jets', true, true));
  await P.waitForFunction(() => window.orbiflow.fluid().ready && !!window.orbiflow.jets() && window.orbiflow.jets().jets.length === 3, null, { timeout: 20000 });
  const plain = await P.evaluate(() => window.orbiflow.jets());
  ok(plain.jets.every((j) => j.slot === undefined && j.hue === undefined) && plain.jets.map((j) => j.ink).join('') === '012', '∗238 without the c has its jets in the page\'s own three inks, and no slots', `(${plain.jets.map((j) => j.ink).join(' ')})`);
  // (and on a page that is open: the letter typed after the signature, and taken away again)
  const sig0 = await P.evaluate(() => window.orbiflow.state().sig);
  await P.fill('#custom-in', '*238c').catch(() => null);
  const turned = await P.waitForFunction(() => { const j = window.orbiflow.jets(); return /c$/.test(window.orbiflow.state().sig) && !!j && j.jets.length === 3 && j.jets.every((x) => x.slot !== undefined); }, null, { timeout: 10000 }).then(() => true).catch(() => false);
  // (until its own flow is on: the old one stands while the program for its colours is made, and it had the steps below, so that three runs in four found the new one's first ink, on main too, until Tue 29 Dec 2026)
  if (turned) await pictured(P);
  await P.evaluate(() => window.orbiflow.jetsTune({ jets: { darkPlume: 0, hot: 0 } }));
  for (let i = 0; i < 9; i++) { await P.evaluate(() => window.orbiflow.jetsStep(100)); await P.waitForTimeout(30); }
  const T = turned ? await agreement(P) : { agree: 0, places: 0, inks: 0 };
  ok(turned && T.inks === 3 && T.places > 60 && T.agree > 0.9, 'typed on the open page, ∗238c takes its slots and its picture has the colour symmetry: the fluid\'s walls are told anew', `(${(100 * T.agree).toFixed(1)}% over ${T.places} places)`);
  await P.fill('#custom-in', '*238').catch(() => null);
  const backAgain = await P.waitForFunction((s) => { const j = window.orbiflow.jets(); return window.orbiflow.state().sig === s && !!j && j.jets.length === 3 && j.jets.every((x) => x.slot === undefined); }, sig0, { timeout: 10000 }).then(() => true).catch(() => false);
  ok(backAgain, 'and with the letter taken away the jets have the page\'s inks again', `(${sig0})`);
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
  await xc.close();
}, 14);
