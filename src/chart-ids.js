// chart-ids.js — a chart by its number: `G.chartId` of a chart's geometry (chartGeom, euclidChartGeom, sphereChartGeom)
// and `uChart` in the shaders. The three families are numbered apart, so a bare 2 is Klein's disc, Riemann's sphere or
// Peirce's square by the surface it stands on.

/** The hyperbolic plane's charts (3 is the flat plane where one program draws both). */
export const DISC_ID = 0, UHP_ID = 1, KLEIN_ID = 2, BAND_ID = 4;
/** The radial charts' number, all four: which of them, and its number, are G.rk and G.ra (the shaders' uRadial). */
export const RADIAL_ID = 5;
/** The flat plane's. */
export const PLANE_ID = 0, PROJ_ID = 1, RIEMANN_ID = 2, RING_ID = 3;
/** The sphere's. */
export const GLOBE_ID = 0, STEREO_ID = 1, PEIRCE_ID = 2, PROJDISC_ID = 3, LAMBERT_ID = 4, LEE_ID = 5, MERCATOR_ID = 6;
