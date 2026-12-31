// traces.mjs — Canonical frame-indexed performance traces (0..179 frames, fixed states).
//
// Every input is keyed strictly by frame index f = 0..frames-1 (zero wall-clock timers) so the exact
// same trace executes deterministically in tools/perf/stepped-cost.mjs AND live on devices via ?trace=<id>.
//
// A trace says what it measures: its address names its print, and `sig`, `print`, `chart` and `tab` are what the page shows there.
// tools/perf/stepped-cost.mjs refuses a pane that shows another, and test/pane-ready.test.js holds the table to it. (Until Sun 27
// Dec 2026 nine addresses named no print. The three that are called Chainmail or nothing moving showed the Jets, the page's own
// print. The six under the scissors have shown the Pebbles since Mon 14 Dec, the print of a cut, and are now called so: their rows from the
// nights of 15 to 24 Dec can be set beside new ones, the other three's cannot. And seven said a chart or a tab that their address does not show.)

const PAN_STROKES_2 = [
  { startFrame: 4, endFrame: 22, from: [0.34, 0.58], to: [0.68, 0.34], arc: 0.03, ease: 'linear', lift: true },
  { startFrame: 94, endFrame: 112, from: [0.66, 0.36], to: [0.32, 0.62], arc: -0.03, ease: 'linear', lift: true },
];

const SPHERE_FLICK_STROKES = Array.from({ length: 12 }, (_, i) => {
  const f0 = 4 + i * 14;
  const flip = i & 1;
  return {
    startFrame: f0,
    endFrame: f0 + 7,
    from: [flip ? 0.68 : 0.32, flip ? 0.62 : 0.38],
    to: [flip ? 0.32 : 0.68, flip ? 0.38 : 0.62],
    arc: flip ? -0.04 : 0.04,
    ease: 'linear',
    lift: true,
  };
});

const FLUID_DRAW_STROKES = [
  { startFrame: 5, endFrame: 40, from: [0.32, 0.56], to: [0.68, 0.38], arc: 0.08, ease: 'smooth', lift: true },
  { startFrame: 85, endFrame: 120, from: [0.64, 0.62], to: [0.34, 0.36], arc: -0.08, ease: 'smooth', lift: true },
];

