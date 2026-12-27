// The shutter of the edges of the tiles at the end of Unfold (src/edge-shutter.js, and gl3.js, openOnEdges), by the words that the card is handed, run in Node (_glsl-card.js).
//
// His note of Sat 26 Dec 2026, 13:41: "After unfolding, if I slide, the motion blur is not applied … I thought there was a shared way of doing motion blur, or why do I keep finding new cases?" At the end the Pattern is slid on a canvas of its own and
// exposed, and the edges over it stood sharp: beside the light of 160 sharp pictures they were off by 20 levels of 255 in the mean at 40 px a picture on his view, and by 38 at 12 px.
//
// Until Sun 27 Dec 2026 it took four passes over the pane and all of what lies round it, as fine as the canvas up to 40 px a picture: 4 to 8 ms of an M4 on a flat surface, and frames came late. It takes two for a slow slide, and three coarse ones.
//
// What is asked: that a place is looked for where it stood, in the disc, in Klein's, in the plane and on the globe, under a slide, a turn, a zoom and two of them at once; that it is so for as long as the page's rule says (exposure.js), and as light;
// that what stands comes out as it went in, and that where there is nothing there is nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shader } from './_glsl-card.js';
import { createEdgeShutter, planOf, SHUT_FRAGMENT } from '../src/edge-shutter.js';
import { EDGE_FRAGMENT, WIDE } from '../src/open-edges.js';
import { exposureShare, exposureSteps, softEnd } from '../src/exposure.js';
import { lightIn, lightOut } from '../src/gl-math.js';
import { backTo } from '../src/printed-unfold.js';
import { PLANES, apply, mul, partWay } from '../src/three-planes.js';
import { poincareOf, seenAt } from '../src/disc-pole.js';
import { pageLook } from '../src/unfold-look.js';

const W = 900, H = 700, PX = 2;
/** The motion of the plane of that geometry that takes its middle by d to the right and a little down, and one that turns it. */
const slide = (kappa, d) => { const [c, s] = kappa > 0 ? [Math.cosh(d), Math.sinh(d)] : kappa ? [Math.cos(d), Math.sin(d)] : [1, d]; return mul(turn(-0.3), mul([c, 0, s, 0, 1, 0, kappa ? (kappa > 0 ? s : -s) : 0, 0, c], turn(0.3))); };
const turn = (a) => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1];
/** Pictures of one motion: lies(x), how the picture lay x steps ago, as printFrame says it. M: the motion of a step; zoom: how many times nearer it brought the picture, and about: about which place of the pane, -1 to 1. */
function motion([kappa, pole], M, zoom = 1, about = [0.3, -0.2]) {
  const plane = PLANES[kappa], way = partWay(plane, plane.inv(M)), camera = slide(kappa, 0.2);
  return (x) => { const k = zoom ** -x; return { kappa, pole, x: (k * 0.94 * H) / W, y: k * 0.94, shift: [about[0] * (1 - k), about[1] * (1 - k)], camera: x ? mul(x > 1 ? mul(way(x - 1), way(1)) : way(x), camera) : camera }; };
}
const PLANE = { 'the disc': [1, 1], 'Klein’s disc': [1, 0], 'the plane': [0, 1], 'the globe': [-1, 1] };
/** How far to slide the middle for so many px. */
const far = ([kappa, pole], px) => { const r = px / (0.47 * H); return kappa > 0 ? (pole ? 2 * Math.atanh(r) : Math.atanh(r)) : kappa ? Math.asin(r) : r; };
const WAYS = { 'a slide': (P, px) => motion(P, slide(P[0], far(P, px))), 'a turn': (P, px) => motion(P, turn(px / (0.47 * H))), 'a zoom': (P, px) => motion(P, slide(P[0], 0), 1 + px / (0.47 * H)), 'both': (P, px) => motion(P, slide(P[0], far(P, px / 2)), 1 + px / (0.94 * H)) };

/** The place of the plane that stands at a place of the pane in the picture f; null: none does. */
function under(f, [x, y]) {
  let p = [(x - f.shift[0]) / f.x, (y - f.shift[1]) / f.y];
  if (!f.kappa) return apply(PLANES[0].inv(f.camera), [...p, 1]);
  if (f.kappa > 0) p = poincareOf(...p, f.pole);
  const r = p[0] ** 2 + p[1] ** 2;
  if (r >= 1) return null;
  return apply(PLANES[f.kappa].inv(f.camera), f.kappa > 0 ? PLANES[1].lift(...p) : [...p, Math.sqrt(1 - r)]);
}
/** And where a place of the plane stands in it. */
const standsAt = (f, q) => { const p = apply(f.camera, q), [x, y] = f.kappa > 0 ? seenAt(p, f.pole) : p; return [x * f.x + f.shift[0], y * f.y + f.shift[1]]; };
/** A picture that is the plane's own and goes with it: soft bands, of an ink that covers up to all of the ground. */
const INK = [0.95, 0.42, 0.25], bands = (q) => { const s = Math.sin(5.3 * q[0] + 1.1) * Math.cos(4.1 * q[1] - 0.4), a = Math.max(0, s) ** 2; return [...INK.map((c) => c * a), a]; };

