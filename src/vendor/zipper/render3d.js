// render3d.js — the 3D pane of The Folding (SPEC §5.8): a translucent thin-plastic surface whose far side and
// interior stay readable, with bold edge lines that shine through it. WebGL2, no libraries.
//
//   const R = createRenderer(canvas, { labelLayer });
//   R.setSurface({ positions: Float32Array(3n), indices: Uint32Array(3m), tint?: Uint8Array(n), uv?: Float32Array(2n), fade?: Float32Array(n),
//                  round?: { of: Uint8Array(n), c: [[x, y, z], ...] } })      round: which points stand on a ball, and the balls' middles (roundNormals)
//   R.updatePositions(Float32Array(3n))        same topology, new positions (every animation frame)
//   R.setCuts([{ p: [x,y,z], size }])          round holes in the sheet: what lies nearer to p than size is not drawn (a renderer made with `cuts`)
//   R.setLines([{ points: Float32Array(3k), color: [r,g,b], width /*css px*/, alpha = 1, dashed = false, xray = 0.35, fade? }])
//   R.setMarkers([{ p: [x,y,z], color: [r,g,b], size /*css px*/, shape: 'dot'|'ring'|'square', label? }])
//   R.setFrame({ center: [x,y,z], radius }, immediate = false)    what must stay in view; eased
//   R.setStyle({ front, back, opacity, background })  colours as [r,g,b] in 0..1 (or '#rrggbb'); background null = transparent
//   R.setStyle({ print, printFront, printBack, palette })  the print on the paper and the palette: see below
//
// The print (13 Nov 2026; src/pattern.js). setSurface's `uv` gives every vertex its point of the PAPER (the plane
// point it is at t = 0). With style.print = printUniforms(print) the shader
// evaluates the print there, per pixel and anti-aliased (so no mesh is cut for it, and it is crisp at every zoom): the
// base colour is printFront[0] / [1] (light / dark) on the paper's front and printBack[0] / [1] on its back, instead
// of front / back. print: null (or mode 0), or a surface without uv: no print.
// style.palette (the 22x lab): [{ front, back }, ...] up to 16; a vertex tint of 4 + i takes colour i of it.
//
// A SHAPE print (the pattern round of 13 Nov 2026): any two-tone pattern of a lattice, handed over as a signed-distance
// TEXTURE of one lattice cell. style.print = { mode: 3, A, I, O, tex } with
//   I    Float32Array(4), the rows of [e1 e2]^-1: the lattice coordinates of a paper point p are
//        (s, t) = (I.xy . (p - origin), I.zw . (p - origin))
//   O    Float32Array(3): (origin.x, origin.y, range)          A    Float32Array(4): (e1, e2); checked, the shader does
//        not need it. L is not looked at.
//   tex  { size, data: Uint8Array(size * size), range }: one channel; texel (i, j) (index j * size + i) has its centre
//        at the lattice coordinates ((i + 0.5) / size, (j + 0.5) / size). Its value v is the signed distance
//        sd = (v - 128) / 127 * range, in paper units, to the nearest outline, NEGATIVE inside the DARK tone (255: `range`
//        or more outside, 1: `range` or more inside). The pattern repeats in s and t. range = tex.range (O[2] where the
//        tex has none). size: a power of two is safest (the coarser levels of another size do not repeat exactly).
// The texture is kept BY REFERENCE, never copied, and uploaded only when tex.data (the array itself) or tex.size is
// another one than last time, so the same tex can be handed over on every colour change of a fold at no cost; do not
// write into a data array after handing it over (a lost context is restored from it). The old texture is deleted, and
// so is the last one when the print is no longer a shape print. R.stats.printUploads counts the uploads.
// What the shader does with it: it samples sd
// at the continuous lattice coordinates (REPEAT; trilinear, anisotropic where the GPU can) and draws
//     tone = clamp(0.5 - sd / clamp(w, 1e-6 range, 2 range), 0, 1)          0 light .. 1 dark
// where w is the pixel's footprint ACROSS the outline in paper units: |J^T g| for the paper under the pixel
// J = [dFdx(uv) dFdy(uv)] and the unit gradient g of sd (its direction read off the screen derivatives of sd, its
// length never trusted). So an outline is a ramp one pixel wide at every zoom, on a tilted sheet too (w is small for an
// outline that runs away from the eye, large for one that lies across); and where the footprint reaches 2 range (the
// tile is small on screen) the tone is 0.5 - sd / (2 range), LINEAR in the texture, i.e. the plain mip-mapped mean of
// the print: calm, nothing to sparkle. Corners are rounded off at the scale of a texel, and a mark thinner than about
// two texels cannot be held faithfully. Measured on a GPU: dev/patterns/tex-demo.mjs, notes/patterns-renderer.md.
//
// A tint under 4 is two bits (constant over each triangle) that no surface of this page sets: bit 0 = ghost (a
// kaleidoscope star's secondary tiles), bit 1 = fill (the pattern's comma filled into the sheet). The colour of a
// triangle is front / back (by the side the eye sees), then ghost where bit 0 is set, then fill where bit 1 is set, on
// both sides alike; lighting and translucency as for every other part of the sheet.
//   R.render()                                 draw now
//   R.project([x,y,z]) -> [cssX, cssY, visible]   css px from the canvas's top left; visible = in front of the eye and inside the canvas
//   R.hidden([[x,y,z], ...]) -> [bool, ...]    which of these points the surface hides from the eye; null when it is too big to ask
//   R.getView() -> { q: [x,y,z,w], zoom, put: [x,y], lean: [x,y,stood] where a hand that holds a place of it has taken it aside }
//   R.setView(v)                               v.at, [x, y] of the window: a hand is there as it sets the zoom, and that place of the picture stays there
//   R.rollBy(g, at)                            a hand turns the picture by g about the line of sight, radians anticlockwise, about the place that it holds (at: there, [x, y] of the window), or about the picture's middle
//   R.middle() -> [x, y]                       where that stands in the pane, css px
//   R.putBy(dx, dy) -> [dx, dy]                a hand takes the whole picture along in its pane, css px; how far it went, for a part of it stays in sight
//   R.resize()
//   R.clear() -> [wide, high]                  what of the canvas the page leaves clear, css px;  R.onRoom(cb): that has changed, and a picture comes (a setFrame in cb is in it)
//   R.ready() -> bool                          have the card's programs been made? (see "The start" below)
//
// The parts, each a file beside this one: render3d-camera.js (a view, its matrices), -motion.js (the camera as it moves),
// -hand.js (the hand that moves it), -setters.js (what a caller hands over), -mesh.js and -lines.js (that made ready),
// -passes.js and -shaders.js (the scene on the card), -exposure.js and -shutter.js (the shutter, and its numbers),
// -labels.js and -label-spots.js (the markers' labels), -messages.js (what is said when something cannot be done).
//
// Conventions. World: the plane is z = 0, x right, y up, +z toward the viewer. The triangles of the surface are
// counter-clockwise seen from +z in the flat tile; that side is the FRONT (style.front), the other the BACK.
// The view is an orientation quaternion q (world -> camera space; camera space has x right, y up, z toward the eye),
// a zoom factor (1 = the frame sphere just fits; 0.5 … 3.2), and where a hand has put the picture in its pane (put: right
// and down, by the pane's size: place-hand.js, placeUnit; a view that leaves it out moves nothing). Nothing but setView() and the person's own hand and
// keys changes them: setSurface, updatePositions, setFrame and resize never touch the orientation.
//
// Calling pattern. The data setters copy what they are given (the arrays can be reused at once; the two exceptions are
// the data array of a shape print's texture, kept by reference: see above, and `round`, which is read at every
// updatePositions: a part of a surface that comes to lie on a ball says so then) and never draw;
// call R.render() after them — once per animation frame. If nobody does, the renderer draws by itself on the next
// frame, and it always redraws by itself while the camera moves (drag, momentum, zoom, eased frame, reset glide).
// The canvas is sized from its CSS box (a ResizeObserver watches it). devicePixelRatio is capped at 2, and a
// drawing buffer never exceeds 2.4 million pixels (only canvases beyond about 775 x 775 css px at dpr 2 notice).
//
// The start (Wed 23 Dec 2026). createRenderer gives the card its programs to make, all at once, and comes back before they
// are made: 60 to 250 ms where no cache has them, in which the page goes on. The renderer draws nothing of its own accord
// until they are. R.ready() says when; R.render() does not ask, and waits for them, as R.ready(true) does. Whatever else
// a caller asks of R.gl in that time waits as well: let it ask before, or after.
//
// How a frame is drawn:
//   A  depth-only pass of the surface                         -> depth of the NEAREST sheet at every pixel
//   B  colour, every fragment BEHIND the nearest sheet        triangles sorted back to front on the CPU (centroid depth)
//   C  colour, the nearest sheet itself                       exact per pixel, whatever the sort says
//   D  lines: where hidden behind the nearest sheet with alpha * xray, then where visible with full alpha; markers likewise.
// Because of C the top sheet is always right: along a self-intersection line, where two sheets nearly touch, on a
// flap lying on the sheet below. So one or two overlapping sheets are exact per pixel. With exactly THREE, the two
// behind the top one are put in order per pixel too whenever they face opposite ways — a sheet folded back on
// itself, the usual way two sheets come to lie almost on top of each other (the stencil buffer counts the sheets
// and remembers which way the farthest one faces; see drawNow; those extra passes run only while a coarse probe
// on the CPU finds three sheets somewhere in the picture). Only from four sheets on does the order of the
// hidden ones rest on the CPU sort alone. That sort can be wrong, faintly (it is seen through the top sheet),
// where hidden sheets nearly coincide and their triangles do not line up — dev/render-demo.html?shape=zigzag&crossed=1
// shows it. Mesh advice for the fold modules:
//   · layers stacked on purpose: give every layer the same triangulation (the mirror image of the base cell's, as
//     a kaleidoscope lifts it), so that stacked triangles coincide; then the stack sorts exactly;
//   · flat pieces that must look flat: do not share vertices across a sharp crease (normals are smooth across
//     shared vertices; the shader falls back to the face normal when the two disagree by more than ~20-35 degrees);
//   · the 16-bit depth key and the centroid sort like small triangles: a triangle should not span the whole scene.
// Lines and markers are pulled toward the eye by about their own width before the hidden / visible test, so a line
// lying ON a sheet is visible, and so is one lying a hair's breadth under it. Every pixel of a line is tested at the
// depth of the nearest point of its centre line (continuous along the polyline), so a line lying along a folded edge
// does not turn bold and grey segment by segment.
//
// Additions to the SPEC (all optional):
//   viewFromAzEl(azDeg, elDeg, zoom = 1) -> view;  R.setView also takes { az, el, zoom? } in degrees.
//     az = 0, el = 55 is the default view; el = 90 looks straight down the z axis with +y up-screen;
//     the camera sits at azimuth az, measured from the -y direction, counter-clockwise seen from +z.
//   Keys on the focused canvas: arrows turn, + / - zoom, Home or 0 glides back to the default view in
//     0.35 s. Two fingers: pinch zooms, twist rolls about the line of sight. Two taps on one place: nearer there.
//   A dashed line's dashes are painted on the surface: their length is a world length (period = 0.055 x the frame radius
//     given by the first or the last immediate setFrame, i.e. about 2.5 % of the smaller canvas side at zoom 1); it does
//     not crawl while the camera or the frame moves, and it grows with the zoom.
//   marker.alpha (default 1), marker.xray (default 0.45).
//   A label sits in one of eight spots round its marker, chosen every frame so that it covers as little of the lines
//     (and of the other markers and labels) as it can, preferably on the side facing away from the centre of the
//     frame, always inside the canvas; it keeps its spot until another is clearly better (hysteresis) and glides to
//     the new one in 0.16 s. (See chooseLabelSpots. Cost per frame: about 0.1 ms for the app's scenes, about 1 ms
//     for 10 labels crowded by 40 polylines of 100 segments each.)
//   R.stats = { triangles, vertices, sortMs, cpuMs, frames, printUploads, moments, solid }
//     the last drawn frame: its CPU costs in ms (the sort, everything), and was the sheet drawn as a solid one; frames:
//     how many were drawn so far; printUploads: how often a shape print's texture went to the GPU so far
//   R.ok (false when WebGL2 is unavailable, or the card cannot make the programs: every method is then a harmless no-op), R.gl,
//   R.aniso (the filter for a picture that is seen aslant: [its name, how much], or null)
//   createRenderer(canvas, { labelLayer, fast: true })   never run the passes for three sheets (3 passes over the
//     surface instead of 5 while three sheets are in view): a knob for a GPU that cannot keep up
//   Labels are <span class="r3d-label"> children of labelLayer (restyle them with CSS; the defaults have zero specificity).
//
// Handled by the renderer itself (SPEC 8, contract C4):
//   Reduced motion. While the page asks for it (prefers-reduced-motion: reduce, followed live), nothing moves by
//     itself: no momentum after a drag or a key, the reset (button, 0 / Home) and the eased camera frame
//     jump straight to their end, the zoom takes its value at once (no spring, no elastic overshoot at its limits),
//     an arrow key turns the view by its whole step at once, and a label moving to another spot jumps there. What the
//     caller animates (the fold's playback) is the caller's. R.reducedMotion says which applies.
//   Lost WebGL context. While the browser has taken the context away, the marker labels are hidden and a one-line
//     message (role="status", class "r3d-message") lies over the canvas, in the canvas's parent element; when the
//     context comes back, everything is uploaded again (a shape print's texture too) and drawn, the message goes and
//     the labels return.
//   Accessibility. Unless the page set them already, the canvas gets role="application", aria-roledescription="3D view"
//     and an aria-label that names the keys (arrows turn, + and - zoom, 0 or Home resets) besides the gestures.
//
// The shutter (Sat 12 Dec 2026; his note on the page that holds this pane, Fri 11 Dec 2026, 20:31: "I'm looking at the
// [folding] view of 532, and when I spin, I see significant ghosting, but it's not showing up in the telemetry").
// Until then every frame was one sharp picture, so a turn of some tens of px a frame was a row of sharp copies.
//   What is exposed. A frame in which nothing but the camera has moved since the frame before it (the view, the zoom,
//     the frame eased or set), by a hand or by a motion that runs on, is the picture of a shutter that has been open for
//     as long as the page's one rule says (exposure.js): over the step from that frame's view to this one, and, where that is
//     long, with a soft end behind it along the step before, as that came. (Until Sun 27 Dec 2026 it was the even step at any
//     speed: "I thought there was a shared way of doing motion blur, or why do I keep finding new cases?") The scene is drawn
//     at N moments evenly along that way (the view slerped, the log of the zoom and the frame's centre taken in a line, the
//     radius in proportion), each by the passes of a still into a layer of its own (8 bits, one sample
//     a pixel: each moment is shifted by another fraction of a pixel, exposureJitter, so the moments together smooth
//     an edge as the canvas's samples smooth a still's), and the layers added up, each with its share, in LINEAR light (not in
//     the stored sRGB values: there a dark line smeared over a light ground comes out too dark), as the eye is shown them over
//     the ground behind the canvas. Nothing is drawn ahead of this frame's view, and nothing before the picture came: the
//     first frame after a rest is exposed over its own step and no further, and once the view has stood for longer
//     than its frames came apart the still of it is drawn (tick: the second frame of the screen after the last step
//     where the caller's frames and the renderer's own turn alternate, as measured on a stepped clock).
//     Sheets that let the others show through (opacity under 1) are drawn, in every moment, in the order sorted for
//     the frame's own view.
//   How many moments. As many as there are layers (EXPOSE_LAYERS), whatever the speed. Where that leaves neighbours more than
//     EXPOSE_GAP css px apart (a sample of the surface's vertices is followed across the step), each is smeared into the next
//     along the way that what is seen goes there: the sheet's ways are drawn once more, half as large, and the sum of the
//     moments is read along them (render3d-exposure.js, drawWays). More moments only for a way of some hundred px (EXPOSE_JOIN).
//     (Until Sun 27 Dec 2026 none was smeared: a pane as large as the page had 16 moments, 2 to 6 px apart, which stood
//     beside one another as fine copies. Against the light of 24 sharp pictures, 532 in Zip it up at 30 px a frame: 15.6 levels
//     of 255 off then, 0.9 now, with half the moments.) Where a context cannot smear them, as many as the canvas's pixels allow
//     (EXPOSE_BUDGET, capFor) or the layers hold, and blurInfo() says how far apart they stand (capped, gap).
//     The frames come first: when the frames after exposed
//     ones come late too often, the cap is lowered (createExposureGuard), never below EXPOSE_LEAST, and given back
//     a step at a time when they keep their time. After a still the buffers and the GPU's pipelines are made ready
//     (warmExposure), so the first frame of a motion waits for neither.
//   What is not exposed, and drawn as before. A still. A frame in which what is drawn has changed too (setSurface,
//     updatePositions, setLines, setMarkers, setStyle: the caller's own animation), or the canvas's size. (But a
//     step of the same surface, its points, its lines, its markers and its colours, under a view that is SAID to be a motion,
//     'move' below: the view's step is exposed, with the surface as it stands now. And a picture painted anew into the print's
//     own texture is no change that this renderer hears of: a turn under it is exposed like any other.) A JUMP of
//     the view: R.setView(v, 'cut'), and the renderer's own (reduced
//     motion's whole steps). A view set from outside with nothing said of it is a motion if a hand is down on the
//     canvas, a wheel has just turned over it, or a motion was drawn in the last CONTINUE_MS; else it is a jump.
//     R.setView(v, 'move') says it is a motion (a caller whose hand is on another element).
//   The ground. A canvas that is transparent (style.background null) is seen over the page: its moments are added
//     up as they look over that ground, and the result is the least cover that shows the sum over it. The ground is
//     the first background that is not clear among the canvas's ancestors (read as a motion begins), or white.
//   R.setTurn(fn)         fn(t) says whether the browser's frame of time t is one to draw in, for the frames this renderer
//                         draws of its own accord (a hand's turn, a glide, the still after a motion): the others go by.
//                         The page's pacer (pictureDue, src/loop.js); with none, every frame is
//   R.setShutter(on)      true / false, a number (the page's shutter in frames: 0 is off) or a function giving one
//                         of these, asked once a moving frame. Also createRenderer(canvas, { shutter }).
//   R.blurInfo() -> { ok, on, blurActive, moments, travel, steps, reads, gap, capped, most, why, warm, draws, smears }
//                         the frame on the canvas, or, when the view has moved since, the frame about to be drawn:
//                         was it exposed, with how many moments, how far the fastest point went in its step (css px), over how
//                         many such steps the shutter was open, how many reads fill the way from a moment to the next, how far
//                         apart neighbours are there (css px), is that too far; `why` a frame was
//                         not exposed ('still', 'first', 'size', 'content', 'cut', 'off', 'none', 'short');
//                         most: the cap as it stands
//   R.onDraw(cb)          cb() after every frame drawn, the renderer's own too (the still that follows a motion):
//                         for marks a caller lays over the canvas
//   R.onExpose(cb)        cb() before a frame that is exposed is drawn: for the signs (below) of what has just moved by itself
//   R.exposed, R.setSigns(list)      Labels (labelLayer) and a caller's marks are elements of the page, and no shutter takes an
//                         element. In an exposed frame this renderer draws them itself, into every moment (signs-gl.js), and its labels are
//                         put away. For a caller's: what they look like and where each stands, { p: a point of the scene, dx, dy: so
//                         many css px from it, look, left }, told after every frame (onDraw), and before one that is exposed (onExpose), or
//                         they would stand where the step before had them; and was the frame on the canvas such a
//                         one, so that the caller puts its elements away?
//   Moments that are smeared into one another, or more than EXPOSE_LAYERS of them, need a colour buffer of half floats for
//     their sum (EXT_color_buffer_float or EXT_color_buffer_half_float); without one a frame has EXPOSE_LAYERS at
//     the most. Where the layers themselves cannot be made, every frame is sharp, as before, and blurInfo().ok is
//     false.

