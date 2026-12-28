import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';

// ---- Draw: a thing that stands, taken in the hand (his note of Mon 14 Dec 2026, 16:26, at the iPad: "in the draw
// panel … I need to have editing for the wheels, like selecting a wheel. I should be able to … move it around") ----
// The list his note belongs to: every thing that stands (a wheel, a cannon, a pulse), under every hand (a mouse, a
// finger, a pencil), in every chart of a flat, a round and a hyperbolic surface (the charts are the page's own, those of
// the view's card and the half-plane), at his screens. Here: on the laptop under a mouse, every chart of 2222, ∗532 and ∗237 with a wheel, and the
// first chart of each with all three things, and ∗2222, which opens with the scissors on; on the iPad under a finger, his own view of 2222 and the first chart of
// the two others, with the taps and the second finger; on the iPad under a pencil and on the Pixel 10 under a finger,
// a view each. The pointers are the browser's own (a pencil is a mouse event it is told is a pen's), not his devices.
// tools/draw-sweep.mjs does the carrying and the sizing over every surface and chart; test/draw-edit.test.js holds the
// rules with no browser.
// One copy of the chosen thing shows the two places, the one the hand last touched. For some hours of that day every
// copy did: on a pattern of many copies the places that took the thing lay all over the picture, and a stroke meant
// to stand a second thing carried the first instead (the whole ratchet said so: the pencil's check stood one wheel
// where three were asked); on a phone no copy had the room to show them. So the picture is asked place by place.
section('In Draw a thing that is chosen is carried by its middle and sized by its end: a wheel, a cannon and a pulse, under a mouse, a finger and a pencil, in the charts of a flat, a round and a hyperbolic surface; each is one step of undo, a tap on it lets it go, and a drag that begins off its two places still stands a new thing (his note of Mon 14 Dec 2026, 16:26)', async () => {
  const err0 = errors.length;
  // (what failed, by what it is about; and how many times each was asked)
  const bad = { grip: [], carry: [], undo: [], size: [], tap: [], fresh: [], second: [], marks: [], view: [], one: [], other: [] };
  const n = { views: 0, gray: 0, things: 0, carry: 0, size: 0, tap: 0, drift: 0, fresh: 0, second: 0, marks: 0, one: 0, asked: 0, other: 0, charts: new Set(), hands: new Set(), kinds: new Set() };
  const GRIP = 22, HIT = 18;                 // (draw-hand.js: GRIP_PX and HIT_PX, how near a press takes a place and a thing)
  const HIS_VIEW = 'k=2222&e=01.32_2_0_0&print=draw&marks=0&v=-0.7628635_0.0928412_0';
  const same = (a, b, tol = 0) => !!a && !!b && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol);

  /**
   * One screen under one hand. `visits`: [{ hash, charts ('all', 'first', or a list), tools (for the first chart;
   * the rest get the wheel alone), taps, second, fresh }].
   */
  const screen = async (devId, hand, visits) => {
    const [device] = pickDevices(devId);
    for (const v of visits) {
      const { ctx, page: P } = await openBare(contextOf(device), v.hash);
      await P.waitForFunction(() => { const d = window.orbiflow.draw(); return d.on && d.drawn > 0; }, null, { timeout: 15000 });
      await rest(P);
      const cdp = hand === 'mouse' ? null : await ctx.newCDPSession(P);
      const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i + 1 })) });
      const pen = (type, [x, y], buttons) => cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1, pointerType: 'pen', force: 0.5 });
      // (a press at the first place, through the others, and a release at the last)
      const drag = async (pts) => {
        if (hand === 'pen') {
          await pen('mousePressed', pts[0], 1); await waitFrames(P, 2);
          for (const p of pts.slice(1)) { await pen('mouseMoved', p, 1); await waitFrames(P, 1); }
          await pen('mouseReleased', pts[pts.length - 1], 0);
        } else if (hand === 'touch') {
          await touch('touchStart', [pts[0]]); await waitFrames(P, 2);
          for (const p of pts.slice(1)) { await touch('touchMove', [p]); await waitFrames(P, 1); }
          await touch('touchEnd', []);
        } else {
          await P.mouse.move(pts[0][0], pts[0][1]); await P.mouse.down(); await waitFrames(P, 2);
          for (const p of pts.slice(1)) { await P.mouse.move(p[0], p[1]); await waitFrames(P, 1); }
          await P.mouse.up();
        }
        await waitFrames(P, 3);
      };
      const line = (a, b, k = 6) => Array.from({ length: k + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / k, a[1] + ((b[1] - a[1]) * i) / k]);
      const add = (a, b, k = 1) => [a[0] + k * b[0], a[1] + k * b[1]];
      const act = (what, arg) => P.evaluate(([w, a]) => window.orbiflow.drawDo(w, a), [what, arg]);
      const items = () => act('items');
      const chosen = () => P.evaluate(() => (window.orbiflow.draw().ui || {}).picked || null);
      const grip = (p) => act('grip', p);
      // (the picture asked place by place, every `step` px, where a press reaches it: what a press there would take the
      // chosen thing by. { move, size (how many places said each), moveFar, sizeFar (the farthest of them from the
      // places `a` and `e`), asked })
      const asked = (box, a, e, step = 11) => P.evaluate(([bx, by, bw, bh, a2, e2, st]) => {
        const out = { move: 0, size: 0, moveFar: 0, sizeFar: 0, asked: 0 };
        for (let y = by + st / 2; y < by + bh; y += st) for (let x = bx + st / 2; x < bx + bw; x += st) {
          const el = document.elementFromPoint(x, y);
          if (!el || el.tagName !== 'CANVAS') continue;
          out.asked++;
          const w = window.orbiflow.drawDo('grip', [x, y]);
          if (w === 'move') { out.move++; out.moveFar = Math.max(out.moveFar, Math.hypot(x - a2[0], y - a2[1])); }
          else if (w === 'size') { out.size++; out.sizeFar = Math.max(out.sizeFar, Math.hypot(x - e2[0], y - e2[1])); }
        }
        return out;
      }, [box.x, box.y, box.w, box.h, a, e, step]);
      // (the print's own canvas at a place of the window, where that canvas is the one that shows: [r, g, b, a], or null)
      const inkAt = (p) => P.evaluate(([x, y]) => {
        const cv = document.getElementById('drawing');
        if (!cv || cv.hidden || !cv.width) return null;
        let g = null;
        try { g = cv.getContext('2d'); } catch { g = null; }
        if (!g) return null;
        const r = cv.getBoundingClientRect(), k = cv.width / Math.max(1, r.width);
        const px = Math.round((x - r.left) * k), py = Math.round((y - r.top) * k);
        if (px < 0 || py < 0 || px >= cv.width || py >= cv.height) return null;
        return Array.from(g.getImageData(px, py, 1, 1).data);
      }, p);
      const white = (c) => !!c && c[0] >= 235 && c[1] >= 235 && c[2] >= 235 && c[3] >= 200;

      // (every view of the surface, as the view's card has them: the short list under the views' key has had three and the
      // one in front since Thu 17 and Sun 20 Dec 2026. A view with no Draw is gray in both and says why, the radial ones
      // since Sat 19 Dec, and is not taken. The half-plane is in neither any more, and a link still opens it)
      const head = await P.evaluate(() => {
        const o = window.orbiflow, s = o.state();
        o.viewCard.open();
        const { views } = o.viewCard.state();
        o.viewCard.close();
        return { sig: s.sig, kind: s.kind, chart: s.chart, charts: [...views.filter((x) => !x.why).map((x) => x.id), ...(s.kind === 'H' ? ['uhp'] : [])], gray: views.filter((x) => x.why).map((x) => x.id) };
      });
      const charts = v.charts === 'all' ? head.charts : v.charts === 'first' || !v.charts ? [head.chart] : v.charts;
      for (const c of v.charts === 'all' ? head.gray : []) {
        await P.evaluate((k) => window.orbiflow.setChart(k), c);
        const now = await P.evaluate(() => window.orbiflow.state().chart);
        n.gray++;
        if (now !== head.chart) { bad.view.push(`${devId} ${hand} ${head.sig}: ${c} is gray under Draw, and the page takes it (${now})`); await P.evaluate((k) => window.orbiflow.setChart(k), head.chart); }
      }
      let first = true;
      for (const chart of charts) {
        const where = `${devId} ${hand} ${head.sig} ${chart}`;
        if (chart !== head.chart || !first) { await P.evaluate((c) => window.orbiflow.setChart(c), chart); await waitFrames(P, 10); await rest(P); }
        const st = await P.evaluate(() => { const d = window.orbiflow.draw(), s = window.orbiflow.state(); return { on: !!d.on, drawn: d.drawn || 0, chart: s.chart, print: s.print }; });
        if (!(st.on && st.print === 'draw' && st.chart === chart)) { bad.view.push(`${where}: the page shows ${st.print} in ${st.chart}`); first = false; continue; }
        n.views++; n.charts.add(`${head.kind} ${chart}`); n.hands.add(hand); n.kinds.add(head.kind);
        const box = await P.evaluate(() => { const r = document.getElementById('c2').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
        const cx = box.x + box.w / 2, cy = box.y + box.h / 2, u = Math.min(box.w, box.h) / 10;
        // (the stroke that makes a thing: long enough for a finger on a phone too)
        const L = Math.max(0.55 * u, 44), row = [cx, cy - 1.2 * u];
        const MADE = {
          wheel: [add(row, [-2.4 * L, 0]), [L, 0]],
          pulse: [add(row, [-0.4 * L, -0.1 * L]), [0.9 * L, 0.3 * L]],
          cannon: [add(row, [1.5 * L, -0.2 * L]), [0.8 * L, 0.6 * L]],
        };
        await act('clear'); await waitFrames(P, 2);
        for (const tool of first && v.tools ? v.tools : ['wheel']) {
          const [A, way] = MADE[tool], B = add(A, way), key = tool === 'wheel' ? 'r' : 'speed', tag = `${where} ${tool}`;
          const one = async (id) => (await items()).find((x) => (id ? x.id === id : x.type === tool));
          await act('tool', tool); await act('ink', 'c2');
          const count0 = (await items()).length;
          await drag(line(A, B));
          const was = await one();
          if (!was || (await items()).length !== count0 + 1 || (await chosen()) !== was.id) { bad.view.push(`${tag}: a drag stood ${(await items()).length - count0} things and chose ${(await chosen()) === (was && was.id) ? 'it' : 'another or none'}`); continue; }
          n.things++;
          const id = was.id;

          // 1. the two places: its middle carries it, its end sizes it
          const gm = await grip(A);
          let E = (await grip(B)) === 'size' ? B : null;
          // (a size that met its limit has its end nearer or farther along the heading than where the hand let go)
          for (let t = 0.3; !E && t <= 4; t += 0.05) if ((await grip(add(A, way, t))) === 'size') E = add(A, way, t + 0.05);
          if (gm !== 'move' || !E) bad.grip.push(`${tag}: a press on its middle takes it by "${gm}", ${E ? 'its end is found' : 'no place along its heading takes it by its end'}`);

          // 1b. and nowhere else: of the whole picture, only the places about that middle and that end take the thing.
          //     (Peirce's square shows a place of the sphere once in every square of it that is on the screen, and Lee's
          //     triangle in every triangle)
          if (E && chart !== 'peirce' && chart !== 'lee') {
            const q = await asked(box, A, E), most = 1.5 * GRIP + 11;
            n.one++; n.asked += q.asked;
            if (!(q.move > 0 && q.size > 0 && q.moveFar <= most && q.sizeFar <= most)) {
              bad.one.push(`${tag}: of ${q.asked} places asked, ${q.move} take it by its middle (the farthest ${q.moveFar.toFixed(0)} px from the middle he made) and ${q.size} by its end (the farthest ${q.sizeFar.toFixed(0)} px from that end), where ${most.toFixed(0)} px is the most`);
            }
          }

          // (where a tap on the thing off its middle chooses it: a cannon and a pulse at their middle; a wheel within its
          // rim, on the copy he made where some place does so, and `mark` the middle of the copy that tap marks. The
          // copies of a pattern overlap, and a tap goes to the copy whose middle is nearest it: on the globe of ∗532 a
          // tap at 0.8 of a wheel's radius, towards its end, is nearer a mirrored copy's middle than its own, and on the
          // Pixel 10's disc of ∗237 every place of the wheel off its middle is. Peirce's square shows a place more than
          // once, and the door gives one of its places there)
          let body = tool === 'wheel' ? null : A, mark = A, other = null;
          if (tool === 'wheel') {
            if (chart === 'peirce') body = add(A, way, 0.8);
            for (const t of [0.8, 0.65, 0.5]) for (const ang of [0, 180, 90, 270]) {
              if (body) break;
              const c0 = Math.cos((ang * Math.PI) / 180), s0 = Math.sin((ang * Math.PI) / 180), Q = add(A, [t * (way[0] * c0 - way[1] * s0), t * (way[0] * s0 + way[1] * c0)]);
              if (Math.hypot(Q[0] - A[0], Q[1] - A[1]) < GRIP + 4) continue;
              const c = await act('copy', Q);
              if (!c || !(await act('hit', Q)).includes(id)) continue;
              if (Math.hypot(c[0] - A[0], c[1] - A[1]) <= 2) body = Q;
              else if (!other) other = { at: Q, c };
            }
            if (!body && other) { body = other.at; mark = other.c; }
            if (!body) { bad.tap.push(`${tag}: no place of the wheel within its rim and off its middle chooses it`); body = add(A, way, 0.8); }
          }

          // 2. the marks, where the print's own canvas shows: a dot of some 5 px at the chosen thing's middle (and, at
          //    the end of this thing's turn, none there once another tool is in hand, which lets the thing go)
          const at3 = [[3, 0], [-3, 0], [0, 3], [0, -3]], at12 = [[12, 0], [-12, 0], [0, 12], [0, -12]];
          const mid = await inkAt(A), near = [], far = [];
          if (mid) {
            for (const d of at3) near.push(white(await inkAt(add(A, d))));
            for (const d of at12) far.push(white(await inkAt(add(A, d))));
          }

          // 3. carried by its middle: the same thing at another place, still chosen, nothing more in the drawing
          const A2 = add(A, [0.75 * L, 0.7 * L]);
          await drag(line(A, A2));
          const went = await one(id), moved = went ? Math.hypot(...went.at.map((x, i) => x - was.at[i])) : 0;
          n.carry++;
          if (!(went && moved > 1e-6 && (await items()).length === count0 + 1 && (await chosen()) === id && (await grip(A2)) === 'move' && went[key] === was[key])) {
            bad.carry.push(`${tag}: ${went ? `moved by ${moved.toExponential(1)}, ${(await items()).length - count0} things, ${(await chosen()) === id ? 'chosen' : 'let go'}, a press where the hand let go takes it by "${await grip(A2)}", its ${key} ${was[key]} to ${went[key]}` : 'the thing is gone'}`);
          }
          // 4. one step of undo puts it back to the last digit, and redo carries it again
          await act('undo'); await waitFrames(P, 2);
          const back = await one(id);
          await act('redo'); await waitFrames(P, 2);
          const again = await one(id);
          await act('undo'); await waitFrames(P, 2);
          const back2 = await one(id);
          if (!(back && same(back.at, was.at) && same(back.aim, was.aim) && again && went && same(again.at, went.at) && back2 && same(back2.at, was.at) && (await chosen()) === id && (await items()).length === count0 + 1)) {
            bad.undo.push(`${tag}: after undo it is ${back && same(back.at, was.at) && same(back.aim, was.aim) ? 'back' : 'not back'}, after redo ${again && went && same(again.at, went.at) ? 'carried again' : 'not where the hand left it'}, ${(await chosen()) === id ? 'chosen' : 'let go'}`);
          }

          // 5. sized by its end: drawn out by half again, its middle where it was; and undone
          if (E) {
            const E2 = add(A, [E[0] - A[0], E[1] - A[1]], 1.5);
            await drag(line(E, E2));
            const big = await one(id);
            n.size++;
            if (!(big && big[key] > 1.15 * was[key] && same(big.at, was.at, 1e-9) && (await items()).length === count0 + 1 && (await chosen()) === id && (await grip(E2)) === 'size')) {
              bad.size.push(`${tag}: its end drawn out by half: ${key} ${was[key].toPrecision(4)} to ${big ? big[key].toPrecision(4) : 'nothing'}${big && !same(big.at, was.at, 1e-9) ? ', its middle moved' : ''}, a press where the hand let go takes it by "${await grip(E2)}"`);
            }
            await act('undo'); await waitFrames(P, 2);
            const small = await one(id);
            if (!(small && small[key] === was[key] && same(small.aim, was.aim))) bad.undo.push(`${tag}: undo does not give it its size back (${key} ${small ? small[key] : 'gone'} for ${was[key]})`);
          }

          // 6. a press that does not move: on the chosen thing it lets it go, on the thing again it chooses it; and a
          //    tap that drifts as a finger's does (7 px; 3 for a mouse and a pencil) chooses too, and stands nothing
          if (v.taps) {
            const drift = hand === 'touch' ? 7 : 3;
            await drag([A, A]);
            const let1 = await chosen();
            await drag([body, body]);
            const got1 = await chosen();
            await drag([mark, mark]);
            const let2 = await chosen();
            await drag([body, add(body, [drift, 0]), add(body, [drift, 2])]);
            const got2 = await chosen(), count = (await items()).length;
            // (the marks back on the copy he made, for what follows: let go on the copy that has them, and chosen again
            // by the middle he made)
            if (mark !== A && got2 === id) { await drag([mark, mark]); await drag([A, A]); }
            n.tap++; n.drift++;
            if (!(let1 === null && got1 === id && let2 === null && got2 === id && count === count0 + 1)) {
              bad.tap.push(`${tag}: a tap on its middle ${let1 === null ? 'lets it go' : 'keeps it'}, a tap on it ${got1 === id ? 'chooses it' : 'does not choose it'}, a tap on the middle of the copy that has the marks ${let2 === null ? 'lets it go' : 'keeps it'}, a tap that drifts ${drift} px ${got2 === id ? 'chooses it' : 'does not'}, ${count - count0} things where there was 1`);
            }
          }

          // 7. a drag that begins beside the chosen thing's two places stands a new thing as it did: inside a wheel,
          //    half a radius from its hub; just behind a cannon or a pulse
          if (v.fresh) {
            const long = Math.hypot(way[0], way[1]);
            const C = tool === 'wheel' ? add(A, [-way[1] / long, way[0] / long], Math.max(0.5 * long, GRIP + 10)) : add(A, way, -(GRIP + 16) / long);
            if ((await grip(C)) === '') {
              await drag(line(C, add(C, tool === 'wheel' ? [0.7 * L, 0] : [-way[1], way[0]], tool === 'wheel' ? 1 : 0.7 * L / long)));
              const now = (await items()).filter((x) => x.type === tool).length, other = await chosen();
              n.fresh++;
              if (!(now === 2 && other && other !== id)) bad.fresh.push(`${tag}: a drag begun beside its two places left ${now} of them and chose ${other === id ? 'the old one' : other ? 'the new one' : 'none'}`);
              await act('undo'); await waitFrames(P, 2);
              // (the first is chosen again by a tap on it, for what follows)
              if ((await chosen()) !== id) await drag([A, A]);
            } else bad.fresh.push(`${tag}: a place beside its two places takes it by "${await grip(C)}"`);
          }

          // 7b. a tap on another copy of the chosen wheel brings the two places to that copy; it is carried from
          //     there; and a tap on the copy he made brings them back. (Peirce's square shows the copies more than once)
          if (v.other && tool === 'wheel' && chart !== 'peirce' && (await chosen()) === id) {
            // (the nearest place of the picture that is on a copy of this wheel whose middle stands well away from the
            // middle he made and from the place a tap takes the copy he made by: where the door says a tap marks it)
            const least = 2 * GRIP + 16;
            const T = await P.evaluate(([bx, by, bw, bh, ax, ay, qx, qy, lim, wid]) => {
              let best = null;
              for (let y = by + 24; y < by + bh - 24; y += 12) for (let x = bx + 24; x < bx + bw - 24; x += 12) {
                const d = Math.hypot(x - ax, y - ay), el = document.elementFromPoint(x, y);
                if ((best && d >= best.d) || !el || el.tagName !== 'CANVAS') continue;
                if (window.orbiflow.drawDo('grip', [x, y]) !== '' || !window.orbiflow.drawDo('hit', [x, y]).includes(wid)) continue;
                const c = window.orbiflow.drawDo('copy', [x, y]);
                if (c && Math.hypot(c[0] - ax, c[1] - ay) >= lim && Math.hypot(c[0] - qx, c[1] - qy) >= lim && window.orbiflow.drawDo('grip', c) === '') best = { d, at: [x, y], c };
              }
              return best;
            }, [box.x, box.y, box.w, box.h, A[0], A[1], body[0], body[1], least, id]);
            if (T) {
              n.other++;
              await drag([T.at, T.at]);
              const kept = (await chosen()) === id && (await items()).length === count0 + 1;
              const M2 = T.c, there = await grip(M2), home = await grip(A);
              let carried = false, back = false, by = '';
              if (kept && there === 'move' && home === '') {
                const to = add(M2, [0.5 * L, -0.4 * L]);
                await drag(line(M2, to));
                const went2 = await one(id);
                carried = !!went2 && Math.hypot(...went2.at.map((x, i) => x - was.at[i])) > 1e-6 && (await chosen()) === id && (await grip(to)) === 'move' && (await items()).length === count0 + 1;
                await act('undo'); await waitFrames(P, 2);
                // (a tap on the copy he made, off its middle where a tap there marks it and that place takes nothing
                // now; else on its middle)
                const tapAt = mark === A && (await grip(body)) === '' ? body : A;
                by = tapAt === body ? 'off its middle' : 'on its middle';
                await drag([tapAt, tapAt]);
                back = (await chosen()) === id && (await grip(A)) === 'move' && (await grip(M2)) === '';
              }
              if (!(kept && carried && back)) {
                bad.other.push(`${tag}: a tap on another copy ${kept ? 'keeps it chosen' : 'lets it go or stands a thing'}, that copy's middle (${Math.hypot(M2[0] - A[0], M2[1] - A[1]).toFixed(0)} px from the middle he made) is then taken by "${there}" and the middle he made by "${home}", it is ${carried ? 'carried from the other copy' : 'not carried from there'}, and a tap on the copy he made${by ? ` ${by}` : ''} ${back ? 'brings them back' : 'does not bring them back'}`);
              }
              if ((await chosen()) !== id) await drag([A, A]);
            }
          }

          // 8. a second finger that comes down while the thing is carried: the two hold the picture, and the thing is
          //    where it was, with no step of undo for it (one undo takes the thing itself away)
          if (v.second && hand === 'touch' && (await chosen()) === id) {
            const half = add(A, [0.45 * L, 0.4 * L]), Q = add(A, [2.2 * L, 2.6 * L]);
            await touch('touchStart', [A]); await waitFrames(P, 2);
            for (const p of line(A, half, 4).slice(1)) { await touch('touchMove', [p]); await waitFrames(P, 1); }
            await touch('touchStart', [half, Q]); await waitFrames(P, 2);
            await touch('touchEnd', []); await waitFrames(P, 3);
            await rest(P);
            const still = await one(id), kept = (await items()).length;
            await act('undo'); await waitFrames(P, 2);
            const less = (await items()).length;
            await act('redo'); await waitFrames(P, 2);
            n.second++;
            if (!(still && same(still.at, was.at) && kept === count0 + 1 && less === count0)) {
              bad.second.push(`${tag}: after the second finger it ${still && same(still.at, was.at) ? 'is where it was' : 'has moved'}, and one undo leaves ${less - count0} of it (0 where the carry made no step)`);
            }
          }

          // (2, its other half: the thing is where it was made, and with the pen in hand it is let go)
          if (mid) {
            const here = await one(id);
            await act('tool', 'pen'); await waitFrames(P, 3);
            const bare = await inkAt(A);
            n.marks++;
            if (!(white(mid) && near.every(Boolean) && far.filter(Boolean).length <= 2 && here && same(here.at, was.at) && !white(bare))) {
              bad.marks.push(`${tag}: at its middle the canvas has ${mid.join(',')}, white ${near.filter(Boolean).length} of 4 at 3 px and ${far.filter(Boolean).length} of 4 at 12 px, and ${bare ? bare.join(',') : 'nothing'} with the pen in hand${here && same(here.at, was.at) ? '' : ' (the thing is not where it was made)'}`);
            }
          }
        }
        first = false;
      }
      await ctx.close();
    }
  };

  const ALL = ['wheel', 'cannon', 'pulse'];
  await screen('laptop', 'mouse', [
    { hash: 'k=2222&print=draw&marks=0', charts: 'all', tools: ALL, taps: true, fresh: true, other: true },
    { hash: 'k=*532&print=draw&marks=0', charts: 'all', tools: ALL, taps: true, fresh: true, other: true },
    { hash: 'k=*237&print=draw&marks=0', charts: 'all', tools: ALL, fresh: true, other: true },
    // (a surface that opens with the scissors on, whose mirrors are within a tap's reach of about a quarter of the
    // picture: the cut view takes a tap on its marks, and a tap on a thing of the tool in hand is the thing's)
    { hash: 'k=*2222&print=draw&marks=0', charts: 'first', tools: ALL, taps: true, fresh: true, other: true },
  ]);
  await screen('ipad-chrome', 'touch', [
    { hash: HIS_VIEW, charts: 'first', tools: ALL, taps: true, second: true, fresh: true, other: true },
    { hash: 'k=*532&print=draw&marks=0', charts: 'first', tools: ['wheel'], taps: true, second: true, other: true },
    { hash: 'k=*237&print=draw&marks=0', charts: 'first', tools: ['wheel'], taps: true, other: true },
    // (a pattern of many copies, the pencil check's own: twelve copies to a cell)
    { hash: 'k=*632&print=draw&marks=0', charts: 'first', tools: ALL, fresh: true, other: true },
    { hash: 'k=*2222&print=draw&marks=0', charts: 'first', tools: ['wheel'], taps: true },
  ]);
  await screen('ipad-chrome', 'pen', [
    { hash: 'k=*532&print=draw&marks=0', charts: 'first', tools: ALL, taps: true, fresh: true },
  ]);
  await screen('pixel-10', 'touch', [
    { hash: 'k=2222&print=draw&marks=0', charts: 'first', tools: ALL, taps: true, second: true, fresh: true, other: true },
    // (a phone, where the copies crowd: the disc of ∗237 and the far side of a sphere's flat chart)
    { hash: 'k=*237&print=draw&marks=0', charts: 'first', tools: ALL, fresh: true },
    { hash: 'k=*532&print=draw&marks=0', charts: ['stereo'], tools: ALL, fresh: true },
  ]);

  const said = (list) => list.slice(0, 4).join('; ') + (list.length > 4 ? `; and ${list.length - 4} more` : '');
  const swept = `${n.views} views (${[...n.charts].length} charts of ${[...n.kinds].sort().join(', ')}; ${[...n.hands].join(', ')})`;
  ok(!bad.view.length && n.views >= 14 && n.kinds.size === 3 && n.hands.size === 3 && n.things >= 20,
    `Draw stands a wheel, a cannon and a pulse by a press and a drag, and the one just stood is the chosen thing, in ${swept}: ${n.things} things`, said(bad.view));
  ok(!bad.grip.length && n.things >= 20,
    'a press on the chosen thing\'s middle is said to carry it and a press on its end to size it, for each of them', said(bad.grip));
  ok(!bad.carry.length && n.carry >= 20,
    `carried by its middle (${n.carry} times) the thing is the same one at another place, as large as it was, still chosen, with nothing more in the drawing, and its middle is where the hand let go`, said(bad.carry));
  ok(!bad.size.length && n.size >= 20,
    `its end drawn out by half (${n.size} times) makes it larger and leaves its middle where it was, and the end is where the hand let go`, said(bad.size));
  ok(!bad.undo.length,
    'a carry and a sizing are one step of undo each: undo puts the thing back to the last digit and leaves it chosen, and redo carries it again', said(bad.undo));
  ok(!bad.tap.length && n.tap >= 8,
    `a tap on the chosen thing lets it go and a tap on it chooses it again (${n.tap} things), and a tap that drifts as a finger's does (7 px) chooses it and stands nothing`, said(bad.tap));
  ok(!bad.one.length && n.one >= 20,
    `one copy of the chosen thing shows the two places, the one he made: of the whole picture, asked every 11 px (${n.asked} places over ${n.one} things), only the places about that middle and that end take it`, said(bad.one));
  ok(!bad.fresh.length && n.fresh >= 20,
    `a stroke that begins beside the chosen thing's two places (inside a wheel; just behind a cannon or a pulse) stands a new thing as it did, on a pattern of many copies and on a phone too (${n.fresh} things)`, said(bad.fresh));
  ok(!bad.other.length && n.other >= 8,
    `a tap on another copy of the chosen wheel keeps it chosen and brings the two places to that copy, it is carried from there, and a tap on the copy he made brings them back (${n.other} views)`, said(bad.other));
  ok(!bad.second.length && n.second >= 3,
    `a second finger that comes down while the thing is carried leaves it where it was, with no step of undo (${n.second} times)`, said(bad.second));
  ok(!bad.marks.length && n.marks >= 12,
    `the chosen thing's middle is a white dot of some 5 px on the print's own canvas, in a flat chart and on the globe alike, and is not there with the pen in hand (${n.marks} things read)`, said(bad.marks));
  ok(errors.length === err0, 'nothing is logged while a thing is carried and sized', errors.slice(err0).join(' | '));
}, 60);
