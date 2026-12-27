// open-hand-page.test.js — a hand on what Unfold has laid open, on the whole built page in Node (tools/lib/page-twin/): the pointer, the wheel and the keys as a browser tells of them, through every line of the page
// that lies between them and the picture. The other tests of the hand make the page's parts themselves, and what they stand in for is asked here: Unfold's own view and its strip (page-guests.js, unfoldview.js), the keys
// (page-keyboard.js), Reload (page-layout.js), the loop, the Jets, and the stage's own word for where it has drawn the picture (gl3-printed.js, spot). Until Fri 25 Dec 2026 a wheel that did nothing on the open tile,
// a tap on it that set Play going and a fold that did not wait for the picture were each seen by no test.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';
import { PLANES, apply, mul } from '../src/three-planes.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let dir = '';
/** The page of this tree, built for this file. */
function builtPage() {
  if (dir) return path.join(dir, 'index.html');
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-hand-page-'));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  return path.join(dir, 'index.html');
}
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

// ---- what is asked of the page: written here as functions, and run there
/** Its stage's word is kept: the frame that it was last told, the one before that, and where it has drawn three places of the flat picture. */
const LISTEN = (o) => {
  const { stage } = o, tell = stage.setTorusUnfold, H = (globalThis.hand = { told: null, before: null });
  stage.setTorusUnfold = (f) => { H.before = H.told; H.told = f; return tell(f); };
  o.unfold.to(o.unfold.state().j);
  H.says = () => {
    const f = H.told, u = o.unfold.state(), b = stage.canvas.getBoundingClientRect(), kind = o.model().kind, blur = stage.blurInfo(), { shape } = f ?? {};
    const spots = [[0, 0], [1, 0], [0, 1]].map((p) => stage.spot(p)).map((s) => s && [b.left + s.x, b.top + s.y]);
    return {
      kappa: { H: 1, E: 0, S: -1 }[kind], pole: shape?.pole ?? 1, t: f?.t, tile: f?.tile, by: f?.hand ? [...f.hand.by] : null, eye: kind === 'H' && shape?.goes ? [[...shape.camera(f.tile)], [...shape.goes]] : null, spots, ring: shape?.copies?.ring?.slice(0, 1),
      box: [b.left, b.top, b.width, b.height], j: u.j ?? null, isOpen: !!u.open, zoom: o.state().zoom, view: [...o.model().st.view], play: !!o.state().playing || !!o.play()?.on, held: o.disc.hasHand(), moving: o.disc.moving(), deep: o.disc.placed().deep, address: o.state().address, exposed: !!blur.blurActive, torus: document.getElementById('work').dataset.torus ?? '',
    };
  };
};
const SAYS = () => JSON.stringify(globalThis.hand.says());
/** A tap where a corner of the tile lies: on the Pattern itself one sets Play going. */
const TAP = (o, seenAt) => {
  const [x, y] = seenAt, el = o.stage.canvas, more = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0 };
  el.dispatchEvent(new PointerEvent('pointerdown', { ...more, buttons: 1 })); el.dispatchEvent(new PointerEvent('pointerup', { ...more, buttons: 0 }));
};
const inPage = (fn, ...a) => ({ act: 'run', js: `return (${fn})(o${a.map((v) => `, ${JSON.stringify(v)}`).join('')})` });

// ---- a walk
const rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' })), says = inPage(SAYS), run = (js) => ({ act: 'run', js });
/** A mouse goes from one place of the pane to another, in shares of it, and rests there; `asked` in its middle and before it lets go. */
const drag = ([x0, y0], [x1, y1], n = 12) => [{ act: 'down', x: x0, y: y0, type: 'mouse' }, ...Array.from({ length: n }, (_, k) => ({ act: 'move', x: x0 + ((x1 - x0) * (k + 1)) / n, y: y0 + ((y1 - y0) * (k + 1)) / n, type: 'mouse' })), says, ...rest(14), says, { act: 'up', x: x1, y: y1, type: 'mouse' }];
const wheel = ([x, y], n) => Array.from({ length: n }, () => [{ act: 'wheel', x, y, dx: 0, dy: -100, notch: true }, ...rest(5)]).flat();
/** Play it, and hand over what the page said at each `says`. */
async function walk(address, steps, device = 'laptop') {
  const { lines, fell } = await playApart({ file: builtPage(), walk: { id: 'a hand on the open tile', device, address: `#${address}&tab=surface`, theme: 'dark', steps: [...rest(50), inPage(LISTEN), ...rest(3), ...steps.flat(Infinity)] } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], `${address}: the page runs without an error`);
  return lines.filter((l) => l.startsWith('  gives "{')).map((l) => JSON.parse(JSON.parse(l.slice(8))));
}

