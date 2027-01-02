// fields-picture.test.js — the picture of the Waves as the card works it out (src/field-shaders.js, src/field-look.js), beside the same picture worked out from the fields in plain JavaScript, the long way: each look of each equation, under laws of
// every kind, in every copy, by night and by day. The shader has its numbers so that a card is quick with them (what is the same at every pixel is told, src/fields.js, pictureOf; no list, no whole-number division), and none of that may be
// seen. test/fields-law.test.js holds the law, test/fields-walls.test.js the way home, and this what is lit.
//
// His typed ask of Fri 1 Jan 2027: "look at telemetry and fix so that things are faster, reduce skips". At 120 Hz his iPad's card was now and then through with a picture of the Crystal two frames late.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { baseFluidDomain, tcPlanOn, tcSigOf } from '../src/fluid-domain.js';
import { KIND_ROW, kindRows } from '../src/field-piece.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { FIELD_FS, READ_FS } from '../src/field-shaders.js';
import { FIELD_LOOK_GLSL, OWN, POOL } from '../src/field-look.js';
import { labOf, rgbOfLab } from '../src/gl-math.js';
import { JET_INKS, swatchOf } from '../src/ink-palette.js';
import { EQUATIONS, buildFields, carryFields, pictureOf } from '../src/fields.js';
import { beside, shader } from './_glsl-card.js';

afterEach(() => tcClear());

const TAU = 2 * Math.PI, NAMES = ['the Spirals', 'the Crystal', 'the Storm', 'the Quantum', 'the Pool'];
/**
 * Laws of every kind: none; offsets; colors; a time that turns round; all three; mirrors that cost half a period, so that there are two sides; four fields to a color, of which half are there; one color alone of three; six colors; a beat that moves the colors on, by
 * one or by two, with turns, with mirrors and with a time that turns round.
 */
const LAWS = [['632', ''], ['632', 't2.1.0'], ['333', 'c3.1.1_t3.1.1'], ['*442', 't2.r0.r0.r0'], ['*442', 'c2.1.1.1_t2.r0.r0.r0'], ['*442', 't2.1.1.1'], ['*333', 'p3.102.021.210_t2.1.1.1'], ['*442', 't2.1.r0.r1'], ['*442', 'c2.1.0.0_t2.r0.1.0'], ['*442', 'p3.021.021.021_t2.1.1.1'], ['2222', 'c4.2.0.2'], ['632', 'c6.1.2_t6.1.2'],
  ['632', 'g0.1_c2'], ['333', 'g0.1_c3.1.1_t3.1.1'], ['442', 'g0.2_c4.1.1_t2.r0.r0'], ['*442', 'g0.1_c2.1.1.1_t2.r0.0.r1'], ['*442', 'g0.1_c3_t2.1.1.1'], ['632', 'g0.2_c6.1.2'], ['333', 'g0.1_c8'], ['2222', 'g0.3_c5']];
function setOn(sig, law, equation) {
  const model = makeModel(parseSignature(sig)), base = baseFluidDomain(model);
  tcClear();
  if (law) tcSet({ ...tcParse(law), sig: tcSigOf(model) });
  const tc = law ? tcPlanOn(model, base)?.tc : null;
  assert.ok(!law || tc, `${sig} takes ${law}`);
  return buildFields(model, base, tc, { equation, size: 1, shape: null });
}
/** The table of the kinds as field-gl.js gives it to the card. */
const kindsOf = (P) => { const rows = kindRows(P); return Object.assign(([i, j]) => Array.from(rows.subarray(4 * (j * KIND_ROW + i), 4 * (j * KIND_ROW + i) + 4)), { size: [KIND_ROW, P.N] }); };

const W = 20, H = 20;
/** Two pictures of any numbers at all, smooth enough for a wave of some ten texels: `tiles` side by side, four numbers a texel; and how a card reads one between its texels. */
function anyPicture(tiles, seed, much) {
  const of = (...k) => { const s = Math.sin(k.reduce((a, v, i) => a + v * [12.9898, 78.233, 37.719, 4.581][i], seed)) * 43758.5453; return s - Math.floor(s); }, at = new Float32Array(4 * W * tiles * H);
  for (let t = 0; t < tiles; t++) for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) for (let e = 0; e < 4; e++) at[4 * (j * W * tiles + t * W + i) + e] = much * Math.sin(TAU * (1.7 * of(t, e, 1) * i / W + 1.7 * of(t, e, 2) * j / H + of(t, e, 3)));
  const wide = W * tiles, texel = (i, j) => { const o = 4 * (Math.max(0, Math.min(H - 1, j)) * wide + Math.max(0, Math.min(wide - 1, i))); return [0, 1, 2, 3].map((e) => at[o + e]); };
  const card = Object.assign(([u, v]) => { const x = u * wide - 0.5, y = v * H - 0.5, i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, [a, b, c, d] = [texel(i, j), texel(i + 1, j), texel(i, j + 1), texel(i + 1, j + 1)]; return a.map((_, e) => (1 - g) * ((1 - f) * a[e] + f * b[e]) + g * ((1 - f) * c[e] + f * d[e])); }, { size: [wide, H] });
  // (the cubic itself, over sixteen texels: what four looks of a card come to)
  const weights = (f) => [(1 - f) ** 3, 4 - 6 * f * f + 3 * f ** 3, 1 + 3 * f + 3 * f * f - 3 * f ** 3, f ** 3].map((w) => w / 6);
  const soft = (tile, [x, y]) => { const i = Math.floor(x), j = Math.floor(y), wx = weights(x - i), wy = weights(y - j), sum = [0, 0, 0, 0]; wy.forEach((b, n) => wx.forEach((a, m) => texel(tile * W + i + m - 1, j + n - 1).forEach((v, e) => { sum[e] += a * b * v; }))); return sum; };
  return { card, soft };
}

// ---- the looks in plain JavaScript: field by field, each with the color, the moment and the way that the law gives it in that copy

const toLight = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), fromLight = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const times = ([a, b], [c, d]) => [a * c - b * d, a * d + b * c], turnBy = (a) => [Math.cos(a), Math.sin(a)], clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t, smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, all3 = (f) => [0, 1, 2].map(f), len = (v) => Math.hypot(...v);

/** Every field that there is in a copy of that kind: { b: what of it, by its tile and turned over or not; isBack; inks: [the ink, how much later] for each beat }. */
function fieldsIn({ piece: { beats, step, kinds, colors }, families, seen, sides, used, K }, vi) {
  const { r, f, whole } = kinds[vi], backs = seen / sides, out = [];
  for (let tile = 0; tile < families * seen; tile++) {
    if (!((used >> tile) & 1)) continue;
    const first = (tile % families) % (K / beats), isBack = (backs > 1 && Math.floor(tile / families) % 2 === 1) !== (r === 1);
    out.push({ tile, isBack, isOver: !!f, inks: Array.from({ length: beats }, (_, b) => { const c = (first + b * step) % K; return { ink: colors > 1 ? whole.p[c] : c, late: whole.t + b / beats }; }) });
  }
  return out;
}
/** Of each ink so much: laid over the dark, or taken away from the day. */
function mixed(much, inks, dark) {
  const sum = all3((e) => much.reduce((s, x, j) => s + x * (dark ? inks[j][e] : 1.02 - inks[j][e]), 0)), high = much.reduce((s, x) => s + Math.max(0, x - 0.6), 0);
  return all3((e) => { const gone = Math.exp(-1.5 * sum[e]); return dark ? [0.030, 0.035, 0.050][e] * gone + 1 - gone + 0.5 * high : [0.975, 0.970, 0.955][e] * gone; });
}
/** And back from a color to OKLab: how light it is, and its hue by two ways. */
const intoLab = (c) => { const [r, g, b] = c.map(toLight), q = [[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]].map((m) => Math.cbrt(m[0] * r + m[1] * g + m[2] * b)); return [[0.2104542553, 0.793617785, -0.0040720468], [1.9779984951, -2.428592205, 0.4505937099], [0.0259040371, 0.7827717662, -0.808675766]].map((m) => m[0] * q[0] + m[1] * q[1] + m[2] * q[2]); };
const above = (A, gap) => Math.max(0, (A[0] - gap * len(A)) / (1 - gap)), gapOf = (beats) => (beats > 2 ? Math.cos(0.6 * TAU / beats) : 0);
const HUES = [[0.4766, -0.0259, -0.2105], [0.5001, 0.0974, -0.1834], [0.6451, 0.1887, 0.0440], [0.8502, 0.0290, 0.1339], [0.6363, -0.0991, -0.0263]];
const fromLab = ([L, a, b]) => { const q = [L + 0.3963377774 * a + 0.2158037573 * b, L - 0.1055613458 * a - 0.0638541728 * b, L - 0.0894841775 * a - 1.2914855480 * b].map((v) => v ** 3); return [[4.0767416621, -3.3077115913, 0.2309699292], [-1.2684380046, 2.6097574011, -0.3413193965], [-0.0041960863, -0.7034186147, 1.7076147010]].map((m) => Math.max(0, m[0] * q[0] + m[1] * q[1] + m[2] * q[2])); };

