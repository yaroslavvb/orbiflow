// fluid-settings.js — what the Fluid, the Jets, the Waves and the Ripples are set to: the Jets' look and style, the viscosity, the wells,
// the Waves' equation and its numbers, the Ripples' inks; the numbers of the engine those come to; and the set of jets, or of pebbles, that streams into the piece.

import { domainShapeKey, tcAddressText } from './fluid-domain.js';
import { MULTISCALE_DEFAULT } from './fluid-quality.js';
import { defaultJetStyle, jetOverrides, jetDyeFade } from './jet-style.js';
import { buildJets, carryJets, setJetLook, tcInk, TUNE as JET_TUNE, JET_ENGINE } from './jets.js';
import { turnedVelFade } from './jet-look.js';
import { jetWellPresets } from './jet-wells.js';
import { turnFor, tellHues } from './tc-turn.js';
import { tcInfo, tcTurns, tcUid } from './tc-store.js';
import { sigToken } from './model.js';
import { copiesOn } from './tc-inks.js';
import { nozzleOf } from './nozzle.js';
import { JETS_VISCOSITY } from './viscosity.js';
import { buildWaves, carryWaves, WAVE_TUNE } from './waves.js';
import { buildFields, carryFields, equationOf, EQUATION_IDS, FIELD_LOOK, shapeOf, sizeOf } from './fields.js';
import { JETS_PEN_LOOK } from './fluid-paint.js';
import { engineRetuning, engineTuning } from './plan-fluid-loop.js';

/**
 * What the picture says of a law of "Time + Color" that its fluid does not keep in full, or ''. `partial`: what is wrong with the sources
 * themselves, where some copies could be given none.
 *
 * A symmetry that turns time round is no law that a flow can be held to, for it loses its motion to friction whichever way its film is run. The flow is
 * held to the symmetries that keep time's direction, and has the others by its jets, of which those in the copies whose value turns time round catch
 * what the rest blow (fluid-turn-gl.js). Where they do, nothing need be said. ("Only the sources follow the offsets" stood on strips and rosettes,
 * whose fluid was held to no offset until Sun 27 Dec 2026: no surface is left out now.)
 */
export function lawSaid(domain, partial = '') {
  const { tc } = domain;
  if (tc.holdProblem) return tc.holdProblem;
  if (tc.turns) {
    // (first the sources that are not all placed: they do not keep the reversal either)
    if (partial) return partial;
    if (!turnFor(domain)) return 'Only the sources follow the time reversal. The fluid does not run backwards on this surface yet.';
  }
  return partial;
}

/**
 * The settings of one loop. `loop` is the loop's record (fluid-loop-state.js), `ask` its questions, `strokeRound` the strokes
 * that come again (stroke-round.js: while any does, the ink fades by their period), `showEngine` and `syncUI` the loop's own,
 * and `devLoop` the device as the plan's levers are handed it.
 */
