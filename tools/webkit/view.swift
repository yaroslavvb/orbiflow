// view.swift — the page in this Mac's own WebKit, off the screen, driven from Node (tools/lib/webkit.mjs compiles it).
//
// His iPad draws the page with WebKit, in Safari and in Chrome alike, and every other check here runs in Chromium.
// One command a line on standard input, one answer a line on standard output, both JSON:
//   {"id":1,"do":"open","url":"http://127.0.0.1:1234/#k=3333"}        answers when the page has loaded
//   {"id":2,"do":"eval","body":"return 1 + a","args":{"a":2}}          the body of an async function, in the page
//   {"id":3,"do":"still","path":"/tmp/a.png"}                          a picture of the view as it is drawn
//   {"id":4,"do":"quit"}
// Arguments: width height scale user-agent("" for the Mac's own) touch(0|1) hosts(a comma list the page may ask).
// Everything else the page asks for is blocked, and navigator.webdriver is true, so nothing is told to the collector.
import Cocoa
import WebKit

setbuf(stdout, nil)
let argv = CommandLine.arguments
if argv.count < 7 { print("{\"event\":\"usage\"}"); exit(2) }
let width = Double(argv[1]) ?? 1376, height = Double(argv[2]) ?? 894, scale = Double(argv[3]) ?? 1
let agent = argv[4], touch = argv[5] == "1", hosts = argv[6].split(separator: ",").map(String.init)
let checkDisplay = argv.count > 7 && argv[7] == "strip"

func say(_ o: [String: Any]) {
  guard JSONSerialization.isValidJSONObject(o), let d = try? JSONSerialization.data(withJSONObject: o), let s = String(data: d, encoding: .utf8) else { print("{\"event\":\"unsayable\"}"); return }
  print(s)
}

final class Driver: NSObject, WKNavigationDelegate {
  var window: NSWindow!, view: WKWebView!
  var opening: Int?

  /// Set a switch that WebKit has and its headers do not name; a WebKit without it is told of, once.
  func flag(_ o: NSObject, _ name: String, _ on: Bool) {
    let sel = NSSelectorFromString(name)
    guard o.responds(to: sel), let imp = o.method(for: sel) else { say(["event": "missing", "what": name]); return }
    typealias Set = @convention(c) (NSObject, Selector, Bool) -> Void
    unsafeBitCast(imp, to: Set.self)(o, sel, on)
  }
  func number(_ o: NSObject, _ name: String, _ v: CGFloat) {
    let sel = NSSelectorFromString(name)
    guard o.responds(to: sel), let imp = o.method(for: sel) else { say(["event": "missing", "what": name]); return }
    typealias Set = @convention(c) (NSObject, Selector, CGFloat) -> Void
    unsafeBitCast(imp, to: Set.self)(o, sel, v)
  }

  func start() {
    var rules: [[String: Any]] = [["trigger": ["url-filter": ".*"], "action": ["type": "block"]]]
    for h in hosts { rules.append(["trigger": ["url-filter": "^https?://" + NSRegularExpression.escapedPattern(for: h)], "action": ["type": "ignore-previous-rules"]]) }
    for s in ["blob:", "data:", "about:"] { rules.append(["trigger": ["url-filter": "^" + s], "action": ["type": "ignore-previous-rules"]]) }
    let text = String(data: try! JSONSerialization.data(withJSONObject: rules), encoding: .utf8)!
    WKContentRuleListStore.default().compileContentRuleList(forIdentifier: "only-here", encodedContentRuleList: text) { list, err in
      guard let list = list else { say(["event": "failed", "why": "the rules: \(String(describing: err))"]); exit(2) }
      let cfg = WKWebViewConfiguration()
      cfg.websiteDataStore = .nonPersistent()
      cfg.userContentController.add(list)
      var first = """
        Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => true, configurable: true });
        window.__said = [];
        window.addEventListener('error', (e) => window.__said.push('error: ' + String(e.message).slice(0, 400)));
        window.addEventListener('unhandledrejection', (e) => window.__said.push('promise: ' + String(e.reason).slice(0, 400)));
        { const was = console.error; console.error = function (...x) { window.__said.push('console: ' + x.map(String).join(' ').slice(0, 400)); return was.apply(this, x); }; }
        """
      if touch { first += "\nObject.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => 5, configurable: true });" }
      cfg.userContentController.addUserScript(WKUserScript(source: first, injectionTime: .atDocumentStart, forMainFrameOnly: false))
      // (a view nobody sees is slowed down and its timers with it: both off)
      self.flag(cfg.preferences, "_setPageVisibilityBasedProcessSuppressionEnabled:", false)
      self.flag(cfg.preferences, "_setHiddenPageDOMTimerThrottlingEnabled:", false)
      let box = NSRect(x: 0, y: 0, width: width, height: height)
      self.window = NSWindow(contentRect: NSRect(x: -6000, y: -6000, width: width, height: height), styleMask: [.borderless], backing: .buffered, defer: false)
      self.view = WKWebView(frame: box, configuration: cfg)
      self.flag(self.view, "_setWindowOcclusionDetectionEnabled:", false)
      if scale > 0 { self.number(self.view, "_setOverrideDeviceScaleFactor:", CGFloat(scale)) }
      if !agent.isEmpty { self.view.customUserAgent = agent }
      self.view.navigationDelegate = self
      self.window.contentView = self.view
      if checkDisplay {
        self.window.title = "Orbiflow display check"
        self.window.center()
        self.window.orderFrontRegardless()
      } else {
        self.window.orderBack(nil)
      }
      say(["event": "ready", "window": self.window.windowNumber])
    }
  }