export const TRACES = [
  // ---- Priority 1: Jets (user's top focus) ----
  {
    id: 'jets-3333-play',
    priority: 1,
    group: 'jets',
    label: '3333 Jets print, Play',
    sig: '3333',
    chart: 'disc',
    print: 'jets',
    tab: 'pattern',
    dec: 0,
    hash: 'k=3333&print=jets&play=1',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{ kind: 'play', startFrame: 0 }],
  },
  {
    id: 'jets-o33-play',
    priority: 1,
    group: 'jets',
    label: 'o33 (handle + 2 cones) Jets print, Play',
    sig: 'o33',
    chart: 'disc',
    print: 'jets',
    tab: 'pattern',
    dec: 0,
    hash: 'k=o33&print=jets&play=1',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{ kind: 'play', startFrame: 0 }],
  },
  {
    id: 'jets-2222-play',
    priority: 1,
    group: 'jets',
    label: '2222 (Euclidean) Jets print, Play',
    sig: '2222',
    chart: 'plane',
    print: 'jets',
    tab: 'pattern',
    dec: 0,
    hash: 'k=2222&print=jets&play=1',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{ kind: 'play', startFrame: 0 }],
  },
  {
    id: 'jets-2star2-play',
    priority: 1,
    group: 'jets',
    label: '2*2 (Spherical cubemap) Jets print, Play',
    sig: '2*2',
    chart: 'globe',
    print: 'jets',
    tab: 'pattern',
    dec: 0,
    hash: 'k=2*2&print=jets&play=1',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{ kind: 'play', startFrame: 0 }],
  },
  {
    id: 'jets-23i-play',
    priority: 1,
    group: 'jets',
    label: '23i (modular cusp) Jets print, Play',
    sig: '23∞',
    chart: 'disc',
    print: 'jets',
    tab: 'pattern',
    dec: 0,
    hash: 'k=23i&print=jets&play=1',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{ kind: 'play', startFrame: 0 }],
  },
  {
    id: 'jets-iii-play',
    priority: 1,
    group: 'jets',
    label: 'iii (triple cusp) Jets print, Play',
    sig: '∞∞∞',
    chart: 'disc',
    print: 'jets',
    tab: 'pattern',
    dec: 0,
    hash: 'k=iii&print=jets&play=1',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{ kind: 'play', startFrame: 0 }],
  },
  {
    id: 'jets-25i-uhp-play',
    priority: 1,
    group: 'jets',
    label: '25i (UHP cusp) Jets print, Play',
    sig: '25∞',
    chart: 'uhp',
    print: 'jets',
    tab: 'pattern',
    dec: 0,
    hash: 'k=25i&chart=uhp&print=jets&play=1',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{ kind: 'play', startFrame: 0 }],
  },
  {
    id: 'jets-star2223-play',
    priority: 1,
    group: 'jets',
    label: '*2223 (mirror quad) Jets print, Play',
    sig: '*2223',
    chart: 'disc',
    print: 'jets',
    tab: 'pattern',
    dec: 0,
    hash: 'k=*2223&print=jets&play=1',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{ kind: 'play', startFrame: 0 }],
  },
  {
    id: 'jets-3333-pan',
    priority: 1,
    group: 'jets',
    label: '3333 Jets print, pan & coast',
    sig: '3333',
    chart: 'disc',
    print: 'jets',
    tab: 'pattern',
    dec: 0,
    hash: 'k=3333&print=jets',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 20, 90, 179],
    actions: [{ kind: 'pointer', target: 'pattern', mode: 'pan', strokes: PAN_STROKES_2 }],
  },
  {
    id: 'jets-star432-flicks',
    priority: 1,
    group: 'jets',
    label: '*432 (Spherical toy) Jets print, rapid ball flick-catch',
    sig: '*432',
    chart: 'globe',
    print: 'jets',
    tab: 'pattern',
    dec: 0,
    hash: 'k=*432&print=jets&v=-0.5126526_0.2430367_0.4447275_0.6930641&eye=2.446_-0.858_1_-1.303&toy=1',
    frames: 180,
    warmup: 60,
    oracleFrames: [0, 30, 90, 179],
    actions: [{ kind: 'pointer', target: 'pattern', mode: 'pan', strokes: SPHERE_FLICK_STROKES }],
  },
  {
    id: 'jets-3333-slider-len',
    priority: 1,
    group: 'jets',
    label: '3333 Jets print, Length slider scrub',
    sig: '3333',
    chart: 'disc',
    print: 'jets',
    tab: 'pattern',
    dec: 1,
    hash: 'k=3333&p=01a.a23&c=2.63392_0_1&print=jets&dec=1',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{
      kind: 'slider',
      selector: '#cards input[id^="len"]',
      lo: 0.9,
      hi: 4.3,
      origin: 2.63392,
      cycles: 1.5,
      startFrame: 0,
      endFrame: 179,
      wave: 'sin',
    }],
  },
  {
    id: 'jets-3333-slider-tw',
    priority: 1,
    group: 'jets',
    label: '3333 Jets print, Twist slider scrub',
    sig: '3333',
    chart: 'disc',
    print: 'jets',
    tab: 'pattern',
    dec: 1,
    hash: 'k=3333&p=01a.a23&c=2.63392_0_1&print=jets&dec=1',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{
      kind: 'slider',
      selector: '#cards input[id^="tw"]',
      lo: -0.45,
      hi: 0.45,
      origin: 0,
      cycles: 1.5,
      startFrame: 0,
      endFrame: 179,
      wave: 'sin',
    }],
  },
  {
    id: 'jets-o33-slider-tw',
    priority: 1,
    group: 'jets',
    label: 'o33 Jets print, Twist slider scrub',
    sig: 'o33',
    chart: 'disc',
    print: 'jets',
    tab: 'pattern',
    dec: 1,
    hash: 'k=o33&print=jets&dec=1',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{
      kind: 'slider',
      selector: '#cards input[id^="tw"]',
      lo: -0.45,
      hi: 0.45,
      origin: 0,
      cycles: 1.5,
      startFrame: 0,
      endFrame: 179,
      wave: 'sin',
    }],
  },

  // ---- Priority 2: Fluid, Pattern Scrolling & 3D Surface/Sliders ----
  {
    id: 'fluid-3333-play',
    priority: 2,
    group: 'fluid',
    label: '3333 Fluid print, Play',
    sig: '3333',
    chart: 'disc',
    print: 'fluid',
    tab: 'pattern',
    dec: 0,
    hash: 'k=3333&print=fluid&play=1',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{ kind: 'play', startFrame: 0 }],
  },
  {
    id: 'fluid-3333-draw',
    priority: 2,
    group: 'fluid',
    label: '3333 Fluid print, painted strokes & evolve',
    sig: '3333',
    chart: 'disc',
    print: 'fluid',
    tab: 'pattern',
    dec: 0,
    hash: 'k=3333&print=fluid',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 40, 120, 179],
    actions: [{ kind: 'pointer', target: 'pattern', mode: 'draw', strokes: FLUID_DRAW_STROKES }],
  },
  {
    id: 'uhp-23i-chain-play',
    priority: 2,
    group: 'play',
    label: '23i (modular cusp) UHP Chainmail, Play',
    sig: '23∞',
    chart: 'uhp',
    print: 'chain',
    tab: 'pattern',
    dec: 0,
    hash: 'k=23i&chart=uhp&print=chain&play=1',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{ kind: 'play', startFrame: 0 }],
  },
  {
    id: 'uhp-22stari-chain-play',
    priority: 2,
    group: 'play',
    label: '22*i (ideal crown) UHP Chainmail, Play',
    sig: '22*∞',
    chart: 'uhp',
    print: 'chain',
    tab: 'pattern',
    dec: 0,
    hash: 'k=22*i&chart=uhp&print=chain&play=1',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{ kind: 'play', startFrame: 0 }],
  },
  {
    id: 'play-22222-weave',
    priority: 2,
    group: 'play',
    label: '22222 Weave print, Play',
    sig: '22222',
    chart: 'disc',
    print: 'weave',
    tab: 'pattern',
    dec: 0,
    hash: 'k=22222&print=weave&play=1',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{ kind: 'play', startFrame: 0 }],
  },
  {
    id: 'disc-2222-commas-pan',
    priority: 2,
    group: 'pan',
    label: '2222 (Euclidean) Commas pan & coast',
    sig: '2222',
    chart: 'plane',
    print: 'commas',
    tab: 'pattern',
    dec: 0,
    hash: 'k=2222&print=commas',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 20, 90, 179],
    actions: [{ kind: 'pointer', target: 'pattern', mode: 'pan', strokes: PAN_STROKES_2 }],
  },
  {
    id: 'disc-3333-rings-pan',
    priority: 2,
    group: 'pan',
    label: '3333 Rings pan & coast',
    sig: '3333',
    chart: 'disc',
    print: 'rings',
    tab: 'pattern',
    dec: 0,
    hash: 'k=3333&print=rings',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 20, 90, 179],
    actions: [{ kind: 'pointer', target: 'pattern', mode: 'pan', strokes: PAN_STROKES_2 }],
  },
  {
    id: 'disc-3333-pebbles-pan',
    priority: 2,
    group: 'pan',
    label: '3333 Pebbles pan & coast',
    sig: '3333',
    chart: 'disc',
    print: 'pebbles',
    tab: 'pattern',
    dec: 0,
    hash: 'k=3333&print=pebbles',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 20, 90, 179],
    actions: [{ kind: 'pointer', target: 'pattern', mode: 'pan', strokes: PAN_STROKES_2 }],
  },
  {
    id: 'disc-3333-ripples-pan',
    priority: 2,
    group: 'pan',
    label: '3333 Ripples pan & coast',
    sig: '3333',
    chart: 'disc',
    print: 'ripples',
    tab: 'pattern',
    dec: 0,
    hash: 'k=3333&print=ripples',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 20, 90, 179],
    actions: [{ kind: 'pointer', target: 'pattern', mode: 'pan', strokes: PAN_STROKES_2 }],
  },
  {
    id: 'disc-3333-kagome-pan',
    priority: 2,
    group: 'pan',
    label: '3333 Kagome pan & coast',
    sig: '3333',
    chart: 'disc',
    print: 'kagome',
    tab: 'pattern',
    dec: 0,
    hash: 'k=3333&print=kagome',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 20, 90, 179],
    actions: [{ kind: 'pointer', target: 'pattern', mode: 'pan', strokes: PAN_STROKES_2 }],
  },
  {
    id: 'len-3333-short',
    priority: 2,
    group: 'sliders',
    label: '3333 Pebbles under the scissors, short-cut Length slider scrub',
    sig: '3333',
    chart: 'disc',
    print: 'pebbles',
    tab: 'pattern',
    dec: 1,
    hash: 'k=3333&p=01a.a23&c=1.0_0_1&print=pebbles&dec=1',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{
      kind: 'slider',
      selector: '#cards input[id^="len"]',
      lo: 0.62,
      hi: 1.65,
      origin: 1.0,
      cycles: 1.5,
      startFrame: 0,
      endFrame: 179,
      wave: 'sin',
    }],
  },
  {
    id: 'len-oooo-short',
    priority: 2,
    group: 'sliders',
    label: 'oooo (genus-4) Pebbles under the scissors, short-cut Length slider scrub',
    sig: 'oooo',
    chart: 'disc',
    print: 'pebbles',
    tab: 'pattern',
    dec: 1,
    hash: 'k=oooo&p=aAe.bBf.cCg.dDh.efi.igh&c=0.8_0_1_o0/2_0_2_o1/2_0_3_o2/2_0_4_o3/3.6_0_0/3.6_0_0/3.6_0_0/3.6_0_0/3.6_0_0&print=pebbles&dec=1',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{
      kind: 'slider',
      selector: '#cards input[id^="len"]',
      lo: 0.62,
      hi: 1.65,
      origin: 0.8,
      cycles: 1.5,
      startFrame: 0,
      endFrame: 179,
      wave: 'sin',
    }],
  },
  {
    id: 'twist-oo-both',
    priority: 2,
    group: 'sliders',
    label: 'oo (genus-2) Pebbles under the scissors, Twist slider scrub',
    sig: 'oo',
    chart: 'disc',
    print: 'pebbles',
    tab: 'pattern',
    dec: 1,
    hash: 'k=oo&print=pebbles&dec=1',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{
      kind: 'slider',
      selector: '#cards input[id^="tw"]',
      lo: -0.45,
      hi: 0.45,
      origin: 0,
      cycles: 1.5,
      startFrame: 0,
      endFrame: 179,
      wave: 'sin',
    }],
  },
  {
    id: 'twist-3333-surface',
    priority: 2,
    group: 'sliders',
    label: '3333 Surface in the Pebbles, Twist slider scrub',
    sig: '3333',
    chart: 'disc',
    print: 'pebbles',
    tab: 'surface',
    dec: 1,
    hash: 'k=3333&p=01a.a23&c=2.63392_0_1&tab=surface&print=pebbles&dec=1',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{
      kind: 'slider',
      selector: '#cards input[id^="tw"]',
      lo: -0.45,
      hi: 0.45,
      origin: 0,
      cycles: 1.5,
      startFrame: 0,
      endFrame: 179,
      wave: 'sin',
    }],
  },
  {
    id: 'len-222f-surface',
    priority: 2,
    group: 'sliders',
    label: '222f (funnel) Surface in the Pebbles, Length slider scrub',
    sig: '222f',
    chart: 'disc',
    print: 'pebbles',
    tab: 'surface',
    dec: 1,
    hash: 'k=222f&tab=surface&print=pebbles&dec=1',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{
      kind: 'slider',
      selector: '#cards input[id^="len"]',
      lo: 1.0,
      hi: 4.8,
      origin: 2.4,
      cycles: 1.25,
      startFrame: 0,
      endFrame: 179,
      wave: 'sin',
    }],
  },
  {
    id: 'jets-237-fast',
    priority: 1,
    group: 'jets',
    label: '237 Jets print, fast flick pan',
    sig: '237',
    chart: 'disc',
    print: 'jets',
    tab: 'pattern',
    dec: 0,
    hash: 'k=237&print=jets',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 20, 90, 179],
    actions: [{ kind: 'pointer', target: 'pattern', mode: 'pan', strokes: SPHERE_FLICK_STROKES }],
  },
  {
    id: 'jets-star238-fast',
    priority: 1,
    group: 'jets',
    label: '*238 Jets print, fast flick pan',
    sig: '*238',
    chart: 'disc',
    print: 'jets',
    tab: 'pattern',
    dec: 0,
    hash: 'k=*238&print=jets',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 20, 90, 179],
    actions: [{ kind: 'pointer', target: 'pattern', mode: 'pan', strokes: SPHERE_FLICK_STROKES }],
  },
  {
    id: 'jets-star288-fast',
    priority: 1,
    group: 'jets',
    label: '*288 Jets print, fast flick pan',
    sig: '*288',
    chart: 'disc',
    print: 'jets',
    tab: 'pattern',
    dec: 0,
    hash: 'k=*288&print=jets',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 20, 90, 179],
    actions: [{ kind: 'pointer', target: 'pattern', mode: 'pan', strokes: SPHERE_FLICK_STROKES }],
  },
  {
    id: 'jets-star23i-drag',
    priority: 1,
    group: 'jets',
    label: '*23i (UHP) Jets print, pan & coast',
    sig: '*23∞',
    chart: 'uhp',
    print: 'jets',
    tab: 'pattern',
    dec: 0,
    hash: 'k=*23i&chart=uhp&print=jets',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 20, 90, 179],
    actions: [{ kind: 'pointer', target: 'pattern', mode: 'pan', strokes: PAN_STROKES_2 }],
  },
  {
    id: 'voronoi-star238-wheel',
    priority: 2,
    group: 'pan',
    label: '*238 Chain/Voronoi fast flick pan',
    sig: '*238',
    chart: 'disc',
    print: 'chain',
    tab: 'pattern',
    dec: 0,
    hash: 'k=*238&print=chain',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 20, 90, 179],
    actions: [{ kind: 'pointer', target: 'pattern', mode: 'pan', strokes: SPHERE_FLICK_STROKES }],
  },
  {
    id: 'voronoi-237-drag',
    priority: 2,
    group: 'pan',
    label: '237 Chain/Voronoi pan & coast',
    sig: '237',
    chart: 'disc',
    print: 'chain',
    tab: 'pattern',
    dec: 0,
    hash: 'k=237&print=chain',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 20, 90, 179],
    actions: [{ kind: 'pointer', target: 'pattern', mode: 'pan', strokes: PAN_STROKES_2 }],
  },
  {
    id: 'voronoi-star23i-drag',
    priority: 2,
    group: 'pan',
    label: '*23i Chain/Voronoi pan & coast',
    sig: '*23∞',
    chart: 'disc',
    print: 'chain',
    tab: 'pattern',
    dec: 0,
    hash: 'k=*23i&print=chain',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 20, 90, 179],
    actions: [{ kind: 'pointer', target: 'pattern', mode: 'pan', strokes: PAN_STROKES_2 }],
  },
  {
    id: 'pebbles-4star2-scroll',
    priority: 2,
    group: 'pan',
    label: '4*2 Pebbles pan & coast',
    sig: '4*2',
    chart: 'plane',
    print: 'pebbles',
    tab: 'pattern',
    dec: 0,
    hash: 'k=4*2&print=pebbles',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 20, 90, 179],
    actions: [{ kind: 'pointer', target: 'pattern', mode: 'pan', strokes: PAN_STROKES_2 }],
  },
  {
    id: 'jets-333star-pan',
    priority: 1,
    group: 'jets',
    label: '333* Jets print, pan on iPad',
    sig: '333*',
    chart: 'disc',
    print: 'jets',
    tab: 'pattern',
    dec: 0,
    hash: 'k=333*&print=jets',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 20, 90, 179],
    actions: [{ kind: 'pointer', target: 'pattern', mode: 'pan', strokes: PAN_STROKES_2 }],
  },
  {
    id: 'jets-22star-inf-uhp',
    priority: 1,
    group: 'jets',
    label: '22*∞ UHP Jets print, pan/play',
    sig: '22*∞',
    chart: 'uhp',
    print: 'jets',
    tab: 'pattern',
    dec: 0,
    hash: 'k=22*∞&print=jets&chart=uhp&play=1',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{ kind: 'play', startFrame: 0 }],
  },
  {
    id: 'jets-star23inf-disc',
    priority: 1,
    group: 'jets',
    label: '*23∞ Disc Jets print, pan',
    sig: '*23∞',
    chart: 'disc',
    print: 'jets',
    tab: 'pattern',
    dec: 0,
    hash: 'k=*23∞&print=jets',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 20, 90, 179],
    actions: [{ kind: 'pointer', target: 'pattern', mode: 'pan', strokes: PAN_STROKES_2 }],
  },
  {
    id: 'jets-star225-sphere',
    priority: 1,
    group: 'jets',
    label: '*225 Spherical Jets print, rapid ball flick-catch',
    sig: '*225',
    chart: 'globe',
    print: 'jets',
    tab: 'pattern',
    dec: 0,
    hash: 'k=*225&print=jets&toy=1',
    frames: 180,
    warmup: 60,
    oracleFrames: [0, 30, 90, 179],
    actions: [{ kind: 'pointer', target: 'pattern', mode: 'pan', strokes: SPHERE_FLICK_STROKES }],
  },
  {
    id: 'twist-slider-3333',
    priority: 1,
    group: 'sliders',
    label: '3333 Pebbles under the scissors, Twist slider scrub',
    sig: '3333',
    chart: 'disc',
    print: 'pebbles',
    tab: 'pattern',
    dec: 1,
    hash: 'k=3333&p=01a.a23&c=2.63392_0_1&print=pebbles&dec=1',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{
      kind: 'slider',
      selector: '#cards input[id^="tw"]',
      lo: -0.45,
      hi: 0.45,
      origin: 0,
      cycles: 1.5,
      startFrame: 0,
      endFrame: 179,
      wave: 'sin',
    }],
  },
  {
    id: 'rest-idle',
    priority: 2,
    group: 'idle',
    label: '3333 at rest (nothing moving)',
    sig: '3333',
    chart: 'disc',
    print: 'chain',
    tab: 'pattern',
    dec: 0,
    hash: 'k=3333&print=chain',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 179],
    actions: [],
  },
];

