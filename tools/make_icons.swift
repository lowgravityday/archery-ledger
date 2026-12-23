// Draws the home-screen icons from the app's own shield (CREST in js/app.js),
// on forest green, so the two always match. Needs a Mac with Apple's command
// line tools:
//     swift tools/make_icons.swift
import AppKit
import WebKit

let root = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent()
let source = try String(contentsOf: root.appendingPathComponent("js/app.js"), encoding: .utf8)
guard let open = source.range(of: "const CREST = `"),
      let close = source.range(of: "`;", range: open.upperBound..<source.endIndex) else {
  fatalError("CREST not found in js/app.js")
}
let crest = String(source[open.upperBound..<close.lowerBound])

// File, pixels, and shield height as a share of the icon. Android trims
// "maskable" icons to a circle, so that one leaves more room.
let icons: [(String, Int, Double)] = [
  ("icon-180.png", 180, 0.80),
  ("icon-192.png", 192, 0.80),
  ("icon-512.png", 512, 0.80),
  ("icon-maskable-512.png", 512, 0.64),
]
let side = 512.0

final class Maker: NSObject, WKNavigationDelegate {
  let web = WKWebView(frame: NSRect(x: 0, y: 0, width: side, height: side))
  var next = 0

  func load() {
    if next == icons.count { exit(0) }
    let h = side * icons[next].2
    web.navigationDelegate = self
    web.loadHTMLString("""
      <!DOCTYPE html><style>
      html, body { margin: 0; height: 100%; overflow: hidden; }
      body { display: grid; place-items: center; background: linear-gradient(#2f5a35, #0a180e); }
      svg { height: \(h)px; width: auto; display: block; filter: drop-shadow(0 8px 12px rgba(0,0,0,.55)); }
      </style>\(crest)
      """, baseURL: nil)
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    web.takeSnapshot(with: nil) { image, error in
      guard let image = image else { fatalError("snapshot failed: \(String(describing: error))") }
      let (name, px, _) = icons[self.next]
      let ctx = CGContext(data: nil, width: px, height: px, bitsPerComponent: 8, bytesPerRow: 0,
                          space: CGColorSpace(name: CGColorSpace.sRGB)!,
                          bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
      ctx.interpolationQuality = .high
      ctx.draw(image.cgImage(forProposedRect: nil, context: nil, hints: nil)!,
               in: CGRect(x: 0, y: 0, width: px, height: px))
      let png = NSBitmapImageRep(cgImage: ctx.makeImage()!).representation(using: .png, properties: [:])!
      try! png.write(to: root.appendingPathComponent("icons/\(name)"))
      print("wrote", name)
      self.next += 1
      self.load()
    }
  }
}

let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
let maker = Maker()
maker.load()
app.run()
