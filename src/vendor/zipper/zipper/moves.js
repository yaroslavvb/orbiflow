// moves.js — the motion of one zip in the Zip it up tab, as a short row of phases (phasesOf), after which the tidy state
// that follows is drawn. Each phase builds a scene of its own: everything that does
// not take part is drawn as it stands (view.js), the piece being zipped is drawn here, in motion.
//
//   the polygon zipped to itself     Figure 8.1 first: it inflates into a ball with one hole
//   gathered                         the pair spreads over the whole of its rim, and what is left over is drawn off into loops,
//                                    small round holes of their own that touch the pair's (lie.js)
//   one rim, arrows opposite         the pair's hole closes like a purse (8.4, 8.6)
//   one rim, arrows the same way     it closes crosswise (8.4, 8.7): its rim loops over itself, lies twice round an oval, and that
//                                    shuts into the seam of the crosscap (../geo/crosscap.js), while the ball turns to show it
//   two rims                         the two holes grow tubes that meet (8.3, 8.9)
//   over                             the loops go over the sheet to where the next picture has them, and the ball turns, if it has
//                                    not done so, to stand as it does there, so that the next picture takes over without a leap

import { Scene, addCell, roundHole } from '../geo/scene.js';
import { addTube, addFoot } from '../geo/features.js';
import { addCrosscap, capAt, crossingOf, rimOf } from '../geo/crosscap.js';
import { handleChart, crosscapChart, holeOn, holeAt, beside } from '../geo/charts.js';
import { siteBeside, sphereSite } from '../geo/sites.js';
import { TAU, add, sub, cross, dot, len, lerp, norm, slerp, rotate, smooth, ramp } from '../geo/vec.js';
import { buildScene, drawBallStatic, fillEmpty, rimKeys, holeRadius, slots, ballOf, ballLook, inkOf, zippedLine, SAMPLES } from './view.js';
import { addPurse, addInflate, addLoop } from './parts.js';
import { wordLines, laid, fracPoint, BOLD_W } from './draw.js';
import { rimsOf, rimWithLoops, arcOver, beginsAt, keyOf, seamAxis, toward, LOOP, APART } from './lie.js';
import { PAGE_MIRROR, CROSS_LINE } from '../../../unfold-look.js';

const n = SAMPLES;
/** How long the phases take, s, and the two rests: on the pair just zipped, and on the picture that has landed. */
const BLOW_UP = 1.9, SHUT = { cap: 1.2, crosscap: 3.6, handle: 1.9 }, REST = 0.2, LANDED = 0.35;
/** A crosscap's rim folds over itself for this part of its phase (crosscap.js), and in the rest of it the oval that it then lies round is drawn into the seam. */
const FOLD = 0.78, momentOf = (u) => ({ folded: smooth(u / FOLD), drawn: smooth((u - FOLD) / (1 - FOLD)) });
/** What goes round a rim, or over the ball, has this pace at the most, in ball radii a second, and takes so long at the least and at the most. */
const PACE = 1.6, GATHER = [0.5, 1.2], WAY = [1, 2.2];
/** Where nothing goes anywhere, the last phase is as long as the line takes to pale. */
const PALE = 0.4;
/** The line where a sheet passes through itself, as Unfold draws it. */
const CROSSING = Object.freeze({ color: PAGE_MIRROR, width: CROSS_LINE.width, xray: CROSS_LINE.xray });
/** How long a way of that length takes, eased at both ends. */
const timeFor = (long, [least, most]) => Math.min(most, Math.max(least, (1.5 * long) / PACE));

/**
 * The motion of a step (one of stepsOf's, zipview.js), as a row of phases: [{ scene, seconds, step(u) }]. A phase
 * draws any of its moments (u: 0 .. 1) whatever was drawn before it: its scene is a function of u alone. One with no
 * scene is a rest on the picture before it; the one that goes over to the next picture is marked `over`. ride(from, to, u): of
 * a phase that takes the cone points along in a way of its own, where the one is that stood at `from` and is to stand at `to` in
 * the next picture. point: the cone point or cusp that the zip makes, if it makes one. crown: what stands on a hole beside its
 * rim (view.js, drawBallStatic).
 */