// Additional live-telemetry hotspot traces (kept separate from TRACES so canonical 42-trace assertions stay intact).
export const TELEMETRY_TRACES = [
  // The 11 Dec iPad reports (12168/12171, 12182, 12206). Keep the reported cameras
  // and measure the moving scrolls, including the paint and the shutter during a glide.
  ...[
    ['532', 'globe', '532', 'v=0.6058428_-0.5491846_0.1204825_0.5628807&play=1', true],
    ['*442', 'plane', 's442', 'v=-0.4856371_10.5710502_0', false],
    ['222x', 'uhp', '222x', 'p=01b.b2a&c=2.4_0_1_x0/3.6_0_0&v=1_2.1498458748_1.3607752451_-1.8968703749', false],
  ].map(([sig, chart, key, view, play]) => ({
    id: `clocks-${key}-${play ? 'play' : 'pan'}`,
    priority: 1, group: 'telemetry', sig, chart, print: 'clocks', tab: 'pattern', dec: 0,
    label: `${sig} Clocks in ${chart}, ${play ? 'Play' : 'drag and glide'} (iPad)`,
    hash: `k=${sig}&chart=${chart}&print=clocks&marks=0&dec=0&${view}`,
    frames: 180, warmup: 90, oracleFrames: [0, 20, 90, 179],
    actions: [play ? { kind: 'play', startFrame: 0 } : { kind: 'pointer', target: 'pattern', mode: 'pan', strokes: PAN_STROKES_2 }],
  })),
  // Sat 12 Dec 2026 Safari M5 laptop Scrolls globe regressions (n-1212-195231 / ep 13649, 13650, 13656, 13662).
  ...[
    ['*532', 's532', 'marks=1&v=-0.1662525_-0.8014687_0.552114_0.1586761&z=0.92&eye=2.855_-0.429_1_-2.475&rate=8'],
    ['532', '532', 'marks=1&z=1&rate=8'],
  ].map(([sig, key, view]) => ({
    id: `scrolls-${key}-globe-drag`,
    priority: 1, group: 'telemetry', sig, chart: 'globe', print: 'scrolls', tab: 'pattern', dec: 0,
    label: `${sig} Scrolls on globe, drag and glide (laptop Safari; n-1212-195231)`,
    hash: `k=${sig}&chart=globe&print=scrolls&dec=0&${view}`,
    frames: 180, warmup: 90, oracleFrames: [0, 20, 90, 179],
    actions: [{ kind: 'pointer', target: 'pattern', mode: 'pan', strokes: PAN_STROKES_2 }],
  })),
  {
    id: '3333-chain-play',
    priority: 1,
    group: 'telemetry',
    label: '3333 Chainmail print, Play (iPad skip hotspot)',
    sig: '3333',
    chart: 'disc',
    print: 'chain',
    tab: 'pattern',
    dec: 0,
    hash: 'k=3333&print=chain&play=1',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{ kind: 'play', startFrame: 0 }],
  },
  {
    id: 's532-chain-play',
    priority: 1,
    group: 'telemetry',
    label: '*532 Globe Chainmail print, Play (iPad skip hotspot)',
    sig: '*532',
    chart: 'globe',
    print: 'chain',
    tab: 'pattern',
    dec: 0,
    hash: 'k=*532&chart=globe&print=chain&play=1',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{ kind: 'play', startFrame: 0 }],
  },
  {
    id: 's432-pebbles-play',
    priority: 1,
    group: 'telemetry',
    label: '*432 Globe Pebbles print, Play (iPad skip hotspot)',
    sig: '*432',
    chart: 'globe',
    print: 'pebbles',
    tab: 'pattern',
    dec: 0,
    hash: 'k=*432&chart=globe&print=pebbles&play=1',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{ kind: 'play', startFrame: 0 }],
  },
  {
    id: 's225-jets-drag',
    priority: 1,
    group: 'telemetry',
    label: '*225 Globe Jets print, pan & coast',
    sig: '*225',
    chart: 'globe',
    print: 'jets',
    tab: 'pattern',
    dec: 0,
    hash: 'k=*225&chart=globe&print=jets',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 20, 90, 179],
    actions: [{ kind: 'pointer', target: 'pattern', mode: 'pan', strokes: PAN_STROKES_2 }],
  },
  {
    id: '24oo-jets-klein',
    priority: 1,
    group: 'telemetry',
    label: '24∞ Klein Jets print, pan & coast (iPad GPU hotspot)',
    sig: '24∞',
    chart: 'klein',
    print: 'jets',
    tab: 'pattern',
    dec: 0,
    hash: 'k=24i&chart=klein&print=jets',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 20, 90, 179],
    actions: [{ kind: 'pointer', target: 'pattern', mode: 'pan', strokes: PAN_STROKES_2 }],
  },
  {
    id: '2s2-jets-globe',
    priority: 1,
    group: 'telemetry',
    label: '2*2 Globe Jets print, Play',
    sig: '2*2',
    chart: 'globe',
    print: 'jets',
    tab: 'pattern',
    dec: 0,
    hash: 'k=2*2&chart=globe&print=jets&play=1',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{ kind: 'play', startFrame: 0 }],
  },
  {
    id: '442-jets-riemann',
    priority: 1,
    group: 'telemetry',
    label: '442 Riemann Jets print, pan & coast (Android GPU hotspot)',
    sig: '442',
    chart: 'riemann',
    print: 'jets',
    tab: 'pattern',
    dec: 0,
    hash: 'k=442&chart=riemann&print=jets',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 20, 90, 179],
    actions: [{ kind: 'pointer', target: 'pattern', mode: 'pan', strokes: PAN_STROKES_2 }],
  },
  {
    id: '24oo-jets-uhp',
    priority: 1,
    group: 'telemetry',
    label: '24∞ UHP Jets print, pan & coast (sharpness/skip hotspot)',
    sig: '24∞',
    chart: 'uhp',
    print: 'jets',
    tab: 'pattern',
    dec: 0,
    hash: 'k=24i&chart=uhp&print=jets',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 20, 90, 179],
    actions: [{ kind: 'pointer', target: 'pattern', mode: 'pan', strokes: PAN_STROKES_2 }],
  },
  {
    id: 'iif-jets-disc-pan',
    priority: 1,
    group: 'telemetry',
    label: '∞∞f Disc Jets print, pan & coast (#1 7d skip hotspot)',
    sig: '∞∞f',
    chart: 'disc',
    print: 'jets',
    tab: 'pattern',
    dec: 0,
    hash: 'k=iif&print=jets',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 20, 90, 179],
    actions: [{ kind: 'pointer', target: 'pattern', mode: 'pan', strokes: PAN_STROKES_2 }],
  },
  {
    id: '222f-jets-klein',
    priority: 1,
    group: 'telemetry',
    label: '222f Klein Jets print, pan & coast (7d skip hotspot)',
    sig: '222f',
    chart: 'klein',
    print: 'jets',
    tab: 'pattern',
    dec: 0,
    hash: 'k=222f&chart=klein&print=jets',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 20, 90, 179],
    actions: [{ kind: 'pointer', target: 'pattern', mode: 'pan', strokes: PAN_STROKES_2 }],
  },
];

