// tray-says.js — is the name of a tray of the catalog true of a surface that lies on it? For the full app's book (src/famous-trays.js) and Mini's (mini/catalog.js), which tell a reader of the
// screen the same names. Asked of the names that say something to count: a tiling by regular polygons, a turn, an axis, corners, and the parts that a surface has.
import { classifySignature, parseSignature } from '../../src/signature.js';

const SIDES = { Quadrilaterals: 4, Pentagons: 5, Hexagons: 6, Heptagons: 7, Octagons: 8 }, AT = { three: 3, four: 4, five: 5, six: 6 };
const NUM = { ...AT, one: 1, two: 2 };
const TURNS = { 'a half turn': 2, 'a third of a turn': 3, 'a quarter turn': 4, 'a quarter': 4, 'a fifth of a turn': 5, 'a sixth of a turn': 6, 'a seventh of a turn': 7, 'a seventh': 7, 'an eighth of a turn': 8 };
const PARTS = { handle: (s) => s.handles, funnel: (s) => s.funnels || s.halfFunnels, mirror: (s) => s.mirrors.length, crosscap: (s) => s.cross, cusp: (s) => s.orders.includes(Infinity), 'cone point': (s) => s.orders.some(Number.isFinite) };
const chi = (s) => { const [n, d] = classifySignature(s).chi; return n / d; };

/** What is wrong with the name `says` for the surface `sig`: '' where nothing is, and null where the name says nothing that can be counted. */
export function trayFault(says, sig) {
  const s = parseSignature(sig), turns = new Set([...s.orders, ...s.mirrors.flat()].filter(Number.isFinite));
  // (a surface of a tiling is made of whole triangles of that tiling's own mirrors, so many of them)
  const tiling = /^(?:(\w+)|Polygons of (\d+) sides), (\w+) at a corner$/.exec(says);
  if (tiling) {
    const n = SIDES[tiling[1]] ?? Number(tiling[2]), triangles = chi(s) / chi(parseSignature(`*2.${AT[tiling[3]]}.${n}`));
    return triangles > 0 && Math.abs(triangles - Math.round(triangles)) < 1e-9 ? '' : `it is ${triangles.toFixed(3)} triangles of that tiling`;
  }
  if (says === 'No turn') return turns.size ? 'it has a turn' : '';
  // (the corners of a polygon of mirrors, and of a pillow its cone points, as their cards have it)
  const points = [...s.orders, ...s.mirrors.flat()], corners = /^(\w+) or (\w+) corners$/.exec(says)?.slice(1).map((w) => NUM[w.toLowerCase()]);
  if (corners) return corners.includes(points.length) ? '' : `it has ${points.length}`;
  if (says === 'Two turns and a cusp') return points.length === 3 && points.filter(Number.isFinite).length === 2 ? '' : `it has ${points.join(', ')}`;
  // (a turn goes round an axis by its two ends: two cone points of the ball that the turns alone leave)
  if (says === 'One axis or none') { const ends = (s.mirrors.length || s.cross ? 2 : 1) * s.orders.length + s.mirrors.flat().length; return ends <= 2 ? '' : `it has ${ends} ends of axes`; }
  const [first, other] = says.toLowerCase().split(', with ');
  if (TURNS[first]) return turns.has(TURNS[first]) && (!other || other.split(' or ').some((t) => turns.has(TURNS[t]))) ? '' : `its turns are ${[...turns].join(', ') || 'none'}`;
  const parts = /^(\w+(?: point)?)s and (?:a |an )?(\w+?|nothing else)s?$/i.exec(says)?.slice(1).map((w) => w.toLowerCase());
  if (!parts || !PARTS[parts[0]] || !(PARTS[parts[1]] || parts[1] === 'nothing else')) return null;
  const alone = parts[1] === 'nothing else', has = Object.keys(PARTS).filter((k) => PARTS[k](s));
  return has.some((k) => parts.includes(k)) && !(alone && has.length > 1) ? '' : `it has ${has.join(', ') || 'none of them'}`;
}
