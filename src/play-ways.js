// play-ways.js — the ways Play may go on this surface: along a mirror, a handle, a glide or a cut, round a point or a cusp.
// pathWays() is the list the dialog shows; `meta` is what each way stands for, by the numbers in its id.

import { isHalfPlane } from './plan-pattern.js';
import { unitLn } from './hyp.js';
import { cusped } from './tree.js';
import { featuresOf, cutsOf } from './model.js';
import { scene } from './pattern.js';
import { picToDomMatrix } from './fluid-domain.js';
import { tcGenSets } from './tc-kernel.js';
import { describeIso } from './tc-group.js';
import { createGenNamer, placeIcon, wordName, handleName, tellApart } from './gen-names.js';
import { toPicIso } from './play-iso.js';
import { coneFeaturesOf } from './play-way-near.js';

export function createPlayWays({ deps, weaves, playViewKey, getTcBase }) {
  let waysCache = { key: '', list: [], meta: null };

  // Play's list of paths. Each way has the name of the generator it follows (gen-names.js: the Fenchel–Nielsen name of
  // the feature it belongs to), so that a point reads the same here, in Reload's list of places and beside a generator of
  // Time + Color: his word of Thu 17 Dec 2026, "I should use the same names everywhere". Until then: "Orbit 3",
  // "Mirror A", "Handle #1". The ids are as they were (an address holds them: dir=orbit.2.1).
  // The points come first, in the order of the cut cards; then the lines.
  // "Auto", the page's own path, is no longer in the list (his note of Thu 17 Dec 2026, 11:53: "auto and origin
  // options; it's unclear what they do, maybe they need to be removed"): the path that is on is put down by pressing
  // its own key again (path-pop.js). A cut that ends on mirrors is not listed either (his note of Wed 16 Dec 2026,
  // 13:43, of ∗2223: "they look like the same thing, so why do I have cut there? Simplify this"), nor one that runs
  // along a generator the list already has (a handle's waist, a crosscap's line).
  // `wantList`: the list is wanted (the dialog's, pathWays). Play itself reads `meta` alone, at every frame of a
  // surface that a slider reshapes, and is not made to pay for the names: they ask the picture's scene which feature
  // each generator belongs to.
  function buildOrbifoldWays(m, wantList = false) {
    if (!m || m.kind === 'B') return { list: [], meta: null };
    const key = playViewKey(m);
    if (waysCache.key === key && (waysCache.list || !wantList)) return waysCache;
    const { grp, base } = getTcBase(m);
    const sc = scene(m, 3.6, { cache: false });
    const uhp = m.kind === 'H' && isHalfPlane(deps.page.view.chartKind);
    const ec = typeof deps.activeEuclidChart === 'function' ? deps.activeEuclidChart() : 'plane';
    const scChart = typeof deps.getSphereChart === 'function' ? deps.getSphereChart() : 'globe';
    const isRos = deps.isRosette(m), isFr = m.kind === 'E' && deps.isFrieze(m);
    const meta = { mirrors: [], orbits: new Map(), cuts: [], handles: [], slides: [], glides: [], horos: [] };
    let namer;
    try { namer = createGenNamer(m, base, grp ? grp.p0 : null); } catch { namer = createGenNamer(m, null); }
    const places = namer.places, feats = featuresOf(m);
    const points = [], lines = [], moves = [];
    const named = (M) => { if (!wantList || !M) return null; try { return namer.name(M); } catch { return null; } };
    const plain = (label, shape) => ({ label, parts: [{ text: label, color: null }], icon: { shape, colors: [] }, ends: [] });
    const ofPlace = (pl, kind) => ({ kind, label: pl.label, parts: [{ text: pl.label, color: pl.color }], icon: placeIcon(pl), ends: [pl.id] });

    const addMirrors = () => {
      let stdMirrors = grp ? grp.std.filter((g) => g.what.type === 'mirror') : [];
      if (isFr && ec === 'plane') {
        stdMirrors = stdMirrors.filter((g) => g.what.axis?.dir && Math.abs(g.what.axis.dir[1]) < 0.25);
      }
      if (stdMirrors.length > 0) {
        meta.mirrors = stdMirrors.map((g) => ({ M: g.M }));
      } else {
        const hasFallbackMir = m.kind === 'H'
          ? ((m.st.B || 0) > (m.st.F || 0) || !!m.st.mirrorDouble || (sc.lines || []).some((l) => l.mirror) || (sc.segs || []).length > 0)
          : m.kind === 'S'
            ? (sc.mirrors || []).length > 0
            : (sc.lines || []).some((l) => l.mirror && (!isFr || ec !== 'plane' || Math.abs((l.t && l.t[1]) || 0) < 0.25));
        if (hasFallbackMir) meta.mirrors = [{ M: null }];
      }
      const one = meta.mirrors.length === 1, mirrorPlaces = places.filter((pl) => pl.kind === 'mirror');
      const names = meta.mirrors.map((item) => named(item.M) || (one && mirrorPlaces.length === 1 ? ofPlace(mirrorPlaces[0], 'mirror') : null)), bare = names.filter((n) => !n).length;
      let k = 0;
      meta.mirrors.forEach((item, i) => {
        const nm = names[i] || wordName('mirror', bare > 1 ? ++k : 0);
        const title = m.kind === 'S' ? `Roll along the mirror ${nm.label}` : (isRos ? `Roll along the mirror ${nm.label}` : `Slide along the mirror ${nm.label}`);
        lines.push({ id: one ? 'mirror' : `mirror.${i}`, title, kind: 'line', name: nm });
      });
    };

    const addOrbits = () => {
      const items = coneFeaturesOf(m);
      const ordersDesc = [...new Set(items.map((x) => x.order))].sort((a, b) => b - a);
      const made = [];
      for (const ord of ordersDesc) {
        const group = items.filter((x) => x.order === ord);
        meta.orbits.set(ord, group);
        group.forEach((it, idx) => {
          const id = group.length === 1 ? `orbit.${ord}` : `orbit.${ord}.${idx}`;
          // (the point's own place: a cone or a corner of the hyperbolic plane by its number, of the plane and the sphere by its feature)
          const pid = m.kind === 'H' ? (it.source === 'corner' ? 'k' : 'f') + it.key : (feats[it.key] ? feats[it.key].key : null);
          const pl = pid ? namer.byId.get(pid) : null;
          const nm = pl ? ofPlace(pl, 'turn') : plain(m.kind === 'S' ? `${ord}-fold${group.length > 1 ? ' #' + (idx + 1) : ''}` : `Orbit ${ord}${group.length > 1 ? ' #' + (idx + 1) : ''}`, 'turn');
          const title = m.kind === 'S' ? `Turn about the ${ord}-fold axis ${nm.label}` : `Orbit the ${ord}-fold point ${nm.label}`;
          made.push({ id, title, kind: 'orbit', name: nm, at: pl ? places.indexOf(pl) : 1e9 });
        });
      }
      made.sort((a, b) => a.at - b.at);
      for (const w of made) points.push({ id: w.id, title: w.title, kind: w.kind, name: w.name });
    };

    const addHoros = () => {
      if (m.kind !== 'H') return;
      const ideals = places.filter((pl) => pl.kind === 'cusp' || pl.kind === 'ideal-corner');
      if (cusped(m.st)) {
        const cusps = featuresOf(m).map((ft, f) => (ft.kind === 'cusp' ? f : -1)).filter((f) => f >= 0);
        const way = (id, f) => {
          const pl = f !== null ? namer.byId.get('f' + f) : (ideals.length === 1 ? ideals[0] : null);
          const nm = pl ? ofPlace(pl, 'limit') : plain('Horocycle', 'ideal');
          points.push({ id, title: pl ? `Glide along the horocycle of ${nm.label}` : 'Glide along cusp horocycle', kind: uhp ? 'line' : 'orbit', name: nm });
        };
        if (cusps.length <= 1) {
          meta.horos = [{ f: cusps[0] ?? null }];
          way('horo', cusps[0] ?? null);
        } else {
          cusps.forEach((f, idx) => { meta.horos.push({ f }); way(`horo.${idx}`, f); });
        }
      } else if (uhp) {
        meta.horos = [{ f: null }];
        moves.push({ id: 'horo', title: 'Glide along horocycle', kind: 'line', name: plain('Horocycle', 'ideal') });
      }
    };

    const addHandles = () => {
      if (!grp) return;
      const isHandleSurf = (m.kind === 'H' && (m.st.H || 0) > 0) || (m.kind === 'E' && !isRos && !isFr && m.st.key === 'o');
      if (!isHandleSurf) return;
      const slides = grp.std.filter((g) => g.what.type === 'slide');
      if (!slides.length) return;
      meta.handles = slides.map((g) => ({ M: g.M }));
      const names = slides.map((g) => named(g.M)), bare = names.filter((n) => !n).length;
      let k = 0;
      slides.forEach((_, idx) => {
        const nm = names[idx] || wordName('slide', bare > 1 ? ++k : 0);
        lines.push({ id: slides.length === 1 ? 'handle' : `handle.${idx}`, title: names[idx] ? `Slide round the handle ${nm.label}` : 'Slide along a loop of the handle', kind: 'line', name: nm });
      });
    };

    const addSlides = () => {
      if (!grp || !base || isRos || isFr) return;
      if (m.kind !== 'H' && m.kind !== 'E') return;
      if (m.kind === 'H' && m.st.elementary) return;
      const P = picToDomMatrix(m, base);
      if (!P) return;
      let sets = [];
      try { sets = tcGenSets(base) || []; } catch { sets = []; }
      if (!sets.length) return;
      const sameAxisH = (a, b) => Math.min(
        Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
        Math.hypot(a[0] + b[0], a[1] + b[1], a[2] + b[2]),
      ) < 1e-3;
      const sameAxisE = (a, b) => Math.abs(a[0] * b[1] - a[1] * b[0]) < 1e-3;
      const sameSlide = (a, b) => Math.abs(a.len - b.len) < 1e-3
        && (m.kind === 'H' ? sameAxisH(a.axis, b.axis) : sameAxisE(a.dir, b.dir));
      const slideInfo = (M) => {
        const Mpic = toPicIso(m, P, M);
        const wp = Mpic ? describeIso(m.kind, Mpic) : null;
        if (!wp || wp.type !== 'slide' || !(wp.length > 1e-6)) return null;
        return m.kind === 'H' ? { axis: wp.axis, len: wp.length } : { dir: wp.axis.dir, len: wp.length };
      };
      const seenSlides = [];
      for (const h of meta.handles) {
        const info = h.M ? slideInfo(h.M) : null;
        if (info) seenSlides.push(info);
      }
      const listedCuts = cutsOf(m).filter((c) => c.arc === undefined && !(m.kind === 'H' && c.mir !== undefined && !c.open));
      const cutMap = new Map(listedCuts.map((c) => [c.id, c.len || 0]));
      const cutLines = [];
      for (const l of [...(sc.lines || []), ...(sc.funnels || [])]) {
        if (l.c === undefined || l.mirror || !cutMap.has(l.c)) continue;
        const len = cutMap.get(l.c);
        if (m.kind === 'H' && l.n) cutLines.push({ axis: unitLn(l.n), len });
        else if (m.kind === 'E' && l.t) {
          const h = Math.hypot(l.t[0], l.t[1]) || 1;
          cutLines.push({ dir: [l.t[0] / h, l.t[1] / h], len });
        }
      }
      for (const set of sets) {
        for (const g of set) {
          if (g.what?.type !== 'slide') continue;
          const info = slideInfo(g.M);
          if (!info) continue;
          if (seenSlides.some((s) => sameSlide(s, info))) continue;
          if (cutLines.some((c) => (c.len === 0 || Math.abs(c.len - info.len) < 1e-3)
            && (m.kind === 'H' ? sameAxisH(c.axis, info.axis) : sameAxisE(c.dir, info.dir)))) continue;
          seenSlides.push(info);
          meta.slides.push({ M: g.M });
        }
      }
      if (!meta.slides.length) return;
      const names = meta.slides.map((s) => named(s.M)), bare = names.filter((n) => !n).length;
      let k = 0;
      meta.slides.forEach((_, idx) => {
        const nm = names[idx] || wordName('slide', bare > 1 ? ++k : 0);
        lines.push({ id: meta.slides.length === 1 ? 'slide' : `slide.${idx}`, title: `Slide along translation ${nm.label}`, kind: 'line', name: nm });
      });
    };

    const addGlides = () => {
      if (m.kind === 'H' && !m.st.elementary) {
        const stdGlides = grp ? grp.std.filter((g) => g.what.type === 'glide') : [];
        if (stdGlides.length > 0) {
          meta.glides = stdGlides.map((g) => ({ M: g.M }));
        } else {
          const W = weaves.weaveNow(m);
          if ((m.st.X || 0) > 0 || (W && W.classes && W.classes.some((c) => c.glide))) {
            meta.glides = [{ M: null }];
          }
        }
      } else if (m.kind === 'E' && !isRos) {
        if (isFr) {
          if (ec !== 'ring' && (sc.glides || []).length > 0) {
            const gm = grp ? grp.std.find((g) => g.what.type === 'glide') : null;
            meta.glides = [{ M: gm ? gm.M : null, t: [1, 0] }];
          }
        } else {
          const stdGlides = grp ? grp.std.filter((g) => g.what.type === 'glide') : [];
          if (stdGlides.length > 0) {
            meta.glides = stdGlides.map((g) => ({ M: g.M }));
          } else if ((sc.glides || []).length > 0) {
            const seen = new Set();
            for (const g of sc.glides) {
              if (!g.t) continue;
              const h = Math.hypot(g.t[0], g.t[1]) || 1;
              let ux = g.t[0] / h, uy = g.t[1] / h;
              if (ux < -1e-6 || (Math.abs(ux) <= 1e-6 && uy < 0)) { ux = -ux; uy = -uy; }
              const k = `${Math.round(ux * 100)}:${Math.round(uy * 100)}`;
              if (seen.has(k)) continue;
              seen.add(k);
              meta.glides.push({ M: null, t: [ux, uy] });
            }
          }
        }
      }
      const names = meta.glides.map((g) => named(g.M)), bare = names.filter((n) => !n).length;
      let k = 0;
      meta.glides.forEach((_, idx) => {
        const nm = names[idx] || wordName('glide', bare > 1 ? ++k : 0);
        lines.push({ id: meta.glides.length === 1 ? 'glide' : `glide.${idx}`, title: names[idx] ? `Slide along the crosscap ${nm.label}` : 'Slide along a glide axis', kind: 'line', name: nm });
      });
    };

    const addCuts = () => {
      const cuts = cutsOf(m);
      if (!cuts.length) return;
      let eligible = [];
      if (m.kind === 'H') {
        eligible = cuts.filter((c) => !(c.mir !== undefined && !c.open));
      } else if (m.kind === 'E' && !isRos && !isFr) {
        const hasNonMirrorCut = (sc.lines || []).some((l) => (l.c !== undefined || l.waist) && !l.mirror);
        if (hasNonMirrorCut) eligible = cuts;
      }
      if (!eligible.length) return;
      // (the ids count every cut that could be followed, as they did: dir=cut.1 of an address still means the same cut)
      meta.cuts = eligible;
      const has = new Set(lines.map((w) => w.name.label));
      eligible.forEach((c, idx) => {
        if (c.arc !== undefined) return;
        const port = c.o !== undefined ? places.find((pl) => pl.kind === 'port' && pl.cut === c.id) : null;
        const owns = port ? [] : places.filter((pl) => (pl.kind === 'funnel' || pl.kind === 'halfFunnel' || pl.kind === 'cross') && pl.cut === c.id), own = owns[0] || null;
        // (a handle's waist is both its ports'; the waist of the cylinder ff is both its funnels', and has the first one's name)
        const nm = port ? { kind: 'slide', label: handleName(port.label), parts: [{ text: handleName(port.label), color: port.color }], icon: { shape: 'slide', colors: [port.color].filter(Boolean) }, ends: places.filter((pl) => pl.kind === 'port' && pl.cut === c.id).map((pl) => pl.id) }
          : own ? { ...ofPlace(own, own.kind === 'cross' ? 'glide' : 'slide'), ends: owns.map((pl) => pl.id) }
            : plain(cuts.length > 1 ? `Cut ${cuts.indexOf(c) + 1}` : 'Cut', 'cut');
        if (has.has(nm.label)) return;
        has.add(nm.label);
        lines.push({ id: eligible.length === 1 ? 'cut' : `cut.${idx}`, title: own ? `Slide round ${nm.label}` : 'Slide along the cut', kind: 'line', name: nm });
      });
    };

    if (m.kind === 'H') {
      addOrbits();
      addHoros();
      addMirrors();
      addHandles();
      addSlides();
      addGlides();
      addCuts();
    } else if (m.kind === 'E') {
      if (isRos) {
        moves.push({ id: 'ccw', title: 'Turn counter-clockwise', kind: 'orbit', name: plain('CCW', 'turn') });
        moves.push({ id: 'cw', title: 'Turn clockwise', kind: 'orbit', name: plain('CW', 'turn') });
        if (ec === 'riemann') addMirrors();
      } else if (isFr) {
        if (ec === 'ring') {
          moves.push({ id: 'cw', title: 'Turn clockwise around ring', kind: 'orbit', name: plain('CW', 'turn') });
          moves.push({ id: 'ccw', title: 'Turn counter-clockwise around ring', kind: 'orbit', name: plain('CCW', 'turn') });
        } else {
          if (ec === 'riemann') addOrbits();
          addGlides();
          addMirrors();
          moves.push({ id: 'ccw', title: 'Slide left along strip', kind: 'line', name: plain('Left', 'slide') });
          moves.push({ id: 'cw', title: 'Slide right along strip', kind: 'line', name: plain('Right', 'slide') });
        }
      } else {
        addOrbits();
        addMirrors();
        addHandles();
        addSlides();
        addGlides();
        addCuts();
        if (ec === 'riemann') moves.push({ id: 'spin', title: 'Spin around pole axis', kind: 'orbit', name: plain('Spin', 'turn') });
      }
    } else if (m.kind === 'S') {
      addOrbits();
      addMirrors();
      if (scChart !== 'peirce') moves.push({ id: 'spin', title: 'Spin around view center', kind: 'orbit', name: plain('Spin', 'turn') });
    }
    const list = [...points, ...lines, ...moves];
    tellApart(list.map((w) => w.name));
    for (const w of list) w.label = w.name.label;
    waysCache = { key, list: wantList ? list : null, meta };
    return waysCache;
  }

  const pathWays = () => (buildOrbifoldWays(deps.page.view.m, true).list || []).slice();

  return { buildOrbifoldWays, pathWays };
}
