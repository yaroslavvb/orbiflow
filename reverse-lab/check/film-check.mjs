// film-check.mjs [W]x[H] [from t] [frames] [way,…] — are the film ways (film.js) as jittery as Orbiflow, no more and no less? In his view, on a real card with no browser (run by bun, with $GLLAB/gl.mjs).
//
//   slip      what is left of the change from one frame to the next once the wind has carried the last frame on, of the change itself: 0 a fluid, 1 the flow explains nothing.
//             All over the picture, and round the 4-fold centre (210 of 1230 px about it). change: the size of the change itself, of 255. jumps: the part of the pixels
//             that are more than 40 of 255 from the carried frame. rhythm: slip by where a frame stands between two pictures of the film, ten frames apart.
//   places    the same for the film's ink alone at 9000 places of the ball, near the 4-fold axis too, read off its layer.
//   Then what the pictures take in memory and to make, and what a frame costs on this card. Leaves in $OUT: stills, strips round the centre, and slices of time.
// Orbiflow itself, measured in the same way on Sun 27 Dec 2026 (61 frames from 1 s): both inks 0.705 all over and 1.123 round the centre.
import { readFileSync } from 'node:fs';
const { realGl, G } = await import(process.env.GLLAB + '/gl.mjs'), { sheet } = await import(process.env.GLLAB + '/engine.mjs'), LAB = process.env.LAB.replace(/\/?$/, '/');
const [{ flowAt }, { unpack }, { createPainter }, { sceneOf, hisView }, { createFilm }] = await Promise.all(['harmonics.js', 'flows.js', 'painter.js', 'scene.js', 'film.js'].map((f) => import(LAB + f)));
const [wh = '1230x908', from = '1', framesS = '61', waysS = 'today,wind,one,traced'] = process.argv.slice(2), [W, H] = wh.split('x').map(Number), F = +framesS, start = Math.round(+from * 60), ways = waysS.split(','), O = process.env.OUT;
const t0 = performance.now(), say = (s) => console.log(((performance.now() - t0) / 1000).toFixed(1).padStart(6) + ' s  ' + s), data = JSON.parse(readFileSync(LAB + 'bake/scene.json', 'utf8')), bookOf = (f) => unpack(new Uint8Array(readFileSync(LAB + `flows/${f}.bin`)));
const tagOf = (s) => (s.includes('uRows') ? 'wind' : s.includes('uShare') ? 'a picture of the ink' : s.includes('uKeptB') ? 'the picture (one)' : s.includes('uKeptA') ? (s.includes('uLayer') ? 'the picture' : 'forward ink on the page') : s.includes('uHueN') ? 'the layer' : s.includes('uSpread') ? 'how strong' : s.includes('uSheetA') ? 'the picture (traced)' : s.includes('uSheet') ? 'other' : s.includes('uNudge') ? 'a sheet' : 'small');
const { gl } = realGl({ width: W, height: H, tagOf }), scene = sceneOf(data), painter = createPainter(gl, scene), app = bookOf('app'), wind = painter.ready(app), blown = painter.ready(bookOf('app-blown')), view = hisView(data, W, H);

// ---- making it
const films = createFilm(gl, scene, painter, process.env.FILM ? JSON.parse(process.env.FILM) : {}); gl.finish(); gl.timed = [];
let passes = 0, film; for (const g = films.making(wind, blown); ;) { const r = g.next(); if (r.done) { film = r.value; break; } passes++; }
gl.finish(); say(`the film: ${film.ink.length} pictures, ${(film.bytes / 1e6).toFixed(0)} MB, in ${passes} passes; ${[...gl.times()].map(([k, v]) => `${k} ${(v / film.ink.length).toFixed(1)} ms each`).join(', ')}; failures ${gl.failures.length} ${gl.failures.slice(0, 3).join(' | ')}`);
const shoot = (way, o) => { if (way === 'traced') painter.draw(wind, { view, w: W, h: H, ...o }); else films.draw(film, { way, view, w: W, h: H, ...o }); gl.finish(); return gl.shot(); };

