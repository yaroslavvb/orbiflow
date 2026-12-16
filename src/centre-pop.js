// centre-pop.js — Special-points popover for long-press / right-click on Reload (#reset2).
// Lists Origin + all distinct special points of the current surface across H/E/S so selecting any item centres the pattern cleanly on it.

import { featuresOf, orderText } from './model.js';
import { conePoint } from './tree.js';
import { apply, footOn, horoFoot, slide, ORIGIN } from './hyp.js';
import { marked, markPath } from './marks.js';
import { dismissOutside, outsideOf, placeUnderBar, watchBar } from './float-place.js';

const NS = 'http://www.w3.org/2000/svg';
const SUB = '₀₁₂₃₄₅₆₇₈₉';
const subNum = (n) => String(n).split('').map((d) => SUB[Number(d)] || d).join('');

/**
 * Enumerate the Origin plus all distinct special points of model `m` across H / E / S:
 * cones, mirror corners (including crown corners), cusps ∞, handle ports (o⁻/o⁺), funnels, half-funnels, mirrors, crosscaps.
 */
export function specialPointsOf(m) {
  const out = [{ id: 'origin', kind: 'origin', label: 'Origin', title: 'Canonical centre', color: null, order: 0 }];
  if (!m || m.kind === 'B') return out;
  const feats = featuresOf(m);
  const corners = (m.kind === 'H' && m.st && m.st.corners) || [];
  const crownCornerCounts = new Map();
  for (const feat of feats) {
    if (feat.kind !== 'crown' || !Array.isArray(feat.corners)) continue;
    for (const ci of feat.corners) {
      const ord = corners[ci];
      crownCornerCounts.set(ord, (crownCornerCounts.get(ord) || 0) + 1);
    }
  }
  const crownSeen = new Map();
  for (const feat of feats) {
    if (!feat || feat.kind === 'sphere') continue;
    if (feat.kind === 'end') continue;
    if (feat.kind === 'crown' && Array.isArray(feat.corners) && feat.corners.length) {
      for (let j = 0; j < feat.corners.length; j++) {
        const ci = feat.corners[j];
        const ord = corners[ci] ?? (feat.orders ? feat.orders[j] : undefined);
        const dup = (crownCornerCounts.get(ord) || 0) > 1;
        const n = (crownSeen.get(ord) || 0) + 1;
        crownSeen.set(ord, n);
        const label = '∗' + orderText(ord) + (dup ? subNum(n) : '');
        out.push({
          id: 'k' + ci,
          kind: ord === Infinity ? 'ideal-corner' : 'corner',
          k: ci,
          order: ord,
          label,
          title: ord === Infinity ? `Ideal mirror corner ${label}` : `Mirror corner ${label}`,
          color: feat.color || null,
        });
      }
      continue;
    }
    const base = {
      id: feat.key,
      kind: feat.kind,
      label: feat.name,
      color: feat.color || null,
      order: feat.order,
    };
    if (feat.kind === 'cone') {
      out.push({ ...base, f: feat.end?.f ?? feat.i, title: `Cone point ${feat.name}` });
    } else if (feat.kind === 'corner' || feat.kind === 'ideal-corner') {
      out.push({
        ...base,
        f: feat.i,
        k: feat.end?.k,
        title: feat.kind === 'ideal-corner' ? `Ideal corner ${feat.name}` : `Mirror corner ${feat.name}`,
      });
    } else if (feat.kind === 'cusp') {
      out.push({ ...base, f: feat.end?.f ?? feat.i, title: `Cusp ${feat.name}` });
    } else if (feat.kind === 'port') {
      out.push({ ...base, f: feat.i, cut: feat.cut, s: feat.end?.s ?? 0, title: `Handle ${feat.name}` });
    } else if (feat.kind === 'funnel') {
      out.push({ ...base, f: feat.i, cut: feat.cut, title: `Funnel ${feat.name}` });
    } else if (feat.kind === 'halfFunnel') {
      out.push({ ...base, f: feat.i, cut: feat.cut, title: `Half-funnel ${feat.name}` });
    } else if (feat.kind === 'mirror') {
      out.push({ ...base, f: feat.i, cut: feat.cut, title: `Mirror ${feat.name}` });
    } else if (feat.kind === 'cross') {
      out.push({ ...base, f: feat.i, cut: feat.cut, title: `Crosscap ${feat.name}` });
    } else if (feat.kind === 'crown') {
      out.push({ ...base, f: feat.i, cut: feat.cut, title: `Mirror ${feat.name}` });
    }
  }
  return out;
}

