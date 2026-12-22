// moves.js — the motion of one zip in the Zip it up tab, as a short row of phases (phasesOf), after which the tidy state
// that follows is drawn. Each phase builds a scene of its own: everything that does
// not take part is drawn as it stands (view.js), the piece being zipped is drawn here, in motion.
//
//   the polygon zipped to itself     Figure 8.1 first: it inflates into a ball with one hole
//   one rim, arrows opposite         the hole closes like a purse; unzipped arcs of rim stay as eyelets (8.4, 8.6)
//   one rim, arrows the same way     all of the rim zipped: the crosscap of the Zippers tab (8.4); with rim left over: two
//                                    flaps grow over the hole and meet with a half twist (8.7)
//   two rims                         the two holes grow tubes that meet (8.3); rim left over stays as an eyelet
//                                    where they meet (8.9)
// Before a zip runs, the edges slide round their rim to where the motion needs them ("prep"): the two zips large,
// the rest small. Sliding edges along a rim changes nothing.

import { Scene, addCell, roundHole } from '../geo/scene.js';
import { SIZES } from '../geo/layouts.js';
import { addCrosscapFeature, addTube } from '../geo/features.js';
import { TAU, mod, sub, norm, scale, addScaled, len, smooth, ramp } from '../geo/vec.js';
import { zips } from './engine.js';
import { buildScene, drawBallStatic, fillEmpty, rimKeys, holeRadius, slots, ballOf, SAMPLES } from './view.js';
import { addPurse, addStrap, addInflate } from './parts.js';
import { wordLines, fracPoint } from './draw.js';
import { THEME } from '../theme.js';

const GAP = 0.22;            // a left-over stretch of rim keeps this share of the turn while a zip runs
const n = SAMPLES;

// ---- placements: where each edge of a word sits on its rim, as fractions of a turn
const uniform = (m) => Array.from({ length: m }, (_, k) => ({ f0: k / m, f1: (k + 1) / m }));
/** The word laid evenly, read as one turn that starts at edge p (the edges before it in the list lie a turn further on). */
const readFrom = (m, p) => uniform(m).map((x, k) => (k < p ? { f0: x.f0 + 1, f1: x.f1 + 1 } : x));
/** The word's edges from edge p on, placed at `target` in that order, shifted by whole turns so that they run in order and edge p lies near `ref`. */
function placeFrom(p, target, ref) {
  const m = target.length, out = new Array(m);
  let prevEnd = -Infinity;
  target.forEach((t, k) => {
    const turn = t.f1 - t.f0;
    let f0 = t.f0;
    if (k === 0) f0 += Math.round((ref.f0 + ref.f1) / 2 - (t.f0 + t.f1) / 2);
    else { f0 += Math.round(prevEnd - f0); while (f0 < prevEnd - 1e-9) f0 += 1; while (f0 - prevEnd > 1 - 1e-9) f0 -= 1; }
    prevEnd = f0 + turn;
    out[(p + k) % m] = { f0, f1: prevEnd };
  });
  return out;
}
const mix = (a, b, u) => a.map((x, k) => ({ f0: x.f0 + (b[k].f0 - x.f0) * u, f1: x.f1 + (b[k].f1 - x.f1) * u }));
const moved = (a, b) => a.some((x, k) => Math.abs(x.f0 - b[k].f0) > 1e-3 || Math.abs(x.f1 - b[k].f1) > 1e-3);
/** `count` edges laid evenly on [f0, f1]. */
const within = (f0, f1, count) => Array.from({ length: count }, (_, k) => ({ f0: f0 + ((f1 - f0) * k) / count, f1: f0 + ((f1 - f0) * (k + 1)) / count }));

/** Line specs' edges for a word at a placement; uncovered stretches of the rim are drawn in a quiet line. */
function edgesOf(rim, pl, colorOf, skip = []) {
  const out = [];
  rim.forEach((e, k) => { if (!skip.includes(k)) out.push({ id: e.id, s: e.s, f0: pl[k].f0, f1: pl[k].f1, color: e.s ? colorOf(e.id) : THEME.ink }); });
  const order = pl.map((p, k) => k).sort((x, y) => pl[x].f0 - pl[y].f0);
  for (let i = 0; i < order.length; i++) {
    const a = pl[order[i]], b = pl[order[(i + 1) % order.length]], end = i + 1 < order.length ? b.f0 : b.f0 + 1;
    if (end - a.f1 > 2e-3) out.push({ id: null, s: 0, f0: a.f1, f1: end, color: THEME.soft });
  }
  return out;
}