/**
 * The card, as far as the shutter asks it: a picture is worked out where it is looked at, by the shader's own text, as fine as one likes. `read(uv)` of each: the pixel there, or null where nothing was drawn, which nobody is to ask.
 * out: the canvas, asked by a place of the pane;  passes: how many pixels each of the passes had to do.
 */
function card() {
  const names = new Map(), uniforms = {}, canvas = { read: null, w: 0, h: 0 }, passes = [];
  let into = null, bound = null, port = [1, 1];
  const target = () => into?.tex ?? canvas, keep = (n, v) => { uniforms[n] = v; }, rows = (v, n) => Array.from({ length: v.length / n }, (_, i) => Array.from(v.slice(n * i, n * i + n)));
  const own = {
    createTexture: () => ({ read: null }), createFramebuffer: () => ({ tex: null }), createRenderbuffer: () => ({}), createVertexArray: () => ({}),
    bindTexture: (_, t) => { bound = t; }, texStorage2D: (_, n, format, w, h) => { Object.assign(bound, { w, h }); }, bindFramebuffer: (_, f) => { into = f; }, framebufferTexture2D: (a, b, c, t) => { into.tex = t; },
    viewport: (x, y, w, h) => { port = [w, h]; }, clear: () => { target().read = () => [0, 0, 0, 0]; },
    uniform1i: keep, uniform1f: keep, uniform2f: (n, ...v) => keep(n, v), uniform4f: (n, ...v) => keep(n, v), uniform4fv: (n, v) => keep(n, rows(v, 4)), uniformMatrix3fv: (n, t, v) => keep(n, rows(v, 9).map((m) => rows(m, 3))),
    drawArrays() {
      // (two pictures are looked up in for each other by turns: what was there as this was drawn is what is read)
      // (nor is anything lost between its pixels, where one is asked for by its number: they are taken to be so many times as fine)
      const run = shader(SHUT_FRAGMENT), { read } = bound, size = [bound.w, bound.h].map((v) => 64 * v), uFrom = Object.assign((at, lod, pixel) => read(pixel ? at.map((v, k) => (v + 0.5) / size[k]) : at), { size }), t = target(), [w, h] = port, { uBox: b, uInto } = uniforms, before = t.read;
      passes.push(((b[2] - b[0]) * uInto[0] * w * (b[3] - b[1]) * uInto[1] * h) / 4);
      run.set({ ...uniforms, uDrawn: !!uniforms.uDrawn, uShown: !!uniforms.uShown, uFrom });
      t.read = ([u, v]) => {
        const at = [(2 * u * (t.w || w)) / w - 1, (2 * v * (t.h || h)) / h - 1].map((c, i) => c / uInto[i]);
        return at[0] >= b[0] - 1e-9 && at[0] <= b[2] + 1e-9 && at[1] >= b[1] - 1e-9 && at[1] <= b[3] + 1e-9 ? run.run({ vAt: at }).oInk : t === canvas ? before([u, v]) : null;
      };
    },
  };
  const gl = new Proxy(own, { get(t, k) { if (k in t) return t[k]; if (!/^[A-Z0-9_]+$/.test(String(k))) return () => null; if (!names.has(k)) names.set(k, names.size + 1); return names.get(k); } });
  return { gl, program: { p: {}, u: new Proxy({}, { get: (t, k) => String(k) }) }, lay: (read) => { target().read = read; }, out: ([x, y]) => canvas.read([(x + 1) / 2, (y + 1) / 2]), passes, port: () => port };
}
/** The shutter's picture of a motion: at a place of the pane, what lies on the canvas. ink(q): what there is at a place of the plane */
function exposed(lies, step, { ink = bands, dark = true, coarse = false, soft = softEnd(step, 2, step, H), open = 1 } = {}) {
  const c = card(), S = createEdgeShutter(c.gl, c.program), { kappa } = lies(0), plan = planOf(step, open, soft);
  S.size(W * PX, H * PX, PX);
  S.expose({ lies, step, plan, dark, coarse }, (f, w, h, px) => {
    // (f is for a pane that is as much larger as more is drawn round it: a place of the drawing, 0 to 1, is one of that)
    c.told = { px, dense: c.port()[0] / w };
    assert.ok(Math.abs(f.x * w - lies(0).x * W) < 0.2 * W && w >= W && h >= H && Math.abs(c.told.dense - (coarse ? 1 : PX)) < 0.01);
    c.lay(([u, v]) => { const q = under(f, [2 * u - 1, 2 * v - 1]); return q && !(kappa < 0 && q === null) ? ink(q) : [0, 0, 0, 0]; });
  });
  return { ...c, plan };
}
const GROUNDS = { dark: [16, 81], light: [64, 255] }, dec = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const graysOf = (dark) => { const [a, b] = GROUNDS[dark ? 'dark' : 'light']; return [lightOut(dec(a / 255)), lightOut(b / 255)]; };

