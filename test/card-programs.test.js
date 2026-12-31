// card-programs.test.js: the programs that the card is linking now, whether all else waits for them, and what it made on earlier visits
// (src/card-programs.js). The stand-in card links in its line, one after another, as his Pixel 10 does, or side by side beside it, as a Mac's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Session } from 'node:inspector';
import { createLinks, createMet, nameOfTexts, theLinks } from '../src/card-programs.js';
import { createShaderCompileManager } from '../src/shader-compile.js';
import { cardIsBusy } from '../src/first-draw.js';
import { createMockGl } from './_gl-mock.js';

const COMPLETION = 0x91B1, LONG = 'x'.repeat(5000);
/** What a browser keeps for a page, from one visit to the next. */
const drawer = (kept = {}) => ({ kept, getItem: (key) => kept[key] ?? null, setItem(key, value) { kept[key] = value; } });

/** A card with a clock of its own. ms: how long it takes for a program; inLine: whether one waits for the one before. `polls`: how often it was asked whether one is through. */
function createCard({ inLine = true, says = true } = {}) {
  const card = { at: 0, until: 0, polls: 0, lost: false };
  const gl = {
    isContextLost: () => card.lost,
    getExtension: (name) => (says && name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: COMPLETION } : null),
    getProgramParameter(prog, what) { assert.equal(what, COMPLETION); card.polls++; return card.lost || card.at >= prog.at; },   // (of a lost context every one is through: the extension's own rule)
  };
  const link = (links, ms, vs = 'v', fs = 'f' + ms) => {
    card.until = Math.max(inLine ? card.until : 0, card.at) + ms;
    const prog = { at: card.until };
    links.begin(gl, prog, vs, fs);
    return { prog };
  };
  return { gl, card, link, now: () => card.at };
}
const visit = (box, it) => createLinks({ now: it.now, met: createMet({ storage: () => box, browser: 'one' }) });

test('in the line of a card nothing about a program is asked before the last of them all is through', () => {
  const it = createCard(), links = visit(drawer(), it), all = [100, 20, 50].map((ms) => it.link(links, ms)), told = () => all.map((st) => links.isLinked(it.gl, st));
  assert.deepEqual([links.isInLine(), told()], [true, [false, false, false]]);
  it.card.at = 100;
  assert.deepEqual([told(), links.isInLine()], [[false, false, false], true], 'the first is through, and a question about it would wait for the two behind it');
  it.card.at = 130;
  assert.deepEqual(told(), [false, false, false]);
  it.card.at = 170;
  assert.deepEqual([told(), links.isInLine(), links.isBeside()], [[true, true, true], false, false]);
  const polls = it.card.polls; links.isInLine(); links.isLinked(it.gl, all[0]);
  assert.equal(it.card.polls, polls, 'and nothing is asked of the card once it is through with them all');
});

test('where a short one is through before a long one that was begun before it they go beside the line: each is finished as soon as it is through, on this visit and from the first on the next', () => {
  const box = drawer(), it = createCard({ inLine: false }), links = visit(box, it), all = [100, 20, 50].map((ms) => it.link(links, ms)), told = (l = links) => all.map((st) => l.isLinked(it.gl, st));
  assert.deepEqual([told(), links.isInLine()], [[false, false, false], true], 'nobody knows yet');
  it.card.at = 21;
  assert.deepEqual([told(), links.isBeside(), links.isInLine()], [[false, true, false], true, false]);
  it.card.at = 51;
  assert.deepEqual(told(), [false, true, true]);
  const next = createCard({ inLine: false }), then = visit(box, next), one = next.link(then, 80), two = next.link(then, 10);
  next.card.at = 10;
  assert.deepEqual([then.isBeside(), then.isInLine(), then.isLinked(next.gl, one), then.isLinked(next.gl, two)], [true, false, false, true]);
});

test('a line that is quick is not taken for two side by side, whatever the page asks between two of its programs', () => {
  const it = createCard(), links = visit(drawer(), it), all = [3, 3, 3, 3].map((ms) => it.link(links, ms)), { getProgramParameter } = it.gl;
  // (the clock goes on as the page asks: the second is through by the time it is asked for, and the first was not when it was)
  it.gl.getProgramParameter = (...a) => { it.card.at += 1; return getProgramParameter(...a); };
  for (let i = 0; i < 9; i++) for (const st of all) links.isLinked(it.gl, st);
  assert.equal(links.isBeside(), false);
});

