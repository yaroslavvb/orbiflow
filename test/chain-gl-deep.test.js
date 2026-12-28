// The shutter of a hyperbolic picture past 16 times (src/chain-gl-deep.js): the pass's own text, run in Node by the numbers that it is told, beside the camera's own functions (src/hyp-deep-zoom.js), for a slide, a turn and a zoom,
// by the rim and far inside, on the four charts, from 16.5 times to a thousand million; and the whole of the pane's shutter over a pattern that a formula tells: a picture in the midst of a motion beside the mean of the
// pattern along the way that it came.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { FLOW_DEEP_FS, bindDeepWay, deepTravelPx } from '../src/chain-gl-deep.js';
import { chartGeom } from '../src/chart.js';
import { exposureWeights } from '../src/exposure.js';
import { linChanToSrgb } from '../src/gl-math.js';
import { apply, inv, mul } from '../src/hyp.js';
import { deepProjectInto, deepUnproject, enterDeepFromChart, stepDeepZoom } from '../src/hyp-deep-zoom.js';
import { psuToSO21 } from '../src/vendor/psu.js';
import { genExp } from '../src/vendor/motion/motion-60hz.js';
import { shader } from './_glsl-card.js';
import { pageOn } from './_page-hand.js';
import { STEP, paneOf } from './_shutter-pane.js';

const W = 900, H = 620, CHARTS = ['disc', 'klein', 'uhp', 'band'];

/** The camera of a picture zoomed `zoom` times: with the rim in the window or near it (rim), or by the middle of what is shown at 16 times, which it goes inside of. */
function cameraAt(chart, zoom, rim) {
  const R = 16 * 0.94 * Math.min(W, H) / 2, out = chart === 'disc' || chart === 'klein' ? (rim ? R - 240 : 0.5 * R) : 0, G = chartGeom(chart, W, H, 0, 16, W, -0.8 * out, -0.6 * out);
  let d = enterDeepFromChart(G, W, H, Math.log(16)).deep;
  while (d.logZ < Math.log(zoom) - 1e-9) {
    // (about the rim's nearest place, which stays where it is then, or about the window's middle)
    const by = Math.min(0.5, Math.log(zoom) - d.logZ), far = rim ? d.h0Px : 0;
    d = stepDeepZoom(d, W, H, by, W / 2 + far * d.nx, H / 2 + far * d.ny, G.RpxBase, G.SBase).deep;
  }
  return { ...G, deep: d, RpxBase: G.RpxBase, SBase: G.SBase };
}
/** A motion of so many px a step in the middle of the window, the way `a` on the screen, with a turn of so many radians beside it. */
function motionOf({ deep: d }, px, a, turn = 0) {
  const mid = deepUnproject(d, W, H, W / 2, H / 2, true).p, to = deepUnproject(d, W, H, W / 2 + 2 * Math.cos(a), H / 2 + 2 * Math.sin(a), true).p, one = [0, 0, 0];
  // (the slide of the camera's own middle that goes that way: by its three numbers, a small one first)
  const goes = (br, bi) => { deepProjectInto(d, W, H, apply(psuToSO21(genExp({ k: 0, br, bi }, 1)), mid), one); return [one[0] - W / 2, one[1] - H / 2]; };
  const e = 0.01 * Math.hypot(to[0] - mid[0], to[1] - mid[1], to[2] - mid[2]), x = goes(e, 0), y = goes(0, e), det = x[0] * y[1] - x[1] * y[0], wx = px * Math.cos(a), wy = px * Math.sin(a);
  return { X: { k: turn / 2 / STEP, br: (e * (wx * y[1] - wy * y[0])) / det / STEP, bi: (e * (x[0] * wy - x[1] * wx)) / det / STEP }, step: STEP };
}
/** What the pass is told, by name. */
function told(G, motion, tau0, tau1, z0 = 0, z1 = 0) {
  const u = new Proxy({}, { get: (_, name) => name }), out = {}, put = (name, ...v) => { out[name] = v.length > 1 ? v : v[0]; };
  bindDeepWay({ uniform1f: put, uniform2f: put, uniform4f: put, uniform1fv: (name, v) => put(name, Array.from(v)), uniform4fv: (name, v) => { out[name] = Array.from({ length: v.length / 4 }, (_, i) => Array.from(v.subarray(4 * i, 4 * i + 4))); } }, u, { G, gW: W, gH: H, motion, tau0, tau1, z0, z1 });
  return { ...out, uCssSize: [W, H], uDstInv: [1 / W, 1 / H], uSrcLinear: 1, uDstLinear: 1, uSrcFlipY: 0, uTaps: 1, uJit: [0, 0] };
}
/** A picture that says where it was read, css px from the left top corner. */
const places = ([u, v]) => [u * W, (1 - v) * H, 0, 1];
const VIEWS = CHARTS.flatMap((chart) => [[16.5, true], [28, true], [1e4, true], [1e9, true], ...(chart === 'uhp' || chart === 'band' ? [] : [[16.5, false], [28, false]]), [100, false], [1e4, false], [1e9, false]].map(([z, rim]) => ({ chart, z, rim })));