const LOOKS = [
  function rings({ set, fields, phase, field, slope, upp, texel, inks, dark }) {
    const { beats } = set.piece, much = inks.map(() => 0);
    for (const { tile, isBack, inks: its } of fields) {
      const s = field(tile), d = slope(tile);
      for (const { ink, late } of its) {
        const A = times(turnBy(phase - TAU * late), [s[0], isBack ? -s[1] : s[1]]), m = len(A) ** 2, rounds = beats * Math.hypot(s[0] * d[1] - s[1] * d[0], s[0] * d[3] - s[1] * d[2]) / (m + 1e-3) / TAU * upp / texel;
        let phi = clamp(beats * Math.atan2(A[1], A[0]), -Math.PI, Math.PI);
        phi -= (isBack ? -0.6 : 0.6) * (1 - Math.cos(phi));
        much[ink] += Math.min(1, 1.2 * m) * mix(0.62 * Math.exp(2.6 * (Math.cos(phi) - 1)) + 0.5 * Math.exp(40 * (Math.cos(phi) - 1)), 0.21 / beats, smooth(0.25, 0.7, rounds));
      }
    }
    return mixed(much.map((x) => x * 1.15 / (1 + 0.15 * fields.length)), inks, dark);
  },
  function gems({ set, fields, phase, field, slope, upp, texel, inks, dark }) {
    const { beats, of } = set.piece, wave = set.wave / beats, all = [], SET = 0.3;
    for (const { tile, isBack, inks: its } of fields) {
      const over = ([x, y]) => times(turnBy(phase - TAU * its[0].late), [x, isBack ? -y : y]), e = slope(tile).map((v) => v / texel), A = over(field(tile)), ax = over(e), ay = over(e.slice(2));
      if (beats < 2) { all.push({ s: A[0], g: [ax[0], ay[0]], spin: 0, ink: its[0].ink }); continue; }
      // (a crest with every beat, each in the color of the nearest: how high it stands there, and how that changes along the chart, by the field's size and by its phase)
      const l = Math.max(1e-5, len(A)), phi = Math.atan2(A[1], A[0]), up = (Math.cos(beats * phi) + SET) / (1 + SET), grows = [ax, ay].map((v) => (A[0] * v[0] + A[1] * v[1]) / l), turns = [ax, ay].map((v) => (A[0] * v[1] - A[1] * v[0]) / l), nearest = ((Math.floor(beats * phi / TAU + 0.5) % beats) + beats) % beats;
      all.push({ s: l * up, g: [0, 1].map((k) => up * grows[k] - beats * Math.sin(beats * phi) / (1 + SET) * turns[k]), spin: Math.min(2 / wave, beats * len(turns) / (l * TAU)), ink: its[nearest].ink });
    }
    const R2 = Math.SQRT2, w = all.map(({ s }) => Math.exp(8 * R2 * s)), much = w.reduce((a, v) => a + v, 0), mean = (f) => all.reduce((s, it, i) => s + w[i] * f(it), 0) / much, shown = fields.flatMap(({ inks: its }) => its.map(({ ink }) => inks[ink]));
    const x = mean(({ s }) => R2 * s), slope_ = R2 * len([0, 1].map((k) => mean(({ g }) => g[k]))), ink = all3((e) => fromLight(mean((it) => toLight(inks[it.ink][e])))), even = all3((e) => fromLight(shown.reduce((s, t) => s + toLight(t[e]), 0) / shown.length));
    const G = slope_ * wave / TAU, nz = 1 / Math.sqrt(1 + 1.6 * G * G), d = x / Math.max(1e-5, slope_), m = smooth(-0.6 * upp, 0.6 * upp, d), u = Math.min(1, Math.abs(x)), far = smooth(0.12, 0.35, upp * Math.max(1 / set.wave, mean(({ spin }) => spin))), metal = of > 3 ? [0.62, 0.66, 0.74] : [0.98, 0.72, 0.26];
    const light = (0.12 + 0.88 * nz) * (0.38 + 0.62 * u), gl = (0.16 + 0.84 * nz) * (0.55 + 0.45 * smooth(0, set.K > 1 ? 0.5 : 0.8, u)), glint = 0.9 * nz ** 16 * smooth(0.3, 0.95, u) * (1 - far) * mix(0.65, 1, m), edge0 = 0.45 + 0.55 * smooth(0, 0.035 * wave, Math.abs(d)), edge = dark ? edge0 : mix(edge0, 1, 0.35);
    return all3((e) => {
      const gem = dark ? ink[e] * light : ink[e] * (0.45 + 0.55 * light) + 0.05, ground = dark ? metal[e] * gl ** [1, 1.25, 1.7][e] : [0.95, 0.90, 0.80][e] * (0.62 + 0.38 * gl);
      return mix(mix(mix(ground, gem, m) * edge, mix([1, 0.95, 0.8][e], 1, m), glint), dark ? (beats > 1 ? 1.3 : 1) * (0.42 * even[e] + 0.2 * ground) : (beats > 1 ? 1.08 : 1) * (0.6 * even[e] + 0.25 * ground), far);
    });
  },
  function storm({ set, fields, phase, field, slope, texel, inks, dark }) {
    const { beats } = set.piece, gap = gapOf(beats), share = Math.min(1, 2 * set.families / fields.length), much = inks.map(() => 0), sum = [0, 0, 0];
    for (const { tile, isBack, inks: its } of fields) {
      const B = field(tile).slice(0, 2);
      if (set.K > 1) { for (const { ink, late } of its) { const x = above(times(turnBy(phase - TAU * late), [B[0], isBack ? -B[1] : B[1]]), gap); much[ink] += share * (0.16 * len(B) ** 2 / beats + 0.85 * x ** 1.5); } continue; }
      const A = times(turnBy(phase - TAU * its[0].late), [B[0], isBack ? -B[1] : B[1]]), u = Math.abs(A[0]), h = smooth(0.55, 1.05, u), bead = smooth(0.03, 0.15, 0.1 * set.wave / texel * len(slope(tile))) * Math.exp(-(len(A) ** 2) / 0.0169), up = A[0] > 0;
      const c = all3((e) => (dark ? 0.02 + 0.975 * (smooth(0.02, 0.75, u) * (up ? mix([1, 0.78, 0.36][e], [1, 0.97, 0.88][e], h) : mix([0.10, 0.30, 0.78][e], [0.55, 0.82, 1][e], h)) + 0.9 * bead * [1, 0.92, 0.80][e])
        : mix(mix(0.985, up ? mix([0.95, 0.62, 0.12][e], [1, 0.86, 0.50][e], 0.75 * h) : mix([0.08, 0.32, 0.80][e], [0.47, 0.74, 0.99][e], 0.75 * h), smooth(0.02, 0.7, u)), [0.12, 0.10, 0.20][e], 0.85 * bead)));
      c.forEach((v, e) => { sum[e] += toLight(v) / set.seen; });
    }
    return set.K > 1 ? mixed(much, inks, dark) : sum.map(fromLight);
  },
  function states({ set, fields, phase, kind, field, inks, dark }) {
    const { beats } = set.piece, [second, how] = set.extra, much = inks.map(() => 0), gap = gapOf(beats), share = Math.min(1, 2 * set.families / fields.length), isBack = kind.r === 1;
    const stateOf = (f, late) => { const a = phase - TAU * late, one = times(turnBy(a), [f[0], isBack ? -f[1] : f[1]]), two = times(turnBy(2 * a), [f[2], isBack ? -f[3] : f[3]]); return one.map((v, e) => (v + second * two[e]) / Math.sqrt(1 + second * second)); };
    if (how > 1.5) { for (const { tile, inks: its } of fields) for (const { ink, late } of its) { const x = above(stateOf(field(tile), late), gap); much[ink] += 0.95 * share * (1 - Math.exp(-1.4 * x * x)); } return mixed(much, inks, dark); }
    if (how > 0.5) { const psi = times(turnBy(TAU * kind.whole.p[0] / Math.max(1, set.piece.colors)), stateOf(field(0), kind.whole.t)); for (const { tile } of fields) { const t = turnBy(TAU * tile / set.K), x = Math.max(0, psi[0] * t[0] + psi[1] * t[1]); much[tile] += 0.95 * (1 - Math.exp(-1.4 * x * x)); } return mixed(much, inks, dark); }
    const sum = [0, 0, 0];
    for (let way = 0; way < set.seen; way++) {
      const psi = stateOf(field(way), kind.whole.t), r2 = 1.4 * len(psi) ** 2, at = Math.atan2(psi[1], psi[0]), w = HUES.map((_, j) => Math.exp(2.55 * (Math.cos(at - TAU * j / 5) - 1))), all = w.reduce((a, v) => a + v), lab = all3((e) => HUES.reduce((s, h, j) => s + w[j] * h[e], 0) / all), s = 1 - Math.exp(-r2), hi = 0.25 * smooth(1.8, 6, r2);
      const light = dark ? fromLab([mix(1.04 * lab[0], 0.97, hi), lab[1] * (1 - hi), lab[2] * (1 - hi)]).map((v) => 0.004 + s * v) : fromLab([0.86 * lab[0], lab[1], lab[2]]).map((v, e) => toLight([0.965, 0.955, 0.935][e]) * Math.exp(1.15 * s * Math.log(clamp(v, 0.012, 1))));
      light.forEach((v, e) => { sum[e] += v / set.seen; });
    }
    return sum.map(fromLight);
  },
  function nets({ set, fields, phase, field, slope, dark, spread, rest }) {
    const { beats } = set.piece, [deep] = set.extra, SUN = 0.34, { deep: low, pale, tint, still, much: strong } = POOL[dark ? 'dark' : 'light'], hue = [0, 0];
    // (how strong the light is, by how far all of it is spread; and light and shade come to nothing in the mean, or a little less)
    const [squares, adds, takes] = spread.map((v) => v / spread[3]), far = Math.sqrt(squares - (adds - takes) ** 2), high = strong * (deep / 0.45) ** 0.6 / far, shade = (adds + 0.1 * far) / takes;
    // (where the waves are let out it is as dark as the light is spread)
    let light = -rest * strong * (deep / 0.45) ** 0.6, much = 0;
    for (const { tile, isBack, inks: its } of fields) {
      const a = field(tile), e = slope(tile), over = ([x, y]) => [x, isBack ? -y : y];
      for (const { ink, late } of its) {
        let up = turnBy(phase - TAU * late);
        // (of more colors than two each has its net for as long as its own beat: by which way the water itself stands there, and how whole the nets are, the last of its numbers. Up at its crest, and down by a part of that for as long as the others have
        // theirs; and as it is a quarter of a round before its crest, and after, for a beat each, or a quarter of a round where that is less)
        if (beats > 2) {
          const A = times(up, over([e[2], e[3]])), phi = Math.atan2(A[1], A[0]) / TAU, on = (at, many) => 1 - smooth(0, 1, many * Math.abs(phi - at)), crest = times(up, [A[0], -A[1]]), side = phi > 0 ? 1 : -1, then = times(crest, [0, side]);
          up = [0, 1].map((k) => mix(-0.6 / (beats - 1), 1, on(0, beats)) * crest[k] + on(0.25 * side, Math.max(beats, 4)) * then[k]);
        }
        const bend = (x, y) => deep * times(up, over([x, y]))[0], x = 1 + bend(a[0], a[1]), y = 1 + bend(a[2], a[3]), z = bend(e[0], e[1]), soft = SUN * Math.sqrt(x * x + y * y + 2 * z * z + SUN * SUN), D = Math.abs(x * y - z * z) / soft, w = 0.02 / soft;
        // (how much more light there is than on the floor of still water, or how much less; and the net's tint, in its lines)
        const more = (1 + SUN * SUN) * (Math.asinh(D + w) - Math.asinh(D - w)) / (2 * soft * w) - 1, its_ = high * (more > 0 ? more ** 2 / (more + 1) : shade * more), line = Math.max(0, 3.2 * Math.sqrt(fields.length / 2) * its_ / (deep / 0.45) ** 0.6), h = line ** 2 * Math.min(0.2, 0.06 * line), [, p, q] = intoLab(swatchOf(set.inks[ink % set.inks.length])), all = Math.min(1, tint * Math.min(1, new Set(fields.flatMap((f) => f.inks.map((i) => i.ink))).size / 3) / Math.hypot(p, q));
        light += its_; much += h; [p, q].forEach((v, k) => { hue[k] += h * all * v; });
      }
    }
    const l = light > 0 ? still + 1 / (1 / light + 1 / (1 - still)) : still * Math.exp(light / still), water = all3((k) => mix(low[k], pale[k], l)), paler = 1 - 0.65 * (l - still) ** 2;
    return fromLab([water[0], ...hue.map((v, k) => paler * (OWN / (1 + much * much) * water[k + 1] + v) / (OWN + much))]).map(fromLight);
  },
];

