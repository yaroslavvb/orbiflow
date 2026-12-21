// meter-words.js — the words the meters share, each written once: how bad a ghost is, how sharp a picture is, what a skip
// comes of, and the sixtieth of a second that a skip is counted in. Pure: it imports nothing and reads nothing of the page.

/** The score from which a frame is counted as ghosting (GHOST_COUNT_JND, ghost-model.js), the grade of a score, and the grades from the least. */
export const GHOST_COUNTED = 0.40;
export const ghostGradeOf = (score) => (score >= 0.70 ? 'severe' : score >= GHOST_COUNTED ? 'moderate' : score >= 0.15 ? 'mild' : 'none');
export const GHOST_RANK = { none: 0, mild: 1, moderate: 2, severe: 3 };

/** How sharp a picture is, from the sharpest. */
export const GRADE_RANK = { sharp: 0, soft: 1, blurry: 2 };

/** No skip of any cause; and the causes, in the order the reports give them. (Which of them a witness speaks of: normalizeCause, skip-account.js.) */
export const emptyCauseCounts = () => ({
  'shown-lost': 0, 'shown-held': 0, screen: 0, gpu: 0, 'work-overrun': 0, handover: 0, clock: 0,
  'drag-cadence': 0, 'wheel-cadence': 0, 'zoom-cadence': 0, 'play-cadence': 0, 'coast-cadence': 0, unknown: 0,
});
export const PRIMARY_CAUSES = Object.freeze(Object.keys(emptyCauseCounts()));

/** A picture's time at 60 frames a second, in ms. */
export const SIXTIETH = 1000 / 60;