test('every moment of a slide or a turn is read where the picture shows the place that the pixel had then, by the rim and far inside, at any depth', () => {
  const modes = new Set(), sh = shader(FLOW_DEEP_FS); let worst = 0, many = 0;
  for (const { chart, z, rim } of VIEWS) {
    const G = cameraAt(chart, z, rim), d = G.deep; modes.add(d.mode);
    for (const [px, a, turn] of [[3, 0.4, 0], [60, -1, 0], [60, 2.2, 0.05], [240, 0.2, 0]]) {
      const motion = motionOf(G, px, a, turn), what = `${chart} at ${z} times${rim ? ' by the rim' : ''} (camera ${d.mode}), ${px} px${turn ? ' and a turn' : ''}`;
      assert.ok(deepTravelPx(d, W, H, motion.X, STEP) > 0.9 * px, `${what}: its way is told`);
      sh.set({ ...told(G, motion, 0, STEP), uSrc: places });
      for (const s of [0.05, 0.5, 0.97]) {
        const S = psuToSO21(genExp(motion.X, s * STEP));
        sh.set({ uTapPhase: s });
        for (const [x, y] of [[W / 2, H / 2], [120.5, 90.5], [800.5, 130.5], [300.5, 540.5], [620.5, 400.5]]) {
          const at = deepUnproject(d, W, H, x, y);
          if (!at) continue;
          const [wx, wy] = deepProjectInto(d, W, H, apply(S, at.p), [0, 0, 0]);
          if (!(wx > 1 && wy > 1 && wx < W - 1 && wy < H - 1)) continue;
          const o = sh.run({ gl_FragCoord: [x, H - y, 0, 1] }).o, off = Math.hypot(o[0] - wx, o[1] - wy);
          many++; worst = Math.max(worst, off);
          assert.ok(off < 0.25, `${what}, ${s} of the way, the pixel at ${x}, ${y}: read at ${o.slice(0, 2).map((v) => v.toFixed(2))}, wanted ${wx.toFixed(2)}, ${wy.toFixed(2)}`);
        }
      }
    }
  }
  assert.deepEqual([...modes].sort(), [1, 2, 3, 4]);
  assert.ok(many > 1000, `${many} places, ${worst.toFixed(3)} px off at the most`);
});