import { SURFACE_FRONT, SURFACE_BACK, SURFACE_OPACITY, GROUND, PRINT_FRONT, PRINT_BACK, hexToRgb } from '../folding/palette.js';
import { createGpuFrameMonitor } from '../../gpu-monitor.js';
import { openContext } from '../../rooms.js';
import { openCanvasBounds } from '../../open-space.js';
import { viewFromAzEl, makeCamera } from './render3d-camera.js';
import { EXPOSE_LATE_MS } from './render3d-shutter.js';
import { hiddenBehind } from './render3d-mesh.js';
import { MOST_CUTS } from './render3d-shaders.js';
import { sayNoWebGL, createLostNote } from './render3d-messages.js';
import { createLabels } from './render3d-labels.js';
import { restingCamera, createCameraMotion } from './render3d-motion.js';
import { createPasses } from './render3d-passes.js';
import { noShot, newExposure, createExposure } from './render3d-exposure.js';
import { createSetters } from './render3d-setters.js';
import { installHand } from './render3d-hand.js';

const MAX_DPR = 2;
const MAX_PIXELS = 2.4e6;          // drawing-buffer budget (reached only by canvases beyond ~775 x 775 css px at dpr 2)

/** R.stats of a renderer that has drawn nothing yet. */
const noStats = () => ({ triangles: 0, vertices: 0, sortMs: 0, cpuMs: 0, frames: 0, printUploads: 0, moments: 0, solid: false });