/**
 * Find the nearest concrete geometry target for a special point `pt` in freshly-centred model `m` (and `sc`).
 * Returns `{ kind: 'S'|'E'|'H', p }` or `null` when `pt` is `'origin'` or unavailable.
 */
export function findSpecialTarget(m, pt, sc = null) {
  if (!m || !pt || pt.kind === 'origin') return null;

  if (m.kind === 'S') {
    const cands = [];
    for (const c of sc?.cones || []) if (c.f === pt.f && c.p) cands.push(c.p);
    for (const r of sc?.rims || []) if (r.f === pt.f && r.p) cands.push(r.p);
    if (!cands.length) return null;
    let best = cands[0];
    for (const p of cands) if (p[2] > best[2]) best = p;
    return { kind: 'S', p: best };
  }

  if (m.kind === 'E') {
    const cands = [];
    for (const c of sc?.cones || []) if (c.f === pt.f && c.p) cands.push(c.p);
    for (const r of sc?.rims || []) if (r.f === pt.f && r.p) cands.push(r.p);
    if (pt.cut !== undefined) {
      for (const l of [...(sc?.lines || []), ...(sc?.glides || [])]) {
        if (l.c !== pt.cut || !l.p || !l.t) continue;
        const t = -(l.p[0] * l.t[0] + l.p[1] * l.t[1]);
        cands.push([l.p[0] + t * l.t[0], l.p[1] + t * l.t[1], 1]);
      }
    }
    if (!cands.length) return null;
    let best = cands[0], bestD = cands[0][0] ** 2 + cands[0][1] ** 2;
    for (const p of cands) {
      const d = p[0] * p[0] + p[1] * p[1];
      if (d < bestD) { best = p; bestD = d; }
    }
    return { kind: 'E', p: best };
  }

  if (m.kind === 'H') {
    const pickNear = (pts) => {
      let best = null;
      for (const p of pts) if (p && p.every(Number.isFinite) && p[2] >= 1 && (!best || p[2] < best[2])) best = p;
      return best;
    };
    const hyp = (p) => (p ? { kind: 'H', p, S: slide(p, ORIGIN) } : null);
    if (pt.kind === 'cone' && pt.f !== undefined) {
      if (!m.st.elementary && m.geo?.home?.[pt.f]) {
        const p = conePoint(m.geo, pt.f);
        if (p && p.every(Number.isFinite)) return hyp(p);
      }
      return hyp(pickNear((sc?.cones || []).filter((c) => c.f === pt.f).map((c) => c.p)));
    }
    if ((pt.kind === 'corner' || pt.kind === 'ideal-corner') && pt.k !== undefined) {
      if (!m.st.elementary && m.geo?.corner?.[pt.k]) {
        const h = m.geo.corner[pt.k], e = m.geo.hex[h.y].end[h.i];
        const raw = apply(m.geo.M[h.y], e.kind === 'cusp' ? e.X : e.P);
        const p = e.kind === 'cusp' ? horoFoot(ORIGIN, raw) : raw;
        if (p && p.every(Number.isFinite)) return hyp(p);
      }
      const cands = [
        ...(sc?.corners || []).filter((c) => c.k === pt.k && !c.ideal).map((c) => c.p),
        ...(sc?.tips || []).filter((t) => t.k === pt.k).map((t) => horoFoot(ORIGIN, t.X)),
      ];
      return hyp(pickNear(cands));
    }
    if (pt.kind === 'cusp' && pt.f !== undefined) {
      if (!m.st.elementary && m.geo?.home?.[pt.f]) {
        const h = m.geo.home[pt.f], X = apply(m.geo.M[h.y], m.geo.hex[h.y].end[h.i].X);
        const p = horoFoot(ORIGIN, X);
        if (p && p.every(Number.isFinite)) return hyp(p);
      }
      return hyp(pickNear((sc?.ideal || []).filter((i) => i.f === pt.f).map((i) => horoFoot(ORIGIN, i.X))));
    }
    if (pt.kind === 'port' && pt.cut !== undefined) {
      const rows = (sc?.rows || []).filter((r) => r.c === pt.cut && (pt.s === undefined || r.s === pt.s)).map((r) => r.p);
      const pRow = pickNear(rows);
      if (pRow) return hyp(pRow);
    }
    if (pt.cut !== undefined) {
      const cands = [];
      for (const l of [...(sc?.lines || []), ...(sc?.funnels || []), ...(sc?.glides || [])]) {
        if (l.c === pt.cut && l.n) cands.push(footOn(ORIGIN, l.n));
      }
      return hyp(pickNear(cands));
    }
  }
  return null;
}

