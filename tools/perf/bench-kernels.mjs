#!/usr/bin/env node
// bench-kernels.mjs — Cold (first-call) and warm (median + p95) CPU kernel benchmark
// across explicit fixed worst states, runnable under BOTH Node (V8) and Bun (JSC)
// with deterministic numeric checksums.
//
// Usage:
//   node tools/perf/bench-kernels.mjs [--json] [--filter <regex>] [--iters <N>]
//   bun  tools/perf/bench-kernels.mjs [--json] [--filter <regex>] [--iters <N>]

import { makeModel, parseSignature, cutsOf, piecesOf, featuresOf, doCut, setLen, setTw } from '../../src/model.js';
import { createIncrementalTiler, fullRebuild, makeAhead } from '../../src/tiler.js';
import { scene, extractTileFeats, rims, setSceneDefer } from '../../src/pattern.js';
import { buildFluidDomain } from '../../src/fluid-domain.js';
import { buildJets, jetPackets } from '../../src/jets.js';
import { build as buildFigure } from '../../src/figure-layout.js';
import { pose, poseFrameInput, frameOf } from '../../src/figure.js';
import { weave, linesOf, crossingsOf, rateOf } from '../../src/weave.js';
import { kagomeOf, KAGOME } from '../../src/weaving.js';

// Keep scene() synchronous (no background setTimeout timers hanging around in CLI bench).
setSceneDefer(null);

// ---------------------------------------------------------------------------------------------------------------
// CLI parsing & runtime info

function parseArgs(argv) {
  const out = { json: false, filter: null, iters: 30 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') out.json = true;
    else if (a === '--filter' && i + 1 < argv.length) out.filter = new RegExp(argv[++i], 'i');
    else if (a.startsWith('--filter=')) out.filter = new RegExp(a.slice('--filter='.length), 'i');
    else if (a === '--iters' && i + 1 < argv.length) out.iters = Math.max(1, parseInt(argv[++i], 10) || 30);
    else if (a.startsWith('--iters=')) out.iters = Math.max(1, parseInt(a.slice('--iters='.length), 10) || 30);
    else if (a === '-h' || a === '--help') {
      console.log('Usage: bench-kernels.mjs [--json] [--filter <regex>] [--iters <N>]');
      process.exit(0);
    }
  }
  return out;
}

function runtimeInfo() {
  if (typeof Bun !== 'undefined') {
    return { runtime: 'bun', engine: 'JSC', version: Bun.version };
  }
  return { runtime: 'node', engine: 'V8', version: process.version };
}

// ---------------------------------------------------------------------------------------------------------------
// Deterministic cross-engine numeric checksum (tolerant of 1-ULP libm differences between V8 and JSC,
// strict on structural counts, ordering, and >= 1e-4 numeric changes)

