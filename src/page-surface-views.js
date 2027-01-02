// page-surface-views.js: the key at the upper left of the Surface, and its board: other drawings of the same surface.
//
// His asks. Sat 12 Dec 2026, 19:22: "in the surface view, maybe I should have ... a choice where I click other
// visualizations, and it gives other visualizations of surfaces". 21:33: "a button in the surface view which ... if
// it's a famous surface ... tries to give me a choice among other known representations ... maybe a button on the upper
// left ... and when I click it, it pops up the catalog of other ways of visualizing that surface." Sun 13 Dec, 08:44:
// "the design request on the upper left is to have additional surface views and then keep filling them out."
//
// What is here: which drawing is in front (the page's own figure, or one of surface-views.js), the key, the board.
//   - The key is there only where the surface has another drawing. It shows the drawing in front, as the key of the
//     pattern's views shows the view in front.
//   - A press opens the board: a tile for the page's own figure and one for every other drawing, each a small picture
//     of it and its name. A tile puts its drawing in front at once, and the board stays, so that two can be compared;
//     the tile of the drawing in front, or a tap anywhere else, puts it away (a drag does not: it turns the drawing).
//     It lies over the picture, by its key. Where the picture is too narrow for a drawing beside it, on a phone and on a
//     tablet held upright, it stands under the bar of keys, as the lists of the prints and of the views do there, and the
//     drawing is whole over it: from 28 to 30 Dec 2026 it lay over all of what had just been chosen on a phone.
//   - A drawing that is not the surface itself but made of copies of it has a star: on its tile, on the key, and a
//     large one beside the key while it is in front. The star tells what it is (surface-views.js, exceptionOf).
//   - A choice holds for its surface while the page is open, and the address says it (`sv`).
//   - The figure is what the scissors cut, what Unfold opens and what Zip it up makes: while any of them is up the
//     figure is in front, and the drawing comes back after. Under Unfold and Zip it up the key stands aside (page.css).
//     Under the scissors it stays (his yes of Tue 29 Dec 2026: fourteen surfaces open with them on, and hid their models).
//     It shows the figure there, which is in front, and the tile of a drawing puts the scissors away and brings it.
//   - The figure itself wears the print where it can (skin-sheet.js), which is no drawing of its own: the same figure in the same
//     place, painted or, with the print Plain, as it always was. So it has no tile, and brings no key where there was none.
//   - The drawings are made beside the page (surface-maker.js), each when it is first asked for. Until then the one before stays in front (coming): a press is answered by its tile at once, and by the
//     drawing within a few pictures.
// The page asks drawing() as it draws the Surface (page-draw3.js, draw3), and load() as it takes up a surface.

import { featuresOf, piecesOf, sigOf } from './model.js';
import { figureOf, printedShape, movingShapes } from './printed-shapes.js';
import { RENAMED, brokenName, drawingsOf, exceptionOf, figureName, surfaceKey as keyOfSurface } from './surface-views.js';
import { createMaker } from './surface-maker.js';
import { modelPose, posedAs, upOf } from './gl3-model.js';
import { buildExtendedMesh } from './gl3-mesh.js';
import { standing } from './gl3-printed.js';
import { isPainted, placesOf, wornShape, wornUnderScissors } from './skin-sheet.js';
import { runsOn } from './print-kinds.js';
import { skinPrint } from './skin-print.js';
import { createSurfacePics } from './surface-view-pics.js';
import { boxOf, dismissOutside, footOf } from './float-place.js';
import { openCanvasBounds } from './open-space.js';
import { focusQuiet, walkList } from './pop-card.js';
import { chosenIn } from './view-list.js';
import { registerApi } from './api.js';
import { afterPicture, request } from './loop.js';
import { nowMs } from './browser.js';
import { printedNow, wordOf } from './body-figure.js';

const KEY_PX = 26, TILE_PX = 64;
/**
 * Has the picture, `wide` by `high` px of it clear, room for a drawing and the board beside one another? The board is so wide with its margin (page.css, .sv-board), a drawing nearly as large as the picture lets it be, and the board may
 * lie over so much of its width.
 */
