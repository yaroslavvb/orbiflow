// The film run backwards on the ball ("Time + Color" with a time reversal, the Jets; src/fluid-turn-gl.js, src/fluid-sphere-turn.js). His note of
// Tue 22 Dec 2026, 20:23, on 432's Jets under an assignment that turns time round: "so it failed to solve it".
//
// Two cards stand in here. On the first the film's own shaders are run, text and all (_glsl.js), on a fluid that is given by a formula and
// has the symmetry the ball's fluid has: what is shown at a place, and the flow that is set there, is set beside what the law asks (and the
// mark of a flat and of a hyperbolic piece, which the same shader makes). The second draws nothing and keeps account, of every texture with
// its bytes and of every pass with what it reads and writes: on it the page's whole engine is led through a solve and through what may
// come after it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { glsl } from './_glsl.js';
import { foldHome } from './_turn-walk.js';
import { createMockGl, mountCanvas, uniformDeclsOf } from './_gl-mock.js';
import { makeModel } from '../src/model.js';
import { buildFluidDomain, picToDomMatrix, tcSigOf } from '../src/fluid-domain.js';
import { tcSet, tcClear, tcInfo, tcParse } from '../src/tc-store.js';
import { turnFor, turnHues, turnSeams, turnSeamDist, turnShare, turnVis, turnOverOf } from '../src/tc-turn.js';
import { buildJets, jetPackets, jetRadius, JET_ENGINE, tcInk, tcRecolour } from '../src/jets.js';
import { apply3, cross3, dot3, norm3, scale3, add3, smoothstep, transpose3 } from '../src/gl-math.js';
import { createTurnGL } from '../src/fluid-turn-gl.js';
import { createSphereTurn } from '../src/fluid-sphere-turn.js';
import { TURN_PROGRAMS, TURN_FLAT, turnOnBall } from '../src/fluid-turn-shaders.js';
import { cubeDirJS, sphereChartPace } from '../src/fluid-sphere-gl.js';
import { SPHERE_ZOOM_COMPOSITE_FS, SPHERE_ZOOM_TURN_SHOW_FS } from '../src/fluid-sphere-zoom-shaders.js';
import { DISPLAY_FS, TENT_PASS1_FS } from '../src/fluid-sphere-shaders.js';
import { createFluidGL } from '../src/fluid-gl.js';
import { resetFlags } from '../src/flags.js';

const PERIOD = 6;

function lay(sig, text) {
  const m = makeModel(sig);
  tcClear();
  tcSet({ ...tcParse(text), sig: tcSigOf(m) });
  const d = buildFluidDomain(m), turn = turnFor(d);
  assert.ok(turn, `${sig} ${text}: the engine can run it backwards (${tcInfo().problem})`);
  if (turn.p) turn.hues = turnHues(d.tc.n, turn.p, tcInk);
  return { m, d, tc: d.tc, turn };
}

/** A small generator of the same numbers every run. */
function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

// ---------------------------------------------------------------------------------------------------------------
// the film's own shaders, run on a fluid that is given by a formula

// Every way of turning time that a round surface has: a mirror, the point opposite, turns by a half, a quarter and a sixth, and those with
// the point opposite; and every number of costless symmetries from 1, where the page is the whole ball, to 60.
const ROUND = [
  ['*', 't2.r0'], ['x', 'c2.1_t2.r0'], ['22', 't2.r0'], ['*22', 't2.0.r0'], ['2x', 't2.r0'], ['44', 'c2.1_t2.r0'], ['3x', 't2.r0'], ['2*3', 't2.1.r0'], ['224', 't2.r0.0'],
  ['5x', 't2.r0'], ['226', 't2.r0.0'], ['227', 't2.0.r0'], ['2*4', 't2.r0.0'], ['2*5', 't2.0.r0'], ['432', 'c2.1.0_t2.r0.0'], ['*432', 't2.0.0.r0'], ['*532', 't2.r0.r0.r0'],
];

/** An ink and a flow with the symmetry of the group K and the period of the jets: spots and eddies about a place and all its copies. */
function fluidOf(K, colour) {
  const back = K.map(transpose3), q = norm3([0.31, -0.52, 0.79]), r = norm3([-0.6, 0.35, 0.44]), sharp = Math.max(6, 2 * K.length);
  const swell = (t, at) => 0.7 + 0.3 * Math.cos((2 * Math.PI * t) / PERIOD + at);
  return {
    ink(x, t) {
      const a = swell(t, 0.8) * Math.min(1, 0.08 + 0.85 * back.reduce((s, k) => s + Math.exp(sharp * (dot3(apply3(k, x), q) - 1)), 0));
      return [a * colour[0], a * colour[1], a * colour[2], a];
    },
    flow: (x, t) => scale3(K.reduce((v, k, i) => { const y = apply3(back[i], x); return add3(v, apply3(k, scale3(cross3(r, y), Math.exp(sharp * (dot3(y, r) - 1))))); }, [0, 0, 0]), swell(t, 2.1)),
  };
}

const programs = Object.fromEntries(Object.entries(TURN_PROGRAMS).map(([name, [, fs]]) => [name, glsl(fs)]));
const clampTo = (n) => (i) => Math.max(0, Math.min(n - 1, i)), goesRound = (n) => (i) => ((i % n) + n) % n;
/** What stands on a picture of w by h cells: `texel(i, j)`, worked out when it is first read; `bytes`: it holds 256 steps between 0 and 1. */
function content(w, h, texel, { wraps = false, bytes = false } = {}) {
  const kept = new Map(), [ci, cj] = [w, h].map(wraps ? goesRound : clampTo);
  function cell(i, j) {
    const x = ci(i), y = cj(j), at = y * w + x;
    if (!kept.has(at)) { const c = texel(x, y); kept.set(at, bytes ? c.map((v) => Math.round(255 * Math.max(0, Math.min(1, v))) / 255) : c); }
    return kept.get(at);
  }
  return {
    fetch: ([i, j]) => cell(i, j),
    at([u, v]) {
      const x = u * w - 0.5, y = v * h - 0.5, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
      const c = [cell(i, j), cell(i + 1, j), cell(i, j + 1), cell(i + 1, j + 1)], k = [(1 - a) * (1 - b), a * (1 - b), (1 - a) * b, a * b];
      return [0, 1, 2, 3].map((n) => k[0] * c[0][n] + k[1] * c[1][n] + k[2] * c[2][n] + k[3] * c[3][n]);
    },
  };
}