// ---- where a place of the tile's plane stands, by the stage's own word for the picture that it has drawn (as in tools/check/unfold/a-hand-on-the-open-tile-is-the-patterns.mjs)
/** What has become of the tile's plane in the picture: with no hand, and by one. */
const cameraOf = ({ kappa, eye, by }) => (kappa > 0 ? (by ? mul(mul(eye[0], PLANES[1].inv(eye[1])), mul(by, eye[1])) : eye[0]) : by ?? [1, 0, 0, 0, 1, 0, 0, 0, 1]);
const pxOf = (s, p) => { const q = apply(cameraOf(s), p), [u, v] = s.kappa > 0 ? (s.pole ? PLANES[1].flat(q) : [q[0] / q[2], q[1] / q[2]]) : [q[0], q[1]], [o, a, b] = s.spots; return [0, 1].map((i) => o[i] + u * (a[i] - o[i]) + v * (b[i] - o[i])); };
function placeAt(s, [x, y]) {
  const [o, a, b] = s.spots, u = [a[0] - o[0], a[1] - o[1]], v = [b[0] - o[0], b[1] - o[1]], d = u[0] * v[1] - u[1] * v[0], p = [((x - o[0]) * v[1] - (y - o[1]) * v[0]) / d, ((y - o[1]) * u[0] - (x - o[0]) * u[1]) / d];
  return apply(PLANES[s.kappa].inv(cameraOf(s)), s.kappa < 0 ? [...p, Math.sqrt(1 - p[0] ** 2 - p[1] ** 2)] : s.pole ? PLANES[1].lift(...p) : PLANES[1].unit([...p, 1]));
}
const inPane = (s, [x, y]) => [s.box[0] + x * s.box[2], s.box[1] + y * s.box[3]], apart = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);

test('a mouse slides the open tile and paints nothing on it, a wheel and + bring it nearer, and 0 takes it home; the same place of it stays under the pointer by the stage’s own word', async () => {
  const A = [0.46, 0.46], B = [0.55, 0.42], C = [0.52, 0.56];
  for (const address of ['k=3333&print=fluid&unf=0.6', 'k=*237&print=quotient&chart=klein&unf=0.8', 'k=532&print=quotient&unf=0.8']) {
    const [was, moving, held, slid, nearer, keyed, home] = await walk(address, [says, drag(A, B), rest(90), says, wheel(C, 3), rest(60), says, { act: 'key', key: '+' }, rest(40), says, { act: 'key', key: '0' }, rest(60), says]);
    assert.deepEqual([was.by, was.t, was.torus], [null, 0, 'paint'], address);
    const place = placeAt(was, inPane(was, A));
    assert.ok(held.by && held.held, `${address}: the mouse has hold of it`); assert.ok(apart(pxOf(held, place), inPane(was, B)) < 0.5, `${address}: what it held stands at ${pxOf(held, place)}, and the pointer is at ${inPane(was, B)}`);
    assert.ok(moving.exposed, `${address}: a picture in the middle of a drag is exposed`); assert.ok(!slid.held && !slid.moving && !slid.play, address);
    // (the globe is brought nearer about its middle, as the Pattern has it)
    const at = was.kappa < 0 ? slid.spots[0] : inPane(was, C), under = was.kappa < 0 ? [0, 0, 1] : placeAt(slid, at);
    assert.ok(nearer.zoom > 1.35 * slid.zoom && (was.kappa < 0 || apart(pxOf(nearer, under), at) < 0.5), `${address}: three notches, ${nearer.zoom / slid.zoom} times nearer, and the place under the pointer stands at ${pxOf(nearer, under)}, not at ${at}`);
    assert.ok(Math.abs(keyed.zoom / nearer.zoom - 1.2) < 0.01, `${address}: + brings it ${keyed.zoom / nearer.zoom} times nearer`);
    assert.deepEqual([home.by, home.zoom, home.moving], [null, was.zoom, false], `${address}: 0 takes it home`); home.view.forEach((v, i) => assert.ok(Math.abs(v - was.view[i]) < 1e-9, address));
  }
});

