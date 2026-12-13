// views-note.js — Chart/view registry for the pattern view selector popover (clean labels only, no descriptions).

export const SAYS_MOST = 0;

/** Supported views per surface family; descriptions are intentionally empty (label-only selector). */
export const VIEW_SAYS = {
  H: {
    disc: '',
    uhp: '',
    klein: '',
  },
  S_centro: {
    globe: '',
    stereo: '',
    peirce: '',
    projdisc: '',
  },
  S_noncentro: {
    globe: '',
    stereo: '',
    peirce: '',
    lambert: '',
  },
  wallpaper: {
    plane: '',
    proj: '',
    riemann: '',
  },
  frieze: {
    ring: '',
    plane: '',
  },
  rosette: {
    plane: '',
    logpolar: '',
    riemann: '',
  },
};
// views-note.js — the views of a surface as the selector under the picture lists them: whose views they are, a row for
// each, and how many there are in words. Names alone: his notes of Thu 10 Dec 2026, 12:44, "I don't need explanation
// for the view selector like Poincaré disk upper half-plane. I just need the, labels, like Poincaré disk. Drop the
// description", and 14:20, "I just need the name. I don't need the description." The names are the charts' own
// (CHART_NAMES, SPHERE_CHART_NAMES, euclidChartName): there is no second list of them, and no sentence anywhere.

const COUNT = ['No', 'One', 'Two', 'Three', 'Four', 'Five'];

/** The family a surface's views go by: 'H', 'S_centro' / 'S_noncentro', or the flat kind ('wallpaper', 'frieze',
 *  'rosette'); null where the page shows no pattern (a bad orbifold). kind: the model's kind; sub: the subtype, as
 *  euclidSubtype or sphereSubtype says. */
export const viewFamily = (kind, sub = null) => (
  kind === 'H' ? 'H'
    : kind === 'S' ? (sub === 'centro' ? 'S_centro' : 'S_noncentro')
    : kind === 'E' ? (sub || 'wallpaper')
    : null
);

/**
 * The selector's rows for a surface: [{ id, name, now }], in the order the page steps through the views.
 *   ids      the surface's views, in that order
 *   nameOf   id -> the view's name
 *   now      the view in front
 */
export const viewRows = (ids, nameOf, now) => ids.map((id) => ({ id, name: nameOf(id), now: id === now }));

/** The rows' heading, for a reader of the screen: how many views the pattern has on this surface. */
export const viewsHead = (n) => `${COUNT[n] || String(n)} ${n === 1 ? 'view' : 'views'} of the pattern`;
