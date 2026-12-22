// present-times: a native Metal app that asks the system when each of its frames was presented.
//
// A control for the recorder. gtcap counts the frames that reached the screen by recording it, and recording
// is itself work for the window server at every refresh. This app draws one frame per refresh into a small
// CAMetalLayer and keeps CAMetalDrawable.presentedTime for each: the time the frame went on the display. A step
// of two refreshes between frames presented one after the other is a refresh at which this app's picture did
// not change, with no recording running.
//
//   swiftc -O -o present-times present-times.swift
//   ./present-times [--display ID] [--seconds 60] [--origin X,Y] [--size W,H] [--out FILE.csv] [--no-activate]
//                   [--bare] [--alpha A] [--transaction] [--phase MS] [--stream [--tag NAME]]
//   ./present-times --displays
//
//   --origin X,Y   the window's top left corner, in points from the display's top left (default 1700,150)
//   --size W,H     the size of its content (default 160,90)
//   --out FILE     every frame: index, when it was handed over, when it was presented (mach host time, ns; 0 = never)
//   --no-activate  do not come to the front as the active app (the window still floats above the others)
//   --bare         a window with no title bar that takes no click, above the menu bar and the Dock and on every Space
//                  (--origin is then its own top left corner)
//   --alpha A      how opaque the picture is, 0.01 to 1 (default 1; below 1 the two grays are 0.4 and 0.6 of it)
//   --stream       say it as it happens, a line of JSON for each thing, until stopped (or for --seconds):
//                    {"t":"start", ...}                    the window is up: the display, its refresh, where the window is
//                    {"t":"held","atMs":..,"n":..}         a refresh (n of them in a row) at which the picture did not change
//                    {"t":"lost","atMs":..}                a frame that was never presented, between frames that were
//                                                          (both carry "own": true when the counter itself was late)
//                    {"t":"beat","presenting":..,"ready":..}  twice a second: are frames being presented, and judged
//                  every line carries "w" (--tag), "display" and "nowMs"; the times are mach host time in ms.
//                  It stops when the one that started it is gone, and when the displays change.
//   --tag NAME     what "w" says in those lines (two counters on one display are told apart by it)
//   --transaction  hand each frame to the window server as a Core Animation transaction (CAMetalLayer's
//                  presentsWithTransaction), the way a browser's pictures and most apps' go, in place of the layer's
//                  own queue of frames. A queued frame waits its turn when the window server leaves a composite out;
//                  a frame in a transaction is replaced by the next one and never presented.
//   --phase MS     draw each frame that long after the display's tick (0 to 15; default 0: at once)
//   --displays     list the displays as JSON (id, name, x, y, w, h in points from the main display's top left, hz) and stop
//
// The picture is one flat gray that changes by a hair from frame to frame: enough for the window server to have a
// new frame at every refresh, and nothing that flickers.
//
// Set beside the recorder's log of the display on 4 Dec 2026 (present-check.py log, 149 s; and five minutes with two
// counters of each form, a Core Animation window whose frames the recorder reads, and the log, all at once). What
// was seen, 16 events in 448 s beside the log:
//   - A step is the display's: two counters in opposite corners, each its own process, stepped at the same refresh
//     every time (12 of 12 beside the log, 19 of 19 in five minutes with nothing recording), in either form.
//   - The recorder does not see every one: at 3 of those 12 it had a row for that refresh, received 8 to 16 ms later
//     than usual, with this window among what had changed. And it has refreshes with no composite at which a
//     counter with a queue does not step: 4 of the 16 events. At the two of those that fell in the run with every
//     instrument, a frame handed over as a transaction was never presented and the Core Animation window lost one.
//   - So the two forms see different things. A queue (the default) sees the refreshes at which the display kept
//     its old picture: 12 of the 16. --transaction sees those as steps, and the composites left out as frames never
//     presented: all 8 of the 8 events of the run it was in, the two counters alike at each; the Core Animation
//     window lost one frame at each of the 8.
//   - Why, as far as it was understood (a reading, not measured on the glass): the window server finishes a
//     composite too late for its refresh, so the display keeps the old picture; then, at once or some seconds later,
//     it leaves one composite out and is back in step. A frame in a queue is shown a refresh late in between
//     (handover to screen 3.9 refreshes for 2.9); a frame in a transaction is replaced by the next one.
//   - A transaction is taken about 8 ms after the display's tick: a counter that draws 8 ms late (--phase 8) misses
//     its turn at one refresh in thirty by its own doing. The counter draws at the tick.
//   - One event can be booked a refresh apart by two instruments: the recorder's row carries the refresh a frame
//     was meant for, presentedTime the one it was shown at.
// At each step the late frame had been handed over on time, a refresh after the one before: the app was not late.
// A covered or locked window gets no presented time at all (the screen must be unlocked).
// present-check.py runs it with and without the recorder; README.md, "With nothing recording".
//
// present-live.mjs runs it with --stream --bare --transaction, two of them on each display, and passes what both saw
// on to a page
// (the line at the top of Orbiflow): README.md, "For a page to listen to".

