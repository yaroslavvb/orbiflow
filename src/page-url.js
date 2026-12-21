// page-url.js — the page's address, kept to what is on the screen, and a page opened from one. What the words of an
// address are is page-address.js.
//
//   address()               the address is written anew, once the picture rests
//   touch()                 the same, a moment later: for what may change many times a second
//   fullAddress()           what it would be now
//   openLook(model, hash)   a surface, as an address has it
//   noteFresh(v)            a surface has opened with no address: how it stands is what a bare one shows

import { encode, endTokens } from './model.js';
import { PRINTS } from './print-kinds.js';
import { layoutToken } from './figure.js';
import { defaultEuclidChart, euclidChartOf } from './euclid-chart.js';
import { tcAddressText } from './fluid-domain.js';
import { fullAddress as buildFullAddress, lookOf as parseLookOf } from './page-address.js';

export function createPageUrl({
  page, ask, getFluid, framed, getStage, getDisc, getPageFidelity, getSurfaceViews, getAbout, ensureLayoutFresh, defaultTabOf,
  getGuestKinds, zipNow, unfNow, getPlayCtrl, keptPlace, load, getViscosity, getClocksView, getDrawView,
}) {
  const print = page.print;
  const { viewOf, activeSphereChart, activeEuclidChart, marksOn, marksDefault, clampPatZoom } = ask;

  const EYE0 = { az: -0.32, el: 0.2, zoom: 1, roll: 0 };
  let fresh = { key: '', v: '', g: '' };
  /** A surface opened with no address: how it stands now (`v`, its view as it opened) is what a bare address would show. */
  function noteFresh(v) { fresh = { key: encode(page.view.m), v, g: layoutToken(page.figure.L, endTokens(page.view.m).of) }; }
  function fullAddress() {
    ensureLayoutFresh();
    const toplineOnNow = typeof document !== 'undefined' ? !document.documentElement.classList.contains('no-topline') : true;
    return buildFullAddress({
      m: page.view.m, viewOf, fresh, L: page.figure.L, chartKind: page.view.chartKind, sphereChart: activeSphereChart(), activeEuclidChart: activeEuclidChart(), opensIn: defaultEuclidChart,
      print, marksOn: marksOn(), marksDefault: marksDefault(),
      jetsLook: getFluid().getJetsLook(), jetsViscosity: getViscosity(), jetWells: getFluid().wellOverride(), jetStyle: getFluid().getJetStyle(), tc: tcAddressText(page.view.m), waveInks: getFluid().getWaveInks(),
      patZoom: page.view.patZoom, viewOffset: getDisc().viewOffset(),
      deepZoom: getDisc().deep ? getDisc().deep() : null,
      deepView: page.view.m && page.view.m.kind === 'H' && page.view.m.st ? page.view.m.st.view : null,
      deepPerm: page.view.m && page.view.m.kind === 'H' && page.view.m.st ? page.view.m.st.colorPerm : null,
      deepBaseUnit: getDisc().RpxBase ? getDisc().RpxBase() : 400,
      riemannView: page.view.riemannView, stageView: getStage().view, eye0: EYE0, sv: getSurfaceViews().addressId(page.layout.mainTab),
      unpainted: print.torusMode === 'plane', sel: page.choice.sel, mainTab: page.layout.mainTab, defaultTabOf,
      decomposing: page.layout.decomposing, aboutToken: getAbout() ? getAbout().token() : '', toyAsked: page.layout.toyAsked, toy: page.layout.toy,
      guestKind: getGuestKinds().kind(),
      zipPos: zipNow() ? zipNow().pos() : null,
      unfPos: unfNow() ? unfNow().pos() : null,
      playPath: getPlayCtrl().getPath(), centreAt: keptPlace()?.id ?? null, isPlayingGo: getPlayCtrl().isOn(),
      printPaused: getPlayCtrl().isPrintPaused(),
      printTime: print.kind === 'clocks' ? getClocksView().pausedAt() : print.kind === 'draw' ? getDrawView().pausedAt() : getFluid().getWaveTime(),
      debugParam: page.layout.urlDebug !== null && page.layout.urlDebug === toplineOnNow ? page.layout.urlDebug : null,
    });
  }
  let addrTimer = 0;
  function address() {
    clearTimeout(addrTimer); addrTimer = 0;
    if (page.figure.phases.length || page.hand.glide) { addrTimer = setTimeout(address, 300); return; }
    const now = performance.now();
    if (page.hand.pendingSlide || now < page.hand.slideUntil) { addrTimer = setTimeout(address, Math.max(80, Math.ceil(page.hand.slideUntil - now) + 20)); return; }
    if (getDisc() && (getDisc().hasHand() || getDisc().moving())) { addrTimer = setTimeout(address, 250); return; }
    let a;
    try { a = fullAddress(); } catch { return; }
    if (a === page.layout.addrLast) return;
    const previous = page.layout.addrLast;
    page.layout.addrLast = a;
    try { history.replaceState(null, '', '#' + a); } catch { /* ignore */ }
    // Zip can cover the Surface without another draw of the canvas.
    if (previous && !page.figure.addrQuiet) getPageFidelity().getSkipLog()?.onAddressChange('#' + previous);
    if (framed) { try { window.parent.postMessage({ type: 'ss-hash', hash: '#' + a.replace(/[^A-Za-z0-9_.=&/-]/g, (ch) => '%' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')) }, '*'); } catch { /* ignore */ } }
  }
  function touch() { if (!addrTimer) addrTimer = setTimeout(address, 350); }
  function lookOf(hash, model) { return parseLookOf(hash, model, { prints: PRINTS, eye0: EYE0, flatChartOf: euclidChartOf, clampPatZoom, defaultTabOf }); }
  function openLook(model, hash) { const look = lookOf(hash, model); load(model, { look, saved: /(?:^|[#&])v=./.test(hash) }); if (look.go && !getPlayCtrl().takeUp({})) address(); }

  return { noteFresh, fullAddress, address, touch, openLook };
}
