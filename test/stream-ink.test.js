// stream-ink.test.js — the ink of a nozzle that stands in a stream, as a zoom window lays it.
//
// His typed note of Sat 19 Dec 2026, with a picture of ∗238 on the band at 9.2×: "when I Zoom in …, I see significant
// pixelation … figure out ways I can maintain the aesthetic quality when I zoom in on turbulence", and "I want to avoid
// blur and keep edges sharp, but I don't necessarily need to create a faithful illustration of turbulence. Turbulence
// at the original scale should work." A window laid a jet's ink as one round soft spot at every step, at rates of its
// own (SOFT_RATE): magnified, the spots stood a step apart along the stream, each as soft as it is wide, and a colour
// that changes stood as a stair. Now a jet's packet says it is a stream and what colour it had a step before, and a
// window lays it as a ribbon of whole ink with a side (STREAM_INK, zStreamInk of src/stream-ink.js). The picture
// itself is read in the browser section "a zoomed stream of the Jets is a ribbon with a sharp side"; here, what the JS
// hands the shaders, the line the law draws, and the two things that keep the ribbon's side even from step to step:
// the line is asked where the fluid passed the nozzle, and fluid is painted once.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { buildFluidDomain, tcSigOf, tcSetRetryMs } from '../src/fluid-domain.js';
import { tcSet, tcClear, tcParse } from '../src/tc-store.js';
import { buildJets, jetPackets } from '../src/jets.js';
import '../src/fluid-gl.js'; // (the flags that the tiles go by)
import { createFluidInk, INK_COPIES, INK_INKS, INK_H_FS, INK_E_FS, INK_H_VS, INK_E_VS, reachSinh } from '../src/fluid-gl-ink.js';
import { LONG_FRAME_S } from '../src/fluid-gl-step.js';
import {
  INK_WAS_SPAN, packInkWas, unpackInkWas, STREAM_GAIN, encodeSplatGain, STREAM_INK, SOFT_RATE, streamInkGap, streamInkLate,
  ZOOM_SPLAT_INK_GLSL, STREAM_INK_UNIFORMS,
} from '../src/fluid-zoom-core.js';
import { buildZoomSplatPktLoopGLSL } from '../src/fluid-zoom-shaders.js';
import { HYP_ZOOM_SPLAT_SHADERS, HYP_ZOOM_INK_SHADERS } from '../src/fluid-hyp-zoom-gl.js';
import { ZOOM_SPLAT_SHADERS, ZOOM_INK_SHADERS } from '../src/fluid-zoom-gl.js';
import { SPHERE_ZOOM_SPLAT_SHADERS } from '../src/fluid-sphere-zoom-gl.js';

const NO_CHANGE = 64 + 64 * 128 + 64 * 16384;

test('a change of colour packs into one whole number that a float holds, and reads back to a 500th', () => {
  assert.equal(packInkWas(null, [1, 1, 1]), 0);
  assert.equal(packInkWas([1, 1, 1], undefined), 0);
  assert.deepEqual(unpackInkWas(0), [0, 0, 0]);
  assert.deepEqual(unpackInkWas(NaN), [0, 0, 0]);
  assert.equal(packInkWas([0.2, 0.5, 0.9], [0.2, 0.5, 0.9]), NO_CHANGE);
  assert.deepEqual(unpackInkWas(NO_CHANGE), [0, 0, 0]);
  let seed = 7;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let n = 0; n < 400; n++) {
    const now = [rnd(), rnd(), rnd()], step = [0, 1, 2].map(() => (2 * rnd() - 1) * INK_WAS_SPAN), was = now.map((v, i) => v + step[i]);
    const packed = packInkWas(now, was), back = unpackInkWas(packed);
    assert.ok(Number.isInteger(packed) && packed >= 1 + 128 + 16384 && packed < 2 ** 21 && Math.fround(packed) === packed, String(packed));
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(back[i] - step[i]) <= INK_WAS_SPAN / 126 + 1e-12, `${step[i]} came back ${back[i]}`);
  }
  // A change larger than the span is the span: a flash's first step, or a turn of the palette.
  assert.deepEqual(unpackInkWas(packInkWas([0, 0.5, 1], [1, 0.5, 0])), [INK_WAS_SPAN, 0, -INK_WAS_SPAN]);
  // A colour that is no number has not changed.
  assert.deepEqual(unpackInkWas(packInkWas([0.5, NaN, 0.5], [0.5, 0.5, Infinity])), [0, 0, 0]);
  // The shader reads it with the same numbers.
  assert.ok(ZOOM_SPLAT_INK_GLSL.includes(`(vec3(r, g, b) - 64.0) * ${(INK_WAS_SPAN / 63).toFixed(8)}`));
  assert.ok(ZOOM_SPLAT_INK_GLSL.includes('if (packed < 0.5) return vec3(0.0);'));
});

