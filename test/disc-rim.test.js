// disc-rim.test.js — by the rim of Poincaré's disc, where the list of a print's copies ends, the strands' painter has the light of what is missing there (src/chain-gl-rim.js), and the folding painter, which has
// the pattern itself, the same in its last pixels, and comes to that one's picture as a zoom comes to where they change places. So the disc has one outline whichever of the two draws it. Of his note of Fri 11 Dec 2026, 22:04: "If I
// zoom out, the outline of the thing just appears and disappears". (The two painters side by side: tools/check/pane/the-disc-and-kleins-chart-change-their-painter-at-a-zoom-of.mjs)

import test from 'node:test';
import assert from 'node:assert/strict';
import { shader } from './_glsl-card.js';
import { COMMA_FS, GROUND_FS, RIBBON_VS } from '../src/chain-gl-shaders.js';
import { DOMAIN_H_FS } from '../src/domain-gl-shaders.js';
import { cullHypBall, FADE_FROM, FADE_TO } from '../src/chain-gl-insts.js';
import { renderSceneContent } from '../src/chain-gl-layers.js';
import { chartGeom } from '../src/chart.js';
import { UHP_ID } from '../src/chart-ids.js';
import * as rim from '../src/chain-gl-rim.js';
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

const { listedOf, meanInAtlas, meanOfPrint, sumOfPrint, tellRim } = rim;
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
  else if (kind === 'pebbles' || kind === 'rings') { const got = printOf(model, starts, kind); frame.collar = [...feats.map((x) => got[x.key] || null), ...corners.map((_, k) => got['k' + k] || null)]; }
  else { const size = sizesFor(model, kind); frame.commas = { ...figuresFor(model, size, kind), size, frames: [...frames, ...corners.map(() => I3)] }; }
  const shapes = shapesOf(frame), copies = (R) => {
    const sc = sceneByFeature(scene(model, R, { cache: false, skipSegs: true }), model, feats, featAt, frames), byF = conesByFeature(sc, n).map((l) => (l || []).slice());
    for (const r of kind === 'drops' || kind === 'pinwheels' ? [] : sc.rims) if (r.f < n) byF[r.f].push(r);
    return byF.map((l, f) => (shapes[f] ? l.map((c) => ({ T: c.T, mid: apply(shapes[f].frameOf(c), shapes[f].o) })) : []));
  };
  return { frame, copies, shapes, seenAt: (byF, x) => uppermost(shapes, colors, byF, x), fadedAt: (byF, x) => faded(shapes, colors, byF, x), told: meanOfPrint(frame), sum: sumOfPrint(frame) };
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
    const rings = !commas && !!got.strands && !got.some((s) => s.look === 'fill'), bands = rings || (!commas && !got.strands), polys = commas || rings ? got : bands ? [got] : got.filter((s) => s.look === 'fill'), o = commas ? ORIGIN : unitPt(polys.flat().reduce((sum, q) => sum.map((v, k) => v + q[k]), [0, 0, 0]));
    return { bands, wide: rings ? 1.34 : 1.55, polys, o, core: commas && commas.polys[f], frameOf: ({ T }) => (commas ? mul(T, commas.frames[f]) : T), reach: Math.max(...polys.flat().map((q) => dist(o, q))) };
  });
}
/** What lies uppermost at x of these copies, the first feature's over the next one's: [r, g, b, 1] as light, or nothing. A band has a border of 0.55 of its width, as thin ones have it. */
function uppermost(shapes, colors, byF, x) {
  for (const [f, shape] of shapes.entries()) {
    if (!shape) continue;
    const { bands, wide, polys, core, frameOf, reach } = shape, ink = parseHexRgb(colors[f]), rib = polys[0].rib || RIB;
    let off = Infinity;
    for (const c of byF[f]) {
      if (dist(c.mid, x) > reach + 0.2) continue;
      const y = apply(inv(frameOf(c)), x);
      if (!bands) { if (polys.some((p) => inside(p, y))) return [...rgbToLin(core && !core.some((p) => inside(p, y)) ? rimRgb(ink, EDGE) : ink), 1]; continue; }
      for (const p of polys) for (let k = p.open ? 1 : 0; k < p.length; k++) off = Math.min(off, offPiece(y, p[(k || p.length) - 1], p[k]));
    }
    if (off <= wide * rib) return [...rgbToLin(off <= rib ? ink : rimRgb(ink, EDGE)), 1];
  }
  return [0, 0, 0, 0];
}
/** What the painter that lays copies has at x of these, each of them as faint as `w` says: the first feature's over the next one's, and a feature's inside over its border. */
function faded(shapes, colors, byF, x) {
  const got = [0, 0, 0, 0], lay = (rgb, much) => { const k = (1 - got[3]) * much; rgbToLin(rgb).forEach((v, c) => { got[c] += k * v; }); got[3] += k; };
  for (const [f, shape] of shapes.entries()) {
    if (!shape) continue;
    const { bands, polys, core, frameOf, reach } = shape, ink = parseHexRgb(colors[f]), rib = polys[0].rib || RIB; let inner = 1, border = 1;
    for (const c of byF[f]) {
      if (!(c.w > 0) || dist(c.mid, x) > reach + 0.2) continue;
      const y = apply(inv(frameOf(c)), x); let off = Infinity;
      if (!bands) off = !polys.some((p) => inside(p, y)) ? Infinity : core && !core.some((p) => inside(p, y)) ? 1.2 * rib : 0;
      else for (const p of polys) for (let k = p.open ? 1 : 0; k < p.length; k++) off = Math.min(off, offPiece(y, p[(k || p.length) - 1], p[k]));
      if (off <= rib) inner *= 1 - c.w; else if (off <= 1.55 * rib) border *= 1 - c.w;
    }
    lay(ink, 1 - inner); lay(rimRgb(ink, EDGE), 1 - border);
  }
  return got;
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
const soft = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** What the folding painter's program is told where one pixel after another is asked for with an ink of its own (`ink()`), and nothing is laid over it; its list and its disc end where the other one's do. */
const foldOf = (ink, sum, px, sceneR, hasLight = !!sum && sum.isLit) => { const { past, goes } = listedOf(sum, sceneR); return {
  ...ALL, uSize: [2 * px + 60, 2 * px + 60], uCenter: [px + 30, px + 30], uRpx: px, uPicToDom: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], uDeepAxis: [0, 1, 0, 0], uWallCount: 0, uMaxFoldSteps: 0, uInradiusCosh: 1, uBakeSize: 2048, uBakeZoom: 1, uBakeLinear: 1, uDstLinear: 1, uDark: 1,
  uBakeTex: ink, uFadeZ: [Math.cosh(sceneR - FADE_FROM), Math.cosh(sceneR - FADE_TO)], uPrintMean: meanInAtlas(hasLight ? sum : null, true), uPast: past, uGoes: goes }; };