/** A card that works a texel out when it is asked for it, by the text of the program that drew it. told(): what the program in use would write now. */
function paperCard() {
  const units = [], pictures = [];
  let prog = '', set = {}, unit = 0;
  const gl = new Proxy({}, {
    get(_, k) {
      if (k === 'TEXTURE0') return 0;
      if (/^[A-Z][A-Z0-9_]*$/.test(k)) return k;
      if (k === 'useProgram') return (p) => { prog = p; set = {}; };
      if (/^uniform/.test(k)) return (name, ...v) => { set[name] = k.startsWith('uniformMatrix') ? { m: Array.from(v[1]) } : ArrayBuffer.isView(v[0]) ? Array.from(v[0]) : v.length === 1 ? v[0] : v; };
      if (k === 'activeTexture') return (n) => { unit = n; };
      if (k === 'bindTexture') return (_target, tex) => { units[unit] = tex; };
      if (k === 'texImage2D') return (...a) => { const w = a[3], h = a[4], numbers = Float32Array.from(a[8]); units[unit].fetch = content(w, h, (i, j) => Array.from(numbers.slice(4 * (j * w + i), 4 * (j * w + i) + 4))).fetch; };
      return () => ({});
    },
  });
  // (its uniforms, with what stands behind each sampler at this moment)
  function told() {
    const run = programs[prog], values = { ...set };
    for (const { type, name } of run.uniforms) if (type.startsWith('sampler')) values[name] = units[set[name]];
    return { run, values };
  }
  function createFbo(w, h, internal, _format, _type, _filter, wrap) {
    const f = { w, h, internal, tex: {}, now: null, how: { wraps: wrap === 'REPEAT', bytes: /8$/.test(internal) }, attach(n) { units[n] = f.now; return n; } };
    pictures.push(f);
    return Object.assign(f, { fbo: f });
  }
  return {
    gl, units, pictures, told, createFbo,
    blit(target, w, h) { const { run, values } = told(); target.now = content(w, h, (i, j) => run(values, [i + 0.5, j + 0.5]).o, target.how); },
    program: (name) => ({ prog: name, u: new Proxy({}, { get: (_, k) => k }) }),
  };
}

/** The film's engine for the ball `d`, whose fluid is `fluid`, on such a card. `faces`: how many a pass of the flow and one of the ink write. */
function filmOnPaper({ d, turn }, fluid, { faces: [flowW, inkW] = [6, 3], face = 256, sim = 32, ink = 64 } = {}) {
  const { gl, units, told, createFbo, blit, program } = paperCard(), K = d.group, p0 = norm3(d.p0), images = K.map((g) => apply3(g, p0));
  let clock = 0;
  const cubeOf = (res, now) => ({ res, now, attach(n) { units[n] = this.now; return n; } });
  const doubleOf = (res) => { const c = { read: cubeOf(res), write: cubeOf(res), swap() { [c.read, c.write] = [c.write, c.read]; } }; return c; };
  const ball = { chart: 'globe', simRes: sim, dyeRes: ink, inkTurn: 0, velCube: doubleOf(sim), dyeCube: doubleOf(ink), dyeTmpCube: cubeOf(ink) };
  const dirAt = (f, i, j, res) => cubeDirJS(f, (i + 0.5) / res, (j + 0.5) / res);
  // (which copy brings a texel home, as the engine's table has it: the nearest of the piece's middles)
  const tableOf = (res) => (K.length > 1 ? { fetch: ([i, j, f]) => { const x = dirAt(f, i, j, res); let near = 0; images.forEach((q, k) => { if (dot3(q, x) > dot3(images[near], x)) near = k; }); return [near, 0, 0, 0]; } } : null);
  const sg = createSphereTurn(gl, ball, {
    formats: { mrtWidth: () => flowW, dyeMrtWidth: () => inkW }, setPassState() {}, finestInk: () => face,
    folds: {
      bringsHome: true, simTable: () => tableOf(sim), dyeTable: () => tableOf(ink),
      bindState(u, foldUnit, groupUnit, res, bound) {
        gl.uniform1i(u.uFoldArr, foldUnit); gl.uniform1i(u.uFoldFace, foldUnit); gl.uniform1i(u.uGrpTex, groupUnit); gl.uniform1i(u.uRes, res);
        gl.uniform1i(u.uIdIdx, K.findIndex((g) => Math.abs(g[0] + g[4] + g[8] - 3) < 1e-9));
        if (bound) units[groupUnit] = { fetch: ([col, k]) => [...K[k].slice(3 * col, 3 * col + 3), 0] };
      },
    },
    targets: {
      blitCube(cube, _p, w, table, foldUnit) {
        if (table) units[foldUnit] = table;
        const { run, values } = told(), first = (f) => (w === 3 ? 3 * Math.floor(f / 3) : w === 1 ? f : 0);
        cube.now = { face(f, i, j) {
          const foldFace = table && { fetch: ([a, b]) => table.fetch([a, b, f]) };
          return run({ ...values, uFace: f, uFaceBase: first(f), uFoldFace: foldFace }, [i + 0.5, j + 0.5])[w === 1 ? 'o' : `o${f - first(f)}`];
        } };
      },
    },
  });
  ball.film = sg;
  const ctx = { dev: { isTouch: false }, velFmt: { internal: 'RG16F' }, dyeFmt: { internal: 'RGBA16F' }, sphereGL: { film: sg }, setVp() {}, blit };
  const film = createTurnGL({ gl, program, createFbo });
  film.setNozzle(jetRadius(d.tc.base));
  const live = (of) => { const t = clock; return { at: (x) => [...of(norm3(x), t), 1].slice(0, 4) }; };
  return {
    film, ball, clock: () => clock,
    /** A step of the fluid, in that chart: the film's flow is asked for, and a picture of the fluid is kept at its end. Gives the flow that the film has written. */
    step(chart = 'globe') {
      ball.chart = chart; clock += 1 / 60;
      ball.velCube.read.now = live(fluid.flow); ball.dyeCube.read.now = live(fluid.ink); ball.inkTurn++;
      film.setClock(clock); film.setGain(film.stats().ready ? 1 : 0);
      const flow = film.flow(ctx, turn, d) ? ball.velCube.read.now : null;
      ball.velCube.read.now = live(fluid.flow);
      film.ink(ctx, turn, d);
      return flow;
    },
    show: () => film.show(ctx, turn, d, null),
    /** Some places of a cube of that side: the texel, and where it looks. */
    places(n, res, rnd) { return Array.from({ length: n }, () => { const at = [Math.floor(6 * rnd()), Math.floor(res * rnd()), Math.floor(res * rnd())]; return { at, x: norm3(cubeDirJS(at[0], (at[1] + 0.5) / res, (at[2] + 0.5) / res)) }; }); },
  };
}

