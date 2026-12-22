// render3d.js — the 3D pane of The Folding (SPEC §5.8): a translucent thin-plastic surface whose far side and
// interior stay readable, with bold edge lines that shine through it. WebGL2, no libraries.
//
//   const R = createRenderer(canvas, { labelLayer });
//   R.setSurface({ positions: Float32Array(3n), indices: Uint32Array(3m), tint?: Uint8Array(n), uv?: Float32Array(2n), fade?: Float32Array(n),
//                  round?: { of: Uint8Array(n), c: [[x, y, z], ...] } })      round: which points stand on a ball, and the balls' middles (roundNormals)
//   R.updatePositions(Float32Array(3n))        same topology, new positions (every animation frame)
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
//   R.getView() -> { q: [x,y,z,w], zoom }      R.setView(v)
//   R.resize()
//
// Conventions. World: the plane is z = 0, x right, y up, +z toward the viewer. The triangles of the surface are
// counter-clockwise seen from +z in the flat tile; that side is the FRONT (style.front), the other the BACK.
// The view is an orientation quaternion q (world -> camera space; camera space has x right, y up, z toward the eye)
// and a zoom factor (1 = the frame sphere just fits; 0.5 … 3.2). Nothing but setView() and the person's own hand and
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
//   Keys on the focused canvas: arrows turn, + / - zoom, Home or 0 (or a double tap) glides back to the default view in
//     0.35 s. Two fingers: pinch zooms, twist rolls about the line of sight.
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
//   R.ok (false when WebGL2 is unavailable: every method is then a harmless no-op), R.gl
//   createRenderer(canvas, { labelLayer, fast: true })   never run the passes for three sheets (3 passes over the
//     surface instead of 5 while three sheets are in view): a knob for a GPU that cannot keep up
//   Labels are <span class="r3d-label"> children of labelLayer (restyle them with CSS; the defaults have zero specificity).
//
// Handled by the renderer itself (SPEC 8, contract C4):
//   Reduced motion. While the page asks for it (prefers-reduced-motion: reduce, followed live), nothing moves by
//     itself: no momentum after a drag or a key, the reset (button, double-tap, 0 / Home) and the eased camera frame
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
//     the frame eased or set), by a hand or by a motion that runs on, is the picture of a shutter that stood open
//     from that frame's view to this one: the scene drawn at N moments on the way between the two views (the view
//     slerped, the log of the zoom and the frame's centre taken in a line, the radius in proportion), moment i at
//     (i + 0.5) / N of the way, each drawn by the passes of a still into a layer of its own (8 bits, one sample
//     a pixel: each moment is shifted by another fraction of a pixel, exposureJitter, so the moments together smooth
//     an edge as the canvas's samples smooth a still's), and the layers added up in LINEAR light (not in the stored
//     sRGB values: there a dark line smeared over a light ground comes out too dark), as the eye is shown them over
//     the ground behind the canvas. Nothing is drawn ahead of this frame's view, nothing before the last one's: the
//     first frame after a rest is exposed over its own step and no further, and once the view has stood for longer
//     than its frames came apart the still of it is drawn (tick: the second frame of the screen after the last step
//     where the caller's frames and the renderer's own turn alternate, as measured on a stepped clock).
//     Sheets that let the others show through (opacity under 1) are drawn, in every moment, in the order sorted for
//     the frame's own view.
//   How many moments. So many that two neighbours are no more than EXPOSE_GAP css px apart where the picture goes
//     fastest (a sample of the surface's vertices is followed across the step), EXPOSE_MOST at the most, and no
//     more than the initial pixel budget allows (EXPOSE_BUDGET, capFor: 16 on a canvas of 2.4 million pixels, where a
//     moment cost 0.5 ms on an Apple M4). On a single-pass solid, measured GPU headroom may buy up to 8 more
//     (createMotionBudget). When a cap binds the exposure is not made shorter: the moments stand
//     further apart, and blurInfo() says so (capped, gap). The frames come first: when the frames after exposed
//     ones come late too often, the cap is lowered (createExposureGuard), never below EXPOSE_LEAST, and given back
//     a step at a time when they keep their time. After a still the buffers and the GPU's pipelines are made ready
//     (warmExposure), so the first frame of a motion waits for neither.
//   What is not exposed, and drawn as before. A still. A frame in which what is drawn has changed too (setSurface,
//     updatePositions, setLines, setMarkers, setStyle: the caller's own animation), or the canvas's size. A JUMP of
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
//   R.blurInfo() -> { ok, on, blurActive, moments, travel, gap, capped, most, why, warm, draws, smears }
//                         the frame on the canvas, or, when the view has moved since, the frame about to be drawn:
//                         was it exposed, with how many moments, how far the fastest point went (css px), how far
//                         apart its neighbouring moments are there (css px), did the cap bind; `why` a frame was
//                         not exposed ('still', 'first', 'size', 'content', 'cut', 'off', 'none', 'short');
//                         most: the cap as it stands
//   R.onDraw(cb)          cb() after every frame drawn, the renderer's own too (the still that follows a motion):
//                         for marks a caller lays over the canvas
//   R.projectStart(p)     as R.project, through the view the exposure of the frame on the canvas began at; null
//                         when that frame was not exposed (for marks a caller lays over the canvas)
//   Labels (labelLayer) are elements of the page and cannot be added up. NOT DONE: in an exposed frame a label is
//     still set down sharp, at the frame's own view. A caller's own marks can be drawn over the way their points
//     went (R.projectStart, R.onDraw and smearOf: the Unfold view's marks are, as the Surface's are in gl3.js).
//   More than EXPOSE_LAYERS moments in a frame need a colour buffer of half floats for the sum of the groups before
//     the last (EXT_color_buffer_float or EXT_color_buffer_half_float); without one a frame has EXPOSE_LAYERS at
//     the most. Where the layers themselves cannot be made, every frame is sharp, as before, and blurInfo().ok is
//     false.

import { SURFACE_FRONT, SURFACE_BACK, SURFACE_GHOST, SURFACE_OPACITY, MOTIF_FILL_3D, GROUND, MUTED, PRINT_FRONT, PRINT_BACK, hexToRgb } from '../folding/palette.js';
import { createGpuFrameMonitor } from '../../gpu-monitor.js';
import { openCanvasBounds } from '../../open-space.js';
import { compileProgramWithUniforms } from '../../gl-utils.js';
import { DEG, FOV_Y, DEFAULT_AZ, DEFAULT_EL, ZOOM_MIN, ZOOM_MAX, qMul, qAxisAngle, qNormalize, qSlerp, viewFromAzEl, cameraMatrices, makeCamera, softLimit } from './render3d-camera.js';
import { EXPOSE_MOST, EXPOSE_LAYERS, EXPOSE_SAMPLES, EXPOSE_LATE_MS, EXPOSE_WARM_MS, CONTINUE_MS, WHEEL_MS, capFor, createMotionBudget, momentsFor, cameraBetween, screenTravel, exposureJitter, shiftCamera, createExposureGuard } from './render3d-shutter.js';
import { SURF_VS, DEPTH_VS, DEPTH_FS, FULL_VS, EXPOSE_ADD_FS, EXPOSE_OUT_FS, SURF_FS, LINE_VS, LINE_FS, MARK_VS, MARK_FS } from './render3d-shaders.js';
import { LINE_STRIDE, packLines, projectSegments, INK_RGB } from './render3d-lines.js';
import { accumulateNormals, roundNormals, makeSortScratch, sortTriangles, makeProbeScratch, probeSheets, hiddenBehind } from './render3d-mesh.js';
import { LABEL_MARGIN, LABEL_GLIDE, labelBox, makeLabelScratch, chooseLabelSpots, LABEL_STYLE_ID, LABEL_STYLE } from './render3d-labels.js';

const ZOOM_OVER = Math.log(1.05);  // how far past a zoom limit the picture can be pushed before it springs back
const ZOOM_W0 = 24, ZOOM_ZETA = 0.75;   // zoom spring: natural frequency (rad/s), damping ratio (slight overshoot)
const SPIN_TAU = 0.13;             // s; rotation momentum is gone (5 %) after 3 tau ~ 0.4 s
const FRAME_TAU = 0.16;            // s; easing of setFrame
const RESET_DUR = 0.35;            // s; resetView glide
const MAX_DPR = 2;
const MAX_PIXELS = 2.4e6;          // drawing-buffer budget (reached only by canvases beyond ~775 x 775 css px at dpr 2)
const MARKER_STRIDE = 10;          // floats per marker instance
const MARKER_XRAY = 0.45;
const MAX_ANISO = 16;              // a shape print's texture: anisotropic filtering up to this (where the GPU has it)
const ARIA_LABEL = 'Fold in 3D. Drag or arrow keys to turn; scroll, pinch, + or − to zoom; double-tap, 0 or Home to reset.';
const LOST_TEXT = 'The 3D view paused: the browser reset its graphics.';

/**
 * setStyle's check of a shape print: the print as the renderer keeps it — { I, O, tex: { size, data } }, the small arrays
 * copied, the texture's data array NOT (see the top of the file), O[2] = the range — or a string that says what is wrong
 * with it.
 */
function shapePrint(P) {
  const fine = (a, k) => !!a && a.length >= k && Array.prototype.every.call(a, Number.isFinite);
  if (!fine(P.A, 4) || !fine(P.I, 4) || !fine(P.O, 3)) return 'A (4 numbers), I (4) and O (3) must be finite';
  const T = P.tex;
  if (!T || typeof T !== 'object') return 'no tex';
  const size = T.size, data = T.data;
  if (!Number.isInteger(size) || size < 1) return 'tex.size must be a whole number of texels, at least 1';
  if (!(data instanceof Uint8Array || data instanceof Uint8ClampedArray)) return 'tex.data must be a Uint8Array';
  if (data.length < size * size) return `tex.data holds ${data.length} texels; a tex.size of ${size} needs ${size * size}`;
  const range = Number.isFinite(T.range) && T.range > 0 ? +T.range : +P.O[2];
  if (!(range > 0)) return 'the range (tex.range, or O[2]) must be a positive length';
  return { I: Float32Array.from(P.I), O: Float32Array.of(P.O[0], P.O[1], range), tex: { size, data } };
}
const warned = new Set();
function warnOnce(msg) { if (!warned.has(msg)) { warned.add(msg); console.warn(msg); } }

function toRgb(c, fallback) {
  if (typeof c === 'string') { try { const v = hexToRgb(c); if (v.every(Number.isFinite)) return v; } catch { /* fall through */ } return fallback; }
  if (c && c.length >= 3 && Number.isFinite(c[0] + c[1] + c[2])) return [+c[0], +c[1], +c[2]];
  return fallback;
}

function makeProgram(gl, vsSrc, fsSrc) {
  try {
    return compileProgramWithUniforms(gl, vsSrc, fsSrc, 'render3d');
  } catch (err) {
    if (gl.isContextLost && gl.isContextLost()) return { prog: null, u: {} };
    throw err;
  }
}

// ---------------------------------------------------------------------------------------------------------------

/** R.stats of a renderer that has drawn nothing yet. */
const noStats = () => ({ triangles: 0, vertices: 0, sortMs: 0, cpuMs: 0, frames: 0, printUploads: 0, moments: 0, solid: false });