/**
 * The motion of a step (one of stepsOf's, zipview.js), as a row of phases: [{ scene, frame, seconds, step(u) }]. A phase
 * draws any of its moments (u: 0 .. 1) whatever was drawn before it: its scene is a function of u alone. One with no
 * scene is a rest on the picture before it. point: the cone point or cusp that the zip makes, if it makes one.
 */
export function phasesOf(s, colorOf, point = null) {
  // (a flat patch becomes a ball first, its rim round site 0)
  const comp = s.before.comps[0], flat = s.looks0[0].kind === 'poly';
  const a = { comp, look: flat ? { kind: 'ball', rims: new Map([[rimKeys(comp)[0], 0]]), tubes: [], caps: [] } : s.looks0[0], id: s.id, colorOf, point };
  let row;
  try {
    const [A, B] = zips(s.before).get(s.id);
    row = [...(flat ? [inflate(a)] : []), ...(A.r === B.r ? sameRim(a, A, B) : twoRims(a, A, B)), rest(s.info.gaping ? 1.0 : 0.45)];
  } catch (err) {
    if (typeof console !== 'undefined') console.warn('phasesOf: no motion for this zip', err);
    // (the two arrows stand out for a moment, then the picture changes)
    row = [phase(0.7, () => buildScene(s.before, s.looks0, { colorOf, hot: () => s.id }))];
  }
  try { return row.map((enter) => enter()); } catch { return []; }
}
/** A phase that lasts `seconds`: build(at) makes its picture, { scene, frame }, which reads at every draw how far it has come, at.u. */
const phase = (seconds, build) => () => { const at = { u: 0 }, { scene, frame } = build(at); return { scene, frame, seconds, step(u) { at.u = u; } }; };
const rest = (seconds) => () => ({ scene: null, frame: null, seconds, step() {} });

/** The picture of the ball in which its rims of `skipKeys` are drawn by `draw(scene, L, taken)`, and the rest of it as it stands. */
function ballWith(a, skipKeys, draw) {
  const scene = new Scene(), S = slots(1), { L, taken } = drawBallStatic(scene, a.comp, a.look, S.list[0], n, { colorOf: a.colorOf, skipKeys });
  draw(scene, L, taken);
  fillEmpty(scene, L, taken);
  return { scene, frame: S.frame };
}

// ---- Figure 8.1
const inflate = (a) => phase(1.35, (at) => {
  const scene = new Scene(), S = slots(1), slot = S.list[0], st = ballOf(slot, n, a.look).sites[0].site, rim = a.comp.rims[0], pl = uniform(rim.length);
  const part = addInflate(scene, { center: slot.center, R: slot.R, m: rim.length, n0: st.n, e1: st.e1, e2: st.e2, rh: holeRadius(rim.length) * slot.R, progress: () => at.u });
  scene.addLines((sc) => wordLines(sc, part.ring, part.n, edgesOf(rim, pl, a.colorOf), { size: 0.11 * slot.R, hot: () => a.id }));
  return { scene, frame: S.frame };
});

// ---- the edges slide to where the zip needs them; the hole takes the size the zip needs
function prep(a, items) {
  if (!items.some((it) => moved(it.from, it.to) || Math.abs(it.r0 - it.r1) > 1e-4)) return [];
  return [phase(0.5, (at) => ballWith(a, new Set(items.map((it) => it.key)), (scene, L, taken) => {
    for (const it of items) {
      taken.add(it.site);
      const cell = addCell(scene, { site: L.sites[it.site].site, boundary: L.sites[it.site].boundary, Rs: L.Rs, hole: roundHole(() => it.r0 + (it.r1 - it.r0) * smooth(at.u)) });
      scene.addLines((sc) => wordLines(sc, cell.rim, n, edgesOf(it.rim, mix(it.from, it.to, smooth(at.u)), a.colorOf), { size: 0.11 * L.R, hot: () => a.id }));
    }
  }))];
}

