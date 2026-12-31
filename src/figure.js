// figure.js — the surface as a 3D figure, as the Surface draws it: a pose of a layout, and the box it must fit.
// (How large each thing is: figure-sizes.js. Where the ends of a piece stand: figure-homes.js. The layout, made from the
// model: figure-layout.js. A cut and a join: figure-cut.js. Handles: figure-tube.js. Plates: figure-plate.js.)
//
// Layout tree:
//   { root, next, pieces: { id: { id, parent: cutId | null, R, ends: [end] } },
//     cuts: { id: { id, a: pieceId, b: pieceId, roll, base, rho, sep, lens } } }
//   end: { key, f | c (, s), d, h, fr, hf }
//   roll = base - 2*pi*twist; sep in [0, 1] (1 = open, < 1 = pinching).

import { roundAbout } from './open-end.js';
import { BAND_TOOTH, skirtOf, tubeTips } from './rim.js';
import { clamp, len3, lerp, smooth } from './gl-math.js';
import { cutMap, isPinching, mapPieceCones } from './figure-layout.js';
import { GAP, TAU, DEG, PILLOW_SEAM_AT, PILLOW_SEAM_HALF, EAR_DIR, EAR_LEN, EAR_REACH, EAR_TINT, bodyR, bellOf, BELL, TUBE_REACH, TUBE_LEAN, TUBE_ROOM, cuffA, bellMid, spikeOf, neckOf, crossOf, isCrossEnd, orderAt, crossRho, footOf } from './figure-sizes.js';
import { V, I3, ang, span, childFrame } from './figure-homes.js';
import { plateToWorld, buildPlatePose } from './figure-plate.js';
import { lensAt, _arch, fillTubeArch, tubePath } from './figure-tube.js';
import { layHandles } from './figure-hoops.js';

// (the frame: how many points stand for a ring a blob goes round under a Twist, and how far the ring bulges out between two of them, as a part of its width)
const RING = 12, RING_SAG = 1 - Math.cos(Math.PI / RING);

export { MOUTH_HALF, HORN_LEN, HORN_HAIR, HORN_STEPS, hornsOf } from './open-end.js';

