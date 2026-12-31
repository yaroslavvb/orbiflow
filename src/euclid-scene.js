// euclid-scene.js — what the pattern pane draws of a flat group near the picture's middle: every copy of its
// features, its lines and its rows.

import { mul, apply } from './hyp.js';
import { move } from './flat.js';
import { frameE, invE, modelOfEuclid } from './euclid-model.js';

export function latticeRange(m, o, R) {
  if (m.rosette) return { a0: 0, na: 0, b0: 0, nb: 0 };
  if (m.frieze) {
    const a0 = Math.round(o[0] / m.L);
    const na = Math.ceil((R + m.L) / m.L) + 1;
    return { a0, na, b0: 0, nb: 0 };
  }
  const det = m.v1[0] * m.v2[1] - m.v1[1] * m.v2[0];
  const a0 = Math.round((o[0] * m.v2[1] - o[1] * m.v2[0]) / det);
  const b0 = Math.round((m.v1[0] * o[1] - m.v1[1] * o[0]) / det);
  const na = Math.ceil((R * Math.hypot(m.v2[0], m.v2[1])) / Math.abs(det)) + 2;
  const nb = Math.ceil((R * Math.hypot(m.v1[0], m.v1[1])) / Math.abs(det)) + 2;
  return { a0, na, b0, nb };
}

// ---------------------------------------------------------------------------------------------------------------
// Scene generation (compatible with disc.js / pattern.js)

/**
 * Everything the pattern pane draws within radius R of the picture's centre (opts.reach: how far the print goes from the
 * place that it hangs on; coneR and lineR: another radius for the places and for the lines; at: another place than
 * the plane's own middle, [x, y], to go out from: euclid-chart.js, listedRound):
 *   kind:    'E'
 *   key:     canonical wallpaper/frieze key
 *   frieze:  frieze key or null
 *   cones:   [{ f, T, p, port?, corner?, order? }] — all point-feature copies (cones, corners, o-lattice)
 *   rims:    [{ f, T, p }]                         — all band-feature copies (mirrors, crosscaps, frieze ends)
 *   rows:    [{ c, s, F, p }]                      — waist rows (for handle o)
 *   corners: subset of cones where corner === true (do NOT concat onto cones again!)
 *   lines:   [{ c?, p, t, mirror?, glide?, waist?, open? }] — infinite lines in picture coordinates
 *   segs:    [[a, b], ...]                         — bounded mirror segments (frieze vertical mirrors)
 *   glides:  [{ p, t, c? }]                        — glide reflection axes in picture coordinates
 */
