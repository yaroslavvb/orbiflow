// The nozzles that run backwards ("Time + Color" with a time reversal, the Jets) go dark and light up when their partners do at the mirrored moment, and not over the sixth of a second between two pictures of the film
// (src/fluid-turn-mouths.js). The layer's own text is run here (_glsl.js), on a film that is given by the jets themselves: each kept picture has at every nozzle that blows the ink that it gives at that moment.
import test from 'node:test';
import assert from 'node:assert/strict';
import { glsl } from './_glsl.js';
import { makeModel } from '../src/model.js';
import { buildFluidDomain, tcSigOf } from '../src/fluid-domain.js';
import { tcSet, tcClear, tcInfo, tcParse } from '../src/tc-store.js';
import { turnFor, turnHues, turnPage } from '../src/tc-turn.js';
import { buildJets, jetPackets, setJetLook, jetLook, tcInk, tcRecolour } from '../src/jets.js';
import { createTurnGL } from '../src/fluid-turn-gl.js';
import { mouthsOf } from '../src/fluid-turn-mouths.js';
import { MOUTH, TURN_PAGE_GLSL, TURN_PROGRAMS } from '../src/fluid-turn-shaders.js';
import { HYP_MINKOWSKI_GLSL } from '../src/fluid-shaders-common.js';
import { toColMajor3 } from '../src/gl-math.js';

function lay(sig, text) {
  const m = makeModel(sig);
  tcClear();
  tcSet({ ...tcParse(text), sig: tcSigOf(m) });
  const d = buildFluidDomain(m), turn = turnFor(d);
  assert.ok(turn, `${sig} ${text}: the engine can run it backwards (${tcInfo().problem})`);
  if (turn.p) turn.hues = turnHues(d.tc.n, turn.p, tcInk);
  return { d, turn, set: buildJets(m, d) };
}
const goesRound = (x) => x - Math.round(x), wide = (d, [u, v]) => Math.hypot(u * d.e1[0] + v * d.e2[0], u * d.e1[1] + v * d.e2[1]);
/** The layer's cells a side: enough of them for a nozzle to be wider than the places that a cubic reading asks. */
const RES = 1024;
/** What each jet lays at the time t (src/jet-packets.js), by its place in the list. */
const inksAt = (set, t) => jetPackets({ ...set, tick: 0 }, t).slice(0, set.jets.length).map((p) => p.color);

/**
 * The film's keeper on a card that draws nothing: its programs run where a test looks. The fluid has no wind, and its ink at the time t is what the jets that blow lay then, a disc of it at each of their places.
 * at(uv): the layer's ink there, of the frame drawn last.
 */
