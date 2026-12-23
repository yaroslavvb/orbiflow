// vortex.js — the flow of jets that run forward and backward in time, solved between two ends.
//
// A jet blows by shedding pairs of opposite vortices at its lips. Each vortex is a blob that the flow carries along.
// Every jet has a clock of its own: a forward jet's runs with the film's time t, a backward jet's from the film's end
// down to its start (own time τ = T − t). In its own time every jet does the same thing: it blows, its blobs fly off,
// widen (viscosity) and fade (friction). So a backward jet, seen in the film's time, catches what it is about to have
// blown.
//
// All of them share one flow. In the film's time, with p the forward and q the backward vorticity and U the flow of both,
//
//   p_t + U·∇p = +ν Δp − λ p + jets      known at t = 0, marched forward
//   q_t + U·∇q = −ν Δq + λ q + jets      known at t = T, marched backward
//
// (A film played backward turns every speed and every vortex round and leaves every push as it was: hence + jets twice.)
// Neither can be marched without the other, so each is marched through its own time beside the last film of the other, again
// and again until the films stop changing. With ν = λ = 0 both lines are the same law, Euler's, and only the ends tell
// the two kinds apart.
//
// There is always such a film: no blob can be carried faster than all of them together drive the fluid, so the films that can
// come out of a march lie in a bounded set, and a continuous map of such a set into itself leaves some film where it is
// (Schauder). There may be several, and none of them has to be easy to find.
//
// No DOM here and no clock: Node runs this file for the tests, a worker runs it for the page.

export const TAU = 2 * Math.PI;

/** What the fluid is made of. ν widens a blob and λ is the rate at which it is forgotten, both in the blob's own time.
 *  `push` scales the jets: with nothing to slow it, a puff in the ideal fluid would run three times as far. An ideal fluid
 *  forgets nothing, so its film cannot end as it began. */
export const MEDIA = {
  ideal: { nu: 0, drag: 0, push: 0.4, take: true },
  water: { nu: 5e-4, drag: 0.9, push: 1.25 },
  honey: { nu: 0, drag: 0, push: 1, pinned: true },
};

/** A jet's lips stand this far from its axis; a new blob is this wide. The plane's unit is half the stage, and a jet of
 *  speed 1 blows SPEED of those a second. */
export const LIP = 0.1;
export const CORE = 0.093;
const SPEED = 1.33;
/** Seconds of a jet's own time between two pairs of blobs, and in which a new blob reaches its strength. */
const EVERY = 0.14, RISE = 0.12;

/** How a jet keeps time, by its own clock: how many rounds it blows, the seconds from one to the next and before the first,
 *  and how long each lasts. A take leaves its last part empty, so that the last puff is seen to go somewhere; a loop has its
 *  rounds spread evenly and lets them pass the end. */
export function beat(jet, { T, loop }) {
  const n = Math.max(1, Math.round(jet.rounds ?? 2)), each = (loop ? T : T * 0.8) / n, first = (jet.phase ?? 0) * each;
  return { n, each, first, blow: Math.min(jet.blow ?? 0.9, each * 0.8, loop ? T : T - first - (n - 1) * each) };
}
/** The rounds a jet blows in the film, as [start, end] in its own time. */
export function rounds(jet, setup) {
  const { n, each, first, blow } = beat(jet, setup);
  return Array.from({ length: n }, (_, i) => [first + i * each, first + i * each + blow]);
}

/** A stir is a hand that turns the fluid about a place at one moment of the film. It belongs to neither direction, and
 *  both are turned by it: forward ink is another picture after it, backward ink before it. That is the test of which
 *  way cause runs (Schulman 1999). */
const STIR = 0.2, STIR_TIME = 0.1;
const stirAt = (stir, t, { T, loop }) => {
  let z = t - stir.at;
  if (loop) z -= T * Math.round(z / T);
  z /= STIR_TIME;
  return z * z > 9 ? 0 : (stir.turn ?? 2) * Math.exp(-z * z) / (STIR_TIME * Math.sqrt(Math.PI)) * TAU * STIR * STIR;
};