test('ahead of a need a card is given, in its line, only what is short and what it linked on an earlier visit; beside it anything', () => {
  const box = drawer(), it = createCard(), links = visit(box, it);
  assert.deepEqual([links.mayBeAhead('v', 'short'), links.mayBeAhead('v', LONG)], [true, false]);
  links.end(it.link(links, 30, 'v', LONG).prog, true);
  assert.equal(links.mayBeAhead('v', LONG), false, 'what is made on this visit is for the next');
  const next = visit(box, createCard());
  assert.deepEqual([next.mayBeAhead('v', LONG), next.mayBeAhead('v', LONG + '!')], [true, false], 'but for what a new build has changed');
  const mac = createCard({ inLine: false }), its = visit(drawer(), mac), [long, short] = [90, 5].map((ms) => mac.link(its, ms));
  mac.card.at = 5; its.isLinked(mac.gl, long); its.isLinked(mac.gl, short);
  assert.equal(its.mayBeAhead('v', LONG), true);
});

// (Safari lets go of what a page keeps after a week without a visit, and the system does not)
test('a card that is through with much that is new to the page in no time may have the rest ahead too; its pace with what it has made before says nothing of a new one', () => {
  const HUGE = 'x'.repeat(30000), it = createCard(), links = visit(drawer(), it);
  for (let i = 0; i < 5; i++) it.link(links, 4, 'v', LONG + i);
  assert.equal(links.mayBeAhead('v', HUGE), false);
  it.card.at = 10; assert.equal(links.isInLine(), true);
  it.card.at = 25; assert.deepEqual([links.isInLine(), links.mayBeAhead('v', HUGE)], [false, false], '1 ms for a thousand signs: thirty such are more than a picture');
  assert.equal(links.mayBeAhead('v', LONG + '!'), true, 'and five are not');
  const box = drawer(), once = createCard(), had = visit(box, once), them = Array.from({ length: 5 }, (_, i) => LONG + i);
  for (const fs of them) had.end(once.link(had, 100, 'v', fs).prog, true);
  const again = createCard(), next = visit(box, again);
  for (const fs of them) again.link(next, 0.2, 'v', fs);
  again.card.at = 2; assert.deepEqual([next.isInLine(), next.mayBeAhead('v', HUGE)], [false, false]);
});

test('nobody waits for a program that was let go of, of a context that is lost, or of which the card says nothing for long', () => {
  const it = createCard(), box = drawer(), links = visit(box, it), met = { has: (name) => createMet({ storage: () => box, browser: 'one' }).has(name) }, [a, b] = [10, 1e9].map((ms) => it.link(links, ms));
  it.card.at = 10;
  assert.equal(links.isLinked(it.gl, a), false);
  links.end(b.prog);
  assert.deepEqual([links.isLinked(it.gl, a), links.isInLine()], [true, false]);
  it.link(links, 1e9); assert.equal(links.isInLine(), true);
  it.card.lost = true; assert.deepEqual([links.isInLine(), met.has(nameOfTexts('v', 'f' + 1e9))], [false, false], 'the context is lost, and nothing was made there');
  it.card.lost = false; it.link(links, 1e9); assert.equal(links.isInLine(), true);
  const slow = it.link(links, 9000);
  it.card.at += 8001; assert.deepEqual([links.isInLine(), links.isLinked(it.gl, slow)], [false, false], 'given up by the others, and who began it goes on asking');
  it.card.at += 1e10; assert.deepEqual([links.isLinked(it.gl, slow), links.isInLine()], [true, false]);
});

// (what a painter had begun as its context was taken away nobody asks for again: gl3.js and waves-gl.js begin anew on the same context. To every question about such a one a browser answers null)
test('a program that the card knows nothing of any more holds up nobody, and is no sign of a card that links side by side', () => {
  const it = createCard(), box = drawer(), links = visit(box, it), { getProgramParameter } = it.gl, gone = new Set();
  it.gl.getProgramParameter = (prog, what) => (gone.has(prog) ? null : getProgramParameter(prog, what));
  const old = [it.link(links, 50), it.link(links, 60)];
  assert.equal(links.isInLine(), true);
  // the context is taken away and given back, and nobody has asked meanwhile
  for (const { prog } of old) gone.add(prog);
  it.card.until = it.card.at;
  const anew = it.link(links, 30);
  assert.deepEqual([links.isInLine(), links.isLinked(it.gl, anew)], [true, false]);
  it.card.at = 31;
  assert.deepEqual([links.isInLine(), links.isLinked(it.gl, anew), links.isBeside(), visit(box, it).isBeside()], [false, true, false, false]);
  assert.equal(links.isLinked(it.gl, old[0]), null, 'whoever still asks for it is told that there is none');
  // let go of behind another that the card is at
  const at = it.link(links, 40), let_ = it.link(links, 1);
  gone.add(let_.prog);
  assert.deepEqual([links.isInLine(), links.isLinked(it.gl, at), links.isBeside()], [true, false, false]);
});

test('of a card that does not say when a program is linked nothing is kept, and it is asked nothing', () => {
  const it = createCard({ says: false }), links = visit(drawer(), it), st = it.link(links, 1000);
  assert.deepEqual([links.isInLine(), links.isLinked(it.gl, st), it.card.polls], [false, true, 0]);
});

