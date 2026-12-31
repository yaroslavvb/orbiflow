import { section, ok, waitFrames, open as openPage, inkTo, rest } from '../harness.mjs';

// ---- his note of Sat 5 Dec 2026, 17:22: specks afloat in the Jets ("for the jets view, maybe there should be some
// shining pieces which are persistent. They're just, they're just affected by the turbulent flow, but they're like
// little solid specks which are floating in the liquid"). fluid-gl.js keeps SPECK_N places for them after the sparks'
// in the same row; fluid-loop.js asks for TUNE.specks to a unit of the area of the piece the ink is kept on. A speck
// is moved by the flow and by nothing else, stays the better part of a minute, and holds its place on the surface
// when a slider reshapes it, as the ink does.
section('his note of Sat 5 Dec 2026, 17:22: specks afloat in the Jets', async () => {
  // (the level of quality held: at the lowest there are no specks, and the page of a slow machine went down to it in the middle of this. On the lab machines and on a card at Google's nothing was counted under the sliders, and so nothing told, until Wed 30 Dec 2026)
  const open = async (...how) => { const it = await openPage(...how); await it.page.evaluate(() => window.orbiflow.perf.tier(0)); return it; };
  const upJ = (pg, sig) => pg.waitForFunction((sig) => { const s = window.orbiflow.state(), fl = window.orbiflow.fluid(); return (!sig || s.sig === sig) && s.print === 'jets' && fl.ready && fl.active && !s.moving && !!window.orbiflow.jets(); }, sig || '');
  const go = async (pg, hash) => { await pg.evaluate(([h]) => { location.hash = h; }, [hash]); await upJ(pg); };
  // (the Jets run on by so many steps, a breath between two runs of them: a long call holds the page)
  const run = (pg, n) => pg.evaluate(async (n) => { for (let ran = 0; ran < n;) { const k = window.orbiflow.jetsStep(Math.min(120, n - ran)); if (!k) break; ran += k; await new Promise((r) => setTimeout(r, 0)); } }, n);
  const facts = (pg) => pg.evaluate(() => {
    const fl = window.orbiflow.fluid(), sp = window.orbiflow.specks(), j = window.orbiflow.jets(), st = window.orbiflow.state();
    return { sig: st.sig, on: fl.specks.on, n: fl.specks.n, lit: fl.sparks.lit, alive: fl.sparks.alive, lost: fl.lost, places: sp.at.length, come: sp.at.filter((a) => a[2] > 0 && a[2] < 1e5).length, dead: sp.at.filter((a) => !(a[2] < 1e5)).length, look: sp.look, nozzle: j ? j.radius : 0, kind: sp.kind, per: window.orbiflow.jetsTune().jets.specks, zoom: st.zoom, dye: fl.dyeRes, finer: fl.hypZoomActive };
  });
  // one state of the fluid drawn twice, with the layer of the sparks and the specks and without it: where the two
  // pictures differ a speck is (the sparks are put out first). How many separate places are lighter, or darker.
  const pair = (pg) => pg.evaluate(() => {
    const a = window.orbiflow.shot();
    window.orbiflow.jetsTune({ sparks: { show: 0 } });
    const b = window.orbiflow.shot();
    window.orbiflow.jetsTune({ sparks: { show: 1 } });
    const A = a.data, B = b.data, W = a.w, H = Math.round(A.length / 4 / Math.max(1, W)), same = A.length === B.length && W === b.w && W > 0;
    const mark = new Int8Array(W * H);
    let lit = 0, deep = 0;
    for (let i = 0, p = 0; i < A.length && same; i += 4, p++) {
      const la = A[i] + A[i + 1] + A[i + 2], lb = B[i] + B[i + 1] + B[i + 2];
      if (la > lb + 90) { lit++; mark[p] = 1; } else if (la < lb - 90) { deep++; mark[p] = -1; }
    }
    // (the separate places, and the largest of them, in pixels of the picture)
    let dots = 0, largest = 0;
    const stack = [];
    for (let p0 = 0; p0 < mark.length && same; p0++) {
      if (!mark[p0]) continue;
      const kind = mark[p0];
      let size = 0;
      stack.push(p0); mark[p0] = 0;
      while (stack.length) {
        const p = stack.pop(), x = p % W, y = (p - x) / W;
        size++;
        if (x > 0 && mark[p - 1] === kind) { mark[p - 1] = 0; stack.push(p - 1); }
        if (x < W - 1 && mark[p + 1] === kind) { mark[p + 1] = 0; stack.push(p + 1); }
        if (y > 0 && mark[p - W] === kind) { mark[p - W] = 0; stack.push(p - W); }
        if (y < H - 1 && mark[p + W] === kind) { mark[p + W] = 0; stack.push(p + W); }
      }
      if (size >= 4) dots++;
      if (size > largest) largest = size;
    }
    const n = W * H;
    return { same, n, lit, deep, dots, largest, litPct: (100 * lit) / Math.max(1, n), deepPct: (100 * deep) / Math.max(1, n) };
  });
  const says = (p) => `${p.lit} px of ${p.n} lighter with them (${p.litPct.toFixed(3)} %), ${p.deep} darker (${p.deepPct.toFixed(3)} %), in ${p.dots} separate places, the largest of ${p.largest} px`;
  // (so many steps, a run at a time: how far each speck goes on the surface, how many are laid again, how the ages go)
  const track = (pg, runs, each) => pg.evaluate(async ([runs, each]) => {
    const k = window.orbiflow.specks().at.length, way = new Array(k).fill(0);
    let relaid = 0, most = 0, badAge = 0, counted = 0;
    for (let r = 0; r < runs; r++) {
      // (read anew before each run: between two of them the page goes on by itself)
      const was = window.orbiflow.specks();
      window.orbiflow.jetsStep(each);
      const now = window.orbiflow.specks(was);
      for (let j = 0; j < k && j < now.at.length; j++) {
        if (now.at[j][3] !== was.at[j][3] || now.at[j][2] < was.at[j][2]) { relaid++; continue; }
        if (!(was.at[j][2] > 0) || !now.off || now.off[j] === null) continue;
        counted++;
        if (Math.abs(now.at[j][2] - was.at[j][2] - each / 60) > 2e-3) badAge++;
        way[j] += now.off[j];
        if (now.off[j] > most) most = now.off[j];
      }
      await new Promise((res) => setTimeout(res, 0));
    }
    const sorted = way.slice().sort((a, b) => a - b);
    return { k, relaid, most, badAge, counted, moved: way.filter((w) => w > 0.002).length, median: sorted[k >> 1], least: sorted[0], greatest: sorted[k - 1] };
  }, [runs, each]);
  // (a slider taken over its whole way and back in moves of a part of it; after each move the page has two frames, then the Jets one step. The fluid stays on its piece meanwhile, and goes over to the one of the shape by then once the ink is
  // drawn out by a quarter (fluid-loop-slide.js): the specks lie still on the one, and go where the ink of their place goes on the other. How far each speck is from the place that it had before the move, by that map (fluid-feed.js, placesOnH); how many are
  // laid again; and how often the fluid went over.)
  const sweep = (pg, sel, part) => pg.evaluate(async ([sel, part]) => {
    const el = document.querySelectorAll('.card input[type=range]')[sel];
    const v0 = Number(el.value), lo = Number(el.min), hi = Number(el.max), st = part * (hi - lo), path = [];
    for (let v = v0 + st; v < hi; v += st) path.push(v);
    path.push(hi);
    for (let v = hi - st; v > lo; v -= st) path.push(v);
    path.push(lo);
    for (let v = lo + st; v < v0; v += st) path.push(v);
    path.push(v0);
    let was = window.orbiflow.specks(), slid = window.orbiflow.fluid().slid;
    const out = { moves: path.length, pieces: 0, lo, hi, k: was.at.length, relaid: 0, most: 0, mostAt: 0, mostJ: -1, sum: 0, counted: 0, slow: 0, places: true, over: 0 };
    for (const v of path) {
      const t0 = performance.now();
      el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      window.orbiflow.jetsStep(1);
      const now = window.orbiflow.specks(was);
      if (now.at.length !== out.k) out.places = false;
      for (let j = 0; j < out.k && j < now.at.length; j++) {
        if (now.at[j][3] !== was.at[j][3] || now.at[j][2] < was.at[j][2]) { out.relaid++; continue; }
        if (!(was.at[j][2] > 0) || !now.off || now.off[j] === null) continue;
        out.counted++; out.sum += now.off[j];
        if (now.off[j] > 0.02) out.over++;
        if (now.off[j] > out.most) { out.most = now.off[j]; out.mostAt = v; out.mostJ = j; out.mostUv = [was.at[j][0], was.at[j][1], now.at[j][0], now.at[j][1]]; }
      }
      was = now;
      await new Promise((r) => setTimeout(r, 0));
      const ms = performance.now() - t0;
      if (ms > out.slow) out.slow = ms;
    }
    el.dispatchEvent(new Event('change', { bubbles: true }));
    out.mean = out.sum / Math.max(1, out.counted);
    out.pieces = window.orbiflow.fluid().slid - slid;
    out.dye = window.orbiflow.fluid().dyeRes; out.quality = window.orbiflow.state().quality;
    return out;
  }, [sel, part]);
  // (the scissors on, the page has the card make what a slider is shown with. One that is pulled before that is there goes over by one stiff motion, and the specks and the ink with it: the first of a hundred moves did on a busy machine)
  const slidersMade = (pg) => pg.waitForFunction(() => !window.orbiflow.fluid().slidesAwaited, null, { timeout: 20000 });
  const still = async (pg) => { await pg.evaluate(() => window.orbiflow.jetsTune({ jets: { speed: 0 }, engine: { velFade: 0.9 } })); await run(pg, 240); };
  const flowing = async (pg) => { await pg.evaluate(() => window.orbiflow.jetsTune({ jets: { speed: 28 }, engine: { velFade: 0.992 } })); await run(pg, 240); };

  // --- at night, on 3333
  const night = { viewport: { width: 1100, height: 900 }, colorScheme: 'dark' };
  const { ctx: gc, page: G } = await open(night, 'k=3333&print=jets', true, true);
  await upJ(G);
  await run(G, 300);
  const f0 = await facts(G), want = (f0.per * 4 * Math.PI) / 3;
  ok(f0.on && f0.per === 5 && Math.abs(f0.n - want) < 0.01 && f0.places === 21 && f0.come === 21 && f0.dead === 0 && !f0.lost, '3333 in the Jets has specks: five to a unit of its area, which is 4π/3, so twenty-one places; five seconds on every one of them has come', `(${f0.per} to a unit, ${f0.n.toFixed(2)} asked, ${f0.places} places, ${f0.come} come)`);
  ok(Math.abs(f0.look.size - 0.2 * f0.nozzle) < 1e-6 && f0.look.size >= 0.006 && f0.look.size <= 0.0125 && f0.look.life === 40 && f0.look.rest >= 0.5 && f0.look.halo > 0 && f0.look.tint[0] > 0.9 && f0.look.tint[1] > 0.9 && f0.look.tint[2] > 0.7, 'a speck is a fifth of a nozzle across; at night it is a warm white that shows between two glints, with a ring to a glint, and it stays forty seconds more or less', `(radius ${f0.look.size.toFixed(4)} to a nozzle of ${f0.nozzle.toFixed(4)}; ${f0.look.rest} of it at rest, a ring of ${f0.look.halo}; tint ${f0.look.tint.join(', ')}; ${f0.look.life} s)`);
  // (they go with the flow)
  const t1 = await track(G, 3, 30);
  ok(t1.k === 21 && t1.relaid === 0 && t1.badAge === 0 && t1.counted === 63 && t1.median > 0.05 && t1.moved >= 18 && t1.greatest < 5 && t1.most < 2.5, 'they go with the flow: in a second and a half nearly every one of them has moved along the surface, none in a leap, none laid again, and each is as much older', `(${t1.moved} of ${t1.k} moved; the way of the middle one ${t1.median.toFixed(3)}, of the least ${t1.least.toFixed(4)}, of the greatest ${t1.greatest.toFixed(3)}; the longest in half a second ${t1.most.toFixed(3)}; ${t1.relaid} laid again)`);
  // (they are there to see: the sparks put out, the picture with the layer and without it)
  await G.evaluate(() => window.orbiflow.jetsTune({ jets: { sparks: 0, sparkWell: 0 } }));
  await run(G, 420);
  const f1 = await facts(G), p1 = await pair(G);
  ok(f1.alive === 0 && f1.lit && f1.come === 21 && p1.same && p1.dots >= 21 && p1.litPct > 0.01 && p1.litPct < 1.5 && p1.deepPct < 0.01 && p1.largest < 700, 'with every spark gone the layer is still lit, and the same state drawn with it and without shows them: small light places, a good many (each copy of the piece has them), none of them large, and nothing darker', `(${says(p1)})`);
  // (they stay: ten seconds on they are the same specks, each ten seconds older; in a minute and a half every one
  // has had its time and come up again somewhere)
  const a0 = await G.evaluate(() => window.orbiflow.specks().at);
  await run(G, 600);
  const a1 = await G.evaluate(() => window.orbiflow.specks().at);
  const kept = a1.filter((a, j) => a[3] === a0[j][3] && a[2] - a0[j][2] > 9.99 && a[2] - a0[j][2] < 12).length;
  ok(a1.length === 21 && kept === 21, 'they stay: ten seconds on the same twenty-one are there, each ten seconds older (and what the page ran by itself between the two questions)', `(${kept} of ${a1.length}; older by ${Math.min(...a1.map((a, j) => a[2] - a0[j][2])).toFixed(2)} to ${Math.max(...a1.map((a, j) => a[2] - a0[j][2])).toFixed(2)} s)`);
  await run(G, 4800);
  const a2 = await G.evaluate(() => window.orbiflow.specks().at), f2 = await facts(G);
  const again = a2.filter((a, j) => a[3] !== a0[j][3]).length, oldest = Math.max(...a2.map((a) => a[2]));
  ok(a2.length === 21 && again === 21 && oldest < 52.5 && f2.dead === 0 && f2.on, 'and none for ever: in a minute and a half each has had its time, twenty-eight to fifty-two seconds, and come up again at another place', `(${again} of ${a2.length} laid again; the oldest ${oldest.toFixed(1)} s)`);
  // (what follows asks that none be laid again: their time is made long, so that none's is up meanwhile)
  await G.evaluate(() => window.orbiflow.jetsTune({ jets: { speckLife: 600 } }));
  // (with the flow stilled they lie still)
  await still(G);
  const t2 = await track(G, 3, 30);
  ok(t2.relaid === 0 && t2.counted >= 55 && t2.greatest < 0.01, 'and by nothing else: with the jets shut and the flow died down, in a second and a half no speck moves', `(the greatest way ${t2.greatest.toExponential(2)}, ${t2.counted} measures)`);
  // (a slider: the Length of a cut, over its whole way and back, with the flow stilled: each holds its place. To .005 of a unit by the rim of a piece, 1 or 2 px on his laptop: the card has the places of the new piece in half floats)
  await G.evaluate(() => { window.orbiflow.setDecompose(true); window.orbiflow.choose({ f: 0 }); window.orbiflow.choose({ f: 3 }); window.orbiflow.cut(); });
  await G.waitForFunction(() => document.querySelectorAll('.card input[type=range]').length >= 2 && !window.orbiflow.state().moving);
  await upJ(G);
  await run(G, 240);
  await slidersMade(G);
  const s0 = await sweep(G, 0, 0.02), s1 = await sweep(G, 1, 0.04);
  ok(s0.moves >= 100 && s0.places && s0.relaid === 0 && s0.counted >= 0.9 * s0.moves * 21 && s0.most < 0.008 && s1.places && s1.relaid === 0 && s1.counted >= 0.9 * s1.moves * 21 && s1.most < 0.008 && s0.pieces > 2 && s1.pieces > 0, 'a slider reshapes the surface and every speck holds its place on it, as the ink does: the Length over its whole way and back in a hundred moves, then the Twist, the flow stilled: none is laid again, none leaves its place', `(Length ${s0.lo}–${s0.hi} in ${s0.moves} moves, over ${s0.pieces} pieces: the farthest ${s0.most.toExponential(1)} (the speck ${s0.mostJ} at ${s0.mostAt.toFixed(2)}, from ${(s0.mostUv || []).map((x) => x.toFixed(4)).join(' ')}; ${s0.over} measures over 0.02; grid ${s0.dye}, ${s0.quality} quality), ${s0.relaid} laid again, the slowest move ${Math.round(s0.slow)} ms; Twist in ${s1.moves}, over ${s1.pieces}: ${s1.most.toExponential(1)} in ${s1.counted} measures, ${s1.relaid} laid again)`);
  // (and with the flow on: none is laid again, and what each moves is the flow's)
  await flowing(G);
  const s2 = await sweep(G, 0, 0.02);
  ok(s2.places && s2.relaid === 0 && s2.mean < 0.05 && s2.most < 1.5, 'with the Jets running the same: under the Length slider none is laid again, and a speck moves as the flow takes it', `(a speck's way in a move ${s2.mean.toFixed(4)} on the average, ${s2.most.toFixed(3)} at the most; ${s2.relaid} laid again)`);
  await gc.close();

  // --- and in the middle of a pull, while the fluid is on its piece of before, each is seen where the ink of its place has gone (Wed 30 Dec 2026, after Hub #646). The print is stopped: the picture with the specks less the same without them is light there, and
  // is not at the places that they had before the pull
  const seen = [];
  for (const [hash, slider, part] of [['k=o2&print=jets&dec=1', 'len', 0.03], ['k=o2&print=jets&dec=1', 'tw', 0.08], ['k=22i*&print=jets&dec=1', 'len', 0.04]]) {
    const { ctx: pc, page: P } = await open({ viewport: { width: 1500, height: 900 }, colorScheme: 'dark' }, hash, true, true);
    await upJ(P);
    await P.evaluate(() => window.orbiflow.jetsTune({ jets: { sparks: 0, sparkWell: 0, speckLife: 600 } }));
    await run(P, 420);
    await slidersMade(P);
    seen.push({ what: `${hash.slice(2, hash.indexOf('&'))}, ${slider === 'tw' ? 'a Twist' : 'a Length'}`, ...await P.evaluate(async ([slider, part]) => {
      const O = window.orbiflow, frame = () => new Promise((r) => requestAnimationFrame(r)); O.setPrintPaused(true); for (let i = 0; i < 40; i++) await frame();
      const flow = document.querySelector('#stage2 canvas.fluid-gl'), W = flow.width, H = flow.height, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true });
      const read = async () => { await frame(); await frame(); g.clearRect(0, 0, W, H); g.drawImage(flow, 0, 0); return g.getImageData(0, 0, W, H).data; };
      const { cx, cy, originScale: R } = O.paintView(), k = W / flow.getBoundingClientRect().width, onPane = ({ pic }) => pic.map(([x, y]) => [k * (cx + 2 * R * x), k * (cy - 2 * R * y)]);
      const el = [...document.querySelectorAll('input[type=range]')].find((x) => (x.offsetWidth || x.offsetHeight) && x.id.startsWith(slider)), v0 = Number(el.value), way = part * (Number(el.max) - Number(el.min)), was = O.specks(), f0 = O.fluid();
      for (let i = 1; i <= 6; i++) { el.value = String(v0 + (way * i) / 6); el.dispatchEvent(new Event('input', { bubbles: true })); await frame(); }
      const A = await read(), now = O.specks(was); O.jetsTune({ sparks: { show: 0 } }); const B = await read(), f1 = O.fluid(); O.jetsTune({ sparks: { show: 1 } });
      const isLit = ([x, y]) => { for (let j = Math.round(y) - 2; j <= Math.round(y) + 2; j++) for (let i = Math.round(x) - 2; i <= Math.round(x) + 2; i++) { const q = 4 * (j * W + i); if (A[q] + A[q + 1] + A[q + 2] - B[q] - B[q + 1] - B[q + 2] > 60) return true; } return false; };
      const [is, before] = [now, was].map(onPane), inSight = now.pic.map(([x, y], i) => Math.hypot(x, y) < 0.75 && is[i][0] > 4 && is[i][1] > 4 && is[i][0] < W - 4 && is[i][1] < H - 4), lit = (list, which) => list.filter((q, i) => which[i] && isLit(q)).length;
      // (a speck's light reaches some six px from its middle: one that went less far lies over the place where it stood still, and until Thu 31 Dec 2026 those were counted too, eleven or twelve of sixteen from run to run, where twelve were one too many)
      const ways = is.map(([x, y], i) => Math.hypot(x - before[i][0], y - before[i][1])), gone = ways.map((d, i) => inSight[i] && d > 8);
      return { n: inSight.filter(Boolean).length, now: lit(is, inSight), gone: gone.filter(Boolean).length, stayed: lit(before, gone), shown: f1.slidPictures - f0.slidPictures, over: f1.slid - f0.slid, far: Math.max(...ways) };
    }, [slider, part]) });
    await pc.close();
  }
  const sum = (what) => seen.reduce((n, s) => n + s[what], 0);
  ok(seen.every((s) => s.n >= 10 && s.shown > 0 && s.over === 0 && s.now >= s.n - 1) && sum('gone') >= 10 && sum('stayed') <= 1, 'and in the middle of a pull, a Length and a Twist, with the fluid still on its piece of before, each speck is seen where the map has its place, and not where it stood', seen.map((s) => `${s.what}: ${s.now} of ${s.n} there, up to ${s.far.toFixed(0)} px from where they stood; ${s.gone} went more than 8 px, ${s.stayed} of them still seen where they stood`).join('; '));

  // --- a drag and a zoom of the picture keep them. Under a zoom the ink is finer in a window that goes along with it (fluid-hyp-zoom-gl.js), and the grid
  // of the whole piece stays as it is. Before there was one, till the days before Fri 11 Dec 2026, the piece's own was made finer, and coarser again; so it
  // is still where there is none, and on a slow machine, where the zoom has ended before its window is there. Both ways here, the second with the window's switch off.
  const { ctx: zc, page: Z } = await open(night, 'k=3333&print=jets', true, true);
  await upJ(Z);
  await Z.evaluate(() => window.orbiflow.jetsTune({ jets: { speckLife: 600 } }));
  await run(Z, 300);
  await inkTo(Z, 'pan');
  const at = (pg) => pg.evaluate(() => window.orbiflow.specks().at), same = (a, b) => a.length === b.length && b.every((x, j) => x[3] === a[j][3] && x[2] > a[j][2]);
  const z0 = await at(Z), zf0 = await facts(Z);
  const { x: zx, y: zy } = await Z.evaluate(() => { const r = document.getElementById('c2').getBoundingClientRect(), v = window.orbiflow.paintView(); return { x: r.left + v.cx, y: r.top + v.cy }; });
  await Z.mouse.move(zx, zy);
  await Z.mouse.down();
  for (let i = 1; i <= 12; i++) { await Z.mouse.move(zx + i * 25, zy + i * 8); await waitFrames(Z, 1); }
  await Z.mouse.up();
  await rest(Z);
  await Z.mouse.move(zx, zy);
  /** Ten notches of a pinch, in (-1) or out, until the picture has the size and the ink the grain that go with it. */
  const pinch = async (way, finer) => {
    await Z.keyboard.down('Control');
    for (let i = 0; i < 10; i++) { await Z.mouse.wheel(0, 60 * way); await waitFrames(Z, 2); }
    await Z.keyboard.up('Control');
    await Z.waitForFunction(([finer, base]) => { const { zoom } = window.orbiflow.state(), fl = window.orbiflow.fluid(), windowed = window.orbiflow.flags.get()['fluid.hypZoom']; return finer ? zoom > 2 && (windowed ? fl.hypZoomActive : fl.dyeRes > base) : zoom < 1.5 && !fl.hypZoomActive && fl.dyeRes === base; }, [finer, zf0.dye], { timeout: 15000 }).catch(() => {});
    await rest(Z);
    await run(Z, 30);
    return { specks: await at(Z), ...(await facts(Z)) };
  };
  const zf1 = await pinch(-1, true), zf2 = await pinch(1, false);
  await Z.evaluate(() => window.orbiflow.flags.set({ 'fluid.hypZoom': false }));
  const zf3 = await pinch(-1, true), zf4 = await pinch(1, false), ways = [zf1, zf2, zf3, zf4];
  ok(!zf0.finer && zf1.zoom > 2 && zf1.finer && zf1.dye >= zf0.dye && zf3.zoom > 2 && !zf3.finer && zf3.dye > zf0.dye && [zf2, zf4].every((f) => f.zoom < 1.5 && !f.finer && f.dye === zf0.dye) && ways.every((f, i) => same(i ? ways[i - 1].specks : z0, f.specks)) && zf4.come === 21, 'the picture dragged a third of its width and then magnified, which makes the ink\'s grid finer, and brought back, which makes it coarse again: the same twenty-one specks all the while, none laid again', `(zoom ${[zf0, ...ways].map((f) => f.zoom.toFixed(2)).join(' → ')}; the piece's grid ${[zf0, ...ways].map((f) => f.dye).join(' → ')}; a finer window ${[zf0, ...ways].map((f) => (f.finer ? 'yes' : 'no')).join(' → ')})`);
  await zc.close();

  // --- other surfaces
  const { ctx: oc, page: O } = await open(night, 'k=2222&print=jets', true, true);
  await upJ(O);
  await run(O, 300);
  const e0 = await facts(O);
  ok(e0.on && e0.kind === 'E' && Math.abs(e0.n - 5) < 1e-6 && e0.places === 5 && e0.come === 5, 'the flat 2222 has five: its piece of the plane, half a cell of the lattice, has the area one', `(${e0.n.toFixed(2)} asked, ${e0.places} places, ${e0.come} come)`);
  await O.evaluate(() => window.orbiflow.jetsTune({ jets: { speckLife: 600 } }));
  await still(O);
  await O.evaluate(() => { window.orbiflow.setDecompose(true); window.orbiflow.choose({ f: 0 }); window.orbiflow.choose({ f: 3 }); window.orbiflow.cut(); });
  await O.waitForFunction(() => document.querySelectorAll('.card input[type=range]').length >= 2 && !window.orbiflow.state().moving);
  await upJ(O);
  await run(O, 240);
  const e1 = await sweep(O, 0, 0.02), e2 = await sweep(O, 1, 0.04);
  ok(e1.places && e1.relaid === 0 && e1.counted >= 0.9 * e1.moves * 5 && e1.most < 0.02 && e2.relaid === 0 && e2.most < 0.02, 'and its two sliders reshape the lattice with the specks at their places on it: the Length over its whole way and back, then the Twist, the flow stilled', `(Length in ${e1.moves} moves: the farthest ${e1.most.toFixed(4)}, ${e1.relaid} laid again; Twist in ${e2.moves}: ${e2.most.toFixed(4)}, ${e2.relaid} laid again)`);
  let bad = '', list = '';
  // (the level held: at the lowest, where a slow card goes, there are none)
  for (const [sig, lo, hi, places] of [['23i', 5.1, 5.4, 6], ['*632', 0.35, 1, 1], ['22i', 10, 48, 0], ['5•', 10, 48, 0], ['oo', 48, 48, 48]]) {
    await go(O, `k=${sig}&print=jets&tier=0`);
    await run(O, 480);
    const f = await facts(O);
    list += ` ${sig}: ${f.n.toFixed(2)} asked, ${f.places} places, ${f.come} come, radius ${f.look.size.toFixed(4)};`;
    if (!(f.on && !f.lost && f.lit && f.n >= lo && f.n <= hi && f.places === Math.ceil(f.n - 1e-9) && (!places || f.places === places) && f.dead === 0 && f.come >= Math.min(f.places, Math.max(1, Math.floor(0.6 * f.places))) && f.look.size >= 0.006 - 1e-9 && f.look.size <= 0.0125 + 1e-9)) bad += ` ${sig}: on ${f.on}, ${f.n.toFixed(2)} asked, ${f.places} places, ${f.come} come, ${f.dead} dead, radius ${f.look.size.toFixed(4)}, lost ${f.lost};`;
  }
  ok(!bad, 'the cusped 23∞, the kaleidoscope ∗632, the strip 22∞, the rosette 5• and the surface of two handles have them by their areas, never more than forty-eight and never less than a part of one, and a speck is never under 0.006 across nor over 0.0125', bad || `(${list})`);
  // (none on a sphere; none in another print; back in the Jets they come again, one by one)
  await go(O, 'k=2*2&print=jets');
  await run(O, 240);
  const b0 = await facts(O);
  await O.evaluate(() => { location.hash = 'k=3333&print=fluid'; });
  await O.waitForFunction(() => { const s = window.orbiflow.state(), fl = window.orbiflow.fluid(); return s.sig === '3333' && s.print === 'fluid' && fl.ready && fl.active && !s.moving; });
  await waitFrames(O, 6);
  const b1 = await O.evaluate(() => ({ on: window.orbiflow.fluid().specks.on, n: window.orbiflow.fluid().specks.n, places: window.orbiflow.specks().at.length }));
  await go(O, 'k=3333&print=jets');
  await run(O, 30);
  const b2 = await facts(O);
  await run(O, 240);
  const b3 = await facts(O);
  ok(!b0.on && b0.places === 0 && !b1.on && b1.n === 0 && b1.places === 0 && b2.on && b2.places === 21 && b2.come < 21 && b3.come === 21, 'a sphere has none yet, and the Fluid print has none; back in the Jets they come up one by one, in three seconds and a bit', `(2∗2: on ${b0.on}, ${b0.places} places; the Fluid: ${b1.places}; back in the Jets ${b2.come} of ${b2.places} after half a second, ${b3.come} after four and a half)`);
  // (the even look has them too; with none asked the layer goes dark)
  await O.evaluate(() => window.orbiflow.setJetsLook('fill'));
  await O.waitForFunction(() => window.orbiflow.state().jetsLook === 'fill');
  await run(O, 300);
  const g0 = await facts(O);
  await O.evaluate(() => window.orbiflow.jetsTune({ jets: { specks: 0 } }));
  await run(O, 60);
  const g1 = await facts(O);
  await O.evaluate(() => window.orbiflow.jetsTune({ jets: { specks: 5 } }));
  await run(O, 30);
  const g2 = await facts(O);
  ok(g0.on && g0.places === 21 && g0.alive === 0 && g0.lit && !g1.on && g1.places === 0 && !g1.lit && g2.on && g2.places === 21, 'the even look, which throws no sparks, has the specks too; with none asked for there are none and the picture is drawn from the ink itself; asked again, they are back', `(the even look: ${g0.places} places, ${g0.alive} sparks, lit ${g0.lit}; none asked: on ${g1.on}, lit ${g1.lit}; again: ${g2.places})`);
  await oc.close();

  // --- by day a speck is a dark grain, with no ring
  const { ctx: dc, page: D } = await open({ viewport: { width: 1100, height: 900 }, colorScheme: 'light' }, 'k=3333&print=jets&theme=light', true, true);
  await upJ(D);
  await run(D, 300);
  await D.evaluate(() => window.orbiflow.jetsTune({ jets: { sparks: 0, sparkWell: 0 } }));
  await run(D, 420);
  const d0 = await facts(D), pd = await pair(D);
  ok(d0.on && d0.come === 21 && d0.look.halo === 0 && d0.look.tint[0] < 0.3 && d0.look.tint[1] < 0.3 && d0.look.tint[2] < 0.3 && pd.same && pd.dots >= 21 && pd.deepPct > 0.01 && pd.deepPct < 1.5 && pd.litPct < 0.01, 'by day white would not show on the light ground: a speck is a dark grain with no ring, and the picture with them is darker in small places and nowhere lighter', `(tint ${d0.look.tint.join(', ')}, ring ${d0.look.halo}; ${says(pd)})`);
  await dc.close();

  // --- none at the lowest level of quality
  const { ctx: lc, page: L } = await openPage(night, 'k=3333&print=jets&tier=2', true, true);
  await upJ(L);
  await run(L, 300);
  const l0 = await L.evaluate(() => ({ q: window.orbiflow.state().quality, on: window.orbiflow.fluid().specks.on, n: window.orbiflow.fluid().specks.n, places: window.orbiflow.specks().at.length, lit: window.orbiflow.fluid().sparks.lit }));
  ok(l0.q === 'low' && !l0.on && l0.n === 0 && l0.places === 0 && !l0.lit, 'held at the lowest level of quality by tier=2 in its address, the Jets have no specks, as they throw no sparks: there every pass counts', `(${l0.q} quality; on ${l0.on}, ${l0.places} places, lit ${l0.lit})`);
  await lc.close();
}, 40);
