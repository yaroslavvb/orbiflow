// Draw the same projected ladders as clocks-view straight into the shutter's
// source. Uploading a whole 2D canvas forces WebKit to finish all its paths
// synchronously. Here only positions and colours cross that boundary.
import { SCROLLS, clockBody, clockEdge, clockRimColor, emptyRgbOf, clockMixRgb } from './clocks.js';

const contexts = new WeakMap();
// A separate draw repays its submission cost in a dense rim. At 256 dots
// it saves 53 KiB of vertex data per frame. Keep small batches in the strip.
export const CLOCK_DOT_BATCH = 256;
function makeRenderer(gl) {
  const program = gl.createProgram();
  const shader = (type, source) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(program, s);
    gl.deleteShader(s);
  };
  shader(gl.VERTEX_SHADER, `#version 300 es
    layout(location=0) in vec2 p;
    layout(location=1) in vec4 ink;
    layout(location=2) in vec3 rowX;
    layout(location=3) in vec3 rowY;
    uniform vec2 scale;
    out vec4 colour;
    void main() {
      vec3 v = vec3(p, 1.);
      vec2 pixel = vec2(dot(rowX, v), dot(rowY, v));
      gl_Position = vec4(pixel * scale - sign(scale), 0., 1.);
      colour = ink;
    }`);
  shader(gl.FRAGMENT_SHADER, `#version 300 es
    precision highp float;
    in vec4 colour;
    out vec4 result;
    void main() { result = colour; }`);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { gl.deleteProgram(program); return null; }
  const scale = gl.getUniformLocation(program, 'scale');
  const vao = gl.createVertexArray(), vbo = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.enableVertexAttribArray(0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 12, 0);
  gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 12, 8);
  const transforms = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, transforms);
  for (let i = 0; i < 2; ++i) {
    gl.enableVertexAttribArray(i + 2);
    gl.vertexAttribPointer(i + 2, 3, gl.FLOAT, false, 24, i * 12);
    gl.vertexAttribDivisor(i + 2, 1);
  }
  gl.bindVertexArray(null);
  const identity = new Float32Array([1, 0, 0, 0, 1, 0]);
  let poseScratch = new Float32Array(128 * 6);
  const packPoses = (arr) => {
    if (arr.length > poseScratch.length) poseScratch = new Float32Array(Math.max(arr.length, poseScratch.length * 2));
    poseScratch.set(arr);
    return poseScratch.subarray(0, arr.length);
  };
  // A swipe of 3333 on a phone has about 500 dots around 65 scrolls.
  // Give each dot a pose and ink instead of rebuilding its 18 vertices
  // and two joins. The same shader and multisampling draw the same disk.
  let dotVao, dotBuffer, rows, colours;
  function drawDots(dotList, classes) {
    let total = 0;
    for (let v = 0; v < classes.length; ++v) total += dotList[v] ? dotList[v].length : 0;
    if (!total) return;
    if (!dotVao) {
      dotVao = gl.createVertexArray();
      gl.bindVertexArray(dotVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(disk.flatMap(([x, y]) => [x, y, x, -y])), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
      dotBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, dotBuffer);
      gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 28, 24);
      gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 28, 0);
      gl.vertexAttribPointer(3, 3, gl.FLOAT, false, 28, 12);
      for (let k = 1; k <= 3; k++) {
        gl.enableVertexAttribArray(k);
        gl.vertexAttribDivisor(k, 1);
      }
    } else {
      gl.bindVertexArray(dotVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, dotBuffer);
    }
    const count = total / 4, size = 7 * count;
    if (!rows || size > rows.length) {
      rows = new Float32Array(Math.max(size, rows ? 2 * rows.length : 4096));
      colours = new Uint32Array(rows.buffer);
    }
    let j = 0;
    for (let v = 0; v < classes.length; ++v) {
      const dots = dotList[v];
      if (!dots || !dots.length) continue;
      const { ink, part } = classes[v];
      const r = Math.round(255 * ink[0]), g = Math.round(255 * ink[1]), b = Math.round(255 * ink[2]);
      const baseA = 0.25 + 0.75 * part;
      for (let i = 0; i < dots.length; i += 4, j += 7) {
        // rows[j+1] and rows[j+3] stay zero (a scale and translation).
        rows[j] = rows[j + 4] = dots[i + 2];
        rows[j + 2] = dots[i];
        rows[j + 5] = dots[i + 1];
        colours[j + 6] = pack(r, g, b, baseA * dots[i + 3]);
      }
    }
    gl.bufferData(gl.ARRAY_BUFFER, colours.subarray(0, size), gl.STREAM_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * disk.length, count);
  }
  const rb = gl.createRenderbuffer(), ms = gl.createFramebuffer();
  let w = 0, h = 0, ready = false, drawn = false;
  const mesh = createClockMesh();
  function prepare(width, height) {
    if (width !== w || height !== h) {
      w = width; h = height; drawn = false;
      const msaa = w * h > 5_000_000 ? 2 : 4;
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, msaa, gl.RGBA8, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, ms);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
      ready = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindRenderbuffer(gl.RENDERBUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    return ready;
  }
  function render(dst, width, height, flip, pr, layout, classes, bg, warmDots = false) {
    if (!prepare(width, height)) return false;
    gl.bindFramebuffer(gl.FRAMEBUFFER, ms);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(bg[0] / 255, bg[1] / 255, bg[2] / 255, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(program);
    gl.uniform2f(scale, 2 / pr.W, (flip ? 2 : -2) / pr.H);
    gl.bindVertexArray(vao);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const repeat = layout.instances && layout.drawn > 0;
    const count = repeat ? classes.length : 1;
    const a = pr.dark ? 0.10 : 0.09, tr = pr.dark ? 255 : 20, tg = pr.dark ? 255 : 30, tb = pr.dark ? 255 : 45;
    // Pre-blend empty ground over bg at alpha=1 so overlapping Peirce branch-point cells
    // overwrite once in a single draw call without stacking alpha.
    const emptyColor = pack(
      Math.round(bg[0] * (1 - a) + tr * a),
      Math.round(bg[1] * (1 - a) + tg * a),
      Math.round(bg[2] * (1 - a) + tb * a),
      1
    );
    // Instance all dot classes in one draw whenever total dots exceed the batch threshold (SC6),
    // and skip empty-band geometry completely covered by opaque full Scrolls (SC7).
    let totalDots = 0;
    if (!repeat) for (let v = 0; v < classes.length; ++v) totalDots += layout.dotList[v] ? layout.dotList[v].length : 0;
    const separateDots = !repeat && totalDots >= 4 * CLOCK_DOT_BATCH;
    const opts = { emptyFirst: true, emptyColor, separateDots, skipCoveredEmpty: true, viewW: repeat ? 0 : pr.W, viewH: repeat ? 0 : pr.H, rimBg: bg, rimPad: 1.0 };
    for (let i = 0; i < count; ++i) {
      if (repeat && !layout.instances[i].length) continue;
      const bytes = mesh.build(layout, classes, pr.dark, repeat ? i : -1, opts);
      if (!bytes.byteLength) continue;
      const poses = repeat ? packPoses(layout.instances[i]) : identity;
      gl.bindBuffer(gl.ARRAY_BUFFER, transforms);
      gl.bufferData(gl.ARRAY_BUFFER, poses, gl.STREAM_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.STREAM_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, bytes.byteLength / 12, poses.length / 6);
    }
    if (separateDots || warmDots) drawDots(layout.dotList, classes);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    drawn = true;
    return true;
  }
  // A link alone can leave the first draw and multisample resolve cold.
  // Exercise both once on an unused offscreen texture, never on the pane.
  function warm(dst, width, height, warmDots) {
    if (!dst || !prepare(width, height) || (drawn && (!warmDots || dotVao))) return false;
    const layout = { items: [[]], flats: [[]], slid: [[]], dotList: [[1, 1, 1, 1]] };
    const classes = [{ ink: [0, 0, 0], part: 1, span: [] }];
    // A different vertex format can trigger a separate pipeline compile.
    // Exercise both formats here, on the same unused offscreen target.
    return render(dst, width, height, false, { W: width, H: height }, layout, classes, [0, 0, 0], warmDots);
  }
  return { warm, render };
}

function renderer(gl) {
  if (!gl?.createVertexArray) return null;
  if (!contexts.has(gl)) {
    contexts.set(gl, makeRenderer(gl));
    gl.canvas.addEventListener('webglcontextlost', () => contexts.delete(gl), { once: true });
  }
  return contexts.get(gl);
}

export function warmClockMesh(gl, dst, width, height, warmDots = false) {
  if (!dst || !(width >= 2 && height >= 2) || gl?.isContextLost?.()) return false;
  return !!renderer(gl)?.warm(dst, width, height, warmDots);
}

export function drawClockMesh(gl, dst, width, height, flip, pr, layout, classes, bg) {
  return !!bg && !!renderer(gl)?.render(dst, width, height, flip, pr, layout, classes, bg);
}

const pack = (r, g, b, a) => r | (g << 8) | (b << 16) | (Math.round(a * 255) << 24);
const disk = Array.from({ length: 9 }, (_, i) => [Math.cos(i * Math.PI / 8), Math.sin(i * Math.PI / 8)]);

// Reuse the same storage across all the scrolls and frames. A repeated
// vertex joins strips with two zero-area triangles, so there is one draw.
export function createClockMesh() {
  let xy = new Float32Array(49152), rgba = new Uint32Array(xy.buffer), used = 0;
  const ensure = (need) => {
    if (used + need <= xy.length) return;
    let cap = xy.length;
    while (used + need > cap) cap *= 2;
    const old = rgba;
    xy = new Float32Array(cap);
    rgba = new Uint32Array(xy.buffer);
    rgba.set(old);
  };
  const vertex = (x, y, c) => {
    if (used === xy.length) {
      const old = rgba;
      xy = new Float32Array(2 * xy.length);
      rgba = new Uint32Array(xy.buffer);
      rgba.set(old);
    }
    xy[used++] = x; xy[used++] = y; rgba[used++] = c;
  };
  const begin = (x, y, c) => {
    if (used) {
      vertex(xy[used - 3], xy[used - 2], rgba[used - 1]);
      vertex(x, y, c);
    }
    vertex(x, y, c);
  };
  // Catmull-Rom cubic flatness test matching clocks-view.js smoothAll/smoothRun:
  // returns subdivision steps [1..32] so chord error stays <= 0.25 CSS px on screen.
  // Below 120 px, SCROLLS[1]/[2] chord sagitta is already <= 0.21 px so the linear path is visually exact.
  const SMOOTH_MIN_PX = 120, VIEW_PAD = 64;
  function cubicSteps(x0, y0, x1, y1, x2, y2, x3, y3, frac, viewW, viewH) {
    const ux = 3 * x1 - 2 * x0 - x3, uy = 3 * y1 - 2 * y0 - y3;
    const vx = 3 * x2 - x0 - 2 * x3, vy = 3 * y2 - y0 - 2 * y3;
    const err2 = Math.max(ux * ux + uy * uy, vx * vx + vy * vy);
    if (!(err2 > 1.0)) return 1;
    if (viewW > 0) {
      const minX = Math.min(x0, x1, x2, x3), maxX = Math.max(x0, x1, x2, x3);
      if (maxX < -VIEW_PAD || minX > viewW + VIEW_PAD) return 1;
      const minY = Math.min(y0, y1, y2, y3), maxY = Math.max(y0, y1, y2, y3);
      if (maxY < -VIEW_PAD || minY > viewH + VIEW_PAD) return 1;
    }
    const need = Math.ceil(Math.sqrt(Math.sqrt(err2)) * frac);
    return Math.min(32, Math.max(1, need));
  }
  function emitStrokeSample(x0, y0, x1, y1, x2, y2, x3, y3, t, half, c, isStart) {
    let x, y, tx, ty;
    if (t <= 0) {
      x = x0; y = y0; tx = 3 * (x1 - x0); ty = 3 * (y1 - y0);
    } else if (t >= 1) {
      x = x3; y = y3; tx = 3 * (x3 - x2); ty = 3 * (y3 - y2);
    } else {
      const u = 1 - t, uu = u * u, tt = t * t;
      const w0 = uu * u, w1 = 3 * uu * t, w2 = 3 * u * tt, w3 = tt * t;
      x = w0 * x0 + w1 * x1 + w2 * x2 + w3 * x3;
      y = w0 * y0 + w1 * y1 + w2 * y2 + w3 * y3;
      tx = 3 * (uu * (x1 - x0) + 2 * u * t * (x2 - x1) + tt * (x3 - x2));
      ty = 3 * (uu * (y1 - y0) + 2 * u * t * (y2 - y1) + tt * (y3 - y2));
    }
    let l2 = tx * tx + ty * ty;
    if (!(l2 > 1e-18)) { tx = x3 - x0; ty = y3 - y0; l2 = tx * tx + ty * ty; }
    const d = half / (Math.sqrt(l2) || 1);
    (isStart ? begin : vertex)(x - ty * d, y + tx * d, c);
    vertex(x + ty * d, y - tx * d, c);
  }
  function band(p, n, tip, lo, hi, c, back, smooth = false, viewW = 0, viewH = 0, ka = 0, kb = -1) {
    if (!(hi > lo)) return;
    if (!smooth) {
      // Fast whole-integer rung path (100% of Scrolls fills and empty bands, zero Math.floor/t checks, one capacity ensure)
      if (!back && (lo | 0) === lo && (hi | 0) === hi) {
        const count = hi - lo + 1;
        ensure(6 * (count + 1));
        for (let j = lo; j <= hi; ++j) {
          const a = tip + j < n ? tip + j : tip + j - n, b = tip >= j ? tip - j : tip - j + n;
          const x = p[2 * a], y = p[2 * a + 1], z = p[2 * b], w = p[2 * b + 1];
          if (j === lo && used) {
            xy[used] = xy[used - 3]; xy[used + 1] = xy[used - 2]; rgba[used + 2] = rgba[used - 1]; used += 3;
            xy[used] = x; xy[used + 1] = y; rgba[used + 2] = c; used += 3;
          }
          xy[used] = x; xy[used + 1] = y; rgba[used + 2] = c; used += 3;
          xy[used] = z; xy[used + 1] = w; rgba[used + 2] = c; used += 3;
        }
        return;
      }
      // Each rung joins points equidistant from the tip. Insert the actual
      // front between two rungs so that filling never advances in steps.
      let start = true;
      for (let k = lo; ; k = Math.min(Math.floor(k) + 1, hi)) {
        const j = Math.floor(k), t = k - j;
        const a = tip + j < n ? tip + j : tip + j - n, b = tip >= j ? tip - j : tip - j + n;
        const u = a + 1 === n ? 0 : a + 1, v = b ? b - 1 : n - 1;
        // The hidden vertices project onto the limb. Connecting consecutive
        // hidden rungs cuts a chord across the front of the globe.
        const hidden = back && back[a] && back[b] && back[u] && back[v];
        if (!start || !hidden) {
          let x = p[2*a], y = p[2*a+1], z = p[2*b], w = p[2*b+1];
          if (t) {
            x += t * (p[2*u] - x); y += t * (p[2*u+1] - y);
            z += t * (p[2*v] - z); w += t * (p[2*v+1] - w);
          }
          if (start) begin(x, y, c); else vertex(x, y, c);
          vertex(z, w, c);
        }
        start = hidden;
        if (k >= hi) break;
      }
      return;
    }
    const last = n >> 1, endJ = Math.min(last - 1, Math.floor(hi - 1e-12));
    let start = true;
    for (let j = Math.max(0, Math.floor(lo)); j <= endJ; ++j) {
      const tA = lo > j ? lo - j : 0, tB = hi < j + 1 ? hi - j : 1;
      if (!(tB > tA)) continue;
      const a = tip + j < n ? tip + j : tip + j - n, b = tip >= j ? tip - j : tip - j + n;
      const u = a + 1 === n ? 0 : a + 1, v = b ? b - 1 : n - 1;
      if (back && back[a] && back[b] && back[u] && back[v]) { start = true; continue; }
      const hL0 = a ? a - 1 : n - 1, kL0 = u + 1 === n ? 0 : u + 1;
      const hL = (ka > 0 && j === ka) || (back && (back[hL0] || back[a])) ? a : hL0;
      const kL = (kb >= 0 && kb < last && j + 1 === kb) || (back && (back[kL0] || back[u])) ? u : kL0;
      const lx0 = p[2 * a], ly0 = p[2 * a + 1], lx3 = p[2 * u], ly3 = p[2 * u + 1];
      const lx1 = lx0 + (lx3 - p[2 * hL]) / 6, ly1 = ly0 + (ly3 - p[2 * hL + 1]) / 6;
      const lx2 = lx3 - (p[2 * kL] - lx0) / 6, ly2 = ly3 - (p[2 * kL + 1] - ly0) / 6;
      const hR0 = b + 1 === n ? 0 : b + 1, kR0 = v ? v - 1 : n - 1;
      const hR = (ka > 0 && j === ka) || (back && (back[hR0] || back[b])) ? b : hR0;
      const kR = (kb >= 0 && kb < last && j + 1 === kb) || (back && (back[kR0] || back[v])) ? v : kR0;
      const rx0 = p[2 * b], ry0 = p[2 * b + 1], rx3 = p[2 * v], ry3 = p[2 * v + 1];
      const rx1 = rx0 + (rx3 - p[2 * hR]) / 6, ry1 = ry0 + (ry3 - p[2 * hR + 1]) / 6;
      const rx2 = rx3 - (p[2 * kR] - rx0) / 6, ry2 = ry3 - (p[2 * kR + 1] - ry0) / 6;
      const frac = tB - tA;
      const steps = Math.max(
        cubicSteps(lx0, ly0, lx1, ly1, lx2, ly2, lx3, ly3, frac, viewW, viewH),
        cubicSteps(rx0, ry0, rx1, ry1, rx2, ry2, rx3, ry3, frac, viewW, viewH)
      );
      for (let s = start ? 0 : 1; s <= steps; ++s) {
        const t = s === 0 ? tA : s === steps ? tB : tA + (frac * s) / steps;
        let lx, ly, rx, ry;
        if (t <= 0) { lx = lx0; ly = ly0; rx = rx0; ry = ry0; }
        else if (t >= 1) { lx = lx3; ly = ly3; rx = rx3; ry = ry3; }
        else {
          const om = 1 - t, o2 = om * om, t2 = t * t;
          const w0 = o2 * om, w1 = 3 * o2 * t, w2 = 3 * om * t2, w3 = t2 * t;
          lx = w0 * lx0 + w1 * lx1 + w2 * lx2 + w3 * lx3;
          ly = w0 * ly0 + w1 * ly1 + w2 * ly2 + w3 * ly3;
          rx = w0 * rx0 + w1 * rx1 + w2 * rx2 + w3 * rx3;
          ry = w0 * ry0 + w1 * ry1 + w2 * ry2 + w3 * ry3;
        }
        if (start) { begin(lx, ly, c); start = false; } else vertex(lx, ly, c);
        vertex(rx, ry, c);
      }
    }
  }
  // A centred stroke in CSS pixels. Join the sides at each sample with
  // the normal of its tangent. No stroke goes around the hidden limb.
  function edge(p, n, back, half, c, smooth = false, viewW = 0, viewH = 0) {
    if (!smooth) {
      if (!back) {
        ensure(6 * (n + 2));
        for (let i = 0; i <= n; ++i) {
          const j = i === n ? 0 : i, prev = j ? j - 1 : n - 1, next = j + 1 === n ? 0 : j + 1;
          const dx = p[2 * next] - p[2 * prev], dy = p[2 * next + 1] - p[2 * prev + 1];
          const d = half / (Math.sqrt(dx * dx + dy * dy) || 1), x = p[2 * j], y = p[2 * j + 1];
          const nx = -dy * d, ny = dx * d;
          if (i === 0 && used) {
            xy[used] = xy[used - 3]; xy[used + 1] = xy[used - 2]; rgba[used + 2] = rgba[used - 1]; used += 3;
            xy[used] = x + nx; xy[used + 1] = y + ny; rgba[used + 2] = c; used += 3;
          }
          xy[used] = x + nx; xy[used + 1] = y + ny; rgba[used + 2] = c; used += 3;
          xy[used] = x - nx; xy[used + 1] = y - ny; rgba[used + 2] = c; used += 3;
        }
        return;
      }
      let open = false;
      for (let i = 0; i <= n; ++i) {
        const j = i === n ? 0 : i, prev = j ? j - 1 : n - 1, next = j + 1 === n ? 0 : j + 1;
        const start = !open;
        if (start && back[j] && back[next]) continue;
        const dx = p[2*next] - p[2*prev], dy = p[2*next+1] - p[2*prev+1];
        const d = half / (Math.sqrt(dx*dx + dy*dy) || 1), x = p[2*j], y = p[2*j+1];
        (start ? begin : vertex)(x - dy*d, y + dx*d, c);
        vertex(x + dy*d, y - dx*d, c);
        open = !(back[j] && back[next]);
      }
      return;
    }
    let open = false;
    for (let j = 0; j < n; ++j) {
      const next = j + 1 === n ? 0 : j + 1;
      if (back && back[j] && back[next]) { open = false; continue; }
      const prev0 = j ? j - 1 : n - 1, after0 = next + 1 === n ? 0 : next + 1;
      const h = back && (back[prev0] || back[j]) ? j : prev0;
      const k = back && (back[after0] || back[next]) ? next : after0;
      const x0 = p[2 * j], y0 = p[2 * j + 1], x3 = p[2 * next], y3 = p[2 * next + 1];
      const x1 = x0 + (x3 - p[2 * h]) / 6, y1 = y0 + (y3 - p[2 * h + 1]) / 6;
      const x2 = x3 - (p[2 * k] - x0) / 6, y2 = y3 - (p[2 * k + 1] - y0) / 6;
      const steps = cubicSteps(x0, y0, x1, y1, x2, y2, x3, y3, 1, viewW, viewH);
      if (!open) { emitStrokeSample(x0, y0, x1, y1, x2, y2, x3, y3, 0, half, c, true); open = true; }
      for (let s = 1; s <= steps; ++s) emitStrokeSample(x0, y0, x1, y1, x2, y2, x3, y3, s / steps, half, c, false);
    }
  }
  const sL = [0, 0, 0], sR = [0, 0, 0], sA = [0, 0, 0], sB = [0, 0, 0], sC = [0, 0, 0], sD = [0, 0, 0];
  const clipA = Array.from({ length: 6 }, () => [0, 0, 0]);
  const clipB = Array.from({ length: 8 }, () => [0, 0, 0]);
  const clipTri = [null, null, null];
  const chainX = [], chainY = [];
  function flushChain(xs, ys, len, closed, half, c) {
    if (len < 2) return;
    const end = closed ? len : len - 1;
    for (let k = 0; k <= end; ++k) {
      const idx = k === len ? 0 : k;
      const prev = closed ? (idx ? idx - 1 : len - 1) : (idx ? idx - 1 : 0);
      const next = closed ? (idx + 1 === len ? 0 : idx + 1) : (idx + 1 < len ? idx + 1 : len - 1);
      const dx = xs[next] - xs[prev], dy = ys[next] - ys[prev];
      const d = half / (Math.sqrt(dx * dx + dy * dy) || 1), x = xs[idx], y = ys[idx];
      (k ? vertex : begin)(x - dy * d, y + dx * d, c);
      vertex(x + dy * d, y - dx * d, c);
    }
  }
  function strokeSeg(ax, ay, bx, by, half, c) {
    const dx = bx - ax, dy = by - ay, d = half / (Math.sqrt(dx * dx + dy * dy) || 1);
    const nx = -dy * d, ny = dx * d;
    begin(ax + nx, ay + ny, c);
    vertex(ax - nx, ay - ny, c);
    vertex(bx + nx, by + ny, c);
    vertex(bx - nx, by - ny, c);
  }
  function wrapIdx(i, n) {
    const r = i % n;
    return r < 0 ? r + n : r;
  }
  function normVec(o, x, y, z) {
    const l = Math.sqrt(x * x + y * y + z * z) || 1;
    o[0] = x / l; o[1] = y / l; o[2] = z / l;
  }
  // Reusable per-scroll S^2 lattice buffers (SC5): each integer rung × column sample on a globe
  // scroll is computed once per build() and shared across adjacent columns and both empty/fill stages.
  const globeGrids = [], globeMeta = [];
  let rowFracA = new Float64Array(24), rowFracB = new Float64Array(24);
  function ensureGlobeGrid(idx, need) {
    let g = globeGrids[idx];
    if (!g || g.length < need) g = globeGrids[idx] = new Float64Array(Math.max(need, g ? g.length * 2 : 512));
    return g;
  }
  function fillSphereRow(p3, n, tip, last, k, cols, out, off) {
    const j = Math.floor(k), t = k - j;
    let lx, ly, lz, rx, ry, rz;
    if (j >= last) {
      const a = 3 * wrapIdx(tip + last, n), b = 3 * wrapIdx(tip - last, n);
      lx = p3[a]; ly = p3[a + 1]; lz = p3[a + 2];
      rx = p3[b]; ry = p3[b + 1]; rz = p3[b + 2];
    } else if (t === 0) {
      const a = 3 * wrapIdx(tip + j, n), b = 3 * wrapIdx(tip - j, n);
      const ll = Math.sqrt(p3[a] * p3[a] + p3[a + 1] * p3[a + 1] + p3[a + 2] * p3[a + 2]) || 1;
      const rl = Math.sqrt(p3[b] * p3[b] + p3[b + 1] * p3[b + 1] + p3[b + 2] * p3[b + 2]) || 1;
      lx = p3[a] / ll; ly = p3[a + 1] / ll; lz = p3[a + 2] / ll;
      rx = p3[b] / rl; ry = p3[b + 1] / rl; rz = p3[b + 2] / rl;
    } else {
      const a = 3 * wrapIdx(tip + j, n), ua = 3 * wrapIdx(tip + j + 1, n);
      const b = 3 * wrapIdx(tip - j, n), vb = 3 * wrapIdx(tip - j - 1, n);
      const sx = p3[a] + t * (p3[ua] - p3[a]), sy = p3[a + 1] + t * (p3[ua + 1] - p3[a + 1]), sz = p3[a + 2] + t * (p3[ua + 2] - p3[a + 2]);
      const ll = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1;
      lx = sx / ll; ly = sy / ll; lz = sz / ll;
      const tx = p3[b] + t * (p3[vb] - p3[b]), ty = p3[b + 1] + t * (p3[vb + 1] - p3[b + 1]), tz = p3[b + 2] + t * (p3[vb + 2] - p3[b + 2]);
      const rl = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
      rx = tx / rl; ry = ty / rl; rz = tz / rl;
    }
    const invCols = 1 / cols;
    for (let col = 0; col <= cols; ++col) {
      const u = col * invCols, q = off + 3 * col;
      if (col === 0 && j < last) {
        out[q] = lx; out[q + 1] = ly; out[q + 2] = lz;
      } else if (col === cols && j < last) {
        out[q] = rx; out[q + 1] = ry; out[q + 2] = rz;
      } else {
        const vx = (1 - u) * lx + u * rx, vy = (1 - u) * ly + u * ry, vz = (1 - u) * lz + u * rz;
        const l = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1;
        out[q] = vx / l; out[q + 1] = vy / l; out[q + 2] = vz / l;
      }
    }
  }
  function buildSphereGrid(idx, p3, M, cols) {
    const n = M.n, tip = M.tip, last = M.rl.length - 1, stride = 3 * (cols + 1);
    const grid = ensureGlobeGrid(idx, (last + 1) * stride);
    for (let j = 0; j <= last; ++j) fillSphereRow(p3, n, tip, last, j, cols, grid, j * stride);
    return grid;
  }
  function emitClippedTri(P0, P1, P2, c, cx, cy, R) {
    clipTri[0] = P0; clipTri[1] = P1; clipTri[2] = P2;
    let m = 0;
    for (let e = 0; e < 3; ++e) {
      const P = clipTri[e], Q = clipTri[e === 2 ? 0 : e + 1], pIn = P[2] >= 0, qIn = Q[2] >= 0;
      if (pIn) { clipA[m][0] = P[0]; clipA[m][1] = P[1]; clipA[m][2] = P[2]; m++; }
      if (pIn !== qIn) {
        const s = P[2] / (P[2] - Q[2]);
        const x = P[0] + s * (Q[0] - P[0]), y = P[1] + s * (Q[1] - P[1]), l = Math.sqrt(x * x + y * y) || 1;
        clipA[m][0] = x / l; clipA[m][1] = y / l; clipA[m][2] = 0; m++;
      }
    }
    if (m < 3) return;
    // Refine limb edges where clipped chords span an arc so the globe limb stays circular.
    let nOut = 0;
    for (let i = 0; i < m; ++i) {
      const A = clipA[i], B = clipA[i + 1 === m ? 0 : i + 1];
      clipB[nOut][0] = A[0]; clipB[nOut][1] = A[1]; clipB[nOut][2] = A[2]; nOut++;
      if (A[2] === 0 && B[2] === 0 && ((A[0] - B[0]) * (A[0] - B[0]) + (A[1] - B[1]) * (A[1] - B[1]) > 0.001)) {
        const x = A[0] + B[0], y = A[1] + B[1], l = Math.sqrt(x * x + y * y) || 1;
        clipB[nOut][0] = x / l; clipB[nOut][1] = y / l; clipB[nOut][2] = 0; nOut++;
      }
    }
    begin(cx + R * clipB[0][0], cy - R * clipB[0][1], c);
    vertex(cx + R * clipB[1][0], cy - R * clipB[1][1], c);
    for (let lo = 2, hi = nOut - 1; lo <= hi; lo++, hi--) {
      vertex(cx + R * clipB[hi][0], cy - R * clipB[hi][1], c);
      if (lo < hi) vertex(cx + R * clipB[lo][0], cy - R * clipB[lo][1], c);
    }
  }
  function band3D(grid, p3, M, lo, hi, c, limb, cols) {
    if (!(hi > lo)) return;
    const n = M.n, tip = M.tip, last = M.rl.length - 1, cx = limb.cx, cy = limb.cy, R = limb.R;
    const stride = 3 * (cols + 1);
    if (rowFracA.length < stride) { rowFracA = new Float64Array(stride); rowFracB = new Float64Array(stride); }
    const loInt = Math.abs(lo - Math.round(lo)) < 1e-12 ? Math.round(lo) : -1;
    const hiInt = Math.abs(hi - Math.round(hi)) < 1e-12 ? Math.round(hi) : -1;
    if (loInt < 0) fillSphereRow(p3, n, tip, last, lo, cols, rowFracA, 0);
    if (hiInt < 0) fillSphereRow(p3, n, tip, last, hi, cols, rowFracB, 0);
    for (let col = 0; col < cols; ++col) {
      const c0 = 3 * col, c1 = c0 + 3;
      let k0 = lo, stripOpen = false;
      const src0 = loInt >= 0 ? grid : rowFracA, off0 = loInt >= 0 ? loInt * stride : 0;
      sA[0] = src0[off0 + c0]; sA[1] = src0[off0 + c0 + 1]; sA[2] = src0[off0 + c0 + 2];
      sB[0] = src0[off0 + c1]; sB[1] = src0[off0 + c1 + 1]; sB[2] = src0[off0 + c1 + 2];
      while (k0 < hi - 1e-9) {
        const k1 = Math.min(Math.floor(k0 + 1e-9) + 1, hi);
        const isHi = k1 === hi && hiInt < 0;
        const src1 = isHi ? rowFracB : grid, off1 = isHi ? 0 : Math.round(k1) * stride;
        sC[0] = src1[off1 + c1]; sC[1] = src1[off1 + c1 + 1]; sC[2] = src1[off1 + c1 + 2];
        sD[0] = src1[off1 + c0]; sD[1] = src1[off1 + c0 + 1]; sD[2] = src1[off1 + c0 + 2];
        if (sA[2] < 0 && sB[2] < 0 && sC[2] < 0 && sD[2] < 0) {
          stripOpen = false;
        } else if (sA[2] >= 0 && sB[2] >= 0 && sC[2] >= 0 && sD[2] >= 0) {
          if (!stripOpen) {
            begin(cx + R * sA[0], cy - R * sA[1], c);
            vertex(cx + R * sB[0], cy - R * sB[1], c);
            stripOpen = true;
          }
          vertex(cx + R * sD[0], cy - R * sD[1], c);
          vertex(cx + R * sC[0], cy - R * sC[1], c);
        } else {
          stripOpen = false;
          emitClippedTri(sA, sB, sC, c, cx, cy, R);
          emitClippedTri(sA, sC, sD, c, cx, cy, R);
        }
        sA[0] = sD[0]; sA[1] = sD[1]; sA[2] = sD[2];
        sB[0] = sC[0]; sB[1] = sC[1]; sB[2] = sC[2];
        k0 = k1;
      }
    }
  }
  function edge3D(p3, n, half, c, limb, px) {
    const cx = limb.cx, cy = limb.cy, R = limb.R;
    let startI = -1;
    for (let i = 0; i < n; ++i) { if (p3[3 * i + 2] < 0) { startI = i; break; } }
    const allFront = startI < 0;
    if (allFront) startI = 0;
    const subEdge = px > 60;
    chainX.length = 0; chainY.length = 0;
    const pushPt = (vx, vy, vz) => { chainX.push(cx + R * vx); chainY.push(cy - R * vy); };
    const pushSeg = (ax, ay, az, bx, by, bz) => {
      if (az < 0 && bz < 0) {
        if (chainX.length >= 2) flushChain(chainX, chainY, chainX.length, false, half, c);
        chainX.length = 0; chainY.length = 0;
        return;
      }
      if (az < 0) {
        const s = az / (az - bz);
        const mx = ax + s * (bx - ax), my = ay + s * (by - ay), l = Math.sqrt(mx * mx + my * my) || 1;
        chainX.length = 0; chainY.length = 0;
        pushPt(mx / l, my / l, 0);
        pushPt(bx, by, bz);
      } else if (bz < 0) {
        if (!chainX.length) pushPt(ax, ay, az);
        const s = az / (az - bz);
        const mx = ax + s * (bx - ax), my = ay + s * (by - ay), l = Math.sqrt(mx * mx + my * my) || 1;
        pushPt(mx / l, my / l, 0);
        flushChain(chainX, chainY, chainX.length, false, half, c);
        chainX.length = 0; chainY.length = 0;
      } else {
        if (!chainX.length) pushPt(ax, ay, az);
        if (!allFront || chainX.length < n * 2) pushPt(bx, by, bz);
      }
    };
    if (allFront && subEdge) {
      for (let i = 0; i < n; ++i) {
        const j = i + 1 === n ? 0 : i + 1;
        const ax = p3[3 * i], ay = p3[3 * i + 1], az = p3[3 * i + 2];
        const bx = p3[3 * j], by = p3[3 * j + 1], bz = p3[3 * j + 2];
        pushPt(ax, ay, az);
        if (ax * bx + ay * by + az * bz < 0.9985) {
          const mx = ax + bx, my = ay + by, mz = az + bz, ml = Math.sqrt(mx * mx + my * my + mz * mz) || 1;
          pushPt(mx / ml, my / ml, mz / ml);
        }
      }
      flushChain(chainX, chainY, chainX.length, true, half, c);
      chainX.length = 0; chainY.length = 0;
      return;
    }
    if (allFront) {
      for (let i = 0; i < n; ++i) pushPt(p3[3 * i], p3[3 * i + 1], p3[3 * i + 2]);
      flushChain(chainX, chainY, chainX.length, true, half, c);
      chainX.length = 0; chainY.length = 0;
      return;
    }
    for (let step = 0; step < n; ++step) {
      const i = (startI + step) % n, j = i + 1 === n ? 0 : i + 1;
      const ax = p3[3 * i], ay = p3[3 * i + 1], az = p3[3 * i + 2];
      const bx = p3[3 * j], by = p3[3 * j + 1], bz = p3[3 * j + 2];
      if (subEdge && ax * bx + ay * by + az * bz < 0.9985 && (az >= -0.05 || bz >= -0.05)) {
        const mx = ax + bx, my = ay + by, mz = az + bz, ml = Math.sqrt(mx * mx + my * my + mz * mz) || 1;
        const nx = mx / ml, ny = my / ml, nz = mz / ml;
        pushSeg(ax, ay, az, nx, ny, nz);
        pushSeg(nx, ny, nz, bx, by, bz);
      } else {
        pushSeg(ax, ay, az, bx, by, bz);
      }
    }
    if (chainX.length >= 2) flushChain(chainX, chainY, chainX.length, false, half, c);
    chainX.length = 0; chainY.length = 0;
  }
  function edgeRuns(p, n, tip, last, runs, back, half, c, smooth = false, viewW = 0, viewH = 0) {
    const at = (i) => ((i % n) + n) % n;
    if (!smooth) {
      for (let r = 0; r < runs.length; r += 2) {
        const ka = runs[r], kb = runs[r + 1];
        for (let side = 0; side < 2; ++side) {
          chainX.length = 0; chainY.length = 0;
          for (let k = ka; k < kb; ++k) {
            const i = at(side ? tip - k - 1 : tip + k), j = at(i + 1);
            if (back && back[i] && back[j]) {
              if (chainX.length >= 2) flushChain(chainX, chainY, chainX.length, false, half, c);
              chainX.length = 0; chainY.length = 0;
              continue;
            }
            if (!chainX.length) { chainX.push(p[2 * i]); chainY.push(p[2 * i + 1]); }
            chainX.push(p[2 * j]); chainY.push(p[2 * j + 1]);
          }
          if (chainX.length >= 2) flushChain(chainX, chainY, chainX.length, false, half, c);
          chainX.length = 0; chainY.length = 0;
        }
      }
      return;
    }
    for (let r = 0; r < runs.length; r += 2) {
      const ka = runs[r], kb = runs[r + 1];
      for (let side = 0; side < 2; ++side) {
        let open = false;
        for (let k = ka; k < kb; ++k) {
          const i = at(side ? tip - k : tip + k), j = at(side ? tip - k - 1 : tip + k + 1);
          if (back && back[i] && back[j]) { open = false; continue; }
          const h0 = at(side ? i + 1 : i - 1), k0 = at(side ? j - 1 : j + 1);
          const h = (k === ka && ka > 0) || (back && (back[h0] || back[i])) ? i : h0;
          const kn = (k + 1 === kb && kb < last) || (back && (back[k0] || back[j])) ? j : k0;
          const x0 = p[2 * i], y0 = p[2 * i + 1], x3 = p[2 * j], y3 = p[2 * j + 1];
          const x1 = x0 + (x3 - p[2 * h]) / 6, y1 = y0 + (y3 - p[2 * h + 1]) / 6;
          const x2 = x3 - (p[2 * kn] - x0) / 6, y2 = y3 - (p[2 * kn + 1] - y0) / 6;
          const steps = cubicSteps(x0, y0, x1, y1, x2, y2, x3, y3, 1, viewW, viewH);
          if (!open) { emitStrokeSample(x0, y0, x1, y1, x2, y2, x3, y3, 0, half, c, true); open = true; }
          for (let s = 1; s <= steps; ++s) emitStrokeSample(x0, y0, x1, y1, x2, y2, x3, y3, s / steps, half, c, false);
        }
      }
    }
  }
  let rimSegs = 0, rimCos = null, rimSin = null;
  function emitRimRing(ring, rgb, pad) {
    const { cx, cy, Rpx, stops } = ring;
    if (!(Rpx > 0) || !stops || stops.length < 2) return;
    const segs = Math.max(96, Math.min(360, Math.ceil(Math.PI * Math.sqrt(Math.max(16, Rpx) / 0.1))));
    if (segs !== rimSegs) {
      rimSegs = segs;
      rimCos = new Float32Array(segs + 1);
      rimSin = new Float32Array(segs + 1);
      for (let i = 0; i <= segs; ++i) {
        const a = (2 * Math.PI * i) / segs;
        rimCos[i] = Math.cos(a);
        rimSin[i] = Math.sin(a);
      }
    }
    const r = rgb[0], g = rgb[1], b = rgb[2], lastStop = stops.length - 1;
    for (let s = 0; s < lastStop; ++s) {
      const r0 = stops[s].r;
      const r1 = s + 1 === lastStop ? stops[s + 1].r + pad : stops[s + 1].r;
      if (!(r1 > r0 + 1e-4)) continue;
      const c0 = pack(r, g, b, stops[s].w), c1 = pack(r, g, b, stops[s + 1].w);
      for (let i = 0; i <= segs; ++i) {
        const cs = rimCos[i], sn = rimSin[i];
        (i ? vertex : begin)(cx + r0 * cs, cy + r0 * sn, c0);
        vertex(cx + r1 * cs, cy + r1 * sn, c1);
      }
    }
  }
  const own = new Float32Array(2 * SCROLLS[0].n);
  const build = (layout, cls, dark, phase = -1, opts = null) => {
    used = 0;
    const pass = opts?.pass || 'all';
    const emptyFirst = !!opts?.emptyFirst;
    const skipCoveredEmpty = !!opts?.skipCoveredEmpty;
    const viewW = opts?.viewW || 0, viewH = opts?.viewH || 0;
    const stages = emptyFirst ? ['empty', 'rest'] : [pass];
    const tint = (a) => dark ? pack(255, 255, 255, a) : pack(20, 30, 45, a);
    const emptyA = dark ? 0.10 : 0.09, lineA = dark ? 0.42 : 0.50, line0 = tint(lineA), ground = opts?.emptyColor;
    // (the empty scroll's tint: laid over what is there, or, where the ground is given, that tint on the ground, whole)
    const emptyOf = (k) => (ground === undefined ? tint(emptyA * k) : k < 1 ? ((ground & 0xffffff) | (Math.round(255 * k) << 24)) >>> 0 : ground);
    const empty0 = emptyOf(1);
    const emptyRgb = emptyRgbOf(opts?.rimBg || null, dark);
    globeMeta.length = 0;
    for (const stage of stages) {
      const doEmpty = stage !== 'rest', doRest = stage !== 'empty';
      if (doEmpty && phase < 0 && layout.rimRing && cls.length) {
        const rgb = clockRimColor(cls, dark, opts?.rimBg || null, layout.rimCover);
        if (rgb) emitRimRing(layout.rimRing, rgb, opts?.rimPad || 0);
      }
      let gIdx = 0;
      for (let v = 0; v < cls.length; ++v) {
        if (phase >= 0 && phase !== v) continue;
        const { part, span, ink, sweep } = cls[v];
        const r = Math.round(255 * ink[0]), g = Math.round(255 * ink[1]), b = Math.round(255 * ink[2]);
        const fill0 = pack(r, g, b, 1);
        const sliceMix = sweep ? sweep[0].slices.map((sl) => {
          const mc = clockMixRgb(emptyRgb, ink, sl.a);
          return [Math.round(255 * mc[0]), Math.round(255 * mc[1]), Math.round(255 * mc[2])];
        }) : null;
        for (const list of [layout.items[v], layout.flats[v], layout.slid[v]]) for (const it of list) {
          const M = SCROLLS[it.lod], range = span[it.lod], sw = sweep ? sweep[it.lod] : null, last = M.rl.length - 1;
          const solidRange = sw ? sw.solid : range;
          const solids = sw ? sw.solids : (range ? [range] : []);
          const slices = sw ? sw.slices : null;
          const hasFill = solids.length > 0 || !!(slices && slices.length > 0);
          // (how much of the scroll there is at its size, and of its outline: clocks.js. A globe's outline is whole at any size)
          const body = it.px === undefined ? 1 : clockBody(it.px), drawn = it.px === undefined ? 1 : it.limb ? body : clockEdge(it.px);
          const empty = body < 1 ? emptyOf(body) : empty0, fill = body < 1 ? pack(r, g, b, body) : fill0;
          const line = drawn < 1 ? tint(lineA * drawn) : line0, half = 0.375 + 0.125 * drawn;
          const sliceColor = (si) => { const mc = sliceMix[si]; return pack(mc[0], mc[1], mc[2], body); };
          // SC7: when opaque fill covers the full ladder [0, last], the empty band underneath is wholly occluded.
          const needEmpty = doEmpty && !(skipCoveredEmpty && body === 1 && solidRange && solidRange[0] <= 0 && solidRange[1] >= last);
          if (it.cells) {
            const cs = it.cells;
            if (needEmpty) {
              for (let q = 0; q < cs.length; q += 12) {
                if (!(cs[q + 9] > cs[q + 8])) continue;
                begin(cs[q], cs[q + 1], empty); vertex(cs[q + 2], cs[q + 3], empty);
                vertex(cs[q + 6], cs[q + 7], empty); vertex(cs[q + 4], cs[q + 5], empty);
              }
            }
            if (doRest && hasFill) {
              const emitCells = (rLo, rHi, col) => {
                for (let q = 0; q < cs.length; q += 12) {
                  const s0 = cs[q + 8], s1 = cs[q + 9], lo = Math.max(rLo, s0), hi = Math.min(rHi, s1);
                  if (!(s1 > s0) || !(hi > lo)) continue;
                  const fa = (lo - s0) / (s1 - s0), fb = (hi - s0) / (s1 - s0);
                  const ax = cs[q], ay = cs[q + 1], bx = cs[q + 2], by = cs[q + 3], cx = cs[q + 4], cy = cs[q + 5], dx = cs[q + 6], dy = cs[q + 7];
                  begin(ax + fa * (bx - ax), ay + fa * (by - ay), col);
                  vertex(ax + fb * (bx - ax), ay + fb * (by - ay), col);
                  vertex(dx + fa * (cx - dx), dy + fa * (cy - dy), col);
                  vertex(dx + fb * (cx - dx), dy + fb * (cy - dy), col);
                }
              };
              if (slices) for (let si = 0; si < slices.length; si++) emitCells(slices[si].r0, slices[si].r1, sliceColor(si));
              for (let sr = 0; sr < solids.length; sr++) emitCells(solids[sr][0], solids[sr][1], fill);
            }
            if (doRest && drawn > 0) {
              for (let q = 0; q < cs.length; q += 12) {
                if (!(cs[q + 9] > cs[q + 8])) continue;
                if (cs[q + 10]) strokeSeg(cs[q], cs[q + 1], cs[q + 2], cs[q + 3], half, line);
                if (cs[q + 11]) strokeSeg(cs[q + 6], cs[q + 7], cs[q + 4], cs[q + 5], half, line);
              }
            }
            continue;
          }
          if (it.pts3 && it.limb) {
            const cols = it.cols || (it.px > 160 ? 6 : it.px > 96 ? 4 : it.px > 24 ? 2 : 1);
            const idx = gIdx++;
            let grid = globeMeta[idx];
            if (!grid && (needEmpty || (doRest && hasFill))) {
              grid = globeMeta[idx] = buildSphereGrid(idx, it.pts3, M, cols);
            }
            if (needEmpty) band3D(grid, it.pts3, M, 0, last, empty, it.limb, cols);
            if (doRest && hasFill) {
              if (slices) for (let si = 0; si < slices.length; si++) band3D(grid, it.pts3, M, slices[si].r0, slices[si].r1, sliceColor(si), it.limb, cols);
              for (let sr = 0; sr < solids.length; sr++) band3D(grid, it.pts3, M, solids[sr][0], solids[sr][1], fill, it.limb, cols);
            }
            if (doRest && drawn > 0) edge3D(it.pts3, M.n, half, line, it.limb, it.px || 0);
            continue;
          }
          const pts = it.pts || own;
          if (it.mat) {
            const m = it.mat;
            for (let j = 0; j < M.n; ++j) {
              const x = M.poly[j][0], y = M.poly[j][1];
              pts[2*j] = m.a*x + m.c*y + m.e; pts[2*j+1] = m.b*x + m.d*y + m.f;
            }
          }
          const runs = it.runs, smooth = !it.flat && (it.px || 0) >= SMOOTH_MIN_PX;
          if (runs && (runs.length !== 2 || runs[0] !== 0 || runs[1] !== last)) {
            if (needEmpty) for (let r0 = 0; r0 < runs.length; r0 += 2) band(pts, M.n, M.tip, runs[r0], runs[r0 + 1], empty, it.back, smooth, viewW, viewH, runs[r0], runs[r0 + 1]);
            if (doRest && hasFill) {
              const emitRuns = (rLo, rHi, col) => {
                for (let r0 = 0; r0 < runs.length; r0 += 2) {
                  const lo = Math.max(rLo, runs[r0]), hi = Math.min(rHi, runs[r0 + 1]);
                  if (hi > lo) band(pts, M.n, M.tip, lo, hi, col, it.back, smooth, viewW, viewH, runs[r0], runs[r0 + 1]);
                }
              };
              if (slices) for (let si = 0; si < slices.length; si++) emitRuns(slices[si].r0, slices[si].r1, sliceColor(si));
              for (let sr = 0; sr < solids.length; sr++) emitRuns(solids[sr][0], solids[sr][1], fill);
            }
            if (doRest && drawn > 0) edgeRuns(pts, M.n, M.tip, last, runs, it.back, half, line, smooth, viewW, viewH);
          } else {
            if (needEmpty) {
              // A filling or draining clock covers whole rungs from one end.
              // Keep the entire interval at the fractional front underneath it.
              const trim = skipCoveredEmpty && body === 1 && !it.back && !it.limb && solidRange;
              const lo = trim && solidRange[0] === 0 ? Math.floor(solidRange[1]) : 0;
              const hi = trim && solidRange[1] === last ? Math.ceil(solidRange[0]) : last;
              band(pts, M.n, M.tip, lo, hi, empty, it.back, smooth, viewW, viewH);
            }
            if (doRest && hasFill) {
              if (slices) for (let si = 0; si < slices.length; si++) band(pts, M.n, M.tip, slices[si].r0, slices[si].r1, sliceColor(si), it.back, smooth, viewW, viewH);
              for (let sr = 0; sr < solids.length; sr++) band(pts, M.n, M.tip, solids[sr][0], solids[sr][1], fill, it.back, smooth, viewW, viewH);
            }
            if (doRest && drawn > 0) edge(pts, M.n, it.back, half, line, smooth, viewW, viewH);
          }
        }
        if (doRest && !opts?.separateDots) {
          const dots = layout.dotList[v];
          for (let j = 0; j < dots.length; j += 4) {
            const c = pack(r, g, b, (0.25 + 0.75 * part) * dots[j+3]);
            for (let i = 0; i <= 8; ++i) {
              const x = dots[j] + disk[i][0] * dots[j+2], y = disk[i][1] * dots[j+2];
              (i ? vertex : begin)(x, dots[j+1] + y, c);
              vertex(x, dots[j+1] - y, c);
            }
          }
        }
      }
    }
    return rgba.subarray(0, used);
  };
  return { build };
}
