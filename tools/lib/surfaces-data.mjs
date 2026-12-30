// surfaces-data.mjs: what the page "Surfaces in Orbiflow" (docs/surfaces/) tells of every drawing of a surface, out of the app's own lists: src/surface-views.js (which surface each is, and which it is made of copies of), src/cards.js (its story).
import { copiesIn, DRAWING_NAMES, exceptionOf, lines, listed } from '../../src/surface-views.js';
import { MODELS, PEOPLE, whenOf } from '../../src/cards.js';
import { chiOf, parseSignature, sigTextOf } from '../../src/signature.js';
import { makeModel } from '../../src/model.js';
import { nameOf } from '../../src/describe.js';
import { decByDefault } from '../../src/page-address.js';

export const APP = 'https://yaroslavvb.github.io/orbiflow/';
const sigOf = (typed) => parseSignature(typed === '1' ? '' : typed), star = (t) => t.replaceAll('*', '∗');
/** The app opened at a drawing on a surface. (Some surfaces open with the scissors on, and those lie on the page's own shape: dec=0 puts them away.) */
export function linkTo(typed, id) {
  let cut = false; try { cut = decByDefault(makeModel(sigOf(typed)), false); } catch { /* a bad orbifold has no shape to cut */ }
  return `${APP}#k=${typed}&tab=surface${cut ? '&dec=0' : ''}&sv=${id}`;
}

/** The parts of the page, in order. A drawing stands where the first surface that it is belongs; one that only covers others, where the surface that is made of their copies does. */
export const PARTS = [
  { id: 'spheres', name: 'Spheres' }, { id: 'one-sided', name: 'One-sided' }, { id: 'tori', name: 'Tori' }, { id: 'handles', name: 'More handles' },
  { id: 'mirrors', name: 'With rims' }, { id: 'infinity', name: 'Reaching infinity' }, { id: 'solids', name: 'Solids and balls' },
];
function partOf({ typed, base }) {
  if (base === '1') return 'solids';
  if (base === 'endless') return 'infinity';
  const of = base ? base.split(':')[0] : typed, s = sigOf(of);
  if (s.cross) return 'one-sided';
  if (/[if.|]/.test(of)) return 'infinity';
  if (s.mirrors?.length) return 'mirrors';
  return (s.handles || 0) > 1 ? 'handles' : s.handles ? 'tori' : 'spheres';
}

/**
 * The drawings of one part in the order of the page: the app's own, but handles by their number, solids by how many motions they have (the icosahedron's 120 first), what reaches infinity by its Euler number (planes, horns, tubes, three ends ..., and last what repeats for ever), and what is a family (enneper_3, enneper_4 ...) together, by its numbers.
 */
function inOrder(list) {
  const handles = (d) => sigOf(d.of).handles || 0, motions = (d) => -Math.max(...d.covers.map((c) => c.copies || 0));
  const euler = (d) => { if (d.of === 'endless') return Infinity; const [n, of] = chiOf(sigOf(d.of)); return -n / of; }, rank = { handles, solids: motions, infinity: euler }[list[0].part] || (() => 0);
  const all = list.map((d, i) => ({ d, i, r: rank(d), family: d.id.replace(/_\d+$/, '_'), n: Number(/_(\d+)$/.exec(d.id)?.[1] ?? 0) })).sort((a, b) => a.r - b.r || a.i - b.i), first = new Map(all.map((a, i) => [a.family, i]).reverse());
  return all.sort((a, b) => first.get(a.family) - first.get(b.family) || a.n - b.n).map(({ d: { of, ...d } }) => d);
}

/** What a surface is, in the app's words as far as they are a name: "A real projective plane", "A sphere with three cusps". (That it is closed or non-orientable they say of some alone.) */
const whatOf = (typed) => (typed === 'endless' ? '' : nameOf(sigOf(typed)).split(/[.:]/)[0].replace(/ with no .*|\bclosed |\bnon-orientable /g, '').replace(/.*torus.*/, '$&, genus 1'));

/** [{ id, name, what, part, when, people: [name], text, sources: [{ t, u }], is: [{ typed, sign, href }], covers: [{ typed, sign, copies, tells, href }] }]. is: the surfaces that it is. covers: those of which so many copies make it up (null: copies without end). */
export function drawings() {
  const all = lines();
  const told = listed().map(({ id }) => {
    // (a whole plane, or a tube with funnels, has a rim only where it is cut off: so Enneper's surface and the catenoid are first what they are without one)
    const own = all.filter((l) => l.id === id), cut = (l) => Number(!l.base && l.typed.includes('*')), mine = own.some((l) => !l.base && /[f.]/.test(l.typed)) ? own.sort((a, b) => cut(a) - cut(b)) : own;
    const of = (mine[0].base || mine[0].typed).split(':')[0], line = ({ typed }) => ({ typed, sign: star(sigTextOf(sigOf(typed))) || '1', href: linkTo(typed, id) }), m = MODELS[id];
    return {
      id, of, name: DRAWING_NAMES[id], what: whatOf(of), part: partOf(mine[0]), when: whenOf(m), people: m.who.map((w) => PEOPLE[w].name), text: m.text, sources: m.sources,
      is: mine.filter((l) => !l.base).map(line), covers: mine.filter((l) => l.base).map((l) => ({ ...line(l), copies: copiesIn(l.base, sigOf(l.typed)), tells: exceptionOf(l.base, sigOf(l.typed)) })),
    };
  });
  return PARTS.flatMap((p) => inOrder(told.filter((d) => d.part === p.id)));
}
