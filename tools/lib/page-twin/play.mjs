// play.mjs — one page, played: a built page opened at an address on one of his devices, a walk through it a frame a step,
// the page left, and opened a second time on what it had kept. Its log comes out (log.mjs), with what the page says of itself
// after each frame, where that is another than before. (thread.mjs plays each in a thread of its own.)
import { DEVICES } from '../devices.mjs';
import { CLASSES, classOf } from '../golden.mjs';
import { world } from './world.mjs';
import { SEED, hashText, hex, json, log, say, text } from './log.mjs';
import { frame, openPage } from './window.mjs';
import { ACTS, emptyHand, leave } from './hand.mjs';
import { randomWalk } from './walks.mjs';
import { written } from './tally.mjs';
import { lacking } from './lacking.mjs';

const AS_CHROME = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0', AS_SAFARI = 'AppleWebKit/605.1.15 (KHTML, like Gecko)';
/** What each kind of device says it is. A browser on an iPad is WebKit, whatever its name. */
const AGENTS = {
  laptop: { platform: 'MacIntel', agent: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${AS_CHROME} Safari/537.36` },
  ipad: { platform: 'iPad', agent: `Mozilla/5.0 (iPad; CPU OS 27_0 like Mac OS X) ${AS_SAFARI} CriOS/158.0.0.0 Mobile/15E148 Safari/604.1` },
  pixel: { platform: 'Linux armv81', agent: `Mozilla/5.0 (Linux; Android 10; K) ${AS_CHROME} Mobile Safari/537.36` },
  safari: { platform: 'MacIntel', agent: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${AS_SAFARI} Version/27.0 Safari/605.1.15` },
};
const AT_HOME = 'http://127.0.0.1:8123/', LIVE = 'https://yaroslavvb.github.io/orbiflow/';

/** What the page finds on a device: its screen, its card and what the browser says of itself (`safari`: his laptop's other one; `named`: a card that gives this name, and not the one that such a device has here). */
export function placeOf({ device: id, address, theme, still = false, person = false, live = false, answered = false, safari = false, named = '' }) {
  const device = DEVICES.find((d) => d.id === id), { name, viewport, dpr, touch, host, hz } = device;
  const isChrome = device.engine === 'chromium' && !safari, { card, vendor } = CLASSES[safari ? 'tablet' : classOf(device)];
  return {
    url: `${live ? LIVE : AT_HOME}${address}`, framed: host === 'frame', driven: !person, isAnswered: answered,
    touches: touch ? 5 : 0,
    screen: { ...viewport, dpr, touch, dark: theme !== 'light', still, beats: (hz ?? 60) / 60 },
    card: { renderer: named || card, vendor, compilesBeside: isChrome, timesItself: isChrome },
    vendor: isChrome ? 'Google Inc.' : 'Apple Computer, Inc.', model: /Pixel \d+/.exec(name)?.[0] ?? '',
    ...AGENTS[safari ? 'safari' : id.split('-')[0]],
  };
}

/** The name a build gives itself, at the head of its script, is made one for both builds: it is in every episode. */
export function withoutName(html) {
  const end = html.indexOf('__ORBIFLOW_BUILD__') + 1000, named = html.slice(0, end);
  return named.replace(/(__ORBIFLOW_BUILD(?:_TS)?__\s*=\s*)"[^"]*"/g, '$1"a build"')
    .replace(/\w+\.__ORBIFLOW_BUILD_MARK__\s*=\s*"[^"]*";/g, '') + html.slice(end);
}

// ---------------------------------------------------------------------------------------------- what the page says of itself

/** Asked after every frame, by the names window.orbiflow has them under. */
const ALWAYS = {
  paintView: (o) => o.paintView(), motion: (o) => o.motion.get(), gone: (o) => o.gone(), trip: (o) => o.trip(), home: (o) => o.home(),
  aim: (o) => o.aim(), band: (o) => o.band(), path: (o) => o.path.get(), play: (o) => o.play(), pane: (o) => o.pane(),
};
/** And at each mark of the walk, every so many frames and at the end: what is larger, or changes seldom. */
const AT_MARKS = {
  fidelity: (o) => o.fidelity.get(), sync: (o) => o.sync.get(), latency: (o) => o.latency.get(), loop: (o) => o.loop.stats(),
  views: (o) => o.views(), centreCard: (o) => o.centre.state(), pathCard: (o) => o.path.state(),
  famous: (o) => o.famous.state(), about: (o) => o.about.state(), zip: (o) => o.zip.state(), unfold: (o) => o.unfold.state(),
  clocks: (o) => o.clocks(), draw: (o) => o.draw(), tc: (o) => o.tc(), flags: (o) => o.flags.get(), knobs: (o) => o.knobs.get(),
  names: (o) => o.names(), marks: (o) => o.marks(), figures: (o) => o.figures(), layout: (o) => o.layout(), collar: (o) => o.collar(),
  proto: (o) => o.proto, weave: (o) => o.weave(), idle: (o) => o.idleSleep.get(),
  worker: (o) => o.geoWorker(), domain: (o) => o.domainGL(),
  episodes: (o) => o.skipLog.summary(), sending: (o) => o.skipLog.getTransportState(), lastEpisode: (o) => o.skipLog.list().at(-1),
};
/** Asked once, when the walk is over: to answer it the page looks what its card is, and it is to do that in its own time. */
const tierOf = () => world.window.orbiflow.perf.tier();
let said = new Map();
function ask(name, question) {
  let answer;
  try { answer = json(question()); } catch (e) { answer = `threw ${e?.message}`; }
  if (said.get(name) === answer) return;
  said.set(name, answer);
  say(`says ${name} ${answer}`);
}
function askPage(all) {
  const o = world.window.orbiflow;
  if (typeof o?.state !== 'function') return;
  let state;
  try { state = o.state(); } catch (e) { state = { threw: e?.message }; }
  for (const [name, value] of Object.entries(state)) ask(`state.${name}`, () => value);
  for (const [name, question] of Object.entries(all ? { ...ALWAYS, ...AT_MARKS } : ALWAYS)) ask(name, () => question(o));
  if (all) sayDocument();
}

