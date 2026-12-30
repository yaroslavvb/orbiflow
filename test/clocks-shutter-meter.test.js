// Clocks shutter dark-ground meter (n-1212-194952, Principle 10) and continuous blurred travel pop guard (n-1213-090452).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFidelityTracker } from '../src/fidelity.js';
import { lightIn, lightOut } from '../src/gl-math.js';
import { markMost, mirrorPen } from '../src/marks.js';
import { DEVICES } from '../tools/lib/devices.mjs';
import { overlayUploadBounds, createClocksShutter, globeExposure, copyLift, FRAG, SHEET_FRAG } from '../src/clocks-shutter-gl.js';
import { sheetOf, sphereChartGeom } from '../src/sphere-chart.js';
import { shader } from './_glsl-card.js';
import { withPage } from './support/page-of.js';
import { made } from './support/made.js';
import { uniformNamesOf } from './_gl-mock.js';

function makeCanvasFrame(w, h, bg, scrollRects, scrollRgb = [40, 175, 251]) {
  const buf = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let rgb = bg;
      for (const [x0, y0, x1, y1] of scrollRects) {
        if (x >= x0 && x < x1 && y >= y0 && y < y1) { rgb = scrollRgb; break; }
      }
      const i = 4 * (y * w + x);
      buf[i] = rgb[0]; buf[i + 1] = rgb[1]; buf[i + 2] = rgb[2]; buf[i + 3] = 255;
    }
  }
  return buf;
}

test('Principle 10: Clocks shutter turn detects dark-ground blackening (19->15 1-pass and 19->10 2-pass) and ignores steady ground (n-1212-194952)', () => {
  const W = 64, H = 64;
  const rectsRest = [[12, 12, 24, 24], [38, 36, 50, 48]];
  const rectsBlur = [[10, 12, 28, 24], [36, 36, 54, 48]];

  // 1) *532 2-pass darkening (19,19,23 -> 10,10,16): caught on entry (2d -> 2d-blur) and exit (2d-blur -> 2d)
  for (const [label, bgMove] of [['2-pass (19->10)', [10, 10, 16]], ['1-pass (19->15)', [15, 15, 20]]]) {
    let nowT = 1000;
    const tr = createFidelityTracker({ nowFn: () => nowT });
    tr.sampleCanvasPixels(makeCanvasFrame(W, H, [19, 19, 23], rectsRest), W, H, {
      t: nowT, source: 'clocks', renderPath: '2d', moving: false, stepPx: 0,
    });
    assert.equal(tr.get().pops, 0, `${label}: initial rest frame has 0 pops`);

    nowT += 100;
    tr.sampleCanvasPixels(makeCanvasFrame(W, H, bgMove, rectsBlur), W, H, {
      t: nowT, source: 'clocks', renderPath: '2d-blur', moving: true, stepPx: 20,
    });
    assert.equal(tr.get().pops, 0, `${label}: a picture that goes on is judged with the looks after it`);

    nowT += 100;
    tr.sampleCanvasPixels(makeCanvasFrame(W, H, [19, 19, 23], rectsRest), W, H, {
      t: nowT, source: 'clocks', renderPath: '2d', moving: false, stepPx: 0,
    });
    nowT += 400;
    const afterExit = tr.get();
    assert.equal(afterExit.pops, 2, `${label}: shutter entry catches dark-ground drop, and exit its restore`);
    assert.equal(afterExit.events[0].kind, 'luma-pop');
    assert.equal(afterExit.events[0].channel, 'ground-luma');
    assert.equal(afterExit.events[0].direction, 'drop');
    assert.equal(afterExit.events[1].channel, 'ground-luma');
    assert.equal(afterExit.events[1].direction, 'restore');
  }

  // 2) Mid-motion 1-pass -> 2-pass dark shift (15,15,20 -> 10,10,16) caught even during high-speed blurToBlur!
  {
    let nowT = 2000;
    const tr = createFidelityTracker({ nowFn: () => nowT });
    tr.sampleCanvasPixels(makeCanvasFrame(W, H, [15, 15, 20], rectsBlur), W, H, {
      t: nowT, source: 'clocks', renderPath: '2d-blur', moving: true, stepPx: 80,
    });
    nowT += 100;
    tr.sampleCanvasPixels(makeCanvasFrame(W, H, [10, 10, 16], rectsBlur), W, H, {
      t: nowT, source: 'clocks', renderPath: '2d-blur', moving: true, stepPx: 80,
    });
    nowT += 400;
    const g = tr.get();
    assert.equal(g.pops, 1, 'mid-motion 1-pass->2-pass dark shift is caught despite high speedPx');
    assert.equal(g.events[0].channel, 'ground-luma');
  }

  // 3) Steady dark ground [19,19,23] and steady light ground [255,255,255] across shutter turn emit 0 pops
  for (const [name, bg] of [['dark', [19, 19, 23]], ['light', [255, 255, 255]]]) {
    let nowT = 3000;
    const tr = createFidelityTracker({ nowFn: () => nowT });
    tr.sampleCanvasPixels(makeCanvasFrame(W, H, bg, rectsRest), W, H, {
      t: nowT, source: 'clocks', renderPath: '2d', moving: false, stepPx: 0,
    });
    nowT += 100;
    tr.sampleCanvasPixels(makeCanvasFrame(W, H, bg, rectsBlur), W, H, {
      t: nowT, source: 'clocks', renderPath: '2d-blur', moving: true, stepPx: 20,
    });
    nowT += 100;
    tr.sampleCanvasPixels(makeCanvasFrame(W, H, bg, rectsRest), W, H, {
      t: nowT, source: 'clocks', renderPath: '2d', moving: false, stepPx: 0,
    });
    nowT += 400;
    assert.equal(tr.get().pops, 0, `${name}: steady ground across shutter turn emits 0 pops`);
  }
});