// ---- one rim
function sameRim(a, A, B) {
  if (A.p > B.p) [A, B] = [B, A];
  const { R } = slots(1).list[0], rim = a.comp.rims[A.r], m = rim.length, key = rimKeys(a.comp)[A.r], site = a.look.rims.get(key);
  const lenU = B.p - A.p - 1, lenW = m - 2 - lenU, r0 = holeRadius(m) * R, midZ = (A.p + 0.5) / m;
  const from = readFrom(m, A.p), size = 0.11 * R, skip = new Set([key]);
  // place the word: z, then U, then z', then W, each on its given stretch
  const place = (z, U, zz, W) => placeFrom(A.p, [z, ...within(U[0], U[1], lenU), zz, ...within(W[0], W[1], lenW)], from[A.p]);

  if (A.s !== B.s) {
    // the purse: gap W at the axis, z, gap U opposite, z'
    const gU = lenU ? GAP : 0, gW = lenW ? GAP : 0, axis = midZ - (0.5 + gW / 2 - gU / 2) / 2;
    const to = place({ f0: axis + gW / 2, f1: axis + 0.5 - gU / 2 }, [axis + 0.5 - gU / 2, axis + 0.5 + gU / 2], { f0: axis + 0.5 + gU / 2, f1: axis + 1 - gW / 2 }, [axis + 1 - gW / 2, axis + 1 + gW / 2]);
    return [...prep(a, [{ key, site, rim, from, to, r0, r1: r0 }]), phase(1.3, (at) => ballWith(a, skip, (scene, L, taken) => {
      taken.add(site);
      const cell = addPurse(scene, L, site, { r: r0, axisFrac: mod(axis, 1), gU, gW, progress: () => at.u });
      scene.addLines((sc) => wordLines(sc, cell.rim, n, edgesOf(rim, to, a.colorOf), { size, hot: () => a.id, arrows: () => 1 - ramp(at.u, 0.7, 0.95) }));
      if (lenU === 0 && a.point && (a.point.kind === 'cone' || a.point.kind === 'cusp')) {
        scene.addConeMarks((sc) => {
          const alpha = smooth(Math.min(1, at.u / 0.25));
          if (!(alpha > 0.01)) return null;
          return { id: a.point.id, kind: a.point.kind, order: a.point.order, color: a.point.color, p: fracPoint(sc, cell.rim, n, axis + 0.5), alpha, xray: 0.3 };
        });
      }
    }))];
  }

  // all of the rim is zipped to itself crosswise: the crosscap of the Zippers tab
  if (lenU + lenW === 0) return [phase(1.5, (at) => ballWith(a, skip, (scene, L, taken) => {
    taken.add(site);
    addCrosscapFeature(scene, L, site, { progress: () => at.u, color: () => a.colorOf(a.id), axis: TAU * from[A.p].f0, rh: r0, sense: A.s });
  }))];

  // rim is left over: two flaps and a half twist
  const hw = 4, jz = Math.round(midZ * n), cz = jz / n, wz = (2 * hw) / n, rS = Math.max(r0, 0.3 * R);
  const to = place({ f0: cz - wz / 2, f1: cz + wz / 2 }, [cz + wz / 2, cz + 0.5 - wz / 2], { f0: cz + 0.5 - wz / 2, f1: cz + 0.5 + wz / 2 }, [cz + 0.5 + wz / 2, cz + 1 - wz / 2]);
  const color = a.colorOf(a.id);
  return [...prep(a, [{ key, site, rim, from, to, r0, r1: rS }]), phase(1.7, (at) => ballWith(a, skip, (scene, L, taken) => {
    taken.add(site);
    const st = L.sites[site], cell = addCell(scene, { site: st.site, boundary: st.boundary, Rs: L.Rs, hole: roundHole(rS) });
    const flaps = addStrap(scene, cell, st.site, { r: rS, n, jz, hw, progress: () => at.u });
    scene.addLines((sc) => wordLines(sc, cell.rim, n, edgesOf(rim, to, a.colorOf, [A.p, B.p]), { size }));
    scene.addLines((sc) => flaps.flatMap((fl, i) => stripEdge(sc, fl, color, (i === 0 ? A.s : B.s), size, 1 - ramp(at.u, 0.75, 0.95))));
  }))];
}

/** The free end of a flap as a zip: its line, and an arrowhead lying in the flap. */
function stripEdge(sc, fl, color, sense, size, arrowAlpha) {
  const pts = [];
  for (let c = 0; c <= fl.cols; c++) pts.push(...sc.point(fl.end(c)));
  const out = [{ points: Float32Array.from(pts), color, width: 3, xray: 0.4 }];
  if (arrowAlpha > 0.01) {
    const c = fl.cols / 2, p = sc.point(fl.end(c)), t = scale(norm(sub(sc.point(fl.end(c + 1)), sc.point(fl.end(c - 1)))), sense);
    const back = sub(p, sc.point(fl.edge(fl.m - 1, c))), bl = len(back);
    if (bl > 1e-5) {
      const side = scale(back, 1 / bl), tip = addScaled(p, t, 0.5 * size), tail = addScaled(p, t, -0.4 * size);
      out.push({ points: Float32Array.from([...addScaled(tail, side, -0.45 * size), ...tip, ...addScaled(tail, side, 0.45 * size)]), color, width: 3.2, alpha: arrowAlpha, xray: 0.4 });
    }
  }
  return out;
}

