// tc-panel.js — how Time + Color's card (tc-ui.js) is written: its head with the tabs, the rows of a tab, and its foot
// with the card's one line of words. Each is HTML of a view (tc-look.js) and of what is told with it; nothing is kept here.
//
// What is told with a view, `ctx`:
//   dis                     nothing can be set here, or not yet: every key is off
//   hasSet(n), hasTime(m)   whether a count has anything to set (tc-look.js, countsOf)
//   tabs                    the tabs that the print has, of 'color', 'time' and 'coupled'
//   plainTime, plainColor   nothing is on in that half
//   plainPairs              no generator has both halves (tc-open.js, noPairs)
//   had                     under Coupled: what generators had that was no pair and went with a press, { p, t, m } by the generator (tc-ui.js, hadOf)
//   draft                   the permutations that do not fit the group yet (tc-edit.js), or null
//   shownPerms              the permutations to show, the draft's or the assignment's
//   pinned                  the generator whose name was pressed, or -1
//   noTime                  the print stands still, and there is no tab for time
//   whyNot                  what the card's line says for a moment, or ''
//   problem                 what the fluid's builder says of the assignment, or ''

import { stepHolds, tcImages, tcIsPlain } from './tc-store.js';
import { tcValidPerms } from './tc-kernel.js';
import { offsetsOpen, permId, permCycles, permCycleGroups, riseOf } from './tc-group.js';
import { genChipHtml, genIconHtml } from './gen-chip.js';
import { otherSide } from './marks.js';
import { capital } from './gen-names.js';
import { pairOf, permAt, shiftOf, shown } from './tc-look.js';
import { COLOR_COUNTS, TIME_PARTS, cutFor, doubleUnder, noColoring, plainHalf, stepsOpen } from './tc-open.js';
import { beatText, partWord, esc, fracText, timeDirSvg, wheelSvg, genLabel, setLabel, setDiagramHtml, inkCss } from './tc-marks.js';

/** A row of its own over the generators': what it chooses, and its chips. */
const rowHtml = (id, label, chips, more = '') => `<div class="tc-row${more}"><span class="tc-lab" id="${id}">${label}</span><span class="tc-chips" role="radiogroup" aria-labelledby="${id}">${chips}</span></div>`;

/**
 * The chips of one choice among `values`, `cur` the one that is on.
 * `none(v)`: the value has nothing to set on this surface, and why, in a few words. Its chip is gray and chooses
 * nothing, and a press on it is told why (so it is `aria-disabled`, which still hears a press, and not `disabled`,
 * which a finger cannot reach). The one that is on stays a key.
 * `mark(v)`: a drawing in place of the text, where it gives one, and `part(v)`: a part of the period in front of the swatch. With either a
 * reader of the screen is told the title. `cls`: the class that they have their look by. `gone`: a value whose chip is there no more, and its
 * place in front of the others is kept. `room`: values that are not on offer now and may be after another press, whose places are kept behind.
 */
function chipsHtml({ act, gen = -1, values, cur, text, title, disabled, part = null, swatch = null, none = null, mark = null, cls = 'tc-chip', gone = null, room = [] }) {
  const has = values.includes(cur);   // (the Tab key stops at the chip that is on; where none is, at the first)
  const face = (v) => {
    const drawn = mark ? mark(v) : '', ink = swatch && !drawn ? swatch(v) : '', first = part ? part(v) : '';
    return `${first ? `<span class="tc-part">${esc(first)}</span>` : ''}${ink ? `<i class="tc-sw" style="background:${ink}"></i>` : ''}${drawn || esc(text(v))}`;
  };
  const place = (v) => `<span class="${cls} tc-gone" aria-hidden="true">${face(v)}</span>`;
  return (gone === null ? '' : place(gone)) + values.map((v, vi) => {
    const why = none && !disabled && v !== cur ? none(v) : '';
    return `<button type="button" class="${cls}" role="radio" aria-checked="${v === cur}" tabindex="${v === cur || (!has && !vi) ? 0 : -1}" data-act="${act}"${gen >= 0 ? ` data-gen="${gen}"` : ''} data-val="${v}"${disabled ? ' disabled' : ''}${why ? ' aria-disabled="true" data-none="1"' : ''} title="${esc(why || title(v))}"${mark || part ? ` aria-label="${esc(title(v))}"` : ''}>${face(v)}</button>`;
  }).join('') + room.map(place).join('');
}

