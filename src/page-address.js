// page-address.js — Pure URL/hash serialization & look parsing extracted from page.js.

import { defaultJetStyle, jetStyleToken, parseJetStyle } from './jet-style.js';
import { printedShape } from './printed-shapes.js';
import { cutsOf, encode, decode, viewToken, endTokens, featuresOf } from './model.js';
import { build, layoutToken } from './figure.js';
import { chartOf } from './chart.js';
import { isRadialChart, radialParam, radialStartNow } from './radial-chart.js';
import { standOnBand } from './band-line.js';
import { sphereChartOf, sphereSubtype } from './sphere-chart.js';
import { euclidSubtype, defaultRiemannView } from './euclid-chart.js';
import { mat3ToQuat, quatToMat3, fine } from './sphere.js';
import { JETS_VISCOSITY } from './viscosity.js';
import { readScrollFrame } from './scroll-frame.js';
import { takesTc } from './motifs.js';
import { encodeDeepUrlParams, parseDeepUrlParams } from './hyp-deep-zoom.js';
import { pathTokens, pathOf } from './play-path.js';

/**
 * Is Decompose pressed on a page opened at an address that does not say? Where there is something of it to show: a
 * cut that was made (not a handle's waist, a mirror or a crown's neck, which are there from the start), or a feature
 * chosen. So an address written before Thu 3 Dec 2026 opens with its cuts' cards as it did, and a bare one stays bare.
 */
/**
 * The place Reload goes to (page.js, centreAt) as a word of the address, `at=`: a named place's id (gen-names.js: f0,
 * k2, c3, c1-, c1+) with its sign spelt m or p, since an address reads + as a space. '' for none, or for no id.
 */
export const centreAtToken = (id) => (typeof id === 'string' && /^[fkc]\d{1,3}[-+]?$/.test(id) ? id.replace('+', 'p').replace('-', 'm') : '');
/** The id an address's `at=` names, or null. */
export const centreAtOf = (word) => (typeof word === 'string' && /^[fkc]\d{1,3}[pm]?$/.test(word) ? word.replace(/p$/, '+').replace(/m$/, '-') : null);

export const madeCut = (c) => c.o === undefined && c.mir === undefined && c.crown === undefined;
export const decByDefault = (model, chosen) => chosen || cutsOf(model).some(madeCut);
/** What the address says of Decompose: nothing where it is as a page opened there would have it. */
export const decFlagOf = (model, decomposing, hasSel) => (decomposing === decByDefault(model, hasSel) ? '' : 'dec=' + (decomposing ? 1 : 0));
export const r3 = (x) => String(Math.round(x * 1e3) / 1e3);

/** What a page opened on the bare address of this shape would show: where its pattern stands, how its figure stands. */
export function freshOf(fresh, base, tok, viewOf) {
  if (fresh.key !== base) {
    let v = '';
    try { const d = decode(base); if (d) v = viewToken(d); } catch { /* then the view is written out */ }
    fresh.key = base;
    fresh.v = v;
    fresh.g = layoutToken(build(viewOf()), tok.of);
  }
  return fresh;
}

/** Where the band opens on this shape (band-line.js): the view's token, kept while the shape is the same. */
export function bandHomeOf(fresh, base) {
  if (fresh.bandKey !== base) {
    let v = '';
    try { const d = decode(base); if (d) { standOnBand(d); v = viewToken(d); } } catch { /* then the view is written out */ }
    fresh.bandKey = base;
    fresh.band = v;
  }
  return fresh.band;
}

/** Do two view tokens say the same place? (The bare address rounds the lengths, so a fresh page's view is its own only to five places.) */
export function sameView(a, b, kind) {
  const x = a.split('_'), y = b.split('_');
  if (x.length !== y.length || (kind === 'H' && x[0] !== y[0])) return false;
  return x.every((t, i) => t === y[i] || Math.abs(Number(t) - Number(y[i])) < 5e-5);
}

/**
 * How Riemann's sphere is turned over a flat surface, as the address has it (`ball`): the turn's four numbers, or ''
 * where it stands as the chart opens. The surface's own view is stored separately. Until Sun 13 Dec 2026 no address had it: a copied one
 * opened the sphere as it stands at first, and so did the address in an episode of the telemetry, so that what he saw
 * round the plane's infinity (his notes of Sat 12 Dec 2026, 21:57 and 21:59) could not be opened from it.
 */