test('what is kept from visit to visit is what was met last', () => {
  const box = drawer(), met = () => createMet({ storage: () => box, browser: 'one' }), many = Array.from({ length: 1499 }, (_, i) => nameOfTexts('v', String(i)));
  met().add(['used', ...many]);
  met().add(['used']); met().add(['new']);
  assert.deepEqual([met().has('used'), met().has('new'), met().has(many[0]), met().has(many[1])], [true, true, false, true]);
  assert.equal(createMet({ storage: () => box, browser: 'the next version' }).has('used'), false, 'another browser, or its next version, builds them again');
});

// (an error that is thrown while the page's script runs, and caught at once, cost every opening in a driven browser a quarter of a second: 0.33 s to the end of the script, and 0.50)
test('somebody was here before if this browser kept anything of any build', () => {
  const box = drawer(), met = (browser) => createMet({ storage: () => box, browser });
  assert.equal(met('one').isReturning(), false, 'a stranger');
  const first = met('one'); first.add(['of another build']);
  assert.deepEqual([first.isReturning(), met('one').isReturning(), met('the next version').isReturning()], [true, true, false], 'who comes back; and a browser whose own card has made nothing yet');
  assert.equal(createMet({ storage: () => { throw new Error('nothing may be kept'); }, browser: 'one' }).isReturning(), false);
});

test('a first visit, with nothing kept, throws nothing', () => {
  const session = new Session(), thrown = [];
  session.connect(); session.on('Debugger.paused', ({ params }) => { if (/xception/.test(params.reason)) thrown.push(params.data?.description?.split('\n')[0]); });
  session.post('Debugger.enable'); session.post('Debugger.setPauseOnExceptions', { state: 'all' });
  let known = null;
  try { const met = createMet({ storage: () => drawer(), browser: 'one' }); known = met.has('x'); met.add(['x']); } finally { session.post('Debugger.disable'); session.disconnect(); }
  assert.deepEqual([known, thrown], [false, []]);
});

test('of those that nobody waits for a card has one long one at a time in its line, and a short one behind it, which shows a card that links side by side: that one has them all', () => {
  const it = createCard(), links = visit(drawer(), it);
  const give = (from, sizes) => { let n = 0; for (const [ms, fs] of sizes) { if (!from.links.hasRoom('v', fs)) break; from.card.link(from.links, ms, 'v', fs); n++; } return n; };
  const list = [[90, LONG], [3, 's'], [40, LONG + 1], [60, LONG + 2]];
  assert.equal(give({ links, card: it }, list), 2);
  it.card.at = 91; assert.equal(give({ links, card: it }, list.slice(2)), 0, 'the short one is at the card still');
  it.card.at = 93; assert.equal(give({ links, card: it }, list.slice(2)), 1);
  it.card.at = 133; assert.equal(give({ links, card: it }, list.slice(3)), 1);
  const mac = createCard({ inLine: false }), its = visit(drawer(), mac);
  assert.equal(give({ links: its, card: mac }, list), 2);
  mac.card.at = 3; assert.equal(give({ links: its, card: mac }, list.slice(2)), 2, 'side by side');
  // (on a later visit the system has them all, and one at a time between two looks of the page they would come a third of a second later than they can)
  const box = drawer(), once = createCard(), had = visit(box, once);
  for (const [ms, fs] of list) had.end(once.link(had, ms, 'v', fs).prog, true);
  const again = createCard(); assert.equal(give({ links: visit(box, again), card: again }, list), 4, 'what it has made before, all at once');
});

