// pane-walk.mjs — the old lines of src/disc.js that chose the pane's painters, as git has them at BASE (8ac5eda9, the
// commit the painters' lane P2 branched from: docs/reports/refactor/design/spec-painters.md, section 3, P2; the spec's
// 791c7f8 is older than db247b7f and 093ae8bf, which changed these lines), each block between its marks cut by
// `node tools/lib/plan-proof.mjs cut src/disc.js:<lines> --base 8ac5eda9` and never edited by hand, inside a function of
// the names the lines leave free. Between two blocks of one function stands only what stood for the old lines' bodies:
// what the old code then did, written down (a row tried, a world drawn). test/plan-pane.test.js sets each against
// src/plan-pane.js.

/** The commit the blocks are cut from. */
export const BASE = '8ac5eda9';
/** Each function's lines at BASE, as plan-proof's cutFaults takes them (name -> { from }). */
export const CUTS = Object.freeze({
  worldOld: { from: 'src/disc.js:565,568,604-605' },
  sphereTriesOld: { from: 'src/disc.js:639,680' },
  sphereKeepsOld: { from: 'src/disc.js:659-664,673' },
  flatFoldingOld: { from: 'src/disc.js:798-800,848-849' },
  flatRingOld: { from: 'src/disc.js:738,740-741,750,771,778-779' },
  flatKeepsOld: { from: 'src/disc.js:830,840' },
  planeGLOld: { from: 'src/disc.js:888,899-903,908-909,918-934,943-947' },
  planeMeshOld: { from: 'src/disc.js:951-952,956-959,969' },
  planeKeepsOld: { from: 'src/disc.js:1015-1033,1049-1050' },
  planeShutterOld: { from: 'src/disc.js:1067,1070-1074,1075,1081' },
});

/**
 * Which world D.draw drew a frame in: its dispatch, with D.draw's own names as they were (the options `o`, the disc `D`
 * for its flat chart, the frame's record `f`) and the four worlds handed in (the twin hands ones that answer their
 * name).
 */
export function worldOld({ o, D, f, drawBad, drawSphere, drawProjected, drawPlane }) {
  //<<< src/disc.js:565
    if (o.kind === 'B') return drawBad(o, f);
  //>>>
  //<<< src/disc.js:568
    if (o.kind === 'S') return drawSphere(o, f);
  //>>>
  //<<< src/disc.js:604-605
    if (o.kind === 'E' && D.euclidChart !== 'plane') return drawProjected(o, f);
    return drawPlane(o, f);
  //>>>
}

/** The sphere's rows in turn: chain-gl's sphere where the old condition held, then the 2D painting (drawSphere). */
export function sphereTriesOld({ isFluid, o, chainGL }) {
  const tries = [];
  //<<< src/disc.js:639
    if (!isFluid && o.sphereCanonScene && chainGL && chainGL.isReady() && typeof chainGL.renderSphere === 'function') {
  //>>>
      tries.push('sphere-gl');
  //<<< src/disc.js:680
    }
  //>>>
  return { tries, last: 'sphere-2d' };
}

/**
 * What #c2 kept over the sphere chain-gl drew: its rim alone where the old condition held, else the overlay; and what
 * the lines before it made of chain-gl's answer, which the row still makes (skipMarksDraw, hasNamesS, the record's
 * unblurredMarks).
 */
export function sphereKeepsOld({ o, marksOff, chainGL, drew }) {
  let keeps = 'full';
  //<<< src/disc.js:659-664
        const hasNamesS = !!(o.names && o.names.some(Boolean));
        const sphereInfo = chainGL.blurInfo ? chainGL.blurInfo() : null;
        const sphereBlurActive = !!(sphereInfo && sphereInfo.blurActive && sphereInfo.marksInTex !== false);
        const skipMarksDraw = marksOff || sphereBlurActive;
        drew.unblurredMarks = !!(!skipMarksDraw && sphereInfo && sphereInfo.blurActive);
        if (skipMarksDraw && !hasNamesS) {
  //>>>
          keeps = 'rim';
  //<<< src/disc.js:673
        }
  //>>>
  return { keeps, hasNamesS, skipMarksDraw };
}