test('a tap on the open tile sets no Play going, though it is on a corner', async () => {
  const address = 'k=3333&print=quotient&unf=0.5', [was] = await walk(address, [says]), corner = pxOf(was, was.ring[0]);
  assert.ok(corner.every(Number.isFinite));
  const [on, later] = await walk(address, [inPage(TAP, corner), rest(4), says, rest(40), says]);
  for (const s of [on, later]) assert.deepEqual([s.play, s.by, s.held], [false, null, false]);
});

test('played back, the way waits at the tile until the picture is home, and the figure folds up from there; and a pointer that is down on the Pattern at the end is let go of', async () => {
  const all = await walk('k=3333&print=quotient&unf=0.5', [drag([0.46, 0.46], [0.54, 0.44]), rest(60), says, run('o.unfold.play("surface")'), Array.from({ length: 150 }, () => [...rest(1), says])]), [, , slid, ...way] = all;
  assert.ok(slid.by && slid.j === 0.5);
  const homeIn = way.findIndex((s) => !s.by);
  assert.ok(homeIn > 5 && homeIn < 25, `it is home in picture ${homeIn}`);
  // (the page's own place on the way stands meanwhile, and so does the thumb of the strip. The stage is told of no fold)
  way.slice(0, homeIn).forEach((s, i) => { assert.equal(s.j, 0.5, `picture ${i}: the thumb is at ${s.j}`); assert.equal(s.t, 0, `picture ${i}: it folds, though the picture is not home`); });
  const folds = way.slice(homeIn).map((s) => s.t);
  assert.ok(folds.at(-1) > 0.5, `and then it folds up, by ${folds.at(-1)} at the last`); folds.forEach((t, i) => assert.ok(!i || (t >= folds[i - 1] && t - folds[i - 1] < 0.06), `from ${folds[i - 1]} to ${t} in picture ${i}`));
  // (and drawn back by the thumb: the stage stays at the tile until the picture is home, and has the fold after that)
  const [drawn, , , ...then] = await walk('k=3333&print=quotient&unf=0.5', [drag([0.46, 0.46], [0.54, 0.44]), rest(60), says, run('o.unfold.to(0.4)'), rest(2), says, rest(60), says]).then(([a, b, s, ...more]) => [s, a, b, ...more]);
  assert.ok(drawn.by && then[0].by && then[0].j < 0.45, `${then[0].j}`); assert.equal(then[0].t, 0, 'the thumb is in the fold, and the tile lies flat still'); assert.ok(!then[1].by && then[1].t > 0.1, `${then[1].t}`);
  const [end, held, back, later] = await walk('k=3333&print=quotient&unf=1', [says, { act: 'down', x: 0.4, y: 0.5, type: 'mouse' }, ...Array.from({ length: 4 }, (_, k) => ({ act: 'move', x: 0.4 + 0.01 * k, y: 0.5, type: 'mouse' })), says, run('o.unfold.to(0.9)'), rest(4), says, run('o.unfold.to(0.7)'), rest(20), says]);
  assert.deepEqual([end.torus, held.held], ['tiled', true]);
  assert.deepEqual([back.torus, back.held, back.moving], ['paint', false, false], 'it would not be heard to lift'); assert.deepEqual([later.held, later.by], [false, null]);
});

test('the link of a tile that he has slid opens on the same picture, and home the Pattern is as he had it, also where that was nearer than what lies open can be', async () => {
  // (a hand puts the deep camera aside, and what Riemann's sphere has beyond the plane's nearest: page-open-hand.js, putAside. The link said nothing of it, and had the Pattern at 1, or at 8 times. Found Fri 25 Dec 2026)
  for (const [address, nearer, chart] of [['k=3333&print=quotient', wheel([0.56, 0.55], 24), 'disc'], ['k=442&print=quotient', run('o.setZoom(30)'), 'riemann']]) {
    const brought = [run('o.setMain("pattern")'), rest(8), run(`o.setChart("${chart}")`), rest(20), nearer, rest(30), run('o.setMain("surface")'), rest(20), run('o.unfold.open(0.6)'), rest(60)];
    const [was, , , slid] = await walk(`${address}&unf=0.6`, [brought, says, drag([0.46, 0.46], [0.54, 0.42]), rest(60), wheel([0.52, 0.56], 1), rest(60), says]);
    assert.ok(was.zoom > 25 && slid.by && slid.zoom < was.zoom / 2, `${address}: ${was.zoom} times, and under a hand ${slid.zoom}`);
    const [again, home] = await walk(slid.address, [says, { act: 'key', key: '0' }, rest(60), says]);
    assert.ok(again.by && Math.abs(again.zoom - slid.zoom) < 1e-6 * slid.zoom, address); again.spots.forEach((p, i) => assert.ok(apart(p, slid.spots[i]) < 0.5, `${address}: a place of the picture is ${apart(p, slid.spots[i])} px off`));
    assert.ok(!home.by && Math.abs(home.zoom - was.zoom) < 1e-6 * was.zoom, `${address}: home it is ${home.zoom} times, and it was ${was.zoom}`);
    assert.equal(!!home.deep, chart === 'disc', address); if (was.deep) for (const k of ['h0Px', 'logScalePx', 'vRefPx']) assert.ok(Math.abs(home.deep[k] / was.deep[k] - 1) < 1e-5, `${address}: ${k} ${home.deep[k]}, and it was ${was.deep[k]}`);
  }
});