/** The blobs of all jets of one direction: where each is born, at which half step of its own time, and how it turns. */
function shed(jets, dir, setup) {
  const { T, S, loop } = setup, dt = T / S, every = Math.max(1, Math.round(EVERY / dt)), blobs = [];
  const step = (t) => Math.round(t / dt / every) * every; // so a draft, whose steps are longer, sheds the same blobs at the same moments
  jets.forEach((jet, j) => {
    if (jet.time !== 0 && jet.time !== dir) return;
    const c = Math.cos(jet.angle), s = Math.sin(jet.angle), speed = SPEED * (jet.speed ?? 1) * setup.push;
    for (const [from, to] of rounds(jet, setup)) {
      const a = step(from), pairs = Math.max(1, (step(to) - a) / every);
      // the vorticity that leaves one lip in a second is half the square of the speed
      const turn = 0.5 * speed * speed * (to - from) / pairs;
      for (let i = 0; i < pairs; i++) {
        let at = a + i * every;
        if (at >= S) { if (!loop) continue; at -= S; }
        // seen along the jet, the left lip turns against the clock and the right one with it: between them it runs out
        blobs.push({ j, x: jet.x - s * LIP, y: jet.y + c * LIP, turn, birth: 2 * at });
        blobs.push({ j, x: jet.x + s * LIP, y: jet.y - c * LIP, turn: -turn, birth: 2 * at });
      }
    }
  });
  return blobs;
}

/** One direction: its blobs, and for every half step which of them are there, how strong and how wide. In a loop a blob
 *  outlives the period, so its images of earlier periods stand in the same slice. `turns` and `wides` say the same of the blobs that
 *  are there at a whole step, for that step and the two half steps after it. */
function cast(jets, dir, setup) {
  const { S, T, loop, life } = setup, H = 2 * S, half = T / H, blobs = shed(jets, dir, setup), nb = blobs.length;
  const images = loop ? Math.ceil(life / H) + 1 : 1, n = nb * images, rows = [], births = new Map();
  const wide = (old) => CORE * CORE + 4 * setup.nu * old;
  // a blob grows out of its lip, and in a loop it is let go softly at the end of its life
  const turn = (b, age) => (age < 0 || age > life ? 0 : blobs[b].turn * Math.exp(-setup.drag * age * half) * Math.min(1, age * half / RISE) * (loop ? Math.min(1, (life - age) * half / 0.5) : 1));
  for (let h = 0; h <= H; h++) {
    const here = [], ages = [], who = [], g = [], w = [];
    for (let i = 0; i < n; i++) {
      const b = i % nb, age = h - blobs[b].birth + ((i - b) / nb) * H, strong = turn(b, age);
      if (age >= 0 && age <= life) { here.push(i); ages.push(age); }
      if (strong) { who.push(i); g.push(strong); w.push(wide(age * half)); }
    }
    const later = h % 2 ? [] : [0, 1, 2];
    rows.push({ here: Int32Array.from(here), who: Int32Array.from(who), turn: Float64Array.from(g), wide: Float64Array.from(w),
      turns: later.map((k) => Float64Array.from(here, (i, a) => turn(i % nb, ages[a] + k))), wides: later.map((k) => Float64Array.from(ages, (age) => wide((age + k) * half))) });
  }
  blobs.forEach((b, i) => births.set(b.birth, [...(births.get(b.birth) ?? []), i]));
  return { dir, blobs, nb, n, images, rows, births, size: (H + 1) * n * 2 };
}

/** (1 − e^−q)/q, which every two blobs ask for, from a table: exact to a millionth. */
const FINE = 256, END = 18, TABLE = Float64Array.from({ length: END * FINE + 2 }, (_, i) => (i ? -Math.expm1(-i / FINE) / (i / FINE) : 1));

// A blob rides with the flow averaged over its own width and not with the flow at its middle: the average of one round blob over
// another is the flow of a blob as wide as both together. So two blobs push each other equally, however wide they are.

