// The last flow pass has to keep a smooth ramp smooth as each tap crosses the
// edge of a fullscreen picture. Read back the shader itself, in linear light.
import assert from 'node:assert/strict';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { contextOf, pick } from './lib/devices.mjs';
import { FLOW_FLUID_H_FS } from '../src/fluid-shaders-display.js';
import { QUAD_VS } from '../src/fluid-shaders-sim.js';

function measure([vs, fs]) {
  const W = innerWidth, H = innerHeight;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const gl = canvas.getContext('webgl2', { antialias: false }), prog = gl.createProgram();
  for (const [kind, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const sh = gl.createShader(kind);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh));
    gl.attachShader(prog, sh);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const u = name => gl.getUniformLocation(prog, name);
  for (const name of ['uSrcLinear', 'uDstLinear', 'uApplyRim', 'uDpr']) gl.uniform1f(u(name), 1);
  gl.uniform1i(u('uChart'), 1);
  gl.uniform4f(u('uRect'), W / 2, H / 2, 0, 0);
  gl.uniform4f(u('uUhp'), 0, H, 1, 0);
  gl.uniform2f(u('uCssSize'), W, H);
  gl.uniform2f(u('uDstInv'), 1 / W, 1 / H);
  gl.uniform2f(u('uSrcScale'), 1, 1);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  const ramp = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    ramp[i] = Math.min(255, 2 * (H - y));
    ramp[i + 1] = Math.min(255, 2 * Math.min(W - x, x));
    ramp[i + 2] = 99; ramp[i + 3] = 255;
  }
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, ramp);
  const buf = new Uint8Array(4 * 120), results = [];
  for (const edge of ['top', 'left', 'right']) for (const n of [3, 4, 6, 12]) {
    const taps = [];
    for (let j = 0; j < n; j++) {
      const d = 96 * (j + 0.5) / n / H;
      const a = edge === 'top' ? Math.exp(d / 2) : 1;
      taps.push(a, edge === 'top' ? 0 : edge === 'left' ? -d : d, 0, 1 / a);
    }
    gl.uniform1i(u('uTaps'), n);
    gl.uniform4fv(u('uTapsMat'), taps);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const top = edge === 'top';
    gl.readPixels(top ? W >> 1 : edge === 'left' ? 0 : W - 120, top ? H - 120 : H >> 1,
      top ? 1 : 120, top ? 120 : 1, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    let worst = 0, constant = true;
    const ch = top ? 0 : 1;
    for (let i = 4; i < buf.length; i += 4) {
      worst = Math.max(worst, Math.abs(buf[i + ch] - buf[i - 4 + ch]));
      constant &&= Math.abs(buf[i + 2] - 99) <= 1 && buf[i + 3] === 255;
    }
    results.push({ edge, n, worst, constant, end: buf[(edge === 'left' ? 476 : 0) + ch] });
  }
  return results;
}

const pw = await loadPlaywright();
const browser = process.argv.includes('--webkit') ? await pw.webkit.launch() : await pw.chromium.launch({ executablePath: resolveChromeBin() });
try {
  for (const device of pick('pixel-10-frame,pixel-9,ipad-frame,laptop')) {
    const page = await browser.newPage(contextOf(device));
    const results = await page.evaluate(measure, [QUAD_VS, FLOW_FLUID_H_FS]);
    console.log(device.id, 'largest step on a 2/255 ramp', results.map(r => r.worst).join(' '));
    for (const r of results) {
      assert.ok(r.constant && r.end > 125 && r.end < 175, JSON.stringify(r));
      assert.ok(r.worst <= 4, JSON.stringify(r));
    }
    await page.close();
  }
} finally { await browser.close(); }