test('as the widths go over to the other painter\'s, so does the folded picture by the rim, by the law of that one\'s ground: as much of the print as its list has at a place, and the print\'s own light for the rest and in the last three pixels', () => {
  const ground = shader(GROUND_FS), fold = shader(DOMAIN_H_FS), LATE = 5, seen = { going: 0, whole: 0, last: 0 };
  for (const [sig, kind] of [['222222', 'chain'], ['3333', 'chain'], ['o33', 'chain'], ['222222', 'pebbles'], ['o33', 'pebbles'], ['222222', 'drops']]) {
    const { frame, told } = printed(sig, kind), lit = groundOf(ground, frame, [0, 0, 0], true, LATE), { round, goes } = told, c = round.indexOf(Math.max(...round.slice(0, 3)));
    // (a cell of one ink all over, so that each of its places has it: what is left of it is told by the pixel)
    const ink = [0.9, 0.05, 0.4, 1], law = foldOf(() => ink, told, R, LATE), mid = law.uCenter[0];
    for (const gone of [0, 0.5, 1]) for (let rho = LATE - 2.6; rho < LATE + 1.5; rho += 0.07) {
      fold.set({ ...law, uBandLaw: [gone, 1, 1, R] });
      const has = (1 - goes * (lit.at(rho)[c] / round[c])) * soft(1.5, 3, R / (1 + Math.cosh(rho))), got = fold.run({ gl_FragCoord: [mid + R * Math.tanh(rho / 2), mid, 0, 1] }).o, part = 1 - gone * (1 - has); if (has > 0.02 && has < 0.98) seen.going++; if (has > 0.999) seen.whole++; if (has < 1e-3) seen.last++;
      for (let k = 0; k < 3; k++) assert.ok(Math.abs(got[k] - (ink[k] * part + told.all[k] * (1 - part))) < 0.004, `${sig} ${kind}, ${gone} of the way, ${(LATE - rho).toFixed(2)} short of the list's end, which has ${(100 * has).toFixed(0)} % of it there: ${got[k].toFixed(3)} of the light, for ${(ink[k] * part + told.all[k] * (1 - part)).toFixed(3)}`);
    }
  }
  assert.ok(Math.min(...Object.values(seen)) > 60, JSON.stringify(seen));
  // (bands along a surface's cuts are listed out to the rim, and nothing goes; a print that is told otherwise goes pixel by pixel, all of it: test/folded-mirrors.test.js)
  assert.deepEqual([listedOf(printed('oo').sum, LATE).goes, listedOf(null, LATE)], [0, { past: [1, 0, Math.cosh(LATE), 0], goes: 1 }]);
});