// ---- slip in the picture: where each of a grid of pixels stood a frame before, by the wind
const tex = gl.createTexture(), fbo = gl.createFramebuffer(); gl.activeTexture(G.TEXTURE0 + 7); gl.bindTexture(G.TEXTURE_2D, tex); gl.texImage2D(G.TEXTURE_2D, 0, G.RGBA32F, W, H, 0, G.RGBA, G.FLOAT, null); gl.bindFramebuffer(G.FRAMEBUFFER, fbo); gl.framebufferTexture2D(G.FRAMEBUFFER, G.COLOR_ATTACHMENT0, G.TEXTURE_2D, tex, 0);
const cx = (405 * W) / 1230, cy = (490 * H) / 908, R = (210 * W) / 1230, every = 2, at = []; for (let y = 4; y < H - 4; y += every) for (let x = 4; x < W - 4; x += every) at.push(x, y);
const M = at.length / 2, near = Uint8Array.from({ length: M }, (_, i) => (Math.hypot(at[2 * i] - cx, at[2 * i + 1] - cy) < R ? 1 : 0)), stood = [];
for (let k = 1; k < F; k++) { painter.drift(wind, { t: (start + k) / 60, dt: -1 / 60, view, w: W, h: H, target: fbo }); gl.finish(); const D = gl.readTex(tex, W, H), o = new Float32Array(2 * M); for (let i = 0; i < M; i++) { const q = 4 * ((H - 1 - at[2 * i + 1]) * W + at[2 * i]); o[2 * i] = at[2 * i] + D[q]; o[2 * i + 1] = at[2 * i + 1] - D[q + 1]; } stood[k] = o; }
function slipOf(frame) {
  const S = [0, 1].map(() => ({ s0: 0, sw: 0, m: 0, j: 0, by: Array.from({ length: 10 }, () => [0, 0]) })); let was = null;
  for (let k = 0; k < F; k++) {
    const b = frame(k);
    if (was) for (let i = 0; i < M; i++) {
      const X = stood[k][2 * i], Y = stood[k][2 * i + 1]; if (!(X > 1 && X < W - 2 && Y > 1 && Y < H - 2)) continue;
      const u = Math.floor(X), v = Math.floor(Y), f = X - u, g = Y - v, p = 4 * (at[2 * i + 1] * W + at[2 * i]), o = 4 * (v * W + u); let a0 = 0, aw = 0, most = 0;
      for (let c = 0; c < 3; c++) { const m = (1 - g) * ((1 - f) * was[o + c] + f * was[o + 4 + c]) + g * ((1 - f) * was[o + 4 * W + c] + f * was[o + 4 * W + 4 + c]), d = b[p + c] - m; a0 += (b[p + c] - was[p + c]) ** 2; aw += d * d; most = Math.max(most, Math.abs(d)); }
      for (let n = 0; n <= near[i]; n++) { const s = S[n], r = s.by[(start + k) % 10]; s.s0 += a0; s.sw += aw; s.m++; if (most > 40) s.j++; r[0] += a0; r[1] += aw; }
    }
    was = b;
  }
  return S;
}
const line = (s) => `slip ${Math.sqrt(s.sw / s.s0).toFixed(3)}, change ${Math.sqrt(s.s0 / s.m / 3).toFixed(1)}, jumps ${((100 * s.j) / s.m).toFixed(2)} %`, rhythm = (s) => s.by.map(([a, b]) => (a ? Math.sqrt(b / a).toFixed(2) : '-')).join(' ');
for (const [name, kinds] of [['the caught ink alone', 2], ['both inks', 3], ['the forward ink alone', 1]]) for (const way of kinds === 1 ? ways.filter((w) => w === 'today' || w === 'traced') : ways) {
  const [all, centre] = slipOf((k) => shoot(way, { t: (start + k) / 60, kinds }).data);
  say(`${name}, ${way.padEnd(6)}: all over ${line(all)}; round the centre ${line(centre)}`); say(`     rhythm: all over ${rhythm(all)}; round the centre ${rhythm(centre)}`);
}

