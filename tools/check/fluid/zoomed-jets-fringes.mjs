import { GLSL_HEAD, QUAD_VS } from '../../../src/gl-utils.js';
import { DISPLAY_E_FS, SHADE_FLUID_GLSL } from '../../../src/fluid-shaders-display.js';
import { buildDyeAnchorBlock } from '../../../src/fluid-zoom-shaders.js';
import { QUAD_VS as STATS_VS, STATS_FS } from '../../../src/fidelity-math.js';
import { contextOf, pick } from '../../lib/devices.mjs';
import { browser, ok, section } from '../harness.mjs';

// Hub #234. Move an inclined edge by one physical pixel across the GPU's
// 2×2 derivative groups. Its dye is identical after registration. Only the
// production lighting can turn the smooth edge into alternating bright dots.
const ramp = GLSL_HEAD + SHADE_FLUID_GLSL + `
uniform float uShift, uMag, uDark;
out vec4 o;
void main() {
  vec2 p = gl_FragCoord.xy - vec2(32.0 + uShift, 24.0);
  float a = mix(0.05, 0.96, smoothstep(-4.0, 4.0, 0.75 * p.y - 0.5 * p.x));
  vec4 dye = vec4(vec3(0.65, 0.40, 0.24) * a, a);
  o = shadeFluid(dye, uDark, 1.0, 1.0, 1.0, 1.0, uMag);
}`;

// Hub #250. The zoom window on ** spanned 4.757 units at 919 screen px
// per unit. Its 2048 dye texels put a 34 px ripple at a period of 16 texels.
const anchor = GLSL_HEAD + `
uniform sampler2D uDye;
const float uDt = 1.0 / 60.0, uAnchorRate = 0.3, uDyeLock = 0.2, uSeepRate = 0.0, uSeepCap = 0.0;
out vec4 o;
void main() {
  vec2 uTexelSize = 1.0 / vec2(textureSize(uDye, 0)), uv = gl_FragCoord.xy * uTexelSize;
  vec4 cur = texture(uDye, uv);
  ${buildDyeAnchorBlock({
    guardAndSample: 'vec4 parentCol = vec4(cur.r, 128.0 / 255.0, 0.0, 1.0);',
    blurRadius: '12.288 * uTexelSize',
  })}
  o = cur;
}`;

// Hub #253. Map one full turn of the *22i ring to 64 columns, sampling
// near both rims and along the middle. A solid red channel on a black
// parent reveals the fine-grid contribution independently of moving dye.
const ring = DISPLAY_E_FS.replace('void main()', 'void displayFrame()') + `
void main() {
  vec2 world = vec2((gl_FragCoord.x - 32.5) * 0.25 - 0.2508167, (gl_FragCoord.y - 1.5) * 1.45);
  o = applyChildDyeE(vec4(0.0), world, 0.0);
}`;