// (what a program draws with is built by the same hands, behind the links that they were given before: with fourteen to eighteen under way the first draws of the meter's programs stood for 0.15 to 0.37 s on an M4, and by themselves for 0.03. Wed 30 Dec 2026)
test('beside its line a card is given no more links at once than leave a hand free: eight that a picture waits for, six while the page rests, three beside pictures that run; what it has met, and what the system has kept, takes none', () => {
  const line = { isClear: () => true, rests: false, isResting: () => line.rests }, mac = () => { const it = createCard({ inLine: false }), box = drawer(), links = createLinks({ now: it.now, line, met: createMet({ storage: () => box, browser: 'one' }), hasHands: () => true }); return { it, box, links }; };
  const give = ({ it, links }, isAwaited, sizes = Array(20).fill(100)) => { let n = 0; for (const ms of sizes) { if (!links.hasHand(it.gl, 'v', `f${ms} ${n}`, isAwaited)) break; it.link(links, ms, 'v', `f${ms} ${n}`); n++; } return n; };
  const awaited = mac(), aside = mac();
  assert.deepEqual([give(awaited, true), give(aside, false)], [8, 3]);
  assert.deepEqual([[awaited, true], [awaited, false], [aside, true], [aside, false]].map(([{ links }, isAwaited]) => links.isCrowded(isAwaited)), [false, true, false, false], 'a first draw that a picture waits for goes on beside eight, and one that nobody waits for beside three');
  assert.deepEqual([awaited.links.isFull(), aside.links.isFull(), mac().links.isFull()], [true, true, false]);
  // each that is through makes room for one, whoever asks
  awaited.it.card.at = 100; assert.deepEqual([awaited.links.isCrowded(), give(awaited, true)], [false, 8]);
  // one that nobody waits for has no place beside those that a picture waits for, and one that it waits for has beside the others
  assert.deepEqual([give(awaited, false), give(aside, true)], [0, 5]);
  // while the page rests nobody sees what stands, and what a press may bring is begun as fast; a first draw waits for a hand all the same
  line.rests = true; const resting = mac(); assert.deepEqual([give(resting, false), resting.links.isFull(), resting.links.isCrowded(), give(resting, true)], [6, true, true, 2], 'and what a press waits for has a place beside them'); line.rests = false;
  // what it made on an earlier visit
  const { it, box, links } = mac(); it.link(links, 9, 'v', 'old'); it.card.at = 9; links.isLinked(it.gl, { prog: { at: 9 } }); createMet({ storage: () => box, browser: 'one' }).add([nameOfTexts('v', 'old')]);
  const again = createCard({ inLine: false }), then = createLinks({ now: again.now, line, met: createMet({ storage: () => box, browser: 'one' }), hasHands: () => true });
  give({ it: again, links: then }, true); assert.deepEqual([then.hasHand(again.gl, 'v', 'old', false), then.hasHand(again.gl, 'v', 'new', true)], [true, false]);
  // and a long one that the page has no record of, through at the first look: the system has kept them all, and all of them go
  const kept = mac(), HUGE = 'x'.repeat(30000);
  kept.it.link(kept.links, 2, 'v', HUGE); kept.it.card.at = 3; give(kept, true, [2, 2, 2, 2, 2, 2]);
  assert.deepEqual([kept.links.hasHand(kept.it.gl, 'v', 'more', false), kept.links.isFull()], [true, false]);
  // (but not where the same one was linked for another canvas just before: every card has kept it by then)
  const twice = mac(); twice.it.link(twice.links, 200, 'v', HUGE); twice.it.card.at = 200; give(twice, false); twice.it.link(twice.links, 1, 'v', HUGE); twice.it.card.at = 202;
  assert.deepEqual([twice.links.hasHand(twice.it.gl, 'v', 'more', false), twice.links.isFull()], [false, true]);
});

// (a link that is opened in a tab behind this one: Safari and Chrome give its timers one turn in a second)
test('a page that is out of sight has all of them at once: nobody sees what stands', () => {
  let isUnseen = true; const it = createCard({ inLine: false }), links = createLinks({ now: it.now, line: { isClear: () => true, hasBegun: () => true, isFree: () => true }, met: createMet({ storage: () => drawer(), browser: 'one' }), hasHands: () => true, isUnseen: () => isUnseen });
  for (let i = 0; i < 30; i++) { assert.ok(links.hasHand(it.gl, 'v', `f${i}`, i % 2 === 0), `the ${i}th`); it.link(links, 100, 'v', `f${i}`); }
  assert.deepEqual([links.isFull(), links.isCrowded()], [false, false]);
  isUnseen = false; assert.deepEqual([links.isFull(), links.isCrowded(), links.hasHand(it.gl, 'v', 'more', true)], [true, true, false], 'and as it is seen the rest of them has its turns');
});

// (the Surface is drawn with one long program and fourteen short ones. Three at a time they were all there 2.7 to 3.4 s after the first picture of the Jets, and after a press on it at 3 s the figure came at the end of that row, up to 1.7 s later than before. Wed 30 Dec 2026)
test('once there are pictures those are the numbers of the long ones: short ones go beside them, twelve of all, and what somebody waits for has a place whatever else is there', () => {
  let k = 0; const line = { isClear: () => true, isFree: () => true, hasBegun: () => true, isResting: () => false }, x = 'x'.repeat(8000);
  const card = () => { const it = createCard({ inLine: false }); return { it, links: createLinks({ now: it.now, line, met: createMet({ storage: () => drawer(), browser: 'one' }), hasHands: () => true }) }; };
  const give = ({ it, links }, isLong, isAwaited, most = 30) => { let n = 0; for (; n < most; n++) { const fs = `${isLong ? x : ''}${k++}`; if (!links.hasHand(it.gl, 'v', fs, isAwaited)) break; it.link(links, 100, 'v', fs); } return n; };
  const a = card(); assert.deepEqual([give(a, true), a.links.isCrowded(), give(a, false), a.links.isFull()], [3, false, 9, true], 'three long ones and nine short');
  assert.deepEqual([a.links.isFull(true), give(a, true, true), give(a, false, true), a.links.isFull(true)], [false, 5, 3, true], 'and beside the twelve, for a picture that waits, up to eight long ones in all');
  // a first draw goes beside five of them, and as long as it waits for that no more are begun
  const b = card(); give(b, false, false, 5); assert.equal(b.links.isCrowded(), false); give(b, false, false, 1); assert.deepEqual([b.links.isCrowded(), give(b, false), give(b, true, true, 1)], [true, 0, 1], 'but for whom somebody waits');
  b.it.card.at = 100; assert.deepEqual([b.links.isCrowded(), give(b, false)], [false, 12]);
});

