import test from 'node:test';
import assert from 'node:assert/strict';
import { listedRound, euclidChartGeom, euclidViewRadius, projectEuclid, riemannConeRadius, riemannLineRadius, unprojectEuclid } from '../src/euclid-chart.js';
import { EUCLID_WALLPAPERS } from '../src/euclid-rosette.js';
import { makeModel, featuresOf } from '../src/model.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { fixedEuclidFigures } from '../src/commas.js';
import { markRimInk } from '../src/marks.js';
import { scene } from '../src/pattern.js';
import { createEuclidDrawer } from '../src/euclid-draw.js';
import { lineCurve, traceCurve, flatCopies } from '../src/tc-copies.js';
import { tcGroup } from '../src/tc-kernel.js';
import { baseFluidDomain } from '../src/fluid-domain.js';

function faceInfinity(tilt = 0.05) {
  const c = Math.cos(tilt), s = Math.sin(tilt);
  return [1, 0, 0, 0, -c, s, 0, -s, -c];
}

function makeFakeCtx() {
  const ops = [];
  const rec = (kind, style, alpha, pathOps) => ops.push({ kind, style, alpha, ops: pathOps });
  return {
    ops,
    save() {}, restore() {}, setLineDash() {}, beginPath() {}, closePath() {}, clip() {},
    moveTo() {}, lineTo() {}, arc() {}, rect() {},
    createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }),
    globalAlpha: 1, lineWidth: 1, strokeStyle: '', fillStyle: '', font: '', textAlign: '', textBaseline: '',
    stroke(p) { if (p?.ops) rec('S', this.strokeStyle, this.globalAlpha, p.ops); },
    fill(p) { if (p?.ops) rec('F', this.fillStyle, this.globalAlpha, p.ops); },
    fillText() {}, strokeText() {}, fillRect() {},
    measureText: (s) => ({ width: String(s).length * 7 }),
  };
}

function installFakePath2D() {
  const prev = globalThis.Path2D;
  globalThis.Path2D = class {
    constructor() { this.ops = []; }
    moveTo(x, y) { this.ops.push(['M', x, y]); }
    lineTo(x, y) { this.ops.push(['L', x, y]); }
    quadraticCurveTo(cx, cy, x, y) { this.ops.push(['Q', x, y]); }
    arc(x, y, r) { this.ops.push(['A', x, y, r]); }
    closePath() { this.ops.push(['Z']); }
  };
  return () => { globalThis.Path2D = prev; };
}

test('riemannConeRadius and riemannLineRadius extend wallpaper reach beyond euclidViewRadius without changing rosettes/proj', () => {
  const G1 = euclidChartGeom('riemann', 1280, 800, { subtype: 'wallpaper', zoom: 1.5 });
  const Gz = euclidChartGeom('riemann', 1280, 800, { subtype: 'wallpaper', zoom: 4.0 });
  const Gcs = euclidChartGeom('riemann', 1280, 800, { subtype: 'wallpaper', zoom: 1.5, cellScale: 0.5 });

  assert.ok(riemannConeRadius(G1) > euclidViewRadius(G1) * 2, 'coneR grows past old 9.45 cap at z=1.5');
  assert.ok(riemannLineRadius(G1) > riemannConeRadius(G1), 'lineR extends beyond coneR for concentric lines');
  assert.ok(riemannConeRadius(Gz) > riemannConeRadius(G1), 'coneR increases with zoom');
  assert.ok(riemannConeRadius(Gcs) > riemannConeRadius(G1), 'coneR scales inversely with cellScale');

  const Gros = euclidChartGeom('riemann', 1280, 800, { subtype: 'rosette', zoom: 1.5 });
  const Gproj = euclidChartGeom('proj', 1280, 800, { subtype: 'wallpaper', zoom: 1.5 });
  assert.equal(riemannConeRadius(Gros), euclidViewRadius(Gros));
  assert.equal(riemannLineRadius(Gros), euclidViewRadius(Gros));
  assert.equal(riemannConeRadius(Gproj), euclidViewRadius(Gproj));
  assert.equal(riemannLineRadius(Gproj), euclidViewRadius(Gproj));
});