// Lab-parity zoomed, high-speed (4x/8x/16x), ghosting, and long-run traces (QUEUE #7 / 16:12).
// Kept separate from TELEMETRY_TRACES so existing telemetry-trace browser sweeps stay scoped to their cameras.
export const OVERNIGHT_TRACES = [
  {
    id: 'jets-3333-zoom-play',
    priority: 1,
    group: 'overnight',
    label: '3333 Disc Jets zoomed Play (z=2.28)',
    sig: '3333',
    chart: 'disc',
    print: 'jets',
    tab: 'pattern',
    dec: 0,
    hash: 'k=3333&print=jets&z=2.28',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{ kind: 'play', startFrame: 0 }],
  },
  {
    id: 'jets-4s2-zoom-play',
    priority: 1,
    group: 'overnight',
    label: '4*2 Jets zoomed Play (z=2.28)',
    sig: '4*2',
    chart: 'plane',
    print: 'jets',
    tab: 'pattern',
    dec: 0,
    hash: 'k=4*2&print=jets&z=2.28',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{ kind: 'play', startFrame: 0 }],
  },
  {
    id: 'jets-3333-deep-zoom',
    priority: 1,
    group: 'overnight',
    label: '3333 Disc Jets deep zoom (z=27.7 laptop hotspot)',
    sig: '3333',
    chart: 'disc',
    print: 'jets',
    tab: 'pattern',
    dec: 0,
    hash: 'k=3333&print=jets&z=27.7',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 20, 90, 179],
    actions: [{ kind: 'pointer', target: 'pattern', mode: 'pan', strokes: PAN_STROKES_2 }],
  },
  {
    id: 'clocks-2s2-zoom-play',
    priority: 1,
    group: 'overnight',
    label: '2*2 Globe Clocks zoomed Play (z=2.28)',
    sig: '2*2',
    chart: 'globe',
    print: 'clocks',
    tab: 'pattern',
    dec: 0,
    hash: 'k=2*2&chart=globe&print=clocks&z=2.28',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{ kind: 'play', startFrame: 0 }],
  },
  // (the print `waves` is the one that the page calls Ripples, and its traces keep their names, by which the ledger has them. The page's Waves are `fields`)
  {
    id: 'waves-s532-globe-8x',
    priority: 1,
    group: 'overnight',
    label: '*532 Globe Ripples 8x Play',
    sig: '*532',
    chart: 'globe',
    print: 'waves',
    tab: 'pattern',
    dec: 0,
    hash: 'k=*532&chart=globe&print=waves&rate=8',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{ kind: 'play', startFrame: 0, speed: 8 }],
  },
  {
    id: 'waves-s532-globe-16x',
    priority: 1,
    group: 'overnight',
    label: '*532 Globe Ripples 16x Play',
    sig: '*532',
    chart: 'globe',
    print: 'waves',
    tab: 'pattern',
    dec: 0,
    hash: 'k=*532&chart=globe&print=waves&rate=16',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{ kind: 'play', startFrame: 0, speed: 16 }],
  },
  {
    id: 'fields-s532-globe-8x',
    priority: 1,
    group: 'overnight',
    label: '*532 Globe Waves 8x Play',
    sig: '*532',
    chart: 'globe',
    print: 'fields',
    tab: 'pattern',
    dec: 0,
    hash: 'k=*532&chart=globe&print=fields&rate=8',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{ kind: 'play', startFrame: 0, speed: 8 }],
  },
  {
    id: 'fields-3333-disc-pan',
    priority: 1,
    group: 'overnight',
    label: '3333 Disc Waves pan & coast',
    sig: '3333',
    chart: 'disc',
    print: 'fields',
    tab: 'pattern',
    dec: 0,
    hash: 'k=3333&print=fields',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 20, 90, 179],
    actions: [{ kind: 'pointer', target: 'pattern', mode: 'pan', strokes: PAN_STROKES_2 }],
  },
  {
    id: 'ghost-s432-globe-pebbles-4x',
    priority: 1,
    group: 'overnight',
    label: '*432 Globe Pebbles 4x Play ghosting sweep',
    sig: '*432',
    chart: 'globe',
    print: 'pebbles',
    tab: 'pattern',
    dec: 0,
    hash: 'k=*432&chart=globe&print=pebbles&rate=4',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{ kind: 'play', startFrame: 0, speed: 4 }],
  },
  {
    id: 'ghost-532-globe-waves-4x',
    priority: 1,
    group: 'overnight',
    label: '532 Globe Ripples 4x Play ghosting sweep',
    sig: '532',
    chart: 'globe',
    print: 'waves',
    tab: 'pattern',
    dec: 0,
    hash: 'k=532&chart=globe&print=waves&rate=4',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{ kind: 'play', startFrame: 0, speed: 4 }],
  },
  {
    id: 'ghost-3333-disc-clocks-4x',
    priority: 1,
    group: 'overnight',
    label: '3333 Disc Clocks 4x Play ghosting sweep',
    sig: '3333',
    chart: 'disc',
    print: 'clocks',
    tab: 'pattern',
    dec: 0,
    hash: 'k=3333&print=clocks&marks=0&rate=4',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{ kind: 'play', startFrame: 0, speed: 4 }],
  },
  {
    id: 'ghost-24i-uhp-chain-4x',
    priority: 1,
    group: 'overnight',
    label: '24i UHP Chain 4x Play ghosting sweep',
    sig: '24i',
    chart: 'uhp',
    print: 'chain',
    tab: 'pattern',
    dec: 0,
    hash: 'k=24i&chart=uhp&print=chain&rate=4',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{ kind: 'play', startFrame: 0, speed: 4 }],
  },
  {
    id: 'ghost-s225-peirce-chain-4x',
    priority: 1,
    group: 'overnight',
    label: '*225 Peirce Chain 4x Play ghosting sweep',
    sig: '*225',
    chart: 'peirce',
    print: 'chain',
    tab: 'pattern',
    dec: 0,
    hash: 'k=*225&chart=peirce&print=chain&rate=4',
    frames: 180,
    warmup: 90,
    oracleFrames: [0, 90, 179],
    actions: [{ kind: 'play', startFrame: 0, speed: 4 }],
  },
  {
    id: 'long-3333-jets-play-30s',
    priority: 1,
    group: 'overnight',
    long: true,
    label: '3333 Disc Jets 30s sustained Play',
    sig: '3333',
    chart: 'disc',
    print: 'jets',
    tab: 'pattern',
    dec: 0,
    hash: 'k=3333&print=jets',
    frames: 1800,
    warmup: 90,
    oracleFrames: [0, 600, 1200, 1799],
    actions: [{ kind: 'play', startFrame: 0 }],
  },
  {
    id: 'long-s432-pebbles-play-30s',
    priority: 1,
    group: 'overnight',
    long: true,
    label: '*432 Globe Pebbles 30s sustained Play',
    sig: '*432',
    chart: 'globe',
    print: 'pebbles',
    tab: 'pattern',
    dec: 0,
    hash: 'k=*432&chart=globe&print=pebbles',
    frames: 1800,
    warmup: 90,
    oracleFrames: [0, 600, 1200, 1799],
    actions: [{ kind: 'play', startFrame: 0 }],
  },
  {
    id: 'long-3333-fluid-60s',
    priority: 1,
    group: 'overnight',
    long: true,
    label: '3333 Disc Fluid 60s sustained flowing run',
    sig: '3333',
    chart: 'disc',
    print: 'fluid',
    tab: 'pattern',
    dec: 0,
    hash: 'k=3333&print=fluid&visc=0.45',
    frames: 3600,
    warmup: 90,
    oracleFrames: [0, 1200, 2400, 3599],
    actions: [{ kind: 'play', startFrame: 0 }],
  },
];