test('what the passes read of a spot besides its colour: a well, a strength, or a stream with its change of colour', () => {
  assert.equal(encodeSplatGain({ alphaGain: 3 }, false), 1);
  assert.equal(encodeSplatGain({ stream: true, color: [1, 0, 0], colorWas: [0, 1, 0] }, false), 1);
  assert.equal(encodeSplatGain({}, true), 0);
  assert.equal(encodeSplatGain({ alphaGain: 3 }, true), 0.48);
  assert.equal(encodeSplatGain({ alphaGain: 0.2 }, true), -0.4);
  assert.equal(STREAM_GAIN, -1);
  assert.equal(encodeSplatGain({ stream: true, color: [1, 0, 0] }, true), -1);
  const color = [0.3, 0.6, 0.9], colorWas = [0.25, 0.7, 0.9], gain = encodeSplatGain({ stream: true, color, colorWas, alphaGain: 3 }, true);
  assert.equal(gain, -1 - packInkWas(color, colorWas));
  assert.equal(Math.fround(gain), gain);
  const back = unpackInkWas(STREAM_GAIN - gain);
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(back[i] - (colorWas[i] - color[i])) <= INK_WAS_SPAN / 126 + 1e-12);
  // The loop tells a stream from every other spot by a cut between the weakest strength and a stream's mark.
  const loop = buildZoomSplatPktLoopGLSL({ maxPkt: 12, maxCopy: 48, copies: 'uSplat', argExpr: 'd2 / r2', boostScale: '1.0', boostCap: '0.5', stream: 'copy(i);' });
  assert.ok(loop.includes('if (colH.w < -0.6) {') && loop.includes('copy(i);') && loop.includes('zStreamInk(cur, rank, acc, dom,') && loop.includes('-1.0 - colH.w'));
  // (and hands the ink the flow, where the copy that gives most of the level stands in it, the texel's place and its
  // way back there: where the line is asked. A window that keeps no such copy has the middle of the flow's square.)
  assert.ok(loop.includes('zStreamInk(cur, rank, acc, dom, cut * cut * back2, cut, nz, cell, coarse, uInkFlow, vec2(0.5), uv, backUv, 1.0, colH.rgb,'));
  // (and whether the window's texels are many to the nozzle: by the texel's own width where the window names no other)
  assert.ok(loop.includes('float coarse = zStreamCoarse(radius, cell);') && loop.includes('zStreamNozzle(radius, cell, coarse, back2, uInkGap, uInkLate, nz, cut);'));
  const kept = buildZoomSplatPktLoopGLSL({ maxPkt: 12, maxCopy: 48, copies: 'uSplat', argExpr: 'd2 / r2', boostScale: '1.0', boostCap: '0.5', stream: 'copy(i);', streamVars: 'vec3 domAt = vec3(0.0);', streamMid: 'uvOf(domAt)', streamWide: 'wideOf()' });
  assert.ok(kept.includes('zStreamInk(cur, rank, acc, dom, cut * cut * back2, cut, nz, cell, coarse, uInkFlow, uvOf(domAt), uv, backUv, 1.0, colH.rgb,'));
  assert.ok(kept.includes('float coarse = zStreamCoarse(radius, wideOf());') && !kept.includes('zStreamCoarse(radius, cell)'));
  assert.ok(kept.indexOf('vec3 domAt = vec3(0.0);') > kept.indexOf('if (colH.w < -0.6) {') && kept.indexOf('vec3 domAt = vec3(0.0);') < kept.indexOf('copy(i);'));
  assert.ok(loop.startsWith('  vec2 rank = vec2(0.0);'));
  // A window that asks for no stream has the loop it had.
  const plain = buildZoomSplatPktLoopGLSL({ maxPkt: 12, maxCopy: 48, copies: 'uSplat', argExpr: 'd2 / r2', boostScale: '1.0', boostCap: '0.5' });
  assert.ok(!/rank|zStream|uInk/.test(plain));
});

test('a window tells a stream\'s ink for how long its dye was carried since ink was last laid: a twentieth of a second at most', () => {
  assert.equal(streamInkGap(0), 0);
  assert.equal(streamInkGap(1 / 120), 1 / 120);
  assert.equal(streamInkGap(1 / 60), 1 / 60);
  // (a step that carried the dye for longer than a sixtieth says so: that is how far back the fluid's way goes)
  assert.equal(streamInkGap(1.85 / 60), 1.85 / 60);
  assert.equal(streamInkGap(0.2), 0.05);
  for (const odd of [NaN, undefined, -1, -Infinity, Infinity]) assert.equal(streamInkGap(odd), 0, String(odd));
});