/** Into how many parts the period is cut. */
function partsRow(v, { dis, hasTime }) {
  const m = v.m, list = dis || !v.parts.length ? TIME_PARTS : v.parts, turned = v.rev.some(Boolean);
  // (his notes of Sun 20 Dec 2026, 09:00 and 11:52: the known-reversals row is gone; the way time runs is chosen in each generator's own row below)
  return rowHtml('tc-m-lab', 'Period ÷', chipsHtml({
    act: 'm', values: list.includes(m) ? list : list.concat([m]).sort((x, y) => x - y), cur: m, text: String, title: (x) => `Offsets in ${partWord(x)} of the period`, disabled: dis,
    none: (x) => (hasTime(x) ? '' : turned ? `No offsets in ${partWord(x)} of the period under this reversal` : `No offsets in ${partWord(x)} of the period on this surface`),
  }));
}

/** How many colours, one count for all of the card. `none`: what is gray, and why (chipsHtml). */
const countRow = (v, disabled, none) => rowHtml('tc-n-lab', 'Colors', chipsHtml({ act: 'n', values: COLOR_COUNTS, cur: v.n, text: String, title: (x) => `${x} colors`, disabled, none }));
/** Under Color: the counts that some generator has an offset in, or a permutation. */
const colorsRow = (v, { dis, hasSet }) => countRow(v, dis, (x) => {
  // (an odd count on mirrors can have a permutation, but never a nonzero offset)
  if (v.empty.includes(x)) return `No coloring of this surface in ${x} colors`;
  return !v.a.generic && !hasSet(x) ? `No offsets in ${x} colors` : '';
});

/** Which set of generators, where the surface has more than one. */
function setsRow(v, dis) {
  if (v.sets.length < 2) return '';
  return rowHtml('tc-sets-lab', 'Generators', v.sets.map((s, i) => {
    const text = setLabel(s);
    return `<button type="button" class="tc-chip tc-setchip" role="radio" aria-checked="${i === v.set}" tabindex="${i === v.set ? 0 : -1}" data-act="set" data-val="${i}"${dis ? ' disabled' : ''} aria-label="${esc(text)}" title="${esc(text + (i ? ' (minimal set)' : ' (standard set)'))}">${setDiagramHtml(s, v.setNames && v.setNames[i])}</button>`;
  }).join(''), ' tc-sets');
}

// ---- a generator's row: what it adds to the row's class, what follows the generator's name in it, and a mark behind the word for what it is

/**
 * Which way the generator's time runs, on or back: one choice of two, and both are in sight. Back is gray, and says why,
 * where no map of the group turns the generator's time round, and where the step of Coupled is not its own way back (tc-store.js, stepHolds).
 * (Until his note of Sat 26 Dec 2026, 11:08, "The 'infinity infinity' is not allowing me the time backward flow", one key
 *  stood here, a switch that drew the way that was on. A lone ▶ beside the offsets reads as "play", and ◀ came into sight
 *  only after a press.
 *  The two look as chips look and are none, `tc-dir` alone: a chip of a generator's row is an offset on offer, and the
 *  checks and the tools that count a row's chips go by that.)
 */
function waysHtml(v, i, name, dis) {
  const ways = chipsHtml({
    act: 'dir', gen: i, cls: 'tc-dir', values: [0, 1], cur: v.rev[i], mark: timeDirSvg, disabled: dis,
    title: (back) => `${name}: time runs ${back ? 'backwards' : 'forwards'}`,
    none: (back) => (!back ? '' : !v.canTurn[i] ? `No time reversal for ${name} on this surface` : stepHolds(v.n, v.step, true) ? '' : `Not with Advance ${beatText(v.n, v.step)}`),
  });
  return `<span class="tc-ways" role="radiogroup" aria-label="The way time runs for ${esc(name)}">${ways}</span>`;
}