export const DEFAULT_TELEMETRY_API = 'https://fn-telemetry.mathornament.workers.dev';

/** Extract an Orbiflow URL hash from an episode record (`urlHash` or synthesized fallback). */
export function episodeHashFromRecord(ep) {
  if (!ep || typeof ep !== 'object') return '';
  if (typeof ep.urlHash === 'string' && ep.urlHash.trim()) {
    return ep.urlHash.trim().replace(/^#/, '');
  }
  const parts = [];
  if (ep.sig) parts.push(`k=${ep.sig}`);
  if (ep.chart) parts.push(`chart=${ep.chart}`);
  if (ep.print) parts.push(`print=${ep.print}`);
  if (Number.isFinite(Number(ep.zoom)) && Number(ep.zoom) !== 1) parts.push(`z=${Number(ep.zoom)}`);
  return parts.join('&');
}

const IDLE_HOTSPOT_ACTIONS = new Set(['idle', 'rest', 'ambient', 'view', 'load']);
const AMBIENT_PRINTS = new Set(['jets', 'fluid', 'fields', 'waves', 'clocks', 'geodesics']);

const hasFiniteNum = (v) => v !== null && v !== undefined && v !== '' && typeof v !== 'boolean' && Number.isFinite(Number(v));

function readHashParam(hash, name) {
  if (!hash || typeof hash !== 'string') return null;
  const clean = hash.replace(/^#/, '');
  for (const part of clean.split('&')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    let k = part.slice(0, eq);
    try { k = decodeURIComponent(k); } catch {}
    if (k !== name) continue;
    const raw = part.slice(eq + 1);
    try { return decodeURIComponent(raw).trim(); } catch { return raw.trim(); }
  }
  return null;
}

function normalizeDeviceClass(ep) {
  const direct = String(ep?.device?.deviceClass || ep?.device?.formFactor || ep?.deviceClass || '').toLowerCase().trim();
  if (direct) return direct;
  const hint = String(ep?.device?.os || ep?.device?.model || ep?.deviceLabel || ep?.deviceName || '').toLowerCase();
  if (/ipad|tablet/.test(hint)) return 'tablet';
  if (/iphone|pixel|android|phone|mobile/.test(hint)) return 'phone';
  if (/mac|windows|linux|desktop|chromeos/.test(hint)) return 'desktop';
  return 'any';
}

function extractMotionSettings(ep, hash) {
  const parts = [];
  const rateRaw = ep?.rate ?? ep?.playRate ?? ep?.diagnostics?.play?.rate ?? ep?.diagnostics?.ui?.rate ?? readHashParam(hash, 'rate');
  if (hasFiniteNum(rateRaw) && Number(rateRaw) !== 0 && Number(rateRaw) !== 1) parts.push(`rate=${Number(rateRaw)}`);
  const dirRaw = ep?.dir ?? ep?.dirDeg ?? ep?.diagnostics?.play?.dirDeg ?? readHashParam(hash, 'dir');
  if (hasFiniteNum(dirRaw)) parts.push(`dir=${Math.round(Number(dirRaw))}`);
  const drawHzRaw = ep?.drawHz ?? ep?.diagnostics?.drawHz ?? ep?.motionRate ?? readHashParam(hash, 'drawHz');
  if (hasFiniteNum(drawHzRaw) && Number(drawHzRaw) > 0) parts.push(`drawHz=${Math.round(Number(drawHzRaw))}`);
  const targetRateRaw = ep?.targetRate ?? ep?.motion?.rate;
  if (targetRateRaw) parts.push(`targetRate=${String(targetRateRaw).toLowerCase()}`);
  const blurRaw = ep?.blur ?? ep?.motion?.blur ?? readHashParam(hash, 'blur');
  if (blurRaw != null && blurRaw !== '') parts.push(`blur=${String(blurRaw).toLowerCase()}`);
  const viscRaw = ep?.visc ?? ep?.diagnostics?.ui?.visc ?? readHashParam(hash, 'visc');
  if (hasFiniteNum(viscRaw)) parts.push(`visc=${Number(viscRaw)}`);
  return parts.length ? parts.join(';') : 'default';
}

function inferPrimaryTarget(ep, hash, actionSeqList) {
  if (ep?.target) return String(ep.target).toLowerCase().trim();
  if (Array.isArray(ep?.trace) && ep.trace.length > 0) {
    const t = ep.trace.find((s) => s?.target)?.target;
    if (t) return String(t).toLowerCase().trim();
  }
  const tab = String(ep?.tab || ep?.diagnostics?.ui?.mainTab || readHashParam(hash, 'tab') || '').toLowerCase();
  if (tab === 'surface') return 'surface';
  if (actionSeqList.some((a) => a === 'surface-drag' || a === 'surface-turn')) return 'surface';
  if (actionSeqList.length > 0 && actionSeqList.every((a) => a === 'slide')) return 'cards';
  if (actionSeqList.length > 0 && actionSeqList.every((a) => IDLE_HOTSPOT_ACTIONS.has(a))) return 'page';
  return 'pattern';
}

function extractActionSequence(ep) {
  if (Array.isArray(ep?.trace) && ep.trace.length > 0) {
    const seq = ep.trace
      .filter((s) => s && s.op)
      .map((s) => {
        const op = String(s.op).toLowerCase().trim();
        const tgt = s.target ? String(s.target).toLowerCase().trim() : '';
        return tgt && tgt !== 'pattern' ? `${op}@${tgt}` : op;
      });
    if (seq.length) return seq;
  }
  if (Array.isArray(ep?.actions) && ep.actions.length > 0) {
    const seq = ep.actions.map((a) => String(a).toLowerCase().trim()).filter(Boolean);
    if (seq.length) return seq;
  }
  const primary = String(ep?.primaryAction || '').toLowerCase().trim();
  if (primary) return [primary];
  if (ep?.playing) return ['play'];
  return ['idle'];
}

/**
 * Compute a multi-dimensional experiment deduplication key:
 * `(view/hash, action sequence, target, device class, motion settings)`.
 */
export function hotspotExperimentKey(ep, hashOverride = null) {
  const hash = hashOverride != null ? String(hashOverride).replace(/^#/, '') : episodeHashFromRecord(ep);
  const rawSeq = extractActionSequence(ep);
  const normSeq = rawSeq.map((a) => a.split('@')[0]);
  const target = inferPrimaryTarget(ep, hash, normSeq);
  const deviceClass = normalizeDeviceClass(ep);
  const motionSettings = extractMotionSettings(ep, hash);
  return `${hash}|act:${rawSeq.join('>')}|tgt:${target}|dev:${deviceClass}|motion:${motionSettings}`;
}

const isAttendedHotspot = (ep, { includeIdle = false } = {}) => {
  if (!ep || typeof ep !== 'object') return false;
  if (ep.page && ep.page !== 'orbiflow') return false;
  const act = String(ep.primaryAction || '').toLowerCase().trim();
  const print = String(ep.print || '').toLowerCase().trim();
  const hasExplicitTrace = Array.isArray(ep.trace) && ep.trace.length > 0;
  const hasExplicitActions = Array.isArray(ep.actions) && ep.actions.length > 0;
  // Exclude bare unattended static `rest` rows by default (preserving QUEUE #7 attended filtering),
  // while keeping `idle`/`ambient` hotspots and any `rest` row that is attended, ambient-print, traced, or requested via `includeIdle`.
  if (act === 'rest' && !includeIdle && ep.attended !== true && !AMBIENT_PRINTS.has(print) && !hasExplicitTrace && !hasExplicitActions) {
    return false;
  }
  const skips = Number(ep.skips) || 0;
  const pops = Number(ep.pops) || 0;
  const ghostMax = Number(ep.ghostMax) || 0;
  return skips > 0 || pops > 0 || ghostMax >= 0.4;
};

function buildFaithfulHotspotActions(ep, hash, target, frames) {
  const traceSteps = Array.isArray(ep?.trace) && ep.trace.length > 0 ? ep.trace.filter((s) => s && s.op) : null;
  const expectedActions = [];
  const executedActions = [];
  const unsupportedOps = [];
  const actions = [];
  let tab = target === 'surface' ? 'surface' : 'pattern';
  let dec = ep?.decomposing ? 1 : 0;

  const rateRaw = ep?.rate ?? ep?.playRate ?? ep?.diagnostics?.play?.rate ?? ep?.diagnostics?.ui?.rate ?? readHashParam(hash, 'rate');
  const rate = hasFiniteNum(rateRaw) && Number(rateRaw) !== 0 ? Number(rateRaw) : null;
  const dirRaw = ep?.dir ?? ep?.dirDeg ?? ep?.diagnostics?.play?.dirDeg ?? readHashParam(hash, 'dir');
  const dir = hasFiniteNum(dirRaw) ? Number(dirRaw) : null;
  const startPhaseRaw = ep?.startPhase ?? ep?.playPhase ?? ep?.play?.done ?? ep?.diagnostics?.play?.done ?? readHashParam(hash, 'phase');
  const startPhase = hasFiniteNum(startPhaseRaw) ? Number(startPhaseRaw) : null;

  const translateSingle = (opRaw, step = null) => {
    const op = String(opRaw || '').toLowerCase().trim();
    if (!op) return;
    expectedActions.push(op);
    const stepTarget = String(step?.target || ((op === 'surface-drag' || op === 'surface-turn') ? 'surface' : target) || 'pattern').toLowerCase();

    if (IDLE_HOTSPOT_ACTIONS.has(op)) {
      executedActions.push(op);
      return; // True idle: zero added motion!
    }
    if (op === 'play' || op === 'go') {
      const sRate = hasFiniteNum(step?.rate) && Number(step.rate) !== 0 ? Number(step.rate) : rate;
      const sSpeed = hasFiniteNum(step?.speed) && Number(step.speed) > 0 ? Number(step.speed) : (sRate !== null ? sRate : null);
      const sDir = hasFiniteNum(step?.dir ?? step?.dirDeg) ? Number(step.dir ?? step.dirDeg) : dir;
      const sPhase = hasFiniteNum(step?.startPhase ?? step?.phase) ? Number(step.startPhase ?? step.phase) : startPhase;
      actions.push({
        kind: 'play',
        startFrame: step && hasFiniteNum(step.t) ? Math.max(0, Math.round((Number(step.t) / 1000) * 60)) : 0,
        ...(sRate !== null ? { rate: sRate } : {}),
        ...(sSpeed !== null ? { speed: sSpeed } : {}),
        ...(sDir !== null ? { dir: sDir } : {}),
        ...(sPhase !== null ? { startPhase: sPhase } : {}),
      });
      executedActions.push(op);
      return;
    }
    if (op === 'surface-drag' || op === 'surface-turn') {
      tab = 'surface';
      const strokes = step
        ? [{
            startFrame: hasFiniteNum(step.t) ? Math.max(0, Math.round((Number(step.t) / 1000) * 60)) : 4,
            endFrame: hasFiniteNum(step.t) && hasFiniteNum(step.dt)
              ? Math.max(1, Math.round(((Number(step.t) + Number(step.dt)) / 1000) * 60))
              : 24,
            from: [hasFiniteNum(step.x0) ? Number(step.x0) : 0.34, hasFiniteNum(step.y0) ? Number(step.y0) : 0.56],
            to: [hasFiniteNum(step.x1) ? Number(step.x1) : 0.68, hasFiniteNum(step.y1) ? Number(step.y1) : 0.36],
            ease: step.flick ? 'linear' : 'smooth',
            lift: true,
          }]
        : PAN_STROKES_2;
      actions.push({ kind: 'pointer', target: 'surface', mode: 'turn', strokes });
      executedActions.push(op);
      return;
    }
    if (op === 'drag' || op === 'pan' || op === 'paint' || op === 'coast') {
      const mode = op === 'paint' ? 'draw' : 'pan';
      const strokes = step
        ? [{
            startFrame: hasFiniteNum(step.t) ? Math.max(0, Math.round((Number(step.t) / 1000) * 60)) : 4,
            endFrame: hasFiniteNum(step.t) && hasFiniteNum(step.dt)
              ? Math.max(1, Math.round(((Number(step.t) + Number(step.dt)) / 1000) * 60))
              : 24,
            from: [hasFiniteNum(step.x0) ? Number(step.x0) : 0.34, hasFiniteNum(step.y0) ? Number(step.y0) : 0.58],
            to: [hasFiniteNum(step.x1) ? Number(step.x1) : 0.68, hasFiniteNum(step.y1) ? Number(step.y1) : 0.34],
            ease: step.flick ? 'linear' : 'smooth',
            lift: true,
          }]
        : (op === 'paint' ? FLUID_DRAW_STROKES : PAN_STROKES_2);
      actions.push({ kind: 'pointer', target: stepTarget === 'surface' ? 'surface' : 'pattern', mode, strokes });
      executedActions.push(op);
      return;
    }
    if (op === 'wheel' || op === 'zoom') {
      const hasDx = step && hasFiniteNum(step.dx);
      const hasDy = step && hasFiniteNum(step.dy);
      const dx = hasDx ? (Number(step.dx) === 0 ? 0 : Number(step.dx)) : 0;
      const dy = hasDy ? (Number(step.dy) === 0 ? 0 : Number(step.dy)) : (hasDx ? 0 : (op === 'zoom' ? -120 : 180));
      const deltaMode = step && hasFiniteNum(step.deltaMode) ? Math.max(0, Math.round(Number(step.deltaMode))) : 0;
      const sf = step && hasFiniteNum(step.t) ? Math.max(0, Math.round((Number(step.t) / 1000) * 60)) : 4;
      const dt = step && hasFiniteNum(step.dt) ? Math.max(0, Number(step.dt)) : 260;
      const ef = Math.max(sf + 1, sf + Math.max(1, Math.round((dt / 1000) * 60)));
      actions.push({
        kind: 'wheel',
        op,
        target: stepTarget === 'surface' ? 'surface' : 'pattern',
        dx,
        dy,
        deltaMode,
        ctrlKey: step?.ctrlKey !== undefined ? !!step.ctrlKey : op === 'zoom',
        shiftKey: !!step?.shiftKey,
        altKey: !!step?.altKey,
        metaKey: !!step?.metaKey,
        x: step && hasFiniteNum(step.x) ? Number(step.x) : 0.5,
        y: step && hasFiniteNum(step.y) ? Number(step.y) : 0.5,
        startFrame: sf,
        endFrame: Math.min(frames - 1, ef),
      });
      executedActions.push(op);
      return;
    }
    if (op === 'zoom-pinch') {
      const fromZ = step && hasFiniteNum(step.from) ? Number(step.from) : (hasFiniteNum(ep?.diagnostics?.zoomRange?.start) ? Number(ep.diagnostics.zoomRange.start) : 1);
      const toZ = step && hasFiniteNum(step.to) ? Number(step.to) : (hasFiniteNum(ep?.diagnostics?.zoomRange?.end) ? Number(ep.diagnostics.zoomRange.end) : fromZ * 1.6);
      const sf = step && hasFiniteNum(step.t) ? Math.max(0, Math.round((Number(step.t) / 1000) * 60)) : 4;
      const dt = step && hasFiniteNum(step.dt) ? Math.max(0, Number(step.dt)) : 280;
      const ef = Math.max(sf + 1, sf + Math.max(1, Math.round((dt / 1000) * 60)));
      actions.push({
        kind: 'zoom-pinch',
        target: stepTarget === 'surface' ? 'surface' : 'pattern',
        from: fromZ,
        to: toZ,
        scale: fromZ > 0 ? +(toZ / fromZ).toFixed(4) : 1.5,
        x: step && hasFiniteNum(step.x) ? Number(step.x) : 0.5,
        y: step && hasFiniteNum(step.y) ? Number(step.y) : 0.5,
        startFrame: sf,
        endFrame: Math.min(frames - 1, ef),
      });
      executedActions.push(op);
      return;
    }
    if (op === 'slide') {
      dec = 1;
      const param = step?.param === 'tw' ? 'tw' : 'len';
      const lo = step && hasFiniteNum(step.from) && hasFiniteNum(step.to) ? Math.min(Number(step.from), Number(step.to)) : (param === 'tw' ? -0.45 : 0.9);
      const hi = step && hasFiniteNum(step.from) && hasFiniteNum(step.to) ? Math.max(Number(step.from), Number(step.to)) : (param === 'tw' ? 0.45 : 3.6);
      const origin = step && hasFiniteNum(step.from) ? Number(step.from) : 0.5 * (lo + hi);
      actions.push({
        kind: 'slider',
        selector: step?.cutId ? `#${param}${step.cutId}` : `#cards input[id^="${param}"]`,
        lo,
        hi: Math.abs(hi - lo) > 1e-4 ? hi : lo + 0.5,
        origin,
        cycles: 1.5,
        startFrame: 0,
        endFrame: Math.max(1, frames - 1),
        wave: 'sin',
      });
      executedActions.push(op);
      return;
    }

    // Genuinely unsupported action — NEVER silently replace with Pattern pan!
    if (!unsupportedOps.includes(op)) unsupportedOps.push(op);
  };

  if (traceSteps) {
    for (const step of traceSteps) translateSingle(step.op, step);
  } else {
    const seq = extractActionSequence(ep);
    for (const act of seq) translateSingle(act, null);
  }

  return {
    actions,
    expectedActions,
    executedActions,
    unsupportedOps,
    unsupported: unsupportedOps.length > 0,
    unsupportedReason: unsupportedOps.length > 0 ? `unsupported action(s): ${unsupportedOps.join(', ')}` : null,
    tab,
    dec,
  };
}

/**
 * Convert recent attended Orbiflow telemetry episodes (`?app=orbiflow`) into deduplicated trace specs,
 * sorted by severity (skips + pops + ghosting). Deduplicates by `(view/hash, action sequence, target,
 * device class, motion settings)` and preserves recorded actions faithfully without substituting Pattern pan.
 */
export function buildAttendedHotspotTraces(episodes, { limit = 6, includeIdle = false, maxFrames = null } = {}) {
  const ranked = (episodes || [])
    .filter((ep) => isAttendedHotspot(ep, { includeIdle }))
    .map((ep) => ({
      ep,
      hash: episodeHashFromRecord(ep),
      score: (Number(ep.skips) || 0) * 2 + (Number(ep.pops) || 0) * 3 + ((Number(ep.ghostMax) || 0) >= 0.4 ? 5 : 0),
    }))
    .filter((x) => x.hash && x.hash.includes('k='))
    .sort((a, b) => b.score - a.score);

  const seenKey = new Set();
  const out = [];
  for (const { ep, hash } of ranked) {
    const experimentKey = hotspotExperimentKey(ep, hash);
    if (seenKey.has(experimentKey)) continue;
    seenKey.add(experimentKey);

    const rawSeq = extractActionSequence(ep);
    const normSeq = rawSeq.map((a) => a.split('@')[0]);
    const primaryAction = String(ep.primaryAction || normSeq[0] || 'idle').toLowerCase().trim();
    const isPlay = primaryAction === 'play' || primaryAction === 'go' || normSeq.includes('play');
    const isIdle = !isPlay && normSeq.every((a) => IDLE_HOTSPOT_ACTIONS.has(a));
    const target = inferPrimaryTarget(ep, hash, normSeq);
    const deviceClass = normalizeDeviceClass(ep);
    const motionSettings = extractMotionSettings(ep, hash);

    const hz = (hasFiniteNum(ep.drawHz) && Number(ep.drawHz) > 0) ? Number(ep.drawHz)
      : ((hasFiniteNum(ep.hz) && Number(ep.hz) > 0) ? Number(ep.hz) : 60);
    const recordedDurationMs = hasFiniteNum(ep.durationMs) && Number(ep.durationMs) > 0
      ? Math.round(Number(ep.durationMs))
      : (hasFiniteNum(ep.frames) && Number(ep.frames) > 0 ? Math.round((Number(ep.frames) / hz) * 1000) : null);
    const recordedFrames = hasFiniteNum(ep.frames) && Number(ep.frames) > 0
      ? Math.round(Number(ep.frames))
      : (recordedDurationMs !== null ? Math.max(1, Math.round((recordedDurationMs / 1000) * hz)) : null);

    const baseFrames = recordedFrames !== null ? recordedFrames : (isPlay ? 360 : 180);
    const capFrames = hasFiniteNum(maxFrames) && Number(maxFrames) > 0 ? Math.round(Number(maxFrames)) : null;
    const partial = capFrames !== null && baseFrames > capFrames;
    const frames = partial ? capFrames : baseFrames;
    const replayedDurationMs = Math.round((frames / hz) * 1000);

    const built = buildFaithfulHotspotActions(ep, hash, target, frames);
    const chart = String(ep.chart || 'disc').toLowerCase();
    const print = String(ep.print || 'chain').toLowerCase();
    const sig = String(ep.sig || '3333');
    const actTag = normSeq.join('-').replace(/[^a-z0-9_-]+/gi, '_').slice(0, 32) || 'idle';
    const slug = `${sig}-${chart}-${print}-${actTag}-${out.length + 1}`.replace(/[^a-z0-9_-]+/gi, '_').toLowerCase();

    const oracleFrames = frames <= 2 ? [0, Math.max(0, frames - 1)] : [0, Math.floor((frames - 1) / 2), frames - 1];
    out.push({
      id: `live-hotspot-${slug}`,
      priority: 1,
      group: isIdle ? 'idle' : 'telemetry',
      liveHotspot: true,
      episodeId: ep.id ?? null,
      buildId: ep.buildId || null,
      deviceClass,
      motionSettings,
      target,
      primaryAction,
      experimentKey,
      status: built.unsupported ? 'unsupported' : 'ready',
      unsupported: built.unsupported,
      ...(built.unsupported ? { missingOp: built.unsupportedOps[0], unsupportedOps: built.unsupportedOps, unsupportedReason: built.unsupportedReason } : {}),
      partial,
      ...(partial ? { partialReason: `capped at ${capFrames} frames (recorded ${baseFrames} frames)` } : {}),
      recordedDurationMs,
      replayedDurationMs,
      recordedFrames,
      replayedFrames: frames,
      expectedActions: built.expectedActions,
      executedActions: built.executedActions,
      label: `Live hotspot ${sig} · ${chart} · ${print} · ${primaryAction} (skips=${ep.skips || 0}, pops=${ep.pops || 0}${ep.pops > 0 && !ep.popRule ? ' by the old count' : ''})`,
      sig,
      chart,
      print,
      tab: built.tab,
      dec: built.dec,
      hash,
      frames,
      warmup: 60,
      oracleFrames,
      actions: built.actions,
    });
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Pull recent attended Orbiflow hotspots (`?app=orbiflow`) from the collector API.
 * Gracefully returns `[]` if offline or the collector rejects the request.
 */
export async function fetchAttendedHotspots({
  api = DEFAULT_TELEMETRY_API,
  window = '24h',
  limit = 6,
  includeIdle = false,
  maxFrames = null,
  fetchFn = globalThis.fetch,
  timeoutMs = 3500,
} = {}) {
  if (typeof fetchFn !== 'function') return [];
  const base = String(api || DEFAULT_TELEMETRY_API).replace(/\/+$/, '');
  const url = /\/api\/episodes/.test(base)
    ? base
    : `${base}/api/episodes?app=orbiflow&window=${encodeURIComponent(window)}&compact=1&limit=200`;
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
  try {
    const res = await fetchFn(url, ctl ? { signal: ctl.signal } : undefined);
    if (!res || !res.ok) return [];
    const data = await res.json();
    const rows = Array.isArray(data) ? data : (Array.isArray(data?.episodes) ? data.episodes : []);
    return buildAttendedHotspotTraces(rows, { limit, includeIdle, maxFrames });
  } catch {
    return [];
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const ALL_TRACES = [...TRACES, ...TELEMETRY_TRACES, ...OVERNIGHT_TRACES];

export const TRACE_BY_ID = new Map(ALL_TRACES.map((t) => [t.id, t]));

export const CORE_TRACE_IDS = Object.freeze([
  'jets-3333-play',
  'jets-o33-play',
  'jets-2222-play',
  'jets-2star2-play',
  'jets-star432-flicks',
  'jets-23i-play',
  'jets-3333-slider-len',
  'jets-3333-slider-tw',
  'jets-333star-pan',
  'jets-22star-inf-uhp',
  'jets-star23inf-disc',
  'jets-star225-sphere',
  'twist-slider-3333',
  'play-22222-weave',
  'uhp-23i-chain-play',
  'disc-2222-commas-pan',
  'disc-3333-pebbles-pan',
  'disc-3333-ripples-pan',
  'disc-3333-kagome-pan',
  'len-3333-short',
]);

export const TRACE_GROUPS = {
  all: TRACES.map((t) => t.id),
  core: [...CORE_TRACE_IDS],
  jets: TRACES.filter((t) => t.group === 'jets').map((t) => t.id),
  p1: TRACES.filter((t) => t.priority === 1).map((t) => t.id),
  p2: TRACES.filter((t) => t.priority === 2).map((t) => t.id),
  fluid: TRACES.filter((t) => t.group === 'fluid').map((t) => t.id),
  play: TRACES.filter((t) => t.group === 'play').map((t) => t.id),
  pan: TRACES.filter((t) => t.group === 'pan').map((t) => t.id),
  sliders: TRACES.filter((t) => t.group === 'sliders').map((t) => t.id),
  idle: TRACES.filter((t) => t.group === 'idle').map((t) => t.id),
  overnight: OVERNIGHT_TRACES.map((t) => t.id),
  lab: OVERNIGHT_TRACES.map((t) => t.id),
  telemetry: [
    ...TELEMETRY_TRACES.map((t) => t.id),
    ...OVERNIGHT_TRACES.map((t) => t.id),
    'jets-star238-fast',
    'jets-star432-flicks',
    'jets-3333-play',
    'jets-3333-pan',
    'len-3333-short',
  ],
};

/**
 * Resolve a CLI `--trace` selector into an ordered list of trace definitions.
 * Accepts group names (`all`, `jets`, `p1`, `p2`, `fluid`, `play`, `pan`, `sliders`, `idle`, `telemetry`),
 * exact IDs, comma-separated lists of IDs/groups, or a regex/substring pattern.
 */
export function resolveTraces(spec = 'all') {
  if (!spec || spec === 'all') return TRACES.slice();
  const tokens = String(spec).split(',').map((s) => s.trim()).filter(Boolean);
  const seen = new Set();
  const out = [];
  const add = (t) => {
    if (t && !seen.has(t.id)) {
      seen.add(t.id);
      out.push(t);
    }
  };
  for (const tok of tokens) {
    if (TRACE_GROUPS[tok]) {
      for (const id of TRACE_GROUPS[tok]) add(TRACE_BY_ID.get(id));
    } else if (TRACE_BY_ID.has(tok)) {
      add(TRACE_BY_ID.get(tok));
    } else {
      const rx = new RegExp(tok, 'i');
      const matches = ALL_TRACES.filter((t) => rx.test(t.id) || rx.test(t.label));
      if (!matches.length) throw new Error(`Unknown trace or group: ${tok}`);
      for (const m of matches) add(m);
    }
  }
  return out;
}