function stubRenderer(labelLayer) {
  sayNoWebGL(labelLayer);
  const view = viewFromAzEl();
  const nop = () => {};
  return {
    ok: false, gl: null, stats: noStats(), ready: () => true,
    setSurface: nop, updatePositions: nop, setCuts: nop, setLines: nop, setMarkers: nop, setFrame: nop, setStyle: nop, render: nop,
    onDraw: nop, onExpose: nop, onRoom: nop, clear: () => [0, 0], project: () => [0, 0, false], hidden: (points) => new Array(points.length).fill(false), getView: () => ({ q: view.q.slice(), zoom: view.zoom, put: [0, 0] }),
    setView: nop, putBy: () => [0, 0], rollBy: nop, middle: () => [0, 0], resize: nop, reducedMotion: false, setShutter: nop, setTurn: nop, exposed: false, setSigns: nop,
    blurInfo: () => ({ ok: false, on: false, blurActive: false, moments: 0, travel: 0, gap: 0, capped: false, most: 0, why: 'none', warm: false, draws: 0, smears: 0 }),
  };
}

function contextOf(canvas, how) {
  try {
    return openContext(canvas, canvas.id === 'zipc' ? 'zip' : 'unfold', { alpha: true, premultipliedAlpha: true, antialias: true, depth: true, stencil: true, preserveDrawingBuffer: false }, how);
  } catch { return null; }
}

