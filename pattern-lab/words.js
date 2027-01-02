// What the page says: of each pattern, and of each source.

export const SHOWN = ['632', '*632', '3*3', 'o', 'xx', '532', '237', 'oo'];
export const QUICK = ['632', '*632', '3*3', '442', '4*2', '2222', 'o', 'xx', '*x', '532', '*532', '237', '433', '2*32', '23i', '2.3.30', 'oo', 'fff'];
export const SOME = ['632', '*632', '442', '4*2', '333', '3*3', '2222', '22x', 'o', 'xx', '532', '*532', '3*2', '2x', '237', '*237', '433', '4*3', '23i', 'iii', '3333', 'oo', 'xxx', 'fff'];

export const CARDS = {
  pinwheel: {
    tag: 'my pick',
    rule: 'A round badge at each special point. It swirls where the plane only turns, and is a straight star where mirrors meet.',
    good: 'You can count the symbol’s digits: 632 is a badge of six blades, one of three and one of two. Gray ones stand after the ∗.',
    bad: 'It does not say o or ×. Where special points are missing or far apart I add badges of one blade, and where those stand is my choice.',
    from: 'Rosettes of type Cₙ have a left and a right form, those of type Dₙ do not (Jablan). Japan’s three-comma crest is one of them.',
  },
  stirred: {
    tag: 'smallest change',
    rule: 'Today’s triangles, stirred like cream in coffee round each turning point. Light and deep no longer change at a mirror.',
    good: 'It keeps the look you know. A line that swirls into a center is no mirror, and a mirror line is never stirred. With Stir at 0 it is the Quotient, with its tones put right at mirrors.',
    bad: 'Busier than the badges, and in one color ∗632 is left with only its lines. With one Stir for all, 333 passes for 632. With a × the tone also jumps along the edge of a copy, where the surface has no line.',
    from: 'I found no source for this one. It works because a swirl about a point survives every turn about it, and no reflection.',
  },
  ratchet: {
    rule: 'The tone climbs all the way to the next tooth, then drops. Between mirrors it climbs and comes back down.',
    good: 'It fills the picture, and one tooth is enough to tell the hand.',
    bad: 'It looks embossed. Ramps like these round a circle can seem to creep at the edge of your sight.',
    from: 'Phase portraits of complex functions show a zero’s sense and order by such a ramp (viscomplexr). Kitaoka studied the creeping.',
  },
  bent: {
    rule: 'One tile to a copy, with an eye. Every side bends, and its partner bends to match. A side on a mirror has to stay straight.',
    good: 'One creature for each motion of the group, so just one on the surface itself. The closest to Escher.',
    bad: 'On oo one tile fills the view. Where you put the tile’s point is a choice, not a fact about the surface.',
    from: 'Heesch and Kienzle found 28 ways for one such tile to fill the flat plane without mirrors. Tegula bends one edge of a tile into a “nose” for the same reason.',
  },
  figure: {
    rule: 'One handed figure in every copy: a comma, a letter, a foot. Blue for one hand, orange for the other.',
    good: 'Nothing to learn. The same rule on all 146 surfaces.',
    bad: 'It shows the copies, and leaves you to find the centers between them.',
    from: 'Crystallographers mark the other hand with a comma in a circle. Conway named the friezes after footprints: hop, step, jump.',
  },
  snub: {
    rule: 'Pick a point off every axis and join its images. A turned polygon forms about each center.',
    good: 'Straight edges and few pieces. It is Conway’s snub, and you can drag the point.',
    bad: 'It needs centers: on o it is a plain grid with no hand. Evenly spaced, 2222, 442 and 333 gain mirrors that they do not have.',
    from: 'Conway’s operator s. With vertices 3.3.3.3.n it is chiral from the cube (n = 4) through the plane (6) and beyond (7 up).',
  },
  grain: {
    rule: 'Stripes at one slant in every copy. They make a herringbone at a mirror and a windmill round a center.',
    good: 'It fills any surface, with nothing in it but direction.',
    bad: 'On o and 2222 all stripes run parallel, so only the tiles’ edges show the hand. Fine stripes blur when small.',
    from: 'Cloth does this: a twill leans one way, a herringbone both. That comparison is mine, not from a source.',
  },
  quotient: {
    tag: 'today',
    rule: 'The triangles of a mirror group that contains the surface’s own, light and deep in turn.',
    good: 'Calm, and you know it well. It shows how a surface is built from triangles.',
    bad: 'Its tones change at every mirror, so a mirror in the symbol is not one in the picture: 632 and ∗632 look the same.',
    from: 'The standard drawing of a triangle group: two colors, neighbors opposite.',
  },
};

