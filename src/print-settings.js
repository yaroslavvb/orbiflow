// print-settings.js — the settings that a print has of its own, each a row at the foot of the list of prints
// (page-print-menu.js): the Jets' nozzles, their viscosity, their dye wells and their style, the Pants' cut, and the Waves'
// equation with its two numbers. A row is there under its own print and nowhere else.
//
// Each is made with the list it stands in, `list`:
//   isOpen()                  the list is up
//   place()                   a row came or went: the list is placed anew
//   setPrintTuning(on, row)   a hand is on the row's slider: the rest of the list makes way for the picture; off, it is whole again
//   restPrintTuning()         two fingers have come to rest there: it is whole again, unless they go on at once
//   isTuning(row)             it has made way for that row
//   unroll(change, row, key)  `change` makes a row taller or shorter: the list is placed anew, and `row`, where one is
//                             given, is brought into sight; `key`, which was pressed for it, stays under the finger on a phone
// and gives sync(), which shows what is set now, and stops(), its controls for the arrow keys.

import { MULTISCALE_DEFAULT } from './fluid-quality.js';
import { JETS_NOZZLE } from './nozzle.js';
import { JETS_VISCOSITY } from './viscosity.js';
import { EQUATION_IDS, FIELD_LOOK, equationOf } from './fields.js';
import { JET_KICK, JET_TRAILS } from './jet-style.js';
import { clamp01 } from './gl-math.js';
import { wheelSlide } from './wheel-slide.js';
import { hasPants, pantsCutNames } from './pants-cuts.js';

/** A hand comes to the slider `range`, by a press or by two fingers of a trackpad over its row `over`: `tune` makes the list give way for that row. How the list is whole again, as the fingers rest and as a press ends, is page-print-menu.js's. */
function hearHand(list, range, over, tune) {
  range.addEventListener('pointerdown', tune);
  wheelSlide(range, { over, onStart: tune, onEnd: list.restPrintTuning });
}

/** The print of that name is what the pane draws: a surface that is not painted shows none. */
const shows = (page, print) => page.print.kind === print && page.print.surfacePrint !== 'plane' && page.view.m?.kind !== 'B';
const showsJets = (page) => shows(page, 'jets');

/**
 * How large the Jets' nozzles are (nozzle.js), from a very small one to a large soft ball. The
 * row stands first, for he wants to try it (his ask of Mon 28 Dec 2026: "I want to experiment with it"). The size is
 * the fluid's to keep, and the row shows it.
 */
export function createNozzleRow({ $, page, list, getFluid, getSkipLog, address, touch }) {
  const row = $('print-nozzle'), range = $('nozzle-range'), out = $('nozzle-out');
  if (!row || !range) return NO_ROW;
  const getNozzle = () => getFluid()?.getNozzle?.() ?? JETS_NOZZLE;
  function sync() {
    row.hidden = !showsJets(page);
    range.value = String(getNozzle());
    out.textContent = getNozzle().toFixed(2);
  }
  /** Another size, by a hand or through the page's API: the row and the address say it. Gives the size there is now. */
  function setNozzle(v) {
    getFluid()?.setNozzle?.(v);
    sync();
    touch();
    return getNozzle();
  }

  const tune = () => list.setPrintTuning(true, row);
  let from = null;                                       // (the size before the slide that is going on; null: there is none)
  hearHand(list, range, row, tune);
  range.addEventListener('input', () => {
    tune();
    from ??= getNozzle();
    setNozzle(range.value);
  });
  // (the log hears of a slide once, as the hand lets go, and not of each of its steps: an episode has room for so many
  // events and no more)
  range.addEventListener('change', () => {
    const to = getNozzle();
    if (from !== null && from !== to) getSkipLog()?.recordEvent?.('nozzle', { from, to });
    from = null;
    address();
  });
  return { sync, setNozzle, stops: () => (row.hidden ? [] : [range]) };
}

