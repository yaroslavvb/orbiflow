// zipview.js — Interactive "Zip it up" patch-assembly player inside the Surface stage using Classification of Surfaces.

import { fromWords, zip, zips, isDone, countsOf } from './vendor/zipper/zipper/engine.js';
import { buildScene, nextLooks, polyLook, ballLook, fits, ballOf, slots, rimKeys, holeRadius, usedSites } from './vendor/zipper/zipper/view.js';
import { arrived, cornerOf } from './vendor/zipper/zipper/lie.js';
import { phasesOf } from './vendor/zipper/zipper/moves.js';
import { createStage } from './vendor/zipper/stage.js';
import { THEME, setDark } from './vendor/zipper/theme.js';
import { Scene } from './vendor/zipper/geo/scene.js';
import { angleOf, flatSite } from './vendor/zipper/geo/sites.js';
import { add, norm, scale, smooth } from './vendor/zipper/geo/vec.js';
import { addCornerPoly } from './vendor/zipper/zipper/parts.js';
import { wordLines } from './vendor/zipper/zipper/draw.js';
import { sayStart, sayZip, sayDone, whatOf } from './zipword.js';
import { piecesOf, layoutOf, centreOf, sayPieces, sayJoin, whatJoin } from './zippieces.js';
import { requestFrame, cancelFrame } from './ahead.js';
import { pictureDue } from './loop.js';
import { enhanceRange } from './vendor/folding/timeline.js';
import { holdOf, zipAt, thumbOf, phaseAt, partAt } from './ziprail.js';
import { wheelSlide, railTrack } from './wheel-slide.js';
import { PROGRAMS_WITHIN_MS, fade, inTurns, placeGuestMarks } from './guesthelp.js';
import { createPatchHand } from './zipview-hand.js';
import { pageShutter } from './api.js';
import { defineFlag, flag } from './flags.js';
import { crossFilm, isCrossDisc } from './zip-unfold.js';
import { addSpike, coneRing, coneDir, spikeDims, dirBetween, roomFor, MARK_BEYOND } from './zipspike.js';
import { handlesOf } from './zip-room.js';
import { leastFrame } from './vendor/zipper/render3d-camera.js';
import { addCrown, signsOf, turnAside } from './zipcrown.js';
import { crossShown } from './unfold-look.js';

// One press of the key plays every step that is left, one after another, with a moment's rest after each; a press on
// the way stops it where it is, and the next press goes on from there. His note of Mon 14 Dec 2026, 15:12, on the two
// guests of the Surface: "a selector in the unfold, which can select between the zip proof and the unfolding, and it
// will reuse the play bar. Also, I don't need the reverse play button, just the forward"; and of Unfold's key, Thu 10
// Dec, 17:29: "Make it so that it's just a single press ... it should happen autonomously". With the flag off the key
// plays one step a press, as it did (`opt=zip.through:0`).
defineFlag('zip.through', true, { desc: 'One press of Zip it up\'s key plays every step that is left, with a rest after each; off: one step a press' });
// A zip that Unfold shows made another way is played as Unfold plays it, on the unfolding's own sheet (zip-unfold.js):
// the crosscap of ×. His note of Mon 14 Dec 2026, 10:15: "for X, the projective plane, there's a very nice unfolding
// where it shows how the cross cup is created. And the zip proof uses a different motion, so I want to reuse the
// unfolding motion; it looks nicer". With the flag off it is the zipper's own motion, as it was (`opt=zip.unfold:0`).
defineFlag('zip.unfold', true, { desc: 'Zip it up plays the unfolding\'s own motion where Unfold shows the same thing made (the crosscap of ×); off: the zipper\'s own' });
/** So far from the strip of keys, from the window's edge and from the page's panel a handle stays, px: as far as the strip is from the pane's foot. */
const GAP = 8;
/** The rest after a step, before the next begins by itself, ms. A zip's own motion ends in a rest (moves.js); the pieces' coming together does not. */
export const STEP_REST_MS = 450;

const rgbOf = (hex) => { const h = String(hex || '').replace('#', ''), v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h; const n = parseInt(v, 16); return Number.isFinite(n) && v.length === 6 ? [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255] : [0.4, 0.4, 0.45]; };

/** The zips of a patch, one after another: [{ id, before, after, info }] (engine.js). One that the twelve-site ball has no room for ends them (tooBig). */
function zipsOf(patch) {
  const list = [];
  let before = fromWords(patch.words);
  for (const id of patch.order) {
    if (!zips(before).has(id)) break;
    const { state: after, info } = zip(before, id);
    if (!fits(after.comps[info.to])) return { list, tooBig: true };
    list.push({ id, before, after, info });
    before = after;
  }
  return { list, tooBig: false };
}
/**
 * All the steps of a patch, worked out at once (pure bookkeeping, no drawing):
 *   hist[k]   { state, looks } after k zips
 *   steps[k]  what takes hist[k] to hist[k + 1]: { id, before, looks0, after, looksAfter, info, next, stand, points }
 *             next: the pair zipped after it, or null; stand: where the cone point that it makes stands then, round the site that the patch's rim is at:
 *             { a, far }, the direction and how far, as an angle of the ball; null if it makes none; points(site): the tips of all the cone points
 *             there are then, on a ball whose site 0 is that one, in its radii from its middle
 */
export function stepsOf(patch) {
  const { list, tooBig } = zipsOf(patch), state0 = fromWords(patch.words), ring = coneRing(patch);
  const standOf = (z, look, comp) => {
    if (z.kind !== 'cone' && z.kind !== 'cusp') return null;
    const { site } = ballOf(slots(1).list[0], 20, ballLook(look, comp)).sites[0], d = coneDir(site, ring, z.index, z.of);
    return { a: angleOf(site, d), far: ring.psi };
  };
  const hist = [{ state: state0, looks: state0.comps.map(() => polyLook()) }];
  const steps = list.map((z, k) => {
    // (where each thing sits next, and then how what is left over lies there once it has come: lie.js)
    const looks0 = hist[k].looks, stand = standOf(patch.zips.get(z.id), looks0[0], z.before.comps[0]), next = list[k + 1]?.id ?? null;
    const made = list.slice(0, k + 1).map(({ id }) => patch.zips.get(id)).filter((q) => q.kind === 'cone' || q.kind === 'cusp'), points = (site) => made.map((q) => scale(coneDir(site, ring, q.index, q.of), 1 + spikeDims(q.kind === 'cusp' ? Infinity : q.order, 1, ring.k).h));
    const step = { ...z, looks0, looksAfter: nextLooks(looks0, z.before, z.info, z.after), next, stand, points }, looksAfter = [arrived(step)];
    hist.push({ state: z.after, looks: looksAfter });
    return { ...step, looksAfter };
  });
  turnMirrors(patch, hist, ring);
  const last = hist[hist.length - 1].state;
  return { hist, steps, tooBig, done: isDone(last), counts: last.comps.map(countsOf) };
}

/** A rim that is a mirror with corners, as zipcrown.js takes it: { id: its seam's, stretches, corners }; null: any other rim, or one on which something is still to be zipped. */
function mirrorOf(patch, rim) {
  const z = rim.some((e) => e.s) ? null : [...patch.zips.values()].find((q) => q.first === rim[0].id);
  return z && z.tips.length ? { id: z.id, stretches: rim.length, corners: z.tips } : null;
}
/** The mirrors with corners on the ball of a picture of hist: [{ mirror, look, key: its rim's in it, sites: the ball's, here: which of them is its own; site, r, turn: its hole, as zipcrown.js takes it }]. */
function mirrorsOn(patch, { state: { comps: [comp] }, looks: [look] }) {
  if (look.kind !== 'ball') return [];
  const keys = rimKeys(comp), { sites } = ballOf(slots(1).list[0], 20, look);
  return comp.rims.flatMap((rim, i) => {
    const mirror = mirrorOf(patch, rim), key = keys[i], here = look.rims.get(key);
    return mirror ? [{ mirror, look, key, sites, here, site: sites[here].site, r: holeRadius(rim.length), turn: look.turns.get(key) || 0 }] : [];
  });
}
/**
 * The mirrors with corners are turned about their holes, one after another, so that their corners look where nothing else is, in the first picture that has them
 * and in every later one (zipcrown.js, turnAside). Unturned, one corner of each looked back at where its seam came from: on 3∗4 it lay on the cone point, and on
 * ∗23∗45 the points of the two mirrors ran through each other.
 */
