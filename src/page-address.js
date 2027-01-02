// page-address.js — the words of an address: what a page says of itself in its hash, and what an address says of a page.
//
//   fullAddress(state)          the surface's own code, and after it a word for each thing that is not as a page opened on
//                               the bare address would have it: chartWords, printWords, placeWords, figureWords,
//                               panelWords, playWords, drawnWords, in that order
//   lookOf(hash, model, opts)   the same words read back
//   named(hash)                 an address as somebody types one for a surface, `#532`, said as the page says it

import { asBall } from './chart-kinds.js';
import { defaultJetStyle, jetStyleToken, parseJetStyle } from './jet-style.js';
import { homeShape, printedShape } from './printed-shapes.js';
import { cutsOf, madeCut, encode, decode, viewToken, endTokens, featuresOf, chosenWords, woundWord, wentWord } from './model.js';
import { build, layoutToken } from './figure-layout.js';
import { chartOf, defaultHypChart, hasHypChart } from './chart.js';
import { liesLevel } from './chart-kinds.js';
import { isRadialChart, radialParam, radialStartNow } from './radial-chart.js';
import { standOnBand } from './band-line.js';
import { openingZ, sphereChartOf, sphereSubtype } from './sphere-chart.js';
import { euclidSubtype, defaultRiemannView } from './euclid-chart.js';
import { ZOOM_MAX } from './chart-common.js';
import { ballWords, ballFrom, sizeOf } from './ball-words.js';
import { mat3ToQuat, quatToMat3, fine, homeTokenSphere, turnToken } from './sphere.js';
import { handOf, handToken } from './open-hand.js';
import { isSeen } from './figure-hold.js';
import { clamp } from './gl-math.js';
import { JETS_NOZZLE, nozzleOf } from './nozzle.js';
import { JETS_VISCOSITY } from './viscosity.js';
import { EQUATION_IDS, FIELD_LOOK, FIELD_SIZE, equationOf, shapeOf, sizeOf as fieldSizeOf } from './fields.js';
import { readScrollFrame } from './scroll-frame.js';
import { engineDraws, printIn, runsOn, takesTc } from './print-kinds.js';
import { tcParse } from './tc-store.js';
import { deepMotionTold, deepUnit, encodeDeepUrlParams, parseDeepUrlParams } from './hyp-deep-zoom.js';
import { viewFromAzEl } from './vendor/zipper/render3d-camera.js';
import { pathTokens, pathOf } from './play-path.js';

/**
 * The place Reload goes to (page-state.js, centreAt) as a word of the address, `at=`: a named place's id (gen-names.js: f0,
 * k2, c3, c1-, c1+) with its sign spelt m or p, since an address reads + as a space. '' for none, or for no id.
 */
export const centreAtToken = (id) => (typeof id === 'string' && /^[fkc]\d{1,3}[-+]?$/.test(id) ? id.replace('+', 'p').replace('-', 'm') : '');
/** The id an address's `at=` names, or null. */
export const centreAtOf = (word) => (typeof word === 'string' && /^[fkc]\d{1,3}[pm]?$/.test(word) ? word.replace(/p$/, '+').replace(/m$/, '-') : null);

/**
 * Is Decompose pressed on a page opened at an address that does not say? Where there is something of it to show: a
 * cut that was made (not a handle's waist, a mirror or a crown's neck, which are there from the start), or a feature
 * chosen. So an address written before Thu 3 Dec 2026 opens with its cuts' cards as it did, and a bare one stays bare.
 */
export const decByDefault = (model, chosen) => chosen || cutsOf(model).some(madeCut);
/** What the address says of Decompose: nothing where it is as a page opened there would have it. */
const decFlagOf = (model, decomposing, hasSel) => (decomposing === decByDefault(model, hasSel) ? '' : 'dec=' + (decomposing ? 1 : 0));
export const r3 = (x) => String(Math.round(x * 1e3) / 1e3);