/** The Jets' viscosity. */
export function createViscosityRow({ $, page, list, getFluid, getSkipLog, address, touch }) {
  const printViscEl = $('print-visc'), viscRangeEl = $('visc-range'), viscOutEl = $('visc-out');
  const { setPrintTuning } = list;
  let jetsViscosity = JETS_VISCOSITY;
  const clampViscosity = (v) => (Number.isFinite(v) ? clamp01(v) : JETS_VISCOSITY);
  function getViscosity() {
    const fluid = getFluid();
    return fluid && typeof fluid.getViscosity === 'function' ? clampViscosity(fluid.getViscosity()) : jetsViscosity;
  }
  function syncViscosityUI() {
    const v = getViscosity();
    jetsViscosity = v;
    if (viscRangeEl) viscRangeEl.value = String(v);
    if (viscOutEl) viscOutEl.textContent = v.toFixed(2);
  }
  function setViscosity(v, { syncAddr = true } = {}) {
    const n = Number(v);
    if (!Number.isFinite(n)) return getViscosity();
    const next = clampViscosity(n);
    jetsViscosity = next;
    const fluid = getFluid();
    if (fluid && typeof fluid.setViscosity === 'function') fluid.setViscosity(next);
    syncViscosityUI();
    if (syncAddr && page.view.m) touch();
    return next;
  }
  if (viscRangeEl) {
    const onVisc = (commit) => {
      const prevV = getViscosity();
      if (!commit) setPrintTuning(true);
      const nextV = setViscosity(Number(viscRangeEl.value), { syncAddr: !commit });
      const skipLog = getSkipLog();
      if (skipLog) skipLog.recordViscosity(prevV, nextV);
      if (commit) address();
    };
    hearHand(list, viscRangeEl, printViscEl || viscRangeEl, () => setPrintTuning(true));
    viscRangeEl.addEventListener('input', () => onVisc(false));
    viscRangeEl.addEventListener('change', () => onVisc(true));
  }
  return {
    getViscosity, setViscosity,
    sync() { if (printViscEl) { printViscEl.hidden = !showsJets(page); syncViscosityUI(); } },
    stops: () => (viscRangeEl && printViscEl && !printViscEl.hidden ? [viscRangeEl] : []),
  };
}

/**
 * A row whose slider has a stop for each of a few choices. They are spaced evenly, whatever they are: only the thumb
 * uses an index. The row is there where there is more than one (nothing to press that does nothing, principle 6).
 */
function createStopsRow({ list, row, range, out, stops }) {
  let key = '';
  return {
    /** names: the choices, or null where the print has none; label(name, i): a stop's own. Gives whether the row is there. */
    offer(names, label) {
      const hidden = !names || names.length < 2;
      if (hidden && list.isTuning(row)) list.setPrintTuning(false);
      if (row.hidden !== hidden) {
        row.hidden = hidden;
        if (list.isOpen()) list.place();
      }
      range.disabled = hidden;
      if (hidden) return false;
      const now = names.join(',');
      if (now !== key) {
        key = now;
        range.max = String(names.length - 1);
        stops.replaceChildren(...names.map((name, i) => {
          const option = document.createElement('option');
          option.value = String(i);
          option.label = label(name, i);
          return option;
        }));
      }
      return true;
    },
    /** The stop that is on, what the row says of it, and what a reader of the screen hears. */
    show(at, text, said) {
      range.value = String(at);
      out.textContent = text;
      range.setAttribute('aria-valuetext', said);
    },
    stops: () => (range.disabled ? [] : [range]),
  };
}

const NO_ROW = { sync() {}, stops: () => [] };

/** How many dye wells the Jets have. The counts on offer belong to their domain, which can change while the list is open. */
export function createWellsRow({ $, page, list, getFluid, getSkipLog, address, touch }) {
  const printWellsEl = $('print-wells'), wellsRangeEl = $('wells-range');
  if (!printWellsEl || !wellsRangeEl) return NO_ROW;
  const line = createStopsRow({ list, row: printWellsEl, range: wellsRangeEl, out: $('wells-out'), stops: $('wells-stops') });
  function sync() {
    const info = showsJets(page) ? getFluid()?.getJetWells?.() : null;
    if (!line.offer(info && info.counts, String)) return;
    const { counts, count, natural } = info;
    line.show(counts.indexOf(count), String(count), count + (count === 1 ? ' dye well' : ' dye wells') + (count === natural ? ' (default)' : ''));
  }
  const tuneWells = () => list.setPrintTuning(true, printWellsEl);
  hearHand(list, wellsRangeEl, printWellsEl, tuneWells);
  wellsRangeEl.addEventListener('input', () => {
    const fluid = getFluid(), info = fluid?.getJetWells?.();
    const count = info?.counts[Number(wellsRangeEl.value)];
    if (wellsRangeEl.disabled || count === undefined || count === info.count) return;
    tuneWells();
    const result = fluid.setJetWells(count);
    if (result && result.count !== info.count) getSkipLog()?.recordEvent?.('wells', { from: info.count, to: result.count });
    sync();
    touch();
  });
  wellsRangeEl.addEventListener('change', () => address());
  return { sync, stops: line.stops };
}