import AppKit
import Metal
import QuartzCore
import CoreVideo

func argValue(_ name: String) -> String? {
  let a = CommandLine.arguments
  if let i = a.firstIndex(of: name), i + 1 < a.count { return a[i + 1] }
  return nil
}
func argPair(_ name: String) -> (Double, Double)? {
  guard let s = argValue(name) else { return nil }
  let v = s.split(separator: ",").compactMap { Double($0) }
  return v.count == 2 ? (v[0], v[1]) : nil
}
let quietMode = CommandLine.arguments.contains("--no-activate")
let streamMode = CommandLine.arguments.contains("--stream")
let bareMode = CommandLine.arguments.contains("--bare")
let alpha = min(1.0, max(0.01, Double(argValue("--alpha") ?? "1") ?? 1))
let tag = argValue("--tag") ?? "0"
let transactionMode = CommandLine.arguments.contains("--transaction")
// (--phase MS: each frame is drawn that long after the display's tick, 0 to 15 ms; two counters at different
// phases do not miss a composite for the same reason of their own)
let phaseUs = UInt32(max(0, min(15.0, Double(argValue("--phase") ?? "0") ?? 0)) * 1000)

var machInfo = mach_timebase_info_data_t()
mach_timebase_info(&machInfo)
func hostNs() -> UInt64 { return mach_absolute_time() * UInt64(machInfo.numer) / UInt64(machInfo.denom) }