test('a zoom there is one of the screen about the place under the hand: what the pixel showed a step ago is where the pass looks', () => {
  const sh = shader(FLOW_DEEP_FS); let many = 0;
  for (const { chart, z, rim } of VIEWS) for (const by of [0.03, -0.05]) {
    const G = cameraAt(chart, z, rim), was = G.deep, hand = [610, 180], { deep, S_picToOld } = stepDeepZoom(was, W, H, by, ...hand, G.RpxBase, G.SBase);
    if (deep.mode !== was.mode) continue;
    const what = `${chart} at ${z} times${rim ? ' by the rim' : ''} (camera ${deep.mode}), ${by > 0 ? 'in' : 'out'}`, home = inv(S_picToOld);
    sh.set({ ...told({ ...G, deep }, { X: { k: 0, br: 0, bi: 0 }, step: STEP, zoomLog: by, zoomAbout: [hand[0] - W / 2, hand[1] - H / 2] }, 0, STEP, 0, by), uSrc: places, uTapPhase: 1 });
    for (const [x, y] of [[W / 2, H / 2], [120.5, 90.5], [800.5, 130.5], [300.5, 540.5], hand]) {
      const at = deepUnproject(was, W, H, x, y);
      if (!at) continue;
      const [wx, wy] = deepProjectInto(deep, W, H, apply(home, at.p), [0, 0, 0]);
      if (!(wx > 1 && wy > 1 && wx < W - 1 && wy < H - 1)) continue;
      const o = sh.run({ gl_FragCoord: [x, H - y, 0, 1] }).o, off = Math.hypot(o[0] - wx, o[1] - wy); many++;
      // (far inside the picture turns a little with its chart's upright: up to a px by the window's edge)
      assert.ok(off < (x === hand[0] ? 0.05 : deep.mode === 2 ? 1 : 0.3), `${what}, the pixel at ${x}, ${y}: read at ${o.slice(0, 2).map((v) => v.toFixed(2))}, wanted ${wx.toFixed(2)}, ${wy.toFixed(2)}`);
    }
  }
  assert.ok(many > 150, `${many} places`);
});

/** The light of a board of squares, 90 px each, as the first picture shows it on the plane: at the place p of that one's camera d0. Its edges are some px wide, as the shutter's own pictures have them. */
function board(d0, p) {
  const [x, y] = deepProjectInto(d0, W, H, p, [0, 0, 0]), edge = (v) => { const u = v / 90 - Math.floor(v / 90), near = Math.min(u, 1 - u) * 90; return Math.min(1, near / 3); };
  const odd = (Math.floor(x / 90) + Math.floor(y / 90)) & 1;
  return 0.4 + (odd ? 0.3 : -0.3) * edge(x) * edge(y);
}