export function phasesOf(s, colorOf, point = null, crown = null) {
  try {
    const comp = s.before.comps[0], [slot] = slots(1).list, a = { s, comp, slot, look: ballLook(s.looks0[0], comp), rims: rimsOf(s), colorOf, ink: inkOf(colorOf), point, crown, size: 0.11 * slot.R };
    return [...(s.looks0[0].kind === 'poly' ? [blowUp(a)] : []), ...gather(a), SHUTS[s.info.kind](a), rest(REST), over(a), rest(LANDED)];
  } catch (err) {
    if (typeof console !== 'undefined') console.warn('phasesOf: no motion for this zip', err);
    // (the two arrows stand out for a moment, then the picture changes)
    return [phase(0.7, () => buildScene(s.before, s.looks0, { colorOf, hot: () => s.id, crown }).scene)];
  }
}
/** A phase that lasts `seconds`: build(at) makes its scene, which reads at every draw how far it has come, at.u. */
function phase(seconds, build) { const at = { u: 0 }; return { scene: build(at), seconds, step(u) { at.u = u; } }; }
const rest = (seconds) => ({ scene: null, seconds, step() {} });

/** The picture of the ball before the zip: the rims that the zip touches are drawn by `draw(scene, L)`, and the rest of it as it stands. */
function ballWith(a, draw) {
  const scene = new Scene(), sites = a.rims.map((g) => g.site), skipKeys = new Set(rimKeys(a.comp).filter((k) => sites.includes(a.look.rims.get(k))));
  const { L, taken } = drawBallStatic(scene, a.comp, a.look, a.slot, n, { colorOf: a.colorOf, skipKeys, crown: a.crown });
  fillEmpty(scene, L, new Set([...taken, ...sites]));
  scene.still();
  draw(scene, L);
  return scene;
}

// ---- Figure 8.1
const blowUp = (a) => phase(BLOW_UP, (at) => {
  const scene = new Scene(), { slot } = a, st = ballOf(slot, n, a.look).sites[0].site, rim = a.comp.rims[0];
  const part = addInflate(scene, { center: slot.center, R: slot.R, m: rim.length, n0: st.n, e1: st.e1, e2: st.e2, rh: holeRadius(rim.length) * slot.R, progress: () => at.u });
  scene.addLines((sc) => wordLines(sc, part.ring, part.n, laid(rim, 0, 1, a.ink), { size: a.size, hot: () => a.s.id }));
  return scene;
});

// ---- the rims are gathered for the zip: they turn and take their size, and the loops come out of them
/** An angle, less whole turns: the short way round. */
const nearest = (x) => x - TAU * Math.round(x / TAU);
/** The pair's edges on the round rim of g, from the direction `dir` on, over all of it but what the loops still have there: the part `kept` of what they had. */
function spread(g, dir, kept, ink) {
  const [h0, h1] = [0, Math.PI].map((off) => kept * (g.loops.find((l) => l.off === off)?.half ?? 0)), [first, second] = g.pair;
  const on = (e, from, to) => laid([e], from / TAU, to / TAU, ink);
  return second ? [...on(first, dir + h0, dir + Math.PI - h1), ...on(second, dir + Math.PI + h1, dir + TAU - h0)] : on(first, dir + h0, dir + TAU - h0);
}
/**
 * A loop that comes out of the round hole of radius r about `site`, its middle `out` from there in the direction a: its rim goes through the two ends of the
 * stretch, `half` to either side of a, that it still has of that hole's. from: where on its own rim that stretch begins, as a share of a turn; it ends as far before the turn is full
 */
function comingOut(site, r, a, half, out) {
  const own = siteBeside(site, out, a), end = [0, 0, 0];
  site.toWorld(r * Math.cos(a - half), r * Math.sin(a - half), 0, end, 0);
  const v = sub(end, own.origin);
  return { ...holeAt(own, 2 * own.R * Math.asin(len(v) / (2 * own.R))), from: Math.atan2(dot(v, own.e2), dot(v, own.e1)) / TAU };
}
function gather(a) {
  const turns = a.rims.map((g) => nearest(g.a1 - g.a0)), halfOf = (g) => Math.max(0, ...g.loops.map((l) => l.half));
  if (a.rims.every((g, i) => !g.loops.length && Math.abs(turns[i]) < 1e-3 && Math.abs(g.r1 - g.r0) < 1e-4)) return [];
  const long = Math.max(...a.rims.map((g, i) => ((g.r0 + g.r1) / 2) * (Math.abs(turns[i]) + halfOf(g))));      // (of an end of the pair, round the rim)
  return [phase(timeFor(long, GATHER), (at) => ballWith(a, (scene, L) => {
    const go = () => smooth(at.u);
    a.rims.forEach((g, i) => {
      const { site, boundary } = L.sites[g.site], r = () => (g.r0 + (g.r1 - g.r0) * go()) * L.R, dir = () => g.a0 + turns[i] * go(), kept = () => 1 - go();
      const cell = addCell(scene, { site, boundary, Rs: L.Rs, hole: roundHole(r) });
      scene.addLines((sc) => wordLines(sc, cell.rim, n, spread(g, dir(), kept(), a.ink), { size: a.size, hot: () => a.s.id }));
      for (const l of g.loops) addLoop(scene, () => comingOut(site, r(), dir() + l.off, kept() * l.half, go() * APART * L.R), (hole) => laid(l.edges, hole.from, 1 - hole.from, a.ink), { size: a.size });
    });
  }))];
}