test('scene honors separate coneR and lineR across all 17 Euclidean wallpapers, and the bands along lines go as far as the cone points', () => {
  const sigs = [...EUCLID_WALLPAPERS.filter((k) => k !== '2222'), '2222'];
  for (const sig of sigs) {
    const m = makeModel(sig);
    const R = 6, coneR = 16, lineR = 26;
    const base = scene(m, R);
    const ext = scene(m, R, { coneR, lineR });
    if (base.cones.length) {
      const maxR = (list) => list.reduce((mx, x) => Math.max(mx, Math.hypot(x.p[0], x.p[1])), 0);
      assert.ok(maxR(ext.cones) > maxR(base.cones), `${sig}: coneR expands cone reach`);
    }
    if ((ext.lines && ext.lines.length) || (ext.glides && ext.glides.length)) {
      const allLines = [...(ext.lines || []), ...(ext.glides || [])];
      const baseLines = [...(base.lines || []), ...(base.glides || [])];
      const maxLineOff = (list) => list.reduce((mx, l) => {
        const tl = Math.hypot(l.t[0], l.t[1]) || 1;
        const ux = l.t[0] / tl, uy = l.t[1] / tl;
        const off = Math.abs(-uy * l.p[0] + ux * l.p[1]);
        return Math.max(mx, off);
      }, 0);
      assert.ok(maxLineOff(allLines) > maxLineOff(baseLines), `${sig}: lineR expands periodic line reach`);
      assert.ok(allLines.some((l) => l.step > 0), `${sig}: periodic lines annotate step`);
    }
    if (ext.rims && ext.rims.length) {
      // (until Thu 31 Dec 2026 they ended near R: the first picture of ∗× on the inverted plane at eight times was a plain disc in the middle half of the pane)
      const maxRim = ext.rims.reduce((mx, x) => Math.max(mx, Math.hypot(x.p[0], x.p[1])), 0);
      assert.ok(maxRim > coneR && maxRim < coneR + 4, `${sig}: rims go as far as coneR, and no farther than a cell past it (${maxRim.toFixed(1)})`);
    }
  }
});

test('euclid-draw renders wallpaper cone marks and periodic lines closer to the Riemann pole with smooth fading', () => {
  const restore = installFakePath2D();
  try {
    const drawE = createEuclidDrawer();
    const rv = faceInfinity(0.05);
    for (const sig of ['333', '442', '632', '2222', '*442', '*632', '236', 'o', 'xx']) {
      const m = makeModel(sig);
      const feats = featuresOf(m);
      const colors = feats.map((f) => f.color || '#56B4E9');
      const G = euclidChartGeom('riemann', 1280, 800, { subtype: 'wallpaper', zoom: 1.5, cellScale: sig === '632' || sig === '*632' || sig === '236' ? 0.5 : 1, riemannView: rv });
      const R = euclidViewRadius(G), coneR = riemannConeRadius(G), lineR = riemannLineRadius(G);
      const scOld = scene(m, R);
      const scNew = scene(m, R, { coneR, lineR });
      const orders = feats.map((_, i) => scNew.cones.find((c) => c.f === i)?.order || 0);
      const pole = [G.cx + G.Rpx * (-rv[2]), G.cy - G.Rpx * (-rv[5])];

      const runDraw = (scObj) => {
        const ctx = makeFakeCtx();
        drawE(ctx, {
          euclidGeom: G, W: G.W, H: G.H, cx: G.cx, cy: G.cy, Rpx: G.Rpx, scaleE: G.scaleE,
          dark: true, ground: '#111', edge: '#000', ink: '#e8e8ed', isFluid: true,
          colors, n: feats.length, orders, byF: feats.map(() => []), names: [],
          scene: scObj,
        });
        return ctx;
      };

      const ctxOld = runDraw(scOld);
      const ctxNew = runDraw(scNew);

      const minPoleDist = (entries) => {
        let best = Infinity;
        for (const entry of entries) {
          for (const op of entry.ops) {
            if (op[0] === 'Z') continue;
            const d = Math.hypot(op[1] - pole[0], op[2] - pole[1]);
            if (d < best) best = d;
          }
        }
        return best;
      };

      if (scNew.cones.some((c) => !c.port || c.corner)) {
        const coneFillsOld = ctxOld.ops.filter((e) => e.kind === 'F' && e.style === '#e8e8ed');
        const coneFillsNew = ctxNew.ops.filter((e) => e.kind === 'F' && e.style === '#e8e8ed');
        const dOld = minPoleDist(coneFillsOld);
        const dNew = minPoleDist(coneFillsNew);
        assert.ok(dNew < dOld, `${sig}: cone marks extend closer to pole (${dNew.toFixed(1)} < ${dOld.toFixed(1)})`);
        assert.ok(coneFillsNew.some((e) => e.alpha < 0.8), `${sig}: near-pole cone marks fade cleanly`);
      }
      if ((scNew.lines && scNew.lines.length) || (scNew.glides && scNew.glides.length)) {
        const lineStrokes = ctxNew.ops.filter((e) => e.kind === 'S' && e.style !== 'rgba(12,18,17,0.72)');
        assert.ok(lineStrokes.some((e) => e.alpha < 0.9), `${sig}: periodic lines use smooth fade buckets near pole`);
        const dLine = minPoleDist(lineStrokes);
        assert.ok(dLine > 10, `${sig}: periodic lines fade out cleanly before stacking at the exact pole pixel (${dLine.toFixed(1)})`);
      }
    }
  } finally {
    restore();
  }
});

