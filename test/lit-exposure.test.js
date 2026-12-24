// The generator that is lit over the picture (tc-over.js) while the picture moves. His note of Wed 23 Dec 2026, 17:29
// (n-1223-172907), of 3333 in the Quotient on the disc, Play at ×8 about a generator, on the iPad: "I can see clear ghosting as
// it's moving … it's always orienting in the same place. The orientation should be relative to the surface … the motion
// blur is not quite correct."
import test from 'node:test';
import assert from 'node:assert/strict';

import { createTcOverlay, wentPx } from '../src/tc-over.js';
import { tcGroup, tcGenSets } from '../src/tc-kernel.js';
import { baseFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { makeModel, shift } from '../src/model.js';
import { chartGeom, project, unproject } from '../src/chart.js';
import { apply3, onH } from '../src/tc-group.js';
import { inv, slide } from '../src/hyp.js';
import { createFidelityTracker } from '../src/fidelity.js';
import { createPatternGhost } from '../src/pattern-ghost.js';

const W = 1376, H = 894;                                       // (the iPad's window in his note)
const turn = (a) => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1];
/** What Play at ×8 turns 3333 by in a picture: a third of a turn in six seconds, eight times as fast. */
const STEP = (8 * (2 * Math.PI / 3)) / 6 / 60;

/** A canvas that draws nothing and keeps the outlines it is asked to fill, each a row of points. */
function sketch() {
  let filled = [], row = [];
  const ctx = new Proxy({}, {
    get: (t, k) => (k in t ? t[k]
      : k === 'beginPath' ? () => { row = []; }
        : k === 'moveTo' || k === 'lineTo' ? (x, y) => { row.push([x, y]); }
          : k === 'fill' ? () => { filled.push(row.slice()); } : () => {}),
    set: (t, k, v) => { t[k] = v; return true; },
  });
  return { ctx, take: () => { const f = filled; filled = []; return f; } };
}

/** His 3333 on the disc with its generator of number `gen` lit in the middle: `play(n, a)` turns it about the lit point, a radians a picture. */
function lit3333(gen = 0) {
  const m = makeModel('3333'), base = baseFluidDomain(m), G = chartGeom('disc', W, H, 0, 1), pen = sketch();
  const pane = {
    kind: 'H', chart: 'disc', zoom: 1, radius: () => 6.1, hypGeom: () => G, unitAt: (p) => (1 + p[2]) / G.Rpx,
    toPoint: (x, y) => unproject(G, x, y), toScreen: (p) => { const q = project(G, p); return [q[0], q[1]]; },
  };
  let cb = null;
  globalThis.window = { devicePixelRatio: 2 };
  globalThis.requestAnimationFrame = (f) => { cb = f; return 1; };
  globalThis.cancelAnimationFrame = () => { cb = null; };
  const over = createTcOverlay({
    canvas: { getContext: () => pen.ctx, clientWidth: W, clientHeight: H, width: 2 * W, height: 2 * H, hidden: true },
    getModel: () => m, getDomain: () => base, getGroup: () => tcGroup(base), getDisc: () => pane, picToDom: picToDomMatrix,
  });
  const g = tcGenSets(base).flat().filter((x) => x.what.type === 'turn')[gen], c = onH(apply3(inv(picToDomMatrix(m, base).M), g.what.centre));
  shift(m, slide(c, [0, 0, 1]));
  over.show(g.M);
  let t = 1000;
  const picture = () => { t += 1000 / 60; const f = cb; cb = null; f(t); };
  for (let i = 0; i < 8; i++) picture();                       // (at rest: a row that is pointed at is drawn a few pictures on)
  const play = (n, a = STEP) => { const out = []; for (let i = 0; i < n; i++) { shift(m, turn(a)); pen.take(); picture(); out.push({ filled: pen.take(), drew: over.drew(), state: over.state() }); } return out; };
  return { m, over, G, play, time: () => t };
}

/** The page's meter of ghosts over pictures that go `stepPx` at the rim under a whole shutter, with `lit` over them. */
function ghostsOf(lits, stepPx = 20) {
  let t = 1000;
  const fidelity = createFidelityTracker({ nowFn: () => t }), lit = { now: null };
  const ghost = createPatternGhost({
    meter: { fidelity, syncMon: { drawHz: () => 60 } }, tell: { ghost: (step, exposed) => fidelity.sampleGhosting({ ...step, screenHz: 60, ...exposed }) },
    getPaneBridge: () => ({ on: false }), getPane: () => null, activeChart: () => 'disc', fluidMotion: () => null, activeRenderPath: () => 'chain-gl', getUiFlags: () => ({ marksOn: false }), getLit: () => lit.now,
  });
  const disc = { marksShown: () => ({ off: true }), blurInfo: () => ({ blurActive: true, effectiveTaps: 400, blurPasses: 2, blurSteps: 2, drewCones: true }) };
  for (const l of lits) {
    t += 1000 / 60; lit.now = l;
    ghost.frame({ t, dtMs: 1000 / 60, m: { kind: 'H' }, print: { kind: 'quotient' }, disc, fluid: null, fstate: { didMove: true }, box: { width: W, height: H }, camMotion: { zoomPx: 0 }, stepPx, blurNow: true, isFluidNow: false });
  }
  return fidelity.get().ghost;
}

test('the meter: yellow marks that go 18 px a picture sharp are ghosts, by their own way; one that turns where it stands is none, nor is one that went through the shutter', () => {
  const { over, play } = lit3333(), drawn = play(8).map((f) => f.drew.sharpPx);
  assert.ok(drawn.every((px) => px > 17.5 && px < 18.6), `the farthest copies of his view go ${drawn[3].toFixed(2)} px a picture`);
  const seen = ghostsOf(drawn.map((sharpPx) => ({ sharpPx })), 40);
  assert.ok(seen.ghostFrames >= 7 && Math.abs(seen.stepPx - 18) < 0.6, `${seen.ghostFrames} of 8 pictures counted, at ${seen.stepPx.toFixed(1)} px and not the rim's 40`);
  assert.equal(seen.generatorMarks.ghostFrames, seen.ghostFrames, 'and told as the generators\'');
  // (the mark in the middle alone, as on a rosette; the copies through a shutter; and nothing lit)
  for (const lit of [{ sharpPx: 0 }, { sharpPx: 0.6, exposed: true }, null]) assert.equal(ghostsOf(Array(8).fill(lit)).ghostFrames, 0, JSON.stringify(lit));
  assert.equal(ghostsOf(Array(8).fill({ sharpPx: 0, exposed: true })).generatorMarks.exposed, 8, 'a lit mark that is exposed is told so');
  over.hide();
  assert.equal(over.drew(), null, 'nothing is lit, nothing is said');
});

test('the meter: a lit line goes as far as it goes across itself', () => {
  const at = (y, x0 = 0) => ({ at: [], rows: [[[x0, y], [x0 + 50, y], [x0 + 100, y]]] });
  assert.equal(wentPx(at(10), at(10, 30)), 0, 'a mirror that Play runs along');
  assert.ok(Math.abs(wentPx(at(10), at(24, 30)) - 14) < 1e-9, 'and one that it carries sideways');
  assert.equal(wentPx({ at: [[0, 0], [300, 0]], rows: [] }, { at: [[305, 0], [605, 0]], rows: [] }), 5, 'a mark that a sheet of the ball shows again and again');
});
