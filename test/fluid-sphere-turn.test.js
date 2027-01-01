// Time that runs backwards on the ball ("Time + Color" with a time reversal, the Jets; src/fluid-turn-gl.js, src/fluid-sphere-turn.js). His note of
// Tue 22 Dec 2026, 20:23, on 432's Jets under an assignment that turns time round: "so it failed to solve it". And his ask of Fri 25 Dec 2026, that the
// fluid be one for both directions of time, as Orbiflow Mini's is. And since Mon 28 Dec 2026 ("mini version looks a lot sharper") both inks on show are the film's.
//
// Two cards stand in here. On the first the passes' own shaders are run, text and all (_glsl.js), on a fluid that is given by a formula and
// has the symmetry the ball's fluid has: the wind that is set at a place, and what is shown there, are set beside what the law asks; and the same
// on flat pieces. The second draws nothing and keeps account, of every texture with
// its bytes and of every pass with what it reads and writes: on it the page's whole engine is led through a solve and through what may
// come after it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { glsl } from './_glsl.js';
import { createMockGl, mountCanvas, uniformDeclsOf, wholeText } from './_gl-mock.js';
import { makeModel } from '../src/model.js';
import { buildFluidDomain, picToDomMatrix, tcSigOf } from '../src/fluid-domain.js';
import { tcSet, tcClear, tcInfo, tcParse } from '../src/tc-store.js';
import { turnFor, turnHues, inkStrength, turnMeet, turnSolveSteps, turnInkSteps, turnTimes, TURN_SHOTS } from '../src/tc-turn.js';
import { inkMouths, inkAt, inkRate } from '../src/jet-packets.js';
import { buildJets, jetPackets, jetRadius, JET_ENGINE, tcInk, tcRecolour } from '../src/jets.js';
import { apply3, cross3, dot3, norm3, scale3, add3, sub3, transpose3 } from '../src/gl-math.js';
import { createTurnGL } from '../src/fluid-turn-gl.js';
import { createSphereTurn } from '../src/fluid-sphere-turn.js';
import { TURN_PROGRAMS, TURN_ON, turnOnBall } from '../src/fluid-turn-shaders.js';
import { FAR_PROGRAMS } from '../src/fluid-far-shaders.js';
import { CURL_FS } from '../src/fluid-shaders-sim.js';
import { JET_KICK } from '../src/jet-style.js';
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

/** Half a step of the fluid. */
const EARLIER = 1 / 120;
/** A small generator of the same numbers every run. */
function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

// ---------------------------------------------------------------------------------------------------------------
// the shaders of the wind and of the picture, run on a fluid that is given by a formula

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

const translated = new Map();
/**
 * A program by its name, its text translated when it is first drawn with. (The film's own ink has a test of its own, for it goes with the wind, as these inks do not: here each of its
 * pictures is the fluid's as it is drawn, `inkNow()`: of a place of the picture, 0 to 1 each way.)
 */
function programOf(name, inkNow) {
  if (/^grow/.test(name)) { const ink = inkNow(); return Object.assign(({ uSides }, at) => ({ o: ink(at.map((x, i) => x / uSides[i])) }), { uniforms: [] }); }
  if (!translated.has(name)) translated.set(name, glsl(TURN_PROGRAMS[name][1]));
  return translated.get(name);
}
const clampTo = (n) => (i) => Math.max(0, Math.min(n - 1, i)), goesRound = (n) => (i) => ((i % n) + n) % n;
/** What stands on a picture of w by h cells: `texel(i, j)`, worked out when it is first read; `wraps`: whether it begins again past its sides, along it and across; `bytes`: it holds 256 steps between 0 and 1. */
function content(w, h, texel, { wraps = [false, false], bytes = false } = {}) {
  const kept = new Map(), [ci, cj] = [w, h].map((n, k) => (wraps[k] ? goesRound : clampTo)(n));
  function cell(i, j) {
    const x = ci(i), y = cj(j), at = y * w + x;
    if (!kept.has(at)) { const c = texel(x, y); kept.set(at, bytes ? c.map((v) => Math.round(255 * Math.max(0, Math.min(1, v))) / 255) : c); }
    return kept.get(at);
  }
  return {
    size: [w, h],
    fetch: ([i, j]) => cell(i, j),
    at([u, v]) {
      const x = u * w - 0.5, y = v * h - 0.5, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
      const c = [cell(i, j), cell(i + 1, j), cell(i, j + 1), cell(i + 1, j + 1)], k = [(1 - a) * (1 - b), a * (1 - b), (1 - a) * b, a * b];
      return [0, 1, 2, 3].map((n) => k[0] * c[0][n] + k[1] * c[1][n] + k[2] * c[2][n] + k[3] * c[3][n]);
    },
  };
}

/** A card that works a texel out when it is asked for it, by the text of the program that drew it. told(): what the program in use would write now. `inkNow`: as programOf has it. */
function paperCard(inkNow) {
  const units = [], made = [];
  let prog = '', set = {}, unit = 0, onto = null, last = null;
  const gl = new Proxy({}, {
    get(_, k) {
      if (k === 'TEXTURE0') return 0;
      // (a picture of the walk is made in two goes: the second program works out the places that the first has left, with less ink than none)
      if (k === 'drawArrays') return () => { const { run, values } = told(), was = last.now; last.now = content(last.w, last.h, (i, j) => { const ink = was.fetch([i, j]); return ink[3] < 0 ? run(values, [i + 0.5, j + 0.5]).o : ink; }, last.how); };
      if (/^[A-Z][A-Z0-9_]*$/.test(k)) return k;
      if (k === 'useProgram') return (p) => { prog = p; set = {}; };
      if (/^uniform/.test(k)) return (name, ...v) => { set[name] = k.startsWith('uniformMatrix') ? { m: Array.from(v[1]) } : ArrayBuffer.isView(v[0]) ? Array.from(v[0]) : v.length === 1 ? v[0] : v; };
      if (k === 'activeTexture') return (n) => { unit = n; };
      if (k === 'bindTexture') return (_target, tex) => { units[unit] = tex; };
      if (k === 'texImage2D' || k === 'texSubImage2D') return (...a) => { const [w, h] = k === 'texImage2D' ? [a[3], a[4]] : [a[4], a[5]], numbers = Float32Array.from(a[8] ?? []); Object.assign(units[unit], { size: [w, h], fetch: content(w, h, (i, j) => Array.from(numbers.slice(4 * (j * w + i), 4 * (j * w + i) + 4))).fetch }); };
      // (a stack of pictures: each of its layers is drawn into by a target of its own)
      if (k === 'texParameteri') return (_target, what, how) => { if (units[unit]) units[unit][what] = how; };
      if (k === 'texImage3D') return () => { const t = units[unit]; Object.assign(t, { layers: [], how: { wraps: [t.TEXTURE_WRAP_S, t.TEXTURE_WRAP_T].map((x) => x === 'REPEAT') } }); made.push(t); };
      if (k === 'bindFramebuffer') return (_target, f) => { onto = f; };
      if (k === 'framebufferTextureLayer') return (_target, _at, tex, _level, n) => { onto.layer = [tex, n]; };
      if (k === 'checkFramebufferStatus') return () => 'FRAMEBUFFER_COMPLETE';
      return () => ({});
    },
  });
  // (its uniforms, with what stands behind each sampler at this moment: a table of numbers is written anew for the next pass, and a stack's layers in their turn, before anything of this one is worked out)
  function behind(unit) {
    const t = units[unit], layers = t?.layers?.slice();
    return layers ? { at: ([u, v, n]) => layers[n].at([u, v]) } : t && { ...t };
  }
  function told() {
    const run = programOf(prog, inkNow), values = { ...set };
    for (const { type, name } of run.uniforms) if (type.startsWith('sampler')) values[name] = behind(set[name]);
    return { run, values };
  }
  function createFbo(w, h, internal, _format, _type, filter, wrap) {
    const f = { w, h, internal, tex: {}, now: null, how: { wraps: (Array.isArray(wrap) ? wrap : [wrap, wrap]).map((x) => x === 'REPEAT'), bytes: /8$/.test(internal), table: filter === 'NEAREST' }, attach(n) { units[n] = f.now; return n; } };
    made.push(f);
    return Object.assign(f, { fbo: f, units });
  }
  return {
    gl, units, told, createFbo, made,
    blit(target, w, h) {
      const { run, values } = told(), [stack, n] = target.layer || [], now = content(w, h, (i, j) => run(values, [i + 0.5, j + 0.5]).o, (stack || target).how);
      if (stack) stack.layers[n] = now; else { target.now = now; last = target; }
    },
    program: (name) => ({ prog: name, u: new Proxy({}, { get: (_, k) => k }) }),
  };
}

