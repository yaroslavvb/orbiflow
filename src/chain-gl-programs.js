// chain-gl-programs.js — the programs of the strands' painter (chain-gl.js): which there are, which of them the picture at hand is drawn
// with, and when the card makes each and draws with it for the first time.
//
// A picture is drawn with a few of them: 3333's Quotient with its ground, the two of its sheets, its marks and its shutter; a ball, and a
// fluid without marks, with none. Until Mon 28 Dec 2026 all nineteen were made for any picture, 300,000 signs of text, and it was drawn once
// the last of them was there. Now the pane tells of its picture (foresee), and the painter is ready with those that it asks for. The others
// come after it, one to a turn, in the order in which a hand is likely to ask for them (plan-pane.js, likelyNext).
//
// THE FIRST DRAWS. What the driver draws with it builds at a program's first draw into each kind of picture, 40 to 150 ms apiece on an M5
// that never saw it, and nothing of any page is shown meanwhile. Until Thu 24 Dec 2026 all of them were sent in one go, 1.0 to 1.25 s of the
// card, and into a picture in light, where of all these only the shutter draws and the folding painter's atlas: the strands' were built
// again in the first picture on the canvas, and again under the first move of a hand (his ask of Wed 23 Dec 2026: "drops in frames,
// hitches"). Now each is a step of its own (first-draw.js). Those that the picture at hand needs come first, at rest and as it moves, and
// the painter is ready when the card is through with them; the rest are made while the page rests (firstDraw), and the shutter of a chart
// that comes up at once (prepareShutter).
//   canvas   what a picture at rest is painted on, and what the shutter's last pass draws on
//   shown    a picture that keeps its values as the screen does: what moves is painted in it (beginAsShown), and a print's marks (blurCanvas2D)
//   light    a picture in light: what the shutter reads and its first pass writes, and the folding painter's atlas (renderToFbo)

import {
  GROUND_VS, GROUND_FS, RIBBON_VS, RIBBON_FS, DOT_VS, DOT_FS, CONE_VS, CONE_FS, FUNNEL_VS, FUNNEL_FS, FUNNEL_CUFF_FS, CUSP_FILL_VS, CUSP_FILL_FS,
  LINE_VS, LINE_FS, FLAT_VS, FLAT_FS, WEAVE_VS, WEAVE_FS, COMMA_VS, COMMA_FS, KAGOME_POLY_VS, KAGOME_POLY_FS,
  FLOW_CHART_VS, FLOW_CHART_FS, FLOW_DISC_FAST_FS, FLOW_PLANE_FAST_FS,
} from './chain-gl-shaders.js';
import { SHEET_FILL_VS, SHEET_FILL_FS, SHEET_LINE_VS, SHEET_LINE_FS } from './chain-gl-sheets.js';
import { FLAT_SHEET_VS, FLAT_SHEET_FS } from './chain-gl-flat.js';
import { programsOfScene } from './chain-gl-layers.js';
import { theLinks } from './card-programs.js';
import { drawFirst, isInCrowd, nameOfTexts, turnsOf } from './first-draw.js';
import { isAtHand } from './programs-ahead.js';
import { QUAD_VS, SRGB_GLSL, compileProgramBatch } from './gl-utils.js';
import { PIECE, isShutterElsewhere, likelyNext, moversOf, strandsShutter } from './plan-pane.js';
import { shaderCompile } from './shader-compile.js';
import { soon } from './loop.js';