/** What the law asks of a place: whose side it is on (`a`), how much it shows of the other's ink (`v`), and what the other exposure has there. */
function lawAt({ tc, turn }, fluid, { zone, reach }) {
  const seams = turnSeams(turn, Math.max(zone, reach)), tau = turn.at * turn.part, G = turn.G, Gt = transpose3(G);
  return (x, t) => {
    const { q, side } = foldHome(turn, x), dist = turnSeamDist(seams, q), y = apply3(G, x), f = fluid.ink(y, tau - t);
    const strength = f[3] || 1, rgb = turn.p ? tcRecolour(tc.n, f.slice(0, 3), turn.p) : f.slice(0, 3);
    return { a: turnShare(dist, zone, side), v: turnVis(dist, reach), film: [...rgb, strength], flow: scale3(apply3(Gt, fluid.flow(y, tau - t)), -1) };
  };
}
const apart = (a, b) => Math.max(...a.map((x, i) => Math.abs(x - b[i])));
/** The steps in which a first film comes whole, and a little more. */
const WHOLE = Math.round(60 * 1.35 * PERIOD);
const nameOf = (sig, text, s) => `${sig} ${text}, ${s.d.group.length} costless`;

test('the ball shows the law: at every place the fluid\'s own ink and the film\'s, taken through the page and brought back, by the mark', () => {
  const rnd = rng(3);
  for (const [sig, text] of ROUND) {
    const s = lay(sig, text), name = nameOf(sig, text, s), fluid = fluidOf(s.d.group, s.turn.p ? tcInk(s.tc.n, 0).b : [0.2, 0.9, 0.45]), p = filmOnPaper(s, fluid);
    for (let k = 0; k < WHOLE; k++) p.step();
    const st = p.film.stats();
    assert.ok(st.ready && !st.hard && st.misses === 0 && st.zone > 0 && st.reach >= st.zone, name + ': a film, and a seam that is soft');
    const cube = p.show(), law = lawAt(s, fluid, st), t = p.clock();
    assert.equal(cube, p.ball.dyeTmpCube, name + ': the picture is on the scratch cube of the ink\'s step');
    let worst = 0, back = 0, both = 0;
    for (const { at, x } of p.places(16, 64, rnd)) {
      const want = law(x, t);
      if (want.a > 0.5) back++;
      if (want.v > 0.02) both++;
      worst = Math.max(worst, apart(cube.now.face(...at), turnOverOf(fluid.ink(x, t), want.film, want.a, want.v)));
    }
    assert.ok(255 * worst < 1.5, `${name}: ${(255 * worst).toFixed(1)} of 255 off at the worst place`);
    assert.ok(back > 1 && both > 1, `${name}: ${back} of the places run backwards, ${both} show both exposures`);
  }
  tcClear();
});

test('the flow of the copies that run backwards is their partner\'s, turned and against itself, at the pace of the chart the film was taken in', () => {
  const rnd = rng(8);
  for (const [sig, text] of ROUND) {
    const s = lay(sig, text), name = nameOf(sig, text, s), fluid = fluidOf(s.d.group, [1, 1, 1]), p = filmOnPaper(s, fluid, { sim: 96 });
    for (let k = 0; k < WHOLE; k++) p.step('stereo');
    // (the chart is another now: the ink goes on along the film as far in a second as it went when the film was taken)
    const flow = p.step('lambert'), law = lawAt(s, fluid, p.film.stats()), t = p.clock(), pace = sphereChartPace('stereo') / sphereChartPace('lambert');
    assert.ok(flow, name + ': the film writes a flow');
    let worst = 0, most = 0, back = 0;
    for (const { at, x } of p.places(40, 96, rnd)) {
      const want = law(x, t), w = smoothstep(0.5, 0.9, want.a), own = fluid.flow(x, t), both = own.map((v, i) => v + (pace * want.flow[i] - v) * w);
      if (w === 1) back++;
      most = Math.max(most, Math.hypot(...both));
      worst = Math.max(worst, apart(flow.face(...at).slice(0, 3), both));
    }
    assert.ok(back > 3 && worst < 0.01 * most, `${name}: off by ${worst.toFixed(4)} where the flow goes up to ${most.toFixed(3)} (${back} places run backwards)`);
  }
  tcClear();
});

