// picture-watch: the refreshes at which a page's own picture stood still on the screen.
//
// present-times counts what the screen leaves out of windows of its own. A browser can lose pictures that those keep:
// on 28 Dec 2026 a page's canvas lost 43 of 539 in nine seconds, every script done within 2 ms of its frame, while the
// squares saw one in two seconds. So this looks at the picture itself: a small patch of the screen, by ScreenCaptureKit,
// refresh by refresh. macOS says when nothing changed there, and where it says that something did, the patch is held
// against the one before. Nothing of it is kept, written down or sent: only when it changed.
//
//   picture-watch --display ID --rect x,y,w,h [--every N]    points from the main display's top left; a picture every N refreshes
//   picture-watch --may                                      may this program read the screen? {"may":true}
//   picture-watch --ask                                      let macOS ask
//   picture-watch --selftest                                 the rule against made-up refreshes
//
// One line of JSON each, as present-times writes them:
//   {"t":"held","atMs":..,"n":..}   at the refresh atMs a new picture was due and the old one stayed, for n refreshes
//   {"t":"beat","ready":..,"flow":..}  twice a second, and as `flow` changes: is a browser's window there to be read, and is a
//                                   picture seen to move in it?
//   {"t":"denied"}                  macOS does not let it read the screen
import AppKit
import CoreMedia
import Foundation
import ScreenCaptureKit

setvbuf(stdout, nil, _IOLBF, 0)
var mach = mach_timebase_info_data_t()
mach_timebase_info(&mach)
func msOf(_ t: UInt64) -> Double { return Double(t) * Double(mach.numer) / Double(mach.denom) / 1e6 }
func nowMs() -> Double { return msOf(mach_absolute_time()) }
func arg(_ name: String) -> String? {
  let a = CommandLine.arguments
  guard let i = a.firstIndex(of: name), i + 1 < a.count else { return nil }
  return a[i + 1]
}
func say(_ m: [String: Any]) {
  if let d = try? JSONSerialization.data(withJSONObject: m), let s = String(data: d, encoding: .utf8) { print(s) }
}

/// The rule. A picture that moves changes at every `every`th refresh. Where the next change comes later, the old picture
/// stood for the rest. It speaks only of a picture that changes plainly (`FLOW` of 12 steps, each with more than `PLAIN` in a
/// hundred of its bytes another), so that a still or a creeping one is never called late. What it saw before it was sure of
/// that, as a motion began, it tells then. A stop of more than `LONGEST` refreshes, a quarter of a second, is a rest, or the
/// page's clock tells of it. (Which of the refreshes had a picture due, the page knows: vsync.js, pictureStood.)
struct Rule {
  static let PLAIN = 0.2, FLOW = 9, LONGEST = 15
  let T: Double, every: Int
  var last = 0.0, steps: [Bool] = [], kept: [(Double, Int)] = []
  init(refreshMs: Double, every: Int) { T = refreshMs; self.every = max(1, every) }
  var flowing: Bool { return steps.filter { $0 }.count >= Rule.FLOW }
  /// `by` in a hundred of the patch changed at `t`: each (when, how many refreshes) that a picture had stood too long, as far as that is sure now.
  mutating func changed(_ t: Double, by: Double) -> [(Double, Int)] {
    let before = last, k = Int(((t - before) / T).rounded())
    last = t
    if before == 0 || k > Rule.LONGEST + every { steps = []; kept = []; return [] }
    steps.append(by > Rule.PLAIN)
    if steps.count > 12 { steps.removeFirst() }
    if by > Rule.PLAIN && k > every { kept.append((before + Double(every) * T, k - every)) }
    kept.removeAll { t - $0.0 > 500 }
    if !flowing { return [] }
    defer { kept = [] }
    return kept
  }
}

func selftest() -> Never {
  func run(_ gaps: [Int], every: Int = 1, by: Double = 2) -> [Int] {
    var r = Rule(refreshMs: 16.667, every: every), t = 1000.0, out: [Int] = []
    _ = r.changed(t, by: by)
    for g in gaps { t += Double(g) * 16.667; for (_, n) in r.changed(t, by: by) { out.append(n) } }
    return out
  }
  let warm = [Int](repeating: 1, count: 12)
  // his recording of 28 Dec 2026, from where the scroll begins: the refreshes from each picture to the next
  let his = "111211222111121112112121221211112221211221111321122112211211322212122211212221111211221121111111112122222111111111111221211212212111212211112111121122222111".map { Int(String($0))! }
  precondition(run(warm) == [])
  precondition(run(warm + [2, 1, 3, 1]) == [1, 2])
  precondition(run(warm + [40, 2]) == [])                                  // (a rest, and nothing is sure right after it)
  precondition(run(warm + [40, 1, 2, 1, 3] + warm) == [1, 2])              // (and then what a motion lost as it began)
  precondition(run([1, 3, 1, 1]) == [])                                    // (a thing that changed four times is no motion)
  precondition(run(warm + [12] + warm) == [11])
  precondition(run([Int](repeating: 2, count: 14) + [3, 2, 4], every: 2) == [1, 2])   // (a screen of 120)
  precondition(run(warm + [2, 2, 2] + warm, by: 0.1) == [])                       // (creeping: a patch can look the same)
  precondition(run(warm + his).reduce(0, +) == his.reduce(0) { $0 + $1 - 1 })
  precondition(run(his).reduce(0, +) == his.reduce(0) { $0 + $1 - 1 })      // (from its first picture on)
  print("ok: \(his.reduce(0) { $0 + $1 - 1 }) refreshes of his \(his.reduce(0, +))")
  exit(0)
}

