# Motion Blur Lab

[Open it](https://yaroslavvb.github.io/orbiflow/motion-blur-lab/) · [on Spacesheep](https://spacesheep.dev/@yaroslavvb/motion-blur-lab)

Live Jets slide or spin under two kinds of motion blur at once, A and B. Find the blur that keeps them sharp while your eye tracks them and still leaves no ghosts, at 60 and at 120 fps.

## A first look

1. Follow a white dot. A and B meet at a line through the dots, so you see both beside each other. Tap the picture to swap them. A phone starts with A alone, and a tap shows B. **Both** is in its settings.
2. Press **Dot moves**, so that the dot stays, and pick **No blur**. Keep your eye on the dot: now the ghosts show.
3. Let the dot move again and press **Spin**. An eye can track one place of a wheel, and the others leave ghosts beside it. **Sharp where I look** is made for that.
4. Press **By hand** and drag the picture, or throw it.
5. **Find my numbers** asks for two presses at each of four speeds: when you see ghosts, and when they are gone. From then on **Just enough** goes by the line that your eyes set.

**Copy link** keeps everything. **Open in Orbiflow** shows the same blur at the same speed there, where Orbiflow has it.

## Settings to try

| When | Try |
| --- | --- |
| You track a slide | **No blur, crisp**. Blur has nothing to hide here and only costs sharpness |
| Your eye may let go | **Just enough, crisp** (on Lines without crisp) |
| The same with blur alone, as Orbiflow has it | **1 frame** at 120 fps. At 60 it is enough up to about 1,000 pixels a second on a laptop, 1,900 in a window of 3008 by 1692 and 600 on a phone, and beyond that **Just enough** adds a bit |
| A slide on ∗642, where some places go past your eye | **Sharp where I look**, crisp or not |
| Spokes, and you look at one place | **Sharp where I look**, crisp or not |
| Spokes, and you may look anywhere | **Halfway** at 120 fps. At 60 it is clean only up to about half a turn a second, and on ∗642 up to .4 |

All of them are about twice as sharp at 120 fps as at 60. The stars in the panel say the same for the speed that is set. The left one is for an eye that tracks, the right one for one that may rest as well.

## What each control does

| Control | What it changes |
| --- | --- |
| Blur | How long the blur is, 0 to 2 frames. 1 reaches from one frame to the next. Beyond that the two ends get soft |
| Crisp | Sharpens a frame beforehand by what the screen will take from an eye that tracks. On the Jets edges get 5 to 12% narrower at 100%, and up to 21% at 200%. They can get rims, and ghosts get stronger |
| Past the dot | How much of the dot's own motion is left out of the blur. At 100% only what moves past the dot is blurred, or past your finger when you drag |
| Gap | The blur stops this many pixels short of the next copy, so slow parts stay sharp |
| Sharp on top | How much of the sharp picture lies over the blur |
| The map | Speed across, blur up. Press anywhere to set both |
| Eye view | Stops, and shows what your eye adds up in a tenth of a second. Look at the dot there too: further out an eye sees less, and the table allows for that. With the dot at rest flicker is left out: 1 frame looks clean there at any rate, and what the table counts for it is flicker |

**More** has Gap, Sharp on top and the direction.

Keys: A, B and S for one side or both, D for the dot, E for Eye view, Space to play or stop, ← → for the speed and ↑ ↓ for the blur. A slider that you have just moved keeps the arrows until you press something else.

A wheel or a pinch over the picture changes the size of the pattern, and **Start over** sets it back.

## What to expect

A screen holds each frame until the next one. An eye that tracks goes on meanwhile, and that alone draws every edge out by most of the way from one frame to the next, whatever is drawn. For ∗632 on a laptop, at 1,400 pixels a second:

| | Edge, eye tracking | Ghosts, eye still |
| --- | --- | --- |
| 60 fps, no blur | 18.7 px | 110 |
| 60 fps, no blur but crisp | 17.8 px | 140 |
| 60 fps, 1 frame | 25.8 px | 10 |
| 60 fps, 2 frames | 30.6 px | 1 |
| 60 fps, just enough and crisp | 23.5 px | 8 |
| Orbiflow today | 27.2 px | 5 |
| 120 fps, no blur | 9.3 px | 53 |
| 120 fps, no blur but crisp | 8.9 px | 70 |
| 120 fps, 1 frame | 12.9 px | 2 |
| 120 fps, just enough and crisp | 10.7 px | 8 |

- **On such a slide an eye that tracks sees no ghosts at any blur.** Blur is there for the moments when it lets go.
- **120 fps halves the edge.** Nothing at 60 fps makes up for that.
- **At 60 fps 1 frame is enough** as long as the picture goes no more than about 18 pixels a frame. At 120 fps it always is.

The same pattern at half a turn a second, where the dot goes 890 pixels a second:

| | Edge at the dot | Ghosts, eye tracking | Ghosts, eye still |
| --- | --- | --- | --- |
| 60 fps, 1 frame | 16.3 px | 17 | 12 |
| 60 fps, 2 frames, as in Orbiflow today | 19.4 px | 12 | 2 |
| 60 fps, Halfway | 17.4 px | 9 | 7 |
| 60 fps, Sharp where I look | 11.8 px | 3 | 90 |
| 120 fps, 1 frame | 8.2 px | 5 | 3 |
| 120 fps, Halfway | 7.4 px | 1 | 8 |
| 120 fps, Sharp where I look | 5.9 px | 0 | 41 |

- **On a wheel the ghosts of an eye that tracks come from the far side of the hub**, which goes the other way. No blur of the usual kind hides them at 60 fps.
- **Blur by the motion past the eye does**, and the place you look at stays as sharp as without blur. But it is wrong for an eye that looks elsewhere.

The ghosts are in just-noticeable differences, and over 8 they are marked in red. How well an eye sees them is as in Orbiflow's own meter (`src/ghost-model.js`). How strong they are was read from pictures that the lab drew. For slides of ∗632 the numbers are within a fifth of those, but with Crisp the pictures have up to 1.4 times as much, and on Lines up to twice. For wheels and for ∗642 they are within a third or a half. Without any blur an eye that tracks on ∗642 gets two to three times what the table says. The ink moves all of them up and down by a third as it goes on. **Nobody's eye was asked**, which is what Find my numbers is for.

What people saw agrees where it was tried. Viewers of a photograph that slid by at 100 fps, each frame lit for only 2 ms, found a longer shutter blurrier when they tracked it and a shorter one full of ghosts when they did not. At most speeds no shutter hid both ([BBC WHP 328](https://downloads.bbc.co.uk/rd/pubs/whp/whp-pdf-files/WHP328.pdf)). Eyes keep up with a slide to some 60 to 100 degrees a second, if it stays in view for more than half a second. Round a circle at .4 turns a second an eye moves 12 to 16% too slowly, and small jumps keep it at the dot ([143 people](https://doi.org/10.3389/fneur.2017.00640)). The map is gray beyond 60 degrees a second, some 2,700 pixels, or .67 turns, and sooner in a small window, where a dot is gone in .6 s: on a phone from some 1,300. That blur past the eye looks better has been proposed more than once. The one study with viewers that was found measured only where they looked ([14 people](https://doi.org/10.1109/TVCG.2014.2377753)).

## 60 and 120 Hz

The page measures how often the browser calls it and says so in a corner. It makes a frame for each side when that side is due, so on a 120 Hz screen one side can run at 60 fps beside the other at 120. Compare the two there and not on two screens.

- **MacBook Pro with a mini-LED screen:** its pixels take 10 to 40 ms to change, and that hides half to nine tenths of what 120 fps gains. If they take 20, twice the frames narrow an edge by 13% and not by half. A frame of blur at 120 fps costs 4% there and not 38%, so on that screen blur is nearly free. An iPad Pro M4 or a phone shows more of the difference. The panel also has to be on ProMotion. In Low Power Mode it shows 60 while Chrome still calls 120 times, and no page there can tell. And things that move on a second screen can make macOS leave out frames.
- **Safari** holds pages to 60 as long as its feature flag "Prefer Page Rendering Updates near 60fps" is on. Turn that off for 120.
- **Chrome on an iPad** gives a new page 120, and only 60 once its tab was left. So the lab loads itself again when you come back ([unlock.js](unlock.js)). Inside Spacesheep's frame it always gets 60.
- **Chrome on Android** gives every second refresh of a 120 Hz screen, and all of them while a finger moves. By its source it also gives all of them in full screen, which was not tried.

If the graphics card cannot keep up, as with a window that fills a 6K screen, the lab lowers its resolution in up to three steps and says so ("70% size"). Press the counter to start again at the full size.

## How a frame is made

The Jets, the surfaces and the timing are those of [Orbiflow Mini](../mini/README.md). The lab adds the shutter. A steady motion is known in full, so [flow.js](flow.js) and [aim.js](aim.js) say where every place was at any moment, also as an eye sees it that has gone along. The card draws one sharp frame, larger than the window by as far as the blur reaches past its edges. For each pixel the shutter in [picture.js](picture.js) walks the way the pattern came through that one frame and takes the mean, up to 256 moments in two passes.

In a steady motion a frame is made for the middle of the time that it will stand, so A and B lie on top of each other at any two rates. Under a hand nobody knows what comes next. There the blur trails, and ends where the pattern is now. A longer one lies further behind, so with two lengths the shapes do not meet at the line between A and B.

**Orbiflow today** is the rule of [src/exposure.js](../src/exposure.js) itself, at 60 fps: 1 frame of blur up to 12 pixels a frame and 2 frames from 24, in a window whose shorter side is 864 pixels, and at more in a larger one. It goes by the fastest place of the picture, and of the last step of a hand by what went the same way. One thing differs. When a hand stops, Orbiflow lets its last blur fade over two more frames, and here the next frame is sharp.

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

- **A trail that fades out to one side.** It never cancels the copies. To leave as few ghosts as 1 frame, its edge would be at least twice as wide.
- **Dark frames in between.** At 60 fps with every second refresh dark, a 120 Hz screen gives the edge of 120 fps without blur, but at half the light, and it flickers.

## Build and check

```sh
node --test blur-lab/test/*.test.js     # the rules, without a browser
node blur-lab/check/frames.mjs          # every shutter against the mean of hundreds of sharp frames
node blur-lab/check/frames.mjs --ghosts # the ghosts that the panel tells of against those in drawn frames
node blur-lab/check/frames.mjs --cost   # what each shutter costs the graphics card here
node blur-lab/build.mjs                 # docs/motion-blur-lab/index.html
node blur-lab/check/walk.mjs            # through the built page, by hand and by keys, on a made-up screen
```

The page is one file. It reports nothing, and asks for nothing but the service worker of Orbiflow, in Chrome, Firefox or Edge on an iPad or iPhone alone.