test('of a print goes out by the rim what the other painter lets go: not what lies along a cut, at a cusp or round an open end, whose copies are listed out to it', () => {
  for (const [sig, kind, least, most] of [['222222', 'pebbles', 1, 1], ['o33', 'pebbles', 0.2, 0.45], ['23∞', 'pebbles', 0.1, 0.4], ['*23∞', 'pebbles', 0.1, 0.4], ['222∞', 'pebbles', 0.4, 0.75], ['o33', 'chain', 0.3, 0.6], ['*23∞', 'chain', 0.6, 0.95]]) {
    const { shapes, copies, seenAt, sum, told } = printed(sig, kind), rnd = dice(3), all = copies(6.2), stays = shapes.map((x) => !!x && x.polys.some((p) => p.open || p.half > 0)); let goes = 0, any = 0;
    for (const x of places(1400, 4.8, rnd)) { const f = shapes.findIndex((s, k) => s && seenAt(all.map((l, n) => (n === k ? l : [])), x)[3] > 0); if (f >= 0) { any++; if (!stays[f]) goes++; } }
    assert.ok(Math.abs(sum.goes - goes / any) < 0.1 && sum.goes >= least && sum.goes <= most, `${sig} ${kind}: ${(100 * sum.goes).toFixed(0)} % of it goes, by the areas, and ${(100 * goes / any).toFixed(0)} place by place`);
    assert.equal(!!told, !/∞/.test(sig) || kind === 'pebbles', `${sig} ${kind}: up a cusp there are stones or nothing, and only where there are stones has the rim the print's own light`);
  }
  // (the piece of 22f has no area at all: told by that, what goes was no number, and the whole disc went out on the way to where the painters change)
  for (const sig of ['22f', '23f', 'of', 'fff']) for (const kind of ['chain', 'pebbles']) { const { sum, told } = printed(sig, kind); assert.ok(sum.goes >= 0 && sum.goes < 1 && sum.way >= 0 && !told, `${sig} ${kind}: ${sum.goes} goes, ${sum.way} from its points`); }
});