export function ballToken(R, subtype = 'wallpaper') {
  if (!Array.isArray(R) || R.length !== 9 || !R.every(Number.isFinite)) return '';
  let q = mat3ToQuat(R), text = '';
  const q0 = mat3ToQuat(defaultRiemannView(subtype));
  if (Math.abs(q.reduce((a, x, i) => a + x * q0[i], 0)) > 1 - 1e-9) return '';
  // (the numbers as they are written have not quite the length 1, and read back and written again the last digit of one
  // could be another: they are written so that they come back as they are)
  for (let k = 0; k < 8; k++) {
    const was = text, l = Math.hypot(...(q = (text = q.map(fine).join('_')).split('_').map(Number)));
    if (text === was) break;
    q = q.map((x) => x / l);
  }
  return text;
}
/** The turn a token says, or null. */
export function ballOf(token) {
  const q = String(token || '').split('_').map(Number);
  return q.length === 4 && q.every(Number.isFinite) ? quatToMat3(q) : null;
}

/** Serialize the current page state into a hash address string. */
export function fullAddress(state) {
  const {
    m,
    viewOf,
    fresh,
    L,
    chartKind,
    sphereChart,
    activeEuclidChart,
    opensIn,
    print,
    marksOn,
    marksDefault,
    jetsLook,
    jetsViscosity,
    jetWells, jetStyle,
    tc,
    waveInks,
    patZoom,
    viewOffset,
    deepZoom = null,
    deepView = null,
    deepPerm = null,
    deepBaseUnit = 400,
    riemannView,
    stageView,
    eye0,
    sv,
    unpainted,
    sel,
    mainTab,
    defaultTabOf,
    decomposing,
    aboutToken,
    toyAsked,
    toy,
    guestKind,
    zipPos,
    unfPos,
    playPath,
    centreAt,
    isPlayingGo,
    printPaused,
    printTime,
    debugParam = null,
  } = state;
  const base = encode(m), tok = endTokens(m), f = freshOf(fresh, base, tok, viewOf), parts = [base];
  if (m.kind === 'H' && chartKind !== 'disc') parts.push('chart=' + chartKind);
  // (a radial view's own number, where a hand has set it: its reach, or the soft disc's pull)
  if (m.kind === 'H' && isRadialChart(chartKind) && Math.abs(radialParam(chartKind) - radialStartNow(chartKind)) > 1e-9) {
    parts.push((chartKind === 'soft' ? 'pull=' : 'reach=') + String(Math.round(radialParam(chartKind) * 100) / 100));
  }
  if (m.kind === 'S' && sphereChart !== 'globe') parts.push('chart=' + sphereChart);
  // (a flat surface's address names its chart where it is not the one it opens in: a frieze's strip, not its ring)
  if (m.kind === 'E' && activeEuclidChart !== opensIn(euclidSubtype(m) || 'wallpaper')) parts.push('chart=' + activeEuclidChart);
  // (the print, always: an address that names none shows the print its reader wants, printWant)
  parts.push('print=' + print.kind);
  if (marksOn !== marksDefault) parts.push('marks=' + (marksOn ? 1 : 0));   // (the marks of the group: said only where they are not as the print has them)
  if (print.kind === 'jets' && jetsLook === 'fill') parts.push('jets=fill');   // (the Jets' even ink that stays: said only while it is on; flashes that fade are how they open)
  if (print.kind === 'jets' && jetStyle) {
    const token = jetStyleToken(jetStyle);
    if (token && token !== jetStyleToken(defaultJetStyle(jetsLook))) parts.push('tune=' + token);
  }
  if (print.kind === 'jets' && Number.isInteger(jetWells) && jetWells >= 0) parts.push('wells=' + jetWells);
  if (print.kind === 'jets' && Number.isFinite(jetsViscosity) && Math.abs(jetsViscosity - JETS_VISCOSITY) > 5e-4) parts.push('visc=' + r3(jetsViscosity));
  // (the colouring and the timing of the Jets, the Clocks and the Scrolls, "Time + Color": said only while one is on
  // for this surface. tc-store.js, tcText)
  if (takesTc(print.kind) && tc) parts.push('tc=' + tc);
  // (the Ripples' colours: said only where every feature has its own. They open with one colour for each kind.)
  if (print.kind === 'waves' && waveInks === 'own') parts.push('inks=own');
  // (the Pants layer's cut: said only where it is one of the ready-made ones, by its name. pants-cuts.js)
  if (print.kind === 'pants' && print.cut && print.cut !== 'own') parts.push('cut=' + print.cut);
  if (print.scrollFrame) parts.push('sf=' + print.scrollFrame.map(t => +t.toFixed(10)).join('_'));
  if (print.theta.some((t) => Math.abs(t) > 5e-4)) parts.push('a=' + print.theta.map((t) => String(Math.round(t * 1e4) / 1e4)).join('_'));
  const v = viewToken(m);
  if (v && !sameView(v, m.kind === 'H' && chartKind === 'band' ? bandHomeOf(f, base) : f.v, m.kind)) parts.push('v=' + v);
  const ball = m.kind === 'E' && activeEuclidChart === 'riemann' ? ballToken(riemannView, euclidSubtype(m) || 'wallpaper') : '';
  if (ball) parts.push('ball=' + ball);
  if (deepZoom) {
    parts.push(...encodeDeepUrlParams(deepZoom, deepView, deepPerm, deepBaseUnit));
  } else {
    if (Math.abs(patZoom - 1) > 5e-4) parts.push('z=' + r3(patZoom));
    // Pointer zoom can move the chart on screen even at 1×. Save that
    // displacement in units of the unzoomed radius, independent of device size.
    const pan = viewOffset?.map(fine).join('_');
    if (pan && pan !== '0_0') parts.push('pan=' + pan);
  }
  const e = stageView;
  // (where the eye is: its azimuth, its elevation, the zoom; and a fourth number when the picture is turned about the
  // line of sight, which it could not be before 3 Dec 2026: gl3.js, S.view)
  const rolled = e && Math.abs(e.roll || 0) > 5e-4;
  if (e && (rolled || Math.abs(e.az - eye0.az) > 5e-4 || Math.abs(e.el - eye0.el) > 5e-4 || Math.abs(e.zoom - eye0.zoom) > 5e-4)) parts.push('eye=' + (rolled ? [e.az, e.el, e.zoom, e.roll] : [e.az, e.el, e.zoom]).map(r3).join('_'));
  if (unpainted) parts.push('coat=plane');
  if (sv) parts.push('sv=' + sv);                                          // (another drawing of the surface is in front, by its name: surface-views.js)
  const g = layoutToken(L, tok.of);
  if (g && g !== f.g) parts.push('g=' + g);
  if (sel.length) parts.push('s=' + sel.map(tok.of).join(''));
  if (mainTab !== defaultTabOf(m)) parts.push('tab=' + mainTab);           // (a bare address has the pattern in front; of a bad orbifold, the surface)
  const d = decFlagOf(m, decomposing, sel.length > 0);
  if (d) parts.push(d);
  if (aboutToken) parts.push('info=' + aboutToken);
  if (toyAsked && toy) parts.push('toy=1');                                // (the page on one screen, where an address asked for it)
  if (guestKind === 'zip') parts.push('gk=zip');                           // (of the Surface's two guests he chose Zip it up last: said only where it is not Unfold, page-guest-kinds.js)
  if (zipPos !== null && zipPos !== undefined) parts.push('zip=' + zipPos);    // (Zip it up is open, with so many steps done: 2.4, and the third has come so far)
  if (unfPos !== null && unfPos !== undefined) {
    // Only the endpoint fills a closed pattern. Don't reopen a partial layer as a whole disc.
    const at = r3(unfPos);
    parts.push('unf=' + (at === '1' && unfPos < 1 ? unfPos : at));
  }
  parts.push(...pathTokens(playPath));                                      // (Play's path, where it is not the page's own: play-path.js)
  { const at = centreAtToken(centreAt); if (at) parts.push('at=' + at); }               // (the place Reload goes to, where one is kept)
  if (isPlayingGo) parts.push('play=1');                                   // (the slide that goes on is going: a page opened on this sets it going)
  if (printPaused) {
    parts.push('paused=1');
    if ((print.kind === 'clocks' || print.kind === 'waves' || print.kind === 'draw') && Number.isFinite(printTime)) parts.push('time=' + printTime);
  }
  if (debugParam === true) parts.push('debug=1');
  else if (debugParam === false) parts.push('debug=0');
  return parts.join('&');
}