export function sceneEuclid(st, R = 4, opts = null) {
  const m = modelOfEuclid(st), V = st.view, Vi = invE(V), at = opts?.at || [0, 0], o = apply(Vi, [at[0], at[1], 1]);
  const coneR = Number.isFinite(opts?.coneR) && opts.coneR > R ? opts.coneR : R;
  const lineR = Number.isFinite(opts?.lineR) && opts.lineR > R ? opts.lineR : R;
  // (a copy is listed by its own place, and its figure comes from there into the picture: from no farther than half across the lattice's cell, corner to corner, which is `pad`, or than the print in hand says that it goes, opts.reach:
  // `far`. And `off` is how far a place of the cell may lie from the lattice point that the cell is walked by: 4.3 in ∗333 and 3∗3, where m.L, 2, was taken for it until Fri 25 Dec 2026. 3∗3 opened in the Quotient with a black corner
  // so, a finer part of a picture, whose list ends close by, lost a band or a stone of ∗333 and 632, and the whole picture of 22× and 22∗ did where a slider had made their cell long)
  const { v1, v2 } = m, pad = Math.max(1.5, m.L, v2 ? 0.5 * Math.max(Math.hypot(v1[0] + v2[0], v1[1] + v2[1]), Math.hypot(v1[0] - v2[0], v1[1] - v2[1])) : 0), far = Math.max(pad, opts?.reach || 0);
  const off = Math.max(0, ...m.pointSites.map((s) => Math.hypot(s.x, s.y)), ...m.bandSites.map((b) => Math.hypot(b.x, b.y) + 0.5 * b.span));
  const { a0, na, b0, nb } = latticeRange(m, o, coneR + far + off);
  const cones = [], rims = [], rows = [], corners = [], lines = [], segs = [], glides = [];
  const pushPointSite = (s, Tr, latI = 0, latJ = 0) => {
    const T = mul(V, Tr ? mul(Tr, frameE(s.x, s.y, s.ang, s.flip)) : frameE(s.x, s.y, s.ang, s.flip));
    const entry = {
      f: s.f, T, p: [T[2], T[5], 1],
      ...(m.key === 'o' ? { coset: ((latI & 1) | ((latJ & 1) << 1)) } : {}),
      ...(s.port ? { port: true } : {}), ...(s.corner ? { corner: true } : {}), ...(s.order ? { order: s.order } : {}),
    };
    cones.push(entry);
    if (s.corner) corners.push(entry);
  };

  for (let i = a0 - na; i <= a0 + na; i++) {
    for (let j = b0 - nb; j <= b0 + nb; j++) {
      const tx = i * m.v1[0] + (m.v2 ? j * m.v2[0] : 0), ty = i * m.v1[1] + (m.v2 ? j * m.v2[1] : 0);
      const Tr = move(tx, ty);
      const dOrigin = Math.hypot(tx - o[0], ty - o[1]);
      if (dOrigin <= coneR + far + off) {
        for (const s of m.pointSites) if (Math.hypot(s.x + tx - o[0], s.y + ty - o[1]) <= coneR + far) pushPointSite(s, Tr, i, j);
      }
      // (a band along a line goes as far out as a cone point does. Until Thu 31 Dec 2026 it ended at R, 9.5 units out on Riemann's sphere and the inverted plane at every zoom: at eight times the first picture of ∗× there was a plain disc over the
      // middle half of the pane)
      if (m.bandSites.length && dOrigin <= coneR + far + off) {
        for (const b of m.bandSites) {
          if (Math.hypot(b.x + tx - o[0], b.y + ty - o[1]) > coneR + far + 0.5 * b.span) continue;
          const T = mul(V, mul(Tr, frameE(b.x, b.y, b.ang, b.flip)));
          rims.push({ f: b.f, T, p: [T[2], T[5], 1], kind: b.kind });
        }
      }
    }
  }

  // Deduplicate infinite lines by (direction, signed offset) in picture space
  const addLineFamily = (specs, target, flags, preserveSign = false) => {
    const seen = new Set();
    const Vdir = (tx, ty) => {
      let dx = V[0] * tx + V[1] * ty, dy = V[3] * tx + V[4] * ty;
      const dl = Math.hypot(dx, dy) || 1;
      dx /= dl; dy /= dl;
      if (!preserveSign && (dx < -1e-9 || (Math.abs(dx) <= 1e-9 && dy < 0))) { dx = -dx; dy = -dy; }
      return [dx, dy];
    };
    for (const ln of specs) {
      if (ln.bounded) {
        // Emit finite segments per lattice shift (e.g. vertical mirrors of *ii, 2*i, *22i)
        for (let i = a0 - na; i <= a0 + na; i++) {
          const sx = ln.x + i * m.v1[0];
          if (Math.abs(sx - o[0]) > R + pad) continue;
          const a = apply(V, [sx, ln.yMin, 1]), b = apply(V, [sx, ln.yMax, 1]);
          segs.push([a, b]);
        }
        continue;
      }
      const t = Vdir(ln.tx, ln.ty), nx = -t[1], ny = t[0];
      // Find step between parallel copies from lattice translations
      const d1 = m.rosette ? 0 : Math.abs(nx * (V[0] * m.v1[0] + V[1] * m.v1[1]) + ny * (V[3] * m.v1[0] + V[4] * m.v1[1]));
      const d2 = m.rosette ? 0 : m.v2 ? Math.abs(nx * (V[0] * m.v2[0] + V[1] * m.v2[1]) + ny * (V[3] * m.v2[0] + V[4] * m.v2[1])) : 0;
      let step;
      if (d1 > 1e-7 && d2 > 1e-7) {
        // Minimal non-zero spacing of a*d1 + b*d2: ratio is always small rational (1, 1/2, 2, etc.)
        const r = Math.min(d1, d2), M = Math.max(d1, d2);
        const k = Math.round(M / r);
        step = Math.abs(M - k * r) < 1e-6 * M ? r : Math.abs(M - (k - 0.5) * r) < 1e-6 * M ? 0.5 * r : r;
      } else {
        step = Math.max(d1, d2);
      }
      const p0 = apply(V, [ln.x, ln.y, 1]);
      // (how far beside the place that is gone out from the line lies. Its own point is the nearest to that)
      const baseOff = nx * (p0[0] - at[0]) + ny * (p0[1] - at[1]), of = (off) => ({ p: [at[0] + off * nx, at[1] + off * ny, 1], t });
      if (step < 1e-7) {
        // (a rosette's line is listed wherever it is: one line through one point, and the picture may be anywhere)
        if (m.rosette || Math.abs(baseOff) <= lineR + pad) {
          const kKey = `${Math.round(t[0] * 1e4)},${Math.round(t[1] * 1e4)},${Math.round(baseOff * 1e4)}`;
          if (!seen.has(kKey)) {
            seen.add(kKey);
            const item = { ...(ln.c !== undefined ? { c: ln.c } : {}), ...of(baseOff), ...flags };
            target.push(item);
          }
        }
      } else {
        const kMin = Math.ceil((-lineR - pad - baseOff) / step);
        const kMax = Math.floor((lineR + pad - baseOff) / step);
        for (let k = kMin; k <= kMax; k++) {
          const off = baseOff + k * step;
          const kKey = `${Math.round(t[0] * 1e4)},${Math.round(t[1] * 1e4)},${Math.round(off * 1e4)}`;
          if (seen.has(kKey)) continue;
          seen.add(kKey);
          const item = { ...(ln.c !== undefined ? { c: ln.c } : {}), ...of(off), step, ...flags };
          target.push(item);
        }
      }
    }
  };

  addLineFamily(m.mirrorLines, lines, { mirror: true });
  addLineFamily(m.waistLines,  lines, { waist: true, trans: true }, true);
  addLineFamily(m.transLines, lines, { trans: true }, true);
  addLineFamily(m.openLines,   lines, { open: true });
  addLineFamily(m.glideLines,  glides, { glide: true }, true);

  if (m.rosette && !cones.length && m.pointSites.length) {
    for (const s of m.pointSites) pushPointSite(s, null);
  }

  return {
    kind: 'E',
    key: st.key,
    frieze: st.frieze || null,
    ...(m.rosette ? { rosette: { n: m.rosette.n, mirror: m.rosette.mirror, at: apply(V, [m.center[0], m.center[1], 1]) } } : {}),
    cones,
    rims,
    rows,
    corners,
    lines,
    segs,
    glides,
    cusps: [],
    ideal: [],
    tips: [],
  };
}