/** Build the resolved 3D geometry descriptor for a tube/annulus/mobius/strip/rosette piece (piece.shape === 'tube'). */
function buildTubePose(p, view, L) {
  const cfg = p.spec || {}, cm = cutMap(view), vcuts = (view && view.cuts) || [], orders = (view && view.orders) || [];
  const variant = cfg.variant || 'annulus';
  const linked = cfg.cutId !== undefined ? (L.cuts[cfg.cutId] || cm[cfg.cutId]) : (vcuts.length === 1 ? (L.cuts[vcuts[0].id] || vcuts[0]) : null);
  const effLen = linked && Number.isFinite(linked.len) ? linked.len : (Number.isFinite(cfg.len) ? cfg.len : 2.4);
  const effTw = linked && Number.isFinite(linked.roll) ? -(linked.roll - (linked.base || 0)) / TAU : (Number.isFinite(cfg.tw) ? cfg.tw : 0);
  const corners = Array.isArray(cfg.corners) ? cfg.corners.slice() : [];
  const corners2 = Array.isArray(cfg.corners2) ? cfg.corners2.slice() : [];
  const cuff = 'c' + (cfg.cutId ?? (vcuts[0] ? vcuts[0].id : 1));                   // (the curve a funnel begins at, as the features name it)
  const endCones = (p.ends || []).filter((e) => e.f !== undefined);
  const rawCones = mapPieceCones(endCones, cfg.cones, orders, 'tc');

  if (variant === 'hyperboloid') {
    const isCyl = !!(cfg.cylinder || cfg.flat || cfg.frieze || cfg.sub === 'ii' || cfg.flare === false);
    if (isCyl) return { variant, style: 'cylinder', len: effLen, waistR: 0.56, halfH: 0.92, flare: [false, false], mirrors: [false, false], openEnds: [true, true], corners: [], cones: [], bell: BELL, boundR: Math.hypot(0.56, 0.92) + 0.16 };
    const bell = bellOf(cuffA(effLen), 26, true), waistR = TUBE_REACH / Math.hypot(bell.wide, bell.len);
    return { variant, style: 'hyperboloid', len: effLen, waistR, halfH: waistR * bell.len, flare: [true, true], mirrors: [false, false], openEnds: [true, true], corners: [], cones: [], bell, funnels: [{ key: cuff + '-', way: -1 }, { key: cuff + '+', way: 1 }], lean: TUBE_LEAN, mid: 0, boundR: TUBE_REACH + TUBE_ROOM };
  }
  if (variant === 'annulus') {
    const bandR = clamp(0.36 + 0.18 * effLen, 0.40, 1.02);
    if (cfg.flare || cfg.funnel || cfg.mirrors === 1) {
      // One end a mirror, the other a funnel. f∗: the mirror is the funnel's own cuff, so it is all bell. With corners on
      // the mirror (f∗23) there is a body between the mirror and the cuff, and the bell is the one a ball's funnel has.
      const body = corners.length > 0, bell = body ? BELL : bellOf(cuffA(effLen), 26, true);
      const waistR = body ? bandR : TUBE_REACH / bellMid(bell, 1, 0).reach, halfH = body ? clamp(0.45 + 0.08 * effLen, 0.42, 0.72) : waistR * bell.len;
      const { z, reach } = bellMid(bell, waistR, body ? halfH + 0.38 : 0);
      return { variant, style: 'funnel', len: effLen, tw: effTw, waistR, halfH, body: body ? halfH : 0, flare: [true, false], mirrors: [false, true], openEnds: [true, false], corners, corners2, cones: [], bell, funnels: [{ key: cuff, way: 1 }], lean: TUBE_LEAN, mid: z, boundR: reach + TUBE_ROOM };
    }
    const waistR = bandR, halfH = clamp(0.56 / Math.max(0.42, waistR), 0.24, 0.78), toothed = corners.length || corners2.length;
    const boundR = Math.hypot(waistR, halfH + (toothed ? 0.38 : 0)) + 0.18;
    return { variant, style: toothed ? 'crown' : 'annulus', len: effLen, tw: effTw, waistR, halfH, flare: [false, false], mirrors: [true, true], openEnds: [false, false], corners, corners2, cones: [], bell: BELL, boundR };
  }
  if (variant === 'mobius') {
    const hasMirror = cfg.mirror === true || (typeof cfg.mirrors === 'number' && cfg.mirrors > 0) || cfg.mirrors === true;
    const isFlare = !!(cfg.flare || cfg.funnel);
    const style = hasMirror ? 'mirror' : isFlare ? 'funnel' : 'open';
    const waistR = clamp(0.58 + 0.14 * effLen, 0.62, 1.05);
    const halfH = clamp(0.30 / Math.max(0.62, waistR), 0.22, 0.42);
    const boundR = waistR + halfH * (isFlare ? 1.45 : 1.15) + 0.18 + (hasMirror && corners.length ? BAND_TOOTH : 0);
    return { variant, style, len: effLen, waistR, halfH, flare: [isFlare, isFlare], mirrors: [hasMirror, hasMirror], openEnds: [!hasMirror, !hasMirror], corners: hasMirror ? corners : [], cones: [], bell: BELL, ...(style === 'funnel' ? { funnels: [{ key: cuff, way: 0 }] } : {}), boundR };
  }
  if (variant === 'rosette') {
    // Rosette cone (sin a = 1/n), mirror wedge (pi/n), or open/half plane fading at rim `reach`.
    const n = Math.max(1, Math.round(cfg.n || 1)), mirror = !!cfg.mirror;
    const style = mirror ? (n >= 2 ? 'wedge' : 'half') : n >= 2 ? 'cone' : 'plane';
    const reach = style === 'cone' ? 2.1 : style === 'wedge' ? 1.9 : 1.25;      // (how far out it is drawn: along the cone's side, or from the middle)
    const sinA = style === 'cone' ? 1 / n : 1, cosA = Math.sqrt(Math.max(0, 1 - sinA * sinA));
    const cones = [];
    let apex = [0, 0, 0];
    if (style === 'cone') {
      // (it stands point up, the middle of its height at the piece's middle; the point is the feature, in its colour)
      apex = [0, 0, 0.5 * reach * cosA];
      const ic = rawCones[0] || { order: n, key: 'f0', f: 0 }, s0 = 0.3 * reach;
      cones.push({ order: n, f: ic.f, key: ic.key || 'f0', base: [0, 0, apex[2] - s0 * cosA], dir: [0, 0, 1], r0: s0 * sinA, h: s0 * cosA, tip: apex.slice() });
    } else if (style === 'wedge') {
      apex = [0, 0, -0.5 * reach];                                               // (its corner below, the two mirrors up either side)
    }
    const boundR = (style === 'cone' ? Math.hypot(reach * sinA, 0.5 * reach * cosA) : style === 'wedge' ? Math.hypot(reach * Math.sin(Math.PI / (2 * n)), 0.5 * reach) : reach) + 0.18;
    return { variant, style, n, mirror, len: effLen, reach, sinA, cosA, apex, waistR: reach * sinA, halfH: 0.5 * reach, flare: [false, false], mirrors: [mirror, mirror], openEnds: [true, true], corners: [], cones, bell: BELL, boundR };
  }
  // variant === 'strip' (all 5 non-cylindrical friezes: ∞*, *∞∞, 22∞, 2*∞, *22∞)
  const mirrorCount = typeof cfg.mirrors === 'number' ? cfg.mirrors : (cfg.mirrors ? 1 : 0);
  let style = cfg.style || '';
  if (!style) {
    if (rawCones.length >= 2 && mirrorCount === 0) style = 'half-pillow';
    else if (mirrorCount >= 1 && rawCones.length >= 1) style = 'cone-strip';
    else if (corners.length >= 1) style = 'corner-strip';
    else if (mirrorCount >= 2) style = 'parallel';
    else style = 'half-cylinder';
  }
  const waistR = 0.56, halfH = 1.02;
  const cones = [];
  if (style === 'half-pillow') {
    // Flattened pillow seam: cone points sit at the seam corners with pointed ears along `dir`.
    const cList = rawCones.length >= 2 ? rawCones.slice(0, 2) : [{ order: 2, key: 'tc0' }, { order: 2, key: 'tc1' }];
    cList.forEach((ic, idx) => {
      const sg = idx === 0 ? 1 : -1, ord = ic.order || 2;
      const corner = [halfH * PILLOW_SEAM_AT, 0, sg * waistR * PILLOW_SEAM_HALF], dir = V.norm([EAR_DIR[0], 0, sg * EAR_DIR[1]]);
      cones.push({ order: ord, f: ic.f, key: ic.key, base: corner, corner, dir, r0: 0, h: EAR_LEN, tip: V.add(corner, V.scale(dir, EAR_LEN)) });
    });
  } else if (style === 'cone-strip') {
    const ic = rawCones[0] || { order: 2, key: 'tc0' }, ord = ic.order || 2, slope = Math.sqrt(Math.max(1, ord * ord - 1));
    const r0 = Math.min(0.22, 0.62 / slope), h = (r0 * slope) / 1.5;
    // (it stands at the middle of the strip's round end, as far from the mirror as half the strip is wide: gl3-mesh.js
    // draws that end round about this point. On the surface itself the near end is folded shut about it)
    const base = [0.85 * halfH - waistR, 0.16, 0.0], dir = [0, 1, 0];
    cones.push({ order: ord, f: ic.f, key: ic.key, base, dir, r0, h, tip: V.add(base, V.scale(dir, h)) });
  }
  const boundR = Math.hypot(halfH, waistR) + 0.24;
  return {
    variant: 'strip', style, len: effLen, waistR, halfH,
    // (the pillow's seam and its corners' points, for the one that draws it: gl3-mesh.js, emitTube)
    seamAt: PILLOW_SEAM_AT, seamHalf: PILLOW_SEAM_HALF, earReach: EAR_REACH, earTint: EAR_TINT,
    flare: [false, false],
    mirrors: style === 'parallel' ? [true, true] : style === 'half-pillow' ? [false, false] : [true, false],
    openEnds: style === 'parallel' ? [true, true] : [true, false],
    corners, cones, bell: BELL, boundR,
  };
}

