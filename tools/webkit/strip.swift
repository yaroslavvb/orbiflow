// Decode the 26 eight-point cells in a dedicated Safari or WebKit test
// window. ScreenCaptureKit crops at source. Only numbers leave this process.
import AppKit
import ScreenCaptureKit

setbuf(stdout, nil)

func fail(_ message: String) -> Never {
  let row = try! JSONSerialization.data(withJSONObject: ["t": "error", "message": message])
  print(String(decoding: row, as: UTF8.self))
  exit(1)
}

func decode(_ image: CVPixelBuffer) -> Int? {
  guard CVPixelBufferGetPixelFormatType(image) == kCVPixelFormatType_32BGRA,
        CVPixelBufferGetWidth(image) == 208, CVPixelBufferGetHeight(image) == 8,
        CVPixelBufferLockBaseAddress(image, .readOnly) == kCVReturnSuccess else { return nil }
  defer { CVPixelBufferUnlockBaseAddress(image, .readOnly) }
  guard let base = CVPixelBufferGetBaseAddress(image) else { return nil }
  let row = base.advanced(by: 4 * CVPixelBufferGetBytesPerRow(image)).assumingMemoryBound(to: UInt8.self)
  var bits = 0
  for i in 0..<26 {
    let cell = row.advanced(by: (8 * i + 4) * 4)
    let b = cell[0], g = cell[1], r = cell[2]
    switch i {
    case 0, 2, 25: guard r > 160 && b > 160 && g < 100 else { return nil }
    case 1, 3, 24: guard r < 100 && b < 100 && g > 160 else { return nil }
    default:
      bits <<= 1
      if min(r, g, b) > 160 { bits |= 1 }
      else if max(r, g, b) > 95 { return nil }
    }
  }
  let code = bits >> 4
  let check = ~(code ^ (code >> 4) ^ (code >> 8) ^ (code >> 12)) & 15
  return check == (bits & 15) ? code : nil
}

final class Reader: NSObject, SCStreamOutput, SCStreamDelegate {
  private let tickMs: Double = {
    var info = mach_timebase_info_data_t()
    mach_timebase_info(&info)
    return Double(info.numer) / Double(info.denom) / 1_000_000
  }()

  func stream(_ stream: SCStream, didStopWithError error: Error) {
    fail("Strip stream stopped (\((error as NSError).code))")
  }

  func stream(_ stream: SCStream, didOutputSampleBuffer sample: CMSampleBuffer, of type: SCStreamOutputType) {
    // Never substitute callback arrival time for the compositor's timestamp.
    guard type == .screen,
          let attachments = CMSampleBufferGetSampleAttachmentsArray(sample, createIfNecessary: false) as? [[SCStreamFrameInfo: Any]],
          let info = attachments.first, let status = info[.status] as? Int,
          let ticks = info[.displayTime] as? UInt64, ticks > 0 else { print(#"{"t":"gap"}"#); return }
    let ms = Double(ticks) * tickMs
    if status == SCFrameStatus.idle.rawValue {
      print("{\"t\":\"idle\",\"ms\":\(ms)}")
    } else if status == SCFrameStatus.complete.rawValue,
              let image = sample.imageBuffer, let code = decode(image) {
      print("{\"t\":\"frame\",\"ms\":\(ms),\"code\":\(code)}")
    } else {
      print(#"{"t":"gap"}"#)
    }
  }
}

func observe() async throws {
  let args = CommandLine.arguments
  let content = try await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: true)
  let window: SCWindow
  var origin: CGPoint
  if args.count == 3 && args[1] == "--safari" {
    let prefix = "Orbiflow strip "
    guard args[2].hasPrefix(prefix), UUID(uuidString: String(args[2].dropFirst(prefix.count))) != nil else {
      fail("Expected the unique Safari test title")
    }
    let selected = content.windows.filter {
      $0.owningApplication?.bundleIdentifier == "com.apple.Safari" && $0.title?.contains(args[2]) == true
    }
    guard selected.count == 1, let match = selected.first else { fail("Dedicated Safari test window unavailable") }
    window = match
    origin = CGPoint(x: window.frame.minX + 32, y: window.frame.maxY - 24)
  } else {
    guard args.count == 2, let id = CGWindowID(args[1]), id > 0,
          let match = content.windows.first(where: { $0.windowID == id && $0.title == "Orbiflow display check" }) else {
      fail("Orbiflow test window unavailable")
    }
    window = match
    origin = window.frame.origin
  }
  let id = window.windowID
  let strip = CGRect(origin: origin, size: CGSize(width: 208, height: 8))
  guard window.frame.contains(strip), let display = content.displays.first(where: { $0.frame.contains(strip) }) else {
    fail("Test strip must be entirely on one display")
  }
  let filter = SCContentFilter(display: display, including: [window])
  let config = SCStreamConfiguration()
  config.sourceRect = strip.offsetBy(dx: -display.frame.minX, dy: -display.frame.minY)
  config.width = 208
  config.height = 8
  config.showsCursor = false
  config.pixelFormat = kCVPixelFormatType_32BGRA
  config.colorSpaceName = CGColorSpace.sRGB
  config.minimumFrameInterval = .zero
  config.queueDepth = 8
  let reader = Reader()
  let stream = SCStream(filter: filter, configuration: config, delegate: reader)
  try stream.addStreamOutput(reader, type: .screen, sampleHandlerQueue: DispatchQueue(label: "orbiflow.strip"))
  // On variable-refresh panels the fastest supported beat is a bound.
  let screen = NSScreen.screens.first { ($0.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value == display.displayID }
  let hz = CGDisplayCopyDisplayMode(display.displayID)?.refreshRate ?? 0
  let beat = hz > 0 ? 1000 / hz : (screen?.minimumRefreshInterval ?? 0) * 1000
  print("{\"t\":\"ready\",\"beatMs\":\(beat)}")
  try await stream.startCapture()
  while true {
    try await Task.sleep(nanoseconds: 500_000_000)
    let windows = CGWindowListCopyWindowInfo(.optionIncludingWindow, id) as? [[String: Any]]
    guard let bounds = windows?.first?[kCGWindowBounds as String] as? NSDictionary,
          CGRect(dictionaryRepresentation: bounds) == window.frame else { break }
  }
  try await stream.stopCapture()
}

do {
  try await observe()
} catch {
  fail("Could not read test strip. Check Screen Recording permission (\((error as NSError).code))")
}
