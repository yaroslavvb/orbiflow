// play-way-list.js — the ways of each kind that a surface has, and what they are called (gen-names.js). Each of these adds
// its own to the list in the making, `w` (play-ways.js, begin), and to w.meta what the numbers in their ids stand for.
//
//   addOrbits, addHoros     round the points that have an order, and round the cusps
//   addMirrors, addHandles, addSlides, addGlides, addCuts    along the lines
//   plain(label, shape)     a name that no feature of the surface gives

import { unitLn } from './hyp.js';
import { cusped } from './tree.js';
import { cutsOf } from './model.js';
import { picToDomMatrix } from './fluid-domain.js';
import { handleName, placeIcon, wordName } from './gen-names.js';
import { genSetsOf, seenIso } from './play-iso.js';
import { coneFeaturesOf, unitDir } from './play-way-near.js';

export const plain = (label, shape) => ({ label, parts: [{ text: label, color: null }], icon: { shape, colors: [] }, ends: [] });

/** The name of a generator that is a place's own. */
const ofPlace = (pl, kind) => ({ kind, label: pl.label, parts: [{ text: pl.label, color: pl.color }], icon: placeIcon(pl), ends: [pl.id] });

/** What a way says that follows a generator of a feature, in the word for its kind: "Translation round the handle o", "Glide reflection along the crosscap ×". */
const ROUND = { port: 'round the handle', funnel: 'round the funnel', halfFunnel: 'round the half-funnel', cross: 'along the crosscap' };
const byFeature = ({ byId }, type, name) => [wordName(type).label, ROUND[byId.get(name.ends[0])?.kind], name.label].filter(Boolean).join(' ');

const ofType = (grp, type) => (grp ? grp.std.filter((g) => g.what.type === type) : []);

/** The lines of one kind, by their names. One that has none is called by the word for its kind, numbered where several have none. title(name, own): own, whether the name is its own. */
function addLines({ lines }, id, word, names, title) {
  const bare = names.filter((n) => !n).length;
  let k = 0;
  names.forEach((own, i) => {
    const name = own || wordName(word, bare > 1 ? ++k : 0);
    lines.push({ id: names.length === 1 ? id : `${id}.${i}`, title: title(name, !!own), kind: 'line', name });
  });
}

export function addOrbits({ m, byId, places, feats, meta, points }) {
  const items = coneFeaturesOf(m), made = [];
  for (const ord of [...new Set(items.map((x) => x.order))].sort((a, b) => b - a)) {
    const group = items.filter((x) => x.order === ord);
    meta.orbits.set(ord, group);
    group.forEach((it, idx) => {
      const id = group.length === 1 ? `orbit.${ord}` : `orbit.${ord}.${idx}`, no = group.length > 1 ? ` #${idx + 1}` : '';
      // (the point's own place: a cone or a corner of the hyperbolic plane by its number, of the plane and the sphere by its feature)
      const pid = m.kind === 'H' ? (it.source === 'corner' ? 'k' : 'f') + it.key : (feats[it.key] ? feats[it.key].key : null);
      const pl = pid ? byId.get(pid) : null;
      const name = pl ? ofPlace(pl, 'turn') : plain(m.kind === 'S' ? `${ord}-fold${no}` : `Orbit ${ord}${no}`, 'turn');
      const title = m.kind === 'S' ? `Turn about the ${ord}-fold axis ${name.label}` : `Orbit the ${ord}-fold point ${name.label}`;
      made.push({ way: { id, title, kind: 'orbit', name }, at: pl ? places.indexOf(pl) : 1e9 });
    });
  }
  made.sort((a, b) => a.at - b.at);
  for (const { way } of made) points.push(way);
}

export function addHoros({ m, onHalfPlane, byId, places, feats, meta, points, moves }) {
  if (!cusped(m.st)) {
    if (!onHalfPlane) return;
    meta.horos = [{ f: null }];
    moves.push({ id: 'horo', title: 'Slide along a horocycle', kind: 'line', name: plain('Horocycle', 'ideal') });
    return;
  }
  const ideals = places.filter((pl) => pl.kind === 'cusp' || pl.kind === 'ideal-corner');
  const cusps = feats.map((ft, f) => (ft.kind === 'cusp' ? f : -1)).filter((f) => f >= 0);
  meta.horos = cusps.length ? cusps.map((f) => ({ f })) : [{ f: null }];
  meta.horos.forEach(({ f }, i) => {
    const pl = f !== null ? byId.get('f' + f) : (ideals.length === 1 ? ideals[0] : null);
    const name = pl ? ofPlace(pl, 'limit') : wordName('limit'), title = pl ? `Rotation about the cusp ${name.label}` : name.label;
    points.push({ id: meta.horos.length === 1 ? 'horo' : `horo.${i}`, title, kind: onHalfPlane ? 'line' : 'orbit', name });
  });
}