/** Place pieces, tubes, and bounding blobs for a layout and view without running `frameOf` yet. */
export function poseFrameInput(L, view) {
  const out = [], byId = {}, ports = [], hung = {};                        // hung: the piece each piece hangs on, and by which cut
  const allCuts = Object.values(L.cuts);
  let hasAnyLens = false;
  for (let i = 0; i < allCuts.length; i++) if (isPinching(allCuts[i])) { hasAnyLens = true; break; }
  const place = (id, c, F) => {
    const p = L.pieces[id];
    if (p.shape === 'plate') {
      const pl = buildPlatePose(p, view, L);
      const rec = { id, shape: 'plate', c, F, R: pl.boundR, ends: [], own: p.spec?.own, plate: pl };
      out.push(rec); byId[id] = rec;
      return;
    }
    if (p.shape === 'tube') {
      const tb = buildTubePose(p, view, L);
      const rec = { id, shape: 'tube', c, F, R: tb.boundR, ends: [], own: p.spec?.own, tube: tb };
      out.push(rec); byId[id] = rec;
      return;
    }
    let R = p.R;
    // while a cut of this piece is still pinching, the piece's radius is the lens's
    let myLens = null;
    if (hasAnyLens) {
      for (let i = 0; i < allCuts.length; i++) {
        const cc = allCuts[i];
        if (isPinching(cc) && (cc.a === id || cc.b === id)) { myLens = cc; break; }
      }
    }
    let lens = null;
    if (myLens) {
      const capP = L.pieces[myLens.lens.cap], othP = L.pieces[myLens.a === myLens.lens.cap ? myLens.b : myLens.a];
      lens = lensAt(myLens.sep, myLens.lens, bodyR(capP.ends.length), bodyR(othP.ends.length), myLens.rho);
      R = id === myLens.lens.cap ? lens.rc : lens.ro;
    }
    const rec = { id, c, F, R, ends: [] };
    out.push(rec); byId[id] = rec;
    // where every end points, and how wide the feet of those at rest are (a neck that is pinching keeps off them)
    const dirs = p.ends.map((e) => span(F, e.d));
    const feet = p.ends.map((e) => (lens && L.cuts[e.c] && isPinching(L.cuts[e.c]) ? null : footOf(view, L.cuts, R, e)));
    for (const [i, e] of p.ends.entries()) {
      const dir = dirs[i];
      if (e.f !== undefined) {
        const sp = spikeOf(orderAt(view, e), R);
        rec.ends.push({ key: e.key, f: e.f, dir, kind: 'spike', th0: sp.th0, h: sp.h, cusp: !!sp.cusp, tip: V.add(c, V.scale(dir, R + sp.h)) });
        continue;
      }
      if (isCrossEnd(e, L.cuts)) {
        const cc = e.c !== undefined ? L.cuts[e.c] : null, rho = crossRho(L.cuts, e), cr = crossOf(rho, R);
        const bead = cc && cc.b === id ? V.turn(F[1], F[2], -(cc.base || 0)) : span(F, e.fr);
        rec.ends.push({
          key: e.key, ...(e.c !== undefined ? { c: e.c } : {}), ...(e.x !== undefined ? { x: e.x } : {}),
          dir, kind: 'cross', rimR: rho, rc: cr.rc, zb: cr.zb, thB: cr.thC, H: cr.H, k: cr.k, front: bead,
          rimC: V.add(c, V.scale(dir, R + cr.H)), top: V.add(c, V.scale(dir, R + cr.H + cr.k)),
        });
        continue;
      }
      const cc = L.cuts[e.c];
      let x, rimR, gap, blend, delta;
      if (isPinching(cc) && lens) {
        x = id === cc.lens.cap ? lens.ycap : lens.xoth; rimR = lens.rim; gap = lens.gap; blend = lens.b;
        delta = blend * neckOf(cc.rho, id === cc.lens.cap ? bodyR(L.pieces[cc.lens.cap].ends.length) : bodyR(p.ends.length)).delta;
      } else { const nk = neckOf(cc.rho, R); x = nk.x; rimR = cc.rho; gap = GAP; blend = 1; delta = nk.delta; }
      let zb = clamp(x - delta, -0.995 * R, 0.995 * R);
      const rimH = x - gap / 2;
      if (feet[i] === null) {
        // half-way through a pinch the neck's flared foot is at its widest: it stops short of the other ends' feet
        let lim = Math.PI;
        for (let j = 0; j < dirs.length; j++) if (j !== i && feet[j] !== null) lim = Math.min(lim, ang(dir, dirs[j]) - feet[j] - 1.5 * DEG);
        zb = Math.max(zb, R * Math.cos(Math.max(0.05, lim)));
      } else if (dirs.length >= 4 && feet[i] !== null) {
        let maxThB = Math.PI;
        for (let j = 0; j < dirs.length; j++) {
          if (j === i || feet[j] === null) continue;
          const sep = ang(dir, dirs[j]);
          if (feet[i] + feet[j] > sep - 1.5 * DEG) {
            const share = feet[i] / Math.max(1e-6, feet[i] + feet[j]);
            maxThB = Math.min(maxThB, Math.max(0.05, (sep - 1.5 * DEG) * share));
          }
        }
        if (maxThB < Math.PI) zb = Math.max(zb, R * Math.cos(maxThB));
      }
      // the bead: on the near side at the front of what hangs there; on the far side where that front is when the twist is 0
      const bead = cc.b === id ? V.turn(F[1], F[2], -(cc.base || 0)) : span(F, e.fr);
      const end = { key: e.key, c: e.c, dir, kind: 'neck', x, rimH, rimR, zb, thB: Math.acos(zb / R), blend, open: gap / GAP, rimC: V.add(c, V.scale(dir, rimH)), mark: V.add(V.add(c, V.scale(dir, rimH)), V.scale(bead, rimR)) };
      // one end of a handle: a port, from which its tube sets out (front: a direction across it, to start the tube's own frame from)
      if (e.s !== undefined) { end.kind = 'port'; end.s = e.s; end.front = bead; end.piece = id; ports.push(end); }
      // a mirror: the surface ends there, at the rim (no gap: nothing lies across)
      // (an open funnel: a mirror's end with a bell in place of its pane of glass; flare, bell)
      else if (cc.mirror) { end.kind = 'mirror'; end.rimH = x; end.rimC = V.add(c, V.scale(dir, x)); if (cc.flare) { end.flare = true; end.bell = BELL; } }
      // a crown: across the neck's gap stands its collar, a cup whose rim is the mirror, with a point for every corner;
      // it is turned about the neck by the twist (roll), like any piece that hangs on a cut
      else if (cc.crown) { end.kind = 'crown'; end.corners = cc.crown; end.front = bead; end.roll = cc.roll; }
      rec.ends.push(end);
      // the piece across the cut, if this is the near side
      if (cc.a === id && L.pieces[cc.b]) {
        const child = L.pieces[cc.b];
        let y;
        if (isPinching(cc) && lens) y = cc.b === cc.lens.cap ? lens.ycap : lens.xoth;
        else y = neckOf(cc.rho, child.R).x;
        // (a child that is itself pinching at another cut has that lens's radius; one cut pinches at a time)
        hung[cc.b] = { up: id, cut: cc };
        place(cc.b, V.add(c, V.scale(dir, x + y)), childFrame(F, e, cc.roll));
      }
    }
  };
  if (L.pieces[L.root]) place(L.root, [0, 0, 0], I3);
  // the handles: a tube from the port of o- to the port of o+, as wide as the waist is long; tw: its twist
  const tubes = [], cm = cutMap(view);
  for (const a of ports) {
    if (a.s !== 0) continue;
    const b = ports.find((q) => q.s === 1 && q.c === a.c);
    if (!b) continue;
    tubes.push({ c: a.c, a, b, rho: a.rimR, tw: cm[a.c] ? cm[a.c].tw : 0, path: null });
  }
  // (a handle whose ends do not stand side by side on their ball goes round it: figure-hoops.js)
  layHandles(tubes, byId, allCuts.find(isPinching));
  // What must stay in view: every ball, plate, tube, and all that stands out of one. Each is a blob [where, how far
  // round it, the piece it stands on].
  const blobs = [];
  for (const p of out) {
    if (p.shape === 'plate' && p.plate) {
      // (a plate with a corner at infinity reaches further one way than another: framed by what there is of it)
      // (and its half funnels' lips, which stand out past its sides: the lower one of ∗∞|∗|∗ lay at the edge of the picture)
      const lips = (hf) => [-1, 1].map((x) => { const { long, at } = skirtOf(hf), out = hf.R_hf + long, s = x * at(1); return [out * hf.rHat[0] + s * hf.tHat[0], out * hf.rHat[1] + s * hf.tHat[1], 0.16]; });
      const pl = p.plate, rd = pl.horns.length ? roundAbout([...pl.horns.map((h) => [...h.tip, 0.1]), ...pl.cornerPts.map((q) => [q.u, q.v, 0.16]), ...pl.contour.filter((q, i) => i % 4 === 0).map((q) => [q.u, q.v, 0.12]), ...pl.halfFunnels.flatMap(lips)]) : null;
      if (rd) { blobs.push([V.add(p.c, plateToWorld(rd.u, rd.v)), rd.r, p.id]); for (const ic of pl.interiorCones) blobs.push([ic.tip, 0.24, p.id]); continue; }
      blobs.push([p.c, p.R + 0.12, p.id]);
      for (const ic of p.plate.interiorCones) blobs.push([ic.tip, 0.24, p.id]);
      for (const cp of p.plate.cornerPts) { blobs.push([cp.p, 0.16, p.id]); if (cp.tip) blobs.push([cp.tip, 0.1, p.id]); }
      continue;
    }
    if (p.shape === 'tube' && p.tube) {
      blobs.push([p.c, p.R + 0.1, p.id]);
      for (const ic of p.tube.cones) blobs.push([ic.tip, 0.22, p.id]);
      for (const tip of tubeTips(p)) blobs.push([tip, 0.1, p.id]);
      continue;
    }
    blobs.push([p.c, p.R + 0.1, p.id]);
    for (const e of p.ends) {
      if (e.kind === 'spike') blobs.push([e.tip, 0.34, p.id]);
      else if (e.kind === 'cross' && e.top) blobs.push([e.top, e.rc + 0.14, p.id]);
      else if (e.kind === 'crown') {
        blobs.push([V.add(p.c, V.scale(e.dir, e.rimH + 0.77)), 1.42 * e.rimR + 0.3, p.id]);
        // (a corner at infinity: its open end runs on past the cup's rim, leaning out as the cup's wall does: rim.js, cupOf)
        if (e.corners.includes(Infinity)) blobs.push([V.add(p.c, V.scale(e.dir, e.rimH + 0.85)), 1.67 * e.rimR + 0.5, p.id]);
      }
      // (an open funnel's bell reaches BELL.len past its rim and widens to BELL.wide of it)
      else if (e.flare && e.rimC && Number.isFinite(e.rimR)) blobs.push([V.add(e.rimC, V.scale(e.dir, BELL.len * e.rimR)), BELL.wide * e.rimR + 0.12, p.id]);
      else if (e.rimC && Number.isFinite(e.rimR)) blobs.push([e.rimC, e.rimR + 0.12, p.id]);
    }
  }
  return { pieces: out, byId, tubes, hung, blobs };
}