// (Each law that this one came of fails here: with the folded picture up to the rim the worst cell of 222222's stones is 9 % of white off, with all of it into the bare ground 10, and where a cusp's stones went out with the rest it was 7 on 23∞ and 9 on 2∞∞. Now 2 to 4)
test('where the painters change places they have one picture by the rim, cell by cell of 8 px: what the one lets go has gone over in the other, and what it keeps has stayed', () => {
  const ground = shader(GROUND_FS), fold = shader(DOMAIN_H_FS), off = [], N = 64, SIDE = 6;
  for (const [sig, kind, px] of [['222222', 'chain', 521], ['222222', 'pebbles', 521], ['o33', 'chain', 537], ['23∞', 'pebbles', 545], ['2∞∞', 'pebbles', 545]]) {
    // (px: how large the disc is where they change, on an iPad. The list goes out to where a unit has 3.2 px, and with bands so much farther as they reach: page-scene-reach.js, sceneRadius)
    const { frame, shapes, copies, seenAt, fadedAt, sum, told } = printed(sig, kind), reach = Math.max(...frame.collar.map((p) => (p && p.reach) || 0)), end = Math.acosh(px / 3.2 - 1) + (kind === 'chain' ? Math.max(0.35, reach - 0.65) : 0), from = Math.cosh(end - FADE_FROM), to = Math.cosh(end - FADE_TO);
    const stays = shapes.map((x) => !!x && x.polys.some((p) => p.open || p.half > 0)), all = copies(end + 1.2), left = (z) => 1 - soft(from, to, z), lit = told ? groundOf(ground, frame, [0, 0, 0], true, end) : null, rnd = dice(7), stepOf = (n) => ((n + 0.5) / SIDE - 0.5) * 8;
    const listed = all.map((l, f) => l.filter((c) => stays[f] || dist(c.mid, ORIGIN) <= end).map((c) => ({ ...c, w: stays[f] || kind !== 'chain' ? 1 : left(c.mid[2]) })));
    let now = [0, 0, 0, 0], worst = 0; const law = foldOf(() => now, sum, px, end), mid = law.uCenter[0]; fold.set({ ...law, uBandLaw: [1, 1, 1, px] });
    for (let i = 0; i < N; i++) {
      const a = (2 * Math.PI * (i + rnd())) / N, d = 2 + 14 * rnd(), diff = [0, 0, 0];
      for (let j = 0; j < SIDE * SIDE; j++) {
        const x = (px - d) * Math.cos(a) + stepOf(j % SIDE), y = (px - d) * Math.sin(a) + stepOf((j / SIDE) | 0), r = Math.hypot(x, y) / px; if (r >= 0.9995) continue;
        const rho = 2 * Math.atanh(r), q = at(rho, Math.atan2(y, x)); now = seenAt(all, q);
        const folded = fold.run({ gl_FragCoord: [mid + x, mid - y, 0, 1] }).o, g = lit ? lit.at(rho) : [0, 0, 0];
        // (stones go pixel by pixel, but those that stay)
        const laid = kind === 'chain' ? fadedAt(listed, q) : shapes.reduce((got, s, f) => { if (!s) return got; const one = fadedAt(listed.map((l, k) => (k === f ? l : [])), q), k = (1 - got[3]) * (stays[f] ? 1 : left(q[2])); return got.map((v, c) => v + k * one[c]); }, [0, 0, 0, 0]);
        for (let c = 0; c < 3; c++) diff[c] += (laid[c] + (1 - laid[3]) * g[c] - folded[c]) / SIDE ** 2;
      }
      worst = Math.max(worst, diff.reduce((n, v) => n + Math.abs(v) / 3, 0));
    }
    if (!(worst < 0.05)) off.push(`${sig} ${kind}: ${(100 * worst).toFixed(1)} % of white in the worst cell`);
  }
  assert.deepEqual(off, []);
});

test('it is the ground of Poincaré\'s disc alone, where the list ends in sight, of the prints it can tell and of no surface that has an open end or a cusp there', () => {
  const sh = shader(GROUND_FS), told = (sig, kind = 'chain', more = {}) => groundOf(sh, { ...printed(sig, kind).frame, ...more }).told.uPast;
  assert.ok(told('3333')[2] > 100 && told('o33')[2] > 100 && told('3333', 'pebbles')[2] > 100 && told('3333', 'drops')[2] > 100);
  // (a surface of handles alone has nothing but bands along its cuts, which are listed out to the rim)
  for (const [what, got] of [['Klein\'s disc and the half-plane', told('3333', 'chain', { isDisc: false })], ['a cell\'s own picture', told('3333', 'chain', { sceneR: 0 })], ['a picture that the Surface wears', told('3333', 'chain', { pxUnit: 0.004 })], ['two handles', told('oo')], ['a funnel', told('of')],
    ['three of them', told('fff')], ['a cusp', told('23∞')], ['a corner at infinity', told('*23∞')], ['a weave', told('3333', 'chain', { weave: [[]] })], ['no print', told('3333', 'chain', { collar: [] })], ['tiles', told('3333', 'chain', { collar: Object.assign([], { byTile: true }) })]]) assert.deepEqual(got, [0, 0, 0, 0], what);
});