test('Continuous blurred Clocks/Scrolls motion across large inter-probe travel does not count geometric turnover as pops, while real pops still fire (n-1213-090452)', () => {
  const W = 64, H = 64;
  const bigScroll = [[8, 8, 52, 42]];
  const smallEdge = [[50, 50, 60, 60]];

  // 1) Spaced probes (100 ms apart) during fast blurred rotation (speedPx=60 -> 360 px travel): 0 false pops
  {
    let nowT = 4000;
    const tr = createFidelityTracker({ nowFn: () => nowT });
    for (let i = 0; i < 6; i++) {
      const rects = i % 2 === 0 ? bigScroll : smallEdge;
      tr.sampleCanvasPixels(makeCanvasFrame(W, H, [19, 19, 23], rects), W, H, {
        t: nowT, source: 'clocks', renderPath: '2d-blur', moving: true, stepPx: 60,
      });
      nowT += 100;
    }
    nowT += 400;
    assert.equal(tr.get().pops, 0, 'fast continuous blurred rotation of 2-scroll surface emits 0 false pops');
  }

  // 2) Adjacent-frame pop (dtMs=16 ms) or abrupt blank-pop STILL fires even at high speedPx
  {
    let nowT = 5000;
    const tr = createFidelityTracker({ nowFn: () => nowT });
    tr.sampleCanvasPixels(makeCanvasFrame(W, H, [19, 19, 23], bigScroll), W, H, {
      t: nowT, source: 'clocks', renderPath: '2d-blur', moving: true, stepPx: 60,
    });
    nowT += 100;
    tr.sampleCanvasPixels(makeCanvasFrame(W, H, [0, 0, 0], []), W, H, {
      t: nowT, source: 'clocks', renderPath: '2d-blur', moving: true, stepPx: 60,
    });
    nowT += 400;
    assert.equal(tr.get().pops, 1, 'abrupt blank frame still fires during fast blurred motion');
    assert.equal(tr.get().events[0].kind, 'blank-pop');
  }
});

test('clocks-shutter-gl uses exact inverse SHUTTER_LIGHT_GLSL (lightIn/lightOut) with 0-LSB round-trip across 0..255 in 1-pass and 2-pass (n-1212-194952)', () => {
  const src = readFileSync(new URL('../src/clocks-shutter-gl.js', import.meta.url), 'utf8');
  assert.ok(src.includes('SHUTTER_LIGHT_GLSL'), 'imports and embeds SHUTTER_LIGHT_GLSL from gl-utils.js');
  assert.ok(src.includes('lightIn(c.rgb)') && src.includes('lightOut(c.rgb)'), 'light()/stored() use the matched inverse pair');
  assert.ok(!src.includes('1.055 * pow('), 'no mismatched power-without-toe decode remains');
  for (let b = 0; b <= 255; b++) {
    const p1 = Math.round(255 * Math.max(0, Math.min(1, lightOut(lightIn(b / 255)))));
    const p2 = Math.round(255 * Math.max(0, Math.min(1, lightOut(lightIn(p1 / 255)))));
    assert.equal(p1, b, `1-pass sRGB byte ${b} round-trips bit-exact (got ${p1})`);
    assert.equal(p2, b, `2-pass sRGB byte ${b} round-trips bit-exact (got ${p2})`);
  }
});

/** A card that answers whatever it is asked, and keeps of every draw what it read, what it wrote into, what the shader was told, and the samplers for whose sake a true card refuses it: they point at the picture that is drawn into. (`old`: a WebGL1.) */
function recordingCard(old = false) {
  const draws = [], told = {}, bound = {}, units = [];
  let unit = 0;
  const own = {
    isContextLost: () => false, getExtension: () => null, getAttribLocation: () => 0, getUniformLocation: (_p, name) => name,
    createTexture: () => ({}), createFramebuffer: () => ({}), createShader: () => ({}), createProgram: () => ({ names: [] }),
    shaderSource(sh, src) { sh.names = uniformNamesOf(src); }, attachShader(p, sh) { p.names.push(...sh.names); },
    getProgramParameter: (p, what) => (what === 'ACTIVE_UNIFORMS' ? p.names.length : true), getActiveUniform: (p, i) => ({ name: p.names[i] }),
    activeTexture(name) { unit = Number(name.slice(7)); }, bindTexture(_t, tex) { bound.tex = units[unit] = tex; }, bindFramebuffer(_t, fbo) { bound.fbo = fbo; bound.clear = false; }, clear() { bound.clear = true; },
    texImage2D(_t, _l, kind, w, h) { bound.tex.kind = kind; bound.tex.size = [w, h]; }, texStorage2D(_t, _l, kind) { bound.tex.kind = kind; },
    framebufferTexture2D(_t, _a, _k, tex) { bound.fbo.tex = tex; },
    uniform1i(name, v) { told[name] = v; }, uniform1f(name, v) { told[name] = v; },
    drawArrays() { draws.push({ read: bound.tex.kind, into: bound.fbo ? bound.fbo.tex.kind : 'the canvas', size: bound.fbo && bound.fbo.tex.size, clear: bound.clear, refusedFor: ['uTex', 'uSharp'].filter((name) => bound.fbo && units[told[name] ?? 0] === bound.fbo.tex), ...told }); },
  };
  if (old) own.createVertexArray = undefined;
  const gl = new Proxy(own, { get: (o, k) => (k in o ? o[k] : /^[A-Z0-9_]+$/.test(String(k)) ? k : () => ({})) });
  return { gl, draws };
}