test('the copy that lies open at a link with a hand in it is the one that lay open before the hand, however near he has the Pattern', async () => {
  // (from sixteen times on it was the one nearest to where the hand had gone, 80 px aside. A walk by lot found it, Fri 25 Dec 2026)
  const opened = async (more) => (await walk(`k=*237&print=pebbles&chart=klein&unf=0.785${more}`, [says]))[0], [, goes] = (await opened('')).eye;
  for (const more of ['&hand=0_1.7_0', '&z=90&hand=0_1.7_0']) {
    const { by, eye } = await opened(more);
    assert.ok(by && Math.acosh(by[8]) > 1.5, `${more}: ${by}`); goes.forEach((v, i) => assert.ok(Math.abs(eye[1][i] - v) < 1e-6, `${more}: ${eye[1]}, and it was ${goes}`));
  }
});

// ---- what the page's meters say of it (surface-ghost.js, surface-quality.js, skip-log-capture.js), by all the lines that lie between them and the hand
// (there are no pixels in Node: every look finds a blank picture, and that is not asked here)
const METERS = (o) => { const { ppt, grade, ghost, events, anomalies } = o.fidelity.get(); return JSON.stringify({ ppt, grade, ghosts: ghost.ghostFrames, looked: ghost.samples, moved: ghost.movingFrames, step: ghost.stepPx, pops: events.map((e) => e.channel || e.kind), said: anomalies.map((a) => a.kind).filter((k) => !/blank|vanish/.test(k)) }); };
const EPISODE = (o) => { const { trace, diagnostics } = o.skipLog.flush('manual'); return JSON.stringify({ trace, panDrift: diagnostics.panDrift ?? null, releaseTurn: diagnostics.releaseTurn ?? null }); };
const asked = (fn) => inPage(fn), forget = run('o.fidelity.reset(); o.skipLog.flush("marker"); return 0;');

