// times-of.js — assignments of time ("Time + Color") that fit a surface, as an address has them: timesOf(m)
import { baseFluidDomain } from '../../src/fluid-domain.js';
import { tcGens, tcRows, tcTurnings } from '../../src/tc-kernel.js';
import { offsetsNear, offsetsWith } from '../../src/tc-group.js';

/** Assignments of time that fit the surface: halves, thirds, quarters and sixths of the period, each with the first generator that can have one, and one that turns time round. */
export function timesOf(m) {
  const base = baseFluidDomain(m), k = tcGens(base, 0)?.length ?? 0, none = new Array(k).fill(0), out = [], letters = [...none.keys()];
  for (const n of k ? [2, 3, 4, 6] : []) { const d = letters.map((i) => offsetsWith(tcRows(base), none, n, i, 1)).find((x) => x?.some(Boolean)); if (d) out.push(`t${n}.${d.join('.')}`); }
  const rev = k && tcTurnings(base).list[1], d = rev && offsetsNear(tcRows(base, 0, rev), none, 2);
  if (d) out.push(`t2.${letters.map((i) => (rev[i] ? 'r' : '') + d[i]).join('.')}`);
  return out;
}
