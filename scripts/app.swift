// Окно WKWebView без сети: страницы отдаются из бандла по своей схеме,
// запросы к Notion идут в дочерний node через stdin/stdout (bridge.js).
// Node лежит внутри бандла: его кладёт туда make-app.sh.
import Cocoa
import WebKit

let scheme = "secondbrain"
let code = Bundle.main.resourceURL!.appendingPathComponent("app")
let keyFile = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/Second Brain/.env").path

final class Files: NSObject, WKURLSchemeHandler {
    let types = ["html": "text/html", "js": "text/javascript", "css": "text/css", "png": "image/png", "webmanifest": "application/manifest+json"]

    func webView(_: WKWebView, start task: WKURLSchemeTask) {
        let url = task.request.url!
        // the last component only: nothing outside public/ can be asked for
        let name = url.path.count > 1 ? url.lastPathComponent : "index.html"
        let file = code.appendingPathComponent("public").appendingPathComponent(name)
        let type = types[file.pathExtension]
        let data = type == nil ? nil : try? Data(contentsOf: file)
        task.didReceive(HTTPURLResponse(url: url, statusCode: data == nil ? 404 : 200, httpVersion: nil,
                                        headerFields: ["Content-Type": (type ?? "text/plain") + "; charset=utf-8"])!)
        task.didReceive(data ?? Data())
        task.didFinish()
    }

    func webView(_: WKWebView, stop _: WKURLSchemeTask) {}
}

// one node process; started on the first request and again if it dies
final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
    let node = Bundle.main.resourceURL!.appendingPathComponent("node").path
    var process: Process?
    var input: FileHandle?
    var waiting: [Int: (Any?, String?) -> Void] = [:]
    var buffer = Data()
    var last = 0

    func start() throws {
        let p = Process(), stdin = Pipe(), stdout = Pipe()
        p.executableURL = URL(fileURLWithPath: node)
        p.arguments = ["--env-file-if-exists=" + keyFile, "bridge.js"]
        p.currentDirectoryURL = code
        p.standardInput = stdin
        p.standardOutput = stdout
        buffer = Data()
        stdout.fileHandleForReading.readabilityHandler = { handle in
            let data = handle.availableData
            if data.isEmpty { handle.readabilityHandler = nil }
            DispatchQueue.main.async { self.receive(data) }
        }
        p.terminationHandler = { dead in
            DispatchQueue.main.async {
                guard self.process === dead else { return }
                self.process = nil
                self.waiting.values.forEach { $0(nil, "процесс node остановился, повторите") }
                self.waiting = [:]
            }
        }
        try p.run()
        process = p
        input = stdin.fileHandleForWriting
    }

    // only the new chunk is searched for the line end: rescanning the whole buffer
    // froze the window for seconds on multi-megabyte replies (vault, pictures)
    func receive(_ data: Data) {
        var rest = data[...]
        while let end = rest.firstIndex(of: 10) {
            buffer.append(rest[..<end])
            let line = buffer
            buffer = Data()
            rest = rest[(end + 1)...]
            let id = (try? JSONSerialization.jsonObject(with: line) as? [String: Any])?["id"] as? Int
            if let id, let reply = waiting.removeValue(forKey: id) { reply(String(decoding: line, as: UTF8.self), nil) }
        }
        buffer.append(rest)
    }

    func userContentController(_: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard var request = message.body as? [String: Any] else { return replyHandler(nil, "неверный запрос") }
        // диктовка: системная, печатает в поле под курсором
        if request["name"] as? String == "dictate" {
            NSApp.sendAction(Selector(("startDictation:")), to: nil, from: nil)
            return replyHandler("{\"data\":{}}", nil)
        }
        do {
            if process?.isRunning != true { try start() }
            last += 1
            request["id"] = last
            waiting[last] = replyHandler
            try input!.write(contentsOf: JSONSerialization.data(withJSONObject: request) + Data([10]))
        } catch {
            waiting.removeValue(forKey: last)
            replyHandler(nil, "не запустился node (\(node)): \(error.localizedDescription)")
        }
    }
}

final class App: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate {
    var window: NSWindow!
    var web: WKWebView!
    let bridge = Bridge()