test('between two pixels of its picture the shutter reads the mean of their light, in a short turn and in a long one', async (t) => {
  const before = globalThis.document;
  t.after(() => { if (before === undefined) delete globalThis.document; else globalThis.document = before; });
  const shutterOn = async (old) => {
    const card = recordingCard(old);
    globalThis.document = { createElement: () => ({ setAttribute() {}, addEventListener() {}, remove() {}, getContext: (kind) => (old && kind === 'webgl2' ? null : card.gl) }) };
    const shutter = createClocksShutter({ parentElement: { insertBefore() {} } });
    assert.equal(await made(shutter.prepare), true);
    return { ...card, turn(o) { card.draws.length = 0; assert.equal(shutter.blur({ src: { width: 2752, height: 1788 }, W: 1376, H: 894, geom: [688, 447, 400], axis: [0, 1, 0], ...o }), true); return card.draws; } };
  };
  const pad = await shutterOn(false);
  for (const mode of [0, 1, 2, 3, 4, 5]) for (const [taps, passes] of [[8, 1], [64, 2]]) for (const paintMesh of [undefined, () => true]) {
    const [laid, ...exposed] = pad.turn({ mode, taps, angle: 0.004 * taps, slide: [taps, 0], paintMesh }), of = `chart ${mode}, ${taps} moments${paintMesh ? ', a mesh' : ''}`;
    assert.deepEqual([laid.uMode, laid.into, laid.size], [-3, 'SRGB8_ALPHA8', [2752, 1788]], `${of}: the picture once more, as light, at its own size`);
    assert.equal(exposed.length, passes, of);
    for (const draw of exposed) assert.deepEqual([draw.uMode, draw.uLit, draw.read], [mode, 1, 'SRGB8_ALPHA8'], `${of}, pass ${draw.uPass}`);
    if (passes === 2) assert.deepEqual([exposed[0].into, exposed[0].size], ['SRGB8_ALPHA8', [1376, 894]], `${of}: a short exposure is light too`);
    for (const draw of [laid, ...exposed]) assert.equal(draw.clear, true, `${of}: a picture painted whole is cleared first, or the card fetches the one it covers`);
  }
  // (a WebGL1 has no such picture: there it is read as the screen has it, and put into light after)
  const oldCard = await shutterOn(true);
  for (const taps of [8, 64]) assert.deepEqual(oldCard.turn({ mode: 0, taps, angle: 0.004 * taps }).map((d) => [d.uMode, d.uLit, d.read, d.into]), [[0, 0, 'RGBA', 'the canvas']]);
});

test('however long a zoom runs, no picture is drawn into while a sampler points at it: a card refuses that, and the pane goes black', async (t) => {
  // (from 24 Dec 2026, 19:17, to the next day the second picture of a quick zoom on a ball was refused, and half of its pictures were black)
  const before = globalThis.document;
  t.after(() => { if (before === undefined) delete globalThis.document; else globalThis.document = before; });
  const card = recordingCard();
  globalThis.document = { createElement: () => ({ setAttribute() {}, addEventListener() {}, remove() {}, getContext: () => card.gl }) };
  const shutter = createClocksShutter({ parentElement: { insertBefore() {} } });
  assert.equal(await made(shutter.prepare), true);
  const zoom = { taps: 64, angle: 0.1, grown: 0.4, slide: [30, 10] }, turn = { taps: 64, angle: 0.3 };
  for (const mode of [0, 1, 2, 3, 4, 5]) for (const paintMesh of [undefined, () => true]) for (const step of [zoom, zoom, { ...zoom, taps: 8 }, zoom, turn, zoom]) {
    card.draws.length = 0;
    shutter.blur({ src: { width: 2752, height: 1788 }, W: 1376, H: 894, geom: [688, 447, 400], axis: [0, 1, 0], mode, paintMesh, ...step });
    assert.ok(card.draws.length > 1);
    for (const draw of card.draws) assert.deepEqual(draw.refusedFor, [], `chart ${mode}${paintMesh ? ', a mesh' : ''}, ${step.taps} moments, ${step.grown ? 'a zoom' : 'a turn'}: the draw ${draw.uMode}, pass ${draw.uPass}`);
  }
});