// ---- two rims of one ball
function twoRims(a, A, B) {
  const slot = slots(1).list[0], [rimA, rimB] = [A, B].map((q) => a.comp.rims[q.r]), keys = rimKeys(a.comp), keyA = keys[A.r], keyB = keys[B.r];
  const sa = a.look.rims.get(keyA), sb = a.look.rims.get(keyB);
  const L0 = ballOf(slot, n, a.look);
  const jA = L0.sites[sa].toward.get(sb), jB = L0.sites[sb].toward.get(sa);
  if (jA === undefined || jB === undefined) return [];
  const gA = rimA.length > 1 ? GAP : 0, gB = rimB.length > 1 ? GAP : 0;
  const delta = gA || gB ? Math.PI * GAP : 0, back = 0.075 * slot.R;
  const cA = jA / n + 0.5, cB = jB / n - 0.5;      // the middle of each rim's left-over stretch
  const rT = (SIZES.rt + SIZES.f) * slot.R;
  const lay = (rim, p, c, g) => {
    const m = rim.length, from = readFrom(m, p);
    return { from, to: placeFrom(p, [{ f0: c + g / 2, f1: c + 1 - g / 2 }, ...within(c + 1 - g / 2, c + 1 + g / 2, m - 1)], from[p]) };
  };
  const layA = lay(rimA, A.p, cA, gA), layB = lay(rimB, B.p, cB, gB);
  // where column c of a tube half ends: outside the window it is zipped, inside it stops short (the eyelet)
  const endOf = (g) => (c) => {
    const fc = c / n;
    if (g > 0 && Math.abs(fc - 0.5) < g / 2 - 1e-9) { const u = (fc - (0.5 - g / 2)) / g; return { psi: Math.PI - delta + 2 * delta * u, back: back * Math.sin(Math.PI * u) }; }
    const v = mod(fc - (0.5 + g / 2), 1) / (1 - g);
    return { psi: Math.PI + delta + v * (TAU - 2 * delta), back: 0 };
  };
  // the word of a rim in the columns of its tube half: z first, then the rest in the window
  const columns = (rim, p, g, reversed) => {
    const m = rim.length, rest = []; for (let k = 1; k < m; k++) rest.push(rim[(p + k) % m]);
    const edges = [{ id: rim[p].id, s: reversed ? -rim[p].s : rim[p].s, f0: 0.5 + g / 2, f1: 1.5 - g / 2, color: a.colorOf(rim[p].id) }];
    const slotsIn = within(1.5 - g / 2, 1.5 + g / 2, m - 1);
    rest.forEach((e, k) => {
      const w = reversed ? slotsIn[m - 2 - k] : slotsIn[k];
      edges.push({ id: e.id, s: reversed ? -e.s : e.s, f0: w.f0, f1: w.f1, color: e.s ? a.colorOf(e.id) : THEME.ink });
    });
    return edges;
  };
  return [
    ...prep(a, [
      { key: keyA, site: sa, rim: rimA, ...layA, r0: holeRadius(rimA.length) * slot.R, r1: rT },
      { key: keyB, site: sb, rim: rimB, ...layB, r0: holeRadius(rimB.length) * slot.R, r1: rT },
    ]),
    phase(1.9, (at) => ballWith(a, new Set([keyA, keyB]), (scene, L, taken) => {
      taken.add(sa); taken.add(sb);
      const [endA, endB] = addTube(scene, L, sa, sb, { progress: () => at.u, endA: delta ? endOf(gA) : null, endB: delta ? endOf(gB) : null });
      const eA = columns(rimA, A.p, gA, false), eB = columns(rimB, B.p, gB, true), opts = { size: 0.11 * slot.R, arrows: () => 1 - ramp(at.u, 0.8, 0.97), hot: () => a.id };
      scene.addLines((sc) => wordLines(sc, endA, n, eA, opts));
      scene.addLines((sc) => wordLines(sc, endB, n, eB, opts));
    })),
  ];
}