const TEXTS = {
  ground: [GROUND_VS, GROUND_FS], ribbon: [RIBBON_VS, RIBBON_FS], dot: [DOT_VS, DOT_FS], cone: [CONE_VS, CONE_FS],
  funnel: [FUNNEL_VS, FUNNEL_FS], funnelCuff: [FUNNEL_VS, FUNNEL_CUFF_FS], cuspFill: [CUSP_FILL_VS, CUSP_FILL_FS], line: [LINE_VS, LINE_FS], flat: [FLAT_VS, FLAT_FS],
  weave: [WEAVE_VS, WEAVE_FS], comma: [COMMA_VS, COMMA_FS], kagomePoly: [KAGOME_POLY_VS, KAGOME_POLY_FS],
  flowChart: [FLOW_CHART_VS, FLOW_CHART_FS], flowDiscFast: [FLOW_CHART_VS, FLOW_DISC_FAST_FS], flowPlaneFast: [FLOW_CHART_VS, FLOW_PLANE_FAST_FS],
  sheetFill: [SHEET_FILL_VS, SHEET_FILL_FS], sheetLine: [SHEET_LINE_VS, SHEET_LINE_FS], flatSheet: [FLAT_SHEET_VS, FLAT_SHEET_FS],
  // Two more, which put a picture blended in display colours into light (linearizeTex): `meshCopy` pixel for pixel, `gather`
  // where it is drawn together in fewer, larger ones, each of which has the light of those it covers. Where a card refuses
  // them the shutter decodes the raw colour samples itself.
  meshCopy: [QUAD_VS, `#version 300 es
    precision highp float;
    uniform sampler2D uSrc;
    out vec4 colour;
    ${SRGB_GLSL}
    void main() {
      vec4 t = texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0);
      colour = t.a > 1e-4 ? vec4(srgbToLin(clamp(t.rgb / t.a, 0.0, 1.0)) * t.a, t.a) : vec4(0.0);
    }`],
  gather: [QUAD_VS, `#version 300 es
    precision highp float;
    uniform sampler2D uSrc;
    uniform vec2 uStep;   // how many of its pixels one of these spans: not over two
    out vec4 colour;
    ${SRGB_GLSL}
    void main() {
      vec2 lo = floor(gl_FragCoord.xy) * uStep, hi = lo + uStep;
      ivec2 first = ivec2(floor(lo + 1e-4)), last = textureSize(uSrc, 0) - 1;
      vec4 sum = vec4(0.0);
      for (int y = 0; y < 3; y++) for (int x = 0; x < 3; x++) {
        ivec2 at = first + ivec2(x, y);
        vec2 part = min(vec2(at) + 1.0, hi) - max(vec2(at), lo);
        if (part.x <= 1e-4 || part.y <= 1e-4) continue;
        vec4 t = texelFetch(uSrc, min(at, last), 0);
        if (t.a > 1e-4) sum += part.x * part.y * vec4(srgbToLin(clamp(t.rgb / t.a, 0.0, 1.0)) * t.a, t.a);
      }
      colour = sum / (uStep.x * uStep.y);
    }`],
};
export const STRAND_PROGRAMS = Object.freeze(Object.keys(TEXTS));
const isShutter = (name) => name.startsWith('flow'), isCopy = (name) => name === 'meshCopy' || name === 'gather';
const isFolding = (name) => name.startsWith('fold');                                // (the folding painter's own two: domain-gl.js)
const keyOf = ({ name, way }) => `${name} ${way}`, nameOfKey = (key) => key.split(' ')[0];

/** Thrown out of the drawing of a picture by a program that is still to be made: the picture then comes to nothing (chain-gl.js, whole). */
export const LACKS = Object.freeze({ message: 'a program that is still to be made' });

/**
 * o: { gl()                 the context, once it is open
 *      asyncCompile         they are made between pictures; else all at once
 *      corners(name, draw)  the corners that a program reads: draw(vao)
 *      take(name, program)  one is there; null: it is not, or no more
 *      isLight()            whether the card draws into a picture in light
 *      isShown()            whether a picture is up on the context's canvas
 *      isUnderHand()        whether a hand moves the picture
 *      onReady(again)       the picture at hand can be drawn;  again: it is to be painted once more, as it stands, over a first draw that it has no need of }
 */