test('a picture in the midst of a slide, a flick or a zoom past 16 times is the mean of the sharp ones that it went through, from edge to edge of the window', () => {
  const pane = paneOf(W, H), away = [], seen = [], N = 160, SPOTS = Array.from({ length: 48 }, (_, i) => [((i % 8) + [0.2, 0.7, 0.45][i % 3]) / 8 * W, (Math.floor(i / 8) + [0.3, 0.8, 0.55][(i + 1) % 3]) / 6 * H]);
  try {
    for (const [chart, z, rim, px, zoom] of [
      ['disc', 18, true, 8], ['disc', 18, true, 40], ['disc', 28, false, 40], ['disc', 1e4, false, 40], ['disc', 28, false, 200], ['disc', 1e4, true, 200],
      ['klein', 28, false, 40], ['klein', 18, true, 200], ['uhp', 100, true, 40], ['uhp', 18, true, 200], ['band', 18, true, 40], ['band', 28, true, 200],
      ['disc', 18, true, 0, 0.04], ['disc', 28, false, 0, -0.04], ['disc', 1e4, false, 0, 0.04], ['klein', 28, false, 0, 0.04], ['uhp', 18, true, 0, -0.04], ['band', 28, true, 0, 0.04], ['disc', 28, false, 14, 0.03],
    ]) {
      const G = cameraAt(chart, z, rim), d0 = G.deep, hand = [560, 210], what = `${chart} at ${z} times (camera ${d0.mode}), ${px ? `${px} px a picture` : ''}${zoom ? ` zoomed by ${zoom}` : ''}`;
      let d = d0, V = [1, 0, 0, 0, 1, 0, 0, 0, 1], res = null;                 // (V: from a place of this picture's camera to the one of the first that has the same of the plane)
      const steps = [];
      pane.chain.noteSharpFrame();
      for (let i = 0; i < 4; i++) {
        let back = null;                                                       // (from a place of this picture to where it stood `t` steps before, in that camera)
        if (zoom) { const step = stepDeepZoom(d, W, H, zoom, ...hand, G.RpxBase, G.SBase); d = step.deep; V = mul(V, step.S_picToOld); }
        const motion = px ? motionOf({ deep: d }, px, 0.5 + 0.15 * i) : { X: { k: 0, br: 0, bi: 0 }, step: STEP }, S = psuToSO21(genExp(motion.X, STEP)); V = mul(V, inv(S));
        back = (t) => psuToSO21(genExp(motion.X, t * STEP));
        steps.unshift({ d, V, back });
        const own = d, there = V;                                              // (a picture that is kept is looked at when others have come)
        res = pane.draw(([u, v]) => { const at = deepUnproject(own, W, H, u * W, (1 - v) * H); return at ? board(d0, apply(there, at.p)) : 0; }, { chart, zoom: z, deep: d, pictureKey: 'a board', motion: { ...motion, ...(zoom && { zoomLog: zoom, zoomAbout: [hand[0] - W / 2, hand[1] - H / 2] }), zoomTravelPx: zoom ? 2 * Math.abs(zoom) * 600 : 0 } });
      }
      assert.ok(res && res.blurred, `${what}: it is exposed`);
      const share = exposureWeights(N, res.steps - 1), now = steps[0], light = (x, y) => {
        let sum = 0;
        for (let i = 0; i < N; i++) {
          // (where the place that the pixel had t steps ago stands now: the zoom first, about the hand, and then the slide; and past the step along the one before)
          const t = ((i + 0.5) / N) * res.steps, f = zoom ? Math.exp(zoom * t) : 1, at = deepUnproject(d, W, H, hand[0] + f * (x - hand[0]), hand[1] + f * (y - hand[1]));
          if (!at) return NaN;
          const own = Math.min(t, 1), more = t - own, p = more > 0 && !zoom ? apply(now.back(1), apply(steps[1].back(more), at.p)) : apply(now.back(t), at.p);
          sum += share[i] * board(d0, apply(V, p));
        }
        return sum;
      };
      let err = 0, sharp = 0, worst = 0, n = 0;
      for (const [x, y] of SPOTS) {
        const want = light(x, y);
        if (!Number.isFinite(want)) continue;
        const got = pane.light(x, y), off = Math.abs(got - want), at = deepUnproject(d, W, H, x, y);
        n++; err += off; worst = Math.max(worst, off); sharp += Math.abs(board(d0, apply(V, at.p)) - want);
      }
      const line = `${what}: ${(100 * err / n).toFixed(2)} % of white off, ${(100 * worst).toFixed(1)} at the most, a sharp one ${(100 * sharp / n).toFixed(1)} (${res.steps.toFixed(2)} steps, ${n} places)`;
      seen.push(line);
      if (!(err / n < 0.012 && err < 0.25 * sharp)) away.push(line);
    }
  } finally { pane.restore(); }
  assert.deepEqual(away, [], seen.join('\n'));
});

