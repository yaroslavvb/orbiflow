// disc-rim.test.js — by the rim of Poincaré's disc, where the list of a print's copies ends, the strands' painter has the light of what is missing there (src/chain-gl-rim.js), and the folding painter, which has
// the pattern itself, the same in its last pixels, and comes to that one's picture as a zoom comes to where they change places. So the disc has one outline whichever of the two draws it. Of his note of Fri 11 Dec 2026, 22:04: "If I
// zoom out, the outline of the thing just appears and disappears". (The two painters side by side: tools/check/pane/the-disc-and-kleins-chart-change-their-painter-at-a-zoom-of.mjs)

import test from 'node:test';
import assert from 'node:assert/strict';
import { shader } from './_glsl-card.js';
import { GROUND_FS } from '../src/chain-gl-shaders.js';
import { DOMAIN_H_FS } from '../src/domain-gl-shaders.js';
import { FADE_FROM, FADE_TO } from '../src/chain-gl-insts.js';
import { listedOf, meanInAtlas, meanOfPrint, tellRim } from '../src/chain-gl-rim.js';
import { rimRgb } from '../src/chain-gl-geom.js';
import { linChanToSrgb, parseHexRgb, rgbToLin } from '../src/gl-math.js';
import { conesByFeature } from '../src/paint-2d.js';
import { figuresFor, framesOf, sizesFor } from '../src/commas.js';
import { I3, ORIGIN, apply, dist, fromOrigin, inv, mul, unitPt } from '../src/hyp.js';
import { featuresOf, makeModel } from '../src/model.js';
import { rims, scene } from '../src/pattern.js';
import { printOf } from '../src/prints.js';
import { rimsMapToCollar } from '../src/page-scene.js';
import { mirrorCorners, sceneByFeature } from '../src/scene-by-feature.js';
import { parseSignature } from '../src/signature.js';

const EDGE = parseHexRgb('#111817'), RIB = 0.075, SURFACES = ['222222', '3333', 'o33', '334', '3*23', '*22222'];
const dice = (seed) => () => (seed = (seed * 48271) % 2147483647) / 2147483647, total = (v) => v[0] + v[1] + v[2];
const at = (r, a) => [Math.sinh(r) * Math.cos(a), Math.sinh(r) * Math.sin(a), Math.cosh(r)];
/** Places by lot, as many to a unit of the plane everywhere, no farther than R from the middle. */
const places = (n, R, rnd) => Array.from({ length: n }, () => at(Math.acosh(1 + rnd() * (Math.cosh(R) - 1)), 2 * Math.PI * rnd()));

