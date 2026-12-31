// jet-packets.js — what the jets and the wells give the fluid in one step: their push and sway, their flashes, the colour of their
// ink, their sparks; outputs fluid-gl.js splat packets.

import { TAU } from './hyp.js';
import { clamp, mix3 } from './gl-math.js';
import { JET_INKS } from './ink-palette.js';
import { MAX_JETS, TUNE } from './jet-look.js';
import { nearMirror, NOZZLE_MOST } from './nozzle.js';
import { toldOf } from './fluid-domain-copies.js';

/** The ink a jet or a well is drawn in: its own of JET_INKS, or under a colour symmetry the ink of its slot (buildJets). */
export const inkOfJet = (jet) => jet.hue || JET_INKS[jet.ink % JET_INKS.length];

/** And the one it has in its round `k`: where time by itself moves the colours ("Time + Color") each blow is of the next one (`hues`, one for each beat of the period: jet-copies.js, inkCopy). */
const inkIn = (o, k) => (o.hues ? o.hues[((k % o.hues.length) + o.hues.length) % o.hues.length] : inkOfJet(o));

/** How long the waves of a jet's push and of its sway are (seconds). */
const WAVE_SEC = 5.3, SWAY_SEC = 7.9;

const smooth = (x) => x * x * (3 - 2 * x);

/** How long a well's ink takes to go from one tone of its colour to the other and back (seconds). */
export const WELL_SEC = 11;

// At a simultaneous colour conflict a neutral is invariant under every
// permutation. Keep the two tone levels of the palette for Fill and daylight.
const grayTone = key => Array(3).fill(JET_INKS.reduce((s, ink) => s + ink[key][0] + ink[key][1] + ink[key][2], 0) / (3 * JET_INKS.length));
const neutralWellInk = { a: grayTone('a'), b: grayTone('b') };
const wellInk = (w, k) => w.mixedTc ? neutralWellInk : inkIn(w, k);

/** The colour of a well at the time t: its feature's ink, drifting slowly between its two tones (a well that changed tone with the bands would blink). `period`: under a timing, the one period everything keeps (seconds); `k`: the round that it is in. */
export function wellColor(jet, t, period = 0, k = 0) {
  const ink = wellInk(jet, k);
  return mix3(ink.a, ink.b, 0.5 + (jet.tone ? -0.5 : 0.5) * Math.sin((TAU * t) / (period > 0 ? period : WELL_SEC + 0.7 * (jet.fi || 0)) + 1.3 * (jet.fi || 0)));
}

/** The colour a jet's ink has at the time t (seconds). */
export function jetColor(jet, t) {
  const ink = inkOfJet(jet);
  // two tones in turn, with a soft edge between the bands
  const ph = (t / TUNE.band + 0.37 * jet.index) % 2, tri = ph < 1 ? ph : 2 - ph;
  return mix3(ink.a, ink.b, smooth(clamp((tri - 0.3) / 0.4, 0, 1)));
}

/**
 * The flashes of the `glow` look. A jet flashes once in FLASH_SEC seconds, and a little more by its number, so that no
 * two keep step; the golden section sets them apart at the start. A flash comes up in FLASH_UP of that time and dies
 * away with FLASH_DOWN of it for its time constant. A well gives ink for WELL_ON of its own round (WELL_FLASH_SEC).
 */
export const FLASH_SEC = 4.6, FLASH_UP = 0.07, FLASH_DOWN = 0.2, WELL_FLASH_SEC = 6.2, WELL_ON = 0.16;
const GOLD = 0.6180339887498949, frac = (x) => x - Math.floor(x);
/** A flash, by how far through its round the jet is (0 to 1): 0 between two flashes, 1 at the peak. */
const flashAt = (ph) => (ph < FLASH_UP ? smooth(ph / FLASH_UP) : Math.exp(-(ph - FLASH_UP) / FLASH_DOWN));
/** How far through its round the jet of number k is at the time t (seconds), 0 to 1. */
const roundAt = (k, t) => frac(t / (FLASH_SEC + 0.43 * (k % 5)) + GOLD * k);
/** How far into its flash that jet is: 0 between two flashes, 1 at the peak. */
export const jetFlash = (k, t) => flashAt(roundAt(k, t));
/**
 * Out-of-sync dark-ink contrast phase in [0, 1] for jet `k` at time `t`.
 * Cycles black and non-black fluid in balanced proportions (ph in [0.46, 0.94],
 * integral 0.44; avoiding sub-texel stereo edge clipping on S while clearing H/E ponds).
 */