// A screen that draws fewer than sixty pictures a second lays ink less often, and the fluid goes as far as ever in
// between: at thirty a second a lay has twice the way to bridge. Held to the reach of a sixtieth of a second the
// ribbon was a row of beads again (his view on a clock of 30 frames a second: 12 ribbed lines on the laptop, 13 on
// the iPad at 25; none now, on a clock whose frames are equally long. At 20 a second and with frames of uneven
// length it is not mended). The browser section of the same name as this file's subject reads the pictures.
test('a lay that comes late follows the fluid as far as it went, and a window lists a stream\'s copy as far: once at a sixtieth of a second, three times at a twentieth', () => {
  assert.deepEqual([...STREAM_INK.late], [1, 3]);
  for (const soon of [0, 1 / 240, 1 / 120, 1 / 60]) assert.equal(streamInkLate(soon), 1, String(soon));
  assert.ok(Math.abs(streamInkLate(1 / 45) - 60 / 45) < 1e-12);
  assert.ok(Math.abs(streamInkLate(1 / 30) - 2) < 1e-12);
  assert.ok(Math.abs(streamInkLate(1 / 24) - 2.5) < 1e-12);
  assert.equal(streamInkLate(0.05), 3);
  assert.equal(streamInkLate(streamInkGap(0.2)), 3);
  for (const odd of [NaN, undefined, -1, -Infinity]) assert.equal(streamInkLate(odd), 1, String(odd));
  // (at a sixtieth the number is one exactly: the programs then do what they did, to the last bit)
  assert.equal(streamInkLate(streamInkGap(1 / 60)), 1);

  // The nozzle: how much of the way back is followed.
  assert.ok(ZOOM_SPLAT_INK_GLSL.includes(`max(0.0, ${STREAM_INK.reach.toFixed(3)} * late - sqrt(log(1.0 / nz.y) + 0.6931472))`));
  assert.ok(ZOOM_SPLAT_INK_GLSL.includes('void zStreamNozzle(float r, float cell, float coarse, float b2, float gap, float late, out vec4 nz, out float cut)'));
  for (const [name, shaders] of Object.entries({ HYP_ZOOM_SPLAT_SHADERS, HYP_ZOOM_INK_SHADERS, ZOOM_SPLAT_SHADERS, ZOOM_INK_SHADERS })) {
    const src = Object.values(shaders).find((v) => typeof v === 'string' && v.includes('zStreamInk(cur,'));
    assert.ok(/zStreamNozzle\((r|rEff|radius), cell, coarse, back2, uInkGap, uInkLate, nz, cut\);/.test(src), `${name}: the nozzle is told how late the lay is`);
  }
  // The tiles: a corner lists a stream's copy that many times as far, and a texel does not turn it away sooner.
  const { HYP_ZOOM_INK_VS, HYP_ZOOM_INK_FS } = HYP_ZOOM_INK_SHADERS, { ZOOM_INK_VS } = ZOOM_INK_SHADERS;
  assert.ok(HYP_ZOOM_INK_VS.includes('uniform float uInkLate;') && HYP_ZOOM_INK_VS.includes('(uInkHow[of].z > 0.5 ? 7.0 * uInkLate * uInkLate : 7.0)'));
  assert.ok(HYP_ZOOM_INK_FS.includes('float reach2 = 14.1 * uInkLate * uInkLate * max(1e-6, widest * widest);'));
  assert.ok(ZOOM_INK_VS.includes('uniform float uInkLate;') && ZOOM_INK_VS.includes('uDomainType == 0, uInkLate);'));
  assert.ok(ZOOM_INK_VS.includes('(uInkHow[of].z > 0.5 ? 3.7417 * late : 3.7417)'));
  // (the piece's own picture lays soft spots, and lists them as far as it did)
  for (const [name, src] of Object.entries({ INK_H_VS, INK_H_FS, INK_E_VS, INK_E_FS })) assert.ok(!src.includes('uInkLate'), name);
  assert.ok(INK_H_FS.includes('float reach2 = 14.1 * max(1e-6, widest * widest);'));
  assert.ok(INK_E_VS.includes('nameNearE(uv, circle, minR, e1, e2, wrapX, wrapY, 1.0);'));

  // What is kept of the queue for the tiles: a copy as far from the piece as its ink goes (reachSinh, a sinh).
  assert.equal(reachSinh(0.1), reachSinh(0.1, false, 1));
  assert.ok(Math.abs(Math.asinh(reachSinh(0.01, false, 2)) / Math.asinh(reachSinh(0.01, false, 1)) - 2) < 0.01);
  assert.equal(reachSinh(0.1, true, 3), reachSinh(0.1, true), 'a well has an edge: no further');
  // One wall, and three spots beyond it: a stream's at 0.4 and at 0.8 from the middle, and a soft spot's at 0.8.
  const wall = { w: [0.75, 0, 1.25] }, at = (t) => [Math.sinh(t), 0, Math.cosh(t)], color = [0.3, 0.6, 0.9];
  const queue = [
    { kind: 'H', copies: [{ q: at(0.4), v: [0, 0] }], color, dyeRadius: 0.1, stream: true },
    { kind: 'H', copies: [{ q: at(0.8), v: [0, 0] }], color, dyeRadius: 0.1, stream: true },
    { kind: 'H', copies: [{ q: at(0.8), v: [0, 0] }], color, dyeRadius: 0.1 },
  ];
  const ink = createFluidInk(fakeCard()), domain = { kind: 'H', walls: [wall] };
  ink.pack(queue, domain);
  assert.equal(ink.stats().copies, 1, 'at a sixtieth: the near one');
  ink.pack(queue, domain, { late: 1 });
  assert.equal(ink.stats().copies, 1);
  ink.pack(queue, domain, { late: 2 });
  assert.equal(ink.stats().copies, 2, 'a late lay keeps the stream\'s further copy, and not the soft spot\'s');
  ink.pack(queue, domain, { late: 3 });
  assert.equal(ink.stats().copies, 2);

  // In such a frame the window's dye is carried once (fluid-gl-step.js): a frame longer than a fiftieth of a second.
  assert.ok(LONG_FRAME_S < 1 / 45 && LONG_FRAME_S > 1 / 60);
});

// The window's own soft spots (SOFT_RATE), one at every step, on fluid that passes the nozzle at `pace` spot radii a
// step and comes as near as the level w0 = exp(-d²/r²): the ink it leaves with, the mean over where the steps fall.
const softRate = (w) => {
  const t = Math.max(0, Math.min(1, (w - SOFT_RATE.from) / (SOFT_RATE.to - SOFT_RATE.from)));
  return SOFT_RATE.skirt + (SOFT_RATE.core - SOFT_RATE.skirt) * t * t * (3 - 2 * t);
};
function inkOfSpots(w0, pace) {
  const span = Math.ceil(4 / pace) + 1;
  let mean = 0;
  for (let n = 0; n < 8; n++) {
    let keep = 1;
    for (let k = -span; k <= span; k++) {
      const w = w0 * Math.exp(-((pace * (k + (n + 0.5) / 8)) ** 2));
      keep *= Math.exp(-w * softRate(w));
    }
    mean += (1 - keep) / 8;
  }
  return mean;
}

