// spectral.mjs — the Navier–Stokes equations of the plane on a grid, to see how good a fluid made of a few blobs is.
//
//   ω_t + u·∇ω = ν Δω − λ ω     in a square box whose opposite sides are joined
//
// Derivatives are taken wave by wave, so they are exact for every wave the grid can hold; the products are made on the
// grid, and the waves they would fold back are cut (the two-thirds rule). Time goes by the classic fourth-order step,
// with spreading and friction exact. The vorticity may come in several parts (one for each lip of each jet): they are
// carried by the flow of their sum, so at the end each part still says whose it was. Two parts share one complex field.

/** The two-dimensional transform of an n × n complex field, in place: rows, turned over the diagonal, rows. So waves are kept
 *  turned, and the same steps put the places back as they were. Four points at a time, two at a time once if n is no power of 4. */
function transform(n) {
  const bits = Math.log2(n), flip = new Uint32Array(n), first = bits % 2 ? 2 : 1, stages = [];
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); flip[i] = r; }
  for (let h = first; h < n; h *= 4) {
    const w = new Float64Array(6 * h);
    for (let k = 0; k < h; k++) [2, 1, 3].forEach((p, q) => { const a = (Math.PI * p * k) / (2 * h); w[6 * k + 2 * q] = Math.cos(a); w[6 * k + 2 * q + 1] = Math.sin(a); });
    stages.push([h, w]);
  }
  const row = (re, im, o, way) => {
    for (let i = 0; i < n; i++) { const j = flip[i]; if (j > i) { let v = re[o + i]; re[o + i] = re[o + j]; re[o + j] = v; v = im[o + i]; im[o + i] = im[o + j]; im[o + j] = v; } }
    if (first === 2) for (let i = o; i < o + n; i += 2) { const x = re[i + 1], y = im[i + 1]; re[i + 1] = re[i] - x; im[i + 1] = im[i] - y; re[i] += x; im[i] += y; }
    for (const [h, w] of stages) for (let i = o; i < o + n; i += 4 * h) for (let k = 0, q = 0; k < h; k++, q += 6) {
      const a = i + k, b = a + h, c = b + h, d = c + h, bs = way * w[q + 1], cs = way * w[q + 3], ds = way * w[q + 5];
      const br = re[b] * w[q] - im[b] * bs, bi = re[b] * bs + im[b] * w[q], cr = re[c] * w[q + 2] - im[c] * cs, ci = re[c] * cs + im[c] * w[q + 2];
      const dr = re[d] * w[q + 4] - im[d] * ds, di = re[d] * ds + im[d] * w[q + 4];
      const pr = re[a] + br, pi = im[a] + bi, mr = re[a] - br, mi = im[a] - bi, sr = cr + dr, si = ci + di, tr = way * (di - ci), ti = way * (cr - dr);
      re[a] = pr + sr; im[a] = pi + si; re[c] = pr - sr; im[c] = pi - si; re[b] = mr + tr; im[b] = mi + ti; re[d] = mr - tr; im[d] = mi - ti;
    }
  };
  const turn = (a) => { for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const p = i * n + j, q = j * n + i, v = a[p]; a[p] = a[q]; a[q] = v; } };
  return (re, im, way) => { // way -1: to waves; +1: back to places
    for (let i = 0; i < n; i++) row(re, im, i * n, way);
    turn(re); turn(im);
    for (let i = 0; i < n; i++) row(re, im, i * n, way);
    if (way > 0) for (let i = 0, k = 1 / (n * n); i < n * n; i++) { re[i] *= k; im[i] *= k; }
  };
}

/**
 * @param {object} o  { n: points a side, a power of two; box: half the side; nu, drag; wind: a steady flow over everything }
 * @returns { places, run(parts, time, dt), speed(parts), centre(part) }; a part is n × n numbers, y along the columns
 */
