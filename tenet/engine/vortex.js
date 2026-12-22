// vortex.js — the flow of jets that run forward and backward in time, solved between two ends.
//
// A jet blows by shedding pairs of opposite vortices at its lips. Each vortex is a blob that the flow carries along.
// Every jet has a clock of its own: a forward jet's runs with the film's time t, a backward jet's from the film's end
// down to its start (own time τ = T − t). In its own time every jet does the same thing: it blows, its blobs fly off,
// widen (viscosity) and fade (friction). So a backward jet, seen in the film's time, catches what it is about to have
// blown.
//
// The two kinds share one set of equations. In the film's time, with p the forward and q the backward vorticity,
//
//   p_t + U·∇p = +ν Δp − λ p + jets      known at t = 0, marched forward
//   q_t + V·∇q = −ν Δq + λ q + jets      known at t = T, marched backward
//
// where U is p's own flow and what it feels of q's, V the other way round. (A film played backward turns every speed and
// every vortex round and leaves every push as it was: hence + jets twice.) Neither can be marched without the other, so
// each is marched through its own time beside the last film of the other, again and again until the films stop changing.
// Plain repetition settles only when a nudge is not magnified on the way, so each new guess is mixed from the last few
// (Anderson's method). With ν = λ = 0 both lines are the same law, Euler's, and only the ends tell the two kinds apart.
//
// No DOM here and no clock: Node runs this file for the tests, a worker runs it for the page.

export const TAU = 2 * Math.PI;

/** What the fluid is made of. ν widens a blob and λ is the rate at which it is forgotten, both in the blob's own time.
 *  `push` scales the jets: with nothing to slow it, a puff in the ideal fluid would run three times as far. The two kinds
 *  feel each other through a flow smoothed over the length `soft`: without it they collide too sharply for the two
 *  directions to agree on one film. A loop has to forget faster than a take, or it never comes back to where it was. */
