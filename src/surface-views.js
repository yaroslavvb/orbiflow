// surface-views.js: which other drawings of a surface the page knows (pure: no page, no GL).
//
// The Surface pane draws every surface in one manner: a sphere with handles, cross-caps and mirrors on it. Some
// surfaces have a famous drawing of their own. His ask, Sat 12 Dec 2026, 21:33: "I want to have a button in the surface
// view which ... if it's a famous surface ... tries to give me a choice among other known representations", and Sun
// 13 Dec, 08:44: "additional surface views and then keep filling them out." And Mon 28 Dec: "add more choices of surfaces
// ... I want to find interesting homeomorphic examples of surfaces which are famous or have literature covering it."
//
// To fill out: write the drawing in the file of its family (surface-shapes-*.js), list it here under the surface it is a
// drawing of, name it, and tell its story (cards/models-*.json). test/_surface-models.js counts every drawing's handles,
// cross-caps and rims on its mesh and holds it to the line it is listed on: a drawing cannot be listed under a surface it is not.

import { chiOf, parseSignature, sigTextOf } from './signature.js';
import { cap, list, nameOf, some } from './describe.js';

/**
 * The drawings of each surface, in the order the board shows them. A surface is written as one types it; however it is typed on the page, its drawings are found (surfaceKey).
 * Each is a model of the surface itself: it has as many handles, cross-caps and rims, where a mirror is a rim, and so is a cusp and a funnel, each cut off. (Cone points and
 * corners are not marked on a drawing: QUEUE.md, item 30.) The disc and the cylinder themselves are not here: the page's own figures of * and ** are those (round-plate.js, tube.js).
 */