export const jetDarkMix = (k, t) => darkAt(roundAt(k, t));
/** The same, by how far through its round the jet is (0 to 1). */
function darkAt(ph) {
  if (ph <= 0.46 || ph >= 0.94) return 0;
  if (ph < 0.50) return smooth((ph - 0.46) / 0.04);
  if (ph > 0.90) return smooth((0.94 - ph) / 0.04);
  return 1;
}
/**
 * How far a nozzle narrower than the full size stands open meanwhile (0 to 1): only while its ink is black, for black ink on a black ground widens no stream. With narrow black ink the ink of the beat before stayed bare at its sides: two grey eyes
 * beside each mouth of the page's own opening view close up, grey-green commas beside the green ones of *442, blue strips along the yellow stem of *2222 (QUEUE.md, item 73; Wed 30 Dec 2026).
 * It opens and shuts in 0.04 of the round each, and takes longer where it has farther to go than at 0.8: 0.1 from 0.6 on. In 0.04 the mouths of *4• at 0.5, black in the middle of bright ink, shrank to half their width in a sixth of a second.
 */
const openAt = (ph) => { const edge = 0.04 * clamp(4 * (Math.min(BLACK_WIDE, NOZZLE_MOST / TUNE.ink) - 1), 1, 2.5); return darkAt(ph) < 1 ? 0 : smooth(Math.min(1, (ph - 0.5) / edge, (0.9 - ph) / edge)); };
/**
 * Black ink is laid so many times as wide as the ink with light in it, up to the full size, which it has from a nozzle of a half on. Beside a very small nozzle nothing stays bare: there black as wide as at the full size cut the thin old threads that
 * run past the mouth, and nobody could see by what (at 0.2 the outlines of the petals of *442).
 */
const BLACK_WIDE = 2;

/**
 * The jets' time under a colouring or a timing ("Time + Color"). Everything a jet does in time (its flash, its sway,
 * its push, the bands of its two tones) keeps ONE period there, so that the whole of the jets comes round, and the
 * copy of the value v does at the time t what the home copy did a part τ(v) of the period before. A jet's own place
 * in the round is its nozzle's, the same in every copy. `back`: the copy's round runs backwards (its value turns
 * time round): its own time is then that time counted the other way.
 *   { ph (how far through the round, 0 to 1), a (the same as an angle), tl (its own time, seconds) }
 */
export function tcClock(period, tph, t, back = false) {
  const x = t - (tph || 0) * period, tl = back ? -x : x, ph = frac(tl / period);
  return { ph, a: TAU * ph, tl };
}
/** How far through its round a jet is when the flower that it makes is full: the flash has opened it, and the dark of the round has not come yet. */
const FULL = 0.2;
/**
 * From here on in its round a jet, or a well, has the next round's ink, where time moves the colours: in the middle of its dark part, in which nobody sees it change. Where there is no dark part (Fill; and by day, when no ink is black) the one ink goes over
 * into the next in OVER of the round. What has left the nozzle keeps the colour that it had, so nothing leaps anywhere.
 */
const NEXT = 0.7, OVER = 0.1;
/** Which round's ink that is, and how much of it there is yet, into `out`: { round, over }, for what is `x` rounds on in its own time and so `ph` through one of them. (Told from the part that is gone, for the two to agree at the turn itself.) */
function readRound(out, x, ph) {
  const isNext = ph >= NEXT;
  out.round = Math.round(x - ph) + (isNext ? 1 : 0);
  out.over = isNext ? smooth(clamp((ph - NEXT) / OVER, 0, 1)) : 1;
}
/**
 * How often the flower that the jet `j` belongs to is full, and one time when it is, seconds of the jets' clock: { every, at }. Play brings
 * the flowers to the middle of the picture by it (play-legs.js). Each jet has a round of its own; under "Time + Color" all have the one
 * period, and `v` is the value of the copy that the flower is seen in: the jet's time is that value's after its own at home (jet-copies.js,
 * timeCopies). It opens once in a beat, whatever colour it has then. Null where the streams are even, and nothing opens.
 */
