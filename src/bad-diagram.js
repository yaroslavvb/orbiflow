// bad-diagram.js — the pattern's pane for a bad orbifold (bad.js). Nothing covers it, so the pane shows why: the sheets
// that close up round one feature lie side by side from pole to pole, and at the other they do not (disc-paint-sphere.js).
//
// Places are in [-1, 1] × [-1, 1], y up, the middle at (0, 0).

const TOP = 0.56, FOOT = -0.56;                        // the two poles
const SPREAD = Math.min(1.15, Math.PI * 0.42);         // how far out the fan of sheets reaches, to either side

/** The edge of a sheet, from the pole at the top to the one at the foot: the larger its angle, the further out it bulges. */
function edgeAt(ang) {
  const pts = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16, y = TOP - (TOP - FOOT) * t, w = Math.sin(Math.PI * t) * 0.72;
    pts.push([w * Math.sin(ang), y + 0.08 * w * (1 - Math.cos(ang))]);
  }
  return pts;
}

/** The angles at the two poles in words, and how many times too much the sheets are at the foot (0 where a cusp is). q: 1 for a smooth pole. */
function anglesOf(mirrored, p, q) {
  if (p === Infinity) return { top: mirrored ? 'ideal mirror ∗∞ (angle 0)' : 'single cusp ∞ (angle 0)', foot: 'no second feature to balance holonomy', ratio: 0 };
  if (q === Infinity) {
    return mirrored
      ? { top: `${2 * p} × (π/${p}) = 2π (closes)`, foot: 'ideal corner ∗∞ (cannot close finitely)', ratio: 0 }
      : { top: `${p} × (2π/${p}) = 2π (closes)`, foot: 'cusp ∞ (cannot close finitely)', ratio: 0 };
  }
  // (a seventh of a turn is no whole number of degrees: the angles are told by π, and a sum that is rounded says so)
  const sum = (360 * p) / q, deg = Math.round(sum), is = deg === sum ? '=' : '≈';
  return mirrored
    ? { top: `${2 * p} × (π/${p}) = 360° (closes)`, foot: q === 1 ? `${2 * p} sheets vs 2-sheet mirror (${deg}° ≠ 360°)` : `${2 * p} × (π/${q}) ${is} ${deg}° ≠ 360° (needs ${2 * q} sheets)`, ratio: p / q }
    : { top: `${p} × (2π/${p}) = 360° (closes)`, foot: q === 1 ? `${p} sheets at smooth pole (${deg}° ≠ 360°)` : `${p} × (2π/${q}) ${is} ${deg}° ≠ 360° (needs ${q} sheets)`, ratio: p / q };
}

export function badDiagram(st) {
  const spec = st.spec, mirrored = spec.mirrors.length > 0;
  const [p, q = 1] = mirrored ? spec.mirrors[0] : spec.orders;

  // (no more than ten sheets are drawn, so that an order of 99 is a fan that can be read; the labels say the order)
  const most = p === Infinity ? 5 : p, n = mirrored ? 2 * Math.min(most, 5) : Math.min(most, 8);
  const wedges = [], mirrorWalls = mirrored ? [{ pts: edgeAt(-SPREAD) }, { pts: edgeAt(SPREAD) }] : [];
  for (let i = 0; i < n; i++) {
    const a = -SPREAD + (2 * SPREAD * i) / n, b = -SPREAD + (2 * SPREAD * (i + 1)) / n;
    wedges.push({ pts: [...edgeAt(a), ...edgeAt(b).reverse()] });
  }

  const angles = anglesOf(mirrored, p, q);
  return {
    kind: 'B',
    title: `${spec.title} — Bad Orbifold`,
    subtitle: `χ = ${spec.chiText} · Thurston non-geometric`,
    caption: 'Bad orbifold (Thurston): no universal-cover tiling exists on S², E², or H². Open Surface to inspect the 3D orbifold.',
    mirror: mirrored,
    topPole: { x: 0, y: TOP, label: angles.top },
    botPole: { x: 0, y: FOOT, label: angles.foot },
    wedges,
    mirrorWalls,
    collisionArc: {
      cx: 0, cy: FOOT, r: 0.22, startAngle: -Math.PI * 0.15, endAngle: Math.PI * (0.15 + Math.min(1.6, Math.max(0.5, angles.ratio || 1.2))),
      ratio: angles.ratio, label: angles.foot,
    },
    tries: spec.tries.slice(),
  };
}
