// words.js — everything the page says, in one place. The table of the ways and TAKE are what is filled in as the ways are measured; the rest seldom changes.

// ---- THE TABLE OF THE WAYS ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
//
//   slip     [of the forward ink, of the backward ink], round the 4-fold centre of his view (check/measure.mjs)
//   lively   how many times a second the flow draws a drop out e-fold (lab/look.mjs)
//   cost     milliseconds of the graphics card for one picture of the size and on the machine that COST_OF names
//   how      how it is solved: one or two sentences
//   see      what one sees: one sentence
// A number that is null is not shown, and neither is a sentence that is ''. A row that ways.js does not name is not shown either.
export const TABLE = {
  today: {
    slip: [0.83, 0.98], lively: null, cost: null,
    how: 'A film of the forward ink, six pictures a second, is played backwards. Between two pictures the ink goes with the wind of the forward jets alone, and one picture fades into the next.',
    see: 'The backward arms tremble six times a second, most of all round the 4-fold centre.',
  },
  wind: {
    slip: [null, null], lively: null, cost: null,
    how: 'The same film. Between two pictures the ink goes with the whole wind, the one that really moved it.',
    see: '',
  },
  one: {
    slip: [null, null], lively: null, cost: null,
    how: 'The nearest picture of the film alone, carried by the whole wind. Ink that has come out since then is laid on the way.',
    see: '',
  },
  traced: {
    slip: [0.51, 0.31], lively: null, cost: null,
    how: 'No picture is kept. Each pixel goes back along the wind to the jet that its ink came from. Ink that will be caught is the same question, asked at the turned place and the mirrored moment.',
    see: 'Both kinds of ink flow alike, and their edges stay sharp at any zoom.',
  },
  wild: { slip: [null, null], lively: null, cost: null, how: '', see: '' },
  loop: { slip: [null, null], lively: null, cost: null, how: '', see: '' },
  whirls: { slip: [null, null], lively: null, cost: null, how: '', see: '' },
  honey: { slip: [null, null], lively: null, cost: null, how: '', see: '' },
  drawn: { slip: [null, null], lively: null, cost: null, how: '', see: '' },
  drops: { slip: [null, null], lively: null, cost: null, how: '', see: '' },
};
export const COST_OF = 'for a picture of 2460 × 1816 px on a Mac mini';

// ---- THE RECOMMENDATION: the lead fills this in ---------------------------------------------------------------------------------------------------------------------------------------------------------
//   way      the id of the way to take (ways.js); `settled` false marks the words as not yet the last ones
export const TAKE = {
  settled: false,
  way: 'traced',
  title: 'I would take Traced',
  text: 'It cures the jitter whatever the flow, because both kinds of ink are found by the same rule. What to choose after that is only how lively the flow is.',
};

// ---- the rest -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
export const PAGE = {
  title: 'Reverse Flow Lab',
  lead: 'The same jets at the same moment, solved in two ways. Drag the line between them.',
  strip: 'Jitter draws saw teeth, a fluid draws curves',
  stripText: ['The line', 'of the picture through two seconds, time downwards.'], // (the line's sign stands between the two)
  ways: 'Backward ink should slip no more than forward ink',
  waysText: 'Slip is the part of the motion that the wind does not explain. At 0 the ink is a fluid. At 1 the wind explains nothing.',
  lively: 'Lively: how many times a second the flow draws a drop of ink out e-fold.',
};
/** The sentences that explain, each under a headline that says what was found. */
export const WHY = [
  {
    title: 'The jitter is in the film, not in the flow',
    text: 'Orbiflow films the forward ink, 36 pictures in 6 seconds, and plays the film backwards. In between it moves the ink by the wind of the forward jets alone. The wind that really moved it is that of all jets. So each picture drifts off and gives way to the next one, six times a second.',
  },
  {
    title: 'Slip counts it',
    text: 'Carry one frame on by the wind for a sixtieth of a second and compare it with the next frame. What is left of the change, as a part of the whole change, is the slip.',
  },
  {
    title: 'The flow itself needs heavy friction',
    text: 'The jets that catch are the jets that blow, turned a quarter about the 4-fold axis with time reversed. The solver reads their part of the wind from its own last period. That settles only while friction takes most of the motion away within a second. Livelier water needs another way of solving, and some of the ways here are that.',
  },
];
export const CENTRE = 'the 4-fold centre';
export const HIS_VIEW = 'https://yaroslavvb.github.io/orbiflow/#k=432&chart=peirce&print=jets&tc=t2.r0.0&v=-0.1675271_0.1375316_-0.0236082_0.9759418_-0.0354141_-0.1591706&z=4.625';
export const HOME = 'https://yaroslavvb.github.io/orbiflow/reverse-flow-lab/';

/** What is said when something cannot be, in whole sentences. */
export const TROUBLE = {
  webgl: 'This browser has no WebGL 2, so the picture cannot be drawn here. A newer Chrome, Edge, Firefox or Safari has it.',
  floats: 'This graphics card cannot draw into tables of fractions, and the flow is kept in such tables. The picture cannot be drawn here.',
  size: 'This graphics card takes no table as large as the flow needs. The picture cannot be drawn here.',
  lost: 'The graphics card has taken the picture away. It comes back by itself as soon as the card is free.',
  start: (why) => `The picture could not be started: ${why}`,
  way: (name, why) => `${name} cannot be drawn here: ${why}`,
};
