// jet-packets.js — what the jets and the wells give the fluid in one step: their push and sway, their flashes, the colour of their
// ink, their sparks; outputs fluid-gl.js splat packets.

import { TAU } from './hyp.js';
import { mix3 } from './gl-math.js';
import { JET_INKS } from './ink-palette.js';
import { MAX_JETS, TUNE, clamp } from './jet-look.js';

/** The ink a jet or a well is drawn in: its own of JET_INKS, or under a colour symmetry the ink of its slot (buildJets). */
export const inkOfJet = (jet) => jet.hue || JET_INKS[jet.ink % JET_INKS.length];

/** How long the waves of a jet's push and of its sway are (seconds). */
const WAVE_SEC = 5.3, SWAY_SEC = 7.9;

const smooth = (x) => x * x * (3 - 2 * x);

/** How long a well's ink takes to go from one tone of its colour to the other and back (seconds). */
export const WELL_SEC = 11;

// At a simultaneous colour conflict a neutral is invariant under every
// permutation. Keep the two tone levels of the palette for Fill and daylight.
const grayTone = key => Array(3).fill(JET_INKS.reduce((s, ink) => s + ink[key][0] + ink[key][1] + ink[key][2], 0) / (3 * JET_INKS.length));
const neutralWellInk = { a: grayTone('a'), b: grayTone('b') };
const wellInk = w => w.mixedTc ? neutralWellInk : inkOfJet(w);