// The half-plane at rest, by the strands' painter, and under a hand, by the folding one (Wed 30 Dec 2026; the two painters side by side: tools/check/pane/the-picture-a-hand-leaves-is-the-picture-it-had-no-band.mjs)
const FOOT = 600, ofUhp = { isUhp: true, drawGround: true, dark: false };
/** What the painter's programs are told where the picture `frame` stands on that chart; `at(px, light)`: the light of its ground where the plane's unit has so many px, `copies(px)`: how much of a stone is seen there, and `bands(px)` of a band. */
function alongRim(frame, ground = [0, 0, 0]) {
  const of = Object.fromEntries(['uPast', 'uRound', 'uFadeZ', 'uByCopy'].map((k) => [k, k])), put = (k, ...v) => { set[k] = v; }, small = rim.smallOf?.(frame) || null, G = { S: 200 };
  const set = { uChart: 1, uSize: [2 * W, 2 * FOOT], uCenter: [W, FOOT], uRpx: 1, uDpr: 2, uUhp: [FOOT, G.S, 1, 0], uGround: rgbToLin(ground), uSmall: small || [0, 0, 0, 0], uColor: [1, 1, 1, 1], uPen: [0, 1], uLinePen: [0, 1], uRib2: 1, uWmax: 11 };
  tellRim({ uniform4f: put, uniform3f: put, uniform2f: put, uniform1i: (k, v) => { set[k] = v; } }, of, { gRgb: ground, G, sceneR: 6, pxUnit: 0, sharpLinear: true, small, ...frame });
  const css = (px) => [W, FOOT - px], [land, stone, strand] = [GROUND_FS, COMMA_FS, RIBBON_VS].map((text) => { const sh = shader(text); sh.set(set); return sh; });
  // (bands: 0 a band, 1 its border, 3 a line by itself)
  return { small, at: (px) => land.call('groundAt', css(px)), copies: (px) => { stone.set({ vAlpha: 1, vCssPos: css(px) }); return stone.run({})?.o[3] ?? 0; }, bands: (px, uThin = 0) => { strand.set({ uThin }); return strand.call('ribbonWidthAndVis', px, 1, 0, 0, 0)[3]; } };
}

test('by the foot of the half-plane the ground has the print\'s own light, and the copies go out as it comes up', () => {
  for (const kind of ['chain', 'pebbles', 'rings', 'drops', 'pinwheels']) for (const sig of kind === 'pinwheels' ? ['3333'] : ['237', '642', '3333', 'oo', ...(kind === 'drops' ? ['23∞'] : [])]) {
    const { frame, copies, seenAt } = printed(sig, kind), rnd = dice(11), byF = copies(5.6), is = meanOf(places(700, 4.2, rnd).map((x) => seenAt(byF, x))), said = `${sig} ${kind}`;
    const by = alongRim({ ...frame, ...ofUhp }), [gone, whole] = by.small || [0, 0], light = total(by.at(0.6));
    assert.ok(Math.abs(light / total(is) - 1) < 0.25, `${said}: at the very rim ${(100 * light / 3).toFixed(1)} % of light, where the print has ${(100 * total(is) / 3).toFixed(1)}`);
    assert.ok(gone > 0.5 && gone < 5 && whole > 3.5 && whole < 30, `${said}: from ${whole} px to the unit down to ${gone}`);
    if (kind !== 'rings') assert.ok(by.small[3] > 2.4 * whole, `${said}: its lines from ${by.small[3]} px on`);
    for (let px = 0.7; px < 60; px *= 1.17) {
      const part = by.copies(px), there = total(by.at(px)) / light;
      assert.ok(Math.abs(part + there - 1) < 2e-3, `${said}: ${px.toFixed(1)} px to the unit: ${part.toFixed(3)} of the stones and ${there.toFixed(3)} of their light`);
      assert.ok(Math.abs(by.bands(px) - part * soft(1.05, 1.28, px)) < 2e-3, `${said}: bands go out as stones do: ${by.bands(px)} for ${part}`);
      // (and the dark line round either no later. By day it goes long before: it is as wide there as anywhere)
      for (const thin of [1, 3]) assert.ok(by.bands(px, thin) <= by.bands(px) + 1e-9, `${said}: ${px.toFixed(1)} px to the unit: ${by.bands(px, thin)} of its line for ${by.bands(px)} of it`);
    }
  }
});

