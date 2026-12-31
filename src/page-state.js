// page-state.js — the page's state. page.js makes it once, keeps it as `page` and hands it whole to its parts, and each
// of them reads and writes page.<record>.<field>. A new piece of state is one line here, in the record it belongs to.
//
// Each record is sealed, so a write to a name that is not here throws, and the seven are frozen together. A field's name
// stands in one record only. What has to be worked out from the page (its address, its elements) starts as undefined, and
// is set as page.js makes the parts, before anything asks for it. test/page-state.test.js holds all of this, and holds
// every page.<record>.<field> written in src/ to a field that is here.

import { defaultRiemannView } from './euclid-chart.js';
import { HOME_PRINT } from './print-kinds.js';

export function createPageState() {
  return Object.freeze({
    /** The surface, and how its pattern is looked at. */
    view: Object.seal({
      m: null,                              // the surface (model.js); its `kind` is H, E, S, or B for a bad orbifold
      feats: [],                            // its features, in the order of their colours (model.js, featuresOf)
      featAt: new Map(),                    // the same, by their keys
      geoStale: false,                      // a slider moved while the pattern was not shown: its geometry is made again when next asked for
      // The view of each kind of surface is kept while another kind is up. page-ask.js, activeChart: which of them is on.
      chartKind: undefined,                 // the hyperbolic chart (chart.js)
      sphereChart: undefined,               // the round one (sphere-chart.js)
      wallpaperChart: undefined,            // the flat ones (euclid-chart.js)
      friezeChart: undefined,
      rosetteChart: undefined,
      uhpAngle: 0,                          // which way the half-plane has its point at infinity
      zoomAxis: null,                       // the line that a zoom from a catalog's place keeps to in the half-plane (uhp-axis.js)
      riemannView: defaultRiemannView('wallpaper'), // how the Riemann sphere of a flat pattern is turned (euclid-chart.js)
      turnedBalls: {},                     // … and how that of a chart was left which is not in front, by its name (page-charts.js)
      riemannSubtype: 'wallpaper',          // the kind of flat pattern it was last set up for
      patZoom: 1,                           // the pattern's magnification
      patLogZoom: 0,                        // its logarithm, which goes on where the number itself is held back (hyp-deep-zoom.js)
      bandDepth: 0,                         // on the band (page-charts.js, THE BAND): how far its line lies under the middle
      bandLost: false,                      // that has to be looked up again
      home: [0, 0, 1],                      // the point that a hand's slide is kept straight about (hyp.js, straightStep)
      gone: [1, 0, 0, 0, 1, 0, 0, 0, 1],    // the picture's whole motion since it last stood at home
      trip: 0,                              // how far it has gone since, in all
      moves: 0,                             // how many times it has moved: a scene is good for one value of this
      movedAt: 0,                           // and when it last did
    }),

    /** What he has chosen. */
    choice: Object.seal({
      sel: [],                              // the ends chosen with the scissors, two at most
      over: 0,                              // which way round the two it goes, 0 the first (carve.js, Two ways)
      pv: null,                             // the cut that would part those two, shown before it is made
      active: null,                         // the cut whose card is pointed at
      card: null,                           // the catalog's card that the surface was opened from
      printWant: HOME_PRINT,                // the print he asked for, kept while a surface has to show another
      printExplicit: false,                 // the print that is up was his own choice, and nothing but he changes it
      printAside: null,                     // the print that waits while Unfold is open, which opens in the Quotient (page-print.js, forUnfold): { kind, plain: he had it under Plain }; null: none waits, or he has taken another since
      marksHis: null,                       // the marks as he set them, on or off; null while the print decides
      chartHis: null,                       // the view of the hyperbolic plane that he chose, which every surface opens in; null while each opens in its own (chart.js, defaultHypChart)
      openCut: null,                        // the cut whose card is open, where the cards are tabs
      // The place Reload goes to, by its id among the surface's named places (null: none, and Reload goes to Play's
      // generator or home). His note of Fri 18 Dec 2026, 09:37, of Reload's list: "it should remember it, so clicking
      // the center again should center at the same point." The address keeps it as `at=`. What changes it
      // (page-places.js): a place chosen in Reload's list (kept); the kept place's own key pressed again (put down, as
      // Play's list puts a path down); a path chosen in Play's list (put down: Reload then goes to that path's
      // generator, the later choice of the two); and (page-load.js) another surface (put down); an address. A cut that
      // takes the place away leaves the id with no place, which is none.
      centreAt: null,
    }),

    /** The pattern's print, and what is worked out for it. The painters are handed it whole. */
    print: Object.seal({
      kind: 'chain',                        // which print it is
      theta: [],                            // how far each figure is turned about its feature, in the order of view.feats
      size: [],                             // the size of each feature's figure, for the prints that draw figures (commas.js)
      shift: [],                            // how far along its waist the figure of a cut's end was slid, to stand clear of the others (placesFor)
      polys: [],                            // the outlines of the figures
      under: null,                          // and the shapes under them, where the print has some
      cornerSize: [],                       // the same three for the corners of a hyperbolic surface's mirrors, which are no features there
      corner: [],
      cornerUnder: null,
      cut: 'own',                           // the Pants' cut: the surface's own, or one of its ready-made cuts by name (pants-cuts.js)
      scrollFrame: null,                    // where the copies of Scrolls, Clocks and Draw, and the Waves' piece, stand after a cut moved (scroll-frame.js); null: where the surface puts them
      torusMode: '',                        // the Surface wears it: 'paint', 'tiled' while it is unfolded, 'plane' with nothing on it, or 'coming' while the figure is being made or waits for a fluid's first picture; '' when it does not
      unpainted: false,                     // he took it off the Surface (Plain): a coating only, the pattern keeps its print
      /** What the Surface shows, by the names of the list of prints: 'plane', the print's own, or '' for its figure. */
      get surfacePrint() { return this.torusMode === 'plane' ? 'plane' : this.torusMode === 'beside' ? '' : this.torusMode && this.kind; },
    }),

    /** What the hand is doing, and has just done. */
    hand: Object.seal({
      glide: null,                          // a move under way that brings a place to the middle
      pendingSlide: null,                   // a cut's slider has moved, for the next frame to take up: { id, was, before }
      slideUntil: 0,                        // until when that slider counts as moving
      slideRestTimer: 0,                    // the timer that brings it to rest
      probe: null,                          // what was in sight before it moved, to tell whether any of that moved: { id, before }
      probedSlideId: null,                  // the cut this was asked of, once a slide
      farCut: null,                         // the cut that moved with nothing of it in sight: the key that shows it is lit
      goCaught: false,                      // this press stopped Play, so its tap starts nothing
      twisting: null,                       // the cut whose twist is under the hand
      twistOff: 0,                          // the timer that lets go of it
      zKeyHeld: false,                      // Z is down: the wheel zooms
      inTick: false,                        // the loop is in its step for the hand and for Play
      lastWheelAt: -Infinity,
      lastInputAt: 0,
      lastGestureTouch: false,              // the last press was a finger's
    }),

    /** The Surface: its figure, and the guests that take the figure's place (Unfold, Zip it up). */
    figure: Object.seal({
      L: null,                              // the figure's layout at rest
      now3: null,                           // its layout as drawn, between two of them while a cut opens or closes
      phases: [],                           // the steps of that opening or closing still to come
      phaseAt: 0,                           // when the one under way began
      layoutStale: false,                   // a slider moved while the Surface was not shown: L is made again when next asked for
      eyeAt: null,                          // where the eye stood when the dashed line of a cut to come was drawn
      eyeSeen: null,                        // the eye's last place, as text: another one is a turn of the Surface
      guestEye: null,                       // tells the guest that the eye has moved
      guestOnce: null,                      // paints the print and turns the eye, with the guest drawn once for the two (unfoldview.js, once)
      guestFrame: null,                     // the frame that the guest asks the camera for: { c, r }
      guestFigure: null,                    // a figure of the guest's own, drawn in place of the page's: { view, layout }
      guestOpaque3: false,                  // the guest covers the figure, which is then not drawn
      cuffSet: false,                       // the handles' cuffs have been set once: from then on they come and go in time
      zipSteps: 1,                          // the steps Zip it up has on this surface, one at the least (zipword.js): with none it would not be offered
      addrQuiet: 0,                         // above 0, what the guests do is not written in the address (page-guests.js, hushed)
    }),

    /** How the page is laid out, and its address. */
    layout: Object.seal({
      mainTab: 'pattern',                   // the picture in front, where one is: 'pattern' or 'surface'
      tabForBad: false,                     // the page itself brought the Surface up, for a bad orbifold, and takes it down after
      cardTabs: false,                      // the cuts' cards are tabs, one of them open
      decomposing: undefined,               // the scissors are on
      toy: false,                           // the page is laid out on one screen (toy.js)
      toyAsked: false,                      // and he asked for that; else a phone does it while the scissors are on
      addrLast: null,                       // the address as last written
      urlDebug: undefined,                  // what the address said of the top line: true, false, or null for nothing
    }),

    /** The pattern's picture, and what is kept from one frame of it to the next. */
    pane: Object.seal({
      dirty2: true,                         // the pattern has to be drawn
      dirty3: true,                         // the Surface has to be drawn
      undrawn3: false,                      // the figure put up last has not been drawn, and the next one is being made (page-print.js, takeUp)
      sc: null,                             // the scene, the cone points and the lines in sight (page-scene.js)
      scStale: true,                        // it has to be made again
      scOnlyLines: false,                   // it holds its lines alone
      scMoves: -1,                          // the view's `moves` when it was made
      scKey: '',                            // the surface it was made for, as the model's code writes it
      tagsSeeded: false,                    // the names have been given their places
      collar: null,                         // the print's strands, feature by feature (page-scene.js, chainOf)
      collarFor: '',                        // what they were made for
      collarFast: false,                    // they were made quickly, while a slider moved
      sharpAnchor: null,                    // the last sharp picture and its camera, moved along in place of a new one
      cutInkCached: '#0f766e',              // the theme's own colour, which the cuts are drawn in
      flagsSnap: undefined,                 // the flags and the knobs, as the report of every frame carries them
      knobsSnap: undefined,
    }),
  });
}
