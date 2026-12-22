// pane-cells.mjs — the script the pane's tape plays (tools/lib/pane-tape.mjs): steps in sequence on one pane, made by
// a seeded generator, so that what the pane keeps between frames (the rim and its key, the last path and scale, the
// zoom's step, the names, the uhp collars' cache, the folding pass) is part of what is recorded.
//
// A step is plain data, the same whatever tree plays it: { op, v (the view: what draw2 would hand), a (what each
// painter answers), dt (ms the clock moves first), label }. The surfaces are real ones, made by the tree's own
// model.js and pattern.js (spec-painters.md, lane T: `3333`, `*632`, `2222`, a frieze `*22∞`, `532`; and the bad
// orbifold `23`, the funnels, rungs and one mirror of `f*`, the cusps of `23∞`, and more, each for what the others
// lack: SURFACES), with marks, selections, names, rings and
// previews; zoom runs; rims kept and revisited; the screen and matchMedia both ways (the globe's two phone rules); a
// canvas lost and restored; the folding pass made, taken away and handed; redrawGL, reprojectGL and draw2's second
// draw.
//
// HOW A RUN IS MADE: a tour. The surfaces in a seeded order, each in every one of its charts, a block of frames in
// each; a block begins in one of the MODES (how the page stands: the pattern alone, with the marks off and something
// chosen, the Fluid over it, the Clocks under it, the pane over it, the weave, the commas, names and rings...) and
// is then changed a little from frame to frame (the hand moves or stops, a zoom runs, the marks are turned off, a
// print is changed). Between frames, now and then, what the page does to the pane besides drawing: the screen and
// the pointer change, the window is resized, the canvas is lost and restored, the flags change, the folding pass is
// lost or handed, the picture is reprojected or redrawn, a painter is warmed, the anchor dropped, the names reset.
// The painters' answers are drawn for each step: mostly "drew", sometimes "could not", at every try.
//
// RUNS: the runs a record is made of, each a pane of its own size (the laptop, the phone, the tablet, and one with no
// WebGL2 at all, where the pane draws in 2D alone). QUICK: a shorter tour of each, for a lane's edits and the test.
//
// THE PROBES (probeSteps, after the tour of every run, outside its count and its seeded stream): frames that a tour
// meets only by chance, each set so that one test of D.draw decides what is drawn: a kept rim drawn again at once in
// the other theme (the plane's, and the last picture moved after it; a folded flat chart's; the sphere's in GL and in
// 2D); cones alone, cuts alone or a marked feature alone chosen, with the marks on and off, where GL drew all else
// (the plane's kept rim, a folded flat chart's, the Clocks' mesh); names on the hyperbolic plane at zooms other than
// 1; the rosette's ring of one cone; the commas' blur onset on the flat plane; the Ripples with a level gap on a
// folded flat chart. Since the second look of Mon 14 Dec 2026, three groups more after those: a reader after another
// surface (a 2D shutter at a reduced pool, or the plane drawn by the folding pass, then at once the sphere in GL or in
// 2D, or the bad orbifold, whose every path writes the pool's scale, and the bad orbifold's its path and the folding
// result, the same way); the last picture moved to another zoom, refused or drawn, then the frame at that zoom
// (reprojectGL's undo); the Kagome and plain weaves with weave.gl off. Since the third look of Mon 14 Dec 2026, three
// more after those: the sphere zoomed (its GL try, its kept GL rim, its 2D painter and its marks' warmer at a zoom
// other than 1, where the disc's radius at the zoom is not its radius at 1); the names after each thing that moves
// them (the hand's carry, the flat plane's carry, namesMoved, settleNames, resetNames), at rest and not, into each
// path that writes them (the plane's kept rim, its full frame, its 2D shutter, a folded flat chart, the sphere, the
// bad orbifold); and the figure's angle and the Fluid's domain handed to the folding pass. 436 steps in all. Being
// after the tour, they leave every line before them as it was: a tape of the probes is the tape without them and
// more lines after it.

export const PANES = Object.freeze({
  desk: Object.freeze({ W: 900, H: 700, dpr: 2, screen: [1440, 900], inner: [1440, 860], coarse: false }),
  phone: Object.freeze({ W: 412, H: 640, dpr: 2, screen: [412, 915], inner: [412, 860], coarse: true }),
  tablet: Object.freeze({ W: 1024, H: 720, dpr: 2, screen: [1366, 1024], inner: [1366, 980], coarse: true }),
  nogl: Object.freeze({ W: 900, H: 700, dpr: 2, screen: [1440, 900], inner: [1440, 860], coarse: false, noWebGL2: true }),
});

export const RUNS = Object.freeze([
  { id: 'desk-1', seed: 1, pane: 'desk', steps: 1400, block: 8 },
  { id: 'phone-2', seed: 2, pane: 'phone', steps: 1100, block: 6 },
  { id: 'tablet-3', seed: 3, pane: 'tablet', steps: 1100, block: 6 },
  { id: 'desk-4', seed: 4, pane: 'desk', steps: 1100, block: 4 },
  { id: 'nogl-5', seed: 5, pane: 'nogl', steps: 600, block: 3 },
]);
export const QUICK = Object.freeze([
  { id: 'desk-q', seed: 11, pane: 'desk', steps: 600, block: 1 },
  { id: 'phone-q', seed: 12, pane: 'phone', steps: 300, block: 1 },
  { id: 'nogl-q', seed: 13, pane: 'nogl', steps: 150, block: 1 },
]);

export const SURFACES = Object.freeze({
  3333: { kind: 'H', charts: ['disc', 'uhp', 'klein'] },
  '*632': { kind: 'E', charts: ['plane', 'proj', 'riemann'] },
  532: { kind: 'S', charts: ['globe', 'stereo', 'peirce', 'projdisc', 'lambert'] },
  '3×': { kind: 'S', charts: ['globe', 'projdisc'] },          // (a sphere with a glide: its marks' glides)
  '3*2': { kind: 'S', charts: ['stereo', 'globe'] },            // (a sphere with mirrors: its marks' stretches)
  2222: { kind: 'E', charts: ['plane', 'proj'] },
  '*22∞': { kind: 'E', charts: ['plane', 'ring'] },
  '2*∞': { kind: 'E', charts: ['ring', 'plane'] },           // (a frieze's open edges, and its glide)
  '*∞∞': { kind: 'E', charts: ['plane', 'ring'] },           // (a frieze of open edges alone: no mirror, no glide)
  'f*': { kind: 'H', charts: ['disc', 'uhp'] },                // (funnels and rungs, and one line of mirror: the waist)
  '23∞': { kind: 'H', charts: ['uhp', 'disc'] },              // (cusps: points at infinity)
  '2*23': { kind: 'H', charts: ['disc', 'uhp'] },             // (a crown: arcs of mirror and its stretches)
  '*3×': { kind: 'H', charts: ['disc', 'klein'] },            // (crosscaps' lines)
  '4*2': { kind: 'E', charts: ['plane', 'riemann'] },         // (glides and mirrors)
  '*5•': { kind: 'E', charts: ['plane', 'riemann'] },       // (a rosette, its whole fitted)
  '*•': { kind: 'E', charts: ['plane', 'riemann'] },        // (a rosette of one line of mirror)
  23: { kind: 'B', charts: ['disc'] },
});
const SIGS = Object.keys(SURFACES);
const PRINTS = ['none', 'chain', 'chain', 'chain', 'pebbles', 'ripples', 'rings', 'outlines', 'odd'];