function filmOf({ d, turn, set }, { res = RES, told = true } = {}) {
  const passes = [], blow = set.jets.map((j) => j.tfwd !== false), units = [], names = new Proxy({}, { get: (_, k) => k });
  let prog = '', u = {}, box = null, clock = 0;
  const note = () => { passes.push({ prog, box, u: Object.fromEntries(Object.entries(u).map(([k, v]) => [k, /^u(I|V)[AB]2?$/.test(k) ? units[v] : v])) }); };
  const gl = new Proxy({}, { get(_, k) {
    if (/^[A-Z][A-Z0-9_]*$/.test(k)) return k;
    if (k === 'useProgram') return (p) => { prog = p; u = {}; };
    if (k === 'scissor') return (...v) => { box = v; };
    if (k === 'disable') return (what) => { if (what === 'SCISSOR_TEST') box = null; };
    if (/^uniform/.test(k)) return (at, ...v) => { u[at] = v.length === 1 ? v[0] : v; };
    if (k === 'drawArrays') return note;
    return () => ({});
  } });
  const places = set.jets.map((j) => d.syms.map(({ M, t }) => [M[0] * j.uv[0] + M[1] * j.uv[1] + t[0], M[2] * j.uv[0] + M[3] * j.uv[1] + t[1]]));
  /** The fluid's ink at the time t, as the ring keeps it: by its cube root. */
  const inkOf = (t) => {
    const inks = inksAt(set, t);
    return (x) => {
      let near = 0.75, by = -1;
      places.forEach((all, k) => { if (blow[k]) for (const p of all) { const far = wide(d, [goesRound(x[0] - p[0]), goesRound(x[1] - p[1])]) / set.jets[k].radius; if (far < near) { near = far; by = k; } } });
      return by < 0 ? [0, 0, 0, 0] : [...inks[by], 1].map(Math.cbrt);
    };
  };
  const createFbo = (w) => { const f = { w, h: w, attach(unit) { units[unit] = f; return unit; }, at: () => [0, 0, 0, 0], size: [w, w] }; f.fbo = f; return f; };
  const pair = (n) => { const f = { read: createFbo(n), write: createFbo(n), swap() {} }; return f; };
  const fmt = (internal, type) => ({ internal, format: 'RGBA', type });
  const ctx = {
    SIM_RES: res, DYE_RES: res, dev: { isTouch: false }, dyeFmt: fmt('RGBA16F', 'HALF_FLOAT'), velFmt: fmt('RGBA16F', 'HALF_FLOAT'), velFbo: pair(res), dyeFbo: pair(res), dyeTmpFbo: createFbo(res), dyeFade: 1,
    farRefused: () => false, farAwaited: () => false, carrier: () => ctx.velFbo.read,
    blit(target) {
      if (prog === 'keep') target.at = inkOf(clock);               // (the ring's picture of this moment)
      note();
    },
  };
  const film = createTurnGL({ gl, program: (name) => ({ prog: name, u: names }), createFbo }), layer = glsl(TURN_PROGRAMS.layer[1]);
  film.setNozzle(set.radius); film.setGain(1);
  if (told) film.setJets(set);
  return {
    film,
    step() { clock += 1 / 60; film.setClock(clock); film.wind(ctx, turn, d, true, true); film.ink(ctx, turn, d, true); return clock; },
    frame() { passes.length = 0; film.show(ctx, turn, d, ctx.dyeFbo.read); return passes.filter((p) => p.prog === 'layer'); },
    /** The layer at a place, by the last of its passes that covers it. (One for a mouth covers no more than that: the shader throws the rest away, and here it is not asked.) */
    at([a, b]) {
      const x = (a - Math.floor(a)) * res, y = (b - Math.floor(b)) * res, isIn = ({ uMouthAt: m, uMouthX: X, uMouthY: Y }) => Math.hypot(...[0, 1, 2].map((i) => (x / res - m[0]) * X[i] + (y / res - m[1]) * Y[i])) < MOUTH.end;
      const own = passes.filter((p) => p.prog === 'layer' && (!p.box || (x >= p.box[0] && x < p.box[0] + p.box[2] && y >= p.box[1] && y < p.box[1] + p.box[3] && isIn(p.u))));
      return layer({ uHue: Array(16).fill(0), ...own[own.length - 1].u }, [x, y]).o;
    },
  };
}