// ---- the pair's hole, or holes, shut
/** The pair's edges on a ring of n samples as they are zipped: their arrowheads go as the two edges meet. */
const pairOn = (a, at, scene, ring, edges) => scene.addLines((sc) => wordLines(sc, ring, n, edges, { size: a.size, hot: () => a.s.id, arrows: () => 1 - ramp(at.u, 0.7, 0.95) }));
/** A loop beside the pair, where hole() has it. */
const riding = (a, scene, loop, hole) => addLoop(scene, hole, () => laid(loop.edges, 0, 1, a.ink), { size: a.size });

const SHUTS = {
  cap: (a) => phase(SHUT.cap, (at) => ballWith(a, (scene, L) => {
    const [g] = a.rims, { site } = L.sites[g.site], rim = addPurse(scene, L, g.site, { r: g.r1 * L.R, axis: g.a1, progress: () => at.u });
    pairOn(a, at, scene, rim, spread(g, g.a1, 0, a.ink));
    for (const l of g.loops) { const hole = holeAt(siteBeside(site, APART * L.R, g.a1 + l.off), LOOP * L.R); riding(a, scene, l, () => hole); }
    // (a cone point is where the pair's two edges meet: across from the loop)
    if (a.point && (a.point.kind === 'cone' || a.point.kind === 'cusp')) scene.addConeMarks((sc) => {
      const alpha = smooth(at.u / 0.25);
      return alpha > 0.01 ? { id: a.point.id, kind: a.point.kind, order: a.point.order, color: a.point.color, p: fracPoint(sc, rim, n, g.a1 / TAU + 0.5), alpha, xray: 0.3 } : null;
    });
  })),
  crosscap,
  handle: (a) => phase(SHUT.handle, (at) => ballWith(a, (scene, L) => {
    const [A, B] = a.rims, ends = addTube(scene, L, A.site, B.site, { progress: () => at.u });
    // (each edge goes once round the end of its half, from the side away from the other hole; the second half's columns run the other way round)
    [A, B].forEach((g, i) => pairOn(a, at, scene, ends[i], laid([{ ...g.pair[0], s: i ? -g.pair[0].s : g.pair[0].s }], 0.5, 1.5, a.ink)));
    for (const [g, other] of [[A, B], [B, A]]) for (const l of g.loops) {
      const chart = handleChart(L, g.site, other.site);
      riding(a, scene, l, () => holeOn(chart, beside(chart, chart.end(smooth(at.u)), Math.PI, LOOP * L.R), Math.PI, LOOP * L.R));
    }
  })),
};

/**
 * A crosscap in the making. Its hole is in front, and the oval that the rim comes to lie round stands on the ball: from the front one would see it end on. So the
 * ball turns meanwhile to where the next picture has it (lie.js: arrived), and one looks from the side into the crosscap.
 */
