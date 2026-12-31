# What is where in `src/`

A map for whoever changes the page. The first lines of a file say the rest.
`test/src-map.test.js` holds the names on this page to the files.

## How the page is put together

[`page.js`](page.js) is where it starts: a list of the page's parts, made in the order in which one stands on another.
Four things are handed to every part:

| | What it is | Where it is made |
|---|---|---|
| `page` | The state: seven sealed records, `view`, `choice`, `print`, `hand`, `figure`, `layout` and `pane`. Read and written in full, `page.view.patZoom`. | `page-state.js` |
| `ask` | What the state answers: `ask.activeChart()`, `ask.marksOn()`. Nothing here changes anything. | `page-ask.js` |
| `parts` | The parts by name: `parts.charts.setChart('band')` calls what `page-charts.js` hands out. | `page.js` |
| `dom` | The page's own elements, and what stays as it is while the window is open. | `page-dom.js` |

A part is a file `page-<name>.js` with one factory, `createPageName({ page, ask, parts, dom })`, that hands back what
the others may call. It takes another part's function where it uses it. What it takes as it is made itself has to
stand above it in `page.js`: the engines (`stage`, `fluid`, `disc`, `pane`) and the parts made before it. A few parts
take a bag of named functions in place of `parts`, because a test or a tool builds them alone.
`test/page-parts.test.js` holds the table together: every part named is made once, and every name asked of a part, of
`ask` or of `dom` is one that is handed out.

## The parts

| Part | What it does |
|---|---|
| **The page** | |
| `page-boot.js`, `page-sleep.js` | the page opens, and rests while it is out of sight; it sleeps when no hand is on it |
| `page-load.js` | a surface is opened: `load()`, a list of named steps |
| `page-url.js`, `page-address.js`, `ball-words.js`, `draw-word.js`, `mini-link.js`, `mini-view.js` | the address is kept to what is on the screen; its words, written and read; those of a picture far in on Riemann's sphere, and the one of what he drew; and the same view in Orbiflow Mini, as large and at the same place |
| `page-layout.js` | which picture is in front, the scissors, the compact page |
| `page-theme.js`, `page-chrome.js` | dark or light; the picture on the whole screen |
| `page-popups.js` | one card, menu or list is up at a time |
| `page-api.js` | `window.orbiflow`, which the checks and the measuring tools ask |
| **The pattern** | |
| `page-disc.js`, `page-fluid.js` | the engines `disc.js` and `fluid-loop.js`, as the page has them |
| `page-charts.js`, `page-views.js` | the chart that a surface opens in, and another one taken, and which place of the pattern is in the middle of its pane; the views' key and its list, short and long (`views-stand.js`, `view-list.js`), and the aim of a surface with an open funnel (`funnel-aim.js`) |
| `page-camera.js`, `page-open-hand.js`, `page-places.js`, `page-pick.js` | the pattern is moved, turned and zoomed; the same hand on what Unfold has laid open, from the flat tile on (`open-hand.js`), how far that may be thrown (`open-wall.js`), and how large a ball is drawn that is turned (`open-ball.js`); home and the places Reload goes to (`place-target.js`); what stands under a point, and at which turns the pattern stands upright (`turn-stops.js`) |
| `page-print.js`, `page-print-menu.js` | another print is taken (`print-apply.js`), and the one that Unfold opens in while his waits; the list of prints, and each print's own settings (`print-settings.js`) |
| `page-play.js`, `page-tact.js` | Play, as the page has it (`play-controller.js`); the print in front as Play keeps step with it (`play-legs.js`): the clock that it goes by, and when it is in bloom at a point |
| `page-figures.js`, `page-copies.js` | the figures at the features; the Scrolls, the Clocks and Draw, which have a canvas of their own |
| `page-time-color.js` | the card "Time + Color" on the page, and its key (`tc-key.js`) |
| `page-pane.js` | the pane of its own (the canvas `#p2`, `vendor/motion/pattern-ext.js`) that draws the commas on the disc |
| **A frame** | |
| `page-loop.js` | the stages of a frame, in their order, each a function by its name |
| `page-motion.js`, `page-lod.js`, `camera-accumulator.js` | what moved, how far, and how fine the pattern is drawn while it moves |
| `page-draw2.js` | a frame of the pattern: on the planes `page-draw2-plane.js`, on the sphere `page-draw2-sphere.js`, a fluid alone `page-bare-fluid.js`; which painter draws is `plan-pattern.js`'s to say, by the answers of `page-answers.js` |
| `page-scene.js` | the scene it is drawn from: how far it is walked (`page-scene-reach.js`), what was found by the surface's features (`scene-by-feature.js`), the group's marks alone where another canvas has the picture (`marks-kept.js`), the tiles alone where a print is laid by them (`stars-kept.js`), the tiler's list (`page-tiler.js`), the collars (`page-collars.js`), the woven bands (`page-weave.js`) |
| `page-draw3.js` | a frame of the Surface |
| `page-fluid-step.js`, `page-play-exposure.js`, `page-shot.js` | the painted fluid's step; Play's exposure let go; the picture as a still |
| **The Surface** | |
| `page-stage.js` | the engine `gl3.js`, as the page has it |
| `page-guests.js`, `page-guest-kinds.js` | Unfold and Zip it up in the figure's place, and the key that chooses between them |
| `page-surface-views.js` | other drawings of the same surface, and their small pictures (`surface-view-pics.js`) |
| `page-cuts.js`, `page-cards.js` | features are chosen, cut and joined; the cards with a cut's sliders (`cut-card.js`) |
| `page-body.js` | under the scissors, and once a surface is cut, the Surface keeps the shape that it was found in, and is cut on it (`body-figure.js`) |
| **The keys and the words** | |
| `page-ui-input.js` | what the page hears: the keys of the bar (`page-bar-keys.js`), the keyboard (`page-keyboard.js`), the window |
| `page-pen.js`, `key-note.js` | the Apple Pencil; why a press did nothing |
| `page-sig-field.js`, `page-catalog.js` | the field a surface is typed in, with its cost and its pad of signs (`sig-cost.js`, `sig-pad-ui.js`); the famous orbifolds (`famous.js`, `famous-warm.js`) |
| `page-pops.js`, `page-about.js` | the cards that a hold opens (`pop-card.js` is what they share), and the hold itself; the (i) card |
| `page-words.js` | what the page says in words |
| **The meters** | |
| `page-meters.js`, `page-meter.js` | the meters as the page has them; the top line |
| `page-fidelity.js` | what is measured after each frame, in steps: how far the picture went (`frame-travel.js`), ghosts (`pattern-ghost.js`, `surface-ghost.js`), quality (`pattern-quality.js`, `surface-quality.js`), whose picture the Surface's pane shows (`surface-guest.js`), the scene's own (`scene-meters.js`) |
| `page-governor.js` | the governor of the quality levels, and the graphics card it goes by |
| `page-edge-band.js` | the look at the picture's leading edge in a fast slide |
| `page-telemetry.js`, `page-report.js` | what the page reports of itself, and what an episode says |