test('the nozzle\'s side stands where a ribbon of whole ink carries the light of the window\'s own soft spots', () => {
  assert.ok(Object.isFrozen(STREAM_INK) && Object.isFrozen(STREAM_INK.pace) && Object.isFrozen(STREAM_INK.still) && Object.isFrozen(SOFT_RATE));
  const level = (p) => (STREAM_INK.rise * p) / (p + STREAM_INK.half);
  // Counted again from the rates, for a nozzle by itself in a straight stream: the soft spots' ribbon has so much
  // light to each side of its middle (in spot radii of whole ink), and the law's line stands that far out, within
  // two hundredths, at every pace the law reads.
  for (const pace of [0.04, 0.05, 0.07, 0.1, 0.15, 0.2, 0.26, 0.33, 0.4, 0.5, 0.6, 0.8, 1, 1.3, 1.6, 2, 2.5]) {
    let light = 0;
    for (let d = 0.005; d < 4; d += 0.01) light += 0.01 * inkOfSpots(Math.exp(-d * d), pace);
    const side = Math.sqrt(Math.log(1 / level(pace)));
    assert.ok(Math.abs(side / light - 1) < 0.02, `pace ${pace}: the line stands ${side.toFixed(3)} radii out, the soft spots' light is ${light.toFixed(3)}`);
  }
  // The soft spots left a slow stream's middle with all its ink, and a fast one's with less: 0.89 at a radius a step,
  // half at two and a half. The ribbon's ink is whole at every pace, and its line closes in instead.
  assert.ok(inkOfSpots(1, 0.5) > 0.98 && Math.abs(inkOfSpots(1, 1) - 0.89) < 0.01 && inkOfSpots(1, 2.5) < 0.55);
  assert.ok(Math.sqrt(Math.log(1 / level(2.5))) < 0.45 && Math.sqrt(Math.log(1 / level(0.5))) > 1);
  // (the line as it was first drawn, by the piece's own rate of 1.5, lay where these spots leave a fifth of the ink:
  // a ribbon twice as wide as the streak it stood for)
  assert.ok(inkOfSpots((Math.LN2 / (1.5 * Math.sqrt(Math.PI))) * 0.4, 0.4) < 0.25 && level(0.4) > 2.5 * (Math.LN2 / (1.5 * Math.sqrt(Math.PI))) * 0.4);
  // The line is inside the spot at every pace the law reads (a level under one), and outside its middle.
  for (const pace of STREAM_INK.pace) assert.ok(level(pace) > 0 && level(pace) < 1);
  assert.ok(level(STREAM_INK.pace[1]) < 0.9);
  // Even the slowest stream's line is inside what a tile lists of a copy (3.74 radii), with the reach to spare.
  assert.ok(Math.sqrt(Math.log(1 / level(STREAM_INK.pace[0])) + Math.LN2) < STREAM_INK.reach && STREAM_INK.reach < 3.74);
  assert.ok(STREAM_INK.still[0] >= STREAM_INK.pace[0] && STREAM_INK.still[1] > STREAM_INK.still[0] && STREAM_INK.still[1] < STREAM_INK.pace[1]);
  assert.ok(ZOOM_SPLAT_INK_GLSL.includes(`paced = clamp(pace, ${STREAM_INK.pace[0].toFixed(3)}, ${STREAM_INK.pace[1].toFixed(3)});`));
  assert.ok(ZOOM_SPLAT_INK_GLSL.includes(`nz.y = ${STREAM_INK.rise.toFixed(3)} * paced / (paced + ${STREAM_INK.half.toFixed(3)});`));
  assert.ok(ZOOM_SPLAT_INK_GLSL.includes(`nz.w = nz.y * clamp(${(2 * STREAM_INK.rim).toFixed(3)} * sqrt(log(1.0 / nz.y)) * cell * sqrt(nz.x), 0.05, 0.9);`));
  assert.ok(ZOOM_SPLAT_INK_GLSL.includes(`smoothstep(${STREAM_INK.still[0].toFixed(3)}, ${STREAM_INK.still[1].toFixed(3)}, pace)`));
  // The ink inside the line is whole: the ribbon's cover is all that scales it (what is wanting of it: "once",
  // below), and no level by the pace.
  assert.ok(ZOOM_SPLAT_INK_GLSL.includes('float alpha = clamp(mask * mix(fresh, 1.0 - exp(-spot * zSoftRate(spot)), nz.z), 0.0, 1.0);'));
  assert.ok(ZOOM_SPLAT_INK_GLSL.includes('return vec4(clamp(ink * alpha + cur.rgb * (1.0 - alpha), 0.0, 1.0), clamp(alpha + cur.a * (1.0 - alpha), 0.0, 1.0));'));
  assert.ok(!/zStreamPeak|peak/.test(ZOOM_SPLAT_INK_GLSL));
  // Fluid at rest takes the window's own soft spot, at the window's own rate; and the old law is still there, with
  // the rates it had, for a well and for a stroke of the pencil.
  assert.ok(ZOOM_SPLAT_INK_GLSL.includes('float zSoftRate(float w) { return mix(0.42, 1.55, smoothstep(0.24, 0.80, w)); }'));
  assert.ok(ZOOM_SPLAT_INK_GLSL.includes('vec4 zBlendSplatInk(vec4 cur, float wSum, vec4 colH, float boostScale, float boostCap) {'));
  assert.ok(ZOOM_SPLAT_INK_GLSL.includes('float effRate = isHard > 0.5 ? 0.14 : zSoftRate(wSum);'));
});

// The shader's arithmetic for one copy of a nozzle of radius 1 and fluid that goes straight past it, `d` radii off its
// middle at `pace` radii a step: what zStreamCopy and zStreamInk make of it at the end of each step, for a step that
// finds the fluid `phase` of a step past its nearest place. `line(place)`: the line's level and half its side's width,
// for the place that is asked: `along` the fluid's way from its nearest place to the nozzle's middle and `off` that
// middle (`found`: how far along the step found the fluid). `far`: the furthest off the middle a place is asked.
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function passing({ d, pace, phase, line, once = true, far = STREAM_INK.far }) {
  let keep = 1;
  const asked = [];
  for (let k = -Math.ceil(4 / pace) - 2; k <= Math.ceil(4 / pace) + 3; k++) {
    // e: from the nozzle to the fluid now; back: to where it was a step ago
    const along = (k + phase) * pace, e2 = d * d + along * along, eb = -along * pace, b2 = pace * pace;
    const at = -eb / b2, t = Math.max(0, Math.min(1, at)), u = Math.max(1, Math.min(2, at));
    const level = Math.exp(-(e2 + t * (2 * eb + t * b2))), before = Math.exp(-(e2 + u * (2 * eb + u * b2)));
    // (zStreamInk: the foot of the nozzle's middle on the line of the fluid's way, `off` it; pulled in to `far`)
    const off = Math.sqrt(Math.max(0, e2 - at * at * b2)), share = Math.min(1, far / Math.max(off, 1e-9));
    const place = { along: share * (along - at * pace), off: share * off, found: along };
    const { brink, side } = line(place);
    if (level > 0.003) asked.push(place);
    const cover = smooth(brink - side, brink + side, level), had = smooth(brink - side, brink + side, before);
    const fresh = once
      ? Math.max(cover * smooth(STREAM_INK.whole, 1, had), Math.max(0, Math.min(1, (cover - had) / Math.max(1 - had, 1e-3))))
      : cover;
    keep *= 1 - fresh;
  }
  return { ink: 1 - keep, asked };
}

