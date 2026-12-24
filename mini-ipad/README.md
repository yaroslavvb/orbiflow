# Orbiflow Mini for iPad

[Orbiflow Mini](../mini/README.md) as an app of its own, at 120 pictures a second. It is Mini's page, built into the app, in one full-screen web view. Nothing is loaded from the network.

```sh
node ipad.mjs                          # build, sign, install on the iPad on the cable, open
node ipad.mjs --keep --probe probes/rate.js     # measure the app that is there
```

It needs Xcode with an Apple account signed in, and an iPad (iPadOS 17 or later) in developer mode with its screen unlocked. The script finds the iPad and the signing team itself, and no id of either stands in this folder. An app signed by a free account runs for seven days, one signed by a paid account for a year.

## Why it is an app

Safari and every web view give a page 60 pictures a second. WebKit has a switch for that, `PreferPageRenderingUpdatesNear60FPSEnabled`. A page cannot turn it, but an app can for its own web view, through a private call. So the app cannot go to the App Store as it is. On a screen of 60 Hz the same switch halves the rate to 30, so [App.swift](App/App.swift) turns it only where the screen can do more.

The app opens the page as `orbiflow-mini://app/?hz=120`. Mini reads `hz` in [clock.js](../mini/clock.js) and gives each refresh a picture of a 120th of a second. A page on the web has no `hz` and stays at 60.

## What a picture may cost

8.3 ms, on 2752 × 2064 pixels. At 120 a second, Mini does four things differently:

- The flow of the Jets still takes steps of a 120th of a second, one to a picture and not two. While the picture moves by hand, the ink takes every second one.
- An exposure has at most three instants, one for every ten pixels.
- When a picture moves more than 20 pixels, all passes but the last draw at 0.7 of the size. The brightness and the width of the lines stay as they are. A build that did so at every speed was seen to ghost, so slower pictures keep the full size, and so does a screen with one pixel to a point.
- The first picture also draws once into every sheet that a moving one needs. The first touch had waited up to 50 ms for that.

`gl.invalidateFramebuffer` looks like a help and made WebKit four times slower.

## Telemetry

The app reports like the published pages, as `orbiflow-mini` with the host `ipad-app`, to the same collector. The report of a visit leaves when the app goes to the background.

A run with `--probe` sends nothing: the app answers the report itself and prints it. The database holds what people did.

## Probes

| Script | What it says |
| --- | --- |
| [rate.js](probes/rate.js) | The pictures in a second at rest and under a drag |
| [sweep.js](probes/sweep.js) | 14 views at three speeds: rate, longest wait and skips. `--link part=2` for the second half |
| [telemetry.js](probes/telemetry.js) | The report that a visit would send |
| [finger.js](probes/finger.js) | Records what a real finger did to the rate |

The first three move the picture with made-up touches. A finger of a person has more to it, so ask one.

`HZ=120 DPR=2 node test/mini-exposure.browser.mjs`, from the root of the repository, compares a moving picture at this rate and density with sharp ones along its way. Run it after a change of the blur.

Tried on an iPad Pro with M4. No other iPad was tried.
