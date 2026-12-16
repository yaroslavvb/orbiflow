// The slider chooses dye sources only. Keep the velocity jets, the order of
// their packets and the phase/index of every retained well exactly as built.
import { extraJetWells, widerWell } from './jet-well-sites.js';

// The catalogue mostly has 0–4 wells. Give even a bare torus a few useful
// densities. On *2223 the four-colour, half-period assignment has a bright
// family of 8 (four hues in each phase) and three mixed families of 12.
// Keep those stops available on the simpler assignments of that surface too.
function stops(set, star) {
  const n = set.wells.length;
  const sources = set.tc?.coverage?.sources || set.jets.length;
  const limit = Math.max(n, star ? 44 : Math.min(8, Math.max(4, 2 * sources)));
  const choices = star ? [0, 4, 8, 20, 32, 44] : [0, 1, 2, 4, 8, 16, 32];
  const bright = set.wells.filter(w => !w.mixedTc).length;
  return [...new Set([...choices, n, bright, limit])].filter(k => k <= limit).sort((a, b) => a - b);
}

// Mixed fixed points are dark-only in Glow. Take bright wells first,
// then whole feature groups, keeping a phase's colours together. Restore
// packet order after choosing the subset. Each site's seam copies stay intact.
function priority(a, b) {
  return Number(!!a.mixedTc) - Number(!!b.mixedTc)
    || (a.src ?? a.fi) - (b.src ?? b.fi)
    || (a.tph ?? 0) - (b.tph ?? 0)
    || a.index - b.index;
}

/** One plan per committed domain. No extra geometry on a normal page load. */
export function jetWellPresets(set, domain, signature) {
  if (!set || set.waves || !set.jets.length) return null;
  const native = set.wells;
  const natural = native.length;
  let counts = stops(set, signature === '*2223');
  const layouts = new Map([[natural, native]]);
  // For fewer wells, keep a similar total footprint up to three times
  // the native radius. Prepare once, only for an explicitly chosen stop.
  const ordered = native.slice().sort(priority);
  function choose(n) {
    if (!counts.includes(n)) return native;
    if (!layouts.has(n) && n < natural) {
      const scale = n ? Math.min(3, Math.sqrt(natural / n)) : 1;
      layouts.set(n, ordered.slice(0, n).sort((a, b) => a.index - b.index)
        .map(w => widerWell(w, domain, scale)));
    }
    // The extras form a nested sequence, so compute them all together.
    if (!layouts.has(n)) {
      const all = native.concat(extraJetWells(set, domain, counts.at(-1) - natural));
      counts = counts.filter(k => k <= all.length);
      for (const k of counts) if (k > natural) layouts.set(k, all.slice(0, k));
      // Deferred swipes can queue two sets. The small queue holds 48
      // packets. Keep room for the largest set even after moving back.
      const packets = set.jets.length + all.length;
      if (packets > 24) domain.jetPacketsPerStep = Math.max(domain.jetPacketsPerStep || 0, packets);
    }
    return layouts.get(n) ?? native;
  }
  return { natural, get counts() { return counts; }, choose };
}