test('a nozzle that runs backwards has at every moment the ink that its partner has at the mirrored one', () => {
  const look = jetLook();
  setJetLook('glow');
  try {
    // (the last one's reversal moves the two colours too: there such a nozzle has its partner's ink, turned as the film turns it, and what it has beside the two pictures in its own, which are a little lighter or darker)
    for (const [sig, text] of [['442', 't2.r0.0'], ['*442', 't4.r1.0.r2'], ['*442', 'c2.1.0.0_t2.r0.0.0']]) {
      const piece = lay(sig, text), { d, turn, set } = piece, back = set.jets.map((j, i) => i).filter((i) => set.jets[i].tfwd === false), T = turn.period;
      assert.ok(back.length > 1 && !!turn.hues === /c2/.test(text), `${sig}: ${back.length} nozzles run backwards`);
      // (its partner stands where ρ⁻¹ takes its place, and blows: the clock of the one is the other's, turned round)
      const { M, t } = turn.flat, partner = back.map((i) => {
        const [a, b] = set.jets[i].uv, at = [M[0] * a + M[1] * b + t[0], M[2] * a + M[3] * b + t[1]];
        const k = set.jets.findIndex((j) => j.tfwd !== false && d.syms.some((s) => wide(d, [goesRound(s.M[0] * j.uv[0] + s.M[1] * j.uv[1] + s.t[0] - at[0]), goesRound(s.M[2] * j.uv[0] + s.M[3] * j.uv[1] + s.t[1] - at[1])]) < 1e-3));
        assert.ok(k >= 0, `${sig}: nozzle ${i} has a partner`);
        return k;
      });
      const off = (told) => {
        const p = filmOf(piece, { told });
        let clock = 0, over = 0, sum = 0, n = 0;
        for (let k = 0; k < 60 * 1.6 * T; k++) clock = p.step();
        assert.ok(p.film.stats().ready, `${sig}: a period of the film is kept`);
        for (let k = 0; k < 60 * T; k += 3) {
          for (let i = 0; i < 3; i++) clock = p.step();
          p.frame();
          const then = inksAt(set, turn.at * turn.part - clock).map((c) => (turn.hues ? tcRecolour(d.tc.n, c, turn.p) : c));
          back.forEach((i, q) => { const ink = p.at(set.jets[i].uv), wants = then[partner[q]], gap = Math.max(...wants.map((v, c) => Math.abs(v - ink[c]))); over += gap > 0.08 ? 1 : 0; sum += gap; n++; });
        }
        return { over: over / n, mean: sum / n };
      };
      const was = off(false), is = off(true);
      assert.ok(was.over > 0.03, `${sig}: faded evenly it is off by more than 0.08 in ${(100 * was.over).toFixed(1)} % of the readings, this film has the fault`);
      assert.ok(is.over <= (turn.hues ? 0.4 * was.over : 0) && is.mean < 0.45 * was.mean, `${sig}: off by more than that in ${(100 * is.over).toFixed(1)} %, and by ${is.mean.toFixed(4)} on the average, for ${(100 * was.over).toFixed(1)} % and ${was.mean.toFixed(4)} before`);
    }
  } finally { setJetLook(look); tcClear(); }
});

test('the layer is drawn once more round such a nozzle only while its ink changes, and over no more than its mouth', () => {
  const look = jetLook();
  setJetLook('glow');
  try {
    const piece = lay('442', 't2.r0.0'), { d, turn, set } = piece, p = filmOf(piece), back = set.jets.filter((j) => j.tfwd === false).length;
    for (let k = 0; k < 60 * 1.6 * turn.period; k++) p.step();
    let frames = 0, quiet = 0, most = 0;
    for (let k = 0; k < 60 * turn.period; k++) {
      p.step();
      const [whole, ...more] = p.frame();
      frames++; if (!more.length) quiet++; most = Math.max(most, more.length);
      assert.equal(whole.box, null, 'the whole of it first');
      assert.equal(whole.u.uMouthInk[0], -1, 'with no mouth in it');
      for (const { box, u } of more) {
        assert.ok(box[2] * box[3] < 0.05 * RES * RES && u.uMouthInk[0] >= 0 && u.uMouthInk[0] <= 1, `a square of ${box[2]} by ${box[3]} cells`);
        const off = [box[0] / RES - u.uMouthAt[0], box[1] / RES - u.uMouthAt[1]], far = Math.hypot(...[0, 1, 2].map((i) => off[0] * u.uMouthX[i] + off[1] * u.uMouthY[i]));
        assert.ok(box[0] === 0 || box[1] === 0 || far >= MOUTH.end, 'its corner lies past the mouth\'s end');
      }
    }
    assert.ok(quiet > 0.3 * frames, `${quiet} of ${frames} pictures need none`);
    assert.ok(most <= back * d.syms.length * 4, `${most} at the most`);
  } finally { setJetLook(look); tcClear(); }
});