// (a face is flat: its middle, and the ways from there to the middles of two of its sides)
const FACES = [0, 1, 2, 3, 4, 5].map((f) => { const c = norm3(cubeDirJS(f, 0.5, 0.5)), on = (s, t) => { const d = cubeDirJS(f, s, t); return sub3(scale3(d, 1 / dot3(d, c)), c); }; return { c, u: on(1, 0.5), v: on(0.5, 1) }; });
/** What a cube of `res` texels a side has the way x looks, read between four texels of the face there. */
function readCube(face, res, x) {
  let f = 0;
  FACES.forEach(({ c }, k) => { if (dot3(c, x) > dot3(FACES[f].c, x)) f = k; });
  const { c, u, v } = FACES[f], y = sub3(scale3(x, dot3(c, c) / dot3(c, x)), c), [a, b] = [u, v].map((e) => Math.max(0, Math.min(res - 1.001, res * (0.5 + 0.5 * dot3(y, e) / dot3(e, e)) - 0.5)));
  const i = Math.floor(a), j = Math.floor(b), p = a - i, q = b - j, at = [face(f, i, j), face(f, i + 1, j), face(f, i, j + 1), face(f, i + 1, j + 1)], much = [(1 - p) * (1 - q), p * (1 - q), (1 - p) * q, p * q];
  return [0, 1, 2, 3].map((n) => at.reduce((sum, o, k) => sum + much[k] * o[n], 0));
}

/** What a frame asks of the film where the screen has no wish of its own: as many texels as the fluid's ink. */
const SEEN = { need: null, own: null, stars: null, shine: 0 };
/** The film's engine for the ball `d`, whose fluid is `fluid`, on such a card. `faces`: how many a pass of the flow and one of the ink write. */
function filmOnPaper({ d, turn }, fluid, { faces: [flowW, inkW] = [6, 3], sim = 32, ink = 64 } = {}) {
  // (the film's pictures of the ink stand at the partners' places: tc-turn.js, "The page"; and each is of half a step before the end of the step that makes it: fluid-turn-gl.js, EARLIER)
  function inkNow() {
    const t = clock - EARLIER, { B, half } = sg.page;
    return (at) => { let s = at.map((x, i) => (2 * x - 1) * half[i]); const k = Math.min(1, Math.sqrt(1.9999 / Math.max(1e-9, s[0] ** 2 + s[1] ** 2))); s = s.map((x) => k * x); const r2 = s[0] ** 2 + s[1] ** 2, q = Math.sqrt(2 - r2); return fluid.ink(apply3(turn.G, apply3(B, [s[0] * q, s[1] * q, 1 - r2])), t); };
  }
  const { gl, units, told, createFbo, blit, program } = paperCard(inkNow), K = d.group, p0 = norm3(d.p0), images = K.map((g) => apply3(g, p0));
  let clock = 0;
  const cubeOf = (res, now) => ({ res, now, attach(n) { units[n] = this.now; return n; } });
  const doubleOf = (res) => { const c = { read: cubeOf(res), write: cubeOf(res), swap() { [c.read, c.write] = [c.write, c.read]; } }; return c; };
  const ball = { chart: 'globe', simRes: sim, dyeRes: ink, inkTurn: 0, groupSize: K.length, domain: d, velCube: doubleOf(sim), pressureCube: doubleOf(sim), dyeCube: doubleOf(ink), dyeTmpCube: cubeOf(ink) };
  const dirAt = (f, i, j, res) => cubeDirJS(f, (i + 0.5) / res, (j + 0.5) / res);
  // (which copy brings a texel home, as the engine's table has it: the nearest of the piece's middles)
  const tableOf = (res) => (K.length > 1 ? { fetch: ([i, j, f]) => { const x = dirAt(f, i, j, res); let near = 0; images.forEach((q, k) => { if (dot3(q, x) > dot3(images[near], x)) near = k; }); return [near, 0, 0, 0]; } } : null);
  const sg = createSphereTurn(gl, ball, {
    formats: { mrtWidth: () => flowW, dyeMrtWidth: () => inkW, scalarFmt: {}, vecFmt: {} }, setPassState() {},
    folds: {
      bringsHome: true, simTable: () => tableOf(sim), dyeTable: () => tableOf(ink),
      bindState(u, foldUnit, groupUnit, res, bound) {
        gl.uniform1i(u.uFoldArr, foldUnit); gl.uniform1i(u.uFoldFace, foldUnit); gl.uniform1i(u.uGrpTex, groupUnit); gl.uniform1i(u.uRes, res);
        gl.uniform1i(u.uIdIdx, K.findIndex((g) => Math.abs(g[0] + g[4] + g[8] - 3) < 1e-9));
        if (bound) units[groupUnit] = { fetch: ([col, k]) => [...K[k].slice(3 * col, 3 * col + 3), 0] };
      },
    },
    targets: {
      createCubeFbo: (res) => cubeOf(res), deleteCube() {},
      blitCube(cube, _p, w, table, foldUnit) {
        if (table) units[foldUnit] = table;
        const { run, values } = told(), first = (f) => (w === 3 ? 3 * Math.floor(f / 3) : w === 1 ? f : 0);
        const face = (f, i, j) => {
          const foldFace = table && { fetch: ([a, b]) => table.fetch([a, b, f]) };
          return run({ ...values, uFace: f, uFaceBase: first(f), uFoldFace: foldFace }, [i + 0.5, j + 0.5])[w === 1 ? 'o' : `o${f - first(f)}`];
        };
        cube.now = { face, at: (x) => readCube(face, cube.res, x) };
      },
    },
  });
  ball.film = sg;
  // (a strong desk: on another the film would have no more texels than so small a cube, and what is asked here is where the ink is, not how fine)
  const ctx = { dev: { isPhone: false, isTouch: false, gpuClass: 'desktop_high' }, velFmt: { internal: 'RG16F' }, dyeFmt: { internal: 'RGBA16F' }, dyeFade: 1, sphereGL: { film: sg }, setVp() {}, blit, farRefused: () => false, farAwaited: () => false };
  const film = createTurnGL({ gl, program, createFbo });
  film.setNozzle(jetRadius(d.tc.base));
  const live = (of) => { const t = clock; return { at: (x) => [...of(norm3(x), t), 1].slice(0, 4) }; };
  return {
    film, ball, clock: () => clock,
    /** A step of the fluid, in that chart: its flow is kept, the wind is made of it, and at the end its ink is kept. Gives the wind, or null while there is none. */
    step(chart = 'globe') {
      ball.chart = chart; clock += 1 / 60;
      ball.velCube.read.now = live(fluid.flow); ball.pressureCube.read.now = live(() => [0, 0, 0]); ball.dyeCube.read.now = live(fluid.ink); ball.inkTurn++;
      film.setClock(clock); film.setGain(film.stats().ready ? 1 : 0);
      const wind = film.wind(ctx, turn, d, true, true);
      film.ink(ctx, turn, d, true);
      return wind && wind.now;
    },
    show: () => film.show(ctx, turn, d, SEEN),
    /** Some places of a cube of that side: the texel, and where it looks. */
    places(n, res, rnd) { return Array.from({ length: n }, () => { const at = [Math.floor(6 * rnd()), Math.floor(res * rnd()), Math.floor(res * rnd())]; return { at, x: norm3(cubeDirJS(at[0], (at[1] + 0.5) / res, (at[2] + 0.5) / res)) }; }); },
  };
}

/** The steps from one picture of the film's ink to the next. (A period is a whole number of them.) */
const APART = (60 * PERIOD) / TURN_SHOTS;
/** The moment of the film's picture before the time s: it is made at the film's first step, and at every so many after it, and is of half a step before the end of that. */
const pictureBefore = (s, first = 1) => (first + APART * Math.floor((60 * (s + EARLIER) - first) / APART + 1e-6)) / 60 - EARLIER;
/**
 * What the law asks of a place: what is caught there, which is what the fluid did at the partner's place at the mirrored moment, turned round; and its two inks, `blown`, what stood in the film's picture before now where the wind has it from, and
 * `film`, the ink that will be caught, which is the partner's at the mirrored moment, found in the same way. (Here no jet lays anything meanwhile.) `pace`: the chart's, by which the flow is told; `first`: the step at which the film began.
 */