/**
 * Whether the projected world's GL try asked the folding pass (tryProjectedGL): its condition, the pass made (here by
 * `makePass`, which answers the pass the cell has, or null) and its members looked at.
 */
export function flatFoldingOld({ isFluid, over, hasAnyWeaveE, hasAnyCollarE, o, canUseChainGL, makePass }) {
  let domainGLPass = null, tried = false;
  const ensureDomainGLPass = () => { domainGLPass = makePass(); };
  //<<< src/disc.js:798-800
    if (!isFluid && !over && !hasAnyWeaveE && (!hasAnyCollarE || canUseChainGL(o.collar)) && o.useDomainGL !== false) {
      ensureDomainGLPass();
      if (domainGLPass && domainGLPass.canRender && domainGLPass.render) {
  //>>>
        tried = true;
  //<<< src/disc.js:848-849
      }
    }
  //>>>
  return tried;
}

/**
 * The ring's rows in turn where the folding pass did not draw (drawProjected): the print's own mesh where its condition
 * held, then the picture made on the pool (the 2D shutter, tried wherever the ring turned enough), and what stood last
 * when neither took it: the pool's picture where a print was under the pane, else the surface on #c2. Each try is
 * written down where it stood, as if it could not draw.
 */
export function flatRingOld({ D, isFluid, underPaint, over, o, chainGL, marksOff, f, ringOuterPx, Ge, viewE }) {
  const tries = [];
  let last = 'flat-2d';
  //<<< src/disc.js:738
      const ringCanBlur = !!(D.euclidChart === 'ring' && (!isFluid || underPaint) && !over && o.motion && o.motion.open > 0 && chainGL && chainGL.isReady());
  //>>>
  //<<< src/disc.js:740-741
      const ringTravel = ringCanBlur ? Math.abs(2 * o.motion.X.k) * o.motion.open * ringOuterPx(Ge, viewE?.[5]) : 0;
      if (ringTravel >= 1.5) {
  //>>>
  //<<< src/disc.js:750
        if (underPaint && o.underMesh && marksOff && !f.chosen && !o.preview && !o.names?.some(Boolean) &&
  //>>>
            tries.push('mesh')) {
          // (the mesh tried; where it drew, the world ended here)
        }
        tries.push('2d-blur');
  //<<< src/disc.js:771
        if (underPaint) {
  //>>>
          last = 'pool';
  //<<< src/disc.js:778-779
        }
      }
  //>>>
  return { tries, last, ringTravel };
}

/** What #c2 kept over the flat chart the folding pass drew: its rim alone where the old condition held, else the overlay. */
export function flatKeepsOld({ glCones, glLines, glSegs, hasNames, hasPreview, hasRing, hasSelOverlay, marksOff, chosen }) {
  let keeps = 'full';
  //<<< src/disc.js:830
            if (glCones && glLines && glSegs && !hasNames && !hasPreview && !hasRing && !hasSelOverlay && !(marksOff && chosen)) {
  //>>>
              keeps = 'rim';
  //<<< src/disc.js:840
            }
  //>>>
  return keeps;
}

/**
 * The plane's GL tries (tryPlaneGL): the folding pass where its condition held, made first; where it did not draw,
 * what chain-gl was then to draw of the plane, and its strands tried where any. The pass is the cell's (`makePass`);
 * each try answers as the cell says (`foldingDraws`, `strandsDraws`); what the strands' try was handed is written down.
 */