test('far in on the ball the canvas\'s painter lays each line where it is, and nothing beside the picture: an address opens by it (n-1218-100234)', () => {
  const restore = installFakePath2D(), [W, H] = [1705, 1082];
  try {
    const drawE = createEuclidDrawer(), ball = faceInfinity(0.05), slack = 60;
    for (const [sig, print] of [['*632', 'drops'], ['22x', 'commas']]) for (const zoom of [1, 8, 60, 1000, 1e5]) {
      const m = makeModel(sig), feats = featuresOf(m), n = feats.length, det = modelOfEuclid(m.st).det, opts = { subtype: 'wallpaper', zoom, cellScale: det > 4.01 ? 2 / Math.sqrt(det) : 1, riemannView: ball };
      // the point of the plane at which one piece is as high as the picture at this zoom, or the nearest to it that a mirror or a glide goes through, in the middle of the picture
      const linesOf = (s) => [...(s.lines || []), ...(s.glides || [])], listed = (g) => scene(m, euclidViewRadius(g), { coneR: riemannConeRadius(g), lineR: riemannLineRadius(g), at: listedRound(g) });
      const one = euclidChartGeom('riemann', W, H, opts), far = one.stereoR * Math.sqrt(Math.max(0, (2 * one.Rpx * Math.SQRT2) / (one.stereoR * H) - 1)), l0 = linesOf(scene(m, 9, { at: [0.8 * far, 0.6 * far] })).reduce((best, l) => { const off = (x) => Math.abs((x.p[0] - 0.8 * far) * x.t[1] - (x.p[1] - 0.6 * far) * x.t[0]) / Math.hypot(...x.t.slice(0, 2)); return off(l) < off(best) ? l : best; });
      const tl = Math.hypot(l0.t[0], l0.t[1]), u = [l0.t[0] / tl, l0.t[1] / tl], along = (0.8 * far - l0.p[0]) * u[0] + (0.6 * far - l0.p[1]) * u[1], at = projectEuclid(one, [l0.p[0] + along * u[0], l0.p[1] + along * u[1], 1]);
      const G = euclidChartGeom('riemann', W, H, { ...opts, panX: W / 2 - at[0], panY: H / 2 - at[1] }), sc = listed(G), lines = linesOf(sc), byF = feats.map((_, i) => sc.cones.filter((c) => c.f === i)), stats = { round: 0, plain: 0, sizes: [] };
      const draw = (more) => { const ctx = makeFakeCtx(); drawE(ctx, { euclidGeom: G, W, H, cx: G.cx, cy: G.cy, Rpx: G.Rpx, scaleE: G.scaleE, zoom, dark: true, ground: '#111', edge: '#000', ink: '#e8e8ed', colors: feats.map(() => '#56B4E9'), n, orders: feats.map(() => 0), byF, names: [], scene: sc, ...more }); return ctx.ops; };
      // -- the lines over a fluid (and not the ones round the points' marks)
      const laid = [];
      for (const { ops } of draw({ isFluid: true }).filter((e) => e.kind === 'S' && e.style !== markRimInk(true))) for (let i = 1; i < ops.length; i++) if (ops[i][0] === 'L') laid.push([ops[i - 1][1], ops[i - 1][2], ops[i][1], ops[i][2]]);
      const beside = laid.filter(([x0, y0, x1, y1]) => Math.max(x0, x1) < -slack || Math.min(x0, x1) > W + slack || Math.max(y0, y1) < -slack || Math.min(y0, y1) > H + slack).length;
      let worst = 0, mid = Infinity;
      laid.forEach(([x0, y0, x1, y1], i) => {
        const L = Math.hypot(x1 - x0, y1 - y0); if (L > 0) mid = Math.min(mid, Math.abs((x1 - x0) * (H / 2 - y0) - (y1 - y0) * (W / 2 - x0)) / L);
        // (how far off its line the middle of a stretch is, where the picture has it: from the line as it is seen at its nearest point)
        const x = 0.5 * (x0 + x1), y = 0.5 * (y0 + y1), at = i % Math.ceil(laid.length / 120) === 0 && x > 0 && x < W && y > 0 && y < H && unprojectEuclid(G, x, y);
        if (at) worst = Math.max(worst, Math.min(...lines.map(({ p, t }) => { const k = ((at.p[0] - p[0]) * t[0] + (at.p[1] - p[1]) * t[1]) / (t[0] * t[0] + t[1] * t[1]), by = 1e-5 * Math.hypot(1, k), [a, b] = [k - by, k + by].map((k) => projectEuclid(G, [p[0] + k * t[0], p[1] + k * t[1], 1])); return Math.abs((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / Math.hypot(b[0] - a[0], b[1] - a[1]) + (Math.hypot(a[0] - x, a[1] - y) > 60 ? 99 : 0); })));
      });
      assert.ok(laid.length > 0 && !beside && worst < 0.5 && mid < 0.5, `${sig} at ${zoom}: ${laid.length} stretches, ${beside} of them beside the picture; ${worst.toFixed(2)} px off their lines, and the one through the middle ${mid.toFixed(2)}`);
      // -- the print's own figures, thousands of them at 8 times
      const figures = fixedEuclidFigures(m.st, print); stats.round = stats.plain = 0;
      draw({ commas: figures, commaStats: stats, marksOff: true });
      const copies = (stats.round + stats.plain) / Math.max(...figures.polys.map((p) => p?.length || 1));
      assert.ok(copies > 0 && (zoom < 8 || copies < sc.cones.length / 4) && (zoom < 60 || copies < 60), `${sig} at ${zoom}: ${copies.toFixed(0)} of ${sc.cones.length} copies are traced`);
    }
  } finally { restore(); }
});

test('lineCurve with long=true spans continuously across infinity on Riemann sphere', () => {
  const rv = faceInfinity(0.05);
  const G = euclidChartGeom('riemann', 1280, 800, { subtype: 'wallpaper', zoom: 1.5, riemannView: rv });
  const at = (p) => {
    const out = projectEuclid(G, p);
    return out[2] > 0 ? [out[0], out[1]] : null;
  };
  const curve = lineCurve('E', { n: [1, 0], c: 0 }, [0, 0, 1], riemannLineRadius(G), true);
  assert.ok(curve && typeof curve.far === 'function', 'long Euclidean lineCurve supplies far() in world distance');

  const pole = [G.cx + G.Rpx * (-rv[2]), G.cy - G.Rpx * (-rv[5])];
  const traced = traceCurve(curve, at, G.W, G.H);
  assert.ok(traced.long > 500, 'own line covers the visible sphere');
  let bestPoleDist = Infinity;
  for (const row of traced.rows) {
    for (const pt of row) bestPoleDist = Math.min(bestPoleDist, Math.hypot(pt[0] - pole[0], pt[1] - pole[1]));
  }
  assert.ok(bestPoleDist < 2.0, `own line passes right through the infinity pole without an early gap (closest=${bestPoleDist.toFixed(2)}px)`);

  // Verify flatCopies reach extends concentric mirror rings out to riemannLineRadius
  const grp = tcGroup(baseFluidDomain(makeModel('*632')));
  const nearCopies = flatCopies(grp, { n: [1, 0], c: 0 }, [0, 0, 1], euclidViewRadius(G));
  const farCopies = flatCopies(grp, { n: [1, 0], c: 0 }, [0, 0, 1], riemannLineRadius(G));
  assert.ok(farCopies.length > nearCopies.length * 2, `flatCopies expands from ${nearCopies.length} to ${farCopies.length}`);
});