func screenID(_ s: NSScreen) -> UInt32 { return (s.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value ?? 0 }
/** A display as a page knows it: points from the main display's top left, y down. */
func screenInfo(_ s: NSScreen) -> [String: Any] {
  let id = screenID(s), top = NSScreen.screens.first?.frame.height ?? s.frame.height
  var hz = Double(s.maximumFramesPerSecond)
  if let m = CGDisplayCopyDisplayMode(id), m.refreshRate > 0 { hz = m.refreshRate }
  return ["id": Int(id), "name": s.localizedName, "x": Double(s.frame.minX), "y": Double(top - s.frame.maxY), "w": Double(s.frame.width), "h": Double(s.frame.height),
          "scale": Double(s.backingScaleFactor), "hz": hz, "main": s === NSScreen.screens.first, "builtin": CGDisplayIsBuiltin(id) != 0]
}
let outLock = NSLock()
/** One line of JSON on the standard output, at once. When nobody reads it any more, stop. */
func emit(_ obj: [String: Any]) {
  guard let d = try? JSONSerialization.data(withJSONObject: obj, options: [.sortedKeys]), let s = String(data: d, encoding: .utf8) else { return }
  outLock.lock()
  let ok = fputs(s + "\n", stdout) >= 0 && fflush(stdout) == 0
  outLock.unlock()
  if !ok { exit(0) }
}
if CommandLine.arguments.contains("--displays") {
  emit(["displays": NSScreen.screens.map { screenInfo($0) }])
  exit(0)
}

final class MetalView: NSView {
  let metal = CAMetalLayer()
  override func makeBackingLayer() -> CALayer { return metal }
}

struct Row { var index: Int; var handedNs: UInt64; var presentedNs: UInt64 }

final class Counter {
  let layer: CAMetalLayer
  let queue: MTLCommandQueue
  let lock = NSLock()
  var rows: [Row] = []
  var n = 0
  var noDrawable = 0
  // (--stream: the answers in the order of the frames, and what is known as they come)
  var display = 0
  var pending: [Int: UInt64] = [:]
  var nextIdx = 0
  var lastP: UInt64 = 0
  var T = 1e9 / 60                 // (the refresh, ns: begun from the display's own word, then followed)
  var warm = 60                    // (frames still to come before a step is called a held refresh: the start, and after a gap)
  var presentedN = 0, neverN = 0, neverRun = 0, heldN = 0, lostN = 0, ownN = 0, queued = 0, dropped = 0
  var handedAt: [Int: UInt64] = [:]            // (when each frame still awaited was handed over: was the counter itself late?)
  var oddSince = false              // (a frame handed over early or late since the last one presented: what follows is the counter's own doing)
  init(layer: CAMetalLayer, queue: MTLCommandQueue) { self.layer = layer; self.queue = queue }

  /** The frame i was presented at p (0: never). Called with the lock held. */
  func take(_ i: Int, _ p: UInt64) {
    pending[i] = p
    while true {
      if let q = pending[nextIdx] { pending.removeValue(forKey: nextIdx); step(nextIdx, q); nextIdx += 1 }
      else if pending.count > 8 { step(nextIdx, 0); nextIdx += 1 }           // (a frame whose answer never came)
      else { break }
    }
  }
  /** How long after the frame before it the frame i was handed over, in refreshes (1 when on time; 0 if not known). */
  func gapBefore(_ i: Int) -> Double {
    guard let a = handedAt[i - 1], let b = handedAt[i], b > a else { return 0 }
    return Double(b - a) / T
  }
  func step(_ i: Int, _ p: UInt64) {
    defer { handedAt.removeValue(forKey: i - 2) }
    // (the counter hands a frame over at every tick; one that came more than 0.3 of a refresh early or late can
    // miss its turn, or take another's, by the counter's own doing)
    let gap = gapBefore(i)
    if gap > 0 && (gap > 1.3 || gap < 0.7) { oddSince = true }
    if p == 0 {
      neverN += 1; neverRun += 1
      // A frame that was never presented, between frames that were: the window server left it out. Unless the
      // counter did it itself: this frame handed over late, or the next one so soon after that it took its place.
      if warm == 0 && neverRun < 30 && lastP > 0 {
        let after = gapBefore(i + 1)
        let own = oddSince || (after > 0 && after < 0.7)
        if own { ownN += 1 } else { lostN += 1 }
        emit(["t": "lost", "w": tag, "display": display, "atMs": (Double(lastP) + T) / 1e6, "n": 1, "idx": i, "own": own, "nowMs": Double(hostNs()) / 1e6])
      }
      return
    }
    presentedN += 1
    if lastP > 0 && p > lastP {
      let d = Double(p - lastP), k = (d / T).rounded()
      if d > 0.5e9 || neverRun >= 30 { warm = 30 }                         // (back from a covered window or a sleeping display: no held refresh)
      else if k <= 1 { if abs(d - T) < 0.25 * T { T += (d - T) * 0.02 } }
      else if warm == 0 {
        // (the picture stayed a refresh longer. The counter's own doing if a frame since the last one presented was
        // handed over out of step; a queued frame waits its turn, so there only this frame's own lateness counts.)
        let own = transactionMode ? oddSince : gap > 1.5
        if own { ownN += 1 } else { heldN += Int(k) - 1 }
        emit(["t": "held", "w": tag, "display": display, "atMs": (Double(lastP) + T) / 1e6, "n": Int(k) - 1, "idx": i, "own": own, "nowMs": Double(hostNs()) / 1e6])
      }
    }
    oddSince = false
    if warm > 0 { warm -= 1 }
    neverRun = 0
    if p > lastP { lastP = p }
  }

  func drawOne() {
    guard let d = layer.nextDrawable() else { noDrawable += 1; return }
    guard let cb = queue.makeCommandBuffer() else { return }
    let pass = MTLRenderPassDescriptor()
    pass.colorAttachments[0].texture = d.texture
    pass.colorAttachments[0].loadAction = .clear
    pass.colorAttachments[0].storeAction = .store
    // (two grays a hair apart: a new frame, no flicker. A see-through picture takes two that still differ once
    // multiplied by its opacity: 0.4 and 0.6 of it, which at 0.04 are 4 and 6 of 255)
    let g = alpha < 1 ? (0.4 + 0.2 * Double(n & 1)) * alpha : 0.30 + 0.012 * Double(n & 1)
    pass.colorAttachments[0].clearColor = MTLClearColor(red: g, green: g, blue: g, alpha: alpha)
    if let enc = cb.makeRenderCommandEncoder(descriptor: pass) { enc.endEncoding() }
    let i = n
    n += 1
    let handed = hostNs()
    if streamMode { lock.lock(); handedAt[i] = handed; lock.unlock() }
    d.addPresentedHandler { [weak self] dr in
      guard let s = self else { return }
      let t = dr.presentedTime
      s.lock.lock()
      if streamMode { s.take(i, t > 0 ? UInt64(t * 1e9) : 0) } else { s.rows.append(Row(index: i, handedNs: handed, presentedNs: t > 0 ? UInt64(t * 1e9) : 0)) }
      s.lock.unlock()
    }
    if transactionMode {
      // (the frame goes to the window server as a Core Animation transaction, the way a browser's and most apps'
      // pictures do: a frame the window server did not take before the next one came is never presented)
      CATransaction.begin()
      CATransaction.setDisableActions(true)
      cb.commit()
      cb.waitUntilScheduled()
      d.present()
      CATransaction.commit()
      CATransaction.flush()
    } else {
      cb.present(d)
      cb.commit()
    }
  }

  func report(out: String?, startNs: UInt64) {
    lock.lock(); let all = rows.sorted { $0.index < $1.index }; lock.unlock()
    let shown = all.filter { $0.presentedNs > 0 }
    var d: [Double] = []
    for i in 1..<max(1, shown.count) { d.append(Double(shown[i].presentedNs) - Double(shown[i - 1].presentedNs)) }
    let sorted = d.sorted()
    guard !sorted.isEmpty else { print("present-times: no frame presented (\(all.count) handed over, \(noDrawable) without a drawable): is the screen locked, or the window covered?"); return }
    let T = sorted[sorted.count / 2]
    var by: [Int: Int] = [:]
    var passed = 0
    var at: [String] = []
    for i in 0..<d.count {
      let k = Int((d[i] / T).rounded())
      by[k, default: 0] += 1
      if k >= 2 {
        passed += k - 1
        if at.count < 60 { at.append(String(format: "%.2f", (Double(shown[i].presentedNs) + T - Double(startNs)) / 1e9)) }
      }
    }
    let secs = (Double(shown.last!.presentedNs) - Double(shown.first!.presentedNs)) / 1e9
    let never = all.count - shown.count
    // (do the presented times sit on a grid of whole refreshes? the spread of the 1-refresh steps says)
    let ones = d.filter { ($0 / T).rounded() == 1 }.sorted()
    let lo = ones.isEmpty ? 0 : ones[ones.count / 100], hi = ones.isEmpty ? 0 : ones[ones.count - 1 - ones.count / 100]
    print(String(format: "present-times: %d frames handed over in %.1f s, %d presented, %d never presented, %d times no drawable; refresh %.4f ms (1-refresh steps %.3f to %.3f ms, 1%% to 99%%)", all.count, secs, shown.count, never, noDrawable, T / 1e6, lo / 1e6, hi / 1e6))
    print("present-times: steps between frames presented, in refreshes: " + by.keys.sorted().map { "\($0): \(by[$0]!)" }.joined(separator: ", "))
    print(String(format: "present-times: refreshes passed over: %d (%.3f a second, one in %.1f s)", passed, Double(passed) / max(secs, 0.001), passed > 0 ? secs / Double(passed) : 0))
    if !at.isEmpty { print("present-times: at (s): " + at.joined(separator: " ")) }
    if let path = out {
      var text = "# present-times refreshNs=\(Int(T)) startNs=\(startNs)\nidx,handedNs,presentedNs\n"
      for r in all { text += "\(r.index),\(r.handedNs),\(r.presentedNs)\n" }
      try? text.write(toFile: path, atomically: true, encoding: .utf8)
    }
  }
}

let app = NSApplication.shared
app.setActivationPolicy(quietMode ? .accessory : .regular)
var target = NSScreen.main
if let idStr = argValue("--display"), let id = UInt32(idStr) {
  for s in NSScreen.screens {
    if (s.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value == id { target = s }
  }
}
let scr = target!
var size = NSSize(width: 160, height: 90)
if let v = argPair("--size") { size = NSSize(width: v.0, height: v.1) }
var topLeft = (1700.0, 150.0)
if let v = argPair("--origin") { topLeft = v }
let origin = NSPoint(x: scr.frame.minX + topLeft.0, y: scr.frame.maxY - topLeft.1 - (bareMode ? 0 : 28) - size.height)
let win = NSWindow(contentRect: NSRect(origin: origin, size: size), styleMask: bareMode ? [.borderless] : [.titled], backing: .buffered, defer: false)
win.title = "frame-truth: present times"
win.level = bareMode ? .statusBar : .floating
if bareMode {
  win.ignoresMouseEvents = true
  win.hasShadow = false
  win.collectionBehavior = [.canJoinAllSpaces, .stationary, .fullScreenAuxiliary, .ignoresCycle]
}
if alpha < 1 { win.isOpaque = false; win.backgroundColor = .clear }
let view = MetalView(frame: NSRect(origin: .zero, size: size))
view.wantsLayer = true
guard let dev = MTLCreateSystemDefaultDevice(), let queue = dev.makeCommandQueue() else { print("present-times: no Metal device"); exit(1) }
view.metal.device = dev
view.metal.pixelFormat = .bgra8Unorm
view.metal.framebufferOnly = true
view.metal.contentsScale = scr.backingScaleFactor
view.metal.drawableSize = CGSize(width: size.width * scr.backingScaleFactor, height: size.height * scr.backingScaleFactor)
view.metal.displaySyncEnabled = true
view.metal.presentsWithTransaction = transactionMode
if alpha < 1 { view.metal.isOpaque = false }
win.contentView = view
win.setFrameOrigin(origin)
if quietMode { win.orderFrontRegardless() } else {
  win.makeKeyAndOrderFront(nil)
  app.activate(ignoringOtherApps: true)
}
let counter = Counter(layer: view.metal, queue: queue)
let screenNo = screenID(scr) != 0 ? screenID(scr) : CGMainDisplayID()
counter.display = Int(screenNo)
var link: CVDisplayLink?
CVDisplayLinkCreateWithCGDisplay(screenNo, &link)
guard let cv = link else { print("present-times: no display link"); exit(1) }
let nominal = CVDisplayLinkGetNominalOutputVideoRefreshPeriod(cv)
if nominal.timeScale > 0 && nominal.timeValue > 0 { counter.T = 1e9 * Double(nominal.timeValue) / Double(nominal.timeScale) }
let drawQ = DispatchQueue(label: "present-times.draw", qos: .userInteractive)
CVDisplayLinkSetOutputHandler(cv) { _, _, _, _, _ in
  if streamMode {
    // (a counter that runs for hours: when the drawing is four refreshes behind, as under a locked screen, the
    // refresh is let go, and nothing is called a held refresh for the half second after)
    counter.lock.lock()
    if counter.queued >= 4 { counter.dropped += 1; counter.warm = 30; counter.lock.unlock(); return kCVReturnSuccess }
    counter.queued += 1
    counter.lock.unlock()
    drawQ.async { if phaseUs > 0 { usleep(phaseUs) }; counter.drawOne(); counter.lock.lock(); counter.queued -= 1; counter.lock.unlock() }
    return kCVReturnSuccess
  }
  drawQ.async { if phaseUs > 0 { usleep(phaseUs) }; counter.drawOne() }
  return kCVReturnSuccess
}
let startNs = hostNs()
if streamMode { signal(SIGPIPE, SIG_IGN) }
CVDisplayLinkStart(cv)
DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) {
  if win.screen !== scr { win.setFrameOrigin(origin) }
  if streamMode {
    var m = screenInfo(scr)
    m["t"] = "start"; m["w"] = tag; m["display"] = Int(screenNo); m["refreshMs"] = counter.T / 1e6; m["nowMs"] = Double(hostNs()) / 1e6
    m["window"] = ["x": Double(win.frame.minX), "y": Double((NSScreen.screens.first?.frame.height ?? 0) - win.frame.maxY), "w": Double(win.frame.width), "h": Double(win.frame.height), "alpha": alpha]
    m["onDisplay"] = win.screen === scr
    emit(m)
  } else {
    print("present-times: window on '\(win.screen?.localizedName ?? "?")' at \(win.frame), wanted '\(scr.localizedName)', visible: \(win.occlusionState.contains(.visible))")
  }
}
// (a window the system counts as covered is not composited, and its frames come back with no presented time)
NotificationCenter.default.addObserver(forName: NSWindow.didChangeOcclusionStateNotification, object: win, queue: .main) { _ in
  if streamMode { return }
  print(String(format: "present-times: at %.2f s the window is %@", Double(hostNs() - startNs) / 1e9, win.occlusionState.contains(.visible) ? "visible" : "covered or hidden"))
}
var beat: DispatchSourceTimer?
if streamMode {
  // twice a second: are frames being presented (false under a locked screen, a sleeping display, a covered window),
  // and are steps being judged (not in the first second, nor in the half second after a gap)
  let parent = getppid()
  let t = DispatchSource.makeTimerSource(queue: .main)
  t.schedule(deadline: .now() + 0.5, repeating: 0.5)
  t.setEventHandler {
    if getppid() != parent { exit(0) }                                   // (the one that started this is gone)
    let now = hostNs()
    counter.lock.lock()
    let presenting = counter.lastP > 0 && now > counter.lastP && now - counter.lastP < 300_000_000 || (counter.lastP >= now)
    let m: [String: Any] = ["t": "beat", "w": tag, "display": Int(screenNo), "nowMs": Double(now) / 1e6, "presenting": presenting, "ready": presenting && counter.warm == 0,
                            "frames": counter.n, "presented": counter.presentedN, "never": counter.neverN, "held": counter.heldN, "lost": counter.lostN, "own": counter.ownN, "dropped": counter.dropped,
                            "refreshMs": counter.T / 1e6, "lastMs": Double(counter.lastP) / 1e6, "visible": win.occlusionState.contains(.visible)]
    counter.lock.unlock()
    emit(m)
  }
  t.resume()
  beat = t
  NotificationCenter.default.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { _ in
    emit(["t": "bye", "w": tag, "display": Int(screenNo), "why": "the displays changed", "nowMs": Double(hostNs()) / 1e6])
    exit(0)
  }
}
let secondsArg = argValue("--seconds")
if !streamMode || secondsArg != nil {
  let seconds = Double(secondsArg ?? "60") ?? 60
  DispatchQueue.main.asyncAfter(deadline: .now() + seconds) {
    CVDisplayLinkStop(cv)
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) {
      if streamMode { emit(["t": "bye", "w": tag, "display": Int(screenNo), "why": "the time asked for is over", "nowMs": Double(hostNs()) / 1e6]) }
      else { counter.report(out: argValue("--out"), startNs: startNs) }
      exit(0)
    }
  }
}
app.run()