/** Add to `out` what the blobs `here` do to each other at the places X. */
function among(out, X, here, turn, wide) {
  const by = 1 / TAU;
  for (let a = 1; a < here.length; a++) {
    const i = 2 * here[a], x = X[i], y = X[i + 1], g = turn[a] * by, w0 = wide[a];
    let u = 0, v = 0;
    for (let b = 0; b < a; b++) {
      const j = 2 * here[b], dx = x - X[j], dy = y - X[j + 1], w = 1 / (w0 + wide[b]), q = (dx * dx + dy * dy) * w;
      let f = w;
      if (q < END) { const s = q * FINE, k = s | 0, t = TABLE[k]; f *= t + (s - k) * (TABLE[k + 1] - t); } else f /= q;
      const mine = turn[b] * by * f, its = g * f;
      u -= mine * dy; v += mine * dx; out[j] += its * dy; out[j + 1] -= its * dx;
    }
    out[i] += u; out[i + 1] += v;
  }
}
/** Add to `out` what other blobs, at Q from `at` on, do to the blobs `here`. */
function from(out, X, here, wide, Q, at, who, turn, felt, more, by) {
  const m = who.length;
  for (let a = 0; a < here.length; a++) {
    const i = 2 * here[a], x = X[i], y = X[i + 1], w0 = wide[a] + more;
    let u = 0, v = 0;
    for (let b = 0; b < m; b++) {
      const j = at + 2 * who[b], dx = x - Q[j], dy = y - Q[j + 1], w = 1 / (w0 + felt[b]), q = (dx * dx + dy * dy) * w;
      let f = turn[b] * w;
      if (q < END) { const s = q * FINE, k = s | 0, t = TABLE[k]; f *= t + (s - k) * (TABLE[k + 1] - t); } else f /= q;
      u -= f * dy; v += f * dx;
    }
    out[i] += by * u; out[i + 1] += by * v;
  }
}

/** March one side through its own time beside a film of the other (null: alone), by the classic fourth-order step. `film` holds its
 *  last film, half steps and all, and `into` takes the new one. */
function march(side, film, into, other, films, blur, setup) {
  const { S, T, loop } = setup, H = 2 * S, dt = T / S, { n, nb } = side, wide = 2 * n;
  const X = new Float64Array(wide), P = new Float64Array(wide), [a, b, c, d] = [0, 1, 2, 3].map(() => new Float64Array(wide));
  if (loop) for (let i = 2 * nb; i < wide; i++) X[i] = film[H * wide + i - 2 * nb]; // every image is a period older
  const flow = (Q, begun, k, out) => { // k half steps after `begun`, for the blobs that were there then
    const h = begun + k, { here, turns, wides } = side.rows[begun];
    out.fill(0);
    among(out, Q, here, turns[k], wides[k]);
    // the other side is met at the mirrored moment, turning the other way
    if (other?.n) { const r = other.rows[H - h]; from(out, Q, here, wides[k], films, (H - h) * 2 * other.n, r.who, r.turn, r.wide, blur * blur, -1 / TAU); }
    for (const hand of setup.stirs) {
      const g = stirAt(hand, side.dir > 0 ? h * dt / 2 : T - h * dt / 2, setup);
      if (g) from(out, Q, here, wides[k], [hand.x, hand.y], 0, [0], [g], [STIR * STIR], 0, side.dir / TAU);
    }
  };
  for (let h = 0; h <= H; h += 2) {
    for (const i of side.births.get(h) ?? []) { X[2 * i] = side.blobs[i].x; X[2 * i + 1] = side.blobs[i].y; }
    into.set(X, h * wide);
    if (h === H) break;
    const { here } = side.rows[h], probe = (v, s) => { P.set(X); for (const i of here) { P[2 * i] += s * v[2 * i]; P[2 * i + 1] += s * v[2 * i + 1]; } };
    flow(X, h, 0, a); probe(a, dt / 2);
    flow(P, h, 1, b); probe(b, dt / 2);
    flow(P, h, 1, c); probe(c, dt);
    flow(P, h, 2, d);
    const mid = (h + 1) * wide;
    into.set(X, mid);
    for (const i of here) for (let e = 2 * i; e < 2 * i + 2; e++) {
      into[mid + e] = X[e] + dt * (5 * a[e] + 4 * b[e] + 4 * c[e] - d[e]) / 24;
      X[e] += dt * (a[e] + 2 * b[e] + 2 * c[e] + d[e]) / 6;
    }
  }
}

/** Solve A y = b for a few unknowns, by elimination. */
function eliminate(A, b) {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
    if (!A[i][i]) return null;
    for (let r = i + 1; r < n; r++) { const c = A[r][i] / A[i][i]; for (let q = i; q < n; q++) A[r][q] -= c * A[i][q]; b[r] -= c * b[i]; }
  }
  for (let i = n - 1; i >= 0; i--) { for (let q = i + 1; q < n; q++) b[i] -= A[i][q] * b[q]; b[i] /= A[i][i]; }
  return b;
}