test('the card\'s picture is what the fields say, worked out the long way: every look, under laws of every kind, in every copy, by night and by day, near and far', () => {
  const sh = shader(FIELD_FS.E), worst = NAMES.map(() => 0), lit = NAMES.map(() => 0), spread = [0.42, 0.31, 0.38, 0.9], rest = 0.3;
  for (const [sig, law] of LAWS) for (const { id, look } of EQUATIONS) {
    const set = setOn(sig, law, id), { piece: P, shows } = set, field = anyPicture(shows, 1, look === 4 ? 1.6 : 0.75), slope = anyPicture(shows, 2, 0.5), inks = Array.from({ length: set.K }, (_, i) => set.inks[i % set.inks.length].a), dx = P.size / W;
    for (const dark of [true, false]) {
      sh.set({ ...pictureOf(set, dark), uAcross: shows, uCells: [W, H], uGrid: [0, 0, dx, 0], uDark: dark ? 1 : 0, uDpr: 1, uKinds: kindsOf(P), uKindCount: P.N, uField: field.card, uSlope: slope.card, uSpread: () => spread, uRest: () => [rest, 0, 0, 0] });
      P.kinds.forEach((kind, vi) => [[5.31, 12.62, 0.13], [14.74, 4.22, 0.71], [9.5, 9.03, 0.38]].forEach(([x, y, s], n) => {
        // (upp: how much of the surface a pixel has. Near by next to nothing, and then a fifth of a wave, where the Gems and the Rings go over into their mean; short of where the copies do: that is uEven's)
        const upp = Math.min(0.17 * P.size, [1e-4, 0.2 * set.wave / P.beats, 0.02 * set.wave][n]), phase = TAU * s;
        sh.set({ uPhase: [Math.cos(phase), Math.sin(phase)] });
        const got = sh.call('shown', [(x + 0.5) * dx, (y + 0.5) * dx], vi, upp, 1, 1, 1);
        const want = LOOKS[look]({ set, fields: fieldsIn(set, vi), phase, kind, field: (tile) => field.soft(tile, [x, y]), slope: (tile) => slope.soft(tile, [x, y]), upp, texel: dx, inks, dark, spread, rest }).map((v) => clamp(v, 0, 1));
        const off = Math.max(...want.map((v, e) => Math.abs(v - got[e])));
        worst[look] = Math.max(worst[look], off); lit[look] = Math.max(lit[look], ...want);
        assert.ok(off < 1 / 510, `${NAMES[look]} on ${sig} ${law || 'without a law'}, ${dark ? 'dark' : 'light'}, copy ${vi}, place ${n}: ${got.slice(0, 3).map((v) => v.toFixed(4))} and not ${want.map((v) => v.toFixed(4))}`);
      }));
    }
  }
  assert.ok(lit.every((v) => v > 0.3), `each look is lit: ${lit.map((v) => v.toFixed(2))}`);
});

