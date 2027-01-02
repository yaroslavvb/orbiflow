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
  '.fields-gl': row('fields-gl.js', 'fluid-shutter.js'),
  '.pat-gl': row('vendor/motion/pattern-gl.js', 'vendor/motion/flow-blur.js'),
  '#p2': row('vendor/motion/pattern-ext.js', 'vendor/motion/flow-blur.js'),
  // (these four stand at rest. In motion the pane takes what they paint into its own shutter: disc.js, underPaint and underMesh, and on Riemann's sphere and the projective chart blurRound. Until Sun 27 Dec 2026 it had
  // none for a drawing there, for the ring of a frieze under a zoom, and for the ball's own turn on its three sheets, and all of the picture rode sharp)
  '#clocks': row('clocks-paint.js', 'chain-gl.js'),
  '.clocks-fold': row('clocks-fold-gl.js', 'chain-gl.js'),
  '.clocks-lines': row('clocks-fold-gl.js', 'chain-gl.js'),
  '#drawing': row('draw-view.js', 'chain-gl.js'),
  '.clocks-gl': row('clocks-shutter-gl.js', 'clocks-shutter-gl.js'),
  '.clocks-ball': row('clocks-ball-gl.js', 'exposure.js'),
  '.chain-gl': row('chain-gl.js', 'chain-gl-geom.js'),
  '#c2': row('disc.js', 'chain-gl.js'),                                      // (and over the picture that the card has, OVER)
  '#tc-over': row('tc-over.js', 'lit-exposure.js'),                          // (and what stands upright under a hand that turns the picture: turn-sign.js, by the same shutter. On what lies open the stage has that in its own picture: open-upright.js)
  // the Surface, and its two guests
  '#c3': row('gl3.js', 'blur3.js'),                                          // (and at the end of Unfold the edges of the tiles, OVER)
  '#labels3': row('gl3-names.js', 'signs-gl.js'),                             // (page elements at rest; in motion the stage lays them into the exposed picture, and these are put away)
  '#unfc': row('vendor/zipper/render3d.js', 'vendor/zipper/render3d-shutter.js'),
  '#unf-labels': row('guesthelp.js', 'signs-gl.js'),                           // (and these: they are signs of the stage's in motion, and are put away)
  '.unf-last': stands('page-guests.js', 'the last picture of what was open, which goes as the view shuts'),
  '#zipc': row('vendor/zipper/render3d.js', 'vendor/zipper/render3d-shutter.js'),
  '#zip-labels': row('vendor/zipper/render3d-labels.js', 'signs-gl.js'),       // (the same)
  '.zip-marks': row('guesthelp.js', 'signs-gl.js'),
  '.zip-name': stands('zipview.js', 'the name of the zip proof, on the ground behind the patch, which goes over it'),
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
    paintFunnels: PICTURE, paintFriezeTint: PICTURE, paintWeave: PICTURE, paintCuspEnds: PICTURE, paintRimLight: PICTURE, paintListEnd: PICTURE, paintCollarTiers: PICTURE,
    // (part of the picture too, but for one print: the Commas on Poincaré's disc have a pane of their own, #p2, and what these lay over that knows no shutter: the lines round the cells, the line round a chosen cell and those round chosen
    // commas. It opens by its address alone)
    paintCommas: open('disc-paint-2d.js', `${HIS}, over the pane of the Commas`), paintCollars: open('disc-paint-2d.js', `${HIS}, over the pane of the Commas`),
    // (where the card has the picture these have what it leaves them: what is chosen, a high order's ring)
    paintCones: row('disc-paint-2d.js', 'pane-shutter.js'), paintFunnelCuffs: row('disc-paint-2d.js', 'pane-shutter.js'), paintLinesAndRungs: row('disc-paint-2d.js', 'pane-shutter.js'),
    paintPreview: row('disc-paint-2d.js', 'pane-shutter.js'), paintNames: row('disc-paint-2d.js', 'pane-shutter.js'),
    paintRimAndCusps: row('disc-paint-2d.js', 'pane-shutter.js'),
  },
  'euclid-draw.js': {
    in: ['drawEuclidProjected'],
    layMean: stands('euclid-draw.js', 'the ground of the picture that stands in until the painter of the card is there, under its copies: stand-in.js'),
    openChart: PICTURE, paintOpenTint: PICTURE, paintPrint: PICTURE, paintFar: PICTURE, shadeLimb: PICTURE,
    paintLines: row('euclid-draw.js', 'pane-shutter.js'), paintCones: row('euclid-draw.js', 'pane-shutter.js'), paintPreview: row('euclid-draw.js', 'pane-shutter.js'), paintNames: row('euclid-draw.js', 'pane-shutter.js'),
    strokeDisc: row('paint-2d.js', 'pane-shutter.js'),
  },
  'disc-paint-sphere.js': {
    in: ['paintSphereGLOverlay'],
    strokeGlobeLines: PICTURE, laySphereMarks: PICTURE, drawSphereProjected: PICTURE,
    drawSphereDiscRim: row('sphere-draw.js', 'pane-shutter.js'), paintSphereNamePills: row('sphere-draw.js', 'pane-shutter.js'),
  },
  'gl3.js': {
    in: ['draw'],
    expose: row('gl3.js', 'blur3.js'), exposeSlide: row('gl3.js', 'blur3.js'), exposeEdges: row('gl3.js', 'edge-shutter.js'),       // (a slide of a ball that one sees into: globe-shutter.js, by the same; and its outline, which goes no way that a place of it goes, laid over that wherever it was: open-ball.js, roundsOf)
    paintSharp: stands('gl3-printed.js', 'the picture at rest, and one whose edges do not move'),
    layLast: stands('last-picture.js', 'the last picture, which goes as the pane takes another size'),
  },
});

/** Canvases that nobody sees, by file, and how many each makes: what is painted on them is read, or laid on one of the above. */
export const UNSEEN = Object.freeze({
  'canvas-probe.js': 4, 'clocks-shutter-gl.js': 1, 'copy-labels.js': 1, 'disc.js': 2, 'draw-beside.js': 3, 'draw-pole.js': 1, 'draw-tile-gl.js': 2, 'draw-view.js': 1, 'clocks-paint.js': 1, 'euclid-draw.js': 1, 'gl3.js': 1, 'meter-probes.js': 1, 'page-shot.js': 1, 'print-canvas.js': 1,
  'sig-cost.js': 1, 'signs-gl.js': 1, 'smear.js': 1, 'sphere-draw.js': 1, 'sphere-gl.js': 1, 'surface-view-pics.js': 1, 'torus-print.js': 4, 'vendor/motion/pattern-ext.js': 1, 'waves-probe.js': 1,
});
/** Files that move an element of the page which does not go with the picture. */
export const ELSEWHERE = Object.freeze({
  'famous.js': 'the sheets of the book', 'page-catalog.js': 'the pictures, as one surface goes and the next comes', 'emblem.js': 'a sign, once', 'float-place.js': 'a card or a list, where it is put up',
  'vendor/zipper/render3d-messages.js': 'a note over a stage that cannot draw', 'vendor/folding/timeline.js': 'the ticks of a strip',
});
