// Local, single-document Mac viewer. The HTML build supplies the Ask UI and validates model output.
import AppKit
import CryptoKit
import FoundationModels
import WebKit

private let expectedSHA256 = "__DASHBOARD_SHA256__"
private let documentURL = URL(string: "awldashboard://offline/index.html")!

private func readDashboard() -> Data? {
    let file = URL(fileURLWithPath: "Health_Dashboard_Ask.html")
    guard let info = try? file.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey]),
          info.isRegularFile == true, info.isSymbolicLink != true,
          let bytes = try? Data(contentsOf: file),
          SHA256.hash(data: bytes).map({ String(format: "%02x", $0) }).joined() == expectedSHA256
    else { return nil }
    return bytes
}

@MainActor
private final class Dashboard: NSObject, NSApplicationDelegate, WKNavigationDelegate,
                               WKURLSchemeHandler, WKScriptMessageHandlerWithReply {
    private var document: Data?
    private var opening = true
    private var busy = false
    private var window: NSWindow?
    private weak var page: WKWebView?

    init(_ verifiedBytes: Data) {
        document = verifiedBytes
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        config.allowsAirPlayForMediaPlayback = false
        config.setURLSchemeHandler(self, forURLScheme: documentURL.scheme!)
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "healthModel")
        let view = WKWebView(frame: .zero, configuration: config)
        page = view
        view.navigationDelegate = self

        let size = NSScreen.main?.visibleFrame.size ?? NSSize(width: 1200, height: 800)
        let rect = NSRect(x: 0, y: 0, width: min(1380, size.width * 0.94), height: min(940, size.height * 0.90))
        let win = NSWindow(contentRect: rect, styleMask: [.titled, .closable, .miniaturizable, .resizable],
                           backing: .buffered, defer: false)
        win.title = "Health Dashboard · Fictional case · On device"
        win.contentView = view
        win.isReleasedWhenClosed = false
        window = win
        win.center()
        win.makeKeyAndOrderFront(nil)
        NSApp.activate()
        view.load(URLRequest(url: documentURL))
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard opening, webView === page, action.targetFrame?.isMainFrame == true,
              action.request.url == documentURL, !action.shouldPerformDownload
        else { return .cancel }
        opening = false
        return .allow
    }

    // Serve only the checked bytes, once, with no file origin or read permission.
    // The bundled CSP independently prohibits network requests and external files.
    func webView(_ webView: WKWebView, start task: any WKURLSchemeTask) {
        guard webView === page, let bytes = document, task.request.url == documentURL else {
            task.didFailWithError(URLError(.unsupportedURL))
            return
        }
        document = nil
        task.didReceive(URLResponse(url: documentURL, mimeType: "text/html",
                                    expectedContentLength: bytes.count, textEncodingName: "utf-8"))
        task.didReceive(bytes)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: any WKURLSchemeTask) {}

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler reply: @escaping @MainActor (Any?, String?) -> Void) {
        guard let page, message.webView === page, message.frameInfo.isMainFrame,
              message.name == "healthModel", document == nil,
              let body = message.body as? [String: String]
        else { return reply(nil, "Invalid request.") }

        let model = SystemLanguageModel.default
        if body == ["op": "availability"] {
            return reply(model.isAvailable ? "available" : "unavailable", nil)
        }
        guard body.count == 2, body["op"] == "prompt", let prompt = body["prompt"],
              (1...6000).contains(prompt.utf16.count)
        else { return reply(nil, "Invalid request.") }
        guard model.isAvailable, !busy else { return reply(nil, "Local model not ready.") }

        busy = true
        Task {
            defer { self.busy = false }
            do {
                let session = LanguageModelSession(model: model, instructions:
                    "Translate the question into one JSON query using only the supplied schema. Return only JSON. Do not answer the question or offer advice.")
                let response = try await session.respond(to: prompt,
                    options: GenerationOptions(sampling: .greedy, maximumResponseTokens: 256))
                reply(response.content, nil)
            } catch {
                reply(nil, "On-device generation failed.")
            }
        }
    }
}

@main
private struct Viewer {
    @MainActor static func main() {
        guard let bytes = readDashboard() else {
            print("This viewer needs the original Health_Dashboard_Ask.html from the same build.")
            exit(1)
        }
        if CommandLine.arguments.dropFirst().elementsEqual(["--check"]) {
            print("Dashboard verified. Apple model availability: \(SystemLanguageModel.default.availability).")
            return
        }

        let app = NSApplication.shared
        let delegate = Dashboard(bytes)
        app.delegate = delegate
        app.setActivationPolicy(.regular)
        let bar = NSMenu()
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        appMenu.addItem(withTitle: "Quit Health Dashboard", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        bar.addItem(withTitle: "Health Dashboard", action: nil, keyEquivalent: "").submenu = appMenu
        let edit = NSMenu(title: "Edit")
        for (title, selector, key) in [("Undo", "undo:", "z"), ("Cut", "cut:", "x"), ("Copy", "copy:", "c"),
                                       ("Paste", "paste:", "v"), ("Select All", "selectAll:", "a")] {
            edit.addItem(withTitle: title, action: Selector(selector), keyEquivalent: key)
        }
        bar.addItem(withTitle: "Edit", action: nil, keyEquivalent: "").submenu = edit
        app.mainMenu = bar
        withExtendedLifetime(delegate) { app.run() }
    }
}