class Checksum {
  constructor() {
    this.count = 0;
    this.s1 = 0;
    this.s2 = 0;
  }
  addInt(n) {
    this.count++;
    const i = this.count;
    this.s1 += n * (0.6180339887498949 + (i % 997) * 0.000137);
    this.s2 += n * (0.3819660112501051 - (i % 991) * 0.000193);
  }
  addFloat(x) {
    if (!Number.isFinite(x)) { this.addInt(999999); return; }
    const v = x / (1 + 1e-4 * Math.abs(x));
    this.count++;
    const i = this.count;
    this.s1 += v * (0.6180339887498949 + (i % 997) * 0.000137);
    this.s2 += v * (0.3819660112501051 - (i % 991) * 0.000193);
  }
  addVec(arr) {
    if (!arr) return;
    for (let k = 0; k < arr.length; k++) this.addFloat(arr[k]);
  }
  /** Add an unordered numeric contribution (for sets where 1-ULP ties could swap order across engines). */
  addUnorderedVec(arr) {
    if (!arr) return;
    let u1 = 0, u2 = 0;
    for (let k = 0; k < arr.length; k++) {
      const x = arr[k];
      const v = Number.isFinite(x) ? x / (1 + 1e-4 * Math.abs(x)) : 999999;
      u1 += v * (0.7071067811865476 + k * 0.131);
      u2 += v * v * (0.5773502691896257 + k * 0.097);
    }
    this.count++;
    this.s1 += u1;
    this.s2 += u2;
  }
  /** Add a sign-invariant (n === -n), bounded quadratic fingerprint for a geodesic normal n. */
  addLineNormal(n, extra = 0) {
    if (!n) return;
    const inv = 1 / (1 + n[2] * n[2]);
    this.addUnorderedVec([
      n[0] * n[0] * inv,
      n[1] * n[1] * inv,
      n[2] * n[2] * inv,
      n[0] * n[1] * inv,
      n[0] * n[2] * inv,
      n[1] * n[2] * inv,
      extra,
    ]);
  }
  /** Add a bounded hyperbolic point fingerprint (Poincaré disc coords + hyperbolic distance from origin). */
  addHypPoint(p, extra = 0) {
    if (!p) return;
    const inv = 1 / (1 + Math.max(1, p[2]));
    const d = Math.acosh(Math.max(1, p[2]));
    this.addUnorderedVec([p[0] * inv, p[1] * inv, d, extra]);
  }
  digest() {
    const r1 = Math.round(this.s1 * 1e3) / 1e3;
    const r2 = Math.round(this.s2 * 1e3) / 1e3;
    const str = `${this.count}:${r1.toFixed(3)}:${r2.toFixed(3)}`;
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return `${h.toString(16).padStart(8, '0')}(n=${this.count})`;
  }
}

function hashJetsSet(set) {
  const ck = new Checksum();
  ck.addInt(set.jets.length);
  ck.addFloat(set.radius);
  for (const j of set.jets) {
    ck.addInt(j.index);
    ck.addInt(j.fi);
    ck.addInt(j.ink);
    ck.addInt(j.moved ? 1 : 0);
    ck.addFloat(j.radius);
    ck.addFloat(j.base);
    if (j.q) ck.addVec(j.q);
    if (j.uv) ck.addVec(j.uv);
    if (j.p) ck.addVec(j.p);
    if (j.ahead) ck.addVec(j.ahead);
    if (j.left) ck.addVec(j.left);
    if (j.copies) {
      ck.addInt(j.copies.length);
      for (const c of j.copies) {
        const pt = c.q || c.p || [0, 0, 0];
        ck.addUnorderedVec([pt[0], pt[1], pt[2], c.a[0], c.a[1], c.a[2] || 0, c.l[0], c.l[1], c.l[2] || 0]);
      }
    }
  }
  return ck.digest();
}

function hashJetPacketsBatch(batches) {
  const ck = new Checksum();
  ck.addInt(batches.length);
  for (const pks of batches) {
    ck.addInt(pks.length);
    for (const pk of pks) {
      ck.addFloat(pk.radius);
      ck.addFloat(pk.dyeRadius);
      ck.addVec(pk.color);
      if (pk.uv) { ck.addVec(pk.uv); ck.addVec(pk.v); }
      else if (pk.copies) {
        ck.addInt(pk.copies.length);
        for (const c of pk.copies) {
          const pt = c.q || c.p || [0, 0, 0];
          ck.addUnorderedVec([pt[0], pt[1], pt[2], c.v[0], c.v[1], c.v[2] || 0]);
        }
      }
    }
  }
  return ck.digest();
}

function hashFluidDomain(dom) {
  const ck = new Checksum();
  if (!dom) return ck.digest();
  ck.addInt(dom.domPants || 0);
  ck.addFloat(dom.rMaxP || 0);
  ck.addFloat(dom.rBox || 0);
  ck.addFloat(dom.splatRadius || 0);
  if (dom.p0) ck.addVec(dom.p0);
  if (dom.domCenter) ck.addVec(dom.domCenter);
  if (dom.domHalf) ck.addVec(dom.domHalf);
  const walls = dom.walls || [];
  ck.addInt(walls.length);
  for (const w of walls) {
    ck.addHypPoint(w.w, w.flip ? 1 : 0);
  }
  return ck.digest();
}

