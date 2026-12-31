// fluid-display-plain.js — the display's programs for a plain picture: of a surface without cusps, funnels and inks that go over its walls, and not zoomed into. Their texts are told so, and which text a picture takes is found out here alone.
//
// The display draws every picture of a surface with one text: the inks of the cusps, the turns of a colour symmetry, the charts of a flat surface, the window of a zoom with its stars, the slope of the ink under one. A first visit's pictures have none of it on 49 of the catalogue's 81
// hyperbolic surfaces and on every flat one, and a card that is new to the page built all of that before it drew the first: on an M4 0.21 s of the opening's first picture, and 0.17 s once that moved (Wed 30 Dec 2026). Told of what there is not (gl-utils.js, withFacts) it takes 0.09 and 0.07.
// So a card that has not met them is given these first. The whole ones are linked behind the first picture, and are drawn with for the first time when somebody asks for more than a plain picture shows (fluid-gl-compile.js, hasWhole), or has the list of the surfaces open, where four in ten of the hyperbolic ones have cusps or funnels (bringSpared): who looks and drags never does.
//
// A fact that does not hold paints a wrong picture. So what the facts are about is found out once for a picture (choosePlain, chooseFlatPlain), and what the programs are told of it goes by that. The tests' cards refuse a draw that is told another value than its text has (test/_gl-mock.js, tools/lib/page-twin/card.mjs).

import { DISPLAY_VS, DISPLAY_H_FAST_FS, BAKE_DISPLAY_UV_FS, DISPLAY_CACHED_H_FS, DISPLAY_E_FS } from './fluid-shaders-display.js';

/** One place to a pixel: a picture that stands, and the sharp one that the passes of a moving frame's shutter average (fluid-display-hyp-shut.js, fluid-display-flat-shut.js). */
export const SHARP = { uTaps: '0', uOpen: '0.0' };

/** Of a hyperbolic surface; and of a view of it that is not zoomed into. (Not which chart, of a flat one either, so that no chart waits for another text: all of them in one cost an M4 4 to 7 ms here, and there some 35 at each of two first draws. Nor that no stars are laid over the ink: that comes and goes as a figure wears it.) */
const PIECE = { uCuspCount: '0', uColorSym: '0', uSheets: '0', uHasFunnel: '0' };
const FAR = { uDeepAxis: 'vec4(0.0, 1.0, 0.0, 0.0)', uHypChildParams: 'vec2(0.0)', uReliefRead: '0.0' };
/** Of a view of a flat one, a wallpaper, a strip or a rosette. */
const FLAT = { uChildRect: 'vec4(0.0)', uChildDyeRes: '0.0', uChildStarGain: '0.0', uReliefRead: '0.0' };

/**
 * Each under the name of the whole one that it stands in for, with its `facts` (fluid-gl-compile.js, specFor, writes them in). `left`: how much of the text a card then builds, by what the first draws of the two take on an M4, for how long a program will take is told by its length (first-draw.js). (The one that finds the pixels' places knows nothing of the view: it does for a zoom as well.)
 */
export const PLAIN_PROGRAMS = {
  bakeDisplayUvP: [DISPLAY_VS, BAKE_DISPLAY_UV_FS, { facts: PIECE, left: 0.7, wall: true, into: 'uv' }],
  displayCachedHP: [DISPLAY_VS, DISPLAY_CACHED_H_FS, { facts: { ...PIECE, ...FAR }, left: 0.3, into: 'shown' }],
  displayHFastP: [DISPLAY_VS, DISPLAY_H_FAST_FS, { facts: { ...SHARP, ...PIECE, ...FAR }, left: 0.4, wall: true, into: 'shutter' }],
  displayEP: [DISPLAY_VS, DISPLAY_E_FS, { facts: { ...SHARP, ...FLAT }, left: 0.6, into: 'shutter shown', atRest: 'shown', moving: 'shutter' }],
};
/** They, by the kind of surface. */
export const PLAIN = { H: ['bakeDisplayUvP', 'displayCachedHP', 'displayHFastP'], E: ['displayEP'] };

/** Is it a surface of which its programs have no more to know than those say? (By what they are told: two inks whose copies lie on the fluid's grid are none of the display's business, and a copied piece with cusps or funnels has a veil: fluid-veil.js. `cusps`: are the inks of its own cusps in the picture? They have a solver of their own, and until that is there, and the whole texts with it, it is drawn without them, as a plain one: mayShowCusps.) */
export const isPlainPiece = (d, cusps = true) => !!d && (d.kind === 'E' || !((cusps && d.cusps?.length) || d.colorSym || d.hasFunnel || d.tips?.length || d.cuffs?.length));

/** From this zoom on the ink's relief goes by the ink beside each pixel (inkSlope, fluid-shaders-parts-h.js). */
export const RELIEF_FROM = 1.25;

/**
 * May a picture show what the short text of its display has not? Not until the whole one is there, which is asked for here; and so long the window of a zoom does not open. Yes, where there is no short one.
 */
export const mayAskMore = (ctx, kind) => !ctx.isShort?.(kind) || ctx.hasWhole(kind);
/** The same of the inks of a surface's cusps, whose places the short text of those does not find either. */
export const mayShowCusps = (ctx) => !ctx.isShort?.('H') || ctx.hasWhole('H', true);

/**
 * Which text this picture of the hyperbolic plane takes (F: fluid-display-hyp.js), and what is laid over its ink:
 *   F.isPlain       it is drawn by the short one
 *   F.readsRelief   five looks more at every pixel: in a picture that stands and is zoomed into, where one sees an edge of the ink so near, or that shows a film, whose edges are so short. (A moving one is averaged. Nor in one that a figure wears, which stands nearer only to have more pixels where that reads it)
 *   F.laysStars     the sparks and the specks are laid over the piece's own ink, which has none of them where they have a grid of their own (fluid-sparks-gl.js, apart). A film's picture has them
 * The slope is not read while the whole text is on its way. What there is no picture without (another surface, a view past 16 times, a window that is open) waits for it (fluid-gl-compile.js, needsWhole).
 */
export function choosePlain(ctx, frame, F) {
  const film = !!ctx.filmShown?.(), relief = F.filter === 0 && !ctx.dyeOnly && !frame.shut && ((frame.zoom > RELIEF_FROM && !ctx.worn) || film);
  F.isPlain = !!ctx.isShort?.('H') && isPlainPiece(ctx.currentDomain, F.hasCusps) && !frame.G.deep && !F.hypChildOn && !(relief && ctx.hasWhole('H'));
  F.readsRelief = relief && !F.isPlain;
  F.laysStars = !!ctx.sparks?.apart && !film;
}
/** The same for a flat surface (F: fluid-display-flat.js). Its relief is read in a film's picture alone, and its stars belong to the window. */
export function chooseFlatPlain(ctx, frame, F) {
  const relief = !ctx.dyeOnly && !!ctx.filmShown?.();
  F.isPlain = !!ctx.isShort?.('E') && !F.zoomChildOn && !(relief && ctx.hasWhole('E'));
  F.readsRelief = relief && !F.isPlain;
}

/** The display's program `key` for that picture; and the one that finds the places of its pixels. */
export const displayOf = (ctx, key, F) => (F.isPlain && ctx.shortProgram(key)) || ctx[key];
export const bakeOf = (ctx) => (isPlainPiece(ctx.currentDomain, ctx.cuspsShown) && ctx.shortProgram?.('bakeDisplayUvP')) || ctx.bakeDisplayUvP;
