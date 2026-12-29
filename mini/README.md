# Orbiflow Mini

[Open it](https://yaroslavvb.github.io/orbiflow/orbiflow-mini/) · [on Spacesheep](https://spacesheep.dev/@yaroslavvb/orbiflow-mini) · [its size](SIZE.md)

A playground for simple code. Type a Conway symbol and see its tiling under one of four prints, in one of 15 charts. Move it by hand or let it play, and give it symmetries of time and color. [How a picture moves](#how-a-picture-moves) tells the gestures and the four keys. The [full Orbiflow](https://yaroslavvb.github.io/orbiflow/) is the one to use every day. It is also [an app for the iPad](../mini-ipad/README.md), at 120 pictures a second. Now and then one of its features comes over here, chosen for what it adds to so few lines. The whole viewer stays under 10,000 of them.

Everything it needs is in this folder. It runs on browser APIs and WebGL 2, and esbuild makes one HTML file of it. The [Motion Blur Lab](../blur-lab/README.md) takes its fluid and its surfaces from here, and its own tests in the repository, `node --test blur-lab/test/*.test.js`, say whether they still fit.

```sh
npm ci
npm test          # every rule below, without a browser
npm run build     # dist/index.html, to open from the disk
npm run format    # Prettier, as the code is written
```

`node build.mjs --out=<file> --build=<commit>` builds a page that names its revision in what it reports. Use Node 22 or newer. The page needs a browser from 2023 or later, such as Chrome 111, Safari 16.4 or Firefox 121.

## From a symbol to a pixel

```mermaid
flowchart LR
  link[Link or controls] --> state[Next state]
  state --> cell[Cell, walls, group]
  cell --> tc[Time + Color]
  cell --> places[Places]
  cell --> paths[Paths]
  places --> camera[Camera]
  paths --> play[Play]
  play --> camera
  hand[Hand] --> camera
  camera --> shutter[Exposure]
  shutter --> picture[Record of one picture]
  cell --> print[Print]
  tc --> print
  picture --> draw[Chart → fold → paint → marks]
  print --> draw
  draw --> smear[Spread over the exposure]
  smear --> meter[Skips and report]
```

Read [main.js](main.js) first, then [viewer.js](viewer.js). Every link and every choice is a patch. `update` in [state.js](viewer/state.js) makes the next state of it, and the viewer takes that up only after the surface, the assignment and the shader have all worked. So a mistake never disturbs the picture on the screen. Centre goes straight to the camera. At every beat of the screen `step` in [viewer.js](viewer.js) lets first the hand and then [Play](play.js) move that on, and makes the record of one picture, [render.js](render.js) draws it, and [meter.js](meter.js) finds out what became of it.

These objects go from module to module.

| Object | What it holds | Made in |
| --- | --- | --- |
| `scene` | One surface. Its geometry `G`, the center, walls and corners of a cell, its features, generators, places, paths, marks and tiles, and the shader code that folds a point into the cell | [surface.js](surface.js) |
| wall | One side of the cell. Its `normal` and `distance`, the motion `outward` to the neighbor, its inverse `inward`, `what` kind of motion that is, or that it is the rim of a strip, and the `word` that spells it in generators | [cell.js](surface/cell.js) |
| feature | A cone, corner, mirror, crosscap, port or funnel, or the end of a strip or a rosette. The matrix `frame` stands at its point, and `home` is the same folded into the cell | The table of its geometry |
| generator | A motion with its `matrix`, the `name` that every control shows, `what` it is and the `wall` that it crosses | [presentation.js](surface/presentation.js) |
| path | A way that Play can go. The `frame` where it begins and its `motion` there, after so many seconds | [paths.js](surface/paths.js) |
| `tc` | An assignment of Time + Color, by generator for the link and by wall for the shaders | [time-color.js](time-color.js) |
| copy | Four numbers of a tile: the shift of its inks, the delay and the direction of its clock, and its hand | [copies.js](copies.js) |
| `state` | Every choice as the thing itself: a print, a chart, a path or a place. Only the viewer writes it | [state.js](viewer/state.js) |
| place | A cone, a corner, a cusp, a handle or another feature that Centre can go to, with its `label` and `color`, the `frame` of a view of it and its `copies` round about | [places.js](surface/places.js) |
| beat | A refresh of the screen: whether to `draw`, `at` what time, and how many refreshes and pictures there are in a second | [timing.js](timing.js) |
| pose | Where the viewer stands. The `matrix` into the tile, the `copy` there, `zoom` and `pan`, and the turn of a `ball` that the tile lies on. For Play the `course`, the same view from its path, and whether a hand has moved it since, `loose` | [camera.js](camera.js) |
| picture | The record of one picture. The head of its module lists who writes which field, and `mini.frame()` in the console gives the last one | [picture.js](viewer/picture.js) |

Points are columns, matrices are row-major, and a line is the covector that vanishes on it. This holds on the unit sphere, on the plane z = 1 and on the hyperboloid, so most code never asks which geometry it is in.

## Where to look

A folder holds the private parts of the module that it is named after: only `surface.js` and its own folder import from `surface/`. Each module begins with what it is for, and each test in `test/` with the modules or the behavior that it is about.

| To change | Start here |
| --- | --- |
| Symbols and their cells | [signature.js](surface/signature.js), then the table of a geometry: [sphere.js](surface/sphere.js), [flat.js](surface/flat.js) or, for the cuts of a hyperbolic surface, [plan.js](surface/hyperbolic/plan.js) |
| Metrics and isometries | [math.js](math.js), and [motions.js](motions.js) to recognize one |
| The fold into the cell | [fold.js](fold.js) for the camera and the shaders, [shader.js](surface/shader.js) for the rest of what a shader knows of a surface |
| From the screen to the model and back | [lens.js](lens.js), then [charts.js](charts.js), which says all that a chart can say, and the charts of each geometry in [charts/](charts/) |
| Generators, relations and names | [presentation.js](surface/presentation.js), [names.js](names.js) |
| Time + Color | [time-color.js](time-color.js), and [its sheet](ui/time-color.js) |
| Where to look | [places.js](surface/places.js) for the places of a surface, [camera.js](camera.js) for the view |
| Play | [paths.js](surface/paths.js) for the ways of a surface, [play.js](play.js) for the steps, [course.js](play/course.js) for the copy of a path that the view is on, [pace.js](play/pace.js) for how softly it sets out and bends, [ways.js](play/ways.js) for the dots of the dial |
| How the hand moves the picture | [input.js](input.js), with the [contacts](input/contacts.js), the [wheel](input/wheel.js), the [trail](input/trail.js) that both read, how a [drag](input/drag.js) takes the model along and how a hand [lets go](input/release.js). [gestures.js](test/gestures.js) says where the full app takes a view under seventeen gestures |
| How a picture shows motion | [timing.js](timing.js) for its moment, [travel.js](camera/travel.js) for how far the picture goes, [shutter.js](shutter.js) for its exposure, [smear.js](render/smear.js) for the passes after the first |
| How fine a picture is on a slow graphics card | [fineness.js](render/fineness.js) |
| What is small in a flat pattern on a ball | [swatch.js](render/swatch.js) |
| What is painted | [prints/](prints/), [palette.js](palette.js), [render.js](render.js) |
| The generators on the picture | [marks.js](surface/marks.js) for what stands for them, [marks.js](render/marks.js) for how it is drawn |
| The pieces in Quotient | [tiles.js](surface/tiles.js), and [tiles.js](surface/hyperbolic/tiles.js) for pairs of pants |
| Jets | [nozzles.js](prints/jets/nozzles.js) places them, [jets.js](prints/jets.js) says when and how they push, [stream.js](prints/jets/stream.js) what their ink looks like, [flow.js](prints/jets/flow.js), [pressure.js](prints/jets/pressure.js) and [far.js](prints/jets/far.js) move the fluid, [walk.js](prints/jets/walk.js) finds the ink in it, [ink.js](prints/jets/ink.js) keeps that, [film.js](prints/jets/film.js) lets time run backwards, [atlas.js](prints/jets/atlas.js) has the pages and [fluid.js](prints/jets/fluid.js) joins them |
| Links, and what a bare address opens | [link.js](viewer/link.js), [landing.js](landing.js) |
| Controls | [ui.js](ui.js) for the toolbar, [panels.js](ui/panels.js) for what opens and shuts under it, [cards.js](ui/cards.js) and [time-color.js](ui/time-color.js) for what stands there, [book.js](ui/book.js) for the catalog, [elements.js](ui/elements.js) for how it is written |
| What is measured and reported | [stopwatch.js](render/stopwatch.js) for the graphics card, [screen.js](meter/screen.js) for the screen, [skips.js](meter/skips.js) for the account, [telemetry.js](meter/telemetry.js) and [delivery.js](meter/delivery.js) for the report |

## To add one

| | Touch | What fails when a step is missing |
| --- | --- | --- |
| A print | A module in [prints/](prints/), and the list in [prints.js](prints.js) | `build.test.js` finds a module that is not in the list. `render.test.js` finds a name that no shader declares and asks for a value of each uniform, in every chart and on every surface of the catalog. In a browser `node test/mini-prints.browser.mjs` in the repository holds the pixels of Pebbles and Quotient to their rules, and the marks over every print. The M key of the full app has a list of these prints, `PRINTS` in its `src/mini-link.js`, and `test/mini-link.test.js` fails until a new one stands there |
| A chart | An entry in the file of its geometry in [charts/](charts/), and an icon with the same id in [icons.js](ui/icons.js). A surface opens in the first chart of its kind | `ui.test.js` asks for the icon, `charts.test.js` for the inverse and for the same map in its shader, `camera.test.js` for the blur, `feel.test.js` for a hand and `input.test.js` for the wheel. `test/mini-full.test.js` in the repository holds the charts and their order against the menu of the full app |
| A setting in the link | `usual`, `decode` and `encode` in [link.js](viewer/link.js). `update` in [state.js](viewer/state.js) makes a number of its text and keeps that in its limits, and `pictureOf` in [picture.js](viewer/picture.js) hands it to the shaders. A row in the table of [links](#links). `fullLink` only if another value is usual in the full app | `viewer.test.js` has a list of every setting and sends them through a link. Nothing finds a number without limits, or a row that is missing |
| A symbol | A tray in [catalog.js](catalog.js), then `WRITE=1 node --test test/catalog.test.js` | `test/mini-full.test.js` in the repository holds the trays against those of the full app. Some thirty tests go through the whole catalog. [catalog.txt](test/catalog.txt) has a line for each surface, with its generators, relations, places and paths, so a change of any of them shows up as a difference to read |
| A number in the report | `summary` in [telemetry.js](meter/telemetry.js), and `collector/src/stats-ingest.js`, which drops a name that it does not know | `test/mini-full.test.js` in the repository reads a report as the collector does, and finds a name that it drops |
| A control | A key in [ui.js](ui.js) or a row in [cards.js](ui/cards.js), its icon in [icons.js](ui/icons.js) | `ui.test.js` asks for the icon. How it looks and what it does only a browser sees: `node test/mini-view.browser.mjs` in the repository, where a new one needs a line |

**A print.** This one is complete.

```js
// Rings that open from the middle of every cell.
export default {
  id: 'rings',
  name: 'Rings',
  animated: true,
  glsl: `
    vec3 paint(Sample s) {
      float d = abs(fract(length(s.xy) - s.phase) - .5);
      float ink = 1. - smoothstep(.04, .04 + max(s.pixel, .001), d);
      return vec3(.14, .78, .74) * ink;
    }`,
};
```

`s.xy` is the point in the tangent plane at the center of the cell, in inradii, `s.phase` the clock of its copy modulo one, `open` how far that clock goes in an exposure, to soften what moves by itself, and `s.pixel` how much a pixel covers, in inradii. `Sample` in [render.js](render.js) has the rest, and [prints.js](prints.js) lists what else a print can say. What it has to know of a surface goes into its `uniforms`, for a number in the text would give every surface a program of its own. [Clocks](prints/clocks.js) is a short one with inks, [Jets](prints/jets.js) one with a memory.

**A chart.** This one, in [flat.js](charts/flat.js), doubles the apparent size.

```js
{
  id: 'near',
  name: 'Closer plane',
  kind: 'E',
  ...infinite,
  toModel: ([x, y]) => [x / 2, y / 2, 1],
  fromModel: ([x, y]) => [2 * x, 2 * y],
  glsl: 'return vec3(.5*z,1.);',
  backGLSL: 'return 2.*p.xy;',
}
```

The hand uses `toModel` to keep a finger on its point, and the camera `fromModel` to measure how far a picture goes. The shaders use `glsl` for every pixel, and `backGLSL` to blur it along its way. `charts.test.js` runs both and compares them. Drag a new chart all the same and see that it stays under the finger, and give it a line in `test/mini-exposure.browser.mjs`. The head of [charts.js](charts.js) lists what else a chart can say.

## To try another way

**The exposure** is a function that gives the light at `x` steps back, where `soft` is the part of the step before that it also covers. For more light near the present try `shutter((x, soft) => 1 + soft - x)` in [camera.js](camera.js).

**A finer flow** under the Jets is a larger number in `flowSize` of [flow.js](prints/jets/flow.js). That is a thinner fluid, for it is smoothed by the texel. Its plumes reach farther and are more ragged.

**A patch from the console** says things in the words of `decode` in [link.js](viewer/link.js), so `sig` for `k` and `playing` for `play`. A print, a chart or a way that is not there gives way to the first. A symbol or an assignment that does not work throws, and so does a word that no view has, and the view stays as it was.

```js
mini.change({ sig: '3333', print: 'quotient' });
mini.change({ chart: 'log' });
mini.link();
```

## What one sample means

A pixel is a point of the screen, of the chart in view radii, of the model and at last of the cell. The fold crosses the most violated wall again and again, and each crossing acts on the inks, the clock and the hand of the copy. The camera folds itself home in the same order, in doubles. How much a pixel covers is measured before the fold, so a seam between two cells does not widen the blur. A shader has seven digits, and a matrix that leads far out spends them all. So what the shader folds is a frame that stands at the pixel, as four numbers that a matrix would hold products of. They are seen from halfway between the eye and the middle of the cell. That keeps rounding under a pixel in the widest cells and up a cusp.

**The generators on the picture.** A mirror is a line. A slide or a glide shows its axis, a closed line on the surface that runs through the cell once, or a few times in a funnel. A turn and a corner wear the mark of their order, and a cusp is a dot on the rim. Each has a frame in the cell, and a pixel finds its distance to it there, in pixels of the screen. So a line is as thin at any zoom. The mark of a point is light with a dark line around it, which shows on every ink. It is as large at any zoom in the middle of a chart, or on Riemann’s sphere where copies are largest in sight, and shrinks with the pattern from there on.

**A plane on a ball.** The projective disc shows a plane from the middle of a ball that lies on it, and Riemann’s sphere has all of it on the ball, with one pole for all that is infinitely far. A hand rolls that ball, any way round, and the plane stays where it is on it. So a view has a `ball` beside its `matrix`, and the chart gets both. Play rolls the ball too, as the full app does. It goes about an axis that stays in place on the ball, so a hand can tilt it on the way. A turn of the plane goes about the point of its center. Any other way leads round the ball, over the pole of far points and back, once in a period when it was chosen by its name.

Toward that pole the copies get smaller than a pixel, and too many walls lie on the way there to cross them one by one. So a point first goes home by whole steps of the lattice, which only shift its ink and its clock. And a picture reads what is small from a swatch, a picture of the flat plane that is made just before it. That has one repeat of the pattern with all its inks and clocks, kept as light and in all sizes. So any print ends in an even tone around the pole, the mean light of its small copies. When Play takes the view over a wall the swatch stays where it was on the pattern, or its texels would lie another way and small copies would leap.

**The strip of a frieze.** In a symbol that costs two an infinite order is an end, where the surface goes on for ever. We cut it there, at a rim one unit from the middle of its strip. The rims are walls of the cell, and the fluid, the stones and the fold take them for mirrors. But they are no motions of the group, so no generator, relation or color knows of them. The strip lies level at all times. So its two charts draw it up to its rims, as others draw a disc. The ring closes about eight periods of it, so many that the inks and the clock meet.

**The plane of a rosette.** The dot in 5• says that the pattern goes round one point and never repeats, out to infinity. A plane is a ball that lacks one point, seen from there. So 5• has the cell and the group of the ball 55, and its flat plane is the stereographic picture of that ball, where the second pole is infinitely far. That pole is no cone but an end. No jet and no clock stands there, and its jets blow in off a ring around the flower. Riemann’s sphere shows the ball itself, and a hand can roll it until the end is in front.

**What goes only two ways.** A strip slides, and a rosette turns on its plane, and that is all they do. A scene of one says so in its `figure`, which picks its charts and gives Play a way to the left and one to the right. A picture that goes round says in `turns` how the model moves for an angle of the hand, and the level strip has a `slide` of its own.

**The pieces in Quotient.** This print paints the surface and not its cell, so a piece goes on across every wall. A hyperbolic surface is sewn from pairs of pants, and each of them is two hexagons back to back. A shader starts in the hexagon that holds the middle of the cell and crosses one side after another, until it stands in the one of its pixel. Up a cusp hundreds can lie between, and it leaps over them at once. The hexagon has a hue, and rays from its middle that part light from deep. On a surface without cuts the pieces are the triangles of a bigger group, and on a strip they are columns.

**The stones in Pebbles.** Every cone, corner and cusp is the middle of a stone, and so are a few places more on a surface that has lines, or on a bare ball. A stone ends where its middle is three quarters as far as the others. Their distances go into one smooth mean, so a corner between two neighbors is round. A shader measures to a list of stones, those in the cell and all around it that can shape an outline there.

**Time + Color.** Each generator shifts up to eight inks and a clock of up to twelve ticks, and it may reverse time. A walk round each corner of the cell gives a relation, which is a linear equation in the shifts. They are solved modulo every prime power in the size of the palette or the clock.

**The fluid of the Jets** is that of Navier and Stokes on the surface itself. Its momentum goes straight on, gets the push of the jets, spreads a little, as far in every direction and at any speed, and is lost to a drag. The drag is stronger where time turns round, as in the full app, or the streams of the two directions would wind each other into small swirls. Nothing else shapes a plume. The pressure keeps the fluid from being squeezed. A few sweeps on the fine sheet do that for the short waves, and for the long ones a sum over places on a coarse sheet, which reaches from cell to cell.

**The nozzle of a jet** is a round spot. What passes under it takes ink along, in bands of two tones, with a flash of white as a round begins. Where the fluid slows down a stream gets wider by itself, for as much ink comes by there as leaves the nozzle, and it curls where the fluid does.

**The key of the prints, held down,** has a slider under them for the size of the nozzles. At 1 each jet is a large soft ball of ink. The viewer opens at 0.8, a little below that. A ball swells with the flash, and for almost half of a round it is dark and wipes away what comes under it, or the whole picture would fill up. Where two balls overlap their inks melt into each other, and where time turns round a ball swallows the ink that comes to it. All of that goes by degrees as the slider moves down, and at 0.2 a stream starts as a fine line with a round end. Only at 0.75 there is a step. Above it a light glows in the middle of each flower, and at a corner of mirrors the nozzles stand in pairs beside the mirror, where small ones stand on the mirror itself. That makes another flow.

A change shows at the nozzles at once, and in the whole picture some six seconds later, when the older ink has gone. A page that is paused flows on for that and then stands again. Where time turns round, the ink on film is laid anew, also on a page that is paused, and takes a second, or more for a clock of many ticks. Each picture of that time lies thinly over the last one, for a sheet of another age comes up at once. Another flow has to be solved first, under its bar, and the last picture stands meanwhile. The full app has the same slider, and “Full” always names the size.

Of every point in a stream we know when it was under its nozzle, and that gives its color. On a mirror a jet is its own image. Ink fades with its age. What a small nozzle has laid ends where it has become thin, so its streams stand on black, and that of a large one just fades away.

**The ink of the Jets.** Ink that goes from sheet to sheet at every step gets softer each time, until its thin threads are lost. So a sheet of ink is kept for a sixth of a second, with the winds since then. A picture walks from each of its points back along these winds to that sheet and reads it once. On the way it adds what the jets have laid.

**Time that runs backwards.** Where a crossing turns time round, some jets blow and the others catch, in one fluid that flows through the wall. A fluid loses its motion and its ink, so it cannot be solved backwards. But the clocks of two copies that run opposite ways have a constant sum. So what a jet catches now is what its partner blew at a mirrored moment, turned round.

The page solves only for the flow that the blowing jets make, and films it for a tick of the clock. The flow of both kinds carries it, and the half of the others comes from the film of the last tick. A growing pull toward that film makes its end lead to its start. That takes three periods, and then nothing has to be solved any more.

The ink that was laid is found by a walk back along the flow, and the ink that will be caught by a walk ahead. No two inks share a place: the one that is nearer in time to its own jet has it. The kind that is stronger round about has a start there, or old threads of the two would cross like those of a cloth. A jet that catches draws its stream back into the nozzle, and what lay below shows again.

In such a view the far part of the pressure matters most. Without it a wind would blow from all cells of the one kind into those of the other, and their inks would never meet. The view starts with a solve of five periods under a bar, three for the flow and two more for its ink. That is a second or more, and the picture then goes on from where it stands.

**The landing plays at once.** Time turns round there too, but its flow was solved beforehand, that of large nozzles. [landing.webp](landing.webp) is the film of it, thirty shots of a period with the two numbers of the flow beside each other, and gray where it stands still. The rows of a flow stand apart, each with all its shots one above the other, for a file gets small when neighbors are alike. Only the ink is left to lay. With small nozzles the landing is solved like any other view. After a change of the fluid or of [the landing](landing.js) `npm test` asks for a new one, which `node ../tools/mini-landing.mjs` makes in Chrome.

## How a picture moves

A screen shows a moving pattern as a row of copies, unless each picture is blurred over the way to the next. The page follows four rules of the full app.

- **Every picture gets the same time.** The page counts the refreshes of the screen and draws at every one or every few of them, as close to 60 a second as it gets, or 120 with `?hz=120` before the `#`, as the iPad app asks. The camera and the pattern go on by one equal step.
- **An exposure is as long as a picture.** That is the way since the picture before, a 60th of a second or a 120th, and a stop is sharp at once. A step that is too long for an eye to follow fades at both ends and goes on into the step before.
- **No copies stand apart.** The first pass draws one instant exactly, from the middle of the exposure. Each pass after it takes the light of five places along the way that a point goes, back and forth in the chart, three or five times as far apart as in the pass before. The last one goes by where the view really was, so the blur of a turning hand bends as its way does. Up to five passes leave no two places more than two pixels apart, or three in the iPad app, in a scroll of 400 pixels a picture too. In a flick of 3000 pixels a second and more, on a dense screen, all but the last draw half as many pixels.
- **The hand is read at the time of the picture**, between two of its reports, as far behind as the last one was old.

In Chrome and in the iPad app a picture is drawn right after the browser has taken the last one, so the graphics card has until the frame after the next for it.

**The card does nothing twice.** A picture that would look like the last one is not drawn, but for one a second, since a browser may lose it while the page is out of sight. A program can take it a tenth of a second to build, so the page keeps every one of them, under its text, for the next view that has the same. The lists in that text have room to spare, and so most surfaces have the same.

**A card that cannot keep up gets fewer pixels.** It is behind when it is still busy with the last picture as the next one is due. When that goes on for three seconds and pictures come late for it, the picture goes down to half as many pixels, and to half of those if that is not enough. It does so by a little at a time, within a quarter of a second, and stays that soft until another view is opened. Safari does not tell that the card is behind, so there it keeps them all.

**The hand feels as in the full app.** A picture comes softly after a finger, through two stages of 24 ms, and through shorter ones after a mouse or two fingers. A finger holds the point of the picture under it. Two fingers move the middle as far as they go, and they turn and zoom about the place between them. On Riemann’s sphere a hand rolls the ball, and there two fingers hold a point as well. A scroll goes as far as it is long, however close the rim is. When the hand lets go, the picture runs on as fast as it was at the very end and rests a second or two later. In the hyperbolic plane it depends on where the picture stands how it is turned, and not on the way there, so a hand that goes round and round does not turn it. `node tools/mini-feel.mjs` in the repository sends the same fingers through the code of both apps.

**A mouse drags the picture and its wheel zooms.** With Shift the wheel turns it. On a trackpad two fingers slide it and a pinch zooms. There a slide with Shift turns the picture, and one with Cmd, Ctrl or Alt zooms.

**The keyboard has four keys.** Space pauses, R goes to the middle, G shows the generators on the picture, and Esc brings the toolbar back.

**Play goes on under the hand.** It gathers its pace in a third of a second, and a flick gives it a new direction. An angle, on the dial and in a link, tells where the picture goes, and a path with a name takes it the same way as in the full app. When nobody has picked one, a plane slides to the left along its shortest line, and the other surfaces go along a glide, or round the first cone, corner or cusp of their symbol. On Riemann’s sphere a flick only rolls the ball, and Play keeps its axis on it, so an angle there is that of the plane that lies on it. A motion that is chosen in its card starts it at once.

**Play goes from center to center.** The dial in its card has a light dot for each way from the center in the middle of the view to the next ones of its kind. At pace 1 each takes one period, and so does a mirror, from its highest corner to the next one, or once round a rim without a corner. So a dot that is pressed as a flower opens leads from one open flower to another. Where the clock of the next copy is late, the way there takes just as long, or a period more where that is less than a half. When another dot is pressed on the way, Play leads the view over to the new line within a second and keeps the time. Behind a center of odd order, such as ∗7 in ∗237, a line does not go on in the same steps. There only the first of the next centers comes on time.

**Play keeps to one line.** A path repeats all over the tiling, and Play follows one copy of it. In the hyperbolic plane two lines that differ in the last digit are two ways after a hundred seconds. So at every wall [course.js](play/course.js) takes the line again from the group. Where all copies are far, as out in a funnel, Play slows down. Up a cusp the numbers of a picture begin to fail some nine units beyond the corners of the cell. The hand has to stop after six, and Play turns back after two.

## What the meter counts

`60 fps* · 0 skips` comes from one account. While something moves, a new picture is due 60 times a second on most screens. When the old one stays instead, that is a skip, and the rate is the full one less the skips of the last second. Three witnesses say when a picture came: the frame that it was drawn for, the moment the browser had it, and the moment the graphics card was done. The latest of them decides.

The star marks what a page cannot know. A browser can lose a picture that came in time, on the M5 up to fifteen in a second, and nothing in the page tells of it. A [small program](https://github.com/yaroslavvb/orbiflow/tree/main/tools/frame-truth) on the same Mac can look at the middle of the picture (`--picture`) and tell us. Then the star goes, and the line counts those too. Without that word it keeps two squares of its own on the screen, which see only some of them, and the star stays. The Macs that [screen.js](meter/screen.js) names listen in Chrome without being asked, and any other browser after one visit with `#sync=screen`. `#sync=noscreen` stops it. Click the line to count from zero.

Only the two published pages and the iPad app report, under `orbiflow-mini`, and never a driven browser. A report has the numbers of the pictures that moved and the link of the view, which says where the camera stood. It never has a picture.

## Links

| Key | Meaning | Usual |
| --- | --- | --- |
| `k` | Conway symbol, such as `*642` | the landing |
| `tc` | Time + Color, spelled as at the head of [token.js](time-color/token.js) | none |
| `print`, `chart` | By id. One that is not there gives way to the first | `jets`, the first of its kind |
| `dir` | A path by id, or a bearing in degrees | |
| `play`, `paused`, `marks` | `1` for on | `0` |
| `rate` | Pace | `1` |
| `nozzle` | How large the nozzles of the Jets are, from `0.1` to `1` for a ball of ink | `0.8` |
| `camera` | The whole pose but its ball, as `readCamera` in [link.js](viewer/link.js) reads it | the opening |
| `ball` | The turn of Riemann’s sphere, a quaternion as in the full app | leaning back, for a rosette upright |
| `v`, `z`, `pan` | The place in a link of the full app, read and never written | |

## What is left out

The full app has all of this.

- **Surfaces.** Cuts, twists and flat metrics of one’s own, and mirrors that half a funnel interrupts, which it writes with a |. A surface with funnels opens like any other here, and not along a closed line.
- **Time + Color.** A second set of generators, and permutations of the colors that are no shift.
- **Charts.** Klein’s disc, the equidistant, the equal-area and the soft one, the upper half-plane, the inverted plane, and for a ball Lee’s map and the equal-area disc. The log-radial disc reaches as far as suits the surface, and no slider changes that. No card has a slider for the zoom and a dial for the turn. The hand does both, a press on View has all charts, and Centre held down has the places.
- **Play.** On its dial the closed lines that pass near the middle, so that a surface without centers has the compass alone.
- **Centre.** Two places on the waist of a handle, o⁻ and o⁺, one for each side. A handle is one place here.
- **Prints.** Of its Jets the glow, the swirl that it adds to the fluid, the sparks, the fluid of its own inside a cusp, the second grid under a deep zoom and the brighter rim. In Pebbles the bands along a handle, a crosscap, a plain mirror or a funnel, where single stones lie here. In Quotient the ends of the strips on a tube, which run to the rim.
- **Links.** The history of the fluid, the deep zoom and the extra Peirce offsets.

A small [teaching example](../docs/orbiflow-mini/README.md) of ∗642 alone stands beside the published page and shares no code with this folder.
