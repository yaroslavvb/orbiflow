// first-draw.js — a program's first draw, made ahead of the picture that needs it.
//
// A program that is linked cannot draw yet. The driver builds what it draws with at its first draw, once for each kind of
// picture it draws into and each way it is laid over one: 5 to 500 ms apiece on a card that never saw it, one after another,
// on the thread of the browser that puts the pictures of every page on the screen. And the next question the page asks of the
// card waits for all of them. In a visitor's first seconds that was one step of 0.2 to 2.6 s (his ask of Wed 23 Dec 2026:
// "drops in frames, hitches"). So a program that a running picture needs is drawn with here first, once in each way, into a
// picture of four pixels by four that is gone after it: a little at a time, and the next when the card is through.

import { nowMs } from './browser.js';
import { asMade, createGpuFenceTracker } from './gpu-monitor.js';
import { attachTex2D, createTex2D, layDepth, setTexParams } from './gl-utils.js';
import { metBefore, theLinks } from './card-programs.js';
import { theLine } from './card-line.js';

export { createMet, nameOfTexts } from './card-programs.js';

const SIDE = 4;

/** What a program's samplers read here: a black picture, a cube or a stack of them, each kind on a unit of its own. */
const BLANKS = [
  ['SAMPLER_CUBE', 'TEXTURE_CUBE_MAP', 1, (gl, target) => { for (let i = 0; i < 6; i++) gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, gl.RGBA8, SIDE, SIDE, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); setTexParams(gl, target, gl.NEAREST, gl.NEAREST, gl.CLAMP_TO_EDGE); }],
  ['SAMPLER_2D_ARRAY', 'TEXTURE_2D_ARRAY', 2, (gl, target) => { gl.texImage3D(target, 0, gl.RGBA8, SIDE, SIDE, 6, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); setTexParams(gl, target, gl.NEAREST, gl.NEAREST, gl.CLAMP_TO_EDGE); }],
];

/**
 * One draw with the program `made` ({ prog, u, types }: gl-utils.js, finalizeStagedProgram), for what the driver builds at it.
 * The way it draws: { into     the kind of picture, { internal, format, type }; a list of them where it draws into several at
 *                              once; null for the canvas, whose corner is emptied after it
 *                     blend    where it is laid over what is there: the names of its two factors (`max`: the greater is kept)
 *                     isDeep   whether the picture has a depth under it, which some cards build what they draw with for as well }
 * The program is one that nobody has drawn with: its uniforms are left as the card gives them, all nought. The viewport is
 * left as it is: each engine on a context keeps account of its own. And whoever asks may have a picture half painted, as where a
 * sphere's chart has been opened: its target is bound again after this.
 */
export function drawFirst(gl, vao, made, way) { asMade(gl, () => drawOnce(gl, vao, made, way)); }
function drawOnce(gl, vao, { prog, u = {}, types = {} }, { into, blend = null, max = false, isDeep = false }) {
  const textures = [], moved = [];
  // (the page's own side of the context knows what is bound: the card is not asked)
  const bound = (what) => gl.getParameter?.(what) ?? null, onto = bound(gl.FRAMEBUFFER_BINDING), corners = bound(gl.VERTEX_ARRAY_BINDING);
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
  gl.useProgram(prog);
  for (const [type, target, unit, fill] of BLANKS) {
    const names = Object.keys(types).filter((name) => types[name] === gl[type]);
    if (!names.length) continue;
    gl.activeTexture(gl.TEXTURE0 + unit);
    const tex = gl.createTexture();
    gl.bindTexture(gl[target], tex);
    fill(gl, gl[target]);
    textures.push(tex);
    moved.push([gl[target], unit, names]);
    for (const name of names) gl.uniform1i(u[name], unit);
  }
  gl.activeTexture(gl.TEXTURE0);
  let fbo = null, deep = null;
  if (into) {
    fbo = gl.createFramebuffer();
    const kinds = Array.isArray(into) ? into : [into];
    kinds.forEach((kind, i) => {
      const tex = createTex2D(gl, SIDE, SIDE, kind.internal, kind.format, kind.type, gl.NEAREST);
      if (i) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, tex, 0); else attachTex2D(gl, fbo, tex);
      textures.push(tex);
    });
    if (kinds.length > 1) gl.drawBuffers(kinds.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    if (isDeep) { deep = layDepth(gl, SIDE, SIDE); gl.enable(gl.DEPTH_TEST); }
  } else gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  textures.push(createTex2D(gl, SIDE, SIDE, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST));
  gl.bindVertexArray(vao);
  gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, 1, 1);
  if (blend) { gl.enable(gl.BLEND); gl.blendFunc(gl[blend[0]], gl[blend[1]]); if (max) gl.blendEquation(gl.MAX); } else gl.disable(gl.BLEND);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  if (!into) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
  if (max) gl.blendEquation(gl.FUNC_ADD);
  gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.DEPTH_TEST);
  gl.bindVertexArray(corners);
  gl.bindFramebuffer(gl.FRAMEBUFFER, onto);
  for (const [target, unit, names] of moved) {
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, null);
    for (const name of names) gl.uniform1i(u[name], 0);
  }
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null);
  if (fbo) gl.deleteFramebuffer(fbo);
  if (deep) gl.deleteRenderbuffer(deep);
  for (const tex of textures) gl.deleteTexture(tex);
}

