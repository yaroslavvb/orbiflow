// Draw the same projected ladders as clocks-view straight into the shutter's
// source. Uploading a whole 2D canvas forces WebKit to finish all its paths
// synchronously. Here only positions and colours cross that boundary.
import { SCROLLS, clockBody, clockEdge } from './clocks.js';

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
  function drawDots(dots, { ink, part }) {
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
    const count = dots.length / 4, size = 7 * count;
    if (!rows || size > rows.length) {
      rows = new Float32Array(Math.max(size, rows ? 2 * rows.length : 4096));
      colours = new Uint32Array(rows.buffer);
    }
    const r = Math.round(255 * ink[0]), g = Math.round(255 * ink[1]), b = Math.round(255 * ink[2]);
    for (let i = 0, j = 0; i < dots.length; i += 4, j += 7) {
      // rows[j+1] and rows[j+3] stay zero (a scale and translation).
      rows[j] = rows[j+4] = dots[i+2];
      rows[j+2] = dots[i];
      rows[j+5] = dots[i+1];
      colours[j+6] = pack(r, g, b, (0.25 + 0.75 * part) * dots[i+3]);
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
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.RGBA8, w, h);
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
    // Splitting off the last batch preserves the paint order. With several
    // phases, or too few dots to justify a draw, keep one combined strip.
    const separateDots = !repeat && classes.length === 1 && layout.dotList[0].length >= 4 * CLOCK_DOT_BATCH;
    const opts = { emptyFirst: true, emptyColor, separateDots };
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
    if (separateDots || warmDots) drawDots(layout.dotList[0], classes[0]);
    // (the marks over the scrolls, where the page's painter has told them to a pen: ink-pen.js)
    if (pr.marks) {
      const bytes = mesh.strokes(pr.marks);
      if (!bytes) { gl.disable(gl.BLEND); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); return false; }
      if (bytes.byteLength) {
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, transforms);
        gl.bufferData(gl.ARRAY_BUFFER, identity, gl.STREAM_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.STREAM_DRAW);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, bytes.byteLength / 12, 1);
      }
    }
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
  function band(p, n, tip, lo, hi, c, back) {
    if (!(hi > lo)) return;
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
  }
  // A centred stroke in CSS pixels. Join the sides at each sample with
  // the normal of its tangent. No stroke goes around the hidden limb.
  function edge(p, n, back, half, c) {
    let open = false;
    for (let i = 0; i <= n; ++i) {
      const j = i === n ? 0 : i, prev = j ? j - 1 : n - 1, next = j + 1 === n ? 0 : j + 1;
      const start = !open;
      if (start && back && back[j] && back[next]) continue;
      const dx = p[2*next] - p[2*prev], dy = p[2*next+1] - p[2*prev+1];
      const d = half / (Math.sqrt(dx*dx + dy*dy) || 1), x = p[2*j], y = p[2*j+1];
      (start ? begin : vertex)(x - dy*d, y + dx*d, c);
      vertex(x + dy*d, y - dx*d, c);
      open = !(back && back[j] && back[next]);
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
  function normVec(o, x, y, z) {
    const l = Math.sqrt(x * x + y * y + z * z) || 1;
    o[0] = x / l; o[1] = y / l; o[2] = z / l;
  }
  function ptSphere(p3, n, tip, last, k, u, o) {
    const at = (i) => ((i % n) + n) % n;
    const j = Math.floor(k), t = k - j;
    if (j >= last) {
      const a = at(tip + last), b = at(tip - last);
      normVec(o, (1 - u) * p3[3 * a] + u * p3[3 * b], (1 - u) * p3[3 * a + 1] + u * p3[3 * b + 1], (1 - u) * p3[3 * a + 2] + u * p3[3 * b + 2]);
      return;
    }
    const a = at(tip + j), ua = at(tip + j + 1), b = at(tip - j), vb = at(tip - j - 1);
    normVec(sL, p3[3 * a] + t * (p3[3 * ua] - p3[3 * a]), p3[3 * a + 1] + t * (p3[3 * ua + 1] - p3[3 * a + 1]), p3[3 * a + 2] + t * (p3[3 * ua + 2] - p3[3 * a + 2]));
    normVec(sR, p3[3 * b] + t * (p3[3 * vb] - p3[3 * b]), p3[3 * b + 1] + t * (p3[3 * vb + 1] - p3[3 * b + 1]), p3[3 * b + 2] + t * (p3[3 * vb + 2] - p3[3 * b + 2]));
    normVec(o, (1 - u) * sL[0] + u * sR[0], (1 - u) * sL[1] + u * sR[1], (1 - u) * sL[2] + u * sR[2]);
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
  function band3D(p3, M, lo, hi, c, limb, cols) {
    if (!(hi > lo)) return;
    const n = M.n, tip = M.tip, last = M.rl.length - 1, cx = limb.cx, cy = limb.cy, R = limb.R;
    for (let col = 0; col < cols; ++col) {
      const u0 = col / cols, u1 = (col + 1) / cols;
      let k0 = lo, stripOpen = false;
      ptSphere(p3, n, tip, last, k0, u0, sA);
      ptSphere(p3, n, tip, last, k0, u1, sB);
      while (k0 < hi - 1e-9) {
        const k1 = Math.min(Math.floor(k0 + 1e-9) + 1, hi);
        ptSphere(p3, n, tip, last, k1, u1, sC);
        ptSphere(p3, n, tip, last, k1, u0, sD);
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
  function edgeRuns(p, n, tip, last, runs, back, half, c) {
    const at = (i) => ((i % n) + n) % n;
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
  }
  const own = new Float32Array(2 * SCROLLS[0].n);
  const build = (layout, cls, dark, phase = -1, opts = null) => {
    used = 0;
    const pass = opts?.pass || 'all';
    const emptyFirst = !!opts?.emptyFirst;
    const stages = emptyFirst ? ['empty', 'rest'] : [pass];
    const tint = (a) => dark ? pack(255, 255, 255, a) : pack(20, 30, 45, a);
    const emptyA = dark ? 0.10 : 0.09, lineA = dark ? 0.42 : 0.50, line0 = tint(lineA), ground = opts?.emptyColor;
    // (the empty scroll's tint: laid over what is there, or, where the ground is given, that tint on the ground, whole)
    const emptyOf = (k) => (ground === undefined ? tint(emptyA * k) : k < 1 ? ((ground & 0xffffff) | (Math.round(255 * k) << 24)) >>> 0 : ground);
    const empty0 = emptyOf(1);
    for (const stage of stages) {
      const doEmpty = stage !== 'rest', doRest = stage !== 'empty';
      for (let v = 0; v < cls.length; ++v) {
        if (phase >= 0 && phase !== v) continue;
        const { part, span, ink } = cls[v];
        const r = Math.round(255 * ink[0]), g = Math.round(255 * ink[1]), b = Math.round(255 * ink[2]);
        const fill0 = pack(r, g, b, 1);
        for (const list of [layout.items[v], layout.flats[v], layout.slid[v]]) for (const it of list) {
          const M = SCROLLS[it.lod], range = span[it.lod];
          // (how much of the scroll there is at its size, and of its outline: clocks.js. A globe's outline is whole at any size)
          const body = it.px === undefined ? 1 : clockBody(it.px), drawn = it.px === undefined ? 1 : it.limb ? body : clockEdge(it.px);
          const empty = body < 1 ? emptyOf(body) : empty0, fill = body < 1 ? pack(r, g, b, body) : fill0;
          const line = drawn < 1 ? tint(lineA * drawn) : line0, half = 0.375 + 0.125 * drawn;
          if (it.cells) {
            const cs = it.cells;
            if (doEmpty) {
              for (let q = 0; q < cs.length; q += 12) {
                if (!(cs[q + 9] > cs[q + 8])) continue;
                begin(cs[q], cs[q + 1], empty); vertex(cs[q + 2], cs[q + 3], empty);
                vertex(cs[q + 6], cs[q + 7], empty); vertex(cs[q + 4], cs[q + 5], empty);
              }
            }
            if (doRest && range) {
              for (let q = 0; q < cs.length; q += 12) {
                const s0 = cs[q + 8], s1 = cs[q + 9], lo = Math.max(range[0], s0), hi = Math.min(range[1], s1);
                if (!(s1 > s0) || !(hi > lo)) continue;
                const fa = (lo - s0) / (s1 - s0), fb = (hi - s0) / (s1 - s0);
                const ax = cs[q], ay = cs[q + 1], bx = cs[q + 2], by = cs[q + 3], cx = cs[q + 4], cy = cs[q + 5], dx = cs[q + 6], dy = cs[q + 7];
                begin(ax + fa * (bx - ax), ay + fa * (by - ay), fill);
                vertex(ax + fb * (bx - ax), ay + fb * (by - ay), fill);
                vertex(dx + fa * (cx - dx), dy + fa * (cy - dy), fill);
                vertex(dx + fb * (cx - dx), dy + fb * (cy - dy), fill);
              }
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
            const last = M.rl.length - 1;
            if (doEmpty) band3D(it.pts3, M, 0, last, empty, it.limb, cols);
            if (doRest && range) band3D(it.pts3, M, range[0], range[1], fill, it.limb, cols);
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
          const runs = it.runs;
          if (runs && (runs.length !== 2 || runs[0] !== 0 || runs[1] !== M.rl.length - 1)) {
            if (doEmpty) for (let r0 = 0; r0 < runs.length; r0 += 2) band(pts, M.n, M.tip, runs[r0], runs[r0 + 1], empty, it.back);
            if (doRest && range) for (let r0 = 0; r0 < runs.length; r0 += 2) {
              const lo = Math.max(range[0], runs[r0]), hi = Math.min(range[1], runs[r0 + 1]);
              if (hi > lo) band(pts, M.n, M.tip, lo, hi, fill, it.back);
            }
            if (doRest && drawn > 0) edgeRuns(pts, M.n, M.tip, M.rl.length - 1, runs, it.back, half, line);
          } else {
            if (doEmpty) band(pts, M.n, M.tip, 0, M.rl.length - 1, empty, it.back);
            if (doRest && range) band(pts, M.n, M.tip, range[0], range[1], fill, it.back);
            if (doRest && drawn > 0) edge(pts, M.n, it.back, half, line);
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
  /** What a pen was told (ink-pen.js), as one strip; null where it could not be said so. */
  const strokes = (pen) => { used = 0; return pen.strips({ begin, vertex }) ? rgba.subarray(0, used) : null; };
  return { build, strokes };
}