test('the moments of the two passes lie as the page’s rule has the exposure, for as long, and no two in one place', () => {
  for (const step of [0.4, 1, 3, 8, 14, 20, 26, 40, 90, 290]) {
    const soft = softEnd(step, 2, step, 900), p = planOf(step, 1, soft), at = [];
    for (let i = 0; i < p.taps1; i++) for (let j = 0; j < p.taps2; j++) at.push(i / p.taps1 + ((j + 0.5) * (1 + p.soft)) / (p.taps1 * p.taps2));
    at.sort((a, b) => a - b);
    assert.ok(Math.abs(p.steps - exposureSteps(step, 2, step, 900)) <= 0.08, `${step} px: open for ${p.steps} steps, and the rule has ${1 + soft}`);
    assert.ok(at.every((x, i) => !i || x - at[i - 1] > 1e-6), `${step} px: ${at.length} moments`);
    // (so much of its light has come by the time that so many of them have)
    const e = p.soft / p.taps1; let off = 0; at.forEach((x, i) => { off = Math.max(off, Math.abs(exposureShare(x, e) - (i + 0.5) / at.length)); });
    assert.ok(off < 0.045, `${step} px: they are off the shape by ${off}`);
    assert.ok(p.taps1 + p.taps2 <= (step < 16 ? 15 : 28), 'and a pixel is looked up no oftener than that, least where the drawing is as fine as the canvas');
    // (a line is 1.1 px wide and has a soft side to it: it shows no gap where most of the light is, up to a swipe of 90 px a picture; from there on each moment is worth a level or two of 255)
    const core = at.slice(Math.floor(at.length / 10), Math.ceil(0.9 * at.length)), gap = Math.max(...core.slice(1).map((x, i) => x - core[i])) * step;
    if (step < 91) assert.ok(gap < 1.8, `${step} px: a gap of ${gap} px`);
  }
  assert.deepEqual(planOf(20, 0.5, 0).steps, 0.5, 'a shutter that is open for half of a step');
});

test('a pixel is looked up where what stood there then lies in the drawing, in every geometry and under every motion', () => {
  const SIZE = [W / 2, H / 2];
  for (const [where, P] of Object.entries(PLANE)) for (const [what, make] of Object.entries(WAYS)) for (const step of [2, 40, 90]) {
    const lies = make(P, step), was = lies(0.5), of = [0, 0.5, 1].map(lies), ways = of.map((now) => backTo(was, now)), run = shader(SHUT_FRAGMENT);
    const rows = (v) => [v.slice(0, 3), v.slice(3, 6), v.slice(6)];
    run.set({ uBack: ways.map((w) => rows(w.back)), uNow: ways.map((w) => w.now), uThen: ways[0].then, uKind: P, uRoom: [0.5, 0.5], uUnder: [0.1, 0.6], uMany: 1, uDrawn: false, uShown: false, uFrom: ([u, v]) => [u, v, 0, 1] });
    for (const s of [0, 0.25, 0.5, 0.8, 1]) for (const at of [[0, 0], [0.4, 0.3], [-0.5, 0.45], [0.1, -0.7], [-0.6, -0.2]]) {
      const q = under(lies(s), at), said = run.run({ vAt: at, uFirst: s }).oInk;
      if (!q) continue;
      const seen = P[0] >= 0 || apply(was.camera, q)[2] >= 0;
      if (!seen) continue;
      const is = standsAt(was, q), got = [0, 1].map((k) => 2 * (2 * said[k] - 1)), off = Math.hypot(...[0, 1].map((k) => (got[k] - is[k]) * SIZE[k]));
      // (where the picture had not reached the pixel yet for a part of the way, hard by the rim, the curve is a guess for as long)
      assert.ok(off < (!of.every((f) => under(f, at)) ? 8 : step > 60 ? 1.6 : 0.25), `${where}, ${what} of ${step} px, ${s} of the way, at ${at}: ${off.toFixed(3)} px off`);
    }
  }
});