/** A print of a surface as a painter is handed it (`frame`), its copies out to R by feature, and what is told of it. */
function printed(sig, kind = 'chain') {
  const model = makeModel(parseSignature(sig)), feats = featuresOf(model), corners = mirrorCorners(model), featAt = new Map(feats.map((x) => [x.key, x])), n = feats.length + corners.length, starts = Object.fromEntries(feats.map((f) => [f.key, 0])), frames = framesOf(model, feats.map(() => 0));
  const colors = [...feats.map((x) => x.color), ...corners.map((_, k) => feats[k % feats.length].color)], frame = { model, colors, ribbon: RIB, edgeRgb: EDGE, collar: [], commas: null };
  if (kind === 'chain') frame.collar = rimsMapToCollar(rims(model, starts), feats);
  else if (kind === 'pebbles') { const got = printOf(model, starts, kind); frame.collar = [...feats.map((x) => got[x.key] || null), ...corners.map((_, k) => got['k' + k] || null)]; }
  else { const size = sizesFor(model, kind); frame.commas = { ...figuresFor(model, size, kind), size, frames: [...frames, ...corners.map(() => I3)] }; }
  const shapes = shapesOf(frame), copies = (R) => {
    const sc = sceneByFeature(scene(model, R, { cache: false, skipSegs: true }), model, feats, featAt, frames), byF = conesByFeature(sc, n).map((l) => (l || []).slice());
    for (const r of kind === 'chain' || kind === 'pebbles' ? sc.rims : []) if (r.f < n) byF[r.f].push(r);
    return byF.map((l, f) => (shapes[f] ? l.map((c) => ({ T: c.T, mid: apply(shapes[f].frameOf(c), shapes[f].o) })) : []));
  };
  return { frame, copies, seenAt: (byF, x) => uppermost(shapes, colors, byF, x), told: meanOfPrint(frame) };
}
/** How far the place x lies from the stretch from a to b, near enough for a band's width. */
function offPiece(x, a, b) {
  const l = dist(a, b), da = dist(x, a), db = dist(x, b), s = 0.5 * (l + da + db), h = l > 1e-9 ? (2 * Math.sqrt(Math.max(0, s * (s - l) * (s - da) * (s - db)))) / l : da;
  return da * da - h * h <= l * l && db * db - h * h <= l * l ? h : Math.min(da, db);
}
/** Is x inside the outline? (By Klein's chart, in which its sides are straight.) */
function inside(poly, x) {
  const X = x[0] / x[2], Y = x[1] / x[2]; let on = false;
  for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i || poly.length) - 1], ay = p[1] / p[2], by = q[1] / q[2], ax = p[0] / p[2]; if ((ay > Y) !== (by > Y) && X < ((q[0] / q[2] - ax) * (Y - ay)) / (by - ay) + ax) on = !on; }
  return on;
}
/** The outlines of a feature's copies: whose inside is covered, or the band's own line; each copy's frame, and the middle of the copy. */
function shapesOf({ collar, commas }) {
  return (commas ? commas.under : collar).map((got, f) => {
    if (!got) return null;
    const bands = !commas && !got.strands, polys = commas ? got : bands ? [got] : got.filter((s) => s.look === 'fill'), o = commas ? ORIGIN : unitPt(polys.flat().reduce((sum, q) => sum.map((v, k) => v + q[k]), [0, 0, 0]));
    return { bands, polys, o, core: commas && commas.polys[f], frameOf: ({ T }) => (commas ? mul(T, commas.frames[f]) : T), reach: Math.max(...polys.flat().map((q) => dist(o, q))) };
  });
}
/** What lies uppermost at x of these copies, the first feature's over the next one's: [r, g, b, 1] as light, or nothing. A band has a border of 0.55 of its width, as thin ones have it. */
function uppermost(shapes, colors, byF, x) {
  for (const [f, shape] of shapes.entries()) {
    if (!shape) continue;
    const { bands, polys, core, frameOf, reach } = shape, ink = parseHexRgb(colors[f]), rib = polys[0].rib || RIB;
    let off = Infinity;
    for (const c of byF[f]) {
      if (dist(c.mid, x) > reach + 0.2) continue;
      const y = apply(inv(frameOf(c)), x);
      if (!bands) { if (polys.some((p) => inside(p, y))) return [...rgbToLin(core && !core.some((p) => inside(p, y)) ? rimRgb(ink, EDGE) : ink), 1]; continue; }
      for (const p of polys) for (let k = p.open ? 1 : 0; k < p.length; k++) off = Math.min(off, offPiece(y, p[(k || p.length) - 1], p[k]));
    }
    if (off <= 1.55 * rib) return [...rgbToLin(off <= rib ? ink : rimRgb(ink, EDGE)), 1];
  }
  return [0, 0, 0, 0];
}
const meanOf = (list) => list.reduce((sum, v) => sum.map((s, c) => s + v[c] / list.length), [0, 0, 0, 0]);

