// fluid-gl-warm.js — what each of the engine's programs draws into, and the first draws that come of it (first-draw.js): so that
// each program has been drawn with, once in each of its ways, before a frame needs it.
//
// The ways stand beside a program's sources, by the names below: `into: 'shutter shown'` (fluid-gl-compile.js, SPECS; the hand's,
// the film's, the sparks', the bloom's and the zoom windows' beside their own). A program with a new target has its name written there.

import { drawFirst, nameOfTexts, turnsOf } from './first-draw.js';
import { bindInkBlock } from './fluid-gl-ink.js';
import { keepsPlaces } from './fluid-gl-first.js';

const bytes = (gl, internal = gl.RGBA8) => ({ internal, format: gl.RGBA, type: gl.UNSIGNED_BYTE });
const OVER = ['ONE', 'ONE_MINUS_SRC_ALPHA'];

const WAYS = {
  // the fluid's own fields, and the tables that a step reads them by
  vel: ({ velFmt }) => ({ into: velFmt }),
  dye: ({ dyeFmt }) => ({ into: dyeFmt }),
  scalar: ({ scalarFmt }) => ({ into: scalarFmt }),
  // (an ink that is made in two goes, with a depth under it: fluid-turn-gl.js, inTwoGoes)
  left: ({ dyeFmt }) => ({ into: dyeFmt, isDeep: true }),
  table: ({ lutFmt }) => ({ into: lutFmt }),
  // (the ink's table of the fold is of another kind where the card has one of two numbers a texel: fluid-gl-grids.js, foldDyeGrid)
  inkTable: ({ lutFmt, foldDyeFmt }) => ({ into: foldDyeFmt === lutFmt ? undefined : foldDyeFmt }),
  // (a step's ink is laid over the ink there is, and its program reads a block that is there from the first ink on. Which of its blocks that is the card is asked at once, and not behind the draws that come before this one)
  ink: (ctx, piece, made) => { bindInkBlock(ctx.gl, made); return { into: ctx.dyeFmt, blend: OVER, before() { ctx.ink.seat(); } }; },
  // the sparks' layer, faded and drawn in
  fade: ({ dyeFmt }) => ({ into: dyeFmt, blend: ['ZERO', 'CONSTANT_COLOR'] }),
  points: ({ gl, dyeFmt }) => ({ into: dyeFmt, blend: ['ONE', 'ONE'], max: gl.MAX !== undefined }),
  // the places kept for a sharp picture; and with the cusps' beside them, on a piece that has any. Such a one asks for the plain kind at the lowest level alone, where its cusps are shown no more (`rare`, fluid-gl-compile.js); a card in its line makes it with the first picture all the same
  uv: (ctx, piece) => ({ into: piece?.cusps?.length && ctx.displayUvCuspFmt && ctx.sparesFirst?.() ? undefined : ctx.displayUvFmt || undefined }),
  uvCusps: ({ displayUvCuspFmt }, piece) => ({ into: (piece?.cusps?.length && displayUvCuspFmt) || undefined }),
  partner: ({ displayUvFmt, lutFmt }) => ({ into: displayUvFmt || lutFmt }),
  // a sharp picture of the hyperbolic plane that is folded straight into the one that is shown: of a piece whose places are not kept
  straight: (ctx, piece) => ({ into: keepsPlaces(ctx, piece) ? undefined : bytes(ctx.gl) }),
  // the faces of the ball's cubes, one, three or six to a pass (the film's: the ball's own programs say it with their batch)
  faces1: ({ dyeFmt }) => ({ into: dyeFmt }), faces3: ({ dyeFmt }) => ({ into: Array(3).fill(dyeFmt) }), faces6: ({ dyeFmt }) => ({ into: Array(6).fill(dyeFmt) }),
  scalars1: ({ scalarFmt }) => ({ into: scalarFmt }), scalars3: ({ scalarFmt }) => ({ into: Array(3).fill(scalarFmt) }), scalars6: ({ scalarFmt }) => ({ into: Array(6).fill(scalarFmt) }),
  // a sharp picture and its first pass, under the shutter; and the picture that is shown, in the bloom's scene or on the canvas
  shutter: ({ gl, srgbFboCap }) => ({ into: bytes(gl, srgbFboCap ? gl.SRGB8_ALPHA8 : gl.RGBA8) }),
  shown: ({ gl }) => ({ into: bytes(gl) }),
  tent: ({ gl }) => ({ into: bytes(gl), blend: ['CONSTANT_COLOR', 'CONSTANT_COLOR'] }),
  // the ball's window of finer ink, laid over the ball
  over: ({ gl }) => ({ into: bytes(gl), blend: OVER }),
  // (WebKit keeps the canvas in another order of bytes. Nothing is drawn on it once it holds a picture)
  canvas: ({ gl, renderCount }) => ({ into: renderCount ? bytes(gl) : null }),
};

/**
 * The first draws of a batch of programs, for compileBatchAsync (its `firstDraws`). specs: what the batch was begun with. piece:
 * the piece of surface they are for. running: a picture moves meanwhile (first-draw.js, turnsOf). ways: 'into', or a part of it, or 'moved' (fluid-gl-compile.js, SPECS).
 * Those that were made stand on the program (`drawn`), and with `ways` of 'rare', or `left`, only what is left of them is given.
 */
export const firstDrawsOf = (ctx, specs, { piece = null, running = false, ways = 'into', left = ways === 'rare' } = {}) => (idx, made) => {
  const [vs, fs, opts] = specs[idx], out = [];
  for (const name of opts?.[ways] ? opts[ways].split(' ') : []) {
    const way = WAYS[name](ctx, piece, made);
    if (way.into === undefined || (left && made.drawn?.has(name))) continue;
    out.push({
      weight: vs.length + fs.length, running, key: nameOfTexts(vs, fs) + name + (way.into ? '' : ' bare'),
      draw() { way.before?.(); drawFirst(ctx.gl, ctx.emptyVao, made, way); (made.drawn ??= new Set()).add(name); },
    });
  }
  return out;
};
/** Whether the card has made all that comes of one of them on an earlier visit. */
export function isMetWith(ctx, spec, piece, ways = 'into') {
  const turns = turnsOf(ctx.gl), draws = firstDrawsOf(ctx, [spec], { piece, ways })(0, null);
  return draws.length > 0 && draws.every(({ key }) => turns.isMet(key));
}