test('fluid is painted once: a side takes what is wanting of its cover, and the steps sum to the cover itself', () => {
  for (const line of [
    'float at = b2 > 1e-16 ? -eb / b2 : 0.0, t = clamp(at, 0.0, 1.0), u = clamp(at, 1.0, 2.0);',
    'float level = exp(-min(40.0, max(0.0, e2 + t * (2.0 * eb + t * b2)) * nz.x));',
    'acc.z += exp(-min(40.0, max(0.0, e2 + u * (2.0 * eb + u * b2)) * nz.x));',
    'float cover = smoothstep(brink - nz.w, brink + nz.w, acc.x);',
    'float had = (1.0 - rank.y) * smoothstep(brink - nz.w, brink + nz.w, acc.z);',
    `float fresh = max(ribbon * smoothstep(${STREAM_INK.whole.toFixed(2)}, 1.0, had), clamp((ribbon - had) / max(1.0 - had, 1e-3), 0.0, 1.0));`,
  ]) assert.ok(ZOOM_SPLAT_INK_GLSL.includes(line), line);
  const brink = 0.5, side = 0.2, line = () => ({ brink, side });
  let hardest = 0;
  for (const pace of [0.2, 0.33, 0.5, 0.8, 1, 1.6, 2.5]) for (const phase of [0, 0.13, 0.37, 0.5, 0.71, 0.94]) {
    for (let d = 0.5; d < 1.3; d += 0.02) {
      const want = smooth(brink - side, brink + side, Math.exp(-d * d));
      const got = passing({ d, pace, phase, line }).ink, plain = passing({ d, pace, phase, line, once: false }).ink;
      // Where the side is (a cover under `whole`), the sum over the steps is the cover, wherever a step found the
      // fluid; nearer the middle the fluid is laid again whole, and has its cover or more.
      if (want <= STREAM_INK.whole) assert.ok(Math.abs(got - want) < 1e-9, `pace ${pace}, phase ${phase}, ${d.toFixed(2)} radii off: ${got} for ${want}`);
      else assert.ok(got >= want - 1e-9 && got <= 1, `pace ${pace}, phase ${phase}, ${d.toFixed(2)} radii off: ${got} for ${want}`);
      hardest = Math.max(hardest, plain - want);
    }
  }
  // Laid whole at every step the same side took up to this much more than its cover, and more the slower the stream:
  // a side that hardens until it shows the texels.
  assert.ok(hardest > 0.4, String(hardest));
});

test('the line is asked where the fluid passes the nozzle, so one way past it has one line whatever step finds it', () => {
  for (const line of [
    'if (acc.x > 0.003) {',
    'float at = b2 > 1e-16 ? -dom.z / b2 : 0.0;',
    'float off = sqrt(max(0.0, dom.y - at * at * b2));',
    `vec2 place = clamp(mix(mid, uv + at * cut * backUv, min(1.0, ${STREAM_INK.far.toFixed(3)} * inversesqrt(nz.x) / max(off, 1e-9))), vec2(0.0), vec2(1.0));`,
    'float pace = length(zInkFlow(flow, place)) * sqrt(nz.x) / 60.0;',
    `nz.z = max(coarse, nz.z * (1.0 - smoothstep(${STREAM_INK.still[0].toFixed(3)}, ${STREAM_INK.still[1].toFixed(3)}, pace)));`,
    'zStreamLine(nz, cell, pace);',
    'vec4 zStreamInk(vec4 cur, inout vec2 rank, vec3 acc, vec3 dom, float b2, float cut, vec4 nz, float cell, float coarse, sampler2D flow, vec2 mid, vec2 uv, vec2 backUv, float mask, vec3 rgb, float was) {',
    // (a copy says when it comes to give most of the level, and the window keeps where it stands)
    'bool zStreamCopy(inout vec3 acc, inout vec3 dom, float e2, float eb, float b2, vec4 nz) {',
    'if (level <= dom.x) return false;',
  ]) assert.ok(ZOOM_SPLAT_INK_GLSL.includes(line), line);
  // The flow is read as a smooth surface there, by four reads (zInkFlow), in every window.
  assert.ok(ZOOM_SPLAT_INK_GLSL.includes('vec2 zInkFlow(sampler2D flow, vec2 uv) {'));
  // Fluid that goes past the nozzle is asked at its nearest place to it (0 radii along, as far off the middle as it
  // passes) in every step that can lay its ink, whatever the step's phase and however far along the step finds it.
  const level = (p) => (STREAM_INK.rise * p) / (p + STREAM_INK.half);
  for (const pace of [0.3, 0.8, 1.5, 2.5]) for (const phase of [0.05, 0.4, 0.75, 0.99]) {
    const { asked } = passing({ d: 0.3, pace, phase, line: () => ({ brink: 0.5, side: 0.2 }) });
    assert.ok(asked.length > 1, `pace ${pace}, phase ${phase}`);
    for (const place of asked) {
      assert.ok(Math.abs(place.along) < 1e-9 && Math.abs(place.off - 0.3) < 1e-9, `pace ${pace}, phase ${phase}: fluid ${place.found} radii along is asked ${place.along} along, ${place.off} off`);
    }
  }
  // A stream that slows as it leaves the nozzle (its pace halves in a radius and a half). By the pace where a step
  // finds the fluid, the line of one way past the nozzle stands at a level that depends on the step: the ink of fluid
  // 0.8 radii off the middle is there or not by the step's phase, which is a tooth to a step. By the pace where the
  // fluid passes, it is one level and one ink.
  const paceAt = (along) => 1.6 * Math.exp(-Math.max(0, along) / 2.2);
  const lineAt = (along) => { const brink = level(Math.max(STREAM_INK.pace[0], Math.min(STREAM_INK.pace[1], paceAt(along)))); return { brink, side: 0.12 * brink }; };
  const inks = (line) => [0.02, 0.2, 0.4, 0.6, 0.8, 0.98].map((phase) => passing({ d: 0.8, pace: 1.6, phase, line }).ink);
  const passed = inks((place) => lineAt(place.along)), found = inks((place) => lineAt(place.found));
  assert.ok(Math.max(...passed) - Math.min(...passed) < 1e-9, `where it passes: ${passed}`);
  assert.ok(Math.max(...found) - Math.min(...found) > 0.5, `where the step found it: ${found}`);
});