function stubRenderer(labelLayer) {
  if (labelLayer && typeof document !== 'undefined') {
    const el = document.createElement('div');
    el.className = 'r3d-message';
    el.style.cssText = 'position:absolute;left:0;right:0;top:40%;text-align:center;font:14px system-ui,sans-serif;padding:0 16px';
    el.textContent = 'This view needs WebGL 2, which this browser does not provide.';
    labelLayer.appendChild(el);
  }
  const view = viewFromAzEl();
  const nop = () => {};
  return {
    ok: false, gl: null, stats: noStats(),
    setSurface: nop, updatePositions: nop, setLines: nop, setMarkers: nop, setFrame: nop, setStyle: nop, render: nop,
    onDraw: nop, project: () => [0, 0, false], hidden: (points) => new Array(points.length).fill(false), getView: () => ({ q: view.q.slice(), zoom: view.zoom }),
    setView: nop, resize: nop, reducedMotion: false, setShutter: nop, setTurn: nop, projectStart: () => null,
    blurInfo: () => ({ ok: false, on: false, blurActive: false, moments: 0, travel: 0, gap: 0, capped: false, most: 0, why: 'none', warm: false, draws: 0, smears: 0 }),
  };
}

/**
 * Create the renderer on `canvas`. `labelLayer` is an element lying over the canvas (positioned; it need not have
 * the same box); marker labels are placed in it, and it is made click-through.
 * `fast: true` never runs the passes that order three overlapping sheets exactly (3 passes over the surface instead of 5).
 * `shutter`: is a frame in which only the camera moved exposed over its step (see "The shutter" at the top of the
 * file)? true (the default), false, a number (frames: 0 is off) or a function giving one of them; R.setShutter.
 */
