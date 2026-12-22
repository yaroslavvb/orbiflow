// play.mjs — one page, played: a built page opened at an address on one of his devices, a walk through it a frame a step,
// then the page opened a second time on what it had kept. Its log comes out (log.mjs), with what the page says of itself
// after each frame, where that is another than before. (thread.mjs plays each in a thread of its own.)
import { DEVICES } from '../devices.mjs';
import { CLASSES, classOf } from '../golden.mjs';
import { world } from './world.mjs';
import { json, log, say } from './log.mjs';
import { frame, openPage } from './window.mjs';
import { ACTS, emptyHand } from './hand.mjs';
import { randomWalk } from './walks.mjs';
import { written } from './tally.mjs';

const AS_CHROME = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0', AS_SAFARI = 'AppleWebKit/605.1.15 (KHTML, like Gecko)';
/** What each kind of device says it is. A browser on an iPad is WebKit, whatever its name. */
const AGENTS = {
  laptop: { platform: 'MacIntel', agent: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${AS_CHROME} Safari/537.36` },
  ipad: { platform: 'iPad', agent: `Mozilla/5.0 (iPad; CPU OS 27_0 like Mac OS X) ${AS_SAFARI} CriOS/158.0.0.0 Mobile/15E148 Safari/604.1` },
  pixel: { platform: 'Linux armv81', agent: `Mozilla/5.0 (Linux; Android 10; K) ${AS_CHROME} Mobile Safari/537.36` },
};
const AT_HOME = 'http://127.0.0.1:8123/', LIVE = 'https://yaroslavvb.github.io/orbiflow/';

/** What the page finds on a device: its screen, its card and what the browser says of itself. */
export function placeOf({ device: id, address, theme, still = false, person = false, live = false }) {
  const device = DEVICES.find((d) => d.id === id), { viewport, dpr, touch, host } = device;
  const { card, vendor } = CLASSES[classOf(device)], isChrome = device.engine === 'chromium';
  return {
    url: `${live ? LIVE : AT_HOME}${address}`, framed: host === 'frame', driven: !person, touches: touch ? 5 : 0,
    screen: { ...viewport, dpr, touch, dark: theme !== 'light', still },
    card: { renderer: card, vendor, compilesBeside: isChrome, timesItself: isChrome },
    vendor: isChrome ? 'Google Inc.' : 'Apple Computer, Inc.', ...AGENTS[id.split('-')[0]],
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
/** And at each mark of the walk: what is larger, or changes seldom. */
const AT_MARKS = {
  fidelity: (o) => o.fidelity.get(), sync: (o) => o.sync.get(), latency: (o) => o.latency.get(), loop: (o) => o.loop.stats(),
  views: (o) => o.views(), viewCard: (o) => o.viewCard.state(), centreCard: (o) => o.centre.state(), pathCard: (o) => o.path.state(),
  famous: (o) => o.famous.state(), about: (o) => o.about.state(), zip: (o) => o.zip.state(), unfold: (o) => o.unfold.state(),
  clocks: (o) => o.clocks(), draw: (o) => o.draw(), tc: (o) => o.tc(), flags: (o) => o.flags.get(), knobs: (o) => o.knobs.get(),
  names: (o) => o.names(), marks: (o) => o.marks(), figures: (o) => o.figures(), layout: (o) => o.layout(), collar: (o) => o.collar(),
  proto: (o) => o.proto, weave: (o) => o.weave(), idle: (o) => o.idleSleep.get(),
  episodes: (o) => o.skipLog.summary(), sending: (o) => o.skipLog.getTransportState(), lastEpisode: (o) => o.skipLog.list().at(-1),
};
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
}

// ---------------------------------------------------------------------------------------------- a walk

export const OPENS = '== the page opens at ', FRAME = '== frame ';
const SECOND_VISIT_FRAMES = 24;

/**
 * Play a walk: { html, walk, seed, things } → its log. `where`: keep the page's functions beside each line; `writeOut`: the
 * frame whose calls to the canvases are written out, as [visit, frame].
 */
export async function play({ html, walk, seed, things, where = false, writeOut = null }) {
  Object.assign(log, { lines: [], looked: [], where: where ? [] : null });
  const place = placeOf(walk), page = withoutName(html), steps = walk.steps || randomWalk(walk, { seed, things });
  let visit = 0, n = 0;
  const isWritten = (at) => !!writeOut && writeOut[0] === visit && writeOut[1] === at;
  const next = async (act, ms) => {
    written.on = isWritten(n + 1);
    await frame(act, ms);
    askPage(false);
    say(`${FRAME}${++n}`);
  };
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
    askPage(true);
    return opened;
  };
  const { kept } = await open(walk.address);
  for (const step of steps) {
    if (step.act === 'mark') { askPage(true); say(`-- ${step.words}`); continue; }
    if (step.act !== 'rest') say(`> ${JSON.stringify(step)}`);
    await next(() => ACTS[step.act](step), step.ms);
  }
  // the second visit, at the address the first one ended at
  let address = walk.address.split('#')[0];
  try { address += `#${String(world.window.orbiflow.state().address).replace(/^[^#]*#/, '')}`; } catch { /* it never came up */ }
  await open(address, kept());
  for (let i = 0; i < SECOND_VISIT_FRAMES; i++) await next(null);
  return { lines: log.lines, looked: log.looked, where: log.where };
}