// Precomputed trig / Bezier tables & reusable flat scratch buffers for frameOf()
const RING_COS = new Float64Array(RING);
const RING_SIN = new Float64Array(RING);
for (let j = 0; j < RING; j++) {
  const an = (TAU * j) / RING;
  RING_COS[j] = Math.cos(an);
  RING_SIN[j] = Math.sin(an);
}
const BEZ6_K0 = new Float64Array(7), BEZ6_K1 = new Float64Array(7), BEZ6_K2 = new Float64Array(7), BEZ6_K3 = new Float64Array(7);
for (let i = 0; i <= 6; i++) {
  const t = i / 6, u = 1 - t;
  BEZ6_K0[i] = u * u * u;
  BEZ6_K1[i] = 3 * u * u * t;
  BEZ6_K2[i] = 3 * u * t * t;
  BEZ6_K3[i] = t * t * t;
}

let _frCap = 4096;
let _frKx = new Float64Array(_frCap), _frKy = new Float64Array(_frCap), _frKz = new Float64Array(_frCap);
let _frUx = new Float64Array(_frCap), _frUy = new Float64Array(_frCap), _frUz = new Float64Array(_frCap);
let _frW = new Float64Array(_frCap), _frPad = new Float64Array(_frCap), _frHasU = new Uint8Array(_frCap);
function ensureFrCap(need) {
  if (need <= _frCap) return;
  let cap = _frCap;
  while (cap < need) cap <<= 1;
  const grow = (src, Ctor) => { const n = new Ctor(cap); n.set(src); return n; };
  _frKx = grow(_frKx, Float64Array); _frKy = grow(_frKy, Float64Array); _frKz = grow(_frKz, Float64Array);
  _frUx = grow(_frUx, Float64Array); _frUy = grow(_frUy, Float64Array); _frUz = grow(_frUz, Float64Array);
  _frW = grow(_frW, Float64Array); _frPad = grow(_frPad, Float64Array); _frHasU = grow(_frHasU, Uint8Array);
  _frCap = cap;
}