/** Under Time: the way the generator's time runs, and its offset. */
function timeRow(v, i, name, { dis }) {
  const m = v.m, openVals = !dis ? offsetsOpen(v.trows, v.k, m, i) : [0], most = dis ? 1 : v.most(m)[i], room = Array.from({ length: most }, (_, x) => (x * m) / most).filter((x) => !openVals.includes(x)), all = openVals.length + room.length;
  const say = (x) => (v.rev[i] ? (x ? `${name}: backwards, ${fracText(x, m)} of a period later` : `${name}: backwards`) : (x ? `${name}: ${fracText(x, m)} of a period later` : `${name}: at the same time`));
  const chips = chipsHtml({ act: 'time', gen: i, values: openVals, cur: v.a.m === m ? (v.a.time[i] || 0) % m : 0, text: (x) => fracText(x, m), title: say, disabled: dis || openVals.length < 2, room });
  // (more than four offsets stand on a line of their own, under the name and the two ways: beside
  //  them they left what the generator is no room, and the word ran under the keys. Four do so where the
  //  card is at its narrow width, which is everywhere but on a phone: page.css.
  //  A row has the room of the most that it can be offered whichever way time runs, `most` of the view: a press on ◀ turns the generators above along that the group ties to it, and until Tue 29 Dec 2026 their new offsets
  //  pushed the pressed key down from under the hand, by 72 px on ∗333 with the period in four and by 180 in twelve)
  return [` tc-gen-time${all > 4 ? ' tc-gen-many' : all === 4 ? ' tc-gen-four' : ''}`, `${waysHtml(v, i, name, dis)}<span class="tc-chips" role="radiogroup" aria-label="The offset in time of ${esc(name)}">${chips}</span>`];
}

/** Under Color: by how many colours the generator moves each on. */
function colorRow(v, i, name, { dis }) {
  const n = v.n, openVals = !dis ? offsetsOpen(v.rows, v.k, n, i) : [0];
  const chips = chipsHtml({
    act: 'col', gen: i, values: openVals, cur: v.a.n === n ? (v.a.col[i] || 0) % n : 0, disabled: dis || openVals.length < 2, swatch: (x) => inkCss(n, x),
    text: (x) => (x ? '+' + x : '0'), title: (x) => (x ? `${name}: every color ${x} on` : `${name}: every color stays`),
  });
  return ['', `<span class="tc-chips" role="radiogroup" aria-label="The color offset of ${esc(name)}">${chips}</span>`];
}

/** Under Color with "Any permutation" on: the generator's permutation of the colours. */
function permRow(v, i, name, { dis, shownPerms }) {
  const n = v.n;
  return [' tc-gen-perm', permStripHtml(i, permAt(shownPerms, i, n), !dis ? tcValidPerms(v.base, v.set, n, i) : [permId(n)], n, name, dis)];
}

/**
 * Compact horizontal strip of valid permutations for one generator: cycles written in colours instead of numbers
 * (his notes of Mon 14 Dec 2026, 15:11 & 20:56: "a compact selector which gives me a list of valid permutations ...
 * scroll through them horizontally ... use the cycle notation, but instead of numbers, use colors").
 */
function permStripHtml(gen, curP, valid, n, name, dis) {
  const curKey = curP.join('.');
  const list = valid.length ? (valid.some((q) => q.join('.') === curKey) ? valid : [valid[0], curP, ...valid.slice(1)]) : [curP];
  const off = dis || list.length < 2;
  const chips = list.map((q) => {
    const valKey = q.join('.'), on = valKey === curKey, cycText = permCycles(q);
    return `<button type="button" class="tc-chip tc-pchip" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-act="perm" data-gen="${gen}" data-val="${valKey}"${off ? ' disabled' : ''} title="${esc(name + ': ' + cycText)}" aria-label="${esc(name + ': ' + cycText)}">${cyclesHtml(q)}</button>`;
  }).join('');
  return `<div class="tc-perm-strip" role="radiogroup" data-gen="${gen}" aria-label="The permutation of ${esc(name)}">${chips}</div>`;
}
/** A permutation of the colours as its cycles, each colour a dot; "e" where all of them stay. */
function cyclesHtml(q) {
  const cycs = permCycleGroups(q);
  return cycs.length
    ? cycs.map((cyc) => `<span class="tc-pcyc"><span class="tc-ppar" aria-hidden="true">(</span>${cyc.map((c) => `<i class="tc-pdot" style="background:${inkCss(q.length, c)}"></i>`).join('')}<span class="tc-ppar" aria-hidden="true">)</span></span>`).join('')
    : '<span class="tc-pid" aria-hidden="true">e</span>';
}