function hashRims(out) {
  const ck = new Checksum();
  const keys = Object.keys(out).sort();
  ck.addInt(keys.length);
  for (const k of keys) {
    const r = out[k];
    ck.addInt(r.open ? 1 : 0);
    ck.addInt(r.pts.length);
    ck.addFloat(r.reach);
    if (r.room) { ck.addFloat(r.room.own); ck.addFloat(r.room.oth); }
    for (const p of r.pts) ck.addVec(p);
  }
  return ck.digest();
}

function hashScene(sc) {
  const ck = new Checksum();
  ck.addInt(sc.cones ? sc.cones.length : 0);
  ck.addInt(sc.rows ? sc.rows.length : 0);
  ck.addInt(sc.lines ? sc.lines.length : 0);
  ck.addInt(sc.corners ? sc.corners.length : 0);
  ck.addInt(sc.segs ? sc.segs.length : 0);
  ck.addInt(sc.edges ? sc.edges.length : 0);
  ck.addInt(sc.cusps ? sc.cusps.length : 0);
  ck.addInt(sc.ideal ? sc.ideal.length : 0);
  ck.addInt(sc.tips ? sc.tips.length : 0);
  ck.addInt(sc.funnels ? sc.funnels.length : 0);
  ck.addInt(sc.tiles ? sc.tiles.length : 0);
  for (const c of sc.cones || []) ck.addUnorderedVec(c.p);
  for (const r of sc.rows || []) ck.addUnorderedVec(r.p);
  for (const l of sc.lines || []) ck.addUnorderedVec(l.n);
  for (const c of sc.corners || []) ck.addUnorderedVec(c.p);
  for (const c of sc.cusps || []) ck.addUnorderedVec(c.p);
  for (const e of sc.edges || []) ck.addUnorderedVec(e.p);
  for (const f of sc.funnels || []) ck.addUnorderedVec(f.n);
  return ck.digest();
}

function hashTileFeats(list) {
  const ck = new Checksum();
  ck.addInt(list.length);
  for (const tf of list) {
    ck.addInt(tf.cones ? tf.cones.length : 0);
    ck.addInt(tf.rows ? tf.rows.length : 0);
    ck.addInt(tf.edges ? tf.edges.length : 0);
    ck.addInt(tf.corners ? tf.corners.length : 0);
    ck.addInt(tf.cusps ? tf.cusps.length : 0);
    ck.addInt(tf.segs ? tf.segs.length : 0);
    ck.addInt(tf.lines ? tf.lines.length : 0);
    for (const c of tf.cones || []) ck.addVec(c.p);
    for (const r of tf.rows || []) ck.addVec(r.p);
    for (const c of tf.corners || []) ck.addVec(c.p);
    for (const c of tf.cusps || []) ck.addVec(c.p);
    for (const l of tf.lines || []) ck.addVec(l.n);
  }
  return ck.digest();
}

function hashTiles(tiles, includeFeats = false) {
  const ck = new Checksum();
  ck.addInt(tiles.length);
  for (const t of tiles) {
    ck.addUnorderedVec([t.y, t.par, t.cx, t.cy, t.cz]);
    if (includeFeats && t.feats) {
      const tf = t.feats;
      ck.addUnorderedVec([
        tf.cones ? tf.cones.length : 0,
        tf.rows ? tf.rows.length : 0,
        tf.edges ? tf.edges.length : 0,
        tf.corners ? tf.corners.length : 0,
        tf.cusps ? tf.cusps.length : 0,
        tf.segs ? tf.segs.length : 0,
        tf.lines ? tf.lines.length : 0,
      ]);
    }
  }
  return ck.digest();
}