function lawAt({ tc, turn }, fluid, pace = 1, first = 1) {
  const tau = turn.at * turn.part, G = turn.G, Gt = transpose3(G);
  const caught = (x, t) => scale3(apply3(Gt, fluid.flow(apply3(G, x), tau - t)), -1), wind = (x, t) => scale3(add3(fluid.flow(x, t), caught(x, t)), pace);
  function carried(y, s) {
    const from = pictureBefore(s, first), n = 12, h = (s - from) / n;
    let p = y;
    for (let i = 0; i < n; i++) { const t = s - (i + 0.5) * h; p = norm3(sub3(p, scale3(wind(norm3(sub3(p, scale3(wind(p, t), h / 2))), t), h))); }
    return fluid.ink(p, from);
  }
  return (x, t) => {
    const f = carried(apply3(G, x), tau - t), rgb = turn.p ? tcRecolour(tc.n, f.slice(0, 3), turn.p) : f.slice(0, 3);
    return { blown: carried(x, t), film: [...rgb, f[3] || 1], caught: caught(x, t) };
  };
}
const apart = (a, b) => Math.max(...a.map((x, i) => Math.abs(x - b[i])));
/** The steps in which a first film comes whole and its wind with it, and a little more; and those in which every wind that it has kept is whole too, by which its ink goes. */
const WHOLE = Math.round(60 * 1.35 * PERIOD), SETTLED = Math.round(60 * 2.35 * PERIOD);
const nameOf = (sig, text, s) => `${sig} ${text}, ${s.d.group.length} costless`;

test('the ball shows the law: at every place the stronger of two inks, the film\'s of now and its partner\'s at the mirrored moment, and at that moment the partner shows the same', () => {
  const rnd = rng(3), of = { blown: 0, caught: 0 };
  for (const [sig, text] of ROUND) {
    const s = lay(sig, text), name = nameOf(sig, text, s), fluid = fluidOf(s.d.group, s.turn.p ? tcInk(s.tc.n, 0).b : [0.2, 0.9, 0.45]), p = filmOnPaper(s, fluid, { sim: 96 });
    for (let k = 0; k < SETTLED; k++) p.step();
    const st = p.film.stats(), law = lawAt(s, fluid, sphereChartPace('globe'));
    assert.ok(st.ready && st.misses === 0 && st.wind === 1, `${name}: a film, and all of it is in the wind (${JSON.stringify(st)})`);
    const cube = p.show(), t = p.clock();
    assert.equal(cube, p.ball.dyeTmpCube, name + ': the picture is on the scratch cube of the ink\'s step');
    let worst = 0;
    for (const { at, x } of p.places(12, 64, rnd)) {
      const { blown, film } = law(x, t), want = turnMeet(blown, film);
      of[inkStrength(blown) > inkStrength(film) ? 'blown' : 'caught']++;
      worst = Math.max(worst, apart(cube.now.face(...at), want));
    }
    assert.ok(255 * worst < 2.5, `${name}: ${(255 * worst).toFixed(1)} of 255 off at the worst place`);
  }
  assert.ok(of.blown > 25 && of.caught > 25, `${of.blown} places show what was blown, ${of.caught} what will be caught`);
  tcClear();
});

test('the wind is what the jets that blow make and what the others catch: the partner\'s flow at the mirrored moment, turned and against itself, at the pace of the chart the film was taken in', () => {
  const rnd = rng(8);
  for (const [sig, text] of ROUND) {
    const s = lay(sig, text), name = nameOf(sig, text, s), fluid = fluidOf(s.d.group, [1, 1, 1]), p = filmOnPaper(s, fluid, { sim: 96 });
    let first = 0;
    for (let k = 1; k <= WHOLE; k++) if (p.step('stereo') && !first) first = k;
    assert.ok(first > 2 && first < WHOLE, `${name}: at first there is no wind but the flow itself`);
    // (the chart is another now: the ink goes on along the film as far in a second as it went when the film was taken)
    const wind = p.step('lambert'), law = lawAt(s, fluid), t = p.clock(), pace = sphereChartPace('stereo') / sphereChartPace('lambert');
    assert.ok(wind, name + ': the film is in the wind');
    let worst = 0, most = 0;
    for (const { at, x } of p.places(40, 96, rnd)) {
      const own = fluid.flow(x, t), both = add3(own, scale3(law(x, t).caught, pace));
      most = Math.max(most, Math.hypot(...both));
      worst = Math.max(worst, apart(wind.face(...at).slice(0, 3), both));
    }
    // (a page of the whole ball is coarse round the point opposite its middle)
    assert.ok(worst < (s.d.group.length > 1 ? 0.01 : 0.03) * most, `${name}: off by ${worst.toFixed(4)} where the wind goes up to ${most.toFixed(3)}`);
  }
  tcClear();
});

test('between two pictures the ink goes as the wind goes, at the pace it had, through a change of the chart; and nothing leaps where the film goes from one picture to the next', () => {
  // (a wind that turns the ball as a whole, once in a period, about an axis by which the reversal takes it into itself against itself: the jets that blow make a half of it, and those that catch the
  //  other. By the half alone, which is how the ink was carried until Sun 27 Dec 2026, a spot was a twelfth of a radian behind when its next picture came. On surfaces whose symmetries all cost
  //  something: the page is the whole ball. The spots are as wide as the way they go from one picture to the next, and the flow of the cube goes slower than the ink where the chart's pace is over 1)
  const rate = (2 * Math.PI) / PERIOD, rnd = rng(21), spots = Array.from({ length: 14 }, () => norm3([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]));
  for (const [sig, text] of [['22', 't2.r0'], ['*', 't2.r0']]) {
    const s = lay(sig, text), G = s.turn.G, chartAt = (t) => (((t % PERIOD) + PERIOD) % PERIOD < 3.1 ? 'stereo' : 'globe'), any = norm3([0.4, 0.75, -0.5]);
    // (a turn of the ball by a half: an axis square to its own; a mirror: one that lies in it)
    const image = apply3(G, any), half = G[0] + G[4] + G[8] < 0 ? sub3(any, image) : add3(any, image), axis = norm3(half);
    const turned = (x, by) => { const c = Math.cos(by), n = Math.sin(by), k = dot3(axis, x) * (1 - c), w = cross3(axis, x); return x.map((v, i) => c * v + n * w[i] + k * axis[i]); };
    const fluid = {
      ink(x, t) { const y = turned(x, -rate * t), a = Math.min(1, 0.05 + 0.9 * spots.reduce((n, q) => n + Math.exp(60 * (dot3(y, q) - 1)), 0)); return [0.3 * a, a, 0.6 * a, a]; },
      flow: (x, t) => scale3(cross3(axis, x), rate / 2 / sphereChartPace(chartAt(t))),
    };
    const at = norm3([0.3, -0.6, 0.7]), t = 1.234, back = apply3(transpose3(G), fluid.flow(apply3(G, at), s.turn.at * s.turn.part - t)), pace = sphereChartPace(chartAt(t)), other = sphereChartPace(chartAt(s.turn.at * s.turn.part - t));
    assert.ok(apart(scale3(fluid.flow(at, t), pace), scale3(back, -other)) < 1e-9, `${sig} ${text}: the half that is caught is the half that is blown`);
    const p = filmOnPaper(s, fluid, { sim: 96 }), tau = s.turn.at * s.turn.part;
    for (let k = 0; k < SETTLED; k++) p.step(chartAt(p.clock() + 1 / 60));
    let worst = 0, lit = 0;
    // (at every step from one picture of the film to the one after the next)
    for (let k = 0; k <= APART; k++) {
      p.step(chartAt(p.clock() + 1 / 60));
      const cube = p.show(), now = p.clock();
      for (const { at: dot, x } of p.places(5, 64, rnd)) {
        // (where the film's ink is much the stronger it has the place alone. The ink of the fluid goes with the wind here, so the film has just what the partner had)
        const y = fluid.ink(x, now), f = fluid.ink(apply3(G, x), tau - now), film = [...(s.turn.p ? tcRecolour(s.tc.n, f.slice(0, 3), s.turn.p) : f.slice(0, 3)), f[3]], got = cube.now.face(...dot);
        if (film[3] > 0.3 && apart(got, film) < apart(got, y)) lit++;
        if (Math.abs(film[3] - y[3]) > 0.3) worst = Math.max(worst, Math.min(apart(got, y), apart(got, film)));
      }
    }
    // (a twelfth of a radian behind is 90 of 255. A texel of this cube, 64 to a face, shows the mean over it)
    assert.ok(lit > 3 && 255 * worst < 4.5, `${sig} ${text}: ${(255 * worst).toFixed(1)} of 255 off at the worst place and time (${lit} on a spot of the film)`);
  }
  tcClear();
});