test('a card that links in its line, or of which nobody knows yet, is held to none of that; one that says nothing of its links any more, or was lost, is not waited for', () => {
  const it = createCard(), links = visit(drawer(), it);
  for (let i = 0; i < 12; i++) it.link(links, 100, 'v', 'f' + i);
  assert.deepEqual([links.isCrowded(), links.isFull(), links.worksBeside(), links.isInLine()], [false, false, false, true]);
  const mac = createCard({ inLine: false }), its = createLinks({ now: mac.now, met: createMet({ storage: () => drawer(), browser: 'one' }), hasHands: () => true });
  for (let i = 0; i < 9; i++) mac.link(its, 1e9, 'v', 'f' + i);
  assert.deepEqual([its.isCrowded(), its.isInLine()], [true, false], 'known from the first program on, though none has shown it');
  mac.card.at = 8001; assert.deepEqual([its.isCrowded(), its.isFull()], [false, false]);
  // (and once it is through with what it was given it counts as seen, for they may all be through in their order: the hyperbolic Jets' own program was not made ahead then, and came with a press on such a surface)
  const quick = createCard({ inLine: false }), its2 = createLinks({ now: quick.now, met: createMet({ storage: () => drawer(), browser: 'one' }), hasHands: () => true });
  quick.link(its2, 1, 'v', 'a'); quick.link(its2, 2, 'v', 'b'); assert.equal(its2.isBeside(), false); quick.card.at = 3; its2.learn(); assert.deepEqual([its2.isBeside(), its2.mayBeAhead('v', 'x'.repeat(64000))], [true, true]);
  for (let i = 0; i < 9; i++) mac.link(its, 1e9, 'v', 'g' + i);
  mac.card.lost = true; assert.equal(its.isCrowded(), false);
  // (and a stranger's, by the first that is through before one that was begun before it, wherever that is seen)
  const other = createCard({ inLine: false }), seen = visit(drawer(), other); other.link(seen, 90, 'v', 'long'); for (let i = 0; i < 4; i++) other.link(seen, 5, 'v', 'f' + i);
  other.card.at = 6; seen.isInLine(); assert.deepEqual([seen.isBeside(), seen.isCrowded()], [true, false]);
});

// ---- the queues of the page on such a card (src/shader-compile.js). The page has one card, so the one that links in its line comes first here: once it was seen to link beside it, it does for good.

/** A WebGL2 context of a card that links in its line or beside it (`canvas()`: another of the same card), and the page's timers by the card's clock. `asked`: what was asked of it while it linked, beside whether it is through; `atOnce`: how many it had. */
function pageOn({ inLine }) {
  const card = { at: 0, until: 0, begun: [], asked: [], atOnce: [] }, timers = new Map(), at = () => card.begun.filter((p) => p.at > card.at).length;
  // (a first draw takes it 30 ms)
  const canvas = () => {
    const { gl } = createMockGl({ own: () => ({
      isContextLost: () => false, flush() {}, getExtension: (name) => (name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: COMPLETION } : null),
      SYNC_GPU_COMMANDS_COMPLETE: 1, TIMEOUT_EXPIRED: 2, CONDITION_SATISFIED: 3, ALREADY_SIGNALED: 4, fenceSync: () => ({ at: card.at + 30 }), clientWaitSync: (sync) => (card.at >= sync.at ? 3 : 2), deleteSync() {},
    }) });
    const link = gl.linkProgram, ask = gl.getProgramParameter;
    gl.linkProgram = (p) => { link(p); card.until = Math.max(inLine ? card.until : 0, card.at) + Number(p.ms); p.at = card.until; card.begun.push(p); card.atOnce.push(at()); };
    gl.attachShader = (p, sh) => { if (sh.type === gl.FRAGMENT_SHADER) p.ms = /\d+/.exec(sh.src)[0]; };
    gl.getProgramParameter = (p, what) => { if (what === COMPLETION) return card.at >= p.at; if (at()) card.asked.push(what); return ask(p, what); };
    return gl;
  }, gl = canvas();
  let id = 0;
  const clock = { now: () => card.at, schedule: (fn, ms = 0) => { timers.set(++id, { fn, at: card.at + ms }); return id; }, clearSchedule: (which) => timers.delete(which) };
  const queue = createShaderCompileManager(clock);
  return { gl, canvas, card, queue, run(until) { for (;;) { const [next] = [...timers].sort(([a, x], [b, y]) => x.at - y.at || a - b); if (!next || next[1].at > until) { card.at = until; return; } timers.delete(next[0]); card.at = Math.max(card.at, next[1].at); next[1].fn(); } } };
}
const program = (ms, long = false) => ['v', `f${ms}${long ? LONG : ''}`];

