// All that the page says, apart from what each pattern says of itself (designs/).
export const SURFACES = [
  ['Flat', '632 442 333 *632 4*2 3*3 2222 o xx'],
  ['Round', '532 432 332 *532 3*2 223'],
  ['Saddle', '237 245 *642 433 3*4 3333 22222'],
  ['With cusps', '23i 24i 2ii iii *iii'],
  ['With handles', 'oo o2 xxx'],
];
export const SOME = '632 442 333 2222 o *632 4*2 3*3 xx 532 432 332 *532 3*2 2x 237 245 *642 433 3*4 3333 *2223 23i iii'.split(' ');
export const SHOWN = { 6: ['632', '532', '237', '*642', '23i', '3*3', 'xx', 'oo'], 4: ['442', '432', '245', '*642', '24i', '4*2', 'o', '22222'] };
export const HERO = [['knot-scroll', '632'], ['knot-scroll', '532'], ['knot-scroll', '237'], ['knot-scroll', '23i'], ['knot-scroll', 'oo']];
export const LEAD = 'Ten new patterns, each drawn once for flat wallpaper. A method from <a href="https://arxiv.org/abs/2507.07569">a 2025 paper</a> then carries them, live, to spheres, saddles, cusps and handles without redrawing a line. You can draw your own, on any surface, and see it on all.';
export const STEPS = [
  ['1. Draw it flat', 'step-1', 'Wallpaper <b>632</b> or <b>442</b> is made of copies of one triangle. Its corners are a turn of six (or four), a half-turn and a turn of three (or four).'],
  ['2. Cut the surface alike', 'step-2', 'Any net of vertices, edges and faces cuts a surface into triangles of the same kind: vertex, middle of an edge, middle of a face. Each one wears the triangle of the wallpaper.'],
  ['3. Before averaging', 'step-3', 'Laid on straight, the pattern gets there but is bent out of shape. Here <b>23(30)</b>, where thirty turns meet at one point.'],
  ['4. After averaging', 'step-4', 'Every point moves to the average of its neighbors. A neighbor in the next triangle counts as its mirror image. After a few hundred rounds angles are right again, and circles look round.'],
];
export const SOURCES = `
<p><b>The paper.</b> Montag, Reinhardt and Richter-Gebert, <a href="https://arxiv.org/abs/2507.07569">The Smooth Power of the “Neandertal Method”</a> (2025), turn flat ornaments into pictures like Escher’s <i>Circle Limit</i>. These lessons are theirs:</p>
<ul>
<li>Keep angles. A map that keeps angles leaves small shapes as they were, so the drawing survives.</li>
<li>Only one triangle has to be mapped. Reflection in its sides does the rest, and the lines run on smoothly.</li>
<li>Plain averaging finds that map. No special functions are needed.</li>
<li>The corners stay where they are, since there the number of arms changes.</li>
</ul>
<p>They treat flat to hyperbolic, and say that groups without mirrors need more care: for <b>2222</b> they have numerical evidence and no proof.</p>
<p><b>What I added.</b> The paper changes one group into a related one. Here the triangles come from a net on the surface, so the surface does not have to be a relative of the wallpaper. That brings in spheres, cusps, handles and surfaces without mirrors. I also added the choice of the net, the patterns and the pen. I have not searched for earlier work that does the same.</p>
<p><b>How well it works.</b> I checked it by measuring angles. On <b>237</b>, <b>532</b> and <b>∗642</b> small circles stay round to within 2 to 3 % away from the corners. On the patterns’ own wallpaper nothing changes at all.</p>`;
export const LIMITS = `<ul>
<li>__COUNT__ of Orbiflow Mini’s 146 surfaces can wear these. Those that run out for ever (funnels, and most rosettes) and the very roundest (<b>1</b>, <b>22</b>) cannot yet. With four handles or more the net takes too long to find.</li>
<li>Surfaces with handles are stretched somewhat: <b>oo</b> by about __OO__ % with a six-fold pattern, and by 17 % with Swell or Lotus court. Nothing in their symmetry holds the net in place. Where the averaging would fold, I stop it early.</li>
<li>A pattern that turns one way cannot do so all over a surface with <b>∗</b> or <b>×</b>. It meets its own mirror image there, along the mirrors or along a few lines that the method picks.</li>
<li>At a cusp the arms get so many that the middle fills with one color.</li>
<li>I have not tried it on a phone or a real graphics card, so I cannot say how fast it is there.</li>
</ul>`;
export const ADVICE = `<p>For a layer in Orbiflow I would take <b>Triskele scroll</b>. It is bold, has few colors, shows left from right at a glance, and its spirals look at home with five, seven or endless arms. <b>Woven stars</b> is the most beautiful still, but its hand shows only in the weave. <b>Swell</b> is the simplest.</p>
<p>The same engine could also bring <b>Your own</b> to the full app: draw on the surface you are looking at, with its symmetry.</p>`;