function turnMirrors(patch, hist, ring) {
  const points = [...patch.zips.values()].filter((z) => z.kind === 'cone' || z.kind === 'cusp'), pictures = hist.map((h) => mirrorsOn(patch, h)), turned = new Set();
  /** The directions in which all else stands beside the mirror m: cone points, holes, crosscaps, of a handle its two feet and its arch between them. */
  const beside = ({ look, sites, here }) => {
    const at = (s) => sites[s].site.n;
    return [...points.map((z) => coneDir(sites[0].site, ring, z.index, z.of)), ...[...usedSites(look)].filter((s) => s !== here).map(at), ...look.tubes.map((t) => norm(add(at(t.a), at(t.b))))];
  };
  for (const { mirror } of pictures.at(-1)) {
    const own = [], seen = [];
    for (const all of pictures) for (const m of all) if (m.mirror.id === mirror.id) {
      // (and the corners of the mirrors that have been turned already)
      own.push(m); seen.push({ ...m, stand: [...beside(m), ...all.filter((o) => turned.has(o.mirror.id)).flatMap((o) => signsOf(o.mirror, o).map((q) => q.dir))] });
    }
    const by = turnAside(mirror, seen);
    for (const m of own) { m.turn += by; m.look.turns.set(m.key, m.turn); }
    turned.add(mirror.id);
  }
}

/** How many steps the view has for a patch: those that bring its pieces together, then its zips. One at the least: the seam of a mirror that is alone, as on ∗237 (zipword.js, patchOf). */
export function stepCountOf(patch) {
  const pcs = piecesOf(patch);
  return (pcs ? pcs.steps.length : 0) + zipsOf(patch).list.length;
}

export { phasesOf };

/**
 * createZipView(els, opts) -> { open, close, isOpen, pos, go, play, pause, toggle, to, settle, resetView, theme, blurInfo, state }
 *   els    { root, host, stageEl, canvas, labels, cap, nav, next, nextDot, scrub, range, ticks, count, key, under }
 *          root: the layer in the Surface's box; host: the box; stageEl: what holds the canvas and its labels;
 *          next: the strip's one key, which plays the steps and stops them; key: the key on the Surface that opens
 *          and shuts the view; under: the Surface's own canvas and labels, which give way while the view is up
 *   opts   { isDark(), onChange(), onFrame(at), onStill(at), onIdle() }: is the page dark now; something of the view changed; and the
 *          hooks of the page's counter of frames: a frame of motion was drawn at the frame time `at`, the frame clock came
 *          and nothing had moved, the motion is over; figurePlace: where the Surface's figure stands in its pane, onTurn(): a hand turns the patch (zipview-hand.js)
 */