export const MEDIA = {
  ideal: { nu: 0, drag: 0, push: 0.65, soft: 0.48, take: true },
  water: { nu: 5e-4, drag: 0.5, push: 1.1, soft: 0.45, loop: { drag: 0.9, push: 1.25 } },
  honey: { nu: 0, drag: 0, push: 1, soft: 0, pinned: true },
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
 *  outlives the period, so its images of earlier periods stand in the same slice. */
function cast(jets, dir, setup) {
  const { S, T, loop, life } = setup, H = 2 * S, half = T / H, blobs = shed(jets, dir, setup), nb = blobs.length;
  const images = loop ? Math.ceil(life / H) + 1 : 1, n = nb * images, rows = [];
  for (let h = 0; h <= H; h++) {
    const who = [], turn = [], wide = [], felt = [], here = [], own = [];
    for (let i = 0; i < n; i++) {
      const b = i % nb, age = h - blobs[b].birth + ((i - b) / nb) * H;
      if (age < 0 || age > life) continue;
      // a blob grows out of its lip, and in a loop it is let go softly at the end of its life
      const old = age * half, g = blobs[b].turn * Math.exp(-setup.drag * old) * Math.min(1, old / RISE) * (loop ? Math.min(1, (life - age) * half / 0.5) : 1);
      const w2 = CORE * CORE + 4 * setup.nu * old;
      here.push(i); own.push(w2);
      if (!g) continue;
      who.push(i); turn.push(g); wide.push(w2); felt.push(w2 + setup.soft * setup.soft);
    }
    rows.push({ here: Int32Array.from(here), own: Float64Array.from(own), who: Int32Array.from(who), turn: Float64Array.from(turn), wide: Float64Array.from(wide), felt: Float64Array.from(felt) });
  }
  return { dir, blobs, nb, n, images, rows, size: (H + 1) * n * 2 };
}

/** Add to `out` the flow of the blobs of one row at the blobs of `here`. A blob rides with the flow averaged over its own
 *  width, `own` squared, and not with the flow at its middle: the average of one round blob over another is the flow of a
 *  blob as wide as both together. So two blobs push each other equally, however wide they are. */
function add(out, P, { here, own }, more, Q, at, row, wide, by) {
  const { who, turn } = row, m = who.length;
  for (let a = 0; a < here.length; a++) {
    const i = 2 * here[a], x = P[i], y = P[i + 1], mine = own[a] + more;
    let u = 0, v = 0;
    for (let k = 0; k < m; k++) {
      const j = at + 2 * who[k], dx = x - Q[j], dy = y - Q[j + 1], r2 = dx * dx + dy * dy, w = 1 / (wide[k] + mine), q = r2 * w;
      const f = q > 18 ? turn[k] / r2 : q < 1e-6 ? turn[k] * w : turn[k] * (1 - Math.exp(-q)) / r2;
      u -= f * dy; v += f * dx;
    }
    out[i] += by * u; out[i + 1] += by * v;
  }
}

/** March one side through its own time beside a film of the other (`other` at offset `from` of `films`), by the classic
 *  fourth-order step, and write its film, half steps and all, into `into` at `to`. */
function march(side, to, into, other, from, films, feel, setup, begin) {
  const { S, T, loop } = setup, H = 2 * S, dt = T / S, { n, nb } = side, wide = 2 * n;
  const X = new Float64Array(wide), P = new Float64Array(wide), k = [0, 1, 2, 3].map(() => new Float64Array(wide));
  if (begin) X.set(begin);
  if (loop) for (let i = 2 * nb; i < wide; i++) X[i] = films[to + H * wide + i - 2 * nb]; // every image is a period older
  const births = new Map();
  side.blobs.forEach((b, i) => births.set(b.birth, [...(births.get(b.birth) ?? []), i]));
  const flow = (Q, begun, h, out) => { // at half step h, for the blobs that were there at begun
    const row = side.rows[begun], more = 2 * setup.nu * dt * (h - begun);
    out.fill(0);
    add(out, Q, row, more, Q, 0, side.rows[h], side.rows[h].wide, 1 / TAU);
    // the other side is met at the mirrored moment, turning the other way
    if (feel && other.n) add(out, Q, row, more, films, from + (H - h) * 2 * other.n, other.rows[H - h], other.rows[H - h].felt, -feel / TAU);
    for (const hand of setup.stirs) {
      const g = stirAt(hand, side.dir > 0 ? h * dt / 2 : T - h * dt / 2, setup);
      if (g) add(out, Q, row, more, [hand.x, hand.y], 0, { who: [0], turn: [g] }, [STIR * STIR], side.dir / TAU);
    }
  };
  for (let h = 0; h <= H; h += 2) {
    for (const i of births.get(h) ?? []) { X[2 * i] = side.blobs[i].x; X[2 * i + 1] = side.blobs[i].y; }
    into.set(X, to + h * wide);
    if (h === H) break;
    const { here } = side.rows[h], [a, b, c, d] = k;
    const probe = (v, s) => { P.set(X); for (const i of here) { P[2 * i] += s * v[2 * i]; P[2 * i + 1] += s * v[2 * i + 1]; } };
    flow(X, h, h, a); probe(a, dt / 2);
    flow(P, h, h + 1, b); probe(b, dt / 2);
    flow(P, h, h + 1, c); probe(c, dt);
    flow(P, h, h + 2, d);
    const mid = to + (h + 1) * wide;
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

/**
 * Solve the flow of a set of jets.
 * @param {object[]} jets  { x, y, angle, time: 1 | -1 | 0, speed, rounds, phase, blow }; time 0 blows and catches
 * @param {object} choice  { medium, T, slices, loop, feel: [how much forward feels backward, and backward forward],
 *                           stirs: [{ x, y, at, turn }], soft, sweeps, tol, memory, nu, drag, push, onSweep }
 * @returns a film of blobs: for each slice of the film's time the blobs of both kinds, and how the sweeps went
 */
export function solve(jets, choice = {}) {
  const kind = MEDIA[choice.medium ?? 'water'], loop = !!choice.loop && !kind.take, medium = { ...kind, ...(loop ? kind.loop : {}) };
  const T = choice.T ?? 6, S = Math.round((choice.slices ?? 192) / 2);
  const setup = {
    medium: choice.medium ?? 'water', T, S, K: 2 * S, loop, feel: choice.feel ?? [1, 1], stirs: choice.stirs ?? [],
    nu: choice.nu ?? medium.nu, drag: choice.drag ?? medium.drag, push: choice.push ?? medium.push, soft: choice.soft ?? medium.soft,
  };
  // in a loop a blob is let go when friction has left a twentieth of it, and after two periods at the latest
  setup.life = setup.loop ? Math.round(Math.min(2, Math.log(20) / Math.max(1e-6, setup.drag) / T) * 2 * S) : 2 * S;
  if (medium.pinned) return honey(jets, setup);

  const fwd = cast(jets, 1, setup), bwd = cast(jets, -1, setup), A = fwd.size, N = A + bwd.size, [fa, fb] = setup.feel;
  const sweep = (films, into, a, b) => { march(fwd, 0, into, bwd, A, films, a, setup); march(bwd, A, into, fwd, 0, films, b, setup); };
  // how much each number of the films matters: a blob that no longer turns the fluid does not
  const weight = new Float64Array(N);
  let most = 0;
  for (const s of [fwd, bwd]) for (const r of s.rows) for (const g of r.turn) most = Math.max(most, Math.abs(g));
  for (const [s, o] of [[fwd, 0], [bwd, A]]) s.rows.forEach((r, h) => r.who.forEach((i, k) => {
    const e = o + (h * s.n + i) * 2;
    weight[e] = weight[e + 1] = Math.sqrt(Math.abs(r.turn[k]) / most);
  }));
  const far = (g, x) => { let w = 0; for (let e = 0; e < N; e++) if (weight[e] > 0.15) w = Math.max(w, Math.abs(g[e] - x[e])); return w; };

  let x = new Float64Array(N), g = new Float64Array(N);
  // first each side alone: once through a take, and through as many periods of a loop as a blob lives
  for (let i = 0; i < (setup.loop ? Math.max(fwd.images, bwd.images) : 1); i++) { sweep(x, g, 0, 0); [x, g] = [g, x]; }
  const record = [], tol = choice.tol ?? 1e-3, memory = choice.memory ?? 6, limit = choice.sweeps ?? 24;
  const alone = !setup.loop && !(fa && bwd.nb && fwd.nb) && !(fb && fwd.nb && bwd.nb);
  let dX = [], dF = [], lastX = null, lastF = null, best = null, bestAt = Infinity;
  while (!alone && N && record.length < limit) {
    sweep(x, g, fa, fb);
    const moved = far(g, x);
    record.push(moved);
    choice.onSweep?.(record);
    if (moved < bestAt) { bestAt = moved; best = g.slice(); }
    if (moved < tol) break;
    const f = new Float64Array(N);
    for (let e = 0; e < N; e++) f[e] = (g[e] - x[e]) * weight[e];
    if (lastX && memory) {
      const a = new Float64Array(N), b = new Float64Array(N);
      for (let e = 0; e < N; e++) { a[e] = g[e] - lastX[e]; b[e] = f[e] - lastF[e]; } // moves of the outcome, and of its error
      dX.push(a); dF.push(b);
      if (dX.length > memory) { dX.shift(); dF.shift(); }
    }
    lastX = g.slice(); lastF = f;
    const next = g.slice(), m = dF.length;
    if (m) {
      const M = [], r = [];
      for (let i = 0; i < m; i++) {
        M.push(new Float64Array(m));
        for (let j = 0; j <= i; j++) { let s = 0; for (let e = 0; e < N; e++) s += dF[i][e] * dF[j][e]; M[i][j] = M[j][i] = s; }
        let s = 0; for (let e = 0; e < N; e++) s += dF[i][e] * f[e];
        r.push(s);
      }
      const trace = M.reduce((s, row, i) => s + row[i], 0);
      for (let i = 0; i < m; i++) M[i][i] += 1e-10 * trace;
      const y = eliminate(M, r);
      if (y) for (let j = 0; j < m; j++) for (let e = 0; e < N; e++) next[e] -= y[j] * dX[j][e];
    }
    x = next;
  }
  const films = best ?? x, { K } = setup;
  return pack({ setup, feel: setup.feel, record, settled: alone || !N || bestAt < tol }, (m, put) => {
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
  return pack({ setup, feel: setup.feel, record: [], settled: true }, (m, put) => {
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

/** A jet of that film: one round, at the start. */
export const outAndBack = (jet, T = 6) => ({ ...jet, time: 1, rounds: 1, phase: 0, blow: Math.min(jet.blow ?? 0.9, T / 2 - 0.3) });
/** The film a choice asks for. */
export const makeFilm = (jets, choice = {}) => (choice.home ? sendBack(jets, choice) : solve(jets, choice));

/**
 * Who comes home? Jets blow at the start of the film; at the half every turn of the fluid is reversed, and the fluid's own
 * law goes on. Honey is pushed back the way it came. In the ideal fluid the vortices retrace their paths. In water friction
 * and spreading go on as before, so the way back is not the way out. At the end each jet pushes once more, which brings to
 * rest what it once set going: a vortex loses its turn at the lip it grew from. All ink here runs forward: this is a fluid
 * sent back, not a film played backwards.
 */
export function sendBack(jets, choice = {}) {
  const kind = MEDIA[choice.medium ?? 'water'], T = choice.T ?? 6, S = Math.round((choice.slices ?? 192) / 2), K = 2 * S, mid = S - (S % 2);
  const setup = { medium: choice.medium ?? 'water', T, S, K, loop: false, feel: [0, 0], stirs: [], nu: kind.nu, drag: kind.drag, push: kind.push, soft: 0, life: K };
  const out = jets.map((j) => outAndBack(j, T));
  if (kind.pinned) {
    const film = { ...honey(out, setup), home: true }, w = film.wide * 4;
    for (let m = mid + 1; m <= K; m++) { // the same pushes in the other order, pulling
      const from = Math.max(0, 2 * mid - m) * w;
      film.table.copyWithin(m * w, from, from + w);
      for (let i = 0; i < film.table[m * w + 1]; i++) film.table[m * w + 4 * i + 6] *= -1;
    }
    film.table.fill(0, mid * w, (mid + 1) * w);
    return film;
  }
  const side = cast(out, 1, setup), none = cast([], -1, setup), film = new Float64Array(side.size);
  march(side, 0, film, none, 0, film, 0, setup);
  // from the half on, the same march with every turn reversed: the blobs are the same and go on ageing
  const left = (i, m) => Math.min(1, Math.max(0, 2 * mid - m - side.blobs[i].birth) * T / K / RISE); // of its turn, at the mirrored moment
  const back = { ...side, rows: side.rows.map((r, m) => ({ ...r, turn: r.turn.map((g, k) => -g * left(r.who[k], m)) })), blobs: side.blobs.map((b) => ({ ...b, birth: -1 })) };
  const rest = { ...setup, S: S - mid / 2, T: T * (1 - mid / K) }, wide = 2 * side.n, later = new Float64Array((2 * rest.S + 1) * wide);
  march({ ...back, rows: back.rows.slice(mid) }, 0, later, none, 0, later, 0, rest, film.slice(mid * wide, (mid + 1) * wide));
  film.set(later.subarray(0, (K - mid + 1) * wide), mid * wide);
  return pack({ setup, feel: [0, 0], record: [], settled: true, home: true }, (m, put) => {
    if (m === mid) return; // the moment of the turn: the flow passes through rest, the same on both sides of it
    const row = (m > mid ? back : side).rows[m];
    row.who.forEach((i, k) => { if (row.turn[k]) put(1, film[m * wide + 2 * i], film[m * wide + 2 * i + 1], row.turn[k], 1 / row.wide[k]); });
  });
}

/** The flow at a place in one slice: [what carries forward ink, what carries backward ink], each [u, v]. */
export function flowAt(film, m, x, y) {
  const { blobs, forward, hands } = sliceOf(film, m), [a, b] = film.feel, s2 = film.setup.soft ** 2, out = [[0, 0], [0, 0]];
  const put = (side, from, i, w, by) => {
    const dx = x - from[i], dy = y - from[i + 1], r2 = dx * dx + dy * dy, q = r2 * w, f = by * (q < 1e-6 ? w : (1 - Math.exp(-q)) / r2) * from[i + 2] / TAU;
    out[side][0] -= f * dy; out[side][1] += f * dx;
  };
  for (let i = 0; i < blobs.length; i += 4) {
    const ahead = i < 4 * forward;
    put(ahead ? 0 : 1, blobs, i, blobs[i + 3], 1);
    put(ahead ? 1 : 0, blobs, i, 1 / (1 / blobs[i + 3] + s2), ahead ? b : a);
  }
  for (let i = 0; i < hands.length; i += 4) for (const side of [0, 1]) put(side, hands, i, hands[i + 3], 1);
  return out;
}
