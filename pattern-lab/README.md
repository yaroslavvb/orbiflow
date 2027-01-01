# Pattern Lab

[Open it](https://yaroslavvb.github.io/orbiflow/pattern-lab/) · [on Spacesheep](https://spacesheep.dev/@yaroslavvb/pattern-lab)

Seven simple patterns beside the Quotient, compared by whether they show which hand a surface has. They are live on every surface of Orbiflow Mini, measured, and set beside what Conway and others drew. It was made for his ask of Fri 1 Jan 2027 ([`REQUESTS.md`](../REQUESTS.md)). He picked Pinwheels the same day: the full app has them since, in [`src/wheels.js`](../src/wheels.js). Mini has not changed for it.

## Two things carry every pattern

| | What it is | Who stands on it |
| --- | --- | --- |
| A **site** ([`sites.js`](sites.js)) | A cone point, a corner or a cusp, and points of nobody's where a surface has too few. Each has a frame, a disc that touches the next one, and a mark of where its angle begins | Pinwheels, Ratchet, Stirred quotient, Snub |
| A **tile** ([`tile.js`](tile.js)) | All that is nearer to one point than to any of its images. The point can be dragged, and a side can be bent if its partner bends with it | Bent tiles, One figure, Slanted grain, Snub |

A frame belongs to its copy and is turned over where the copy is a mirror image. So a rule that is written in it has the symmetry of the surface by itself, and its hand. To add a pattern, write a `paint` in [`patterns.js`](patterns.js) and a card in [`words.js`](words.js).

## Files

`patterns.js` has the rules, `stand.js` Mini's camera, hand and renderer with a second picture beside them, `main.js` the page, `words.js` all that it says of patterns and sources. From `mini/` it takes the surfaces, the charts and the renderer, and adds its prints to Mini's list while the page is open. A change of `mini/surface/`, `mini/render.js` or `mini/prints/quotient.js` can reach it.

## Commands

```sh
node --test pattern-lab/test/*.test.js      # sites, tiles and the page's claims, in plain Node
node pattern-lab/build.mjs                  # docs/pattern-lab/index.html
sh pattern-lab/bake.sh                      # the stills and scores.json again, after a change of a pattern
node pattern-lab/bench.mjs sheet --out dir --sigs '632,*632' --patterns snub --knobs '{"seed":"even"}'
```

## The measurement

`bench.mjs score` lays a picture on its mirror image, seen from up to ten places of the surface, at 180 angles each. What is left at the best fit, as a part of what is left on average, is the number. Without `∗` and `×` in the symbol it should be large, and with one of them nothing. Two faults of the measure came first and are worth knowing: a window of about one cell takes the middle of a large even piece for a mirror, and thin stripes leave a little where nothing should be left.