test('what comes of it is the light of all the pictures on the way, over the dark gray and over the light one', () => {
  for (const [where, P] of Object.entries(PLANE)) for (const [what, make] of Object.entries(WAYS)) for (const [step, dark, coarse] of [[6, true, false], [30, false, true], [70, true, true]]) {
    const lies = make(P, step), { out, plan } = exposed(lies, step, { dark, coarse }), [g0, g1] = graysOf(dark), n = 240, long = plan.steps, soft = plan.soft / plan.taps1;
    // (the last of them lies just within the rim, where a zoom that brings the picture nearer had none of it as it began: nothing stood there then, and that is so much of its light. The edges had all of theirs up to the rim, in rings)
    for (const at of [[0.05, 0.1], [0.42, 0.33], [-0.45, 0.4], [0.2, -0.6], [0.02, -0.88]]) {
      const sum = [0, 0, 0, 0];
      for (let i = 0; i < n; i++) {
        const w = exposureShare(((i + 1) / n) * long, soft) - exposureShare((i / n) * long, soft), q = under(lies(((i + 0.5) / n) * long), at), [r, g, b, a] = q ? bands(q) : [0, 0, 0, 0];
        [r, g, b].forEach((c, k) => { sum[k] += w * lightIn(c + (1 - a) * g0); sum[3] += (w * lightIn(c + (1 - a) * g1)) / 3; });
      }
      const got = out(at), over = (g) => [0, 1, 2].map((k) => lightIn(got[k] + (1 - got[3]) * g)), off = Math.max(...over(g0).map((v, k) => Math.abs(v - sum[k]))), light = Math.abs(over(g1).reduce((s, v) => s + v / 3, 0) - sum[3]), whole = [0, 0.5, 1].every((x) => under(lies(x * long), at));
      // (so many places stand for all of the way: at the end of a soft end a band goes by in two or three of them)
      assert.ok(Math.max(off, light) < (whole ? 0.02 : 0.05), `${where}, ${what} of ${step} px, at ${at}: the light is ${off.toFixed(4)} off over the dark gray, and ${light.toFixed(4)} over the light one`);
    }
  }
});

test('what stands comes out as it went in, whatever its ink and however much of the ground is seen through it, and where nothing is there is nothing', () => {
  // (by eight bits, as the card keeps them on the way: a colour by the curve of the screen, and the fourth number as it is)
  const enc = (l) => (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055), kept = ([r, g, b, a]) => [...[r, g, b].map((l) => dec(Math.round(255 * enc(l)) / 255)), Math.round(255 * a) / 255];
  for (const dark of [true, false]) {
    const run = shader(SHUT_FRAGMENT), uUnder = graysOf(dark);
    run.set({ uUnder });
    const { seams, mirror, copy } = pageLook({ front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], ink: dark ? [0.93, 0.93, 0.95] : [0.13, 0.13, 0.16] }, dark);
    for (const rgb of [...seams, mirror, copy]) for (const a of [0, 0.2, 0.31, 0.5, 0.77, 1]) {
      const ink = [...rgb.map((c) => c * a), a], back = run.call('asInk', kept(run.call('asLight', ink)));
      back.forEach((v, k) => assert.ok(255 * Math.abs(v - ink[k]) < (a ? 1.7 : 0.45), `${dark ? 'by night' : 'by day'}, ${rgb} at ${a}: ${back.map((x) => (255 * x).toFixed(1))} for ${ink.map((x) => (255 * x).toFixed(1))}`));
    }
  }
  for (const [where, P] of Object.entries(PLANE)) {
    const none = exposed(WAYS['a slide'](P, 30), 30, { ink: () => [0, 0, 0, 0], coarse: true }).out([0.1, 0.2]);
    assert.ok(none.every((v) => 255 * Math.abs(v) < 0.45), `${where}: ${none}`);
    // (one colour all over it stays that, wherever it goes: also hard by the edge of the pane, and of the globe)
    for (const at of [[0, 0], [0.55, 0.5], [-0.68, 0.02], [0.02, -0.92]]) { const all = exposed(WAYS['a slide'](P, 60), 60, { ink: () => [0.2, 0.4, 0.1, 0.5], coarse: true }).out(at); [0.2, 0.4, 0.1, 0.5].forEach((v, k) => assert.ok(255 * Math.abs(all[k] - v) < 1, `${where}, at ${at}: ${all}`)); }
  }
});

