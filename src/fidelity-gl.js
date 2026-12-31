// fidelity-gl.js — WebGL2 downsample/reduce with ordered, asynchronous readback.

import { QUAD_VS, DOWNSAMPLE_FS, REDUCE_FS, STATS_FS, TC_INK_FS, CADENCE_FS, asideOf, middleOf, seenBehind, sixteenthsOf } from './fidelity-math.js';
import { compileProgramBatch, stageProgramSpec, stageProgramSpecs, finalizeStagedProgram, finalizeReadyBatch, cleanupStagedPrograms, isLinked } from './gl-utils.js';
import { LOOK_BYTES, PICTURE_COUNT, PICTURE_BYTES } from './jet-motion.js';
import { BAND_MAX, bandBytes } from './jet-bands.js';
import { programsAhead } from './programs-ahead.js';
import { drawFirst, isAtFirstDraw, mayDrawFirst, nameOfTexts, turnsOf } from './first-draw.js';

export const CADENCE_BURST_LEN = 12;

const DS_SIZE = 64;
const BLK_SIZE = 4;
// So many pictures at most go to the page in one transfer, and each has rows of its own there: of what it changed (one more row for the
// half-plane, for changes at its two edges) and of how it looks. Until Sat 26 Dec 2026 the changes of all of them were laid over one another
// and the greatest was read. Far in a zoom the ink itself goes across the window in half a dozen pictures: eight that had this in them were
// a step beside the eight before and after, where nothing had leapt, and a picture that did leap among quick ones was none.
const TOGETHER = 32, CHANGE_ROWS = BLK_SIZE + 1, CHANGE_BYTES = BLK_SIZE * CHANGE_ROWS * 4, LOOK_AT_BYTES = BLK_SIZE * BLK_SIZE * 4;
// (the rows of all of them stand in one strip, those of the looks after those of the changes)
const LOOK_ROW = CHANGE_ROWS * TOGETHER;
// Each picture is made small at once, and so many of them at most are kept so until they are held against each other and looked at, all of those together in one pass over
// the strip. Until Sun 27 Dec 2026 each had its two passes at once, and a pass costs the card what it costs however little is drawn in it: a twentieth of a millisecond,
// three times to each picture of a flow.
const WAITING = 8;
const NORMAL_SLOTS = 2;
const DYE_ROWS = LOOK_BYTES / (4 * BLK_SIZE);
const TC_ROWS = 32;
// Wider picture strips fit all nine grids and 16 native profiles below
// the WebGL2 minimum height. Other meters still use the left four columns.
const PICTURE_WIDTH = 16, PICTURE_ROWS = PICTURE_BYTES / (4 * PICTURE_WIDTH);
const bandRows = length => bandBytes(length) / (4 * PICTURE_WIDTH);
const SAMPLE_BYTES = Math.max(LOOK_BYTES, PICTURE_COUNT * PICTURE_BYTES + bandBytes(BAND_MAX));

const safeGetParam = (gl, pname) => { try { return gl.getParameter(pname); } catch { return undefined; } };

function makeTexFbo(gl, size, height = size) {
  const tex = gl.createTexture();
  if (!tex) return null;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  const fbo = gl.createFramebuffer();
  if (!fbo) { gl.deleteTexture(tex); return null; }
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  // (RGBA8 is complete by the specification. Asked, in a picture, the card answered when it was through with all it was told)
  return { tex, fbo };
}

function parseShiftUv(shiftUv) {
  if (Array.isArray(shiftUv)) return [Number.isFinite(shiftUv[0]) ? shiftUv[0] : 0, Number.isFinite(shiftUv[1]) ? shiftUv[1] : 0];
  if (shiftUv && typeof shiftUv === 'object') return [Number.isFinite(shiftUv.x) ? shiftUv.x : 0, Number.isFinite(shiftUv.y) ? shiftUv.y : 0];
  return [0, 0];
}

/** The step of a picture in six numbers of which a part can be taken: along the window and up it, its turn, the logarithm of its zoom, and how far its middle went in its pane, across and up. */
function stepOf({ shiftUv, rotRad, warpZoom, zoomRatio, wentUv }) {
  const zoom = [warpZoom, zoomRatio].find((z) => Number.isFinite(z) && z > 0.05 && z < 20) ?? 1;
  return [...parseShiftUv(shiftUv), Number.isFinite(rotRad) ? rotRad : 0, Math.log(zoom), ...parseShiftUv(wentUv)];
}

/** The `px` that a picture went, as one way: along the window and up it, round its middle, and in or out. (Of one that stands aside: what is in the window's middle. Its own may be hundreds of windows away, and a zoom takes that along by whole windows a picture) */
function wayOf({ shiftUv, rotRad, zoomRatio, aspect, wentUv, discMask }, px) {
  const by = asideOf(discMask).some(Boolean) && zoomRatio > 0 ? 1 - 1 / zoomRatio : 0, [left, top] = middleOf(discMask), went = parseShiftUv(wentUv);
  const [sx, sy] = parseShiftUv(shiftUv), [wx, wy] = [went[0] + (0.5 - left) * by, went[1] - (0.5 - top) * by], asp = aspect > 0 ? aspect : 1, half = 0.5 * Math.hypot(asp, 1);
  const way = [(sx + wx) * asp, sy + wy, half * (rotRad || 0), half * Math.log(zoomRatio > 0 ? zoomRatio : 1)], size = Math.hypot(...way);
  return size > 0 ? way.map((x) => (px * x) / size) : [px, 0, 0, 0];
}

/**
 * How a picture went, which came after `was`, and where it stands: an exposed one in the middle of the way that its shutter was open for, `exposed`
 * steps long (exposure.js), so `behind` its camera by half of that, and smeared by all of it (`smear`, px). A hand that has stopped holds on to
 * the exposure of its last step for two pictures (fluid-shutter.js): `heldPx`, how far that step went. (ends: does the picture end at a disc? By that it is told how far its middle went: the disc's own, or the window's, isVastBall.
 * A zoom takes that middle along by its own law, and not by equal parts: a thousand times in, 200 windows away from it, half of the way was a third of a window beside the half.)
 */
function goingOf(was, opts, now) {
  const step = stepOf(opts), way = wayOf(opts, now.wayPx), exposed = now.shuttering ? opts.exposed ?? 1 : 0, held = exposed > 0 && now.wayPx < 0.5;
  const over = held ? was.over : step, overPx = held ? was.overPx : way, half = 0.5 * exposed, along = Math.abs(over[3]) > 1e-6 ? Math.expm1(-half * over[3]) / Math.expm1(-over[3]) : half;
  return { ...now, step, way, over, overPx, heldPx: held ? Math.hypot(...overPx) : 0, behind: over.map((x, i) => (i > 3 ? along : half) * x), smear: overPx.map((x) => exposed * x), half, ends: opts.discMask?.[0] > 0 };
}
const STOOD = { speedPx: 0, flowPx: 0, wayPx: 0, heldPx: 0, shuttering: false, inkLaid: 0, t: 0, ...Object.fromEntries(['way', 'over', 'overPx', 'behind', 'smear'].map((k) => [k, [0, 0, 0, 0, 0, 0]])) };