// (found before the release of Sun 27 Dec 2026: just past the edge of a ball the sharp picture was left as it stands, and as the ball grew the soft pixels of its edge stood there bright, a dotted line round the Clocks,
//  where the ball had not come to before. The sharp outline had lain over them)
test('hard by the outside of a ball that grows there is a moment of its soft edge, and the ground for the rest', () => {
  // (the program in the words that the tests' card reads)
  const program = shader(`#version 300 es\n${FRAG.replace('varying vec2 vUv;', 'in vec2 vUv;\nout vec4 shown;').replaceAll('texture2D', 'texture').replaceAll('gl_FragColor', 'shown')}`);
  const W = 400, H = 300, R = 100, GROUND = 0.02, middle = [200, 150], covered = (d) => Math.min(1, Math.max(0, R + 1 - d));
  const picture = (uv) => { const c = covered(Math.hypot(uv[0] * W - middle[0], uv[1] * H - middle[1])), l = GROUND + c * (1 - GROUND); return [l, l, l, 1]; };
  for (const uMode of [0, 3, 4]) for (const [grown, uPast] of [[0.04, 0], [0.12, 0], [0.04, 1.4]]) {
    program.set({ uMode, uPast, uSize: [W, H], uGeom: [...middle, R], uAxis: [0, 1, 0], uAngle: 0, uSlide: [0, 0], uGrown: grown, uGrownAll: grown, uTaps: 48, uPass: 0, uPixels: [2 * W, 2 * H], uSoft: 0, uLit: 1, uTex: picture, uSharp: picture });
    for (const d of [0.3, 0.6, 0.9, 1.6]) for (const a of [0.2, 1.9, 4]) {
      const at = [middle[0] + (R + d) * Math.cos(a), middle[1] + (R + d) * Math.sin(a)], is = lightIn(program.run({ vUv: [at[0] / W, at[1] / H] }).shown[0]);
      let want = 0; for (let i = 0; i < 400; i++) want += (GROUND + covered((R + d) * Math.exp((grown * (i + 0.5)) / 400)) * (1 - GROUND)) / 400;
      assert.ok(Math.abs(is - want) < 0.03, `chart ${uMode}, ${(R * grown).toFixed(0)} px larger, ${d} px outside: ${is.toFixed(3)} of white, and the mean of its way has ${want.toFixed(3)}, where the sharp picture has ${(GROUND + covered(R + d) * (1 - GROUND)).toFixed(3)}`);
    }
  }
});

// (a ball turned on a flat sheet goes the faster on it the nearer to a knot, and without end. With as many moments as the way of its middle asks twice over the outline of a scroll at a knot of Lee's triangle stood there many times side by side)
test('toward a knot of a sheet the turned ball has as many moments as its way there asks for, and elsewhere no more than it had', async (t) => {
  const before = globalThis.document;
  t.after(() => { if (before === undefined) delete globalThis.document; else globalThis.document = before; });
  const card = recordingCard();
  globalThis.document = { createElement: () => ({ setAttribute() {}, addEventListener() {}, remove() {}, getContext: () => card.gl }) };
  const shutter = createClocksShutter({ parentElement: { insertBefore() {} } });
  assert.equal(await made(() => shutter.prepare(null, 'lee') && shutter.turnsOnSheet()), true);
  const W = 900, H = 640, pan = [0.4, -0.3], G = sphereChartGeom('lee', W, H, pan, 1), S = sheetOf('lee'), k = [0, 0, 1], picksOf = (n) => Array.from({ length: n }, (_, i) => (i * 0.618034) % 1);
  // (thin bright circles on the ball about an axis, as thin as the outline of a scroll; and the ball turned back by `a` about its own)
  const axis = [0.302, 0.503, 0.81], lightAt = (p) => { const a = Math.acos(Math.max(-1, Math.min(1, p[0] * axis[0] + p[1] * axis[1] + p[2] * axis[2]))); return Math.abs(((a / 0.09) % 1) - 0.5) * 0.09 < 0.006 ? 1 : 0.02; }, back = ([x, y, z], a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z];
  const onBall = (x, y) => S.toBall((x - G.cx) / G.S - pan[0], (G.cy - y) / G.S - pan[1]), picture = (uv) => { const l = lightAt(onBall(uv[0] * W, uv[1] * H)); return [l, l, l, 1]; };
  const knots = S.knots.map((q) => S.fromBall(q, [0, 0])).map(([u, v]) => [G.cx + G.S * (u + pan[0]), G.cy - G.S * (v + pan[1])]).filter(([x, y]) => x > 60 && x < W - 60 && y > 60 && y < H - 60);
  assert.ok(knots.length > 0);
  for (const px of [6, 14]) {
    const angle = px / G.originScale, taps = Math.ceil((2 * px) / 0.75), { groups, inner } = globeExposure(taps);
    card.draws.length = 0;
    assert.equal(shutter.blur({ src: { width: 2 * W, height: 2 * H }, W, H, geom: [G.cx, G.cy, G.S], axis: k, angle, taps, mode: 2, sheet: { chart: G.chartId, pan } }), true);
    const [brief, all] = card.draws.filter((d) => d.uMode === undefined || d.uPass !== undefined).slice(-2).map((d) => [d.uPass, d.uTaps]);
    assert.deepEqual([brief[0], all], [1, [2, groups]], 'the short exposures, and as many of them collected as before');
    const passes = (moments) => {
      const program = (part, more) => { const sh = shader(SHEET_FRAG); sh.set({ uChart: G.chartId, uPan: pan, uSize: [W, H], uGeom: [G.cx, G.cy, G.S], uAxis: k, uAngle: angle * part, uGrown: 0, uSlide: [0, 0], uSharp: picture, uSoft: 0, uDstInv: [1 / W, 1 / H], ...more }); return sh; };
      const short = program(1 / groups, { uPass: 1, uTaps: moments, uTex: picture }), whole = program(1, { uPass: 2, uTaps: groups, uTex: (uv) => short.run({ gl_FragCoord: [uv[0] * W, uv[1] * H, 0, 1] }).o });
      return (x, y) => whole.run({ gl_FragCoord: [x, H - y, 0, 1] }).o[0];
    };
    const is = passes(brief[1]), few = passes(inner), off = (list) => { let a = 0, b = 0; for (const [x, y] of list) { let sum = 0; for (let i = 0; i < 400; i++) sum += lightAt(back(onBall(x, y), (angle * (i + 0.5)) / 400)) / 400; const want = lightOut(sum); a += (is(x, y) - want) ** 2; b += (few(x, y) - want) ** 2; } return [a, b].map((v) => 100 * Math.sqrt(v / list.length)); };
    const [near, nearFew] = off(picksOf(160).map((u, i) => { const [x, y] = knots[i % knots.length], r = 3 + 37 * u, a = 2.4 * i; return [x + r * Math.cos(a), y + r * Math.sin(a)]; })), [far, farFew] = off(picksOf(120).map((u, i) => [40 + 820 * u, 40 + 560 * ((i * 0.414214) % 1)]));
    assert.ok(near < 1 && near < 0.8 * nearFew && Math.abs(far - farFew) < 0.2, `${px} px a picture, by the knots ${near.toFixed(2)} % of white off the mean, with ${inner} moments to a short exposure ${nearFew.toFixed(2)}; elsewhere ${far.toFixed(2)} and ${farFew.toFixed(2)}`);
  }
});