/**
 * How long the card is given at a time, ms, while a page waits for its picture. Under one that moves it is given one first draw at a
 * time, however quick the last was: a card that kept what it built yesterday may have to build today's.
 */
const TURN_MS = 40;
/** That the card is through is seen at the page's next look, up to a picture's time after: that much of a turn is the way there and back. */
const TRIP_MS = 16;
const contexts = new WeakMap();

/**
 * Has the system kept what is built at these draws, from a visit that the page has no record of: on the page's other address, in a private window, in a browser whose storage was emptied (createMet knows its own alone)? It shows by the
 * time. On an M4 a thousand signs of a program that is new to the card take 3 to 6 ms, and of one that the system had under 0.7 (Tue 29 Dec 2026). So much source tells; and only where it was looked at as the card was at it, for that it is through is seen at a look.
 * Who comes back to the same address has all that a visit opens with in the page's record, nobody looks how long that takes, and by the time alone nothing was ever told there. So the record tells too, that a visit like the last one opens here (isBack), as long as
 * nothing has taken long after all. It is no word on what is not in it: after a release that is new to the card.
 * And the system may have kept a part: what the Jets are opened with, and nothing of the prints that nobody pressed there. So what was given to it last tells, and no more than that; and under a picture that moves nothing is drawn with by the time's word
 * alone (2345's Jets lost 57 pictures so in their first three seconds, on the tests' card, and stood for 0.2 s: Wed 30 Dec 2026).
 */
const TELLING = 12000, KEPT_MS = 1.8, LOOK_MS = 40, LONG = 30000;
/** By the time's word alone so much source goes to it in one, and no more: as much as the longest of the painter's programs has by itself. Where the word is wrong the page stands no longer than for that one. */
const IN_ONE = 24000;
/** Beside a picture that moves the card has so long for what an earlier visit made, ms: a quarter of the picture's time. */
const BESIDE_MS = 4;
/** And under one that stands, painted again over them, a picture's. */
const REST_MS = 16;
export function createPace() {
  let signs = 0, ms = 0, met = 0, againSigns = 0, againMs = 0;
  const isQuick = () => 1000 * ms < KEPT_MS * Math.max(signs, TELLING), isSlowAgain = () => 1000 * againMs >= KEPT_MS * againSigns && againSigns > 0;
  return {
    /**
     * What the page's record has takes next to nothing on a Mac. A phone's driver keeps the program, and builds some of it anew when it is first drawn with: his Pixel 10 has half a ms for a thousand signs, as its first pictures say (0.08 to 0.12 s for the forty of a visit, for which the page
     * stood until Wed 30 Dec 2026, given to it in one and behind no fence). So the time is looked at here as well. `took`: how long at least. (A phone's browser hears of a fence two or three pictures after its card was through: a short batch that took long tells nothing.)
     */
    noteAgain(weight, took) {
      if (1000 * took >= KEPT_MS * weight && weight < LONG) return;
      const left = Math.min(1, TELLING / Math.max(1, againSigns));
      againSigns = left * againSigns + weight; againMs = left * againMs + Math.max(0, took);
    },
    /** So much source of such takes the card so long, ms; none, until it is known. */
    roomAgain: (forMs) => (againSigns ? (forMs * againSigns) / Math.max(1e-9, againMs) : 0),
    /** Does it take as long as on the first visit, on this card? null: nobody knows yet. */
    isSlowAgain: () => (againSigns ? isSlowAgain() : null),
    /** So much source had the card for so long, ms; and for how long at least, as it was looked at before that. Where the one says quick and the other slow it tells nothing: a short program that was seen at the second look had passed for a slow one. */
    note(weight, took, least = took) {
      if (1000 * took >= KEPT_MS * weight && 1000 * least < KEPT_MS * weight) return;
      const left = Math.min(1, TELLING / Math.max(1, signs));
      signs = left * signs + weight; ms = left * ms + Math.max(0, took);
    },
    /** So much was given to it that it made on an earlier visit, by the page's record. */
    noteMet(weight) { met += weight; },
    /** Is it known by now? */
    isTold: () => signs + met >= TELLING,
    /** By the time: also of what no visit has met. */
    isKept: () => signs >= TELLING && isQuick(),
    /** By the time or by the record. */
    isBack: () => signs + met >= TELLING && isQuick() && !isSlowAgain(),
  };
}
/** The card's, whichever context of the page they are for. */
export const thePace = createPace();