const MODELS = {
  1: ['morin', 'horned_sphere', 'fox_artin', 'great_icosahedron', 'great_stellated'],
  x: ['boy', 'roman', 'crosscap', 'kusner_five', 'heptahedron', 'boy_cube', 'boy9'],
  xx: ['bottle', 'fig8', 'lawson_klein', 'ida', 'klein_stein', 'flat_klein'],
  xxx: ['lawson_dyck', 'cervone'],
  xxxx: ['lawson_four', 'cubohemioctahedron'],
  o: ['torus', 'coffee_mug', 'clifford', 'hopf_torus', 'flat_torus', 'umbilic_torus', 'wente_torus', 'bonnet_torus', 'bonnet_mate', 'knotted', 'solenoid', 'stellarator', 'kaleidocycle', 'szilassi', 'csaszar', 'diplotorus', 'torculo', 'octahemioctahedron', 'dodeca_ring', 'eight_torus', 'bagel_half', 'blum_cyclide'],
  oo: ['lawson', 'utah_teapot', 'handcuffs', 'knotted_wye', 'stewart_g2', 'origami_genus2'],
  ooo: ['eightfold_way', 'pretzel', 'klein_tetra', 'klein_snub', 'dyck_octahedra', 'cubicuboctahedron', 'rulpidon', 'leonardo_tetra', 'mizhaev', 'petersen'],
  oooo: ['great_dodecahedron', 'stellated_dodeca', 'dodecadodeca', 'gordan_tunnels', 'shirt_button', 'leonardo_prism', 'lawson_k33', 'lawson_41'],
  ooooo: ['tanglecube', 'menger', 'leonardo_cube', 'grunbaum_g5', 'ditrigonal', 'lawson_51'],
  oooooo: ['clebsch', 'boole_stott'],
  ooooooo: ['seven_wheel', 'wiffle_ball', 'leonardo_octa', 'stewart_g7', 'hurwitz_g7'],
  // sheets with mirrors: the rims are red
  '*': ['hyperbolic_disc', 'saddle', 'enneper'],
  '**': ['hopf_band', 'schwarz_lantern', 'catenoid', 'hyperboloid'],
  '***': ['trousers', 'ring_chain'],
  '****': ['t_shirt'],
  '*x': ['sudanese', 'paper_triangle', 'elastic_band', 'recycling_symbol', 'hexaflexagon', 'trefoil_moebius', 'boy_cap'],
  '**x': ['eight'],
  '*xx': ['mobius_shorts'],
  'o*': ['trefoil_page', 'figure_eight_film'],
  'o*i': ['long_trefoil'],
  'o**': ['strange', 'solomon_page'],
  'o***': ['borromean_film', 'triple_page'],
  'oo*': ['cinquefoil_page'],
  'oo**': ['hexafoil_page'],
  'oooo***': ['sextic_page'],
  '*3333': ['schwarz_film'],
  '*222222': ['hexagon_film'],
  // folded from flat paper
  2222: ['tetra_pak', 'tea_bag', 'cayley_pillow', 'pillow_tetra'],
  '4*2': ['cone_442'],
  '3*3': ['cone_333'],
  '2*22': ['cone_2222'],
  '22*': ['open_carton'],
  // surfaces of revolution with one or two points of the sphere's
  3: ['tannery_pear'],
  23: ['tannery_lemon'],
  22: ['spindle_2'],
  33: ['spindle_3'],
  // surfaces that run on for ever
  '.': ['enneper', 'helicoid', 'monkey_saddle', 'saddle'],
  ii: ['catenoid', 'hyperboloid', 'hopf_band'],
  'i*': ['gabriels_horn', 'pseudosphere'],
  '*ii': ['saint_gilles'],
  ix: ['meeks_band', 'cylindroid', 'trefoil_moebius'],
  ff: ['hyperboloid', 'catenoid', 'minding_neck'],
  iii: ['trinoid', 'ring_chain'],
  fff: ['bell_bottoms', 'trinoid'],
  ffi: ['bell_bottoms', 'trinoid'],
  fii: ['bell_bottoms', 'trinoid'],
  iiii: ['clebsch_cubic', 'ideal_tetrahedron', 'tetranoid', 'noid_4'],
  ffff: ['monkey_pants', 'clebsch_cubic', 'tetranoid', 'noid_4'],
  oi: ['chen_gackstatter', 'genus_one_helicoid', 'trefoil_page', 'figure_eight_film'],
  of: ['genus_one_helicoid', 'chen_gackstatter'],
  oii: ['catenoid_enneper', 'solomon_page'],
  off: ['catenoid_enneper'],
  oiii: ['costa', 'fermat_cubic', 'borromean_film', 'triple_page'],
  ooi: ['chen_gack_2', 'cinquefoil_page'],
  oof: ['chen_gack_2'],
  ooii: ['hexafoil_page'],
  ooiii: ['hoffman_meeks'],
  oooiii: ['hoffman_meeks_3'],
  ooooiii: ['sextic_page'],
  ooooooiiiii: ['calabi_yau'],
};
/** A cover that goes on without end: a piece of it is drawn. */
const ENDLESS = 'endless';
/**
 * The covers that stand for a surface in the books: a solid, or a map on a surface with handles, whose own symmetries are the ones that the signature names. So many copies
 * of the surface make it up: 120 of ∗532 the icosahedron. How many is worked out from what it is a surface of itself, which is typed before it; only where that is flat, and its Euler number 0, the
 * number is typed too ('o:48'), as for the plane with its middle kept, a rosette's ('.:3').
 *
 * That a map has such a quotient is no matter of the Euler numbers alone. For the regular maps here (Klein's, Dyck's, Bring's, Boole Stott's, the great dodecahedron, Lawson's surface, the cell of the P
 * surface, the octahemioctahedron) every kind of subgroup of all their symmetries was run through on Mon 28 Dec 2026, its quotient read off from how the small triangles are glued, and these lines are among
 * what came out: 131 kinds for the P surface, as Robins, Ramsden and Hyde count them. For the surfaces with ends the groups act on a sphere less a few points, and were let act on those.
 */