  func take(_ line: String) {
    guard let d = line.data(using: .utf8), let o = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any], let id = o["id"] as? Int, let what = o["do"] as? String else { say(["event": "unread", "line": String(line.prefix(200))]); return }
    switch what {
    case "open":
      guard let s = o["url"] as? String, let url = URL(string: s) else { say(["id": id, "ok": false, "error": "no such address"]); return }
      opening = id
      view.load(URLRequest(url: url))
    case "eval":
      let body = o["body"] as? String ?? "", args = o["args"] as? [String: Any] ?? [:]
      view.callAsyncJavaScript("return JSON.stringify(await (async () => {" + body + "\n})() ?? null)", arguments: args, in: nil, in: .page) { r in
        switch r {
        case .success(let x): say(["id": id, "ok": true, "json": x as? String ?? "null"])
        case .failure(let e): say(["id": id, "ok": false, "error": "\((e as NSError).userInfo["WKJavaScriptExceptionMessage"] ?? e.localizedDescription)"])
        }
      }
    case "still":
      let path = o["path"] as? String ?? ""
      view.takeSnapshot(with: WKSnapshotConfiguration()) { img, err in
        guard let t = img?.tiffRepresentation, let b = NSBitmapImageRep(data: t), let p = b.representation(using: path.hasSuffix(".jpg") ? .jpeg : .png, properties: path.hasSuffix(".jpg") ? [.compressionFactor: 0.82] : [:]) else { say(["id": id, "ok": false, "error": "no picture: \(String(describing: err))"]); return }
        do { try p.write(to: URL(fileURLWithPath: path)); say(["id": id, "ok": true, "json": "{\"w\":\(b.pixelsWide),\"h\":\(b.pixelsHigh)}"]) } catch { say(["id": id, "ok": false, "error": "\(error)"]) }
      }
    case "quit": exit(0)
    default: say(["id": id, "ok": false, "error": "no such command: \(what)"])
    }
  }

  func opened(_ ok: Bool, _ why: String = "") {
    guard let id = opening else { return }
    opening = nil
    say(ok ? ["id": id, "ok": true, "json": "null"] : ["id": id, "ok": false, "error": why])
  }
  func webView(_ v: WKWebView, didFinish n: WKNavigation!) { opened(true) }
  func webView(_ v: WKWebView, didFail n: WKNavigation!, withError e: Error) { opened(false, e.localizedDescription) }
  func webView(_ v: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) { opened(false, e.localizedDescription) }
  func webViewWebContentProcessDidTerminate(_ v: WKWebView) { say(["event": "died"]); opened(false, "the page's process ended") }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let driver = Driver()
DispatchQueue.main.async { driver.start() }
Thread.detachNewThread {
  while let line = readLine(strippingNewline: true) { DispatchQueue.main.async { driver.take(line) } }
  exit(0)                                                  // (the one who asked has gone)
}
app.run()