const BOARD = 386, COVERS = 0.4;
export const hasBothBeside = (wide, high) => { const r = 0.44 * Math.min(wide, high); return BOARD - (wide / 2 - r) <= COVERS * 2 * r; };
/** The board has one row of tiles under the bar at the least, px; and where there is room for no more than that the tiles are smaller (page.css, data-low), so that the next row is seen to begin. */
const ROW = 104, LOW = 150;
/** The page's own figure is made for its small picture in steps of so many ms, and for the key from so long after the surface has come. */
const STEP = 6, WAITS = 400;
/** Is the surface cut as it opens: by the same curves at the same Lengths and Twists, and with none of them shown that was not? (A cut of his own may be a curve that the surface had already and did not show.) */
const shownIn = ({ st }) => Object.entries(st.cuts ?? {}).filter(([, x]) => x.vis).map(([c]) => c).join();
const asItOpens = (m, { home, cuts }) => wordOf(m) === wordOf(home) && shownIn(m) === shownIn(home) && (!!m.st.cuts || !cuts.length);
/** So much farther from a corner its name stands where that has a bead, in the stage's own unit. (The bead is 0.048 thick, gl3-mesh.js, CORNER_BEAD, and a name as wide as they come reached a hair into it. By all of that farther its sign was 75 px from its corner at the iPad's size) */
const BEAD_ROOM = 0.02;
/** The surface as it is cut when it opens: the shape that it is cut on is made for that (body-figure.js). */
const homeOf = (m) => figureOf(m)?.home ?? m;