export function planeGLOld({ isFluid, chainGL, o, over, flag, canUseChainGL, makePass, isOutlineOnlyCollar, effMotion, eMaxTravelPx, psuMaxTravel, W, H, cx, cy, D, isUhp, G, Rpx, forgetDomain, foldingDraws, strandsDraws }) {
  const tries = [];
  let usedGL = false, glWeave = false, glCommas = false, strandsArgs = null;
  let domainGLPass = null;
  const ensureDomainGLPass = () => { domainGLPass = makePass(); };
  //<<< src/disc.js:888
    if (!isFluid && chainGL && chainGL.isReady() && (o.kind === 'H' || o.kind === 'E') && !over) {
  //>>>
  //<<< src/disc.js:899-903
      const hasAnyWeave = !!(o.weave && o.weave.length);
      const hasAnyCommas = !!(o.commas && o.commas.polys && o.commas.polys.some(Boolean));
      const hasAnyCollar = !!(o.collar && o.collar.length);
      ensureDomainGLPass();
      if (o.useDomainGL !== false && !hasAnyWeave && (!hasAnyCommas || !!flag('commas.gl')) && (!hasAnyCollar || canUseChainGL(o.collar)) && domainGLPass && domainGLPass.render && (!domainGLPass.isReady || domainGLPass.isReady())) {
  //>>>
        tries.push('folding');
        if (foldingDraws()) {
  //<<< src/disc.js:908-909
          usedGL = true;
          glCommas = hasAnyCommas;
  //>>>
        } else {
          forgetDomain();
        }
  //<<< src/disc.js:918-934
      } else {
        forgetDomain();
      }
      if (!usedGL) {
        const glChain = !hasAnyWeave && canUseChainGL(o.collar);
        const outlineOnly = isOutlineOnlyCollar(o.collar);
        const glPlainWeave = !glChain && hasAnyWeave && !o.woven && !hasAnyCollar && !hasAnyCommas && !!flag('weave.gl');
        const glKagome = !glChain && hasAnyWeave && !!o.woven && !hasAnyCollar && !hasAnyCommas;
        glWeave = glPlainWeave || glKagome;
        const commasAtRest = !!flag('commas.glRest');
        const willMotionBlurCommas = !commasAtRest && !!(effMotion && effMotion.open > 0) && (
          (effMotion.zoomTravelPx || 0) >= 1.5 || (o.kind === 'E'
            ? eMaxTravelPx(effMotion.X, effMotion.open, W, H, cx, cy, D.scaleE) >= 1.5
            : psuMaxTravel(effMotion.X, effMotion.open) * (isUhp ? G.S : Rpx) >= 1.5)
        );
        glCommas = !hasAnyWeave && (!glChain || outlineOnly) && hasAnyCommas && (!hasAnyCollar || outlineOnly) && !!flag('commas.gl') && (commasAtRest || willMotionBlurCommas);
        if (glChain || glWeave || glCommas) {
  //>>>
          tries.push('strands-gl');
          strandsArgs = { glChain, glWeave, glKagome, glCommas };
          usedGL = strandsDraws();
  //<<< src/disc.js:943-947
        }
      }
    } else {
      forgetDomain();
    }
  //>>>
  return { tries, usedGL, glWeave, glCommas, strandsArgs };
}

/** Whether the plane's print that paints its own mesh was tried through chain-gl's shutter (tryPlaneGL). */
export function planeMeshOld({ o, conesShown, selC, selK, marksOff, chosen, tags, showRungs, underPaint, over, funnels, chainGL, isRingOrder }) {
  let mesh = false;
  //<<< src/disc.js:951-952
    const hasRingOrder = !!(o.orders && o.orders.some(isRingOrder)) && conesShown.length > 0;
    const hasSelOverlay = selC.size > 0 || selK.size > 0 || !!(o.mark && o.mark.size > 0);
  //>>>
  //<<< src/disc.js:956-959
    const canMeshMarks = marksOff
      ? (!chosen && (o.kind === 'H' || (!o.names?.some(Boolean) && !tags.list.length)))
      : (!hasRingOrder && !showRungs && !hasSelOverlay && (o.kind === 'H' || o.kind === 'E'));
    if (underPaint && o.underMesh && canMeshMarks && !over && !funnels && !o.preview && o.motion?.open > 0 && chainGL?.isReady()) {
  //>>>
      mesh = true;
  //<<< src/disc.js:969
    }
  //>>>
  return mesh;
}