test('a pop of the ground is one that the barest cells of a look show too: exposed, the marks go over more of it than they do at rest (n-1223-125114)', () => {
  // a look of 32 cells a side over the page's dark ground: at rest every second column has a mirror's line in it, and in a turn nine in ten have a part of one
  const look = (lined, ground = 19) => Uint8Array.from({ length: 4 * 32 * 32 }, (_, i) => (i % 4 === 3 ? 255 : ground + (lined((i >> 2) % 32) ? 7 : 0)));
  const second = (x) => x % 2, nineInTen = (x) => x % 10;
  for (const [what, turning, pops] of [['the marks in a blur', look(nineInTen), 0], ['a ground that went darker under them', look(second, 14), 2]]) {
    let t = 1000;
    const tr = createFidelityTracker({ nowFn: () => t });
    for (const [pixels, renderPath] of [[look(second), '2d'], [turning, '2d-blur'], [look(second), '2d']]) {
      tr.sampleCanvasPixels(pixels, 32, 32, { t, source: 'clocks', renderPath, moving: renderPath !== '2d', stepPx: renderPath === '2d' ? 0 : 12 });
      t += 100;
    }
    t += 400;                                                                // (a picture that goes on is judged with the looks after it)
    assert.deepEqual(tr.get().events.map((e) => e.channel), Array(pops).fill('ground-luma'), what);
  }
});

test('the first looks of a swipe see other scrolls at the limb of the ball, and that is no pop; seen in a picture that hardly moved it is one (n-1223-125114)', () => {
  // (a look of 32 cells a side at a ball that fills it: a scroll's light in so much of the ring next to the limb)
  const look = (share) => Uint8Array.from({ length: 4 * 32 * 32 }, (_, i) => {
    const x = ((i >> 2) % 32) - 15.5, y = (i >> 7) - 15.5, q = Math.hypot(x, y) / (0.47 * 32);
    return (q >= 0.7 && q <= 0.98 && Math.atan2(y, x) + Math.PI < 2 * Math.PI * share ? [40, 175, 251, 255] : [19, 19, 23, 255])[i % 4];
  });
  for (const [what, was, is, pops] of [['a swipe as it begins, 80 px between the looks', 9, 31, 0], ['a slow hand, 20 px', 5, 5, 1]]) {
    let t = 1000;
    const tr = createFidelityTracker({ nowFn: () => t });
    for (const [share, stepPx] of [[0.3, was], [0.22, is]]) {
      tr.sampleCanvasPixels(look(share), 32, 32, { t, source: 'scrolls', renderPath: '2d-blur', moving: true, stepPx, speedPx: stepPx, discMask: [0.47, 0.47] });
      t += 67;
    }
    t += 400;
    assert.equal(tr.pops(), pops, `${what}: ${tr.get().events.map((e) => e.kind)}`);
  }
});

test('overlayUploadBounds crops circular sphere charts and downsamples >1.2 MP HiDPI overlays while preserving small/1x canvases (n-1212-195231)', () => {
  // 1) Full-bleed laptop (1705x1082 @ 2x = 3410x2164), *532 globe z=0.92 (Rpx=490): cropped + 1x CSS px
  const globe = overlayUploadBounds(0, 1705, 1082, 3410, 2164, [852.5, 541, 490]);
  assert.ok(globe && !globe.full);
  assert.ok(globe.sw < 2100 && globe.sh < 2100, `globe crop bounded around diameter (${globe.sw}x${globe.sh})`);
  assert.ok(globe.tw <= 1050 && globe.th <= 1050, `globe upload downsampled to ~1x CSS px (${globe.tw}x${globe.th})`);
  assert.ok(globe.tw * globe.th < 0.2 * 3410 * 2164, 'cuts upload pixel count >5x on full-bleed retina laptop');

  // 2) Same circular cropping for projdisc (mode 3) and lambert (mode 4)
  for (const mode of [3, 4]) {
    const b = overlayUploadBounds(mode, 1705, 1082, 3410, 2164, [852.5, 541, 460]);
    assert.ok(b && !b.full && b.x0 > 500 && b.tw < 1000, `mode ${mode} crops to disc and downsamples`);
  }

  // 3) Zoomed-in globe (Rpx > W/2) clamps cleanly to viewport [0, w] x [0, h] and downsamples to 1x CSS px
  const zoomed = overlayUploadBounds(0, 1705, 1082, 3410, 2164, [852.5, 541, 1400]);
  assert.deepEqual([zoomed.x0, zoomed.y0, zoomed.sw, zoomed.sh], [0, 0, 3410, 2164]);
  assert.deepEqual([zoomed.tw, zoomed.th], [1705, 1082]);

  // 4) Unbounded stereo (mode 1) and peirce (mode 2) keep full viewport and downsample >1.2 MP HiDPI to 1x CSS px
  for (const mode of [1, 2]) {
    const b = overlayUploadBounds(mode, 1705, 1082, 3410, 2164, [852.5, 541, 450]);
    assert.deepEqual([b.x0, b.y0, b.sw, b.sh, b.tw, b.th], [0, 0, 3410, 2164, 1705, 1082], `mode ${mode} full viewport 1x CSS`);
  }

  // 5) Small phone or 1x DPR canvas (<= 1.2 MP) stays 1:1 with no downsampling
  const small = overlayUploadBounds(1, 448, 448, 896, 896, [224, 224, 200]);
  assert.equal(small.full, true);
  assert.deepEqual([small.tw, small.th], [896, 896]);

  // 6) Completely offscreen globe returns null
  assert.equal(overlayUploadBounds(0, 1705, 1082, 3410, 2164, [-5000, 541, 200]), null);
});