/**
 * The card has one thread for all the contexts of the page, and in Chrome that thread puts the pictures on the screen as well. So there
 * is one line for them all: here is, of each context whose first draws are at the card now, a look at whether it is through with them.
 */
const theCard = new Set();

/** Is the card at a first draw now, whichever context of the page it is for? `awaited`: at one that some picture waits for, and not at what an earlier visit made. */
export function isAtFirstDraw(card = theCard, awaited = false) {
  for (const through of card) if (through()) card.delete(through);
  return awaited ? [...card].some((through) => !through.isUnawaited?.()) : card.size > 0;
}
/**
 * Is it at one, or at a program that it links in its line (card-programs.js)? What is asked of it meanwhile, whether a program has linked or
 * where its uniforms are, it answers when it is through, and the page stands until then: who has such a question comes again.
 */
export const cardIsBusy = (card = theCard) => isAtFirstDraw(card) || theLinks.isInLine();
/**
 * May a program be drawn with now that nobody has drawn with yet in that way? Whoever makes such a draw himself asks here first, and comes again where he may not (test/first-draw-word.test.js); who hands it over (turnsOf, add) is asked for by the turns. Not while the card is at another's; and not in a crowd of links that go beside the
 * card's line: it would wait there for all of them, and every picture with it, the page's own script with nothing to do (0.15 to 0.37 s for the first program of the meter's on an M4 and 0.76 s in an iPhone's episode, Wed 30 Dec 2026). `isMet`: the card made it on an earlier visit, and it takes next to nothing, crowd or not.
 * Nobody waits for ever: a card that says nothing of a link is not waited for (GIVEN_UP_MS), nor a context that was lost. A picture that cannot be drawn without the program asks nobody.
 */
export const mayDrawFirst = (isMet = false) => !cardIsBusy() && (isMet || !isInCrowd());
/** The half of it that who has asked the turns already (busy) has still to ask. */
export const isInCrowd = () => theLinks.isCrowded();
theLine.holdWhile(() => cardIsBusy());
theLine.everyTime(() => theLinks.learn());

/** The first draws that wait on a context, whoever asked for them, and whether its card is at one. */
export function turnsOf(gl) {
  if (!contexts.has(gl)) contexts.set(gl, createTurns(gl));
  return contexts.get(gl);
}

/** The context is lost, or let go: what waited for its first draw there is no more. */
export function forgetTurns(gl) { contexts.delete(gl); }