export function createSurfaceViews(deps) {
  const { key, board, star = null, stage, getModel, figureOnly, inSight = () => true, foremost = () => '', redraw, changed, asCut = (pose) => pose, worked = () => false, bare = () => false, scissors = () => false, putAway = () => {}, aside = () => figureOnly() || !!foremost(), closes = () => {}, swapped = () => {}, record = () => {}, closeOthers = () => {}, bar = null, room = () => null, maker = createMaker({ onMade: (id, fine) => cameIn(id, fine) }) } = deps;
  const chosen = new Map();                 // the drawing chosen for each surface (its key: surface-views.js); none: the figure
  const poses = new Map();
  let open = false, shown = '', shownCoat = '', selected = '', keyFor = '', boardFor = '', work = 0;

  const sigNow = () => { const m = getModel(); return m ? sigOf(m) : null; };
  const list = () => {
    const id = printedShape(getModel());
    const extra = drawingsOf(sigNow());
    return movingShapes[id] ? [{ id, name: movingShapes[id] }, ...extra.filter((d) => d.id !== id)] : extra;
  };
  const surfaceKey = () => keyOfSurface(sigNow());
  /** The drawing chosen for the surface on the page ('': its figure). */
  function now() {
    const id = chosen.get(surfaceKey()) ?? printedShape(getModel());
    return id && list().some((d) => d.id === id) ? id : '';
  }
  /** Which drawing is in front, of the one that is chosen: the page's own, whatever it is, while the scissors, Unfold or Zip it up work on that. */
  const inFront = (id) => { const own = foremost(); return own ? (isPainted(own) ? '' : own) : figureOnly() ? '' : id; };
  /** The drawing that the key and the board call the one in front: the one chosen, and under the scissors what they cut. (Not while the rims still close: the drawing that he has just pressed is the one then.) */
  const marked = () => (scissors() ? inFront(now()) : now());
  /** How the rims of the drawing `id` are drawn on this surface: as cords, where it runs on for ever there, or as mirrors. */
  const cordsOf = (id) => list().find((d) => d.id === id)?.cords;
  const poseOf = (id) => {
    const made = asked(id), cords = cordsOf(id), had = poses.get(id);
    if (had && had.made === made && had.cords === cords) return had.pose;
    const pose = modelPose(id, made, cords);
    poses.set(id, { made, cords, pose });
    return pose;
  };
  let asking = false;
  /** The drawing `id` as the maker has it, asked for if it is not made yet. (Where there is no worker it is there at once, and cameIn has nothing to say.) */
  function asked(id) {
    if (movingShapes[id]) return null;
    asking = true;
    try { maker.want(id); } finally { asking = false; }
    return maker.have(id);
  }
  /** Is the drawing that is to be in front still being made? The Surface keeps its last picture until it is there. */
  function coming() {
    const id = inFront(now());
    return !!id && !movingShapes[id] && !asked(id) && !maker.failed(id);
  }
  /** A drawing has been made, or made finer. */
  function cameIn(id, fine) {
    if (asking || inFront(now()) !== id) return;
    // (finer, it is the same picture with a rounder outline: the page is told, so that its meter does not take that for a fault)
    if (fine && shown === id) swapped(false);
    redraw();
  }
  /** The page's own figure as a printed shape: its id, whether the print is on it now or not; '' where it has none, and while the scissors or Zip it up are at work on it. */
  const coat = () => { const id = worked() ? '' : printedShape(getModel()); return isPainted(id) ? id : ''; };
  /** ... and only while the print is on it. Unfold's sheet lies on the figure, whatever drawing it was opened from. */
  const coated = () => (bare() ? '' : coat());
  /**
   * The strip of ∗∗ rolled up is a drawing of its own, and no figure with ends: until Wed 30 Dec 2026 its two mirrors had no name there, and no tap meant them. They stand on it as on the tube that it is (end-spots.js), at the Length it has now. over: the
   * pattern is seen turned over, and the lower rim is ∗₂
   */
  let rolled = null;
  function withEnds(pose) {
    const m = getModel(), over = m.st.view[0] * m.st.view[4] < m.st.view[1] * m.st.view[3], word = `${m.st.len}|${over}`;
    if (rolled?.word !== word) {
      const record = printedNow(m, null), [low, high] = record.brims, { r, u, e } = standing(record), a = low[0], b = low[low.length >> 1];
      const tube = { variant: 'annulus', style: 'annulus', waistR: Math.hypot(a[0] - b[0], a[2] - b[2]) / 2, halfH: Math.abs(high[0][1]), corners: [], cones: [], ways: [r, e.map((v) => -v), u], over };
      let shade;
      const wall = () => (shade ??= wallBetween([low, high], (p) => [0, 1, 2].map((k) => r[k] * p[0] + u[k] * p[1] + e[k] * p[2])));
      rolled = { word, named: { pieces: [{ id: 0, shape: 'tube', c: [0, 0, 0], R: 0, ends: [], own: piecesOf(m)[0].own, tube }], tubes: [], shade: wall } };
    }
    if (rolled.pose?.model !== pose.model || rolled.of !== pose) { rolled.of = pose; rolled.pose = { ...pose, named: rolled.named }; }
    return rolled.pose;
  }
  /** The wall of a tube between its two rims, for what stands behind it, by forty places of either (gl3-mesh.js, shadeOf). (All of a bare tube was made for that, in every picture of a Length slider, and it took longer than the strip itself: Thu 31 Dec 2026, before it was live) */
  function wallBetween(rims, world) {
    const N = 40, tri = new Uint32Array(6 * N), pos = Float32Array.from(rims.flatMap((rim) => Array.from({ length: N }, (_, i) => world(rim[Math.round((i * rim.length) / N)])).flat()));
    for (let i = 0; i < N; i++) { const j = (i + 1) % N; tri.set([i, j, i + N, j, j + N, i + N], 6 * i); }
    return { pos, n: 2 * N, tri, m: 2 * N };
  }
  /** The bare figure in a painted one, for its names: what stands behind a sheet of it is not seen, as under Plain. (A ball hides by itself: gl3-names.js, labelCovered) */
  const solid = (pose) => { let shade; return pose.pieces.some((p) => p.own?.length) ? { ...pose, shade: () => (shade ??= buildExtendedMesh(pose).shade) } : pose; };
  let paintedPose = null;
  /** The figure painted, where it stands: the same middle and the same frame. (named: the bare figure in it, which the marks of its cone points and corners stand by: gl3.js, paint) */
  function poseOfCoat(id) {
    // (one that is cut another way than it opens with stands where it stood before: the page's own shape is the same, page-body.js)
    const s = wornShape(homeOf(getModel()));
    if (!s) return null;
    if (paintedPose?.sheet !== s.sheet) paintedPose = { sheet: s.sheet, pose: { ...posedAs(id, s.centre, s.radius, { up: upOf(s.sheet.pose) }), named: solid(s.sheet.pose) } };
    return paintedPose.pose;
  }
  /**
   * The page's own shapes for their small pictures, as the stage has them: `id` '' its figure, or the drawing that it opens with. What is not made yet is made a step at a time (`made`), and until it is
   * there they have a sign. (They are asked of the surface as it opens: one that is cut is the same in small.)
   */
  let making = null;
  const recordOf = (id) => (making?.st === getModel()?.st ? making.of.get(id) ?? null : null), tried = (id) => making?.st === getModel()?.st && making.of.has(id);
  /** A step of making it. true: there is more to do. */
  function made(id) {
    const m = getModel();
    if (!m || !m.st) return false;
    if (making?.st !== m.st) making = { st: m.st, of: new Map(), steps: null };
    if (making.of.has(id)) return false;
    try {
      const home = homeOf(m);
      if (id) making.of.set(id, printedNow(home, null)); else {
        making.steps ??= placesOf(home);
        for (const until = nowMs() + STEP; ;) { if (making.steps.next().done) break; if (nowMs() >= until) return true; }
        making.of.set('', wornShape(home));
      }
    } catch { making.of.set(id, null); }
    return false;
  }
  const { paint, inkName } = createSurfacePics({ stage, sigNow, surfaceKey, recordOf, maker });

  /** What is still to be drawn or worked out is done a piece at a time, after the press has been answered. */
  function later(jobs) {
    const mine = ++work;
    // (a job that answers true has more to do, and comes again)
    const step = () => { if (mine !== work) return; const job = jobs.shift(); if (!job) return; try { if (job() === true) jobs.unshift(job); } catch { /* a picture less */ } setTimeout(step, 0); };
    setTimeout(step, 0);
  }

  function syncKey() {
    if (!key) return;
    const all = list();
    if (!all.length) { keyFor = ''; key.hidden = true; if (star) star.hidden = true; close(false); return; }
    const id = marked(), want = `${surfaceKey()}|${id}|${inkName()}`;
    key.hidden = false;
    if (want === keyFor) { ownFace(id, want); return; }
    keyFor = want;
    const name = all.find((d) => d.id === id)?.name ?? figureName(sigNow());
    const says = exceptionOf(all.find((d) => d.id === id)?.base, sigNow());
    key.title = says ? `${name}. ${says}` : name;
    key.setAttribute('aria-label', `Drawings of this surface. In front: ${key.title}`);
    if (star) { star.hidden = !says; star.dataset.tells = says; star.setAttribute('aria-label', says); star.setAttribute('aria-expanded', 'false'); }
    const pic = key.querySelector('.sv-face');
    if (!pic) return;
    pic.classList.toggle('sv-starred', !!says);
    paint(pic, id, KEY_PX, cordsOf(id), 'key');
    ownFace(id, want);
  }
  /** The page's own shape has a sign on the key until its picture is made: a step at a time, once the page has answered, and only while the Surface is in sight. */
  let facing = '';
  function ownFace(id, want) {
    if (facing === want || (id && !movingShapes[id]) || tried(id) || !inSight()) return;
    facing = want;
    const step = () => {
      if (keyFor !== want || !inSight()) { if (facing === want) facing = ''; return; }
      if (made(id)) { setTimeout(step, 0); return; }
      facing = '';
      const pic = key.querySelector('.sv-face');
      if (pic) paint(pic, id, KEY_PX, undefined, 'key');
    };
    setTimeout(step, WAITS);
  }

  /** A drawing's tile: its picture (still to be painted), and its name under it. */
  function tileOf(d) {
    const tile = document.createElement('button'), pic = document.createElement('span'), t = document.createElement('span'), says = exceptionOf(d.base, sigNow());
    tile.type = 'button'; tile.className = 'sv-tile'; tile.dataset.sv = d.id; tile.setAttribute('role', 'radio'); tile.title = says ? `${d.name}. ${says}` : d.name;
    pic.className = says ? 'sv-pic sv-starred' : 'sv-pic'; pic.setAttribute('aria-hidden', 'true');
    t.className = 'sv-name'; t.textContent = brokenName(d.name);
    // Scale down labels containing long single words (e.g. Dodecahedron, Pseudosphere) so they do not break mid-word inside 88 px tiles.
    if (d.name.split(/\s+/).some((w) => w.length >= 11)) t.style.fontSize = '10.8px';
    tile.append(pic, t);
    return { tile, pic };
  }
  function syncBoard() {
    if (!open) return;
    const all = list(), id = marked(), want = `${surfaceKey()}|${figureName(sigNow())}|${inkName()}|${all.map((d) => d.id).join()}`;
    if (want !== boardFor) {
      boardFor = want;
      const had = board.contains(document.activeElement);
      board.textContent = '';
      const last = [];
      maker.rest('board');
      for (const d of [{ id: '', name: figureName(sigNow()) }, ...all]) {
        const { tile, pic } = tileOf(d);
        board.append(tile);
        const own = !d.id || !!movingShapes[d.id];
        if (own) { paint(pic, d.id, TILE_PX, undefined, 'board'); last.push(() => made(d.id), () => { paint(pic, d.id, TILE_PX, undefined, 'board'); }); } else paint(pic, d.id, TILE_PX, d.cords, 'board');
      }
      later(last);
      // (and then the drawings themselves, so that the press that asks for one is answered at once)
      maker.ahead(all.map((d) => d.id).filter((id) => !movingShapes[id]));
      if (had) focusQuiet(chosenIn(board));
    }
    for (const b of board.children) { const on = b.dataset.sv === id; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; }
  }

  const overPicture = board?.parentElement;
  /** The board is put where it leaves the drawing in sight: over the picture beside it, or under the bar, as tall as the window has room there. */
  function place() {
    if (!open || !bar) return;
    const clear = room(), under = window.innerHeight - footOf(document) - boxOf(bar).b - 14, isUnder = !!clear && !hasBothBeside(...clear) && under >= ROW, at = isUnder ? bar.parentElement : overPicture;
    if (board.parentElement !== at) at.append(board);
    board.style.maxHeight = isUnder ? `${Math.floor(under)}px` : '';
    if (isUnder && under < LOW) board.dataset.low = '1'; else delete board.dataset.low;
  }
  if (typeof window !== 'undefined') window.addEventListener('resize', place, { passive: true });

  function openBoard() {
    if (!key || !board || open || key.hidden) return;
    closeOthers();
    open = true; boardFor = '';
    place();
    board.hidden = false;
    key.setAttribute('aria-expanded', 'true');
    syncBoard();
    const tile = chosenIn(board);
    focusQuiet(tile);
    // (a board of twenty is longer than a phone has room for: it opens at the one that is in front)
    if (tile) board.scrollTop = tile.offsetTop - (board.clientHeight - tile.offsetHeight) / 2;
    record('surface-views', { to: 'open' });
  }
  /** The board is up, or what the star tells: both go at Escape, wherever the keyboard is (page-keyboard.js). */
  const tells = () => star?.getAttribute('aria-expanded') === 'true', tell = (on) => star?.setAttribute('aria-expanded', String(on)), isUp = () => open || tells();
  function close(restoreFocus = false) {
    // (a star that keeps the keyboard goes on telling: page.css)
    if (tells()) { tell(false); if (restoreFocus) star.blur(); }
    if (!open) return;
    open = false; work++;
    maker.rest('board');
    board.hidden = true;
    key.setAttribute('aria-expanded', 'false');
    if (restoreFocus) focusQuiet(key);
    record('surface-views', { to: 'close' });
  }

  /** Put a drawing in front ('' or 'figure': the page's own figure). false: the surface has no such drawing. */
  function set(id, quiet = false) {
    id = id === 'figure' || !id ? '' : String(id);
    if (id && !list().some((d) => d.id === id)) return false;
    const k = surfaceKey();
    if (now() === id) return true;
    chosen.set(k, id);
    selected = id;
    // (where two taps have taken the one before aside, that was about a place of it: gl3.js)
    stage.another?.();
    syncKey(); syncBoard();
    redraw();
    // Seal the old drawing and update the address before recording the
    // gesture that introduces the new one.
    if (!quiet) { changed(); record('surface-view', { to: id || 'figure' }); }
    return true;
  }

  /** A tile is pressed. The scissors cut the page's own shape, so they are put away for a drawing: under them its tile would do nothing that one sees. (The one chosen before they were taken up is chosen still, and set says nothing of it.) */
  function bring(id) {
    if (scissors()) putAway();
    set(id);
    syncKey(); syncBoard();
  }

  /** The page takes up a surface. sv: what its address says of the drawing ('' the figure); null where no address speaks, and the choice made for this surface before holds. */
  function load(sv = null) {
    if (sv !== null && sv !== undefined) {
      const k = surfaceKey();
      // (a link from before a drawing was made anew under another name)
      sv = RENAMED[sv] || sv;
      if (sv === 'figure') chosen.set(k, '');
      else if (sv && list().some((d) => d.id === sv)) chosen.set(k, sv);
      else chosen.delete(k);
    }
    selected = now();
    if (selected) asked(selected);
    keyFor = '';
    syncKey();
    if (open && !list().length) close(false); else syncBoard();
  }

  /**
   * What the Surface draws now: { pose, anew } (asked once for each picture of it). pose: the drawing's (gl3-model.js), or null for the page's own figure.
   * anew: it is another than at the last picture, and is framed at once, not eased to: it is another thing, not the
   * same thing grown.
   */
  function drawing() {
    const id = inFront(now()), painted = id ? '' : coated(), anew = id !== shown;
    // (where the key stands aside, under Unfold and Zip it up, it takes its board with it: it does not come back open)
    if (open && aside()) close(false);
    // (another thing in front than at the last picture, whoever asked: a tile, the scissors, Zip it up closing. The
    // page is told before it is drawn, so that its meter of pops does not take the change for a fault)
    if (anew || painted !== shownCoat) swapped(!anew && !!painted);
    shown = id; shownCoat = painted;
    closes();
    syncKey();
    if (open) syncBoard();
    return { pose: asCut(id ? (id === 'cylinder' ? withEnds(poseOf(id)) : poseOf(id)) : painted ? poseOfCoat(painted) : null), anew };
  }

  if (key && board) {
    key.addEventListener('click', (ev) => { ev.stopPropagation(); if (open) close(false); else openBoard(); });
    board.addEventListener('click', (ev) => {
      const b = ev.target instanceof Element ? ev.target.closest('.sv-tile') : null;
      if (!b) return;
      // (the tile of the drawing in front has nothing to put there: the choice is made, and the board goes. No press
      // does nothing. detail 0: the press was a key's, and the keyboard goes back to the key)
      if ((b.dataset.sv || '') === marked()) close(ev.detail === 0); else bring(b.dataset.sv || '');
    });
    board.addEventListener('keydown', (ev) => walkList(ev, [...board.children], (b) => { b.focus(); if ((b.dataset.sv || '') !== marked()) bring(b.dataset.sv || ''); }));
    dismissOutside((ev) => (open && ev.target instanceof Element && !ev.target.closest('#sv-board') && !ev.target.closest('#sv-key') ? {} : null), () => close(false));
  }

  // (the star beside the key: what is in front is made of copies of the surface. The pointer on it reads why, and so does a tap, until the next press elsewhere)
  if (star) {
    star.addEventListener('click', (ev) => { ev.stopPropagation(); tell(!tells()); });
    dismissOutside((ev) => (tells() && ev.target instanceof Element && !ev.target.closest('#sv-star') ? {} : null), () => tell(false));
  }

  registerApi({
    surfaceViews: {
      list: () => list().map((d) => d.id),
      now,
      set: (id) => set(id),
      open: openBoard,
      close: () => close(false),
      state: () => ({
        // (key: the key is on the page to be pressed, not only wanted: page.css puts it away while the figure is worked on)
        key: !key.hidden && key.getClientRects().length > 0,
        offered: list().length > 0,
        open,
        now: now(),
        // (front: what the next picture of the Surface shows, '' the figure; shown: what its last picture did)
        front: inFront(now()),
        shown,
        coming: coming(),
        made: maker.state(),
        list: list().map((d) => ({ id: d.id, name: d.name })),
        figure: figureName(sigNow()),
        star: star && !star.hidden ? star.dataset.tells : '',
        tiles: [...board.children].map((b) => ({ id: b.dataset.sv, name: b.querySelector('.sv-name').textContent.replaceAll('\u00ad', ''), star: !!b.querySelector('.sv-starred'), on: b.getAttribute('aria-checked') === 'true', pic: !!b.querySelector('.sv-pic').dataset.pic })),
      }),
    },
  });

  // Only set and load change the selection. Avoid reading the signature
  // on every telemetry sample. Cut and the guests keep the choice in sv=.
  const front = () => inFront(selected) || coat() || 'figure';
  function addressId(tab) {
    const id = now(), printedId = printedShape(getModel());
    if (!printedId || isPainted(printedId)) return id;
    // The default printed shape need not lengthen a Pattern link. Other choices (including figure) stay explicit.
    if (id !== printedId) return id || 'figure';
    return tab === 'surface' ? id : '';
  }
  /** The surface has a drawing that it had not when it was taken up (page-body.js). */
  const drawn = () => { selected = now(); };
  return { now, front, coat, coated, addressId, set, load, drawn, drawing, coming, close, picture: paint, rest: maker.rest, isUp, sync: () => { keyFor = ''; boardFor = ''; syncKey(); syncBoard(); } };
}