test('clocks-shutter-gl reuses overlayTex via texSubImage2D and restores full viewport after bounded overlay composite (n-1212-195231)', async (t) => {
  const viewports = [];
  const uploads = { full: 0, sub: 0 }, lifts = [];
  const drawCalls = [];
  const gl = {
    canvas: null, FRAMEBUFFER_COMPLETE: 1, FRAMEBUFFER: 2, TEXTURE_2D: 3, TEXTURE0: 4,
    TEXTURE_MIN_FILTER: 5, TEXTURE_MAG_FILTER: 6, TEXTURE_WRAP_S: 7, TEXTURE_WRAP_T: 8,
    LINEAR: 9, CLAMP_TO_EDGE: 10, RGBA: 11, RGBA8: 12, UNSIGNED_BYTE: 13,
    ARRAY_BUFFER: 14, STATIC_DRAW: 15, FLOAT: 16, BLEND: 17, ONE: 18, ONE_MINUS_SRC_ALPHA: 19,
    TRIANGLES: 20, COLOR_ATTACHMENT0: 21, VERTEX_SHADER: 22, FRAGMENT_SHADER: 23, LINK_STATUS: 24,
    UNPACK_FLIP_Y_WEBGL: 25, UNPACK_PREMULTIPLY_ALPHA_WEBGL: 26,
    createProgram: () => ({}), createShader: () => ({}), createBuffer: () => ({}),
    createTexture: () => ({}), createVertexArray: () => ({}), createFramebuffer: () => ({}),
    shaderSource() {}, compileShader() {}, attachShader() {}, bindAttribLocation() {}, deleteShader() {}, deleteProgram() {},
    linkProgram() {}, getProgramParameter: () => true, getActiveUniform: () => ({ name: 'uLift' }), getUniformLocation: (_p, name) => name, getAttribLocation: () => 0,
    texStorage2D() {}, deleteTexture() {}, deleteFramebuffer() {},
    bindBuffer() {}, bufferData() {}, enableVertexAttribArray() {}, vertexAttribPointer() {},
    bindFramebuffer() {}, checkFramebufferStatus: () => 1, framebufferTexture2D() {},
    bindTexture() {}, texParameteri() {}, useProgram() {}, activeTexture() {}, pixelStorei() {},
    enable() {}, disable() {}, blendFunc() {}, clearColor() {}, clear() {}, uniform1i() {}, uniform1f(at, v) { if (at === 'uLift') lifts.push(v); }, uniform2f() {}, uniform3f() {}, uniform4f() {},
    viewport(x, y, w, h) { viewports.push([x, y, w, h]); },
    texImage2D(_t, _l, _if, _w, _h, _b, _f, _ty, data) { if (data !== null) uploads.full++; },
    texSubImage2D() { uploads.sub++; },
    drawArrays() { drawCalls.push(viewports.at(-1)); },
  };
  const glCv = Object.assign(new EventTarget(), { width: 0, height: 0, setAttribute() {}, remove() {}, getContext: () => gl });
  gl.canvas = glCv;
  const ovDraws = [];
  const ovCtx = { globalCompositeOperation: 'source-over', drawImage(...a) { ovDraws.push(a); } };
  const ovCv = { tagName: 'CANVAS', width: 0, height: 0, getContext: () => ovCtx };
  let canvases = 0;
  const origDoc = globalThis.document;
  t.after(() => { if (origDoc === undefined) delete globalThis.document; else globalThis.document = origDoc; });
  globalThis.document = { createElement: () => (++canvases === 1 ? glCv : ovCv) };

  const under = { parentElement: { insertBefore() {} } };
  const shutter = createClocksShutter(under);
  assert.equal(await made(shutter.prepare), true);
  uploads.full = drawCalls.length = 0;
  const srcOverlay = { tagName: 'CANVAS', width: 3410, height: 2164 };
  const opts = {
    src: { width: 3410, height: 2164 }, W: 1705, H: 1082, mode: 0, geom: [852.5, 541, 490],
    axis: [0, 1, 0], angle: 0.05, taps: 12, soft: 0,
    paintMesh: () => true, overlay: srcOverlay,
  };
  assert.equal(shutter.blur(opts), true);
  assert.equal(shutter.blur(opts), true);
  const exp = overlayUploadBounds(0, 1705, 1082, 3410, 2164, [852.5, 541, 490]);
  assert.equal(ovDraws.length, 2, 'copies bounded region into scratch overlay canvas on both frames');
  assert.equal(ovCv.width, exp.tw); assert.equal(ovCv.height, exp.th);
  assert.deepEqual([exp.tw, exp.th], [997, 996]);
  assert.equal(uploads.full, 1, 'allocates overlayTex once on first frame');
  assert.equal(uploads.sub, 1, 'updates overlayTex via texSubImage2D on second frame');
  // Overlay composite draw uses bounded viewport; subsequent shutter pass restores full [0,0,3410,2164] viewport
  assert.deepEqual(drawCalls[0], [exp.x0, exp.y0, exp.sw, exp.sh]);
  assert.deepEqual(drawCalls[0], [708, 86, 1994, 1992]);
  assert.deepEqual(drawCalls[1], [0, 0, 3410, 2164]);
  // The copy is laid as light over a dark page alone, and only where it was brought down.
  shutter.blur({ ...opts, dark: true });
  shutter.blur({ ...opts, dark: true, src: { width: 896, height: 896 }, W: 448, H: 448, mode: 1, geom: [224, 224, 200], overlay: { tagName: 'CANVAS', width: 896, height: 896 } });
  assert.deepEqual(lifts, [1, 1, copyLift(markMost(1705, 1082)), 1]);
});