// ---- the Pool, one water and calm. His spoken note of Fri 1 Jan 2027, 14:00, on 23∞ with a beat of four colors: "I'm looking at pool and it's looking kind of ugly. The colors are jarring to the eye"

/** A picture of the Pool whose card reads the same everywhere: of each tile what `of` says, its bends and then the one between them with which way it stands. `spread`: how far its light is spread (spreadOf); `rest`: how far its waves are let out there. */
function poolAs(set, dark, of, spread, rest = 0) {
  const { piece: P, shows } = set, sh = shader(FIELD_FS.E), read = (n) => Object.assign(([u]) => of(Math.min(shows - 1, Math.max(0, Math.floor(u * shows))))[n], { size: [W * shows, H] });
  sh.set({ ...pictureOf(set, dark), uAcross: shows, uCells: [W, H], uGrid: [0, 0, 1 / W, 0], uDark: dark ? 1 : 0, uDpr: 1, uPiece: 1, uKinds: kindsOf(P), uKindCount: P.N, uField: read(0), uSlope: read(1), uSpread: () => spread, uRest: () => [rest, 0, 0, 0] });
  return (s, vi = 0, upp = 1e-4) => { sh.set({ uPhase: turnBy(TAU * s) }); return sh.call('shown', [0.4, 0.5], vi, upp, 1, 1, 1).slice(0, 3); };
}
/** Water as the Pool's comes out, at any place: waves of one length from nine sides, as high as they are there, with its crests as flat as they are read (field-shaders.js, CREST). -> of that place the two pictures, each bend in a wave's own measure, and which way it stands, as long as the nets are whole (BEND). */
function waterAt(seed) {
  const flat = Number(/FLAT = ([\d.]+)/.exec(READ_FS.crest)[1]), of = (...k) => { const s = Math.sin(k.reduce((a, v, i) => a + v * [12.9898, 78.233, 37.719][i], seed)) * 43758.5453; return s - Math.floor(s); }, waves = Array.from({ length: 9 }, (_, i) => [TAU * of(i, 1, 0), TAU * of(i, 2, 0), 0.5 + of(i, 3, 0)]), all = Math.sqrt(2 / waves.reduce((a, [, , m]) => a + m * m, 0));
  const high = (x, y) => { let p = 0, q = 0; for (const [way, at, much] of waves) { const a = x * Math.cos(way) + y * Math.sin(way) + at; p += all * much * Math.cos(a); q += all * much * Math.sin(a); } const f = (0.5 * (p * p + q * q) + flat) ** -0.3; return [p * f, q * f]; }, d = 0.02;
  return (x, y) => {
    const c = high(x, y), [e, w, n, s, a, b, g, h] = [[d, 0], [-d, 0], [0, d], [0, -d], [d, d], [-d, -d], [d, -d], [-d, d]].map(([p, q]) => high(x + p, y + q)), two = (p, q) => c.map((v, k) => (p[k] - 2 * v + q[k]) / (d * d)), l = len(c), round_ = len([[e, w], [n, s]].map(([p, q]) => (c[0] * (p[1] - q[1]) - c[1] * (p[0] - q[0])) / (2 * d))), whole = l ** 2 / Math.hypot(l ** 2, 0.7 * round_);
    return [[...two(e, w), ...two(n, s)], [...c.map((_, k) => (a[k] + b[k] - g[k] - h[k]) / (4 * d * d)), ...c.map((v) => v * whole / l)]];
  };
}
/** How far the light of the nets is spread, as the card's own pass tells it from the same water: the mean of it over so many places. */
function spreadOf(set, waters, N = 90) {
  const sh = shader(READ_FS.spread), { shows } = set, sum = [0, 0, 0, 0]; let now = null;
  sh.set({ uMap: Object.assign(() => [0, 0, 0, 1], { size: [1, 1] }), uPins: () => [0, 0, 0, 0], uState: Object.assign(([i]) => now[i][0], { size: [shows, 1] }), uOther: Object.assign(([i]) => now[i][1], { size: [shows, 1] }), uTiles: [1, set.tiles, set.ways], uLit: [set.used, set.piece.beats], uExtra: [set.extra[0], 0] });
  for (let i = 0; i < N; i++) { now = waters.map((w) => w(41 * ((i * 0.754877) % 1), 41 * ((i * 0.569840) % 1))); sh.run({ gl_FragCoord: [0.5, 0.5, 0, 1] }).o.forEach((v, e) => { sum[e] += v / N; }); }
  assert.ok(Math.abs(sum[3] - 1) < 1e-6, 'of each place the four moments of a round, each a quarter of it');
  return sum;
}
const watersOf = (set, seed = 3) => Array.from({ length: set.shows }, (_, tile) => waterAt(seed + 5 * tile));
const CALM = [...LAWS, ['632', 'g0.2_c6.1.2'], ['o', 'c8.1.0'], ['o', 'g0.1_c4'], ['*532', ''], ['*532', 'g0.1_c3']];

test('a color is the same in OKLab to the page, to the card and to these tests, and is itself again on the way back; and one that no screen has is cut off', () => {
  const sh = shader(FIELD_FS.E), near = (a, b, by, says) => assert.ok(a.every((v, e) => Math.abs(v - b[e]) < by), `${says}: ${a.map((v) => v.toFixed(5))} and ${b.map((v) => v.toFixed(5))}`);
  sh.set({ uDark: 1 });
  for (const { name, a, b } of [...JET_INKS, { name: 'white and gray', a: [1, 1, 1], b: [0.5, 0.5, 0.5] }]) for (const c of [a, b]) { const lab = labOf(c); near(lab, intoLab(c), 1e-9, name); near(rgbOfLab(lab), c, 1e-5, name); near(sh.call('fromLight', sh.call('fromLab', lab)), c, 1e-3, `${name}, on the card`); }
  near(labOf([1, 1, 1]), [1, 0, 0], 1e-3, 'white is as light as it gets, and has no hue');
  near(rgbOfLab([1.4, 0, 0]), [1, 1, 1], 1e-9, 'lighter than white'); assert.ok(rgbOfLab([0.5, -0.4, 0.1]).every((v) => v >= 0 && v <= 1));
});

