// sharp-layers-lists.mjs: the page's own lists, as the net's grid takes them (lib/sharp-layers.mjs, gridOf; and lib/budget.mjs, viewsOf): the prints of its menu, the charts of each kind of surface, which prints a surface has, and which take Time + Color.
import fs from 'node:fs';

const src = (f) => new URL(`../../src/${f}`, import.meta.url);

export async function listsOf() {
  const [{ CHARTS, CHARTS_OFFERED, CHARTS_MORE }, { sphereChartsFor }, { euclidChartsFor }, { makeModel }, { parseSignature }, { noPrintOn }, { takesTc }] = await Promise.all(['chart.js', 'sphere-chart.js', 'euclid-chart.js', 'model.js', 'signature.js', 'print-on.js', 'print-kinds.js'].map((f) => import(src(f))));
  const prints = [...new Set([...fs.readFileSync(src('page.template.html'), 'utf8').matchAll(/\bdata-print="([^"]+)"/g)].map((m) => m[1]))];
  const chartsOf = (kind) => (kind === 'H' ? [...new Set([...CHARTS_OFFERED, ...CHARTS_MORE, ...CHARTS])] : /centro/.test(kind) ? sphereChartsFor(kind) : euclidChartsFor(kind));
  const models = new Map(), has = (sig, print) => { if (!models.has(sig)) models.set(sig, makeModel(parseSignature(sig))); return !noPrintOn(models.get(sig), print); };
  return { prints, chartsOf, has, takesTc };
}
