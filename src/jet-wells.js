// The slider chooses dye sources only. Keep the velocity jets, the order of
// their packets and the phase/index of every retained well exactly as built.
import { extraJetWells, widerWell } from './jet-well-sites.js';
import { copiesOn } from './tc-inks.js';

// The catalogue mostly has 0–4 wells. Give even a bare torus a few useful
// densities. On *2223 the four-colour, half-period assignment has a bright
// family of 8 (four hues in each phase) and three mixed families of 12.
// Keep those stops available on the simpler assignments of that surface too.
function stops(set, star, copies) {
  const n = set.wells.length;
  const sources = set.tc?.coverage?.sources || set.jets.length;
  const limit = Math.max(n, star ? 44 : Math.min(8, Math.max(4, 2 * sources)));
  const choices = star ? [0, 4, 8, 20, 32, 44] : [0, 1, 2, 4, 8, 16, 32];
  // Always offer at least one full set of extra copies when it fits.
  if (set.tc && n + copies <= limit) choices.push(n + copies);
  const bright = set.wells.filter(w => !w.mixedTc).length;
  return [...new Set([...choices, n, bright, limit])].filter(k => k <= limit).sort((a, b) => a - b);
}

// Prefer the existing single-colour families before shared sites,
// then whole feature groups, keeping a phase's colours together. Restore
// packet order after choosing the subset. Each site's seam copies stay intact.
function priority(a, b) {
  return Number(!!a.mixedTc) - Number(!!b.mixedTc)
    || (a.src ?? a.fi) - (b.src ?? b.fi)
    || (a.tph ?? 0) - (b.tph ?? 0)
    || a.index - b.index;
}

// A slider stop may cut across a set of delayed copies. Prefer whole
// source families, in the old priority order. This bounded subset sum is
// only needed when choosing a non-default number of wells under Time + Color.
function wholeFamilies(wells, count, copies, extra) {
  const families = new Map();
  for (const w of wells) {
    const id = extra ? w.src + '/' + w.siteRound : w.src;
    if (!families.has(id)) families.set(id, []);
    families.get(id).push(w);
  }
  const byCount = new Map([[0, []]]);
  for (const family of families.values()) {
    if (extra && new Set(family.map(w => w.tcv)).size !== copies) continue;
    for (const [n, kept] of [...byCount]) {
      const total = n + family.length;
      if (total <= count && !byCount.has(total)) byCount.set(total, kept.concat(family));
    }
    if (byCount.has(count)) break;
  }
  return byCount.get(count);
}

/** One plan per committed domain. No extra geometry on a normal page load. */
export function jetWellPresets(set, domain, signature) {
  if (!set || set.waves || set.fields || !set.jets.length) return null;
  const native = set.wells;
  const natural = native.length;
  // (a family is a well in every copy of the surface's own piece that the fluid's has: one, where its walls carry the colours. By the number of kinds, until Sun 27 Dec 2026, no family of a coloured oo was ever whole)
  const copies = copiesOn(domain);
  let counts = stops(set, signature === '*2223', copies);
  const layouts = new Map([[natural, native]]);
  // For fewer wells, keep a similar total footprint up to three times
  // the native radius. Prepare once, only for an explicitly chosen stop.
  const ordered = native.slice().sort(priority);
  const partial = new Set();
  function select(pool, n, extra = false) {
    if (set.tc && n) {
      const complete = wholeFamilies(pool, n, copies, extra);
      if (complete) return complete;
      // Retain explicit artistic counts and old links (including ∗2223 at 4).
      partial.add((extra ? natural : 0) + n);
    }
    return pool.slice(0, n);
  }
  function problem(wells) {
    if (!partial.has(wells.length)) return '';
    // Larger layouts are planned together on demand. Prefer a complete
    // nonzero stop, even on a surface with no native wells.
    const valid = counts.filter(k => k > 0 && !partial.has(k) &&
      (layouts.has(k) || (k < natural && wholeFamilies(ordered, k, copies, false))));
    const next = valid.find(k => k > wells.length) ?? valid.at(-1);
    return `No symmetric layout found for ${wells.length} ${wells.length === 1 ? 'well' : 'wells'}. Try ${next ?? natural}.`;
  }
  function choose(n) {
    if (!counts.includes(n)) return native;
    if (!layouts.has(n) && n < natural) {
      const scale = n ? Math.min(3, Math.sqrt(natural / n)) : 1;
      layouts.set(n, select(ordered, n).sort((a, b) => a.index - b.index)
        .map(w => widerWell(w, domain, scale)));
    }
    // The extras form a nested sequence, so compute them all together.
    if (!layouts.has(n)) {
      const extra = extraJetWells(set, domain, counts.at(-1) - natural);
      const all = native.concat(extra);
      counts = counts.filter(k => k <= all.length);
      for (const k of counts) if (k > natural) layouts.set(k, native.concat(select(extra, k - natural, true)));
      // Deferred swipes can queue two sets. The small queue holds 48
      // packets. Keep room for the largest set even after moving back.
      const packets = set.jets.length + all.length;
      if (packets > 24) domain.jetPacketsPerStep = Math.max(domain.jetPacketsPerStep || 0, packets);
    }
    return layouts.get(n) ?? native;
  }
  return { natural, get counts() { return counts; }, choose, problem };
}