test('fluid that passes far out is held to the line of the fluid at `far`: a jet has one outline and no second band', () => {
  assert.equal(STREAM_INK.far, 1.1);
  // The level falls fastest where the pace is least: the slowest fluid there is has its line much further out than
  // fluid four times as fast.
  const level = (p) => (STREAM_INK.rise * p) / (p + STREAM_INK.half), out = (p) => Math.sqrt(Math.log(1 / level(p)));
  assert.ok(Math.abs(out(0.04) - 1.83) < 0.01 && Math.abs(out(0.16) - 1.43) < 0.01, `${out(0.04)}, ${out(0.16)}`);
  // A jet a radius and a third wide that goes a radius a step, in fluid that hardly moves: its flank.
  const paceOff = (off) => 0.04 + 0.96 * (1 - smooth(1.3, 1.5, off));
  const lineBy = (place) => { const brink = level(Math.max(STREAM_INK.pace[0], Math.min(STREAM_INK.pace[1], paceOff(place.off)))); return { brink, side: 0.08 * brink }; };
  const bandsOf = (far) => {
    // (the ink of the fluid that passes `d` radii off the middle, each at the pace of its own place; how many times
    // the ink comes back after it has gone, going out from the middle; and where it first goes)
    let inked = true, back = 0, edge = 0;
    for (let d = 0; d <= 2.2 + 1e-9; d += 0.02) {
      const ink = passing({ d, pace: Math.max(0.04, paceOff(d)), phase: 0.37, line: lineBy, far }).ink;
      if (inked && ink < 0.1) { inked = false; if (!edge) edge = d; }
      else if (!inked && ink > 0.9) { inked = true; back++; }
    }
    return { back, edge };
  };
  // Asked where it passes, however far out: the fluid of the flank stands inside a line of its own, and is a second
  // band outside the ribbon.
  const free = bandsOf(Infinity), held = bandsOf(STREAM_INK.far);
  assert.equal(free.back, 1, JSON.stringify(free));
  // Held to the line of the fluid at `far`, it is outside the jet's one outline; and the ribbon's side, which lies
  // nearer than `far`, is where it was.
  assert.equal(held.back, 0, JSON.stringify(held));
  assert.ok(Math.abs(held.edge - free.edge) < 1e-9 && held.edge > 0.7 && held.edge < STREAM_INK.far, JSON.stringify({ free, held }));
  // A place asked is never further off the middle than `far`, and lies towards where the fluid passes.
  for (const d of [0.2, 1.0, 1.1, 1.4, 2.6]) {
    const { asked } = passing({ d, pace: 0.7, phase: 0.2, line: () => ({ brink: 0.5, side: 0.2 }) });
    for (const place of asked) {
      assert.ok(Math.abs(Math.hypot(place.along, place.off) - Math.min(d, STREAM_INK.far)) < 1e-9, `${d} off: asked ${place.off} off`);
    }
  }
});

test('where a window\'s texels are few to a nozzle it lays the window\'s own soft spot, as it did: one law to a window', () => {
  assert.ok(Object.isFrozen(STREAM_INK.fine));
  assert.deepEqual([...STREAM_INK.fine], [3, 6]);
  const [few, many] = STREAM_INK.fine;
  for (const line of [
    'float zStreamCoarse(float r, float wide) {',
    `return 1.0 - smoothstep(${few.toFixed(3)}, ${many.toFixed(3)}, r / max(wide, 1e-24));`,
    'void zStreamNozzle(float r, float cell, float coarse, float b2, float gap, float late, out vec4 nz, out float cut) {',
    `nz = vec4(inv, 0.0, max(coarse, 1.0 - smoothstep(${STREAM_INK.still[0].toFixed(3)}, ${STREAM_INK.still[1].toFixed(3)}, pace)), 0.0);`,
    // (the soft spots' sum is gathered where the ink is at rest in either way, and laid as zBlendSplatInk lays it:
    // one spot a lay at the window's own rate, with no count of the time between two lays)
    'if (nz.z > 0.0) acc.y += exp(-min(40.0, e2 * nz.x));',
    'float spot = min(1.2, acc.y);',
    'float alpha = clamp(mask * mix(fresh, 1.0 - exp(-spot * zSoftRate(spot)), nz.z), 0.0, 1.0);',
    'float alpha = clamp(1.0 - exp(-wSum * effRate), 0.0, 1.0);',
  ]) assert.ok(ZOOM_SPLAT_INK_GLSL.includes(line), line);
  assert.ok(!/uInkSteps|float steps/.test(ZOOM_SPLAT_INK_GLSL + STREAM_INK_UNIFORMS));
  const coarse = (texels) => 1 - smooth(few, many, texels);
  assert.equal(coarse(few), 1);
  assert.equal(coarse(many), 0);
  for (let t = 0.5; t < 12; t += 0.25) assert.ok(coarse(t) >= coarse(t + 0.25) && coarse(t) >= 0 && coarse(t) <= 1, String(t));
  // Why these two. A ribbon's side is `rim` texels to either hand of its line, and the fastest stream the law reads
  // has its line nearest the nozzle's middle. Where the radius is `few` texels that line is nearer the middle than the
  // side is wide, and there is no ribbon to draw; where it is `many` the line is clear of its own side.
  const level = (p) => (STREAM_INK.rise * p) / (p + STREAM_INK.half), out = (p) => Math.sqrt(Math.log(1 / level(p)));
  assert.ok(out(STREAM_INK.pace[1]) * few < STREAM_INK.rim && out(STREAM_INK.pace[1]) * many > STREAM_INK.rim, `${out(STREAM_INK.pace[1])}`);
  // Counted at his screens on Sat 19 Dec 2026, in texels of the window's coarsest place: his view (∗238 on the band
  // at 9.2×) has a jet's thinner nozzle 27 texels wide on the laptop, 10.7 on the iPad and 6.8 on a phone, a ribbon on
  // each. A window that holds a whole surface has it a texel or two wide: the soft spot.
  for (const texels of [27, 10.7, 6.8]) assert.equal(coarse(texels), 0, String(texels));
  for (const texels of [1.5, 2.3, 2.4]) assert.equal(coarse(texels), 1, String(texels));
  assert.ok(coarse(3.5) > 0.9);
});

