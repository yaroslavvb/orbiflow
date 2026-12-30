// sharp-layers-lists.mjs: the page's own lists, as the net's grid takes them (lib/sharp-layers.mjs, gridOf; and lib/budget.mjs, viewsOf): the prints of its menu, the charts of each kind of surface, and which prints a surface has.
import fs from 'node:fs';

const src = (f) => new URL(`../../src/${f}`, import.meta.url);

export async function listsOf() {
  const [{ CHARTS, CHARTS_OFFERED, CHARTS_MORE, chartsOffered }, { sphereChartsFor }, { euclidChartsFor }, { makeModel }, { parseSignature }, { noPrintOn }] = await Promise.all(['chart.js', 'sphere-chart.js', 'euclid-chart.js', 'model.js', 'signature.js', 'print-on.js'].map((f) => import(src(f))));
  const prints = [...new Set([...fs.readFileSync(src('page.template.html'), 'utf8').matchAll(/\bdata-print="([^"]+)"/g)].map((m) => m[1]))];
  // (a surface that is all funnel has every view of the others, and two of its own: the geodesic strip and its ring)
  const tubes = chartsOffered(makeModel(parseSignature('ff'))).filter((c) => !CHARTS_OFFERED.includes(c));
  const chartsOf = (kind) => (kind === 'H' ? [...new Set([...CHARTS_OFFERED, ...CHARTS_MORE, ...CHARTS])] : kind === 'tube' ? tubes : /centro/.test(kind) ? sphereChartsFor(kind) : euclidChartsFor(kind));
  const models = new Map(), has = (sig, print) => { if (!models.has(sig)) models.set(sig, makeModel(parseSignature(sig))); return !noPrintOn(models.get(sig), print); };
  return { prints, chartsOf, has };
}