test('nozzles of another size are another page, and the film begins again on it', () => {
  const s = lay('432', 'c2.1.0_t2.r0.0'), fluid = fluidOf(s.d.group, tcInk(2, 0).b), p = filmOnPaper(s, fluid, { sim: 96 }), rnd = rng(9);
  for (let k = 0; k < WHOLE; k++) p.step();
  const half = p.ball.film.page.half.slice();
  p.film.setNozzle(2.5 * jetRadius(s.d.tc.base));
  p.step();
  assert.deepEqual([p.film.stats().kept, p.film.stats().ready], [1, false]);
  assert.ok(p.ball.film.page.half.every((x, i) => x > half[i]), 'the page is larger');
  for (let k = 0; k < SETTLED; k++) p.step();
  const cube = p.show(), law = lawAt(s, fluid, sphereChartPace('globe'), WHOLE + 1), t = p.clock();
  let read = 0;
  for (const { at, x } of p.places(24, 64, rnd)) {
    const { blown, film } = law(x, t);
    read++;
    const off = 255 * apart(cube.now.face(...at), turnMeet(blown, film));
    assert.ok(off < 4, `${off.toFixed(1)} of 255 off`);
  }
  assert.ok(read > 8, `${read} places`);
  tcClear();
});

test('a card that writes one face at a time, three or six, is given the same numbers', () => {
  const s = lay('432', 'c2.1.0_t2.r0.0'), fluid = fluidOf(s.d.group, tcInk(2, 0).b), look = (faces) => {
    const p = filmOnPaper(s, fluid, { faces }), rnd = rng(5);
    let wind = null;
    for (let k = 0; k < WHOLE; k++) wind = p.step();
    return [...p.places(6, 32, rnd).map(({ at }) => wind.face(...at)), ...p.places(6, 64, rnd).map(({ at }) => p.show().now.face(...at))];
  };
  const six = look([6, 3]);
  for (const faces of [[1, 1], [3, 3], [6, 6]]) assert.deepEqual(look(faces), six, `${faces[0]} faces of the flow and ${faces[1]} of the ink to a pass`);
  tcClear();
});

/** An ink and a flow on a flat piece that its own symmetries leave as they are, with the period of the jets: a spot and a stream, and all their copies. In the piece's own coordinates. */
function flatFluidOf(d, colour) {
  const syms = d.syms?.length ? d.syms : [{ M: [1, 0, 0, 1], t: [0, 0], A: [1, 0, 0, 1] }], go = (M, u) => [M[0] * u[0] + M[1] * u[1], M[2] * u[0] + M[3] * u[1]], back = (A, v) => [A[0] * v[0] + A[2] * v[1], A[1] * v[0] + A[3] * v[1]];
  const bump = ([u, v], a, b) => Math.exp(5 * (Math.cos(2 * Math.PI * (u - a)) + Math.cos(2 * Math.PI * (v - b)) - 2)), swell = (t, at) => 0.7 + 0.3 * Math.cos((2 * Math.PI * t) / PERIOD + at);
  const images = (u) => syms.map((s) => { const y = go(s.M, u); return { u: [y[0] + s.t[0], y[1] + s.t[1]], A: s.A || s.M }; });
  return {
    ink(u, t) { const a = swell(t, 0.8) * Math.min(1, 0.08 + 0.85 * images(u).reduce((n, y) => n + bump(y.u, 0.31, 0.58), 0)); return [a * colour[0], a * colour[1], a * colour[2], a]; },
    flow(u, t) { const v = images(u).reduce((n, y) => { const w = back(y.A, [0.8 * bump(y.u, 0.62, 0.37), -0.5 * bump(y.u, 0.44, 0.7)]); return [n[0] + w[0], n[1] + w[1]]; }, [0, 0]), k = swell(t, 2.1); return [k * v[0], k * v[1]]; },
  };
}

test('on a flat piece too: the wind has what the others catch, the partner\'s flow at the mirrored moment, turned and against itself, and a place shows the stronger of two inks, both the film\'s and brought by the wind', () => {
  const rnd = rng(31), SIM = 96, N = 64, of = { blown: 0, caught: 0 };
  for (const [sig, text] of [['*442', 't4.r1.0.r2'], ['o', 't2.r0.r1'], ['xx', 't2.r0.r1'], ['*333', 't3.r1.r2.r0'], ['*632', 't2.r0.r0.r0'], ['o', 'c4.1.0_t2.r0.0'], ['*∞∞', 't2.r0.0'], ['22∞', 't2.r0.0'], ['*4.', 't2.r0.r0'], ['6.', 't2.r0'], ['8.', 't2.r0']]) {
    let clock = 0;
    const { d, tc, turn } = lay(sig, text), name = `${sig} ${text}`, fluid = flatFluidOf(d, turn.p ? tcInk(tc.n, 0).b : [0.2, 0.9, 0.45]), { gl, createFbo, blit, program, made } = paperCard(() => { const t = clock; return (u) => fluid.ink(u, t); });
    const now = (of) => { const t = clock, at = (u) => [...of(u, t), 0, 1].slice(0, 4); return { at, fetch: ([i, j]) => at([(i + 0.5) / SIM, (j + 0.5) / SIM]) }; };
    const live = (of) => ({ attach(n) { this.units[n] = now(of); return n; }, units: null });
    const card = { vel: live(fluid.flow), ink: live(fluid.ink), pressure: live(() => [0]) };
    const ctx = { SIM_RES: SIM, DYE_RES: N, dev: { isTouch: false }, velFmt: { internal: 'RG16F' }, dyeFmt: { internal: 'RGBA16F' }, scalarFmt: { internal: 'R16F' }, dyeFade: 1, farRefused: () => false, farAwaited: () => false, carrier: () => card.vel, velFbo: { read: card.vel }, pressureFbo: { read: card.pressure }, dyeFbo: { read: card.ink }, blit };
    const film = createTurnGL({ gl, program, createFbo }), { units } = createFbo(1, 1, 'RGBA16F'), before = made.length;
    for (const one of Object.values(card)) one.units = units;
    film.setNozzle(jetRadius(d.tc.base));
    let wind = null;
    for (let k = 1; k <= SETTLED; k++) {
      film.setClock(clock = k / 60); film.setGain(film.stats().ready ? 1 : 0);
      wind = film.wind(ctx, turn, d, true, true);
      film.ink(ctx, turn, d, true);
    }
    // (the picture has as many texels as the ink, laid as the piece lies, and no fewer than 128 either way: plan-film.js, LEAST)
    const shown = film.show(ctx, turn, d, { ...SEEN, own: card.ink }), { M, t: slide, A } = turn.flat, tau = turn.at * turn.part, st = film.stats(), sides = [shown.w, shown.h];
    assert.ok(wind && sides.every((n) => n >= 128 && n < 2 * 128) && shown === film.layers().shown && st.misses === 0 && st.wind === 1, `${name}: a wind and a picture (${JSON.stringify(st)})`);
    // (what flows out along a strip comes in again at its other end, and nothing does so across it)
    // (the one table, of the jets that are near a place, is asked cell by cell for a place that has come round already)
    assert.ok(made.length > before && made.slice(before).filter(({ how }) => how.table).length === 1 && made.slice(before).every(({ how }) => how.table || (how.wraps[0] && how.wraps[1] === !d.frieze)), `${name}: how its pictures go round`);
    let worst = 0, most = 0, inkOff = 0, corners = 0;
    for (let n = 0; n < 60; n++) {
      // (a rosette's turn takes the corners of its square out of it: what stands there catches nothing, and shows nothing that will be caught. `inside`: how far in
      //  the square the partner is; a reading on its side is between two sides of the picture)
      const cell = [Math.floor(SIM * rnd()), Math.floor(SIM * rnd())], u = cell.map((c) => (c + 0.5) / SIM), dot = sides.map((n) => Math.floor(n * rnd())), at = dot.map((c, i) => (c + 0.5) / sides[i]);
      const partner = (x) => [M[0] * x[0] + M[1] * x[1] + slide[0], M[2] * x[0] + M[3] * x[1] + slide[1]].map((c) => c - Math.floor(c)), inside = (x) => (d.rosette ? 0.5 - Math.max(Math.abs(M[0] * (x[0] - 0.5) + M[1] * (x[1] - 0.5)), Math.abs(M[2] * (x[0] - 0.5) + M[3] * (x[1] - 0.5))) : 1);
      const windAt = (x, t) => { const v = fluid.flow(x, t), w = inside(x) > 0 ? fluid.flow(partner(x), tau - t) : [0, 0]; return [v[0] - A[0] * w[0] - A[2] * w[1], v[1] - A[1] * w[0] - A[3] * w[1]]; };
      if (Math.abs(inside(u)) > 2 / SIM) {
        const want = windAt(u, clock);
        most = Math.max(most, Math.hypot(...want));
        worst = Math.max(worst, apart(wind.now.fetch(cell).slice(0, 2), want));
      }
      // (what the film has of a place at a moment: what stood in the picture before it where the wind has it from. `edge`: the way led along the side of a rosette's square, or past where a strip ends)
      const I = d.inv, along = ([x, y], w, h) => [x - h * (I[0] * w[0] + I[1] * w[1]), y - h * (I[2] * w[0] + I[3] * w[1])];
      let edge = false;
      const carried = (x, s) => {
        const from = pictureBefore(s), n = 12, h = (s - from) / n;
        for (let i = 0; i < n; i++) { const t = s - (i + 0.5) * h; x = along(x, windAt(along(x, windAt(x, t), h / 2), t), h); if (Math.abs(inside(x)) < 0.06 || (d.rosette && Math.max(...x.map((c) => Math.abs(c - 0.5))) > 0.45) || (d.frieze && Math.abs(x[1] - 0.5) > 0.45)) edge = true; }
        return fluid.ink(x, from);
      };
      if (inside(u) < 0) corners++;
      if (Math.abs(inside(at)) > 2 / Math.min(...sides)) {
        const y = carried(at, clock), f = inside(at) > 0 ? carried(partner(at), tau - clock) : [0, 0, 0, 0], seen = [...(turn.p ? tcRecolour(tc.n, f.slice(0, 3), turn.p) : f.slice(0, 3)), f[3]], lead = inkStrength(y) - inkStrength(seen);
        if (Math.abs(lead) < 0.04 || edge) continue;
        of[lead > 0 ? 'blown' : 'caught']++;
        inkOff = Math.max(inkOff, apart(shown.now.fetch(dot), turnMeet(y, seen)));
      }
    }
    assert.ok(worst < 0.01 * most, `${name}: the wind is off by ${worst.toFixed(4)} where it goes up to ${most.toFixed(3)}`);
    assert.ok(255 * inkOff < 3, `${name}: the picture is ${(255 * inkOff).toFixed(1)} of 255 off`);
    if (d.rosette && turn.flat.M.some((x) => Math.abs(x - Math.round(x)) > 0.01)) assert.ok(corners > 2, `${name}: ${corners} places in the corners`);
  }
  assert.ok(of.blown > 30 && of.caught > 60, `${of.blown} places show what was blown, ${of.caught} what will be caught`);
  tcClear();
});

