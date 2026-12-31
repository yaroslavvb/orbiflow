// page-body.js — the shape on the page is the one that the scissors cut (body-figure.js): when a surface gets it, and what the page and the stage tell each other of it.
//
//   parts.body.take(look, later)  the surface on the page has the figure it is cut on, if it needs one, with the cuts it shows. true: the print has to be laid on it anew.
//                                 look: what an address asks (page-address.js), while it is taken up: the page's own layout is still the one before
//                                 later: one that is not made yet is only begun
//   parts.body.toCome()           the figure that the surface needs and has not, in steps (in-steps.js); null where there is none to be made
//   parts.body.changed(before, joined)  a cut was made, or one was joined. before: the model as it was, { kind, st, geo }
//   parts.body.has()              is the surface shown on such a figure?   parts.body.isScissors()  and is it there from the scissors alone, so that a page which opens without them has another?
//   parts.body.pose(pose)         its drawing as the stage has it: with the names of its ends and the numbers of its cuts, and with what a tap on it means
//   parts.body.ownInPlain(m)      is the surface on that shape under Plain as well, without the scissors?   parts.body.letGo(): it goes back to its bare figure
//   parts.body.wayInSight(ends)   which of the ways round these two ends the cut is to go (carve.js, Two ways), by its number: the first, 0, but where one sees another as the shape stands and not that one
//   parts.body.copyWord()         which copy of the pattern it lies on under "Time + Color", for the address
//   parts.body.under()            the assignment is on that the address of take(look) has said it for
//   parts.body.makeAhead()        the surface stands: the figure it would be cut on is made in the page's spare time, for the scissors to find it
//
// A surface needs one while the scissors are on (beside the Pattern as well, where that is in front), and for good once it is cut another way than it opens with, or slid out of its drawing (a cushion with a Length of his own):
// no drawing of the page's is made for that. It is kept by the model's state, which a slider changes in place and a cut replaces.

import { createBodyFigure, figureAhead, wordOf } from './body-figure.js';
import { asItOpens, isPillow } from './body-pillow.js';
import { isTorus } from './body-torus.js';
import { cushionSigns } from './body-signs.js';
import { figureOf, giveFigure, homeShape, ownShape, printedShape } from './printed-shapes.js';
import { whole } from './in-steps.js';
import { nowMs } from './browser.js';
import { afterPicture, reportErr } from './loop.js';
import { standing } from './gl3-printed.js';
import { rayAt } from './gl3-pick.js';
import { CORNER_BEAD } from './gl3-mesh.js';
import { RAIL } from './drawing-lines.js';
import { hiddenBehind } from './vendor/zipper/render3d-mesh.js';
import { alongEdge, edgesOf, edgeStats } from './cut-band-edge.js';
import { withLights } from './body-lit.js';
import { litAlready } from './body-tints.js';
import { isPainted, wornShape } from './skin-sheet.js';
import { keyOf } from './tree.js';
import { windBy } from './body-chain.js';
import { makeModel, sigOf, sigToken } from './model.js';
import { tcUid } from './tc-store.js';

/** Pieces apart are seen with so much more room round them. */
const ROOM = 1.05;
/** So near a rim, px, a tap means the end that it is of. */
const NEAR = { mouse: 14, touch: 24 };

/** A turn of the page's spare time is so long, ms, and one for the cut whose two ends he has chosen; and so long a slider is to have stood still. */
const TURN = 5, NEXT = 8, STILL = 250;

/** Is it a surface that a hand can cut: a hyperbolic one, or the flat pillow? Or the flat torus, which is cut at its waist from the first, as a handle is? */
const canBeCut = (m) => m?.kind === 'H' || isPillow(m) || isTorus(m);