export function jetBloom(set, j, v = null) {
  if (set.tc && set.tc.period > 0) {
    const { period, m, beats = 1 } = set.tc, full = FULL - GOLD * (j.beatBy || 0), part = (beats * ((v ? v.t : 0) + (v?.r ? -1 : 1) * (j.tct || 0))) / m;
    return { every: period, at: period * (!!v?.r !== !!j.tcr ? part - full : part + full) };
  }
  const every = FLASH_SEC + 0.43 * (j.index % 5);
  return TUNE.flash > 0 ? { every, at: every * (FULL - GOLD * j.index) } : null;
}
/** A well throws sparks for this part of the time it gives ink (the first, while the ink is at its hottest). */
export const SPARK_WELL_ON = 0.35;
/** How many things can throw sparks at once (fluid-gl.js keeps a colour and a push for each): the jets, then the wells. */
export const SPARK_EMITTERS = 40;
/** The colour of a spark of this ink: nearly white on a dark ground; on a light one the ink's own deeper tone, whole (a drop of it). */
export function sparkTint(ink) {
  if (TUNE.sparkDay > 0) return [ink.a[0], ink.a[1], ink.a[2]];
  const w = clamp(TUNE.sparkWhite, 0, 1), c = ink.b;
  return [c[0] + (1 - c[0]) * w, c[1] + (1 - c[1]) * w, c[2] + (1 - c[2]) * w];
}
/** Where in its round the well of number i is at the time t: it gives ink while this is under WELL_ON. */
export const wellPhase = (i, t) => frac(t / (WELL_FLASH_SEC + 0.37 * (i % 7)) + GOLD * i + 0.31);

// Fit a full bright/dark cycle between successive arrivals at a shared
// site. Each flash starts at its requested time, while the total duty and
// packet budget stay those of one well. The last interval wraps through 0.
//
// Arrivals whose time runs backwards (`phasesBack`) are the same rounds read
// the other way: each ends at its requested time, and its cycle is fitted
// between it and the arrival before. Where a site has both, the round that is
// nearer its own beginning has the site, and the other one comes back as
// `other`: at the moment a mirror of time stands on, the two are as far in.
//
// `round`: which of its rounds the arrival is in, counted in its own time from
// where it began, and `nextRound` which one the next arrival will begin with:
// where time moves the colours each has the ink of its own.
function sharedWellClock(w, period, t) {
  const lead = GOLD * (w.src || 0) + 0.31, x = t / period, from = frac(GOLD * (w.src || 0)) + 0.31;
  let fwd = null, back = null;
  if (w.phases) {
    const a = w.phases;
    // Give identical boundary samples the same side of a flash even when
    // subtracting a third of a period rounds in opposite directions.
    const now = frac(t / period + lead + 1e-12);
    let i = a.length - 1;
    while (i > 0 && a[i].tph > now) i--;
    if (now < a[i].tph) i = a.length - 1;
    const pulse = a[i], next = a[(i + 1) % a.length], gone = frac(now - pulse.tph), whole = frac(next.tph - pulse.tph) || 1;
    const ph = gone / whole;
    fwd = { pulse, next, ph, tl: (ph - lead) * period, other: null, round: Math.round(x + from - pulse.tph - gone), nextRound: Math.round(x + from - next.tph - gone + whole) };
  }
  if (w.phasesBack) {
    const a = w.phasesBack, n = a.length;
    // (a round run backwards is at frac(its offset − t/T + lead): it ends where this, less the lead, comes to its offset)
    const now = frac(t / period - lead - 1e-12);
    let i = 0;
    while (i < n - 1 && a[i].tph < now) i++;
    if (a[i].tph < now) i = 0;
    const pulse = a[i], next = a[(i + n - 1) % n], gone = frac(pulse.tph - now), whole = frac(pulse.tph - next.tph) || 1;
    const ph = gone / whole;
    back = { pulse, next, ph, tl: (ph - lead) * period, other: null, round: Math.round(pulse.tph - x + from - gone), nextRound: Math.round(next.tph - x + from - gone + whole) };
  }
  if (!fwd || !back) return fwd || back;
  const first = fwd.ph <= back.ph ? fwd : back;
  first.other = first === fwd ? back : fwd;
  return first;
}

const mixTo = (c, target, w) => { c[0] += (target[0] - c[0]) * w; c[1] += (target[1] - c[1]) * w; c[2] += (target[2] - c[2]) * w; };
const mixWhite = (c, w) => { c[0] += (1 - c[0]) * w; c[1] += (1 - c[1]) * w; c[2] += (1 - c[2]) * w; };
const DARK_PLUME_INK = [0, 0, 0];

// What every jet and every well of one step is told: written anew at each step (openStep), so that a step allocates nothing for it.
const now = {
  t: 0, step: 0, speed: 0, turned: false, kind: '',
  tick: 0, every: 1,                         // a well gives its ink once in `every` steps
  period: 0, bands: 0,                       // "Time + Color": the one period of everything (0: none; where time moves the colours, a beat), and a jet's bands in it
  flashing: false, hot: 0, dark: 0,          // the look: in flashes, how white at their peak, how black between them
  sparkRate: 0, sparkWell: 0, jetSparkSlots: 0, wellSlot0: 0,
};
const SPARK_SLOTS = SPARK_EMITTERS - 4;