// ---------------------------------------------------------------------------------------------------------------
// the page's whole engine, on a card that draws nothing and keeps account

const TAGS = new Map([
  ...Object.entries(TURN_PROGRAMS).map(([name, [, fs]]) => [wholeText(fs), 'film ' + name]), [SPHERE_ZOOM_TURN_SHOW_FS, 'film window'], ...Object.entries(FAR_PROGRAMS).map(([name, [, fs]]) => [fs, 'far ' + name]), [CURL_FS, 'the swirl'],
  [DISPLAY_FS, 'the ball'], [TENT_PASS1_FS, 'the ball'], [SPHERE_ZOOM_COMPOSITE_FS, 'the window'],
]);
const TEXEL = { RGBA32F: 16, RGBA16F: 8, RG32F: 8, RG16F: 4, R16F: 2, RGBA8: 4, SRGB8_ALPHA8: 4, RG8: 2 };
const LAPTOP = { W: 1705, H: 1082, dpr: 2, name: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5, Unspecified Version)' };
const TABLET = { W: 1376, H: 894, dpr: 2, coarse: true, name: 'Apple GPU' }, PHONE = { W: 448, H: 875, dpr: 2.25, coarse: true, name: 'ANGLE (ARM, Mali-G715, OpenGL ES 3.2)' };

/**
 * The account of a card. most: the pictures a pass may write. floats: it draws into half floats. room: the bytes it has, past which it
 * gives no picture (`silent`: and does not throw, as no browser does. What was asked for is there and cannot be drawn into). refuses: a program that it will not link. take(): the draws since the last time, each { tag, faces (how many pictures
 * it writes), size, reads (what drew last into each picture that it reads, by the sampler), into }.
 */
function createCard({ name, most = 8, floats = true, room = Infinity, silent = false, refuses = '' }) {
  const sizes = new Map(), bound = [], told = new Map(), drewLast = new Map(), draws = [], card = { room };
  let unit = 0, onto = null, prog = null, view = [0, 0], store = null, first = null;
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
        if (card.bytes() > card.room) { if (silent) { own.parts = {}; own.none = true; return; } sizes.delete(tex); throw new Error('no room'); }
      };
      return {
        SRGB8_ALPHA8: 0x8c43, RG8: 0x822b, TEXTURE_2D_ARRAY: 0x8c1a, MAX_DRAW_BUFFERS: 0x8824, MAX_COLOR_ATTACHMENTS: 0x8cdf, FRAMEBUFFER_UNSUPPORTED: 0x8cdd,
        MAX_TEXTURE_SIZE: 0x0d33, RENDERER: 0x1f01, FRAMEBUFFER_BINDING: 0x8ca6, VERTEX_ARRAY_BINDING: 0x85b5, MAX: 0x8008, FUNC_ADD: 0x8006,
        getExtension: () => null, isContextLost: () => false, blendEquation() {},
        generateMipmap(target) { const s = sizes.get(bound[unit]?.[target]); s.parts.smaller = s.parts[target] / 3; }, flush() {}, finish() {},
        getParameter: (what) => ({ 0x8824: most, 0x8cdf: most, 0x0d33: 16384, 0x1f01: name })[what] ?? null,
        attachShader(p, sh) { attachShader(p, sh); if (sh.type === g.FRAGMENT_SHADER) p.samplers = uniformDeclsOf(sh.src).filter(({ type }) => samples[type]); },
        getProgramParameter: (p, what) => (what === g.LINK_STATUS && refuses && p.tag === refuses ? false : getProgramParameter(p, what)),
        useProgram(p) { prog = p; }, uniform1i(l, v) { if (l) { if (!told.has(l.p)) told.set(l.p, {}); told.get(l.p)[l.name] = v; } }, uniform2f(l, ...v) { if (l) { if (!told.has(l.p)) told.set(l.p, {}); told.get(l.p)[l.name] = v; } }, uniform3f(l, ...v) { if (l) { if (!told.has(l.p)) told.set(l.p, {}); told.get(l.p)[l.name] = v; } },
        activeTexture(u) { unit = u - g.TEXTURE0; }, bindTexture(target, tex) { (bound[unit] ||= {})[target] = tex; },
        texImage2D(target, _level, internal, w, h) { put(target, target, internal, w, h); }, texImage3D(target, _level, internal, w, h, layers) { put(target, target, internal, w, h, layers); },
        deleteTexture(tex) { sizes.delete(tex); },
        // (a depth under a picture has two bytes a texel)
        bindRenderbuffer(_t, r) { store = r; }, renderbufferStorage(_t, _internal, w, h) { sizes.set(store, { parts: { depth: 2 * w * h } }); }, deleteRenderbuffer(r) { sizes.delete(r); },
        createFramebuffer: () => ({ at: [], n: 1 }), bindFramebuffer(_t, f) { onto = f; }, drawBuffers(list) { onto.n = list.length; },
        framebufferTexture2D(_t, at, _target, tex) { onto.at[at - g.COLOR_ATTACHMENT0] = tex; }, framebufferTextureLayer(_t, at, tex) { onto.at[at - g.COLOR_ATTACHMENT0] = tex; },
        checkFramebufferStatus: () => ((!floats && onto?.at[0] && isFloat.has(sizes.get(onto.at[0]).internal)) || sizes.get(onto?.at[0])?.none ? 0x8cdd : g.FRAMEBUFFER_COMPLETE),
        viewport(_x, _y, w, h) { view = `${w} by ${h}`; },
        // (and nothing is left in a picture of what drew it)
        clear() { for (const tex of onto ? onto.at.slice(0, onto.n) : []) drewLast.delete(tex); },
        drawArrays() {
          const own = onto ? onto.at.slice(0, onto.n) : [], { tag, samplers } = prog, at = told.get(prog) || {};
          const reads = Object.fromEntries(samplers.map(({ name, type }) => [name, drewLast.get((bound[at[name] || 0] || {})[samples[type]])]));
          // (a picture of the walk is made in two goes, by two programs that are told and read the same: one pass here)
          if (/^film (layer|grow)$/.test(tag) && first) { assert.deepEqual([first.tag, first.told, first.reads], [`${tag}Free`, at, reads], 'the two goes'); first = null; }
          if (/^film .*Free$/.test(tag)) { first = { tag, told: { ...at }, reads }; return; }
          draws.push({ tag, faces: own.length, size: own.length ? sizes.get(own[0]).size : 'canvas', view, reads, told: { ...at } });
          for (const tex of own) drewLast.set(tex, tag);
        },
      };
    },
  });
  return Object.assign(card, { gl, take: () => draws.splice(0), bytes: () => [...sizes.values()].reduce((sum, { parts }) => sum + Object.values(parts).reduce((a, b) => a + b, 0), 0) });
}