export function addMirrors(w) {
  const { m, grp, meta } = w;
  // (of a frieze laid flat, the mirror along the strip alone)
  const flat = w.isFrieze && w.laidFlat, along = (t) => !flat || Math.abs(t[1]) < 0.25;
  const own = ofType(grp, 'mirror').filter((g) => !flat || (g.what.axis?.dir && along(g.what.axis.dir)));
  const seen = () => (m.kind === 'H'
    ? (m.st.B || 0) > (m.st.F || 0) || !!m.st.mirrorDouble || (w.sc.lines || []).some((l) => l.mirror) || (w.sc.segs || []).length > 0
    : m.kind === 'S' ? (w.sc.mirrors || []).length > 0 : (w.sc.lines || []).some((l) => l.mirror && along(l.t || [1, 0])));
  meta.mirrors = own.length > 0 ? own.map((g) => ({ M: g.M })) : seen() ? [{ M: null }] : [];
  const its = w.places.filter((pl) => pl.kind === 'mirror'), only = meta.mirrors.length === 1 && its.length === 1 ? its[0] : null;
  const verb = m.kind === 'S' || w.isRosette ? 'Roll' : 'Slide';
  addLines(w, 'mirror', 'mirror', meta.mirrors.map((x) => w.named(x.M) || (only && ofPlace(only, 'mirror'))), ({ label }, own) => `${verb} along ${own ? 'the mirror ' + label : label.toLowerCase()}`);
}

export function addHandles(w) {
  const { m, grp, meta } = w;
  meta.handles = (m.kind === 'H' ? (m.st.H || 0) > 0 : m.st.key === 'o') ? ofType(grp, 'slide').map((g) => ({ M: g.M })) : [];
  const one = w.places.filter((pl) => pl.kind === 'port').length < 3;
  addLines(w, 'handle', 'slide', meta.handles.map((x) => w.named(x.M)), (name, own) => (own ? byFeature(w, 'slide', name) : `${wordName('slide').label} through ${one ? 'the' : 'a'} handle`));
}

/** The slides that Time + Color's sets of generators have beside the handles': each axis once, and none that a cut of the list runs along. */
export function addSlides(w) {
  const { m, grp, base, meta } = w;
  if (!grp || !base || (m.kind === 'H' && m.st.elementary)) return;
  const P = picToDomMatrix(m, base);
  if (!P) return;
  const slideOf = (M) => {
    const what = seenIso(m, P, M);
    return what && what.type === 'slide' && what.length > 1e-6 ? { axis: m.kind === 'H' ? what.axis : what.axis.dir, len: what.length } : null;
  };
  const sameAxis = m.kind === 'H'
    ? (a, b) => Math.min(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), Math.hypot(a[0] + b[0], a[1] + b[1], a[2] + b[2])) < 1e-3
    : (a, b) => Math.abs(a[0] * b[1] - a[1] * b[0]) < 1e-3;
  const same = (a, b) => Math.abs(a.len - b.len) < 1e-3 && sameAxis(a.axis, b.axis);
  const had = meta.handles.map((x) => slideOf(x.M)).filter(Boolean), cuts = linesOfCuts(w);
  for (const g of genSetsOf(base).flat()) {
    const slide = g.what?.type === 'slide' ? slideOf(g.M) : null;
    if (!slide || had.some((s) => same(s, slide)) || cuts.some((c) => (c.len === 0 ? sameAxis(c.axis, slide.axis) : same(c, slide)))) continue;
    had.push(slide);
    meta.slides.push({ M: g.M });
  }
  addLines(w, 'slide', 'slide', meta.slides.map((x) => w.named(x.M)), (name, own) => (own ? byFeature(w, 'slide', name) : name.label));
}

