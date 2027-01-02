// A ball in the Jets that is brought nearer, and the window of finer ink over what is seen of it (src/fluid-sphere-zoom-gl.js): what is shown is the finer of the two inks, over all of the picture, and the page says how fine that is.
// His words of such a ball, *532 in Peirce's square, Mon 7 Dec 2026, 14:28: "it's actually quite blurry … But sometimes it's saying it's sharp".
// (Until Thu 31 Dec 2026 the window opened by the zoom alone and lay about the map's own middle, and the page counted the finer of the two inks, there. On an iPad every ball went softer at 1.48 times, 432 on the globe from 2.8 px of the screen to a texel to 5.0; and one at 5 times that a hand had
//  put aside in its pane had the window over a half of the picture, and 12 px to a texel in the other)
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { buildFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { buildJets, jetPackets, JET_ENGINE } from '../src/jets.js';
import { inkKind } from '../src/fluid-shaders-common.js';
import { flag, resetFlags, setFlags } from '../src/flags.js';
import { sphereChartGeom, sphereChartsFor, sphereScaleAt, sphereSubtype, sphereZoomEnds, unprojectSphere, isSheetChart, SPHERE_CHARTS } from '../src/sphere-chart.js';
import { cubeStepCss, sphereDyeCoverage } from '../src/fluid-ppt.js';
import { computeSphereChildPlan, screenToWorld } from '../src/fluid-child-plan.js';
import { SPHERE_ZOOM_SPLAT_DYE_FS } from '../src/fluid-sphere-zoom-shaders.js';
import { apply3, axisTurn, mul3 } from '../src/gl-math.js';
import { pick } from '../tools/lib/devices.mjs';
import { flatEngine } from './_fluid-card.js';

const BALLS = ['432', '532', '*532', '2*2', '332', '3*2', '222', '*'], HIS = ['laptop', 'ipad-chrome', 'pixel-10'], I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const CARDS = { laptop: ['desktop', 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5 Max, Unspecified Version)'], 'ipad-chrome': ['tablet', 'Apple GPU'], 'pixel-10': ['phone', 'ANGLE (Imagination Technologies, PowerVR D-Series DXT-48-1536, OpenGL ES 3.2)'] };
const at95 = (list) => { const s = [...list].sort((a, b) => a - b); return s[Math.round(0.95 * (s.length - 1))]; }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The page's engine on one of his screens, on a card that draws nothing and keeps what it is told. */
function screen(id) {
  const { viewport: { width: W, height: H }, dpr } = pick(id)[0], [kind, card] = CARDS[id], e = flatEngine(kind, undefined, undefined, card); let now = null;
  e.f.setTuning({ ...JET_ENGINE, multiscale: false });
  const s = {
    e, W, H, id,
    /** The ball as an address opens it in a chart. */
    open(sig, chart) { const m = makeModel(parseSignature(sig)), d = buildFluidDomain(m), p = picToDomMatrix(m, d); now = { m, d, chart, p, at: null }; e.f.setDomain(d, { preserve: false, burst: false, chart }); return now; },
    /** A picture of it at a zoom, `dt` seconds after the last. `off`: how far aside its middle stands, in the radius that it has at a zoom of 1 (a round map stands beside the controls besides, open-space.js); `view`: how it is turned; `pan`: where a hand has slid a sheet; `moves`: a hand is at it. */
    frame(zoom, { dt = 0.1, tier = 0, off = null, view = null, pan = null, moves = false } = {}) {
      const { chart, p } = now, picToDom = { ...p, ...(view && { view }), ...(pan && { peircePan: pan }) }, round = !isSheetChart(chart), fitW = off && round && chart !== 'stereo' && kind !== 'phone' ? 0.777 * W : W, base = 0.47 * Math.min(fitW, H), at = [fitW / 2 + (off?.[0] || 0) * base, H / 2 + (off?.[1] || 0) * base];
      now.at = { zoom, fitW, cx: at[0], cy: at[1], Rpx: base * zoom, view: picToDom.view, pan: picToDom.peircePan }; e.draws.length = 0; e.f.step(dt, { tier }); e.wait(1000 * dt);
      e.f.render({ W, H, dpr, chart, zoom, picToDom, tier, zooming: moves, ...(off ? { fitW, cx: at[0], cy: at[1], Rpx: base * zoom } : null) }); return e.f.stats();
    },
    rest(zoom, n = 13, how = {}) { let st = null; for (let i = 0; i < n; i++) st = s.frame(zoom, how); return st; },
    /** The window as its last pass is told it, or null: half its side on the stereographic picture about its middle, its texels a side, its weight and its frame. */
    window() { const d = e.draws.filter((x) => x.u.uChildDyeRes !== undefined && x.u.uBInv).at(-1); return d ? { half: d.u.uHalfR, res: d.u.uChildDyeRes, weight: d.u.uBlendWeight, B: d.u.uBInv } : null; },
    /** Over the picture as it stands, px of the screen to a texel: of the ball's own ink, `face` texels to a side of its cube, and of what is shown, that with the window `w` over it; and over how much of the picture that window is whole. */
    texels(face, w = null) {
      const { chart, at } = now, G = { ...sphereChartGeom(chart, W, H, at.pan, at.zoom, at.fitW), cx: at.cx, cy: at.cy }, to = screenToWorld(at.view), px = [], k = e.f.getFidelityMetrics().canvasW / W; let whole = 0;
      for (let y = 5; y < H; y += H / 20) for (let x = 5; x < W; x += W / 26) {
        const q = unprojectSphere(G, x, y)?.p; if (!q || (chart === 'globe' && q[2] < 0.25)) continue;
        const v = apply3(to, q), scale = Math.min(sphereScaleAt(G, q), 10 * G.S); let step = cubeStepCss(G, to, q, v, face, scale);
        if (w) { const [a, b, c] = [0, 1, 2].map((i) => dot([w.B[i], w.B[3 + i], w.B[6 + i]], v)), r = [a / (1 + c), b / (1 + c)], out = Math.max(Math.abs(r[0]), Math.abs(r[1]));
          if (c > -0.5 && out < w.half) { const over = sphereDyeCoverage(out / (2 * w.half), w.weight); if (over > 0.9) whole++; step += ((4 * w.half) / w.res / (1 + dot([...r, 0], [...r, 0])) * scale * (chart === 'lambert' ? Math.sqrt(2 / (1 + q[2])) : 1) - step) * over; } }
        px.push(step * k);
      }
      return { px, whole: whole / px.length };
    },
    says: () => e.f.getFidelityMetrics().worstPpt,
    close() { resetFlags(); e.restore(); },
  };
  return s;
}
const chartsOf = (sig) => sphereChartsFor(sphereSubtype(makeModel(parseSignature(sig))));

test('brought nearer, a ball in the Jets is nowhere shown coarser than in its own ink, on every map and on each of his screens; near by it is finer; and where the window lies the page tells what is shown', () => {
  let views = 0, opened = 0;
  for (const [n, id] of HIS.entries()) {
    const s = screen(id), late = [];
    try {
      SPHERE_CHARTS.forEach((chart, c) => [1.4, 1.6, 2, 3, 5].filter((z) => z <= sphereZoomEnds(chart)[1]).forEach((zoom, z) => {
        // (three of the eight balls each, by turns: the whole of it is a sweep of 2,088 views)
        for (const sig of [0, 3, 6].map((k) => BALLS[(n + c + z + k) % BALLS.length]).filter((sig) => chartsOf(sig).includes(chart))) {
          setFlags({ 'fluid.sphereZoom': false }); s.open(sig, chart); const alone = s.texels(s.rest(zoom, 3).sphereDyeFaceRes).px; resetFlags(); assert.ok(flag('fluid.sphereZoom'));     // (the ball without a window, asked of the engine itself)
          s.open(sig, chart); const st = s.rest(zoom), w = s.window(), { px, whole } = s.texels(st.sphereDyeFaceRes, w), what = `${id}, ${sig} ${chart} ${zoom}`;
          const worst = at95(px) / at95(alone), mean = Math.exp(px.reduce((sum, v, i) => sum + Math.log(v / alone[i]), 0) / px.length); views++; opened += w ? 1 : 0;
          // (the window goes by the mean over all the ways that a ball can be turned, so that a turn of it brings none and takes none away: by one of them it is up to 5 in 100 the coarser in the mean where it has just come, and the finer at its worst places even there)
          if (worst > (w ? 1.001 : 1.03) || mean > 1.05) late.push(`${what}: ${worst.toFixed(2)}, ${mean.toFixed(2)} in the mean`);
          if (zoom === 5 && id !== 'ipad-chrome') assert.ok(w && mean < 0.95, `${what}: ${mean.toFixed(2)} of a texel of the ball's own ink`);
          if (whole > 0.99) assert.ok(s.says() > 0.88 * at95(px) && s.says() < 1.12 * at95(px), `${what}: the page says ${s.says().toFixed(2)} px to a texel, and there are ${at95(px).toFixed(2)}`);
        }
      }));
      assert.deepEqual(late, [], `${late.length} views are shown coarser than the ball's own ink`);
    } finally { s.close(); }
  }
  assert.ok(views >= 270 && opened > 120, `${views} views, ${opened} of them under a window`);
});

test('the window lies over what the pane shows of the ball, whole, wherever a hand has brought it, beside the controls too; after a zoom and after a turn it is as fine as the one that a link opens there', () => {
  for (const id of HIS) {
    const s = screen(id);
    try {
      for (const [k, chart] of ['globe', 'stereo', 'projdisc', 'lambert'].entries()) for (const place of [[0.3, 0.1], [0.6, -0.4], [-0.5, 0.3]]) for (const zoom of [2, 3.5, 5]) {
        const off = (z) => place.map((x) => -x * (z - 1)), sig = BALLS[(k + 2 * zoom) % 6], what = `${id}, ${sig} ${chart} at ${zoom} about ${place}`, turned = mul3(axisTurn(0.6, 0.8, 0, 0.9), I3);
        s.open(sig, chart); const st = s.rest(zoom, 14, { off: off(zoom) }), link = s.window(), { px, whole } = s.texels(st.sphereDyeFaceRes, link);
        // (a tablet's window is the finer from some three times on, on the flat maps from five; and the equal-area disc shows the far side of the ball round its rim, so much of it there that no window can have it all)
        if (link && zoom > (chart === 'lambert' ? 4 : 3)) { assert.ok(link && whole > (chart === 'lambert' ? 0.9 : 0.97), `${what}: whole over ${whole.toFixed(2)} of the picture`); const own = at95(s.texels(st.sphereDyeFaceRes).px); assert.ok(at95(px) < own && (chart === 'lambert' || at95(px) < 6.2), `${what}: ${at95(px).toFixed(1)} px to a texel, and ${own.toFixed(1)} without the window`); if (whole > 0.97) assert.ok(s.says() > 0.9 * at95(px) && s.says() < 1.1 * at95(px), `${what}: the page says ${s.says().toFixed(2)}, and it is ${at95(px).toFixed(2)}`); }
        const same = (how, view) => { const w = s.window(); assert.equal(!!w, !!link, `${what}, ${how}`); if (!w) return; assert.ok(w.half > 0.995 * link.half && w.half < 1.061 * link.half, `${what}, ${how}: half a side of ${w.half.toFixed(3)}, a link has ${link.half.toFixed(3)}`);
          // (its middle, brought back into the picture)
          const mid = (B, v) => apply3(v || now.p.view || I3, [B[2], B[5], B[8]]), now = { p: { view: I3 } }, a = mid(w.B, view), b = mid(link.B, st0); assert.ok(Math.acos(Math.min(1, dot(a, b))) < 0.011 * w.half, `${what}, ${how}: its middle stands ${(Math.acos(Math.min(1, dot(a, b))) / w.half).toFixed(3)} of its half aside`); };
        const st0 = s.open(sig, chart).p.view || I3;
        s.rest(1, 3, { off: [0, 0] }); for (let i = 1; i <= 24; i++) { const z = zoom ** (i / 24); s.frame(z, { off: off(z), moves: true, dt: 1 / 30 }); } s.rest(zoom, 14, { off: off(zoom) }); same('after a zoom', st0);
        for (let i = 1; i <= 12; i++) s.frame(zoom, { off: off(zoom), dt: 1 / 30, view: mul3(axisTurn(0.6, 0.8, 0, (0.9 * i) / 12), st0) }); const view = mul3(turned, st0); s.rest(zoom, 14, { off: off(zoom), view }); same('after a turn', view);
      }
    } finally { s.close(); }
  }
});

test('over a sheet the window goes by the place that the pane shows, whole and no larger than that asks for: after a zoom in, a zoom out and a slide as fine as a link\'s; and no slide brings one or takes one away', () => {
  // (until Thu 31 Dec 2026 it had one side at every place, by the smallest scale that the sheet has: on Peirce's square a third larger than half of the places ask for. That day it had just grown a seventh, and after a zoom out all of the picture was up to a quarter coarser than on the day before)
  let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, part = {}, whole = [], steps = [];
  for (const id of HIS) {
    const s = screen(id);
    try {
      for (const chart of ['peirce', 'lee', 'mercator']) for (const zoom of [4.2, 5.4, 6.6]) for (let k = 0; k < 3; k++) {
        const { W, H } = s, pan = [3.7 * rnd(), chart === 'mercator' ? 2 * (rnd() - 0.5) : 3.7 * rnd()], view = mul3(axisTurn(0.6, 0.8, 0, 6 * rnd()), I3), how = { view, pan }, what = `${id}, ${chart} at ${zoom}, slid to ${pan.map((x) => x.toFixed(2))}`, plan = computeSphereChildPlan(chart, { W, H, zoom, peircePan: pan, view });
        s.open('532', chart); const { sphereDyeFaceRes } = s.rest(zoom, 14, how), link = s.window(); assert.ok(link, what); assert.ok(Math.abs(link.half - plan.wantHalfR) < 1e-6 && plan.wantHalfR <= plan.gateHalfR + 1e-12, what);
        (part[chart] ??= []).push(link.half / plan.gateHalfR); whole.push(s.texels(sphereDyeFaceRes, link).whole); if (k) continue;
        const same = (how) => { const w = s.window(); assert.ok(w && w.half > 0.99 * link.half && w.half < 1.061 * link.half, `${what}, ${how}: half a side of ${w?.half.toFixed(3)}, a link has ${link.half.toFixed(3)}`); };
        s.rest(1.2, 3, how); for (let i = 1; i <= 24; i++) s.frame(1.2 * (zoom / 1.2) ** (i / 24), { ...how, moves: true, dt: 1 / 30 }); s.rest(zoom, 14, how); same('after a zoom in');
        const from = sphereZoomEnds(chart)[1]; s.rest(from, 14, how); for (let i = 1; i <= 24; i++) s.frame(from * (zoom / from) ** (i / 24), { ...how, moves: true, dt: 1 / 30 }); s.rest(zoom, 14, how); same('after a zoom out');
        let was = null; for (let i = 60; i >= 0; i--) { s.frame(zoom, { view, pan: [pan[0] + 0.015 * i, pan[1] + 0.006 * i], dt: 1 / 60 }); const w = s.window(); assert.ok(w, `${what}: a slide takes it away`); if (was && Math.abs(w.half - was) > 1e-6) steps.push(Math.abs(Math.log(w.half / was))); was = w.half; } s.rest(zoom, 14, how); same('after a slide');
      }
    } finally { s.close(); }
  }
  const mid = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
  assert.ok(steps.length > 40 && mid(steps) < 0.08, `in a slide the side goes by ${(100 * mid(steps)).toFixed(0)} parts in a hundred from one lay to the next at half of ${steps.length}`);
  assert.ok(mid(part.peirce) < 0.88 && mid(part.mercator) < 0.97, `of the most that any place asks for, at half of the places: ${Object.entries(part).map(([chart, l]) => `${chart} ${mid(l).toFixed(2)}`).join(', ')}`); assert.ok(at95(whole.map((x) => -x)) < -0.9, `whole over ${Math.min(...whole).toFixed(2)} of the picture at the least`);
});

test('between 1.35 and 1.48 times a link has one picture, whatever stood on the card before it', () => {
  // (until Thu 31 Dec 2026 a ball under a window kept that window, for it was drawn a level lower there: on a tablet the one link opened with it or without, by whose programs were ready first)
  for (const id of HIS) {
    const s = screen(id);
    try {
      for (const chart of SPHERE_CHARTS) for (const zoom of [1.36, 1.42, 1.47]) {
        const seen = [null, ['peirce', zoom], ['lee', 2.2], [chart, 3]].map((before) => { if (before) { s.open('432', before[0]); s.rest(before[1]); } s.open('432', chart); const { sphereZoomActive, sphereDyeFaceRes } = s.rest(zoom); return `${sphereZoomActive ? 'a window' : 'none'}, a cube of ${sphereDyeFaceRes}`; });
        assert.deepEqual(new Set(seen).size, 1, `${id}, ${chart} at ${zoom}: ${seen.join('; ')}`);
      }
    } finally { s.close(); }
  }
});

test('a hand that takes the whole ball along in its pane does not have the window come and go; once it has put the ball down there is one where a link has one', () => {
  // (by the place of the ball now the window's ink is the finer and now the ball's own. Asked in every picture, at the zoom at which it comes, a slow hand on an iPad had it come and go four times in five seconds: Thu 31 Dec 2026, on the way here)
  let hands = 0, changed = 0;
  for (const id of HIS) {
    const s = screen(id);
    try {
      for (const chart of ['globe', 'stereo', 'projdisc', 'lambert']) {
        const opens = (zoom, off = [0, 0], n = 14) => { s.open('532', chart); return s.rest(zoom, n, { off }).sphereZoomActive; }, end = sphereZoomEnds(chart)[1]; let gate = 1.2; while (gate < end && !opens(gate, undefined, 3)) gate *= 1.03;
        if (gate === 1.2) continue;                         // (a phone has one from the first on)
        for (const zoom of [gate, gate / 1.03]) {
          const had = opens(zoom), went = []; let off = null, was = had; hands++;
          for (let i = 1; i <= 150; i++) { off = [1.4 * Math.sin(i / 27), 0.9 * Math.sin(i / 13)]; const is = s.frame(zoom, { off, dt: 1 / 60 }).sphereZoomActive; if (is !== was) went.push(`${is ? 'comes' : 'goes'} at picture ${i}`); was = is; }
          // (nearer than 1.48 times a phone's comes by the size of a texel as well, and stays then to a much smaller one: once, that is)
          assert.ok(went.length <= (id === 'pixel-10' ? 1 : 0), `${id}, ${chart} at ${zoom.toFixed(2)}: ${went.join(', ')}`);
          const st = s.rest(zoom, 26, { off }), is = st.sphereZoomActive, w = s.window(), { px } = s.texels(st.sphereDyeFaceRes, w), link = opens(zoom, off), own = s.texels(s.e.f.stats().sphereDyeFaceRes, s.window()).px, what = `${id}, ${chart} at ${zoom.toFixed(2)}, put down`; changed += is !== had ? 1 : 0;
          // (one that was there stays for as long as it is no coarser, where a link would open none)
          assert.ok(is || !link, `${what}: none, and a link has one`); const mean = Math.exp(px.reduce((sum, v, i) => sum + Math.log(v / own[i]), 0) / px.length); assert.ok(mean < (link ? 1.061 : 1.05), `${what}: ${mean.toFixed(2)} of a link's texel`);
        }
      }
    } finally { s.close(); }
  }
  assert.ok(hands >= 14 && changed > 2, `${hands} hands, and in ${changed} the ball was put down where the other ink is the finer`);
});

test('a slow zoom opens the window once on the way in and shuts it once on the way out, on every map and each of his screens, and there where its ink is the coarser again', () => {
  const seen = [];
  for (const id of HIS) {
    const s = screen(id);
    try {
      for (const chart of SPHERE_CHARTS) {
        const end = Math.min(5, sphereZoomEnds(chart)[1]), steps = Array.from({ length: 60 }, (_, i) => 1.2 * (end / 1.2) ** (i / 59)), goes = []; s.open('532', chart); s.rest(end); let was = s.rest(1.2, 30).sphereZoomActive;     // (near by first: a zoom makes no window that is not there yet, and until it was asked for so nothing came or went here)
        let into = 0, out = 0, weight = 0; for (const [i, zoom] of [...steps, ...steps.toReversed()].entries()) { const is = s.frame(zoom, { moves: true }).sphereZoomActive, now = s.window()?.weight ?? 0; if (is !== was) goes.push(`${is ? 'in' : 'out'} at ${zoom.toFixed(2)}`); if (now > 0) into ||= zoom; if (i >= 60 && now < weight - 1e-6) out ||= zoom; was = is; weight = now; }
        assert.ok(goes.length <= 2 && (goes[0] || 'in').startsWith('in'), `${id}, ${chart}: ${goes.join(', ')}`);
        // (and begins to go where its ink is no longer the finer, or from 1.24 times on as ever: on the page before it stayed until then with ink up to twice as coarse as the ball's own)
        if (into) { assert.ok(out > 0.9 * into || (into < 1.8 && out > 1.15), `${id}, ${chart}: in at ${into.toFixed(2)}, and going from ${out.toFixed(2)}`); seen.push(out); }
      }
    } finally { s.close(); }
  }
  assert.ok(seen.length >= 18 && Math.max(...seen) > 2.5, `${seen.length} windows went, from ${seen.map((z) => z.toFixed(2)).join(', ')}`);
});

test('of a jet\'s copies the window lays those that can reach a place that has come home, in one pass, and no place misses the others', () => {
  const N = 128, unit = (p) => { const l = Math.hypot(...p); return p.map((x) => x / l); }, fold = (u, v) => [(1 - Math.abs(v)) * (u >= 0 ? 1 : -1), (1 - Math.abs(u)) * (v >= 0 ? 1 : -1)];
  const encode = ([x, y, z]) => { const t = Math.abs(x) + Math.abs(y) + Math.abs(z); let u = x / t, v = y / t; if (z < 0) [u, v] = fold(u, v); return [u / 2 + 0.5, v / 2 + 0.5]; }, decode = (a, b) => { let u = a * 2 - 1, v = b * 2 - 1; const z = 1 - Math.abs(u) - Math.abs(v); if (z < 0) [u, v] = fold(u, v); return unit([u, v, z]); };
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, somewhere = () => { const z = 2 * rnd() - 1, t = 2 * Math.PI * rnd(), r = Math.sqrt(1 - z * z); return [r * Math.cos(t), r * Math.sin(t), z]; };
  const s = screen('laptop'), left = [];
  try {
    for (const sig of ['432', '532', '*532', '332', '3*2', '2*2', '*77', '229', '222', '*']) {
      const { m, d } = s.open(sig, 'globe'), set = buildJets(m, d), G = d.group, p0 = unit(d.p0 || [0, 0, 1]); let clock = 0, passes = 0, listed = 0, laid = 0, near = 9; s.rest(3);
      const table = Int32Array.from({ length: N * N }, (_, i) => { const p = decode(((i % N) + 0.5) / N, (Math.floor(i / N) + 0.5) / N); let best = -9, at = 0; G.forEach((g, k) => { const x = dot(apply3(g, p), p0); if (x > best) { best = x; at = k; } }); return at; });
      const homes = Array.from({ length: 1500 }, () => { const p = somewhere(), [u, v] = encode(p); return apply3(G[table[Math.min(N - 1, Math.floor(v * N)) * N + Math.min(N - 1, Math.floor(u * N))]], p); });
      for (let i = 0; i < 5; i++) {
        clock += 0.37; const pkts = jetPackets(set, clock, 1 / 60); for (const p of pkts) s.e.f.queueSplat({ ...p, sparks: 0 }); s.e.draws.length = 0; s.e.f.step(1 / 60, { tier: 0 }); const lays = s.e.draws.filter((x) => x.src.endsWith(SPHERE_ZOOM_SPLAT_DYE_FS)); passes = Math.max(passes, lays.length);
        const told = lays.flatMap(({ u }) => Array.from({ length: u.uCopyCount }, (_, k) => u.uSplatPR.slice(4 * k, 4 * k + 3).map((x) => x.toFixed(4)).join())); laid += told.length;
        for (const p of pkts) for (const cp of (p.splats || p.copies).slice(0, 12)) {
          const q = cp.ink || cp.p; listed++; if (told.includes([...new Float32Array(q)].map((x) => x.toFixed(4)).join())) continue;
          // (a spot with an edge has no ink from its radius on, another from 3.75 of it, and one of a narrow nozzle from so many times that as it is narrower: buildZoomSplatPktLoopGLSL)
          const kind = inkKind(p), ends = (p.dyeRadius || p.radius) * (kind > 0 ? 1 : 3.75 * Math.max(1, -kind)); near = Math.min(near, Math.min(...homes.map((h) => Math.hypot(h[0] - q[0], h[1] - q[1], h[2] - q[2]))) / ends);
        }
      }
      assert.equal(passes, 1, `${sig}: ${passes} passes over the window's ink`); assert.ok(near > 1, `${sig}: a copy that is left out is ${near.toFixed(2)} of its reach from a place that has come home`); left.push(1 - laid / listed);
    }
    assert.ok(Math.max(...left) > 0.6, `of the copies ${left.map((x) => x.toFixed(2))} are left out`);
  } finally { s.close(); }
});