test('the places of the nozzles in the layer are those that its shader has for them, on every kind of piece, and how far one goes there', () => {
  const ask = (code, told) => glsl(`#version 300 es\nprecision highp float;\nout vec4 o;\n${code}`)(told, [0.5, 0.5]).o;
  const inDisc = (at, box) => ask(`uniform vec2 uAt; uniform vec2 uC; uniform vec2 uH;${HYP_MINKOWSKI_GLSL}\nvoid main() { o = vec4(fromDisc(uvToZ(uAt, uC, uH)), 1.0); }`, { uAt: at, uC: [box.cx, box.cy], uH: [box.hx, box.hy] }).slice(0, 3);
  const onBall = (at, page) => ask(`uniform vec2 uAt;${TURN_PAGE_GLSL}\nvoid main() { o = vec4(uPage * pageDir((2.0 * uAt - 1.0) * uHalf), 1.0); }`, { uAt: at, uPage: page.cols, uHalf: page.half }).slice(0, 3);
  for (const [sig, text] of [['*642', 'c2.0.0.1_t2.r0.0.1'], ['o2', 't2.r0'], ['432', 'c2.1.0_t2.r0.0'], ['*532', 't2.r0.r0.r0'], ['442', 't2.r0.0'], ['*∞∞', 't2.r0']]) {
    const { d, turn, set } = lay(sig, text), c = d.domCenter || [0, 0], h = d.domHalf || [d.rBox || 0.96, d.rBox || 0.96], page = d.kind === 'S' ? turnPage(d.group, turn, set.radius) : null;
    const frame = d.kind === 'S' ? { cols: toColMajor3(page.B, new Float32Array(9)), half: page.half } : d.kind === 'H' ? { cx: c[0], cy: c[1], hx: h[0], hy: h[1] } : d;
    const mouths = mouthsOf(set, d, frame), tolerance = d.kind === 'E' ? 1e-9 : 2e-3;
    assert.equal(mouths.length, set.jets.filter((j) => j.tfwd === false).length, `${sig}: all that run backwards`);
    let n = 0;
    for (const { jet, places } of mouths) {
      assert.ok(places.length, `${sig}: a nozzle that runs backwards stands in the picture`);
      const r = jet.wide ?? jet.radius;
      for (const { at, x, y } of places) {
        if (Math.min(...at) < 0.02 || Math.max(...at) > 0.98) continue;
        n++;
        const there = (a) => (d.kind === 'H' ? inDisc(a, frame) : d.kind === 'S' ? onBall(a, frame) : [a[0] * d.e1[0] + a[1] * d.e2[0], a[0] * d.e1[1] + a[1] * d.e2[1], 0]);
        const gap = (p, q) => (d.kind === 'H' ? Math.sqrt(Math.max(0, (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 - (p[2] - q[2]) ** 2)) : Math.hypot(...p.map((v, i) => v - q[i])));
        const own = d.kind === 'E' ? null : Math.min(...jet.copies.map((k) => gap(there(at), d.kind === 'H' ? k.q : k.p)));
        if (own !== null) assert.ok(own < tolerance, `${sig}: ${own} from a copy of the nozzle`);
        else assert.ok(d.syms.some((s) => wide(d, [goesRound(s.M[0] * jet.uv[0] + s.M[1] * jet.uv[1] + s.t[0] - at[0]), goesRound(s.M[2] * jet.uv[0] + s.M[3] * jet.uv[1] + s.t[1] - at[1])]) < 1e-9));
        // (in the nozzle's radii, or where another is near in less than that, the same whichever way one goes)
        const by = [[2e-4, 0], [0, 2e-4], [1.4e-4, -1.4e-4]].map((e) => Math.hypot(...[0, 1, 2].map((i) => e[0] * x[i] + e[1] * y[i])) * r / gap(there([at[0] + e[0], at[1] + e[1]]), there(at)));
        assert.ok(Math.min(...by) > 0.98 && Math.max(...by) < 1.02 * Math.min(...by), `${sig}: a step is told as ${by.map((v) => v.toFixed(3))} of what it is`);
      }
    }
    assert.ok(n > 0, `${sig}: ${n} places looked at`);
  }
  tcClear();
});