/** What of a step goes by its moment alone. */
function openMoment(set, t, dt, speed, turned) {
  now.t = t;
  now.step = clamp(dt, 1 / 240, 1 / 20);
  now.speed = speed;
  now.turned = turned;
  now.kind = set.kind;
  now.flashing = TUNE.flash > 0;
  now.hot = now.flashing ? clamp(TUNE.hot, 0, 1) : 0;
  now.dark = now.flashing && now.hot > 0 && TUNE.darkPlume > 0 ? clamp(TUNE.darkPlume, 0, 1) : 0;
  const sparking = now.flashing && !(TUNE.sparkOff > 0);
  now.sparkRate = sparking ? Math.max(0, TUNE.sparks) : 0;
  now.sparkWell = sparking ? Math.max(0, TUNE.sparkWell) : 0;
  // (a colouring or a timing is on: one period for everything, and each copy its own part of it behind: tcClock)
  now.period = set.tc && set.tc.period > 0 ? set.tc.period : 0;
  now.bands = now.period > 0 ? 2 * Math.max(1, Math.round(now.period / (2 * TUNE.band))) : 0;
  now.wellSlot0 = Math.max(MAX_JETS, set.jets.length);
  // Sparks have a fixed pool independent of dye. Never light only part of an orbit: a source has as many jets as the piece has copies (tc-inks.js, copiesOn), which with colours over the walls are fewer than there are kinds of copy.
  now.jetSparkSlots = SPARK_SLOTS - SPARK_SLOTS % (set.tc?.coverage?.copies || 1);
}
function openStep(set, t, dt, speed, turned) {
  openMoment(set, t, dt, speed, turned);
  now.every = Math.max(1, Math.round(TUNE.every));
  now.tick = set.tick = ((set.tick || 0) + 1) % 1048576;
}

// Where a jet is in its round: `ph` through its bands (0 to 2), `fl` its flash, `dark` its dark part and `open` how far its nozzle is open in that;
// the angles of its slow waves, of its push, its sway and its turn; and which round it is by its ink (readRound).
const beat = { ph: 0, fl: 0, dark: 0, open: 0, push: 0, sway: 0, turn: 0, round: 0, over: 1 };
/** That, for the jet j at the time t. `back`: its round runs backwards ("Time + Color"). */
function readBeat(j, t, back) {
  // (by day, and in Fill, nothing is black)
  const opens = now.dark >= 1;
  if (now.period > 0) {
    const s = j.beatBy || 0, ck = tcClock(now.period, j.tph, t, back), fph = frac(ck.ph + GOLD * s);
    beat.ph = frac(0.5 * (now.bands * ck.ph + 0.37 * s)) * 2;
    beat.fl = now.flashing ? flashAt(fph) : 0;
    beat.dark = now.flashing ? darkAt(fph) : 0;
    beat.open = opens ? openAt(fph) : 0;
    beat.push = ck.a + 1.7 * s; beat.sway = ck.a + 2.4 * s; beat.turn = 2 * ck.a + s;
    // (counted from its own place in the round, and not from all that its number comes to: so all of the picture is in one round, or in two that follow each other)
    if (j.hues) readRound(beat, ck.tl / now.period + frac(GOLD * s), fph);
    return;
  }
  const k = j.index, tauT = TAU * t;
  beat.ph = (t * (1 / TUNE.band) + 0.37 * k) % 2;
  beat.fl = now.flashing ? jetFlash(k, t) : 0;
  beat.dark = now.flashing ? jetDarkMix(k, t) : 0;
  beat.open = opens ? openAt(roundAt(k, t)) : 0;
  beat.push = tauT / (WAVE_SEC + 0.61 * k) + 1.7 * k; beat.sway = tauT / (SWAY_SEC + 0.83 * k) + 2.4 * k; beat.turn = tauT * (1 / (2.6 * SWAY_SEC)) + k;
}

/**
 * The colour of a jet's ink where its bands, its flash and its dark part stand (`beat`): its two tones in turn with a soft
 * edge between them, drawn to black through the dark part of its round and to white in its flash.
 */
function shade(ink) {
  const { ph, fl } = beat, darkMix = now.dark * beat.dark;
  const tri = ph < 1 ? ph : 2 - ph, color = mix3(ink.a, ink.b, smooth(clamp((tri - 0.3) / 0.4, 0, 1)));
  if (darkMix > 0) mixTo(color, DARK_PLUME_INK, darkMix);
  else if (now.hot > 0 && fl > 0) mixWhite(color, now.hot * fl * fl);
  return color;
}