let _swCap = 256;
let _swAx = new Float64Array(_swCap), _swAy = new Float64Array(_swCap), _swAz = new Float64Array(_swCap), _swAp = new Float64Array(_swCap);
let _swBx = new Float64Array(_swCap), _swBy = new Float64Array(_swCap), _swBz = new Float64Array(_swCap), _swBp = new Float64Array(_swCap);
function ensureSwCap(need) {
  if (need <= _swCap) return;
  let cap = _swCap;
  while (cap < need) cap <<= 1;
  _swCap = cap;
  _swAx = new Float64Array(cap); _swAy = new Float64Array(cap); _swAz = new Float64Array(cap); _swAp = new Float64Array(cap);
  _swBx = new Float64Array(cap); _swBy = new Float64Array(cap); _swBz = new Float64Array(cap); _swBp = new Float64Array(cap);
}

/**
 * Standalone twist-invariant bounding frame (`{ centre, radius }`) for a posed figure.
 * Accepts either a precomputed `poseFrameInput(L, view)` object `(input, firm = false)` or `(L, view, firm = false)`.
 * `firm`: only the Twists of cuts that stand open count (a cut still pinching: the figure as it stands).
 */
export function frameOf(input, firm = false, optFirm = false) {
  if (input && input.pieces && !Array.isArray(input.pieces) && input.cuts && firm && typeof firm === 'object') {
    return frameOf(poseFrameInput(input, firm), !!optFirm);
  }
  const { blobs, tubes, byId, hung } = input;
  const lines = input.lines || new Map(), chains = input.chains || new Map();
  const chainsFirm = firm ? new Map() : null;
  /**
   * The line a piece is turned about by the Twist of the cut it hangs on (null: the root). at, u: a point of it and
   * its direction; e1, e2: two directions across it that stand still in the parent's frame; ph: how far round the
   * piece stands now, from e1 toward e2; up: the parent; soft: its cut is still pinching.
   */
  const lineOf = (id) => {
    if (lines.has(id)) return lines.get(id);
    let ln = null;
    const me = byId[id], up = hung[id] ? byId[hung[id].up] : null;
    if (me && up) {
      const d = V.sub(me.c, up.c), l = len3(d);
      if (l > 1e-9) {
        const u = V.scale(d, 1 / l);
        const across = (F) => { const f = Math.abs(V.dot(F[0], u)) < 0.9 ? F[0] : F[1]; return V.norm(V.sub(f, V.scale(u, V.dot(f, u)))); };
        const e1 = across(up.F), e2 = V.turn(e1, u, Math.PI / 2), w = across(me.F);
        ln = {
          at: me.c, u, e1, e2, ph: Math.atan2(V.dot(w, e2), V.dot(w, e1)), up: up.id, soft: hung[id].cut.sep < 1,
          // Precompute sin of angle to each coordinate axis for fast AABB projection
          su0: Math.sqrt(Math.max(0, 1 - u[0] * u[0])),
          su1: Math.sqrt(Math.max(0, 1 - u[1] * u[1])),
          su2: Math.sqrt(Math.max(0, 1 - u[2] * u[2])),
        };
      }
    }
    lines.set(id, ln);
    return ln;
  };
  const chainOf = (id) => {
    if (!chains.has(id)) { const ch = []; for (let at = id, n = 0; hung[at] && n < 64; at = hung[at].up, n++) { const ln = lineOf(at); if (ln) ch.push(ln); } chains.set(id, ch); }
    return chains.get(id);
  };
  const upsOf = (id) => { const ups = [id]; for (let at = id, n = 0; hung[at] && n < 64; at = hung[at].up, n++) ups.push(hung[at].up); return ups; };
  const chain2 = (id) => {
    if (!firm) return chainOf(id);
    let ch = chainsFirm.get(id);
    if (!ch) { ch = chainOf(id).filter((ln) => !ln.soft); chainsFirm.set(id, ch); }
    return ch;
  };

  let nRings = 0;
  let lo0 = Infinity, lo1 = Infinity, lo2 = Infinity;
  let hi0 = -Infinity, hi1 = -Infinity, hi2 = -Infinity;

  const pushPointRing = (kx, ky, kz, pad) => {
    if (nRings >= _frCap) ensureFrCap(nRings + 1);
    const i = nRings++;
    _frKx[i] = kx; _frKy[i] = ky; _frKz[i] = kz;
    _frW[i] = 0; _frPad[i] = pad; _frHasU[i] = 0;
    if (kx - pad < lo0) lo0 = kx - pad; if (kx + pad > hi0) hi0 = kx + pad;
    if (ky - pad < lo1) lo1 = ky - pad; if (ky + pad > hi1) hi1 = ky + pad;
    if (kz - pad < lo2) lo2 = kz - pad; if (kz + pad > hi2) hi2 = kz + pad;
  };

  const pushCircleRing = (kx, ky, kz, ln, wide, pad) => {
    if (nRings >= _frCap) ensureFrCap(nRings + 1);
    const i = nRings++;
    const u = ln.u;
    _frKx[i] = kx; _frKy[i] = ky; _frKz[i] = kz;
    _frUx[i] = u[0]; _frUy[i] = u[1]; _frUz[i] = u[2];
    _frW[i] = wide; _frPad[i] = pad; _frHasU[i] = 1;
    const w0 = pad + wide * ln.su0;
    const w1 = pad + wide * ln.su1;
    const w2 = pad + wide * ln.su2;
    if (kx - w0 < lo0) lo0 = kx - w0; if (kx + w0 > hi0) hi0 = kx + w0;
    if (ky - w1 < lo1) lo1 = ky - w1; if (ky + w1 > hi1) hi1 = ky + w1;
    if (kz - w2 < lo2) lo2 = kz - w2; if (kz + w2 > hi2) hi2 = kz + w2;
  };

  /** Zero-allocation sweep of point (qx, qy, qz, pad) along `chain`. */
  const sweepChain = (qx, qy, qz, pad, chain, spare = 2) => {
    const cLen = chain.length;
    if (cLen === 0) {
      pushPointRing(qx, qy, qz, pad);
      return;
    }
    if (cLen === 1) {
      const last = chain[0], at = last.at, u = last.u;
      const dx = qx - at[0], dy = qy - at[1], dz = qz - at[2];
      const z = dx * u[0] + dy * u[1] + dz * u[2];
      const kx = at[0] + u[0] * z, ky = at[1] + u[1] * z, kz = at[2] + u[2] * z;
      pushCircleRing(kx, ky, kz, last, Math.hypot(qx - kx, qy - ky, qz - kz), pad);
      return;
    }
    let ax = _swAx, ay = _swAy, az = _swAz, ap = _swAp;
    let bx = _swBx, by = _swBy, bz = _swBz, bp = _swBp;
    ax[0] = qx; ay[0] = qy; az[0] = qz; ap[0] = pad;
    let count = 1;
    for (let i = 0; i < cLen - 1; i++) {
      const ln = chain[i], ball = cLen - 1 - i > spare;
      const at = ln.at, u = ln.u, e1 = ln.e1, e2 = ln.e2;
      const at0 = at[0], at1 = at[1], at2 = at[2], u0 = u[0], u1 = u[1], u2 = u[2];
      const e10 = e1[0], e11 = e1[1], e12 = e1[2], e20 = e2[0], e21 = e2[1], e22 = e2[2];
      const maxOut = ball ? count : count * RING;
      if (maxOut > _swCap) {
        const oldAx = ax, oldAy = ay, oldAz = az, oldAp = ap;
        ensureSwCap(maxOut);
        ax = _swAx; ay = _swAy; az = _swAz; ap = _swAp;
        bx = _swBx; by = _swBy; bz = _swBz; bp = _swBp;
        for (let t = 0; t < count; t++) { ax[t] = oldAx[t]; ay[t] = oldAy[t]; az[t] = oldAz[t]; ap[t] = oldAp[t]; }
      }
      let nextN = 0;
      for (let pi = 0; pi < count; pi++) {
        const px = ax[pi], py = ay[pi], pz = az[pi], pd = ap[pi];
        const dx = px - at0, dy = py - at1, dz = pz - at2;
        const z = dx * u0 + dy * u1 + dz * u2;
        const kx = at0 + u0 * z, ky = at1 + u1 * z, kz = at2 + u2 * z;
        const wide = Math.hypot(px - kx, py - ky, pz - kz);
        if (wide < 1e-6) {
          bx[nextN] = px; by[nextN] = py; bz[nextN] = pz; bp[nextN] = pd; nextN++;
        } else if (ball) {
          bx[nextN] = kx; by[nextN] = ky; bz[nextN] = kz; bp[nextN] = pd + wide; nextN++;
        } else {
          const pdSag = pd + wide * RING_SAG;
          for (let j = 0; j < RING; j++) {
            const wc = wide * RING_COS[j], ws = wide * RING_SIN[j];
            bx[nextN] = kx + e10 * wc + e20 * ws;
            by[nextN] = ky + e11 * wc + e21 * ws;
            bz[nextN] = kz + e12 * wc + e22 * ws;
            bp[nextN] = pdSag;
            nextN++;
          }
        }
      }
      let tmp = ax; ax = bx; bx = tmp;
      tmp = ay; ay = by; by = tmp;
      tmp = az; az = bz; bz = tmp;
      tmp = ap; ap = bp; bp = tmp;
      count = nextN;
    }
    const last = chain[cLen - 1], at = last.at, u = last.u;
    const at0 = at[0], at1 = at[1], at2 = at[2], u0 = u[0], u1 = u[1], u2 = u[2];
    for (let pi = 0; pi < count; pi++) {
      const px = ax[pi], py = ay[pi], pz = az[pi], pd = ap[pi];
      const z = (px - at0) * u0 + (py - at1) * u1 + (pz - at2) * u2;
      const kx = at0 + u0 * z, ky = at1 + u1 * z, kz = at2 + u2 * z;
      pushCircleRing(kx, ky, kz, last, Math.hypot(px - kx, py - ky, pz - kz), pd);
    }
  };

  for (let bi = 0; bi < blobs.length; bi++) {
    const b = blobs[bi], q = b[0];
    sweepChain(q[0], q[1], q[2], b[1], chain2(b[2]), 2);
  }

  // Helper to precompute all n^len turned (rimC, dir) poses of one branch of a handle tube
  const precomputeBranch = (chain, n, e) => {
    const len = chain.length;
    let total = 1;
    for (let i = 0; i < len; i++) total *= n;
    const rx = new Float64Array(total), ry = new Float64Array(total), rz = new Float64Array(total);
    const dx = new Float64Array(total), dy = new Float64Array(total), dz = new Float64Array(total);
    if (len === 0) {
      rx[0] = e.rimC[0]; ry[0] = e.rimC[1]; rz[0] = e.rimC[2];
      dx[0] = e.dir[0]; dy[0] = e.dir[1]; dz[0] = e.dir[2];
      return { total, rx, ry, rz, dx, dy, dz };
    }
    // Precompute cos/sin for each step at each chain level
    const cs = new Float64Array(len * n), sn = new Float64Array(len * n);
    for (let i = 0; i < len; i++) {
      const ph = chain[i].ph;
      for (let s = 0; s < n; s++) {
        const an = (TAU * s) / n - ph;
        cs[i * n + s] = Math.cos(an);
        sn[i * n + s] = Math.sin(an);
      }
    }
    const idx = new Int32Array(len);
    for (let p = 0; p < total; p++) {
      let px = e.rimC[0], py = e.rimC[1], pz = e.rimC[2];
      let vx = e.dir[0], vy = e.dir[1], vz = e.dir[2];
      for (let i = 0; i < len; i++) {
        const ln = chain[i], at = ln.at, u = ln.u;
        const u0 = u[0], u1 = u[1], u2 = u[2];
        const c = cs[i * n + idx[i]], s = sn[i * n + idx[i]], omc = 1 - c;
        // about(ln, p, an)
        const ox = px - at[0], oy = py - at[1], oz = pz - at[2];
        const kpx = u1 * oz - u2 * oy, kpy = u2 * ox - u0 * oz, kpz = u0 * oy - u1 * ox;
        const kdp = (u0 * ox + u1 * oy + u2 * oz) * omc;
        px = at[0] + ox * c + kpx * s + u0 * kdp;
        py = at[1] + oy * c + kpy * s + u1 * kdp;
        pz = at[2] + oz * c + kpz * s + u2 * kdp;
        // turn(dir, u, an)
        const kvx = u1 * vz - u2 * vy, kvy = u2 * vx - u0 * vz, kvz = u0 * vy - u1 * vx;
        const kdv = (u0 * vx + u1 * vy + u2 * vz) * omc;
        const nvx = vx * c + kvx * s + u0 * kdv;
        const nvy = vy * c + kvy * s + u1 * kdv;
        const nvz = vz * c + kvz * s + u2 * kdv;
        vx = nvx; vy = nvy; vz = nvz;
      }
      rx[p] = px; ry[p] = py; rz[p] = pz;
      dx[p] = vx; dy[p] = vy; dz[p] = vz;
      let j = 0;
      while (j < len && ++idx[j] === n) { idx[j] = 0; j++; }
    }
    return { total, rx, ry, rz, dx, dy, dz };
  };

  for (let ti = 0; ti < tubes.length; ti++) {
    const t = tubes[ti];
    const pad = t.rho + 0.25;
    const ub = new Set(upsOf(t.b.piece)), stem = upsOf(t.a.piece).find((id) => ub.has(id)) ?? t.a.piece, shared = chainOf(stem).length;
    const stemChain = chain2(stem);
    let A = chainOf(t.a.piece), B = chainOf(t.b.piece);
    A = A.slice(0, A.length - shared); B = B.slice(0, B.length - shared);
    if (firm) { A = A.filter((ln) => !ln.soft); B = B.filter((ln) => !ln.soft); }
    const k = A.length + B.length;
    if (!k) {
      const path = t.path;
      for (let i = 0; i < path.length; i++) { const q = path[i]; sweepChain(q[0], q[1], q[2], pad, stemChain, 2); }
      continue;
    }
    if (k > 3) {
      for (const e of [t.a, t.b]) {
        const ch = chain2(e.piece), rc = e.rimC, ed = e.dir;
        sweepChain(rc[0], rc[1], rc[2], pad, ch, 2);
        sweepChain(rc[0] + ed[0] * 3.2, rc[1] + ed[1] * 3.2, rc[2] + ed[2] * 3.2, pad, ch, 2);
      }
      continue;
    }
    const n = k === 1 ? 24 : k === 2 ? 12 : 8;
    const padSlack = pad + 3.5 * k * (1 - Math.cos(Math.PI / n));
    const spareT = k < 2 ? 2 - k : 0;
    const pA = precomputeBranch(A, n, t.a);
    const pB = precomputeBranch(B, n, t.b);
    const aTotal = pA.total, bTotal = pB.total;
    const aRx = pA.rx, aRy = pA.ry, aRz = pA.rz, aDx = pA.dx, aDy = pA.dy, aDz = pA.dz;
    const bRx = pB.rx, bRy = pB.ry, bRz = pB.rz, bDx = pB.dx, bDy = pB.dy, bDz = pB.dz;
    for (let ib = 0; ib < bTotal; ib++) {
      const p3x = bRx[ib], p3y = bRy[ib], p3z = bRz[ib];
      const bdx = bDx[ib], bdy = bDy[ib], bdz = bDz[ib];
      for (let ia = 0; ia < aTotal; ia++) {
        const p0x = aRx[ia], p0y = aRy[ia], p0z = aRz[ia];
        const adx = aDx[ia], ady = aDy[ia], adz = aDz[ia];
        fillTubeArch(p0x, p0y, p0z, adx, ady, adz, p3x, p3y, p3z, bdx, bdy, bdz);
        const p1x = _arch[3], p1y = _arch[4], p1z = _arch[5];
        const q1x = _arch[6], q1y = _arch[7], q1z = _arch[8];
        const Mx = _arch[9], My = _arch[10], Mz = _arch[11];
        const r1x = _arch[12], r1y = _arch[13], r1z = _arch[14];
        const p2x = _arch[15], p2y = _arch[16], p2z = _arch[17];
        for (let s = 0; s <= 6; s++) {
          const k0 = BEZ6_K0[s], k1 = BEZ6_K1[s], k2 = BEZ6_K2[s], k3 = BEZ6_K3[s];
          sweepChain(
            k0 * p0x + k1 * p1x + k2 * q1x + k3 * Mx,
            k0 * p0y + k1 * p1y + k2 * q1y + k3 * My,
            k0 * p0z + k1 * p1z + k2 * q1z + k3 * Mz,
            padSlack, stemChain, spareT,
          );
        }
        for (let s = 1; s <= 6; s++) {
          const k0 = BEZ6_K0[s], k1 = BEZ6_K1[s], k2 = BEZ6_K2[s], k3 = BEZ6_K3[s];
          sweepChain(
            k0 * Mx + k1 * r1x + k2 * p2x + k3 * p3x,
            k0 * My + k1 * r1y + k2 * p2y + k3 * p3y,
            k0 * Mz + k1 * r1z + k2 * p2z + k3 * p3z,
            padSlack, stemChain, spareT,
          );
        }
      }
    }
  }

  const cx = nRings ? (lo0 + hi0) * 0.5 : 0;
  const cy = nRings ? (lo1 + hi1) * 0.5 : 0;
  const cz = nRings ? (lo2 + hi2) * 0.5 : 0;
  let radius = 1;
  for (let i = 0; i < nRings; i++) {
    const dx = cx - _frKx[i], dy = cy - _frKy[i], dz = cz - _frKz[i];
    let r;
    if (_frHasU[i]) {
      const u0 = _frUx[i], u1 = _frUy[i], u2 = _frUz[i];
      const z = dx * u0 + dy * u1 + dz * u2;
      const off = Math.hypot(dx - u0 * z, dy - u1 * z, dz - u2 * z);
      r = Math.hypot(z, off + _frW[i]) + _frPad[i];
    } else {
      r = Math.hypot(dx, dy, dz) + _frPad[i];
    }
    if (r > radius) radius = r;
  }
  return { centre: [cx, cy, cz], radius };
}

