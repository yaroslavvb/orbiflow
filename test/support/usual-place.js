// usual-place.js: what the page's meter measures of pictures that stand in their usual place, as one word. The mask of a round picture goes along with it since Sun 27 Dec 2026, and
// nothing that was measured before may have moved by that: test/meter-aside.test.js holds the word that the code of 0e6cd343 gave, the day before. (It is another one since Wed 30 Dec 2026, when the stereographic map and
// Peirce's square took a larger size to open with. Without those two it is ba65036ebe4601e43abf on both sides of that)
//   word({ math, card, glsl }): the modules src/fidelity-math.js, test/support/meter-card.js and test/_glsl-card.js, of whichever tree
import crypto from 'node:crypto';

const SIZES = [[1230, 908, 906], [1376, 894, 1376], [443, 771, 443]], ZOOMS = [0.35, 0.403, 1, 1.6, 9], I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1], turn = (a) => [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)];
const CHARTS = { H: ['disc', 'klein', 'log', 'uhp', 'band'], S: ['globe', 'stereo', 'projdisc', 'lambert', 'peirce'], E: ['riemann', 'proj', 'ring', 'plane'] };
const light = (u, v) => 0.4 + 0.3 * Math.sin(21 * u + 9 * v) * Math.cos(17 * v);
// (nine digits: the last ones are the engine's own sines)
const plain = (k, x) => (typeof x === 'number' ? Number(x.toPrecision(9)) || 0 : ArrayBuffer.isView(x) ? [...x].map((v) => Number(v.toPrecision(9)) || 0) : x);

/** The masks of the class, in the order that they are looked at. */
export function* cameras(math) {
  for (const [W, H, fitW] of SIZES) for (const [kind, charts] of Object.entries(CHARTS)) for (const chart of charts) for (const z of ZOOMS) {
    yield math.computeCameraFidelityMotion({ kind, chart, W, H, fitW, Rpx: 0.47 * Math.min(fitW, H) * z, zoom: z, prevZoom: z * 1.01, frameAccH: [Math.cosh(0.01), 0, Math.sinh(0.01), 0, 0], frameAccE: [Math.cos(0.01), Math.sin(0.01), 0.02, -0.03],
      sphereView: turn(0.02), prevSphereView: I3, riemannView: turn(0.02), prevRiemannView: I3, ballAt: [fitW / 2, H / 2], scaleE: 90, euclidSubtype: chart === 'ring' ? 'frieze' : 'wallpaper' });
  }
}

export function word({ math, card, glsl }) {
  const all = [], px = new Uint8Array(4096), seen = new Set();
  for (let i = 0; i < 1024; i++) { const l = light((i % 32 + 0.5) / 32, (Math.floor(i / 32) + 0.5) / 32); px.set([255 * l, 160 * l * l, 255 * (1 - l), 255], 4 * i); }
  for (const { shiftUv, turnPx, rotRad, discMask, zoomRatio, warpZoom, zoomPx, speedPx, flowPx } of cameras(math)) {
    all.push([shiftUv, turnPx, rotRad, discMask, zoomRatio, warpZoom, zoomPx, speedPx, flowPx]);
    if (seen.has(String(discMask))) continue;
    seen.add(String(discMask)); all.push(math.analyzePixelGrid(px, 32, 32, { discMask }));
  }
  // (the three programs by their own text, on two pictures of a flow)
  const texture = (f) => Object.assign((uv, lod, whole) => (whole ? f((uv[0] + 0.5) / 64, (uv[1] + 0.5) / 64) : f(uv[0], uv[1])), { size: [64, 64] }), picture = (a) => (u, v) => { const l = light(u + a, v - a); return [l, 0.5 * light(v, u), 0.3 * l * l, 0.5]; };
  const [change, rhythm, looks] = [math.REDUCE_FS, math.CADENCE_FS, math.STATS_FS].map(glsl.shader), at = (i) => [(i & 3) + 0.5, (i >> 2) + 0.5, 0, 1];
  for (const mask of [[0.139, 0.188, 0.5, 0.368], [0.305, 0.47, 1, 0.5], [0, 0, 0, 0.5]]) {
    const told = { uShiftUv: [0.012, -0.02], uZoomRatio: 1.03, uDiscMask: mask, uRotRad: 0.02, uAspect: 1.35, uCurr: texture(picture(0)), uPrev: texture(picture(0.01)), uRow: 0 };
    change.set(told); rhythm.set(told);
    for (const i of [5, 6, 9, 15]) all.push(change.run({ gl_FragCoord: at(i) }).o);
    all.push(rhythm.run({ gl_FragCoord: at(0) }).o);
  }
  looks.set({ uCurr: texture(picture(0)), uDyeScale: [-1, 20, 0.6, 0.9], uRow: 0 });
  for (const p of [at(5), at(10), [3.5, 24.5, 0, 1]]) all.push(looks.run({ gl_FragCoord: p }).o);
  // (and the stand-in card, which the tests of the tracker look through)
  const film = [0, 0.01].map((a) => card.smallPicture((u, v) => light(u + a, v)));
  all.push(card.changeOf(film[1], film[0], { uShiftUv: [0, 0], uZoomRatio: 1, uDiscMask: [0.305, 0.47, 1, 0.5] }));
  return crypto.createHash('sha256').update(JSON.stringify(all, plain)).digest('hex').slice(0, 20);
}
