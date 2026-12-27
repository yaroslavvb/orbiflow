// moving-layers.js — every layer that is drawn on a picture that moves, and the exposure that it goes through.
//
// One shutter (DESIGN_PRINCIPLES.md, 3): what lies on the picture goes through the picture's exposure. From 3 to 26 Dec 2026 twenty-five of his notes each named one more layer that rode sharp over a blurred
// print, and then he asked: "I thought there was a shared way of doing motion blur, or why do I keep finding new cases?" There was a rule, and no place where a new layer had to say how it keeps it. This is the
// place. A layer has a row by its name in the document, a painter one by its function, and the row says one of these:
//   shut     the file whose exposure it goes through
//   stands   why it needs none: it does not go with the picture
//   open     that it rides sharp over it yet, and since when that is known. This list only gets shorter
// `by` is the file that draws it. test/moving-layers.test.js reads the source and fails for a canvas, a layer of labels, a painter of the pane or a part of what is laid over it that has no row here; and
// tools/sharp-layers.mjs looks at the pictures themselves, whatever a row says. (The page does not import this file.)

const row = (by, shut) => Object.freeze({ by, shut }), stands = (by, why) => Object.freeze({ by, stands: why }), open = (by, since) => Object.freeze({ by, open: since });
const HIS = 'his note of Sat 26 Dec 2026, 13:41';

/** What lies in the two panes, from the lowest up: the canvases and the layers of labels, by the id or the last class that they have. */
export const LAYERS = Object.freeze({
  // the Pattern
  '.fluid-gl': row('fluid-gl.js', 'fluid-shutter.js'),
  '.waves-gl': row('waves-gl.js', 'fluid-shutter.js'),
  '.pat-gl': row('vendor/motion/pattern-gl.js', 'vendor/motion/flow-blur.js'),
  '#p2': row('vendor/motion/pattern-ext.js', 'vendor/motion/flow-blur.js'),
  // (these four stand at rest. In motion the pane takes what they paint into its own shutter: disc.js, underPaint and underMesh. Where it has none they still ride sharp, all of the picture: a drawing on Riemann's sphere
  // and on the projective chart, the ring of a frieze under a zoom, and the ball's own turn on its three sheets. QUEUE.md, 17)
  '#clocks': row('clocks-paint.js', 'chain-gl.js'),
  '.clocks-fold': row('clocks-fold-gl.js', 'chain-gl.js'),
  '.clocks-lines': row('clocks-fold-gl.js', 'chain-gl.js'),
  '#drawing': row('draw-view.js', 'chain-gl.js'),
  '.clocks-gl': row('clocks-shutter-gl.js', 'clocks-shutter-gl.js'),
  '.clocks-ball': row('clocks-ball-gl.js', 'exposure.js'),
  '.chain-gl': row('chain-gl.js', 'chain-gl-geom.js'),
  '#c2': row('disc.js', 'chain-gl.js'),                                      // (and over the picture that the card has, OVER)
  '#tc-over': row('tc-over.js', 'lit-exposure.js'),
  // the Surface, and its two guests
  '#c3': row('gl3.js', 'blur3.js'),                                          // (and at the end of Unfold the edges of the tiles, OVER)
  '#labels3': open('gl3-names.js', 'Sat 26 Dec 2026, on a figure that opens (on a closed one each is drawn out along its way)'),
  '#unfc': row('vendor/zipper/render3d.js', 'vendor/zipper/render3d-shutter.js'),
  '#unf-labels': row('guesthelp.js', 'vendor/zipper/render3d-shutter.js'),
  '.unf-last': stands('page-guests.js', 'the last picture of what was open, which goes as the view shuts'),
  '#zipc': row('vendor/zipper/render3d.js', 'vendor/zipper/render3d-shutter.js'),
  '#zip-labels': open('vendor/zipper/render3d-labels.js', 'Sat 12 Dec 2026 (render3d.js, "NOT DONE")'),
  '.zip-marks': row('guesthelp.js', 'vendor/zipper/render3d-shutter.js'),
  // over the whole page
  '.pen-ring': stands('page-pen.js', 'it goes with the pencil\'s tip, and the picture goes under it'),
});