// ---- slip of the film's ink alone, by places of the ball
const side = film.side, P0 = [0.825886236, 0.520916135, -0.215773735], B = [-0.229605547, 0.453527448, 0.861158607, 0.444768466, -0.738115526, 0.507313002, 0.865714909, 0.499498072, -0.032239288], HALF = [0.548886572, 0.437828355];
const turns = [[0, 1, 2], [1, 2, 0], [2, 0, 1]].flatMap((p) => [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].map((s) => (d) => p.map((q, i) => s[i] * d[q])));
const placeOnPage = (d) => { let h = d, most = -9; for (const g of turns) { const q = g(d), c = q[0] * P0[0] + q[1] * P0[1] + q[2] * P0[2]; if (c > most) { most = c; h = q; } } const v = [0, 1, 2].map((c) => B[c] * h[0] + B[3 + c] * h[1] + B[6 + c] * h[2]), n = Math.sqrt(Math.max(1e-12, 1 + v[2])); return [v[0] / n / (2 * HALF[0]) + 0.5, v[1] / n / (2 * HALF[1]) + 0.5]; };
const step = (d, v, h) => { const p = d.map((x, c) => x + h * v[c]), l = Math.hypot(...p); return p.map((x) => x / l); }, windAt = (d, t) => { const { L, N, a } = app, n = a.length / N, x = ((((t / 6) % 1) + 1) % 1) * N, i = Math.floor(x), f = x - i, p = flowAt(L, a, i * n, d), q = flowAt(L, a, ((i + 1) % N) * n, d); return p.map((v, c) => (1 - f) * v + f * q[c]); };
if (process.env.PLACES) {
  const n = 3000, places = Array.from({ length: n }, (_, i) => { const z = 1 - (2 * i + 1) / n, r = Math.sqrt(1 - z * z), a = i * Math.PI * (3 - Math.sqrt(5)); return [r * Math.cos(a), r * Math.sin(a), z]; }), here = places.map(placeOnPage), axis = places.map((d) => Math.max(...d.map(Math.abs)) > Math.cos(0.42));
  for (const way of ways.filter((w) => w === 'today' || w === 'wind')) {
    const S = [[0, 0], [0, 0]], by = Array.from({ length: 10 }, () => [0, 0]); let was = null;
    for (let k = 0; k < F; k++) {
      const t = (start + k) / 60; shoot(way, { t, kinds: 2 }); const A = gl.readTex(film.layers[way].t, side, side);
      const now = (u) => { const a = Math.max(0, Math.min(side - 1.001, u[0] * side - 0.5)), b = Math.max(0, Math.min(side - 1.001, u[1] * side - 0.5)), i = Math.floor(a), j = Math.floor(b), f = a - i, g = b - j, l = (x, y) => { const o = 4 * (y * side + x); return 85 * (A[o] + A[o + 1] + A[o + 2]); }; return (1 - g) * ((1 - f) * l(i, j) + f * l(i + 1, j)) + g * ((1 - f) * l(i, j + 1) + f * l(i + 1, j + 1)); };
      if (was) places.forEach((d, i) => { const a = now(here[i]), z = was(here[i]), m = was(placeOnPage(step(d, windAt(d, t - 1 / 120), -1 / 60))); for (let q = 0; q <= (axis[i] ? 1 : 0); q++) { S[q][0] += (a - z) ** 2; S[q][1] += (a - m) ** 2; } by[(start + k) % 10][0] += (a - z) ** 2; by[(start + k) % 10][1] += (a - m) ** 2; });
      was = now;
    }
    say(`by places, the film's ink alone, ${way}: all over ${Math.sqrt(S[0][1] / S[0][0]).toFixed(3)}, near the 4-fold axes ${Math.sqrt(S[1][1] / S[1][0]).toFixed(3)}; rhythm ${by.map(([a, b]) => Math.sqrt(b / a).toFixed(2)).join(' ')}`);
  }
}

// ---- what a frame costs, over twenty frames
for (const way of ways) { shoot(way, { t: 2 }); gl.timed = []; for (let k = 0; k < 20; k++) shoot(way, { t: 2 + k / 60 }); say(`a frame of ${way}: ${[...gl.times()].map(([k, v]) => `${k} ${(v / 20).toFixed(2)} ms`).join(', ')}`); }
say(`failures ${gl.failures.length} ${gl.failures.slice(0, 3).join(' | ')}`);

// ---- to be looked at
const cut = (s, x0, y0, c) => { const o = new Uint8Array(4 * c * c); for (let y = 0; y < c; y++) o.set(s.data.subarray(4 * ((y0 + y) * W + x0), 4 * ((y0 + y) * W + x0 + c)), 4 * y * c); return { w: c, h: c, data: o }; }, c = Math.round((210 * W) / 1230), x0 = Math.round(cx - c / 2), y0 = Math.round(cy - c / 2);
for (const t of [1.5, 1.58, 4.08]) for (const way of ways) sheet(`${O}/film-${t}-${way}.png`, [shoot(way, { t })], 1);
for (const [name, kinds] of [['caught', 2], ['both', 3]]) sheet(`${O}/film-strip-${name}.png`, ways.flatMap((way) => Array.from({ length: 8 }, (_, k) => cut(shoot(way, { t: 1 + k / 60, kinds }), x0, y0, c))), 8);
const n = Math.round((420 * W) / 1230), slices = ways.map((way) => { const up = 4, rows = 60, o = new Uint8Array(4 * n * rows * up); for (let k = 0; k < rows; k++) { const s = shoot(way, { t: 1 + k / 60, kinds: 2 }).data; for (let i = 0; i < n; i++) { const p = 4 * (Math.round(cy + 0.35 * (i - n / 2)) * W + Math.round(cx - n / 2 + i)); for (let u = 0; u < up; u++) o.set(s.subarray(p, p + 4), 4 * ((k * up + u) * n + i)); } } return { w: n, h: rows * up, data: o }; });
sheet(`${O}/film-slices-caught.png`, slices, 2); say('done');
