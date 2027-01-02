// field-gl.js — the Waves' fields on one of the page's drawing contexts: the grid over the surface's own piece, the state of each color on it, and the steps of the equation (field-equations.js). They form
// within a second or two, on a clock of their own and beside the picture; from then on most equations stand still in the frame that turns with their waves, and their film costs no step at all. One that lives on takes its
// steps as long as the print runs. The Quantum's states are found by the processor, a little between two pictures (field-quantum.js), and are only told to the card.

import { READ_FS } from './field-shaders.js';
import { STEPS_FS } from './field-equations.js';
import { KIND_ROW, kindRows } from './field-piece.js';
import { QUAD_VS, bindTex2D, createTex2D, isTargetWhole, safeDel, setTexParams } from './gl-utils.js';
import { clamp } from './gl-math.js';
import { wavesSteps } from './plan-waves.js';

/** Where a still waits for all of its steps, so many at once. */
const AT_ONCE = 8000;
/**
 * A picture that comes so long after the last, sec, came late: then the next one takes fewer steps, down to a part of them. Where so many pictures with the fewest take as long, but for a quarter, as those with all did, it is not the steps that
 * they wait for, and the field forms with all of them: beside other programs' work the Crystal took 15 s else, for 2.
 */
const LATE = 0.024, LEAST = 0.2, TRIED = 8, HELPS = 0.75;
/** So often the water beside the piece is told from its home before it is read. */
const FILLS = 12;
/** So long the processor works on the Quantum's states between two pictures, ms. */
const STATES_MS = 4;

/** The state's own kind of picture: all of a number's digits where the card draws into such, and else half of them. (Asked once of each context.) */
const kinds = new WeakMap();
const softKind = (gl) => ({ internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT });
function stateKind(gl) {
  if (!kinds.has(gl)) kinds.set(gl, gl.getExtension?.('EXT_color_buffer_float') ? { internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT } : (gl.getExtension?.('EXT_color_buffer_half_float'), softKind(gl)));
  return kinds.get(gl);
}

/** The programs that fields are worked out with, by name (pixel-print.js, `wants`): the steps draw into the state's kind of picture, and so do two that go on from one another; what is read off it goes into two of half the digits. */
const PROGRAMS = { ...STEPS_FS, ...READ_FS };
const into = (name) => (name in STEPS_FS || name === 'move' || name === 'crest' ? stateKind : (gl) => [softKind(gl), softKind(gl)]);
/** Which of them each way of working needs, and how many passes a step of it has. */
const NEEDS = { plain: ['plain', 'soft', 'move'], crystal: ['ahead', 'grow', 'wall', 'soft', 'move'], pool: ['swell', 'wall', 'power', 'crest', 'bend', 'spread', 'move'], states: [] };
const PASSES_OF = { plain: 1, crystal: 4, pool: 2 };
/** The least power of two that is no less than n. The last of the smaller copies of a picture with such sides is its mean; of any other a card takes them from a part of it. On an M4 the last copy of 122 by 122 came from a few texels beside the middle: where the Pool's water is low there all of it was taken for low, and its light was a thicket. */
const twosOf = (n) => 2 ** Math.ceil(Math.log2(n));

/**
 * The fields on the context `gl`.
 *   wants(set)     the programs that it has not got yet for this set; have(names, programs): they are made
 *   take(set)      the piece, the law, the equation and the numbers of the set (fields.js): what has changed of them is told to the card, and a field that is there goes on where it can
 *   step(how)      the steps of one picture
 *   isForming()    whether steps are left; bind(units): its pictures on the card's units, for the print to read; told(): for the tests and the console
 */