test('the page counts a hand on the open tile by the picture that it moves: its way and its exposure, the time to the first picture, its drift, its release and how sharp it is', async () => {
  const swipes = (n, dx) => Array.from({ length: n }, () => ({ act: 'wheel', x: 0.46, y: 0.46, dx, dy: 3 })), step = (e, op) => e.trace.find((s) => s.op === op);
  for (const address of ['k=oo&print=weave', 'k=o&print=jets', 'k=532&print=jets']) {
    // (it lets go while it moves, to the right and then back, and goes nowhere near what would stop its run: open-wall.js)
    const stroke = (way) => { const at = (act, k) => ({ act, x: 0.47 + way * 0.004 * k, y: 0.46 + way * 0.002 * k, type: 'mouse' }); return [at('down', 0), ...Array.from({ length: 8 }, (_, k) => at('move', k + 1)), at('up', 8)]; };
    const [slid, episode, shut, wheeled, , soon, nearer] = await walk(`${address}&unf=0.5`, [forget, stroke(1), rest(60), asked(METERS), asked(EPISODE), run('o.motion.set({ shutter: 0 })'), forget, stroke(-1), rest(10), asked(METERS), run('o.motion.set({ shutter: 2 })'), rest(60), forget, swipes(6, 9), rest(40), asked(EPISODE), says, wheel([0.46, 0.46], 12), rest(4), asked(METERS), rest(80), asked(METERS)]);
    assert.ok(slid.looked > 15 && slid.moved > 10 && slid.step > 3, `${address}: ${JSON.stringify(slid)}`); assert.deepEqual([slid.ghosts, slid.pops, slid.said], [0, [], []], address);
    assert.ok(shut.ghosts > 5, `${address}, its shutter shut: ${JSON.stringify(shut)}, and open ${JSON.stringify(slid)}`);
    const { ms, actualMs, target } = step(episode, 'surface-drag') ?? {}, pan = step(wheeled, 'wheel');
    assert.ok(target === undefined && ms >= 0 && actualMs >= ms && actualMs < 60, `${address}: a drag has its time, ${JSON.stringify(step(episode, 'surface-drag'))}`); assert.ok(pan?.ms >= 0 && pan.actualMs < 60, `${address}: and a swipe, ${JSON.stringify(pan)}`);
    assert.ok(episode.panDrift.samples > 5 && !episode.panDrift.flagged && episode.panDrift.maxErrorPx < 0.1, `${address}: ${JSON.stringify(episode.panDrift)}`);
    assert.ok(episode.releaseTurn?.samples === 1 && !episode.releaseTurn.flagged && episode.releaseTurn.beforePx > 2, `${address}: ${JSON.stringify(episode.releaseTurn)}`);
    assert.ok(slid.ppt !== 1 && slid.ppt < 2.5 && soon.ppt > 3 * slid.ppt && slid.grade !== 'blurry' && soon.grade === 'blurry', `${address}: ${slid.ppt} px to a texel, ${slid.grade}; brought nearer ${soon.ppt}, ${soon.grade}`);
    // (once that rests, a print that stands is painted finer there: open-picture.js, finerParts. A flow is not)
    assert.ok(/jets/.test(address) ? nearer.ppt > 4 * slid.ppt && nearer.grade === 'blurry' : nearer.ppt < 1.3 && nearer.grade === 'sharp', `${address}, brought nearer and at rest: ${nearer.ppt} px to a texel, ${nearer.grade}`);
  }
  // (a strong swipe ends at the wall, dead, and its events go on: that is no broken rhythm)
  const strong = Array.from({ length: 46 }, (_, i) => { const v = 90 * (i < 5 ? (i + 1) / 5 : Math.exp(-(i - 5) / 9)); return { act: 'wheel', x: 0.45, y: 0.45, dx: Math.round(-0.8 * v), dy: Math.round(0.6 * v) }; }).filter((s) => s.dx || s.dy);
  const [held] = await walk('k=442&print=weave&unf=0.5', [forget, strong, rest(30), strong, rest(40), asked(METERS)]);
  assert.deepEqual([held.pops, held.said, held.ghosts], [[], [], 0]); assert.ok(held.moved > 5);
  // (the end of a swipe that has turned the figure moves nothing on the tile, and a key a second later stopped its clock)
  const [turned] = await walk('k=3333&print=quotient&unf=0.45', [forget, swipes(10, 9), run('o.unfold.to(0.55)'), swipes(12, 6), rest(60), { act: 'key', key: '+' }, rest(40), asked(EPISODE)]);
  assert.deepEqual([step(turned, 'wheel').events > 20, step(turned, 'wheel').actualMs], [true, undefined], JSON.stringify(step(turned, 'wheel')));
  // (and the Clocks that the Pattern paints for the tile, out of sight, now one tile of them and now the whole disc, are no pops of theirs)
  const [clocks] = await walk('k=333&print=clocks&unf=0.97', [forget, run('o.unfold.to(0.9)'), rest(60), run('o.unfold.to(0.7)'), rest(60), run('o.unfold.to(0.97)'), rest(60), asked(METERS)], 'pixel-9');
  assert.deepEqual(clocks.pops, []);
});

// ---- the end of Unfold: the Pattern itself is slid there, and the stage lies over it with the edges of the tiles (torus-print.js, edgesOver)
/**
 * How long the last picture of the Pattern was exposed, and that of the edges over it, in steps (0: it is sharp), how far the edges say that they went, and what the page has counted. stands, stood, went: by which motion the open tile lies in
 * the pane, and in the picture before, and by which the Pattern is said to have gone under it since.
 */