export function spectral({ n = 256, box = 2.4, nu, drag, wind = [0, 0] }) {
  const N = n * n, fft = transform(n), dx = 2 * box / n, unit = Math.PI / box, cut = Math.floor(n / 3);
  const wave = (i) => (i < n / 2 ? i : i - n), other = (i) => (i ? n - i : 0); // the wave of an index, and the index of the opposite wave
  const pair = () => ({ re: new Float64Array(N), im: new Float64Array(N) });
  // in waves the memory is turned: rows are waves of x
  const kx = new Float64Array(N), ky = new Float64Array(N), k2 = new Float64Array(N), keep = new Uint8Array(N), minus = new Uint32Array(N);
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
    const i = a * n + b, x = wave(a), y = wave(b);
    kx[i] = unit * x; ky[i] = unit * y; k2[i] = kx[i] ** 2 + ky[i] ** 2; minus[i] = other(a) * n + other(b);
    keep[i] = Math.abs(x) <= cut && Math.abs(y) <= cut ? 1 : 0;
  }
  const places = Float64Array.from({ length: n }, (_, i) => -box + i * dx);
  /** Parts, two by two, as waves. */
  const toWaves = (parts) => {
    const out = [];
    for (let p = 0; p < parts.length; p += 2) {
      const z = { re: Float64Array.from(parts[p]), im: parts[p + 1] ? Float64Array.from(parts[p + 1]) : new Float64Array(N) };
      fft(z.re, z.im, -1);
      for (let i = 0; i < N; i++) if (!keep[i]) z.re[i] = z.im[i] = 0;
      out.push(z);
    }
    return out;
  };
  /** The waves of the sum of all parts. A field a + ib of two real ones holds a in what is even about zero, b in the rest. */
  const total = (zs, sum) => {
    sum.re.fill(0); sum.im.fill(0);
    for (const { re, im } of zs) for (let i = 0; i < N; i++) { const m = minus[i]; sum.re[i] += (re[i] + re[m] + im[i] + im[m]) / 2; sum.im[i] += (im[i] - im[m] - re[i] + re[m]) / 2; }
    return sum;
  };
  const sum = pair(), flow = pair(), here = pair(), fx = pair(), fy = pair();
  let fastest = 0;
  const change = (zs, out) => { // what the flow does to each part: −∇·(u ω)
    total(zs, sum);
    for (let i = 0; i < N; i++) { const q = k2[i] ? 1 / k2[i] : 0, a = kx[i] * q, b = ky[i] * q; flow.re[i] = a * sum.re[i] - b * sum.im[i]; flow.im[i] = a * sum.im[i] + b * sum.re[i]; }
    fft(flow.re, flow.im, 1); // u in the real part, v in the other
    for (let i = 0; i < N; i++) { flow.re[i] += wind[0]; flow.im[i] += wind[1]; fastest = Math.max(fastest, Math.abs(flow.re[i]), Math.abs(flow.im[i])); }
    zs.forEach((z, p) => {
      here.re.set(z.re); here.im.set(z.im); fft(here.re, here.im, 1);
      for (let i = 0; i < N; i++) { fx.re[i] = flow.re[i] * here.re[i]; fx.im[i] = flow.re[i] * here.im[i]; fy.re[i] = flow.im[i] * here.re[i]; fy.im[i] = flow.im[i] * here.im[i]; }
      fft(fx.re, fx.im, -1); fft(fy.re, fy.im, -1);
      const { re, im } = out[p];
      for (let i = 0; i < N; i++) if (keep[i]) { re[i] = kx[i] * fx.im[i] + ky[i] * fy.im[i]; im[i] = -(kx[i] * fx.re[i] + ky[i] * fy.re[i]); } else re[i] = im[i] = 0;
    });
  };
  return {
    places,
    /** The parts a time later. */
    run(parts, time, dt) {
      const zs = toWaves(parts), steps = Math.round(time / dt), h = time / steps, like = () => zs.map(pair), [k1, k2_, k3, k4, at] = [0, 1, 2, 3, 4].map(like);
      const E = new Float64Array(N);
      for (let i = 0; i < N; i++) E[i] = Math.exp(-(nu * k2[i] + drag) * h / 2);
      const each = (f) => zs.forEach((z, p) => { for (const c of ['re', 'im']) f(z[c], k1[p][c], k2_[p][c], k3[p][c], k4[p][c], at[p][c]); });
      fastest = 0;
      for (let s = 0; s < steps; s++) {
        change(zs, k1); each((z, a, b, c, d, x) => { for (let i = 0; i < N; i++) x[i] = E[i] * (z[i] + h / 2 * a[i]); });
        change(at, k2_); each((z, a, b, c, d, x) => { for (let i = 0; i < N; i++) x[i] = E[i] * z[i] + h / 2 * b[i]; });
        change(at, k3); each((z, a, b, c, d, x) => { for (let i = 0; i < N; i++) x[i] = E[i] * (E[i] * z[i] + h * c[i]); });
        change(at, k4); each((z, a, b, c, d) => { for (let i = 0; i < N; i++) z[i] = E[i] * (E[i] * (z[i] + h / 6 * a[i]) + h / 3 * (b[i] + c[i])) + h / 6 * d[i]; });
      }
      const out = [];
      zs.forEach(({ re, im }, p) => { fft(re, im, 1); out.push(re); if (parts[2 * p + 1]) out.push(im); });
      return { parts: out, steps, fastest };
    },
    /** The size (root of the sum of squares) of the flow that belongs to a vorticity given in parts. */
    speed(parts) {
      const w = total(toWaves(parts), sum);
      let s = 0;
      for (let i = 0; i < N; i++) if (k2[i]) s += (w.re[i] ** 2 + w.im[i] ** 2) / k2[i];
      return Math.sqrt(s) / N;
    },
    /** Where the middle of a part of one sign is, and how much of it there is. */
    centre(part) {
      let m = 0, x = 0, y = 0;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const w = part[i * n + j]; m += w; x += w * places[j]; y += w * places[i]; }
      return { x: x / m, y: y / m, turn: m * dx * dx };
    },
  };
}

/** Is that solver right? A round vortex carried by a steady wind keeps its shape, spreads as 4νt and fades as e^(−λt). A second
 *  one about the same middle, wider and turning the other way, keeps their flow inside the box. How far off after `time`? */
export function checkOnVortex({ n = 256, box = 2.4, nu, drag, turn = 1, width = 0.12, wind = [0.4, 0.2], time = 3, dt = 0.01 }) {
  const solver = spectral({ n, box, nu, drag, wind }), at = [-0.6, -0.3];
  const vortex = (t) => {
    const f = new Float64Array(n * n), x0 = at[0] + wind[0] * t, y0 = at[1] + wind[1] * t;
    for (const [g, w] of [[turn, width], [-turn, 2.5 * width]]) {
      const w2 = w * w + 4 * nu * t, a = g * Math.exp(-drag * t) / (Math.PI * w2);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) f[i * n + j] += a * Math.exp(-((solver.places[j] - x0) ** 2 + (solver.places[i] - y0) ** 2) / w2);
    }
    return f;
  };
  const { parts: [got] } = solver.run([vortex(0)], time, dt), want = vortex(time);
  return solver.speed([got.map((v, i) => v - want[i])]) / solver.speed([want]);
}