test('... and in every other picture there is neither: on a round chart and on the band, where this painter has the picture under a hand too, on a surface with an open end or a cusp, in a weave, in figures by night, and where the ground is not drawn', () => {
  const { frame } = printed('3333'), none = (what, f) => { const by = alongRim(f); assert.deepEqual([by.small, total(by.at(0.6)), by.copies(2), by.bands(2)], [null, 0, 1, 1], what); };
  none('the disc', { ...frame, isDisc: false, drawGround: true });
  // (the picture that rests there is the one that a hand moves. Until that night the double torus lost its smallest copies at both edges of the band, in a gray strip, at rest and in motion, and nothing had flashed there)
  none('the band', { ...frame, isBand: true, drawGround: true, dark: false });
  for (const [sig, kind] of [['oo', 'chain'], ['ooo', 'pebbles'], ['oo', 'rings']]) none(`${sig}, whose cell is too large for the other painter`, { ...printed(sig, kind).frame, ...ofUhp, alone: true });
  none('an open end', { ...printed('23f').frame, ...ofUhp });
  none('a weave', { ...frame, weave: [1], ...ofUhp });
  // (a cusp's lobe comes down to the rim, bare or as one stone: a strip of one light stood across all of 23∞ there, right on the average of a row of pixels, and at no place of it. There the lines alone go, by day, and round the stones by night)
  for (const [sig, kind, day, night] of [['23∞', 'chain', true, false], ['23∞', 'pebbles', true, true], ['23∞', 'rings', false, false], ['∞∞∞', 'pebbles', true, true], ['*23∞', 'rings', false, false], ['o∞', 'chain', true, false]]) for (const dark of [false, true]) {
    const by = alongRim({ ...printed(sig, kind).frame, ...ofUhp, dark }), what = `${kind} of ${sig} by ${dark ? 'night' : 'day'}`;
    assert.deepEqual([total(by.at(0.6)), by.copies(2), by.bands(2)], [0, 1, 1], `${what}: no light in its ground, and every copy whole`);
    assert.equal(by.bands(2, 3) < 0.3 && by.bands(2, 1) < 0.3, dark ? night : day, `${what}: ${by.bands(2, 3)} of its lines`);
  }
  // (and by night the figures are as light as their mean, and the rings)
  for (const kind of ['drops', 'pinwheels', 'rings']) none(`${kind} by night`, { ...printed('3333', kind).frame, ...ofUhp, dark: true });
  none('marks alone, over a picture', { ...frame, ...ofUhp, drawGround: false });
});

/** The strands' painter with a stand-in for its card: what each of its programs was told in the picture of a print on a chart, by name; and `figures`: of each figure that it laid, and the dark line under it, the color and the law that this went by. */
function paintOn(chart, { collar = [], commas = null, colors, model }, more = {}) {
  const told = {}, figures = [], prog = (name) => ({ prog: name, u: new Proxy({}, { get: (_t, k) => `${name}.${String(k)}` }) }), gl = new Proxy({}, { get: (_t, k) => (/^uniform/.test(String(k)) ? (loc, ...v) => { told[loc] = v; } : /^[A-Z_0-9]+$/.test(String(k)) ? 1 : k === 'drawArraysInstanced' && commas ? () => { figures.push([told['stone.uColor'], told['stone.uSmall']]); } : () => {}) });
  const poly = (collar[0] || [])[0], slot = { vertCount: 12, poly }, entry = { maxR: 0.2, maxScaleMul: 1.3, sinhMaxR: 0.21, coshMaxR: 1.02, expNegMaxR: 0.8, maxExtent: 2, collapsed: false, tiny: null, mid: null, lo: slot, hi: slot, hiFactor: 1, slot }, buf = () => new Float32Array(9000);
  const ctx = { gl, _frame: {}, _sceneRes: {}, _rimByF: [], _p3: [0, 0, 0], _strandCounts: {}, instVbo: {}, loInstVbo: {}, midInstVbo: {}, tinyInstVbo: {}, fineInstVbo: {}, instBuf: buf(), loInstBuf: buf(), midInstBuf: buf(), tinyInstBuf: buf(), fineInstBuf: buf(), ensureInstCap() {}, setChartUniforms() {}, bindInstAttrib() {}, bindCommaInstAttrib() {}, groundP: prog('ground'), ribbonP: prog('line'), dotP: prog('dot'), commaP: prog('stone'), sheets: { ground: () => null, draw: () => false }, ribbonWmax: () => 11, strandWmaxPad: () => 11, getPolyEntry: () => entry, getFillPolyEntry: () => entry, getCommaEntry: () => ({ maxR: 0.3, off: 0, lo: null, hi: slot }) };
  renderSceneContent(ctx, { W: 900, H: 700, targetW: 900, targetH: 700, fboDpr: 1, G: chartGeom(chart, 900, 700, 0, 1), sceneR: 6, ground: '#f4faf8', edge: '#111817', dark: false, collar, commas, byF: colors.map((_, f) => [{ f, T: I3, p: [0, 0, 1] }]), colors, selC: new Set(), n: colors.length, ribbon: RIB, model, drawCones: false, drawLines: false, useCull: false, ...more });
  return { ...told, figures };
}