test('between two pictures the ink is carried along the ball at the pace it had, through a change of the chart', () => {
  // (a fluid that turns as a whole, once in a period, on surfaces whose symmetries all cost something: the page is the whole ball. Its spots are
  //  as wide as the way they go from one picture to the next. The flow of the cube goes slower than the ink where the chart's pace is over 1)
  const axis = norm3([0.4, 0.75, -0.5]), rate = (2 * Math.PI) / PERIOD, rnd = rng(21), spots = Array.from({ length: 14 }, () => norm3([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]));
  const turned = (x, by) => { const c = Math.cos(by), n = Math.sin(by), k = dot3(axis, x) * (1 - c), w = cross3(axis, x); return x.map((v, i) => c * v + n * w[i] + k * axis[i]); };
  for (const [sig, text] of [['22', 't2.r0'], ['*', 't2.r0'], ['x', 't2.r0']]) {
    const s = lay(sig, text), chartAt = (t) => (t % PERIOD < 3.1 ? 'stereo' : 'globe');
    const fluid = {
      ink(x, t) { const y = turned(x, -rate * t), a = Math.min(1, 0.05 + 0.9 * spots.reduce((n, q) => n + Math.exp(60 * (dot3(y, q) - 1)), 0)); return [0.3 * a, a, 0.6 * a, a]; },
      flow: (x, t) => scale3(cross3(axis, x), rate / sphereChartPace(chartAt(t))),
    };
    const p = filmOnPaper(s, fluid);
    for (let k = 0; k < WHOLE; k++) p.step(chartAt(p.clock() + 1 / 60));
    let worst = 0, lit = 0;
    for (let k = 0; k < 6; k++) {
      for (let i = 0; i < 25; i++) p.step(chartAt(p.clock() + 1 / 60));
      const cube = p.show(), law = lawAt(s, fluid, p.film.stats()), t = p.clock();
      for (const { at, x } of p.places(16, 64, rnd)) {
        const want = law(x, t);
        if (want.a > 0.9 && want.film[3] > 0.3) lit++;
        worst = Math.max(worst, apart(cube.now.face(...at), turnOverOf(fluid.ink(x, t), want.film, want.a, want.v)));
      }
    }
    assert.ok(lit > 3 && 255 * worst < 4, `${sig} ${text}: ${(255 * worst).toFixed(1)} of 255 off at the worst place and time (${lit} on a spot of the film)`);
  }
  tcClear();
});

test('nozzles of another size are another page, and the film begins again on it', () => {
  const s = lay('432', 'c2.1.0_t2.r0.0'), fluid = fluidOf(s.d.group, tcInk(2, 0).b), p = filmOnPaper(s, fluid), rnd = rng(9);
  for (let k = 0; k < WHOLE; k++) p.step();
  const half = p.ball.film.page.half.slice();
  p.film.setNozzle(2.5 * jetRadius(s.d.tc.base));
  p.step();
  assert.deepEqual([p.film.stats().kept, p.film.stats().ready], [1, false]);
  assert.ok(p.ball.film.page.half.every((x, i) => x > half[i]), 'the page is larger');
  for (let k = 0; k < WHOLE; k++) p.step();
  const cube = p.show(), law = lawAt(s, fluid, p.film.stats()), t = p.clock();
  for (const { at, x } of p.places(12, 64, rnd)) { const want = law(x, t); assert.ok(255 * apart(cube.now.face(...at), turnOverOf(fluid.ink(x, t), want.film, want.a, want.v)) < 1.5); }
  tcClear();
});

test('a card that writes one face at a time, three or six, is given the same numbers', () => {
  const s = lay('432', 'c2.1.0_t2.r0.0'), fluid = fluidOf(s.d.group, tcInk(2, 0).b), look = (faces) => {
    const p = filmOnPaper(s, fluid, { faces }), rnd = rng(5);
    let flow = null;
    for (let k = 0; k < WHOLE; k++) flow = p.step();
    return [...p.places(6, 32, rnd).map(({ at }) => flow.face(...at)), ...p.places(6, 64, rnd).map(({ at }) => p.show().now.face(...at))];
  };
  const six = look([6, 3]);
  for (const faces of [[1, 1], [3, 3], [6, 6]]) assert.deepEqual(look(faces), six, `${faces[0]} faces of the flow and ${faces[1]} of the ink to a pass`);
  tcClear();
});

test('the mark of a flat or a hyperbolic piece says of every place whose side it is on and how much it shows of the other\'s; past a rosette\'s rim it says nothing', () => {
  // (on 6• and 8• the turn takes the corners of the fluid's square out of it: the wrap brought them back among the ink, and the film stood in them)
  const rnd = rng(31), bytes = (v) => Math.round(255 * v) / 255;
  for (const [sig, text] of [['*442', 't4.r1.0.r2'], ['o', 't2.r0.r1'], ['xx', 't2.r0.r1'], ['*∞∞', 't2.r0'], ['22∞', 't2.r0.0'], ['*4.', 't2.r0.r0'], ['6.', 't2.r0'], ['8.', 't2.r0'], ['*642', 't4.r1.0.r2'], ['fff', 't2.r0']]) {
    const { d, turn } = lay(sig, text), name = `${sig} ${text}`, { gl, pictures, createFbo, blit, program } = paperCard(), N = 128;
    const some = (n, internal = 'RGBA16F') => createFbo(n, n, internal), pair = (n) => ({ read: some(n), write: some(n), swap() {} }), box = { cx: 0, cy: 0, hx: 0.9, hy: 0.9 };
    if (d.domCenter) [box.cx, box.cy] = d.domCenter;
    if (d.domHalf) [box.hx, box.hy] = d.domHalf;
    const ctx = { SIM_RES: 64, DYE_RES: N, dev: { isTouch: false }, inradiusCosh: 1.2, velFmt: { internal: 'RG16F' }, dyeFmt: { internal: 'RGBA16F' }, lutFmt: { internal: 'RGBA32F' }, displayUvFmt: { internal: 'RG32F' }, domainBox: () => box, foldSimFbo: some(64), velFbo: pair(64), dyeFbo: pair(N), blit: (target, ...size) => { if (target.internal === 'RG8') blit(target, ...size); } };
    const film = createTurnGL({ gl, program, createFbo });
    film.setNozzle(jetRadius(d.tc.base));
    for (let k = 1; k < 30; k++) { film.setClock(k / 60); film.ink(ctx, turn, d); }                        // (it is baked once the film has run a while)
    const { zone, reach } = film.stats(), seams = turnSeams(turn, Math.max(zone, reach)), mark = pictures.find(({ internal }) => internal === 'RG8').now;
    let past = 0, both = 0;
    for (let n = 0; n < 160; n++) {
      const cell = [Math.floor(N * rnd()), Math.floor(N * rnd())], [u, v] = cell.map((c) => (c + 0.5) / N), got = mark.fetch(cell);
      if (d.rosette && Math.hypot(u - 0.5, v - 0.5) >= 0.5 * d.rosette.rim) { past++; assert.deepEqual(got.slice(0, 2), [0, 0], name + ': past the rim'); continue; }
      let x = [u * d.e1?.[0] + (v - (d.frieze ? 0.5 : 0)) * d.e2?.[0], u * d.e1?.[1] + (v - (d.frieze ? 0.5 : 0)) * d.e2?.[1], 1];
      if (d.kind === 'H') { const a = box.cx + (2 * u - 1) * box.hx, b = box.cy + (2 * v - 1) * box.hy, r2 = a * a + b * b; if (r2 > 0.9) continue; x = [2 * a / (1 - r2), 2 * b / (1 - r2), (1 + r2) / (1 - r2)]; }
      const { q, side } = foldHome(turn, x), dist = turnSeamDist(seams, q), want = [turnShare(dist, zone, side), turnVis(dist, reach)].map(bytes);
      if (want[1] > 0.05) both++;
      assert.ok(apart(got.slice(0, 2), want) < 1.01 / 255, `${name}: ${got.slice(0, 2)} at ${[u, v]}, and ${want} is asked`);
    }
    assert.ok(both > 20 && !!past === !!d.rosette, `${name}: ${both} places show both, ${past} are past the rim`);
  }
  tcClear();
});