function hashPose(P) {
  const ck = new Checksum();
  ck.addInt(P.pieces.length);
  ck.addInt(P.tubes.length);
  ck.addVec(P.centre);
  ck.addFloat(P.radius);
  for (const p of P.pieces) {
    ck.addInt(p.id);
    ck.addVec(p.c);
    ck.addFloat(p.R);
    ck.addInt(p.ends.length);
    for (const e of p.ends) {
      ck.addVec(e.dir);
      if (e.tip) ck.addVec(e.tip);
      if (e.rimC) ck.addVec(e.rimC);
    }
  }
  for (const t of P.tubes) {
    ck.addFloat(t.rho);
    ck.addInt(t.path.length);
    for (const q of t.path) ck.addVec(q);
  }
  return ck.digest();
}

function hashFrame(f) {
  const ck = new Checksum();
  ck.addVec(f.centre);
  ck.addFloat(f.radius);
  return ck.digest();
}

function hashWeave(W) {
  const ck = new Checksum();
  ck.addInt(W.classes.length);
  ck.addFloat(W.lmin);
  for (const c of W.classes) {
    ck.addUnorderedVec([c.len, c.chords ? c.chords.size : 0, c.glide ? 1 : 0]);
    if (c.chords) {
      for (const [kind, list] of c.chords) {
        for (const ch of list) ck.addLineNormal(ch.n, kind * 0.01 + c.len);
      }
    }
  }
  return ck.digest();
}

function hashKagome(lines, groups) {
  const ck = new Checksum();
  ck.addInt(lines.length);
  ck.addInt(groups.length);
  ck.addFloat(groups.wAdapt || 0);
  for (const g of groups) {
    ck.addInt(g.lines.length);
    for (const l of g.lines) {
      if (l.n) ck.addLineNormal(l.n, l.half);
      else ck.addUnorderedVec([l.p[0], l.p[1], Math.abs(l.t[0]), Math.abs(l.t[1]), l.half]);
    }
  }
  return ck.digest();
}

// ---------------------------------------------------------------------------------------------------------------
// Fixed state builders

function modelSig(sig, cutLen = null) {
  const m = makeModel(parseSignature(sig));
  if (cutLen !== null && m.kind === 'H') {
    setLen(m, 1, cutLen);
  }
  return m;
}

function buildFigureState(sig) {
  const m = makeModel(parseSignature(sig));
  const midLen = 3.4;
  const midTw = 0.23;
  if (sig === '3333') {
    const c = doCut(m, { f: 0 }, { f: 1 });
    setLen(m, c.id, midLen);
    setTw(m, c.id, midTw);
  } else if (sig === 'oooo') {
    // 3 symmetric well-conditioned cuts separating handle ports onto 4 pieces so handles span 1–2 twists (triggers frameOf tube sweeps).
    const c1 = doCut(m, { c: 1, s: 0 }, { c: 2, s: 0 });
    const c2 = doCut(m, { c: 3, s: 0 }, { c: 4, s: 0 });
    const c3 = doCut(m, { c: 1, s: 1 }, { c: 2, s: 1 });
    for (const cid of [1, 2, 3, 4, c1.id, c2.id, c3.id]) {
      setLen(m, cid, 3.2);
      setTw(m, cid, midTw);
    }
  } else if (sig === '234567') {
    // Depth-3 chain of 4 pieces: tests multi-level nested twist ring sweeps in frameOf().
    const c1 = doCut(m, { f: 0 }, { f: 1 });
    const c2 = doCut(m, { c: c1.id }, { f: 2 });
    const c3 = doCut(m, { c: c2.id }, { f: 3 });
    for (const cid of [c1.id, c2.id, c3.id]) {
      setLen(m, cid, midLen);
      setTw(m, cid, midTw);
    }
  }
  const view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) };
  const layout = buildFigure(view);
  const frameInput = poseFrameInput(layout, view);
  return { m, view, layout, frameInput };
}