/** The colour of a well at the time t: its feature's ink, drifting slowly between its two tones (a well that changed tone with the bands would blink). `period`: under a timing, the one period everything keeps (seconds). */
export function wellColor(jet, t, period = 0) {
  const ink = wellInk(jet);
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
/** How far into its flash the jet of number k is at the time t (seconds): 0 between two flashes, 1 at the peak. */
export function jetFlash(k, t) {
  return flashAt(frac(t / (FLASH_SEC + 0.43 * (k % 5)) + GOLD * k));
}
/**
 * Out-of-sync dark-ink contrast phase in [0, 1] for jet `k` at time `t`.
 * Cycles black and non-black fluid in balanced proportions (ph in [0.46, 0.94],
 * integral 0.44; avoiding sub-texel stereo edge clipping on S while clearing H/E ponds).
 */
export function jetDarkMix(k, t) {
  return darkAt(frac(t / (FLASH_SEC + 0.43 * (k % 5)) + GOLD * k));
}
/** The same, by how far through its round the jet is (0 to 1). */
function darkAt(ph) {
  if (ph <= 0.46 || ph >= 0.94) return 0;
  if (ph < 0.50) return smooth((ph - 0.46) / 0.04);
  if (ph > 0.90) return smooth((0.94 - ph) / 0.04);
  return 1;
}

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
function sharedWellClock(w, period, t) {
  const lead = GOLD * (w.src || 0) + 0.31;
  let fwd = null, back = null;
  if (w.phases) {
    const a = w.phases;
    // Give identical boundary samples the same side of a flash even when
    // subtracting a third of a period rounds in opposite directions.
    const now = frac(t / period + lead + 1e-12);
    let i = a.length - 1;
    while (i > 0 && a[i].tph > now) i--;
    if (now < a[i].tph) i = a.length - 1;
    const pulse = a[i], next = a[(i + 1) % a.length];
    const ph = frac(now - pulse.tph) / (frac(next.tph - pulse.tph) || 1);
    fwd = { pulse, next, ph, tl: (ph - lead) * period, other: null };
  }
  if (w.phasesBack) {
    const a = w.phasesBack, n = a.length;
    // (a round run backwards is at frac(its offset − t/T + lead): it ends where this, less the lead, comes to its offset)
    const now = frac(t / period - lead - 1e-12);
    let i = 0;
    while (i < n - 1 && a[i].tph < now) i++;
    if (a[i].tph < now) i = 0;
    const pulse = a[i], next = a[(i + n - 1) % n];
    const ph = frac(pulse.tph - now) / (frac(pulse.tph - next.tph) || 1);
    back = { pulse, next, ph, tl: (ph - lead) * period, other: null };
  }
  if (!fwd || !back) return fwd || back;
  const first = fwd.ph <= back.ph ? fwd : back;
  first.other = first === fwd ? back : fwd;
  return first;
}

const mixTo = (c, target, w) => { c[0] += (target[0] - c[0]) * w; c[1] += (target[1] - c[1]) * w; c[2] += (target[2] - c[2]) * w; };
const mixWhite = (c, w) => { c[0] += (1 - c[0]) * w; c[1] += (1 - c[1]) * w; c[2] += (1 - c[2]) * w; };
const DARK_PLUME_INK = [0, 0, 0];

/**
 * Emitted jet/well packets for one simulation frame. `turned`: a film run backwards is shown (fluid-turn-gl.js), so a
 * site that copies reach from both ways of time lays the arrivals of those that run forwards alone (the loop leaves
 * out the jets of the others: the first packets are the jets', one each, in their order).
 */
export function jetPackets(set, t, dt = 1 / 60, speed = TUNE.speed, turned = false) {
  if (!set || !set.jets || !(set.jets.length || (set.wells && set.wells.length))) return [];
  const jets = set.jets, nj = jets.length, kind = set.kind;
  const out = new Array(nj), step = clamp(dt, 1 / 240, 1 / 20);
  const every = Math.max(1, Math.round(TUNE.every)), tick = (set.tick = ((set.tick || 0) + 1) % 1048576);
  const upMin = TUNE.up, swayTune = TUNE.sway, inkTune = TUNE.ink;
  const invBand = 1 / TUNE.band, tauT = TAU * t, invSway26 = 1 / (2.6 * SWAY_SEC);
  const flashing = TUNE.flash > 0, hot = flashing ? clamp(TUNE.hot, 0, 1) : 0;
  const sparking = flashing && !(TUNE.sparkOff > 0);
  const sparkRate = sparking ? Math.max(0, TUNE.sparks) : 0, sparkWell = sparking ? Math.max(0, TUNE.sparkWell) : 0;
  // (a colouring or a timing is on: one period for everything, and each copy its own part of it behind: tcClock)
  const tcT = set.tc && set.tc.period > 0 ? set.tc.period : 0, tcBands = tcT > 0 ? 2 * Math.max(1, Math.round(tcT / (2 * TUNE.band))) : 0;
  const wellSlot0 = Math.max(MAX_JETS, nj), sparkSlots = SPARK_EMITTERS - 4;
  // Sparks have a fixed pool independent of dye. Never light only part of an orbit.
  const jetSparkSlots = set.tc ? sparkSlots - sparkSlots % set.tc.N : sparkSlots;
  // The colour of a jet's ink where its bands, its flash and its dark part stand: its two tones in turn with a soft
  // edge between them, drawn to black through the dark part of its round and to white in its flash.
  const darkOf = (dark) => ((flashing && hot > 0 && TUNE.darkPlume > 0) ? clamp(TUNE.darkPlume, 0, 1) * dark : 0);
  const shade = (ink, ph, fl, darkMix) => {
    const tri = ph < 1 ? ph : 2 - ph, color = mix3(ink.a, ink.b, smooth(clamp((tri - 0.3) / 0.4, 0, 1)));
    if (darkMix > 0) mixTo(color, DARK_PLUME_INK, darkMix);
    else if (hot > 0 && fl > 0) mixWhite(color, hot * fl * fl);
    return color;
  };
  // The colour it had a step before. A window lays a stream's ink in the colour of the moment the fluid left the
  // nozzle, between the two (zStreamInk of fluid-zoom-core.js): a ramp of colour laid whole at every step is a stair.
  // (Not asked on the sphere, whose window lays the soft spot.)
  const shadeWas = (j, k, ink) => {
    const tt = t - step;
    if (tcT > 0) {
      const s = j.src || 0, ck = tcClock(tcT, j.tph, tt), fph = frac(ck.ph + GOLD * s);
      return shade(ink, frac(0.5 * (tcBands * ck.ph + 0.37 * s)) * 2, flashing ? flashAt(fph) : 0, darkOf(flashing ? darkAt(fph) : 0));
    }
    return shade(ink, (tt * invBand + 0.37 * k) % 2, flashing ? jetFlash(k, tt) : 0, darkOf(flashing ? jetDarkMix(k, tt) : 0));
  };
  for (let ji = 0; ji < nj; ji++) {
    const j = jets[ji];
    const k = j.index, r = j.wide === undefined ? j.radius : j.wide, live = j.live === undefined ? 1 : smooth(clamp(j.live, 0, 1));
    const u0 = speed * (j.base || r);
    const u = (j.up && upMin > u0 ? upMin : u0) * j.gain;
    let fl, wave, ang, ph, dark;
    if (tcT > 0) {
      const s = j.src || 0, ck = tcClock(tcT, j.tph, t, j.tback), fph = frac(ck.ph + GOLD * s);
      fl = flashing ? flashAt(fph) : 0;
      dark = flashing ? darkAt(fph) : 0;
      wave = flashing ? 0.58 + 1.05 * fl + 0.18 * dark : 0.78 + 0.22 * Math.sin(ck.a + 1.7 * s);
      ang = swayTune * j.sway * Math.sin(ck.a + 2.4 * s) + (j.turn ? 0.25 * j.turn * Math.sin(2 * ck.a + s) : 0);
      ph = frac(0.5 * (tcBands * ck.ph + 0.37 * s)) * 2;
    } else {
      fl = flashing ? jetFlash(k, t) : 0;
      dark = flashing ? jetDarkMix(k, t) : 0;
      wave = flashing ? 0.58 + 1.05 * fl + 0.18 * dark : 0.78 + 0.22 * Math.sin(tauT / (WAVE_SEC + 0.61 * k) + 1.7 * k);
      ang = swayTune * j.sway * Math.sin(tauT / (SWAY_SEC + 0.83 * k) + 2.4 * k) + (j.turn ? 0.25 * j.turn * Math.sin(tauT * invSway26 + k) : 0);
      ph = (t * invBand + 0.37 * k) % 2;
    }
    const push = ((u * u) / (2 * r)) * step * wave * live;
    const ca = push * Math.cos(ang), sa = push * Math.sin(ang);
    const ink = inkOfJet(j);
    const darkMix = darkOf(dark);
    const color = shade(ink, ph, fl, darkMix), colorWas = kind === 'S' ? null : shadeWas(j, k, ink);
    const dyeRadius = inkTune * r * (0.34 + 0.66 * live) * (flashing ? (darkMix > 0 ? 0.84 + 0.26 * darkMix : 0.8 + 0.45 * fl) : 1);
    if (kind === 'E') {
      out[ji] = { kind: 'E', uv: j.uv, v: [ca * j.ahead[0] + sa * j.left[0], ca * j.ahead[1] + sa * j.left[1]], color, colorWas, radius: r, dyeRadius, stream: true };
    } else {
      const jc = j.copies, nc = jc.length, copies = new Array(nc), isH = kind === 'H';
      for (let ci = 0; ci < nc; ci++) {
        const c = jc[ci], vx = ca * c.a[0] + sa * c.l[0], vy = ca * c.a[1] + sa * c.l[1];
        copies[ci] = isH
          ? (c.c !== undefined ? { q: c.q, v: [vx, vy], c: c.c } : { q: c.q, v: [vx, vy] })
          : { p: c.p, v: [vx, vy, ca * c.a[2] + sa * c.l[2]] };
      }
      // (the sphere's window keeps its soft spot: STREAM_INK's note, fluid-zoom-core.js, has what a ribbon did there)
      out[ji] = isH ? { kind: 'H', copies, color, colorWas, radius: r, dyeRadius, stream: true } : { kind: 'S', splats: copies, copies, color, radius: r, dyeRadius };
    }
    if (sparkRate > 0 && kind !== 'S' && fl > 0.15 && live > 0.5 && ji < jetSparkSlots) {
      const n = Math.floor((j.sparkAcc = (j.sparkAcc || 0) + sparkRate * fl * fl * step));
      if (n > 0) {
        j.sparkAcc -= n;
        Object.assign(out[ji], { sparks: n, sparkFrom: ji, sparkKick: TUNE.sparkKick * u, sparkSpread: TUNE.sparkSpread, sparkRho: 0.9 * r, sparkSize: TUNE.sparkSize * (j.base || r), sparkTint: sparkTint(ink) });
      }
    }
  }
  for (const wl of set.wells || []) {
    if ((tick + 3 * wl.index) % every) continue;
    let site = wl;
    if (turned) {
      if (wl.fwdOnly !== undefined) { if (!wl.fwdOnly) continue; site = wl.fwdOnly; } else if (wl.tfwd === false) continue;
    }
    const live = wl.live === undefined ? 1 : smooth(clamp(wl.live, 0, 1));
    const shared = tcT > 0 && (site.phases || site.phasesBack) ? sharedWellClock(site, tcT, t) : null;
    const pulse = shared ? shared.pulse : wl;
    const wck = shared || (tcT > 0 ? tcClock(tcT, wl.tph, t, wl.tback) : null);
    const wph = !flashing ? 0 : shared ? shared.ph : wck ? frac(wck.ph + GOLD * (wl.src || 0) + 0.31) : wellPhase(wl.index, t);
    const darkWell = flashing && hot > 0 && TUNE.darkPlume > 0 && !wl.deep && wph >= 0.46 && wph < 0.88;
    const brightWell = !flashing || (wph < WELL_ON && !(hot > 0 && pulse.mixedTc));
    if (!(live > 0) || !(brightWell || darkWell)) continue;
    const R = wl.radius * (0.2 + 0.8 * live);
    const color = darkWell ? DARK_PLUME_INK.slice() : (wck ? wellColor(pulse, wck.tl, tcT) : wellColor(wl, t));
    // Fill is continuous, so carry the colour to the next pulse without a jump.
    if (!flashing && shared && wellInk(pulse) !== wellInk(shared.next)) mixTo(color, wellColor(shared.next, shared.tl, tcT), smooth(shared.ph));
    // (a site that rounds reach from both ways of time: in Fill it has the two rounds' colours in equal parts, which
    // is the one colour that is the same read either way, and that does not jump where one round hands over to the other)
    if (!flashing && shared && shared.other) {
      const o = shared.other, c2 = wellColor(o.pulse, o.tl, tcT);
      if (wellInk(o.pulse) !== wellInk(o.next)) mixTo(c2, wellColor(o.next, o.tl, tcT), smooth(o.ph));
      mixTo(color, c2, 0.5);
    }
    if (!darkWell && hot > 0) mixWhite(color, hot * (wl.deep > 0 ? 0.25 : 1) * 0.9 * (1 - wph / WELL_ON));
    const pkt = set.kind === 'E'
      ? { kind: 'E', uv: wl.uv, v: [0, 0], color, radius: R, dyeRadius: R, inkOnly: true }
      : set.kind === 'H'
        ? { kind: 'H', copies: wl.copies, color, radius: R, dyeRadius: R, inkOnly: true, deep: wl.deep || 0 }
        : { kind: 'S', splats: wl.copies, copies: wl.copies, color, radius: R, dyeRadius: R, inkOnly: true };
    if (!darkWell && sparkWell > 0 && set.kind !== 'S' && !wl.deep && live > 0.5 && wph < SPARK_WELL_ON * WELL_ON && wellSlot0 + wl.index < sparkSlots) {
      const n = Math.floor((wl.sparkAcc = (wl.sparkAcc || 0) + sparkWell * step * every));
      if (n > 0) {
        wl.sparkAcc -= n;
        Object.assign(pkt, { sparks: n, sparkFrom: wellSlot0 + wl.index, sparkRadial: 1, sparkKick: TUNE.sparkWellKick * wl.radius, sparkRho: 0.5 * wl.radius, sparkSize: (TUNE.sparkSize * wl.radius) / Math.max(0.5, TUNE.well), sparkTint: sparkTint(wellInk(pulse)) });
      }
    }
    out.push(pkt);
  }
  return out;
}