// ---------------------------------------------------------------------------------------------------------------
// the page's whole engine, on a card that draws nothing and keeps account

const TAGS = new Map([
  ...Object.entries(TURN_PROGRAMS).map(([name, [, fs]]) => [fs, 'film ' + name]), [SPHERE_ZOOM_TURN_SHOW_FS, 'film window'],
  [DISPLAY_FS, 'the ball'], [TENT_PASS1_FS, 'the ball'], [SPHERE_ZOOM_COMPOSITE_FS, 'the window'],
]);
const TEXEL = { RGBA32F: 16, RGBA16F: 8, RG32F: 8, RG16F: 4, R16F: 2, RGBA8: 4, SRGB8_ALPHA8: 4, RG8: 2 };
const LAPTOP = { W: 1705, H: 1082, dpr: 2, name: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5, Unspecified Version)' };
const TABLET = { W: 1376, H: 894, dpr: 2, coarse: true, name: 'Apple GPU' }, PHONE = { W: 448, H: 875, dpr: 2.25, coarse: true, name: 'ANGLE (ARM, Mali-G715, OpenGL ES 3.2)' };

/**
 * The account of a card. most: the pictures a pass may write. floats: it draws into half floats. room: the bytes it has, past which it
 * gives no picture. refuses: a program that it will not link. take(): the draws since the last time, each { tag, faces (how many pictures
 * it writes), size, reads (what drew last into each picture that it reads, by the sampler), into }.
 */
function createCard({ name, most = 8, floats = true, room = Infinity, refuses = '' }) {
  const sizes = new Map(), bound = [], told = new Map(), drewLast = new Map(), draws = [], card = { room };
  let unit = 0, onto = null, prog = null, view = [0, 0];
  const { gl } = createMockGl({
    tagOf: (src) => TAGS.get(src) || 'other', ext: null,
    own(g) {
      const kinds = { ...g, SRGB8_ALPHA8: 0x8c43, RG8: 0x822b, TEXTURE_2D_ARRAY: 0x8c1a }, texel = new Map(Object.entries(TEXEL).map(([kind, n]) => [kinds[kind], n])), isFloat = new Set([g.RGBA16F, g.R16F, g.RG16F]);
      const { attachShader, getProgramParameter } = g, targetOf = (target) => (target >= g.TEXTURE_CUBE_MAP_POSITIVE_X && target < g.TEXTURE_CUBE_MAP_POSITIVE_X + 6 ? g.TEXTURE_CUBE_MAP : target);
      const samples = { [g.SAMPLER_2D]: g.TEXTURE_2D, [g.SAMPLER_CUBE]: g.TEXTURE_CUBE_MAP, [g.SAMPLER_2D_ARRAY]: kinds.TEXTURE_2D_ARRAY };
      const put = (target, at, internal, w, h, layers = 1) => {
        const tex = (bound[unit] || {})[targetOf(target)], own = sizes.get(tex) || { parts: {} };
        own.parts[at] = texel.get(internal) * w * h * layers; own.internal = internal; own.size = `${w} by ${h}`;
        sizes.set(tex, own);
        if (card.bytes() > card.room) { sizes.delete(tex); throw new Error('no room'); }
      };
      return {
        SRGB8_ALPHA8: 0x8c43, RG8: 0x822b, TEXTURE_2D_ARRAY: 0x8c1a, MAX_DRAW_BUFFERS: 0x8824, MAX_COLOR_ATTACHMENTS: 0x8cdf, FRAMEBUFFER_UNSUPPORTED: 0x8cdd,
        MAX_TEXTURE_SIZE: 0x0d33, RENDERER: 0x1f01, FRAMEBUFFER_BINDING: 0x8ca6, VERTEX_ARRAY_BINDING: 0x85b5, MAX: 0x8008, FUNC_ADD: 0x8006,
        getExtension: () => null, isContextLost: () => false, generateMipmap() {}, blendEquation() {}, flush() {}, finish() {},
        getParameter: (what) => ({ 0x8824: most, 0x8cdf: most, 0x0d33: 16384, 0x1f01: name })[what] ?? null,
        attachShader(p, sh) { attachShader(p, sh); if (sh.type === g.FRAGMENT_SHADER) p.samplers = uniformDeclsOf(sh.src).filter(({ type }) => samples[type]); },
        getProgramParameter: (p, what) => (what === g.LINK_STATUS && refuses && p.tag === refuses ? false : getProgramParameter(p, what)),
        useProgram(p) { prog = p; }, uniform1i(l, v) { if (l) { if (!told.has(l.p)) told.set(l.p, {}); told.get(l.p)[l.name] = v; } },
        activeTexture(u) { unit = u - g.TEXTURE0; }, bindTexture(target, tex) { (bound[unit] ||= {})[target] = tex; },
        texImage2D(target, _level, internal, w, h) { put(target, target, internal, w, h); }, texImage3D(target, _level, internal, w, h, layers) { put(target, target, internal, w, h, layers); },
        deleteTexture(tex) { sizes.delete(tex); },
        createFramebuffer: () => ({ at: [], n: 1 }), bindFramebuffer(_t, f) { onto = f; }, drawBuffers(list) { onto.n = list.length; },
        framebufferTexture2D(_t, at, _target, tex) { onto.at[at - g.COLOR_ATTACHMENT0] = tex; }, framebufferTextureLayer(_t, at, tex) { onto.at[at - g.COLOR_ATTACHMENT0] = tex; },
        checkFramebufferStatus: () => (!floats && onto?.at[0] && isFloat.has(sizes.get(onto.at[0]).internal) ? 0x8cdd : g.FRAMEBUFFER_COMPLETE),
        viewport(_x, _y, w, h) { view = `${w} by ${h}`; },
        drawArrays() {
          const own = onto ? onto.at.slice(0, onto.n) : [], { tag, samplers } = prog, at = told.get(prog) || {};
          const reads = Object.fromEntries(samplers.map(({ name, type }) => [name, drewLast.get((bound[at[name] || 0] || {})[samples[type]])]));
          draws.push({ tag, faces: own.length, size: own.length ? sizes.get(own[0]).size : 'canvas', view, reads });
          for (const tex of own) drewLast.set(tex, tag);
        },
      };
    },
  });
  return Object.assign(card, { gl, take: () => draws.splice(0), bytes: () => [...sizes.values()].reduce((sum, { parts }) => sum + Object.values(parts).reduce((a, b) => a + b, 0), 0) });
}

