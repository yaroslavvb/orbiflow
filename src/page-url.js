// page-url.js — the page's address, kept to what is on the screen, and a page opened from one. What the words of an
// address are is page-address.js.
//
//   address()               the address is written anew, once the pattern rests: after a choice
//   touch()                 the same for what a hand changes many times a second: once it has changed no more for REST_MS, and both pictures rest
//   flush()                 it is written now, whatever moves: the page is about to be left, or its address to be read
//   waits()                 is there a change that waits to be written?
//   addressNow()            the address of what is on the screen, written already or waiting to be; while it waits, no older than REST_MS
//   miniAddress()           the same view in Orbiflow Mini (mini-link.js)
//   fullAddress()           what it would be now
//   openLook(model, hash)   a surface, as an address has it
//   noteFresh(v)            a surface has opened with no address: how it stands is what a bare one shows

import { encode, endTokens, viewToken } from './model.js';
import { PRINTS } from './print-kinds.js';
import { firstEye } from './printed-shapes.js';
import { layoutToken } from './figure-layout.js';
import { defaultEuclidChart, euclidChartOf } from './euclid-chart.js';
import { tcAddressText, tcTextIn } from './fluid-domain.js';
import { tcCopyWord, tcStanding } from './tc-kernel.js';
import { tcEachWord } from './jet-copies.js';
import { miniHome, miniLink } from './mini-link.js';
import { asMiniHasIt } from './mini-shape.js';
import { miniView } from './mini-view.js';
import { deepToTold } from './hyp-deep-zoom.js';
import { wayFrom } from './play-told.js';
import { fullAddress as buildFullAddress, lookOf as parseLookOf, undrawn } from './page-address.js';

