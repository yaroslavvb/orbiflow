import { makeModel, sigOf, sigToken } from './model.js';
import { isStandardTriple } from './triple-domain.js';
import { drawsHypPillow } from './hyp-pillow-domain.js';
import { PAINTED, wearsPrint } from './skin-sheet.js';

export const isDiscShape = (id) => id === 'double' || id === 'triple' || id === 'hyp-pillow' || id === PAINTED.H;

// The closed shape that a surface is cut on (body-figure.js), where the page has given it one (page-body.js): while the scissors are
// on, and for good once it is cut another way than it opens with.
const figures = new WeakMap();
export const figureOf = (m) => (m?.st && figures.get(m.st)) || null;
export const giveFigure = (m, figure) => { figures.set(m.st, figure); };

// Live drawings with cuts of their own. A different pants decomposition
// can join two waist mouths on different pants: such a one has its shape from the figure it is cut on, or is bare.
// PAINTED: the page's own figure, painted (skin-sheet.js), on every surface with no drawing of its own here.
export const printedShape = (m) => figureOf(m)?.id ?? ownShape(m);
/** ... and the drawing it has as it stands, with no figure that is cut. */
export function ownShape(m) {
  if (m?.kind === 'E') {
    const k = m.euclid ? m.st.key : '2222';
    return k === 'o' ? 'torus' : k === '**' ? 'cylinder' : wearsPrint(m);
  }
  if (m?.kind === 'S') return wearsPrint(m);
  if (m?.kind !== 'H' || !m.st) return '';
  if (m.st.H === 2 && m.st.pants?.length === 2) {
    const [a, b] = m.st.pants;
    if (a[0].c === a[1].c && b[1].c === b[2].c && a[2].c === b[0].c) return 'double';
  }
  if (isStandardTriple(m)) return 'triple';
  if (drawsHypPillow(m)) return 'hyp-pillow';
  return wearsPrint(m);
}

const homes = new Map();
/** The drawing that the surface opens with: a slider may have taken it out of that one's reach (a cushion with a Length of his own is the ball with its spikes). */
export function homeShape(m) {
  if (m?.kind !== 'H' || !m.st) return ownShape(m);
  const key = sigToken(m);
  if (!homes.has(key)) homes.set(key, ownShape(makeModel(sigOf(m))));
  return homes.get(key);
}

/**
 * The eye { az, el } that a surface's closed figure opens to; null: the stage's own (round-plate.js, HOME_EYE). The bodies of oo and ooo face that one, and lay flat before it: as the cut opened one saw where it ran, and not that what
 * it parts stands out from what is behind. So they are seen from the right and a little above, as he had oo (his words of Fri 1 Jan 2027, 14:07: "it helps if it's at an angle a little bit … it helps me visualize the cut"), and their holes
 * are as open as they were. (The pillows face it too, and have no hole: seen so they lean to one side, and their cut is no plainer. All others stand turned to a side as it is)
 */
const ASLANT = Object.freeze({ az: 0.3, el: 0.42 });
export const firstEye = (m) => (/^(?:double|triple)$/.test(printedShape(m)) ? ASLANT : null);

export const movingShapes = {
  double: 'Double torus',
  triple: 'Triple torus',
  cylinder: 'Cylinder',
  'hyp-pillow': 'Pillow',
};

// A small side view of two or three holes, a cylinder and its open rim, or a pillow.
export function drawMovingShape(g, id, px, ink) {
  g.clearRect(0, 0, px, px);
  g.save();
  g.scale(px, px);
  const color = amount => 'rgb(' + ink.map(x => Math.round(x * amount)).join(',') + ')';
  const paint = g.createLinearGradient(0, 0.2, 0, 0.8);
  paint.addColorStop(0, color(305)); paint.addColorStop(1, color(154));
  g.fillStyle = paint;
  g.beginPath();
  if (id === 'double') {
    for (const x of [0.30, 0.70]) {
      g.moveTo(x + 0.25, 0.5);
      g.ellipse(x, 0.5, 0.25, 0.26, 0, 0, 2*Math.PI);
      g.moveTo(x + 0.09, 0.5);
      g.arc(x, 0.5, 0.09, 0, 2*Math.PI, true);
    }
    g.fill();
  } else if (id === 'triple') {
    // (one hole below two, as the figure stands)
    for (const [x, y] of [[0.5, 0.70], [0.28, 0.33], [0.72, 0.33]]) {
      g.moveTo(x + 0.21, y);
      g.ellipse(x, y, 0.21, 0.21, 0, 0, 2*Math.PI);
      g.moveTo(x + 0.075, y);
      g.arc(x, y, 0.075, 0, 2*Math.PI, true);
    }
    g.fill();
  } else if (id === 'hyp-pillow') {
    g.arc(0.5, 0.5, 0.34, 0, 2*Math.PI);
    g.fill();
  } else {
    g.ellipse(0.5, 0.24, 0.29, 0.13, 0, Math.PI, 2*Math.PI);
    g.ellipse(0.5, 0.76, 0.29, 0.13, 0, 0, Math.PI);
    g.fill();
    g.beginPath();
    g.ellipse(0.5, 0.24, 0.235, 0.09, 0, 0, 2*Math.PI);
    g.fillStyle = color(90); g.fill();
  }
  g.restore();
}
