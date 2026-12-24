import { section, ok, waitFrames, openBare, rest, snap, diff } from '../harness.mjs';

section('his note of Sun 6 Dec 2026, 12:53: on the Peirce map Play slides the map and the sphere is not turned; on the globe and the stereographic chart it turns as before', async () => {
  // "I'm looking at five three two, and I'm looking at the Pierce Quincuncial projection. When I press play, it might
  // not be working correctly. It distorts the image, whereas the other two projection, uh, things are moving around.
  // So double-check that it's working. Like right now, when I press play, I see ... in the Jets, I see features
  // merging with each other, which seems, uh, like this shouldn't happen"
  const K = 1.8540746773013719;      // (the map's quarter period: the sphere is drawn 2K wide, and the picture comes round after 4K)
  const wrap = (x) => x - 4 * K * Math.round(x / (4 * K));
  const gap = (a, b) => Math.max(...a.map((x, j) => Math.abs(x - b[j])));
  const at = (pg) => pg.evaluate(() => {
    const st = window.orbiflow.model().st, s = window.orbiflow.state(), b = document.getElementById('go2'), r = document.getElementById('c2').getBoundingClientRect();
    return { chart: s.chart, print: s.print, view: Array.from(st.view), pan: Array.from(st.peircePan || [0, 0]), play: window.orbiflow.play(), line: window.orbiflow.goLine(), label: b.getAttribute('aria-label'), title: b.title, pressed: b.getAttribute('aria-pressed'), W: r.width, H: r.height };
  });
  // the share of the picture `a` that is not the picture `b` slid `px` to the left, over the part both hold
  const slid = (pg, a, b, px) => pg.evaluate(([a, b, px]) => {
    const A = window['__' + a], B = window['__' + b], w = window.__sw, h = A.length / 4 / w;
    let n = 0, all = 0;
    for (let y = 0; y < h; y++) for (let x = Math.max(0, -px); x < Math.min(w, w - px); x++) {
      const i = 4 * (y * w + x), j = 4 * (y * w + x + px);
      all++;
      if (Math.abs(A[i] - B[j]) + Math.abs(A[i + 1] - B[j + 1]) + Math.abs(A[i + 2] - B[j + 2]) > 24) n++;
    }
    return n / all;
  }, [a, b, px]);
  const run = async (pg, until, speed) => { await pg.evaluate(([u, v]) => window.orbiflow.goOn(true, u, v), [until, speed]); await pg.waitForFunction(() => !window.orbiflow.play(), null, { timeout: 30000 }); await rest(pg); };
  let { ctx, page: S } = await openBare({ viewport: { width: 1100, height: 800 } }, 'k=532&chart=peirce&print=commas');
  await S.evaluate(() => window.orbiflow.perf.tier(0));      // (the level held, for on a slow card it goes down between two pictures that are compared)
  await S.evaluate(() => window.orbiflow.waitShaders());     // (until the ball's programs are made a 2D canvas draws it, with other edges: 5 % of the picture)
  await rest(S);
  const a0 = await at(S), px = 120, Spx = (0.39 * Math.min(a0.W, a0.H)) / K, d = px / Spx;
  ok(a0.chart === 'peirce' && a0.line && a0.line.pan === true && !a0.line.axis && Math.abs(a0.line.len - 4 * K) < 1e-9 && a0.line.t && a0.line.t[0] === -1 && a0.line.t[1] === 0 && a0.label === 'Let the map slide on' && /map slide on, across the picture/.test(a0.title) && a0.pressed === 'false',
    '532 on the Peirce map: what Play does there is a slide of the map, to the left, that comes round after 4K, and the key says so',
    `(the line: ${JSON.stringify(a0.line)}; the key "${a0.label}", "${a0.title}")`);
  await snap(S, 'pk0');
  await S.evaluate(([u]) => window.orbiflow.goOn(true, u, 3), [d]);
  const going = await S.evaluate(() => window.orbiflow.play());
  await S.waitForFunction(() => !window.orbiflow.play(), null, { timeout: 30000 }); await rest(S);
  const a1 = await at(S);
  await snap(S, 'pk1');
  const on = await slid(S, 'pk1', 'pk0', px), stay = await diff(S, 'pk0', 'pk1'), back = await slid(S, 'pk1', 'pk0', -px);
  ok(going && going.kind === 'go' && going.pan === true && gap(a1.view, a0.view) < 1e-12 && Math.abs(wrap(a1.pan[0] - a0.pan[0]) + d) < 1e-6 && Math.abs(a1.pan[1] - a0.pan[1]) < 1e-9 && on < 0.01 && stay > 5 * on && stay > 0.02 && back > 5 * on && back > 0.02,
    'Play there slides the map and does not turn the sphere: the picture is the one before, moved to the left as it is under a finger (his note: "It distorts the image, whereas the other two projection, uh, things are moving around")',
    `(a slide of ${d.toFixed(4)} = ${px} px: the sphere's view is ${gap(a1.view, a0.view).toExponential(1)} off, the map's place went from ${a0.pan.map((x) => x.toFixed(4))} to ${a1.pan.map((x) => x.toFixed(4))}; ${(on * 100).toFixed(2)}% of the picture is not the first one moved ${px} px to the left, against ${(stay * 100).toFixed(1)}% not moved and ${(back * 100).toFixed(1)}% moved to the right)`);
  // half the way round the picture is another one (the sphere half a turn on about the map's poles); the whole way round, the first
  await run(S, 2 * K - d, 6);
  await snap(S, 'pkh');
  const half = await diff(S, 'pk0', 'pkh');
  await run(S, 2 * K, 6);
  const a2 = await at(S);
  await snap(S, 'pk2');
  const round = await diff(S, 'pk0', 'pk2');
  ok(round < 0.004 && Math.abs(wrap(a2.pan[0] - a0.pan[0])) < 1e-6 && gap(a2.view, a0.view) < 1e-12,
    'after 4K, the length the page gives for that slide, the picture is the one it began as',
    `(${(round * 100).toFixed(2)}% of it differs; after 2K, ${(half * 100).toFixed(1)}%)`);
  // the other two charts turn the sphere, as before, and the map's place stays
  const turns = [];
  for (const chart of ['globe', 'stereo']) {
    await S.evaluate((c) => window.orbiflow.setChart(c), chart); await rest(S);
    const b0 = await at(S);
    await run(S, 0.5, 3);
    const b1 = await at(S);
    turns.push({ chart, is: b0.chart, pan: !!(b0.line && b0.line.pan), axis: !!(b0.line && b0.line.axis), label: b0.label, turned: gap(b1.view, b0.view), moved: gap(b1.pan, b0.pan) });
  }
  ok(turns.every((t) => t.is === t.chart && !t.pan && t.axis && t.label === 'Let the globe turn on' && t.turned > 0.05 && t.moved < 1e-12),
    'on the globe and on the stereographic chart Play turns the sphere about its axis, as before, and the key says so',
    `(${turns.map((t) => `${t.chart}: "${t.label}", the view turned by ${t.turned.toFixed(3)}, the map's place by ${t.moved.toExponential(1)}`).join('; ')})`);
  // another chart while it plays: it goes on in that chart's way
  await S.evaluate(() => window.orbiflow.setChart('globe')); await rest(S);
  await S.click('#go2'); await S.waitForFunction(() => { const p = window.orbiflow.play(); return p && p.kind === 'go' && p.done > 0.02; }, null, { timeout: 5000 });
  const g1 = await at(S);
  await S.evaluate(() => window.orbiflow.setChart('peirce')); await waitFrames(S, 6);
  const g2 = await at(S); await S.waitForTimeout(400);
  const g3 = await at(S);
  await S.evaluate(() => window.orbiflow.setChart('stereo')); await waitFrames(S, 6);
  const g4 = await at(S); await S.waitForTimeout(400);
  const g5 = await at(S);
  await S.click('#go2'); await rest(S);
  const g6 = await at(S);
  ok(g1.play && !g1.play.pan && g2.play && g2.play.pan === true && g3.play && g3.pressed === 'true' && g3.label === 'Stop the pattern' && gap(g3.view, g2.view) < 1e-12 && Math.abs(wrap(g3.pan[0] - g2.pan[0])) > 0.05
    && g4.play && !g4.play.pan && g5.play && gap(g5.view, g4.view) > 0.01 && gap(g5.pan, g4.pan) < 1e-12 && !g6.play && g6.pressed === 'false' && g6.label === 'Let the globe turn on',
    'the chart changed while it plays: on the Peirce map the turning becomes the slide of the map, and on the stereographic chart the turning again',
    `(globe: slide ${g1.play && g1.play.pan}; Peirce: slide ${g2.play && g2.play.pan}, in 0.4 s the view ${gap(g3.view, g2.view).toExponential(1)} and the map ${Math.abs(wrap(g3.pan[0] - g2.pan[0])).toFixed(3)}; stereographic: slide ${g4.play && g4.play.pan}, the view ${gap(g5.view, g4.view).toFixed(3)} and the map ${gap(g5.pan, g4.pan).toExponential(1)}; stopped: "${g6.label}")`);
  // the key's words follow the chart when nothing plays too
  await S.evaluate(() => window.orbiflow.setChart('peirce')); await rest(S);
  const k1 = await at(S);
  await S.evaluate(() => window.orbiflow.setChart('globe')); await rest(S);
  const k2 = await at(S);
  ok(k1.label === 'Let the map slide on' && k2.label === 'Let the globe turn on' && /globe turn on/.test(k2.title), 'the key\'s words follow the chart', `("${k1.label}" on the Peirce map, "${k2.label}" on the globe)`);
  await ctx.close();
  // the Jets, where he saw it, on a phone's screen, with the key itself
  ({ ctx, page: S } = await openBare({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'k=532&chart=peirce'));
  await rest(S);
  const p0 = await at(S);
  await S.tap('#go2'); await S.waitForFunction(() => { const p = window.orbiflow.play(); return p && p.kind === 'go' && p.done > 0.3; }, null, { timeout: 8000 });
  const p1 = await at(S);
  await S.tap('#go2'); await rest(S);
  const p2 = await at(S);
  ok(p0.print === 'jets' && p0.chart === 'peirce' && p0.label === 'Let the map slide on' && p1.play && p1.play.pan === true && p1.pressed === 'true' && gap(p1.view, p0.view) < 1e-12 && Math.abs(wrap(p1.pan[0] - p0.pan[0]) + p1.play.done) < 1e-6 && Math.abs(p1.pan[1] - p0.pan[1]) < 1e-9
    && !p2.play && p2.pressed === 'false' && gap(p2.view, p0.view) < 1e-12,
    'in the Jets on a phone\'s screen the key does the same: the map slides, and no feature is turned through the map\'s four folds, where it was drawn twice and the two ran together (his note: "in the Jets, I see features merging with each other")',
    `(after ${p1.play ? p1.play.done.toFixed(3) : '?'} of the slide, at ${p1.play ? p1.play.v.toFixed(2) : '?'} a second: the sphere's view ${gap(p1.view, p0.view).toExponential(1)} off, the map's place ${p1.pan.map((x) => x.toFixed(3))})`);
  await ctx.close();
});