/** The same of the jet j, in the ink of the round that it is in, or between two. */
function shadeOf(j) {
  const color = shade(inkIn(j, beat.round));
  if (j.hues && beat.over < 1) mixTo(color, shade(inkIn(j, beat.round - 1)), 1 - beat.over);
  return color;
}

/** How far a jet or a well that has just appeared has come up (0 to 1). */
const liveOf = (o) => (o.live === undefined ? 1 : smooth(clamp(o.live, 0, 1)));

/**
 * Where the jet j lays its ink at each of its copies, in their order (on a flat piece at its one place), if that is not where it blows; else null.
 * A nozzle beside a mirror and its image in that are one plume, whose two inks just meet on the mirror at the full size. Narrower ones left a dark line between them, and in the window of a zoom a hard black one: in the page's own opening view, at the
 * size that it opens with (Tue 29 Dec 2026). So the ink stands as much nearer to the mirror as it is narrower, and a little more (`nearMirror`; `off`, `to`: jets.js, tellMirror). The plume is whole at every size then, and only slimmer. The push stays, for the flow is the same at any size. `size`: that of the nozzles, where another is asked than they have now (the film of time that runs backwards keeps what was laid before: fluid-mouths-gl.js).
 */
export function inkPlaces(j, size = TUNE.ink) {
  if (!(j.off > 0 && size < 1)) return null;
  if (j.laidFor !== size) {
    const d = (1 - nearMirror(size)) * j.off, isH = !!j.q, [c, s] = j.uv ? [1, d] : isH ? [Math.cosh(d), Math.sinh(d)] : [Math.cos(d), Math.sin(d)];
    const goTo = (p, way) => p.map((x, i) => c * x + s * way[i]), long = 1 + (1 - nearMirror(size)) * (j.behind || 0), k = Math.sqrt(1 - 1 / long);
    j.laidFor = size;
    j.laidAt = j.uv ? [goTo(j.uv, j.to)] : j.copies.map((o) => goTo(isH ? o.q : o.p, o.to));
    j.longBy = (j.uv ? [j.ahead] : j.copies.map((o, i) => aheadAt(o, j.laidAt[i]))).map((a) => a.map((x) => k * x));
  }
  return j.laidAt;
}
/** The way that the copy `o` of a jet blows, taken along the shortest line to the place p: on the ball a way of space, on the hyperbolic plane by the disc's two directions at the place, which turn as one goes. */
function aheadAt({ a, p: s, q }, p) {
  if (s) { const by = (a[0] * p[0] + a[1] * p[1] + a[2] * p[2]) / (1 + s[0] * p[0] + s[1] * p[1] + s[2] * p[2]); return a.map((x, i) => x - by * (s[i] + p[i])); }
  const x = (1 + q[2]) * (1 + p[2]) - q[0] * p[0] - q[1] * p[1], y = q[1] * p[0] - q[0] * p[1], n = x * x + y * y, c = (x * x - y * y) / n, on = (2 * x * y) / n;
  return [c * a[0] - on * a[1], on * a[0] + c * a[1]];
}
/**
 * And how much longer than wide the nozzle is there, along its jet, by as many of its widths as it went back by radii (`behind`): before a mirror by itself the fluid goes away from the mirror, slowly near to it, and what goes through a nozzle so near takes little ink along. With the
 * place alone the streams of ** at 0.2 were lit over 10.3 % of a fine picture, and they are over 14.6 (Wed 30 Dec 2026); at 0.8 its picture has 12 of a hundred more light, and is lit over 40.4 % for 38.5. It is Orbiflow Mini's rule (fromNozzle, mini/prints/jets/stream.js), whose entry
 * says what else was tried: two hard ends drew a bright thread through the stream, and as long as the whole way back it got no finer under the slider.
 * As the programs are told it (asRound, fluid-shaders-common.js), at each copy: the jet's way where its ink is laid, whose length squared is 1 - 1 / (how many times as long as wide).
 */
export const inkLongs = (j, size = TUNE.ink) => (inkPlaces(j, size) ? j.longBy : null);
/** How large a jet's nozzle is where its dark part stands (`beat`): the size that is set, and more while its ink is black (openAt, BLACK_WIDE). */
const sizeNow = () => TUNE.ink + Math.max(0, Math.min(NOZZLE_MOST, BLACK_WIDE * TUNE.ink) - TUNE.ink) * beat.open;
/** How wide a jet of the radius r lays its ink where its flash and its dark part stand (`beat`); `live`: how far it has come up. */
const inkRadius = (r, live) => sizeNow() * r * (0.34 + 0.66 * live) * (!now.flashing ? 1 : now.dark * beat.dark > 0 ? 0.84 + 0.26 * now.dark * beat.dark : 0.8 + 0.45 * beat.fl);
/**
 * How many times as fast a jet lays its ink as one of the full size does (nozzle.js). The flow is the same at any size, so what passes a nozzle that is five times as narrow is under it for a fifth of the time: laid as fast as ever
 * its streams had so much less ink in them, and were dim. What a parcel of the fluid gets goes by the rate times the width, over its speed, and with this it is the same at any size.
 */