/** The engine on such a card, with the Jets, driven as the page's loop drives it (fluid-loop.js, fluid-feed.js, fluid-turn-solve.js): the jets of the copies that run backwards lay nothing. */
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
      const { set, turn, back } = on, mute = !!turn;
      on.clock += dt;
      jetPackets(set, on.clock, dt, undefined, mute).forEach((packet, i) => { if (!(mute && back[i])) f.queueSplat(packet); });
      f.setHoldClock(on.clock);
      on.gain = turn && f.turnStats().ready ? Math.min(1, on.gain + dt / 0.6) : 0;
      f.setTurn({ on: !!turn, clock: on.clock, gain: on.gain, nozzle: set.radius, jets: set });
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
/** Nothing of the film but its flow, which is in the wind, and the pressure's far part is read by what steps the fluid, and every pass goes through a viewport of its own picture's size. */
function clean(draws, name) {
  // (a pass that does not fold leaves the units of the two tables as they were)
  const kept = /^film (?!ball(Wind|Far))/, reader = /^(film|the ball|the window)/, tables = /^u(Grp|Group|Fold)/;
  for (const { tag, reads, size, view } of draws) {
    if (size !== 'canvas') assert.equal(view, size, `${name}: ${tag} is drawn through the viewport of another picture`);
    if (!reader.test(tag)) for (const [sampler, writer] of Object.entries(reads)) assert.ok(tables.test(sampler) || !kept.test(writer || ''), `${name}: ${tag} reads what ${writer} wrote (${sampler})`);
  }
}

test('the film of a ball is within its memory on every device, and the card holds what is said, also after three assignments in a row', () => {
  const MB = 1e6;
  for (const [device, most, own] of [[LAPTOP, 152, 110.5], [TABLET, 93, 66], [PHONE, 41.3, 26.4]]) {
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
        assert.ok(Math.abs(held - e.card.bytes() - st.bytes) < 1, `${name}: and that was all that the card held of it, ${held - e.card.bytes()} and ${st.bytes}`);
      }
      // three in a row, with no moment without a film between them, and twice: what the card holds without a film is no more the second time (the engine keeps some tables of the last pieces)
      const without = [0, 1].map(() => {
        for (const [sig, text] of [['*', 't2.r0'], ['*532', 't2.r0.r0.r0'], ['432', 'c2.1.0_t2.r0.0']]) { e.lay(sig, text); e.solve(); }
        const { bytes } = e.f.turnStats(), held = e.card.bytes();
        e.f.setTurn({ on: false, gain: 0 });
        assert.ok(Math.abs(held - e.card.bytes() - bytes) < 1, 'the third is given back');
        return e.card.bytes();
      });
      assert.equal(without[1], without[0], 'of the first two nothing is left');
    } finally { e.restore(); }
  }
});