/** The engine on such a card, with the Jets, driven as the page's loop drives it (fluid-loop.js, fluid-feed.js, fluid-turn-solve.js). */
function engineOn(device, asked = {}) {
  resetFlags();
  const was = { window: globalThis.window, screen: globalThis.screen };
  globalThis.window = { innerWidth: device.W, innerHeight: device.H, devicePixelRatio: device.dpr, matchMedia: (q) => ({ matches: /coarse/.test(q) && !!device.coarse }), addEventListener() {}, removeEventListener() {} };
  globalThis.screen = { width: device.W, height: device.H };
  const card = createCard({ name: device.name, ...asked }), canvas = mountCanvas(card.gl), f = createFluidGL(canvas.overlayCanvas, {});
  f.setVisible(true);
  f.setTuning({ ...JET_ENGINE, multiscale: false });
  const on = { chart: 'globe', zoom: 1, tier: 0, s: null, set: null, back: [], clock: 0, gain: 0 };
  const e = {
    f, card, on, canvas,
    /** Another piece, as the loop puts one on: an address, a letter, a press on a chip. */
    lay(sig, text) {
      const m = makeModel(sig);
      tcClear();
      if (text) tcSet({ ...tcParse(text), sig: tcSigOf(m) });
      const d = buildFluidDomain(m);
      Object.assign(on, { m, d, set: buildJets(m, d), turn: turnFor(d), back: null, gain: 0 });
      on.back = on.set.jets.map((j) => !!d.tc?.vals[j.tcv].r);
      f.setDomain(d, { preserve: false, burst: false, chart: on.chart });
      return e;
    },
    step(dt = 1 / 60) {
      const { set, turn, back } = on, mute = on.gain > 0;
      on.clock += dt;
      jetPackets(set, on.clock, dt, undefined, mute).forEach((packet, i) => { if (!(mute && back[i])) f.queueSplat(packet); });
      f.setHoldClock(on.clock);
      on.gain = turn && f.turnStats().ready ? Math.min(1, on.gain + dt / 0.6) : 0;
      f.setTurn({ on: !!turn, clock: on.clock, gain: on.gain, flip: 0, nozzle: set.radius });
      f.step(dt, { tier: on.tier });
    },
    frame: () => f.render({ W: device.W, H: device.H, dpr: device.dpr, chart: on.chart, zoom: on.zoom, picToDom: picToDomMatrix(on.m, on.d), dark: true, jets: true, tier: on.tier }),
    /** Steps and frames until the film is whole and shown in full. */
    solve() { for (let k = 0; k < WHOLE; k++) { e.step(); if (k % 5 === 4) e.frame(); clean(card.take(), 'as it is solved'); } return f.turnStats(); },
    /** A step and its frame: what the card drew in each. */
    go() { e.step(); const step = card.take(); e.frame(); return { step, frame: card.take() }; },
    restore() { canvas.restore(); Object.assign(globalThis, was); tcClear(); resetFlags(); },
  };
  return e;
}
const of = (draws, tag) => draws.filter((x) => x.tag.startsWith('film ' + tag)), names = (draws) => draws.map(({ tag }) => tag).filter((tag) => tag.startsWith('film '));
/** Nothing of the film but its flow is read by what steps the fluid, and every pass goes through a viewport of its own picture's size. */
function clean(draws, name) {
  // (a pass that does not fold leaves the units of the two tables as they were)
  const kept = /^film (?!ballFlow)/, reader = /^(film|the ball|the window)/, tables = /^u(Grp|Group|Fold)/;
  for (const { tag, reads, size, view } of draws) {
    if (size !== 'canvas') assert.equal(view, size, `${name}: ${tag} is drawn through the viewport of another picture`);
    if (!reader.test(tag)) for (const [sampler, writer] of Object.entries(reads)) assert.ok(tables.test(sampler) || !kept.test(writer || ''), `${name}: ${tag} reads what ${writer} wrote (${sampler})`);
  }
}

