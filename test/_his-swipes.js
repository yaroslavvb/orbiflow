// _his-swipes.js — three of his swipes over an open ball, as the page kept them, for the tests of a hand on one (open-ball.test.js, open-ball-back.test.js).

/** Of the evening of Sun 27 Dec 2026, before 20:31: [ms since the first, px across, px up]. A wall that there was then had held the first 61 times, the second 137 and the last 36. */
export const SWIPES = {
  up: [[0, 0, 5], [33, 0, -1], [49, -2, -6], [66, -4, -19], [91, -5, -32], [100, -2, -20], [116, -3, -35], [132, -4, -28], [150, -2, -24], [166, -2, -14], [183, -1, -10], [208, -2, -14], [225, -2, -6], [308, 1, 1], [325, 3, 6], [342, 3, 10], [365, 11, 70], [383, 9, 69], [399, 6, 64], [416, 5, 105], [441, 5, 110], [466, 1, 161], [491, 0, 252], [516, 0, 171], [542, 0, 159], [575, 0, 194], [608, 0, 179], [650, 0, 159], [691, 0, 170], [741, 0, 168], [791, 0, 137], [841, 0, 108]],
  'on and on': [[541, 0, 1], [573, 6, 13], [591, 5, 25], [624, 3, 52], [649, -5, 36], [674, -5, 28], [699, -2, 57], [724, 0, 65], [749, 0, 71], [774, 0, 69], [791, 0, 42], [816, 0, 57], [833, 0, 35], [858, 0, 45], [883, 0, 41], [908, 0, 35], [940, 0, 42], [983, 0, 41], [1049, 0, 53], [1107, 0, 31], [1217, -1, 20], [1250, -9, -5], [1283, -18, -13], [1308, -16, -11], [1358, -24, -16], [1391, -30, -15], [1424, -21, -9]],
  'and back': [[0, 0, 53], [9, 0, 57], [25, 0, 119], [49, 0, 170], [67, 0, 106], [92, 0, 149], [125, 0, 184], [159, 0, 164], [200, 0, 180], [250, 0, 151], [300, 0, 122], [366, 0, 128], [449, 0, 114], [825, -1, -6], [834, -5, -20], [850, -20, -82], [867, -40, -158], [884, -20, -85], [892, -29, -105], [900, -32, -103], [910, -35, -100], [926, -72, -186], [942, -75, -169], [967, -108, -228]],
};
/** One of them over the sheet S, with the pointer at `at`: each event in the picture that its time falls into, and on until nothing moves. each(): after every picture */
export function swipeAs(S, path, at, each = () => {}) {
  let i = 0;
  for (let n = 0; n < 400 && (i < path.length || S.disc.moving()); n++) {
    for (; i < path.length && 0.06 * (path[i][0] - path[0][0]) < n + 0.01; i++) { const [, dx, dy] = path[i]; S.say('wheel', 0, at, { deltaX: dx, deltaY: dy, deltaMode: 0, wheelDeltaX: -3 * dx, wheelDeltaY: -3 * dy }); }
    S.frames(); each();
  }
}