test('each window knows a stream in both ways it lays ink, and the piece\'s own picture lays it as it did', () => {
  const windows = {
    'the hyperbolic window, by passes': HYP_ZOOM_SPLAT_SHADERS, 'the hyperbolic window, by tiles': HYP_ZOOM_INK_SHADERS,
    'the flat window, by passes': ZOOM_SPLAT_SHADERS, 'the flat window, by tiles': ZOOM_INK_SHADERS,
  };
  for (const [name, shaders] of Object.entries(windows)) {
    const dye = Object.entries(shaders).filter(([, src]) => typeof src === 'string' && src.includes('zStreamInk(cur,'));
    assert.equal(dye.length, 1, `${name}: one program lays a stream's ink (${Object.keys(shaders)})`);
    const [key, src] = dye[0];
    for (const uniform of ['uniform sampler2D uInkFlow;', 'uniform float uInkGap;', 'uniform float uInkLate;']) {
      assert.equal(src.split(uniform).length, 2, `${name} ${key}: ${uniform}`);
    }
    assert.ok(src.includes('zStreamNozzle(') && /[he]StreamCopy\(acc, dom, (mid|domAt),/.test(src), `${name} ${key}: the nozzle and its copies, and the copy that gives most of the level kept`);
    // (the ink is handed the flow, where that copy stands in it and the way back in it; the flow is read smooth, never
    // by a plain read; and the way back goes by the flow at its middle, as the dye's own trace does: two smooth reads)
    const call = /zStreamInk\(cur, rank, acc, dom, cut \* cut \* back2, cut, nz, cell, coarse, uInkFlow, (.+?), uv(Now)?, backUv, /.exec(src);
    assert.ok(call, `${name} ${key}: the flow and the way back`);
    assert.ok(/^mid$|^hStreamUv\(home(Win)?, domAt\)$/.test(call[1]), `${name} ${key}: where the copy stands: ${call[1]}`);
    assert.ok(!/texture(Lod)?\(uInkFlow/.test(src), `${name} ${key}: a plain read of the flow`);
    // (one law to a window: whether its texels are many to the nozzle is asked of its coarsest texel, which on the
    // plane is any, and in the hyperbolic window the corner or the row furthest from where its chart is finest)
    const wide = /zStreamCoarse\((?:r|rEff|radius), (.+?)\);/.exec(src);
    assert.ok(wide, `${name} ${key}: whether the nozzle has a side to keep`);
    assert.equal(wide[1], name.startsWith('the flat') ? 'cell' : 'hStreamWide(resF)', `${name} ${key}`);
    assert.ok(!src.includes('uInkSteps'), `${name} ${key}`);
    assert.ok(src.split('zInkFlow(uInkFlow,').length >= 3, `${name} ${key}: the way back by the flow at its middle`);
    assert.ok(src.includes('zBlendSplatInk(cur,'), `${name} ${key}: a well's ink as it was`);
    for (const [a, b] of ['{}', '()', '[]']) assert.equal(src.split(a).length, src.split(b).length, `${name} ${key}: ${a}${b}`);
    assert.ok(!/undefined|\[object|NaN/.test(src), `${name} ${key}`);
  }
  assert.equal(STREAM_INK_UNIFORMS.split('uniform').length, 4);
  // (the hyperbolic window's characteristic coarsest texel: disc corner clamped inside r=0.60, UHP row >= 0.65*center.y
  //  so wide zoom windows never evaluate lam=25 outside the unit disc and flip abruptly from ribbon to soft spot)
  for (const shaders of [HYP_ZOOM_SPLAT_SHADERS, HYP_ZOOM_INK_SHADERS]) {
    const src = Object.values(shaders).find((v) => typeof v === 'string' && v.includes('zStreamInk(cur,'));
    assert.ok(src.includes('vec2(uWinCenter.x, max(uWinCenter.y * 0.65, uWinCenter.y - uWinHalf.y))'));
    assert.ok(src.includes('if (uWinMode == 0 && dot(corner, corner) > 0.36) corner *= 0.60 / length(corner);'));
    assert.ok(src.includes('return max(2.0 * uWinHalf.x / resF.x, 2.0 * uWinHalf.y / resF.y) * lamWin(corner, uWinMode);'));
  }
  for (const [name, src] of Object.entries({ INK_H_FS, INK_E_FS })) assert.ok(!/zStream|uInkFlow|swept/.test(src), `${name}: the piece's own ink is the soft spot`);
  // The sphere's window lays the soft spot too. Counted on Sat 19 Dec 2026: the old ink left no ribbed line in six
  // deep views of it (3.2 to 4.1 of the screen's pixels to a texel on the laptop and the iPad, 2 on a phone), a
  // ribbon made its sides steeper by 0 to 7 levels a pixel, and it made a jet's copies less alike at the scale of
  // the whole sphere (77.8 to 112.6 in a hundred on a phone, against 89.9 to 104.1).
  const sphere = Object.entries(SPHERE_ZOOM_SPLAT_SHADERS).filter(([, src]) => typeof src === 'string');
  assert.ok(sphere.length >= 2, Object.keys(SPHERE_ZOOM_SPLAT_SHADERS).join());
  // (the shared ink's functions stand in its source, as in every window's; none is called, and no flow is handed in)
  for (const [name, src] of sphere) assert.ok(!/zStreamInk\(cur|zStreamNozzle\((r|rEff|radius),|zStreamCoarse\((r|rEff|radius),|[hes]StreamCopy\(|uInkFlow|uInkGap/.test(src), `${name}: the sphere's window lays no stream`);
  assert.equal(sphere.filter(([, src]) => src.includes('zBlendSplatInk(cur,')).length, 1, 'the sphere\'s window lays the soft spot');
});

/** A surface's jets, with an offset in time or in colour where one is named. */
function jetsOf(sig, tx = '') {
  const m = makeModel(parseSignature(sig));
  tcClear();
  if (tx) tcSet({ ...tcParse(tx), sig: tcSigOf(m) });
  const d = buildFluidDomain(m);
  assert.equal(!!d.tc, !!tx, `${sig} takes ${tx}`);
  return { m, d, set: buildJets(m, d) };
}

test('a jet\'s packet says it is a stream and what colour its ink had a step before; a well\'s says neither, nor does a jet\'s on the sphere', () => {
  tcSetRetryMs(0);
  try {
    for (const [sig, tx, kind] of [['*238', '', 'H'], ['*238', 't6.3.0.0', 'H'], ['*642', '', 'H'], ['*632', '', 'E'], ['*632', 'c2.0.1.0_t2.1.0.1', 'E'], ['632', 't6.1.2', 'E'], ['*532', '', 'S'], ['532', '', 'S'], ['*432', '', 'S'], ['23i', '', 'H'], ['22f', '', 'H'],
      // (with time turned round, where some jets run their round backwards: until Tue 22 Dec 2026 theirs was read by the clock that runs on)
      ['*442', 't4.r1.0.r2', 'E'], ['*333', 't2.r0.r0.r0', 'E'], ['2222', 't2.r0.r1.0', 'E'], ['*642', 't2.r0.r0.r0', 'H']]) {
      const name = `${sig} ${tx}`.trim();
      if (tx.includes('r')) assert.ok(jetsOf(sig, tx).set.jets.some((j) => j.tback), `${name}: some run backwards`);
      const { set } = jetsOf(sig, tx), before = jetsOf(sig, tx).set, nj = set.jets.length;
      assert.equal(set.kind, kind, name);
      assert.ok(nj > 0, name);
      let changed = 0, streams = 0, others = 0;
      for (const [t, dt] of [[3.217, 1 / 60], [11.4, 1 / 60], [27.05, 1 / 120], [40.9, 1 / 30]]) {
        const now = jetPackets(set, t, dt), was = jetPackets(before, t - dt, dt);
        now.forEach((pkt, i) => {
          if (!pkt) return;
          if (i >= nj) {
            others++;
            assert.ok(pkt.inkOnly && !('stream' in pkt) && !('colorWas' in pkt), `${name}: a well at ${i}`);
            return;
          }
          streams++;
          if (kind === 'S') {
            // (the sphere's window keeps its soft spot: see the windows, above)
            assert.ok(!('stream' in pkt) && !('colorWas' in pkt) && Array.isArray(pkt.color), `${name}: jet ${i} on the sphere`);
            if (was[i] && pkt.color.some((v, c) => Math.abs(v - was[i].color[c]) > 1e-6)) changed++;
            return;
          }
          assert.equal(pkt.stream, true, `${name}: jet ${i}`);
          assert.ok(Array.isArray(pkt.colorWas) && pkt.colorWas.length === 3 && pkt.colorWas !== pkt.color, `${name}: jet ${i}`);
          for (const v of [...pkt.color, ...pkt.colorWas]) assert.ok(v >= 0 && v <= 1, `${name}: jet ${i}: ${v}`);
          // The colour a step before is the colour the jet's packet had a step before.
          if (was[i]) for (let c = 0; c < 3; c++) assert.ok(Math.abs(pkt.colorWas[c] - was[i].color[c]) < 1e-9, `${name}: jet ${i} at ${t}`);
          if (pkt.colorWas.some((v, c) => Math.abs(v - pkt.color[c]) > 1e-6)) changed++;
        });
      }
      assert.ok(streams >= nj, `${name}: ${streams} packets of ${nj} jets`);
      // Ink that turns from one tone to the other does change between steps somewhere in a round.
      assert.ok(changed > 0, `${name}: no jet's ink changed in a step`);
      if (set.wells?.length) assert.ok(others >= 0);
    }
  } finally {
    tcClear();
    tcSetRetryMs(400);
  }
});

/** A graphics card that only keeps what it is given. */
function fakeCard() {
  const gl = { UNIFORM_BUFFER: 1, DYNAMIC_DRAW: 2, sent: [], createBuffer: () => ({}), bindBuffer() {}, bufferData() {}, bindBufferBase() {}, deleteBuffer() {} };
  gl.bufferSubData = (_t, _at, data) => { gl.sent.push(data.slice()); };
  return gl;
}
/** Of every ink of a pack's draws: its colour, and what the block says of how it is laid ([radius, widest, stream, was]). */
function inksOf(gl, ink) {
  const inks = [];
  for (let i = 0; i < ink.count(); i++) {
    gl.sent.length = 0;
    ink.upload(i);
    const f = gl.sent[0], seen = new Set();
    for (let c = 0; c < ink.copiesOf(i); c++) {
      const of = f[4 * c + 3];
      if (seen.has(of)) continue;
      seen.add(of);
      inks.push({ color: Array.from(f.subarray(4 * (INK_COPIES + of), 4 * (INK_COPIES + of) + 3)), how: Array.from(f.subarray(4 * (INK_COPIES + INK_INKS + of), 4 * (INK_COPIES + INK_INKS + of) + 4)) });
    }
  }
  return inks;
}

test('the tiles carry a stream\'s mark and its change of colour beside each ink, and nothing for a well', () => {
  const q = [0, 0, 1], color = [0.3, 0.6, 0.9], colorWas = [0.35, 0.5, 0.9];
  const gl = fakeCard(), ink = createFluidInk(gl);
  ink.pack([
    { kind: 'H', copies: [{ q, v: [0, 0] }], color, colorWas, dyeRadius: 0.1, stream: true },
    { kind: 'H', copies: [{ q, v: [0, 0] }], color, dyeRadius: 0.12, stream: true },
    { kind: 'H', copies: [{ q }], color, colorWas, dyeRadius: 0.2, inkOnly: true },
  ], { kind: 'H', walls: [] });
  const [jet, first, well] = inksOf(gl, ink);
  assert.deepEqual(jet.how.slice(2), [1, Math.fround(packInkWas(color, colorWas))]);
  // (a jet's first step has no colour before it: no change)
  assert.deepEqual(first.how.slice(2), [1, 0]);
  assert.deepEqual(well.how.slice(2), [0, 0]);
  unpackInkWas(jet.how[3]).forEach((v, i) => assert.ok(Math.abs(v - (colorWas[i] - color[i])) <= INK_WAS_SPAN / 126 + 1e-9, `${i}: ${v}`));

  // On the plane too, by the surface's own symmetries.
  const flat = createFluidInk(gl);
  flat.pack([
    { kind: 'E', uv: [0.4, 0.5], v: [0, 0], color, colorWas, dyeRadius: 0.05, stream: true },
    { kind: 'E', uv: [0.6, 0.5], v: [0, 0], color, dyeRadius: 0.05, inkOnly: true },
  ], jetsOf('*632').d);
  const plane = inksOf(gl, flat);
  assert.equal(plane.length, 2);
  assert.deepEqual(plane[0].how.slice(2), [1, Math.fround(packInkWas(color, colorWas))]);
  assert.deepEqual(plane[1].how.slice(2), [0, 0]);
  tcClear();
});