test('the Pool is calm: whatever its water does, no pixel of it is white or black, and none has the strength of an ink; under no law and under laws of every kind, in every copy, by night and by day', () => {
  // (each net had its ink at full strength on near black and a white core, and between the lines lay blotches of them: a pixel in eight was all but white, and one in four all but black)
  for (const [sig, law] of CALM) for (const dark of [true, false]) {
    const set = setOn(sig, law, 'pool'), { piece: P } = set, waters = watersOf(set), lab = [];
    // (as it comes out, half as rough, and six times)
    for (const much of [0.5, 1, 6]) { const rough = waters.map((w) => (x, y) => w(x, y).map((v, k) => v.map((q, e) => (k && e > 1 ? q : much * q)))); let now = null; const at = poolAs(set, dark, (tile) => now[tile], spreadOf(set, rough, 30)); for (let i = 0; i < 12; i++) { now = rough.map((w) => w(3.1 * i, 1.7 * i)); P.kinds.forEach((_, vi) => lab.push(intoLab(at(i / 12, vi)))); } }
    const light = lab.map(([L]) => L), strong = Math.max(...lab.map(([, a, b]) => Math.hypot(a, b))), says = `${sig} ${law || 'without a law'}, ${dark ? 'night' : 'day'}: as dark as ${Math.min(...light).toFixed(2)}, as light as ${Math.max(...light).toFixed(2)}, its hues as strong as ${strong.toFixed(3)}`;
    assert.ok(Math.min(...light) > (dark ? 0.35 : 0.64) && Math.max(...light) < (dark ? 0.97 : 0.995), says);
    assert.ok(strong < 0.16, says);
    assert.ok(Math.max(...light) - Math.min(...light) > (dark ? 0.15 : 0.07), `${says}: it is a picture`);
  }
  // (and where a wave is low, about its nodes, it is hardly steeper to the light than where it is high: at twice as much every node was a bright knot of all the colors)
  const crest = shader(READ_FS.crest), steep = (b) => { crest.set({ uTiles: [1, 1, 1], uBacks: 1, uWaters: 1, uNum: [0, 0, 0, 0].map(() => [0, 0, 0, 0]), uPower: () => [2, 1, 2, 1], uSquares: () => [0, 0, 0, 0], uState: Object.assign(() => [b, 0, 0, 0], { size: [1, 1] }) }); return crest.run({ gl_FragCoord: [0.5, 0.5, 0, 1] }).o[0] / b; };
  assert.ok(steep(0.02) / steep(Math.SQRT2) > 1.2 && steep(0.02) / steep(Math.SQRT2) < 1.7, `a low wave is ${(steep(0.02) / steep(Math.SQRT2)).toFixed(2)} times as steep as a high one`);
});

test('a net of the Pool is found again in the card of "Time + Color": where its light is a line it has the hue of its swatch, as strong as every other, and no two of up to eight are taken for one another', () => {
  const hueOf = (c) => { const [, a, b] = intoLab(c); return [Math.atan2(b, a), Math.hypot(a, b)]; }, between = (a, b) => Math.abs(((a - b + 3 * Math.PI) % TAU) - Math.PI);
  for (let n = 2; n <= 8; n++) for (const dark of [true, false]) {
    const set = setOn('o', `c${n}.1.0`, 'pool'), chips = set.inks.map((ink) => hueOf(swatchOf(ink))[0]), deep = set.extra[0];
    assert.equal(set.K, n);
    // (the net of one color has a line there, where the water bends one way by so much that its light is gathered, and the water of the others is still)
    const spread = spreadOf(set, watersOf(set), 30), lines = chips.map((_, j) => hueOf(poolAs(set, dark, (tile) => [[tile === j ? -1 / deep : 0, 0, 0, 0], [0, 0, 0, 0]], spread)(0)));
    lines.forEach(([hue, strong], j) => {
      assert.ok(between(hue, chips[j]) < 0.16, `${n} colors, ${dark ? 'night' : 'day'}: the net of ${set.inks[j].name} is ${(between(hue, chips[j]) * 360 / TAU).toFixed(0)}° from its swatch`);
      assert.ok(chips.every((c, i) => i === j || between(hue, c) > between(hue, chips[j])), `${n} colors: ${set.inks[j].name} is taken for another`);
      assert.ok(strong > 0.04 && strong < 0.12 && Math.abs(strong / lines[0][1] - 1) < 0.25, `${n} colors, ${dark ? 'night' : 'day'}: ${set.inks[j].name} at ${strong.toFixed(3)}, and ${set.inks[0].name} at ${lines[0][1].toFixed(3)}`);
    });
  }
});

test('the Pool\'s still water has the tone that its far copies have, and so has the whole of it in the mean: a rim and a point at infinity lie in the picture without an edge', () => {
  const light = (c) => c.map(toLight), off = (a, b) => len(intoLab(a).map((v, e) => v - intoLab(b)[e]));
  for (const [sig, law] of CALM) {
    const set = setOn(sig, law, 'pool'), { piece: P, period } = set, waters = watersOf(set, 1), spread = spreadOf(set, waters, 200);
    for (const dark of [true, false]) {
      // (by a rim the light goes out into the water, and the far copies are smaller than a pixel: the two meet there)
      const far = pictureOf(set, dark).uEven, still = poolAs(set, dark, () => [[0, 0, 0, 0], [0, 0, 0, 0]], spread);
      P.kinds.forEach((_, vi) => { for (const upp of [1e-4, 0.3, 2]) assert.ok(off(still(0.3, vi, upp), far) < 0.004, `${sig} ${law}: still water is ${still(0.3, vi, upp).map((v) => v.toFixed(3))}, and a far copy ${far.map((v) => v.toFixed(3))}`); });
      const mean = [0, 0, 0], N = 200; let now = null; const at = poolAs(set, dark, (tile) => now[tile], spread);
      for (let i = 0; i < N; i++) { const x = 41 * ((i * 0.754877) % 1), y = 41 * ((i * 0.569840) % 1); now = waters.map((w) => w(x, y)); light(at((i * 0.618034) % 1)).forEach((v, e) => { mean[e] += v / N; }); }
      // (in how light it is above all, for that would be seen as a ring. Its hue goes a little toward gray where many nets lie over one another)
      const at_ = intoLab(mean.map(fromLight)), is = intoLab(far), says = `${sig} ${law || 'without a law'}, ${dark ? 'night' : 'day'}, a round of ${period} s: ${at_.map((v) => v.toFixed(3))} in the mean, and ${is.map((v) => v.toFixed(3))} far out`;
      assert.ok(Math.abs(at_[0] - is[0]) < (dark ? 0.055 : 0.02), says); assert.ok(len(at_.map((v, e) => v - is[e])) < (dark ? 0.085 : 0.06), says);
    }
  }
});