export const inkRate = (size = TUNE.ink) => (size > 0 ? Math.max(1, 1 / size) : 1);

/** How many whole sparks `o` throws in this step, of `rate` a step: what is over is kept for the next. */
function sparksDue(o, rate) {
  const n = Math.floor((o.sparkAcc = (o.sparkAcc || 0) + rate));
  if (n > 0) o.sparkAcc -= n;
  return n;
}

/** The packet of the jet j, which stands in the place ji of the list. */
function jetPacket(j, ji) {
  const { kind, step } = now;
  const r = j.wide === undefined ? j.radius : j.wide, live = liveOf(j);
  const u0 = now.speed * (j.base || r);
  const u = (j.up && TUNE.up > u0 ? TUNE.up : u0) * j.gain;
  // The colour it had a step before. A window lays a stream's ink in the colour of the moment the fluid left the
  // nozzle, between the two (zStreamInk of stream-ink.js): a ramp of colour laid whole at every step is a stair.
  // (Not asked on the sphere, whose window lays the soft spot.)
  let colorWas = null;
  if (kind !== 'S') { readBeat(j, now.t - step, j.tback); colorWas = shadeOf(j); }
  readBeat(j, now.t, j.tback);
  const color = shadeOf(j), { fl } = beat;
  const wave = now.flashing ? 0.58 + 1.05 * fl + 0.18 * beat.dark : 0.78 + 0.22 * Math.sin(beat.push);
  const ang = TUNE.sway * j.sway * Math.sin(beat.sway) + (j.turn ? 0.25 * j.turn * Math.sin(beat.turn) : 0);
  const push = ((u * u) / (2 * r)) * step * wave * live;
  const ca = push * Math.cos(ang), sa = push * Math.sin(ang);
  const size = sizeNow(), dyeRadius = inkRadius(r, live), rate = inkRate(size), at = inkPlaces(j, size), long = inkLongs(j, size);
  let pkt;
  if (kind === 'E') {
    pkt = { kind: 'E', uv: j.uv, v: [ca * j.ahead[0] + sa * j.left[0], ca * j.ahead[1] + sa * j.left[1]], color, colorWas, radius: r, dyeRadius, inkRate: rate, stream: true };
    if (at) { pkt.inkUv = at[0]; pkt.inkLong = long[0]; }
  } else {
    const jc = j.copies, nc = jc.length, copies = new Array(nc), isH = kind === 'H';
    for (let ci = 0; ci < nc; ci++) {
      const c = jc[ci], vx = ca * c.a[0] + sa * c.l[0], vy = ca * c.a[1] + sa * c.l[1];
      copies[ci] = isH ? toldOf(c, { q: c.q, v: [vx, vy] }) : { p: c.p, v: [vx, vy, ca * c.a[2] + sa * c.l[2]] };
      if (at) { copies[ci].ink = at[ci]; copies[ci].long = long[ci]; }
    }
    // (the sphere's window keeps its soft spot: STREAM_INK's note, fluid-zoom-core.js, has what a ribbon did there)
    pkt = isH ? { kind: 'H', copies, color, colorWas, radius: r, dyeRadius, inkRate: rate, stream: true } : { kind: 'S', splats: copies, copies, color, radius: r, dyeRadius, inkRate: rate };
  }
  if (now.sparkRate > 0 && kind !== 'S' && fl > 0.15 && live > 0.5 && ji < now.jetSparkSlots) {
    const n = sparksDue(j, now.sparkRate * fl * fl * step);
    if (n > 0) Object.assign(pkt, { sparks: n, sparkFrom: ji, sparkKick: TUNE.sparkKick * u, sparkSpread: TUNE.sparkSpread, sparkRho: 0.9 * r, sparkSize: TUNE.sparkSize * (j.base || r), sparkTint: sparkTint(inkIn(j, beat.round)) });
  }
  return pkt;
}

