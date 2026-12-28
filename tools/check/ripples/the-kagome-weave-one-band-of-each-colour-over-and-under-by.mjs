import { section, errors, ok, open, rest, inked } from '../harness.mjs';

// ---- the Kagome weave
// (By itself once the pool is done, as the weave's own section: it sweeps a Twist, and reads the picture at every
// crossing on seven surfaces.)
section('the Kagome weave: one band of each colour, over and under by the colour ring', async () => {
  const { ctx: lc, page: L } = await open({ viewport: { width: 1280, height: 900 } }, 'k=2345', true);
  // the Kagome weave (his ask, Thu 3 Dec 2026: "Implement the weave suggestions for the fenchel Nielsen visualizer ...
  // patterns where I don't have colors of the strands of the same color intersecting at one place. And I like this
  // Kagome-style layering where things go over and under"): one band of each colour, over and under by the colour ring
  {
    const BLUE = '#0072B2', ORANGE = '#D55E00', PURPLE = '#882E72';
    const go = async (h) => { await L.evaluate((h) => { location.hash = h; }, h); await L.waitForTimeout(500); await rest(L); return L.evaluate(() => ({ k: window.orbiflow.kagome(), pile: window.orbiflow.kagomePile() })); };
    const drawnOf = (k) => (k || []).map((p) => ({ color: p.color, n: p.classes.filter((c) => c.drawn > 0).length })).filter((p) => p.n);
    let r = await go('k=3333&p=01a.a23&c=2.63392_0_1&print=kagome');
    let d = drawnOf(r.k);
    const twins = r.k ? r.k.find((p) => p.color === ORANGE).classes.filter((c, i, a) => Math.abs(c.len - a[0].len) < 1e-6) : [];
    ok(d.length === 3 && d.every((p) => p.n === 1) && [BLUE, ORANGE, PURPLE].every((c) => d.some((p) => p.color === c)) && twins.length === 2 && (await inked(L, 'c2')) > 6, 'Kagome on 3333: three bands, one of each colour; of the two orange classes equally long at Twist 0 one is drawn', `(${d.map((p) => p.color + ' x' + p.n).join(', ')}; ${twins.length} orange twins)`);
    ok(r.pile && r.pile.map((g) => g.color).join() === [PURPLE, ORANGE, BLUE].join() && r.pile[0].over.join() === BLUE && !r.pile[1].over.length && !r.pile[2].over.length, 'painted purple, orange, blue, and purple again over blue: blue over orange over purple over blue', r.pile ? `(${r.pile.map((g) => g.color + (g.over.length ? '>' + g.over.join('+') : '')).join(' ')})` : '');
    // the middle of the picture, where purple crosses blue: purple is on top
    const mid = await L.evaluate(() => { const sh = window.orbiflow.shot(), w = sh.w, h = sh.data.length / 4 / w, i = 4 * (Math.round(h / 2) * w + Math.round(w / 2)); return [sh.data[i], sh.data[i + 1], sh.data[i + 2]]; });
    ok(Math.abs(mid[0] - 0x88) + Math.abs(mid[1] - 0x2e) + Math.abs(mid[2] - 0x72) < 40, 'where purple crosses blue in the middle of 3333, purple lies over blue', `(the middle pixel is rgb(${mid.join(', ')}))`);
    // under the Twist through the tie: never two bands of one colour at once, and every step moves the picture a little
    const tsweep = await L.evaluate(([n]) => {
      const el = document.querySelectorAll('.card')[0].querySelectorAll('input[type=range]')[1], out = [];
      const far = (a, b) => { let c = 0; for (let j = 0; j < a.length; j += 4) if (Math.abs(a[j] - b[j]) + Math.abs(a[j + 1] - b[j + 1]) + Math.abs(a[j + 2] - b[j + 2]) > 40) c++; return c / (a.length / 4); };
      const put = (v) => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); return window.orbiflow.shot().data; };
      let prev = put(-0.5).slice(), twice = 0, where = '';
      for (let i = 1; i <= n; i++) {
        const v = -0.5 + i / n, dd = put(v);
        out.push(far(prev, dd)); prev = dd.slice();
        for (const p of window.orbiflow.kagome() || []) if (p.classes.filter((c) => c.drawn > 0 && c.fade >= 0.15).length > 1) { twice++; where = where || `${p.color} at Twist ${v.toFixed(3)}`; }
      }
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return { out, twice, where };
    }, [125]);
    const spike = (() => { let s = 0; for (let i = 1; i + 1 < tsweep.out.length; i++) s = Math.max(s, tsweep.out[i] / (Math.max(tsweep.out[i - 1], tsweep.out[i + 1]) + 0.002)); return s; })();
    ok(!tsweep.twice && spike < 2.5, 'Kagome on 3333 under its Twist from one end to the other in 125 steps: no two bands of one colour at any step, and no step changes the picture far more than the steps beside it', `(${tsweep.twice ? tsweep.twice + ' steps with two, first ' + tsweep.where + '; ' : ''}the sharpest step is ${spike.toFixed(2)} times its neighbours)`);
    // the flat 2222: three colours, one band of each; three features (23∞): no simple closed geodesic, no band
    r = await go('k=2222&print=kagome');
    d = drawnOf(r.k);
    ok(d.length === 3 && d.every((p) => p.n === 1) && (await inked(L, 'c2')) > 6, 'Kagome on the flat 2222: three bands, one of each colour', `(${d.map((p) => p.color + ' x' + p.n).join(', ')})`);
    r = await go('k=23i&print=kagome');
    ok(r.k && r.k.length === 0 && r.pile && r.pile.length === 0 && !errors.length, 'Kagome on 23∞, which has no simple closed geodesic: no band is drawn, and no error', `(${r.k ? r.k.length : 'none'} colours)`);
    // every crossing in sight (the disc, the plane): the colour that should lie on top does, read from the picture at
    // the middle of the crossing (the groups' over lists, weaving.js overOf). Crossings within a third band's halo
    // are left out: there that band, or its gap, is what shows. (Until 4 Dec three crossings of 44444 came out wrong
    // as it opens, where three colours that stand in a ring cross close together: the cells then ran on to 1.3 times
    // the halo of the band under them, over the middle of the crossing beside. Now they end a pixel beyond it.)
    const tops = async (h) => {
      await L.evaluate(() => { const d = window.orbiflow.disc; if (!d.__orig) { d.__orig = d.draw; d.draw = function (o) { window.__lastDraw = o; return d.__orig.apply(this, arguments); }; } });
      await go(h);
      return L.evaluate(() => {
        const d = window.orbiflow.disc, o = window.__lastDraw;
        if (!o || !o.weave) return { err: 'no draw' };
        const cv = document.getElementById('c2'), gl = document.querySelector('#stage2 canvas.chain-gl');
        const tmp = document.createElement('canvas'); tmp.width = cv.width; tmp.height = cv.height;
        const tx = tmp.getContext('2d');
        if (gl && gl.width && gl.height && getComputedStyle(gl).visibility !== 'hidden') {
          if (d.redrawGL) d.redrawGL();
          tx.drawImage(gl, 0, 0, tmp.width, tmp.height);
        }
        tx.drawImage(cv, 0, 0);
        const img = tx.getImageData(0, 0, tmp.width, tmp.height), rect = cv.getBoundingClientRect(), dpr = cv.width / rect.width;
        const hyp = o.kind === 'H';
        const zOf = (x, y) => { const q = d.toPoint(x, y); if (!q) return null; const p = q.p; return hyp ? [p[0] / (1 + p[2]), p[1] / (1 + p[2])] : [p[0], p[1]]; };
        const mx = rect.width / 2, my = rect.height / 2, z0 = zOf(mx, my), zx = zOf(mx + 40, my), zy = zOf(mx, my + 40);
        const ax = (zx[0] - z0[0]) / 40, ay = (zy[1] - z0[1]) / 40, cxx = mx - z0[0] / ax, cyy = my - z0[1] / ay, Rs = Math.abs(1 / ax);
        const G = o.weave.filter((g) => !g.on), over = (i, j) => (i < j ? G[i].over.includes(j) : !G[j].over.includes(i));
        const md = (u, v) => u[0] * v[0] + u[1] * v[1] - u[2] * v[2], mc = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], -(a[0] * b[1] - a[1] * b[0])];
        const L2 = [];
        G.forEach((g, gi) => g.lines.forEach((l) => { if (l.half > 0) L2.push({ gi, half: l.half, n: l.n ? l.n.map((x) => x / Math.sqrt(md(l.n, l.n))) : null, p: l.p, t: l.t }); }));
        const meet = (a, b) => {
          if (hyp) { const c = mc(a.n, b.n), cc = -md(c, c); if (!(cc > 0)) return null; const k = (c[2] < 0 ? -1 : 1) / Math.sqrt(cc); return [c[0] * k, c[1] * k, c[2] * k]; }
          const det = a.t[0] * b.t[1] - a.t[1] * b.t[0]; if (Math.abs(det) < 1e-9) return null;
          const dx = b.p[0] - a.p[0], dy = b.p[1] - a.p[1], t = (dx * b.t[1] - dy * b.t[0]) / det; return [a.p[0] + t * a.t[0], a.p[1] + t * a.t[1], 1];
        };
        const dist = (X, l) => (hyp ? Math.asinh(Math.abs(md(X, l.n))) : Math.abs(-l.t[1] * (X[0] - l.p[0]) + l.t[0] * (X[1] - l.p[1])));
        const rgb = G.map((g) => [1, 3, 5].map((t) => parseInt(g.color.slice(t, t + 2), 16)));
        const marks = ((o.scene && o.scene.cones) || []).map((c) => { const p = c.p, z = hyp ? [p[0] / (1 + p[2]), p[1] / (1 + p[2])] : [p[0], p[1]]; return [cxx + z[0] / ax, cyy + z[1] / ay]; });
        let right = 0, wrong = 0, where = '';
        for (let u = 0; u < L2.length; u++) for (let v = u + 1; v < L2.length; v++) {
          const a = L2[u], b = L2[v];
          if (a.gi === b.gi) continue;
          const X = meet(a, b);
          if (!X) continue;
          const z = hyp ? [X[0] / (1 + X[2]), X[1] / (1 + X[2])] : [X[0], X[1]], sx = cxx + z[0] / ax, sy = cyy + z[1] / ay, per = hyp ? Rs / (1 + X[2]) : Rs;
          if (Math.min(a.half, b.half) * per < 3 || sx < 4 || sy < 4 || sx > rect.width - 4 || sy > rect.height - 4) continue;
          if (marks.some((m) => Math.hypot(m[0] - sx, m[1] - sy) < 10)) continue;
          if (L2.some((c, w) => w !== u && w !== v && dist(X, c) < 1.84 * c.half + 2 / per)) continue;
          const i4 = 4 * (Math.round(sy * dpr) * cv.width + Math.round(sx * dpr)), c = [img.data[i4], img.data[i4 + 1], img.data[i4 + 2]];
          const da = Math.hypot(c[0] - rgb[a.gi][0], c[1] - rgb[a.gi][1], c[2] - rgb[a.gi][2]), db = Math.hypot(c[0] - rgb[b.gi][0], c[1] - rgb[b.gi][1], c[2] - rgb[b.gi][2]);
          const want = over(a.gi, b.gi) ? a.gi : b.gi, got = Math.min(da, db) > 60 ? -1 : da < db ? a.gi : b.gi;
          if (got === want) right++; else { wrong++; where = where || `${got < 0 ? 'neither' : G[got].color} at (${sx.toFixed(0)}, ${sy.toFixed(0)}), want ${G[want].color}`; }
        }
        return { right, wrong, where };
      });
    };
    let tbad = '', tsum = '';
    for (const [h, most] of [['k=3333&print=kagome', 0], ['k=2345&print=kagome', 0], ['k=33333&print=kagome', 0], ['k=44444&print=kagome', 0], ['k=234567&print=kagome', 0], ['k=222222&print=kagome', 0], ['k=2222&print=kagome', 0]]) {
      const t = await tops(h);
      if (t.err || t.wrong > most || t.right < 12) tbad += ` ${h}: ${t.err || `${t.wrong} wrong of ${t.right + t.wrong}${t.where ? ', first ' + t.where : ''}`};`;
      tsum += ` ${h.split('&')[0].slice(2)} ${t.right}/${t.right + t.wrong}`;
    }
    await L.evaluate(() => { const d = window.orbiflow.disc; if (d.__orig) { d.draw = d.__orig; delete d.__orig; } });
    ok(!tbad, 'Kagome: at every crossing in sight the colour that should lie on top does, on 3333, 2345, 33333, 44444, 234567, 222222 and the flat 2222', tbad || `(right:${tsum})`);
    // the whole picture, on a lattice of points six pixels apart: of the bands whose body, dark edge or gap covers a
    // point, the one whose colour lies over all the others' shows there (its colour, its edge's, or the ground of its
    // gap). This takes in the places where a third band passes through a crossing, which the crossings above leave out.
    // Left out: points within a pixel and a half of the edge of a band, an edge or a gap; points near a cone point's
    // mark; points of a colour none of the bands' (a mark, a name); and points whose colours, all that come within 1.3
    // times a gap's width, stand in a ring, where no order is right.
    // (the ground and a band's edge as the page has them now. It opens dark since Fri 11 Dec 2026, 14:46 ("Make this in dark mode by default", Mon 7 Dec, 21:16), on black since his note of Fri 18 Dec. Until Sun 27 Dec these three
    // readers took the light page's: the first passed over all the ground as no colour it knew, the second found no bare ground anywhere, and to the third the whole ground was wrong)
    const looks = (pg) => pg.evaluate(() => (document.documentElement.dataset.theme === 'light' ? ['#f3faf8', '#1d1d24'] : ['#000000', '#0c1211']));
    const lattice = async (h) => {
      await L.evaluate(() => { const d = window.orbiflow.disc; if (!d.__orig) { d.__orig = d.draw; d.draw = function (o) { window.__lastDraw = o; return d.__orig.apply(this, arguments); }; } });
      await go(h);
      return L.evaluate((LOOK) => {
        const d = window.orbiflow.disc, o = window.__lastDraw, STEP = 6, M = 1.5;
        if (!o || !o.weave) return { err: 'no draw' };
        const cv = document.getElementById('c2'), gl = document.querySelector('#stage2 canvas.chain-gl');
        const tmp = document.createElement('canvas'); tmp.width = cv.width; tmp.height = cv.height;
        const tx = tmp.getContext('2d');
        if (gl && gl.width && gl.height && getComputedStyle(gl).visibility !== 'hidden') {
          if (d.redrawGL) d.redrawGL();
          tx.drawImage(gl, 0, 0, tmp.width, tmp.height);
        }
        tx.drawImage(cv, 0, 0);
        const img = tx.getImageData(0, 0, tmp.width, tmp.height), rect = cv.getBoundingClientRect(), dpr = cv.width / rect.width;
        const hyp = o.kind === 'H';
        const zOf = (x, y) => { const q = d.toPoint(x, y); if (!q) return null; const p = q.p; return hyp ? [p[0] / (1 + p[2]), p[1] / (1 + p[2])] : [p[0], p[1]]; };
        const mx = rect.width / 2, my = rect.height / 2, z0 = zOf(mx, my), zx = zOf(mx + 40, my), zy = zOf(mx, my + 40);
        if (!z0 || !zx || !zy) return { err: 'no chart' };
        const ax = (zx[0] - z0[0]) / 40, ay = (zy[1] - z0[1]) / 40, cxx = mx - z0[0] / ax, cyy = my - z0[1] / ay, Rs = Math.abs(1 / ax);
        const G = o.weave.filter((g) => !g.on), over = (i, j) => (i < j ? G[i].over.includes(j) : !G[j].over.includes(i));
        const hex = (s) => [1, 3, 5].map((t) => parseInt(s.slice(t, t + 2), 16)), mix = (a, b, t) => a.map((x, k) => Math.round(x * (1 - t) + b[k] * t));
        const [GROUND, EDGE] = LOOK.map(hex), GAP = o.gap || 0.5, md = (u, v) => u[0] * v[0] + u[1] * v[1] - u[2] * v[2];
        const B = [];
        G.forEach((g, gi) => g.lines.forEach((l) => {
          if (!(l.half > 0)) return;
          const n = l.n ? l.n.map((x) => x / Math.sqrt(md(l.n, l.n))) : null;
          if (hyp && 2 * l.half * Rs < 0.6 * (1 + Math.sqrt(1 + n[2] * n[2]))) return;
          B.push({ gi, half: l.half, n, p: l.p, t: l.t });
        }));
        const dist = (X, l) => (hyp ? Math.asinh(Math.abs(md(X, l.n))) : Math.abs(-l.t[1] * (X[0] - l.p[0]) + l.t[0] * (X[1] - l.p[1])));
        const marks = ((o.scene && o.scene.cones) || []).map((c) => { const p = c.p, z = hyp ? [p[0] / (1 + p[2]), p[1] / (1 + p[2])] : [p[0], p[1]]; return [cxx + z[0] / ax, cyy + z[1] / ay]; });
        const cols = G.map((g) => hex(g.color)), rims = cols.map((c) => mix(c, EDGE, 0.62)), dc = (u, v) => Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]);
        const pal = [{ what: 'the ground', c: GROUND }];
        G.forEach((g, p) => { pal.push({ what: g.color, c: cols[p] }); pal.push({ what: g.color + "'s edge", c: rims[p] }); });
        let right = 0, wrong = 0, ring = 0, where = '';
        for (let sy = STEP / 2; sy < rect.height; sy += STEP) for (let sx = STEP / 2; sx < rect.width; sx += STEP) {
          const z = [(sx - cxx) * ax, (sy - cyy) * ay], r2 = z[0] * z[0] + z[1] * z[1];
          if ((hyp && r2 > 0.985) || marks.some((m) => Math.hypot(m[0] - sx, m[1] - sy) < 14)) continue;
          const X = hyp ? [(2 * z[0]) / (1 - r2), (2 * z[1]) / (1 - r2), (1 + r2) / (1 - r2)] : [z[0], z[1], 1], per = hyp ? Rs / (1 + X[2]) : Rs;
          const zone = new Map(), reach = new Set();
          let near = false;
          for (const w of B) {
            const dpx = dist(X, w) * per, hh = w.half * per, rim = hh * 1.34 + (hyp ? 0 : 0.55), halo = rim + hh * GAP + (hyp ? 0 : 0.6);
            if (dpx < 1.3 * halo + M) reach.add(w.gi);
            let zn;
            if (dpx < hh - M) zn = 3; else if (dpx > hh + M && dpx < rim - M) zn = 2; else if (dpx > rim + M && dpx < halo - M) zn = 1; else if (dpx > halo + M) zn = 0; else { near = true; break; }
            if (zn) zone.set(w.gi, Math.max(zone.get(w.gi) || 0, zn));
          }
          if (near) continue;
          const rs = [...reach];
          let rg = false;
          for (let i = 0; i < rs.length && !rg; i++) for (let j = 0; j < rs.length && !rg; j++) for (let k = 0; k < rs.length && !rg; k++) {
            const p = rs[i], q = rs[j], s = rs[k];
            if (p !== q && q !== s && s !== p && over(p, q) && over(q, s) && over(s, p)) rg = true;
          }
          if (rg) { ring++; continue; }
          const gs = [...zone.keys()];
          let want = GROUND, wname = 'the ground';
          if (gs.length) {
            const top = gs.find((p) => gs.every((q) => q === p || over(p, q))), zt = zone.get(top);
            if (zt === 3) { want = cols[top]; wname = G[top].color; } else if (zt === 2) { want = rims[top]; wname = G[top].color + "'s edge"; } else wname = `the ground of ${G[top].color}'s gap`;
          }
          const i4 = 4 * (Math.round(sy * dpr) * cv.width + Math.round(sx * dpr)), c = [img.data[i4], img.data[i4 + 1], img.data[i4 + 2]];
          const best = pal.reduce((m, x) => (dc(c, x.c) < dc(c, m.c) ? x : m));
          if (dc(c, best.c) > 30) continue;
          if (dc(best.c, want) < 1 || dc(c, want) < 40) right++;
          else { wrong++; where = where || `(${sx.toFixed(0)}, ${sy.toFixed(0)}) shows ${best.what}, want ${wname}`; }
        }
        return { right, wrong, ring, where };
      }, await looks(L));
    };
    let lbad = '', lsum = '';
    for (const h of ['k=3333&print=kagome', 'k=2345&print=kagome', 'k=33333&print=kagome', 'k=44444&print=kagome', 'k=555555&print=kagome', 'k=234567&print=kagome', 'k=222222&print=kagome', 'k=2222&print=kagome']) {
      const t = await lattice(h);
      if (t.err || t.wrong || t.right < 1000) lbad += ` ${h}: ${t.err || `${t.wrong} of ${t.right + t.wrong} points wrong, first at ${t.where}`};`;
      lsum += ` ${h.split('&')[0].slice(2)} ${t.right}`;
    }
    await L.evaluate(() => { const d = window.orbiflow.disc; if (d.__orig) { d.draw = d.__orig; delete d.__orig; } });
    ok(!lbad, 'Kagome, the whole picture on a lattice six pixels apart: wherever no ring of colours meets, the colour that should lie on top does, on 3333, 2345, 33333, 44444, 555555, 234567, 222222 and the flat 2222', lbad || `(points right:${lsum})`);
    // a funnel's cuff is a band of the weave (its own colour) and no band crosses it: beyond it, between the band's
    // dark edge and where its gap would end, the funnel's tint shows, not a pale strip of bare ground (the review of
    // 4 Dec found that strip on every funnel whose cuff's colour was not at the bottom of the pile)
    const cuffStrip = async (h) => {
      await L.evaluate(() => { const d = window.orbiflow.disc; if (!d.__orig) { d.__orig = d.draw; d.draw = function (o) { window.__lastDraw = o; return d.__orig.apply(this, arguments); }; } });
      await go(h);
      return L.evaluate((LOOK) => {
        const d = window.orbiflow.disc, o = window.__lastDraw, sc = window.orbiflow.scene(), STEP = 3, M = 1.5;
        if (!o || !o.weave || o.kind !== 'H') return { err: 'no draw' };
        const cv = document.getElementById('c2'), gl = document.querySelector('#stage2 canvas.chain-gl');
        const tmp = document.createElement('canvas'); tmp.width = cv.width; tmp.height = cv.height;
        const tx = tmp.getContext('2d');
        if (gl && gl.width && gl.height && getComputedStyle(gl).visibility !== 'hidden') {
          if (d.redrawGL) d.redrawGL();
          tx.drawImage(gl, 0, 0, tmp.width, tmp.height);
        }
        tx.drawImage(cv, 0, 0);
        const img = tx.getImageData(0, 0, tmp.width, tmp.height), rect = cv.getBoundingClientRect(), dpr = cv.width / rect.width;
        const zOf = (x, y) => { const q = d.toPoint(x, y); if (!q) return null; const p = q.p; return [p[0] / (1 + p[2]), p[1] / (1 + p[2])]; };
        const mx = rect.width / 2, my = rect.height / 2, z0 = zOf(mx, my), zx = zOf(mx + 40, my), zy = zOf(mx, my + 40);
        if (!z0 || !zx || !zy) return { err: 'no chart' };
        const ax = (zx[0] - z0[0]) / 40, ay = (zy[1] - z0[1]) / 40, cxx = mx - z0[0] / ax, cyy = my - z0[1] / ay, Rs = Math.abs(1 / ax);
        const md = (u, v) => u[0] * v[0] + u[1] * v[1] - u[2] * v[2], unit = (n) => n.map((x) => x / Math.sqrt(md(n, n)));
        const lines = [];
        for (const g of o.weave) for (const l of g.lines) if (l.half > 0 && l.n) lines.push({ half: l.half, n: unit(l.n) });
        const cuffs = [];
        for (const f of sc.funnels || []) { const n = unit(f.n), band = lines.find((w) => Math.abs(Math.abs(md(w.n, n)) - 1) < 1e-6); if (band) cuffs.push({ n, band }); }
        const [GROUND] = LOOK.map((h) => [1, 3, 5].map((t) => parseInt(h.slice(t, t + 2), 16)));
        let tint = 0, bare = 0, where = '';
        for (let sy = STEP / 2; sy < rect.height; sy += STEP) for (let sx = STEP / 2; sx < rect.width; sx += STEP) {
          const z = [(sx - cxx) * ax, (sy - cyy) * ay], r2 = z[0] * z[0] + z[1] * z[1];
          if (r2 > 0.985) continue;
          const X = [(2 * z[0]) / (1 - r2), (2 * z[1]) / (1 - r2), (1 + r2) / (1 - r2)], per = Rs / (1 + X[2]);
          for (const c of cuffs) {
            // (the funnel's side of its cuff: n points towards the pattern)
            const s = md(X, c.n);
            if (!(s < 0)) continue;
            const dpx = Math.asinh(-s) * per, hh = c.band.half * per, rim = 1.34 * hh, halo = rim + 0.5 * hh;
            if (!(dpx > rim + M && dpx < halo - M)) continue;
            if (lines.some((w) => w !== c.band && Math.asinh(Math.abs(md(X, w.n))) * per < 1.84 * w.half * per + M)) continue;
            const i4 = 4 * (Math.round(sy * dpr) * cv.width + Math.round(sx * dpr)), px = [img.data[i4], img.data[i4 + 1], img.data[i4 + 2]];
            if (Math.hypot(px[0] - GROUND[0], px[1] - GROUND[1], px[2] - GROUND[2]) < 6) { bare++; where = where || `(${sx.toFixed(0)}, ${sy.toFixed(0)})`; } else tint++;
          }
        }
        return { tint, bare, where };
      }, await looks(L));
    };
    let cbad = '', csum = '', ctot = 0;
    for (const h of ['k=of&print=kagome', 'k=fff&print=kagome', 'k=2ff&print=kagome', 'k=333f&print=kagome']) {
      const t = await cuffStrip(h);
      if (t.err || t.bare) cbad += ` ${h}: ${t.err || `${t.bare} of ${t.tint + t.bare} points bare ground, first at ${t.where}`};`;
      csum += ` ${h.split('&')[0].slice(2)} ${t.tint || 0}`; ctot += t.tint || 0;
    }
    await L.evaluate(() => { const d = window.orbiflow.disc; if (d.__orig) { d.draw = d.__orig; delete d.__orig; } });
    ok(!cbad && ctot >= 100, "Kagome beside a funnel's cuff, on of, fff, 2ff and 333f: the funnel's tint reaches the cuff's band, with no pale strip of bare ground between", cbad || `(points tinted:${csum})`);
    // every other pixel, in the half-plane: where two coats over one band cross at a small angle on it, the one under
    // showed across the other's edge and gap as a hairline (the second review of 4 Dec: 44 pixels of 222222 after a
    // cut and a Twist of 0.3, at 1100 by 800), which the lattice above leaves out, as it leaves out points a pixel and
    // a half from an edge. Here only points within three quarters of a pixel of an edge are left out, and those within
    // 30 px of a cone point (its name), and rings
    {
      const { ctx: fc, page: Fp } = await open({ viewport: { width: 1100, height: 800 } }, 'k=222222&print=kagome', true, true);
      await Fp.evaluate(() => { const d = window.orbiflow.disc; d.__orig = d.draw; d.draw = function (o) { window.__lastDraw = o; return d.__orig.apply(this, arguments); }; });
      await rest(Fp);
      await Fp.evaluate(async () => {
        const still = async () => { for (let t = 0; t < 80; t++) { if (!window.orbiflow.state().moving) break; await new Promise((r) => setTimeout(r, 150)); } await new Promise((r) => setTimeout(r, 400)); };
        window.orbiflow.setChart('uhp'); await new Promise((r) => setTimeout(r, 600)); await still();
        window.orbiflow.choose(null); window.orbiflow.choose({ f: 0 }); window.orbiflow.choose({ f: 1 }); await new Promise((r) => setTimeout(r, 200));
        window.orbiflow.cut(); await new Promise((r) => setTimeout(r, 500)); await still(); window.orbiflow.choose(null); await still();
        const card = [...document.querySelectorAll('.card')].find((c) => c.querySelectorAll('input[type=range]').length >= 2);
        if (card) { const el = card.querySelectorAll('input[type=range]')[1]; el.value = '0.3'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); await still(); }
      });
      await rest(Fp);
      const fine = await Fp.evaluate((LOOK) => {
        const d = window.orbiflow.disc, o = window.__lastDraw, STEP = 2, M = 0.75, CR = 30;
        if (!o || !o.weave || o.kind !== 'H' || !document.querySelector('.card input[type=range]')) return { err: 'not the half-plane after a cut' };
        const cv = document.getElementById('c2'), gl = document.querySelector('#stage2 canvas.chain-gl');
        const tmp = document.createElement('canvas'); tmp.width = cv.width; tmp.height = cv.height;
        const tx = tmp.getContext('2d');
        if (gl && gl.width && gl.height && getComputedStyle(gl).visibility !== 'hidden') {
          if (d.redrawGL) d.redrawGL();
          tx.drawImage(gl, 0, 0, tmp.width, tmp.height);
        }
        tx.drawImage(cv, 0, 0);
        const rect = cv.getBoundingClientRect(), dpr = cv.width / rect.width, im = tx.getImageData(0, 0, tmp.width, tmp.height).data;
        const G = o.weave.filter((g) => !g.on), over = (i, j) => (i < j ? G[i].over.includes(j) : !G[j].over.includes(i));
        const hex = (h) => [1, 3, 5].map((t) => parseInt(h.slice(t, t + 2), 16)), mix = (a, b, t) => a.map((x, k) => Math.round(x * (1 - t) + b[k] * t));
        const [GROUND, EDGE] = LOOK.map(hex), GAP = o.gap || 0.5, md = (u, v) => u[0] * v[0] + u[1] * v[1] - u[2] * v[2];
        const B = [];
        G.forEach((g, gi) => g.lines.forEach((l) => { if (l.half > 0) B.push({ gi, half: l.half, n: l.n.map((x) => x / Math.sqrt(md(l.n, l.n))) }); }));
        const cols = G.map((g) => hex(g.color)), rims = cols.map((c) => mix(c, EDGE, 0.62)), dc = (u, v) => Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]);
        const cones = ((o.scene && o.scene.cones) || []).map((c) => c.p);
        let right = 0, wrong = 0, where = '';
        for (let py = 2; py < cv.height - 2; py += STEP) for (let px = 2; px < cv.width - 2; px += STEP) {
          const sx = (px + 0.5) / dpr, sy = (py + 0.5) / dpr, q = d.toPoint(sx, sy), q2 = q && d.toPoint(sx + 1, sy);
          if (!q || !q2) continue;
          const X = q.p, per = 1 / Math.acosh(Math.max(1, -md(X, q2.p)));
          if (cones.some((c) => Math.acosh(Math.max(1, -md(X, c))) * per < CR)) continue;
          const zone = new Map(), reach = new Set();
          let near = false;
          for (const w of B) {
            const dpx = Math.asinh(Math.abs(md(X, w.n))) * per, h = w.half * per, rim = h * 1.34, halo = rim + h * GAP;
            if (dpx < 1.3 * halo + M) reach.add(w.gi);
            let zn;
            if (dpx < h - M) zn = 3; else if (dpx > h + M && dpx < rim - M) zn = 2; else if (dpx > rim + M && dpx < halo - M) zn = 1; else if (dpx > halo + M) zn = 0; else { near = true; break; }
            if (zn) zone.set(w.gi, Math.max(zone.get(w.gi) || 0, zn));
          }
          if (near) continue;
          const rs = [...reach];
          let rg = false;
          for (let i = 0; i < rs.length && !rg; i++) for (let j = 0; j < rs.length && !rg; j++) for (let k = 0; k < rs.length && !rg; k++) {
            const a = rs[i], b = rs[j], c = rs[k];
            if (a !== b && b !== c && c !== a && over(a, b) && over(b, c) && over(c, a)) rg = true;
          }
          if (rg) continue;
          const gs = [...zone.keys()];
          let want = GROUND, wname = 'the ground';
          if (gs.length) {
            const top = gs.find((p) => gs.every((qq) => qq === p || over(p, qq))), zt = zone.get(top);
            if (zt === 3) { want = cols[top]; wname = G[top].color; } else if (zt === 2) { want = rims[top]; wname = G[top].color + "'s edge"; } else wname = `the ground of ${G[top].color}'s gap`;
          }
          const i4 = 4 * (py * cv.width + px), c = [im[i4], im[i4 + 1], im[i4 + 2]];
          if (dc(c, want) < 40) right++; else { wrong++; where = where || `(${px}, ${py}) shows rgb(${c.join(', ')}), want ${wname}`; }
        }
        return { right, wrong, where };
      }, await looks(Fp));
      await fc.close();
      ok(!fine.err && !fine.wrong && fine.right > 20000, 'Kagome in the half-plane, 222222 after a cut and a Twist of 0.3: at every other pixel but those within three quarters of a pixel of an edge, the colour that should lie on top does (where two coats over one band crossed on it, one showed across the other as a hairline)', fine.err || (fine.wrong ? `${fine.wrong} of ${fine.right + fine.wrong} pixels wrong, first at ${fine.where}` : `(${fine.right} right)`));
    }
    // every chart
    let charts = '';
    for (const ch of ['uhp', 'klein', 'band']) { r = await go(`k=3333&print=kagome&chart=${ch}`); const dc = drawnOf(r.k); if (!(dc.length === 3 && (await inked(L, 'c2')) > 6)) charts += ` ${ch}: ${dc.length} colours`; }
    ok(!charts && !errors.length, 'Kagome in the half-plane, the Klein disc and the band: the same three bands, and no error', charts);
    // SCG-Kagome zero triple/halo overlaps on 33333, 2345, 22222, 222222
    {
      let triBad = '', triSum = '';
      for (const sig of ['33333', '2345', '22222', '222222']) {
        await L.evaluate(() => { const d = window.orbiflow.disc; if (!d.__orig) { d.__orig = d.draw; d.draw = function (o) { window.__lastDraw = o; return d.__orig.apply(this, arguments); }; } });
        await go(`k=${sig}&print=kagome`);
        const ov = await L.evaluate(() => {
          const o = window.__lastDraw, st = window.orbiflow.state();
          if (!o || !o.weave) return { err: 'no draw' };
          const G = o.weave.filter((g) => !g.on), md = (u, v) => u[0] * v[0] + u[1] * v[1] - u[2] * v[2], mc = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], -(a[0] * b[1] - a[1] * b[0])];
          const B = [];
          G.forEach((g, gi) => g.lines.forEach((l) => { if (l.half > 0 && l.n) { const n = l.n.map((x) => x / Math.sqrt(md(l.n, l.n))); if (Math.asinh(Math.abs(n[2])) < 2.8) B.push({ gi, half: l.half, n }); } }));
          let hits = 0;
          for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
            if (B[i].gi === B[j].gi) continue;
            const c = mc(B[i].n, B[j].n), cc = -md(c, c);
            if (!(cc > 0)) continue;
            const k = (c[2] < 0 ? -1 : 1) / Math.sqrt(cc), X = [c[0] * k, c[1] * k, c[2] * k];
            if (X[2] > Math.cosh(2.6)) continue;
            for (let w = 0; w < B.length; w++) {
              if (w === i || w === j || B[w].gi === B[i].gi || B[w].gi === B[j].gi) continue;
              if (Math.asinh(Math.abs(md(X, B[w].n))) < 1.84 * B[w].half) { hits++; break; }
            }
          }
          return { ok: st.kagomeOk, reason: st.kagomeReason, bands: G.length, hits };
        });
        if (ov.err || !ov.ok || ov.bands < 2 || ov.hits > 0) triBad += ` ${sig}: ${ov.err || `ok=${ov.ok} bands=${ov.bands} hits=${ov.hits}`};`;
        triSum += ` ${sig}:${ov.bands}b/${ov.hits}h`;
      }
      await L.evaluate(() => { const d = window.orbiflow.disc; if (d.__orig) { d.draw = d.__orig; delete d.__orig; } });
      ok(!triBad, 'SCG-Kagome: zero triple-band halo overlaps on 33333, 2345, 22222, and 222222', triBad || `(${triSum.trim()})`);
    }
  }
  await lc.close();
}, 14, { solo: true });