/** Mix the next guess from the last few, so that their errors cancel best (Anderson's method): plain repetition settles only when a
 *  nudge is not magnified on the way. `counts` lists the numbers that matter and `weight` says how much. What an earlier mixer has
 *  learned about how the two sides answer each other still serves for jets that are nearly the same. */
function mixer(N, counts, weight, memory, learned) {
  const M = counts.length, same = learned?.N === N && learned.M === M, dX = same ? learned.dX : [], dF = same ? learned.dF : [], G = same ? learned.G : [];
  let lastG = null, lastF = null;
  const mix = (x, g) => {
    const f = new Float64Array(M);
    for (let k = 0; k < M; k++) f[k] = (g[counts[k]] - x[counts[k]]) * weight[k];
    if (lastG && memory) {
      const a = new Float32Array(N), b = new Float64Array(M); // moves of the outcome, and of its error
      for (let e = 0; e < N; e++) a[e] = g[e] - lastG[e];
      for (let k = 0; k < M; k++) b[k] = f[k] - lastF[k];
      if (dX.push(a) > memory) { dX.shift(); dF.shift(); G.shift(); for (const row of G) row.shift(); }
      dF.push(b);
      G.push(dF.map((o) => { let s = 0; for (let k = 0; k < M; k++) s += o[k] * b[k]; return s; }));
    }
    lastG = g.slice(); lastF = f;
    const next = g.slice(), m = dF.length;
    if (m) {
      const trace = G.reduce((s, row, i) => s + row[i], 0), A = G.map((_, i) => G.map((__, j) => (i >= j ? G[i][j] : G[j][i]) + (i === j ? 1e-10 * trace : 0)));
      const y = eliminate(A, dF.map((o) => { let s = 0; for (let k = 0; k < M; k++) s += o[k] * f[k]; return s; }));
      if (y) for (let j = 0; j < m; j++) { const c = y[j], a = dX[j]; for (let e = 0; e < N; e++) next[e] -= c * a[e]; }
    }
    return next;
  };
  return Object.assign(mix, { N, M, dX, dF, G });
}

/** Slices of a draft. A finer film is begun with the draft of the same jets, so it is the same film, only finer. */
const DRAFT = 96;
/** Do the jets look the same with time turned round, once they are turned or seen in a mirror? Then so does one of their films. To find
 *  that one both sides have to be treated alike; else one side goes first, which is quicker. */
export function isPaired(jets) {
  const says = (j) => [j.phase ?? 0, j.rounds ?? 2, j.blow ?? 0.9, j.speed ?? 1], same = (a, b) => says(a).every((v, i) => Math.abs(v - says(b)[i]) < 1e-3);
  const [cx, cy] = ['x', 'y'].map((k) => jets.reduce((s, j) => s + j[k], 0) / jets.length), first = jets.find((j) => j.time) ?? jets[0];
  return jets.some((to) => to.time === -first.time && same(first, to) && [1, -1].some((flip) => {
    const turn = to.angle - flip * first.angle, c = Math.cos(turn), s = Math.sin(turn);
    return jets.every((j) => {
      const x = j.x - cx, y = flip * (j.y - cy), u = cx + c * x - s * y, v = cy + s * x + c * y, way = flip * j.angle + turn;
      return jets.some((k) => k.time === -j.time && same(j, k) && Math.hypot(k.x - u, k.y - v) < 1e-3 && Math.cos(k.angle - way) > 1 - 1e-6);
    });
  }));
}

/** How one flow is looked for. A search that has not settled after so many sweeps forgets what it has tried and goes on from its best
 *  guess: of 360 films of random arrangements 245 settled in the first round, 333 in five. The rest are softened until they settle, and from there the search
 *  begins anew: then 340 have one flow, and the others the least of these blurs that settles. */
const SWEEPS = 60, ROUNDS = 5, BLURS = [0.3, 0.2, 0.1, 0];
/** A sweep costs as the square of the number of blobs. A search ends when it has cost so much, after some seconds. */
const COST = 1.2e7;
/** While a jet is dragged a film need not be exact, for the next one is on its way: nothing in it may move farther than this any more. */
const LOOSE = 0.04;