function compare([vs, fs, statsVs, statsFs, anchorFs, ringFs]) {
  const w = 64, h = 48;
  const gl = new OffscreenCanvas(w, h).getContext('webgl2', { antialias: false });
  if (!gl) throw new Error('WebGL2 unavailable');
  function use(vertex, fragment) {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    return name => gl.getUniformLocation(program, name);
  }
  gl.disable(gl.DITHER);
  const uniform = use(vs, fs);
  function draw(shift, mag, dyeOnly = 0) {
    gl.uniform1f(uniform('uShift'), shift);
    gl.uniform1f(uniform('uMag'), mag);
    gl.uniform1i(uniform('uDyeOnly'), dyeOnly);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const rgb = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, rgb);
    return rgb;
  }
  const themes = [1, 0].map(dark => {
    gl.uniform1f(uniform('uDark'), dark);
    const dye = draw(0, 1, 1), dyeNext = draw(1, 1, 1);
    const zoom = draw(0, 1), zoomNext = draw(1, 1);
    const native = draw(0, 0), nativeNext = draw(1, 0);
    let dyeShift = 0, zoomShift = 0, nativeShift = 0, zoomRelief = 0, nativeHighlight = 0;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 2; x++) for (let c = 0; c < 3; c++) {
      const i = (y * w + x) * 4 + c;
      dyeShift = Math.max(dyeShift, Math.abs(dye[i] - dyeNext[i + 4]));
      zoomShift = Math.max(zoomShift, Math.abs(zoom[i] - zoomNext[i + 4]));
      nativeShift = Math.max(nativeShift, Math.abs(native[i] - nativeNext[i + 4]));
      zoomRelief = Math.max(zoomRelief, Math.abs(zoom[i] - dye[i]), Math.abs(zoomNext[i + 4] - dyeNext[i + 4]));
      nativeHighlight = Math.max(nativeHighlight, native[i] - dye[i]);
    }
    return { dark, dyeShift, zoomShift, nativeShift, zoomRelief, nativeHighlight };
  });

  // Red is a sharp edge already shared by both grids. Green is a wave
  // present only in the zoom window. Run one real step of the dye anchor.
  use(vs, anchorFs);
  const row = new Uint8Array(4 * w), result = new Uint8Array(row.length);
  for (let x = 0; x < w; x++) row.set([x < w / 2 ? 64 : 192, Math.round(128 + 64 * Math.cos(Math.PI * x / 8)), 0, 255], x * 4);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, row);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.readPixels(0, 0, w, 1, gl.RGBA, gl.UNSIGNED_BYTE, result);
  let edge = 0, amplitude = 0;
  for (let i = 4 * 16; i < 4 * (w - 16); i += 4) {
    edge = Math.max(edge, Math.abs(result[i] - row[i]));
    amplitude = Math.max(amplitude, Math.abs(result[i + 1] - 128));
  }

  const zoom = use(vs, ringFs);
  // On [-4,4], green repeats every six units. Blue is a ramp so the
  // overlap at x=3 must blend the two different ends to their midpoint.
  const ink = new Uint8Array(2048 * 4);
  for (let x = 0; x < 2048; x++) {
    const u = (x + 0.5) / 2048, angle = 2 * Math.PI * (8 * u - 4) / 6;
    ink.set([255, Math.round(127.5 * (1 + Math.cos(angle))), Math.round(255 * u), 255], x * 4);
  }
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 2048, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, ink);
  gl.uniform1i(zoom('uEuclidChart'), 3);
  gl.uniform1i(zoom('uFrieze'), 1);
  gl.uniform2f(zoom('uE1'), 6, 0);
  gl.uniform1f(zoom('uChildDyeRes'), 2048);
  function coverage(span, origin) {
    gl.uniform4f(zoom('uChildRect'), origin, -span / 2, 1 / span, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const pixels = new Uint8Array(w * 3 * 4);
    gl.readPixels(0, 0, w, 3, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    const weights = pixels.filter((_, i) => i % 4 === 0);
    const green = [33, 41, 57].map(x => pixels[4 * (w + x) + 1]); // x ≈ 0, 2, 6
    const seam = pixels[4 * (w + 45) + 2];
    return { low: Math.min(...weights), high: Math.max(...weights), top: weights[w + 32], bottom: weights[w], green, seam };
  }
  const band = coverage(2 ** 2.5, -3.071495080779066); // old window at z=1.037
  const fixed = coverage(8, -4); // full six-unit colour and time period plus guard

  // The first picture strip in fidelity-gl.js starts at row 260. Keep
  // its RGB samples even when the ridge measurement writes zero alpha.
  const stats = use(statsVs, statsFs), target = gl.createRenderbuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
  gl.bindRenderbuffer(gl.RENDERBUFFER, target);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, 16, 2042);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, target);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Incomplete stats target');
  gl.viewport(0, 260, 16, 16);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.uniform1i(stats('uCurr'), 0);
  function strip(phase) {
    gl.uniform4f(stats('uDyeScale'), phase, 260, 0.9, 0.9);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const bytes = new Uint8Array(4 * 64 * 4);
    gl.readPixels(0, 260, 16, 16, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    return bytes;
  }
  const scene = new Uint8Array(320 * 320 * 4);
  function pairs(axis, shift) {
    for (let y = 0; y < 320; y++) for (let x = 0; x < 320; x++) {
      const i = 4 * (320 * y + x), p = ((axis === 'x' ? x : y) - shift) & 7;
      const value = p === 2 || p === 3 ? 200 : 72;
      scene[i] = value; scene[i + 1] = value + 16; scene[i + 2] = value - 16; scene[i + 3] = 255;
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 320, 320, 0, gl.RGBA, gl.UNSIGNED_BYTE, scene);
    const plain = strip(-1), measured = strip(axis === 'x' ? -2 : -3);
    const rgbOK = measured.every((v, i) => i % 4 === 3 ? plain[i] === 0 : v === plain[i] && v > 0);
    const alpha = measured.filter((v, i) => i % 4 === 3);
    return { rgbOK, low: Math.min(...alpha), high: Math.max(...alpha) };
  }
  const ridges = ['x', 'y'].map(axis => ({ axis, aligned: pairs(axis, 0), shifted: pairs(axis, 1) }));
  // Last of nine pictures followed by eight strips of four profiles: two of rows and two of columns, as the wide
  // contours read them, then four along the diagonals, falling and rising by turns and three fifths as long (a
  // stream's ribs show to the line that runs with it). Encode the coordinates in RGB so a wrap, a transpose, a gap
  // or a texel outside the texture fails the check: every sample is a texel of its own.
  function profiles(w, h, phase) {
    const len = Math.min(1024, w, h), run = Math.floor(len * 3 / 5), y0 = 260 + 8 * 16;
    const tex = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = 4 * (y * w + x);
      tex[i] = x; tex[i + 1] = y; tex[i + 2] = (x >> 8) | (y >> 8) << 4;
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, tex);
    gl.viewport(0, y0, 16, 16 + len + run);
    gl.uniform4f(stats('uDyeScale'), -phase, y0, 0.9, 0.9);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const data = new Uint8Array(4 * 16 * (len + run));
    gl.readPixels(0, y0 + 16, 16, len + run, gl.RGBA, gl.UNSIGNED_BYTE, data);
    // (sample j of line i: sixteen lines of len, then sixteen of run)
    const at = (i, j) => {
      const p = 4 * (i < 16 ? len * i + j : 16 * len + run * (i - 16) + j);
      return data[p + 3] === 255 ? [data[p] + 256 * (data[p + 2] & 15), data[p + 1] + 256 * (data[p + 2] >> 4)] : null;
    };
    const starts = new Set();
    for (let i = 0; i < 32; ++i) {
      const strip = i >> 2, step = 8 * (i % 4), base = at(i - i % 4, 0);
      if (!base) return false;
      if (strip >= 4 && !step) starts.add(base[0]);
      for (let j = 0; j < (strip < 4 ? len : run); ++j) {
        const want = strip < 2 ? [base[0] + j, base[1] + step] : strip < 4 ? [base[0] + step, base[1] + j]
          : [base[0] + step + j, base[1] + (strip % 2 === 0 ? j : -j)];
        const got = at(i, j);
        if (!got || got[0] !== want[0] || got[1] !== want[1] ||
            want[0] < 0 || want[1] < 0 || want[0] >= w || want[1] >= h) return false;
      }
    }
    // The four diagonal strips start at four places across a texture that has the room.
    return gl.getError() === gl.NO_ERROR && (w < run + 24 + 400 || starts.size === 4);
  }
  const wide = profiles(320, 581, 10) && profiles(651, 337, 19) && profiles(1027, 1100, 4097);
  return { themes, ridges, edge, amplitude, band, fixed, wide };
}