/** How the page stands at the start of a block (each a patch of the view). */
export const MODES = Object.freeze({
  plain: { marks: true, names: false },
  bare: { marks: false, names: false },
  named: { marks: true, names: true, rest: true },
  chosen: { marks: false, selCones: [0], mark: [1] },
  selected: { marks: true, selCones: [0], selCuts: [1] },
  ringed: { marks: true, rings: true },
  preview: { marks: true, preview: true },
  fluid: { fluid: true, marks: false, under: 'none' },
  fluidSkip: { fluid: true, skip: true, marks: false },
  fluidMesh: { fluid: true, under: 'mesh', marks: false },
  fluidPaint: { fluid: true, under: 'paint', marks: true },
  clocks: { fluid: true, clocks: true, marks: false },
  scrolls: { fluid: true, clocks: true, scrolls: true, marks: true },
  over: { over: true, marks: true },
  weave: { weave: 'plain', print: 'none' },
  kagome: { weave: 'kagome', print: 'none' },
  commas: { commas: true, print: 'none' },
  commasChain: { commas: true, print: 'outlines' },
  commasBare: { commas: 'bare', print: 'chain' },
  commasAbsent: { commas: 'absent', print: 'none', weave: 'plain' },
  sharp: { captureSharp: true, marks: true },
  coarse: { lod: 0.7, drsTier: 1, fastCollar: 'list' },
});
const MODE_NAMES = Object.keys(MODES);
/**
 * What lies under or over the pattern: each, in turn, at the head of every block where it can change what the pane
 * does (the Clocks' through page.js's block). `on`: the worlds it is played in: S the sphere, P a projected flat
 * chart, F a plane (the hyperbolic charts and the flat plane), where every painter may be tried.
 */
export const LAYERS = Object.freeze([
  { on: 'SPF' },
  { on: 'SPF', fluid: true, under: 'none' },
  { on: 'SPF', fluid: true, under: 'paint' },
  { on: 'PF', fluid: true, under: 'mesh' },
  { on: 'PF', fluid: true, under: 'meshNo' },
  { on: 'SPF', fluid: true, clocks: true },
  { on: 'SPF', fluid: true, clocks: true, scrolls: true },
  { on: 'PF', over: true },
  { on: 'SPF', fluid: true, skip: true },
  // (what the strands' painter is handed: commas alone or over outlines, drawn in GL at rest or only while they move,
  // and the weaves; the flags as the page's address can set them, put back after the frame)
  { on: 'F', commas: true, print: 'none', flags: { 'commas.gl': true, 'commas.glRest': false }, zoomNear: true },
  { on: 'F', commas: true, print: 'outlines', flags: { 'commas.gl': true, 'commas.glRest': false }, zoomNear: true },
  { on: 'PF', commas: true, print: 'none', flags: { 'commas.gl': false } },
  { on: 'PF', weave: 'plain', print: 'none', flags: { 'weave.gl': false } },
  { on: 'PF', weave: 'kagome', print: 'none' },
]);
const FLAGS_AS_THEY_STAND = Object.freeze({ 'commas.gl': true, 'weave.gl': true, 'commas.glRest': true });
/**
 * The globe's phone rule for drawing (disc.js, the sphere's GL try: the screen's short side, or a coarse pointer and
 * the window's short side, at most 500 CSS px), met from both sides of its edges: in the sphere's blocks, one of these
 * before each frame of the layers, in turn. [screen, window, coarse pointer]
 */
export const PHONE_EDGES = Object.freeze([
  [[500, 900], [1280, 800], false], [[501, 900], [1280, 800], false],
  [[1440, 900], [500, 800], true], [[1440, 900], [501, 800], true],
  [[1440, 900], [412, 860], false], [[412, 915], [412, 860], true],
]);
/** What a mode may set: put back as the surface's plain view stands before the next mode is laid on. */
const MODE_KEYS = ['marks', 'names', 'rest', 'selCones', 'selCuts', 'mark', 'rings', 'preview', 'fluid', 'skip', 'under', 'clocks', 'scrolls', 'over', 'weave', 'commas', 'print', 'captureSharp', 'lod', 'drsTier', 'fastCollar'];