const CUT_SAID = { own: 'the surface\'s own', linked: 'neighbors linked', paired: 'neighbors paired', chain: 'one after another', chain2: 'one after another, from the second', cross: 'the first with the third', across: 'across the surface\'s own' };
/**
 * The Pants layer's slider, "Cut": which of the surface's ready-made cuts into pairs of pants the layer shows
 * (pants-cuts.js; his ask of Sat 19 Dec 2026, "extra control (similar to how jets have a control) to let me choose
 * between different pairs of pants"). Its stops are the cuts this surface has just now, the surface's own first. It
 * is there under the Pants where the surface has more than one, and nowhere else: a surface that is one pair of
 * pants, or whose every piece is one, has nothing to choose. The cut belongs to the print (print.cut), is said in
 * the address (`cut`), and changes nothing of the surface: the scissors' cuts, the figure and the sliders stay.
 */
export function createCutRow({ $, page, list, getSkipLog, address, touch, request }) {
  const printCutEl = $('print-cut'), cutRangeEl = $('cut-range');
  const line = printCutEl && cutRangeEl ? createStopsRow({ list, row: printCutEl, range: cutRangeEl, out: $('cut-out'), stops: $('cut-stops') }) : null;
  const showsPants = () => page.print.kind === 'pants' && page.print.surfacePrint !== 'plane' && hasPants(page.view.m);
  function sync() {
    if (!line) return;
    const names = showsPants() ? pantsCutNames(page.view.m) : null;
    if (!line.offer(names, (name, i) => String(i + 1))) return;
    const at = Math.max(0, names.indexOf(page.print.cut));
    line.show(at, (at + 1) + '/' + names.length, 'cut ' + (at + 1) + ' of ' + names.length + ': ' + (CUT_SAID[names[at]] || names[at]));
  }

  /** Show another of the surface's cuts (by its name; one it has not got leaves the cut as it is). Gives the cut shown. */
  function setPantsCut(name, { commit = true } = {}) {
    const print = page.print, m = page.view.m;
    if (!hasPants(m) || !pantsCutNames(m).includes(name) || name === print.cut) return print.cut;
    getSkipLog()?.recordEvent?.('pantsCut', { from: print.cut, to: name });
    print.cut = name;
    // (the layer's strands are made again for the new cut; the picture does not move, and nothing else is asked)
    page.pane.collarFor = '';
    sync();
    if (commit) address(); else touch();
    page.pane.dirty2 = true; request();
    return print.cut;
  }

  if (cutRangeEl) {
    const tuneCut = () => list.setPrintTuning(true, printCutEl);
    hearHand(list, cutRangeEl, printCutEl, tuneCut);
    cutRangeEl.addEventListener('input', () => {
      const name = cutRangeEl.disabled ? undefined : pantsCutNames(page.view.m)[Number(cutRangeEl.value)];
      if (name === undefined || name === page.print.cut) return;
      tuneCut();
      setPantsCut(name, { commit: false });
    });
    cutRangeEl.addEventListener('change', () => address());
  }
  return { sync, setPantsCut, stops: () => (line ? line.stops() : []) };
}