/** The key and its board as the page has them. The scissors, Unfold and Zip it up work on the figure: while any of them is up, it is in front. */
export function createPageSurfaceViews({ page, parts, dom: { $ } }) {
  const { meters, guests } = parts, print = page.print;
  // (with the scissors on, the painted drawing stays only where it is the picture in front: beside a pattern in front
  // nothing paints it, so the small pane has the figure and its cuffs. His note of Tue 22 Dec 2026)
  // (a drawing keeps its print under the scissors: his note of Sat 19 Dec 2026, 15:17. The page's own figure is what they cut: it comes apart there, with its names and its
  // points to tap, and so stands bare)
  // (since his note of that night, 23:06, every closed shape that can be cut as it stands is: it comes apart along its cuts, in its print, with its names and its points to tap, and with
  // the loop on it. What is left are the shapes that nobody can cut, 442 and 23∞: they keep their print as well, his yes of the same day, with two points chosen too. Till Thu 24 Dec 2026 they went
  // bare at the second tap. A round one, 532 or ×, has it where the print is a rule: a picture is drawn for the small pane then, from where the Pattern stands, and has one half of the globe, while the
  // tile that the ball wears may lie on the other: it was torn there)
  const figureKeeps = () => !page.figure.phases.length && wornUnderScissors(page.view.m) && (page.view.m.kind !== 'S' || !!skinPrint(page.view.m, print.kind, { cut: print.cut, dark: true }));
  const keepPrintOnDec = () => page.layout.decomposing && !!printedShape(page.view.m) && (parts.body.has() || (page.layout.mainTab === 'surface' && !print.unpainted && (!isPainted(printedShape(page.view.m)) || figureKeeps())));
  /**
   * Under Plain the bare figure comes back once the scissors are away. Until Thu 24 Dec 2026 the shape that is cut kept its place for good. While the rims still close the page draws every picture, to see when they have. Then that
   * shape is let go, its last picture going over the bare one's, and the page stands as it did before the scissors, for Unfold too. (The next press of them finds another made ahead: page-body.js.) Only where the surface is as it
   * opens, and bare is the shape he was looking at (page-body.js, ownInPlain): else the one that was cut stays.
   */
  function closes() {
    const figure = figureOf(page.view.m), wasBare = () => print.unpainted && isPainted(figure.id) && !!figure.home && asItOpens(page.view.m, figure) && !parts.body.ownInPlain(page.view.m);
    const rests = () => figureOf(page.view.m) === figure && !page.layout.decomposing && !guests.unfNow() && !guests.zipNow()?.shows() && (figure.isLent || wasBare());
    // (another drawing is chosen: it comes back once the rims have closed, and nobody else asks for that picture)
    if (figure && !page.layout.decomposing && !guests.unfNow() && !guests.zipNow()?.shows() && !(figure.isLent || wasBare()) && parts.surfaceViews.now() !== (isPainted(figure.id) ? '' : figure.id)) {
      if (figure.apart || figure.moving) { page.pane.dirty3 = true; request(); } else parts.print.syncTorus();
      return;
    }
    if (!figure || !rests()) return;
    // (where he has put another drawing in front meanwhile nobody closes its rims any more, or sees them)
    const goesOn = () => (!!figure.apart || figure.moving) && parts.surfaceViews.front() === figure.id;
    if (goesOn()) { page.pane.dirty3 = true; request(); return; }
    // (closed, the donut of the scissors is the stage's own, point for point, and a print that runs goes on on that from picture to picture. Under its last one the Jets stood still for a moment, and were seen twice for a quarter of a
    // second. Where their colours lie another way round there: torus-print.js, reset)
    const runs = () => figure.isLent && !print.unpainted && runsOn(print.kind);
    afterPicture('bare again', () => { if (rests() && !goesOn()) { if (!runs()) parts.stage.keepLast?.(); parts.body.letGo(); parts.print.syncTorus(true, false); } return false; }, 8);
  }
  /**
   * Are the scissors at work, on or still closing what they had opened? What they cut is the page's own shape, whichever model was in front when they were taken up: with Costa's surface there, or a
   * coffee mug, a press of them did nothing that one sees, from Sun 20 to Mon 28 Dec 2026. The model comes back once the rims have closed (the stage closes those of the shape that it draws).
   */
  const cutting = () => { const figure = figureOf(page.view.m); return page.layout.decomposing || (!!figure && (!!figure.apart || !!figure.moving)); };
  const figureOnly = () => (page.layout.decomposing && !keepPrintOnDec()) || !!page.figure.guestFrame || !!page.figure.guestFigure || !!guests.zipNow()?.covers() || !!(guests.unfNow() && !guests.unfNow().onTorus());
  const beaded = new WeakMap();
  /** Under Plain the corners of the shape that is cut have their beads (body-tints.js): their names stand so much farther out than on one that wears a print. (A corner at infinity has none, and its name stood past the picture's edge by that) */
  function besideBeads(p) {
    if (!print.unpainted || !p?.named?.marks) return p;
    const ideal = new Set(featuresOf(page.view.m).filter((x) => x.kind === 'ideal-corner').map((x) => x.key));
    const clear = (q) => { const d = Math.hypot(...q.at.map((v, i) => v - q.x[i])); return q.number || !(q.order || /^k/.test(q.key)) || ideal.has(q.key) || !(d > 0) ? q : { ...q, at: q.at.map((v, i) => v + (BEAD_ROOM / d) * (v - q.x[i])) }; };
    if (!beaded.has(p)) beaded.set(p, { ...p, named: { ...p.named, marks: (cam) => p.named.marks(cam).map(clear) } });
    return beaded.get(p);
  }
  /** How much of the picture is clear, wide and high, px. (Asked of the page and not of the stage, which knows of another pane with its next picture: a phone that was turned upright had the board over the drawing, for its own pane still was the wide one) */
  function clearOf() { const { width, height } = parts.layout.frontPane() ?? {}; return width > 2 && height > 2 ? [openCanvasBounds($('c3'), width, height).openW, height] : null; }
  return createSurfaceViews({
    key: $('sv-key'), board: $('sv-board'), bar: $('print-pick')?.closest('.win-bar'), room: clearOf, star: $('sv-star'), stage: parts.stage, inSight: () => parts.layout.shown3(), getModel: () => page.view.m, asCut: (p) => besideBeads(parts.body.pose(p)),
    figureOnly,
    scissors: () => page.layout.decomposing, putAway: () => parts.layout.setDecompose(false),
    aside: () => !!page.figure.guestFrame || !!page.figure.guestFigure || !!guests.zipNow()?.shows() || !!guests.unfNow(),
    // (what Unfold opens on the stage is the page's own shape, whichever drawing was in front when the key was pressed. That one comes back after. Until Thu 24 Dec 2026 the strip played to its end over it,
    // and nothing opened. Under the scissors too, unless what they work on is the bare figure: ∗∗ and its kind)
    foremost: () => (guests.unfNow()?.onTorus() || (cutting() && !figureOnly()) ? printedShape(page.view.m) || '' : ''),
    // (Unfold's sheet lies on the figure, and the two wear one print. What is cut or zipped is the page's own, and wears none)
    worked: () => (page.layout.decomposing && !keepPrintOnDec()) || !!guests.zipNow()?.covers(),
    // (Plain, the figure is drawn bare; but it opens as with any print, by the same mesh, and the shape that is cut has its own: torus-print.js)
    bare: () => print.unpainted && !parts.body.has() && !guests.unfNow()?.onTorus(),
    closes,
    redraw: () => { parts.print.syncTorus(); meters.markViewSwitch(); page.pane.dirty3 = true; request(); },
    changed: () => { if (page.view.m && !page.figure.addrQuiet) parts.url.address(); },
    // (toCut: the shape that is cut comes in the bare figure's place, as the scissors are taken up. The stage has the bare one's picture still)
    swapped: (toCut) => {
      if (toCut && print.unpainted && parts.body.has()) parts.stage.keepLast?.();
      // The scissors and the guest views can also change the drawing.
      meters.getSkipLog()?.onViewChange('surface-view');
      meters.fidelity.resetMetrics();
      meters.fidelity.suppress(450);
    },
    record: (op, detail) => { meters.getSkipLog()?.recordEvent(op, detail); },
    closeOthers: () => parts.popups.closePopups('sv'),
  });
}