/** mulberry32: the same numbers on every machine. */
export function seeded(seed) {
  let a = (seed >>> 0) || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The script of one run: { pane, steps }. */
export function paneScript({ seed, pane, steps: count, block = 10 }) {
  const P = PANES[pane];
  if (!P) throw new Error(`no pane '${pane}': ${Object.keys(PANES).join(', ')}`);
  const rnd = seeded(seed);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const chance = (p) => rnd() < p;
  const shuffle = (a) => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
  const steps = [];
  let v = null, passN = 0;

  const baseView = (sig, chart) => ({
    sig, kind: SURFACES[sig].kind, chart, zoom: 1, dark: chance(0.3), marks: true, names: false, rest: pick([undefined, true, true, false]),
    print: SURFACES[sig].kind === 'B' ? 'none' : pick(PRINTS), weave: null, commas: false, over: false, fluid: false, skip: false, under: 'none',
    clocks: false, scrolls: false, lod: 0, drsTier: 0, captureSharp: false, useDomainGL: pick([undefined, undefined, true, false]),
    canon: SURFACES[sig].kind === 'S' ? chance(0.85) : false, skipView: SURFACES[sig].kind === 'S' && chance(0.3), selCones: [], selCuts: [], mark: null, rings: false, preview: false,
    fastCollar: false, coarseCollar: false, levelGap: 0, motion: 'none', fallback: null, turned: SURFACES[sig].kind === 'H' && chance(0.3),
    euclidKey: SURFACES[sig].kind === 'E' && chance(0.15), chartKey: SURFACES[sig].kind === 'S' && chance(0.2),
    turnView: false, pan: false, markUnit: false, sceneR: false, cutInk: false,
  });
  const answers = () => {
    const cones = chance(0.75), lines = chance(0.75), segs = chance(0.75);
    return {
      ready: chance(0.93),
      strands: { draw: chance(0.88), anchor: chance(0.65), blur: chance(0.4) ? { on: true, passes: pick([1, 2]), taps: pick([8, 12]) } : null, cones, lines, segs, ideal: chance(0.5), overlay: chance(0.4), drs: pick([1, 1, 0.85, 0.74]) },
      blur: { reach: chance(0.85), draw: chance(0.85), passes: pick([1, 2]), taps: pick([8, 12]) },
      mesh: { reach: chance(0.85), draw: chance(0.85), marks: { cones: chance(0.7), lines: chance(0.6), segs: chance(0.6), ideal: chance(0.5) } },
      sphere: { draw: chance(0.82), blur: chance(0.45), marksInTex: pick([true, true, false, undefined]), ppt: pick([1, 1, 1.3, 0.8]), face: pick([512, 768]) },
      reproj: { draw: chance(0.85), blur: chance(0.5) },
      pass: { ready: chance(0.95), can: chance(0.82), draw: chance(0.82), reason: pick(['bake-failed', 'cannot-render', 'no-domain']), crisp: chance(0.5), coarse: chance(0.3),
        info: { blur: chance(0.4), cones, lines: chance(0.8), segs: chance(0.8), ideal: chance(0.5), overlay: chance(0.4), drs: pick([1, 1, 0.8]), ppt: pick([undefined, undefined, 1.4, 0.9]), atlasPpt: pick([undefined, 0.5, 2]) } },
      clocks: { on: !!v.clocks, mesh: chance(0.85), shuttered: v.clocks ? pick([0, 0, 0, 8]) : 0, exposed: chance(0.5), steps: pick([0, 1, 2]), passes: pick([1, 2]), layout: !!v.clocks, scrolls: !!v.scrolls },
    };
  };
  const labelOf = (op, view) => {
    const bits = [op, `${view.kind}:${view.sig}`, view.chart, `z${view.zoom}`, view.print];
    if (view.marks === false) bits.push('marks-off');
    if (view.names) bits.push('names');
    if (view.selCones.length || view.selCuts.length) bits.push('sel');
    if (view.mark) bits.push('mark');
    if (view.rings) bits.push('ring');
    if (view.preview) bits.push('preview');
    if (view.weave) bits.push('weave:' + view.weave);
    if (view.commas) bits.push(view.commas === true ? 'commas' : 'commas:' + view.commas);
    if (view.skipView) bits.push('no-view-scene');
    if (view.turned) bits.push('turned');
    if (view.euclidKey) bits.push('euclidChart-key');
    if (view.chartKey) bits.push('chart-key');
    if (view.turnView || view.pan) bits.push('panned');
    if (view.over) bits.push('over');
    if (view.fluid) bits.push(view.skip ? 'fluid-skip' : 'fluid');
    if (view.under !== 'none') bits.push('under:' + view.under);
    if (view.clocks) bits.push(view.scrolls ? 'scrolls' : 'clocks');
    if (view.motion && view.motion !== 'none') bits.push('motion:' + view.motion);
    if (view.lod || view.drsTier) bits.push(`lod${view.lod}/${view.drsTier}`);
    if (view.captureSharp) bits.push('sharp');
    if (view.useDomainGL !== undefined) bits.push('fold:' + view.useDomainGL);
    if (view.canon) bits.push('canon');
    if (view.dark) bits.push('dark');
    if (view.fallback) bits.push('fallback:' + view.fallback);
    if (view.zoomNear) bits.push('zoom-a-hair');
    return bits.join(' ');
  };
  const snap = () => ({ ...v, selCones: v.selCones.slice(), selCuts: v.selCuts.slice(), mark: v.mark ? v.mark.slice() : null });
  const push = (step) => { if (steps.length < count) steps.push(step); };
  const full = () => steps.length >= count;

  // a change of the view from one frame to the next
  const tweak = () => {
    const what = pick(['marks', 'names', 'sel', 'mark', 'rings', 'preview', 'print', 'over', 'fluid', 'clocks', 'dark', 'lod', 'sharp', 'rest', 'fold', 'canon', 'weave', 'commas', 'collar', 'levels', 'mode', 'view', 'hand', 'hand', 'units']);
    if (what === 'marks') v.marks = !v.marks;
    else if (what === 'names') v.names = !v.names;
    else if (what === 'sel') { v.selCones = chance(0.5) ? [0] : []; v.selCuts = chance(0.3) ? [1] : []; }
    else if (what === 'mark') v.mark = pick([null, [1], []]);
    else if (what === 'units') { v.markUnit = !v.markUnit; v.sceneR = !v.sceneR; v.cutInk = !v.cutInk; }
    else if (what === 'rings') v.rings = !v.rings;
    else if (what === 'preview') v.preview = !v.preview;
    else if (what === 'print') v.print = pick(PRINTS);
    else if (what === 'over') v.over = !v.over;
    else if (what === 'fluid') { v.fluid = !v.fluid; v.skip = v.fluid && chance(0.2); v.under = v.fluid ? pick(['none', 'paint', 'mesh', 'meshNo']) : 'none'; v.clocks = false; v.scrolls = false; }
    else if (what === 'clocks') { v.clocks = !v.clocks; v.scrolls = v.clocks && chance(0.4); v.fluid = v.clocks || (v.fluid && chance(0.5)); v.under = 'none'; v.skip = false; }
    else if (what === 'dark') v.dark = !v.dark;
    else if (what === 'lod') { const l = pick([[0, 0], [0.245, 0], [0.25, 0], [0.3, 0], [0.7, 0], [0, 1], [0, 2]]); v.lod = l[0]; v.drsTier = l[1]; }
    else if (what === 'sharp') v.captureSharp = !v.captureSharp;
    else if (what === 'rest') v.rest = pick([undefined, true, false]);
    else if (what === 'fold') v.useDomainGL = pick([undefined, true, false]);
    else if (what === 'canon') v.canon = !v.canon;
    else if (what === 'weave') v.weave = v.weave ? null : pick(['plain', 'kagome']);
    else if (what === 'commas') v.commas = v.commas ? false : pick([true, true, 'bare', 'absent']);
    else if (what === 'view') { v.skipView = !v.skipView; v.turned = !v.turned; v.euclidKey = !v.euclidKey && v.kind === 'E'; v.chartKey = !v.chartKey && v.kind === 'S'; }
    else if (what === 'hand') { v.turnView = !v.turnView; v.pan = !v.pan; }
    else if (what === 'collar') { v.fastCollar = pick([false, 'list', 'parts']); v.coarseCollar = chance(0.3); }
    else if (what === 'levels') v.levelGap = v.levelGap ? 0 : 0.3;
    else if (what === 'mode') Object.assign(v, MODES[pick(MODE_NAMES)]);
  };
  // what the page does to the pane besides drawing
  const aside = () => {
    const r = rnd();
    if (r < 0.14) {
      const phone = chance(0.5);
      // (the phone rules' edge, 500 CSS px, met from both sides: a short side of 500 and of 501)
      push({ op: 'env', screen: phone ? pick([[412, 915], [390, 844], [500, 900], [501, 900]]) : pick([[1440, 900], [1366, 1024]]), inner: pick([[412, 860], [1280, 800], [500, 800], [501, 800]]), coarse: chance(0.5), a: answers(), dt: 0, label: 'env' });
    } else if (r < 0.22) {
      const big = chance(0.5);
      push({ op: 'resize', rect: big ? [P.W, P.H] : [Math.round(P.W * 0.8), Math.round(P.H * 0.9)], dpr: pick([2, 2, 1.5]), a: answers(), dt: 0, label: 'resize' });
    } else if (r < 0.28) push({ op: 'restored', a: answers(), dt: 0, label: 'context restored' });
    else if (r < 0.38) push({ op: 'flags', f: { 'commas.gl': chance(0.7), 'weave.gl': chance(0.7), 'commas.glRest': chance(0.5) }, a: answers(), dt: 0, label: 'flags' });
    else if (r < 0.50) { const how = pick(['lose', 'lose', 'hand', 'none', 'hand']); push({ op: 'pass', how, n: ++passN, a: answers(), dt: 0, label: 'pass ' + how }); }
    else if (r < 0.62) push({ op: 'redraw', a: answers(), dt: 16.667, label: 'redrawGL' });
    else if (r < 0.76 && v.kind !== 'B') push({ op: 'warm', what: pick(['sphere', 'folding', 'targets']), v: snap(), a: answers(), dt: 0, label: 'warm' });
    else if (r < 0.84) push({ op: 'drop', a: answers(), dt: 0, label: 'invalidateSharpAnchor' });
    else push({ op: 'names', how: pick(['reset', 'settle', 'moved']), a: answers(), dt: 0, label: 'names' });
  };
  const frame = (dt) => {
    const view = snap();
    push({ op: 'draw', v: view, a: answers(), dt, label: labelOf('draw', view), readMarks: chance(0.4) });
    // (the same frame again, at once, often: a rim kept, a key revisited)
    // (and now and then the same frame with the painters answering otherwise: a refusal where there was none)
    if (chance(0.3)) push({ op: 'draw', v: snap(), a: chance(0.5) ? steps[steps.length - 1].a : answers(), dt: 16.667, label: labelOf('draw again', view), readMarks: chance(0.4) });
    // (a picture that only moved: draw2 asks the pane to move its last picture, page-draw2-plane.js showAgain)
    if (v.kind === 'H' && chance(0.3)) push({ op: 'reproject', v: { sig: v.sig, chart: v.chart, dark: v.dark, motion: pick(['none', 'big', 'tiny']), zoom: v.zoom, psu: chance(0.95) }, a: answers(), dt: 16.667, label: 'reproject ' + v.chart });
  };

  let tour = [], modeAt = Math.floor(rnd() * MODE_NAMES.length), edgeAt = Math.floor(rnd() * PHONE_EDGES.length);
  while (!full()) {
    if (!tour.length) tour = shuffle(SIGS);
    const sig = tour.shift();
    const charts = shuffle(SURFACES[sig].charts);
    for (const [ci, chart] of charts.entries()) {
      if (full()) break;
      v = baseView(sig, chart);
      const plain = snap();
      // (a surface opened at once after another, the zoom's step then compares the frame's model with the last's)
      if (ci === 0) push({ op: 'load', v: snap(), a: answers(), dt: pick([300, 300, 16.667, 0]), label: labelOf('load', v) });
      else if (chance(0.5)) push({ op: 'chart', v: { chart, uhpAngle: 0 }, a: answers(), dt: 0, label: 'chart ' + chart });
      // first the layers, in turn, each with a moving hand: what lies under or over the pattern decides which painter
      // the pane may try (spec-painters.md, section 2: the rows), in every chart of every surface
      if (v.kind !== 'B') {
        const world = v.kind === 'S' ? 'S' : v.kind === 'E' && v.chart !== 'plane' ? 'P' : 'F';
        for (const [li, layer] of LAYERS.entries()) {
          if (full()) break;
          if (!layer.on.includes(world)) continue;
          for (const key of MODE_KEYS) v[key] = Array.isArray(plain[key]) ? plain[key].slice() : plain[key];
          const { flags, on, zoomNear, ...patch } = layer;
          void on;
          Object.assign(v, patch);
          if (world === 'S') { const [screen, inner, coarse] = PHONE_EDGES[edgeAt++ % PHONE_EDGES.length]; push({ op: 'env', screen: screen.slice(), inner: inner.slice(), coarse, a: answers(), dt: 0, label: `env ${screen} ${inner} ${coarse ? 'coarse' : 'fine'}` }); }
          if (flags) push({ op: 'flags', f: flags, a: answers(), dt: 0, label: 'flags ' + JSON.stringify(flags) });
          v.marks = chance(0.6);
          v.lod = pick([0, 0, 0, 0.245, 0.25, 0.3, 0.7]);
          // (on the sphere: names over no print at all now and then, whose collar is empty while its names are not)
          if (world === 'S' && chance(0.3)) { v.print = 'none'; v.names = true; }
          // Turn the Riemann sphere or pan the Peirce square. Keep the seeded slots of the other gestures.
          v.turnView = chance(0.4); rnd(); v.pan = chance(0.4);
          // (and what is said over the picture: rings, names, a mark chosen, a cut chosen)
          v.rings = chance(0.25); v.names = chance(0.25); v.mark = pick([null, null, null, null, [1], []]); v.selCuts = chance(0.15) ? [1] : [];
          v.markUnit = chance(0.5); v.sceneR = chance(0.7); v.captureSharp = chance(0.2); v.cutInk = chance(0.5);
          v.motion = li % 2 === 0 || chance(0.5) ? (v.kind === 'E' && v.chart !== 'plane' ? pick(['turn', 'big', 'near-lo', 'near-hi']) : pick(['big', 'big', 'near-lo', 'near-hi'])) : pick(['none', 'tiny', 'edge']);
          v.fallback = null;
          v.empty = false;
          frame(16.667);
          // (and the zoom moved on by a hair at once: the zoom's own step, just over its onset)
          if (zoomNear) { v.zoomNear = true; v.motion = pick(['none', 'big']); v.captureSharp = false; v.over = false; v.fluid = false; frame(16.667); v.zoomNear = false; }
          if (flags) push({ op: 'flags', f: FLAGS_AS_THEY_STAND, a: answers(), dt: 0, label: 'flags as they stand' });
        }
        for (const key of MODE_KEYS) v[key] = Array.isArray(plain[key]) ? plain[key].slice() : plain[key];
      }
      let zoomRun = 0, zoomDir = 1;
      for (let k = 0; k < block && !full(); k++) {
        if (chance(0.22)) aside();
        // (the hand moves the surface itself now and then: its view, and so its scene)
        if (v.kind !== 'B' && chance(0.12)) push({ op: 'pan', v: { sig: v.sig }, by: pick([0.08, -0.05, 0.13]), a: answers(), dt: 0, label: 'pan ' + v.sig });
        // (the modes in turn, the next of the list at each change, so that a run meets every mode in many charts)
        if (v.kind !== 'B' && (k === 0 || chance(0.5))) {
          for (const key of MODE_KEYS) v[key] = Array.isArray(plain[key]) ? plain[key].slice() : plain[key];
          Object.assign(v, MODES[MODE_NAMES[modeAt++ % MODE_NAMES.length]]);
        } else if (k > 0 && chance(0.35) && v.kind !== 'B') tweak();
        if (v.fluid && chance(0.08)) push({ op: 'bareFluid', v: snap(), a: answers(), dt: 16.667, label: labelOf('bare fluid', v) });
        let dt = chance(0.85) ? 16.667 : pick([33.333, 50, 120, 400]);
        if (zoomRun > 0) { zoomRun--; v.zoom = +(v.zoom * (zoomDir > 0 ? 1.08 : 1 / 1.08)).toFixed(4); dt = 16.667; }
        else if ((v.kind === 'H' || v.kind === 'E') && chance(0.12)) { zoomRun = 2 + Math.floor(rnd() * 4); zoomDir = chance(0.5) ? 1 : -1; }
        else if (chance(0.04)) v.zoom = 1;
        // (the charts whose own painters wait for a hand that moves: the ring's turn, the projected charts' folding)
        const moving = v.kind === 'E' && v.chart !== 'plane' ? ['turn', 'turn', 'big'] : [];
        v.motion = pick(['none', 'none', 'none', 'tiny', 'edge', 'big', 'big', v.kind === 'E' ? 'turn' : 'big', 'shut', 'keep', 'near-lo', 'near-hi', ...moving]);
        v.fallback = (v.kind === 'H' || v.kind === 'E') && chance(0.07) ? pick(['on', 'off']) : null;
        v.empty = !!v.fallback;
        frame(dt);
        v.fallback = null;
        v.empty = false;
      }
    }
  }
  // the probes: after the tour, outside its count (a tape of the tour is as it was without them)
  const probesAt = steps.length;
  for (const s of probeSteps(P)) steps.push(s);
  return { pane: { ...P, screen: P.screen.slice(), inner: P.inner.slice() }, steps, probesAt };
}

// ---------------------------------------------------------------------------------------------------- the probes

/** What every painter answers in a probe: it draws, and says it drew every mark (so that the test probed decides). */
export const DREW_ALL = Object.freeze({
  ready: true,
  strands: { draw: true, anchor: true, blur: null, cones: true, lines: true, segs: true, ideal: true, overlay: true, drs: 1 },
  blur: { reach: true, draw: true, passes: 2, taps: 12 },
  mesh: { reach: true, draw: true, marks: { cones: true, lines: true, segs: true, ideal: true } },
  sphere: { draw: true, blur: false, marksInTex: true, ppt: 1, face: 512 },
  reproj: { draw: true, blur: false },
  pass: { ready: true, can: true, draw: true, reason: 'bake-failed', crisp: false, coarse: false, info: { blur: false, cones: true, lines: true, segs: true, ideal: true, overlay: true, drs: 1 } },
  clocks: { on: false, mesh: true, shuttered: 0, exposed: false, steps: 0, passes: 2, layout: false, scrolls: false },
});
/** The same, but the folding pass refuses: the strands' painter draws, and keeps a sharp anchor (a picture to move). */
export const STRANDS_DREW = Object.freeze({ ...DREW_ALL, pass: { ...DREW_ALL.pass, can: false, draw: false } });
/** Every GL painter refuses: the pane draws in 2D. */
export const NONE_DREW = Object.freeze({
  ...DREW_ALL,
  strands: { ...DREW_ALL.strands, draw: false }, blur: { ...DREW_ALL.blur, draw: false }, mesh: { ...DREW_ALL.mesh, draw: false },
  sphere: { ...DREW_ALL.sphere, draw: false }, reproj: { draw: false, blur: false }, pass: { ...DREW_ALL.pass, can: false, draw: false },
});

/** A view of a probe: the surface's plain view, nothing chosen, said or laid over it, unless the patch says so. */
function probeView(sig, chart, patch = {}) {
  const kind = SURFACES[sig].kind;
  return {
    sig, kind, chart, zoom: 1, dark: false, marks: true, names: false, rest: true, print: 'none', weave: null, commas: false, over: false,
    fluid: false, skip: false, under: 'none', clocks: false, scrolls: false, lod: 0, drsTier: 0, captureSharp: false, useDomainGL: undefined,
    canon: kind === 'S', skipView: false, selCones: [], selCuts: [], mark: null, rings: false, preview: false, fastCollar: false, coarseCollar: false,
    levelGap: 0, motion: 'none', fallback: null, turned: false, euclidKey: false, chartKey: false, turnView: false, pan: false,
    markUnit: false, sceneR: false, cutInk: false, empty: false, zoomNear: false,
    ...patch,
  };
}

/**
 * The probes of one pane, in order. Each group opens the surface anew (`load`: the names reset, the zoom 1); the
 * group before them puts the pane as its run's pane stands (its size, its screen, the flags as they stand, the folding
 * pass the pane's own), whatever the tour left.
 */
export function probeSteps(P) {
  const out = [];
  let n = 0;
  const put = (s) => out.push({ dt: 16.667, ...s, label: `probe ${++n}: ${s.label}` });
  const load = (sig, chart, zoom = 1) => put({ op: 'load', v: probeView(sig, chart, { zoom }), a: DREW_ALL, dt: 300, label: `load ${sig} ${chart}` });
  const draw = (sig, chart, patch, a, what) => put({ op: 'draw', v: probeView(sig, chart, patch), a, label: `${what}: ${sig} ${chart}`, readMarks: true });
  const reproject = (sig, chart, dark, what) => put({ op: 'reproject', v: { sig, chart, dark, motion: 'none', zoom: 1, psu: true }, a: DREW_ALL, label: `${what}: reproject ${sig} ${chart}${dark ? ' dark' : ''}` });

  // the pane as its run's pane stands
  put({ op: 'resize', rect: [P.W, P.H], dpr: P.dpr, a: DREW_ALL, dt: 0, label: 'the pane its own size' });
  put({ op: 'env', screen: P.screen.slice(), inner: P.inner.slice(), coarse: P.coarse, a: DREW_ALL, dt: 0, label: 'the screen its own' });
  put({ op: 'flags', f: { 'commas.gl': true, 'weave.gl': true, 'commas.glRest': true }, a: DREW_ALL, dt: 0, label: 'the flags as they stand' });
  put({ op: 'pass', how: 'lose', n: 0, a: DREW_ALL, dt: 0, label: 'the folding pass the pane\'s own' });

  // ---- a kept rim drawn again at once in the other theme (its key must say the theme)
  // the hyperbolic plane: the strands' painter drew it all (a sharp anchor kept), the rim kept, then the other theme;
  // the last picture moved in each theme after it (reprojectGL's rim key); then the folding pass drew it all
  // (the first frame after a load picks the names, in 2D; the rim is laid by the next and kept by the one after)
  for (const chart of ['disc', 'uhp']) {
    load('3333', chart);
    const plain = { print: 'chain' };
    draw('3333', chart, plain, STRANDS_DREW, 'theme: the first frame, the names picked');
    draw('3333', chart, plain, STRANDS_DREW, 'theme: the rim laid');
    draw('3333', chart, plain, STRANDS_DREW, 'theme: the rim kept');
    draw('3333', chart, { ...plain, dark: true }, STRANDS_DREW, 'theme: the rim in the other theme');
    if (chart === 'disc') {
      reproject('3333', chart, false, 'theme: the last picture moved, in the light');
      reproject('3333', chart, true, 'theme: the last picture moved, in the dark');
      draw('3333', chart, { ...plain, dark: true }, STRANDS_DREW, 'theme: the rim kept after a move');
    }
    draw('3333', chart, plain, DREW_ALL, 'theme: folded, the rim in the other theme');
    draw('3333', chart, { ...plain, dark: true }, DREW_ALL, 'theme: folded, and back');
  }
  // the flat plane (its kept rim draws no line: a key changed clears it)
  load('*632', 'plane');
  draw('*632', 'plane', {}, DREW_ALL, 'theme: the first frame, the names picked');
  draw('*632', 'plane', {}, DREW_ALL, 'theme: the rim laid');
  draw('*632', 'plane', { dark: true }, DREW_ALL, 'theme: the rim in the other theme');
  // the folded flat charts: the projective plane's and Riemann's rim is a circle; the ring's and the strip's none
  for (const [sig, chart] of [['*632', 'proj'], ['2222', 'riemann'], ['*22∞', 'ring']]) {
    load(sig, chart);
    draw(sig, chart, {}, DREW_ALL, 'theme: the rim laid');
    draw(sig, chart, {}, DREW_ALL, 'theme: the rim kept');
    draw(sig, chart, { dark: true }, DREW_ALL, 'theme: the rim in the other theme');
  }
  // the sphere in GL with the marks off (the disc's rim of the projective and Lambert charts; the globe's none), and
  // in 2D under the Fluid (the globe's and the discs' rim kept while the marks are off)
  for (const chart of ['projdisc', 'lambert', 'globe']) {
    load('532', chart);
    draw('532', chart, { marks: false }, DREW_ALL, 'theme: the sphere\'s GL rim laid');
    draw('532', chart, { marks: false }, DREW_ALL, 'theme: the rim kept');
    draw('532', chart, { marks: false, dark: true }, DREW_ALL, 'theme: the rim in the other theme');
    draw('532', chart, { marks: false, fluid: true }, DREW_ALL, 'theme: the sphere\'s 2D rim under the Fluid laid');
    draw('532', chart, { marks: false, fluid: true }, DREW_ALL, 'theme: the rim kept');
    draw('532', chart, { marks: false, fluid: true, dark: true }, DREW_ALL, 'theme: the rim in the other theme');
  }

  // ---- one thing alone chosen (cones, cuts, a marked feature), the marks on and off, where GL drew everything else:
  // the plane's kept rim, a folded flat chart's, and the Clocks' mesh (a print under the Fluid, painted into the shutter)
  const alone = [['cones', { selCones: [0] }], ['cuts', { selCuts: [1] }], ['a mark', { mark: [1] }]];
  const chosenProbes = (sig, chart, base, a, what) => {
    draw(sig, chart, base, a, `${what}, nothing chosen`);
    for (const marks of [true, false]) {
      for (const [name, sel] of alone) draw(sig, chart, { ...base, ...sel, marks }, a, `${what}, ${name} alone chosen, the marks ${marks ? 'on' : 'off'}`);
      draw(sig, chart, { ...base, marks }, a, `${what}, nothing chosen, the marks ${marks ? 'on' : 'off'}`);
    }
  };
  for (const [sig, chart] of [['3333', 'disc'], ['*632', 'plane'], ['*632', 'proj'], ['2222', 'riemann']]) {
    load(sig, chart);
    chosenProbes(sig, chart, { print: sig === '3333' ? 'chain' : 'none' }, DREW_ALL, 'chosen');
  }
  for (const [sig, chart] of [['3333', 'disc'], ['*632', 'plane']]) {
    load(sig, chart);
    chosenProbes(sig, chart, { fluid: true, under: 'mesh', motion: 'big', print: sig === '3333' ? 'chain' : 'none' }, DREW_ALL, 'chosen over the Clocks\' mesh');
  }

  // ---- a ring order with one cone shown: the rosette's one corner, on its two charts
  for (const chart of ['plane', 'riemann']) {
    load('*5•', chart);
    draw('*5•', chart, { rings: true }, DREW_ALL, 'a ring of one cone');
    draw('*5•', chart, {}, DREW_ALL, 'no ring');
  }

  // ---- names on the hyperbolic plane at zooms other than 1 (how far out a name still shows is the chart's at zoom 1):
  // picked at rest, then carried far out by the hand (the page carries them with the picture, D.carry) and drawn while
  // the hand is on them (not at rest: not picked anew), at the zoom of each frame
  for (const [chart, zooms, by] of [['disc', [0.35, 0.5, 0.7, 1.6], 1.4], ['klein', [0.4, 0.6, 1.6], 1.4], ['uhp', [1.5, 3], 1.1]]) {
    load('3333', chart);
    draw('3333', chart, { names: true, print: 'chain' }, DREW_ALL, 'names picked at rest');
    draw('3333', chart, { names: true, print: 'chain' }, DREW_ALL, 'names at rest');
    put({ op: 'pan', v: { sig: '3333' }, by, a: DREW_ALL, dt: 16.667, label: `names carried: the hand moves the surface ${by}` });
    for (const zoom of [1, ...zooms]) draw('3333', chart, { names: true, rest: false, zoom, print: 'chain' }, DREW_ALL, `names carried, at zoom ${zoom}`);
  }

  // ---- the commas' blur onset on the flat plane: the strands' painter handed the commas only while they move
  // (commas.glRest off), the hand just under and just over the 1.5 px onset; the folding pass not asked
  put({ op: 'flags', f: { 'commas.gl': true, 'commas.glRest': false }, a: DREW_ALL, dt: 0, label: 'the commas in GL only while they move' });
  for (const sig of ['*632', '2222']) {
    load(sig, 'plane');
    for (const motion of ['near-lo', 'near-hi', 'none', 'big']) draw(sig, 'plane', { commas: true, motion, useDomainGL: false }, STRANDS_DREW, `the commas' blur, the hand ${motion}`);
  }
  put({ op: 'flags', f: { 'commas.gl': true, 'weave.gl': true, 'commas.glRest': true }, a: DREW_ALL, dt: 0, label: 'the flags as they stand' });

  // ---- the Ripples with a gap between their levels, drawn in 2D on a folded flat chart
  for (const [sig, chart] of [['*632', 'proj'], ['2222', 'riemann']]) {
    load(sig, chart);
    for (const levelGap of [0.3, 0]) draw(sig, chart, { print: 'ripples', levelGap }, NONE_DREW, `the Ripples, a level gap of ${levelGap}`);
  }

  // (since the second look of Mon 14 Dec 2026, R2-M1, R2-S1, R2-S2: three groups more, after all the others)
  // ---- what a reader answers after a frame of another surface that left it otherwise. The sphere's and the bad
  // orbifold's every path writes the same answer for some readers (disc.js: the 2D pool's scale 1, lastPatScale; the
  // bad orbifold's path '2d'; the folding pass's result none, lastDomainInfo, which blurInfo() and chainGL() answer
  // from), so within those surfaces a write dropped is never told: only their first frame after a frame that left
  // another answer tells it. So, on the hyperbolic plane: a 2D shutter at a reduced pool (lod 0.7, the hand moving;
  // the strands' painter and the folding pass refusing; the 2D blur refused, then drawn: the path '2d', then
  // '2d-blur'), and the plane drawn by the folding pass (its result kept); each then at once another surface, in each
  // of its worlds: the sphere drawn in GL (the globe, and a disc's chart with its rim), the sphere drawn in 2D (the
  // globe, and a projected chart), the bad orbifold. (lodInfo().patScale is what draw2's meters read: page-draw2-plane.js
  // protoStats, page-fidelity.js.)
  const BLUR_2D = { ...NONE_DREW, blur: DREW_ALL.blur };
  for (const [before, a, how] of [
    [{ print: 'chain', motion: 'big', lod: 0.7 }, NONE_DREW, 'a 2D shutter at a reduced pool, its blur refused'],
    [{ print: 'chain', motion: 'big', lod: 0.7 }, BLUR_2D, 'a 2D shutter at a reduced pool, its blur drawn'],
    [{ print: 'chain' }, DREW_ALL, 'the plane drawn by the folding pass'],
  ]) {
    for (const [sig, chart, patch, b, what] of [
      ['532', 'globe', { marks: false }, DREW_ALL, 'the sphere in GL'],
      ['532', 'projdisc', { marks: false }, DREW_ALL, 'the sphere in GL'],
      ['532', 'globe', {}, NONE_DREW, 'the sphere in 2D'],
      ['532', 'stereo', {}, NONE_DREW, 'the sphere in 2D'],
      ['23', 'disc', {}, DREW_ALL, 'the bad orbifold'],
    ]) {
      load('3333', 'disc');
      draw('3333', 'disc', before, a, `a reader after another surface: ${how}`);
      load(sig, chart);
      draw(sig, chart, patch, b, `a reader after another surface: ${what} at once, after ${how}`);
    }
  }

  // ---- the last picture moved to another zoom (draw2's reproject at a zoom of its own: plan-pattern.js
  // planReproject), refused, then the frame drawn at that zoom: reprojectGL gives back the zoom's step it took
  // (disc.js, its undo), and the frame takes the step itself; and the move drawn, the step spent in it, and the frame
  // after it at that zoom
  for (const [how, refused] of [['refused', true], ['drawn', false]]) {
    load('3333', 'disc');
    draw('3333', 'disc', { print: 'chain' }, STRANDS_DREW, `the last picture moved to another zoom, ${how}: the first frame, the names picked`);
    draw('3333', 'disc', { print: 'chain' }, STRANDS_DREW, `the last picture moved to another zoom, ${how}: the rim laid`);
    put({ op: 'reproject', v: { sig: '3333', chart: 'disc', dark: false, motion: 'none', zoom: 1.05, psu: true }, a: refused ? { ...STRANDS_DREW, reproj: { draw: false, blur: false } } : STRANDS_DREW, label: `the last picture moved to another zoom, ${how}: reproject 3333 disc to zoom 1.05` });
    draw('3333', 'disc', { print: 'chain', zoom: 1.05, rest: false, motion: 'tiny' }, STRANDS_DREW, `the last picture moved to another zoom, ${how}: the frame at zoom 1.05`);
  }

  // ---- the Kagome weave with weave.gl off (a flag the page's address sets): the plain weave obeys the flag and is
  // drawn in 2D, the Kagome weave does not and is handed to the strands' painter (disc.js, glKagome)
  put({ op: 'flags', f: { 'commas.gl': true, 'weave.gl': false, 'commas.glRest': true }, a: DREW_ALL, dt: 0, label: 'the weave not in GL (weave.gl off)' });
  for (const [sig, chart] of [['3333', 'disc'], ['*632', 'plane']]) {
    load(sig, chart);
    for (const weave of ['kagome', 'plain']) draw(sig, chart, { weave, motion: 'big' }, STRANDS_DREW, `the ${weave === 'kagome' ? 'Kagome' : 'plain'} weave, weave.gl off`);
  }
  put({ op: 'flags', f: { 'commas.gl': true, 'weave.gl': true, 'commas.glRest': true }, a: DREW_ALL, dt: 0, label: 'the flags as they stand' });

  // (since the third look of Mon 14 Dec 2026, R3-M1, R3-M3, R3-S1: three groups more, after all the others)
  // ---- the sphere zoomed. The page draws the sphere at its zoom (page-draw2-sphere.js, `zoom: patZoom`), and at zoom 1 the
  // disc's radius at that zoom (Rpx) is its radius at 1 (RpxBase): a slip between the two, in what the sphere's GL
  // painter is handed, its kept GL rim, its 2D painter or its marks' warmer, is told only at another zoom. Each chart
  // opened at a zoom: drawn in GL with the marks off (the rim laid, then kept), with the marks on, at a zoom the hand
  // moved on (the rim laid anew); in 2D under the Fluid with the marks off (the rim laid, then kept); in 2D with the
  // marks (every GL painter refusing); its marks warmed.
  for (const [chart, zoom] of [['globe', 1.6], ['projdisc', 1.6], ['lambert', 1.6], ['stereo', 1.6], ['peirce', 1.6], ['globe', 0.7], ['projdisc', 0.7]]) {
    load('532', chart, zoom);
    const z = { zoom };
    draw('532', chart, { ...z, marks: false }, DREW_ALL, `the sphere zoomed ${zoom}: in GL, the marks off, the rim laid`);
    draw('532', chart, { ...z, marks: false }, DREW_ALL, `the sphere zoomed ${zoom}: in GL, the rim kept`);
    draw('532', chart, { ...z }, DREW_ALL, `the sphere zoomed ${zoom}: in GL, the marks on`);
    draw('532', chart, { zoom: +(zoom * 1.1).toFixed(4), marks: false }, DREW_ALL, `the sphere zoomed ${zoom}: in GL, the zoom moved on by the hand`);
    draw('532', chart, { ...z, marks: false, fluid: true }, DREW_ALL, `the sphere zoomed ${zoom}: in 2D under the Fluid, the rim laid`);
    draw('532', chart, { ...z, marks: false, fluid: true }, DREW_ALL, `the sphere zoomed ${zoom}: in 2D under the Fluid, the rim kept`);
    draw('532', chart, { ...z }, NONE_DREW, `the sphere zoomed ${zoom}: in 2D with its marks`);
    put({ op: 'warm', what: 'sphere', v: probeView('532', chart, { ...z }), a: DREW_ALL, label: `the sphere zoomed ${zoom}: its marks warmed: 532 ${chart}` });
  }

  // ---- the names after each thing that moves them, at rest and not, into each path that writes them (D.draw: the
  // plane's kept rim settles them at rest; its full frame and its 2D shutter pick them through the 2D painter; a
  // folded flat chart, the sphere and the bad orbifold set them as picked at every frame). What moves them: the hand
  // carrying them (D.carry on the hyperbolic plane, D.carryFlat on the flat one, as page.js does with a drag), the
  // pattern changed under them (D.namesMoved, a slider), a picture to be read (D.settleNames), and the names put up
  // afresh (D.resetNames; a load does it too). After each: a frame with the hand on the picture, then two at rest.
  // (A kept rim that settled the names only when it laid the rim anew lived through every run before this group.)
  const BLUR_2D_NAMES = { ...NONE_DREW, blur: DREW_ALL.blur };
  for (const [sig, chart, patch, a, what, movers] of [
    ['3333', 'disc', { print: 'chain' }, STRANDS_DREW, 'the plane\'s kept rim, the strands\' painter', ['carry', 'moved', 'settle', 'reset']],
    ['3333', 'uhp', { print: 'chain' }, DREW_ALL, 'the half-plane\'s kept rim, the folding pass', ['carry', 'moved', 'settle', 'reset']],
    ['*632', 'plane', {}, DREW_ALL, 'the flat plane\'s kept rim', ['carryFlat', 'moved', 'settle', 'reset']],
    ['3333', 'disc', { print: 'chain', names: true }, STRANDS_DREW, 'the plane\'s full frame, the names shown', ['carry', 'settle']],
    ['3333', 'disc', { print: 'chain', names: true, shutter: true }, BLUR_2D_NAMES, 'the plane\'s 2D shutter, the names shown', ['carry', 'settle']],
    ['*632', 'proj', { names: true }, DREW_ALL, 'a folded flat chart, the names shown', ['moved', 'settle']],
    ['532', 'globe', { names: true }, DREW_ALL, 'the sphere, the names shown', ['moved', 'settle']],
    ['23', 'disc', { names: true }, DREW_ALL, 'the bad orbifold, the names shown', ['moved', 'settle']],
  ]) {
    const { shutter, ...view } = patch;
    // (the hand on the picture: moving, and so the 2D shutter where every GL painter refuses; at rest: no motion)
    const moving = { ...view, rest: false, motion: shutter ? 'big' : 'tiny' };
    load(sig, chart);
    draw(sig, chart, view, a, `the names: ${what}: the first frame, at rest`);
    draw(sig, chart, view, a, `the names: ${what}: at rest`);
    for (const how of movers) {
      if (how === 'carry') put({ op: 'pan', v: { sig }, by: 0.08, a, label: `the names: ${what}: the hand carries them: pan ${sig} 0.08` });
      else if (how === 'carryFlat') {
        put({ op: 'pan', v: { sig }, by: 0.08, a, dt: 0, label: `the names: ${what}: the hand moves the plane: pan ${sig} 0.08` });
        put({ op: 'carryFlat', dx: 0.08, dy: 0.048, a, label: `the names: ${what}: the hand carries them: carryFlat` });
      } else put({ op: 'names', how, a, dt: 0, label: `the names: ${what}: names ${how}` });
      draw(sig, chart, moving, a, `the names: ${what}: after names ${how}, the hand on it`);
      draw(sig, chart, view, a, `the names: ${what}: after names ${how}, at rest`);
      draw(sig, chart, view, a, `the names: ${what}: after names ${how}, at rest again`);
    }
  }

  // ---- what draw2 hands the folding pass that no step handed before: the figure's angle (theta) and the Fluid's
  // domain (page-draw2-plane.js; buildDomOpts hands both on). On the plane drawn by the folding pass, on a folded flat chart
  // (its canRender, then its render), and to the pass's warmer.
  const TD = { theta: true, domain: true };
  for (const [sig, chart, patch] of [['3333', 'disc', { print: 'chain' }], ['*632', 'plane', {}], ['*632', 'proj', {}], ['2222', 'riemann', {}]]) {
    load(sig, chart);
    draw(sig, chart, { ...patch, ...TD }, DREW_ALL, 'the folding pass handed the figure\'s angle and the Fluid\'s domain');
    draw(sig, chart, { ...patch, ...TD, motion: 'big', rest: false }, DREW_ALL, 'the same, the hand moving');
    put({ op: 'warm', what: 'folding', v: probeView(sig, chart, { ...patch, ...TD }), a: DREW_ALL, label: `the folding pass warmed with the figure's angle and the Fluid's domain: ${sig} ${chart}` });
  }
  // A group highlighted over the ordinary marks hides its own copies, except a selected cone.
  // The following frame must draw the whole group again.
  for (const [sig, chart] of [['3333', 'disc'], ['*632', 'plane'], ['*632', 'proj']]) {
    load(sig, chart);
    draw(sig, chart, { omitCentres: true, selCones: [0] }, DREW_ALL, 'omit generator centres except the selection');
    draw(sig, chart, {}, DREW_ALL, 'all marks after generator highlights');
  }
  return out;
}
