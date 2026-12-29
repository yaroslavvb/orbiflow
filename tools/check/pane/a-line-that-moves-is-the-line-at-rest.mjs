import { LINE_VS, LINE_FS } from '../../../src/chain-gl-shaders.js';
import { lineRecords } from '../../../test/_line-records.js';
import { section, browser, ok } from '../harness.mjs';

// The lines of the group as the card draws them while the picture moves, by its own program and with nothing else in the
// picture. Two faults of theirs were never seen by a check, because every picture that was looked at stood still, where the
// other painter draws:
//  - a dashed line had its dashes along the screen, from where it entered the picture (his note of Wed 16 Dec 2026, 10:24:
//    "The dashes should look like they're painted on the surface. They shouldn't be moving.");
//  - a line of a crown's or a kaleidoscope's mirror that ran close by the middle of the picture (a view centred on a feature,
//    a pixel later) came out in specks: up to half of it thin, a tenth to a quarter gone.
const W = 300, H = 210, DPR = 2, COLS = 6;

/** Each of `tiles` in a tile of one picture; for each the ink at its places, over a cut across the line (px of full ink). */
const inPage = ({ VS, FS, tiles, W, H, DPR, COLS }) => {
  const rows = Math.ceil(tiles.length / COLS), cv = new OffscreenCanvas(W * DPR * COLS, H * DPR * rows), gl = cv.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true });
  if (!gl) throw new Error('WebGL2 unavailable');
  const p = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
    const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  gl.useProgram(p);
  const u = (n) => gl.getUniformLocation(p, n), strip = new Float32Array(36), quad = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
  for (let k = 0; k <= 8; k++) { strip[4 * k] = strip[4 * k + 2] = -1 + k / 4; strip[4 * k + 1] = -1; strip[4 * k + 3] = 1; }
  const inst = gl.createBuffer();
  const vao = (corners) => {
    const v = gl.createVertexArray(); gl.bindVertexArray(v);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    for (let k = 0; k < 7; k++) { gl.enableVertexAttribArray(k + 1); gl.vertexAttribPointer(k + 1, k < 6 ? 4 : 2, gl.FLOAT, false, 104, 16 * k); gl.vertexAttribDivisor(k + 1, 1); }
    return v;
  };
  const arcs = vao(strip), straight = vao(quad);
  gl.enable(gl.SCISSOR_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  tiles.forEach((t, i) => {
    const x = (i % COLS) * W * DPR, y = Math.floor(i / COLS) * H * DPR;
    gl.viewport(x, y, W * DPR, H * DPR); gl.scissor(x, y, W * DPR, H * DPR);
    gl.uniform2f(u('uSize'), W, H); gl.uniform2f(u('uCenter'), t.cx, t.cy); gl.uniform1f(u('uRpx'), t.Rpx); gl.uniform1f(u('uDpr'), DPR); gl.uniform1i(u('uChart'), t.chart);
    gl.uniform4f(u('uUhp'), ...t.uhp); gl.uniform4f(u('uDeepAxis'), 0, 1, 0, 0); gl.uniform4f(u('uDeepRim'), 0, 0, 0, 0); gl.uniform2f(u('uFadeZ'), 0, 0); gl.uniform1f(u('uLineRoom'), 1e6);
    const strips = t.chart !== 2 && t.chart !== 3;
    gl.uniform1f(u('uArcStrip'), strips ? 1 : 0); gl.bindVertexArray(strips ? arcs : straight);
    gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(t.rec), gl.STREAM_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, strips ? 18 : 4, 1);
  });
  const px = new Uint8Array(4 * cv.width * cv.height); gl.readPixels(0, 0, cv.width, cv.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
  return tiles.map((t, i) => {
    const x0 = (i % COLS) * W * DPR, y0 = Math.floor(i / COLS) * H * DPR;
    const alpha = (x, y) => px[4 * ((y0 + H * DPR - 1 - Math.floor(y * DPR)) * cv.width + x0 + Math.floor(x * DPR)) + 3] / 255;
    return t.at.map(([x, y, nx, ny]) => { let s = 0; for (let k = -12; k <= 12; k++) s += alpha(x + nx * k / 4, y + ny * k / 4) / 4; return s; });
  });
};

