// sharp-layers-lists.mjs: the page's own lists, as the net's grid takes them (lib/sharp-layers.mjs, gridOf): the prints of its menu, and the charts of each kind of surface.
import fs from 'node:fs';

const src = (f) => new URL(`../../src/${f}`, import.meta.url);

export async function listsOf() {
  const [{ CHARTS, CHARTS_OFFERED, CHARTS_MORE }, { sphereChartsFor }, { euclidChartsFor }] = await Promise.all(['chart.js', 'sphere-chart.js', 'euclid-chart.js'].map((f) => import(src(f))));
  const prints = [...new Set([...fs.readFileSync(src('page.template.html'), 'utf8').matchAll(/\bdata-print="([^"]+)"/g)].map((m) => m[1]))];
  const chartsOf = (kind) => (kind === 'H' ? [...new Set([...CHARTS_OFFERED, ...CHARTS_MORE, ...CHARTS])] : /centro/.test(kind) ? sphereChartsFor(kind) : euclidChartsFor(kind));
  return { prints, chartsOf };
}