const COVERS = {
  '*532': { 1: ['icosahedron', 'dodecahedron', 'soccer_ball', 'great_icosahedron', 'great_stellated'] },
  532: { 1: ['snub_dodecahedron', 'icosahedron', 'dodecahedron', 'soccer_ball'] },
  '*432': { 1: ['cube', 'octahedron', 'kelvin_cell'] },
  432: { 1: ['snub_cube', 'brazuca', 'cube', 'octahedron'] },
  '*332': { 1: ['tetrahedron', 'trunc_tetra', 'tetrapod'] },
  332: { 1: ['tetartoid', 'trionda', 'tetrahedron', 'trunc_tetra'] },
  '3*2': { 1: ['pyritohedron', 'volleyball', 'jessen'] },
  '2*2': { 1: ['tennis_ball', 'sphericon', 'oloid', 'weaire_phelan'] },
  '2*3': { 1: ['durer_solid'] },
  '*222': { 1: ['monge_ellipsoid'] },
  222: { 1: ['disphenoid'] },
  '*223': { 1: ['associahedron'] },
  223: { 1: ['schoenhardt'] },
  '*225': { 1: ['c70'] },
  225: { 1: ['twisted_prism_5'] },
  '*226': { 1: ['snow_crystal'] },
  226: { 1: ['twisted_prism_6'] },
  '*22': { 1: ['gomboc', 'heart'] },
  '*33': { 1: ['meissner'] },
  22: { 1: ['steffen', 'biprism'] },
  '2x': { 1: ['morin'] },
  '3x': { x: ['boy', 'boy_cube'] },
  '5x': { x: ['kusner_five'] },
  '2*': { 1: ['perfect_box_2'] },
  '*': { 1: ['scutoid'] },
  x: { 1: ['perfect_box'] },
  '(15)x': { 1: ['noperthedron'] },
  '*3': { 3: ['tannery_pear'] },
  '*23': { 23: ['tannery_lemon'] },
  // the wallpapers: a torus of eight triangles and four hexagons, flat in its own metric, and the square torus
  '*632': { 'o:48': ['octahemioctahedron'] },
  632: { 'o:42': ['szilassi', 'csaszar'], 'o:24': ['octahemioctahedron'] },
  '*333': { 'o:24': ['octahemioctahedron'] },
  333: { 'o:12': ['octahemioctahedron'] },
  '3*3': { 'o:24': ['octahemioctahedron'] },
  '*442': { 'o:8': ['clifford', 'flat_torus'] },
  442: { 'o:4': ['clifford', 'flat_torus'] },
  '*2222': { 'o:4': ['torus'], 'o:8': ['octahemioctahedron'] },
  2222: { 'o:2': ['torus'] },
  '22x': { 'o:8': ['octahemioctahedron'] },
  // the strips
  'i*': { 'ii:2': ['catenoid'] },
  '*ii': { 'ii:2': ['catenoid'] },
  '22i': { 'ii:2': ['catenoid', 'hopf_band'] },
  '2*i': { 'ii:4': ['catenoid'] },
  '*22i': { 'ii:4': ['catenoid'] },
  // the hyperbolic triangles: maps on closed surfaces
  '*237': { ooo: ['eightfold_way', 'klein_tetra', 'klein_snub'], ooooooo: ['seven_wheel', 'hurwitz_g7'] },
  237: { ooo: ['eightfold_way', 'klein_tetra', 'klein_snub'], ooooooo: ['seven_wheel', 'hurwitz_g7'] },
  '2,3,30': { ooo: ['petersen'] },
  337: { ooo: ['eightfold_way'] },
  '*238': { ooo: ['dyck_octahedra'], ooooo: ['grunbaum_g5'] },
  238: { ooo: ['dyck_octahedra'], ooooo: ['grunbaum_g5'] },
  '*248': { ooo: ['dyck_octahedra'] },
  248: { ooo: ['dyck_octahedra'] },
  '*288': { ooo: ['dyck_octahedra'] },
  288: { ooo: ['dyck_octahedra'] },
  '*433': { ooo: ['dyck_octahedra'] },
  433: { ooo: ['dyck_octahedra'] },
  '3*4': { ooo: ['dyck_octahedra'] },
  '*245': { oooo: ['gordan_tunnels', 'dodecadodeca'] },
  245: { oooo: ['gordan_tunnels', 'dodecadodeca'] },
  '*552': { oooo: ['great_dodecahedron', 'stellated_dodeca'] },
  552: { oooo: ['great_dodecahedron', 'stellated_dodeca'] },
  '*335': { ooooo: ['ditrigonal'] },
  335: { ooooo: ['ditrigonal'] },
  '*642': { [ENDLESS]: ['schwarz_p', 'schwarz_d', 'mucube'], oo: ['lawson'], oooooo: ['clebsch', 'boole_stott'], xxxx: ['cubohemioctahedron'] },
  642: { [ENDLESS]: ['gyroid', 'schwarz_p', 'schwarz_d', 'mucube'], oo: ['lawson'], oooooo: ['clebsch', 'boole_stott'] },
  '2*32': { [ENDLESS]: ['mucube', 'schwarz_p'], oo: ['lawson'] },
  '4*3': { [ENDLESS]: ['schwarz_p', 'schwarz_d'], oo: ['lawson'], xxxx: ['cubohemioctahedron'] },
  // pillows and polygons
  '*3333': { [ENDLESS]: ['schwarz_d'], oo: ['stewart_g2', 'lawson'], oooo: ['lawson_k33'] },
  3333: { oo: ['stewart_g2', 'lawson'], oooo: ['lawson_k33'] },
  '333*': { oooo: ['lawson_k33'] },
  '333x': { oooo: ['lawson_k33'] },
  2225: { oooo: ['lawson_41'] },
  '*2225': { oooo: ['lawson_41'] },
  '*3*': { ooooo: ['lawson_51'] },
  '*222222': { '***': ['trousers'], [ENDLESS]: ['schwarz_d'], oo: ['lawson'] },
  222222: { oo: ['lawson'], ooo: ['klein_tetra', 'eightfold_way'] },
  '*22222': { oo: ['lawson'], xxxx: ['cubohemioctahedron'] },
  22222: { oo: ['lawson'] },
  '*2223': { oo: ['lawson'], xxx: ['lawson_dyck'] },
  '*2224': { xxxx: ['lawson_four'] },
  2223: { oo: ['lawson'] },
  '*2233': { oo: ['lawson'], ooo: ['leonardo_tetra'] },
  2233: { oo: ['lawson'], ooo: ['klein_tetra', 'eightfold_way'] },
  o2: { oooo: ['great_dodecahedron'] },
  o22: { oooo: ['great_dodecahedron', 'lawson_k33'] },
  o33: { ooo: ['klein_tetra', 'eightfold_way'] },
  oo: { [ENDLESS]: ['jacobs_ladder'] },
  '*22*': { oo: ['lawson'], xxxx: ['cubohemioctahedron'] },
  '23*': { oo: ['lawson'] },
  '23x': { oo: ['lawson'], xxxx: ['cubohemioctahedron'] },
  '**xx': { ooo: ['cubicuboctahedron'], [ENDLESS]: ['schwarz_p'] },
  // with cusps and funnels
  '23i': { oi: ['trefoil_page'], iii: ['trinoid'], iiii: ['ideal_tetrahedron'], iiiiii: ['ideal_octahedron'], iiiiiiiiiiii: ['ideal_icosahedron'] },
  '*23i': { iii: ['trinoid'], iiii: ['ideal_tetrahedron'], iiiiii: ['ideal_octahedron'], iiiiiiiiiiii: ['ideal_icosahedron'] },
  '24i': { iiii: ['noid_4'], oii: ['solomon_page'] },
  '25i': { ooooooiiiii: ['calabi_yau'], iiiii: ['noid_5'], ooi: ['cinquefoil_page'] },
  '22*i': { oii: ['solomon_page'] },
  '333*i': { ooooiii: ['sextic_page'] },
  'o*i': { ooooiii: ['sextic_page'] },
  '26i': { iiiiii: ['noid_6'], ooii: ['hexafoil_page'] },
  '33i': { iii: ['trinoid'], oiii: ['triple_page', 'fermat_cubic'] },
  '2ii': { iii: ['trinoid'] },
  '3ii': { iiii: ['ideal_tetrahedron'] },
  '22ii': { iiii: ['ideal_tetrahedron', 'noid_4'] },
  '222i': { iiii: ['ideal_tetrahedron'], oi: ['chen_gackstatter'] },
  '*iii': { iii: ['trinoid'] },
  iiii: { [ENDLESS]: ['scherk_tower'] },
  oii: { [ENDLESS]: ['riemann_stairs'] },
  '22f': { 'ff:2': ['minding_neck'] },
  '23f': { fff: ['trinoid'] },
  '222f': { ffff: ['monkey_pants', 'tetranoid'] },
  '2f*': { ffff: ['noid_4'] },
  '*|*|*': { fff: ['bell_bottoms', 'trinoid'] },
  // the rosettes: a flower with so many petals
  ...Object.fromEntries([5, 7, 8].flatMap((n) => [[`${n}.`, { [`.:${n}`]: [`enneper_${n}`] }], [`*${n}.`, { [`.:${2 * n}`]: [`enneper_${n}`] }]])),
  '2.': { '.:2': ['root_2', 'saddle', 'enneper', 'helicoid'] },
  '*2.': { '.:4': ['saddle', 'enneper'] },
  '3.': { '.:3': ['root_3', 'monkey_saddle', 'enneper_3'] },
  '*3.': { '.:6': ['monkey_saddle', 'enneper_3'] },
  '4.': { '.:4': ['root_4', 'enneper_4', 'saddle'] },
  '*4.': { '.:8': ['enneper_4', 'saddle'] },
  '6.': { '.:6': ['enneper_6', 'monkey_saddle'] },
  '*6.': { '.:12': ['enneper_6', 'monkey_saddle'] },
  '*.': { '.:2': ['enneper'] },
};
/** What a drawing that an old link names is called now, or the one that took its place. */
export const RENAMED = { theta2: 'lawson', triple3: 'pretzel', tetra3: 'leonardo_tetra', prism4: 'leonardo_prism', octa7: 'leonardo_octa', torus_cusp: 'chen_gackstatter', torus_2cusp: 'catenoid_enneper', pillow_horn: 'ideal_tetrahedron' };
/** What each drawing is called. */
export const DRAWING_NAMES = {
  morin: 'Morin surface', horned_sphere: 'Alexander horned sphere', fox_artin: 'Fox–Artin sphere', great_icosahedron: 'Great icosahedron', great_stellated: 'Great stellated dodecahedron',
  boy: 'Boy’s surface', roman: 'Roman surface', crosscap: 'Crosscap', kusner_five: 'Five-fold Boy surface', heptahedron: 'Heptahedron', boy_cube: 'Boy-cube', boy9: 'Nine-corner Boy',
  bottle: 'Klein bottle', fig8: 'Figure-8 Klein bottle', lawson_klein: 'Lawson’s Klein bottle', ida: 'Ida surface', klein_stein: 'Klein stein', flat_klein: 'Flat Klein bottle',
  lawson_dyck: 'Lawson’s Dyck surface', cervone: 'Cervone’s polyhedron', lawson_four: 'Lawson’s four-cap surface', cubohemioctahedron: 'Cubohemioctahedron',
  torus: 'Torus', coffee_mug: 'Coffee mug', clifford: 'Clifford torus', hopf_torus: 'Hopf torus', flat_torus: 'Flat torus', umbilic_torus: 'Umbilic torus', wente_torus: 'Wente torus', bonnet_torus: 'Bonnet torus', bonnet_mate: 'Bonnet twin', knotted: 'Knotted torus',
  solenoid: 'Smale’s solenoid', stellarator: 'Wendelstein 7-X', kaleidocycle: 'Kaleidocycle', szilassi: 'Szilassi polyhedron', csaszar: 'Császár polyhedron', diplotorus: 'Diplotorus', torculo: 'Mazzocchio', octahemioctahedron: 'Octahemioctahedron',
  dodeca_ring: 'Dodecahedron ring', eight_torus: 'Figure-eight torus', bagel_half: 'Linked bagel half', blum_cyclide: 'Blum’s cyclide',
  lawson: 'Lawson’s surface', utah_teapot: 'Utah teapot', handcuffs: 'Linked handcuffs', knotted_wye: 'Knotted Y', stewart_g2: 'Stewart’s toroid', origami_genus2: 'Hyperbolic origami',
  eightfold_way: 'The Eightfold Way', pretzel: 'Pretzel', klein_tetra: 'Schulte–Wills polyhedron', klein_snub: 'Klein snub cube', dyck_octahedra: 'Dyck’s map', cubicuboctahedron: 'Small cubicuboctahedron', rulpidon: 'Rulpidon', leonardo_tetra: 'Leonardo’s tetrahedron', mizhaev: 'Eight touching faces',
  great_dodecahedron: 'Great dodecahedron', stellated_dodeca: 'Small stellated dodecahedron', dodecadodeca: 'Dodecadodecahedron', gordan_tunnels: 'Gordan’s map', shirt_button: 'Four-hole button', leonardo_prism: 'Leonardo’s prism',
  tanglecube: 'Tanglecube', menger: 'Menger’s sponge', leonardo_cube: 'Leonardo’s cube', grunbaum_g5: 'Grünbaum’s polyhedron', ditrigonal: 'Ditrigonal icosidodecahedron',
  clebsch: 'Lifted Clebsch surface', boole_stott: 'Boole Stott’s polyhedron',
  petersen: 'Petersen’s thirty-gon', seven_wheel: 'Macbeath’s surface', wiffle_ball: 'Wiffle ball', leonardo_octa: 'Leonardo’s octahedron', stewart_g7: 'Stewart’s seven holes', hurwitz_g7: 'Hurwitz polyhedron',
  hyperbolic_disc: 'Hyperbolic disc', enneper: 'Enneper’s surface', hopf_band: 'Hopf band', schwarz_lantern: 'Schwarz lantern', catenoid: 'Catenoid', trousers: 'Pair of pants', ring_chain: 'Chain of rings', t_shirt: 'T-shirt',
  sudanese: 'Sudanese Möbius band', paper_triangle: 'Triangular Möbius band', elastic_band: 'Elastic Möbius band', recycling_symbol: 'Recycling symbol', hexaflexagon: 'Trihexaflexagon', trefoil_moebius: 'Trefoil Möbius band', boy_cap: 'Boy cap', eight: 'Figure-eight hole',
  trefoil_page: 'Trefoil page', long_trefoil: 'Long trefoil', figure_eight_film: 'Figure-eight knot', strange: 'The strange surface', solomon_page: 'Solomon’s knot', borromean_film: 'Borromean rings', triple_page: 'Three linked rings', cinquefoil_page: 'Cinquefoil page', hexafoil_page: 'Hexagram link', sextic_page: 'Twice-linked rings',
  schwarz_film: 'Schwarz’s film', hexagon_film: 'Hexagon film', tetra_pak: 'Tetra Pak', tea_bag: 'Tea bag', pillow_tetra: 'Pillow tetrahedron', cone_442: 'Paper cone', cone_333: 'Paper lily', cone_2222: 'Paper filter', open_carton: 'Open carton',
  tannery_pear: 'Tannery’s pear', tannery_lemon: 'Tannery surface', spindle_2: 'Spindle', spindle_3: 'Slender spindle', helicoid: 'Helicoid', meeks_band: 'Meeks’ Möbius band', cylindroid: 'Plücker’s conoid', minding_neck: 'Minding’s hourglass',
  trinoid: 'Trinoid', bell_bottoms: 'Bell-bottoms', ideal_tetrahedron: 'Ideal tetrahedron', tetranoid: 'Tetranoid', noid_4: 'Jorge–Meeks 4-noid', noid_5: 'Jorge–Meeks 5-noid', noid_6: 'Jorge–Meeks 6-noid', monkey_pants: 'Monkey pants',
  chen_gackstatter: 'Chen–Gackstatter surface', genus_one_helicoid: 'Genus-one helicoid', catenoid_enneper: 'Catenoid–Enneper surface', costa: 'Costa’s surface', fermat_cubic: 'Fermat’s cubic', chen_gack_2: 'Chen–Gackstatter II', hoffman_meeks: 'Hoffman–Meeks surface', hoffman_meeks_3: 'Hoffman–Meeks II', pseudosphere: 'Pseudosphere',
  icosahedron: 'Icosahedron', dodecahedron: 'Dodecahedron', soccer_ball: 'Soccer ball', snub_dodecahedron: 'Snub dodecahedron', cube: 'Cube', octahedron: 'Octahedron', kelvin_cell: 'Kelvin’s cell', snub_cube: 'Snub cube', brazuca: 'Brazuca', tetrahedron: 'Tetrahedron', trunc_tetra: 'Truncated tetrahedron', tetartoid: 'Tetartoid', trionda: 'Trionda',
  pyritohedron: 'Pyritohedron', volleyball: 'Volleyball', jessen: 'Jessen’s icosahedron', tennis_ball: 'Tennis ball', sphericon: 'Sphericon', oloid: 'Oloid', weaire_phelan: 'Weaire–Phelan cell', durer_solid: 'Dürer’s solid', monge_ellipsoid: 'Monge’s ellipsoid', disphenoid: 'Isosceles tetrahedron', associahedron: 'Associahedron', schoenhardt: 'Schönhardt’s polyhedron',
  c70: 'C₇₀ fullerene', twisted_prism_5: 'Twisted pentagonal prism', twisted_prism_6: 'Twisted hexagonal prism', snow_crystal: 'Snow crystal', gomboc: 'Gömböc', heart: 'Heart surface', meissner: 'Meissner tetrahedron', steffen: 'Steffen’s polyhedron', perfect_box_2: 'Second perfect parallelepiped', perfect_box: 'Perfect parallelepiped', scutoid: 'Scutoid', noperthedron: 'Noperthedron',
  schwarz_p: 'Schwarz’s P surface', schwarz_d: 'Schwarz’s D surface', gyroid: 'Gyroid', mucube: 'Petrie’s mucube', ideal_octahedron: 'Ideal octahedron', ideal_icosahedron: 'Ideal icosahedron', scherk_tower: 'Scherk’s tower', riemann_stairs: 'Riemann’s staircase',
  clebsch_cubic: 'Clebsch’s cubic', cayley_pillow: 'Cayley’s cubic', hyperboloid: 'Hyperboloid', calabi_yau: 'Calabi–Yau slice', root_2: 'Square-root surface', root_3: 'Cube-root surface', root_4: 'Fourth-root surface', saddle: 'Saddle', monkey_saddle: 'Monkey saddle', gabriels_horn: 'Gabriel’s horn',
  lawson_k33: 'Lawson’s genus-four surface', lawson_41: 'Five-pillar Lawson surface', lawson_51: 'Six-pillar Lawson surface', saint_gilles: 'Vis de Saint-Gilles', jacobs_ladder: 'Jacob’s ladder', mobius_shorts: 'Möbius shorts', tetrapod: 'Tetrapod', biprism: 'Conway’s biprism',
  enneper_3: 'Three-petalled Enneper', enneper_4: 'Four-petalled Enneper', enneper_5: 'Five-petalled Enneper', enneper_6: 'Six-petalled Enneper', enneper_7: 'Seven-petalled Enneper', enneper_8: 'Eight-petalled Enneper',
};