/** What an address says beyond the shape: the print, the eye, the figure, what is chosen. */
export function lookOf(hash, model, opts) {
  const { prints, eye0, flatChartOf, clampPatZoom, defaultTabOf } = opts;
  const q = new URLSearchParams(String(hash || '').replace(/^#/, '')), n = featuresOf(model).length;
  const a = (q.get('a') || '').split(/[,_]/).map(Number), eye = (q.get('eye') || '').split('_').map(Number);
  const zv = Number(q.get('z'));
  const pan = (q.get('pan') || '').split('_').map(v => Number(v.trim() || NaN));
  const deep = model.kind === 'H' ? parseDeepUrlParams(q) : null;
  const lim = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const eSub = euclidSubtype(model);
  const viscRaw = q.has('visc') && q.get('visc') !== '' ? Number(q.get('visc')) : null;
  const printPaused = q.get('paused') === '1';
  const time = Number(q.get('time')?.trim() || NaN);
  return {
    chart: chartOf(hash),
    // (a radial view's number as the link has it, or null: the view opens with its own)
    chartParam: (() => { const c = chartOf(hash); if (!isRadialChart(c)) return null; const v = Number(q.get(c === 'soft' ? 'pull' : 'reach') || NaN); return Number.isFinite(v) ? v : null; })(),
    viewed: q.has('v') && q.get('v') !== '',
    euclidChart: eSub ? flatChartOf(hash, eSub) : null,
    zoom: Number.isFinite(zv) && zv > 0 ? clampPatZoom(zv, model.kind) : 1,
    viewOffset: pan.length === 2 && pan.every(x => Math.abs(x) < (model.kind === 'H' ? 1e12 : 1e4)) ? pan : [0, 0],
    deep,
    sphereChart: sphereChartOf(hash, sphereSubtype(model)),
    ball: model.kind === 'E' ? ballOf(q.get('ball')) : null,
    named: prints.includes(q.get('print')),
    print: prints.includes(q.get('print')) ? q.get('print') : null,
    scrollFrame: model.kind === 'H' || (model.kind === 'E' && !model.euclid) ? readScrollFrame(q.get('sf')) : null,
    theta: Array.from({ length: n }, (_, f) => (Number.isFinite(a[f]) ? a[f] : 0)),
    eye: (eye.length === 3 || eye.length === 4) && eye.every(Number.isFinite) ? { az: eye[0], el: lim(eye[1], -Math.PI / 2, Math.PI / 2), zoom: lim(eye[2], 0.45, 3.5), roll: eye.length === 4 ? eye[3] : 0 } : { ...eye0 },
    unpainted: !!printedShape(model) && (q.get('coat') === 'plane' || q.get('coat') === 'plain' || q.get('print') === 'plane' || q.get('print') === 'plain'),
    sv: /^[a-z][a-z0-9-]{0,23}$/.test(q.get('sv') || '') ? q.get('sv') : '',
    g: q.get('g') || '',
    s: q.get('s') || '',
    tabNamed: q.has('tab'),
    tab: q.has('tab') ? (q.get('tab') === 'surface' ? 'surface' : 'pattern') : defaultTabOf(model),
    dec: q.has('dec') ? q.get('dec') !== '0' : decByDefault(model, !!q.get('s')),
    info: q.has('info') && q.get('info') !== '0' && q.get('info') !== '',
    infoAt: q.get('info') && q.get('info') !== '1' ? q.get('info') : null,
    gk: q.get('gk') === 'zip' ? 'zip' : null,
    zip: q.has('zip') && /^\d+(\.\d+)?$/.test(q.get('zip')) ? Number(q.get('zip')) : null,
    unf: q.has('unf') && q.get('unf') !== '' && Number.isFinite(Number(q.get('unf'))) ? lim(Number(q.get('unf')), 0, 1) : null,
    go: q.get('play') === '1',
    printPaused,
    printTime: printPaused && time >= 0 && time <= 1e9 ? time : null,
    path: pathOf((k) => q.get(k)),
    centreAt: centreAtOf(q.get('at')),
    marks: q.has('marks') ? q.get('marks') !== '0' : null,
    jets: q.get('jets') === 'fill' ? 'fill' : q.get('jets') === 'glow' ? 'glow' : null,
    jetStyle: q.get('print') === 'jets' ? parseJetStyle(q.get('tune')) : null,
    wells: /^(0|[1-9]\d{0,3})$/.test(q.get('wells') || '') ? Number(q.get('wells')) : null,
    visc: viscRaw !== null && Number.isFinite(viscRaw) ? lim(viscRaw, 0, 1) : null,
    tc: /^[a-z0-9._]{2,120}$/.test(q.get('tc') || '') ? q.get('tc') : '',
    inks: q.get('inks') === 'own' ? 'own' : q.get('inks') === 'kind' ? 'kind' : null,
    cut: /^[a-z][a-z0-9]{1,15}$/.test(q.get('cut') || '') ? q.get('cut') : '',
  };
}
