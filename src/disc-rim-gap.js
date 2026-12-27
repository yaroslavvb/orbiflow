// The normal 32-square view cannot resolve a three-pixel band at the
// circumference. Pack two opposite 32 x 16 CSS-pixel strips into an
// additional 32-square look. Rows run from the outside in, at both ends.
// No image leaves the page. Distances below are in CSS pixels.
const SIDE = 32, HEIGHT = 16, OUT = 3;
/** Where the middle of a round chart's mask stands (fidelity-math.js, discMaskOf), in parts of the canvas: from the left and from the top. (It is here because the card's own look at the rim, chain-gl-probe.js, reads this file, and no painter is to load the meter.) */
export const middleOf = (mask) => [(mask?.[3] ?? 0.5) + (mask?.[4] || 0), 0.5 + (mask?.[5] || 0)];
export function rimRegion(mask, radius, generation, source) {
  if (!(radius >= 140 && radius <= 8192 && mask?.[0] > 0 && mask[1] > 0)) return null;
  // Do not inspect cropped edges or the limb of a sphere.
  const [cx, cy] = middleOf(mask), margin = 1 + OUT / radius;
  if (mask[2] !== 1 || mask[0] * margin >= Math.min(cx, 1 - cx) || mask[1] * margin >= Math.min(cy, 1 - cy)) return null;
  return { cx, cy, rx: mask[0], ry: mask[1], radius, generation, source };
}

// Interior of the top or bottom arc in a top-down picture. Round to
// backing pixels on both paths so that they sample the same band.
// (foot: where the lower one begins. It is the upper one's mirror image about the picture's middle.)
export function rimRects(r, w, h) {
  const cx = r.cx ?? 0.5, cy = r.cy ?? 0.5, halfWidth = 16 * r.rx / r.radius;
  const x = Math.round(w * (cx - halfWidth)), right = Math.round(w * (cx + halfWidth));
  const y = Math.round(h * (cy - r.ry * (1 + OUT / r.radius)));
  const end = Math.round(h * (cy - r.ry * (1 - (HEIGHT - OUT) / r.radius)));
  return { x, y, w: right - x, h: end - y, foot: Math.round(2 * cy * h) - end };
}

// Use the same ground and order as the main canvas probe. Exclude the
// intentional one-pixel outline from the measurement below.
export function paintRim(ctx, region, ground, base, marks) {
  ctx.save();
  try {
    ctx.fillStyle = ground;
    ctx.fillRect(0, 0, SIDE, SIDE);
    for (const canvas of [base, marks]) {
      const { width, height } = canvas;
      const { x, y, w, h, foot } = rimRects(region, width, height);
      ctx.drawImage(canvas, x, y, w, h, 0, 0, SIDE, HEIGHT);
      ctx.save();
      try {
        ctx.translate(0, SIDE + HEIGHT); ctx.scale(1, -1);
        ctx.drawImage(canvas, x, foot, w, h, 0, HEIGHT, SIDE, HEIGHT);
      } finally { ctx.restore(); }
    }
  } finally { ctx.restore(); }
}

const median = values => values.sort((a, b) => a - b)[values.length >> 1];
const full = rgba => rgba?.length === SIDE * SIDE * 4;
function groundOf(bytes) {
  // Two rows outside the outline. Ignore transparent or contaminated samples.
  const out = [];
  for (let i = 0; i < SIDE * 2; i++) {
    const p = 4 * i;
    if (bytes[p + 3] >= 250) out.push(p);
  }
  if (out.length < SIDE) return null;
  return [0,1,2].map(c => median(out.map(p => bytes[p + c])));
}

function gaps(bytes, ground, radius) {
  const gap = [];
  for (let arc = 0; arc < 2; arc++) {
    for (let x = 0; x < SIDE; x += 2) {
      const bend = radius - Math.sqrt(radius * radius - (x + 1 - SIDE / 2) ** 2);
      let first = null;
      for (let y = OUT + 1; y < HEIGHT; y++) {
        const d = y - OUT + 0.5 - bend;
        if (d < 1.1) continue;
        const p = ((arc * HEIGHT + y) * SIDE + x) * 4;
        // A missing or translucent read is not an empty opaque band.
        if (bytes[p + 3] < 245 || bytes[p + 7] < 245) break;
        let contrast = 0;
        for (const q of [p, p + 4]) {
          for (let c = 0; c < 3; c++) contrast = Math.max(contrast, Math.abs(bytes[q + c] - ground[c]));
        }
        if (contrast >= 14) { first = d - 0.5; break; }
      }
      gap.push(first);
    }
  }
  return gap;
}

export function createDiscRimTracker() {
  let ref = null;
  const same = (a, b) => a && b && a.generation === b.generation && a.source === b.source &&
    a.cx === b.cx && a.cy === b.cy && Math.abs(a.radius - b.radius) < 0.01 && Math.abs(a.rx - b.rx) < 1e-6 && Math.abs(a.ry - b.ry) < 1e-6;
  function reference(bytes, r, t) {
    if (!r || !full(bytes) || !Number.isFinite(t) || (ref && t < ref.t)) return;
    const ground = groundOf(bytes);
    ref = ground ? { r, t, ground, gaps: gaps(bytes, ground, r.radius) } : null;
  }
  function ready(r, t) {
    return !!ref && same(r, ref.r) && t >= ref.t && t - ref.t <= 30_000;
  }
  function measure(bytes, r, t) {
    if (!full(bytes) || !ready(r, t)) return null;
    const now = gaps(bytes, ref.ground, r.radius);
    const before = [], after = [], lost = [0,0];
    for (let i = 0; i < now.length; i++) {
      const a = ref.gaps[i], b = now[i];
      // Empty arcs and missing reads cannot establish a change.
      if (a === null || b === null || a > 2) continue;
      before.push(a); after.push(b);
      if (b - a >= 2 - 1e-6) lost[i >> 4]++;
    }
    const changed = lost[0] + lost[1];
    if (changed < 21 || Math.min(...lost) < 8) return null;
    return { restGapPx: +median(before).toFixed(2), gapPx: +median(after).toFixed(2),
      samples: now.length, arcFraction: changed / now.length };
  }
  return { reference, ready, measure };
}
