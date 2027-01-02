// timed.mjs — the twin's graphics card with time in it, and a visit on it, picture by picture: what the page has the card make, when, and
// what stands meanwhile. (page-twin.mjs holds two builds against each other on a card that takes no time: nothing is ever late there.)
//
// The card has one line for all the contexts of the page, and each thing waits there for those before it: a draw by the size of its
// viewport, and one with a program that it has not drawn with in that way before by the length of the program's texts besides. It links in
// that line, as a phone's does (`links: 'line'`), or beside it, as a Mac's ('beside'): there it has four hands, and they are the ones as well by which a first draw is made, behind all the links that they were given before, while the line waits
// (Metal's compiler does it so: tools/first-draws.mjs, on this Mac's own card). What the page asks of it is answered when
// it has come to the question, and the page stands until then; whether a program is through, and whether a fence is, it says at once.
// The browser asks for a picture when the card is through with the one before the last.
//
// What it cannot say: how long a program takes on a card of his. The time goes by the length of the texts alone, and a card may take ten times
// as long for one program as for another as long as it is. Compare two builds on it, and not a build with a device.
import { world } from './world.mjs';
import { SCRIPT, log } from './log.mjs';
import { openPage } from './window.mjs';
import { WebGL2RenderingContext } from './card.mjs';
import { CanvasRenderingContext2D } from './canvas2d.mjs';
import { placeOf, withoutName } from './play.mjs';
import { ACTS, emptyHand } from './hand.mjs';
import { RANK, putTask, runFrames, runIdle, runTasks, runTimers, settle } from './clock.mjs';
import { tellBoxes, tellTimes } from './observers.mjs';
import { watchers } from './nodes.mjs';
import { EXTENSION_CONSTANTS, GL_CONSTANTS as GL } from '../gl-constants.mjs';

const BEAT = 1000 / 60, OPENED = 1000, WAITED = 1;       // (a wait shorter than that, ms, is none)
const COMPLETION = Object.assign({}, ...Object.values(EXTENSION_CONSTANTS)).COMPLETION_STATUS_KHR, COLOURS = /^(?:(?:S?RGB|R|RG)A?\d+(?:_ALPHA8|F)?|RGBA?)$/;
const colourNames = new Map(Object.entries(GL).filter(([name]) => COLOURS.test(name)).map(([name, value]) => [value, name]));