function crosscap(a) {
  const [g] = a.rims, { axis, angle } = turnTo(a), turned = (v, { folded }) => rotate(v, axis, folded * angle);
  const making = phase(SHUT.crosscap, (at) => ballWith(a, (scene, L) => {
    const { site } = L.sites[g.site], how = { axis: seamAxis(g), rh: g.r1 * L.R }, foot = addFoot(scene, L, g.site, capAt(site, how));
    turnsAsOne(scene, a.slot.center, axis, () => momentOf(at.u).folded * angle);
    let now = null;                                          // (the crosscap as it stands: its site has turned with the ball)
    scene.onUpdate(() => { const moment = momentOf(at.u), cap = capAt(sphereSite(site.c, site.R, turned(site.n, moment), turned(site.e1, moment)), how); now = { cap, moment, rim: rimOf(cap, moment) }; });
    addCrosscap(scene, { n, rim: foot.rim, now: () => now });
    // (the arrowheads stay until the two edges have come to run the same way round, side by side)
    const on = (i) => i;
    scene.addLines(() => wordLines(now.rim, on, now.rim.n, spread(g, g.a1, 0, a.ink), { size: a.size, hot: () => a.s.id, turning: true, arrows: () => 1 - ramp(now.moment.drawn, 0, 0.5) }));
    // Where the sheet passes through itself: the red line of Unfold (his note of Mon 14 Dec 2026, 10:14)
    scene.addLines(() => { const points = crossingOf(now.cap, now.moment); return points && { points, ...CROSSING, alpha: 1, cross: true }; });
    // (the pair's two corners, which are one point of the surface)
    scene.addMarkers(() => {
      const alpha = ramp(at.u, 0, 0.15) * (1 - ramp(at.u, 0.9, 1));
      return alpha > 0.01 ? [0, 0.5].map((f) => ({ p: fracPoint(now.rim, on, now.rim.n, g.a1 / TAU + f), color: a.colorOf(a.s.id), size: 7, shape: 'dot', alpha })) : null;
    });
    for (const l of g.loops) riding(a, scene, l, () => { const chart = crosscapChart(now.cap, now.moment); return holeOn(chart, beside(chart, chart.seam, 0, LOOP * L.R), 0, LOOP * L.R); });
  }));
  // (a cone point goes round with the ball, and over it to its next place if that is another)
  return { ...making, ride: (from, to, u) => { const moment = momentOf(u); return turned(slerp(from, rotate(to, axis, -angle), moment.folded), moment); } };
}