test('the strands\' painter tells its ground of that light, and what it lays of that law, in a picture of the half-plane and in no other', () => {
  // (the law by itself is no use to a painter that is not told of it: with the line that hands it on taken out all of the above still passed)
  const { frame } = printed('3333', 'pebbles'), paint = (chart, more) => paintOn(chart, frame, more), told = paint('uhp'), law = rim.smallOf({ ...frame, ...ofUhp });
  assert.deepEqual([told['ground.uSmall'], told['line.uSmall'], told['stone.uSmall']], [law, law, law]);
  assert.ok(told['ground.uPast'][2] > 0 && total(told['ground.uRound'].map(Math.abs)) > 0.05, JSON.stringify([told['ground.uPast'], told['ground.uRound']]));
  for (const [what, t] of [['the disc', paint('disc')], ['the band', paint('band')], ['alone under a hand too', paint('uhp', { alone: true })], ['with no ground', paint('uhp', { drawGround: false })]]) for (const p of ['ground', 'line', 'stone']) if (t[`${p}.uSmall`]) assert.deepEqual(t[`${p}.uSmall`], [0, 0, 0, 0], `${what}: ${p}`);
});

test('the dark line round a figure, which is a larger one under it, goes out as the lines do, long before the figure', () => {
  const { frame } = printed('3333', 'drops'), [gone, whole, linesGone, linesWhole] = rim.smallOf({ ...frame, ...ofUhp }), { figures } = paintOn('uhp', frame), light = ([c]) => c[0] + c[1] + c[2];
  assert.ok(figures.length >= 8 && figures.length % 2 === 0, `${figures.length} draws`);
  for (let i = 0; i < figures.length; i += 2) {
    assert.ok(light(figures[i]) < light(figures[i + 1]), 'the line lies under its figure');
    assert.deepEqual([figures[i][1], figures[i + 1][1]], [[linesGone, linesWhole, linesGone, linesWhole], [gone, whole, linesGone, linesWhole]]);
  }
  for (const [chart, more] of [['uhp', { dark: true }], ['disc'], ['band']]) assert.ok(paintOn(chart, frame, more).figures.every(([, law]) => String(law) === '0,0,0,0'), chart);
});

test('a copy that is gone by its size is not laid, and by night they stay longer', () => {
  const { frame, copies, shapes } = printed('237'), G = { S: 300, cx: 500, y0: 600, cosA: 1, sinA: 0, chartId: UHP_ID }, view = { ...frame, ...ofUhp, G, W: 1000, H: 600, useCull: true }, [gone] = rim.smallOf(view), entry = { sinhMaxR: Math.sinh(0.3), coshMaxR: Math.cosh(0.3), maxScaleMul: Math.exp(0.3), expNegMaxR: Math.exp(-0.3) };
  let laid = 0, left = 0;
  for (const { T } of copies(7).flat()) {
    const ry = T[5], den = T[8] - ry, most = (G.S / den) * entry.maxScaleMul, is = cullHypBall({ ...view, small: rim.smallOf(view) }, entry, T, 1.04) >= 0, was = cullHypBall(view, entry, T, 1.04) >= 0;
    if (!was) continue;
    assert.equal(is, most > gone, `${most.toFixed(2)} px to the unit at the most, gone at ${gone.toFixed(2)}`);
    if (is) laid++; else left++;
  }
  assert.ok(laid > 100 && left > 100, `${laid} laid and ${left} left out`);
  assert.ok(rim.smallOf({ ...view, dark: true })[1] < rim.smallOf(view)[1] && shapes.length > 0);
});