    func applicationDidFinishLaunching(_: Notification) {
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 820),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = "Second Brain"
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(Files(), forURLScheme: scheme)
        config.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "notion")
        web = WKWebView(frame: window.contentView!.bounds, configuration: config)
        web.autoresizingMask = [.width, .height]
        web.navigationDelegate = self
        web.uiDelegate = self
        window.contentView!.addSubview(web)
        // dark until the page is there, then fade in: no white flash
        window.backgroundColor = NSColor(srgbRed: 0x19 / 255, green: 0x19 / 255, blue: 0x19 / 255, alpha: 1)
        web.setValue(false, forKey: "drawsBackground")
        window.delegate = self
        window.alphaValue = 0
        window.center()
        window.setFrameAutosaveName("main")
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(web)
        NSApp.activate(ignoringOtherApps: true)
        web.load(URLRequest(url: URL(string: scheme + "://app/")!))
        // a failed load must not leave the window invisible
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { self.fade(to: 1) }
    }

    var closing = false

    func fade(to alpha: CGFloat, then done: (() -> Void)? = nil) {
        if closing && alpha > 0 { return }
        NSAnimationContext.runAnimationGroup({ context in
            context.duration = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion ? 0 : 0.25
            window.animator().alphaValue = alpha
        }, completionHandler: done)
    }

    func webView(_: WKWebView, didFinish _: WKNavigation!) { fade(to: 1) }

    // close button, ⌘W and ⌘Q all end up fading out in applicationShouldTerminate
    func windowShouldClose(_: NSWindow) -> Bool {
        NSApp.terminate(nil)
        return false
    }

    func applicationShouldTerminate(_: NSApplication) -> NSApplication.TerminateReply {
        closing = true
        fade(to: 0) { NSApp.reply(toApplicationShouldTerminate: true) }
        return .terminateLater
    }

    // links leaving the app go to the default browser
    func webView(_: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let target = action.request.url, target.scheme != scheme, target.scheme != "about" else { return decisionHandler(.allow) }
        if ["http", "https", "mailto"].contains(target.scheme) { NSWorkspace.shared.open(target) }
        decisionHandler(.cancel)
    }

    // without this a file input in the page does nothing
    func webView(_: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame _: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.beginSheetModal(for: window) { completionHandler($0 == .OK ? panel.urls : nil) }
    }

    // target="_blank": decidePolicyFor has already sent the link to the browser
    func webView(_: WKWebView, createWebViewWith _: WKWebViewConfiguration, for _: WKNavigationAction, windowFeatures _: WKWindowFeatures) -> WKWebView? { nil }

    func applicationShouldTerminateAfterLastWindowClosed(_: NSApplication) -> Bool { true }
    func applicationWillTerminate(_: Notification) { bridge.process?.terminate() }
}

func menu(_ title: String, _ items: [(String, Selector, String)]) -> NSMenuItem {
    let root = NSMenuItem()
    root.submenu = NSMenu(title: title)
    for (name, action, key) in items { root.submenu!.addItem(withTitle: name, action: action, keyEquivalent: key) }
    return root
}

// writing to a node that has just died must not kill the app
signal(SIGPIPE, SIG_IGN)
let app = NSApplication.shared
let delegate = App()
app.delegate = delegate
app.setActivationPolicy(.regular)

let bar = NSMenu()
bar.addItem(menu("Second Brain", [
    ("Скрыть", #selector(NSApplication.hide(_:)), "h"),
    ("Выйти", #selector(NSApplication.terminate(_:)), "q"),
]))
bar.addItem(menu("Правка", [
    ("Отменить", Selector(("undo:")), "z"),
    ("Повторить", Selector(("redo:")), "Z"),
    ("Вырезать", #selector(NSText.cut(_:)), "x"),
    ("Копировать", #selector(NSText.copy(_:)), "c"),
    ("Вставить", #selector(NSText.paste(_:)), "v"),
    ("Выбрать всё", #selector(NSText.selectAll(_:)), "a"),
]))
bar.addItem(menu("Вид", [("Обновить", #selector(WKWebView.reload(_:)), "r")]))
bar.addItem(menu("Окно", [
    ("Свернуть", #selector(NSWindow.performMiniaturize(_:)), "m"),
    ("Закрыть", #selector(NSWindow.performClose(_:)), "w"),
]))
app.mainMenu = bar
app.run()