// What a well gives: its colour and how wide it is, whether that is of its dark part, how far it is through its round, the arrival it is of, and which round that is by its ink.
const spring = { color: null, R: 0, live: 0, dark: false, wph: 0, pulse: null, round: 0, over: 1 };
/** Reads that, for the well wl at this moment. Gives whether it lays anything. */
function readWell(wl) {
  const { t, period, flashing, hot } = now;
  let site = wl;
  if (now.turned) {
    if (wl.fwdOnly !== undefined) { if (!wl.fwdOnly) return false; site = wl.fwdOnly; } else if (wl.tfwd === false) return false;
  }
  const live = liveOf(wl);
  const shared = period > 0 && (site.phases || site.phasesBack) ? sharedWellClock(site, period, t) : null;
  const pulse = shared ? shared.pulse : wl;
  const wck = shared || (period > 0 ? tcClock(period, wl.tph, t, wl.tback) : null), own = wck && !shared ? frac(wck.ph + GOLD * (wl.src || 0) + 0.31) : 0;
  const wph = !flashing ? 0 : shared ? shared.ph : wck ? own : wellPhase(wl.index, t);
  const darkWell = flashing && hot > 0 && TUNE.darkPlume > 0 && !wl.deep && wph >= 0.46 && wph < 0.88;
  const brightWell = !flashing || (wph < WELL_ON && !(hot > 0 && pulse.mixedTc));
  if (!(live > 0) || !(brightWell || darkWell)) return false;
  // (which round it is in: a well's begins a little before the flash of its feature's jet, and has the ink of that one)
  spring.round = shared ? shared.round : 0; spring.over = 1;
  if (wl.hues && !shared) readRound(spring, wck.tl / period + frac(GOLD * (wl.src || 0)) + 0.31, own);
  const { round, over } = spring;
  const color = darkWell ? DARK_PLUME_INK.slice() : (wck ? wellColor(pulse, wck.tl, period, round) : wellColor(wl, t));
  if (over < 1 && !darkWell) mixTo(color, wellColor(pulse, wck.tl, period, round - 1), 1 - over);
  if (!flashing && shared) mixArrivals(color, shared, period);
  if (!darkWell && hot > 0) mixWhite(color, hot * (wl.deep > 0 ? 0.25 : 1) * 0.9 * (1 - wph / WELL_ON));
  // (a well is a round ball of ink too, and as much smaller where the nozzles are. Its ink has a rim and gathers in fluid that hardly goes past it, so it is laid as fast as ever)
  spring.color = color; spring.R = TUNE.ink * wl.radius * (0.2 + 0.8 * live); spring.live = live; spring.dark = darkWell; spring.wph = wph; spring.pulse = pulse;
  return true;
}

/** The packet of the well wl, or null where it gives nothing in this step. */
function wellPacket(wl) {
  if ((now.tick + 3 * wl.index) % now.every || !readWell(wl)) return null;
  const { kind } = now, { color, R, live, dark, wph, pulse, round } = spring;
  const pkt = kind === 'E'
    ? { kind: 'E', uv: wl.uv, v: [0, 0], color, radius: R, dyeRadius: R, inkOnly: true }
    : kind === 'H'
      ? { kind: 'H', copies: wl.copies, color, radius: R, dyeRadius: R, inkOnly: true, deep: wl.deep || 0 }
      : { kind: 'S', splats: wl.copies, copies: wl.copies, color, radius: R, dyeRadius: R, inkOnly: true };
  if (!dark && now.sparkWell > 0 && kind !== 'S' && !wl.deep && live > 0.5 && wph < SPARK_WELL_ON * WELL_ON && now.wellSlot0 + wl.index < SPARK_SLOTS) {
    const n = sparksDue(wl, now.sparkWell * now.step * now.every);
    if (n > 0) Object.assign(pkt, { sparks: n, sparkFrom: now.wellSlot0 + wl.index, sparkRadial: 1, sparkKick: TUNE.sparkWellKick * wl.radius, sparkRho: 0.5 * wl.radius, sparkSize: (TUNE.sparkSize * wl.radius) / Math.max(0.5, TUNE.well), sparkTint: sparkTint(wellInk(pulse, round)) });
  }
  return pkt;
}

/** The colour of the arrival `c` carried on to the next one's, each in its own round. */
function towardsNext(color, c, period) {
  if (wellInk(c.pulse, c.round) !== wellInk(c.next, c.nextRound)) mixTo(color, wellColor(c.next, c.tl, period, c.nextRound), smooth(c.ph));
}

/** In Fill a well gives ink all the time: at a shared site `color`, that of the round that has it, goes over into the others'. */
function mixArrivals(color, shared, period) {
  // Fill is continuous, so carry the colour to the next pulse without a jump.
  towardsNext(color, shared, period);
  // (a site that rounds reach from both ways of time: in Fill it has the two rounds' colours in equal parts, which
  // is the one colour that is the same read either way, and that does not jump where one round hands over to the other)
  if (!shared.other) return;
  const o = shared.other, c2 = wellColor(o.pulse, o.tl, period, o.round);
  towardsNext(c2, o, period);
  mixTo(color, c2, 0.5);
}

