// uhp-angle.js — the turn of the half-plane over a surface with an open funnel, no cusp and no line to aim at (a tube,
// 22f): the one from which the way up and the way down are longest before the middle comes too deep into a funnel.

import { uhpBorelMotion } from './chart.js';
import { apply, mcross, footOn, ORIGIN } from './hyp.js';
import { shift, settle, refreshView, funnelDepth, FUNNEL_DEPTH_MAX } from './model.js';
import { scene } from './pattern.js';
import { weave, linesOf } from './weave.js';
import { tcStandAgain, tcStanding } from './tc-kernel.js';

const STEP = 0.25, STEPS = 120;
const standAt = (model, { view, root, held, stood }) => { model.st.view = view; model.st.root = root; model.st._held = held; tcStandAgain(model.st, stood); refreshView(model); };

/** How far from home does the middle of the half-plane turned by A go, up (dir 1) or down (-1), until it is too deep in a funnel? At most STEP * STEPS. (The model is left where the way ended.) */
function wayFrom(model, home, A, dir) {
  standAt(model, home);
  let total = 0;
  for (let i = 0; i < STEPS; i++) {
    const mot = uhpBorelMotion(A, [0, 1], [0, Math.exp(dir * STEP)]);
    if (!mot || !mot.S) break;
    shift(model, mot.S);
    if (!model.st.elementary) {
      const c = apply(model.geo.M[model.st.root], model.geo.hex[model.st.root].centre);
      if (c[2] >= Math.cosh(2.2)) settle(model);
    }
    if (!model.st.view.every(Number.isFinite) || funnelDepth(model) > FUNNEL_DEPTH_MAX + 1e-9) break;
    total += STEP;
  }
  return total;
}

/** The turns that have at infinity an end of a line woven near the middle. */
function endsOfLines(model, weaveOpts) {
  const W = weave(model, null, weaveOpts);
  const lines = W.classes && W.classes.length ? linesOf(model, W, scene(model, 3.2, { cache: false }).tiles || [], 2.8) : [];
  return lines.slice(0, 16).flatMap((l) => {
    const foot = footOn(ORIGIN, l.n), T = mcross(foot, l.n);
    return [1, -1].map((sgn) => Math.PI / 2 - Math.atan2(foot[1] + sgn * T[1], foot[0] + sgn * T[0]));
  });
}

const halfTurn = (a) => ((a % Math.PI) + Math.PI) % Math.PI;
const sameHalfTurn = (u, w) => Math.min(Math.abs(u - w), Math.PI - Math.abs(u - w)) < 1e-5;

/** That turn, looked for from `base`, which stays where its own ways are long. The model stands at the end as it stood. */
export function roomiestAngle(model, base, weaveOpts) {
  const home = { view: model.st.view, root: model.st.root, held: model.st._held, stood: tcStanding(model.st) };
  const cam = model.geo.cam ? model.geo.cam.slice() : null;
  const camPrev = model.geo.camPrev ? model.geo.camPrev.slice() : null;
  const camEpoch = model.geo.camEpoch || 0;
  const waysAt = (A) => { const up = wayFrom(model, home, A, 1), down = wayFrom(model, home, A, -1), short = Math.min(up, down); return { short, score: short + 0.01 * (up + down) }; };
  let best = base;
  try {
    const first = waysAt(base);
    let bestScore = first.score;
    if (first.short < 25) {
      standAt(model, home);
      const seen = [halfTurn(base)];
      for (const a of [Math.PI / 2, ...endsOfLines(model, weaveOpts)]) {
        const w = halfTurn(a);
        if (seen.some((u) => sameHalfTurn(u, w))) continue;
        seen.push(w);
        const { short, score } = waysAt(w);
        if (score > bestScore) { bestScore = score; best = w; }
        if (short >= 28) break;
      }
    }
  } finally {
    standAt(model, home);
    Object.assign(model.geo, { cam, camPrev, camEpoch, _expectedView: home.view.slice(), _expectedRoot: home.root });
  }
  return best;
}