test('in its line: a batch of 200 ms a program asks nothing while one is being linked, and has them all as the last is through; a patient one has them one at a time', () => {
  const it = pageOn({ inLine: true }); let made = null;
  it.queue.compileBatchAsync(it.gl, [200, 200, 200].map((ms) => program(ms)), { onDone(all) { made = all; } });
  it.run(590);
  assert.deepEqual([made, it.card.begun.length, it.card.asked, cardIsBusy()], [null, 3, [], true]);
  it.run(640);
  assert.deepEqual([made?.length, it.card.asked, cardIsBusy()], [3, [], false], 'and all wait for the card who go by the page\'s line to it');
  made = null; it.card.begun.length = it.card.atOnce.length = 0;
  it.queue.compileBatchAsync(it.gl, [100, 100, 3, 100, 100].map((ms) => program(ms, ms > 50)), { quiet: true, onDone(all) { made = all; } });
  it.run(2600);
  assert.deepEqual([made?.length, it.card.asked, it.card.atOnce], [5, [], [1, 2, 1, 1, 1]], 'but for a short one behind the longest, that would have shown it if they went side by side');
});

test('in its line: what a picture waits for is taken before another is begun there that nobody waits for', () => {
  const it = pageOn({ inLine: true }), done = {};
  it.queue.compileBatchAsync(it.gl, [100, 100, 100].map((ms) => program(ms, true)), { patient: true, onDone() { done.patient = it.card.at; } });
  it.queue.compileBatchAsync(it.gl, [60, 60].map((ms) => program(ms)), { onDone() { done.awaited = it.card.at; } });
  it.run(1000);
  assert.deepEqual([done.awaited <= 240, done.patient >= 420, it.card.atOnce, it.card.asked], [true, true, [1, 2, 3, 1, 1], []], `they were there after ${done.awaited} ms, of 220, and the others after ${done.patient}`);
});

// (the folding painter had begun one of its own while the first draws of the strands' were made, and the page stood for it as the strands' painter asked where the blocks of its programs are)
test('in its line: whoever is told that all of his are there finds it free, and may ask', () => {
  const it = pageOn({ inLine: true }), aside = it.queue.compileAside(it.gl, [program(100, true)], { onReady() {} }); let done = 0;
  it.queue.compileBatchAsync(it.gl, [program(50, true)], { firstDraws: () => [{ weight: 10, draw() {} }], onDone([made]) { done = it.card.at; it.gl.getProgramParameter(made.prog, 'its blocks'); } });
  it.run(70); assert.equal(aside.begin(true), true);
  it.run(140); assert.equal(done, 0, 'its own are through, and another is at the card');
  it.run(300); assert.deepEqual([done >= 170 && done <= 190, it.card.asked], [true, []], `told after ${done} ms, of 170`);
});

// (a link that opens on the Surface under the Jets: the figure's programs, begun behind the fluid's, were through with them, and waited for forty first draws of the fluid's, 3.3 s after the load and not 1.6)
test('in its line: what is linked for a picture that waits is taken before the card is given the next first draws of another', () => {
  const it = pageOn({ inLine: true }), done = {}, draws = (n) => Array.from({ length: n }, () => ({ weight: 1000, draw() {} }));
  it.queue.compileBatchAsync(it.gl, [program(100), program(100)], { firstDraws: () => draws(5), onDone() { done.jets = it.card.at; } });
  it.queue.compileBatchAsync(it.gl, [program(50)], { onDone() { done.figure = it.card.at; } });
  it.run(2000);
  assert.ok(done.figure >= 250 && done.figure <= 290, `the figure's are there after ${done.figure} ms, of 250`);
  assert.ok(done.jets > done.figure, `and the others, with ten first draws of 30 ms, after ${done.jets}`);
  assert.deepEqual(it.card.asked, []);
});

// (the Surface's, as its canvas was lost and given back within 10 ms: they were in the making for as long as the page was open, and nothing was made ahead beside them)
test('a batch whose context went and came back between two looks is over, and holds up no other', () => {
  const it = pageOn({ inLine: true }), gone = new Set(), ask = it.gl.getProgramParameter; let made = 0, told = 0, let_ = 0;
  it.gl.getProgramParameter = (p, what) => (gone.has(p) ? null : ask(p, what));
  it.queue.compileBatchAsync(it.gl, [program(100), program(100)], { onDone() { told++; }, onCancel() { let_++; } });
  it.run(50);
  for (const p of it.card.begun) gone.add(p);
  it.card.until = it.card.at;
  it.queue.compileBatchAsync(it.gl, [program(30, true)], { patient: true, onDone() { made = it.card.at; } });
  it.run(9000);
  assert.deepEqual([told, let_, it.queue.isActive()], [0, 1, false]);
  assert.ok(made > 50 && made < 140, `the other is made after ${made} ms, of 80`);
});

