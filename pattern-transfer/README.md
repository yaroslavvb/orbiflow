# Drawn flat, worn anywhere

[Open it](https://yaroslavvb.github.io/orbiflow/pattern-transfer/) · [on Spacesheep](https://spacesheep.dev/@yaroslavvb/pattern-transfer)

Ten patterns drawn once for wallpaper, and carried live to 120 of Orbiflow Mini's 146 surfaces. It was made for his ask of Sat 2 Jan 2027 ([`REQUESTS.md`](../REQUESTS.md)), from the lessons of Montag, Reinhardt and Richter-Gebert, *The Smooth Power of the "Neandertal Method"* ([arXiv 2507.07569](https://arxiv.org/abs/2507.07569)). Nothing in `src/` or `mini/` has changed for it.

## The idea

A pattern with the turns of `632` or `442` is known from one triangle: V (the turn of six or four), M (the half-turn), C (the other turn). A net on a surface cuts it into triangles of the same kind, **flags**: a vertex, the middle of an edge, the middle of a face. Who crosses a side of a flag comes to its mirror image, in the plane as on the surface. So each flag can wear the triangle, whatever the surface is, and five, seven or endless arms meet where the surface asks for them.

Laid on straight, the pattern is bent out of shape. The paper's averaging mends that: each place goes to the mean of where its neighbors go, and a neighbor beyond a side counts as its mirror image.

## Files

| File | What it does |
| --- | --- |
| [`net.js`](net.js) | The net over chosen points, as the side of a convex hull (Delaunay; with cusps Epstein and Penner), its flags, who is next to whom, and which flags wear the other side |
| [`carry.js`](carry.js) | The averaging on those flags, how much the map stretches (`strain`, 1 where angles are kept), the stop before it folds, and the search for the best net |
| [`bake.js`](bake.js) | The map as a picture of one cell for the card |
| [`prints.js`](prints.js), [`tools.js`](tools.js) | A pattern as a print of Mini's, and the shader functions that a pattern may use |
| [`designs/`](designs/) | The patterns, each a function of a place in the plane |
| [`yours.js`](yours.js) | The pen |
| `choices.json`, [`choose.mjs`](choose.mjs) | Which points make the best net of each surface, found beforehand |
| `main.js`, `words.js`, `page.html`, `style.css` | The page |

To add a pattern, write `vec3 design(vec2 p, float px)` in `designs/` with the symmetry of `632`, `∗632`, `442` or `∗442`. A shape that crosses a border of the cell has to be drawn by its images too.

It takes the surfaces, charts and the renderer from `mini/`, and `stand.js` and `sites.js` from `pattern-lab/`. A change of those can reach it.

## Commands

```sh
node --test pattern-transfer/test/*.test.js     # nets, angles, walls and the page's claims, in plain Node
node pattern-transfer/build.mjs                 # docs/pattern-transfer/index.html
sh pattern-transfer/stills.sh                   # the stills again, under a minute
node pattern-transfer/bench.mjs --out dir --prints beast-birds --sigs 632,237 --knobs '{"net":1}'
node pattern-transfer/choose.mjs --sigs oo --seconds 60
```

## What it cost to learn

- At a vertex with another count of arms than the plane's and no turn of its own, the averaging folds the map over itself. Symmetry forbids that on the paper's surfaces. Here the free points of a net are moved until it hardly happens, and the rest is stopped early.
- A pattern with a hand cannot go on over a glide. Pieces of both hands in one cell were torn there. Now neighbors take turns, and where that cannot be had a few sides act as mirrors.
- A strain near 1 is a mean. Near a held corner single cells can be off by more.