// the card of the visit that is played (openOnCard); null: the twin's own, which takes no time
let card = null;
/** The page's functions on the stack, the innermost first, without the wrappers round a context. */
const whoNow = () => String(new Error().stack).split('\n').filter((l) => l.includes(SCRIPT)).map((l) => (/at (?:async )?(?:(.+?) \()?/.exec(l) || [])[1] || '·').filter((x) => !/^(?:g\.<computed>|Array\.|gl\.|state\.|originals|Object\.<anonymous>|WebGL2|Object\.draw$)/.test(x));
const textsOf = (program) => program.shaders_.map((s) => s.source_);
const sizeOf = (program) => textsOf(program).reduce((n, text) => n + text.replace(/\/\/[^\n]*/g, '').length, 0);
const canvasOf = (context) => String(context.canvas.className ?? '').split(' ')[0] || context.canvas.id || 'a canvas of its own';
/** So much more for the card, behind all it has. */
const give = (ms) => { card.given++; return (card.until = Math.max(card.until, world.now) + ms); };
/** So much for the hand that is free first, once the line has come to it: when it is through. */
function giveHand(ms) {
  const i = card.beside.indexOf(Math.min(...card.beside));
  return (card.beside[i] = Math.max(card.beside[i], card.until, world.now) + ms);
}
/** The page asks on that context, and stands until the card has come to it. */
function stand(context, asked, until = card.until) {
  const ms = until - world.now;
  card.asked?.push({ at: world.now, ms: Math.max(0, ms), asked, picture: card.picture, behind: card.given, isInPress: card.isInPress, on: canvasOf(context), by: whoNow() });
  if (!(ms > 0)) return;
  if (ms > WAITED) card.waits.push({ at: world.now, ms, asked, picture: card.picture, by: whoNow() });
  world.now = until;
}
/** One that the card has met takes no time (`known`: the texts, and the ways to draw with them). */
function costOf(ms, key) { const isNew = !card.known.has(key); card.known.add(key); return isNew ? ms : 0; }

const P = WebGL2RenderingContext.prototype;
/** What a context is told or asked goes to `then(its own way, the arguments)` while a timed card is in. */
function over(name, then) { const own = P[name]; P[name] = function (...args) { return card ? then.call(this, (...a) => own.apply(this, a), args) : own.apply(this, args); }; }
const states = new WeakMap();
const stateOf = (context) => { if (!states.has(context)) states.set(context, { tex: null, buffer: null, isLaid: false, how: '', hows: ['', GL.FUNC_ADD], seen: new Set(), kinds: new WeakMap(), hangs: new WeakMap() }); return states.get(context); };
const hear = (name, note) => over(name, function (own, args) { const answer = own(...args); note(stateOf(this), args, this); return answer; });

over('linkProgram', function (own, [program]) {
  own(program);
  const size = sizeOf(program), ms = costOf(Math.max(1, (card.linkMs * size) / 1000), `link ${textsOf(program).join('\n')}`);
  program.throughAt_ = card.links === 'line' ? give(ms) : ms > 0 ? giveHand(ms) : Math.max(card.until, world.now);
  program.isKnown_ = false;
  card.told.push({ what: 'link', at: world.now, ms, size, picture: card.picture, on: canvasOf(this), texts: textsOf(program), by: whoNow() });
});
over('getProgramParameter', function (own, [program, what]) {
  if (what === COMPLETION) return world.now >= program.throughAt_;
  // (the browser has all of the rest from the first answer)
  if (!program.isKnown_) { program.isKnown_ = true; stand(this, 'has it linked', Math.max(card.until, program.throughAt_)); }
  return own(program, what);
});
over('fenceSync', (own, args) => Object.assign(own(...args), { throughAt_: card.until }));
over('clientWaitSync', (own, [sync]) => (world.now >= (sync?.throughAt_ ?? 0) + card.fenceMs ? GL.CONDITION_SATISFIED : GL.TIMEOUT_EXPIRED));
for (const name of ['getUniformBlockIndex', 'getError', 'checkFramebufferStatus']) over(name, function (own, args) { stand(this, name); return own(...args); });
// (what is read into a buffer of the card is there once the card has come to it, whatever it has been given since: who asks for it after its fence waits for nothing)
const packOf = new WeakMap(), PACK = 0x88EB;
over('bindBuffer', function (own, args) { if (args[0] === PACK) packOf.set(this, args[1]); return own(...args); });
over('readPixels', function (own, args) { if (args[6] && typeof args[6] === 'object') stand(this, 'readPixels'); else if (packOf.get(this)) packOf.get(this).readAt_ = card.until; return own(...args); });
over('getBufferSubData', function (own, args) { if (args[0] !== PACK || !packOf.get(this) || world.now < (packOf.get(this).readAt_ ?? Infinity)) stand(this, 'getBufferSubData'); return own(...args); });
// (one that is given the size it has is asked nothing: Chrome and WebKit leave its buffers alone then)
const sizes = new WeakMap();
over('sized_', function () { const { width, height } = this.canvas, size = `${width}x${height}`; if (sizes.get(this) !== size) stand(this, 'the size of the canvas'); sizes.set(this, size); });

hear('bindTexture', (s, [, texture]) => { s.tex = texture; });
hear('bindRenderbuffer', (s, [, buffer]) => { s.buffer = buffer; });
for (const name of ['texImage2D', 'texImage3D', 'texStorage2D', 'texStorage3D']) hear(name, (s, [, , kind]) => { if (s.tex) s.kinds.set(s.tex, kind); });
hear('renderbufferStorage', (s, [, kind]) => { if (s.buffer) s.kinds.set(s.buffer, kind); });
hear('renderbufferStorageMultisample', (s, [, , kind]) => { if (s.buffer) s.kinds.set(s.buffer, kind); });
const hang = (s, context, where, thing) => { const target = context.target_; if (target) s.hangs.set(target, (s.hangs.get(target) ?? new Map()).set(where, thing)); };
hear('framebufferTexture2D', (s, [, where, , thing], context) => hang(s, context, where, thing));
hear('framebufferTextureLayer', (s, [, where, thing], context) => hang(s, context, where, thing));
hear('framebufferRenderbuffer', (s, [, where, , thing], context) => hang(s, context, where, thing));
hear('enable', (s, [what]) => { if (what === GL.BLEND) s.isLaid = true; });
hear('disable', (s, [what]) => { if (what === GL.BLEND) s.isLaid = false; });
// (in whichever order the two are told: until Mon 28 Dec 2026 the last counted alone, and the sparks were taken for a first draw in the first picture, 65 ms)
for (const [name, part] of [['blendFunc', 0], ['blendFuncSeparate', 0], ['blendEquation', 1]]) hear(name, (s, args) => { s.hows[part] = args.join(); s.how = s.hows.join(' '); });
for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) {
  over(name, function (own, args) {
    own(...args);
    const program = this.program_, target = this.target_, s = stateOf(this), [, , w = 0, h = 0] = this.viewport_;
    if (!program) return;
    const into = target ? [...(s.hangs.get(target) ?? new Map()).values()].map((thing) => colourNames.get(s.kinds.get(thing)) ?? '?').join('+') : 'the canvas';
    const way = `${into}${s.isLaid ? ` ${s.how}` : ''}`, key = `${program.hash_()} ${way}`, by = s.seen.has(key) && (target || card.first) ? null : whoNow(), isAhead = !!by?.some((x) => /drawFirst|firstWith|rehears|\.first\b/.test(x));
    let ms = card.passMs + card.pxMs * w * h;
    if (!s.seen.has(key)) {
      s.seen.add(key);
      const first = costOf((card.drawMs * sizeOf(program)) / 1000, `draw ${textsOf(program).join('\n')} ${way}`), from = Math.max(card.until, world.now);
      // (waited: so long for a hand that was at the links given before)
      const waited = first > 0 && card.links !== 'line' ? giveHand(first) - first - from : 0;
      card.told.push({ what: 'draw', at: world.now, ms: first, waited, size: sizeOf(program), picture: card.picture, on: canvasOf(this), texts: textsOf(program), into, isAhead, by });
      ms += first + waited;
    }
    give(ms);
    // (as large as a picture, on the canvas of the print that is up)
    if (!target && !isAhead && !card.first && w * h > 40000 && /^(?:fluid|fields|chain|waves)/.test(canvasOf(this))) card.first = canvasOf(this);
  });
}

