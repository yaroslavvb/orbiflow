// mine.js — what waits under 'My jets': all that was on show when something else took its place, once each. What is on show is not there.
import { PRESETS, fresh, fromLink, settle } from '../stage/model.js';

const MOST = 8;
export const read = (link) => { try { return fromLink(link); } catch { return fresh(); } };
/** The jets of a state and what stirs them, in whatever fluid and look they are. */
export const shape = ({ jets, stirs }) => JSON.stringify([jets.map((j) => settle({ ...j })), stirs].map((list) => list.map(({ id, ...rest }) => rest)));
const shapes = new Map();
export const shapeOf = (link) => shapes.get(link) ?? shapes.set(link, shape(read(link))).get(link);
const READY = new Set(Object.keys(PRESETS).map((id) => shape(fresh(id))));

/** One thing is a link that shows it as it is now, and another that shows how it began (`start`). */
export const touched = ({ link, start }) => shapeOf(link) !== shapeOf(start);
const alone = (link) => shape({ ...read(link), stirs: [] });
const light = ({ link, start }) => alone(link) === alone(start); // its jets are as they came: he only stirred them, or a link brought them

/** The same jets may be known twice, by two pages of the app or by a link to them: the one that knows an earlier beginning is right. */
const twin = (mine, one) => mine.find((x) => shapeOf(x.link) === shapeOf(one.link));

/** One more waits: before the others, but a light one behind his own; or behind them all. A ready arrangement as it comes is nobody's. Of more than
 *  eight the oldest goes, a light one if there is any. */
export function keep(mine, one, behind = false) {
  if (!read(one.link).jets.length || READY.has(shapeOf(one.link))) return mine;
  const there = twin(mine, one);
  if (there && !touched(one)) one = { ...one, start: there.start };
  const others = mine.filter((x) => x !== there), ahead = behind ? others : light(one) ? others.filter((x) => !light(x)) : [];
  const all = [...ahead, one, ...others.filter((x) => !ahead.includes(x))];
  if (all.length <= MOST) return all;
  const some = all.some(light) ? all.filter(light) : all, oldest = some.reduceRight((a, b) => (b.left < a.left ? b : a));
  return all.filter((x) => x !== oldest);
}

/** One comes on show: if it waited it waits no longer. */
export function take(mine, one) {
  const there = twin(mine, one);
  return { mine: mine.filter((x) => x !== there), start: there && !touched(one) ? there.start : one.start };
}