test('what a print comes to is told by the group, and is what it has, place by place: bands, stones and figures', () => {
  for (const kind of ['chain', 'pebbles', 'drops', 'pinwheels']) for (const sig of kind === 'chain' ? [...SURFACES, 'oo', '×××', '22222', '22*22'] : SURFACES.slice(0, kind === 'pinwheels' ? 2 : 6)) {
    const { copies, seenAt, told } = printed(sig, kind), rnd = dice(11), byF = copies(6.6), is = meanOf(places(1600, 5, rnd).map((x) => seenAt(byF, x)));
    const light = total(told.all) / total(is), cover = told.all[3] / is[3], said = `${sig} ${kind}: ${(100 * total(told.all) / 3).toFixed(1)} % of light told and ${(100 * total(is) / 3).toFixed(1)} there, ${(100 * told.all[3]).toFixed(0)} % of the ground hidden and ${(100 * is[3]).toFixed(0)}`;
    // (a piece of the plane has as much at its edge as inside, so it has to be a large one: a hundred copies of the surface's own piece and more)
    assert.ok(Math.abs(light - 1) < 0.25 && Math.abs(cover - 1) < 0.2, said);
  }
});

const W = 1000, R = 470, END = 5.8, ALL = { uChart: 0, uSize: [W, W], uCenter: [W / 2, W / 2], uRpx: R, uDpr: 1, uInvPxScale: [1, 1], uOpaqueRim: 0 };
/** What the ground's program is told of a print whose list ends at END, over a ground of this colour, and the light it has at rho from the middle. */
function groundOf(sh, frame, ground = [0, 0, 0], light = true, sceneR = END) {
  const u = Object.fromEntries(['uPast', 'uRound', 'uFadeZ', 'uByCopy'].map((k) => [k, k])), set = { ...ALL, uGround: light ? rgbToLin(ground) : ground }, put = (k, ...v) => { set[k] = v; };
  tellRim({ uniform4f: put, uniform3f: put, uniform2f: put, uniform1i: (k, v) => { set[k] = v; } }, u, { gRgb: ground, isDisc: true, sceneR, pxUnit: 0, sharpLinear: light, ...frame });
  sh.set(set);
  return { told: set, at: (rho) => sh.call('groundAt', [W / 2 + R * Math.tanh(rho / 2), W / 2]) };
}

test('where the list of the copies ends the ground has what is missing of the print, and far inside nothing', () => {
  const sh = shader(GROUND_FS), out = (z) => { const from = Math.cosh(END - FADE_FROM), u = Math.min(1, Math.max(0, (z - from) / (Math.cosh(END - FADE_TO) - from))); return 1 - u * u * (3 - 2 * u); };
  for (const kind of ['chain', 'pebbles', 'drops']) for (const sig of kind === 'drops' ? ['222222'] : ['222222', '3333', '334']) {
    const { frame, copies, seenAt, told } = printed(sig, kind), rnd = dice(5), near = copies(4.6), ground = groundOf(sh, frame), whole = total(told.all) / 3;
    assert.equal(total(ground.at(END - told.way - 1.2)), 0, `${sig} ${kind}: the ground is bare where all copies are there`);
    assert.ok(Math.abs(total(ground.at(END + 1)) / 3 / whole - 1) < 0.02, `${sig} ${kind}: past the list's end it has all of the print's light`);
    // (places by lot, and for each the picture's middle by lot, so far off that the place lies `back` short of the list's end: of the copies about it those that the list has, as faint as that painter has them, and the
    //  ground beside them. A copy's bands go out as a whole, by its own middle; a fill by the pixel's place. One picture alone may be off by a third, for a surface has its copies in shells)
    const xs = places(700, 2.6, rnd), is = total(meanOf(xs.map((x) => seenAt(near, x))));
    for (const back of [0, 0.4, 0.8, 1.2]) {
      const rho = END - back, there = total(meanOf(xs.map((x) => {
        const middle = apply(fromOrigin(x), at(rho, 2 * Math.PI * rnd())), seen = ({ mid }) => (kind === 'chain' ? out(Math.cosh(dist(mid, middle))) > 0.5 : dist(mid, middle) <= END);
        const got = seenAt(near.map((l) => l.filter((c) => dist(c.mid, x) < 3 && seen(c))), x);
        return kind === 'chain' ? got : got.map((v) => v * out(Math.cosh(rho)));
      }))) / is, has = total(ground.at(rho)) / 3 / whole, said = `${sig} ${kind}: ${back} short of the end the print has ${(100 * there).toFixed(0)} % of its light, and the ground ${(100 * has).toFixed(0)}`;
      assert.ok(Math.abs(there + has - 1) < 0.2, said);
      if (back === 0) assert.ok(there < 0.6, `${said}: and the print alone is dark there`);
    }
  }
});

