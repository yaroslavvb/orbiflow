// ink-pen.js — a stand-in for a canvas's context that keeps what it is told: the marks of a picture, painted by the
// page's own painter as on a canvas, and given to the graphics card as triangles.
//
// The marks over the Clocks and the Scrolls on the ball go through their shutter (clocks-shutter-gl.js), so that they
// blur with the scrolls. Until Sun 13 Dec 2026 they were painted on the pane's canvas and that whole canvas was made a
// texture in every frame of a turn: in Safari on his laptop 14 ms of script a picture, for WebKit reads a canvas back
// before it is one, and 57 pictures a second where there are 60 (tools/perf/laptop-gate.mjs; a canvas kept in memory, a
// worker's or a bitmap of it is as slow or slower). Here nothing is read and nothing is sent but the strokes.
//
// The painter is the same one, so there is one picture of the marks: it is handed this pen instead of the context. What
// the pen cannot say in triangles (letters, a picture, a face that is not convex) it says to a real canvas, unchanged.

const TAU = 2 * Math.PI;
const FLAT = 0.05;                       // an arc's chords stay this near to it, css pixels
const CAP = Math.PI / 8;                 // a round end adds half a circle: as much ink as this many widths of line
// the calls, as the tape has them: what each takes is the number after its name
const NAMES = ['moveTo', 'lineTo', 'closePath', 'arc', 'rect', 'quadraticCurveTo', 'beginPath', 'fill', 'stroke', 'clip', 'save', 'restore', 'setLineDash', 'transform', '=', 'other'];
const [MOVE, LINE, CLOSE, ARC, RECT, QUAD, BEGIN, FILL, STROKE, CLIP, SAVE, RESTORE, DASH, TRANSFORM, SET, OTHER] = NAMES.map((_, i) => i);
const PROPS = ['fillStyle', 'strokeStyle', 'lineWidth', 'globalAlpha', 'lineJoin', 'lineCap', 'font', 'textAlign', 'textBaseline', 'lineDashOffset'];
const OTHERS = ['fillText', 'strokeText', 'fillRect', 'strokeRect', 'clearRect', 'drawImage', 'bezierCurveTo', 'ellipse', 'translate', 'rotate', 'scale', 'setTransform', 'resetTransform'];

/** A path for this context: its own kind for a pen, the browser's for a canvas. */
export const pathOn = (ctx) => (ctx && typeof ctx.newPath === 'function' ? ctx.newPath() : new Path2D());

/** The way-making calls, on a tape. */
function wayOn(o, tape) {
  o.moveTo = (x, y) => { tape.push(MOVE, x, y); };
  o.lineTo = (x, y) => { tape.push(LINE, x, y); };
  o.closePath = () => { tape.push(CLOSE); };
  o.arc = (x, y, r, a, b, back = false) => { tape.push(ARC, x, y, r, a, b, back); };
  o.rect = (x, y, w, h) => { tape.push(RECT, x, y, w, h); };
  o.quadraticCurveTo = (u, v, x, y) => { tape.push(QUAD, u, v, x, y); };
  return o;
}

const inks = new Map();
/** A colour of the page ('#rrggbb', 'rgb(…)', 'rgba(…)') as [r, g, b, a], or null. */
export function inkOf(text) {
  let c = inks.get(text);
  if (c !== undefined) return c;
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(text).trim()), fn = /^rgba?\(([^)]+)\)$/i.exec(String(text).trim());
  if (hex) { const h = hex[1].length === 3 ? hex[1].replace(/./g, '$&$&') : hex[1]; c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).concat(1); }
  else if (fn) { const v = fn[1].split(/[\s,/]+/).filter(Boolean).map(Number); c = v.length >= 3 && v.every(Number.isFinite) ? [v[0], v[1], v[2], v.length > 3 ? v[3] : 1] : null; }
  else c = null;
  inks.set(text, c);
  return c;
}

