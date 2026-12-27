// dump.mjs <out prefix> [slices] [periods before] : one period of the app's own flow on 432 with time turned round about its 4-fold axes, on the chart of his view, once it comes round.
// Writes <out>.json (the group, the turn, the jets and wells with what they give at each sixtieth of a second) and <out>.bin (float32: slices x nodes x 6: the flow that is solved, and the wind),
// at the nodes of a Gauss-Legendre grid (lat x lon). Also says how nearly the flow comes round, and how nearly the wind keeps its law.
import { writeFileSync } from 'node:fs';
import { open, SIZES, T, J, R, words } from './engine.mjs';
import { modes, project, flowAt } from './harmonics.js';
const { sphereChartPace } = await import(R + 'src/fluid-sphere-shaders.js');
const [out = 'x', slicesS = '120', lead = '4'] = process.argv.slice(2), E = process.env, N = +slicesS, t0 = performance.now(), say = (s) => console.log(((performance.now() - t0) / 1000).toFixed(1).padStart(6) + ' s  ' + s);
const sig = E.SIG || '432', tc = E.TC || 't2.r0.0', chart = E.CHART || 'peirce', e = open(sig, tc, { ...SIZES.half, chart, ...(E.TUNING ? { tuning: words(E.TUNING) } : null), ...(E.VISC ? { visc: +E.VISC } : null) });
const pace = sphereChartPace(chart), PER = Math.round(60 * e.turn.period), every = PER / N;
e.solve(T.turnSolveSteps(6), 300);
for (let i = 0; i < PER * +lead; i++) { e.step(1 / 60, { flowOnly: i < PER * (+lead - 1) }); if (i % 60 === 0) { e.draw(); e.gl.finish(); } }
while (Math.round(e.t * 60) % PER) e.step();
// Gauss-Legendre
const NLAT = 128, NLON = 256, xs = [], ws = [];
for (let i = 0; i < NLAT; i++) { let x = Math.cos(Math.PI * (i + 0.75) / (NLAT + 0.5)), dp = 0; for (let it = 0; it < 50; it++) { let p0 = 1, p1 = x; for (let k = 2; k <= NLAT; k++) { const p2 = ((2 * k - 1) * x * p1 - (k - 1) * p0) / k; p0 = p1; p1 = p2; } dp = NLAT * (x * p1 - p0) / (x * x - 1); const dx = p1 / dp; x -= dx; if (Math.abs(dx) < 1e-15) break; } xs.push(x); ws.push(2 / ((1 - x * x) * dp * dp)); }
// the cube's frame: its axes are those of the group's three half turns
const mul = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]], tr = (M, v) => [M[0] * v[0] + M[3] * v[1] + M[6] * v[2], M[1] * v[0] + M[4] * v[1] + M[7] * v[2], M[2] * v[0] + M[5] * v[1] + M[8] * v[2]];
const unit = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); }, cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
const half = e.d.group.filter((g) => Math.abs(g[0] + g[4] + g[8] + 1) < 1e-6).map((g) => { const c = [[g[0] + 1, g[3], g[6]], [g[1], g[4] + 1, g[7]], [g[2], g[5], g[8] + 1]].sort((p, q) => Math.hypot(...q) - Math.hypot(...p))[0]; return unit(c); });
if (half.length !== 3) throw Error('the group has ' + half.length + ' half turns');
const X = half[0], Y = half[1], Z = unit(cross(X, Y)), A = [...X, ...Y, ...Z];
const nodes = []; for (let i = 0; i < NLAT; i++) for (let j = 0; j < NLON; j++) { const f = 2 * Math.PI * j / NLON, s = Math.sqrt(1 - xs[i] * xs[i]); nodes.push([s * Math.cos(f), s * Math.sin(f), xs[i]]); }
const L = +(E.L || 96), count = modes(L).length, book = { u: new Float32Array(N * count), w: new Float32Array(N * count) }, places = nodes.map((p) => tr(A, p)), left = { u: [0, 0], w: [0, 0] };
let round = 0, norm = 0, first = null;
const jets = e.set.jets.map((j, i) => ({ back: e.back[i], src: j.src, copies: j.copies.map((c) => mul(A, c.p)), ahead: j.copies.map((c) => mul(A, c.a)), side: j.copies.map((c) => mul(A, c.l)), radius: j.radius, color: [], dye: [], push: [] }));
const wells = e.set.wells.map((w) => ({ tback: !!w.tback, fwdOnly: w.fwdOnly === undefined ? null : !!w.fwdOnly, copies: w.copies.map((c) => mul(A, c.p)), radius: w.radius, src: w.src, tph: w.tph, on: [], color: [] }));
for (let k = 0; k <= N; k++) {
  const w = e.flow(), W = places.map((p) => mul(A, w.at(p)));
  if (k === N) { W.forEach((v, i) => { for (let c = 0; c < 3; c++) { round += (v[c] - first[i][c]) ** 2; norm += v[c] ** 2; } }); break; }
  if (!k) first = W;
  const u = e.vel(), U = places.map((p) => mul(A, u.at(p)));
  for (const [name, F] of [['u', U], ['w', W]]) {
    const a = project(L, xs, ws, NLON, (i, j) => F[i * NLON + j]); book[name].set(a, k * count);
    // (what of the flow the numbers do not hold, at every 37th node)
    if (k % 20 === 0) for (let i = 0; i < nodes.length; i += 37) { const g = flowAt(L, a, 0, nodes[i]); for (let c = 0; c < 3; c++) { left[name][0] += (g[c] - F[i][c]) ** 2; left[name][1] += F[i][c] ** 2; } }
  }
  for (let s = 0; s < every; s++) e.step(1 / 60);
}
// what the jets give, at each sixtieth of a second of the round (jetPackets is a function of the time alone but for the wells' tick)
for (let s = 0; s < PER; s++) {
  const pk = J.jetPackets(e.set, s / 60 + PER, 1 / 60, undefined, true);
  jets.forEach((j, i) => { j.color.push(pk[i].color.map((x) => +x.toFixed(4))); j.dye.push(+pk[i].dyeRadius.toFixed(5)); const v = pk[i].copies[0].v; j.push.push([0, 1].map((n) => { const d = n ? e.set.jets[i].copies[0].l : e.set.jets[i].copies[0].a; return +(v[0] * d[0] + v[1] * d[1] + v[2] * d[2]).toFixed(5); })); });
  wells.forEach((w, i) => { const q = pk.slice(jets.length).find((x) => x.copies === e.set.wells[i].copies); w.on.push(q ? +q.dyeRadius.toFixed(5) : 0); w.color.push(q ? q.color.map((x) => +x.toFixed(4)) : 0); });
}
// his view: from the picture's own frame to the cube's, and the slide of the sheet
const { makeModel, applyView } = await import(R + 'src/model.js'), { picToDomMatrix } = await import(R + 'src/fluid-domain.js');
const hm = makeModel(sig); applyView(hm, E.VIEW || '-0.1675271_0.1375316_-0.0236082_0.9759418_-0.0354141_-0.1591706'); const hp = picToDomMatrix(hm, e.d), V = hp.view;
const own = { sig, tc, chart, pace, period: e.turn.period, N, L, A, group: e.d.group, G: e.turn.G, tau: e.turn.at * e.turn.part, radius: e.set.radius, view: { rows: V, pan: hp.peircePan, zoom: 4.625, keys: Object.keys(hp) }, jets, wells, engine: { ...J.JET_ENGINE, velFade: 0.986 } };
writeFileSync(`${E.OUT}/${out}.json`, JSON.stringify(own)); writeFileSync(`${E.OUT}/${out}.u.bin`, Buffer.from(book.u.buffer)); writeFileSync(`${E.OUT}/${out}.w.bin`, Buffer.from(book.w.buffer));
const power = (name) => { const list = modes(L), by = new Float64Array(L + 1); for (let k = 0; k < N; k++) list.forEach(([l], n) => { by[l] += l * (l + 1) * book[name][k * count + n] ** 2; }); const all = by.reduce((x, y) => x + y, 0); return [32, 48, 64, 80, 88].map((c) => `beyond ${c}: ${(100 * Math.sqrt(by.slice(c + 1).reduce((x, y) => x + y, 0) / all)).toFixed(2)} %`).join(', '); };
// the law: a harmonic with m = 2 mod 4 is the same at t and at d - t, one with m = 0 mod 4 the other way round; which d is best
const list = modes(L), lawAt = (d) => { let off = 0, all = 0; for (let k = 0; k < N; k++) { const j = ((d - k) % N + N) % N; list.forEach(([l, m], n) => { const x = book.w[k * count + n], y = (m % 4 ? 1 : -1) * book.w[j * count + n]; off += l * (l + 1) * (x - y) ** 2; all += l * (l + 1) * x * x; }); } return Math.sqrt(off / all); };
say(`${sig} ${tc} ${chart}: ${N} slices, ${count} harmonics; comes round to ${(100 * Math.sqrt(round / norm)).toFixed(2)} %, strength ${Math.sqrt(norm / nodes.length).toFixed(3)}; not held: u ${(100 * Math.sqrt(left.u[0] / left.u[1])).toFixed(2)} %, w ${(100 * Math.sqrt(left.w[0] / left.w[1])).toFixed(2)} %; misses ${e.f.turnStats().misses}, fails ${e.gl.failures.length}`);
say('w ' + power('w')); say('u ' + power('u')); say('the law, by how many slices the mirror is off: ' + [-3, -2, -1, 0, 1, 2, 3].map((d) => `${d}: ${(100 * lawAt(d)).toFixed(1)} %`).join(', '));
