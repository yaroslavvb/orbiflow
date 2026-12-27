// scene.js — the lab's scene, out of what bake/dump.mjs wrote: the mouths of the jets that blow and their inks through a period, and his view.

const mul3 = (A, B) => [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => A[3 * r] * B[c] + A[3 * r + 1] * B[3 + c] + A[3 * r + 2] * B[6 + c]));
const cols = (M) => new Float32Array([M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]]);

/** `springs`: the ink that comes up in the surface's points, too (those of the copies that run forwards). */
export function sceneOf(data, { springs = true } = {}) {
  const { period, pace, jets, wells, engine } = data, wide = jets[0].color.length, blow = jets.filter((j) => !j.back), wet = springs ? wells.filter((w) => !w.tback && w.on.some((x) => x > 0)) : [];
  const count = blow.length + wet.length, table = new Float32Array(4 * wide * count), mouths = [];
  blow.forEach((j, k) => {
    j.copies.forEach((at) => mouths.push({ at, ink: k }));
    for (let i = 0; i < wide; i++) { table.set(j.color[i], 4 * (k * wide + i)); table[4 * (k * wide + i) + 3] = j.dye[i]; }
  });
  const own = mouths.length;
  wet.forEach((w, n) => {
    const k = blow.length + n; w.copies.forEach((at) => mouths.push({ at, ink: k }));
    for (let i = 0; i < wide; i++) if (w.on[i] > 0) { table.set(w.color[i], 4 * (k * wide + i)); table[4 * (k * wide + i) + 3] = w.on[i]; }
  });
  return { period, pace, mouths, jets: own, inks: { wide, count, table }, fade: engine.dyeFade ** 60, radius: data.radius };
}

/** A book of the app's flow: its numbers times the chart's pace, and the law of time put on it to the last digit (`law`). */
export function bookOf(data, numbers, modes, { law = true } = {}) {
  const { N, L, pace } = data, list = modes(L), n = list.length, a = new Float32Array(N * n);
  for (let k = 0; k < N; k++) { const j = (N - k) % N; for (let i = 0; i < n; i++) { const x = numbers[k * n + i]; a[k * n + i] = pace * (law ? 0.5 * (x + (list[i][1] % 4 ? 1 : -1) * numbers[j * n + i]) : x); } }
  return { L, N, a };
}

/** His view of Sun 27 Dec 2026 on a picture w by h px (sphere-chart.js, sphereChartGeom): Peirce's square, 4.625 times as large. */
export function hisView(data, w, h, dpr = 1) {
  const { A, view } = data, W = w / dpr, H = h / dpr, px = ((0.39 * Math.min(W, H)) / 1.854074677301372) * view.zoom * dpr;
  // (view.rows takes a place of the ball to the picture's frame, and A one to the cube's)
  const V = view.rows, back = [V[0], V[3], V[6], V[1], V[4], V[7], V[2], V[5], V[8]];
  return { chart: 0, middle: [w / 2, h / 2], px, pan: view.pan, toBall: cols(mul3(A, back)) };
}