// Twist-invariant frameOf() memo cache (LRU of size 8) so pure Twist drags hit in <0.01ms even across retarget() clones,
// while ANY change to piece radii/end directions, cut lengths/rho, sep, orders, or topology invalidates cleanly.
const _frameCache = new Map();
const FRAME_CACHE_MAX = 8;

function frameMemoKey(L, view, out) {
  let key = String(L.root);
  for (let pi = 0; pi < out.length; pi++) {
    const rec = out[pi];
    if (rec.shape === 'plate' || rec.shape === 'tube') return null;
    const p = L.pieces[rec.id];
    key += `|P${p.id}:${p.R}`;
    const ends = p.ends;
    for (let ei = 0; ei < ends.length; ei++) {
      const e = ends[ei], d = e.d, fr = e.fr;
      if (e.f !== undefined) {
        key += `;f${e.f}:${orderAt(view, e)}:${d[0]},${d[1]},${d[2]}`;
      } else {
        const xRho = e.c === undefined && isCrossEnd(e, L.cuts) ? crossRho(L.cuts, e) : 0;
        key += `;${e.key}:${e.s ?? ''}:${xRho}:${d[0]},${d[1]},${d[2]}:${fr ? `${fr[0]},${fr[1]},${fr[2]}` : ''}`;
      }
    }
  }
  const cids = Object.keys(L.cuts);
  for (let ci = 0; ci < cids.length; ci++) {
    const c = L.cuts[cids[ci]];
    // Exclude roll, base, tw: frameOf is twist-invariant for open cuts (sep >= 1)!
    key += `|C${c.id}:${c.a},${c.b}:${c.rho}:${c.sep}:${c.waist ? 1 : 0}${c.mirror ? 1 : 0}${c.flare ? 1 : 0}${c.cross ? 1 : 0}${c.crown ? c.crown.join('.') : ''}`;
  }
  return key;
}

