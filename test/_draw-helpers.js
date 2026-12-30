// What the Draw print's tests share: a surface as the print has it, and the list of surfaces a rule is swept over.
import assert from 'node:assert/strict';

import { makeModel } from '../src/model.js';
import { baseFluidDomain, tcPlanOn, tcSigOf, tcSetRetryMs } from '../src/fluid-domain.js';
import { tcSet, tcClear, tcParse, tcInfo } from '../src/tc-store.js';
import { tcGroup, tcLocate } from '../src/tc-kernel.js';
import { buildClocks } from '../src/clocks.js';

tcSetRetryMs(0);

/** A surface with an assignment (or none): the piece as the Clocks have it, and how a point's copy is found. */
export function lay(sig, text = '', m = makeModel(sig)) {
  tcClear();
  if (text) tcSet({ ...tcParse(text), sig: tcSigOf(m) });
  const base = baseFluidDomain(m), grp = tcGroup(base), plan = text ? tcPlanOn(m, base) : null;
  if (text) assert.ok(plan && plan.tc, `${sig} ${text}: the assignment is planned (${tcInfo().problem})`);
  const flat = base.kind === 'E' ? { e1: base.e1, e2: base.e2, inv: base.inv, frieze: !!base.frieze, stripHalf: base.stripHalf || 0 } : null;
  const set = buildClocks(grp, plan ? plan.tc : null, flat, !!(base.rosette || base.hasFunnel));
  assert.ok(set, `${sig}: the piece`);
  return { m, base, set, tc: plan ? plan.tc : null, locate: (x) => tcLocate(set.tc, x) };
}
// (one of every kind: spheres, wallpapers with and without mirrors, a frieze, hyperbolic surfaces with mirrors, with
// cone points, with a cusp, with handles)
export const SURFACES = ['*532', '532', '2*3', '*442', '2222', '4*2', '333', 'o', '**', '∞∞', '*237', '433', '3333', '23∞', 'oo', '2*33'];
export const rnd = (seed) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };
