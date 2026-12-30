# The size of Orbiflow Mini

The whole viewer has **9,361 lines in 109 files** on 29 December 2026, about 1,570 of them comments. Every runtime input is under this directory, and the browser loads one HTML file of about 320,000 characters, 126,000 of them the picture that the landing plays from.

| Modules, each with its folder | Files | Lines |
| --- | ---: | ---: |
| A symbol, its cell and its group: `surface`, `catalog` | 20 | 1,704 |
| Geometry and names: `math`, `lens`, `motions`, `fold`, `copies`, `names` | 6 | 482 |
| Time + Color: `time-color` | 5 | 237 |
| Camera, charts, hand, Play, exposure and timing: `camera`, `charts`, `input`, `play`, `shutter`, `timing`, `clock` | 23 | 1,934 |
| Prints and inks: `prints`, `palette` | 20 | 1,565 |
| Renderer: `render` | 6 | 645 |
| Account of the skips, and the report: `meter` | 5 | 479 |
| State, links and start: `main`, `viewer`, `landing`, `page.html` | 7 | 419 |
| Controls and styles: `ui` | 17 | 1,896 |
| **Viewer** | **109** | **9,361** |

The build script adds 53 lines and `test/` about 6,200. Package metadata, documentation and generated output are not counted. esbuild and Prettier are development tools. No third-party code ships in the page.

`npm run build` prints the count of today. [build.mjs](build.mjs) reads the complete files in the bundle graph before tree shaking and adds the HTML template once. This includes comments, blank lines, GLSL, CSS and the local SVG definitions. The title of the page rounds the number to the nearest thousand. The code keeps the style of Prettier at a width of 110 characters, so a line means the same in every row below.

## How it got here