/**
 * pose(layout, view) -> {
 *   pieces: [{ id, shape?, c, F: [x, y, z] (unit vectors), R, ends: [end], plate?, tube? }],
 *   end: { key, f | c, dir (world unit), kind: 'spike', th0, h, tip }
 *      | { key, c, dir, kind: 'neck', rimH, rimR, zb, thB, blend, rimC (centre of the rim), open (0..1: the gap),
 *          mark (a point of the rim: the bead. The beads of the two sides of a cut face each other when its twist is 0) },
 *      | { key, c?, x?, dir, kind: 'cross', rimR, rc, zb, thB, H, k, front, rimC, top },
 *      | the same with kind: 'port', s (0: o-, 1: o+), front: one end of a handle, where its tube sets out,
 *   tubes: [{ c, a, b (the two ports), rho, tw, path: [points of its middle line] }],
 *   centre, radius }
 */
export function pose(L, view) {
  const { pieces: out, byId, tubes, hung, blobs } = poseFrameInput(L, view);
  let open = 1;
  for (const id of Object.keys(hung)) if (hung[id].cut.sep < 1) open = Math.min(open, smooth(hung[id].cut.sep));
  let centre, radius;
  if (open >= 1) {
    const mk = frameMemoKey(L, view, out);
    const hit = mk !== null ? _frameCache.get(mk) : undefined;
    if (hit) {
      centre = [hit.cx, hit.cy, hit.cz];
      radius = hit.radius;
    } else {
      const ctx = { blobs, tubes, byId, hung, lines: new Map(), chains: new Map() };
      const res = frameOf(ctx, false);
      centre = res.centre;
      radius = res.radius;
      if (mk !== null) {
        if (_frameCache.size >= FRAME_CACHE_MAX) _frameCache.delete(_frameCache.keys().next().value);
        _frameCache.set(mk, { cx: centre[0], cy: centre[1], cz: centre[2], radius });
      }
    }
  } else {
    const ctx = { blobs, tubes, byId, hung, lines: new Map(), chains: new Map() };
    const full = frameOf(ctx, false);
    const firm = frameOf(ctx, true);
    centre = [lerp(firm.centre[0], full.centre[0], open), lerp(firm.centre[1], full.centre[1], open), lerp(firm.centre[2], full.centre[2], open)];
    radius = lerp(firm.radius, full.radius, open);
  }
  return { pieces: out, byId, centre, radius, tubes };
}