/** The subpaths of a stretch of way-making calls, on the screen: [{ xs, ys, closed, ring }] (ring: [x, y, r] of a whole circle), after those of `out`. */
function subpaths(tape, m, out = [], i = 0, end = tape.length) {
  let cur = out.length ? out[out.length - 1] : null;
  const put = (x, y) => { cur.xs.push(m[0] * x + m[2] * y + m[4]); cur.ys.push(m[1] * x + m[3] * y + m[5]); cur.x = x; cur.y = y; };
  const begin = (x, y) => { cur = { xs: [], ys: [], closed: false, ring: null, x, y }; out.push(cur); put(x, y); };
  const to = (x, y) => { if (!cur || cur.closed) begin(cur ? cur.x0 : x, cur ? cur.y0 : y); put(x, y); };
  while (i < end) {
    const op = tape[i++];
    if (op === MOVE) { begin(tape[i], tape[i + 1]); cur.x0 = tape[i]; cur.y0 = tape[i + 1]; i += 2; }
    else if (op === LINE) { to(tape[i], tape[i + 1]); i += 2; }
    else if (op === CLOSE) { if (cur) cur.closed = true; }
    else if (op === QUAD) {
      const x0 = cur ? cur.x : tape[i], y0 = cur ? cur.y : tape[i + 1], u = tape[i], v = tape[i + 1], x = tape[i + 2], y = tape[i + 3];
      for (let k = 1; k <= 8; k++) { const t = k / 8, s = 1 - t; to(s * s * x0 + 2 * s * t * u + t * t * x, s * s * y0 + 2 * s * t * v + t * t * y); }
      i += 4;
    } else if (op === RECT) {
      const x = tape[i], y = tape[i + 1], w = tape[i + 2], h = tape[i + 3];
      begin(x, y); cur.x0 = x; cur.y0 = y; put(x + w, y); put(x + w, y + h); put(x, y + h); cur.closed = true; cur.box = true;
      i += 4;
    } else if (op === ARC) {
      const x = tape[i], y = tape[i + 1], r = tape[i + 2], a = tape[i + 3], back = tape[i + 5];
      let d = tape[i + 4] - a;
      const whole = Math.abs(d) >= TAU - 1e-9;
      if (whole) d = back ? -TAU : TAU; else if (back) { while (d > 0) d -= TAU; } else while (d < 0) d += TAU;
      // (a mark's circles have as many chords as one another: a hole in one is joined to it point by point)
      const n = whole && r < 12 ? 32 : Math.max(4, Math.ceil(Math.abs(d) / (2 * Math.acos(1 - Math.min(0.5, FLAT / Math.max(FLAT, r))))));
      const fresh = !cur || cur.closed || !cur.xs.length;
      if (fresh) { begin(x + r * Math.cos(a), y + r * Math.sin(a)); cur.x0 = cur.x; cur.y0 = cur.y; } else to(x + r * Math.cos(a), y + r * Math.sin(a));
      for (let k = 1; k < n + (whole ? 0 : 1); k++) put(x + r * Math.cos(a + (d * k) / n), y + r * Math.sin(a + (d * k) / n));
      if (whole) { cur.closed = true; if (fresh) cur.ring = [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5], r]; }
      i += 6;
    } else return null;
  }
  return out;
}

/** The part of a convex face inside a circle (its edge along the circle is drawn straight: a mark is small beside it). */
function inCircle(xs, ys, [cx, cy, R]) {
  const n = xs.length, ux = [], uy = [], out = (i) => (xs[i] - cx) ** 2 + (ys[i] - cy) ** 2 > R * R;
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1, oi = out(i), oj = out(j);
    if (!oi) { ux.push(xs[i]); uy.push(ys[i]); }
    if (oi !== oj) { const t = crossing(xs[i], ys[i], xs[j], ys[j], cx, cy, R, oi); ux.push(xs[i] + t * (xs[j] - xs[i])); uy.push(ys[i] + t * (ys[j] - ys[i])); }
  }
  return [ux, uy];
}
/** Where a line from a point to another meets a circle: going in (the first is outside), or out. */
function crossing(ax, ay, bx, by, cx, cy, R, going) {
  const dx = bx - ax, dy = by - ay, fx = ax - cx, fy = ay - cy, a = dx * dx + dy * dy, b = fx * dx + fy * dy, c = fx * fx + fy * fy - R * R;
  const q = Math.sqrt(Math.max(0, b * b - a * c));
  return Math.max(0, Math.min(1, a > 0 ? (going ? -b - q : -b + q) / a : 0));
}
const areaOf = (xs, ys) => { let a = 0; for (let i = 0, n = xs.length; i < n; i++) { const j = i + 1 === n ? 0 : i + 1; a += xs[i] * ys[j] - xs[j] * ys[i]; } return a; };
/**
 * A face as a zigzag between its two sides: the corners 0, 1, n-1, 2, n-2 and so on. null where that is not the face, when
 * its triangles do not all turn one way: it is, for every convex one, and for a ring that goes round and comes back inside.
 */