test('there is as much of a picture on every surface, under every law and at every moment; and the Depth goes from soft to strong, and not from nothing', () => {
  // (by one strength for all there was a picture in the middle of the catalog, and next to nothing where three nets of one water lie a third of a round apart and make up for one another, as on a hemisphere, or where a beat has one net of many up. A reader's
  // find, Sat 2 Jan 2027. How far the lightness of the picture is spread, over places and moments; `as`: what the tiles' waters are to one another)
  const one = (waters) => waters.map((_, tile) => (x, y) => { const t = turnBy(-TAU * tile / 3), [a, e] = waters[0](x, y); return [a, e].map((v) => [...times(t, v.slice(0, 2)), ...times(t, v.slice(2))]); }), low = (waters) => waters.map((w) => (x, y) => { const [a, e] = w(x, y), much = Math.exp(-0.12 * x); return [a.map((v) => v * much), [much * e[0], much * e[1], e[2], e[3]]]; });
  const spreadAt = (sig, law, dark, as, shape) => {
    const model = makeModel(parseSignature(sig)), base = baseFluidDomain(model); tcClear(); if (law) tcSet({ ...tcParse(law), sig: tcSigOf(model) });
    const set = buildFields(model, base, law ? tcPlanOn(model, base).tc : null, { equation: 'pool', size: 1, shape }), waters = as(watersOf(set)), N = 300, M = 3; let now = null; const at = poolAs(set, dark, (tile) => now[tile], spreadOf(set, waters, N)), of = (list) => { const m = list.reduce((a, v) => a + v, 0) / list.length; return Math.sqrt(list.reduce((a, v) => a + (v - m) ** 2, 0) / list.length); };
    const each = Array.from({ length: M }, (_, m) => of(Array.from({ length: N }, (__, i) => { now = waters.map((w) => w(41 * ((i * 0.754877) % 1), 41 * ((i * 0.569840) % 1))); return intoLab(at((m + 0.3) / M))[0]; })));
    return [Math.min(...each), Math.sqrt(each.reduce((a, v) => a + v * v, 0) / M)];
  };
  for (const [says, sig, law, as] of [['three waters', '632', '', (w) => w], ['one water for all three nets', 'o', '', one], ['a water that runs out from one place', '632', '', low], ['two colors', '632', 'c2.1.0', (w) => w], ['a beat of two', '632', 'g0.1_c2', (w) => w], ['a beat of four', '2222', 'g0.1_c4', (w) => w], ['a beat of eight', '333', 'g0.1_c8', (w) => w], ['a beat and mirrors that cost half of it', '*442', 'g0.1_c3_t2.1.1.1', (w) => w]]) for (const dark of [true, false]) {
    const [least, much] = spreadAt(sig, law, dark, as, 0.45), word = `${says}, ${dark ? 'night' : 'day'}: ${much.toFixed(3)}, and ${least.toFixed(3)} at the least`;
    assert.ok(much > (dark ? 0.07 : 0.04) && much < (dark ? 0.14 : 0.09) && least > (dark ? 0.055 : 0.035), word);
    if (!dark) continue;
    const [soft, strong] = [0.25, 0.7].map((shape) => spreadAt(sig, law, dark, as, shape)[1]); assert.ok(soft > 0.04 && soft < 0.95 * much && strong > much, `${word}; ${soft.toFixed(3)} at the least Depth and ${strong.toFixed(3)} at the most`);
  }
});

test('about a place where the water always stands still the nets go out in no wider a place than it takes, and a place where it is low, or turns over from one side to the other, has them', () => {
  // (the crests go round about such a place, and each was a knot of bright dots in all the colors. By how low the water is the nets went out between the crests as well, and 2222 was a board of cells: readers' finds, Sat 2 Jan 2027)
  const bend = shader(READ_FS.bend), N = 41, dx = 0.02, whole = (of, i, j) => { bend.set({ uGrid: [-0.5 * N * dx, -0.5 * N * dx, dx, 0], uTiles: [N, 1, 1], uWaves: 1 / TAU, uPins: Object.assign(() => [0, 0, 0, 0], { size: [N, N] }), uState: Object.assign(([p, q]) => [...of((p - 20) * dx, (q - 20) * dx), 0, 1], { size: [N, N] }) }); return len(bend.run({ gl_FragCoord: [i + 0.5, j + 0.5, 0, 1] }).oSlope.slice(2)); };
  const round_ = (x, y) => [x, y], low = (x) => [0.1 + 0.001 * x, 0.05], over = (x) => [0.6 * x, 0.3 * x], runs = (x) => [Math.cos(x), Math.sin(x)];
  assert.ok(whole(round_, 20, 20) < 0.01 && whole(round_, 22, 20) < 0.1, 'about a place that the phase goes round'); assert.ok(whole(round_, 40, 20) > 0.45 && whole(round_, 40, 20) < 0.6, `${whole(round_, 40, 20)} at .4 of a wave's own measure from it`);
  assert.ok(whole(low, 20, 20) > 0.99, 'where the water is low'); assert.ok(whole(over, 22, 20) > 0.99 && whole(over, 18, 20) > 0.99, 'on either side of a line where it stands still'); assert.ok(whole(runs, 20, 20) > 0.8, 'where waves run');
});

test('all the way round the light of each net of a family comes and goes without a step, whatever number of beats it has', () => {
  // (under three the part of the bend that is a quarter of a round off the crest was not through at the crest itself, where it turns over: the light leapt by a third there, and every line under a beat of three was cut off along hard edges. A reader's find, Sat 2 Jan 2027)
  const sh = shader(FIELD_FS.E), N = 720;
  for (let beats = 3; beats <= 8; beats++) for (let beat = 0; beat < beats; beat++) {
    const at = Array.from({ length: N + 1 }, (_, i) => sh.call('upOf', beat, i / N - 0.5, beats)), leap = Math.max(...at.slice(1).map((v, i) => len(v.map((x, k) => x - at[i][k]))));
    assert.ok(leap < 3 * beats / N, `${beats} beats, the color ${beat}: ${leap.toFixed(3)} from one place to the next`);
    const [up, side] = sh.call('upOf', beat, beat / beats, beats), [low, over] = sh.call('upOf', beat, beat / beats + 0.5, beats);
    assert.ok(Math.abs(up - 1) < 1e-4 && Math.abs(side) < 1e-4, 'whole at its crest'); assert.ok(Math.abs(low + 0.6 / (beats - 1)) < 1e-4 && Math.abs(over) < 1e-4, 'and a little beyond still water opposite it');
  }
});

test('where the waves are let out the picture is as dark as the open water between the lines of light, and not as light as the whole of it: under laws of every kind, by night and by day; and on the way there the water is no paler than either', () => {
  // (with the tone of still water the tip of each cusp was a pale coin with a crisp edge and a dark ring about it, .084 from the water beside it where .02 is what one just sees, and a funnel a pale blot. A reader's find, Sat 2 Jan 2027)
  for (const [sig, law] of [['632', ''], ['333', 'c3.1.1_t3.1.1'], ['632', 'c6.1.2_t6.1.2'], ['632', 'g0.1_c2'], ['*442', 'g0.1_c2.1.1.1_t2.r0.0.r1'], ['o', 'g0.1_c4'], ['333', 'g0.1_c8']]) for (const dark of [true, false]) {
    // (how light a tone is, from the water's deep end, 0, to its pale one; where so much is left of the waves the middle of all that is darker than still water, over places and moments)
    const set = setOn(sig, law, 'pool'), waters = watersOf(set), spread = spreadOf(set, waters, 60), { deep, pale, still } = POOL[dark ? 'dark' : 'light'], N = 90, levelOf = (c) => (intoLab(c)[0] - deep[0]) / (pale[0] - deep[0]); let now = null;
    const openAt = (left) => { const at = poolAs(set, dark, (tile) => now[tile], spread, 1 - left ** 4), low = []; for (let i = 0; i < N; i++) { now = waters.map((w) => w(41 * ((i * 0.754877) % 1), 41 * ((i * 0.569840) % 1)).map((v, k) => v.map((q, e) => (k && e > 1 ? q : left * q)))); const l = levelOf(at((i * 0.618034) % 1)); if (l < still) low.push(l); } return low.sort((a, b) => a - b)[Math.floor(low.length / 2)]; };
    const [open, half, calm] = [1, 0.5, 0].map(openAt), says = `${sig} ${law || 'without a law'}, ${dark ? 'night' : 'day'}: open water at ${open.toFixed(3)}, half way ${half.toFixed(3)}, where there is no wave ${calm.toFixed(3)}, and still water at ${still}`;
    assert.ok(Math.abs(open - calm) < 0.5 * (still - calm) && calm > 0, says); assert.ok(half < Math.max(open, calm) + 0.01 && half > calm - 0.06, says);
  }
});