test('a picture that moves past 16 times ends where the sharp ones do, in a slide, a flick and a zoom: the ground that the shutter is handed goes on for two px past the rim', () => {
  // (black, that ground was not seen there. On a surface with cusps the Quotient and the Pants have their own mean colour for it since Mon 28 Dec 2026, and the two lanes met here: under a slide by the cusp of 23∞ at 20 times the disc was two px larger than at rest, in a bright line)
  const pane = paneOf(W, H), away = [], N = 200; let half = 0;
  try {
    for (const chart of ['disc', 'klein']) for (const [z, px, zoom] of [[18, 14, 0], [28, 14, 0], [18, 60, 0], [18, 0, 0.04], [18, 0, -0.04], [28, 0, 0.04], [28, 0, -0.04]]) {
      const G = cameraAt(chart, z, true), d = G.deep, { nx, ny, h0Px, kap } = d, hand = [420, 250], out = (x, y) => Math.hypot(x - W / 2 + (1 / kap - h0Px) * nx, y - H / 2 + (1 / kap - h0Px) * ny) - 1 / kap;
      let res = null;
      pane.wait(1000); pane.chain.noteSharpFrame();
      for (let i = 0; i < 3; i++) res = pane.draw(([u, v]) => (out(u * W, (1 - v) * H) < 2 ? 1 : 0), { chart, zoom: z, deep: d, pictureKey: 'a disc', motion: { ...(px ? motionOf(G, px, 0.5) : { X: { k: 0, br: 0, bi: 0 }, step: STEP }), ...(zoom && { zoomLog: zoom, zoomAbout: [hand[0] - W / 2, hand[1] - H / 2] }), zoomTravelPx: 2 * Math.abs(zoom) * 600 } });
      const share = exposureWeights(N, res.steps - 1);
      for (const beside of [-90, 0, 70]) for (const off of [-12, -6, -2, 0, 1, 1.8, 4, 9]) {
        // (so far outside of the rim, straight off it)
        const mx = W / 2 - (1 / kap - h0Px) * nx, my = H / 2 - (1 / kap - h0Px) * ny, a = Math.atan2(ny, nx) + beside * kap, [x, y] = [mx + (1 / kap + off) * Math.cos(a), my + (1 / kap + off) * Math.sin(a)];
        let wants = 0;
        for (let i = 0; i < N; i++) { const f = Math.exp(zoom * ((i + 0.5) / N) * res.steps); wants += share[i] * Math.min(1, Math.max(0, 0.5 - 2 * out(hand[0] + f * (x - hand[0]), hand[1] + f * (y - hand[1])))); }
        const is = linChanToSrgb(pane.light(x, y)); if (wants > 0.1 && wants < 0.9) half++;
        if (Math.abs(is - wants) > 0.1) away.push(`${chart} at ${z} times, ${px ? `${px} px a picture` : `a zoom by ${zoom}`}, ${off} px outside of the rim: ${is.toFixed(2)} of the ground, and it is there for ${wants.toFixed(2)} of the exposure`);
      }
    }
  } finally { pane.restore(); }
  assert.deepEqual(away, []);
  assert.ok(half > 20, `${half} places that the rim runs through or goes by`);
});

test('a hand zooms in through 16 times and out again, and every picture is exposed over the way that its places came, whatever the chart and wherever the hand', (t) => {
  for (const [chart, sig, turn = 0] of [['disc', '3333'], ['klein', '3333'], ['uhp', '3333'], ['uhp', '3333', 0.7], ['band', '3333']]) for (const [x, y] of [[560, 210], [260, 420]]) for (const beside of [0, 9]) {
    const p = pageOn(t, sig, chart, { turn });
    while (p.z() < 14.6) p.hand(Math.min(0.2, Math.log(14.61 / p.z())), x, y);
    p.picture(); p.picture();
    let through = 0, asked = 0;
    for (const by of [...Array(9).fill(0.035), ...Array(9).fill(-0.035)]) {
      const mode = p.mode();
      p.hand(by / 2, x, y); p.hand(by / 2, x, y); if (beside) p.slide(beside, -beside / 2);
      const { blurActive } = p.picture(), passes = mode !== p.mode(), what = `${chart}${turn ? ' turned' : ''} at ${p.z().toFixed(2)} times (camera ${mode} to ${p.mode()}), ${by > 0 ? 'in' : 'out'} about ${x}, ${y}${beside ? ' with a slide' : ''}`;
      through += passes;
      assert.ok(blurActive, `${what}: it is exposed`);
      // (the picture in which a straight chart takes over from the camera, or that from it, lays the strip and the half-plane anew: their places are asked for no slide of their own there)
      for (const [a, b] of [[x, y], [450, 310], [120, 100], [780, 520]]) {
        const went = p.went(a, b), read = p.reads(a, b); if (!went) continue; asked++;
        const off = Math.hypot(read.by[0] - read.share * went[0], read.by[1] - read.share * went[1]);
        assert.ok(off < (passes ? (beside ? 12 : 1.5) : 0.8), `${what}: what stood at ${a}, ${b} has come ${went.map((v) => v.toFixed(1))} px, and is read ${read.by.map((v) => v.toFixed(1))} px off, ${read.share.toFixed(2)} of the way`);
      }
    }
    assert.equal(through, 2); assert.ok(asked > 40);
  }
});