function buildKagomeCtx(sig, R = 4.6) {
  const m = modelSig(sig);
  const W = weave(m, null, { W0: 0.055 });
  const raw = scene(m, R, { cache: false });
  const feats = featuresOf(m);
  const pointy = feats.map((x, i) => ({ x, i })).filter((q) => q.x.kind === 'cone' || q.x.kind === 'cusp');
  const at = new Map(pointy.map((q, j) => [q.i, j]));
  const lim = Math.cosh(R - 0.05);
  const pts = [], wit = [];
  for (const c of raw.cones) { const j = at.get(c.f); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p }); }
  for (const c of raw.cusps || []) { const j = at.get(c.f); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p }); }
  for (const r of raw.rows || []) if (r.p[2] < lim) wit.push({ g: r.c + ':' + r.s, p: r.p });
  const waists = Object.entries(m.st.cuts).filter(([, q]) => q.o !== undefined).map(([id, q]) => [id, q.o]);
  const through = (c) => { if (!c.word) return 0; const n = crossingsOf(m, c); let bits = 0; for (const [id, o] of waists) if ((n[id] || 0) & 1) bits |= 1 << o; return bits; };
  const plain = (c) => c.cut !== undefined && !!m.st.cuts[c.cut] && m.st.cuts[c.cut].o !== undefined;
  const own = (c) => {
    const q = c.cut !== undefined ? m.st.cuts[c.cut] : null;
    if (!q || !(q.open || q.mir !== undefined)) return null;
    const f = feats.find((x) => x.key === 'c' + c.cut);
    return f ? f.color : null;
  };
  const k0 = W.lmin > 0 ? Math.min(KAGOME.W0, KAGOME.NARROW * W.lmin) : KAGOME.W0;
  const colors = pointy.map((q) => q.x.color);
  return { m, W, raw, R, pts, nF: at.size, wit, through, plain, own, k0, colors, hasHandles: !!(m.st && m.st.H > 0) };
}

// ---------------------------------------------------------------------------------------------------------------
// Benchmark registry

