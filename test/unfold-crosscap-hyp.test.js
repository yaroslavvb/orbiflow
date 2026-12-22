import test from 'node:test';
import assert from 'node:assert/strict';
import { buildUnfold, mapUnfold, mapTiling, tilingLines, wordsAt } from '../src/unfold.js';
import { frameOverPattern } from '../src/unfold-eye.js';
import { placeOnFigure } from '../src/unfold-figure.js';
import { mapLead } from '../src/unfold-first-leg.js';
import {
  crosscapHypParts, crosscapHypUnfoldKey, canUnfoldCrosscapHyp,
  buildUnfoldCrosscapHyp, mapUnfoldCrosscapHyp,
  crosscapMixUnfoldKey, canUnfoldCrosscapMix, buildUnfoldCrosscapMix,
} from '../src/unfold-crosscap-hyp.js';
import { hypUnfoldKey, canUnfoldHyp } from '../src/unfold-hyp.js';
import { makeModel, parseSignature, sigOf, piecesOf, cutsOf, featuresOf } from '../src/model.js';
import { build } from '../src/figure-layout.js';
import { pose } from '../src/figure.js';

const HYPERBOLIC_CROSSCAP = ['23x', '24x', '25x', '33x', '34x', '35x', '222x', '223x', '234x', '2222x', '2345x'];
const NOT_CLASS = ['22x', '3x', '2x', 'x', 'xxx', '2xx', 'ox', '2*x', '*23x', '2ix'];

const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('crosscap hyperbolic class keys accept p1..pk× (hyperbolic, finite cones) and reject others', () => {
  for (const s of HYPERBOLIC_CROSSCAP) {
    const sig = sigOf(makeModel(s));
    const key = hypUnfoldKey(sig);
    assert.ok(key && key.startsWith('h:') && key.endsWith('x'), `${s} -> ${key}`);
    assert.equal(crosscapHypUnfoldKey(sig), key);
    assert.equal(canUnfoldHyp(key), true);
    assert.equal(canUnfoldCrosscapHyp(key), true);
    assert.ok(Array.isArray(crosscapHypParts(key)));
  }
  for (const s of NOT_CLASS) {
    const sig = sigOf(makeModel(s));
    assert.equal(crosscapHypUnfoldKey(sig), null, `${s} should not match crosscapHypUnfoldKey`);
  }
  assert.equal(crosscapHypParts('h:2.2x'), null);
  assert.equal(crosscapHypParts('h:2x'), null);
  assert.equal(crosscapHypParts('h:x'), null);
});

test('23× and its class fold cleanly from flat Poincaré tile to closed cross-cap with red line and print', () => {
  for (const raw of ['23x', '24x', '34x', '222x', '234x', '2222x']) {
    const orders = crosscapHypParts('h:' + raw.replace(/x$/, '').split('').join('.') + 'x')
      || crosscapHypParts(hypUnfoldKey(sigOf(makeModel(raw))));
    const key = hypUnfoldKey(sigOf(makeModel(raw)));
    const scene = buildUnfold(key);
    assert.ok(scene, `${raw} scene builds`);
    assert.equal(scene.group.fold, 'crosscap');
    assert.equal(scene.group.shape, 'cross-cap');
    assert.ok(scene.print && scene.print.tex && scene.print.tex.data && scene.print.tex.data.length > 0, `${raw} has baked print`);
    let pMin = 255, pMax = 0;
    for (let i = 0; i < scene.print.tex.data.length; i++) {
      const v = scene.print.tex.data[i];
      if (v < pMin) pMin = v;
      if (v > pMax) pMax = v;
    }
    assert.ok(pMax > pMin, `${raw} print has visible ink contrast`);
    assert.equal(scene.edges.length, 2 * orders.length);
    assert.equal(scene.cones.length, 2 * orders.length);

    // Sweep t from 0 (flat tile) through mid fold to 1 (closed cross-cap).
    for (const t of [0, 0.2, 0.5, 0.8, 1]) {
      mapUnfold(scene, t);
      assert.equal(scene.nonFinite, 0, `${raw} nonFinite at t=${t}`);
      assert.ok(scene.frame && Number.isFinite(scene.frame.radius) && scene.frame.radius > 0, `${raw} frame at t=${t}`);
      for (let i = 0; i < scene.pos.length; i++) {
        assert.ok(Number.isFinite(scene.pos[i]), `${raw} finite pos at t=${t}`);
      }
    }

    // Flat at t = 0.
    mapUnfold(scene, 0);
    for (let v = 0; v < scene.n; v++) {
      assert.equal(scene.pos[3 * v + 2], 0, `${raw} flat z=0 at t=0`);
      const r = Math.hypot(scene.pos[3 * v], scene.pos[3 * v + 1]);
      assert.ok(r < 1, `${raw} inside Poincaré disc at t=0`);
    }
    assert.equal(scene.axis.length, 0);

    // Closed cross-cap at t = 1: paired edges meet (same glide orientation), axis non-empty.
    mapUnfold(scene, 1);
    assert.equal(scene.axis.length, 1, `${raw} has cross-cap red line at t=1`);
    assert.ok(scene.axis[0].length >= 9);
    const kk = orders.length;
    let maxSeamGap = 0;
    for (let i = 0; i < kk; i++) {
      const A = scene.edges[i].out;
      const B = scene.edges[i + kk].out;
      const na = A.length / 3;
      const nb = B.length / 3;
      for (let j = 0; j < na; j++) {
        const p = [A[3 * j], A[3 * j + 1], A[3 * j + 2]];
        // Check against nearest sample on partner edge B.
        let best = Infinity;
        for (let k = 0; k < nb; k++) {
          best = Math.min(best, dist3(p, [B[3 * k], B[3 * k + 1], B[3 * k + 2]]));
        }
        if (best > maxSeamGap) maxSeamGap = best;
      }
    }
    assert.ok(maxSeamGap < 0.03, `${raw} max seam gap at t=1 was ${maxSeamGap}`);

    // Direct mapUnfoldCrosscapHyp matches mapUnfold.
    mapUnfoldCrosscapHyp(scene, 0.5);
    assert.equal(scene.t, 0.5);
    assert.equal(scene.nonFinite, 0);
  }
});