/** The pane's painters, by their rows in plan-pane.js. */
export const PAINTERS = Object.freeze({
  'sphere-gl': row('sphere-gl.js', 'sphere-shutter.js'),
  folding: row('domain-gl.js', 'chain-gl-geom.js'),
  'strands-gl': row('chain-gl.js', 'chain-gl-geom.js'),
  mesh: row('chain-gl.js', 'chain-gl-geom.js'),
  '2d-blur': row('chain-gl.js', 'chain-gl-geom.js'),
  reproject: row('chain-gl.js', 'chain-gl-geom.js'),
  '2d': stands('disc.js', 'the picture at rest, and that of a browser with no WebGL'),
  'flat-2d': stands('disc.js', 'the same'),
  'sphere-2d': stands('disc.js', 'the same'),
  pool: stands('disc.js', 'the picture that was made for a shutter which then stayed shut: it hardly moved'),
  bad: stands('disc-paint-sphere.js', 'a diagram that no hand moves'),
});

/**
 * What the pane's own canvas is given, and the stage's, by the functions that lay it (`in`) and the painters that these call. What is `shut` here is part of the picture that the pane's shutter takes; the rest is laid
 * over a picture that has been through one.
 */
const PICTURE = row('disc.js', 'chain-gl.js');
export const OVER = Object.freeze({
  'disc-paint-2d.js': {
    in: ['paintPattern', 'paintOverlay'],
    layPlane: stands('disc-paint-2d.js', 'the outline that all of it is clipped to'),
    paintFunnels: PICTURE, paintFriezeTint: PICTURE, paintCommas: PICTURE, paintWeave: PICTURE, paintCollars: PICTURE,
    // (where the card has the picture these have what it leaves them: what is chosen, a high order's ring)
    paintCones: open('disc-paint-2d.js', HIS), paintFunnelCuffs: open('disc-paint-2d.js', HIS), paintLinesAndRungs: open('disc-paint-2d.js', HIS),
    paintPreview: open('disc-paint-2d.js', HIS), paintNames: open('disc-paint-2d.js', HIS),
    paintRimAndCusps: open('disc-paint-2d.js', 'Thu 24 Dec 2026, under a zoom (QUEUE.md, 17)'),
  },
  'euclid-draw.js': {
    in: ['drawEuclidProjected'],
    openChart: PICTURE, paintOpenTint: PICTURE, paintWeave: PICTURE, paintCollarsEuclid: PICTURE, paintCommasEuclid: PICTURE, shadeLimb: PICTURE,
    paintLines: open('euclid-draw.js', HIS), paintCones: open('euclid-draw.js', HIS), paintPreview: open('euclid-draw.js', HIS), paintNames: open('euclid-draw.js', HIS),
    strokeDisc: open('paint-2d.js', 'Thu 24 Dec 2026, under a zoom (QUEUE.md, 17)'),
  },
  'disc-paint-sphere.js': {
    in: ['paintSphereGLOverlay'],
    strokeGlobeLines: PICTURE, globeMarks: PICTURE, paintSphereMarksFlush: PICTURE, drawSphereProjected: PICTURE,
    drawSphereDiscRim: open('sphere-draw.js', 'Thu 24 Dec 2026, under a zoom (QUEUE.md, 17)'), paintSphereNamePills: open('sphere-draw.js', HIS),
  },
  'gl3.js': {
    in: ['draw'],
    expose: row('gl3.js', 'blur3.js'), exposeSlide: row('gl3.js', 'blur3.js'), paintSharp: open('gl3-printed.js', `the edges of the tiles at the end of Unfold: ${HIS}`),
    layLast: stands('last-picture.js', 'the last picture, which goes as the pane takes another size'),
  },
});

/** Canvases that nobody sees, by file, and how many each makes: what is painted on them is read, or laid on one of the above. */
export const UNSEEN = Object.freeze({
  'canvas-probe.js': 4, 'clocks-shutter-gl.js': 1, 'disc.js': 2, 'draw-beside.js': 3, 'draw-pole.js': 1, 'draw-tile-gl.js': 2, 'draw-view.js': 1, 'clocks-paint.js': 1, 'meter-probes.js': 1, 'page-shot.js': 1, 'print-canvas.js': 1,
  'sig-cost.js': 1, 'sphere-draw.js': 1, 'sphere-gl.js': 1, 'surface-view-pics.js': 1, 'torus-print.js': 3, 'vendor/motion/pattern-ext.js': 1, 'waves-probe.js': 1,
});
/** Files that move an element of the page which does not go with the picture. */
export const ELSEWHERE = Object.freeze({
  'famous.js': 'the sheets of the book', 'page-catalog.js': 'the pictures, as one surface goes and the next comes', 'emblem.js': 'a sign, once', 'float-place.js': 'a card or a list, where it is put up',
  'vendor/zipper/render3d-messages.js': 'a note over a stage that cannot draw', 'vendor/folding/timeline.js': 'the ticks of a strip',
});