/**
 * Emitted jet/well packets for one simulation frame. `turned`: the jets of some copies catch (fluid-turn-gl.js), so a
 * site that copies reach from both ways of time lays the arrivals of those that run forwards alone (the loop leaves
 * out the jets of the others: the first packets are the jets', one each, in their order).
 */
export function jetPackets(set, t, dt = 1 / 60, speed = TUNE.speed, turned = false) {
  if (!set || !set.jets || !(set.jets.length || (set.wells && set.wells.length))) return [];
  openStep(set, t, dt, speed, turned);
  const nj = set.jets.length, out = new Array(nj);
  for (let ji = 0; ji < nj; ji++) out[ji] = jetPacket(set.jets[ji], ji);
  for (const wl of set.wells || []) { const pkt = wellPacket(wl); if (pkt) out.push(pkt); }
  return out;
}

// Where time runs backwards the film of the fluid (fluid-turn-gl.js) finds the ink of a place by a walk along the wind, and lays on the way what the mouths have
// laid there meanwhile. So it asks what they lay at any moment, whatever step is being taken.

/** The mouths that lay ink of the copies whose time runs forwards: the jets first, then the wells, each { o, copies or uv, well }. */
export function inkMouths(set) {
  const jets = (set?.jets || []).filter((j) => j.tfwd !== false), wells = (set?.wells || []).filter((w) => (w.fwdOnly !== undefined ? !!w.fwdOnly : w.tfwd !== false));
  return [...jets.map((o) => ({ o, well: false })), ...wells.map((o) => ({ o, well: true }))];
}
/**
 * The widest that any of them ever lays its ink, at any size of the nozzles: the list of those near a place is made once for a set of jets, and the size may change under it. (A width that has changed follows by degrees: easeJets.)
 */
export const inkReach = (mouths) => Math.max(NOZZLE_MOST, TUNE.ink) * mouths.reduce((most, { o, well }) => Math.max(most, well ? o.radius : 1.25 * Math.max(o.radius, o.wide || 0)), 0);
/** And how far from where it blows one of them ever lays any, at any size of the nozzles, where a spot is worth nothing past `radii` of its widths: a well as far as its rim. Beside a mirror a narrow nozzle lays its ink somewhere else, and is longer than wide there (inkPlaces, inkLongs). */
export function inkFar(m, radii) {
  const wide = inkReach([m]);
  return m.well ? wide : Math.max(...[1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1].map((size) => { const { by, long } = inkShift(m.o, size); return by + radii * size * wide * long; }));
}
/** How far from where it blows a jet lays its ink with nozzles of the size `size`, `by`, and how many times as long as wide its nozzle is there (inkPlaces, inkLongs): 0 and 1, but beside a mirror. */
export function inkShift({ off = 0, behind = 0 }, size = TUNE.ink) {
  const back = off > 0 && size < 1 ? 1 - nearMirror(size) : 0;
  return { by: back * off, long: 1 + back * behind };
}
/**
 * What each of them lays at the time t: into `out`, from `at` on and `stride` numbers apart, the ink's colour and how wide it is laid; below 0 a well's, which has a rim and fills
 * slowly, and 0 where nothing is laid. The ink of a nozzle that stands open (openAt) is black, and its red says how far that has come on its way to the full size: minus so much of it. For the walk is told of one size for all the time after
 * a picture of the film, and has to know how fast such an ink is laid, and where.
 */
export function inkAt(set, mouths, t, out, at = 0, stride = 4) {
  openMoment(set, t, 1 / 60, TUNE.speed, true);
  for (let i = 0; i < mouths.length; i++) {
    const { o, well } = mouths[i], k = at + i * stride;
    let color = null, wide = 0, open = 0;
    if (!well) { readBeat(o, t, o.tback); color = shadeOf(o); wide = inkRadius(o.wide === undefined ? o.radius : o.wide, liveOf(o)); open = TUNE.ink < NOZZLE_MOST ? (sizeNow() - TUNE.ink) / (NOZZLE_MOST - TUNE.ink) : 0; } else if (readWell(o)) { color = spring.color; wide = -spring.R; }
    out[k] = open > 0 ? -open : color ? color[0] : 0; out[k + 1] = color ? color[1] : 0; out[k + 2] = color ? color[2] : 0; out[k + 3] = wide;
  }
  return out;
}