const inside = ([x, y]) => x > 5 && y > 5 && x < W - 5 && y < H - 5;
/** The way across a line at its place `m`, where it runs from `a` to `b`. */
const across = (m, a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [m[0], m[1], -(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
const view = (G, chart, rec, at, more) => ({ cx: G.cx, cy: G.cy, Rpx: G.Rpx || 1, chart, uhp: [G.y0 || 0, G.S || 1, G.cosA ?? 1, G.sinA ?? 0], rec, at, ...more });

/** The dashed line of a surface with the most dashes in the picture: the middles of the resting picture's dashes, and of the gaps between them. */
function dashedTile(sig, chart, zoom) {
  const { G, records, rest } = lineRecords(sig, chart, { W, H, zoom }), flat = chart === 'plane', id = flat ? 3 : G.chartId;
  let best = null;
  for (const l of rest) {
    const on = [], off = [];
    l.dashes.forEach((d, i) => {
      const a = d[0], b = d[d.length - 1], m = d.length > 2 ? d[1] : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], next = l.dashes[i + 1];
      if (inside(m) && Math.hypot(b[0] - a[0], b[1] - a[1]) > 3) on.push(across(m, a, b));
      if (next && inside(b) && inside(next[0]) && Math.hypot(next[0][0] - b[0], next[0][1] - b[1]) > 2.4) off.push(across([(b[0] + next[0][0]) / 2, (b[1] + next[0][1]) / 2], b, next[0]));
    });
    if (best && on.length <= best.on.length) continue;
    const rec = records.filter((r) => r[12] > 0).find((r) => {
      if (flat) return Math.abs((on.length ? on[0][0] : 0) - r[4]) < 1e4 && on.length > 0 && Math.abs((on[0][0] - r[4]) * (r[7] - r[5]) - (on[0][1] - r[5]) * (r[6] - r[4])) < 0.05 * Math.hypot(r[6] - r[4], r[7] - r[5]);
      const nn = Math.sqrt(l.n[0] ** 2 + l.n[1] ** 2 - l.n[2] ** 2);
      return (chart === 'band' ? [r[1], -r[0], r[2]] : [r[0], r[1], r[2]]).every((x, i) => Math.abs(x - l.n[i] / nn) < 1e-4 * (1 + Math.abs(l.n[i] / nn)));
    });
    if (rec) best = { rec: [...rec.slice(0, 8), 1, 1, 1, 1, ...rec.slice(12)], on, off };
  }
  return best && view(G, id, best.rec, [...best.on, ...best.off], { name: `${sig}, ${chart}, zoom ${zoom}`, on: best.on.length });
}

/** A line of the disc (or of the half-plane) that passes `sh` from the middle, 1.1 px wide, with places along it that it must cover. */
function nearTile(uhp, t, sh, zoom, whole = false) {
  const ch = Math.sqrt(1 + sh * sh), n = [Math.cos(t) * ch, Math.sin(t) * ch, sh], p0 = [n[2] * n[0] / ch, n[2] * n[1] / ch, ch], v0 = [n[1] / ch, -n[0] / ch, 0], L = 1.1 / zoom;
  const at = (s) => [0, 1, 2].map((i) => Math.cosh(s) * p0[i] + Math.sinh(s) * v0[i]);
  const Rpx = 98 * zoom, S = 75 * zoom, cx = W / 2, cy = H / 2, y0 = uhp ? cy + S : 0;
  const to = (p) => (uhp ? [cx + S * p[0] / (p[2] - p[1]), y0 - S / (p[2] - p[1])] : [cx + Rpx * p[0] / (1 + p[2]), cy - Rpx * p[1] / (1 + p[2])]);
  const a = n[2] - n[1], A = whole ? [cx + S * (n[0] / a) + S / Math.abs(a), y0] : to(at(-L)), B = whole ? [cx + S * (n[0] / a) - S / Math.abs(a), y0] : to(at(L)), places = [];
  for (let i = 1; i < 260; i++) { const s = -L + 2 * L * i / 260, m = to(at(s)); if (inside(m) && Math.hypot(m[0] - A[0], m[1] - A[1]) > 2 && Math.hypot(m[0] - B[0], m[1] - B[1]) > 2) places.push(across(m, to(at(s - 1e-3)), to(at(s + 1e-3)))); }
  return view({ cx, cy, Rpx, y0, S }, uhp ? 1 : 0, [...n, 0.55, ...A, ...B, 1, 1, 1, 1, 0, 0, whole ? 0 : 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1], places,
    { name: `${uhp ? 'half-plane' : 'disc'}, ${sh || Math.abs(a).toPrecision(2)} from ${uhp ? 'upright' : 'the middle'}, zoom ${zoom}${whole ? ', whole' : ''}`, on: places.length });
}

section("a line of the picture that moves is the line of the picture at rest: whole however close by the middle it runs, and dashed where the resting picture's dashes are", async () => {
  const dashes = [['xxx', 'disc', 2], ['2*32', 'disc', 4], ['2*32', 'uhp', 2], ['2*32', 'klein', 2], ['2*32', 'band', 2], ['*2223', 'disc', 3], ['xx', 'plane', 1], ['22x', 'plane', 2]].map((c) => dashedTile(...c));
  const near = [];
  for (const zoom of [1, 6, 15]) for (const sh of [1.1e-4, 5e-4, 2e-3, 1e-2]) near.push(nearTile(false, 0.4 + 40 * sh + zoom, sh, zoom));
  for (const zoom of [1, 6]) near.push(nearTile(true, 3e-4, 0, zoom), nearTile(true, -2e-3, 0, zoom, true));
  const page = await browser.newPage();
  let ink;
  try { await page.goto('about:blank'); ink = await page.evaluate(inPage, { VS: LINE_VS, FS: LINE_FS, tiles: [...dashes, ...near], W, H, DPR, COLS }); } finally { await page.close(); }
  dashes.forEach((t, i) => {
    const on = ink[i].slice(0, t.on), off = ink[i].slice(t.on), wide = 2 * t.rec[3];
    const lit = on.filter((v) => v > 0.8 * wide).length, dark = off.filter((v) => v < 0.2 * wide).length;
    // (a dash is twice as long since Mon 28 Dec 2026, so there are half as many)
    ok(on.length >= 4 && off.length >= 3 && lit === on.length && dark === off.length, `${t.name}: ink on the resting picture's dashes and none between them`, `(${lit} of ${on.length} dashes, ${dark} of ${off.length} gaps)`);
  });
  near.forEach((t, k) => {
    const v = ink[dashes.length + k], thin = v.filter((x) => x < 0.75 * 1.1).length;
    ok(v.length > 60 && thin === 0, `${t.name}: the line is whole`, `(thin at ${thin} of ${v.length} places)`);
  });
}, 4);