function zigzag(xs, ys) {
  const n = xs.length, at = [0, 1];
  for (let lo = 2, hi = n - 1; lo <= hi; lo++, hi--) { at.push(hi); if (lo < hi) at.push(lo); }
  let way = 0;
  for (let i = 0; i + 2 < at.length; i++) {
    const [a, b, c] = [at[i], at[i + 1], at[i + 2]], z = ((xs[b] - xs[a]) * (ys[c] - ys[a]) - (ys[b] - ys[a]) * (xs[c] - xs[a])) * (i & 1 ? -1 : 1);
    if (Math.abs(z) < 1e-3) continue;
    if (way && Math.sign(z) !== way) return null;
    way = Math.sign(z);
  }
  return at;
}

/**
 * The pen.
 *   the calls and the properties of a 2D context, as a painter uses them; newPath() for a Path2D
 *   start()          a fresh tape
 *   empty()          whether nothing was said
 *   plain()          whether all of it can be said in triangles (no letters, no pictures)
 *   strips(out)      what was said, as triangles: out.begin(x, y, c) and out.vertex(x, y, c) make a strip (clocks-mesh-gl.js),
 *                    c one number of red, green, blue and strength. false: something could not be said so, and what was
 *                    given to `out` is no picture
 *   replay(ctx)      what was said, to a real context
 */
