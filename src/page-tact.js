// page-tact.js — the print in front as Play keeps step with it (play-legs.js): the clock that it goes by, the assignment of
// "Time + Color" that it shows, and when it is in bloom at a point of the surface.
//
//   getTact()     { tc, beats, now, bloomAt(point, value) }, or null where the print has no time of its own
//     beats        how many times it comes round in the period that the offsets of `tc` are parts of: 1 but where time by itself moves the colours
//     now          its clock, seconds; NaN while it stands
//     bloomAt      { every, at }: how often, and one time when, seconds of that clock, for a point of the scene (its f, or its k) in the copy
//                  of that value; null where nothing opens there
//   tactMark()    another one whenever any of that is another

import { runsOn, takesStep, usesClockCopies } from './print-kinds.js';
import { featuresOf } from './model.js';
import { jetBloom } from './jet-packets.js';
import { crestAt } from './fields.js';
import { TC_PERIOD, tcUid } from './tc-store.js';

/** How long after its pebble has fallen a splash of the Ripples is in full sight, seconds. */
const SPLASH = 0.25;

/** The number of the feature that a point of the scene belongs to, and which corner of a crown it is, as the jets are named (jet-anchors.js). */
function featureOf(m, { f, k }) {
  if (m.kind !== 'H') return [f, 0];
  const of = featuresOf(m).find((x) => (k === undefined ? x.end?.f === f : x.end?.k === k || x.corners?.includes(k)));
  return of ? [of.i, Math.max(0, of.corners?.indexOf(k) ?? 0)] : [-1, 0];
}

export function createPageTact({ page, ask: { fluidy }, parts }) {
  function flowBloom(point, value) {
    const { fluid } = parts, set = fluid.getJetSet(), [fi, part] = featureOf(page.view.m, point);
    if (!set) return null;
    // (a wave of theirs is at its height at every such place, once a round, by the copy's own time)
    if (set.fields) return crestAt(set, value);
    const own = (x) => x.fi === fi && (x.part || 0) === part;
    if (!set.waves) { const jet = set.jets.find(own); return jet ? jetBloom(set, jet, value) : null; }
    const site = set.sites.find(own);
    return site ? { every: set.loop, at: fluid.getJetClock() - set.t + site.t0 + SPLASH } : null;
  }

  function getTact() {
    const { kind } = page.print;
    if (!runsOn(kind)) return null;
    // (what he drew has no rounds of a colour each, nor have the Waves, and both keep the period that they have)
    const tc = parts.timeColor.planNow(), beats = (takesStep(kind) && tc?.beats) || 1, every = tc?.period ?? TC_PERIOD, clock = () => (fluidy() ? parts.fluid.getJetClock() : (usesClockCopies(kind) ? parts.copies.clocksView : parts.copies.drawView).time());
    // (a scroll is full half way through its round, whichever way it goes; and what he drew has come half of its own way)
    const copyBloom = (_, value) => ({ every, at: every * ((value ? (beats * value.t) / tc.m : 0) + 0.5) });
    return { tc, beats, now: parts.play.isPrintPaused() ? NaN : clock(), bloomAt: fluidy() ? flowBloom : copyBloom };
  }

  return { getTact, tactMark: () => (fluidy() ? parts.fluid.getJetSet() : tcUid()) };
}
