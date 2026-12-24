// Orbiflow Mini on an iPad. One web view fills the screen and shows the page that
// mini/build.mjs made, from inside the app. The page draws, and sends its own reports.
import UIKit
import WebKit

// The page tells the app from a website by this address. See mini/meter/delivery.js.
private let scheme = "orbiflow-mini"
private let home = scheme + "://app/?hz=120"

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
  func application(
    _ application: UIApplication, configurationForConnecting session: UISceneSession,
    options: UIScene.ConnectionOptions
  ) -> UISceneConfiguration {
    let configuration = UISceneConfiguration(name: nil, sessionRole: session.role)
    configuration.delegateClass = SceneDelegate.self
    return configuration
  }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?

  func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
    guard let scene = scene as? UIWindowScene else { return }
    window = UIWindow(windowScene: scene)
    window?.rootViewController = PageController()
    window?.makeKeyAndVisible()
  }

  // The page sends its report as it leaves the screen. Give that a moment to go out.
  func sceneDidEnterBackground(_ scene: UIScene) {
    let app = UIApplication.shared
    var task = UIBackgroundTaskIdentifier.invalid
    func end() {
      app.endBackgroundTask(task)
      task = .invalid
    }
    task = app.beginBackgroundTask(expirationHandler: end)
    DispatchQueue.main.asyncAfter(deadline: .now() + 5, execute: end)
  }
}

final class PageController: UIViewController, WKNavigationDelegate, UIGestureRecognizerDelegate {
  private let probe = Probe(ProcessInfo.processInfo.environment)
  private var watch: NSKeyValueObservation?

  override var prefersStatusBarHidden: Bool { true }
  override var prefersHomeIndicatorAutoHidden: Bool { true }
  // A drag that begins at the edge belongs to the picture. A second one leaves the app.
  override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { .all }