export function createField(gl) {
  const P = {}, vao = gl.createVertexArray(), state = stateKind(gl), soft = softKind(gl), isWhole = state.internal === gl.RGBA32F;
  let T = null, set = null, left = 0, taken = 0, since = 0, ease = 1, pace = null, isSoft = false, deep = null, stamp = '', starts = '', states = null, owed = 0, born = null, piece = null, of = '';      // (deep: how deep the Pool's floor lay when its light was asked how far it is spread. of: the equation that it has. The loop's set is one object, and says another as soon as it is pressed)

  const table = (data, w, h, internal = gl.RGBA32F, format = gl.RGBA) => { const tex = gl.createTexture(); bindTex2D(gl, tex, 0); gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, gl.FLOAT, data); setTexParams(gl, gl.TEXTURE_2D, gl.NEAREST, gl.NEAREST, gl.CLAMP_TO_EDGE); return tex; };
  function target(w, h, kind, count, filter) {
    const near = filter === gl.NEAREST ? gl.NEAREST : gl.LINEAR, tex = Array.from({ length: count }, () => createTex2D(gl, w, h, kind.internal, kind.format, kind.type, filter, gl.CLAMP_TO_EDGE, near)), fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    tex.forEach((one, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, one, 0));
    if (count > 1) gl.drawBuffers(tex.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, tex, w, h };
  }
  const drop = (t) => { if (!t) return; safeDel(gl, 'deleteFramebuffer', t.fbo); for (const one of t.tex) safeDel(gl, 'deleteTexture', one); };
  const pair = (...how) => ({ read: target(...how), write: target(...how), swap() { const t = this.read; this.read = this.write; this.write = t; } });
  const dropPair = (p) => { if (p) { drop(p.read); drop(p.write); } };

  /** One pass with the program `name` over all of the target `to`: `tell` says what differs from its last, and `tellOnce` what stays as it is for a whole run of steps, with the first (`toldTo`). */
  let toldTo = new Set();
  function pass(name, to, tell) {
    const { prog, u } = P[name];
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.fbo); gl.viewport(0, 0, to.w, to.h);
    gl.useProgram(prog);
    if (!toldTo.has(name)) { tellOnce(u); toldTo.add(name); }
    tell?.(u);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  // (what a pass reads stands on units of its own: the grid 0, the state 1, the kinds 2, the pins 3, what the state goes by 4, and how strong the water's waves are and how much of them stands 5 and 6)
  function tellOnce(u) {
    const { x0, y0, dx } = T.grid;
    gl.uniform4f(u.uGrid, x0, y0, dx, set.kind === 'H' ? -1 : set.kind === 'S' ? 1 : 0);
    gl.uniform1i(u.uMap, 0); gl.uniform1i(u.uState, 1); gl.uniform1i(u.uKinds, 2); gl.uniform1i(u.uPins, 3); gl.uniform1i(u.uOther, 4); gl.uniform1i(u.uPower, 5); gl.uniform1i(u.uSquares, 6);
    gl.uniform3i(u.uTiles, T.w, set.tiles, set.ways); gl.uniform1i(u.uBacks, set.ways / set.sides); gl.uniform1i(u.uWaters, set.waters ?? 1); gl.uniform4fv(u.uNum, set.num); gl.uniform1f(u.uDt, set.dt); gl.uniform1f(u.uWaves, 1 / set.wave);
  }
  /** A run of passes: nothing of the page's own drawing in its way, and the tables on their units. */
  function begin() {
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.bindVertexArray(vao);
    bindTex2D(gl, T.map, 0); bindTex2D(gl, T.kinds, 2); bindTex2D(gl, T.pins, 3);
    toldTo = new Set();
  }
  const end = () => { gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE0); };
  const put = (tex, w, h, data) => { bindTex2D(gl, tex, 0); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.FLOAT, data); };

  /** The law: what each kind of copy costs, and which a kind becomes over a wall. */
  function tellLaw(piece) {
    const { N, mul, lat } = piece, times = new Float32Array(N * (N + 2));
    for (let v = 0; v < N; v++) for (let w = 0; w < N; w++) times[N * v + w] = mul[v * N + w];
    if (lat) { lat.pa.forEach((v, i) => { times[N * N + i] = v; }); lat.pb.forEach((v, i) => { times[N * (N + 1) + i] = v; }); }
    if (T.kinds) { safeDel(gl, 'deleteTexture', T.kinds); safeDel(gl, 'deleteTexture', T.times); }
    T.kinds = table(kindRows(piece), KIND_ROW, N); T.times = table(times, N, N + 2, gl.R32F, gl.RED);
  }

  /** A new grid. What stood on the last one is laid over at the same places of the chart, where the set goes on from it; else the fields begin (field-start.js), by the set's own word or by one made here, where it was made to go on and there is nothing to go on from. */
  function tellGrid(next, goesOn) {
    const { grid, tiles, ways, by } = next, first = goesOn || next.begin?.start !== null ? next.begin : next.make(grid, true), { w, h } = grid, was = T, W = w * tiles * ways, S = w * next.shows, isWater = by === 'pool', pins = first?.pins;
    T = {
      w, h, grid, state: by === 'states' ? null : pair(W, h, state, 1, gl.NEAREST), other: by === 'crystal' ? pair(W, h, state, 1, gl.NEAREST) : null, soft: target(S, h, soft, 2, gl.LINEAR),
      power: isWater ? target(twosOf(w), twosOf(h), soft, 2, gl.LINEAR_MIPMAP_NEAREST) : null, crest: isWater ? pair(S, h, state, 1, gl.NEAREST) : null,
      map: table(grid.map, w, h), pins: table(pins ?? new Float32Array(4), pins ? W : 1, pins ? h : 1), kinds: was?.kinds ?? null, times: was?.times ?? null,
    };
    if (goesOn && was) {
      begin();
      for (const it of ['state', 'other']) if (T[it]) { bindTex2D(gl, was[it].read.tex[0], 1); pass('move', T[it].read, (u) => { gl.uniform4f(u.uFrom, was.grid.x0, was.grid.y0, was.grid.dx, 0); gl.uniform2i(u.uWide, w, was.w); }); }
    } else if (T.state) put(T.state.read.tex[0], W, h, first.start);
    if (was) { for (const it of [was.state, was.other, was.crest]) dropPair(it); drop(was.soft); drop(was.power); safeDel(gl, 'deleteTexture', was.map); safeDel(gl, 'deleteTexture', was.pins); }
  }

  function take(next) {
    const isOther = stamp !== next.stamp, its = next.its ?? next.piece;
    if (!isOther && piece === its) { set = next; born = next.born; return; }
    // (a slider moved before the equation that was pressed last had its programs made a set that goes on from one the card never saw: the Crystal grew out of the Pool's water, or the picture stood for good)
    const goesOn = !!T && born === next.born, isSame = goesOn && next.starts === starts && T.w === next.grid.w && T.h === next.grid.h, from = states && goesOn ? { at: states.at, grid: T.grid } : null;
    set = next;
    if (!isSame) tellGrid(next, goesOn);
    // (the same piece under the same law, with other names for its walls and its copies: after a cut)
    else if (piece !== its) { put(T.map, T.w, T.h, next.grid.map); T.grid = next.grid; }
    if (piece !== its) tellLaw(its);
    if (isOther || !isSame) {
      states = next.states?.(next.grid, from) ?? null; owed = 0;
      left = states ? 1 : goesOn ? Math.max(Math.min(left, next.forms), next.heals) : next.forms;
      if (!goesOn) { since = 0; pace = null; if (next.by === 'crystal') { begin(); wallPass('state'); } }
      isSoft = false;
    }
    stamp = next.stamp; starts = next.starts; born = next.born; piece = its; of = next.equation;
    end();
  }

  /** Beside the piece a state, or what it goes by, is told from its home by a pass of its own: with that a step late some surfaces blew up. */
  function wallPass(what) { bindTex2D(gl, T[what].read.tex[0], 1); pass('wall', T[what].write); T[what].swap(); }
  const both = () => { bindTex2D(gl, T.state.read.tex[0], 1); bindTex2D(gl, T.other.read.tex[0], 4); };
  const STEP = {
    plain(dt) { bindTex2D(gl, T.state.read.tex[0], 1); pass('plain', T.state.write, dt === set.dt ? null : (u) => gl.uniform1f(u.uDt, dt)); T.state.swap(); },
    crystal() { both(); pass('ahead', T.other.write); T.other.swap(); wallPass('other'); both(); pass('grow', T.state.write); T.state.swap(); wallPass('state'); },
    // (the stir comes on within one round of the waves)
    pool() { const x = Math.min(1, since / set.rounds); bindTex2D(gl, T.state.read.tex[0], 1); pass('swell', T.state.write, (u) => gl.uniform1f(u.uDt, x * x * (3 - 2 * x))); T.state.swap(); wallPass('state'); },
  };
  function run(n, dt = set.dt) {
    begin();
    for (let i = 0; i < n; i++, taken++, since++) STEP[set.by](dt);
    isSoft = false;
    end();
  }
  /** What the picture reads. */
  function soften() {
    const isWater = set.by === 'pool';
    if (isSoft && !(isWater && deep !== set.extra[0])) return;
    const isSame = isSoft;
    isSoft = true;
    if (states) { states.picture(); put(T.soft.tex[0], T.soft.w, T.h, states.at); end(); return; }
    begin();
    bindTex2D(gl, T.state.read.tex[0], 1);
    if (isWater && !isSame) {
      pass('power', T.power);
      T.power.tex.forEach((tex, i) => { bindTex2D(gl, tex, 5 + i); gl.generateMipmap(gl.TEXTURE_2D); });
      pass('crest', T.crest.write); T.crest.swap();
      // (how it bends beside a wall is told by what lies over that, and by the second slope a hair is much: there it is what it is at home, to the last)
      for (let i = 0; i < FILLS; i++) { bindTex2D(gl, T.crest.read.tex[0], 1); pass('wall', T.crest.write, (u) => { gl.uniform3i(u.uTiles, T.w, set.tiles, set.sides); gl.uniform1i(u.uBacks, 1); gl.uniform4fv(u.uNum, set.num.map((v, k) => (k === 7 ? -0.8 : v))); }); T.crest.swap(); }
      bindTex2D(gl, T.crest.read.tex[0], 1); pass('bend', T.soft);
    } else if (!isWater) pass('soft', T.soft);
    // (and how far its light is spread then: in the pictures that had how strong the waves are, which nothing asks for any more)
    if (isWater) {
      deep = set.extra[0];
      bindTex2D(gl, T.soft.tex[0], 1); bindTex2D(gl, T.soft.tex[1], 4);
      pass('spread', T.power, (u) => { gl.uniform2i(u.uLit, set.used, set.piece.beats); gl.uniform2f(u.uExtra, deep, 0); });
      bindTex2D(gl, T.power.tex[0], 5); gl.generateMipmap(gl.TEXTURE_2D);
    }
    end();
  }
  /** So many steps go into this picture, `sec` after the last. */
  function stepsNow(sec, { passes, texels }) {
    // (pace: how long pictures took with nearly all of the steps, and with the fewest, in the mean of `n`)
    pace ??= { all: sec, few: 0, n: 0, isOurs: true };
    if (ease > 0.7) pace.all += 0.3 * (sec - pace.all);
    if (ease === LEAST && sec > LATE) { pace.few += (sec - pace.few) / ++pace.n; if (pace.n >= TRIED && pace.few > HELPS * pace.all) pace.isOurs = false; } else pace.n = pace.few = 0;
    ease = pace.isOurs ? clamp(ease * (sec > LATE ? 0.8 : 1.05), LEAST, 1) : 1;
    return Math.max(1, Math.floor(ease * Math.min(passes, texels / (T.w * T.h * set.tiles * set.ways)) / PASSES_OF[set.by]));
  }

  return {
    wants: (next) => NEEDS[next.by].filter((name) => !P[name]).map((name) => ({ name, spec: [QUAD_VS, PROGRAMS[name], { label: `field-${name}` }], into: into(name) })),
    have(names, made) { names.forEach((name, i) => { P[name] = made[i]; }); },
    take,
    /** The steps of one picture: `whole`, all that are left, for a still; `goesOn`, those of a picture that the page draws in its turn, `sec` after the last; neither: the picture drawn once more. `room`: what a card has for them (plan-waves.js). */
    step({ whole = false, goesOn = false, runs = true, sec = 1 / 60, room = wavesSteps() } = {}) {
      if (states) { if (left > 0 && (whole || goesOn)) { left = states.run(whole ? 1e6 : STATES_MS) ? 0 : 1; taken = states.steps; isSoft = false; } soften(); return; }
      const n = whole ? Math.min(AT_ONCE, left) : goesOn && left > 0 ? Math.min(stepsNow(sec, room), left) : 0;
      if (n > 0) { run(n); left -= n; } else if (goesOn && runs && set.lives > 0) {
        // (it lives on by its own clock, however often the page draws. Half a number's digits do not hold so short a step: then it takes a whole one now and then)
        owed += Math.min(0.1, sec) * set.lives;
        if (isWhole || owed >= set.dt) { const k = Math.max(1, Math.ceil(owed / set.dt)); run(k, owed / k); owed = 0; }
      }
      soften();
    },
    isForming: () => left > 0,
    /** The pictures that the print reads, on the units from `unit` on: the fields, how they slope or bend, the kinds of the copies and their table. */
    bind(u, unit = 0) {
      const { w, h, grid: { x0, y0, dx } } = T, { piece: { N, lat }, kind } = set;
      gl.uniform1i(u.uField, bindTex2D(gl, T.soft.tex[0], unit)); gl.uniform1i(u.uSlope, bindTex2D(gl, T.soft.tex[1], unit + 1));
      gl.uniform1i(u.uKinds, bindTex2D(gl, T.kinds, unit + 2)); gl.uniform1i(u.uTimes, bindTex2D(gl, T.times, unit + 3)); gl.uniform1i(u.uSpread, bindTex2D(gl, (T.power ?? T.soft).tex[0], unit + 4)); gl.uniform1i(u.uRest, bindTex2D(gl, (T.power ?? T.soft).tex[1], unit + 5));
      gl.uniform4f(u.uGrid, x0, y0, dx, kind === 'H' ? -1 : kind === 'S' ? 1 : 0); gl.uniform2f(u.uCells, w, h); gl.uniform1f(u.uAcross, set.shows); gl.uniform1i(u.uKindCount, N);
      if (u.uRound) gl.uniform2i(u.uRound, lat ? lat.pa.length : 0, lat && !lat.frieze ? lat.pb.length : 0);
      gl.activeTexture(gl.TEXTURE0);
    },
    told: () => ({ of, grid: T ? `${T.w}x${T.h}` : '', tiles: set?.tiles ?? 0, ways: set?.ways ?? 0, steps: taken, left: states ? states.of - states.steps : left, ease, isWhole }),
    /** The state as it stands, read back (for the tests and the tools). */
    read() {
      const it = T.state?.read ?? T.soft, out = new Float32Array(4 * it.w * it.h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, it.fbo); if (isTargetWhole(gl)) gl.readPixels(0, 0, it.w, it.h, gl.RGBA, gl.FLOAT, out); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { w: it.w, h: it.h, at: out };
    },
  };
}