test('a cusp and a funnel have that tone to the very rim, and come into it without an edge; and where many copies fall on a pixel it has the tone of them all, there as well', () => {
  // (the far copies' tone was laid by how much of the surface a pixel has, which grows without end down a cusp and a funnel, and there was a paler band at the rim)
  const spread = shader(READ_FS.spread), sh = shader(FIELD_FS.H), twos = (n) => 2 ** Math.ceil(Math.log2(n)), off = (a, b) => len(intoLab(a).map((v, e) => v - intoLab(b)[e])), none = () => [0, 0, 0, 0], light = [0.42, 0.31, 0.38, 0.9];
  for (const [sig, law] of [['23i', ''], ['23i', 'g0.1_c4'], ['*23i', 'c2.1.1.1'], ['ffi', ''], ['ff', ''], ['oi', 'c2.1.0']]) {
    const set = carryFields(null, setOn(sig, law, 'pool')), { piece: P, tiles, ways, shows, grid: { w, h, x0, y0, dx, map }, begin: { pins } } = set, wide = w * tiles * ways, kept = new Map(), size = [twos(w), twos(h)];
    spread.set({ uMap: Object.assign(([i, j]) => Array.from(map.subarray(4 * (j * w + i), 4 * (j * w + i) + 4)), { size: [w, h] }), uPins: ([i, j]) => Array.from(pins.subarray(4 * (j * wide + i), 4 * (j * wide + i) + 4)), uState: Object.assign(none, { size: [w * shows, h] }), uOther: none, uTiles: [w, tiles, ways], uLit: [set.used, P.beats], uExtra: [set.extra[0], 0] });
    // (how far the waves are let out, as the card reads it: softly between its texels, and beyond the last of them that one)
    const texel = (i, j) => { const a = clamp(i, 0, size[0] - 1), b = clamp(j, 0, size[1] - 1), key = b * size[0] + a; if (!kept.has(key)) kept.set(key, spread.run({ gl_FragCoord: [a + 0.5, b + 0.5, 0, 1] }).oRest[0]); return kept.get(key); };
    const rest = Object.assign(([u, v]) => { const x = u * size[0] - 0.5, y = v * size[1] - 0.5, i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j; return [mix(mix(texel(i, j), texel(i + 1, j), f), mix(texel(i, j + 1), texel(i + 1, j + 1), f), g), 0, 0, 0]; }, { size });
    // (the waves are gone before their light is, so that it is as dark there by then: as slowly as the light goes out it was paler half way, a ring about the tip)
    let seen = 0; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const dim = pins[4 * (j * wide + i) + 3]; if (map[4 * (j * w + i) + 3] > 0.5 && dim > 0.15 && dim < 0.6) { seen++; assert.ok(texel(i, j) > 0.45, `${sig} ${law}: ${texel(i, j).toFixed(2)} of it where ${dim.toFixed(2)} of the light is out`); } } assert.ok(seen > 3, sig);
    // (the way out to the tip of each cusp, and the ways into a funnel, where the piece goes on as far as the grid does)
    const all = P.ways.length, ends = [...set.sources.filter((s) => s.tip).map(({ tip }) => Math.atan2(tip[1], tip[0])), ...Array.from({ length: 12 }, (_, i) => TAU * i / 12).filter((a) => [-9, 0, 9].every((k) => P.ways[(Math.round(a / TAU * all) + k + all) % all] > 0.9699))];
    assert.ok(ends.length > 0, `${sig} goes on to the rim`);
    for (const dark of [true, false]) {
      const calm = poolAs(set, dark, () => [[0, 0, 0, 0], [0, 0, 0, 0]], light, 1)(0), still = poolAs(set, dark, () => [[0, 0, 0, 0], [0, 0, 0, 0]], light)(0), told = pictureOf(set, dark);
      sh.set({ ...told, uAcross: shows, uCells: [w, h], uGrid: [x0, y0, dx, -1], uDark: dark ? 1 : 0, uDpr: 1, uKinds: kindsOf(P), uKindCount: P.N, uField: none, uSlope: none, uSpread: () => light, uRest: rest, uPhase: [1, 0] });
      const shown = (r, a, upp) => sh.call('shown', [r * Math.cos(a), r * Math.sin(a)], 0, upp, 1, 1, 1).slice(0, 3);
      assert.ok(off(calm, still) > 0.05);
      for (const a of ends) {
        for (const r of [0.985, 0.9995]) for (const upp of [1e-4, 1, 3]) assert.ok(off(shown(r, a, upp * P.size), calm) < 0.004, `${sig} ${law}, ${dark ? 'night' : 'day'}: at ${r} of the way to the rim ${shown(r, a, upp * P.size).map((v) => v.toFixed(3))}, and not ${calm.map((v) => v.toFixed(3))}`);
        // (from the middle, where the waves are, to there: by water that lies still, so that one sees what is added alone)
        let was = shown(0, a, 1e-4), leap = 0; for (let r = 0.004; r < 0.9999; r += 0.004) { const now = shown(r, a, 1e-4); leap = Math.max(leap, off(now, was)); was = now; }
        assert.ok(leap < 0.05, `${sig} ${law}, ${dark ? 'night' : 'day'}: a step of ${leap.toFixed(3)} on the way`);
        assert.ok(off(shown(0.985, a, 60 * P.size), told.uEven) < 0.004, 'a pixel that has many cusps in it');
      }
      assert.ok(off(shown(0, 0, 1e-4), still) < 0.004, 'nothing is added where the waves are'); assert.ok(off(shown(0, 0, 2 * P.size), told.uEven) < 0.004, 'the far copies are as light as the whole picture');
    }
  }
});

test('the three nets of the Pool without a coloring are three tints of sunlight: each has a hue of its own, and the light is one', () => {
  for (const dark of [true, false]) {
    const set = setOn('o', '', 'pool'), deep = set.extra[0], spread = spreadOf(set, watersOf(set), 30), lines = [0, 1, 2].map((j) => intoLab(poolAs(set, dark, (tile) => [[tile === j ? -1 / deep : 0, 0, 0, 0], [0, 0, 0, 0]], spread)([0, 1, 2].map(() => 0)[j])));
    for (const [i, j] of [[0, 1], [1, 2], [0, 2]]) { const off = len([1, 2].map((e) => lines[i][e] - lines[j][e])); assert.ok(off > 0.02 && off < 0.12, `${dark ? 'night' : 'day'}: the nets ${i} and ${j} are ${off.toFixed(3)} apart`); assert.ok(Math.abs(lines[i][0] - lines[j][0]) < 1e-3, 'as light as one another'); }
  }
});

test('the card is told of every field that there is, with its ink and its way; and the inks\' mean that the Gems go over into is that of what is there in every copy, whatever that changes them into', () => {
  for (const [sig, law] of [...LAWS, ['*442', 'c2.1.1.1'], ['*442', 'p4.1032.0213.0123_t2.0.1.0'], ['o', 'g0.2_c8.1.0']]) {
    for (const { id } of EQUATIONS) { const set = setOn(sig, law, id); assert.deepEqual(pictureOf(set, true).uFields, fieldsIn(set, 0).map(({ tile, isBack, inks }) => [tile, inks[0].ink, isBack ? 1 : 0]), `${id} on ${sig} ${law}`); }
    const set = setOn(sig, law, 'crystal'), told = pictureOf(set, true), inks = Array.from({ length: set.K }, (_, i) => set.inks[i % set.inks.length].a);
    set.piece.kinds.forEach((_, vi) => {
      const shown = fieldsIn(set, vi).flatMap(({ inks: its }) => its.map(({ ink }) => inks[ink]));
      all3((e) => assert.ok(Math.abs(fromLight(shown.reduce((s, t) => s + toLight(t[e]), 0) / shown.length) - told.uMean[e]) < 1e-9, `${sig} ${law}, copy ${vi}`));
    });
  }
});