test('in its line: of the programs that are made aside a long one waits until it is wanted, or nobody would see it', () => {
  const it = pageOn({ inLine: true }), told = [], aside = it.queue.compileAside(it.gl, [program(30, true), program(5), program(40, true)], { onReady: (made, errors) => told.push([made.map((m) => !!m?.prog), errors]) });
  assert.deepEqual([aside.begin(false), aside.begin(false), aside.isBegun()], [true, false, false]);
  assert.equal(it.card.begun.length, 1);
  it.run(10);
  assert.deepEqual([aside.linking(), aside.finish(), aside.finish()], [false, true, false], 'the short one is made');
  assert.deepEqual([aside.begin(true), aside.linking(), it.card.begun.length], [true, true, 2], 'nobody would see it: another');
  it.run(50); assert.deepEqual([aside.linking(), aside.finish(), told], [false, true, []]);
  aside.want(); it.run(200);
  assert.deepEqual([told, it.card.begun.length, it.card.asked, aside.isBegun()], [[[[true, true, true], [null, null, null]]], 3, [], true], 'and the last as it is wanted: each in its place, and none begun twice');
});

test('beside its line: a list that nobody waits for shows it by its longest and its shortest; then each is taken as soon as it is through, and all that may be made ahead is begun', () => {
  const it = pageOn({ inLine: false }), taken = [], ofList = [];
  it.queue.compileBatchAsync(it.gl, [program(60), program(40), program(300, true), program(5)], { patient: true, onDone(all) { ofList.push(all.length); } });
  it.run(20);
  assert.deepEqual([it.card.begun.map((p) => p.ms), it.card.atOnce], [['300', '5', '60', '40'], [1, 2, 2, 3]]);
  it.run(400); assert.deepEqual(ofList, [4]);
  it.card.begun.length = 0;
  it.queue.compileBatchAsync(it.gl, [300, 40, 120].map((ms) => program(ms)), { onItem: (i) => taken.push([i, it.card.at]) });
  it.run(800);
  assert.deepEqual(taken.map(([i]) => i), [1, 2, 0]);
  const its = (i) => it.card.begun.find((p) => Number(p.ms) === [300, 40, 120][i]);      // (a picture waits for these: the longest are begun first)
  for (const [i, at] of taken) assert.ok(at - its(i).at <= 20, `the ${i}th, ${at - its(i).at} ms after it was through`);
  assert.equal(theLinks.isBeside(), true);
  const aside = it.queue.compileAside(it.gl, [program(30, true), program(5), program(40, true)], { onReady() {} });
  assert.deepEqual([aside.begin(false), aside.begin(false), aside.begin(false), aside.begin(false), aside.isBegun()], [true, true, true, false, true]);
  it.run(900);                                                                            // (and the card is through with them, before the next test)
});

test('beside its line: a batch that a picture waits for has eight under way, the longest from the beginning, and the next as a hand is free; what nobody waits for waits as long as the row is full', () => {
  const it = pageOn({ inLine: false }), done = {}, sizes = [40, 60, 40, 50, 40, 70, 40, 60, 40, 400, 40, 50, 40, 60];
  it.queue.compileBatchAsync(it.gl, sizes.map((ms) => program(ms, ms === 400)), { onDone() { done.awaited = it.card.at; } });
  it.queue.compileBatchAsync(it.gl, [30, 31, 32, 33, 34].map((ms) => program(ms)), { quiet: true, onDone() { done.quiet = it.card.at; } });
  const aside = it.queue.compileAside(it.gl, [program(35), program(36)], { onReady() {} });
  assert.deepEqual([it.card.begun[0].ms, it.card.begun.length, aside.begin(true), aside.isBegun()], ['400', 8, false, false]);
  it.run(1500);
  assert.equal(Math.max(...it.card.atOnce), 8);
  assert.ok(done.awaited <= 420 && done.quiet <= 420, `there after ${done.awaited} and ${done.quiet} ms: no longer than the longest takes`);
  assert.equal(aside.begin(true), true);
});