export function createPageUrl({ page, ask, parts, dom: { framed } }) {
  const print = page.print;
  const { viewOf, activeSphereChart, activeEuclidChart, marksOn, marksDefault } = ask;

  // (and what an address without an eye stands for: the figure as no hand has turned it, on whichever side its print has its ink: gl3.js, homeAt. Once Unfold is up a page that opens there knows nothing of that side, for the print is its own)
  const EYE0 = { az: -0.32, el: 0.2, zoom: 1, roll: 0 };
  const firstOf = (m) => ({ ...EYE0, ...firstEye(m) });
  let fresh = { key: '', v: '', g: '' };
  /** A surface opened with no address: how it stands now (`v`, its view as it opened) is what a bare address would show. */
  function noteFresh(v) { fresh = { key: encode(page.view.m), v, g: layoutToken(page.figure.L, endTokens(page.view.m).of) }; }
  /** Play's path, and which copy of its line it goes along where a page opened there would not take it: in the frame that the address tells the picture in. */
  function pathTold(deep) {
    const path = parts.play.pathTold(), S = path.way && deepToTold(deep);
    return S ? { ...path, way: wayFrom(path.way, S) } : path;
  }
  function fullAddress() {
    parts.cuts.ensureLayoutFresh();
    const toplineOnNow = typeof document !== 'undefined' ? !document.documentElement.classList.contains('no-topline') : true, stands = parts.disc.placed(), hand = parts.guests.unfNow() ? parts.openHand.part() : null, led = parts.guests.unfNow() ? parts.openHand.asOpened() : null, tc = tcAddressText(page.view.m), plan = tc ? parts.timeColor.planNow() : null;   // (first: what is said below is what the last plan has)
    const homeEye = { ...EYE0, ...(parts.stage.home ?? firstEye(page.view.m)) };
    return buildFullAddress({
      m: page.view.m, viewOf, fresh, L: page.figure.L, chartKind: page.view.chartKind, sphereChart: activeSphereChart(), activeEuclidChart: activeEuclidChart(), opensIn: defaultEuclidChart,
      print, marksOn: marksOn(), marksDefault: marksDefault(),
      jetsLook: parts.fluid.getJetsLook(), jetsNozzle: parts.fluid.getNozzle(), jetsViscosity: parts.printMenu.getViscosity(), jetWells: parts.fluid.wellOverride(), jetStyle: parts.fluid.getJetStyle(), fieldLook: parts.fluid.getFieldLook(), tc, each: tc ? tcEachWord() : '', fig: tc ? parts.body.copyWord() : '', waveInks: parts.fluid.getWaveInks(),
      patZoom: page.view.patZoom, paneSize: ask.paneSize, viewOffset: stands.off,
      deepZoom: stands.deep,
      deepView: page.view.m && page.view.m.kind === 'H' && page.view.m.st ? page.view.m.st.view : null,
      deepPerm: page.view.m && page.view.m.kind === 'H' && page.view.m.st ? page.view.m.st.colorPerm : null,
      riemannView: page.view.riemannView, stageView: parts.stage.isHome?.() ? homeEye : parts.stage.view, eye0: parts.guests.unfNow() ? firstOf(page.view.m) : homeEye, sv: parts.surfaceViews.addressId(page.layout.mainTab),
      // (with the scissors on, a figure that comes apart in its two colours wears no print either way: Plain is what it goes back to. And from the end of Unfold it comes with the next picture)
      unpainted: print.torusMode === 'plane' || (print.unpainted && (print.torusMode === 'tiled' || (page.layout.decomposing && page.layout.mainTab === 'surface'))), sel: page.choice.sel, over: page.choice.over, mainTab: page.layout.mainTab, defaultTabOf: parts.layout.defaultTabOf,
      // (where Unfold has laid open the shape that the scissors cut, a page is to open with them for that. Else its own opens, whose copies come another way round: until Fri 25 Dec 2026 a tile of ∗22222 that a hand had slid stood 200 px off in a link)
      decomposing: page.layout.decomposing || (!!parts.guests.unfNow() && parts.body.isScissors()), aboutToken: parts.about?.about ? parts.about.about.token() : '', toyAsked: page.layout.toyAsked, toy: page.layout.toy, full: !!parts.chrome?.isFull(),
      guestKind: parts.guests.guestKinds.kind(),
      zipPos: parts.guests.zipNow() ? parts.guests.zipNow().pos() : null, zipView: parts.guests.zipNow()?.view() ?? null,
      unfPos: parts.guests.unfNow() ? parts.guests.unfNow().posAnew() : null, unfSide: parts.guests.unfNow() ? parts.loop.torusPrint.sideWord() : '', hand, led, copy: tcCopyWord((led ?? hand)?.stood ?? tcStanding(page.view.m.st), plan, !!tc),
      playPath: pathTold(stands.deep), centreAt: parts.places.keptPlace()?.id ?? null, isPlayingGo: parts.play.isOn(),
      printPaused: parts.play.isPrintPaused(),
      printTime: print.kind === 'clocks' ? parts.copies.clocksView.pausedAt() : print.kind === 'draw' ? parts.copies.drawView.pausedAt() : parts.fluid.getWaveTime(),
      debugParam: page.layout.urlDebug !== null && page.layout.urlDebug === toplineOnNow ? page.layout.urlDebug : null,
      theme: parts.theme.word(), drawn: print.kind === 'draw' ? parts.copies.drawUi.word() : '',
    });
  }

  /**
   * Did he choose the print that is up, and which does he want where the surface shows another, and which view of the hyperbolic plane? No address says it: one that names a print means it (page-load.js, takePrint), and nearly each
   * would be longer for this. The tab remembers it, by the words of the last addresses that it wrote. Until Fri 25 Dec 2026 a reload took the page's own Jets for a choice of his, and from then on the Surface did not open in the Quotient, nor the scissors in the
   * Pebbles. (The last few, and not the last alone: as a page is left it writes one more, and a browser that loads it again opens the one before. While anything moves the two are not the same)
   * And whose the drawing is that the address tells: his, and the browser's store has it as it was last, or a link's (draw-keep.js, open).
   */
  const WHOSE = 'orbiflow.print.whose', WHOSE_MOST = 4;
  let whose = [];
  try { const its = JSON.parse(sessionStorage.getItem(WHOSE)); if (Array.isArray(its)) whose = its; } catch { /* where a tab may keep nothing it is his choice, as in a link */ }
  function rememberWhose(words) {
    const now = { words, want: page.choice.printWant, chosen: page.choice.printExplicit, chart: page.choice.chartHis, lent: parts.copies.drawUi.isLent() };
    if (JSON.stringify(now) === JSON.stringify(whose[0])) return;
    whose = [{ ...now, aside: asideNow() }, ...whose.filter((x) => x?.words !== words)].slice(0, WHOSE_MOST);
    try { sessionStorage.setItem(WHOSE, JSON.stringify(whose)); } catch { /* as above */ }
  }
  /** { want, chosen, chart, lent }, as the tab remembers them of this address, or null. */
  function whoseIn(hash) {
    try { const words = decodeURIComponent(hash.replace(/^#/, '')), its = whose.find((x) => x?.words === words); return PRINTS.includes(its?.want) ? its : null; } catch { return null; }
  }
  /** The print that waits while Unfold is open (page-print.js, forUnfold), and in `words` the address as it is with that one up: what is set of a print stands in its own address alone, "Time + Color" too. */
  function asideNow() {
    const it = page.choice.printAside, { kind } = print;
    if (!it) return undefined;
    print.kind = it.kind;
    try { return { ...it, words: fullAddress() }; } catch { return undefined; } finally { print.kind = kind; }
  }

  // No address is written while a picture moves, for the motion pays for it. The browser draws its bar anew, and whatever
  // else follows the page's address reads the page again: an extension of a visitor's may go through the whole document each
  // time. On his M5 that took 20 to 45 ms, and a turn of the Surface, which was never asked whether it had ended, wrote three
  // addresses a second: more than a third of the pictures lost there from 12 to 23 Dec 2026 stood on that beat.
  // (The script's own element, five of the document's megabytes, takes itself out as it starts: page.template.html.)
  const REST_MS = 250;
  const inBar = () => (typeof location === 'undefined' ? '' : location.hash);
  let addrTimer = 0, touchedAt = -Infinity, bar = inBar();   // (`bar`: the words in the bar, as they were last put there or read)
  const askAgain = (ms) => { clearTimeout(addrTimer); addrTimer = setTimeout(onceStill, ms); };
  /** How long to wait before asking again whether the pattern rests, ms; 0: it does. */
  function patternMoves(now) {
    if (page.figure.phases.length || page.hand.glide) return 300;
    if (page.hand.pendingSlide || now < page.hand.slideUntil) return Math.max(80, Math.ceil(page.hand.slideUntil - now) + 20);
    return parts.disc && (parts.disc.hasHand() || parts.disc.moving()) ? REST_MS : 0;
  }
  function address() {
    told.at = -Infinity;
    const ms = patternMoves(performance.now());
    if (ms) askAgain(ms); else write();
  }
  function touch() { touchedAt = performance.now(); if (!addrTimer) askAgain(REST_MS); }
  /** Whatever waits is written here: once the pattern rests, the figure too, and the hand has changed nothing for REST_MS (the pause between two strokes of a scroll is no rest). */
  function onceStill() {
    // (and a play of Unfold goes on under a hand that slides what lies open, and while that comes back before the tile folds up; and one of Zip it up under a hand that turns the patch)
    const now = performance.now(), moves3 = parts.layout.shown3() && (parts.stage.wheeling() || parts.guests.unfNow()?.busy() || parts.guests.zipNow()?.busy());
    const ms = Math.max(patternMoves(now), moves3 ? REST_MS : 0, touchedAt + REST_MS - now);
    if (ms > 0) askAgain(ms); else write();
  }
  function flush() { if (page.view.m) write(); }
  const waits = () => addrTimer !== 0;
  // The meters ask at every step of a slider and of a pinch, and to put an address together takes a millisecond and more:
  // while one waits, its words are made four times a second at most, and at once after a choice.
  let told = { at: -Infinity, m: null, words: '' };
  function addressNow() {
    // (a slider in motion leaves the figure's layout for later, page-cuts.js: it is not made for this)
    if (!waits() || page.figure.layoutStale) return page.layout.addrLast;
    const now = performance.now(), m = page.view.m;
    if (now - told.at >= REST_MS || told.m !== m) {
      try { told = { at: now, m, words: fullAddress() }; } catch { return page.layout.addrLast; }
    }
    return told.words;
  }
  function write() {
    clearTimeout(addrTimer); addrTimer = 0;
    // (other words than those: somebody has typed an address, and its hashchange is on the way; what is written now would take its place)
    if (inBar() !== bar) { bar = inBar(); touch(); return; }
    let a;
    try { a = fullAddress(); } catch { return; }
    rememberWhose(a);
    if (a === page.layout.addrLast) return;
    const previous = page.layout.addrLast;
    page.layout.addrLast = a;
    try { history.replaceState(null, '', '#' + a); } catch { /* ignore */ }
    bar = inBar();
    // Zip can cover the Surface without another draw of the canvas.
    if (previous && !page.figure.addrQuiet) parts.meters.getSkipLog()?.onAddressChange('#' + undrawn(previous));
    if (framed) { try { window.parent.postMessage({ type: 'ss-hash', hash: '#' + a.replace(/[^A-Za-z0-9_.=&/-]/g, (ch) => '%' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')) }, '*'); } catch { /* ignore */ } }
  }
  function lookOf(hash, model) { return parseLookOf(hash, model, { prints: PRINTS, eye0: firstOf(model), flatChartOf: euclidChartOf, defaultTabOf: parts.layout.defaultTabOf, paneSize: ask.paneSize }); }
  function openLook(model, hash) {
    bar = inBar();
    const said = lookOf(hash, model), its = said.named ? whoseIn(hash) : null, waits = its?.aside?.words;
    // (what is set of the print that waits comes with it: only which print is on, and how the marks stand, is this address's own then)
    const look = waits ? { ...lookOf(waits, model), print: said.print, unpainted: said.unpainted, marks: said.marks } : said;
    look.whose = its;
    parts.load.load(model, { look, saved: /(?:^|[#&])v=./.test(hash) });
    if (look.go && !parts.play.takeUp({})) address();
  }

  /** The plan of the assignment that is on: the one that the print goes by, or, where that has none, too many copies for the Jets say, the one that needs no fluid. */
  const planOn = (m) => parts.timeColor.planNow() ?? parts.timeColor.clocksPlan(m, parts.timeColor.scrollBase(), true)?.tc ?? null;
  /**
   * This view in Orbiflow Mini, which has every surface as it opens: a slider that has moved is taken back and a cut is put away, with what is in the middle of the picture still there (mini-shape.js), and the colours and the times are said by what there is then.
   * (Until Wed 30 Dec 2026 they were said by their places in the list of the shape on the page: with a Length drawn out Mini had them on other generators, or refused them.) What Mini cannot have of them is left out: what time does to the colours by itself, a
   * permutation that is no shift of them all, and what the page itself has no picture for.
   */
  function miniAddress() {
    const m = page.view.m, back = asMiniHasIt(m, parts.charts.placeInMiddle()), its = back ?? m, plan = tcAddressText(m) ? planOn(m) : null, law = plan && back ? tcTextIn(plan, back) : null;
    const way = parts.play.isOn() ? parts.play.wayNow() : null, stands = miniView(its, ask.activeChart(), ask.zoomTold(), parts.disc, way);
    const moved = its === m ? null : { v: viewToken(its), copy: law ? law.copy : tcCopyWord(tcStanding(its.st), null, false) };
    // (by the name of Spin a ball goes about any axis there, once round in a period, as it does here once a hand has led it off a way with a name. By an angle it would go straight that way, at another pace)
    const spun = m.kind === 'S' && way && parts.play.pathTold().byName ? { dir: 'spin' } : null;
    return miniLink(fullAddress(), { chart: ask.activeChart(), v: viewToken(m), marks: marksOn(), tc: law?.text || null, stands: { ...moved, ...stands, ...spun } }, miniHome(location.href, parts.theme.FRAMED_ELSEWHERE));
  }
  return { noteFresh, fullAddress, miniAddress, address, touch, flush, waits, addressNow, openLook };
}