/** What a page opened on the bare address of this shape would show: where its pattern stands, how its figure stands. */
function freshOf(fresh, base, tok, viewOf) {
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
function bandHomeOf(fresh, base) {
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
 * It stands as it opens where the turn is less than 0.0001 on the ball: a thirtieth of a px of it, and as little on the inverted plane, whose ball is so much larger (there 0.0001 was 4 px, and a link lost them).
 */
export function ballToken(R, subtype = 'wallpaper', chart = 'riemann') {
  if (!Array.isArray(R) || R.length !== 9 || !R.every(Number.isFinite)) return '';
  const q = mat3ToQuat(R), q0 = mat3ToQuat(defaultRiemannView(subtype, chart));
  return Math.abs(q.reduce((a, x, i) => a + x * q0[i], 0)) > 1 - 1e-9 / sizeOf(chart) ** 2 ? '' : turnToken(R);
}
/** The turn a token says, or null. */
export function ballOf(token) {
  const q = String(token || '').split('_').map(Number);
  return q.length === 4 && q.every(Number.isFinite) ? quatToMat3(q) : null;
}

/** How far aside a figure or a patch stands for a place of it that a hand has held (figure-hold.js), and the zoom at which nothing of that is left: said where there is as much of it as a word tells. (A pinch that ends where it began leaves a hair of it) */
const leansBy = (lean) => (lean?.length === 3 && isSeen(lean) ? lean : []);
/**
 * How the patch of Zip it up stands before the eye (zipview.js, view), as the address has it (`patch`): its turn by four numbers, how near it is, and behind those how far aside it stands (leansBy), in the measure of `put`. '' where it
 * stands as it opens. (`eye` is the shape's, which stands under it and is there again once it shuts. Until Wed 30 Dec 2026 no address had the patch's own: a link to one that a hand had turned, or a reload, opened it from the front again)
 */
export function patchToken({ q, zoom, lean: leant } = {}) {
  if (!q) return '';
  const lean = leansBy(leant);
  const opens = viewFromAzEl(), isTurned = Math.abs(q.reduce((a, x, i) => a + x * opens.q[i], 0)) < 1 - 1e-9;
  return isTurned || lean.length || Math.abs(zoom - 1) > 5e-4 ? [turnToken(quatToMat3(q)), ...[zoom, ...lean].map(r3)].join('_') : '';
}
/** What such a word says: { q, zoom, lean }, or null. */
function patchStands(word) {
  const all = (word || '').split('_').map((v) => Number(v.trim() || NaN)), R = (all.length === 5 || all.length === 8) && all.every((v) => Math.abs(v) < 100) && all[4] > 0 ? quatToMat3(all) : null;
  return R && { q: mat3ToQuat(R), zoom: all[4], ...(all.length === 8 ? { lean: all.slice(5) } : null) };
}

/**
 * The view that is shown, where the surface does not open in it, and a radial view's own number, where the address that it was opened with gave it another than the surface does: its reach, or the soft disc's pull.
 * A surface that opens on the band names its view always, the disc too: it opened in the disc until Sun 27 Dec 2026, and a link from before that names none means that one (chartIn).
 */
function chartWords({ m, chartKind, sphereChart, activeEuclidChart, opensIn }) {
  const chart = (name, opens) => (name === opens ? [] : ['chart=' + name]);
  if (m.kind === 'S') return chart(sphereChart, 'globe');
  // (a flat surface's address names its chart where it is not the one it opens in: a frieze's strip, not its ring)
  if (m.kind === 'E') return chart(activeEuclidChart, opensIn(euclidSubtype(m) || 'wallpaper'));
  if (m.kind !== 'H') return [];
  const own = isRadialChart(chartKind) && Math.abs(radialParam(chartKind) - radialStartNow(chartKind)) > 1e-9;
  return [...chart(chartKind, defaultHypChart(m) === 'disc' ? 'disc' : ''), ...(own ? [(chartKind === 'soft' ? 'pull=' : 'reach=') + String(Math.round(radialParam(chartKind) * 100) / 100)] : [])];
}
/**
 * The hyperbolic chart that an address means, and which of them is somebody's choice (page-state.js, chartHis; null: none). The surface's name and nothing else asks for the surface as it opens. Whatever says more was written for a
 * picture, by this page (its addresses all have the Lengths, `c`) or by hand, and where it names no chart that picture was the disc's.
 */
function chartIn(hash, q, model) {
  // (a view that this surface has not, as the geodesic strip where there is a body, is as good as none)
  const opens = defaultHypChart(model), said = chartOf(hash, null), named = hasHypChart(said, model) ? said : null, bare = [...q.keys()].every((k) => k === 'k' || k === 'full');
  return { chart: named ?? (bare ? opens : 'disc'), chartHis: named === opens ? null : named };
}

/** What is set of the Waves (fields.js): which equation, where that is not the first; how large its waves are; and its own number, where that is not the one that it comes with. */
function fieldWords({ equation, size, shape }) {
  const said = [['eq', equation, FIELD_LOOK.equation], ['size', size, FIELD_SIZE.value], ['shape', shape, equationOf(equation).shape.value]];
  return said.filter(([, is, opens]) => is !== opens).map(([word, is]) => `${word}=${is}`);
}

/** The print, always (an address that names none shows the print its reader wants, printWant), and what is set of it. */
function printWords({ print, marksOn, marksDefault, jetsLook, jetsNozzle, jetsViscosity, jetWells, jetStyle, fieldLook, tc, each, fig, waveInks }) {
  const words = ['print=' + print.kind];
  if (marksOn !== marksDefault) words.push('marks=' + (marksOn ? 1 : 0));   // (the marks of the group: said only where they are not as the print has them)
  if (print.kind === 'jets') {
    if (jetsLook === 'fill') words.push('jets=fill');                       // (the Jets' even ink that stays: said only while it is on; flashes that fade are how they open)
    const token = jetStyle ? jetStyleToken(jetStyle) : '';
    if (token && token !== jetStyleToken(defaultJetStyle(jetsLook, !!tcParse(tc)?.rev.length))) words.push('tune=' + token);
    if (Number.isInteger(jetWells) && jetWells >= 0) words.push('wells=' + jetWells);
    if (Number.isFinite(jetsNozzle) && jetsNozzle !== JETS_NOZZLE) words.push('nozzle=' + r3(jetsNozzle));
    if (Number.isFinite(jetsViscosity) && Math.abs(jetsViscosity - JETS_VISCOSITY) > 5e-4) words.push('visc=' + r3(jetsViscosity));
  }
  if (print.kind === 'fields' && fieldLook) words.push(...fieldWords(fieldLook));
  // (the colouring and the timing of the Jets, the Waves, the Clocks and the Scrolls, "Time + Color": said only while one is on
  // for this surface. tc-store.js, tcText)
  if (takesTc(print.kind) && tc) words.push('tc=' + tc);
  if (takesTc(print.kind) && tc && each) words.push('each=' + each);         // (and what each jet has of it, where a cut or a slider has left them otherwise than the surface opens with it: jet-copies.js, tcEachWord)
  if (takesTc(print.kind) && tc && fig) words.push('fig=' + fig);            // (and on which copy of the pattern the shape lies that the scissors cut, once it is there: body-figure.js, copyWord. A link that does not say it shows the shape as it was until Sun 27 Dec 2026)
  // (the Ripples' colours: said only where every feature has its own. They open with one colour for each kind.)
  if (print.kind === 'waves' && waveInks === 'own') words.push('inks=own');
  // (the Pants layer's cut: said only where it is one of the ready-made ones, by its name. pants-cuts.js)
  if (print.kind === 'pants' && print.cut && print.cut !== 'own') words.push('cut=' + print.cut);
  if (print.scrollFrame) words.push('sf=' + print.scrollFrame.map(t => +t.toFixed(10)).join('_'));
  if (print.theta.some((t) => Math.abs(t) > 5e-4)) words.push('a=' + print.theta.map((t) => String(Math.round(t * 1e4) / 1e4)).join('_'));
  return words;
}

/** What `z=` says of a view that stands as it opens: 1, but of three maps of a ball, whose zoom a link tells by the size that they opened with before (sphere-chart.js, openingZ). */
const zoomUnit = (m, sphereChart, paneSize) => (m.kind === 'S' ? openingZ(sphereChart, paneSize) : 1);
/** Does an address say it, or does the view stand as it opens? exact: beside a hand's word (placeWords). */
const saysZoom = (patZoom, exact) => Math.abs(patZoom - 1) > (exact ? 5e-8 : 5e-4);
/** Where the pattern stands in the view: its place (`home`: where it opens), the ball's turn, and how near it is. exact: beside a hand's word, for what that has done begins from there. */
function placeWords({ m, sphereChart, activeEuclidChart, paneSize, riemannView, patZoom, viewOffset, deepZoom = null, deepView = null, deepPerm = null, copy = '' }, home, exact = false) {
  // (past 16 times the view is told by the deep camera's own words, and v= as those have it: until Fri 25 Dec 2026 it was another in its last digits at each reopening)
  const deep = deepZoom && encodeDeepUrlParams(deepZoom, deepView, deepPerm, deepUnit(deepZoom), exact), read = deep && parseDeepUrlParams(new URLSearchParams(deep.join('&')))?.dm;
  // (a ball opens on Lee's triangle as it stands there, not as the globe opens)
  const words = [], v = viewToken(read ? { ...m, st: { ...m.st, view: read } } : m), opens = m.kind === 'S' && m.st.stand && m.st.stand !== 'ball' ? homeTokenSphere(m.st) : home;
  if (v && !sameView(v, opens, m.kind)) words.push('v=' + v);
  if (copy) words.push('copy=' + copy);                                     // (and, with Time + Color, which copy of the pattern that is told from: tc-kernel.js, tcCopyWord)
  const onBall = m.kind === 'E' && asBall(activeEuclidChart), ball = onBall ? ballToken(riemannView, euclidSubtype(m) || 'wallpaper', activeEuclidChart) : '';
  // (past 8 times the ball, the zoom and the shift are told by words of their own, whose digits do not run out: at a million times the seventh of these was fifty px)
  if (onBall && patZoom > ZOOM_MAX) return [...words, ...ballWords(m, { zoom: patZoom, off: viewOffset, ball: riemannView, chart: activeEuclidChart })];
  if (ball) words.push('ball=' + ball);
  // (by the size that it was laid for. With the Surface in front the disc has the small one that its coat is drawn on, and until Fri 25 Dec 2026 a link made there opened four times as far from the rim)
  if (deep) return [...words, ...deep];
  // (the three colours of *238c go with the tile that the view is told from. Until Fri 25 Dec 2026 the deep camera's address alone said so, and a link made after a drag opened in other colours)
  const inks = m.st.colorPerm?.join('');
  if (inks && inks !== '012') words.push('dp=' + inks);
  if (saysZoom(patZoom, exact)) words.push('z=' + (exact ? fine : r3)(patZoom * zoomUnit(m, sphereChart, paneSize)));
  // Pointer zoom can move the chart on screen even at 1×. Save that
  // displacement in units of the unzoomed radius, independent of device size.
  const pan = viewOffset?.map(fine).join('_');
  if (pan && pan !== '0_0') words.push('pan=' + pan);
  return words;
}

/** So long a way to a shape is told, in letters: eleven cuts that were made on 2223 after a slide, four on 222222, two on ooo. Each asks for a tenth of a second as the page opens, on ooo for a whole one. A longer one is left out, and the page goes by the Lengths and the Twists. */
const WENT_MOST = 400;
/** The Surface: where the eye is, what drawing of it is in front, and how the figure's pieces stand (`home`: as they do at first). */
function figureWords({ m, stageView: e, eye0, unpainted, sv, L }, tok, home) {
  const words = [], wound = woundWord(m), went = wentWord(m);
  // (the eye's azimuth, its elevation, the zoom; and a fourth number when the picture is turned about the line of
  // sight, which it could not be before 3 Dec 2026: gl3.js, S.view. Behind that how much of it a hand has given a figure that stands part of the way open)
  const open = e && Math.abs(e.rolled || 0) > 5e-4, rolled = open || (e && Math.abs(e.roll || 0) > 5e-4);
  if (e && (rolled || Math.abs(e.az - eye0.az) > 5e-4 || Math.abs(e.el - eye0.el) > 5e-4 || Math.abs(e.zoom - eye0.zoom) > 5e-4)) words.push('eye=' + [e.az, e.el, e.zoom, ...(rolled ? [e.roll || 0] : []), ...(open ? [e.rolled] : [])].map(r3).join('_'));
  // (and where a hand has put the figure in its pane, right and down, in the measure of the pattern's own `pan`: place-hand.js, placeUnit. Behind that what of it is for a place that a hand has held as it brought it nearer: gl3.js, S.view)
  const lean = leansBy(e?.lean);
  if (e && (Math.abs(e.x || 0) > 5e-4 || Math.abs(e.y || 0) > 5e-4 || lean.length)) words.push('put=' + [e.x, e.y, ...lean].map(r3).join('_'));
  if (unpainted) words.push('coat=plane');
  if (sv) words.push('sv=' + sv);                                          // (another drawing of the surface is in front, by its name: surface-views.js)
  const g = layoutToken(L, tok.of);
  if (g && g !== home) words.push('g=' + g);
  if (wound) words.push('wound=' + wound);                                 // (how the print is wound about the shape's cuts, where a page that has their Lengths and Twists alone would have them elsewhere on it: model.js, woundWord)
  if (went && went.length <= WENT_MOST) words.push('from=' + went);          // (or the way to a shape that was cut after it had been slid, which no winding tells: model.js, wentWord)
  return words;
}

/**
 * Is the picture to have the whole window, without the page's keys (page-chrome.js)? `full=1` or `full=0` in an address's hash or in its search, null where neither says it. His typed ask of Mon 28 Dec 2026:
 * "Make it possible to share full-screen links, maybe like a URL parameter I can add." (The browser's own full screen no page may take without a press: the window is what a link can have.)
 */
export const fullOf = (hash, search = '') => {
  for (const text of [hash, search]) { const said = /(?:^|[#?&])full(?:=([^&]*))?(?=&|$)/.exec(String(text || '')); if (said) return said[1] !== '0'; }
  return null;
};
/** A search without that word: once a hand has said otherwise it says no more. */
export const withoutFull = (search) => String(search || '').replace(/^\?/, '').split('&').filter((w) => w && !/^full(=|$)/.test(w)).reduce((all, w) => all + (all ? '&' : '?') + w, '');

/** What is chosen, which picture is in front, and which of the page's panels are up. */
function panelWords({ m, sel, over, mainTab, defaultTabOf, decomposing, aboutToken, toyAsked, toy, full, guestKind, zipPos, zipView, unfPos, unfSide }, slid) {
  const words = [];
  if (sel.length) words.push('s=' + chosenWords(m, sel) + (sel.length === 2 ? '~'.repeat(over || 0) : ''));   // (~: the loop about the two goes another way than the first, ~~ the one after that: carve.js, Two ways)
  if (mainTab !== defaultTabOf(m)) words.push('tab=' + mainTab);           // (a bare address has the pattern in front; of a bad orbifold, the surface)
  const d = decFlagOf(m, decomposing, sel.length > 0);
  if (d) words.push(d);
  if (aboutToken) words.push('info=' + aboutToken);
  if (toyAsked && toy) words.push('toy=1');                                // (the page on one screen, where an address asked for it)
  if (full) words.push('full=1');                                          // (the picture has the whole window)
  if (guestKind === 'zip') words.push('gk=zip');                           // (of the Surface's two guests he chose Zip it up last: said only where it is not Unfold, page-guest-kinds.js)
  if (zipPos !== null && zipPos !== undefined) words.push('zip=' + zipPos);    // (Zip it up is open, with so many steps done: 2.4, and the third has come so far)
  const turned = patchToken(zipView ?? {});
  if (turned) words.push('patch=' + turned);                               // (and as a hand has turned it)
  if (unfPos !== null && unfPos !== undefined) {
    // Only the endpoint fills a closed pattern. Don't reopen a partial layer as a whole disc.
    const at = r3(unfPos);
    // (and beside a hand's word the place is told to its last digit, as the Lengths are. How far a hand may take the picture goes by what lies open there: in three places a picture that stood at that wall was brought in by 34 px)
    words.push('unf=' + (slid || (at === '1' && unfPos < 1) ? unfPos : at));
    if (unfSide) words.push('side=' + unfSide);                            // (and which side of the figure was cut, where the eye has gone round to the other one since: torus-print.js, sideWord)
    if (slid) words.push('hand=' + slid);                                  // (and what a hand has done with the picture that lies open: open-hand.js)
  }
  return words;
}

/**
 * Is what a print shows its clock's to say, so that an address can tell it by the time that it stands at? Of all that move only the Jets and the Fluid are not such: their ink is what has flowed until then. (Of the Waves the film is, and
 * with it all of the picture where their field stands. That of an equation that never rests lives on: the page of a link has it as it has just formed, at the same moment of its film)
 */
const goesByClock = (kind) => runsOn(kind) && !engineDraws(kind);
/** Play: the way it goes, the place Reload keeps, whether it goes and whether the print stands; and the top line and the theme, where the address says. */
function playWords({ print, playPath, centreAt, isPlayingGo, printPaused, printTime, debugParam = null, theme = '' }) {
  const words = [...pathTokens(playPath)], at = centreAtToken(centreAt);    // (Play's path, where it is not the page's own: play-path.js)
  if (at) words.push('at=' + at);                                           // (the place Reload goes to, where one is kept)
  if (isPlayingGo) words.push('play=1');                                    // (the slide that goes on is going: a page opened on this sets it going)
  if (printPaused) {
    words.push('paused=1');
    if (goesByClock(print.kind) && Number.isFinite(printTime)) words.push('time=' + printTime);
  }
  if (debugParam === true) words.push('debug=1');
  else if (debugParam === false) words.push('debug=0');
  if (theme) words.push('theme=' + theme);                                  // (the page is dark by itself: said only where an address asked for it, page-theme.js)
  return words;
}

/** What he has drawn, under Draw (draw-word.js). The last word, and by far the longest: where an address is cut off on its way, nothing else is lost. */
const drawnWords = ({ drawn }) => (drawn ? ['drawn=' + drawn] : []);
/** An address without that word, for the page's record (page-report.js): what somebody draws is his, and goes to those that he gives a link to. (All of it, whatever came into it on its way) */
export const undrawn = (address) => address.replace(/&drawn=[^&]*/g, '');

/** Which plane a kind of surface has its pattern in (three-planes.js). */
const KAPPA = { H: 1, E: 0, S: -1 };
/**
 * The Pattern as it stood before a hand slid what Unfold has laid open, which is how an address tells it then: which copy of the tile lies open goes by that, and so does the way of the eye. A build that
 * does not know the hand's word opens the same way as without a hand. (own: with what the hand has put aside of it, page-open-hand.js. Until Fri 25 Dec 2026 a link that was made at 29 times had the Pattern at 1)
 */
function asBefore(state) {
  const { m, hand, led } = state, before = led ?? hand;
  if (!before) return state;
  // (led: Unfold itself has the Pattern about the middle of its tile, and nobody has moved it: page-open-hand.js, lead. A page opened there does the same)
  const { view, root, perm } = before, { zoom, off, deep = null } = hand ? hand.own ?? hand : { zoom: state.patZoom, off: state.viewOffset };
  return { ...state, m: { ...m, st: { ...m.st, view, root, colorPerm: perm } }, patZoom: zoom, viewOffset: off, deepZoom: deep, deepView: view, deepPerm: perm };
}

/** The page as it stands (page-url.js gives it) as an address's hash, without its '#'. */
export function fullAddress(state) {
  // (the hand's way is told where the view is: past 16 times from the pane's radius over the rim. And how near it has brought what lies open by the measure of the `z=` beside it: a page asks how many times as near as that it is, openHand.put. So a link of
  //  before Wed 30 Dec 2026 that says both opens as it did, on a map of a ball too, and one that says no `z=`, whose map opens larger since)
  const { m, viewOf, fresh, chartKind, hand, print, tc } = state, stood = hand && (hand.own ?? hand), unit = hand && saysZoom(stood.zoom, true) ? zoomUnit(m, state.sphereChart, state.paneSize) : 1;
  const slid = handToken(hand && { ...hand, zoom: hand.zoom * unit, now: { ...hand.now, zoom: hand.now.zoom * unit }, by: deepMotionTold(stood.deep, hand.by) }, KAPPA[m.kind]);
  // (to the last digit with "Time + Color" too: the offsets are said in the generators of the surface's piece, and those go by such digits. With five decimals 30 of 510 surfaces that had been cut had others in the page of their link, `ooo` among them, and that took no assignment)
  const base = encode(m, !!slid || (takesTc(print.kind) && !!tc)), tok = endTokens(m), home = freshOf(fresh, base, tok, viewOf);
  const placeHome = m.kind === 'H' && liesLevel(chartKind) ? bandHomeOf(home, base) : home.v;
  return [
    base, ...chartWords(state), ...printWords(state), ...placeWords(asBefore(state), placeHome, !!slid),
    ...figureWords(state, tok, home.g), ...panelWords(state, slid), ...playWords(state), ...drawnWords(state),
  ].join('&');
}

/** What somebody types for a surface into the browser's bar is not always k=532, but `532`, `532&print=weave`, `K=532` or `/k=532`. (Anything else without a word of the page's own, as another page's anchor is, stays as it is.) */
export function named(hash) {
  const words = hash.slice(1).replace(/^\W?k[=:]/i, 'k='), [first] = words.split('&');
  return '#' + (first && !first.includes('=') && decode('k=' + first) ? 'k=' : '') + words;
}

/** What an address says beyond the shape: the print, the eye, the figure, what is chosen. (paneSize: of the picture that it is opened in, for a map of a ball: zoomUnit) */
export function lookOf(hash, model, opts) {
  const { prints, eye0, flatChartOf, defaultTabOf, paneSize } = opts;
  const q = new URLSearchParams(String(hash || '').replace(/^#/, '')), n = featuresOf(model).length;
  const a = (q.get('a') || '').split(/[,_]/).map(Number), eye = (q.get('eye') || '').split('_').map(Number);
  const zv = Number(q.get('z')), zoomSaid = Number.isFinite(zv) && zv > 0 ? zv : null;
  const pan = (q.get('pan') || '').split('_').map(v => Number(v.trim() || NaN));
  const put = (q.get('put') || '').split('_').map(v => Number(v.trim() || NaN)), [x, y, ...lean] = (put.length === 2 || put.length === 5) && put.every((v) => Math.abs(v) < 100) ? put : [0, 0], stands = { x, y, ...(lean.length ? { lean } : null) };
  const deep = model.kind === 'H' ? parseDeepUrlParams(q) : null;
  const eSub = euclidSubtype(model), flatChart = eSub ? flatChartOf(hash, eSub) : null, far = eSub === 'wallpaper' && asBall(flatChart) ? ballFrom(q, model, flatChart) : null;
  const sphereChart = sphereChartOf(hash, sphereSubtype(model)), nozzle = Number(q.get('nozzle')?.trim() || NaN);
  const viscRaw = q.has('visc') && q.get('visc') !== '' ? Number(q.get('visc')) : null;
  const printPaused = q.get('paused') === '1', print = printIn(q.get('print'), prints);
  const numberIn = (word) => Number(q.get(word)?.trim() || NaN), time = numberIn('time'), eq = (q.get('eq') ?? '').trim().toLowerCase(), equation = EQUATION_IDS.includes(eq) ? eq : null;
  return {
    ...chartIn(hash, q, model),
    // (a radial view's number as the link has it, or null: the view opens with its own)
    chartParam: (() => { const c = chartOf(hash); if (!isRadialChart(c)) return null; const v = Number(q.get(c === 'soft' ? 'pull' : 'reach') || NaN); return Number.isFinite(v) ? v : null; })(),
    viewed: q.has('v') && q.get('v') !== '',
    euclidChart: flatChart,
    zoom: far?.zoom ?? (zoomSaid ? zoomSaid / zoomUnit(model, sphereChart, paneSize) : 1),   // (its chart's own ends: page-load.js, openZoom)
    zoomSaid,
    viewOffset: far?.off ?? (pan.length === 2 && pan.every(x => Math.abs(x) < (model.kind === 'H' ? 1e12 : 1e4)) ? pan : [0, 0]),
    deep,
    colorPerm: model.st?.colorPerm && /^(?:012|021|102|120|201|210)$/.test(q.get('dp') || '') ? [...q.get('dp')].map(Number) : null,
    sphereChart,
    ball: far?.ball ?? (model.kind === 'E' ? ballOf(q.get('ball')) : null),
    named: !!print,
    print,
    scrollFrame: model.kind === 'H' || (model.kind === 'E' && !model.euclid) ? readScrollFrame(q.get('sf')) : null,
    theta: Array.from({ length: n }, (_, f) => (Number.isFinite(a[f]) ? a[f] : 0)),
    eye: eye.length >= 3 && eye.length <= 5 && eye.every(Number.isFinite) ? { az: eye[0], el: clamp(eye[1], -Math.PI / 2, Math.PI / 2), zoom: clamp(eye[2], 0.45, 3.5), roll: eye[3] ?? 0, ...(eye[4] ? { rolled: eye[4] } : null), ...stands } : { ...eye0, ...stands },
    // (a surface that is cut another way than it opens has its shape only when that is made, page-body.js: it is asked for the one it opens with. Till Thu 24 Dec 2026 333∗ and oo, cut and in Plain, came back in their print)
    unpainted: !!(printedShape(model) || homeShape(model)) && (q.get('coat') === 'plane' || q.get('coat') === 'plain' || q.get('print') === 'plane' || q.get('print') === 'plain'),
    sv: /^[a-z][a-z0-9_-]{0,23}$/.test(q.get('sv') || '') ? q.get('sv') : '',
    g: q.get('g') || '',
    s: q.get('s') || '',
    over: Math.min(9, /~*$/.exec(q.get('s') || '')[0].length),
    tabNamed: q.has('tab'),
    tab: q.has('tab') ? (q.get('tab') === 'surface' ? 'surface' : 'pattern') : defaultTabOf(model),
    // (Play does not go with the scissors on. So an address that plays and says nothing of them, as Orbiflow Mini writes it, opens without them. Until Tue 29 Dec 2026 it stood still on 22×, ××, ∗2222 and whatever else opens with them on)
    dec: q.has('dec') ? q.get('dec') !== '0' : !!q.get('s') || (q.get('play') !== '1' && decByDefault(model, false)),
    info: q.has('info') && q.get('info') !== '0' && q.get('info') !== '',
    infoAt: q.get('info') && q.get('info') !== '1' ? q.get('info') : null,
    gk: q.get('gk') === 'zip' ? 'zip' : null,
    zip: q.has('zip') && /^\d+(\.\d+)?$/.test(q.get('zip')) ? Number(q.get('zip')) : null,
    patch: patchStands(q.get('patch')),
    unf: q.has('unf') && q.get('unf') !== '' && Number.isFinite(Number(q.get('unf'))) ? clamp(Number(q.get('unf')), 0, 1) : null,
    side: /^(?:front|back)$/.test(q.get('side') || '') ? q.get('side') : '',
    hand: handOf(q.get('hand'), KAPPA[model.kind]),
    go: q.get('play') === '1',
    printPaused,
    printTime: printPaused && time >= 0 && time <= 1e9 ? time : null,
    path: pathOf((k) => q.get(k)),
    centreAt: centreAtOf(q.get('at')),
    marks: q.has('marks') ? q.get('marks') !== '0' : null,
    jets: q.get('jets') === 'fill' ? 'fill' : q.get('jets') === 'glow' ? 'glow' : null,
    jetStyle: q.get('print') === 'jets' ? parseJetStyle(q.get('tune')) : null,
    wells: /^(0|[1-9]\d{0,3})$/.test(q.get('wells') || '') ? Number(q.get('wells')) : null,
    nozzle: Number.isFinite(nozzle) ? nozzleOf(nozzle) : null,
    visc: viscRaw !== null && Number.isFinite(viscRaw) ? clamp(viscRaw, 0, 1) : null,
    // (each null where it does not say it, or says no such thing: then the Waves have it as the page opens with them. A number is held to its slider's ends and steps, and the third to those of the equation that is said; where that is none of these, the third is another's and says nothing here)
    field: { equation, size: fieldSizeOf(numberIn('size')), shape: eq && !equation ? null : shapeOf(equation, numberIn('shape')) },
    tc: /^(?:[a-z0-9._]{2,120}|w_[a-z0-9._]{2,600})$/.test(q.get('tc') || '') ? q.get('tc') : '',   // (w_: from Orbiflow Mini, by the walls of a piece, which has up to 78)
    each: /^(?:c[0-7]{1,99}(?:_t(?:r?[0-9ab]){1,99})?|t(?:r?[0-9ab]){1,99})$/.test(q.get('each') || '') ? q.get('each') : '',
    fig: /^[0-7](?:\.[0-7]){0,7}_\d{1,2}r?$/.test(q.get('fig') || '') ? q.get('fig') : '',
    copy: /^(?:[0-7](?:\.[0-7]){0,7}_\d{1,2}r?|-?\d{1,7}(?:_-?\d{1,7}(?:\.5)?){5})$/.test(q.get('copy') || '') ? q.get('copy') : '',
    inks: q.get('inks') === 'own' ? 'own' : q.get('inks') === 'kind' ? 'kind' : null,
    cut: /^[a-z][a-z0-9]{1,15}$/.test(q.get('cut') || '') ? q.get('cut') : '',
    drawn: q.get('print') === 'draw' && /^[\w-]{1,4000}$/.test(q.get('drawn') || '') ? q.get('drawn') : '',
  };
}