## The engines and what they stand on

| Family | Files | Begin with |
|---|---|---|
| Surfaces: a name read, its geometry, its cuts | `signature.js`, `tree.js`, `euclidean.js` and `euclid-*.js`, `flat.js`, `sphere.js`, `bad.js`, `hyp.js`, `carve.js`; what a cut's slider leaves where it is, `slider-hold.js`; where each place of the pattern lies in that of the shape before the slider's step, `slide-map.js` | `model.js`, one set of verbs for every kind |
| The tiles of a hyperbolic surface | `tile-set.js`, `tile-locate.js` (which holds a point), `tile-walk.js` (which a view shows), `tiler.js` (kept while it moves) | `tile-walk.js` |
| Charts: how a plane or a sphere is shown | `chart.js`, `radial-chart.js`, `strip-chart.js` (the geodesic strip, of a surface that is all funnel: its places and its room in the pane; to a painter it is one of the radial views' kind), `ring-chart.js` (the conformal ring of such a surface: its band wound round, eight repeats of it; to a painter another of that kind), `euclid-chart.js` with `ball-near.js` (Riemann's sphere told from a place of its own picture, to the page and to every shader: how it is zoomed into without end), `sphere-chart.js` with `sphere-sheet.js` (Lee's triangle and Mercator's strip), which also says by which size a link tells the zoom of a ball's map (`openingZ`: three of them open larger than they did), `hyp-deep-zoom.js`, `chart-common.js`, `chart-ids.js` (their numbers), `chart-kinds.js` (what is asked of a chart by its name), `chart-carrier.js` (a point of a copy to the screen), `peirce-table.js` | the chart's own file |
| The pattern pane | `disc.js`, `pattern.js`, `pane-painters.js`; how often the 2D canvas paints, and how much, while the card's painter is still being made, `stand-in.js`; and how wide it lays the bands of a picture that the folding painter is to have, `canvas-bands.js`; in WebGL `chain-gl*.js` (its programs, of which it makes first those that the picture at hand is drawn with: `chain-gl-programs.js`; what is laid tile by tile: `chain-gl-sheets.js`, with the meshes of `tile-sheet.js`, and what fills the flat plane with pieces: `chain-gl-flat.js`; what fills a cusp, for that and for the stones: `chain-gl-cusps.js`; the two pictures before the one in hand, from which a flick is averaged as well: `chain-gl-kept.js`; the shutter past 16 times, where the picture has the camera of `hyp-deep-zoom.js`: `chain-gl-deep.js`; the light by the disc's rim, where the list of the copies ends: `chain-gl-rim.js`), `domain-gl*.js` with `domain-bake.js` and `domain-cell.js` (on a flat surface's whole plane also `flat-law.js` and `flat-marks.js`), `sphere-gl*.js` with `sphere-shutter.js` and `sphere-cube-faces.js`; on a 2D canvas `paint-2d.js`, `disc-paint-*.js`, `euclid-draw.js` (past its last copies, round the plane's infinity: `euclid-far.js`), `sphere-draw.js`; how wide a ball's bands are, for both, `sphere-bands.js`; the group's marks and lines, all of them parts of one size (`markMost`) in every painter, `marks.js`, on a ball `sphere-marks.js`, and a line that narrows with the copies on a 2D canvas, `line-steps.js`; the names, `copy-labels.js`; the shutter of what the 2D canvas lays over a picture in motion, `pane-shutter.js` (over `lit-exposure.js` and `smear.js`) | `plan-pane.js` (which painter), then `disc.js` |
| The prints | `print-kinds.js`, `print-on.js`, `commas.js`, `motifs.js`, `weave.js` (and which lines it needs so that its bands cross at every Length, `weave-across.js`), `weaving.js`, `kagome-geom.js`, `pebbles.js`, `prints.js`, `crown-cells.js`, `subtiling.js`, `kaleido.js`, `pants-*.js`, `clocks*.js` (the print that the page calls Swirls), `ring-copies.js` (its copies round a tube's ring, and those of Draw; and how a place there is told to the hand that draws), `draw-*.js`, `print-canvas.js`, `waves*.js` | `print-kinds.js`, one row a print |
| The fluid: Jets, Fluid | `fluid-*.js`, `jets.js`, `jet-*.js`, `stream-ink.js`, `ink-palette.js`, `slider-pace.js` | the next section |
| "Time + Color" | `tc-*.js`, `gen-*.js`, `color-sym.js`, `stroke-round.js`; the walls that the generators of a hyperbolic surface are read off, each told to its last digits, so that every browser and the page of a link list the same ones, `tc-walls.js`; the colours that the walls of the fluid's piece carry over, `tc-inks.js`; a sheet of the fluid's pictures for each time, where the copies do not fit side by side, `fluid-sheets.js`, and how fine each is, `plan-sheets.js`; the generator that is lit over the pattern, `tc-over.js` with `tc-copies.js`, and its own shutter, `lit-exposure.js`, with `smear.js`, which paints what went through it, and for the hundreds of copies of one in a picture that moves `lit-copies.js` with `smear-many.js` | `tc-store.js`, `tc-group.js`, `tc-kernel.js`; its card is `tc-ui.js` |
| The Surface in 3D | `figure.js` and `figure-*.js`, `gl3*.js`, `printed-shapes.js`, `torus-print.js`, `rim.js`; the teeth that a fast turn leaves along its outline, `surface-alias.js`; its shutter, `blur3.js`, which takes the signs and names on it too, `signs-gl.js` (and those of Unfold and Zip it up); the page's own figure, painted, `skin-sheet.js` with `skin-map.js`, `skin-rigid.js` and `skin-cut.js`, told as the very tile that it opens into and not its mirror image, `skin-hand.js`, seen as it opens from the side that its ink is on, where a print has that at a few places only, `ink-side.js`, its sheet made for the figure where the surface is hyperbolic, `skin-twin.js` and on a ball `skin-ball.js`, laid out once more where a mirror has a corner at infinity, for the print to have no bend by the mouth of the end there, `skin-mouth.js` with `skin-shown.js`, evened out for the pattern, `skin-even.js`, and put on the figure itself, cut finer where that bends, and lit, `skin-smooth.js`; how the seams of one with a cross-cap are lit, closed and as it opens, `seam-light.js`; where it has a cross-cap among other ends `skin-cross.js` with `skin-caps.js` (its body), `skin-crown.js` (a mirror's corners), `skin-relax.js` (the print made even) and `skin-lines.js` (its mesh parted along the cuts), and for a strip, a rosette or what is all funnel `skin-open.js` (22f: `skin-pillowcase.js`); the print it wears as a rule and not as a picture, `skin-print.js` and on the card `skin-shaders.js`; the Clocks and the Scrolls, which a closed figure works out for itself, `skin-scrolls.js`; a print that is a picture, read off the nearest copies, `printed-near.js`, and at rest off several, each from nearer by, `fine-coat.js` with `fine-pictures.js`, and a flow, which does not rest, off one that stands where the figure has the most of it, `coat-place.js`; how large its pictures are, `plan-surface.js`; how they come from the engine's canvas in WebKit, `canvas-bytes.js` | `figure.js` (what stands where), `gl3.js` (draws it) |
| Other drawings of a surface: Boy's for ×, a coffee mug for o | which stands for which, and of how many copies of the surface it is made, `surface-views.js`; the drawings themselves, each a formula or a few corners, `surface-shapes.js` with `surface-shapes-*.js`, a file for each family; what makes a mesh of an equation, `surface-level.js`, of flat faces, `surface-solid.js`, and of charts, `surface-mesh.js`, which also counts what surface it is and finds its rims and where it passes through itself; its small picture, `surface-thumb.js`. The shapes, and what makes a mesh of an equation or of flat faces, are in a worker alone, `surface-worker.js` with `surface-made.js`; the list, the maker of charts (for the donut) and the painter of small pictures are in the page's own program too. The page asks for a drawing by its name, `surface-maker.js`. On the stage it is laid by `gl3-model.js`, with the rails and cords of `drawing-lines.js`. The page's own are the donut, `torus-shape.js`, and the picture of its figure, `figure-thumb.js`. Whether a rim is a mirror or an end that runs on for ever, the surface says, not the drawing (`cords`) | `surface-views.js`; to add one, a shape in its family's file, a line and a name there, a story in `cards/models-*.json` |
| A surface cut on its own shape | `body-*.js`: the closed shape (`body-mesh.js`), sewn by the hexagons of its pattern (`body-tiles.js`), which place of the pattern each of its points shows (`body-places.js`, `body-map.js`, `body-chain.js`), its mirrors with corners (`body-crown.js`), what is cut out of it (`body-cut.js`), how the pieces come apart (`body-spread.js`), what keeps their cuffs as wide as they are meant (`body-cuffs.js`) and how smooth the edges of those are in the picture, for the page's meter of jagged bands (`cut-band-edge.js`), the line and the beads that show a cut's Twist (`body-twist.js`), its print (`body-print.js`) and, under Plain, the colours of its ends (`body-tints.js`), the figure that the page asks (`body-figure.js`, and `body-pillow.js` for the flat pillow 2222, `body-torus.js` for the flat torus o, which has its waist open for as long as the scissors are on), what it is drawn with (`body-draw.js`), what is lit on it where he has chosen it (`body-lit.js`), the signs of a cushion that nothing can be cut on (`body-signs.js`), and how it opens (`body-open.js`) | `page-body.js`, `body-figure.js` |
| Unfold and Zip it up | The page's own figure as it opens where it stands, in its print or bare: `open-unfold.js` sets the opening before the Pattern's view; what it is made of, once for a surface, is `open-shape.js`: the cut, `open-sheet.js`, with what it asks of a mesh (which triangles meet, which sides are glued, neighbours put right), `open-mates.js`, `open-glue.js` and `open-even.js`, a figure of one sheet cut in two first, `open-halves.js`, and a tile's sides made straight, `open-straight.js`; the way from closed to flat, `unbend.js`, with a cross-cap's leaves out from one another first, `unbend-arms.js`; the copies, `open-copies.js`, each in the pattern's own place to the last digit, `open-exact.js`, in the plane with the way of the eye over them, `open-flat.js`, the tile that they are drawn by in smaller triangles where a long side would be seen, `open-fine.js`, and those at rest as one mesh, `open-landed.js`, or under Plain as one draw, `open-plain.js`, with what lies beyond a funnel's waist, `open-beyond.js`; which faces of a surface with one side are its outside while it is shut, `open-faces.js`; the picture that tells them apart where they are not alike, and the parts of any picture they wear that are painted finer once a hand has brought them nearer, `open-picture.js`, and which of them have a weave in the tile's own colours, `weave-copies.js`, with that weave as the closed shape wears it, one colour to a strand, `weave-strands.js`; the edges, `open-edges.js`, with a shutter of their own where they lie over the Pattern itself, `edge-shutter.js`, and that of a ball that one sees into while a hand turns it, `globe-shutter.js`, the mirrors' rails, `open-rims.js`, the red line where the sheet passes through itself, `open-crossing.js`, and the motif of Plain, `open-comma.js`; what of all that is in sight, in numbers, `open-count.js`, and where the seams stand in the picture, for the telemetry's meter of them, `open-seams.js`; and where the figure's last picture is held while its pane takes another size and how the figure goes to its place in that, `picture-place.js`, with the last picture laid over the next ones as it goes, `last-picture.js`. The three geometries are one in `three-planes.js`, Poincaré's disc and Klein's in `disc-pole.js`. The paper sheet, for Zip it up and for a surface that has no opening of its own: `unfold*.js`, `zip*.js`, `vendor/folding/`, `vendor/zipper/` (there a crosscap is joined as `unfold-projective.js` folds that of ×: `vendor/zipper/geo/crosscap.js`); the surfaces that open in their print (`printed-unfold.js`): `handle-*.js`, `double-*.js`, `triple-domain.js` with two and three holes, `hyp-pillow-domain.js` | `unfoldview.js`, `open-unfold.js`, `zipview.js` |
| Motion | `loop.js`, `ahead.js`, `frame-clock.js`, `rhythm.js`, `third-refresh.js` (Chrome on a Mac shows every picture three refreshes after its frame, so that fewer are lost: a filter over the stage in front, over the pane's own ground), `vendor/motion/`, `pattern-gestures.js`, `hand-chart.js`, `place-hand.js` (Alt or three fingers: the whole picture in its pane), `turn-hand.js` (Shift or Cmd: the picture turns about its middle) and `turn-sign.js` (what stands upright where it rests; on what lies open that is `open-upright.js`, which the stage draws), `two-taps.js` (two on one place: twice as near there), `wheel-*.js`, `release.js`, `slide.js` | `loop.js` |
| Play | `play-*.js`; from one center to the next one like it in a period of the print, `play-legs.js`, and how fast at each place where two distances come by turns, `play-tempo.js`; on a ball the ways from center to center, each a larger dot of its dial, `play-ball.js`; on the disc and on a plane how the picture is led over to the way of a dot that is pressed late, `play-onto.js`; which copy of its line an address means, `play-told.js` | `play-controller.js` |
| The plan: who draws what, by print, chart, device and level | `plan-*.js`, `device-profile.js`, `governor.js` | `plan-pattern.js` |
| The meters and the telemetry | `vsync.js`, `clock-rate.js` (how fast the browser's frame clock beats, and the screen), `covered-clock.js` (the beats of a window that another one covers, kept from it), `card-pace.js` (is the graphics card through with each picture as soon as with the one before), `screen.js` (what a helper on a Mac tells of the pictures that its screen left out, and of how busy that Mac was: `tools/frame-truth`), `load-context.js` (how busy the machine was in an episode), `skip-*.js`, `episode-fields.js`, `fidelity*.js`, `meter-*.js`, `telemetry-transport.js`, `perf.js`, `latency.js`, `repro.js` | `skip-log.js` |
| Cards and catalogues | `about.js`, `about-html.js`, `famous.js` and `famous-*.js`, `describe.js`, `cards.js`, `views-note.js`, `centre-pop.js`, `path-pop.js` | the card's own file |
| Small shared things | `gl-math.js` (numbers, vectors, 3 × 3 matrices), `browser.js` (the time, less motion, what points at the window), `in-steps.js` (what takes long, made in steps), `gl-utils.js`, `shader-compile.js`, `programs-ahead.js` (a painter's programs, made between two pictures, or at once where the picture would take longer without them), `first-draw.js` (a program's first draw, made ahead, in the page's one line to its card), `card-line.js` (the questions to the card, each asked where it is answered at once, and how long the page stood for one), `card-programs.js` (the programs that the card is linking, whether all else waits for them, and which ones it made on earlier visits), `gpu-monitor.js`; the page's drawing contexts, of which a browser keeps so many and no more: each is opened in `rooms.js`, which lets go of those that were put away and gets back those that were taken, by the numbers of `plan-rooms.js` | |
| Switches | `flags.js` (`opt=` in the address), `knobs.js` (`q=`), `url-param-store.js` | `flags.js` |

Written by a build step, never by hand: `cards-data.js` (from `cards/`), `famous-data.js` (from `data/`),
`handle-shape-data.js` (the closed surfaces with two and three holes: `tools/handle-shape.mjs`),
`play-cache-data.js`, `geo-worker-data.js` (from `geo-worker.js` and all it imports) and
`surface-worker-data.js` (from `surface-worker.js` likewise: the maker of the drawings of a surface).

### The fluid

The largest engine, some hundred and forty files, from the page down to the card:

| What | Files |
|---|---|
| The loop: what the page asks of it, frame by frame | `fluid-loop.js`, put together from `fluid-loop-domain.js` (the piece of surface it is kept on; under a slider on a hyperbolic surface it stays there, and each picture shows its ink in the shape of now: `fluid-loop-slide.js`), `fluid-step.js` and `fluid-feed.js` (a step, and what streams in before it), `fluid-shutter.js` (how a frame is exposed), `fluid-settings.js`, `fluid-paint.js` (the pencil), `fluid-turn-solve.js`, `fluid-told.js` and `fluid-ui.js`; what they know together is `fluid-loop-state.js` |
| The engine on the planes | `fluid-gl.js`, parts that share one record, `fluid-gl-record.js`: a step is `fluid-gl-step.js`, a frame `fluid-gl-frame.js`, what a slider makes of a hyperbolic piece, with all that is on it read over tile by tile, `fluid-slide-gl.js` by `fluid-slide-shaders.js`, the programs `fluid-gl-compile.js`, those of them that a first picture waits for `fluid-gl-first.js`, each drawn with ahead of the frame that needs it: `fluid-gl-warm.js`, by `first-draw.js` |
| A frame, drawn | `fluid-gl-render.js`, and `fluid-display-*.js`: `-flat`, `-hyp` and `-sphere` begin the three geometries; the one sharp picture that a moving frame of the hyperbolic plane is averaged from, `fluid-hyp-source.js`; how far round a tube's ring the piece comes again, by which a pixel there is told, and after how much of the waist the finer window does, there and on the geodesic strip, and how both show each repeat by the Length of now while a slider pulls it and the fluid stays on its piece, `fluid-ring-round.js` |
| The ball | `fluid-sphere-gl.js`, and its parts over one record: `fluid-sphere-step.js`, `fluid-sphere-render.js`, … |
| The finer window of a zoom | what the three have alike: `fluid-zoom-core.js`, `fluid-zoom-runtime.js`, `fluid-zoom-step.js`; the plane's `fluid-zoom-gl.js`, the hyperbolic plane's `fluid-hyp-zoom-gl.js` (which of three charts it lies on: `fluid-hyp-window.js`; whether its ink is finer than the piece's, without which it is not opened, and where it lies on the geodesic strip, over one round of the picture: `fluid-display-hyp-child.js`; how coarse its ink is, place by place: `fluid-hyp-grain.js`), the ball's `fluid-sphere-zoom-gl.js` |
| Beside the flow | the part of its pressure that reaches from cell to cell `fluid-gl-far.js`, on the planes `fluid-far-gl.js` and on the ball `fluid-sphere-far.js`; the cusps `fluid-cusp-gl.js`, the sparks `fluid-sparks-gl.js`, the glow `fluid-bloom-gl.js`, the shock filter `fluid-shock-gl.js` |
| "Time + Color" on the fluid | a hand on the film `fluid-hold-gl.js`; one flow for both directions of time, in which some jets blow and the others catch, `fluid-turn-gl.js`: the walk along the wind by which the film finds both the inks that are shown, Orbiflow Mini's way, `fluid-walk-shaders.js`, what the jets lay on that way and take in `fluid-mouths-gl.js`, and how fine the film and the picture made of it are `plan-film.js`; the film it is caught by, its times, where two inks meet and the page a ball's film is kept on `tc-turn.js`, what of it touches the ball's cubes `fluid-sphere-turn.js`, the solve `fluid-turn-solve.js`; the flow of a period as numbers, by which a solve that is known is left out, `fluid-turn-film.js`; kept for the next time, `film-store.js` (in the browser, and in `docs/films/` for the views that `data/films.json` lists, which `tools/films.mjs` solves), by a word of all that the flow goes by, `film-key.js`, as a small file, `film-pack.js`, and handed over by `film-wire.js`; how much ink shows on a copied piece `fluid-veil.js` |
| The shaders | `fluid-shaders-*.js`, a subject a file; the tables by name are `fluid-shaders-display.js`, `fluid-shaders-sim.js` and `fluid-sphere-shaders.js` |
| The piece of surface | `fluid-domain.js`, and `fluid-domain-*.js` (as a slider has it now over the one that its ink is on, tile by tile: `fluid-domain-slide.js`); while a closed figure wears its flow, about the place that the figure is read about (`pieceAbout`, by `coat-place.js`), and carried over the rows of the grid that have any of it, `fluid-piece-rows.js`; how finely it is kept, `fluid-quality.js`, `fluid-ppt.js`, `fluid-child-plan.js` |
| The jets | `jets.js` lays them on a piece (one on a wall over which the colors change is of the copy that it blows into): `jet-look.js`, `jet-anchors.js`, `jet-nozzles.js`, `jet-between.js` (where a surface has room for more than those at its features; what its places are called, and have by that through a cut and in a link, `jet-place-names.js`), `jet-packets.js`; how large the nozzles are, which he sets in the list of prints, `nozzle.js`; what each has under "Time + Color", `jet-copies.js`; their inks `ink-palette.js`, `stream-ink.js` |
| How much a device gets | `governor.js`, `governor-device.js`, `governor-window.js`, `governor-softer.js` (when a late card's picture gets a step softer, and sharper again), by the levers of `plan-fluid.js` and its family and `plan-governor.js`; what a card that stays late is given past its class, and the steps of a softer picture, `plan-late.js` |

## Where a change goes

- **A print**: its row in `print-kinds.js`; its line in the list of `page.template.html`; its painter as a row of the
  pane's registry (`pane-painters.js`) or an engine of its own; and which of them draws it when, in `plan-pattern.js`
  and `plan-pane.js`. `node tools/perf/budget.mjs --class all --only '/<print>$'` has it in every chart from then on, and
  with `--set '<why>'` its budgets.
- **A chart**: its number in `chart-ids.js`, its name and its projection in the chart file of its geometry, what is
  asked of it by name in `chart-kinds.js`; `views-note.js` has its words.
- **A painter with programs of its own**: `programs-ahead.js` makes them. A picture asks for them, and is drawn without them
  until they are there; a painter with many makes those that its picture is drawn with, and the others at rest, one at a time
  (`chain-gl-programs.js`); what one press can bring is begun before it (`prepareAhead`, in `page-copies.js` and `disc.js`): at rest, or
  under a picture that moves once a hand is at a list (`isNear`; what a new print of the short list is drawn with goes into `LISTED`,
  `plan-pane.js`). Never one that opens a WebGL context of its own where the browser has no room for all of them (`hasRoomForAll`, `rooms.js`): Chrome on Android keeps eight.
  At rest it is drawn with as well, onto the canvas and under the picture that stands (`prepareList`, `disc.js`), or its first press shows the 2D canvas's picture; `node tools/cold-opening.mjs --go '#k=…@<ms>'` says for how many.
  Beside a print that runs by itself only what the page's own record has from an earlier visit (`isMet`: `createMet`, `card-programs.js`): what the system has kept of one program says nothing of the next (`--visits 2`, and `--elsewhere`).
- **A painter with a canvas and a WebGL context of its own** opens it by `openContext` (`rooms.js`), under a name that stands in that file's list, and says when its picture is in sight and how it lets go of what was made on it. Nobody else in `src/`
  opens one (`test/rooms.test.js`).
- **What is kept on a 2D canvas from one picture to the next** goes with the browser's graphics process, as every context does: a phone ends that for a page that was put away. Such a canvas is handed to `whenEmptied`
  (`print-canvas.js`), and what stood on it is painted anew (`test/emptied.test.js`).
- **Anything that lies on a picture that moves** (a canvas, a label, a line over a print) goes through the picture's own
  exposure, and has its row in `moving-layers.js`, which says through which (`test/moving-layers.test.js`).
  `tools/sharp-layers.mjs` reads the picture itself, and shows what rides sharp over it.
- **A piece of state**: one line in `page-state.js`, in the record it belongs to. A write to a name that is not there
  throws.
- **A question about the state** that two files ask: `page-ask.js`.
- **Something an address says**: written in `page-address.js`, `fullAddress`, and read back in `lookOf`; taken up by a
  step of `page-load.js`. What is put to the picture is put before the first one is drawn (`page-open-hand.js`, `put`), and
  what the page then writes is the same words again.
- **A choice by device, by level or by chart**: in a `plan-*.js` or `device-profile.js`, never in an engine
  (`test/by-case.test.js` counts the ones that are left).
- **A program of the fluid**: in the table of the engine that draws with it, with what it draws into beside it (`into`, by the
  names in `fluid-gl-warm.js`), so that no frame of a running picture is the first to draw with it
  (`test/fluid-first-draws.test.js`). A first draw takes as long as what the card has to build: what no picture of the page
  ever asks of a program is written into its text (`withFacts`, `gl-utils.js`; `specFor`, `fluid-gl-compile.js`). The first picture of a visit waits for those alone that it is
  drawn with as it stands: a shutter, a sheet and what a cut needs come after sixty pictures to whoever was here before or has a card that links beside its picture,
  and to a stranger once a picture has moved; until then it moves sharp (`ofMotion`, `bringOwed`; `test/first-second.test.js`). The piece that a closed figure has about a place of its own waits for
  the programs that carry it there (`carryAwaited`). Whoever measures a motion waits until `orbiflow.fluid().owed` is 0.
- **A program's first draw**, and a link that nobody waits for: on a Mac, an iPad and an iPhone the first draw is made by the hands that link the others, behind all of those, and every picture waits with it. So whoever makes one himself asks `mayDrawFirst` (`first-draw.js`) and comes again where he may not, or hands it to the page's line
  of them (`turnsOf`, or `firstDraws` of a batch); `test/first-draw-word.test.js` has a table of all who do. And the links are given to such a card a few at a time, but for what stands in front (`card-programs.js`: `hasHand`, `isFull`). `node tools/first-draws.mjs <built> --each` times them on this Mac's own card, `--links beside` of `tools/cold-opening.mjs` plays them.
- **A question to the card**: whether a program has linked and where its uniforms are, whether a target is whole, an error, a limit, another size of a canvas. Each is answered when the card has come to it behind all that every context of the page has given it, and the page stands
  until then. So it goes through `theLine` (`card-line.js`): `early` where it can wait for the next picture's beginning, else `ask`, by which an episode says how long the page stood for it. `test/card-line.test.js` finds one that goes past it, and `node tools/cold-opening.mjs --visits 2 --pass 0.2 --again 0.5` shows
  what a phone's page stood for.
- **A new file**: its line in `tools/test-areas.json`, so that a change to it runs its checks; and here, if it is a part.

## What proves that nothing changed

| For a change of | Run |
|---|---|
| anything | the unit files that reach it, `node tools/test-for.mjs --units`; with the browser's sections, `npm run t` |
| the page as a whole: its parts, panes, menus and cards, its address, what it keeps and sends | `node tools/page-twin.mjs --against <commit>`: both builds run whole in Node, held line for line, and their HTML and style sheets (`--full`: every walk) |
| `page-loop.js`, `page-scene.js`, what they are handed | `node tools/page-tape.mjs --against <commit>` |
| `disc.js` and the painters | `node tools/pane-tape.mjs --base <commit>` |
| the fluid, the Clocks | `node tools/plan-tape.mjs --base <commit>` |
| the meters | `node tools/meter-tape.mjs --record <dir>`, and `--replay <dir>` on the changed tree |
| what a frame costs | `node tools/perf/budget.mjs --against <commit>`: calls, pixels, bytes and lines of script of each view, on both builds, and which function asked |
| the whole picture | `node tools/golden-frames.mjs --against <commit> --class desktop` (a refactor's proof, not a feature's) |

The campaign that moved the decisions into the plan, with its reasons:
[`docs/reports/refactor/`](../docs/reports/refactor/README.md).