export function createInkPen() {
  let tape = [], plain = true;
  const pen = { newPath: () => { const way = []; return wayOn({ way }, way); } };
  const props = {};
  for (const name of PROPS) Object.defineProperty(pen, name, { get: () => props[name], set: (v) => { props[name] = v; tape.push(SET, name, v); } });
  const proxy = { push: (...a) => tape.push(...a) };
  wayOn(pen, proxy);
  pen.beginPath = () => { tape.push(BEGIN); };
  // (a path of the browser's own cannot be read: it goes to a canvas as it is)
  const closed = (name, a) => { plain = false; tape.push(OTHER, name, a); };
  pen.fill = (p = null, ...rest) => { if (p && !p.way) closed('fill', [p, ...rest]); else if (rest.length) closed('fill', [p, ...rest]); else tape.push(FILL, p); };
  pen.stroke = (p = null) => { if (p && !p.way) closed('stroke', [p]); else tape.push(STROKE, p); };
  pen.clip = () => { tape.push(CLIP); };
  pen.save = () => { tape.push(SAVE); };
  pen.restore = () => { tape.push(RESTORE); };
  pen.setLineDash = (d) => { tape.push(DASH, d.slice()); };
  pen.transform = (...m) => { tape.push(TRANSFORM, m); };
  for (const name of OTHERS) pen[name] = (...a) => { plain = false; tape.push(OTHER, name, a); };

  const sizes = [2, 2, 0, 6, 4, 4, 0, 1, 1, 0, 0, 0, 1, 1, 2, 2];
  pen.start = () => { tape = []; plain = true; return pen; };
  pen.empty = () => !tape.length;
  pen.plain = () => plain;

  pen.replay = (ctx) => {
    const real = (p) => { const q = new Path2D(); say(p.way, q); return q; };
    const say = (t, g) => {
      for (let i = 0; i < t.length;) {
        const op = t[i++], n = sizes[op];
        if (op === SET) g[t[i]] = t[i + 1];
        else if (op === OTHER) g[t[i]](...t[i + 1]);
        else if (op === TRANSFORM) g.transform(...t[i]);
        else if (op === FILL || op === STROKE) { if (t[i]) g[NAMES[op]](real(t[i])); else g[NAMES[op]](); }
        else g[NAMES[op]](...t.slice(i, i + n));
        i += n;
      }
    };
    say(tape, ctx);
  };

  pen.strips = (out) => {
    let st = { m: [1, 0, 0, 1, 0, 0], dash: [], clip: null, fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1, globalAlpha: 1 }, way = [];
    const kept = [];
    // Whether all of it lies beyond one side of the picture's edge, by `pad` or more: nothing of it shows. Peirce's square is
    // laid out again and again over the pane, and six in ten of its lines' 12 000 sides fell outside (∗532, his window's size)
    const beyond = (ax, ay, bx, by, pad) => { const b = st.box; return (ax < b[0] - pad && bx < b[0] - pad) || (ax > b[2] + pad && bx > b[2] + pad) || (ay < b[1] - pad && by < b[1] - pad) || (ay > b[3] + pad && by > b[3] + pad); };
    const hidden = (xs, ys, pad) => !!st.box && beyond(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), pad);
    const packed = (text) => { const c = inkOf(text); return c ? (c[0] | (c[1] << 8) | (c[2] << 16) | (Math.round(255 * Math.max(0, Math.min(1, c[3] * st.globalAlpha))) << 24)) >>> 0 : null; };
    const face = (s, c) => {
      let { xs, ys } = s;
      if (xs.length < 64 && hidden(xs, ys, 2)) return true;
      if (st.clip) {
        const [cx, cy, R] = st.clip;
        if (xs.some((x, i) => (x - cx) ** 2 + (ys[i] - cy) ** 2 > R * R)) [xs, ys] = inCircle(xs, ys, st.clip);
      }
      if (xs.length < 3) return true;
      const at = zigzag(xs, ys);
      if (!at) return false;
      at.forEach((i, k) => (k ? out.vertex : out.begin)(xs[i], ys[i], c));
      return true;
    };
    // a circle and the one inside it that goes the other way: the ring between them
    const holed = (s, t) => !!t && !st.clip && s.closed && t.closed && s.xs.length === t.xs.length && areaOf(s.xs, s.ys) * areaOf(t.xs, t.ys) < 0;
    const ring = (s, t, c) => {
      const n = s.xs.length;
      for (let k = 0; k <= n; k++) {
        const i = k % n, j = (n - k) % n;
        (k ? out.vertex : out.begin)(s.xs[i], s.ys[i], c);
        out.vertex(t.xs[j], t.ys[j], c);
      }
    };
    // a line's own two sides, joined at each of its points along the middle of the two ways
    const X = [], Y = [];
    const line = (closed, half, c) => {
      const n = X.length;
      if (n < 2) { X.length = Y.length = 0; return; }
      if (!closed) {                                          // (the round ends, as as much ink again beyond the last points)
        for (const [a, b] of [[0, 1], [n - 1, n - 2]]) { const dx = X[a] - X[b], dy = Y[a] - Y[b], l = Math.sqrt(dx * dx + dy * dy) || 1; X[a] += (dx / l) * 2 * half * CAP; Y[a] += (dy / l) * 2 * half * CAP; }
      }
      for (let k = 0; k < n + (closed ? 1 : 0); k++) {
        const i = k === n ? 0 : k, p = i ? i - 1 : closed ? n - 1 : 0, q = i + 1 < n ? i + 1 : closed ? 0 : n - 1, dx = X[q] - X[p], dy = Y[q] - Y[p], d = half / (Math.sqrt(dx * dx + dy * dy) || 1);
        if (k) out.vertex(X[i] - dy * d, Y[i] + dx * d, c); else out.begin(X[i] - dy * d, Y[i] + dx * d, c);
        out.vertex(X[i] + dy * d, Y[i] - dx * d, c);
      }
      X.length = Y.length = 0;
    };
    const stroke = (s, c) => {
      const half = 0.5 * st.lineWidth, n = s.xs.length, dash = st.dash, whole = !dash.length && s.closed && !st.clip;
      const last = whole ? n - 1 : s.closed ? n : n - 1, clip = st.clip;
      let di = 0, left = dash.length ? dash[0] : Infinity, on = true;
      if (whole) { for (let i = 0; i < n; i++) { X.push(s.xs[i]); Y.push(s.ys[i]); } line(true, half, c); return; }
      // (the sides outside the picture, but for the one before and the one after what shows, which its corners are cut by)
      const pad = 4 * half + 2, side = (i) => { const j = i + 1 < n ? i + 1 : 0; return beyond(s.xs[i], s.ys[i], s.xs[j], s.ys[j], pad); };
      const skip = st.box ? (i) => side(i) && (i + 1 < last ? side(i + 1) : !s.closed || side(0)) && (i ? side(i - 1) : !s.closed || side(last - 1)) : null;
      const period = dash.length % 2 === 0 ? dash.reduce((a, b) => a + b, 0) : 0;
      const put = (x, y) => { const k = X.length; if (!k || Math.abs(X[k - 1] - x) + Math.abs(Y[k - 1] - y) > 1e-6) { X.push(x); Y.push(y); } };
      for (let i = 0; i < last; i++) {
        const j = i + 1 < n ? i + 1 : 0;
        const ax = s.xs[i], ay = s.ys[i], bx = s.xs[j], by = s.ys[j], len = Math.sqrt((bx - ax) ** 2 + (by - ay) ** 2);
        if (!(len > 0)) continue;
        if (skip && skip(i)) {                                 // (only the dashes go on)
          line(false, half, c);
          if (dash.length) { let go = period > 0 ? len % period : len; while (go >= left) { go -= left; di = (di + 1) % dash.length; left = dash[di]; on = !on; } left -= go; }
          continue;
        }
        // (what of this side the clip shows: from t0 to t1 of it)
        let t0 = 0, t1 = 1;
        if (clip) {
          const oa = (ax - clip[0]) ** 2 + (ay - clip[1]) ** 2 > clip[2] ** 2 * (1 + 1e-9), ob = (bx - clip[0]) ** 2 + (by - clip[1]) ** 2 > clip[2] ** 2 * (1 + 1e-9);
          if (oa && ob) { t0 = 1; t1 = 0; } else if (oa) t0 = crossing(ax, ay, bx, by, ...clip, true); else if (ob) t1 = crossing(ax, ay, bx, by, ...clip, false);
        }
        let at = 0;
        for (;;) {
          const end = Math.min(len, at + left);
          if (on) {
            const a = Math.max(at / len, t0), b = Math.min(end / len, t1);
            if (b > a) { put(ax + a * (bx - ax), ay + a * (by - ay)); put(ax + b * (bx - ax), ay + b * (by - ay)); }
            if (t1 < end / len || t0 > t1) line(false, half, c);
          }
          if (at + left > len) { left -= len - at; break; }
          at += left; line(false, half, c);
          di = (di + 1) % dash.length; left = dash[di]; on = !on;
        }
      }
      line(false, half, c);
    };
    for (let i = 0; i < tape.length;) {
      if (tape[i] <= QUAD) {                                   // (a way, as far as it goes in one)
        let j = i;
        while (j < tape.length && tape[j] <= QUAD) j += 1 + sizes[tape[j]];
        subpaths(tape, st.m, way, i, j);
        i = j;
        continue;
      }
      const op = tape[i++], n = sizes[op];
      if (op === BEGIN) way = [];
      else if (op === SAVE) kept.push({ ...st, m: st.m.slice() });
      else if (op === RESTORE) { if (kept.length) st = kept.pop(); }
      else if (op === DASH) st.dash = tape[i];
      else if (op === TRANSFORM) { const [a, b, c, d, e, f] = tape[i], m = st.m; st.m = [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d, m[0] * e + m[2] * f + m[4], m[1] * e + m[3] * f + m[5]]; }
      else if (op === SET) st[tape[i]] = tape[i + 1];
      else if (op === CLIP) {
        if (way.length !== 1 || !(way[0].ring || way[0].box)) return false;
        if (way[0].ring) st.clip = way[0].ring; else st.box = [Math.min(...way[0].xs), Math.min(...way[0].ys), Math.max(...way[0].xs), Math.max(...way[0].ys)];      // (a box is the picture's own edge)
      } else if (op === FILL || op === STROKE) {
        const p = tape[i], list = p ? subpaths(p.way, st.m) : way, c = packed(op === FILL ? st.fillStyle : st.strokeStyle);
        if (!list || c === null) return false;
        if (c >>> 24) for (let k = 0; k < list.length; k++) {
          if (op === STROKE) stroke(list[k], c);
          else if (holed(list[k], list[k + 1])) { ring(list[k], list[k + 1], c); k++; }
          else if (!face(list[k], c)) return false;
        }
      } else return false;
      i += n;
    }
    return true;
  };
  return pen;
}
