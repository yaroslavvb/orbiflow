// fluid-told.js — what the Jets and the Ripples tell of themselves, to the tests, the tools and the console (orbiflow.jets,
// orbiflow.waves, orbiflow.jetsTurn).

import { picToDomMatrix, foldPoint } from './fluid-domain.js';
import { turnFor } from './tc-turn.js';
import { tcTurnSide } from './tc-kernel.js';
import { dropsAt, waveAt, groundPoint } from './waves.js';
import { apply } from './hyp.js';

const mapHueSlot = (arr, extra) => (arr || []).map((x) => ({
  f: x.fi, name: x.name, radius: x.radius,
  live: x.live === undefined ? 1 : x.live, copies: x.copies ? x.copies.length : 0,
  ...(x.hue ? { slot: x.cslot, hue: x.hue.name } : null), ...extra(x),
}));

/** A point of the ball in the picture, on the piece itself: turned back by the view V. */
const onPiece = (V, p) => [V[0] * p[0] + V[3] * p[1] + V[6] * p[2], V[1] * p[0] + V[4] * p[1] + V[7] * p[2], V[2] * p[0] + V[5] * p[1] + V[8] * p[2]];

/** What one loop tells. `loop` is the loop's record (fluid-loop-state.js), `ask` its questions. */
export function createFluidTold({ deps, loop, ask, wavesGL, reqFrame, isPrintPaused }) {
  const { isJetsOn, isWaves } = ask;
  const pointAt = (x, y) => { const disc = deps.getDisc ? deps.getDisc() : null; return disc ? disc.toPoint(x, y) : null; };

  function jetsState() {
    const { jetSet, fluidDomain } = loop;
    if (!jetSet) return null;
    return {
      on: isJetsOn(), clock: loop.jetClock, kind: jetSet.kind, radius: jetSet.radius,
      ...(jetSet.tc?.coverage ? { coverage: { ...jetSet.tc.coverage } } : null),
      programme: jetSet.waves ? 'waves' : 'jets', step: jetSet.step || 0, unit: jetSet.unit || 0,
      jets: jetSet.jets.map((j) => ({
        name: j.name, kind: j.kind, order: j.order === Infinity ? 'inf' : j.order || 0, f: j.fi, ink: j.ink,
        ...(j.hue ? { slot: j.cslot, hue: j.hue.name, beside: j.beside } : null),
        radius: j.radius, wide: j.wide === undefined ? j.radius : j.wide, live: j.live === undefined ? 1 : j.live,
        moved: !!j.moved, copies: j.copies ? j.copies.length : 0,
        // (under "Time + Color": the part of the period it runs behind; on a flat piece, where it stands, in the piece's own sides)
        ...(j.tph !== undefined ? { part: j.tph } : null), ...(j.tback ? { back: true } : null), ...(j.uv ? { uv: [j.uv[0], j.uv[1]] } : null),
      })),
      // (a flat piece: its two sides in the plane, a jet standing at uv[0] of the first and uv[1] of the second, and
      // the piece's own symmetries, each as it moves such a pair: uv to M uv + t. Every image of a jet is a jet.)
      piece: fluidDomain && fluidDomain.kind === 'E' && fluidDomain.e1 && fluidDomain.e2 ? {
        sides: [[fluidDomain.e1[0], fluidDomain.e1[1]], [fluidDomain.e2[0], fluidDomain.e2[1]]],
        syms: (fluidDomain.syms || []).map((y) => ({ M: Array.from(y.M), t: Array.from(y.t) })),
      } : null,
      wells: mapHueSlot(jetSet.wells, (w) => ({ ink: w.ink, deep: !!w.deep })),
    };
  }

  /** Whether the copy that lies at a point of the picture (CSS px) runs backwards (1) or forwards (0); -1 where it is no point of the picture. */
  function turnSideAt(x, y) {
    const m = deps.getModel(), d = loop.fluidDomain, t = turnFor(d), pt = pointAt(x, y);
    if (!t || !m || !pt || !pt.p) return -1;
    const pic = picToDomMatrix(m, d);
    const q = d.kind === 'H' ? foldPoint(d, apply(pic.M, pt.p)).q : d.kind === 'S' ? onPiece(pic.view, pt.p) : apply(pic.Vi, [pt.p[0], pt.p[1], 1]);
    return q && q.every(Number.isFinite) ? tcTurnSide(t, q) : -1;
  }

  /** Ripples simulation/evaluation state for tests and inspector overlays. */
  function wavesState() {
    const set = loop.jetSet && loop.jetSet.waves ? loop.jetSet : null;
    if (!set) return { on: false, gl: wavesGL.stats() };
    const seek = (t) => { set.t = (((Number(t) || 0) % set.loop) + set.loop) % set.loop; loop.wavesHeld = true; loop.fluidNeedsRender = true; reqFrame('waves-seek'); return set.t; };
    const hold = (on) => { loop.wavesHeld = !!on; reqFrame('waves-hold'); return loop.wavesHeld; };
    const m = deps.getModel(), d = loop.fluidDomain;
    const at = (x, y, t = null) => {
      const pt = pointAt(x, y);
      if (!pt || !pt.p || !m || !d) return null;
      const pic = picToDomMatrix(m, d);
      let q;
      if (d.kind === 'H') q = apply(pic.M, pt.p);
      else if (d.kind === 'E') q = apply(pic.Vi, [pt.p[0], pt.p[1], 1]);
      else q = onPiece(pic.view, pt.p);
      if (!q.every(Number.isFinite)) return null;
      // (a frieze's band has two edges, and its picture ends there)
      if (d.kind === 'E' && d.frieze && Math.abs(d.inv[2] * q[0] + d.inv[3] * q[1]) > 0.47) return null;
      const g = groundPoint(d, q);
      return { ...waveAt(set, t === null ? set.t : t, g), ground: g };
    };
    return {
      on: isJetsOn() && isWaves(),
      kind: set.kind, loop: set.loop, beat: set.beat, t: set.t, unit: set.unit, gap: set.gap, width: set.width, speed: set.speed, part: set.part, count: set.count,
      sites: set.sites.map((s) => ({ f: s.fi, kind: s.kind, from: s.from, cls: s.cls, ink: s.ink, slot: s.slot, t0: s.t0, at: s.P.slice(), reach: s.reach, life: s.life, copies: s.copies.length })),
      drops: dropsAt(set).map((dr) => ({ site: dr.site.index, f: dr.site.fi, age: dr.age, r: dr.r, amp: dr.amp })),
      gl: wavesGL.stats(),
      held: loop.wavesHeld || isPrintPaused(),
      at,
      seek,
      hold,
    };
  }

  return { jetsState, wavesState, turnSideAt };
}