/**
 * The document as it stands, so that no change of it is silent: for each element with an id a line with a hash of it, where that
 * is another than before: its attributes (by their names: the order they were given in is nobody's), its words, what a field
 * holds, and all in it down to the next with an id. In a frame that is written out each stands above its line.
 */
function sayDocument() {
  const parts = new Map([['the page', []]]);
  const go = (node, into) => {
    const { localName, attrs_: attributes } = node;
    if (node.nodeType !== 1) { if (node.nodeType === 3 && node.data.trim()) into.push(text(node.data)); return; }
    const name = attributes.has('id') && `#${attributes.get('id')}`, isPart = name && !parts.has(name), own = isPart ? [] : into;
    if (isPart) { into.push(name); parts.set(name, own); }
    const given = [...attributes].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => ` ${k}="${text(v)}"`).join('');
    own.push(`<${localName}${given}>${localName === 'input' ? ` holds "${node.value}"${node.checked ? ' checked' : ''}` : ''}`);
    if (!/^(?:script|style)$/.test(localName)) for (const child of node.childNodes) go(child, own);
    own.push('</>');
  };
  go(world.document.documentElement, parts.get('the page'));
  for (const [name, lines] of parts) {
    const hash = hex(lines.reduce(hashText, SEED));
    if (said.get(name) === hash) continue;
    said.set(name, hash);
    if (written.on) for (const l of lines) say(`  ${l}`);
    say(`stands ${name} ${hash}`);
  }
}

// ---------------------------------------------------------------------------------------------- a walk

export const OPENS = '== the page opens at ', FRAME = '== frame ';
const SECOND_VISIT_FRAMES = 24, STEP_MS = 1000 / 60, ALL_EVERY = 40;

/**
 * Play a walk: { html, walk, seed, things } → its log. `where`: keep the page's functions beside each line; `writeOut`: the
 * frame whose calls to the canvases are written out, as [visit, frame]; `names`: and `lacking`, the names of a browser that the
 * page asked for and this one has not. A walk that is `brief` asks the page what its own steps ask and no more, and opens it once:
 * for a test that has many of them.
 */
export async function play({ html, walk, seed, things, where = false, writeOut = null, names = false }) {
  Object.assign(log, { lines: [], looked: [], where: where ? [] : null });
  lacking.names = names ? new Set() : null;
  const place = placeOf(walk), page = withoutName(html), steps = walk.steps || randomWalk(walk, { seed, things });
  let visit = 0, n = 0;
  const isWritten = (at) => !!writeOut && writeOut[0] === visit && writeOut[1] === at;
  // (a step is a 60th of a second: one beat of most screens, two of an iPad's, which the page draws one picture in. On a page
  // that stumbles every 19th step takes three pictures' time)
  const next = async (act, ms = walk.stumbles && n % 19 === 18 ? 50 : 0) => {
    written.on = isWritten(n + 1);
    const beats = ms ? 1 : world.screen.beats;
    for (let i = 0; i < beats; i++) await frame(i ? null : act, ms || STEP_MS / beats);
    n++;
    if (!walk.brief) askPage(n > 0 && n % ALL_EVERY === 0);
    say(`${FRAME}${n}`);
  };
  // (between two frames: what is said there belongs to the next one)
  const askAll = () => { written.on = isWritten(n + 1); if (!walk.brief) askPage(true); };
  const open = async (address, kept) => {
    const url = `${place.url.replace(/[?#].*$/, '')}${address}`;
    visit++;
    n = -1;
    said = new Map();
    log.lines.push(`${OPENS}${url}`);
    if (log.where) log.where.push([]);
    written.on = isWritten(0);
    const opened = await openPage(page, { ...place, screen: { ...place.screen }, url }, kept);
    emptyHand();
    await frame();
    await next();
    askAll();
    return opened;
  };
  const { kept } = await open(walk.address, walk.kept);     // (`kept`: { local, session }, what stands in its storage before)
  for (const step of steps) {
    if (step.act === 'mark') { askAll(); say(`-- ${step.words}`); continue; }
    if (step.act !== 'rest') say(`> ${JSON.stringify(step)}`);
    await next(() => ACTS[step.act](step), step.ms);
  }
  if (walk.brief) return { lines: log.lines };
  askAll();
  ask('tier', tierOf);
  // the second visit, at the address the first one ended at
  let address = walk.address.split('#')[0];
  try { address += `#${String(world.window.orbiflow.state().address).replace(/^[^#]*#/, '')}`; } catch { /* it never came up */ }
  say('> the page is left');
  await leave();
  await open(address, kept());
  for (let i = 0; i < SECOND_VISIT_FRAMES; i++) await next(null);
  return { lines: log.lines, looked: log.looked, where: log.where, lacking: names ? [...lacking.names] : null };
}