/**
 * Under Coupled: a chip is one number that says both halves, `j` colours on and as many of the n parts of the period later. A pair that is one law with a smaller one while Advance is on stands in its place, gray.
 * What the two other tabs have made of a generator that is no such pair is one chip more, the first, as it is (the value -1). It goes with the press on another one, and its place stays: the keys stand at the right,
 * and none of them goes from under the hand.
 */
function pairRow(v, i, name, { dis, had }) {
  const { n } = v, cur = pairOf(v, i), open = dis ? [0] : pairsOpen(v, i), values = open.includes(cur) ? open : [cur, ...open];
  const odd = cur < 0 ? { ...tcImages(v.a, v.k)[i], m: v.a.m } : had?.get(i), gone = odd && cur >= 0, room = values.length + (gone ? 1 : 0);
  const part = (j) => (j < 0 ? fracText(odd.t, odd.m) : j ? fracText(j, n) : ''), on = (j) => (j < 0 ? odd.p[0] : j), back = v.rev[i] ? 'backwards, ' : '';
  const chips = chipsHtml({
    act: 'pair', gen: i, values, cur, gone: gone ? -1 : null, disabled: dis || values.length < 2, part, swatch: (j) => inkCss(n, on(j)), mark: (j) => (j < 0 && shiftOf(odd.p) < 0 ? cyclesHtml(odd.p) : ''), text: (j) => (on(j) ? '+' + on(j) : '0'),
    title: (j) => `${name}: ${back}${j < 0 ? 'as Color and Time have it' : j ? `${part(j)} of a period later, every color ${j} on` : `${back ? '' : 'at the same time, '}every color stays`}`,
    none: (j) => {
      const same = doubleUnder(n, v.step, j, open);
      if (same !== j) return `The same as ${same ? `${part(same)} +${same}` : 0} under Advance`;
      return cutFor(v, [j]) ? '' : 'Not with the offsets under Time';
    },
  });
  return [` tc-gen-pair${odd && room === 4 ? ' tc-gen-four tc-gen-stack' : room > 3 ? ' tc-gen-many' : room === 3 ? ' tc-gen-four' : ''}`, `<span class="tc-chips" role="radiogroup" aria-label="The offset of ${esc(name)} in time and color">${chips}</span>`, v.rev[i] ? timeDirSvg(1) : ''];
}
/** The pairs that the group leaves generator `i`: what it can have of the colours and, where some generator turns time round, of the period as well. */
function pairsOpen(v, i) {
  const colors = offsetsOpen(v.rows, v.k, v.n, i);
  if (!v.rev.some(Boolean)) return colors;
  const times = offsetsOpen(v.trows, v.k, v.n, i);
  return colors.filter((j) => times.includes(j));
}

/** The mark of generator i in its row: of a turn the one that is lit over the picture (tc-over.js), the screw that what the row says makes of it, for the way that the generator goes. */
function iconOf(v, i, { shownPerms, noTime }) {
  const { icon } = shown(v, i), { order, angle } = v.gens[i].what, value = tcImages(v.a, v.k)[i], m = icon.shape === 'mark' ? riseOf(order, shownPerms ? { ...value, p: permAt(shownPerms, i, v.n) } : value, v.a.m, noTime) : 0;
  return m ? { ...icon, m: angle < 0 ? otherSide(order, m) : m } : icon;
}