/**
 * Solve the flow of a set of jets.
 * @param {object[]} jets  { x, y, angle, time: 1 | -1 | 0, speed, rounds, phase, blow }; time 0 blows and catches
 * @param {object} choice  { medium, T, slices, loop, stirs: [{ x, y, at, turn }], quick: a hand waits, so be content with a blurred film,
 *                           near: the `end` of a film of nearly the same jets, to begin with, draft: the draft of the same film, where it is at hand,
 *                           tol, nu, drag, push }
 * @returns a film of blobs: for each slice of the film's time the blobs of both kinds, and how the sweeps went. `blur` is 0 where both
 *          kinds ride one flow; where no such film was found, each feels the other through a flow smoothed over that length
 */
export function solve(jets, choice = {}) {
  const kind = MEDIA[choice.medium ?? 'water'], T = choice.T ?? 6, S = Math.round((choice.slices ?? 2 * DRAFT) / 2);
  const setup = { medium: choice.medium ?? 'water', T, S, K: 2 * S, loop: !!choice.loop && !kind.take, stirs: choice.stirs ?? [], nu: choice.nu ?? kind.nu, drag: choice.drag ?? kind.drag, push: choice.push ?? kind.push };
  // in a loop a blob is let go when friction has left a twentieth of it, and after two periods at the latest
  setup.life = setup.loop ? Math.round(Math.min(2, Math.log(20) / Math.max(1e-6, setup.drag) / T) * 2 * S) : 2 * S;
  if (kind.pinned) return honey(jets, setup);

  const fwd = cast(jets, 1, setup), bwd = cast(jets, -1, setup), A = fwd.size, N = A + bwd.size, both = !!(fwd.nb && bwd.nb);
  const sides = [[fwd, 0, A], [bwd, A, N]], record = [];
  // Three ways to sweep: each side beside the last film of the other; the second beside the new film of the first; or that both ways round,
  // and the mean. In the second way, which goes first must not depend on which way time is said to run
  const mark = (dir) => jets.reduce((s, j) => s + (j.time === dir ? 1 + 0.01 * (j.x + 1.7 * j.y + 0.3 * j.angle) : 0), 0);
  if (mark(-1) > mark(1)) sides.reverse();
  const APART = 0, AFTER = 1, BOTH = 2, paired = both && !setup.stirs.length && isPaired(jets), spare = paired ? new Float64Array(N) : null;
  const pass = (films, into, blur, how, line) => line.forEach(([side, a, z], i) => {
    const [other, b, y] = line[1 - i];
    march(side, films.subarray(a, z), into.subarray(a, z), blur === null ? null : other, (i && how ? into : films).subarray(b, y), blur, setup);
  });
  const sweep = (films, into, blur, how) => {
    pass(films, into, blur, how, sides);
    if (how === BOTH) { pass(films, spare, blur, how, [sides[1], sides[0]]); for (let e = 0; e < N; e++) into[e] = (into[e] + spare[e]) / 2; }
  };
  // how much each number of the films matters: a blob that hardly turns the fluid any more does not
  const counts = [], weight = [];
  let most = 0;
  for (const s of [fwd, bwd]) for (const r of s.rows) for (const g of r.turn) most = Math.max(most, Math.abs(g));
  for (const [s, o] of sides) s.rows.forEach((r, h) => { if (h % 2 === 0) r.who.forEach((i, k) => { const w = Math.sqrt(Math.abs(r.turn[k]) / most); if (w > 0.1) for (const e of [0, 1]) { counts.push(o + (h * s.n + i) * 2 + e); weight.push(w); } }); });
  /** Go on from the films x until they stop changing. */
  const settle = (x, blur, limit, how = paired ? APART : AFTER, { tol = choice.tol ?? 1e-3, learned = null } = {}) => {
    const mix = mixer(N, counts, weight, SWEEPS, learned);
    let g = new Float64Array(N), best = null, least = Infinity;
    for (let i = 0; i < limit; i++) {
      sweep(x, g, blur, how);
      let moved = 0;
      for (let k = 0; k < counts.length; k++) if (weight[k] > 0.15) moved = Math.max(moved, Math.abs(g[counts[k]] - x[counts[k]]));
      record.push(moved);
      if (moved < least) { least = moved; best = g.slice(); }
      if (moved < tol) break;
      x = mix(x, g);
    }
    return { x: best, blur, ok: least < tol, mix };
  };

  const draft = S > DRAFT / 2 && !(S % 2) ? choice.draft ?? solve(jets, { ...choice, slices: S }) : null;
  let film = null, turn = (choice.near?.turn ?? 0) + 1;
  if (draft) {
    const x = new Float64Array(N), { films, half } = draft.end;
    for (const [s, a] of sides) for (let h = 0, from = s === fwd ? 0 : half, w = 2 * s.n; h <= 2 * S; h++) for (let e = 0; e < w; e++) {
      const j = from + (h >> 1) * w + e;
      x[a + h * w + e] = h % 2 ? (films[j] + films[j + w]) / 2 : films[j];
    }
    for (const how of paired ? [APART, BOTH, BOTH, AFTER] : [AFTER, AFTER, AFTER]) if (!film?.ok) film = settle(film?.x ?? x, draft.blur, SWEEPS / 2, how);
    record.unshift(...draft.record);
  } else if (choice.near?.films.length === N && choice.near.half === A) {
    const { films, blur, mix: learned } = choice.near, hurry = choice.quick, tol = hurry ? LOOSE : choice.tol;
    film = settle(films, blur, hurry ? 16 : SWEEPS, AFTER, { tol, learned });
    for (let i = BLURS.indexOf(blur) - 1; hurry && i >= 0 && !film.ok; i--) film = settle(films, BLURS[i], 16, AFTER, { tol }); // softened as little as will do
    const less = hurry && film.ok && film.blur && turn % 3 === 0 && settle(film.x, BLURS[BLURS.indexOf(film.blur) + 1], 16, AFTER, { tol }); // and step by step back to one flow
    if (less?.ok) film = less;
  }
  /** What a hand stirs is followed up from the film of the same jets that nobody stirs, as the hand turns harder and harder. From nothing the
   *  search may come to another film, and then the hand would seem to have done all of that. */
  if (!draft && !film?.ok && setup.stirs.length && both) {
    const { stirs } = setup, calm = solve(jets, { ...choice, stirs: [], near: null });
    // a step that takes more than a few sweeps was too long: it may lead elsewhere
    if (calm.settled && !calm.blur) for (let x = calm.end.films, done = 0, step = 1 / 8; done < 1 && step > 1 / 64;) {
      const next = Math.min(1, done + step);
      setup.stirs = stirs.map((s) => ({ ...s, turn: s.turn * next }));
      const more = settle(x, 0, 12, AFTER);
      if (more.ok) { x = more.x; done = next; if (done === 1) film = more; } else step /= 2;
    }
    setup.stirs = stirs;
  }
  if (!draft && !film?.ok) {
    // first each side alone: once through a take, and through as many periods of a loop as a blob lives
    let x = new Float64Array(N), g = new Float64Array(N);
    for (let i = 0; i < (setup.loop ? Math.max(fwd.images, bwd.images) : 1); i++) { sweep(x, g, null, APART); [x, g] = [g, x]; }
    let left = Math.max(2, Math.min(2 * ROUNDS + 2, Math.round(COST / (fwd.nb + bwd.nb) ** 2 / SWEEPS))); // rounds that may still be made
    const ways = [...(paired ? [APART, BOTH, BOTH] : []), ...Array(ROUNDS).fill(AFTER)];
    const seek = (x, keep) => { let f = null; for (const how of ways) if (!f?.ok && (!f || left > keep)) { f = settle(f?.x ?? x, 0, SWEEPS, how); left -= how === BOTH ? 2 : 1; } return f; };
    if (!N || (!both && !setup.loop)) film = { x, blur: 0, ok: true };
    else {
      film = choice.quick ? settle(x, 0, choice.near ? SWEEPS / 3 : SWEEPS) : seek(x, Math.ceil(0.4 * left));
      if (!film.ok && both) {
        let soft = settle(x, BLURS[0], SWEEPS);
        const less = soft.ok && settle(soft.x, BLURS[1], SWEEPS);
        if (less.ok) soft = less;
        const sharp = soft.ok && !choice.quick && left > 0 && seek(soft.x, 0);
        if (sharp.ok) film = sharp; else if (soft.ok) film = soft;
      }
    }
  }
  const films = film.x, { K } = setup;
  return pack({ setup, record, blur: film.blur, settled: film.ok && draft?.settled !== false, end: draft?.end ?? { films, half: A, blur: film.blur, turn, mix: film.mix } }, (m, put) => {
    for (const [s, at, row, sign] of [[fwd, m * fwd.n * 2, fwd.rows[m], 1], [bwd, A + (K - m) * bwd.n * 2, bwd.rows[K - m], -1]]) {
      row.who.forEach((i, k) => put(sign, films[at + 2 * i], films[at + 2 * i + 1], sign * row.turn[k], 1 / row.wide[k]));
    }
  });
}

