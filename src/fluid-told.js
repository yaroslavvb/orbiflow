// fluid-told.js — what the Jets and the Ripples tell of themselves, to the tests, the tools and the console (orbiflow.jets,
// orbiflow.waves, orbiflow.jetsTurn).

import { picToDomMatrix, foldPoint } from './fluid-domain.js';
import { turnFor, turnPastEnds } from './tc-turn.js';
import { tcTurnSide } from './tc-kernel.js';
import { dropsAt, waveAt, groundPoint } from './waves.js';
import { apply } from './hyp.js';
import { transpose3 } from './gl-math.js';

const mapHueSlot = (arr, extra) => (arr || []).map((x) => ({
  f: x.fi, name: x.name, radius: x.radius,
  live: x.live === undefined ? 1 : x.live, copies: x.copies ? x.copies.length : 0,
  ...(x.hue ? { slot: x.cslot, hue: x.hue.name } : null), ...extra(x),
}));

/** What one loop tells. `loop` is the loop's record (fluid-loop-state.js), `ask` its questions. */
export function createFluidTold({ deps, loop, ask, wavesGL, fieldsGL, reqFrame, isPrintPaused }) {
  const { isJetsOn, isWaves, isFields } = ask;
  /** The place of the surface that a point of the picture (CSS px) shows, in the frame of the fluid's piece; null where it shows none. */
  function placeAt(x, y) {
    const disc = deps.getDisc ? deps.getDisc() : null, p = disc?.toPoint(x, y)?.p, m = deps.getModel(), d = loop.fluidDomain;
    if (!p || !m || !d) return null;
    const { M, Vi, view } = picToDomMatrix(m, d);
    const q = d.kind === 'H' ? apply(M, p) : d.kind === 'S' ? apply(transpose3(view), p) : apply(Vi, [p[0], p[1], 1]);
    return q.every(Number.isFinite) ? q : null;
  }

  function jetsState() {
    const { jetSet, fluidDomain } = loop;
    if (!jetSet) return null;
    return {
      on: isJetsOn(), clock: loop.jetClock, kind: jetSet.kind, radius: jetSet.radius,
      ...(jetSet.tc?.coverage ? { coverage: { ...jetSet.tc.coverage } } : null),
      programme: jetSet.waves ? 'waves' : jetSet.fields ? 'fields' : 'jets', step: jetSet.step || 0, unit: jetSet.unit || 0,
      jets: jetSet.jets.map((j) => ({
        name: j.name, kind: j.kind, order: j.order === Infinity ? 'inf' : j.order || 0, f: j.fi, ink: j.ink,
        ...(j.hue ? { slot: j.cslot, hue: j.hue.name, beside: j.beside } : null),
        radius: j.radius, wide: j.wide === undefined ? j.radius : j.wide, live: j.live === undefined ? 1 : j.live,
        copies: j.copies ? j.copies.length : 0,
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

  /** Whether the copy that lies at a point of the picture (CSS px) runs backwards (1) or forwards (0); -1 where there is no picture: off the ball, past a strip's edges and a rosette's rim. */
  function turnSideAt(x, y) {
    const d = loop.fluidDomain, t = turnFor(d), at = t ? placeAt(x, y) : null, q = at && d.kind === 'H' ? foldPoint(d, at).q : at;
    return q && q.every(Number.isFinite) && !turnPastEnds(t, q) ? tcTurnSide(t, q) : -1;
  }

  /** Ripples simulation/evaluation state for tests and inspector overlays. */
  function wavesState() {
    const set = loop.jetSet && loop.jetSet.waves ? loop.jetSet : null;
    if (!set) return { on: false, gl: wavesGL.stats() };
    const seek = (t) => { set.t = (((Number(t) || 0) % set.loop) + set.loop) % set.loop; loop.wavesHeld = true; loop.fluidNeedsRender = true; reqFrame('waves-seek'); return set.t; };
    const hold = (on) => { loop.wavesHeld = !!on; reqFrame('waves-hold'); return loop.wavesHeld; };
    const d = loop.fluidDomain;
    const at = (x, y, t = null) => {
      const q = placeAt(x, y);
      if (!q) return null;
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

  /** The Waves, for the tests, the tools and the console: which equation, how far its field has formed, and where its film stands. `seek(t)`: the film held at that moment. */
  function fieldsState() {
    const set = loop.jetSet?.fields ? loop.jetSet : null, gl = fieldsGL.stats();
    if (!set) return { on: false, gl };
    const seek = (t) => { loop.jetClock = Math.max(0, Number(t) || 0); loop.wavesHeld = true; loop.fluidNeedsRender = true; reqFrame('fields-seek'); return loop.jetClock; };
    const hold = (on) => { loop.wavesHeld = !!on; loop.fluidNeedsRender = true; reqFrame('fields-hold'); return loop.wavesHeld; };
    return {
      on: isJetsOn() && isFields(), kind: set.kind, equation: set.equation, size: set.size, shape: set.shape, problem: set.problem, period: set.period, t: loop.jetClock % set.period, wave: set.wave, forming: fieldsGL.isForming(),
      sources: set.sources.map((s) => ({ kind: s.kind, f: s.fi, order: s.order, core: s.isCore, turn: s.turn })), copies: set.piece.N, colors: set.piece.colors, beats: set.piece.beats, gl, held: loop.wavesHeld || isPrintPaused(), seek, hold,
    };
  }

  return { jetsState, wavesState, fieldsState, turnSideAt };
}