let painters = 0;
export function createStrandPrograms({ gl: contextOf, asyncCompile, corners, take, isLight, isShown, isUnderHand, onReady }) {
  const made = new Map(), begun = new Set(), jobs = new Set(), laterDraws = [], owed = new Set();     // (owed: first draws that a picture waits for whose program had come before it)
  const unforeseen = new Set(), opensWith = new Set();                                                 // (opensWith: what the picture is drawn with that was up as the context was opened)
  let told = null;            // the picture at hand, as the pane tells of it (foresee)
  let isOpen = false, isReady = false, hasStood = false, isRefused = false, isToBring = false, waiting = null, under = [];       // (under: the first draws that go under the next picture)
  const bringKey = 'chain-gl.bring-' + (++painters);
  let asked = null;           // what a picture that moves lacks for its shutter, as it said last (askFor)
  const isThere = (name) => made.has(name), mayGoAhead = (name) => theLinks.mayBeAhead(...TEXTS[name]) || isAtHand();

  /** The kind of picture that a way draws into, as drawFirst takes it. */
  const kindOf = (way) => { const gl = contextOf(); return way === 'canvas' ? null : { internal: way === 'light' && isLight() ? gl.SRGB8_ALPHA8 : gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE }; };
  const waysOf = (name) => (isCopy(name) ? ['light'] : isShutter(name) ? ['light', 'canvas'] : isLight() ? ['canvas', 'shown', 'light'] : ['canvas', 'shown']);
  /** The first draws with one of them, one into each kind of picture. */
  function firstDrawsOf(name, program) {
    const [vs, fs] = TEXTS[name], texts = nameOfTexts(vs, fs), blend = name === 'ground' || isShutter(name) || isCopy(name) ? null : ['ONE', 'ONE_MINUS_SRC_ALPHA'];
    return waysOf(name).map((way) => ({
      name, way, key: texts + way,
      weight: fs.length,                                                                // (the time goes by this text; the corners' own, as long, takes next to none)
      draw: () => corners(name, (vao) => drawFirst(contextOf(), vao, program, { into: kindOf(way), blend })),
    }));
  }

  /** Does the picture at hand need it, at rest or as it moves? Where nobody told of one, it may. */
  function isNeeded({ name, way }) {
    if (!told) return true;
    if (isCopy(name)) return !!told.kind;
    if (told.folds === 'first') return name === 'fold' + told.kind || (way === 'light' && told.names.has(name));
    if (isFolding(name)) return false;
    if (isShutter(name)) return name === strandsShutter(told.kind, told.chart);
    return way !== 'light' && told.names.has(name) && !(way === 'canvas' && told.alone);
  }
  /** Is that what draws it as it stands: on the canvas, or, where the folding painter has it first, into that one's atlas and from there onto the canvas? */
  const isAtRest = ({ name, way }) => (told?.folds !== 'first' ? way === 'canvas' && !isShutter(name) : isFolding(name) ? way === 'canvas' : way === 'light' && !isCopy(name));
  /**
   * Does it wait for that? The picture with which the page opens does, for what it needs at rest and as it moves: until then the 2D canvas has the pane. One that a
   * press brings after it, be it before that one stood, waits for what draws it as it stands, and moves sharp until the rest is there (canBlur, prepareShutter).
   */
  const isDue = (one) => isNeeded(one) && (isAtRest(one) || (!hasStood && opensWith.has(one.name)));
  const isAwaited = (name) => unforeseen.has(name) || waysOf(name).some((way) => isDue({ name, way }));
  /** Those of these first draws that the picture waits for. What the folding painter needs for its atlas, where it comes after the strands, goes to the card after them, and the others wait for the page to rest. */
  function dueNow(draws) {
    return draws.filter((one) => {
      if (isDue(one)) return true;
      if (told?.folds === 'after' && (one.name === 'fold' + told.kind || (one.way === 'light' && told.names.has(one.name)))) turnsOf(contextOf()).add({ ...one, last: true });
      else laterDraws.push(one);
      return false;
    });
  }

  function put(name, program) {
    made.set(name, program);
    if (!program && !isCopy(name)) isRefused = true;       // (one that no picture can do without: the canvas's painter has them all)
    take(name, program);
  }
  /** Those programs are begun. They are there once the card is through with the first draws, too, that the picture waits for. quiet: no picture asks for them. */
  function begin(names, quiet = false) {
    const ended = () => { jobs.delete(job); for (const name of names) begun.delete(name); };
    for (const name of names) begun.add(name);
    const job = shaderCompile.compileBatchAsync(contextOf(), names.map((name) => TEXTS[name]), {
      label: 'Compiling pattern shaders',
      priority: 1,
      quiet,
      patient: true,                                       // (the canvas has the picture until they are there)
      allowItemError: true,
      isCancelled: () => !isOpen,
      firstDraws: (i, program) => dueNow(firstDrawsOf(names[i], program)),
      onItem: (i, program) => put(names[i], program),
      onDone() { ended(); bring(); },
      onError: ended,
      onCancel: ended,
    });
    jobs.add(job);
  }

  /** The picture at hand is ready, or what it lacks is begun. isDrawn: it is about to be drawn, and nobody has to be told. */
  function bring(isDrawn = false) {
    if (!isOpen || isRefused) { isReady = false; return; }
    const turns = turnsOf(contextOf()), was = isReady;
    // (what the card built on an earlier visit takes it next to nothing now, and is made in the picture. So is what the system has kept, and that is off the list with it: what the page thinks of the card's pace may
    // change with the next long picture, and the 2D canvas had the pane again for four of them, 0.3 s after the card had drawn a surface that was pressed)
    for (const one of hasStood ? laterDraws.filter((it) => isDue(it) && !turns.isMet(it.key)) : []) {
      laterDraws.splice(laterDraws.indexOf(one), 1);
      if (turns.isKnown(one.key)) { turns.noted(one.key); continue; }
      owed.add(one);
      turns.add({ ...one, last: false, draw: () => (one.way === 'canvas' && isShown() ? false : one.draw()) });     // (over a canvas that is shown the picture makes it itself)
    }
    const lacks = STRAND_PROGRAMS.filter((name) => !isThere(name) && !begun.has(name) && isAwaited(name));
    isReady = !lacks.length && ![...begun].some(isAwaited) && ![...owed].some(isDue);
    if (isReady && !was) { const isFirst = !hasStood; hasStood = true; if (isFirst || !isDrawn) onReady(); if (isFirst) linkNext(); }
    if (lacks.length) { if (isDrawn && hasStood) bringAfter(); else begin(lacks); } else if (owed.size && !jobs.size) wait();
  }
  /**
   * A picture begins none itself: they are given to the card in a turn of their own after it, for on one that links in its line whoever draws next waits for them. (Asked for once: each picture that comes meanwhile would put that
   * turn off. And only once a picture has stood here: what is chosen before that is begun at once, beside what is on its way.)
   */
  function bringAfter() {
    if (isToBring) return;
    isToBring = true;
    const task = shaderCompile.beginTask('Compiling pattern shaders', 1, { quiet: true });      // (whoever waits for the page to be idle waits for them too)
    soon(bringKey, () => { isToBring = false; bring(); task.finish(); return false; });
  }
  /**
   * The first picture stands, and a press may come within the second. On a card that links beside its line no picture waits for a link, so what the prints of the short list, the marks and the other charts are
   * drawn with is linked now, and the long list's, each by itself, and a press finds all but the first draws. (Not beside the Jets or a ball, where nothing of it is up: page-copies.js, goBeside. The others come at rest.)
   */
  function linkNext() {
    if (!told?.kind || !theLinks.isBeside()) return;
    for (const name of new Set([...likelyNext(told), ...PIECE])) if (!isThere(name) && !begun.has(name)) begin([name], true);
  }
  /** The card is at first draws that a picture waits for, and at no program. */
  function wait() {
    if (waiting) return;
    const turns = turnsOf(contextOf()), task = waiting = shaderCompile.beginTask('Compiling pattern shaders', 1, { quiet: true });
    soon('chain-gl.first', () => {
      if (waiting === task && turns.busy() && !turns.isThrough()) return true;      // (what is held under a hand no picture waits for)
      if (waiting === task) { waiting = null; owed.clear(); bring(); }
      task.finish();
      return false;
    });
  }

  /** The context is open, and what they draw from is there. */
  function open() {
    isOpen = true;
    if (!asyncCompile) {
      for (const name of STRAND_PROGRAMS) {
        let program = null;
        try { [program] = compileProgramBatch(contextOf(), [TEXTS[name]]); } catch (err) { if (!isCopy(name)) throw err; }
        put(name, program);
        if (program) for (const one of firstDrawsOf(name, program)) one.draw();
      }
      isReady = hasStood = true;
      return;
    }
    turnsOf(contextOf()).holdWhile((one) => !!one.last && (isUnderHand() || isComing()));     // (what the folding painter needs, and a ball: the strands are up, or it is they that are waited for)
    for (const name of STRAND_PROGRAMS) if (waysOf(name).some((way) => isNeeded({ name, way }))) opensWith.add(name);
    // (a ball, and a fluid without marks, are drawn with none of them: the painter is ready in the turn after this one)
    if (STRAND_PROGRAMS.some(isAwaited)) bring(); else soon('chain-gl.open', () => { bring(); return false; });
  }
  /** The context is lost, or goes. */
  function forget() {
    isOpen = isReady = hasStood = isRefused = false;
    for (const job of [...jobs]) job.cancel();
    waiting?.finish();
    waiting = asked = null;
    under = [];
    for (const list of [made, begun, jobs, owed, unforeseen, opensWith]) list.clear();
    laterDraws.length = 0;
    for (const name of STRAND_PROGRAMS) take(name, null);
  }

  /**
   * The pane tells of its picture for as long as any of them is still to be made: { kind, chart, alone, folds, on, and its parts, as programsOfScene
   * takes them (chain-gl-layers.js) }. kind: '' where nothing of it is drawn here. alone: another painter has the pattern, and these are the
   * marks over it. folds: the folding painter is to have it, 'after' the painter of the strands, or 'first', where that one never draws it.
   * on: the kind of surface, whoever draws it.
   */
  function foresee({ kind, chart = '', alone = false, folds = '', on = kind, isBall = on === 'S', ...parts }) {
    told = { kind, chart, alone, folds, on, isBall, names: kind ? programsOfScene({ kind, alone, ...parts }) : new Set() };
    for (const name of unforeseen) if (isThere(name)) unforeseen.delete(name);
    // (as long as none has stood here, what is due in this one and was not in the one before goes along with the programs that are on their way)
    if (isOpen && !hasStood) for (const one of dueNow(laterDraws.splice(0))) turnsOf(contextOf()).add({ ...one, last: false });
    bring(true);
  }
  /** One that is not there and that nobody had foreseen: the picture that comes to draw with it, and none before it, finds that out, and it is made. */
  function lack(name) {
    if (!isThere(name)) unforeseen.add(name);
    throw LACKS;
  }
  const standIns = Object.fromEntries(STRAND_PROGRAMS.map((name) => [name, { get prog() { return lack(name); }, get u() { return lack(name); } }]));

  /**
   * One step more of what the picture up has no need of: a program begun, or a first draw with one that is there; none under a hand or while the card is at one.
   * For a page that rests. True while there may be more. The programs that a hand is likely to ask for next come first, and what is drawn with them. Of the first draws those come first that another
   * chart or print has for a picture that moves, the shutters' and then the folding painter's: it is a hand's first move there that would wait, 130 to 290 ms. The rarer programs come last, each with its draws behind it: all
   * of them stood before the first draws, and a finger on Klein's chart, pressed three seconds into a visit, met that chart's shutter still to be drawn with, 43 and 49 pictures of it.
   * (None is made by itself onto a canvas that is shown, for the browser would show the empty canvas: the picture is painted again, over that draw. What a shutter draws there goes under the page's next picture, which is asked for;
   * and what the prints of the list draw there, where they are `wanted` for a page that rests, under the one that stands.)
   * `wanted`: these and no other, the first of them first ('program picture', by the names and the ways above). `links`: programs that are linked with theirs before that, and not drawn with.
   * isAside: beside a print that runs by itself, and may not hold it up: one program after another, on a card that links beside its line, and of the first draws those that it built on an earlier visit, by the page's own record.
   * isAsked: the picture that moves asks for them, a hand's too (askFor).
   * paintAgain(under): for a page that rests: paints the picture that stands on the canvas once more, at once, over what `under()` draws there; false where it cannot, and then nothing was drawn (disc.js).
   */
  function firstDraw(wanted = null, { links = [], isAside = false, isAsked = false, paintAgain = null } = {}) {
    if (!hasStood) return false;
    const turns = turnsOf(contextOf());
    // (nor while the picture that is up waits for its own. isThrough: what is held under a hand is behind these)
    if ((isUnderHand() && !isAsked) || jobs.size || isComing() || (turns.busy() && !(isAsked && turns.isThrough()))) return true;
    const named = wanted ? [...new Set([...wanted.map(nameOfKey), ...links])].filter((name) => name in TEXTS) : [...likelyNext(told || {}), ...PIECE];
    const lacksOf = (names) => names.filter((name) => !isThere(name) && (!isAside || mayGoAhead(name))), lacks = lacksOf(named);
    // (for a press that is near all of them at once, for that comes within the second; and for a page that rests where the card does that beside its line, or has them)
    if (lacks.length) { begin(wanted && !isAside && (!paintAgain || lacks.every(mayGoAhead)) ? lacks : lacks.slice(0, 1), true); return true; }
    const isFree = ({ way, key }) => (way !== 'canvas' || !isShown()) && (!isAside || turns.isMet(key)), pick = (isOne) => { const i = laterDraws.findIndex(isOne); return i < 0 ? null : laterDraws.splice(i, 1)[0]; };
    // (what the other plane's shutter draws on the canvas waits until such a surface is up: it asks for a picture, and a page at rest would have been drawn once more for it, twelve seconds after it had come to rest)
    const next = wanted?.find((key) => laterDraws.some((it) => keyOf(it) === key)), isFirst = (it) => (wanted ? keyOf(it) === next : isShutter(it.name) && !(it.way === 'canvas' && told && isShutterElsewhere(it.name, told.on)));
    let one = pick((it) => isFirst(it) && isFree(it));
    if (!one && !under.length && !isAside) {
      // (those that take next to nothing in one go: the picture is painted again once for them, and not once for each. Of the others one)
      let sum = 0, again = 0;
      const isQuick = (it) => !!paintAgain && wanted.includes(keyOf(it)) && turns.isKnown(it.key, under.length ? sum + it.weight : 0, under.length ? again + it.weight : 0);
      for (let it = pick(isQuick); it; it = pick(isQuick)) { under.push(it); if (turns.isMet(it.key)) again += it.weight; else sum += it.weight; }
      if (!under.length && laterDraws.some(isFirst) && isInCrowd()) return true;
      if (!under.length) under.push(...[pick(isFirst)].filter(Boolean));
      if (under.length) { if (!paintAgain?.(underPicture)) onReady(true); return true; }
    }
    if (!wanted) {
      one ||= pick((it) => isFolding(it.name) && isFree(it)) || pick(isFree);
      const [rare] = one ? [] : lacksOf(STRAND_PROGRAMS);
      if (rare) { begin([rare], true); return true; }
    }
    if (!one) return false;
    turns.add(one);
    if (!turns.busy()) contextOf().flush?.();     // (the card made it on an earlier visit, and nobody waits for it. Whether more wait behind it is asked in the next call)
    return true;
  }
  /**
   * What the picture that has come up needs as it moves, its own programs and the shutter of its chart, where the card has not drawn with them yet: made between this view's pictures, and not left for
   * a page that rests. A hand comes sooner, and a print that moves by itself never rests: 3333's Clocks, pressed into Klein's chart, stood
   * for 275 ms under the first move (the times of an M5; his ask of Wed 23 Dec 2026, "drops in frames, hitches").
   */
  function prepareShutter(kind, chart) {
    const wanted = moversOf({ ...told, kind, chart });
    if (hasStood && wanted.some(isToCome)) soon('chain-gl.shutter', () => firstDraw(wanted));
  }
  const isComing = () => isOpen && !isReady && !isRefused;
  const isToCome = (key) => (nameOfKey(key) in TEXTS && !isThere(nameOfKey(key))) || laterDraws.some((one) => keyOf(one) === key);
  const hasMore = () => hasStood && (laterDraws.length > 0 || made.size < STRAND_PROGRAMS.length);
  /**
   * Is it what the picture at hand is drawn with as it moves: its own programs, the shutter, and the copies that that one is given? `folded`: the painter that folds it, which comes after the strands, has it, and in the place of
   * its own programs its. (Not what the shutter draws on the canvas: that comes under a picture alone.)
   */
  const isMover = (one, folded) => one.way !== 'canvas' && (folded && told.folds === 'after' ? isCopy(one.name) || one.name === strandsShutter(told.kind, told.chart) || one.name === 'fold' + told.kind : isNeeded(one));
  /**
   * Has the card what it takes for the picture at hand to go through the shutter? Until it has, that moves sharp: built all at once, in the first picture that a hand moved, it
   * held the card for 0.3 to 1 s. (What the card built on an earlier visit takes next to nothing.) `asks`: a picture that moves asks, and what it lacks is made between those that follow.
   */
  function canBlur({ folded = false, asks = false } = {}) {
    if (!hasMore() || !told?.kind) return true;
    const turns = turnsOf(contextOf()), unmade = STRAND_PROGRAMS.filter((name) => !isThere(name)).flatMap((name) => waysOf(name).map((way) => ({ name, way })));
    const lacks = [...unmade, ...laterDraws].filter((one) => isMover(one, folded) && !turns.isMet(one.key));
    if (lacks.length && asks) askFor(lacks.map(keyOf));
    return !lacks.length;
  }
  /**
   * Made one at a time, and not left for a page that rests: under Play that never comes, and a print or a chart pressed there went on sharp for as long as it played, one picture beside the next (Mon 28 Dec 2026, on
   * a card that had not met them: 0 of 360 pictures in six seconds had gone through the shutter, where all had from the third of a second on).
   */
  function askFor(lacks) {
    const isNew = !asked;
    asked = lacks;
    if (isNew) soon('chain-gl.movers', () => { const goesOn = !!asked && firstDraw(asked, { isAsked: true }); if (!goesOn) asked = null; return goesOn; });
  }
  /** A picture begins, whole, on the canvas: the first draws that had to wait for one go under it. */
  function underPicture(isMoving) {
    if (!under.length || isMoving || isUnderHand() || turnsOf(contextOf()).busy()) return;
    // (by their names: unknown to the next visit, a press of each waited there again)
    const drawn = under.splice(0).filter((one) => one.draw(true) !== false);
    turnsOf(contextOf()).sent(drawn.map(({ key }) => key), drawn.reduce((n, { weight }) => n + weight, 0));
  }

  return {
    open, forget, foresee, firstDraw, prepareShutter, underPicture, kindOf,
    /** One of them, for a layer to draw with; or what stands for it until it is there. */
    of: (name) => made.get(name) || standIns[name],
    /** Once a picture has come to nothing for want of one: that is made. */
    lacked: () => bring(true),
    /** Can the picture at hand be drawn? */
    isReady: () => isReady,
    /** Has any been? From then on its targets and what is baked for it may be made. */
    hasStood: () => hasStood,
    /** Is something on its way that the picture at hand waits for? */
    isComing,
    told: () => told,
    keepForRest: (draws) => { laterDraws.push(...draws); },
    /** Is that first draw ('program picture') still to be made, and no picture asked for that it goes under? */
    isKept: (key) => laterDraws.some((one) => keyOf(one) === key),
    canBlur, hasMore,
    /** May those of these names be begun under a picture that moves, before one needs them? On a card that links in its line they would hold each picture: there only what it has made before (card-programs.js). */
    mayComeAhead: (names) => names.every((name) => isThere(name) || mayGoAhead(name)),
  };
}