const SHUTS = (o) => {
  const e = o.stage.edges?.(), p = o.disc.blurInfo(), { ghostFrames, movingFrames } = o.fidelity.get().ghost, { torus } = document.getElementById('work').dataset, { told, before } = globalThis.hand, by = (f) => [[...f.shape.camera(1, 1)], [...(f.hand?.by ?? [1, 0, 0, 0, 1, 0, 0, 0, 1])]], kappa = { H: 1, E: 0, S: -1 }[o.model().kind];
  return JSON.stringify({ over: torus === 'tiled' && !!told.lines, edges: e?.exposed ? e.steps : 0, step: e?.step ?? 0, pattern: p.blurActive ? p.blurSteps : 0, ghosts: ghostFrames, moved: movingFrames, kappa, stands: by(told), stood: before?.lines ? by(before) : null, went: told.went ? [...told.went.by] : null });
};
const HIS = 'k=o3x&p=aAc.c0b&c=2_0_1_o0/2.4_0_2_x0/3.6_0_0&print=pebbles&v=0_-0.6934452593_1.4125851653_-1.3645567411&eye=0.173_-0.464_1_0.064&dec=0';

test('at the end of Unfold the edges of the tiles go through a shutter with the Pattern that they lie over: for as long in every picture, and sharp in the same one; and where they do not each picture is a ghost to the page', async () => {
  // (his view and his note of Sat 26 Dec 2026, 13:41: "If I'm in the shape view and I scroll, I don't get motion blur". For over a minute he slid the wholly unfolded surface by up to 800 px a picture, under edges that were sharp in each, and the
  // line at the top said 0 ghosts. The class: the disc, Klein's, the plane, the globe and the donut, whose tile goes by a way of its own; a swipe, a zoom, a mouse that holds still and one that lets go)
  const swipe = (n, more = {}) => Array.from({ length: n }, () => ({ act: 'wheel', x: 0.46, y: 0.46, dx: 34, dy: 9, ...more })), shuts = asked(SHUTS), each = (steps) => steps.map((s) => [s, shuts]);
  const mouse = (act, k) => ({ act, x: 0.4 + 0.02 * k, y: 0.45 + 0.004 * k, type: 'mouse' }), hold = [mouse('down', 0), ...each(Array.from({ length: 8 }, (_, k) => mouse('move', k + 1))), ...each(rest(12))];
  for (const [address, ...hands] of [[HIS, swipe(12), hold], ['k=3333&print=quotient&chart=klein', swipe(8)], ['k=442&print=weave', swipe(8), swipe(8, { dx: 0, dy: -60, pinch: true })], ['k=532&print=pebbles', swipe(8)], ['k=o&print=weave', swipe(8)]]) {
    const told = await walk(`${address}&unf=1`, [rest(60), forget, ...hands.map((h) => [h === hold ? h : each(h), each(rest(4)), rest(90), shuts])]);
    assert.ok(told.every((x) => x.over), `${address}: the edges stand over the Pattern`);
    const went = told.filter((x) => x.edges || x.pattern);
    assert.ok(went.length >= 6 * hands.length, `${address}: ${went.length} pictures`);
    for (const x of told) assert.ok(!x.edges === !x.pattern && Math.abs(x.edges - x.pattern) < 0.2, `${address}: ${JSON.stringify(x)}`);
    // (the way is the Pattern's: by it the tile stood where it did in the picture before. Where another copy of it lies open by now, the one nearer the middle, there is no telling)
    const at = ([own, by]) => mul(by, own), gone = told.filter((x) => x.went && x.stood), same = gone.filter((x) => mul(mul(x.went, at(x.stood)), PLANES[x.kappa].inv(at(x.stands))).every((v, k) => Math.abs(v - +(k % 4 === 0)) < 1e-6));
    assert.ok(same.length >= 0.6 * gone.length && same.length >= 4 && gone.some((x) => x.step > 15), `${address}: in ${same.length} of ${gone.length} pictures, by ${gone.map((x) => x.step.toFixed(0)).join(' ')} px`);
    assert.deepEqual([told.at(-1).edges, told.at(-1).pattern, told.at(-1).ghosts], [0, 0, 0], `${address}: at rest both are sharp`); assert.ok(told.at(-1).moved >= 5 * hands.length, address);
  }
  const deaf = run('const { edges } = o.stage; o.stage.edges = () => { const e = edges(); return e && { ...e, exposed: false }; }; return 0;');
  const [left] = await walk(`${HIS}&unf=1`, [rest(60), deaf, forget, swipe(24), shuts]);
  assert.ok(left.moved > 20 && left.ghosts > 20, `edges that are left sharp: ${left.ghosts} ghosts in ${left.moved} pictures`);
});