/** The Waves as the page opens with them, their own number in it. */
const FIRST_LOOK = Object.freeze({ ...FIELD_LOOK, shape: equationOf(FIELD_LOOK.equation).shape.value });
/** What the log calls a slide of each of the three. */
const FIELD_EVENTS = { equation: 'equation', size: 'fieldSize', shape: 'fieldShape' };
/**
 * The Waves' three sliders (fields.js; his ask of Wed 30 Dec 2026, "some extra choices of layers using other differential equations"): which equation, with a stop to each, so that a slide goes through all of them and the picture is
 * another at every stop; how large its waves are; and a third number that is the equation's own, and has its name, its ends and its steps. Another equation brings that one along as it comes with it. All three are the fluid's to keep
 * (getFieldLook), and the rows show what it has.
 */
export function createFieldRows({ $, page, list, getFluid, getFidelity, getSkipLog, address, touch, syncTimeColorKey }) {
  const [equation, size, shape] = ['equation', 'fsize', 'fshape'].map((name) => ({ row: $(`print-${name}`), range: $(`${name}-range`), out: $(`${name}-out`) })), all = { equation, size, shape };
  const own = $('fshape-lab');
  if (!own || Object.values(all).some(({ row, range }) => !row || !range)) return NO_ROW;
  const line = createStopsRow({ list, ...equation, stops: $('equation-stops') });
  const getLook = () => getFluid()?.getFieldLook?.() ?? FIRST_LOOK;
  /** A number, with as many digits as a step of its slider changes. */
  function put({ range, out }, v) { range.value = String(v); out.textContent = v.toFixed(Number(range.step) < 1 ? 2 : 0); }
  function sync() {
    const here = shows(page, 'fields'), look = getLook(), { name, says, shape: its } = equationOf(look.equation);
    line.offer(here ? EQUATION_IDS : null, (id) => equationOf(id).name);
    size.row.hidden = shape.row.hidden = !here;
    if (!here) return;
    line.show(EQUATION_IDS.indexOf(look.equation), name, `${name}: ${says}`);
    equation.out.title = says;
    put(size, look.size);
    // (its ends before its number: a slider holds what it is given to the ends that it has)
    Object.assign(shape.range, { min: String(its.min), max: String(its.max), step: String(its.step) });
    put(shape, look.shape);
    own.textContent = its.name; own.title = its.says ? `${its.name}: ${its.says}` : its.name;
    shape.range.setAttribute('aria-label', its.name);
  }
  /**
   * Another look, by a hand or through the page's API: { equation?, size?, shape? }, null for one of them as the page opens with it. The rows and the address say it. Gives the one there is now.
   * (To the meters it is another picture, as another print is. And one equation may keep the colors of an assignment where another can not, which the key of "Time + Color" says.)
   */
  function setFieldLook(patch) {
    getFidelity?.()?.suppress(450);
    getFluid()?.setFieldLook?.(patch);
    sync();
    syncTimeColorKey?.();
    touch();
    return getLook();
  }

  for (const [what, { row, range }] of Object.entries(all)) {
    const tune = () => list.setPrintTuning(true, row);
    let from = null;                                     // (as in createNozzleRow, and for the log as there: one event for a slide, as the hand lets go)
    hearHand(list, range, row, tune);
    range.addEventListener('input', () => {
      if (range.disabled) return;
      tune();
      from ??= getLook()[what];
      setFieldLook({ [what]: what === 'equation' ? EQUATION_IDS[Number(range.value)] : Number(range.value) });
    });
    range.addEventListener('change', () => {
      const to = getLook()[what];
      if (from !== null && from !== to) getSkipLog()?.recordEvent?.(FIELD_EVENTS[what], { from, to });
      from = null;
      address();
    });
  }
  return { sync, setFieldLook, stops: () => (size.row.hidden ? [] : [...line.stops(), size.range, shape.range]) };
}

