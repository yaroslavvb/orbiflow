import { section, errors, ok } from '../harness.mjs';
import { jetsAlone } from '../helpers/jets-alone.mjs';
import { stepped } from '../helpers/stepped.mjs';

// His note of Fri 18 Dec 2026, 08:54, pinching the Jets of *642 on the iPad: "Zoom should also have motion blur".
// The pinch was exposed, on every frame, but as the plain box: the soft end was given up wherever the point the zoom is
// made about had moved a quarter of a pixel since the frame before, and two fingers carry the point between them along
// with every frame. A wheel's zoom, whose pointer stands, had the soft end, and so has a pan. The rule now goes by how
// far the two ways part (src/exposure.js, zoomPivotHolds).
//
// The checks that stood before made their zoom with a wheel (disc-jets-pinch.mjs) or about a pivot that stands
// (disc-jets-zoom.mjs, riemann-jets-zoom.mjs), which is why they passed. Here the hand is two fingers: the point
// between them slides, the line between them turns, and they part and close, on the page itself and frame by frame.
// The list is every chart in which the Jets' zoom is exposed about a point: the disc and Klein's, and Riemann's sphere;
// a sphere's charts zoom about their middle and stand beside them. (The flat plane, its projective disc and the band
// expose no zoom yet: QUEUE.md.)
const HAND = [
  ['*642', 'disc'], ['*642', 'klein'], ['3333', 'disc'], ['442', 'riemann'], ['2222', 'riemann'], ['532', 'globe'], ['*532', 'stereo'],
];

