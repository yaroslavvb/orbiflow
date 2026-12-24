# Motion Blur Lab

[Open it](https://yaroslavvb.github.io/orbiflow/motion-blur-lab/) · [on Spacesheep](https://spacesheep.dev/@yaroslavvb/motion-blur-lab)

Live Jets slide or spin under two kinds of motion blur at once, A and B. Find the blur that keeps them sharp while your eye tracks them and still leaves no ghosts, at 60 and at 120 fps.

## A first look

1. Follow a white dot. A and B meet at a line through the dots, so you see both beside each other. Tap the picture to swap them.
2. Press **Dot stays** and keep your eye on the dot. Now the ghosts show.
3. Press **Spin**. An eye can track one place of a wheel, and the others leave ghosts beside it. **Sharp where I look** is made for that.
4. Press **By hand** and drag the picture, or throw it.
5. **Find my numbers** asks for two presses at each of four speeds: when you see ghosts, and when they are gone. From then on **Just enough** goes by your eyes and not by a model.

**Copy link** keeps everything. **Open in Orbiflow** shows the same blur, speed and size there, where Orbiflow has it.

## Settings to try

| When | Try |
| --- | --- |
| You track a slide | 120 fps, **No blur** or **No blur, crisp**. Blur has nothing to hide here and only costs sharpness |
| Your eye may let go | 120 fps, **Just enough, crisp** |
| The screen has only 60 | **1 frame** up to 1,700 pixels a second. Faster than that **Just enough, crisp** |
| Spokes, and you look at one place | **Sharp where I look** |
| Spokes, and you may look anywhere | 120 fps, **Halfway** |

The stars in the panel say the same for the speed that is set. The left one is for an eye that tracks, the right one for one that may rest as well.

## What each control does

| Control | What it changes |
| --- | --- |
| Blur | How far back a frame is blurred, 0 to 2 frames. 1 reaches to the last frame. Beyond that the two ends get soft |
| Crisp | Sharpens a frame beforehand by what the screen will take from an eye that tracks. Edges can get rims |
| Past the dot | How much of the dot's own motion is left out of the blur. At 100% only what moves past the dot is blurred, or past your finger when you drag |
| Gap | The blur stops this many pixels short of the next copy, so slow parts stay sharp |
| Sharp on top | How much of the sharp picture lies over the blur |
| The map | Speed across, blur up. Press anywhere to set both |
| Eye view | Stops, and shows what your eye adds up in a tenth of a second |

Keys: A, B and S for one side or both, D for the dot, E for Eye view, Space to play or stop, ← → for the speed and ↑ ↓ for the blur.

## What to expect

A screen holds each frame until the next one. An eye that tracks goes on meanwhile, and that alone draws every edge out by most of the way from one frame to the next, whatever is drawn. For a slide of 1,400 pixels a second:

| | Edge, eye tracking | Ghosts, eye still |
| --- | --- | --- |
| 60 fps, no blur | 19 px | 74 |
| 60 fps, 1 frame | 26 px | 7 |
| 60 fps, 2 frames | 31 px | 1 |
| 60 fps, just enough and crisp | 23 px | 8 |
| Orbiflow today | 27 px | 4 |
| 120 fps, no blur | 9 px | 27 |
| 120 fps, no blur but crisp | 8 px | 55 |
| 120 fps, 1 frame | 13 px | 1 |
| 120 fps, just enough and crisp | 10 px | 8 |

- **On a slide an eye that tracks sees no ghosts at any blur.** Blur is there for the moments when it lets go.
- **120 fps halves the edge.** Nothing at 60 fps makes up for that.
- **At 60 fps 1 frame is enough** as long as the picture goes no more than 29 pixels a frame.

Half a turn a second, where the dot goes 890 pixels a second on a laptop:

| | Edge at the dot | Ghosts, eye tracking | Ghosts, eye still |
| --- | --- | --- | --- |
| 60 fps, 1 frame | 16 px | 15 | 7 |
| 60 fps, 2 frames, as in Orbiflow today | 19 px | 9 | 1 |
| 60 fps, Halfway | 16 px | 5 | 8 |
| 60 fps, Sharp where I look | 12 px | 1 | 52 |
| 120 fps, 1 frame | 8 px | 3 | 1 |
| 120 fps, Halfway | 6 px | 0 | 8 |
| 120 fps, Sharp where I look | 6 px | 0 | 17 |

- **On a wheel the ghosts of an eye that tracks come from the far side of the hub**, which goes the other way. No blur of the usual kind hides them at 60 fps.
- **Blur by the motion past the eye does**, and the place you look at stays as sharp as without blur. But it is wrong for an eye that looks elsewhere.

The ghosts are in just-noticeable differences, by the model of Orbiflow's own meter (`src/ghost-model.js`). Over 8 they are marked in red. **Nobody's eye was asked**, which is what Find my numbers is for.

What people saw agrees where it was tried. Viewers of a fast camera pan found a longer shutter blurrier when they tracked it and a shorter one full of ghosts when they did not, and no shutter hid both ([BBC WHP 328](https://downloads.bbc.co.uk/rd/pubs/whp/whp-pdf-files/WHP328.pdf)). Eyes keep up with a slide to about 60 degrees a second, some 2,700 pixels, if it stays in view for more than half a second. Round a circle nobody has tried more than two thirds of a turn a second. The map is gray beyond these. That blur past the eye looks better has been proposed more than once, and no test with viewers was found.

## 60 and 120 Hz

The page measures how often the browser calls it and says so at the top. It makes a frame for each side when that side is due, so on a 120 Hz screen one side can run at 60 fps beside the other at 120. Compare the two there and not on two screens.

- **MacBook Pro:** its pixels take 10 to 40 ms to change, and that hides most of what 120 fps gains. If they take 20, twice the frames narrow an edge by 13% and not by half. A frame of blur at 120 fps costs 4% there and not 38%, so on that screen blur is nearly free. An iPad Pro M4 or a phone shows more of the difference. The panel also has to be on ProMotion. In Low Power Mode it shows 60 while Chrome still calls 120 times, and no page can tell. And things that move on a second screen make macOS leave out frames.
- **Safari** holds pages to 60. A feature flag, "Prefer Page Rendering Updates near 60fps", turns that off.
- **Chrome on an iPad** gives 120 only to a page of its own that was loaded in a special way ([unlock.js](unlock.js)), and never inside Spacesheep's frame.
- **Chrome on Android** gives every second refresh, and all of them in full screen or while a finger moves.

If the graphics card cannot keep up, as with a window that fills a 6K screen, the lab lowers its resolution in up to three steps and says so ("70% size"). Press the counter at the top to start again at the full size.

## How a frame is made

The Jets, the surfaces and the timing are those of [Orbiflow Mini](../mini/README.md). The lab adds the shutter. A steady motion is known in full, so [flow.js](flow.js) and [aim.js](aim.js) say where every place was at any moment, also as an eye sees it that has gone along. The card draws one sharp frame, larger than the window by as far as the blur reaches past its edges. For each pixel the shutter in [picture.js](picture.js) walks the way the pattern came through that one frame and takes the mean, up to 256 moments in two passes.

In a steady motion a frame is made for the middle of the time that it will stand, so A and B lie on top of each other at any two rates. Under a hand nobody knows what comes next. There the blur trails, and ends where the pattern is now.

**Orbiflow today** is the rule of [src/exposure.js](../src/exposure.js) itself, at 60 fps: 1 frame of blur up to 12 pixels a frame and 2 frames from 24, in a window 864 pixels high, and at more in a larger one. It goes by the fastest place of the picture, and of the last step of a hand by what went the same way. One thing differs. When a hand stops, Orbiflow lets its last blur fade over two more frames, and here the next frame is sharp.

| File | What it does |
| --- | --- |
| [main.js](main.js) | Joins the state, its address, the picture and the panel |
| [settings.js](settings.js), [words.js](words.js) | Every choice, the methods and the address, and how they are put into words |
| [flow.js](flow.js) | Motions of the plane and of the hyperbolic disc, and the flow past an eye |
| [shutter.js](shutter.js), [aim.js](aim.js) | What a shutter is, and how it is set for a motion |
| [picture.js](picture.js) | The sharp frame, the shutter, the crisp pass and the board that both sides share |
| [stage.js](stage.js) | The live picture: motion, dots, the hand, which side is due, skips |
| [motion.js](motion.js), [hand.js](hand.js), [pacing.js](pacing.js), [governor.js](governor.js) | Its parts: the ways the pattern goes, the gestures, the refreshes, the resolution |
| [eye.js](eye.js), [predict.js](predict.js) | The model of an eye, and what it says of a side |
| [numbers.js](numbers.js), [desk.js](desk.js) | Which of those numbers are wanted, and how they are worked out between the frames |
| [retina.js](retina.js), [finder.js](finder.js) | Eye view, and Find my numbers |
| [panel.js](panel.js), [pad.js](pad.js), [bar.js](bar.js), [keyboard.js](keyboard.js), [parts.js](parts.js), [style.css](style.css) | The panel and its map, what stands on the picture, the keyboard |
| [sixty.js](sixty.js), [notes.js](notes.js), [unlock.js](unlock.js) | Why a screen gives 60, what it has given before, and 120 Hz in Chrome on an iPad |

## What was left out

- **A trail that fades out to one side.** It never cancels the copies. To leave as few ghosts as 1 frame at 1,400 pixels a second, its edge would be three times as wide.
- **Dark frames in between.** At 60 fps with every second refresh dark, a 120 Hz screen gives the edge of 120 fps without blur, but at half the light, and it flickers.

## Build and check

```sh
node --test blur-lab/test/*.test.js     # the rules, without a browser
node blur-lab/check/frames.mjs          # every shutter against the mean of hundreds of sharp frames
node blur-lab/check/frames.mjs --cost   # what each costs the graphics card here
node blur-lab/build.mjs                 # docs/motion-blur-lab/index.html
```

The page is one file. It asks nobody for anything, and reports nothing.
