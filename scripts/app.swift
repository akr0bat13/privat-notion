// Окно поверх локального сервера: WKWebView плюс запуск node server.js, если порт молчит.
// Пути к node и репозиторию make-app.sh записывает в Info.plist.
import Cocoa
import WebKit

final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate {
    var window: NSWindow!
    var web: WKWebView!
    var server: Process?
    let repo = Bundle.main.object(forInfoDictionaryKey: "RepoPath") as! String
    let node = Bundle.main.object(forInfoDictionaryKey: "NodePath") as! String
    lazy var url = URL(string: "http://localhost:\(port())")!

    // same precedence as node --env-file: the environment wins over .env
    func port() -> String {
        if let p = ProcessInfo.processInfo.environment["PORT"] { return p }
        let env = (try? String(contentsOfFile: repo + "/.env", encoding: .utf8)) ?? ""
        let line = env.split(whereSeparator: \.isNewline).last { $0.hasPrefix("PORT=") }
        let digits = line?.dropFirst(5).filter(\.isNumber) ?? ""
        return digits.isEmpty ? "3000" : String(digits)
    }

    func applicationDidFinishLaunching(_: Notification) {
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 820),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = "Second Brain"
        web = WKWebView(frame: window.contentView!.bounds)
        web.autoresizingMask = [.width, .height]
        web.navigationDelegate = self
        web.uiDelegate = self
        window.contentView!.addSubview(web)
        window.center()
        window.setFrameAutosaveName("main")
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(web)
        NSApp.activate(ignoringOtherApps: true)
        keepAlive()
        // the server we borrowed (npm start, autostart) can go away while the app stays open
        Timer.scheduledTimer(withTimeInterval: 3, repeats: true) { _ in self.keepAlive() }
        load(tries: 50)
    }

    func keepAlive() {
        ping { up in
            if !up && self.server?.isRunning != true { self.startServer() }
        }
    }

    func ping(_ done: @escaping (Bool) -> Void) {
        URLSession.shared.dataTask(with: url) { _, response, _ in
            DispatchQueue.main.async { done(response != nil) }
        }.resume()
    }

    func startServer() {
        let p = Process()
        p.executableURL = URL(fileURLWithPath: node)
        p.arguments = ["--env-file-if-exists=.env", "server.js"]
        p.currentDirectoryURL = URL(fileURLWithPath: repo)
        do { try p.run(); server = p } catch { fail("Не запустился node: \(error.localizedDescription)") }
    }

    func load(tries: Int) {
        ping { up in
            if up { self.web.load(URLRequest(url: self.url)) }
            else if tries > 0 { DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { self.load(tries: tries - 1) } }
            else { self.fail("Сервер не отвечает на \(self.url). Проверьте папку \(self.repo).") }
        }
    }

    func fail(_ message: String) {
        let alert = NSAlert()
        alert.messageText = message
        alert.runModal()
        NSApp.terminate(nil)
    }

    // links leaving the local server go to the default browser
    func webView(_: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let target = action.request.url, target.host != "localhost", target.scheme != "about" else { return decisionHandler(.allow) }
        NSWorkspace.shared.open(target)
        decisionHandler(.cancel)
    }

    // target="_blank": decidePolicyFor has already sent external ones to the browser
    func webView(_: WKWebView, createWebViewWith _: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures _: WKWindowFeatures) -> WKWebView? {
        if let target = action.request.url, target.host == "localhost" { NSWorkspace.shared.open(target) }
        return nil
    }

    func applicationShouldTerminateAfterLastWindowClosed(_: NSApplication) -> Bool { true }
    func applicationWillTerminate(_: Notification) { server?.terminate() }
}

func menu(_ title: String, _ items: [(String, Selector, String)]) -> NSMenuItem {
    let root = NSMenuItem()
    root.submenu = NSMenu(title: title)
    for (name, action, key) in items { root.submenu!.addItem(withTitle: name, action: action, keyEquivalent: key) }
    return root
}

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
