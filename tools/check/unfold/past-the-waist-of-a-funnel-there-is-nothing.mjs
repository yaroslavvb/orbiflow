import { section, errors, ok, open, waitFrames } from '../harness.mjs';
import { clearAt, isUp, load, to } from '../helpers/opens.mjs';

// The pattern of a surface with an open funnel ends at the funnel's waist: no copy of its tile lies past that, but for the bell that each one brings, a band along it. On Thu 24 Dec 2026 a reader of the new
// way of opening saw a hoop there: the ring of the pattern's own ground, which comes out from under the last copies to fill what they leave of the disc, was a ring all round, and stood round 222f at a stroke,
// sand under Plain, black in the Jets and grey in the Quotient by day. And under Plain the whole disc was filled with the tile's sand at the end: fff was a bare disc with ends of edges in it.
// What lies past the waists is told by src/open-beyond.js since. Asked of the stage's own canvas, which is clear where nothing is drawn: how much of two circles of the disc is clear, near its rim, where the
// surface's funnels have the greater part of them; that nothing of the way there comes at a stroke; and what is there at the end.
section('past the waist of an open funnel nothing is seen while a surface opens, no ring and no hoop, and the bells go when all copies are there; under Plain the disc is empty there at the end, within its thin rim', async () => {
  const err0 = errors.length, { ctx, page: P } = await open({ viewport: { width: 640, height: 760 }, colorScheme: 'dark' }, 'k=222f&tab=surface&coat=plane&unf=0.5', true, true);
  const ringed = (...far) => far.flatMap((r) => Array.from({ length: 360 }, (_, k) => [r * Math.cos((k * Math.PI) / 180), r * Math.sin((k * Math.PI) / 180), 0]));
  /** Of a hundred places on two circles near the rim, how many are clear at this place of the way. */
  const clear = async (j, ...far) => { await to(P, j); const { seen, clear: n } = await clearAt(P, ringed(...far)); return (100 * n) / Math.max(1, seen); };
  /** The copies' way from there on in so many steps, the picture read at each: the steps that change it by more than twice as much as those about them do. */
  const strokes = (from, steps) => P.evaluate(([from, steps]) => {
    const { unfold: U, stage: S } = window.orbiflow, box = document.getElementById('c3'), c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }), w = 320, h = Math.round((w * box.height) / box.width), by = [];
    c.width = w; c.height = h;
    const look = (j) => { U.to(j); S.dropLast?.(); S.render(performance.now()); g.clearRect(0, 0, w, h); g.drawImage(box, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
    for (let k = 1, was = look(from); k <= steps; k++) {
      const j = from + ((0.999 - from) * k) / steps, now = look(j);
      let of = 0, sum = 0;
      for (let i = 0; i < 4 * w * h; i += 4) { if (was[i + 3] < 26 && now[i + 3] < 26) continue; of++; sum += Math.max(Math.abs(was[i] - now[i]), Math.abs(was[i + 1] - now[i + 1]), Math.abs(was[i + 2] - now[i + 2]), Math.abs(was[i + 3] - now[i + 3])); }
      by.push([j, sum / Math.max(1, of)]); was = now;
    }
    const near = by.map((_, k) => { const l = by.slice(Math.max(0, k - 4), k + 5).filter((x) => x !== by[k]).map((x) => x[1]).sort((a, b) => a - b); return l[l.length >> 1]; });
    return { worst: Math.max(...by.map((x, k) => x[1] - 2.2 * near[k])), out: by.filter((x, k) => x[1] > 2.2 * near[k] + 1.2).map((x) => `${x[1].toFixed(1)} of 255 at ${x[0].toFixed(3)}`) };
  }, [from, steps]);
  // [the surface, how it is dressed, the least of the circles that is clear while the last copies come, in a hundred]. (With the hoop it was 0 on each of them from .86 of the way on)
  const PLAIN = '&coat=plane', cases = [['222f', PLAIN, 25], ['fff', PLAIN, 45], ['*|*|*', PLAIN, 45], ['2f*', PLAIN, 25], ['of', PLAIN, 10], ['222f', '&print=jets', 25], ['fff', '&print=quotient&theme=light', 45], ['fff', '&print=quotient&chart=klein', 25]];
  const hoop = [], step = [], end = [], said = [];
  for (const [sig, dress, least] of cases) {
    const name = `${sig}${dress.replace(/&(coat|print|theme|chart)=/g, ' ').replace('plane', 'Plain')}`, plain = dress === PLAIN;
    await load(P, `k=${encodeURIComponent(sig)}&tab=surface${dress}&unf=0.5`);
    if (!(await isUp(P))) { hoop.push(`${name}: the view did not open`); continue; }
    const now = [];
    for (const j of [0.84, 0.86, 0.88, 0.895]) now.push(await clear(j, 0.93, 0.96));
    if (!(Math.min(...now) > least)) hoop.push(`${name}: ${now.map((v) => v.toFixed(0)).join(', ')} in a hundred clear at .84, .86, .88 and .895 of the way`);
    // (the prints that are pictures take another one on the way, which the step of a check does not wait for)
    if (dress !== '&print=jets') { const s = await strokes(0.78, 60); if (s.out.length) step.push(`${name}: ${s.out.join(', ')}`); }
    if (plain) {
      const last = await clear(1, 0.93, 0.96);
      if (!(last > least)) end.push(`${name}: ${last.toFixed(0)} in a hundred clear at the end`);
      said.push(`${name} ${Math.min(...now).toFixed(0)}, at the end ${last.toFixed(0)}`);
    } else said.push(`${name} ${Math.min(...now).toFixed(0)}`);
  }
  ok(hoop.length === 0, 'on 222f, fff, ∗|∗|∗, 2f∗ and o f under Plain, 222f in the Jets, and fff in the Quotient by day and in Klein\'s disc: while the last copies come the greater part of what the funnels have near the rim is clear, and no ring stands there', hoop.length ? hoop.join('; ') : `(in a hundred places of two circles near the rim, clear: ${said.join('; ')})`);
  ok(step.length === 0, 'and nothing of the copies\' way comes at a stroke: of 60 steps none changes the picture more than twice as much as those about it', step.join('; '));
  ok(end.length === 0, 'at the end of Plain the disc is empty past the waists', end.join('; '));
  // (its rim is a thin line there, as the live page has it: in a pixel's width about the circle there is some of it nearly everywhere, and a hair within it nothing)
  await load(P, 'k=fff&tab=surface&coat=plane&unf=1'); await isUp(P); await waitFrames(P, 3);
  const rim = await P.evaluate(() => {
    const { unfold: U, stage: S } = window.orbiflow, c = document.getElementById('c3'), o = document.createElement('canvas'), k = c.width / c.getBoundingClientRect().width;
    S.dropLast?.(); S.render(performance.now()); o.width = c.width; o.height = c.height;
    const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0);
    const { data: d } = g.getImageData(0, 0, o.width, o.height), m = U.probe([0, 0, 0]).screen, e = U.probe([1, 0, 0]).screen, R = Math.hypot(e[0] - m[0], e[1] - m[1]);
    const most = (a, from, till) => { let v = 0; for (let r = from; r <= till; r += 0.25) { const x = Math.round((m[0] + r * Math.cos(a)) * k), y = Math.round((m[1] + r * Math.sin(a)) * k); if (x >= 0 && y >= 0 && x < o.width && y < o.height) v = Math.max(v, d[4 * (y * o.width + x) + 3]); } return v; };
    let line = 0, within = 0, n = 0;
    for (let i = 0; i < 360; i++) { const a = (i * Math.PI) / 180; if (Math.abs(m[1] + R * Math.sin(a)) > c.getBoundingClientRect().height - 4) continue; n++; if (most(a, R - 1.5, R + 1.5) > 40) line++; if (most(a, R - 6, R - 4) < 8) within++; }
    return { line: line / n, within: within / n };
  });
  ok(rim.line > 0.95 && rim.within > 0.45, 'and its rim is a thin line all round, with nothing on the inner side of it where a funnel is', `(${(100 * rim.line).toFixed(0)} and ${(100 * rim.within).toFixed(0)} in a hundred of the circle)`);
  ok(errors.length === err0, 'no error on the page through it', errors.slice(err0, err0 + 4).join(' | '));
  await ctx.close();
}, 40);