function buildBenchmarks() {
  const benches = [];

  // 1. jets: nozzle construction (`buildJets`) + per-frame feed (`jetPackets` x 60 frames)
  for (const sig of ['3333', 'o33', '2222', '*2223', '23∞']) {
    benches.push({
      id: `jets:build:${sig}`,
      group: 'jets',
      setup() {
        const m = modelSig(sig);
        const dom = buildFluidDomain(m);
        return { m, dom };
      },
      run(ctx) {
        return buildJets(ctx.m, ctx.dom);
      },
      checksum: hashJetsSet,
    });
    benches.push({
      id: `jets:feed60:${sig}`,
      group: 'jets',
      setup() {
        const m = modelSig(sig);
        const dom = buildFluidDomain(m);
        const set = buildJets(m, dom);
        return { set };
      },
      run(ctx) {
        const batches = new Array(60);
        for (let k = 0; k < 60; k++) batches[k] = jetPackets(ctx.set, (k + 1) / 60, 1 / 60);
        return batches;
      },
      checksum: hashJetPacketsBatch,
    });
  }

  // 2. buildFluidDomain: 3333, oooo (L=0.8 & L=0.6), 22*∞, of, *2223
  for (const [label, sig, L] of [
    ['3333', '3333', null],
    ['oooo:L=0.8', 'oooo', 0.8],
    ['oooo:L=0.6', 'oooo', 0.6],
    ['22*∞', '22*∞', null],
    ['of', 'of', null],
    ['*2223', '*2223', null],
  ]) {
    benches.push({
      id: `fluid-domain:${label}`,
      group: 'buildFluidDomain',
      setup() { return { m: modelSig(sig, L) }; },
      run(ctx) { return buildFluidDomain(ctx.m); },
      checksum: hashFluidDomain,
    });
  }

  // 3. rims(fast:true) & rims(fast:false): 3333, oooo at L=0.6, L=0.8, L=7.0
  for (const sig of ['3333', 'oooo']) {
    for (const L of [0.6, 0.8, 7.0]) {
      for (const fast of [true, false]) {
        benches.push({
          id: `rims:${fast ? 'fast' : 'full'}:${sig}:L=${L.toFixed(1)}`,
          group: 'rims',
          setup() { return { m: modelSig(sig, L), opts: { fast } }; },
          run(ctx) { return rims(ctx.m, {}, undefined, ctx.opts); },
          checksum: hashRims,
        });
      }
    }
  }

  // 4. scene() + extractTileFeats: 3333, 23∞, *2223, 22222
  const SCENE_R = 4.6;
  for (const sig of ['3333', '23∞', '*2223', '22222']) {
    benches.push({
      id: `scene:${sig}:R=${SCENE_R}`,
      group: 'scene',
      setup() { return { m: modelSig(sig), R: SCENE_R }; },
      run(ctx) { return scene(ctx.m, ctx.R, { cache: false }); },
      checksum: hashScene,
    });
    benches.push({
      id: `extractTileFeats:${sig}:R=${SCENE_R}`,
      group: 'extractTileFeats',
      setup() {
        const m = modelSig(sig);
        const res = fullRebuild(m.geo, SCENE_R, { needM: false });
        return { m, tiles: res.tiles };
      },
      run(ctx) {
        const { geo, st } = ctx.m;
        const tiles = ctx.tiles;
        const out = new Array(tiles.length);
        for (let i = 0; i < tiles.length; i++) out[i] = extractTileFeats(geo, st, tiles[i]);
        return out;
      },
      checksum: hashTileFeats,
    });
  }

  // 5. tree makeAhead & fullRebuild: 22222 (R=4.3 & R=6.6), 23∞ (R=4.3 & R=6.6)
  const warmTile = (geo, t) => { if (!t.feats) t.feats = extractTileFeats(geo, geo.st, t); };
  for (const sig of ['22222', '23∞']) {
    for (const R of [4.3, 6.6]) {
      benches.push({
        id: `tree:fullRebuild:${sig}:R=${R}`,
        group: 'tree',
        setup() {
          const m = modelSig(sig);
          return { m, R, tiler: createIncrementalTiler() };
        },
        run(ctx, isCold) {
          const tiler = isCold ? createIncrementalTiler() : ctx.tiler;
          return fullRebuild(ctx.m.geo, ctx.R, { needM: false, tiler });
        },
        checksum: (res) => hashTiles(res.tiles, false),
      });
      benches.push({
        id: `tree:makeAhead:${sig}:R=${R}`,
        group: 'tree',
        setup() {
          const m = modelSig(sig);
          return { m, R, tiler: createIncrementalTiler() };
        },
        run(ctx, isCold) {
          const tiler = isCold ? createIncrementalTiler() : ctx.tiler;
          return makeAhead(ctx.m.geo, ctx.R, { needM: false, warm: warmTile, tiler });
        },
        checksum: (job) => hashTiles(job.list, true),
      });
    }
  }

  // 6. figure pose() & frameOf(): 3333, oooo, 234567 (mid-twist & mid-length)
  for (const sig of ['3333', 'oooo', '234567']) {
    benches.push({
      id: `figure:pose:${sig}`,
      group: 'figure',
      setup() { return buildFigureState(sig); },
      run(ctx) { return pose(ctx.layout, ctx.view); },
      checksum: hashPose,
    });
    benches.push({
      id: `figure:frameOf:${sig}`,
      group: 'figure',
      setup() { return buildFigureState(sig); },
      run(ctx) { return frameOf(ctx.frameInput, false); },
      checksum: hashFrame,
    });
  }

  // 7. weave / kagome walk: 22222, 3333
  for (const sig of ['22222', '3333']) {
    benches.push({
      id: `weave:walk:${sig}`,
      group: 'weave',
      setup() { return { m: modelSig(sig) }; },
      run(ctx) { return weave(ctx.m, null, { W0: 0.055 }); },
      checksum: hashWeave,
    });
    benches.push({
      id: `kagome:walk:${sig}`,
      group: 'kagome',
      setup() { return buildKagomeCtx(sig, 4.6); },
      run(ctx) {
        const lines = linesOf(ctx.m, ctx.W, ctx.raw.tiles, ctx.R);
        const memo = new Map();
        const opts = {
          colors: ctx.colors,
          through: ctx.through,
          plain: ctx.plain,
          own: ctx.own,
          wit: ctx.wit,
          width: () => ctx.k0,
          rate: rateOf(ctx.m, ctx.W),
          hasHandles: ctx.hasHandles,
        };
        let groups = null;
        for (let i = 0; i < 2; i++) groups = kagomeOf(ctx.W, lines, ctx.pts, ctx.nF, memo, opts);
        return { lines, groups };
      },
      checksum: (res) => hashKagome(res.lines, res.groups),
    });
  }

  return benches;
}