test('what it needs is made once for a canvas, given back with the edges, and drawn with ahead with nothing to see', () => {
  const made = [], gone = [], c = card(), { gl } = c, seen = [];
  const S = createEdgeShutter(new Proxy(gl, { get: (t, k) => (k === 'createTexture' ? () => { const x = { read: null }; made.push(x); return x; } : k === 'deleteTexture' ? (x) => { gone.push(x); } : k === 'drawArrays' ? () => { seen.push(k); } : t[k]) }), c.program);
  assert.deepEqual([[1600, 1400], [1800, 1400], [1800, 1400]].map(([w, h]) => S.size(w, h, 2)), [true, true, false]);
  assert.deepEqual([made.length, gone.length, made.slice(4).map(({ w, h }) => [w, h])], [8, 4, [[900 + 128, 700 + 128], [900 + 128, 700 + 128], [1800 + 64, 1400 + 64], [1800 + 64, 1400 + 64]]], 'for a pane of another size anew: a coarse pair and one as fine as the canvas, with so much of what lies beside it');
  // (the first of them into each of the two pictures, which are not alike to the card: one has a depth)
  let drew = 0; for (const n of [0, 1, 2]) S.first(n, () => { drew++; });
  assert.deepEqual([made.length, gone.length, drew, seen.length], [14, 10, 1, 3]);
  S.drop(); S.drop(); assert.equal(gone.length, 14);
  // (come back to, the end of Unfold has the canvas that it had, and what the page has learned of the card since holds: gl3.js, edgeGuard)
  assert.equal(S.size(1800, 1400, 2), false); S.drop(); made.length = 14;
  // (a screen of one pixel to a CSS pixel has them all as fine as that)
  S.size(900, 700, 1); assert.equal(made.length, 16);
});

test('a slow slide is looked up in two passes as fine as the canvas and a swift one in coarse ones, and neither does more than the pane and what little comes in beside it', () => {
  const pane = W * H * PX * PX;
  for (const [step, coarse, most] of [[3, false, 2.06], [9, false, 2.06], [20, true, 1.7], [150, true, 1.8]]) {
    const { passes } = exposed(WAYS['a slide'](PLANE['the plane'], step), step, { coarse }), all = passes.reduce((s, v) => s + v, 0) / pane;
    assert.deepEqual([passes.length, all < most], [coarse ? 3 : 2, true], `${step} px: ${passes.map((v) => (v / pane).toFixed(2)).join(' + ')} of the canvas`);
  }
});

// (found before the release of Sun 27 Dec 2026: the screen gives a pixel that a light line half covers a fifth of its light, and in the coarse pictures more of a thin line is such pixels. On ∗642 the mirrors had 100.9 of light at 9.7 px a picture
//  drawn fine, and 84.3 drawn coarse: all of them went paler in the one picture in which a hand came past 10 px, and brighter again below 8)
test('an edge has as much light where it is drawn in coarse pixels as in fine ones, the thinnest too, on the dark and on white', () => {
  const run = shader(EDGE_FRAGMENT), told = [false, true].map((coarse) => exposed(WAYS['a slide'](PLANE['the plane'], 9), 9, { coarse }).told);
  assert.ok(told[0].dense > 1.9 && told[1].dense < 1.1);
  // (what a line so wide has of light, or takes from white, in the pixels of a drawing: wherever its middle falls among them)
  const lightOf = ({ px, dense }, wide, on) => {
    let sum = 0; const shifts = 24;
    run.set({ uPen: [0, 0, px, 1], vInk: [on ? 0 : 1, on ? 0 : 1, on ? 0 : 1, 1] });
    for (let i = 0; i < shifts; i++) for (let k = -8 * dense; k <= 8 * dense; k++) { const o = run.run({ vLine: [10, (k + i / shifts) / dense, 20, Math.max(1, wide)] })?.o; if (o) sum += Math.abs(lightIn(o[0] + (1 - o[3]) * on) - lightIn(on)) / dense / shifts; }
    return sum;
  };
  for (const wide of Object.values(WIDE)) for (const on of [0, 1]) { const [fine, coarse] = told.map((t) => lightOf(t, wide, on)); assert.ok(Math.abs(coarse / fine - 1) < 0.02, `${wide} px wide, on ${on ? 'white' : 'black'}: ${(coarse / fine).toFixed(3)} of the light of the fine one`); }
});