/**
 * Patterned after src/path-pop.js + src/float-place.js: compact popover listing all special points of the current surface.
 * deps: { pop, key, points(), onSelect(pt), canOpen?() -> bool, onOpen?(), onClose?() }
 */
export function createCentrePop(deps) {
  const pop = deps.pop;
  if (!pop) return { open() {}, close() {}, isOpen: () => false, sync() {}, state: () => ({ open: false, items: [] }) };
  const doc = pop.ownerDocument;
  let open = false, items = [], listSig = '', stopBar = null;

  const listEl = (() => {
    let el = pop.querySelector('.centre-list');
    if (!el) {
      el = doc.createElement('div');
      el.className = 'centre-list';
      pop.appendChild(el);
    }
    return el;
  })();

  const svgEl = (name, attrs = {}) => {
    const e = doc.createElementNS(NS, name);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  };

  function iconFor(pt) {
    const svg = svgEl('svg', { viewBox: '-8 -8 16 16', width: '16', height: '16', class: 'centre-ico', 'aria-hidden': 'true', focusable: 'false' });
    if (pt.kind === 'origin') {
      svg.appendChild(svgEl('circle', { cx: 0, cy: 0, r: 4.4, fill: 'none', stroke: 'currentColor', 'stroke-width': '1.4' }));
      svg.appendChild(svgEl('circle', { cx: 0, cy: 0, r: 1.5, fill: 'currentColor' }));
      svg.appendChild(svgEl('path', { d: 'M-6.5 0h2.1M4.4 0h2.1M0 -6.5v2.1M0 4.4v2.1', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linecap': 'round' }));
      return svg;
    }
    if (pt.color) svg.style.color = pt.color;
    if (marked(pt.order)) {
      const p = svgEl('path', { d: markPath(pt.order, 5.2), fill: 'currentColor' });
      if (pt.order >= 10) p.setAttribute('fill-rule', 'evenodd');
      svg.appendChild(p);
      return svg;
    }
    if (pt.kind === 'cusp' || pt.kind === 'ideal-corner') {
      svg.appendChild(svgEl('circle', { cx: 0, cy: 0, r: 4.2, fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-dasharray': '2 1.8' }));
      svg.appendChild(svgEl('circle', { cx: 0, cy: 0, r: 1.4, fill: 'currentColor' }));
      return svg;
    }
    svg.appendChild(svgEl('circle', { cx: 0, cy: 0, r: 4.2, fill: 'currentColor' }));
    return svg;
  }

  function sync() {
    items = typeof deps.points === 'function' ? deps.points() : [];
    const sig = items.map((x) => `${x.id}:${x.label}:${x.order || ''}:${x.color || ''}`).join('|');
    if (sig === listSig) return;
    listSig = sig;
    while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
    for (let i = 0; i < items.length; i++) {
      const pt = items[i];
      const b = doc.createElement('button');
      b.type = 'button';
      b.className = 'centre-opt';
      b.setAttribute('role', 'menuitem');
      b.dataset.idx = String(i);
      b.dataset.centreId = pt.id;
      if (pt.title) b.title = pt.title;
      b.appendChild(iconFor(pt));
      const nm = doc.createElement('span');
      nm.className = 'centre-name';
      nm.textContent = pt.label;
      b.appendChild(nm);
      listEl.appendChild(b);
    }
  }

  function place() {
    if (!open) return;
    const p = placeUnderBar(pop, { key: deps.key });
    pop.style.left = Math.round(p.left) + 'px';
    pop.style.top = Math.round(p.top) + 'px';
    if (p.room > 0 && p.room < pop.scrollHeight + 2) pop.style.maxHeight = Math.max(120, Math.floor(p.room)) + 'px';
    else pop.style.maxHeight = '';
  }

  const opts = () => [...listEl.querySelectorAll('.centre-opt')];

  const onKeyDown = (ev) => {
    if (!open) return;
    if (ev.key === 'Escape') { close(true); ev.preventDefault(); ev.stopPropagation(); return; }
    if (ev.key === 'Tab') { close(false); return; }
    const bs = opts();
    if (!bs.length) return;
    const i = bs.indexOf(doc.activeElement);
    if (ev.key === 'ArrowDown') { ev.preventDefault(); ev.stopPropagation(); bs[(i + 1 + bs.length) % bs.length].focus(); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); ev.stopPropagation(); bs[(i - 1 + bs.length) % bs.length].focus(); }
    else if (ev.key === 'Home') { ev.preventDefault(); ev.stopPropagation(); bs[0].focus(); }
    else if (ev.key === 'End') { ev.preventDefault(); ev.stopPropagation(); bs[bs.length - 1].focus(); }
  };

  pop.addEventListener('click', (ev) => {
    const b = ev.target instanceof Element ? ev.target.closest('.centre-opt') : null;
    if (!b) return;
    const pt = items[Number(b.dataset.idx)];
    close(false);
    if (pt && typeof deps.onSelect === 'function') deps.onSelect(pt);
  });

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    dismissOutside((ev) => {
      if (!open || !(ev.target instanceof Element)) return null;
      if (outsideOf(ev.target, pop, deps.key)) close(false);
      return null;
    }, () => {});
  }

  function openPop() {
    if (open) return;
    if (typeof deps.canOpen === 'function' && !deps.canOpen()) return;
    sync();
    if (!items.length) return;
    open = true;
    pop.hidden = false;
    if (deps.key) deps.key.setAttribute('aria-expanded', 'true');
    place();
    doc.addEventListener('keydown', onKeyDown, true);
    stopBar = watchBar(doc, place);
    if (deps.onOpen) deps.onOpen();
    const first = opts()[0];
    if (first) { try { first.focus({ preventScroll: true }); } catch { /* older browser */ } }
  }

  function close(back = false) {
    if (!open) return;
    open = false;
    pop.hidden = true;
    pop.style.maxHeight = '';
    if (deps.key) deps.key.setAttribute('aria-expanded', 'false');
    doc.removeEventListener('keydown', onKeyDown, true);
    if (stopBar) { stopBar(); stopBar = null; }
    if (back && deps.key) { try { deps.key.focus({ preventScroll: true }); } catch { /* older browser */ } }
    if (deps.onClose) deps.onClose();
  }

  return {
    open: openPop,
    close,
    sync,
    isOpen: () => open,
    state: () => ({ open, items: items.map((x) => ({ id: x.id, label: x.label, kind: x.kind })) }),
  };
}