// ---------------------------------------------------------------------------------------------------------------
// Runner

function percentile(sorted, p) {
  const n = sorted.length;
  if (!n) return 0;
  if (p === 0.5) return n % 2 === 1 ? sorted[(n - 1) >> 1] : 0.5 * (sorted[n / 2 - 1] + sorted[n / 2]);
  return sorted[Math.min(n - 1, Math.ceil(p * n) - 1)];
}

function runOne(bench, iters) {
  const ctx = bench.setup();

  // Cold (first-call) measurement
  const c0 = performance.now();
  const coldOut = bench.run(ctx, true);
  const coldMs = performance.now() - c0;
  const coldChecksum = bench.checksum(coldOut);

  // Brief warmup before timed iterations
  const warmup = Math.min(3, Math.max(1, iters >> 3));
  for (let w = 0; w < warmup; w++) bench.run(ctx, false);

  // Warm measurements
  const times = new Array(iters);
  let lastOut = null;
  for (let i = 0; i < iters; i++) {
    const t0 = performance.now();
    lastOut = bench.run(ctx, false);
    times[i] = performance.now() - t0;
  }
  const warmChecksum = bench.checksum(lastOut);
  if (coldChecksum !== warmChecksum) {
    throw new Error(`Checksum mismatch between cold (${coldChecksum}) and warm (${warmChecksum}) on ${bench.id}`);
  }

  times.sort((a, b) => a - b);
  const medianMs = percentile(times, 0.5);
  const p95Ms = percentile(times, 0.95);
  const minMs = times[0];
  let sum = 0;
  for (let i = 0; i < times.length; i++) sum += times[i];
  const meanMs = sum / times.length;

  return {
    id: bench.id,
    group: bench.group,
    coldMs,
    medianMs,
    p95Ms,
    minMs,
    meanMs,
    iters,
    checksum: warmChecksum,
  };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const rt = runtimeInfo();
  let benches = buildBenchmarks();
  if (args.filter) benches = benches.filter((b) => args.filter.test(b.id));

  const results = [];
  for (const b of benches) results.push(runOne(b, args.iters));

  if (args.json) {
    console.log(JSON.stringify({ ...rt, iters: args.iters, results }, null, 2));
    return;
  }

  console.log(`Kernel Benchmark — ${rt.runtime} (${rt.engine}) ${rt.version} | iters=${args.iters} | cases=${results.length}`);
  const idW = Math.max(24, ...results.map((r) => r.id.length));
  const hdr = `${'Kernel'.padEnd(idW)}  ${'Cold(ms)'.padStart(9)}  ${'Med(ms)'.padStart(9)}  ${'p95(ms)'.padStart(9)}  Checksum`;
  console.log(hdr);
  console.log('-'.repeat(hdr.length + 14));
  for (const r of results) {
    console.log(
      `${r.id.padEnd(idW)}  ${r.coldMs.toFixed(3).padStart(9)}  ${r.medianMs.toFixed(3).padStart(9)}  ${r.p95Ms.toFixed(3).padStart(9)}  ${r.checksum}`,
    );
  }
}

main();
