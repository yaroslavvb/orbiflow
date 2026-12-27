# Zooming into Riemann's sphere without end: the design

> Steps 1 to 4 of section 7 were built in the night after it was written, and went live on Sun 27 Dec 2026 (`REQUESTS.md`, n-1218-100234): one zooms in to 10¹⁰ times. Steps 5 and 6 are open (`QUEUE.md`, item 39). What follows is the plan as it stood before them, so "today" is build `493290e`.

For the builder. His notes: Fri 18 Dec 2026, 10:02, and Mon 21 Dec, 12:50 (`n-1218-100234`): *"The infinite zoom should be point-dependent, so on the Riemann sphere I should be able to keep zooming in infinitely. But on a flat wallpaper group, it doesn't make sense to zoom beyond a certain point, so establish reasonable limits."* This is parts 2 to 5 of `QUEUE.md`, item 39. Worked out on main `f5e2ded5` in the night of 26 Dec 2026. Nothing in `src/` was changed. Every number below was measured by a program that is named beside it (section 13), and what was not measured is in section 12.

Contents: 0 in short, 1 the geometry, 2 where the numbers go wrong today, 3 the way without an end, 4 what was proven, 5 the painters one by one, 6 the page's own questions to the chart, 7 the steps in their order, 8 the address and the other parts of the page, 9 what he sees and the one question, 10 the checks, 11 what can go wrong, 12 what is not proven, 13 the programs.

## 0. In short

- **Today** every painter makes of a pixel a point of the unit ball, turns it by the ball's matrix, and divides two numbers that are both almost nothing near infinity. With a card's 24 bits that is 0.04 of a device px off at 1,000 times, 0.5 at 10⁴, 50 at 10⁶, and from 10⁷ on the picture is lost.
- **The design** tells a picture from one of its own pixels, the *anchor* (its middle, as a rule). A pixel's place on the ball's tangent there is a number `s` of two parts, in px, and the plane's place is

      w = w0 + a s / (1 - b s)

  Exactly, at every zoom, for a stereographic picture of a ball is a Möbius map and this is one less its value at the anchor. `a` says how the plane goes there (units to a px, and which way), `1/b` where infinity stands (px from the anchor), and `w0` is the pattern's phase, worked out in doubles on the CPU and folded there into the painter's own cell. None of `s`, `a`, `b` is the difference of two large numbers, at any zoom.
- **There is no second mode and no seam.** The new function is as good as today's at 0.35 to 8 times (0.0014 device px at the worst), so it simply takes today's place at every zoom. Nothing is switched, so nothing can leap.
- **Two cameras, one after the other.** With the page's present state (the turn as nine doubles, `zoom`, `pan`) the pictures are right to 10¹⁰ times. With the record itself as the state, stepped by exact local rules, to 10²⁸⁰ and a bit, which no hand reaches (4,600 notches of a wheel).
- **Six steps**, each shippable with the page whole: the module; the painters one by one; the page's own questions; the end raised to 10¹⁰; the camera without an end; meters and sweeps.

| zoom | 1 | 100 | 10³ | 10⁴ | 10⁶ | 10⁹ | 10¹² | 10²⁰ to 10²⁸⁰ |
|---|---|---|---|---|---|---|---|---|
| today, device px off at the worst | 0.0002 | 0.006 | 0.04 | 0.56 | 56, or lost | lost | lost | |
| the design, page's present state | 0.0007 | 0.0003 | 0.0004 | 0.0004 | 0.0003 | 0.0003 | 0.095 | |
| the design, camera without an end | the same | | | | 0.0003 | 0.0003 | 0.0003 | 0.0003 |