// (what is handed over, and a picture laid into another, take it as long as a small draw)
for (const name of ['texSubImage2D', 'texSubImage3D', 'blitFramebuffer']) hear(name, () => { give(card.passMs); });

// (the widest line that the pane's own 2D canvas is given in a picture: by it a test tells one picture of a print's bands from another)
const stroke = CanvasRenderingContext2D.prototype.stroke;
CanvasRenderingContext2D.prototype.stroke = function (...args) { if (card && this.canvas.id === 'c2') card.widest = Math.max(card.widest, this.lineWidth * Math.hypot(this.matrix_[0], this.matrix_[1])); return stroke.apply(this, args); };

const beatAfter = (t) => OPENED + Math.ceil((t - OPENED) / BEAT - 1e-6) * BEAT;

/**
 * One visit: the page `html` opened on a device at an address, on such a card, and played for so many `seconds` after its first picture. `acts`: { after, act, … }, what a hand
 * does so many ms after that picture (hand.mjs, ACTS). `saysLinked`: does the browser say when a program is linked (null: Chrome does, and the twin's others do not)? `before`: what a visit before it gave back as `left`: what the browser kept for the page, and what the card met.
 *   -> { firstAt      ms from the opening to the first picture; NaN: none came
 *        seenAt       … and until the card was through with it
 *        told         each program that was linked, and each first draw with one: { what, at (ms after the first picture), ms, waited (a first draw's, for a hand), size, picture, on, texts, into, isAhead, by }
 *        waits        each time that the page stood for an answer: { at, ms, asked, picture, by }
 *        asked        with `hearsAll` each question, whether the page stood for it or not: { …, on, behind (so many things had the card been given since that picture was begun), isInPress (it was asked in what the hand did there, and not in the picture) }
 *        acted        what the hand did: { act, at, picture (the one that comes next) }
 *        stands       each time that a picture came later than the next beat after the one before it: { at, ms, picture }
 *        painted      who has the pane at each picture: { at, by (plan-pane.js, the path of its row), isOnCard, widest (the widest line that its 2D canvas was given for it, device px; 0: none) }
 *        address      where the page has come to
 *        episodes     what it wrote of the visit for the telemetry, where it hears when its pictures were seen (`seenAfter`): { reason, frames, skips, slowNotes }
 *        errors, left }
 */