test('the Jets have the far part of the pressure and no swirl in every step, on the plane, the hyperbolic plane and the ball, with an assignment and without one; the Fluid has the swirl and no far part', () => {
  const e = engineOn(LAPTOP), jets = { ...JET_ENGINE, multiscale: false };
  try {
    const FAR = { E: ['far surplusE', 'far farE'], H: ['far surplusH', 'far farH'], S: ['far ballSurplus6', 'far ballFar6'] };
    // (a step that is taken in two parts, for narrow jets, has it all in each: once is told here. And on a ball a step may be put off to the next)
    function passes() {
      let all = [];
      for (let k = 0; k < 2 && !all.length; k++) all = e.go().step.map(({ tag }) => tag).filter((tag) => /^far |swirl/.test(tag));
      const once = [...new Set(all)], often = (tag) => all.filter((x) => x === tag).length;
      assert.ok(once.every((tag) => tag === 'far placesH' || often(tag) === often(once.at(-1))), all.join(', '));
      return once;
    }
    for (const [sig, text, chart] of [['442', '', 'plane'], ['*442', 't2.1.1.1', 'plane'], ['22∞', '', 'plane'], ['5.', '', 'plane'], ['*642', '', 'disc'], ['*642', 'c2.0.0.1_t2.0.0.1', 'disc'], ['ooo', '', 'disc'], ['23∞', '', 'disc'], ['532', '', 'globe'], ['432', 't2.1.0', 'globe'], ['432', 'c2.1.0_t2.r0.0', 'globe']]) {
      const name = `${sig} ${text}`;
      e.on.chart = chart;
      e.f.setTuning(jets);
      e.lay(sig, text);
      const { kind } = e.on.d;
      // (a hyperbolic piece that is new has a table made: where the places round about each texel come home)
      assert.deepEqual(passes(), [...(kind === 'H' ? ['far placesH'] : []), ...FAR[kind]], name + ': from its first step on');
      for (let k = 0; k < 3; k++) assert.deepEqual(passes(), FAR[kind], name);
      e.f.setTuning({ ...jets, curl: JET_KICK.curl });
      assert.deepEqual(passes(), [...(kind === 'S' ? [] : ['the swirl']), ...FAR[kind]], name + ': a visitor\'s own swirl is added to it');
      // (the Fluid print, on its own numbers)
      e.f.setTuning({ viscosity: 0.5, multiscale: false, dyeOnly: false });
      assert.deepEqual(passes(), kind === 'S' ? [] : ['the swirl'], name + ': the Fluid');
    }
  } finally { e.restore(); }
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

/** A picture of the film's own ink: it is made of the one before, and kept in eight bits. */
const OWN = ['film grow', 'film keep'];

test('a step keeps the flow and the wind that it makes, and each fifteenth a picture of the film\'s own ink; a frame makes the two layers and the shown cube; nothing of these three is read by the fluid', () => {
  for (const [device, chart, zoom] of [[LAPTOP, 'globe', 1], [LAPTOP, 'stereo', 1], [LAPTOP, 'globe', 4], [TABLET, 'peirce', 1], [PHONE, 'globe', 1]]) {
    const e = engineOn(device), name = `${chart} at zoom ${zoom}, ${device.W} by ${device.H}`;
    try {
      Object.assign(e.on, { chart, zoom });
      assert.ok(e.lay('432', 'c2.1.0_t2.r0.0').solve().ready, name);
      let steps = 0, pictures = 0;
      for (let k = 0; k < 120; k++) {
        const { step, frame } = e.go();
        clean([...step, ...frame], name);
        if (names(step).length) {
          const did = names(step), kept = did.length > 3;
          steps++; pictures += kept;
          assert.deepEqual(did, ['film pageShot', 'film ballWind6', 'film pageShot', ...(kept ? OWN : [])], name);
          assert.deepEqual(of(step, 'pageShot').map(({ reads }) => reads.uSrc === 'film ballWind6'), [false, true], name + ': the wind is kept beside the flow, for the ink goes by it');
          if (kept) {
            const { reads } = of(step, 'grow')[0];
            assert.deepEqual([reads.uInk, reads.uWas, reads.uWinds, reads.uNear, reads.uHome], ['film grow', 'film grow', 'film pageShot', 'film near', 'film pageHome'], name + ': of the picture before and the wind since, and of nothing of the fluid\'s');
          }
        }
        assert.deepEqual(of(frame, 'layer').map(({ reads, told }) => [told.uTurned, reads.uIA, reads.uWinds]), [[0, 'film keep', 'film pageShot'], [1, 'film keep', 'film pageShot']], name + ': each layer is of one picture, and of the wind since');
        assert.deepEqual(names(frame).slice(0, 4), ['film layer', 'film layer', 'film ballShow3', 'film ballShow3'], name);
        assert.deepEqual(of(frame, 'ballShow').map(({ reads }) => [reads.uBlown, reads.uCaught, reads.uPartner]), Array(2).fill(['film layer', 'film layer', 'film pageHome']), name + ': the picture is of the two, and of no ink of the fluid\'s');
        // (a picture is of half a step before the end of the step that makes it, so none of the frames falls on its moment: that one would be a plain copy, and sharper than those beside it)
        // (under its window the ball takes every fourth step, and a picture comes with the first of them that is due)
        for (const { told } of of(frame, 'layer')) assert.ok(told.uT1[1] > 0.5 / 60 - 1e-6 && told.uT1[1] < (APART + 4) / 60 + 1e-6, `${name}: ${told.uT1[1]} s since the picture`);
        assert.deepEqual(step.filter(({ tag, reads }) => tag === 'other' && reads.uWind === 'film ballWind6').length > 0, names(step).length > 0, name + ': the wind carries the flow');
        assert.deepEqual(frame.filter(({ tag }) => tag === 'the ball').map(({ reads }) => reads.uDyeCube), ['film ballShow3'], name + ': the ball shows it');
      }
      assert.ok(steps >= 60, `${name}: ${steps} of 120 steps`);
      assert.ok(Math.abs(pictures - 120 / APART) <= (zoom > 1 ? 2 : 1), `${name}: ${pictures} pictures of the ink in two seconds, four a second`);
      assert.equal(e.f.turnStats().misses, 0, name + ': no frame finds the ring without its moment');
    } finally { e.restore(); }
  }
});

test('the layers go by the clock, also where the ball\'s steps are held back; and those of a phone are from level 1 on while the picture is the film\'s, though in the ink of the fluid itself it takes each', () => {
  // (a phone takes every second step then. Layers made once a step would show the film at 30 pictures a second)
  // (Thu 31 Dec 2026: for some hours a phone at level 1 took each step here too. No picture had more of it, and the flow was another than the one that its solve had found by twos: on the Pixel 10's page the pictures of 432 were 9.6 levels of 255 off those of the period before as the solve
  //  had ended, and 3.8 a period later, where they are 3.1 and 0.6 off)
  const e = engineOn(PHONE);
  try {
    for (const [tier, before] of [[1, 20], [2, 10]]) {
      e.on.tier = tier;
      e.lay('432', 'c2.1.0_t2.r0.0');
      const stepped = (n) => { let steps = 0, layers = 0; for (let k = 0; k < n; k++) { const { step, frame } = e.go(); clean([...step, ...frame], `a phone at level ${tier}`); steps += step.length ? 1 : 0; layers += of(frame, 'layer').length; } return [steps, layers]; };
      e.go();
      assert.deepEqual(stepped(20), [before, 0], `level ${tier}, before there is a film`);
      assert.ok(e.solve().ready); e.go();
      assert.deepEqual(stepped(60), [30, 120], `level ${tier}`);
    }
  } finally { e.restore(); }
});

test('steps as long as a twelfth of a second all find the film\'s flow, and their frames its ink', () => {
  // (the flow is asked for at the end of a step, when the newest picture is a step old: past the film's turning points it was not found)
  const e = engineOn(PHONE);
  try {
    assert.ok(e.lay('432', 'c2.1.0_t2.r0.0').solve().ready);
    for (let k = 0; k < 220; k++) { e.step(0.0813); e.frame(); assert.equal(of(e.card.take(), 'ballWind').length, 1); }
    assert.equal(e.f.turnStats().misses, 0);
  } finally { e.restore(); }
});

test('a stopped print under a hand asks nothing more of the film; an ink of another side, a clear and a change of the chart make the shown cube anew, in that same frame', () => {
  const e = engineOn(LAPTOP), faces = () => `${e.f.stats().sphereDyeFaceRes} by ${e.f.stats().sphereDyeFaceRes}`, frame = () => { e.frame(); return e.card.take(); }, anew = ['film ballShow3', 'film ballShow3'];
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
    assert.deepEqual([names(e.card.take()), names(frame())], [anew, anew], 'the same piece put on again, with its ink: that had rested, and is what was shown (fluid-gl-film.js, renewInks)');
    e.f.clear();
    assert.deepEqual(names(frame()), anew, 'cleared');
    e.on.chart = 'peirce';
    for (let k = 0; k < 30; k++) { const { step, frame: drawn } = e.go(); clean([...step, ...drawn], 'Peirce'); assert.equal(of(drawn, 'ballShow')[0].size, faces()); }
    const st = e.f.turnStats();
    assert.deepEqual([st.ready, st.misses, st.inkSides, st.shots], [true, 0, [800, 640], kept + 30], 'it is the same film, as fine as it began');
  } finally { e.restore(); }
});

test('a ball\'s film and its two layers are as fine as the cube that shows them asks, within what a frame has time to walk at the level of the quality, at any chart and zoom', () => {
  // (`low`: at level 2, which a card that comes late is given. For some hours of Mon 28 Dec 2026 they had all the texels that the film's memory holds, 1504 by 1200 on the laptop, and a phone's film was four times as large as before)
  for (const [device, full, low] of [[LAPTOP, [[800, 640], [800, 638]], [[512, 416], [512, 408]]], [TABLET, [[640, 512], [640, 510]], [[512, 416], [512, 408]]], [PHONE, [[320, 256], [320, 256]], [[320, 256], [320, 256]]]]) {
    const e = engineOn(device);
    try {
      for (const [chart, tier, zoom] of [['globe', 0, 1], ['peirce', 0, 1], ['globe', 2, 1], ['peirce', 0, 4.6], ['globe', 0, 24]]) {
        Object.assign(e.on, { chart, tier, zoom });
        const { inkSides, shownSides } = e.lay('432', 'c2.1.0_t2.r0.0').solve();
        assert.deepEqual([inkSides, shownSides], tier ? low : full, `${chart} at ${zoom}, level ${tier}, ${device.W} by ${device.H}`);
      }
    } finally { e.restore(); }
  }
});

test('a card that writes one face at a time, or three, draws each face as often as one that writes six', () => {
  const count = (most) => {
    const e = engineOn(LAPTOP, { most }), sum = {};
    try {
      assert.ok(e.lay('432', 'c2.1.0_t2.r0.0').solve().ready, `${most} to a pass`);
      const { step, frame } = e.go();
      for (const { tag, faces } of [...step, ...frame]) if (/^(film|far) /.test(tag)) { const part = tag.replace(/\d$/, ''); sum[part] = (sum[part] || 0) + faces; }
      return sum;
    } finally { e.restore(); }
  };
  const six = { 'far ballSurplus': 6, 'far ballFar': 6, 'film pageShot': 2, 'film ballWind': 6, 'film layer': 2, 'film ballShow': 6 };
  for (const most of [8, 4, 1]) assert.deepEqual(count(most), six, `${most} to a pass`);
});

test('a card that cannot fold, has no room or will not have a program is told of once, holds nothing of the film, and the ball goes on', () => {
  const NO = 'This device has no room to run the fluid backwards.', say = (e) => { const { stuck, problem, ready, bytes } = e.f.turnStats(); return { stuck, problem, ready, bytes }; };
  const stands = { stuck: true, problem: NO, ready: false, bytes: 0 };
  for (const [what, asked] of [['bytes alone', { floats: false }], ['a program refused', { refuses: 'film ballWind6' }], ['another refused', { refuses: 'film pageHome' }]]) {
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

test('a card that gives no room and does not say so, as no browser does, is asked: there is no film then, the page is told why, and the Jets go on', () => {
  for (const [sig, plain] of [['432', 'c2.1.0'], ['442', 'c2.1.1']]) {
    const e = engineOn(PHONE, { silent: true });
    try {
      // (what the fluid takes without a film, and hardly more is left when one is asked for)
      e.lay(sig, plain); for (let k = 0; k < 20; k++) e.go();
      e.lay(sig, 't2.r0.0'); e.card.room = e.card.bytes() + 1e5;
      for (let k = 0; k < 40; k++) e.go();
      const { stuck, problem, ready } = e.f.turnStats();
      assert.deepEqual({ stuck, problem, ready }, { stuck: true, problem: 'This device has no room to run the fluid backwards.', ready: false }, sig);
      assert.ok(e.go().step.length > 5, `${sig}: the fluid is stepped`);
    } finally { e.restore(); }
  }
});

test('a program that the card refuses the ball is no loss to a wallpaper that comes straight after it: its own are waited for', () => {
  // (an address, or a letter with an assignment kept for it, goes from the one to the other with no moment without a reversal between them)
  const { gl, createFbo, program } = paperCard(), pair = { read: createFbo(64, 64, 'RGBA16F') }, asked = new Set();
  let made = false;
  const film = createTurnGL({ gl, createFbo, program(name) { asked.add(name); if (name === 'ballWind6') throw new Error('refused'); return made ? program(name) : null; } });
  const ball = { canFold: true, programs: () => turnOnBall(6, 3) }, ctx = { dev: {}, sphereGL: { film: ball }, SIM_RES: 64, DYE_RES: 64, velFmt: { internal: 'RG16F' }, dyeFmt: { internal: 'RGBA16F' }, scalarFmt: { internal: 'R16F' }, dyeFade: 1, farRefused: () => false, farAwaited: () => false, carrier: () => pair.read, velFbo: pair, pressureFbo: pair, dyeFbo: pair, setVp() {}, blit() {} };
  let clock = 0;
  const step = ({ d, turn }) => { film.setClock(clock += 1 / 60); film.wind(ctx, turn, d, true, true); film.ink(ctx, turn, d, true); const { stuck, problem, kept } = film.stats(); return { stuck, problem: problem !== '', kept }; };
  const round = lay('432', 'c2.1.0_t2.r0.0'), flat = lay('*442', 't4.r1.0.r2');
  assert.deepEqual(step(round), { stuck: true, problem: true, kept: 0 });
  for (let k = 0; k < 3; k++) assert.deepEqual(step(flat), { stuck: false, problem: false, kept: 0 }, 'the card is still making them');
  made = true;
  assert.deepEqual(step(flat), { stuck: false, problem: false, kept: 1 }, 'and the film begins');
  assert.deepEqual(step(round), { stuck: true, problem: true, kept: 0 }, 'the ball has none still');
  assert.ok(Object.values(TURN_ON.E).every((name) => asked.has(name)));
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

test('on every kind of piece the film is told of the jets that blow and how often they lay, and a place that has left the piece is brought home; jets that are laid anew leave nothing of the old ones on the card, and with the film all of it goes', () => {
  const e = engineOn(LAPTOP);
  try {
    for (const [sig, text, chart] of [['432', 'c2.1.0_t2.r0.0', 'globe'], ['*442', 't2.0.0.r0', 'plane'], ['*642', 't2.r0.0.0', 'disc']]) {
      e.on.chart = chart;
      e.lay(sig, text);
      for (let k = 0; k < WHOLE; k++) { e.step(); e.frame(); }
      e.card.take();
      assert.ok(e.f.turnStats().ready, sig);
      const { m, d } = e.on, held = e.card.bytes();
      for (let k = 0; k < 4; k++) {
        e.on.set = buildJets(m, d);
        // (a step of the ball may be put off to the next)
        const { step, frame } = [e.go(), e.go()].reduce((a, b) => ({ step: [...a.step, ...b.step], frame: [...a.frame, ...b.frame] })), near = of(step, 'near');
        // (which of them are near a place, and how far it is from any)
        assert.ok(near.map(({ told }) => told.uIsAway).join() === '0,1' && near[0].told.uCount >= e.on.set.jets.length / 2, `${sig}: ${near.length} lists of the mouths, of ${near[0]?.told.uCount}`);
        assert.ok(of(frame, 'layer').every(({ told }) => told.uHomes === (d.kind === 'E' ? 0 : 1) && Math.abs(told.uSpots[0] - 60) < 1e-6), `${sig}: the way home, and sixty spots a second`);
      }
      assert.equal(e.card.bytes(), held, `${sig}: the jets were laid anew four times`);
      const { bytes } = e.f.turnStats();
      e.f.setTurn({ on: false, gain: 0 });
      assert.equal(held - e.card.bytes(), bytes, `${sig}: what the card held of the film is what is said`);
    }
  } finally { e.restore(); }
});

test('a nozzle that blows has on the ball the ink that it lays, one that catches the ink of its partner, and no other place has any: the mouths stand on the film\'s page where it shows them', () => {
  const dry = { ink: () => [0, 0, 0, 0], flow: () => [0, 0, 0] }, rnd = rng(12), smooth = (x) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
  for (const [sig, text] of [['432', 'c2.1.0_t2.r0.0'], ['*532', 't2.r0.r0.r0'], ['22', 't2.r0']]) {
    const s = lay(sig, text), { d, turn } = s, set = buildJets(s.m, d), mouths = inkMouths(set), images = mouths.map(({ o }) => d.group.map((g) => apply3(g, o.copies[0].p))), p = filmOnPaper(s, dry, { ink: 512 }), name = nameOf(sig, text, s);
    p.film.setJets(set);
    for (let k = 0; k < WHOLE; k++) p.step();
    const cube = p.show(), now = p.clock(), { at } = turnTimes(now, turn.at * turn.part, PERIOD), one = new Float32Array(4);
    /** What the mouths have laid at the place y by that time since the film's picture before it, on a fluid that rests: the newest first, and the older under it. */
    const lain = (y, at) => {
      const ink = [0, 0, 0, 0], before = pictureBefore(at); let bare = 1;
      for (let i = Math.ceil(48 * (at - before) - 1e-6) - 1; i >= 0; i--) {
        const part = Math.min(1 / 48, at - before - i / 48), sum = [0, 0, 0]; let all = 0;
        mouths.forEach((m, k) => { const [r, g, b, w] = inkAt(set, [m], before + (i + 0.5) / 48 + 1 / 120, one), x = Math.min(...images[k].map((q) => dot3(sub3(q, y), sub3(q, y)))) / w ** 2, much = w > 0 ? 90 * inkRate() * part * (x < 8 ? Math.exp(-((x / 1.7) ** 2)) : 0) : w < 0 ? 8.4 * part * (1 - smooth((x - 0.42) / 0.58)) : 0; all += much; [r, g, b].forEach((c, j) => { sum[j] += much * c; }); });
        const take = bare * (1 - Math.exp(-all)); if (all > 0) [...sum.map((c) => c / all), 1].forEach((c, j) => { ink[j] += take * c; }); bare -= take;
      }
      return ink;
    };
    let blown = 0, caught = 0, none = 0;
    for (const { at: dot, x } of p.places(4000, 512, rnd)) {
      const own = lain(x, now), f = lain(apply3(turn.G, x), at), want = turnMeet(own, [...(turn.p ? tcRecolour(s.tc.n, f.slice(0, 3), turn.p) : f.slice(0, 3)), f[3]]);
      if (want[3] <= 0.2) { if (none++ >= 16) continue; } else if ((own[3] > f[3] ? blown++ : caught++) >= 12) continue;
      const got = cube.now.face(...dot);
      assert.ok(apart(got, want) < 0.06, `${name}: ${got.map((c) => c.toFixed(2))} at ${x.map((c) => c.toFixed(2))}, where the mouths have laid ${want.map((c) => c.toFixed(2))}`);
    }
    assert.ok(blown > 5 && caught > 5 && none > 10, `${name}: ${blown} places by a mouth that blows, ${caught} by one that catches, ${none} without ink`);
  }
  tcClear();
});