// (for some hours of Wed 30 Dec 2026 all that a picture waits for shared eight places, whichever canvas it was for, and they went to the batch that was begun first. A page that opened on the Surface in the Jets had its figure 1.2 to 2.6 s later in Safari's engine on an M4 than with all of it given to the card at once: the pane
//  that gives the figure its ink has twice as many programs)
test('beside its line: what stands in front is given to the card at once, whatever a pane beside it has there, and that one has eight places of its own; and it need not wait until all first draws of the other are made', () => {
  const it = pageOn({ inLine: false }), there = {}, figureOf = (name, long) => it.queue.compileAside(it.canvas(), [program(long, true), ...Array.from({ length: 14 }, (_, i) => program(20 + i))], { onReady() { there[name] = it.card.at; } });
  it.queue.compileBatchAsync(it.gl, Array.from({ length: 24 }, () => program(100)), { firstDraws: () => [{ weight: 1000, running: true, draw() {} }], onDone() { there.pane = it.card.at; } });
  assert.equal(it.card.begun.length, 8);
  figureOf('figure', 400).want();
  assert.equal(it.card.begun.length, 8 + 15, 'the figure\'s own, behind eight of the pane\'s');
  it.run(150);
  assert.equal(it.card.begun.length, 8 + 15 + 8, 'and the pane\'s next, with a long one of the figure\'s still at the card');
  it.run(520); assert.ok(there.figure <= 440, `the figure's are there after ${there.figure} ms, of 400`);
  // (24 first draws of 30 ms, one behind the other)
  assert.ok(cardIsBusy() && !there.pane, 'in the middle of the pane\'s first draws');
  const from = it.card.begun.length; figureOf('another', 50).want(); it.run(580);
  assert.equal(it.card.begun.length - from, 15, 'another figure\'s are at the card before the next but one');
  it.run(2000); assert.ok(there.another <= 640 && there.pane > there.another, `there after ${there.another} ms, and the pane's after ${there.pane}`);
});

// (each program was asked for as it was taken, in the middle of a picture or right behind one: his Pixel 10 stood for all the passes of that picture, 4 to 9 ms for each of some twenty programs in a visit's first two seconds, and for 0.1 s behind a film. Wed 30 Dec 2026)
test('what the card has to say of a program is asked as a picture begins, and until then it is not there; at once where nothing was given to the card since; and never while it is at another', () => {
  let clear = false;
  const it = createCard(), links = createLinks({ now: it.now, met: createMet({ storage: () => drawer(), browser: 'one' }), line: { isClear: () => clear } }), asked = [], one = (name, ms) => {
    it.card.until = Math.max(it.card.until, it.card.at) + ms;
    const st = { prog: { at: it.card.until } };
    links.begin(it.gl, st.prog, 'v', name, () => { asked.push(name); return true; });
    return st;
  }, first = one('first', 40), second = one('second', 10), told = () => [first, second].map((st) => links.isLinked(it.gl, st));
  links.learn(); assert.deepEqual([told(), asked], [[false, false], []], 'the card is at them');
  it.card.at = 45; links.learn(); assert.deepEqual([told(), asked], [[false, false], []], 'and in its line a question about the first would wait for the second');
  it.card.at = 50; assert.deepEqual([told(), asked], [[false, false], []], 'it is through; but behind the picture that it was given meanwhile the page would stand');
  links.learn(); assert.deepEqual([told(), asked.sort()], [[true, true], ['first', 'second']]);
  links.learn(); assert.equal(asked.length, 2, 'each once');
  for (const st of [first, second]) links.end(st.prog, true);
  const third = one('third', 5); it.card.at = 60; clear = true;
  assert.deepEqual([links.isLinked(it.gl, third), asked.length], [true, 2], 'nothing has been given to the card since: whoever takes it may ask himself, and need not wait for a picture');
  links.end(third.prog, true); links.learn(); assert.equal(asked.length, 2, 'and one that was taken is asked about no more');
});

test('of many that are through at once a picture has as many as a millisecond of its script has room for, after the first, and the next ones the rest', () => {
  const it = createCard(), links = createLinks({ now: it.now, met: createMet({ storage: () => drawer(), browser: 'one' }), line: { isClear: () => false } }), all = [];
  let took = 9;                                                                            // (the first waits for the rest of the last picture; the others are answered at once, and take the script their time)
  for (let i = 0; i < 14; i++) { const prog = { at: 5 }; links.begin(it.gl, prog, 'v', 'f' + i, () => { it.card.at += took; took = 0.4; return true; }); all.push({ prog }); }
  it.card.at = 30;
  const there = () => { took = 9; links.learn(); return all.filter((st) => links.isLinked(it.gl, st)).length; };
  assert.deepEqual([there(), there(), there(), there()], [4, 8, 12, 14]);
});

test('beside its line each is asked for as a picture begins, as soon as it is through; and one of a context that went, not before it has come back', () => {
  const it = createCard({ inLine: false }), links = createLinks({ now: it.now, met: createMet({ storage: () => drawer(), browser: 'one' }), line: { isClear: () => false } }), asked = [];
  let isThere = false;
  const one = (name, ms, says = () => true) => { const prog = { at: it.card.at + ms }; links.begin(it.gl, prog, 'v', name, () => { asked.push(name); return says(); }); return { prog }; };
  const long = one('long', 90), short = one('short', 5), gone = one('gone', 8, () => isThere), told = () => [long, short, gone].map((st) => links.isLinked(it.gl, st));
  it.card.at = 20; told(); links.learn();
  assert.deepEqual([links.isBeside(), asked.sort(), told()], [true, ['gone', 'short'], [false, true, false]]);
  isThere = true; links.learn(); assert.deepEqual(told(), [false, true, true]);
  it.card.at = 91; links.learn(); assert.deepEqual([told(), asked.filter((x) => x === 'long').length], [[true, true, true], 1]);
});