section('his note of Fri 18 Dec 2026, 08:54 ("Zoom should also have motion blur"): a pinch of two fingers has the soft end of its exposure, as a pan has, in every chart where the Jets\' zoom is exposed', async () => {
  const err0 = errors.length;
  for (const id of ['ipad-chrome', 'pixel-10', 'laptop']) {
    const rows = [];
    for (const [sig, chart] of HAND) {
      const { page, ctx } = await stepped('k=' + encodeURIComponent(sig) + '&chart=' + chart + '&print=jets', id);
      try {
        const r = await page.evaluate(async () => {
          const f = window.orbiflow, S = window.__step, c = document.getElementById('c2');
          await S.frames(40);
          const b = c.getBoundingClientRect(), pv = f.paintView(), side = Math.min(b.width, b.height);
          // (the pinch is made off the middle; the fingers begin a ninth of the picture's shorter side from their point)
          const x = b.left + pv.cx - 0.1 * side, y = b.top + pv.cy + 0.07 * side, w0 = Math.min(80, 0.11 * side);
          const send = (type, id, p) => c.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 1,
            bubbles: true, cancelable: true, clientX: x + p[0], clientY: y + p[1], button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
          // 24 frames apart and 24 together again, 5% a frame (his pinches: 4% to 6.5%); the point between the fingers
          // slides 1.8 px a frame, and the line between them turns a hundredth of a radian
          const at = (i) => {
            const k = i <= 24 ? i : 48 - i, w = w0 * Math.exp(0.05 * k), th = 0.6 + 0.01 * i, sx = 1.5 * i, sy = -1 * i;
            return [[-w * Math.cos(th) + sx, -w * Math.sin(th) + sy], [w * Math.cos(th) + sx, w * Math.sin(th) + sy]];
          };
          const z0 = f.state().zoom;
          f.fidelity.reset();
          const p0 = at(0);
          await S.frame(() => { send('pointerdown', 1, p0[0]); send('pointerdown', 2, p0[1]); });
          let soft = 0, counted = 0, zTop = z0, least = 9;
          for (let i = 1; i <= 48; i++) {
            const p = at(i);
            await S.frame(() => { send('pointermove', 1, p[0]); send('pointermove', 2, p[1]); });
            const t = f.fluid().flowTaps, steps = t && t.steps ? t.steps : 0;
            zTop = Math.max(zTop, f.state().zoom);
            // (the first two frames each way come from rest, or from the other way: those have no step before them)
            if (i <= 2 || (i > 24 && i <= 26)) continue;
            counted++; if (steps > 1.5) soft++; least = Math.min(least, steps);
          }
          const g = f.fidelity.get().ghost;
          const pe = at(48); send('pointerup', 2, pe[1]); send('pointerup', 1, pe[0]);
          return { grew: zTop / z0, moving: g.movingFrames, covered: g.shutterCoveredFrames, ghosts: g.ghostFrames, soft, counted, least: +least.toFixed(2) };
        });
        rows.push({ sig, chart, ...r });
      } finally { await ctx.close(); }
    }
    const say = (r) => `${r.sig} ${r.chart}: ${r.covered} of ${r.moving} moving frames exposed, ${r.soft} of ${r.counted} over a step and a half (least ${r.least}), ${r.ghosts} counted as ghosts`;
    ok(rows.length === HAND.length && rows.every((r) => r.grew > 3 && r.moving >= 44 && r.covered === r.moving),
      `at ${id} size every moving frame of the pinch is exposed`, rows.map(say).join(' | '));
    ok(rows.every((r) => r.counted === 44 && r.soft >= 40),
      `at ${id} size the exposure has its soft end while the point between the fingers slides`, rows.map((r) => `${r.sig} ${r.chart} ${r.soft}/${r.counted}, least ${r.least}`).join(' | '));
    // (before: 26 to 31 of the 48 on the disc, Klein's and Riemann's sphere at the iPad's size, 1 on the sphere's charts)
    ok(rows.every((r) => r.ghosts <= 4),
      `at ${id} size the page's own model counts no more than 4 of the pinch's 48 frames as ghosts`, rows.map((r) => `${r.sig} ${r.chart} ${r.ghosts}`).join(' | '));
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);

// By the picture: the frame a pinch gives is the mean, as light, of the sharp pictures that went by while its shutter
// was open, each step about its own point, and that is as long as the rule asks: two steps where the point came a few
// pixels, one where the zoom was begun again far from the last (tools/lib/jets-bench.js, movingAgainstSharp). Each view
// is taken twice on the same ink, about a point that stands and about one that came each step, so that what is held
// is the point's coming alone: a view's own error and light are the checks' beside this one (disc-jets-zoom.mjs).
section('the frame of a pinch whose point came a few pixels a step is the mean of the sharp pictures along the way it really came, as about a point that stood', async () => {
  const err0 = errors.length;
  // (the last two also slide the picture each step, as the fingers' point does: on Riemann's sphere that turns it,
  // and a turn with a zoom is read from the sheet as each of them is: riemann-jets-zoom.mjs. Until Thu 31 Dec 2026 it was the one pass's)
  const CAME = [
    ['*642', 'disc', 1.29, [0.28, -0.22], [1.5, -1], 0],
    ['*642', 'klein', 1, [-0.26, 0.21], [-3.4, 1], 0],
    ['442', 'riemann', 1.823, [0.28, -0.22], [1.5, -1], 0],
    ['3333', 'disc', 1, [0.28, -0.22], [1.5, -1], 0.012],
    ['442', 'riemann', 1.823, [0.28, -0.22], [1.5, -1], 0.01],
  ];
  for (const id of ['laptop', 'pixel-10']) {
    const views = [], pairs = [];
    for (const rate of [5, -15]) for (const [sig, chart, zoom, pivot, drift, pan] of CAME) {
      pairs.push([views.length, views.length + 1]);
      views.push([sig, chart, 'zoom', [rate], zoom, null, pan, pivot], [sig, chart, 'zoom', [rate], zoom, null, pan, pivot, drift]);
    }
    // (as far as the rule lets the point come at 15% a frame: the two ways part by 1.2 px; and past it)
    pairs.push([views.length, views.length + 1]);
    views.push(['*642', 'disc', 'zoom', [15], 1.29, null, 0, [0.28, -0.22]], ['*642', 'disc', 'zoom', [15], 1.29, null, 0, [0.28, -0.22], [9, 0]]);
    const far = [views.length, views.length + 1];
    views.push(['*642', 'disc', 'zoom', [15], 1.29, null, 0, [0.28, -0.22], [60, 0]], ['442', 'riemann', 'zoom', [15], 1.823, null, 0, [0.28, -0.22], [60, 0]]);
    // (six at a time, each lot in a page of its own: every view has an engine, and two dozen of them in one page took the browser past 7 GB at the laptop's size, where the mini ends a run and all the other sections in it)
    const rows = []; for (let i = 0; i < views.length; i += 6) rows.push(...await jetsAlone(id, 'dark', 'movingAgainstSharp', views.slice(i, i + 6), { 'fluid.fastShutter': true }));
    const pct = (x) => (100 * x).toFixed(2) + '%';
    const say = (r) => !r ? 'missing' : r.why ? `${r.name} ${r.why}`
      : `${r.name} ${r.steps.toFixed(2)} of ${r.rule.toFixed(2)} steps, light ${pct(r.light)}, error ${pct(r.off)}, sharp error ${pct(r.sharp)}`;
    const sound = (r) => r && !r.why && r.moments > 1 && Math.abs(r.steps - r.rule) <= 0.05 && r.off < 0.5 * r.sharp;
    ok(rows.length === views.length && rows.every(sound),
      `at ${id} size each frame is as long as the rule asks and nearer the mean of 72 sharp frames than a sharp frame is by half`, rows.map(say).join(' | '));
    // (a point that came: the same soft end, the same light within a hundredth, and no further from the mean than 0.4% of white more)
    const alike = ([a, b]) => sound(rows[a]) && sound(rows[b]) && rows[b].steps > 1.5 && Math.abs(rows[b].steps - rows[a].steps) <= 0.05
      && Math.abs(rows[b].light - rows[a].light) < 0.01 && rows[b].off < rows[a].off + 0.004;
    ok(pairs.every(alike),
      `at ${id} size a frame about a point that came a few pixels a step is the frame about a point that stood: as long, as light and as near the mean`,
      pairs.map(([a, b]) => `${rows[b] ? rows[b].name : 'missing'}: ${rows[a] && rows[b] && !rows[a].why && !rows[b].why ? `${rows[b].steps.toFixed(2)} steps beside ${rows[a].steps.toFixed(2)}, light ${pct(rows[b].light)} beside ${pct(rows[a].light)}, error ${pct(rows[b].off)} beside ${pct(rows[a].off)}` : 'not read'}`).join(' | '));
    ok(far.every((k) => sound(rows[k]) && rows[k].steps === 1),
      `at ${id} size a zoom begun 60 px from the last has no soft end`, far.map((k) => say(rows[k])).join(' | '));
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 45);