test('beside the bands, which go out copy by copy, that light comes up toward the rim by and by, with no edge where it begins', () => {
  // (stones and figures go out pixel by pixel, and it comes up as they go)
  const sh = shader(GROUND_FS);
  for (const sig of ['222222', '3333', '*22222']) {
    const ground = groundOf(sh, printed(sig).frame), seen = (px) => total(ground.at(2 * Math.atanh(1 - px / R)).map(linChanToSrgb)) / 3;
    let was = seen(40), most = 0, where = 0; assert.equal(was, 0, `${sig}: none 40 px from the rim`);
    for (let px = 39.75; px > 0.5; px -= 0.25) { const is = seen(px); assert.ok(is >= was - 1e-3, `${sig}: from ${was} to ${is} at ${px} px`); if (is - was > most) { most = is - was; where = px; } was = is; }
    assert.ok(was > 0.2 && 4 * most < 0.125, `${sig}: ${(4 * 255 * most).toFixed(0)} of 255 in a pixel, ${where} px from the rim, where it has ${(255 * was).toFixed(0)}`);
  }
});

test('a picture at rest, which keeps the values of the screen, and one in motion, which keeps light, have one rim, on a dark ground and on a light one', () => {
  const sh = shader(GROUND_FS);
  for (const [kind, hex] of [['chain', '#f3faf8'], ['pebbles', '#f3faf8'], ['chain', '#101214']]) {
    const { frame } = printed('222222', kind), ground = parseHexRgb(hex), rhos = [2, 5, 5.4, 5.7, 6.5], moving = groundOf(sh, frame, ground, true), light = rhos.map(moving.at), rest = groundOf(sh, frame, ground, false);
    rhos.forEach((rho, i) => { const v = rgbToLin(rest.at(rho)); light[i].forEach((x, c) => assert.ok(Math.abs(x - v[c]) < 0.004, `${kind} on ${hex}, ${rho}: ${light[i]} and ${v}`)); });
    assert.ok(hex === '#101214' ? total(light[4]) > total(light[0]) : total(light[4]) < total(light[0]), 'lighter than a dark ground, darker than a light one');
  }
});

test('the folding painter has the same in its atlas\'s own light, and an atlas of stored values the same colour', () => {
  const { told } = printed('3333'), lin = meanInAtlas(told, true), kept = meanInAtlas(told, false);
  assert.deepEqual(lin, told.all);
  assert.equal(kept[3], lin[3]);
  for (let c = 0; c < 3; c++) assert.ok(Math.abs(kept[c] / kept[3] - linChanToSrgb(lin[c] / lin[3])) < 1e-9);
  assert.deepEqual(meanInAtlas(null, true), [0, 0, 0, 0]);
});