/**
 * By how much the picture before has to be taken on to stand where this one does (as stepOf). Until Sat 26 Dec 2026 it was by this one's step, as
 * if both stood where their cameras do. A hand that rubs a picture to and fro brakes before each turn: at 26 px after 38 the two were held
 * against each other 12 px off, and each turn or two was a pop. (Where a zoom goes over from a picture that ends at a disc to one that ends at none, or back, the two middles are not one: there it is reckoned by this one's middle, as far as the zoom of the one before had taken that along.)
 */
const carriedBy = (was, now) => {
  const grew = now.step[3], other = was.ends === !now.ends && Math.abs(grew) > 1e-6 ? (Math.exp(-grew) * Math.expm1(-was.half * was.over[3])) / Math.expm1(-grew) : NaN;
  return now.step.map((x, i) => x - now.behind[i] + (i > 3 && other === other ? other * x : was.behind[i]));
};

/** The disc that the picture ends at (`mask`, null: none), and how far aside of its usual place that stands and stood in the one before, `went` further on: to the program that holds the two against each other. */
function tellMask(g, maskAt, asideAt, mask, [wentX, wentY]) {
  if (typeof g.uniform4f !== 'function') return;
  const n = (i, other = 0) => (mask && Number.isFinite(mask[i]) ? mask[i] : other), [across, down] = asideOf(mask);
  if (maskAt !== null) g.uniform4f(maskAt, n(0), n(1), n(2), n(3, 0.5));
  // (the canvas counts from the top, and the card from the foot)
  if (asideAt !== null) g.uniform4f(asideAt, across, 0 - down, across - wentX, 0 - down - wentY);
}

const ENGINE_MOST_MS = 50;
/**
 * How two pictures went that are held against each other: as the newer one, or as the one before where that went more than twice as far,
 * for then its blur is what they differ by. A finger that catches a flick stops the picture within one of its steps: by the pace of the
 * picture that stands, 16 of the 22 pops of an evening on his phone were such catches (Thu 24 Dec 2026). `uneven`: no pair beside them is
 * their like, for one of them alone was exposed, or their ways or their smears are so far apart, as when a hand stops, or brakes by a third
 * within one picture. `inked`: ink of the pencil's came in between. (How far each went is `wayPx`. The pace that a flow is told with,
 * speedPx, runs out by and by: by that one a finger that caught a slow run, of 12 to 20 px a picture, was a pop still, until Sat 26 Dec 2026.
 * And the last picture that such a finger holds stands, as the sharp one after it does, but is smeared over a whole step: the two are told by the pace of that step.)
 * `ms`: how much time the newer one shows, as the page tells it (`dtMs`), or else how long after the one before it came. Where the page was held up the late picture shows
 * a step like any other, for the browser had begun it in time, and the next one, a few ms after it, shows all that was lost: under load each of those was a pop, until late on Sat 26 Dec 2026.
 * (The fluid goes on by a twentieth of a second at most, however much is asked of it: fluid-gl-step.js, stepFluidFrame.)
 */
function pairOf(was, now) {
  const apart = Math.max(...['way', 'smear'].map((k) => Math.hypot(...now[k].map((x, i) => x - was[k][i])))), least = Math.min(...[was, now].map((x) => Math.max(x.wayPx, Math.hypot(...x.smear))));
  const inked = now.inkLaid !== was.inkLaid, uneven = inked || was.shuttering !== now.shuttering || apart > Math.max(20 - least, Math.min(24, least));
  const by = uneven && (was.wayPx > now.wayPx || was.heldPx > Math.max(now.wayPx, now.heldPx)) ? was : now;
  return { ...by, ...(uneven && { speedPx: Math.max(by.speedPx, by.heldPx) }), uneven, inked, ms: now.dtMs > 0 ? Math.min(ENGINE_MOST_MS, now.dtMs) : now.t - was.t };
}