/** Put a film into one table, a row for each slice of the film's time: first how many blobs run forward, how many run
 *  either way, and how many hands stir; then (x, y, turn, 1/width²) of each, in that order. A worker hands it over whole. */
function pack(film, each) {
  const rows = [];
  let wide = 1;
  for (let m = 0; m <= film.setup.K; m++) {
    const kinds = { 1: [], '-1': [] }, hands = [], { stirs = [], T, K } = film.setup;
    each(m, (dir, ...blob) => kinds[dir].push(...blob));
    for (const hand of stirs) { const g = stirAt(hand, m * T / K, film.setup); if (g) hands.push(hand.x, hand.y, g, 1 / (STIR * STIR)); }
    rows.push([kinds[1].length / 4, (kinds[1].length + kinds[-1].length) / 4, hands.length / 4, 0, ...kinds[1], ...kinds[-1], ...hands]);
    wide = Math.max(wide, rows[m].length / 4);
  }
  const table = new Float32Array(wide * 4 * rows.length);
  rows.forEach((r, m) => table.set(r, m * wide * 4));
  return { ...film, wide, table };
}

/** The blobs of one slice: { forward: how many run forward, blobs: (x, y, turn, 1/width²) of all, hands: of the stirs }. */
export function sliceOf(film, m) {
  const at = m * film.wide * 4, a = at + 4 + 4 * film.table[at + 1];
  return { forward: film.table[at], blobs: film.table.subarray(at + 4, a), hands: film.table.subarray(a, a + 4 * film.table[at + 2]) };
}