test('over a wall each net goes on where it was: a pixel beside one shows the light that it shows alone, though its neighbor has another copy\'s colors and its other side', () => {
  // (how quickly the water's lens changes over a pixel is told by the one beside it, net for net. Where the two have them in another order every line has a dim seam along the wall)
  for (const [sig, law] of [['*442', 't2.1.1.1'], ['333', 'c3.1.1_t3.1.1'], ['632', 'c6.1.2_t6.1.2'], ['333', 'g0.1_c3.1.1_t3.1.1'], ['*442', 'g0.1_c2_t2.1.1.1'], ['*442', 'g0.1_c3_t2.1.1.1']]) {
    const set = setOn(sig, law, 'pool'), { piece: P, K, families, seen, shows } = set, sh = shader(FIELD_FS.E), its = new Map();
    // (water that is alike everywhere, and keeps to the law: what a kind of copy makes of a field is the field that stands there, the kinds that no copy has left out. And for how high it stands, which the nets of a family go by, as well)
    const met = new Set([0]); for (const v of met) for (const { vi } of P.walls) met.add(P.mul[v * P.N + vi]);
    for (let c = 0; c < (P.n > 1 ? 1 : families); c++) for (const { t, p, f, late } of [...met].map((v) => P.kinds[v])) { const first = c % P.n, turn = turnBy(-TAU * (t + (late?.[first] ?? 0))); its.set((p[first] ?? first) + (c - first) + families * (seen > 1 && f ? 1 : 0), [[1.9, 0.4 + 0.7 * c], [-0.6, 1.1 - c]].flatMap((b) => times(turn, b))); }
    const water = Object.assign(([u]) => its.get(Math.min(shows - 1, Math.floor(u * shows))) ?? [0, 0, 0, 0], { size: [W * shows, H] }), bend = Object.assign(([u]) => [0, 0, ...(water([u]).slice(0, 2).map((v) => 0.4 * v))], { size: [W * shows, H] });
    sh.set({ ...pictureOf(set, true), uAcross: shows, uCells: [W, H], uGrid: [0, 0, 1 / W, 0], uDark: 1, uDpr: 1, uEven: [0, 0, 0], uPiece: 1, uKinds: kindsOf(P), uKindCount: P.N, uField: water, uSlope: bend, uSpread: () => [0.42, 0.31, 0.38, 0.9], uRest: () => [0, 0, 0, 0] });
    let lit = 0;
    for (const { vi } of P.walls) for (const s of [0.05, 0.3, 0.55, 0.8]) {
      sh.set({ uPhase: turnBy(TAU * s) });
      let kind = 0;
      const look = () => sh.call('shown', [0.4, 0.5], kind, 1e-4, 1, 1, 1), alone = look(), there = beside((n) => { kind = n === 1 ? vi : 0; }, look);
      lit = Math.max(lit, ...alone.slice(0, 3));
      assert.ok(alone.every((v, e) => Math.abs(v - there[e]) < 1e-3), `${sig} ${law}, over a wall of the kind ${vi} at ${s}: ${there.slice(0, 3).map((v) => v.toFixed(3))}, and ${alone.slice(0, 3).map((v) => v.toFixed(3))} alone`);
    }
    assert.ok(lit > 0.3, `${sig} ${law}: there is light, ${lit.toFixed(2)}, for ${K} inks`);
  }
});

test('where there is no wave at all, before the first ring comes by and at the tip of a cusp, the picture is a number, also on a card to which an angle of nothing is none', () => {
  // (the card's own language leaves open what atan(0, 0) is. On an M4 it is no number, and the nearest beat of a family was one below nought; that a color was seen there is that chip's own doing. A reader's probe, Fri 1 Jan 2027)
  const angle = 'float angleOf(float y, float x) { return x == 0.0 && y == 0.0 ? 0.0 / 0.0 : atan(y, x); }\n', text = FIELD_FS.E.replace(FIELD_LOOK_GLSL, () => angle + FIELD_LOOK_GLSL.replace(/\batan\(/g, 'angleOf(')), sh = shader(text), plain = shader(FIELD_FS.E), none = Object.assign(() => [0, 0, 0, 0], { size: [W, H] });
  assert.ok(text.split('angleOf(').length > 3, 'the looks ask for an angle');
  for (const [sig, law] of LAWS) for (const { id, look } of EQUATIONS) for (const dark of [true, false]) {
    const set = setOn(sig, law, id), { piece: P, shows } = set, told = { ...pictureOf(set, dark), uAcross: shows, uCells: [W, H], uGrid: [0, 0, P.size / W, 0], uDark: dark ? 1 : 0, uDpr: 1, uKinds: kindsOf(P), uKindCount: P.N, uField: none, uSlope: none, uSpread: () => [0.42, 0.31, 0.38, 0.9], uRest: () => [0, 0, 0, 0] };
    for (const s of [0.04, 0.29, 0.53, 0.81]) for (const upp of [1e-4, 0.1 * P.size]) {
      const [got, want] = [sh, plain].map((one) => { one.set({ ...told, uPhase: turnBy(TAU * s) }); return one.call('shown', [0.4 * P.size, 0.5 * P.size], P.N - 1, upp, 1, 1, 1); });
      assert.ok(got.every((v, e) => Math.abs(v - want[e]) < 1e-6), `${NAMES[look]} on ${sig} ${law || 'without a law'}, ${dark ? 'dark' : 'light'}, at ${s}: ${got} where nothing is, and ${want} on a card that has an angle for it`);
    }
  }
});

test('nothing that makes a pixel dear stands in the picture\'s text again: no list that is written at a place the picture tells, no whole number divided by another for each field, no power for each ink', () => {
  // (float f[8], written at goesTo(…), lay in the slow memory of an Apple card; goesTo divided four times for each field and beat; toLight was asked of each ink at each pixel. With them the Crystal took 5.0 ms of an M4 for his iPad's picture of 3*3, and 2.7 without: Fri 1 Jan 2027)
  const code = FIELD_LOOK_GLSL.replace(/\/\/[^\n]*/g, '');
  assert.deepEqual(code.match(/^\s+(?:float|int|vec[234])\b[^;=(]*\w\[\d+\]/gm), null, 'a list of its own');
  assert.ok(!code.includes('%'), 'a remainder');
  assert.deepEqual(code.match(/toLight\(uTone/g), null, 'an ink made light');
  for (const kind of ['H', 'E', 'S']) {
    // (WebGL 2 promises a fragment shader 224 rows of uniforms, and a phone of his has thirteen textures: LESSONS.md, section 5)
    const text = FIELD_FS[kind].replace(/\/\/[^\n]*/g, '').replace(/uniform \w+ \{[^}]*\}/g, ''), rows = [...text.matchAll(/^uniform\s+(?:highp\s+|mediump\s+|lowp\s+)?(\w+)\s+([^;]+);/gm)].flatMap(([, type, names]) => names.split(',').map((n) => (type.startsWith('mat') ? Number(type[3]) : 1) * Number(/\[(\d+)\]/.exec(n)?.[1] ?? 1)));
    assert.ok(rows.reduce((a, b) => a + b, 0) < 224 && (text.match(/uniform (?:highp )?sampler2D [^;]+;/g) ?? []).join().split(',').length <= 13, `${kind}: ${rows.reduce((a, b) => a + b, 0)} rows of uniforms`);
  }
});