export const TRIES = [
  { say: '<b>Find the mirror.</b> 3∗3 has centers on a mirror and centers off it. Which are which?', go: { k: '3*3', a: 'pinwheel', b: 'quotient' } },
  { say: '<b>Lose the hand.</b> The snub on 442, spaced evenly, has mirrors that 442 does not.', go: { k: '442', a: 'snub', b: 'mirror', seed: 'even' } },
  { say: '<b>Unstir it.</b> Pull Stir to 0 and the swirls of 237 straighten into triangles.', go: { k: '237', a: 'stirred', b: 'mirror' } },
  { say: '<b>No mirror, both hands.</b> In ×× left becomes right with no mirror in sight: Conway’s miracle.', go: { k: 'xx', a: 'figure', b: 'pinwheel', shape: 3 } },
];

// seen: 'source' where the text itself was read, 'extract' where only a search engine's extract of it was.
export const SOURCES = [
  {
    name: 'Conway',
    works: [
      { who: 'Footprints', what: 'He named the seven friezes after tracks of feet: hop, step, jump, sidle, and the three that spin. A foot has a hand, so a hop shows one foot and a step alternates.', use: 'The foot, among the figures in the lab.', url: 'https://www.mi.sanu.ac.rs/vismath/avital/a4.htm', seen: 'extract' },
      { who: 'Gyrations', what: 'With Huson (2002) he calls a turn about a point off every mirror a gyration. That one distinction parts 632 from ∗632.', use: 'The rule of Pinwheels and of the Stirred quotient: swirl at a gyration, stay straight at a mirror.', url: 'https://jxshix.people.wm.edu/Math410-2015/2002---The_Orbifold_Notation_for_Two-Dimensional_Groups.pdf', seen: 'extract' },
      { who: 'Scopic and tropic', what: 'In the course notes with Doyle, Gilman and Thurston ∗632 is hexascopic, done with mirrors, and 632 is hexatropic, done with turning points.', use: 'The two looks a pattern has to keep apart.', url: 'https://users.wfu.edu/howards/geometry.pdf', seen: 'extract' },
      { who: 'Snub and gyro', what: 'His operators on polyhedra. Snub cuts each new four-sided face along a diagonal, “with a consistent handedness to these cuts”. Hart added the propellor, which rings each face with blades.', use: 'The snub tiling. Its dual is the tile behind the bent tiles.', url: 'https://github.com/antiprism/antiprism/blob/7805b34d3f8860857fb9ac10a1917d1bf4c7888d/src/conway.cc', seen: 'source' },
      { who: 'Blue and red', what: 'As I remember The Symmetries of Things (2008), it prints gyrations and wonders in blue, mirrors and miracles in red. I found no text that confirms it, so check your copy.', use: '“Turns and mirrors”, among the colors in the lab.', seen: 'memory' },
    ],
  },
  {
    name: 'A mark for each hand',
    works: [
      { who: 'International Tables for Crystallography', what: 'A circle is one copy, and a circle with a comma in it is its mirror image.', use: 'The figure “circle” in the lab.', url: 'https://www.iucr.org/__data/assets/pdf_file/0012/14304/13.pdf', seen: 'extract' },
      { who: 'Meier, Space Group Patterns', what: 'Patterns of hands and feet, chosen because you can tell left from right at a glance.', use: 'A figure that you own beats one you have to learn.', url: 'https://www.iucr.org/__data/assets/pdf_file/0016/14371/14_annotated.pdf', seen: 'extract' },
      { who: 'Jablan, Theory of Symmetry and Ornament (1995)', what: 'A figure that only turns can exist in a left and a right form. Any reflection rules that out. Turning also gives ornaments their look of movement.', use: 'Pinwheels.', url: 'http://emis.muni.cz/monographs/jablan/chap13.htm', seen: 'extract' },
    ],
  },
  {
    name: 'Tiles that cannot be turned over',
    works: [
      { who: 'Escher, Circle Limit III (1959)', what: 'Its group is 433, colors aside. Each fish is one copy. The white arcs look like mirrors and are not.', use: 'The bent tiles on 433.', url: 'https://en.wikipedia.org/wiki/Circle_Limit_III', seen: 'extract' },
      { who: 'Kaplan, Tactile', what: 'An edge that must survive a half-turn is shaped like an S. One that must survive both a half-turn and a flip can only be straight.', use: 'How each side of a bent tile may bend.', url: 'https://github.com/isohedral/tactile', seen: 'source' },
      { who: 'Huson and Zeller, Tegula', what: 'It can “add a small ‘nose’ to tile to show symmetry”, on all three geometries.', use: 'The same idea, here on every side.', url: 'https://github.com/husonlab/tegula', seen: 'source' },
      { who: 'Smith, Myers, Kaplan and Goodman-Strauss, the Spectre (2023)', what: 'Straight edges left their tile free to be flipped. Curving the edges forbade it.', use: 'Curved against straight carries the hand, in Stirred too.', url: 'https://arxiv.org/abs/2305.17743', seen: 'extract' },
      { who: 'Snub square tiling', what: 'The even one has the symmetry 4∗2, with mirrors. Only a coloring of it has 442.', use: 'The caution on Snub, and the second thing to try in the lab.', url: 'https://en.wikipedia.org/wiki/Snub_square_tiling', seen: 'extract' },
    ],
  },
  {
    name: 'A tone that has a direction',
    works: [
      { who: 'viscomplexr, after Wegert’s phase portraits', what: 'Brightness climbs with the angle and drops at the edge of each zone. Round a zero of order n the colors run through n times.', use: 'Ratchet.', url: 'https://cran.r-project.org/web/packages/viscomplexr/vignettes/viscomplexr-vignette.html', seen: 'source' },
      { who: 'Wegenkittl, Gröller and Purgathofer (1997)', what: 'Streaks that fade from head to tail show which way a flow runs, in a still.', use: 'The ramp across a bent tile.', url: 'https://cg.tuwien.ac.at/research/vis/dynsys/olic', seen: 'extract' },
      { who: 'Kitaoka and Ashida (2003)', what: 'Stepped ramps of light round a circle seem to creep when you look beside them. Smooth ramps do it less.', use: 'Ratchet’s ramps are smooth.', url: 'https://www.jstage.jst.go.jp/article/vision/15/4/15_261/_article', seen: 'extract' },
    ],
  },
  {
    name: 'What the eye can tell',
    works: [
      { who: 'Becker, Retell and Wolfe (2022)', what: 'Mirror blindness: people often look straight at a mirror-reversed shape and do not see that it is one.', use: 'Why both hands also get a color.', url: 'https://link.springer.com/article/10.3758/s13414-022-02641-w', seen: 'extract' },
      { who: 'Jennings and Kingdom (2017)', what: 'Reflection usually stands out more than rotation. Past order 5, round symmetry can stand out more than a mirror.', use: 'A reason to let a badge of high order be large.', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5570118/', seen: 'extract' },
    ],
  },
];