/** Honey: the flow is there only while a jet pushes, and follows the push at once. A push is felt far and wide, falling
 *  off as slowly as a logarithm, so a jet is a nest of vortex pairs pinned at its mouth, each twice as large as the last.
 *  There is nothing to solve: the flow is a sum, and a backward jet pulls where a forward one pushes. */
const NEST = [1.3, 2.3, 4, 7];
function honey(jets, setup) {
  const { T, K } = setup;
  return pack({ setup, record: [], blur: 0, settled: true }, (m, put) => {
    const t = m * T / K;
    for (const dir of [1, -1]) for (const jet of jets) {
      if (jet.time !== 0 && jet.time !== dir) continue;
      const own = dir > 0 ? t : T - t, c = Math.cos(jet.angle), s = Math.sin(jet.angle);
      let push = 0;
      for (const [a, b] of rounds(jet, setup)) for (const shift of setup.loop ? [0, T] : [0]) {
        const z = (own + shift - a) / (b - a);
        if (z > 0 && z < 1) push += Math.sin(Math.PI * z) ** 2;
      }
      if (push < 1e-4) continue;
      for (const size of NEST) {
        // a pair this large, turning this fast, runs at the same speed between its two halves whatever its size
        const g = dir * push * 1.15 * SPEED * LIP * size * (jet.speed ?? 1) * setup.push, w = 1 / (CORE * size) ** 2, d = LIP * size;
        put(dir, jet.x - s * d, jet.y + c * d, g, w);
        put(dir, jet.x + s * d, jet.y - c * d, -g, w);
      }
    }
  });
}

/** The flow at a place in one slice: [what carries forward ink, what carries backward ink], each [u, v]: the same where nothing is blurred. */
export function flowAt(film, m, x, y) {
  const { blobs, forward, hands } = sliceOf(film, m), s2 = film.blur ** 2, out = [[0, 0], [0, 0]];
  const put = (side, from, i, w) => {
    const dx = x - from[i], dy = y - from[i + 1], r2 = dx * dx + dy * dy, q = r2 * w, f = (q < 1e-6 ? w : (1 - Math.exp(-q)) / r2) * from[i + 2] / TAU;
    out[side][0] -= f * dy; out[side][1] += f * dx;
  };
  for (let i = 0; i < blobs.length; i += 4) {
    const ahead = i < 4 * forward;
    put(ahead ? 0 : 1, blobs, i, blobs[i + 3]);
    put(ahead ? 1 : 0, blobs, i, s2 ? 1 / (1 / blobs[i + 3] + s2) : blobs[i + 3]);
  }
  for (let i = 0; i < hands.length; i += 4) for (const side of [0, 1]) put(side, hands, i, hands[i + 3]);
  return out;
}