export function createPageBody({ page, parts, dom: { still = false } = {} }) {
  const none = new WeakSet();
  /** Where motion is to be reduced the pieces stand apart, or together, with the press, as on the bare figure (page-draw3.js, stepPhase). Until Thu 24 Dec 2026 they took their second all the same. */
  const atOnce = (figure) => { if (still && figure.moving) { figure.stand(figure.apart, 0); figure.stand(figure.apart, Infinity); } };
  let shown = null, poses = null;

  /** What is made ahead, a little at a time: { of, word, steps, made }. `of` and `word`: what for, and for which state of it. */
  const some = (job, ms) => tried(job, () => { const until = nowMs() + ms; for (;;) { const { done, value } = job.steps.next(); if (done) { job.steps = null; job.made = value; return false; } if (nowMs() >= until) return true; } });
  /** All of it, now. */
  const all = (job) => { tried(job, () => { if (job.steps) { job.made = whole(job.steps); job.steps = null; } }); return job.made; };
  /**
   * A surface may be cut and slid in ways that nobody has tried, and what is made for it fail. Then it is said, and the page goes on: with the figure made afresh, or with the bare one. A press of Cut
   * that stopped there had cut the surface and shown nothing of it, and an address that did had opened another surface.
   */
  const tried = (job, work, or = false) => { try { return work(); } catch (e) { if (job) { job.steps = null; job.made = null; } reportErr(e); return or; } };
  // The figure of a surface that is shown and has not been cut: the scissors ask for it, and it takes a tenth to a quarter of a second
  let coming = null;
  function begin(m) { if (coming?.of !== m.st || coming.word !== wordOf(m)) coming = { of: m.st, word: wordOf(m), steps: figureAhead(m), made: null }; return coming; }
  function makeAhead() {
    const m = page.view.m;
    if (!canBeCut(m) || figureOf(m) || none.has(m.st) || !(printedShape(m) || homeShape(m))) return;
    if (begin(m).steps) afterPicture('figure ahead', () => {
      if (!(coming?.of === page.view.m?.st && !page.figure.phases.length && coming.steps)) return false;
      return some(coming, TURN);
    }, TURN);
  }
  const figureFor = (m) => { const had = coming?.of === m.st && coming.word === wordOf(m) ? coming : null; coming = null; return had ? all(had) : tried(null, () => createBodyFigure(m), null); };
  // The body after the cut about two chosen ends: made while he looks at the loop, and there when he presses Cut
  let next = null, wait = 0;
  function foresee(figure, m, ends) {
    const over = page.choice.over, same = next?.of === figure && next.over === over && next.ends.every((e, i) => e === ends[i]);
    if (same && next.word === wordOf(m)) return;
    const job = (next = { of: figure, word: wordOf(m), ends: ends.slice(), over, steps: figure.foresee(m, ends, over), made: null });
    const go = () => afterPicture('cut ahead', () => (next === job && job.steps ? some(job, NEXT) : false), NEXT);
    clearTimeout(wait);
    // (the same two ends again: a slider moves, and all of it would be for nothing with its next step)
    if (same) wait = setTimeout(go, STILL); else go();
  }

  const opened = new Map(), cutsOf = ({ st }) => Object.entries(st.cuts ?? {}).map(([c, x]) => [c, x.len, x.tw, x.vis].join(':')).join();
  /**
   * Is the bare figure, which stands there under Plain, another shape than the one that the scissors cut? It is where he has cut the surface or slid a Length, for its balls and tubes are as wide as those say; where
   * it has a crown, which stands off from its own neck as though it were cut there; and on a plate with arcs, that it shows where the other has none until the scissors are on. Such a surface is on the shape
   * that is cut under Plain too, before the scissors and after them: until Thu 24 Dec 2026 it was one shape with them and another without.
   */
  function ownInPlain(m) {
    if (m?.kind !== 'H' || !m.st.cuts) return false;
    const its = Object.values(m.st.cuts), key = sigToken(m);
    if (!its.length) return false;
    if (m.st.mirrorDouble || its.some((x) => x.crown !== undefined)) return true;
    if (!opened.has(key)) opened.set(key, cutsOf(makeModel(sigOf(m))));
    return opened.get(key) !== cutsOf(m);
  }
  /** Is the surface to be shown on such a figure? (It has a cut to show on it, or has not the drawing that it opens with. Beside the Pattern it is in sight only where there is room for the two: page-layout.js, both. The donut keeps the one that it was lent until that is let go) */
  const needs = (m, { tab, dec }, look) => (tab === 'surface' ? dec || !!figureOf(m)?.isLent || (isPillow(m) ? !asItOpens(m) : ownShape(m) !== homeShape(m)) || (!!page.print?.unpainted && ownInPlain(m)) : dec && !look && parts.layout.both());
  /** ... and has it none? */
  const lacks = (m, how, look) => canBeCut(m) && !figureOf(m) && !none.has(m.st) && needs(m, how, look);
  const laid = () => ({ tab: page.layout.mainTab, dec: page.layout.decomposing });
  function toCome() {
    const m = page.view.m;
    return lacks(m, laid()) && begin(m).steps ? (function* (job) { while (job.steps && some(job, 0)) yield; })(coming) : null;
  }
  /** What an address with "Time + Color" says of the copy that the shape lies on: { st, word, law }, for which state of the surface and under which assignment (by its number: it is set once this is said, and then page-load.js says so, `under`). The shape may be made later, when the Surface is put in front. (One that says nothing of it is of before Sun 27 Dec 2026, and opens as it did: body-figure.js, inPatches) */
  let told = null;
  const toldNow = () => (told?.st === page.view.m.st && (told.law ?? tcUid()) === tcUid() ? told.word : ''), under = () => { if (told) told.law = tcUid(); };
  function take(look = null, later = false) {
    const m = page.view.m, how = look ?? laid(), { dec } = how;
    if (look) told = look.tc ? { st: m.st, word: look.fig } : null;
    if (!canBeCut(m)) { shown = null; return false; }
    if (lacks(m, how, look)) {
      if (later) { begin(m); return false; }
      const figure = figureFor(m);
      if (figure) { giveFigure(m, withLights(figure)); if (figure.wound) { windBy(m.st, figure.wound); figure.wound = null; } if (toldNow() || (look && told)) figure.lieOn?.(told.word); parts.surfaceViews.drawn(); } else none.add(m.st);
    }
    // (the donut is lent its one for the scissors, and once the rims have closed the stage's own drawing is there again, for Unfold too: body-torus.js)
    if (!dec && figureOf(m)?.isLent && !figureOf(m).apart) { letGo(); shown = null; return true; }
    const figure = figureOf(m);
    if (figure && dec) tried(null, () => { figure.cutAs(m); atOnce(figure); });
    const now = figure ? figure.cut : null, anew = now !== shown;
    shown = now;
    return anew && !!now;
  }
  function changed(before, joined = false) {
    const m = page.view.m, figure = figureOf(before), job = next;
    next = null;
    if (!figure) { if (told?.st === before.st) told.st = m.st; return; }
    if (!joined && job?.of === figure && job.word === wordOf(before)) all(job);
    if (tried(null, () => figure.after(before, m))) { giveFigure(m, figure); atOnce(figure); }
  }

  /**
   * The cushion of cone points alone (237, 3333) has no bare figure by which the signs of its points stand, as the other shapes have (page-surface-views.js, poseOfCoat): until Thu 24 Dec 2026 it was the one
   * closed shape without signs, and had them from the first time that the scissors were on. It has its own (body-signs.js), until the scissors bring the figure that is cut; and where nothing can be cut on it they stand there under those
   * too, with the names. (For six days it had those of the figure that is made ahead for the scissors: they came a second or two after the shape, and 22222, which "Unfold!" would lie over, made room for them only then: key-room.js)
   */
  const signs = new WeakMap();
  function lentTo(m) {
    if (m?.kind !== 'H' || !m.st) return null;
    if (!signs.has(m.st)) signs.set(m.st, tried(null, () => cushionSigns(m), null));
    return signs.get(m.st);
  }
  /** The drawing `pose` (gl3-model.js, posedAs) while the surface is shown on its figure. */
  function pose(p) {
    const m = page.view.m, figure = figureOf(m) ?? lentTo(m);
    if (!figure || !p || p.model !== figure.id) return p;
    const decomposing = page.layout.decomposing, sel = page.choice.sel;
    // (where the page has just looked for that cut and found none, it is not looked for once more: on a surface drawn out by far each time takes seconds)
    if (figure.loopAbout(m, decomposing && sel.length === 2 && page.choice.pv?.ok !== false ? sel : [], page.choice.over)) foresee(figure, m, sel);
    figure.choose(page.choice.active);
    // (and what is chosen is lit on the shape too, body-lit.js: under Plain only what is not lit there with the ends' own colours, body-tints.js)
    const chosen = decomposing ? [...sel.map(keyOf), ...(page.choice.active === null ? [] : ['c' + page.choice.active])] : [], bare = page.print?.unpainted && isPainted(figure.id) ? wornShape(figure.home)?.sheet?.pose : null;
    figure.light?.(m, bare && chosen.length ? chosen.filter((k) => !litAlready(bare).has(k)) : chosen);
    const wide = decomposing && figure.cuts.length ? ROOM : 1;
    if (poses?.figure !== figure || poses.wide !== wide || poses.of !== p) poses = { figure, wide, of: p, pose: { ...p, radius: p.radius * wide, named: named(figure) } };
    return poses.pose;
  }
  /** How the figure's own frame (r, u, e) stands in the stage's world, and a way of that world in it. */
  const frameOf = (figure) => { const { r, u, e } = standing(figure.stance); return { r, u, e, back: (v) => [r, u, e].map((a) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2]) }; };
  /** (one that is made ahead is asked too: with the Pattern alone in front the shape that he turns to next is to have the cut in sight) */
  function wayInSight(ends) {
    const m = page.view.m, figure = figureOf(m) ?? (coming?.of === m.st && coming.word === wordOf(m) && !coming.steps ? coming.made : null);
    return figure?.wayInSight ? tried(null, () => figure.wayInSight(m, ends, frameOf(figure).back(parts.stage.eye())), 0) : 0;
  }
  function named(figure) {
    const { r, u, e, back } = frameOf(figure), out = (p) => [0, 1, 2].map((i) => r[i] * p[0] + u[i] * p[1] + e[i] * p[2]);
    let hides = null, step = -1, edges = { step: -1 };
    /** An end as the page's cuts name it. */
    const endOf = (q) => (q.f !== undefined ? { key: q.key, f: q.f } : q.k !== undefined ? { key: q.key, k: q.k, kind: 'corner' } : q.s !== undefined ? { key: q.key, c: q.c, s: q.s } : { key: 'c' + q.c, c: q.c });
    return {
      pieces: [], tubes: [],
      /** A word for the lines of what is chosen: with another one the stage lays them anew. (Asked, and no number of this record: under Plain the page has a copy of it, page-surface-views.js) */
      lit: () => figure.lit ?? '',
      /** The names of its ends and the numbers of its cuts, as the eye sees them: gl3-names.js, place. */
      marks: (cam) => figure.marks(back(cam.f.map((v) => -v))).map((q) => ({ ...q, x: out(q.x), at: out(q.at), end: q.number && !q.whole ? null : endOf(q) })),
      /** What hides them: the figure itself, coarse. */
      shade() {
        if (step !== figure.step) {
          const s = figure.hides(), pos = hides?.pos.length === s.pos.length ? hides.pos : new Float32Array(s.pos.length);
          for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) pos[i + k] = r[k] * s.pos[i] + u[k] * s.pos[i + 1] + e[k] * s.pos[i + 2];
          hides = { ...s, pos, scratch: null }; step = figure.step;
        }
        return hides;
      },
      /**
       * The highlighted bands, for the page's meter of jagged ones: how smooth the inside edge of each chosen cuff is in the picture (cut-band-edge.js). null: none is in sight, or the pieces are on their way.
       * The meter looked where a neck comes through a ball (cut-band-jagged.js), and until Thu 24 Dec 2026 it said nothing of the shape that is cut. chosen: is the end of that key highlighted?
       */
      bandInfo({ cam, chosen, ...look }) {
        // (a cushion that nothing can be cut on has no cut mesh: body-signs.js)
        if (!figure.cuts.length) return null;
        const { cut, cuts } = figure, its = cut.sides.map((side, k) => k).filter((k) => cuts.includes(cut.sides[k].c) && chosen(cut.sides[k].key));
        if (!its.length || figure.moving || figure.apart < 1) return null;
        if (edges.step !== figure.step) edges = { step: figure.step, of: new Map() };
        const { pos, norm } = figure.record(page.view.m).mesh.at(1), inWorld = (A) => { for (let i = 0; i < A.length; i += 3) A.set(out(A.subarray(i, i + 3)), i); return A; };
        const edgeOf = (line) => { const x = alongEdge(line, pos, norm, cut.wide); return { n: x.n, at: inWorld(x.at), even: inWorld(x.even), norm: inWorld(x.norm) }; };
        for (const k of its) if (!edges.of.has(k)) edges.of.set(k, edgesOf(cut)[k].map(edgeOf));
        const s = this.shade();
        return edgeStats(its.map((k) => ({ port: /[+-]$/.test(cut.sides[k].key), edges: edges.of.get(k) })), { ...look, eye: cam.eye, hidden: (points) => hiddenBehind(s.pos, s.n, s.tri, s.m, cam.VP, points, CORNER_BEAD) });
      },
      /** The end that a tap at x, y of the picture means, or null: the one whose rim is near it, else the mirror whose rail is there, else the one whose part of the figure is. */
      hit(x, y, { cam, rectW, rectH, fov, project, aside = (line) => line.points, touch }) {
        const way = rayAt(x, y, cam, rectW, rectH, fov), h = figure.hit(back(cam.eye), back(way)), deep = h ? h.t + 0.12 * figure.size : Infinity;
        let best = null, least = touch ? NEAR.touch : NEAR.mouse;
        const offer = (p, end, before = 0) => {
          const at = out(p), q = project(at), far = cam.eye.reduce((s, v, i) => s + (at[i] - v) * way[i], 0);
          if (!q || far > deep) return;
          const d = Math.hypot(q.x - x, q.y - y) - before;
          if (d < least) { least = d; best = end; }
        };
        for (const rim of figure.rims()) for (const p of rim.points) offer(p, rim);
        // (a cone point stands at the outline of the shape more often than not, and a hand aims at the very point: beside it the way of the eye meets nothing, and until Thu 24 Dec 2026 a click there
        // meant nothing. And it goes before a rim that runs through it, as the crown's of 22∗4 runs through both of its own.)
        for (const q of figure.marks(back(cam.f.map((v) => -v)))) if (!q.number) offer(q.x, q, /^f/.test(q.key) ? 6 : 0);
        if (best) return endOf(best);
        const rail = railBy(x, y, { cam, rectH, fov, project, aside, deep, way, reach: touch ? NEAR.touch : NEAR.mouse });
        return rail?.isOn || !h || h.none ? rail && endOf(rail.mirror) : endOf(h);
      },
    };
    /**
     * The mirror whose rail is at x, y of the picture, as thick as it is seen and where the stage laid it, beside the sheet in the Weave (strand-rails.js): { mirror, isOn }; or no farther from there than a hand may be from the rim of a cut. The figure
     * ends at its mirrors, so one half of a rail is off it, and there a click met nothing: a quarter of all that is red on o∗ and a third on ∗∗∗ was dead on his laptop, and in the Weave, as the rail went aside for a strand, two thirds of it (Thu 31 Dec
     * 2026, before that was live)
     */
    function railBy(x, y, { cam, rectH, fov, project, aside, deep, way, reach }) {
      let best = null;
      for (const mirror of figure.mirrors?.(page.view.m) ?? []) {
        const points = aside(mirror.rail), seen = points.map(project);
        for (let i = mirror.rail.closed ? 0 : 1; i < points.length; i++) {
          const p = points.at(i - 1), q = points[i], a = seen.at(i - 1), b = seen[i]; if (!a || !b) continue;
          const vx = b.x - a.x, vy = b.y - a.y, t = Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / (vx * vx + vy * vy || 1))), w = a.w + t * (b.w - a.w), off = Math.hypot(x - a.x - t * vx, y - a.y - t * vy), half = (RAIL * rectH) / (2 * w * Math.tan(fov / 2)), isOn = off < half;
          if (off > Math.max(reach, half) || (best && !(isOn ? !best.isOn || w < best.w : !best.isOn && off < best.off)) || cam.eye.reduce((s, v, k) => s + (p[k] + t * (q[k] - p[k]) - v) * way[k], 0) > deep) continue;
          best = { mirror, isOn, off, w };
        }
      }
      return best;
    }
  }

  /** The surface goes back to its bare figure (page-surface-views.js, closes). The one that it was cut on is kept as one that is made ahead, for the next press of the scissors. */
  function letGo() {
    const m = page.view.m, made = figureOf(m);
    giveFigure(m, null);
    made?.lieOn?.(null);
    told = null;
    if (made) coming = { of: m.st, word: wordOf(m), steps: null, made };
  }

  /** Which copy of the pattern it lies on under "Time + Color", for the address (body-figure.js, copyWord): until there is a shape, the one that the page's own address said. (A page that is loaded again with the Pattern in front has none yet: it said nothing, and with the next Reload the shape was on another copy) */
  const copyWord = () => { const figure = figureOf(page.view.m); return figure ? figure.copyWord?.() ?? '' : toldNow(); };
  const has = () => !!figureOf(page.view.m), isScissors = () => has() && !needs(page.view.m, { tab: 'surface', dec: false });
  return { take, under, toCome, changed, pose, makeAhead, ownInPlain, letGo, has, isScissors, wayInSight, copyWord };
}