test('the film of a ball is within its memory on every device, and the card holds what is said, also after three assignments in a row', () => {
  const MB = 1e6;
  for (const [device, most, own] of [[LAPTOP, 134.3, 112], [TABLET, 57.8, 50], [PHONE, 53, 15]]) {
    const e = engineOn(device);
    try {
      for (const [sig, text] of [['*22', 't2.0.r0'], ['*', 't2.r0'], ['*532', 't2.r0.r0.r0'], ['432', 'c2.1.0_t2.r0.0']]) {
        e.lay(sig, text);
        const st = e.solve(), name = `${sig} ${text} at ${device.W} by ${device.H}`;
        assert.ok(st.ready && st.shown > 0 && st.problem === '' && !st.stuck && st.kept === st.slots, name + ': the film is whole');
        assert.ok(st.bytes <= (sig === '432' ? own : most) * MB, `${name}: ${(st.bytes / MB).toFixed(1)} MB`);
        const held = e.card.bytes();
        // (offsets alone, another print, or Clear: the loop asks for no film any more)
        e.f.setTurn({ on: false, gain: 0 });
        assert.equal(e.f.turnStats().bytes, 0, name + ': all of it is given back');
        assert.equal(held - e.card.bytes(), st.bytes, name + ': and that was all that the card held of it');
      }
      // three in a row, with no moment without a film between them
      for (const [sig, text] of [['*', 't2.r0'], ['*532', 't2.r0.r0.r0'], ['432', 'c2.1.0_t2.r0.0']]) { e.lay(sig, text); e.solve(); }
      const { bytes } = e.f.turnStats(), held = e.card.bytes();
      e.f.setTurn({ on: false, gain: 0 });
      assert.equal(held - e.card.bytes(), bytes, 'of the first two nothing is left');
    } finally { e.restore(); }
  }
});

test('a film goes with its reversal: offsets alone, no assignment and a flat surface hold nothing of it, and it comes again', () => {
  const e = engineOn(PHONE);
  try {
    for (const [sig, text] of [['432', 't3.0.1'], ['432', ''], ['*442', '']]) {
      assert.ok(e.lay('432', 'c2.1.0_t2.r0.0').solve().ready);
      e.lay(sig, text);
      const { step, frame } = e.go();
      assert.deepEqual([names([...step, ...frame]), e.f.turnStats().bytes], [[], 0], `${sig} ${text}`);
    }
  } finally { e.restore(); }
});

test('a step gives the film its flow before the pressure and keeps two pictures at its end; a frame makes the layer and the shown cube; nothing of either is read by the fluid', () => {
  for (const [device, chart, zoom] of [[LAPTOP, 'globe', 1], [LAPTOP, 'stereo', 1], [LAPTOP, 'globe', 4], [TABLET, 'peirce', 1], [PHONE, 'globe', 1]]) {
    const e = engineOn(device), name = `${chart} at zoom ${zoom}, ${device.W} by ${device.H}`;
    try {
      Object.assign(e.on, { chart, zoom });
      assert.ok(e.lay('432', 'c2.1.0_t2.r0.0').solve().ready, name);
      let steps = 0;
      for (let k = 0; k < 120; k++) {
        const { step, frame } = e.go();
        clean([...step, ...frame], name);
        if (names(step).length) { steps++; assert.deepEqual(names(step), ['film ballFlow6', 'film pageShot', 'film pageShot'], name); }
        assert.deepEqual(names(frame).slice(0, 3), ['film layer', 'film ballShow3', 'film ballShow3'], name);
        assert.deepEqual(frame.filter(({ tag }) => tag === 'the ball').map(({ reads }) => reads.uDyeCube), ['film ballShow3'], name + ': the ball shows it');
      }
      assert.ok(steps >= 60, `${name}: ${steps} of 120 steps`);
      assert.equal(e.f.turnStats().misses, 0, name + ': no frame finds the ring without its moment');
    } finally { e.restore(); }
  }
});

test('the layer goes by the clock, also where the ball\'s steps are held back', () => {
  // (a phone at the first level takes every second step. A layer made once a step would show the film at 30 pictures a second beside a fluid at 60)
  const e = engineOn(PHONE);
  try {
    e.on.tier = 1;
    assert.ok(e.lay('432', 'c2.1.0_t2.r0.0').solve().ready);
    let steps = 0, layers = 0;
    for (let k = 0; k < 60; k++) { const { step, frame } = e.go(); clean([...step, ...frame], 'a phone at level 1'); steps += of(step, 'ballFlow').length ? 1 : 0; layers += of(frame, 'layer').length; }
    assert.deepEqual([steps, layers], [30, 60]);
  } finally { e.restore(); }
});

test('steps as long as a twelfth of a second all find the film\'s flow, and their frames its ink', () => {
  // (the flow is asked for at the end of a step, when the newest picture is a step old: past the film's turning points it was not found)
  const e = engineOn(PHONE);
  try {
    assert.ok(e.lay('432', 'c2.1.0_t2.r0.0').solve().ready);
    for (let k = 0; k < 220; k++) { e.step(0.0813); e.frame(); assert.equal(of(e.card.take(), 'ballFlow').length, 1); }
    assert.equal(e.f.turnStats().misses, 0);
  } finally { e.restore(); }
});

test('a stopped print under a hand asks nothing more of the film; an ink of another side, a clear and a change of the chart make the shown cube anew, in that same frame', () => {
  const e = engineOn(LAPTOP), faces = () => `${e.f.stats().sphereDyeFaceRes} by ${e.f.stats().sphereDyeFaceRes}`, frame = () => { e.frame(); return e.card.take(); };
  try {
    assert.ok(e.lay('432', 'c2.1.0_t2.r0.0').solve().ready);
    e.go();
    for (let k = 0; k < 3; k++) assert.deepEqual(names(frame()), [], 'stopped');
    const kept = e.f.turnStats().shots, sides = new Set([faces()]);
    for (const [what, change] of [['a lower level', { tier: 2 }], ['the full level', { tier: 0 }], ['Peirce\'s chart', { chart: 'peirce' }], ['the globe', { chart: 'globe' }]]) {
      Object.assign(e.on, change);
      const now = frame(), show = of(now, 'ballShow');
      assert.deepEqual([show.length, show[0].size, now.find(({ tag }) => tag === 'the ball').reads.uDyeCube], [2, faces(), 'film ballShow3'], what);
      clean(now, what);
      sides.add(faces());
      assert.deepEqual(names(frame()), [], what + ', and the frame after');
    }
    assert.ok(sides.size === 2, 'the ink had two sides');
    e.f.setDomain(e.on.d, { preserve: true, burst: false, chart: 'globe' });
    assert.deepEqual(names(frame()), ['film ballShow3', 'film ballShow3'], 'the same piece put on again, with its ink');
    e.f.clear();
    assert.deepEqual(names(frame()), ['film ballShow3', 'film ballShow3'], 'cleared');
    e.on.chart = 'peirce';
    for (let k = 0; k < 30; k++) { const { step, frame: drawn } = e.go(); clean([...step, ...drawn], 'Peirce'); assert.equal(of(drawn, 'ballShow')[0].size, faces()); }
    const st = e.f.turnStats();
    assert.deepEqual([st.ready, st.misses, st.inkRes, st.shots], [true, 0, 768, kept + 30], 'it is the same film, as fine as it began');
  } finally { e.restore(); }
});

