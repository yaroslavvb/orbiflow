// Clocks shutter dark-ground meter (n-1212-194952, Principle 10) and continuous blurred travel pop guard (n-1213-090452).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFidelityTracker } from '../src/fidelity.js';
import { lightIn, lightOut } from '../src/gl-math.js';
import { overlayUploadBounds, createClocksShutter, COPY_LIFT_BY_NIGHT } from '../src/clocks-shutter-gl.js';
import { withPage } from './support/page-of.js';
import { made } from './support/made.js';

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
    const afterEntry = tr.get();
    assert.equal(afterEntry.pops, 1, `${label}: shutter entry catches dark-ground drop`);
    assert.equal(afterEntry.events[0].kind, 'luma-pop');
    assert.equal(afterEntry.events[0].channel, 'ground-luma');
    assert.equal(afterEntry.events[0].direction, 'drop');

    nowT += 100;
    tr.sampleCanvasPixels(makeCanvasFrame(W, H, [19, 19, 23], rectsRest), W, H, {
      t: nowT, source: 'clocks', renderPath: '2d', moving: false, stepPx: 0,
    });
    const afterExit = tr.get();
    assert.equal(afterExit.pops, 2, `${label}: shutter exit catches dark-ground restore`);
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
    enable() {}, disable() {}, blendFunc() {}, uniform1i() {}, uniform1f(at, v) { if (at === 'uLift') lifts.push(v); }, uniform2f() {}, uniform3f() {},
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
  assert.deepEqual(lifts, [1, 1, COPY_LIFT_BY_NIGHT, 1]);
});

test("a mirror's line has the light of the rest in the shutter's copy of the marks, by night and by day", () => {
  // one row of pixels across a line 1.1 px wide, at rest at two pixels to a CSS pixel, and as the copy has it: the mean of
  // two and two, read between its pixels, and laid over the ground with the shader's power
  const lineIn = (ink, alpha, ground, lift) => {
    let rest = 0, copied = 0;
    const seen = (a) => lightIn(a * ink + (1 - a) * ground) - lightIn(ground);
    for (let at = 20; at < 22; at += 0.05) {
      const full = Array.from({ length: 44 }, (_, i) => alpha * Math.max(0, Math.min(i + 1, at + 2.2) - Math.max(i, at))), half = Array.from({ length: 22 }, (_, i) => (full[2 * i] + full[2 * i + 1]) / 2);
      for (let i = 2; i < 42; i++) {
        const u = (i + 0.5) / 2 - 0.5, j = Math.floor(u);
        rest += seen(full[i]);
        copied += seen(1 - (1 - (half[j] * (1 - u + j) + half[j + 1] * (u - j))) ** lift);
      }
    }
    return copied / rest;
  };
  const night = [0.87, 0.44, 0.078], day = [0.25, 0.4, 0.97];          // (marks.js, MIRROR_INK over a print, on the page's own grounds)
  assert.ok(lineIn(...night, 1) < 0.75, `as it was: ${lineIn(...night, 1).toFixed(2)}`);
  assert.ok(Math.abs(lineIn(...night, COPY_LIFT_BY_NIGHT) - 1) < 0.1, `by night: ${lineIn(...night, COPY_LIFT_BY_NIGHT).toFixed(2)}`);
  assert.ok(Math.abs(lineIn(...day, 1) - 1) < 0.1, `by day, as it is: ${lineIn(...day, 1).toFixed(2)}`);
});

test('mr-05: clocks-ball-gl reports renderPath clocks-ball-gl (not 2d-blur), ignores late-frame rotational pops on moving ball, and still catches forced quality steps (n-1213-091017)', async () => {
  const W = 64, H = 64;
  const sideA = [[6, 10, 28, 54]];
  const sideB = [[36, 10, 58, 54], [18, 18, 30, 34]];

  // 1) Late frames during moving clocks-ball-gl (dtMs >= 40 or lateFrame: true) emit 0 false pops
  {
    let nowT = 6000;
    const tr = createFidelityTracker({ nowFn: () => nowT });
    for (let i = 0; i < 8; i++) {
      const rects = i % 2 === 0 ? sideA : sideB;
      tr.sampleCanvasPixels(makeCanvasFrame(W, H, [23, 34, 32], rects), W, H, {
        t: nowT, source: 'clocks', renderPath: 'clocks-ball-gl', moving: true, stepPx: 14, lateFrame: i % 2 === 1,
      });
      nowT += i % 2 === 0 ? 45 : 32;
    }
    assert.equal(tr.get().pops, 0, 'late frames during moving clocks-ball-gl emit 0 false luma/sharpness/flicker pops');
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
      lateFrame: true, lodChanged: true, causeHint: 'quality-switch',
    });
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
    assert.equal(scheduled.lateFrame, true);
    pf.fidelity.dispose();
  }
});