/**
 * The surface that a signature's features lie on: { handles, cross, rims, bare, key }. sig: what model.js sigOf or
 * signature.js parseSignature gives. A handle beside a cross-cap is two cross-caps more (the classification's own
 * rule), so every surface has one key. bare: nothing lies on it, no cone point, no corner, no open end.
 */
export function surfaceOf(sig) {
  if (!sig) return null;
  const mirrors = sig.mirrors || [], rims = mirrors.length;
  let handles = sig.handles || 0, cross = sig.cross || 0;
  if (cross > 0) { cross += 2 * handles; handles = 0; }
  const bare = !(sig.orders && sig.orders.length) && mirrors.every((c) => !c || !c.length) && !sig.funnels && !sig.halfFunnels && !sig.frieze && !sig.rosette;
  return { handles, cross, rims, bare, key: `o${handles}*${rims}x${cross}` };
}

const ordersKey = (orders) => orders.map((x) => (x === Infinity ? 'i' : x)).join(',');
/** By what lies on it a surface is told from the others with the same handles, rims and cross-caps: its cone points and cusps, the corners of its mirrors, its funnels; and a strip and a rosette from the sphere with the same points. */
export function orbifoldKey(sig) {
  if (!sig) return '';
  const mirrors = sig.mirrors || [];
  const orders = (sig.orders || []).slice().sort((a, b) => a - b);
  const canonMirror = (m) => {
    if (!m || !m.length) return '';
    const forms = [];
    for (const seq of [m, m.slice().reverse()]) {
      for (let i = 0; i < seq.length; i++) forms.push(ordersKey(seq.slice(i).concat(seq.slice(0, i))));
    }
    forms.sort();
    return forms[0];
  };
  // (every mirror leaves its star, one with no corner too: until Mon 28 Dec 2026 22∗ had the key of 22)
  const { handles, cross } = surfaceOf(sig), stars = mirrors.map((m) => '*' + canonMirror(m)).sort().join('');
  return `o${handles}${stars}x${cross}:${ordersKey(orders)}` + (sig.funnels ? `~f${sig.funnels}` : '') + (sig.halfFunnels ? `~h${sig.halfFunnels}` : '') + (sig.rosette ? '~r' : '') + (sig.frieze ? '~z' : '');
}