| Date | Lines | Syntax tokens | What changed |
| --- | ---: | ---: | --- |
| 20 Dec 2026 | 44,552 | | [A viewer](https://github.com/yaroslavvb/orbiflow/commit/beb434a19568274de292625e9128435e864bff58) with 2,911 lines of its own and 41,641 from the full app |
| 20 Dec 2026 | 8,141 | 75,411 | Independent. All code, styles, symbols and tests are its own |
| 21 Dec 2026 | 6,976 | 65,674 | The same viewer with fewer ideas. One construction for the three geometries, one group for every orbit, relation and name, and a declarative interface |
| 21 Dec 2026 | 7,219 | 68,653 | Jets that look like those of the full app. Every feature blows its own, with the rhythm, the inks and the sharpness of the original, and the fluid runs on every surface of the catalog |
| 22 Dec 2026 | 7,634 | 72,667 | Sharp while it moves, with even steps, and a meter that counts each late picture whoever held it up. An exposure of one step in two passes, a clock of refreshes, a hand read between its reports and an account with three witnesses |
| 22 Dec 2026 | 7,758 | 73,922 | The picture folds from its camera, which takes the grain out of cells that reach far, and a link opens the same view in the full app |
| 22 Dec 2026 | 7,888 | 75,000 | Time that runs backwards. A film of the fluid, two exposures at a wall that turns time and a solve with a bar, with the switch of the original and no row of ready-made reversals |
| 22 Dec 2026 | 7,979 | 75,750 | The meter hears from the screen, where a program on the same Mac tells what the screen left out |
| 22 Dec 2026 | 7,964 | 75,679 | Its new name, and the film told in fewer words |
| 22 Dec 2026 | 8,086 | 76,611 | The book of famous surfaces and the generators of the full app |
| 22 Dec 2026 | 8,136 | 77,190 | What eight readers found in the time that runs backwards. Nozzles that stand still in the film, jets that meet their image at a mirror that turns time, and an atlas with no empty rows |
| 22 Dec 2026 | 8,186 | 77,411 | A name starts its surface as it is typed, and a click on the top line counts from zero |
| 22 Dec 2026 | 8,177 | 77,313 | The film without a pass for its nozzles |
| 22 Dec 2026 | 7,730 | 72,447 | Three ideas fewer: cuts and twists set by hand, flat metrics of one’s own, and permutations of the colors that are no shift |
| 22 Dec 2026 | 7,937 | 73,872 | A refactor for the reader. Every folder holds the private parts of the module it is named after, a state holds the things themselves in place of their ids, and names say what they mean. Of the 207 lines more, 139 are comments |
| 23 Dec 2026 | 8,108 | 75,503 | The faults that the refactor had found. Play takes its line again at every wall, a cell is measured before it opens, and the cards go along with the hand |
| 23 Dec 2026 | 8,199 | 76,269 | No copies stand apart in a fast scroll. The blur follows the real way of every point, in up to six passes of three places, and Play knows its course from the path itself |
| 23 Dec 2026 | 8,491 | 78,944 | The interface of the full app. Its catalog, with bags, trays and signs that the browser puts into rows, its two cards and its three menus. Everything under the toolbar is one panel |
| 23 Dec 2026 | 8,519 | 79,605 | No noise in wide cells. A shader folds a frame that stands at the pixel, as four numbers and not as a matrix, once where it folded in two ways, and faster |
| 23 Dec 2026 | 8,673 | 81,517 | The generators as in the full app. Whole axes with darts and dashes in place of walls, the waists of funnels, cusps and corners. Of the lines more, 23 let his Macs listen to the count of their screens |
| 23 Dec 2026 | 8,907 | 84,291 | The perspectives of the full app. The plane on two balls, and Mercator's map, Lee's and two discs for a sphere |
| 23 Dec 2026 | 8,919 | | A disc or a ball stands in the middle of the room beside the toolbar, as in the full app |
| 23 Dec 2026 | 8,974 | | 120 pictures a second in the [iPad app](../mini-ipad/README.md), and the passes of the blur built with the first picture |
| 24 Dec 2026 | 9,352 | | The hand of the full app, for one finger, two, a pencil, a mouse and a trackpad: soft, holding its point over the rim and back, and letting go as fast as it was. 337 of the 378 lines more are for that. A picture is one exact instant, spread by passes of five places, and as soft at 120 a second as at 60 |
| 24 Dec 2026 | 9,368 | | In the iPad app a slide on the trackpad runs on when the fingers have left |
| 24 Dec 2026 | 9,611 | | One fluid for both directions of time, in place of a film laid over a fluid that knew nothing of it. Its pressure reaches from cell to cell, and two inks never share a place. The ink of every view is found by a walk to a sheet of a moment ago and not carried from sheet to sheet, so it is a third sharper and costs half as much |
| 24 Dec 2026 | 9,639 | | Quotient paints the surface and not its cell, as in the full app. Each pair of pants has flags of its own, and the cuts are in ink. The rays through a whole cell are gone, and so is the search for its symmetries |
| 24 Dec 2026 | 9,678 | | Pebbles are whole round stones, one on every cone, corner and cusp and a few more on lines and bare balls, on black. Before, a wall cut them and their corners were bitten |
| 24 Dec 2026 | 9,700 | | The mark of a point stands out from every ink, light on a dark line, and shrinks with the pattern as in the full app |
| 24 Dec 2026 | 9,665 | | Three buttons in the second row of the toolbar, each under one of the keys above. The sheet behind ⓘ and the key of the generators are gone, and G still shows them |
| 24 Dec 2026 | 9,488 | 91,628 | Nothing said or done twice. A flat or a spherical group is a row of a table, one function finds the axis of any motion, a corner knows its angle, a message has one place, and what nobody read is gone |
| 24 Dec 2026 | 9,425 | 90,832 | A surface with funnels opens like any other, in the middle of its first piece, and not along a closed line as in the full app |
| 24 Dec 2026 | 9,438 | | A motion or a direction that is chosen in the card of Play starts it at once, as in the full app |
| 24 Dec 2026 | 9,436 | | Plain Navier and Stokes in the Jets of every view. No swirl is added, and the pressure reaches from cell to cell everywhere. The fluid is as thick at any speed and in every direction, and the mouths of the jets do not flicker |
| 24 Dec 2026 | 9,438 | | A link keeps the view on Spacesheep too, also that of a surface with a star in its symbol |
| 24 Dec 2026 | 9,439 | 90,750 | A start with time that runs backwards, whose flow was solved beforehand and comes along as a picture, so that it plays at once. All shaders of a view are built side by side, and every view opens in about half the time. That took some 75 lines, and a pass for simplicity gave them back: the solver, the film, the walk and the sheets of ink of the Jets are a module each, one walk finds where the pieces of a wide surface lie, and a card is made when it opens |
| 24 Dec 2026 | 9,378 | 90,508 | What the work on the speed of the full app had taught, where it applies here. Most surfaces share the programs that a graphics card builds, so a new one opens in a fraction of the time, and a picture asks less of the card, and next to nothing at rest. Every print is drawn at one instant, also the Clocks, whose ink knows how far it goes meanwhile. The ink of the Jets has square texels. A flick up a cusp and the blur of a slow hand come and go softly, and the clock and the count are right on slow and fast screens. That took some hundred lines, and five readers found more than that which said something twice or did too little |
| 24 Dec 2026 | 9,394 | | A notch of a mouse's wheel zooms evenly, or turns with Shift, by the count of 120 that browsers give it and no longer by its pixels. The keys of the toolbar keep their places over a print that stands still |
| 25 Dec 2026 | 9,426 | | A graphics card that cannot keep up gets half as many pixels, or a quarter, by a little at a time and until another view is opened. A page that plays in Node sends no report |
| 27 Dec 2026 | 9,500 | | The friezes, the rosettes and every finite orbifold, under the long press as in the full app. A strip ends at two rims, which are walls of its cell, and a rosette is a ball seen from the pole that it does not have. With what eight readers found on the way that took about 230 lines, and a pass for simplicity gave back 150 of them. A motion is told by its four numbers in all three spaces, the observer alone puts equal mirrors in order, a view has one owner of textures, and the menus stand with the cards |
| 27 Dec 2026 | 9,615 | | Play goes from center to center and keeps the beat. The dial has the ways from the center in the middle to the next ones of its kind, each takes a period, or as long as the clock there is late, and a press on another dot leads the view over without a leap and in time. That took some 155 lines, and thirteen simplifications gave back 40: a rosette is a row of the table of finite groups, and places come home by the fold that there is |
| 28 Dec 2026 | 9,662 | | A jet is a ribbon from a flat nozzle, and no round soft spot any more. A sheet of ink hangs down from a slit, bends into the plane and lands on a line, and what flows over that line takes the ink along. So the ink of any place is known from when and where it crossed, and a ribbon has a straight beginning, rims and fine lines. The glow round the ink, the lights in the middle of the flowers and the ink that a catching jet swallowed are gone. Nine readers looked at it, and their simplifications gave back about as much as the mends took |
| 28 Dec 2026 | 9,690 | | The meter hears what became of the picture itself, from a program that looks at the middle of it, and the star stays until it does |
| 28 Dec 2026 | 9,677 | | A very small round nozzle, and no ribbons any more: they looked ugly. What passes under a nozzle takes its ink along, and that is the whole rule. So a stream starts as a fine line with a round end and gets wider by itself where the fluid slows down. It is told in 38 lines, where the slit and its sheet took 57. The film of the landing keeps every gray of its fifteen shots, for the errors of a smaller file put knots into thin streams, and the page got 126,000 characters longer |
| 28 Dec 2026 | 9,675 | | A picture is exposed for one step at any rate, so in the iPad app a motion has half the blur that it had |
| 28 Dec 2026 | 8,892 | | Fewer features, and the rest said in fewer words, at his word. Seven charts that hardly anybody had opened, the card behind a held View key, a second set of generators for Time + Color, mirrors that half a funnel interrupts and the slider of the pace went, some 670 lines. Six passes over all that was left and ten readers took about 115 more, and a dozen ideas with them: cuts that were sewn twice, a clock in the exposure, two ways to say what a word of generators does, seven words for a reset of the camera where four do |
| 28 Dec 2026 | 8,903 | | Every picture that the screen lost is counted from the first of a motion on, and the star comes back where nobody sees the picture move |
| 28 Dec 2026 | 8,996 | | The nozzle of the Jets has a size, on a slider behind the key of the prints when it is held: from a very small one to the large ball of ink that all had until that morning. One function tells how large a nozzle is and when it is shut, and the ink of a film is laid anew while the pattern goes on, each picture thinly over the last one |
| 28 Dec 2026 | 8,998 | | Where time turns round the flow of the Jets has the friction of the full app, for with less of it there were too many swirls. One number |
| 28 Dec 2026 | 9,057 | | A nozzle of 1 is the view of that morning again, on every surface. One law lays the ink of a very small nozzle, of a soft ball and of all between them. The balls of a corner blow from the places that they had, so the film of a flow can begin again for other jets |
| 29 Dec 2026 | 9,204 | | A hand rolls the ball of Riemann's sphere, until the point where all is infinitely far is in front, and a link holds how it stands. That is one part of a pose and one word of a chart, some 30 lines. The other 115 are for that point: a picture of one repeat of the plane, from which all that is small there is read, so that every print has the mean light of its pattern around it. It stays where it is on the pattern when the view goes over a wall, and the marks go by the largest copies in sight. The two balls of a plane show as much of it as in the full app |
| 29 Dec 2026 | 9,233 | | Play rolls Riemann's ball, as in the full app, about an axis that stays in place on it. One function has the axis and the pace, and the step of Play a branch of nine lines. An angle says where the picture goes, on every view, which took no line |
| 29 Dec 2026 | 9,234 | | A path with a name takes the picture the way the full app does, where it had taken the view. How far a turn goes in a period is no longer measured, for its order says it |
| 29 Dec 2026 | 9,237 | | A rim without a corner takes Play round once in a period, from its jet to the next, and not twice |
| 29 Dec 2026 | 9,237 | | When nobody picked a way Play slides a plane along its shortest line, as in the full app. The ball over a plane had that rule, so it holds for both now, and the choice between them is gone |
| 29 Dec 2026 | 9,232 | | The Jets open with nozzles of 0.8 and not of 0.2. That is one number, and the state takes it from the usual settings of a link where it had one of its own. The picture that the landing plays from has another flow, that of large nozzles. They forgive the small errors of a lighter picture, so it has thirty shots and not fifteen and weighs less, and the whole page is 93,000 characters lighter. The mean of four places, which made its grays smooth, is gone |
| 29 Dec 2026 | 9,255 | | The pace of Play has its slider again, for he missed it the day after it went. One function makes the row of a slider for that and for the nozzles, and the keys for the exact paces stay under it |
| 29 Dec 2026 | 9,350 | | A pass for whoever opens a file for the first time, at his word. Play stands beside the camera, which knows nothing of it any more, the charts stand by geometry, and the Jets are nine plain modules where one function had eleven variables. A scene, a place, a path and a beat list what they hold, and what was worked out in several places is one function. A second set of jets for small nozzles, the softer picture on a slow graphics card, a queue for refused reports and slots for other solvers went, some 150 lines. The lists and the mends of some twenty faults that the clearer code showed took more than that |
| 29 Dec 2026 | 9,361 | | The eleven winds of the Jets are the layers of one texture, for a phone may refuse a shader that reads sixteen, and the report says when a card has refused a view |
| 29 Dec 2026 | 9,387 | | A jet beside a mirror and its image are one stream with small nozzles too, as in the full app. The jet knows the way to its mirror. A smaller nozzle gives its ink nearer to that and is a little longer along the jet, while the jet blows from where it did |

The limit is 10,000 lines since 22 December 2026, when Minimal Slow became Orbiflow Mini, a playground for simple code that takes a feature from the full Orbiflow now and then. `npm test` fails above it. The [audit and design budget](https://github.com/yaroslavvb/orbiflow/blob/8c6b1a60/minimal/SIZE.md#earlier-audit-and-design-budget) of the rewrite, which aimed at 15,000, are in the history of this file.