export function createRenderer(canvas, { labelLayer = null, fast = false, shutter = true } = {}) {
  let gl = null;
  try {
    gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true, depth: true, stencil: true, preserveDrawingBuffer: false });
  } catch { gl = null; }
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
  const def = viewFromAzEl();
  const cam = {
    q: def.q.slice(),
    zl: 0, zlVel: 0, zlRaw: 0,             // log zoom: shown, its velocity, the (unclamped) target
    wheelAt: -1e9,                         // time of the last wheel / gesture input (the elastic limit releases after it)
    omega: [0, 0, 0], spinning: false,     // rotation momentum (rad/s, camera space)
    center: [0, 0, 0], radius: 1, tCenter: [0, 0, 0], tRadius: 1, framed: false, easing: false,
    glide: null,                           // resetView animation {q0, q1, z0, z1, t}
  };
  let dashUnit = 0;                        // reference frame radius for default dashes (first / immediate setFrame)
  const M = makeCamera();
  let cssW = 0, cssH = 0, openW = 0, shiftX = 0, dpr = 1, layerDX = 0, layerDY = 0;
  let camVersion = 1, matVersion = 0;
  const drawn = new Set();                 // told after every frame drawn (onDraw)
  const stats = noStats();
  let lost = false, inDraw = false;
  const gpu = createGpuFrameMonitor(gl, {
    source: canvas.id === 'zipc' ? 'gl3-zip' : 'gl3-unf', everyNthMoving: 2, strictDrawCounts: true,
    getMeta: () => ({ shutTaps: stats.moments }),
  });
  let rafId = 0, lastUserRender = -1e9, lastTick = -1e9, needsDraw = false, lastAdvance = 0;
  let threeHold = 0;                       // > 0 while the passes for three overlapping sheets are switched on
  const labelEls = [];
  const lz = Math.log;
  const ZL_MIN = lz(ZOOM_MIN), ZL_MAX = lz(ZOOM_MAX);
  // reduced motion: `still` while it applies (see the top of the file)
  let motionQuery = null;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    try { motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)'); } catch { motionQuery = null; }
  }
  let still = !!(motionQuery && motionQuery.matches);

  // ---- the shutter's state (see "The shutter" at the top of the file) ----
  // content: counts every change of what is drawn other than the camera (the setters).
  // shot: the frame on the canvas as it was drawn: its camera, the canvas's size, the content, when; was it a step
  // of the camera (moved), how long after the step before it (gapMs), was it exposed; its proj * view (pv).
  let content = 0;
  const shot = { valid: false, q: [0, 0, 0, 1], zl: 0, center: [0, 0, 0], radius: 1, w: 0, h: 0, cw: 0, ch: 0, content: -1, version: -1,
    at: -1e9, moved: false, gapMs: 0, exposed: false, pv: new Float32Array(16) };
  const expo = {
    on: shutter,                           // true | false | a number of frames | a function giving one of them
    ok: null,                              // can moments be drawn and added up on this context? (null: not tried yet)
    float: false,                          // can it draw into half floats? (without: no more moments than the layers hold)
    guard: createExposureGuard(), budget: createMotionBudget(),
    cut: false, move: false, own: false,   // what was said of the camera's change since the frame on the canvas
    moveAt: -1e9, wheelAt: -1e9,           // when a step of the camera was last drawn; when a wheel last turned over the canvas
    plan: { n: 0, travel: 0, gap: 0, capped: false, moved: false, why: 'first' }, peek: { n: 0, travel: 0, gap: 0, capped: false, moved: false, why: 'first' },
    info: { blurActive: false, moments: 0, travel: 0, gap: 0, capped: false, why: 'first' },
    at: { q: [0, 0, 0, 1], zl: 0, center: [0, 0, 0], radius: 1 }, M: makeCamera(),
    pv0: new Float32Array(16),             // the view the exposure of the frame on the canvas began at
    frame: new Float32Array(18),           // six points of the frame's sphere, for a scene with no surface
    jitter: new Float32Array(2 * EXPOSE_MOST),
    back: new Float32Array([1, 1, 1]),     // the ground the canvas is seen on, as 8 bits hold it
    arr: null, depth: null, layers: null,     // the moments' layers, their depth and stencil, one framebuffer per layer
    sum: null, sumFbo: null,               // the sum of the groups of moments before the last (half floats)
    w: 0, h: 0, warm: false, warmNext: false, warmTimer: 0,
    lastAt: -1e9, lastN: 0,                // when the last exposed frame was drawn, and with how many moments
    draws: 0, smears: 0,
  };
  const depthAndStencil = [gl.DEPTH_STENCIL_ATTACHMENT];
  const shutterOn = () => {
    let v = expo.on;
    if (typeof v === 'function') { try { v = v(); } catch { v = true; } }
    return !(v === false || (typeof v === 'number' && v <= 0));
  };

  // ---- GL objects ----
  let G = null;
  function initGL() {
    const surfP = makeProgram(gl, SURF_VS, SURF_FS), depthP = makeProgram(gl, DEPTH_VS, DEPTH_FS);
    const lineP = makeProgram(gl, LINE_VS, LINE_FS), markP = makeProgram(gl, MARK_VS, MARK_FS);
    const g = { surfP, depthP, lineP, markP };
    // the shutter's two passes, and the one triangle they are drawn with (a context that cannot make them draws sharp)
    g.triVao = gl.createVertexArray();
    try { g.addP = makeProgram(gl, FULL_VS, EXPOSE_ADD_FS); g.outP = makeProgram(gl, FULL_VS, EXPOSE_OUT_FS); } catch (e) { g.addP = g.outP = null; warnOnce('render3d: the shutter cannot be made here, every frame is drawn sharp: ' + (e && e.message)); }
    expo.arr = expo.depth = expo.layers = expo.sum = expo.sumFbo = null; expo.w = expo.h = 0; expo.ok = null; expo.warm = false;   // (a new context has none of the old one's)
    expo.float = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    // surface
    g.surfVao = gl.createVertexArray();
    g.posBuf = gl.createBuffer(); g.nrmBuf = gl.createBuffer(); g.tintBuf = gl.createBuffer(); g.uvBuf = gl.createBuffer(); g.fadeBuf = gl.createBuffer(); g.idxBuf = gl.createBuffer();
    gl.bindVertexArray(g.surfVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, g.posBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, g.nrmBuf); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, g.tintBuf); gl.vertexAttribPointer(2, 1, gl.UNSIGNED_BYTE, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, g.uvBuf); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, g.fadeBuf); gl.vertexAttribPointer(4, 1, gl.UNSIGNED_BYTE, true, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.idxBuf);
    // lines and markers: the four corners of a quad, and the instances' numbers, stride of them each: [location, how many]
    const quads = (corners, stride, parts) => {
      const cornerBuf = gl.createBuffer();
      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(corners), gl.STATIC_DRAW);
      const vao = gl.createVertexArray(), buf = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      let off = 0;
      for (const [loc, size] of parts) {
        gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 4 * stride, 4 * off); gl.vertexAttribDivisor(loc, 1);
        off += size;
      }
      return { vao, buf };
    };
    g.lines = quads([0, -1, 1, -1, 0, 1, 1, 1], LINE_STRIDE, [[1, 3], [2, 3], [3, 3], [4, 3], [5, 4], [6, 4], [7, 4]]);
    g.marks = quads([-1, -1, 1, -1, -1, 1, 1, 1], MARKER_STRIDE, [[1, 3], [2, 4], [3, 3]]);
    gl.bindVertexArray(null);
    g.stencil = !fast && gl.getParameter(gl.STENCIL_BITS) >= 8;
    if (g.stencil) { g.fullP = makeProgram(gl, FULL_VS, DEPTH_FS); g.fullVao = gl.createVertexArray(); }
    // The print's texture (mode 3), on unit 0. While there is none a 1 x 1 stand-in is bound, so the surface shader's
    // sampler always has a complete texture (the modes that never read it draw without a browser's warning).
    // patTex is the texture of the field patData (the array itself) of patSize texels a side: printTexture().
    g.blankTex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, g.blankTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    g.patTex = null; g.patData = null; g.patSize = 0;
    g.maxTex = +gl.getParameter(gl.MAX_TEXTURE_SIZE) || 0;
    const an = gl.getExtension('EXT_texture_filter_anisotropic');
    const anMax = an ? +gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT) : 0;
    g.aniso = an && anMax > 1 ? [an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(MAX_ANISO, anMax)] : null;
    G = g;
    // everything has to be uploaded again (the print's texture too: a new G has none)
    surf.topoDirty = surf.n > 0; surf.posDirty = surf.n > 0; surf.sortDirty = surf.n > 0; surf.order = '';
    lineState.dirty = true; markState.dirty = true;
  }
  /**
   * The GL texture of a shape print's field (tex = { size, data }, see the top of the file), uploaded when the
   * data array or the size is another one than last time; the texture before it is deleted. null: this GPU cannot
   * hold it. Leaves the texture bound to unit 0.
   */
  function printTexture(tex) {
    if (G.patTex && G.patData === tex.data && G.patSize === tex.size) return G.patTex;
    dropPrintTexture();
    if (G.maxTex > 0 && tex.size > G.maxTex) {
      warnOnce(`render3d: a shape print's texture of ${tex.size} x ${tex.size} texels is more than this GPU takes (${G.maxTex}): the sheet is drawn without its print`);
      return null;
    }
    const t = gl.createTexture();
    if (!t) return null;                               // the context has just gone (its event is still on its way)
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
    // one byte a texel, rows of any length, in the order given: row j is the lattice coordinate t = (j + 0.5) / size
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, tex.size, tex.size, 0, gl.RED, gl.UNSIGNED_BYTE, tex.data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (G.aniso) gl.texParameterf(gl.TEXTURE_2D, G.aniso[0], G.aniso[1]);
    gl.generateMipmap(gl.TEXTURE_2D);
    G.patTex = t; G.patData = tex.data; G.patSize = tex.size;
    stats.printUploads++;
    return t;
  }
  function dropPrintTexture() {
    if (G.patTex) gl.deleteTexture(G.patTex);
    G.patTex = null; G.patData = null; G.patSize = 0;
  }

  // ---- camera ----
  function touchCamera() { camVersion++; surf.sortDirty = true; }
  function syncOpenBounds() {
    const b = openCanvasBounds(canvas, cssW, cssH);
    if (Math.abs(b.openW - openW) > 0.25 || Math.abs(b.shiftX - shiftX) > 1e-6) {
      openW = b.openW;
      shiftX = b.shiftX;
      touchCamera();
    }
  }
  /** The matrices of the camera c (cam, or a moment between two of its views) for the canvas as it is, into out. */
  function matricesOf(c, out) {
    const aspect = cssW > 0 && cssH > 0 ? cssW / cssH : 1, openAspect = cssH > 0 ? (openW > 0 ? openW : cssW) / cssH : 1;
    cameraMatrices(c.q, Math.exp(c.zl), c.center, Math.max(c.radius, 1e-9), aspect, out, openAspect, shiftX);
  }
  function updateMatrices() {
    if (matVersion === camVersion) return;
    matVersion = camVersion;
    matricesOf(cam, M);
  }
  /** The matrices for the frame about to be drawn, the part of the canvas that the page leaves open measured again. */
  function frameMatrices() { updateMatrices(); syncOpenBounds(); updateMatrices(); }
  function rotateBy(rx, ry, rz) {            // rotation vector (axis * angle) in camera space
    const ang = Math.hypot(rx, ry, rz);
    if (!(ang > 0)) return;
    qNormalize(qMul(qAxisAngle(rx, ry, rz, ang), cam.q, cam.q));
    touchCamera();
  }
  function zoomTarget() { return softLimit(cam.zlRaw, ZL_MIN, ZL_MAX, ZOOM_OVER); }
  function isAnimating() {
    return !!cam.glide || cam.spinning || cam.easing || Math.abs(cam.zl - zoomTarget()) > 1e-5 || Math.abs(cam.zlVel) > 1e-4 ||
      cam.zlRaw > ZL_MAX || cam.zlRaw < ZL_MIN;
  }
  /** Reduced motion: whatever is moving by itself (reset glide, momentum, zoom spring, eased frame, a gliding label) is put at its end. */
  function settleMotion() {
    const g = cam.glide;
    if (g) { cam.q = g.q1.slice(); cam.zlRaw = g.z1; cam.glide = null; }
    cam.spinning = false; cam.omega[0] = cam.omega[1] = cam.omega[2] = 0;
    cam.zlRaw = Math.min(ZL_MAX, Math.max(ZL_MIN, cam.zlRaw)); cam.zl = cam.zlRaw; cam.zlVel = 0;
    if (cam.easing) { cam.center = cam.tCenter.slice(); cam.radius = cam.tRadius; cam.easing = false; }
    for (const el of labelEls) if (el._gt >= 0) { el._gt = -1; el._ang = el._g1; }
    expo.cut = true;                       // (a jump to the end of what was moving: drawn sharp)
    touchCamera(); invalidate();
  }
  function onMotionPreference() {
    const s = !!(motionQuery && motionQuery.matches);
    if (s === still) return;
    still = s;
    if (still) settleMotion();
  }
  /** Advance every camera animation to time `now` (ms). */
  function advance(now) {
    let dt = (now - lastAdvance) / 1000;
    lastAdvance = now;
    if (!(dt > 0)) return;
    if (dt > 0.05) dt = 0.05;
    let moved = false;
    if (cam.glide) {
      const g = cam.glide;
      g.t = Math.min(1, g.t + dt / RESET_DUR);
      const u = g.t * g.t * (3 - 2 * g.t);
      qSlerp(g.q0, g.q1, u, cam.q);
      cam.zl = cam.zlRaw = g.z0 + (g.z1 - g.z0) * u; cam.zlVel = 0;
      if (g.t >= 1) cam.glide = null;
      moved = true;
    } else {
      if (cam.spinning && !input.dragging) {
        const o = cam.omega, k = Math.exp(-dt / SPIN_TAU);
        let step = SPIN_TAU * (1 - k);              // exact integral of the decaying spin: the same glide at any frame rate
        if (Math.hypot(o[0], o[1], o[2]) * k < 0.02) { step = SPIN_TAU; cam.spinning = false; }   // the (invisible) rest at once
        rotateBy(o[0] * step, o[1] * step, o[2] * step);
        o[0] *= k; o[1] *= k; o[2] *= k;
        moved = true;
      }
      // the elastic zoom limit lets go once the wheel / pinch has stopped
      if ((cam.zlRaw > ZL_MAX || cam.zlRaw < ZL_MIN) && !input.pinching && now - cam.wheelAt > 140) cam.zlRaw = Math.min(ZL_MAX, Math.max(ZL_MIN, cam.zlRaw));
      const target = zoomTarget();
      if (input.pinching) { cam.zl = target; }     // fingers hold the zoom directly
      else if (still) { if (cam.zl !== target || cam.zlVel) { cam.zl = target; cam.zlVel = 0; moved = true; expo.cut = true; } }   // no spring: a jump, drawn sharp
      else if (Math.abs(cam.zl - target) > 1e-5 || Math.abs(cam.zlVel) > 1e-4) {
        const steps = Math.max(1, Math.ceil(dt / 0.004)), h = dt / steps;
        for (let i = 0; i < steps; i++) {
          cam.zlVel += (-ZOOM_W0 * ZOOM_W0 * (cam.zl - target) - 2 * ZOOM_ZETA * ZOOM_W0 * cam.zlVel) * h;
          cam.zl += cam.zlVel * h;
        }
        if (Math.abs(cam.zl - target) <= 1e-5 && Math.abs(cam.zlVel) <= 1e-4) { cam.zl = target; cam.zlVel = 0; }
        moved = true;
      }
    }
    if (cam.easing) {
      const k = 1 - Math.exp(-dt / FRAME_TAU);
      let err = 0;
      for (let i = 0; i < 3; i++) { cam.center[i] += (cam.tCenter[i] - cam.center[i]) * k; err = Math.max(err, Math.abs(cam.tCenter[i] - cam.center[i])); }
      cam.radius += (cam.tRadius - cam.radius) * k;
      err = Math.max(err, Math.abs(cam.tRadius - cam.radius));
      if (err < 2e-4 * cam.tRadius) { cam.center = cam.tCenter.slice(); cam.radius = cam.tRadius; cam.easing = false; }
      moved = true;
    }
    if (moved) { touchCamera(); needsDraw = true; expo.own = true; }   // (the renderer's own motion: a step to expose)
  }

  // ---- frame loop ----
  function schedule() { if (!rafId && !lost) rafId = requestAnimationFrame(tick); }
  function invalidate() { needsDraw = true; schedule(); }
  let ticking = false;                     // the tick under way was asked for by the tick before it: it is one frame of the screen after it
  let turn = null;                         // setTurn: which frames of the browser's are drawn in
  function tick(t) {
    rafId = 0;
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
    const settle = shot.exposed && shot.version === camVersion && shot.content === content;
    if (needsDraw && (settle ? now - shot.at > 1.6 * Math.max(interval, shot.gapMs) : now - lastUserRender > Math.max(24, 1.6 * interval))) drawNow();
    else if (lab.gliding) positionLabels(now);         // a label on its way to another spot (nothing else moves)
    if (needsDraw || isAnimating() || lab.gliding) schedule();
    ticking = !!rafId;
  }

  // ---- drawing ----
  function upload(target, buf, data, length) {
    gl.bindBuffer(target, buf);
    gl.bufferData(target, data, gl.DYNAMIC_DRAW, 0, length);   // re-specify: no stall on buffers still in flight
  }
  function drawNow() {
    if (lost || inDraw || !G) return;
    needsDraw = false;
    if (!cssW || !cssH || !canvas.width || !canvas.height) return;
    inDraw = true;
    const t0 = performance.now();
    try {
      frameMatrices();
      const plan = planFrame(t0, expo.plan);             // a still, or a step of the camera to expose (the shutter)
      let ts = 0;
      const m = surf.m, n = surf.n;
      // A solid sheet (setStyle's opacity 1) hides all that lies behind it. So the sheets behind the nearest need
      // no order and are not drawn: no sort of the triangles at every turn of the camera, no probe for three
      // sheets, no pass B. (The Unfold view's sheets since his note of Fri 11 Dec 2026, 22:06: "make it, solid, no
      // transparency".)
      const solid = style.opacity >= 0.999;
      if (solid !== surf.solid) { surf.solid = solid; surf.sortDirty = true; surf.order = ''; }
      if (m) {
        if (surf.topoDirty) {
          gl.bindVertexArray(G.surfVao);
          gl.bindBuffer(gl.ARRAY_BUFFER, G.tintBuf);
          if (surf.tint) { gl.bufferData(gl.ARRAY_BUFFER, surf.tint, gl.STATIC_DRAW); gl.enableVertexAttribArray(2); }
          else { gl.disableVertexAttribArray(2); gl.vertexAttrib1f(2, 0); }
          gl.bindBuffer(gl.ARRAY_BUFFER, G.uvBuf);
          if (surf.uv) { gl.bufferData(gl.ARRAY_BUFFER, surf.uv, gl.STATIC_DRAW); gl.enableVertexAttribArray(3); }
          else { gl.disableVertexAttribArray(3); gl.vertexAttrib2f(3, 0, 0); }
          gl.bindBuffer(gl.ARRAY_BUFFER, G.fadeBuf);
          if (surf.fade) { gl.bufferData(gl.ARRAY_BUFFER, surf.fade, gl.STATIC_DRAW); gl.enableVertexAttribArray(4); }
          else { gl.disableVertexAttribArray(4); gl.vertexAttrib1f(4, 0); }
          gl.bindVertexArray(null);
          surf.topoDirty = false;
        }
        if (surf.posDirty) {
          accumulateNormals(surf.pos, surf.tri, m, surf.nrm);
          if (surf.round) roundNormals(surf.pos, n, surf.nrm, surf.round);
          upload(gl.ARRAY_BUFFER, G.posBuf, surf.pos, 3 * n);
          upload(gl.ARRAY_BUFFER, G.nrmBuf, surf.nrm, 3 * n);
          surf.posDirty = false; surf.sortDirty = true;
        }
        if (surf.sortDirty && solid) {
          // (the triangles in the order they came in, handed over once for each surface)
          if (surf.order !== 'own') { gl.bindVertexArray(G.surfVao); upload(gl.ELEMENT_ARRAY_BUFFER, G.idxBuf, surf.tri, 3 * m); surf.order = 'own'; }
          surf.sortDirty = false; threeHold = 0;
        } else if (surf.sortDirty) {
          const a = performance.now(), r = M.rot;
          sortTriangles(surf.pos, n, surf.tri, m, r[6], r[7], r[8], surf.scratch, surf.sorted);
          ts = performance.now() - a;
          gl.bindVertexArray(G.surfVao);
          upload(gl.ELEMENT_ARRAY_BUFFER, G.idxBuf, surf.sorted, 3 * m);
          surf.sortDirty = false; surf.order = 'sorted';
          // Does any part of the picture show exactly three sheets? Only then are the extra passes worth their
          // fill. (Kept on for a while after the last sighting, so they do not flicker on and off.)
          if (G.stencil) { if (probeSheets(surf.pos, n, surf.tri, m, M.pv, 3, surf.probe) > 0) threeHold = 40; else if (threeHold > 0) threeHold--; }
        }
      }
      if (lineState.dirty) { if (lineState.count) upload(gl.ARRAY_BUFFER, G.lines.buf, lineState.data, lineState.count * LINE_STRIDE); lineState.dirty = false; }
      if (markState.dirty) { if (markState.count) upload(gl.ARRAY_BUFFER, G.marks.buf, markState.data, markState.count * MARKER_STRIDE); markState.dirty = false; }
      // The print: only on a surface that brought its paper coordinates. A shape print's texture goes to the GPU here,
      // when it is another one than last time; it is let go once the style holds no shape print any more.
      const pr = m && surf.uv ? style.print : null, sdfTex = pr ? printTexture(pr.tex) : null;
      if (G.patTex && !style.print) dropPrintTexture();
      fr.m = m; fr.solid = solid; fr.pr = pr; fr.sdfTex = sdfTex; fr.materialBound = false;

      // The picture: a still, drawn onto the canvas as ever; or, of a step of the camera, what a shutter that stood
      // open from the last frame's view to this one would have taken (see "The shutter" at the top of the file).
      const W = canvas.width, H = canvas.height;
      gpu.beginFrame(W, H, performance.now(), plan.n > 0);
      let moments = plan.n;
      if (moments && !ensureExposure(W, H)) { moments = plan.n = 0; plan.gap = 0; plan.capped = false; plan.why = 'none'; }
      if (moments > EXPOSE_LAYERS && !expo.sum) {        // (no sum on this context after all: as many as the layers hold)
        const mf = momentsFor(plan.travel, EXPOSE_LAYERS);
        moments = plan.n = mf.n; plan.gap = mf.gap; plan.capped = mf.capped;
      }
      if (moments) exposeScene(moments, W, H);
      else {
        if (expo.warmNext) warmExposure(W, H);           // (before the still: nothing of it is left on the canvas)
        drawScene(M, cam.radius, null);
      }
      placeLabels();
      stats.triangles = m; stats.vertices = n; stats.solid = !!(m && solid); stats.moments = moments;
      stats.sortMs = ts; stats.cpuMs = performance.now() - t0; stats.frames++;
      keepShot(t0, plan, moments, W, H);
    } finally {
      inDraw = false;
      expo.budget.record(stats.moments, capFor(canvas.width * canvas.height), gpu.endFrame());
    }
    // (after the frame, for what the page sets down beside it: its own marks, which follow the picture into a smear and out of it)
    for (const cb of drawn) { try { cb(); } catch (e) { console.error(e); } }
  }

  // ---- the shutter (see "The shutter" at the top of the file) ----
  /** The most moments a frame may be drawn with now: the guard's cap, what the canvas's pixels allow, and what this context can add up. */
  function mostMoments() {
    const full = capFor(canvas.width * canvas.height);
    // Extra poses are for the single-pass opaque surface only. A faded
    // rim or hidden lines still need the full set of geometry passes.
    const extra = surf.m && opaqueSheet() && !lineState.xray ? expo.budget.extra : 0;
    return Math.min(expo.guard.most, full + extra, expo.float ? EXPOSE_MOST : EXPOSE_LAYERS);
  }
  /**
   * With how many moments the frame about to be drawn is exposed (P.n; 0: it is drawn sharp, and P.why says why), how
   * far its fastest point goes (P.travel, css px) and how far apart its moments stand there (P.gap); P.moved: the
   * camera is not where the frame on the canvas has it. Changes nothing (blurInfo() asks it too). Wants the matrices
   * of the camera as it stands (updateMatrices).
   */
  function planFrame(now, P) {
    P.n = 0; P.travel = 0; P.gap = 0; P.capped = false; P.moved = false; P.why = 'still';
    if (!shot.valid) { P.why = 'first'; return P; }
    if (shot.version === camVersion) return P;
    P.moved = true;
    if (shot.w !== canvas.width || shot.h !== canvas.height || shot.cw !== cssW || shot.ch !== cssH) { P.why = 'size'; return P; }
    if (shot.content !== content) { P.why = 'content'; return P; }
    if (expo.cut) { P.why = 'cut'; return P; }
    // a motion: said to be one, the renderer's own, under a hand or a wheel on this canvas, or going on from one
    const hand = input.pointers.size > 0 || !!input.gesture;
    if (!(expo.move || expo.own || hand || now - expo.wheelAt < WHEEL_MS || (shot.moved && now - shot.at < CONTINUE_MS))) { P.why = 'cut'; return P; }
    // how far the fastest point goes: of the surface's vertices, or, with none of them in sight, of the frame's
    // sphere (its points nearest the eye and farthest from it, and its rim: where a turn, a roll and a zoom go fastest)
    let travel = 0;
    if (surf.m) travel = screenTravel(shot.pv, M.pv, surf.pos, surf.n, Math.max(1, Math.floor(surf.n / EXPOSE_SAMPLES)), cssW, cssH);
    if (!(travel > 0)) {
      const f = expo.frame, r = M.rot, c = cam.center;
      for (let a = 0; a < 3; a++) for (let s = 0; s < 2; s++) {
        const o = 3 * (2 * a + s), k = s ? -cam.radius : cam.radius;
        f[o] = c[0] + k * r[3 * a]; f[o + 1] = c[1] + k * r[3 * a + 1]; f[o + 2] = c[2] + k * r[3 * a + 2];
      }
      travel = screenTravel(shot.pv, M.pv, f, 6, 1, cssW, cssH);
    }
    P.travel = travel;
    if (!shutterOn()) { P.why = 'off'; return P; }
    if (!G || !G.addP || !G.outP || expo.ok === false) { P.why = 'none'; return P; }
    const mf = momentsFor(travel, mostMoments());
    if (!mf.n) { P.why = 'short'; return P; }
    P.n = mf.n; P.gap = mf.gap; P.capped = mf.capped; P.why = '';
    return P;
  }
  /** The frame just drawn is the frame on the canvas: what the next is exposed from, and what blurInfo() tells of. */
  function keepShot(now, plan, moments, W, H) {
    const exposed = moments > 0, moved = plan.moved;
    if (exposed) { expo.pv0.set(shot.pv); expo.lastAt = now; expo.lastN = moments; expo.smears++; }
    expo.draws++;
    if (moved) { shot.gapMs = now - expo.moveAt < CONTINUE_MS ? Math.max(0, now - expo.moveAt) : 1000 / 60; expo.moveAt = now; }
    shot.valid = true;
    shot.q[0] = cam.q[0]; shot.q[1] = cam.q[1]; shot.q[2] = cam.q[2]; shot.q[3] = cam.q[3];
    shot.zl = cam.zl; shot.radius = cam.radius;
    shot.center[0] = cam.center[0]; shot.center[1] = cam.center[1]; shot.center[2] = cam.center[2];
    shot.w = W; shot.h = H; shot.cw = cssW; shot.ch = cssH; shot.content = content; shot.version = camVersion;
    shot.at = now; shot.moved = moved; shot.exposed = exposed; shot.pv.set(M.pv);
    const I = expo.info;
    I.blurActive = exposed; I.moments = moments; I.travel = plan.travel; I.gap = exposed ? plan.gap : 0; I.capped = exposed && plan.capped; I.why = plan.why;
    expo.cut = expo.move = expo.own = false;
    if (exposed) { needsDraw = true; schedule(); }       // the still of this view follows it, unless the motion goes on (tick)
    else armWarm();
  }
  /**
   * The ground the canvas is seen on, into expo.back, as 8 bits hold it: the canvas's own (style.background), the
   * first background that is not clear among its ancestors, or white.
   */
  function readGround() {
    let c = style.background;
    if (!c && typeof getComputedStyle === 'function') {
      try {
        for (let el = canvas.parentElement; el && !c; el = el.parentElement) {
          const hit = /^rgba?\(([^)]+)\)/.exec(getComputedStyle(el).backgroundColor || '');
          if (!hit) continue;
          const p = hit[1].split(/[\s,/]+/).filter(Boolean).map(Number);
          if (p.length >= 3 && Number.isFinite(p[0] + p[1] + p[2]) && !(p.length > 3 && p[3] < 0.999)) c = [p[0] / 255, p[1] / 255, p[2] / 255];
        }
      } catch { c = null; }
    }
    if (!c) c = [1, 1, 1];
    for (let i = 0; i < 3; i++) expo.back[i] = Math.round(255 * Math.min(1, Math.max(0, +c[i] || 0))) / 255;
  }
  function dropExposure() {
    if (expo.layers) for (const fbo of expo.layers) gl.deleteFramebuffer(fbo);
    if (expo.sumFbo) gl.deleteFramebuffer(expo.sumFbo);
    if (expo.arr) gl.deleteTexture(expo.arr);
    if (expo.sum) gl.deleteTexture(expo.sum);
    if (expo.depth) gl.deleteRenderbuffer(expo.depth);
    expo.arr = expo.depth = expo.layers = expo.sum = expo.sumFbo = null; expo.w = expo.h = 0; expo.warm = false;
  }
  /**
   * The shutter's buffers for a canvas of W by H: EXPOSE_LAYERS layers for the moments (8 bits, as the canvas), their
   * depth and stencil, and, where the context can draw into half floats, the sum of the groups before the last.
   * false: they cannot be made here (every frame is then drawn sharp).
   */
  function ensureExposure(W, H) {
    if (expo.ok === false || !G.addP || !G.outP) return false;
    if (expo.arr && expo.w === W && expo.h === H) return true;
    dropExposure();
    const made = () => gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE || gl.isContextLost();
    const flat = (target) => {
      gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    };
    expo.arr = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, expo.arr);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, W, H, EXPOSE_LAYERS); flat(gl.TEXTURE_2D_ARRAY);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    expo.depth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, expo.depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH24_STENCIL8, W, H);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    // The same array and depth storage serve every moment. Keep their
    // attachments fixed so a turn does not revalidate dozens of FBOs.
    let ok = true;
    expo.layers = [];
    for (let layer = 0; layer < EXPOSE_LAYERS; layer++) {
      const fbo = gl.createFramebuffer();
      if (!fbo) { ok = false; break; }
      expo.layers.push(fbo);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, expo.arr, 0, layer);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, expo.depth);
      if (!made()) { ok = false; break; }
    }
    if (ok && expo.float) {
      expo.sum = gl.createTexture();
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, expo.sum);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, W, H); flat(gl.TEXTURE_2D);
      gl.bindTexture(gl.TEXTURE_2D, null);
      expo.sumFbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, expo.sumFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, expo.sum, 0);
      if (!made()) { gl.deleteFramebuffer(expo.sumFbo); gl.deleteTexture(expo.sum); expo.sum = expo.sumFbo = null; expo.float = false; }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
    if (!ok) {
      dropExposure(); expo.ok = false;
      warnOnce('render3d: the shutter cannot make its buffers here, every frame is drawn sharp');
      return false;
    }
    expo.w = W; expo.h = H; expo.ok = true;
    return true;
  }
  function bindExposure() {
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, expo.arr);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, expo.sum || G.blankTex);
    gl.activeTexture(gl.TEXTURE0);
  }
  function unbindExposure() {
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
  }
  /** One moment: the scene as the camera Mc sees it, over the ground, into a layer. */
  function drawMoment(Mc, radius, layer) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, expo.layers[layer]);
    drawScene(Mc, radius, expo.back);
    gl.invalidateFramebuffer(gl.FRAMEBUFFER, depthAndStencil);   // (nothing of them is kept: no GPU need store them)
  }
  /** The first `count` layers, each times `scale`, added to the sum (`first`: the sum begins with them). */
  function addMoments(count, scale, first, W, H) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, expo.sumFbo);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.colorMask(true, true, true, true);
    if (first) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    const u = G.addP.u;
    gl.useProgram(G.addP.prog);
    gl.uniform1i(u.uSrc, 1); gl.uniform1i(u.uCount, count); gl.uniform1f(u.uScale, scale); gl.uniform3fv(u.uBack, expo.back);
    gl.bindVertexArray(G.triVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  /** The first `count` layers, each times `scale`, and the sum (of `summed` groups) with them, onto the canvas. */
  function outMoments(count, summed, scale, W, H) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.colorMask(true, true, true, true); gl.disable(gl.BLEND);
    const u = G.outP.u;
    gl.useProgram(G.outP.prog);
    gl.uniform1i(u.uSrc, 1); gl.uniform1i(u.uSum, 2); gl.uniform1i(u.uCount, count); gl.uniform1i(u.uSummed, summed);
    gl.uniform1f(u.uScale, scale); gl.uniform3fv(u.uBack, expo.back);
    gl.bindVertexArray(G.triVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function afterExposure() {                // the GL state as a still leaves it
    unbindExposure();
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LESS);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  /**
   * The frame as a shutter open from the last frame's view (shot) to this one (cam) takes it: n moments, moment i at
   * (i + 0.5) / n of the way, each drawn into a layer, the layers added up in linear light and put on the canvas.
   */
  function exposeScene(n, W, H) {
    if (!shot.exposed) readGround();         // (the page's ground, read as a motion begins)
    const jit = exposureJitter(n, expo.jitter), scale = 1 / n, at = expo.at, Mc = expo.M;
    bindExposure();
    let layer = 0, summed = 0;
    for (let i = 0; i < n; i++) {
      cameraBetween(shot, cam, (i + 0.5) / n, at);
      matricesOf(at, Mc);
      shiftCamera(Mc, 2 * jit[2 * i] / W, 2 * jit[2 * i + 1] / H);
      drawMoment(Mc, at.radius, layer);
      if (++layer === EXPOSE_LAYERS && i < n - 1) { addMoments(layer, scale, summed === 0, W, H); summed++; layer = 0; }
    }
    outMoments(layer, summed, scale, W, H);
    afterExposure();
    expo.warm = true;
  }
  /**
   * Before a still is drawn: the shutter's buffers made, and one moment taken through every pass of an exposure (onto
   * the canvas: one pixel, which the still then draws over). So the first frame of a motion waits for no buffer and
   * for no pipeline of the GPU's.
   */
  function warmExposure(W, H) {
    if (expo.warm || !shutterOn() || !ensureExposure(W, H)) return;
    readGround();
    bindExposure();
    for (let layer = EXPOSE_LAYERS - 1; layer >= 0; layer--) drawMoment(M, cam.radius, layer);   // (every layer: a GPU makes each ready at its first use)
    if (expo.sum) addMoments(EXPOSE_LAYERS, 1 / EXPOSE_LAYERS, true, W, H);
    gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, 1, 1);
    outMoments(EXPOSE_LAYERS, expo.sum ? 1 : 0, 1 / EXPOSE_LAYERS, W, H);
    gl.disable(gl.SCISSOR_TEST);
    afterExposure();
    expo.warm = true;
  }
  /** After a still: when nothing more has been drawn for EXPOSE_WARM_MS, draw it once more with the shutter made ready before it. */
  function armWarm() {
    if (expo.warm || expo.warmTimer || expo.ok === false || !G || !G.addP || !G.outP || typeof setTimeout !== 'function' || !shutterOn()) return;
    expo.warmTimer = setTimeout(() => {
      expo.warmTimer = 0;
      if (lost || expo.warm || !G) return;
      if (performance.now() - shot.at < 0.8 * EXPOSE_WARM_MS || isAnimating()) { armWarm(); return; }
      expo.warmNext = true;
      try { drawNow(); } finally { expo.warmNext = false; }
    }, EXPOSE_WARM_MS);
  }

  // What the passes of one frame's scene share (drawNow fills it in before the first of them).
  const fr = { m: 0, solid: false, pr: null, sdfTex: null, materialBound: false };
  // Camera uniforms vary between moments. The material, sampler on
  // unit zero and palette belong to the same program for the whole frame.
  function bindMaterial(u, pr, sdfTex) {
    gl.uniform3fv(u.uFront, style.front); gl.uniform3fv(u.uBack, style.back); gl.uniform3fv(u.uGhost, SURFACE_GHOST);
    gl.uniform3fv(u.uFill, MOTIF_FILL_3D);
    gl.uniform1f(u.uOpacity, style.opacity);
    // the print (pr, above); a shape print whose texture this GPU cannot hold is no print
    gl.uniform1i(u.uPat, sdfTex ? 3 : 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sdfTex || G.blankTex); gl.uniform1i(u.uPatT, 0);
    if (pr) {
      gl.uniform4fv(u.uPatI, pr.I); gl.uniform3fv(u.uPatO, pr.O);
      gl.uniform3fv(u.uPatF0, style.printFront[0]); gl.uniform3fv(u.uPatF1, style.printFront[1]);
      gl.uniform3fv(u.uPatB0, style.printBack[0]); gl.uniform3fv(u.uPatB1, style.printBack[1]);
    }
    gl.uniform1f(u.uGhostMix, 1);
    if (u['uPalF[0]']) gl.uniform3fv(u['uPalF[0]'], style.palF);
    if (u['uPalB[0]']) gl.uniform3fv(u['uPalB[0]'], style.palB);
    // the rim that fades: only on a surface that brought its paper coordinates
    const fd = surf.uv ? style.fade : null;
    if (u.uFade) gl.uniform1i(u.uFade, fd ? fd.mode : 0);
    if (fd && u.uFadeP) { gl.uniform3fv(u.uFadeP, fd.p); gl.uniform3fv(u.uFadeQ, fd.q); gl.uniform3fv(u.uFadeK, fd.k); gl.uniform3fv(u.uFadeC, fd.c); }
  }

  const opaqueSheet = () => style.opacity === 1 && !(surf.uv && style.fade);

  function drawDepth(Mc, three, drawSurface) {
    // ---- passes without colour (a minimal shader: same positions, nothing to shade) ----
    gl.useProgram(G.depthP.prog);
    gl.uniformMatrix4fv(G.depthP.u.uProj, false, Mc.proj); gl.uniformMatrix4fv(G.depthP.u.uView, false, Mc.view);
    gl.disable(gl.BLEND); gl.colorMask(false, false, false, false);
    if (three) {
      // F: which way the FARTHEST sheet faces, into stencil bit 7. (The last fragment to pass GREATER is the
      // farthest; front faces set the bit, back faces clear it. WebGL wants one reference value for both
      // faces, hence two operations and not two references.) Its depth is thrown away again.
      gl.enable(gl.STENCIL_TEST);
      gl.clearDepth(0); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.depthFunc(gl.GREATER);
      gl.stencilMask(0x80); gl.stencilFunc(gl.ALWAYS, 0x80, 0xFF);
      gl.stencilOpSeparate(gl.FRONT, gl.KEEP, gl.KEEP, gl.REPLACE); gl.stencilOpSeparate(gl.BACK, gl.KEEP, gl.KEEP, gl.ZERO);
      drawSurface();
      gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
      // ... and A also counts the sheets over every sample, into stencil bits 0-6
      gl.stencilMask(0x7F); gl.stencilFunc(gl.ALWAYS, 0, 0xFF); gl.stencilOp(gl.KEEP, gl.INCR, gl.INCR);
    }
    // A: depth of the nearest sheet
    gl.depthFunc(gl.LESS);
    drawSurface();
    if (three) {
      // Z: forget everything except where there are exactly three sheets (one triangle over the whole canvas).
      // Afterwards the stencil reads 0 (not three sheets), 0x03 (three; the farthest shows its back) or
      // 0x83 (three; the farthest shows its front).
      gl.depthMask(false); gl.disable(gl.DEPTH_TEST);
      gl.stencilMask(0xFF); gl.stencilFunc(gl.NOTEQUAL, 3, 0x7F); gl.stencilOp(gl.KEEP, gl.ZERO, gl.ZERO);
      gl.useProgram(G.fullP.prog); gl.bindVertexArray(G.fullVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST); gl.bindVertexArray(G.surfVao);
      gl.stencilMask(0); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
    }
  }

  /**
   * The quads of all lines or of all marks, by their program P from what initGL made for them (own): where the sheet
   * hides them, if `hidden`, then where it does not. bias: how far they are pulled toward the eye.
   */
  function drawQuads(P, own, count, hidden, Mc, bias) {
    const u = P.u, H = canvas.height;
    gl.useProgram(P.prog);
    gl.uniformMatrix4fv(u.uPV, false, Mc.pv); gl.uniform2f(u.uViewport, canvas.width, H); gl.uniform1f(u.uDpr, dpr);
    // (one device px at distance w covers w * 2 tan(FOV_Y / 2) / H world units)
    gl.uniform1f(u.uNear, Mc.near * 0.5); gl.uniform3f(u.uBias, Mc.proj[10], 3.0 * (2 * Math.tan(FOV_Y / 2) / H), bias);
    gl.bindVertexArray(own.vao);
    if (hidden) {
      gl.depthFunc(gl.GREATER); gl.uniform1f(u.uHidden, 1);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    }
    gl.depthFunc(gl.LEQUAL); gl.uniform1f(u.uHidden, 0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
  }

  /**
   * The scene as the camera Mc sees it (its frame's sphere of radius `radius`), into the framebuffer that is bound:
   * the passes A to D of the top of the file. ground: null for the canvas itself (cleared to style.background, or to
   * nothing); [r, g, b] for a moment of an exposure, drawn over that ground with no cover of its own, so that its
   * colours are what the eye is shown and its alpha is the scene's cover still.
   */
  function drawScene(Mc, radius, ground) {
    const m = fr.m, solid = fr.solid, pr = fr.pr, sdfTex = fr.sdfTex;
    const W = canvas.width, H = canvas.height, bg = style.background;
    gl.viewport(0, 0, W, H);
    gl.colorMask(true, true, true, true); gl.depthMask(true); gl.stencilMask(0xFF);
    if (bg) gl.clearColor(bg[0], bg[1], bg[2], 1); else if (ground) gl.clearColor(ground[0], ground[1], ground[2], 0); else gl.clearColor(0, 0, 0, 0);
    gl.clearDepth(1); gl.clearStencil(0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.STENCIL_TEST);
    gl.enable(gl.DEPTH_TEST);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);     // premultiplied alpha everywhere
    if (m) {
      const drawSurface = () => gl.drawElements(gl.TRIANGLES, 3 * m, gl.UNSIGNED_INT, 0);
      const three = !solid && G.stencil && threeHold > 0;       // three overlapping sheets somewhere: put them in exact order
      gl.bindVertexArray(G.surfVao);
      // Fully opaque, unfaded sheets can write their own depth. Equal depth
      // still selects the last fragment. A faded rim needs the separate depth
      // pass, even when its interior is opaque.
      const opaque = opaqueSheet();
      if (opaque) gl.disable(gl.BLEND);
      else drawDepth(Mc, three, drawSurface);
      // ---- colour ----
      const u = G.surfP.u;
      gl.useProgram(G.surfP.prog);
      gl.uniformMatrix4fv(u.uProj, false, Mc.proj); gl.uniformMatrix4fv(u.uView, false, Mc.view);
      if (!fr.materialBound) {
        bindMaterial(u, pr, sdfTex);
        fr.materialBound = true;
      }
      // B: everything behind the nearest sheet, back to front. B and C split the fragments at "two depth steps
      // behind the nearest sheet" instead of at exact equality with it, so a GPU whose depths are not
      // bit-identical from pass to pass still puts every fragment of the nearest sheet into C and nowhere else.
      if (!opaque) {
        gl.colorMask(true, true, true, true); gl.depthMask(false); gl.enable(gl.BLEND); gl.depthFunc(gl.GREATER);
        gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(0, -2);
      }
      if (three) {
        // Where there are exactly three sheets, two lie behind the nearest one. This draw takes, there, only the
        // faces turned the way the farthest sheet is turned; the next draw takes the faces turned the other way.
        // When the two hidden sheets face opposite ways — a sheet folded back on itself, which is how two sheets
        // usually come to lie almost on top of each other — that is their true order, per pixel, with no help
        // from the sort. (When they face the same way both fall into this draw, in sorted order; and everywhere
        // else this draw is simply the sorted pass.)   Stencil & 0x81: 0 not three, 0x01 / 0x81 three, back / front.
        gl.stencilFuncSeparate(gl.FRONT, gl.NOTEQUAL, 0x01, 0x81); gl.stencilFuncSeparate(gl.BACK, gl.GEQUAL, 0x01, 0x81);
        drawSurface();
        gl.stencilFuncSeparate(gl.FRONT, gl.EQUAL, 0x01, 0x81); gl.stencilFuncSeparate(gl.BACK, gl.LESS, 0x01, 0x81);
        drawSurface();
        gl.disable(gl.STENCIL_TEST); gl.stencilMask(0xFF);
      } else if (!solid) drawSurface();
      // C: the nearest sheet, exact per pixel
      gl.depthFunc(gl.LEQUAL);
      drawSurface();
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    gl.depthMask(false); gl.enable(gl.BLEND);
    const biasConst = 0.003 * radius;
    if (lineState.count) drawQuads(G.lineP, G.lines, lineState.count, lineState.xray, Mc, biasConst);
    // a marker is pulled further toward the eye than a line, so that a sheet rising through it (a cone point
    // on a seam, a point on a double line) does not cut it in half
    if (markState.count) drawQuads(G.markP, G.marks, markState.count, true, Mc, 2 * biasConst);
    gl.bindVertexArray(null);
    gl.depthMask(true); gl.depthFunc(gl.LESS);
  }

  // ---- labels ----
  function ensureLabelStyle() {
    if (typeof document === 'undefined' || document.getElementById(LABEL_STYLE_ID)) return;
    const st = document.createElement('style');
    st.id = LABEL_STYLE_ID; st.textContent = LABEL_STYLE;
    (document.head || document.documentElement).appendChild(st);
  }
  // Every label element remembers: _text, its measured size _w x _h (0: measure again) and the size last used
  // _lw x _lh, its spot _cand (-1: none, choose afresh), the angle it is drawn at (_ang; while it glides to another
  // spot: from _g0 to _g1, started at _gt, else _gt = -1), its marker on the screen (_mx, _my, radius _r) and since when
  // it has wanted another spot (_wish, ms; -1: it does not).
  const lab = { scratch: makeLabelScratch(), marks: new Float32Array(0), items: [], lastTime: -1e9, lastQ: [0, 0, 0, 1], gliding: false };
  function labelEl(i) {
    let el = labelEls[i];
    if (!el) {
      el = document.createElement('span');
      el.className = 'r3d-label';
      el.style.cssText = 'position:absolute;left:0;top:0;white-space:nowrap;pointer-events:none;user-select:none;-webkit-user-select:none;will-change:transform';
      Object.assign(el, { _text: null, _tf: '', _shown: true, _w: 0, _h: 0, _lw: 0, _lh: 0, _cand: -1, _ang: 0, _g0: 0, _g1: 0, _gt: -1, _mx: 0, _my: 0, _r: 0, _wish: -1 });
      labelLayer.appendChild(el);
      labelEls[i] = el;
    }
    return el;
  }
  function hideLabel(el) {
    if (el._shown) { el.style.display = 'none'; el._shown = false; }
    el._cand = -1; el._gt = -1;                      // when it comes back, its spot is chosen afresh
  }
  function shownAngle(el, now) {
    if (el._gt < 0) return el._ang;
    const u = (now - el._gt) / (1000 * LABEL_GLIDE);
    if (u >= 1) { el._gt = -1; el._ang = el._g1; return el._ang; }
    const s = u <= 0 ? 0 : u * u * (3 - 2 * u);
    return el._g0 + (el._g1 - el._g0) * s;
  }
  /** Choose the spots of the labels for the frame just drawn (see chooseLabelSpots) and put the labels there. */
  function placeLabels() {
    if (!labelLayer) return;
    const t0 = performance.now();
    const list = markState.list, nm = list.length, items = lab.items;
    if (lab.marks.length < 3 * nm) lab.marks = new Float32Array(3 * nm + 12);
    const marks = lab.marks;
    let used = 0, n = 0;
    for (let i = 0; i < nm; i++) {
      const mk = list[i], pr = project(mk.p);
      marks[3 * i] = pr[0]; marks[3 * i + 1] = pr[1]; marks[3 * i + 2] = pr[2] ? 0.5 * mk.size : 0;
      if (mk.label == null || mk.label === '') continue;
      const el = labelEl(used++);
      const text = String(mk.label);
      if (el._text !== text) { el.textContent = text; el._text = text; el._w = 0; el._cand = -1; el._gt = -1; }
      if (!pr[2]) { hideLabel(el); continue; }
      if (!el._shown) { el.style.display = ''; el._shown = true; el._cand = -1; el._gt = -1; }
      const it = items[n] || (items[n] = { box: [0, 0, 0, 0] });
      it.el = el; it.x = pr[0]; it.y = pr[1]; it.r = 0.5 * mk.size; it.mark = i;
      n++;
    }
    for (let i = used; i < labelEls.length; i++) hideLabel(labelEls[i]);
    if (n) {
      // the size of a label is measured once per text (one layout for all the new ones); until the layer is laid
      // out it is estimated from the default font
      for (let i = 0; i < n; i++) {
        const it = items[i], el = it.el;
        if (!(el._w > 0)) { const w = el.offsetWidth, h = el.offsetHeight; if (w > 0 && h > 0) { el._w = w; el._h = h; } }
        it.w = el._w > 0 ? el._w : 8.5 * el._text.length + 1; it.h = el._h > 0 ? el._h : 13;
      }
      const nSegs = projectSegments(lineState.data, lineState.count, M.pv, cssW, cssH, lab.scratch);
      const c = project(cam.center), q = cam.q, p = lab.lastQ;
      const dot = Math.min(1, Math.abs(q[0] * p[0] + q[1] * p[1] + q[2] * p[2] + q[3] * p[3]));
      const afresh = t0 - lab.lastTime > 250 || 2 * Math.acos(dot) > 20 * DEG, jump = 0.12 * Math.min(cssW, cssH);
      for (let i = 0; i < n; i++) {
        const it = items[i], el = it.el;
        it.prev = el._cand; it.wish = el._wish;
        it.fresh = afresh || el._cand < 0 || Math.hypot(it.x - el._mx, it.y - el._my) > jump;
      }
      const fitW = openW > 0 ? openW : cssW;
      chooseLabelSpots(items, n, lab.scratch.segs, nSegs, marks, nm, fitW, cssH, c[0], c[1], lab.scratch, t0);
      for (let i = 0; i < n; i++) {
        const it = items[i], el = it.el;
        el._mx = it.x; el._my = it.y; el._r = it.r; el._lw = it.w; el._lh = it.h; el._wish = it.wish;
        if (it.cand === el._cand) continue;
        const target = it.cand * Math.PI / 4;
        if (it.fresh || still) { el._ang = target; el._gt = -1; } else {   // glide round the marker, the shorter way
          const a = shownAngle(el, t0);
          let turn = target - a;
          turn -= 2 * Math.PI * Math.round(turn / (2 * Math.PI));
          el._g0 = a; el._g1 = a + turn; el._gt = t0;
        }
        el._cand = it.cand;
      }
      lab.lastTime = t0;
      p[0] = q[0]; p[1] = q[1]; p[2] = q[2]; p[3] = q[3];
    }
    positionLabels(t0);
  }
  /** Put every shown label at its spot (or on its way there), inside the canvas. */
  function positionLabels(now) {
    let gliding = false;
    const box = lab.scratch.box;
    for (let i = 0; i < labelEls.length; i++) {
      const el = labelEls[i];
      if (!el._shown || el._cand < 0) continue;
      const ang = shownAngle(el, now);
      if (el._gt >= 0) gliding = true;
      labelBox(el._mx, el._my, el._r, el._lw, el._lh, ang, box);
      const x = Math.max(LABEL_MARGIN, Math.min(cssW - LABEL_MARGIN - el._lw, box[0]));
      const y = Math.max(LABEL_MARGIN, Math.min(cssH - LABEL_MARGIN - el._lh, box[1]));
      const tf = `translate(${(x + layerDX).toFixed(1)}px,${(y + layerDY).toFixed(1)}px)`;
      if (el._tf !== tf) { el.style.transform = tf; el._tf = tf; }
    }
    lab.gliding = gliding;
    if (gliding) schedule();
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
    return hiddenBehind(surf.pos, surf.n, surf.tri, surf.m, M.pv, points, 0.02 * cam.radius, surf.hid, cssW > 0 && cssH > 0 ? [18 / cssW, 18 / cssH] : null);
  }

  function projectWith(v, p) {
    const x = p[0], y = p[1], z = p[2];
    const cx = v[0] * x + v[4] * y + v[8] * z + v[12], cy = v[1] * x + v[5] * y + v[9] * z + v[13], cw = v[3] * x + v[7] * y + v[11] * z + v[15];
    if (!(cw > 1e-9)) return [0, 0, false];
    const nx = cx / cw, ny = cy / cw;
    return [(nx * 0.5 + 0.5) * cssW, (0.5 - ny * 0.5) * cssH, nx >= -1 && nx <= 1 && ny >= -1 && ny <= 1];
  }
  function project(p) {
    updateMatrices();
    return projectWith(M.pv, p);
  }

  // ---- public data setters ----
  function setSurface(s) {
    const positions = s && s.positions, indices = s && s.indices;
    const n = positions ? (positions.length / 3) | 0 : 0, m = indices ? (indices.length / 3) | 0 : 0;
    content++;
    if (!n || !m) { surf.n = surf.m = 0; surf.tint = null; surf.uv = null; surf.fade = null; surf.round = null; invalidate(); return; }
    if (surf.pos.length !== 3 * n) { surf.pos = new Float32Array(3 * n); surf.nrm = new Float32Array(3 * n); }
    surf.pos.set(positions.length === 3 * n ? positions : positions.subarray(0, 3 * n));
    if (surf.tri.length !== 3 * m) { surf.tri = new Uint32Array(3 * m); surf.sorted = new Uint32Array(3 * m); }
    let bad = false;
    for (let i = 0; i < 3 * m; i++) { const v = indices[i]; if (!(v < n)) bad = true; surf.tri[i] = v < n ? v : 0; }
    if (bad) console.warn('render3d.setSurface: an index is out of range');
    if (!surf.scratch || surf.scratch.vdep.length !== n || surf.scratch.tdep.length !== m) surf.scratch = makeSortScratch(n, m);
    if (!surf.probe || surf.probe.gx.length !== n) surf.probe = makeProbeScratch(n);
    surf.tint = s.tint && s.tint.length >= n ? Uint8Array.from(s.tint.length === n ? s.tint : s.tint.subarray(0, n)) : null;
    // how far each vertex has paled toward a rim that runs on (0 .. 1), for a style whose fade is of mode 3
    surf.fade = null;
    if (s.fade && s.fade.length >= n) { const f = new Uint8Array(n); for (let i = 0; i < n; i++) { const v = s.fade[i]; f[i] = v > 0 ? (v < 1 ? Math.round(255 * v) : 255) : 0; } surf.fade = f; }
    surf.round = s.round && s.round.c && s.round.of && s.round.of.length >= n ? s.round : null;
    // the paper coordinates of the vertices (the print is evaluated there); non-finite ones would poison a triangle
    surf.uv = null;
    if (s.uv && s.uv.length >= 2 * n) {
      const uv = Float32Array.from(s.uv.length === 2 * n ? s.uv : s.uv.subarray(0, 2 * n));
      let ok = true;
      for (let i = 0; i < 2 * n; i++) if (!Number.isFinite(uv[i])) { ok = false; break; }
      if (ok) surf.uv = uv;
    }
    surf.n = n; surf.m = m;
    surf.topoDirty = surf.posDirty = surf.sortDirty = true; surf.order = '';
    invalidate();
  }
  function updatePositions(positions) {
    if (!surf.n) return;
    if (!positions || positions.length < 3 * surf.n) { console.warn('render3d.updatePositions: expected ' + 3 * surf.n + ' numbers'); return; }
    surf.pos.set(positions.length === 3 * surf.n ? positions : positions.subarray(0, 3 * surf.n));
    surf.posDirty = true; content++;
    invalidate();
  }
  function setLines(lines) {
    const ref = dashUnit || cam.tRadius || 1;
    const minDim = Math.min(cssW, cssH) || 500;
    lineState.count = packLines(lines || [], ref, ref / (0.45 * minDim), lineState);
    lineState.dirty = true; content++;
    invalidate();
  }
  function setMarkers(markers) {
    const list = [];
    for (const mk of markers || []) {
      if (!mk || !mk.p || !Number.isFinite(mk.p[0] + mk.p[1] + mk.p[2])) continue;
      list.push({ p: [+mk.p[0], +mk.p[1], +mk.p[2]], color: toRgb(mk.color, INK_RGB), size: mk.size > 0 ? +mk.size : 10,
        shape: mk.shape === 'ring' ? 1 : mk.shape === 'square' ? 2 : 0, label: mk.label,
        alpha: mk.alpha == null ? 1 : +mk.alpha, xray: mk.xray == null ? MARKER_XRAY : +mk.xray });
    }
    if (markState.data.length < list.length * MARKER_STRIDE) markState.data = new Float32Array(Math.max(list.length * MARKER_STRIDE, 2 * markState.data.length));
    const d = markState.data;
    list.forEach((mk, i) => {
      const o = i * MARKER_STRIDE;
      d[o] = mk.p[0]; d[o + 1] = mk.p[1]; d[o + 2] = mk.p[2];
      d[o + 3] = mk.color[0]; d[o + 4] = mk.color[1]; d[o + 5] = mk.color[2]; d[o + 6] = mk.alpha;
      d[o + 7] = mk.size; d[o + 8] = mk.shape; d[o + 9] = mk.xray;
    });
    markState.list = list; markState.count = list.length; markState.dirty = true; content++;
    if (labelLayer && list.some((mk) => mk.label != null && mk.label !== '')) ensureLabelStyle();
    invalidate();
  }
  function setFrame(f, immediate = false) {
    if (!f || !f.center || !(f.radius > 0) || !Number.isFinite(f.center[0] + f.center[1] + f.center[2] + f.radius)) return;
    const c = [+f.center[0], +f.center[1], +f.center[2]], r = +f.radius;
    const same = cam.framed && Math.abs(r - cam.tRadius) < 1e-9 * r && Math.hypot(c[0] - cam.tCenter[0], c[1] - cam.tCenter[1], c[2] - cam.tCenter[2]) < 1e-9 * r;
    cam.tCenter = c; cam.tRadius = r;
    if (immediate || !cam.framed) {
      cam.center = c.slice(); cam.radius = r; cam.easing = false; cam.framed = true;
      dashUnit = r;
      touchCamera(); invalidate();
    } else if (still) {                    // reduced motion: the frame is taken at once (the dashes keep their length)
      if (!same || cam.easing) { cam.center = c.slice(); cam.radius = r; cam.easing = false; expo.cut = true; touchCamera(); invalidate(); }
    } else if (!same || cam.easing) {
      cam.easing = true;
      if (!lastAdvance || performance.now() - lastAdvance > 100) lastAdvance = performance.now();
      schedule();
    }
  }
  function setStyle(s) {
    if (!s) return;
    if (s.front !== undefined) style.front = toRgb(s.front, style.front);
    if (s.back !== undefined) style.back = toRgb(s.back, style.back);
    if (s.opacity !== undefined && Number.isFinite(+s.opacity)) style.opacity = Math.min(1, Math.max(0, +s.opacity));
    if (s.print !== undefined) {
      // pattern.js printUniforms(print): a shape print, { mode: 3, A(4), I(4), O(3), tex } (see the top of the file and
      // shapePrint); anything else (null, mode 0, a malformed print) is no print
      const P = s.print;
      if (P && P.mode === 3) {
        const sp = shapePrint(P);
        if (typeof sp === 'string') warnOnce('render3d.setStyle: a shape print (mode 3) is left out: ' + sp);
        style.print = typeof sp === 'string' ? null : sp;
      } else style.print = null;
    }
    for (const key of ['printFront', 'printBack']) {
      const v = s[key];
      if (Array.isArray(v) && v.length >= 2) style[key] = [toRgb(v[0], style[key][0]), toRgb(v[1], style[key][1])];
    }
    if (s.fade !== undefined) {
      // { mode: 1 | 2, p: (lx, ly, offset), q: (lx, ly, offset), k: (begin, end, strength), c: a colour }: the
      // sheet pales into the colour c, by `strength` at most, where the measure of its paper point goes from `begin`
      // to `end`. mode 1: the measure is the length of the two forms p and q (a disc: its radius; a band: the
      // distance from its middle line, with p all zero); mode 2: the form q alone where it is positive (one end of
      // a strip); mode 3: what each vertex of the surface says (setSurface's fade: a collar that bends, which no
      // form of the paper follows; p and q are not read). Anything else: no fade.
      const F = s.fade, fine3 = (a) => a && a.length >= 3 && Number.isFinite(a[0] + a[1] + a[2]);
      const fp = F && (F.mode === 3 ? F.p || [0, 0, 0] : F.p), fq = F && (F.mode === 3 ? F.q || [0, 0, 0] : F.q);
      style.fade = F && (F.mode === 1 || F.mode === 2 || F.mode === 3) && fine3(fp) && fine3(fq) && fine3(F.k)
        ? { mode: F.mode, p: Float32Array.from(fp).subarray(0, 3), q: Float32Array.from(fq).subarray(0, 3), k: Float32Array.from(F.k).subarray(0, 3), c: Float32Array.from(toRgb(F.c, [1, 1, 1])) } : null;
    }
    if (Array.isArray(s.palette)) {
      // up to 16 entries { front: [r,g,b], back: [r,g,b] } (or one colour for both sides), for the tints 4, 5, ...
      for (let i = 0; i < 16 && i < s.palette.length; i++) {
        const e = s.palette[i] || {}, f = toRgb(e.front || e, [0.8, 0.8, 0.8]), b = toRgb(e.back || e.front || e, f);
        style.palF.set(f, 3 * i); style.palB.set(b, 3 * i);
      }
    }
    if (s.background !== undefined) style.background = s.background === null || s.background === 'transparent' ? null : toRgb(s.background, style.background);
    content++;
    invalidate();
  }

  // ---- view ----
  function stopMotion() { cam.glide = null; cam.spinning = false; cam.omega[0] = cam.omega[1] = cam.omega[2] = 0; }
  function getView() { return { q: cam.q.slice(), zoom: Math.exp(Math.min(ZL_MAX, Math.max(ZL_MIN, cam.zlRaw))) }; }
  function setView(v, how) {
    if (!v) return;
    if (how === 'cut') expo.cut = true; else if (how === 'move') expo.move = true;
    stopMotion();
    let q = null;
    if (v.q && v.q.length === 4 && Number.isFinite(v.q[0] + v.q[1] + v.q[2] + v.q[3])) q = [+v.q[0], +v.q[1], +v.q[2], +v.q[3]];
    else if (Number.isFinite(v.az) || Number.isFinite(v.el)) q = viewFromAzEl(Number.isFinite(v.az) ? v.az : DEFAULT_AZ, Number.isFinite(v.el) ? v.el : DEFAULT_EL).q;
    if (q) cam.q = qNormalize(q);
    if (v.zoom > 0 && Number.isFinite(+v.zoom)) { cam.zl = cam.zlRaw = Math.min(ZL_MAX, Math.max(ZL_MIN, lz(+v.zoom))); cam.zlVel = 0; }
    touchCamera(); invalidate();
  }
  function resetView() {
    stopMotion();
    if (still) { cam.q = def.q.slice(); cam.zl = cam.zlRaw = 0; cam.zlVel = 0; expo.cut = true; touchCamera(); invalidate(); return; }
    cam.glide = { q0: cam.q.slice(), q1: def.q.slice(), z0: cam.zl, z1: 0, t: 0 };
    lastAdvance = performance.now();
    invalidate();
  }

  // ---- size ----
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    let ratio = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, MAX_DPR);
    // a very large canvas gets fewer device pixels per css px (never fewer than one): the fill rate of an
    // integrated GPU, with 4x multisampling, is the limit there
    if (w * h * ratio * ratio > MAX_PIXELS) ratio = Math.max(1, Math.sqrt(MAX_PIXELS / (w * h)));
    const W = Math.max(1, Math.round(w * ratio)), H = Math.max(1, Math.round(h * ratio));
    const sized = canvas.width !== W || canvas.height !== H;
    if (sized) { canvas.width = W; canvas.height = H; }
    if (labelLayer) {
      const a = canvas.getBoundingClientRect(), b = labelLayer.getBoundingClientRect();
      layerDX = a.left - b.left - labelLayer.clientLeft; layerDY = a.top - b.top - labelLayer.clientTop;
    }
    placeLost();
    const b = openCanvasBounds(canvas, w, h);
    if (sized || w !== cssW || h !== cssH || ratio !== dpr || Math.abs(b.openW - openW) > 0.25) {
      expo.budget.reset();
      cssW = w; cssH = h; dpr = ratio; openW = b.openW; shiftX = b.shiftX;
      if (expo.ok === false) expo.ok = null;           // (the shutter's buffers may fit a canvas of another size)
      for (const el of labelEls) el._w = 0;          // measure the labels again (the page's CSS may size them by the window)
      touchCamera();
      // setting the size clears the canvas: draw again in this very task, so no empty frame is ever shown
      if (stats.frames > 0) drawNow(); else invalidate();
    }
  }

  // ---- input ----
  const input = { dragging: false, pinching: false, pointers: new Map(), hist: [], tap: null, lastTap: null, pinch: null, gesture: null };
  function sensitivity() {
    const s = Math.PI / (0.85 * Math.max(1, Math.min(cssW, cssH)));
    return Math.min(0.011, Math.max(0.0045, s));       // radians per css px
  }
  function pushHist(t, rx, ry, rz) {
    const h = input.hist;
    h.push([t, rx, ry, rz]);
    while (h.length > 16 || (h.length > 1 && t - h[0][0] > 110)) h.shift();
  }
  function releaseSpin(t) {
    const h = input.hist;
    if (still || h.length < 2 || t - h[h.length - 1][0] > 70) return;     // reduced motion: the view stops with the hand
    let sx = 0, sy = 0, sz = 0;
    for (let i = 1; i < h.length; i++) { sx += h[i][1]; sy += h[i][2]; sz += h[i][3]; }
    const dt = Math.max(h[h.length - 1][0] - h[0][0], 8) / 1000;
    let ox = sx / dt, oy = sy / dt, oz = sz / dt;
    const sp = Math.hypot(ox, oy, oz);
    if (sp < 0.25) return;
    if (sp > 14) { const k = 14 / sp; ox *= k; oy *= k; oz *= k; }
    cam.omega[0] = ox; cam.omega[1] = oy; cam.omega[2] = oz; cam.spinning = true;
    lastAdvance = performance.now();
    schedule();
  }
  function pinchState() {
    const it = input.pointers.values(), a = it.next().value, b = it.next().value;
    return { dist: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)), ang: Math.atan2(b.y - a.y, b.x - a.x), t: performance.now(), vel: 0 };
  }
  function zoomBy(dl, now) {               // add dl to the log zoom target; elastic beyond the limits
    cam.wheelAt = now; cam.glide = null;
    if (still) {                           // reduced motion: the zoom is set at once, and stops at its limits
      cam.zl = cam.zlRaw = Math.min(ZL_MAX, Math.max(ZL_MIN, cam.zlRaw + dl)); cam.zlVel = 0;
      expo.cut = true;                     // (a jump: drawn sharp)
      touchCamera(); invalidate();
      return;
    }
    cam.zlRaw = Math.min(ZL_MAX + 0.6, Math.max(ZL_MIN - 0.6, cam.zlRaw + dl));
    if (!lastAdvance || now - lastAdvance > 100) lastAdvance = now;
    invalidate();
  }
  function endPinch(now) {                 // the zoom glides on a little in the direction the fingers were moving
    const p = input.pinch;
    input.pinching = false; input.pinch = null;
    if (!p) return;
    const v = !still && now - p.t < 80 ? Math.max(-3, Math.min(3, p.vel)) : 0;
    cam.zlVel = v; cam.zlRaw += 0.05 * v;
    cam.wheelAt = now - 200;               // release the elastic limit at once
  }
  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (input.pointers.size >= 2) return;
    // No preventDefault here: the browser's own mousedown default gives the canvas keyboard focus without
    // drawing a focus ring (a scripted focus() would draw one). Scrolling is already off through touch-action.
    try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
    input.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const now = performance.now();
    if (input.pointers.size === 1) {
      stopMotion();
      input.dragging = true; input.hist.length = 0;
      input.tap = { t: now, x: e.clientX, y: e.clientY, moved: false, type: e.pointerType };
      canvas.style.cursor = 'grabbing';
    } else {
      input.tap = null; input.lastTap = null; input.hist.length = 0;
      input.pinching = true; input.pinch = pinchState();
    }
  }
  function onPointerMove(e) {
    const p = input.pointers.get(e.pointerId);
    if (!p) return;
    const now = performance.now();
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (input.pointers.size === 1) {
      const tap = input.tap;
      if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > (tap.type === 'mouse' ? 4 : 10)) tap.moved = true;
      if (dx || dy) {
        const s = sensitivity(), rx = dy * s, ry = dx * s;
        rotateBy(rx, ry, 0);
        pushHist(now, rx, ry, 0);
        invalidate();
      }
    } else if (input.pointers.size === 2 && input.pinch) {
      const prev = input.pinch, cur = pinchState();
      const dl = Math.log(cur.dist / prev.dist);
      let da = cur.ang - prev.ang;
      if (da > Math.PI) da -= 2 * Math.PI; else if (da < -Math.PI) da += 2 * Math.PI;
      const dt = Math.max(1, cur.t - prev.t) / 1000;
      cur.vel = 0.6 * prev.vel + 0.4 * (dl / dt);
      input.pinch = cur;
      zoomBy(dl, now);
      if (da) { rotateBy(0, 0, -da); pushHist(now, 0, 0, -da); }   // twist turns the picture about the line of sight
      cam.zl = zoomTarget(); cam.zlVel = 0; touchCamera();
    }
    e.preventDefault();
  }
  function onPointerUp(e) {
    if (!input.pointers.has(e.pointerId)) return;
    input.pointers.delete(e.pointerId);
    try { canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    const now = performance.now();
    if (input.pointers.size === 1) {            // one finger of a pinch lifted: the other goes on turning
      endPinch(now);
      input.hist.length = 0;
      lastAdvance = now; schedule();
    } else if (input.pointers.size === 0) {
      endPinch(now);
      const wasDrag = input.dragging;
      input.dragging = false;
      canvas.style.cursor = 'grab';
      const tap = input.tap;
      input.tap = null;
      if (e.type === 'pointerup' && tap && !tap.moved && now - tap.t < 320) {
        const last = input.lastTap;
        if (last && now - last.t < 380 && Math.hypot(tap.x - last.x, tap.y - last.y) < 36) { input.lastTap = null; resetView(); return; }
        input.lastTap = { t: now, x: tap.x, y: tap.y };
      } else if (wasDrag && e.type === 'pointerup') releaseSpin(now);
      lastAdvance = performance.now(); schedule();
    }
  }
  function onWheelSeen(e) { if (e.target === canvas) expo.wheelAt = performance.now(); }
  function onWheel(e) {
    e.preventDefault();
    let d = e.deltaY;
    if (e.deltaMode === 1) d *= 30; else if (e.deltaMode === 2) d *= 300;
    d = Math.max(-240, Math.min(240, d));
    zoomBy(-d * (e.ctrlKey ? 0.011 : 0.0016), performance.now());   // ctrl+wheel = trackpad pinch in Chrome / Firefox
  }
  function onKeyDown(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const step = 9 * DEG;
    let rx = 0, ry = 0;
    if (e.key === 'ArrowLeft') ry = -step; else if (e.key === 'ArrowRight') ry = step;
    else if (e.key === 'ArrowUp') rx = -step; else if (e.key === 'ArrowDown') rx = step;
    else if (e.key === '+' || e.key === '=') { zoomBy(Math.log(1.2), performance.now() - 200); e.preventDefault(); return; }
    else if (e.key === '-' || e.key === '_') { zoomBy(-Math.log(1.2), performance.now() - 200); e.preventDefault(); return; }
    else if (e.key === 'Home' || e.key === '0') { resetView(); e.preventDefault(); return; }
    else return;
    e.preventDefault();
    cam.glide = null;
    if (still) { rotateBy(rx, ry, 0); expo.cut = true; invalidate(); return; }     // reduced motion: the whole step at once, drawn sharp
    // an impulse of momentum: the turn glides in and totals `step`
    cam.omega[0] += rx / SPIN_TAU; cam.omega[1] += ry / SPIN_TAU;
    const sp = Math.hypot(cam.omega[0], cam.omega[1], cam.omega[2]);
    if (sp > 9) { const k = 9 / sp; cam.omega[0] *= k; cam.omega[1] *= k; cam.omega[2] *= k; }
    cam.spinning = true;
    if (!rafId) lastAdvance = performance.now();
    schedule();
  }
  // Safari sends trackpad pinch and rotate as gesture events; magnify and rotate may arrive as separate streams,
  // so each has its own accumulator and a field at its neutral value is left alone.
  function onGestureStart(e) { e.preventDefault(); input.gesture = { scale: 1, rot: 0 }; stopMotion(); }
  function onGestureChange(e) {
    e.preventDefault();
    if (input.pointers.size >= 2) return;        // touch pinch is already handled through pointer events
    const g = input.gesture || (input.gesture = { scale: 1, rot: 0 });
    const now = performance.now();
    if (e.scale > 0 && e.scale !== 1) { zoomBy(Math.log(e.scale / g.scale), now); g.scale = e.scale; }
    if (Number.isFinite(e.rotation) && e.rotation !== 0) { rotateBy(0, 0, -(e.rotation - g.rot) * DEG); g.rot = e.rotation; invalidate(); }
  }
  function onGestureEnd(e) { e.preventDefault(); input.gesture = null; cam.wheelAt = performance.now() - 200; schedule(); }
  function onTouchMove(e) { if (e.cancelable) e.preventDefault(); }      // belt and braces: a drag never scrolls the page
  // While the context is lost nothing can be drawn: the canvas shows nothing, so the labels go too (they would float
  // in an empty pane, and stay those of the shape shown before), and a one-line message says why.
  let lostNote = null;
  function showLost() {
    for (const el of labelEls) hideLabel(el);
    lab.gliding = false;
    if (lostNote || typeof document === 'undefined') return;
    const host = canvas.parentElement || labelLayer;
    if (!host) return;
    const el = document.createElement('p');
    el.className = 'r3d-message';
    el.setAttribute('role', 'status');
    el.textContent = LOST_TEXT;
    el.style.cssText = 'position:absolute;margin:0;padding:0 16px;box-sizing:border-box;text-align:center;pointer-events:none;' +
      `font:14px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:${MUTED}`;
    host.appendChild(el);
    lostNote = el;
    placeLost();
  }
  function placeLost() {                   // across the canvas, a little above its middle
    const el = lostNote;
    if (!el) return;
    if (el.parentElement === canvas.parentElement) {
      el.style.left = canvas.offsetLeft + 'px'; el.style.width = canvas.offsetWidth + 'px';
      el.style.top = Math.round(canvas.offsetTop + 0.42 * canvas.offsetHeight) + 'px';
    } else { el.style.left = '0'; el.style.right = '0'; el.style.top = '42%'; }
  }
  function hideLost() { if (lostNote) { lostNote.remove(); lostNote = null; } }
  function onContextLost(e) {
    e.preventDefault();
    lost = true; G = null; gpu.onContextLost(); expo.budget.reset();
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    showLost();
  }
  function onContextRestored() {
    lost = false; gpu.reinit(gl);
    try { initGL(); } catch (err) { console.error(err); lost = true; return; }
    hideLost();
    stats.frames = 0; shot.valid = false; shot.exposed = false;
    resize();
    drawNow();
  }

  canvas.style.touchAction = 'none';
  canvas.style.userSelect = 'none';
  canvas.style.webkitUserSelect = 'none';
  canvas.style.webkitTouchCallout = 'none';
  canvas.style.webkitTapHighlightColor = 'transparent';
  canvas.style.cursor = 'grab';
  if (!canvas.hasAttribute('tabindex')) canvas.tabIndex = 0;
  // role application: a screen reader hands the arrow keys to the canvas (as for the plane view)
  if (!canvas.hasAttribute('role')) canvas.setAttribute('role', 'application');
  if (!canvas.hasAttribute('aria-roledescription')) canvas.setAttribute('aria-roledescription', '3D view');
  if (!canvas.hasAttribute('aria-label')) canvas.setAttribute('aria-label', ARIA_LABEL);
  if (labelLayer) labelLayer.style.pointerEvents = 'none';
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('lostpointercapture', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('keydown', onKeyDown);
  canvas.addEventListener('touchmove', onTouchMove, { passive: false });
  canvas.addEventListener('gesturestart', onGestureStart, { passive: false });
  canvas.addEventListener('gesturechange', onGestureChange, { passive: false });
  canvas.addEventListener('gestureend', onGestureEnd, { passive: false });
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', resize);
    // (a wheel over the canvas that a listener of the page's takes before it gets here turns the view by setView: a motion)
    window.addEventListener('wheel', onWheelSeen, { capture: true, passive: true });
  }
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => resize()).observe(canvas);
  if (motionQuery) {
    if (typeof motionQuery.addEventListener === 'function') motionQuery.addEventListener('change', onMotionPreference);
    else if (typeof motionQuery.addListener === 'function') motionQuery.addListener(onMotionPreference);   // Safari < 14
  }

  initGL();
  resize();

  return {
    ok: true, gl, stats,
    setSurface, updatePositions, setLines, setMarkers, setFrame, setStyle,
    render() {
      if (lost) return;
      const now = performance.now();
      lastUserRender = now;
      advance(now);
      drawNow();
      if (isAnimating()) schedule();
    },
    onDraw(cb) { drawn.add(cb); },
    project, hidden, getView, setView, resize,
    // ---- the shutter (see the top of the file) ----
    // Never infer the last submission from blurInfo(), which can describe a pending view.
    getGpuMetrics() {
      if (!stats.frames || lost) return null;
      return gpu.snapshot();
    },
    setShutter(v) { expo.on = v; expo.guard.reset(); expo.budget.reset(); armWarm(); },
    setTurn(fn) { turn = typeof fn === 'function' ? fn : null; },
    blurInfo() {
      let I = expo.info;
      if (shot.valid && shot.version !== camVersion && G && !lost && !inDraw) {   // the frame about to be drawn
        frameMatrices();
        const P = planFrame(performance.now(), expo.peek);
        I = { blurActive: P.n > 0, moments: P.n, travel: P.travel, gap: P.gap, capped: P.n > 0 && P.capped, why: P.why };
      }
      return { ok: expo.ok !== false && !!(G && G.addP && G.outP), on: shutterOn(), blurActive: I.blurActive, moments: I.moments, travel: I.travel,
        gap: I.gap, capped: I.capped, most: mostMoments(), why: I.why, warm: expo.warm, draws: expo.draws, smears: expo.smears };
    },
    projectStart(p) { return shot.exposed ? projectWith(expo.pv0, p) : null; },
    get reducedMotion() { return still; },
  };
}