/** By which a surface has its drawings: its handles, rims and cross-caps, and where anything lies on it that too. */
export const surfaceKey = (sig) => { const s = surfaceOf(sig); return !s ? '' : s.bare ? s.key : orbifoldKey(sig); };
/** Every line of the two lists: [{ typed, id, base }]. base: null for a model of the surface itself; for a cover the surface that it is, or 'endless'. */
export const lines = () => [
  ...Object.entries(MODELS).flatMap(([typed, ids]) => ids.map((id) => ({ typed, id, base: null }))),
  ...Object.entries(COVERS).flatMap(([typed, of]) => Object.entries(of).flatMap(([base, ids]) => ids.map((id) => ({ typed, id, base })))),
];
/** What a cover is itself, as one types it: `base` without its number. */
export const baseOf = (base) => base.split(':')[0];
/** How many copies of the surface `sig` make up a cover that is the surface `base`: their Euler numbers say it. null where the cover has no end. */
export function copiesIn(base, sig) {
  if (!base || base === ENDLESS) return null;
  if (base.includes(':')) return Number(base.split(':')[1]);
  const [a, b] = chiOf(parseSignature(base)), [c, d] = chiOf(sig), n = (a * d) / (b * c);
  return Number.isInteger(n) && n > 0 ? n : null;
}
/** What a surface is, in the page's words as far as they are a name: "a closed surface of genus 3". */
const kindOf = (sig) => nameOf(sig).split(/[.:]/)[0].replace(/ with no .*| that runs .*|\bbare /g, '').replace(/^(An?|The) /, (a) => a.toLowerCase());
/**
 * What a star on a drawing tells: that it is not the surface `sig` itself but is made of copies of it. '' for a model of the surface itself, which has no star. His ask of Wed 30 Dec 2026, of Jacob's
 * ladder on oo: "if it's copies of the surface or other modification, can you add a big star ... Hovering over the star/asterisk tells the exception."
 */