/** Where the cuts are that the list has (addCuts): the axis of each, and its length. */
function linesOfCuts({ m, sc }) {
  const lens = new Map(cutsOf(m).filter((c) => c.arc === undefined && !(m.kind === 'H' && c.mir !== undefined && !c.open)).map((c) => [c.id, c.len || 0]));
  const out = [];
  for (const l of [...(sc.lines || []), ...(sc.funnels || [])]) {
    if (l.c === undefined || l.mirror || !lens.has(l.c)) continue;
    const axis = m.kind === 'H' ? l.n && unitLn(l.n) : l.t && unitDir(l.t);
    if (axis) out.push({ axis, len: lens.get(l.c) });
  }
  return out;
}

export function addGlides(w) {
  w.meta.glides = glidesOf(w);
  addLines(w, 'glide', 'glide', w.meta.glides.map((x) => w.named(x.M)), (name, own) => (own ? byFeature(w, 'glide', name) : name.label));
}

/** The group's own glides; where it names none, one for all of them on a hyperbolic surface, one for each heading on the plane (`t`: on the surface itself, for the list stands while the picture is turned). */
function glidesOf(w) {
  const { m, grp, isFrieze } = w;
  if (m.kind === 'H' && m.st.elementary) return [];
  const own = ofType(grp, 'glide').map((g) => ({ M: g.M }));
  if (m.kind === 'H') {
    if (own.length) return own;
    const W = w.weaveNow(m);
    return (m.st.X || 0) > 0 || (W && W.classes && W.classes.some((c) => c.glide)) ? [{ M: null }] : [];
  }
  const axes = w.sc.glides || [];
  if (isFrieze) return axes.length > 0 ? [{ M: own.length ? own[0].M : null, t: [1, 0] }] : [];
  if (own.length) return own;
  const seen = new Set(), out = [], V = m.st.view;
  for (const g of axes) {
    if (!g.t) continue;
    let [ux, uy] = unitDir(g.t);
    if (ux < -1e-6 || (Math.abs(ux) <= 1e-6 && uy < 0)) { ux = -ux; uy = -uy; }
    const key = `${Math.round(ux * 100)}:${Math.round(uy * 100)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ M: null, t: [V[0] * ux + V[3] * uy, V[1] * ux + V[4] * uy] });
  }
  return out;
}

export function addCuts(w) {
  const { m, meta, lines } = w, cuts = cutsOf(m);
  // (the ids count every cut that could be followed, as they did: dir=cut.1 of an address still means the same cut)
  if (m.kind === 'H') meta.cuts = cuts.filter((c) => !(c.mir !== undefined && !c.open));
  else if ((w.sc.lines || []).some((l) => (l.c !== undefined || l.waist) && !l.mirror)) meta.cuts = cuts;
  const has = new Set(lines.map((x) => x.name.label));
  meta.cuts.forEach((c, i) => {
    if (c.arc !== undefined) return;
    const { name, title } = nameOfCut(c, cuts, w);
    if (has.has(name.label)) return;
    has.add(name.label);
    lines.push({ id: meta.cuts.length === 1 ? 'cut' : `cut.${i}`, title, kind: 'line', name });
  });
}

/** A cut is called by what it goes round: a handle, a funnel, a crosscap. Else it has its number. */
function nameOfCut(c, cuts, w) {
  const its = (...kinds) => w.places.filter((pl) => kinds.includes(pl.kind) && pl.cut === c.id);
  // (a handle's waist is both its ports'; the waist of the cylinder ff is both its funnels', and has the first one's name)
  const ports = c.o !== undefined ? its('port') : [];
  if (ports.length) {
    const { color } = ports[0], label = handleName(ports[0].label);
    const name = { kind: 'slide', label, parts: [{ text: label, color }], icon: { shape: 'slide', colors: [color].filter(Boolean) }, ends: ports.map((pl) => pl.id) };
    return { name, title: byFeature(w, 'slide', name) };
  }
  const owns = its('funnel', 'halfFunnel', 'cross');
  if (owns.length) {
    const type = owns[0].kind === 'cross' ? 'glide' : 'slide', name = { ...ofPlace(owns[0], type), ends: owns.map((pl) => pl.id) };
    return { name, title: byFeature(w, type, name) };
  }
  return { name: plain(cuts.length > 1 ? `Cut ${cuts.indexOf(c) + 1}` : 'Cut', 'cut'), title: 'Slide along the cut' };
}