/** What #c2 kept over the plane the GL drew (planeRimOnly): its rim alone where the old conditions held, else the 2D layer. */
export function planeKeepsOld({ usedGL, glDrewCones, marksOff, conesShown, glInfo, o, glDrewLines, over, linesShown, glidesShown, showRungs, glDrewSegs, segsShown, tags, selC, selK, hasRingOrder }) {
  // (hasIdeal, below, asks for the marks of the cusps where the GL had not drawn them. Since Mon 28 Dec 2026 no GL painter draws them, and the pane lays them over the rim that it keeps: disc.js, layCusps. So there are none to ask for)
  const glDrewIdeal = false, idealShown = null;
  let keeps = 'full';
  //<<< src/disc.js:1015-1033
    if (usedGL && (glDrewCones || (marksOff && !conesShown.length && !!glInfo && (!!glInfo.blurActive || !!o.captureSharp)))) {
      let hasLineArt = false;
      if (!glDrewLines && o.kind === 'H' && !over && linesShown) {
        for (let i = 0; i < linesShown.length; i++) if (linesShown[i].mirror || linesShown[i].cross || linesShown[i].arc) { hasLineArt = true; break; }
      }
      if (!glDrewLines && o.kind === 'E' && !over) {
        if (glidesShown && glidesShown.length) hasLineArt = true;
        else if (linesShown) {
          for (let i = 0; i < linesShown.length; i++) if (linesShown[i].mirror || linesShown[i].cross || linesShown[i].open) { hasLineArt = true; break; }
        }
      }
      const hasRungs = showRungs;
      const hasSegs = !glDrewSegs && !over && !!(segsShown && segsShown.length);
      const hasPreview = !!(o.preview && o.preview.a);
      const hasIdeal = !glDrewIdeal && !!(o.kind === 'H' && idealShown && idealShown.length);
      const rest = o.rest === undefined ? true : !!o.rest;
      const hasNames = !!(o.names && (tags.list.length > 0 || tags.fresh || tags.force || (rest && o.names.some(Boolean))));
      const hasSelOverlay = selC.size > 0 || selK.size > 0 || !!(o.mark && o.mark.size > 0);
      if (!hasLineArt && !hasRungs && !hasSegs && !hasPreview && !hasIdeal && !hasNames && !hasRingOrder && !hasSelOverlay) {
  //>>>
        keeps = 'rim';
  //<<< src/disc.js:1049-1050
      }
    }
  //>>>
  return keeps;
}

/** Whether the plane's picture went through chain-gl's 2D shutter where no GL row drew it, or was painted on #c2 (drawPlane2D). */
export function planeShutterOld({ isUhp, G, Rpx, isFluid, underPaint, o, usedGL, over, chainGL, eMaxTravelPx, psuMaxTravel, W, H, cx, cy, D }) {
  //<<< src/disc.js:1067
    const chartScale = isUhp ? G.S : Rpx;
  //>>>
  //<<< src/disc.js:1070-1074
    const wants2DBlur = (!isFluid || !!underPaint || o.exposeGenerators) && !usedGL && !over && !!(o.motion && o.motion.open > 0 && chainGL && chainGL.isReady()) && (
      o.kind === 'E'
        ? eMaxTravelPx(o.motion.X, o.motion.open, W, H, cx, cy, D.scaleE) >= 1.5
        : psuMaxTravel(o.motion.X, o.motion.open) * chartScale >= 1.5
    );
  //>>>
  let twoD = false;
  //<<< src/disc.js:1075
    if (!usedGL && !wants2DBlur) {
  //>>>
      twoD = true;
  //<<< src/disc.js:1081
    }
  //>>>
  return { wants2DBlur, twoD };
}
