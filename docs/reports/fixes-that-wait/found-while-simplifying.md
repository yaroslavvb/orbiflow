# Found while the page's code was simplified

Mon 21 Dec 2026. The work of that day took the page's longest files apart and joined what was written twice, with no
change of what the page does ([`REQUESTS.md`](../../../REQUESTS.md), that day's entry). These are the faults its lanes met
on the way. All of them stand on main `9b665006`, from before that work; none is mended. Each "Where" names the function,
in the file it stands in since that work. The ones he would notice first stand in front; a fault keeps its number.

**How they were found, and what was not tried.** By twins (the old code beside the new one over the same input), by reading,
and by a scripted hand on the built page in headless Chromium. On the night after, a last reader tried each of them again on
clean main and on the new tree, in Node where that could be done, and the first six entries and fs-5 on the built pages of both, in
Chrome for Testing on the mini. fs-5 turned out to be another thing than it was said to be; fs-36 and fs-37 were met that night; fs-8, fs-22, fs-33 and fs-34
are no faults and are out (the end of this page). Where an entry says "by reading", nobody has seen it happen. "Tried" beside a change means
a copy with the change in it, run once and thrown away. Nothing ran on his iPads or phones, or in WebKit.

## 1. Opening some triangle groups freezes the tab (fs-1)

- **Stands:** live since `33925c10` (Sun 20 Dec, 19:08: the finite-cone pillows in Shape view). In the Hub's Discussion as #507.
- **Where:** `buildDomain`, src/vendor/folding/hyperbolic/domain.js; asked by `getPillowBase` in src/hyp-pillow-domain.js. The page asks
  whether a surface can be shown as a printed pillow (`printedShape`) each time a hyperbolic sphere with cone points alone is opened,
  whatever is in front.
- **Evidence:** `#k=777` and `#k=999` gave no answer within 40 s, and typing `999` crashed the tab; tried again that night on both pages, `#k=777` gave none within
  20 s. Of the 106 hyperbolic triangle names of orders 2 to 9, 45 had not ended in 5 s of processor time: 299 369 378 379 388 389 399 459 468 469 477 478 479 488 489
  499 559 567 568 569 577 578 579 588 589 599 667 668 669 677 678 679 688 689 699 777 778 779 788 789 799 888 889 899 999. Twelve
  of the others stop the page for a second or two (289 and 377: 2.2 s). Orders over 9 are no better (`2.3.30`, `10.10.10`).
- **Cause:** the search for the cells round the tile takes in all of them within some four times the cell's own diameter, and more at
  each further round. The comment in `buildDomain` says what a kaleidoscope with `tight` set does about it (*"Without this a large
  cell's search ran to millions of cells"*); `buildOrbifold` sets it for tangential polygons and not for triangles.
- **Change, tried:** set `tight` for the triangles that the pillows build. All 106 names then give their pillow, each in some
  hundredths of a second, with 5,081 points at most (the limit is 65,535), and on the 61 names that end today the tile and its mesh are the same to the bit (and the folded pillow, on the five tried).
  In the browser `777`, `999`, `299`, `377`, `2.3.30` and `10.10.10` each stood open within 1.7 s. An order near 99 still costs a second, where the tight search stops at its own limit and there is no
  pillow. `buildOrbifold` keeps what it built by the name alone, so the pillows want names of their own first (fs-36, with what goes with it).
- **Shown by:** a unit test that builds the base of all 106 names within a bound of cells, and the tile of the 61 pinned by a digest;
  the page opened at `#k=777`, `#k=999` and `#k=299`.
- **Changes the picture:** no, where there is one today. **Effort:** S.

## 2. The dashed lines slide over the surface while the picture moves (fs-6)

- **Stands:** since `10103086` (Wed 16 Dec), which was to tie the dashes of the generators' lines to the surface for his note of that
  morning, 10:24 (`n-1216-102420`: *"The dashes should look like they're painted on the surface. They shouldn't be moving."*). The
  painter of a picture at rest (src/disc-paint-2d.js) does it. The WebGL one, which draws the moving picture, does not: there the
  dashes are still measured along the screen.
- **Where:** `writeLineTip`, src/chain-gl-lines.js. A line hands it `{ x, y, z, w }` (the dash's period and length, its phase and the scale);
  it writes its slot only where the record has an `r1`, as the end of a crown's line has. So zeros go to the card, and the shader's
  `surfDash = vDash.x > 0.0 && vTip0.x > 0.0` (src/chain-gl-shaders.js) is never true.
- **Evidence:** counted in what the script sends the graphics card, with marks on, over 24 notches of the wheel: of 9,544 dashed lines (clean main) and 9,869 (the new tree) on
  `*2223` under the Jets in the disc, none carried the surface's own dash. Nor did any of the 7,652 in the half-plane, of the 641 on `xx`, or of those under the Clocks, the
  Scrolls, the Quotient and the Weave. (Under the last two WebGL has the lines at rest as well; under the Chain no dashed line was sent.) Measured in stills, on the arc over the middle of `*2223`:
  at rest the dashes stand 6 to 7 px apart, closer towards the rim, as the surface does; while a hand holds the picture they stand 8 px apart all along. So they jump, too, each time
  the picture starts or stops to move.
- **Change, tried on that arc alone:** write the four numbers as they come where the line is a dashed one. The dashes of the moving picture then stood where those of the picture at rest stand, to within a px.
  The shader's branch has never drawn before: look at it on each chart, at rest beside the 2D painter's picture and in motion. The commit's own check (tools/check/pane, "dashed generator
  lines …") asks the 2D painter for the dashes, and the moving picture only for ghosts. **Changes the picture:** yes, in motion with marks on. **Effort:** S.

## 3. Another chart chosen out of a deep zoom of the Klein disc can throw the view away (fs-3)

- **Stands:** since `43d294f6` (Fri 18 Dec), which made the zoom of the hyperbolic plane endless.
- **Where:** `leaveDeep`, src/page-charts.js, a step of `setChart`: it hands `exitDeepToChart` (src/hyp-deep-zoom.js) the deep camera with its
  zoom held at 16 and its lengths as they were.
- **Evidence:** by dice over eight surfaces, in Node: from about 60 times on, where the camera has gone into its interior mode, 151 of
  318 changes out of the Klein view up to 10,000 times left a view whose numbers are near 10¹⁵⁰, which no picture has; out of the disc and the band none did. In the camera's twin
  each step after such a change took 10 to 20 s. On the built page `*642` in the Klein view, zoomed some 420 times beside the middle and then shown in the disc (the new tree) or in the
  half-plane (clean main), gave no answer within 45 s. From the disc to Klein, at five places between 165 and 3,049 times, no harm came.
- **Cause:** in that mode the place at the middle of the picture is worked out from how many pixels off the rim is, against the disc's radius. The
  first is taken at the deep zoom and the second at 16, so the place falls outside the plane and the matrix of the way out is no motion. Made
  orthogonal again it is no number at all, which the model refuses (the view stays as it is: the disc and the band, by luck), or it has numbers near 10¹⁵⁰.
- **Change, tried:** take the middle's place at the deep camera's own zoom, and hold only the zoom that the new chart opens at to 16. In Node the
  way out is then a motion at each place and zoom tried, up to 10²⁰⁰ times, and puts the middle where it was; on the built page the same walk and four more, 172 to
  3,746 times, had the new chart up within 25 ms. The half-plane's own way out has the same slip: a motion, but to a place that lies the farther off the deeper the zoom was.
- **Shown by:** a unit test of `exitDeepToChart` in each mode (the matrix a motion, the middle's place kept), and the camera's walks once more. **Changes the
  picture:** only where it is thrown away today. **Effort:** S.

## 4. A right click on a feature of the picture does not bring it to the middle (fs-2)

- **Stands:** since `b03a88ef` (Sun 20 Dec), which built his ask of Sat 19 Dec, 12:58 (`n-1219-125855`: a right click on a generator "in any place where
  the generator is highlighted" centres it). In the Hub's Discussion under #492. His words name the lists, and a right click on a generator's
  row there works. REQUESTS.md says of the picture's own features that they answer too, and they do not.
- **Where:** `installRightClick`, src/page-places.js. Two things: it listens on `#p2`, which lies hidden under `#c2` but for the
  commas on the disc; and it hands `hitAt` the whole answer of `disc.toPoint`, whose point is its `.p`, so it finds nothing even there.
- **Evidence:** on the built pages, `237` under the Chain: a right click on each of its three cone points, 141 to 203 px off the middle, brought none of them there. It played the
  mark's turn, as a left click does, for the hand of `#c2` takes any button of a mouse. Under the commas nothing happened at all. In the lists it works: Time + Color
  on `*642`, a right click on the row of the generator that lay off the middle brought it there.
- **Change, tried:** listen on `#stage2`, and pass `.p` with its unit, as the tap does (src/pattern-gestures.js, `tap`). Each of the three cone points then came to
  the middle. In one of the three the turn was played as well, so the right button has to be kept from the press (`down`, src/pattern-gestures.js). A funnel's waist wants a case of its own: a hit there is
  named by its class, `c`, which the list of places is not asked for.
- **Shown by:** a right click on a cone point of `237` in each print brings it to the middle and plays nothing. The browser's own menu does not come over empty ground,
  as REQUESTS.md has it: `handsOnPane` (src/page-ui-input.js) holds it back over the whole picture. **Effort:** S.

## 5. Unfold's sheet of `237` wears a broken print (fs-36)

- **Stands:** since `33925c10` (Sun 20 Dec), as fs-1.
- **Where:** `buildOrbifold`, src/vendor/folding/hyperbolic/orbifolds.js, keeps what it has built by the definition's name. The printed pillow's
  definitions (`makeDef`, src/hyp-pillow-domain.js) have the names of Unfold's own and may be another triangle: that of `237` has its corners in another
  order. The page asks for the pillow as the surface opens, so Unfold is handed the pillow's.
- **Evidence:** on the built pages (`#k=237&print=commas&unf=1`) the commas of the sheet stand fused in pairs, and the points of order seven are bare. In a copy where the
  pillow's definitions had names of their own each comma stood free, on a tile in the same place. The commas of `237` were fitted once to the triangle of Unfold's own definition (`GROWN`,
  print.js beside it); in the pillow's they land elsewhere, and the larger one runs into its own image. In Node, Unfold built by itself beside Unfold built after the pillow was
  asked for: on `245`, `246`, `256` and `444` only the smaller commas stand a little elsewhere, and none touch; on `334`, `2223`, `2233` and `3333` nothing differs. The stages
  between the surface and the pattern were not looked at.
- **Change, tried as said:** names of their own for the pillow's definitions. One thing goes with it: how plump a pillow is folded is asked by that name too (`PLUMP`, fold.js), so it has to be
  asked by the surface's name from then on. Under a new name alone the pillow of `237` in Shape view comes out a third flatter and that of `2223` a tenth fuller (Node). **Changes the
  picture:** yes, Unfold of `237` gets its print of before Sun 20 Dec back. **Effort:** S.

## 6. The Clocks stand still under the hand on a small picture zoomed far out (fs-4)

- **Stands:** since `a1b0d065` (Mon 14 Dec), which took the little function `dotR` out and left one call of it.
- **Where:** `layRigid`, src/clocks-layout.js: `laid.dotList[c.vi].push(0, 0, dotR(px), dot)`. No file defines or imports a `dotR` for it.
- **Evidence:** `ReferenceError: dotR is not defined` in the plane chart, drawn by WebGL2, while the picture moves, at a zoom where a scroll is 4.2 to
  6 px across (`CLOCK_DOT` to `CLOCK_WHOLE`). On the built pages, `*632` at the least zoom, 0.35: in a window of 300 × 300 and in one of 915 × 330, a phone on its side, each step of a
  drag threw it. The picture stood still under the hand and was right again at rest. In a window of 412 × 800, a phone held upright, nothing threw. In Node the largest picture that
  throws at the least zoom has a shorter side of some 328 px on `*632`, some 250 on `*442` and `*333`, and less on `632` and `442`.
- **Change, tried:** the radius that `dotAt` gives a dot, in the function above it: half the scroll's own, and 0.6 px at least. Both small windows then threw nothing, and the picture moved under the
  hand. **Changes the picture:** only where it throws today. **Effort:** S.

## 7. Four faults of the 2D painters (fs-7, fs-9, fs-10, fs-11)

They show where the 2D canvas paints the pattern and not WebGL. In a browser that has WebGL2 the built page gave all of these to WebGL, in motion and at rest (asked of its
Pants, its Quotient, its Weave in the band, its Pinwheels on `237` and its globe under the Pinwheels, the Drops and the commas), but for the bad orbifolds' picture (fs-9). So the others want a browser without it.

- **fs-7: a collar with strands of several colours loses its ribbons and lines on the hyperbolic plane**, in the Pants the bold lines of the cuts.
  `paintCollars`, src/disc-paint-2d.js: a strand whose look is `mail` or `plain` is laid in the maps of the one-colour tier, and where the collar has
  several colours only the colours' own tiers are painted. The flat plane's branch puts such a strand into the colours' tiers. Shown in Node on a
  collar of two strands: one is painted on the hyperbolic plane, both on the flat one.
- **fs-9: the arc of a bad orbifold's picture is never drawn.** `paintBadOrbifold`, src/disc-paint-sphere.js, asks
  `bd.collisionArc.length`, as of a list of points; `badDiagram` (src/bad-diagram.js) gives one arc, `{ cx, cy, r, startAngle, endAngle, … }`.
  Asked of 19 diagrams: drawn in none.
- **fs-10, by reading: the Pinwheels and the Drops have no dark edge on the 2D globe.** Under each figure lies a larger one, marked `edge`
  (`commasSphere`, src/sphere.js), which the other painters darken. `paintSphereCommas2D` (src/disc-paint-sphere.js) fills it in the figure's own
  colour, so the figure is a hair too large. The commas have no such edge in any painter.
- **fs-11: a weave in the band chart is laid as the disc's.** `paintWeave`'s `lay` calls `layHypLune` before it asks `isBand`, so a strand comes as two arcs of the
  disc's circles. Shown in Node. The Kagome's `layW` asks for the band first, and is right.

## 8. The painted fluid (fs-12 to fs-15, fs-31, fs-32, fs-35)

By reading, and by the walks of the new code beside the old; nobody has seen them on a device.

- **fs-31: under a time reversal, the ink of a jet that runs backwards is laid between the wrong two colours in a zoom's window.** The colour a stream had
  a step before (`colorWas`, `jetPacket` in src/jet-packets.js) is read by the clock that runs forwards, also for a copy whose round runs backwards: what comes is the colour of the
  mirrored moment of the round. On `*333`, `*442`, `2222` and `3*3` the jets that run on are right; those that run backwards are off by 30 to 39 of
  255 on average in Fill, by 125 to 159 in Glow. The window of a zoom lays a stream's ribbon from the one colour to the other. Since `06700032` (Sat 19 Dec), which made
  the zoomed stream a ribbon. **Change:** hand that reading the copy's `tback`, as the line after it does; tried in Node, the difference is then 0. **Changes the picture:** yes,
  zoomed in, under an assignment that turns time round. **Effort:** S.
- **fs-12: a finger that moves a hyperbolic picture of the Jets pays for 225 probes of the cusps where 81 were meant.** The call of
  `updateCuspVisibility` (src/fluid-gl-cusps.js; the call is in `keepStaticUv`, src/fluid-display-hyp-uv.js) asks `frame.activeMovingTouch ? 9 : 15` for the side of its grid of probes. The frame's record has never had
  that field (it has `movingTouch`; the engine's flag is `ctx.activeMovingTouch`), so the answer is 15 at every frame, since before 11 Dec. The probes are the
  script's, on surfaces with cusps. **Change:** ask `ctx.activeMovingTouch`; the coarser grid may lose a small cusp at the rim for a frame, so look at one.
- **fs-13: a fast Play on the sphere never lets go of the finer window of a zoom.** `syncSphereWindow` (src/fluid-display-sphere.js) goes by the way of the last exposure
  (`ctx.lastFlowTaps`), and the frame has set that to null before it asks (`countFrame`, src/fluid-gl-frame.js). So the rule `playShutSuppress` of `c16db4f1` (Sat 12 Dec), for an exposure over 6.5 px long, has
  never held. The window's share in the picture does fade; what the rule was to spare is the work on a window that nothing shows. **Change:** read the way before it is
  cleared; measure what the window costs under Play.
- **fs-14: a program that a card refuses is asked for again and again.** `createCoarseSplat.ready` (src/fluid-hyp-zoom-parts.js: the coarse splats of the hyperbolic window) begins its program
  anew at the next chunk of splats after a link that failed; the film's programs give up for good. And where one program of a list cannot be begun
  (`stageProgramSpec` throws), those of the list that were begun are not deleted.
- **fs-32: after a lost context has come back, the small picture of the ink's light goes on with the program and the target of the one that went:** `prepareLinMip`
  (src/fluid-display-mip.js) keeps them by the context's object, which is the same one. Shown on a stand-in; what a card then draws was not tried.
- **fs-35: a flow that is shown again while its graphics context is lost comes back broken.** `ensureGL` (src/fluid-gl-context.js) then makes the engine on the lost context and says that it
  is ready; when the context comes back it finds it ready and makes nothing, so its fields are of 8 bits where they should be half floats, and it has no buffers for the walls and
  the strokes. Another surface opened, or another print and back, while the context is lost asks for just that (`showEngine`, src/fluid-loop.js). Shown on a stand-in for the card, not in a browser.
  **Change:** not to be ready on a context that is lost. **Effort:** S.
- **fs-15: what every cold compile parses for nothing.** Whole functions that `main` never reaches stand in many programs: a stream's ink in the splat of ink of the ball's zoom
  window (half its text), the fine eddies in the flat picture, the traces of the cube in twelve of the ball's programs, `uvToZ` and `pullBackVel` in every program of the
  hyperbolic window; and seven uniforms are declared that nothing reads. The driver drops them after it has read them. To leave them out changes the shaders'
  text and no picture: a small gain at the first compile, worth measuring with cw-01 of [compile-warm-boot.md](compile-warm-boot.md).

## 9. The hand, and names that do not open (fs-16 to fs-20)

- **fs-16: a second finger drops what the first one's smoothing had still to play.** `down` (src/pattern-gestures.js) lets the soft drag go before it reaches
  the line that would play it out. One finger at 16 px a frame, 192 px in all, then a second finger: the picture has gone 159.88 px, and stays behind the hand.
  Played in Node.
- **fs-17: a name with a cone point and a bar in its mirror is refused with an error of the script's and not with a sentence of the page's** (`3*|*`, `2*|*2`, `22*|*`, `3*|*|*`).
  Typed into the built page, `3*|*` is answered "Cannot read properties of undefined (reading 'y')", where `*|*` is told what it lacks. ([`QUEUE.md`](../../../QUEUE.md) has it already: they throw in `conePoint`.)
- **fs-18: a lit generator may hold the page** on a surface of many faces: `createGenOmit` (src/gen-omit.js) compares each image of a mirror or a glide
  with all before it. Some 40 ms at most over the catalogue (`o**`), 30 to 55 ms on `xxxx`, 0.25 to 0.8 s on `xxxxx`, 26 s of processor on `o234f*xxx`.
- **fs-19: Play along a glide on `4*2` and `22*` after the picture was turned.** The list of ways keeps a flat glide's heading from when it was made
  (`waysCache`, src/play-ways.js, by the surface and its chart). Turned by more than about 26 degrees, `dir=glide` finds no such way and goes along the page's own line: on `22*`
  turned by 40 degrees it heads −140 where the glide runs at 130, and its generator is not lit.
- **fs-20: Time + Color may offer fewer permutations after a moment when the machine was busy.** `tcValidPerms` (src/tc-kernel.js) looks for them under a limit of 60 ms, and
  what it found is kept for as long as the surface's group is. Of 168 lists asked for in Node, none was shorter on a clock 10 times as fast, 2 were at 30 times and 9 at 100 times.

## 10. Smaller ones (fs-5, fs-21, fs-23 to fs-30, fs-37, fs-38)

- **fs-5: the arrow keys slide the pattern under one print and one chart alone.** The keys that slide it (Up and Down, and Left and Right with Shift) are heard by `arrowsOnPane` (src/page-ui-input.js),
  and only while the commas' own pane is up, which is on the disc, for a surface with no cusp and no funnel. On the built pages, `237`: with the commas in the disc they slide it; in the upright band, in
  the half-plane, and under the Chain in the disc they do nothing. `476246ad` (Fri 18 Dec, his note `n-1217-161937`) added a turn of the
  keys for an upright band there. It could never run, for that reason and because it asked `page.view.kind`, a field that no record has; the branch is gone from the code. What the
  keys are to do in the other charts and prints is a question for him.
- **fs-21, by reading:** `stampPeirceOverlayCurve` (src/tc-over.js), the length of a lit generator's line on Peirce's square: the second point of a stretch is held to be in the picture without the
  test that it is not above it (`inA` has `a[1] >= 0`, `inB` has no `b[1] >= 0`), so a copy that only passes above the picture may count as one that is seen.
- **fs-23, by reading:** Reload held on a surface with no named place, where the browser's own context menu comes before the hold's time: the view
  is taken home twice (src/page-pops.js, `installCentrePop`: the hold's timer is not stopped).
- **fs-24:** on the bad orbifold `23`, an `input` event sent to the view card's zoom slider, which is not shown there, throws ("Cannot read properties of null
  (reading 'z')", src/view-pop-rows.js). No hand is known to reach it.
- **fs-25, by reading:** `?rate=auto120` never becomes ready and behaves as 60 Hz: nothing calls `setAuto120Ready`
  (src/vendor/motion/motion-60hz.js). And the state saved before the flip for 120 Hz is taken up on landing and read by nobody
  (`saveFlipState`, src/vendor/motion/ios-120hz.js).
- **fs-26:** src/pattern-gestures.js, `stepRun` slows the run after it has called `onPan` on every chart but the sphere: a page
  that stops the run inside `onPan` throws there. Shown in Node with such a page; ours does not do it.
- **fs-27:** the prints of Unfold: Paisley reads its table from the tile's first corner, and the corners stand in the order of distances that are
  ties. With the last bits of Math's functions moved, `2222`, `333`, `*333`, `3*3`, `442` and `4*2` find no print in up to 31 of 40 trials (a plain sheet
  and a warning in the console). Chrome's engine and this Mac's own Safari engine find all seventeen, so nobody is known to have seen it.
- **fs-28:** a permutation that is impossible is recorded at each press of the same key (`setPerm`, src/tc-edit.js). The check that meant to record it once could never be true, and is
  gone from the code; what is recorded is the same.
- **fs-29:** `zoomPattern` with an infinite factor never returns on a hyperbolic surface. Nothing calls it so.
- **fs-30: tests that say something else than they mean.** Two of test/pattern-gestures.test.js ("Safari gesture events …") read the real clock and fail
  now and then on a busy machine; "PLAY_CACHE covers all 122 famous orbifolds … in < 2 ms" holds a limit of 5 ms by the wall clock, and fails there too; test/jets-sharpness.test.js counts 12
  charts where there are 13 (on main it stops before that: its tool handed `createFunnelAim` nothing); tools/check/ui/time-reversal-in-time-color.mjs looks for `.tc-turn-strip`, which nothing has written since 20 Dec.
- **fs-37: a line that passes close by the middle of the disc is broken by dark specks for a moment, while the picture moves.** Met that night, on clean main and on the new tree, in stills of `*2223` under
  the Jets with marks on, while a mouse held the picture and moved it by a px to and fro: in some of them the mirrors through the middle were dotted. The shader of the lines (src/chain-gl-shaders.js,
  `arcSpanMeta`) tells a pixel beyond the end of a line by the cosine of half its arc's angle. Where the line passes within some quarter of a px of the middle, that cosine is as good as 1 in numbers of 32 bits:
  worked out in Node, up to a quarter of the line's own pixels are then left out. A chord is taken only for a line nearer still (`abs(aP0.z) > 1e-4`). In a copy that takes the chord up to
  4e-3 the lines stood whole in the still that was looked at, the one with the most dark pixels of 36. **Effort:** S.
- **fs-38: the card "Time + Color" may keep names that are no longer the generators'.** Met once, in the browser's checks on a very busy machine: after a slide of `*3232` it said Mirror 1, Mirror 2, Mirror 3.
  The old code and the new one both give those names for the surface of now with the piece of a step before, so the card was drawn in between. What decides whether it is written again (`render`, src/tc-ui.js) goes
  by the generators' kinds and not by their names, so they stay until something else changes. **Change:** the names into that key. **Effort:** S.

## 11. One question, two answers

Where the same thing is worked out in two places and the two differ, both were left. These are the ones a hand could feel or an eye could
see; each is a question of which is meant. Those that touch rounding or guards alone are not listed.

| What | One | The other |
|---|---|---|
| a pinch on a trackpad, per px | the pattern 0.01 | the Surface 0.012 |
| Control and a notch of a mouse's wheel | the pattern takes the notch | the Surface 0.0025 a px, held to 0.28 |
| Shift and two fingers on a trackpad | the pattern turns about the pointer | the Surface goes on as without Shift: the figure turns under the slide |
| the fastest a slide runs on | the pattern 12 px/ms | the Surface 3 px/ms |
| a slide's end | the pattern's coasting tail | the Surface stops at 0.02 px/ms |
| what goes through the smoother | the pattern: a finger and a pencil | the Surface: a finger |
| a horocycle where no cusp is named, for Play | the way's line takes any cusp in sight | its generator takes a mirror's corner at infinity too (∗23∞) |
| the widest a strand is drawn that names no width | the stereographic chart 13 px | Peirce's square 11 |
| a mirror's line in the plane, over a fluid | 1.3 px in src/disc-paint-2d.js | 1.1 in src/euclid-draw.js |

## 12. Four that were on this list and are no faults

- **fs-8** said that a ring's badge may be painted as faint as the one before it, since `paintCones` (src/disc-paint-2d.js) does not set the strength back between two. A badge is drawn from a radius of
  2.5 px up, and a mark has its full strength from 1.05 px up: no badge is ever faint (asked over 450,000 sizes).
- **fs-22** was Peirce's square in a browser that has no `Path2D`. The page runs in none: its other painters make one without asking.
- **fs-33** said that a mark's outline in the commas' own pane has two cut ends at the corner where it begins, since `stampMark` (src/vendor/motion/pattern-ext.js) leaves the path open. The pane strokes with
  round ends and round joins (`paintTiles`, just before it), so the two ends make the join.
- **fs-34** was three lines of the marks and of the ball that would go wrong in cases the page does not come to: no surface of the ball has stretches of mirror and no whole one (30 asked), no line of a flat
  generator passes through its piece's point (67 asked), and the number that is missing in `setDyeRes` is read only where ink seeps, which it does not in that pass.