test("a mirror's line has the light of the rest in the shutter's copy of the marks, by night and by day", () => {
  // one row of pixels across a line, `wide` px, at rest at two pixels to a CSS pixel, and as the copy has it: the mean of
  // two and two, read between its pixels, and laid over the ground with the shader's power
  const lineIn = (wide, ink, alpha, ground, lift) => {
    let rest = 0, copied = 0;
    const seen = (a) => lightIn(a * ink + (1 - a) * ground) - lightIn(ground);
    for (let at = 20; at < 22; at += 0.05) {
      const full = Array.from({ length: 44 }, (_, i) => alpha * Math.max(0, Math.min(i + 1, at + 2 * wide) - Math.max(i, at))), half = Array.from({ length: 22 }, (_, i) => (full[2 * i] + full[2 * i + 1]) / 2);
      for (let i = 2; i < 42; i++) {
        const u = (i + 0.5) / 2 - 0.5, j = Math.floor(u);
        rest += seen(full[i]);
        copied += seen(1 - (1 - (half[j] * (1 - u + j) + half[j + 1] * (u - j))) ** lift);
      }
    }
    return copied / rest;
  };
  const night = [0.87, 0.44, 0.078], day = [0.25, 0.4, 0.97];          // (marks.js, MIRROR_INK over a print, on the page's own grounds)
  // (1.1 px, as they were until Mon 28 Dec 2026, and as wide as they are at each of his screens and in the window that he spoke from: with one power for all of them the wide ones had a quarter more light in motion than at rest)
  const pens = new Set([...DEVICES.map(({ viewport: v }) => [v.width, v.height]), [2560, 1440], [2020, 1387]].map((s) => markMost(...s)));
  assert.ok(lineIn(1.1, ...night, 1) < 0.75, `as it was: ${lineIn(1.1, ...night, 1).toFixed(2)}`); assert.ok(pens.size > 3);
  for (const most of [5, ...pens]) {
    const wide = mirrorPen(true, most), is = lineIn(wide, ...night, copyLift(most)), day1 = lineIn(wide, ...day, 1);
    assert.ok(Math.abs(is - 1) < 0.05, `by night, ${wide.toFixed(2)} px wide: ${is.toFixed(2)}`);
    assert.ok(Math.abs(day1 - 1) < 0.1, `by day, as it is, ${wide.toFixed(2)} px wide: ${day1.toFixed(2)}`);
  }
});