test('23× and siblings place smoothly onto the page figure (first leg, no fade) and build tiling patterns', () => {
  for (const raw of ['23x', '24x', '222x', '234x']) {
    const m = makeModel(raw);
    const view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) };
    const fig = { pose: pose(build(view), view), feats: featuresOf(m) };
    const key = hypUnfoldKey(sigOf(m));
    const scene = buildUnfold(key);
    const pl = placeOnFigure(scene, fig);
    assert.ok(pl, `${raw} places on figure`);
    assert.ok(Array.isArray(pl.sets) && pl.sets.length > 0, `${raw} uses lead sets (no plain fade)`);
    for (const u of [0, 0.5, 1]) {
      mapLead(scene, pl, u);
      assert.equal(scene.nonFinite, 0, `${raw} mapLead nonFinite at u=${u}`);
    }

    // Tiling pattern.
    mapTiling(scene, 0.5);
    assert.ok(scene.tiling && scene.tiling.copies.length > 1, `${raw} tiling copies > 1`);
    mapTiling(scene, 1);
    const lines = tilingLines(scene);
    assert.ok(lines && lines.length > 0, `${raw} tilingLines`);
    const words = wordsAt(scene);
    assert.equal(typeof words, 'string');
    const fr = frameOverPattern(scene, pl, 1, 1);
    assert.ok(fr && Number.isFinite(fr.r) && fr.r > 0, `${raw} frameOverPattern finite`);
  }
});

test('mixed and multi-crosscap hyperbolic surfaces (n-1214-215025 ∞f∗× and peers) unfold, tile, and morph cleanly in disc and Klein', () => {
  const WEIRD = ['if*x', '2*x', '*2x', 'i*x', 'f*x', '2fx', '2ix', 'xxx', '2xx', '*xx', 'ffx', 'iix', '*22x', '23ix'];
  for (const raw of WEIRD) {
    const m = makeModel(parseSignature(raw));
    const sig = sigOf(m);
    const key = hypUnfoldKey(sig);
    assert.ok(key && canUnfoldHyp(key) && canUnfoldCrosscapMix(key), `${raw} -> ${key}`);
    assert.equal(crosscapMixUnfoldKey(sig), key);
    assert.equal(crosscapHypUnfoldKey(sig), null, `${raw} stays distinct from 23× class`);
    const view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) };
    const fig = { pose: pose(build(view), view), feats: featuresOf(m) };
    const isBall = fig.pose.pieces.length === 1 && !fig.pose.pieces[0].shape;
    for (const chart of ['disc', 'klein']) {
      const scene = chart === 'disc' ? buildUnfoldCrosscapMix(key) : buildUnfold(key, { chart });
      assert.ok(scene, `${raw} (${chart}) builds`);
      for (const t of [0, 0.35, 0.6, 0.85, 1]) {
        mapUnfold(scene, t);
        assert.equal(scene.nonFinite, 0, `${raw} (${chart}) t=${t}: finite`);
      }
      mapTiling(scene, 1);
      assert.ok(scene.tiling && scene.tiling.copies.length >= 20, `${raw} (${chart}) tiling copies`);
      const pl = placeOnFigure(scene, fig);
      assert.ok(pl, `${raw} (${chart}) places on figure`);
      if (isBall) assert.ok(Array.isArray(pl.sets) && pl.sets.length > 0, `${raw} (${chart}) has ball lead sets`);
      for (const u of [0, 0.5, 1]) {
        mapLead(scene, pl, u);
        assert.equal(scene.nonFinite, 0, `${raw} (${chart}) lead u=${u}: finite`);
      }
    }
  }
});