/** The Jets' style, Turbulence: a panel of its own under a key, with four sliders, a switch and two presets. */
export function createJetStyleRow({ $, page, list, getFluid, getSkipLog, address, touch }) {
  const jetStyleEl = $('jet-style'), jetToggle = $('jet-style-toggle'), jetPanel = $('jet-style-panel');
  if (!jetStyleEl) return NO_ROW;
  const { setPrintTuning } = list;
  const jetKick = $('jet-style-kick'), jetReset = $('jet-style-reset'), jetFresh = $('jet-fresh');
  const jetRanges = ['curl', 'speed', 'kick', 'trail'].map(key => ({
    key, range: $('jet-' + key), out: $('jet-' + key + '-out'),
  }));

  function showJetPanel(open) {
    setPrintTuning(false);
    jetToggle.setAttribute('aria-expanded', String(open));
    jetPanel.hidden = !open;
  }
  function sync() {
    const style = showsJets(page) ? getFluid()?.getJetStyle?.() : null;
    if (jetStyleEl.hidden !== !style) {
      jetStyleEl.hidden = !style;
      if (!style) showJetPanel(false);
      if (list.isOpen()) list.place();
    }
    if (!style) return;
    for (const { key, range, out } of jetRanges) {
      const value = style[key];
      if (key === 'trail') {
        range.max = String(JET_TRAILS.length - 1);
        range.value = String(JET_TRAILS.indexOf(value));
        range.setAttribute('aria-valuetext', value ? value + ' seconds' : 'No fading');
        out.textContent = value ? value + 's' : '∞';
      } else {
        range.value = String(value);
        out.textContent = value + (key === 'kick' ? '×' : '');
        if (key === 'kick') range.setAttribute('aria-valuetext', value + ' times');
      }
    }
    jetFresh.checked = style.fresh;
    jetKick.setAttribute('aria-pressed', String(Object.keys(JET_KICK).every(k => style[k] === JET_KICK[k])));
  }
  function changeJetStyle(patch, commit) {
    if (jetStyleEl.hidden) return;
    const fluid = getFluid(), from = fluid.getJetStyle();
    const to = fluid.setJetStyle(patch); // onJetStyle synchronizes every control, including presets.
    if (!to || Object.keys(from).every(k => from[k] === to[k])) return;
    getSkipLog()?.recordEvent?.('jetStyle', { from, to });
    if (commit) address(); else touch();
  }

  jetToggle.addEventListener('click', () => {
    const open = jetPanel.hidden;
    list.unroll(() => showJetPanel(open), open ? jetStyleEl : null, jetToggle);
  });
  jetKick.addEventListener('click', () => changeJetStyle('kick', true));
  jetReset.addEventListener('click', () => changeJetStyle('reset', true));
  jetFresh.addEventListener('change', () => changeJetStyle({ fresh: jetFresh.checked }, true));
  // Keep the related controls together while tuning over the picture.
  const tuneStyle = () => setPrintTuning(true, jetStyleEl);
  for (const { key, range } of jetRanges) {
    hearHand(list, range, range.parentElement, tuneStyle);
    range.addEventListener('input', () => {
      tuneStyle();
      const value = Number(range.value);
      changeJetStyle({ [key]: key === 'trail' ? JET_TRAILS[value] : value }, false);
    });
    range.addEventListener('change', () => address());
  }
  return {
    sync,
    stops: () => (jetStyleEl.hidden ? [] : [jetToggle, ...(jetPanel.hidden ? [] : [jetKick, jetReset, ...jetRanges.map(o => o.range), jetFresh])]),
  };
}

/**
 * Multiscale: the page has no box for it since Thu 10 Dec 2026, when "Time + Color" took its place in the list
 * ("replace multiscale checkbox (shoudl be fixed to off by default)"), and no address sets it. The Jets are at one
 * scale. The fluid can still be told otherwise through the page's API, for a comparison: fn.fluid.multiscale(true).
 */
export function createMultiscale({ getFluid, getSkipLog }) {
  let jetsMultiscale = MULTISCALE_DEFAULT;
  function getMultiscale() {
    const fluid = getFluid();
    return fluid && typeof fluid.getMultiscale === 'function' ? fluid.getMultiscale() === true : jetsMultiscale;
  }
  function setMultiscale(on) {
    const next = on === undefined || on === null ? MULTISCALE_DEFAULT : !(on === false || on === 0 || on === '0');
    const was = getMultiscale();
    jetsMultiscale = next;
    const fluid = getFluid();
    if (fluid && typeof fluid.setMultiscale === 'function') fluid.setMultiscale(next);
    const skipLog = getSkipLog();
    if (was !== next && skipLog) skipLog.recordEvent('multiscale', { to: next ? 'on' : 'off' });
    return next;
  }
  return { getMultiscale, setMultiscale };
}
