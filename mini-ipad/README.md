# Orbiflow Mini for iPad

[Orbiflow Mini](../mini/README.md) as an app of its own, at 120 pictures a second. It is Mini's page, built into the app, in one full-screen web view. Nothing is loaded from the network.

```sh
node ipad.mjs                          # build, sign, install on the iPad, open
node ipad.mjs --keep --probe probes/rate.js     # measure the app that is there
```

It needs Xcode with an Apple account signed in, and an iPad (iPadOS 17 or later) in developer mode with its screen unlocked. The iPad can be on the cable or, once Xcode knows it, in the same network. The script finds the iPad and the signing team itself, and no id of either stands in this folder. An app signed by a free account runs for seven days, one signed by a paid account for a year.

## Why it is an app

Safari and every web view give a page 60 pictures a second. WebKit has a switch for that, `PreferPageRenderingUpdatesNear60FPSEnabled`. A page cannot turn it, but an app can for its own web view, through a private call. So the app cannot go to the App Store as it is. On a screen of 60 Hz the same switch halves the rate to 30, so [App.swift](App/App.swift) turns it only where the screen can do more.

The app opens the page as `orbiflow-mini://app/?hz=120`. Mini reads `hz` in [clock.js](../mini/clock.js) and gives each refresh a picture of a 120th of a second. A page on the web has no `hz` and stays at 60.

## Fingers, a trackpad and a keyboard

The hand is Mini's own, and [it feels as in the full app](../mini/README.md#how-a-picture-moves). The shell adds what WebKit keeps from a page:

- Two fingers that slide on a trackpad reach the page only while the scroll view of the web view may scroll. There is nowhere to scroll to.
- A Mac sends momentum after such a slide. An iPad sends none, and a page does not hear when the fingers leave the trackpad. So the app tells it with a `slideend`, and the picture runs on as after a finger on the glass. A `slidestart` stops it, when they rest there again.
- Two fingers that part or turn on a trackpad are no touches, and no page on an iPad hears of them. The app does, and tells the page with the `gesturestart`, `gesturechange` and `gestureend` of Safari on a Mac.
- The keys of a keyboard go to the page from the start. Else they would wait for the first touch.

## What a picture may cost

8.3 ms, on 2752 × 2064 pixels, and the compositor of the iPad needs half a millisecond of that. At 120 a second, Mini does these things differently:

- A picture is drawn right after the frame and not in it, as [timing.js](../mini/timing.js) says. Inside the frame it comes too late for the next refresh again and again.
- The flow of the Jets still takes steps of a 120th of a second, one to a picture and not two. While the picture moves by hand, the ink takes every second one.
- When a picture moves more than 25 pixels, all passes but the last draw at 0.7 of the size. The brightness and the width of the lines stay as they are. A build that did so at every speed was seen to ghost, so slower pictures keep the full size, and so does a screen with one pixel to a point.
- The canvas has an alpha that nobody needs. Without one WebKit goes over every picture once more to fill it in, which takes a tenth of the time.
- The first picture also draws once into every sheet that a moving one needs. The first touch had waited up to 50 ms for that.

A pinch is the hardest. The ink gets a new sheet each time that the picture has grown by a third, and one picture makes only one of its four textures. The line with the skips stands on a layer of its own, or the whole toolbar is painted again with each of them.

`gl.invalidateFramebuffer` looks like a help and made WebKit four times slower.

## What the screen shows

The app counts the pictures that it knows to be late. WebKit has no timer for the graphics chip, so it cannot know them all: a build that counted none lost up to 24 refreshes in a second. Instruments sees what the screen of the iPad shows. [screen.mjs](screen.mjs) records that, over the network too, and counts the refreshes that got no new picture.

```sh
node screen.mjs                               # while a finger moves the picture
node screen.mjs --probe probes/pinch.js       # two made-up fingers, the hardest for the chip
```

Run the second one after every change of a shader. A `fineness` under 1 in what it says means that the chip could not keep up and [got fewer pixels](../mini/README.md#how-a-picture-moves), so the count is that of a softer picture. A `break` out of a loop of four had passed all checks in a browser, and cost 27 to 54 refreshes in eight seconds here. On 24 December 2026 the pinch missed 2 to 15 of the 1,200 refreshes in ten seconds, five at the median of thirteen recordings, with the chip busy for 66 to 85 % of the time (`*642` with flowing Jets).

## Telemetry

The app reports like the published pages, as `orbiflow-mini` with the host `ipad-app`, to the same collector. The report of a visit leaves when the app goes to the background.

A run with `--probe` sends nothing: the app answers the report itself and prints it. The database holds what people did.

## Probes

| Script | What it says |
| --- | --- |
| [rate.js](probes/rate.js) | The pictures in a second at rest and under a drag |
| [sweep.js](probes/sweep.js) | 14 views at three speeds: rate, longest wait and skips. `--link part=2` for the second half |
| [telemetry.js](probes/telemetry.js) | The report that a visit would send |
| [speeds.js](probes/speeds.js) | One finger at fourteen speeds, and three flicks: the blur, the time in the script and the skips of each |
| [pinch.js](probes/pinch.js) | Two fingers that part and close for eight seconds |
| [finger.js](probes/finger.js) | Records what a real finger did to the rate |

All but the last move the picture with made-up touches. A finger of a person has more to it, so ask one.

`HZ=120 DPR=2 node test/mini-exposure.browser.mjs`, from the root of the repository, compares a moving picture at this rate and density with sharp ones along its way. Run it after a change of the blur.

Tried on an iPad Pro with M4. No other iPad was tried.