export function createZipView(els, { isDark = () => false, figurePlace = undefined, onChange = () => {}, onFrame = null, onStill = null, onIdle = null, onTurn = undefined } = {}) {
  // (pos: the steps that are done; part, 0 .. 1: how far the next one has come, where a hand or a key has left it)
  let stage = null, patch = null, all = null, pos = 0, part = 0, busy = null, open = false, closing = false, picks = [], name = '', back = null, plays = 0, endFade = null;
  let markLayer = null, activeMarks = null, activeCones = null;   // (activeCones: the spikes on the stage now, for the checks)
  // (the cone points of the patch: the ring they stand on and how large their spikes are, the colours of their tips
  //  for the renderer, and the points themselves, each with how far its mark's far side is from its ball's middle,
  //  in ball radii: zipspike.js)
  let ring = coneRing(null), tips = [], points = [];
  let eye = null, near = 0, handles = [];                    // (the eye's frame on the ball: ballFrame, fitEye; the radius it has where no handle asks for more; and those: zip-room.js)
  const markEls = [];
  // (auto: the key's play is on, step after step; restTimer: the rest between two of its steps is running)
  let auto = false, restTimer = 0;
  // (making: what the patch's first picture still waits for (comeUp), under the Surface's own figure; goesOn: the key's play then begins;  gone: that figure has given way to it, and is out of sight)
  let making = null, goesOn = false, gone = false;
  /** How much of the patch is seen, 0 to 1. */
  const patchSeen = () => (!els.stageEl || els.stageEl.style.opacity === '' ? 1 : Number(els.stageEl.style.opacity));
  /** A hand asks for the patch: what is still being made for it is waited for. Is there one? */
  const up = () => { making?.now(); return open && !!all; };
  /** How long one picture takes to give way to the other in the box, ms. */
  const SWAP_MS = 180;
  const capturedPhases = new WeakMap();
  let preCapTimer = 0;
  const hand = createPatchHand(els, { stageNow: () => stage, isOpen: () => open, isBusy: () => !!busy, figurePlace }, { onFrame, onStill, onIdle, onTurn });
  const { stopSpin, zoomPatch, watchView } = hand;
  // The pieces the patch opens in (null: a patch with one feature), where they lie, and how many presses bring them
  // together. pos counts those presses first and then the patch's own zips: pos - T of them are done.
  let pcs = null, lay = null, T = 0;
  const N = () => (all ? T + all.steps.length : 0);
  const at = () => pos + part;
  const place = (x) => { const q = Math.max(0, Math.min(N(), Number(x) || 0)), k = Math.floor(q + 1e-6); pos = k; part = q - k > 1e-6 ? q - k : 0; };
  const colorOf = (id) => { const z = patch && patch.zips.get(id); return z ? z.rgb : [0.4, 0.4, 0.45]; };
  const nextId = () => (all && pos >= T && pos - T < all.steps.length ? all.steps[pos - T].id : null);
  /** What stands on a hole of the ball beside its rim: the crown of a mirror with corners. The scene keeps its crowns, for their signs and for the checks. */
  function crownOn(scene, rim, hole) {
    const mirror = mirrorOf(patch, rim);
    if (!mirror) return null;
    const crown = addCrown(scene, { ...hole, ...mirror, corners: mirror.corners.map((c) => ({ ...c, rgb: rgbOf(c.color) })) });
    (scene.crowns ||= []).push({ id: mirror.id, crown });
    return crown;
  }
  /** The corners that stand in a scene: [{ id, point, grow }]. */
  const cornersOf = (scene) => (scene.crowns || []).flatMap(({ id, crown }) => crown.points.map((point, i) => ({ id: `${id}.${i}`, point, grow: crown.grow })));
  /** Their signs, each beyond its point. */
  const cornerMarks = (scene) => cornersOf(scene).map(({ id, point, grow }) => ({ id, kind: 'corner', order: point.order, color: point.color, p: point.sign(), alpha: grow(), xray: 0.3 }));
  /**
   * The unfolding's own motion for the patch's zip e, where Unfold shows the same thing made (zip-unfold.js), with
   * the picture it ends on; null: the zipper's own (moves.js).
   */
  const films = new WeakMap();
  function filmOf(e) {
    const s = all && e >= 0 ? all.steps[e] : null;
    if (!s || !flag('zip.unfold')) return null;
    if (!films.has(s)) films.set(s, isCrossDisc(s) ? crossFilm({ id: s.id, sense: s.before.comps[0].rims[0][0].s, color: () => colorOf(s.id), flat: FLAT, ball: slots(1).frame.radius }) : null);
    return films.get(s);
  }
  // (the frame of one flat patch of radius 1: view.js's slot for one piece, and the 0.8 it has for flat pictures)
  const FLAT = slots(1).frame.radius * 0.8;

  function syncTheme() {
    if (!stage) return;
    setDark(!!isDark());
    stage.R.setStyle({ front: THEME.front, back: THEME.back, opacity: THEME.opacity, background: null, palette: tips.map((rgb) => ({ front: rgb, back: rgb })) });
  }
  function ensureMarkLayer() {
    if (markLayer || typeof document === 'undefined') return;
    const host = els.stageEl || (els.canvas && els.canvas.parentElement);
    if (!host) return;
    markLayer = document.createElement('div');
    markLayer.className = 'labels zip-marks';
    markLayer.setAttribute('aria-hidden', 'true');
    host.appendChild(markLayer);
  }
  /** ahead: for a picture that is exposed, before it is drawn (guesthelp.js, placeGuestMarks). */
  function placeMarks(ahead = false) {
    if (!markLayer) return;
    placeGuestMarks(markLayer, markEls, activeMarks ? activeMarks() : [], {
      R: stage ? stage.R : null, ahead,
      cls: 'zip-mark',
      checkHidden: true,
      hideBehind: false,
    });
  }
  function ensureStage() {
    if (stage) return;
    stage = createStage(els.canvas, els.labels, () => open || closing);
    ensureMarkLayer();
    // (a turn or a zoom of the patch by hand is exposed over each frame's step, while the page's shutter is on; a
    //  key's whole step and the first view are jumps, drawn sharp; a step of the zipping changes the shape, and is
    //  drawn sharp too: render3d.js, "The shutter")
    stage.R.setShutter(pageShutter);
    stage.R.setTurn(pictureDue);
    stage.R.onDraw(() => { if (open || closing) placeMarks(); });
    stage.R.onExpose(() => { if (open || closing) placeMarks(true); });
    stage.R.onRoom(refit);
    // (the stage follows the device's light or dark setting by itself; the page may be set the other way: say so after it)
    const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    if (mq && mq.addEventListener) mq.addEventListener('change', () => { syncTheme(); if (open && !busy) show(false); });
    syncTheme();
    hand.listen();
  }
  /** Run one animation phase on ahead.js requestFrame(), in the frames that are pictures, passing their exact timestamp `t` to step(u, t). */
  function animatePhase(seconds, step, done) {
    if (!stage || stage.R.reducedMotion || !(seconds > 0)) {
      step(1, NaN);
      if (stage) stage.refresh();
      if (done) done();
      return () => {};
    }
    let t0 = -1, id = 0, stopped = false;
    const durMs = 1000 * seconds;
    const tick = (t) => {
      id = 0;
      if (stopped) return;
      if (!pictureDue(t)) { id = requestFrame(tick); return; }
      if (t0 < 0) t0 = t - 1000 / 60;
      const u = Math.max(0, Math.min(1, (t - t0) / durMs));
      step(u, t);
      stage.refresh();
      if (u < 1) id = requestFrame(tick);
      else if (done) done();
    };
    id = requestFrame(tick);
    return () => { stopped = true; if (id) { cancelFrame(id); id = 0; } };
  }

  /**
   * The cone points (and cusps) zipped among the first k steps, on the ball that `looks` draws. A cone point is where
   * its seam ended; the tidy picture keeps no seam, so the points stand in a ring about the place where the patch's
   * rim was when they were zipped (site 0 of the ball: the rim stays there while the points are zipped), in the
   * patch's order. They ride the ball: it is turned anew whenever what stands on it changes. Each is a spike in the
   * shape the Surface's own figure gives a cone point, its mark beyond the tip (zipspike.js): his note of Fri 18 Dec
   * 2026, 13:33, "I want the endpoints to be more pointed, like in the original visualization of the shape."
   */
  const coneSite = (looks) => { const slot = slots(looks.length).list[0]; return { slot, site: ballOf(slot, 20, looks[0]).sites[0].site }; };
  /** A cone point as it stands on that ball: its place, its order (a cusp: without end) and the tint of its tip. */
  const coneAt = (z, { slot, site }) => ({ id: z.id, kind: z.kind, order: z.order, spike: z.kind === 'cusp' ? Infinity : z.order, color: z.color, c: slot.center, R: slot.R, dir: coneDir(site, ring, z.index, z.of), tint: z.tip || 0 });
  function conesFor(k, looks) {
    if (!all || !looks.length || looks[0].kind !== 'ball') return [];
    const pts = [];
    for (let i = 0; i < k && i < all.steps.length; i++) { const z = patch.zips.get(all.steps[i].id); if (z.kind === 'cone' || z.kind === 'cusp') pts.push(z); }
    if (!pts.length) return [];
    const where = coneSite(looks);
    return pts.map((z) => coneAt(z, where));
  }
  /** The spike of a cone point as a part of a scene: where it stands now, and how far it has risen. */
  const spikeOn = (scene, cn, dir = () => cn.dir, grow = () => 1) => addSpike(scene, { c: cn.c, R: cn.R, order: cn.spike, k: ring.k, dir, grow, tint: cn.tint });
  /** The mark of a cone point: beyond its spike's tip. */
  const markOf = (cn, spike, alpha = 1) => ({ id: cn.id, kind: cn.kind, order: cn.order, color: cn.color, p: spike.beyond(), alpha, xray: 0.3 });
  /**
   * The eye's frame on the ball, one for all of the patch's pictures: with room for its cone points and for its mirrors' corners, and the
   * marks beyond them, as they stand on the ball of any state, zipped yet or not. So no zip moves the eye. The view's strip of keys lies
   * over the foot of the box, so what points down has the room the bare ball has there (zipspike.js, roomFor).
   */
  function ballFrame() {
    const { list: [slot], frame } = slots(1), stands = [];
    for (const h of all.hist) {
      if (h.looks[0].kind !== 'ball') continue;
      const { site } = coneSite(h.looks);
      stands.push(...points.map(({ z, far }) => ({ dir: coneDir(site, ring, z.index, z.of), far })), ...mirrorsOn(patch, h).flatMap((m) => signsOf(m.mirror, m)));
    }
    return { center: frame.center, radius: Math.max(frame.radius, roomFor(stands, frame.radius) * slot.R) };
  }
  /** How much of the pane's foot the strip of keys covers, px, with what is under it. (None where the strip is not laid out) */
  const footPx = () => { const strip = els.nav?.getBoundingClientRect?.(); return strip?.height > 0 ? Math.max(0, els.canvas.getBoundingClientRect().bottom - strip.top) : 0; };
  /**
   * The frame for the handles too, by the pane as it is now: farther off where one of them would lie under the strip of keys, or past the edge of what is open, and GAP px clear of both. One for all of the patch's pictures here as well, so that no step moves the eye.
   * -> is it another than it was?
   */
  function fitEye() {
    if (!handles.length) return false;
    const [wide, high] = stage.R.clear(), was = eye.radius;
    if (wide > 0 && high > 0) eye.radius = Math.max(near, leastFrame(handles, { wide, high, foot: footPx(), gap: GAP }));
    return Math.abs(eye.radius - was) > 1e-4 * was;
  }
  /** The pane has another size: the eye goes to where that one asks for it, whatever is on the stage. */
  function refit() {
    if (!open || !all || making || !fitEye()) return;
    const u = shown?.radius ? phaseAt(rowOf(pos), part)?.u ?? 1 : 1, ball = pos >= T && all.hist[pos - T].looks[0].kind === 'ball';
    if (shown?.radius || shown?.frame === eye) stage.R.setFrame(frameAt(shown, u), true); else if (!shown && ball) stage.R.setFrame(eye, true);
  }
  /**
   * The spikes of a phase of the step s, added to its scene once: those of the points zipped before (`prev`), as they stand; and, in
   * the phase that zips a point, that point's own, which rises where the two edges meet (lie.js, cornerOf) as the purse
   * closes. On the way over (ph.over) all of them, `landed`, go from there to where the next picture has them; and round with
   * the ball while a crosscap is made (ph.ride: moves.js).
   * -> the marks of that scene, read at every frame.
   */
  function spikesOf(ph, s, prev, landed) {
    const sc = ph.scene;
    if (!sc.zipSpikes) {
      const live = { u: 0 }, own = landed.find((cn) => cn.id === s.id), corner = own && cornerOf(s, ballOf(slots(1).list[0], 20, ballLook(s.looks0[0], s.before.comps[0]))).n;
      /** Where a point stood as the way over began. */
      const from = (cn) => (cn === own ? corner : prev.find((q) => q.id === cn.id).dir), way = ph.ride || ((was, is, u) => dirBetween(was, is, smooth(u)));
      sc.zipSpikes = {
        live,
        prev: ph.over || ph.ride ? landed.map((cn) => ({ cn, spike: spikeOn(sc, cn, () => way(from(cn), cn.dir, live.u)) })) : prev.map((cn) => ({ cn, spike: spikeOn(sc, cn) })),
        own: own && sc.coneFns.length ? { cn: own, spike: spikeOn(sc, own, () => corner, () => smooth((live.u - 0.1) / 0.75)), alpha: () => smooth(Math.min(1, live.u / 0.25)) } : null,
      };
    }
    const kit = sc.zipSpikes;
    return {
      live: kit.live,
      marks: () => {
        const out = [...kit.prev.map(({ cn, spike }) => markOf(cn, spike)), ...cornerMarks(sc)];
        if (kit.own) { const a = kit.own.alpha(); if (a > 0.01) out.push(markOf(kit.own.cn, kit.own.spike, a)); }
        return out;
      },
      cones: () => (kit.own ? [...kit.prev, kit.own] : kit.prev),
    };
  }

  /**
   * The pieces as they lie. live.j[s]: how far step s has brought its pieces in (0 apart, 1 in place); live.v: how
   * far the whole has settled into the regular patch. Both are read at every frame, so a motion only changes them.
   * A piece is that page's flat polygon (addCornerPoly) with its word round it (wordLines): its own sides in their
   * colours, and the edge it is zipped by in gray, as the side of the middle that faces it is. No edge is drawn
   * bolder here: which goes to which is plain from where they lie.
   */
  function piecesScene(live) {
    const scene = new Scene(), site = flatSite([0, 0, 0]), size = 0.11, K = 8;
    for (const part of pcs.parts) {
      const corners = () => lay.placed(part.i, live.v, live.j[part.step]), m = part.e + 1;
      const poly = addCornerPoly(scene, { site, corners, K, hub: () => centreOf(corners()) });
      scene.addLines((sc) => {
        const edges = part.edges.map((e, k) => ({ id: e.id, s: e.s, f0: k / m, f1: (k + 1) / m, color: e.s ? colorOf(e.id) : THEME.ink }));
        if (live.j[part.step] < 1) edges.push({ id: 'join' + part.step, s: part.attachS, f0: part.e / m, f1: 1, color: THEME.soft });
        return wordLines(sc, poly.ring, poly.n, edges, { size });
      });
    }
    if (pcs.middle) {
      const n = pcs.parts.length, corners = () => lay.middle(live.v);
      const poly = addCornerPoly(scene, { site, corners, K, hub: () => centreOf(corners()) });
      scene.addLines((sc) => wordLines(sc, poly.ring, poly.n, pcs.parts.filter((p) => live.j[p.step] < 1).map((p) => ({ id: 'join' + p.step, s: -1, f0: p.i / n, f1: (p.i + 1) / n, color: THEME.soft })), { size }));
    }
    return scene;
  }
  /** What stands on the pieces: on each, how the signature writes its feature. Gone once the whole begins to settle. */
  const pieceLabels = (live) => () => {
    if (live.v > 0) return [];
    // (the middle has no name on it: it is the one in the middle, and a triangle of it has no room for the words)
    return pcs.parts.map((part) => { const c = centreOf(lay.placed(part.i, 0, live.j[part.step])); return { p: [c[0], c[1], 0.02], color: [0.5, 0.5, 0.55], size: 1, alpha: 0, shape: 'dot', label: part.sym }; });
  };
  /** A picture at rest on the stage. names: what stands on it (extraMarkers); marks, cones: those of the cone points; hot: the pair drawn bolder. */
  function showStill(scene, frame, reframe, { names = null, marks = null, cones = null, hot = [] } = {}) {
    picks = hot;
    activeMarks = marks; activeCones = cones;
    stage.extraMarkers = names;
    stage.setScene(scene, frame, reframe);
    placeMarks();
    panel();
  }
  /** The picture while the patch is still in pieces: the first `pos` steps have brought theirs in. */
  function showPieces(reframe) {
    lie = { j: pcs.steps.map((_, s) => (s < pos ? 1 : 0)), v: 0 };
    showStill(piecesScene(lie), { center: [0, 0, 0], radius: FLAT * lay.extent }, reframe, { names: pieceLabels(lie) });
  }

  /** The picture where it stands: a step on its way, or the tidy picture of what is zipped so far: the next pair is drawn bolder. Nothing is named: a pair is two edges of one colour. */
  function show(reframe) {
    if (!stage || !all || making) return;
    if (part > 0) {
      const row = rowOf(pos), to = phaseAt(row, part);
      if (to) { picks = []; put(row[to.i], to.u, reframe); panel(); return; }
      place(Math.round(at()));                              // (a step with no motion to show has no way to stop on)
    }
    shown = null;
    if (pos < T) { showPieces(reframe); return; }
    // (a patch whose last zip was an unfolding's motion rests on what that ends on: the Surface's own figure)
    const own = pos > T && pos - T === all.steps.length ? filmOf(pos - T - 1) : null;
    if (own) { const { scene, frame } = own.tidy(); showStill(scene, frame, reframe); return; }
    const { state, looks } = all.hist[pos - T];
    const cones = conesFor(pos - T, looks);
    const built = buildScene(state, looks, { colorOf, hot: nextId, crown: crownOn });
    const spikes = cones.map((cn) => spikeOn(built.scene, cn)), flat = looks.every((l) => l.kind === 'poly');
    showStill(built.scene, flat ? { center: built.frame.center, radius: built.frame.radius * 0.8 } : eye, reframe, {
      hot: built.picks,
      marks: () => [...cones.map((cn, i) => markOf(cn, spikes[i])), ...cornerMarks(built.scene)],
      cones: cones.length ? () => cones.map((cn, i) => ({ cn, spike: spikes[i] })) : null,
    });
  }

  /** The colour of the pair (or, gray, of the join) a key would zip or unzip: a dot at the key's corner. */
  const GRAY = '#8a8a94';
  const setDot = (el, colour) => { if (!el) return; el.hidden = !colour; if (colour) el.style.background = colour; };
  /** The rail's stops: one for each step, in the colour of the pair it zips (gray: the pieces coming together). */
  function ticks() {
    if (!els.ticks) return;
    const n = N();
    let html = '';
    for (let k = 1; k <= n; k++) { const e = k - 1 - T; html += `<i style="left:${((100 * k) / n).toFixed(3)}%;background:${e >= 0 ? patch.zips.get(all.steps[e].id).color : GRAY}"></i>`; }
    els.ticks.innerHTML = html;
  }
  /** What step k does, said as it begins (or while a hand holds it on its way), to be read while it runs. */
  const sayStep = (k) => (k < T ? sayJoin(pcs, k) : sayZip(patch.zips.get(all.steps[k - T].id), k === T, howOf(k - T)));
  /** How zip e is shown, for the words: 'fold' as Unfold shows it, '' as the zipper does. */
  const howOf = (e) => (filmOf(e) ? 'fold' : '');
  /** The thumb, where the zipping is: at the hand while one slides it, and evenly along while a step plays. */
  function rail() {
    if (!els.range) return;
    const n = N();
    if (!held) els.range.value = String(thumbOf(at(), n, busy ? 0 : hold));
    if (els.scrub) els.scrub.style.setProperty('--p', n ? (Number(els.range.value) / n).toFixed(5) : '0');
  }
  let drawn = '';
  function panel() {
    rail();
    const n = N(), mid = part > 0, going = stops() && playing(), key = [pos, mid, n, !!busy, going, stops(), stage ? stage.R.ok : '', name].join();
    if (key !== drawn || !mid) {
      drawn = key;
      // e: how many of the patch's own pairs are zipped (below 0 while it is still in pieces). On its way, a step is
      // the one that the key goes on with. zb: the pair zipped last, for the words.
      const e = pos - T, own = all.steps.length;
      const z = e >= 0 && e < own ? patch.zips.get(all.steps[e].id) : null, zb = mid ? z : e > 0 ? patch.zips.get(all.steps[e - 1].id) : null;
      const joinNext = pos < T, done = pos >= n;
      els.count.textContent = n ? `${pos} of ${n}` : '';
      // (the key: Pause while its play is on; else it zips what is next, and with all of it zipped it begins again.
      //  With the flag off it is a key of single steps, and gray once all is zipped)
      const again = done && stops();
      els.next.disabled = !n || (done && !again);
      els.next.dataset.state = going ? 'pause' : again ? 'again' : 'zip';
      setDot(els.nextDot, going || done ? null : z ? z.color : joinNext ? GRAY : null);
      els.next.title = going ? 'Pause' : again ? 'Zip again' : done ? 'All zipped' : 'Zip';
      if (els.range) {
        els.range.disabled = !n;
        els.range.setAttribute('aria-valuetext', n ? `${pos} of ${n} steps zipped${mid ? ', the next on its way' : ''}` : 'Nothing to zip');
      }
      els.next.setAttribute('aria-label', going ? 'Pause' : !n ? 'Nothing to zip' : again ? 'Zip again: from the pieces' : done ? 'All zipped' : 'Zip ' + (z ? whatOf(z) : whatJoin(pcs, pos)) + (through() && pos + 1 < n ? ', and then the rest' : ''));
      // (a step that the key has just begun says what it does from its first moment, before it has come any way)
      let say;
      if (mid || (busy && busy.dir > 0)) say = sayStep(pos);
      else if (pos < T) say = pos === 0 ? sayPieces(pcs) : sayJoin(pcs, pos - 1);
      else if (e === 0) say = T ? sayJoin(pcs, T - 1) + ' ' + sayStart(patch, true) : sayStart(patch);
      else say = sayZip(zb, e === 1, howOf(e - 1));
      if (pos >= n && n) say += ' ' + (all.done ? sayDone(patch, name) : all.tooBig ? 'What is left makes more holes and handles than this ball has room for.' : '');
      if (stage && !stage.R.ok) say = 'This device does not draw it. ' + say;
      els.cap.textContent = say;
      els.root.dataset.pos = String(pos); els.root.dataset.busy = busy ? '1' : '0'; els.root.dataset.playing = going ? '1' : '0'; els.root.dataset.phase = pos < T ? 'pieces' : 'patch';
    }
    // (the address follows where it rests, and is not written for every place a hand passes)
    if (!held) onChange();
  }

  /** The phases of a step, worked out once. */
  function capture(s) {
    if (!s) return [];
    if (!capturedPhases.has(s)) capturedPhases.set(s, phasesOf(s, colorOf, patch ? patch.zips.get(s.id) : null, crownOn));
    return capturedPhases.get(s);
  }

  function cancelPreCapture() {
    if (preCapTimer) { clearTimeout(preCapTimer); preCapTimer = 0; }
  }
  function schedulePreCapture() {
    cancelPreCapture();
    if (!open || !all || !stage || !stage.R.ok || stage.R.reducedMotion) return;
    const idx = pos < T ? 0 : pos - T;
    const s = idx >= 0 && idx < all.steps.length ? all.steps[idx] : null;
    if (!s || capturedPhases.has(s) || filmOf(idx)) return;         // (an unfolding's motion is not the zipper's to work out)
    const snapAll = all;
    preCapTimer = setTimeout(() => {
      preCapTimer = 0;
      if (!open || all !== snapAll || busy) return;
      capture(s);
    }, 16);
  }

  /**
   * What step k shows on its way, as a row of phases: [{ scene, marks, seconds, rest, set(u), frame | radius(u) }].
   * The pieces come together first (one scene, its shape read from how they lie at every frame), then each zip has
   * the phases of moves.js. A phase draws any moment u of itself, in any order: a play runs through them, and the
   * hand on the rail stops wherever it likes.
   */
  let rows = new Map(), shown = null, lie = null;
  function rowOf(k) {
    // (a zip that plays an unfolding's motion has that film's own row, asked for each time: the flag may change live)
    const film = k >= T ? filmOf(k - T) : null;
    if (film) return film.row;
    if (!rows.has(k)) rows.set(k, k < T ? joinRow(k) : zipRow(k - T));
    return rows.get(k);
  }
  function zipRow(e) {
    const s = all.steps[e], prev = conesFor(e, s.looks0), landed = conesFor(e + 1, s.looksAfter);
    return capture(s).map((ph, i) => {
      const kit = ph.scene ? spikesOf(ph, s, prev, landed) : null;
      return {
        scene: ph.scene,
        frame: eye,
        // (a flat patch is blown up: the eye goes back evenly with it, to where it has the ball in view)
        radius: i === 0 && s.looks0[0].kind === 'poly' ? (u) => FLAT + (eye.radius - FLAT) * smooth(u) : null,
        marks: null,
        coneMarks: kit ? kit.marks : null,
        cones: kit ? kit.cones : null,
        seconds: ph.seconds,
        rest: !ph.scene,
        set: kit ? (u) => { kit.live.u = u; ph.step(u); } : ph.step,
      };
    });
  }
  /** Piece-assembly before the zips: a group joins the middle, and after the last of them the whole settles into the regular patch. */
  function joinRow(k) {
    const apart = FLAT * lay.extent, live = { j: pcs.steps.map((_, s) => (s < k ? 1 : 0)), v: 0 };
    const scene = piecesScene(live), marks = pieceLabels(live);
    const row = [{ scene, live, marks, seconds: 0.9, radius: () => apart, set: (u) => { live.j[k] = smooth(u); live.v = 0; } }];
    if (k === T - 1) row.push({ scene, live, marks, seconds: 0.8, radius: (u) => apart + (FLAT - apart) * smooth(u), set: (u) => { live.j[k] = 1; live.v = smooth(u); } });
    return row;
  }
  /** Phase ph at its moment u, on the stage. */
  function put(ph, u, cut = false) {
    ph.set(u);
    if (ph.live) lie = ph.live;
    activeMarks = ph.coneMarks || null;
    activeCones = ph.cones || null;
    if (cut || !shown || shown.scene !== ph.scene) { stage.extraMarkers = ph.marks; stage.setScene(ph.scene, frameAt(ph, u), cut || !!ph.radius); }
    else { if (ph.radius) stage.R.setFrame(frameAt(ph, u), true); stage.refresh(); }
    placeMarks();
    shown = ph;
  }
  /** The eye's frame at the moment u of a phase: one that moves the eye (radius) has it where that moment does, as it has the picture. */
  const frameAt = (ph, u) => (ph.radius ? { center: [0, 0, 0], radius: ph.radius(u) } : ph.frame);

  /**
   * Play step k from `from` (0 undone .. 1 done) to its end (dir +1) or back to its beginning (-1, the zip run
   * backwards), and land there. The thumb goes along, and a hand on the rail takes over from where it is.
   */
  function play(k, dir, from) {
    stopSpin(false);
    const land = () => { pos = dir > 0 ? k + 1 : k; part = 0; show(false); schedulePreCapture(); };
    const row = stage.R.ok && !stage.R.reducedMotion ? rowOf(k) : [], begin = phaseAt(row, from);
    if (!begin) { land(); goOn(false); return; }
    plays++;
    let { i, u: u0 } = begin, stop = null, over = false;
    const quit = () => { if (over) return false; over = true; if (stop) stop(); busy = null; if (onIdle) onIdle(); return true; };
    const next = () => {
      if (over) return;
      if (i < 0 || i >= row.length) { const rested = dir > 0 && row.length > 0 && !!row[row.length - 1].rest; quit(); land(); goOn(rested); return; }
      const here = i, ph = row[here], a = u0, b = dir > 0 ? 1 : 0;
      i += dir; u0 = 1 - b;
      // (the moment the finished picture is left to be looked at: not on the way back)
      if (ph.rest) { if (dir < 0) next(); else stop = animatePhase(ph.seconds, (x, t) => { if (onFrame && Number.isFinite(t)) onFrame(t); }, next); return; }
      put(ph, a);
      stop = animatePhase(ph.seconds * Math.abs(b - a) * (dir > 0 ? 1 : 0.85), (x, t) => {
        const u = a + (b - a) * x;
        ph.set(u);
        if (ph.radius) stage.R.setFrame(frameAt(ph, u), true);
        pos = k; part = partAt(row, here, u);
        rail();
        if (onFrame && Number.isFinite(t)) onFrame(t);
      }, next);
    };
    busy = { dir, finish() { if (quit()) land(); }, halt() { if (quit()) place(at()); } };
    els.root.dataset.busy = '1';
    next();
  }
  /** Whatever is in motion lands at once, and the key's play is over. */
  const settle = () => { const was = auto; stopAuto(); if (busy) busy.finish(); else if (was && open && all) panel(); };

  // ---- the key's play: step after step, a rest between
  /** Does a press of the key stop a play that is on (the flag on), or is it a key of single steps (off)? */
  const stops = () => !!flag('zip.through');
  /** Does one press play all that is left? Not where nothing moves: there a press is a step. */
  const through = () => stops() && !!stage && stage.R.ok && !stage.R.reducedMotion;
  /** Is a play on: a step in motion, the rest before the next of the key's, or one that begins when the patch comes? */
  const playing = () => auto || !!busy || !!(making && goesOn);
  function stopAuto() { auto = false; if (restTimer) { clearTimeout(restTimer); restTimer = 0; } }
  const stepAfter = (ms) => { restTimer = setTimeout(() => { restTimer = 0; if (open && auto) step(1); else stopAuto(); }, ms); };
  /** A step of the key's play has landed: the next one after a moment, until none is left. rested: the step's own motion ended in a rest. */
  function goOn(rested) {
    if (!auto) return;
    if (!open || at() >= N()) { stopAuto(); panel(); return; }
    stepAfter(rested ? 0 : STEP_REST_MS);
  }
  /** The key: plays what is left; with a play on, stops it where it is; with all of it zipped, begins again from the pieces. */
  function toggle() {
    if (making) { goesOn = !goesOn; panel(); return; }        // (pressed before the patch is there: it plays when it comes, and the key says so)
    if (!open || !all || !N()) return;
    if (!stops()) { go(1); return; }                          // (the flag off: one step a press, and a step on its way lands first)
    if (playing()) { pause(); return; }
    stopSpin(false);
    cancelPreCapture();
    letGo();
    auto = through();
    if (at() >= N()) {
      // (from the end: the pieces again, at once, and on from there after the moment it takes to see them)
      if (auto) stepAfter(STEP_REST_MS);
      place(0); show(true);
      return;
    }
    step(1);
  }
  /** The play stops where it is: a step on its way stays as far as it has come. */
  function pause() {
    if (!up()) return;
    stopAuto();
    if (busy) busy.halt();
    panel();
    schedulePreCapture();
  }

  // ---- the hand on the rail: a finger, a pencil or the mouse on the strip, or two fingers on a trackpad over it
  let held = false, hold = holdOf(0), want = null, handRaf = 0, handStill = 0, handLive = false;
  /** How much of the rail holds a whole step: a few px, whatever the rail's length and the number of steps. */
  const measure = () => { if (els.scrub) hold = holdOf(railTrack(els.scrub) / Math.max(1, N())); };
  /** The hand has come down: what plays stops where it is, and the thumb stands exactly there. */
  function grab() {
    if (!up() || held) return;
    stopSpin(false);
    cancelPreCapture();
    stopAuto();
    if (busy) busy.halt();
    measure();
    rail();
    held = true;
  }
  /** One picture a frame, in the frames that are pictures by the page's pacer, for the last place the hand asked for. */
  function handTick(t) {
    handRaf = 0;
    if (!open || !stage) { handLive = false; return; }
    if (!pictureDue(t)) { handRaf = requestFrame(handTick); return; }
    if (want !== null) { handTo(); handStill = 0; handLive = true; if (onFrame) onFrame(t); }
    else if (handLive && ++handStill <= 2) { if (onStill) onStill(t); }
    else { if (handLive && onIdle) onIdle(); handLive = false; return; }
    handRaf = requestFrame(handTick);
  }
  function handTo() {
    const x = zipAt(want, N(), hold);
    want = null;
    if (Math.abs(x - at()) < 1e-6) { rail(); return; }
    place(x);
    show(false);
  }
  function handMoved() {
    if (!up()) return;
    if (!held) grab();
    want = Number(els.range.value);
    rail();
    if (!handRaf) handRaf = requestFrame(handTick);
  }
  /** The hand is gone: the thumb settles on what is shown, and the address says it. */
  function letGo() {
    if (want !== null) handTo();
    if (!held) return;
    held = false;
    if (open && all) { panel(); schedulePreCapture(); }
  }

  /**
   * One step forward (+1) or back (-1): an arrow of the keyboard, or the key with the flag off. A step still in
   * motion the same way lands first; one going the other way is turned round. The key's play is over.
   */
  function go(dir) {
    if (!up()) return;
    stopAuto();
    step(dir);
  }
  function step(dir) {
    if (!open || !all) return;
    stopSpin(false);
    cancelPreCapture();
    letGo();
    if (busy) { if (busy.dir === dir) busy.finish(); else busy.halt(); cancelPreCapture(); }
    const x = at();
    if (dir > 0 ? x >= N() : x <= 0) { if (auto) { stopAuto(); panel(); } return; }
    const k = dir > 0 ? Math.floor(x) : Math.ceil(x) - 1;
    if (dir > 0) els.cap.textContent = sayStep(k);
    play(k, dir, x - k);
    panel();
  }
  /** Straight to x steps done (part of the next one too), with no motion. */
  function to(x) {
    making?.now();
    if (!all) return;
    stopSpin(false);
    cancelPreCapture();
    letGo();
    settle();
    place(x);
    if (open) { show(true); schedulePreCapture(); }
  }

  els.next.addEventListener('click', toggle);
  // (a hand on the patch before the patch is there: it comes at once, and the hand has it. Heard here before the patch's own hand hears it)
  for (const type of ['pointerdown', 'wheel', 'gesturestart']) els.root.addEventListener(type, (ev) => { if (ev.target === els.canvas) making?.now(); }, { capture: true, passive: true });
  // (the rail: dragged, pressed, or slid with two fingers over the strip, to any place on the way, and the picture
  //  with it; the arrows step with the motion, below)
  if (els.range) {
    if (els.scrub) {
      els.scrub.addEventListener('pointerdown', (ev) => { if (ev.pointerType !== 'mouse' || ev.button === 0) grab(); });      // (before the rail's own hand reads the thumb)
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) els.scrub.addEventListener(type, () => letGo());
      wheelSlide(els.range, { over: els.nav || els.scrub, track: () => railTrack(els.scrub), onStart: grab });
    }
    enhanceRange(els.range);
    els.range.addEventListener('input', handMoved);
    els.range.addEventListener('change', letGo);
  }
  els.root.addEventListener('keydown', (ev) => {
    const t = ev.target;
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    // (Space and Enter on a key are that key's own; elsewhere in the view they are the strip's key: play, or pause.
    //  The arrows go a step at a time, on and back)
    const own = !!(t && typeof t.closest === 'function' && t.closest('button, a'));
    if ((ev.key === ' ' || ev.key === 'Spacebar' || ev.code === 'Space' || ev.key === 'Enter') && !own) { if (!ev.repeat) toggle(); }
    else if (ev.key === 'ArrowRight') go(1);
    else if (ev.key === 'ArrowLeft') go(-1);
    else if (ev.key === 'Home') to(0);
    else if (ev.key === 'End') to(N());
    else if ((ev.key === 'ArrowUp' || ev.key === 'ArrowDown') && up()) {
      stopSpin(false);
      hand.tip(ev.key === 'ArrowUp' ? 0.09 : -0.09);
    }
    else if ((ev.key === '+' || ev.key === '=' || ev.key === '-' || ev.key === '_') && up()) {
      stopSpin(false);
      zoomPatch(ev.key === '+' || ev.key === '=' ? 1.2 : 1 / 1.2, 'cut');
    }
    // (home with all of it, as on the Surface: until Fri 1 Jan 2027 the key left the patch turned as it was)
    else if (ev.key === '0' && up()) api.resetView();
    else if (ev.key === 'Escape') api.close();
    else return;
    ev.preventDefault(); ev.stopPropagation();
  }, true);

  /**
   * The patch's first picture, a piece a frame (guesthelp.js, inTurns) while the Surface's own figure stands there: the stage
   * with its renderer, whose programs the card makes all at once in its own time, and when they are made the patch, which the
   * figure gives way to. was: another patch stands there; asked: when the press was; from: how much of it is there already, for it was on its way out; view: how an address has it turned.
   */
  function* comeUp(was, asked, from, view) {
    ensureStage();
    let now = yield;
    while (!stage.R.ready(now)) now = (yield) || performance.now() - asked > PROGRAMS_WITHIN_MS;
    making = null;
    stopSpin(false);
    hand.drop();
    syncTheme();
    stage.R.resize();
    fitEye();
    hand.firstView(false, view);
    show(true);
    schedulePreCapture();
    // (the Surface's own figure gives way to the patch: not at a stroke. It stays where the card does not draw the patch)
    const under = (stage.R.ok ? els.under || [] : []).filter(Boolean);
    lieUnder(stage.R.ok);
    if (was) fade([{ els: under, from: 0, to: 0 }], 0);
    // (and once it has gone the page hears of it, and takes the print off it: covers)
    else endFade = fade([{ els: [els.stageEl], from, to: 1 }, { els: under, from: 1 - from, to: 0 }], stage.R.reducedMotion ? 0 : SWAP_MS, () => { endFade = null; gone = true; if (open) onChange(); });
    if (goesOn) toggle();
  }

  /** The Surface's own figure lies under the patch, and is not in the way of the Tab key while it does. (Until Sat 26 Dec 2026 the keyboard stopped at its canvas there, with nothing to show for it, and its keys turned a figure that nobody saw) */
  const lieUnder = (on) => { for (const el of els.under || []) if (el) el.inert = on; };

  /** The middle of a line, by its length. */
  const middleOf = (q) => {
    const at = (i) => [q[3 * i], q[3 * i + 1], q[3 * i + 2]], far = [0], n = q.length / 3;
    for (let i = 1; i < n; i++) { const a = at(i - 1), b = at(i); far.push(far[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])); }
    const half = far[n - 1] / 2, i = Math.max(1, far.findIndex((d) => d >= half)), w = (half - far[i - 1]) / (far[i] - far[i - 1] || 1), a = at(i - 1), b = at(i);
    return a.map((x, c) => x + w * (b[c] - x));
  };
  /** Where a point of the stage is in the canvas, css px, to a tenth; null behind the eye or beside the picture. */
  const onScreen = (p) => { const s = stage.R.project(p); return s && s[2] ? [Math.round(10 * s[0]) / 10, Math.round(10 * s[1]) / 10] : null; };

  const api = {
    /**
     * Open on a patch (zipword.js patchOf). name: the surface in words, said when nothing is left to zip;
     * at: how many steps are already done (2.4: and the third has come so far), and the patch is there at once; null: none, as
     * a press opens it, and the patch comes when it is made; from: the element to give the keyboard back to on close; view: how it
     * is turned and how near it is, where an address says (view, below). It opens standing still: the key plays it.
     */
    open(p, { name: nm = '', at: from0 = null, from = null, view = null } = {}) {
      const was = open && !making;
      making?.drop(); making = null; goesOn = false;
      if (!was) gone = from0 !== null;                       // (where an address opens on the patch nobody has seen the figure in its print, and it is not painted for the sixth of a second that the patch takes to come)
      stopAuto();
      if (busy) busy.halt();                                 // (a step of the patch before this one: it ends where it is)
      patch = p; name = nm; back = from;
      for (const z of patch.zips.values()) z.rgb = rgbOf(z.color);
      // (the cone points: their ring; a tint for each colour of theirs, 4 and up, sixteen at the most; and each with
      //  how far out its mark stands. A mark is some 12 px across: a twentieth of the ball's radius on his smallest screen.)
      ring = coneRing(patch); tips = []; points = [];
      { const seen = new Map();
        for (const z of patch.zips.values()) {
          if (z.kind !== 'cone' && z.kind !== 'cusp') continue;
          if (!seen.has(z.color) && tips.length < 16) { seen.set(z.color, tips.length); tips.push(z.rgb); }
          z.tip = seen.has(z.color) ? 4 + seen.get(z.color) : 0;
          points.push({ z, far: 1 + spikeDims(z.kind === 'cusp' ? Infinity : z.order, 1, ring.k).h + MARK_BEYOND + 0.06 });
        } }
      all = stepsOf(patch); eye = ballFrame(); near = eye.radius; handles = handlesOf(all);
      pcs = piecesOf(patch); lay = pcs ? layoutOf(pcs, 1) : null; T = pcs ? pcs.steps.length : 0;
      rows = new Map(); shown = null; held = false; want = null; drawn = '';
      place(from0 ?? 0);
      const much = closing ? patchSeen() : 0;
      if (endFade) { endFade(); endFade = null; }
      els.root.hidden = false; open = true; closing = false;
      if (!was && els.stageEl) els.stageEl.style.opacity = '0';   // (its name stands on the ground there, and comes up with the patch)
      delete els.root.dataset.closing;
      if (els.host) els.host.dataset.guest = 'zip';
      if (els.bar) els.bar.dataset.guest = 'zip';          // (the bar under the picture, as under Unfold: page.css)
      if (els.key) els.key.setAttribute('aria-pressed', 'true');
      if (els.range) els.range.max = String(Math.max(1, N()));
      measure();
      ticks();
      making = inTurns(comeUp(was, performance.now(), stage?.R.ready() ? much : 0, view));
      if (from0 !== null || stage?.R.ready()) making.now(); else panel();
      try { els.next.focus({ preventScroll: true }); } catch { /* an older browser: no matter */ }
    },
    /** Shut. focus: give the keyboard back to the key that opened it; now: with no fade (another view takes the box). */
    close({ focus = true, now = false } = {}) {
      if (!open) return;
      if (making) { making.drop(); making = null; now = true; }   // (the Surface's figure has not gone yet)
      stopSpin(false);
      hand.drop();
      cancelPreCapture();
      letGo();
      settle();
      if (handRaf) { cancelFrame(handRaf); handRaf = 0; } handLive = false;
      hand.unwatch();
      if (onIdle) onIdle();
      hand.letZ();
      open = false;
      if (els.host && els.host.dataset.guest === 'zip') delete els.host.dataset.guest;
      if (els.bar && els.bar.dataset.guest === 'zip') delete els.bar.dataset.guest;
      if (els.key) els.key.setAttribute('aria-pressed', 'false');
      // (the Surface's figure comes back as the patch goes; the strip goes at once. Turned back on its way in the patch goes from where it is: it was all there for one picture first, however little had come)
      const much = endFade ? patchSeen() : 1;
      if (endFade) { endFade(); endFade = null; }
      const under = (!stage || stage.R.ok ? els.under || [] : []).filter(Boolean), shut = () => { endFade = null; closing = false; if (open) return; activeMarks = null; activeCones = null; placeMarks(); els.root.hidden = true; delete els.root.dataset.closing; if (els.stageEl) els.stageEl.style.opacity = ''; };
      lieUnder(false);
      closing = true;
      els.root.dataset.closing = '1';
      endFade = fade([{ els: [els.stageEl], from: much, to: 0 }, { els: under, from: 1 - much, to: 1 }], now || !stage || stage.R.reducedMotion ? 0 : SWAP_MS, shut);
      onChange();
      if (focus && back && typeof back.focus === 'function') { try { back.focus({ preventScroll: true }); } catch { /* no matter */ } }
    },
    isOpen: () => open,
    /** Is the patch there? (Not yet, while it is made: the Surface's own figure is still the picture.) */
    shows: () => open && !making,
    /** And is it all there is to be seen? Until then the figure stands under it, on its way out, as it stood before. (Until Wed 30 Dec 2026 it dropped its print as the patch began to come: a pillow in the Weave was a teal ball from one picture
     * to the next, and that one faded) */
    covers: () => open && gone,
    /** How much of the figure stands there again while the patch goes, 0 to 1 (Unfold, which has come in its place, says how much of it is seen as well, and by this as much) */
    uncovered: () => (closing ? 1 - patchSeen() : 1),
    /** Is something under way: the patch that comes, a step, a play, a hand on the rail? */
    busy: () => !!making || playing() || held,
    /** How many steps are done, and how far the next one has come, to a thousandth (the address says it). */
    pos: () => Math.round(1000 * at()) / 1000,
    /** How the patch stands before the eye, for the address: { q, zoom, lean } (render3d.js, getView). null: it is not there yet. */
    view: () => (making || !stage ? null : stage.R.getView()),
    go, to, settle, toggle, pause,
    /** The key's play, from where it stands (from the pieces, where all is zipped). Nothing where it is on already. */
    play() { if (!playing()) toggle(); },
    /** The eye as the view opens with it (the Surface's target key, while this view is up). */
    resetView() { if (!open || making || !stage) return; stopSpin(true); hand.firstView(true); stage.R.render(); watchView(); },
    /** Another part of the pane is open now, as when the picture takes the whole window and the canvas keeps its size: the patch goes to the middle of it, as far off as it asks for. (Until Wed 30 Dec 2026 it stood where it was, 158 px beside the middle, and leapt there as a hand came down) */
    fit() { stage?.R.resize(); },
    /** Nearer, or farther: the page's keys + and −, while this view is up and no part of it has the keyboard. */
    zoomBy(k) { if (!up()) return; stopSpin(false); zoomPatch(k, 'cut'); },
    /** The page turned to night or to day. */
    theme() { syncTheme(); if (open && !busy) show(false); },
    getGpuMetrics() { return stage?.R.getGpuMetrics?.(); },
    /** The renderer's word on the frame it shows, or is about to draw: was it exposed, with how many moments, how far apart (render3d.js, R.blurInfo). */
    blurInfo() { return stage ? stage.R.blurInfo() : null; },
    /**
     * For the checks: where it stands and what it shows. pre: how many of the steps put the pieces together;
     * pieces: how many pieces the patch opens in; apart: how many of them are not yet in place; names: what
     * stands on them now (the renderer keeps a label it no longer shows, hidden); shapes: each piece's corners on the screen, as they lie now (css px in the canvas).
     */
    state: () => ({ open, pos: at(), part, held, steps: N(), pre: T, phase: !all ? '' : pos < T ? 'pieces' : 'patch', pieces: pcs ? pcs.N + (pcs.middle ? 1 : 0) : 0, apart: pcs && pos < T ? pcs.parts.filter((p) => p.step >= pos).length : 0, pieceWords: pcs ? pcs.words.slice() : [], lie: pcs && lie && pos < T ? { j: lie.j.slice(), v: lie.v } : null, names: els.labels ? [...els.labels.children].filter((x) => x.style.display !== 'none').map((x) => x.textContent).filter(Boolean) : [],
      shapes: pcs && stage && lie && pos < T && !busy ? [...pcs.parts.map((p) => lay.placed(p.i, lie.v, lie.j[p.step])), ...(pcs.middle ? [lay.middle(lie.v)] : [])].map((pts) => pts.map((q) => { const s = stage.R.project([q[0], q[1], 0]); return [Math.round(s[0]), Math.round(s[1])]; })) : [],
      busy: !!(busy || making), auto, resting: !!restTimer, through: through(), next: els.next.dataset.state || '', plays, done: !!(all && all.done && pos >= N()), tooBig: !!(all && all.tooBig), word: patch ? patch.words[0] : '', order: patch ? patch.order.slice() : [], kinds: all ? all.steps.map((s) => s.info.kind) : [], motions: all ? all.steps.map((_, e) => (filmOf(e) ? 'unfold' : 'zip')) : [],
      // (the red line where the sheet on the stage passes through itself, as Unfold's state has it: read only when asked for)
      get cross() { return crossShown(stage && stage.scene ? stage.scene.lines() : []); }, counts: all ? all.counts : [], looks: all && pos >= T ? all.hist[pos - T].looks.map((l) => l.kind) : [], picks: picks.length, drawn: !!(stage && stage.R.ok), zoom: stage ? stage.R.getView().zoom : 1, cap: els.cap.textContent,
      count: els.count ? els.count.textContent : '', rail: els.range ? { max: Number(els.range.max), value: Number(els.range.value), text: els.range.getAttribute('aria-valuetext') || '' } : null,
      ticks: els.ticks ? [...els.ticks.children].map((i) => i.style.background) : [], nextDot: els.nextDot && !els.nextDot.hidden ? els.nextDot.style.background : '',
      closing: els.root.dataset.closing === '1', spinning: hand.spinning(), q: stage ? stage.R.getView().q : null, put: stage ? stage.R.getView().put : null, lean: stage?.R.getView().lean ?? null,
      // (blur: the shutter's word on the frame shown; frames, moments: the renderer's count of frames and the last one's moments)
      blur: api.blurInfo(), frames: stage ? stage.R.stats.frames : 0, moments: stage ? stage.R.stats.moments : 0,
      // (ball: the first ball of the picture, where its middle stands in the canvas and how wide its round is there, css px;
      //  null while the patch is still flat. For the checks that look at the ball's own light, beside its spikes.)
      get ball() {
        const looks = all && stage && pos >= T ? all.hist[Math.min(pos - T, all.hist.length - 1)].looks : null;
        if (!looks || !looks.length || looks[0].kind !== 'ball') return null;
        const slot = slots(looks.length).list[0], c = slot.center, o = stage.R.project(c);
        if (!o || !o[2]) return null;
        let r = 0;
        for (const e of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const q = stage.R.project([c[0] + slot.R * e[0], c[1] + slot.R * e[1], c[2] + slot.R * e[2]]); if (q && q[2]) r = Math.max(r, Math.hypot(q[0] - o[0], q[1] - o[1])); }
        return { c: [Math.round(10 * o[0]) / 10, Math.round(10 * o[1]) / 10], r: Math.round(10 * r) / 10 };
      },
      // (room: so many px are left between the body on the stage and the strip of keys, the pane's top, its left edge and the end of what is open: [down, up, left, right]; and `eye`, the radius of the frame that it is seen in. Worked out when asked for.)
      get room() {
        if (!stage?.scene || !els.canvas) return null;
        const P = stage.scene.positions, [wide, high] = stage.R.clear(), foot = footPx(), room = [Infinity, Infinity, Infinity, Infinity];
        for (let i = 0; i < P.length; i += 3) { const [x, y] = stage.R.project([P[i], P[i + 1], P[i + 2]]); [high - foot - y, y, x, wide - x].forEach((v, k) => { room[k] = Math.min(room[k], v); }); }
        return room;
      },
      eye: eye ? eye.radius : 0,
      // (cones: the spikes of the cone points on the stage now: where each one's foot and tip stand in the canvas, css px,
      //  how high it has risen, in ball radii, and how wide its foot is, as an angle of the ball. Worked out when asked for.)
      get cones() {
        if (!stage || !activeCones) return [];
        return activeCones().map(({ cn, spike }) => { const f = spike.foot(), q = spike.tip(); return { id: cn.id, kind: cn.kind, order: cn.order, foot: onScreen(f), tip: onScreen(q), height: Math.hypot(q[0] - f[0], q[1] - f[1], q[2] - f[2]) / cn.R, wide: spike.dims.th0 }; });
      },
      // (corners: the points of the mirrors' corners on the stage now, as cones has the spikes; grow: how far they have risen)
      get corners() {
        return (stage && stage.scene ? cornersOf(stage.scene) : []).map(({ id, point, grow }) => { const f = point.foot(), q = point.tip(); return { id, order: point.order, foot: onScreen(f), tip: onScreen(q), height: Math.hypot(q[0] - f[0], q[1] - f[1], q[2] - f[2]), grow: grow() }; });
      },
      // (edges: every edge's line on the stage now, whose it is and where its middle stands in the canvas, css px. Worked out when asked for.)
      get edges() {
        return (stage && stage.scene ? stage.scene.lines() : []).filter((l) => l.edge && (l.alpha ?? 1) > 0.01).map((l) => ({ id: l.edge, at: onScreen(middleOf(l.points)) }));
      },
      marks: els.canvas ? markEls.filter((el) => el._c && el._c.vis).map((el) => { const r = el.getBoundingClientRect(), c = els.canvas.getBoundingClientRect(); return { id: el.dataset.id || '', kind: el.dataset.kind || '', order: Number(el.dataset.order), alpha: el.style.opacity === '' ? 1 : Number(el.style.opacity), x: r.left + r.width / 2 - c.left, y: r.top + r.height / 2 - c.top, fill: el.firstChild ? el.firstChild.style.fill : '' }; }) : [] }),
  };
  return api;
}