test('a film that begins at a chart or a level with a coarser ink is as fine as any', () => {
  const e = engineOn(LAPTOP);
  try {
    const sides = [['globe', 0], ['peirce', 0], ['globe', 2]].map(([chart, tier]) => { Object.assign(e.on, { chart, tier }); return e.lay('432', 'c2.1.0_t2.r0.0').solve().inkRes; });
    assert.deepEqual(sides, [768, 768, 768]);
  } finally { e.restore(); }
});

test('a card that writes one face at a time, or three, draws each face as often as one that writes six', () => {
  const count = (most) => {
    const e = engineOn(LAPTOP, { most }), sum = {};
    try {
      assert.ok(e.lay('432', 'c2.1.0_t2.r0.0').solve().ready, `${most} to a pass`);
      const { step, frame } = e.go();
      for (const { tag, faces } of [...step, ...frame]) if (tag.startsWith('film ')) { const part = tag.replace(/\d$/, ''); sum[part] = (sum[part] || 0) + faces; }
      return sum;
    } finally { e.restore(); }
  };
  const six = { 'film ballFlow': 6, 'film pageShot': 2, 'film layer': 1, 'film ballShow': 6 };
  for (const most of [8, 4, 1]) assert.deepEqual(count(most), six, `${most} to a pass`);
});

test('a card that cannot fold, has no room or will not have a program is told of once, holds nothing of the film, and the ball goes on', () => {
  const NO = 'This device has no room to run the fluid backwards.', say = (e) => { const { stuck, problem, ready, bytes } = e.f.turnStats(); return { stuck, problem, ready, bytes }; };
  const stands = { stuck: true, problem: NO, ready: false, bytes: 0 };
  for (const [what, asked] of [['bytes alone', { floats: false }], ['a program refused', { refuses: 'film ballFlow6' }], ['the mark refused', { refuses: 'film mask' }]]) {
    const e = engineOn(PHONE, asked);
    try {
      e.lay('432', 'c2.1.0_t2.r0.0');
      for (let k = 0; k < 40; k++) e.go();
      assert.deepEqual(say(e), stands, what);
      const { step, frame } = e.go();
      assert.deepEqual(names([...step, ...frame]), [], what);
      assert.ok(step.length > 5 && frame.length > 0, what + ': the ball is stepped and shown');
    } finally { e.restore(); }
  }
  const e = engineOn(PHONE);
  try {
    e.lay('432', 'c2.1.0_t2.r0.0');
    for (let k = 0; k < 60; k++) e.go();
    e.card.room = e.card.bytes() + 1e6;
    for (let k = 0; k < 200; k++) e.go();
    assert.deepEqual(say(e), stands, 'no room');
    // (with room again, another assignment is tried anew)
    e.card.room = Infinity;
    assert.ok(e.lay('432', 't2.r0.0').solve().ready, 'another assignment');
  } finally { e.restore(); }
});

test('a program that the card refuses the ball is no loss to a wallpaper that comes straight after it: its own are waited for', () => {
  // (an address, or a letter with an assignment kept for it, goes from the one to the other with no moment without a reversal between them)
  const { gl, createFbo, program } = paperCard(), pair = { read: createFbo(64, 64, 'RGBA16F') }, asked = new Set();
  let made = false;
  const film = createTurnGL({ gl, createFbo, program(name) { asked.add(name); if (name === 'ballFlow6') throw new Error('refused'); return made ? program(name) : null; } });
  const ball = { canFold: true, programs: () => turnOnBall(6, 3) }, ctx = { dev: {}, sphereGL: { film: ball }, SIM_RES: 64, DYE_RES: 64, velFmt: { internal: 'RG16F' }, velFbo: pair, dyeFbo: pair, setVp() {}, blit() {} };
  let clock = 0;
  const step = ({ d, turn }) => { film.setClock(clock += 1 / 60); film.ink(ctx, turn, d); const { stuck, problem, kept } = film.stats(); return { stuck, problem: problem !== '', kept }; };
  const round = lay('432', 'c2.1.0_t2.r0.0'), flat = lay('*442', 't4.r1.0.r2');
  assert.deepEqual(step(round), { stuck: true, problem: true, kept: 0 });
  for (let k = 0; k < 3; k++) assert.deepEqual(step(flat), { stuck: false, problem: false, kept: 0 }, 'the card is still making them');
  made = true;
  assert.deepEqual(step(flat), { stuck: false, problem: false, kept: 1 }, 'and the film begins');
  assert.deepEqual(step(round), { stuck: true, problem: true, kept: 0 }, 'the ball has none still');
  assert.ok(Object.values(TURN_FLAT).every((name) => asked.has(name)));
  tcClear();
});

test('a context that is lost takes the film with it, and on the new one it fills again', () => {
  const e = engineOn(PHONE);
  try {
    assert.ok(e.lay('432', 'c2.1.0_t2.r0.0').solve().ready);
    e.canvas.listeners.get('webglcontextlost')({ preventDefault() {} });
    e.canvas.listeners.get('webglcontextrestored')();
    assert.deepEqual([e.f.turnStats().bytes, e.f.turnStats().ready], [0, false]);
    const st = e.solve();
    assert.ok(st.ready && st.problem === '' && st.kept === st.slots);
    const { frame } = e.go();
    assert.equal(frame.find(({ tag }) => tag === 'the ball').reads.uDyeCube, 'film ballShow3');
  } finally { e.restore(); }
});