export function exceptionOf(base, sig) {
  if (!base || !sig) return '';
  const sign = sigTextOf(sig).replaceAll('*', '∗'), n = copiesIn(base, sig);
  return base === ENDLESS ? `Not ${sign} itself, but a surface without end, made of endless copies of ${sign}. A piece of it is drawn.` : `Not ${sign} itself, but ${kindOf(parseSignature(base === '1' ? '' : baseOf(base)))}, made of ${n} copies of ${sign}.`;
}
let found = null;
/** The lists above by that key: { key -> [{ id, base }] }, the models first. */
function byKey() {
  if (found) return found;
  found = new Map();
  for (const { typed, id, base } of lines()) { const k = surfaceKey(parseSignature(typed)); if (!found.has(k)) found.set(k, []); found.get(k).push({ id, base }); }
  return found;
}

/**
 * The other drawings of the surface or orbifold of this signature: [{ id, name, cords, base }], none where the page knows none. base: of a cover, what it is itself (lines).
 * cords: where the drawing has rims, whether they are ends that run on for ever, cut off along a cord, and not mirrors. The surface says it, not the drawing: the film in the Borromean rings is o∗∗∗, and
 * without its wire o∞∞∞.
 */
export function drawingsOf(sig) {
  const key = surfaceKey(sig);
  return !key ? [] : (byKey().get(key) || []).map(({ id, base }) => ({
    id, name: DRAWING_NAMES[id] || id, cords: base ? base === ENDLESS || !baseOf(base).includes('*') : !(sig.mirrors || []).length, ...(base ? { base } : {}),
  }));
}