/// Is the topmost ordinary window at this point a browser's? Another one that lies over it (a game, a film) has a rhythm of its own.
func browserAt(_ x: Double, _ y: Double) -> Bool {
  let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
  for w in list where (w[kCGWindowLayer as String] as? Int) == 0 {
    guard let b = w[kCGWindowBounds as String] as? NSDictionary, let r = CGRect(dictionaryRepresentation: b), r.contains(CGPoint(x: x, y: y)) else { continue }
    return (w[kCGWindowOwnerName as String] as? String ?? "").contains("Chrome")
  }
  return false
}

final class Reader: NSObject, SCStreamOutput, SCStreamDelegate {
  let lock = NSLock()
  var rule: Rule, old: [UInt8] = [], ours = false
  init(_ rule: Rule) { self.rule = rule }
  func stream(_ stream: SCStream, didStopWithError error: Error) { say(["t": "bye", "why": "\(error.localizedDescription)", "nowMs": nowMs()]); exit(0) }
  func stream(_ stream: SCStream, didOutputSampleBuffer sb: CMSampleBuffer, of type: SCStreamOutputType) {
    guard let att = (CMSampleBufferGetSampleAttachmentsArray(sb, createIfNecessary: false) as? [[SCStreamFrameInfo: Any]])?.first,
      (att[.status] as? Int) == SCFrameStatus.complete.rawValue, let shown = att[.displayTime] as? UInt64,
      let px = CMSampleBufferGetImageBuffer(sb) else { return }               // (no new picture there: nothing to look at)
    CVPixelBufferLockBaseAddress(px, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(px, .readOnly) }
    guard let base = CVPixelBufferGetBaseAddress(px)?.assumingMemoryBound(to: UInt8.self) else { return }
    let w = CVPixelBufferGetWidth(px) * 4, h = CVPixelBufferGetHeight(px), row = CVPixelBufferGetBytesPerRow(px)
    if old.count != w * h { old = [UInt8](repeating: 0, count: w * h) }
    var other = 0, plain = 0                                                  // (bytes that are not the same, and those that are plainly another)
    old.withUnsafeMutableBufferPointer { o in
      for y in 0..<h { for x in 0..<w { let v = base[y * row + x], i = y * w + x, d = abs(Int(v) - Int(o[i])); if d > 0 { other += 1; if d > 2 { plain += 1 } }; o[i] = v } }
    }
    if other == 0 { return }                                                   // (something else was drawn over it, and the old picture stood)
    let by = 100 * Double(plain) / Double(w * h)
    lock.withLock {
      for (at, n) in rule.changed(msOf(shown), by: by) where ours { say(["t": "held", "atMs": at, "n": n, "nowMs": nowMs()]) }
    }
  }
}

if CommandLine.arguments.contains("--selftest") { selftest() }
if CommandLine.arguments.contains("--may") { say(["may": CGPreflightScreenCaptureAccess()]); exit(0) }
if CommandLine.arguments.contains("--ask") { say(["may": CGRequestScreenCaptureAccess()]); exit(0) }
guard CGPreflightScreenCaptureAccess() else { say(["t": "denied", "nowMs": nowMs()]); exit(0) }
let r = (arg("--rect") ?? "").split(separator: ",").compactMap { Double($0) }
guard r.count == 4, r[2] >= 8, r[3] >= 8, r[2] <= 400, r[3] <= 400, let id = UInt32(arg("--display") ?? "") else {
  FileHandle.standardError.write("picture-watch --display ID --rect x,y,w,h (8 to 400 points a side)\n".data(using: .utf8)!)
  exit(2)
}

Task {
  do {
    let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
    guard let d = content.displays.first(where: { $0.displayID == id }), let mode = CGDisplayCopyDisplayMode(id) else { throw NSError(domain: "no such display", code: 1) }
    let hz = mode.refreshRate > 0 ? mode.refreshRate : 60, at = CGDisplayBounds(id)
    let reader = Reader(Rule(refreshMs: 1000 / hz, every: Int(arg("--every") ?? "") ?? 1)), cfg = SCStreamConfiguration()
    cfg.sourceRect = CGRect(x: r[0] - at.minX, y: r[1] - at.minY, width: r[2], height: r[3])
    cfg.width = Int(r[2]); cfg.height = Int(r[3])                               // (a pixel for a point: what has not changed is the same there too)
    cfg.scalesToFit = true
    cfg.pixelFormat = kCVPixelFormatType_32BGRA
    cfg.showsCursor = false
    cfg.minimumFrameInterval = CMTime(value: 1, timescale: 240)               // (at the screen's own rate a stream leaves out pictures itself)
    cfg.queueDepth = 8
    let stream = SCStream(filter: SCContentFilter(display: d, excludingWindows: []), configuration: cfg, delegate: reader)
    try stream.addStreamOutput(reader, type: .screen, sampleHandlerQueue: DispatchQueue(label: "picture", qos: .userInteractive))
    try await stream.startCapture()
    say(["t": "start", "refreshMs": 1000 / hz, "nowMs": nowMs()])
    var tick = 0, was = false, ours = false
    while true {                                                              // (ten looks a second at whether it moves, two at whose window it is)
      if tick % 5 == 0 { ours = browserAt(r[0] + r[2] / 2, r[1] + r[3] / 2) }
      let now = nowMs(), flow = reader.lock.withLock { () -> Bool in reader.ours = ours; return reader.rule.flowing && now - reader.rule.last < 500 }
      if tick % 5 == 0 || flow != was { say(["t": "beat", "ready": ours, "flow": flow, "refreshMs": 1000 / hz, "nowMs": now]) }
      was = flow; tick += 1
      try await Task.sleep(nanoseconds: 100_000_000)
    }
  } catch { say(["t": "bye", "why": "\(error)", "nowMs": nowMs()]); exit(0) }
}
dispatchMain()