/**
 * Create the renderer on `canvas`. `labelLayer` is an element lying over the canvas (positioned; it need not have
 * the same box); marker labels are placed in it, and it is made click-through.
 * `fast: true` never runs the passes that order three overlapping sheets exactly (3 passes over the surface instead of 5).
 * `cuts: true`: round holes can be cut into its sheet (R.setCuts); the two programs of its sheet are then its own.
 * `shutter`: is a frame in which only the camera moved exposed over its step (see "The shutter" at the top of the
 * file)? true (the default), false, a number (frames: 0 is off) or a function giving one of them; R.setShutter.
 * `isUsed()`: is it on the page now? Out of sight its context may be let go of (rooms.js), and is asked for again by the next who wants to know whether it is ready().
 */
export function createRenderer(canvas, { labelLayer = null, fast = false, shutter = true, cuts = false, isUsed = () => true } = {}) {
  const gl = contextOf(canvas, { isUsed, lost: onContextLost, back: onContextRestored });
  if (!gl) return stubRenderer(labelLayer);

  // ---- state that survives a lost context (everything is re-uploaded from here) ----
  const style = {
    front: SURFACE_FRONT, back: SURFACE_BACK, opacity: SURFACE_OPACITY, background: hexToRgb(GROUND),
    print: null, printFront: PRINT_FRONT.map(hexToRgb), printBack: PRINT_BACK.map(hexToRgb),       // the print (shapePrint) and its four colours
    fade: null, palF: new Float32Array(48), palB: new Float32Array(48),                            // the rim that fades; the palette
  };
  const surf = { n: 0, m: 0, pos: new Float32Array(0), nrm: new Float32Array(0), tri: new Uint32Array(0), sorted: new Uint32Array(0),
    tint: null, uv: null, fade: null, round: null, scratch: null, probe: null, posDirty: false, sortDirty: false, topoDirty: false,
    solid: false, order: '' };       // solid: drawn as the nearest sheet alone; order: which order of the triangles the GPU holds ('own', 'sorted')
  const lineState = { data: new Float32Array(0), pts: new Float32Array(0), cum: new Float32Array(1), count: 0, dirty: false };
  const markState = { data: new Float32Array(0), count: 0, dirty: false, list: [] };
  const cam = restingCamera(), M = makeCamera();
  const drawn = new Set(), ahead = new Set();     // told after every frame drawn (onDraw), and before one that is exposed (onExpose)
  const stats = noStats();
  const gpu = createGpuFrameMonitor(gl, {
    source: canvas.id === 'zipc' ? 'gl3-zip' : 'gl3-unf', everyNthMoving: 2, strictDrawCounts: true,
    getMeta: () => ({ shutTaps: stats.moments }),
  });
  const shot = noShot(), expo = newExposure(shutter);     // the frame on the canvas; the shutter
  // the hand on the canvas (render3d-hand.js)
  const input = { dragging: false, pinching: false, pointers: new Map(), hist: [], tap: null, pinch: null, gesture: null };

  // What the parts of this renderer share, each a file beside this one: the records above, and what more than one of
  // them reads or changes. Made once.
  const pane = {
    canvas, gl, labelLayer, style, surf, lineState, markState, cam, M, stats, shot, expo, input,
    G: null,                               // the GL objects (ready); null while the card makes the programs, or the context is lost
    ok: true,                              // false: the card could not make the programs
    cuts: cuts ? new Float32Array(4 * MOST_CUTS) : null,     // the holes in the sheet, [x, y, z, size] each (setCuts); null: this pane never cuts
    aniso: null,                           // how the card filters a picture that is seen aslant (render3d-passes.js, begin)
    lost: false, inDraw: false, needsDraw: false, rafId: 0,
    cssW: 0, cssH: 0, openW: 0, shiftX: 0, dpr: 1,     // the canvas: its size, what of its width the page leaves open, its density
    camVersion: 1,                         // counts every change of the camera
    content: 0,                            // counts every change of what is drawn other than the camera (the setters)
    swaps: 0,                              // counts those of them that put another thing there (a surface, a print): the rest are steps of the same one
    still: false,                          // reduced motion: while it applies
    lastAdvance: 0,                        // when the camera's animations were last advanced
    dashUnit: 0,                           // reference frame radius for default dashes (first / immediate setFrame)
    roomChanged: () => {},                 // told when the clear part of the canvas has another size (onRoom)
    letters: [], marks: [],                // its own labels and the marks that a caller lays over it, as the shutter draws them (signs-gl.js): { p, dx, dy, look, left }, so many css px from the point p
    signs: () => [...pane.letters, ...pane.marks],
  };

  const { placeLabels, positionLabels, labelsGlide, settleLabels, hideLabels, placeLayer, measureAgain } = createLabels(pane, { schedule, project, inPicture: () => inPicture() });
  const {
    touchCamera, rotateBy, zoomTarget, advance, isAnimating, stopMotion, followMotionPreference,
    matricesOf, updateMatrices, frameMatrices, setFrame, getView, setView, putBy, rollBy, middle, resetView, zoomIs, comeNearer, looksAt, gripAt, comesBy, hold, clear,
  } = createCameraMotion(pane, { schedule, invalidate, settleLabels });
  const { begin, ready, toCard, drawScene, drawHull } = createPasses(pane, { fast });
  const { planFrame, drawPlanned, keepShot, setShutter, blurInfo } = createExposure(pane, { matricesOf, frameMatrices, isAnimating, drawScene, drawHull, signsAt, schedule, drawNow });
  const { setSurface, updatePositions, setCuts, setLines, setMarkers, setStyle } = createSetters(pane, { invalidate });
  const lostNote = createLostNote(canvas, labelLayer);

  // ---- frame loop ----
  function schedule() { if (!pane.rafId && !pane.lost) pane.rafId = requestAnimationFrame(tick); }
  function invalidate() { pane.needsDraw = true; schedule(); }
  let lastUserRender = -1e9, lastTick = -1e9;
  let ticking = false;                     // the tick under way was asked for by the tick before it: it is one frame of the screen after it
  let turn = null;                         // setTurn: which frames of the browser's are drawn in
  function tick(t) {
    pane.rafId = 0;
    if (turn && !turn(t)) { schedule(); return; }
    const now = performance.now();
    const raw = now - lastTick;
    const interval = Math.min(100, raw);               // one display frame, as this machine is delivering them
    lastTick = now;
    // Frames first: did the screen's frames that follow an exposed one keep their time? (What the GPU could not
    // finish in a frame shows in the frames after it; only a tick that follows a tick measures one.)
    if (ticking && raw < 250 && now - expo.lastAt < 3.5 * (1000 / 60)) expo.guard.heed(expo.lastN, raw > EXPOSE_LATE_MS, raw / (1000 / 60));
    advance(now);
    // While the caller renders every frame anyway (an animation is playing), leave the drawing to it: its
    // render() also advances the camera, so nothing is drawn twice in one frame. Take over one frame after it stops.
    // An exposed frame is followed by a still of the view it ended at, once that view has stood for longer than the
    // frames of the motion came apart: not sooner, or a hand whose samples come slower than the screen's frames, and
    // a caller whose frames are drawn just after this one's turn, would be shown sharp frames between exposed ones.
    const settle = shot.exposed && shot.version === pane.camVersion && shot.content === pane.content;
    if (pane.needsDraw && (settle ? now - shot.at > 1.6 * Math.max(interval, shot.gapMs) : now - lastUserRender > Math.max(24, 1.6 * interval))) drawNow();
    else if (labelsGlide()) positionLabels(now);         // a label on its way to another spot (nothing else moves)
    if (pane.needsDraw || isAnimating() || labelsGlide()) schedule();
    ticking = !!pane.rafId;
  }

  // ---- drawing ----
  const tell = (list) => { for (const cb of list) { try { cb(); } catch (e) { console.error(e); } } };
  function drawNow() {
    if (pane.lost || pane.inDraw || !ready() || !pane.G) return;     // (still being made: needsDraw stays, and the next tick asks again)
    pane.needsDraw = false;
    if (!pane.cssW || !pane.cssH || !canvas.width || !canvas.height) return;
    pane.inDraw = true;
    const t0 = performance.now();
    try {
      frameMatrices();
      const plan = planFrame(t0, expo.plan);             // a still, or a step of the camera to expose (the shutter)
      const sortMs = toCard();
      const W = canvas.width, H = canvas.height;
      gpu.beginFrame(W, H, performance.now(), plan.n > 0);
      if (plan.n) tell(ahead);
      drawPlanned(plan, W, H);
      keepShot(t0, plan, W, H);
      placeLabels();
      stats.triangles = surf.m; stats.vertices = surf.n; stats.solid = !!(surf.m && surf.solid); stats.moments = plan.n;
      stats.sortMs = sortMs; stats.cpuMs = performance.now() - t0; stats.frames++;
    } finally {
      pane.inDraw = false;
      gpu.endFrame();
    }
    // (after the frame, for what the page sets down beside it: its own marks, which follow the picture into a smear and out of it)
    tell(drawn);
  }

  /**
   * Which of these points the surface hides from the eye (hiddenBehind, render3d-mesh.js): null for a surface of more than
   * 60 000 triangles. A point is hidden only if the surface hides it and what lies 9 css pixels to each side
   * of it (a mark is about as wide: one that stands at a horizon of the surface is seen).
   */
  function hidden(points) {
    if (!points.length || !surf.m) return new Array(points.length).fill(false);
    if (surf.m > 60000) return null;
    updateMatrices();
    if (!surf.hid || surf.hid.length !== 3 * surf.n) surf.hid = new Float32Array(3 * surf.n);
    return hiddenBehind(surf.pos, surf.n, surf.tri, surf.m, M.pv, points, 0.02 * cam.radius, surf.hid, pane.cssW > 0 && pane.cssH > 0 ? [18 / pane.cssW, 18 / pane.cssH] : null);
  }

  function projectWith(v, p) {
    const x = p[0], y = p[1], z = p[2];
    const cx = v[0] * x + v[4] * y + v[8] * z + v[12], cy = v[1] * x + v[5] * y + v[9] * z + v[13], cw = v[3] * x + v[7] * y + v[11] * z + v[15];
    if (!(cw > 1e-9)) return [0, 0, false];
    const nx = cx / cw, ny = cy / cw;
    return [(nx * 0.5 + 0.5) * pane.cssW, (0.5 - ny * 0.5) * pane.cssH, nx >= -1 && nx <= 1 && ny >= -1 && ny <= 1];
  }
  function project(p) {
    updateMatrices();
    return projectWith(M.pv, p);
  }
  /** Was the frame on the canvas exposed, and are the signs drawn in it? */
  const inPicture = () => shot.exposed && !!pane.G?.signs.able;
  /** Where the signs stand in the picture that the projection pv has, css px, [x, y] of each in turn; no number for one behind the eye. */
  function signsAt(pv) {
    return pane.signs().flatMap(({ p, dx, dy }) => { const q = projectWith(pv, p); return q[2] || q[0] || q[1] ? [q[0] + dx, q[1] + dy] : [NaN, NaN]; });
  }

  // ---- size, and a context lost ----
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    let ratio = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, MAX_DPR);
    // a very large canvas gets fewer device pixels per css px (never fewer than one): the fill rate of an
    // integrated GPU, with 4x multisampling, is the limit there
    if (w * h * ratio * ratio > MAX_PIXELS) ratio = Math.max(1, Math.sqrt(MAX_PIXELS / (w * h)));
    const W = Math.max(1, Math.round(w * ratio)), H = Math.max(1, Math.round(h * ratio));
    const sized = canvas.width !== W || canvas.height !== H;
    if (sized) { canvas.width = W; canvas.height = H; }
    placeLayer();
    lostNote.place();
    const b = openCanvasBounds(canvas, w, h);
    if (sized || w !== pane.cssW || h !== pane.cssH || ratio !== pane.dpr || Math.abs(b.openW - pane.openW) > 0.25) {
      pane.cssW = w; pane.cssH = h; pane.dpr = ratio; pane.openW = b.openW; pane.shiftX = b.shiftX;
      if (expo.ok === false) expo.ok = null;           // (the shutter's buffers may fit a canvas of another size)
      measureAgain();
      touchCamera();
      pane.roomChanged();
      // setting the size clears the canvas: draw again in this very task, so no empty frame is ever shown
      if (stats.frames > 0) drawNow(); else invalidate();
    }
  }

  function onWheelSeen(e) { if (e.target === canvas) expo.wheelAt = performance.now(); }
  let wasSeen = true;                      // was it in sight as its context went? Out of sight the page may have let go of it (rooms.js)
  function onContextLost(isSeen) {
    wasSeen = isSeen; pane.lost = true; pane.G = null; gpu.onContextLost();
    if (pane.rafId) { cancelAnimationFrame(pane.rafId); pane.rafId = 0; }
    hideLabels();
    if (isSeen) lostNote.show();
  }
  function onContextRestored() {
    pane.lost = false; pane.ok = true; gpu.reinit(gl);
    begin();
    stats.frames = 0; shot.valid = shot.exposed = false;
    // (let go of while it was out of sight: the card makes the programs in its own time, as at the start, and the picture that was asked for meanwhile comes when they are there)
    if (!wasSeen) { if (pane.needsDraw) schedule(); return; }
    ready(true);
    if (pane.lost) return;
    lostNote.hide();
    resize();
    drawNow();
  }

  installHand(pane, { touchCamera, stopMotion, rotateBy, rollBy, zoomTarget, zoomIs, comeNearer, looksAt, gripAt, comesBy, hold, resetView, schedule, invalidate });
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', resize);
    // (a wheel over the canvas that a listener of the page's takes before it gets here turns the view by setView: a motion)
    window.addEventListener('wheel', onWheelSeen, { capture: true, passive: true });
  }
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => resize()).observe(canvas);
  followMotionPreference();

  resize();                                // (before the programs are begun: a canvas's size too is set by asking the card)
  begin();

  return {
    get ok() { return pane.ok; },
    get aniso() { return pane.aniso; },
    gl, stats,
    ready, setSurface, updatePositions, setCuts, setLines, setMarkers, setFrame, setStyle,
    render() {
      ready(true);
      if (pane.lost) return;
      const now = performance.now();
      lastUserRender = now;
      advance(now);
      drawNow();
      if (isAnimating()) schedule();
    },
    onDraw(cb) { drawn.add(cb); },
    onExpose(cb) { ahead.add(cb); },
    onRoom(cb) { pane.roomChanged = cb; },
    clear,
    project, hidden, getView, setView, putBy, rollBy, middle, resize,
    // ---- the shutter (see the top of the file) ----
    // Never infer the last submission from blurInfo(), which can describe a pending view.
    getGpuMetrics() {
      if (!stats.frames || pane.lost) return null;
      return gpu.snapshot();
    },
    setShutter,
    setTurn(fn) { turn = typeof fn === 'function' ? fn : null; },
    blurInfo,
    get exposed() { return inPicture(); },
    setSigns(list) { pane.marks = list; },
    get reducedMotion() { return pane.still; },
  };
}