export function createTurns(gl, { now = nowMs, card = theCard, met = metBefore, pace = thePace, links = theLinks, line = theLine } = {}) {
  const fence = createGpuFenceTracker(gl, { maxInFlight: 2, staleMs: 8000, now }), waiting = [];
  const atCard = [];                           // (the keys of those that it was given)
  let isUnawaited = false, sentTo = 0;         // (what it was given last nobody waits for; and how far the page's line went behind that)
  let given = 0, givenAgain = 0, givenAt = 0, lookedAt = 0;    // (how much source it was given for the pace, new to it and not, and when; and when it was looked at last)
  const through = () => {
    const { inFlight } = fence.poll(), before = lookedAt;
    lookedAt = now();
    if (gl.isContextLost?.()) { atCard.length = given = givenAgain = 0; return true; }   // (it has nothing at the card any more, and nobody knows what of it was built)
    if (inFlight) return false;
    if (lookedAt - before < LOOK_MS) {
      if (given && !givenAgain) pace.note(given, lookedAt - givenAt - TRIP_MS, before - givenAt - TRIP_MS);
      if (givenAgain && !given) pace.noteAgain(givenAgain, before - givenAt);
    }
    given = givenAgain = 0;
    if (atCard.length) met.add(atCard.splice(0));
    theLine.cameTo(sentTo);
    return true;
  };
  through.isUnawaited = () => isUnawaited;
  const send = (weight = 0, again = 0) => {
    given = weight; givenAgain = again; givenAt = lookedAt = now(); isUnawaited = false;
    if (!fence.push()) { given = givenAgain = 0; gl.flush?.(); return false; }   // (sent all the same: a canvas that is not shown yet keeps what it was told until its first picture. How long it takes nobody sees)
    sentTo = theLine.end();
    card.add(through);
    return true;
  };
  // (what this turn was given, and when, and whether under a picture that moves; and how much source fits in TURN_MS by the time the
  // last took: a card, or a system, that kept what it built before takes next to nothing)
  let sent = 0, sentAt = 0, alone = false, room = 0, held = () => false;
  return {
    /**
     * A first draw, for its turn: { draw(), weight, running, last, key }. weight: how long the program's source is, by which its time goes
     * closely. running: a picture moves meanwhile. last: no picture waits for it yet, and it lets those go first that one waits for.
     * key: the program's texts and the kind of picture (nameOfTexts), by which the next visit knows it (createMet). (Where draw() made
     * none after all it answers false.)
     */
    add(one) {
      const i = one.last ? -1 : waiting.findIndex((w) => w.last);
      waiting.splice(i < 0 ? waiting.length : i, 0, one);
    },
    /** They wait, though the card is free, for as long as `fn` says so of the next: where nobody sees the picture that needs it, and another moves. */
    holdWhile(fn) { held = fn; },
    isHeld: () => waiting.length > 0 && through() && held(waiting[0]),
    /** What was drawn on this context just now, by somebody who keeps his own order (programs-ahead.js), may be first draws too. `key`: as in add, of all that he made, or a list of such. `weight`: so much source, where it is known. */
    sent(key = '', weight = 0) { atCard.push(...[key].flat().filter(Boolean)); send(weight); },
    /** The same where it takes the card next to nothing: nobody waits for it, and the next visit knows of it all the same. (On a card that builds it anew at each visit it is waited for as any other.) */
    noted(key = '', weight = 0) { pace.noteMet(weight); if (key && !met.has(key)) met.add([key]); if (pace.isSlowAgain()) send(0, weight); },
    /** Whether the card made what goes by this key on an earlier visit. */
    isMet: (key) => met.has(key),
    /** … or takes next to nothing for it all the same (createPace). `sum`: of so much source together; `again`: and of so much that it has met, which is no more than takes it a picture's time. */
    isKnown: (key, sum = 0, again = 0) => (met.has(key) ? !again || again <= pace.roomAgain(REST_MS) : sum <= IN_ONE && pace.isKept()),
    /** Whether the card is through with all that a picture waits for: not for what an earlier visit made. (Nothing more is given to it here.) */
    isThrough: () => (through() || isUnawaited) && !waiting.some((w) => !w.last),
    /**
     * Whether the card is still at them. Where it is through with those it had, and with every other context's, it is given the next:
     * one, and before the picture as many more as the turn has room for. While this is true nobody asks the card anything else, for the
     * answer waits.
     */
    busy() {
      if (!through()) return true;
      card.delete(through);
      // (under a running picture the end of a turn is seen with the next frame, and tells nothing of how long it was)
      if (sent && !alone) room = sent * Math.min(8, TURN_MS / Math.max(1, now() - sentAt - TRIP_MS));
      sent = 0; sentAt = now(); alone = false;
      const others = waiting.length > 0 && cardIsBusy(card);
      let again = 0, isBeside = false;             // (so much of it was made on an earlier visit, and whether under a picture that moves)
      while (waiting.length && !others && !alone && !held(waiting[0])) {
        const { draw, weight, running = false, key = '' } = waiting[0], isMet = met.has(key), isBesideOne = running || line.isPlaying();
        // (nor in a crowd of links: isInCrowd. Before the first picture of the page nobody sees what stands, and then one that no picture runs beside goes on in a larger one: whoever waits for it is better off with every hand at work)
        if (!isMet && line.hasBegun() && links.isCrowded(!isBesideOne)) break;
        // (nor in the first pictures of a press, the dearest there are, what they are drawn without: card-line.js, hush)
        if (running && line.isHushed?.()) break;
        // (all of the ones that it has met while a first picture is waited for; beside pictures that move, whoever's, what takes BESIDE_MS, and one at a time until it is known how long that is)
        if (isMet ? isBesideOne && again && again + weight > pace.roomAgain(BESIDE_MS) : sent && (running || sent + weight > room)) break;
        waiting.shift();
        let isMade = false;
        try { isMade = draw() !== false; } catch { /* then the picture that needs it makes its first draw */ }
        if (isMet) { pace.noteMet(weight); again += weight; isBeside = isBesideOne; continue; }
        alone = running;
        sent += weight;
        if (key && isMade) atCard.push(key);
      }
      // (what an earlier visit made nobody waits for, and the picture that needs it is given to the card right behind it; but it has its fence, by which others know that the card is at it: cardIsBusy. None where it takes next to nothing beside a picture that moves, for the look at one comes
      // a picture later, or three. And on a card that builds it anew it is waited for as any other)
      if (again && !sent && !(isBeside && pace.isSlowAgain() === false)) { send(0, again); isUnawaited = !isBeside; }
      if (isBeside && pace.isSlowAgain() !== false) return true;
      return (!!sent && send(alone ? 0 : sent, again)) || waiting.length > 0;
    },
  };
}