  override func loadView() {
    let configuration = WKWebViewConfiguration()
    configuration.setURLSchemeHandler(Bundled(), forURLScheme: scheme)
    configuration.applicationNameForUserAgent = "OrbiflowMini"
    drawAtFullRate(configuration.preferences)
    probe?.attach(to: configuration.userContentController)

    let page = WKWebView(frame: .zero, configuration: configuration)
    page.navigationDelegate = self
    page.backgroundColor = .black
    page.underPageBackgroundColor = .black
    page.allowsLinkPreview = false
    // Leave its scrolling on, or the page hears nothing of two fingers that slide on a
    // trackpad. There is nowhere to scroll to.
    page.scrollView.bounces = false
    page.scrollView.contentInsetAdjustmentBehavior = .never
    let pinch = UIPinchGestureRecognizer(target: self, action: #selector(pinched))
    let twist = UIRotationGestureRecognizer(target: self, action: #selector(twisted))
    let slide = UIPanGestureRecognizer(target: self, action: #selector(slid))
    slide.allowedScrollTypesMask = .continuous
    for hand in [pinch, twist, slide] {
      hand.delegate = self
      page.addGestureRecognizer(hand)
    }
    view = page

    // The address holds the whole view, so the app opens where it was left. But not with the
    // marks of the generators: only the G of a keyboard takes those off.
    let last = UserDefaults.standard.string(forKey: "link")?
      .replacingOccurrences(of: "&marks=1", with: "")
    let link = probe?.link ?? last ?? ""
    page.load(URLRequest(url: URL(string: home + "#" + link) ?? URL(string: home)!))
    guard probe == nil else { return }
    watch = page.observe(\.url) { page, _ in
      guard let link = page.url?.fragment(percentEncoded: true) else { return }
      UserDefaults.standard.set(link, forKey: "link")
    }
  }

  // The keys of a keyboard go to the page from the start, and not only after a touch.
  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    view.becomeFirstResponder()
  }

  // Two fingers that part or turn on a trackpad are no touches, and WebKit keeps them to
  // itself. Tell the page of them as Safari on a Mac does. See mini/input/wheel.js.
  func gestureRecognizer(_ hand: UIGestureRecognizer, shouldReceive event: UIEvent) -> Bool {
    guard hand is UIPanGestureRecognizer else { return event.type == .transform }
    guard event.type == .scroll else { return false }
    say("slidestart")
    return true
  }
  func gestureRecognizer(
    _ hand: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer
  ) -> Bool { true }
  @objc private func pinched(_ hand: UIPinchGestureRecognizer) {
    tell(hand, scale: hand.scale, rotation: 0)
  }
  @objc private func twisted(_ hand: UIRotationGestureRecognizer) {
    tell(hand, scale: 1, rotation: hand.rotation * 180 / .pi)
  }
  private func tell(_ hand: UIGestureRecognizer, scale: CGFloat, rotation: CGFloat) {
    let acts: [UIGestureRecognizer.State: String] = [
      .began: "start", .changed: "change", .ended: "end", .cancelled: "end",
    ]
    guard let act = acts[hand.state], let page = view as? WKWebView else { return }
    let at = hand.location(in: page)
    // All of it goes to what was under the pointer at the start.
    page.evaluateJavaScript(
      """
      if ("\(act)" == "start") window.pinched = document.elementFromPoint(\(at.x), \(at.y));
      window.pinched?.dispatchEvent(Object.assign(
        new Event("gesture\(act)", { cancelable: true }),
        { scale: \(scale), rotation: \(rotation), clientX: \(at.x), clientY: \(at.y) }));
      """)
  }

  // The page hears two fingers slide on a trackpad, but not when they come down or leave it.
  @objc private func slid(_ hand: UIPanGestureRecognizer) {
    if hand.state == .ended { say("slideend") }
  }
  private func say(_ act: String) {
    (view as? WKWebView)?.evaluateJavaScript(
      "document.querySelector('canvas')?.dispatchEvent(new Event('\(act)'))")
  }

  // Links to other pages open in the browser.
  func webView(_ page: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
    guard let url = action.request.url, url.scheme != scheme else { return .allow }
    await UIApplication.shared.open(url)
    return .cancel
  }

  func webViewWebContentProcessDidTerminate(_ page: WKWebView) {
    page.reload()
  }
}

// WebKit holds a page near 60 pictures a second unless this feature is off. Safari has a
// switch for it in its settings. An app has only this private one, so where a later system
// has renamed it the page goes on at 60, and its status line says so. On a screen of 60 Hz
// the same feature halves the rate when it is off, so leave it alone there.
private func drawAtFullRate(_ preferences: WKPreferences) {
  guard UIScreen.main.maximumFramesPerSecond > 60 else { return }
  let list = NSSelectorFromString("_features")
  let set = NSSelectorFromString("_setEnabled:forFeature:")
  guard WKPreferences.responds(to: list), preferences.responds(to: set),
    let features = WKPreferences.perform(list)?.takeUnretainedValue() as? [NSObject],
    let feature = features.first(where: {
      $0.value(forKey: "key") as? String == "PreferPageRenderingUpdatesNear60FPSEnabled"
    })
  else { return NSLog("WebKit has no switch for its frame rate") }
  typealias Setter = @convention(c) (NSObject, Selector, Bool, NSObject) -> Void
  unsafeBitCast(preferences.method(for: set), to: Setter.self)(preferences, set, false, feature)
}

// The page is one file.
private final class Bundled: NSObject, WKURLSchemeHandler {
  func webView(_ page: WKWebView, start task: WKURLSchemeTask) {
    guard let url = task.request.url, url.path == "/",
      let file = Bundle.main.url(forResource: "index", withExtension: "html"),
      let data = try? Data(contentsOf: file)
    else { return task.didFailWithError(URLError(.fileDoesNotExist)) }
    let headers = ["Content-Type": "text/html; charset=utf-8", "Content-Length": String(data.count)]
    task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: headers)!)
    task.didReceive(data)
    task.didFinish()
  }
  func webView(_ page: WKWebView, stop task: WKURLSchemeTask) {}
}

// A script that ipad.mjs hands over at the launch, to measure the page on the device. What
// it says goes to the console. A driven page never reaches the collector: its reports are
// answered here and printed.
private final class Probe: NSObject, WKScriptMessageHandler {
  let link: String
  private let script: String

  init?(_ environment: [String: String]) {
    guard let script = environment["MINI_PROBE"] else { return nil }
    self.script = script
    link = environment["MINI_LINK"] ?? ""
  }

  func attach(to content: WKUserContentController) {
    // A warm iPad draws more slowly. A comparison is worth something only at one heat.
    let device = ProcessInfo.processInfo
    print("PROBE heat", device.thermalState.rawValue, "of 3, low power", device.isLowPowerModeEnabled)
    let door = """
      window.probe = {
        say: (what) => webkit.messageHandlers.probe.postMessage(JSON.stringify(what)),
        fetch: window.fetch.bind(window),
      };
      navigator.sendBeacon = (to, body) => (probe.say({ beacon: to, body }), true);
      window.fetch = async (to, { body } = {}) => (probe.say({ fetch: to, body }), new Response('{}'));
      addEventListener('error', (e) => probe.say({ error: e.message }));
      """
    content.add(self, name: "probe")
    for source in [door, script] {
      content.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }
  }
  func userContentController(_ content: WKUserContentController, didReceive message: WKScriptMessage) {
    print("PROBE", message.body)
    fflush(stdout)
  }
}