section('Zoomed Jets fringes stay absent when a smooth edge moves one pixel', async () => {
  const context = await browser.newContext(contextOf(pick('pixel-10')[0]));
  try {
    const page = await context.newPage();
    const { themes, ridges, edge, amplitude, band, fixed, wide } = await page.evaluate(compare, [QUAD_VS, ramp, STATS_VS, STATS_FS, anchor, ring]);
    ok(wide, 'native profiles along rows, columns and both diagonals stay inside narrow, wide and capped scene textures');
    ok(band.top === 255 && band.bottom === 0, 'the ring probe detects a fine window covering only the top', JSON.stringify(band));
    ok(fixed.low === 255, 'the same fine ink covers all 64 angles along all three *22i radii', JSON.stringify(fixed));
    const [zero, two, six] = fixed.green;
    ok(Math.abs(zero - six) <= 1 && zero - two > 180 && Math.abs(fixed.seam - 127.5) < 2,
      'the *22i child repeats the six-unit Time + Color period and blends across its join', JSON.stringify(fixed));
    ok(edge <= 1 && amplitude > 0 && amplitude < 64,
      'the zoom dye anchor keeps a shared edge still and damps a 34 px ripple', JSON.stringify({ edge, amplitude }));
    for (const result of themes) {
      const theme = result.dark ? 'dark' : 'light', detail = JSON.stringify(result);
      ok(result.dyeShift <= 1 && result.zoomShift <= 1 && result.zoomRelief <= 1,
        theme + ' magnified edge matches the dye within one level of 255 in both pixel phases', detail);
      ok(result.nativeHighlight >= 10, theme + ' native-scale edge retains a visible highlight', detail);
    }
    for (const { axis, aligned, shifted } of ridges) {
      const detail = JSON.stringify({ aligned, shifted });
      ok(aligned.low >= 127 && aligned.high <= 129 && shifted.high === 0,
        axis + ' bright pairs report their 128-level contrast only on the even pixel grid', detail);
      ok(aligned.rgbOK && shifted.rgbOK, axis + ' ridge checks preserve all 256 RGB samples in both phases', detail);
    }
  } finally {
    await context.close();
  }
});