export async function openOnCard(html, { device = 'pixel-10', address = '', theme = 'dark', links = 'line', linkMs = 6, drawMs = 6, seconds = 3, acts = [], before = null, most = 1200, each = null, beside = null, seenAfter = 0, person = false, hearsAll = false, saysLinked = null, passMs = 0.02, pxMs = 5e-7, fenceMs = 0 } = {}) {
  card = { links, linkMs, drawMs, passMs, pxMs, fenceMs, until: 0, beside: Array(4).fill(0), known: before?.known ?? new Set(), told: [], waits: [], asked: hearsAll ? [] : null, acted: [], picture: -1, given: 0, isInPress: false, first: '', widest: 0 };
  const place = placeOf({ device, address, theme, person }), shown = [], marks = [], painted = [], errors = new Set(), due = [...acts].sort((a, b) => a.after - b.after), { stackTraceLimit } = Error;
  Error.stackTraceLimit = 40;
  Object.assign(log, { lines: [], looked: [], where: null });
  try {
    if (saysLinked !== null) place.card.compilesBeside = saysLinked;
    const { kept } = await openPage(withoutName(html), { ...place, beside, screen: { ...place.screen, beats: 1 } }, before?.kept ?? {});
    emptyHand();
    // (the marks by which the page asks when a picture was seen: vsync.js, createPresentationProbe)
    if (seenAfter) watchers.add(({ type, attributeName, target }) => { if (type === 'attributes' && attributeName === 'elementtiming') marks.push({ identifier: target.getAttribute(attributeName), until: 0 }); });
    let firstAt = NaN;
    for (let n = 0; n < most && !(world.now - firstAt > 1000 * seconds); n++) {
      const free = shown.length > 1 ? shown.at(-2).until : 0, at = beatAfter(Math.max(world.now + 0.01, free));
      await runTimers(at);
      world.now = beatAfter(Math.max(world.now, at));
      const asked = world.now;
      if (firstAt <= asked) card.picture++;
      // (a picture goes on its way with the frame after the one that it was drawn in, and is seen some time after the card is through with it)
      for (const { identifier, until } of marks.splice(0)) { const at = beatAfter(Math.max(asked, until)) + seenAfter; putTask(() => tellTimes('element', [{ identifier, presentationTime: at }]), RANK.task, at + 4); }
      while (due.length && asked - firstAt >= due[0].after) { const { act, ...step } = due.shift(); card.given = 0; card.isInPress = true; card.acted.push({ act, at: world.now, picture: card.picture }); ACTS[act]({ act, ...step }); await settle(); card.isInPress = false; await runTasks(); }
      card.given = 0;
      await runFrames(); await tellBoxes(); await runTasks(); await runIdle(); await runTasks();
      for (const l of log.lines) if (/^(?:ERROR|REJECTED|console\.(?:error|warn)|  none: )/.test(l)) errors.add(l.trim());   // (none: nothing to press there)
      log.lines.length = log.looked.length = 0;
      shown.push({ asked, until: Math.max(card.until, asked) });
      for (const mark of marks) mark.until ||= card.until;
      const pane = world.window.orbiflow?.disc;
      if (pane) painted.push({ at: asked, by: pane.renderPath(), isOnCard: pane.chainGL(), widest: card.widest });
      card.widest = 0;
      each?.(world.window.orbiflow, { asked, until: shown.at(-1).until, picture: card.picture });
      // (the Clocks are laid on a 2D canvas on a flat surface and on a ball, and on the hyperbolic plane until their painter is there: that is their first picture)
      if (!Number.isFinite(firstAt) && (card.first || world.window.orbiflow?.clocks().drawn > 0)) { firstAt = asked; card.picture = 0; }
    }
    const after = (list) => list.map((x) => ({ ...x, at: x.at - (Number.isFinite(firstAt) ? firstAt : OPENED) })), stands = [];
    const from = shown.findIndex((s) => s.asked >= firstAt);
    for (let i = Math.max(1, from + 1); from >= 0 && i < shown.length; i++) {
      // (nothing stands before the first is there)
      const ms = Math.max(shown[i].until - shown[i - 1].until, shown[i].asked - Math.max(shown[i - 1].asked, shown[from].until));
      if (ms > 1.6 * BEAT) stands.push({ at: shown[i - 1].asked - firstAt, ms, picture: i - from });
    }
    const address = String(world.window.orbiflow?.state().address ?? ''), log_ = seenAfter ? world.window.orbiflow?.skipLog : null;
    log_?.flush?.('visit');
    const episodes = (log_?.list?.() ?? []).map(({ reason, frames, skips, slowNotes }) => ({ reason, frames, skips, slowNotes }));
    return { episodes, firstAt: firstAt - OPENED, seenAt: (shown[from]?.until ?? NaN) - OPENED, told: after(card.told), waits: after(card.waits), asked: after(card.asked ?? []), acted: after(card.acted), stands, painted: after(painted), address, errors: [...errors], left: { kept: kept(), known: card.known } };
  } finally { card = null; Error.stackTraceLimit = stackTraceLimit; }
}
/** What a card has kept that knows the programs that it linked, and builds at each visit anew what it draws with: a phone's (`left` of a visit). */
export const linksOf = ({ known, ...left }) => ({ ...left, known: new Set([...known].filter((key) => key.startsWith('link '))) });
/** How many pictures of 60 a second a stand cost. */
export const lostIn = (stands) => stands.reduce((n, { ms }) => n + Math.round(ms / BEAT) - 1, 0);
