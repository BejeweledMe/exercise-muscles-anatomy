import SafariServices
import WebKit

private final class StartupEvents: NSObject, WKScriptMessageHandler {
    var receive: ((String) -> Void)?

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let status = message.body as? String else { return }
        receive?(status)
    }
}

final class AtlasController: UIViewController, WKNavigationDelegate {
    private let startup = StartupView(frame: .zero)
    private var deadline: Task<Void, Never>?
    #if DEBUG && targetEnvironment(simulator)
    private var startedAt = CACurrentMediaTime()
    private var startupMs = 0
    #endif
    private let atlas: WKWebView = {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        configuration.setURLSchemeHandler(LocalAssets(), forURLScheme: LocalAssets.scheme)
        let view = WKWebView(frame: .zero, configuration: configuration)
        view.translatesAutoresizingMaskIntoConstraints = false
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.scrollView.bounces = false
        view.scrollView.delaysContentTouches = false
        view.allowsLinkPreview = false
        return view
    }()

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .white
        view.addSubview(atlas)
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            atlas.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
            atlas.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
            atlas.topAnchor.constraint(equalTo: safe.topAnchor),
            atlas.bottomAnchor.constraint(equalTo: safe.bottomAnchor)
        ])
        view.addSubview(startup)
        NSLayoutConstraint.activate([
            startup.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            startup.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            startup.topAnchor.constraint(equalTo: view.topAnchor),
            startup.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        ])
        startup.onRetry = { [weak self] in self?.loadAtlas() }
        let events = StartupEvents()
        events.receive = { [weak self] status in
            guard let self else { return }
            if status == "ready" {
                deadline?.cancel()
                startup.finish()
                #if DEBUG && targetEnvironment(simulator)
                startupMs = Int((CACurrentMediaTime() - startedAt) * 1000)
                #endif
            } else if status == "failed" {
                loadFailed()
            }
        }
        atlas.configuration.userContentController.add(events, name: "atlasStatus")
        #if DEBUG && targetEnvironment(simulator)
        configureSmokeTest()
        #endif
        atlas.navigationDelegate = self
        loadAtlas()
    }

    private func loadAtlas() {
        #if DEBUG && targetEnvironment(simulator)
        startedAt = CACurrentMediaTime()
        #endif
        deadline?.cancel()
        startup.showLoading()
        deadline = Task { [weak self] in
            do { try await Task.sleep(for: .seconds(20)) } catch { return }
            self?.loadFailed()
        }
        atlas.load(URLRequest(url: LocalAssets.home))
    }

    private func loadFailed() {
        deadline?.cancel()
        startup.showError()
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        if url.scheme == LocalAssets.scheme, url.host == LocalAssets.home.host,
           url.path == LocalAssets.home.path, action.targetFrame?.isMainFrame == true {
            return decisionHandler(.allow)
        }
        decisionHandler(.cancel)
        guard action.navigationType == .linkActivated, action.sourceFrame.isMainFrame else { return }
        if url.scheme == "https", url.host != nil {
            present(SFSafariViewController(url: url), animated: true)
        } else if url.scheme == LocalAssets.scheme, url.path == "/licenses.txt" {
            showLicenses()
        }
    }

    private func showLicenses() {
        guard let url = Bundle.main.url(forResource: "licenses", withExtension: "txt", subdirectory: "dist"),
              let text = try? String(contentsOf: url, encoding: .utf8) else { return }
        let controller = UIViewController()
        let content = UITextView()
        content.isEditable = false
        content.font = .preferredFont(forTextStyle: .body)
        content.adjustsFontForContentSizeCategory = true
        content.textContainerInset = UIEdgeInsets(top: 12, left: 16, bottom: 32, right: 16)
        content.text = text
        controller.view = content
        controller.title = "Лицензии"
        controller.navigationItem.rightBarButtonItem = UIBarButtonItem(
            systemItem: .done, primaryAction: UIAction { [weak self] _ in self?.dismiss(animated: true) })
        present(UINavigationController(rootViewController: controller), animated: true)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        loadFailed()
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if (error as? URLError)?.code != .cancelled { loadFailed() }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
                 withError error: Error) {
        guard (error as? URLError)?.code != .cancelled else { return }
        loadFailed()
    }

    #if DEBUG && targetEnvironment(simulator)
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        if ProcessInfo.processInfo.arguments.contains("-AtlasLandscape") {
            view.window?.windowScene?.requestGeometryUpdate(.iOS(interfaceOrientations: .landscapeRight))
        }
    }

    private func configureSmokeTest() {
        guard ProcessInfo.processInfo.arguments.contains("-AtlasSmoke"),
              let file = Bundle.main.url(forResource: "Smoke", withExtension: "js"),
              let script = try? String(contentsOf: file, encoding: .utf8) else { return }
        // The simulator's Swift overlay for callAsyncJavaScript is missing on iOS 18.4.
        // Inject the test at document start and use WebKit's message channel instead.
        let output = URL.documentsDirectory.appendingPathComponent("smoke.json")
        let events = StartupEvents()
        events.receive = { [weak self] json in
            do {
                guard var record = try JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any]
                else { throw URLError(.cannotParseResponse) }
                record["startupMs"] = self?.startupMs
                try JSONSerialization.data(withJSONObject: record).write(to: output, options: .atomic)
            } catch {
                print("Could not write simulator test result: \(error)")
            }
        }
        let controller = atlas.configuration.userContentController
        controller.add(events, name: "smokeResult")
        controller.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart,
                                              forMainFrameOnly: true))
    }
    #endif
}