test('mr-05: clocks-ball-gl reports renderPath clocks-ball-gl (not 2d-blur), ignores late-frame rotational pops on moving ball, and still catches forced quality steps (n-1213-091017)', async () => {
  const W = 64, H = 64;
  const sideA = [[6, 10, 28, 54]];

  // 1) A ball that turns brings its scrolls in at one side and takes them out at the other: a picture that comes late turns
  //    it further, and is no pop. (Until Thu 24 Dec 2026 two pictures took turns here, which is a flicker: 1b.)
  {
    let nowT = 6000, turned = 0;
    const tr = createFidelityTracker({ nowFn: () => nowT });
    for (let i = 0; i < 24; i++) {
      const late = i % 3 === 2, px = late ? 28 : 14;
      nowT += late ? 33 : 17; turned += px / 4;
      const rects = [0, 1, 2].map((k) => { const x = Math.round(turned + 34 * k) % 102 - 38; return [Math.max(0, x), 10 + 6 * k, Math.min(W, x + 22), 54 - 4 * k]; }).filter((r) => r[2] > r[0]);
      tr.sampleCanvasPixels(makeCanvasFrame(W, H, [23, 34, 32], rects), W, H, {
        t: nowT, source: 'clocks', renderPath: 'clocks-ball-gl', moving: true, stepPx: px,
      });
    }
    nowT += 400;
    assert.deepEqual(tr.get().events, [], 'late frames of a turning ball are no pops');
  }

  // 1b) Two pictures that take turns while the ball hardly turns are a flicker, late or not
  {
    let nowT = 6500;
    const tr = createFidelityTracker({ nowFn: () => nowT });
    for (let i = 0; i < 12; i++) {
      nowT += 17;
      tr.sampleCanvasPixels(makeCanvasFrame(W, H, [23, 34, 32], i % 2 ? [[2, 6, 32, 58]] : sideA), W, H, {
        t: nowT, source: 'clocks', renderPath: 'clocks-ball-gl', moving: true, stepPx: 2,
      });
    }
    nowT += 400;
    assert.ok(tr.get().pops >= 1, 'a flicker of two pictures is counted');
  }

  // 2) Forced quality step (quality-switch / lodChanged / drsChanged) on late clocks-ball-gl STILL fires
  {
    let nowT = 7000;
    const tr = createFidelityTracker({ nowFn: () => nowT });
    tr.sampleCanvasPixels(makeCanvasFrame(W, H, [23, 34, 32], sideA), W, H, {
      t: nowT, source: 'clocks', renderPath: 'clocks-ball-gl', moving: true, stepPx: 14,
    });
    nowT += 40;
    tr.sampleCanvasPixels(makeCanvasFrame(W, H, [23, 34, 32], sideA), W, H, {
      t: nowT, source: 'clocks', renderPath: 'clocks-ball-gl', moving: true, stepPx: 14,
    });
    nowT += 48;
    tr.sampleCanvasPixels(makeCanvasFrame(W, H, [23, 34, 32], [[4, 4, 60, 60]], [180, 230, 255]), W, H, {
      t: nowT, source: 'clocks', renderPath: 'clocks-ball-gl', moving: true, stepPx: 14,
      lodChanged: true, causeHint: 'quality-switch',
    });
    nowT += 400;
    assert.equal(tr.get().pops, 1, 'forced quality step on clocks-ball-gl is still caught on a late frame');
    assert.equal(tr.get().events[0].kind, 'quality-switch');
  }

  // 3) page-fidelity resolves clocks-ball-gl from getClocksView().getGpuMetrics().source even if disc.renderPath() says 2d-blur
  {
    const { createPageFidelity } = await import('../src/page-fidelity.js');
    const seenPaths = [];
    let scheduled = null;
    const pf = createPageFidelity(withPage({
      rootEl: { classList: { toggle() {}, add() {} } },
      fpsCanvas: { getContext: () => ({ setTransform() {}, clearRect() {}, fillText() {}, measureText: () => ({ width: 0 }), beginPath() {}, arc() {}, stroke() {}, fill() {} }) },
      c2El: { width: 800, height: 800 }, c3El: null, isDark: () => true,
      getModel: () => ({ kind: 'E', st: { view: [1, 0, 0, 0, 1, 0, 0, 0, 1] } }),
      getPrint: () => ({ kind: 'clocks' }),
      getDisc: () => ({
        renderPath: () => '2d-blur', blurInfo: () => ({ blurActive: true }),
        lodState: () => ({ scale: 1, ppt: 1, renderPath: '2d-blur' }), lodInfo: () => ({ drsScale: 1, patScale: 1 }),
        holding: () => false, moving: () => true, rect: () => ({ width: 800, height: 800 }), clearGlFrameDrawn() {},
        isGlActive: () => true, kickGlProbe(meta) { scheduled = meta; seenPaths.push(meta.renderPath); },
      }),
      getFluid: () => null,
      getChainGl: () => null,
      getClocksView: () => ({ getGpuMetrics: () => ({ source: 'clocks-ball-gl' }) }),
      getMotionPacer: () => ({ hz: () => 60, div: () => 1 }),
      getStage: () => null, getPaneBridge: () => ({ on: false, getGl: () => null }), getPane: () => null,
      getPlayCtrl: () => ({ getPlay: () => ({ kind: 'go' }) }),
      getFluidInitStats: () => null,
      getFstate: () => ({ didMove: true, drewNonFluid2: true, end: {} }),
      getLodGov: () => ({}),
      getGlide: () => null, getPendingSlide: () => null, getSlideUntil: () => 0,
      getSlideSettleFrames: () => 0, decSlideSettleFrames() {},
      getFrameDrawCount: () => 1, getLastFrameBlurred: () => true, getLastWheelAt: () => 0,
      isInTick: () => false, isShown2: () => true, isShown3: () => false,
      fluidy: () => false, activeChart: () => 'riemann', isRosette: () => false,
      getPatZoom: () => 1, getUhpAngle: () => 0, getRiemannView: () => ({ q: [0, 0, 0, 1] }),
      getTimes: () => ({}), fitMain: () => 400, request() {},
      onKnobsRefresh() {}, onTierInvalidate() {},
    }));
    const origSample = pf.fidelity.sampleMetrics.bind(pf.fidelity);
    pf.fidelity.sampleMetrics = (o, e) => origSample(o, e);
    pf.meter.maybeScheduleNonFluidProbe = (ctx) => { scheduled = ctx; seenPaths.push(ctx.renderPath); return false; };
    pf.afterFrameFidelity({ t: 1000, dtSec: 1 / 60, handoverMs: 8, pace: { hz: 60, div: 1 } }, {
      blurNow: true, activeDraw: true,
      camAcc: { fid: { H: 0, E: [0, 0], slideDelta: 0, prevSphereView: null, prevPeircePan: null, prevRiemannView: null }, resetFidelity() {} },
      cameraSnap: null,
    });
    assert.deepEqual(seenPaths, ['clocks-ball-gl']);
    assert.equal(scheduled.moving, true);
    pf.fidelity.dispose();
  }
});
