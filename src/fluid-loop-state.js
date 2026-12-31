// fluid-loop-state.js — what the parts of the fluid's loop (fluid-loop.js) know together: one record, made once for a loop
// and handed to each of them. What only one part writes and reads is that part's own.

import { JETS_NOZZLE } from './nozzle.js';
import { JETS_VISCOSITY } from './viscosity.js';
import { MULTISCALE_DEFAULT } from './fluid-quality.js';

export const createLoopState = () => Object.seal({
  // ---- what a hand does on the picture: draw, or pan it (the Jets and the Clocks start in pan; the draw key turns the pencil on)
  fluidMode: 'draw', jetsMode: 'pan', clocksMode: 'pan',

  // ---- how the print is set
  jetsLook: '',                              // `glow` or `fill` (jet-look.js, setJetLook)
  styleOverrides: {},                        // the settings of the Jets' style that are not the look's own (jet-style.js)
  jetsViscosity: JETS_VISCOSITY,
  jetsNozzle: JETS_NOZZLE,                   // how large the nozzles are (nozzle.js)
  jetsMultiscale: MULTISCALE_DEFAULT,        // page-wide multiscale toggle (ONE_SCALE when false)

  // ---- the piece of surface the fluid is kept on (fluid-domain.js), and the word it goes by
  fluidDomain: null, fluidDomainKey: '',

  // ---- what streams into it
  jetSet: null,                              // the jets and the wells, the Waves' equation on its piece (`fields`), or the Ripples' pebbles (`waves`)
  jetClock: 0,                               // its time, seconds
  turnGain: 0,                               // how much is shown of the ink that is going to be caught: nothing till the engine holds a period of film, then all of it
  turnBack: null,                            // for each jet, whether it stands in a copy that runs backwards
  turnCatches: false,                        // whether those jets catch: they blow like the others till the solve finds the flow, and lay nothing from then on
  fieldLook: { equation: null, size: null, shape: null },   // the Waves' equation, how large its waves are, and its own third number (fields.js; null: as the page opens)
  wavesHeld: false,                          // for the checks and for stills: the Waves' or the Ripples' clock stands at a moment that was asked for (orbiflow.waves().seek)

  // ---- what the next frame owes
  fluidNeedsRender: true, fluidOverlayDirty: true,
  needsSeed: false, seedRemaining: 0,        // an empty field of a stopped print is seeded, this many steps still
  brushPending: false,                       // a stroke has laid ink that no step has carried
  hasOverlayInk: false,                      // the Clocks have ink over them
  awaited: false,                            // a print has been put on, or a surface opened, whose programs are being made: what stood before stands until its first picture (fluid-loop.js, arrive)
  stepFrame: 0,                              // the frames the loop has drawn
});