/** The generators, a row to each. */
function gensHtml(v, which, ctx) {
  const time = which === 'time', pair = which === 'coupled', row = time ? timeRow : pair ? pairRow : v.a.generic ? permRow : colorRow;
  return `<div class="tc-gens${time ? ' tc-gens-time' : pair ? ' tc-gens-pair' : ''}"${time ? ` data-m="${v.m}"` : ''} role="group" aria-label="The generators">` + v.gens.map((g, i) => {
    // (the generator's one chip, gen-chip.js: its mark and its name, as Play's list and Reload's show it; then what
    //  it is in a word or three, on every row, as before: a hand and the checks find a row by it. One that belongs to no
    //  feature is called by that word itself: it has its mark alone, and its number after the word)
    const nm = { ...shown(v, i), icon: iconOf(v, i, ctx) }, name = nm.label, own = nm.ends.length > 0, lab = genLabel(g.what) + (own || !nm.n ? '' : ' ' + nm.n), [more, body, mark = ''] = row(v, i, name, ctx);
    const chip = own ? genChipHtml(nm) : `<span class="gen-chip">${genIconHtml(nm.icon)}</span>`;
    const head = `<span class="tc-name" title="${esc((own ? name + ': ' + lab : capital(lab)) + ' · right-click to centre')}">${chip}</span><span class="tc-what">${esc(lab)}${mark}</span>`;
    return `<div class="tc-gen${i === ctx.pinned ? ' pinned' : ''}${more}" data-gen="${i}">${head}${body}</div>`;
  }).join('') + `</div>`;
}

/** The box that gives each generator a permutation of its own. It cannot be put down where a surface has no offset at all. */
function anyBoxHtml(v, dis) {
  const onlyPerms = !dis && v.a.generic && !v.turn;
  return `<label class="tc-any"><input type="checkbox" id="tc-generic" data-act="generic"${v.a.generic ? ' checked' : ''}${dis || onlyPerms ? ' disabled' : ''}${onlyPerms ? ' title="No offsets here"' : ''}><span>Any permutation</span></label>`;
}

// ---- Coupled: what time does by itself, over the generators' rows

/** The counts here: all of them, for what time does by itself asks nothing of the group. Where a generator turns time round no step goes with an odd one (tc-store.js, stepHolds), which is open then where some generator has an offset in it. */
const beatColorsRow = (v, { dis, hasSet }) => countRow(v, dis, (x) => (v.rev.some(Boolean) && x % 2 && !hasSet(x) ? 'Not with time reversal' : ''));
/**
 * Advance, his own word: "advancing by half a period, also rotates the colors" (Mon 28 Dec 2026, 18:27). A beat later every colour is as many on as its chip says, and its wheel is the period, beat by beat.
 * (It is no `tc-gen`: no generator is in it, and nothing is lit over the picture from it.)
 */
function advanceRow(v, { dis }) {
  const { n, step } = v, open = stepsOpen(n), turned = v.rev.some(Boolean);
  // (a press here puts the box of "Any permutation" down. On a surface that takes no offset of colours nothing would bring his permutations back)
  const held = v.a.generic && !v.turn && !noColoring(v.a);
  const chips = chipsHtml({   // (a step that only an address says is one chip more, the first)
    act: 'step', values: open.includes(step) ? open : [step, ...open], cur: step, disabled: dis, part: (s) => (s ? beatText(n, s) : ''), swatch: (s) => inkCss(n, s), text: (s) => (s ? '+' + s : '0'),
    title: (s) => (s ? `${beatText(n, s)} of a period later: every color ${s} on` : 'Time moves no color'),
    none: (s) => (!stepHolds(n, s, turned) ? 'Not with time reversal' : held ? 'Not with Any permutation' : ''),
  });
  return `<div class="tc-adv"><span class="tc-name">${wheelSvg(n, step, (c) => inkCss(n, c))}<b id="tc-adv-lab">Advance</b></span><span class="tc-chips" role="radiogroup" aria-labelledby="tc-adv-lab">${chips}</span></div>`;
}

/**
 * The body of one tab, 'color', 'time' or 'coupled', as `html`; and what the foot goes by: `plainHere`, nothing is on in what it shows;
 * `waits`, a draft is up; `half`, what the card says of a half with nothing on (tc-open.js, plainHalf), or null; `bare`,
 * that is all there is of it.
 */