/** Create the WebGL2 PBO readback pipeline controller used by `createFidelityTracker`. */
export function createFidelityGL({
  useSpatialStats = false,
  getEpoch = () => 0,
  getPpt = () => null,
  onRedBytes = () => {},
  onStatsBytes = () => {},
  onCadenceBytes = () => {},
  asyncCompile = false,
} = {}) {
  let glCtx = null, failedGl = null, vao = null, ownsVao = false, gpuReady = false;
  let ahead = null;   // { gl, made }: the programs, on their way for this context
  /**
   * The programs: null while they are made, then once, for they are the meter's from then on. In the page, and where the browser says
   * when one is done, they are made between the pictures, and the meter, which is asked for at every picture of a flow, is attached when
   * they are there: linked in the Jets' first picture they held it up to 180 ms (his ask of Wed 23 Dec 2026, 12:40: "drops in frames,
   * hitches"). Each has its first draw then too, in a turn of its own: they came in two pictures one after the other. Of a card that
   * refuses one: it throws.
   */
  function programsOf(gl, corners) {
    const specs = [[QUAD_VS, DOWNSAMPLE_FS, { label: 'fidelity-ds' }], [QUAD_VS, REDUCE_FS, { label: 'fidelity-red' }]];
    if (useSpatialStats) specs.push([QUAD_VS, STATS_FS, { label: 'fidelity-stats' }]);
    if (!asyncCompile && !gl.getExtension?.('KHR_parallel_shader_compile')) return compileProgramBatch(gl, specs);
    if (ahead?.gl !== gl) {
      ahead?.made.forget();
      const into = { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE };
      ahead = { gl, made: programsAhead({ context: () => gl, specs, furnish: (made) => made.map((one) => () => drawFirst(gl, corners, one, { into })) }) };
    }
    const programs = ahead.made.ask();
    if (programs === false) throw new Error('refused');
    if (programs) ahead = null;
    return programs;
  }
  let dsProg = null, dsLocSrc = null, dsLocTexel = null;
  let redProg = null, redLocCurr = null, redLocPrev = null, redLocShift = null, redLocZoom = null, redLocDiscMask = null, redLocAside = null, redLocRot = null, redLocAspect = null, redLocRow = null;
  let statsProg = null, statsLocCurr = null, statsLocRow = null, statsLocDisc = null, statsLocGrid = null;
  let cadenceProg = null, cadencePrograms = null, cadenceFailed = false;
  let cadLocCurr = null, cadLocPrev = null, cadLocShift = null, cadLocZoom = null, cadLocDiscMask = null, cadLocAside = null, cadLocRot = null, cadLocAspect = null;
  let cadenceTarget = null;
  const cadenceSlots = [], cadencePending = [];
  let cadenceMeta = [], cadenceEpoch = 0;
  let tcPending = null;
  let tcInk; // undefined until first requested, null if unsupported on this context
  // (in the page the first draw with either of those two comes in the look that needs it. May it be made now, or was it? And once it was, whoever else has one to make hears that the card is at it)
  const drawnWith = new Set(), nameOf = (fs) => `${nameOfTexts(QUAD_VS, fs)}look`;
  const mayLook = (g, fs) => !asyncCompile || drawnWith.has(fs) || mayDrawFirst(turnsOf(g).isMet(nameOf(fs)));
  function lookedWith(g, fs) { if (asyncCompile && !drawnWith.has(fs)) { drawnWith.add(fs); turnsOf(g).sent(nameOf(fs)); } }
  let dyeScale = null, dyeStand = null, dyeBytes = null;
  const dyeSlots = [], dyePending = [];
  let strip = null;
  // (the small pictures, a ring: those that wait, the one before them and the one that is being made)
  const small = Array(WAITING + 2).fill(null);
  let rows = null, statsTarget = null, bbTarget = null;
  // One fence covers a comparison and its optional stats. Reserve a third
  // slot for a change that would otherwise overwrite the reduced texture.
  const slots = Array.from({ length: NORMAL_SLOTS + 1 }, () => ({ pbo: null, sync: null, meta: null }));
  let head = 0, queued = 0, droppedComparisons = 0;
  let redKickCount = 0, writeAt = 0, prevValid = false, pictureW = 0, pictureH = 0, moved = null;   // (moved: the painter is told that its viewport was another for a while)
  let taken = 0, went = STOOD;   // how the picture before this one went, and where it stands
  // One CPU transfer per fence. The looks start at the same offset however
  // many pictures go together, and for every chart.
  const LOOKS_AT = CHANGE_BYTES * TOGETHER;
  const combined = new Uint8Array(LOOKS_AT + (useSpatialStats ? LOOK_AT_BYTES * TOGETHER : 0));
  const readBuf = combined.subarray(0, LOOKS_AT), statsReadBuf = combined.subarray(LOOKS_AT);

  // (each: what is known of every picture in it. It carries the time that it was taken at, never the time a poll happened. todo: what is still to be drawn into its rows)
  const batch = { count: 0, epoch: 0, capturedAt: 0, ready: false, skipStats: false, flush: false, each: [], todo: [] };

  function resetBatch(epoch = getEpoch()) { batch.count = 0; batch.ready = false; batch.epoch = epoch; batch.each = []; batch.todo = []; }

  function deleteTarget(g, t) {
    if (!t) return null;
    try { g.deleteFramebuffer(t.fbo); } catch {}
    try { g.deleteTexture(t.tex); } catch {}
    return null;
  }

  function disposeGL() {
    const g = glCtx;
    for (const s of dyeSlots) {
      if (s.sync) { try { g.deleteSync(s.sync); } catch {} }
      try { g.deleteBuffer(s.pbo); } catch {}
    }
    dyePending.length = dyeSlots.length = 0;
    for (const s of cadenceSlots) {
      if (s.sync) { try { g.deleteSync(s.sync); } catch {} }
      try { g.deleteBuffer(s.pbo); } catch {}
    }
    cadencePending.length = cadenceSlots.length = cadenceMeta.length = 0;
    drawnWith.clear();
    strip = null;
    dyeScale = dyeStand = dyeBytes = null;
    for (const slot of slots) {
      if (slot.sync) { try { g.deleteSync(slot.sync); } catch {} }
      if (slot.pbo) { try { g.deleteBuffer(slot.pbo); } catch {} }
      slot.sync = slot.meta = slot.pbo = null;
    }
    head = queued = 0;
    if (g) {
      for (let i = 0; i < small.length; i++) small[i] = deleteTarget(g, small[i]);
      rows = deleteTarget(g, rows);
      statsTarget = deleteTarget(g, statsTarget);
      bbTarget = deleteTarget(g, bbTarget);
      cadenceTarget = deleteTarget(g, cadenceTarget);
      if (dsProg) { try { g.deleteProgram(dsProg); } catch {} dsProg = null; }
      if (redProg) { try { g.deleteProgram(redProg); } catch {} redProg = null; }
      if (statsProg) { try { g.deleteProgram(statsProg); } catch {} statsProg = null; }
      if (cadenceProg) { try { g.deleteProgram(cadenceProg); } catch {} cadenceProg = null; }
      cleanupStagedPrograms(g, cadencePrograms);
      if (tcPending) cleanupStagedPrograms(g, [tcPending]);
      if (tcInk) { try { g.deleteProgram(tcInk.program); } catch {} }
      if (ownsVao && vao) { try { g.deleteVertexArray(vao); } catch {} }
    }
    tcPending = null;
    tcInk = undefined;
    cadencePrograms = null;
    cadenceFailed = false;
    glCtx = null; vao = null; ownsVao = false; gpuReady = false; prevValid = false; moved = null;
    resetBatch();
    writeAt = 0;
    dsLocSrc = dsLocTexel = redLocCurr = redLocPrev = redLocShift = redLocZoom = redLocDiscMask = redLocAside = redLocRot = redLocAspect = redLocRow = statsLocCurr = statsLocRow = statsLocDisc = statsLocGrid = null;
    cadLocCurr = cadLocPrev = cadLocShift = cadLocZoom = cadLocDiscMask = cadLocAside = cadLocRot = cadLocAspect = null;
  }

  function allocPbo(g, bytes) {
    const buf = g.createBuffer();
    if (!buf) return null;
    g.bindBuffer(g.PIXEL_PACK_BUFFER, buf);
    g.bufferData(g.PIXEL_PACK_BUFFER, bytes, g.STREAM_COPY || g.STREAM_READ);
    return buf;
  }

  function attachGL(gl, emptyVao, onMoved = null) {
    if (gl && gl === failedGl) { gpuReady = false; return false; }
    if (gl !== failedGl) failedGl = null;
    disposeGL();
    if (!gl || typeof gl.createProgram !== 'function' || typeof gl.createShader !== 'function'
      || typeof gl.createFramebuffer !== 'function' || typeof gl.createTexture !== 'function'
      || typeof gl.createBuffer !== 'function' || typeof gl.fenceSync !== 'function'
      || typeof gl.clientWaitSync !== 'function' || typeof gl.getBufferSubData !== 'function'
      || !gl.PIXEL_PACK_BUFFER || !gl.SYNC_GPU_COMMANDS_COMPLETE
      || (typeof gl.isContextLost === 'function' && gl.isContextLost())) {
      gpuReady = false;
      return false;
    }
    let programs = null;
    try { programs = programsOf(gl, emptyVao); } catch { failedGl = gl; return false; }
    if (!programs) return false;
    const prevFbo = safeGetParam(gl, gl.FRAMEBUFFER_BINDING);
    const prevTex = safeGetParam(gl, gl.TEXTURE_BINDING_2D);
    const prevPbo = safeGetParam(gl, gl.PIXEL_PACK_BUFFER_BINDING);

    glCtx = gl;
    if (emptyVao) { vao = emptyVao; ownsVao = false; }
    else if (typeof gl.createVertexArray === 'function') { vao = gl.createVertexArray(); ownsVao = true; }

    dsProg = programs[0].prog;
    redProg = programs[1].prog;
    statsProg = programs[2]?.prog || null;
    if (!vao) { failedGl = gl; disposeGL(); return false; }

    dsLocSrc = gl.getUniformLocation(dsProg, 'uSrc'); dsLocTexel = gl.getUniformLocation(dsProg, 'uTexel');
    redLocCurr = gl.getUniformLocation(redProg, 'uCurr'); redLocPrev = gl.getUniformLocation(redProg, 'uPrev');
    redLocShift = gl.getUniformLocation(redProg, 'uShiftUv'); redLocZoom = gl.getUniformLocation(redProg, 'uZoomRatio');
    redLocDiscMask = gl.getUniformLocation(redProg, 'uDiscMask'); redLocRot = gl.getUniformLocation(redProg, 'uRotRad');
    redLocAspect = gl.getUniformLocation(redProg, 'uAspect'); redLocRow = gl.getUniformLocation(redProg, 'uRow'); redLocAside = gl.getUniformLocation(redProg, 'uAside');
    if (statsProg) {
      statsLocCurr = gl.getUniformLocation(statsProg, 'uCurr'); statsLocRow = gl.getUniformLocation(statsProg, 'uRow'); statsLocDisc = gl.getUniformLocation(statsProg, 'uDisc'); statsLocGrid = gl.getUniformLocation(statsProg, 'uGrid');
      dyeScale = gl.getUniformLocation(statsProg, 'uDyeScale'); dyeStand = gl.getUniformLocation(statsProg, 'uStand');
    }

    for (let i = 0; i < small.length; i++) small[i] = makeTexFbo(gl, DS_SIZE);
    rows = makeTexFbo(gl, BLK_SIZE, LOOK_ROW + (statsProg ? BLK_SIZE * TOGETHER : 0));
    if (statsProg) statsTarget = makeTexFbo(gl, PICTURE_WIDTH, BLK_SIZE + DYE_ROWS + PICTURE_COUNT * PICTURE_ROWS + bandRows(BAND_MAX));
    for (const slot of slots) slot.pbo = allocPbo(gl, combined.byteLength);
    if (small.some((one) => !one) || !rows || (statsProg && !statsTarget) || slots.some(slot => !slot.pbo)) {
      disposeGL();
      return false;
    }

    gl.bindBuffer(gBufferTarget(gl), prevPbo !== undefined ? prevPbo : null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, prevFbo !== undefined ? prevFbo : null);
    if (prevTex !== undefined) gl.bindTexture(gl.TEXTURE_2D, prevTex);
    gpuReady = true; prevValid = false; redKickCount = 0; moved = onMoved;
    batch.count = 0; batch.epoch = getEpoch();
    return true;
  }

  const gBufferTarget = (gl) => gl.PIXEL_PACK_BUFFER;

  /** The k-th picture of a batch, the small one `at`, is looked at in the rows of its own: how it looks, by its mask. */
  function lookAt(g, k, at, mask) {
    const { disc = null, grid = null } = sixteenthsOf(mask) || {}, row = LOOK_ROW + BLK_SIZE * k;
    g.viewport(0, row, BLK_SIZE, BLK_SIZE);
    g.useProgram(statsProg);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, small[at].tex);
    if (statsLocCurr !== null) g.uniform1i(statsLocCurr, 0);
    if (statsLocRow !== null) g.uniform1f(statsLocRow, row);
    if (statsLocDisc !== null && typeof g.uniform4f === 'function') g.uniform4f(statsLocDisc, ...(disc || [0, 0, 0, 0]));
    if (statsLocGrid !== null) g.uniform2f(statsLocGrid, ...(disc ? grid : [0, 0]));
    g.drawArrays(g.TRIANGLES, 0, 3);
  }

  /** And held against the one before it, the small one `from`, taken on by `by` (carriedBy). */
  function compare(g, k, at, { from, by: [sx, sy, rotRad, zoomLog, ...went], aspect, mask, tall }) {
    const row = CHANGE_ROWS * k;
    g.viewport(0, row, BLK_SIZE, tall ? CHANGE_ROWS : BLK_SIZE);
    g.useProgram(redProg);
    if (redLocRow !== null) g.uniform1f(redLocRow, row);
    g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, small[at].tex); g.uniform1i(redLocCurr, 0);
    g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, small[from].tex); g.uniform1i(redLocPrev, 1);
    g.uniform2f(redLocShift, sx, sy); g.uniform1f(redLocZoom, Math.exp(zoomLog));
    if (redLocRot !== null) g.uniform1f(redLocRot, rotRad);
    if (redLocAspect !== null) g.uniform1f(redLocAspect, aspect);
    tellMask(g, redLocDiscMask, redLocAside, mask, went);
    g.drawArrays(g.TRIANGLES, 0, 3);
  }

  function plainDraws(g) { g.disable(g.SCISSOR_TEST); g.disable(g.BLEND); g.disable(g.DEPTH_TEST); g.disable(g.CULL_FACE); g.bindVertexArray(vao); }
  /** The card as the painter had it, whose picture is w x h: it keeps account of its viewport, and counts on that no more after this. */
  function leave(g, w, h) {
    if (w > 0) g.viewport(0, 0, w, h);
    moved?.();
    g.activeTexture(g.TEXTURE0);
    g.bindBuffer(g.PIXEL_PACK_BUFFER, null); g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.bindVertexArray(null); g.useProgram(null);
  }

  /** What waits to be drawn into the strip, in one pass. */
  function drawRows(g, todo) {
    if (!todo.length) return;
    plainDraws(g);
    g.bindFramebuffer(g.FRAMEBUFFER, rows.fbo);
    for (const { k, at, pair, look } of todo) { if (look) lookAt(g, k, at, look.mask); if (pair) compare(g, k, at, pair); }
    todo.length = 0;
  }

  /** Where not each picture of a batch was looked at, it is its last one that is. */
  function lookAtLast({ each, todo, skipStats }) {
    if (!statsProg || skipStats) return;
    const last = each[each.length - 1];
    if (!last.looked) todo.push({ k: each.length - 1, at: last.at, look: { mask: last.discMask } });
    last.looked = true; last.beside = false;
  }

  function submitRedToPbo(g, meta, flush = true) {
    const slot = slots[(head + queued) % slots.length], last = meta.count - 1, { each } = meta;
    lookAtLast(meta);
    drawRows(g, meta.todo);
    g.bindFramebuffer(g.FRAMEBUFFER, rows.fbo);
    g.bindBuffer(g.PIXEL_PACK_BUFFER, slot.pbo);
    g.readPixels(0, 0, BLK_SIZE, CHANGE_ROWS * last + (each[last].isUhPlane ? CHANGE_ROWS : BLK_SIZE), g.RGBA, g.UNSIGNED_BYTE, 0);
    const first = each.findIndex((x) => x.looked);
    if (first >= 0) g.readPixels(0, LOOK_ROW + BLK_SIZE * first, BLK_SIZE, BLK_SIZE * (last + 1 - first), g.RGBA, g.UNSIGNED_BYTE, LOOKS_AT + LOOK_AT_BYTES * first);
    g.bindBuffer(g.PIXEL_PACK_BUFFER, null);
    slot.sync = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!slot.sync) { droppedComparisons += meta.count; return; }
    slot.meta = meta;
    queued++;
    redKickCount++;
    if (flush && typeof g.flush === 'function') g.flush();
  }

  function finishBatch(g, flush = batch.flush) {
    if (batch.count > 0 && batch.epoch === getEpoch()) {
      if (queued < slots.length) submitRedToPbo(g, { count: batch.count, each: batch.each, todo: batch.todo, skipStats: batch.skipStats, epoch: batch.epoch }, flush);
      else droppedComparisons += batch.count;
    }
    resetBatch();
  }

  function pollPendingPBOs() {
    if (!gpuReady || !glCtx) return;
    const g = glCtx;
    while (queued > 0) {
      const slot = slots[head], meta = slot.meta;
      const status = g.clientWaitSync(slot.sync, 0, 0);
      // Never let a newer reading start a refractory window ahead of this one.
      if (status === g.TIMEOUT_EXPIRED) break;
      g.deleteSync(slot.sync);
      slot.sync = slot.meta = null;
      head = (head + 1) % slots.length;
      queued--;
      if (status !== g.ALREADY_SIGNALED && status !== g.CONDITION_SATISFIED) {
        if (meta.epoch === getEpoch()) droppedComparisons += meta.count;
        continue;
      }
      g.bindBuffer(g.PIXEL_PACK_BUFFER, slot.pbo);
      g.getBufferSubData(g.PIXEL_PACK_BUFFER, 0, meta.each.some((x) => x.looked) ? combined : readBuf);
      g.bindBuffer(g.PIXEL_PACK_BUFFER, null);
      for (let k = 0; k < meta.count && meta.epoch === getEpoch(); k++) {
        const own = { ...meta.each[k], count: meta.count, index: k };
        onRedBytes(readBuf.subarray(CHANGE_BYTES * k, CHANGE_BYTES * (k + 1)), own, own.capturedAt);
        if (own.looked && meta.epoch === getEpoch()) onStatsBytes(statsReadBuf.subarray(LOOK_AT_BYTES * k, LOOK_AT_BYTES * (k + 1)), own.capturedAt, own);
      }
    }
  }

  function sampleFrame(srcTex, wPx, hPx, opts, nowT, activeHint) {
    const deferReadback = Boolean(opts.deferReadback);
    if (!deferReadback) pollPendingPBOs();
    if (!gpuReady || !glCtx || !srcTex || !(wPx > 0) || !(hPx > 0)) return;
    const g = glCtx;
    if (typeof g.isContextLost === 'function' && g.isContextLost()) { disposeGL(); return; }

    plainDraws(g);

    const at = writeAt, from = (at + small.length - 1) % small.length, currTarget = small[at], prevTarget = small[from];
    g.bindFramebuffer(g.FRAMEBUFFER, currTarget.fbo);
    g.viewport(0, 0, DS_SIZE, DS_SIZE);
    g.useProgram(dsProg);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, srcTex);
    g.uniform1i(dsLocSrc, 0);
    g.uniform2f(dsLocTexel, 1 / wPx, 1 / hPx);
    g.drawArrays(g.TRIANGLES, 0, 3);

    const curEpoch = getEpoch(), curPpt = getPpt();
    const curSpeed = Number.isFinite(opts.speedPx) ? Math.max(0, opts.speedPx) : 0, curFlowPx = Number.isFinite(opts.flowPx) ? Math.max(0, opts.flowPx) : curSpeed;
    const goes = goingOf(went, opts, { speedPx: curSpeed, flowPx: curFlowPx, wayPx: Number.isFinite(opts.wayPx) ? opts.wayPx : curSpeed, shuttering: Boolean(opts.shuttering), inkLaid: opts.inkLaid ?? 0, t: nowT, dtMs: opts.dtMs });
    const pair = pairOf(went, goes), by = carriedBy(went, goes);
    went = goes;
    const curZooming = Boolean(opts.zooming), curMoving = Boolean(opts.moving), curPaused = Boolean(opts.paused), curDiscMask = seenBehind(Array.isArray(opts.discMask) ? opts.discMask : null, goes.behind.slice(4));
    taken++;
    // (at: the small one that it is. picture: its number, where each is looked at. openPx: how long its smear is, and none has one that stands sharp. A flow is told a pace of 4 px at least, which is its own: by that a picture that stood
    // was as smeared as the first one of a slow hand, and the tenth of its light that the blur brings was a pop in every other slow drag of Riemann's sphere, until Sun 27 Dec 2026)
    const own = {
      at, capturedAt: nowT, speedPx: curSpeed, flowPx: curFlowPx, pair, zooming: curZooming, moving: curMoving, paused: curPaused, sliding: Boolean(opts.sliding), shuttering: goes.shuttering, openPx: goes.shuttering || goes.wayPx >= 0.5 ? Math.max(curSpeed, goes.heldPx) : 0, inkLaid: goes.inkLaid,
      causeHint: activeHint || 'visual-jump', ppt: curPpt, discMask: curDiscMask, isHyperbolicDisc: Boolean(opts.isHyperbolicDisc), isUhPlane: Boolean(opts.isUhPlane), isDeep: Boolean(opts.isDeep),
      evenSides: opts.evenSides || null, magnified: opts.magnified || 1,
      looked: Boolean(statsProg && opts.lookEach && !opts.skipStats), picture: opts.lookEach ? taken : undefined,
    };
    // Refreshing a stale baseline must not erase a short gesture made
    // before the idle gap, or measure a new change across the gap.
    if (batch.count && (opts.skipCompare || !deferReadback)) finishBatch(g);
    if (prevValid && !opts.skipCompare && (deferReadback ? batch.count >= TOGETHER : queued >= NORMAL_SLOTS)) {
      droppedComparisons++;
    } else if (prevValid && !opts.skipCompare) {
      const maxBatchFrames = Number.isFinite(opts.maxBatchFrames) ? Math.max(1, Math.min(TOGETHER, Math.round(opts.maxBatchFrames))) : 4;

      // (a phone looks at one picture in some seventy. But where no pair beside two of them is their like, as when a finger comes down, sets out or stops, and where
      // the page changes the quality, it looks at both: what a sharp picture and a blurred one differ in says little of a step of the light, and their light tells it.
      // `beside`: a look for that alone)
      if (statsProg && !opts.lookEach && (pair.uneven || activeHint)) {
        const last = batch.each[batch.count - 1];
        if (last && !last.looked) { batch.todo.push({ k: batch.count - 1, at: last.at, look: { mask: last.discMask } }); last.looked = last.beside = true; }
        own.looked = own.beside = true;
      }
      if (deferReadback && batch.count > 0 && (activeHint || batch.epoch !== curEpoch)) finishBatch(g);

      const curAspect = Number.isFinite(opts.aspect) && opts.aspect > 0 ? opts.aspect : wPx / Math.max(1, hPx);
      if (deferReadback) {
        if (!batch.count) batch.epoch = curEpoch;
        batch.count = batch.each.push(own);
        batch.capturedAt = nowT;
        batch.skipStats = Boolean(opts.skipStats);
        batch.flush = Boolean(opts.flushReadback) || opts.flushPbo !== false;
      }

      const job = { k: deferReadback ? batch.count - 1 : 0, at, pair: { from, by, aspect: curAspect, mask: curDiscMask, tall: own.isUhPlane }, look: own.looked ? { mask: own.discMask } : null };
      if (!deferReadback) {
        submitRedToPbo(g, { count: 1, each: [own], todo: [job], skipStats: Boolean(opts.skipStats), epoch: curEpoch });
      } else {
        batch.todo.push(job);
        batch.ready ||= (!opts.deferKick && (batch.count >= maxBatchFrames || Boolean(activeHint))) || Boolean(opts.flushReadback);
        if (batch.ready && queued < NORMAL_SLOTS) finishBatch(g);
        else if (batch.count >= TOGETHER) { lookAtLast(batch); drawRows(g, batch.todo); }   // (it takes no more, and the ring goes on)
        else if (batch.todo.length >= WAITING) drawRows(g, batch.todo);
      }

      const cadSlot = opts.cadenceSlot;
      if (Number.isInteger(cadSlot) && cadSlot >= 0 && cadSlot < CADENCE_BURST_LEN) {
        recordCadenceSample(g, currTarget.tex, prevTarget.tex, cadSlot, {
          // (by the step alone, as the limits of the rhythm were set)
          sx: goes.step[0], sy: goes.step[1], rotRad: goes.step[2], warpZoom: Math.exp(goes.step[3]), middleWent: goes.step.slice(4), curAspect, curDiscMask,
          epoch: curEpoch, capturedAt: nowT, dtMs: opts.dtMs, moving: curMoving, zooming: curZooming,
          paused: curPaused, speedPx: curSpeed, childActive: Boolean(opts.childActive), childBlend: opts.childBlend,
          steps: opts.steps, childSteps: opts.childSteps, source: opts.source || '', flush: Boolean(opts.cadenceFlush),
        });
      }
    }

    prevValid = true; writeAt = (at + 1) % small.length;
    pictureW = wPx; pictureH = hPx;
    leave(g, wPx, hPx);
  }

  // Lazily isolate the sparse UV table from the ordinary stats shader.
  // An unsupported probe must leave the other meters working.
  function makeTcInk(g) {
    if (typeof g.uniform4fv !== 'function') return null;
    try {
      if (!tcPending) {
        tcPending = stageProgramSpec(g, [QUAD_VS, TC_INK_FS, { label: 'fidelity-tc-ink' }]);
        tcPending.parallel = g.getExtension?.('KHR_parallel_shader_compile');
        // Let the driver work between samples before asking about the link.
        return undefined;
      }
      if (tcPending.parallel && (isAtFirstDraw() || !isLinked(g, tcPending))) return undefined;
      const { prog: program } = finalizeStagedProgram(g, tcPending);
      const points = g.getUniformLocation(program, 'uPoints[0]');
      const curr = g.getUniformLocation(program, 'uCurr');
      if (points != null && curr != null) { tcPending = null; return { program, points, curr }; }
    } catch { /* unavailable for this context */ }
    cleanupStagedPrograms(g, [tcPending]);
    tcPending = null;
    return null;
  }

  // Two looks at a fixed view, 32 rows of reference + three carried
  // points (bottom-up GL UVs), or a strip of adjacent renders. A strip
  // fills one viewport per frame but issues only one asynchronous read.
  // Queue independently of the pop comparisons. Never wait for a slot.
  function sampleDye(tex, wPx, hPx, request) {
    const g = glCtx;
    if (!gpuReady || !statsTarget || dyeScale == null || !tex) return false;
    const { index, sequence, tcPoints } = request;
    const sparse = tcPoints !== undefined;
    if (sparse) {
      if (sequence || !(tcPoints instanceof Float32Array) || tcPoints.length !== TC_ROWS * BLK_SIZE * 2
        || typeof request.receive !== 'function' || !(wPx > 0 && hPx > 0)) return false;
      if (tcInk === undefined) tcInk = makeTcInk(g);
      if (!tcInk || !mayLook(g, TC_INK_FS)) return false;
    } else if (!sequence && request.pitch > 0 && tcInk === undefined && !tcPending) {
      // A fixed Jets view already measures a pair of patches. Start the
      // optional Time + Color link here so changing an offset needs no
      // new shader. Only the first actual sparse sample queries the link.
      tcInk = makeTcInk(g);
    }
    const read = !sequence || index + 1 === PICTURE_COUNT;
    if (sequence) {
      if (index === 0) strip = { sequence, epoch: getEpoch(), next: 0 };
      if (strip?.sequence !== sequence || strip.next !== index || strip.epoch !== getEpoch()) return false;
      strip.next++;
      if (read) strip = null;
    }
    let s;
    if (read) {
      // A pending dye pair or delayed Time + Color sample must not
      // evict the ninth frame of a scene burst. Reserve a single PBO
      // for bursts and two small ones per paired measurement. Poll all
      // fences in submission order and drop work if its own pool is full.
      const kind = sequence ? 'scene' : sparse ? 'tc' : 'dye';
      s = dyeSlots.find(x => x.kind === kind && !x.sync);
      if (!s) {
        if (dyeSlots.filter(x => x.kind === kind).length >= (sequence ? 1 : 2)) return false;
        const bytes = sequence ? SAMPLE_BYTES : sparse ? TC_ROWS * BLK_SIZE * 4 : LOOK_BYTES;
        const pbo = allocPbo(g, bytes);
        if (!pbo) return false;
        dyeSlots.push(s = { pbo, kind });
      }
    }
    const start = sequence ? BLK_SIZE + DYE_ROWS : BLK_SIZE;
    const y = sequence ? start + index * PICTURE_ROWS : start;
    // Only the last draw can append strips. Keep one asynchronous read
    // and never return rows left over from a previous zoomed burst.
    const width = sequence ? PICTURE_WIDTH : BLK_SIZE;
    const tail = sequence && read && request.bandLength ? bandRows(request.bandLength) : 0;
    const rows = sequence ? PICTURE_ROWS + tail : sparse ? TC_ROWS : DYE_ROWS;
    g.disable(g.SCISSOR_TEST); g.disable(g.BLEND); g.disable(g.DEPTH_TEST); g.disable(g.CULL_FACE);
    g.bindFramebuffer(g.FRAMEBUFFER, statsTarget.fbo);
    g.viewport(0, y, width, rows);
    g.useProgram(sparse ? tcInk.program : statsProg);
    g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, tex);
    g.uniform1i(sparse ? tcInk.curr : statsLocCurr, 0);
    if (!sparse && statsLocRow !== null) g.uniform1f(statsLocRow, 0);
    // (request.mask: where the picture stands, that is looked at)
    if (!sparse && dyeStand != null) { const [across, down] = asideOf(request.mask); g.uniform2f(dyeStand, across, 0 - down); }
    if (sparse) {
      g.uniform4fv(tcInk.points, tcPoints);
    } else if (sequence) {
      const side = Math.min(wPx, hPx) * 0.9;
      g.uniform4f(dyeScale, -1 - (request.tile ?? 0), y, side / wPx, side / hPx);
    } else {
      const { w, h, pitch } = request, spacing = Math.min(w, h) * 0.18;
      g.uniform4f(dyeScale, pitch / w, pitch / h, spacing / w, spacing / h);
    }
    g.bindVertexArray(vao);
    g.drawArrays(g.TRIANGLES, 0, 3);
    if (read) {
      g.bindBuffer(g.PIXEL_PACK_BUFFER, s.pbo);
      const height = sequence ? PICTURE_COUNT * PICTURE_ROWS + tail : rows;
      g.readPixels(0, start, width, height, g.RGBA, g.UNSIGNED_BYTE, 0);
      s.sync = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0);
      s.size = height * width * 4;
      s.sparse = sparse;
      g.bindBuffer(g.PIXEL_PACK_BUFFER, null);
    }
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.viewport(0, 0, wPx, hPx); g.bindVertexArray(null); g.useProgram(null);
    if (sparse) lookedWith(g, TC_INK_FS);
    if (!read || !s.sync) return false;
    if (request.flush && typeof g.flush === 'function') g.flush();
    s.receive = request.receive; s.epoch = getEpoch();
    dyePending.push(s);
    return true;
  }

  // Sample small sub-pixel-exact patches directly from the composited default
  // backbuffer (READ_FRAMEBUFFER = null) into a 32x4 RGBA8 scratch target so
  // post-bloom brightness oscillations remain visible without reading full frames.
  function sampleBackbuffer(wPx, hPx, request) {
    const g = glCtx;
    if (!gpuReady || !g || !request || !Array.isArray(request.boxes) || !request.boxes.length
      || typeof request.receive !== 'function' || !(wPx > 0 && hPx > 0)) return false;
    if (typeof g.copyTexSubImage2D !== 'function' || g.READ_FRAMEBUFFER == null) return false;
    if (g.drawingBufferWidth > 0 && g.drawingBufferHeight > 0
      && (wPx !== g.drawingBufferWidth || hPx !== g.drawingBufferHeight)) return false;
    if (!bbTarget) {
      const prevDraw = safeGetParam(g, g.DRAW_FRAMEBUFFER_BINDING);
      const prevBindTex = safeGetParam(g, g.TEXTURE_BINDING_2D);
      bbTarget = makeTexFbo(g, 32, 4);
      if (prevDraw !== undefined) g.bindFramebuffer(g.DRAW_FRAMEBUFFER, prevDraw);
      if (prevBindTex !== undefined) g.bindTexture(g.TEXTURE_2D, prevBindTex);
      if (!bbTarget) return false;
    }
    let s = dyeSlots.find(x => x.kind === 'bb' && !x.sync);
    if (!s) {
      if (dyeSlots.filter(x => x.kind === 'bb').length >= 4) return false;
      const pbo = allocPbo(g, 32 * 4 * 4);
      if (!pbo) return false;
      dyeSlots.push(s = { pbo, kind: 'bb' });
    }
    const prevReadFbo = safeGetParam(g, g.READ_FRAMEBUFFER_BINDING);
    const prevTex = safeGetParam(g, g.TEXTURE_BINDING_2D);
    const prevPbo = safeGetParam(g, g.PIXEL_PACK_BUFFER_BINDING);
    g.bindFramebuffer(g.READ_FRAMEBUFFER, null);
    g.bindTexture(g.TEXTURE_2D, bbTarget.tex);
    for (let i = 0; i < request.boxes.length; i++) {
      const b = request.boxes[i];
      if (!b || !(b.w > 0) || !(b.h > 0)) continue;
      if (b.sx < 0 || b.sy < 0 || b.sx + b.w > wPx || b.sy + b.h > hPx) continue;
      if (b.dx < 0 || b.dy < 0 || b.dx + b.w > 32 || b.dy + b.h > 4) continue;
      g.copyTexSubImage2D(g.TEXTURE_2D, 0, b.dx, b.dy, b.sx, b.sy, b.w, b.h);
    }
    g.bindFramebuffer(g.READ_FRAMEBUFFER, bbTarget.fbo);
    g.bindBuffer(g.PIXEL_PACK_BUFFER, s.pbo);
    g.readPixels(0, 0, 32, 4, g.RGBA, g.UNSIGNED_BYTE, 0);
    s.sync = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0);
    s.size = 512;
    s.sparse = true;
    g.bindBuffer(g.PIXEL_PACK_BUFFER, prevPbo !== undefined ? prevPbo : null);
    g.bindFramebuffer(g.READ_FRAMEBUFFER, prevReadFbo !== undefined ? prevReadFbo : null);
    if (prevTex !== undefined) g.bindTexture(g.TEXTURE_2D, prevTex);
    if (!s.sync) return false;
    if (request.flush && typeof g.flush === 'function') g.flush();
    s.receive = request.receive;
    s.epoch = getEpoch();
    dyePending.push(s);
    return true;
  }

  function ensureCadence(g) {
    if (cadenceFailed) return false;
    if (cadenceProg && cadenceTarget) return mayLook(g, CADENCE_FS);
    const prevFbo = safeGetParam(g, g.FRAMEBUFFER_BINDING);
    const prevTex = safeGetParam(g, g.TEXTURE_BINDING_2D);
    try {
      if (!cadenceProg) {
        // Begun by the first burst, and taken by the first that finds it linked: those between are not read. Asked for at
        // once, the running picture stood until it was, 16 to 260 ms, a second after the page's first (his ask of Wed 23
        // Dec 2026: "drops in frames, hitches").
        cadencePrograms ??= stageProgramSpecs(g, [[QUAD_VS, CADENCE_FS, { label: 'fidelity-cadence' }]]);
        const made = isAtFirstDraw() ? null : finalizeReadyBatch(g, cadencePrograms, g.getExtension?.('KHR_parallel_shader_compile'));
        if (!made) return false;
        cadencePrograms = null;
        cadenceProg = made[0].prog;
        cadLocCurr = g.getUniformLocation(cadenceProg, 'uCurr');
        cadLocPrev = g.getUniformLocation(cadenceProg, 'uPrev');
        cadLocShift = g.getUniformLocation(cadenceProg, 'uShiftUv');
        cadLocZoom = g.getUniformLocation(cadenceProg, 'uZoomRatio');
        cadLocDiscMask = g.getUniformLocation(cadenceProg, 'uDiscMask');
        cadLocAside = g.getUniformLocation(cadenceProg, 'uAside');
        cadLocRot = g.getUniformLocation(cadenceProg, 'uRotRad');
        cadLocAspect = g.getUniformLocation(cadenceProg, 'uAspect');
      }
      if (!cadenceTarget) cadenceTarget = makeTexFbo(g, CADENCE_BURST_LEN, 1);
      if (!cadenceTarget) { cadenceFailed = true; return false; }
      return mayLook(g, CADENCE_FS);
    } catch {
      cleanupStagedPrograms(g, cadencePrograms);
      cadencePrograms = null; cadenceFailed = true;
      return false;
    } finally {
      if (prevFbo !== undefined) g.bindFramebuffer(g.FRAMEBUFFER, prevFbo);
      if (prevTex !== undefined) g.bindTexture(g.TEXTURE_2D, prevTex);
    }
  }

  function recordCadenceSample(g, currTex, prevTex, slotIdx, info) {
    if (!ensureCadence(g)) return false;
    if (slotIdx === 0 || cadenceEpoch !== info.epoch) {
      cadenceMeta = [];
      cadenceEpoch = info.epoch;
    }
    if (slotIdx !== cadenceMeta.length) {
      cadenceMeta = [];
      return false;
    }
    g.bindFramebuffer(g.FRAMEBUFFER, cadenceTarget.fbo);
    g.viewport(slotIdx, 0, 1, 1);
    g.useProgram(cadenceProg);
    g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, currTex);
    if (cadLocCurr !== null) g.uniform1i(cadLocCurr, 0);
    g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, prevTex);
    if (cadLocPrev !== null) g.uniform1i(cadLocPrev, 1);
    if (cadLocShift !== null) g.uniform2f(cadLocShift, info.sx, info.sy);
    if (cadLocZoom !== null) g.uniform1f(cadLocZoom, info.warpZoom);
    if (cadLocRot !== null) g.uniform1f(cadLocRot, info.rotRad);
    if (cadLocAspect !== null) g.uniform1f(cadLocAspect, info.curAspect);
    tellMask(g, cadLocDiscMask, cadLocAside, info.curDiscMask, info.middleWent);
    g.drawArrays(g.TRIANGLES, 0, 3);
    lookedWith(g, CADENCE_FS);
    cadenceMeta.push({
      t: info.capturedAt, dtMs: info.dtMs, moving: info.moving, zooming: info.zooming, paused: info.paused,
      speedPx: info.speedPx, childActive: info.childActive, childBlend: info.childBlend,
      steps: info.steps, childSteps: info.childSteps, source: info.source,
    });
    const submit = slotIdx === CADENCE_BURST_LEN - 1 || info.flush;
    if (!submit) return true;
    const count = cadenceMeta.length;
    const metaCopy = cadenceMeta.slice();
    cadenceMeta.length = 0;
    let s = cadenceSlots.find((x) => !x.sync);
    if (!s) {
      if (cadenceSlots.length >= 2) return false;
      const pbo = allocPbo(g, Math.max(64, CADENCE_BURST_LEN * 4));
      if (!pbo) return false;
      cadenceSlots.push(s = { pbo, sync: null, count: 0, meta: null, epoch: 0, capturedAt: 0 });
    }
    g.bindBuffer(g.PIXEL_PACK_BUFFER, s.pbo);
    g.readPixels(0, 0, count, 1, g.RGBA, g.UNSIGNED_BYTE, 0);
    s.sync = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0);
    g.bindBuffer(g.PIXEL_PACK_BUFFER, null);
    if (!s.sync) return false;
    s.count = count; s.meta = metaCopy; s.epoch = info.epoch; s.capturedAt = info.capturedAt;
    cadencePending.push(s);
    if (info.flush && typeof g.flush === 'function') g.flush();
    return true;
  }

  function pollCadence() {
    const g = glCtx;
    while (cadencePending.length) {
      const s = cadencePending[0], status = g.clientWaitSync(s.sync, 0, 0);
      if (status === g.TIMEOUT_EXPIRED) return;
      cadencePending.shift(); g.deleteSync(s.sync); s.sync = null;
      const meta = s.meta, count = s.count, epoch = s.epoch, capturedAt = s.capturedAt;
      s.meta = null;
      if (epoch !== getEpoch() || (status !== g.ALREADY_SIGNALED && status !== g.CONDITION_SATISFIED)) continue;
      g.bindBuffer(g.PIXEL_PACK_BUFFER, s.pbo);
      const bytes = new Uint8Array(count * 4);
      g.getBufferSubData(g.PIXEL_PACK_BUFFER, 0, bytes);
      g.bindBuffer(g.PIXEL_PACK_BUFFER, null);
      onCadenceBytes(bytes, meta, capturedAt);
    }
  }

  function pollDye() {
    const g = glCtx;
    while (dyePending.length) {
      const s = dyePending[0], status = g.clientWaitSync(s.sync, 0, 0);
      if (status === g.TIMEOUT_EXPIRED) return;
      dyePending.shift(); g.deleteSync(s.sync); s.sync = null;
      const receive = s.receive;
      s.receive = null;
      if (s.epoch !== getEpoch() || (status !== g.ALREADY_SIGNALED && status !== g.CONDITION_SATISFIED)) continue;
      g.bindBuffer(g.PIXEL_PACK_BUFFER, s.pbo);
      // The delayed symmetry comparison can keep its 512 bytes across polls.
      const bytes = s.sparse ? new Uint8Array(s.size) : (dyeBytes ??= new Uint8Array(SAMPLE_BYTES)).subarray(0, s.size);
      g.getBufferSubData(g.PIXEL_PACK_BUFFER, 0, bytes);
      g.bindBuffer(g.PIXEL_PACK_BUFFER, null);
      receive(bytes);
    }
  }

  function pollReadback(t, opts = {}) {
    pollPendingPBOs();
    if (gpuReady && dyePending.length) pollDye();
    if (gpuReady && cadencePending.length) pollCadence();
    if (gpuReady && glCtx && batch.count > 0 && queued < NORMAL_SLOTS
      && (batch.ready || opts.flush || (opts.flushStale && t - batch.capturedAt >= 32))) {
      const g = glCtx;
      if (!(typeof g.isContextLost === 'function' && g.isContextLost())) {
        finishBatch(g, opts.flush || batch.flush);
        leave(g, pictureW, pictureH);
      }
    }
  }

  return {
    attachGL, detachGL() { failedGl = null; ahead?.made.forget(); ahead = null; disposeGL(); }, disposeGL, sampleFrame, pollReadback,
    onSuppress(epoch) { prevValid = false; resetBatch(epoch); cadenceMeta.length = 0; cadenceEpoch = epoch; },
    clearBatch() { resetBatch(getEpoch()); },
    isGpuReady: () => gpuReady, sampleDye, sampleBackbuffer,
    getKickCount: () => redKickCount,
    getDroppedComparisons: () => droppedComparisons,
    hasPendingReadback: () => queued > 0 || batch.count > 0 || dyePending.length > 0 || cadencePending.length > 0,
    hasPendingPbo: () => queued > 0 || dyePending.length > 0 || cadencePending.length > 0,
  };
}