// ---- what is left over goes to where the next picture has it
/** The way of a loop of the rim g over the next picture's ball L: { long, at(w): the hole after the part w of it }. */
function wayOf(a, L, g, loop) {
  const { kind } = a.s.info, to = a.s.looksAfter[0].rims.get(keyOf(loop)), r0 = LOOP * L.R, r1 = holeRadius(loop.edges.length) * L.R;
  if (kind === 'cap') {
    // (it grows once it is out: small, it passes between the cone points that stand round the site)
    const arc = arcOver(L, g, loop, to);
    return { long: arc.angle, at: (w) => holeAt(arc.at(w), r0 + (r1 - r0) * smooth((w - 0.45) / 0.55)) };
  }
  // down the handle, and round it to the side of the site it goes to, or down the crosscap's cleft; then out from the foot, where it grows
  const handle = kind === 'handle', chart = handle ? handleChart(L, g.site, a.rims.find((x) => x !== g).site) : crosscapChart(capAt(L.sites[g.site].site, { axis: seamAxis(g) }));
  const psi = handle ? Math.PI : 0, round = nearest(toward(g.site, to) - chart.turn - psi);
  const q0 = beside(chart, handle ? chart.end(1) : chart.seam, psi, r0), q1 = Math.acos(dot(L.sites[g.site].site.n, L.sites[to].site.n)) * L.R - chart.rim;
  return {
    long: (q1 - q0) / L.R,
    at(w) { const q = q0 + (q1 - q0) * w, r = r0 + (r1 - r0) * smooth(q / q1); return holeOn(chart, q, psi + round * smooth(w), 2 * L.R * Math.sin(r / (2 * L.R))); },
  };
}
/** The turn that takes the ball L0 onto the ball L1: { axis, angle }. */
function turnBetween(L0, L1) {
  const p = L0.sites[0].site, q = L1.sites[0].site, v = add(add(cross(p.n, q.n), cross(p.e1, q.e1)), cross(p.e2, q.e2)), l = len(v);
  // (after half a turn v is nothing: what goes half a turn about an axis has that axis in the middle between where it was and where it is)
  const middles = [add(p.n, q.n), add(p.e1, q.e1), add(p.e2, q.e2)].sort((a, b) => len(b) - len(a));
  return { axis: norm(l > 1e-6 ? v : middles[0]), angle: Math.atan2(l / 2, (dot(p.n, q.n) + dot(p.e1, q.e1) + dot(p.e2, q.e2) - 1) / 2) };
}
/** The turn of the ball from the picture before a zip to the one after it: { axis, angle }. a: { s: the step, slot, look: the ball's before it } */
export const turnTo = (a) => turnBetween(ballOf(a.slot, n, a.look), ballOf(a.slot, n, a.s.looksAfter[0]));
/** All that stands in the scene so far is turned as one about c and `axis`, by angle() now. -> turned(p): a point turned with it */
function turnsAsOne(scene, c, axis, angle) {
  scene.still();
  const count = 3 * scene.count;
  let at = null, M = null;                                   // (where it stands unturned; the turn now, by its columns)
  const turned = (p) => { const x = p[0] - c[0], y = p[1] - c[1], z = p[2] - c[2]; return [0, 1, 2].map((i) => c[i] + M[0][i] * x + M[1][i] * y + M[2][i] * z); };
  scene.onUpdate((P) => {
    at ||= P.slice(0, count);
    M = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((e) => rotate(e, axis, angle()));
    for (let q = 0; q < count; q += 3) {
      const x = at[q] - c[0], y = at[q + 1] - c[1], z = at[q + 2] - c[2];
      for (let i = 0; i < 3; i++) P[q + i] = c[i] + M[0][i] * x + M[1][i] * y + M[2][i] * z;
    }
  });
  return turned;
}
function over(a) {
  const { s, slot } = a, { kind } = s.info, after = s.looksAfter[0], g = rimWithLoops(a.rims), has = kind === 'crosscap';      // (has the ball turned already?)
  const L = ballOf(slot, n, after), turn = has ? { axis: [0, 0, 1], angle: 0 } : turnTo(a), ways = g.loops.map((l) => wayOf(a, L, g, l));
  // (a cone point goes out from the seam's end to its place meanwhile: zipview.js, spikesOf)
  const long = Math.max(turn.angle, ...ways.map((w) => w.long), s.stand ? s.stand.far - g.r1 : 0), goes = long > 1e-6;
  return { ...phase(goes ? timeFor(long, WAY) : PALE, (at) => {
    const scene = new Scene(), go = () => smooth(at.u), was = has ? CROSSING : { color: a.colorOf(s.id), width: BOLD_W, xray: 0.4 };
    /** The line that was just zipped goes from what it was, the pair's, bold and in its colour, or the red one of a crosscap, to what is left of it: `to`. */
    const paling = (to) => { const k = ramp(at.u, 0, goes ? 0.45 : 1), mix = (x, y) => x + (y - x) * k; return { color: lerp(was.color, to.color, k), width: mix(was.width, to.width), alpha: mix(1, to.alpha), xray: mix(was.xray, 0.4) }; };
    const newest = { handle: after.tubes.length - 1, crosscap: after.caps.length - 1 }[kind], seam = (of, i) => (of === kind && i === newest ? paling(zippedLine(of)) : zippedLine(of));
    fillEmpty(scene, L, drawBallStatic(scene, s.after.comps[0], after, slot, n, { colorOf: a.colorOf, skipKeys: new Set(g.loops.map(keyOf)), seam, crown: a.crown }).taken);
    const turned = turnsAsOne(scene, slot.center, turn.axis, () => (go() - 1) * turn.angle);
    g.loops.forEach((l, i) => {
      const now = () => { const hole = ways[i].at(go()); return { ...hole, p: turned(hole.p), rim: hole.rim.map(turned) }; };
      // (a mirror's corners rise while its hole goes to its place. First of all, while its rim is still one plain line, it turns about itself to have them look where the next picture has them)
      const key = keyOf(l), by = nearest(TAU * after.turns.get(key) - beginsAt(s, g, l, after.rims.get(key))) / TAU;
      const crown = a.crown && ((hole) => a.crown(scene, l.edges, {
        put(x, y, z, P, q) { hole().site.toWorld(x, y, z, P, q); const v = turned([P[q], P[q + 1], P[q + 2]]); P[q] = v[0]; P[q + 1] = v[1]; P[q + 2] = v[2]; },
        r: () => hole().r, turn: () => by * smooth(at.u / 0.25), grow: () => smooth((at.u - 0.25) / 0.75),
      }));
      addLoop(scene, now, () => laid(l.edges, 0, 1, a.ink), { size: a.size, hot: () => s.next, heat: () => ramp(at.u, 0.6, 1) }, crown);
    });
    if (kind === 'cap') {                                    // (the next picture has no line where a purse has shut: it goes altogether)
      const { site } = L.sites[g.site], line = Array.from({ length: n + 1 }, (_, i) => siteBeside(site, g.r1 * L.R * ((2 * i) / n - 1), g.a1).origin);
      scene.addLines(() => { const as = paling({ color: a.colorOf(s.id), width: BOLD_W, alpha: 0 }); return as.alpha > 0.01 ? { points: Float32Array.from(line.flatMap(turned)), ...as } : null; });
    }
    return scene;
  }), over: true, ...(has && { ride: (from, to) => to }) };
}