/** A name as a tile writes it: a long word may be broken where its parts meet (Octahemi-octahedron, Trihexa-flexagon), and nowhere else. */
export const brokenName = (name) => name.replace(/([a-z]{4})(octahedron|(?=dodecahedron)|hedron|sphere|flexagon|epiped)/gi, '$1\u00ad$2');

/** Every drawing that is listed, once: [{ id }]. (The tests, and the builder of the cards.) */
export const listed = () => [...new Set(lines().map((l) => l.id))].map((id) => ({ id }));

/**
 * What the page's own figure of this surface is, in the words that the page has for the surface everywhere (describe.js). What has an edge and no more than two features stands there as a sheet, a band or a tube, a strip and a rosette too, and is
 * called what it is: a disc, a cone, a strip, a cylinder. All else is a ball, with what it has on it: "Sphere with a handle and two mirrors". (As it was typed, and so as it stands: o× is a handle and a crosscap there, and not the three crosscaps
 * that it comes to.) Three holes and nothing else are a pair of pants. Until Wed 30 Dec 2026 a plane, a cone, a tube and a pair of pants were a "Sphere" here, and a triangle and a wedge a "Sphere with a mirror".
 */
export function figureName(sig) {
  if (!sig) return 'The figure';
  const { handles = 0, cross = 0, funnels = 0, orders = [], mirrors = [] } = sig, rims = mirrors.length + funnels, features = orders.length + 2 * handles + cross + rims;
  if (sig.frieze || sig.rosette || (rims && features < 3)) return cap(kindOf(sig).replace(/^(an?|the whole) /, '').replace(/ (with|whose) .*/, ''));
  const on = list([[handles, 'handle'], [cross, 'crosscap'], [mirrors.length, 'mirror'], [funnels, 'funnel']].filter(([n]) => n).map(([n, one]) => some(n, one)));
  if (rims === 3 && features === 3) return mirrors.length ? `Pants with ${on}` : 'Pair of pants';
  return on ? `Sphere with ${on}` : 'Sphere';
}
