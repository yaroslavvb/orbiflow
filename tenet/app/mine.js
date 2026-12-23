// mine.js — what waits under 'My jets': all that was on show when something else took its place, once each. What is on show is not there.
import { PRESETS, fresh, fromLink, settle } from '../stage/model.js';

const MOST = 8;
export const read = (link) => { try { return fromLink(link); } catch { return fresh(); } };
/** The jets of a state and what stirs them, in whatever fluid and look they are. */
export const shape = ({ jets, stirs }) => JSON.stringify([jets.map((j) => settle({ ...j })), stirs].map((list) => list.map(({ id, ...rest }) => rest)));
const shapes = new Map();
export const shapeOf = (link) => shapes.get(link) ?? shapes.set(link, shape(read(link))).get(link);
const READY = new Set(Object.keys(PRESETS).map((id) => shape(fresh(id))));

/** One thing is a link that shows it as it is now, and another that shows how it began (`start`). If another page of the app has it on show, and nobody
 *  has put it aside, it says which (`page`). */
export const touched = ({ link, start }) => shapeOf(link) !== shapeOf(start);
const alone = (link) => shape({ ...read(link), stirs: [] });
const light = ({ link, start }) => alone(link) === alone(start); // its jets are as they came: he only stirred them, or a link brought them

/** The same jets may be known twice, by two pages or by a link to them: the one that knows an earlier beginning is right, and what was put aside stays so. */
const twin = (mine, one) => mine.find((x) => shapeOf(x.link) === shapeOf(one.link));

/** One more waits: before the others, but a light one behind his own; or behind them all. A ready arrangement as it comes is nobody's. Of more than
 *  eight the oldest goes, a light one if there is any. */
export function keep(mine, one, behind = false) {
  if (!read(one.link).jets.length || READY.has(shapeOf(one.link))) return mine;
  const there = twin(mine, one);
  if (there) one = { ...one, start: touched(one) ? one.start : there.start, page: there.page && one.page };
  const others = mine.filter((x) => x !== there), ahead = behind ? others : light(one) ? others.filter((x) => !light(x)) : [];
  const all = [...ahead, one, ...others.filter((x) => !ahead.includes(x))];
  if (all.length <= MOST) return all;
  const some = all.some(light) ? all.filter(light) : all, oldest = some.reduceRight((a, b) => (b.left < a.left ? b : a));
  return all.filter((x) => x !== oldest);
}

/** A link comes over this, or another page has it on show. If he has not touched it the browser's Back has it, or that page. */
export const giveWay = (mine, one) => (one && touched(one) ? keep(mine, { ...one, left: Date.now() }) : mine);

/** What another page has written joins what waits here (`me`): what it had put aside, and what it has on show, as it shows it now. */
export function join(mine, { page, mine: theirs, shows }, me) {
  const rest = mine.filter((one) => !one.page || one.page !== page);
  return giveWay(theirs.reduceRight((all, one) => (one.page && one.page === me ? all : keep(all, one)), rest), shows);
}

/** One comes on show: if it waited it waits no longer. */
export function take(mine, one) {
  const there = twin(mine, one);
  return { mine: mine.filter((x) => x !== there), start: there && !touched(one) ? there.start : one.start };
}