// (Two mends of one fault met here on Sun 27 Dec 2026: the ground's light, and a folded picture that goes out by the rim before the other painter takes it over, into the bare ground that this one no longer had there.)
test('as the widths go over to the other painter\'s, so does the folded picture by the rim, by the law of that one\'s ground: as much of the print as its list has at a place, and the print\'s own light for the rest and in the last three pixels', () => {
  const ground = shader(GROUND_FS), fold = shader(DOMAIN_H_FS), LATE = 5, seen = { going: 0, whole: 0, last: 0 }, soft = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (const [sig, kind] of [['222222', 'chain'], ['3333', 'chain'], ['o33', 'chain'], ['222222', 'pebbles'], ['222222', 'drops']]) {
    const { frame, told } = printed(sig, kind), lit = groundOf(ground, frame, [0, 0, 0], true, LATE), round = told.round, c = round.indexOf(Math.max(...round.slice(0, 3))), fade = [Math.cosh(LATE - FADE_FROM), Math.cosh(LATE - FADE_TO)];
    // (a cell of one ink all over, so that each of its places has it: what is left of it is told by the pixel)
    const ink = [0.9, 0.05, 0.4, 1], law = { ...ALL, uPicToDom: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], uDeepAxis: [0, 1, 0, 0], uWallCount: 0, uMaxFoldSteps: 0, uInradiusCosh: 1, uBakeSize: 2048, uBakeZoom: 1, uBakeLinear: 1, uDstLinear: 1, uDark: 1, uBakeTex: () => ink, uFadeZ: fade, uPrintMean: meanInAtlas(told, true), uPast: listedOf(told, LATE) };
    for (const gone of [0, 0.5, 1]) for (let rho = LATE - 2.6; rho < LATE + 1.5; rho += 0.07) {
      fold.set({ ...law, uBandLaw: [gone, 1, 1, R] });
      const listed = (1 - lit.at(rho)[c] / round[c]) * soft(1.5, 3, R / (1 + Math.cosh(rho))), got = fold.run({ gl_FragCoord: [W / 2 + R * Math.tanh(rho / 2), W / 2, 0, 1] }).o, part = 1 - gone * (1 - listed); if (listed > 0.02 && listed < 0.98) seen.going++; if (listed > 0.999) seen.whole++; if (listed < 1e-3) seen.last++;
      for (let k = 0; k < 3; k++) assert.ok(Math.abs(got[k] - (ink[k] * part + told.all[k] * (1 - part))) < 0.004, `${sig} ${kind}, ${gone} of the way, ${(LATE - rho).toFixed(2)} short of the list's end, which has ${(100 * listed).toFixed(0)} % of it there: ${got[k].toFixed(3)} of the light, for ${(ink[k] * part + told.all[k] * (1 - part)).toFixed(3)}`);
    }
  }
  assert.ok(Math.min(...Object.values(seen)) > 60, JSON.stringify(seen));
  // (bands along a surface's cuts are listed out to the rim, and nothing goes; and a print whose light nobody tells goes by the pixel's own place alone, to the bare ground: test/folded-mirrors.test.js)
  assert.deepEqual([listedOf(printed('oo').told, LATE), listedOf(printed('of').told, LATE), listedOf(null, LATE)], [[0, 0, 0, 0], [1, 0, Math.cosh(LATE), 0], [1, 0, Math.cosh(LATE), 0]]);
});

test('it is the ground of Poincaré\'s disc alone, where the list ends in sight, of the prints it can tell and of no surface that has an open end or a cusp there', () => {
  const sh = shader(GROUND_FS), told = (sig, kind = 'chain', more = {}) => groundOf(sh, { ...printed(sig, kind).frame, ...more }).told.uPast;
  assert.ok(told('3333')[2] > 100 && told('o33')[2] > 100 && told('3333', 'pebbles')[2] > 100 && told('3333', 'drops')[2] > 100);
  // (a surface of handles alone has nothing but bands along its cuts, which are listed out to the rim)
  for (const [what, got] of [['Klein\'s disc and the half-plane', told('3333', 'chain', { isDisc: false })], ['a cell\'s own picture', told('3333', 'chain', { sceneR: 0 })], ['a picture that the Surface wears', told('3333', 'chain', { pxUnit: 0.004 })], ['two handles', told('oo')], ['a funnel', told('of')],
    ['three of them', told('fff')], ['a cusp', told('23∞')], ['a corner at infinity', told('*23∞')], ['a weave', told('3333', 'chain', { weave: [[]] })], ['no print', told('3333', 'chain', { collar: [] })], ['tiles', told('3333', 'chain', { collar: Object.assign([], { byTile: true }) })]]) assert.deepEqual(got, [0, 0, 0, 0], what);
});
