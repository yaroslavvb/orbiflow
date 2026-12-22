// A vertical dilation in the upper half-plane is a translation along
// its centre geodesic. Put the catalogue eye on Play's closed line, so
// neither direction leads into a cusp or an open funnel.
import { encode, shift, settle, restand, forgetCam } from './model.js';
import { inv, matDiff, mul, tidy, tx } from './hyp.js';
import { closedLines } from './tree.js';
import { frameOn, leastLead, returnsAfterPeriod } from './play-line.js';
import { leadUpright } from './play.js';
import { upOf } from './play-own-line.js';
import { PLAY_CACHE } from './play-cache-data.js';
import { lapAlts } from './play-laps.js';
import { playViewSig } from './play-view.js';

function boost(line, d) {
  return mul(line.F, mul(tx(d), line.Fi));
}

export function catalogAxis(m, angle, saved = false) {
  if (m?.kind !== 'H') return null;
  const entry = PLAY_CACHE[encode(m)];
  if (!entry?.uhp) return null;
  const view = playViewSig(m);
  const variant = entry.link && (entry.link.v === view || saved) ? entry.link : entry;
  const { F, len } = variant.uhp;
  const up = upOf(angle);
  let lead = leadUpright(F, up);
  const line = { F: lead.F1, Fi: inv(lead.F1), len };
  // A saved view is never replaced with the opening pose. Recover the
  // same route if a whole vertical turn returns it to its own tile.
  if (saved || variant.v !== view) {
    if (returnsAfterPeriod(m, line)) lead = null;
    else if (entry.link) {
      // A link with five-decimal cuffs may differ from the original
      // surface by a few millionths. Match only within that roundoff.
      const near = closedLines(m.geo, Math.min(9, len + 1.4)).filter(l => Math.abs(l.len - len) < 1e-4);
      const best = leastLead(near.map(l => ({ F: frameOn(l.n), len: l.len })), up);
      if (!best || best.cost > 1e-4) return null;
      lead = best.lead;
      line.len = best.len;
    } else return null;
  }
  if (lead?.ms) {
    shift(m, lead.at(1));
    settle(m);
    forgetCam(m);
  }
  const alts = lapAlts(m);
  let at = 0;
  return {
    line,
    // Cover both senses of travel, including reversals. As in Play,
    // exchange the current coordinates for equivalent small ones only
    // after the tiling itself confirms that the two frames coincide.
    advance(S, onRebase) {
      const d = Math.asinh(S[2] * up[0] + S[5] * up[1]);
      // A hand moving sideways or turning deliberately leaves the line.
      if (matDiff(boost(line, d), S) > 1e-9) return false;
      at += d;
      if (Math.abs(at) < len) return true;
      const into = at % len, residual = boost(line, into);
      for (const alt of alts) {
        const before = m.st.view;
        if (restand(m, tidy(mul(residual, alt.view)), alt.root)) {
          onRebase?.(before, m.st.view);
          at = into;
          return true;
        }
      }
      return false;
    },
  };
}
