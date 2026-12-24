# Motion Blur Lab

[Open it](https://yaroslavvb.github.io/orbiflow/motion-blur-lab/) · [on Spacesheep](https://spacesheep.dev/@yaroslavvb/motion-blur-lab)

Live Jets slide or spin under two kinds of motion blur at once, A and B. Find the blur that keeps them sharp for an eye that tracks them and still leaves no ghosts, on a screen of 60 or 120 Hz.

## A first look

1. Follow a white dot. A and B meet at a line through the dots, so the eye has both beside each other. Tap the picture to swap them.
2. Press **Dot stays** and keep your eye on the dot. Now the ghosts show.
3. Press **Spin**. An eye can track one place of a wheel, and the others leave ghosts beside it.
4. **Find my numbers** asks for two presses at each of four speeds: when you see ghosts and when they are gone. **Just enough** then goes by your eyes and not by a model.
5. **Copy link** keeps everything. **Open in Orbiflow** shows the same blur there, where Orbiflow has it.

| Control | What it changes |
| --- | --- |
| Blur | How far back a frame is blurred, 0 to 2 frames. 1 reaches from the last frame to this one. Beyond that the two ends get softer, and a frame's ink fades into its neighbors |
| Gap | The blur stops this many pixels short of the next copy. Slow parts stay sharp |
| Past the dot | How much of the dot's own motion is left out of the blur. At 100% only what moves past the dot is blurred, or past your finger when you drag |
| Crisp | Sharpens the blur beforehand by what the screen will take from an eye that tracks |
| Sharp on top | How much of the sharp picture lies over the blur |
| The map | Speed across, blur up. Press anywhere to set both. The dashed line is Orbiflow's rule, the others are just enough for A and for B |
| Eye view | Stops, and shows what the eye adds up over a tenth of a second |

## What to expect

A screen holds each frame until the next one. An eye that tracks goes on meanwhile, and that alone draws every edge out by most of a step, whatever is drawn. A step is the way from one frame to the next. For a slide of 1,200 pixels a second:

| | Edge, eyes tracking | Ghosts, eyes still |
| --- | --- | --- |
| 60 fps, no blur | 16 px | 65 |
| 60 fps, 1 frame | 22 px | 6 |
| 60 fps, 2 frames | 26 px | 1 |
| 60 fps, 2 frames, crisp | 23 px | 2 |
| 120 fps, no blur | 8 px | 21 |
| 120 fps, 1 frame | 11 px | 1 |

- **On a slide an eye that tracks sees no ghosts at any blur.** Blur only costs it sharpness. It is there for the moments when the eye lets go.
- **120 fps halves the edge**, and no blur at 60 fps makes up for that. With one frame of blur its ghosts stay faint at every speed.
- **At 60 fps one frame is enough** up to about 22 pixels a frame, which is 1,300 pixels a second. Faster than that the ends have to get soft.
- **On a wheel, blur by the motion past the eye.** At 1,200 pixels a second and 60 fps the usual two frames leave ghosts of 25 beside the tracked place, and draw its edge out to 26 pixels. The same two frames of only what goes past the dot leave 1.5, and the edge stays at 16. The catch: it is wrong for an eye that looks elsewhere.

The ghosts are in just-noticeable differences by the model of Orbiflow's own meter (`src/ghost-model.js`), where 8 and more are called strong. **Nobody's eye was asked.** The widths are those of a screen whose pixels change at once. Those of a MacBook Pro take 10 to 40 ms, which hides a part of what 120 fps gains there. An iPad Pro M4 or a Pixel shows more of it.

What people have seen agrees where it was tried. Viewers of a fast camera pan found a longer shutter blurrier when they tracked it and a shorter one full of ghosts when they did not, and no shutter hid both ([BBC WHP 328](https://downloads.bbc.co.uk/rd/pubs/whp/whp-pdf-files/WHP328.pdf)). Eyes keep up with a slide to about 60 degrees a second, some 2,700 pixels, and round a circle to about one turn a second. The map is gray beyond that.

## 60 and 120 Hz

The page measures how often the browser calls it and says so at the top. It makes a frame for each side when that side is due, so on a 120 Hz screen one side can run at 60 fps beside the other at 120. Compare the two there and not on two screens.

- **MacBook Pro:** the panel has to be on ProMotion. In Low Power Mode it shows 60 while Chrome still calls 120 times, and no page can tell. Things that move on a second screen make macOS leave out frames as well.
- **Safari** holds pages to 60. A feature flag, "Prefer Page Rendering Updates near 60fps", turns that off.
- **Chrome on an iPad** gives 120 only to a page of its own that was loaded in a special way ([unlock.js](unlock.js)), and never inside Spacesheep's frame.
- **Chrome on Android** gives every second refresh, but all of them while a finger moves.

If the graphics card cannot keep up, as with a window that fills a 6K screen, the lab lowers its resolution in up to three steps and says so ("70% size"). Press the counter at the top to start again at the full size.

## How a frame is made

The Jets, the surfaces and the timing are those of [Orbiflow Mini](../mini/README.md). The lab adds the shutter. A steady motion is a flow, so [flow.js](flow.js) knows exactly where every place was at any moment, also seen from an eye that goes along. The card draws one sharp frame, larger than the window by as far as the blur reaches past its edges. For each pixel the shutter in [picture.js](picture.js) walks the way the pattern came through that one frame and takes the mean, up to 256 moments in two passes. In a steady motion a frame is made for the middle of the time that it will stand, so A and B lie on top of each other at any two rates.

| File | What it does |
| --- | --- |
| [main.js](main.js) | Joins the state, its address, the picture and the panel |
| [settings.js](settings.js) | Every choice, the presets and the address |
| [flow.js](flow.js) | Motions of the plane and of the hyperbolic disc, and the flow past an eye |
| [shutter.js](shutter.js), [aim.js](aim.js) | What a shutter is, and how it is set for a motion |
| [picture.js](picture.js) | The sharp frame, the shutter, the crisp pass and the board that both sides share |
| [stage.js](stage.js) | The live picture: motion, dots, the hand, which side is due, skips |
| [motion.js](motion.js), [hand.js](hand.js), [pacing.js](pacing.js), [governor.js](governor.js) | Its parts: the ways the pattern goes, the gestures, the refreshes, the resolution |
| [eye.js](eye.js), [predict.js](predict.js) | The model of an eye, and what it says of a side |
| [retina.js](retina.js) | Eye view |
| [finder.js](finder.js) | Find my numbers |
| [panel.js](panel.js), [pad.js](pad.js), [style.css](style.css) | The controls and the map |
| [sixty.js](sixty.js), [notes.js](notes.js), [unlock.js](unlock.js) | Why a screen gives 60, what it has given before, and 120 Hz in Chrome on an iPad |

## Build and check

```sh
node --test blur-lab/test/*.test.js     # the rules, without a browser
node blur-lab/check/frames.mjs           # every shutter against the mean of hundreds of sharp frames
node blur-lab/check/frames.mjs --cost    # what each costs the graphics card here
node blur-lab/build.mjs                 # docs/motion-blur-lab/index.html
```

The page is one file. It asks nobody for anything, and reports nothing.
