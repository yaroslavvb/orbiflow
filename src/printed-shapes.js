import { isStandardTriple } from './triple-domain.js';
import { hypPillowDomain } from './hyp-pillow-domain.js';
import { PAINTED, wearsPrint } from './skin-sheet.js';

const PILLOW_KEYS = new Set(['2222', '333', '442', '632']);

export const isDiscShape = (id) => id === 'double' || id === 'triple' || id === 'hyp-pillow' || id === PAINTED.H;

// Live drawings with cuts of their own. A different pants decomposition
// can join two waist mouths on different pants. Keep Figure in that case.
// PAINTED: the page's own figure, painted (skin-sheet.js), on every surface with no drawing of its own here.
export function printedShape(m) {
  if (m?.kind === 'E') {
    const k = m.euclid ? m.st.key : '2222';
    return k === 'o' ? 'torus' : k === '**' ? 'cylinder' : PILLOW_KEYS.has(k) ? 'pillow' : wearsPrint(m);
  }
  if (m?.kind === 'S') return wearsPrint(m);
  if (m?.kind !== 'H' || !m.st) return '';
  if (m.st.H === 2 && m.st.pants?.length === 2) {
    const [a, b] = m.st.pants;
    if (a[0].c === a[1].c && b[1].c === b[2].c && a[2].c === b[0].c) return 'double';
  }
  if (isStandardTriple(m)) return 'triple';
  if (hypPillowDomain(m)) return 'hyp-pillow';
  return wearsPrint(m);
}

export const movingShapes = {
  double: 'Double torus',
  triple: 'Triple torus',
  cylinder: 'Cylinder',
  pillow: 'Pillow',
  'hyp-pillow': 'Pillow',
  [PAINTED.H]: 'Painted',
  [PAINTED.E]: 'Painted',
  [PAINTED.S]: 'Painted',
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
    for (const [x, y] of [[0.5, 0.30], [0.28, 0.67], [0.72, 0.67]]) {
      g.moveTo(x + 0.21, y);
      g.ellipse(x, y, 0.21, 0.21, 0, 0, 2*Math.PI);
      g.moveTo(x + 0.075, y);
      g.arc(x, y, 0.075, 0, 2*Math.PI, true);
    }
    g.fill();
  } else if (id === 'pillow' || id === 'hyp-pillow') {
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