export function panelHtml(v, which, ctx) {
  if (which === 'coupled') return { html: beatColorsRow(v, ctx) + advanceRow(v, ctx) + (v.turn ? gensHtml(v, which, ctx) : ''), half: null, bare: false, plainHere: ctx.plainTime && ctx.plainColor && !v.step, waits: !!ctx.draft };
  const time = which === 'time', plainHere = time ? ctx.plainTime : ctx.plainColor, waits = !time && !!ctx.draft;
  const half = ctx.dis || !plainHere || waits ? null : plainHalf(which, { ...v, here: time ? ctx.hasTime(v.m) : ctx.hasSet(v.n), generic: v.a.generic });
  const bare = !!half && half.bare;
  const html = bare ? '' : (time ? partsRow(v, ctx) : colorsRow(v, ctx)) + setsRow(v, ctx.dis) + gensHtml(v, which, ctx) + (time ? '' : anyBoxHtml(v, ctx.dis));
  return { html, half, bare, plainHere, waits };
}

/** The print's tabs, each with a dot while something is on in it, and the key that shuts the card. */
function headHtml(v, tab, { tabs, plainColor, plainTime, plainPairs }) {
  const has = { color: !plainColor, time: !plainTime, coupled: v.step > 0 || !plainPairs }, told = ['', 'Color', 'Color or time', 'Color, time, or both'][tabs.length];
  return `<div class="tc-head"><div class="tc-tabs" data-tabs="${tabs.length}" role="tablist" aria-label="${told}">`
    + tabs.map((which) => `<button type="button" class="tc-tab" role="tab" id="tc-tab-${which}" data-act="tab" data-tab="${which}" aria-selected="${tab === which}" aria-controls="tc-panel" tabindex="${tab === which ? 0 : -1}">${capital(which)}${has[which] ? '<i class="tc-on" aria-hidden="true"></i>' : ''}</button>`).join('') + `</div>`
    + `<button class="btn-icon tc-shut" type="button" id="tc-close" data-act="close" aria-label="Close"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg></button></div>`;
}

/**
 * What the card has to say: why nothing can be set; a gray count's reason; a draft's trouble, or the fluid's.
 * (No "Index N: ..." footer line: his note of Mon 14 Dec 2026, 21:11, "get rid of the group row and the text below that says index something".)
 */
function noteOf(v, tab, { half, bare }, { draft, whyNot, problem }) {
  let note = '', tone = '';
  if (v.wait) note = 'One moment: the Jets are getting ready.';
  else if (v.off) { note = v.off; tone = 'warn'; }
  else if (bare) note = half.note;
  else if (whyNot) note = whyNot + '.';   // (a gray count was pressed: why it is gray, for a moment)
  else if (draft && tab === 'color') { note = 'Not on the picture yet: ' + draft.bad + '.'; tone = 'warn'; }
  else if (problem && !tcIsPlain(v.a)) { note = problem; tone = 'warn'; }
  else if (half) note = half.note;
  return { note, tone };
}

const CLEARED = { color: 'No coloring', time: 'No offsets in time, no reversal', coupled: 'No offsets, no coloring' };
/** The whole card, with `tab` in front. */
export function cardHtml(v, tab, ctx) {
  const panel = panelHtml(v, tab, ctx), { note, tone } = noteOf(v, tab, panel, ctx);
  const clear = `<button type="button" class="tc-key" data-act="none"${panel.plainHere && !panel.waits && !(tab !== 'time' && v.a.generic && v.turn) ? ' disabled' : ''} title="${CLEARED[tab]}">Clear</button>`;
  return headHtml(v, tab, ctx)
    + `<div class="tc-panel" id="tc-panel" role="tabpanel" aria-labelledby="tc-tab-${tab}">${panel.html}</div>`
    + `<div class="tc-foot"><p class="tc-note${tone ? ' ' + tone : ''}" id="tc-note" role="status">${esc(note)}</p>${panel.bare ? '' : clear}</div>`;
}
