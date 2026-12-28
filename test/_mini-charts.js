// The charts that the full app offers, by a surface of each geometry.
import { CHARTS_MORE, CHARTS_OFFERED } from '../src/chart.js';
import { EUCLID_FRIEZE_CHARTS, EUCLID_WALLPAPER_CHARTS } from '../src/euclid-chart.js';
import { sphereChartsFor } from '../src/sphere-chart.js';

export const chartsOffered = [
  ['642', [...CHARTS_OFFERED, ...CHARTS_MORE]],
  ['632', EUCLID_WALLPAPER_CHARTS],
  ['*22i', EUCLID_FRIEZE_CHARTS],
  ['532', sphereChartsFor('noncentro')],
];