(`442` at his laptop's size, 1705×1082 at 2 device px to a css px; the worst of all eight painters that draw there, near and far side of infinity, cells of 60 and 1082 css px. "Lost": off by a quarter of a cell or more.)

## 1. The geometry

**The names.** W×H is the picture, css px. `R` is the ball's radius there, `Rpx = 0.47·min(W, H)·Z` (508.54·Z on his laptop), Z the zoom. (cx, cy) is its middle, from `pan`, which is told in the radius at zoom 1. `M` is the ball's turn by rows (`riemannView`, `ball=`), `S` the stereographic radius (`stereoR = 2.1 / cellScale`, 2.1 on `2222`, 2.97 on `442`).

**What a pixel (x, y) sees.** u = ((x − cx)/R, (cy − y)/R), the point of the ball p = (u, √(1 − |u|²)), on the pattern's own ball q = Mᵀp, and in the plane

    w = S (qx + i qy) / (1 + qz)          infinity: q = (0, 0, −1), on the screen at (cx − R·M[2], cy + R·M[5]), facing us where M[8] < 0

By infinity itself the inverse is the good coordinate: η = S/w = (qx − i qy)/(1 − qz), whose divisor is 2 there.

**How large a cell is.** One unit of the plane is 2R/(S(1 + |w|²/S²)) px of the ball. At the angle d from infinity |w| = S·cot(d/2), so a unit is (2R/S)·sin²(d/2) px, and a piece of the surface (area 2, `AREA`) seen from straight above is

    cell(Z, d) = 2√2·R·sin²(d/2)/S  ≈  R d² / (√2 S)                (on his laptop, 2222:  171·Z·d² css px)

It grows with the zoom, and with the *square* of the way from infinity.

**How far one can go.** Until a cell is as high as the picture: `Z_end = 6.3/d²` on his laptop, or by the place's distance D₀ from infinity in px at zoom 1, `Z_end = 1.63·10⁶ / D₀²`. Ten times nearer to infinity is a hundred times farther in, and at infinity itself there is no end. (`limits.mjs`, `2222`; the end that is live is right up to its 1,000.)

| px from infinity, at zoom 1 | 300 | 174 | 40 | 10 | 4 | 1 | 0.1 | 0.01 | 0.0001 |
|---|---|---|---|---|---|---|---|---|---|
| the end, his laptop | 17 | 53 | 1,020 | 1.6·10⁴ | 1.0·10⁵ | 1.6·10⁶ | 1.6·10⁸ | 1.6·10¹⁰ | 1.6·10¹⁴ |
| iPad | 11 | 36 | 700 | 1.1·10⁴ | 7·10⁴ | 1.1·10⁶ | 1.1·10⁸ | 1.1·10¹⁰ | 1.1·10¹⁴ |
| phone | 8 | 8 | 150 | 2,400 | 1.5·10⁴ | 2.4·10⁵ | 2.4·10⁷ | 2.4·10⁹ | 2.4·10¹³ |
| notches of a wheel to it | 20 | 28 | 49 | 69 | 82 | 102 | 135 | 168 | 234 |

**Where the picture is one even tone.** With infinity in the middle a cell r px from there is r²/(√2·S·R) px, so what is under a pixel or two lies within 46·√Z px of infinity: 46 at 1, 131 at 8, 462 at 100, 654 at 200, 1,461 at 1,000. It fills his laptop's picture from 478 times on (`o`: 341). No zoom about infinity itself ever brings a cell back. A zoom about a place *beside* it does: from a picture at Z with infinity in its middle, a place 500 px aside has cells of 4 px at about 0.024·Z² times and one as high as the picture at 6.5·Z² (from 100: 242 and 65,000).

**What a picture deep in looks like.** Infinity then stands D = √(cell·√2·S·R) px away: 4·10⁴ px at 1,000 times with a cell as high as the picture, 1.3·10⁶ at 10⁶. A cell's size goes across the picture as |1 − b s|², by about 2W/D: 8 % at 1,000 and 0.3 % at 10⁶. So past a thousand times it is the flat plane to the eye, at any depth.

## 2. Where the numbers go wrong today

The painters' own texts, run in plain Node with every operation rounded to 24 bits (`test/_glsl-card.js`), against the same pixels worked out to 190 decimal places from the page's doubles. Device px.

**At rest** (`today.mjs`; all eight are alike, because all have the same three lines): the folding painter, the fluid at rest, its one pass, its sheet, its flow for the shock filter, the Ripples, the Clocks' ball, Draw's cell.

| zoom | 1 | 100 | 10³ | 10⁴ | 10⁶ | 10⁹, 10¹² |
|---|---|---|---|---|---|---|
| near side of infinity, the best and the worst painter | 0.0001 | 0.003 to 0.005 | 0.029 to 0.042 | 0.33 to 0.56 | 30 to 56 | lost |
| far side | 0.0001 to 0.0002 | 0.005 to 0.006 | 0.033 to 0.043 | 0.37 to 0.47 | 38 to 52, or lost | lost |

**In motion** (`shutters.mjs`: a hand takes the ball 24 css px in the frame; where each moment is read, against where that spot truly stood):

| zoom | 1 | 100 | 10³ | 10⁴ | 10⁶ | 10⁹, 10¹² |
|---|---|---|---|---|---|---|
| the atlas prints' shutter (`FLOW_ECHART_FS`) | 0.0002 | 0.0002 | 0.0002 | 0.0003 | 0.0002 | 42: told no motion at all |
| the Ripples' (`BLUR_E`) | 0.119 | 0.006 | 0.08 | 0.60 | 68 | no moment is read |
| the fluid's sheet (`E_RIEM_READ_FS`) | 0.0003 | 0.004 | 0.06 | 0.43 | 76 | no moment is read |
| the fluid's one pass (`E_CHART_SHUT_FS`) | 0.119 | 0.004 | 0.038 | 0.35 | 40 | lost |

(0.119 at 1 is no rounding: those two go along the chord of the turn, not its arc.)

**Why.** Three places, each the difference of large numbers: `(pos.x - uCenter.x) / uRpx`, where both are as large as the ball (5·10⁵ px at 1,000, and a float's last digit is then 0.03 px); `uRiemannT * p`, whose sums are of size 1 and are wanted to a part of 1/R; and `1 + q.z` or its rationalised form, which divides two numbers of the size d².

**On the CPU** (`hand.mjs`, the page's own functions with the zoom's end taken off):

| what | good to | then |
|---|---|---|
| a zoom about a pointer (`setZoomAbout`) | 10¹² (0.04 px) | 0.35 px at 10¹³ |
| a drag (`stepRiemannView`) | 10¹⁰ (0.0005 px) | refused from 10¹¹ on: `ang > 1e-12` (a drag of 0.4 px already from 10⁹) |
| Play's step (`riemannAxisStep`) | 10⁹ | refused from 10¹⁰: `|by| < 1e-12` |
| a turn about a finger (`spinRiemannView`) | 10¹¹ (0.004 px) | 0.6 px at 10¹³ |
| the frame's motion (`sphereDeltaOmega`), the Clocks' (`turnBetween`) | 10⁷ | 0 from 10⁸: `mag > 1e-9`, `s > 1e-9` |
| the point under a pointer (`unprojectEuclid`) | 10⁸ | lost from 10⁹: the floor `1e-4·√rxy2`, nearer than 2·10⁻⁴ to infinity |
| a place on the screen (`projectEuclid`) | 10¹¹ | 0.035 px at 10¹² |
| the end by the place (`euclidZoomEnd`) | 10⁸ | a quarter of the true one at 10⁹, 2 % at 10¹⁰ (by the same floor) |
| "did the picture stand alike" (`stoodAlike`, `< 1e-6` on cx) | about 10⁷, by reading | cx has fewer digits than that |
| the address (`ball` to 7 places, `z` to 3) | about 10³ | 45 px off at 10⁶ |

The marks and lines on the 2D canvas go through `projectEuclid` and are as good as it. What ends them first is their lists (`riemannConeRadius`, `riemannLineRadius`: 40 and 72 units from the plane's origin, which lie 760 units out at 4 px from infinity) and the ball's own circle: a canvas has 24 bits as well, so `arc(cx, cy, Rpx)` is 0.03 px off at 1,000 times and 30 at 10⁶. Strands (`chain-gl`) do not draw on this chart: every print there is the folding painter's (`plan-pattern.js`, `wholePlane`), and the Kagome but on `2222` a canvas's list (`QUEUE.md`, item 25).

## 3. The way without an end

### 3.1 The anchor

One pixel of the picture that all others are told from, css px from the left and the top (`anchorOf`):

1. the picture's middle;
2. where infinity is in sight nearer to the middle than 0.35 of the picture's diagonal: the corner farthest from infinity (at infinity itself the plane has no place to begin from);
3. where that place is off the ball: the nearest place 0.25 px inside its edge;
4. rounded to a 16th of a px, so that the card's `d = pos − anchor` is exact.

Which one is taken changes nothing in the picture (they are the same map: 10⁻¹² px apart, `words.mjs`), so the anchor may change from one frame to the next.

### 3.2 The record

What the CPU works out in doubles for a picture, about a hundred operations a frame. With k = 1/R, the anchor's place on the ball p₀ = (dx·k, dy·k) (dx = atₓ − cx, dy = cy − at_y), and h = R − √(dx² + dy²) its way to the ball's edge:

    room = h (2 − h k)                      twice that way as the edge bends, px
    c    = √(k·room)                        how high the anchor stands over the edge, in radii. Never √(1 − |p₀|²), which has no digits by the edge
    X₀ = (1 − x²g, −xyg, −x),  Y₀ = (−xyg, 1 − y²g, −y),  g = 1/(1 + c)          the tangent's two directions that lie as the screen's right and up
    q = Mᵀ(p₀, c),   f = Mᵀ X₀             the same on the pattern's own ball

On infinity's side (q_z < 0), by its own coordinate:

    η = (q_x − i q_y)/(1 − q_z)             held 5·10⁻⁷·k from 0 at the least (`heldOff`): at the point itself nothing divides by nothing
    e = the unit vector of  (f_x − i f_y) + η f_z
    b = −½ k e / η ,   a = S (1 + |η|²) b / η ,   w0 = S / η

On the other side, z = (q_x + i q_y)/(1 + q_z), e the unit vector of (f_x + i f_y) − z f_z:

    a = ½ k S (1 + |z|²) e ,   b = ½ k z̄ e ,   w0 = S z

(The two are the same numbers where both are good. For the camera of 3.6: `w0 = 4 a b̄ / (k² + 4|b|²)`, by a, b and k alone.)

**The pose** (`poseAt`): the piece's frame of a painter is told at the anchor, `V·w0 + t` less whole steps of the painter's own lattice (its cell; with Time + Color the colours' lattice; of a rosette, which has none, nothing). That is what `homeVi` (`src/domain-cell.js`) does today for the plane's origin. The shader gets `uVi0 = (V00, V01, phase x)`, `uVi1 = (V10, V11, phase y)`, and its next line, `xm = V·wp + phase`, stays as it is.

**What the card is told** (`packNear`): `uBall0 = (at, p₀)`, `uBall1 = (k, 1/(1 + c), c, room)`, `uBall2 = (a, b)`, `uBallPx = 1/|a|`. Three things are held there, once, for a float's sake: the ball is told no larger than 10¹⁴ px (`room` and `c` go with it; the picture is the same but for the edge itself, where every cell is thinner than a millionth of a px), and `a` no larger than 10¹² units to a px (such a pixel holds the mean whatever it is told).

### 3.3 The one text

`BALL_GLSL`, the only place where a painter's shader knows of the ball:

```glsl
uniform vec4 uBall0;    // the anchor: where it is in the picture, CSS px from the left and from the top; and where on the ball, in its radii from its middle, y up
uniform vec4 uBall1;    // 1 over the ball's radius, px; c, how high the anchor stands over the ball's edge, in radii, and before it 1 / (1 + c); and twice its way to the edge, px
uniform vec4 uBall2;    // a and b (nearOf): how the plane goes there, its units to a px, and 1 over where infinity stands, px; numbers of two parts
uniform float uBallPx;  // px to the plane's unit at the anchor
vec2 ballMul(vec2 p, vec2 q) { return vec2(p.x * q.x - p.y * q.y, p.x * q.y + p.y * q.x); }
// The place d px from the anchor, y up, on the ball: from the anchor's own, px (z: toward the eye). room: twice how far inside of the ball's edge it is, px; up: how high it stands over that edge, in radii.
vec3 ballAt(vec2 d, out float room, out float up) {
  float beyond = dot(d, 2.0 * uBall0.zw + uBall1.x * d);
  room = uBall1.w - beyond;
  up = sqrt(max(0.0, uBall1.x * room));
  return vec3(d, -beyond / max(1e-30, up + uBall1.z));
}
// The same as a point of the unit ball, for its shade and its turns; and how far outside of its edge the place is, px (inside: less than 0).
vec3 ballUnit(vec3 e, float up) { return vec3(uBall0.zw + uBall1.x * e.xy, up); }
float ballRim(float room) { return -room / (1.0 + sqrt(max(0.0, 1.0 - uBall1.x * room))); }
// That place of the ball on its tangent at the anchor, px, by the angles that things have there; m: how much smaller things are on the ball than there.
vec2 ballFlat(vec3 e, out float m) { m = 1.0 - 0.25 * uBall1.x * uBall1.x * dot(e, e); return (e.xy - uBall0.zw * (uBall1.y * dot(e.xy, uBall0.zw) + e.z)) / m; }
// And on the plane, told from the anchor's place. px: how many px of the ball the plane's unit has there.
vec2 ballPlane(vec3 e, out float px) {
  float m;
  vec2 s = ballFlat(e, m), den = vec2(1.0, 0.0) - ballMul(uBall2.zw, s);
  float l = max(1e-12, dot(den, den));
  px = max(1e-9, m * l * uBallPx);
  return ballMul(uBall2.xy, vec2(dot(s, den), s.y * den.x - s.x * den.y) / l);
}
// How that goes on by one CSS px to the right and one up (e, up: the place's, of ballAt).
void ballSteps(vec3 e, float up, out vec2 dx, out vec2 dy) {
  float m;
  vec2 p = uBall0.zw, s = ballFlat(e, m), u = (p + uBall1.x * e.xy) / max(3e-3, up), lean = uBall1.y * p - u, bend = 0.5 * uBall1.x * (p - uBall1.z * u), den = vec2(1.0, 0.0) - ballMul(uBall2.zw, s);
  float l = max(1e-12, dot(den, den));
  vec2 g = ballMul(uBall2.xy, vec2(den.x * den.x - den.y * den.y, -2.0 * den.x * den.y)) / (l * max(l, 1e-9 / uBallPx) * m);
  dx = ballMul(g, vec2(1.0, 0.0) - lean.x * p - bend.x * s); dy = ballMul(g, vec2(0.0, 1.0) - lean.y * p - bend.y * s);
}
```

For a painter that averages over a pixel of its own (`riemannPixel`'s heir), for the shutters, and for the one shader that asks the chart back:

```glsl
float ballPixel(float up, float px) { float one = sqrt(uInvPxScale.x * uInvPxScale.y); return one * inversesqrt(max(up, sqrt(one * uBall1.x))) / px; }
uniform vec3 uBallTurn;  // the ball's turn in the step
vec3 ballTurned(vec3 e, vec3 p, vec3 turn, float t) {
  vec3 go = t * cross(turn, p);
  float x = t * t * uBall1.x * uBall1.x * dot(turn, turn);   // (the angle's square)
  return e + go * (1.0 - x / 6.0 * (1.0 - x / 20.0 * (1.0 - x / 42.0))) + (t * uBall1.x) * cross(turn, go) * (0.5 - x / 24.0 * (1.0 - x / 30.0 * (1.0 - x / 56.0)));
}
vec3 ballMoved(vec3 e, vec3 p, float t) { return ballTurned(e, p, uBallTurn, t); }
// Back: the place on the ball, px from the anchor, at which the chart shows the plane's place w (told from the anchor's).
vec3 ballFrom(vec2 w) {
  vec2 den = uBall2.xy + ballMul(uBall2.zw, w), p = uBall0.zw, s = vec2(dot(w, den), w.y * den.x - w.x * den.y) / max(1e-30, dot(den, den));
  float s2 = dot(s, s), lean = dot(s, p);
  return (vec3(s - (uBall1.y * lean) * p, -lean) - (0.5 * uBall1.x * s2) * vec3(p, uBall1.z)) / (1.0 + 0.25 * uBall1.x * uBall1.x * s2);
}
```

A pixel is `vec3 e = ballAt(vec2(pos.x - uBall0.x, uBall0.y - pos.y), room, up);`, and then `ballPlane(e, px)`. `px` is today's `(uRpx / uEuclidParam.x) * denom`, `ballRim(room)` today's `length(pos - uCenter) - uRpx`, `up` today's `pScreen.z`.

**Why it loses nothing.** Every term is a pixel's own offset (at most a few thousand px) times a number that the CPU rounded once. `beyond` is told by the offset, not by two radii. The depth is `−beyond / (up + c)`, not the difference of two heights. `den = 1 − b s` is not small but where infinity is near the pixel, and there the picture is the even tone. Only + − × ÷ and the square root are used. A card's sine and exponential are good to so many *places*, not digits, and are used nowhere on a small number.

### 3.4 What moves

- **The ball turns** (a drag, Play's slide, two fingers): told as one vector, the axis as long as the turn goes at the ball's edge in px (`uBallTurn`, `turnPx`). `ballMoved(e, p, t)` is where the spot stood the part t of the step ago, by the arc. It takes the place of every `mix`, `slerp` and `uRiemannTPrev`, and mends today's 0.119 px at zoom 1. A shader that takes many steps of one size (the fluid's sheet) or is told matrices already (the atlas prints' shutter) gets the turn *less the point itself, times R* as a matrix (`wayOf`: 1 − cos as twice the square of a sine).
- **A zoom inside the exposure**: what stood at the offset d stood there on a ball that much smaller, so its place now is `d + (e^{L t} − 1)(d − P)`, P the point that the zoom leaves where it is, px from the anchor (`uZoomAbout`), and e^x − 1 by its series below 0.05. A place that the zoom had not yet brought onto the ball (`room < 0`) counts as today: the moments from there on are left out. The pivot is to be told by the hand itself (`noteZoom(dLog, dx, dy, x, y)`), for `cx` before and after have few digits deep in. Two zooms in one frame about P₁ and P₂ by f₁ and f₂ are one about `(f₂(1 − f₁)P₁ + (1 − f₂)P₂)/(1 − f₁f₂)`.
- **The plane itself moves on the ball in one case**, Play round a point (`turnFlat` with `free` goes to `rotatePlane`). Then the pose of a step ago is told *at the same anchor and less the same steps of the lattice* as the present one; folded by itself it would leap a cell inside the exposure. `slidOf(P, angle)` gives what the motion adds to a place, told from the anchor. The ball's turn comes first and the plane's motion after it (`e-chart-motion.js` has them so; the Ripples' shader has them the other way round today, 0.8 px off where a hand turns the ball by 20 px in a frame while Play turns the plane by 0.02).
- **The copy of a moment that falls off the picture** (`copyOf` in `FLOW_ECHART_FS`): the same lattice step as today, taken from the anchor's place, and back onto the ball by `ballFrom`.

### 3.5 What doubles allow

The record out of the page's own doubles (`M`, `zoom`, `pan`) is off by about 2·10⁻¹⁴·Z px: 2·10⁻⁸ at 10⁶, 1.6·10⁻⁵ at 10⁹, 0.02 at 10¹² (`t-truth.mjs`). A zoom about a pointer and a turn about a finger keep to a hundredth of a px up to 10¹¹; a drag was tried to 10¹⁰ (0.0005 px), where its threshold ends it. So this camera ends honestly at **10¹⁰**: with a cell as high as the picture that is a place 0.013 px from infinity at zoom 1.

### 3.6 The camera without an end

Past that the nine doubles of the turn are the end, and not the picture: the record itself holds all that is seen, in numbers of the picture's own size. So it becomes the state (`state.mjs`, 100 lines): `{ lz (the zoom's logarithm), k, mid (the middle's place on the ball), midRoom, at, p, c, room, a, b, w0 }`. A step of a hand:

1. *Zoom* by f about (x, y): the new middle stood at `t = ((x − W/2)(1 − 1/f), (H/2 − y)(1 − 1/f))` px from the old one; k' = k/f; `mid' = mid + k t`; `midRoom' = f (midRoom − t·(2 mid + k t))`. From those the new anchor and its c.
2. *Turn of the ball*, taken back: by the axis and px at the ball's edge for a slide; **about the pixel itself for a turn about a place** (told by the ball's own axis a turn of a tenth threw the picture by 2 px at 10¹²).
3. σ, the new anchor's place in the old tangent (`ballAt`, the turn, `ballFlat`, in doubles), and ψ, the angle between the two tangents' own directions. Then, exactly,

       den = 1 − b σ
       b'  = (b + ¼k² σ̄) / den · e^{iψ} / f
       a'  = a (1 + ¼k² |σ|²) / den² · e^{iψ} / f
       w0' = w0 + a σ / den

4. *The phase.* While |w0| < 10⁹ units it is worked out again from the place (`4 a b̄/(k² + 4|b|²)`), so nothing adds up. Beyond that the place no longer has the phase's digits: it is carried by the last line above and folded by 720,720 lattice steps at a time (every painter's cell and every colouring's lattice up to 16 goes into that; take the colours' own lattice instead where the page has it).
5. *About infinity itself*: a zoom about a place within 0.01 px of infinity is taken about infinity (told a millionth of a px beside it, it would be a mile off after 10¹² more).

`recordOf(S)` hands the painters the anchor that suits them. `plainOf(S)` gives the turn, the ball's middle and its radius again for whoever still reads those: the ball's turn is right to 10⁻¹², so home, another chart and the meters have what they had.

**Into it and out of it nothing moves.** `stateOf(G)` *is* the record of the present picture (0 px), and `plainOf` back to the page's doubles is 2·10⁻⁸ px off at 10⁵, 7·10⁻⁷ at 10⁶, 2·10⁻⁶ at 10⁷ (`words.mjs`). So: enter past 10⁶, leave below 5·10⁵ (two numbers, as `hyp-deep-zoom.js` has 16 and 15.5, so that a hand at the border does not go to and fro).

**The very end.** k is a double: 1/(508·Z) is the last ordinary one at 10³⁰⁵, and R overflows near 10³⁰⁵ too. Tried to 10²⁸⁰. The zoom's logarithm ends softly at 290·ln 10, as any end of the zoom does (`zoomToward`). That is 4,770 notches of a wheel, eight minutes at ten a second.

## 4. What was proven

**Places at rest** (`after.mjs`; the painters' own texts with the design's lines swapped in, 24 bits an operation, against 190 decimal places; device px, worst of 35 pixels a picture):

| zoom | 1 | 100 | 10³ | 10⁴ | 10⁶ | 10⁹ | 10¹² |
|---|---|---|---|---|---|---|---|
| all eight, near side | 0.0007 | 0.0003 | 0.0004 | 0.0003 | 0.0003 | 0.0002 | 0.095 |
| all eight, far side | 0.0007 | 0.0003 | 0.0004 | 0.0004 | 0.0003 | 0.0003 | 0.078 |

The 0.09 at 10¹² is the page's own nine doubles, not the text. With the camera without an end (`far.mjs`, held against the state's own numbers worked out to 700 places): 0.0002 to 0.0003 at 10⁶, 10¹², 10²⁰, 10⁴⁰, 10⁸⁰, 10¹⁴⁰, 10²⁰⁰ and 10²⁸⁰.

**1,560 pictures by chance** (`sweep.mjs`: 18 surfaces, infinity anywhere on the ball, its edge included, laptop and phone, cells from 8 px to the picture's height):

| zoom | 0.35 | 1 | 8 | 16 | 100 | 10³ | 10⁴ | 10⁶ | 10⁹ | 10¹⁰ | 10¹¹ | 10¹² |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| today, worst | 0.0001 | 0.0002 | 0.0011 | 0.0019 | 0.009 | 0.10 | 1.4 | 32 % lost | 74 % lost | 75 % | 77 % | 75 % |
| the design, worst | 0.0002 | 0.0012 | 0.0014 | 0.0016 | 0.005 | 0.006 | 0.014 | 0.004 | 0.005 | 0.004 | 0.013 | 0.15 |
| the design, middle one | 0.00003 | 0.00008 | 0.00007 | 0.00008 | 0.00008 | 0.00007 | 0.00008 | 0.00006 | 0.00008 | 0.0004 | 0.003 | 0.03 |

**No seam.** The two texts are 0.0014 px apart at 8 times, 0.0028 at 16 and 0.009 at 100, at the worst. And the finished colour of a pixel (`same.mjs`: the Quotient by its law, an atlas print, the fluid at rest and off its sheet, the Ripples, Draw's cell, the Clocks): of 7,900 pixels at 0.35 to 16 times 14 differ by more than half of one 256th; 13 of those lie where a cell is under 0.6 of a device px, and there the test's made-up texture is not averaged as the page's are. Below 4 times the one pass of the fluid differs on purpose: it has the turn's arc now, as the sheet always had (a moment of a 24 px turn at 1 was 0.12 px off, and is 0.0004).

**Moments** (`after.mjs`, `moments.mjs`), device px at the worst:

| | 1 | 100 | 10³ to 10⁹ | 10¹² |
|---|---|---|---|---|
| a turn by 24 px: atlas prints, Ripples, the fluid's sheet, its one pass | 0.0004 | 0.0004 | 0.0004 | 0.0003; one pass 0.024 |
| a turn by 130 px, 48 moments: the sheet, in one pass and in two; atlas prints (24) | 0.0017 | 0.0017 | 0.0026 | 0.0022 |
| a zoom by 1.12 and by 1/1.12 in the frame, 12 moments, all four shutters | 0.0007 | 0.0011 | 0.0011 | 0.024 |
| places that the zoom had not yet brought onto the ball: as many moments as the ball's size then gives (at 0.8 times) | 183 of 183 | | | |
| the copy of a moment off the picture | | 0.002 | 0.0034 | 0.001 |
| the marks' own exposure (folding painter) | 0.0002 | 0.0002 | 0.0002 | 0.0002 |
| the Clocks' ball where its exposure begins and ends | 0.0006 | 0.0002 | 0.0003 | 0.024 |
| Play turns the plane by 0.02 about a place while a hand turns the ball by 20 px: atlas prints | 0.065 | 0.0004 | 0.0006 | 0.0007 |
| the same: one pass and Ripples (a chord for an arc of the plane, as today) | 0.92 | 0.11 | 0.10 | 0.12 |

**The steps** of a pixel (`ballSteps`, `ballPixel`: what blur levels and line widths go by) are right to 4·10⁻⁶ of themselves at 1 and to 4·10⁻⁷ from 100 on.

**At the ball's own edge** (`edge.mjs`), where cells are pressed into thin stripes along it, a place may be off *along* the stripe (0.009 px at 10³, 0.018 at 10⁴, 0.07 at 10⁵, 0.21 at 10⁶; from 10⁸ on no stripe there is as wide as a pixel), and *across* it never more than 0.0007 up to 10⁸. That is the length of the ball's surface seen edge on (7·10⁵ px deep at 10⁶). It cannot be seen. (Over a tenth of a px there is only this, and the chord in the table's last row, which is today's own way and stays.) The edge itself is right to 0.001 px (today 0.07 off at 10³, 1.6 at 10⁴, 98 at 10⁶).

**On a real card** (`card2.mjs`: an Apple M4 through ANGLE's Metal, once): the text's own functions give there what the emulation says. A place is off by 0.0004 to 0.0024 device px at 1 to 10¹⁰ (0.11 at 10¹²) and by 0.0001 to 0.0003 with the camera without an end at 10⁶ to 10²⁸⁰; a turn of 60 px by 0.0003; there and back by `ballFrom` by 0.0017.

**What it costs** there, a picture of 3410×2164, ms, the least of 14 to 30 (other work was on the machine):

| | today | the design |
|---|---|---|
| the Quotient by its law | 0.53 | 0.60 |
| a print read off the atlas | 0.37 | 0.42 |
| its shutter, 24 moments | 2.80 | 2.90 |
| the fluid at rest | 1.90 | 1.82 |
| the fluid, one pass of 24 moments | 26.7 | 29.1 |
| the fluid, its sheet painted; 24 moments read off it | 0.42; 10.7 | 0.42; 10.8 |
| the fluid in two passes: the first; the second | 6.0; 1.65 | 7.0; 1.70 |
| the Ripples with no wave; their shutter, 16 moments | 0.90; 4.40 | 0.95; 3.90 |
| the Clocks' ball, 7 moments | 2.95 | 3.35 |
| Draw's cell | 0.45 | 0.53 |

So: the same within a tenth of a ms at rest, and dearer in three places in motion, the one pass (9 %), the first of the two passes (1 ms) and the Clocks' ball (0.4 ms). `ballMoved`'s two cross products do not go by the moment; taken out of the loop (`go`, `bend` once a pixel, two numbers a moment) they should win most of that back. That was not measured.

**The page's own questions by the record** (`cpu.mjs`): a pixel's place, a place's pixel, a cell's size, a direction, the zoom's end and the ball's edge are within 2·10⁻¹¹ px (10⁻¹³ of themselves) of today's functions up to 100 times, and within 2·10⁻⁴ px of the truth at 10⁹.

**The hand on the camera without an end** (`walk.mjs`: two walks of 21,800 and 20,900 wheels, drags, turns and steps of Play by chance, each in six legs in to 10⁶⁰ and back): no step moves the picture by more than 4·10⁻⁵ px beside what the hand did, at any depth, and at 1 again the ball's turn is right to 4·10⁻¹² and its middle to 6·10⁻¹³ px. What does add up over thousands of steps is where on the ball he is, by the doubles' own rounding: beside an exact camera with the same hands the picture stood up to 80 px elsewhere at 10⁸ to 10¹². Nobody can see that, for nothing leaps; but strokes that are played again do not land on the same pixel there, so a check goes by the address and not by a replay.

## 5. The painters, one by one

`shaders.diff` is the whole of it, line for line: today's thirteen texts against the design's (`patched.mjs` makes the second out of the first, and fails where a line is not there any more). Lines out and in: folding painter 24/14; fluid at rest 31/28, one pass 38/27, sheet 48/44, its reader 50/47, spans 50/46, sum 56/53 (most of these are the same shared lines of `E_CHART_SCREEN_GLSL`, `E_CHART_UNPROJECT_GLSL` and `E_RIEM_SHEET_HEAD`, some 110 out and 100 in altogether); flow 9/9; Ripples 15/8, their shutter 14/10; Clocks' ball 14/16; Draw's cell 13/7; atlas shutter 26/29.

| painter | its text | who tells it | what changes besides the place |
|---|---|---|---|
| folding painter | `domain-gl-shaders.js` `DOMAIN_E_FS` | `domain-gl.js` `submitDomainEPass`; `homeVi` in `domain-cell.js` becomes `poseAt` | `exposedFrom` (the marks' exposure): the turn as `uBallTurn`, a zoom as `uGrow` and `uAbout`, the plane's own motion told at the anchor. `packLaw` and `packMarks` get a zoom of 10⁹ at the most (a line's widest is told times the zoom, and overflows a float past 10³⁸) |
| atlas prints' shutter | `chain-gl-shaders.js` `FLOW_ECHART_FS` | `chain-gl.js` `runEChartBlurPass`, `applyBlurToFbo`; `e-chart-motion.js` `chartWay` | on the ball `uRect.z` is 1 and the ways are in px: `wayOf` at the five moments (`chartWay` keeps the projective disc). `uZoomPivot` px from the anchor, `uLatMode.yz` the middle's place from the anchor, `uFoot` the picture's height, `uSlid`, `uSlides` for Play round a point |
| Ripples | `waves-gl.js` `FS_E` | `setEuclidUniforms` | |
| their shutter | `BLUR_E` | `setSurfaceStep` | `uPrevVi0`, `uPrevVi1` told from the anchor, and exactly (1, 0, 0, 0) and (0, 1, 0, 0) while the plane stands |
| Clocks' ball | `clocks-ball-gl.js` `BALL_FS` | `placeBall`, `wayTo` | three pictures of one ball: the plane's three places `uT` at the one anchor less the same lattice steps; the turns from now to the begin and the end as `uTurns` in px; a zoom as `uGrow` and its pivot |
| Draw's cell round infinity | `draw-tile-gl.js` `POLE_FRAG` | `layPole`, `poleSeen` (`draw-view.js`), `prepare` (`draw-pole.js`) | `pieceA`, `pieceB` by `poseAt`; the 2D stand-in (`paintInto`) puts its gradient at infinity's place, which is off the picture deep in. Draw's other half, the tiles, goes through `chart-carrier.js` and changes in step 3 |
| the fluid at rest and in the one pass | `fluid-shaders-display-e.js` `DISPLAY_E_FS`, `fluid-shaders-chart-shut.js` `E_CHART_SHUT_FS` | `fluid-display-uniforms.js` `bindEuclidChartUniforms`; the pose in `fluid-display-flat.js` | `uRiemannTPrev` goes, `uBallTurn` comes; `uZoomOffset` becomes `uZoomAbout`; `uVi0p`, `uVi1p` folded with the present pose's steps |
| the fluid's sheet: painted, read, spans, sum | `E_RIEM_SHEET_FS`, `E_RIEM_READ_FS`, `E_RIEM_SPAN_FS`, `E_RIEM_SUM_FS` | `fluid-riemann-sheet-gl.js`, `riemann-sheet.js` | a point is px from the anchor: `uSheetMap` from the anchor (`(atₓ·kx + ox)/tw`, `kx/tw`); `uSheetStep`, `uSpanStride` the step less the point itself (`wayOf`); `turnBy` counts in steps; `uSheetRim` a height over the edge (√(1 − rim²)) |
| its flow for the shock filter | `fluid-shock-shaders.js` `SHOCK_VEL_E_FS` | `fluid-shock-gl.js` `renderVelocityE` | |
| the Jets' finer window | none of its own | `fluid-display-flat-child.js` `placeRiemannWindow`, `fluid-zoom-gl.js` | its place is kept in the piece's frame as that is unfolded. The painter is told it less the steps (i, j) that this frame's phase was folded by, and its own programs' `uOrigin` and `prevX` folded into the cell (at 10⁹ times the unfolded place is 10⁵ units out, and a float there is good to 0.01) |

`bindBall(gl, u, near)` sets the four uniforms where a program has them, as `bindDeepUniforms` does for the hyperbolic one. The uniforms `uCenter`, `uRpx`, `uEuclidParam` and `uRiemannT` stay for the projective disc and the ring; on the ball nobody reads them any more, and once the last painter is over `RIEMANN_GLSL` is deleted.

## 6. The page's own questions to the chart

`euclidChartGeom` gives `G.near` on Riemann's sphere: the record (made when it is first asked for). Then, in `euclid-chart.js`, by the formulas of `cpu.mjs` (70 lines, ready to take):

- `unprojectEuclid`: `placeAt(G.near, x, y)`; `p` is `w0 + w`, and `near: w` for whoever wants it from the anchor. The floor `1e-4·√rxy2` goes. `s2`, the point of the ball, stays for who draws arcs on it; the hand no longer goes by it (step 5).
- `projectEuclidInto`, `euclidScaleAt`, `euclidMarkAngle`: `screenAt`, `angleAt`.
- `euclidZoomEnd`: `endAt`, as a logarithm; a number again for whoever asks for one.
- `riemannTurnPx`, `turnBetween` and `sphereDeltaOmega` become one function that gives the turn between two views as a vector in px at the edge, with no threshold but 0; from step 5 on the hand's own steps are added up instead (T = T₁ + T₂ + ½k T₁×T₂).
- The thresholds `ang > 1e-12` (`stepRiemannView`, `hand-chart.js`), `|by| < 1e-12` (`play-step.js`), `mag > 1e-9` (`sphere-shutter.js`), `s > 1e-9` (`clocks-ball-gl.js`), `d > 1e-9` (`e-chart-motion.js`, `chartPlanePoint`) go or become px (10⁻⁹ px). `stoodAlike` (`fluid-shutter.js`) compares two records, relatively.
- The ball's edge on the 2D canvas (`openChart`, `strokeRim`, `shadeLimb` in `paint-2d.js`): from 10³ times on a line of points by `edgeAt` (right to 0.05 px), and no clip and no shade where the edge is not in the picture.
- **What is listed is listed round the anchor.** The marks' names, chosen features, the preview of a cut, the scissors' lines, the Clocks' and Draw's walks and `2222`'s Kagome are lists out from the plane's origin, which is 10³ to 10⁵ units away. So `G.home`: the lattice step (of the colours' lattice where Time + Color is on, so that a copy keeps its color) nearest to the anchor's place. The record told less that step (`w0 − home`) *is* the same picture, seen from a plane whose origin is the copy in front of him: every list works as it is. Up to 8 times home stays 0, so nothing changes there; the reach of a list is what the picture shows of the plane (from the record's corners), and no more than today's caps.

## 7. The steps, in their order

Each leaves the page whole and can go out by itself. Sizes are lines of code, new or changed, tests beside them.

**Step 1. The module. (about 210 new, tests 170; nothing drawn with it)**
`src/ball-near.js`, pure but for `bindBall`: `anchorOf`, `nearOf`, `poseAt`, `packNear`, `placeAt`, `screenAt`, `angleAt`, `endAt`, `edgeAt`, `turnPx`, `wayOf`, `slidOf`, the four texts (all of it but `bindBall` stands in `near.mjs` and `cpu.mjs`). `G.near` in `euclid-chart.js`. A line in `src/README.md` (`test/src-map.test.js` asks for it). `test/ball-near.test.js`: section 10, 1 to 4.

**Step 2. The painters, one after another, the zoom's end still 1,000. (about 420 in 20 files)**
Any of them may go out before the next, since both texts give one picture (section 4), and each is judged alone by `golden-frames.mjs --against` in the browser: this is a change that is to leave every frame below 16 times as it was, but for the one pass of the fluid and the Ripples' shutter below 4 times.

| | files | about |
|---|---|---|
| a. folding painter and the marks | `domain-gl-shaders.js`, `domain-gl.js`, `domain-cell.js` | 80 |
| b. the atlas prints' shutter | `chain-gl-shaders.js`, `chain-gl.js`, `e-chart-motion.js` | 90 |
| c. Ripples and their shutter | `waves-gl.js` | 50 |
| d. Clocks' ball | `clocks-ball-gl.js` | 50 |
| e. Draw's cell | `draw-tile-gl.js`, `draw-pole.js` | 30 |
| f. the fluid | `fluid-shaders-display-e.js`, `fluid-shaders-chart-shut.js`, `fluid-shock-shaders.js`, `fluid-display-uniforms.js`, `fluid-display-flat.js`, `fluid-display-flat-child.js`, `fluid-riemann-sheet-gl.js`, `riemann-sheet.js`, `fluid-shock-gl.js`; `RIEMANN_GLSL` out of `fluid-shaders-common.js` | 120 |

The turn of a step comes out of the two views still, with no threshold (a rounding of 2·10⁻¹⁶ in it is 0.001 px at 10¹⁰).

**Step 3. The page's own questions. (about 200 in 14 files)**
Section 6: `euclid-chart.js`, `hand-chart.js`, `play-step.js`, `sphere-shutter.js`, `fluid-shutter.js`, `page-motion.js`, `paint-2d.js`, `euclid-draw.js`, `chart-carrier.js`, `tc-over.js`, `page-scene-reach.js`, `clocks-nearest.js`, `fidelity-math.js`, `fluid-ppt.js`. A test that lists the files which may still read `riemannView`, `cx`, `cy` and `Rpx` on this chart, each with its reason (as `test/collector-guard.test.js` lists the launchers): a reader that is forgotten is the likeliest fault of the whole plan.

**Step 4. The end raised to 10¹⁰. (about 120 in 7 files)**
`ZOOM_ENDS.riemann` in `euclid-chart.js` becomes 1e10. With it at once, since each is wrong past 1,000: the slider of the view's card keeps its scale to 1,000 and stands at its end beyond (`page-view-card.js` gives `max` 1,000 for the ball; as a hyperbolic picture goes on past the slider's 8), and its number is written another way from 10⁵ on, "3·10⁷" (`zoomText`); Play's pace (section 8); the address (section 8); `test/zoom-end.test.js` and the browser section `a-zoom-on-riemanns-sphere-ends-by-the-place`, which hold the end to 1,000 at infinity now.
*After this step he has what he asked for, down to a hundredth of a px from infinity.* If the work has to stop anywhere, it is here.

**Step 5. The camera without an end. (about 330, tests 200)**
`src/ball-deep.js`: `stateOf`, `stepState`, `folded`, `recordOf`, `plainOf`, the address's words (`state.mjs`, `words.mjs`). Then: `disc.js` holds it beside the hyperbolic one (`D.ball()`, `D.setBall`, in `putAside`, `takeBack`, `setPart` and `placed` as `deepState` is); `page-camera.js` enters past 10⁶ and leaves below 5·10⁵, and steps it for `rollRiemann`, `turnFlat` and the zoom; the hand tells its drag as two places of the *screen*, not as two unit vectors (`hand-chart.js`, `disc.js`: from 10¹³ on those two hardly differ as doubles); `page-motion.js` adds up the step's turns in px; `riemann-sheet.js` `sheetLayout` takes the ball's sides from `edgeAt`, not from cx ± R; `ZOOM_ENDS.riemann = Infinity`, with the soft end of the logarithm at 290·ln 10. `page.view.patLogZoom` is the zoom from there on, `patZoom` its safe number (`safeLinearZoom`), `riemannView` and the offset are written after every step from `plainOf`, for whoever only wants to know how the ball stands.

**Step 6. The meters, the sweep, the costs. (about 80)**
`fidelity-math.js`, `riemann-pole-meter.js` and `fluid-ppt.js` by `G.near`; `episode-fields.js` tells the zoom's logarithm beside the zoom (10²⁸⁰ is a number that a table can hold, and a sum of them is not); section 10, 6 to 8, on his devices' sizes and once on the iPad and the phone.

## 8. The address, and the other parts of the page

**The address.** Past 8 times on Riemann's sphere five words take the place of `ball`, `z` and `pan`, eight short numbers in all (`words.mjs`, which writes and reads them):

| word | what it says | digits |
|---|---|---|
| `bz` | the zoom's natural logarithm | 7 places |
| `bf` | how far infinity stands from the picture's middle (the logarithm of the px on the tangent, in the radius at zoom 1) _ which way | 7, 7 |
| `bt` | which way the plane lies there (the argument of a) | 7 |
| `bm` | how far the ball's edge is (in the radius at zoom 1) _ which way | 8 figures, 7 |
| `bp` | the middle's place in the lattice's cell (with Time + Color, in the colours' lattice), in the piece's own frame | 8, 8 |

For instance `bz=13.8155106&bf=7.2962665_1.6769379&bt=-2.5535443&bm=519959.34_-2.538888&bp=0.98279639_0.60106327` at 10⁶. A picture opened from them is off by 0.0002 css px at the most, tried at 30, 10³, 10⁶, 10¹², 10⁶⁰, 10¹⁴⁰ and 10²⁸⁰. |a| is not told, because it follows: with η = k/(2|b|), |a| = S|b|(1 + η²)/η. Where the picture's middle is at the ball's edge or off it, the words are told from the nearest place inside. Another size of picture opens the same place at the same zoom, as `z` and `pan` do. **An old link opens as ever**: `ball`, `z` and `pan` are still read, and mean what they meant.

**The hand.** A drag takes the place under the finger along to a thousandth of a px at any depth: axis = the unit vector of u_A × (e_B − e_A), way = asin(k·|…|)/k (below 10⁻⁸ the sine itself), e_A and e_B from `ballAt` in doubles. A coast and a wheel are px and logarithms already. Two fingers: a turn about the place between them, by its pixel.

**Play.** Its slide turns the ball. By its own way it goes by px of the screen already (95 a second at any zoom). With a generator chosen it goes one period in Play's time whatever the zoom, his word of 16 and 17 Dec for a page that ended at 8, and that is about 95 px a second at 1, 750 at 8 and 94,000 at 1,000. So from 8 times on the pace *on the screen* stays what it is at 8 (`goSpeed`: rate·genLen/TC_PERIOD · min(1, 8/Z)): nothing changes below 8, and nothing leaps. (`QUEUE.md` thinks of 95 px a second from the start; that is the same line with a 1 for the 8.) Play round a point turns the plane: about a place of the picture it keeps its angle; about one that is far off, all of the picture goes by at |w0|·angle, so there it is held to the same px a second.

**Home** puts it down as it does the hyperbolic one (`goHome`: `disc.setBall(null)` beside `setDeep(null)`). **Another chart, another surface** too (`leaveDeep`): the ball's turn goes on from `plainOf`, the zoom by `keepZoomWithin` to that chart's 8. **Unfold and the Surface** put it aside with the picture's place and take it back (`putAside`, `takeBack`). **The view's slider** when he pulls it from 10⁶ goes to where he pulls it, about the middle. **A chosen point** (right click) goes home first, as now.

**A flat group in the plane keeps its 8**, and so do the projective disc, a rosette's sphere (its one piece goes from the middle to infinity) and the round surfaces; the ring keeps 3.2. Nothing here touches them. The end by the place stays the rule on the ball: until a piece is as high as the picture.

**The meters.** `riemannView`, `cx` and `Rpx` stay as plain numbers for whoever only reports; whoever *compares* two pictures takes the records.

## 9. What he will see

- **Near infinity**, at any depth: the print as crisp as at 8 times (stills by the folding painter's changed text on the card, which `card2.mjs` makes: `card-1e6-new.png`, `far-1e60.png`, `far-1e280.png`; today at 10⁶ a staircase of blocks, `card-1e6-old.png`, at 10⁹ one flat colour). Past a thousand times it looks like the flat plane, for that is what a ball is so near. The wheel goes in until one piece of the surface is as high as the picture, softly, and the nearer to infinity he points, the longer it goes on: 49 notches at 40 px from infinity, 102 at 1 px, 168 at a hundredth of one.
- **At infinity itself** the even tone, over all of his laptop's picture from 478 times on, at any zoom. The wheel does not stop there and nothing more comes. If he then points beside it and goes on, the pattern comes up out of the tone again, larger and larger.
- **Is there a better honest picture that needs no word of his? No.** What is there is the mean of the print, and every painter has it: the laws their own mean, the atlas and the ink by their smaller copies, Draw its cell's. One thing to mend in passing, with no decision in it: the Ripples take that mean from eight places set off by each pixel's own step, which leaves a faint grain; where a pixel holds more than one cell, one mean for all of them is truer and cheaper. Whatever else stands there (the pattern exchanged for a coarser copy each time the zoom has grown by a whole step, so that infinity looks alike at every depth, as a disc's rim does) is not this surface's picture.
- **His to decide**, the one question, as `DESIGN_PRINCIPLES.md` has it: *with infinity itself in the middle, shall the picture stay the even tone that is truly there, or shall the pattern begin again, coarser, at every zoom?* Built is the even tone. The other would be two lines later on (`a` and the phase told to the painters divided by a whole number that is a step of the lattice's own scaling), so nothing here waits for his answer.

**How it feels.** The place under the finger stays under it; the ball turns by px over its radius, so a drag of 100 px moves the picture by 100 px at 10⁹ as at 1. What he will miss is a sense of depth: two pictures at 10⁴ and 10⁹ look the same. The number in the view's card is the only thing that tells.

## 10. The checks

1. *Unit, the record* (`test/ball-near.test.js`): against `unprojectEuclid` and `projectEuclid` as they are today at 0.35 to 8, 10⁻⁹ px; against big whole numbers (`big.mjs`, 40 lines) at 10³, 10⁶, 10⁹: 0.001 px. The three anchors tell one picture.
2. *Unit, the texts*: every painter's own words through `test/_glsl-card.js`, at 1, 8, 100, 10⁴, 10⁶, 10⁹, near and far side: under 0.003 device px (`after.mjs` as it is, 3 s). The helper lacks unsigned numbers and `greaterThanEqual` (`lib.mjs` adds the second).
3. *Unit, the moments*: `moments.mjs` as it is: turns, zooms, the copies, the marks, Play round a point.
4. *Unit, no two texts of one thing*: no shader but this text may hold `uRiemannT` once step 2 is done.
5. *Unit, the camera* (`test/ball-deep.test.js`): `walk.mjs` with a fixed seed, 3,000 steps to 10⁶⁰ and back: no step leaps by 0.001 px, the ball's turn right to 10⁻⁹ at the end; into and out of it at 10⁶: 0.001 px; the address there and back at five depths.
6. *The sweep* in the browser, by parts: print × (`2222`, `442`, `*442`, `*632`, `o`) × zoom 1, 8, 100, 10⁴, 10⁸, (10¹², 10⁶⁰ after step 5) × near infinity, at infinity, at the ball's edge: no picture of one colour where a cell is over 4 px, no error of the card, the picture before and after a drag of 40 px the same but for 40 px. Under a hand, a wheel about a pointer and two fingers, 6 s each: no pop, no skip more than at 8 times.
7. *Stills* at his five sizes and both themes (`contact-sheet.mjs` with a view at 10⁴ and one at 10⁹), looked at.
8. *Costs* by turns, today's and the new build, at his laptop's size: every painter within 0.2 ms at rest; the one pass within 5 %.
9. *Old links*: the addresses of the telemetry's ball episodes (`ball`, `z` to 1,000, `pan`) open on the picture they did, to 0.01 px at 8 times.
10. After each step on the branch: `node tools/ratchet.mjs --filter "Riemann"`, and the whole suite once at the end of step 2, of step 4 and of step 5.

## 11. What can go wrong

- **A reader that still takes cx, cy, Rpx and the matrix** by itself. It works to 10⁸ or so and then draws in the wrong place, one print or one mark. Hence the list in step 3.
- **Two folds that differ by a lattice step**: the pose of a step ago, the Clocks' three places, the Jets' finer window. Each must be folded by the *present* anchor's step, or a copy leaps inside an exposure. With Time + Color by the colours' lattice, or a copy changes its colour as he drags.
- **A sine or an exponential of a small number on the card**, put in by somebody later. It is right in Node and on an M4, and wrong by px on a phone. The comment at `BALL_MOVED_GLSL` says why there is none.
- **An angle told beside the ball's radius.** The radius told ends at 10¹⁴ px; the true angle beside it threw the sheet by 5 px at 10¹² before a turn was told in px. Everything that moves is told in px.
- **The ball's edge with a painter's own derivative**: `ballSteps` holds `up` at 0.003 as today's does at `pz² = 1e-5`; both only choose a blur level there.
- **The finer window of the Jets** is the piece with the most state of its own, and the one painter part that no program here has run.
- **The one pass** costs 9 % more until the two products are taken out of its loop. It is what the fluid falls back to in the first frames and in mixed gestures.
- **`golden-frames` in step 2** will differ where a cell is under a pixel (another rounding of noise) and in the one pass below 4 times. Look at where, not at how many.
- **Telemetry**: a zoom of 10⁶⁰ in an episode's address and `sig`. The collector's tables take it as a number; a mean over a week's zooms would not mean anything. Hence the logarithm.
- **A hand that points 1 px from infinity** has nothing but the tone in the picture from about 500 to 6,000 times, some eighteen notches, and he may think that the page has stopped. That is the picture's truth and the question above.

## 12. What is not proven

- The Jets' finer window past 1,000 times (read, not run), and `fluid-zoom-gl.js`'s own programs with a folded origin.
- Everything that joins these texts to the page: no line of `src/` was written, so binding, order and state are plan, not proof.
- A graphics card other than the Apple M4: no iPad, no phone, no Safari, no NVIDIA. The text uses only what a card must do to a few last digits; that it does so was seen on one.
- The atlas prints' and the Ripples' shutters got their last lines (the plane's own motion) after the card's run. Those lines have run in Node only, not through a card's compiler.
- The cost of the moments with the two products out of the loop.
- A drag past 10¹⁰ with the page's present state (its threshold ends it there), and how any of it feels: nobody has had a hand on it.
- `G.home`: that every list on the 2D canvas is right round another copy is reasoned, not tried.
- The end of doubles past 10²⁸⁰, and a walk in the camera without an end beyond 10⁶⁰ (single pictures were tried to 10²⁸⁰).

## 13. The programs

Plain Node, a few seconds each. They are not in the repository; they lie on the Mac mini in `~/work/orbiflow-deep-zoom/`, and need a tree to read (`TREE`).

| program | what it shows |
|---|---|
| `near.mjs` | **the record and the texts**: step 1 begins with a copy of it |
| `cpu.mjs` | the page's questions by the record, and how far they are from today's functions |
| `state.mjs` | **the camera without an end**: step 5 begins with a copy of it |
| `words.mjs` (`run-words.sh`) | the address at any depth; into and out of the camera; the corner's record |
| `patched.mjs`, `t-patch.mjs`, `texts.mjs` | the painters' texts with the design's lines in them; that each is still there; `shaders.diff` (`make-diff.sh`) |
| `today.mjs`, `shutters.mjs`, `hand.mjs`, `limits.mjs` | section 2: today's errors at rest, in motion, on the CPU; section 1's ends and tones |
| `t-truth.mjs`, `after.mjs`, `sweep.mjs`, `same.mjs`, `edge.mjs`, `moments.mjs` | section 4 (`run-all.sh` runs the first, `t-patch`, `after` and `sweep`) |
| `walk.mjs quiet <seed> <decades>` , `far.mjs` (`run-far.sh`) | the camera without an end: hands by chance, pictures to 10²⁸⁰ |
| `card.mjs`, `card2.mjs` (`run-card2.sh`, with `dry` in Node alone) | the real card: places, costs, stills (the first of the two ran an earlier form of the same function) |
| `big.mjs`, `view.mjs`, `hands.mjs`, `painters.mjs`, `lib.mjs`, `law.mjs`, `cell.mjs` | the truth in whole numbers, today's painters, helpers |