export function createFluidSettings({ deps, loop, ask, strokeRound, fluidGL, devLoop, reqFrame, showEngine, syncUI }) {
  const { isWaves, isFields, standsIn, styledJets, isClocksOverlay, usesFluidLayer, overlayEngaged, turnWanted } = ask;

  // ---- the look and the style of the Jets, and the engine's numbers

  const PEN = { ...JETS_PEN_LOOK };                           // (tools may try other numbers: jetsTune({ pen }))
  const brushKick = () => styledJets() ? loop.styleOverrides.kick ?? 1 : 1;
  /** Whether the assignment that is on for the surface turns time round. (Told from the assignment, for an address's style is taken up before there is a piece; where the piece is there, by whether it can be worked on it.) */
  function turned() {
    const m = deps.getModel();
    return tcTurns() && !!tcAddressText(m) && (!loop.fluidDomain || loop.fluidDomainKey !== domainShapeKey(m) || !!turnFor(loop.fluidDomain));
  }
  const getJetStyle = () => ({ ...defaultJetStyle(loop.jetsLook, turned()), ...loop.styleOverrides });
  function setJetStyle(patch, quiet = false) {
    loop.styleOverrides = jetOverrides(loop.jetsLook, loop.styleOverrides, patch, turned());
    if (!quiet) {
      if (styledJets()) applyEngineTuning('jet-style');
      deps.onJetStyle?.();
    }
    return getJetStyle();
  }

  /** What of the style is not the engine's own: what a visitor has set, and where time runs backwards all of it (jet-style.js). */
  const styleNow = () => (!styledJets() ? {} : turned() ? getJetStyle() : loop.styleOverrides);
  function jetFade() {
    const { trail } = styleNow();
    return strokeRound.dyeFade(trail != null ? jetDyeFade(trail) : JET_ENGINE.dyeFade);
  }
  /**
   * The engine's numbers under the Jets, on this domain. A rosette's plane has no ground to fill: it is dark where no
   * ink has come, and its ink thins out towards the edge of its fluid. A seep would lay a dim floor all the way to
   * that edge and draw it as a line. And where time turns round it would keep all old ink as strong as that floor, where the stronger of two inks
   * has nearly all of a place for being the younger: half of the picture was both at once.
   */
  const jetEngineFor = (domain) => ({
    ...JET_ENGINE, viscosity: loop.jetsViscosity, multiscale: loop.jetsMultiscale, dyeOnly: false,
    seep: (domain && (domain.rosette || domain.hasFunnel)) || isClocksOverlay() || (styledJets() && turned())
      || (styledJets() && deps.isDark?.() && loop.jetsLook === 'glow') ? 0 : JET_ENGINE.seep,
    curl: styleNow().curl ?? JET_ENGINE.curl,
    dyeFade: jetFade(),
    ...(styledJets() && turned() ? { velFade: turnedVelFade(domain) } : null),
  });
  /** What the Fluid print is told beyond its own numbers: the two things the list of prints sets for every ink. */
  const fluidTuning = () => ({ viscosity: loop.jetsViscosity, multiscale: loop.jetsMultiscale, dyeOnly: false });

  // (what the levers read, filled before each call)
  const tuningIn = { printKind: '', jetsTuning: null, fluidTuning: null }, retuningIn = { printKind: '', jetsTuning: null, fluidTuning: null };
  const fill = (s, printKind, domain) => { s.printKind = printKind; s.jetsTuning = jetEngineFor(domain); s.fluidTuning = fluidTuning(); return s; };
  /** The engine's numbers for a print that begins on the piece `domain`. */
  const numbersFor = (printKind, domain) => engineTuning(devLoop, fill(tuningIn, printKind, domain));
  // (the ink over the Clocks is the Jets', with nothing that fills the ground)
  const overClocks = (domain) => ({ ...numbersFor('jets', domain), seep: 0 });

  function applyEngineTuning(reason) {
    if (!usesFluidLayer()) return;
    if (isClocksOverlay() && !overlayEngaged()) { reqFrame(reason); return; }
    const tuned = engineRetuning(devLoop, fill(retuningIn, isClocksOverlay() ? 'jets' : deps.getPrintKind(), loop.fluidDomain));
    fluidGL.setTuning(isClocksOverlay() ? { ...tuned, seep: 0 } : tuned);
    loop.fluidNeedsRender = true;
    reqFrame(reason);
  }

  /** The strokes that come again have another period now: the ink fades by it. */
  function tuneForRound() {
    fluidGL.setTuning(isClocksOverlay() ? overClocks(loop.fluidDomain) : jetEngineFor(loop.fluidDomain));
  }

  /** The engine over the Clocks, on the piece `dom`: the ink that is there stays where `preserve` says so. */
  function activateClocksGL(dom, preserve = false, remap = null) {
    if (!dom) return;
    if (!fluidGL.isActive()) showEngine(true);
    fluidGL.setTuning(overClocks(dom));
    fluidGL.setDomain(dom, {
      jetGrid: null,
      preserve: !!(preserve && loop.hasOverlayInk),
      remapM: remap?.M ?? null,
      remapWays: remap?.ways ?? null,
      over: remap,
      burst: false,
      chart: typeof deps.getChartKind === 'function' ? deps.getChartKind() : undefined,
    });
    if (!preserve || !loop.hasOverlayInk) fluidGL.clear();
  }

  /** Set normalized fluid/jets viscosity in [0, 1] (default JETS_VISCOSITY). */
  function setViscosity(v) {
    const next = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : JETS_VISCOSITY;
    loop.jetsViscosity = next;
    JET_ENGINE.viscosity = next;
    applyEngineTuning('jets-viscosity');
    return loop.jetsViscosity;
  }

  /** Set how large the Jets' nozzles are (nozzle.js). The flow goes on as it was, and the ink of the new size comes with the next step (of a stopped print: fluid-step.js, growOn). */
  function setNozzle(v) {
    const next = nozzleOf(v);
    if (next === loop.jetsNozzle && JET_TUNE.ink === next) return next;
    loop.jetsNozzle = JET_TUNE.ink = next;
    if (deps.getPrintKind() === 'jets') { loop.fluidNeedsRender = true; reqFrame('jets-nozzle'); }
    return next;
  }

  function setMultiscale(on) {
    loop.jetsMultiscale = typeof on === 'boolean' ? on : MULTISCALE_DEFAULT;
    applyEngineTuning('jets-multiscale');
    return loop.jetsMultiscale;
  }

  /** Put a look of the Jets on (`glow` or `fill`). The ink that is in the picture stays, and goes on under the new rule. */
  function setJetsLook(name, quiet = false) {
    const next = name === 'fill' ? 'fill' : 'glow';
    if (next !== loop.jetsLook || JET_TUNE.flash !== (next === 'glow' ? 1 : 0)) {
      loop.jetsLook = setJetLook(next);
      if (deps.getPrintKind() === 'jets') { fluidGL.setTuning(jetEngineFor(loop.fluidDomain)); loop.fluidNeedsRender = true; reqFrame('jets-look'); }
    }
    // (an address that is being opened asks quietly: the stage's words are another print's until the loop has heard of this one, fluid-loop.js, applyOnLoad)
    if (!quiet) { syncUI(); if (deps.onJetsLook) deps.onJetsLook(loop.jetsLook); }
    return loop.jetsLook;
  }

  // ---- the set: the jets and their wells, the Waves' equation on its piece, or the Ripples' pebbles

  let wellPlan = null, requestedWells = null;
  let scheduleProblem = '', feedbackProblem = '', statusUid = -1, nextFeedbackCheck = 0;

  const buildSet = (m, domain) => (isWaves()
    ? buildWaves(m, domain, null, loop.jetSet && loop.jetSet.waves ? loop.jetSet : null)
    : isFields() ? fieldSet(m, domain) : buildJets(m, domain));
  /** A new set takes the old one's place: the jets keep their strength (jets.js), the pebbles their time, and the field goes on where it can (fields.js). */
  const carrySet = (prev, next, cutFrom = null) => (next?.waves ? carryWaves(prev, next) : next?.fields ? carryFields(prev, next) : carryJets(prev, next, cutFrom));
  /** The Waves go by the assignment's plan on the surface's own piece, as the Swirls do: the page has it. */
  function fieldSet(m, domain) {
    const set = buildFields(m, domain, deps.getPlan?.(m, domain)?.tc ?? null, { ...FIELD_LOOK, ...known(loop.fieldLook) });
    if (set) set.model = m;
    return set;
  }
  const known = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined));

  // Keep an unsuccessful plan's reason with the committed picture. A different
  // print can ask the shared planner for the same surface at a higher limit.
  function scheduleStatus(m, set) {
    if (!set || set.waves || set.fields || !tcAddressText(m)) return '';
    const { fluidDomain } = loop, tc = fluidDomain?.tc;
    if (!tc) return 'No solution found. ' + (tcInfo().problem || 'These offsets could not be applied.');
    const perSource = new Map();
    for (const j of set.jets) perSource.set(j.src, (perSource.get(j.src) || 0) + 1);
    return lawSaid(fluidDomain, [...perSource.values()].some(n => n !== copiesOn(fluidDomain)) ? 'No complete loop found. Some jet copies could not be placed.' : '');
  }
  function loopProblem() {
    if (statusUid !== tcUid() || !loop.jetSet || deps.getPrintKind() !== 'jets') return '';
    return scheduleProblem || feedbackProblem || wellPlan?.problem(loop.jetSet.wells) || '';
  }
  function checkFeedback() {
    const tc = loop.fluidDomain?.tc;
    if (!tc || (!tc.hold && !turnWanted()) || !loop.jetSet || standsIn() || loop.jetClock < nextFeedbackCheck) return;
    nextFeedbackCheck = loop.jetClock + 0.5;
    // (a card that cannot keep the film: said once it is known, and the sources go on following the reversal alone)
    const turned = turnWanted() ? fluidGL.turnStats() : null;
    const message = (turned && turned.stuck ? 'Only the sources follow the time reversal. ' + turned.problem : '')
      || (tc.hold ? fluidGL.holdStats?.()?.problem : '') || '';
    if (message !== feedbackProblem) {
      feedbackProblem = message;
      deps.onLoopStatus?.();
    }
  }

  // Keep the natural layout when no count was chosen. Apply the current
  // choice at commit, even if a slider rebuild started before the choice. (cutFrom: carryJets)
  function installSet(m, set, cutFrom = null) {
    wellPlan = set && !set.waves && !set.fields ? jetWellPresets(set, loop.fluidDomain, sigToken(m)) : null;
    if (wellPlan && requestedWells !== null) set = { ...set, wells: applyWellCount(requestedWells) };
    loop.jetSet = set && carrySet(loop.jetSet, set, cutFrom);
    loop.turnBack = null;
    const turn = loop.jetSet && !loop.jetSet.waves && !loop.jetSet.fields ? turnFor(loop.fluidDomain) : null;
    if (turn) {
      const vals = loop.fluidDomain.tc.vals;
      loop.turnBack = loop.jetSet.jets.map((j) => (vals[j.tcv] && vals[j.tcv].r ? 1 : 0));
      tellHues(turn, tcInk);
    }
    statusUid = tcUid();
    scheduleProblem = scheduleStatus(m, loop.jetSet);
    feedbackProblem = '';
    nextFeedbackCheck = 0;
    deps.onJetWells?.();
  }
  /** No set: there is no piece for one. */
  function dropSet() { loop.jetSet = wellPlan = null; }

  function applyWellCount(count) {
    const wells = wellPlan.choose(count);
    requestedWells = wells.length === wellPlan.natural ? null : wells.length;
    return wells;
  }

  function getJetWells() {
    return wellPlan ? { counts: wellPlan.counts.slice(), count: loop.jetSet.wells.length, natural: wellPlan.natural } : null;
  }

  function setJetWells(count) {
    if (!wellPlan || (count !== null && !wellPlan.counts.includes(count))) return getJetWells();
    const wells = applyWellCount(count);
    if (loop.jetSet.wells !== wells) {
      loop.jetSet = carryJets(loop.jetSet, { ...loop.jetSet, wells });
      loop.fluidNeedsRender = true;
      deps.onJetWells?.();
      reqFrame('jet-wells');
    }
    return getJetWells();
  }

  /**
   * The Ripples' colours: `kind`, one for each kind of feature (how the page opens), or `own`, every feature its
   * own (waves.js, WAVE_TUNE.inks). The page's, like the viscosity: it stays while surfaces and prints change. The
   * rings that are in the water take the new colours at once.
   */
  function setWaveInks(mode, quiet = false) {
    const next = mode === 'own' ? 'own' : 'kind';
    if (next !== WAVE_TUNE.inks) {
      WAVE_TUNE.inks = next;
      const m = deps.getModel();
      if (isWaves() && loop.fluidDomain && m) { loop.jetSet = carrySet(loop.jetSet, buildSet(m, loop.fluidDomain)); loop.fluidNeedsRender = true; if (!quiet) reqFrame('wave-inks'); }
    }
    return WAVE_TUNE.inks;
  }
  const getWaveInks = () => (WAVE_TUNE.inks === 'own' ? 'own' : 'kind');

  /** The Waves' equation, how large its waves are, and its own third number: as they stand. */
  function getFieldLook() {
    const { equation, size, shape } = { ...FIELD_LOOK, ...known(loop.fieldLook) };
    return { equation, size, shape: shape ?? equationOf(equation).shape.value };
  }
  /**
   * … and set. They are the page's, like the viscosity: they stay while surfaces and prints change. null: as the page opens; another equation has its own third number, unless one is said with it. The field that is there goes on
   * where it can (fields.js, carryFields), in the same set: Play goes by which one that is.
   */
  function setFieldLook(patch = {}, quiet = false) {
    const was = getFieldLook(), next = { ...loop.fieldLook };
    if ('equation' in patch) { next.equation = EQUATION_IDS.includes(patch.equation) && patch.equation !== FIELD_LOOK.equation ? patch.equation : null; if (equationOf(next.equation).id !== was.equation) next.shape = null; }
    if ('size' in patch) next.size = patch.size === null ? null : sizeOf(Number(patch.size)) ?? next.size;
    if ('shape' in patch) next.shape = patch.shape === null ? null : shapeOf(equationOf(next.equation ?? FIELD_LOOK.equation).id, Number(patch.shape)) ?? next.shape;
    loop.fieldLook = next;
    const now = getFieldLook(), m = deps.getModel();
    if ((now.equation !== was.equation || now.size !== was.size || now.shape !== was.shape) && isFields() && loop.fluidDomain && loop.jetSet?.fields && m) {
      const set = carryFields(loop.jetSet, fieldSet(m, loop.fluidDomain));
      if (set) Object.assign(loop.jetSet, { drop: null, states: null, extra: null, locks: null, lockedAt: 0, carries: false }, set);
      loop.fluidNeedsRender = true;
      if (!quiet) reqFrame('field-look');
    }
    return now;
  }

  /** The tables behind them all, for the tools and the console (orbiflow.jetsTune). */
  function jetsTune(o = {}) {
    Object.assign(JET_TUNE, o.jets || {});
    Object.assign(JET_ENGINE, o.engine || {});
    Object.assign(WAVE_TUNE, o.waves || {});
    for (const k of ['ink', 'reach', 'push']) if (o.pen && o.pen[k] > 0) PEN[k] = Math.min(4, Number(o.pen[k]));
    if (o.sparks && typeof fluidGL.setSparkLook === 'function') fluidGL.setSparkLook(o.sparks);
    if (o.engine && Number.isFinite(o.engine.viscosity)) {
      loop.jetsViscosity = Math.max(0, Math.min(1, o.engine.viscosity));
      JET_ENGINE.viscosity = loop.jetsViscosity;
    }
    if (o.engine && typeof o.engine.multiscale === 'boolean') {
      loop.jetsMultiscale = o.engine.multiscale;
      delete JET_ENGINE.multiscale;
    }
    if (deps.getPrintKind() === 'jets') {
      if (!standsIn()) {
        fluidGL.setTuning(jetEngineFor(loop.fluidDomain));
      }
      const m = deps.getModel();
      if (loop.fluidDomain && m) installSet(m, buildSet(m, loop.fluidDomain));
      if (isWaves()) { loop.fluidNeedsRender = true; reqFrame('waves-tune'); }
    } else if (o.engine && (Number.isFinite(o.engine.viscosity) || typeof o.engine.multiscale === 'boolean')) {
      fluidGL.setTuning(fluidTuning());
    }
    return { jets: { ...JET_TUNE }, engine: { ...JET_ENGINE }, waves: { ...WAVE_TUNE }, pen: { ...PEN }, sparks: typeof fluidGL.setSparkLook === 'function' ? fluidGL.setSparkLook() : null };
  }

  return {
    PEN, brushKick, getJetStyle, setJetStyle, jetFade, numbersFor, applyEngineTuning, tuneForRound, activateClocksGL,
    getViscosity: () => loop.jetsViscosity, setViscosity, getNozzle: () => loop.jetsNozzle, setNozzle, getMultiscale: () => loop.jetsMultiscale, setMultiscale,
    getJetsLook: () => loop.jetsLook, setJetsLook,
    buildSet, installSet, dropSet, loopProblem, checkFeedback,
    getJetWells, setJetWells, wellOverride: () => requestedWells, askWells: (n) => { requestedWells = n; },
    getWaveInks, setWaveInks, getFieldLook, setFieldLook, jetsTune,
  };
}
